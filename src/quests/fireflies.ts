import type { QuestModule } from '../core/types';
import { C, type G, alpha, body, disc, freeCanvas, glowSprite, label, layer, mix, oval, plate, rgrad, rr, sign, vgrad } from './lib/draw';
import { type Env, type Game, type View, mountGame, reticle } from './lib/stage';
import { TAU, chance, clamp, collectible, curve, damp, inv, irand, lerp, mulberry, noise, rand, rollDrop, smooth } from './lib/util';

/** Positions are 0..1 of the stage. Time is counted in beats, so the light has a pulse you can learn. */
const HUES = ['#ffd75a', '#7dffa0', '#7fc4ff', '#ff9be0'];
const WASP = '#ff5a2a';
type Kind = 'fly' | 'wasp' | 'named';
interface Fly {
  kind: Kind; hue: number; id: string; x: number; y: number; hx: number; hy: number; fx: number; fy: number; size: number; seed: number;
  t: number; /** seconds from arrival to the first blink */ first: number; on: number; off: number; blinks: number; glow: number; ang: number; dead: number;
}
interface Caught { x: number; y: number; hue: string; t: number; mx: number; my: number }
interface Link { x0: number; y0: number; x1: number; y1: number; hue: string; t: number }

const BEAT = 0.6, SECONDS = 55, GROUND = 0.6;

class Fireflies implements Game {
  private v!: View;
  private sky: HTMLCanvasElement | null = null; private lit: HTMLCanvasElement | null = null; private front: HTMLCanvasElement | null = null;
  private light: HTMLCanvasElement | null = null; private lk = 0.5;
  private glows = HUES.map((h) => glowSprite(h)); private waspGlow = glowSprite(WASP); private moonGlow = glowSprite('#e8f0ff'); private jarGlow = glowSprite('#ffd98a');
  private flies: Fly[] = []; private caught: Caught[] = []; private links: Link[] = [];
  private chain = 0; private chainHue = -1; private best = 0; private pts = 0; private got = 0; private clicks = 0; private stings = 0; private reacts: number[] = [];
  private lastX = -1; private lastY = -1; private found: string[] = []; private card: { name: string; t: number } | null = null;
  private beat = -1; private wave = 0; private named: number[] = []; private sting = 0; private jar = 0; private jarPop = 0; private t = 0; private call = 0; private callText = '';
  private tap: { x: number; y: number; t: number; hit: boolean } | null = null;
  private net: number; private sweep: number;

  constructor(private env: Env) {
    const m = env.mastery;
    this.net = 1 + m * 0.006 + (m >= 5 ? 0.16 : 0);
    this.sweep = m >= 15 ? 105 : 0;
    const n = 3 + (m >= 8 ? 1 : 0) + (m >= 14 ? 1 : 0) + (m >= 20 ? 2 : 0);
    if (!env.ctx.practice) for (let i = 0; i < n; i++) this.named.push(6 + ((i + rand(0.1, 0.8)) / n) * (SECONDS - 14));
  }
  private r(f: Fly) { return 25 * Math.max(0.86, this.v.u) * f.size * this.net; }
  private pt(f: Fly) { return { x: f.x * this.v.w, y: f.y * this.v.h }; }

