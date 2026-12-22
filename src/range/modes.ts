import type * as THREE from 'three';
import type { DrillDef, DrillResult, RangeApi } from '../core/types';
import { BOOTH_Z, SHELF_Y, WING, gridX } from './booth';
import { PLATE_DROP } from './geo';
import type { FloatStyle, Hud } from './hud';
import { BALLOON, CAPS, DUCK, FULL, QUICK, SIX, Wander, balloonRate, balloonSpeed, capPoints, clamp, plateQuality, quickDelays, quickPoints, speedQuality, type Region } from './scoring';
import type { Hit, Target, Targets } from './targets';
import { LINE_Y, LINE_Z, POSTS, RAIL_Y, RAIL_Z } from './world';

/** What a mode may ask of the range. */
export interface Stage {
  readonly api: RangeApi; readonly targets: Targets; readonly hud: Hud;
  /** Half-width where open-yard targets may stand, at 10 m. */
  spread(): number;
  region(): Region;
  /** World point under the crosshair on the plane z. */
  aimAt(z: number): THREE.Vector3;
  calm(): boolean;
  /** Sound, crumple, shards, hitmarker, floating text; removes the target. */
  kill(h: Hit, strong: boolean, text: string, style?: FloatStyle): void;
  /** Balloon burst. */
  burst(t: Target, text: string): void;
  whiff(text?: string): void;
  /** Drill over: back to free play, then tell the core. */
  finished(r: DrillResult): void;
}
export interface Mode {
  /** false while shots should do nothing. */
  readonly open: boolean;
  update(dt: number): void;
  hit(h: Hit, now: number): void;
  miss(now: number): void;
  /** Every frame the trigger is held on tracking duty. `on` is the balloon under the crosshair. */
  hold(dt: number, on: Target | null): void;
  release(): void;
  end(): void;
}
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;
const rand = (a: number, b: number): number => a + Math.random() * (b - a);

class Later {
  private q: { t: number; f: () => void }[] = [];
  add(t: number, f: () => void): void { this.q.push({ t, f }); }
  step(dt: number): void { for (const e of this.q) e.t -= dt; const due = this.q.filter((e) => e.t <= 0); if (due.length) { this.q = this.q.filter((e) => e.t > 0); for (const e of due) e.f(); } }
  clear(): void { this.q = []; }
}

// ---------- Open-yard placement, shared by free play and Full Yard ----------
function placeCan(s: Stage): Target {
  const X = s.spread(), cans = s.targets.live.filter((t) => t.kind === 'can');
  const posts = POSTS.filter((p) => Math.abs(p.x) < X * 1.12 && !cans.some((c) => c.mesh.position.z < RAIL_Z - 0.5 && Math.sign(c.mesh.position.x) === Math.sign(p.x)));
  if (posts.length && Math.random() < 0.3) { const p = pick(posts); return s.targets.spawn('can', p.x, p.y, p.z); }
  let bx = 0, bd = -1;
  for (let i = 0; i < 14; i++) {
    const x = rand(-X, X), d = Math.min(9, ...cans.filter((c) => c.mesh.position.z > RAIL_Z - 0.5).map((c) => Math.abs(c.mesh.position.x - x)));
    if (d > bd) { bd = d; bx = x; }
    if (d > 1.1 && i > 2) break;
  }
  return s.targets.spawn('can', bx, RAIL_Y, RAIL_Z);
}
function placePlate(s: Stage): Target {
  const X = Math.min(s.spread() * 1.02, 3.7), others = s.targets.live.filter((t) => t.kind === 'plate').map((t) => t.mesh.position.x);
  let x = 0;
  for (let i = 0; i < 12; i++) { x = rand(-X, X); if (others.every((o) => Math.abs(o - x) > 1.3)) break; }
  const calm = s.calm();
  return s.targets.spawn('plate', x, LINE_Y - PLATE_DROP, LINE_Z, {
    move: (t) => { const a = calm ? 0 : Math.sin(t.age * 1.7 + t.phase) * (0.07 + 0.25 * Math.exp(-t.age * 2)); t.mesh.position.set(x + Math.sin(a) * PLATE_DROP, LINE_Y - Math.cos(a) * PLATE_DROP, LINE_Z); t.mesh.rotation.z = a; },
  });
}
function placeBalloon(s: Stage, speed: number): Target {
  const X = s.spread() * 1.15, w = new Wander(rand(-X * 0.8, X * 0.8), 2.6, Math.random);
  return s.targets.spawn('balloon', w.x, w.y, -12.8, {
    scale: 1.15, pop: 0.25,
    move: (t, dt) => { w.step(dt, speed, { x: X, y0: 2.5, y1: 4.5 }); t.mesh.position.set(w.x, w.y, -12.8); t.mesh.rotation.z = -w.vx * 0.09; },
  });
}

