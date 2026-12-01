# GENESIS-001 experimental findings

The integrated model demonstrates a complete material chain: neighboring matter
produces information, local gates and state transform it, and that information
commands actual material transport. The strongest negative results concern
physical throughput, local resource availability and the limited information
available for reconstruction.

This note consolidates development observations, not a replacement for the final
exact-source qualification report. Fresh measurements were made on 2026-12-01
with Node v24.22.3, Linux x64. The simulation and scene files matched commit
`8c0d58deb864f37a9065231328afe2b7238de13b`; concurrent working-tree changes concerned
I/O, packaging, UI, tests and documentation. Every fresh scene run below passed
its declared predicate and independent inventory audit.

## Units and interpretation

A tick is a discrete simulation step, not a measured second. A distance is a grid
cell or neighborhood hop, not a calibrated length. Water and grain counts are
occupied material sites; no volume or mass in SI units is assigned. Temperature
uses signed integer model degrees with equal model heat capacity per site.
Pairwise heat exchange conserves the model thermal sum, while heaters and
coolers declare external additions and removals. Phase changes have no latent
heat model.

Signals are amplitudes from 0 through 255, with a standard Boolean threshold of
128. They are not voltage, current or conserved charge. Pumps, pushers and
conveyors use ideal external power. Their useful result is real cell transport
under occupancy and contention rules; no mechanical energy cost or efficiency
has been measured or implemented.

Resource units are a separate finite integer inventory. New active cells cost
12 units and an eligible one-cell tissue repair costs 8. These implemented costs
do not imply joules, chemical stoichiometry or real biomass density.

## Reference machines

| Scene | Dimensions; seed; ticks | Observed result | Final state hash |
| --- | --- | --- | --- |
| material-computer | 72×48; 207; 400 | Both physical input signals 255; remembered state 1; pump control 218; eight water cells elevated; 171 water cells preserved | `68f90b50aaee79e2` |
| autonomous-pump | 48×40; 101; 500 | Five water cells elevated ten rows through 25 committed transfers; top-pump control 244; 125 water cells preserved | `227c7399825365cd` |
| thermostatic-regulator | 40×30; 309; 1200 | Sensed temperature 48; hysteresis state 1; seven instructions per controller tick | `407d5baeaa22c866` |
| granular-pulse-clock | 72×64; 617; 120 | Five material pulses produce three successful water transfers; five grains and 570 water cells preserved | `faf03bb044d61560` |
| living-wire-repair | 48×24; 816; 80 | One missing cell reconstructed; output amplitude 224; 30 tissue cells; 8 resource units spent | `59aec83ccf644ee9` |
| artificial-organism | 80×56; 12012026; 360 | One root, 80 tissue cells, 13 tips, 93 growth events, maximum generation 20 | `db892fa33c494b01` |

Reproduce a row with its scene, seed and tick budget:

```sh
node tools/run.mjs --experiment material-computer --seed 207 --ticks 400
node tools/run.mjs --experiment autonomous-pump --seed 101 --ticks 500
node tools/run.mjs --experiment thermostatic-regulator --seed 309 --ticks 1200
node tools/run.mjs --experiment granular-pulse-clock --seed 617 --ticks 120
node tools/run.mjs --experiment living-wire-repair --seed 816 --ticks 80
node tools/run.mjs --experiment artificial-organism --seed 12012026 --ticks 360
```

### Material computer and autonomous pump

The computer's two inputs are physical: confined water and a hot sample. Tests
remove each independently and check all four input combinations. Only joint
availability sets the memory and starts water transfer. Removing an input after
memory has been set does not erase the stored bit. Cutting the output wire drains
pump control to zero while preserving memory; rebuilding the wire restores
communication. These assertions concern actual cell arrangements rather than a
scene-specific control object.

The independent pump control removes its water sensor before the run. At 500
ticks it has zero elevated water, compared with five in the intact apparatus;
all 125 water cells remain. A pump command also refuses occupied outlets and
cannot move a cell which already moved in the kernel's current movement epoch.
Finite reservoir level and local intake availability limit continued operation.

Relevant tests in `tests/computation.test.js` include
`flagship requires both physical inputs before memory and actuation engage`,
`flagship retains memory after losing input but damaged output stops the actuator`,
`blocked pump outlet does not overwrite occupied matter or duplicate water` and
`five-stage autonomous lift moves water ten rows upward without mass creation`.

