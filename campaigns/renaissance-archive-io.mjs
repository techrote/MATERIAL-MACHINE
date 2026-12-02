// Original Renaissance utility, independently shipped in both repositories.
// Neither project imports code from the other.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

export const MAX_ARCHIVE_BYTES = 128 * 1024 * 1024;
export const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');

/** JSON remains authoritative; gzip is only a bounded, lossless envelope. */
export async function readCampaignText(filename, { maxBytes = MAX_ARCHIVE_BYTES } = {}) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_ARCHIVE_BYTES) throw new RangeError('Invalid archive byte limit.');
  let name = filename, stat;
  try { stat = await fs.stat(name); }
  catch (error) {
    if (error.code !== 'ENOENT' || filename.endsWith('.gz')) throw error;
    name = `${filename}.gz`; stat = await fs.stat(name);
  }
  if (stat.size > maxBytes) throw new RangeError('Campaign input exceeds the headless byte limit.');
  let bytes = await fs.readFile(name);
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes, { maxOutputLength: maxBytes });
  if (bytes.length > maxBytes) throw new RangeError('Decompressed campaign exceeds the headless byte limit.');
  return bytes.toString('utf8');
}

export async function writeCampaignAtomic(filename, value) {
  const text = `${JSON.stringify(value, null, 2)}\n`;
  if (Buffer.byteLength(text) > MAX_ARCHIVE_BYTES) throw new RangeError('Campaign output exceeds 128 MiB.');
  const data = filename.endsWith('.gz') ? gzipSync(text, { level: 9 }) : text;
  await fs.mkdir(path.dirname(filename), { recursive: true });
  await fs.writeFile(`${filename}.tmp`, data);
  await fs.rename(`${filename}.tmp`, filename);
}

/** Originals remain available until independent decompression matches every byte. */
export async function compressCampaigns(directory) {
  const names = [...new Set((await fs.readdir(directory)).filter(name => name.endsWith('.json') || name.endsWith('.json.gz'))
    .map(name => name.endsWith('.gz') ? name.slice(0, -3) : name).filter(name => name !== 'archive-manifest.json'))].sort();
  const manifest = { schema: 'renaissance/lossless-campaign-archives', version: 1,
    compression: 'gzip', originalsRetainedAtVerification: true, entries: [] };
  for (const name of names) {
    const original = Buffer.from(await readCampaignText(path.join(directory, name)));
    const document = JSON.parse(original.toString('utf8'));
    if (!document.config || !Array.isArray(document.results) || document.status !== 'complete') continue;
    const compressed = gzipSync(original, { level: 9 });
    const output = path.join(directory, `${name}.gz`);
    await fs.writeFile(`${output}.tmp`, compressed);
    await fs.rename(`${output}.tmp`, output);
    const actual = await fs.readFile(output), restored = gunzipSync(actual, { maxOutputLength: MAX_ARCHIVE_BYTES });
    if (!original.equals(restored)) throw new Error(`Lossless verification failed for ${name}`);
    const originalRetained = await fs.access(path.join(directory, name)).then(() => true, () => false);
    manifest.entries.push({ json: name, gzip: `${name}.gz`, bytes: original.length, gzipBytes: actual.length, originalRetained,
      sha256: sha256(original), gzipSha256: sha256(actual), losslessVerified: true,
      schema: document.schema, campaign: document.config.id, candidates: document.results.length,
      failed: document.results.filter(row => row.status === 'failed').length });
  }
  manifest.totalBytes = manifest.entries.reduce((sum, row) => sum + row.bytes, 0);
  manifest.gzipBytes = manifest.entries.reduce((sum, row) => sum + row.gzipBytes, 0);
  manifest.originalsRetainedAtVerification = manifest.entries.every(row => row.originalRetained);
  await writeCampaignAtomic(path.join(directory, 'archive-manifest.json'), manifest);
  return manifest;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) { process.stderr.write('Usage: node campaigns/renaissance-archive-io.mjs RESULT-DIRECTORY\n'); process.exitCode = 1; }
  else compressCampaigns(process.argv[2]).then(result => process.stdout.write(`${JSON.stringify(result, null, 2)}\n`))
    .catch(error => { process.stderr.write(`${error.stack}\n`); process.exitCode = 1; });
}
