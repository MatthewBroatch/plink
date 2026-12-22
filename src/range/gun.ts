import * as THREE from 'three';
import { Builder } from './geo';
import { GUNS, TWIG_BITS, type GunLook } from './guns';

const SWAP = 0.62;
/** The first swap of all takes its time: the twig breaks, and both halves go over the shoulder. */
const BREAK = 1.3, CRACK = 0.17;
/** Toy popgun in the corner. It kicks and follows the crosshair; it never touches the aim. */
export class Gun {
  readonly obj = new THREE.Group();
  /** Set for the moment a new gun is up, to be read and cleared by the range. */
  arrived = false;
  /** Set the moment the twig breaks. */
  snapped = false;
  private long = false; private bits: THREE.Mesh[] = []; private since = 9;
  private worn = 0; private next = 0; private swapT = -1;
  private body: THREE.Mesh; private part: THREE.Mesh; private look: GunLook = GUNS[0]!;
  private kick = 0; private to = new THREE.Vector3(0, 0, -10); private base = new THREE.Vector3(); private sway = new THREE.Vector2(); private aim2 = new THREE.Vector2(); private m = new THREE.Matrix4();
  constructor(toy: THREE.Material, look: number) {
    this.body = new THREE.Mesh(undefined, toy); this.part = new THREE.Mesh(undefined, toy); this.obj.add(this.body); this.body.add(this.part);
    this.body.frustumCulled = this.part.frustumCulled = false; this.wear(look); this.next = this.worn;
  }
  get pitch(): number { return this.look.pitch; }
  get confetti(): number[] { return this.look.confetti; }
  /** Swap with a flourish. Safe to call every frame. true when a swap starts. */
  change(i: number): boolean {
    i = Math.max(0, Math.min(GUNS.length - 1, i));
    if (i === this.next) return false;
    this.next = i; if (this.swapT < 0 || this.swapT > SWAP / 2) { this.swapT = 0; this.long = this.worn === 0; }
    return true;
  }
  private wear(i: number): void {
    this.body.visible = true; this.body.scale.setScalar(1); for (const m of this.bits) m.visible = false;
    this.worn = Math.max(0, Math.min(GUNS.length - 1, i)); this.look = GUNS[this.worn]!;
    this.body.geometry.dispose(); this.part.geometry.dispose();
    const b = new Builder(); this.look.build(b); this.body.geometry = b.build();
    const p = this.look.part; this.part.visible = !!p; this.part.position.set(0, 0, 0); this.part.rotation.set(0, 0, 0); this.part.scale.setScalar(1);
    if (p) { const c = new Builder(); p.build(c); this.part.geometry = c.build(); this.part.position.set(...p.at); } else this.part.geometry = new THREE.BufferGeometry();
  }
  layout(tanH: number, tanV: number): void {
    const s = THREE.MathUtils.clamp(tanV * 1.5, 0.55, 0.95) * (tanH < 0.45 ? 0.75 : 1);
    this.obj.scale.setScalar(s); this.base.set(Math.min(tanH * 0.62, 0.62) * 1.0, -tanV * 0.93, -1.02);
  }
  /** The two halves, once they are flying. `u` runs 0..1. */
  private toss(u: number): void {
    this.bits.forEach((m, i) => { const s = i ? 1 : -1; m.visible = u > 0 && u < 1; m.position.set((i ? 0.5 : 0.12) * u, 1.75 * u - (i ? 1.5 : 1.9) * u * u, (i ? 0.1 : 0.22) * u); m.rotation.set(s * 4.6 * u + 0.3 * s, 0.8 * s * u, -3.4 * u * s); });
  }
  shoot(): void { this.kick = 1; this.since = 0; }
  /** `dir` is the aim in camera space. */
  update(dt: number, dir: THREE.Vector3, firing: boolean, calm: boolean, t: number): void {
    this.kick = Math.max(0, this.kick - dt * 8.5);
    // Down with the old one, up with the new one, a little past its place and back.
    let dip = 0, roll = 0;
    if (this.swapT >= 0) {
      const whole = this.long && !calm ? BREAK : SWAP; this.swapT += dt; let u = this.swapT / whole;
      if (whole === BREAK) {
        // It is held up, bends, and that is the end of it.
        if (u < CRACK) { const v = u / CRACK; dip = -0.12 * v; this.body.scale.set(1, 1 + 0.5 * v * v, 1 - 0.1 * v); } else if (this.worn === 0) {
          if (this.body.visible) { this.snapped = true; this.body.visible = false; this.body.scale.setScalar(1); if (!this.bits.length) for (const f of TWIG_BITS) { const b = new Builder(); f(b); const m = new THREE.Mesh(b.build(), this.body.material); m.frustumCulled = false; this.obj.add(m); this.bits.push(m); } }
          this.toss((u - CRACK) / 0.45); dip = -0.12;
        }
        u = u < CRACK + 0.45 ? Math.min(0.39, u) : 0.4 + ((u - CRACK - 0.45) / (0.55 - CRACK)) * 0.6;
      }
      if (u >= 0.4 && this.worn !== this.next) this.wear(this.next);
      if (u >= 1) { this.swapT = -1; this.arrived = true; this.long = false; } else if (u < 0.4) { if (whole === SWAP) dip = (u / 0.4) ** 2; } else { const v = (u - 0.4) / 0.6; dip = (1 - v) ** 2 - 0.18 * Math.sin(v * Math.PI) * v; roll = calm ? 0 : (1 - v) ** 2 * 2.6; }
    }
    const k = calm ? this.kick * this.kick * 0.3 : this.kick * this.kick, h = firing && !calm ? Math.sin(t * 60) * 0.004 : 0;
    this.sway.lerp(this.aim2.set(dir.x, dir.y), 1 - Math.exp(-dt * 18));
    this.obj.position.set(this.base.x + this.sway.x * 0.1, this.base.y + this.sway.y * 0.07 + h - k * 0.015 - dip * 0.62, this.base.z + k * 0.13);
    this.to.copy(dir).multiplyScalar(9);
    // Non-camera objects look down +z; the gun is modelled along -z.
    this.obj.quaternion.setFromRotationMatrix(this.m.lookAt(this.obj.position, this.to, this.obj.up)); this.obj.rotateX(k * 0.2 - dip * 0.5); if (roll) this.obj.rotateZ(roll);
    this.since += dt; const soft = this.look.jelly;
    // Rubber gives, then springs back past its shape a few times.
    if (soft) { const j = calm ? 0 : soft * Math.exp(-this.since * 7.5) * Math.cos(this.since * 31), w = calm ? 0 : 0.012 * Math.sin(t * 2.6); this.body.scale.set(1 + j * 0.55 + w, 1 + j * 0.55 - w, 1 - j * 0.7); }
    this.look.part?.move(this.part, k, calm ? 0 : t);
  }
  muzzle(out: THREE.Vector3): THREE.Vector3 { return this.body.localToWorld(out.set(...this.look.tip)); }
  get rubber(): boolean { return !!this.look.jelly; }
  get loud(): number { return this.look.loud ?? 1; }
  dispose(): void { this.obj.removeFromParent(); for (const m of this.bits) m.geometry.dispose(); this.body.geometry.dispose(); this.part.geometry.dispose(); }
}
