---
name: sky-and-atmosphere
description: Physically based sky (Preetham SkyMesh with clouds), night dome with stars and moon, horizon haze, height fog with sun in-scattering, and an environment map re-baked from the sky for image-based lighting.
---
# Sky, fog and image-based lighting

A real-looking outdoor scene is 70% sky and atmosphere: the sky lights everything (IBL), and fog ties far geometry into the horizon.

## Layers (all `frustumCulled = false`, scaled to ~4000 m)
1. **Day sky**: `SkyMesh` from `three/addons/objects/SkyMesh.js`. Drive `sunPosition`, `turbidity`, `rayleigh`, `mieCoefficient`, `mieDirectionalG ≈ 0.8`, `cloudCoverage`, `cloudDensity`, `showSunDisc`.
   - Golden hour: `low = 1 - smoothstep(sunDir.y, 0.02, 0.2)`; `turbidity = 2.5 + low*5 + fog*8 + overcast*6`; `rayleigh = 1.2 + low*1.3`.
2. **Night dome** (`MeshBasicNodeMaterial`, BackSide, additive, `renderOrder -9`, radius 0.98×): deep blue gradient + hashed star grid (`floor(dir*380)` cells, keep top 1.5% by hash, twinkle with `sin(time*rate)`) + moon disc (`smoothstep(0.99955, 0.99975, dot(dir, moonDir))`) + glow; all multiplied by `1 - uDaylight` and dimmed by clouds.
3. **Horizon haze dome** (normal blending, `renderOrder -8`, radius 0.96×): colour = fog colour plus a sun glow lobe; opacity = band near the horizon that widens with fog. This hides the seam between distant geometry and sky.

## Fog (scene.fogNode)
```ts
scene.fogNode = Fn(() => {
  const toFrag = positionWorld.sub(cameraPosition); const dist = length(toFrag); const dir = toFrag.div(dist);
  const density = mix(0.0008, 0.03, uFog);
  const distF = float(1).sub(exp(dist.mul(density).negate()));
  const heightF = exp(max(positionWorld.y, 0).mul(-0.12)).mul(float(1).sub(exp(dist.mul(0.02).negate()))).mul(uFog).mul(0.65);
  const sun = pow(max(dot(dir, uSunDir), 0), 8).mul(uDaylight).mul(0.9);   // in-scatter when looking at the sun
  return fog(uFogColor.add(uSunColor.mul(sun).mul(mix(0.35, 0.8, uFog))), clamp(distF.add(heightF), 0, 0.985));
})();
```
Keep clear-day haze tiny (0.0008) — just enough for aerial perspective.

## Environment map (IBL) from the sky
```ts
const pmrem = new PMREMGenerator(renderer);
bake() {
  envScene.add(sky, night, haze);                         // render only the domes
  rt = pmrem.fromScene(envScene, 0, 1, SKY_R * 2, rt ? { renderTarget: rt } : {}); // REUSE the target
  scene.add(sky, night, haze);                            // put them back
  scene.environment = rt.texture;
  scene.environmentIntensity = lerp(0.12, 0.35, daylight); // night still reads silhouettes
}
```
- Re-bake only when the sky changed enough: a `skyVersion` counter bumped when hour moves > 0.08 h around dawn/dusk (0.3 h otherwise) or fog/rain change > 0.05, plus a 0.5 s cooldown.
- A fresh render target every bake leaks GPU memory on phones.
- Unlit materials that need reflections (water) read the baked texture with `pmremTexture(tex, dir, roughness)`; update their texture node when `scene.environment` changes.

## Sun / moon light
One `DirectionalLight`; position = focus + dir × 120 (shadows follow the player). Day: sun colour/intensity from the environment state. Night (daylight < 0.15): switch to the moon direction, colour (0.45, 0.58, 0.95), intensity ~0.1. See `lighting-shadows-exposure` for cascades.

## Underground / interiors
Hide the domes (`visible = false`), set sun intensity 0 and `castShadow = false`, drop `environmentIntensity` to ~0.05 and fog to 0. Restore and re-bake when you come back up.

## Quality checks
Screenshot at hours 5.8, 6.5, 9, 12, 18.5, 20, 23 in clear, fog and rain. Look for: banding in the gradient (add grain), a visible dome edge at the horizon (haze too thin), stars visible by day (multiply by night), black shadows at night (env intensity too low).
