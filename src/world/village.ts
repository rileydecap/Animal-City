// Pelican village v1 on the old pier: grows with the Nest upgrade.
// Tier 0: one sad nest (built by Harbor). 1: a proper nest + the Pelican Air sign.
// 2: a launch deck at the end of the pier. 3: a little smokehouse (free stamina).
import {
  Group, Mesh, BoxGeometry, CylinderGeometry, CanvasTexture, SRGBColorSpace, MeshStandardNodeMaterial, Vector3, TorusGeometry, ConeGeometry,
} from 'three/webgpu';
import { texture } from 'three/tsl';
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
