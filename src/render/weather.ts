// @ts-nocheck
// Atmosphere: distance + height fog with sun in-scattering, and GPU rain.
import { Mesh, InstancedMesh, PlaneGeometry, MeshBasicNodeMaterial, AdditiveBlending, Vector3, Object3D, Scene, DynamicDrawUsage } from 'three/webgpu';
import {
  Fn, fog, float, vec3, vec4, positionWorld, cameraPosition, normalize, max, dot, pow, exp, mix, uniform,
  instanceIndex, time, fract, positionLocal, smoothstep, clamp, length, uv, sin, modelViewMatrix, cameraProjectionMatrix,
  cameraViewMatrix, vec2, abs, floor, mod,
} from 'three/tsl';
import { h11 } from './tslutil';
import { uFog, uFogColor, uSunDir, uSunColor, uDaylight, uRain, uWind } from './uniforms';

export function installFog(scene: Scene) {
  scene.fogNode = Fn(() => {
    const toFrag = positionWorld.sub(cameraPosition);
    const dist = length(toFrag);
    const dir = toFrag.div(dist);
    // Clear-day haze is very light; fog weather thickens it a lot.
    const density = mix(float(0.0008), float(0.03), uFog);
    const distF = float(1).sub(exp(dist.mul(density).negate()));
    // Low-lying sea fog: denser close to the water (morning harbour fog).
    const h = max(positionWorld.y, 0);
    const heightF = exp(h.mul(-0.12)).mul(float(1).sub(exp(dist.mul(0.02).negate()))).mul(uFog).mul(0.65);
    const f = clamp(distF.add(heightF), 0, 0.985);
    // Light scattered toward the camera when looking into the sun.
    const sun = pow(max(dot(dir, uSunDir), 0), 8).mul(uDaylight).mul(0.9);
    const col = uFogColor.add(uSunColor.mul(sun).mul(mix(float(0.35), float(0.8), uFog)));
    return fog(col, f);
  })();
}

/** Rain streaks: one instanced quad per drop, positioned entirely on the GPU. */
export class Rain {
  readonly mesh: InstancedMesh;
  private readonly uCenter = uniform(new Vector3());

  constructor(count: number) {
    const g = new PlaneGeometry(0.012, 0.55);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    const center = this.uCenter;
    const BOX = vec3(36, 22, 36);
    const dropPos = Fn(() => {
      const i = float(instanceIndex);
      const r = vec3(h11(i), h11(i.add(17.3)), h11(i.add(41.7)));
      const speed = mix(float(8.5), float(11.5), h11(i.add(3.1)));
      const fall = fract(r.y.sub(time.mul(speed).div(BOX.y)));
      // world-anchored cells around the camera so drops don't slide with it
      const base = r.mul(BOX).sub(BOX.mul(0.5));
      const p = vec3(base.x, fall.mul(BOX.y).sub(BOX.y.mul(0.35)), base.z);
      const lo = center.xz.sub(BOX.xz.mul(0.5));
      const wrapped = lo.add(mod(p.xz.sub(lo), BOX.xz));
      return vec3(wrapped.x, p.y.add(center.y), wrapped.y).add(vec3(uWind.x, 0, uWind.z).mul(fall.oneMinus()).mul(0.8));
    });
    m.vertexNode = Fn(() => {
      const wp = dropPos();
      // Cylindrical billboard: keep the streak vertical, face the camera horizontally.
      const toCam = normalize(vec3(cameraPosition.x.sub(wp.x), 0, cameraPosition.z.sub(wp.z)));
      const right = vec3(toCam.z, 0, toCam.x.negate());
      const slant = vec3(uWind.x, 0, uWind.z).mul(-0.04);
      const world = wp.add(right.mul(positionLocal.x).mul(1.6)).add(vec3(0, 1, 0).add(slant).mul(positionLocal.y));
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(world, 1));
    })();
    m.colorNode = Fn(() => {
      const along = smoothstep(0, 0.5, uv().y).mul(smoothstep(1, 0.5, uv().y));
      const across = smoothstep(0.5, 0.0, abs(uv().x.sub(0.5)));
      const lit = uFogColor.mul(0.8).add(uSunColor.mul(uDaylight).mul(0.15)).add(vec3(0.05));
      return vec4(lit, along.mul(across).mul(uRain).mul(0.35));
    })();
    this.mesh = new InstancedMesh(g, m, count);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    // instance matrices unused (identity) but the attribute must exist
    const o = new Object3D();
    for (let i = 0; i < count; i++) this.mesh.setMatrixAt(i, o.matrix);
  }

  update(cam: Vector3, rain: number) {
    this.uCenter.value.copy(cam);
    this.mesh.visible = rain > 0.02;
  }
}
