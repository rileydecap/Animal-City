---
name: sdf-voxel-terrain
description: Diggable, destructible terrain as a chunked signed-distance field meshed with surface nets - carving spheres, dirty-chunk remeshing at a capped rate, depth-shaded strata in TSL, floor probing for props, and run-length encoded saves.
---
# SDF voxel terrain (digging, caves, destructible ground)

## Data
- Chunks of N³ cells (N = 16), cell size e.g. 0.08 m → 1.28 m chunks. Each chunk stores (N+2)³ float samples (one-cell apron so normals and seams match neighbours).
- Value > 0 solid, < 0 open. Clamp positive values (`POS_CAP`) so untouched soil compresses well.
- `Map<string, Chunk>` keyed `"cx,cy,cz"`; chunks are created lazily when carved near.

## Carving
```ts
carve(center: Vector3, r: number) {
  for each sample within r+1 cells: f = min(f, |p - center| - r + noise(p)*0.02)   // organic walls
  if any sample changed meaningfully: dirty.add(chunk) (and neighbours whose apron changed)
}
```
Also expose `fill` (max) for collapses, and `sample(p)` (trilinear) for collision, camera and floor probes.

## Meshing: surface nets
For each cell with a sign change among its 8 corners: put one vertex at the average of the edge crossings; for each edge with a sign change, emit a quad joining the 4 cells around it. Normals from the field gradient (central differences). Smooth, seam-free, ~2–5× fewer triangles than marching cubes.

## Rate limiting (phones)
Remesh dirty chunks at most ~20 Hz (`flush()` checks `lastFlush`), cap chunks per flush, and only mark dirty when a sample really changes. Time `flush` with `performance.now()` in play tests.

## Material
`MeshStandardNodeMaterial` (DoubleSide) shaded by world depth: topsoil → loam → clay → gravel with noise-warped boundaries, pebble speckles, crumbs; roughness ~0.9; low `envMapIntensity` underground. Roots/stones/treasures as instanced props placed by seeded noise.

## Using the field for gameplay
- Movement collision: probe the field around the character capsule.
- Camera: clamp the camera along the ray by sampling the field.
- Furniture in dug rooms: `floorAt(x, z)` probes downward for the first solid sample; place props each load (don't save props).
- Hardness by depth → dig speed; upgrades multiply it.

## Saves
Encode each chunk's samples as run-length encoded quantised bytes, cache the encoding per chunk and clear it on change (`enc = null`). Save only chunks that were modified. Measure `JSON.stringify(save).length` in tests; keep it < 1 MB.
