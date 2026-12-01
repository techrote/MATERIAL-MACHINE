import test from 'node:test';
import assert from 'node:assert/strict';
import { createWorld,MAT } from '../src/engine.js';
import { EXPERIMENTS,instantiateExperiment } from '../src/experiments/index.js';
import { encodeWorld,decodeWorld,validateWorldDocument,MAX_IMPORT_BYTES,checkImportBytes } from '../src/io/world-format.js';
import { InputRecorder,runReplay,applyInput } from '../src/io/replay.js';

test('all experiments survive an exact runtime round trip and continuation',()=>{
  for(const e of EXPERIMENTS){
    const {world}=instantiateExperiment(e);
    world.step(Math.min(80,Math.floor(e.ticks/2)));
    const {world:restored}=decodeWorld(JSON.stringify(encodeWorld(world,{name:e.name})));
    assert.equal(restored.hash(),world.hash(),e.id+' initial round trip');
    for(let i=0;i<100;i++){world.step();restored.step();}
    assert.equal(restored.hash(),world.hash(),e.id+' continuation');
    assert.ok(world.audit().ok,e.id+' original audit');
    assert.ok(restored.audit().ok,e.id+' restored audit');
  }
});
test('blueprints reset only computational runtime state',()=>{
  const w=createWorld({width:8,height:8,seed:9});
  w.setCell(2,2,MAT.LATCH,{state:1,signal:255,orientation:1,resource:7});
  w.setCell(4,2,MAT.CLOCK,{state:17,signal:255,orientation:1});
  w.setCell(2,4,MAT.PROGRAM,{state:19,program:0,signal:255});
  w.step(5);
  const doc=encodeWorld(w,{kind:'blueprint'});
  const {world:b}=decodeWorld(doc);
  assert.equal(b.tickCount,0);assert.ok(b.signal.every(v=>v===0));
  assert.equal(b.state[b.index(2,2)],0);assert.equal(b.state[b.index(2,4)],0);
  assert.equal(b.state[b.index(4,2)],17);assert.equal(b.resource[b.index(2,2)],7);
});
test('input replay reproduces edits, movement, damage and continuation exactly',()=>{
  const w=createWorld({width:32,height:24,seed:123});
  const recorder=new InputRecorder(w);
  recorder.apply(w,{op:'paint',x:8,y:3,material:MAT.SAND,props:{resource:9}});
  w.step(31);
  recorder.apply(w,{op:'paint',x:10,y:10,material:MAT.SOURCE,props:{state:1,orientation:1}});
  for(let x=11;x<21;x++)recorder.apply(w,{op:'paint',x,y:10,material:MAT.WIRE,props:{orientation:1}});
  w.step(47);recorder.apply(w,{op:'erase',x:15,y:10});w.step(16);
  recorder.apply(w,{op:'paint',x:15,y:10,material:MAT.WIRE,props:{orientation:1}});w.step(41);
  const {world:r,hash}=runReplay(JSON.stringify(recorder.document(w)));
  assert.equal(hash,w.hash());assert.ok(r.audit().ok);
  w.step(200);r.step(200);assert.equal(w.hash(),r.hash());
});
test('malformed world documents fail before a world is allocated',()=>{
  const source=encodeWorld(createWorld({width:2,height:2}));
  const bad=mutate=>{const doc=structuredClone(source);mutate(doc);assert.throws(()=>decodeWorld(doc));};
  for(const value of [-1,0,4097,Infinity,1.5])bad(d=>{d.width=value;});
  bad(d=>{d.width=4096;d.height=4096;});
  bad(d=>{d.runs[0][0]=5;});bad(d=>{d.runs[0][0]=3;});bad(d=>{d.runs[0][0]=0;});
  bad(d=>{d.runs[0][1]=255;});bad(d=>{d.runs[0][2]=32768;});bad(d=>{d.runs[0][6]=4;});
  bad(d=>{d.seed=-1;});bad(d=>{d.tick=Number.MAX_SAFE_INTEGER;});bad(d=>{d.version=999;});
  bad(d=>{d.semantics=999;});bad(d=>{d.kind='executable';});bad(d=>{d.runs[0].push(1);});
  bad(d=>{d.programs=[{name:'loop',code:[{op:'jump',value:0}]}];});
  bad(d=>{d.runs[0][1]=MAT.PROGRAM;d.runs[0][7]=200;});
  bad(d=>{d.kind='blueprint';d.tick=2;});bad(d=>{d.kind='blueprint';d.runs[0][3]=255;});
  assert.throws(()=>validateWorldDocument('{'));
  assert.throws(()=>validateWorldDocument(null));
});
test('malformed replays reject reversed chronology, excessive work and mismatched results',()=>{
  const w=createWorld({width:8,height:8}),r=new InputRecorder(w),doc=r.document(w);
  assert.throws(()=>runReplay({...doc,endTick:100001}));
  assert.throws(()=>runReplay({...doc,endTick:10,events:[{tick:8},{tick:2}]}));
  assert.throws(()=>runReplay({...doc,finalHash:'incorrect'}));
  assert.throws(()=>runReplay({...doc,events:[{tick:0,op:'paint',x:999,y:0,material:1}]}));
  assert.throws(()=>runReplay({...doc,events:[{tick:0,op:'execute',x:0,y:0}]}));
  assert.throws(()=>applyInput(w,{op:'paint',x:0,y:0,material:1,props:{state:1.5}}));
  assert.throws(()=>applyInput(w,{op:'paint',x:0,y:0,material:MAT.PROGRAM,props:{program:255}}));
  assert.ok(w.audit().ok);
});
test('saved state and program bank cannot alias the live world',()=>{
  const w=createWorld({width:4,height:4});w.setCell(1,1,MAT.PROGRAM,{program:0});
  const doc=encodeWorld(w),hash=w.hash();
  doc.runs[0][1]=MAT.WATER;doc.programs[0].code[0].op='invalid';
  assert.equal(w.hash(),hash);
});


