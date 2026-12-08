// @ts-nocheck
// Harbor water: Gerstner swell displaced on the GPU, two scrolling detail
// normal maps, Fresnel reflection (planar reflector on High+, sky probe
// otherwise), depth-based refraction and absorption, contact foam around
// pilings and hulls, a sun glint, and rain ripples.
import {
  Mesh, PlaneGeometry, MeshBasicNodeMaterial, TextureLoader, RepeatWrapping, Vector3, Vector2, SRGBColorSpace,
  NoColorSpace, Texture,
} from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, positionLocal, time, sin, cos, dot, normalize, mix, pow, max, clamp,
  cameraPosition, texture, reflect, smoothstep, exp, screenUV, viewportSharedTexture, viewportDepthTexture,
  perspectiveDepthToViewZ, cameraNear, cameraFar, positionView, varying, pmremTexture, reflector, mx_noise_float,
  length, abs, uv, fract, sqrt, min,
} from 'three/tsl';
import { uSunDir, uSunColor, uDaylight, uRain, uFog, uFogColor, uWind, uTide } from './uniforms';
import type { Preset } from '../core/quality';

interface Wave { dir: [number, number]; len: number; amp: number; steep: number; speed: number }

// A gentle harbor swell plus wind chop. Amplitudes in metres.
const WAVES: Wave[] = [
  { dir: [1.0, 0.25], len: 18, amp: 0.16, steep: 0.35, speed: 1.0 },
  { dir: [0.7, 0.7], len: 9.5, amp: 0.08, steep: 0.4, speed: 1.0 },
  { dir: [0.95, -0.3], len: 5.3, amp: 0.045, steep: 0.5, speed: 1.0 },
  { dir: [0.2, 1.0], len: 3.1, amp: 0.022, steep: 0.55, speed: 1.0 },
  { dir: [-0.4, 0.9], len: 1.9, amp: 0.012, steep: 0.5, speed: 1.0 },
  { dir: [0.85, 0.55], len: 1.15, amp: 0.006, steep: 0.5, speed: 1.0 },
];

export class Water {
  readonly mesh: Mesh;
  readonly uOffset = uniform(new Vector2());
  readonly uChop = uniform(1);
  private envNode: any = null;
  private envTex: Texture = new Texture();
  private reflNode: any = null;

