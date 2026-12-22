import * as THREE from 'three';
import { Builder, CAN_H, PAL, canGeometry } from './geo';
import type { Fx } from './fx';
import type { Perch } from './world';

/** frac is the share of the visible half-width at that depth, so props hug the edges at any window shape. */
interface Spot { f: number; z: number; y?: number; ry?: number }
type Shot = 'pebble' | 'water' | 'ball' | 'straw' | 'rail' | 'laser' | 'shell';
interface Def { id: string; spots: Spot[]; muzzle: [number, number, number]; shot: Shot; every: number; build(b: Builder): void; move?: 'fly' | 'drive' | 'orbit' | 'spin' | 'vane' }

const person = (b: Builder, h: number, shirt: number, legs: number, skin: number): void => {
  b.box(0.13 * h, 0.4 * h, 0.14 * h, legs, -0.09 * h, 0.2 * h, 0).box(0.13 * h, 0.4 * h, 0.14 * h, legs, 0.09 * h, 0.2 * h, 0);
  b.cyl(0.15 * h, 0.2 * h, 0.42 * h, 7, shirt, 0, 0.6 * h, 0).ico(0.17 * h, 1, skin, 0, 0.97 * h, 0);
};
const DEFS: Def[] = [
  { id: 'kid', shot: 'pebble', every: 2.6, muzzle: [0.12, 0.85, -0.45], spots: [{ f: -0.74, z: -7.6, ry: -0.5 }, { f: 0.76, z: -7.5, ry: 0.5 }, { f: -0.94, z: -8.7, ry: -0.6 }, { f: 0.95, z: -8.8, ry: 0.6 }],
    build(b) {
      person(b, 1, PAL.tomato, PAL.denim, PAL.skin);
      b.cyl(0.175, 0.175, 0.09, 8, PAL.lift, 0, 1.08, 0).box(0.2, 0.03, 0.18, PAL.lift, 0, 1.05, 0.2);
      b.bar(0.14, 0.76, 0, 0.12, 0.8, -0.4, 0.045, PAL.skin).bar(-0.14, 0.76, 0, -0.02, 0.8, 0.02, 0.045, PAL.skin);
      b.bar(0.12, 0.68, -0.42, 0.12, 0.84, -0.42, 0.022, PAL.woodDark).bar(0.12, 0.84, -0.42, 0.04, 0.96, -0.42, 0.02, PAL.woodDark).bar(0.12, 0.84, -0.42, 0.2, 0.96, -0.42, 0.02, PAL.woodDark);
    } },
  { id: 'gnome', shot: 'pebble', every: 3.2, muzzle: [0.1, 0.3, -0.3], spots: [{ f: -0.58, z: -6.0, ry: -0.7 }, { f: -0.8, z: -6.3, ry: -0.6 }, { f: 0.4, z: -6.9, ry: 0.4 }, { f: -0.42, z: -7.2, ry: -0.4 }, { f: 0.62, z: -6.4, ry: 0.7 }, { f: -0.95, z: -6.9, ry: -0.8 }, { f: 0.86, z: -6.6, ry: 0.7 }, { f: -0.25, z: -8.6, ry: -0.2 }],
    build(b) {
      b.cyl(0.13, 0.17, 0.26, 8, PAL.lift, 0, 0.15, 0).ico(0.11, 1, PAL.skin, 0, 0.34, 0).cone(0.13, 0.32, 8, PAL.tomato, 0, 0.53, 0.01, { rx: 0.12 });
      b.ico(0.1, 1, PAL.white, 0, 0.27, -0.09, { sy: 1.2, sz: 0.6 }).cyl(0.172, 0.172, 0.04, 8, PAL.rubber, 0, 0.11, 0).box(0.1, 0.05, 0.14, PAL.woodDark, -0.07, 0.025, -0.04).box(0.1, 0.05, 0.14, PAL.woodDark, 0.07, 0.025, -0.04);
      b.bar(0.12, 0.22, 0.1, 0.1, 0.3, -0.3, 0.028, PAL.metalDark);
    } },
  { id: 'sprinkler', shot: 'water', every: 1.3, muzzle: [0, 0.42, -0.2], move: 'spin', spots: [{ f: -0.33, z: -7.6 }, { f: 0.36, z: -8.4 }, { f: -0.62, z: -9 }],
    build(b) {
      b.box(0.5, 0.05, 0.07, PAL.metalDark, 0, 0.04, 0).box(0.07, 0.05, 0.5, PAL.metalDark, 0, 0.04, 0).cyl(0.045, 0.06, 0.3, 7, PAL.mustard, 0, 0.2, 0);
      b.bar(-0.24, 0.36, 0, 0.24, 0.36, 0, 0.028, PAL.tomato).bar(0.24, 0.36, 0, 0.3, 0.42, -0.08, 0.026, PAL.tomato).bar(-0.24, 0.36, 0, -0.3, 0.42, 0.08, 0.026, PAL.tomato);
    } },
  { id: 'tennis', shot: 'ball', every: 1.7, muzzle: [0, 0.62, -0.5], spots: [{ f: 0.57, z: -8.5, ry: 0.35 }, { f: -0.56, z: -8.7, ry: -0.3 }, { f: 0.9, z: -7.1, ry: 0.6 }],
    build(b) {
      b.box(0.52, 0.5, 0.6, PAL.cobalt, 0, 0.42, 0).cyl(0.4, 0.22, 0.3, 4, PAL.white, 0, 0.8, 0.04, { ry: Math.PI / 4 }).cyl(0.11, 0.13, 0.3, 9, PAL.rubber, 0, 0.55, -0.38, { rx: Math.PI / 2 });
      for (const s of [-1, 1]) b.cyl(0.15, 0.15, 0.07, 9, PAL.rubber, s * 0.29, 0.15, 0.15, { rz: Math.PI / 2 });
      for (let i = 0; i < 7; i++) b.ico(0.08, 1, 0xd8ee3f, Math.cos(i * 1.05) * 0.15, 0.95, 0.04 + Math.sin(i * 1.05) * 0.15);
      b.box(0.53, 0.09, 0.61, PAL.mustard, 0, 0.42, 0);
    } },
  { id: 'scarecrow', shot: 'straw', every: 2.4, muzzle: [0.7, 1.5, -0.2], spots: [{ f: -0.5, z: -13.4, ry: 2.7 }, { f: 0.55, z: -13.5, ry: -2.7 }, { f: -0.2, z: -14.4, ry: 3 }],
    build(b) {
      b.cyl(0.05, 0.06, 1.9, 6, PAL.woodDark, 0, 0.95, 0).bar(-0.75, 1.5, 0, 0.75, 1.5, 0, 0.045, PAL.woodDark);
      b.cyl(0.2, 0.3, 0.65, 7, PAL.denim, 0, 1.28, 0).bar(-0.6, 1.5, 0, 0.6, 1.5, 0, 0.1, PAL.tomato, 6).box(0.12, 0.14, 0.03, PAL.mustard, 0.08, 1.25, -0.27);
      b.ico(0.22, 1, 0xe9d3a0, 0, 1.88, 0).cyl(0.36, 0.38, 0.04, 9, PAL.straw, 0, 2.02, 0).cone(0.21, 0.36, 8, PAL.straw, 0, 2.2, 0).ico(0.03, 0, PAL.rubber, -0.08, 1.92, -0.2).ico(0.03, 0, PAL.rubber, 0.08, 1.92, -0.2).cone(0.03, 0.12, 4, 0xe88a2d, 0, 1.86, -0.26, { rx: -1.57 });
      for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.bar(s * 0.68, 1.5, 0, s * 0.88, 1.36 + i * 0.09, (i % 2) * 0.1 - 0.05, 0.02, PAL.straw, 3);
      for (let i = 0; i < 6; i++) b.bar(-0.2 + i * 0.08, 0.98, 0, -0.26 + i * 0.1, 0.76, 0.05, 0.02, PAL.straw, 3);
    } },
  { id: 'grandma', shot: 'shell', every: 2.0, muzzle: [0.25, 0.62, -0.7], spots: [{ f: 0.9, z: -8.1, ry: 0.75 }, { f: -0.9, z: -7.7, ry: -0.75 }, { f: 0.72, z: -9.2, ry: 0.4 }],
    build(b) {
      for (const s of [-1, 1]) b.bar(s * 0.27, 0.05, -0.45, s * 0.27, 0.05, 0.45, 0.03, PAL.woodDark).bar(s * 0.27, 0.05, -0.25, s * 0.27, 0.42, -0.2, 0.028, PAL.woodDark).bar(s * 0.27, 0.05, 0.25, s * 0.27, 1.05, 0.34, 0.03, PAL.woodDark).bar(s * 0.27, 0.62, -0.2, s * 0.27, 0.62, 0.28, 0.03, PAL.woodDark);
      b.box(0.56, 0.05, 0.5, PAL.wood, 0, 0.42, 0.02); for (let i = 0; i < 4; i++) b.box(0.07, 0.6, 0.03, PAL.wood, -0.18 + i * 0.12, 0.74, 0.32, { rx: 0.12 });
      b.cyl(0.17, 0.24, 0.42, 8, 0xb279b8, 0, 0.66, 0.08).box(0.4, 0.14, 0.42, 0xb279b8, 0, 0.51, -0.18).box(0.34, 0.36, 0.08, 0xb279b8, 0, 0.27, -0.4).ico(0.15, 1, PAL.skin, 0, 1.0, 0.06).ico(0.155, 1, 0xe6e4ea, 0, 1.05, 0.1).ico(0.08, 1, 0xe6e4ea, 0, 1.19, 0.13);
      b.bar(0.25, 0.66, 0.12, 0.25, 0.62, -0.72, 0.035, PAL.metalDark).box(0.07, 0.13, 0.26, PAL.woodDark, 0.25, 0.6, 0.12);
    } },
  { id: 'crow', shot: 'pebble', every: 1.8, muzzle: [0, -0.1, 0], move: 'fly', spots: [{ f: -0.6, z: -14, y: 5 }, { f: 0.5, z: -15, y: 5.5 }, { f: 0, z: -16, y: 6 }, { f: -0.3, z: -14.5, y: 4.8 }, { f: 0.8, z: -14, y: 5.2 }],
    build(b) {
      b.ico(0.2, 1, 0x2a2d3c, 0, 0, 0, { sz: 1.7, sy: 0.85 }).ico(0.13, 1, 0x2a2d3c, 0, 0.1, -0.35).cone(0.05, 0.18, 4, PAL.mustard, 0, 0.09, -0.52, { rx: -1.57 }).box(0.2, 0.03, 0.3, 0x2a2d3c, 0, 0.02, 0.42);
      for (const s of [-1, 1]) b.box(0.62, 0.03, 0.26, 0x3a3e52, s * 0.42, 0.12, 0, { rz: s * 0.28 });
    } },
  { id: 'vane', shot: 'rail', every: 3.6, muzzle: [0, 3.5, -0.75], move: 'vane', spots: [{ f: 0.78, z: -15.6 }, { f: -0.82, z: -15.8 }, { f: 0.3, z: -16.2 }],
    build(b) {
      b.cyl(0.05, 0.08, 3.4, 6, PAL.metalDark, 0, 1.7, 0).bar(-0.4, 3.05, 0, 0.4, 3.05, 0, 0.025, PAL.metal).bar(0, 3.05, -0.4, 0, 3.05, 0.4, 0.025, PAL.metal);
      b.bar(0, 3.5, 0.6, 0, 3.5, -0.75, 0.04, PAL.mustard).cone(0.12, 0.26, 4, PAL.tomato, 0, 3.5, -0.82, { rx: -1.57 }).box(0.04, 0.34, 0.3, PAL.tomato, 0, 3.5, 0.6);
      b.box(0.06, 0.3, 0.36, PAL.cobalt, 0, 3.72, 0.02).box(0.06, 0.24, 0.12, PAL.cobalt, 0, 3.9, -0.12).box(0.06, 0.32, 0.14, PAL.cobalt, 0, 3.86, 0.2).box(0.065, 0.08, 0.1, PAL.tomato, 0, 4.05, -0.12);
      for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.085, 0.025, 4, 8), 0x7fe0f0, 0, 3.5, -0.2 - i * 0.14);
    } },
  { id: 'tractor', shot: 'shell', every: 1.1, muzzle: [-0.5, 2.0, -0.4], move: 'drive', spots: [{ f: -0.2, z: -15.1 }, { f: 0.4, z: -14.6 }],
    build(b) {
      b.box(1.6, 0.6, 0.75, PAL.tomato, -0.5, 1.0, 0).box(0.9, 0.35, 0.85, PAL.tomato, 0.6, 0.85, 0).box(1.0, 0.08, 1, PAL.white, 0.6, 2.05, 0);
      for (const [x, z] of [[0.18, 0.4], [1.02, 0.4], [0.18, -0.4], [1.02, -0.4]] as const) b.box(0.06, 1.05, 0.06, PAL.white, x, 1.52, z);
      for (const s of [-1, 1]) b.cyl(0.62, 0.62, 0.3, 12, PAL.rubber, 0.6, 0.62, s * 0.6, { rx: Math.PI / 2 }).cyl(0.3, 0.3, 0.32, 8, PAL.mustard, 0.6, 0.62, s * 0.6, { rx: Math.PI / 2 }).cyl(0.36, 0.36, 0.24, 10, PAL.rubber, -1, 0.36, s * 0.5, { rx: Math.PI / 2 }).cyl(0.17, 0.17, 0.26, 8, PAL.mustard, -1, 0.36, s * 0.5, { rx: Math.PI / 2 });
      for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) b.cyl(0.055, 0.055, 0.75, 6, PAL.metalDark, -0.95 + i * 0.22, 1.5 + k * 0.17, -0.15, { rx: Math.PI / 2 + 0.25 });
      b.cyl(0.05, 0.05, 0.6, 6, PAL.rubber, -0.05, 1.55, 0.25);
    } },
  { id: 'satellite', shot: 'laser', every: 3.0, muzzle: [0, -0.8, 0], move: 'orbit', spots: [{ f: -0.4, z: -40, y: 14.5 }, { f: 0.5, z: -46, y: 17 }],
    build(b) {
      b.cyl(0.7, 0.7, 1.6, 8, PAL.mustard, 0, 0, 0, { jitter: 0.1 }).cone(0.8, 0.6, 9, PAL.white, 0, -1, 0).cyl(0.06, 0.06, 0.5, 5, PAL.tomato, 0, -1.4, 0);
      for (const s of [-1, 1]) { b.bar(0, 0, 0, s * 1.3, 0, 0, 0.07, PAL.metal).box(2, 1.1, 0.06, PAL.cobalt, s * 2.2, 0, 0); for (let i = 0; i < 4; i++) b.box(0.05, 1.12, 0.09, PAL.white, s * (1.35 + i * 0.56), 0, 0); }
      b.bar(0, 0.8, 0, 0.3, 1.5, 0, 0.04, PAL.metal);
    } },
];
const CANS: { f: number; y: number; z: number }[] = [{ f: -0.93, y: 2.5, z: -15.4 }, { f: -0.74, y: 2.1, z: -15.2 }, { f: -0.54, y: 2.4, z: -15.6 }, { f: 0.52, y: 2.45, z: -15.6 }, { f: 0.7, y: 2.15, z: -15.2 }, { f: 0.9, y: 2.6, z: -15.4 }];
const SHOT_LOOK: Record<Shot, { color: number; size: number; speed: number; arc: number }> = {
  pebble: { color: 0x9a958c, size: 0.07, speed: 15, arc: 0.7 }, water: { color: 0xbfeaff, size: 0.09, speed: 11, arc: 1.6 }, ball: { color: 0xd8ee3f, size: 0.11, speed: 17, arc: 0.6 },
  straw: { color: PAL.straw, size: 0.09, speed: 13, arc: 0.5 }, shell: { color: PAL.mustard, size: 0.09, speed: 26, arc: 0.15 }, rail: { color: 0x9ff0ff, size: 0, speed: 0, arc: 0 }, laser: { color: PAL.tomato, size: 0, speed: 0, arc: 0 },
};
const FLY = 26;

