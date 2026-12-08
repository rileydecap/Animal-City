// @ts-nocheck
// Cinematic post-processing chain, built per graphics preset:
// scene (MRT) -> TRAA -> GTAO -> SSR -> bloom -> depth of field -> motion blur
// -> filmic tone map -> lens (vignette, chromatic aberration) -> grain -> FXAA/SMAA.
import { RenderPipeline, UnsignedByteType, HalfFloatType } from 'three/webgpu';
import {
  pass, mrt, output, normalView, velocity, metalness, roughness, vec2, vec3, vec4, float, uniform, screenUV, sample,
  packNormalToRGB, unpackRGBToNormal, renderOutput, mix, smoothstep, length, hash, time, clamp, Fn,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { ssr } from 'three/addons/tsl/display/SSRNode.js';
import { dof } from 'three/addons/tsl/display/DepthOfFieldNode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { motionBlur } from 'three/addons/tsl/display/MotionBlur.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';
import type { Preset } from '../core/quality';

export class Pipeline {
  readonly pipeline: RenderPipeline;
  readonly focusDistance = uniform(6);
  readonly focalLength = uniform(3.5);
  readonly bokeh = uniform(0);       // 0 = DOF off; animated up in photo/dialogue shots
  readonly exposure = uniform(1);
  readonly motionAmount = uniform(0.6);
  /** 0 underground: the tunnel is too small for screen-space reflections. */
  readonly ssrAmount = uniform(1);
  private aoPass: any = null;
  private underground = false;
  private bloomPass: any = null;

  constructor(private renderer: any, private scene: any, private camera: any, private preset: Preset) {
    this.pipeline = new RenderPipeline(renderer);
    this.pipeline.outputColorTransform = false;
    this.build();
  }

  setBloom(strength: number, threshold: number) {
    if (!this.bloomPass) return;
    this.bloomPass.strength.value = strength;
    this.bloomPass.threshold.value = threshold;
  }

  build() {
    const p = this.preset;
    const scenePass = pass(this.scene, this.camera);
    const needsNormal = p.ao || p.ssr;
    const needsVel = p.antialias === 'traa' || p.motionBlur;
    const targets: any = { output };
    if (needsNormal) targets.normal = packNormalToRGB(normalView);
    if (needsVel) targets.velocity = velocity;
    if (p.ssr) targets.metalrough = vec2(metalness, roughness);
    scenePass.setMRT(mrt(targets));
    if (needsNormal) scenePass.getTexture('normal').type = UnsignedByteType;
    if (p.ssr) scenePass.getTexture('metalrough').type = UnsignedByteType;

    let color: any = scenePass.getTextureNode('output');
    const dbg = new URLSearchParams(location.search).get('post');
    if (dbg === '0') { this.pipeline.outputNode = renderOutput(color); this.pipeline.needsUpdate = true; return; }
    const depth = scenePass.getTextureNode('depth');
    const normal = needsNormal ? sample((uv) => unpackRGBToNormal(scenePass.getTextureNode('normal').sample(uv))) : null;
    const vel = needsVel ? scenePass.getTextureNode('velocity') : null;

    if (p.ao) {
      const aoPass = ao(depth, normal, this.camera);
      aoPass.resolutionScale = 0.5;
      aoPass.radius.value = this.underground ? 0.1 : 0.6;
      this.aoPass = aoPass;
      aoPass.thickness.value = this.underground ? 0.2 : 1.2;
      aoPass.scale.value = 1.0;
      const aoTex = aoPass.getTextureNode();
      color = vec4(color.rgb.mul(mix(float(1), aoTex.sample(screenUV).r, 0.85)), color.a);
    }
    if (p.ssr) {
      const mr = scenePass.getTextureNode('metalrough');
      const s = ssr(color, depth, normal, { metalnessNode: mr.r, roughnessNode: mr.g });
      s.maxDistance.value = 12;
      s.thickness.value = 0.05;
      s.resolutionScale = 0.5;
      color = vec4(color.rgb.add(s.rgb.mul(this.ssrAmount)), color.a);
    }
    if (p.antialias === 'traa') {
      const t = traa(color, depth, vel, this.camera);
      t.useSubpixelCorrection = true;
      color = t;
    }
    if (p.bloom) {
      this.bloomPass = bloom(color, 0.18, 0.55, 0.85);
      color = color.add(this.bloomPass);
    }
    if (p.dof) {
      const d = dof(color, scenePass.getViewZNode(), this.focusDistance, this.focalLength, this.bokeh);
      color = d;
    }
    if (p.motionBlur && vel) {
      color = motionBlur(color, vel.mul(this.motionAmount));
    }

    // Tone map (AgX on the renderer) + sRGB here, so the lens and grain work in display space.
    const toned: any = renderOutput(color);
    let out: any = Fn(() => {
      const c = toned.rgb;
      // gentle vignette
      const d = length(screenUV.sub(0.5).mul(vec2(1.0, 1.25)));
      const vig = smoothstep(0.95, 0.35, d).mul(0.28).add(0.72);
      return vec4(c.mul(vig), 1);
    })();
    if (p.name === 'ultra' || p.name === 'high') out = chromaticAberration(out, 0.12, vec2(0.5, 0.5), 1.0);
    if (p.filmGrain) {
      const base = out;
      out = Fn(() => {
        const n = hash(screenUV.mul(vec2(1931.7, 1213.3)).add(time.mul(37.0)).dot(vec2(12.9898, 78.233))).sub(0.5);
        const c = base.rgb;
        // grain is stronger in midtones, like film
        const lum = c.dot(vec3(0.299, 0.587, 0.114));
        const amt = float(0.011).mul(smoothstep(0.0, 0.35, lum).mul(smoothstep(1.0, 0.5, lum)).add(0.25));
        return vec4(clamp(c.add(n.mul(amt)), 0, 1), 1);
      })();
    }
    if (p.antialias === 'fxaa') out = fxaa(out);
    else if (p.antialias === 'smaa') out = smaa(out);

    this.pipeline.outputNode = out;
    this.pipeline.needsUpdate = true;
  }

  setPreset(p: Preset) {
    this.preset = p;
    this.bloomPass = null;
    this.build();
  }

  /** Tune the post effects for a 0.2 m tunnel instead of a harbour. */
  setUnderground(v: boolean) {
    this.underground = v;
    if (this.aoPass) { this.aoPass.radius.value = v ? 0.1 : 0.6; this.aoPass.thickness.value = v ? 0.2 : 1.2; }
    this.ssrAmount.value = v ? 0 : 1;
    this.motionAmount.value = v ? 0 : 0.6;
  }

  render() {
    this.pipeline.render();
  }
}
