// @ts-nocheck -- TSL node typings are stricter than the runtime here
// The mole's chapters 4-5 (Phase 3, M4): Greyline Developments' survey stakes
// driven down through Old Town's soil, and the basement of their site office
// (the plain house at the north end of the west row), where the mall plans are
// kept in a drawing tube. The mole pulls the stakes and steals the plans.
import { Group, Mesh, Vector3, CylinderGeometry, BoxGeometry, PlaneGeometry, ConeGeometry, CanvasTexture, SRGBColorSpace, MeshStandardNodeMaterial, PointLight, BackSide } from 'three/webgpu';
import { positionWorld, mx_noise_float, mix, color, vec3, float, texture, uv, smoothstep, fract, abs } from 'three/tsl';
import { SEWER, LEDGE, DUKE_X } from './sewer';
import type { Soil } from './soil';

const G = 2.4;
/** Where to dig to bring the Duke's court down: under the ledge below his throne. */
export const DUKE_UNDER = new Vector3(DUKE_X, LEDGE.y - 0.95, LEDGE.z0 + 0.05);
/** Survey stakes (x, z): steel rods hammered down from the street. */
export const STAKES: Array<[number, number]> = [[-6, -141], [-3, -119], [12, -104], [-9, -88], [7, -92]];
export const STAKE_Y0 = G - 2.4;
/** Greyline's site office basement, under the west row's north house (inside its foundation). */
export const VAULT = new Vector3(-29, G - 2.05, -114);

function poster() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 340;
  const x = c.getContext('2d')!;
  x.fillStyle = '#1c2a36'; x.fillRect(0, 0, 256, 340);
  x.fillStyle = '#f4f1ea'; x.font = 'bold 30px Georgia, serif'; x.textAlign = 'center';
  x.fillText('GREYLINE', 128, 52);
  x.font = '15px Georgia, serif'; x.fillText('DEVELOPMENTS', 128, 74);
  x.fillStyle = '#c9d3da'; x.fillRect(28, 96, 200, 150);
  x.strokeStyle = '#1c2a36'; x.lineWidth = 3;
  for (let i = 0; i < 6; i++) x.strokeRect(40 + i * 31, 150 - (i % 3) * 18, 26, 90 + (i % 3) * 18);
  x.fillStyle = '#f4f1ea'; x.font = '16px Georgia, serif';
  x.fillText('OLD TOWN MALL', 128, 278); x.font = '12px Georgia, serif'; x.fillText('& PARKING · 1,200 SPACES', 128, 300);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

export class Greyline {
  readonly root = new Group();
  readonly lightRoot = new Group();
  private stakes: Group[] = [];
  private vault = new Group();
  private lamp = new PointLight(0xffe2b0, 0, 3.5, 1.8);
  readonly plans: Mesh;
  private mats: any[] = [];

