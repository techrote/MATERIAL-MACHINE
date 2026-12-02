# Programmable matter, finite energy and functional morphology

The Renaissance candidate adds separately transported finite energy,
resource-powered actuation, material-sensitive routing, reversible matter-position
memory, directed developmental transport and reconstruction from physical local
templates. Eight primary experiments exercise these mechanisms in ordinary
World state. Their setups place initial matter; they install no scene controller.

The original 42 material IDs, seven authoritative arrays, default program bank,
movement epoch and seeded contention rules remain intact. Ideal-power worlds
retain their ten-byte state footprint and existing state hash encoding.

## Model boundaries

Finite energy is an **abstract integer budget**, not calibrated joules. The model
still has no momentum, elastic bodies, physical pressure, latent heat,
gravity-potential-energy accounting or thermodynamic efficiency calibration.
Signal amplitudes remain information. Resource is a construction/fuel inventory.
Temperature is the existing signed model heat field. None is silently
reinterpreted as another.

Information sources and computation remain ideal services. Finite mode charges
physical actuator transfers and heater/cooler operations. Its dissipation sink
does not automatically warm neighboring material. The cooler consumes energy
while removing model heat, with both operations independently recorded.

Growing tissues remain immobile material networks. A circulating token is actual
transported matter but is not an autonomous locomoting organism. This candidate
does not claim general anatomical repair, reproduction or artificial agency.

## State, modes and continuation

Use `createWorld({ width, height, energyMode: 'finite' })` to select the finite
model. Omit the option for historical ideal power. The mode is fixed for a
world's lifetime. Finite worlds add one Uint16 energy array: twelve authoritative
bytes per site rather than ten. The array follows complete cell swaps and enters
the finite-mode state hash.

`setCell(x, y, material, { energy })` and `setEnergy(x, y, amount)` perform explicit
authored charging. The former replaces a cell's endowment; the latter changes
only energy. Erasing charged matter records an explicit removal. Supplying energy
to an ideal world or an invalid value is refused before live state changes.

World format 2 records the energy mode and, for finite worlds, a ninth cell-run
integer containing energy. GENESIS format 1 / semantics 1 worlds remain readable
with their original ideal semantics. Snapshots resume from the same arrays, tick,
seed and program bank. Blueprints retain finite resource and energy as authored
endowments while clearing live signals and applicable computational memory.

Accounting counters are observations, as in GENESIS. They restart on snapshot
load with restored stored energy as the new initial balance. They do not affect
future evolution or the hash. Discovery evaluators retain cumulative work
observations separately when they need to survive a pause.

## Finite energy and local conversion

| Material | ID | Physical role |
| --- | ---: | --- |
| Energy reservoir | 42 | Finite authored energy endowment |
| Power conduit | 43 | Conservative exchange with adjacent power conductors |
| Resource converter | 44 | One resource unit becomes sixteen energy tokens |
| Material router | 45 | Routes incoming matter according to actual material ID |
| Directed resource vessel | 46 | Acquires nutrient, transports resource, carries information |
| Vascular growth apex | 47 | Spends resource to grow and differentiate |
| Structural memory rail | 48 | Stores and reconstructs one adjacent channel template |
| Reversible material shuttle | 49 | Moves a token under opposed local commands |

A power conduit carries energy, not a signal. An ordinary signal channel does
not conduct energy. Actuators, thermal materials and programmable cells are
power-conducting consumers.

Each cardinal power bond transfers the bounded, truncated quarter-difference
between its endpoint energies, with equal and opposite changes and a maximum of
sixteen tokens per bond per tick. Four simultaneous incident bonds cannot
overdraw a source or overflow a receiver. A difference below four produces no
transfer: the integer dead band is explicit.

A resource converter acquires at most eight units from one adjacent NUTRIENT
cell per tick. Seeded contention selects one collector for a shared nutrient.
Conversion consumes at most one resource per tick and occurs only when sixteen
tokens fit locally. Resource consumption and produced energy have separate
ledger entries.

