# GENESIS-001 baseline and decisions

Inspected 2026-12-01: `techrote/MATERIAL-MACHINE` was an empty public repository.
Git clone reported no commits; the GitHub contents API reported an empty
repository; repository metadata reported size zero. There was no hidden source,
dependency manifest, CI, renderer, test suite or architecture to preserve.

The baseline commit contains only the original README. All implementation lives
on `genesis/genesis-001`.

## Stack decision

Use standard JavaScript ES modules with integer typed arrays, a Node headless
runner and a browser Canvas laboratory. The executable and experiment runner use
the same modules. There are no runtime packages, network services or build-time
package downloads. This is a reference engine, not a claim that JavaScript is the
fastest possible cellular backend.

The decision prioritises immediate experimental use, inspectability and identical
headless/interactive semantics. Fixed-width integer fields, explicit bounded
rules and staged state transitions preserve a credible later path to WebAssembly,
SIMD or GPU kernels. Those backends must compare against this reference.

Node's built-in test runner avoids a test framework dependency:
<https://nodejs.org/docs/latest-v24.x/api/test.html>.
Integer storage and operations follow ECMAScript typed-array and integer
semantics: <https://tc39.es/ecma262/2026/>.

## Initial platform

Cloud Linux x86-64; Node 24.22.3; npm 11.19.1; Python 3.12.14. A Chromium launcher
path was present, but its executable was later found missing. Actual interactive
qualification uses the explicitly installed CI browser.
No owner Windows machine or physical device is available. Exact qualification
records supersede this opening environment inventory.

## Lane ownership

The principal integrates registry, serialization, headless experiment runner,
browser interface, packaging, benchmarks, documentation and qualification.
Three specialists own kernel/physics, computational matter and active matter.
There are no scene-specific runtime controllers outside the material rules.
