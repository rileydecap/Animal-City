// Pelican village v1 on the old pier: grows with the Nest upgrade.
// Tier 0: one sad nest (built by Harbor). 1: a proper nest + the Pelican Air sign.
// 2: a launch deck at the end of the pier. 3: a little smokehouse (free stamina).
import {
  Group, Mesh, BoxGeometry, CylinderGeometry, CanvasTexture, SRGBColorSpace, MeshStandardNodeMaterial, Vector3, TorusGeometry, ConeGeometry, PointLight, CatmullRomCurve3, TubeGeometry,
} from 'three/webgpu';
import { texture, vec3 } from 'three/tsl';
import { makePBR, Tex } from '../render/materials';
import { DECK_Y, QUAY_Z, type Harbor, type Solid } from './harbor';

export class Village {
  readonly root = new Group();
  private tiers: Group[] = [new Group(), new Group(), new Group(), new Group()];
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
        const g = make[id]();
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
    this.tiers.forEach((g, i) => (g.visible = i > 0 && i <= n));
    const has = this.harbor.solids.includes(this.deckSolid);
    if (n >= 2 && !has) this.harbor.solids.push(this.deckSolid);
    if (n < 2 && has) this.harbor.solids.splice(this.harbor.solids.indexOf(this.deckSolid), 1);
  }

  /** Is this landing spot part of the village (rest and refill)? */
  isHome(p: Vector3) { return p.x > 21.5 && p.x < 27 && p.z > QUAY_Z && p.z < QUAY_Z + 30; }
}
