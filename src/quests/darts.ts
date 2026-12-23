import type { QuestModule } from '../core/types';
import { C, type G, body, disc, freeCanvas, label, layer, mix, oval, rgrad, rr, sign, vgrad } from './lib/draw';
import { type Env, type Game, type View, mountGame, reticle } from './lib/stage';
import { TAU, canDrop, chance, clamp, curve, damp, irand, lerp, mulberry, noise, pick, rand, smooth } from './lib/util';

/** Board space is millimetres from the bull, y down. These are the regulation measurements. */
const NUM = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const R_BULL = 6.35, R_OUTER = 15.9, T_IN = 99, T_OUT = 107, D_IN = 162, D_OUT = 170, R_BOARD = 225.5;
const DARTS = 18, SECONDS = 75, LAMP = '#ffd58a';
export interface Hit { ring: 'bull' | 'outer' | 'treble' | 'double' | 'single' | 'none'; num: number; points: number }
/** What a dart at (x, y) mm scores. */
export function scoreAt(x: number, y: number): Hit {
  const r = Math.hypot(x, y);
  if (r <= R_BULL) return { ring: 'bull', num: 25, points: 50 };
  if (r <= R_OUTER) return { ring: 'outer', num: 25, points: 25 };
  if (r > D_OUT) return { ring: 'none', num: 0, points: 0 };
  const deg = ((Math.atan2(x, -y) * 180) / Math.PI + 369) % 360, num = NUM[Math.floor(deg / 18) % 20]!;
  if (r >= T_IN && r <= T_OUT) return { ring: 'treble', num, points: num * 3 };
  if (r >= D_IN) return { ring: 'double', num, points: num * 2 };
  return { ring: 'single', num, points: num };
}
type CallKind = 'single' | 'treble' | 'double' | 'bull' | 'balloon' | 'card' | 'cap';
interface Call { kind: CallKind; num: number; text: string; worth: number; tries: number; t: number }
interface Stuck { x: number; y: number; a: number; t: number; cap: boolean }
interface Props { sx: number; cardX: number; cardY: number }

class Darts implements Game {
  private v!: View;
  private wall: HTMLCanvasElement | null = null; private board: HTMLCanvasElement | null = null; private card: HTMLCanvasElement; private vig: HTMLCanvasElement | null = null;
  /** Camera: screen = c + board * s * zoom. */
  private s = 1; private cx = 0; private cy = 0; private zoom = 1; private ox = 0; private oy = 0; private prop!: Props;
  private hx = 0; private hy = 0; private hold = false; private holdT = 0; private breath = 1; private phase = 0; private amp = 1; private sway = { x: 0, y: 0 }; private cool = 0;
  private flight: { x: number; y: number; t: number; dur: number; sx: number; sy: number } | null = null;
  private stuck: Stuck[] = []; private left: number; private call!: Call; private calls = 0; private order: CallKind[] = [];
  private pts = 0; private thrown = 0; private hits = 0; private firsts = 0; private run = 0; private bestRun = 0; private total = 0; private missMm: number[] = [];
  private balloon = { t: 0, pop: 0, x: 0, y: 0 }; private capA = 0; private capSpin = 0; private found: string[] = []; private t = 0; private msg = { s: '', c: '#fff', t: 0 }; private pulse = 0; private next = 0;
  private swayMm: number; private lungs: number; private magnet: number;

  constructor(private env: Env) {
    const m = env.mastery;
    this.left = DARTS + (m >= 20 ? 2 : 0);
    this.swayMm = 29 * (1 - m * 0.006 - (m >= 5 ? 0.17 : 0));
    this.lungs = 2.7 + m * 0.03 + (m >= 10 ? 1.1 : 0);
    this.magnet = m >= 15 ? 2.6 : 0;
    this.card = layer(126, 176, 3, paintQueen);
    env.seeded('call', () => this.newCall());
  }

  // ---------- Calls ----------
  private newCall() {
    const n = this.calls++, m = this.env.mastery;
    // A gentle opening, then a shuffled round of everything.
    let kind: CallKind = n === 0 ? 'single' : n === 1 ? 'balloon' : 'bull';
    if (n > 1) {
      if (!this.order.length) { this.order = ['treble', 'card', 'bull', 'balloon', 'double', 'treble', ...(m >= 5 ? (['cap'] as CallKind[]) : ['single'] as CallKind[])]; for (let i = this.order.length - 1; i > 0; i--) { const j = irand(0, i); [this.order[i], this.order[j]] = [this.order[j]!, this.order[i]!]; } if (n === 2) this.order.sort((p, q) => Number(p === 'treble' || p === 'double') - Number(q === 'treble' || q === 'double')); }
      kind = this.order.shift()!;
    }
    const num = kind === 'treble' ? pick([20, 20, 19, 18, 17]) : kind === 'double' ? pick([20, 16, 12, 6, 10]) : pick([20, 6, 11, 3, 14]);
    const text = { single: `Any ${num}`, treble: `Treble ${num}`, double: `Double ${num}`, bull: 'Bull', balloon: 'The balloon', card: 'The Queen', cap: 'The bottle cap' }[kind];
    const worth = { single: 6, treble: 12, double: 12, bull: 12, balloon: 7, card: 8, cap: 13 }[kind];
    this.call = { kind, num, text, worth, tries: 0, t: 0 }; this.pulse = 1; if (kind === 'balloon') { this.balloon.t = rand(0, 20); this.balloon.pop = 0; } if (kind === 'cap') this.capA = rand(0, TAU);
  }
  private balloonAt() { const t = this.balloon.t, w = this.prop.sx; return { x: Math.sin(t * 0.62) * Math.min(150, w), y: -10 + Math.sin(t * 0.9 + 1) * 62 + Math.sin(t * 2.1) * 6 }; }
  private capAt() { const a = Math.sin(this.capA) * 0.62, L = 150; return { x: Math.sin(a) * L, y: -118 + Math.cos(a) * L }; }
  /** Distance in mm from the edge of the called target. 0 or less is a hit. */
  private gap(x: number, y: number): number {
    const c = this.call, r = Math.hypot(x, y);
    if (c.kind === 'bull') return r - R_OUTER;
    if (c.kind === 'balloon') { const b = this.balloonAt(); return Math.hypot(x - b.x, (y - b.y) * 0.86) - 29; }
    if (c.kind === 'cap') { const b = this.capAt(); return Math.hypot(x - b.x, y - b.y) - 17; }
    if (c.kind === 'card') { const p = this.prop; return Math.max(Math.abs(x - p.cardX) - 31.5, Math.abs(y - p.cardY) - 44); }
    const mid = (NUM.indexOf(c.num) * 18 * Math.PI) / 180, a = Math.atan2(x, -y); let da = Math.abs(a - mid) % TAU; if (da > Math.PI) da = TAU - da;
    const [r0, r1] = c.kind === 'treble' ? [T_IN, T_OUT] : c.kind === 'double' ? [D_IN, D_OUT] : [R_OUTER, D_OUT];
    const side = (da - Math.PI / 20) * Math.max(r, 20), rad = Math.max(r0 - r, r - r1);
    return Math.max(side, rad) <= 0 ? Math.max(side, rad) : Math.hypot(Math.max(0, side), Math.max(0, rad));
  }
  private targetAt() {
    const c = this.call; if (c.kind === 'bull') return { x: 0, y: 0 }; if (c.kind === 'balloon') return this.balloonAt(); if (c.kind === 'cap') return this.capAt(); if (c.kind === 'card') return { x: this.prop.cardX, y: this.prop.cardY };
    const a = (NUM.indexOf(c.num) * 18 * Math.PI) / 180, r = c.kind === 'treble' ? 103 : c.kind === 'double' ? 166 : 134; return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
  }

