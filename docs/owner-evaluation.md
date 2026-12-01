# Owner evaluation: ten minutes with MATERIAL-MACHINE

**Owner acceptance status: pending.** This is a practical evaluation sequence for
the owner's Windows/Firefox machine. It describes expected behavior from the
implemented model and its scientific tests; it does not claim that an owner
playtest or browser smoke test has already passed. Use the final delivered
revision's qualification report for automated evidence.

## Contents

1. **Open the offline laboratory — 00:00–00:45.** Check that the packaged HTML opens independently of a repository or server.
2. **Exercise the material computer — 00:45–02:30.** Observe physical inputs, memory, pumping and damage to the real signal path.
3. **Observe the lift pump — 02:30–03:30.** Check water climbing through five locally controlled stages.
4. **Try grains and water — 03:30–04:30.** Check falling, density exchange, containment and basic editing.
5. **Grow the artificial organism — 04:30–05:45.** Observe finite-resource branching and resource transport.
6. **Compare small and large damage — 05:45–07:15.** Distinguish genuine local repair from an unsupported wider gap.
7. **Watch thermal feedback — 07:15–08:00.** Check that the controller cycles rather than treating temperature as a fixed decoration.
8. **Check checkpoint, save and replay — 08:00–09:15.** Verify that persisted state and replay return to the same tick and hash.
9. **Record the result — 09:15–10:00.** Return enough evidence to reproduce any problem and separate acceptance from remaining limitations.

## 1. Open the offline laboratory

**00:00–00:45**

Extract the delivery package into a fresh folder. Open **dist/MATERIAL-MACHINE.html**
with Firefox. Use the packaged file, rather than the source tree's
`web/index.html`. The packaged HTML embeds its code and styles and is intended to
run directly from a local file without Node, an installation, a server or a network
connection.

The page should display the material laboratory and begin **PAUSED** on **Two-input
material computer**. You should see an experiment selector and material palette
on the left, the cell world and transport controls in the center, and the cell
inspector on the right.

Check that resizing the browser keeps the world usable. Move the pointer over a
cell: the coordinates and inspector should follow it. **Shift-click** pins the
probe. Ordinary left dragging paints; right dragging erases, so use Shift when
you want to inspect without editing.

Useful controls throughout the evaluation:

| Control | Effect |
| --- | --- |
| Run / Pause, or Space | Starts or pauses stepping |
| Step, or the period key | Advances one tick and pauses |
| +32 | Advances exactly 32 ticks and pauses |
| Rate | Requests a simulation rate; actual progress is shown by TICK |
| Reset | Restarts the selected experiment with the displayed seed |
| View | Selects material, information, temperature, resource or diagnostic overlays |
| Labels | Hides annotations when they obscure a small feature |
| Checkpoint / Restore | Saves and restores one in-memory state |
| Measure | Records the current state hash in the laboratory notebook |

Follow the **TICK** display rather than assuming that a requested rate is achieved
on every machine. A tick is a simulation update, not a display frame.

If the loading message remains indefinitely, the canvas is blank, controls do not
respond or an error appears, record the file's source revision, Firefox version
and exact message. That is a failed startup evaluation, not successful physical
acceptance.

## 2. Exercise the material computer

**00:45–02:30**

Keep **Two-input material computer** selected. Change **View** to **Information**,
set **Rate** to **60 ticks/s**, press **Run**, and pause after approximately 400
ticks.

The two inputs are actual matter: confined water and a heated physical sample.
Their sensors feed an AND gate. Its output sets a material latch, and the latch
drives the water pump through a visible channel.

In the unmodified default scene, expect:

- **water input** and **heat input** to reach 255;
- **remembered** to become 1;
- **pump signal** to exceed 128;
- water to appear in the elevated collection basin;
- **total water** to remain 171;
- **Balance accounted**.

The reference scene at exactly tick 400 has eight elevated water cells. The
interactive acceptance check is that water is actually transported, while its
inventory remains accounted; your paused tick may differ.

Now use the experiment buttons:

1. Click **Remove water input**, then **+32** twice. The water sensor should go
   low, while **remembered** stays 1 and the pump remains enabled. This is retained
   local state rather than a continuously asserted input.
