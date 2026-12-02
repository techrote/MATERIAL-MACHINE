import test from 'node:test';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {balancedCandidates, candidatePage, readArchiveFile} from '../web/archive-view.js';
import {createDiscovery, runDiscovery, validateDiscoveryCheckpoint} from '../src/discovery/index.js';

test('archive browsing preserves every niche without cross-domain quality selection', () => {
  const candidates = Array.from({length: 19}, (_, i) => ({id: `lift-${i}`, genome: {domain: 'lift'}, quality: 0.8 + i / 1000}));
  candidates.push({id: 'tissue-low', genome: {domain: 'tissue'}, quality: 0.01}, {id: 'repair-mid', genome: {domain: 'repair'}, quality: 0.2});
  const ordered = balancedCandidates(candidates);
  assert.deepEqual(ordered.slice(0, 3).map(c => c.genome.domain), ['lift', 'repair', 'tissue']);
  const seen = new Set(); for (let page = 0; page < 3; page++) for (const candidate of candidatePage(candidates, {page}).candidates) seen.add(candidate.id);
  assert.equal(seen.size, candidates.length);
  assert.deepEqual(candidatePage(candidates, {domain: 'repair', page: 10}).candidates.map(c => c.id), ['repair-mid']);
  assert.equal(candidatePage(candidates, {selected: 'lift-7'}).candidates[0].id, 'lift-7');
});

test('compressed archive import preserves resumable evaluation and validates expanded input bounds', async () => {
  const initial = createDiscovery({candidates: 2, ticks: 80, domains: ['lift'], seed: 91});
  const paused = await runDiscovery(initial, {shouldStop: () => true});
  const bytes = gzipSync(JSON.stringify(paused));
  const file = new File([bytes], 'campaign.json.gz');
  const restored = validateDiscoveryCheckpoint(await readArchiveFile(file));
  assert.deepEqual(restored, paused);
  await assert.rejects(readArchiveFile(file, {maxBytes: bytes.length + 10}), /Decompressed archive exceeds/);
  await assert.rejects(readArchiveFile(new File([bytes.subarray(0, 14)], 'truncated.json.gz')));
  assert.equal((await readArchiveFile(new File([JSON.stringify(initial)], 'campaign.json'))).config.seed, 91);
});
