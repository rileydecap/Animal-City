// @ts-nocheck -- TSL node typings are stricter than the runtime here
// Small passenger animals: hedgehog, squirrel, frog, mouse.
// Procedural, realistic proportions, natural colours. Each returns a Group
// (feet at y=0, facing +z) and an `anim(t, mood)` to make them breathe, look and hop.
import {
  Group, Mesh, SphereGeometry, ConeGeometry, CylinderGeometry, InstancedMesh, Object3D, MeshStandardNodeMaterial, Color, Vector3, CapsuleGeometry, TorusGeometry, LatheGeometry, BoxGeometry, TubeGeometry, CatmullRomCurve3, Vector2,
} from 'three/webgpu';
import { mx_noise_float, positionLocal, float, mix, color, sin, atan, smoothstep } from 'three/tsl';

export type CritterKind = 'hedgehog' | 'squirrel' | 'frog' | 'mouse' | 'cat' | 'parcel';
export interface Critter { group: Group; kind: CritterKind; anim(t: number, excited: number): void; height: number }

const fur = (base: number, dark: number, rough = 0.85) => {
  const m = new MeshStandardNodeMaterial({ roughness: rough });
  const n = mx_noise_float(positionLocal.mul(60)).mul(0.5).add(0.5);
  m.colorNode = mix(color(dark), color(base), n.mul(0.6).add(0.4));
  return m;
};
const plain = (c: number, rough = 0.6) => new MeshStandardNodeMaterial({ color: new Color(c), roughness: rough });
const eyeMat = () => new MeshStandardNodeMaterial({ color: 0x050505, roughness: 0.08, metalness: 0.0 });

function eyes(g: Group, y: number, z: number, x: number, r: number) {
  for (const s of [-1, 1]) {
    const e = new Mesh(new SphereGeometry(r, 12, 8), eyeMat());
    e.position.set(s * x, y, z);
    g.add(e);
  }
}

function hedgehog(): Critter {
  const g = new Group();
  const body = new Mesh(new SphereGeometry(0.1, 28, 18), fur(0x8a7560, 0x4a3b2e));
  body.scale.set(1, 0.78, 1.25);
  body.position.y = 0.085;
  g.add(body);
  const face = new Mesh(new ConeGeometry(0.05, 0.1, 18), fur(0xb59d80, 0x7a6550));
  face.rotation.x = Math.PI / 2;
  face.position.set(0, 0.07, 0.13);
  g.add(face);
  const nose = new Mesh(new SphereGeometry(0.012, 10, 8), plain(0x111111, 0.2));
  nose.position.set(0, 0.07, 0.18);
  g.add(nose);
  eyes(g, 0.09, 0.125, 0.028, 0.008);
  // spines: thin cones over the back, pale tips
  const spineGeo = new ConeGeometry(0.0045, 0.06, 4);
  spineGeo.translate(0, 0.03, 0);
  const sm = new MeshStandardNodeMaterial({ roughness: 0.7 });
  sm.colorNode = mix(color(0x2a211a), color(0xe8e0d0), positionLocal.y.mul(16).clamp(0, 1).pow(2));
  const N = 420;
  const spines = new InstancedMesh(spineGeo, sm, N);
  const o = new Object3D();
  let k = 0;
  for (let i = 0; k < N && i < N * 3; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2;
    const d = new Vector3(Math.sqrt(1 - u * u) * Math.cos(th), u, Math.sqrt(1 - u * u) * Math.sin(th));
    if (d.y < -0.1 || d.z > 0.55) continue; // back and sides only, not the face
    const p = new Vector3(d.x * 0.1, d.y * 0.078 + 0.085, d.z * 0.125);
    o.position.copy(p);
    const dir = d.clone().add(new Vector3(0, 0.15, -0.9)).normalize(); // sweep backwards
    o.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
    o.scale.setScalar(0.8 + Math.random() * 0.5);
    o.updateMatrix();
    spines.setMatrixAt(k++, o.matrix);
  }
  spines.count = k;
  g.add(spines);
  for (const [x, z] of [[-0.05, 0.06], [0.05, 0.06], [-0.05, -0.07], [0.05, -0.07]]) {
    const f = new Mesh(new SphereGeometry(0.018, 8, 6), fur(0x6a5544, 0x3a2e24));
    f.position.set(x, 0.015, z);
    g.add(f);
  }
  return {
    group: g, kind: 'hedgehog', height: 0.2,
    anim(t, ex) {
      body.scale.y = 0.78 + Math.sin(t * 3) * 0.01;
      g.position.y = Math.max(0, Math.sin(t * 10) * 0.03 * ex);
      face.rotation.z = Math.sin(t * 0.7) * 0.2;
    },
  };
}

