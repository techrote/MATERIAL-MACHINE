# Computational matter

GENESIS-001 gives information a local, editable material representation. Wires,
sensors, Boolean elements, memory and actuators are ordinary cells in the same
world as fluids, heat, reactants and growing tissue. Scene setup constructs an
arrangement; no scene supplies a hidden controller during stepping.

## Local information contract

Orientation is 0 north, 1 east, 2 south, 3 west. Relative ports are front, right,
back and left. The signal byte is an amplitude from 0 to 255; the standard high
threshold is 128. It is an ideal information amplitude, not electric charge.

The computational phase reads a snapshot of the preceding signal state. Every
output is committed after all cells have evaluated. There is consequently no
same-tick chain of gates and no scan-direction advantage. A source first becomes
high on a computational tick; an adjacent wire becomes high on the next tick.
Each ordinary wire subtracts one amplitude unit.

A neighboring cell contributes only when its output points at the receiving
cell. Physical adjacency alone does not connect arbitrarily oriented gates.
A wire emits forward and accepts incoming outputs on the other three sides, so
it can turn a corner. A splitter reads behind and emits forward and to both
sides. Its back port remains an input.

A severed conductor stops future information crossing that location. Previously
transmitted information continues to travel downstream and then drains. The
failure latency is therefore a physical channel property. Replacing the missing
wire restores the same local propagation rule.

## Material roles

| Material | Local behavior | State and ports |
| --- | --- | --- |
| SOURCE | Ideal constant signal | State bit 0 selects on/off; output forward |
| WIRE | Directed attenuation by one | Accepts back and side outputs; emits forward |
| SPLITTER | Directed fan-out | Input behind; output front and both sides |
| SWITCH | State-controlled channel | State bit 0 enables propagation |
| NOT | Local inversion | Input behind; output forward |
| AND / OR / XOR | Two thresholded inputs | A behind, B left, output forward |
| THRESHOLD | Regenerative comparator | State is amplitude threshold; zero means 128 |
| LATCH | Reset-priority memory | Set behind, reset left, persistent state bit 0 |
| CLOCK | Ideal periodic signal | State is half-period; zero means 8 ticks |
| SENSOR | Samples a physical neighbor | Samples behind; mode in program byte |
| PROGRAM | Bounded local data interpreter | Program byte selects the program bank |
| TISSUE | Living directed channel | Same signal primitive as WIRE; active system owns resources and development |
| PUMP | Controlled transfer across one pump cell | Intake behind, outlet forward, control on either side |
| PISTON | One-cell local push | Pushes its front neighbor forward into an empty site |
| CONVEYOR | One-cell transport above the surface | Moves the northern neighbor in the facing direction |
| HEATER / COOLER | Explicit thermal source or sink | Program 0 is always powered; nonzero uses signal control in kernel physics |

CLOCK reads the global integer simulation tick. Separate clock cells with equal
period have equal phase. This is a useful ideal oscillator, not a model of
independently aged physical oscillators.

The program byte is material-specific state: a sensor interprets it as a sensor
mode; a PROGRAM cell interprets it as an instruction-program index. It does not
make every material execute an arbitrary program.

Sensor modes are 0 contact, 1 hot, 2 water, 3 resource and 4 cold. Contact means
nonempty neighboring matter. Hot and cold compare the neighbor's integer
temperature with state, defaulting to 60 and 40 respectively. The resource mode
compares the neighbor's finite resource count with state, defaulting to one.
Water mode checks the actual water material ID.

## Temporal coupling to physics

The authoritative tick performs kernel physics before computation. Sensors
therefore observe the current tick's physical result. Signal-controlled heaters
and coolers consume the signal present at the start of kernel physics; newly
computed control affects their next physical tick.

Pumps, pistons, conveyors and the programmable pump operation submit bounded
movement requests through `world.queueMove`. They never copy matter directly.
The kernel commits those requests after all material systems and validates
occupancy, revisions, contention and the shared moved-cell epoch. An already
moved physical cell cannot receive a second move in that tick.

Pump intake and outlet are each adjacent to the pump body, producing an explicit
distance-two transfer through it. Pumps accept water, corrosive reagent or
nutrient. Pistons and conveyors accept only their declared movable material
families. Occupied outlets refuse work. These are ideal externally powered
actuators; no charge or mechanical energy budget is claimed. Transport preserves
the complete moved cell and the accounting audit checks material/resource/heat
balances.

## The bounded material instruction system

Programs are immutable JSON data with a name and a code array. The maximum is
256 programs, matching the per-cell program byte. Each program contains 1–16
instructions. Each PROGRAM cell has two temporary integer registers, a and b,
plus its persistent 16-bit state.

There is no source-code evaluation, recursion, jump, backward branch, host
callback or dynamic allocation instruction. The interpreter executes at most
16 operations per cell per tick. Repeated pump instructions collapse into one
physical request. Unknown programs remain inert and increment
`metrics.missingPrograms`.

| Instruction | Operation |
| --- | --- |
| constant | Load an explicit bounded integer |
| signal | Sample a directed neighbor port |
| temperature / resource / material | Sample the selected neighbor or self |
| state | Load the persistent local state |
| compare | Compare a register with an integer using eq/ne/gt/gte/lt/lte |
| and / or / xor | Boolean operation on a and b, result in a |
| not | Invert the selected register's thresholded Boolean value |
| latch | Reset-priority memory using a=set and b=reset; return the remembered signal in a |
| store | Write a register to bounded persistent state |
| emit | Write a clamped 0–255 signal output |
| pump | Request the standard physical pump operation when a is high |

