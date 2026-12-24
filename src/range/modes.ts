import type * as THREE from 'three';
import type { LocalId } from '../content/locals';
import { TRACE_LEN, TRACE_STEP, deal, ghostAt } from '../core/round';
import type { DrillDef, DrillResult, GoldenReward, RangeApi, YardPlan } from '../core/types';
import { BOOTH_Z, SHELF_Y, WING, gridX } from './booth';
import type { Fx } from './fx';
import { COIN_R, PLATE_DROP } from './geo';
import type { FloatStyle, Hud } from './hud';
import { Local } from './local';
import type { Bits } from './props';
import { BALLOON, CAPS, DUCK, FULL, QUICK, SIX, Wander, balloonRate, balloonSpeed, capPoints, clamp, plateQuality, quickDelays, quickPoints, speedQuality, type Region } from './scoring';
import type { Hit, Target, Targets } from './targets';
import { LINE_Y, LINE_Z, POSTS, RAIL_Y, RAIL_Z, type Perch } from './world';

/** What a mode may ask of the range. */
export interface Stage {
  readonly api: RangeApi; readonly targets: Targets; readonly hud: Hud; readonly fx: Fx; readonly bits: Bits;
  /** Half-width where open-yard targets may stand, at 10 m. */
  spread(): number;
  region(): Region;
  /** World point under the crosshair on the plane z. */
  aimAt(z: number): THREE.Vector3;
  calm(): boolean;
  /** Sound, crumple, shards, hitmarker, floating text; removes the target. */
  kill(h: Hit, strong: boolean, text: string, style?: FloatStyle): void;
  /** Balloon burst. */
  burst(t: Target, text: string | GoldenReward): void;
  /** Room for the balloon at depth z: clear of the UI and above the cans. `edge` and `top` are just out of sight. */
  sky(z: number): { x0: number; x1: number; y0: number; y1: number; edge: number; top: number };
  perches(): readonly Perch[];
  /** On screen, clear of the UI, not touching another target and with nothing in front of it. */
  inView(x: number, y: number, z: number, r: number): boolean;
  eye(): THREE.Vector3;
  /** A coin has jumped: a streak from the old spot to the new one, so the eye can follow. */
  leap(from: THREE.Vector3, t: Target): void;
  /** A coin's chase is over. `caught` when the last shot was a hit. */
  chased(at: THREE.Vector3, tier: 1 | 2 | 3, chain: number, caught: boolean): void;
  tailwind(seconds: number): void;
  /** Ketchup and mustard over everything in sight. */
  sauce(at: THREE.Vector3): void;
  /** A target that has just been added to the yard for good: a puff of confetti. */
  welcome(t: Target): void;
  /** What the yard held last time anyone looked. Outlives drills, so a target opened during one still gets its entrance. */
  readonly known: { cans: number; plates: number; balloon: boolean; coin: boolean; local: LocalId | null };
  whiff(text?: string): void;
  /** Puts something of a mode's own into the scene, or takes it out again. */
  enter(o: THREE.Object3D, on: boolean): void;
  /** The ground shakes, 0..1. */
  quake(k: number): void;
  /** Everything stops for a blink. */
  jolt(sec: number): void;
  readonly toy: THREE.Material;
  /** Fight over: back to free play, then tell the core. */
  fought(won: boolean, at: THREE.Vector3): void;
  /** Drill over: back to free play, then tell the core. */
  finished(r: DrillResult): void;
}
export interface Mode {
  /** false while shots should do nothing. */
  readonly open: boolean;
  update(dt: number): void;
  hit(h: Hit, now: number): void;
  miss(now: number): void;
  /** Every shot fired, before anyone knows what it hit. */
  shot(): void;
  /** The clock stood still for `ms`: nothing that happened before it may count as late. */
  slip(ms: number): void;
  /** A single click on a balloon. */
  tap(): void;
  /** Every frame the trigger is held on tracking duty. `on` is the balloon under the crosshair. */
  hold(dt: number, on: Target | null): void;
  release(): void;
  end(): void;
}
/** Where chance comes from. Math.random, except while a round of the day is placing something. */
let roll: () => number = Math.random;
const pick = <T>(a: readonly T[]): T => a[Math.floor(roll() * a.length)]!;
const rand = (a: number, b: number): number => a + roll() * (b - a);

export class Later {
  private q: { t: number; f: () => void }[] = [];
  add(t: number, f: () => void): void { this.q.push({ t, f }); }
  step(dt: number): void { for (const e of this.q) e.t -= dt; const due = this.q.filter((e) => e.t <= 0); if (due.length) { this.q = this.q.filter((e) => e.t > 0); for (const e of due) e.f(); } }
  clear(): void { this.q = []; }
}

