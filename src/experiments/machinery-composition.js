import { createWorld, MAT } from '../engine.js';
import { CELL_FIELDS } from '../core/world.js';
import { captureBlueprint, stampBlueprint } from '../io/blueprints.js';
import { AUTONOMOUS_MACHINES } from './autonomous-machines.js';

export const COMPOSITION_CASES=Object.freeze([
  {id:'sparse-256',width:256,height:256,columns:1,rows:1,pitch:16,x:112,y:112,only:'reciprocating-shuttle'},
  {id:'modular-bank-128',width:128,height:128,columns:4,rows:2,pitch:16,x:16,y:16},
  {id:'populated-128',width:128,height:128,columns:8,rows:8,pitch:16,x:0,y:0},
].map(Object.freeze));

// Authored placement before stepping only. All operation remains local.
function reference(machine,seed,ticks){
  const w=createWorld({width:machine.width,height:machine.height,seed,energyMode:'finite'});
  machine.setup(w);
  // Reject a future edit that would silently truncate the authored tile.
  for(let i=0;i<w.size;i++){
    if(i%w.width>=12||Math.floor(i/w.width)>=12){
      if(w.material[i]!==MAT.EMPTY||w.resource[i]||w.energy[i]||w.signal[i]||w.temperature[i]!==20){
        throw new Error('Machine exceeds composition tile: '+machine.id);
      }
    }
  }
  const blueprint=captureBlueprint(w,{x:0,y:0,width:12,height:12},{name:machine.name});
  w.step(ticks);
  if(!machine.success(machine.measure(w)))throw new Error('Isolated reference failed: '+machine.id);
  return {machine,blueprint,world:w,measurement:machine.measure(w)};
}

export function runComposition(spec,{seed=8101,ticks=96}={}){
  const {width,height,columns,rows,pitch,x,y}=spec;
  if(!COMPOSITION_CASES.includes(spec))throw new Error('Use a registered bounded composition case');
  if(!Number.isInteger(ticks)||ticks<96||ticks>512)throw new Error('Composition ticks must be in 96..512');
  const references=AUTONOMOUS_MACHINES.filter(m=>!spec.only||m.id===spec.only).map(m=>reference(m,seed,ticks));
  const modes=[{mode:'adaptive',sleeping:true},{mode:'dense',sleeping:true},{mode:'dense',sleeping:false}];
  const worlds=modes.map(({mode,sleeping})=>createWorld({width,height,seed,energyMode:'finite',computationMode:mode,sleeping}));
  const placements=[];
  for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
    const r=references[(row*columns+col)%references.length],px=x+col*pitch,py=y+row*pitch;
    for(const w of worlds)stampBlueprint(w,r.blueprint,px,py);
    placements.push({x:px,y:py,r});
  }
  const metrics=modes.map(m=>({...m,visited:0,activeChunks:0,denseTicks:0}));
  const checkpoints=[];let parity=true,audit=true;
  for(let t=0;t<ticks;t++){
    for(let n=0;n<worlds.length;n++){
      const w=worlds[n];w.step();
      const metric=metrics[n];
      metric.visited+=w.metrics.computationVisited??0;
      metric.activeChunks+=w.metrics.activeChunks;
      metric.denseTicks+=Number(w.metrics.computationModeUsed==='dense');
    }
    if((t+1)%32===0||t+1===ticks){
      const hashes=worlds.map(w=>w.hash());
      parity&&=new Set(hashes).size===1;
      audit&&=worlds.every(w=>w.audit().ok);
      checkpoints.push({tick:t+1,hashes});
    }
  }
  const fields=[...CELL_FIELDS,'energy'];let localMismatches=0;
  const world=worlds[0];
  for(const p of placements){
    for(let dy=0;dy<12;dy++)for(let dx=0;dx<12;dx++){
      const a=world.index(p.x+dx,p.y+dy),b=p.r.world.index(dx,dy);
      for(const field of fields)if(world[field][a]!==p.r.world[field][b])localMismatches++;
    }
  }
  const expected={actuations:0,debit:0,work:0,dissipation:0,converted:0,tokens:0,stored:0};
  for(const p of placements)for(const k of Object.keys(expected))expected[k]+=p.r.measurement[k];
  const e=world.energyAudit();
  const observed={actuations:e.committedActuations,debit:e.transportWork+e.dissipated,work:e.transportWork,
    dissipation:e.dissipated,converted:e.converted,tokens:world.count(MAT.NUTRIENT),stored:e.stored};
  const accounting=Object.keys(expected).every(k=>expected[k]===observed[k])&&audit;
  return {id:spec.id,width,height,seed,ticks,machines:placements.length,parity,audit,accounting,
    localMismatches,expected,observed,metrics,checkpoints,ok:parity&&accounting&&localMismatches===0};
}
