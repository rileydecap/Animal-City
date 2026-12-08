// @ts-nocheck -- TSL node graphs are untyped-friendly
// Old Town: the brick district north of the quay. A cobbled square with a
// fountain and plane trees, brick rowhouses with shopfronts (café, bakery,
// antique shop, the pawn shop), a clock tower whose clock tells game time,
// and a city that carries on beyond it into the haze.
import {
  Group, Mesh, Vector3, Matrix4, BoxGeometry, PlaneGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, LatheGeometry,
  IcosahedronGeometry, TorusGeometry, Vector2, CanvasTexture, SRGBColorSpace, MeshStandardNodeMaterial, MeshBasicNodeMaterial, DoubleSide,
  BufferGeometry, PointLight, AdditiveBlending, InstancedMesh, Euler, CatmullRomCurve3, TubeGeometry,
} from 'three/webgpu';
import { texture, uv, vec3, float, mix, smoothstep, positionWorld, positionLocal, mx_noise_float, normalWorld, normalWorldGeometry, time, sin, floor, color, atan, fract } from 'three/tsl';
import { makePBR, Tex } from '../render/materials';
import { h11 } from '../render/tslutil';
import { uWetness } from '../render/uniforms';
import { mulberry32 } from '../render/texgen';
import { worldUV, merge, placed } from './geo';
import { QUAY_Y, type Harbor } from './harbor';

const G = QUAY_Y; // Old Town sits level with the quay street
export const SQUARE = new Vector3(0, G, -100);
export const TOWER = new Vector3(0, G, -130);
/** Street lamp heads (x, z): the lamps themselves and the light pools they cast at night. */
/** Shopfront glass (x, z) on the square. */
const SHOPS: Array<[number, number]> = [[-22.3, -84], [-22.3, -94], [-22.3, -104], [22.3, -84], [22.3, -95], [22.3, -106]];
const LAMPS: Array<[number, number]> = [[-20, -84], [20, -84], [-20, -116], [20, -116], [-4.5, -70], [4.5, -78], [0, -108], [-10, -100], [12, -96]];

type Face = 0 | 1 | 2 | 3; // facade faces +z, +x, -z, -x (rotation steps of 90°)

interface Shop { name: string; paint: number; sign: string; ink: string; awning?: [string, string]; kind: 'cafe' | 'bakery' | 'antique' | 'pawn' | 'shop' }
interface House { cx: number; cz: number; w: number; d: number; h: number; face: Face; brick: number; shop?: Shop; place?: string }

export class OldTown {
  readonly root = new Group();
  private hands: { hour: Group; minute: Group }[] = [];
  private rnd = mulberry32(21);
  private brickGeo: BufferGeometry[][] = [[], [], []];
  private trimGeo: BufferGeometry[] = [];
  private frameGeo: BufferGeometry[] = [];
  private winGeo: BufferGeometry[] = [];
  private roofGeo: BufferGeometry[] = [];
  private darkGeo: BufferGeometry[] = [];
  private shopGeo = new Map<number, BufferGeometry[]>();
  private ironGeo: BufferGeometry[] = [];
  private lampBulbs: BufferGeometry[] = [];
  /** World positions of the café terrace, used for the passenger spot. */
  cafe = new Vector3();

  private light: boolean;
  constructor(private harbor: Harbor, preset?: { name: string }) {
    this.light = !preset || preset.name === 'low' || preset.name === 'medium';
    this.ground();
    this.buildHouses();
    this.clockTower();
    this.fountain();
    this.trees();
    this.terrace();
    this.stalls();
    this.lamps();
    this.furniture();
    this.flush();
    this.cityBeyond();
    this.root.traverse((o: any) => { if (o.isMesh && !o.userData.noShadow) { o.castShadow = true; o.receiveShadow = true; } });
  }

  private solid(name: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, land = true, roofH?: number) {
    this.harbor.solids.push({ name, land, roofH, min: new Vector3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: new Vector3(Math.max(x0, x1), y1, Math.max(z0, z1)) });
  }

