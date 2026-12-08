// @ts-nocheck -- TSL node typings are stricter than the runtime here
// Shiny finds: glints on rooftops, piers and floating in the harbour. Fly or
// land close to scoop one up; what it is is rolled when you grab it.
import { Group, Mesh, PlaneGeometry, CylinderGeometry, MeshBasicNodeMaterial, MeshStandardNodeMaterial, AdditiveBlending, DoubleSide, Vector3, Scene } from 'three/webgpu';
import { uv, vec3, float, smoothstep, sin, time, abs } from 'three/tsl';

interface Find { group: Group; pos: Vector3; water: boolean; phase: number }

export class Finds {
  private list: Find[] = [];
  private cd = 3;
  private glintM: MeshBasicNodeMaterial;
  private coinM: MeshStandardNodeMaterial;

  constructor(private scene: Scene, private spots: () => Vector3[], private waterH: (x: number, z: number) => number, private bird: () => Vector3 = () => new Vector3(1e9, 0, 0), private blocked: (p: Vector3) => boolean = () => false, private max = 4) {
    // a four-point star that twinkles: two crossed cards, additive
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
    const p = uv().sub(0.5).mul(2);
    const star = smoothstep(0.12, 0.0, abs(p.x).mul(abs(p.y)).mul(6)).mul(smoothstep(1.0, 0.2, p.length()));
    const core = smoothstep(0.35, 0.0, p.length());
    m.colorNode = vec3(1.0, 0.92, 0.7).mul(star.add(core)).mul(sin(time.mul(5)).mul(0.35).add(0.75));
    this.glintM = m;
    this.coinM = new MeshStandardNodeMaterial({ color: 0xd8b25a, roughness: 0.2, metalness: 1 });
  }

  private coinG = new CylinderGeometry(0.06, 0.06, 0.012, 16);
  private cardG = new PlaneGeometry(1.1, 1.1);
  dispose() { for (const f of this.list) this.scene.remove(f.group); this.list = []; this.coinG.dispose(); this.cardG.dispose(); this.glintM.dispose(); this.coinM.dispose(); }

  /** Places one find; false when this try found no good spot. */
  private spawn(): boolean {
    const water = Math.random() < 0.35;
    let pos: Vector3;
    if (water) {
      pos = new Vector3(-50 + Math.random() * 100, 0, -16 + Math.random() * 80);
    } else {
      const s = this.spots();
      if (!s.length) return false;
      pos = s[Math.floor(Math.random() * s.length)].clone().add(new Vector3((Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2));
    }
    if (this.list.some((f) => f.pos.distanceTo(pos) < 10)) return false;
    if (pos.distanceTo(this.bird()) < 8 || (water && this.blocked(pos))) return false;
    const g = new Group();
    const coin = new Mesh(this.coinG, this.coinM);
    coin.rotation.x = 0.3;
    g.add(coin);
    for (const ry of [0, Math.PI / 2]) {
      const c = new Mesh(this.cardG, this.glintM);
      c.rotation.y = ry;
      c.position.y = 0.12;
      c.userData.noShadow = true;
      c.renderOrder = 7;
      g.add(c);
    }
    g.position.copy(pos);
    this.scene.add(g);
    this.list.push({ group: g, pos, water, phase: Math.random() * 6 });
    return true;
  }

  /** Returns true when the bird scooped one up this frame. */
  update(dt: number, t: number, bird: Vector3): boolean {
    this.cd -= dt;
    if (this.cd <= 0 && this.list.length < this.max) { this.cd = this.spawn() ? 25 + Math.random() * 20 : 2; }
    let got = false;
    for (const f of [...this.list]) {
      if (f.water) f.group.position.y = this.waterH(f.pos.x, f.pos.z) + 0.02;
      f.group.children[1].rotation.y = t * 0.6 + f.phase;
      f.group.children[2].rotation.y = t * 0.6 + f.phase + Math.PI / 2;
      const d = Math.hypot(bird.x - f.group.position.x, bird.z - f.group.position.z);
      if (d < 2.4 && Math.abs(bird.y - f.group.position.y) < 2.2) {
        this.scene.remove(f.group);
        this.list = this.list.filter((x) => x !== f);
        got = true;
      }
    }
    return got;
  }

  nearest(p: Vector3) {
    return this.list.slice().sort((a, b) => a.group.position.distanceToSquared(p) - b.group.position.distanceToSquared(p))[0]?.group.position ?? null;
  }
}