  // ---------- Swarms ----------
  private add(o: Partial<Fly> & { hx: number; hy: number }): Fly {
    const side = o.hx < 0.5 ? -0.08 : 1.08, f: Fly = {
      kind: 'fly', hue: 0, id: '', x: 0, y: 0, fx: chance(0.6) ? side : o.hx + rand(-0.1, 0.1), fy: o.hy + rand(0.1, 0.35), size: lerp(0.86, 1.18, inv(0.15, 0.72, o.hy)) * rand(0.94, 1.08), seed: rand(0, 999),
      t: 0, first: BEAT, on: 1, off: 0.6, blinks: 2, glow: 0, ang: 0, dead: 0, ...o,
    };
    f.hx = clamp(f.hx, 0.07, 0.93); f.hy = clamp(f.hy, 0.15, 0.73); f.x = f.fx; f.y = f.fy; this.flies.push(f); return f;
  }
  /** One swarm: a shape in the air whose lights come on one after another. */
  private swarm() {
    const p = clamp(1 - this.env.left / this.env.total), w = this.wave++, finale = this.env.left < 11;
    const hues = this.env.mastery >= 10 || p > 0.5 ? 4 : 3, n = finale ? 7 : Math.round(lerp(3.2, 6.2, p)) + (this.env.mastery >= 12 && w % 2 ? 1 : 0);
    const on = lerp(1.2, 0.78, p), gap = (chance(0.5) ? 0.5 : 0.25) * BEAT, shape = w < 2 ? 0 : irand(0, 4), a = rand(0, TAU), cx = rand(0.32, 0.68), cy = rand(0.34, 0.54), main = irand(0, hues - 1);
    const wide = this.v.w > this.v.h, sx = wide ? 0.22 : 0.33, sy = wide ? 0.24 : 0.17;
    if (finale && this.callText !== 'Last swarm') { this.callText = 'Last swarm'; this.call = 1.6; this.env.ctx.sfx.play('whoosh', { pitch: 1.4, volume: 0.5 }); }
    for (let i = 0; i < n; i++) {
      const k = n > 1 ? i / (n - 1) : 0.5; let x = cx, y = cy;
      if (shape === 0) { x = lerp(cx - sx, cx + sx, k); y = cy - Math.sin(k * Math.PI) * sy * 0.8 + 0.05; }
      else if (shape === 1) { x = cx + Math.cos(a + k * 5.2) * sx * (0.35 + 0.65 * k); y = cy + Math.sin(a + k * 5.2) * sy * (0.35 + 0.65 * k); }
      else if (shape === 2) { x = cx + (i % 2 ? 1 : -1) * sx * 0.9; y = lerp(cy - sy, cy + sy, k); }
      else if (shape === 3) { x = cx + Math.cos(a + (i / n) * TAU) * sx; y = cy + Math.sin(a + (i / n) * TAU) * sy; }
      else { x = rand(0.12, 0.88); y = rand(0.2, 0.68); }
      // About two thirds share a colour, so there is a chain to find in every swarm.
      const hue = chance(0.62) ? main : irand(0, hues - 1), wasp = w > 0 && !(shape === 0 && i === 0) && chance(lerp(0.1, 0.2, p));
      // Keep lights apart, so a wasp never hides behind a firefly.
      let px = 0, py = 0;
      for (let q = 0; q < 10; q++) {
        const j = 0.03 + q * 0.018; px = clamp(x + rand(-j, j), 0.07, 0.93); py = clamp(y + rand(-j, j), 0.15, 0.73);
        if (this.flies.every((f) => Math.hypot((f.hx - px) * this.v.w, (f.hy - py) * this.v.h) > 70 * this.v.u)) break;
      }
      this.add({ hx: px, hy: py, kind: wasp ? 'wasp' : 'fly', hue, first: BEAT * 1.5 + i * gap, on: wasp ? on * 1.3 : on, off: BEAT, blinks: 2 });
    }
  }
  private namedFly() {
    const d = rollDrop('fireflies', this.env.mastery); if (!d) return;
    const beh: Record<string, [number, number, number]> = { 'fly-nightshift': [1.5, 0.5, 2], 'fly-battery': [0.5, 0.35, 4], 'fly-morse': [0.45, 0.25, 5], 'fly-disco': [1.1, 0.2, 3], 'fly-lamp': [2, 0.4, 1], 'fly-moon': [1.5, 0.6, 2] };
    const [on, off, blinks] = beh[d.id] ?? [1.2, 0.5, 2];
    this.add({ hx: rand(0.2, 0.8), hy: rand(0.24, 0.6), kind: 'named', id: d.id, first: 0.9, on, off, blinks }).size = 1.2;
    this.env.ctx.sfx.play('golden', { volume: 0.4, pitch: 1.3 });
  }

  update(dt: number, time: number) {
    this.t = time; const { env } = this;
    this.sting = Math.max(0, this.sting - dt); this.call -= dt; if (this.card) { this.card.t += dt; if (this.card.t > 2.2) this.card = null; }
    if (this.tap) { this.tap.t += dt; if (this.tap.t > 0.3) this.tap = null; }
    if (env.playing) {
      const el = env.total - env.left, b = Math.floor(el / BEAT);
      if (b !== this.beat) {
        this.beat = b; const every = env.left < 11 ? 3 : el < 14 ? 5 : 4;
        if (b % every === 0 && env.left > 1.6) env.seeded('swarm', () => this.swarm());
      }
      if (this.named.length && el > this.named[0]!) { this.named.shift(); this.namedFly(); }
    }
    for (const f of this.flies) {
      f.t += dt; const arrive = smooth(f.t / 0.85), drift = f.kind === 'wasp' ? 0.03 : 0.018, sp = f.kind === 'wasp' ? 1.9 : 0.6;
      let hx = f.hx + noise(f.t * sp + f.seed) * drift, hy = f.hy + noise(f.t * sp + f.seed + 50) * drift * 1.2;
      const total = f.first + f.blinks * (f.on + f.off), leave = f.t - total;
      if (leave > 0) { const k = leave * leave * 0.35; hx += (f.hx < 0.5 ? -1 : 1) * k; hy -= k * 0.8; if (leave > 1.4) f.dead = 1; }
      const nx = lerp(f.fx, hx, arrive), ny = lerp(f.fy, hy, arrive); f.ang = Math.atan2((ny - f.y) * this.v.h, (nx - f.x) * this.v.w || 1e-6); f.x = nx; f.y = ny;
      const q = f.t - f.first, cyc = q >= 0 ? q % (f.on + f.off) : 99, lit = q >= 0 && leave < 0 && cyc < f.on;
      f.glow += ((lit ? 1 : 0) - f.glow) * damp(lit ? 30 : 13, dt);
    }
    this.flies = this.flies.filter((f) => !f.dead);
    for (const c of this.caught) { const was = c.t; c.t += dt / 0.6; if (was < 1 && c.t >= 1) { this.jar++; this.jarPop = 1; } } this.caught = this.caught.filter((c) => c.t < 1);
    this.jarPop *= Math.exp(-7 * dt);
    for (const l of this.links) l.t += dt; this.links = this.links.filter((l) => l.t < 2.4);
  }
  private isLit(f: Fly) { return f.glow > 0.3; }