  /** Each window pane gets one random number in its UVs, so it lights up whole at night. */
  private pushWin(g: BufferGeometry, alwaysLit = false) {
    const r = alwaysLit ? 0.92 + this.rnd() * 0.07 : this.rnd(), uvA = g.attributes.uv;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, r, r);
    this.winGeo.push(g);
  }

  private windowMat() {
    const m = new MeshStandardNodeMaterial({ roughness: 0.06, metalness: 0 });
    const h = uv().x;
    const lit = smoothstep(0.42, 0.45, h);
    const inner = mix(vec3(1.0, 0.6, 0.28), vec3(1.0, 0.78, 0.5), h11(h.mul(91)));
    // a little interior depth: lit rooms are brighter towards the bottom (lamps), curtains darken the edges
    m.colorNode = vec3(0.015, 0.018, 0.022);
    m.emissiveNode = inner.mul(lit).mul(this.harbor.uNight).mul(mix(float(1.2), float(2.4), h11(h.mul(37))));
    return m;
  }

  /** Warm lamplight pools at night: the surface's own albedo lit by every street lamp nearby. */
  private lampGlow(m: any, strength = 1) {
    let pool: any = float(0);
    for (const [x, z] of LAMPS) {
      const d = positionWorld.sub(vec3(x, G + 4.2, z)).length();
      pool = pool.add(smoothstep(9, 0.5, d).pow(2));
    }
    // shop windows spill light onto the pavement in front of them
    for (const [x, z] of SHOPS) {
      const d = positionWorld.sub(vec3(x, G + 1.6, z)).length();
      pool = pool.add(smoothstep(5.5, 0.5, d).pow(2).mul(0.6));
    }
    m.emissiveNode = m.colorNode.mul(vec3(1.0, 0.6, 0.28)).mul(pool.min(1.4)).mul(this.harbor.uNight).mul(2.6 * strength);
    return m;
  }

  // ------------------------------------------------------------------ ground
  private ground() {
    // cobbled streets from the back of the quay to the edge of the city
    const x0 = -110, x1 = 110, z0 = -260, z1 = -66;
    const cob = this.lampGlow(makePBR(Tex.cobble(), { repeat: [1, 1], porosity: 0.3, puddles: true }));
    const g = worldUV(new BoxGeometry(x1 - x0, 6, z1 - z0), 1 / 1.7, new Vector3((x0 + x1) / 2, G - 3, (z0 + z1) / 2));
    const m = new Mesh(g, cob);
    m.position.set((x0 + x1) / 2, G - 3, (z0 + z1) / 2);
    m.receiveShadow = true;
    m.userData.noShadow = true;
    this.root.add(m);
    this.solid('old town', x0, -4, z0, x1, G, z1);
    // the rest of the city's land, out to Downtown, so the far blocks don't stand in the sea
    const far = new MeshStandardNodeMaterial({ roughness: 0.95 });
    far.colorNode = mix(vec3(0.07, 0.07, 0.07), vec3(0.12, 0.115, 0.11), mx_noise_float(positionWorld.xz.mul(0.02)).mul(0.5).add(0.5));
    for (const [cx, cz, w, d] of [[0, -800, 1600, 1080], [-450, -163, 680, 206], [450, -163, 680, 206]]) {
      const fm = new Mesh(new BoxGeometry(w, 6, d), far);
      fm.position.set(cx, G - 3.02, cz);
      fm.userData.noShadow = true;
      fm.receiveShadow = true;
      this.root.add(fm);
      this.solid('city', cx - w / 2, -4, cz - d / 2, cx + w / 2, G, cz + d / 2);
    }
    // the square: big pale granite flags laid inside a kerb
    const flags = this.lampGlow(makePBR(Tex.stone(), { repeat: [1, 1], tint: 0xd8d0c2, porosity: 0.3, puddles: true }));
    const sq = new Mesh(worldUV(new BoxGeometry(44, 0.1, 36), 1.05, new Vector3(SQUARE.x, G + 0.05, SQUARE.z)), flags);
    sq.position.set(SQUARE.x, G + 0.05, SQUARE.z);
    sq.receiveShadow = true;
    this.root.add(sq);
    const kerb = [
      [44.6, 0.16, 0.35, 0, -18.1], [44.6, 0.16, 0.35, 0, 18.1], [0.35, 0.16, 36.6, -22.1, 0], [0.35, 0.16, 36.6, 22.1, 0],
    ];
    for (const [w, h, d, dx, dz] of kerb) this.trimGeo.push(placed(new BoxGeometry(w, h, d), [SQUARE.x + dx, G + 0.08, SQUARE.z + dz]));
    // the lane from the harbour: a strip of setts between kerbs leading north to the square
    for (const sx of [-1, 1]) this.trimGeo.push(placed(new BoxGeometry(0.3, 0.14, 16), [sx * 5, G + 0.07, -74]));
  }

  // ------------------------------------------------------------------ houses
  private buildHouses() {
    const shops: Record<string, Shop> = {
      cafe: { name: 'cafe', paint: 0x2f4f3e, sign: 'HARBOUR LIGHT CAFÉ', ink: '#f2e6c8', awning: ['#2f4f3e', '#efe6d2'], kind: 'cafe' },
      bakery: { name: 'bakery', paint: 0x7a2e26, sign: 'HOLLIS BAKERY', ink: '#f6e7c1', awning: ['#7a2e26', '#f3e9d6'], kind: 'bakery' },
      antique: { name: 'antique', paint: 0x1f2f45, sign: 'ODDMENTS & ANTIQUES', ink: '#e7cf8e', kind: 'antique' },
      pawn: { name: 'pawn', paint: 0x3c3a36, sign: 'KESSLER PAWN & LOAN', ink: '#e9c55a', kind: 'pawn' },
      books: { name: 'books', paint: 0x5d4a2e, sign: 'TIDE BOOKS', ink: '#efe2c4', awning: ['#4d6a78', '#ece4d4'], kind: 'shop' },
      grocer: { name: 'grocer', paint: 0x55693a, sign: 'FRESH PRODUCE', ink: '#f4ecd2', awning: ['#55693a', '#f1e8d2'], kind: 'shop' },
    };
    // Square spans x -22..22, z -82..-118. Rows of houses on three sides; south side open to the harbour.
    const H: House[] = [
      // west row, facing the square (+x)
      { cx: -29, cz: -84, w: 9, d: 13, h: 11.5, face: 1, brick: 0, shop: shops.books },
      { cx: -29, cz: -94, w: 10, d: 13, h: 13.5, face: 1, brick: 1, shop: shops.bakery, place: 'bakery roof' },
      { cx: -29, cz: -104, w: 9, d: 13, h: 10.5, face: 1, brick: 2, shop: shops.antique },
      { cx: -29, cz: -114, w: 10, d: 13, h: 12.5, face: 1, brick: 0 },
      // east row, facing the square (-x)
      { cx: 29, cz: -84, w: 9, d: 13, h: 12, face: 3, brick: 2, shop: shops.grocer },
      { cx: 29, cz: -95, w: 12, d: 13, h: 11, face: 3, brick: 1, shop: shops.cafe, place: 'cafe roof' },
      { cx: 29, cz: -106, w: 9, d: 13, h: 14, face: 3, brick: 0, shop: shops.pawn },
      { cx: 29, cz: -115, w: 9, d: 13, h: 10, face: 3, brick: 2 },
      // north row either side of the clock tower, facing the harbour (+z)
      { cx: -16, cz: -127, w: 14, d: 12, h: 12, face: 0, brick: 1, place: 'north roof' },
      { cx: 16, cz: -127, w: 14, d: 12, h: 13, face: 0, brick: 2 },
      // the lane from the quay: two corner houses
      { cx: -14, cz: -72, w: 12, d: 10, h: 9.5, face: 1, brick: 2 },
      { cx: 14, cz: -72, w: 12, d: 10, h: 10.5, face: 3, brick: 0 },
    ];
    for (const b of H) this.house(b);
  }

  /** Local frame: facade at z = +d/2 facing +z, x across the front, y up from the street. */
  private house(b: House) {
    const rot = (b.face * Math.PI) / 2;
    const M = new Matrix4().makeRotationY(rot).setPosition(b.cx, G, b.cz);
    const W = b.face % 2 ? b.d : b.w, D = b.face % 2 ? b.w : b.d; // facade width/depth in local frame
    const P = (g: BufferGeometry, x: number, y: number, z: number, ry = 0) => placed(g, [x, y, z], [0, ry, 0]).applyMatrix4(M);
    const r = this.rnd;
    // walls (brick UVs in world metres after placement)
    this.brickGeo[b.brick].push(worldUV(P(new BoxGeometry(W, b.h, D), 0, b.h / 2, 0), 1 / 1.2));
    // parapet and coping
    for (const [w, d, x, z] of [[W, 0.3, 0, D / 2 - 0.15], [W, 0.3, 0, -D / 2 + 0.15], [0.3, D, W / 2 - 0.15, 0], [0.3, D, -W / 2 + 0.15, 0]]) {
      this.brickGeo[b.brick].push(worldUV(P(new BoxGeometry(w, 0.9, d), x, b.h + 0.45, z), 1 / 1.2));
      this.trimGeo.push(P(new BoxGeometry(w + 0.12, 0.12, d + 0.12), x, b.h + 0.96, z));
    }
    // flat tar roof
    this.roofGeo.push(worldUV(P(new BoxGeometry(W - 0.6, 0.06, D - 0.6), 0, b.h + 0.03, 0), 0.5));
    // cornice and string courses
    this.trimGeo.push(P(new BoxGeometry(W + 0.3, 0.35, 0.4), 0, b.h - 0.35, D / 2 + 0.1));
    this.trimGeo.push(P(new BoxGeometry(W + 0.1, 0.18, 0.22), 0, b.h - 0.62, D / 2 + 0.05));
    const groundH = b.shop ? 4.2 : 3.6;
    this.trimGeo.push(P(new BoxGeometry(W + 0.04, 0.22, 0.2), 0, groundH, D / 2 + 0.04));
    // chimney stacks with pots
    const nCh = 1 + Math.floor(r() * 2);
    for (let i = 0; i < nCh; i++) {
      const x = (r() - 0.5) * (W - 2), z = -D / 2 + 1 + r() * (D - 2);
      this.brickGeo[b.brick].push(worldUV(P(new BoxGeometry(1.1, 2.2, 0.8), x, b.h + 1.1, z), 1 / 1.2));
      this.trimGeo.push(P(new BoxGeometry(1.25, 0.12, 0.95), x, b.h + 2.26, z));
      for (const px of [-0.28, 0.28]) this.roofGeo.push(P(new CylinderGeometry(0.11, 0.14, 0.5, 10), x + px, b.h + 2.55, z));
    }
    // upper-floor windows on the front and back
    const floors = Math.max(1, Math.floor((b.h - groundH - 1.2) / 3.1));
    const cols = Math.max(2, Math.floor(W / 2.5));
    for (const side of [1, -1]) {
      const z = side * (D / 2);
      const ry = side > 0 ? 0 : Math.PI;
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
        const x = (-W / 2 + (c + 0.5) * (W / cols)) * side;
        const y = groundH + 1.55 + f * 3.1;
        this.window(P, x, y, z, side, ry, f === 0 && side > 0 && r() < 0.5);
      }
      if (side < 0 || !b.shop) {
        // plain ground floor: door and two windows
        for (let c = 0; c < cols; c++) {
          const x = (-W / 2 + (c + 0.5) * (W / cols)) * side;
          if (c === Math.floor(cols / 2)) this.door(P, x, z, side, ry);
          else this.window(P, x, 1.9, z, side, ry, false);
        }
      }
    }
    if (b.shop) this.shopfront(P, M, W, D, b.shop, rot);
    // collision and landing spot
    const hw = (b.face % 2 ? D : W) / 2 + 0.3, hd = (b.face % 2 ? W : D) / 2 + 0.3;
    this.solid(b.place ?? `oldtown ${b.cx},${b.cz}`, b.cx - hw, G, b.cz - hd, b.cx + hw, G + b.h + 0.06, b.cz + hd);
    if (b.place) this.harbor.places[b.place] = new Vector3(b.cx, G + b.h + 0.06, b.cz);
  }

  private window(P: any, x: number, y: number, z: number, side: number, ry: number, balcony: boolean) {
    const o = side * 0.02;
    this.pushWin(P(new PlaneGeometry(1.05, 1.75), x, y, z + o, ry));
    // white-painted sash: frame and glazing bars
    for (const [w, h, dx, dy] of [[1.15, 0.07, 0, 0.88], [1.15, 0.07, 0, -0.88], [0.07, 1.8, -0.55, 0], [0.07, 1.8, 0.55, 0], [1.05, 0.06, 0, 0.05], [0.05, 1.7, 0, 0]]) {
      this.frameGeo.push(P(new BoxGeometry(w, h, 0.06), x + dx * side, y + dy, z + side * 0.04, ry));
    }
    // stone lintel and sill
    this.trimGeo.push(P(new BoxGeometry(1.5, 0.28, 0.16), x, y + 1.06, z + side * 0.07, ry));
    this.trimGeo.push(P(new BoxGeometry(1.4, 0.1, 0.26), x, y - 0.94, z + side * 0.12, ry));
    if (balcony) {
      this.ironGeo.push(P(new BoxGeometry(1.5, 0.05, 0.5), x, y - 0.95, z + side * 0.3, ry));
      this.ironGeo.push(P(new BoxGeometry(1.5, 0.04, 0.04), x, y - 0.1, z + side * 0.54, ry));
      for (let i = 0; i < 9; i++) this.ironGeo.push(P(new BoxGeometry(0.02, 0.85, 0.02), x - 0.7 + i * 0.175, y - 0.52, z + side * 0.54, ry));
      // window box with flowers
      this.darkGeo.push(P(new BoxGeometry(1.1, 0.2, 0.22), x, y - 0.78, z + side * 0.3, ry));
    }
  }

  private door(P: any, x: number, z: number, side: number, ry: number) {
    this.darkGeo.push(P(new BoxGeometry(1.1, 2.3, 0.08), x, 1.15, z + side * 0.02, ry));
    this.trimGeo.push(P(new BoxGeometry(1.5, 0.3, 0.2), x, 2.45, z + side * 0.08, ry));
    this.trimGeo.push(P(new BoxGeometry(1.5, 0.16, 0.5), x, 0.08, z + side * 0.25, ry));
    this.pushWin(P(new PlaneGeometry(0.9, 0.35), x, 2.78, z + side * 0.02, ry));
  }

  private shopfront(P: any, M: Matrix4, W: number, D: number, s: Shop, rot: number) {
    const z = D / 2;
    const list = this.shopGeo.get(s.paint) ?? [];
    this.shopGeo.set(s.paint, list);
    // painted timber frame: fascia, pilasters, stall riser
    list.push(P(new BoxGeometry(W - 0.4, 0.9, 0.22), 0, 3.6, z + 0.11));
    for (const x of [-W / 2 + 0.45, W / 2 - 0.45]) list.push(P(new BoxGeometry(0.4, 3.2, 0.24), x, 1.6, z + 0.12));
    list.push(P(new BoxGeometry(W - 1.3, 0.6, 0.16), 0.6, 0.3, z + 0.08));
    // big display window, a recessed door at one end
    const winW = W - 3.2;
    this.pushWin(P(new PlaneGeometry(winW, 2.4), 0.6, 1.85, z + 0.05), true);
    for (let i = 0; i <= 3; i++) list.push(P(new BoxGeometry(0.08, 2.4, 0.1), 0.6 - winW / 2 + (i * winW) / 3, 1.85, z + 0.1));
    list.push(P(new BoxGeometry(winW, 0.08, 0.1), 0.6, 2.4, z + 0.1));
    this.darkGeo.push(P(new BoxGeometry(1.1, 2.8, 0.06), -W / 2 + 1.35, 1.4, z + 0.01));
    this.pushWin(P(new PlaneGeometry(0.7, 1.4), -W / 2 + 1.35, 1.9, z + 0.05), true);
    // sign board
    const tex = signTexture(s.sign, s.paint, s.ink);
    const sm = new MeshStandardNodeMaterial({ roughness: 0.55 });
    sm.colorNode = texture(tex).rgb;
    const sign = new Mesh(new PlaneGeometry(W - 1.0, 0.7), sm);
    sign.applyMatrix4(new Matrix4().makeTranslation(0, 3.6, z + 0.225));
    sign.applyMatrix4(M);
    sign.castShadow = false;
    this.root.add(sign);
    if (s.awning) {
      const aw = awning(W - 1.2, 2.2, s.awning[0], s.awning[1]);
      aw.applyMatrix4(new Matrix4().makeRotationX(-Math.PI / 2 + 0.42).setPosition(0, 3.05, z + 0.95));
      aw.applyMatrix4(M);
      this.root.add(aw);
    }
    if (s.kind === 'pawn') {
      // three gilded balls on a wrought bracket over the door
      const gold = new MeshStandardNodeMaterial({ color: 0xc89b3c, roughness: 0.25, metalness: 1 });
      const g = new Group();
      const arm = new Mesh(new BoxGeometry(0.05, 0.05, 1.1), new MeshStandardNodeMaterial({ color: 0x151515, roughness: 0.5, metalness: 0.7 }));
      arm.position.set(0, 0, 0.55);
      g.add(arm);
      for (const [dx, dy] of [[-0.18, -0.45], [0.18, -0.45], [0, -0.75]]) {
        const b = new Mesh(new SphereGeometry(0.16, 20, 14), gold);
        b.position.set(dx, dy, 1.0);
        g.add(b);
        const st = new Mesh(new CylinderGeometry(0.008, 0.008, -dy, 4), arm.material);
        st.position.set(dx * 0.5, dy / 2, 1.0);
        g.add(st);
      }
      g.position.set(-W / 2 + 1.35, 4.5, z);
      g.applyMatrix4(M);
      this.root.add(g);
    }
    if (s.kind === 'cafe') {
      const c = new Vector3(0, 0, z + 4.5).applyMatrix4(M);
      this.cafe.copy(c);
    }
  }

  // ------------------------------------------------------------------ clock tower
  private clockTower() {
    const T = TOWER, s = 6.4, shaftH = 27;
    const bricks = this.brickGeo[1];
    bricks.push(worldUV(placed(new BoxGeometry(s, shaftH, s), [T.x, G + shaftH / 2, T.z]), 1 / 1.2));
    // corner pilasters and a rusticated stone base
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      bricks.push(worldUV(placed(new BoxGeometry(0.8, shaftH, 0.8), [T.x + dx * (s / 2 - 0.2), G + shaftH / 2, T.z + dz * (s / 2 - 0.2)]), 1 / 1.2));
    }
    const stone = this.trimGeo;
    stone.push(placed(new BoxGeometry(s + 0.8, 3.2, s + 0.8), [T.x, G + 1.6, T.z]));
    for (const y of [3.3, 11, 17.6, 24.2, shaftH]) stone.push(placed(new BoxGeometry(s + 0.5, 0.35, s + 0.5), [T.x, G + y, T.z]));
    // tall arched slit windows
    for (const f of [0, 1, 2, 3]) {
      const ry = (f * Math.PI) / 2;
      const nx = Math.sin(ry), nz = Math.cos(ry);
      for (const y of [7, 14]) {
        this.pushWin(placed(new PlaneGeometry(0.9, 2.6), [T.x + nx * (s / 2 + 0.02), G + y, T.z + nz * (s / 2 + 0.02)], [0, ry, 0]));
        stone.push(placed(new BoxGeometry(1.3, 0.25, 0.2), [T.x + nx * (s / 2 + 0.08), G + y + 1.4, T.z + nz * (s / 2 + 0.08)], [0, ry, 0]));
      }
    }
    // gallery on the harbour side: a stone balcony to land on, on corbels, with a low balustrade
    const gy = G + 17.8;
    stone.push(placed(new BoxGeometry(s + 2.4, 0.4, 3.4), [T.x, gy, T.z + s / 2 + 1.5]));
    for (const dx of [-3, -1.5, 0, 1.5, 3]) stone.push(placed(new BoxGeometry(0.4, 1.0, 2.6), [T.x + dx, gy - 0.7, T.z + s / 2 + 1.2]));
    stone.push(placed(new BoxGeometry(s + 2.4, 0.14, 0.26), [T.x, gy + 0.72, T.z + s / 2 + 3.07]));
    for (let i = 0; i <= 16; i++) stone.push(placed(new CylinderGeometry(0.07, 0.09, 0.5, 8), [T.x - (s + 2.2) / 2 + (i * (s + 2.2)) / 16, gy + 0.45, T.z + s / 2 + 3.07]));
    this.darkGeo.push(placed(new BoxGeometry(1.4, 2.6, 0.08), [T.x, gy + 1.5, T.z + s / 2 + 0.02]));
    this.solid('clock tower', T.x - s / 2 - 1.2, gy - 1.2, T.z + s / 2, T.x + s / 2 + 1.2, gy + 0.2, T.z + s / 2 + 3.2);
    this.harbor.places['clock tower'] = new Vector3(T.x, gy + 0.2, T.z + s / 2 + 1.8);
    // clock faces on all four sides, with hands that show the game time
    const faceTex = clockFaceTexture();
    const fm = new MeshStandardNodeMaterial({ roughness: 0.4 });
    fm.colorNode = texture(faceTex).rgb;
    fm.emissiveNode = texture(faceTex).rgb.mul(this.harbor.uNight).mul(0.9);
    const handM = new MeshStandardNodeMaterial({ color: 0x111111, roughness: 0.35, metalness: 0.6 });
    const bezel = new MeshStandardNodeMaterial({ color: 0xb08a3a, roughness: 0.3, metalness: 1 });
    for (const f of [0, 1, 2, 3]) {
      const ry = (f * Math.PI) / 2;
      const g = new Group();
      g.position.set(T.x + Math.sin(ry) * (s / 2 + 0.12), G + 21, T.z + Math.cos(ry) * (s / 2 + 0.12));
      g.rotation.y = ry;
      const face = new Mesh(new CylinderGeometry(1.7, 1.7, 0.1, 48), fm);
      face.rotation.x = Math.PI / 2;
      g.add(face);
      const ring = new Mesh(new TorusGeometry(1.75, 0.09, 10, 48), bezel);
      g.add(ring);
      const hour = new Group(), minute = new Group();
      const hh = new Mesh(new BoxGeometry(0.12, 0.95, 0.04), handM); hh.position.y = 0.38; hour.add(hh);
      const mh = new Mesh(new BoxGeometry(0.08, 1.4, 0.04), handM); mh.position.y = 0.6; minute.add(mh);
      hour.position.z = 0.09; minute.position.z = 0.12;
      g.add(hour, minute);
      const hub = new Mesh(new CylinderGeometry(0.09, 0.09, 0.1, 12), bezel); hub.rotation.x = Math.PI / 2; hub.position.z = 0.14; g.add(hub);
      this.root.add(g);
      this.hands.push({ hour, minute });
    }
    // open belfry: four piers carrying the spire, a bell inside
    const by = G + shaftH;
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      bricks.push(worldUV(placed(new BoxGeometry(1.2, 4.2, 1.2), [T.x + dx * (s / 2 - 0.6), by + 2.1, T.z + dz * (s / 2 - 0.6)]), 1 / 1.2));
    }
    stone.push(placed(new BoxGeometry(s + 0.6, 0.5, s + 0.6), [T.x, by + 4.45, T.z]));
    const bell = new Mesh(new LatheGeometry([new Vector2(0, 0.9), new Vector2(0.35, 0.85), new Vector2(0.5, 0.4), new Vector2(0.75, -0.2), new Vector2(0.85, -0.35), new Vector2(0.8, -0.38)], 28),
      new MeshStandardNodeMaterial({ color: 0x6b5a2e, roughness: 0.35, metalness: 1, side: DoubleSide }));
    bell.position.set(T.x, by + 2.3, T.z);
    this.root.add(bell);
    // verdigris copper spire and a weathervane
    const cu = new MeshStandardNodeMaterial({ roughness: 0.55, metalness: 0.3 });
    cu.colorNode = mix(vec3(0.24, 0.42, 0.36), vec3(0.42, 0.6, 0.52), mx_noise_float(positionWorld.mul(1.6)).mul(0.5).add(0.5)).mul(mix(float(0.8), float(1.05), smoothstep(-0.2, 0.6, normalWorld.y)));
    const spire = new Mesh(new ConeGeometry(s * 0.62, 8.5, 4, 1), cu);
    spire.rotation.y = Math.PI / 4;
    spire.position.set(T.x, by + 4.7 + 4.25, T.z);
    this.root.add(spire);
    const vane = new Group();
    const iron = new MeshStandardNodeMaterial({ color: 0x1a1a1a, roughness: 0.5, metalness: 0.8 });
    const rod = new Mesh(new CylinderGeometry(0.04, 0.04, 2.2, 6), iron); rod.position.y = 1.1; vane.add(rod);
    const arrow = new Mesh(new BoxGeometry(0.04, 0.3, 1.6), iron); arrow.position.y = 1.7; vane.add(arrow);
    const ball = new Mesh(new SphereGeometry(0.16, 16, 10), new MeshStandardNodeMaterial({ color: 0xc89b3c, roughness: 0.25, metalness: 1 })); ball.position.y = 1.1; vane.add(ball);
    vane.position.set(T.x, by + 4.7 + 8.5, T.z);
    vane.rotation.y = 0.6;
    this.root.add(vane);
    this.solid('clock tower shaft', T.x - s / 2 - 0.4, G, T.z - s / 2 - 0.4, T.x + s / 2 + 0.4, by + 13, T.z + s / 2 + 0.4, false);
  }

  // ------------------------------------------------------------------ fountain
  private fountain() {
    const c = SQUARE;
    const stone = makePBR(Tex.stone(), { repeat: [1, 1], tint: 0xe6dccb, porosity: 0.4 });
    const basinProfile = [new Vector2(0, 0), new Vector2(3.6, 0), new Vector2(3.6, 0.55), new Vector2(3.85, 0.6), new Vector2(3.85, 0.72), new Vector2(3.3, 0.72), new Vector2(3.3, 0.35), new Vector2(0, 0.35)];
    const basin = new Mesh(worldUV(new LatheGeometry(basinProfile, 64), 0.6), stone);
    basin.position.set(c.x, G + 0.1, c.z);
    this.root.add(basin);
    const ped = [new Vector2(0, 0), new Vector2(0.55, 0), new Vector2(0.45, 0.3), new Vector2(0.3, 0.5), new Vector2(0.28, 1.6), new Vector2(0.4, 1.75),
      new Vector2(1.5, 1.85), new Vector2(1.6, 2.05), new Vector2(1.45, 2.1), new Vector2(0.25, 2.05), new Vector2(0.2, 2.6), new Vector2(0.32, 2.75), new Vector2(0.12, 3.0), new Vector2(0, 3.05)];
    const p = new Mesh(worldUV(new LatheGeometry(ped, 40), 0.6), stone);
    p.position.set(c.x, G + 0.45, c.z);
    this.root.add(p);
    // water: a dark, glassy surface that ripples a little
    const wm = new MeshStandardNodeMaterial({ roughness: 0.22, metalness: 0 });
    wm.colorNode = vec3(0.02, 0.035, 0.035);
    wm.envMapIntensity = 0.35;
    const rip = sin(positionWorld.x.mul(5).add(positionWorld.z.mul(3)).add(time.mul(2.4))).mul(0.5).add(sin(positionWorld.z.mul(6).sub(time.mul(3))).mul(0.5));
    void rip; // (a hand-made normal here was in the wrong space and lit the pool up like a mirror)
    const water = new Mesh(new CylinderGeometry(3.32, 3.32, 0.05, 48), wm);
    water.position.set(c.x, G + 0.66, c.z);
    water.userData.noShadow = true;
    this.root.add(water);
    const upper = new Mesh(new CylinderGeometry(1.46, 1.46, 0.04, 32), wm);
    upper.position.set(c.x, G + 0.45 + 2.03, c.z);
    upper.userData.noShadow = true;
    this.root.add(upper);
    // falling sheets of water from the upper bowl
    const sheetM = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.08 });
    const streak = sin(uv().x.mul(90).add(sin(uv().x.mul(23)).mul(2))).mul(0.5).add(0.5).mul(sin(uv().y.mul(18).add(time.mul(9))).mul(0.25).add(0.75));
    sheetM.colorNode = vec3(0.55, 0.62, 0.64);
    sheetM.opacityNode = streak.mul(0.16).add(0.05).mul(smoothstep(0.0, 0.2, uv().y));
    const sheet = new Mesh(new CylinderGeometry(1.52, 1.9, 1.75, 48, 1, true), sheetM);
    sheet.position.set(c.x, G + 0.45 + 1.0, c.z);
    sheet.userData.noShadow = true;
    sheet.renderOrder = 3;
    this.root.add(sheet);
    // the jet: a column rising from the finial that breaks into spray over the upper bowl
    const jetM = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.1 });
    jetM.colorNode = vec3(0.6, 0.66, 0.68);
    jetM.opacityNode = sin(uv().y.mul(40).sub(time.mul(16))).mul(0.15).add(0.35).mul(smoothstep(1.0, 0.6, uv().y));
    const jet = new Mesh(new CylinderGeometry(0.03, 0.06, 1.1, 10, 1, true), jetM);
    jet.position.set(c.x, G + 0.45 + 3.55, c.z);
    jet.userData.noShadow = true;
    this.root.add(jet);
    const spray = new Mesh(new SphereGeometry(0.45, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), jetM);
    spray.scale.set(1, 0.7, 1);
    spray.position.set(c.x, G + 0.45 + 3.9, c.z);
    spray.userData.noShadow = true;
    this.root.add(spray);
    this.solid('fountain', c.x - 3.85, G, c.z - 3.85, c.x + 3.85, G + 0.82, c.z + 3.85);
    this.harbor.places['fountain'] = new Vector3(c.x, G + 0.82, c.z + 3.55);
  }

  // ------------------------------------------------------------------ trees
  private trees() {
    // London planes: a mottled trunk, a few limbs, and crowns built from thousands of
    // alpha-cut leaf cards around darker inner masses, so they read as foliage, not blobs.
    const bark = new MeshStandardNodeMaterial({ roughness: 0.8 });
    const bn = mx_noise_float(positionWorld.mul(vec3(3, 1.2, 3))).mul(0.5).add(0.5);
    const bn2 = mx_noise_float(positionWorld.mul(vec3(7, 2.5, 7))).mul(0.5).add(0.5);
    // plane-tree camouflage bark: olive-grey plates flaking to cream and khaki
    bark.colorNode = mix(mix(vec3(0.045, 0.045, 0.033), vec3(0.11, 0.105, 0.075), smoothstep(0.3, 0.6, bn)), vec3(0.2, 0.19, 0.13), smoothstep(0.62, 0.7, bn2).mul(0.7));
    const inner = new MeshStandardNodeMaterial({ roughness: 0.9 });
    inner.colorNode = mix(vec3(0.03, 0.05, 0.015), vec3(0.07, 0.1, 0.03), mx_noise_float(positionWorld.mul(3)).mul(0.5).add(0.5));
    const leafM = new MeshStandardNodeMaterial({ roughness: 0.85, side: DoubleSide });
    const lp = uv().sub(0.5);
    // a pointed lobed leaf in the card, cut out with alpha test
    const shape = lp.x.abs().mul(2.2).add(lp.y.add(0.1).mul(lp.y.add(0.1)).mul(2.6));
    leafM.opacityNode = smoothstep(0.62, 0.55, shape);
    leafM.alphaTest = 0.5;
    const ln = mx_noise_float(positionWorld.mul(0.9)).mul(0.5).add(0.5);
    const tipLight = smoothstep(-0.2, 0.9, normalWorld.y).mul(0.35).add(0.75);
    leafM.colorNode = mix(vec3(0.07, 0.12, 0.03), vec3(0.22, 0.3, 0.07), ln).mul(tipLight).mul(mix(float(0.85), float(1.15), h11(floor(positionWorld.x.mul(7)).add(floor(positionWorld.z.mul(7)).mul(13)))));
    const trunks: BufferGeometry[] = [], masses: BufferGeometry[] = [];
    const leaves: Matrix4[] = [];
    const spots = [[-16, -86], [16, -86], [-16, -114], [16, -114], [-8, -76], [8, -76]];
    const q = new Vector3();
    for (const [x, z] of spots) {
      const r = this.rnd;
      const h = 5.2 + r() * 1.5;
      const lean = new Vector3((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5);
      const top = new Vector3(x, G + h, z).add(lean);
      trunks.push(limb([new Vector3(x, G - 0.1, z), new Vector3(x + lean.x * 0.3, G + h * 0.45, z + lean.z * 0.3), top], 0.3, 0.17, 10));
      const nL = 4 + Math.floor(r() * 2);
      for (let i = 0; i < nL; i++) {
        const a = (i / nL) * Math.PI * 2 + r() * 0.8, len = 1.8 + r() * 1.4;
        const mid = top.clone().add(new Vector3(Math.cos(a) * len * 0.45, 0.6 + r() * 0.5, Math.sin(a) * len * 0.45));
        const end = top.clone().add(new Vector3(Math.cos(a + (r() - 0.5) * 0.6) * len, 1.4 + r() * 1.2, Math.sin(a + (r() - 0.5) * 0.6) * len));
        trunks.push(limb([top.clone().add(new Vector3(0, -0.4, 0)), mid, end], 0.13, 0.035, 7));
      }
      const clumps = 6 + Math.floor(r() * 3);
      for (let i = 0; i < clumps; i++) {
        const a = r() * Math.PI * 2, d = 0.6 + r() * 1.7;
        const R = 1.2 + r() * 0.8;
        const cx = x + lean.x + Math.cos(a) * d, cy = G + h + 0.9 + r() * 2.0, cz = z + lean.z + Math.sin(a) * d;
        const sx = 0.8 + r() * 0.5, sy = 0.6 + r() * 0.3, sz = 0.8 + r() * 0.5;
        masses.push(placed(new IcosahedronGeometry(R * 0.72, 2), [cx, cy, cz], [0, r() * 3, 0], [sx, sy, sz]));
        const n = Math.round((this.light ? 120 : 240) * R * R);
        for (let k = 0; k < n; k++) {
          const u = r() * 2 - 1, th = r() * Math.PI * 2, rr = Math.cbrt(0.55 + r() * 0.45) * R;
          q.set(Math.sqrt(1 - u * u) * Math.cos(th) * sx, u * sy, Math.sqrt(1 - u * u) * Math.sin(th) * sz);
          const pos = new Vector3(cx + q.x * rr, cy + q.y * rr, cz + q.z * rr);
          const m = new Matrix4().makeRotationFromEuler(new Euler(r() * 6.28, r() * 6.28, r() * 6.28));
          const sc = (this.light ? 0.34 : 0.26) + r() * 0.12;
          m.scale(new Vector3(sc, sc, sc)).setPosition(pos);
          leaves.push(m);
        }
      }
      this.solid('tree', x - 2.6, G, z - 2.6, x + 2.6, G + h + 3.6, z + 2.6, true);
    }
    this.root.add(new Mesh(merge(trunks), bark));
    this.root.add(new Mesh(merge(masses), inner));
    const leafGeo = new PlaneGeometry(1, 1);
    const im = new InstancedMesh(leafGeo, leafM, leaves.length);
    leaves.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = !this.light; im.receiveShadow = true;
    im.userData.noShadow = this.light;
    this.root.add(im);
  }

  // ------------------------------------------------------------------ café terrace
  private terrace() {
    const c = this.cafe; // in front of the café, on the square
    const iron = new MeshStandardNodeMaterial({ color: 0x1c2420, roughness: 0.45, metalness: 0.7 });
    const top = new MeshStandardNodeMaterial({ color: 0xd9d2c3, roughness: 0.35, metalness: 0.1 });
    const metal: BufferGeometry[] = [], tops: BufferGeometry[] = [];
    const cloth: { x: number; z: number }[] = [];
    for (const [dx, dz] of [[-1.5, -3.2], [-1.5, 0.2], [-1.5, 3.6], [1.6, -1.5], [1.6, 2.0]]) {
      const x = c.x + dx, z = c.z + dz;
      tops.push(placed(new CylinderGeometry(0.42, 0.42, 0.04, 24), [x, G + 0.76, z]));
      metal.push(placed(new CylinderGeometry(0.03, 0.03, 0.74, 8), [x, G + 0.38, z]));
      metal.push(placed(new CylinderGeometry(0.22, 0.25, 0.03, 16), [x, G + 0.02, z]));
      for (const a of [0.4, 2.6]) {
        const cx = x + Math.cos(a) * 0.7, cz = z + Math.sin(a) * 0.7;
        metal.push(placed(new CylinderGeometry(0.2, 0.2, 0.03, 16), [cx, G + 0.46, cz]));
        for (const [lx, lz] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) metal.push(placed(new CylinderGeometry(0.012, 0.012, 0.46, 5), [cx + lx, G + 0.23, cz + lz]));
        metal.push(placed(new BoxGeometry(0.34, 0.4, 0.02), [cx + Math.cos(a) * 0.18, G + 0.68, cz + Math.sin(a) * 0.18], [0, -a + Math.PI / 2, 0]));
      }
      cloth.push({ x, z });
    }
    this.root.add(new Mesh(merge(metal), iron));
    this.root.add(new Mesh(merge(tops), top));
    // parasols
    const pm = new MeshStandardNodeMaterial({ roughness: 0.85, side: DoubleSide });
    const ang = atan(positionLocal.x, positionLocal.z);
    pm.colorNode = mix(color(0x2f4f3e), color(0xefe6d2), smoothstep(-0.05, 0.05, sin(uv().x.mul(Math.PI * 8))));
    void ang;
    const poles: BufferGeometry[] = [], shades: BufferGeometry[] = [];
    for (const { x, z } of cloth) {
      poles.push(placed(new CylinderGeometry(0.025, 0.025, 2.4, 6), [x, G + 1.2, z]));
      shades.push(placed(new ConeGeometry(1.25, 0.45, 8, 1, true), [x, G + 2.45, z]));
    }
    this.root.add(new Mesh(merge(poles), iron));
    this.root.add(new Mesh(merge(shades), pm));
    this.harbor.places['cafe'] = new Vector3(c.x, G, c.z);
  }

  // ------------------------------------------------------------------ market stalls
  private stalls() {
    const wood = makePBR(Tex.deck(), { tint: 0xc9b48e, porosity: 0.6 });
    const crates: BufferGeometry[] = [];
    const produce: Record<number, BufferGeometry[]> = { 0xc0392b: [], 0xe6a23c: [], 0x6aa84f: [], 0x8e44ad: [] };
    const keys = Object.keys(produce).map(Number);
    const r = this.rnd;
    const skirts: BufferGeometry[] = [];
    const spots = [[-12, -92, 0x7a2e26, 0xf1e8d2], [-12, -101, 0x4d6a78, 0xece4d4], [-12, -110, 0x55693a, 0xf1e8d2]];
    for (const [x, z, a, b] of spots) {
      crates.push(placed(new BoxGeometry(1.0, 0.08, 3.2), [x, G + 0.9, z]));
      for (const [lx, lz] of [[-0.45, -1.5], [0.45, -1.5], [-0.45, 1.5], [0.45, 1.5]]) crates.push(placed(new BoxGeometry(0.07, 0.9, 0.07), [x + lx, G + 0.45, z + lz]));
      for (const lz of [-1.55, 1.55]) crates.push(placed(new BoxGeometry(0.07, 2.5, 0.07), [x - 0.5, G + 1.25, z + lz]));
      for (let i = 0; i < 4; i++) {
        const cz = z - 1.2 + i * 0.8;
        crates.push(placed(new BoxGeometry(0.6, 0.18, 0.6), [x + 0.1, G + 1.03, cz]));
        const pk = keys[(((i + Math.floor(z)) % keys.length) + keys.length) % keys.length];
        for (let k = 0; k < 9; k++) produce[pk].push(placed(new SphereGeometry(0.075, 10, 8), [x + 0.1 + (r() - 0.5) * 0.45, G + 1.16 + r() * 0.06, cz + (r() - 0.5) * 0.45]));
      }
      // a cloth skirt round the customer side and the ends: under the table is a hiding place
      skirts.push(placed(clothPanel(3.24, 0.84), [x + 0.52, G + 0.48, z], [0, Math.PI / 2, 0]));
      for (const sd of [-1, 1]) skirts.push(placed(clothPanel(1.0, 0.84), [x + 0.02, G + 0.48, z + sd * 1.62], [0, sd > 0 ? 0 : Math.PI, 0]));
      const aw = awning(3.4, 1.6, `#${a.toString(16).padStart(6, '0')}`, `#${b.toString(16).padStart(6, '0')}`);
      aw.rotation.set(-Math.PI / 2 + 0.35, Math.PI / 2, 0, 'YXZ');
      aw.position.set(x - 0.1, G + 2.3, z);
      this.root.add(aw);
    }
    this.root.add(new Mesh(merge(crates), wood));
    // linen with a woven check, hanging in soft folds, darker and damp at the hem
    const linen = new MeshStandardNodeMaterial({ roughness: 0.95, side: DoubleSide });
    const cu = positionWorld.z.add(positionWorld.x).mul(14), cv = positionWorld.y.mul(14);
    const check = smoothstep(0.42, 0.5, fract(cu).sub(0.5).abs()).add(smoothstep(0.42, 0.5, fract(cv).sub(0.5).abs())).mul(0.5);
    linen.colorNode = mix(color(0xd9cfb8), color(0x7c8a6a), check.mul(0.55)).mul(mx_noise_float(positionWorld.mul(40)).mul(0.08).add(0.95)).mul(smoothstep(G, G + 0.25, positionWorld.y).mul(0.25).add(0.75));
    const sk = new Mesh(merge(skirts), linen);
    sk.castShadow = sk.receiveShadow = true;
    this.root.add(sk);
    for (const k of keys) {
      const m = new MeshStandardNodeMaterial({ color: k, roughness: 0.4 });
      this.root.add(new Mesh(merge(produce[k]), m));
    }
  }

  // ------------------------------------------------------------------ benches, bollards, planters
  private furniture() {
    const wood = makePBR(Tex.deck(), { tint: 0xb99a72, porosity: 0.6 });
    const iron = new MeshStandardNodeMaterial({ color: 0x17191b, roughness: 0.45, metalness: 0.75 });
    const slats: BufferGeometry[] = [], frames: BufferGeometry[] = [], pots: BufferGeometry[] = [], shrubs: BufferGeometry[] = [];
    const bench = (x: number, z: number, ry: number) => {
      for (let i = 0; i < 4; i++) slats.push(placed(new BoxGeometry(1.8, 0.04, 0.09), [0, 0.46, -0.16 + i * 0.11], [0, 0, 0]).applyMatrix4(new Matrix4().makeRotationY(ry).setPosition(x, G, z)));
      for (let i = 0; i < 3; i++) slats.push(placed(new BoxGeometry(1.8, 0.09, 0.035), [0, 0.62 + i * 0.12, -0.26], [-0.18, 0, 0]).applyMatrix4(new Matrix4().makeRotationY(ry).setPosition(x, G, z)));
      for (const sx of [-0.8, 0.8]) {
        frames.push(placed(new BoxGeometry(0.05, 0.46, 0.06), [sx, 0.23, 0.18]).applyMatrix4(new Matrix4().makeRotationY(ry).setPosition(x, G, z)));
        frames.push(placed(new BoxGeometry(0.05, 0.92, 0.06), [sx, 0.46, -0.24], [-0.18, 0, 0]).applyMatrix4(new Matrix4().makeRotationY(ry).setPosition(x, G, z)));
        frames.push(placed(new BoxGeometry(0.05, 0.05, 0.5), [sx, 0.66, 0.0]).applyMatrix4(new Matrix4().makeRotationY(ry).setPosition(x, G, z)));
      }
    };
    for (const [x, z, ry] of [[-6, -88, 0], [6, -88, 0], [-6, -112, Math.PI], [6, -112, Math.PI], [-19, -97, Math.PI / 2], [-19, -104, Math.PI / 2]]) bench(x, z, ry);
    // cast-iron bollards closing the square to traffic along the harbour side
    for (let x = -20; x <= 20; x += 2.5) {
      if (Math.abs(x) < 4) continue;
      frames.push(placed(new CylinderGeometry(0.09, 0.12, 0.85, 12), [x, G + 0.43, -81.6]));
      frames.push(placed(new SphereGeometry(0.1, 12, 8), [x, G + 0.88, -81.6]));
      frames.push(placed(new TorusGeometry(0.115, 0.02, 6, 16), [x, G + 0.7, -81.6], [Math.PI / 2, 0, 0]));
    }
    // stone planters with clipped box shrubs at the square's corners
    for (const [x, z] of [[-20.5, -83.5], [20.5, -83.5], [-20.5, -116.5], [20.5, -116.5], [-3.5, -82], [3.5, -82]]) {
      pots.push(placed(new BoxGeometry(1.4, 0.7, 1.4), [x, G + 0.35, z]));
      pots.push(placed(new BoxGeometry(1.55, 0.1, 1.55), [x, G + 0.72, z]));
      const g = new IcosahedronGeometry(0.62, 3);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const f = 1 + 0.06 * Math.sin(p.getX(i) * 13 + x) * Math.sin(p.getY(i) * 11 + z); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.85, p.getZ(i) * f); }
      g.computeVertexNormals();
      shrubs.push(placed(g, [x, G + 1.15, z]));
    }
    this.root.add(new Mesh(merge(slats), wood));
    this.root.add(new Mesh(merge(frames), iron));
    const stone = makePBR(Tex.stone(), { repeat: [1, 1], porosity: 0.35 });
    stone.colorNode = stone.colorNode.mul(vec3(1.5, 1.42, 1.25));
    this.root.add(new Mesh(worldUV(merge(pots), 0.8), stone));
    const box = new MeshStandardNodeMaterial({ roughness: 0.8 });
    const bn = mx_noise_float(positionWorld.mul(14)).mul(0.5).add(0.5);
    box.colorNode = mix(vec3(0.03, 0.06, 0.02), vec3(0.1, 0.16, 0.04), bn).mul(smoothstep(-0.4, 0.8, normalWorld.y).mul(0.4).add(0.7));
    box.normalNode = normalWorld.add(vec3(bn.sub(0.5), 0, mx_noise_float(positionWorld.mul(17)).mul(0.5))).normalize();
    this.root.add(new Mesh(merge(shrubs), box));
  }

  // ------------------------------------------------------------------ lamps
  private lamps() {
    const iron = new MeshStandardNodeMaterial({ color: 0x14181a, roughness: 0.45, metalness: 0.8 });
    const g: BufferGeometry[] = [];
    const spots = LAMPS.slice(0, 7);
    for (const [x, z] of spots) {
      g.push(placed(new CylinderGeometry(0.12, 0.16, 0.6, 10), [x, G + 0.3, z]));
      g.push(placed(new CylinderGeometry(0.05, 0.07, 3.6, 8), [x, G + 2.2, z]));
      g.push(placed(new ConeGeometry(0.32, 0.3, 4), [x, G + 4.55, z], [0, Math.PI / 4, 0]));
      g.push(placed(new CylinderGeometry(0.14, 0.2, 0.1, 4), [x, G + 4.0, z], [0, Math.PI / 4, 0]));
      this.lampBulbs.push(placed(new CylinderGeometry(0.2, 0.15, 0.42, 4, 1), [x, G + 4.22, z], [0, Math.PI / 4, 0]));
      this.harbor.lamps.push({ pos: new Vector3(x, G + 4.2, z), light: null, bulb: null as any });
    }
    this.root.add(new Mesh(merge(g), iron));
    // two real lights on the square at night (cheap on phones)
    for (const [x, z] of [[-10, -100], [12, -96]]) {
      const l = new PointLight(0xffb070, 0, 24, 2);
      l.position.set(x, G + 4.4, z);
      this.root.add(l);
      this.harbor.lamps.push({ pos: l.position.clone(), light: l, bulb: null as any });
    }
  }

  /** Merge the per-material geometry lists into a handful of draw calls. */
  private flush() {
    const brickTints = [0xffffff, 0xd9b3a0, 0xb8a090];
    this.brickGeo.forEach((list, i) => {
      if (!list.length) return;
      const m = new Mesh(merge(list), this.lampGlow(makePBR(Tex.brick(), { repeat: [1, 1], porosity: 0.5, tint: brickTints[i] }), 0.7));
      this.root.add(m);
    });
    const trim = makePBR(Tex.stone(), { repeat: [1, 1], porosity: 0.35 });
    trim.colorNode = trim.colorNode.mul(vec3(1.62, 1.5, 1.28)); // warm sandstone dressings
    this.lampGlow(trim, 0.7);
    this.root.add(new Mesh(worldUV(merge(this.trimGeo), 0.6), trim));
    const frame = new MeshStandardNodeMaterial({ roughness: 0.5 });
    frame.colorNode = vec3(0.86, 0.85, 0.8).mul(float(1).sub(uWetness.mul(0.15)));
    this.root.add(new Mesh(merge(this.frameGeo), frame));
    const wins = new Mesh(merge(this.winGeo), this.windowMat());
    wins.userData.noShadow = true;
    this.root.add(wins);
    const tar = new MeshStandardNodeMaterial({ roughness: 0.85 });
    tar.colorNode = mix(vec3(0.07, 0.07, 0.075), vec3(0.13, 0.12, 0.11), mx_noise_float(positionWorld.mul(0.7)).mul(0.5).add(0.5));
    tar.roughnessNode = mix(float(0.9), float(0.2), uWetness);
    this.root.add(new Mesh(merge(this.roofGeo), tar));
    const dark = new MeshStandardNodeMaterial({ color: 0x1c1d1f, roughness: 0.6 });
    this.root.add(new Mesh(merge(this.darkGeo), dark));
    for (const [paint, list] of this.shopGeo) this.root.add(new Mesh(merge(list), makePBR(Tex.siding(paint), { repeat: [1, 1], porosity: 0.3 })));
    if (this.ironGeo.length) this.root.add(new Mesh(merge(this.ironGeo), new MeshStandardNodeMaterial({ color: 0x15171a, roughness: 0.5, metalness: 0.75 })));
    const bulb = new MeshStandardNodeMaterial({ roughness: 0.2, transparent: true, opacity: 0.9 });
    bulb.colorNode = vec3(0.85, 0.82, 0.7);
    bulb.emissiveNode = vec3(1.0, 0.66, 0.32).mul(this.harbor.uNight).mul(9);
    const bm = new Mesh(merge(this.lampBulbs), bulb);
    bm.userData.noShadow = true;
    this.root.add(bm);
  }

  // ------------------------------------------------------------------ the rest of the city
  private cityBeyond() {
    // Low-detail blocks so Old Town doesn't end at a cliff: more streets to the north and
    // sides, and Downtown's glass towers further out in the haze.
    const r = this.rnd;
    const near: BufferGeometry[] = [], towers: BufferGeometry[] = [], roofs: BufferGeometry[] = [];
    for (let i = 0; i < 90; i++) {
      const x = -150 + r() * 300, z = -150 - r() * 120;
      if (Math.abs(x) < 46 && z > -150) continue;
      const w = 10 + r() * 12, d = 10 + r() * 12, h = 8 + r() * 8;
      near.push(placed(new BoxGeometry(w, h, d), [x, G + h / 2, z]));
      roofs.push(placed(new BoxGeometry(w + 0.3, 0.5, d + 0.3), [x, G + h + 0.25, z]));
    }
    for (const sx of [-1, 1]) for (let i = 0; i < 14; i++) {
      const x = sx * (52 + r() * 50), z = -70 - r() * 80;
      const w = 10 + r() * 10, d = 10 + r() * 12, h = 8 + r() * 7;
      near.push(placed(new BoxGeometry(w, h, d), [x, G + h / 2, z]));
      roofs.push(placed(new BoxGeometry(w + 0.3, 0.5, d + 0.3), [x, G + h + 0.25, z]));
    }
    for (let i = 0; i < 22; i++) {
      const x = -420 + r() * 840, z = -900 - r() * 300;
      const w = 24 + r() * 26, h = 50 + Math.pow(r(), 1.5) * 130;
      towers.push(placed(new BoxGeometry(w, h, w * (0.7 + r() * 0.6)), [x, G + h / 2, z]));
    }
    const nm = new Mesh(worldUV(merge(near), 1 / 1.2), this.blockMaterial());
    this.root.add(nm);
    const glassy = new MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0.2 });
    const fl = positionWorld.y.mul(1 / 3.6).fract();
    const along = mix(positionWorld.x, positionWorld.z, normalWorldGeometry.x.abs()).mul(1 / 3).fract();
    const alongW = mix(positionWorld.x, positionWorld.z, normalWorldGeometry.x.abs());
    const hh = h11(floor(alongW.mul(1 / 12)).mul(7.3).add(floor(positionWorld.y.mul(1 / 7.2)).mul(31.1))); // big lit patches: single windows shimmer at 1 km
    const band = smoothstep(0.72, 0.78, fl); // spandrel between floors
    const mull = smoothstep(0.9, 0.95, along);
    const tint = h11(floor(positionWorld.x.mul(0.02)).add(floor(positionWorld.z.mul(0.02)).mul(5)));
    glassy.colorNode = mix(mix(vec3(0.09, 0.11, 0.13), vec3(0.16, 0.19, 0.2), tint), vec3(0.3, 0.3, 0.29), band.max(mull).mul(0.8));
    glassy.emissiveNode = vec3(1.0, 0.8, 0.55).mul(smoothstep(0.6, 0.7, hh)).mul(this.harbor.uNight).mul(0.55);
    const tm = new Mesh(merge(towers), glassy);
    tm.userData.noShadow = true;
    this.root.add(tm);
    const rm = new Mesh(merge(roofs), new MeshStandardNodeMaterial({ color: 0x2a2826, roughness: 0.9 }));
    this.root.add(rm);
    // big buildings are walls for flight
    for (const g of [...near]) {
      g.computeBoundingBox();
      const b = g.boundingBox!;
      this.harbor.solids.push({ name: 'city block', land: true, min: b.min.clone(), max: b.max.clone().setY(b.max.y + 0.5) });
    }
  }

  /** Brick with a painted-on grid of sash windows: cheap detail for the far blocks. */
  private blockMaterial() {
    const m = makePBR(Tex.brick(), { repeat: [1, 1], porosity: 0.5, tint: 0xc8a898 });
    // each block gets its own facade: red brick, brown brick, cream render, grey render, dark stock brick
    const bid = h11(floor(positionWorld.x.mul(1 / 11)).mul(3.1).add(floor(positionWorld.z.mul(1 / 11)).mul(17.7)));
    const tintA = mix(vec3(1.0, 0.95, 0.9), vec3(0.62, 0.5, 0.42), smoothstep(0.2, 0.25, bid));
    const render = mix(vec3(0.55, 0.5, 0.42), vec3(0.36, 0.37, 0.38), smoothstep(0.85, 0.9, bid));
    const base = mix(m.colorNode.mul(tintA), render.mul(mx_noise_float(positionWorld.mul(0.6)).mul(0.08).add(0.95)), smoothstep(0.62, 0.66, bid));
    const along = mix(positionWorld.x, positionWorld.z, normalWorldGeometry.x.abs());
    const u = along.mul(1 / 2.6).fract(), v = positionWorld.y.sub(G).mul(1 / 3.1).fract();
    const side = float(1).sub(smoothstep(0.4, 0.6, normalWorldGeometry.y.abs()));
    const win = smoothstep(0.24, 0.36, u).mul(smoothstep(0.76, 0.64, u)).mul(smoothstep(0.26, 0.38, v)).mul(smoothstep(0.92, 0.8, v)).mul(side).mul(smoothstep(G + 1.2, G + 1.6, positionWorld.y));
    const sill = smoothstep(0.27, 0.3, u).mul(smoothstep(0.73, 0.7, u)).mul(smoothstep(0.24, 0.26, v)).mul(smoothstep(0.31, 0.29, v)).mul(side);
    // whole floors of a block light up together (no per-pixel hash: it shimmers at distance)
    const fl = floor(positionWorld.y.sub(G).mul(1 / 3.1));
    const blk = floor(positionWorld.x.mul(1 / 9)).add(floor(positionWorld.z.mul(1 / 9)).mul(17));
    const lit = smoothstep(0.64, 0.68, fract(sin(fl.mul(3.7).add(blk.mul(0.61))).mul(4375.85)));
    m.colorNode = mix(base, vec3(0.03, 0.035, 0.04), win.mul(0.85));
    void sill;
    m.emissiveNode = vec3(1.0, 0.6, 0.28).mul(win).mul(lit).mul(this.harbor.uNight).mul(0.5);
    m.roughnessNode = mix(m.roughnessNode, float(0.1), win);
    return m;
  }

  // ------------------------------------------------------------------ per frame
  update(hour: number) {
    const h = ((hour % 12) + 12) % 12;
    for (const k of this.hands) {
      k.hour.rotation.z = -(h / 12) * Math.PI * 2;
      k.minute.rotation.z = -((hour % 1) * Math.PI * 2);
    }
  }
}

