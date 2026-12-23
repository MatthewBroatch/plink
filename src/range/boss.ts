import * as THREE from 'three';
import type { BossDef } from '../content/bosses';
import { BOSS_ART, one, type BossArt } from './bossart';
import { PAL } from './geo';
import type { Shape } from './hit';
import { Later, type Mode, type Stage } from './modes';
import type { Hit, Target } from './targets';

/** How hard a fight is. `level` is how many have been beaten on this trip; it stops rising at 5. */
export function terms(level: number) {
  const l = Math.max(0, Math.min(5, level));
  return {
    seconds: 80 - l * 2, hearts: 5,
    /** Speed: things to shoot down, seconds between throws, seconds in the air. */
    junk: 10 + l * 2, every: 1.5 - l * 0.13, air: 3.7 - l * 0.27,
    /** Precision: weak points to hit, seconds each stays lit, its size. */
    weak: 6 + l, lit: 2.7 - l * 0.17, size: 1 - l * 0.045,
    /** Tracking: seconds of fire the driver takes, and how fast it dodges. */
    hold: 4.5 + l * 0.6, fast: 1 + l * 0.12,
    /** Seconds between throws while the player is busy with something else. */
    pester: 4.2 - l * 0.34,
  };
}
const Z = -8.7, rand = (a: number, b: number): number => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp, mix = THREE.MathUtils.lerp;
const ORDERS = ['Shoot down what it throws', 'Hit the bullseyes', ''] as const;
interface Junk { t: Target; from: THREE.Vector3; to: THREE.Vector3; at: number; dur: number; high: number; spin: number }
interface Loose { m: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; life: number }

/**
 * A boss fight: shoot down what it throws, hit its weak points, then hold fire on whoever is driving. One stage each for speed,
 * precision and tracking. Five hearts and a clock: run out of either and the boss wins.
 */
export class BossFight implements Mode {
  phase: 'in' | 'run' | 'over' = 'in';
  /** Set by the range while the mouse still has to be captured. */
  waiting = false;
  stage = 0; hearts: number; left: number; won = false;
  private art: BossArt; private k: ReturnType<typeof terms>; private g = new THREE.Group(); private lid: THREE.Mesh; private parts: THREE.Mesh[]; private own: THREE.BufferGeometry[] = []; private junkGeo: THREE.BufferGeometry[]; private pilotGeo: THREE.BufferGeometry;
  private size: number; private reach: number; private time = 0; private t = 0; private landed = false; private later = new Later(); private stagger = 0; private hurtT = 0; private throwT = 0; private x = 0; private vx = 1;
  private junk: Junk[] = []; private loose: Loose[] = []; private done = 0; private weak: { t: Target; at: readonly [number, number, number]; age: number } | null = null; private spot = -1;
  private core: Target | null = null; private cx = 0; private cy = 0; private gx = 0; private gy = 0; private cv = new THREE.Vector2(); private soak = 0; private tick = 0; private said = 0; private ended = false;
  private v = new THREE.Vector3();

  constructor(private s: Stage, readonly def: BossDef, readonly level: number) {
    const a = (this.art = BOSS_ART[def.id]), geo = (m: Parameters<typeof one>[0]): THREE.BufferGeometry => { const g = one(m); this.own.push(g); return g; }, mesh = (m: Parameters<typeof one>[0]): THREE.Mesh => { const o = new THREE.Mesh(geo(m), s.toy); o.castShadow = true; o.receiveShadow = true; return o; };
    this.k = terms(level); this.hearts = this.k.hearts; this.left = this.k.seconds;
    const sky = s.sky(Z), edge = Math.min(9, sky.edge); this.size = clamp(Math.min(edge / 3.7, sky.top / 5.3), 0.72, 1); this.reach = clamp(edge - 2.2 * this.size, 0.25, 2.4);
    this.g.add(mesh(a.body)); this.lid = mesh(a.lid.make); this.lid.position.set(...a.lid.at); this.g.add(this.lid);
    this.parts = a.parts.map((p) => { const m = mesh(p.make); m.position.set(...p.at); this.g.add(m); return m; });
    this.junkGeo = a.junk.map(geo); this.pilotGeo = geo(a.pilot);
    this.g.scale.setScalar(this.size); this.g.position.set(0, 14, Z); s.enter(this.g, true);
    this.plate();
  }
  get open(): boolean { return this.phase === 'run' && !this.waiting; }
  shot(): void { /* nobody is counting */ }
  slip(): void { /* it waits */ }
  tap(): void { /* the hose does the work */ }
  release(): void { this.s.hud.hold(0); }
  end(): void {
    this.later.clear(); const h = this.s.hud; h.hold(0); h.boss(null); h.banner(null); this.s.targets.clear((t) => t.kind === 'golden');
    this.s.enter(this.g, false); for (const l of this.loose) this.s.enter(l.m, false); for (const g of this.own) g.dispose(); this.own = []; this.loose = [];
  }

