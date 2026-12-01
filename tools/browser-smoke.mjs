import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir, mkdtemp, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { EXPERIMENTS, runExperiment } from '../src/experiments/index.js';

let playwright;
try { playwright = await import('playwright'); }
catch {
  const installed = process.env.MM_PLAYWRIGHT_MODULE ?? (process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES ? join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES, 'playwright/index.mjs') : null);
  if (!installed) throw new Error('Browser qualification needs Playwright. Install the pinned test-only version documented in docs/qualification.md.');
  playwright = await import(pathToFileURL(installed).href);
}
const out = resolve(process.env.MM_BROWSER_OUTPUT ?? '.browser-results');
await mkdir(out, { recursive: true });
const artifact = resolve('dist/MATERIAL-MACHINE.html');
const manifest = JSON.parse(await readFile('dist/manifest.json', 'utf8'));
assert.equal(createHash('sha256').update(await readFile(artifact)).digest('hex'), manifest.sha256, 'built artifact digest');
const fresh = await mkdtemp(join(tmpdir(), 'Material Machine fresh extraction '));
const copy = join(fresh, 'MATERIAL MACHINE.html'); await copyFile(artifact, copy);
const executablePath = process.env.MM_CHROMIUM_PATH;
const browser = await playwright.chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
const errors = [], requests = [], results = [];
try {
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
  await page.evaluate(() => { materialLab.loadScene('artificial-organism'); materialLab.step(360); });
  await page.screenshot({ path: join(out, 'artificial-organism-1920.png'), fullPage: true });
  await page.setViewportSize({ width: 412, height: 915 });
  await page.screenshot({ path: join(out, 'laboratory-mobile.png'), fullPage: true });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'responsive document fits mobile viewport');
  assert.deepEqual(errors, [], 'no runtime errors'); assert.deepEqual(requests, [], 'standalone artifact makes no network requests');
  const report = { sourceCommit: manifest.sourceCommit, sourceDirty: manifest.sourceDirty, packageSha256: manifest.sha256,
    browser: browser.version(), platform: process.platform, node: process.version, offline: true,
    freshExtractionPathWithSpaces: true, experiments: results, checks: ['step', 'reset', 'damage', 'repair', 'checkpoint', 'file round trip', 'malformed file refusal', 'mobile layout', 'zero network requests'], errors };
  await writeFile(join(out, 'browser-report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(`PASS standalone browser qualification: ${results.length} experiment hashes match Node; ${report.checks.length} interaction checks`);
} finally { await browser.close(); await rm(fresh, { recursive: true, force: true }); }