  down(x: number, y: number, touch: boolean) {
    const { env } = this; this.clicks++;
    let hit: Fly | null = null, bd = 1e9, dark = false;
    for (const f of this.flies) {
      const p = this.pt(f), d = Math.hypot(p.x - x, p.y - y), r = this.r(f) * (touch ? 1.3 : 1);
      if (d > r) continue;
      if (!this.isLit(f)) { dark = true; continue; }
      // Overlaps go to the closest, and never to a wasp by accident.
      const s = d + (f.kind === 'wasp' ? r : 0); if (s < bd) { bd = s; hit = f; }
    }
    this.tap = { x, y, t: 0, hit: !!hit };
    if (!hit) {
      if (this.chain > 1) { this.chain = Math.floor(this.chain / 2); env.floats.add(x, y - 18, dark ? 'Too early' : 'Missed', 'rgba(251,250,243,.9)', 16, 0.6); }
      env.ctx.sfx.play('miss', { volume: 0.35 }); return;
    }
    if (hit.kind === 'wasp') {
      this.stings++; this.pts = Math.max(0, this.pts - 3); this.chain = 0; this.chainHue = -1; this.lastX = -1; this.sting = 0.6; env.shake(8);
      env.ctx.sfx.play('deny', { pitch: 0.7 }); env.floats.add(x, y - 24, 'Wasp!', '#ff9a78', 28); hit.t = 1e3; hit.first = 0; hit.blinks = 0; hit.glow = 0; hit.fx = hit.hx; hit.fy = hit.hy; hit.dead = 1;
      env.fx.burst(x, y, 12, 200, 0.5, 3, [WASP, '#3a1a10'], 1); return;
    }
    this.take(hit, true);
    if (this.sweep && hit.kind === 'fly') for (const f of this.flies) {
      if (f === hit || f.dead || f.kind !== 'fly' || f.hue !== hit.hue || !this.isLit(f)) continue;
      const p = this.pt(f), q = this.pt(hit); if (Math.hypot(p.x - q.x, p.y - q.y) < this.sweep * this.v.u) this.take(f, false);
    }
  }
  private take(f: Fly, own: boolean) {
    const { env } = this, p = this.pt(f), named = f.kind === 'named', col = named ? '#e8f0ff' : HUES[f.hue]!;
    f.dead = 1; this.got++;
    if (named || f.hue === this.chainHue) this.chain++; else { this.chain = 1; this.chainHue = f.hue; this.lastX = -1; }
    this.best = Math.max(this.best, this.chain);
    const mult = 1 + Math.min(10, this.chain - 1) * 0.12, cyc = (f.t - f.first) % (f.on + f.off), quick = clamp(1 - cyc / f.on);
    this.pts += (named ? 3 : 1) * mult * (own ? 0.8 + 0.4 * quick : 0.5);
    if (own) this.reacts.push(cyc * 1000);
    if (this.lastX >= 0) this.links.push({ x0: this.lastX, y0: this.lastY, x1: f.x, y1: f.y, hue: col, t: 0 }); if (this.links.length > 14) this.links.shift();
    this.lastX = f.x; this.lastY = f.y;
    this.caught.push({ x: f.x, y: f.y, hue: col, t: 0, mx: f.x + rand(-0.12, 0.12), my: f.y - rand(0.05, 0.2) });
    // Pentatonic climb with the chain.
    const step = [0, 2, 4, 7, 9][(this.chain - 1) % 5]! + 12 * Math.min(1, Math.floor((this.chain - 1) / 5)); env.ctx.sfx.play('firefly', { pitch: Math.pow(2, step / 12), pan: f.x * 2 - 1 });
    env.fx.burst(p.x, p.y, env.still ? 5 : 12, 170 * this.v.u, 0.55, 2.4 * this.v.u, [col, '#ffffff'], 0, 60, 2.5); env.fx.add(p.x, p.y, 0, 0, 0.4, this.r(f) * 1.5, col, 3);
    if (this.chain > 1) env.floats.add(p.x, p.y - 26 * this.v.u, `×${this.chain}`, col, 17 + Math.min(14, this.chain * 1.5), 0.75);
    if (named) { this.found.push(f.id); this.card = { name: collectible(f.id)?.name ?? '', t: 0 }; env.ctx.sfx.play('catch'); }
  }