  // ---------- Update ----------
  private S() { return this.s * this.zoom; }
  update(dt: number, time: number) {
    this.t = time; const { env } = this, { ptr } = env;
    this.call.t += dt; this.pulse *= Math.exp(-3 * dt); this.msg.t -= dt; this.cool -= dt; this.capA += dt * 1.55; this.capSpin *= Math.exp(-1.5 * dt); this.balloon.t += dt; if (this.balloon.pop > 0) this.balloon.pop += dt;
    for (const s of this.stuck) s.t += dt;
    // Holding steadies the hand and leans in. When the breath is gone, the shake comes back worse.
    if (this.hold) { this.holdT += dt; this.breath = Math.max(0, this.breath - dt / this.lungs); } else this.breath = Math.min(1, this.breath + dt / 1.1);
    const steady = this.hold ? smooth(this.holdT / 0.75) : 0, gone = this.hold && this.breath <= 0 ? Math.min(1.6, (this.holdT - this.lungs) * 0.8 + 0.25) : 0;
    this.amp += ((1 - steady * 0.63 + gone) - this.amp) * damp(9, dt);
    this.phase += dt * lerp(3, 2.5, steady) * (1 + gone * 0.6);
    const A = this.swayMm * this.amp; this.sway.x = Math.sin(this.phase) * A + noise(time * 1.3) * A * 0.12; this.sway.y = Math.sin(this.phase * 2) * A * 0.5 + noise(time * 1.1 + 40) * A * 0.12 + (gone ? noise(time * 11) * gone * 2.4 : 0);
    if (this.hold && this.breath < 0.3 && this.breath > 0 && Math.floor((this.breath + dt / this.lungs) * 20) !== Math.floor(this.breath * 20)) env.ctx.sfx.play('trackTick', { volume: 0.25, pitch: 0.7 });
    // Zoom about the hand, so the board never slides under the reticle.
    const want = this.hold ? (env.still ? 1.35 : 1.75) : 1, z0 = this.zoom; this.zoom += (want - this.zoom) * damp(this.hold ? 5 : 7, dt);
    const px = ptr.x, py = ptr.y;
    if (this.hold) { const k = this.zoom / z0; this.ox = px - this.cx - (px - this.cx - this.ox) * k; this.oy = py - this.cy - (py - this.cy - this.oy) * k; }
    else { const k = damp(7, dt); this.ox -= this.ox * k; this.oy -= this.oy * k; }
    this.hx = (px - this.cx - this.ox) / this.S(); this.hy = (py - this.cy - this.oy) / this.S();
    if (this.flight) { this.flight.t += dt; if (this.flight.t >= this.flight.dur) this.land(); }
    if (this.next > 0) { this.next -= dt; if (this.next <= 0) { if (this.stuck.length > 5) this.stuck.splice(0, this.stuck.length - 2); env.seeded('call', () => this.newCall()); } }
    if (env.playing && this.left <= 0 && !this.flight) env.endEarly(0.9);
  }
  down() { if (this.cool > 0 || this.flight || this.left <= 0) return; this.hold = true; this.holdT = 0; }
  up(cancelled: boolean) {
    if (!this.hold) return; this.hold = false; if (cancelled) return;
    this.left--; this.thrown++; this.cool = 0.42;
    const x = this.hx + this.sway.x, y = this.hy + this.sway.y, u = this.v.u;
    this.flight = { x, y, t: 0, dur: 0.15, sx: this.env.ptr.x + 90 * u, sy: this.v.h + 60 * u };
    this.env.ctx.sfx.play('whoosh', { pitch: 1.5, volume: 0.5 });
  }
  private land() {
    const f = this.flight!, { env } = this, c = this.call; this.flight = null; let { x, y } = f, gap = this.gap(x, y);
    if (gap > 0 && gap <= this.magnet && c.kind !== 'balloon' && c.kind !== 'cap') { const t = this.targetAt(), d = Math.hypot(t.x - x, t.y - y) || 1; for (let i = 0; i < 12 && gap > -0.4; i++) { x += ((t.x - x) / d) * 0.6; y += ((t.y - y) / d) * 0.6; gap = this.gap(x, y); } }
    const S = this.S(), sx = this.cx + this.ox + x * S, sy = this.cy + this.oy + y * S, hit = gap <= 0, live = this.next <= 0, sc = scoreAt(x, y);
    const flies = c.kind === 'balloon' || c.kind === 'cap', bull = c.kind === 'bull' && sc.ring === 'bull', heart = c.kind === 'card' && hit && Math.hypot(x - this.prop.cardX, y - this.prop.cardY) < 13;
    if (!(hit && flies && live)) { this.stuck.push({ x, y, a: rand(-0.16, 0.16), t: 0, cap: false }); this.total += sc.points; }
    env.ctx.sfx.play('dart', { pitch: rand(0.94, 1.06), pan: clamp((sx / this.v.w) * 2 - 1, -1, 1) }); env.shake(2.5);
    env.fx.burst(sx, sy, env.still ? 3 : 7, 90, 0.4, 1.8, ['#e8d6ac', '#b99a66'], 0, 260);
    this.missMm.push(Math.max(0, gap)); if (!live) return;
    c.tries++;
    if (hit) {
      const first = c.tries === 1, got = c.worth * [1, 0.5, 0.28][c.tries - 1]! * (bull || heart ? 1.3 : 1);
      this.pts += got; this.hits++; if (first) { this.firsts++; this.run++; this.bestRun = Math.max(this.bestRun, this.run); this.pts += Math.min(4, this.run - 1) * 0.8; } else this.run = 0;
      const word = bull ? 'Bullseye' : heart ? 'Right in the heart' : c.kind === 'balloon' ? 'Pop' : first ? pick(['Lovely', 'Clean', 'Very tidy', 'Like butter']) : c.tries === 2 ? 'Got it' : 'Eventually';
      env.floats.add(sx, sy - 34, word, C.mustard, 26, 1.1); env.ctx.sfx.play(bull || heart ? 'bull' : 'plink', { pitch: 1 + Math.min(8, this.run) * 0.07 });
      if (c.kind === 'balloon') { this.balloon.pop = 0.001; env.ctx.sfx.play('pop'); env.fx.burst(sx, sy, env.still ? 8 : 26, 420, 0.8, 7, [C.tomato, '#ff7a62', '#b32416'], 2, 380, 2); }
      if (c.kind === 'cap') { this.capSpin = 1; env.fx.burst(sx, sy, 14, 300, 0.5, 2.6, [C.mustard, C.white], 1); }
      this.next = c.kind === 'balloon' ? 0.55 : 0.6; this.trophy(c.kind, bull, first, c.num);
    } else {
      env.ctx.sfx.play('miss', { volume: 0.4 }); this.run = 0; const near = gap < 7;
      // Close misses keep a small part of the points: precision is a slope, not a cliff.
      if (gap < 20) this.pts += c.worth * 0.16 * (1 - gap / 20);
      const said = flies ? 'Just missed' : sc.ring === 'none' ? (c.kind === 'card' ? 'Off the card' : 'In the wall') : sc.ring === 'bull' ? 'Bull' : sc.ring === 'outer' ? 'Outer bull' : `${sc.ring === 'single' ? '' : sc.ring === 'treble' ? 'Treble ' : 'Double '}${sc.num}`;
      env.floats.add(sx, sy - 30, near ? `${said}, so close` : said, C.white, 18, 1);
      if (c.tries >= 3) this.next = 0.7;
    }
    if (this.left <= 0) this.next = 0;
  }
  private trophy(kind: CallKind, bull: boolean, first: boolean, num: number) {
    const m = this.env.mastery; if (this.env.ctx.practice) return;
    const give = (id: string, p: number) => { if (canDrop(id, m) && !this.found.includes(id) && chance(p)) this.found.push(id); };
    if (this.hits === 4) give('dart-beermat', 0.75);
    if (kind === 'balloon') give('dart-balloon', 0.45);
    if (kind === 'card') give('dart-queen', 0.32);
    if (kind === 'treble' && num === 20) give('dart-tankard', 0.4);
    if (this.run === 4) give('dart-ferret', 0.35);
    if (bull && first && this.run >= 3) give('dart-chalk', 0.16);
  }