// ---------- Open-yard placement, shared by free play and Full Yard ----------
function placeCan(s: Stage): Target {
  const X = s.spread(), cans = s.targets.live.filter((t) => t.kind === 'can');
  const coins = s.targets.live.filter((t) => t.kind === 'coin').map((t) => t.mesh.position);
  const posts = POSTS.filter((p) => Math.abs(p.x) < X * 1.12 && !coins.some((c) => Math.abs((c.x * p.z) / c.z - p.x) < 0.55) && !cans.some((c) => c.mesh.position.z < RAIL_Z - 0.5 && Math.sign(c.mesh.position.x) === Math.sign(p.x)));
  if (posts.length && roll() < 0.3) { const p = pick(posts); return s.targets.spawn('can', p.x, p.y, p.z); }
  let bx = 0, bd = -1;
  for (let i = 0; i < 14; i++) {
    const x = rand(-X, X), d = Math.min(9, ...cans.filter((c) => c.mesh.position.z > RAIL_Z - 0.5).map((c) => Math.abs(c.mesh.position.x - x)), ...coins.filter((c) => 1.7 + ((c.y - 1.7) * RAIL_Z) / c.z < 2.1).map((c) => Math.abs((c.x * RAIL_Z) / c.z - x) * 1.7));
    if (d > bd) { bd = d; bx = x; }
    if (d > 1.1 && i > 2) break;
  }
  return s.targets.spawn('can', bx, RAIL_Y, RAIL_Z);
}
function placePlate(s: Stage, at?: number): Target {
  const X = Math.min(s.spread() * 1.02, 3.7), others = s.targets.live.filter((t) => t.kind === 'plate' || (t.kind === 'coin' && t.mesh.position.y > 1.7)).map((t) => (t.mesh.position.x * LINE_Z) / t.mesh.position.z);
  let x = at ?? 0;
  if (at === undefined) for (let i = 0; i < 12; i++) { x = rand(-X, X); if (others.every((o) => Math.abs(o - x) > 1.3)) break; }
  const calm = s.calm();
  const p = s.targets.spawn('plate', x, LINE_Y - PLATE_DROP, LINE_Z, {
    move: (t) => { const a = calm ? 0 : Math.sin(t.age * 1.7 + t.phase) * (0.07 + 0.25 * Math.exp(-t.age * 2)); t.mesh.position.set(x + Math.sin(a) * PLATE_DROP, LINE_Y - Math.cos(a) * PLATE_DROP, LINE_Z); t.mesh.rotation.z = a; },
  });
  p.hang = x;
  return p;
}
function placeBalloon(s: Stage, speed: number): Target {
  const X = s.spread() * 1.15, w = new Wander(rand(-X * 0.8, X * 0.8), 2.6, roll);
  return s.targets.spawn('balloon', w.x, w.y, -12.8, {
    scale: 1.15, pop: 0.25,
    move: (t, dt) => { w.step(dt, speed, { x: X, y0: 2.5, y1: 4.5 }); t.mesh.position.set(w.x, w.y, -12.8); t.mesh.rotation.z = -w.vx * 0.09; },
  });
}

// ---------- Free play: a fuller yard ----------
/** A spot in -X..X about `room` from its neighbours, trying the roomiest first. Gaps are split evenly, so space is never wasted and a full row fits. null when nothing fits. */
function gap(X: number, taken: readonly number[], rooms: readonly number[]): number | null {
  for (const m of rooms) {
    const at = [-X - m, ...taken.filter((t) => Math.abs(t) < X + m).sort((a, b) => a - b), X + m], free: number[] = [];
    for (let i = 1; i < at.length; i++) { const a = at[i - 1]!, L = at[i]! - a, k = Math.floor(L / m + 0.08) - 1; for (let j = 1; j <= k; j++) free.push(a + (L * j) / (k + 1)); }
    if (free.length) return clamp(pick(free) + rand(-0.05, 0.05) * m, -X, X);
  }
  return null;
}
/** A crowded row uses set places, one more than it needs, so there is always room for the next one. */
function place(X: number, taken: readonly number[], places: number, room: number): number | null {
  const free: number[] = [];
  for (let i = 0; i < places; i++) { const x = -X + (2 * X * i) / (places - 1); if (taken.every((t) => Math.abs(t - x) > room)) free.push(x); }
  return free.length ? clamp(pick(free) + rand(-0.04, 0.04), -X, X) : null;
}
/** The opening yard places cans as the drills do. A fuller one packs them, and keeps the posts clear of bullseyes hanging in front. */
function addCan(s: Stage, plan: YardPlan): Target | null {
  if (plan.cans <= 4 && plan.plates <= 2) return placeCan(s);
  const X = s.spread(), at = (k: Target['kind']): THREE.Vector3[] => s.targets.live.filter((t) => t.kind === k).map((t) => t.mesh.position), cans = at('can'), coins = at('coin'), plates = at('plate');
  const posts = POSTS.filter((p) => Math.abs(p.x) < X * 1.12 && !coins.some((c) => Math.abs((c.x * p.z) / c.z - p.x) < 0.55) && !plates.some((c) => Math.abs((c.x * p.z) / c.z - p.x) < 0.78) && !cans.some((c) => c.z < RAIL_Z - 0.5 && Math.sign(c.x) === Math.sign(p.x)));
  const post = (): Target => { const p = pick(posts); return s.targets.spawn('can', p.x, p.y, p.z); };
  if (posts.length && Math.random() < 0.4) return post();
  const taken = [...cans.filter((c) => c.z > RAIL_Z - 0.5).map((c) => c.x), ...coins.filter((c) => 1.7 + ((c.y - 1.7) * RAIL_Z) / c.z < 2.1).map((c) => (c.x * RAIL_Z) / c.z)];
  const x = (plan.cans > 5 ? place(X, taken, plan.cans, 0.7) : null) ?? gap(X, taken, [1.05, 0.85, 0.68]);
  return x !== null ? s.targets.spawn('can', x, RAIL_Y, RAIL_Z) : posts.length ? post() : null;
}
function addPlate(s: Stage, plan: YardPlan): Target | null {
  if (plan.plates <= 2) return placePlate(s);
  // No wider than this: beyond it hangs the washing.
  const X = Math.min(s.spread() * 1.02, 3.5), flat = (t: Target): number => t.kind === 'plate' ? t.hang : (t.mesh.position.x * LINE_Z) / t.mesh.position.z;
  const hung = s.targets.live.filter((t) => t.kind === 'plate' || (t.kind === 'coin' && t.mesh.position.y > 1.7)).map(flat), posts = s.targets.live.filter((t) => t.kind === 'can' && t.mesh.position.z < RAIL_Z - 0.5).map(flat);
  const x = (plan.plates > 4 ? place(X, hung, plan.plates + 1, 0.94) : null) ?? gap(X, [...hung, ...posts], [1.2, 1.02]) ?? gap(X, hung, [1.2, 1.02, 0.95]);
  return x === null ? null : placePlate(s, x);
}

