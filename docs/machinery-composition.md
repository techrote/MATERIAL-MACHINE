# Composed machine population qualification

This campaign stamps ordinary authored selection blueprints into one world, then executes the unmodified local simulator. It does not run per-machine controllers. Each final tile is compared cell-for-cell against an independently stepped isolated machine, including material, signal, temperature, resource, orientation, state, program and energy. Aggregate finite energy and resource accounting must also match. All state checkpoint hashes must match across adaptive sleeping, dense sleeping and dense unslept traversal.

Cases: one active oscillator in 256×256; eight independent machines in 128×128; 64 independent machines in 128×128. The three 96-tick results and checkpoint hashes are in `campaigns/machinery-composition-witness.json`. This qualifies bounded independent populations, not inter-machine feedback, adaptive morphology scaling or a performance improvement to the engine. Deterministic visited-cell counts are retained; wall-clock measurements are not claimed.

Reproduce: `node tools/qualify-machinery-composition.mjs composition-witness.json`. The same cases are registered as ordinary Node tests. No authoritative semantics changed.
