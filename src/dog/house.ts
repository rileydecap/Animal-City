// @ts-nocheck -- TSL node typings are stricter than the runtime here
// The Alvarez house in Maple Hills (Phase 4, M1): a single-storey clapboard
// bungalow on a quiet street east of Old Town. A hall runs front to back with
// the living room and the parents' bedroom on the left, the kitchen, the
// laundry (the dog's bed) and the bathroom on the right, and a dog flap in the
// back door to the garden and the deck, where the dog keeps its stash.
// Everything is built in local coordinates under `root` at HOUSE.
import { Group, Mesh, Vector3, BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, CapsuleGeometry, TorusGeometry, ConeGeometry, MeshStandardNodeMaterial, MeshPhysicalNodeMaterial, PointLight, DoubleSide, InstancedMesh, Matrix4, Quaternion, Euler, Color } from 'three/webgpu';
import { positionWorld, positionLocal, mx_noise_float, mix, color, vec3, float, floor, fract, smoothstep, abs, sin, uv, max } from 'three/tsl';

export const HOUSE = new Vector3(160, 2.4, -120);
const WH = 2.6;   // wall height
const T = 0.12;   // wall thickness

export type Floor = 'wood' | 'carpet' | 'tile' | 'grass';
export interface Box2 { x0: number; z0: number; x1: number; z1: number }
export interface Spot { id: string; item: string; pos: Vector3; room: string }

/** Room rectangles (local) and their names, used for "which room is the dog in". */
export const ROOMS: Array<Box2 & { id: string; name: string }> = [
  { id: 'hall', name: 'Hall', x0: -1, z0: -5, x1: 1, z1: 5 },
  { id: 'living', name: 'Living room', x0: -6, z0: 0, x1: -1, z1: 5 },
  { id: 'bedroom', name: 'Bedroom', x0: -6, z0: -5, x1: -1, z1: 0 },
  { id: 'kitchen', name: 'Kitchen', x0: 1, z0: 0, x1: 6, z1: 5 },
  { id: 'laundry', name: 'Laundry', x0: 1, z0: -2.5, x1: 6, z1: 0 },
  { id: 'bath', name: 'Bathroom', x0: 1, z0: -5, x1: 6, z1: -2.5 },
  { id: 'garden', name: 'Garden', x0: -8, z0: -15, x1: 8, z1: -5 },
  { id: 'front', name: 'Front yard', x0: -8, z0: 5, x1: 8, z1: 11 },
];

/** Walkable nav graph for the family (local x, z). */
export const NAV: Record<string, [number, number, string[]]> = {
  front: [0, 6.2, ['hF']],
  hF: [0, 4.2, ['front', 'h25']],
  h25: [0, 2.5, ['hF', 'h05', 'livD', 'kitD']],
  h05: [0, 0.5, ['h25', 'hm12', 'lauD']],
  hm12: [0, -1.2, ['h05', 'hm25', 'lauD']],
  hm25: [0, -2.5, ['hm12', 'hm38', 'bedD']],
  hm38: [0, -3.8, ['hm25', 'bathD', 'hB']],
  hB: [0, -4.4, ['hm38', 'back']],
  back: [0, -6.0, ['hB', 'garden']],
  garden: [2.5, -9.5, ['back']],
  livD: [-1, 2.5, ['h25', 'living']], living: [-3.2, 2.6, ['livD']],
  kitD: [1, 2.5, ['h25', 'kitchen']], kitchen: [3.4, 2.4, ['kitD']],
  lauD: [1, -1.0, ['h05', 'hm12', 'laundry']], laundry: [3.2, -1.2, ['lauD']],
  bedD: [-1, -2.5, ['hm25', 'bedroom']], bedroom: [-3.2, -2.4, ['bedD']],
  bathD: [1, -3.8, ['hm38', 'bath']], bath: [3.4, -3.8, ['bathD']],
};

export class House {
  readonly root = new Group();
  readonly lightRoot = new Group();
  /** Solid boxes in WORLD x/z (walls, furniture) for the dog, the camera and sight lines. */
  readonly walls: Box2[] = [];
  readonly solids: Box2[] = [];
  /** Where valuables lie when they're home (world). */
  readonly spots: Spot[] = [];
  readonly frontDoor = new Vector3();
  readonly stash = new Vector3();
  readonly dogBed = new Vector3();
  readonly table = new Vector3();
  readonly tv = new Vector3();
  private lamps: PointLight[] = [];
  private tvLight = new PointLight(0x9fc4ff, 0, 4, 1.6);
  private tvScreen: MeshStandardNodeMaterial;
  private mats: any[] = [];
  private carpets: Box2[] = [];
  private tiles: Box2[] = [];
  private itemMeshes: Record<string, Group> = {};
  private doorFront!: Group;

