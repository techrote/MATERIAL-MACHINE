# Falling-particle clock: information encoded in moving matter

The `granular-pulse-clock` experiment is a finite physical timing device coupled
to material control and useful physical work. It contains no CLOCK, SOURCE or
PROGRAM cell. Five ordinary granular cells falling through a shaft generate the
entire input signal.

This is a deliberately small computation: spatial separation encodes time
intervals, a contact detector converts local occupancy into pulses, a material
channel delays those pulses, and a pump attempts a bounded transfer for each
command. The result is sensitive to both damage and physical transport capacity.

## Apparatus and local rules

The world is 72×64 cells with seed 617. A one-cell-wide shaft contains five
grains at y=4,8,12,16,20. The physical contact detector samples shaft position
(12,30). Gravity moves an unobstructed grain at most one neighbor per tick.
The sensor reads actual neighboring occupancy after physics. It does not know
how many grains were placed or when they should arrive.

A directed material channel connects the detector to a pump at (34,38). The
pump receives each pulse 29 ticks after detection, attempts to move one water
cell through its body, and obeys the same physical contention and occupied-site
rules as every other actuator. Its finite reservoir initially contains 570
water cells. A separate upper basin collects successful transfers.

Scene setup defines initial material arrangements only. The standard kernel,
computational system and active-material system execute all subsequent ticks;
there is no apparatus-specific runtime system or injected timing callback.

## Measured behavior and negative controls

For the standard 120-tick run, the five detection ticks are 10,14,18,22,26. The
five pump-control ticks are 39,43,47,51,55. Successful physical transfers occur
at ticks 39,43,51, leaving three elevated water cells. All five grains and all
570 water cells remain accounted for.

| Initial condition | Detector output | Elevated water | Interpretation |
| --- | --- | --- | --- |
| Standard five-grain train | Five pulses, four ticks apart | 3 | Geometry becomes timing, timing causes work |
| No grains | No pulses | 0 | No hidden electronic clock supplies the signal |
| Shaft blocked at (12,27) | No pulses | 0 | Physical obstruction prevents information generation |
| Wire removed at (22,30) | Original five detector pulses | 0 | The physical clock still runs but communication fails |
| Three grains six cells apart | Ticks 14,20,26 | 1 | Grain spacing controls timing |
| The same three-grain train shifted down two cells | Ticks 12,18,24 | 2 | Translation advances timing; work also depends on the fluid state at arrival |

These are exact observations for the recorded seed and model. They are not
measurements of real granular flow, acoustic timing, physical power efficiency
or owner-machine performance.

The actuation result is intentionally not one transfer per signal pulse. On two
baseline commands the required transport endpoints are unavailable, and the
material pump refuses work. A counter that simply incremented on each pulse
would report five; the physical simulation reports three. Reliable machines
will need buffering, request persistence or feedback when the work channel
cannot accept every information event.

## Obstruction changes the represented information

A second intervention starts with a blocked shaft, waits 80 ticks and removes
the obstruction. The grains have compacted above the blockage. The released
train reaches the detector at ticks 84,86,88,90,92: five pulses separated by two
ticks, rather than the original four. Two water transfers succeed in the
subsequent observation period.

Removing the obstruction restores motion but does not reconstruct the original
spatial timing pattern. That loss of timing information is a material result of
the blocked grains settling against one another. It is not a controller reset
or a special failure flag.

The GUI supplies explicit block/unblock and cut/restore edits. Use them before
the grain train passes; reset restores the original finite apparatus. Step or
slow playback makes individual pulses easy to inspect.

## Qualification and limits

`tests/mechanical.test.js` checks exact pulse timing, geometry-dependent period
and latency, no-grain and blocked-path negative controls, separation of clock
generation from downstream communication, changed timing after releasing a
compacted train, physically refused actuator work, full inventory accounting,
and deterministic sleeping/reference equivalence.

The device is a single-use pulse train, not a perpetual oscillator. Gravity is
the engine's discrete one-step material rule, with no continuous acceleration
or calibrated grain contact mechanics. The sensor and channel are ideal signal
materials. These limits make the timing causality precise while leaving richer
fluidic, mechanical-memory and recirculating clock experiments as future work.
