// @ts-nocheck -- TSL node typings are stricter than the runtime here
// Soft guidance markers: a faint light column with a ring on the ground.
import { Group, Mesh, CylinderGeometry, RingGeometry, MeshBasicNodeMaterial, AdditiveBlending, DoubleSide, Color } from 'three/webgpu';
import { uv, float, smoothstep, sin, time, vec3, uniform } from 'three/tsl';

export class Beacon {
  readonly group = new Group();
  private uCol = uniform(new Color(0xf08a3c));
  private uAlpha = uniform(1);

  constructor(height = 14, radius = 0.55) {
    const col = this.uCol, alpha = this.uAlpha;
    const shaft = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
    const v = uv().y; // 0 bottom .. 1 top
    const pulse = sin(time.mul(2.2)).mul(0.15).add(0.85);
    shaft.colorNode = vec3(col).mul(float(1).sub(v).pow(1.6)).mul(0.55).mul(pulse).mul(alpha);
    const s = new Mesh(new CylinderGeometry(radius, radius * 0.7, height, 24, 1, true), shaft);
    s.position.y = height / 2;
    s.renderOrder = 5;
    this.group.add(s);
    const ringM = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
    const r = uv().x; // RingGeometry uv isn't radial; use a pulse on the whole ring
    ringM.colorNode = vec3(col).mul(smoothstep(0.0, 1.0, r).mul(0).add(1)).mul(sin(time.mul(3)).mul(0.25).add(0.75)).mul(alpha).mul(0.9);
    const ring = new Mesh(new RingGeometry(radius * 1.3, radius * 1.55, 48), ringM);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    this.group.add(ring);
    this.group.traverse((o: any) => { o.userData.noShadow = true; o.castShadow = false; o.receiveShadow = false; });
  }

  setColor(hex: number) { this.uCol.value.setHex(hex); }
  setAlpha(a: number) { this.uAlpha.value = a; this.group.visible = a > 0.01; }
}