function squirrel(): Critter {
  const g = new Group();
  const m = fur(0xa0522d, 0x5a2e18);
  const belly = fur(0xefe2cf, 0xc9b9a2);
  const body = new Mesh(new CapsuleGeometry(0.055, 0.09, 8, 16), m);
  body.rotation.x = -0.5;
  body.position.set(0, 0.1, 0);
  g.add(body);
  const chest = new Mesh(new SphereGeometry(0.048, 16, 12), belly);
  chest.scale.set(0.9, 1.2, 0.6);
  chest.position.set(0, 0.11, 0.035);
  g.add(chest);
  const head = new Group();
  head.position.set(0, 0.2, 0.04);
  const skull = new Mesh(new SphereGeometry(0.045, 18, 14), m);
  skull.scale.set(0.9, 0.9, 1.15);
  head.add(skull);
  for (const s of [-1, 1]) {
    const ear = new Mesh(new ConeGeometry(0.014, 0.04, 8), m);
    ear.position.set(s * 0.025, 0.045, -0.01);
    head.add(ear);
  }
  eyes(head, 0.012, 0.035, 0.026, 0.009);
  const nose = new Mesh(new SphereGeometry(0.008, 8, 6), plain(0x2a1a14, 0.3));
  nose.position.set(0, 0, 0.055);
  head.add(nose);
  g.add(head);
  // the tail: a chain of fluffy spheres curling up the back
  const tail = new Group();
  const tm = fur(0xb0643a, 0x4a2414, 1);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const s = new Mesh(new SphereGeometry(0.04 + Math.sin(t * Math.PI) * 0.025, 12, 10), tm);
    s.position.set(0, 0.05 + t * 0.2 - Math.pow(t, 3) * 0.04, -0.07 - Math.sin(t * Math.PI * 0.9) * 0.08);
    tail.add(s);
  }
  g.add(tail);
  return {
    group: g, kind: 'squirrel', height: 0.28,
    anim(t, ex) {
      head.rotation.y = Math.sin(t * 1.3) * 0.5;
      head.rotation.x = Math.sin(t * 7) * 0.05;
      tail.rotation.x = Math.sin(t * 2.2) * 0.12;
      g.position.y = Math.max(0, Math.sin(t * 12) * 0.05 * ex);
    },
  };
}

function frog(): Critter {
  const g = new Group();
  const skin = new MeshStandardNodeMaterial({ roughness: 0.3 });
  const n = mx_noise_float(positionLocal.mul(40));
  skin.colorNode = mix(color(0x3f5a2a), color(0x6f8a3a), n.mul(0.5).add(0.5)).mul(mix(float(0.6), float(1), n.add(0.6).clamp(0, 1)));
  const body = new Mesh(new SphereGeometry(0.075, 24, 16), skin);
  body.scale.set(1.1, 0.7, 1.2);
  body.position.set(0, 0.06, 0);
  body.rotation.x = -0.25;
  g.add(body);
  const throat = new Mesh(new SphereGeometry(0.05, 16, 10), plain(0xd8d0a8, 0.4));
  throat.scale.set(1.2, 0.6, 1);
  throat.position.set(0, 0.045, 0.05);
  g.add(throat);
  for (const s of [-1, 1]) {
    const bump = new Mesh(new SphereGeometry(0.022, 12, 10), skin);
    bump.position.set(s * 0.038, 0.11, 0.05);
    g.add(bump);
    const e = new Mesh(new SphereGeometry(0.014, 12, 10), new MeshStandardNodeMaterial({ color: 0xb08a20, roughness: 0.05 }));
    e.position.set(s * 0.045, 0.118, 0.06);
    g.add(e);
    const leg = new Mesh(new CapsuleGeometry(0.018, 0.06, 4, 8), skin);
    leg.rotation.set(0.2, 0, s * 1.2);
    leg.position.set(s * 0.07, 0.025, -0.04);
    g.add(leg);
  }
  return {
    group: g, kind: 'frog', height: 0.15,
    anim(t, ex) {
      throat.scale.y = 0.6 + Math.max(0, Math.sin(t * 5)) * 0.25;
      g.position.y = Math.max(0, Math.sin(t * 6) * 0.08 * ex);
    },
  };
}

