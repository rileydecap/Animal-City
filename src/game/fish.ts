// Fish shoals: silver fish flick out of the water where a shoal is feeding.
// Plunge-dive into a shoal to scoop a fish: eat it for stamina or sell it at the market.
import { Group, Mesh, SphereGeometry, MeshStandardNodeMaterial, Vector3, Scene } from 'three/webgpu';

interface Shoal { pos: Vector3; jumps: { mesh: Mesh; t: number; dir: number; dur: number }[]; next: number; stock: number }

export class Fishery {
  readonly root = new Group();
  shoals: Shoal[] = [];
  private mat = new MeshStandardNodeMaterial({ color: 0xc8d2d6, roughness: 0.18, metalness: 0.75 });

  constructor(scene: Scene, spots: Vector3[]) {
    scene.add(this.root);
    for (const p of spots) {
      const jumps = Array.from({ length: 3 }, () => {
        const m = new Mesh(new SphereGeometry(0.06, 10, 6), this.mat);
        m.scale.set(0.45, 0.6, 2.2);
        m.visible = false;
        this.root.add(m);
        return { mesh: m, t: 0, dir: 0, dur: 0 };
      });
      this.shoals.push({ pos: p.clone(), jumps, next: Math.random() * 2, stock: 3 });
    }
  }

  update(dt: number, waterH: (x: number, z: number) => number) {
    for (const s of this.shoals) {
      s.next -= dt;
      if (s.stock > 0 && s.next <= 0) {
        const j = s.jumps.find((x) => !x.mesh.visible);
        if (j) {
          j.t = 0; j.dur = 0.55 + Math.random() * 0.3; j.dir = Math.random() * Math.PI * 2;
          j.mesh.visible = true;
          j.mesh.position.set(s.pos.x + (Math.random() - 0.5) * 5, 0, s.pos.z + (Math.random() - 0.5) * 5);
          (j as any).start = j.mesh.position.clone();
        }
        s.next = 0.6 + Math.random() * 1.6;
      }
      if (s.stock <= 0) { s.next -= dt * 0; (s as any).regrow = ((s as any).regrow ?? 0) + dt; if ((s as any).regrow > 40) { s.stock = 3; (s as any).regrow = 0; } }
      for (const j of s.jumps) {
        if (!j.mesh.visible) continue;
        j.t += dt;
        const k = j.t / j.dur;
        if (k >= 1) { j.mesh.visible = false; continue; }
        const st = (j as any).start as Vector3;
        const x = st.x + Math.sin(j.dir) * k * 0.9, z = st.z + Math.cos(j.dir) * k * 0.9;
        j.mesh.position.set(x, waterH(x, z) + Math.sin(k * Math.PI) * 0.55, z);
        j.mesh.rotation.set(-Math.cos(k * Math.PI) * 1.1, j.dir, 0);
      }
    }
  }

  /** Try to catch a fish at p. Returns true on a catch. */
  catchAt(p: Vector3): boolean {
    for (const s of this.shoals) {
      if (s.stock > 0 && Math.hypot(p.x - s.pos.x, p.z - s.pos.z) < 5) { s.stock--; return true; }
    }
    return false;
  }

  nearest(p: Vector3) {
    let best: Shoal | null = null, d = 1e9;
    for (const s of this.shoals) { const dd = s.pos.distanceTo(p); if (s.stock > 0 && dd < d) { d = dd; best = s; } }
    return best;
  }
}