| Accepted operation | Energy cost | Work ledger | Dissipation ledger |
| --- | ---: | ---: | ---: |
| Pump / programmed pump | 8 | 6 | 2 |
| Router / reversible shuttle | 8 | 6 | 2 |
| Pusher / conveyor | 4 | 3 | 1 |
| Heater / cooler | Actual absolute model heat change | Same amount | 0 |

A queued command is not work. The kernel checks occupancy, revisions, the shared
movement epoch and available energy before paying for an accepted transfer.
Blocked, stale, losing or unpowered requests spend nothing. Partial thermal work
is allowed when fewer tokens remain than the requested heat change. A saturated
field pays nothing when its temperature cannot change.

The exact identity checked by `world.energyAudit()` is:

```text
initial + authored input + converted
  = stored + authored removal + transport work + thermal work + dissipation
```

The ordinary material audit includes energy-audit success in finite worlds.
Direct unaccounted energy mutations are detected independently of material,
resource and model heat balances.

## Local computation and material configuration

The interpreter still permits at most sixteen instructions, with no jumps,
loops, recursion, dynamic calls or global queries. `energy` reads one local
energy value. `add` performs bounded, saturating register arithmetic. The
unchanged default program bank preserves historical hashes. A specimen may
supply its own validated bank, such as the material heart's eight-instruction
physical-arrival detector.

The new PROBE material uses program 0 for ENERGY and program 1 for FILL.
ENERGY probes compare one neighboring stored energy value. FILL probes count
water at a sensed site and its four cardinal neighbors: a bounded occupancy
proxy rather than physical pressure. Its own occupied site cannot be water, so
at most four water sites can contribute. The original SENSOR retains modes 0–4;
all historically unknown program bytes remain inert, including in v1 snapshots.
New VM operations `energy` and `add` require world format 2.

A router's program byte selects a material ID. Matching matter goes forward;
other admitted moving matter goes to the right-hand outlet. Its state bit 0
optionally requires a high control signal. A shuttle reads opposed left/right
commands: one moves forward, the other backward, and equal commands hold. Both
use the bounded actuator queue and cannot overwrite occupied destinations.

## Directed morphogenesis and structural memory

Original active-matter rules run unchanged before the new developmental
subphase. New mechanisms execute only on their own material IDs. Authoritative
state is ordinary orientation, program, state and resource. There is no private
organism object, shared global inventory or hidden scar map.

| Material | Orientation | Program | State |
| --- | --- | --- | --- |
| VESSEL | Default forward direction | 0 follows orientation; 1..15 is an absolute output-direction bitmask | Retained generation |
| GROWTH_APEX | Forward direction | 0 filament; 1 branching; 2 local foraging | Generation, bounded at 64 |
| SCAFFOLD | Direction to one adjacent target | Target orientation, 0..3 | Target ID: WIRE, TISSUE or SPLITTER |

Vessels acquire local nutrient and transport at most eight resource units per
directed edge. Requests read stable inventory. Seeded arbitration tracks source
availability and destination capacity separately; newly received resource cannot
be forwarded arbitrarily far in one transport phase. A vessel can pull from a
ROOT, REPAIR or TISSUE cell immediately behind it. Directed transport has no
quarter-unit dead band. Historical symmetric tissue transport remains a control.

An apex constructs at most two children every six ticks. Each costs twelve
resource units. Its parent becomes a vessel with output ports pointing to the
accepted children. Branching occurs at declared generation intervals; foraging
uses a bounded local nutrient cue. Inhibition, obstacles, starvation and the
generation cap can stop growth.

Contact with an existing channel lets an apex pay four units for terminal
differentiation, closing an actual signal path without creating another cell.
The distinction is functional: 255 resource units almost complete the
morphogenic-machine geometry but cannot finish its terminal connection; 256
units complete it and enable physical pump work.

A scaffold stores its template in surviving matter. Every four ticks it may
spend eight local resource units to reconstruct its adjacent empty channel.
Templates cannot fabricate pumps, fuel, batteries or arbitrary programs.
Incompatible funded templates refuse ambiguous reconstruction. Inhibitory
neighbors and missing resource also prevent it. Six missing channels can be
repaired by six surviving templates, while destruction of the templates remains
unrecoverable. Original aligned one-cell tissue repair is unchanged.

