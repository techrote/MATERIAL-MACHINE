import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, appendFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { captureSourceIdentity, assertSourceUnchanged, verifyPackageIdentity } from '../tools/browser-smoke.mjs';

const builder = await readFile(new URL('../tools/build.mjs', import.meta.url), 'utf8');
const browserTool = await readFile(new URL('../tools/browser-smoke.mjs', import.meta.url), 'utf8');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'material package identity '));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const directory of ['src', 'web', 'tools']) await mkdir(join(root, directory));
  await writeFile(join(root, '.gitignore'), 'dist/\n');
  await writeFile(join(root, 'src/cell.js'), 'export const value = 42;\n');
  await writeFile(join(root, 'web/app.js'), "import { value } from '../src/cell.js';\nconsole.log(value);\n");
  await writeFile(join(root, 'web/style.css'), 'body { color: teal; }\n');
  await writeFile(join(root, 'web/index.html'), '<!doctype html>\n<link rel="stylesheet" href="/web/style.css">\n<script type="module" src="/web/app.js"></script>\n');
  await writeFile(join(root, 'tools/build.mjs'), builder);
  await writeFile(join(root, 'tools/browser-smoke.mjs'), browserTool);
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
  git('init', '--quiet');
  git('config', 'core.autocrlf', 'false');
  git('add', '.');
  git('-c', 'user.name=Qualification fixture', '-c', 'user.email=qualification@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '--quiet', '-m', 'Test source');
  const build = () => execFileSync(process.execPath, ['tools/build.mjs'], { cwd: root, encoding: 'utf8' });
  build();
  return { root, git, build };
}

test('clean package binds exact source and preflight works without browser dependencies', async t => {
  const { root } = await fixture(t);
  const identity = await verifyPackageIdentity({ root });
  assert.equal(identity.source.dirty, false);
  assert.equal(identity.manifest.sourceCommit, identity.source.commit);
  assert.equal(identity.manifest.sourceTree, identity.source.tree);
  assert.ok(identity.manifest.sourceFiles['web/style.css']);
  assertSourceUnchanged(identity.source, JSON.parse(JSON.stringify(identity.source)));
  const output = execFileSync(process.execPath, [join(root, 'tools/browser-smoke.mjs'), '--preflight-only'],
    { cwd: tmpdir(), encoding: 'utf8', env: { ...process.env, MM_PLAYWRIGHT_MODULE: '/nonexistent-playwright-for-preflight-test' } });
  assert.match(output, /PASS package\/source preflight/);
});

test('artifact corruption is refused before any browser launches', async t => {
  const { root } = await fixture(t);
  await appendFile(join(root, 'dist/MATERIAL-MACHINE.html'), '\ncorrupt\n');
  await assert.rejects(verifyPackageIdentity({ root }), /artifact size|artifact digest/);
});

test('a stale clean package is rejected after source changes even with development flag', async t => {
  const { root } = await fixture(t);
  await appendFile(join(root, 'src/cell.js'), '// source changed\n');
  await assert.rejects(verifyPackageIdentity({ root }), /requires clean source/);
  await assert.rejects(verifyPackageIdentity({ root, allowDirty: true }), /clean\/dirty metadata/);
});

test('dirty development builds require opt-in and HTML/CSS digest drift is still rejected', async t => {
  const { root, build } = await fixture(t);
  await appendFile(join(root, 'src/cell.js'), '// development source\n');
  build();
  await assert.rejects(verifyPackageIdentity({ root }), /requires clean source/);
  const identity = await verifyPackageIdentity({ root, allowDirty: true });
  assert.equal(identity.source.dirty, true);
  await appendFile(join(root, 'web/style.css'), 'canvas { color: red; }\n');
  await assert.rejects(verifyPackageIdentity({ root, allowDirty: true }), /source digest differs: web\/style\.css/);
  build();
  await appendFile(join(root, 'web/index.html'), '<p>Changed interface</p>\n');
  await assert.rejects(verifyPackageIdentity({ root, allowDirty: true }), /source digest differs: web\/index\.html/);
});

test('same-content new commit cannot borrow an older source-bound package', async t => {
  const { root, git } = await fixture(t);
  git('-c', 'user.name=Qualification fixture', '-c', 'user.email=qualification@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '--quiet', '--allow-empty', '-m', 'New revision');
  await assert.rejects(verifyPackageIdentity({ root }), /different source commit/);
});

test('incomplete source manifests cannot claim complete package identity', async t => {
  const { root } = await fixture(t);
  const path = join(root, 'dist/manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8'));
  delete manifest.sourceFiles['web/index.html'];
  await writeFile(path, JSON.stringify(manifest));
  await assert.rejects(verifyPackageIdentity({ root }), /missing source digest: web\/index\.html/);
});

test('end-of-campaign identity catches edits while commit, tree and dirty status stay the same', async t => {
  const { root } = await fixture(t);
  await appendFile(join(root, 'src/cell.js'), '// first development edit\n');
  const before = await captureSourceIdentity(root);
  await appendFile(join(root, 'src/cell.js'), '// second development edit\n');
  const after = await captureSourceIdentity(root);
  assert.equal(after.commit, before.commit);
  assert.equal(after.tree, before.tree);
  assert.equal(after.status, before.status);
  assert.equal(after.dirty, true);
  assert.throws(() => assertSourceUnchanged(before, after), /file digests changed/);
});