  constructor() {
    const steel = this.m(new MeshStandardNodeMaterial({ roughness: 0.45, metalness: 1 }));
    steel.colorNode = mix(color(0x6e6a64), color(0x4a3426), smoothstep(0.4, 0.75, mx_noise_float(positionWorld.mul(vec3(6, 1.5, 6))).mul(0.5).add(0.5)));
    const orange = this.m(new MeshStandardNodeMaterial({ color: 0xe2571c, roughness: 0.55 }));
    const tag = this.m(new MeshStandardNodeMaterial({ color: 0xf1eee6, roughness: 0.7 }));
    for (const [x, z] of STAKES) {
      const g = new Group();
      const rod = new Mesh(new CylinderGeometry(0.018, 0.018, 2.75, 10), steel); rod.position.y = 1.375; g.add(rod);
      const tip = new Mesh(new ConeGeometry(0.018, 0.07, 10), steel); tip.rotation.x = Math.PI; tip.position.y = -0.035; g.add(tip);
      const cap = new Mesh(new CylinderGeometry(0.03, 0.03, 0.06, 12), orange); cap.position.y = 2.78; g.add(cap);
      const flag = new Mesh(new PlaneGeometry(0.12, 0.05), tag); flag.position.set(0.07, 2.7, 0); g.add(flag);
      // a painted band where the rod passes the dig line, so it reads underground too
      const band = new Mesh(new CylinderGeometry(0.0195, 0.0195, 0.12, 10), orange); band.position.y = 0.6; g.add(band);
      g.position.set(x, STAKE_Y0, z);
      this.root.add(g); this.stakes.push(g);
    }
    // ---- the basement: poured concrete, a steel cabinet, a drafting desk, the plans in a tube
    const V = VAULT;
    const conc = this.m(new MeshStandardNodeMaterial({ side: BackSide, roughness: 0.92 }));
    const p = positionWorld;

    conc.colorNode = mix(vec3(0.42, 0.41, 0.39), vec3(0.3, 0.29, 0.28), mx_noise_float(p.mul(5)).mul(0.5).add(0.5)).mul(float(1).sub(smoothstep(0.47, 0.5, abs(fract(p.y.div(0.3)).sub(0.5))).mul(0.18)));
    const room = new Mesh(new BoxGeometry(2.0, 1.15, 1.8), conc); room.position.copy(V).add(new Vector3(0, 0.1, 0)); this.vault.add(room);
    const grey = this.m(new MeshStandardNodeMaterial({ color: 0x5d646a, roughness: 0.4, metalness: 0.85 }));
    const cab = new Mesh(new BoxGeometry(0.4, 0.95, 0.45), grey); cab.position.copy(V).add(new Vector3(-0.75, -0.0, -0.6)); this.vault.add(cab);
    const handleM = this.m(new MeshStandardNodeMaterial({ color: 0xb7b9bd, roughness: 0.3, metalness: 1 }));
    for (let i = 0; i < 3; i++) { const h = new Mesh(new BoxGeometry(0.1, 0.015, 0.02), handleM); h.position.copy(cab.position).add(new Vector3(0, 0.3 - i * 0.3, 0.235)); this.vault.add(h); }
    const wood = this.m(new MeshStandardNodeMaterial({ color: 0x6a5038, roughness: 0.7 }));
    const desk = new Mesh(new BoxGeometry(0.9, 0.04, 0.55), wood); desk.position.copy(V).add(new Vector3(0.35, -0.04, -0.55)); desk.rotation.x = -0.12; this.vault.add(desk);
    for (const [dx, dz] of [[-0.4, -0.24], [0.4, -0.24], [-0.4, 0.24], [0.4, 0.24]]) { const l = new Mesh(new BoxGeometry(0.04, 0.42, 0.04), wood); l.position.copy(desk.position).add(new Vector3(dx, -0.23, dz)); this.vault.add(l); }
    const sheet = this.m(new MeshStandardNodeMaterial({ roughness: 0.8 }));
    const u = uv();
    const grid = smoothstep(0.04, 0.0, abs(fract(u.x.mul(14)).sub(0.5)).sub(0.46).max(0).mul(10)).max(smoothstep(0.04, 0.0, abs(fract(u.y.mul(10)).sub(0.5)).sub(0.46).max(0).mul(10)));
    sheet.colorNode = mix(vec3(0.16, 0.3, 0.55), vec3(0.85, 0.9, 0.95), grid.mul(0.6));
    const bp = new Mesh(new PlaneGeometry(0.7, 0.45), sheet); bp.rotation.x = -Math.PI / 2 - 0.12; bp.position.copy(desk.position).add(new Vector3(0, 0.025, 0)); this.vault.add(bp);
    // the plans: a black drawing tube with a red Greyline label
    const tube = this.m(new MeshStandardNodeMaterial({ color: 0x15161a, roughness: 0.35 }));
    this.plans = new Mesh(new CylinderGeometry(0.045, 0.045, 0.5, 16), tube);
    this.plans.rotation.z = Math.PI / 2; this.plans.position.copy(desk.position).add(new Vector3(0.05, 0.075, 0.12));
    const lbl = new Mesh(new CylinderGeometry(0.046, 0.046, 0.1, 16), this.m(new MeshStandardNodeMaterial({ color: 0xa3221a, roughness: 0.5 }))); this.plans.add(lbl);
    this.vault.add(this.plans);
    const ps = this.m(new MeshStandardNodeMaterial({ roughness: 0.8 })); ps.colorNode = texture(poster()).rgb;
    const post = new Mesh(new PlaneGeometry(0.42, 0.56), ps); post.position.copy(V).add(new Vector3(0.95, 0.25, 0.1)); post.rotation.y = -Math.PI / 2; this.vault.add(post);
    const shade = new Mesh(new ConeGeometry(0.1, 0.09, 16, 1, true), grey); shade.position.copy(V).add(new Vector3(0.2, 0.72, -0.2)); this.vault.add(shade);
    const bulb = this.m(new MeshStandardNodeMaterial({ color: 0x000000 })); bulb.emissiveNode = vec3(1, 0.85, 0.6).mul(5);
    const b = new Mesh(new CylinderGeometry(0.02, 0.02, 0.03, 8), bulb); b.position.copy(shade.position).add(new Vector3(0, -0.04, 0)); this.vault.add(b);
    this.lamp.position.copy(shade.position).add(new Vector3(0, -0.1, 0)); this.lightRoot.add(this.lamp);
    this.vault.visible = false;
    this.root.add(this.vault);
    this.root.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; } });
  }

  private m<T>(x: T): T { this.mats.push(x); return x; }

  /** Show only the stakes still in the ground (bit i set = pulled). */
  setStakes(pulled: number, visible: boolean) {
    this.stakes.forEach((s, i) => { s.visible = visible && !(pulled & (1 << i)); });
  }
  /** A stake sliding down into the tunnel as the mole drags it out. */
  sinkStake(i: number, k: number) { this.stakes[i].position.y = STAKE_Y0 - k * 1.2; }

  /** Carve the basement once (it's saved with the tunnels after) and light it. */
  openVault(soil: Soil, carve: boolean) {
    if (carve) {
      for (const dx of [-0.6, 0, 0.6]) for (const dz of [-0.5, 0, 0.5]) soil.carve(VAULT.clone().add(new Vector3(dx, 0.1, dz)), 0.55, 0.04);
      soil.flush(true);
    }
    this.vault.visible = true;
    this.lamp.intensity = 3;
  }
  plansTaken() { this.plans.visible = false; }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}

export { SEWER };
