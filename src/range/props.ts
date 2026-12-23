import * as THREE from 'three';
import type { SfxName } from '../core/types';
import { Builder, PAL, rng32 } from './geo';
import { inPoly } from './hit';

/** Scenery that reacts when it is shot. It never pays and never costs: only the picture and the sound change. */
export type PropSpec = Spec & { /** Only on screens too narrow to see the others. */ near?: true };
type Spec =
  | { kind: 'sunflower'; x: number; y: number; z: number }
  /** With its pool. */
  | { kind: 'duck'; x: number; y: number; z: number }
  | { kind: 'cloth'; x: number; y: number; z: number; cut: Cut; color: number }
  /** White pickets from x rightwards, `step` apart. */
  | { kind: 'fence'; x: number; y: number; z: number; step: number }
  /** Stands on a house roof: ridge 6.05 up, slopes 2.7 deep and 2.5 high, before `s` scales it. */
  | { kind: 'chimney'; x: number; y: number; z: number; ry: number; s: number }
  | ToySpec
  /** A string of bulbs drawn by the zone, one instance each. They go out one at a time. */
  | { kind: 'bulbs'; x: number; y: number; z: number; mesh: THREE.InstancedMesh; r: number }
  /** One sheet of glass. w x h, or a round one of radius w. Faces +z before ry (then rx) turns it. */
  | { kind: 'pane'; x: number; y: number; z: number; ry: number; rx: number; w: number; h: number; round: boolean };
/**
 * Anything simple that should do something when shot.
 * knock: flies off, tumbles, can be hit again in the air. burst: nothing left but bits. squash: folds up flat, then springs back. spin: whirls round.
 */
export interface ToySpec {
  kind: 'toy'; act: 'knock' | 'burst' | 'squash' | 'spin'; x: number; y: number; z: number; ry?: number; s?: number;
  /** Builds it around its foot: or around its middle when it spins or already exists as `obj`. */
  make?(b: Builder): void; obj?: THREE.Object3D;
  /** A ball that counts as hitting it: how far its middle is above the foot, and its radius. In metres, before `s`. */
  up: number; r: number;
  chips: readonly number[]; n?: number; word?: string; sound: readonly (readonly [SfxName, number, number])[];
  /** spin: which way, how fast it turns by itself, and who else wants to know the angle. squash: how flat, and for how long. burst: metres within which everything else jumps too. */
  axis?: 'x' | 'y' | 'z'; idle?: number; turned?(a: number): void; flat?: number; stay?: number; boom?: number;
}
export type Cut = 'shirt' | 'towel' | 'trousers' | 'shorts';
export interface PropDeps { toy: THREE.Material; wind: { value: number }; calm(): boolean; rich(): boolean; /** Colour of every picket. Kept outside, so a trip to another zone does not wash it off. */ paint: Uint8Array; play(name: SfxName, volume: number, pitch: number, x: number): void; say(at: THREE.Vector3, text: string, dy: number): void }

const GONE = 20, GLAZE = 45, FLAT = 15, PEG = 10, HOLES = 12, HISS = 1.2;
/** For this long after a prop has gone, a quick second shot at the same spot is still play, not a stray. */
const GRACE = 0.7;
const GLASS = 0x9fd6ea, mix = THREE.MathUtils.lerp, unit = (u: number): number => Math.max(0, Math.min(1, u)), rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** 0 to 1 with a bounce past the end. */
const spring = (u: number): number => u >= 1 ? 1 : 1 - Math.exp(-5 * u) * Math.cos(u * 11);

// ---------- Flying bits ----------
const F = 13;
/** Petals, seeds, splinters and puffs. Two draw calls, and none at all while nothing flies. */
export class Bits {
  readonly group = new THREE.Group();
  private chip: THREE.InstancedMesh; private puff: THREE.InstancedMesh; private p = new Float32Array(130 * F); private b = new Float32Array(22 * 8); private ni = 0; private nb = 0; private left = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color(); private zero = new THREE.Matrix4().makeScale(0, 0, 0);
  constructor() {
    const kite = new THREE.BufferGeometry(); kite.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0, -0.45, 0.1, 0.12, 0.45, 0.1, 0.12, 0, -0.8, 0, 0.45, 0.1, 0.12, -0.45, 0.1, 0.12], 3)); kite.computeVertexNormals();
    this.chip = new THREE.InstancedMesh(kite, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, emissive: 0x3a3a3a }), 130); this.puff = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ emissive: 0x6a6a60 }), 22);
    for (const k of [this.chip, this.puff]) { k.frustumCulled = false; k.visible = false; for (let i = 0; i < k.count; i++) { k.setMatrixAt(i, this.zero); k.setColorAt(i, this.c.set(0xffffff)); } this.group.add(k); }
  }
  get busy(): boolean { return this.left > 0; }
  /** `drag` 0 falls like a stone, 4 flutters. */
  fling(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: number, size: number, life: number, drag: number, grav: number): void {
    const i = this.ni, j = i * F, p = this.p; this.ni = (i + 1) % 130; this.left = Math.max(this.left, life);
    p[j] = x; p[j + 1] = y; p[j + 2] = z; p[j + 3] = vx; p[j + 4] = vy; p[j + 5] = vz; p[j + 6] = life; p[j + 7] = life; p[j + 8] = size; p[j + 9] = (Math.random() - 0.5) * 16; p[j + 10] = drag; p[j + 11] = grav; p[j + 12] = Math.random() * 6;
    this.chip.setColorAt(i, this.c.set(color)); this.chip.instanceColor!.needsUpdate = true;
  }
  cloud(x: number, y: number, z: number, vx: number, vy: number, color: number, size: number, life: number): void {
    const i = this.nb, j = i * 8, b = this.b; this.nb = (i + 1) % 22; this.left = Math.max(this.left, life);
    b[j] = x; b[j + 1] = y; b[j + 2] = z; b[j + 3] = vx; b[j + 4] = vy; b[j + 5] = life; b[j + 6] = life; b[j + 7] = size;
    this.puff.setColorAt(i, this.c.set(color)); this.puff.instanceColor!.needsUpdate = true;
  }
  private guard: Float32Array = new Float32Array(0); private guards = 0; private eye = new THREE.Vector3();
  /** Would a ball here be in front of a live target? */
  hides(x: number, y: number, z: number, r: number): boolean {
    const g = this.guard, d = Math.max(0.1, this.eye.z - z), u = (x - this.eye.x) / d, v = (y - this.eye.y) / d, pad = r / d;
    for (let k = 0; k < this.guards * 4; k += 4) if (d - r < g[k + 3]! && Math.abs(u - g[k]!) < g[k + 2]! + pad && Math.abs(v - g[k + 1]!) < g[k + 2]! + pad) return true;
    return false;
  }
  /** `guard` holds x/depth, y/depth, reach and depth of every live target. Whatever flies in front of one is not drawn. */
  watch(guard: Float32Array, n: number, eye: THREE.Vector3): void { this.guard = guard; this.guards = n; this.eye.copy(eye); }
  update(dt: number, gravity: number): void {
    this.chip.visible = this.puff.visible = this.left > 0; if (this.left <= 0) return;
    this.left -= dt;
    const p = this.p, b = this.b;
    for (let i = 0, j = 0; i < 130; i++, j += F) {
      if (p[j + 6]! <= 0) continue;
      p[j + 6]! -= dt; const slow = Math.exp(-p[j + 10]! * dt), t = p[j + 6]!;
      p[j + 3]! *= slow; p[j + 4] = p[j + 4]! * slow - p[j + 11]! * gravity * dt; p[j + 5]! *= slow;
      p[j]! += p[j + 3]! * dt; p[j + 1]! += p[j + 4]! * dt; p[j + 2]! += p[j + 5]! * dt;
      if (p[j + 1]! < 0.03) { p[j + 1] = 0.03; p[j + 3]! *= 0.6; p[j + 5]! *= 0.6; p[j + 4]! *= -0.25; p[j + 9]! *= 0.6; }
      const s = p[j + 8]! * Math.min(1, (t / p[j + 7]!) * 4), a = p[j + 12]! + (p[j + 7]! - t) * p[j + 9]!;
      if (t <= 0 || this.hides(p[j]!, p[j + 1]!, p[j + 2]!, s)) { this.chip.setMatrixAt(i, this.zero); continue; }
      this.chip.setMatrixAt(i, this.m.compose(this.v.set(p[j]!, p[j + 1]!, p[j + 2]!), this.q.setFromEuler(this.e.set(a, a * 0.6 + i, a * 0.8)), this.s.setScalar(s)));
    }
    for (let i = 0, j = 0; i < 22; i++, j += 8) {
      if (b[j + 5]! <= 0) continue;
      b[j + 5]! -= dt; const u = 1 - b[j + 5]! / b[j + 6]!, slow = Math.exp(-5 * dt); b[j + 3]! *= slow; b[j + 4]! *= slow; b[j]! += b[j + 3]! * dt; b[j + 1]! += b[j + 4]! * dt;
      // Swells at once, then shrinks away. No see-through layers to sort.
      const s = b[j + 7]! * (u < 0.25 ? 0.35 + 2.6 * u : 1 - ((u - 0.25) / 0.75) ** 2);
      if (u >= 1 || this.hides(b[j]!, b[j + 1]!, b[j + 2]!, s)) { this.puff.setMatrixAt(i, this.zero); continue; }
      this.puff.setMatrixAt(i, this.m.compose(this.v.set(b[j]!, b[j + 1]!, b[j + 2]!), this.q.setFromEuler(this.e.set(i, i * 2, u)), this.s.setScalar(s)));
    }
    this.chip.instanceMatrix.needsUpdate = this.puff.instanceMatrix.needsUpdate = true;
  }
  dispose(): void { for (const k of [this.chip, this.puff]) { k.geometry.dispose(); (k.material as THREE.Material).dispose(); k.dispose(); } }
}