2. Click **Cut output pathway**, then **+32** twice. The real wire cell disappears;
   after propagation delay, **pump signal** should become 0 while **remembered**
   remains 1. Water already in the world can still move under gravity.
3. Click **Rebuild output pathway**, then **+32** twice. The rebuilt material
   reconnects the remembered output and the pump signal should return.

The rebuilding button paints a conductor; it is a manual repair control. Automatic
resource-paid repair is evaluated separately below.

Removing an input intentionally changes the original fixture. Its exact
**CRITERIA MET** label may disappear even when the expected memory and damage
behavior works. Continue checking the relevant observations and
**Balance accounted** rather than treating every edited fixture as the original
acceptance case.

## 3. Observe the lift pump

**02:30–03:30**

Select **Autonomous five-stage lift pump**. Return to **Material + signals** view,
run to at least 500 ticks, and pause.

Water should rise through the narrow five-stage pump column into the upper basin.
At the default seed, the reference tick-500 result has five elevated water cells
and 125 total water cells. The complete cells are transported; a painted blue
effect is not substituted for water.

Use **Cut control spine**, then advance **+32** twice. The signal to the upper
stages should drain away. The lower stages below the cut can still operate, so the
expected result is interrupted upper-stage control rather than an instantaneous
freeze of every water cell. **Restore control spine** reconnects that path.

The strip's **ACTUATOR MOVES / TICK** value reports the most recent tick, not a cumulative
lifetime count. It can read zero between successful pump transfers. Use elevated
water and the visible signal path to judge the machine.

## 4. Try grains and water

**03:30–04:30**

Select **Gravity / fluid basin**, choose **Material + signals**, and run for at
least 240 ticks.

The granular block should fall, meet the liquid and move downward through density
exchange. Structural barriers should remain solid and contain the materials.
Before any editing, observations should retain **448 sand cells** and **2,124 water
cells**, with the mean sand height moving downward.

Pause and create a **Checkpoint**. Filter the material palette for **Granular**,
select it, and paint a small amount into empty space. Advance **+32** and confirm
that the added matter falls. Right-drag over a few cells to erase them. The
accounting indicator should continue to account for those intentional edits.

Press **Restore** to return to the checkpoint. This small interaction also checks
that painting, erasing, pointer position and cell size feel usable on the owner's
display. Record awkward targeting, unreadable cells or unexpected scrolling as
usability findings.

For the physical timing example, select **Falling-particle material clock** and
advance **+32** four times. Its five falling grains should remain accounted and
produce three elevated water cells at the default seed. Reset, click **Obstruct
grain path** before advancing, and repeat: the blocked grains should produce no
detector pulses or lifted water. This finite pulse train is generated by moving
grains, without a CLOCK, SOURCE or PROGRAM cell.

## 5. Grow the artificial organism

**04:30–05:45**

Select **Artificial organism · bounded branching**. Run to at least 360 ticks and
pause. Change between **Material + signals** and **Resource** views.

The seed should differentiate into a root while new tips build branching tissue.
The initial endowment is finite: 3,072 resource units in the seed plus three
nutrient cells containing 64 each. Roots assimilate those nearby nutrients and
resource travels through the resulting material.

At exactly tick 360, the default reference result is:

| Observation | Reference value |
| --- | ---: |
| Roots | 1 |
| Tissue cells | 80 |
| Tips | 13 |
| New growth cells | 93 |
| Remaining resource | 2,148 |
| Spent resource | 1,116 |
| Maximum generation | 20 |

The accounting identity is **3,264 = 2,148 + 1,116**, and the 93 newly built cells
cost twelve units each.

Try **Cut one trunk cell** while paused. Inspect the temporary hole, then advance
**+32**. With sufficient local resource, an aligned one-cell gap should be
reconstructed and the repair count should increase. **Add finite root nutrient**
places an actual additional resource cell beside the root.

Remaining resource is not a global spending account. A remote tip may stall even
while the root retains inventory. The organism is an implemented growth and repair
model; it does not reproduce, walk, maintain a metabolism or imply biological
life.

## 6. Compare small and large damage

**05:45–07:15**

Select **Living circuit · local repair** and choose **Information** view. The
starting channel contains a one-cell gap.

Advance **+32** three times. The gap should now contain TISSUE, **repair cells**
should be 1, **spent resource** should be 8, and the output signal should be 224.
The channel has paid for a physical replacement cell and information has crossed
that cell.

