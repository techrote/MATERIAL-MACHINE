/** Archive presentation keeps independently scored material domains separate. */
export function balancedCandidates(candidates) {
  const groups = new Map();
  for (const candidate of candidates) {
    const domain = candidate.genome.domain;
    if (!groups.has(domain)) groups.set(domain, []);
    groups.get(domain).push(candidate);
  }
  for (const group of groups.values()) group.sort((a, b) => b.quality - a.quality || a.id.localeCompare(b.id));
  const domains = [...groups.keys()].sort(), result = [];
  for (let index = 0; ; index++) {
    let added = false;
    for (const domain of domains) if (groups.get(domain)[index]) {
      result.push(groups.get(domain)[index]); added = true;
    }
    if (!added) return result;
  }
}

export function candidatePage(candidates, {domain = 'all', page = 0, selected = null, pageSize = 8} = {}) {
  const ordered = balancedCandidates(candidates).filter(candidate =>
    (domain === 'all' || candidate.genome.domain === domain) && (!selected || candidate.id === selected));
  const pages = Math.max(1, Math.ceil(ordered.length / pageSize));
  const current = Math.max(0, Math.min(pages - 1, Math.floor(page) || 0));
  return {candidates: ordered.slice(current * pageSize, (current + 1) * pageSize), page: current, pages, total: ordered.length};
}

export function materialAxes(domain) {
  return domain === 'lift' ? ['utilization', 'controllerDuty']
    : domain === 'repair' ? ['coverage', 'templateSpan'] : ['reach', 'branching'];
}

/** Gzip is a lossless transport, bounded on expanded bytes before JSON parsing. */
export async function readArchiveFile(file, {maxBytes = 128 * 1024 * 1024} = {}) {
  if (file.size > maxBytes) throw new Error(`File exceeds ${maxBytes / 1024 / 1024} MiB`);
  let stream = file.stream();
  if (/\.gz$/i.test(file.name || '')) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Decompress the JSON archive before opening it in this browser.');
    stream = stream.pipeThrough(new DecompressionStream('gzip'));
  }
  const reader = stream.getReader(), chunks = []; let bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read(); if (done) break;
      bytes += value.length;
      if (bytes > maxBytes) throw new Error(`Decompressed archive exceeds ${maxBytes / 1024 / 1024} MiB`);
      chunks.push(value);
    }
  } catch (error) { await reader.cancel().catch(() => {}); throw error; }
  finally { reader.releaseLock(); }
  const data = new Uint8Array(bytes); let offset = 0;
  for (const chunk of chunks) { data.set(chunk, offset); offset += chunk.length; }
  return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(data));
}
