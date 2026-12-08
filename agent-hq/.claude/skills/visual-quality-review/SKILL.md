---
name: visual-quality-review
description: Art-direct a 3D game toward near-photoreal - a shot list across times of day and weather, a checklist for materials, lighting, scale, silhouettes and composition, comparisons with real-world reference, and ranked fixes for anything that looks simple or "game-y".
---
# Visual quality review (art direction)

## Shot list (fixed cameras, frozen time)
For each area and hero character: wide establishing, mid gameplay view, close-up (≤ 1 m), at dawn, noon, dusk, night; clear, fog, rain. Portrait 390x844 and the high preset (plus one low-preset shot to check the floor).

## Checklist
- **Light**: does the scene have a clear key light, believable sky ambient, soft contact shadows? Night readable?
- **Materials**: at least 2–3 noise scales, varied roughness, wear where hands/feet/water touch, wet response. Any flat-colour surface is a fail.
- **Scale**: doors, steps, windows, props at real sizes next to the character.
- **Edges and silhouettes**: bevels catch highlights; no perfectly straight long edges; organic shapes have asymmetry.
- **Density and storytelling**: clutter that tells who lives there (crates, nets, signs, laundry). Empty = fake.
- **Atmosphere**: aerial perspective, haze into the horizon, no visible sky dome seam.
- **Colour**: palette coherent per district; no oversaturated or neon values; albedo not too bright.
- **Characters**: proportions match reference, eyes alive (catchlight), fur/feathers read at gameplay distance.
- **UI over the art**: HUD doesn't cover the hero; text legible over bright sky.
- **Artifacts**: shimmering, z-fighting, shadow acne, ghosting, banding, popping LOD.

## Comparisons
Describe a real photo of the same kind of place/animal (lighting, colours, wear) and compare line by line. "Looks simple" is not feedback; "the pier planks are one colour with no gaps or nails; real ones have dark gaps, grey weathering and rust stains" is.

## Output
Top 10 fixes ranked by visual impact per effort, each with file (if known), what's wrong, what real life looks like, and the technique to fix (link the skill: `tsl-procedural-materials`, `lighting-shadows-exposure`...). Plus 3 shots that already look great (protect them).