Use **Cut one living cell**, then advance **+32** twice. A further funded one-cell
repair should reconnect the channel. The exact original fixture predicate may now
be false because it specifies one repair rather than two; that does not invalidate
the observed second repair.

Now use **Cut a two-cell gap** and advance **+32** twice. The downstream signal
should drain to zero. Use **Add root with reserve** and advance another two
**+32** steps. In this simple straight channel, the two-cell gap should remain:
extra resource does not provide a reconstruction rule for wider damage.

This distinction is the intended result. The system restores a locally inferable,
aligned one-cell discontinuity. It does not silently restore a saved blueprint or
perform arbitrary self-healing.

## 7. Watch thermal feedback

**07:15–08:00**

Select **Programmable thermal regulator**, choose **Temperature** view, set
**Rate** to **240 ticks/s**, and run through roughly 1,200 ticks.

Inspect the central conductor at **10,10**, the programmable controller at
**11,10**, and the heater at **12,10**. The controller should switch between signal
0 and 255 as its local hysteresis state changes. Its thresholds are 45 and 75 model
temperature units; finite thermal transport permits overshoot, so this is not an
exact constant-temperature display.

**instruction count** should be 7 while the programmed cell is present. The
continuous cooler is an explicit environmental load. Removing the controller
using **Remove controller** should disconnect its heater-control signal after the
defined update delay. **Restore controller** places the programmed material back.

These are model temperatures, not calibrated physical degrees. Heater and cooler
contributions are intentional external sources and sinks.

## 8. Check checkpoint, save and replay

**08:00–09:15**

Return to a fresh **Living circuit · local repair** scene and advance **+32** three
times.

1. Press **Measure**. Keep the tick and hash recorded in **LAB NOTEBOOK**.
2. Press **Checkpoint**.
3. Use **Cut one living cell**, then **+32** twice. Press **Measure** again.
4. Click **Save runtime state** and **Export input replay**. Keep the two JSON files
   just downloaded.
5. Press **Restore** and then **Measure**. The first checkpoint tick and hash
   should return.
6. Click **Load state / blueprint / replay** and select the runtime-state JSON you
   just saved. Its tick and hash should match the later saved state.
7. Load the replay JSON. Replay should finish at the recorded final state and
   verify its hash.

After importing a file, the application shows generic imported-state observations
rather than pretending to retain an experiment's historical telemetry. The saved
cell fields, memory, tick and program bank are the authoritative state.

**Export blueprint** is a different operation: it resets signal and computational
memory while preserving the material arrangement and resource inventory. Its hash
is expected to differ from a live runtime snapshot.

The HTML itself contains the application. Saved JSON files contain your
experiments. Keep both if you want to preserve the tested application revision
and your own work.

## 9. Record the result

**09:15–10:00**

A useful owner report can be short:

```text
Package source commit:
HTML SHA-256 from manifest, if supplied:
Windows / Firefox version:
Window size or display resolution:

Opened offline from a fresh folder: PASS / FAIL
Computer inputs, memory and damaged pathway: PASS / FAIL
Five-stage pump: PASS / FAIL
Grains, water and editing: PASS / FAIL
Growth and finite resource: PASS / FAIL
One-cell repair / wider-gap failure: PASS / FAIL
Thermal control: PASS / FAIL
Checkpoint / save / replay hashes: PASS / FAIL

Scene, seed and tick of any problem:
Expected behavior:
Observed behavior:
Screenshot, saved state or replay:
Usability or performance notes:
```

The source commit and HTML digest in the supplied manifest identify the package;
opening the page does not itself perform cryptographic package verification.

Treat **UNEXPLAINED BALANCE CHANGE**, a replay hash mismatch, a stuck loading
screen, a nonresponsive essential control or unexpected loss/duplication of
material as a concrete failure to investigate. Record the scene, seed and tick
before resetting.

A scene's scientific predicate, the balance audit and owner acceptance answer
different questions. An edited scene can correctly fail its original predicate.
An accounted artificial rule is not automatically realistic physics. A successful
cloud test is not a substitute for this owner-machine evaluation.

For the model's detailed boundaries and retained negative findings, see
[known-limitations.md](known-limitations.md).