### Thermostat: feedback versus a passive ceiling

The seven-operation controller implements local hysteresis: the remembered hot
state sets at 75 model degrees, clears at 45 and inverts to control the heater.
The cooler remains an explicit load. During the 1,200-tick observation, the sensed
temperature ranged from 17 to 79, the controller was high for 210 ticks and low
for 990, and its output changed four times.

A targeted 2,400-tick comparison used the same thermal apparatus:

| Controller | Final sensed temperature | Observed range | Output transitions |
| --- | --- | --- | --- |
| Local hysteretic PROGRAM | 66 | 17–79 | 9 |
| Continuous SOURCE replacing the controller | 1,130 | 17–1,130 | 1 |

Thus the bounded temperature is caused by feedback. It is not a clamp at the
upper setpoint or a passive property of the chamber. Both variants retained
clean model accounting. This result does not establish a real thermostat's
stability margins or electrical efficiency.

The comparison changes only (11,10) to SOURCE with `{orientation: 1, state: 1}`
after `thermostatic-regulator.setup(world)`. The automated
`physical thermostat closes its loop, cycles and bounds the sensed temperature`
test checks repeated feedback transitions and a sensed peak between 75 and 90.

## Information propagation, gates and memory

The synchronous signal snapshot makes velocity independent of scan direction.
`signal velocity is exactly one neighbor per tick in all four orientations`
checks the arrival front and amplitude at each distance. Oriented output ports
prevent incidental neighboring material from becoming an unintended connection;
corner and splitter tests check the corresponding geometry.

The `signal-channel` scene uses 51 ordinary wire cells. After 80 ticks with seed
503, source amplitude 255 has become 204 and a downstream threshold regenerates
255. Its hash is `1ab5f92f902b3e96`.

Attenuation has a useful failure regime. A targeted 128-wire channel ended at
amplitude 127, so its standard threshold output remained zero. Replacing the
wire at its midpoint with a threshold element produced endpoint amplitude 191
and restored threshold output 255. This is an actual material regeneration
requirement, not an arbitrary maximum wire length in the scene loader.

The comparison is small enough to reproduce directly:

```js
import { createWorld, MAT } from './src/engine.js';
for (const repeater of [false, true]) {
  const w = createWorld({ width: 132, height: 3, seed: 701 });
  w.setCell(1, 1, MAT.SOURCE, { orientation: 1, state: 1 });
  for (let x = 2; x <= 129; x++) w.setCell(x, 1, MAT.WIRE, { orientation: 1 });
  if (repeater) w.setCell(65, 1, MAT.THRESHOLD, { orientation: 1, state: 128 });
  w.setCell(130, 1, MAT.THRESHOLD, { orientation: 1, state: 128 });
  w.step(140);
  console.log(repeater, w.signal[w.index(129, 1)], w.signal[w.index(130, 1)]);
}
```

AND, OR and XOR pass complete two-input truth tables; NOT ignores its unrelated
side port. A reset-priority latch retains a pulse for 256 ticks after set is
removed, and simultaneous set/reset clears it. A four-instruction programmed
latch and the specialized material produce identical signal/state traces over
300 changing-input ticks. These demonstrate meaningful common semantics between
specialized rules and the bounded interpreter. They do not constitute an
interpreter-performance comparison.

The ideal CLOCK uses global tick phase and a configured half-period. No
independently powered oscillator dynamics or signal-noise/error-rate model is
claimed. Damage introduces finite downstream drain latency: previously emitted
information does not disappear instantaneously when an upstream wire is cut.

## Mechanical timing and physical throughput

The granular clock contains no SOURCE, CLOCK or PROGRAM material. Grain spacing
is its time representation. With the standard five-grain arrangement:

| Observation | Ticks |
| --- | --- |
| Physical occupancy at detector | 10, 14, 18, 22, 26 |
| Control at pump after 29-hop delay | 39, 43, 47, 51, 55 |
| Committed physical transfers | 39, 43, 51 |

All five commands arrive; only three find usable transport endpoints. A command
counter would incorrectly report five units of useful work. Material machines
need request persistence, buffering or feedback when information bandwidth
exceeds physical acceptance capacity.

