import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,MAT} from '../src/engine.js';
import {captureBlueprint,rotateBlueprint} from '../src/io/blueprints.js';
import {InputRecorder,applyInput,runReplay} from '../src/io/replay.js';

test('finite authoring, rotated stamped machinery and charging replay exactly after evolution',()=>{
 const w=createWorld({width:32,height:24,seed:79,energyMode:'finite'}),record=new InputRecorder(w);
 for(const e of [
  {op:'paint',x:3,y:3,material:MAT.BATTERY,props:{energy:224}},
  {op:'paint',x:4,y:3,material:MAT.POWER_BUS,props:{}},
  {op:'paint',x:5,y:3,material:MAT.SOURCE,props:{orientation:1}},
  {op:'paint',x:6,y:3,material:MAT.WIRE,props:{orientation:1}},
 ])record.apply(w,e);
 const b=rotateBlueprint(captureBlueprint(w,{x:3,y:3,width:4,height:1}));
 record.apply(w,{op:'stamp',x:12,y:4,blueprint:b});w.step(17);
 record.apply(w,{op:'charge',x:12,y:4,energy:91});w.step(39);
 const d=record.document(w),r=runReplay(JSON.stringify(d));
 assert.equal(d.version,2);assert.equal(r.hash,w.hash());assert.equal(r.verified,true);
 assert.equal(w.energyAudit().ok,true);assert.equal(r.world.energyAudit().ok,true);assert.equal(r.world.audit().ok,true);
 w.step(50);r.world.step(50);assert.equal(w.hash(),r.world.hash());
});
test('invalid charges and stamped edit budgets reject before changing matter or history',()=>{
 const w=createWorld({width:16,height:16,energyMode:'finite'}),r=new InputRecorder(w);
 w.setCell(1,1,MAT.BATTERY,{energy:96});const b=captureBlueprint(w,{x:1,y:1,width:1,height:1}),hash=w.hash();
 for(const energy of [-1,65536,NaN,.5])assert.throws(()=>r.apply(w,{op:'charge',x:1,y:1,energy}));
 assert.equal(w.hash(),hash);assert.equal(r.events.length,0);
 r.authoredCells=1_000_000;assert.throws(()=>r.apply(w,{op:'stamp',x:8,y:8,blueprint:b}),/million authored cells/);
 assert.equal(w.hash(),hash);assert.equal(r.events.length,0);
 const ideal=createWorld({width:16,height:16}),before=ideal.hash();
 assert.throws(()=>applyInput(ideal,{op:'charge',x:1,y:1,energy:1}),/finite-energy/);
 assert.throws(()=>applyInput(ideal,{op:'paint',x:1,y:1,material:MAT.BATTERY,props:{energy:1}}),/finite-energy/);
 assert.equal(ideal.hash(),before);
});
