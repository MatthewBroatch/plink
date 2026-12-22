import * as THREE from 'three';
import { Builder, LABEL_COLORS, PAL, canGeometry } from './geo';

const V = THREE.Vector3;
export interface BurstOpts { n: number; speed: number; colors: readonly number[]; size?: number; life?: number; up?: number; dx?: number; dy?: number; dz?: number; grav?: number }

/** Everything that flies: chips, crumpled cans, corks, starbursts, water, beams. All pooled, nothing allocated per shot. */
export class Fx {
  readonly group = new THREE.Group();
  gravity = 1;
  private max: number;
  private chips: THREE.InstancedMesh;
  private p: Float32Array; // x y z vx vy vz life max size spin grav
  private next = 0;
  private cans: { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; life: number; s: number; squash: number }[] = [];
  private canNext = 0;
  private crumpled: THREE.BufferGeometry[];
  private corks: { m: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; t: number }[] = [];
  private stars: { m: THREE.Mesh; t: number; s: number; dur: number }[] = [];
  private beams: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }[] = [];
  private water: THREE.InstancedMesh;
  private waterOn = 0;
  private own: { dispose(): void }[] = [];
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new V(); private v = new V(); private c = new THREE.Color();
  private zero = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(private labels: THREE.Material[], private gold: THREE.Material, toy: THREE.Material, high: boolean) {
    this.max = high ? 360 : 160;
    this.p = new Float32Array(this.max * 11);
    const keep = <T extends { dispose(): void }>(o: T): T => { this.own.push(o); return o; };
    const chip = keep(new THREE.TetrahedronGeometry(0.07, 0)), chipM = keep(new THREE.MeshLambertMaterial({ emissive: 0x222222 }));
    this.chips = keep(new THREE.InstancedMesh(chip, chipM, this.max));
    this.chips.frustumCulled = false;
    for (let i = 0; i < this.max; i++) { this.chips.setMatrixAt(i, this.zero); this.chips.setColorAt(i, this.c.set(0xffffff)); }
    this.group.add(this.chips);

    this.crumpled = [1, 2, 3].map((k) => keep(canGeometry(k)));
    for (let i = 0; i < (high ? 18 : 9); i++) {
      const m = new THREE.Mesh(this.crumpled[i % 3]!, labels[0]);
      m.visible = false; m.castShadow = true; this.group.add(m);
      this.cans.push({ m, v: new V(), w: new V(), life: 0, s: 1, squash: 0 });
    }
    const corkG = keep(new Builder().cyl(0.045, 0.06, 0.16, 7, 0xc99a62, 0, 0, 0, { rx: Math.PI / 2 }).box(0.03, 0.03, 0.9, PAL.white, 0, 0, 0.5).build());
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(corkG, toy); m.visible = false; this.group.add(m); this.corks.push({ m, a: new V(), b: new V(), t: -1 }); }

    const star = new THREE.Shape();
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.42 : 1; if (i) star.lineTo(Math.cos(a) * r, Math.sin(a) * r); else star.moveTo(r, 0); }
    const sg = keep(new THREE.ShapeGeometry(star));
    for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(sg, keep(new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, side: THREE.DoubleSide }))); m.visible = false; this.group.add(m); this.stars.push({ m, t: -1, s: 1, dur: 0.1 }); }

    const bg = keep(new THREE.BoxGeometry(1, 1, 1));
    for (let i = 0; i < 5; i++) { const mat = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, fog: false })), m = new THREE.Mesh(bg, mat); m.visible = false; this.group.add(m); this.beams.push({ m, mat, t: -1 }); }

    this.water = keep(new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(0.055, 0)), keep(new THREE.MeshLambertMaterial({ color: 0xbfeaff, emissive: 0x3a7fa6 })), 72));
    this.water.frustumCulled = false; this.water.visible = false;
    this.group.add(this.water);
  }

  burst(x: number, y: number, z: number, o: BurstOpts): void {
    for (let i = 0; i < o.n; i++) {
      const k = this.next; this.next = (this.next + 1) % this.max;
      const a = Math.random() * Math.PI * 2, u = Math.random() * 2 - 1, r = Math.sqrt(1 - u * u), sp = o.speed * (0.35 + Math.random() * 0.75), j = k * 11, life = (o.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z;
      this.p[j + 3] = Math.cos(a) * r * sp + (o.dx ?? 0); this.p[j + 4] = u * sp + (o.up ?? 1.2); this.p[j + 5] = Math.sin(a) * r * sp + (o.dz ?? 0);
      this.p[j + 6] = life; this.p[j + 7] = life; this.p[j + 8] = (o.size ?? 1) * (0.6 + Math.random() * 0.8); this.p[j + 9] = (Math.random() - 0.5) * 22; this.p[j + 10] = o.grav ?? 1;
      this.chips.setColorAt(k, this.c.set(o.colors[i % o.colors.length]!));
    }
    if (this.chips.instanceColor) this.chips.instanceColor.needsUpdate = true;
  }

  /** A crumpled can leaves from where the whole one stood. `side` is where it was struck, -1..1. */
  tumble(src: THREE.Object3D, label: number, side: number, high: number, power: number): void {
    const c = this.cans[this.canNext]!; this.canNext = (this.canNext + 1) % this.cans.length;
    src.getWorldPosition(c.m.position); src.getWorldQuaternion(c.m.quaternion);
    c.s = src.scale.x; c.m.position.y += 0.33 * c.s;
    c.m.material = label < 0 ? this.gold : this.labels[label]!;
    c.v.set(-side * 2.6 + (Math.random() - 0.5) * 1.6, 3.4 + (1 - high) * 1.6 + Math.random() * 1.4, -(2.2 + Math.random() * 2.4)).multiplyScalar(power);
    c.w.set(-(7 + Math.random() * 9), (Math.random() - 0.5) * 6, side * 10 + (Math.random() - 0.5) * 6);
    c.life = 2.6; c.squash = 1; c.m.visible = true;
  }
  cork(from: THREE.Vector3, to: THREE.Vector3): void {
    const c = this.corks.find((k) => k.t < 0) ?? this.corks[0]!;
    c.a.copy(from); c.b.copy(to); c.t = 0; c.m.visible = true; c.m.position.copy(from); c.m.lookAt(to);
    c.m.rotateY(Math.PI);
  }
  star(at: THREE.Vector3, cam: THREE.Vector3, size: number, color: number, dur = 0.09): void {
    const s = this.stars.find((k) => k.t < 0) ?? this.stars[0]!;
    s.t = 0; s.s = size; s.dur = dur; s.m.visible = true;
    s.m.position.copy(at).addScaledVector(this.v.subVectors(cam, at).normalize(), 0.35); s.m.lookAt(cam); s.m.rotateZ(Math.random() * 3); s.m.scale.setScalar(size * 0.4);
    (s.m.material as THREE.MeshBasicMaterial).color.set(color);
  }
  beam(a: THREE.Vector3, b: THREE.Vector3, color: number, w: number): void {
    const k = this.beams.find((x) => x.t < 0) ?? this.beams[0]!;
    k.t = 0; k.mat.color.set(color); k.m.visible = true; k.m.position.copy(a).add(b).multiplyScalar(0.5); k.m.lookAt(b); k.m.scale.set(w, w, a.distanceTo(b));
  }
  /** Hose from the muzzle to the crosshair while tracking. */
  stream(on: boolean, from: THREE.Vector3, to: THREE.Vector3, time: number, dt: number): void {
    this.waterOn = Math.max(0, Math.min(1, this.waterOn + (on ? dt * 14 : -dt * 10)));
    this.water.visible = this.waterOn > 0;
    if (!this.water.visible) return;
    const n = this.water.count;
    for (let i = 0; i < n; i++) {
      const u = ((i + (time * 38) % 1) / n) * this.waterOn, w = u * u * 0.14;
      this.v.lerpVectors(from, to, u);
      this.v.y += Math.sin(u * Math.PI) * 0.22; this.v.x += Math.sin(i * 5.1 + time * 9) * w; this.v.y += Math.cos(i * 3.7 + time * 8) * w;
      const s = 0.4 + u * 1.2;
      this.m4.makeScale(s, s, s * 2.4).setPosition(this.v);
      this.water.setMatrixAt(i, this.m4);
    }
    this.water.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    const g = 9.8 * this.gravity, p = this.p;
    for (let k = 0, j = 0; k < this.max; k++, j += 11) {
      if (p[j + 6]! <= 0) continue;
      p[j + 6]! -= dt;
      if (p[j + 6]! <= 0) { this.chips.setMatrixAt(k, this.zero); continue; }
      p[j + 4]! -= g * p[j + 10]! * dt;
      p[j]! += p[j + 3]! * dt; p[j + 1]! += p[j + 4]! * dt; p[j + 2]! += p[j + 5]! * dt;
      if (p[j + 1]! < 0.03 && p[j + 4]! < 0) { p[j + 1] = 0.03; p[j + 4]! *= -0.35; p[j + 3]! *= 0.6; p[j + 5]! *= 0.6; p[j + 9]! *= 0.5; }
      const t = p[j + 6]!, s = p[j + 8]! * Math.min(1, (t / p[j + 7]!) * 2.2);
      this.q.setFromEuler(this.e.set(t * p[j + 9]!, t * p[j + 9]! * 0.7 + k, 0));
      this.chips.setMatrixAt(k, this.m4.compose(this.v.set(p[j]!, p[j + 1]!, p[j + 2]!), this.q, this.s.setScalar(s)));
    }
    this.chips.instanceMatrix.needsUpdate = true;
    for (const c of this.cans) {
      if (c.life <= 0) continue;
      c.life -= dt; c.squash = Math.max(0, c.squash - dt * 9);
      if (c.life <= 0) { c.m.visible = false; continue; }
      c.v.y -= g * dt;
      c.m.position.addScaledVector(c.v, dt);
      const w = c.w.length();
      if (w > 0.01) c.m.quaternion.premultiply(this.q.setFromAxisAngle(this.v.copy(c.w).multiplyScalar(1 / w), w * dt));
      const floor = 0.2 * c.s;
      if (c.m.position.y < floor && c.v.y < 0) { c.m.position.y = floor; c.v.y *= -0.42; c.v.x *= 0.62; c.v.z *= 0.62; c.w.multiplyScalar(0.55); if (Math.abs(c.v.y) < 0.6) c.v.y = 0; }
      const k = c.s * Math.min(1, c.life * 3.2);
      c.m.scale.set(k * (1 + c.squash * 0.35), k * (1 - c.squash * 0.3), k * (1 + c.squash * 0.35));
    }
    for (const c of this.corks) {
      if (c.t < 0) continue;
      c.t += dt / 0.055;
      if (c.t >= 1) { c.t = -1; c.m.visible = false; } else c.m.position.lerpVectors(c.a, c.b, c.t);
    }
    for (const s of this.stars) {
      if (s.t < 0) continue;
      s.t += dt / s.dur;
      if (s.t >= 1) { s.t = -1; s.m.visible = false; } else s.m.scale.setScalar(s.s * (s.t < 0.45 ? 0.4 + s.t * 1.33 : (1 - s.t) * 1.82));
    }
    for (const b of this.beams) {
      if (b.t < 0) continue;
      b.t += dt / 0.16;
      if (b.t >= 1) { b.t = -1; b.m.visible = false; } else b.mat.opacity = 0.9 * (1 - b.t);
    }
  }
  labelColor(i: number): number { return i < 0 ? PAL.mustard : LABEL_COLORS[i]!; }
  dispose(): void { this.group.removeFromParent(); for (const o of this.own) o.dispose(); }
}
