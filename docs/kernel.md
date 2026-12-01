# Matter kernel

The reference kernel is an integer, two-dimensional cellular model shared by Node
and the browser. Rendering never enters a simulation step. Each occupied site is
one material parcel; no hidden rigid body or scene-specific physical controller
drives the world.

## Authoritative representation

`World` stores seven structure-of-arrays typed arrays:

| Field | Representation | Meaning |
| --- | --- | --- |
| material | uint8 | Stable registry ID; zero is empty |
| temperature | int16 | Integer model degrees; initially 20 |
| signal | uint8 | Local information amplitude |
| state | uint16 | Material-specific memory, age or parameter |
| resource | uint16 | Finite developmental resource inventory |
| orientation | uint8 | 0 north, 1 east, 2 south, 3 west |
| program | uint8 | Material mode or validated programme index |

This is exactly **10 bytes per cell of universal state**. Width, height, seed,
completed tick count and programme library are also authoritative. Solver scratch,
chunk flags, inventory, accounting, timings and renderer state are separate.
`memoryUsage()` reports World-owned typed-array storage, including kernel scratch.
Material-system buffers held in closures are reported separately through each
system's `scratchBytes()` method; `tools/bench.mjs` adds them under
`knownSimulationTypedArrayBytes`. These figures do not count JavaScript
object/array, programme, renderer or runtime overhead. The 10-byte state figure
is not total process memory.

Dimensions are bounded to 1..4096 per axis and at most 1,048,576 cells. These are
allocation limits, not a claim that every allowed world runs interactively.
The grid is dense. Default 16×16 chunks select physics work and dirty regions;
they do not make storage sparse. Contiguous state and a simple address calculation
were selected for the Genesis reference. Sparse allocation, optional sidecars
and native/GPU storage remain reversible options.

## Tick contract

1. Freeze the workset from awake chunks and intrinsically active residents.
2. Apply powered thermal sources, then symmetric thermal diffusion.
3. Propose local reactions/phase changes; resolve and commit.
4. Propose movement from unchanged occupancy; resolve and commit.
5. Run material systems in insertion order: computational matter, then active matter.
6. Resolve queued actuator transport and commit accepted requests.
7. Update sleep metadata and increment the completed tick count.

Each synchronous solver reads its own pre-commit state. Later phases intentionally
see earlier commits: heat can melt ice before movement; sensors observe the
post-physics environment. Actuators use the signal computed by their system;
controlled heaters use the previous completed tick's signal. This is an explicit
staged model, not a claim that every phenomenon is simultaneous.

```mermaid
flowchart TD
  T["Integer thermal field"] --> R["Local reaction proposals"]
  R --> M["Exclusive movement commit"]
  M --> S["Synchronous signal rules"]
  S --> A["Resource and growth rules"]
  A --> P["Exclusive actuator commit"]
```

## Movement and contention

Materials expose motion (`static`, `powder`, `liquid`, `gas`) and density traits.
Powders/liquids seek downward destinations; gases seek upward. Next they inspect
diagonals with a seeded left/right preference. Liquids/gases may finally move
sideways into empty space. Static side neighbors block corner-cutting. Dense
parcels exchange with lighter fluid below; gas can exchange with denser fluid
above. There is no momentum or incompressible pressure solve.

Each physical cell proposes at most one destination. Each endpoint selects a
proposal by stateless seed/tick/source priority. A proposal commits only if it
wins **both** endpoints. Accepted swaps therefore have disjoint endpoints and
commit order cannot change acceptance. No particle is copied, deleted or advanced
repeatedly by an in-place scan. All seven fields move with the parcel. Arbitration
is linear in workset visits and proposals, using reusable typed-array scratch.

This endpoint rule is deliberately conservative: it need not find a maximal
matching. A proposal can be blocked by one that loses at its other endpoint.
That sacrifices some instantaneous mobility for a simple reproducible merge
contract. Grid/gravity anisotropy remains; seeded contention is not isotropy.

`queueMove(source, destination, options)` requires an occupied source, empty
destination, bounded indices and at most two Manhattan cells of displacement.
The two-cell option permits transport across a pump's body. The queue is bounded
to twice world population. Requests sort by explicit priority and stateless
source priority; material revision checks reject stale requests. Gravity and
actuators share a movement epoch, so a parcel cannot move under gravity and then
move again under an actuator during the same tick. Immediate `swapCells` is a
low-level laboratory/internal operation; material rules should queue movement.

