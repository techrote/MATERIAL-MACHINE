# Active matter and local morphogenesis

## Implemented scope

The active-matter system is a bounded local developmental model. It acquires finite
resource, transports that resource through connected material, spends it to grow
and differentiate, and repairs a narrowly defined class of damaged information
pathways. The organism experiment has no controller outside its cells. Its setup
places initial matter; the same rules subsequently run in every experiment.

This is not a biological life model. There is no reproduction, metabolism,
evolution, elastic tissue mechanics or global anatomical target. Adjacent living
cells form a resource-transport graph; they are immobile cellular material, not
deformable bonded bodies. The shell in the flagship is authored structure rather
than a membrane grown by these rules.

Implementation: [active.js](../src/materials/active.js).
Experiments: [organisms.js](../src/experiments/organisms.js).
Scientific tests: [active.test.js](../tests/active.test.js).

## State and material roles

All authoritative state lives in the ordinary World arrays. Active matter has no
hidden organism object, global resource pool, coordinate script or private clock.

| Field or material | Meaning |
| --- | --- |
| Resource, Uint16 | Finite integer inventory, 0 through 65,535 per site |
| State, Uint16 | Growth generation for a seed or tip |
| Orientation | 0 north, 1 east, 2 south, 3 west |
| Program byte | Morphology variant for seeds/tips; inherited through differentiation |
| NUTRIENT | Authored finite resource inventory, depleted by nearby collectors |
| ROOT | Acquires adjacent nutrients and exchanges resource with living neighbors |
| SEED | A collector which differentiates into ROOT when its first tip grows |
| TIP | A growth front; spends resource to create a neighboring TIP and becomes TISSUE |
| TISSUE | Resource transport, directed signal propagation and bounded gap repair |
| REPAIR | Collector/transport cell that can fund a neighboring valid repair |
| INHIBITOR | Stops growth and repair at cardinally adjacent candidate sites |
| SHELL | Passive protective geometry; no autonomous shell-building rule |

TISSUE uses exactly the computational lane's directed wire rule. Resource and
generation state belong to the active lane; signal propagation belongs to the
computation lane. A repaired TISSUE cell consequently restores a real information
path in the shared world.

## Active phase

The world runs kernel physics, synchronous computation, active matter, then
queued actuator movement. Active matter uses the following subphases:

1. Collect living cells from the kernel's frozen active work set.
2. Resolve resource-acquisition claims.
3. Compute symmetric resource flux from the post-acquisition snapshot.
4. Gather bounded growth and repair proposals.
5. Resolve target contention by deterministic seeded priorities.
6. Charge only committed actions and distribute inherited resource.
7. Commit field changes, differentiation, new matter and depleted nutrients.

Newly created cells do not execute another active rule in that tick. This prevents
a single scan from growing an arbitrarily long filament. All living materials are
marked intrinsically active by the material registry. That is the invariant which
makes collecting them through the kernel work set safe. If an earlier simulation
phase gains a new ability to construct living material, its interaction with the
frozen work set must be tested explicitly.

Each collector proposes at most one nutrient uptake per tick. A nutrient has one
winning collector, even when several collectors surround it. The transfer is at
most eight resource units and respects the receiver's capacity. Depleting its
inventory intentionally removes the NUTRIENT cell.

For each living cardinal bond, processed once, the resource flux is:

```text
flux = clamp(truncate((resourceA - resourceB) / 4), -4, +4)
```

Both ends receive equal and opposite deltas from the same snapshot. A cell has at
most four incident bonds, so this quarter-difference rule cannot withdraw more
than the available inventory or push a receiver above its integer capacity.
Differences smaller than four produce no flux: the model deliberately has an
integer transport dead band.

Growth runs when the current tick number is divisible by six, including tick
zero. A seed or tip creates at most two children. Each committed child costs
twelve resource units. The parent retains up to four units and shares the
remaining inventory between its children. Existing resource on a valid EMPTY
target is preserved; a full target retains overflow in the parent. Generation
64 is a hard stop. An unknown morphology variant is dormant.

