import test from 'node:test';
import assert from 'node:assert/strict';
import { EXPERIMENTS,runExperiment,instantiateExperiment } from '../src/experiments/index.js';
test('every experiment meets its explicit phenotype and conservation criteria',()=>{
  for(const e of EXPERIMENTS){
    const {result}=runExperiment(e);
    assert.ok(result.success,e.id+': '+JSON.stringify(result.measurements));
    assert.ok(result.audit.ok,e.id+': '+JSON.stringify(result.audit));
  }
});
test('repeated full experiments produce identical checkpoint hashes',()=>{
  for(const id of ['material-computer','artificial-organism','living-wire-repair','reaction-vessel']){
    const a=runExperiment(id).result,b=runExperiment(id).result;
    assert.deepEqual(a.checkpoints,b.checkpoints,id);
  }
});
test('integrated sleeping and unslept reference agree across all scenes',()=>{
  for(const e of EXPERIMENTS){
    const a=instantiateExperiment(e,{sleeping:true}).world,b=instantiateExperiment(e,{sleeping:false}).world;
    for(let t=0;t<Math.min(e.ticks,240);t++){a.step();b.step();}
    assert.equal(a.hash(),b.hash(),e.id);
  }
});
