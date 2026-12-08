// Animal City — Phase 0 graphics showcase.
// Boots the renderer, bakes materials behind a loading screen, builds the
// harbour block and the pelican, and runs a photo-mode camera with time of
// day, weather and quality controls.
import { WebGPURenderer, PerspectiveCamera, Scene, AgXToneMapping, ACESFilmicToneMapping, Vector3, Timer, MathUtils } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { env, Weather } from './core/environment';
import { PRESETS, ORDER, autoPreset, loadQualitySetting, saveQualitySetting, PresetName, QualitySetting, Preset, applyDebugOverrides } from './core/quality';
import { SkySystem } from './render/sky';
import { Water } from './render/water';
import { installFog, Rain } from './render/weather';
import { Pipeline } from './render/pipeline';
import { prebake } from './render/materials';
import { uWetness, uRain, uFog, uDaylight, uSunDir, uSunColor, uFogColor } from './render/uniforms';
import { Harbor } from './world/harbor';
import { OldTown } from './world/oldtown';
import { Pelican } from './animals/pelican/model';
import { buildShowcaseUI } from './ui/showcase';
import { Game } from './game/game';

let compiling: Promise<void> | null = null;
const canvas = document.getElementById('view') as HTMLCanvasElement;
const loadFill = document.getElementById('load-fill') as HTMLElement;
const loadNote = document.getElementById('load-note') as HTMLElement;
const setLoad = (f: number, note?: string) => { loadFill.style.width = `${Math.round(f * 100)}%`; if (note) loadNote.textContent = note; };

const params = new URLSearchParams(location.search);

