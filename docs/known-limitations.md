# Known limitations and negative findings

GENESIS-001 implements a deterministic cellular material laboratory. Its useful
result is a common substrate for information, resource transport, local control,
physical transport and bounded growth. The following boundaries are part of the
delivered model and should guide interpretation of its experiments.

## Cellular physics is deliberately coarse

The world is a fixed two-dimensional grid. Powder, liquid and gas motion uses
bounded neighborhood proposals and exclusive endpoint claims. Density is a
displacement preference, not a solved pressure or momentum field. There is no
Navier–Stokes fluid solver, elasticity, continuous collision geometry, angular
momentum or mechanically deformable bonded body.

Walls and tissue are immobile cellular structures. The brittle material's thermal
fracture is a threshold transition into granular matter, not a stress or crack
propagation model. A crawler made from deforming bonded matter is not delivered.

Heat uses integer temperatures and equal model heat capacity at every grid site.
Material conductivity controls pairwise exchange. Phase transitions use explicit
thresholds without latent heat. Chemical products and combustion thresholds are
declared artificial chemistry rather than calibrated real substances.

## Work and information do not yet have complete physical energy costs

Pumps, pushers and conveyors use ideal external power. They move real cells
through the shared contention mechanism, but actuation does not consume a battery
or fuel supply. Heater and cooler contributions are recorded as explicit external
thermal sources and sinks. Their controls do not implement an electrical energy
network.

The resource cost of growth and repair is implemented. It is an abstract finite
inventory distinct from heat, charge and mechanical energy. Signals propagate
through actual neighboring material, with finite delay and attenuation, but their
amplitude is an information variable, not a conserved electrical charge.

Consequently, a successful pump experiment proves that local material control
causes physical transport. It does not establish thermodynamic efficiency,
electromagnetic correctness or mechanically useful real-world power.

## Computation is local and intentionally limited

The material instruction system accepts a bounded sequence of at most sixteen
instructions per programmed cell per tick. It has local reads, comparisons,
Boolean operations, persistent state, emission and pumping. It has no jumps,
recursion, arbitrary code execution or general-purpose growth/bond instructions.

The three active morphology variants are specialized local rules selected by the
program byte. They are not arbitrary morphology programs interpreted by the
computational VM. A broader material instruction language should preserve this
reference distinction and its execution budgets.

Directed wire cells attenuate by one signal unit per hop. A long unregenerated
channel eventually falls below a logic threshold. Crossings require explicit
geometric design; adjacent wire directions and input/output ports matter. The
dedicated CLOCK material uses the global simulation tick with a per-cell period,
so equal-period CLOCK cells are synchronized by this model. The separate
falling-particle clock derives its finite pulse train from moving grains and
contains no CLOCK, SOURCE or PROGRAM cell; it is not a perpetual oscillator.

## Active matter does not imply biological life

The artificial-organism scene implements resource acquisition, local transport,
growth, differentiation and a limited response to damage. It has no reproductive
cycle, metabolic maintenance, age-related death, evolutionary search, ecological
fitness or locomotion. Established tissue can remain after its resource reaches
zero.

Tissue adjacency is a resource-transport graph, not an elastic bond network. The
shell geometry in the flagship is initially authored. The INHIBITOR material is a
local static growth blocker; it is not a diffusing chemical concentration or a
reaction–diffusion pattern generator.

The FORAGING variant steers toward nearby nutrient cues. In this version only
ROOT, SEED and REPAIR materials assimilate nutrients. A foraging tip cannot by
itself consume encountered food. No global path planner repairs an unfortunate
growth choice or guides the organism toward a hidden target shape.

## Resource transport can stall a well-supplied world

Resource moves only across cardinally adjacent living cells, at most four units
per bond per tick. Integer differences smaller than four produce no flux. A
distant tip cannot spend resource held at a root or elsewhere in the organism.

In the resource-filament scene, the 360-tick run creates nine new cells and spends
108 of its initial 384 resource units. The other 276 units remain present. That
unused inventory does not mean the growth front can access it immediately. The
larger branching flagship similarly creates 93 cells by tick 360 while retaining
2,148 of its 3,264 initial resource units. These observations motivate comparison
with directed or advective transport, not an increase in global resource credit.

Branching can also collide with existing tissue or block its own future growth.
The hard generation limit of 64, finite resource costs and local occupancy checks
bound development; they do not guarantee a useful global morphology.

## Repair has a precise and narrow scope

Automatic repair recognizes a single empty site bracketed by aligned TISSUE cells
with matching orientation and program. It spends eight local resource units to
restore one TISSUE cell. Tests show that this can restore an actual directed
information path after it has failed.

There is no general anatomical reconstruction. A two-cell gap in a simple living
wire stays broken even when additional resource is supplied. Mismatched channel
orientations and nearby inhibitory material prevent reconstruction. A destroyed
gate, latch or programmed cell is not inferred from surrounding tissue. In a
complex structure, additional local neighbors may provide a valid alternative
one-cell repair geometry; the rule does not know which historical shape was
intended.