  // ---------- Painting ----------
  resize(v: View) {
    this.v = v; const wide = v.w > v.h * 1.05;
    // The board is as big as the room allows; the card hangs beside it, or below it on a phone.
    this.s = wide ? Math.min((v.h - 98) / (R_BOARD * 2 + 12), (v.w - 40) / 820) : Math.min((v.w - 18) / (R_BOARD * 2), (v.h - 250) / 590);
    this.cx = v.w / 2 + (wide ? -34 * this.s : 0); this.cy = wide ? 80 + R_BOARD * this.s + (v.h - 98 - (R_BOARD * 2 + 12) * this.s) * 0.4 : 92 + R_BOARD * this.s + (v.h - 92 - 590 * this.s) * 0.2;
    this.prop = wide ? { sx: 150, cardX: 310, cardY: -28 } : { sx: 120, cardX: 92, cardY: 292 };
    const res = Math.min(2200, R_BOARD * 2 * this.s * v.dpr * (this.env.low ? 1.2 : 1.75)) / (R_BOARD * 2);
    freeCanvas(this.wall, this.board, this.vig);
    this.board = layer(R_BOARD * 2, R_BOARD * 2, res, (g) => { g.translate(R_BOARD, R_BOARD); paintBoard(g); });
    this.wall = layer(v.w, v.h, v.dpr * (this.env.low ? 1 : 1.25), (g) => this.paintWall(g, wide));
    this.vig = layer(v.w, v.h, 0.25, (g) => { g.fillStyle = rgrad(g, this.cx, this.cy - 40 * this.s, R_BOARD * this.s * 0.75, Math.max(v.w, v.h) * 0.78, [0, 'rgba(24,8,4,0)'], [0.45, 'rgba(24,8,4,.3)'], [1, 'rgba(14,5,6,.86)']); g.fillRect(0, 0, v.w, v.h); });
  }
  private paintWall(g: G, wide: boolean) {
    const { w, h } = this.v, s = this.s, q = mulberry(8), { cx, cy } = this;
    // Green wallpaper above, wainscot below.
    const rail = wide ? h * 0.86 : cy + R_BOARD * s + 176 * s;
    g.fillStyle = '#23574a'; g.fillRect(0, 0, w, h);
    const step = 46 * s; for (let y = 0, r = 0; y < rail + step; y += step * 0.86, r++) for (let x = r % 2 ? 0 : step / 2; x < w + step; x += step) {
      g.fillStyle = 'rgba(20,62,52,.75)'; oval(g, x, y, step * 0.17, step * 0.33); g.fillStyle = 'rgba(170,196,130,.13)'; oval(g, x, y - step * 0.05, step * 0.09, step * 0.22); for (const k of [-1, 1]) oval(g, x + k * step * 0.2, y + step * 0.18, step * 0.05, step * 0.16, k * 0.7);
    }
    g.fillStyle = '#6b3a20'; g.fillRect(0, rail, w, h - rail); const pw = 108 * s; for (let x = -pw * 0.3; x < w; x += pw) { const col = mix('#5f311a', '#7f4a28', q()); g.fillStyle = col; g.fillRect(x, rail, pw - 3 * s, h); g.strokeStyle = 'rgba(40,16,8,.4)'; g.lineWidth = 1.4 * s; for (let i = 0; i < 6; i++) { const gx = x + pw * (0.1 + i * 0.15); g.beginPath(); g.moveTo(gx, rail); g.bezierCurveTo(gx + 6 * s * noise(i + x), rail + 60 * s, gx - 7 * s * noise(i * 3 + x), rail + 130 * s, gx, h); g.stroke(); } g.fillStyle = 'rgba(255,210,150,.16)'; g.fillRect(x, rail, 2.4 * s, h); }
    g.fillStyle = vgrad(g, rail - 13 * s, rail + 11 * s, [0, '#c98b53'], [0.3, '#8f5630'], [1, '#4b2513']); g.fillRect(0, rail - 13 * s, w, 24 * s);
    // Warm pool of light from the lamp.
    g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = rgrad(g, cx, cy - 120 * s, 0, 560 * s, [0, 'rgba(255,190,100,.44)'], [0.5, 'rgba(255,164,80,.17)'], [1, 'rgba(255,150,70,0)']); g.fillRect(0, 0, w, h); g.restore();
    const frame = (x: number, y: number, fw: number, fh: number, rot: number, paint: () => void) => { g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = 'rgba(8,20,16,.5)'; g.fillRect(-fw / 2 + 5 * s, -fh / 2 + 9 * s, fw, fh); g.fillStyle = vgrad(g, -fh / 2, fh / 2, [0, '#d9a441'], [0.5, '#8f6320'], [1, '#c08a34']); g.fillRect(-fw / 2, -fh / 2, fw, fh); g.fillStyle = '#efe2c2'; g.fillRect(-fw / 2 + 8 * s, -fh / 2 + 8 * s, fw - 16 * s, fh - 16 * s); g.beginPath(); g.rect(-fw / 2 + 14 * s, -fh / 2 + 14 * s, fw - 28 * s, fh - 28 * s); g.clip(); paint(); g.restore(); };
    if (wide) {
      const lx = cx - 372 * s;
      if (lx > -40) {
        frame(lx, cy - 118 * s, 170 * s, 132 * s, -0.025, () => { g.fillStyle = '#9fd0e0'; g.fillRect(-99, -99 * s, 300 * s, 200 * s); g.fillStyle = '#9fd0e0'; g.fillRect(-90 * s, -70 * s, 180 * s, 140 * s); g.fillStyle = C.lawn; g.fillRect(-90 * s, 12 * s, 180 * s, 60 * s); g.fillStyle = '#b98a55'; g.fillRect(-90 * s, 2 * s, 180 * s, 7 * s); for (let i = -2; i < 3; i++) g.fillRect(i * 34 * s, -2 * s, 6 * s, 34 * s); for (const [i, c] of [[-1.5, C.tomato], [0.4, C.mustard], [1.6, C.lift]] as const) { g.fillStyle = c; rr(g, i * 34 * s, -16 * s, 13 * s, 18 * s, 2 * s); g.fill(); } });
        frame(lx + 8 * s, cy + 44 * s, 118 * s, 142 * s, 0.03, () => { g.fillStyle = '#5a6f5c'; g.fillRect(-70 * s, -80 * s, 140 * s, 160 * s); g.fillStyle = '#8b7a66'; oval(g, 0, 50 * s, 40 * s, 36 * s); g.fillStyle = '#e9dcc6'; oval(g, 0, 6 * s, 20 * s, 27 * s); g.fillStyle = '#7a614a'; oval(g, 0, -8 * s, 17 * s, 11 * s); g.fillStyle = '#1a1a1a'; disc(g, -7 * s, -7 * s, 2.8 * s); disc(g, 7 * s, -7 * s, 2.8 * s); disc(g, 0, 9 * s, 3.5 * s); g.fillStyle = '#7a614a'; disc(g, -15 * s, -20 * s, 7 * s); disc(g, 15 * s, -20 * s, 7 * s); g.fillStyle = '#c0a437'; oval(g, 0, 42 * s, 9 * s, 9 * s); });
      }
    }
    // Tally shelf with tins and a tankard, where there is wall to spare.
    const shelfY = wide ? cy + 192 * s : cy + 318 * s, shelfX = wide ? cx + 310 * s : cx - 112 * s, sw = 176 * s;
    g.fillStyle = 'rgba(8,20,16,.45)'; g.fillRect(shelfX - sw / 2 + 6 * s, shelfY + 13 * s, sw, 9 * s); g.fillStyle = vgrad(g, shelfY, shelfY + 13 * s, [0, '#c98b53'], [1, '#6b3a20']); g.fillRect(shelfX - sw / 2, shelfY, sw, 13 * s);
    const tin = (x: number, c: string) => { const l = g.createLinearGradient(x - 14 * s, 0, x + 14 * s, 0); l.addColorStop(0, '#7d8890'); l.addColorStop(0.35, '#eef2f2'); l.addColorStop(1, '#6d777e'); g.fillStyle = l; rr(g, x - 14 * s, shelfY - 40 * s, 28 * s, 40 * s, 2 * s); g.fill(); g.fillStyle = c; g.fillRect(x - 14 * s, shelfY - 31 * s, 28 * s, 22 * s); g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(x - 7 * s, shelfY - 31 * s, 5 * s, 22 * s); };
    tin(shelfX - 58 * s, C.tomato); tin(shelfX - 24 * s, C.cobalt); g.fillStyle = 'rgba(247,175,50,.92)'; rr(g, shelfX + 22 * s, shelfY - 48 * s, 34 * s, 48 * s, 5 * s); g.fill(); g.fillStyle = '#fff6de'; rr(g, shelfX + 20 * s, shelfY - 56 * s, 38 * s, 14 * s, 7 * s); g.fill(); g.strokeStyle = 'rgba(255,236,190,.8)'; g.lineWidth = 5 * s; g.beginPath(); g.arc(shelfX + 58 * s, shelfY - 24 * s, 11 * s, -1.4, 1.4); g.stroke(); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(shelfX + 27 * s, shelfY - 40 * s, 5 * s, 34 * s);
    // Cork surround and the board's shadow on the wall.
    g.fillStyle = 'rgba(6,16,13,.5)'; disc(g, cx + 7 * s, cy + 17 * s, (R_BOARD + 13) * s); g.fillStyle = 'rgba(6,16,13,.32)'; disc(g, cx + 11 * s, cy + 27 * s, (R_BOARD + 19) * s);
  }

