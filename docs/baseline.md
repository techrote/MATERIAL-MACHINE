# GENESIS-001 baseline and decisions

Inspected 2026-12-01: techrote/MATERIAL-MACHINE was an empty public repository.
Git clone reported no commits; GitHub contents reported an empty repository;
repository metadata reported size zero. No source, dependencies, tests, CI,
renderer or architecture existed. The main baseline contains only a README.
Implementation is on genesis/genesis-001.

## Stack

Standard JavaScript ES modules with integer typed arrays; a Node headless runner
and Canvas browser laboratory share the same engine. No runtime dependencies.
This prioritises immediate experimentation, inspection and cross-runtime parity;
it does not claim JavaScript is the fastest possible cellular backend.

Fixed-width integer fields, bounded rules and staged transitions allow a later
WebAssembly/SIMD/GPU backend to compare against this understandable reference.

References: [ECMAScript 2026](https://tc39.es/ecma262/2026/) and
[Node test runner](https://nodejs.org/docs/latest-v24.x/api/test.html).

## Opening environment

Cloud Linux x86-64; Node 24.22.3; npm 11.19.1; Chromium available.
No owner Windows machine or physical device was available.

## Execution interruption

The local environment became unavailable during integration. The completed
kernel, computational and active lane sources were recovered through GitHub
blobs. Local results preceding recovery are development evidence only.
Qualification after recovery must identify the recovered source commit exactly.
No interrupted command or reconstructed file inherits a previous pass.

## Ownership

Principal: registry, integration, formats, UI, CLI, packaging and qualification.
Exactly three specialists: matter kernel, computational matter, active matter.
Scene setup constructs matter; it cannot supply a hidden runtime controller.
