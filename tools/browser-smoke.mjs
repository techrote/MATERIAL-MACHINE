import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, copyFile, rm, lstat, readlink } from 'node:fs/promises';
import { realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const repository = fileURLToPath(new URL('../', import.meta.url));
const sha256 = data => createHash('sha256').update(data).digest('hex');
const git = (root, ...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }).trim();

/** Capture tracked/unignored files as well as revision; dirty-to-dirty edits matter. */
export async function captureSourceIdentity(root = repository) {
  const commit = git(root, 'rev-parse', 'HEAD');
  const tree = git(root, 'rev-parse', 'HEAD^{tree}');
  const status = git(root, 'status', '--porcelain=v1', '--untracked-files=all');
  const listed = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  const paths = [...new Set(listed.split('\0').filter(Boolean))].sort();
  const files = Object.create(null);
  for (const path of paths) {
    try {
      const info = await lstat(resolve(root, path));
      files[path] = info.isSymbolicLink()
        ? sha256(`symlink\0${await readlink(resolve(root, path))}`)
        : sha256(await readFile(resolve(root, path)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      files[path] = null;
    }
  }
  assert.equal(git(root, 'rev-parse', 'HEAD'), commit, 'Source commit changed while identity was captured');
  assert.equal(git(root, 'rev-parse', 'HEAD^{tree}'), tree, 'Source tree changed while identity was captured');
  assert.equal(git(root, 'status', '--porcelain=v1', '--untracked-files=all'), status, 'Source status changed while identity was captured');
  return { commit, tree, dirty: Boolean(status), status, files, fileDigest: sha256(JSON.stringify(files)) };
}

export function assertSourceUnchanged(before, after) {
  assert.equal(after.commit, before.commit, 'Source commit changed during qualification');
  assert.equal(after.tree, before.tree, 'Source tree changed during qualification');
  assert.equal(after.dirty, before.dirty, 'Source clean/dirty state changed during qualification');
  assert.equal(after.status, before.status, 'Source status changed during qualification');
  assert.equal(after.fileDigest, before.fileDigest, 'Source file digests changed during qualification');
  assert.deepEqual(Object.entries(after.files), Object.entries(before.files), 'Source file inventory changed during qualification');
}

/** Pure Node preflight: a browser is never needed to reject stale source/package. */
export async function verifyPackageIdentity({ root = repository, allowDirty = false } = {}) {
  const source = await captureSourceIdentity(root);
  if (source.dirty && !allowDirty) throw new Error('Browser qualification requires clean source; --allow-dirty explicitly permits development evidence only');
  const manifest = JSON.parse(await readFile(resolve(root, 'dist/manifest.json'), 'utf8'));
  assert.equal(manifest.schema, 'material-machine/package', 'Package manifest schema');
  assert.equal(manifest.version, 1, 'Package manifest version');
  assert.equal(manifest.artifact, 'MATERIAL-MACHINE.html', 'Package artifact name');
  assert.equal(manifest.sourceCommit, source.commit, 'Package was built from a different source commit');
  assert.equal(manifest.sourceTree, source.tree, 'Package was built from a different source tree');
  assert.equal(manifest.sourceDirty, source.dirty, 'Package clean/dirty metadata does not match current source');
  if (manifest.sourceDirty && !allowDirty) throw new Error('Dirty package is development evidence only');
  assert.ok(manifest.modules && typeof manifest.modules === 'object', 'Package must record module digests');
  assert.ok(manifest.sourceFiles && typeof manifest.sourceFiles === 'object', 'Package must record complete source-file digests');
  const expectedModules = Object.keys(source.files).filter(path => /^(src|web)\/.*\.js$/.test(path) && source.files[path] !== null).sort();
  assert.deepEqual(Object.keys(manifest.modules).sort(), expectedModules, 'Package module inventory does not match the source tree');
  const required = [...expectedModules, 'web/index.html', 'web/style.css', 'tools/build.mjs'];
  for (const path of required) assert.ok(Object.hasOwn(manifest.sourceFiles, path), `Package is missing source digest: ${path}`);
  for (const [path, digest] of Object.entries(manifest.sourceFiles)) {
    assert.ok(Object.hasOwn(source.files, path), `Package source is absent from current checkout: ${path}`);
    assert.equal(digest, source.files[path], `Package source digest differs: ${path}`);
  }
  for (const [path, digest] of Object.entries(manifest.modules)) {
    assert.equal(digest, source.files[path], `Package module digest differs: ${path}`);
    assert.equal(digest, manifest.sourceFiles[path], `Manifest disagrees about module digest: ${path}`);
  }
  const artifact = resolve(root, 'dist', manifest.artifact);
  const bytes = await readFile(artifact);
  assert.equal(bytes.byteLength, manifest.bytes, 'Built artifact size differs from manifest');
  assert.equal(sha256(bytes), manifest.sha256, 'Built artifact digest differs from manifest');
  assertSourceUnchanged(source, await captureSourceIdentity(root));
  return { source, manifest, artifact };
}

export async function runBrowserQualification({ allowDirty = false, preflightOnly = false } = {}) {
const identity = await verifyPackageIdentity({ allowDirty });
if (preflightOnly) {
  console.log(`PASS package/source preflight · ${identity.source.commit} · dirty=${identity.source.dirty}`);
  return identity;
}
const { EXPERIMENTS, runExperiment } = await import('../src/experiments/index.js');
const { runReplay } = await import('../src/io/replay.js');
const { MAT } = await import('../src/core/materials.js');
let playwright;
try { playwright = await import('playwright'); }
catch {
  const installed = process.env.MM_PLAYWRIGHT_MODULE ?? (process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES ? join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright/index.mjs') : null);
  if (!installed) throw new Error('Browser qualification needs Playwright. Install the pinned test-only version documented in docs/qualification.md.');
  playwright = await import(pathToFileURL(installed).href);
}
const out = resolve(repository, process.env.MM_BROWSER_OUTPUT ?? '.browser-results');
await mkdir(out, { recursive: true });
const { artifact, manifest } = identity;
const fresh = await mkdtemp(join(tmpdir(), 'Material Machine fresh extraction '));
const copy = join(fresh, 'MATERIAL MACHINE.html'); await copyFile(artifact, copy);
const executablePath = process.env.MM_CHROMIUM_PATH;
let browser;
const errors = [], requests = [], results = [];
try {
  browser = await playwright.chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, acceptDownloads: true });
  await context.setOffline(true);
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/^https?:/.test(request.url())) requests.push(request.url()); });
  await page.goto(pathToFileURL(copy).href); await page.waitForFunction(() => Boolean(window.materialLab));
  assert.equal(await page.locator('#tick').textContent(), '0');
  await page.locator('#step').click(); assert.equal(await page.evaluate(() => materialLab.world.tickCount), 1);
  await page.locator('#step-many').click(); assert.equal(await page.evaluate(() => materialLab.world.tickCount), 33);
  await page.locator('#reset').click(); assert.equal(await page.evaluate(() => materialLab.world.tickCount), 0);
  // Actual pointer editing and its input recording, rather than scene helpers.
  await page.evaluate(() => materialLab.loadScene('empty-foundry'));
  const cellCenter = async (x, y) => {
    await page.locator('#world').scrollIntoViewIfNeeded();
    return page.evaluate(({ x, y }) => {
      const rect = document.getElementById('world').getBoundingClientRect();
      return { x: rect.left + (x + 0.5) * rect.width / materialLab.world.width,
        y: rect.top + (y + 0.5) * rect.height / materialLab.world.height };
    }, { x, y });
  };
  await page.locator(`[data-material="${MAT.SAND}"]`).click();
  let point = await cellCenter(8, 8);
  await page.mouse.click(point.x, point.y);
  assert.equal(await page.evaluate(() => materialLab.world.material[materialLab.world.index(8, 8)]), MAT.SAND, 'real canvas painting');
  await page.mouse.click(point.x, point.y, { button: 'right' });
  assert.equal(await page.evaluate(() => materialLab.world.material[materialLab.world.index(8, 8)]), MAT.EMPTY, 'real canvas erasing');
  await page.locator(`[data-material="${MAT.WIRE}"]`).click();
  await page.locator('#orientation').selectOption('1');
  point = await cellCenter(9, 8);
  await page.mouse.click(point.x, point.y);
  assert.equal(await page.evaluate(() => materialLab.world.orientation[materialLab.world.index(9, 8)]), 1, 'brush orientation');
  await page.locator('#step-many').click();
  const editedHash = await page.evaluate(() => materialLab.hash());
  await page.locator('#hash-button').click();
  await page.waitForTimeout(350);
  assert.ok((await page.locator('#state-hash').textContent()).includes(editedHash), 'measured paused hash remains readable');
  const replayDownload = page.waitForEvent('download');
  await page.locator('#save-replay').click();
  const replayFile = join(out, 'browser-input-replay.json');
  await (await replayDownload).saveAs(replayFile);
  assert.equal(runReplay(await readFile(replayFile, 'utf8')).hash, editedHash, 'actual UI edits reproduce in Node replay');
  await page.locator('#file-input').setInputFiles(replayFile);
  await page.waitForFunction(() => materialLab.experiment.id === 'imported');
  assert.equal(await page.evaluate(() => materialLab.hash()), editedHash, 'actual exported replay imports identically');
  point = await cellCenter(9, 8);
  await page.keyboard.down('Shift'); await page.mouse.click(point.x, point.y); await page.keyboard.up('Shift');
  assert.ok(await page.locator('#inspector').isVisible(), 'real pointer probe opens inspector');
  await page.locator('#scene').selectOption('material-computer');
  assert.ok(await page.locator('#inspector-empty').isVisible(), 'scene change clears stale inspector');
  for (const experiment of EXPERIMENTS) {
    const expected = runExperiment(experiment).result;
    const actual = await page.evaluate(({ id, ticks }) => {
      materialLab.loadScene(id); materialLab.step(ticks);
      return { hash: materialLab.hash(), measurements: materialLab.measure(), audit: materialLab.audit() };
    }, { id: experiment.id, ticks: experiment.ticks });
    assert.equal(actual.hash, expected.hash, `${experiment.id}: browser/Node hash`);
    assert.ok(actual.audit.ok, `${experiment.id}: browser accounting`);
    assert.ok(expected.success, `${experiment.id}: experiment predicate`);
    results.push({ id: experiment.id, ticks: experiment.ticks, hash: actual.hash, match: true });
  }
  await page.evaluate(() => { materialLab.loadScene('material-computer'); materialLab.step(400); });
  await page.screenshot({ path: join(out, 'material-computer-1920.png'), fullPage: true });
  await page.locator('[data-action="cut-output"]').click();
  await page.evaluate(() => materialLab.step(100));
  assert.equal(await page.evaluate(() => materialLab.measure().pumpSignal), 0, 'real UI damage interrupts pump');
  await page.locator('[data-action="repair-output"]').click();
  await page.evaluate(() => materialLab.step(100));
  assert.ok(await page.evaluate(() => materialLab.measure().pumpSignal >= 128), 'real UI repair restores signal');
  await page.locator('#checkpoint').click(); const checkpointHash = await page.evaluate(() => materialLab.hash());
  await page.locator('#step-many').click(); await page.locator('#rewind').click();
  assert.equal(await page.evaluate(() => materialLab.hash()), checkpointHash, 'checkpoint restoration');
  const downloadPromise = page.waitForEvent('download'); await page.locator('#save-snapshot').click();
  const download = await downloadPromise, saved = join(out, 'browser-snapshot.json'); await download.saveAs(saved);
  await page.locator('#file-input').setInputFiles(saved);
  await page.waitForFunction(() => materialLab.experiment.id === 'imported');
  assert.equal(await page.evaluate(() => materialLab.hash()), checkpointHash, 'actual exported/imported file');
  const invalid = join(out, 'malformed.json'); await writeFile(invalid, '{"schema":"invalid"}');
  await page.locator('#file-input').setInputFiles(invalid);
  await page.waitForFunction(() => document.getElementById('toast').classList.contains('error'));
  assert.equal(await page.evaluate(() => materialLab.hash()), checkpointHash, 'malformed input leaves live world unchanged');
  await page.waitForFunction(() => document.getElementById('toast').hidden, null, { timeout: 15000 });
  await page.evaluate(() => { materialLab.loadScene('artificial-organism'); materialLab.step(360); });
  await page.screenshot({ path: join(out, 'artificial-organism-1920.png'), fullPage: true });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: join(out, 'laboratory-mobile.png'), fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'responsive document fits mobile viewport');
  assert.deepEqual(errors, [], 'no runtime errors'); assert.deepEqual(requests, [], 'standalone artifact makes no network requests');
  const finalIdentity = await verifyPackageIdentity({ allowDirty });
  assertSourceUnchanged(identity.source, finalIdentity.source);
  assert.equal(finalIdentity.manifest.sha256, manifest.sha256, 'Package changed during browser qualification');
  const report = { source: identity.source, sourceCommit: identity.source.commit, sourceTree: identity.source.tree,
    sourceDirty: identity.source.dirty, sourceUnchanged: true, packageSha256: manifest.sha256,
    browser: browser.version(), platform: process.platform, node: process.version, offline: true,
    freshExtractionPathWithSpaces: true, experiments: results, checks: ['step', 'reset', 'canvas painting', 'canvas erasing',
      'brush orientation', 'paused hash retention', 'UI input replay export/import', 'inspector reset', 'damage', 'repair', 'checkpoint',
      'file round trip', 'malformed file refusal', 'mobile layout', 'zero network requests', 'source/package identity unchanged'], errors };
  await writeFile(join(out, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`PASS standalone browser qualification: ${results.length} experiment hashes match Node; ${report.checks.length} interaction checks`);
} finally { if (browser) await browser.close(); await rm(fresh, { recursive: true, force: true }); }
}

let entry = false;
try { entry = Boolean(process.argv[1]) && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url); } catch { /* Imported test helper. */ }
if (entry) {
  const args = process.argv.slice(2);
  for (const arg of args) if (!['--allow-dirty', '--preflight-only'].includes(arg)) throw new Error(`Unknown browser qualification option ${arg}`);
  await runBrowserQualification({ allowDirty: args.includes('--allow-dirty'), preflightOnly: args.includes('--preflight-only') });
}