// ---------- One prop ----------
abstract class Prop {
  readonly root = new THREE.Group(); abstract readonly kind: PropSpec['kind'];
  /** Middle of it, and seconds since it was struck. -1 = as good as new. */
  readonly at = new THREE.Vector3(); t = -1; near = false;
  constructor(protected k: PropDeps, protected bits: Bits) {}
  /** Distance to it along the shot, or -1. `pad` is an angle. */
  abstract ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number;
  abstract struck(p: THREE.Vector3): void;
  abstract update(dt: number, time: number, gravity: number): void;
  abstract dispose(): void;
  /** Half the visible width at 10 m, in metres. */
  layout(_half: number): void { /* most things stay put */ }
  /** How many bits to throw. */
  protected some(n: number): number { return Math.max(1, Math.round(n * (this.k.calm() ? 0.15 : this.k.rich() ? 1 : 0.6))); }
  protected ball(o: THREE.Vector3, d: THREE.Vector3, x: number, y: number, z: number, r: number): number {
    const ox = x - o.x, oy = y - o.y, oz = z - o.z, t = ox * d.x + oy * d.y + oz * d.z; if (t <= 0) return -1;
    return ox * ox + oy * oy + oz * oz - t * t <= r * r ? t : -1;
  }
}

class Sunflower extends Prop {
  readonly kind = 'sunflower'; private head: THREE.Mesh; private stalk: THREE.Mesh; private sway = 0; private side = 1;
  constructor(k: PropDeps, bits: Bits, s: PropSpec, i: number) {
    super(k, bits); this.at.set(s.x, s.y, s.z + 0.07); this.root.position.set(s.x, 0, s.z);
    const b = new Builder(rng32(i + 5)).bar(0, 0, 0, 0, s.y, 0, 0.03, 0x4f8f3a, 5).add(new THREE.SphereGeometry(1, 6, 4), 0x5fa045, 0.2, s.y * 0.49, 0.03, { sx: 0.2, sy: 0.035, sz: 0.1, rz: 0.5 }).add(new THREE.SphereGeometry(1, 6, 4), 0x5fa045, -0.2, s.y * 0.67, 0.03, { sx: 0.2, sy: 0.035, sz: 0.1, rz: -0.5 }).cone(0.05, 0.08, 5, 0x3f7a2e, 0, s.y, 0.02);
    const h = new Builder(), n = 12;
    for (let j = 0; j < n * 2; j++) { const a = (j / (n * 2)) * Math.PI * 2; h.add(new THREE.ConeGeometry(0.066, 0.19, 4), j % 2 ? 0xe99b16 : PAL.mustard, Math.cos(a) * 0.2, Math.sin(a) * 0.2, j % 2 ? -0.015 : 0, { rz: a - Math.PI / 2, sz: 0.35 }); }
    h.cyl(0.15, 0.15, 0.07, 10, 0x5c3a22, 0, 0, 0.01, { rx: Math.PI / 2 }).cyl(0.085, 0.085, 0.09, 8, 0x3e2615, 0, 0, 0.012, { rx: Math.PI / 2 });
    this.stalk = new THREE.Mesh(b.build(), k.toy); this.head = new THREE.Mesh(h.build(), k.toy); this.head.position.set(0, s.y, 0.07); this.head.rotation.x = -0.22;
    for (const m of [this.stalk, this.head]) m.castShadow = m.receiveShadow = true; this.stalk.add(this.head); this.root.add(this.stalk);
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number {
    const p = this.at, r = pad * p.distanceTo(o); if (this.t < GRACE) return this.ball(o, d, p.x, p.y, p.z, 0.3 + r);
    // Only a bare stalk to twang.
    const t = (this.root.position.z - o.z) / d.z, x = o.x + d.x * t, y = o.y + d.y * t; return t > 0 && Math.abs(x - p.x) < 0.07 + r && y > 0 && y < p.y + 0.05 ? t : -1;
  }
  struck(p: THREE.Vector3): void {
    const { at, k, bits } = this; this.sway = k.calm() ? 0.25 : 1; this.side = p.x < at.x ? 1 : -1;
    if (this.t >= 0) { if (this.t > 0.15) k.play('cloth', 0.3, 1.5, at.x); return; }
    this.t = 0; this.head.visible = false; k.play('poof', 1, rnd(0.92, 1.1), at.x); k.say(at, 'POOF!', this.near ? 80 : -14); // the low ones have cans right above them, so the word stops short of the rail
    for (let i = this.some(9); i > 0; i--) { const a = i * 2.4, r = Math.sqrt(i / 9); bits.cloud(at.x + Math.cos(a) * r * 0.2, at.y + Math.sin(a) * r * 0.2, at.z, Math.cos(a) * r * 3.2, Math.sin(a) * r * 3 + 0.5, i % 3 ? 0xfff4d2 : 0xffdf7e, rnd(0.2, 0.34), rnd(0.45, 0.65)); }
    for (let i = this.some(34); i > 0; i--) { const a = rnd(0, 6.283), v = rnd(2.2, 6.5); bits.fling(at.x + Math.cos(a) * 0.15, at.y + Math.sin(a) * 0.15, at.z, Math.cos(a) * v, Math.sin(a) * v + 1.4, rnd(-1.5, 0.6), i % 3 ? PAL.mustard : 0xffdf5e, rnd(0.075, 0.125), rnd(1.1, 2), 3.6, 3.4); }
    for (let i = this.some(16); i > 0; i--) { const a = rnd(0, 6.283), v = rnd(1.5, 5); bits.fling(at.x, at.y, at.z, Math.cos(a) * v, Math.sin(a) * v + 1.5, rnd(-1.5, 0.6), 0x3e2615, rnd(0.03, 0.05), rnd(0.7, 1.2), 0.6, 9.8); }
  }
  update(dt: number, time: number): void {
    if (this.sway > 0) { this.sway = Math.max(0, this.sway * Math.exp(-dt * 1.9) - dt * 0.02); this.stalk.rotation.z = this.side * -0.3 * this.sway * Math.cos(time * 17); this.stalk.rotation.x = 0.14 * this.sway * Math.sin(time * 13); }
    if (this.t < 0) return;
    this.t += dt; if (this.t < GONE) return;
    const u = (this.t - GONE) / 0.8;
    if (!this.head.visible) { this.head.visible = true; this.k.play('pop', 0.16, 1.7, this.at.x); }
    this.head.scale.setScalar(this.k.calm() ? 1 : Math.max(0.05, spring(u))); if (u >= 1) this.t = -1;
  }
  dispose(): void { this.head.geometry.dispose(); this.stalk.geometry.dispose(); }
}

class Pane extends Prop {
  readonly kind = 'pane'; private mesh: THREE.Mesh; private whole: THREE.BufferGeometry; private jag: THREE.BufferGeometry; private inv = new THREE.Matrix4(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private m = new THREE.Matrix4(); private w: number; private h: number; private round: boolean;
  constructor(k: PropDeps, bits: Bits, s: Extract<PropSpec, { kind: 'pane' }>, i: number) {
    super(k, bits); this.w = s.w; this.h = s.h; this.round = s.round; this.at.set(s.x, s.y, s.z); this.root.position.copy(this.at); this.root.rotation.set(s.rx, s.ry, 0, 'YXZ');
    const r = rng32(i * 7 + 3), W = s.w / 2, H = s.h / 2, tri = (b: Builder, c: number, ...p: number[]): void => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); b.add(g, c); };
    const a = new Builder(), j = new Builder();
    if (s.round) {
      a.add(new THREE.CircleGeometry(s.w, 12), GLASS); tri(a, 0xd3eef7, -s.w * 0.6, s.w * 0.1, 0.004, s.w * 0.1, s.w * 0.75, 0.004, -s.w * 0.3, s.w * 0.7, 0.004);
      for (let n = 0; n < 9; n++) { const q = (n / 9) * 6.283, e = q + 0.62, f = 0.3 + r() * 0.45, o = q + 0.15 + r() * 0.35; tri(j, GLASS, Math.cos(q) * s.w, Math.sin(q) * s.w, 0, Math.cos(e) * s.w, Math.sin(e) * s.w, 0, Math.cos(o) * s.w * f, Math.sin(o) * s.w * f, 0); }
    } else {
      a.add(new THREE.PlaneGeometry(s.w, s.h), GLASS); for (const [x, g] of [[-0.5, 0.34], [0.15, 0.16]] as const) { const x0 = x * W, e = g * W, up = H * 0.86; tri(a, 0xc9eaf5, x0 - W * 0.35, -up * 0.5, 0.004, x0 - W * 0.35 + e, -up * 0.5, 0.004, x0 + W * 0.35 + e, up, 0.004, x0 - W * 0.35, -up * 0.5, 0.004, x0 + W * 0.35 + e, up, 0.004, x0 + W * 0.35, up, 0.004); }
      // Teeth all round the frame, longest at the bottom.
      const side = (ax: number, ay: number, bx: number, by: number, nx: number, ny: number, n: number, deep: number): void => { for (let q = 0; q < n; q++) { const u = q / n, v = (q + 0.75 + r() * 0.25) / n, w = mix(u, v, 0.25 + r() * 0.5), l = deep * (0.35 + r() * 0.65); tri(j, q % 2 ? GLASS : 0xb9e2f0, mix(ax, bx, u), mix(ay, by, u), 0, mix(ax, bx, v), mix(ay, by, v), 0, mix(ax, bx, w) + nx * l, mix(ay, by, w) + ny * l, 0); } };
      side(-W, -H, W, -H, 0, 1, 4, s.h * 0.42); side(W, -H, W, H, -1, 0, 3, s.w * 0.3); side(W, H, -W, H, 0, -1, 3, s.h * 0.24); side(-W, H, -W, -H, 1, 0, 3, s.w * 0.3);
    }
    this.whole = a.build(); this.jag = j.build(); this.mesh = new THREE.Mesh(this.whole, k.toy); this.mesh.receiveShadow = true; this.root.add(this.mesh); this.root.updateMatrixWorld(true); this.m.copy(this.root.matrixWorld); this.inv.copy(this.m).invert();
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number {
    const a = this.a.copy(o).applyMatrix4(this.inv), b = this.b.copy(d).transformDirection(this.inv); if (b.z >= -0.02) return -1;
    // The frame and the glazing bar count as glass: nobody aims at a bar.
    const t = -a.z / b.z, x = a.x + b.x * t, y = a.y + b.y * t, e = pad * t + 0.05; return this.round ? (Math.hypot(x, y) < this.w + e ? t : -1) : Math.abs(x) < this.w / 2 + e && Math.abs(y) < this.h / 2 + e ? t : -1;
  }
  struck(p: THREE.Vector3): void {
    const { k, bits, at } = this;
    if (this.t >= 0) { if (this.t > 0.2) k.play('plink', 0.12, 0.45 + Math.random() * 0.2, at.x); return; } // straight in, and something rattles inside
    this.t = 0; this.mesh.geometry = this.jag; k.play('glass', 0.9, rnd(0.92, 1.12), at.x);
    const W = this.round ? this.w * 1.5 : this.w, H = this.round ? this.w * 1.5 : this.h, s = Math.sqrt(W * H);
    for (let i = this.some(20); i > 0; i--) {
      const q = this.a.set(rnd(-0.5, 0.5) * W, rnd(-0.5, 0.5) * H, 0.03).applyMatrix4(this.m), n = this.b.set(rnd(-0.6, 0.6), 0, rnd(0.4, 1.7)).transformDirection(this.m).multiplyScalar(rnd(0.5, 1.7));
      bits.fling(q.x, q.y, q.z, n.x + (q.x - p.x) * 1.6, (q.y - p.y) * 2 + rnd(0.2, 1.6), n.z, i % 3 === 0 ? 0xe4f6fb : i % 3 === 1 ? GLASS : 0x7fc3dc, s * rnd(0.09, 0.2), rnd(0.9, 1.5), 0.2, 9.8);
    }
  }
  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt; if (this.t < GLAZE) return;
    if (this.mesh.geometry !== this.whole) { this.mesh.geometry = this.whole; this.k.play('plink', 0.07, 2.2, this.at.x); }
    const u = (this.t - GLAZE) / 0.35; this.mesh.scale.y = this.k.calm() ? 1 : Math.max(0.02, unit(u)); if (u >= 1) { this.mesh.scale.y = 1; this.t = -1; }
  }
  dispose(): void { this.whole.dispose(); this.jag.dispose(); }
}