These rules conserve resource during transport. Growth and repair are explicit
resource-to-biomass conversions, recorded under the active-biomass accounting
reason. Occupancy changes are separately recorded by World.transform. This is a
declared abstract resource budget, not a claim of physically calibrated mass
density or energy conservation.

## Morphology variants

| Program | Variant | Local behavior |
| --- | --- | --- |
| 0 | Filament | Extends in its orientation until blocked, starved or generation-limited |
| 1 | Branching | Adds a lateral child every fourth generation when enough local resource exists |
| 2 | Foraging | Chooses a forward or lateral empty site using cardinally adjacent nutrient inventory as a local cue |

The FORAGING name denotes food-cue steering. In this delivered version, tips do
not directly assimilate nutrient particles; ROOT, SEED and REPAIR cells perform
uptake. There is no global gradient solver, path planner or search through the
world. A stable preferred-direction rank resolves equal cue scores, avoiding
dependence on the intermediate order of an array being sorted.

When a tip turns, its differentiated predecessor adopts the direction of the
first child. Straight and turning paths can therefore remain directed living
channels. A branched morphology is not automatically a multi-output signal
junction: TISSUE retains one output direction, and electrical fan-out requires
the computational system's explicit splitter material.

## Damage and local repair

A repair candidate is an EMPTY cell bracketed by two TISSUE cells along one
cardinal axis. The two ends must have the same orientation, that orientation must
lie on the bracketing axis, and their program bytes must match. This local
geometry supplies the reconstruction evidence. No scar map or saved blueprint
tells the system where the missing cell used to be.

TISSUE can fund a gap immediately ahead or behind itself. REPAIR can fund a valid
gap at any cardinal neighbor. A cell proposes at most one repair on ticks
divisible by four. The winner pays eight units; the new TISSUE inherits the
channel orientation and program. Inhibitory neighbors prevent this action.

The integration test establishes actual functional recovery:

- An intact SOURCE/TISSUE/WIRE chain carries a high signal.
- Erasing an internal TISSUE cell makes the downstream output drain to zero.
- With zero resource, the gap remains and the circuit remains broken.
- Adding an adjacent ROOT and finite NUTRIENT supply moves resource into the
  damaged channel through ordinary local rules.
- One repair consumes exactly eight resource units and restores the sink signal.
- The inventory audit reports zero unexpected cell, resource or heat change.

This is one-cell aligned gap repair. Two-cell gaps, mismatched directions and
inhibited sites remain broken. The system does not reconstruct arbitrary shapes,
choose between competing anatomical interpretations or repair severed logic
programs.

## Reproducible scenes

| Experiment | Dimensions | Seed | Tick budget | Purpose |
| --- | --- | --- | --- | --- |
| artificial-organism | 80 × 56 | 12012026 | 360 | Nutrient acquisition, germination, branching and differentiation |
| resource-filament | 48 × 48 | 4242 | 360 | Resource transport feeding a single growth front |
| living-wire-repair | 48 × 24 | 816 | 80 | Resource-paid reconstruction restores an information path |
| morphogenesis-inhibition | 48 × 36 | 2203 | 120 | Matched tips distinguish local inhibition from ordinary growth |
| starvation-control | 32 × 24 | 99 | 240 | A deliberately unsuccessful growth regime remains dormant |

The latest local active-lane development run, after host recovery and the
flagship's finite seed-reserve increase, reported the following observations.
These are development evidence; exact delivered-source qualification belongs to
the final repository CI campaign. The flagship starts with 3,072 resource units
in its seed plus three nutrient cells containing 64 units each.

| Experiment | Observed result | Resource accounting |
| --- | --- | --- |
| artificial-organism | 1 root, 80 tissue cells, 13 tips, 93 growth events; maximum generation 20 | 3,264 initial = 2,148 remaining + 1,116 spent |
| resource-filament | 1 root, 9 tissue cells, 1 tip, 9 growth events | 384 initial = 276 remaining + 108 spent |
| living-wire-repair | 1 repaired cell, 30 tissue cells total, output signal 224 | 464 initial = 456 remaining + 8 spent |
| morphogenesis-inhibition | Inhibited tip unchanged; control creates 4 tissue cells | 240 initial = 192 remaining + 48 spent |
| starvation-control | 1 tip remains, no growth or resource creation | 0 initial = 0 remaining + 0 spent |

