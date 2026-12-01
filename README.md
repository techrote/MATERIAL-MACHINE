# MATERIAL / MACHINE

**A deterministic laboratory for machines made from programmable matter.**

Cells carry information, retain state, sense neighboring matter and drive physical
transport. The same world contains gravity-driven materials, heat, artificial
chemistry and resource-consuming organisms. Cut an actual material pathway and
the machine's behavior changes.

GENESIS-001 began from an empty repository. The implementation is experimental,
on `genesis/genesis-001` in [Draft PR #1](https://github.com/techrote/MATERIAL-MACHINE/pull/1).

## Run the laboratory

Download the `material-machine-evaluation-<commit>` artifact from a successful
[qualification run](https://github.com/techrote/MATERIAL-MACHINE/actions), extract
it and open `dist/MATERIAL-MACHINE.html` in a current desktop browser. This single
offline HTML needs no installation, server, account or network connection.

From source, use Node 22 or newer. There are no runtime dependencies:

```sh
git clone --branch genesis/genesis-001 https://github.com/techrote/MATERIAL-MACHINE.git
cd MATERIAL-MACHINE
npm start
```

Open the printed local address. `npm run build` creates the standalone HTML and
its SHA-256 package manifest in `dist/`.

## Experiments

| Experiment | What the matter does |
| --- | --- |
| Two-input material computer | Water and heat sensors feed AND and a latch; remembered coincidence drives a pump. |
| Autonomous five-stage pump | A water sensor controls five lifts through a severable material spine. |
| Thermal regulator | A seven-instruction cell retains hysteresis and switches a heater against a cooling load. |
| Granular pulse clock | Falling grains encode timing; compaction changes it; a material channel carries the pulses to a pump. |
| Artificial organism | Finite resources produce local uptake, transport, branching and differentiated tissue. |
| Living circuit repair | Aligned tissue spends resources to reconstruct a one-cell gap and restore communication. |

The catalogue also contains logic, attenuation, inhibition, starvation, gravity,
thermal and reactive controls. Choose **Open foundry** to construct your own cells.

Left drag paints; right drag cuts; Shift-click pins inspection. Space toggles run,
period steps once and R rotates the brush. Views expose signals, temperature,
resources, programme state and chunk activity. Runtime snapshots, blueprints and
input replays have deliberately distinct meanings.

## Reproduce and qualify

```sh
npm test
npm run check
npm run experiments
node tools/run.mjs --experiment material-computer --ticks 400 --seed 207
node tools/bench.mjs --output benchmark.json
node tools/compare-kernel.mjs --out comparison.json
npm run build
node tools/qualify.mjs
```

`qualify` requires a clean checkout and records exact source, toolchain, commands
and results. `--allow-dirty` marks development evidence. Add `--browser` when the
test-only browser is installed. CI covers Linux/Windows, Node 22/24 and actual
offline-artifact Chromium interaction with browser/Node hash comparisons.

## Model boundaries

The reference uses ten universal bytes per cell, staged integer solvers and bounded
local programmes. Signals are information amplitudes. Actuator power is an ideal
external service. Pressure, momentum, latent heat, elastic bodies, arbitrary
anatomical repair, reproduction and locomotion are absent.

Growth consumes resources; repair infers only aligned one-cell tissue gaps. A
structure can stop growing while resources remain stranded away from its tips.
These limits are experimental results, not hidden beneath claims of intelligence
or calibrated physics. Owner Windows/Firefox acceptance remains separate from
cloud qualification.

## Engineer's map

| Path | Responsibility |
| --- | --- |
| `src/core/` | World, scheduling, physics, accounting, hashes and registry |
| `src/materials/` | Computational rules, bounded interpreter and active matter |
| `src/experiments/` | Material arrangements, measurements and success predicates |
| `src/io/` | Versioned snapshots, blueprints and deterministic replay |
| `web/` | Read-only renderer and explicit laboratory controls |
| `tools/` | Headless execution, packaging, benchmarks and qualification |
| `tests/` | Scientific, adversarial and cross-system tests |

Read [architecture](docs/architecture.md), [kernel](docs/kernel.md),
[computational matter](docs/computational-matter.md), [active matter](docs/active-matter.md),
[mechanical computation](docs/mechanical-computation.md), [formats](docs/experiment-format.md),
[qualification](docs/qualification.md), [owner evaluation](docs/owner-evaluation.md)
and [known limitations](docs/known-limitations.md). The
[experimental findings](docs/experimental-findings.md) consolidate measured
behavior and negative controls; [mission.json](mission.json) records the
machine-readable scope, entrypoints and evidence paths.
