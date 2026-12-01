# Experiment, snapshot, blueprint and replay formats

MATERIAL-MACHINE separates an experiment's scientific definition from the
portable material state used to instantiate or continue it. The authoritative
codecs are `src/io/world-format.js` and `src/io/replay.js`; programme validation
is in `src/materials/computation.js`.

## Which representation to use

| Representation | Purpose | Preserves | Resets or omits |
| --- | --- | --- | --- |
| Experiment descriptor | Define a reproducible scientific task | Dimensions, seed, initial arrangement, parameters, tick budget, measurements and success criteria in repository code | It is a setup definition, not a running-world checkpoint |
| World snapshot | Continue the current material simulation | Every cell field, world dimensions, seed, tick and complete programme bank | Solver scratch, sleeping/dirty flags, historical accounting ledger, active-matter telemetry and UI state |
| World blueprint | Start the saved material arrangement with reset computation | Current morphology, materials, temperature, resource, orientation, programme selections, programme definitions and material-specific configuration | Tick becomes zero; all signals become zero; LATCH and PROGRAM state becomes zero |
| Input replay | Reproduce edits and elapsed simulation from an initial snapshot | Initial world, ordered timestamped paint/erase events, ending tick and normally an expected final hash | Renderer timing, pointer gestures between recorded cells, UI logs and earlier recording sessions |

Blueprints retain state for other species. That includes source/switch settings,
clock half-periods, sensor thresholds, growth generations and reaction-front age.
They also retain the current resource and thermal inventory. A blueprint is a
new computational start of the saved arrangement; developing an independent
organism-genome format remains future work.

Imported worlds use a new diagnostic accounting baseline. A successful audit
after import verifies subsequent declared balance changes against that baseline.
It does not reconstruct the source world's historical resource expenditures or
prove that no earlier unaccounted mutation occurred. Preserve qualification
reports alongside snapshots when that history matters.

## Repository experiment descriptors

An experiment descriptor exports an `id`, `name`, `description`, `width`,
`height`, `seed`, `ticks`, `setup(world)`, `measure(world)` and
`success(measurements, initialMeasurements, world)`. The runner calls setup once,
steps the standard engine and evaluates measurements. An experiment does not
receive an unrestricted per-tick scenario-controller callback.

Optional annotations contain `{x, y, text}`. Optional named actions describe
explicit rectangular edits using `{id, label, kind, x, y, width, height,
material, props}`. The UI records those edits through the same input path as
manual painting. Annotation and action definitions are presentation/experimental
metadata rather than extra simulation truth.

List and run the supplied descriptors with:

```sh
node tools/run.mjs --list
node tools/run.mjs --experiment material-computer --seed 207 --ticks 400
node tools/run.mjs --experiment granular-pulse-clock --save clock-state.json
node tools/run.mjs --all --output experiment-results.json
```

A world file contains the material arrangement and programme bank, not the
original descriptor's arbitrary measurement functions. Importing it into the
lab therefore creates an imported-world view instead of silently attributing
old experiment telemetry or criteria to it.

## World document header

Both world kinds use `schema: "material-machine/world"` and format `version: 1`.
The `semantics` field must equal the engine's supported simulation-semantics
version, currently 1. `engine` records the producer's version string; the parser
uses the semantics version for compatibility. Record the exact Git commit or
package manifest when identifying a particular development build.

| Field | Required value or bound |
| --- | --- |
| schema | `material-machine/world` |
| version | Supported world format version, currently 1 |
| semantics | Supported simulation semantics, currently 1 |
| engine | Producer metadata, emitted as `0.1.0-genesis` in this release |
| kind | `snapshot` or `blueprint` |
| name | A string of at most 160 JavaScript UTF-16 code units |
| width / height | Integers from 1 through 4096; their product must not exceed 1,048,576 |
| seed | Integer from 0 through 4,294,967,295 |
| tick | Integer from 0 through `Number.MAX_SAFE_INTEGER - 1_000_000`; blueprints require zero |
| programs | Explicit validated programme-bank array, including an empty array when appropriate |
| runs | Row-major run-length-encoded complete cell state |

Serialized string imports are limited to 48 MiB of actual UTF-8 data
(50,331,648 bytes). The browser also checks the selected file's byte size before
reading it. Non-ASCII text counts by encoded bytes, rather than JavaScript
string length. Object-based API inputs are still constrained by dimensions,
run counts, integer ranges and programme limits.

## Cell run encoding

Each run is an array of exactly eight integers:

```json
[count, material, temperature, signal, state, resource, orientation, program]
```

The first integer is a repetition count from 1 through the world's cell count.
The remaining seven integers describe a complete cell. Runs fill rows from
left to right and then top to bottom. They must fill the world exactly, with no
trailing deficit or overflow.

| Cell field | Range and interpretation |
| --- | --- |
| material | An explicitly registered material ID; GENESIS-001 currently defines IDs 0–41 |
| temperature | Signed integer from -32,768 through 32,767 |
| signal | Integer amplitude from 0 through 255 |
| state | Material-specific integer from 0 through 65,535 |
| resource | Integer inventory from 0 through 65,535 |
| orientation | 0 north, 1 east, 2 south, 3 west |
| program | Material-specific byte from 0 through 255 |

The program byte indexes the programme bank only for PROGRAM material. Other
materials use that byte for their own documented modes, such as sensor mode,
heater control and morphology. A PROGRAM run must reference an existing bank
entry. The decoder rejects missing identities rather than silently attaching a
default programme.

Empty cells still have complete scalar state. Compression compares every field,
not just material identity. Temperatures and resource inventories are not
implicitly discarded merely because a cell's material is empty.

