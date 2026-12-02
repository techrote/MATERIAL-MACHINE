import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const cwd = resolve(import.meta.dirname, '..');
function run(args) {
  return spawnSync(process.execPath, ['tools/qualify-repair.mjs', ...args],
    { cwd, encoding: 'utf8', timeout: 60_000 });
}

test('bounded repair campaigns resume identical ordered trials and reject incompatible receipts', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'material-repair-resume-'));
  try {
    const uninterrupted = join(dir, 'uninterrupted.json');
    const resumed = join(dir, 'resumed.json');
    const first = run(['--seeds', '17', '--limit', '2', '--out', resumed]);
    assert.equal(first.status, 0, first.stderr);
    let receipt = JSON.parse(await readFile(resumed, 'utf8'));
    assert.equal(receipt.status, 'partial');
    assert.equal(receipt.rows.length, 2);
    assert.equal(receipt.sourceStable, true);
    const continuation = run(['--seeds', '17', '--limit', '2', '--resume', resumed]);
    assert.equal(continuation.status, 0, continuation.stderr);
    const full = run(['--seeds', '17', '--limit', '4', '--out', uninterrupted]);
    assert.equal(full.status, 0, full.stderr);
    receipt = JSON.parse(await readFile(resumed, 'utf8'));
    const reference = JSON.parse(await readFile(uninterrupted, 'utf8'));
    assert.deepEqual(receipt.rows, reference.rows);
    assert.deepEqual(receipt.summary, reference.summary);
    assert.equal(receipt.expectedOutcomesMatched, true);

    const wrongSeeds = run(['--seeds', '99', '--limit', '1', '--resume', resumed]);
    assert.notEqual(wrongSeeds.status, 0);
    assert.match(wrongSeeds.stderr, /Resume source or campaign identity/);

    const wrongSource = structuredClone(receipt);
    wrongSource.source.sha256 = '0'.repeat(64);
    const bad = join(dir, 'bad.json');
    await writeFile(bad, JSON.stringify(wrongSource));
    const changed = run(['--seeds', '17', '--limit', '1', '--resume', bad]);
    assert.notEqual(changed.status, 0);
    assert.match(changed.stderr, /Resume source or campaign identity/);

    const wrongOrder = structuredClone(receipt);
    wrongOrder.rows[1].trial = 0;
    await writeFile(bad, JSON.stringify(wrongOrder));
    const reordered = run(['--seeds', '17', '--limit', '1', '--resume', bad]);
    assert.notEqual(reordered.status, 0);
    assert.match(reordered.stderr, /Resume trial ordering/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