  // ---------- Clock ----------
  update(dt: number): void {
    const s = this.s, calm = s.calm();
    if (this.waiting && this.phase !== 'over') { if (!this.said) { this.said = 1; s.hud.banner('Ready?', 'Click to fight', calm); } return; }
    if (this.said) { this.said = 0; s.hud.banner(null); }
    this.time += dt; this.t += dt; this.hurtT = Math.max(0, this.hurtT - dt * 3.4); this.later.step(dt); this.tumble(dt);
    if (this.phase === 'in') this.arrive(); else if (this.phase === 'run') this.run(dt); else this.finale(dt);
    if (this.ended) return;
    this.pose(dt); this.fly(dt); this.aimers(dt);
    this.plate();
  }
  private plate(): void {
    const k = this.k, share = [this.done / k.junk, this.done / k.weak, this.soak / k.hold];
    this.s.hud.boss({ name: this.def.name, hearts: this.hearts, of: k.hearts, left: this.left, bars: [0, 1, 2].map((i) => (this.won || i < this.stage ? 0 : i > this.stage ? 1 : 1 - Math.min(1, share[i]!))), line: this.phase === 'over' ? '' : ORDERS[this.stage] || `Hold fire on the ${this.def.pilot}` });
  }
  private arrive(): void {
    const fall = this.s.calm() ? 0.01 : 0.55;
    if (!this.landed && this.t >= fall) {
      this.landed = true; const p = this.g.position, sfx = this.s.api.sfx; this.s.quake(1); this.s.jolt(0.05);
      sfx.play('bossSmash', { volume: 0.9 }); sfx.play('dart', { volume: 1.2, pitch: 0.4 });
      if (this.art.walk !== 'hover') this.s.fx.burst(p.x, 0.2, Z + 0.6, { n: 34, speed: 5, colors: [0xe8d9a8, 0xb99a6a, PAL.white], size: 1.8, life: 1.1, up: 1.4 });
    }
    if (this.t >= fall + 0.75) { this.phase = 'run'; this.begin(0); }
  }
  private begin(stage: number): void {
    this.stage = stage; this.done = 0; this.stagger = stage ? 1.5 : 0; this.throwT = stage ? this.k.pester : 0.5;
    this.s.hud.banner(stage === 2 ? 'Now!' : stage === 1 ? 'It’s wobbling!' : 'Fight!', ORDERS[stage as 0 | 1 | 2] || `Hold fire on the ${this.def.pilot}`, this.s.calm());
    this.s.api.sfx.play(stage ? 'rankUp' : 'go'); this.later.add(1.5, () => this.s.hud.banner(null));
    if (stage === 2) this.later.add(0.7, () => this.unlid());
  }
  private run(dt: number): void {
    if (this.stagger > 0) { this.stagger -= dt; return; }
    const k = this.k, was = Math.ceil(this.left); this.left = Math.max(0, this.left - dt);
    if (Math.ceil(this.left) !== was && this.left > 0 && this.left <= 10) this.s.api.sfx.play('countdown', { pitch: 1.2, volume: 0.6 });
    if (this.left <= 0) { this.lose('Out of time'); return; }
    this.throwT -= dt;
    // Only as many in the air as are still wanted, so nobody has to mop up.
    if (this.throwT <= 0 && this.junk.length < 4 && (this.stage || this.done + this.junk.length < k.junk)) { this.throwT = this.stage ? k.pester * rand(0.85, 1.15) : k.every * rand(0.8, 1.2); this.toss(); }
    if (this.stage === 0 && this.done >= k.junk) this.next(); else if (this.stage === 1) { if (this.done >= k.weak) this.next(); else if (!this.weak) this.light(); } else if (this.stage === 2 && this.core && this.soak >= k.hold) this.win();
  }
  private next(): void {
    if (this.weak) { this.s.targets.release(this.weak.t); this.weak = null; }
    this.sweep(); this.reel(1); this.begin(this.stage + 1);
  }

