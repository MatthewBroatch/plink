// Dev only: scripted players with human limits (reaction delay, hand speed, tremor), used to calibrate `score`.
import type { QuestId } from '../core/types';
import type { questDebug } from './lib/stage';
import { DRAG, fromEdges } from './lib/stage';
import { clamp, damp, mulberry, noise } from './lib/util';

export type Skill = 'idle' | 'spam' | 'poor' | 'decent' | 'good';
type Cur = NonNullable<(typeof questDebug)['current']>;
interface P { react: number; hand: number; shake: number; lapse: number }
const HUMAN: Record<Skill, P> = {
  idle: { react: 9, hand: 0, shake: 0, lapse: 0 }, spam: { react: 0.2, hand: 9, shake: 10, lapse: 0 },
  poor: { react: 0.4, hand: 4.5, shake: 24, lapse: 0.35 }, decent: { react: 0.29, hand: 7.5, shake: 12, lapse: 0.14 }, good: { react: 0.18, hand: 14, shake: 4.5, lapse: 0.03 },
};
/* eslint-disable @typescript-eslint/no-explicit-any */
type Probe = any;

/** Sweep style of the good leaf player; tuned from the console. */
export const sweep = { v: 110, sway: 9, back: 150, stop: 125, far: 0.05, hz: 6 };

