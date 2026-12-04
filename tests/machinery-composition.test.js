import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPOSITION_CASES, runComposition } from '../src/experiments/machinery-composition.js';

for(const spec of COMPOSITION_CASES){
  test('composed material machines / '+spec.id,()=>{
    const result=runComposition(spec);
    assert.equal(result.ok,true,JSON.stringify(result));
  });
}