function mouse(): Critter {
  const g = new Group();
  const m = fur(0x8c8178, 0x4d4640);
  const body = new Mesh(new SphereGeometry(0.05, 18, 14), m);
  body.scale.set(0.9, 0.85, 1.4);
  body.position.set(0, 0.045, 0);
  g.add(body);
  const head = new Mesh(new ConeGeometry(0.035, 0.08, 14), m);
  head.rotation.x = Math.PI / 2;
  head.position.set(0, 0.055, 0.085);
  g.add(head);
  for (const s of [-1, 1]) {
    const ear = new Mesh(new SphereGeometry(0.022, 12, 8), plain(0xc99a90, 0.6));
    ear.scale.set(1, 1, 0.3);
    ear.position.set(s * 0.025, 0.085, 0.06);
    g.add(ear);
  }
  eyes(g, 0.068, 0.1, 0.018, 0.006);
  const tail = new Mesh(new CylinderGeometry(0.004, 0.002, 0.14, 6), plain(0xc99a90, 0.5));
  tail.rotation.x = Math.PI / 2 - 0.3;
  tail.position.set(0, 0.03, -0.12);
  g.add(tail);
  return {
    group: g, kind: 'mouse', height: 0.12,
    anim(t, ex) {
      head.rotation.z = Math.sin(t * 9) * 0.06;
      g.position.y = Math.max(0, Math.sin(t * 14) * 0.03 * ex);
    },
  };
}