export function makeBot(id: QuestId, skill: Skill, cur: Cur, touch: boolean, seed: number) {
  const h = HUMAN[skill], rng = mulberry(seed * 977 + 5), c = cur.canvas, box = c.getBoundingClientRect();
  let x = box.width / 2, y = box.height * 0.6, tx = x, ty = y, down = false, t = 0;
  const past: { t: number; p: Probe }[] = [];
  let fx = x, fy = y, ox = x, oy = y;
  const fire = (type: string) => {
    // Dragging is relative, as in the stage: the finger moves by a share of what the aim should.
    const drag = touch && id === 'fishing' && !!(cur.probe() as Probe)?.hook;
    if (touch && id === 'leaves') [fx, fy] = fromEdges(x, y, box.width, box.height, 70);
    else if (drag) { fx += (x - ox) / DRAG; fy += (y - oy) / DRAG; } else { fx = x; fy = y + (touch && id === 'darts' ? 84 : 0); }
    ox = x; oy = y;
    return c.dispatchEvent(new PointerEvent(type, {
    pointerId: 7, pointerType: touch ? 'touch' : 'mouse', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: down ? 1 : 0, clientX: box.left + fx, clientY: box.top + fy,
  }));
  };
  const press = () => { if (!down) { down = true; fire('pointerdown'); } };
  const lift = () => { if (down) { down = false; fire('pointerup'); } };
  const s: any = {};
  const near = (a: number, b: number) => Math.hypot(x - a, y - b);

  const brains: Record<QuestId, (p: Probe, dt: number) => void> = {
    fishing(p) {
      if (skill === 'spam') { if ((s.n = (s.n ?? 0) + 1) % 20 === 0) { tx = rng() * box.width; ty = box.height * (0.3 + rng() * 0.55); } if (s.n % 20 === 10) press(); if (s.n % 20 === 0) lift(); return; }
      if (p.hook) {
        const lead = skill === 'good' ? 0.2 : skill === 'decent' ? 0.12 : 0;
        tx = p.hook.x + p.hook.vx * lead; ty = p.hook.y + p.hook.vy * lead;
        if (p.danger && !(s.lapse ??= rng() < h.lapse)) lift(); else if (near(p.hook.x, p.hook.y) < p.R * 1.2) press();
        if (!p.danger) s.lapse = undefined;
        s.go = t + h.react; s.pick = null; return;
      }
      if (p.mode !== 'aim') { lift(); s.go = Math.max(s.go ?? 0, t + 0.1); return; }
      lift(); if (!p.fish.length || t < (s.go ?? 0)) return;
      const lead = skill === 'good' ? 0.68 : skill === 'decent' ? 0.55 : 0.3;
      const val = (f: any) => (skill === 'good' ? f.pts : 12) / (1 + near(f.x, f.y) / 500);
      const f = p.fish.reduce((a: any, b: any) => (val(b) > val(a) ? b : a));
      const l = Math.hypot(f.vx, f.vy) || 1, ahead = skill === 'poor' ? 0 : 14 * f.s;
      tx = f.x + f.vx * lead + (f.vx / l) * ahead; ty = f.y + f.vy * lead + (f.vy / l) * ahead;
      s.wait = (s.wait ?? 0) + 1; if (near(tx, ty) < 14 + h.shake && s.wait > 60 * h.react) { press(); s.wait = 0; s.go = t + 0.3; }
    },
    leaves(p) {
      const k = p.k, T = p.tarp;
      if (skill === 'spam') { press(); if (rng() < 0.03) { tx = rng() * box.width; ty = rng() * box.height; } return; }
      if (!s.goal || t > s.until) {
        // Pick the best patch: many leaves close together, not behind the cat or in a bed.
        let best = -1e9;
        for (let q = 0; q < (skill === 'good' ? 60 : skill === 'decent' ? 18 : 4); q++) {
          const l = p.leaves[Math.floor(rng() * p.leaves.length)]; if (!l) break;
          const d = Math.hypot(l.x - T.x, l.y - T.y) || 1, n = p.leaves.filter((o: any) => Math.hypot(o.x - l.x, o.y - l.y) < 62).length;
          const bed = p.beds.some((b: any) => ((l.x - b.x) / (b.rx + 25)) ** 2 + ((l.y - b.y) / (b.ry + 25)) ** 2 < 1);
          const f = Math.max(0, Math.min(1, ((p.cat.x - l.x) * (T.x - l.x) + (p.cat.y - l.y) * (T.y - l.y)) / (d * d)));
          const cat = Math.hypot(l.x + (T.x - l.x) * f - p.cat.x, l.y + (T.y - l.y) * f - p.cat.y);
          const v = n - d * (skill === 'good' ? sweep.far : 0.02) - (bed ? 40 : 0) - (cat < 75 && skill !== 'poor' ? 40 : 0);
          if (v > best) { best = v; s.goal = l; }
        }
        if (!s.goal) return;
        const d = Math.hypot(s.goal.x - T.x, s.goal.y - T.y) || 1; s.dx = (T.x - s.goal.x) / d; s.dy = (T.y - s.goal.y) / d; s.d = d; s.go = -95; s.phase = 0; s.until = t + 9;
      }
      const sx = clamp(s.goal.x - s.dx * (skill === 'good' ? sweep.back : 95), 24, p.W - 24), sy = clamp(s.goal.y - s.dy * (skill === 'good' ? sweep.back : 95), 24, p.H - 24);
      if (s.phase === 0) { lift(); tx = (sx - s.dx * 40) * k; ty = (sy - s.dy * 40) * k; s.go = 0; if (near(tx, ty) < 40 * k + h.shake) s.phase = 1; }
      else {
        press(); s.go += (skill === 'good' ? sweep.v : skill === 'decent' ? 165 : 230) / 60;
        const sway = Math.sin(t * (skill === 'good' ? sweep.hz : 6)) * (skill === 'good' ? sweep.sway : 36), len = Math.hypot(T.x - sx, T.y - sy) || 1, ux = (T.x - sx) / len, uy = (T.y - sy) / len;
        tx = (sx + ux * s.go - uy * sway) * k; ty = (sy + uy * s.go + ux * sway) * k;
        if (s.go > len - (skill === 'good' ? sweep.stop : skill === 'decent' ? 100 : 30)) { s.goal = null; lift(); }
      }
      if (p.finds[0] && s.phase === 0) { tx = p.finds[0].x * k; ty = p.finds[0].y * k; }
    }, 
    fireflies(p, dt) {
      if (skill === 'spam') { if ((s.n = (s.n ?? 0) + 1) % 8 === 0) { tx = box.width * (0.1 + 0.8 * rng()); ty = box.height * (0.15 + 0.6 * rng()); press(); } else lift(); return; }
      lift(); s.cool = (s.cool ?? 0) - dt;
      const ok = p.flies.filter((f: any) => f.lit && !(s.done ??= new Set()).has(f.seed) && (f.kind !== 'wasp' || (skill === 'poor' && Math.floor(f.seed) % 4 === 0)));
      const val = (f: any) => near(f.x, f.y) / box.width - (skill !== 'poor' && f.hue === p.hue ? (skill === 'good' ? 0.35 : 0.2) : 0) - (f.kind === 'named' ? 0.5 : 0);
      const f = ok.sort((a: any, b: any) => val(a) - val(b))[0]; if (!f) return;
      tx = f.x; ty = f.y; if (s.cool <= 0 && near(tx, ty) < f.r * (skill === 'good' ? 0.75 : skill === 'decent' ? 0.95 : 1.15)) { press(); s.done.add(f.seed); s.cool = skill === 'good' ? 0.16 : skill === 'decent' ? 0.3 : 0.5; }
    },
    darts(p) {
      if (skill === 'spam') { if ((s.n = (s.n ?? 0) + 1) % 30 === 0) { tx = box.width * (0.3 + 0.4 * rng()); ty = box.height * (0.25 + 0.5 * rng()); } if (s.n % 30 === 15) press(); if (s.n % 30 === 18) lift(); return; }
      if (!p.ready && !down) { s.set = null; return; }
      s.set ??= { ex: (rng() - 0.5) * h.shake * 0.5, ey: (rng() - 0.5) * h.shake * 0.5, wait: skill === 'good' ? 1.05 : skill === 'decent' ? 0.9 : 0.55, tol: skill === 'good' ? -1.5 : skill === 'decent' ? 1.5 : 7 };
      const lead = h.react + (skill === 'good' ? 0.22 : skill === 'decent' ? 0.1 : -0.1); tx = p.tx + p.vx * lead + s.set.ex; ty = p.ty + p.vy * lead + s.set.ey;
      if (!down) { if (near(tx, ty) < 30 + h.shake) press(); return; }
      s.held = (s.held ?? 0) + 1 / 60; if ((s.held > s.set.wait && (p.gap <= s.set.tol || (Math.hypot(p.vx, p.vy) > 1 && near(tx, ty) < 12 + h.shake))) || s.held > 2.6) { lift(); s.set = null; s.held = 0; }
    },
  };

  return {
    tick(dt: number) {
      t += dt; if (skill === 'idle') return;
      past.push({ t, p: cur.probe() });
      while (past.length > 1 && past[1]!.t <= t - h.react) past.shift();
      if (cur.phase() !== 'play') { if (down) lift(); return; }
      brains[id](past[0]!.p, dt);
      const k = damp(h.hand, dt), j = h.shake * 0.12;
      x = clamp(x + (tx - x) * k + noise(t * 5 + seed) * j, 0, box.width); y = clamp(y + (ty - y) * k + noise(t * 5 + 99 + seed) * j, 0, box.height);
      fire('pointermove');
    },
  };
}
