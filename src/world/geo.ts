// Geometry helpers for procedural props.
import { BufferGeometry, Float32BufferAttribute, BoxGeometry, CylinderGeometry, Vector3, Matrix4, Quaternion, Euler } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../render/texgen';

/** Re-map UVs so textures are in world metres (planar per face normal). */
export function worldUV(g: BufferGeometry, scale = 1, offset = new Vector3()): BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + offset.x, y = p.getY(i) + offset.y, z = p.getZ(i) + offset.z;
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = x; v = z; } else if (ax >= az) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u * scale; uv[i * 2 + 1] = v * scale;
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

export function box(w: number, h: number, d: number, uvScale = 1): BufferGeometry {
  return worldUV(new BoxGeometry(w, h, d), uvScale);
}

/** A slightly irregular log/piling. UV u wraps around, v runs up in metres. */
export function piling(radius: number, height: number, seed: number, radial = 14, rings = 12): BufferGeometry {
  const g = new CylinderGeometry(radius, radius * 1.05, height, radial, rings, false);
  const r = mulberry32(seed);
  const p = g.attributes.position, uv = g.attributes.uv;
  const bumps = Array.from({ length: 6 }, () => [r() * Math.PI * 2, r() * 0.12, 1 + Math.floor(r() * 3)]);
  const lean = [(r() - 0.5) * 0.04, (r() - 0.5) * 0.04];
  const sideVerts = (radial + 1) * (rings + 1);
  const uRep = Math.max(1, Math.round((2 * Math.PI * radius) / 0.45)); // whole repeats so the seam tiles
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const isSide = i < sideVerts;
    let k = 1;
    for (const [ph, amp, f] of bumps) k += amp * 0.2 * Math.sin(a * f + ph + y * 0.6);
    const t = (y + height / 2) / height;
    p.setXYZ(i, x * k + lean[0] * t * height, y, z * k + lean[1] * t * height);
    if (isSide) uv.setXY(i, uv.getX(i) * uRep, (y + height / 2) * 0.9);
  }
  g.computeVertexNormals();
  return g;
}

export function placed(g: BufferGeometry, pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) {
  const m = new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale));
  return g.clone().applyMatrix4(m);
}

export function merge(list: BufferGeometry[]): BufferGeometry {
  const clean = list.map((g) => {
    const c = g.index ? g.toNonIndexed() : g;
    for (const k of Object.keys(c.attributes)) if (!['position', 'normal', 'uv'].includes(k)) c.deleteAttribute(k);
    return c;
  });
  return mergeGeometries(clean, false)!;
}

/** Rope as a tube along a sagging catenary between two points. */
export function ropeCurvePoints(a: Vector3, b: Vector3, sag: number, n = 16): Vector3[] {
  const pts: Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = a.clone().lerp(b, t);
    p.y -= sag * 4 * t * (1 - t);
    pts.push(p);
  }
  return pts;
}

/** Boat hull: lofted cross-sections. Returns geometry with UV u along length, v up the side (metres). */
export function hull(length: number, beam: number, depth: number, sheer = 0.25): BufferGeometry {
  const NL = 28, NS = 12;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= NL; i++) {
    const t = i / NL; // 0 stern, 1 bow
    const z = (t - 0.5) * length;
    // beam narrows to a point at the bow, slightly at the stern (transom)
    const wb = beam * 0.5 * (t < 0.75 ? 0.82 + 0.18 * Math.sin((t / 0.75) * Math.PI * 0.5) : Math.cos(((t - 0.75) / 0.25) * Math.PI * 0.5));
    const top = depth * 0.55 + sheer * Math.pow(Math.abs(t - 0.45) * 2, 2);
    const keel = -depth * 0.45 * (t < 0.85 ? 1 : 1 - (t - 0.85) / 0.15 * 0.6);
    for (let j = 0; j <= NS; j++) {
      const s = j / NS; // 0 = port gunwale, 0.5 = keel, 1 = starboard gunwale
      const side = s < 0.5 ? -1 : 1;
      const q = Math.abs(s - 0.5) * 2; // 1 at gunwale, 0 at keel
      const yy = keel + (top - keel) * Math.pow(q, 0.8);
      const xx = side * Math.max(0.0001, wb) * Math.pow(Math.sin(q * Math.PI * 0.5), 0.55);
      pos.push(xx, yy, z);
      uv.push(z * 0.5, (yy - keel) * 0.9 + (side > 0 ? 0 : 0));
    }
  }
  for (let i = 0; i < NL; i++) for (let j = 0; j < NS; j++) {
    const a = i * (NS + 1) + j, b = a + NS + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export { mergeGeometries };
