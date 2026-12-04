# Autonomous machinery — experimental checkpoint

Eight new executable finite-resource arrangements extend the eight earlier Renaissance demonstrations; the integrated registry contains 31 experiments. These are authored machine experiments, not evolved discoveries. All behavior uses existing local rules and physical cell occupancy, with no scene-owned runtime controller or change to authoritative semantics.

| Machine | Operational objective | Causal negative |
|---|---|---|
| Assembly conveyor | Six paid transport stages | Missing belt |
| Bounded pusher | Displace brittle load | Obstruction |
| Reciprocating shuttle | Eight paid alternating strokes | Missing reverse command |
| Serial pump cascade | Transfer via intermediate buffer | Disabled second command |
| Fuel-coupled pump | Convert resource and locally power transfer | Disabled command |
| Dual-key interlock | Both commands permit physical work | Missing key |
| Contact feedback feeder | Load produces and clears command | Severed wire |
| Reserve permission gate | Energy threshold gates separately powered work | Reserve below threshold |

Each includes a no-actuator-budget witness. The reserve permission experiment intentionally retains its separate probe reserve while disabling actuator energy. Signal sources and clocks remain ideal information elements under the inherited model. The clocked shuttle is engineered, not emergent.

The initial witness incorrectly equated transport work with full energy debit (39/72 passed). Inherited actuator accounting spends one quarter of its debit as dissipation. The corrected predicates test both components and the exact total debit, without changing simulation rules.

## Reproduction and limits

- Base: 59bcca5890cbc273b255546a05aff9cef3eed411, stacked on PR #2.
- `node --test tests/autonomous-machines.test.js`: 72 operation/control/budget cases on three fixed seeds, each comparing adaptive, explicit active and dense unslept traversal, plus eight authored blueprint round trips and eight 512-tick extended stability cases.
- `node tools/qualify-autonomous-machinery.mjs machinery-witness.json`: regenerate the full row-level evidence, retaining individual traversal hashes, negative controls and failures.
- `campaigns/autonomous-machinery-summary.json`: observed summary of 72 + 8 + 8 candidate results from an in-memory JavaScript module adapter, not native Node or browser execution. The row-level ledger was not retained by that adapter; the CLI regenerates it.
- `npm run check && npm test && npm run experiments && npm run build`: inherited exact-head qualification remains necessary.

The existing gallery and workshop can instantiate the new experiments and capture authored selections. No claim is made that rotation preserves operation of gravity-dependent machinery. These 24×24 specimens do not establish scaling or performance improvement. New morphology/repair mechanisms, machine-level evolutionary discovery, browser qualification of new gallery entries and portable evaluator publication remain open. Draft/HOLD; do not merge.
