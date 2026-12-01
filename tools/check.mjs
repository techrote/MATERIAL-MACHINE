import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

async function files(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const nested = await Promise.all(entries.map(e => e.isDirectory() ? files(join(dir, e.name)) : [join(dir, e.name)]));
  return nested.flat();
}
const paths = (await Promise.all(['src', 'web', 'tools', 'tests'].map(files))).flat().filter(p => /\.(m?js|css|html)$/.test(p));
let problems = 0;
for (const path of paths) {
  const text = await readFile(path, 'utf8');
  if (!text.endsWith('\n') || /[\t ]+$/m.test(text) || text.includes('\r')) {
    console.error(`${path}: use LF, a final newline, and no trailing whitespace`); problems++;
  }
  if (/\.m?js$/.test(path)) {
    const result = spawnSync(process.execPath, ['--check', path], { encoding: 'utf8' });
    if (result.status !== 0) { console.error(result.stderr); problems++; }
  }
}
if (problems) { console.error(`${problems} source checks failed`); process.exitCode = 1; }
else console.log(`PASS syntax and whitespace: ${paths.length} source files`);