  // ---------- The machine itself ----------
  private out(x: number, y: number, z: number, to = new THREE.Vector3()): THREE.Vector3 { this.g.updateMatrixWorld(true); return to.set(x, y, z).applyMatrix4(this.g.matrixWorld); }
  /** Where it stands and how it carries itself. */
  private pose(dt: number): void {
    const g = this.g, calm = this.s.calm(), T = this.time, w = this.art.walk, live = this.phase === 'run' && this.stagger <= 0, hover = w === 'hover' ? 0.35 + (calm ? 0 : Math.sin(T * 1.7) * 0.16) : 0;
    if (this.phase === 'over') return;
    if (this.phase === 'in') { const u = Math.min(1, this.t / (calm ? 0.01 : 0.55)), sq = this.landed && !calm ? Math.exp(-(this.t - 0.55) * 8) * Math.cos((this.t - 0.55) * 24) * 0.22 : 0; g.position.set(0, mix(13, hover, u * u), Z); g.scale.set(this.size * (1 + sq * 0.5), this.size * (1 - sq), this.size * (1 + sq * 0.5)); return; }
    if (live) { const speed = (this.stage === 2 ? 0.45 : 0.85 + this.stage * 0.2) * (1 + this.level * 0.08); this.x += this.vx * speed * dt; if (Math.abs(this.x) > this.reach) { this.x = Math.sign(this.x) * this.reach; this.vx = -Math.sign(this.x); } }
    const step = calm ? 0 : live ? 1 : 0.3, h = this.hurtT, dizzy = this.stagger > 0 && !calm ? Math.sin(T * 9) * 0.1 : 0;
    const hop = w === 'hop' ? Math.abs(Math.sin(T * 3.6)) * 0.2 * step : w === 'scuttle' ? Math.abs(Math.sin(T * 8)) * 0.07 * step : w === 'roll' ? Math.abs(Math.sin(T * 13)) * 0.02 * step : 0;
    const lean = w === 'sway' ? Math.sin(T * 2.3) * 0.07 : w === 'hop' ? Math.sin(T * 3.6) * 0.05 : w === 'hover' ? Math.sin(T * 1.3) * 0.08 : Math.sin(T * 5) * 0.025;
    const sq = calm ? 0 : h * Math.sin(T * 34) * 0.07; g.position.set(this.x + (calm ? 0 : Math.sin(T * 60) * h * 0.06), hop + hover, Z - h * 0.18); g.rotation.set(-h * 0.1, 0, lean * step + dizzy); g.scale.set(this.size * (1 + sq), this.size * (1 - sq), this.size * (1 + sq));
    if (!this.core && this.lid.parent === g) { const gape = this.throwT < 0.35 && live ? 0.5 : 0.06; this.lid.rotation.x += (-gape - this.lid.rotation.x) * Math.min(1, dt * 14); }
  }
  /** It takes a knock: a cry, a flinch, a shower of bits. */
  private reel(k: number, p?: THREE.Vector3): void {
    const at = p ?? this.out(0, 1.8, 1), a = this.art, calm = this.s.calm(); this.hurtT = Math.min(1, this.hurtT + k); this.s.quake(k * 0.45);
    this.s.api.sfx.play(a.cry[0], { pitch: a.cry[1] * rand(0.92, 1.1), volume: 0.4 + k * 0.7, pan: clamp(at.x / 6, -0.6, 0.6) });
    this.s.fx.burst(at.x, at.y, at.z + 0.2, { n: Math.round((calm ? 6 : 18) * (0.5 + k)), speed: 3.5 + k * 2, colors: a.chips, size: 1 + k * 0.5, life: 0.9, up: 1.8, dz: 1.4 });
  }
  /** Something comes off for good. */
  private shed(m: THREE.Mesh, side: number): void {
    const p = m.getWorldPosition(new THREE.Vector3()); this.g.remove(m); m.position.copy(p); m.scale.setScalar(this.size); this.s.enter(m, true);
    this.loose.push({ m, v: new THREE.Vector3(side * rand(2.5, 4), rand(5.5, 7.5), rand(1, 2.5)), w: new THREE.Vector3(rand(-6, 6), rand(-4, 4), -side * rand(4, 8)), life: 3 });
    this.s.api.sfx.play('snap', { pitch: 0.7, volume: 0.9 }); this.s.api.sfx.play('whoosh', { pitch: 0.8, volume: 0.7 }); this.s.jolt(0.05);
  }
  private tumble(dt: number): void {
    const calm = this.s.calm();
    for (const l of [...this.loose]) {
      l.v.y -= 9 * dt; l.m.position.addScaledVector(l.v, dt); if (!calm) { l.m.rotation.x += l.w.x * dt; l.m.rotation.y += l.w.y * dt; l.m.rotation.z += l.w.z * dt; }
      if (l.m.position.y < 0.15 && l.v.y < 0) { l.v.y *= -0.4; l.v.x *= 0.6; l.v.z *= 0.6; l.m.position.y = 0.15; if (l.v.y > 1) this.s.api.sfx.play('miss', { volume: 0.5, pitch: 0.6 }); }
      if ((l.life -= dt) <= 0) { this.s.enter(l.m, false); this.loose = this.loose.filter((q) => q !== l); }
    }
  }

