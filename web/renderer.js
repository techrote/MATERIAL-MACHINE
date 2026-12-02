import { MATERIALS, MAT, DX, DY } from '../src/core/materials.js';

const colors = MATERIALS.map(m => [1, 3, 5].map(p => parseInt(m.color.slice(p, p + 2), 16)));
const directed = new Set([MAT.WIRE, MAT.SOURCE, MAT.SWITCH, MAT.NOT, MAT.AND, MAT.OR, MAT.XOR,
  MAT.LATCH, MAT.CLOCK, MAT.SENSOR, MAT.PUMP, MAT.PISTON, MAT.PROGRAM, MAT.TISSUE,
  MAT.TIP, MAT.CONVEYOR, MAT.THRESHOLD, MAT.SPLITTER, MAT.SORTER, MAT.VESSEL, MAT.GROWTH_APEX, MAT.SCAFFOLD, MAT.SHUTTLE, MAT.PROBE]);

/** Read-only presentation: this class never changes authoritative world state. */
export class WorldRenderer {
  constructor(canvas, stage) {
    this.canvas = canvas; this.stage = stage;
    this.context = canvas.getContext('2d', { alpha: false });
    this.buffer = document.createElement('canvas');
    this.bufferContext = this.buffer.getContext('2d', { alpha: false });
    this.scale = 1; this.frameMs = 0;
  }
  resize(world) {
    const maxWidth = Math.max(120, this.stage.clientWidth - 32);
    const maxHeight = Math.max(120, this.stage.clientHeight - 32);
    this.scale = Math.max(1, Math.min(16, Math.floor(Math.min(maxWidth / world.width, maxHeight / world.height))));
    this.canvas.width = world.width * this.scale;
    this.canvas.height = world.height * this.scale;
    if (this.buffer.width !== world.width || this.buffer.height !== world.height) {
      this.buffer.width = world.width; this.buffer.height = world.height;
      this.pixels = this.bufferContext.createImageData(world.width, world.height);
    }
    this.context.imageSmoothingEnabled = false;
  }
  point(event, world) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: Math.floor((event.clientX - rect.left) * world.width / rect.width),
      y: Math.floor((event.clientY - rect.top) * world.height / rect.height) };
  }
  render(world, { overlay = 'material', grid = false, chunks = false, annotations = [], probe = null, selection = null, stamp = null } = {}) {
    const start = performance.now();
    if (!this.pixels || this.buffer.width !== world.width || this.buffer.height !== world.height) this.resize(world);
    const data = this.pixels.data;
    for (let i = 0; i < world.size; i++) {
      const mat = world.material[i], base = colors[mat] ?? [255, 0, 255];
      let r = base[0], g = base[1], b = base[2];
      const signal = world.signal[i] / 255;
      if (overlay === 'signal') {
        r = mat ? 30 + 180 * signal : 13; g = mat ? 55 + 200 * signal : 20; b = mat ? 62 + 130 * signal : 27;
      } else if (overlay === 'temperature') {
        const t = Math.max(-1, Math.min(1, (world.temperature[i] - 20) / 140));
        r = 28 + Math.max(0, t) * 227; g = 45 + Math.abs(t) * 80; b = 58 + Math.max(0, -t) * 197;
        if (mat === MAT.EMPTY) { r *= 0.65; g *= 0.65; b *= 0.65; }
      } else if (overlay === 'resource') {
        const q = Math.min(1, Math.log2(1 + world.resource[i]) / 9);
        r = 25 + q * 190; g = 35 + q * 210; b = 30 + q * 95;
      } else if (overlay === 'energy') {
        const q = Math.min(1,Math.log2(1+(world.energy?.[i]??0))/10);
        r=22+q*225;g=25+q*185;b=40+q*65;
      } else if (overlay === 'activity') {
        const x = i % world.width, y = Math.floor(i / world.width);
        const c = Math.floor(y / world.chunkSize) * world.chunkColumns + Math.floor(x / world.chunkSize);
        const awake = world.activeChunks[c];
        r = mat ? 50 : 15; g = awake ? (mat ? 155 : 44) : 28; b = awake ? 115 : (mat ? 68 : 40);
      } else if (overlay === 'program') {
        const s = world.state[i]; r = mat ? 45 + ((world.program[i] * 47) % 150) : 13;
        g = mat ? 70 + Math.min(185, s * 7) : 20; b = mat ? 100 + (world.orientation[i] * 35) : 27;
      } else if (signal > 0) {
        r += (226 - r) * signal * 0.8; g += (255 - g) * signal * 0.8; b += (210 - b) * signal * 0.8;
      }
      const p = i * 4; data[p] = r; data[p + 1] = g; data[p + 2] = b; data[p + 3] = 255;
    }
    this.bufferContext.putImageData(this.pixels, 0, 0);
    const ctx = this.context, s = this.scale;
    ctx.drawImage(this.buffer, 0, 0, this.canvas.width, this.canvas.height);
    if (s >= 6 && (overlay === 'material' || overlay === 'signal')) {
      ctx.lineWidth = 1;
      for (let i = 0; i < world.size; i++) {
        if (!directed.has(world.material[i])) continue;
        const x = (i % world.width + 0.5) * s, y = (Math.floor(i / world.width) + 0.5) * s;
        const d = world.orientation[i], dx = DX[d], dy = DY[d], n = s * 0.28;
        ctx.strokeStyle = world.signal[i] > 127 ? '#1e5146' : '#15272cc0';
        ctx.beginPath(); ctx.moveTo(x - dx * n, y - dy * n); ctx.lineTo(x + dx * n, y + dy * n);
        ctx.lineTo(x + dx * n * 0.1 - dy * n * 0.7, y + dy * n * 0.1 + dx * n * 0.7);
        ctx.moveTo(x + dx * n, y + dy * n); ctx.lineTo(x + dx * n * 0.1 + dy * n * 0.7, y + dy * n * 0.1 - dx * n * 0.7); ctx.stroke();
      }
    }
    if (grid && s >= 4) this.lines(world, 1, '#101a2444');
    if (chunks) this.lines(world, world.chunkSize, '#97c5b455');
    ctx.font = '9px ui-monospace, monospace'; ctx.textBaseline = 'top';
    for (const label of annotations) {
      const x = label.x * s, y = label.y * s;
      const textWidth = Math.min(ctx.measureText(label.text).width, this.canvas.width - x - 4);
      ctx.fillStyle = '#101b24e8'; ctx.fillRect(x - 2, y - 2, textWidth + 5, 14);
      ctx.fillStyle = '#8aa8b7'; ctx.fillText(label.text, x, y, Math.max(1, textWidth));
    }
    if (probe && world.index(probe.x, probe.y) >= 0) {
      ctx.strokeStyle = '#fff0bd'; ctx.lineWidth = 1.5;
      ctx.strokeRect(probe.x * s - 1, probe.y * s - 1, s + 2, s + 2);
    }
    if (selection) {
      ctx.strokeStyle='#fff0bd';ctx.fillStyle='#fff0bd18';ctx.lineWidth=2;
      ctx.fillRect(selection.x*s,selection.y*s,selection.width*s,selection.height*s);
      ctx.strokeRect(selection.x*s,selection.y*s,selection.width*s,selection.height*s);
    }
    if(stamp){
      const b=stamp.blueprint;ctx.globalAlpha=.5;
      for(let y=0;y<b.height;y++)for(let x=0;x<b.width;x++){
        const cell=b.cells[y*b.width+x];if(cell[0]===MAT.EMPTY)continue;
        const color=colors[cell[0]];ctx.fillStyle=`rgb(${color.join(',')})`;
        ctx.fillRect((stamp.x+x)*s,(stamp.y+y)*s,s,s);
      }
      ctx.globalAlpha=1;ctx.strokeStyle='#d8e6b0';ctx.lineWidth=2;ctx.strokeRect(stamp.x*s,stamp.y*s,b.width*s,b.height*s);
    }
    this.frameMs = performance.now() - start;
  }
  lines(world, stride, color) {
    const ctx = this.context, s = this.scale;
    ctx.beginPath(); ctx.strokeStyle = color; ctx.lineWidth = 1;
    for (let x = 0; x <= world.width; x += stride) { ctx.moveTo(x * s + 0.5, 0); ctx.lineTo(x * s + 0.5, world.height * s); }
    for (let y = 0; y <= world.height; y += stride) { ctx.moveTo(0, y * s + 0.5); ctx.lineTo(world.width * s, y * s + 0.5); }
    ctx.stroke();
  }
}
