import * as THREE from 'three';
import { Builder, LABEL_COLORS, PAL, barrelGeometry, canGeometry, coinGeometry } from './geo';

const V = THREE.Vector3, JET = 20;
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
  private crumpled: THREE.BufferGeometry[]; private barrel: THREE.BufferGeometry;
  private corks: { m: THREE.Mesh; a: THREE.Vector3; b: THREE.Vector3; t: number }[] = [];
  private stars: { m: THREE.Mesh; t: number; s: number; dur: number }[] = [];
  private beams: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; t: number }[] = [];
  private water: THREE.InstancedMesh;
  private head = 0; private tail = 0; private jet: THREE.InstancedMesh; private core: THREE.InstancedMesh;
  private coins: { m: THREE.Mesh; vy: number; vx: number; life: number; s: number }[] = []; private coinGeo: THREE.BufferGeometry[];
  private wind: THREE.InstancedMesh; private windLeft = 0; private windT = 0;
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

    this.barrel = keep(barrelGeometry());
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

    this.water = keep(new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(0.055, 0)), keep(new THREE.MeshLambertMaterial({ color: 0xbfeaff, emissive: 0x3a7fa6 })), high ? 54 : 30));
    const tube = keep(new THREE.CylinderGeometry(1, 1, 1, 7, 1, true).rotateX(Math.PI / 2));
    this.jet = keep(new THREE.InstancedMesh(tube, keep(new THREE.MeshLambertMaterial({ color: 0x74cdf6, emissive: 0x2f86b8, transparent: true, opacity: 0.72, depthWrite: false })), JET));
    this.core = keep(new THREE.InstancedMesh(tube, keep(new THREE.MeshBasicMaterial({ color: 0xf4fdff, fog: false })), JET));
    const gust = keep(new THREE.BoxGeometry(1, 1, 1)), gustM = keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false, fog: false }));
    this.wind = keep(new THREE.InstancedMesh(gust, gustM, 9));
    for (const m of [this.water, this.jet, this.core, this.wind]) { m.frustumCulled = false; m.visible = false; this.group.add(m); }
    this.coinGeo = ([1, 2, 3] as const).map((t) => keep(coinGeometry(t)));
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(this.coinGeo[0]!, toy); m.visible = false; m.castShadow = true; this.group.add(m); this.coins.push({ m, vy: 0, vx: 0, life: 0, s: 1 }); }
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
    // Cans stand on their origin; the barrel turns about its own.
    c.s = src.scale.x; if (label >= 0) c.m.position.y += 0.33 * c.s;
    c.m.geometry = label < 0 ? this.barrel : this.crumpled[this.canNext % 3]!;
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
  /** Hose from the muzzle to the crosshair. Water leaves the muzzle, arrives, and the tail follows when you let go. */
  stream(on: boolean, from: THREE.Vector3, to: THREE.Vector3, time: number, dt: number): void {
    if (on) { if (this.tail > 0) this.head = this.tail = 0; this.head = Math.min(1, this.head + dt * 16); } else if (this.head > 0) {
      this.head = Math.min(1, this.head + dt * 16); this.tail += dt * 9;
      if (this.tail >= this.head) this.head = this.tail = 0;
    }
    const show = this.head > 0;
    this.water.visible = this.jet.visible = this.core.visible = show;
    if (!show) return;
    const span = this.head - this.tail, at = (u: number, out: THREE.Vector3): THREE.Vector3 => {
      out.lerpVectors(from, to, u); out.y += Math.sin(u * Math.PI) * 0.24;
      const w = u * (1 - u) * 0.1; out.x += Math.sin(u * 9 - time * 17) * w; out.y += Math.cos(u * 11 - time * 21) * w;
      return out;
    };
    for (let i = 0; i < JET; i++) {
      const u = this.tail + (i / JET) * span, w = this.tail + ((i + 1) / JET) * span;
      at(u, this.a); at(w, this.b);
      const len = this.a.distanceTo(this.b), r = (0.017 + u * 0.075) * (1 + 0.24 * Math.sin(u * 30 - time * 46));
      this.q.setFromUnitVectors(this.zed, this.v.subVectors(this.b, this.a).normalize());
      this.a.add(this.b).multiplyScalar(0.5);
      this.jet.setMatrixAt(i, this.m4.compose(this.a, this.q, this.s.set(r, r, len * 1.12)));
      this.core.setMatrixAt(i, this.m4.compose(this.a, this.q, this.s.set(r * 0.5, r * 0.5, len * 1.12)));
    }
    this.jet.instanceMatrix.needsUpdate = this.core.instanceMatrix.needsUpdate = true;
    const n = this.water.count;
    for (let i = 0; i < n; i++) {
      const u = this.tail + ((i + (time * 38) % 1) / n) * span, w = 0.03 + u * u * 0.2;
      at(u, this.a); this.a.x += Math.sin(i * 5.1 + time * 9) * w; this.a.y += Math.cos(i * 3.7 + time * 8) * w;
      const s = 0.2 + u * 0.95;
      this.water.setMatrixAt(i, this.m4.makeScale(s, s, s * 2).setPosition(this.a));
    }
    this.water.instanceMatrix.needsUpdate = true;
  }
  private zed = new V(0, 0, 1); private a = new V(); private b = new V();

  /** A struck coin flips up out of the yard. */
  flip(at: THREE.Vector3, tier: number, scale: number): void {
    const c = this.coins.find((k) => k.life <= 0) ?? this.coins[0]!;
    c.m.geometry = this.coinGeo[tier - 1]!; c.m.position.copy(at); c.m.rotation.set(0, 0, 0.2); c.m.visible = true;
    c.life = 1.15; c.s = scale * 1.25; c.vy = 5.2 * Math.sqrt(Math.max(0.35, this.gravity)); c.vx = (Math.random() - 0.5) * 1.6;
  }
  /** Tailwind: pale streaks blow across the back of the yard. One draw call. */
  gust(seconds: number): void { this.windLeft = seconds; }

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
    for (const c of this.coins) {
      if (c.life <= 0) continue;
      c.life -= dt; c.vy -= g * dt; c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.rotation.x += dt * 26;
      c.m.visible = c.life > 0; c.m.scale.setScalar(c.s * Math.min(1, Math.max(0.01, c.life * 3)));
    }
    if (this.windLeft > 0 || this.wind.visible) this.blow(dt);
    for (const b of this.beams) {
      if (b.t < 0) continue;
      b.t += dt / 0.16;
      if (b.t >= 1) { b.t = -1; b.m.visible = false; } else b.mat.opacity = 0.9 * (1 - b.t);
    }
  }
  private blow(dt: number): void {
    this.windLeft -= dt; this.windT += dt; this.wind.visible = this.windLeft > 0;
    if (!this.wind.visible) return;
    const fade = Math.min(1, this.windLeft / 1.5);
    for (let i = 0; i < this.wind.count; i++) {
      const u = (this.windT * (0.42 + (i % 3) * 0.09) + i * 0.37) % 1, k = Math.sin(u * Math.PI) * fade;
      this.wind.setMatrixAt(i, this.m4.makeScale(Math.max(0.001, k * (2.2 + (i % 4) * 0.7)), 0.022, 0.022).setPosition(-13 + u * 26, 2.6 + ((i * 1.7) % 3.6) + Math.sin(u * 7 + i) * 0.12, -14 - (i % 4) * 1.5));
    }
    this.wind.instanceMatrix.needsUpdate = true;
  }
  labelColor(i: number): number { return i < 0 ? PAL.mustard : LABEL_COLORS[i]!; }
  dispose(): void { this.group.removeFromParent(); for (const o of this.own) o.dispose(); }
}