test('unrecordable input is refused atomically before changing the world',()=>{
  const w=createWorld({width:8,height:8}),recorder=new InputRecorder(w);
  const before=w.hash();
  assert.throws(()=>recorder.apply(w,{op:'paint',x:2,y:2,material:MAT.SAND,extra:()=>{}}));
  assert.equal(w.hash(),before);
  assert.equal(recorder.events.length,0);
  assert.equal(w.count(MAT.SAND),0);
  assert.ok(w.audit().ok);
  recorder.apply(w,{op:'paint',x:2,y:2,material:MAT.SAND});
  assert.equal(recorder.events.length,1);
  assert.equal(runReplay(recorder.document(w)).hash,w.hash());
});

test('world and replay import limits count UTF-8 bytes rather than string characters',()=>{
  const oversizedUnicode='\u20ac'.repeat(Math.floor(MAX_IMPORT_BYTES/3)+1);
  assert.ok(oversizedUnicode.length<MAX_IMPORT_BYTES);
  assert.throws(()=>validateWorldDocument(oversizedUnicode),/48 MiB import limit/);
  assert.throws(()=>runReplay(oversizedUnicode),/48 MiB import limit/);
  assert.doesNotThrow(()=>checkImportBytes('small \u20ac document'));
  assert.doesNotThrow(()=>checkImportBytes('small \u{1f30d} document'));
});

test('replay export and import enforce the same elapsed-tick limit',()=>{
  const w=createWorld({width:1,height:1}),recorder=new InputRecorder(w);
  w.step(100000);
  const admitted=recorder.document(w);
  assert.equal(runReplay(admitted).hash,w.hash());
  w.step();
  const unchanged=w.hash();
  assert.throws(()=>recorder.document(w),/tick budget.*Save a snapshot/);
  assert.throws(()=>runReplay({...admitted,endTick:100001}),/tick budget/);
  assert.equal(w.hash(),unchanged);
  assert.equal(recorder.events.length,0);
});

test('replay export and import share the exact cell-tick work boundary',()=>{
  const w=createWorld({width:100,height:100}),recorder=new InputRecorder(w);
  // This fixture exercises work admission; it need not execute 100 million
  // empty cell-ticks to place a serializable empty world at the boundary.
  w.tickCount=10000;
  const admitted=recorder.document(w);
  assert.equal(admitted.endTick,10000);
  w.tickCount=10001;
  const unchanged=w.hash();
  assert.throws(()=>recorder.document(w),/cell-tick work budget.*Save a snapshot/);
  assert.throws(()=>runReplay({...admitted,endTick:10001}),/cell-tick work budget/);
  assert.equal(w.hash(),unchanged);
});

test('exported replays own their initial state and events independently of the recorder',()=>{
  const w=createWorld({width:4,height:4}),recorder=new InputRecorder(w);
  const first=recorder.document(w),firstText=JSON.stringify(first);
  w.step();
  recorder.apply(w,{op:'paint',x:1,y:1,material:MAT.SAND,props:{state:3}});
  assert.equal(JSON.stringify(first),firstText,'later recording must not change an earlier export');
  assert.equal(runReplay(firstText).hash,first.finalHash);
  const second=recorder.document(w);
  second.initial.runs[0][1]=MAT.WATER;
  second.events[0].props.state=65535;
  second.events.push({tick:999,op:'erase',x:0,y:0});
  const third=recorder.document(w);
  assert.equal(third.events.length,1);
  assert.equal(third.events[0].props.state,3);
  assert.equal(runReplay(JSON.stringify(third)).hash,w.hash());
  assert.ok(w.audit().ok);
});

test('non-plain input properties are refused atomically before painting or recording',()=>{
  const w=createWorld({width:4,height:4}),recorder=new InputRecorder(w),before=w.hash();
  const malformed=[new Date('2026-01-01'),new Number(3),new String('value'),new Map(),new Set(),null,[],Object.create(null),Object.create({state:1})];
  for(const props of malformed){
    const event={op:'paint',x:1,y:1,material:MAT.SAND,props};
    assert.throws(()=>applyInput(w,event),/plain object/);
    assert.throws(()=>recorder.apply(w,event),/plain object/);
    assert.equal(w.hash(),before);
    assert.equal(recorder.events.length,0);
  }
  recorder.apply(w,{op:'paint',x:1,y:1,material:MAT.SAND,props:{state:3}});
  assert.equal(runReplay(JSON.stringify(recorder.document(w))).hash,w.hash());
  assert.ok(w.audit().ok);
});

test('replay reports expected-hash verification separately from unpinned execution',()=>{
  const w=createWorld({width:4,height:4}),recorder=new InputRecorder(w),pinned=recorder.document(w);
  const expected=runReplay(pinned);
  assert.equal(expected.verified,true);
  const unpinned=structuredClone(pinned);delete unpinned.finalHash;
  const executed=runReplay(unpinned);
  assert.equal(executed.verified,false);
  assert.equal(executed.hash,expected.hash);
  assert.throws(()=>runReplay({...pinned,finalHash:'0000000000000000'}),/Replay hash mismatch/);
});