/** A tube along a curve that tapers from r at the start to r*end at the tip. */
function taperTube(curve: CatmullRomCurve3, r: number, end: number, mat) {
  const seg = 28, rad = 8;
  const geo = new TubeGeometry(curve, seg, r, rad, false);
  const pos = geo.attributes.position, v = new Vector3();
  for (let i = 0; i <= seg; i++) {
    const c = curve.getPointAt(i / seg), k = 1 - (1 - end) * Math.pow(i / seg, 1.3);
    for (let j = 0; j <= rad; j++) {
      const idx = i * (rad + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(c).multiplyScalar(k).add(c);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return new Mesh(geo, mat);
}

/** Biscuit: an old, heavy-set tabby sitting upright with her tail curled round her paws. */
function cat(): Critter {
  const g = new Group();
  // mackerel tabby: bands that wrap the body and break up, a dark spine line,
  // and a cream bib that fades in on the chest (all in one material, no seams)
  const p = positionLocal;
  const n = mx_noise_float(p.mul(70)).mul(0.5).add(0.5);
  const warp = mx_noise_float(p.mul(14)).mul(2.6);
  const ang = atan(p.x, p.z.negate());
  const bands = sin(p.y.mul(105).add(ang.abs().mul(2.2)).add(warp)).mul(0.5).add(0.5);
  const broken = smoothstep(0.35, 0.75, mx_noise_float(p.mul(30)).mul(0.5).add(0.5));
  const spine = smoothstep(0.45, 0.1, ang.abs()).mul(0.8);
  const dark = bands.pow(2.5).mul(broken.mul(0.5).add(0.5)).max(spine);
  const base = mix(color(0x9a6a40), color(0x6f4c2f), n.mul(0.6));
  const tabbyCol = mix(base, color(0x22180f), dark.mul(0.92));
  const bib = smoothstep(0.055, 0.1, p.z).mul(smoothstep(0.065, 0.025, p.x.abs())).mul(smoothstep(0.26, 0.19, p.y)).mul(smoothstep(0.04, 0.09, p.y));
  const creamCol = mix(color(0xb9a88f), color(0xeee2cc), n.mul(0.6).add(0.4));
  const tabby = new MeshStandardNodeMaterial({ roughness: 0.92 });
  tabby.colorNode = mix(tabbyCol, creamCol, bib);
  const plainTabby = new MeshStandardNodeMaterial({ roughness: 0.92 });
  plainTabby.colorNode = mix(base, color(0x22180f), bands.pow(2.5).mul(broken.mul(0.4).add(0.6)).mul(0.9));
  const cream = fur(0xeee2cc, 0xb9a88f);

  // body: a lathe in the shape of a sitting cat, wide at the haunches
  const prof = [[0, 0], [0.085, 0.004], [0.118, 0.03], [0.124, 0.075], [0.112, 0.13], [0.092, 0.18], [0.072, 0.225], [0.058, 0.26], [0.04, 0.285], [0, 0.298]]
    .map(([r, y]) => new Vector2(r, y));
  const body = new Mesh(new LatheGeometry(prof, 28), tabby);
  body.scale.set(0.95, 1, 1.12);
  body.position.set(0, 0, -0.02);
  g.add(body);
  // haunches bulging at the sides
  for (const sd of [-1, 1]) {
    const h = new Mesh(new SphereGeometry(0.075, 18, 14), plainTabby);
    h.scale.set(0.75, 0.85, 1.25);
    h.position.set(sd * 0.075, 0.06, -0.035);
    g.add(h);
    // front legs straight down from the chest to the paws
    const leg = new Mesh(new CapsuleGeometry(0.019, 0.12, 4, 10), cream);
    leg.position.set(sd * 0.034, 0.075, 0.075);
    leg.rotation.x = -0.12;
    g.add(leg);
    const paw = new Mesh(new SphereGeometry(0.024, 12, 8), cream);
    paw.scale.set(1, 0.6, 1.35);
    paw.position.set(sd * 0.036, 0.013, 0.09);
    g.add(paw);
  }
  const head = new Group();
  head.position.set(0, 0.3, 0.035);
  const skull = new Mesh(new SphereGeometry(0.066, 24, 18), plainTabby);
  skull.scale.set(1.15, 0.92, 1);
  head.add(skull);
  // jowls: old toms and queens get broad cheeks
  for (const sd of [-1, 1]) {
    const cheek = new Mesh(new SphereGeometry(0.03, 14, 10), cream);
    cheek.scale.set(1.2, 0.85, 0.9);
    cheek.position.set(sd * 0.03, -0.024, 0.04);
    head.add(cheek);
  }
  const muzzle = new Mesh(new SphereGeometry(0.026, 14, 10), cream);
  muzzle.scale.set(1.2, 0.75, 0.9);
  muzzle.position.set(0, -0.022, 0.058);
  head.add(muzzle);
  const nose = new Mesh(new SphereGeometry(0.0075, 8, 6), plain(0xa85f56, 0.4));
  nose.scale.set(1.3, 0.8, 0.8);
  nose.position.set(0, -0.008, 0.08);
  head.add(nose);
  const earM = plain(0xc79a8a, 0.8);
  const whiskM = plain(0xf2efe6, 0.4);
  for (const sd of [-1, 1]) {
    const ear = new Group();
    ear.position.set(sd * 0.04, 0.05, -0.008);
    ear.rotation.set(-0.15, sd * 0.25, sd * -0.3);
    const outerE = new Mesh(new ConeGeometry(0.03, 0.058, 12), plainTabby);
    outerE.scale.z = 0.45;
    ear.add(outerE);
    const inner = new Mesh(new ConeGeometry(0.021, 0.042, 10), earM);
    inner.scale.z = 0.3;
    inner.position.set(0, -0.004, 0.007);
    ear.add(inner);
    head.add(ear);
    // half-closed eyes: green iris under a heavy lid, she's seen it all
    const eye = new Mesh(new SphereGeometry(0.0125, 12, 8), plain(0x9aa53a, 0.08));
    eye.scale.set(1.2, 0.6, 0.6);
    eye.position.set(sd * 0.027, 0.006, 0.056);
    head.add(eye);
    const pupil = new Mesh(new SphereGeometry(0.004, 8, 6), eyeMat());
    pupil.scale.set(0.5, 1.3, 0.5);
    pupil.position.set(sd * 0.027, 0.005, 0.063);
    head.add(pupil);
    const lid = new Mesh(new SphereGeometry(0.0142, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), plainTabby);
    lid.scale.set(1.25, 0.72, 0.75);
    lid.rotation.x = 0.35;
    lid.position.set(sd * 0.027, 0.004, 0.056);
    head.add(lid);
    // whiskers rooted in the muzzle, fanning out and drooping
    for (let w = 0; w < 4; w++) {
      const piv = new Group();
      piv.position.set(sd * 0.022, -0.024 - w * 0.003, 0.07);
      piv.rotation.set(0.1 + w * 0.08, sd * (0.25 + w * 0.06), sd * (-0.05 - w * 0.07));
      const wh = new Mesh(new CylinderGeometry(0.0004, 0.0008, 0.085, 3), whiskM);
      wh.rotation.z = Math.PI / 2;
      wh.position.x = sd * 0.0425;
      piv.add(wh);
      head.add(piv);
    }
  }
  g.add(head);
  // tail: from behind, round the side on the ground, tip over the front paws
  const tail = new Group();
  const curve = new CatmullRomCurve3([
    new Vector3(0, 0.02, -0.13), new Vector3(0.1, 0.016, -0.11), new Vector3(0.14, 0.016, -0.01),
    new Vector3(0.11, 0.018, 0.09), new Vector3(0.04, 0.03, 0.13), new Vector3(-0.03, 0.035, 0.12),
  ]);
  tail.add(taperTube(curve, 0.022, 0.55, plainTabby));
  g.add(tail);
  return {
    group: g, kind: 'cat', height: 0.38,
    anim(t, ex) {
      head.rotation.y = Math.sin(t * 0.4) * 0.35 * (1 - ex * 0.5);
      head.rotation.z = Math.sin(t * 0.23) * 0.05;
      head.rotation.x = -0.1 * ex;
      tail.rotation.y = Math.sin(t * 1.7) * 0.05 * (1 + ex);
      body.scale.x = 0.95 + Math.sin(t * 1.6) * 0.008;
    },
  };
}

/** A parcel for the cargo harness: paper-wrapped box tied with twine and a tag. */
function parcel(): Critter {
  const g = new Group();
  const paper = new MeshStandardNodeMaterial({ roughness: 0.85 });
  const n = mx_noise_float(positionLocal.mul(40)).mul(0.5).add(0.5);
  const crease = smoothstep(0.7, 0.95, mx_noise_float(positionLocal.mul(9)).abs().oneMinus());
  paper.colorNode = mix(color(0x8a6a45), color(0xb08a5c), n.mul(0.7).add(0.3)).mul(crease.mul(0.12).oneMinus());
  const box = new Mesh(new BoxGeometry(0.26, 0.16, 0.2), paper);
  box.position.y = 0.08;
  box.rotation.y = 0.1;
  g.add(box);
  const twine = plain(0xd8c9a0, 0.9);
  for (const r of [0, Math.PI / 2]) {
    const t = new Mesh(new BoxGeometry(r ? 0.006 : 0.265, 0.165, r ? 0.205 : 0.006), twine);
    t.position.y = 0.08; t.rotation.y = 0.1; g.add(t);
    const top = new Mesh(new BoxGeometry(r ? 0.006 : 0.262, 0.004, r ? 0.202 : 0.006), twine);
    top.position.y = 0.162; top.rotation.y = 0.1; g.add(top);
  }
  const bow = new Mesh(new TorusGeometry(0.02, 0.004, 5, 12), twine);
  bow.position.set(0, 0.17, 0); bow.rotation.x = Math.PI / 2; g.add(bow);
  const tag = new Mesh(new BoxGeometry(0.05, 0.003, 0.03), plain(0xeee6d0, 0.8));
  tag.position.set(0.06, 0.166, 0.04); tag.rotation.y = 0.5; g.add(tag);
  return { group: g, kind: 'parcel', height: 0.18, anim() {} };
}

export function makeCritter(kind: CritterKind): Critter {
  const c = kind === 'parcel' ? parcel() : kind === 'hedgehog' ? hedgehog() : kind === 'squirrel' ? squirrel() : kind === 'frog' ? frog() : kind === 'cat' ? cat() : mouse();
  c.group.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // anims move the inner group (hops), the outer one is placed in the world
  const outer = new Group();
  outer.add(c.group);
  return { ...c, group: outer };
}
