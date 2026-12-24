/**
 * A small model of human aim, to set and defend the drill thresholds. Not shipped: run it with
 *   npx tsx src/range/aimModel.ts
 * Pointing follows Fitts' law, time = a + b * log2(distance / width + 1); unseen targets add a visual reaction, and small
 * targets are missed more. Tracking is a delayed pursuit with velocity prediction. Sizes come from the real layouts.
 */
import { BALLOON, CAPS, DUCK, FULL, QUICK, SIX, Wander, balloonRate, balloonSpeed, capPoints, clamp, quickDelays, quickPoints } from './scoring';

export interface Aimer { name: string; a: number; b: number; react: number; dwell: number; err: number; lag: number; noise: number }
/** Check: 3-up targets of about 3.5 degrees give 1.2, 1.7, 2.2, 2.7 and 3.3 hits a second, the usual gridshot ladder. */
export const AIMERS: Aimer[] = [
  { name: 'first go', a: 0.17, b: 0.2, react: 0.37, dwell: 0.2, err: 0.17, lag: 0.3, noise: 0.34 },
  { name: 'average', a: 0.12, b: 0.155, react: 0.31, dwell: 0.12, err: 0.12, lag: 0.21, noise: 0.25 },
  { name: 'good', a: 0.09, b: 0.128, react: 0.27, dwell: 0.08, err: 0.085, lag: 0.165, noise: 0.19 },
  { name: 'skilled', a: 0.07, b: 0.108, react: 0.235, dwell: 0.055, err: 0.06, lag: 0.135, noise: 0.145 },
  { name: 'elite', a: 0.05, b: 0.09, react: 0.205, dwell: 0.03, err: 0.035, lag: 0.105, noise: 0.1 },
];
const R = Math.random;
const gauss = (): number => Math.sqrt(-2 * Math.log(1 - R())) * Math.cos(2 * Math.PI * R());
const wob = (): number => Math.exp(gauss() * 0.16);
/** Time to put the crosshair on a target `D` away and `W` wide. */
export const moveTime = (p: Aimer, D: number, W: number): number => (p.a + p.b * Math.log2(D / W + 1)) * wob();
/** Chance that the click lands: measured error on a 0.52 m target, growing as targets shrink. */
export const landed = (p: Aimer, W: number): boolean => R() > Math.min(0.5, p.err * (0.52 / W) ** 0.65);

type Sim = (p: Aimer) => number;
const X = 3.9, H = 2.75;
/** Clicks at things that need `see` seconds to notice; returns seconds spent and shots missed. */
const click = (p: Aimer, D: number, W: number, see: number): { t: number; miss: number } => {
  let t = see * wob() + moveTime(p, D, W) + p.dwell, miss = 0;
  while (!landed(p, W) && miss < 6) { miss++; t += 0.16 + moveTime(p, W, W); }
  return { t, miss };
};
/**
 * Duck Row with the ducks there really are: one that is shot stays down until it comes round again, so they run short for fast
 * players. `null` never misses and needs no time, which gives the most the drill can pay. Best value for the effort goes first.
 */