  // ---------- One: what it throws ----------
  private toss(): void {
    const s = this.s, a = this.art, from = this.out(...a.mouth), i = Math.floor(Math.random() * a.junk.length), wide = Math.min(1.5, s.sky(-4).edge * 0.6);
    const to = new THREE.Vector3(clamp(from.x * 0.3 + rand(-1, 1) * wide, -wide, wide), rand(1.3, 2.1), -2.5), t = s.targets.spawn('foe', from.x, from.y, from.z, { geo: this.junkGeo[i]!, shape: JUNK });
    this.junk.push({ t, from, to, at: 0, dur: this.k.air * (this.stage ? 1.15 : 1), high: rand(0.9, 1.7) * (this.size < 0.9 ? 0.8 : 1), spin: rand(-3, 3) });
    s.api.sfx.play('whoosh', { pitch: 1.3 + rand(0, 0.3), volume: 0.45, pan: clamp(from.x / 6, -0.6, 0.6) });
  }
  private fly(dt: number): void {
    if (this.phase !== 'run') return;
    for (const j of [...this.junk]) {
      j.at += dt; const u = j.at / j.dur, m = j.t.mesh;
      if (u >= 1) { this.junk = this.junk.filter((q) => q !== j); this.s.targets.release(j.t); this.ouch(); if (this.phase !== 'run') return; continue; }
      // Slow off the mark, so there is time to see where it is going.
      const k = u ** 1.35; m.position.lerpVectors(j.from, j.to, k); m.position.y += Math.sin(Math.min(1, u * 1.06) * Math.PI) * j.high * (1 - u * 0.35);
      // Never out of sight, or behind the sign at the top.
      const mid = 1.7 - 0.04 * m.position.z; m.position.y = Math.min(m.position.y, mid + (this.s.sky(m.position.z).top - mid) * 0.52); if (!this.s.calm()) m.rotation.z += j.spin * dt;
    }
  }
  /** One got through. */
  private ouch(): void {
    const s = this.s; this.hearts--; s.api.miss(); s.hud.splat(this.art.splat, s.calm()); s.quake(0.9);
    s.api.sfx.play('splat', { volume: 0.9 }); s.api.sfx.play('deny', { volume: 0.7, pitch: 0.7 });
    if (this.hearts <= 0) this.lose('Out of hearts');
  }
  private sweep(): void { for (const j of this.junk) { const p = j.t.mesh.position; this.s.fx.burst(p.x, p.y, p.z, { n: 6, speed: 2, colors: this.art.chips, size: 0.8, life: 0.6 }); this.s.targets.release(j.t); } this.junk = []; }