// ---------- Free play ----------
export class FreePlay implements Mode {
  readonly open = true;
  private later = new Later(); private lastKill = 0;
  constructor(private s: Stage) {
    for (let i = 0; i < 4; i++) this.later.add(i * 0.09, () => placeCan(s));
    this.later.add(0.2, () => placePlate(s)); this.later.add(0.35, () => placePlate(s));
    this.later.add(0.6, () => placeBalloon(s, 1.1));
  }
  update(dt: number): void { this.later.step(dt); }
  hit(h: Hit, now: number): void {
    const s = this.s, t = h.target, sec = Math.max(0, now - Math.max(t.born, this.lastKill)) / 1000;
    this.lastKill = now;
    if (t.kind === 'plate') {
      const q = plateQuality(Math.hypot(h.ox, h.oy)), r = s.api.hit({ kind: 'precision', quality: q, reactionMs: sec * 1000 });
      s.kill(h, q >= 0.85, r.text, r.crit ? 'crit' : ''); this.later.add(rand(0.5, 1), () => placePlate(s));
    } else {
      const r = s.api.hit({ kind: t.skill, quality: speedQuality(sec), reactionMs: sec * 1000 });
      s.kill(h, r.crit, r.text, r.crit ? 'crit' : ''); this.later.add(rand(0.25, 0.6), () => placeCan(s));
    }
  }
  miss(): void { this.s.api.miss(); this.s.whiff(); }
  hold(dt: number, on: Target | null): void {
    const s = this.s, b = s.targets.live.find((t) => t.kind === 'balloon');
    if (!b) { s.hud.hold(0); return; }
    const r = s.api.track(dt, on !== null);
    if (r) s.hud.float(b.mesh.position, r.text, r.crit ? 'crit' : 'sub', 0.6, rand(-14, 14));
    b.held = on ? b.held + dt : Math.max(0, b.held - dt * 0.4);
    b.scale = 1.15 * (1 + 0.2 * Math.min(1, b.held / 1.6)); s.hud.hold(Math.min(1, b.held / 1.6));
    if (b.held >= 1.6) {
      const w = s.api.hit({ kind: 'tracking', quality: 1 });
      s.burst(b, w.text); s.hud.hold(0); this.lastKill = performance.now(); this.later.add(rand(0.9, 1.6), () => placeBalloon(s, rand(0.9, 1.7)));
    }
  }
  release(): void { this.s.hud.hold(0); }
  end(): void { this.later.clear(); this.s.hud.hold(0); this.s.targets.clear((t) => t.kind === 'golden'); }
}

// ---------- Drills ----------
type Phase = 'count' | 'run' | 'over';
export class Drill implements Mode {
  phase: Phase = 'count';
  /** Set by the range while the mouse still has to be captured. */
  waiting = false;
  private clock = 3.0; private said = 4; private t = 0; private score = 0; private hits = 0; private shots = 0; private streak = 0; private best = 0;
  private react: number[] = []; private onTime = 0; private run = 0; private lastRow = -1; private lastKill = 0;
  private later = new Later(); private r: Region; private delays: number[] = []; private wait = -1; private up: Target | null = null; private acc = 0; private grid: { x: number; y: number }[] = [];
  private done = false;

  constructor(private s: Stage, readonly def: DrillDef) {
    this.r = s.region();
    for (const y of SHELF_Y) for (const x of gridX(this.r)) this.grid.push({ x, y });
  }
  get open(): boolean { return this.phase === 'run' && !this.waiting; }
  get booth(): boolean { return this.def.id !== 'balloon' && this.def.id !== 'fullyard'; }