The freshly repeated controls give distinct outcomes:

| Control | Detector pulses | Transfers | Meaning |
| --- | --- | --- | --- |
| Remove all grains | 0 | 0 | No hidden clock supplies the signal |
| Obstruct shaft above detector | 0 | 0 | Physical access is necessary for generation |
| Sever the information channel | 5 | 0 | Generation can continue while communication fails |

Blocking the shaft for 80 ticks and then clearing it releases a compacted train
at ticks 84,86,88,90,92. Its period is two ticks instead of four. Removing damage
restores motion but does not reconstruct the geometry which encoded the
original timing. `clearing an obstruction restarts material flow but its
compacted geometry has changed the clock` verifies this result.

The apparatus is a finite pulse train. Gravity here is discrete downward motion,
not continuous acceleration or calibrated grain-contact mechanics. See
`mechanical-computation.md` for the complete parameter variations.

## Growth, resource locality and bounded repair

The organism begins with an authored seed reserve of 3,072 resource units and
three neighboring nutrients containing 64 each. It acquires all 192 nutrient
units. Its 93 growth events spend exactly 1,116, leaving 2,148:

```text
3264 initial = 2148 remaining + 93 × 12 growth cost
```

The shell in the scene is authored. Branching and tissue differentiation arise
from the local active rules; shell formation and arbitrary target morphology do
not. The active generation bound is 64, while the measured flagship reaches 20.

Local availability matters more than a global total. In `resource-filament`
(seed 4242, 360 ticks), nine new cells cost 108 units and 276 remain. Its final tip
holds 11 units, below the 12 needed for another cell. This finite-run observation
shows why global remaining inventory does not establish that the current front
can grow. It does not by itself prove permanent arrest. Per-bond transport is
capped at four units per tick, with an integer dead band below a difference of
four.

Other negative regimes are explicit:

- `starvation-control`, seed 99, 240 ticks: one tip persists, with zero growth,
  zero inventory and zero resource creation.
- `morphogenesis-inhibition`, seed 2203, 120 ticks: the inhibited tip retains all
  120 units while its matched control creates four tissue cells and spends 48.
- An unknown morphology stays dormant rather than executing an unbounded rule.

The living-wire scene starts with 464 resource units on 29 tissue cells and one
empty gap. It spends 8, leaves 456, creates the missing tissue and restores an
output of 224. The stronger integration test first carries a signal through an
intact unresourced channel, cuts it, observes the downstream signal drain, and
then supplies finite nutrient through a collector. Ordinary local transport pays
for one repair and restores function.

The reconstructible regime is narrow: one EMPTY cell bracketed by aligned
TISSUE with matching direction and programme. Two-cell gaps, mismatched ends,
inhibition or inadequate local resource fail to reconstruct. The rule has no
historical anatomical blueprint and cannot infer a destroyed gate or latch.
Tests `repair cannot fabricate missing resources`, `misaligned ends and two-cell
gaps do not imply a reconstructible channel` and `physical damage stops a living
circuit; nutrient-fed local repair restores it` preserve those boundaries.

## Reproduction and capability boundary

Run the relevant scientific tests directly:

```sh
node --test tests/computation.test.js tests/mechanical.test.js tests/active.test.js
```

The current committed primitives include Boolean gates, a level-sensitive
reset-priority latch, a threshold element, ideal clocks, a two-state hysteretic
controller, physical sensors, local transport actuators, finite resource growth
and narrowly specified repair. Kernel tests separately check barriers, density
exchange, bounded movement, thermal flux, declared reactions and accounting.

**Counters, multiplexers, an autonomous crawler and an evolutionary laboratory
are not delivered or qualified.** Other missing investigations include general
flip-flop/counter circuits, arbitrary anatomical reconstruction, metabolic upkeep,
reproduction, reaction–diffusion pattern systems and mechanically deformable
bonds. Constructibility from Boolean primitives is not evidence that a particular
machine has been built and tested.

The next useful steps are driven by the measured failures: persistent actuator
requests and feedback, improved directed resource transport, richer but bounded
repair evidence, physically independent timing elements, and larger computation
artifacts with explicit signal regeneration. Shared-cloud runtime measurements
and owner-machine usability remain separate from these deterministic model
observations; performance results belong in the benchmark reports.