### Complete small snapshot

This three-cell world is a source facing east followed by two east-facing wires.
Its programme bank is explicitly empty because it contains no PROGRAM cells.

```json
{
  "schema": "material-machine/world",
  "version": 1,
  "semantics": 1,
  "engine": "0.1.0-genesis",
  "kind": "snapshot",
  "name": "Three-cell channel",
  "width": 3,
  "height": 1,
  "seed": 7,
  "tick": 0,
  "programs": [],
  "runs": [
    [1, 17, 20, 0, 1, 0, 1, 0],
    [2, 16, 20, 0, 0, 0, 1, 0]
  ]
}
```

After three ticks its signal array is `[255, 254, 253]`. No renderer or special
experiment controller is needed to obtain that result.

## Programme bank identity and editing

A bank contains at most 256 entries, corresponding to the per-cell program byte.
An entry contains only `name` and `code`. Names contain 1–80 UTF-16 code units;
code contains 1–16 validated instructions. For example:

```json
{
  "name": "Water detector",
  "code": [
    { "op": "material", "reg": "a", "port": "back" },
    { "op": "compare", "reg": "a", "relation": "eq", "value": 3 },
    { "op": "emit", "reg": "a" }
  ]
}
```

The bank's array position is its identity. Moving an entry changes the meaning
of the same program byte in every referencing cell. Names are descriptive;
there is no implicit name-based relinking. All definitions are saved, validated,
frozen and included in the world-state hash. Object-key order is canonicalized
for hashing, while array order remains meaningful.

The laboratory's programme editor validates the entire proposed bank and checks
all existing PROGRAM references before replacing it. Applying a new bank starts
a new input recording at the current world state, with the new definitions in
its initial snapshot. It preserves the existing cells' state and signal; reset
or load a blueprint when a fresh computational state is required. A previously
created checkpoint retains its own captured programme definitions.

See `computational-matter.md` for the instruction set and boundedness contract.

## Replay document and event timing

A replay has these fields:

| Field | Meaning |
| --- | --- |
| schema | `material-machine/replay` |
| version | 1 |
| initial | A complete valid world document |
| events | Ordered input events, at most 100,000 |
| endTick | Absolute finishing tick, no earlier than the initial tick |
| finalHash | Optional expected checkpoint hash; recorder exports include it |

Each event has an integer `tick` and an operation. A paint event supplies an
existing material ID and optional scalar properties; an erase event clears the
cell. Provided properties must be a plain JSON object, and each declared value
must satisfy its scalar range. Dates, boxed values, null and other object types
are refused before a recorded edit changes the world. Coordinates must identify
an in-bounds cell.

```json
{ "tick": 3, "op": "erase", "x": 1, "y": 0 }
```

```json
{
  "tick": 12,
  "op": "paint",
  "x": 1,
  "y": 0,
  "material": 16,
  "props": { "orientation": 1, "temperature": 20 }
}
```

Events at tick T are applied when `world.tickCount === T`, before the next
simulation tick. Multiple events at the same tick execute in array order.
Events may not move backward in time or extend beyond `endTick`.

Painting uses the same full-cell edit operation as the laboratory: unspecified
fields take material defaults, rather than preserving the replaced cell's
unmentioned state. Erasing resets the cell to empty with default scalar state.
Intentional editor changes enter the accounting ledger.

Replay execution permits at most 100,000 elapsed ticks and at most 100,000,000
cell-ticks, calculated as `width * height * (endTick - initial.tick)`. Both limits
apply even to mostly empty worlds. Export uses the same work-admission limits
as import and refuses a recording beyond them with snapshot/checkpoint guidance.
For a long interactive session, use a snapshot or begin a fresh recording from a
checkpoint to stay within replay limits. Each exported document owns a deep copy
of its initial world and events; continued recording or caller edits cannot
silently change an earlier export or the recorder's future exports.

If `finalHash` is present, a mismatch refuses the replay result. Without an
expected hash, the runner still computes a hash but has no expected result to
compare it with. `runReplay` returns `{world, hash, verified}`; `verified` is true
only when an expected final hash was supplied and matched. Successful execution
without an expected hash returns `verified: false`.

### Replaying the small channel example

Using the complete snapshot above as `initial`, this replay erases the middle
wire after three ticks and finishes at tick six:

```js
const document = {
  schema: 'material-machine/replay',
  version: 1,
  initial: channelSnapshot,
  events: [{ tick: 3, op: 'erase', x: 1, y: 0 }],
  endTick: 6,
  finalHash: '86932dab4cb5b88b',
};
```

The resulting signal array is `[255, 0, 0]`. The example was checked against the
GENESIS-001 implementation; the expected hash binds the entire final world,
including dimensions, seed, tick, all scalar fields and the empty programme bank.

Run a saved replay headlessly with:

```sh
node tools/run.mjs --replay material-machine-replay.json
```

## Diagnostic state and determinism

Snapshots preserve the state needed to continue the selected material model.
The loader rebuilds accounting indexes, wakes chunks and allocates fresh solver
scratch. Timing metrics and historical active-matter counters restart. Sleeping
and chunk layout are implementation options with tested semantic equivalence;
they are not part of portable machine truth.

The checkpoint hash is canonical FNV-1a64, encoded as 16 hexadecimal characters.
It detects accidental replay divergence; it is not a cryptographic signature or
authentication of the producer. Reproducible evidence should retain the exact
source commit, runtime/toolchain, seed, initial world, input stream and checkpoint
hashes together. The format is explicit and endian-independent, but a future
change to the material model must use an appropriate semantics version rather
than silently interpreting old evidence under new rules.
