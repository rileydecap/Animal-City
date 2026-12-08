// Pelican village v1 on the old pier: grows with the Nest upgrade.
// Tier 0: one sad nest (built by Harbor). 1: a proper nest + the Pelican Air sign.
// 2: a launch deck at the end of the pier. 3: a little smokehouse (free stamina).
import {
  Group, Mesh, BoxGeometry, CylinderGeometry, CanvasTexture, SRGBColorSpace, MeshStandardNodeMaterial, Vector3, TorusGeometry, ConeGeometry, PointLight, PlaneGeometry, DoubleSide, Shape, ShapeGeometry, Vector2, CatmullRomCurve3, TubeGeometry,
} from 'three/webgpu';
import { texture, vec3, mix, step, fract, uv, positionLocal, sin, time } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { makePBR, Tex } from '../render/materials';

/**
 * Bake a built piece's static meshes into one mesh per material (QA: the crew nests
 * alone were 222 shadow-casting draws). Lights and anything non-mesh are kept as is.
 */
function mergeByMaterial(g: Group): Group {
  g.updateMatrixWorld(true);
  const inv = g.matrixWorld.clone().invert();
  const by = new Map<any, any[]>();
  const meshes: Mesh[] = [];
  g.traverse((o: any) => { if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) meshes.push(o); });
  for (const m of meshes) {
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k);
    if (!geo.attributes.uv) continue;
    geo.applyMatrix4(m.matrixWorld.clone().premultiply(inv));
    (by.get(m.material) ?? by.set(m.material, []).get(m.material)!).push({ geo, m });
  }
  for (const [mat, list] of by) {
    if (list.length < 2) continue;
    const merged = mergeGeometries(list.map((x: any) => x.geo), false);
    if (!merged) continue;
    for (const { m } of list) m.removeFromParent();
    g.add(new Mesh(merged, mat));
  }
  return g;
}
import { DECK_Y, QUAY_Z, type Harbor, type Solid } from './harbor';

export class Village {
  readonly root = new Group();
  private tiers: Group[] = [new Group(), new Group(), new Group(), new Group(), new Group(), new Group()];
  private bigBuilt = [false, false];
  private bigSolids: Solid[] = [];
  readonly home = new Vector3(24.4, DECK_Y + 0.04, QUAY_Z + 4);
  private deckSolid: Solid;

  constructor(private harbor: Harbor) {
    this.tiers.forEach((g) => this.root.add(g));
    const wood = makePBR(Tex.deck(), { repeat: [1, 1], tint: 0xb8a586, porosity: 0.6 });
    const post = makePBR(Tex.piling(), { tint: 0xa89a82 });

    // --- tier 1: bigger nest ring + sign
    const nest = new Group();
    const twig = new MeshStandardNodeMaterial({ color: 0x6b5537, roughness: 0.95 });
    for (let i = 0; i < 26; i++) {
      const t = new Mesh(new TorusGeometry(0.42 + Math.random() * 0.12, 0.035, 6, 20), twig);
      t.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, Math.random() * 6);
      t.position.y = 0.06 + Math.random() * 0.12;
      t.scale.set(1, 1, 0.6);
      nest.add(t);
    }
    nest.position.set(this.home.x - 0.4, DECK_Y + 0.04, this.home.z + 2.2);
    this.tiers[1].add(nest);
    const signTex = (() => {
      const c = document.createElement('canvas'); c.width = 512; c.height = 160;
      const k = c.getContext('2d')!;
      k.fillStyle = '#e9dcc0'; k.fillRect(0, 0, 512, 160);
      k.fillStyle = '#c4581d'; k.fillRect(0, 0, 512, 18); k.fillRect(0, 142, 512, 18);
      k.fillStyle = '#1d3a4f'; k.font = 'bold 76px Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
      k.fillText('PELICAN AIR', 256, 82);
      for (let i = 0; i < 1500; i++) { k.fillStyle = `rgba(60,40,20,${Math.random() * 0.18})`; k.fillRect(Math.random() * 512, Math.random() * 160, 2, 2); }
      const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8; return t;
    })();
    const sm = new MeshStandardNodeMaterial({ roughness: 0.7 });
    sm.colorNode = texture(signTex).rgb;
    const sign = new Mesh(new BoxGeometry(2.0, 0.62, 0.06), [wood, wood, wood, wood, sm, sm]);
    sign.position.set(this.home.x + 1.25, DECK_Y + 1.8, this.home.z - 1.2);
    sign.rotation.y = -Math.PI / 2 + 0.25;
    this.tiers[1].add(sign);
    for (const dz of [-0.8, 0.8]) {
      const p = new Mesh(new CylinderGeometry(0.06, 0.07, 1.9, 8), post);
      p.position.set(sign.position.x + Math.sin(sign.rotation.y) * dz * 0, DECK_Y + 0.95, sign.position.z + dz * Math.cos(0.25));
      p.position.x += dz * Math.sin(0.25);
      this.tiers[1].add(p);
    }