  update(dt: number): void {
    const s = this.s, calm = s.calm();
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
        s.finished({ id, score: this.score, accuracy: this.accuracy() ?? 0, hits: this.hits, shots: this.shots, reactionMs: id === 'quickdraw' || id === 'caps' ? mid : null, bestStreak: id === 'balloon' ? Math.round(this.best) : this.best });
      }
      return;
    }
    if (this.waiting) return;
    this.t += dt; this.later.step(dt);
    if (this.def.id === 'quickdraw') this.quick(dt);
    if (this.t >= this.def.seconds) {
      this.phase = 'over'; this.clock = 1.0; this.later.clear(); s.hud.hold(0); s.targets.clear((t) => t.kind === 'golden');
      s.hud.banner('Time!', '', calm); s.api.sfx.play('drillEnd');
    }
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
  }
  private add(n: number): void { this.score = Math.max(0, this.score + n); }

  private begin(): void {
    const s = this.s, r = this.r;
    switch (this.def.id) {
      case 'sixpack': for (let i = 0; i < SIX.up; i++) this.six(); break;
      case 'caps': this.cap(); break;
      case 'balloon': {
        const w = new Wander(0, (r.y0 + r.y1) / 2, Math.random);
        s.targets.spawn('balloon', w.x, w.y, BOOTH_Z, { scale: BALLOON.r / 0.5, pop: 0.2, move: (t, dt) => { w.step(dt, balloonSpeed(clamp(this.t / this.def.seconds, 0, 1)), r); t.mesh.position.set(w.x, w.y, BOOTH_Z); t.mesh.rotation.z = -w.vx * 0.07; } });
        break;
      }
      case 'quickdraw': this.wait = this.nextDelay(); break;
      case 'ducks': this.ducks(); break;
      case 'fullyard':
        for (let i = 0; i < 3; i++) placeCan(s);
        placePlate(s); this.nailCap(); placeBalloon(s, 1.6); this.flock();
    }
  }
  // Six Pack: any free slot that is a real flick away from where you are pointing.
  private six(not = -1): void {
    const s = this.s, a = s.aimAt(BOOTH_Z), used = new Set(s.targets.live.map((t) => t.slot)); used.add(not);
    const free = this.grid.map((_, i) => i).filter((i) => !used.has(i)), far = free.filter((i) => Math.hypot(this.grid[i]!.x - a.x, this.grid[i]!.y + 0.33 - a.y) > 0.9), i = pick(far.length ? far : free), g = this.grid[i]!;
    s.targets.spawn('can', g.x, g.y, BOOTH_Z, { pop: 0.06, variant: Math.floor(Math.random() * 4) }).slot = i;
  }
  /** Fair spot: always between `near` and `far` metres from the crosshair, so no run gets easier flicks. */
  private spot(near: number, far: number, m: number): { x: number; y: number } {
    const a = this.s.aimAt(BOOTH_Z), r = this.r, ax = clamp(a.x, -r.x, r.x), ay = clamp(a.y, r.y0, r.y1), top = Math.max(near + 0.3, Math.min(far, r.x * 1.5));
    for (let i = 0; i < 40; i++) {
      const d = rand(near, top), h = Math.random() * Math.PI * 2, x = ax + Math.cos(h) * d, y = ay + Math.sin(h) * d;
      if (Math.abs(x) <= r.x - m && y >= r.y0 + m && y <= r.y1 - m) return { x, y };
    }
    return { x: -Math.sign(ax || 1) * r.x * 0.5, y: (r.y0 + r.y1) / 2 };
  }
  private cap(): void { const p = this.spot(CAPS.near, CAPS.far, 0.1); this.s.targets.spawn('cap', p.x, p.y, BOOTH_Z, { pop: 0.05 }); }
  private nextDelay(): number { if (!this.delays.length) this.delays = quickDelays(Math.random); return this.delays.pop()!; }
  private quick(dt: number): void {
    const s = this.s;
    if (this.up) { if (this.up.age > QUICK.show) { s.targets.release(this.up); this.up = null; this.streak = 0; s.hud.float(s.aimAt(BOOTH_Z), 'Too slow', 'bad'); this.wait = QUICK.gap + this.nextDelay(); } return; }
    this.wait -= dt;
    if (this.wait <= 0) { const p = this.spot(0.9, 2.9, 0.4); this.up = s.targets.spawn('plate', p.x, p.y, BOOTH_Z, { variant: 1, scale: QUICK.scale * 0.8, pop: 0 }); }
  }
  private ducks(): void {
    const s = this.s, inner = this.r.x, edge = inner + WING / 2;
    DUCK.rows.forEach((d, row) => {
      const n = Math.ceil((edge * 2) / d.gap) + 1, L = n * d.gap;
      for (let i = 0; i < n; i++) {
        let x = -L / 2 + i * d.gap + rand(-0.3, 0.3);
        const t = s.targets.spawn('duck', x, d.y, BOOTH_Z - row * 0.04, { variant: row, scale: d.s, pop: 0, yaw: d.v < 0 ? Math.PI : 0,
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
  private nailCap(): void { const X = this.s.spread(); this.s.targets.spawn('cap', rand(-X, X), rand(0.45, 0.9), RAIL_Z + 0.34, { scale: 1.25 }); }
  private flock(): void {
    const s = this.s, v = Math.random() < 0.5 ? 2.5 : -2.5, X = s.spread() * 1.35 + 0.8;
    for (let i = 0; i < 2; i++) {
      let x = -Math.sign(v) * (X + i * 2.1);
      const t = s.targets.spawn('duck', x, 4.35, -12, { yaw: v < 0 ? Math.PI : 0, pop: 0, scale: 1.1,
        move: (t, dt) => { x += v * dt; t.mesh.position.set(x, 4.35 + Math.sin(t.age * 5 + i) * 0.12, -12); t.mesh.rotation.z = Math.sin(t.age * 5 + i) * 0.1; if (x * Math.sign(v) > X + 0.5) { s.targets.release(t); this.later.add(rand(0.3, 1), () => { if (!s.targets.live.some((k) => k.kind === 'duck')) this.flock(); }); } } });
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
    this.add(pts);
    s.api.hit(t.kind === 'duck' ? { kind, quality: q } : { kind, quality: q, reactionMs: born * 1000 });
    const slot = t.slot;
    s.kill(h, strong, note ? `+${pts}  ${note}` : `+${pts}`, strong ? 'crit' : '');
    if (id === 'sixpack') this.six(slot);
    else if (id === 'caps') this.cap();
    else if (id === 'quickdraw') { this.up = null; this.wait = QUICK.gap + this.nextDelay(); }
    else if (id === 'fullyard') {
      if (t.kind === 'can') this.later.add(0.12, () => placeCan(s)); else if (t.kind === 'plate') this.later.add(0.25, () => placePlate(s)); else if (t.kind === 'cap') this.later.add(0.3, () => this.nailCap());
      else if (!s.targets.live.some((k) => k.kind === 'duck')) this.later.add(rand(0.3, 1), () => { if (!s.targets.live.some((k) => k.kind === 'duck')) this.flock(); });
    }
  }
  miss(): void {
    const id = this.def.id;
    if (id === 'balloon') return;
    this.shots++; this.streak = 0;
    let cost = { sixpack: SIX.miss, caps: CAPS.miss, quickdraw: QUICK.miss, ducks: DUCK.miss, fullyard: FULL.miss }[id], text = '';
    if (id === 'quickdraw' && !this.up) { cost = QUICK.early; text = `Early  −${cost}`; this.wait = QUICK.gap + this.nextDelay(); }
    this.add(-cost); this.s.api.miss(); this.s.whiff(text || `−${cost}`);
  }
  hold(dt: number, on: Target | null): void {
    const s = this.s, b = s.targets.live.find((t) => t.kind === 'balloon');
    if (!b || this.phase !== 'run') { s.hud.hold(0); return; }
    s.api.track(dt, on !== null);
    if (this.def.id === 'balloon') {
      if (!on) { this.run = 0; return; }
      const u = clamp(this.t / this.def.seconds, 0, 1);
      this.onTime += dt; this.run += dt; this.best = Math.max(this.best, this.run);
      this.acc += balloonRate(u) * dt; const n = Math.floor(this.acc); this.acc -= n; this.score += n; this.held += dt;
      if (this.held >= 1) { this.held -= 1; this.hits++; this.shots++; s.hud.float(b.mesh.position, `+${Math.round(balloonRate(u))}`, 'sub', 0.6); }
      return;
    }
    b.held = on ? b.held + dt : Math.max(0, b.held - dt * 0.4); b.scale = 1.15 * (1 + 0.2 * Math.min(1, b.held / FULL.holdFor)); s.hud.hold(Math.min(1, b.held / FULL.holdFor));
    if (b.held >= FULL.holdFor) {
      this.add(FULL.pop); this.hits++; this.shots++; this.streak++; this.best = Math.max(this.best, this.streak); this.lastKill = performance.now();
      s.api.hit({ kind: 'tracking', quality: 1 }); s.burst(b, `+${FULL.pop}`); s.hud.hold(0); this.later.add(0.6, () => placeBalloon(s, rand(1.4, 2.2)));
    }
  }
  private held = 0;
  release(): void { this.run = 0; if (this.def.id === 'fullyard') this.s.hud.hold(0); }
  end(): void { this.later.clear(); this.s.hud.hold(0); this.s.hud.drill(null); this.s.hud.banner(null); this.s.targets.clear((t) => t.kind === 'golden'); }
}
