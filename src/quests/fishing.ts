import type { QuestModule } from '../core/types';
import { C, type G, body, disc, freeCanvas, glowSprite, label, layer, mix, oval, plate, rgrad, rr, sign, vgrad } from './lib/draw';
import { type Env, type Game, type View, mountGame, reticle } from './lib/stage';
import { TAU, angDiff, canDrop, chance, clamp, collectible, curve, damp, inv, lerp, mulberry, noise, pick, rand, rarityWeight, rnd, smooth } from './lib/util';

/**
 * Pond coordinates: x is 0..1 across the stage, v is 0 (far bank) .. 1 (dock).
 * Speeds are in px of a full-size, near fish and shrink with distance.
 */
type Move = 'jitter' | 'zigzag' | 'cruise' | 'dart' | 'wave' | 'drift';
interface Species {
  id: string; len: number; deep: number; kg: [number, number]; pts: number; move: Move;
  swim: number; fight: number; reel: number; surge: [number, number]; surgeLen: number; wary: number; col: string; belly: string;
}
const SPECIES: Species[] = [
  { id: 'fish-minnow', len: 50, deep: 0.17, kg: [0.05, 0.2], pts: 7, move: 'jitter', swim: 62, fight: 150, reel: 1.6, surge: [9, 9], surgeLen: 0, wary: 0, col: '#8fa3a8', belly: '#eef3ee' },
  { id: 'fish-roach', len: 68, deep: 0.21, kg: [0.3, 1.1], pts: 10, move: 'zigzag', swim: 58, fight: 165, reel: 2.2, surge: [1.8, 2.8], surgeLen: 0.55, wary: 48, col: '#7f95a1', belly: '#f0ddcb' },
  { id: 'fish-perch', len: 78, deep: 0.23, kg: [0.4, 1.8], pts: 12, move: 'dart', swim: 66, fight: 190, reel: 2.5, surge: [1.7, 2.6], surgeLen: 0.6, wary: 54, col: '#6f8a3c', belly: '#f0c069' },
  { id: 'fish-trout', len: 94, deep: 0.17, kg: [0.8, 3.2], pts: 16, move: 'dart', swim: 84, fight: 235, reel: 2.8, surge: [1.4, 2.2], surgeLen: 0.6, wary: 66, col: '#8a7a4a', belly: '#f3c9a8' },
  { id: 'fish-bream', len: 102, deep: 0.3, kg: [1.2, 4], pts: 17, move: 'cruise', swim: 46, fight: 150, reel: 3.3, surge: [1.8, 2.6], surgeLen: 0.7, wary: 74, col: '#a08a55', belly: '#ecd9a6' },
  { id: 'fish-carp', len: 128, deep: 0.27, kg: [3, 11], pts: 24, move: 'cruise', swim: 42, fight: 165, reel: 4.2, surge: [1.5, 2.3], surgeLen: 0.85, wary: 92, col: '#a86f2c', belly: '#efc777' },
  { id: 'fish-eel', len: 156, deep: 0.075, kg: [1, 4.5], pts: 21, move: 'wave', swim: 60, fight: 200, reel: 3.4, surge: [1.9, 2.8], surgeLen: 0.6, wary: 70, col: '#4d5a3a', belly: '#c9c68c' },
  { id: 'fish-catfish', len: 158, deep: 0.2, kg: [5, 19], pts: 30, move: 'drift', swim: 32, fight: 150, reel: 5, surge: [1.3, 2], surgeLen: 1, wary: 104, col: '#5a5348', belly: '#c3b495' },
  { id: 'fish-sardine', len: 82, deep: 0.33, kg: [0.1, 0.1], pts: 18, move: 'zigzag', swim: 70, fight: 210, reel: 2.4, surge: [1.6, 2.4], surgeLen: 0.5, wary: 60, col: '#c9d2d8', belly: '#e23d28' },
  { id: 'fish-pike', len: 166, deep: 0.13, kg: [4, 15], pts: 32, move: 'dart', swim: 78, fight: 260, reel: 4.2, surge: [1.2, 1.8], surgeLen: 0.75, wary: 112, col: '#5e7440', belly: '#dfd99f' },
  { id: 'fish-koi', len: 126, deep: 0.24, kg: [3, 9], pts: 30, move: 'wave', swim: 54, fight: 215, reel: 3.8, surge: [1.4, 2.1], surgeLen: 0.7, wary: 98, col: '#f4f0e6', belly: '#e2552b' },
  { id: 'fish-kevin', len: 206, deep: 0.26, kg: [22, 41], pts: 55, move: 'drift', swim: 34, fight: 225, reel: 6.2, surge: [1.1, 1.7], surgeLen: 0.95, wary: 128, col: '#3f4a45', belly: '#a9a587' },
];

interface Fish {
  sp: Species; kg: number; size: number; x: number; v: number; vx: number; vy: number; head: number;
  t: number; seed: number; tx: number; tv: number; wait: number; fade: number; flee: number; gone: boolean; bend: number;
}
interface Ring { x: number; y: number; t: number; r: number; life: number }
interface Leap { sp: Species; kg: number; x: number; y: number; x1: number; y1: number; t: number; best: boolean }
interface Pad { x: number; v: number; r: number; rot: number; flower: boolean; bob: number }

const HORIZON = 0.24, FLOOR = 0.93;

class Fishing implements Game {
  private v!: View;
  private bg: HTMLCanvasElement | null = null; private fg: HTMLCanvasElement | null = null;
  private glint = glowSprite('#ffc766', 64, 0.2);
  private fish: Fish[] = []; private rings: Ring[] = []; private leaps: Leap[] = []; private pads: Pad[] = [];
  private mode: 'aim' | 'fly' | 'wait' | 'fight' | 'cool' = 'aim';
  private t = 0; private bob = { x: 0, y: 0, x0: 0, y0: 0, x1: 0, y1: 0, v: 0.5, t: 0, dur: 1 };
  private hook: Fish | null = null;
  private prog = 0; private tension = 0; private surgeT = 0; private warn = 0; private surge = 0; private onT = 0; private offT = 0; private perfect = false;
  private ax = 0; private av = 0;
  private catches: { id: string; kg: number }[] = []; private pts = 0; private snaps = 0; private hooked = 0; private casts = 0;
  private lure: boolean; private biteR: number; private snapK: number; private reelK: number; private linger: number;
  private spawnIn = 0; private msgT = 0; private msg = ''; private rodBend = 0; private rodX = 0;

  constructor(private env: Env) {
    const m = env.mastery;
    this.lure = m >= 10;
    this.biteR = 40 + m * 0.5 + (this.lure ? 7 : 0);
    this.snapK = 1 - m * 0.006 - (m >= 5 ? 0.16 : 0);
    this.reelK = 1 + m * 0.006 + (m >= 15 ? 0.2 : 0);
    this.linger = 1.5 + m * 0.03;
    for (let i = 0; i < 7; i++) {
      const side = i % 2 ? 1 : 0;
      this.pads.push({ x: side ? rand(0.8, 0.97) : rand(0.03, 0.2), v: rand(0.12, 0.8), r: rand(26, 46), rot: rand(0, TAU), flower: i < 3, bob: rand(0, TAU) });
    }
    this.pads.sort((a, b) => a.v - b.v);
    for (let i = 0; i < this.want(); i++) this.env.seeded('fish', () => this.spawn(true));
  }

  // ---------- Projection ----------
  private sx(x: number) { return x * this.v.w; }
  private sy(v: number) { return lerp(this.v.h * HORIZON, this.v.h * FLOOR, Math.pow(Math.max(0, v), 1.12)); }
  private iv(y: number) { return Math.pow(clamp((y / this.v.h - HORIZON) / (FLOOR - HORIZON)), 1 / 1.12); }
  private sc(v: number) { return lerp(0.58, 1.12, v) * this.v.u; }
  private tip() {
    const { w, h, u } = this.v;
    return { x: w * 0.5 + this.rodX * w * 0.16 + 70 * u, y: h * 0.66 + this.rodBend * 46 * u };
  }