  // ---------- Painting ----------
  resize(v: View) {
    this.v = v; freeCanvas(this.sky, this.lit, this.front, this.light); this.lk = this.env.low ? 0.3 : 0.5;
    this.sky = layer(v.w, v.h, v.dpr, (g) => { this.paintSky(g); this.paintLand(g, false); });
    this.lit = layer(v.w, v.h, this.lk, (g) => this.paintLand(g, true));
    this.front = layer(v.w, v.h, v.dpr, (g) => this.paintGrass(g, 0.95, 1.15, 90, ['#081a1e', '#0a2024', '#0c262a'], 21));
    this.light = layer(v.w, v.h, this.lk, () => {});
  }
  private paintSky(g: G) {
    const { w, h, u } = this.v, q = mulberry(4), mx = w * 0.79, my = h * 0.17;
    g.fillStyle = vgrad(g, 0, h * GROUND, [0, '#0a1233'], [0.45, '#17265a'], [0.8, '#2f4478'], [1, '#56688f']); g.fillRect(0, 0, w, h);
    // Milky way, stars.
    g.save(); g.translate(w * 0.36, h * 0.2); g.rotate(-0.42); const haze = glowSprite('#8fa2dc', 64, 0.01); for (let i = 0; i < 70; i++) { const x = (q() * 2 - 1) * w * 0.65, y = (q() + q() - 1) * 60 * u, a = (110 + q() * 120) * u, b = (46 + q() * 40) * u; g.globalAlpha = 0.22; g.drawImage(haze, x - a, y - b, a * 2, b * 2); } freeCanvas(haze); g.restore();
    for (let i = 0; i < 240; i++) { const x = q() * w, y = Math.pow(q(), 1.3) * h * GROUND, s = Math.pow(q(), 5) * 1.7 + 0.45; g.fillStyle = i % 5 ? `rgba(226,234,255,${(0.35 + q() * 0.6).toFixed(2)})` : 'rgba(255,232,190,.8)'; disc(g, x, y, s * Math.max(0.8, u)); }
    g.fillStyle = rgrad(g, mx, my, 0, h * 0.55, [0, 'rgba(226,234,255,.5)'], [0.12, 'rgba(190,208,255,.24)'], [0.45, 'rgba(150,176,240,.07)'], [1, 'rgba(150,176,240,0)']); g.fillRect(0, 0, w, h);
    const R = 36 * u; g.fillStyle = '#f3f1e2'; disc(g, mx, my, R); g.save(); g.beginPath(); g.arc(mx, my, R, 0, TAU); g.clip(); g.fillStyle = 'rgba(160,166,186,.42)'; for (const [a, b, c] of [[-0.3, -0.2, 0.26], [0.24, 0.26, 0.2], [0.3, -0.38, 0.13], [-0.18, 0.42, 0.15], [-0.55, 0.2, 0.1]] as const) disc(g, mx + a * R, my + b * R, c * R); g.fillStyle = 'rgba(60,76,130,.16)'; disc(g, mx - R * 0.35, my + R * 0.25, R); g.restore();
  }
  /** Painted twice: once in moonlight, once in full colour. The fireflies reveal the second one. */
  private paintLand(g: G, lit: boolean) {
    const { w, h, u } = this.v, gy = h * GROUND, q = mulberry(77), c = (night: string, day: string) => (lit ? day : night);
    const hill = (y: number, a: number, f: number, s: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let i = 0; i <= 48; i++) g.lineTo((i / 48) * w, y + noise(i * f + s) * a * u); g.lineTo(w, h); g.fill(); };
    hill(gy - 52 * u, 30, 0.16, 5, c('#2a3d66', '#3d5a4a')); hill(gy - 26 * u, 18, 0.24, 11, c('#1f3156', '#46683f'));
    // Tree line.
    const n = Math.round(w / (27 * u)); for (let i = 0; i < n; i++) {
      const x = (i + q()) / n * w, t = (34 + q() * 54) * u, y = gy - 5 * u; g.fillStyle = c(mix('#13233f', '#1b2f50', q()), mix('#3c6b34', '#5e8a3a', q()));
      if (q() < 0.42) for (let k = 0; k < 3; k++) { const b = y - t * 0.3 * k; g.beginPath(); g.moveTo(x, b - t * 0.72); g.lineTo(x + t * (0.34 - k * 0.07), b); g.lineTo(x - t * (0.34 - k * 0.07), b); g.fill(); }
      else { for (let k = 0; k < 6; k++) disc(g, x + (q() - 0.5) * t * 0.66, y - t * (0.32 + q() * 0.42), t * (0.18 + q() * 0.1)); g.fillRect(x - 2 * u, y - t * 0.3, 4 * u, t * 0.3); }
    }
    g.fillStyle = lit ? vgrad(g, gy - 8 * u, h, [0, '#7f9c4a'], [0.4, '#5f8f3c'], [1, '#3f6d2e']) : vgrad(g, gy - 8 * u, h, [0, '#28446a'], [0.25, '#1a3450'], [0.7, '#10252f'], [1, '#0a191f']); g.fillRect(0, gy - 8 * u, w, h);
    if (!lit) { g.fillStyle = rgrad(g, w * 0.79, gy, 0, w * 0.4, [0, 'rgba(180,204,255,.17)'], [1, 'rgba(180,204,255,0)']); g.fillRect(0, gy - 8 * u, w, h); }
    this.paintGrass(g, GROUND + 0.02, 0.72, 34, lit ? ['#8fb04c', '#79a040', '#a8bf58'] : ['#1f3b56', '#1a3349', '#264664'], 5);
    // The fence with yesterday's tins still on it.
    const fy = h * 0.735, post = (x: number) => { g.fillStyle = c('#1a2a40', '#a5794c'); rr(g, x - 6 * u, fy - 62 * u, 12 * u, 86 * u, 3 * u); g.fill(); g.fillStyle = c('rgba(150,178,230,.24)', 'rgba(255,230,180,.55)'); g.fillRect(x + 2.5 * u, fy - 60 * u, 2.4 * u, 80 * u); };
    const x1 = Math.min(w * 0.42, 430 * u); for (const dy of [-46, -20]) { g.fillStyle = c('#1c2d45', '#b98a55'); g.beginPath(); g.moveTo(0, fy + dy * u); g.lineTo(x1 + 12 * u, fy + (dy + 3) * u); g.lineTo(x1 + 12 * u, fy + (dy + 13) * u); g.lineTo(0, fy + (dy + 11) * u); g.fill(); g.fillStyle = c('rgba(150,178,230,.22)', 'rgba(255,230,180,.5)'); g.fillRect(0, fy + dy * u, x1 + 8 * u, 2 * u); }
    for (let x = 34 * u; x <= x1; x += 98 * u) post(x);
    for (const [i, col] of [[0.9, C.tomato], [1.55, C.mustard], [2.62, C.lift]] as const) { const x = i * 98 * u, y = fy - 45 * u; if (x > x1) continue; g.fillStyle = c('#3b4d6c', '#cfd6da'); rr(g, x - 9 * u, y - 25 * u, 18 * u, 25 * u, 2 * u); g.fill(); g.fillStyle = c(mix(col, '#16264a', 0.72), col); g.fillRect(x - 9 * u, y - 19 * u, 18 * u, 13 * u); g.fillStyle = c('rgba(190,210,250,.5)', '#ffffff'); g.fillRect(x + 4 * u, y - 24 * u, 2.4 * u, 23 * u); }
    this.paintGrass(g, 0.76, 0.98, 58, lit ? ['#6f9f3a', '#5c8c34', '#93b34a'] : ['#122a36', '#0f242e', '#173442'], 13);
    // Meadow flowers.
    for (let i = 0; i < 46; i++) { const x = q() * w, y = h * lerp(0.7, 0.96, q()), s = (2.4 + q() * 2.6) * u; g.fillStyle = c(pick2(['#4a5f8f', '#5b5685', '#5c6c86'], i), pick2(['#ffffff', '#e76a9c', '#f7d14a'], i)); for (let k = 0; k < 5; k++) disc(g, x + Math.cos(k * 1.26) * s, y + Math.sin(k * 1.26) * s, s * 0.62); g.fillStyle = c('#6a6f7a', '#f7b92b'); disc(g, x, y, s * 0.5); }
  }
  private paintGrass(g: G, y0: number, y1: number, tall: number, cols: string[], seed: number) {
    const { w, h, u } = this.v, q = mulberry(seed), n = Math.round((w / u) * (tall > 80 ? 0.36 : 0.62)); g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const f = i / n, y = h * lerp(y0, y1, f) + 6 * u, x = q() * (w + 40) - 20, t = tall * u * (0.5 + q() * 0.7), l = (q() - 0.5) * t * 0.7, b = (1.4 + q() * 1.8) * u * (tall / 48);
      g.fillStyle = cols[i % cols.length]!; g.beginPath(); g.moveTo(x - b, y); g.quadraticCurveTo(x + l * 0.2, y - t * 0.6, x + l, y - t); g.quadraticCurveTo(x + l * 0.35 + b, y - t * 0.5, x + b, y); g.fill();
      if (tall > 50 && i % 23 === 0) { for (let k = 0; k < 6; k++) oval(g, x + l * (0.96 + k * 0.014) + (k % 2 ? 3 : -3) * u, y - t * (0.9 + k * 0.03), 3.4 * u, 1.6 * u, 1.1); }
    }
  }
  private sprite(f: Fly) { return f.kind === 'wasp' ? this.waspGlow : f.kind === 'named' ? (f.id === 'fly-disco' ? this.glows[Math.floor(this.t * 6 + f.seed) % 4]! : this.moonGlow) : this.glows[f.hue]!; }
  private flick(f: Fly) { return f.kind === 'wasp' ? 0.62 + 0.38 * Math.sin(this.t * 38 + f.seed) : f.id === 'fly-battery' ? 0.6 + 0.4 * noise(this.t * 18) : 0.93 + 0.07 * Math.sin(this.t * 9 + f.seed); }

  draw(g: G) {
    const { v, env } = this, { w, h, u } = v; g.drawImage(this.sky!, 0, 0, w, h);
    // Coloured light times the full-colour meadow, added on top of the night one.
    const lc = this.light!, l = lc.getContext('2d')!, k = this.lk; l.setTransform(1, 0, 0, 1, 0, 0); l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1; l.fillStyle = '#000'; l.fillRect(0, 0, lc.width, lc.height); l.globalCompositeOperation = 'lighter';
    const pool = (s: HTMLCanvasElement, x: number, y: number, r: number, a: number) => { if (a < 0.02) return; l.globalAlpha = clamp(a); l.drawImage(s, (x - r) * k, (y - r) * k, r * 2 * k, r * 2 * k); };
    for (const f of this.flies) if (f.glow > 0.02) { const p = this.pt(f), a = f.glow * this.flick(f); pool(this.sprite(f), p.x, p.y, 235 * u * f.size, a * 0.95); pool(this.sprite(f), p.x, Math.max(p.y, h * 0.66) + 50 * u, 230 * u, a * 0.46); }
    for (const c of this.caught) { const p = this.arc(c); pool(this.jarGlow, p.x, p.y, 150 * u, 0.3); }
    const J = this.jarAt(), full = clamp(this.jar / 45), jr = (150 + 230 * full) * u; if (this.jar) { pool(this.jarGlow, J.x, J.y, jr, 0.3 + 0.35 * full + this.jarPop * 0.2); pool(this.jarGlow, J.x, J.y - 10 * u, jr * 2.1, 0.15 + 0.3 * full); }
    l.globalAlpha = 1; l.globalCompositeOperation = 'multiply'; l.drawImage(this.lit!, 0, 0); l.globalCompositeOperation = 'destination-in'; l.drawImage(this.lit!, 0, 0);
    g.globalCompositeOperation = 'lighter'; g.drawImage(lc, 0, 0, w, h); g.globalCompositeOperation = 'source-over';
    // Low mist.
    for (let i = 0; i < 5; i++) { const x = (((i * 0.27 + this.t * 0.006 * (1 + (i % 3))) % 1.3) - 0.15) * w, y = h * (0.6 + i * 0.022); g.globalAlpha = 0.16; g.drawImage(this.moonGlow, x - 420 * u, y - 34 * u, 840 * u, 68 * u); } g.globalAlpha = 1;
    // Constellation of the current chain.
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    for (const q of this.links) { const a = 1 - q.t / 2.4; for (const [wd, al] of [[7, 0.13], [1.8, 0.75]] as const) { g.strokeStyle = alpha(q.hue, a * al); g.lineWidth = wd * u; g.beginPath(); g.moveTo(q.x0 * w, q.y0 * h); g.lineTo(q.x1 * w, q.y1 * h); g.stroke(); } g.globalAlpha = a; g.fillStyle = q.hue; disc(g, q.x1 * w, q.y1 * h, 3 * u); g.globalAlpha = 1; }
    g.globalCompositeOperation = 'source-over';
    for (const f of this.flies) this.drawFly(g, f);
    this.drawJar(g, J, full);
    g.globalCompositeOperation = 'lighter';
    for (const c of this.caught) for (let i = 0; i < 7; i++) { const p = this.arc(c, i * 0.035); g.globalAlpha = 0.75 * (1 - i / 7); const r = (22 - i * 2.4) * u; g.drawImage(this.glows[Math.max(0, HUES.indexOf(c.hue))]!, p.x - r, p.y - r, r * 2, r * 2); }
    g.globalAlpha = 1; env.fx.draw(g); g.globalCompositeOperation = 'source-over';
    g.drawImage(this.front!, 0, 0, w, h);
    if (this.sting > 0) { g.fillStyle = rgrad(g, w / 2, h / 2, Math.min(w, h) * 0.25, Math.max(w, h) * 0.65, [0, 'rgba(226,61,40,0)'], [1, `rgba(226,61,40,${(this.sting * 0.75).toFixed(3)})`]); g.fillRect(0, 0, w, h); }
    if (this.call > 0) { g.globalAlpha = clamp(this.call * 3); g.font = body(16, 700); const tw = g.measureText(this.callText).width + 28; g.fillStyle = 'rgba(12,20,46,.8)'; rr(g, w / 2 - tw / 2, 84, tw, 32, 16); g.fill(); label(g, this.callText, w / 2, 100.5, body(16, 700), C.white); g.globalAlpha = 1; }
    if (this.card) { const t = this.card.t; g.globalAlpha = clamp(t / 0.15) * (1 - inv(1.9, 2.2, t)); g.font = body(15, 700); const pw = Math.min(w - 20, g.measureText(this.card.name).width + 40); const cx = clamp(J.x, pw / 2 + 10, w - pw / 2 - 10), y = J.y - 128 * u; plate(g, cx - pw / 2, y, pw, 42, 10); label(g, this.card.name, cx, y + 21.5, body(15, 700), C.white); g.globalAlpha = 1; }
    if (this.tap) { const f = this.tap.t / 0.3; g.strokeStyle = this.tap.hit ? alpha('#ffffff', 1 - f) : alpha('#9fb2e0', 0.8 * (1 - f)); g.lineWidth = 2; g.beginPath(); g.arc(this.tap.x, this.tap.y, (this.tap.hit ? 14 + 26 * f : 14 - 6 * f) * Math.max(1, u), 0, TAU); g.stroke(); }
    // The mouse gets a reticle; a finger needs none.
    if (!env.ptr.touch) reticle(g, env, env.ptr.x, env.ptr.y, 0, this.chainHue >= 0 && this.chain > 1 ? HUES[this.chainHue] : undefined);
  }
  private drawFly(g: G, f: Fly) {
    const { u } = this.v, p = this.pt(f), s = f.size * Math.max(0.86, u), a = f.glow * this.flick(f), R = this.r(f), wasp = f.kind === 'wasp', named = f.kind === 'named', fade = clamp(f.t * 3);
    if (a > 0.02) {
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = a; const sp = this.sprite(f), big = R * 3; g.drawImage(sp, p.x - big, p.y - big, big * 2, big * 2); g.globalAlpha = a * 0.4; g.drawImage(sp, p.x - R * 0.95, p.y - R * 0.95, R * 1.9, R * 1.9); g.globalCompositeOperation = 'source-over';
      // The ring is the hit area. A dark lens behind it keeps the colour readable over bright grass.
      const col = wasp ? WASP : named ? '#ffffff' : HUES[f.hue]!; g.globalAlpha = f.glow * 0.3; g.fillStyle = '#0a1233'; disc(g, p.x, p.y, R); g.globalAlpha = a * 0.34; g.fillStyle = col; disc(g, p.x, p.y, R); g.globalAlpha = f.glow * 0.85; g.strokeStyle = col; g.lineWidth = named ? 3 : 2.4;
      if (wasp) { g.beginPath(); for (let i = 0; i <= 20; i++) { const b = (i / 20) * TAU + this.t * 2, r = R * (i % 2 ? 0.86 : 1.06); g.lineTo(p.x + Math.cos(b) * r, p.y + Math.sin(b) * r); } g.stroke(); }
      else { g.beginPath(); g.arc(p.x, p.y, R, 0, TAU); g.stroke(); if (named) { g.lineWidth = 2; for (let i = 0; i < 4; i++) { const b = i * 1.571 + this.t * 1.5; g.beginPath(); g.moveTo(p.x + Math.cos(b) * R * 1.12, p.y + Math.sin(b) * R * 1.12); g.lineTo(p.x + Math.cos(b) * R * 1.4, p.y + Math.sin(b) * R * 1.4); g.stroke(); } } }
      // Colour is not the only cue: chain partners also wear a pip.
      if (!wasp && !named && f.hue === this.chainHue && this.chain > 0) { g.fillStyle = col; g.beginPath(); g.moveTo(p.x, p.y - R - 4); g.lineTo(p.x - 5, p.y - R - 11); g.lineTo(p.x + 5, p.y - R - 11); g.fill(); }
    }
    g.globalAlpha = fade; g.save(); g.translate(p.x, p.y); g.scale(s, s); const lean = Math.cos(f.ang) * 0.3; g.rotate(lean);
    const flap = Math.sin(this.t * 60 + f.seed), dim = this.env.mastery >= 10 ? 0.75 : 0.5; g.fillStyle = `rgba(206,220,255,${(0.26 + 0.2 * f.glow).toFixed(2)})`; for (const q of [-1, 1]) oval(g, q * 6, -5, 8, 3.2 + flap, q * -0.7);
    if (wasp) { g.fillStyle = f.glow > 0.3 ? '#ffb02a' : `rgba(150,96,40,${dim + 0.2})`; oval(g, 0, 3, 4.6, 8); g.fillStyle = '#180c08'; for (const y of [-1, 3, 7]) g.fillRect(-4.4, y, 8.8, 1.9); g.beginPath(); g.moveTo(-2, 10); g.lineTo(0, 15); g.lineTo(2, 10); g.fill(); disc(g, 0, -5, 3.6); }
    else { g.fillStyle = f.glow > 0.3 ? '#2a2430' : `rgba(96,116,164,${dim})`; oval(g, 0, -2, 3.8, 7); g.fillStyle = f.glow > 0.3 ? '#a8443a' : `rgba(120,96,130,${dim})`; disc(g, 0, -8, 3); g.fillStyle = f.glow > 0.15 ? mix(named ? '#e8f0ff' : HUES[f.hue]!, '#ffffff', 0.65) : alpha(named ? '#e8f0ff' : HUES[f.hue]!, 0.3 + dim * 0.3); oval(g, 0, 6, 4, 5.4); }
    g.restore(); g.globalAlpha = 1;
  }
  private jarAt() { const { w, h, u } = this.v; return { x: w * 0.62, y: h - 76 * u }; }
  private arc(c: Caught, lag = 0) { const { w, h } = this.v, J = this.jarAt(), t = clamp(c.t - lag), k = t * t * (3 - 2 * t), a = 1 - k; return { x: (a * a * c.x + 2 * a * k * c.mx) * w + k * k * J.x, y: (a * a * c.y + 2 * a * k * c.my) * h + k * k * (J.y - 26 * this.v.u) }; }
  private drawJar(g: G, J: { x: number; y: number }, full: number) {
    const u = this.v.u * (1 + this.jarPop * 0.07), x = J.x, y = J.y, W = 56 * u, H = 74 * u; g.fillStyle = 'rgba(4,12,18,.5)'; oval(g, x, y + H / 2, W * 0.62, 7 * u);
    g.fillStyle = 'rgba(170,200,240,.13)'; rr(g, x - W / 2, y - H / 2, W, H, 14 * u); g.fill();
    if (this.jar) { g.save(); rr(g, x - W / 2, y - H / 2, W, H, 14 * u); g.clip(); g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.35 + 0.5 * full; const R = W * 1.15; g.drawImage(this.jarGlow, x - R, y - R + 8 * u, R * 2, R * 2); g.globalAlpha = 1; const n = Math.min(26, this.jar); for (let i = 0; i < n; i++) { const a = 0.5 + 0.5 * Math.sin(this.t * (1.4 + (i % 5) * 0.3) + i * 2.1), px = x + noise(this.t * 0.6 + i * 9) * W * 0.36, py = y + 4 * u + noise(this.t * 0.6 + i * 9 + 40) * H * 0.36, r = (5 + 8 * a) * u; g.globalAlpha = 0.4 + 0.6 * a; g.drawImage(this.glows[i % 4]!, px - r, py - r, r * 2, r * 2); } g.restore(); g.globalAlpha = 1; }
    g.strokeStyle = 'rgba(214,230,255,.62)'; g.lineWidth = 2 * u; rr(g, x - W / 2, y - H / 2, W, H, 14 * u); g.stroke(); g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 3 * u; g.lineCap = 'round'; g.beginPath(); g.moveTo(x - W * 0.34, y - H * 0.26); g.lineTo(x - W * 0.34, y + H * 0.16); g.stroke();
    g.fillStyle = '#8d97a8'; rr(g, x - W * 0.4, y - H / 2 - 11 * u, W * 0.8, 13 * u, 3 * u); g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x - W * 0.36, y - H / 2 - 10 * u, W * 0.72, 2.6 * u); g.fillStyle = '#141d2c'; for (const d of [-0.2, 0, 0.2]) disc(g, x + d * W, y - H / 2 - 4.5 * u, 1.5 * u);
    if (this.jar) label(g, String(this.jar), x, y, sign(Math.max(15, 20 * u)), 'rgba(251,250,243,.95)');
  }

  hud() { return { left: { value: String(this.got), label: 'caught' }, right: { value: this.chain > 1 ? `×${this.chain}` : 'none', label: 'chain' } }; }
  /** Clicking at nothing costs a share of it, as in the final score. */
  points() { return this.pts * (0.55 + 0.45 * (this.clicks ? clamp(this.got / this.clicks) : 1)) * 10; }
  result() {
    const r = [...this.reacts].sort((a, b) => a - b), med = r.length ? r[r.length >> 1]! : 0, acc = this.clicks ? clamp((this.got - (this.sweep ? this.got - r.length : 0)) / this.clicks) : 0;
    return {
      score: Math.round(curve(this.pts * (0.55 + 0.45 * acc), 52, 1.5)),
      headline: this.got ? `${this.got} fireflies, longest chain ${this.best}` : 'The jar is empty and very dark',
      stats: [{ label: 'Accuracy', value: `${Math.round(acc * 100)}%` }, { label: 'Reaction', value: med ? `${Math.round(med)} ms` : 'None' }, { label: 'Longest chain', value: String(this.best) }, { label: 'Wasps annoyed', value: String(this.stings) }],
      found: this.found,
    };
  }
  probe() { return { hue: this.chainHue, chain: this.chain, flies: this.flies.filter((f) => !f.dead).map((f) => ({ ...this.pt(f), r: this.r(f), lit: this.isLit(f), kind: f.kind, hue: f.hue, seed: f.seed })) }; }
  dispose() { freeCanvas(this.sky, this.lit, this.front, this.light, this.waspGlow, this.moonGlow, this.jarGlow, ...this.glows); }
}
const pick2 = <T>(a: readonly T[], i: number): T => a[i % a.length]!;

export const fireflies: QuestModule = {
  id: 'fireflies',
  mount: (host, ctx) => mountGame(host, ctx, {
    title: 'Fireflies', seconds: SECONDS,
    line: 'Click them while they glow. Same colour in a row builds a chain. The spiky orange ones are wasps.',
    toys: ['wide net', 'night eyes', 'sweeping net', 'lucky lantern'],
  }, (env) => new Fireflies(env)),
};
