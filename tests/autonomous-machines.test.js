import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld } from '../src/engine.js';
import { AUTONOMOUS_MACHINES } from '../src/experiments/autonomous-machines.js';
import { getExperiment } from '../src/experiments/index.js';
import { captureBlueprint, stampBlueprint } from '../src/io/blueprints.js';

for(const m of AUTONOMOUS_MACHINES){
  const create=(seed,computationMode='adaptive',sleeping=true)=>createWorld({
    width:m.width,height:m.height,seed,energyMode:m.energyMode,computationMode,sleeping,
  });
  for(const seed of [m.seed,8102,93421]){
    for(const [variant,options,predicate] of [
      ['operation',{},m.success],['causal control',{disabled:true},m.control],
      ['no actuator budget',{emptyBudget:true},m.zero],
    ]){
      test(m.id+' / '+seed+' / '+variant,()=>{
        const worlds=[create(seed),create(seed,'dense',false),create(seed,'active')];
        for(const w of worlds)m.setupVariant(w,options);
        for(let t=0;t<m.ticks;t+=8){
          for(const w of worlds)w.step(Math.min(8,m.ticks-t));
          assert.equal(worlds[0].hash(),worlds[1].hash());
          assert.equal(worlds[0].hash(),worlds[2].hash());
          for(const w of worlds)assert.equal(w.audit().ok,true);
        }
        for(const w of worlds){
          const result=m.measure(w);
          assert.equal(predicate(result),true,JSON.stringify(result));
        }
      });
    }
  }
  test(m.id+' / authored blueprint round trip',()=>{
    assert.equal(getExperiment(m.id),m);
    const original=create(m.seed);m.setup(original);
    const blueprint=captureBlueprint(original,{x:0,y:0,width:m.width,height:m.height},{name:m.name});
    const copy=create(m.seed);
    stampBlueprint(copy,blueprint,0,0,{includeEmpty:true});
    for(const w of [original,copy])w.step(m.ticks);
    assert.equal(copy.hash(),original.hash());
    assert.equal(m.success(m.measure(copy)),true);
  });
  test(m.id+' / extended finite operation',()=>{
    const w=create(m.seed);
    m.setup(w);w.step(m.ticks);const initial=m.measure(w);
    w.step(512);const final=m.measure(w);
    assert.equal(final.balance,true);assert.equal(final.energyBalance,true);
    assert.equal(final.debit,initial.debit);
    assert.equal(final.tokens,initial.tokens);
  });
}