  draw(g: G) {
    const { v, env } = this, { w, h } = v, S = this.S(), X = this.cx + this.ox, Y = this.cy + this.oy, u = v.u;
    // Wall moves with the camera; beyond its edge there is only shadow.
    g.fillStyle = '#160a08'; g.fillRect(0, 0, w, h); g.drawImage(this.wall!, X - this.cx * this.zoom, Y - this.cy * this.zoom, w * this.zoom, h * this.zoom);
    g.save(); g.translate(X, Y); g.scale(S, S); g.drawImage(this.board!, -R_BOARD, -R_BOARD, R_BOARD * 2, R_BOARD * 2);
    this.drawTargets(g); for (const s of this.stuck) drawDart(g, s.x, s.y, s.a + Math.sin(s.t * 60) * 0.07 * Math.exp(-s.t * 9), 1);
    this.drawFlying(g); g.restore();
    if (this.flight) { const f = this.flight, k = clamp(f.t / f.dur), x = lerp(f.sx, X + f.x * S, k), y = lerp(f.sy, Y + f.y * S, k) - Math.sin(k * Math.PI) * 26 * u; g.save(); g.translate(x, y); const z = lerp(4.6, 1, Math.sqrt(k)) * S; g.scale(z, z); drawDart(g, 0, 0, lerp(-0.5, 0, k), 1); g.restore(); }
    // The lamp, then the dark corners of the room.
    const lampY = Y - (R_BOARD + 34) * S; g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = rgrad(g, X, Y - 150 * S, 0, 330 * S, [0, 'rgba(255,214,140,.17)'], [1, 'rgba(255,190,110,0)']); g.fillRect(0, 0, w, h); g.restore();
    if (lampY > -20) { g.fillStyle = LAMP; oval(g, X, lampY, 62 * S, 6 * S); g.fillStyle = vgrad(g, lampY - 26 * S, lampY, [0, '#e5b658'], [1, '#9a6a24']); g.beginPath(); g.moveTo(X - 66 * S, lampY); g.quadraticCurveTo(X - 52 * S, lampY - 28 * S, X, lampY - 29 * S); g.quadraticCurveTo(X + 52 * S, lampY - 28 * S, X + 66 * S, lampY); g.fill(); }
    g.drawImage(this.vig!, 0, 0, w, h);
    env.fx.draw(g); this.drawHand(g); this.drawSlate(g);
  }
  private glow(g: G, path: () => void) {
    const a = 0.55 + 0.45 * Math.sin(this.t * 3.4), k = this.env.still ? 0.8 : a, S = this.S(); path(); g.fillStyle = `rgba(255,236,150,${(0.16 + 0.24 * k + this.pulse * 0.3).toFixed(3)})`; g.fill(); g.strokeStyle = 'rgba(40,20,6,.55)'; g.lineWidth = 6 / S; g.stroke(); g.strokeStyle = `rgba(255,240,170,${(0.75 + 0.25 * k).toFixed(3)})`; g.lineWidth = 3 / S; g.stroke();
  }
  private drawTargets(g: G) {
    const c = this.call, p = this.prop, on = this.next <= 0 && this.left >= 0;
    // The Queen is always pinned up; she glows when called.
    g.save(); g.translate(p.cardX, p.cardY); g.rotate(0.03); g.fillStyle = 'rgba(6,16,13,.45)'; rr(g, -29, -39, 63, 88, 5); g.fill(); g.drawImage(this.card, -31.5, -44, 63, 88); g.fillStyle = C.tomato; disc(g, 0, -39, 4); g.fillStyle = 'rgba(255,255,255,.7)'; disc(g, -1.2, -40.2, 1.3); if (c.kind === 'card' && on) this.glow(g, () => rr(g, -33, -45.5, 66, 91, 5)); g.restore();
    if (!on) return;
    if (c.kind === 'bull') this.glow(g, () => { g.beginPath(); g.arc(0, 0, R_OUTER, 0, TAU); });
    else if (c.kind === 'treble' || c.kind === 'double' || c.kind === 'single') {
      const i = NUM.indexOf(c.num), a = ((i * 18 - 90) * Math.PI) / 180, d = Math.PI / 20, [r0, r1] = c.kind === 'treble' ? [T_IN, T_OUT] : c.kind === 'double' ? [D_IN, D_OUT] : [R_OUTER, D_OUT]; this.glow(g, () => { g.beginPath(); g.arc(0, 0, r1, a - d, a + d); g.arc(0, 0, r0, a + d, a - d, true); g.closePath(); });
    }
  }
  private drawFlying(g: G) {
    const c = this.call, S = this.S();
    if (c.kind === 'balloon' && !this.balloon.pop) {
      const b = this.balloonAt(), inT = smooth(c.t / 0.5), y = b.y + (1 - inT) * 240, tilt = Math.cos(this.balloon.t * 0.62) * 0.09; g.fillStyle = 'rgba(10,8,8,.28)'; oval(g, b.x + 16, y + 22, 28, 32);
      g.strokeStyle = 'rgba(255,246,224,.8)'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(b.x, y + 34); for (let i = 1; i < 9; i++) g.lineTo(b.x + Math.sin(this.t * 2.4 + i * 0.8) * i * 1.3, y + 34 + i * 12); g.stroke();
      g.save(); g.translate(b.x, y); g.rotate(tilt); g.fillStyle = rgrad(g, -10, -13, 2, 48, [0, '#ff9d88'], [0.35, C.tomato], [1, '#96200f']); oval(g, 0, 0, 29, 33.7); g.beginPath(); g.moveTo(0, 32); g.lineTo(-5, 39); g.lineTo(5, 39); g.fill(); g.fillStyle = 'rgba(255,255,255,.7)'; oval(g, -11, -15, 5, 9, 0.5); g.strokeStyle = 'rgba(255,240,170,.9)'; g.lineWidth = 2.5 / S; g.beginPath(); g.ellipse(0, 0, 29, 33.7, 0, 0, TAU); g.stroke(); g.restore();
    }
    if (c.kind === 'cap') {
      const b = this.capAt(), top = -118; g.strokeStyle = 'rgba(255,246,224,.9)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, top); g.lineTo(b.x, b.y); g.stroke(); g.fillStyle = '#8f979c'; disc(g, 0, top, 4); g.fillStyle = 'rgba(10,8,8,.3)'; disc(g, b.x + 7, b.y + 9, 14);
      g.save(); g.translate(b.x, b.y); g.scale(1.214 * (this.capSpin > 0.05 ? Math.cos(this.t * 26) : 1), 1.214); g.fillStyle = '#b98717'; g.beginPath(); for (let i = 0; i < 42; i++) { const a = (i / 42) * TAU, r = i % 2 ? 14 : 12.6; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.fillStyle = rgrad(g, -4, -5, 1, 14, [0, '#ffe9a6'], [0.5, C.mustard], [1, '#cf9417']); disc(g, 0, 0, 10.8); g.fillStyle = C.cobalt; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i / 10) * TAU, r = i % 2 ? 2.8 : 6.6; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); g.restore();
    }
  }
  private drawHand(g: G) {
    const { env } = this, { ptr } = env, S = this.S(), u = Math.max(1, this.v.u), x = ptr.x + this.sway.x * S, y = ptr.y + this.sway.y * S;
    if ((ptr.touch && !ptr.down) || (!env.playing && env.left <= 0)) return;
    if (!this.flight && this.left > 0) {
      // The figure of eight the hand is about to trace, with the hand on it.
      const A = this.swayMm * this.amp * S; g.lineWidth = 4; g.strokeStyle = 'rgba(20,8,4,.4)'; for (let p = 0; p < 2; p++) { g.beginPath(); for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU; g.lineTo(ptr.x + Math.sin(a) * A, ptr.y + Math.sin(a * 2) * A * 0.5); } g.stroke(); g.lineWidth = 1.8; g.strokeStyle = `rgba(255,246,224,${this.hold ? 0.7 : 0.45})`; }
    }
    reticle(g, env, x, y, 0, this.cool > 0 ? 'rgba(251,250,243,.5)' : undefined);
    // Breath ring round the hand.
    if (this.hold || this.breath < 0.98) { const r = 27 * u, b = this.breath; g.lineCap = 'round'; g.strokeStyle = 'rgba(20,8,4,.5)'; g.lineWidth = 8; g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); g.strokeStyle = b > 0.35 ? '#bfe6f5' : b > 0 ? C.mustard : C.tomato; g.lineWidth = 4.5; g.beginPath(); g.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.max(0.001, b)); g.stroke(); if (b <= 0) label(g, 'Out of breath', x, y + r + 20, body(14, 700), '#ff9d88'); }
    else if (this.thrown < 2 && env.playing) { const t = 'Hold to steady, release to throw'; g.font = body(15, 700); g.lineWidth = 5; g.lineJoin = 'round'; g.strokeStyle = 'rgba(20,8,4,.75)'; g.textAlign = 'center'; g.textBaseline = 'middle'; const hw = g.measureText(t).width / 2 + 10, tx = clamp(ptr.x, hw, this.v.w - hw), ty = ptr.y + this.swayMm * S * 0.6 + 34; g.strokeText(t, tx, ty); g.fillStyle = C.white; g.fillText(t, tx, ty); }
  }
  /** Chalk slate with the call, and the darts still in hand. */
  private drawSlate(g: G) {
    const { w, h } = this.v, wide = w > h * 1.05, room = this.cx - R_BOARD * this.s - 28, sw = wide ? clamp(room, 132, 226) : Math.min(w - 20, 330), sh = wide ? 122 : 78, x = wide ? 12 : (w - sw) / 2, y = wide ? h - sh - (this.env.ctx.practice ? 46 : 18) : h - sh - (this.env.ctx.practice ? 42 : 12), c = this.call;
    g.fillStyle = 'rgba(10,4,2,.5)'; rr(g, x + 3, y + 5, sw, sh, 8); g.fill(); g.fillStyle = vgrad(g, y, y + sh, [0, '#b97a45'], [1, '#6b3a20']); rr(g, x, y, sw, sh, 8); g.fill(); g.fillStyle = '#26302f'; rr(g, x + 7, y + 7, sw - 14, sh - 14, 4); g.fill(); g.fillStyle = 'rgba(230,240,236,.05)'; oval(g, x + sw * 0.6, y + sh * 0.5, sw * 0.34, sh * 0.26, -0.12);
    const tx = wide ? x + sw / 2 : x + 20, al = wide ? 'center' : 'left', p = this.env.still ? 0 : this.pulse; label(g, this.left > 0 || this.next > 0 ? 'Aim for' : 'Board closed', tx, y + (wide ? 25 : 23), body(14, 600), 'rgba(236,240,232,.78)', al); let px = 25; g.font = sign(px); while (px > 14 && g.measureText(c.text).width > (wide ? sw - 30 : sw * 0.62)) g.font = sign(--px); label(g, c.text, tx, y + (wide ? 53 : 50), sign(px * (1 + p * 0.14)), '#fff3c4', al);
    // Tries used on this call, chalked up.
    for (let i = 0; i < 3; i++) { const dx = wide ? tx - 26 + i * 26 : x + sw - 92 + i * 22, dy = wide ? y + 79 : y + 26; g.strokeStyle = 'rgba(236,240,232,.7)'; g.lineWidth = 2; g.beginPath(); g.arc(dx, dy, 6, 0, TAU); g.stroke(); if (i < c.tries) { g.beginPath(); g.moveTo(dx - 5, dy - 5); g.lineTo(dx + 5, dy + 5); g.moveTo(dx + 5, dy - 5); g.lineTo(dx - 5, dy + 5); g.stroke(); } }
    label(g, `${this.left} darts left`, wide ? tx : x + sw - 20, wide ? y + 101 : y + 52, body(14, 700), this.left <= 3 ? C.mustard : 'rgba(236,240,232,.9)', wide ? 'center' : 'right');
  }

  hud() { return { left: { value: String(this.hits), label: 'targets' }, right: { value: this.run > 1 ? `×${this.run}` : 'none', label: 'streak' } }; }
  points() { return this.pts * 10; }
  result() {
    const near = this.missMm.length ? this.missMm.reduce((a, b) => a + b, 0) / this.missMm.length : 0;
    return {
      score: Math.round(curve(this.pts, 108, 1.8)), headline: this.hits ? `${this.hits} targets with ${this.thrown} darts` : this.thrown ? 'The wall took most of it' : 'The darts were never in danger',
      stats: [{ label: 'First dart', value: String(this.firsts) }, { label: 'Best streak', value: String(this.bestRun) }, { label: 'Average miss', value: this.thrown ? `${near.toFixed(1)} mm` : 'None' }, { label: 'Board total', value: String(this.total) }],
      found: this.found,
    };
  }
  probe() { const t = this.targetAt(), k = this.capA, bt = this.balloon.t; this.capA += 0.0248; this.balloon.t += 0.016; const n = this.targetAt(); this.capA = k; this.balloon.t = bt; const S = this.S(); return { S, hold: this.hold, holdT: this.holdT, breath: this.breath, ready: this.cool <= 0 && !this.flight && this.next <= 0 && this.left > 0, tx: this.cx + this.ox + t.x * S, ty: this.cy + this.oy + t.y * S, vx: ((n.x - t.x) / 0.016) * S, vy: ((n.y - t.y) / 0.016) * S, ax: this.env.ptr.x + this.sway.x * S, ay: this.env.ptr.y + this.sway.y * S, gap: this.gap(this.hx + this.sway.x, this.hy + this.sway.y), kind: this.call.kind }; }
  dispose() { freeCanvas(this.wall, this.board, this.card, this.vig); }
}