  constructor() {
    this.root.position.copy(HOUSE);
    const M = (m) => { this.mats.push(m); return m; };
    // ---------------------------------------------------------------- materials
    const plaster = M(new MeshStandardNodeMaterial({ roughness: 0.92 }));
    plaster.colorNode = color(0xe9e2d4).mul(mx_noise_float(positionWorld.mul(3)).mul(0.04).add(0.97));
    const siding = M(new MeshStandardNodeMaterial({ roughness: 0.8 }));
    { const y = positionWorld.y.div(0.2), f = fract(y); siding.colorNode = color(0x7f98a6).mul(smoothstep(0.0, 0.12, f).mul(0.25).add(0.75)).mul(mx_noise_float(positionWorld.mul(vec3(0.5, 8, 0.5))).mul(0.05).add(0.97)); }
    const trim = M(new MeshStandardNodeMaterial({ color: 0xf2efe8, roughness: 0.55 }));
    const wood = M(new MeshStandardNodeMaterial({ roughness: 0.55 }));
    {
      // oak strip flooring: 9 cm boards with staggered butt joints and a satin finish
      const p = positionWorld, row = p.x.div(0.09), ri = floor(row);
      const along = p.z.div(1.2).add(fract(ri.mul(0.37)).mul(3)), ai = floor(along);
      const seam = smoothstep(0.03, 0.0, fract(row)).max(smoothstep(0.97, 1.0, fract(row))).max(smoothstep(0.006, 0.0, fract(along)));
      const tone = mx_noise_float(vec3(ri, ai, 3.1)).mul(0.5).add(0.5);
      const grain = mx_noise_float(vec3(p.x.mul(40), p.z.mul(2.5), ri)).mul(0.5).add(0.5);
      wood.colorNode = mix(mix(color(0x7a4e2c), color(0xa8774a), tone), color(0x5a3820), grain.mul(0.25)).mul(float(1).sub(seam.mul(0.5)));
      wood.roughnessNode = float(0.42).add(grain.mul(0.15));
    }
    const tile = M(new MeshStandardNodeMaterial({ roughness: 0.3 }));
    {
      const p = positionWorld, gx = fract(p.x.div(0.3)), gz = fract(p.z.div(0.3));
      const grout = smoothstep(0.03, 0.0, gx.min(gz)).max(smoothstep(0.97, 1.0, gx.max(gz)));
      const chk = fract(floor(p.x.div(0.3)).add(floor(p.z.div(0.3))).mul(0.5)).mul(2);
      tile.colorNode = mix(mix(color(0xe9e6df), color(0x2e3238), chk.mul(0.85)), color(0x8a8680), grout);
      tile.roughnessNode = mix(float(0.18), float(0.9), grout);
    }
    const carpet = M(new MeshStandardNodeMaterial({ roughness: 1 }));
    carpet.colorNode = mix(color(0x8a3a2e), color(0x6a2a22), mx_noise_float(positionWorld.mul(60)).mul(0.5).add(0.5)).mul(smoothstep(0.1, 0.0, abs(fract(positionWorld.x.mul(1.2)).sub(0.5)).sub(0.42)).mul(0.25).add(0.85));
    const rugBed = M(new MeshStandardNodeMaterial({ roughness: 1 }));
    rugBed.colorNode = mix(color(0xb8ad98), color(0x9e937e), mx_noise_float(positionWorld.mul(50)).mul(0.5).add(0.5));
    const grass = M(new MeshStandardNodeMaterial({ roughness: 0.95 }));
    grass.colorNode = mix(color(0x3d5a26), color(0x5f7a34), mx_noise_float(positionWorld.mul(1.6)).mul(0.5).add(0.5)).mul(mx_noise_float(positionWorld.mul(30)).mul(0.15).add(0.92));
    const fabric = M(new MeshStandardNodeMaterial({ roughness: 0.95 }));
    fabric.colorNode = color(0x55707a).mul(mx_noise_float(positionLocal.mul(300)).mul(0.08).add(0.96));
    const linen = M(new MeshStandardNodeMaterial({ roughness: 0.9 }));
    linen.colorNode = color(0xe8e2d6).mul(mx_noise_float(positionLocal.mul(200)).mul(0.05).add(0.97));
    const duvet = M(new MeshStandardNodeMaterial({ roughness: 0.95 }));
    duvet.colorNode = mix(color(0x3f5c7a), color(0xd9d2c2), smoothstep(0.45, 0.55, fract(positionWorld.x.mul(3))));
    const darkWood = M(new MeshStandardNodeMaterial({ roughness: 0.5 }));
    darkWood.colorNode = mix(color(0x3a2618), color(0x55392a), mx_noise_float(positionWorld.mul(vec3(30, 3, 30))).mul(0.5).add(0.5));
    const white = M(new MeshPhysicalNodeMaterial({ color: 0xf4f2ee, roughness: 0.25, clearcoat: 0.6 }));
    const steel = M(new MeshStandardNodeMaterial({ color: 0xb9bcc0, roughness: 0.3, metalness: 1 }));
    const glass = M(new MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0.05, transmission: 0.95, thickness: 0.01, transparent: true, opacity: 0.25 }));
    const black = M(new MeshStandardNodeMaterial({ color: 0x0e0f10, roughness: 0.3 }));
    const counter = M(new MeshStandardNodeMaterial({ roughness: 0.25 }));
    counter.colorNode = mix(color(0x2a2a2c), color(0x5a5856), mx_noise_float(positionWorld.mul(25)).mul(0.5).add(0.5).pow(3));
    const cabinet = M(new MeshStandardNodeMaterial({ color: 0x5f7a6a, roughness: 0.5 }));
    const roofM = M(new MeshStandardNodeMaterial({ roughness: 0.9 }));
    { const r = fract(positionWorld.y.div(0.18)); roofM.colorNode = mix(color(0x3a3532), color(0x4e4844), mx_noise_float(floor(positionWorld.mul(vec3(3, 5.5, 3)))).mul(0.5).add(0.5)).mul(smoothstep(0.0, 0.15, r).mul(0.3).add(0.7)); }
    const plant = M(new MeshStandardNodeMaterial({ color: 0x3b6a2e, roughness: 0.7, side: DoubleSide }));
    const pot = M(new MeshStandardNodeMaterial({ color: 0xa85a3a, roughness: 0.8 }));
    this.tvScreen = M(new MeshStandardNodeMaterial({ color: 0x050607, roughness: 0.15 }));

    // ---------------------------------------------------------------- helpers
    const add = (geo, mat, x, y, z, ry = 0, solid = false, cast = true) => {
      const m = new Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = cast; m.receiveShadow = true; this.root.add(m);
      if (solid) {
        geo.computeBoundingBox(); const b = geo.boundingBox; const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
        const hx = ((b.max.x - b.min.x) * c + (b.max.z - b.min.z) * s) / 2, hz = ((b.max.x - b.min.x) * s + (b.max.z - b.min.z) * c) / 2;
        this.solids.push({ x0: HOUSE.x + x - hx, z0: HOUSE.z + z - hz, x1: HOUSE.x + x + hx, z1: HOUSE.z + z + hz });
      }
      return m;
    };
    const box = (w, h, d, mat, x, y, z, ry = 0, solid = false) => add(new BoxGeometry(w, h, d), mat, x, y + h / 2, z, ry, solid);
    /**
     * A wall from (x0,z0) to (x1,z1) (axis-aligned), with openings: doors {at, w}
     * (floor to 2.1 m) and windows {at, w, win: true} (0.9 to 2.1 m) measured along the wall.
     */
    const wall = (x0, z0, x1, z1, opens: Array<{ at: number; w: number; win?: boolean }> = [], outside = 0) => {
      const alongX = z0 === z1, L = alongX ? x1 - x0 : z1 - z0;
      const cuts = [...opens].sort((a, b) => a.at - b.at);
      let s = 0;
      const piece = (a, b, y0, y1) => {
        if (b - a < 0.01) return;
        const mid = (a + b) / 2, len = b - a, h = y1 - y0;
        const [px, pz] = alongX ? [x0 + mid, z0] : [x0, z0 + mid];
        add(new BoxGeometry(alongX ? len : T, h, alongX ? T : len), plaster, px, y0 + h / 2, pz);
        if (outside) add(new BoxGeometry(alongX ? len : 0.02, h, alongX ? 0.02 : len), siding, px + (alongX ? 0 : outside * 0.07), y0 + h / 2, pz + (alongX ? outside * 0.07 : 0));
        if (y0 < 0.5) this.walls.push(alongX ? { x0: HOUSE.x + x0 + a, z0: HOUSE.z + z0 - T / 2, x1: HOUSE.x + x0 + b, z1: HOUSE.z + z0 + T / 2 } : { x0: HOUSE.x + x0 - T / 2, z0: HOUSE.z + z0 + a, x1: HOUSE.x + x0 + T / 2, z1: HOUSE.z + z0 + b });
      };
      for (const c of cuts) {
        const a = c.at - c.w / 2, b = c.at + c.w / 2;
        piece(s, a, 0, WH);
        if (c.win) {
          piece(a, b, 0, 0.9); piece(a, b, 2.1, WH);
          const mid = c.at, [px, pz] = alongX ? [x0 + mid, z0] : [x0, z0 + mid];
          add(new BoxGeometry(alongX ? c.w : 0.01, 1.2, alongX ? 0.01 : c.w), glass, px, 1.5, pz, 0, false, false);
          // frame, sill and a centre mullion
          add(new BoxGeometry(alongX ? c.w + 0.1 : 0.22, 0.05, alongX ? 0.22 : c.w + 0.1), trim, px, 0.9, pz);
          add(new BoxGeometry(alongX ? c.w : 0.16, 0.05, alongX ? 0.16 : c.w), trim, px, 2.1, pz);
          add(new BoxGeometry(alongX ? 0.04 : 0.14, 1.2, alongX ? 0.14 : 0.04), trim, px, 1.5, pz);
          add(new BoxGeometry(alongX ? c.w : 0.14, 0.04, alongX ? 0.14 : c.w), trim, px, 1.5, pz);
          // a pale stand-in for this window's frame in the wall's collider list isn't needed: walls already block
          this.walls.push(alongX ? { x0: HOUSE.x + x0 + a, z0: HOUSE.z + z0 - T / 2, x1: HOUSE.x + x0 + b, z1: HOUSE.z + z0 + T / 2 } : { x0: HOUSE.x + x0 - T / 2, z0: HOUSE.z + z0 + a, x1: HOUSE.x + x0 + T / 2, z1: HOUSE.z + z0 + b });
        } else {
          piece(a, b, 2.1, WH);
          const mid = c.at, [px, pz] = alongX ? [x0 + mid, z0] : [x0, z0 + mid];
          add(new BoxGeometry(alongX ? c.w + 0.12 : T + 0.04, 0.08, alongX ? T + 0.04 : c.w + 0.12), trim, px, 2.14, pz);
        }
        s = b;
      }
      piece(s, L, 0, WH);
      // skirting board
      add(new BoxGeometry(alongX ? L : T + 0.03, 0.1, alongX ? T + 0.03 : L), trim, alongX ? x0 + L / 2 : x0, 0.05, alongX ? z0 : z0 + L / 2, 0, false, false);
    };

    // ---------------------------------------------------------------- ground, floors, ceiling, roof
    add(new BoxGeometry(60, 0.2, 60), grass, 0, -0.1, -2, 0, false, false);
    // the street and the pavement in front
    const asphalt = M(new MeshStandardNodeMaterial({ roughness: 0.9 }));
    asphalt.colorNode = mix(color(0x2a2b2d), color(0x3a3a3b), mx_noise_float(positionWorld.mul(8)).mul(0.5).add(0.5));
    add(new BoxGeometry(60, 0.04, 7), asphalt, 0, 0.0, 17, 0, false, false);
    const pave = M(new MeshStandardNodeMaterial({ roughness: 0.85 }));
    pave.colorNode = color(0xa8a49c).mul(smoothstep(0.0, 0.03, fract(positionWorld.x.div(1.2))).mul(0.15).add(0.85));
    add(new BoxGeometry(60, 0.06, 2), pave, 0, 0.0, 12.5, 0, false, false);
    add(new BoxGeometry(1.3, 0.05, 5.5), pave, 0, 0.0, 8.7, 0, false, false);
    // floors: oak everywhere but tile in the kitchen and bathroom
    add(new BoxGeometry(12.1, 0.04, 10.1), wood, 0, 0.0, 0, 0, false, false);
    for (const r of [ROOMS[3], ROOMS[5]]) { add(new BoxGeometry(r.x1 - r.x0, 0.012, r.z1 - r.z0), tile, (r.x0 + r.x1) / 2, 0.026, (r.z0 + r.z1) / 2, 0, false, false); this.tiles.push(this.w(r)); }
    // rugs (carpet: silent paws)
    const rug = (x, z, w, d, m) => { add(new BoxGeometry(w, 0.015, d), m, x, 0.028, z, 0, false, false); this.carpets.push({ x0: HOUSE.x + x - w / 2, z0: HOUSE.z + z - d / 2, x1: HOUSE.x + x + w / 2, z1: HOUSE.z + z + d / 2 }); };
    rug(-3.5, 2.4, 3.0, 2.2, carpet);
    rug(-3.6, -2.6, 2.8, 3.0, rugBed);
    rug(0, 0, 1.2, 6.5, carpet);
    const ceil = add(new BoxGeometry(12.2, 0.06, 10.2), plaster, 0, WH + 0.03, 0); ceil.castShadow = true;
    // gable roof running along x, overhanging eaves, a chimney
    for (const sd of [-1, 1]) {
      const slab = add(new BoxGeometry(13.2, 0.12, 6.6), roofM, 0, WH + 1.15, sd * 2.75);
      slab.rotation.x = sd * 0.42; slab.castShadow = true;
    }
    for (const sx of [-1, 1]) {
      const gable = new Mesh(new ConeGeometry(5.6, 1.75, 3, 1), siding);
      gable.rotation.z = Math.PI / 2 * 0; gable.scale.set(0.02, 1, 1);
      gable.position.set(sx * 6.0, WH + 0.85, 0); this.root.add(gable);
    }
    box(0.6, 1.6, 0.6, M(new MeshStandardNodeMaterial({ color: 0x7a3d2c, roughness: 0.9 })), -3.8, WH + 1.0, -2.2);

    // ---------------------------------------------------------------- walls
    // exterior (with windows; the front door at x 0, the back door with its dog flap at x 0)
    wall(-6, 5, 6, 5, [{ at: 2.8, w: 1.6, win: true }, { at: 6, w: 1.0 }, { at: 9.4, w: 1.6, win: true }], 1);
    wall(-6, -5, 6, -5, [{ at: 2.5, w: 1.4, win: true }, { at: 6, w: 0.95 }, { at: 9.4, w: 1.0, win: true }], -1);
    wall(-6, -5, -6, 5, [{ at: 2.5, w: 1.6, win: true }, { at: 7.5, w: 1.8, win: true }], -1);
    wall(6, -5, 6, 5, [{ at: 1.2, w: 0.8, win: true }, { at: 3.8, w: 1.2, win: true }, { at: 7.6, w: 1.6, win: true }], 1);
    // interior: the hall walls with doors into each room, and the walls between rooms
    wall(-1, -5, -1, 5, [{ at: 2.5, w: 0.95 }, { at: 7.5, w: 1.2 }]);
    wall(1, -5, 1, 5, [{ at: 1.2, w: 0.9 }, { at: 4.0, w: 0.9 }, { at: 7.5, w: 1.2 }]);
    wall(-6, 0, -1, 0);
    wall(1, 0, 6, 0);
    wall(1, -2.5, 6, -2.5);
    // the front door (open inward a crack in the day), the back door with a dog flap
    this.doorFront = new Group(); this.doorFront.position.set(-0.5, 0, 5); this.root.add(this.doorFront);
    const df = new Mesh(new BoxGeometry(1.0, 2.08, 0.05), M(new MeshStandardNodeMaterial({ color: 0x8c2a22, roughness: 0.5 }))); df.position.set(0.5, 1.04, 0); df.castShadow = true; this.doorFront.add(df);
    const knob = new Mesh(new SphereGeometry(0.03, 10, 8), steel); knob.position.set(0.88, 1.0, 0.04); this.doorFront.add(knob);
    this.walls.push({ x0: HOUSE.x - 0.5, z0: HOUSE.z + 4.97, x1: HOUSE.x + 0.5, z1: HOUSE.z + 5.03 });
    const backDoor = M(new MeshStandardNodeMaterial({ color: 0xe6e0d4, roughness: 0.5 }));
    box(0.95, 2.08 - 0.45, 0.05, backDoor, 0, 0.45, -5);
    box(0.32, 0.45, 0.05, backDoor, -0.315, 0, -5); box(0.32, 0.45, 0.05, backDoor, 0.315, 0, -5);
    const flap = box(0.3, 0.38, 0.02, M(new MeshStandardNodeMaterial({ color: 0x3a3c40, roughness: 0.3, transparent: true, opacity: 0.6 })), 0, 0.03, -5);
    flap.castShadow = false;
    // the back door is solid except for the flap: walls either side of the 0.3 m gap
    this.walls.push({ x0: HOUSE.x - 0.48, z0: HOUSE.z - 5.03, x1: HOUSE.x - 0.16, z1: HOUSE.z - 4.97 }, { x0: HOUSE.x + 0.16, z0: HOUSE.z - 5.03, x1: HOUSE.x + 0.48, z1: HOUSE.z - 4.97 });

    // ---------------------------------------------------------------- living room
    // sofa facing the TV on the west wall, an armchair (Grandma's), a coffee table, a bookcase
    const sofa = new Group(); sofa.position.set(-2.4, 0, 2.6); sofa.rotation.y = -Math.PI / 2; this.root.add(sofa);
    const sb = new Mesh(new BoxGeometry(2.0, 0.42, 0.9), fabric); sb.position.y = 0.21; sofa.add(sb);
    const back = new Mesh(new BoxGeometry(2.0, 0.5, 0.2), fabric); back.position.set(0, 0.62, -0.35); sofa.add(back);
    for (const sx of [-1, 1]) { const arm = new Mesh(new BoxGeometry(0.2, 0.62, 0.9), fabric); arm.position.set(sx * 1.0, 0.31, 0); sofa.add(arm); }
    for (const sx of [-0.48, 0.48]) { const cu = new Mesh(new CapsuleGeometry(0.1, 0.72, 6, 12), fabric); cu.rotation.z = Math.PI / 2; cu.scale.set(1, 1, 3.6); cu.position.set(sx, 0.47, 0.03); sofa.add(cu); }
    sofa.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.solids.push(this.w({ x0: -2.85, z0: 1.6, x1: -1.95, z1: 3.6 }));
    const chair = new Group(); chair.position.set(-4.6, 0, 4.2); chair.rotation.y = Math.PI * 0.85; this.root.add(chair);
    const armF = M(new MeshStandardNodeMaterial({ roughness: 0.95 })); armF.colorNode = color(0x8a5a3a).mul(mx_noise_float(positionLocal.mul(260)).mul(0.08).add(0.96));
    for (const [w, h, d, x, y, z] of [[0.8, 0.42, 0.8, 0, 0.21, 0], [0.8, 0.6, 0.18, 0, 0.7, -0.32], [0.14, 0.62, 0.8, -0.38, 0.31, 0], [0.14, 0.62, 0.8, 0.38, 0.31, 0]]) { const m = new Mesh(new BoxGeometry(w, h, d), armF); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; chair.add(m); }
    this.solids.push(this.w({ x0: -5.05, z0: 3.75, x1: -4.15, z1: 4.65 }));
    box(1.1, 0.4, 0.6, darkWood, -3.6, 0, 2.6, 0, true);
    // TV on a low console against the west wall
    box(0.45, 0.5, 1.6, darkWood, -5.7, 0, 2.5, 0, true);
    box(0.06, 0.62, 1.1, black, -5.72, 0.62, 2.5);
    const scr = add(new PlaneGeometry(1.04, 0.56), this.tvScreen, -5.685, 0.93, 2.5, Math.PI / 2);
    scr.castShadow = false;
    this.tv.set(HOUSE.x - 5.6, HOUSE.y, HOUSE.z + 2.5);
    this.tvLight.position.set(HOUSE.x - 5.2, HOUSE.y + 1.0, HOUSE.z + 2.5); this.lightRoot.add(this.tvLight);
    // bookcase with books
    box(1.4, 1.9, 0.32, darkWood, -2.0, 0, 4.78, 0, true);
    const bookCols = [0x7a2a22, 0x2a4a6a, 0xc8b88a, 0x3a5a3a, 0x8a6a2a, 0x4a3a5a];
    for (let sh = 0; sh < 4; sh++) for (let i = 0; i < 10; i++) {
      const h = 0.22 + ((i * 7 + sh) % 5) * 0.025;
      box(0.045 + (i % 3) * 0.012, h, 0.22, M(new MeshStandardNodeMaterial({ color: bookCols[(i + sh) % 6], roughness: 0.8 })), -2.6 + i * 0.12, 0.12 + sh * 0.45, 4.7);
    }
    // a big plant by the window
    box(0.36, 0.4, 0.36, pot, -5.5, 0, 0.5, 0, true);
    for (let i = 0; i < 9; i++) { const l = add(new PlaneGeometry(0.18, 0.55), plant, -5.5 + Math.cos(i) * 0.1, 0.75, 0.5 + Math.sin(i) * 0.1, i * 0.7); l.rotation.x = -0.3; }

    // ---------------------------------------------------------------- kitchen
    // counters along the east wall and the front wall, a fridge, a stove, a sink under the window, a table
    box(0.62, 0.9, 3.6, cabinet, 5.68, 0, 2.6, 0, true);
    box(0.66, 0.04, 3.6, counter, 5.66, 0.9, 2.6);
    box(2.2, 0.9, 0.62, cabinet, 4.6, 0, 4.68, 0, true);
    box(2.2, 0.04, 0.66, counter, 4.6, 0.9, 4.66);
    box(0.7, 1.85, 0.68, white, 5.64, 0, 0.5, 0, true);   // fridge
    box(0.6, 0.02, 0.5, black, 5.66, 0.94, 3.6);             // hob
    box(0.5, 0.15, 0.38, steel, 4.4, 0.8, 4.7);              // sink bowl
    add(new CylinderGeometry(0.015, 0.015, 0.3, 8), steel, 4.4, 1.05, 4.88);
    // dining table and four chairs
    box(1.4, 0.04, 0.9, darkWood, 3.0, 0.74, 2.0);
    for (const [x, z] of [[-0.62, -0.38], [0.62, -0.38], [-0.62, 0.38], [0.62, 0.38]]) box(0.06, 0.74, 0.06, darkWood, 3.0 + x, 0, 2.0 + z);
    this.solids.push(this.w({ x0: 2.3, z0: 1.55, x1: 3.7, z1: 2.45 }));
    for (const [x, z, ry] of [[2.6, 1.2, 0], [3.4, 1.2, 0], [2.6, 2.8, Math.PI], [3.4, 2.8, Math.PI]]) {
      const c = new Group(); c.position.set(x, 0, z); c.rotation.y = ry; this.root.add(c);
      for (const [w, h, d, px, py, pz] of [[0.42, 0.04, 0.42, 0, 0.45, 0], [0.42, 0.45, 0.04, 0, 0.7, -0.2]]) { const m = new Mesh(new BoxGeometry(w, h, d), darkWood); m.position.set(px, py, pz); m.castShadow = true; c.add(m); }
      for (const [lx, lz] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) { const m = new Mesh(new BoxGeometry(0.035, 0.45, 0.035), darkWood); m.position.set(lx, 0.225, lz); c.add(m); }
    }
    this.table.set(HOUSE.x + 3.0, HOUSE.y, HOUSE.z + 2.0);
    // a fruit bowl
    const bowl = add(new SphereGeometry(0.13, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M(new MeshStandardNodeMaterial({ color: 0xd8d0c0, roughness: 0.4, side: DoubleSide })), 3.0, 0.88, 2.0);
    for (let i = 0; i < 4; i++) add(new SphereGeometry(0.045, 10, 8), M(new MeshStandardNodeMaterial({ color: [0xb82a1a, 0xd8a020, 0x6a9a2a, 0xc83a1a][i], roughness: 0.4 })), 3.0 + Math.cos(i * 1.6) * 0.05, 0.85, 2.0 + Math.sin(i * 1.6) * 0.05);

    // ---------------------------------------------------------------- bedroom
    const bed = new Group(); bed.position.set(-4.4, 0, -2.6); this.root.add(bed);
    for (const [w, h, d, x, y, z, m] of [[1.7, 0.3, 2.1, 0, 0.15, 0, darkWood], [1.62, 0.22, 2.0, 0, 0.41, 0, linen], [1.66, 0.1, 1.5, 0, 0.55, 0.25, duvet], [1.7, 0.9, 0.08, -0.0, 0.45, -1.06, darkWood]]) { const mm = new Mesh(new BoxGeometry(w, h, d), m); mm.position.set(x, y, z); mm.castShadow = mm.receiveShadow = true; bed.add(mm); }
    bed.rotation.y = Math.PI / 2;
    for (const sz of [-0.42, 0.42]) { const pl = add(new CapsuleGeometry(0.12, 0.3, 6, 12), linen, -5.45, 0.6, -2.6 + sz); pl.rotation.x = Math.PI / 2; pl.scale.set(1.4, 1, 0.5); pl.rotation.set(0, 0, Math.PI / 2); }
    this.solids.push(this.w({ x0: -5.5, z0: -3.45, x1: -3.35, z1: -1.75 }));
    // nightstands with lamps
    for (const z of [-3.9, -1.3]) {
      box(0.45, 0.55, 0.42, darkWood, -5.6, 0, z, 0, true);
      add(new CylinderGeometry(0.06, 0.08, 0.2, 14), M(new MeshStandardNodeMaterial({ color: 0xc8b89a, roughness: 0.5 })), -5.6, 0.65, z + 0.1);
      const sh = add(new CylinderGeometry(0.1, 0.15, 0.18, 18, 1, true), M(new MeshStandardNodeMaterial({ color: 0xf0e6d0, roughness: 0.9, side: DoubleSide })), -5.6, 0.84, z + 0.1);
      sh.castShadow = false;
    }
    box(1.2, 2.0, 0.6, darkWood, -2.0, 0, -4.62, 0, true); // wardrobe
    box(0.9, 0.8, 0.45, darkWood, -5.7 + 0.0, 0, -0.5, 0, true); // dresser

    // ---------------------------------------------------------------- laundry (dog bed) and bathroom
    box(0.65, 0.85, 0.65, white, 5.62, 0, -0.5, 0, true);   // washer
    add(new TorusGeometry(0.18, 0.03, 8, 24), steel, 5.29, 0.45, -0.5, Math.PI / 2);
    box(0.65, 0.85, 0.65, white, 5.62, 0, -1.25, 0, true);  // dryer
    const dogBedM = M(new MeshStandardNodeMaterial({ roughness: 1 })); dogBedM.colorNode = mix(color(0x5a4a7a), color(0x6a5a8a), mx_noise_float(positionLocal.mul(80)).mul(0.5).add(0.5));
    const db = add(new TorusGeometry(0.36, 0.13, 12, 28), dogBedM, 2.6, 0.1, -1.5); db.rotation.x = Math.PI / 2; db.scale.set(1, 1, 0.8);
    add(new CylinderGeometry(0.36, 0.36, 0.06, 24), dogBedM, 2.6, 0.04, -1.5);
    this.dogBed.set(HOUSE.x + 2.6, HOUSE.y, HOUSE.z - 1.5);
    // bathroom: vanity with a basin and a mirror, a bath, a toilet
    box(1.0, 0.82, 0.5, cabinet, 3.0, 0, -4.7, 0, true);
    box(1.04, 0.04, 0.54, white, 3.0, 0.82, -4.7);
    add(new CylinderGeometry(0.2, 0.15, 0.1, 18), white, 3.0, 0.86, -4.68);
    const mirror = add(new PlaneGeometry(0.7, 0.8), M(new MeshStandardNodeMaterial({ color: 0xdfe6ea, roughness: 0.02, metalness: 1 })), 3.0, 1.55, -4.93);
    mirror.castShadow = false;
    box(0.75, 0.55, 1.7, white, 5.6, 0, -3.65, 0, true);   // bath
    box(0.4, 0.42, 0.6, white, 4.4, 0, -4.65, 0, true);    // toilet

    // ---------------------------------------------------------------- hall
    box(0.9, 0.8, 0.35, darkWood, -0.75 + 0.18, 0, 3.6, 0, true);   // hall table
    add(new CylinderGeometry(0.02, 0.02, 1.7, 8), darkWood, 0.8, 0.85, 4.6);     // coat stand
    for (let i = 0; i < 3; i++) { const c = add(new CapsuleGeometry(0.12, 0.5, 6, 10), M(new MeshStandardNodeMaterial({ color: [0x3a4a5a, 0x7a3a2a, 0x2a2a2a][i], roughness: 0.9 })), 0.8 + Math.cos(i * 2.1) * 0.12, 1.25, 4.6 + Math.sin(i * 2.1) * 0.12); c.castShadow = true; }
    this.frontDoor.set(HOUSE.x, HOUSE.y, HOUSE.z + 4.4);

    // ---------------------------------------------------------------- garden: deck, fence, shed, the stash under the deck
    const deck = M(new MeshStandardNodeMaterial({ roughness: 0.75 }));
    { const p = positionWorld; deck.colorNode = mix(color(0x8a6a4a), color(0x6a4e34), mx_noise_float(vec3(floor(p.x.div(0.14)), 1, p.z.mul(0.5))).mul(0.5).add(0.5)).mul(smoothstep(0.0, 0.08, fract(p.x.div(0.14))).mul(0.3).add(0.7)); }
    box(5.0, 0.3, 2.2, deck, 0, 0, -6.15);
    this.stash.set(HOUSE.x + 2.2, HOUSE.y, HOUSE.z - 7.45);
    // a dark gap under the deck edge where the dog digs its stash
    add(new PlaneGeometry(0.7, 0.26), black, 2.2, 0.13, -7.26, Math.PI).castShadow = false;
    const picket = M(new MeshStandardNodeMaterial({ color: 0xe8e2d6, roughness: 0.7 }));
    const N = 2 * 40 + 2 * 26, fence = new InstancedMesh(new BoxGeometry(0.09, 1.2, 0.025), picket, N);
    const m = new Matrix4(), q = new Quaternion(), e = new Euler(), sc = new Vector3(1, 1, 1), pp = new Vector3();
    let k = 0;
    for (let i = 0; i < 40; i++) { fence.setMatrixAt(k++, m.compose(pp.set(-8 + i * 0.4, 0.6, -15), q.identity(), sc)); fence.setMatrixAt(k++, m.compose(pp.set(-8 + i * 0.4, 0.6, 11), q.identity(), sc)); }
    for (let i = 0; i < 26; i++) for (const sx of [-8, 8]) fence.setMatrixAt(k++, m.compose(pp.set(sx, 0.6, -15 + i * 1.0), q.setFromEuler(e.set(0, Math.PI / 2, 0)), sc));
    fence.count = k; fence.castShadow = true; fence.receiveShadow = true; this.root.add(fence);
    for (const b of [{ x0: -8.1, z0: -15.1, x1: 8.1, z1: -14.9 }, { x0: -8.1, z0: -15, x1: -7.9, z1: 11 }, { x0: 7.9, z0: -15, x1: 8.1, z1: 11 }]) this.walls.push(this.w(b));
    box(2.0, 2.1, 1.6, M(new MeshStandardNodeMaterial({ color: 0x5a6a4a, roughness: 0.8 })), -5.5, 0, -12.5, 0, true); // shed
    // flower beds and a few shrubs
    const shrub = M(new MeshStandardNodeMaterial({ roughness: 0.85 })); shrub.colorNode = mix(color(0x2a4a1e), color(0x4a6a2a), mx_noise_float(positionWorld.mul(6)).mul(0.5).add(0.5));
    for (const [x, z, r] of [[-6.5, -6.5, 0.7], [6.6, -8, 0.8], [5.5, -13.5, 0.9], [-2, -14, 0.6], [-6.8, 7.5, 0.7], [6.8, 6.5, 0.6]]) { const s = add(new SphereGeometry(r, 14, 10), shrub, x, r * 0.7, z); s.scale.y = 0.8; this.solids.push(this.w({ x0: x - r * 0.7, z0: z - r * 0.7, x1: x + r * 0.7, z1: z + r * 0.7 })); }

    // ---------------------------------------------------------------- neighbours either side (simple, so the street isn't empty)
    for (const sx of [-1, 1]) {
      const nx = sx * 17;
      box(11, WH, 9, M(new MeshStandardNodeMaterial({ color: sx < 0 ? 0xc9b48a : 0x9aa88f, roughness: 0.85 })), nx, 0, 0);
      for (const sd of [-1, 1]) { const r = add(new BoxGeometry(12, 0.12, 5.9), roofM, nx, WH + 1.05, sd * 2.45); r.rotation.x = sd * 0.42; }
    }

    // ---------------------------------------------------------------- lights: one warm ceiling lamp per main room (on in the evening)
    for (const [x, z] of [[-3.5, 2.5], [3.5, 2.5], [-3.5, -2.5], [0, 0]]) {
      const l = new PointLight(0xffd6a0, 0, 7, 1.6); l.position.set(HOUSE.x + x, HOUSE.y + WH - 0.25, HOUSE.z + z); this.lightRoot.add(l); this.lamps.push(l);
      const shade = add(new SphereGeometry(0.18, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(new MeshStandardNodeMaterial({ color: 0xf2e8d8, roughness: 0.8, side: DoubleSide })), x, WH - 0.2, z);
      shade.castShadow = false;
    }

    // ---------------------------------------------------------------- valuables
    const gold = M(new MeshStandardNodeMaterial({ color: 0xd8a84a, roughness: 0.2, metalness: 1 }));
    const silver = M(new MeshStandardNodeMaterial({ color: 0xd6d8dc, roughness: 0.18, metalness: 1 }));
    const leather = M(new MeshStandardNodeMaterial({ color: 0x4a2a1a, roughness: 0.6 }));
    const mk = (id: string, item: string, x: number, y: number, z: number, room: string, build: (g: Group) => void) => {
      const g = new Group(); g.position.set(x, y, z); build(g); g.traverse((o) => { if (o.isMesh) o.castShadow = true; }); this.root.add(g);
      this.itemMeshes[id] = g;
      this.spots.push({ id, item, pos: new Vector3(HOUSE.x + x, HOUSE.y + y, HOUSE.z + z), room });
    };
    mk('watch', 'watch', -5.55, 0.565, -1.45, 'bedroom', (g) => {
      const band = new Mesh(new TorusGeometry(0.03, 0.008, 6, 20), leather); band.rotation.x = Math.PI / 2; band.scale.set(1, 1.3, 1); g.add(band);
      const face = new Mesh(new CylinderGeometry(0.018, 0.018, 0.008, 20), silver); face.position.set(0.03, 0.004, 0); g.add(face);
    });
    mk('earrings', 'earring', 2.75, 0.85, -4.62, 'bath', (g) => { for (const sx of [-0.02, 0.02]) { const r = new Mesh(new TorusGeometry(0.012, 0.0025, 6, 14), silver); r.position.x = sx; r.rotation.x = Math.PI / 2; g.add(r); } });
    mk('wallet', 'wallet', -0.4, 0.81, 3.6, 'hall', (g) => { const w = new Mesh(new BoxGeometry(0.11, 0.02, 0.09), leather); w.position.y = 0.01; g.add(w); });
    mk('ring', 'ring', 4.1, 0.93, 4.85, 'kitchen', (g) => { const r = new Mesh(new TorusGeometry(0.012, 0.003, 8, 18), gold); r.rotation.x = Math.PI / 2; g.add(r); const st = new Mesh(new SphereGeometry(0.004, 8, 6), M(new MeshPhysicalNodeMaterial({ color: 0xffffff, roughness: 0, transmission: 0.6 }))); st.position.set(0.012, 0.004, 0); g.add(st); });
  }

  private w(b: Box2): Box2 { return { x0: HOUSE.x + b.x0, z0: HOUSE.z + b.z0, x1: HOUSE.x + b.x1, z1: HOUSE.z + b.z1 }; }

  /** Floor type under a world point. */
  floorAt(x: number, z: number): Floor {
    const inside = (b: Box2) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1;
    if (this.carpets.some(inside)) return 'carpet';
    if (this.tiles.some(inside)) return 'tile';
    if (Math.abs(x - HOUSE.x) < 6 && Math.abs(z - HOUSE.z) < 5) return 'wood';
    return 'grass';
  }
  /** The room a world point is in. */
  roomAt(x: number, z: number) {
    const lx = x - HOUSE.x, lz = z - HOUSE.z;
    return ROOMS.find((r) => lx > r.x0 && lx < r.x1 && lz > r.z0 && lz < r.z1)?.id ?? 'outside';
  }
  /** True when the straight line between two world points crosses no wall. */
  clear(ax: number, az: number, bx: number, bz: number) {
    for (const b of this.walls) if (segBox(ax, az, bx, bz, b)) return false;
    return true;
  }
  /** Show or hide a valuable in its spot. */
  showItem(id: string, on: boolean) { if (this.itemMeshes[id]) this.itemMeshes[id].visible = on; }
  itemMesh(id: string) { return this.itemMeshes[id]; }

  /** Evening lamps and the TV, by the clock. */
  update(t: number, hour: number, tvOn: boolean) {
    const eve = hour > 17.5 || hour < 7 ? 1 : 0;
    for (const l of this.lamps) l.intensity += ((eve ? 3.0 : 0) - l.intensity) * 0.05;
    this.tvLight.intensity = tvOn ? 1.6 + Math.sin(t * 7) * 0.3 + Math.sin(t * 2.3) * 0.4 : 0;
    this.tvScreen.emissive?.setRGB?.(tvOn ? 0.35 : 0, tvOn ? 0.45 + Math.sin(t * 3) * 0.05 : 0, tvOn ? 0.6 : 0);
    this.doorFront.rotation.y = 0;
  }

  dispose() {
    this.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    for (const m of this.mats) m.dispose();
  }
}

/** Segment (a→b) against an axis-aligned box in x/z (slab test). */
export function segBox(ax: number, az: number, bx: number, bz: number, b: Box2) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, b.x0, b.x1], [az, dz, b.z0, b.z1]] as const) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let u0 = (lo - p) / d, u1 = (hi - p) / d;
    if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1);
    if (t0 > t1) return false;
  }
  return true;
}