/** The helpers you own, standing about and plinking cans at the back of the yard. */
export class Yard {
  readonly group = new THREE.Group();
  private kinds: { d: Def; m: THREE.InstancedMesh; geo: THREE.BufferGeometry; n: number; next: number; kick: Float32Array; px: Float32Array; py: Float32Array; pz: Float32Array; ry: Float32Array }[] = [];
  private canM: THREE.InstancedMesh; private stick: THREE.InstancedMesh; private balls: THREE.InstancedMesh;
  private cans = CANS.map(() => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, w: 0, down: 0, claimed: false }));
  private shots = Array.from({ length: FLY }, () => ({ t: -1, dur: 1, ax: 0, ay: 0, az: 0, i: 0, arc: 0, size: 0, color: 0 }));
  private own: { dispose(): void }[] = [];
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color(); private a = new THREE.Vector3(); private b = new THREE.Vector3();
  private half = 6; private any = false;

  constructor(toy: THREE.Material, label: THREE.Material, private fx: Fx, private plink: () => void) {
    for (const d of DEFS) {
      const b = new Builder(); d.build(b);
      const geo = b.build(), m = new THREE.InstancedMesh(geo, toy, d.spots.length);
      m.castShadow = d.move !== 'orbit'; m.frustumCulled = false; m.count = 0; m.visible = false;
      const k = d.spots.length, f = (): Float32Array => new Float32Array(k);
      this.group.add(m); this.own.push(geo, m);
      this.kinds.push({ d, m, geo, n: 0, next: Math.random() * 2, kick: f(), px: f(), py: f(), pz: f(), ry: f() });
    }
    const cg = canGeometry(), sg = new Builder().cyl(0.05, 0.07, 1, 5, PAL.woodDark, 0, 0.5, 0).build(), bg = new THREE.IcosahedronGeometry(1, 0), bm = new THREE.MeshLambertMaterial({ emissive: 0x222222 });
    this.canM = new THREE.InstancedMesh(cg, label, CANS.length); this.stick = new THREE.InstancedMesh(sg, toy, CANS.length); this.balls = new THREE.InstancedMesh(bg, bm, FLY);
    for (const m of [this.canM, this.stick, this.balls]) { m.frustumCulled = false; this.group.add(m); this.own.push(m); }
    this.own.push(cg, sg, bg, bm);
    for (let i = 0; i < FLY; i++) { this.balls.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); this.balls.setColorAt(i, this.c.set(0xffffff)); }
  }

  /** Half the visible width at 10 m, in metres. */
  layout(half: number): void {
    this.half = THREE.MathUtils.clamp(half, 3.3, 6.6);
    CANS.forEach((c, i) => { const k = this.cans[i]!; k.down = 0; this.seat(i); this.stick.setMatrixAt(i, this.m4.makeScale(1, c.y, 1).setPosition(k.x, 0, k.z)); });
    this.stick.instanceMatrix.needsUpdate = true;
  }
  private seat(i: number): void { const c = CANS[i]!, k = this.cans[i]!; k.x = (c.f * this.half * -c.z) / 10; k.y = c.y; k.z = c.z; k.a = 0; k.claimed = false; }

  setCounts(n: Readonly<Record<string, number>>): void {
    this.any = false;
    for (const k of this.kinds) {
      const owned = Math.max(0, n[k.d.id] ?? 0);
      // 1, 2, 3 show as is; after that one more per rough doubling, up to the spots there are.
      k.n = Math.min(k.d.spots.length, owned <= 3 ? Math.floor(owned) : 3 + Math.floor(Math.log2(owned / 3)));
      k.m.count = k.n; k.m.visible = k.n > 0;
      if (k.n) this.any = true;
    }
    this.focus(this.away);
  }

  /** Booth drills need a clear view: everyone steps out until it is over. */
  focus(on: boolean): void {
    this.away = on;
    for (const k of this.kinds) k.m.visible = k.n > 0 && !on;
    this.canM.visible = this.stick.visible = this.balls.visible = this.any && !on;
  }
  private away = false;

  update(dt: number, t: number, calm: boolean): void {
    if (!this.any || this.away) return;
    for (const k of this.kinds) {
      if (!k.n) continue;
      for (let i = 0; i < k.n; i++) {
        const s = k.d.spots[i]!; let x = (s.f * this.half * -s.z) / 10, y = s.y ?? 0, z = s.z, ry = s.ry ?? 0, rz = 0, sq = 1;
        k.kick[i] = Math.max(0, k.kick[i]! - dt * 5);
        const kick = k.kick[i]!, ph = i * 1.7, tt = calm ? 0 : t;
        switch (k.d.move) {
          case 'fly': { const w = 0.35 + i * 0.05, a = tt * w + ph; x += Math.cos(a) * 2.6; z += Math.sin(a) * 1.4; y += Math.sin(tt * 2.1 + ph) * 0.2; ry = -a; rz = Math.sin(tt * 9 + ph) * 0.22; sq = 1 + Math.sin(tt * 9 + ph) * 0.25; break; }
          case 'drive': { const a = tt * 0.16 + i * 3; x = Math.sin(a) * 3.4 * (this.half / 6); ry = Math.cos(a) > 0 ? Math.PI : 0; y = Math.abs(Math.sin(tt * 11 + ph)) * 0.025; break; }
          case 'orbit': { const a = tt * 0.05 + i * 2.2; x = Math.sin(a) * this.half * 1.8; y += Math.sin(tt * 0.4 + i) * 0.4; ry = 0.4; rz = 0.2; break; }
          case 'spin': ry = tt * 2.2 + ph; break;
          case 'vane': ry = Math.sin(tt * 0.5 + ph) * 0.9; break;
          default: ry += Math.sin(tt * 0.9 + ph) * 0.06; sq = 1 + Math.sin(tt * 2.2 + ph) * 0.012;
        }
        k.px[i] = x; k.py[i] = y; k.pz[i] = z; k.ry[i] = ry;
        this.q.setFromEuler(this.e.set(kick * 0.16, ry, rz, 'YXZ'));
        k.m.setMatrixAt(i, this.m4.compose(this.v.set(x, y + kick * (1 - kick) * 0.22, z), this.q, this.s.set(1, sq * (1 - kick * 0.06), 1)));
      }
      k.m.instanceMatrix.needsUpdate = true;
      k.next -= dt;
      if (k.next <= 0) { k.next = (k.d.every / Math.sqrt(k.n)) * (0.7 + Math.random() * 0.7); this.fire(k); }
    }
    for (let i = 0; i < FLY; i++) {
      const s = this.shots[i]!;
      if (s.t < 0) continue;
      s.t += dt / s.dur;
      const c = this.cans[s.i]!;
      if (s.t >= 1) { s.t = -1; this.balls.setMatrixAt(i, this.m4.makeScale(0, 0, 0)); this.knock(s.i, c.x - s.ax, s.color); continue; }
      const u = s.t;
      this.balls.setMatrixAt(i, this.m4.makeScale(s.size, s.size, s.size).setPosition(s.ax + (c.x - s.ax) * u, s.ay + (c.y + 0.2 - s.ay) * u + Math.sin(u * Math.PI) * s.arc, s.az + (c.z - s.az) * u));
    }
    this.balls.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.cans.length; i++) {
      const c = this.cans[i]!; let k = 0.72;
      if (c.down > 0) {
        c.down -= dt; c.vy -= 9.8 * this.fx.gravity * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.a += c.w * dt;
        if (c.y < 0.1 && c.vy < 0) { c.y = 0.1; c.vy *= -0.35; c.vx *= 0.6; c.w *= 0.5; }
        if (c.down <= 0) this.seat(i); else if (c.down < 0.7) k = 0;
        if (c.down < 1.1 && c.down >= 0.7) k *= (c.down - 0.7) / 0.4;
      }
      this.q.setFromEuler(this.e.set(c.a, i, c.a * 0.4, 'XYZ'));
      this.canM.setMatrixAt(i, this.m4.compose(this.v.set(c.x, c.y, c.z), this.q, this.s.setScalar(k)));
    }
    this.canM.instanceMatrix.needsUpdate = true;
  }

  /** Hats and hair a coin can balance on. */
  perches(): Perch[] {
    const out: Perch[] = [], top: Record<string, number> = { scarecrow: 2.36, grandma: 1.27, gnome: 0.68, kid: 1.13 };
    if (!this.away) for (const k of this.kinds) { const y = top[k.d.id]; if (y) for (let i = 0; i < k.n; i++) if (k.pz[i]) out.push([k.px[i]!, y, k.pz[i]!]); }
    return out;
  }
  /** Meshes that could stand in front of a coin. */
  solids(): THREE.Object3D[] { return this.kinds.filter((k) => k.n && !k.d.move).map((k) => k.m); }
  private fire(k: Yard['kinds'][number]): void {
    const free: number[] = [];
    this.cans.forEach((c, i) => { if (c.down <= 0 && !c.claimed) free.push(i); });
    const shot = this.shots.findIndex((s) => s.t < 0), target = free[Math.floor(Math.random() * free.length)];
    if (target === undefined || shot < 0) return;
    const i = Math.floor(Math.random() * k.n), c = this.cans[target]!, look = SHOT_LOOK[k.d.shot];
    c.claimed = true;
    if (k.d.move !== 'fly' && k.d.move !== 'orbit') k.kick[i] = 1;
    this.a.set(...k.d.muzzle).applyEuler(this.e.set(0, k.ry[i]!, 0, 'XYZ')).add(this.v.set(k.px[i]!, k.py[i]!, k.pz[i]!));
    if (!look.speed) { this.fx.beam(this.a, this.b.set(c.x, c.y + 0.2, c.z), look.color, k.d.shot === 'laser' ? 0.12 : 0.05); this.knock(target, c.x - this.a.x, look.color); return; }
    const s = this.shots[shot]!, d = Math.hypot(c.x - this.a.x, c.y - this.a.y, c.z - this.a.z);
    s.t = 0; s.dur = d / look.speed; s.ax = this.a.x; s.ay = this.a.y; s.az = this.a.z; s.i = target; s.arc = look.arc; s.size = look.size; s.color = look.color;
    this.balls.setColorAt(shot, this.c.set(look.color));
    if (this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
  }
  private knock(i: number, dx: number, color: number): void {
    const c = this.cans[i]!;
    if (c.down > 0) return;
    c.down = 2.6; c.vx = Math.sign(dx) * (0.4 + Math.random()); c.vy = 3 + Math.random() * 1.5; c.vz = -1.4 - Math.random(); c.w = 8 + Math.random() * 8;
    this.fx.burst(c.x, c.y + 0.25, c.z, { n: 4, speed: 1.8, colors: [color, PAL.white], size: 0.7, life: 0.4 });
    this.plink();
  }
  /** Your own stray shot into the helpers' cans: harmless, still satisfying. Returns true if it struck one. */
  poke(o: THREE.Vector3, d: THREE.Vector3): boolean {
    if (!this.any) return false;
    for (let i = 0; i < this.cans.length; i++) {
      const c = this.cans[i]!;
      if (c.down > 0) continue;
      const u = (c.z - o.z) / d.z, x = o.x + d.x * u - c.x, y = o.y + d.y * u - c.y;
      if (Math.abs(x) < 0.19 && y > 0 && y < CAN_H * 0.72) { this.knock(i, x, PAL.white); return true; }
    }
    return false;
  }
  dispose(): void { this.group.removeFromParent(); for (const o of this.own) o.dispose(); }
}
