import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorld,MAT} from '../src/engine.js';
import {setPrograms} from '../src/materials/computation.js';
import {captureBlueprint,rotateBlueprint,stampBlueprint,validateBlueprint} from '../src/io/blueprints.js';
const make=()=>createWorld({width:32,height:24,seed:17});
test('four quarter turns preserve authored cells and every local port',()=>{
 const w=make();w.setCell(2,2,MAT.SOURCE,{orientation:1});for(let x=3;x<7;x++)w.setCell(x,2,MAT.WIRE,{orientation:1});
 const b=captureBlueprint(w,{x:2,y:2,width:5,height:1});assert.deepEqual(rotateBlueprint(b,4),b);
 for(let turns=0;turns<4;turns++){
  const out=make(),r=rotateBlueprint(b,turns);stampBlueprint(out,r,10,8);out.step(12);
  const wireSignals=[];for(let i=0;i<out.size;i++)if(out.material[i]===MAT.WIRE)wireSignals.push(out.signal[i]);
  assert.equal(wireSignals.length,4);assert.ok(wireSignals.every(v=>v>0));assert.equal(out.audit().ok,true);
 }
});
test('stamping remaps foreign programme banks without altering existing programs',()=>{
 const source=make(),target=make();const a={name:'A',code:[{op:'constant',reg:'a',value:201},{op:'emit',reg:'a'}]},b={name:'B',code:[{op:'constant',reg:'a',value:7},{op:'emit',reg:'a'}]};
 setPrograms(source,[a]);source.setCell(2,2,MAT.PROGRAM,{program:0,orientation:1,state:44,signal:99});
 setPrograms(target,[b]);target.setCell(1,1,MAT.PROGRAM,{program:0});
 const doc=captureBlueprint(source,{x:2,y:2,width:1,height:1});stampBlueprint(target,doc,5,5);target.step(1);
 assert.equal(target.signal[target.index(1,1)],7);assert.equal(target.signal[target.index(5,5)],201);assert.equal(target.programs.length,2);
 stampBlueprint(target,doc,6,6);assert.equal(target.programs.length,2);
});
test('collision, overflow and malformed imports reject before edits or program changes',()=>{
 const source=make();source.setCell(0,0,MAT.WIRE);source.setCell(1,0,MAT.WIRE);
 const b=captureBlueprint(source,{x:0,y:0,width:2,height:1}),target=make();target.setCell(6,5,MAT.WALL);const h=target.hash();
 assert.throws(()=>stampBlueprint(target,b,5,5),/collision/);assert.equal(target.hash(),h);
 assert.throws(()=>stampBlueprint(target,b,31,23),/outside/);assert.equal(target.hash(),h);
 const bad=structuredClone(b);bad.cells[1][0]=255;assert.throws(()=>stampBlueprint(target,bad,5,5),/material/);assert.equal(target.hash(),h);
 stampBlueprint(target,b,5,5,{policy:'replace'});assert.equal(target.material[target.index(6,5)],MAT.WIRE);assert.equal(target.audit().ok,true);
});
test('blueprints are independent and clear live computational state',()=>{
 const w=make();w.setCell(2,2,MAT.LATCH,{state:1,signal:255,resource:11});const b=captureBlueprint(w,{x:2,y:2,width:1,height:1});
 assert.equal(b.cells[0][2],0);assert.equal(b.cells[0][3],0);assert.equal(b.cells[0][4],11);
 b.cells[0][4]=99;assert.equal(w.resource[w.index(2,2)],11);b.cells[0][2]=1;assert.throws(()=>validateBlueprint(b),/reset/);
});

test('rotated repair templates and explicit vessel ports preserve their geometry',()=>{
 const w=make();w.setCell(1,1,MAT.SCAFFOLD,{orientation:1,state:MAT.WIRE,program:2,resource:16});w.setCell(2,1,MAT.VESSEL,{orientation:3,program:3});
 const b=captureBlueprint(w,{x:1,y:1,width:2,height:1}),r=rotateBlueprint(b);
 assert.equal(r.cells[0][5],2);assert.equal(r.cells[0][6],3);assert.equal(r.cells[1][6],6);assert.deepEqual(rotateBlueprint(r,3),b);
});
test('finite blueprint endowments are explicit and cannot disappear into an ideal world',()=>{
 const w=createWorld({width:8,height:8,energyMode:'finite'});w.setCell(1,1,MAT.BATTERY,{energy:300,resource:9});
 const b=captureBlueprint(w,{x:1,y:1,width:1,height:1});assert.throws(()=>stampBlueprint(make(),b,2,2),/finite-energy/);
 stampBlueprint(w,b,3,3);assert.equal(w.energy[w.index(3,3)],300);assert.equal(w.energyAudit().ok,true);assert.equal(w.audit().ok,true);
});