## Thermal model

All sites have equal model heat capacity. Neighbor pairs exchange

`trunc((temperature_b - temperature_a) * min(conductivity_a, conductivity_b, 16) / 64)`

integer units. Each pair receives equal/opposite deltas from one snapshot. Four
incident edges sum to at most coefficient one, so closed diffusion conserves the
signed thermal sum and cannot overshoot the previous temperature extrema.
Sub-unit flux truncates toward zero: small residual gradients may persist.
Empty space and insulation have zero conductivity. Radiation, latent heat,
ambient cooling and temperature-dependent capacity are absent.

Heaters/coolers explicitly add/remove external heat. Programme mode zero is
always on; nonzero mode requires signal ≥128. State gives power, with zero meaning
16 and magnitude capped at 64 per tick. Temperature clamps at int16 bounds and
accounting records actual work after clamping. These are ideal powered actuators;
the model does not represent their electrical supply.

## Reactions and phase changes

| Condition | Transformation | Interpretation |
| --- | --- | --- |
| Water ≤0 | Ice | One occupied parcel retained |
| Ice ≥1 | Water | One occupied parcel retained |
| Water ≥100 | Steam | One occupied parcel retained |
| Steam <90 | Water | Hysteresis prevents immediate chatter |
| Hot fuel beside oxidiser | Fuel→ash; oxidiser→fire | Two parcels retained; chemical heat declared |
| Catalyst adjacent to fuel | Ignition threshold 180→60 | Catalyst not consumed |
| Fire beside fuel and oxidiser | Same combustion | Local front ignites neighboring fuel |
| Fire after 20 age increments | Steam | Finite reaction front |
| Acid beside vulnerable matter | Acid→water; target→salt | One reagent converts one target |
| Brittle material ≥240 | Granular material | Thermal-fracture surrogate |

Reactions are proposed from stable occupancy, deterministically prioritized, and
accepted only when required endpoints remain unused. Two fuels cannot consume
one oxidiser. New products cannot react again in the same reaction phase.

These are artificial chemistry rules, not calibrated stoichiometry. Occupied
cell count is the modeled inventory. Species mass, molecular ratios, combustion
enthalpy, latent heat and stored chemical energy are not physically resolved.
Thermal fracture has no stress tensor or bonded-body interpretation.

## Sleeping and waking

A chunk sleeps after two quiet ticks without intrinsically active matter. Edits,
movement, fields, signals, reactions and growth call `markChanged`, waking the
chunk and its neighboring halo. Halo waking is deduplicated per origin chunk per
editing/tick epoch. Thermal edges are visited when either endpoint is active,
including edges whose canonical west/north owner sleeps. Newly affected regions
participate on the next tick. `sleeping:false` is the full physics reference.

Clocks, powered elements, sensors, programmes and living tissue are intrinsically
active and cannot sleep through periodic transitions. A new stochastic rule that
can change after a quiet tick must opt into intrinsic activity. Stable fluid can
sleep because movement tries every eligible destination: if none exists, an
external/neighbor change is required before motion becomes possible.

Material systems choose their own work iteration. Physics `cellsProcessed` counts
one movement-stage visit per workset cell, not every array read in every phase.
Interpret benchmark labels accordingly. `tools/compare-kernel.mjs` measures the
sleep/full reference with matching final hashes and compares field-access layouts;
it does not make a full-engine speed claim from a storage microbenchmark.

## Accounting and diagnostics

`transform(index, material, properties, reason)` preserves unspecified fields,
updates species counts, declares occupied/resource/heat changes and wakes activity.
Editor `setCell` replaces a cell with clean defaults; `clearCell` resets to empty
ambient state. Scalar transfers may write arrays and call `markChanged`. Scalar
sources/sinks must also call `account(reason, {resource, heat, cells})` with their
declared net change.

`measure()` recomputes occupied cells, resource, signed thermal sum and species
counts. `audit()` detects unaccounted raw-array changes by comparing those values
with declared cumulative balances. It is an opt-in full sweep, not a free check
after every interactive tick. Tests and experiment qualification use it explicitly.
`rebaseAccounting()` is only for validated loaded state, never for concealing an
unexplained imbalance.

