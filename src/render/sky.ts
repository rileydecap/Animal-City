// @ts-nocheck
// Physically based sky (Preetham + clouds) with a night dome, a horizon haze
// layer, the sun/moon light with cascaded shadows, and an environment map
// re-baked from the sky as the time of day changes.
import {
  Mesh, SphereGeometry, MeshBasicNodeMaterial, BackSide, AdditiveBlending, NormalBlending, DirectionalLight,
  Scene, PMREMGenerator, Vector3, Color, Object3D, MathUtils,
} from 'three/webgpu';
import {
  positionLocal, normalize, float, vec3, smoothstep, pow, max, dot, mix, floor, fract, length, clamp, time,
  uniform, sin, Fn, exp,
} from 'three/tsl';
import { h11 } from './tslutil';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { env } from '../core/environment';
import { uDaylight, uFog, uFogColor, uSunDir } from './uniforms';
import type { Preset } from '../core/quality';

const SKY_R = 4000;

export class SkySystem {
  readonly sky: SkyMesh;
  readonly night: Mesh;
  readonly haze: Mesh;
  readonly light: DirectionalLight;
  readonly lightTarget = new Object3D();
  csm: CSMShadowNode | null = null;
  private pmrem: PMREMGenerator;
  private envScene = new Scene();
  private envRT: any = null;
  private bakedVersion = -1;
  private bakeCooldown = 0;
  private uMoon = uniform(new Vector3(0, 1, 0));

  constructor(private renderer: any, private scene: Scene, private camera: any, private preset: Preset) {
    this.sky = new SkyMesh();
    this.sky.scale.setScalar(SKY_R);
    this.sky.mieDirectionalG.value = 0.8;
    this.sky.cloudScale.value = 0.00025;
    this.sky.cloudSpeed.value = 0.00003;
    this.sky.cloudElevation.value = 0.55;
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    this.night = this.makeNightDome();
    scene.add(this.night);
    this.haze = this.makeHazeDome();
    scene.add(this.haze);

    const L = new DirectionalLight(0xffffff, 3);
    L.castShadow = true;
    L.shadow.mapSize.set(preset.shadowMapSize, preset.shadowMapSize);
    L.shadow.bias = -0.0002;
    L.shadow.normalBias = 0.04;
    L.shadow.radius = 2;
    this.light = L;
    L.target = this.lightTarget;
    scene.add(L, this.lightTarget);
    this.applyShadowPreset(preset);

    this.pmrem = new PMREMGenerator(renderer);
  }

