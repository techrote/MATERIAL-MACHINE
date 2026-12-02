# Functional discovery and developmental search

The Renaissance discovery module evolves **bounded initial material arrangements
and local instruction tapes**. The ordinary integer engine then runs every
candidate and its controls. The search never supplies a hidden runtime controller.
The workshop can load exported candidates as ordinary editable blueprints.

## Search domains

| Domain | Mutable arrangement | Fixed inventory | Measured function |
| --- | --- | --- | --- |
| `lift` | Four local program tapes, pump orientations, input baffles, distribution of stored energy | 192 energy tokens; source water counted after construction | Actual water cells delivered to the elevated basin |
| `tissue` | Three tip orientations, developmental modes, allocation of resource | 768 resource units | Growth reaches remote contact sensors through constructed matter |
| `vascular` | The same developmental genome, using directed vessels and growth apices | 768 resource units | The same remote contact outputs, allowing a direct transport comparison |
| `repair` | Eight scaffold sites, target orientations, physical sides, resource allocation | 96 resource units | A cut signal channel regains its actual endpoint output |

The lift scaffold and developmental target positions are authored search-space
constraints. Search does not invent arbitrary large machines. Descendants record
the exact initial seed, parent, and each instruction, orientation, site or inventory
mutation. Mutating a reserve redistributes an existing budget; it does not add it.
Instruction tapes contain 1–8 instructions and use the engine's validated bounded
interpreter. A site mutation places real, inspectable material.

The repair benchmark removes six real channel sites at tick 40. The event records
before/after world hashes and the erased positions. All subsequent reconstruction
belongs to local scaffold rules. An eight-template genome can only repair sites
for which surviving geometry supplies a valid local template. Shifted damage is a
deliberate holdout and can fail. This is bounded structural memory, not general
self-healing.

## Controls and accounting

Every lift evaluation runs intact, zero-energy, removed-actuation and blinded-sensor
worlds. Finite-mode search refuses to fall back to ideal power. Zero-energy and
removed-actuation controls must establish that actual transport depends on the
claimed mechanism. Sensor dependence is recorded separately: an evolved constant
program is not described as a sensor-controlled machine.

Tissue and vascular candidates run resource-free and growth-disabled controls.
Measurements separate constructed cells, actual sensor outputs and spent resource.
The baseline construction identity is `resource spent = 12 × constructed cells`.

Repair runs funded templates, resource-free templates, removed templates and an
undamaged channel. The result contains observed outage ticks, first recovery, and
the beginning of the final continuously recovered interval. A brief high pulse
does not alone count as sustained recovery. Each repaired site costs eight model
resource units. Failure to restore function remains a LAB result.

Energy tokens, biomass resource, signal amplitude and temperature are different
quantities. The finite-energy model is not a calibrated joule or mechanics model.
No search result establishes momentum, pressure, elastic mechanics, autonomous
locomotion or biological reproduction.

## Quality-diversity policy

