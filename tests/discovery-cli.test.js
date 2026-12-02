import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runDiscovery } from '../src/discovery/index.js';
import { gzipSync } from 'node:zlib';
import { readCampaignText, writeCampaignAtomic } from '../campaigns/renaissance-archive-io.mjs';
import { decodeWorld } from '../src/io/world-format.js';

const cwd = fileURLToPath(new URL('..', import.meta.url));
function cli(args, onOutput = () => {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['tools/discover.mjs', ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`Discovery CLI timed out: ${output}`)); }, 20000);
    child.stderr.on('data', data => { const text = String(data); output += text; onOutput(text); });
    child.stdout.on('data', data => { output += String(data); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', code => { clearTimeout(timer); code === 0 ? resolve(output) : reject(new Error(`Discovery CLI exited ${code}: ${output}`)); });
  });
}

test('portable CLI stop-file checkpoint resumes to the uninterrupted campaign', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'material-discovery-cli-'));
  const configFile = path.join(directory, 'config.json'), reportFile = path.join(directory, 'report.json'), stopFile = path.join(directory, 'stop');
  const config = { id: 'cli-stop', seed: 914, domains: ['lift'], candidates: 8, ticks: 96, sampleEvery: 12, batchTicks: 2 };
  let requested = false, request;
  try {
    await fs.writeFile(configFile, JSON.stringify(config));
    await cli([configFile, reportFile, '--stop-file', stopFile], text => {
      if (!requested && /1\/8 /.test(text)) { requested = true; request = fs.writeFile(stopFile, 'stop'); }
    });
    await request;
    const partial = JSON.parse(await fs.readFile(reportFile, 'utf8'));
    assert.equal(partial.status, 'paused'); assert.ok(partial.nextIndex >= 1 && partial.nextIndex < 8);
    await cli(['--resume', reportFile]);
    assert.deepEqual(JSON.parse(await fs.readFile(reportFile, 'utf8')), await runDiscovery(config));
    assert.ok(!(await fs.readdir(directory)).some(name => name.includes('.pending-') || name.endsWith('.tmp')));
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});

test('gzip CLI continuation exports executable blueprints and bounds decompression', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'material-discovery-gzip-'));
  const configFile = path.join(directory, 'config.json.gz'), reportFile = path.join(directory, 'report.json.gz');
  const config = { id: 'compressed-replay', domains: ['lift'], candidates: 3, ticks: 96, sampleEvery: 12 };
  try {
    await writeCampaignAtomic(configFile, config);
    await cli([configFile, reportFile, '--max-evaluations', '1']);
    assert.equal(JSON.parse(await readCampaignText(reportFile)).status, 'paused');
    await cli(['--resume', reportFile]);
    assert.deepEqual(JSON.parse(await readCampaignText(reportFile)), await runDiscovery(config));
    const exported = path.join(directory, 'blueprints');
    await cli(['--export', reportFile, exported]);
    const names = await fs.readdir(exported); assert.ok(names.length > 0);
    for (const name of names) { const { world } = decodeWorld(JSON.parse(await fs.readFile(path.join(exported, name), 'utf8'))); world.step(8); assert.ok(world.audit().ok); }
    assert.deepEqual(JSON.parse(await readCampaignText(path.join(directory, 'report.json'))), JSON.parse(await readCampaignText(reportFile)));
    const overLimit = path.join(directory, 'large.json.gz');
    await fs.writeFile(overLimit, gzipSync('x'.repeat(2048)));
    await assert.rejects(readCampaignText(overLimit, { maxBytes: 1024 }));
    await fs.writeFile(overLimit, Buffer.from([0x1f, 0x8b, 0, 0]));
    await assert.rejects(readCampaignText(overLimit));
  } finally { await fs.rm(directory, { recursive: true, force: true }); }
});
