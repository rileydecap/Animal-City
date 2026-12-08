// Smart chase camera: sits behind and above the pelican, pulls back with speed,
// swings wide in turns and drops low when perched. Never goes under the water.
import { MathUtils, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Flight } from './flight';

export class ChaseCam {
  private pos = new Vector3();
  private look = new Vector3();
  private yaw = 0;
  private init = false;
  /** Extra orbit offset from a camera drag (radians), eases back to 0. */
  orbit = 0;
  /** Seconds of a close, low 'moment' shot (deliveries). */
  closeUp = 0;

  constructor(private camera: PerspectiveCamera, private waterHeight: (x: number, z: number) => number) {}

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