export function duckRun(p: Aimer | null, inner = X, sec = 30): number {
  const edge = inner + 0.625, all = DUCK.rows.flatMap((d, row) => { const n = Math.ceil((edge * 2) / d.gap) + 1, L = n * d.gap; return Array.from({ length: n }, (_, i) => ({ row, d, L, x: -L / 2 + i * d.gap + (R() - 0.5) * 0.6, up: true })); });
  let t = 0, s = 0, last = -1, cx = 0, cy = 2;
  const wait = (dt: number): void => { t += dt; for (const k of all) { k.x += k.d.v * dt; while (k.x > k.L / 2) { k.x -= k.L; k.up = true; } while (k.x < -k.L / 2) { k.x += k.L; k.up = true; } } };
  const pays = (k: { row: number; d: { pts: number } }): number => k.d.pts + (last >= 0 && last !== k.row ? DUCK.swap : 0);
  if (p) wait(p.react);
  while (t < sec) {
    let k = null as (typeof all)[number] | null, best = 0;
    for (const c of all) {
      if (!c.up || Math.abs(c.x) > edge - 0.1) continue;
      const v = p ? (pays(c) / (p.a + p.dwell + p.lag * 0.45 + p.b * Math.log2(Math.hypot(c.x - cx, c.d.y - cy) / (0.62 * c.d.s) + 1))) * Math.exp(gauss() * 0.25) : pays(c);
      if (v > best) { best = v; k = c; }
    }
    if (!k) { wait(0.03); continue; }
    if (p) { const c = click(p, Math.hypot(k.x - cx, k.d.y - cy), Math.max(0.2, 0.62 * k.d.s * (1 - Math.abs(k.d.v) * p.lag * 0.28)), p.lag * 0.45); wait(c.t); s = Math.max(0, s - c.miss * DUCK.miss); } else wait(0.05);
    cx = k.x; cy = k.d.y; if (t > sec || !k.up || Math.abs(k.x) > edge) continue;
    s += pays(k); k.up = false; last = k.row;
  }
  return s;
}
export const SIMS: Record<string, { sec: number; run: Sim }> = {
  sixpack: { sec: 30, run: (p) => { let t = p.react, s = 0; for (;;) { const c = click(p, 0.95 + R() * 1.9, 0.52, 0); t += c.t; if (t > 30) return s; s = Math.max(0, s - c.miss * SIX.miss) + SIX.hit; } } },
  caps: { sec: 30, run: (p) => { let t = 0, s = 0; for (;;) { const c = click(p, CAPS.near + R() * (CAPS.far - CAPS.near), 0.22, p.react); t += c.t; if (t > 30) return s; s = Math.max(0, s - c.miss * CAPS.miss) + capPoints(c.t); } } },
  quickdraw: { sec: 30, run: (p) => {
    let t = 0, s = 0, d: number[] = [];
    for (;;) {
      if (!d.length) d = quickDelays(R);
      t += d.pop()! + QUICK.gap;
      if (R() < 0.03) { s = Math.max(0, s - QUICK.early); continue; }
      const c = click(p, 0.9 + R() * 2, 0.95, p.react); t += Math.min(QUICK.show, c.t);
      if (t > 30) return s;
      s = Math.max(0, s - c.miss * QUICK.miss) + (c.t < QUICK.show ? quickPoints(c.t) : 0);
    }
  } },
  balloon: { sec: 30, run: (p) => {
    const dt = 1 / 120, w = new Wander(0, H / 2, R, BALLOON.ease, BALLOON.turn), n = Math.round(p.lag / dt), hist: number[][] = [], reg = { x: X, y0: 0, y1: H };
    let x = 0, y = H / 2, s = 0, nx = 0, ny = 0;
    for (let t = 0; t < 30; t += dt) {
      const v = balloonSpeed(t / 30); w.step(dt, v, reg); hist.push([w.x, w.y, w.vx, w.vy]);
      const h = hist[Math.max(0, hist.length - 1 - n)]!, lead = p.lag * 0.62;
      nx += (-nx * 3 + gauss() * Math.sqrt(1 / dt) * p.noise * v) * dt; ny += (-ny * 3 + gauss() * Math.sqrt(1 / dt) * p.noise * v) * dt;
      const gx = h[0]! + h[2]! * lead + nx, gy = h[1]! + h[3]! * lead + ny, k = 1 - Math.exp(-dt / (p.lag * 0.35));
      x += (gx - x) * k; y += (gy - y) * k;
      if (t > p.react && Math.hypot(x - w.x, (y - w.y) / 1.2) < BALLOON.r) s += balloonRate(t / 30) * dt;
    }
    return s;
  } },
  ducks: { sec: 30, run: (p) => duckRun(p) },
  fullyard: { sec: 45, run: (p) => {
    let t = p.react, s = 0, pop = 3;
    for (;;) {
      const k = R();
      if (t > pop) { t += p.react * 0.5 + moveTime(p, 2.5, 1.1) + FULL.holdFor * (1 + p.noise); if (t > 45) return s; s += FULL.pop; pop = t + 1 + R() * 1.6; continue; }
      const [W, pts, D] = k < 0.55 ? [0.52, FULL.can, 1.9] : k < 0.78 ? [0.6, FULL.plate + FULL.bull * clamp(0.85 - p.err * 2.2 + gauss() * 0.12, 0, 1), 2.1] : k < 0.9 ? [0.27, FULL.cap, 2.1] : [0.6, FULL.duck, 2.4];
      const c = click(p, D * (0.6 + R() * 0.8), W, p.react * 0.3); t += c.t;
      if (t > 45) return s;
      s = Math.max(0, s - c.miss * FULL.miss) + pts;
    }
  } },
};

if (typeof process !== 'undefined' && /aimModel/.test(process.argv[1] ?? '')) {
  const N = 1500;
  for (const [id, { run }] of Object.entries(SIMS)) {
    console.log(id.padEnd(10), AIMERS.map((p) => {
      const v = Array.from({ length: id === 'balloon' ? 120 : N }, () => run(p)).sort((a, b) => a - b), q = (f: number): number => Math.round(v[Math.floor(v.length * f)]! / 10) * 10;
      return `${p.name} ${q(0.1)}/${q(0.5)}/${q(0.9)}`;
    }).join('   '));
  }
}