Scaffold resource exchange is conservative, symmetric and subject to an integer
dead band. Global inventory is not a license to repair a remote site. The
192-unit repair control reconstructs only four of six channels and leaves 160
units stranded. The 256-unit arrangement reconstructs all six and restores work.

## Qualified experiments and causal controls

Focused tests in `energy.test.js`, `morphogenesis.test.js` and
`renaissance-machines.test.js` exercise mechanisms and counterfactuals. Generic
gates additionally cover accounting, sleeping/reference agreement and exact
snapshot continuation for the complete catalogue.

| Primary specimen | Observed behavior at its declared seed and tick | Required counterfactual |
| --- | --- | --- |
| Finite-energy lift | 13 of 200 conserved water cells elevated; 75 paid lifts | Cut power, remove sensing or remove energy |
| Material heart | Four occupancy phases; 61 of 98 water cells transferred; 314 paid moves | Remove fuel or token, or cut the output channel |
| Thermal organ | Conductor reaches 55 at tick 1600 with finite budgets | Disable local control or remove fuel |
| Material router | Four sand and three salt grains reach separate selected vessels | Swap material selection or remove energy |
| Matter-position memory | Token retains a bit after power and commands disappear | Remove token; opposed commands hold; reset moves it back |
| Vascular resource tree | 193 vessels, 32 apices, 193 signal-carrying vessels at tick 480 | Starvation, inhibition and severed geometry bound growth |
| Regenerative circuit | Six channels reconstruct for 48 resource and enable six water lifts | Remove templates, resource or power independently |
| Morphogenic machine | 21 new cells and terminal differentiation spend 256 resource and enable eight water lifts | 255 resource or local inhibition prevents completion |

These counts are observations, not universal phenotype promises. Executable
definitions and tests carry the authoritative thresholds and source correspondence.

## Exact computation acceleration

`createWorld({ computationMode: 'dense' })` retains the dense computation
reference. `active` processes the frozen awake work set. `adaptive`, the default,
chooses dense computation when at least half of the chunks are active.
Presentation does not select the algorithm or alter state.

Every participating old signal is captured before any local rule executes. A
supported edit or signal change wakes its dependency halo. An inactive
computational cell is a settled fixed point; time-dependent materials are
intrinsically active. `computation-parity.test.js` compares all three modes
through every full experiment trajectory, distant edits and mode transitions.

The active path removes unconditional full-world signal copies and scans, using
an optional four-byte-per-site index scratch buffer. A completely settled world
does not allocate that index buffer. The kernel also returns immediately from
an empty frozen work set. Dense active worlds retain the reference algorithm.

The [controlled benchmark receipt](../evidence/renaissance/computation-benchmark.json)
contains alternate-order samples at 128, 256 and 512 square worlds, first-tick
and warmed measurements, exact state agreement and owned typed-array memory.
Its source digest was stable during measurement. These are development CPU
observations from a shared Linux host (AMD EPYC 9V74, Node 24.22.3), not owner
hardware predictions. Rendering and checkpoint cost are excluded.

| 512 × 512 workload | Dense median tick | Adaptive median tick | Interpretation |
| --- | ---: | ---: | --- |
| Empty | 6.49 ms | 0.010 ms | Zero computation visits after settling |
| Settled masonry | 4.49 ms | 0.007 ms | Static matter does not require dense computation |
| Sparse pulse channel | 4.80 ms | 0.80 ms | Approximately sixfold improvement in this run |
| Dense logic | 55.57 ms | 58.38 ms | No dense-workload speed claim; roughly 5% slower observed |
| Vascular growth | 6.33 ms | 0.72 ms | Approximately 8.7-fold improvement in this run |

All fifteen workload/size comparisons produced identical hashes. Sparse active
512-square worlds use an extra 1 MiB index buffer; settled and densely active
worlds do not. Shared-host load and JIT behavior contribute visible run-to-run
variation, especially where both modes use the identical dense path. The receipt
retains individual samples rather than presenting the ratios as guarantees.

Reproduce with:

```sh
node --test tests/computation-parity.test.js
node tools/bench-computation.mjs --out evidence/renaissance/computation-benchmark.json
```
