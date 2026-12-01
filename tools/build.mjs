import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
async function modules(dir) {
  const entries = await readdir(resolve(root, dir), { withFileTypes: true });
  return (await Promise.all(entries.map(e => e.isDirectory() ? modules(`${dir}/${e.name}`) : e.name.endsWith('.js') ? [`${dir}/${e.name}`] : []))).flat();
}
const paths = [...await modules('src'), ...await modules('web')].sort();
const imports = {};
const moduleHashes = {};
for (const path of paths) {
  const source = await readFile(resolve(root, path), 'utf8');
  // Packaging only this closed, syntax-checked source tree. No runtime transpiler.
  const packaged = source.replace(/((?:from\s*|import\s*)['"])(\.{1,2}\/[^'"]+)(['"])/g, (_all, prefix, specifier, suffix) => {
    const target = posix.normalize(posix.join(posix.dirname(path), specifier));
    if (!paths.includes(target)) throw new Error(`Unknown packaged module: ${path} → ${specifier}`);
    return `${prefix}mm/${target}${suffix}`;
  });
  imports[`mm/${path}`] = `data:text/javascript;base64,${Buffer.from(packaged).toString('base64')}`;
  moduleHashes[path] = createHash('sha256').update(source).digest('hex');
}
const htmlSource = await readFile(resolve(root, 'web/index.html'), 'utf8');
let html = htmlSource;
const css = await readFile(resolve(root, 'web/style.css'), 'utf8');
html = html.replace('<link rel="stylesheet" href="/web/style.css">', `<style>${css}</style>`);
html = html.replace('<script type="module" src="/web/app.js"></script>', `<script type="importmap">${JSON.stringify({ imports }).replaceAll('<', '\\u003c')}</script>\n<script type="module">import "mm/web/app.js";</script>`);
if (html.includes('src="/web/') || html.includes('href="/web/')) throw new Error('Unpackaged application asset');
let commit = 'uncommitted';
let sourceTree = null;
let dirty = true;
try {
  commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
  sourceTree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root, encoding: 'utf8' }).trim();
  dirty = Boolean(execFileSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).trim());
} catch { /* Source archives need not contain Git metadata. */ }
await mkdir(resolve(root, 'dist'), { recursive: true });
await writeFile(resolve(root, 'dist/MATERIAL-MACHINE.html'), html);
const sha256 = createHash('sha256').update(html).digest('hex');
const sourceFiles = { ...moduleHashes,
  'web/index.html': createHash('sha256').update(htmlSource).digest('hex'),
  'web/style.css': createHash('sha256').update(css).digest('hex'),
  'tools/build.mjs': createHash('sha256').update(await readFile(resolve(root, 'tools/build.mjs'))).digest('hex'),
};
await writeFile(resolve(root, 'dist/manifest.json'), JSON.stringify({ schema: 'material-machine/package', version: 1, sourceCommit: commit, sourceTree, sourceDirty: dirty, artifact: 'MATERIAL-MACHINE.html', sha256, bytes: Buffer.byteLength(html), modules: moduleHashes, sourceFiles }, null, 2) + '\n');
console.log(`Built dist/MATERIAL-MACHINE.html · ${Buffer.byteLength(html).toLocaleString()} bytes · sha256 ${sha256}`);
console.log('Open the HTML file directly in a modern desktop browser. No installation, server or network is required.');
