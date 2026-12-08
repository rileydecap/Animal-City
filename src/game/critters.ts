// @ts-nocheck -- TSL node typings are stricter than the runtime here
// Small passenger animals: hedgehog, squirrel, frog, mouse.
// Procedural, realistic proportions, natural colours. Each returns a Group
// (feet at y=0, facing +z) and an `anim(t, mood)` to make them breathe, look and hop.
import {
  Group, Mesh, SphereGeometry, ConeGeometry, CylinderGeometry, InstancedMesh, Object3D, MeshStandardNodeMaterial, Color, Vector3, CapsuleGeometry,
} from 'three/webgpu';
import { mx_noise_float, positionLocal, float, mix, color } from 'three/tsl';

export type CritterKind = 'hedgehog' | 'squirrel' | 'frog' | 'mouse';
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

export function makeCritter(kind: CritterKind): Critter {
  const c = kind === 'hedgehog' ? hedgehog() : kind === 'squirrel' ? squirrel() : kind === 'frog' ? frog() : mouse();
  c.group.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  // anims move the inner group (hops), the outer one is placed in the world
  const outer = new Group();
  outer.add(c.group);
  return { ...c, group: outer };
}