// ---------- Free play: the balloon ----------
/** Seconds of water it takes, how long it stays, and how long Tailwind lasts (the core owns the boost; this is only the wind). */
const FILL = 1.6, STAY = 12, TAILWIND = 12, B_Z = -9.6;
/** One balloon at a time: drifts in, wanders above the cans, floats off. Fill it with water and it bursts. */
class Visitor {
  t: Target | null = null;
  private next: number; private every: number; private since = 0; private wetAgo = 9; private leaving = false;
  constructor(private s: Stage) { this.every = s.api.yard().balloonEvery; this.next = Math.min(10, this.every * 0.4); }
  update(dt: number, every: number): void {
    const known = this.s.known;
    if (every && !known.balloon) this.next = 0.3; else if (every < this.every) this.next = Math.min(this.next, every);
    known.balloon = every > 0; this.every = every;
    this.since += dt; this.next -= dt; this.wetAgo += dt;
    const b = this.t;
    if (!b) { if (every && this.next <= 0) this.arrive(); return; }
    // It leaks once the water stops. It never empties at once.
    if (this.wetAgo > 0.25) b.held = Math.max(0, b.held - dt * 0.2);
    b.fill = Math.min(1, b.held / FILL); b.scale = 1 + 0.42 * b.fill;
  }
  arrive(): void {
    const s = this.s, a = s.sky(B_Z), side = a.x0 > -a.x1 * 0.8 || Math.random() < 0.5 ? 1 : -1, cx = (a.x0 + a.x1) / 2, hw = (a.x1 - a.x0) / 2;
    const w = new Wander(0, (a.y0 + a.y1) / 2, Math.random); let x = side * (a.edge + 0.9), y = a.y0 + (a.y1 - a.y0) * Math.random(), vx = -side * (a.edge > 8 ? 4.25 : 3), vy = 0;
    this.since = 0; this.leaving = false; this.next = (this.every || 25) * rand(0.8, 1.2); this.wetAgo = 9; let inside = false;
    s.api.sfx.play('whoosh', { volume: 0.4, pan: side * 0.6 });
    this.t = s.targets.spawn('balloon', x, y, B_Z, { pop: 0.2, variant: Math.floor(Math.random() * 4),
      move: (t, dt) => {
        if (this.since > STAY && (this.wetAgo > 0.6 || this.since > STAY + 5)) this.leaving = true;
        if (this.leaving) { vy += dt * 2.6; vx *= Math.exp(-dt); x += vx * dt; y += vy * dt; if (y > a.top + 1.4) { this.gone(); return; } }
        else if (!inside) { x += vx * dt; y += Math.sin(t.age * 3) * 0.3 * dt; if (Math.abs(x - cx) < hw * 0.8) { inside = true; w.x = x - cx; w.y = y; w.vx = vx; } }
        else { w.step(dt, 1.25 * (1.25 + 1.5 * t.fill + t.wob), { x: hw, y0: a.y0, y1: a.y1 }); x = cx + w.x; y = w.y; vx = w.vx; vy = w.vy; }
        t.mesh.position.set(x, y, B_Z); t.mesh.rotation.z = -vx * 0.09 + Math.sin(t.age * 2.2) * 0.05;
      } });
    this.t.wob = 0.12;
  }
  private gone(): void { if (this.t) this.s.targets.release(this.t); this.t = null; this.rest(); }
  /** Never straight after the last one, even when they come thick and fast. */
  private rest(): void { this.next = Math.max(Math.min(8, this.every * 0.32), this.next); }
  /** One click: a squirt's worth. Clicks alone can never burst it. */
  tap(): void { if (this.t) { this.wetAgo = 0; this.t.held = Math.max(this.t.held, Math.min(FILL * 0.95, this.t.held + 0.1)); } }
  soak(dt: number): boolean {
    const b = this.t!; this.wetAgo = 0; b.held += dt; b.wob = Math.max(b.wob, 0.03); b.fill = Math.min(1, b.held / FILL);
    return b.held >= FILL;
  }
  popped(): void { this.t = null; this.rest(); }
}