  private want() { return this.env.ctx.race ? 7 : (this.v ? (this.v.w < 560 ? 5 : 7) : 6) + (this.env.mastery >= 12 ? 1 : 0); }
  private choose(): Species {
    const m = this.env.mastery;
    const pool = SPECIES.filter((s) => canDrop(s.id, m));
    // At most two monsters in view, so there is always something for a beginner.
    const big = this.fish.filter((f) => f.sp.len > 120).length;
    let total = 0;
    const ws = pool.map((s) => {
      const w = rarityWeight(collectible(s.id)!, m) * (s.len > 120 ? (big >= 2 ? 0 : m >= 20 ? 1.9 : 1.25) : 1) * (this.fish.some((f) => f.sp === s) ? 0.45 : 1);
      total += w; return w;
    });
    let r = rnd.f() * total;
    for (let i = 0; i < pool.length; i++) { r -= ws[i]!; if (r <= 0) return pool[i]!; }
    return pool[0]!;
  }
  private spawn(inside = false) {
    const sp = this.choose(), q = Math.pow(rnd.f(), 1.7), side = chance(0.5) ? 0 : 1;
    const f: Fish = {
      sp, kg: lerp(sp.kg[0], sp.kg[1], q), size: sp.len * (0.9 + 0.22 * q), x: inside ? rand(0.15, 0.85) : side ? 1.08 : -0.08, v: rand(0.12, 0.76),
      vx: 0, vy: 0, head: side ? Math.PI : 0, t: rand(0, 10), seed: rand(0, 999), tx: 0.5, tv: 0.5, wait: 0, fade: 0, flee: 0, gone: false, bend: 0,
    };
    this.aim(f); this.fish.push(f);
  }
  private aim(f: Fish) {
    const wide = f.sp.move === 'cruise' || f.sp.move === 'wave';
    f.tx = wide ? (f.x < 0.5 ? rand(0.65, 0.92) : rand(0.08, 0.35)) : clamp(f.x + rand(-0.4, 0.4), 0.08, 0.92);
    f.tv = clamp(f.v + rand(-0.35, 0.35), 0.1, 0.78);
  }

  // ---------- Update ----------
  update(dt: number, time: number) {
    this.t = time;
    const { env } = this;
    this.msgT -= dt;
    for (const r of this.rings) r.t += dt;
    if (this.rings.length && this.rings[0]!.t > this.rings[0]!.life) this.rings.shift();
    for (const l of this.leaps) {
      const was = l.t; l.t += dt;
      if (was < 0.62 && l.t >= 0.62) env.ctx.sfx.play('catch', { pitch: l.best ? 1.15 : 1 });
    }
    if (this.leaps.length && this.leaps[0]!.t > 2) this.leaps.shift();

    for (const f of this.fish) if (f !== this.hook) this.swim(f, dt);
    this.fish = this.fish.filter((f) => !f.gone);
    this.spawnIn -= dt;
    if (this.fish.length < this.want() && this.spawnIn <= 0) { this.env.seeded('fish', () => this.spawn()); this.spawnIn = 0.7; }


    const aimX = clamp(env.ptr.x / this.v.w), fightX = this.hook ? this.hook.x : aimX;
    this.rodX += ((this.mode === 'fight' ? fightX : aimX) * 2 - 1 - this.rodX) * damp(7, dt);
    this.rodBend += ((this.mode === 'fight' ? 0.25 + this.tension * 0.9 : this.mode === 'fly' ? -0.35 : 0) - this.rodBend) * damp(12, dt);

    if (this.mode === 'fly') this.fly(dt);
    else if (this.mode === 'wait') this.waitBite(dt);
    else if (this.mode === 'fight') this.fight(dt);
    else if (this.mode === 'cool') { this.cool -= dt; if (this.cool <= 0) this.mode = 'aim'; }
    if (this.mode !== 'fight') env.ctx.sfx.loop('reel', 0);
  }
  private cool = 0;

  private swim(f: Fish, dt: number) {
    const s = this.sc(f.v), sp = f.sp;
    f.t += dt; f.fade = Math.min(1, f.fade + dt * 1.4);
    let sx = this.sx(f.tx) - this.sx(f.x), sy = (this.sy(f.tv) - this.sy(f.v)) / 0.6;
    const d = Math.hypot(sx, sy) || 1; sx /= d; sy /= d;
    let speed = sp.swim;
    if (f.flee > 0) {
      f.flee -= dt; speed = 330; const out = f.x < 0.5 ? -1 : 1; sx = f.vx || out; const n = Math.hypot(sx, f.vy) || 1; sx /= n; sy = f.vy / n;
      if (f.flee <= 0) f.gone = true;
      f.fade = clamp(f.flee / 0.7);
    } else if (f.wait > 0) { f.wait -= dt; speed = 5; }
    else switch (sp.move) {
      case 'jitter': speed *= 0.6 + Math.max(0, noise(f.t * 2.2 + f.seed)) * 1.5; break;
      case 'zigzag': { const z = Math.sin(f.t * 2.6) * 0.75; const a = Math.atan2(sy, sx) + z; sx = Math.cos(a); sy = Math.sin(a); break; }
      case 'dart': speed *= noise(f.t * 0.9 + f.seed) > 0 ? 1.45 : 0.35; break;
      case 'wave': { const a = Math.atan2(sy, sx) + Math.sin(f.t * 1.5) * 0.6; sx = Math.cos(a); sy = Math.sin(a); break; }
      default: break;
    }
    // The feather lure (mastery 10) makes nearby fish turn and look.
    if (this.lure && this.mode === 'wait' && f.flee <= 0 && f.wait <= 0) {
      const bx = this.bob.x1 - this.sx(f.x), by = (this.bob.y1 - this.sy(f.v)) / 0.6, bd = Math.hypot(bx, by);
      if (bd < 170 * s && bd > 1) { sx = lerp(sx, bx / bd, 0.75); sy = lerp(sy, by / bd, 0.75); }
    }
    const k = damp(f.flee > 0 ? 9 : 2.6, dt);
    f.vx += (sx * speed - f.vx) * k; f.vy += (sy * speed - f.vy) * k;
    this.advance(f, dt, s);
    if (f.flee <= 0 && d < 34 * s) { this.aim(f); if (sp.move === 'dart' || sp.move === 'drift') f.wait = rand(0.2, 1.1); }
  }
  private advance(f: Fish, dt: number, s: number) {
    f.x += (f.vx * s * dt) / this.v.w;
    f.v = clamp(f.v + (f.vy * 0.6 * s * dt) / ((FLOOR - HORIZON) * this.v.h), 0.03, 0.97);
    if (Math.hypot(f.vx, f.vy) > 6) {
      const d = angDiff(f.head, Math.atan2(f.vy, f.vx));
      const turn = d * damp(6.5, dt); f.head += turn; f.bend += (clamp(d, -1, 1) - f.bend) * damp(5, dt);
    }
  }
  private mouth(f: Fish) {
    const s = this.sc(f.v), l = f.size * 0.5 * s;
    return { x: this.sx(f.x) + Math.cos(f.head) * l, y: this.sy(f.v) + Math.sin(f.head) * l * 0.62 };
  }