// ------------------------------------------------------------------ helpers
/** A tapered, curving branch along a few points (radius r0 at the base to r1 at the tip). */
function limb(pts: Vector3[], r0: number, r1: number, radial: number) {
  const curve = new CatmullRomCurve3(pts);
  const seg = 10;
  const g = new TubeGeometry(curve, seg, 1, radial, false);
  const p = g.attributes.position;
  const ring = radial + 1;
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), rr = r0 + (r1 - r0) * Math.pow(i / seg, 0.8);
    for (let j = 0; j < ring; j++) {
      const k = i * ring + j;
      p.setXYZ(k, c.x + (p.getX(k) - c.x) * rr, c.y + (p.getY(k) - c.y) * rr, c.z + (p.getZ(k) - c.z) * rr);
    }
  }
  g.computeVertexNormals();
  return g;
}

function signTexture(text: string, paint: number, ink: string) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 128;
  const k = c.getContext('2d')!;
  k.fillStyle = `#${paint.toString(16).padStart(6, '0')}`; k.fillRect(0, 0, 1024, 128);
  k.strokeStyle = ink; k.globalAlpha = 0.7; k.lineWidth = 5; k.strokeRect(14, 14, 996, 100); k.globalAlpha = 1;
  let fs = 78;
  k.font = `bold ${fs}px Georgia, serif`;
  while (k.measureText(text).width > 900 && fs > 30) { fs -= 2; k.font = `bold ${fs}px Georgia, serif`; }
  k.fillStyle = 'rgba(0,0,0,0.35)'; k.textAlign = 'center'; k.textBaseline = 'middle';
  k.fillText(text, 514, 68);
  k.fillStyle = ink; k.fillText(text, 512, 66);
  for (let i = 0; i < 2200; i++) { k.fillStyle = `rgba(0,0,0,${Math.random() * 0.18})`; k.fillRect(Math.random() * 1024, Math.random() * 128, 2, 2); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
}

function clockFaceTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const k = c.getContext('2d')!;
  const g = k.createRadialGradient(256, 256, 40, 256, 256, 256);
  g.addColorStop(0, '#f4ecd8'); g.addColorStop(1, '#e0d3b4');
  k.fillStyle = g; k.fillRect(0, 0, 512, 512);
  k.strokeStyle = '#1b1b1b'; k.lineWidth = 10; k.beginPath(); k.arc(256, 256, 240, 0, Math.PI * 2); k.stroke();
  k.lineWidth = 3; k.beginPath(); k.arc(256, 256, 186, 0, Math.PI * 2); k.stroke();
  const R = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  k.fillStyle = '#1b1b1b'; k.font = 'bold 44px Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.save(); k.translate(256 + Math.sin(a) * 210, 256 - Math.cos(a) * 210); k.rotate(a); k.fillText(R[i], 0, 0); k.restore();
  }
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2, r0 = i % 5 ? 178 : 168;
    k.lineWidth = i % 5 ? 2 : 5;
    k.beginPath(); k.moveTo(256 + Math.sin(a) * r0, 256 - Math.cos(a) * r0); k.lineTo(256 + Math.sin(a) * 186, 256 - Math.cos(a) * 186); k.stroke();
  }
  for (let i = 0; i < 3000; i++) { k.fillStyle = `rgba(80,60,30,${Math.random() * 0.08})`; k.fillRect(Math.random() * 512, Math.random() * 512, 3, 3); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  t.center.set(0.5, 0.5);
  t.rotation = Math.PI / 2; // the face cylinder's cap UVs put XII at three o'clock
  return t;
}

