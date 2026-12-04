import { writeFileSync } from 'node:fs';
import { createWorld } from '../src/engine.js';
import { AUTONOMOUS_MACHINES } from '../src/experiments/autonomous-machines.js';
import { getExperiment } from '../src/experiments/index.js';
import { captureBlueprint, stampBlueprint } from '../src/io/blueprints.js';

const rows=[],roundTrips=[],stability=[];
for(const m of AUTONOMOUS_MACHINES){
  const create=(seed,computationMode='adaptive',sleeping=true)=>createWorld({
    width:m.width,height:m.height,seed,energyMode:m.energyMode,computationMode,sleeping,
  });
  for(const seed of [m.seed,8102,93421]){
    for(const [variant,opts,check] of [
      ['operation',{},m.success],['causal-control',{disabled:true},m.control],
      ['no-actuator-budget',{emptyBudget:true},m.zero],
    ]){
      const worlds=[create(seed),create(seed,'dense',false),create(seed,'active')];
      for(const w of worlds)m.setupVariant(w,opts);
      let parity=true,audit=true;const checkpoints=[];
      for(let t=0;t<m.ticks;t+=8){
        for(const w of worlds)w.step(Math.min(8,m.ticks-t));
        const hashes=worlds.map(w=>w.hash());
        if(new Set(hashes).size!==1)parity=false;
        if(worlds.some(w=>!w.audit().ok))audit=false;
        checkpoints.push({tick:worlds[0].tickCount,hashes});
      }
      rows.push({id:m.id,seed,variant,ok:worlds.every(w=>check(m.measure(w)))&&parity&&audit,
        parity,audit,metrics:worlds.map(w=>m.measure(w)),checkpoints});
    }
  }
  const w=create(m.seed),copy=create(m.seed);m.setup(w);
  const blueprint=captureBlueprint(w,{x:0,y:0,width:m.width,height:m.height},{name:m.name});
  stampBlueprint(copy,blueprint,0,0,{includeEmpty:true});
  w.step(m.ticks);copy.step(m.ticks);
  roundTrips.push({id:m.id,ok:copy.hash()===w.hash()&&m.success(m.measure(copy))&&getExperiment(m.id)===m,hash:w.hash()});
  const initial=m.measure(w);w.step(512);const final=m.measure(w);
  stability.push({id:m.id,ok:final.balance&&final.energyBalance&&final.debit===initial.debit&&final.tokens===initial.tokens,initial,final});
}
const result={schema:'material-machine/autonomous-machinery-witness/v1',node:process.version,rows,roundTrips,stability};
const serialized=JSON.stringify(result,null,2)+'\n';
if(process.argv[2])writeFileSync(process.argv[2],serialized);else process.stdout.write(serialized);
if([...rows,...roundTrips,...stability].some(row=>!row.ok))process.exitCode=1;
