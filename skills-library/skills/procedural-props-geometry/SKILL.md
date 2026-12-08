---
name: procedural-props-geometry
description: Build a believable world from code - world-space UVs, irregular organic shapes, seeded variation, merging static geometry, instancing repeats, collision boxes alongside visuals, and the kitbash patterns for buildings, docks, stalls and clutter.
---
# Procedural props and level geometry

## Helpers to write first (`world/geo.ts`)
- `worldUV(g, scale)`: planar UVs per face normal in **metres** → constant texel density on every prop.
- `box(w,h,d)`, `placed(g, pos, rot, scale)` (clone + matrix).
- `merge(list)`: strip to position/normal/uv, `toNonIndexed`, `mergeGeometries` → one draw call per material.
- `piling(r, h, seed)`: cylinder with sin bumps around and a slight lean; uv u in whole repeats so seams tile.
- `mulberry32(seed)` everywhere randomness is used; the world must be identical each load.

## Nothing is straight
Real things sag, lean and wear: rotate planks ±1°, offset roof tiles, lean pilings 2%, vary window heights a few cm, bend gutters. Noise displacement on big flat walls (a few mm) catches the light. Bevel edges (a chamfer catches a highlight) — a box with 1-cm bevels reads as real, a sharp box reads as CG.

## Building kit
Facade = wall slab (brick/clapboard/stucco material) + window grid (recessed frames, sills that stick out 4 cm, glass with night emissive) + door + cornice + roof (tiles or slate as instanced or baked) + gutters/drainpipes + clutter (signs, awnings, plants, AC units). Generate a street by varying width (5–9 m), storeys (2–5), colour palette (from a curated real-world list), and ground floor use (shop/house).

## Instancing
Anything repeated > ~20 times (leaves, tiles, spines, crates, clods, fish, bollards): `InstancedMesh` with per-instance matrix, hash `instanceIndex` in TSL for tint variety. Set `count` to what's used.

## Collision alongside visuals
Build a simple solids list (AABBs with an optional sloped top function) while placing props. Gameplay (landing, camera collision, walking) uses the solids; never raycast the render meshes on phones.

## Landmarks and readability
Each area needs one tall landmark visible from anywhere (clock tower, lighthouse, crane) so players orient. Light it at night. Use colour to separate zones (warm market, cool docks).

## Performance
Merge static geometry per material per area; one area = tens of draw calls, not thousands. Check `renderer.info.render.drawCalls` in a play test. Hide whole area roots when far or underground.

## Disposal
Every builder returns `{ root, dispose() }` that disposes its geometries and materials, so modes can be unloaded cleanly.