    // --- tier 2: launch deck at the end of the old pier
    const dz = QUAY_Z + 27;
    const deck = new Mesh(new BoxGeometry(3.6, 0.14, 3.2), wood);
    deck.position.set(24, DECK_Y + 1.3, dz);
    this.tiers[2].add(deck);
    for (const [x, z] of [[-1.6, -1.4], [1.6, -1.4], [-1.6, 1.4], [1.6, 1.4]]) {
      const p = new Mesh(new CylinderGeometry(0.09, 0.1, 1.3, 8), post);
      p.position.set(24 + x, DECK_Y + 0.65, dz + z);
      this.tiers[2].add(p);
    }
    const rail = new Mesh(new BoxGeometry(3.6, 0.06, 0.06), wood);
    rail.position.set(24, DECK_Y + 1.9, dz - 1.55);
    this.tiers[2].add(rail);
    this.deckSolid = { name: 'launch deck', land: true, min: new Vector3(22.2, DECK_Y, dz - 1.6), max: new Vector3(25.8, DECK_Y + 1.37, dz + 1.6) };

    // --- tier 3: smokehouse shed
    const shed = new Group();
    const walls = new Mesh(new BoxGeometry(1.6, 1.4, 1.4), makePBR(Tex.siding(0x6d5a48), { repeat: [1, 1], porosity: 0.5 }));
    walls.position.y = 0.7;
    shed.add(walls);
    const roof = new Mesh(new ConeGeometry(1.25, 0.7, 4), makePBR(Tex.corrugated(), { repeat: [0.4, 0.4], metalness: 0.5 }));
    roof.position.y = 1.75; roof.rotation.y = Math.PI / 4;
    shed.add(roof);
    const pipe = new Mesh(new CylinderGeometry(0.08, 0.08, 0.9, 8), new MeshStandardNodeMaterial({ color: 0x2b2a28, roughness: 0.5, metalness: 0.6 }));
    pipe.position.set(0.4, 2.0, 0.2);
    shed.add(pipe);
    shed.position.set(24.6, DECK_Y + 0.04, QUAY_Z + 9);
    this.tiers[3].add(shed);

