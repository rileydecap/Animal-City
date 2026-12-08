---
name: fur-and-feathers
description: Real-time fur and feather rendering for animals in Three.js TSL - instanced shell layers with alpha-tested strand or feather patterns, feather cards on a wing rig, sheen, wind and wetness clumping, with per-preset shell counts.
---
# Fur and feathers

## Shell fur (body coat)
Draw the body surface N times, each pushed out along the normal a little more, alpha-tested by a strand pattern. One `InstancedMesh` of the body geometry with `count = N` (preset: 4 low → 22 ultra).
```ts
const L = float(instanceIndex).add(1).div(N);            // 0..1 layer height
shell.positionNode = positionLocal
  .add(normalLocal.mul(L.mul(thickness).mul(mix(1, 0.5, uWetness))))   // wet fur clumps flat
  .add(vec3(0, -0.003, -0.004).mul(L.mul(L)))                           // gravity/comb direction
  .add(uWind.mul(mx_noise_float(positionLocal.mul(9).add(time)).mul(0.002).mul(L.mul(L))));
// strands: hashed cells on the surface (use loft coords sp or uv), each strand thinner at the top
const cell = floor(sp.mul(vec2(400, 900)));
const strand = h11(cell.x.add(cell.y.mul(57)));
shell.opacityNode / alphaTest: keep if strand > L (taller strands survive higher layers)
shell.colorNode = baseColor.mul(L.mul(0.5).add(0.5))     // self-shadowing: dark roots, lit tips
```
- `alphaTest: 0.5`, `side: DoubleSide`, no transparency sorting needed.
- Base skin mesh underneath uses the same colour × 0.55 (roots).
- Thickness fades to 0 at the extremities (nose, feet) via `smoothstep` on loft s.
- Sheen on the base (`MeshPhysical sheen 0.6–1`) gives the soft rim.
- Velvet short fur (moles, seals): skip shells; sheen + fine streak noise is enough.

## Contour feathers (bird body)
Same shell approach, but the pattern is overlapping feather shapes in staggered rows: row = `floor(s * rows)`, column offset by half each row, shape = ellipse distance in cell space, tips pointing toward the tail, barbs = fine hashed strands that only fray the edge. Colour per feather from the plumage zones with slight per-feather hue jitter.

## Flight feathers (wings and tail)
Individual feather cards in one `InstancedMesh`:
- A feather atlas (canvas-baked at load: rachis line, vane with barbs, notch, edge colour) in columns per kind (primary, secondary, covert).
- Feather table: wing side, segment (humerus/forearm/hand), t along segment, fan angle, length, width, layer order, folded placement.
- Each frame compute each card's matrix from the wing rig pose (spread ↔ fold blend, flap angle). Fold positions cached once.
- Leading edge: a thin lofted tube so the wing silhouette has thickness.

## Wetness
`uWetness` darkens (×0.55), lowers roughness, and clumps shells (thickness ×0.5). Birds shake it off: after leaving water, ease a per-character wet value down over ~20 s.

## Cost control
Shell count × screen coverage is the cost. Crew/background animals: 2 shells, no shadows. Close-up hero on ultra: 22. Check draw calls: one instanced draw per coat, not per shell.

## Quality bar
Close-up screenshot at 0.5 m in side light: you should see layered depth and a soft rim. If it looks like a fuzzy sphere, the strand pattern is too uniform (add length variation and clumping noise); if it looks like stacked slices, add layers or jitter the per-layer offset.
