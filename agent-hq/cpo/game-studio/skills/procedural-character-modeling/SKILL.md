---
name: procedural-character-modeling
description: Model realistic animals and people entirely in code with Three.js - lofted bodies along spine curves, lathes, capsules, per-part materials, eyes that look alive, real proportions, and a clean class API (root, pose, update, dispose) ready for animation.
---
# Characters modelled in code

No Blender, no downloads: a believable creature from primitives, lofts and shaders. The trick is **real proportions + good materials + small life details** (eyes, breathing, whiskers).

## Start from reference numbers
Write the real dimensions at the top of the file before any code: length, height at shoulder, head size relative to body, limb lengths, colours (as sRGB hex from real photos, in a `PAL` object). Scale up small animals (×1.5–3) only if they don't read on a phone, and say so in a comment.

## Class contract
```ts
export class Creature {
  readonly root = new Group();          // origin at the feet, facing +z, y up
  readonly pose = { walk: 0, act: 0, headYaw: 0, headPitch: 0, breathe: 0 }; // animation inputs
  constructor(opts: { variant?: number; preset?: Preset } = {}) { /* build */ }
  update(dt: number) { /* reads pose, animates groups/uniforms */ }
  setGear(items: string[]) { /* accessories on attach points */ }
  dispose() { this.root.traverse(o => { (o as any).geometry?.dispose(); }); this.materials.forEach(m => m.dispose()); }
}
```
Keep animation inputs as plain numbers the controller sets; the model never reads input or game state.

## Shape techniques
- **Loft along a spine** (best for bodies, necks, tails, snakes, fish): `CatmullRomCurve3` through 6–10 points, a profile function `s → {w, h, dy}` (ellipse half-width/height per ring), rings×segments grid. Use a fixed side axis when the spine stays in one plane (no Frenet twist). Store an attribute `sp = (s along, angle around)` — shaders use it for colour zones (back vs belly, neck stripe) and for shell fur.
- **Lathe** for rotationally symmetric parts (mole torso, bottles, heads seen front-on): `LatheGeometry(profilePoints, 32)`, rotate so lathe y → body axis, scale x/y for a non-round section.
- **Capsules/spheres scaled** for limbs and paws; **cones** for claws, beaks, teeth, spines; **tubes** along curves for tails, whiskers, ropes.
- **Groups as joints**: each limb = pivot Group at the joint, mesh offset inside. Animation rotates the pivots.
- **Shader skinning for soft parts**: e.g. head turn = rotate vertices near the neck top around a pivot weighted by `smoothstep` on `sp.x`, in `positionNode`. Cheap and no skeleton needed.

## Materials per part
Fur/feathers (see `fur-and-feathers`), skin (`MeshPhysical` with sheen, slight pink/grey noise), claws/beak (roughness 0.35, gradient to the tip), nose pads (wet: roughness 0.2), clothing (`tsl-procedural-materials` fabric recipes). Colour zones come from loft coordinates, not separate meshes.

## Eyes make it alive
- Dark glossy sphere (roughness 0.05–0.1) with a slightly smaller iris sphere behind a clear cornea for big eyes; tiny beads for small animals.
- A specular catchlight comes from the sky IBL — make sure env intensity reaches the eye.
- Eyelids/blinks: scale a skin-coloured half-sphere every 3–7 s (random).
- Look-at: head yaw/pitch toward points of interest with a random `nextLook` timer.

## People (humans)
Simple but grounded: proportions (head ≈ 1/7.5 of height), clothes in real fabric materials (corduroy, knit, leather), hands as mitts with a thumb, hair as a noise-shaded cap with a few clumps. Avoid the uncanny: keep faces partly turned away, at a distance, or in shadow; animals are the stars.

## Variants and crew
One model, many looks: uniforms for body tint and age (`uBody`, `uYoung`, `shade`), accessories (bandana, band, harness). Distant copies use fewer shells and no shadows.

## Quality bar
Turntable screenshots at 1 m: side, front, three-quarter, back, close on the head. Compare against a real photo of the animal side by side (describe both). Fix silhouette first, then colour zones, then materials, then micro detail.