  private cast(x: number, y: number) {
    const { u, h } = this.v, t = this.tip(), b = this.bob;
    y = Math.max(y, h * HORIZON + 12); y = Math.min(y, this.sy(0.9));
    b.x0 = t.x; b.y0 = t.y; b.x1 = x; b.y1 = y; b.v = this.iv(y); b.t = 0;
    b.dur = 0.36 + Math.hypot(x - t.x, y - t.y) / (1900 * u);
    this.mode = 'fly'; this.casts++;
    this.env.ctx.sfx.play('whoosh', { pitch: 1.25, volume: 0.6, pan: (x / this.v.w) * 2 - 1 });
  }
  private fly(dt: number) {
    const b = this.bob; b.t += dt;
    const k = clamp(b.t / b.dur);
    b.x = lerp(b.x0, b.x1, k); b.y = lerp(b.y0, b.y1, k) - Math.sin(k * Math.PI) * 120 * this.v.u;
    if (k < 1) return;
    this.mode = 'wait'; b.t = 0; b.x = b.x1; b.y = b.y1;
    const s = this.sc(b.v);
    this.splash(b.x, b.y, 0.7 * s);
    this.env.ctx.sfx.play('splash', { pitch: 1.3, volume: 0.55, pan: (b.x / this.v.w) * 2 - 1 });
    this.tryBite(true);
    // Big shadows are wary: a splash close by that is not a clean offer sends them off.
    if (this.mode === 'wait') for (const f of this.fish) {
      if (f.flee > 0 || !f.sp.wary) continue;
      const fs = this.sc(f.v), d = Math.hypot(b.x - this.sx(f.x), (b.y - this.sy(f.v)) / 0.62);
      if (d < f.sp.wary * fs) { f.flee = 1.1; f.vx = (this.sx(f.x) - b.x) / (d || 1); f.vy = (this.sy(f.v) - b.y) / (d || 1); f.vx *= 200; f.vy *= 200; this.say('Too close: it bolted'); }
    }
  }
  private tryBite(landing: boolean) {
    const b = this.bob; let best: Fish | null = null, bd = 1e9;
    for (const f of this.fish) {
      if (f.flee > 0 || f.fade < 0.6) continue;
      const m = this.mouth(f), s = this.sc(f.v), d = Math.hypot(b.x - m.x, (b.y - m.y) / 0.62) / s;
      if (d < this.biteR * (this.env.ptr.touch ? 1.15 : 1) && d < bd) { bd = d; best = f; }
    }
    if (!best) return;
    this.hook = best; this.mode = 'fight'; this.hooked++;
    this.perfect = landing && bd < this.biteR * 0.42;
    this.prog = 0; this.tension = 0.2; this.warn = 0; this.surge = 0; this.offT = 0; this.onT = 0; this.surgeT = rand(1.1, 1.7);
    this.ax = best.x; this.av = best.v; best.tx = best.x; best.tv = best.v; best.wait = 0;
    this.splash(b.x, b.y, 1.1 * this.sc(best.v));
    this.env.ctx.sfx.play('splash', { pitch: 1.05, volume: 0.8 });
    this.env.floats.add(b.x, b.y - 30 * this.v.u, this.perfect ? 'Perfect cast' : 'Bite', this.perfect ? C.mustard : C.white, 24);
  }
  private waitBite(dt: number) {
    this.bob.t += dt; this.tryBite(false);
    if (this.mode === 'wait' && this.bob.t > this.linger) { this.mode = 'cool'; this.cool = 0.12; }
  }

  private fight(dt: number) {
    const f = this.hook!, { env } = this, { ptr } = env, sp = f.sp, s = this.sc(f.v);
    f.t += dt; f.fade = 1;
    // Where the line has dragged it to, and where it is trying to go.
    const ax = lerp(this.ax, lerp(this.ax, 0.55, 0.6), this.prog), av = lerp(this.av, 0.9, smooth(this.prog));
    const px = this.sx(f.x), py = this.sy(f.v);
    this.surgeT -= dt;
    if (sp.surgeLen > 0 && this.surge <= 0 && this.warn <= 0 && this.surgeT <= 0) { this.warn = 0.42; env.ctx.sfx.play('rustle', { pitch: 1.5, volume: 0.5 }); }
    if (this.warn > 0) {
      this.warn -= dt;
      if (this.warn <= 0) {
        this.surge = sp.surgeLen; this.surgeT = rand(sp.surge[0], sp.surge[1]) + sp.surgeLen;
        f.tx = clamp(f.x + (f.x < 0.5 ? 1 : -1) * rand(0.15, 0.4), 0.08, 0.92); f.tv = Math.max(0.05, f.v - rand(0.12, 0.3));
        this.splash(px, py, 1.2 * s); env.ctx.sfx.play('splash', { pitch: 0.85, volume: 0.7 }); env.shake(3);
      }
    }
    if (this.surge > 0) this.surge -= dt;
    const surging = this.surge > 0;

    // Species fight differently: twitchy, zigzag, long arcs, stop-and-go, heavy drift.
    let dx = this.sx(f.tx) - px, dy = (this.sy(f.tv) - py) / 0.6; const d = Math.hypot(dx, dy) || 1;
    if (!surging && (d < 26 * s || f.wait > 0)) {
      f.wait -= dt;
      if (f.wait <= 0) {
        const reach = (sp.move === 'jitter' ? 60 : sp.move === 'cruise' || sp.move === 'wave' ? 150 : 115) * s;
        let a = rand(0, TAU);
        if (sp.move === 'zigzag') a = (px > this.sx(ax) ? Math.PI : 0) + rand(-0.6, 0.6);
        f.tx = clamp(ax + (Math.cos(a) * reach) / this.v.w, 0.07, 0.93);
        f.tv = clamp(av + (Math.sin(a) * reach * 0.6) / ((FLOOR - HORIZON) * this.v.h), 0.05, 0.93);
        f.wait = sp.move === 'dart' ? rand(0.12, 0.4) : 0.001;
      }
    }
    dx /= d; dy /= d;
    if (sp.move === 'wave') { const a = Math.atan2(dy, dx) + Math.sin(f.t * 3.4) * 0.8; dx = Math.cos(a); dy = Math.sin(a); }
    const pace = sp.fight * 1.45 * (surging ? 1.55 : this.warn > 0 ? 0.35 : sp.move === 'dart' && f.wait > 0 ? 0.15 : 0.78) * lerp(1, 0.85, this.prog);
    const k = damp(surging ? 8 : 6.5, dt);
    f.vx += (dx * pace - f.vx) * k; f.vy += (dy * pace - f.vy) * k;
    this.advance(f, dt, s);
    f.x = clamp(f.x, 0.04, 0.96);
    if (chance(dt * (surging ? 30 : 7))) env.fx.add(px, py, rand(-40, 40), rand(-120, -40) * s, 0.45, 2.6 * this.v.u, '#fff1cf', 0, 420, 0.5);

    // Tension and reeling.
    const R = this.ringR(), off = Math.hypot(ptr.x - this.sx(f.x), ptr.y - this.sy(f.v)), on = off < R, hold = ptr.down && env.playing;
    if (on) this.onT += dt; else this.offT += dt;
    let reel = 0;
    if (hold && surging) this.tension += dt * (ptr.touch ? 1.05 : 1.35) * this.snapK;
    else if (hold && on) { reel = lerp(1.2, 0.85, off / R); this.tension += (0.42 - this.tension) * damp(2.2, dt); }
    else if (hold) this.tension += dt * 0.62 * this.snapK;
    else this.tension -= dt * 1.1;
    this.tension = clamp(this.tension, 0, 1.05);
    if (reel && !surging) this.prog += (dt / sp.reel) * reel * this.reelK;
    else this.prog -= dt * (surging ? 0.05 : hold ? 0.03 : 0.045);
    env.ctx.sfx.loop('reel', reel ? 0.75 : hold ? 0.25 : 0);
    if (!env.playing) return;
    if (this.tension >= 1) return this.lose(true);
    if (this.prog < -0.12) return this.lose(false);
    this.prog = Math.max(-0.12, this.prog);
    if (this.prog >= 1) this.land();
  }
  private ringR() { return (38 + this.env.mastery * 0.4) * Math.max(0.8, this.v.u) * (this.env.ptr.touch ? 1.3 : 1); }
  private lose(snap: boolean) {
    const f = this.hook!, x = this.sx(f.x), y = this.sy(f.v);
    if (snap) { this.snaps++; this.env.ctx.sfx.play('snap'); this.env.shake(7); this.env.floats.add(x, y - 24, 'Snap!', C.tomato, 32); this.cool = 0.9; }
    else { this.env.floats.add(x, y - 24, 'It got away', C.white, 22); this.cool = 0.4; }
    f.flee = 1.1; f.vx = f.x < 0.5 ? -200 : 200; f.vy = -60; this.hook = null; this.mode = 'cool';
  }
  private land() {
    const f = this.hook!, { env } = this, x = this.sx(f.x), y = this.sy(f.v), sp = f.sp;
    const best = this.catches.every((c) => c.kg < f.kg), heft = (f.kg - sp.kg[0]) / (sp.kg[1] - sp.kg[0] || 1);
    const pts = sp.pts * (0.85 + 0.3 * heft) * (this.perfect ? 1.12 : 1);
    this.catches.push({ id: sp.id, kg: f.kg }); this.pts += pts;
    this.leaps.push({ sp, kg: f.kg, x, y, x1: this.v.w * 0.3 + rand(-0.06, 0.06) * this.v.w, y1: this.v.h * 0.93, t: 0, best: best && this.catches.length > 1 });
    this.splash(x, y, 1.8 * this.v.u); env.ctx.sfx.play('splash', { pitch: 0.7 });
    f.gone = true; this.hook = null; this.mode = 'cool'; this.cool = 0.3; this.spawnIn = 0.3;
  }
  private splash(x: number, y: number, s: number) {
    for (let i = 0; i < 2; i++) this.rings.push({ x, y, t: -i * 0.14, r: (54 + i * 16) * s, life: 1.1 });
    if (this.rings.length > 24) this.rings.splice(0, 2);
    const n = this.env.still ? 5 : 14;
    for (let i = 0; i < n; i++) this.env.fx.add(x, y, rand(-110, 110) * s, rand(-260, -80) * s, rand(0.35, 0.65), rand(1.6, 3.4) * s, pick(['#fff4d8', '#ffdca0', '#d9efe6']), 0, 620 * s, 0.4);
  }
  /** A hooked fish is followed by dragging anywhere, so the thumb never hides it and letting go never loses the spot. */
  drag() { return this.mode === 'fight'; }
  private say(s: string) { this.msg = s; this.msgT = 1.3; }