class Duck extends Prop {
  readonly kind = 'duck'; private mesh: THREE.Mesh; private flat: THREE.Mesh; private body = new THREE.Group(); private pool: THREE.Mesh; /** Where it floats, measured from the middle of the pool. */ private home = new THREE.Vector3(0.1, 0.29, 0.08); private size = 1; private wide: THREE.Vector3; private poke = 0; private puffs = 0;
  constructor(k: PropDeps, bits: Bits, s: PropSpec) {
    super(k, bits); this.wide = new THREE.Vector3(s.x, s.y, s.z); this.body.position.copy(this.home); this.root.add(this.body);
    this.pool = new THREE.Mesh(new Builder().cyl(1, 1, 0.28, 14, PAL.lift, 0, 0.14, 0).cyl(0.88, 0.88, 0.02, 14, 0x9fe0f2, 0, 0.285, 0).cyl(1.03, 1.03, 0.06, 14, PAL.mustard, 0, 0.27, 0, { sy: 0.8 }).build(), k.toy); this.pool.castShadow = this.pool.receiveShadow = true; this.root.add(this.pool);
    const Y = PAL.mustard, eye = (b: Builder, x: number, y: number, z: number, r: number): void => { b.ico(r, 1, 0xffffff, x, y, z).ico(r * 0.6, 0, 0x1d2333, x + r * 0.35, y + r * 0.2, z + Math.sign(z) * r * 0.6); };
    const b = new Builder().ico(0.2, 1, Y, 0, 0.12, 0, { sx: 1.22, sy: 0.82 }).cone(0.1, 0.2, 5, Y, -0.24, 0.22, 0, { rz: 0.9, sz: 0.8 }).ico(0.09, 1, 0xf09a1f, -0.03, 0.14, 0.15, { sx: 1.5, sy: 0.8, sz: 0.7 }).ico(0.09, 1, 0xf09a1f, -0.03, 0.14, -0.15, { sx: 1.5, sy: 0.8, sz: 0.7 }).ico(0.135, 1, Y, 0.14, 0.34, 0).cone(0.065, 0.13, 6, PAL.tomato, 0.31, 0.32, 0, { rz: -Math.PI / 2, sx: 0.6 });
    eye(b, 0.21, 0.38, 0.09, 0.034); eye(b, 0.21, 0.38, -0.09, 0.034);
    // What is left: a puddle of duck, looking up at you.
    const f = new Builder(), blob = (r: number, x: number, z: number, h: number, c: number, sd: number): void => { const g = new THREE.CylinderGeometry(r * 0.9, r, h, 15), p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), q = 1 + 0.16 * Math.sin(a * 4 + sd) + 0.09 * Math.sin(a * 7); p.setX(i, p.getX(i) * q); p.setZ(i, p.getZ(i) * q); } f.add(g, c, x, h / 2, z); };
    blob(0.34, 0, 0, 0.035, Y, 1); blob(0.17, 0.3, 0.1, 0.05, Y, 2); blob(0.11, -0.12, 0.17, 0.05, 0xf09a1f, 3); f.cyl(0.075, 0.085, 0.03, 7, PAL.tomato, 0.47, 0.03, 0.16, { sx: 1.5 });
    f.ico(0.045, 1, 0xffffff, 0.27, 0.075, 0.16).ico(0.045, 1, 0xffffff, 0.37, 0.075, 0.14).ico(0.022, 0, 0x1d2333, 0.26, 0.09, 0.197).ico(0.022, 0, 0x1d2333, 0.385, 0.105, 0.175);
    this.mesh = new THREE.Mesh(b.build(), k.toy); this.flat = new THREE.Mesh(f.build(), k.toy); this.flat.visible = false; for (const m of [this.mesh, this.flat]) { m.castShadow = true; m.rotation.order = 'YXZ'; this.body.add(m); }
    this.layout(6);
  }
  /** The pool slides in and forward as the view narrows, so the duck is always there to be shot. */
  layout(half: number): void { const u = unit((5 - half) / 1.3), w = this.wide; this.size = mix(1, 0.8, u); this.root.position.set(mix(w.x, -1.1, u), w.y, mix(w.z, -5.5, u)); this.root.scale.setScalar(this.size); this.at.copy(this.home); this.at.y += 0.17; this.at.multiplyScalar(this.size).add(this.root.position); }
  private ball2(o: THREE.Vector3, d: THREE.Vector3, x: number, y: number, r: number, pad: number): number { const p = this.root.position, b = this.body.position, s = this.size; return this.ball(o, d, p.x + (b.x + x) * s, p.y + (b.y + y) * s, p.z + b.z * s, r * s + pad); }
  private drops(n: number, vx: number, vy: number): void { const p = this.root.position, h = this.home, s = this.size; for (let i = this.some(n); i > 0; i--) this.bits.fling(p.x + (h.x + rnd(-0.15, 0.15)) * s, p.y + (h.y + 0.05) * s, p.z + h.z * s, rnd(-vx, vx), rnd(1, vy), rnd(-vx, vx) * 0.6, 0xbfeaff, 0.035, 0.6, 0.3, 9.8); }
  ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number { const r = pad * this.at.distanceTo(o); return this.flat.visible ? this.ball2(o, d, 0.05, 0.02, 0.3, r) : Math.max(this.ball2(o, d, 0, 0.12, 0.24, r), this.ball2(o, d, 0.14, 0.34, 0.16, r)); }
  struck(): void {
    const { k, at } = this;
    if (this.t >= 0) { if (this.t > HISS + 0.1 && this.t < HISS + FLAT) { this.poke = 1; k.play('splash', 0.25, 1.7, at.x); this.drops(5, 1, 2.2); } return; }
    this.t = 0; this.puffs = 0; k.play('deflate', 1, 1, at.x);
  }
  update(dt: number, time: number): void {
    const { k, home: h, mesh: m, flat: f, body: g, root: { position: p }, size: s } = this, calm = k.calm(), bob = calm ? 0 : 0.012 * Math.sin(time * 1.7);
    if (this.t < 0) { g.position.y = h.y + bob; m.rotation.y = calm ? -0.35 : -0.35 + 0.4 * Math.sin(time * 0.35); return; }
    this.t += dt; const t = this.t;
    if (t < HISS) {
      if (calm) { const u = unit(t / 0.9); m.scale.set(1 + 0.3 * u, 1 - 0.85 * u, 1 + 0.3 * u); } else if (t < 0.1) { const u = t / 0.1; m.scale.set(1 + 0.35 * u, 1 - 0.4 * u, 1 + 0.35 * u); } else if (t < 1.02) {
        // Off round the pool, one hop and one rude noise at a time.
        const v = (t - 0.1) / 0.92, a = v * 6.283 * 2.6, r = 0.52 * Math.sin(v * Math.PI), q = (t - 0.1) / 0.105, beat = 1 - (q % 1), size = mix(1.05, 0.62, v);
        g.position.set(h.x + Math.sin(a) * r, h.y + 0.3 * Math.abs(Math.sin(q * Math.PI)) * (1 - v * 0.7), h.z + (1 - Math.cos(a)) * r * 0.5 - r * 0.25);
        m.rotation.set(0.5 * Math.sin(q * 5.1), -a * 1.6, 0.65 * Math.sin(q * 3.7) + 0.3); m.scale.set(size * (1 + 0.28 * beat), size * mix(1, 0.6, v) * (1 - 0.22 * beat), size * (1 + 0.18 * beat));
        if (Math.floor(q) > this.puffs) { this.puffs = Math.floor(q); this.bits.cloud(p.x + (g.position.x - Math.cos(m.rotation.y) * 0.25) * s, p.y + (g.position.y + 0.12) * s, p.z + (g.position.z + Math.sin(m.rotation.y) * 0.25) * s, -Math.cos(m.rotation.y) * 1.6, 0.4, 0xffffff, 0.085, 0.35); }
      }
      if (t >= 1.02) {
        if (!f.visible) { f.visible = true; m.visible = false; g.position.copy(h); this.poke = 1; if (!calm) this.drops(8, 1.6, 2.4); k.play('splash', 0.3, 1.5, this.at.x); }
      }
    }
    if (f.visible) { this.poke = Math.max(0, this.poke - dt * 2.4); const w = calm ? 0 : this.poke * Math.sin(time * 26) * 0.35; f.scale.set(1 + w * 0.5 - this.poke * 0.12, 1 + this.poke * 0.9 - w, 1 + w * 0.5); g.position.y = h.y + bob * 0.7; f.rotation.y = calm ? 0 : 0.12 * Math.sin(time * 0.5); }
    const u = (t - HISS - FLAT) / 1.05; if (u < 0) return;
    // Three strokes of the pump, then plop: duck.
    if (f.visible) { f.visible = false; m.visible = true; m.rotation.set(0, -0.35, 0); this.puffs = -1; this.poke = 0; }
    if (calm) { m.scale.setScalar(1); this.t = -1; return; }
    const n = Math.min(2, Math.floor(u * 3)), e = n + spring(unit(u * 3 - n)), full = e / 3;
    if (n > this.puffs) { this.puffs = n; k.play(n < 2 ? 'blower' : 'pop', n < 2 ? 0.35 : 0.3, 1.3 + n * 0.25, this.at.x); }
    m.scale.set(mix(1.3, 1, full), mix(0.12, 1, full), mix(1.3, 1, full)); g.position.y = h.y + bob;
    if (u >= 1) { m.scale.setScalar(1); this.t = -1; }
  }
  dispose(): void { this.pool.geometry.dispose(); this.mesh.geometry.dispose(); this.flat.geometry.dispose(); }
}