/** A real bristle board: regulation geometry, wire, numbers, a little wear. */
function paintBoard(g: G) {
  const q = mulberry(12), d = Math.PI / 20;
  g.fillStyle = '#0f0f12'; disc(g, 0, 0, R_BOARD); g.fillStyle = rgrad(g, -60, -110, 20, 300, [0, 'rgba(110,104,100,.45)'], [1, 'rgba(0,0,0,0)']); disc(g, 0, 0, R_BOARD); g.strokeStyle = '#2f2c2c'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, R_BOARD - 2.5, 0, TAU); g.stroke();
  const seg = (r0: number, r1: number, i: number, c: string) => { const a = ((i * 18 - 90) * Math.PI) / 180; g.fillStyle = c; g.beginPath(); g.arc(0, 0, r1, a - d, a + d); g.arc(0, 0, r0, a + d, a - d, true); g.fill(); };
  for (let i = 0; i < 20; i++) { const dark = i % 2 === 0, c = dark ? '#1b1a1c' : '#ead9b2', r = dark ? '#c4301f' : '#1f7a45'; seg(R_OUTER, T_IN, i, c); seg(T_OUT, D_IN, i, c); seg(T_IN, T_OUT, i, r); seg(D_IN, D_OUT, i, r); }
  g.fillStyle = '#1f7a45'; disc(g, 0, 0, R_OUTER); g.fillStyle = '#c4301f'; disc(g, 0, 0, R_BULL);
  // Sisal: thousands of tiny bristle ends, and old holes where people aim.
  for (let i = 0; i < 9000; i++) { const a = q() * TAU, r = Math.sqrt(q()) * D_OUT; g.fillStyle = i % 2 ? 'rgba(255,244,214,.085)' : 'rgba(0,0,0,.11)'; g.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1.3, 1.3); }
  for (let i = 0; i < 260; i++) { const t = i % 3, a = t ? (q() - 0.5) * 0.36 - Math.PI / 2 : q() * TAU, r = t ? 103 + (q() + q() - 1) * 26 : q() * 40; g.fillStyle = 'rgba(0,0,0,.42)'; disc(g, Math.cos(a) * r, Math.sin(a) * r, 0.7); }
  for (const [o, c, wd] of [[0.55, 'rgba(0,0,0,.5)', 1.5], [0, '#c9ced0', 0.95]] as const) { g.strokeStyle = c; g.lineWidth = wd; for (const r of [R_BULL, R_OUTER, T_IN, T_OUT, D_IN, D_OUT]) { g.beginPath(); g.arc(o, o, r, 0, TAU); g.stroke(); } for (let i = 0; i < 20; i++) { const a = ((i * 18 - 81) * Math.PI) / 180; g.beginPath(); g.moveTo(Math.cos(a) * R_OUTER + o, Math.sin(a) * R_OUTER + o); g.lineTo(Math.cos(a) * (D_OUT + 7) + o, Math.sin(a) * (D_OUT + 7) + o); g.stroke(); } }
  g.strokeStyle = 'rgba(190,196,198,.6)'; g.lineWidth = 1.6; g.beginPath(); g.arc(0, 0, 212, 0, TAU); g.stroke();
  for (let i = 0; i < 20; i++) { const a = ((i * 18 - 90) * Math.PI) / 180, x = Math.cos(a) * 194, y = Math.sin(a) * 194; g.font = '400 24px "Bowlby One","Arial Black",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(0,0,0,.7)'; g.fillText(String(NUM[i]), x + 1.4, y + 3); g.fillStyle = '#e4e8e8'; g.fillText(String(NUM[i]), x, y + 1.4); }
  g.fillStyle = rgrad(g, -70, -140, 20, 380, [0, 'rgba(255,220,150,.2)'], [0.5, 'rgba(255,200,120,.03)'], [1, 'rgba(20,6,2,.42)']); disc(g, 0, 0, R_BOARD);
}
/** A dart seen from behind and slightly right, point at (x, y), in mm. */
function drawDart(g: G, x: number, y: number, rot: number, k: number) {
  g.save(); g.translate(x, y); g.fillStyle = 'rgba(0,0,0,.32)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(33, 27); g.lineTo(27, 34); g.fill(); g.rotate(rot); g.scale(k, k); g.lineCap = 'round';
  g.strokeStyle = '#d7dcde'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, 0); g.lineTo(4.5, 6); g.stroke();
  const l = g.createLinearGradient(3, 12, 13, 5); l.addColorStop(0, '#7a5312'); l.addColorStop(0.5, '#ffe7a0'); l.addColorStop(1, '#a87620'); g.strokeStyle = l; g.lineWidth = 6.2; g.beginPath(); g.moveTo(5.5, 7.5); g.lineTo(13, 17.5); g.stroke(); g.strokeStyle = 'rgba(70,40,6,.55)'; g.lineWidth = 0.9; for (let i = 0; i < 5; i++) { const t = i / 4, bx = lerp(6, 12.4, t), by = lerp(8.4, 16.8, t); g.beginPath(); g.moveTo(bx - 2.6, by + 1.9); g.lineTo(bx + 2.6, by - 1.9); g.stroke(); }
  g.strokeStyle = C.deep; g.lineWidth = 3; g.beginPath(); g.moveTo(14.5, 19.5); g.lineTo(20, 27); g.stroke();
  g.translate(23, 31); g.rotate(0.64); for (let i = 0; i < 4; i++) { g.save(); g.rotate((i * Math.PI) / 2 + 0.5); g.fillStyle = i % 2 ? C.tomato : '#b32c1b'; g.beginPath(); g.moveTo(-1.2, 0); g.lineTo(-7, -8); g.quadraticCurveTo(-5, -15.5, 0, -16.5); g.lineTo(1.2, 0); g.fill(); g.fillStyle = C.white; g.fillRect(-4.6, -11, 3.6, 2.4); g.restore(); } g.fillStyle = '#2b2f38'; disc(g, 0, 0, 1.9); g.restore();
}
function heartPath(g: G, x: number, y: number, r: number) { g.beginPath(); g.moveTo(x, y + r); g.bezierCurveTo(x - r * 1.7, y - r * 0.1, x - r * 0.9, y - r * 1.25, x, y - r * 0.38); g.bezierCurveTo(x + r * 0.9, y - r * 1.25, x + r * 1.7, y - r * 0.1, x, y + r); g.fill(); }
/** The Queen of Hearts, 126 by 176. The heart in the middle is worth extra. */
function paintQueen(g: G) {
  g.fillStyle = C.white; rr(g, 0, 0, 126, 176, 10); g.fill(); g.strokeStyle = 'rgba(80,50,30,.35)'; g.lineWidth = 1.5; rr(g, 1, 1, 124, 174, 9); g.stroke(); g.fillStyle = '#f6e6c4'; rr(g, 23, 14, 80, 148, 5); g.fill(); g.strokeStyle = C.cobalt; g.lineWidth = 2; rr(g, 23, 14, 80, 148, 5); g.stroke();
  for (let i = 0; i < 2; i++) {
    g.save(); if (i) { g.translate(126, 176); g.rotate(Math.PI); } label(g, 'Q', 12, 20, sign(19), C.tomato); g.fillStyle = C.tomato; heartPath(g, 12, 38, 7);
    g.save(); g.beginPath(); g.rect(24, 15, 78, 73); g.clip(); g.fillStyle = C.tomato; g.beginPath(); g.moveTo(24, 90); g.lineTo(34, 62); g.lineTo(92, 62); g.lineTo(102, 90); g.fill(); g.fillStyle = C.mustard; for (let k = 0; k < 5; k++) disc(g, 38 + k * 12.5, 70, 2.6); g.fillStyle = '#7a4a22'; oval(g, 63, 45, 20, 22); g.fillStyle = '#f3cfa8'; oval(g, 63, 46, 13, 16); g.fillRect(58, 58, 10, 9); g.fillStyle = C.mustard; g.beginPath(); g.moveTo(45, 32); g.lineTo(43, 17); g.lineTo(53, 25); g.lineTo(63, 15); g.lineTo(73, 25); g.lineTo(83, 17); g.lineTo(81, 32); g.fill(); g.fillStyle = C.cobalt; for (const x of [52, 63, 74]) disc(g, x, 28.5, 2); g.fillStyle = C.ink; disc(g, 58, 44, 1.6); disc(g, 68, 44, 1.6); g.strokeStyle = '#b3402c'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(59, 54); g.lineTo(67, 53); g.stroke(); g.strokeStyle = C.ink; g.lineWidth = 1.3; g.beginPath(); g.moveTo(55, 40); g.lineTo(61, 41.4); g.moveTo(71, 40); g.lineTo(65, 41.4); g.stroke(); g.restore(); g.restore();
  }
  g.fillStyle = C.white; disc(g, 63, 88, 24); g.strokeStyle = C.cobalt; g.lineWidth = 2; g.beginPath(); g.arc(63, 88, 24, 0, TAU); g.stroke(); g.fillStyle = C.tomato; heartPath(g, 63, 88, 14);
}

export const darts: QuestModule = {
  id: 'darts',
  mount: (host, ctx) => mountGame(host, ctx, {
    title: 'Darts', seconds: SECONDS, touchLift: 84,
    line: 'Your hand drifts in a figure of eight. Hold to steady it, release to throw at the called target.',
    toys: ['tungsten darts', 'deep lungs', 'magnetic tips', 'two spare darts'],
  }, (env) => new Darts(env)),
};
