import { createWorkshop } from './workshop.js';
import { MAT, MATERIALS, DIRECTIONS, ENGINE_VERSION } from '../src/engine.js';
import { EXPERIMENTS, instantiateExperiment } from '../src/experiments/index.js';
import { encodeWorld, decodeWorld, MAX_IMPORT_BYTES } from '../src/io/world-format.js';
import { InputRecorder, runReplay } from '../src/io/replay.js';
import { validatePrograms, setPrograms } from '../src/materials/computation.js';
import { WorldRenderer } from './renderer.js';

const $ = id => document.getElementById(id);
const renderer = new WorldRenderer($('world'), $('world-stage'));
let workshop = null;
let world, experiment, recorder, running = false, selected = MAT.WIRE;
let probe = null, pinned = false, checkpoint = null, painting = false, erase = false, lastPoint = null;
let dirty = true, lastFrame = 0, accumulator = 0, lastMetrics = 0, toastTimer, measuredHash = null;

function toast(message, error = false) {
  $('toast').textContent = message; $('toast').classList.toggle('error', error); $('toast').hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, error ? 8000 : 3500);
}
function log(message) {
  const row = document.createElement('li'), tick = document.createElement('span');
  tick.textContent = `t${world?.tickCount ?? 0}`; row.append(tick, document.createTextNode(message));
  $('event-log').prepend(row); while ($('event-log').children.length > 35) $('event-log').lastChild.remove();
}
function guarded(action) {
  try { return action(); } catch (error) { setRunning(false); toast(error.message, true); log(`Refused: ${error.message}`); return undefined; }
}
function setRunning(value) {
  running = value; accumulator = 0;
  $('play-icon').textContent = running ? 'Ⅱ' : '▶'; $('play-label').textContent = running ? 'Pause' : 'Run';
  $('running-status').textContent = running ? 'RUNNING' : 'PAUSED';
  $('running-status').style.color = running ? 'var(--accent)' : 'var(--warm)';
}
function chooseMaterial(id) {
  selected = id; const m = MATERIALS[id];
  $('selected-swatch').style.background = m.color; $('selected-name').textContent = m.name;
  $('selected-description').textContent = m.description; $('selected-id').textContent = `#${id}`;
  $('brush-state').value = m.defaults.state ?? 0; $('brush-resource').value = m.defaults.resource ?? 0;
  $('brush-temperature').value = m.defaults.temperature ?? 20; $('brush-program').value = m.defaults.program ?? 0;
  document.querySelectorAll('.material-button').forEach(b => b.classList.toggle('selected', Number(b.dataset.material) === id));
  workshop?.materialChanged(id);
}
function palette(filter = '') {
  $('material-palette').replaceChildren();
  const families = [...new Set(['computation', 'machine', 'energy', 'active', 'passive', 'fluid', 'thermal', 'reactive', ...MATERIALS.map(m => m.family)])];
  for (const family of families) {
    const list = MATERIALS.filter(m => m.family === family && `${m.name} ${m.key}`.toLowerCase().includes(filter.toLowerCase()));
    if (!list.length) continue;
    const heading = document.createElement('div'); heading.className = 'material-group'; heading.textContent = family;
    $('material-palette').append(heading);
    for (const m of list) {
      const b = document.createElement('button'); b.className = 'material-button'; b.dataset.material = m.id;
      b.title = m.description; b.setAttribute('aria-label', `Select ${m.name}`);
      const swatch = document.createElement('span'); swatch.className = 'swatch'; swatch.style.background = m.color;
      const id = document.createElement('small'); id.textContent = m.id;
      b.append(swatch, document.createTextNode(m.name), id); b.onclick = () => chooseMaterial(m.id);
      b.classList.toggle('selected', m.id === selected); $('material-palette').append(b);
    }
  }
}
function setupActions() {
  $('scene-actions').replaceChildren();
  for (const action of experiment.actions ?? []) {
    const b = document.createElement('button'); b.textContent = action.label; b.dataset.action = action.id;
    b.onclick = () => guarded(() => {
      const cells = action.cells ?? Array.from({length: (action.height ?? 1) * (action.width ?? 1)}, (_, i) =>
        ({x: action.x + i % (action.width ?? 1), y: action.y + Math.floor(i / (action.width ?? 1))}));
      if (!cells.length || cells.length > 4096 || cells.some(cell => !Number.isInteger(cell.x) || !Number.isInteger(cell.y) || world.index(cell.x, cell.y) < 0)) throw new Error('The authored action does not fit this world.');
      for (const cell of cells) {
        const event = { op: action.kind, x: cell.x, y: cell.y };
        if (action.kind === 'paint') { event.material = action.material; event.props = action.props ?? {}; }
        if (action.kind === 'charge') event.energy = action.energy;
        recorder.apply(world, event);
      }
      log(action.label); measuredHash = null; dirty = true; updateMetrics(true);
    });
    $('scene-actions').append(b);
  }
}
function loadScene(id, seed) {
  const next = instantiateExperiment(id, seed === undefined ? {} : { seed });
  setRunning(false); world = next.world; experiment = next.experiment;
  $('scene').querySelector('option[value="imported"]')?.remove();
  $('reseed').disabled = false; $('seed').disabled = false;
  recorder = new InputRecorder(world, experiment.name); checkpoint = null; pinned = false; probe = null;
  $('rewind').disabled = true; $('scene').value = experiment.id; $('seed').value = world.seed;
  $('scene-description').textContent = experiment.description;
  $('scene-category').textContent = experiment.category ?? (experiment.id.includes('organism') ? 'Active matter' : 'Material machines');
  $('world-size').textContent = `${world.width} × ${world.height}`;
  setupActions(); renderer.resize(world); workshop?.worldChanged(); updateMetrics(true); dirty = true; log(`Loaded ${experiment.name}`);
  return world;
}
function showInspector() {
  if (!probe || world.index(probe.x, probe.y) < 0) {
    $('inspector').hidden = true; $('inspector-empty').hidden = false;
    $('inspect-position').textContent = '—'; return;
  }
  const i = world.index(probe.x, probe.y), m = MATERIALS[world.material[i]];
  $('inspect-position').textContent = `${probe.x},${probe.y}${pinned ? ' PINNED' : ''}`;
  $('inspector-empty').hidden = true; $('inspector').hidden = false;
  $('inspector').innerHTML = `<div class="inspector-title"><span class="swatch" style="background:${m.color}"></span>${m.name}</div><div class="inspector-grid"><div><span>SIGNAL</span><b>${world.signal[i]} / 255</b></div><div><span>TEMPERATURE</span><b>${world.temperature[i]}° model</b></div><div><span>RESOURCE</span><b>${world.resource[i]}</b></div><div><span>STATE</span><b>${world.state[i]}</b></div><div><span>FACING</span><b>${DIRECTIONS[world.orientation[i]]}</b></div><div><span>PROGRAMME</span><b>${world.program[i]}</b></div>${world.energy ? `<div><span>ENERGY TOKENS</span><b>${world.energy[i]}</b></div>` : ''}</div><div class="signal-meter"><i style="width:${world.signal[i] / 255 * 100}%"></i></div>`;
}
function updateMetrics(hash = false) {
  if (!world) return;
  const totals = world.measure(), metrics = world.metrics;
  $('tick').textContent = world.tickCount.toLocaleString();
  $('tick-time').innerHTML = `${(metrics.tickMs ?? 0).toFixed(2)} <small>ms</small>`;
  $('occupied').textContent = totals.occupied.toLocaleString();
  $('awake').textContent = `${world.activeChunks.reduce((a, b) => a + b, 0)} / ${world.chunkCount}`;
  $('actuator-moves').textContent = String(metrics.actuatorMoves ?? 0);
  const measurements = { ...experiment.measure(world) };
  if (world.energy) { const e=world.energyAudit(); Object.assign(measurements,{energyStored:e.stored,transportWork:e.transportWork,thermalWork:e.thermalWork,energyDissipated:e.dissipated,energyResidual:e.residual}); }
  $('measurements').replaceChildren();
  for (const [key, value] of Object.entries(measurements)) {
    if (typeof value === 'object') continue;
    const item = document.createElement('div'); item.className = 'measurement';
    const label = document.createElement('span'); label.textContent = key.replace(/([A-Z])/g, ' $1').toLowerCase();
    const v = document.createElement('strong'); v.textContent = typeof value === 'number' ? (Number.isInteger(value) ? value.toLocaleString() : value.toFixed(2)) : String(value);
    item.append(label, v); $('measurements').append(item);
  }
  const passed = experiment.success?.(measurements);
  $('experiment-status').textContent = passed ? 'CRITERIA MET' : experiment.ticks && world.tickCount >= experiment.ticks ? 'CRITERIA NOT MET' : 'OBSERVING';
  const audit = world.audit(); $('balance-status').textContent = audit.ok ? 'Balance accounted' : 'UNEXPLAINED BALANCE CHANGE';
  $('balance-status').style.color = audit.ok ? '#79b69e' : '#f4a48e';
  if (hash) measuredHash = { world, tick: world.tickCount, hash: world.hash() };
  $('state-hash').textContent = measuredHash?.world === world && measuredHash.tick === world.tickCount
    ? measuredHash.hash : 'Measure current state →';
  workshop?.update();
  showInspector();
}
function advance(count = 1) {
  world.step(count); workshop?.afterStep(count); dirty = true; updateMetrics(!running); return world.hash();
}
function brushProperties() {
  return { orientation: Number($('orientation').value), state: Number($('brush-state').value),
    resource: Number($('brush-resource').value), temperature: Number($('brush-temperature').value), program: Number($('brush-program').value), ...(world.energyMode === 'finite' ? { energy: Number($('brush-energy').value) } : {}) };
}
function paint(point) {
  measuredHash = null;
  const radius = Math.floor(Number($('brush-size').value) / 2), props = brushProperties();
  for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
    const x = point.x + dx, y = point.y + dy;
    if (world.index(x, y) < 0) continue;
    recorder.apply(world, erase || selected === MAT.EMPTY ? { op: 'erase', x, y } : { op: 'paint', x, y, material: selected, props });
  }
  dirty = true;
}
function stroke(from, to) {
  const length = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  for (let n = 0; n <= length; n++) paint({ x: Math.round(from.x + (to.x - from.x) * n / Math.max(1, length)), y: Math.round(from.y + (to.y - from.y) * n / Math.max(1, length)) });
}
function download(name, data) {
  const blob = new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  log(`Saved ${name}`);
}
function installImported(next, name, suppliedExperiment = null) {
  setRunning(false); world = next; probe = null; pinned = false; checkpoint = null; $('rewind').disabled = true;
  experiment = { id: 'imported', name, description: 'Imported material state. Historical experiment telemetry is reset; authoritative cell state and tick are preserved.',
    measure: w => ({ occupied: w.measure().occupied, resources: w.measure().resource }), annotations: [], ...(suppliedExperiment||{}) };
  experiment.id = 'imported';
  recorder = new InputRecorder(world, name);
  $('scene').querySelector('option[value="imported"]')?.remove();
  const importedOption = document.createElement('option'); importedOption.value = 'imported';
  importedOption.textContent = name; importedOption.disabled = true; $('scene').append(importedOption);
  $('scene').value = 'imported'; $('seed').value = world.seed;
  $('reseed').disabled = true; $('seed').disabled = true;
  $('scene-description').textContent = experiment.description; $('scene-category').textContent = 'Imported';
  $('world-size').textContent = `${world.width} × ${world.height}`; setupActions(); renderer.resize(world); workshop?.worldChanged(); updateMetrics(true); dirty = true; log(`Loaded ${name}`);
}
function importDocument(text) {
  const doc = typeof text === 'string' ? JSON.parse(text) : text;
  if (doc.schema === 'material-machine/selection') { workshop.importSelection(doc); toast('Selection ready to place.'); return; }
  if (doc.schema === 'material-machine/replay') {
    const result = runReplay(text); installImported(result.world, 'Replayed experiment');
    toast(result.verified ? 'Input stream replayed; final hash verified.' : 'Input stream replayed; no expected final hash was supplied.');
  } else {
    const result = decodeWorld(text); installImported(result.world, result.name); toast(`Loaded ${result.kind}.`);
  }
}
for (const e of EXPERIMENTS) {
  const option = document.createElement('option'); option.value = e.id; option.textContent = e.name; $('scene').append(option);
}
$('material-count').textContent = `${MATERIALS.length} SPECIES`;
$('engine-version').textContent = ENGINE_VERSION;
palette(); chooseMaterial(MAT.WIRE);
$('material-search').oninput = e => palette(e.target.value);
$('brush-size').oninput = () => { $('brush-value').textContent = $('brush-size').value; };
$('scene').onchange = () => guarded(() => loadScene($('scene').value));
$('reseed').onclick = () => guarded(() => loadScene(experiment.id, Number($('seed').value)));
$('toggle-run').onclick = () => setRunning(!running);
$('step').onclick = () => guarded(() => { setRunning(false); advance(1); });
$('step-many').onclick = () => guarded(() => { setRunning(false); advance(32); });
$('reset').onclick = () => guarded(() => {
  if (experiment.id === 'imported') installImported(decodeWorld(recorder.initial).world, experiment.name, experiment);
  else loadScene(experiment.id, Number($('seed').value));
});
for (const id of ['overlay', 'show-grid', 'show-chunks', 'show-labels']) $(id).onchange = () => { dirty = true; };
$('hash-button').onclick = () => { updateMetrics(true); log(`State ${world.hash()}`); };
$('checkpoint').onclick = () => guarded(() => {
  checkpoint = { data: encodeWorld(world, { name: experiment.name }), experiment, activeStats: { ...world.activeStats }, repairNext: workshop?.state.repair?.next??0 };
  $('rewind').disabled = false; toast(`Checkpoint at tick ${world.tickCount}.`); log('Created in-memory checkpoint');
});
$('rewind').onclick = () => guarded(() => {
  if (!checkpoint) return;
  setRunning(false); world = decodeWorld(checkpoint.data).world; experiment = checkpoint.experiment;
  Object.assign(world.activeStats, checkpoint.activeStats); recorder = new InputRecorder(world, experiment.name);
  renderer.resize(world); workshop?.worldChanged({repairNext:checkpoint.repairNext}); updateMetrics(true); dirty = true; log('Restored checkpoint; started a new input recording');
});
$('save-snapshot').onclick = () => guarded(() => download('material-machine-state.json', encodeWorld(world, { name: experiment.name })));
$('save-blueprint').onclick = () => guarded(() => download('material-machine-blueprint.json', encodeWorld(world, { name: experiment.name, kind: 'blueprint' })));
$('save-replay').onclick = () => guarded(() => download('material-machine-replay.json', recorder.document(world)));
$('load-file').onclick = () => { setRunning(false); $('file-input').click(); };
$('file-input').onchange = async () => {
  const file = $('file-input').files[0]; if (!file) return;
  if (file.size > MAX_IMPORT_BYTES) { toast('File exceeds the 48 MiB limit.', true); return; }
  try { importDocument(await file.text()); } catch (error) { toast(error.message, true); log(`Import refused: ${error.message}`); }
  $('file-input').value = '';
};
$('help-button').onclick = () => { setRunning(false); $('help-dialog').showModal(); };
$('program-editor-button').onclick = () => {
  setRunning(false); $('program-json').value = JSON.stringify(world.programs, null, 2); $('program-error').textContent = ''; $('program-dialog').showModal();
};
$('apply-programs').onclick = () => {
  try {
    const programs = validatePrograms(JSON.parse($('program-json').value));
    for (let i = 0; i < world.size; i++) if (world.material[i] === MAT.PROGRAM && world.program[i] >= programs.length) throw new Error(`Cell ${i} would reference a missing programme`);
    setPrograms(world, programs); world.wakeAll(); recorder = new InputRecorder(world, experiment.name);
    $('program-dialog').close(); toast('Validated programme bank applied. Input recording restarted.'); log('Changed programme bank'); dirty = true; updateMetrics(true);
  } catch (error) { $('program-error').textContent = error.message; }
};
$('clear-log').onclick = () => $('event-log').replaceChildren();
$('world').addEventListener('contextmenu', e => e.preventDefault());
$('world').addEventListener('pointerdown', e => guarded(() => {
  e.preventDefault(); $('world').focus();
  const point = renderer.point(e, world);
  if (e.shiftKey) { probe = point; pinned = !pinned; showInspector(); dirty = true; return; }
  if (workshop?.pointerDown(e, point)) { $('world').setPointerCapture(e.pointerId); return; }
  workshop?.beforePaint();
  painting = true; erase = e.button === 2; lastPoint = point;
  $('world').setPointerCapture(e.pointerId); paint(point); updateMetrics(false);
}));
$('world').addEventListener('pointermove', e => guarded(() => {
  const point = renderer.point(e, world);
  workshop?.pointerMove(point);
  $('cursor-position').textContent = `${point.x}, ${point.y}`;
  if (!pinned) { probe = point; showInspector(); }
  if (painting) { stroke(lastPoint ?? point, point); lastPoint = point; }
  dirty = true;
}));
function finishStroke() {
  workshop?.pointerUp();
  if (painting) { log(erase ? 'Cut material' : `Painted ${MATERIALS[selected].name}`); updateMetrics(true); }
  painting = false; lastPoint = null;
}
$('world').addEventListener('pointerup', finishStroke);
$('world').addEventListener('pointercancel', finishStroke);
$('world').addEventListener('lostpointercapture', finishStroke);
document.addEventListener('keydown', event => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName) || document.querySelector('dialog[open]')) return;
  if (event.code === 'Space') { event.preventDefault(); setRunning(!running); }
  if (event.key === '.') guarded(() => { setRunning(false); advance(); });
  if (event.key.toLowerCase() === 'r' && !workshop?.rotateKey()) $('orientation').value = (Number($('orientation').value) + 1) % 4;
  if (event.key === 'Escape') { pinned = false; probe = null; dirty = true; }
});
new ResizeObserver(() => { if (world) { renderer.resize(world); dirty = true; } }).observe($('world-stage'));
document.addEventListener('visibilitychange', () => { accumulator = 0; lastFrame = performance.now(); });
function frame(now) {
  const elapsed = lastFrame ? Math.min(250, now - lastFrame) : 0; lastFrame = now;
  if (running && !document.hidden) {
    accumulator = Math.min(8, accumulator + elapsed * Number($('speed').value) / 1000);
    const start = performance.now(); let steps = 0;
    while (accumulator >= 1 && steps < 8 && performance.now() - start < 12) {
      try { world.step(); workshop?.afterStep(1); } catch (error) { setRunning(false); toast(error.message, true); log(error.message); break; }
      accumulator -= 1; steps++; dirty = true;
    }
  }
  if (dirty && world) {
    renderer.render(world, { overlay: $('overlay').value, grid: $('show-grid').checked, chunks: $('show-chunks').checked,
      annotations: $('show-labels').checked ? experiment.annotations ?? [] : [], probe, ...workshop?.overlay });
    $('render-time').textContent = `${renderer.frameMs.toFixed(2)} ms DRAW`; dirty = false;
  }
  if (now - lastMetrics > 250) { updateMetrics(false); lastMetrics = now; }
  requestAnimationFrame(frame);
}
workshop = createWorkshop({
  world: () => world, experiment: () => experiment,
  record: event => { measuredHash = null; recorder.apply(world, event); },
  install: installImported, setRunning, toast, download, advance,
  changed: () => { dirty = true; },
});
const requestedScene = new URLSearchParams(location.search).get('scene');
const validScene = requestedScene === null || EXPERIMENTS.some(e => e.id === requestedScene);
loadScene(validScene ? requestedScene ?? 'material-computer' : 'material-computer');
if (!validScene) { toast('Unknown requested scene. Loaded the material computer.', true); log('Rejected unknown scene parameter'); }
$('loading').hidden = true;
// Public inspection surface for repeatable browser qualification; no extra solver.
window.materialLab = {
  get world() { return world; }, get experiment() { return experiment; },
  get running() { return running; }, get workshop() { return workshop; }, loadScene, step: advance, setRunning,
  hash: () => world.hash(), snapshot: () => encodeWorld(world), importDocument,
  measure: () => experiment.measure(world), audit: () => world.audit(),
};
requestAnimationFrame(frame);
