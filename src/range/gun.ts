import * as THREE from 'three';
import { Builder, PAL } from './geo';

/** Toy cork popgun in the corner. It kicks and follows the crosshair; it never touches the aim. */
export class Gun {
  readonly obj = new THREE.Group();
  private geo: THREE.BufferGeometry; private kick = 0; private puff = 0; private look = new THREE.Vector3(0, 0, -10); private base = new THREE.Vector3(); private tip = new THREE.Vector3(0, 0.055, -0.86); private body: THREE.Mesh;
  private sway = new THREE.Vector2();
  constructor(toy: THREE.Material) {
    const b = new Builder(), rx = Math.PI / 2;
    b.cyl(0.055, 0.055, 0.62, 10, PAL.cobalt, 0, 0.055, -0.5, { rx }).cyl(0.075, 0.075, 0.07, 10, PAL.mustard, 0, 0.055, -0.79, { rx }).cyl(0.068, 0.068, 0.04, 10, PAL.white, 0, 0.055, -0.6, { rx }).cyl(0.068, 0.068, 0.04, 10, PAL.white, 0, 0.055, -0.27, { rx });
    b.cyl(0.036, 0.036, 0.01, 10, 0x1a1d28, 0, 0.055, -0.827, { rx }).box(0.02, 0.045, 0.02, PAL.tomato, 0, 0.145, -0.76);
    b.cyl(0.052, 0.045, 0.3, 8, PAL.wood, 0, -0.015, -0.42, { rx }).box(0.09, 0.13, 0.26, PAL.metal, 0, 0.03, -0.1).box(0.1, 0.03, 0.2, PAL.tomato, 0, 0.09, -0.1);
    b.box(0.07, 0.24, 0.1, PAL.wood, 0, -0.12, 0.05, { rx: -0.45 }).box(0.075, 0.12, 0.34, PAL.wood, 0, -0.04, 0.2, { rx: 0.22 }).box(0.08, 0.17, 0.04, PAL.woodDark, 0, -0.08, 0.38, { rx: 0.22 });
    b.add(new THREE.TorusGeometry(0.045, 0.01, 4, 10), PAL.metalDark, 0, -0.06, -0.07, { ry: Math.PI / 2 });
    this.geo = b.build(); this.body = new THREE.Mesh(this.geo, toy); this.body.frustumCulled = false; this.obj.add(this.body);
  }
  layout(tanH: number, tanV: number): void {
    const s = THREE.MathUtils.clamp(tanV * 1.5, 0.55, 0.95) * (tanH < 0.45 ? 0.75 : 1);
    this.obj.scale.setScalar(s); this.base.set(Math.min(tanH * 0.62, 0.62) * 1.0, -tanV * 0.93, -1.02);
  }
  shoot(): void { this.kick = 1; this.puff = 1; }
  /** `dir` is the aim in camera space. */
  update(dt: number, dir: THREE.Vector3, firing: boolean, calm: boolean, t: number): void {
    this.kick = Math.max(0, this.kick - dt * 8.5); this.puff = Math.max(0, this.puff - dt * 12);
    const k = calm ? this.kick * this.kick * 0.3 : this.kick * this.kick, h = firing && !calm ? Math.sin(t * 60) * 0.004 : 0;
    this.sway.lerp(new THREE.Vector2(dir.x, dir.y), 1 - Math.exp(-dt * 18));
    this.obj.position.set(this.base.x + this.sway.x * 0.1, this.base.y + this.sway.y * 0.07 + h - k * 0.015, this.base.z + k * 0.13);
    this.look.copy(dir).multiplyScalar(9);
    // Non-camera objects look down +z; the gun is modelled along -z.
    const from = this.obj.position; this.obj.up.set(0, 1, 0);
    const m = new THREE.Matrix4().lookAt(from, this.look, this.obj.up);
    this.obj.quaternion.setFromRotationMatrix(m); this.obj.rotateX(k * 0.2);
  }
  muzzle(out: THREE.Vector3): THREE.Vector3 { return this.body.localToWorld(out.copy(this.tip)); }
  dispose(): void { this.obj.removeFromParent(); this.geo.dispose(); }
}
