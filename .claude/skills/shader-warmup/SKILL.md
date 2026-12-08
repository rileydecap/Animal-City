---
name: shader-warmup
description: Stop first-sight freezes in Three.js WebGPU/WebGL - precompile every material behind the loading screen or a fade with compileAsync, serialise compiles, keep light counts fixed, and warm up hidden areas.
---
# Shader warm-up (no hitches on first sight)

Each new material + lights + fog + MRT combination compiles a pipeline the first time it's drawn. On an iPhone that can freeze for 0.5–5 s — exactly when the player enters a new area.

## Rules
1. **Warm at load**: after building everything, make every hidden area/object visible for ~3 frames (or render it once off-screen), then `await renderer.compileAsync(scene, camera)`, then hide again. Do it behind the loading screen.
2. **Serialise compiles**: overlapping `compileAsync` calls corrupt each other.
   ```ts
   let compiling: Promise<void> | null = null;
   const compile = () => (compiling ??= (async () => { try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn(e); } finally { compiling = null; } })());
   ```
3. **Never change the light count at runtime** (adds/removes, `castShadow` flips). Pre-create, toggle intensity.
4. **After any purchase/unlock that adds materials** (new gear, new room), call `compile()` right away while the shop UI is still open.
5. **Mode switches** (surface → underground): do them behind a short fade, then compile, then fade in.
6. Share materials: fewer unique materials = fewer compiles.

7. **Warm every state, not only every object**: if a mode switch toggles world visibility, sun `castShadow`, post settings or the env map, warm with that state active too (e.g. surface on + market visible), or the switch recompiles everything (measured: 155 programs, 20 s in SwiftShader).
8. Create materials in constructors, never lazily on first use.

## Finding hitches
In a play test log frame times: wrap `renderer.render` / pipeline render with `performance.now()` and print any frame > 100 ms with the game state. In headless SwiftShader everything is slow, so compare relative spikes, and confirm on a real phone when possible.