/** Outlines, hung from y = 0. */
const CUTS: Record<Cut, readonly (readonly [number, number])[]> = {
  shirt: [[-0.16, 0], [-0.34, -0.17], [-0.27, -0.35], [-0.19, -0.28], [-0.2, -0.82], [0.2, -0.82], [0.19, -0.28], [0.27, -0.35], [0.34, -0.17], [0.16, 0], [0.09, -0.07], [-0.09, -0.07]],
  towel: [[-0.25, 0], [-0.25, -0.74], [0.25, -0.74], [0.25, 0]],
  trousers: [[-0.25, 0], [-0.31, -0.96], [-0.06, -0.96], [0, -0.36], [0.06, -0.96], [0.31, -0.96], [0.25, 0]],
  shorts: [[-0.21, 0], [-0.26, -0.54], [-0.04, -0.54], [0, -0.27], [0.04, -0.54], [0.26, -0.54], [0.21, 0]],
};
class Cloth extends Prop {
  readonly kind = 'cloth'; holes = 0; private mesh: THREE.Mesh; private mat: THREE.MeshLambertMaterial; private u = { uHole: { value: Array.from({ length: HOLES }, () => new THREE.Vector4()) }, uN: { value: 0 }, uPh: { value: 0 }, uWind: { value: 0 } };
  private kick = 0; private twist = 0; private pts: readonly (readonly [number, number])[]; private tall: number; private inv = new THREE.Matrix4(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private fall = 0; private color: number;
  constructor(k: PropDeps, bits: Bits, s: Extract<PropSpec, { kind: 'cloth' }>, i: number) {
    super(k, bits); this.pts = CUTS[s.cut]; this.tall = -Math.min(...this.pts.map((p) => p[1])); this.color = s.color; this.at.set(s.x, s.y - this.tall / 2, s.z); this.root.position.set(s.x, s.y, s.z); this.u.uPh.value = i * 1.9; this.u.uWind = k.wind;
    this.mat = new THREE.MeshLambertMaterial({ color: s.color, side: THREE.DoubleSide });
    this.mat.onBeforeCompile = (q) => {
      Object.assign(q.uniforms, this.u);
      q.vertexShader = q.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind, uPh; varying vec2 vCloth;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = position.xy; transformed.x -= position.y * 0.07 * sin(uWind * 1.7 + uPh); transformed.z -= position.y * 0.05 * sin(uWind * 1.3 + uPh);');
      // Real holes, a little ragged, with a scorched-looking hem.
      q.fragmentShader = q.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 uHole[${HOLES}]; uniform int uN; varying vec2 vCloth;`).replace('#include <color_fragment>', `#include <color_fragment>
        float hem = 1.0;
        for (int i = 0; i < ${HOLES}; i++) { if (i >= uN) break; vec2 q = vCloth - uHole[i].xy; float a = atan(q.y, q.x), e = uHole[i].z * (1.0 + 0.07 * sin(a * 3.0 + uHole[i].w) + 0.06 * sin(a * 8.0 + uHole[i].w * 2.0)), d = length(q); if (d < e) discard; hem = min(hem, (d - e) / (uHole[i].z * 0.42)); }
        diffuseColor.rgb *= mix(0.5, 1.0, smoothstep(0.0, 1.0, hem));`);
    };
    this.mat.customProgramCacheKey = () => 'cloth';
    this.mesh = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(this.pts.map((p) => new THREE.Vector2(p[0], p[1])))), this.mat); this.mesh.castShadow = this.mesh.receiveShadow = true; this.root.add(this.mesh); this.root.updateMatrixWorld(true);
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number {
    if (this.t > GRACE) return -1;
    const m = this.t < 0 ? this.mesh : this.root; this.inv.copy(m.matrixWorld).invert(); const a = this.a.copy(o).applyMatrix4(this.inv), b = this.b.copy(d).transformDirection(this.inv), t = -a.z / b.z; if (t <= 0) return -1;
    const y = a.y + b.y * t, x = a.x + b.x * t + y * 0.07 * Math.sin(this.k.wind.value * 1.7 + this.u.uPh.value); this.a.set(x, y, 0);
    // A gap between the legs is not the trousers, but it is close enough to be play.
    const e = pad * t + 0.02; return inPoly(this.pts, x, y) || inPoly(this.pts, x - e, y) || inPoly(this.pts, x + e, y) || inPoly(this.pts, x, y - e) || inPoly(this.pts, x, y + e) ? t : -1;
  }
  /** Straight after its own ray(), so `a` still holds where on the cloth it struck. */
  struck(p: THREE.Vector3): void {
    if (this.t >= 0) return;
    const { k, bits } = this, x = this.a.x, y = this.a.y; this.u.uHole.value[this.holes]!.set(x, y, rnd(0.052, 0.068), Math.random() * 6); this.u.uN.value = ++this.holes;
    this.kick = k.calm() ? 0.12 : 1; this.twist = x * 1.6; k.play('cloth', 1, rnd(0.9, 1.12), p.x);
    for (let i = this.some(5); i > 0; i--) bits.fling(p.x, p.y, p.z - 0.05, rnd(-0.9, 0.9), rnd(0, 1.4), rnd(-1.8, -0.4), this.color, rnd(0.025, 0.045), rnd(0.5, 0.9), 3, 4);
    if (this.holes >= HOLES) { this.t = 0; this.fall = 0; k.play('snap', 0.25, 1.4, p.x); }
  }
  update(dt: number, time: number): void {
    const m = this.mesh, calm = this.k.calm();
    if (this.kick > 0) { this.kick = Math.max(0, this.kick * Math.exp(-dt * 2.6) - dt * 0.03); const c = Math.cos(time * 10); m.rotation.x = 0.55 * this.kick * (this.near ? -Math.abs(c) : c); m.rotation.y = this.twist * this.kick * Math.cos(time * 12); }
    if (this.t < 0) return;
    this.t += dt; const t = this.t, w = 0.24;
    if (t < 0.2) return;
    if (t < 1.5 && m.visible) {
      // One peg lets go, it swings from the other, and down it comes behind the fence.
      if (calm) { m.visible = false; return; }
      if (t < 0.55) { const u = (t - 0.2) / 0.35, a = u * u * 1.15, s = this.twist > 0 ? -1 : 1; m.rotation.z = s * -a; m.position.set(-s * w * Math.cos(a) + s * w, -w * Math.sin(a), 0); } else { this.fall += dt * 9.8; m.position.y -= this.fall * dt; m.position.z += this.near ? dt * 0.5 : -dt * 0.25; m.rotation.x += dt * 1.6; m.scale.y = Math.max(0.35, m.scale.y - dt * 0.8); if (m.position.y < -this.root.position.y + 0.25) m.visible = false; }
      return;
    }
    if (t < PEG) return;
    if (!m.visible) { this.holes = this.u.uN.value = 0; this.kick = 0; m.visible = true; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); this.k.play('cloth', 0.25, 1.4, this.at.x); }
    const u = (t - PEG) / 0.7; m.scale.set(1, calm ? 1 : Math.max(0.05, spring(u)), 1); if (u >= 1) { m.scale.setScalar(1); this.t = -1; }
  }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); }
}

/** White first. A touch softer than the cans' labels, which stand right above. */
export const PAINTS = [0xf3efe2, 0xe9705c, 0xf9cf6a, 0x5f8bd6, 0x93d8bc, 0xf4abb6] as const;
export const PICKETS = 118;
const SPIN = 0.45;
class Fence extends Prop {
  readonly kind = 'fence'; private m: THREE.InstancedMesh; private hit = -1; private x0: number; private step: number;
  /** Per board: seconds into its spin or -1, angle it set off from, angle it is going to, height, lean, shade. */
  private s = new Float32Array(PICKETS * 6); private m4 = new THREE.Matrix4(); private e = new THREE.Euler(0, 0, 0, 'ZYX'); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private z = new THREE.Vector3(); private c = new THREE.Color();
  constructor(k: PropDeps, bits: Bits, d: Extract<PropSpec, { kind: 'fence' }>) {
    super(k, bits); this.x0 = d.x; this.step = d.step; this.root.position.set(0, d.y, d.z); this.at.set(0, 0.55, d.z);
    this.m = new THREE.InstancedMesh(new Builder().box(0.2, 1, 0.05, 0xffffff).build(), k.toy, PICKETS); this.m.castShadow = this.m.receiveShadow = true; this.m.frustumCulled = false; this.root.add(this.m);
    const r = rng32(31), s = this.s;
    for (let i = 0; i < PICKETS; i++) { const j = i * 6; s[j] = -1; s[j + 3] = 1.03 + r() * 0.03; s[j + 4] = (r() - 0.5) * 0.03; s[j + 5] = 0.95 + r() * 0.1; this.set(i, 0); this.tint(i, k.paint[i]!); }
  }
  private set(i: number, a: number): void { const s = this.s, j = i * 6; this.m.setMatrixAt(i, this.m4.compose(this.p.set(this.x0 + i * this.step, 0.54, 0), this.q.setFromEuler(this.e.set(0, a, s[j + 4]!)), this.z.set(1, s[j + 3]!, 1))); this.m.instanceMatrix.needsUpdate = true; }
  private tint(i: number, n: number): void { this.m.setColorAt(i, this.c.set(PAINTS[n % PAINTS.length]!).multiplyScalar(this.s[i * 6 + 5]!)); this.m.instanceColor!.needsUpdate = true; }
  ray(o: THREE.Vector3, d: THREE.Vector3): number {
    const t = (this.root.position.z + 0.026 - o.z) / d.z, x = o.x + d.x * t, y = o.y + d.y * t, i = Math.round((x - this.x0) / this.step);
    // The gaps are slits: a shot through one takes the nearer board.
    if (t <= 0 || i < 0 || i >= PICKETS || y < 0.02 || y > 1.07) return -1; this.hit = i; return t;
  }
  struck(p: THREE.Vector3): void {
    const i = this.hit, j = i * 6, s = this.s, { k } = this, n = (k.paint[i]! + 1) % PAINTS.length, busy = s[j]! >= 0; k.paint[i] = n;
    k.play('plink', 0.3, 0.44 + n * 0.035, p.x); k.play('whoosh', 0.22, 1.25 + n * 0.12, p.x);
    if (k.calm()) { s[j] = -1; this.set(i, 0); this.tint(i, n); return; }
    // Struck again in mid spin: on it goes, the same way round.
    const a = busy ? this.angle(j) : 0, way = busy ? Math.sign(s[j + 2]! - s[j + 1]!) : p.x < this.x0 + i * this.step ? 1 : -1;
    s[j + 1] = a; s[j + 2] = busy ? s[j + 2]! + way * Math.PI : way * Math.PI; s[j] = 0;
    for (let q = this.some(3); q > 0; q--) this.bits.fling(p.x, p.y, p.z + 0.04, rnd(-1.1, 1.1), rnd(0.4, 1.8), rnd(0.2, 1), PAINTS[n]!, rnd(0.02, 0.035), rnd(0.35, 0.6), 1, 9.8);
  }
  private angle(j: number): number { const s = this.s, u = Math.min(1, s[j]! / SPIN); return mix(s[j + 1]!, s[j + 2]!, 1 - Math.exp(-7 * u) * Math.cos(8 * u)); }
  update(dt: number): void {
    const s = this.s;
    for (let i = 0, j = 0; i < PICKETS; i++, j += 6) {
      if (s[j]! < 0) continue;
      const was = this.angle(j); s[j]! += dt; const a = this.angle(j), edge = s[j + 2]! - Math.sign(s[j + 2]! - s[j + 1]!) * Math.PI / 2;
      // The new colour comes round with the other side.
      if ((was - edge) * (a - edge) <= 0) this.tint(i, this.k.paint[i]!);
      if (s[j]! >= SPIN) { s[j] = -1; this.tint(i, this.k.paint[i]!); this.set(i, 0); } else this.set(i, a);
    }
  }
  dispose(): void { this.m.geometry.dispose(); this.m.dispose(); }
}

const ROW = 0.13, LOOSE = 5, FIXED = 5, FOOT = 5.85, SLOPE = 2.5 / 2.7, B = 12;
/** Rows of four bricks, laid like a pinwheel round the flue. Each hit takes the top row. */
class Chimney extends Prop {
  readonly kind = 'chimney'; rows = LOOSE; private m: THREE.InstancedMesh; private core: THREE.Mesh; private inv = new THREE.Matrix4(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private size: number;
  /** Falling bricks, in the house's own space: x y z vx vy vz, angle, spin, live, knocks left. */
  private f = new Float32Array(LOOSE * 4 * B); private lean = new Float32Array((LOOSE + FIXED) * 3); private built = LOOSE * 4; private cough = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  constructor(k: PropDeps, bits: Bits, d: Extract<PropSpec, { kind: 'chimney' }>) {
    super(k, bits); this.size = d.s; this.root.position.set(d.x, d.y, d.z); this.root.rotation.y = d.ry; this.root.scale.setScalar(d.s); this.root.updateMatrixWorld(true); this.inv.copy(this.root.matrixWorld).invert(); this.at.set(0, 6.2, 0.4).applyMatrix4(this.root.matrixWorld);
    this.m = new THREE.InstancedMesh(new Builder().box(0.525, ROW - 0.018, 0.26, 0xffffff).build(), k.toy, (LOOSE + FIXED) * 4); this.core = new THREE.Mesh(new Builder().box(0.74, 1, 0.74, 0xd9c3ae, 0, 0.5, 0).box(0.34, 0.02, 0.34, 0x2a2228, 0, 1, 0).build(), k.toy); this.core.position.y = 4.7;
    const r = rng32(12), c = new THREE.Color(); this.m.frustumCulled = false; for (let i = 0; i < this.m.count; i++) this.m.setColorAt(i, c.set([0xb35a42, 0xc0664b, 0xa24d38, 0xb9604a][Math.floor(r() * 4)]!).multiplyScalar(0.94 + r() * 0.12));
    this.m.receiveShadow = this.core.receiveShadow = true; this.root.add(this.m, this.core); this.stack(LOOSE * 4, 1);
  }
  /** Lays the first `n` loose bricks. `drop` is how far the last one has settled, 0..1. */
  private stack(n: number, drop: number): void {
    const l = this.lean; this.built = n;
    for (let i = 0; i < this.m.count; i++) {
      const row = Math.floor(i / 4), k = i % 4, loose = i - FIXED * 4; if (loose >= 0 && this.f[loose * B + 8]! > 0) continue;
      if (loose >= n) { this.m.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); continue; }
      const flip = row % 2 ? -1 : 1, a = (k * Math.PI) / 2 + l[row * 3 + 2]!, x = flip * 0.1375, z = 0.27, y = FOOT + (row - FIXED + 0.5) * ROW + (loose === n - 1 ? (1 - drop) * 0.35 : 0);
      this.m.setMatrixAt(i, this.m4.compose(this.p.set(Math.cos(a) * x + Math.sin(a) * z + l[row * 3]!, y, -Math.sin(a) * x + Math.cos(a) * z + l[row * 3 + 1]!), this.q.setFromEuler(this.e.set(0, a, 0)), this.s.setScalar(1)));
    }
    this.core.scale.y = FOOT - 4.7 + Math.floor(n / 4) * ROW - 0.012; this.m.instanceMatrix.needsUpdate = true;
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number {
    const a = this.a.copy(o).applyMatrix4(this.inv), b = this.b.copy(d).transformDirection(this.inv), e = 0.42 + (pad * this.at.distanceTo(o)) / this.size, top = FOOT + Math.min(LOOSE, this.rows + (this.t < GRACE ? 1 : 0)) * ROW + 0.05; let lo = 0, hi = 1e9;
    for (const [p, v, l, h] of [[a.x, b.x, -e, e], [a.y, b.y, 5.2, top], [a.z, b.z, -e, e]] as const) { const u = (l - p) / v, w = (h - p) / v; lo = Math.max(lo, Math.min(u, w)); hi = Math.min(hi, Math.max(u, w)); }
    return hi > lo && lo > 0 ? lo * this.size : -1;
  }
  private soot(n: number, big: number): void { const p = this.p.set(0, FOOT + this.rows * ROW + 0.05, 0).applyMatrix4(this.root.matrixWorld); for (let i = this.some(n); i > 0; i--) this.bits.cloud(p.x + rnd(-0.25, 0.25), p.y + rnd(0, 0.2), p.z, rnd(-1.6, 1.6), rnd(1.2, 4), i % 2 ? 0x1c1a20 : 0x34303a, rnd(0.28, 0.5) * big, rnd(0.6, 1)); }
  struck(p: THREE.Vector3): void {
    const { k, f } = this, calm = k.calm(); if (this.built < this.rows * 4) return; // still going up
    if (!this.rows) { k.play('miss', 0.5, 0.7, p.x); if (this.t > 0.3) this.soot(2, 0.6); return; }
    this.t = 0; this.rows--; const side = this.a.x + this.b.x > 0 ? -1 : 1;
    for (let i = 0; i < 4; i++) {
      const j = (this.rows * 4 + i) * B, a = (i * Math.PI) / 2; f[j] = Math.sin(a) * 0.27; f[j + 1] = FOOT + (this.rows + 0.5) * ROW; f[j + 2] = Math.cos(a) * 0.27;
      f[j + 3] = Math.sin(a) * 0.8 + rnd(-0.7, 0.7) + side * 0.3; f[j + 4] = rnd(1, 2.6); f[j + 5] = rnd(0.9, 2.3); f[j + 6] = a; f[j + 7] = rnd(5, 11) * (i % 2 ? 1 : -1); f[j + 8] = calm ? 0 : 1; f[j + 9] = i < 3 ? 2 : 0; f[j + 10] = 0;
    }
    // What is left stands more and more askew.
    for (let r = FIXED; r < FIXED + this.rows; r++) { const w = (r - FIXED + 1) * 0.016; this.lean[r * 3]! += rnd(-w, w) + side * 0.012 * (r - FIXED); this.lean[r * 3 + 1]! += rnd(-w, w) * 0.6; this.lean[r * 3 + 2]! += rnd(-0.09, 0.09); }
    this.stack(this.rows * 4, 1); k.play('dart', 0.7, 0.62, p.x); k.play('poof', 0.35, 0.8, p.x); this.soot(5, 1); if (!this.rows) this.cough = 0.75;
  }
  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt; const f = this.f, k = this.k; let any = false;
    if (this.cough > 0 && (this.cough -= dt) <= 0) { this.soot(7, 1.5); k.play('poof', 0.5, 0.55, this.at.x); }
    for (let i = 0, j = 0; i < LOOSE * 4; i++, j += B) {
      if (f[j + 8]! <= 0) continue; any = true;
      f[j + 4]! -= 7.8 * dt; f[j]! += f[j + 3]! * dt; f[j + 1]! += f[j + 4]! * dt; f[j + 2]! += f[j + 5]! * dt; f[j + 6]! += f[j + 7]! * dt; f[j + 10]! += f[j + 7]! * 0.6 * dt;
      const z = f[j + 2]!, roof = 6.05 - Math.abs(z) * SLOPE + 0.09;
      if (z < 2.75 && f[j + 1]! < roof) {
        // Off the tiles again: turn back what goes into the roof, keep what runs down it.
        const nl = Math.hypot(1, SLOPE), ny = 1 / nl, nz = (Math.sign(z) * SLOPE) / nl, v = f[j + 4]! * ny + f[j + 5]! * nz; f[j + 1] = roof;
        if (v < 0) { const b = v * -1.42; f[j + 4]! += b * ny; f[j + 5]! += b * nz; f[j + 3]! *= 0.8; f[j + 7] = rnd(5, 12) * Math.sign(f[j + 7]!); if (f[j + 9]! > 0 && v < -0.7) { f[j + 9]!--; k.play(i % 2 ? 'dart' : 'miss', 0.4, rnd(0.45, 0.65), this.at.x); } }
      }
      if (f[j + 1]! < 0.3) { f[j + 8] = 0; this.m.setMatrixAt(FIXED * 4 + i, this.m4.makeScale(0, 0, 0)); continue; } // behind the fence by now
      this.m.setMatrixAt(FIXED * 4 + i, this.m4.compose(this.p.set(f[j]!, f[j + 1]!, z), this.q.setFromEuler(this.e.set(f[j + 6]!, f[j + 10]!, f[j + 6]! * 0.5)), this.s.setScalar(1)));
    }
    if (any) this.m.instanceMatrix.needsUpdate = true;
    // Left alone for long enough, it puts itself back together.
    const u = this.t - GLAZE; if (u < 0) return;
    if (this.rows < LOOSE) { this.from = this.rows * 4; this.rows = LOOSE; this.lean.fill(0); }
    const n = k.calm() ? LOOSE * 4 : Math.min(LOOSE * 4, this.from + u * 20), whole = Math.min(LOOSE * 4, Math.floor(n) + 1);
    if (whole > this.built && whole % 3 === 0) k.play('miss', 0.35, 0.9 + whole * 0.03, this.at.x);
    this.stack(whole, whole > n ? n % 1 : 1); if (n >= LOOSE * 4) { this.stack(LOOSE * 4, 1); this.t = -1; }
  }
  private from = 0;
  dispose(): void { this.m.geometry.dispose(); this.m.dispose(); this.core.geometry.dispose(); }
}

const BACK = 16;
class Toy extends Prop {
  readonly kind = 'toy'; readonly boom: number; private body: THREE.Object3D; private own: THREE.BufferGeometry | null = null; private v = new THREE.Vector3(); private w = new THREE.Vector3(); private home = new THREE.Vector3(); private size: number; private angle = 0; private speed: number; private gone = false; private down = 0;
  constructor(k: PropDeps, bits: Bits, private s: ToySpec) {
    super(k, bits); this.size = s.s ?? 1; this.boom = s.boom ?? 0; this.speed = s.idle ?? 0;
    // Things that tumble turn about their middle; things that fold stand on their foot.
    const mid = s.act === 'knock' || s.act === 'burst' ? s.up : 0;
    if (s.obj) { this.body = s.obj; if (!s.obj.parent) this.root.add(s.obj); } else {
      const b = new Builder(rng32(Math.round(Math.abs(s.x * 7 + s.z * 3)) + 1)); s.make!(b); this.own = b.build().translate(0, -mid, 0); const m = new THREE.Mesh(this.own, k.toy); m.castShadow = m.receiveShadow = true; this.body = m;
      m.position.set(s.x, s.y + mid * this.size, s.z); m.rotation.y = s.ry ?? 0; m.scale.setScalar(this.size); this.root.add(m);
    }
    this.home.copy(this.body.position); this.at.set(s.x, s.y + s.up * this.size, s.z);
  }
  private middle(): THREE.Vector3 {
    const { s, at, body } = this, p = body.position;
    if (s.act === 'knock' && this.t >= 0) at.copy(p); else if (s.act === 'squash') { if (s.obj) at.set(p.x, p.y, p.z); at.y = p.y + s.up * this.size * (1 - this.down * (1 - (s.flat ?? 0.2)) * 0.9); }
    return at;
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number {
    if (this.gone && this.t > GRACE) return -1;
    const p = this.middle(); return this.ball(o, d, p.x, p.y, p.z, this.s.r * this.size + pad * p.distanceTo(o) + 0.02);
  }
  private bang(): void {
    const { s, k, bits, at } = this, z = Math.sqrt(this.s.r * this.size), n = this.some(s.n ?? 14);
    for (const [name, vol, pitch] of s.sound) k.play(name, vol, pitch * rnd(0.94, 1.07), at.x);
    if (s.word) k.say(at, s.word, -14);
    for (let i = n; i > 0; i--) { const a = rnd(0, 6.283), v = rnd(1.5, 5) * Math.max(0.7, z); bits.fling(at.x + Math.cos(a) * 0.4 * this.s.r, at.y + Math.sin(a) * 0.4 * this.s.r, at.z, Math.cos(a) * v, Math.sin(a) * v + 1.6, rnd(-1, 1.4), s.chips[i % s.chips.length]!, Math.min(0.32, z * rnd(0.09, 0.17)), rnd(0.9, 1.7), 0.8, 8.5); }
  }
  /** Set off by something else going bang. */
  shaken(from: THREE.Vector3): void { if (this.gone || this.t >= 0 && this.s.act !== 'spin') return; this.struck(from); }
  struck(p: THREE.Vector3): void {
    const { s, k, bits, at } = this, calm = k.calm(), fresh = this.t < 0;
    if (this.gone) return;
    if (s.act === 'spin') { const kick = (p.x < at.x ? 1 : -1) * (calm ? 1.5 : 9); this.speed = THREE.MathUtils.clamp(this.speed + kick, -34, 34); if (fresh || this.t > 1.5) this.bang(); else k.play('whoosh', 0.5, 1.3, at.x); this.t = 0; return; }
    if (s.act === 'squash') { if (this.t > 0.12 && !fresh) { k.play('cloth', 0.3, 0.9, at.x); return; } this.t = 0; this.bang(); for (let i = this.some(6); i > 0; i--) bits.cloud(at.x + rnd(-1, 1) * s.r * this.size * 0.7, this.body.position.y + 0.2, at.z + 0.3, rnd(-2, 2), rnd(0.3, 1.5), 0xf4ead2, rnd(0.2, 0.34) * Math.max(0.7, Math.sqrt(s.r * this.size)), rnd(0.5, 0.9)); return; }
    if (s.act === 'burst') {
      this.t = 0; this.gone = true; this.body.visible = false; this.bang();
      const big = this.boom ? 2.4 : 1; for (let i = this.some(this.boom ? 14 : 5); i > 0; i--) { const a = i * 2.4; bits.cloud(at.x, at.y, at.z, Math.cos(a) * 3 * big, Math.sin(a) * 2.4 * big + 0.8, this.boom ? [0xffd34a, 0xff8a2a, 0x4a444c][i % 3]! : 0xfff4dd, rnd(0.2, 0.36) * big * Math.max(0.8, Math.sqrt(s.r)), rnd(0.45, 0.8)); }
      return;
    }
    this.t = 0; if (fresh) this.bang(); else { k.play('plink', 0.4, 0.8 + Math.random() * 0.3, at.x); k.play('pop', 0.3, 1.2, at.x); }
    const side = at.x - p.x; this.v.set(side * 9 + rnd(-1, 1), rnd(4.6, 6.2), calm ? -0.4 : rnd(-2.6, -0.8)); this.w.set(rnd(-9, 9), rnd(-4, 4), rnd(5, 11) * (side < 0 ? 1 : -1)); if (calm) { this.v.multiplyScalar(0.5); this.w.multiplyScalar(0.1); }
  }
  update(dt: number, _time: number, gravity: number): void {
    const { s, body, k } = this;
    if (s.act === 'spin') { const rest = s.idle ?? 0; this.speed += (rest - this.speed) * (1 - Math.exp(-dt * 0.55)); if (Math.abs(this.speed - rest) < 0.02) this.speed = rest; if (this.t >= 0 && (this.t += dt) > 6) this.t = -1; if (this.speed && !(k.calm() && this.t < 0)) { this.angle += this.speed * dt; body.rotation[s.axis ?? 'y'] = (s.axis ?? 'y') === 'y' ? (s.ry ?? 0) + this.angle : this.angle; s.turned?.(this.angle); } return; }
    if (this.t < 0) return;
    this.t += dt; const t = this.t;
    if (s.act === 'squash') {
      const stay = s.stay ?? 12, calm = k.calm(); let d = t < stay ? (calm ? 1 : Math.min(1.08, spring(t / 0.7))) : 1 - (calm ? 1 : spring((t - stay) / 1.1));
      if (t >= stay && t - dt < stay) k.play(stay > 3 ? 'blower' : 'pop', stay > 3 ? 1.2 : 0.2, 1.2, this.at.x);
      if (t >= stay + 1.1) { d = 0; this.t = -1; } this.down = d; const f = mix(1, s.flat ?? 0.2, d), wide = 1 + 0.16 * d; body.scale.set(this.size * wide, this.size * Math.max(0.03, f), this.size * wide); return;
    }
    if (s.act === 'knock' && t < BACK) {
      const p = body.position, low = 0.04 + Math.min(0.3, s.r * this.size * 0.6);
      this.v.y -= 9.8 * gravity * dt; p.addScaledVector(this.v, dt); body.rotation.x += this.w.x * dt; body.rotation.y += this.w.y * dt; body.rotation.z += this.w.z * dt;
      if (p.y < low) { p.y = low; if (this.v.y < -1.2) k.play('miss', Math.min(0.5, -this.v.y * 0.06), 0.8, p.x); this.v.y *= -0.42; this.v.x *= 0.62; this.v.z *= 0.62; this.w.multiplyScalar(0.5); if (Math.abs(this.v.y) < 0.5) this.v.set(0, 0, 0), this.w.set(0, 0, 0); }
      return;
    }
    // Back where it was, good as new, with a small pop.
    const u = (t - (s.act === 'burst' ? GONE : BACK)) / 0.7; if (u < 0) return;
    if (this.gone || !this.v.equals(ZERO) || !body.position.equals(this.home)) { this.gone = false; body.visible = true; body.position.copy(this.home); body.rotation.set(0, s.ry ?? 0, 0); this.at.set(s.x, s.y + s.up * this.size, s.z); this.v.set(0, 0, 0); this.w.set(0, 0, 0); k.play('pop', 0.12, 1.6, this.at.x); }
    body.scale.setScalar(this.size * (k.calm() ? 1 : Math.max(0.05, spring(u)))); if (u >= 1) { body.scale.setScalar(this.size); this.t = -1; }
  }
  dispose(): void { this.own?.dispose(); }
}
const ZERO = new THREE.Vector3();

class Bulbs extends Prop {
  readonly kind = 'bulbs'; private n: number; private p: Float32Array; private out: Float32Array; private lit: THREE.Matrix4[] = []; private hit = 0; private m = new THREE.Matrix4(); private q = new THREE.Vector3();
  constructor(k: PropDeps, bits: Bits, private s: Extract<PropSpec, { kind: 'bulbs' }>) {
    super(k, bits); this.n = s.mesh.count; this.p = new Float32Array(this.n * 4); this.out = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { const m = new THREE.Matrix4(); s.mesh.getMatrixAt(i, m); this.lit.push(m); this.q.setFromMatrixPosition(m); this.p.set([this.q.x, this.q.y, this.q.z, s.r * m.getMaxScaleOnAxis()], i * 4); }
    this.at.set(this.p[0]!, this.p[1]!, this.p[2]!);
  }
  ray(o: THREE.Vector3, d: THREE.Vector3, pad: number): number {
    let best = -1, near = 1e9; const p = this.p;
    for (let i = 0, j = 0; i < this.n; i++, j += 4) {
      if (this.out[i]! > GRACE) continue; const x = p[j]! - o.x, y = p[j + 1]! - o.y, z = p[j + 2]! - o.z, t = x * d.x + y * d.y + z * d.z, off = Math.sqrt(Math.max(0, x * x + y * y + z * z - t * t)) - p[j + 3]!;
      if (t > 0 && off < 0.07 + pad * t && off < near) { near = off; best = t; this.hit = i; }
    }
    return best;
  }
  struck(): void {
    const i = this.hit, j = i * 4, p = this.p, { k, bits } = this; if (this.out[i]) return;
    this.out[i] = 0.001; this.t = 0; this.at.set(p[j]!, p[j + 1]!, p[j + 2]!); this.s.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); this.s.mesh.instanceMatrix.needsUpdate = true;
    k.play('glass', p[j + 3]! > 0.12 ? 0.9 : 0.45, p[j + 3]! > 0.12 ? 0.9 : 1.35 + Math.random() * 0.4, this.at.x); k.play('pop', 0.35, 1.7, this.at.x);
    for (let n = this.some(9); n > 0; n--) { const a = rnd(0, 6.283), v = rnd(1, 3.4); bits.fling(this.at.x, this.at.y, this.at.z, Math.cos(a) * v, Math.sin(a) * v + 1, rnd(-0.5, 1.4), n % 2 ? 0xffe9a8 : 0xffffff, rnd(0.04, 0.09), rnd(0.6, 1.2), 0.5, 9.8); }
    bits.cloud(this.at.x, this.at.y, this.at.z, 0, 0.6, 0xfff3c4, 0.26, 0.35);
  }
  update(dt: number): void {
    if (this.t < 0) return; let any = false;
    for (let i = 0; i < this.n; i++) { if (!this.out[i]) continue; any = true; if ((this.out[i]! += dt) < GLAZE) continue; this.out[i] = 0; this.s.mesh.setMatrixAt(i, this.lit[i]!); this.s.mesh.instanceMatrix.needsUpdate = true; this.k.play('plink', 0.05, 2.4, this.p[i * 4]!); }
    if (!any) this.t = -1;
  }
  dispose(): void { /* the zone owns the mesh */ }
}

/** Every reacting prop in a zone. */
export class Props {
  readonly group = new THREE.Group(); readonly bits = new Bits(); readonly fx = new THREE.Group(); readonly all: Prop[]; private low = new THREE.Group();
  private found: Prop | null = null; private point = new THREE.Vector3();
  constructor(specs: readonly PropSpec[], near: THREE.Object3D | null, k: PropDeps) {
    this.all = specs.map((s, i) => s.kind === 'pane' ? new Pane(k, this.bits, s, i) : s.kind === 'cloth' ? new Cloth(k, this.bits, s, i) : s.kind === 'duck' ? new Duck(k, this.bits, s) : s.kind === 'fence' ? new Fence(k, this.bits, s) : s.kind === 'chimney' ? new Chimney(k, this.bits, s) : s.kind === 'toy' ? new Toy(k, this.bits, s) : s.kind === 'bulbs' ? new Bulbs(k, this.bits, s) : new Sunflower(k, this.bits, s, i));
    specs.forEach((s, i) => { const p = this.all[i]!; p.near = !!s.near; (p.near ? this.low : this.group).add(p.root); }); if (near) this.low.add(near);
    this.group.add(this.low); this.fx.add(this.bits.group);
  }
  /** Half the visible width at 10 m, in metres. */
  layout(half: number): void { this.narrow = half < 4.2; for (const p of this.all) p.layout(half); }
  private narrow = false; private fuse: { t: number; q: Toy; from: THREE.Vector3 }[] = [];
  /** A drill booth stands where the narrow screen's props are. */
  clear(booth: boolean): void { this.low.visible = this.narrow && !booth; }
  /** Where the shot meets the nearest prop, or null. Remembers which, for `strike`. */
  aim(o: THREE.Vector3, d: THREE.Vector3, pad: number): THREE.Vector3 | null {
    let best = Infinity; this.found = null;
    for (const p of this.all) { if (p.near && !this.low.visible) continue; const t = p.ray(o, d, pad); if (t > 0 && t < best) { best = t; this.found = p; } }
    return this.found ? this.point.copy(d).multiplyScalar(best).add(o) : null;
  }
  strike(o: THREE.Vector3, d: THREE.Vector3, pad: number): void { const p = this.found; if (!p || p.ray(o, d, pad) <= 0) return; p.struck(this.point); if (p instanceof Toy && p.boom) for (const q of this.all) { const far = q.at.distanceTo(p.at); if (q instanceof Toy && q !== p && far < p.boom) this.fuse.push({ t: 0.05 + far * 0.045, q, from: p.at.clone() }); } this.moved?.(p.kind === 'fence' ? this.point : p.at, p.kind === 'fence' ? 0.12 : 0.6); }
  /** Told where something has just been knocked about. */
  moved: ((p: THREE.Vector3, r: number) => void) | null = null;
  update(dt: number, time: number, gravity: number): void { for (const f of this.fuse) if ((f.t -= dt) <= 0) f.q.shaken(f.from); if (this.fuse.length) this.fuse = this.fuse.filter((f) => f.t > 0); for (const p of this.all) p.update(dt, time, gravity); this.bits.update(dt, gravity); }
  dispose(): void { this.group.removeFromParent(); this.fx.removeFromParent(); for (const p of this.all) p.dispose(); this.bits.dispose(); }
}
