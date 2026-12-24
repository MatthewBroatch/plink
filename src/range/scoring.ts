/** Drill numbers and pure scoring maths. Shared by the drills and by aimModel.ts, which justifies the thresholds. */
export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export const SIX = { hit: 100, miss: 40, up: 3 };
export const CAPS = { hit: 100, fast: 100, full: 0.45, none: 1.8, miss: 60, near: 1.1, far: 3.6 };
/** `ease` is how sharply it takes a new heading, `turn` how long it keeps one (1 is the yard's lazy balloon). */
export const BALLOON = { rate: 240, ramp: 0.6, v0: 2, v1: 5, r: 0.38, ease: 5.5, turn: 0.85 };
export const QUICK = { max: 500, min: 40, fast: 0.2, slow: 1.0, show: 1.6, gap: 0.3, early: 150, miss: 60, scale: 1.35 };
export const DUCK = {
  rows: [
    { y: 0.95, v: 1.25, gap: 1.9, s: 0.92, pts: 70 },
    { y: 1.98, v: -2.1, gap: 2.2, s: 0.86, pts: 90 },
    { y: 2.95, v: 3.1, gap: 2.7, s: 0.78, pts: 120 },
  ], swap: 30, miss: 40,
};
export const FULL = { can: 100, plate: 80, bull: 120, cap: 200, duck: 130, pop: 300, holdFor: 0.9, miss: 40 };

/** Speed quality in free play: full marks up to 0.35 s, fading to a floor by 2.4 s. */
export const speedQuality = (sec: number): number => clamp(1 - (sec - 0.35) / 2.05, 0.1, 1);
/** Precision from distance over radius. 0.85 and up is the mustard eye. */
export const plateQuality = (f: number): number => clamp(1 - (f - 0.05) / 1.13, 0, 1);
export const capPoints = (sec: number): number => Math.round(CAPS.hit + CAPS.fast * clamp((CAPS.none - sec) / (CAPS.none - CAPS.full), 0, 1));
export const quickPoints = (sec: number): number => Math.round(QUICK.min + (QUICK.max - QUICK.min) * clamp((QUICK.slow - sec) / (QUICK.slow - QUICK.fast), 0, 1));
export const balloonRate = (u: number): number => BALLOON.rate * (1 + BALLOON.ramp * u);
export const balloonSpeed = (u: number): number => BALLOON.v0 + (BALLOON.v1 - BALLOON.v0) * u;

/** Quick Draw waits: one from each quarter of the range per four rounds, so luck cannot decide a run. */
export function quickDelays(rng: () => number): number[] {
  const d = [0, 1, 2, 3].map((k) => 0.7 + (k + rng()) * 0.35);
  for (let i = 3; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [d[i], d[j]] = [d[j]!, d[i]!]; }
  return d;
}

export interface Region { x: number; y0: number; y1: number }
/** Smooth erratic flight: a new heading every half second or so, eased into, always steering back inside. */
export class Wander {
  vx = 0; vy = 0; private hx = 1; private hy = 0; private left = 0;
  constructor(public x: number, public y: number, private rng: () => number, private ease = 4.5, private turn = 1) {}
  step(dt: number, speed: number, r: Region): void {
    this.left -= dt;
    const cy = (r.y0 + r.y1) / 2, hh = (r.y1 - r.y0) / 2, ex = this.x / r.x, ey = (this.y - cy) / hh;
    const out = (Math.abs(ex) > 0.78 && ex * this.hx > 0) || (Math.abs(ey) > 0.7 && ey * this.hy > 0);
    if (this.left <= 0 || out) {
      let a = this.rng() * Math.PI * 2;
      if (out) a = Math.atan2(-ey * hh, -ex * r.x) + (this.rng() - 0.5) * 1.8;
      this.hx = Math.cos(a); this.hy = Math.sin(a) * 0.8;
      this.left = (0.45 + this.rng() * 0.85) * this.turn;
    }
    const k = 1 - Math.exp(-dt * this.ease);
    this.vx += (this.hx * speed - this.vx) * k; this.vy += (this.hy * speed - this.vy) * k;
    this.x = clamp(this.x + this.vx * dt, -r.x, r.x); this.y = clamp(this.y + this.vy * dt, r.y0, r.y1);
  }
}
