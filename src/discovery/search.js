import { ENGINE_VERSION, SEMANTICS_VERSION } from '../version.js';
import { encodeWorld, decodeWorld, validateWorldDocument } from '../io/world-format.js';
import { createGenome, validateGenome, mutateGenome, instantiateGenome, measureGenomeWorld,
  genomeRandom, discoveryHash, DISCOVERY_DOMAINS, LIFT_SLOTS, LIFT_ENERGY_BUDGET, TISSUE_RESOURCE_BUDGET,
  REPAIR_DAMAGE, REPAIR_RESOURCE_BUDGET } from './genome.js';

export const DISCOVERY_SCHEMA = 'material-machine/quality-diversity';
export const DISCOVERY_ALGORITHM = 'bounded-material-map-elites-1';
const clone = value => JSON.parse(JSON.stringify(value));
const canonical = value => Array.isArray(value) ? `[${value.map(canonical).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}` : JSON.stringify(value);
const pause = () => new Promise(resolve => setTimeout(resolve, 0));
const clamp01 = value => Math.max(0, Math.min(1, value));
const descriptorAxes = domain => domain === 'lift' ? ['utilization', 'controllerDuty']
  : domain === 'repair' ? ['coverage', 'templateSpan'] : ['reach', 'branching'];
const integer = (value, fallback, low, high, label) => {
  value ??= fallback;
  if (!Number.isInteger(value) || value < low || value > high) throw new RangeError(`${label} must be an integer in ${low}..${high}`);
  return value;
};
const object = (value, label) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${label} must be an object`);
};

export function validateDiscoveryConfig(input = {}) {
  object(input, 'Discovery config');
  const domains = input.domains ?? ['lift', 'tissue'];
  if (!Array.isArray(domains) || !domains.length || domains.length > DISCOVERY_DOMAINS.length || new Set(domains).size !== domains.length || domains.some(domain => !DISCOVERY_DOMAINS.includes(domain))) throw new RangeError('Discovery needs unique supported domains');
  const energyMode = input.energyMode ?? 'finite';
  if (!['finite', 'ideal'].includes(energyMode)) throw new RangeError('energyMode must be finite or ideal');
  const candidates = integer(input.candidates, 128, 1, 4096, 'candidates');
  const ticks = integer(input.ticks, 240, 1, 5000, 'ticks');
  if (candidates * ticks * 1600 * 4 > 8e9) throw new RangeError('Discovery exceeds eight billion cell-ticks; split the campaign');
  const seed = integer(input.seed, 20261202, 0, 0xffffffff, 'seed');
  const id = input.id ?? `material-renaissance-${seed}`;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(id)) throw new RangeError('Campaign id requires 1–80 plain identifier characters');
  const bases = input.bases ?? [];
  if (!Array.isArray(bases) || bases.length > 128) throw new RangeError('At most 128 initial genomes are supported');
  const normalizedBases = bases.map(validateGenome);
  if (normalizedBases.some(genome => !domains.includes(genome.domain))) throw new RangeError('Base genome lies outside campaign domains');
  if (input.strategy !== undefined && !['map-elites', 'random'].includes(input.strategy)) throw new RangeError('strategy must be map-elites or random');
  if (input.parentSelection !== undefined && !['uniform', 'tournament'].includes(input.parentSelection)) throw new RangeError('Unknown elite parent selection');
  const baseLineage = input.baseLineage;
  if (baseLineage !== undefined) {
    object(baseLineage, 'baseLineage');
    if (Object.keys(baseLineage).length > 128) throw new RangeError('Too many founder lineage records');
    for (const [identity, origin] of Object.entries(baseLineage)) {
      object(origin, 'founder origin');
      if (!normalizedBases.some(genome => discoveryHash(genome) === identity) || typeof origin.campaign !== 'string' || typeof origin.candidate !== 'string' || origin.campaign.length > 80 || origin.candidate.length > 160) throw new RangeError('Invalid founder lineage');
    }
  }
  if (input.damageTargets !== undefined && (!Array.isArray(input.damageTargets) || !input.damageTargets.length || input.damageTargets.length > 12 || new Set(input.damageTargets).size !== input.damageTargets.length || input.damageTargets.some(x => !Number.isInteger(x) || x < 6 || x > 31))) throw new RangeError('damageTargets must contain 1–12 unique channel positions in 6..31');
  if (input.damageTick !== undefined) integer(input.damageTick, undefined, 32, 1000, 'damageTick');
  if (domains.includes('repair') && ticks < (input.damageTick ?? 40) + 40) throw new RangeError('Repair evaluation needs at least forty ticks after the damage intervention');
  return { id, seed, domains: [...domains], energyMode, candidates, ticks,
    bins: integer(input.bins, 8, 2, 32, 'bins'), mutations: integer(input.mutations, 2, 1, 16, 'mutations'),
    sampleEvery: integer(input.sampleEvery, Math.max(1, Math.floor(ticks / 12)), 1, ticks, 'sampleEvery'),
    batchTicks: integer(input.batchTicks, 8, 1, 64, 'batchTicks'), bases: normalizedBases,
    ...(input.strategy ? { strategy: input.strategy } : {}), ...(input.damageTargets ? { damageTargets: [...input.damageTargets] } : {}),
    ...(input.damageTick !== undefined ? { damageTick: input.damageTick } : {}),
    ...(input.parentSelection ? { parentSelection: input.parentSelection } : {}), ...(baseLineage ? { baseLineage: clone(baseLineage) } : {}) };
}

function scenariosFor(genome, config) {
  return genome.domain === 'lift' ? ['intact', ...(config.energyMode === 'finite' ? ['no-energy'] : []), 'no-actuation', 'blind-sensors']
    : genome.domain === 'repair' ? ['intact', 'no-resource', 'no-template', 'undamaged'] : ['intact', 'no-resource', 'no-growth'];
}

function prepareEvaluation(genome, config) {
  const scenarios = scenariosFor(genome, config), worlds = {}, trackers = {}, samples = [];
  for (const scenario of scenarios) {
    const world = instantiateGenome(genome, { energyMode: config.energyMode, control: scenario });
    worlds[scenario] = world;
    trackers[scenario] = { initialWater: world.count(3), initialEnergy: world.energy ? Array.from(world.energy).reduce((a, b) => a + b, 0) : undefined,
      initialResource: Array.from(world.resource).reduce((a, b) => a + b, 0),
      actuatorMoves: 0, instructions: 0, highControllerSamples: 0, tickSamples: 0,
      ...(genome.domain === 'repair' ? { damage: [...(config.damageTargets ?? REPAIR_DAMAGE)], firstOutageTick: null, lastOutageTick: null, firstRecoveryTick: null, outageTicks: 0 } : {}) };
    samples.push({ tick: 0, scenario, ...measureGenomeWorld(world, genome, trackers[scenario]) });
  }
  return { worlds, state: { tick: 0, scenarios, trackers, samples, snapshots: {}, ...(genome.domain === 'repair' ? { interventions: [] } : {}) } };
}

function advanceEvaluation(worlds, evaluation, genome, config) {
  const batch = Math.min(config.batchTicks, config.ticks - evaluation.tick,
    config.sampleEvery - evaluation.tick % config.sampleEvery);
  for (let n = 0; n < batch; n++) {
    if (genome.domain === 'repair' && evaluation.tick === (config.damageTick ?? 40)) {
      for (const scenario of evaluation.scenarios) {
        if (scenario === 'undamaged') continue;
        const world = worlds[scenario], targets = evaluation.trackers[scenario].damage;
        const beforeHash = world.hash();
        for (const x of targets) world.clearCell(x, 14);
        evaluation.interventions.push({ tick: evaluation.tick, scenario, kind: 'erase-channel', targets: [...targets], beforeHash, afterHash: world.hash() });
      }
    }
    for (const scenario of evaluation.scenarios) {
      const world = worlds[scenario], tracker = evaluation.trackers[scenario];
      world.step(); tracker.actuatorMoves += world.metrics.actuatorMoves;
      tracker.instructions += world.metrics.instructions ?? 0; tracker.tickSamples++;
      if (genome.domain === 'lift') tracker.highControllerSamples += LIFT_SLOTS.reduce((total, { x, y }) => total + Number(world.signal[world.index(x, y)] >= 128), 0);
      if (genome.domain === 'repair' && evaluation.tick >= (config.damageTick ?? 40)) {
        const high = world.signal[world.index(33, 14)] >= 128;
        if (!high) { tracker.outageTicks++; tracker.firstOutageTick ??= world.tickCount; tracker.lastOutageTick = world.tickCount; }
        if (high && tracker.firstOutageTick !== null && tracker.firstRecoveryTick === null) tracker.firstRecoveryTick = world.tickCount;
      }
    }
    evaluation.tick++;
  }
  if (evaluation.tick % config.sampleEvery === 0 || evaluation.tick === config.ticks) {
    for (const scenario of evaluation.scenarios) {
      const measurement = measureGenomeWorld(worlds[scenario], genome, evaluation.trackers[scenario]);
      if (!measurement.balance || measurement.energyBalance === false) throw new Error(`Accounting failure in ${scenario}`);
      if (genome.domain === 'lift' && measurement.totalWater !== evaluation.trackers[scenario].initialWater) throw new Error(`Water inventory changed in ${scenario}`);
      evaluation.samples.push({ tick: evaluation.tick, scenario, ...measurement });
    }
  }
}

function finishEvaluation(worlds, evaluation, genome, config) {
  const controls = {};
  for (const scenario of evaluation.scenarios) {
    const world = worlds[scenario], tracker = evaluation.trackers[scenario];
    controls[scenario] = { ...measureGenomeWorld(world, genome, tracker), hash: world.hash(),
      actuatorMoves: tracker.actuatorMoves, instructions: tracker.instructions,
      controllerDuty: tracker.tickSamples ? tracker.highControllerSamples / (tracker.tickSamples * LIFT_SLOTS.length) : 0,
      ...(genome.domain === 'repair' ? { firstOutageTick: tracker.firstOutageTick, firstRecoveryTick: tracker.firstRecoveryTick,
        sustainedRecoveryTick: world.signal[world.index(33, 14)] >= 128 && tracker.lastOutageTick !== null ? tracker.lastOutageTick + 1 : null, outageTicks: tracker.outageTicks } : {}) };
  }
  const intact = controls.intact;
  let quality, descriptors, causal, functional;
  if (genome.domain === 'lift') {
    const unpowered = controls['no-energy']?.elevatedWater ?? 0;
    const inactive = controls['no-actuation'].elevatedWater;
    const physicalWork = Math.max(0, intact.elevatedWater - Math.max(unpowered, inactive));
    const sensorDependentWork = Math.max(0, intact.elevatedWater - controls['blind-sensors'].elevatedWater);
    causal = { physicalWork, sensorDependentWork, energyDependent: config.energyMode === 'finite' && physicalWork > 0 && unpowered === 0,
      actuationDependent: physicalWork > 0 && inactive === 0, sensorDependent: sensorDependentWork > 0 };
    functional = physicalWork > 0;
    const utilization = config.energyMode === 'finite' ? clamp01(intact.energySpent / LIFT_ENERGY_BUDGET) : clamp01(intact.actuatorMoves / 48);
    quality = clamp01(physicalWork / 12) * 0.85 + clamp01(sensorDependentWork / 12) * 0.15;
    descriptors = { utilization, controllerDuty: intact.controllerDuty };
  } else if (genome.domain === 'repair') {
    const control = controls['no-resource'], noTemplate = controls['no-template'], undamaged = controls.undamaged;
    functional = intact.functional && !control.functional && !noTemplate.functional && undamaged.functional;
    causal = { resourceDependent: intact.restoredTargets > control.restoredTargets,
      templateDependent: intact.restoredTargets > noTemplate.restoredTargets,
      functionalRecovery: functional, demonstratedOutage: intact.firstOutageTick !== null,
      materialBudgetIdentity: intact.remainingResource + intact.resourceSpent === REPAIR_RESOURCE_BUDGET,
      repairCostMultiple: intact.resourceSpent % 8 === 0 };
    quality = (functional ? 0.8 : 0) + 0.2 * intact.restoredTargets / intact.damageTargets;
    descriptors = { coverage: intact.restoredTargets / intact.damageTargets,
      templateSpan: (Math.max(...genome.genes.locations) - Math.min(...genome.genes.locations)) / 25 };
  } else {
    const resourceControl = controls['no-resource'], growthControl = controls['no-growth'];
    const functionalTargets = Math.max(0, intact.reachedTargets - Math.max(resourceControl.reachedTargets, growthControl.reachedTargets));
    causal = { functionalTargets, resourceDependent: intact.growthCells > 0 && resourceControl.growthCells === 0,
      growthDependent: intact.growthCells > 0 && growthControl.growthCells === 0,
      materialBudgetIdentity: intact.remainingResource + intact.resourceSpent === TISSUE_RESOURCE_BUDGET,
      constructionCostIdentity: intact.resourceSpent === intact.growthCells * 12 };
    functional = functionalTargets > 0;
    quality = functionalTargets / 3 * 0.8 + clamp01(intact.growthCells / 64) * 0.2;
    descriptors = { reach: clamp01(intact.spanX / 34), branching: clamp01(intact.tips / 16) };
  }
  if (!intact.balance || intact.energyBalance === false) throw new Error('Final inventory audit failed');
  return { controls, quality, descriptors, causal, functional, samples: evaluation.samples,
    ...(evaluation.interventions ? { interventions: evaluation.interventions } : {}),
    disposition: functional ? 'CANDIDATE' : 'LAB',
    interpretation: genome.domain === 'lift' ? 'Actual water transported into an elevated basin by bounded local programs; finite energy is a model token budget, not joules.'
      : genome.domain === 'repair' ? 'Finite local templates reconstruct explicitly damaged channel sites. Restoration depends on surviving templates and resources; damage to those templates is a retained failure case.'
        : 'Resource-paid growth reaches physical contact sensors; no claim of locomotion, autonomous reproduction, or general-purpose organism.' };
}

function saveEvaluation(worlds, state) {
  state.snapshots = Object.fromEntries(state.scenarios.map(scenario => [scenario,
    encodeWorld(worlds[scenario], { kind: 'snapshot', name: `Discovery continuation · ${scenario}` })]));
}

export async function evaluateGenome(input, options = {}, hooks = {}) {
  const genome = validateGenome(input), config = validateDiscoveryConfig({ ...options, domains: [genome.domain], candidates: 1, bases: [], baseLineage: undefined });
  const { worlds, state } = prepareEvaluation(genome, config);
  while (state.tick < config.ticks) {
    if (hooks.shouldStop?.()) { saveEvaluation(worlds, state); return { status: 'paused', genome, config, evaluation: state }; }
    advanceEvaluation(worlds, state, genome, config);
    await hooks.onProgress?.({ tick: state.tick, total: config.ticks }); await pause();
  }
  return { status: 'complete', genome, identity: discoveryHash(genome), ...finishEvaluation(worlds, state, genome, config) };
}

export function createDiscovery(input = {}) {
  const config = validateDiscoveryConfig(input);
  return { schema: DISCOVERY_SCHEMA, version: 1, algorithm: DISCOVERY_ALGORITHM, engine: ENGINE_VERSION, semantics: SEMANTICS_VERSION,
    config, configIdentity: discoveryHash(config), rngState: config.seed, nextIndex: 0, results: [], archive: {}, archiveHistory: [], pending: null, status: 'ready' };
}

function prepareCandidate(state) {
  const index = state.nextIndex, config = state.config, domain = config.domains[index % config.domains.length];
  const seed = (genomeRandom(state) * 4294967296) >>> 0;
  const parents = Object.keys(state.archive).sort().filter(cell => cell.startsWith(`${domain}:`)).map(cell => state.results[state.archive[cell]]);
  const bases = config.bases.filter(genome => genome.domain === domain);
  let genome, operations = [], parent = null, generation;
  if (index < config.domains.length) {
    genome = bases[0] ?? createGenome(domain, seed); generation = 'calibration-founder';
    parent = config.baseLineage?.[discoveryHash(genome)]?.candidate ?? null;
    if (parent) generation = 'reseeded-archive-founder';
  } else if (config.strategy !== 'random' && parents.length && genomeRandom(state) < 0.8) {
    let selected = parents[Math.floor(genomeRandom(state) * parents.length)];
    if (config.parentSelection === 'tournament') {
      for (let draw = 1; draw < 5; draw++) {
        const contender = parents[Math.floor(genomeRandom(state) * parents.length)];
        if (contender.quality > selected.quality) selected = contender;
      }
    }
    parent = selected.id;
    ({ genome, operations } = mutateGenome(selected.genome, seed, { mutations: config.mutations })); generation = 'elite-mutation';
  } else {
    const base = bases.length ? bases[Math.floor(genomeRandom(state) * bases.length)] : createGenome(domain, seed);
    parent = config.baseLineage?.[discoveryHash(base)]?.candidate ?? null;
    const mutations = config.strategy === 'random' ? config.mutations : 1 + Math.floor(genomeRandom(state) * Math.min(8, config.mutations * 2));
    ({ genome, operations } = mutateGenome(base, seed, { mutations })); generation = config.strategy === 'random' ? 'random-founder-mutation' : 'founder-mutation';
  }
  const { worlds, state: evaluation } = prepareEvaluation(genome, config);
  state.pending = { index, id: `${config.id}-${String(index + 1).padStart(4, '0')}`, genome, identity: discoveryHash(genome), parent, operations, generation, evaluation };
  return worlds;
}

function finalize(state, worlds) {
  const pending = state.pending, evaluated = finishEvaluation(worlds, pending.evaluation, pending.genome, state.config);
  const bin = value => Math.min(state.config.bins - 1, Math.floor(clamp01(value) * state.config.bins));
  const cell = `${pending.genome.domain}:${Object.values(evaluated.descriptors).map(bin).join(':')}`;
  const result = { index: pending.index, id: pending.id, identity: pending.identity, genome: pending.genome,
    parent: pending.parent, operations: pending.operations, generation: pending.generation, status: 'ok', cell, ...evaluated };
  const incumbent = state.archive[cell] === undefined ? null : state.results[state.archive[cell]];
  // Nonfunctional partial structures can seed a domain's search, but are never
  // silently promoted as successful machines; disposition and controls persist.
  result.archiveAccepted = result.quality > 0 && (!incumbent || result.quality > incumbent.quality);
  result.rejection = result.archiveAccepted ? null : result.quality === 0 ? 'no-measured-quality' : 'equal-or-stronger-cell-incumbent';
  state.results.push(result);
  if (result.archiveAccepted) {
    state.archive[cell] = result.index;
    state.archiveHistory.push({ evaluation: result.index + 1, cell, candidate: result.id, previous: incumbent?.id ?? null, quality: result.quality, occupied: Object.keys(state.archive).length });
  }
  state.nextIndex++; state.pending = null;
  return result;
}

function summarize(state) {
  const domains = {};
  for (const domain of state.config.domains) {
    const results = state.results.filter(result => result.genome.domain === domain), cells = Object.keys(state.archive).filter(cell => cell.startsWith(`${domain}:`));
    domains[domain] = { evaluated: results.length, functional: results.filter(result => result.functional).length,
      occupied: cells.length, capacity: state.config.bins ** 2, coverage: cells.length / state.config.bins ** 2,
      bestQuality: Math.max(0, ...results.filter(result => result.status === 'ok').map(result => result.quality)) };
  }
  return { completed: state.nextIndex, requested: state.config.candidates, failed: state.results.filter(result => result.status === 'failed').length,
    functional: state.results.filter(result => result.functional).length, occupied: Object.keys(state.archive).length, domains };
}

export function validateDiscoveryCheckpoint(input) {
  object(input, 'Discovery checkpoint');
  if (input.schema !== DISCOVERY_SCHEMA || input.version !== 1 || input.algorithm !== DISCOVERY_ALGORITHM || input.engine !== ENGINE_VERSION || input.semantics !== SEMANTICS_VERSION) throw new RangeError('Unsupported discovery continuation');
  const config = validateDiscoveryConfig(input.config);
  if (input.configIdentity !== discoveryHash(config)) throw new RangeError('Configuration identity differs; start a new campaign for edited conditions');
  integer(input.rngState, undefined, 0, 0xffffffff, 'rngState'); integer(input.nextIndex, undefined, 0, config.candidates, 'nextIndex');
  if (!Array.isArray(input.results) || input.results.length !== input.nextIndex || !Array.isArray(input.archiveHistory)) throw new RangeError('Incomplete discovery history');
  const reconstructedArchive = {}, reconstructedHistory = [], identifiers = new Set();
  for (let index = 0; index < input.results.length; index++) {
    const result = input.results[index], genome = validateGenome(result.genome);
    if (result.index !== index || genome.domain !== config.domains[index % config.domains.length] || result.identity !== discoveryHash(genome)) throw new RangeError('Candidate identity or domain order differs');
    if (!['ok', 'failed'].includes(result.status) || result.status === 'ok' && (!Number.isFinite(result.quality) || result.quality < 0)) throw new RangeError('Invalid candidate outcome');
    if (typeof result.id !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(result.id) || identifiers.has(result.id)) throw new RangeError('Candidate identifiers must be unique portable identifiers');
    identifiers.add(result.id);
    if (result.status === 'failed') {
      if (result.archiveAccepted !== false) throw new RangeError('Failed candidates cannot enter the archive');
      continue;
    }
    if (!result.descriptors || Object.values(result.descriptors).length !== 2 || Object.values(result.descriptors).some(value => !Number.isFinite(value) || value < 0 || value > 1)) throw new RangeError('Invalid candidate descriptors');
    const bin = value => Math.min(config.bins - 1, Math.floor(value * config.bins));
    const axes = descriptorAxes(genome.domain);
    if (axes.some(axis => !Object.hasOwn(result.descriptors, axis))) throw new RangeError('Descriptor axes differ from the domain');
    const cell = `${genome.domain}:${axes.map(axis => bin(result.descriptors[axis])).join(':')}`;
    if (result.cell !== cell) throw new RangeError('Descriptor values disagree with the archive cell');
    const incumbent = reconstructedArchive[cell] === undefined ? null : input.results[reconstructedArchive[cell]];
    const accepted = result.quality > 0 && (!incumbent || result.quality > incumbent.quality);
    if (result.archiveAccepted !== accepted) throw new RangeError('Candidate acceptance disagrees with its recorded comparison');
    if (accepted) {
      reconstructedArchive[cell] = index;
      reconstructedHistory.push({ evaluation: index + 1, cell, candidate: result.id, previous: incumbent?.id ?? null,
        quality: result.quality, occupied: Object.keys(reconstructedArchive).length });
    }
    const scenarios = scenariosFor(genome, config);
    if (!result.controls || JSON.stringify(Object.keys(result.controls).sort()) !== JSON.stringify([...scenarios].sort()) || typeof result.functional !== 'boolean') throw new RangeError('Candidate controls or function record differ');
    if (!Array.isArray(result.samples) || !result.samples.length || result.samples[0].tick !== 0 || result.samples.at(-1).tick !== config.ticks) throw new RangeError('Candidate observations are incomplete');
  }
  object(input.archive, 'archive');
  for (const [cell, index] of Object.entries(input.archive)) {
    integer(index, undefined, 0, input.results.length - 1, 'archive index');
    if (input.results[index].cell !== cell || input.results[index].status !== 'ok') throw new RangeError('Mismatched archive cell');
  }
  if (canonical(input.archive) !== canonical(reconstructedArchive) || canonical(input.archiveHistory) !== canonical(reconstructedHistory)) throw new RangeError('Archive or archive evolution differs from the complete result history');
  if (!['ready', 'running', 'paused', 'complete'].includes(input.status) || input.status === 'complete' && (input.nextIndex !== config.candidates || input.pending)) throw new RangeError('Inconsistent campaign completion status');
  if (input.pending) {
    const pending = input.pending, genome = validateGenome(pending.genome), evaluation = pending.evaluation;
    if (pending.index !== input.nextIndex || pending.identity !== discoveryHash(genome) || genome.domain !== config.domains[input.nextIndex % config.domains.length]) throw new RangeError('Invalid pending candidate');
    if (typeof pending.id !== 'string' || !/^[a-zA-Z0-9_-]{1,160}$/.test(pending.id) || identifiers.has(pending.id)) throw new RangeError('Invalid pending candidate identifier');
    integer(evaluation.tick, undefined, 0, config.ticks, 'pending tick');
    if (JSON.stringify(evaluation.scenarios) !== JSON.stringify(scenariosFor(genome, config))) throw new RangeError('Pending controls differ');
    for (const scenario of evaluation.scenarios) {
      const doc = validateWorldDocument(evaluation.snapshots[scenario]);
      const initial = instantiateGenome(genome, { energyMode: config.energyMode, control: scenario });
      const width = genome.domain === 'lift' || genome.domain === 'repair' ? 40 : 36;
      const height = genome.domain === 'repair' ? 28 : width;
      if (doc.tick !== evaluation.tick || doc.seed !== genome.seed || doc.width !== width || doc.height !== height) throw new RangeError('Invalid pending world');
      if (doc.kind !== 'snapshot' || doc.energyMode !== initial.energyMode || canonical(doc.programs) !== canonical(initial.programs)) throw new RangeError('Pending world physics or programs differ from the candidate');
      const tracker = evaluation.trackers[scenario];
      if (!tracker || tracker.tickSamples !== evaluation.tick || !Number.isFinite(tracker.actuatorMoves) || tracker.actuatorMoves < 0) throw new RangeError('Invalid pending observation counters');
      const initialEnergy = initial.energy ? Array.from(initial.energy).reduce((a, b) => a + b, 0) : undefined;
      const initialResource = Array.from(initial.resource).reduce((a, b) => a + b, 0);
      if (tracker.initialEnergy !== initialEnergy || tracker.initialResource !== initialResource || tracker.initialWater !== initial.count(3)) throw new RangeError('Pending initial inventory counters differ from their construction');
      if (![tracker.actuatorMoves, tracker.instructions, tracker.highControllerSamples].every(value => Number.isSafeInteger(value) && value >= 0) || tracker.highControllerSamples > evaluation.tick * LIFT_SLOTS.length) throw new RangeError('Invalid pending computation counters');
    }
  }
  return clone({ ...input, config });
}

/** Same-family archive competition and deterministic bounded local mutations. */
export async function runDiscovery(input = {}, hooks = {}) {
  const state = input.schema === DISCOVERY_SCHEMA ? validateDiscoveryCheckpoint(input) : createDiscovery(input);
  const maxEvaluations = integer(hooks.maxEvaluations, state.config.candidates, 0, state.config.candidates, 'maxEvaluations');
  const checkpointEvery = integer(hooks.checkpointEvery, 1, 1, 4096, 'checkpointEvery');
  const startIndex = state.nextIndex;
  let worlds = state.pending ? Object.fromEntries(state.pending.evaluation.scenarios.map(scenario => [scenario, decodeWorld(state.pending.evaluation.snapshots[scenario]).world])) : null;
  state.status = 'running'; delete state.summary;
  while (state.nextIndex < state.config.candidates && state.nextIndex - startIndex < maxEvaluations) {
    if (hooks.shouldStop?.()) break;
    let result;
    try {
      if (!state.pending) worlds = prepareCandidate(state);
      advanceEvaluation(worlds, state.pending.evaluation, state.pending.genome, state.config);
      if (state.pending.evaluation.tick === state.config.ticks) result = finalize(state, worlds);
    } catch (error) {
      if (!state.pending) throw error;
      const pending = state.pending;
      result = { index: pending.index, id: pending.id, identity: pending.identity, genome: pending.genome,
        parent: pending.parent, operations: pending.operations, generation: pending.generation,
        status: 'failed', disposition: 'REJECT', error: String(error?.message ?? error), failedTick: pending.evaluation.tick,
        archiveAccepted: false, functional: false };
      state.results.push(result); state.nextIndex++; state.pending = null;
    }
    await hooks.onProgress?.({ completed: state.nextIndex, total: state.config.candidates, pendingTick: state.pending?.evaluation.tick ?? null,
      candidate: result ?? null, archiveCells: Object.keys(state.archive).length });
    if (result) {
      worlds = null;
      if (state.nextIndex % checkpointEvery === 0 || state.nextIndex === state.config.candidates) await hooks.onCheckpoint?.(clone({ ...state, summary: summarize(state) }));
    }
    await pause();
  }
  if (state.pending) saveEvaluation(worlds, state.pending.evaluation);
  state.status = state.nextIndex === state.config.candidates ? 'complete' : 'paused';
  state.summary = summarize(state);
  return state;
}

export function discoveryElites(input) {
  const state = validateDiscoveryCheckpoint(input);
  return Object.keys(state.archive).sort().map(cell => clone(state.results[state.archive[cell]]));
}