  // ---------- Two: weak points ----------
  private light(): void {
    const n = this.art.spots.length; let i = Math.floor(Math.random() * n); if (i === this.spot) i = (i + 1) % n; this.spot = i;
    const at = this.art.spots[i]!, p = this.out(...at), t = this.s.targets.spawn('foe', p.x, p.y, p.z, { scale: this.k.size * (this.size < 0.9 ? 1.05 : 1), shape: WEAK, pop: 0.14 });
    this.weak = { t, at, age: 0 }; this.s.api.sfx.play('firefly', { volume: 0.9, pitch: 0.8 });
  }
  /** Keeps the bullseye on its spot, and the driver out of the player's way. */
  private aimers(dt: number): void {
    if (this.phase !== 'run') return;
    const w = this.weak;
    if (w) {
      w.age += dt; const p = this.out(...w.at, this.v); w.t.mesh.position.copy(p); w.t.mesh.rotation.z = this.g.rotation.z;
      // Shrinks away at the end of its time, and turns up somewhere else.
      const left = this.k.lit - w.age; if (left < 0.4) w.t.scale = Math.max(0.25, (left / 0.4) * this.k.size); if (left <= 0) { this.s.targets.release(w.t); this.weak = null; }
    }
    const c = this.core; if (!c) return;
    const top = this.s.sky(Z).y1, seat = this.out(...this.art.seat, this.v), wide = Math.min(2.1, this.s.sky(Z).edge * 0.6), f = this.k.fast * (0.85 + 0.35 * (this.soak / this.k.hold));
    this.tick -= dt; if (this.tick <= 0) { this.tick = rand(0.7, 1.3) / f; this.gx = clamp(this.x * 0.4 + rand(-1, 1) * wide, -wide - 0.4, wide + 0.4); this.gy = rand(1.7, top - 0.1); }
    const calm = this.s.calm() ? 0.75 : 1, d = this.v.set(this.gx - this.cx, this.gy - this.cy, 0), far = d.length() || 1, want = Math.min(far * 2.6, 2.1 * f) * calm;
    this.cv.x += ((d.x / far) * want - this.cv.x) * Math.min(1, dt * 5); this.cv.y += ((d.y / far) * want - this.cv.y) * Math.min(1, dt * 5); this.cx += this.cv.x * dt; this.cy += this.cv.y * dt; void seat;
    c.fill = this.soak / this.k.hold; const shiver = c.fill * 0.05 * (calm === 1 ? 1 : 0); c.mesh.position.set(this.cx + Math.sin(this.time * 50) * shiver, this.cy, Z + 1.7); c.mesh.rotation.set(0, clamp(this.cv.x * 0.22, -0.5, 0.5), clamp(-this.cv.x * 0.12, -0.3, 0.3) + Math.sin(this.time * 31) * c.wob * 0.5);
    c.wob *= Math.exp(-dt * 4); c.scale = 1.12 + c.fill * 0.22;
  }

  // ---------- Three: whoever is driving ----------
  private unlid(): void {
    if (this.phase !== 'run') return;
    this.shed(this.lid, Math.random() < 0.5 ? -1 : 1); const p = this.out(...this.art.seat); this.cx = p.x; this.cy = p.y; this.gx = p.x; this.gy = p.y; this.cv.set(0, 1.5); this.tick = 0.5;
    this.core = this.s.targets.spawn('core', p.x, p.y, Z + 1.7, { geo: this.pilotGeo, scale: 1.12 }); this.s.fx.star(p, this.s.eye(), 1.4, PAL.mustard, 0.18); this.s.api.sfx.play('pop', { volume: 1, pitch: 0.8 }); this.s.api.sfx.play('yelp', { pitch: 1.2, volume: 0.9 });
  }
  hold(dt: number, on: Target | null): void {
    if (this.phase !== 'run' || !this.core) return;
    const yes = on === this.core && this.stagger <= 0, r = this.s.api.track(dt, yes);
    if (yes) { this.soak = Math.min(this.k.hold, this.soak + dt); this.core.wob = Math.min(0.3, this.core.wob + dt * 1.6); if (Math.random() < dt * 2.2) this.s.api.sfx.play('yelp', { pitch: 1.2 + this.soak * 0.08, volume: 0.45 }); }
    if (r && yes) this.s.hud.float(this.core.mesh.position, r.text, r.crit ? 'crit' : '');
    this.s.hud.hold(this.soak / this.k.hold);
  }