The four supplied programs are reset-priority memory, a water detector, a
45/75-degree hysteretic thermostat, and a threshold-controlled pump. The
thermostat contains seven operations: sense the high threshold, sense the low
threshold, update local latch state, invert the memory and emit.

Use `setPrograms(world, programs)` to validate and atomically replace the complete
bank. The execution phase also validates and freezes any newly assigned bank,
so the authoritative hashed bank matches the data that executes. Sparse arrays,
inherited instruction fields, prototype-property port names, unknown operations,
unknown fields, oversized programs and invalid numeric operands are rejected.
A program bank belongs in serialization and deterministic hashing.

Dedicated rules and interpreted programs share the same port helpers and physical
request path. A 300-tick test applies the same changing inputs to a dedicated
LATCH and a programmed latch and compares their signal and persistent state
every tick. The interpreter is an experimental extension mechanism, not a claim
that all common material rules should pay interpretation overhead.

## Reference material computer

The `material-computer` experiment is 72×48 cells, seed 207, with a 400-tick
standard run.

A confined water cell drives a water sensor. A separate heated physical sample
drives a temperature sensor. Directed channels feed the two ports of an AND
cell. Its output sets a material latch. The latch controls a pump through a
long, severable material pathway. The pump transfers water from a finite lower
reservoir into an elevated basin.

The development run produced both input signals at 255, retained state 1, pump
control amplitude 218, eight elevated water cells and 171 total water cells,
with a clean accounting audit. Tests check all four combinations of physical
water/hot-sample availability. Only the joint input sets memory and starts
physical work. Final exact-source evidence belongs to the qualification report.

Removing the water input after the latch sets does not erase memory. Removing
the output wire at (36,15) drains pump control to zero while the stored bit
survives. Restoring that wire with east orientation restores communication.
Reset is a separate physical source at (29,14), facing south.

The named UI actions apply these explicit edits. They are reproducible
experimental stimuli, not ongoing scene controllers.

## Further supplied experiments

| Experiment | Standard configuration | Development observation |
| --- | --- | --- |
| autonomous-pump | 48×40, seed 101, 500 ticks | Five serial pumps executed 25 transfers and elevated five cells by ten rows; 125 water cells remained |
| thermostatic-regulator | 40×30, seed 309, 1200 ticks | Sensed temperature ended at 48, ranged from 17 to 79; controller was high for 210 ticks and low for 990 |
| logic-foundry | 60×48, seed 411, 80 ticks | NOT/AND/OR/XOR outputs matched their configured inputs; latch retained its state |
| signal-channel | 64×24, seed 503, 80 ticks | Fifty-one wire hops reduced amplitude 255 to 204; final threshold regenerated 255 |

The thermostat's sensor, stored hysteresis and heater form an actual thermal
feedback loop against a continuous cooler load. A separate 2400-tick test
requires repeated controller transitions and a sensed peak between 75 and 90.
The observed behavior depends on material heat transfer, not a precomputed
signal schedule.

Living-channel repair belongs to the active-matter system. Computation supplies
the same signal primitive to TISSUE as WIRE. Active-matter integration tests
remove a tissue cell, show that an unfunded channel remains broken, then supply
resource through local collection/transport. Paid one-cell gap repair restores
the signal. See the active-matter documentation for its exact geometry and cost.

## Diagnostics and tests

The computational phase reports evaluated material cells, changed signals,
programmed cells, instruction executions, missing program references and queued
actuator requests. The kernel separately reports committed actuator moves;
queued requests are not evidence that work succeeded.

The lane tests cover all four propagation orientations, corners, attenuation,
severing/restoration, complete AND/OR/XOR truth tables, NOT port isolation,
256-tick memory retention, reset priority, clock period, splitter ports,
switches, thresholds, physical sensing, bounded transport, blocked outlets,
piston/conveyor conservation, malformed programs, interpreter/reference
agreement, hysteresis, instruction budgets, missing programs, all five scenes,
physical-input causality, damaged outputs, thermal feedback, serial pumping and
1000-tick deterministic replay with damage and reconstruction.

This initial reference phase scans the dense world and uses two reusable signal
buffers. Its cost must appear in benchmarks even when kernel chunks sleep.
Optimizing computational activity requires parity against this understandable
reference and explicit wake-up tests; it must not silently freeze signal fronts
or clocks.

## Extension procedure and limits

Add a common specialized material through the stable registry, a small rule in
the computational rule table, an explicit output-port policy, and phenomenon
tests. Reuse the local input helpers and queue physical work through the kernel.
For a programmable behavior, first attempt a short bounded data program. Add a
new instruction only when its state effects and maximum work are explicit.

Current limitations include ideal signal power, global-phase clocks, single
amplitude channels, no noise model, no electrical-network solver, no independent
charge inventory, no pressure field, no rigid-body actuator mechanics and no
general-purpose CPU inside a cell. The finite reservoirs and intake geometry
also limit continued pumping after a free surface recedes below the intake.
Arbitrary circuit recovery, self-replicating processors and autonomous crawlers
are not claimed.

A useful next comparison is specialized versus interpreted rules under identical
dense-circuit workloads, measuring the computation phase rather than renderer
FPS. No speed advantage is claimed without that controlled comparison.
