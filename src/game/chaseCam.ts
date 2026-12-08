// Smart chase camera: sits behind and above the pelican, pulls back with speed,
// swings wide in turns and drops low when perched. Never goes under the water.
import { MathUtils, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Flight } from './flight';
import { solidTop, type Solid } from '../world/harbor';

export class ChaseCam {
  private pos = new Vector3();
  private look = new Vector3();
  private yaw = 0;
  private init = false;
  /** Extra orbit offset from a camera drag (radians), eases back to 0. */
  orbit = 0;
  /** Seconds of a close, low 'moment' shot (deliveries). */
  closeUp = 0;

  constructor(private camera: PerspectiveCamera, private waterHeight: (x: number, z: number) => number, private solids: Solid[] = []) {}

  private inside(p: Vector3) {
    for (const s of this.solids) {
      if (p.x > s.min.x - 0.25 && p.x < s.max.x + 0.25 && p.z > s.min.z - 0.25 && p.z < s.max.z + 0.25 && p.y > s.min.y - 0.25 && p.y < solidTop(s, p.x) + 0.25) return true;
    }
    return false;
  }

  snap() { this.init = false; }

  update(dt: number, f: Flight, portrait: boolean) {
    const perched = f.mode === 'perched' || f.mode === 'swimming';
    // follow heading with lag so turns show the bird's banked silhouette
    if (!this.init) this.yaw = f.yaw;
    let dy = f.yaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * (1 - Math.exp(-dt * (perched ? 1.5 : 3.6)));
    this.orbit *= Math.exp(-dt * 0.8);
    const yaw = this.yaw + this.orbit;

    const sp = f.speed;
    const dist = perched ? (portrait ? 3.2 : 2.8) : (portrait ? 3.6 : 3.2) + sp * 0.08;
    const height = perched ? 0.9 : 0.85 + Math.max(0, -f.pitch) * 1.2;
    this.closeUp = Math.max(0, this.closeUp - dt);
    const cu = Math.min(1, this.closeUp);
    const back = new Vector3(-Math.sin(yaw + cu * 0.5), 0, -Math.cos(yaw + cu * 0.5));
    const want = f.pos.clone().addScaledVector(back, dist * (1 - cu * 0.4)).add(new Vector3(0, height * (1 - cu * 0.5), 0));
    const wh = this.waterHeight(want.x, want.z);
    want.y = Math.max(want.y, wh + 0.6);
    // don't put the lens inside a wall: swing round to a clear side first, then pull in
    const eye = f.pos.clone().add(new Vector3(0, 0.35, 0));
    const clear = (w: Vector3) => {
      const st = w.clone().sub(eye);
      for (let i = 1; i <= 10; i++) if (this.inside(eye.clone().addScaledVector(st, i / 10))) return (i - 1.5) / 10;
      return 1;
    };
    if (clear(want) < 1) {
      let best = want.clone(), bestK = clear(want);
      for (const da of [0.9, -0.9, 1.7, -1.7, Math.PI]) {
        const b2 = new Vector3(-Math.sin(yaw + da), 0, -Math.cos(yaw + da));
        const w = f.pos.clone().addScaledVector(b2, dist).add(new Vector3(0, height + 0.3, 0));
        const k = clear(w);
        if (k > bestK) { best = w; bestK = k; if (k >= 1) break; }
      }
      if (bestK < 1) best.copy(eye).addScaledVector(best.clone().sub(eye), Math.max(0.15, bestK));
      want.copy(best);
    }
    // look a little ahead of the bird so you see where you're going
    const ahead = f.pos.clone().addScaledVector(f.forward, perched ? 1.5 : 1.6 + sp * 0.07).add(new Vector3(0, perched ? 0.35 : 0.2, 0));
    if (cu > 0) ahead.lerp(f.pos.clone().add(new Vector3(0, 0.3, 0)), cu);
    if (!this.init) { this.pos.copy(want); this.look.copy(ahead); this.init = true; }
    const k = 1 - Math.exp(-dt * (perched ? 3 : 5));
    this.pos.lerp(want, k);
    this.look.lerp(ahead, 1 - Math.exp(-dt * 8));
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
    // a touch of roll with the bank, and a wider lens at speed
    this.camera.rotateZ(-f.bank * 0.18);
    const fov = (portrait ? 58 : 48) + MathUtils.clamp((sp - 10) * 0.6, 0, 12);
    if (Math.abs(this.camera.fov - fov) > 0.05) { this.camera.fov = MathUtils.damp(this.camera.fov, fov, 3, dt); this.camera.updateProjectionMatrix(); }
  }
}
