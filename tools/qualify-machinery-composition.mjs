import { writeFileSync } from 'node:fs';
import { COMPOSITION_CASES, runComposition } from '../src/experiments/machinery-composition.js';
const rows=COMPOSITION_CASES.map(spec=>runComposition(spec));
const result=JSON.stringify({schema:'material-machine/composition-witness/v1',node:process.version,rows},null,2)+'\n';
if(process.argv[2])writeFileSync(process.argv[2],result);else process.stdout.write(result);
if(rows.some(row=>!row.ok))process.exitCode=1;
