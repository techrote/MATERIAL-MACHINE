# Structural reconstruction, signal recovery and physical work

The Renaissance repair campaign separates three outcomes that can otherwise look
similar: replacing missing material, restoring a directed signal path, and
restoring finite-powered transport. Its 648 bounded trials matched their stated
expectations. Only the 108 funded, correctly templated trials regained all three.
The other 540 trials are retained causal controls, not successful repairs.

The complete measurements and source fingerprints are in
[the campaign receipt](../evidence/renaissance/repair-campaign/campaign.json).
Thirty-six ordinary world snapshots in
[the specimen directory](../evidence/renaissance/repair-campaign/specimens/)
contain recovery-start and final states for each path and condition. Import any
snapshot into the standalone workshop; no discovery runtime is required.

## What the machine does

A contact sensor detects a real nutrient token. Its signal travels through an
authored, bent wire path and enables a pump. A second nutrient token is the pump's
payload. Moving that token from below to above the pump is the functional output.
The sensor token and payload each have zero resource, so neither secretly fuels
construction. The pump begins with exactly eight energy tokens, sufficient for
one accepted transfer. There is no clock, source, local program or runtime global
controller in this fixture.

Each wire site has an adjacent scaffold whose ordinary state stores the target
material and orientation. A scaffold can reconstruct only its one adjacent target
and spends eight resource units to do so. This is explicitly authored structural
memory. The campaign does not demonstrate inference of unknown anatomy or
reconstruction after both a target and its only template have been destroyed.

The experiment first warms the intact path and verifies its output. It then cuts
the selected wires with repair resource withheld and waits until the downstream
signal reaches zero. Only after this verified loss of function does it add the
repair endowment and transport payload. The interventions are recorded by the
experiment and ordinary checkpoints; they do not steer individual recovery steps.

## Campaign design and measured outcomes

The deterministic matrix contains three paths, three lesion geometries, three
lesion counts, four seeds and six conditions: 648 trials. The seeds are 1, 17, 99
and 607. Lesions contain one, four or eight sites and are scattered, contiguous,
or selected with priority for corners. Some corner choices coincide across
seeds: the 108 funded cases contain 99 distinct path-and-lesion combinations.

| Condition | Trials | Missing wire sites rebuilt | Signal recovered | Payload transferred |
| --- | ---: | ---: | ---: | ---: |
| Correct templates, eight resource per scaffold | 108 | 108/108 trials | 108 | 108 |
| No construction resource | 108 | 0 | 0 | 0 |
| Four resource per scaffold | 108 | 0 | 0 | 0 |
| Lesion templates also removed | 108 | 0 | 0 | 0 |
| Lesion templates specify reversed wire orientation | 108 | 108/108 trials | 0 | 0 |
| Correct construction, no actuator energy | 108 | 108/108 trials | 108 | 0 |

Every reconstructed site cost exactly eight resource units. Every successful
physical output cost exactly eight energy tokens: six assigned to transport work
and two to the model's dissipation sink. There was exactly one accepted actuator
move per successful trial. Material, resource and energy audits passed in every
trial.

| Path | Wire sites | Funded trials | Physical recovery latency, ticks | Mean latency |
| --- | ---: | ---: | --- | ---: |
| Elbow | 98 | 36 | 28–96 | 71.31 |
| Stair | 102 | 36 | 26–101 | 75.00 |
| Meander | 107 | 36 | 10–107 | 77.92 |

Latency starts when repair resource and the payload are supplied. The total
range is 10–107 ticks. Geometry and the position of the most downstream lost
signal determine much of the delay. The pump moves the payload one tick after
the endpoint first reaches its activation threshold. These timings describe
this model and these paths, not a material propagation speed in physical units.

The underfunded condition has ample *global* resource to replace the damaged
sites, but all scaffold reservoirs begin at four. Symmetric transport has no
gradient and no scaffold reaches the eight-unit local threshold. This is a
deliberate failure of local availability, not evidence of resource conservation
failure. In the destroyed-template condition, the missing endowment is placed
in the existing input token, beyond any collector, so the total resource matches
the funded control while structural memory is absent.

The reversed-template control is particularly useful: it replaces every missing
wire and spends the same construction resource as the funded case, yet the
resulting orientation prevents downstream communication and physical work.
Material-count recovery alone would misclassify these 108 trials as functional
repair. The unpowered control demonstrates the additional distinction between a
repaired signal path and an operating material machine.

## Continuation, exhaustion and bounded failure

The focused test suite also reconstructs the entire 107-site meander twice. Each
scaffold begins with 16 resource units, and the pump begins with 24 energy tokens.
After two complete reconstructions, all 1,712 construction units have been spent,
214 wire sites have been reconstructed, and two payload transfers have occurred.
A third complete wire removal stays unrepaired despite the remaining eight
actuator-energy tokens. Energy cannot substitute for construction resource.

Exact checkpoints taken during recovery continue to the same state hash as an
uninterrupted run. Checkpoint reload intentionally starts a new diagnostic
ledger; the experiment carries its already observed repair and move counters
separately. The authoritative state itself contains all information needed to
continue. No hidden template map, scar list or pending repair queue is saved
outside the world.

This population qualifies bounded reconstruction with surviving local templates.
It does not establish arbitrary self-healing, autonomous reproduction,
alternative-route planning, locomotion or repair after total template loss.

## Reproduce and extend

Run from the repository root with Node 22 or newer:

```sh
node --test tests/repair-lab.test.js
node tools/qualify-repair.mjs --out evidence/repair-reproduction/campaign.json
```

For an interrupted or deliberately bounded campaign, resume with the same seeds,
source files and output path:

```sh
node tools/qualify-repair.mjs --seeds 1,17,99,607 --limit 24 --out evidence/repair-resume/campaign.json
node tools/qualify-repair.mjs --seeds 1,17,99,607 --resume evidence/repair-resume/campaign.json
```

The limit counts additional trials in this invocation. Ctrl-C requests a stop
between trials. Receipts are replaced atomically and include the ordered trial
matrix, lesion coordinates, intact/damaged/final hashes, resource and energy
balances, response latencies, expected classifications, and per-file SHA-256
identities. Resume rejects a changed source or configuration. No search process
is required to load the representative saved worlds.

The recorded campaign ran on 2 December 2026, from 03:26:27 to 03:27:30 UTC. Its
dependency fingerprint is
`c399070986cf94c944d83a18266d401cf1ebd9df81ecf5f5cf2f160b5cc62766`;
the surrounding Git head at execution was
`f7be79db14bfb0c0b6d893618980bd4a8d05ac0f`. The new experiment and runner were
uncommitted at that moment, so the receipt's complete per-file identities are the
reproducibility reference. The fingerprint was checked again at completion and
was unchanged. An earlier, separately pinned receipt remains as
`intermediate-campaign.json`. The complete campaign was repeated after the
legacy-sensor compatibility fix: all 648 result rows, including final hashes,
were identical.