The corresponding development-run checkpoint hashes were:

```text
artificial-organism       db892fa33c494b01
resource-filament         d889364b173e1f33
living-wire-repair        59aec83ccf644ee9
morphogenesis-inhibition  dd592e098b2ebfed
starvation-control       bdf9b1ba4b396ff2
```

Cumulative activeStats values are diagnostic counters since system installation,
not authoritative serialized state. They do not participate in the world hash.
A resumed save continues from its physical state, while these observational
counters restart. Experiment criteria using cumulative counters assume a fresh
experiment run.

## Tests and validation boundary

The last completed local command was:

```sh
node --test tests/active.test.js
```

It passed all 25 tests. Coverage includes nutrient contention; finite inventory;
symmetric transport at Uint16 extremes; one-stage growth; two-child cost
accounting; authored EMPTY-site resource and overflow; local cue steering;
generation limits; starvation; real circuit damage and repair; wider-gap and
orientation failure controls; inhibition; competing growth; unknown morphology;
a one-cell world; all five scenes; independent resource-versus-new-cell accounting
for the exact flagship endowment; actual damage, inhibition and resupply scene
actions; and 1,000 ticks of sleeping-enabled versus full-reference hash
equivalence with matching damage and resource edits.

The execution host subsequently became unavailable. The three active-lane source
files were reconstructed from the completed tool patches into GitHub blobs.
After the host returned, git hash-object verified that all three recovered blobs
were byte-identical to the original local files. The enlarged scene and
interactive controls were subsequently tested locally. The principal's final
exact-source CI results still supersede this local development chronology.

## Performance and remaining limits

The first implementation copied the entire resource field and allocated a new
world-sized flux buffer each tick. The current system reuses its Uint16 staging
buffer and Int32 flux buffer, initializes only participating cells and visits
the kernel work set. It avoids a second unconditional full-world active scan.

These two scratch arrays reserve six bytes per world site after living matter
first runs. The system exposes their current size through scratchBytes().
Collection, claim and changed-site containers still allocate ordinary JavaScript
objects; this is a practical experimental path rather than a fully allocation-free
kernel. The system reports processedCells for the current tick. Other simulation
phases and rendering have their own costs and must be measured separately.

Resource availability is local. The filament scene still has 276 resource units
after its 360-tick budget, yet its distant growth front cannot spend resource
instantaneously from the root. Transport rate and integer dead bands can stall
growth while much of the world's inventory remains unused. This is a real model
limitation, not evidence that the resource accounting failed.

There is no metabolic upkeep, age-related death, cell motility, mechanical
contraction, bond elasticity, reaction-diffusion pattern system or evolutionary
search in this lane. Established tissue does not die merely because its resource
falls to zero. Finite resources, local blockers and generation limits bound
growth; they do not imply that a desirable anatomy will emerge.

## Extension procedure

A new active rule should declare which material owns each state field, a bounded
number of neighbor reads and proposals, its exact resource cost, and the stage
at which its effects become visible. Use World.transform for species/occupancy
changes, markChanged for scalar edits and account for intentional net resource
changes. Do not store private authoritative state in the system closure.

A new morphology should be a local rule or bounded state machine, with an
explicit failure regime. A new experiment should initialize matter and specify
measurements without installing a coordinate-dependent per-tick controller.
Extend tests with an inventory invariant, an opposite or resource-starved
control, and sleeping/reference determinism before claiming success.

The highest-value active-matter follow-ups are directed or advective resource
transport, stronger developmental positional information, multi-cell repair
protocols with explicit ambiguity handling, and mechanically meaningful bonds.
The existing conservative integer transport and one-cell repair should remain
available as comprehensible reference models.