    this.root.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  }

  private built: Record<string, any> = {};
  private lookoutSolid: Solid | null = null;
  /** Village pieces built from materials: pier lanterns, crew nests, the lookout tower. */
  setBuilds(b: Record<string, number>) {
    const wood = () => makePBR(Tex.deck(), { repeat: [1, 1], tint: 0xb8a586, porosity: 0.6 });
    const make: Record<string, () => Group> = {
      lanterns: () => {
        // ship's lanterns on posts down both sides, rope swagged between them
        const g = new Group();
        const iron = new MeshStandardNodeMaterial({ color: 0x23201d, roughness: 0.55, metalness: 0.6 });
        const post = wood();
        const ropeM = new MeshStandardNodeMaterial({ color: 0x8a7655, roughness: 0.95 });
        const glow = new MeshStandardNodeMaterial({ roughness: 0.15, transparent: true, opacity: 0.85 });
        glow.colorNode = vec3(0.75, 0.62, 0.42);
        glow.emissiveNode = vec3(1.0, 0.58, 0.22).mul(this.harbor.uNight).mul(9);
        const tops: Vector3[][] = [[], []];
        for (let i = 0; i < 6; i++) {
          const side = i % 2 ? 1 : -1, z = QUAY_Z + 2 + i * 4.4, x = 24 + side * 1.5;
          const p = new Mesh(new CylinderGeometry(0.06, 0.07, 1.9, 7), post); p.position.set(x, DECK_Y + 0.95, z); p.rotation.z = side * 0.03; g.add(p);
          const arm = new Mesh(new BoxGeometry(0.42, 0.05, 0.05), iron); arm.position.set(x - side * 0.18, DECK_Y + 1.82, z); g.add(arm);
          const lx = x - side * 0.34, ly = DECK_Y + 1.5;
          const hook = new Mesh(new CylinderGeometry(0.008, 0.008, 0.2, 4), iron); hook.position.set(lx, ly + 0.24, z); g.add(hook);
          const glass = new Mesh(new CylinderGeometry(0.075, 0.075, 0.2, 8), glow); glass.position.set(lx, ly, z); g.add(glass);
          for (const [dy, r, h] of [[0.12, 0.1, 0.03], [-0.115, 0.095, 0.03]] as const) { const c = new Mesh(new CylinderGeometry(r, r, h, 8), iron); c.position.set(lx, ly + dy, z); g.add(c); }
          const cap = new Mesh(new ConeGeometry(0.11, 0.09, 8), iron); cap.position.set(lx, ly + 0.18, z); g.add(cap);
          for (let k = 0; k < 4; k++) { const bar = new Mesh(new BoxGeometry(0.012, 0.22, 0.012), iron); const a = k * Math.PI / 2 + Math.PI / 4; bar.position.set(lx + Math.cos(a) * 0.08, ly, z + Math.sin(a) * 0.08); g.add(bar); }
          tops[side > 0 ? 1 : 0].push(new Vector3(x, DECK_Y + 1.78, z));
        }
        // sagging rope between posts on each side
        for (const row of tops) for (let i = 0; i + 1 < row.length; i++) {
          const a = row[i], b = row[i + 1], mid = a.clone().lerp(b, 0.5).setY(a.y - 0.45);
          const c = new CatmullRomCurve3([a, a.clone().lerp(mid, 0.5).setY(a.y - 0.32), mid, b.clone().lerp(mid, 0.5).setY(a.y - 0.32), b]);
          g.add(new Mesh(new TubeGeometry(c, 16, 0.014, 4), ropeM));
        }
        // two real lights so the pier is actually lit at night
        for (const z of [QUAY_Z + 7, QUAY_Z + 18]) {
          const l = new PointLight(0xffa860, 0, 14, 2);
          l.position.set(24, DECK_Y + 1.6, z);
          g.add(l);
          this.harbor.lamps.push({ pos: l.position.clone(), light: l, bulb: null as any });
        }
        return g;
      },
      crewnests: () => {
        // woven bowls of sticks with soft lining, like the home nest
        const g = new Group();
        const twig = new MeshStandardNodeMaterial({ color: 0x6b5537, roughness: 0.95 });
        const twig2 = new MeshStandardNodeMaterial({ color: 0x8a7350, roughness: 0.95 });
        const lining = new MeshStandardNodeMaterial({ color: 0xb9a888, roughness: 1 });
        const stick = new CylinderGeometry(0.014, 0.02, 1, 4);
        for (const [x, z] of [[22.95, QUAY_Z + 12.8], [22.95, QUAY_Z + 15], [22.95, QUAY_Z + 17.2]]) {
          for (let i = 0; i < 70; i++) {
            const a = Math.random() * Math.PI * 2, ring = 0.28 + Math.random() * 0.2, len = 0.4 + Math.random() * 0.4;
            const t = new Mesh(stick, Math.random() < 0.5 ? twig : twig2);
            t.scale.y = len;
            t.position.set(x + Math.cos(a) * ring, DECK_Y + 0.05 + (ring - 0.28) * 0.6 + Math.random() * 0.05, z + Math.sin(a) * ring * 0.9);
            // lie tangent to the rim, tilted up the bowl wall
            t.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * 0.5, 0, 0);
            t.rotateOnWorldAxis(new Vector3(0, 1, 0), -a + (Math.random() - 0.5) * 0.6);
            t.rotateZ((ring - 0.3) * 1.2);
            g.add(t);
          }
          const bed = new Mesh(new CylinderGeometry(0.3, 0.22, 0.08, 12), lining); bed.position.set(x, DECK_Y + 0.08, z); g.add(bed);
          for (let k = 0; k < 4; k++) { const t = new Mesh(stick, twig); t.scale.y = 0.5; t.position.set(x + (Math.random() - 0.5) * 1.4, DECK_Y + 0.05, z + (Math.random() - 0.5) * 1.2); t.rotation.set(Math.PI / 2, 0, Math.random() * 6); g.add(t); }
        }
        return g;
      },
      lookout: () => {
        // stands in the water beside the pier on pilings, with a ladder up from the deck
        const g = new Group();
        const w = wood();
        const H = 6.5, x = 26.9, z = QUAY_Z + 20, base = -3;
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const p = new Mesh(new CylinderGeometry(0.1, 0.13, H - base, 8), w); p.position.set(x + dx * 0.95, (H + base) / 2 + DECK_Y, z + dz * 0.95); g.add(p);
        }
        for (const y of [0.4, 2.5, 4.5]) for (const r of [0, Math.PI / 2]) for (const o of [-0.95, 0.95]) {
          const bm = new Mesh(new BoxGeometry(2.0, 0.1, 0.06), w);
          bm.position.set(x + (r ? o : 0), DECK_Y + y, z + (r ? 0 : o)); bm.rotation.y = r; g.add(bm);
        }
        for (const o of [-0.95, 0.95]) { // diagonal braces
          const br = new Mesh(new BoxGeometry(0.06, 0.08, 2.9), w); br.position.set(x + o, DECK_Y + 1.45, z); br.rotation.x = Math.atan2(2.1, 1.9); g.add(br);
        }
        const deck = new Mesh(new BoxGeometry(2.5, 0.14, 2.5), w); deck.position.set(x, DECK_Y + H, z); g.add(deck);
        for (const [dx, dz, r] of [[0, -1.2, 0], [0, 1.2, 0], [-1.2, 0, 1], [1.2, 0, 1]] as const) {
          const rail = new Mesh(new BoxGeometry(2.5, 0.07, 0.07), w); rail.position.set(x + dx, DECK_Y + H + 0.9, z + dz); rail.rotation.y = r * Math.PI / 2; g.add(rail);
        }
        for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) { const p = new Mesh(new CylinderGeometry(0.06, 0.06, 2.1, 6), w); p.position.set(x + dx, DECK_Y + H + 1.05, z + dz); g.add(p); }
        const roof = new Mesh(new ConeGeometry(2.0, 0.9, 4), makePBR(Tex.shingles(), { repeat: [0.5, 0.5] })); roof.position.set(x, DECK_Y + H + 2.5, z); roof.rotation.y = Math.PI / 4; g.add(roof);
        // ladder from the pier deck up the west side
        const lx = x - 1.12;
        for (const o of [-0.25, 0.25]) { const rl = new Mesh(new BoxGeometry(0.05, H + 0.6, 0.06), w); rl.position.set(lx, DECK_Y + H / 2 + 0.3, z + o); g.add(rl); }
        for (let y = 0.35; y < H; y += 0.35) { const rung = new Mesh(new CylinderGeometry(0.02, 0.02, 0.5, 5), w); rung.rotation.x = Math.PI / 2; rung.position.set(lx, DECK_Y + y, z); g.add(rung); }
        this.lookoutSolid = { name: 'lookout', land: true, min: new Vector3(x - 1.25, DECK_Y + base, z - 1.25), max: new Vector3(x + 1.25, DECK_Y + H + 0.07, z + 1.25) };
        return g;
      },
    };
    for (const id of Object.keys(make)) {
      if ((b[id] ?? 0) >= 1 && !this.built[id]) {
        const g = mergeByMaterial(make[id]());
        g.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
        this.root.add(g);
        this.built[id] = g;
      }
      if (this.built[id]) this.built[id].visible = (b[id] ?? 0) >= 1;
    }
    const has = !!this.lookoutSolid && this.harbor.solids.includes(this.lookoutSolid), want = (b.lookout ?? 0) >= 1;
    if (want && !has && this.lookoutSolid) this.harbor.solids.push(this.lookoutSolid);
    if (!want && has) this.harbor.solids.splice(this.harbor.solids.indexOf(this.lookoutSolid!), 1);
  }

  private board: any = null;
  /** The Pelican Air booking board (chapter 2 reward), on the old pier by the nest. */
  setBoard(on: boolean) {
    if (on && !this.board) {
      const g = new Group();
      const wood = makePBR(Tex.deck(), { repeat: [1, 1], tint: 0xb8a586, porosity: 0.6 });
      const c = document.createElement('canvas'); c.width = 512; c.height = 400;
      const k = c.getContext('2d')!;
      k.fillStyle = '#3b2c1f'; k.fillRect(0, 0, 512, 400);
      k.fillStyle = '#c4581d'; k.fillRect(0, 0, 512, 64);
      k.fillStyle = '#f3e7cc'; k.font = 'bold 40px Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
      k.fillText('PELICAN AIR · BOOKINGS', 256, 34);
      const notes = [['#f6efd9', 'Old pier → Marigold', 40, 90], ['#efe6a8', 'Café → Main pier', 270, 96], ['#e9d8f0', 'Fountain → Fish mkt', 46, 230], ['#d9ecf0', 'Green roof (Tues)', 276, 236]];
      for (const [bg, txt, x, y] of notes) {
        k.save(); k.translate(+x + 98, +y + 60); k.rotate((Math.random() - 0.5) * 0.12);
        k.fillStyle = bg as string; k.fillRect(-98, -60, 196, 120);
        k.fillStyle = '#c0392b'; k.beginPath(); k.arc(0, -48, 6, 0, 7); k.fill();
        k.fillStyle = '#2a2a2a'; k.font = '22px Georgia, serif'; k.fillText(txt as string, 0, 4);
        k.restore();
      }
      const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
      const fm = new MeshStandardNodeMaterial({ roughness: 0.8 });
      fm.colorNode = texture(t).rgb;
      const face = new Mesh(new BoxGeometry(1.6, 1.25, 0.06), [wood, wood, wood, wood, fm, wood]);
      face.position.y = 1.55;
      g.add(face);
      const roof = new Mesh(new BoxGeometry(1.85, 0.08, 0.4), wood);
      roof.position.set(0, 2.25, 0.08); roof.rotation.x = 0.25;
      g.add(roof);
      for (const x of [-0.75, 0.75]) { const p = new Mesh(new CylinderGeometry(0.05, 0.06, 2.3, 8), wood); p.position.set(x, 1.15, -0.05); g.add(p); }
      g.position.set(this.home.x - 1.6, DECK_Y + 0.04, this.home.z + 5.5);
      g.rotation.y = Math.PI / 2 + 0.35;
      g.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.root.add(g);
      this.board = g;
    }
    if (this.board) this.board.visible = on;
  }

  setTier(n: number) {
    if (n >= 4 && !this.bigBuilt[0]) { this.bigBuilt[0] = true; this.buildTerminal(); }
    if (n >= 5 && !this.bigBuilt[1]) { this.bigBuilt[1] = true; this.buildHQ(); }
    this.tiers.forEach((g, i) => (g.visible = i > 0 && i <= n));
    for (const sd of this.bigSolids) {
      const want = sd.name === 'terminal' ? n >= 4 : n >= 5, has = this.harbor.solids.includes(sd);
      if (want && !has) this.harbor.solids.push(sd);
      if (!want && has) this.harbor.solids.splice(this.harbor.solids.indexOf(sd), 1);
    }
    const has = this.harbor.solids.includes(this.deckSolid);
    if (n >= 2 && !has) this.harbor.solids.push(this.deckSolid);
    if (n < 2 && has) this.harbor.solids.splice(this.harbor.solids.indexOf(this.deckSolid), 1);
  }

  /** A painted timber building: walls, windows lit at night, gable roof, sign. */
  private hut(x: number, z: number, w: number, d: number, h: number, paint: number, label: string, floorY: number) {
    const g = new Group();
    const walls = new Mesh(new BoxGeometry(w, h, d), makePBR(Tex.siding(paint), { repeat: [w / 3, h / 3], porosity: 0.5 }));
    walls.position.y = floorY + h / 2;
    g.add(walls);
    // gable roof: two sloped sheets along x with overhang, and triangular gable ends
    const roofM = makePBR(Tex.corrugated(), { repeat: [w / 4, 0.6], metalness: 0.5 });
    const rise = d * 0.32, half = d / 2 + 0.3, slope = Math.hypot(half, rise * (half / (d / 2))), ang = Math.atan2(rise, d / 2);
    for (const sd of [-1, 1]) {
      const sheet = new Mesh(new BoxGeometry(w + 0.5, 0.07, slope), roofM);
      sheet.rotation.x = sd * ang;
      sheet.position.set(0, floorY + h + rise / 2 - 0.02, sd * (half / 2) * Math.cos(ang) * 0.98);
      g.add(sheet);
    }
    const tri = new Shape([new Vector2(-d / 2, 0), new Vector2(d / 2, 0), new Vector2(0, rise)]);
    const gable = new ShapeGeometry(tri);
    const gableM = makePBR(Tex.siding(paint), { repeat: [d / 3, rise / 3], porosity: 0.5 }); gableM.side = DoubleSide;
    for (const sd of [-1, 1]) {
      const e = new Mesh(gable, gableM);
      e.rotation.y = sd * Math.PI / 2;
      e.position.set(sd * w / 2, floorY + h, 0);
      g.add(e);
    }
    const ridge = new Mesh(new BoxGeometry(w + 0.55, 0.1, 0.14), new MeshStandardNodeMaterial({ color: 0x3a3632, roughness: 0.5, metalness: 0.5 }));
    ridge.position.y = floorY + h + rise + 0.02;
    g.add(ridge);
    const trim = new MeshStandardNodeMaterial({ color: 0xf1ebdd, roughness: 0.6 });
    const glass = new MeshStandardNodeMaterial({ roughness: 0.1, metalness: 0.1 });
    glass.colorNode = vec3(0.08, 0.1, 0.12);
    glass.emissiveNode = vec3(1.0, 0.7, 0.4).mul(this.harbor.uNight).mul(2.2);
    const nWin = Math.max(1, Math.floor(w / 1.4));
    for (const side of [-1, 1]) for (let i = 0; i < nWin; i++) {
      const wx = -w / 2 + (i + 0.5) * (w / nWin);
      const fr = new Mesh(new BoxGeometry(0.8, 0.9, 0.06), trim); fr.position.set(wx, floorY + h * 0.55, side * (d / 2 + 0.02)); g.add(fr);
      const gl = new Mesh(new BoxGeometry(0.66, 0.76, 0.07), glass); gl.position.set(wx, floorY + h * 0.55, side * (d / 2 + 0.025)); g.add(gl);
    }
    // door with frame and a step, corner boards, a fascia board and a vent pipe
    const doorM = new MeshStandardNodeMaterial({ color: 0x2f4a5c, roughness: 0.55 });
    const door = new Mesh(new BoxGeometry(0.9, 1.95, 0.06), doorM); door.position.set(w * 0.28, floorY + 0.98, d / 2 + 0.03); g.add(door);
    const doorFrame = new Mesh(new BoxGeometry(1.08, 2.08, 0.05), trim); doorFrame.position.set(w * 0.28, floorY + 1.04, d / 2 + 0.015); g.add(doorFrame);
    const knob = new Mesh(new BoxGeometry(0.05, 0.05, 0.05), new MeshStandardNodeMaterial({ color: 0xc89b3c, roughness: 0.3, metalness: 1 })); knob.position.set(w * 0.28 - 0.32, floorY + 1.0, d / 2 + 0.08); g.add(knob);
    const stepM = makePBR(Tex.deck(), { repeat: [1, 1], tint: 0xb8a586, porosity: 0.6 });
    const stp = new Mesh(new BoxGeometry(1.3, 0.12, 0.5), stepM); stp.position.set(w * 0.28, floorY - 0.02, d / 2 + 0.3); g.add(stp);
    for (const [cx, cz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const cb = new Mesh(new BoxGeometry(0.12, h, 0.12), trim); cb.position.set(cx * (w / 2), floorY + h / 2, cz * (d / 2)); g.add(cb); }
    for (const sd of [-1, 1]) { const fas = new Mesh(new BoxGeometry(w + 0.5, 0.16, 0.05), trim); fas.position.set(0, floorY + h - 0.06, sd * (d / 2 + 0.3)); g.add(fas); }
    const vent = new Mesh(new CylinderGeometry(0.07, 0.07, 0.9, 10), new MeshStandardNodeMaterial({ color: 0x3a3632, roughness: 0.45, metalness: 0.7 })); vent.position.set(-w * 0.3, floorY + h + rise * 0.6, -d * 0.15); g.add(vent);
    // grime where the walls meet the deck
    const grime = new Mesh(new BoxGeometry(w + 0.02, 0.35, d + 0.02), new MeshStandardNodeMaterial({ color: 0x2c2a26, roughness: 1, transparent: true, opacity: 0.35 })); grime.position.y = floorY + 0.17; g.add(grime);
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const k = c.getContext('2d')!;
    k.fillStyle = '#1d3a4f'; k.fillRect(0, 0, 512, 96);
    k.fillStyle = '#f3e7cc'; k.font = 'bold 50px Georgia, serif'; k.textAlign = 'center'; k.textBaseline = 'middle';
    k.fillText(label, 256, 50);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 8;
    const sm = new MeshStandardNodeMaterial({ roughness: 0.6 }); sm.colorNode = texture(t).rgb;
    const sign = new Mesh(new PlaneGeometry(Math.min(w - 0.4, 3.2), 0.6), sm);
    sign.position.set(0, floorY + h - 0.45, d / 2 + 0.06);
    g.add(sign);
    g.position.set(x, 0, z);
    return g;
  }

  /** Home tier 4: a waiting room on stilts beside the pier, with a gangway. */
  private buildTerminal() {
    const g = new Group();
    const post = makePBR(Tex.piling(), { tint: 0xa89a82 });
    const wood = makePBR(Tex.deck(), { repeat: [1, 1], tint: 0xb8a586, porosity: 0.6 });
    const x = 19.2, z = QUAY_Z + 13, floor = DECK_Y + 0.25;
    for (const [dx, dz] of [[-1.9, -1.6], [1.9, -1.6], [-1.9, 1.6], [1.9, 1.6], [0, -1.6], [0, 1.6]]) {
      const p = new Mesh(new CylinderGeometry(0.12, 0.14, floor + 3, 8), post); p.position.set(x + dx, (floor - 3) / 2, z + dz); g.add(p);
    }
    const deck = new Mesh(new BoxGeometry(4.6, 0.16, 4.0), wood); deck.position.set(x, floor - 0.08, z); g.add(deck);
    const gang = new Mesh(new BoxGeometry(1.2, 0.1, 1.4), wood); gang.position.set(21.8, DECK_Y + 0.12, z); gang.rotation.z = 0.12; g.add(gang);
    const hut = this.hut(x, z, 3.8, 3.0, 2.5, 0x5d8aa8, 'TERMINAL', floor);
    hut.rotation.y = Math.PI / 2; // sign faces the pier
    hut.position.set(x, 0, z);
    g.add(hut);
    // benches and a little clock out front
    const bench = new Mesh(new BoxGeometry(0.4, 0.08, 1.6), wood); bench.position.set(x + 2.0, floor + 0.42, z); g.add(bench);
    g.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.tiers[4].add(g);
    this.bigSolids.push({ name: 'terminal', land: true, min: new Vector3(x - 2.3, DECK_Y - 2, z - 2.0), max: new Vector3(x + 2.3, floor + 2.5 + 0.9, z + 2.0) });
  }

  /** Home tier 5: Harbour HQ east of the pier, with flags and a windsock on the launch deck. */
  private buildHQ() {
    const g = new Group();
    const post = makePBR(Tex.piling(), { tint: 0xa89a82 });
    const wood = makePBR(Tex.deck(), { repeat: [1, 1], tint: 0xb8a586, porosity: 0.6 });
    const x = 29.6, z = QUAY_Z + 13, floor = DECK_Y + 0.25;
    for (let i = 0; i < 9; i++) {
      const p = new Mesh(new CylinderGeometry(0.14, 0.16, floor + 3, 8), post); p.position.set(x + (i % 3 - 1) * 2.3, (floor - 3) / 2, z + (Math.floor(i / 3) - 1) * 2.1); g.add(p);
    }
    const deck = new Mesh(new BoxGeometry(6.0, 0.18, 5.0), wood); deck.position.set(x, floor - 0.09, z); g.add(deck);
    const gang = new Mesh(new BoxGeometry(1.6, 0.1, 1.4), wood); gang.position.set(26.4, DECK_Y + 0.12, z); gang.rotation.z = -0.12; g.add(gang);
    const hq = this.hut(x, z, 4.6, 3.8, 4.6, 0xe8e1d0, 'PELICAN AIR HQ', floor);
    hq.rotation.y = -Math.PI / 2;
    hq.position.set(x + 0.3, 0, z);
    g.add(hq);
    // flagpole on the deck and bunting along the pier
    const pole = new Mesh(new CylinderGeometry(0.04, 0.05, 6, 8), new MeshStandardNodeMaterial({ color: 0xdedad2, roughness: 0.4, metalness: 0.4 }));
    pole.position.set(x - 2.6, floor + 3, z + 2.1); g.add(pole);
    const flagC = document.createElement('canvas'); flagC.width = 256; flagC.height = 160;
    const fk = flagC.getContext('2d')!;
    fk.fillStyle = '#c4581d'; fk.fillRect(0, 0, 256, 160); fk.fillStyle = '#f3e7cc'; fk.fillRect(0, 60, 256, 40);
    fk.fillStyle = '#1d3a4f'; fk.beginPath(); fk.arc(128, 80, 34, 0, 7); fk.fill();
    const ft = new CanvasTexture(flagC); ft.colorSpace = SRGBColorSpace;
    const fm = new MeshStandardNodeMaterial({ roughness: 0.8, side: DoubleSide }); fm.colorNode = texture(ft).rgb;
    const flag = new Mesh(new PlaneGeometry(1.3, 0.8, 12, 2), fm);
    // waves in the wind: travelling ripple that grows toward the free edge
    const fx = positionLocal.x.add(0.65);
    fm.positionNode = positionLocal.add(vec3(0, sin(time.mul(2.1).add(fx.mul(6))).mul(0.03).mul(fx), sin(time.mul(3.3).sub(fx.mul(5))).mul(0.11).mul(fx)));
    flag.position.set(x - 2.6 - 0.66, floor + 5.5, z + 2.1);
    g.add(flag);
    // windsock on the launch deck
    const dz = QUAY_Z + 27;
    const sockPole = new Mesh(new CylinderGeometry(0.03, 0.035, 2.4, 6), pole.material); sockPole.position.set(25.6, DECK_Y + 2.5, dz + 1.4); g.add(sockPole);
    const sockM = new MeshStandardNodeMaterial({ roughness: 0.8, side: DoubleSide });
    sockM.colorNode = mix(vec3(0.85, 0.25, 0.08), vec3(0.95, 0.93, 0.88), step(0.5, fract(uv().y.mul(2.5))));
    sockM.positionNode = positionLocal.add(vec3(0, 0, sin(time.mul(2.6).add(positionLocal.y.mul(5))).mul(0.06).mul(positionLocal.y.negate().add(0.45))));
    const sock = new Mesh(new CylinderGeometry(0.16, 0.07, 0.9, 12, 4, true), sockM);
    sock.rotation.z = Math.PI / 2 + 0.25; sock.position.set(25.6 - 0.5, DECK_Y + 3.55, dz + 1.4); g.add(sock);
    g.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    this.tiers[5].add(g);
    this.bigSolids.push({ name: 'pelican hq', land: true, min: new Vector3(x - 3.0, DECK_Y - 2, z - 2.5), max: new Vector3(x + 3.0, floor + 4.6 + 1.2, z + 2.5) });
  }

  /** Is this landing spot part of the village (rest and refill)? */
  isHome(p: Vector3) { return p.x > 21.5 && p.x < 27 && p.z > QUAY_Z && p.z < QUAY_Z + 30; }
}