The algorithm is a constrained adaptation of
[MAP-Elites (Mouret and Clune, 2015)](https://arxiv.org/abs/1504.04909).
Candidates compete in small descriptor cells, retaining a range of behaviours
instead of one winner. Domains receive round-robin evaluation budgets and separate
archives. Quality is compared only within a domain and descriptor cell.

Lift descriptors are energy utilization and observed controller duty. Tissue
descriptors are spatial reach and tip count. Repair descriptors are restored
target coverage and the spatial span of templates. Functional output drives
quality; partial structures are retained explicitly as LAB candidates because
they can provide useful intermediate search steps. No visual colour enters a
descriptor or objective.

`strategy: "random"` provides a bounded founder-mutation comparator without elite
parent selection. Authored founders, random descendants and archive descendants
remain distinguishable in every result. A balanced four-stage lift is already at
the six-cell energy bound: `192 / (4 × 8)`. Improvements from an asymmetric founder
must be described as solving its power-distribution bottleneck, not surpassing
that bound.

`parentSelection: "tournament"` draws five same-domain archive occupants and
selects the highest quality of those five. It retains the descriptor archive while
putting more effort into promising partial constructions. `baseLineage` maps
explicit founder identities to their earlier campaign and candidate IDs, so a
refinement population does not obscure its starting ancestry or search cost.

## Run, interrupt, resume and export

```sh
node tools/discover.mjs campaigns/renaissance-functional-qd.json campaigns/results/my-run.json
node tools/discover.mjs --resume campaigns/results/my-run.json
node tools/discover.mjs --export campaigns/results/my-run.json exported-blueprints
node tools/discover.mjs campaigns/renaissance-repair-refinement.json my-run.json.gz --stop-file STOP
```

SIGINT or SIGTERM requests a stop between bounded tick batches. Creating the
optional stop file requests the same operation on every supported platform.
The CLI atomically writes every sixteenth completed candidate and the final or
paused state. An execution host may forcibly terminate a process without running
its signal handler; the retained interruption receipts identify that boundary-only
recovery honestly. Real child-process tests separately prove graceful stop-file
pause and exact continuation. A partial checkpoint contains the search
RNG, archive, lineage, all control-world snapshots, accumulated observation counters,
interventions and outage history. Resuming the same checkpoint reproduces the
uninterrupted report exactly. It does not merely restart a similar candidate.

Configuration, algorithm, engine and semantics identities are checked on import.
Changing a configuration starts a new campaign. Admission reconstructs every
recorded archive replacement. Missing controls, inconsistent observation
histories, altered pending energy mode, changed instruction tapes and forged
initial inventory counters are rejected. Unknown local programs and illegal
resource budgets are rejected
before world construction. These identifiers are reproducibility checks, not
cryptographic authenticity signatures.

Both CLI input and output accept `.json.gz`, with a 128 MiB decompressed headless
limit. Compression does not change the version-one search JSON. Complete evaluated
and rejected populations remain in those envelopes, with SHA-256 manifests and
independent byte-for-byte decompression checks. The original
`campaigns/renaissance-archive-io.mjs` utility is copied independently into both
projects; no cross-project runtime is required. Confirmation tools can read either
the JSON path or its gzip replacement.

Public browser/Node entry points are in `src/discovery/index.js`:

- `createGenome`, `mutateGenome`, `instantiateGenome`, `candidateBlueprint`.
- `evaluateGenome` for explicit candidate/control studies.
- `createDiscovery`, `runDiscovery`, `validateDiscoveryCheckpoint`, `discoveryElites`.

`runDiscovery` accepts `shouldStop`, `onProgress`, `onCheckpoint`, and
`maxEvaluations` hooks. The root campaign state is JSON, with the explicit
`material-machine/quality-diversity` schema. Genomes, world blueprints, complete
world snapshots and search continuations are separate documents.

## Qualification

The six initial completed material populations contain 4,736 evaluated candidates,
with no execution or accounting failures. Each evaluation includes its declared
causal controls; a nonfunctional result is retained, not omitted.

| Campaign | Candidates | Functional | Occupied cells | Interpretation |
| --- | ---: | ---: | ---: | --- |
| Initial lift/tissue exploration | 512 | 71 | 46 | Finite transport works; ordinary tissue mostly stalls |
| Initial six-site repair | 1,024 | 0 | 26 | Best partial reconstructs five of six sites |
| Asymmetric power, MAP-Elites | 384 | 97 | 24 | Best descendant lifts four water cells |
| Matched power, random mutation | 384 | 84 | 17 | Best descendant lifts five water cells |
| Directed vessels versus ordinary tissue | 384 | 97 | 50 | 96 vascular and one ordinary-tissue success |
| Repair tournament refinement | 2,048 | 292 | 30 | Multiple complete, resource-dependent reconnections |

The power founder lifts three cells. Both methods improve its allocation, but the
random comparator beats MAP-Elites on best scalar output while MAP-Elites retains
more descriptor cells. The balanced six-cell founder is an authored upper-bound
control, not a claimed evolutionary discovery.

The first fully functional repaired descendant is refinement candidate 0073,
with explicit ancestry through candidate 0020 to the earlier partial archive.
It loses endpoint output at tick 49, briefly recovers at 53, and begins its final
continuously recovered interval at 63. Six reconstructed sites consume exactly
48 of the 96 available resource units. Resource-free and template-free controls
remain nonfunctional. A shifted six-site lesion defeats this genome: surviving
templates do not encode those new locations.

Fifteen selected candidates replay their complete control results exactly.
Seventy-five additional seed evaluations give 65 functional results: all fifteen
repair runs, all fifteen vascular runs, all thirty power runs, and five of fifteen
ordinary-tissue runs. The ten failed ordinary-tissue runs are held-out versions
of two deliberately retained partial elites. All three selected repaired genomes
fail the shifted-damage holdout. `campaigns/renaissance-confirmation/` contains
the complete receipts and ordinary executable blueprints.

Two further repair comparators bring the material population to **8,832 candidate
evaluations**. Both reuse the same six partial founders, seed and 2,048-evaluation
budget. Single-mutation random search finds two functional arrangements, first
at evaluation 1,015; a stronger comparator with two structural mutations for
every offspring also finds two, first at 1,147. Tournament MAP-Elites finds
292 functional candidates spanning 156 distinct gene arrangements, first at 73.
All three policies reach maximum observed quality 1.0. Tournament, single-mutation
random and two-mutation random occupy 30, 23 and 30 cells respectively. More
random mutation restores archive breadth
without matching the accumulated functional descendants in this recorded trial.

The operation histograms include a separate seed mutation. The tournament policy
uses one structural mutation for archive descendants and one or two for fresh
founder descendants; the two-mutation random comparator therefore has the larger
structural-operation budget. These comparisons do not isolate parent selection
alone or establish general evolutionary superiority. They do show that the large
functional-population difference in this benchmark is not explained simply by
giving random descendants one extra local mutation. Complete curves, founder
conditions, arrangement diversity and operation counts are in
`campaigns/renaissance-comparison/repair-sensitivity.json`, with reproducible PNG
and SVG figures.

`node --test tests/discovery.test.js` exercises inventory-preserving mutations,
finite-energy causal transfer, resource-dependent functional reach, legacy versus
vascular transport, damage/reconstruction controls, negative holdout damage,
ordinary blueprint continuation, same-seed full replay, and exact resume inside
both ordinary evaluations and a damage experiment.

Campaign configurations and complete accepted/rejected result histories are under
`campaigns/`. The campaign confirmation receipts record replay and holdout results;
the owner guide summarizes the current qualified collection. A candidate's
`CANDIDATE` classification is not mainline admission or owner acceptance.
