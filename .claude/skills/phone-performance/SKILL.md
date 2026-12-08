---
name: phone-performance
description: Check an Animal City change for iPhone performance and memory risks (draw calls, per-frame work, meshing, saves) and the usual fixes.
---
# Phone performance check

Riley plays on an iPhone in portrait. SwiftShader in the cloud can't measure real fps, so check the causes instead.

- **Draw calls**: read `__ac.renderer.info.render.drawCalls` and `.triangles` in a `play-test` step. Merge static geometry (`merge()` in `src/world/geo.ts`), use `InstancedMesh` for repeats (leaves, clods), share materials.
- **Per-frame allocation**: avoid `new Vector3()` and array copies inside `update` loops for large sets; reuse scratch vectors. Small counts are fine.
- **Dynamic meshing** (mole soil): keep dirty chunks in a `Set`, remesh at most ~20 Hz, and only mark dirty when a sample really changes. Time it by wrapping `soil.flush` with `performance.now()` in a test step.
- **Lights**: adding/removing PointLights changes the light count and recompiles every material (a hitch). Prefer toggling intensity on lights that always exist. Turn off `castShadow` on the sun when it can't be seen.
- **Post effects**: tune per scene (`Pipeline.setUnderground`): small AO radius, no SSR or motion blur in tight spaces.
- **Saves** (IndexedDB, 3 rolling autosaves per journey): keep them small; measure `JSON.stringify(journey).length`. Run-length encode voxel data; cache encodings per chunk.
- **Quality presets** are in `src/core/quality.ts`; 'auto' steps down when fps < 40. New heavy features should respect `preset` (shells, shadows, counts).
