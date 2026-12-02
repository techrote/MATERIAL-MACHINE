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

## Run, interrupt, resume and export

```sh
node tools/discover.mjs campaigns/renaissance-functional-qd.json campaigns/results/my-run.json
node tools/discover.mjs --resume campaigns/results/my-run.json
node tools/discover.mjs --export campaigns/results/my-run.json exported-blueprints
```

SIGINT or SIGTERM requests a stop between bounded tick batches. Candidate boundaries
are written atomically throughout a run. A partial checkpoint contains the search
RNG, archive, lineage, all control-world snapshots, accumulated observation counters,
interventions and outage history. Resuming the same checkpoint reproduces the
uninterrupted report exactly. It does not merely restart a similar candidate.

Configuration, algorithm, engine and semantics identities are checked on import.
Changing a configuration starts a new campaign. Candidate and archive references
are validated; unknown local programs and illegal resource budgets are rejected
before world construction. These identifiers are reproducibility checks, not
cryptographic authenticity signatures.

Public browser/Node entry points are in `src/discovery/index.js`:

- `createGenome`, `mutateGenome`, `instantiateGenome`, `candidateBlueprint`.
- `evaluateGenome` for explicit candidate/control studies.
- `createDiscovery`, `runDiscovery`, `validateDiscoveryCheckpoint`, `discoveryElites`.

`runDiscovery` accepts `shouldStop`, `onProgress`, `onCheckpoint`, and
`maxEvaluations` hooks. The root campaign state is JSON, with the explicit
`material-machine/quality-diversity` schema. Genomes, world blueprints, complete
world snapshots and search continuations are separate documents.

## Qualification

`node --test tests/discovery.test.js` exercises inventory-preserving mutations,
finite-energy causal transfer, resource-dependent functional reach, legacy versus
vascular transport, damage/reconstruction controls, negative holdout damage,
ordinary blueprint continuation, same-seed full replay, and exact resume inside
both ordinary evaluations and a damage experiment.

Campaign configurations and complete accepted/rejected result histories are under
`campaigns/`. The campaign confirmation receipts record replay and holdout results;
the owner guide summarizes the current qualified collection. A candidate's
`CANDIDATE` classification is not mainline admission or owner acceptance.