// ---------- Free play: the coin chase ----------
const DEG = Math.PI / 180, HOP = 0.1;
/** One coin at a time. Hit it and it turns up somewhere else; its time runs across all its jumps, and every shot costs some. */
class Mint {
  t: Target | null = null; chain = 0; life = 0;
  private next = 1.5; private every = 0; private full = 1; private tier: 1 | 2 | 3 = 1; private hop = 0; private hopping = false; private from: THREE.Vector3 | null = null; private recent: string[] = [];
  constructor(private s: Stage) {}
  update(dt: number, plan: Readonly<YardPlan>): void {
    const s = this.s, best = plan.coinTier;
    if (this.hopping) {
      this.hop -= dt; if (this.hop > 0) return;
      // Nowhere to go for this long is not the player's fault: the chase ends as it would have on time.
      if (this.land()) this.hopping = false; else if (this.hop < -0.4) this.end(true);
      return;
    }
    if (this.t) { this.life -= dt; if (this.life <= 0) this.end(false); else this.show(); return; }
    if (!best) { this.next = 0.3; s.known.coin = false; return; }
    if (!s.known.coin) { s.known.coin = true; this.next = 0.3; } else if (plan.coinEvery < this.every) this.next = Math.min(this.next, plan.coinEvery);
    this.every = plan.coinEvery; this.next -= dt;
    if (this.next > 0) return;
    const r = Math.random();
    if (!this.start(best === 1 ? 1 : best === 2 ? (r < 0.6 ? 1 : 2) : r < 0.5 ? 1 : r < 0.85 ? 2 : 3)) this.next = 0.5;
  }
  start(tier: 1 | 2 | 3): Target | null {
    this.drop();
    this.tier = tier; this.chain = 0; this.from = null; this.full = this.life = this.s.api.yard().coinSeconds;
    if (this.land()) this.s.api.sfx.play('plink', { volume: 0.2, pitch: 1.9 + tier * 0.2 });
    return this.t;
  }
  shot(): void { if (this.t) this.life -= this.s.api.yard().coinShot; }
  hit(h: Hit, text: string): void {
    this.chain++; h.target.chain = this.chain; this.from = h.target.mesh.position.clone();
    this.s.kill(h, true, text, 'crit'); this.t = null; this.s.hud.chase(null);
    if (this.life <= 0) this.end(true); else { this.hop = HOP; this.hopping = true; }
  }
  /** Gone without a word: a drill is starting. */
  drop(): void { if (this.t) this.s.targets.release(this.t); this.t = null; this.hopping = false; this.s.hud.chase(null); }
  /** The scenery changed under it. */
  moved(): void { if (!this.t) return; this.s.targets.release(this.t); this.t = null; this.from = null; this.hop = 0; this.hopping = true; }
  private show(): void { this.s.hud.chase({ p: this.t!.mesh.position, r: COIN_R[this.tier] * this.t!.scale, left: this.life / this.full, chain: this.chain }); }
  private end(caught: boolean): void {
    const at = this.t?.mesh.position.clone() ?? this.from;
    this.drop(); this.next = this.every * rand(0.8, 1.2);
    if (at) this.s.chased(at, this.tier, this.chain, caught);
  }
  /** Somewhere to stand: a new aim, but never more than a fair flick away. Mid-air when the furniture is taken. */
  private land(): boolean {
    const s = this.s, eye = s.eye(), from = this.from?.clone().sub(eye).normalize(), all = [...s.perches()];
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; }
    const v = eye.clone(), turn = (x: number, y: number, z: number): number => from ? Math.acos(clamp(v.set(x, y, z).sub(eye).normalize().dot(from), -1, 1)) / DEG : 15;
    const put = (x: number, y: number, z: number, near: number, far: number, stand: boolean): boolean => {
      // Scaled with depth, so a tier is the same size on screen wherever it turns up.
      const k = Math.hypot(x, z) / 10, r = COIN_R[this.tier] * k, cy = stand ? y + r + 0.01 : y, a = turn(x, cy, z);
      if (a < near || a > far || !s.inView(x, cy, z, r)) return false;
      this.t = s.targets.spawn('coin', x, cy, z, { variant: this.tier, scale: k, pop: 0.08, faceCam: eye });
      if (this.from) s.leap(this.from, this.t);
      this.show(); return true;
    };
    for (const [keep, near, far] of [[4, 8, 30], [1, 6, 34]] as const) for (const p of all) {
      const key = `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
      if (!this.recent.slice(-keep).includes(key) && put(p[0], p[1], p[2], near, far, true)) { this.recent.push(key); if (this.recent.length > 4) this.recent.shift(); return true; }
    }
    for (let i = 0; i < 12; i++) if (put(rand(-5.5, 5.5), rand(1.5, 4.6), -9.8, 7, 34, false)) return true;
    return false;
  }
}

// ---------- Free play ----------
export class FreePlay implements Mode {
  readonly open = true; readonly visitor: Visitor; readonly mint: Mint; readonly local: Local;
  shot(): void { this.mint.shot(); }
  slip(ms: number): void { this.lastKill += ms; }
  private later = new Later(); private lastKill = 0; private due = { can: 0, plate: 0 }; private first = true;
  constructor(private s: Stage) { this.visitor = new Visitor(s); this.mint = new Mint(s); this.local = new Local(s); }
  update(dt: number): void {
    const s = this.s, plan = s.api.yard();
    this.later.step(dt); this.fill('can', plan.cans, s.known.cans); this.fill('plate', plan.plates, s.known.plates);
    s.known.cans = plan.cans; s.known.plates = plan.plates; this.first = false;
    this.visitor.update(dt, plan.balloonEvery); this.mint.update(dt, plan); this.local.update(dt, plan.local, plan.localEvery);
  }
  /** Keeps `want` of them up. Extras are left to be shot; new ones make an entrance. */
  private fill(kind: 'can' | 'plate', want: number, had: number): void {
    const s = this.s, live = (): number => s.targets.live.reduce((n, t) => n + (t.kind === kind ? 1 : 0), 0), lack = want - live() - this.due[kind];
    for (let i = 0; i < lack; i++) {
      const fresh = i >= lack - (want - had), delay = fresh ? 0.15 + i * 0.25 : this.first ? i * 0.09 + (kind === 'plate' ? 0.2 : 0) : kind === 'can' ? rand(0.25, 0.6) : rand(0.5, 1);
      this.due[kind]++;
      this.later.add(delay, () => {
        this.due[kind]--; const plan = s.api.yard();
        if (live() >= (kind === 'can' ? plan.cans : plan.plates)) return;
        const t = kind === 'can' ? addCan(s, plan) : addPlate(s, plan);
        if (t && fresh) s.welcome(t);
      });
    }
  }
  hit(h: Hit, now: number): void {
    const s = this.s, t = h.target, sec = Math.max(0, now - Math.max(t.born, this.lastKill)) / 1000;
    this.lastKill = now;
    if (t.kind === 'local') this.local.hit(h, s.api.hit({ kind: 'speed', quality: speedQuality(sec), reactionMs: sec * 1000, target: 'can' }));
    else if (t.kind === 'coin') {
      const r = s.api.hit({ kind: 'precision', quality: plateQuality(Math.hypot(h.ox, h.oy)), reactionMs: Math.max(0, now - t.born), target: 'coin', coin: t.tier });
      this.mint.hit(h, r.text);
    } else if (t.kind === 'plate') {
      const q = plateQuality(Math.hypot(h.ox, h.oy)), r = s.api.hit({ kind: 'precision', quality: q, reactionMs: sec * 1000, target: 'plate' });
      s.kill(h, q >= 0.85, r.text, r.crit ? 'crit' : '');
    } else {
      const r = s.api.hit({ kind: t.skill, quality: speedQuality(sec), reactionMs: sec * 1000, target: 'can' });
      s.kill(h, r.crit, r.text, r.crit ? 'crit' : '');
    }
  }
  /** Before the first can there is nothing to miss: shots only knock on the fence. */
  miss(): void { if (this.s.api.yard().cans) this.s.api.miss(); this.s.whiff(); }
  tap(): void { this.visitor.tap(); }
  hold(dt: number, on: Target | null): void {
    const s = this.s, b = this.visitor.t;
    if (!b) { s.hud.hold(0); return; }
    const r = s.api.track(dt, on !== null);
    if (r) s.hud.float(b.mesh.position, r.text, r.crit ? 'crit' : 'sub', 0.6, rand(-14, 14));
    if (on && this.visitor.soak(dt)) {
      this.visitor.popped(); s.burst(b, s.api.balloon()); s.tailwind(TAILWIND); s.hud.hold(0); this.lastKill = performance.now();
      return;
    }
    s.hud.hold(b.fill);
  }
  release(): void { this.s.hud.hold(0); }
  end(): void { this.later.clear(); this.mint.drop(); this.local.drop(); this.s.hud.hold(0); this.s.targets.clear((t) => t.kind === 'golden'); }
}

// ---------- Drills ----------
type Phase = 'count' | 'run' | 'over';
export class Drill implements Mode {
  phase: Phase = 'count';
  shot(): void { /* drills count their own */ }
  slip(ms: number): void { this.lastKill += ms; }
  /** Set by the range while the mouse still has to be captured. */
  waiting = false;
  private clock = 3.0; private said = 4; private t = 0; private score = 0; private hits = 0; private shots = 0; private streak = 0; private best = 0;
  private react: number[] = []; private onTime = 0; private run = 0; private lastRow = -1; private lastKill = 0;
  private later = new Later(); private r: Region; private delays: number[] = []; private wait = -1; private up: Target | null = null; private acc = 0; private grid: { x: number; y: number }[] = [];
  private done = false; private wall = 0;
  private trace: number[] = []; private dealt: Record<string, number> = {}; private size: number; private from: { x: number; y: number } | null = null;

  constructor(private s: Stage, readonly def: DrillDef) {
    const tw = def.round?.twist.id; this.size = tw === 'small' ? 0.72 : tw === 'big' ? 1.3 : 1;
    this.r = s.region();
    for (const y of SHELF_Y) for (const x of gridX(this.r)) this.grid.push({ x, y });
  }
  /** In a round, the nth thing of its kind is the same for everyone, whatever order the others fall in. Otherwise it is plain luck. */
  private luck<T>(kind: 'can' | 'plate' | 'cap' | 'balloon' | 'duck' | 'wait' | 'spot', f: () => T): T {
    const r = this.def.round; if (!r) return f();
    const n = (this.dealt[kind] = (this.dealt[kind] ?? 0) + 1); roll = deal(r.seed ^ (kind.charCodeAt(0) * 65537 + kind.length * 257 + kind.charCodeAt(2)), n); try { return f(); } finally { roll = Math.random; }
  }
  /** What a hit is worth after the twist. */
  private twist(pts: number): number {
    const tw = this.def.round?.twist.id;
    return Math.round(pts * (tw === 'finale' && this.def.seconds - this.t <= 15 ? 2 : tw === 'streak' ? 1 + Math.min(1, (this.streak - 1) * 0.05) : tw === 'gold' && this.hits % 8 === 0 ? 4 : 1));
  }
  /** Notes the score as it goes, for the next person to race against. */
  private note(): void { while (this.trace.length < TRACE_LEN && this.t >= (this.trace.length + 1) * TRACE_STEP) this.trace.push(this.score); }
  get open(): boolean { return this.phase === 'run' && !this.waiting; }
  get booth(): boolean { return this.def.id !== 'balloon' && this.def.id !== 'fullyard'; }

  update(dt: number): void {
    const s = this.s, calm = s.calm();
    // Against a real person the real clock counts, or a slow computer would buy extra seconds.
    if (this.def.round?.live) { const now = performance.now(); if (this.wall && !this.waiting) dt = Math.max(dt, (now - this.wall) / 1000); this.wall = now; }
    if (this.phase === 'count') {
      this.plate();
      if (this.waiting) { if (this.said !== 9) { this.said = 9; this.clock = 3; s.hud.banner('Ready?', 'Click to start', calm); } return; }
      const n = Math.ceil(this.clock);
      if (n !== this.said && n > 0) { this.said = n; s.hud.banner(String(n), this.hint(), calm); s.api.sfx.play('countdown', { pitch: 1 + (3 - n) * 0.12 }); }
      this.clock -= dt;
      if (this.clock <= 0) { this.phase = 'run'; s.hud.banner(null); s.api.sfx.play('go'); this.begin(); }
      return;
    }
    if (this.phase === 'over') {
      this.clock -= dt;
      if (this.clock <= 0 && !this.done) {
        this.done = true;
        const m = [...this.react].sort((a, b) => a - b), k = m.length >> 1, mid = m.length ? (m.length % 2 ? m[k]! : (m[k - 1]! + m[k]!) / 2) : null, id = this.def.id;
        s.finished({ id, score: this.score, accuracy: this.accuracy() ?? 0, hits: this.hits, shots: this.shots, reactionMs: id === 'quickdraw' || id === 'caps' ? mid : null, bestStreak: id === 'balloon' ? Math.round(this.best) : this.best, ...(this.def.round ? { trace: this.trace } : {}) });
      }
      return;
    }
    if (this.waiting) return;
    const was = this.t; this.t += dt; this.later.step(dt);
    if (this.def.round?.twist.id === 'finale' && was < this.def.seconds - 15 && this.t >= this.def.seconds - 15) { s.hud.notice('Double points!', 2.5); s.api.sfx.play('golden', { volume: 0.5, pitch: 1.3 }); }
    if (this.def.id === 'quickdraw') this.quick(dt);
    if (this.t >= this.def.seconds) {
      this.t = this.def.seconds; this.note(); if (this.trace.length) this.trace[this.trace.length - 1] = this.score;
      this.phase = 'over'; this.clock = 1.0; this.later.clear(); s.hud.hold(0); s.targets.clear((t) => t.kind === 'golden');
      s.hud.banner('Time!', '', calm); s.api.sfx.play('drillEnd');
    } else this.note();
    this.plate();
  }
  private hint(): string {
    return { sixpack: 'Clear the cans', caps: 'One shot per cap', balloon: 'Hold fire on the balloon', quickdraw: 'Wait for the target, then shoot', ducks: 'Change rows for a bonus', fullyard: 'Everything counts. Hold fire on balloons' }[this.def.id];
  }
  private accuracy(): number | null {
    if (this.def.id === 'balloon') return this.t > 0 ? Math.min(1, this.onTime / this.t) : null;
    return this.shots ? this.hits / this.shots : null;
  }
  private plate(): void {
    const b = this.def.id === 'balloon';
    this.s.hud.drill({ def: this.def, left: this.def.seconds - this.t, score: this.score, acc: this.accuracy(), streak: b ? `${this.run.toFixed(1)}` : String(this.streak), streakLabel: b ? 'held (s)' : 'streak' });
    const g = this.def.round?.ghost, l = this.def.round?.live;
    if (l) { const them = l.them(); if (this.phase === 'run') l.tell(this.score); this.s.hud.race({ name: l.name, them, you: this.score, end: Math.max(them, this.score, 1) }); return; }
    this.s.hud.race(g ? { name: g.name, them: ghostAt(g.trace, this.t), you: this.score, end: Math.max(g.trace.at(-1)!, this.score, 1) } : null);
  }
  private add(n: number): void { this.score = Math.max(0, this.score + n); }

  private begin(): void {
    const s = this.s, r = this.r, k = this.size;
    switch (this.def.id) {
      case 'sixpack': for (let i = 0; i < SIX.up; i++) this.six(); break;
      case 'caps': this.cap(); break;
      case 'balloon': {
        const w = new Wander(0, (r.y0 + r.y1) / 2, this.def.round ? deal(this.def.round.seed, 0) : Math.random, BALLOON.ease, BALLOON.turn), fly = (dt: number, t: number): void => w.step(dt, balloonSpeed(clamp(t / this.def.seconds, 0, 1)), r);
        // A round flies in even steps, so it takes the same path at any frame rate.
        let flown = 0; const STEP = 1 / 120, steps = (): void => { while (flown + STEP <= this.t) { flown += STEP; fly(STEP, flown); } };
        s.targets.spawn('balloon', w.x, w.y, BOOTH_Z, { scale: (BALLOON.r / 0.5) * k, pop: 0.2, move: (t, dt) => { if (this.def.round) steps(); else fly(dt, this.t); t.mesh.position.set(w.x, w.y, BOOTH_Z); t.mesh.rotation.z = -w.vx * 0.07; } });
        break;
      }
      case 'quickdraw': this.wait = this.nextDelay(); break;
      case 'ducks': this.luck('duck', () => this.ducks()); break;
      case 'fullyard':
        for (let i = 0; i < 3; i++) this.luck('can', () => placeCan(s));
        this.luck('plate', () => placePlate(s)); this.nailCap(); this.luck('balloon', () => placeBalloon(s, 1.6)); this.flock();
    }
  }
  // Six Pack: any free slot that is a real flick away from where you are pointing.
  private six(not = -1): void { this.luck('can', () => this.nextCan(not)); }
  private nextCan(not: number): void {
    const s = this.s, a = this.def.round ? (this.grid[not] ? { x: this.grid[not].x, y: this.grid[not].y + 0.33 } : { x: 0, y: 2.4 }) : s.aimAt(BOOTH_Z), used = new Set(s.targets.live.map((t) => t.slot)); used.add(not);
    const free = this.grid.map((_, i) => i).filter((i) => !used.has(i)), far = free.filter((i) => Math.hypot(this.grid[i]!.x - a.x, this.grid[i]!.y + 0.33 - a.y) > 0.9), i = pick(far.length ? far : free), g = this.grid[i]!;
    s.targets.spawn('can', g.x, g.y, BOOTH_Z, { pop: 0.06, scale: this.size, variant: Math.floor(Math.random() * 4) }).slot = i;
  }
  /** Fair spot: always between `near` and `far` metres from the crosshair, so no run gets easier flicks. */
  private spot(near: number, far: number, m: number): { x: number; y: number } {
    return this.luck('spot', () => { const p = this.find(near, far, m); if (this.def.round) this.from = p; return p; });
  }
  /** From the crosshair, or in a round from wherever the last one was: that is the same for everyone. */
  private find(near: number, far: number, m: number): { x: number; y: number } {
    const a = this.def.round ? this.from ?? { x: 0, y: 2.4 } : this.s.aimAt(BOOTH_Z), r = this.r, ax = clamp(a.x, -r.x, r.x), ay = clamp(a.y, r.y0, r.y1), top = Math.max(near + 0.3, Math.min(far, r.x * 1.5));
    for (let i = 0; i < 40; i++) {
      const d = rand(near, top), h = roll() * Math.PI * 2, x = ax + Math.cos(h) * d, y = ay + Math.sin(h) * d;
      if (Math.abs(x) <= r.x - m && y >= r.y0 + m && y <= r.y1 - m) return { x, y };
    }
    return { x: -Math.sign(ax || 1) * r.x * 0.5, y: (r.y0 + r.y1) / 2 };
  }
  private cap(): void { const p = this.spot(CAPS.near, CAPS.far, 0.1); this.s.targets.spawn('cap', p.x, p.y, BOOTH_Z, { pop: 0.05, scale: this.size }); }
  private nextDelay(): number { if (!this.delays.length) this.delays = this.luck('wait', () => quickDelays(roll)); return this.delays.pop()!; }
  private quick(dt: number): void {
    const s = this.s;
    if (this.up) { if (this.up.age > QUICK.show) { s.targets.release(this.up); this.up = null; this.streak = 0; s.hud.float(s.aimAt(BOOTH_Z), 'Too slow', 'bad'); this.wait = QUICK.gap + this.nextDelay(); } return; }
    this.wait -= dt;
    if (this.wait <= 0) { const p = this.spot(0.9, 2.9, 0.4); this.up = s.targets.spawn('plate', p.x, p.y, BOOTH_Z, { variant: 1, scale: QUICK.scale * 0.8 * this.size, pop: 0 }); }
  }
  private ducks(): void {
    const s = this.s, inner = this.r.x, edge = inner + WING / 2;
    DUCK.rows.forEach((d, row) => {
      const n = Math.ceil((edge * 2) / d.gap) + 1, L = n * d.gap;
      for (let i = 0; i < n; i++) {
        let x = -L / 2 + i * d.gap + rand(-0.3, 0.3);
        const t = s.targets.spawn('duck', x, d.y, BOOTH_Z - row * 0.04, { variant: row, scale: d.s * this.size, pop: 0, yaw: d.v < 0 ? Math.PI : 0,
          move: (t, dt) => {
            x += d.v * dt;
            if (x > L / 2) { x -= L; t.down = 0; t.mesh.rotation.x = 0; } else if (x < -L / 2) { x += L; t.down = 0; t.mesh.rotation.x = 0; }
            const inside = Math.abs(x) < edge;
            if (t.down >= 1) { t.down += dt; t.mesh.rotation.x = Math.max(-1.5, -(t.down - 1) * 11); } else t.down = inside ? 0 : 0.5;
            t.mesh.visible = inside && t.down < 1.16;
            t.mesh.position.set(x, d.y + Math.sin(x * 2.4) * 0.03, BOOTH_Z - row * 0.04);
          } });
        t.flips = true; t.slot = row; t.mesh.visible = false; t.down = 0.5;
      }
    });
  }
  private nailCap(): void { const X = this.s.spread(); this.luck('cap', () => this.s.targets.spawn('cap', rand(-X, X), rand(0.45, 0.9), RAIL_Z + 0.34, { scale: 1.25 })); }
  private flock(): void {
    const s = this.s, v = this.luck('duck', () => roll()) < 0.5 ? 2.5 : -2.5, X = s.spread() * 1.35 + 0.8;
    for (let i = 0; i < 2; i++) {
      let x = -Math.sign(v) * (X + i * 2.1);
      const t = s.targets.spawn('duck', x, 4.35, -12, { yaw: v < 0 ? Math.PI : 0, pop: 0, scale: 1.1,
        move: (t, dt) => { x += v * dt; t.mesh.position.set(x, 4.35 + Math.sin(t.age * 5 + i) * 0.12, -12); t.mesh.rotation.z = Math.sin(t.age * 5 + i) * 0.1; if (x * Math.sign(v) > X + 0.5) { s.targets.release(t); this.later.add(this.luck('wait', () => rand(0.3, 1)), () => { if (!s.targets.live.some((k) => k.kind === 'duck')) this.flock(); }); } } });
      t.slot = 0;
    }
  }

  hit(h: Hit, now: number): void {
    const s = this.s, t = h.target, id = this.def.id, born = (now - t.born) / 1000, sec = Math.max(0, now - Math.max(t.born, this.lastKill)) / 1000;
    this.shots++; this.hits++; this.streak++; this.best = Math.max(this.best, this.streak); this.lastKill = now;
    let pts = 0, q = 1, strong = false, kind = t.skill, note = '';
    if (id === 'sixpack') { pts = SIX.hit; q = speedQuality(sec); }
    else if (id === 'caps') { pts = capPoints(born); q = 0.4 + (0.6 * (pts - CAPS.hit)) / CAPS.fast; strong = born < 0.6; this.react.push(born * 1000); }
    else if (id === 'quickdraw') { pts = quickPoints(born); q = clamp(pts / QUICK.max, 0, 1); kind = 'speed'; strong = born < 0.4; note = `${Math.round(born * 1000)} ms`; this.react.push(born * 1000); }
    else if (id === 'ducks') { pts = DUCK.rows[t.slot]!.pts; const sw = this.lastRow >= 0 && this.lastRow !== t.slot; if (sw) pts += DUCK.swap; this.lastRow = t.slot; q = sw ? 1 : 0.7; strong = sw && t.slot === 2; }
    else if (t.kind === 'can') { pts = FULL.can; q = speedQuality(sec); }
    else if (t.kind === 'plate') { q = plateQuality(Math.hypot(h.ox, h.oy)); pts = Math.round(FULL.plate + FULL.bull * q); strong = q >= 0.85; }
    else if (t.kind === 'cap') { pts = FULL.cap; strong = true; }
    else pts = FULL.duck;
    const plain = pts; pts = this.twist(pts); if (pts >= plain * 1.9) strong = true;
    this.add(pts);
    s.api.hit(t.kind === 'duck' ? { kind, quality: q } : { kind, quality: q, reactionMs: born * 1000 });
    const slot = t.slot;
    s.kill(h, strong, note ? `+${pts}  ${note}` : `+${pts}`, strong ? 'crit' : '');
    if (id === 'sixpack') this.six(slot);
    else if (id === 'caps') this.cap();
    else if (id === 'quickdraw') { this.up = null; this.wait = QUICK.gap + this.nextDelay(); }
    else if (id === 'fullyard') {
      if (t.kind === 'can') this.later.add(0.12, () => this.luck('can', () => placeCan(s))); else if (t.kind === 'plate') this.later.add(0.25, () => this.luck('plate', () => placePlate(s))); else if (t.kind === 'cap') this.later.add(0.3, () => this.nailCap());
      else if (!s.targets.live.some((k) => k.kind === 'duck')) this.later.add(this.luck('wait', () => rand(0.3, 1)), () => { if (!s.targets.live.some((k) => k.kind === 'duck')) this.flock(); });
    }
  }
  miss(): void {
    const id = this.def.id;
    if (id === 'balloon') return;
    this.shots++; this.streak = 0;
    let cost = { sixpack: SIX.miss, caps: CAPS.miss, quickdraw: QUICK.miss, ducks: DUCK.miss, fullyard: FULL.miss }[id], text = '';
    if (id === 'quickdraw' && !this.up) { cost = QUICK.early; text = `Early  −${cost}`; this.wait = QUICK.gap + this.nextDelay(); }
    if (this.def.round?.twist.id === 'steep') { cost *= 3; if (text) text = `Early  −${cost}`; }
    this.add(-cost); this.s.api.miss(); this.s.whiff(text || `−${cost}`);
  }
  hold(dt: number, on: Target | null): void {
    const s = this.s, b = s.targets.live.find((t) => t.kind === 'balloon');
    if (!b || this.phase !== 'run') { s.hud.hold(0); return; }
    s.api.track(dt, on !== null);
    if (this.def.id === 'balloon') {
      if (!on) { this.run = 0; return; }
      const u = clamp(this.t / this.def.seconds, 0, 1);
      b.wob = Math.max(b.wob, 0.02); this.onTime += dt; this.run += dt; this.best = Math.max(this.best, this.run);
      const rate = this.def.round?.twist.id === 'finale' && this.def.seconds - this.t <= 15 ? 2 * balloonRate(u) : balloonRate(u);
      this.acc += rate * dt; const n = Math.floor(this.acc); this.acc -= n; this.score += n; this.held += dt;
      if (this.held >= 1) { this.held -= 1; this.hits++; this.shots++; s.hud.float(b.mesh.position, `+${Math.round(rate)}`, 'sub', 0.6); }
      return;
    }
    b.held = on ? b.held + dt : Math.max(0, b.held - dt * 0.4); b.scale = 1.15 * (1 + 0.2 * Math.min(1, b.held / FULL.holdFor)); b.fill = Math.min(1, b.held / FULL.holdFor); if (on) b.wob = Math.max(b.wob, 0.03); s.hud.hold(Math.min(1, b.held / FULL.holdFor));
    if (b.held >= FULL.holdFor) {
      this.hits++; this.shots++; this.streak++; const pop = this.twist(FULL.pop); this.add(pop); this.best = Math.max(this.best, this.streak); this.lastKill = performance.now();
      s.api.hit({ kind: 'tracking', quality: 1 }); s.burst(b, `+${pop}`); s.hud.hold(0); this.later.add(0.6, () => this.luck('balloon', () => placeBalloon(s, rand(1.4, 2.2))));
    }
  }
  private held = 0;
  tap(): void { /* The squirt is feedback only: drill scoring is all about holding. */ }
  release(): void { this.run = 0; if (this.def.id === 'fullyard') this.s.hud.hold(0); }
  end(): void { this.later.clear(); this.s.hud.hold(0); this.s.hud.drill(null); this.s.hud.race(null); this.s.hud.banner(null); this.s.targets.clear((t) => t.kind === 'golden'); }
}