Cutting material through the editor is an explicit external action. It removes
the resource contained in those cells and records that change. A repaired cell
does not recover the deleted inventory or restore a hidden previous snapshot.

## Accounting catches implementation mistakes within declared model rules

The audit recomputes occupied cells, material inventory, resource and total model
heat, then compares them with declared edits, transitions, sources and sinks.
Undeclared field changes or inconsistent occupancy bookkeeping cause an audit
failure. Resource-transport tests also verify conserved quantities independently
of the diagnostic counters.

The ledger is not a proof that every declared rule is physically realistic. A
rule intentionally creating biomass at a stated resource cost is valid within
this model even though occupied-cell count changes. Review the rule and its
declared accounting reason before interpreting conservation results as a claim
about real mass, chemical stoichiometry or energy.

## Dense capacity and single-threaded execution remain limits

Authoritative state uses ten bytes per world site in typed arrays. Solver scratch,
chunk bookkeeping, program tables and JavaScript containers add memory. The active
system alone allocates six further scratch bytes per site when it first runs.
The world has a fixed allocation, with a limit of 1,048,576 cells; it is not an
unbounded sparse universe.

Execution is presently single-threaded JavaScript. There is no multicore CPU,
SIMD-specific kernel, GPU compute, WebGPU or worker-driven authoritative simulation.
The same simulation modules run in the browser and the headless runner.

Sleeping avoids work in settled chunks, and the active system uses that work set.
Living materials are marked intrinsically active, so a mature organism does not
automatically become as cheap as an empty settled world. Other phases still have
dense-field operations. A low active-cell count is therefore not a promise of
constant tick time as allocated world size grows.

Bounded per-cell programs can still produce expensive worlds when many cells run
at once. Benchmark results must state population, dimensions, activity, build,
runtime and hardware. Shared cloud timing is not a prediction for an owner's
browser, display or machine.

## Scheduling and determinism have explicit boundaries

Each tick has an explicit sequence of committed stages. Later stages see the
effects of earlier stages; the model is not equivalent to one simultaneous update
of every physical process. Contention resolution removes dependence on the order
of accepted movement commits, but it does not prove perfect isotropy or fairness
for every possible material arrangement.

Reference replay depends on the same engine semantics, initial cell arrays,
program bank, seed and input stream. Integer arithmetic and canonical hashes make
cross-runtime comparison practical. Passing selected Node and browser runtimes
does not automatically qualify every future JavaScript implementation or future
engine change. The final qualification campaign identifies the actual tested
source and environments.

Rendering and wall-clock speed are downstream of state. A user painting at
different ticks supplies a different input stream even if the pointer motion
looks similar. Hashes are deterministic state fingerprints, not cryptographic
signatures or evidence that a file came from a trusted publisher.

## Blueprint, snapshot and genome are distinct

A runtime snapshot preserves authoritative fields, tick and program data. A
blueprint resets signal and computational memory while preserving its material
arrangement, resource inventory and active developmental state. Exporting a grown
organism as a blueprint does not reduce it to a seed or regenerate it from a
genome.

A general portable developmental genome, fragment-placement system and
evolutionary population format are not yet implemented. Input replay records
external edits against an initial state. UI checkpoints retain a local snapshot;
there is no continuously recorded reversible physics history.

Cumulative diagnostic counters are not simulation truth and are not resumed as
if their earlier observations had been retained. Fresh experiment success
predicates that use such counters should not be applied indiscriminately to an
arbitrary imported snapshot.

## Qualification and evaluation remain separate

The test suite exercises invariants, signal causality, material-machine behavior,
resource budgets, malformed inputs and deterministic replay. Browser smoke tests
can verify interaction paths in the automated environment. Their exact results
are reported for the final delivered revision.

No cloud run constitutes physical acceptance on the owner's Windows machine,
Firefox session, monitor or input devices. Subjective legibility, painting feel,
long-session usability and large-world performance on that machine remain owner
evaluation tasks. This does not invalidate cloud evidence; it identifies the
scope of that evidence.

## Recorded negative controls

| Control | Observed result | Interpretation |
| --- | --- | --- |
| Remove the autonomous pump's water sensor | Zero elevated water after 500 ticks, versus five cells with the sensor; total water unchanged | Physical sensing is necessary for that machine's control path |
| Replace the thermostat controller with a continuous source | Sensed temperature 1,130 after 2,400 ticks, versus 66 with the local controller | Regulation is caused by feedback rather than a passive temperature ceiling |
| Give a growth tip no resource | No biomass is created | A program alone does not supply construction inventory |
| Place an inhibitor beside the prospective growth site | That tip stays unchanged while its matched control grows | Development depends on the actual local neighborhood |
| Cut an unresourced living wire | The downstream signal drains and remains absent | Missing structure and missing repair resource both matter |
| Supply resource to a simple two-cell gap | The wider gap remains broken | The delivered repair rule is not arbitrary self-healing |

These are intentional tests of contrasting physical conditions. Their negative
behavior is useful evidence, rather than a failed test being renamed as success.