async function boot() {
  const renderer = new WebGPURenderer({ canvas, antialias: false, forceWebGL: params.has('webgl') });
  await renderer.init();
  const isWebGPU = !!(renderer.backend as any).isWebGPUBackend;
  renderer.toneMapping = params.get('tm') === 'agx' ? AgXToneMapping : ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = !params.has('noshadow');

  const qSetting: QualitySetting = (params.get('q') as QualitySetting) || loadQualitySetting();
  let preset: Preset = applyDebugOverrides(PRESETS[qSetting === 'auto' ? autoPreset(isWebGPU) : (qSetting as PresetName)]);

  const scene = new Scene();
  const camera = new PerspectiveCamera(50, innerWidth / innerHeight, 0.05, 6000);

  setLoad(0.05, 'Weathering the planks…');
  await prebake((f) => setLoad(0.05 + f * 0.6));

  setLoad(0.7, 'Building the harbor…');
  await tick();
  const sky = new SkySystem(renderer, scene, camera, preset);
  installFog(scene);
  const harbor = new Harbor(preset);
  scene.add(harbor.root);
  const oldTown = new OldTown(harbor, preset);
  scene.add(oldTown.root);
  const water = new Water(preset);
  scene.add(water.mesh);
  const rain = new Rain(preset.rainDrops);
  scene.add(rain.mesh);

  setLoad(0.82, 'Preening the pelican…');
  await tick();
  const pelican = new Pelican(preset);
  const game = !params.has('showcase');
  let simT = 0;
  const waterH = (x: number, z: number) => water.heightAt(x, z, simT);
  let G: Game | null = null;
  if (!game) {
    pelican.root.position.copy(harbor.perch).add(new Vector3(0, 0.07, 0));
    pelican.root.rotation.y = 1.05; // three-quarter toward the camera and the morning sun
    scene.add(pelican.root);
  }
  const birdPos = () => (G ? (G.mole ? G.mole.pos : G.flight.pos) : pelican.root.position);
  // underground (mole): the town, water and rain are hidden and the sun can't reach
  let underground = false;
  const setSurface = (v: boolean) => {
    underground = !v;
    harbor.root.visible = oldTown.root.visible = water.mesh.visible = v;
    rain.mesh.visible = v;
    // the sky domes would show through any gap in the dirt
    sky.sky.visible = sky.night.visible = sky.haze.visible = v;
    sky.light.castShadow = v;
    pipeline.setUnderground(!v);
    if (v) sky.bakeEnvironment();
  };

  // Photo-mode camera: orbit the pelican on its perch.
  const controls = new OrbitControls(camera, canvas);
  controls.enabled = !game;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 1.2;
  controls.maxDistance = 40;
  controls.maxPolarAngle = Math.PI * 0.53;
  const focus = pelican.root.position.clone().add(new Vector3(0, 0.3, 0));
  controls.target.copy(focus);

  const shots: Record<string, { pos: Vector3; target: Vector3 }> = {
    hero: { pos: focus.clone().add(new Vector3(1.55, -0.2, 2.6)), target: focus.clone() },
    harbor: { pos: focus.clone().add(new Vector3(9, 4.5, 12)), target: new Vector3(4, 2.5, -20) },
    pier: { pos: new Vector3(-3.2, 3.4, -8), target: new Vector3(14, 1.5, -2) },
    close: { pos: focus.clone().add(new Vector3(0.75, 0.12, -0.7)), target: focus.clone().add(new Vector3(0, 0.1, 0)) },
  };
  const rel = (x: number, y: number, z: number) => pelican.root.localToWorld(new Vector3(x, y, z));
  pelican.root.updateMatrixWorld(true);
  shots.side = { pos: rel(2.6, 0.4, 0.1), target: rel(0, 0.28, 0) };
  shots.front = { pos: rel(1.0, 0.5, 1.9), target: rel(0, 0.3, 0.05) };
  shots.back = { pos: rel(-0.9, 0.75, -1.1), target: rel(0, 0.25, 0) };
  const useShot = (name: string) => {
    const s = shots[name] ?? shots.hero;
    camera.position.copy(s.pos);
    controls.target.copy(s.target);
    controls.update();
  };
  const framing = game ? { x: 0, y: 0 } : { x: 0.17, y: -0.12 };
  const resize = () => {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.maxDpr));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait phones: widen the vertical FOV a little so the scene isn't cramped.
    camera.fov = w < h ? 44 : 38;
    // Rule-of-thirds framing: orbit stays centred on the pelican but the view is offset
    // so the bird sits low-left with the harbour behind it.
    camera.setViewOffset(w, h, w * framing.x, h * framing.y, w, h);
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  let pipeline = new Pipeline(renderer, scene, camera, preset);

  const applyPreset = (name: PresetName) => {
    // Geometry counts (shells, water grid, rain) are fixed at build; a reload applies them fully.
    preset = applyDebugOverrides(PRESETS[name]);
    sky.applyShadowPreset(preset);
    pipeline.setPreset(preset);
    resize();
  };

  // Initial look: early morning, clear (sunrise shot from the design doc).
  env.hour = Number(params.get('hour') ?? 6.55);
  env.weather = (params.get('weather') as Weather) || 'clear';
  env.settle();
  if (!game) { useShot(params.get('shot') || 'hero'); document.body.classList.add('showcase'); }
  // the game day runs (about 24 real minutes); photo mode keeps the clock still
  if (game && !params.has('hour')) env.timeScale = 1;

  const ui = buildShowcaseUI({
    getHour: () => env.hour,
    setHour: (h) => { env.hour = h; },
    getWeather: () => env.weather,
    setWeather: (w) => { env.weather = w; },
    getQuality: () => loadQualitySetting(),
    setQuality: (q) => {
      saveQualitySetting(q);
      applyPreset(q === 'auto' ? autoPreset(isWebGPU) : q);
    },
    backend: isWebGPU ? 'WebGPU' : 'WebGL 2',
  });
  if (game) {
    G = new Game({
      scene, camera, canvas, harbor, pelican, waterH,
      getQuality: () => loadQualitySetting(),
      setQuality: (q) => { saveQualitySetting(q); applyPreset(q === 'auto' ? autoPreset(isWebGPU) : q); },
      getHour: () => env.hour,
      makePelican: () => {
        // crew birds are seen from afar: a couple of plumage shells, no shadows
        const p = new Pelican({ ...preset, featherShells: Math.min(2, preset.featherShells) });
        p.root.traverse((o: any) => { if (o.isMesh) { o.castShadow = false; } });
        return p;
      },
      setHour: (h) => { if (params.has('hour')) return; env.hour = h; env.settle(); sky.bakeEnvironment(); },
      setSurface,
      // one compile at a time: overlapping compileAsync calls trip over each other's state
      compile: () => (compiling ??= (async () => { try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn(e); } finally { compiling = null; } })()),
    });
    if (params.has('debug')) document.body.classList.add('debug');
  }

  const clock = new Timer();
  let frames = 0, fpsT = 0, fps = 60, slowFrames = 0;
  let envBaked: any = null;

  const frame = () => {
    clock.update();
    const dt = Math.min(clock.getDelta(), 1 / 20);
    const t = clock.getElapsed();
    simT = t;
    env.update(dt);
    uWetness.value = env.wetness;
    uRain.value = env.rain;
    uFog.value = env.fog;
    uDaylight.value = env.daylight;
    uSunDir.value.copy(env.sunDir);
    uSunColor.value.copy(env.sunColor).multiplyScalar(Math.min(1.5, env.sunIntensity / 2.2));
    uFogColor.value.copy(env.fogColor);

    if (G) {
      G.update(dt, t);
    } else {
      controls.update();
      pelican.updateIdle(dt);
    }
    sky.update(dt, birdPos());
    if (underground) {
      // no sun or sky light through the dirt: only the mole's own lamp-glow and the faint ambient
      sky.light.intensity = 0;
      scene.environmentIntensity = 0.05;
      uFog.value = 0;
    }
    if (scene.environment !== envBaked) { envBaked = scene.environment; water.setEnvironment(envBaked); }
    water.update(camera.position, env.rain);
    rain.update(camera.position, env.rain);
    harbor.update(t, (x, z, tt) => water.heightAt(x, z, tt), 1 - env.daylight);
    oldTown.update(env.hour);

    // Exposure: open up at night and in heavy fog, like a camera would.
    const targetExp = underground && G?.mole ? G.mole.exposure : MathUtils.lerp(1.5, Number(params.get('exp') ?? 0.42), env.daylight) * (1 + env.fog * 0.1);
    renderer.toneMappingExposure += (targetExp - renderer.toneMappingExposure) * (1 - Math.exp(-dt * 2));
    pipeline.setBloom(MathUtils.lerp(0.55, 0.06, env.daylight), MathUtils.lerp(0.55, 3.2, env.daylight));
    // Shallow depth of field on the pelican when close (wildlife lens look).
    const d = game ? camera.position.distanceTo(birdPos()) : camera.position.distanceTo(controls.target);
    pipeline.focusDistance.value = d;
    pipeline.bokeh.value = preset.dof && !underground ? MathUtils.clamp(0.9 - d * 0.1, 0, 0.65) : 0;
    // The DoF composite blends in half-res fields by CoC even at bokeh 0, so push the in-focus range out when it's off.
    pipeline.focalLength.value = pipeline.bokeh.value > 0.05 ? 3.5 : 1e5;

    pipeline.render();

    // FPS meter + simple governor for 'auto': step down if the device can't keep up.
    frames++; fpsT += dt;
    if (fpsT > 1) {
      fps = frames / fpsT; frames = 0; fpsT = 0;
      ui.setFps(fps, preset.name);
      if (loadQualitySetting() === 'auto' && fps < 40) {
        if (++slowFrames >= 3) {
          const i = ORDER.indexOf(preset.name);
          if (i > 0) applyPreset(ORDER[i - 1]);
          slowFrames = 0;
        }
      } else slowFrames = 0;
    }
  };

  setLoad(0.95, 'Raising the sun…');
  sky.update(0, birdPos());
  sky.bakeEnvironment();
  renderer.setAnimationLoop(frame);
  await tick(250);
  setLoad(1, '');
  if (G) await G.init();
  document.getElementById('loading')!.classList.add('done');

  // Hooks for automated screenshots and debugging.
  (window as any).__ac = {
    env, useShot, applyPreset, camera, controls, renderer, game: G,
    setHour: (h: number) => { env.hour = h; env.settle(); sky.bakeEnvironment(); },
    setWeather: (w: Weather) => { env.weather = w; env.settle(); sky.bakeEnvironment(); },
    ready: true, scene, sky, water, harbor, oldTown, pelican, pipeline, backend: isWebGPU ? 'webgpu' : 'webgl2', preset: () => preset.name,
  };
}

function tick(ms = 0) { return new Promise((r) => setTimeout(r, ms)); }

boot().catch((e) => {
  console.error(e);
  const n = document.getElementById('load-note');
  if (n) n.textContent = 'This device could not start the 3D view. ' + (e?.message ?? '');
});
