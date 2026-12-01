# Architecture and extension contract

## The primitive

A machine is a spatial arrangement of material cells. It has no hidden engine
object computing its answer or commanding actuators. Experiment setup places
cells; measurement and success functions observe them. User edits are recorded
inputs. `src/engine.js` composes the same World, computation and active-matter
systems for Node and the browser. The renderer only reads state.

```mermaid
flowchart TD
  E["Experiment or saved state"] --> W["Authoritative World"]
  I["Recorded inputs"] --> W
  W --> P["Kernel physics"]
  P --> C["Local computation"]
  C --> A["Resource and growth rules"]
  A --> W
  W --> H["Headless measurements"]
  W --> R["Read-only Canvas renderer"]
```

## Decisions

The repository had no foundation. ES modules, integer typed arrays, Node's built-in
test runner and Canvas provide one portable executable path without runtime
packages. This prioritises inspection and reproducibility; it does not settle the
fastest eventual backend. Dense SoA stores ten universal bytes per cell. Chunks
select work; storage is not sparse. The layout comparison did not find SoA fastest
for every access pattern; footprint and field separation justify it.

Specialized material families share transformation, waking, accounting and motion
primitives. The bounded interpreter supports editable rules without placing every
high-frequency physical operation inside a generic VM.

## Truth and diagnostics

Dimensions, seed, completed tick, programme bank and seven cell arrays determine
truth. Temperature is int16, state/resource uint16, and material/signal/orientation/
programme uint8. Velocity, momentum and elastic bonds are absent.

Chunk flags, scratch, ledgers, elapsed times and presentation are separate. They
do not enter persistent snapshots or hashes. Validated loading rebuilds inventory
and wakes chunks. Runtime snapshots preserve future evolution; historical counters
restart unless separately retained by an in-memory UI checkpoint.

## Causality

Thermal sources/diffusion precede reactions and movement. Computational rules
read previous signals synchronously after movement. Active rules acquire finite
resources, transport them symmetrically and claim growth/repair. Actuator motion
commits last with the same one-move-per-tick epoch as gravity. Controlled heaters
observe the preceding completed signal. These delays are declared semantics.

A wire network never resolves in zero time. Cutting a source leaves downstream
pulses to drain; reconstruction needs propagation time. Movement must win both
endpoint claims, so accepted swaps are disjoint. This conservative rule is not
a maximal matching. Seeded arbitration does not remove grid anisotropy.

## Add a material

1. Append a stable ID/row; never renumber IDs. Define motion, density, conductivity,
   defaults and whether periodic behavior requires an awake chunk.
2. Reuse primitives. Add a computational dispatch rule, active transition or small
   specialized physical rule when existing traits are insufficient.
3. Define state/mode fields. Preserve resources/heat except named model sources
   and sinks. Stage neighbor-dependent effects from a stable phase state.
4. Queue physical transport through the kernel, mark changes and declare intended
   balances. Test a phenomenon and counterfactual, edges, contention,
   sleeping/reference parity and snapshot continuation.
5. Document semantics. Increment the semantics version if old worlds would evolve
   differently; modify saved-state structure only through a format version.

## Add an experiment

Create a stable id, name, description, dimensions, seed, tick budget, setup,
measurement and success functions. Setup authors initial matter and cannot install
an unattended scene-specific controller. Register in `src/experiments/index.js`
so generic persistence, sleeping/reference and browser gates include it.

Annotations are presentation; action descriptors are explicit paint/erase inputs.
Add a counterfactual disabling the claimed causal path. Physical success must be
measured from actual matter, not a scenario-owned output counter.

## Determinism and future backends

Authoritative arithmetic is bounded integer arithmetic. Choices derive from
seed/tick/index/salt rather than a mutable random stream. Integer hashes have
explicit encoding; programme keys are canonicalized. The random mixer's tick
component repeats modulo 2^32; the complete tick remains hashed. Checksums are
not authenticity signatures or collision-free identities.

A parallel backend can generate proposals from chunk halos, deterministically
merge endpoint winners and preserve phase barriers. It must match reference
checkpoints before replacing this scalar implementation. Genesis claims no
multicore, WASM or GPU acceleration. Wall-clock pacing changes requested tick
counts, never individual tick results.