  // ---------- Being shot ----------
  hit(h: Hit): void {
    if (!this.open) return;
    const s = this.s, p = h.point, sfx = s.api.sfx, pan = clamp(p.x / 6, -0.6, 0.6), calm = s.calm(), j = this.junk.find((q) => q.t === h.target);
    if (j) {
      this.junk = this.junk.filter((q) => q !== j); s.targets.release(j.t); const r = s.api.hit({ kind: 'speed', quality: clamp(1 - j.at / j.dur + 0.15, 0, 1) }), c = j.t.mesh.position.clone();
      s.hud.hitmark(true); s.hud.float(p, r.text, r.crit ? 'crit' : ''); s.fx.star(p, s.eye(), 0.5, PAL.mustard); sfx.play('pop', { pitch: 0.9 + this.done * 0.04, volume: 0.7, pan }); sfx.play('plink', { pitch: 0.8 * 2 ** (((this.done * 2) % 13) / 12), volume: 0.7, pan });
      s.fx.burst(c.x, c.y, c.z, { n: calm ? 5 : 14, speed: 3.2, colors: this.art.chips, size: 0.9, life: 0.8, up: 1.3 });
      if (this.stage) return;
      // Straight back where it came from.
      const to = this.out(rand(-0.7, 0.7), rand(1.2, 2.3), 1); this.done++; s.fx.beam(c, to, PAL.mustard, 0.05); this.reel(0.3, to); if (this.done === Math.ceil(this.k.junk / 2)) this.knock();
      return;
    }
    if (this.weak && h.target === this.weak.t) {
      const off = Math.min(1, Math.hypot(h.ox, h.oy)), r = s.api.hit({ kind: 'precision', quality: 1 - off }), bull = off < 0.36; s.targets.release(this.weak.t); this.weak = null; this.done++;
      s.hud.hitmark(true); s.hud.float(p, bull ? `${r.text}!` : r.text, bull || r.crit ? 'crit' : ''); s.fx.star(p, s.eye(), bull ? 1 : 0.7, PAL.mustard, 0.12); sfx.play(bull ? 'bull' : 'plink', { pitch: bull ? 1 : 0.7, pan }); sfx.play('glass', { volume: 0.45, pan }); s.jolt(0.04); this.reel(0.6, p);
      if (this.done === Math.ceil(this.k.weak / 2) || this.done >= this.k.weak) this.knock();
    }
  }
  private knock(): void { const m = this.parts.shift(); if (m) { this.shed(m, Math.sign(m.position.x) || (Math.random() < 0.5 ? -1 : 1)); this.reel(0.5); } }
  miss(): void {
    const s = this.s, p = s.aimAt(Z + 0.9), g = this.g.position;
    // On the bodywork: it rings, and nothing else happens. Only wild shots break a streak.
    if (this.phase === 'run' && Math.abs(p.x - g.x) < 1.35 * this.size && p.y > g.y && p.y < g.y + 3.1 * this.size) { s.fx.burst(p.x, p.y, p.z, { n: 5, speed: 2.2, colors: [PAL.mustard, PAL.white], size: 0.5, life: 0.35, dz: 1.2 }); s.fx.star(p, s.eye(), 0.28, 0xffffff); s.api.sfx.play('plink', { pitch: 0.42 + Math.random() * 0.08, volume: 0.4 }); return; }
    s.api.miss(); s.whiff();
  }