  applyShadowPreset(p: Preset) {
    this.preset = p;
    const L = this.light;
    L.shadow.mapSize.set(p.shadowMapSize, p.shadowMapSize);
    if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null; }
    const sc = L.shadow.camera;
    sc.near = 1; sc.far = 2000; sc.left = -1000; sc.right = 1000; sc.top = 1000; sc.bottom = -1000;
    sc.updateProjectionMatrix();
    if (p.shadowCascades > 1) {
      this.csm = new CSMShadowNode(L, { cascades: p.shadowCascades, maxFar: p.shadowFar, mode: 'practical', lightMargin: 60 });
      this.csm.fade = true;
      L.shadow.shadowNode = this.csm;
    } else {
      this.csm = null;
      delete (L.shadow as any).shadowNode;
      const c = L.shadow.camera;
      c.left = -40; c.right = 40; c.top = 40; c.bottom = -40; c.near = 1; c.far = 400;
      c.updateProjectionMatrix();
    }
  }

  private makeNightDome(): Mesh {
    // Stars, a soft moon and a deep blue gradient. Additive over the (dark) day sky.
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, transparent: true, blending: AdditiveBlending, fog: false });
    const moon = this.uMoon;
    m.colorNode = Fn(() => {
      const d = normalize(positionLocal);
      const night = float(1).sub(uDaylight);
      const up = clamp(d.y, 0, 1);
      const base = mix(vec3(0.010, 0.016, 0.035), vec3(0.002, 0.004, 0.012), pow(up, 0.5));
      // stars on a cube-ish grid of cells
      const p = d.mul(380);
      const cell = floor(p);
      const h = h11(cell.x.add(cell.y.mul(57)).add(cell.z.mul(113)));
      const f = fract(p).sub(0.5);
      const star = smoothstep(0.09, 0.0, length(f)).mul(smoothstep(0.985, 1.0, h));
      const twinkle = sin(time.mul(h.mul(7).add(1)).add(h.mul(40))).mul(0.3).add(0.7);
      const starCol = mix(vec3(0.8, 0.85, 1.0), vec3(1.0, 0.9, 0.75), h11(h.mul(91)));
      const stars = starCol.mul(star).mul(twinkle).mul(3.0).mul(smoothstep(0.0, 0.15, d.y));
      const md = max(dot(d, normalize(moon)), 0);
      const moonDisc = smoothstep(0.99955, 0.99975, md).mul(vec3(1.4, 1.38, 1.3));
      const moonGlow = pow(md, 600).mul(0.25).add(pow(md, 40).mul(0.03)).mul(vec3(0.55, 0.65, 0.9));
      const clouds = float(1).sub(uFog.mul(0.8));
      return base.add(stars.mul(clouds)).add(moonDisc.mul(clouds)).add(moonGlow).mul(night);
    })();
    const mesh = new Mesh(new SphereGeometry(SKY_R * 0.98, 48, 24), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = -9;
    return mesh;
  }

  private makeHazeDome(): Mesh {
    // Horizon haze that thickens with fog and matches the fog colour, so distant
    // geometry and sky blend instead of showing a hard edge.
    const m = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false, transparent: true, blending: NormalBlending, fog: false });
    m.colorNode = Fn(() => {
      const d = normalize(positionLocal);
      const sunGlow = pow(max(dot(d, uSunDir), 0), 6).mul(0.6).mul(uDaylight);
      return uFogColor.mul(float(1).add(sunGlow));
    })();
    m.opacityNode = Fn(() => {
      const d = normalize(positionLocal);
      const band = float(1).sub(smoothstep(-0.02, mix(float(0.08), float(0.55), uFog), d.y));
      return clamp(band.mul(mix(float(0.55), float(1.0), uFog)).add(uFog.mul(0.55)), 0, 1);
    })();
    const mesh = new Mesh(new SphereGeometry(SKY_R * 0.96, 48, 24), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = -8;
    return mesh;
  }

  /** Focus = the point shadows should be centred on (the pelican). */
  update(dt: number, focus: Vector3) {
    const S = this.sky;
    S.sunPosition.value.copy(env.sunDir);
    this.uMoon.value.copy(env.moonDir);
    const overcast = MathUtils.clamp((env.cloudCover - 0.35) / 0.6, 0, 1);
    // Low sun: thicker, warmer air so sunrise and sunset read as golden hour across the whole sky.
    const low = 1 - MathUtils.smoothstep(env.sunDir.y, 0.02, 0.2);
    S.turbidity.value = 2.5 + low * 5 + env.fog * 8 + overcast * 6;
    S.rayleigh.value = 1.2 + low * 1.3 + env.fog * 1.5 - overcast * 0.6;
    S.mieCoefficient.value = 0.004 + low * 0.005 + env.fog * 0.01;
    S.cloudCoverage.value = env.cloudCover;
    S.cloudDensity.value = 0.35 + overcast * 0.6;
    S.showSunDisc.value = 1 - Math.max(env.fog, overcast) * 0.9;

    // Light: sun by day, moon by night, crossfading through twilight.
    const day = env.daylight;
    const L = this.light;
    const dir = day > 0.15 ? env.sunDir : env.moonDir;
    L.position.copy(focus).addScaledVector(dir, 120);
    this.lightTarget.position.copy(focus);
    if (day > 0.15) {
      L.color.copy(env.sunColor);
      L.intensity = env.sunIntensity;
    } else {
      L.color.setRGB(0.45, 0.58, 0.95);
      L.intensity = 0.1 * (1 - env.fog * 0.6);
    }
    

    this.bakeCooldown -= dt;
    if (env.skyVersion !== this.bakedVersion && this.bakeCooldown <= 0) this.bakeEnvironment();
  }

  bakeEnvironment() {
    this.bakedVersion = env.skyVersion;
    this.bakeCooldown = 0.5;
    // Render the sky domes alone into a PMREM for image-based lighting.
    const parents = [this.sky, this.night, this.haze].map((o) => { this.envScene.add(o); return o; });
    // reuse the same target: a fresh one every re-bake churns GPU memory on phones
    const rt = this.pmrem.fromScene(this.envScene, 0, 1, SKY_R * 2, this.envRT ? { renderTarget: this.envRT } : {});
    for (const o of parents) this.scene.add(o);
    this.envRT = rt;
    this.scene.environment = rt.texture;
    // Keep the ambient bright enough in deep night to read silhouettes.
    this.scene.environmentIntensity = MathUtils.lerp(0.12, Number(new URLSearchParams(location.search).get('envi') ?? 0.35), env.daylight) * (1 - env.fog * 0.1);
  }
}

export { Vector3, Color };
