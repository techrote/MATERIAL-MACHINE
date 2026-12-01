# Qualification and evidence

## Reproduce from source

Node 22 or newer is the supported headless runtime. No package installation is
needed for the engine, tests, server, build or benchmarks.

```sh
node tools/check.mjs
node --test
node tools/run.mjs --all --output experiments.json
node tools/bench.mjs --output benchmarks.json
node tools/compare-kernel.mjs --out comparisons.json
node tools/build.mjs
```

Run `node tools/qualify.mjs` in a clean checkout for the recorded headless campaign.
Output goes to ignored `.qualification/`. `--smoke` shortens benchmark runs;
`--allow-dirty` marks development evidence. Every report retains source and
runtime metadata. The driver verifies that source did not change during the run.

## Browser qualification

Playwright is a test-only dependency, pinned in CI. It is not included in the
application or needed by the owner. With that driver and Chromium installed,
`node tools/browser-smoke.mjs` exercises the actual generated standalone file.
An existing browser may be selected with `MM_CHROMIUM_PATH`; an installed driver
module may be selected with `MM_PLAYWRIGHT_MODULE`.

The test verifies package/source hashes, copies the HTML to a fresh directory
with spaces, disables networking, opens a file URL, and compares every experiment
against Node. It checks step/reset, damage/repair, checkpoint restore, export/import,
malformed-file refusal and narrow layout. Screenshots and its machine-readable
report are written to `.browser-results/`. Missing browser infrastructure is not
an interactive pass.

## Source identity

The CI reference matrix covers Linux/Windows and Node 22/24. The browser job builds
the executable, compares it against headless results and runs a benchmark smoke.
An aggregation gate compares every checkpoint, measurement and accounting ledger
across all four OS/runtime reports; it rejects missing, duplicate or mismatched
source results. Pull-request jobs explicitly check out the PR head. Artifact names and manifests
identify that source. A previous revision's green run does not qualify a newer
revision.

The package manifest contains the HTML SHA-256, source commit/tree and hashes for
all included modules, the original HTML, stylesheet and builder. Clean delivery
requires `sourceDirty:false`. The bundle uses standard import maps and embedded
modules; there is no separate physics implementation or minification.

## Evidence boundaries

Benchmarks specify finite populations, dimensions, seed, ticks, warm-up,
repetitions, CPU/OS/runtime and exact source. Nominal cell-ticks, actual physics
workset visits and local-rule executions are different quantities. Headless timing
excludes rendering; the UI measures drawing separately.

Cloud Chromium and Windows-runner evidence does not establish owner Firefox/GPU
performance or subjective usability. Owner acceptance remains separate. Negative
results and unsupported physical behaviors are retained in known-limitations.md.

## Infrastructure incidents

The host became unavailable during early integration. Specialists recovered source
blobs and verified byte equality once it returned. Shared-disk exhaustion later
interrupted two writes; both were detected, restored and retested before publication.
The repository moved to available temporary storage. A later restart cleared that
storage, so the complete pushed checkpoint was cloned again. No interrupted command
is reported as a pass, and final qualification uses a fresh exact-source checkout.