  // ---------- How it ends ----------
  private over(): void { this.phase = 'over'; this.t = 0; this.later.clear(); this.sweep(); if (this.weak) { this.s.targets.release(this.weak.t); this.weak = null; } this.s.hud.hold(0); }
  private win(): void {
    this.won = true; this.over(); const s = this.s, calm = s.calm(), sfx = s.api.sfx, c = this.core!, p = c.mesh.position.clone(); s.targets.release(c); this.core = null;
    // The driver bails out.
    const m = new THREE.Mesh(this.pilotGeo, s.toy); m.position.copy(p); s.enter(m, true); this.loose.push({ m, v: new THREE.Vector3((Math.sign(p.x) || 1) * 3, 10, -4), w: new THREE.Vector3(5, 3, 9), life: 3 }); sfx.play('yelp', { pitch: 1.5, volume: 1.2 }); sfx.play('squeal', { volume: 0.7, pitch: 1.2 });
    s.hud.banner(`${this.def.name.replace(/^The /, '')} is down!`, this.def.beaten, calm); sfx.play('golden', { volume: 0.8 }); s.jolt(0.12); s.quake(1);
    const pops = calm ? 3 : 8; for (let i = 0; i < pops; i++) this.later.add(0.15 + i * (1.5 / pops), () => {
      const q = this.out(rand(-1.2, 1.2), rand(0.4, 2.9), rand(0.5, 1.1)); s.fx.star(q, s.eye(), rand(0.8, 1.4), i % 2 ? PAL.mustard : 0xffffff, 0.13); s.fx.burst(q.x, q.y, q.z, { n: calm ? 6 : 20, speed: 5, colors: this.art.chips, size: 1.5, life: 1.1, up: 2 });
      s.quake(0.5); this.hurtT = 1; sfx.play('poof', { pitch: rand(0.5, 0.9), volume: 0.9, pan: clamp(q.x / 5, -0.6, 0.6) }); sfx.play('dart', { pitch: rand(0.4, 0.7), volume: 0.7 }); if (this.parts.length) this.shed(this.parts.shift()!, Math.random() < 0.5 ? -1 : 1);
    });
    this.later.add(1.75, () => {
      const q = this.out(0, 1.7, 0.4); this.g.visible = false; s.jolt(0.1); s.quake(1); s.fx.star(q, s.eye(), 3.2, PAL.mustard, 0.22); sfx.play('bossSmash', { volume: 1.2, pitch: 0.8 }); sfx.play('glass', { volume: 0.8 }); sfx.play('rankUp', { volume: 1 });
      s.fx.burst(q.x, q.y, q.z, { n: calm ? 16 : 80, speed: 9, colors: [...this.art.chips, PAL.mustard], size: 2.6, life: 1.7, up: 3.4, dz: 1.5 }); s.fx.burst(q.x, q.y, q.z, { n: calm ? 10 : 46, speed: 5.5, colors: [0xffcb30, 0xffe89a, PAL.white], size: 1.3, life: 2, up: 5.5, grav: 0.8 });
      for (let i = 0; i < 5; i++) this.later.add(i * 0.09, () => sfx.play('plink', { pitch: 1.1 + i * 0.2, volume: 0.6 }));
    });
  }
  private lose(why: string): void {
    this.over(); const s = this.s, sfx = s.api.sfx; if (this.core) { this.s.targets.release(this.core); this.core = null; }
    s.hud.banner(`${this.def.name.replace(/^The /, '')} wins`, `${why}. ${this.def.wins}`, s.calm()); sfx.play('drillEnd'); sfx.play('deflate', { pitch: 0.6, volume: 1 });
    // It has a good laugh about it.
    for (let i = 0; i < 6; i++) this.later.add(0.5 + i * 0.22, () => sfx.play(this.art.cry[0] === 'dart' ? 'squawk' : this.art.cry[0], { pitch: 0.42 - i * 0.015, volume: 0.8 }));
  }
  private finale(dt: number): void {
    const g = this.g, calm = this.s.calm(), t = this.t;
    if (this.won) { if (!calm) { g.position.x = this.x + Math.sin(this.time * 55) * 0.09 * Math.min(1, t); g.rotation.z = Math.sin(this.time * 13) * 0.05 * (1 + t); g.position.y = Math.max(0, g.position.y - dt); } } else if (t < 2) {
      // Hands on hips, up and down.
      const k = calm ? 0 : Math.abs(Math.sin(t * 7)); g.position.set(this.x * (1 - Math.min(1, t)), k * 0.35, Z + Math.min(1, t) * 0.9); g.rotation.set(0.06, 0, calm ? 0 : Math.sin(t * 7) * 0.09); this.lid.rotation.x = -k * 0.55; g.scale.setScalar(this.size * (1 + Math.min(1, t) * 0.08));
    } else { if (t - dt < 2) this.s.api.sfx.play('whoosh', { pitch: 0.5, volume: 1 }); g.position.y += dt * (4 + (t - 2) * 26); if (!calm) g.rotation.y += dt * 5; }
    if (t > (this.won ? 2.6 : 3) && !this.ended) { this.ended = true; const at = new THREE.Vector3(0, 2.6, Z); this.s.fought(this.won, at); }
  }
}
const JUNK: Shape = { type: 'ellipsoid', rx: 0.44, ry: 0.44 }, WEAK: Shape = { type: 'disc', r: 0.27 };