Metrics separate thermal, reaction, movement, system and actuator timings, plus
active/sleeping chunks, cell visits, movement proposals/acceptance/rejection,
heat injection and reaction events. Timing never enters world hashes. Canonical
FNV-1a64 hashes use exact 32-bit limbs checked against an independent BigInt
implementation. They are reproducibility checksums, not authenticity signatures.

## Parallel extension boundary and limitations

Tiles can independently generate thermal/movement proposals from read-only halos.
Endpoint winners then need a deterministic merge and commit barrier. Signal and
active-matter phases retain explicit barriers. A future worker/GPU path must
match reference checkpoints before becoming authoritative. Genesis claims no
multicore or GPU acceleration.

The deliberately retained limitations are dense allocation, a static lattice,
ideal powered actuators, conservative endpoint arbitration, integer residual
thermal gradients, no fluid pressure/momentum, no latent heat, and artificial
count-based chemistry. The portable scalar kernel is a reference, not a claim
that these model choices are optimal for every later workload.

## Verification

Run `node --test tests/kernel.test.js tests/kernel-integration.test.js`. Tests cover bounds/edges, stateless random
streams, independent hash arithmetic, one-step movement, state advection,
containment, corner blocking, density exchange, 128-seed contention fairness,
thermal conservation/extrema, source clamps, phase transitions, catalyst/oxidiser
behavior, chemical contention, corrosion, finite fronts, actuator epoch exclusion,
stale requests, real sleeping, 400-tick sleep/reference parity with delayed edits,
800-tick mixed replay, hash coverage, accounting failure detection, tiny worlds,
tick exhaustion and measured state size. Integrated experiments additionally
compare optimized/reference stepping, continuation from a live snapshot, and
recorded painting/erasing through tick 160.

## Comparative findings

`node tools/compare-kernel.mjs` runs AB/BA repeated comparisons and refuses a
sleep/reference comparison if complete state hashes disagree. The five workloads
are empty, settled granular matter, a sparse fall, dense moving matter, and a
thermal front. `--smoke` is a shorter qualification run; `--out FILE` preserves
machine-readable measurements, parameters, hardware, runtime and source status.

The development comparison found a real tradeoff: sleeping greatly reduced empty,
settled, sparse and local thermal work, while the dense active workload was
slightly slower with sleep bookkeeping. That negative case is retained. Sleeping
is not a universal speed multiplier.

The field-access comparison also did not establish SoA as the fastest layout for
all operations. A seven-int32 typed AoS scan was slightly faster than the compact
typed SoA for the tested read-only two-field reduction; object-per-cell AoS was
slower. The typed AoS uses 28 universal bytes per cell against the selected SoA's
10, and the experiment does not implement complete alternative simulators. SoA
was retained for footprint, field-selective solvers and straightforward portable
serialization. Do not convert that rationale into an unsupported blanket speed
claim. Final timings must be rerun from the delivered commit.

## Full-engine workload benchmark

`node tools/bench.mjs --output /tmp/material-machine-benchmark.json` measures the
same assembled engine as the browser, with rendering excluded. It reconstructs
each seeded population for repeated samples, alternates workload order, and
requires complete final hashes to match across samples. The seven workloads are
mostly empty, dense granular, fluid, reactive, circuitry, growth and mixed matter.
Chemistry and growth have finite inventories; before/after species counts expose
the workload's evolution instead of silently replenishing it.

`--smoke` shortens the campaign for CI. Optional `--width`, `--height`, `--ticks`,
`--samples` and `--seed` configure a bounded reproducible run. Default full mode
uses 192×128, seed 1296127060, 60 measured ticks and four samples per workload;
warmup is eight ticks except the reactive and mixed transients, which use two.
The report records its actual parameters, so command overrides remain explicit.

Measurements include mean/p95 tick times, stage timings, movement/contention,
thermal pairs/reactions, rule invocations, VM instruction counts, active chunks,
growth/resource deltas and population inventories. Nominal cell-ticks are grid
capacity multiplied by ticks; they are not actual rule executions. Physics
workset visits and eligible computation/active cells are reported separately.
The signal system still scans full arrays even when its eligible population is
zero; the mostly-empty workload makes this residual whole-engine cost visible.

Core state, core scratch and material-system scratch use separate byte counts.
RSS, heap and external-array figures describe the whole Node process, including
earlier samples until collection. They must not be presented as exact per-world
allocation. The report records CPU, OS, Node/V8, source commit, dirty status and
whether explicit GC was available. Rendering and owner-machine measurements are
separate qualifications.