  down(x: number, y: number) {
    if (this.mode === 'fight') return;
    // A second click pulls the line in and casts again.
    if (this.mode === 'aim' || this.mode === 'wait' || (this.mode === 'cool' && this.cool < 0.25)) this.cast(x, y);
  }

  // ---------- Drawing ----------
  resize(v: View) {
    this.v = v;
    freeCanvas(this.bg, this.fg);
    this.bg = layer(v.w, v.h, v.dpr, (g) => this.paintBack(g));
    this.fg = layer(v.w, v.h, v.dpr, (g) => this.paintDock(g));
  }
  private paintBack(g: G) {
    const { w, h, u } = this.v, hz = h * HORIZON, sunX = w * 0.66;
    g.fillStyle = vgrad(g, 0, hz, [0, '#7f86ab'], [0.3, '#d79a86'], [0.7, '#f8bd72'], [1, '#ffe2a0']); g.fillRect(0, 0, w, hz + 2);
    g.fillStyle = rgrad(g, sunX, hz * 0.8, 0, w * 0.5, [0, 'rgba(255,244,200,.95)'], [0.08, 'rgba(255,232,160,.75)'], [0.4, 'rgba(255,190,100,.22)'], [1, 'rgba(255,190,100,0)']);
    g.fillRect(0, 0, w, hz + 2);
    // Long flat evening clouds.
    for (let i = 0; i < 9; i++) {
      const x = ((i * 0.37 + 0.1) % 1) * w, y = hz * (0.12 + ((i * 0.23) % 0.5)), l = (110 + (i % 4) * 70) * u;
      g.fillStyle = i % 2 ? 'rgba(255,226,182,.5)' : 'rgba(178,120,132,.32)';
      oval(g, x, y, l, 5 * u); oval(g, x + l * 0.3, y - 4 * u, l * 0.55, 5 * u);
    }
    g.fillStyle = '#fff7da'; disc(g, sunX, hz * 0.8, 21 * u);
    // Two rows of trees and a hazy hill.
    g.fillStyle = '#c98f6c'; g.beginPath(); g.moveTo(0, hz);
    for (let i = 0; i <= 40; i++) g.lineTo((i / 40) * w, hz - (22 + 13 * Math.sin(i * 0.33) + 6 * noise(i * 0.7)) * u);
    g.lineTo(w, hz); g.fill();
    const trees = (n: number, tall: number, col: string, lit: string, seed: number) => {
      for (let i = 0; i < n; i++) {
        const x = (i + 0.5 + 0.35 * noise(i * 3.1 + seed)) / n * w, t = (0.65 + 0.35 * noise(i * 1.7 + seed)) * tall * u;
        const near = 1 - clamp(Math.abs(x - sunX) / (w * 0.34));
        g.fillStyle = mix(col, lit, near * 0.55);
        if (i % 3 === 0) { g.beginPath(); g.moveTo(x, hz - t * 1.35); g.lineTo(x + t * 0.33, hz); g.lineTo(x - t * 0.33, hz); g.fill(); } else {
          g.fillRect(x - 2 * u, hz - t * 0.5, 4 * u, t * 0.5);
          for (let k = 0; k < 4; k++) disc(g, x + (k - 1.5) * t * 0.2, hz - t * (0.52 + 0.2 * Math.sin(k * 2 + i)), t * 0.3);
        }
      }
    };
    trees(Math.round(w / (46 * u)), 66, '#7a5a4c', '#e8a763', 3);
    trees(Math.round(w / (34 * u)), 40, '#45483b', '#c98a4a', 17);
    g.fillStyle = '#3f4634'; g.fillRect(0, hz - 5 * u, w, 7 * u);

    // Water: sky colour far off, clear and deep near the dock.
    g.fillStyle = vgrad(g, hz, h, [0, '#ffdc98'], [0.07, '#eab274'], [0.22, '#b99a78'], [0.45, '#66938a'], [0.75, '#2f6f72'], [1, '#1c525c']);
    g.fillRect(0, hz, w, h - hz);
    // Reflected trees.
    for (let i = 0; i < 70; i++) {
      const y = hz + Math.pow(i / 70, 1.4) * 62 * u, x = w * ((i * 0.618) % 1), l = (40 + 60 * Math.abs(noise(i * 1.3))) * u;
      g.fillStyle = `rgba(70,62,52,${(0.34 * (1 - i / 70)).toFixed(3)})`; oval(g, x, y, l, (1.4 + i * 0.05) * u);
    }
    // The pond floor, softly.
    g.save(); g.globalAlpha = 0.16;
    const q = mulberry(11);
    for (let i = 0; i < 150; i++) {
      const v = 0.28 + 0.72 * q(), x = q() * w, y = this.sy(v), s = this.sc(v);
      g.fillStyle = i % 3 ? '#0d3840' : '#9cc0a0'; oval(g, x, y, (8 + (i % 7) * 5) * s, (4 + (i % 5) * 2.4) * s, noise(i));
    }
    g.globalAlpha = 0.2; g.strokeStyle = '#12444a'; g.lineCap = 'round';
    for (let i = 0; i < 40; i++) {
      const v = 0.35 + 0.6 * q(), x = q() * w, y = this.sy(v), s = this.sc(v);
      g.lineWidth = 4 * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 12 * s, y - 22 * s, x + 26 * s * noise(i * 2.2), y - 44 * s); g.stroke();
    }
    g.restore();
    g.fillStyle = rgrad(g, sunX, hz, 0, h * 0.95, [0, 'rgba(255,214,130,.5)'], [0.4, 'rgba(255,190,100,.14)'], [1, 'rgba(255,190,100,0)']); g.fillRect(0, hz, w, h - hz);
    // Bank shade at the sides.
    for (const s of [0, 1]) {
      const l = g.createLinearGradient(s ? w : 0, 0, s ? w - w * 0.16 : w * 0.16, 0);
      l.addColorStop(0, 'rgba(14,48,46,.5)'); l.addColorStop(1, 'rgba(14,48,46,0)'); g.fillStyle = l; g.fillRect(0, hz, w, h - hz);
    }
  }
  private paintDock(g: G) {
    const { w, h, u } = this.v, top = h * 0.925;
    // Reeds framing the view.
    for (const side of [0, 1]) for (let i = 0; i < 15; i++) {
      const r = (i * 0.618) % 1, x = side ? w - r * 74 * u : r * 74 * u, hh = (120 + ((i * 53) % 110)) * u, lean = (side ? -1 : 1) * (8 + ((i * 17) % 30)) * u, y0 = h * 0.97;
      g.strokeStyle = i % 3 ? '#2d4a2c' : '#86803a'; g.lineWidth = (3 + (i % 3)) * u; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + lean * 0.2, y0 - hh * 0.6, x + lean, y0 - hh); g.stroke();
      if (i % 4 === 0) { g.strokeStyle = '#6a3d1f'; g.lineWidth = 9 * u; g.beginPath(); g.moveTo(x + lean, y0 - hh); g.lineTo(x + lean * 1.05, y0 - hh - 24 * u); g.stroke(); g.strokeStyle = '#d58a45'; g.lineWidth = 2 * u; g.beginPath(); g.moveTo(x + lean + 2 * u, y0 - hh); g.lineTo(x + lean * 1.05 + 2 * u, y0 - hh - 22 * u); g.stroke(); }
    }
    // Dock planks, lit from the far right.
    const x0 = w * 0.1, x1 = w * 0.9, n = Math.max(5, Math.round((x1 - x0) / (74 * u)));
    g.fillStyle = 'rgba(8,34,38,.45)'; g.fillRect(x0 - 6 * u, top - 7 * u, x1 - x0 + 12 * u, 20 * u);
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, col = mix('#8a5a35', '#b9804c', 0.5 + 0.5 * noise(i * 2.3)), sp = 1.12;
      const X = (t: number, k: number) => w / 2 + (lerp(x0, x1, t) - w / 2) * k;
      g.fillStyle = vgrad(g, top, h, [0, mix(col, '#ffd08a', 0.42)], [0.16, col], [1, mix(col, '#2a1a14', 0.45)]);
      g.beginPath(); g.moveTo(X(a, 1) + u, top); g.lineTo(X(b, 1) - u, top); g.lineTo(X(b, sp) - 1.5 * u, h); g.lineTo(X(a, sp) + 1.5 * u, h); g.fill();
      g.strokeStyle = 'rgba(60,32,16,.35)'; g.lineWidth = 1.2 * u;
      for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(X(lerp(a, b, k / 4), 1), top + 4 * u); g.lineTo(X(lerp(a, b, k / 4 + 0.03 * noise(i + k)), sp), h); g.stroke(); }
      g.fillStyle = 'rgba(40,24,18,.6)'; disc(g, X((a + b) / 2, 1.01), top + 8 * u, 1.9 * u);
    }
    // A tin of worms, naturally.
    const tx = w * 0.8, ty = top + 8 * u, tw = 32 * u, th = 40 * u;
    g.fillStyle = 'rgba(40,20,10,.35)'; oval(g, tx - 20 * u, ty + 1 * u, 40 * u, 7 * u);
    const m = g.createLinearGradient(tx - tw / 2, 0, tx + tw / 2, 0); m.addColorStop(0, '#6f7d86'); m.addColorStop(0.65, '#d9dfe0'); m.addColorStop(0.85, '#fff0cf'); m.addColorStop(1, '#a5aeb2');
    g.fillStyle = m; g.fillRect(tx - tw / 2, ty - th, tw, th); oval(g, tx, ty, tw / 2, 5 * u);
    g.fillStyle = C.tomato; g.fillRect(tx - tw / 2, ty - th * 0.78, tw, th * 0.5);
    g.fillStyle = '#3a2a20'; oval(g, tx, ty - th, tw / 2, 5 * u);
    g.strokeStyle = '#d98f86'; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(tx - 4 * u, ty - th); g.quadraticCurveTo(tx - 12 * u, ty - th - 16 * u, tx - 1 * u, ty - th - 13 * u); g.moveTo(tx + 5 * u, ty - th); g.quadraticCurveTo(tx + 13 * u, ty - th - 9 * u, tx + 8 * u, ty - th - 16 * u); g.stroke();
    label(g, 'WORMS', tx, ty - th * 0.52, sign(8.5 * u), C.white);
  }

  /** The shadow under the surface: this is what the player reads. */
  private drawShadow(g: G, f: Fish, hooked: boolean) {
    const s = this.sc(f.v), x = this.sx(f.x), y = this.sy(f.v), L = f.size, sp = f.sp;
    const speed = Math.hypot(f.vx, f.vy), beat = this.t * 4 + f.seed + f.t * (2 + speed * 0.05);
    g.save(); g.translate(x, y); g.scale(s, s * 0.62); g.rotate(f.head);
    const deepShade = (k: number, col: string, grow: number) => {
      g.globalAlpha = f.fade * k; g.fillStyle = col;
      if (sp.id === 'fish-sardine') { rr(g, -L / 2 - grow, -L * 0.29 - grow, L + grow * 2, L * 0.58 + grow * 2, 13 + grow); g.fill(); return; }
      const N = 10, amp = L * (sp.move === 'wave' ? 0.09 : 0.055);
      const spine = (t: number) => Math.sin(beat - t * 4.2) * amp * t * t * 1.4 - f.bend * L * 0.22 * t * t + (sp.id === 'fish-eel' ? Math.sin(beat - t * 7) * L * 0.045 : 0);
      const wid = (t: number) => (sp.id === 'fish-eel' ? L * sp.deep * (t < 0.1 ? 0.6 + t * 4 : 1 - 0.75 * t) : L * sp.deep * Math.pow(Math.sin(Math.PI * Math.pow(clamp(t * 0.93 + 0.045), 0.72)), 0.85)) + grow;
      g.beginPath();
      for (let i = 0; i <= N; i++) { const t = i / N; g.lineTo(L * (0.5 - t * 0.86), spine(t) - wid(t)); }
      const ty = spine(1.16), tx = -L * 0.5 - grow, tw = L * (sp.id === 'fish-eel' ? 0.03 : sp.deep * 0.95) + grow;
      if (sp.id !== 'fish-catfish') { g.lineTo(tx, ty - tw); g.lineTo(tx + L * 0.07, ty); g.lineTo(tx, ty + tw); } else g.quadraticCurveTo(tx - L * 0.05, ty, L * -0.36, spine(1) + wid(1));
      for (let i = N; i >= 0; i--) { const t = i / N; g.lineTo(L * (0.5 - t * 0.86), spine(t) + wid(t)); }
      g.closePath(); g.fill();
      // Side fins, whiskers.
      if (sp.id !== 'fish-eel') for (const q of [-1, 1]) {
        g.beginPath(); g.moveTo(L * 0.2, q * wid(0.32)); g.lineTo(L * 0.02, q * (wid(0.4) + L * sp.deep * 0.8)); g.lineTo(-L * 0.02, q * wid(0.5) * 0.8); g.fill();
      }
      if (sp.id === 'fish-catfish' || sp.id === 'fish-kevin') {
        g.strokeStyle = col; g.lineWidth = 2.6;
        for (const q of [-1, 1]) { g.beginPath(); g.moveTo(L * 0.45, q * L * 0.06); g.quadraticCurveTo(L * 0.6, q * L * 0.1, L * 0.62 + Math.sin(beat * 0.6 + q) * 5, q * L * 0.24); g.stroke(); }
      }
    };
    g.translate(5, 9); if (!this.env.low) deepShade(0.15, '#06242c', 7); g.translate(-5, -9);
    deepShade(0.2, '#062a33', 3);
    deepShade(hooked ? 0.8 : 0.6, hooked ? mix('#0b2f38', sp.col, 0.45) : '#0a2c36', 0);
    if (sp.id === 'fish-koi' || hooked) { g.globalAlpha = f.fade * 0.42; g.fillStyle = sp.id === 'fish-koi' ? '#ff8a4c' : sp.belly; oval(g, L * 0.08, 0, L * 0.2, L * sp.deep * 0.42); if (sp.id === 'fish-koi') oval(g, -L * 0.2, 0, L * 0.09, L * sp.deep * 0.35); }
    if (sp.id === 'fish-sardine') { g.globalAlpha = 0.35 * f.fade; g.strokeStyle = '#d9e4e6'; g.lineWidth = 3; rr(g, -L * 0.42, -L * 0.21, L * 0.84, L * 0.42, 9); g.stroke(); }
    g.restore();
  }

  /** Side view of a caught fish, in the evening light. */
  private drawFish(g: G, sp: Species, L: number) {
    const D = L * Math.max(0.1, sp.deep) * 1.15;
    if (sp.id === 'fish-sardine') {
      const m = vgrad(g, -L * 0.3, L * 0.3, [0, '#fff4d8'], [0.4, '#c9d2d8'], [1, '#7d8b94']); g.fillStyle = m; rr(g, -L / 2, -L * 0.28, L, L * 0.56, L * 0.13); g.fill();
      g.fillStyle = C.tomato; rr(g, -L * 0.4, -L * 0.19, L * 0.8, L * 0.38, L * 0.06); g.fill(); label(g, 'SARDINE', 0, 1, sign(L * 0.13), C.white);
      g.fillStyle = C.ink; disc(g, L * 0.36, -L * 0.23, 2.5); return;
    }
    const fin = mix(sp.col, '#e2552b', sp.id === 'fish-perch' || sp.id === 'fish-roach' ? 0.7 : 0.18);
    g.fillStyle = fin;
    g.beginPath(); g.moveTo(-L * 0.38, 0); g.lineTo(-L * 0.56, -D * 0.95); g.quadraticCurveTo(-L * 0.47, 0, -L * 0.56, D * 0.95); g.fill();
    g.beginPath(); g.moveTo(L * 0.14, -D * 0.8); g.quadraticCurveTo(0, -D * 1.75, -L * 0.2, -D * 0.6); g.fill();
    g.beginPath(); g.moveTo(L * 0.05, D * 0.7); g.lineTo(-L * 0.08, D * 1.4); g.lineTo(-L * 0.12, D * 0.6); g.fill();
    g.fillStyle = vgrad(g, -D, D, [0, mix(sp.col, '#000000', 0.22)], [0.45, sp.col], [0.72, sp.belly], [1, mix(sp.belly, '#ffffff', 0.35)]);
    const shape = () => { g.beginPath(); g.moveTo(L * 0.5, D * 0.08); g.bezierCurveTo(L * 0.36, -D * 1.15, -L * 0.05, -D * 1.35, -L * 0.42, -D * 0.2); g.lineTo(-L * 0.42, D * 0.2); g.bezierCurveTo(-L * 0.05, D * 1.35, L * 0.34, D * 1.15, L * 0.5, D * 0.08); };
    shape(); g.fill();
    g.save(); shape(); g.clip();
    if (sp.id === 'fish-perch' || sp.id === 'fish-pike' || sp.id === 'fish-kevin') { g.fillStyle = 'rgba(20,34,20,.35)'; for (let i = 0; i < 6; i++) oval(g, L * (0.22 - i * 0.12), -D * 0.4, L * 0.022, D * 0.75, 0.15); }
    else if (sp.id === 'fish-koi') { g.fillStyle = '#e2552b'; oval(g, L * 0.2, -D * 0.55, L * 0.13, D * 0.6); oval(g, -L * 0.16, -D * 0.3, L * 0.1, D * 0.7); }
    else if (sp.id === 'fish-trout') { g.fillStyle = 'rgba(130,40,30,.65)'; for (let i = 0; i < 16; i++) disc(g, L * (0.3 - ((i * 0.618) % 1) * 0.68), D * (((i * 0.37) % 1) - 0.62), L * 0.013); }
    else { g.strokeStyle = 'rgba(255,255,255,.2)'; g.lineWidth = 1; for (let i = 0; i < 7; i++) for (let k = -1; k < 2; k++) { g.beginPath(); g.arc(L * (0.2 - i * 0.085), k * D * 0.45, L * 0.045, -1.2, 1.2); g.stroke(); } }
    g.fillStyle = 'rgba(255,236,190,.4)'; oval(g, L * 0.02, -D * 0.72, L * 0.3, D * 0.13);
    g.restore();
    g.strokeStyle = 'rgba(30,20,10,.35)'; g.lineWidth = 1.4; g.beginPath(); g.arc(L * 0.24, 0, D * 0.62, -0.9, 0.9); g.stroke();
    g.fillStyle = '#fff6dc'; disc(g, L * 0.36, -D * 0.22, Math.max(3, D * 0.17)); g.fillStyle = '#1a1a1a'; disc(g, L * 0.367, -D * 0.22, Math.max(1.6, D * 0.09));
    if (sp.id === 'fish-perch' || sp.id === 'fish-kevin') { g.strokeStyle = '#1a1a1a'; g.lineWidth = 2; g.beginPath(); g.moveTo(L * 0.32, -D * 0.52); g.lineTo(L * 0.4, -D * 0.32); g.stroke(); }
    if (sp.id === 'fish-catfish' || sp.id === 'fish-kevin') { g.strokeStyle = '#2b2620'; g.lineWidth = 2.4; for (const k of [0.3, 0.55]) { g.beginPath(); g.moveTo(L * 0.45, D * 0.2); g.quadraticCurveTo(L * 0.52, D * k * 2, L * 0.4, D * (k * 2 + 0.4)); g.stroke(); } }
  }

  draw(g: G) {
    const { w, h, u } = this.v, { env } = this, hz = h * HORIZON, still = env.still;
    g.drawImage(this.bg!, 0, 0, w, h);
    // Fish, deepest first.
    for (const f of this.fish) if (f !== this.hook) this.drawShadow(g, f, false);
    if (this.hook) this.drawShadow(g, this.hook, true);

    // Moving surface: slow dark bands and sun glitter.
    const sunX = w * 0.66, t = still ? this.t * 0.35 : this.t;
    g.lineCap = 'round';
    for (let i = 0; i < (env.low ? 26 : 60); i++) {
      const v = (i * 0.618 + 0.05) % 1, y = this.sy(v), s = this.sc(v), x = ((((i * 0.7548 + t * 0.006 * (i % 2 ? 1 : -1)) % 1) + 1) % 1) * w;
      const a = 0.5 + 0.5 * Math.sin(t * 0.9 + i * 1.7);
      g.strokeStyle = i % 3 ? `rgba(255,240,205,${(0.17 * a).toFixed(3)})` : `rgba(10,56,62,${(0.2 * a).toFixed(3)})`; g.lineWidth = 1.7 * s;
      const l = (26 + (i % 5) * 12) * s; g.beginPath(); g.moveTo(x - l, y); g.quadraticCurveTo(x, y - 5 * s, x + l, y); g.stroke();
    }
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (env.low ? 40 : 110); i++) {
      const k = Math.pow((i * 0.618) % 1, 1.5), y = lerp(hz + 2, h * 0.86, k), spread = lerp(16, 130, k) * u;
      const x = sunX + noise(i * 7.7) * spread + noise(t * 0.7 + i * 3.1) * 7 * u, a = Math.max(0, Math.sin(t * (1.6 + (i % 5) * 0.4) + i * 2.4));
      if (a < 0.05) continue;
      g.globalAlpha = a * lerp(0.75, 0.3, k); const l = lerp(12, 46, k) * u; g.drawImage(this.glint, x - l, y - l * 0.13, l * 2, l * 0.26);
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';

    for (const r of this.rings) if (r.t > 0) {
      const k = r.t / r.life; g.strokeStyle = `rgba(255,244,216,${(0.75 * (1 - k)).toFixed(3)})`; g.lineWidth = lerp(3.2, 0.8, k) * u;
      g.beginPath(); g.ellipse(r.x, r.y, r.r * (0.15 + 0.85 * Math.sqrt(k)), r.r * 0.5 * (0.15 + 0.85 * Math.sqrt(k)), 0, 0, TAU); g.stroke();
    }
    for (const p of this.pads) this.drawPad(g, p);
    this.drawLine(g);
    g.drawImage(this.fg!, 0, 0, w, h);
    this.drawRod(g);
    env.fx.draw(g);
    for (const l of this.leaps) this.drawLeap(g, l);
    // Low sun over everything.
    g.fillStyle = rgrad(g, sunX, hz, 0, Math.max(w, h) * 0.9, [0, 'rgba(255,196,96,.2)'], [0.5, 'rgba(255,150,70,.05)'], [1, 'rgba(40,20,70,.24)']); g.fillRect(0, 0, w, h);
    this.drawAim(g);
  }
  private drawPad(g: G, p: Pad) {
    const s = this.sc(p.v), x = this.sx(p.x), y = this.sy(p.v) + Math.sin(this.t * 1.1 + p.bob) * 1.2 * s;
    g.save(); g.translate(x, y); g.scale(s, s * 0.56);
    g.fillStyle = 'rgba(6,40,44,.35)'; disc(g, 5, 10, p.r);
    g.rotate(p.rot + Math.sin(this.t * 0.4 + p.bob) * 0.05);
    g.fillStyle = '#3f7d33'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, p.r, 0.25, TAU - 0.15); g.fill();
    g.fillStyle = '#7da83c'; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, p.r * 0.92, 0.3, TAU - 0.2); g.fill();
    g.strokeStyle = 'rgba(230,220,130,.5)'; g.lineWidth = 1.6; for (let i = 1; i < 8; i++) { const a = 0.3 + i * 0.74; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * p.r * 0.85, Math.sin(a) * p.r * 0.85); g.stroke(); }
    g.restore();
    if (p.flower) { for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; g.fillStyle = i % 2 ? '#f7d9dc' : '#fff2ea'; oval(g, x + Math.cos(a) * 8 * s, y - 8 * s + Math.sin(a) * 4 * s, 8 * s, 4 * s, a); } g.fillStyle = C.mustard; disc(g, x, y - 9 * s, 4 * s); }
  }
  private drawLine(g: G) {
    const u = this.v.u, t = this.tip(), b = this.bob;
    let x = 0, y = 0, sag = 0;
    if (this.mode === 'fight' && this.hook) { const m = this.mouth(this.hook); x = m.x; y = m.y; sag = (1 - this.tension) * 46 * u; }
    else if (this.mode === 'fly' || this.mode === 'wait') { x = b.x; y = b.y; sag = 34 * u; } else return;
    const shiver = this.tension > 0.7 && this.mode === 'fight' && !this.env.still ? Math.sin(this.t * 90) * 2.5 * u : 0;
    g.strokeStyle = this.mode === 'fight' && this.tension > 0.7 ? '#ffb39a' : 'rgba(255,250,232,.85)'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(t.x, t.y); g.quadraticCurveTo((t.x + x) / 2 + shiver, (t.y + y) / 2 + sag + shiver, x, y); g.stroke();
    if (this.mode === 'fight') return;
    const s = this.mode === 'fly' ? u : this.sc(b.v), dy = this.mode === 'wait' ? Math.sin(this.t * 5) * 1.6 * s : 0;
    if (this.mode === 'fly') { g.fillStyle = 'rgba(8,40,46,.3)'; const k = clamp(b.t / b.dur); oval(g, lerp(b.x0, b.x1, k), lerp(b.y0, b.y1, k) + 4, 8 * s, 3.4 * s); }
    g.fillStyle = 'rgba(8,40,46,.35)'; oval(g, x, y + 6 * s, 11 * s, 4 * s);
    g.fillStyle = C.white; disc(g, x, y - 3 * s + dy, 8 * s); g.fillStyle = C.tomato; g.beginPath(); g.arc(x, y - 3 * s + dy, 8 * s, Math.PI, 0); g.fill();
    g.fillStyle = 'rgba(255,255,255,.75)'; disc(g, x + 2.6 * s, y - 7 * s + dy, 1.9 * s);
    if (this.lure) { g.strokeStyle = C.mustard; g.lineWidth = 2.4 * s; for (const a of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(x, y - 11 * s + dy); g.lineTo(x + Math.sin(a) * 13 * s, y - (11 + Math.cos(a) * 13) * s + dy); g.stroke(); } }
  }
  private drawRod(g: G) {
    const { w, h, u } = this.v, t = this.tip(), bx = w * 0.5 + 150 * u + this.rodX * 24 * u, by = h + 24 * u, cx = lerp(bx, t.x, 0.6) + this.rodBend * 14 * u, cy = lerp(by, t.y, 0.75) - (0.2 + this.rodBend) * 46 * u;
    const at = (k: number) => ({ x: (1 - k) ** 2 * bx + 2 * k * (1 - k) * cx + k * k * t.x, y: (1 - k) ** 2 * by + 2 * k * (1 - k) * cy + k * k * t.y });
    g.lineCap = 'round';
    for (let i = 0; i < 14; i++) {
      const a = at(i / 14), b = at((i + 1) / 14), k = i / 14;
      g.strokeStyle = k < 0.3 ? '#c79a62' : mix('#5a2f1a', '#a85f2c', k); g.lineWidth = lerp(11, 2.2, Math.sqrt(k)) * u; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
      g.strokeStyle = 'rgba(255,220,150,.5)'; g.lineWidth = lerp(2.4, 0.6, k) * u; g.beginPath(); g.moveTo(a.x + 2.4 * u * (1 - k), a.y); g.lineTo(b.x + 2.4 * u * (1 - k), b.y); g.stroke();
    }
    const r = at(0.24); g.fillStyle = C.deep; disc(g, r.x + 11 * u, r.y + 5 * u, 14 * u); g.fillStyle = C.lift; disc(g, r.x + 11 * u, r.y + 5 * u, 9.5 * u);
    const spin = this.prog * 60, hx = r.x + 11 * u, hy = r.y + 5 * u; g.strokeStyle = C.white; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(hx, hy); g.lineTo(hx + Math.cos(spin) * 14 * u, hy + Math.sin(spin) * 14 * u); g.stroke(); g.fillStyle = C.mustard; disc(g, hx + Math.cos(spin) * 14 * u, hy + Math.sin(spin) * 14 * u, 4.4 * u);
  }
  private drawLeap(g: G, l: Leap) {
    const { w, u } = this.v, k = clamp(l.t / 0.7), x = lerp(l.x, l.x1, k), y = lerp(l.y, l.y1, k) - Math.sin(k * Math.PI) * 190 * u, L = l.sp.len * 1.02 * u;
    const a = 1 - inv(1.7, 2, l.t); g.globalAlpha = a;
    g.save(); g.translate(x, y); g.rotate(k < 1 ? lerp(-1.3, 0.1, k) + Math.sin(l.t * 30) * 0.16 : 0.1 + Math.sin(l.t * 24) * 0.12 * Math.max(0, 1.3 - l.t)); this.drawFish(g, l.sp, L); g.restore();
    if (l.t > 0.3) {
      const name = collectible(l.sp.id)?.name ?? '', kg = `${l.kg.toFixed(1)} kg`; g.font = body(15, 700);
      const pw = Math.min(w - 20, Math.max(130, g.measureText(name).width + 34)), px = clamp(l.x1, pw / 2 + 10, w - pw / 2 - 10), py = l.y1 - 118 * u - 30;
      g.globalAlpha = a * inv(0.3, 0.42, l.t);
      plate(g, px - pw / 2, py, pw, 58, 11); label(g, name, px, py + 20, body(15, 700), C.white); label(g, l.best ? `${kg}, your biggest` : kg, px, py + 41, l.best ? body(14, 700) : sign(15), C.mustard);
    }
    g.globalAlpha = 1;
  }
  private drawAim(g: G) {
    const { env } = this, { ptr } = env, u = this.v.u;
    if (this.mode === 'fight' && this.hook) {
      const f = this.hook, R = this.ringR(), x = ptr.x, y = ptr.y, on = Math.hypot(x - this.sx(f.x), y - this.sy(f.v)) < R, danger = this.warn > 0 || this.surge > 0;
      const wide = Math.max(6, 7 * u), arc = (from: number, to: number, r: number, col: string, wd: number) => { g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); g.arc(x, y, r, from, to); g.stroke(); };
      g.lineCap = 'round';
      if (on && ptr.down && !danger) { g.fillStyle = 'rgba(247,185,43,.14)'; disc(g, x, y, R); }
      if (danger) { g.fillStyle = 'rgba(226,61,40,.2)'; disc(g, x, y, R); }
      reticle(g, env, x, y, R, on ? undefined : 'rgba(251,250,243,.6)');
      // Left arc: line tension. Right arc: line reeled in. Both sit where the eyes already are.
      const r2 = R + wide * 1.5, a0 = Math.PI * 0.68, a1 = Math.PI * 1.32, b0 = Math.PI * 0.32, b1 = -Math.PI * 0.32;
      arc(a0, a1, r2, 'rgba(8,14,34,.55)', wide + 3); arc(b1, b0, r2, 'rgba(8,14,34,.55)', wide + 3);
      const tn = clamp(this.tension), tc = tn < 0.55 ? mix('#8fd06a', C.mustard, tn / 0.55) : mix(C.mustard, C.tomato, (tn - 0.55) / 0.35);
      if (tn > 0.02) arc(a0, lerp(a0, a1, tn), r2, tc, wide);
      if (this.prog > 0.01) arc(lerp(b0, b1, clamp(this.prog)), b0, r2, C.white, wide);
      const below = y + r2 + 24 < this.v.h - 8 ? y + r2 + 22 : y - r2 - 22;
      const tip = danger ? 'Let go!' : !ptr.down ? (ptr.touch ? 'Hold and drag anywhere' : 'Hold to reel') : !on ? 'Stay on the fish' : '';
      if (tip) { g.font = sign(danger ? 21 : 16); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = 'rgba(10,18,44,.8)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeText(tip, x, below); g.fillStyle = danger ? '#ff8d78' : C.white; g.fillText(tip, x, below); }
      return;
    }
    if (ptr.touch && !ptr.down) { this.drawMsg(g); return; }
    // Casting: an ellipse lying on the water shows exactly how close is close enough.
    const v = this.iv(ptr.y), s = this.sc(v), ready = this.mode === 'aim' || this.mode === 'wait';
    if (ptr.y > this.v.h * HORIZON) {
      g.strokeStyle = 'rgba(8,30,40,.4)'; g.lineWidth = 4; g.beginPath(); g.ellipse(ptr.x, ptr.y, this.biteR * s, this.biteR * s * 0.62, 0, 0, TAU); g.stroke();
      g.strokeStyle = ready ? 'rgba(251,250,243,.95)' : 'rgba(251,250,243,.4)'; g.lineWidth = 2; g.beginPath(); g.ellipse(ptr.x, ptr.y, this.biteR * s, this.biteR * s * 0.62, 0, 0, TAU); g.stroke();
    }
    reticle(g, env, ptr.x, ptr.y, 0);
    this.drawMsg(g);
  }
  private drawMsg(g: G) {
    if (this.msgT <= 0) return;
    g.globalAlpha = clamp(this.msgT * 3); g.font = body(16, 700); const tw = g.measureText(this.msg).width + 28;
    g.fillStyle = 'rgba(12,20,46,.72)'; rr(g, this.v.w / 2 - tw / 2, 84, tw, 32, 16); g.fill(); label(g, this.msg, this.v.w / 2, 100.5, body(16, 700), C.white); g.globalAlpha = 1;
  }

  hud() {
    const best = this.catches.reduce((a, c) => Math.max(a, c.kg), 0);
    return { left: { value: String(this.catches.length), label: 'caught' }, right: { value: best ? `${best.toFixed(1)} kg` : 'none', label: 'biggest' } };
  }
  points() { return this.pts * 10; }
  result() {
    const n = this.catches.length, kg = this.catches.reduce((a, c) => a + c.kg, 0), best = this.catches.reduce((a, c) => (c.kg > a.kg ? c : a), { id: '', kg: 0 });
    // The biggest fish adds a little on top, whatever the count.
    const pts = this.pts + Math.min(14, Math.sqrt(best.kg) * 3.2);
    return {
      score: Math.round(n ? curve(pts, 94, 1.3) : 0),
      headline: n ? `${n} fish, biggest ${best.kg.toFixed(1)} kg` : 'The fish send their regards',
      stats: [
        { label: 'Total weight', value: `${kg.toFixed(1)} kg` },
        { label: 'Biggest', value: n ? collectible(best.id)?.name ?? '' : 'None' },
        { label: 'Hooked per cast', value: this.casts ? `${Math.round((this.hooked / this.casts) * 100)}%` : '0%' },
        { label: 'Lines snapped', value: String(this.snaps) },
      ],
      found: this.env.ctx.practice ? [] : this.catches.map((c) => c.id),
    };
  }
  probe() {
    const h = this.hook;
    return {
      mode: this.mode, danger: this.warn > 0 || this.surge > 0, R: this.ringR(), biteR: this.biteR, tension: this.tension,
      hook: h && { x: this.sx(h.x), y: this.sy(h.v), vx: h.vx * this.sc(h.v), vy: h.vy * this.sc(h.v) * 0.6 },
      fish: this.fish.filter((f) => f !== h && f.flee <= 0 && f.fade > 0.6).map((f) => { const m = this.mouth(f), s = this.sc(f.v); return { x: m.x, y: m.y, vx: f.vx * s, vy: f.vy * s * 0.6, pts: f.sp.pts, s, len: f.size }; }),
    };
  }
  dispose() { freeCanvas(this.bg, this.fg, this.glint); }
}

export const fishing: QuestModule = {
  id: 'fishing',
  mount: (host, ctx) => mountGame(host, ctx, {
    title: 'Fishing', seconds: 70, touchLift: 0,
    line: 'Cast just ahead of a shadow. Hold to reel while you stay on the fish, and let go when it surges.',
    toys: ['braided line', 'feather lure', 'quick reel', 'whistle for big ones'],
  }, (env) => new Fishing(env)),
};