/** A striped canvas awning with a slight sag and a scalloped valance. */
/** A hanging cloth in soft vertical folds, more swing toward the hem. */
function clothPanel(w: number, h: number) {
  const g = new PlaneGeometry(w, h, Math.round(w * 24), 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), k = 0.5 - y / h; // 0 at the top, 1 at the hem
    p.setZ(i, Math.sin(x * 23) * 0.012 * (0.4 + k) + Math.sin(x * 7.3) * 0.008 * k);
  }
  g.computeVertexNormals();
  return g;
}

function awning(w: number, depth: number, a: string, b: string) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const k = c.getContext('2d')!;
  const n = Math.max(6, Math.round(w / 0.45));
  for (let i = 0; i < n; i++) { k.fillStyle = i % 2 ? b : a; k.fillRect((i * 512) / n, 0, 512 / n + 1, 128); }
  for (let i = 0; i < 1800; i++) { k.fillStyle = `rgba(0,0,0,${Math.random() * 0.1})`; k.fillRect(Math.random() * 512, Math.random() * 128, 2, 2); }
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
  const m = new MeshStandardNodeMaterial({ roughness: 0.85, side: DoubleSide });
  m.colorNode = texture(t).rgb.mul(float(1).sub(uWetness.mul(0.3)));
  const g = new PlaneGeometry(w, depth, 16, 6);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getY(i) / depth + 0.5) * Math.PI) * 0.1 - Math.pow(p.getX(i) / (w / 2), 2) * 0.03);
  g.computeVertexNormals();
  const mesh = new Mesh(g, m);
  // valance: a short hanging strip at the front edge
  const vg = new PlaneGeometry(w, 0.32, 16, 1);
  const vm = new Mesh(vg, m);
  vm.position.set(0, -depth / 2, -0.16);
  vm.rotation.x = Math.PI / 2 - 0.42;
  mesh.add(vm);
  mesh.castShadow = true;
  return mesh;
}