  constructor(private preset: Preset, size = 900) {
    const loader = new TextureLoader();
    const normals: Texture = loader.load(import.meta.env.BASE_URL + 'assets/textures/waternormals.jpg');
    normals.wrapS = normals.wrapT = RepeatWrapping;
    normals.colorSpace = NoColorSpace;
    normals.anisotropy = 8;

    // Dense grid near the centre, coarse at the edges: a radial remap of a plane.
    const seg = preset.waterSegments;
    const g = new PlaneGeometry(2, 2, seg, seg);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      const r = Math.max(Math.abs(x), Math.abs(z));
      const k = r === 0 ? 0 : (Math.pow(r, 2.6) * size) / r; // quadratic-ish falloff
      p.setXYZ(i, x * k, 0, z * k);
    }
    g.computeBoundingSphere();
    g.boundingSphere!.radius = size * 1.5;

    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: true });
    m.fog = true;

    const wavesU = WAVES.map((w) => {
      const d = new Vector2(...w.dir).normalize();
      const k = (2 * Math.PI) / w.len;
      const omega = Math.sqrt(9.81 * k) * w.speed;
      return { d, k, omega, a: w.amp, q: w.steep };
    });

    const chop = this.uChop;
    const offset = this.uOffset;

    // Gerstner displacement + analytic normal at world xz.
    const gerstner = (xz: any, withNormal: boolean) => {
      let dx: any = float(0), dy: any = float(0), dz: any = float(0);
      let nx: any = float(0), ny: any = float(0), nz: any = float(0);
      for (const w of wavesU) {
        const a = float(w.a).mul(chop);
        const ph = dot(vec2(w.d.x, w.d.y), xz).mul(w.k).sub(time.mul(w.omega));
        const c = cos(ph), s = sin(ph);
        dx = dx.add(a.mul(w.q).mul(w.d.x).mul(c));
        dz = dz.add(a.mul(w.q).mul(w.d.y).mul(c));
        dy = dy.add(a.mul(s));
        if (withNormal) {
          const wa = a.mul(w.k);
          nx = nx.add(wa.mul(w.d.x).mul(c));
          nz = nz.add(wa.mul(w.d.y).mul(c));
          ny = ny.add(wa.mul(w.q).mul(s));
        }
      }
      return { disp: vec3(dx, dy, dz), normal: withNormal ? normalize(vec3(nx.negate(), float(1).sub(ny), nz.negate())) : null };
    };

    const baseXZ = positionLocal.xz.add(offset);
    const vBase = varying(baseXZ, 'vWaterXZ');
    m.positionNode = Fn(() => {
      const { disp } = gerstner(baseXZ, false);
      // Fade displacement out at distance so far geometry stays flat and cheap.
      const fade = smoothstep(260, 60, length(positionLocal.xz));
      return positionLocal.add(disp.mul(fade)).add(vec3(0, uTide, 0));
    })();

    const nTex = texture(normals);
    const useReflector = preset.waterReflection > 0;
    if (useReflector) {
      this.reflNode = reflector({ resolutionScale: preset.waterReflection, generateMipmaps: true });
      this.reflNode.target.rotateX(-Math.PI / 2);
    }

    const refl = this.reflNode;

    m.colorNode = Fn(() => {
      const xz = vBase;
      const { normal: gN } = gerstner(xz, true);
      // Detail normals: two scrolls at different scales and directions.
      const wind = uWind.xz;
      const t = time;
      const warp = vec2(mx_noise_float(xz.mul(0.023)), mx_noise_float(xz.mul(0.023).add(17.3))).mul(9.0);
      const wxz = xz.add(warp);
      const n1 = nTex.sample(wxz.mul(0.0613).add(wind.mul(t.mul(0.012)))).xzy.mul(2).sub(1);
      const n2 = nTex.sample(wxz.mul(0.1731).sub(vec2(t.mul(0.009), t.mul(-0.015)))).xzy.mul(2).sub(1);
      const n3 = nTex.sample(wxz.mul(0.01137).add(vec2(t.mul(0.003), 0))).xzy.mul(2).sub(1);
      // Rain: high-frequency animated ripple field.
      const rr = mx_noise_float(vec3(xz.mul(6.0), t.mul(4.0)));
      const rr2 = mx_noise_float(vec3(xz.mul(6.0).add(0.37), t.mul(4.0)));
      const rain = vec3(rr, 0, rr2).mul(uRain).mul(0.12);
      const detail = n1.mul(0.55).add(n2.mul(0.35)).add(n3.mul(0.4)).mul(vec3(1, 0, 1)).mul(chop.mul(0.11).add(0.04));
      const N = normalize(gN.add(detail).add(rain));

      const toCam = cameraPosition.sub(vec3(xz.x, uTide, xz.y));
      const dist = length(toCam);
      const V = normalize(toCam);
      // Normal flattens with distance to avoid sparkle aliasing.
      const Nf = normalize(mix(N, vec3(0, 1, 0), smoothstep(40, 350, dist).mul(0.75)));
      const NdV = max(dot(Nf, V), 0.0);
      const fresnel = float(0.02).add(float(0.98).mul(pow(float(1).sub(NdV), 5)));

      // ---------- reflection
      const R = reflect(V.negate(), Nf);
      const Ry = vec3(R.x, abs(R.y), R.z);
      const roughR = mix(float(0.04), float(0.25), uRain.max(uFog.mul(0.3)));
      const probe = pmremTexture(this.envTex, Ry, roughR);
      this.envNode = probe;
      let reflCol: any = probe.rgb;
      if (refl) {
        // Anisotropic distortion: water smears reflections vertically.
        const fall = dist.mul(0.012).add(1);
        const ruv = refl.uvNode.add(Nf.xz.mul(vec2(0.07, 0.16)).div(fall));
        const st = float(0.012).div(fall);
        const planar = refl.sample(ruv).rgb.mul(0.4)
          .add(refl.sample(ruv.add(vec2(0, st))).rgb.mul(0.3))
          .add(refl.sample(ruv.sub(vec2(0, st))).rgb.mul(0.3));
        reflCol = mix(planar, probe.rgb, roughR.mul(1.5).add(0.08));
      }

      // ---------- refraction / absorption through the water column
      const distort = Nf.xz.mul(0.035).div(dist.mul(0.05).add(1));
      const ruv2 = screenUV.add(distort);
      const sceneZ = perspectiveDepthToViewZ(viewportDepthTexture(ruv2), cameraNear, cameraFar);
      const sceneZ0 = perspectiveDepthToViewZ(viewportDepthTexture(screenUV), cameraNear, cameraFar);
      const depth0 = positionView.z.sub(sceneZ0).max(0); // metres of water along the view ray
      const valid = smoothstep(0.0, 0.05, positionView.z.sub(sceneZ));
      const ruvF = mix(screenUV, ruv2, valid);
      const depth = mix(depth0, positionView.z.sub(sceneZ).max(0), valid);
      const below = viewportSharedTexture(ruvF).rgb;
      // Murky harbour water: green-teal, absorbs red quickly.
      const absorb = exp(vec3(2.2, 0.95, 0.8).mul(depth).negate());
      const deep = vec3(0.012, 0.045, 0.05).mul(uDaylight.mul(0.95).add(0.05));
      // Sun light scattered back out of the water column (brighter on wave faces toward the sun).
      const sss = pow(max(dot(V, uSunDir.negate().add(Nf.mul(0.5)).normalize()), 0), 4)
        .mul(gN.y.oneMinus().mul(12).add(0.15)).mul(uSunColor).mul(vec3(0.05, 0.16, 0.13)).mul(uDaylight);
      const body = mix(deep, below, absorb).add(sss);

      // ---------- foam: contact with geometry, and wave crests in chop
      const contact = smoothstep(0.35, 0.0, depth0);
      const fN = mx_noise_float(vec3(xz.mul(2.2), t.mul(0.6))).mul(0.5).add(0.5);
      const fN2 = mx_noise_float(vec3(xz.mul(7.0), t.mul(1.1))).mul(0.5).add(0.5);
      const foamTex = smoothstep(0.55, 0.85, fN.mul(0.6).add(fN2.mul(0.4)));
      const crest = smoothstep(0.85, 1.0, gN.y.oneMinus().mul(9)).mul(chop.sub(1.3).max(0));
      const foam = clamp(contact.mul(foamTex.mul(0.7).add(0.15)).add(crest.mul(foamTex).mul(0.5)), 0, 1).mul(smoothstep(80, 15, dist));
      const foamCol = vec3(0.85, 0.88, 0.86).mul(uSunColor.mul(uDaylight).mul(0.5).add(vec3(0.25, 0.27, 0.3)));

      // ---------- sun glint (sharp GGX-ish lobe)
      const H = normalize(uSunDir.add(V));
      const spec = pow(max(dot(Nf, H), 0), 900).mul(60).add(pow(max(dot(Nf, H), 0), 120).mul(1.5))
        .mul(uSunColor).mul(uDaylight).mul(float(1).sub(uFog.mul(0.85))).mul(float(1).sub(uRain.mul(0.7)));

      let col: any = mix(body, reflCol, fresnel).add(spec.mul(fresnel.mul(4).add(0.2)));
      col = mix(col, foamCol, foam.mul(0.9));
      // soft shoreline fade so the water/geometry seam never looks razor sharp
      return vec4(col, smoothstep(0.0, 0.06, depth0));
    })();

    // We output final colour ourselves (unlit), alpha only softens contact edges.
    this.mesh = new Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.receiveShadow = false;
    if (this.reflNode) this.mesh.add(this.reflNode.target);
  }

  /** Point the sky probe at the latest environment bake. */
  setEnvironment(tex: Texture | null) {
    if (!tex) return;
    this.envTex = tex;
    if (this.envNode) this.envNode.value = tex;
  }

  update(focus: Vector3, rain: number) {
    // Snap to a grid so the wave pattern doesn't swim as the mesh follows the camera.
    const s = 4;
    this.uOffset.value.set(Math.round(focus.x / s) * s, Math.round(focus.z / s) * s);
    this.mesh.position.set(this.uOffset.value.x, 0, this.uOffset.value.y);
    this.uChop.value = 1 + rain * 0.8;
  }

  /** Height of the water surface at world x,z (CPU mirror of the shader, for floating objects). */
  heightAt(x: number, z: number, t: number): number {
    let y = 0;
    for (const w of WAVES) {
      const d = new Vector2(...w.dir).normalize();
      const k = (2 * Math.PI) / w.len;
      const om = Math.sqrt(9.81 * k);
      y += w.amp * this.uChop.value * Math.sin((d.x * x + d.y * z) * k - t * om);
    }
    return y + (uTide.value as number);
  }
}
