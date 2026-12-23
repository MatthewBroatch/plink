import * as THREE from 'three';
import { Builder } from './geo';
import type { Bits } from './props';
import type { Sight } from './sight';
import { RAIL_Y, RAIL_Z } from './world';

const BLOBS = 64, SPLATS = 44, DRIPS = 88, STAVES = 14, HOOPS = 4, STAY = 12, FADE = 1.6, GLASS = 3;
const AMBER = 0xc4620a, rnd = (a: number, b: number): number => a + Math.random() * (b - a);
const G = 10, WHITE = new THREE.Color(1, 1, 1);
/** Position 3, velocity 3, time to land, age, size, splat it makes or -1. */
const B = 10;
interface Splat { p: THREE.Vector3; n: THREE.Vector3; r: number; turn: number; t: number; ooze: number; gone: number; wall: boolean }
interface Lane { el: HTMLDivElement; x: number; w: number; len: number; t: number; wait: number; show: number }

/** A flat drop with a round edge and a white glint, one unit across the middle. The normals bulge, so the sun runs over it. */
function drop(lobes: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], n = 26, amber = new THREE.Color(AMBER), deep = new THREE.Color(0x8f3f04), pale = new THREE.Color(0xffa52e), glint = new THREE.Color(0xfff3d6);
  const edge = (i: number): number => { const a = (i / n) * Math.PI * 2; return 1 + (lobes ? 0.1 * Math.sin(a * 2 + 0.4) + 0.075 * Math.sin(a * lobes + 0.6) + 0.045 * Math.sin(a * (lobes * 2 + 1) + 2) : 0); };
  const put = (i: number, f: number, c: THREE.Color): void => { const a = (i / n) * Math.PI * 2, r = edge(i % n) * f; pos.push(Math.cos(a) * r, Math.sin(a) * r, 0.16 * Math.sqrt(Math.max(0, 1 - f * f))); const k = f * 0.85; nor.push(Math.cos(a) * k, Math.sin(a) * k, Math.sqrt(1 - k * k)); col.push(c.r, c.g, c.b); };
  const rings: [number, THREE.Color][] = [[0, pale], [0.45, amber], [0.82, amber], [1, deep]];
  for (let q = 1; q < rings.length; q++) for (let i = 0; i < n; i++) { const [f0, c0] = rings[q - 1]!, [f1, c1] = rings[q]!; put(i, f0, c0); put(i, f1, c1); put(i + 1, f1, c1); if (f0) { put(i, f0, c0); put(i + 1, f1, c1); put(i + 1, f0, c0); } }
  for (const [x, y, rx, ry, tilt] of [[-0.36, 0.42, 0.2, 0.085, 0.7], [-0.6, 0.12, 0.05, 0.075, 0]] as const) for (let i = 0; i < 10; i++) for (const k of [-1, i, i + 1]) { const a = (k / 10) * Math.PI * 2, u = k < 0 ? 0 : Math.cos(a) * rx, v = k < 0 ? 0 : Math.sin(a) * ry; pos.push(x + u * Math.cos(tilt) - v * Math.sin(tilt), y + u * Math.sin(tilt) + v * Math.cos(tilt), 0.17); nor.push(0, 0, 1); col.push(glint.r, glint.g, glint.b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
}

/** What is in the golden barrel. Staves, hoops, flying blobs, splats that stick and run, and a few drips on the glass. */
export class Syrup {
  readonly group = new THREE.Group();
  private wet: THREE.MeshPhongMaterial; private blob: THREE.InstancedMesh; private tail: THREE.InstancedMesh; private splat: THREE.InstancedMesh; private drip: THREE.InstancedMesh; private stave: THREE.InstancedMesh; private hoop: THREE.InstancedMesh;
  private b = new Float32Array(BLOBS * B); private s: Splat[] = Array.from({ length: SPLATS }, () => ({ p: new THREE.Vector3(), n: new THREE.Vector3(0, 0, 1), r: 0, turn: 0, t: -1, ooze: 0, gone: 0, wall: false }));
  /** Position, velocity, angle, spin, about which way. */
  private w = new Float32Array((STAVES + HOOPS) * 9); private woodT = -1; private age = -1; private todo = 0; private most = 0; private made = 0; private from = new THREE.Vector3(); private calm = false; private half = 0.5; private top = 0.3;
  private lanes: Lane[] = []; private pane: HTMLDivElement; private glassT = -1;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private u = new THREE.Vector3(); private k = new THREE.Vector3(); private z = new THREE.Vector3(0, 0, 1); private hit = { t: 0, n: new THREE.Vector3() }; private zero = new THREE.Matrix4().makeScale(0, 0, 0);
  constructor(root: HTMLElement, before: Element, gold: THREE.Material) {
    this.wet = new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: 0.86, shininess: 60, specular: 0x7a4a18, emissive: 0x5c2600, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const thick = new THREE.MeshPhongMaterial({ color: 0xe58a1a, emissive: 0x8a4200, shininess: 70, specular: 0xc89a5a, transparent: true, opacity: 0.93 });
    const stave = new THREE.CylinderGeometry(0.29, 0.29, 0.66, 2, 1, true, -0.23, 0.46), wood = new Builder().add(stave.clone(), 0xffd34a, 0, 0, -0.29).add(stave.clone().scale(-1, 1, 1), 0xd99a20, 0, 0, -0.27).build(); stave.dispose();
    this.blob = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), thick, BLOBS); this.tail = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2), thick, BLOBS);
    this.splat = new THREE.InstancedMesh(drop(5), this.wet, SPLATS); this.drip = new THREE.InstancedMesh(drop(0), this.wet, DRIPS); this.stave = new THREE.InstancedMesh(wood, gold, STAVES); this.hoop = new THREE.InstancedMesh(new Builder().add(new THREE.TorusGeometry(0.28, 0.022, 5, 18), 0xa8650c).build(), gold, HOOPS);
    for (const m of [this.blob, this.tail, this.splat, this.drip]) for (let i = 0; i < m.count; i++) m.setColorAt(i, WHITE); // there from the start, so the shader never has to change mid-game
    for (const m of this.all()) { m.frustumCulled = false; m.visible = false; this.group.add(m); for (let i = 0; i < m.count; i++) m.setMatrixAt(i, this.zero); } this.splat.renderOrder = 1; this.drip.renderOrder = 1;
    this.pane = document.createElement('div'); this.pane.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;visibility:hidden'; this.pane.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 4; i++) {
      const el = document.createElement('div'); el.style.cssText = 'position:absolute;left:0;top:0;will-change:transform,opacity';
      el.innerHTML = `<svg width="100%" height="100%" viewBox="0 0 40 400" preserveAspectRatio="none" style="display:block"><defs><linearGradient id="rg-sy${i}" x1="0" x2="1"><stop offset="0" stop-color="#8f3f04"/><stop offset=".3" stop-color="#e08a1c"/><stop offset=".7" stop-color="#c4620a"/><stop offset="1" stop-color="#8f3f04"/></linearGradient></defs><path d="M9 0H31C31 150 28 300 32 345C44 384 34 399 20 399S-4 384 8 345C12 300 9 150 9 0Z" fill="url(#rg-sy${i})" fill-opacity=".8"/><path d="M14 20C15 160 15 270 13 335" stroke="#ffe3ad" stroke-width="3" stroke-linecap="round" fill="none" opacity=".75"/><ellipse cx="13" cy="368" rx="3.5" ry="10" fill="#fff6e2" opacity=".9"/></svg>`;
      this.pane.append(el); this.lanes.push({ el, x: 0, w: 0, len: 0, t: -1, wait: 0, show: 1 });
    }
    root.insertBefore(this.pane, before);
  }
  /** The same mess in ketchup and mustard, turn about: tints over the amber. */
  private season(sauce: boolean): void {
    const plain = WHITE, red = new THREE.Color(1.05, 0.12, 0.4), yellow = new THREE.Color(1.25, 1.65, 0.6), at = (i: number): THREE.Color => !sauce ? plain : i % 3 ? red : yellow;
    for (const [m, per] of [[this.splat, 1], [this.drip, 2], [this.blob, 1], [this.tail, 1]] as const) { for (let i = 0; i < m.count; i++) m.setColorAt(i, at(Math.floor(i / per))); m.instanceColor!.needsUpdate = true; }
    this.wet.emissive.set(sauce ? 0x3a0800 : 0x5c2600); (this.blob.material as THREE.MeshPhongMaterial).emissive.set(sauce ? 0x4a1000 : 0x8a4200); this.pane.style.filter = sauce ? 'hue-rotate(-28deg) saturate(1.5)' : '';
  }
  private all(): THREE.InstancedMesh[] { return [this.blob, this.tail, this.splat, this.drip, this.stave, this.hoop]; }
  get busy(): boolean { return this.age >= 0; }
  get flying(): boolean { return this.woodT >= 0; }

  /** `half` and `top` are the slopes at the side and top of the view; `yaw` is where the player looks. */
  burst(from: THREE.Vector3, calm: boolean, rich: boolean, half: number, top: number, w: number, h: number, sauce = false): void {
    this.clear(); this.season(sauce); this.age = 0; this.calm = calm; this.from.copy(from); this.half = half; this.top = top; this.made = 0; this.todo = calm ? 7 : rich ? 74 : 28; this.most = calm ? 5 : rich ? SPLATS : 18; this.wet.opacity = 0.86;
    for (const m of this.all()) m.visible = true;
    if (sauce) this.stave.visible = this.hoop.visible = false;
    if (calm) { this.stave.visible = this.hoop.visible = this.blob.visible = this.tail.visible = false; return; }
    this.woodT = 0;
    for (let i = 0, j = 0; i < STAVES + HOOPS; i++, j += 9) { const a = (i / STAVES) * Math.PI * 2, k = this.w, ring = i >= STAVES; k[j] = from.x + Math.cos(a) * 0.25; k[j + 1] = from.y + Math.sin(a) * 0.25; k[j + 2] = from.z + (ring ? (i - STAVES - 1.5) * 0.2 : 0); k[j + 3] = ring ? rnd(-3.5, 3.5) : Math.cos(a) * rnd(2.4, 5.5); k[j + 4] = (ring ? 3 : Math.sin(a) * 3.4 + 2.6) + rnd(0, 1.6); k[j + 5] = rnd(-3.4, 0.2); k[j + 6] = a; k[j + 7] = rnd(6, 15) * (i % 2 ? 1 : -1); k[j + 8] = rnd(0, 6); }
    // The rest of the wave: fat drops that go up, out and down again without leaving a mark.
    for (let i = SPLATS; i < BLOBS; i++) this.shoot(i, rnd(-4.5, 4.5), rnd(1.5, 7), rnd(-3, 1.6), rnd(1, 1.6), rnd(0.07, 0.2), -1);
    this.glassT = 0; this.pane.style.visibility = 'visible';
    const wide = Math.max(20, Math.min(46, w * 0.03)), at = [0.012, 0.125, 0.875, 0.988];
    this.lanes.forEach((l, i) => { const side = i === 0 || i === 3; l.t = 0; l.show = 1; l.wait = rnd(0, 0.45) + (side ? 0 : 0.15); l.w = wide * rnd(0.8, 1.25); l.len = h * (side ? rnd(0.5, 0.72) : rnd(0.17, 0.24)); l.x = Math.max(-l.w * 0.3, Math.min(w - l.w * 0.7, at[i]! * w - l.w / 2 + rnd(-0.012, 0.012) * w)); l.el.style.width = `${l.w}px`; l.el.style.height = `${l.len}px`; l.el.style.opacity = '1'; l.el.style.transform = `translate(${l.x}px,${-l.len - 4}px)`; });
  }
  private shoot(i: number, vx: number, vy: number, vz: number, land: number, size: number, splat: number): void { const j = i * B, b = this.b; b[j] = this.from.x; b[j + 1] = this.from.y; b[j + 2] = this.from.z; b[j + 3] = vx; b[j + 4] = vy; b[j + 5] = vz; b[j + 6] = land; b[j + 7] = 0; b[j + 8] = size; b[j + 9] = splat; }

  /** Finds one more place for syrup to land, somewhere the player can see it. */
  private aim(sight: Sight, eye: THREE.Vector3, yaw: number): void {
    const i = this.made, s = this.s[i]!; this.todo--;
    // Around where it burst, more of it low down than high up; every third one anywhere in view.
    const dz = eye.z - this.from.z, fx = (this.from.x - eye.x) / dz, wide = this.todo % 2 === 0; let x = wide ? rnd(-0.96, 0.96) * this.half : Math.max(-this.half * 0.97, Math.min(this.half * 0.97, fx + rnd(-0.34, 0.34))), y = wide ? rnd(-0.12, this.top * 0.9) : rnd(-0.3, 0.12), z = -1;
    if (yaw && wide) { const c = Math.cos(yaw), n = Math.sin(yaw); z = -c - x * n; x = x * c - n; }
    const d = this.v.set(x, y, z).normalize(); if (!sight.cast(d, this.hit)) return;
    const dist = this.hit.t; if (dist > 34 || dist < 4) return; s.n.copy(this.hit.n); s.p.copy(eye).addScaledVector(d, dist); let r = (0.2 + 0.34 * Math.random() ** 1.6) * Math.max(0.8, dist / 13); s.wall = s.n.y < 0.75;
    const fence = Math.abs(s.p.z - RAIL_Z) < 0.24 && s.p.y < RAIL_Y + 0.05;
    if (fence) { if (s.n.y > 0.5) return; r = Math.min(r, (RAIL_Y - 0.06 - s.p.y) * 0.8, s.p.y * 0.8); s.p.z = Math.max(s.p.z, RAIL_Z + 0.03); } else {
      // Nothing hangs over an edge: all round it there has to be more of the same.
      for (let tries = 0; ; tries++) {
        this.u.set(1, 0, 0).addScaledVector(s.n, -s.n.x).normalize(); this.k.crossVectors(s.n, this.u); let ok = 0;
        for (let q = 0; q < 4; q++) { const a = q * 1.571 + 0.5; d.copy(s.p).addScaledVector(this.u, Math.cos(a) * r).addScaledVector(this.k, Math.sin(a) * r).sub(eye); const len = d.length(); if (sight.cast(d.divideScalar(len), this.hit) && Math.abs(this.hit.t - len) < 0.09 * Math.max(1, dist / 12)) ok++; }
        if (ok >= 4) break; if (tries) return; r *= 0.45;
      }
    }
    if (r < 0.07) return;
    s.r = r; s.turn = s.wall ? rnd(-0.4, 0.4) : rnd(0, 6.3); s.t = this.calm ? 0 : -1; s.gone = 0; s.ooze = 0; this.made++;
    if (!this.calm) { const T = 0.34 + dist * 0.022 + rnd(0, 0.35), v = this.v.subVectors(s.p, this.from); this.shoot(i, v.x / T, v.y / T + (G * T) / 2, v.z / T, T, Math.min(0.3, r * 0.55), i); }
  }
  /** Something under the syrup has moved: whatever stuck there is flung off. */
  wipe(p: THREE.Vector3, r: number): void { if (this.age >= 0) for (const s of this.s) if (s.t >= 0 && !s.gone && s.p.distanceTo(p) < r + s.r * 0.5) s.gone = 0.001; }

  update(dt: number, sight: () => Sight, bits: Bits, eye: THREE.Vector3, yaw: number, targets: (x: number, y: number, w: number, h: number) => boolean): void {
    if (this.age < 0) return;
    this.age += dt; if (this.age > STAY + FADE + 1.4) { this.clear(); return; }
    for (let i = 0; i < 7 && this.todo > 0 && this.made < this.most; i++) this.aim(sight(), eye, yaw);
    const { b, m4, q, v, k } = this;
    if (this.woodT >= 0) {
      if ((this.woodT += dt) > 2.2) { this.woodT = -1; this.stave.visible = this.hoop.visible = this.blob.visible = this.tail.visible = false; b.fill(0); } else {
        const fade = Math.min(1, (2.2 - this.woodT) * 3), w = this.w;
        for (let i = 0, j = 0; i < STAVES + HOOPS; i++, j += 9) {
          w[j + 4]! -= G * dt; w[j]! += w[j + 3]! * dt; w[j + 1]! += w[j + 4]! * dt; w[j + 2]! += w[j + 5]! * dt; w[j + 6]! += w[j + 7]! * dt;
          if (w[j + 1]! < 0.08) { w[j + 1] = 0.08; w[j + 4]! *= -0.38; w[j + 3]! *= 0.6; w[j + 5]! *= 0.6; w[j + 7]! *= 0.55; }
          const m = i < STAVES ? this.stave : this.hoop, at = i < STAVES ? i : i - STAVES; v.set(w[j]!, w[j + 1]!, w[j + 2]!);
          m.setMatrixAt(at, bits.hides(v.x, v.y, v.z, 0.3) ? this.zero : m4.compose(v, q.setFromEuler(this.e.set(w[j + 6]!, w[j + 8]!, w[j + 6]! * 0.7)), k.setScalar(fade)));
        }
        this.stave.instanceMatrix.needsUpdate = this.hoop.instanceMatrix.needsUpdate = true;
        for (let i = 0, j = 0; i < BLOBS; i++, j += B) {
          if (b[j + 8]! <= 0) continue;
          b[j + 7]! += dt; const t = b[j + 7]!, over = t >= b[j + 6]!, n = b[j + 9]!;
          if (over && n >= 0 && this.s[n]!.t < 0) this.s[n]!.t = 0;
          const x = b[j]! + b[j + 3]! * t, y = b[j + 1]! + b[j + 4]! * t - (G * t * t) / 2, z = b[j + 2]! + b[j + 5]! * t, r = b[j + 8]!;
          if (over || y < 0.05 || bits.hides(x, y, z, r * 1.5)) { if (over || y < 0.05) b[j + 8] = 0; this.blob.setMatrixAt(i, this.zero); this.tail.setMatrixAt(i, this.zero); continue; }
          const vy = b[j + 4]! - G * t; v.set(b[j + 3]!, vy, b[j + 5]!); const speed = v.length(), wob = 0.16 * Math.sin(t * 22 + i); q.setFromUnitVectors(this.z, v.divideScalar(speed || 1));
          this.blob.setMatrixAt(i, m4.compose(k.set(x, y, z), q, this.u.set(r * (1 + wob), r * (1 - wob), r * 1.2)));
          // A string behind it, as long as it is fast.
          q.setFromUnitVectors(this.z, v.negate()); this.tail.setMatrixAt(i, m4.compose(k, q, this.u.set(r * 0.93, r * 0.93, Math.min(1.5, r * 2 + speed * 0.085) * Math.min(1, t * 6))));
        }
        this.blob.instanceMatrix.needsUpdate = this.tail.instanceMatrix.needsUpdate = true;
      }
    }
    if (this.age > STAY) this.wet.opacity = 0.86 * Math.max(0, 1 - (this.age - STAY) / FADE);
    for (let i = 0; i < SPLATS; i++) {
      const s = this.s[i]!; if (s.t < 0) continue; s.t += dt; if (s.gone) s.gone += dt;
      const t = s.t, pop = this.calm ? 1 : t > 0.6 ? 1 : 1 - Math.exp(-9 * t) * Math.cos(t * 26), out = s.gone ? Math.max(0, 1 - s.gone / 0.18) : 1, r = s.r * pop * out;
      // Its own upright: the way syrup runs is always down the face.
      if (s.wall) { this.u.set(0, 1, 0).addScaledVector(s.n, -s.n.y).normalize(); } else this.u.set(0, 0, -1).addScaledVector(s.n, s.n.z).normalize();
      this.k.crossVectors(this.u, s.n); this.m4.makeBasis(this.k, this.u, s.n); q.setFromRotationMatrix(this.m4); this.q2.setFromAxisAngle(this.z, s.turn); if (!this.calm) s.ooze += dt * 0.05 * Math.exp(-t * 0.13);
      const run = s.wall ? s.ooze * Math.min(1, s.r * 3) : 0; v.copy(s.p).addScaledVector(s.n, 0.012 + i * 0.0006).addScaledVector(this.u, -run * 0.35);
      this.splat.setMatrixAt(i, m4.compose(v, this.q2.premultiply(q), k.set(r, r * (1 - 0.1 * Math.min(1, t / 6)), Math.max(0.0001, r * 0.6))));
      for (let g = 0; g < 2; g++) {
        const at = i * 2 + g; if (at >= DRIPS) break; if (!s.wall || t < 0.25) { this.drip.setMatrixAt(at, this.zero); continue; }
        // Two runs from the lower edge, one keener than the other. They stop short of the ground.
        const side = (g ? 0.42 : -0.3) * s.r, free = Math.max(0, s.p.y - s.r * 0.6 - 0.05), len = Math.min(free, run * (g ? 0.9 : 1.6) + 0.04) * out, thin = Math.min(0.075, s.r * 0.2) * out * (s.p.z < -16 ? 1.7 : 1);
        this.u.set(0, 1, 0).addScaledVector(s.n, -s.n.y).normalize(); this.k.crossVectors(this.u, s.n);
        v.copy(s.p).addScaledVector(s.n, 0.014 + at * 0.0004).addScaledVector(this.k, side).addScaledVector(this.u, -s.r * 0.62 - len / 2 - run * 0.35);
        this.drip.setMatrixAt(at, m4.compose(v, q, k.set(thin, len / 2 + thin, thin * 1.2)));
      }
    }
    this.splat.instanceMatrix.needsUpdate = this.drip.instanceMatrix.needsUpdate = true;
    if (this.glassT < 0) return;
    this.glassT += dt; let on = false;
    for (const l of this.lanes) {
      const t = this.glassT - l.wait; if (t < 0) { on = true; continue; } if (t > GLASS) { l.el.style.opacity = '0'; continue; } on = true;
      // Quick at first, then it drags. A target in its lane sends it away at once.
      const y = -l.len + l.len * (1 - Math.exp(-t * 1.5)) * 0.98 + 6 * Math.sin(t * 5) * Math.exp(-t); if (targets(l.x, 0, l.w, y + l.len)) l.show = Math.min(l.show, 0.999);
      if (l.show < 1) l.show = Math.max(0, l.show - dt * 7);
      l.el.style.transform = `translate(${l.x.toFixed(1)}px,${y.toFixed(1)}px)`; l.el.style.opacity = (Math.min(1, (GLASS - t) * 2) * l.show).toFixed(2);
    }
    if (!on) this.wipeGlass();
  }
  private wipeGlass(): void { this.glassT = -1; this.pane.style.visibility = 'hidden'; }
  clear(): void { this.age = this.woodT = -1; this.todo = 0; this.b.fill(0); for (const s of this.s) { s.t = -1; } for (const m of this.all()) { m.visible = false; for (let i = 0; i < m.count; i++) m.setMatrixAt(i, this.zero); m.instanceMatrix.needsUpdate = true; } this.wipeGlass(); }
  dispose(): void { this.group.removeFromParent(); this.pane.remove(); (this.blob.material as THREE.Material).dispose(); this.wet.dispose(); for (const m of this.all()) { m.geometry.dispose(); m.dispose(); } }
}
