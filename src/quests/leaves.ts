import type { QuestModule } from '../core/types';
import { C, type G, alpha, body, disc, freeCanvas, label, layer, mix, oval, plate, rgrad, rr, sign } from './lib/draw';
import { type Env, type Game, type View, mountGame } from './lib/stage';
import { TAU, angDiff, clamp, curve, damp, inv, lerp, mulberry, noise, rand, rollDrop, smooth } from './lib/util';

/**
 * World units: the garden always covers the same area, so every screen shape plays alike.
 * A leaf is a point with height, tumbling in an air field. Captured leaves are stamped onto the heap.
 */
const AREA = 660_000, LEAF_COLS = ['#d9622b', '#e58a2c', '#f0b03a', '#b8402a', '#c9742f', '#e8c454', '#a8562c', '#d64a2c'];
interface Flower { x: number; y: number; r: number; col: number; hp: number; ph: number }
interface Bed { x: number; y: number; rx: number; ry: number; flowers: Flower[] }
interface Find { id: string; x: number; y: number; state: 0 | 1 | 2; t: number; name: string }
type CatMode = 'sleep' | 'run' | 'settle';

class Leaves implements Game {
  private v!: View; private W = 1000; private H = 660; private k = 1;
  private n: number;
  private x: Float32Array; private y: Float32Array; private z: Float32Array; private vx: Float32Array; private vy: Float32Array; private vz: Float32Array;
  private rot: Float32Array; private vr: Float32Array; private flip: Float32Array; private size: Float32Array; private kind: Uint8Array;
  /** 0 gone, 1 loose, 2 sliding onto a heap. */
  private live: Uint8Array;
  /** Only leaves the player has blown can be caught, so gusts never do the job alone. */
  private mine: Uint8Array;
  private toX: Float32Array; private toY: Float32Array; private slide: Float32Array;
  private sprites: HTMLCanvasElement[] = []; private shade: HTMLCanvasElement[] = []; private flowerArt: HTMLCanvasElement[] = [];
  private bg: HTMLCanvasElement | null = null; private canopy: HTMLCanvasElement | null = null; private heap: HTMLCanvasElement | null = null; private heapK = 1;
  private cell = 24; private gw = 1; private grid = new Uint16Array(1);
  private tarp = { x: 0, y: 0, w: 0, h: 0, rot: 0 }; private bin = { x: 0, y: 0, r: 0 };
  private beds: Bed[] = []; private finds: Find[] = [];
  private cat = { x: 0, y: 0, hx: 0, hy: 0, mode: 'sleep' as CatMode, stir: 0, t: 0, rot: 0, tx: 0, ty: 0 };
  private gx = 0; private gy = 0; private dir = -Math.PI / 2; private tdir = -Math.PI / 2; private px = 0; private py = 0; private power = 0;
  private gustIn = 9; private gust = 0; private gustA = 0; private gustLen = 1; private gustWarn = 0;
  private onTarp = 0; private onBin = 0; private wilted = 0; private wakes = 0; private streak = 0; private lastCap = 0; private quiet = 0;
  private reach: number; private spread: number; private push: number; private hush: number; private pull: number;
  private laid = false; private t = 0; private rustleT = 0;

  constructor(private env: Env) {
    const m = env.mastery;
    this.n = env.ctx.race ? 300 : env.low ? 240 : 340;
    this.reach = 270 + m;
    this.spread = 0.34 + m * 0.002 + (m >= 5 ? 0.06 : 0);
    this.push = 500 + m;
    // The jet draws its edges inward. Better nozzles do it more, which keeps a drift together.
    this.pull = 0.17 + m * 0.003 + (m >= 5 ? 0.08 : 0);
    this.hush = (m >= 15 ? 0.5 : 1) * (1 - m * 0.008);
    const f = () => new Float32Array(this.n);
    this.x = f(); this.y = f(); this.z = f(); this.vx = f(); this.vy = f(); this.vz = f(); this.rot = f(); this.vr = f(); this.flip = f(); this.size = f();
    this.kind = new Uint8Array(this.n); this.live = new Uint8Array(this.n); this.mine = new Uint8Array(this.n); this.toX = f(); this.toY = f(); this.slide = f();
    for (let i = 0; i < LEAF_COLS.length * 2; i++) { this.sprites.push(leafSprite(i % 4, LEAF_COLS[i % LEAF_COLS.length]!, i)); }
    for (let i = 0; i < 4; i++) this.shade.push(leafSprite(i, '#1b2a14', i, true));
    for (const c of ['#f4f0e6', '#e9577b', '#f7b92b', '#7a5bc0', '#e23d28']) this.flowerArt.push(flowerSprite(c));
  }

  // ---------- Layout ----------
  resize(v: View) {
    this.v = v;
    const ratio = clamp(v.w / v.h, 0.42, 2.6), W = Math.sqrt(AREA * ratio), H = AREA / W, k = Math.max(v.w / W, v.h / H);
    const nw = v.w / k, nh = v.h / k, sx = nw / this.W, sy = nh / this.H;
    this.W = nw; this.H = nh; this.k = k;
    const wide = nw > nh, at = (x: number, y: number): [number, number] => (wide ? [x * nw, y * nh] : [y * nw, x * nh]);
    [this.tarp.x, this.tarp.y] = wide ? [0.62 * nw, 0.52 * nh] : [0.53 * nw, 0.56 * nh];
    const big = this.env.mastery >= 10 ? 1.22 : 1; this.tarp.w = (wide ? 236 : 218) * big; this.tarp.h = 168 * big; this.tarp.rot = wide ? -0.09 : 0.06;
    [this.bin.x, this.bin.y] = wide ? [0.085 * nw, 0.86 * nh] : [0.15 * nw, 0.9 * nh]; this.bin.r = 52;
    const [cx, cy] = wide ? [0.36 * nw, 0.75 * nh] : [0.2 * nw, 0.64 * nh]; this.cat.hx = cx; this.cat.hy = cy;
    if (!this.laid) { this.cat.x = cx; this.cat.y = cy; }
    const spots = wide ? [[0.3, 0.19, 128, 38], [0.9, 0.86, 92, 56]] : [[0.5, 0.155, 132, 36], [0.87, 0.86, 62, 88]];
    const old = this.beds;
    this.beds = spots.map(([bx, by, rx, ry], b) => {
      const q = mulberry(b * 31 + 7), bed: Bed = { x: bx! * nw, y: by! * nh, rx: rx!, ry: ry!, flowers: [] };
      for (let i = 0; i < 13; i++) {
        const a = q() * TAU, r = Math.sqrt(q()) * 0.8; bed.flowers.push({ x: bed.x + Math.cos(a) * r * rx!, y: bed.y + Math.sin(a) * r * ry!, r: 11 + q() * 4, col: Math.floor(q() * 5), hp: old[b]?.flowers[i]?.hp ?? 1, ph: q() * TAU });
      }
      bed.flowers.sort((a, c) => a.y - c.y); return bed;
    });
    if (!this.laid) this.env.seeded('leaves', () => this.scatter(at)); else for (let i = 0; i < this.n; i++) { this.x[i]! *= sx; this.y[i]! *= sy; }
    if (this.laid) for (const f of this.finds) { f.x *= sx; f.y *= sy; }
    this.gw = Math.ceil(nw / this.cell) + 2; this.grid = new Uint16Array(this.gw * (Math.ceil(nh / this.cell) + 2));
    this.gx = this.gx * sx; this.gy = this.gy * sy;
    if (!this.laid) { this.gx = nw * 0.5; this.gy = nh * 0.5 + 60; }
    this.laid = true;
    freeCanvas(this.bg, this.canopy);
    this.bg = layer(v.w, v.h, v.dpr, (g) => { g.scale(k, k); this.paintGarden(g); });
    this.canopy = layer(v.w, v.h, Math.min(1, v.dpr) * 0.5, (g) => { g.scale(k, k); this.paintCanopy(g); });
    // The heap keeps its leaves across a resize.
    const prev = this.heap, pk = this.heapK; this.heapK = Math.min(4, k * v.dpr);
    this.heap = layer(320, 460, this.heapK, (g) => { if (prev) g.drawImage(prev, 0, 0, prev.width / pk, prev.height / pk); });
    freeCanvas(prev);
  }
  private blocked(x: number, y: number, pad: number) {
    const t = this.tarp;
    if (Math.abs(x - t.x) < t.w / 2 + pad && Math.abs(y - t.y) < t.h / 2 + pad) return true;
    if (Math.hypot(x - this.bin.x, y - this.bin.y) < this.bin.r + pad) return true;
    if (Math.hypot(x - this.cat.hx, y - this.cat.hy) < 58 + pad) return true;
    return this.beds.some((b) => ((x - b.x) / (b.rx + pad)) ** 2 + ((y - b.y) / (b.ry + pad)) ** 2 < 1);
  }
  private scatter(at: (x: number, y: number) => [number, number]) {
    const { W, H } = this, spots = [[0.13, 0.4], [0.42, 0.42], [0.85, 0.22], [0.86, 0.6], [0.6, 0.86], [0.2, 0.66]].map(([a, b]) => at(a!, b!));
    const place = (i: number, x: number, y: number) => {
      this.x[i] = clamp(x, 34, W - 34); this.y[i] = clamp(y, 44, H - 30); this.rot[i] = rand(0, TAU); this.flip[i] = rand(0, TAU);
      this.size[i] = rand(9, 14); this.kind[i] = Math.floor(rand(0, this.sprites.length)); this.live[i] = 1;
    };
    for (let i = 0; i < this.n; i++) {
      let x = 0, y = 0;
      for (let q = 0; q < 12; q++) {
        if (i < this.n * 0.66) { const s = spots[i % spots.length]!, a = rand(0, TAU), r = Math.pow(rand(0, 1), 0.7) * 58; x = s[0] + Math.cos(a) * r; y = s[1] + Math.sin(a) * r * 0.85; }
        else { x = rand(36, W - 36); y = rand(56, H - 34); }
        if (!this.blocked(x, y, 14)) break;
      }
      place(i, x, y);
    }
    const count = Math.min(spots.length, 3 + (this.env.mastery >= 6 ? 1 : 0) + (this.env.mastery >= 12 ? 1 : 0));
    const order = spots.map((s) => ({ s, r: rand(0, 1) })).sort((a, b) => a.r - b.r);
    if (!this.env.ctx.practice) for (let i = 0; i < count; i++) {
      const d = rollDrop('leaves', this.env.mastery), s = order[i]!.s;
      if (!d) continue;
      const f: Find = { id: d.id, name: d.name, x: s[0] + rand(-14, 14), y: s[1] + rand(-12, 12), state: 0, t: 0 };
      this.finds.push(f);
      // Bury it: a few leaves from the loose scatter go right on top.
      for (let q = 0; q < 9; q++) place(this.n - 1 - (i * 9 + q), f.x + rand(-13, 13), f.y + rand(-13, 13));
    }
  }

  /** Gentler on touch, where every new touch starts out well aimed. Keeps scores level with a mouse. */
  private get force() { return this.push * (this.env.ptr.touch ? 0.75 : 1); }
  /** A fresh touch starts out blowing toward the nearer of tarp and compost, not wherever the last touch happened to be. */
  down(x: number, y: number, touch: boolean) {
    if (!touch) return;
    const px = x / this.k, py = y / this.k, far = (o: { x: number; y: number }) => Math.hypot(o.x - px, o.y - py), to = far(this.bin) < far(this.tarp) * 0.6 ? this.bin : this.tarp;
    // Only roughly: the rest is still up to the thumb.
    this.dir = this.tdir = Math.atan2(to.y - py, to.x - px) + rand(-0.38, 0.38); this.gx = px - Math.cos(this.dir) * 46; this.gy = py - Math.sin(this.dir) * 46;
  }

  /** How hard the nozzle is up against the hedge: left, right, top, bottom, each 0..1. */
  private atHedge() { const n = (d: number) => clamp((95 - d) / 45); return [n(this.px), n(this.W - this.px), n(this.py - 10), n(this.H - this.py)] as const; }
  /** A thumb cannot get behind a leaf in the corner, so pushing into the hedge turns the blower round to blow back out. */
  private turned(): number {
    const [l, r, t, b] = this.atHedge(), most = Math.max(l, r, t, b); let c = Math.cos(this.tdir), s = Math.sin(this.tdir);
    if (!most) return this.tdir;
    c *= 1 - 2 * (c < 0 ? l : r); s *= 1 - 2 * (s < 0 ? t : b);
    const a = Math.atan2(this.tarp.y - this.py, this.tarp.x - this.px); return Math.atan2(s + Math.sin(a) * 0.35 * most, c + Math.cos(a) * 0.35 * most);
  }

  // ---------- Update ----------
  update(dt: number, time: number) {
    this.t = time;
    const { env, W, H } = this, { ptr } = env;
    // The pointer is the nozzle. The gnome is towed behind it, so the cone points where you push.
    this.px = ptr.x / this.k; this.py = ptr.y / this.k;
    const TOW = 46; let dx = this.px - this.gx, dy = this.py - this.gy, d = Math.hypot(dx, dy);
    if (d > 9) this.tdir = Math.atan2(dy, dx);
    if (d > TOW) { this.gx = this.px - (dx / d) * TOW; this.gy = this.py - (dy / d) * TOW; }
    this.dir += angDiff(this.dir, ptr.touch ? this.turned() : this.tdir) * damp(15, dt);
    const on = ptr.down && env.playing;
    this.power += ((on ? 1 : 0) - this.power) * damp(on ? 8 : 6, dt); if (this.power < 0.01) this.power = 0;
    env.ctx.sfx.loop('blower', env.playing ? this.power : 0);
    const nx = this.px, ny = this.py, cx = Math.cos(this.dir), cy = Math.sin(this.dir), R = this.reach, tan = Math.tan(this.spread);

    this.weather(dt);
    const gust = this.gust > 0 ? Math.sin(Math.PI * clamp(1 - this.gust / this.gustLen)) : 0, gX = Math.cos(this.gustA) * gust * 105, gY = Math.sin(this.gustA) * gust * 105;

    // Density, so drifts fluff up instead of stacking on one point.
    const { grid, gw, cell } = this; grid.fill(0);
    for (let i = 0; i < this.n; i++) if (this.live[i] === 1) grid[Math.floor(this.y[i]! / cell) * gw + Math.floor(this.x[i]! / cell)]!++;

    // On touch, leaves pinned between nozzle and hedge count as in front of it.
    const behind = ptr.touch ? 14 + 36 * Math.max(...this.atHedge()) : 14; let moved = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.live[i]) continue;
      if (this.live[i] === 2) { this.settle(i, dt); continue; }
      let x = this.x[i]!, y = this.y[i]!, z = this.z[i]!, vx = this.vx[i]!, vy = this.vy[i]!, vz = this.vz[i]!;
      const light = 1.25 - (this.size[i]! - 8.5) * 0.07;
      let ax = 0, ay = 0, wind = 0;
      if (this.power > 0) {
        const rx = x - nx, ry = y - ny, along = rx * cx + ry * cy;
        if (along > -behind && along < R) {
          const lat = -rx * cy + ry * cx, wid = 15 + Math.max(0, along) * tan, q = lat / wid;
          if (q > -2 && q < 2) {
            const s = this.force * this.power * Math.exp(-q * q * 1.25) * Math.pow(1 - Math.max(0, along) / R, 0.75), tb = noise(time * 6 + i * 1.7) * 0.2, side = tb - q * this.pull;
            ax = cx * s - cy * s * side; ay = cy * s + cx * s * side; wind = s; if (s > 60) this.mine[i] = 1;
          }
        }
      }
      // Air rebounds off the hedge, so nothing is ever stuck against it.
      if (wind > 38) {
        if (x < 66) ax += wind * 0.55 * (1 - (x - 26) / 40); else if (x > W - 66) ax -= wind * 0.55 * (1 - (W - 26 - x) / 40);
        if (y < 76) ay += wind * 0.55 * (1 - (y - 36) / 40); else if (y > H - 62) ay -= wind * 0.55 * (1 - (H - 22 - y) / 40);
      }
      const tarp = this.inTarp(x, y);
      if (gust > 0) { const g2 = 0.55 + 0.75 * noise(x * 0.012 + y * 0.009 + time * 1.3) + 0.3; const g3 = tarp ? g2 * 2.2 : g2; ax += gX * g3; ay += gY * g3; wind += gust * 105 * (tarp ? 1.8 : 1); }
      const air = z > 0.5;
      if (wind > 38 || air) {
        const c = (air ? 4.2 : 3.1) * light * (wind > 0 ? 1 : 0.35), b = 1 - Math.exp(-c * dt);
        vx += (ax - vx) * b; vy += (ay - vy) * b;
        // Lift: the edge of a leaf catches, it flips and sails.
        vz += (wind * (0.75 + 0.55 * Math.sin(this.flip[i]! * 1.3 + i)) - 150) * dt * light;
      }
      if (!air) {
        const fr = Math.exp(-(wind > 38 ? 1.6 : 7) * dt); vx *= fr; vy *= fr;
        const gxI = Math.floor(x / cell), gyI = Math.floor(y / cell), c0 = grid[gyI * gw + gxI]!;
        if (c0 > 6 && wind > 0) { vx += ((grid[gyI * gw + gxI - 1] ?? 0) - (grid[gyI * gw + gxI + 1] ?? 0)) * 14 * dt; vy += ((grid[(gyI - 1) * gw + gxI] ?? 0) - (grid[(gyI + 1) * gw + gxI] ?? 0)) * 14 * dt; }
      } else vz -= 120 * dt;
      if (tarp && this.mine[i]) { const f = Math.exp(-3.2 * dt); vx *= f; vy *= f; vz -= 160 * dt; }
      vz *= Math.exp(-2.6 * dt); z += vz * dt;
      if (z <= 0) { z = 0; vz = vz < -30 ? -vz * 0.18 : 0; } else if (z > 60) { z = 60; vz = Math.min(0, vz); }
      x += vx * dt; y += vy * dt;
      // The hedge is springy.
      if (x < 26) { x = 26; vx = Math.abs(vx) * 0.35 + 8; } else if (x > W - 26) { x = W - 26; vx = -Math.abs(vx) * 0.35 - 8; }
      if (y < 36) { y = 36; vy = Math.abs(vy) * 0.35 + 8; } else if (y > H - 22) { y = H - 22; vy = -Math.abs(vy) * 0.35 - 8; }
      const sp = Math.hypot(vx, vy); moved += sp;
      this.vr[i] = this.vr[i]! * Math.exp(-3 * dt) + (noise(i + time * 2) * sp * 0.12) * dt * 8;
      this.rot[i]! += this.vr[i]! * dt; this.flip[i]! += (air ? 3 + sp * 0.035 : sp * 0.012) * dt;
      this.x[i] = x; this.y[i] = y; this.z[i] = z; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
      if (env.playing && this.mine[i] && z < 18 && sp < 270) this.tryCatch(i, x, y);
    }
    this.rustleT -= dt; this.quiet += dt;
    if (moved > 9000 && this.rustleT <= 0) { env.ctx.sfx.play('rustle', { volume: clamp(moved / 60000, 0.12, 0.55), pitch: rand(0.85, 1.15), pan: (nx / W) * 2 - 1 }); this.rustleT = 0.2; }

    this.garden(dt, nx, ny, cx, cy, R, tan);
    if (this.power > 0.3) for (let q = 0; q < (env.low ? 1 : 2); q++) {
      const a = this.dir + rand(-1, 1) * this.spread * 0.9, s = this.force * rand(0.75, 1.1) * this.k;
      env.fx.add((nx + cx * 8) * this.k, (ny + cy * 8) * this.k, Math.cos(a) * s, Math.sin(a) * s, (R / this.force) * rand(0.5, 0.95), rand(1.2, 2.6) * this.k, 'rgba(255,255,255,.34)', 1, 0, 1.2);
    }
  }
  private inTarp(x: number, y: number, m = 0) {
    const t = this.tarp, c = Math.cos(-t.rot), s = Math.sin(-t.rot), dx = x - t.x, dy = y - t.y;
    return Math.abs(dx * c - dy * s) < t.w / 2 - m && Math.abs(dx * s + dy * c) < t.h / 2 - m;
  }
  private tryCatch(i: number, x: number, y: number) {
    const bin = Math.hypot(x - this.bin.x, y - this.bin.y) < this.bin.r - 7;
    if (!bin && !this.inTarp(x, y, 11)) return;
    this.live[i] = 2; this.slide[i] = 0; this.kind[i] = (this.kind[i]! & 63) | (bin ? 64 : 0);
    const n0 = bin ? this.onBin++ : this.onTarp++;
    this.streak = this.quiet < 0.5 ? this.streak + 1 : 1; this.quiet = 0;
    // The heap grows outward from the middle.
    const a = rand(0, TAU), rr0 = Math.sqrt(rand(0, 1)) * (bin ? Math.min(this.bin.r - 16, 12 + n0 * 0.5) : 16 + Math.sqrt(n0) * 4.2);
    this.toX[i] = (bin ? this.bin.x : this.tarp.x) + Math.cos(a) * rr0 * (bin ? 1 : 1.25); this.toY[i] = (bin ? this.bin.y : this.tarp.y) + Math.sin(a) * rr0 * (bin ? 1 : 0.8);
    if (this.lastCap <= 0) { this.env.ctx.sfx.play('pop', { pitch: 0.7 + Math.min(1.1, this.streak * 0.018), volume: 0.28 }); this.lastCap = 0.045; }
    const n = this.onTarp + this.onBin; if (n % 50 === 0) { this.env.floats.add(x * this.k, y * this.k - 20, `${n} leaves`, C.mustard, 26); this.env.ctx.sfx.play('catch', { pitch: 1 + n / 600 }); }
  }
  private settle(i: number, dt: number) {
    const f = damp(7, dt); this.slide[i]! += dt; this.z[i]! += (0 - this.z[i]!) * f; this.vx[i] = this.vy[i] = 0; this.rot[i]! += dt * 5 * (1 - this.slide[i]! / 0.45);
    this.x[i]! += (this.toX[i]! - this.x[i]!) * f; this.y[i]! += (this.toY[i]! - this.y[i]!) * f;
    if (this.slide[i]! < 0.45) return;
    this.live[i] = 0;
    const bin = this.kind[i]! >= 64, kind = this.kind[i]! & 63, g = this.heap!.getContext('2d')!, k = this.heapK, z = this.size[i]!;
    g.setTransform(k, 0, 0, k, 0, 0);
    const lx = bin ? this.x[i]! - this.bin.x + 160 : this.x[i]! - this.tarp.x + 160, ly = bin ? this.y[i]! - this.bin.y + 370 : this.y[i]! - this.tarp.y + 130;
    g.translate(lx, ly); g.rotate(this.rot[i]!); g.globalAlpha = 0.42; g.drawImage(this.shade[kind % 4]!, -z + 2, -z + 4, z * 2, z * 2); g.globalAlpha = 1; g.drawImage(this.sprites[kind]!, -z, -z, z * 2, z * 2);
  }
  private weather(dt: number) {
    this.lastCap -= dt;
    if (this.gust > 0) { this.gust -= dt; return; }
    if (this.gustWarn > 0) { this.gustWarn -= dt; if (this.gustWarn <= 0) { this.gust = this.gustLen = this.env.seeded('gust', () => rand(1.5, 2.1)); this.env.ctx.sfx.play('whoosh', { pitch: 0.65, volume: 0.8 }); } return; }
    if (!this.env.playing) return;
    this.gustIn -= dt;
    if (this.gustIn <= 0) {
      const [wait, lean, turn] = this.env.seeded('wind', () => [rand(9.5, 12.5), rand(-0.5, 0.5), rand(0, TAU)]) as [number, number, number];
      this.gustIn = wait; this.gustWarn = 1.3;
      // Gusts come over the tarp and push outward, never helpfully inward.
      const t = this.tarp; this.gustA = Math.atan2(this.H / 2 - t.y, this.W / 2 - t.x) + lean + (Math.abs(this.W / 2 - t.x) < 40 ? turn : 0);
    }
  }
  /** Air speed at a point, for flowers and the cat. */
  private blowAt(x: number, y: number, nx: number, ny: number, cx: number, cy: number, R: number, tan: number) {
    const rx = x - nx, ry = y - ny, a = rx * cx + ry * cy; if (this.power <= 0 || a < -14 || a > R) return 0;
    const q = (-rx * cy + ry * cx) / (15 + Math.max(0, a) * tan); return Math.abs(q) > 2 ? 0 : this.power * Math.exp(-q * q * 1.25) * Math.pow(1 - Math.max(0, a) / R, 0.75);
  }
  private garden(dt: number, nx: number, ny: number, cx: number, cy: number, R: number, tan: number) {
    const { env } = this, playing = env.playing;
    if (playing) for (const b of this.beds) {
      if (Math.hypot(nx - b.x, ny - b.y) > R + b.rx) continue;
      for (const f of b.flowers) {
        if (f.hp <= 0) continue;
        const s = this.blowAt(f.x, f.y, nx, ny, cx, cy, R, tan); if (s < 0.38) continue;
        f.hp -= (s - 0.3) * dt * 1.5; f.ph += dt * 30 * s;
        if (f.hp <= 0) {
          this.wilted++; const a = this.dir; env.ctx.sfx.play('deny', { volume: 0.3, pitch: 1.4 });
          for (let i = 0; i < 7; i++) env.fx.add(f.x * this.k, f.y * this.k, Math.cos(a + rand(-0.5, 0.5)) * rand(120, 330) * this.k, Math.sin(a + rand(-0.5, 0.5)) * rand(120, 330) * this.k, rand(0.6, 1.2), 4 * this.k, FLOWER_COLS[f.col]!, 2, 0, 1.6);
          if (this.wilted % 4 === 1) env.floats.add(f.x * this.k, f.y * this.k - 14, 'Mind the flowers', '#ffb3a4', 18);
        }
      }
    }
    // The cat hears the nozzle and feels the air.
    const c = this.cat; c.t += dt;
    if (c.mode === 'sleep') {
      const near = Math.hypot(nx - c.x, ny - c.y), wind = this.blowAt(c.x, c.y, nx, ny, cx, cy, R, tan);
      const bother = playing ? (wind * 1.25 + (near < 120 ? this.power * (1 - near / 120) * 0.55 : 0)) * this.hush : 0;
      c.stir = clamp(c.stir + (bother > 0.06 ? bother : -0.16) * dt);
      if (c.stir >= 1) {
        this.wakes++; c.mode = 'run'; c.t = 0; c.stir = 0; env.ctx.sfx.play('deny', { pitch: 1.8 }); env.shake(4);
        env.floats.add(c.x * this.k, c.y * this.k - 30, 'You woke the cat', '#ffb3a4', 22); c.tx = this.tarp.x; c.ty = this.tarp.y;
      }
    } else if (c.mode === 'run') {
      const d = Math.hypot(c.tx - c.x, c.ty - c.y), home = c.tx === c.hx;
      if (d < 14) { if (home) { c.mode = 'settle'; c.t = 0; } else { c.tx = c.hx; c.ty = c.hy; } }
      else {
        const a = Math.atan2(c.ty - c.y, c.tx - c.x) + Math.sin(c.t * 5) * 0.35; c.rot += angDiff(c.rot, a) * damp(12, dt); c.x += Math.cos(c.rot) * 330 * dt; c.y += Math.sin(c.rot) * 330 * dt;
        for (let i = 0; i < this.n; i++) if (this.live[i] === 1) { const dx = this.x[i]! - c.x, dy = this.y[i]! - c.y, e = Math.hypot(dx, dy); if (e < 42) { this.vx[i]! += (dx / (e || 1)) * 900 * dt; this.vy[i]! += (dy / (e || 1)) * 900 * dt; this.vz[i]! += 260 * dt; } }
      }
    } else if (c.t > 2.5) { c.mode = 'sleep'; c.x = c.hx; c.y = c.hy; }

    for (const f of this.finds) {
      f.t += dt;
      if (f.state === 0) {
        let cover = 0; for (let i = 0; i < this.n; i++) if (this.live[i] === 1 && Math.abs(this.x[i]! - f.x) < 19 && Math.abs(this.y[i]! - f.y) < 19) cover++;
        if (cover <= 2 && playing) { f.state = 1; f.t = 0; env.ctx.sfx.play('unlock', { volume: 0.5, pitch: 1.2 }); }
      } else if (f.state === 1 && playing && f.t > 0.35 && Math.hypot(nx - f.x, ny - f.y) < 40) {
        f.state = 2; f.t = 0; env.ctx.sfx.play('golden', { volume: 0.6 }); env.fx.burst(f.x * this.k, f.y * this.k, 16, 190, 0.7, 3.2, [C.mustard, C.white]);
      }
    }
  }

  // ---------- Painting ----------
  private paintGarden(g: G) {
    const { W, H } = this, q = mulberry(5);
    g.fillStyle = '#6da83f'; g.fillRect(0, 0, W, H);
    // Mower stripes on the slant.
    g.save(); g.translate(W / 2, H / 2); g.rotate(-0.32); const L = W + H;
    for (let i = -14; i < 14; i++) { g.fillStyle = i & 1 ? 'rgba(148,198,84,.42)' : 'rgba(46,104,40,.2)'; g.fillRect(-L, i * 62, L * 2, 62); }
    g.restore();
    g.lineWidth = 1.1; g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) { const x = q() * W, y = q() * H; g.strokeStyle = i % 3 ? 'rgba(40,92,36,.3)' : 'rgba(196,224,112,.36)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (q() - 0.4) * 5, y - 3 - q() * 5); g.stroke(); }
    // A curved stepping-stone path.
    const wide = W > H;
    for (let i = 0; i < 9; i++) {
      const t = i / 8, x = wide ? lerp(W * 0.06, W * 0.5, t) : W * (0.8 - 0.35 * Math.sin(t * 2.4)), y = wide ? H * (0.52 - 0.2 * Math.sin(t * 2.7) + 0.05) : lerp(H * 0.24, H * 0.42, t);
      if (this.blocked(x, y, 24)) continue;
      const a = noise(i * 3.3) * 0.7; g.fillStyle = 'rgba(28,60,26,.42)'; oval(g, x + 3, y + 5, 25, 18, a); g.fillStyle = '#b9b2a0'; oval(g, x, y, 24, 17, a); g.fillStyle = 'rgba(255,248,226,.4)'; oval(g, x - 3, y - 4, 17, 10, a);
    }
    for (const b of this.beds) {
      g.fillStyle = 'rgba(24,52,22,.42)'; oval(g, b.x + 6, b.y + 9, b.rx + 11, b.ry + 11);
      const n = Math.round((b.rx + b.ry) / 7);
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU, x = b.x + Math.cos(a) * (b.rx + 6), y = b.y + Math.sin(a) * (b.ry + 6), r = 8.5 + q() * 3; g.fillStyle = mix('#8d8577', '#c9bfaa', q()); oval(g, x, y, r, r * 0.82, a); g.fillStyle = 'rgba(255,248,226,.42)'; oval(g, x - 2, y - 3, r * 0.55, r * 0.4, a); }
      g.fillStyle = '#5a3a26'; oval(g, b.x, b.y, b.rx, b.ry);
      g.save(); g.beginPath(); g.ellipse(b.x, b.y, b.rx, b.ry, 0, 0, TAU); g.clip();
      for (let i = 0; i < 150; i++) { g.fillStyle = i % 2 ? 'rgba(30,18,12,.45)' : 'rgba(150,104,66,.42)'; oval(g, b.x + (q() * 2 - 1) * b.rx, b.y + (q() * 2 - 1) * b.ry, 2 + q() * 4, 1.5 + q() * 2.5, q() * 3); }
      g.strokeStyle = 'rgba(20,12,8,.5)'; g.lineWidth = 7; g.beginPath(); g.ellipse(b.x + 1, b.y + 3, b.rx, b.ry, 0, 0, TAU); g.stroke(); g.restore();
      for (let i = 0; i < 22; i++) { const a = q() * TAU, r = Math.sqrt(q()) * 0.92, x = b.x + Math.cos(a) * r * b.rx, y = b.y + Math.sin(a) * r * b.ry; g.fillStyle = i % 2 ? '#3f7d33' : '#5a9a3c'; for (let k = 0; k < 3; k++) oval(g, x + (k - 1) * 5, y, 7, 3.2, k * 1.1 + a); }
    }
    this.paintTarp(g); this.paintBin(g); this.paintRug(g);
    // Clipped hedge round the edge, lit from top left.
    const hedge = (x: number, y: number, r: number) => { const c = mix('#2f5f2a', '#4c8a38', q()); g.fillStyle = c; disc(g, x, y, r); g.fillStyle = alpha('#a9cf5a', 0.32); disc(g, x - r * 0.28, y - r * 0.32, r * 0.5); };
    g.fillStyle = 'rgba(20,46,20,.4)'; g.fillRect(0, 0, W, 36); g.fillRect(0, 0, 22, H); g.fillStyle = '#28521f'; g.fillRect(0, 0, W, 22); g.fillRect(0, 0, 11, H); g.fillRect(W - 14, 0, 14, H); g.fillRect(0, H - 11, W, 11);
    for (let x = 0; x < W; x += 13) { hedge(x, 9 + q() * 11, 11 + q() * 4); hedge(x, H - 3 + q() * 4, 10 + q() * 3); }
    for (let y = 0; y < H; y += 13) { hedge(3 + q() * 4, y, 10 + q() * 3); hedge(W - 3 - q() * 4, y, 10 + q() * 3); }
  }
  private paintTarp(g: G) {
    const t = this.tarp; g.save(); g.translate(t.x, t.y); g.rotate(t.rot);
    g.fillStyle = 'rgba(20,46,20,.36)'; rr(g, -t.w / 2 + 5, -t.h / 2 + 8, t.w, t.h, 7); g.fill();
    g.beginPath(); const e = (i: number, s: number) => Math.sin(i * 1.9 + s) * 2.6;
    for (let i = 0; i <= 12; i++) g.lineTo(-t.w / 2 + (t.w * i) / 12, -t.h / 2 + e(i, 0)); for (let i = 0; i <= 9; i++) g.lineTo(t.w / 2 + e(i, 2), -t.h / 2 + (t.h * i) / 9);
    for (let i = 12; i >= 0; i--) g.lineTo(-t.w / 2 + (t.w * i) / 12, t.h / 2 + e(i, 4)); for (let i = 9; i >= 0; i--) g.lineTo(-t.w / 2 + e(i, 6), -t.h / 2 + (t.h * i) / 9);
    g.fillStyle = C.lift; g.fill(); g.save(); g.clip();
    for (let i = 0; i < 8; i++) { const x = -t.w / 2 + (i + 0.5) * (t.w / 8), l = g.createLinearGradient(x - 15, 0, x + 15, 9); l.addColorStop(0, 'rgba(18,41,95,.28)'); l.addColorStop(0.5, 'rgba(190,214,255,.22)'); l.addColorStop(1, 'rgba(18,41,95,.12)'); g.fillStyle = l; g.beginPath(); g.moveTo(x - 15 + noise(i) * 12, -t.h); g.lineTo(x + 15, -t.h); g.lineTo(x + 24 * noise(i + 5) + 12, t.h); g.lineTo(x - 18, t.h); g.fill(); }
    g.restore(); g.strokeStyle = 'rgba(251,250,243,.85)'; g.lineWidth = 2; g.setLineDash([9, 7]); rr(g, -t.w / 2 + 11, -t.h / 2 + 11, t.w - 22, t.h - 22, 5); g.stroke(); g.setLineDash([]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) { g.fillStyle = '#d9dfe0'; disc(g, a * (t.w / 2 - 6), b * (t.h / 2 - 6), 4.4); g.fillStyle = C.deep; disc(g, a * (t.w / 2 - 6), b * (t.h / 2 - 6), 2); }
    g.restore();
  }
  private paintBin(g: G) {
    const { x, y, r } = this.bin; g.fillStyle = 'rgba(20,46,20,.42)'; rr(g, x - r + 5, y - r + 8, r * 2, r * 2, 7); g.fill();
    g.fillStyle = '#4a3122'; g.fillRect(x - r, y - r, r * 2, r * 2); g.fillStyle = rgrad(g, x, y, 4, r * 1.2, [0, '#8a6238'], [1, '#3c2718']); g.fillRect(x - r + 7, y - r + 7, r * 2 - 14, r * 2 - 14);
    const q = mulberry(3); for (let i = 0; i < 70; i++) { g.fillStyle = pickBy(['#6b4a2c', '#8f9a45', '#a87b42', '#5b6b2e'], q()); oval(g, x + (q() * 2 - 1) * (r - 13), y + (q() * 2 - 1) * (r - 13), 3 + q() * 4, 2 + q() * 2, q() * 3); }
    for (const [a, b, w, h] of [[-r - 3, -r - 3, r * 2 + 6, 10], [-r - 3, r - 7, r * 2 + 6, 10], [-r - 3, -r - 3, 10, r * 2 + 6], [r - 7, -r - 3, 10, r * 2 + 6]] as const) { g.fillStyle = '#b98a55'; rr(g, x + a, y + b, w, h, 3); g.fill(); g.fillStyle = 'rgba(255,236,190,.4)'; g.fillRect(x + a + 2, y + b + 1.5, w - 4, w > h ? 2.4 : h - 4 > 0 ? 2.4 : 0); g.fillStyle = 'rgba(70,40,18,.6)'; for (const k of [0.08, 0.92]) disc(g, x + a + w * (w > h ? k : 0.5), y + b + h * (w > h ? 0.5 : k), 1.7); }
  }
  private paintRug(g: G) {
    const { hx: x, hy: y } = this.cat; g.fillStyle = 'rgba(20,46,20,.36)'; oval(g, x + 4, y + 7, 50, 42); g.fillStyle = C.tomato; oval(g, x, y, 49, 41); g.fillStyle = C.white; oval(g, x, y, 41, 33.5); g.fillStyle = '#d9503c'; oval(g, x, y, 35, 28);
    g.strokeStyle = C.white; g.lineWidth = 2.4; for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; g.beginPath(); g.moveTo(x + Math.cos(a) * 48, y + Math.sin(a) * 40); g.lineTo(x + Math.cos(a) * 55, y + Math.sin(a) * 46); g.stroke(); }
  }
  /** Shadow of a tree we never see, plus low warm light. */
  private paintCanopy(g: G) {
    const { W, H } = this, q = mulberry(9), blobs = layer(W, H, 0.5, (b) => {
      b.fillStyle = '#1a2c46';
      for (let i = 0; i < 170; i++) { const a = q() * 1.7, r = Math.pow(q(), 0.62) * 330; oval(b, W - Math.cos(a) * r * 1.15 + 30, Math.sin(a) * r - 30, 9 + q() * 24, 7 + q() * 15, q() * 3); }
    });
    g.save(); g.globalAlpha = 0.34; g.filter = 'blur(3px)'; g.drawImage(blobs, 0, 0, W, H); g.restore(); freeCanvas(blobs);
    g.fillStyle = rgrad(g, W * 0.12, H * 0.1, 0, W * 0.9, [0, 'rgba(255,226,140,.3)'], [0.5, 'rgba(255,214,130,.07)'], [1, 'rgba(255,214,130,0)']); g.fillRect(0, 0, W, H);
  }

  draw(g: G) {
    const { v, k, env } = this;
    g.drawImage(this.bg!, 0, 0, v.w, v.h); g.save(); g.scale(k, k);
    // The heaps, with a soft contact shadow that grows with them.
    const hs = this.heap!;
    if (this.onTarp) { const f = clamp(this.onTarp / 260); g.fillStyle = `rgba(16,26,60,${(0.12 + f * 0.22).toFixed(3)})`; oval(g, this.tarp.x + 4, this.tarp.y + 7, this.tarp.w * lerp(0.2, 0.47, f), this.tarp.h * lerp(0.18, 0.44, f)); }
    g.drawImage(hs, 0, 0, hs.width, 260 * this.heapK, this.tarp.x - 160, this.tarp.y - 130, 320, 260); g.drawImage(hs, 0, 260 * this.heapK, hs.width, 200 * this.heapK, this.bin.x - 160, this.bin.y - 110, 320, 200);
    for (const f of this.finds) if (f.state === 1) this.drawFind(g, f);
    // Grass laid flat by the air.
    if (this.power > 0.05) {
      g.save(); g.translate(this.px, this.py); g.rotate(this.dir); const R = this.reach, l = g.createLinearGradient(0, 0, R, 0); l.addColorStop(0, `rgba(240,250,200,${(0.34 * this.power).toFixed(3)})`); l.addColorStop(1, 'rgba(240,250,200,0)');
      g.fillStyle = l; const s = Math.sin(this.spread) * R * 1.05; g.beginPath(); g.moveTo(-4, -9); g.quadraticCurveTo(R * 0.6, -s * 0.72, R * 0.97, -s); g.quadraticCurveTo(R * 1.12, 0, R * 0.97, s); g.quadraticCurveTo(R * 0.6, s * 0.72, -4, 9); g.fill();
      g.strokeStyle = `rgba(255,255,255,${(0.32 * this.power).toFixed(3)})`; g.lineWidth = 1.6; g.lineCap = 'round';
      for (let i = 0; i < 6; i++) { const f = (this.t * 2.3 + i / 6) % 1, r = f * R; g.globalAlpha = 1 - f; g.beginPath(); g.arc(-20, 0, r + 20, -this.spread * 0.85, this.spread * 0.85); g.stroke(); }
      g.globalAlpha = 1; g.restore();
    }
    for (const b of this.beds) for (const f of b.flowers) this.drawFlower(g, f);
    // Ground leaves first, then the ones in the air with their shadows below.
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < this.n; i++) {
      if (!this.live[i] || (this.z[i]! > 2) !== (pass === 1)) continue;
      const x = this.x[i]!, y = this.y[i]!, z = this.z[i]!, s = this.size[i]! * (1 + z * 0.006), c = Math.cos(this.rot[i]!), n = Math.sin(this.rot[i]!), f = pass ? Math.cos(this.flip[i]!) : 0.82 + 0.18 * Math.cos(this.flip[i]!), ff = Math.abs(f) < 0.16 ? 0.16 : f, D = k * v.dpr;
      const kind = this.kind[i]! & 63, off = 1.6 + z * 0.55;
      if (pass || !env.low) { g.globalAlpha = 0.3 - z * 0.002; g.setTransform(c * D, n * D, -n * ff * D, c * ff * D, (x + off) * D, (y + off * 1.5) * D); g.drawImage(this.shade[kind % 4]!, -s, -s, s * 2, s * 2); }
      g.globalAlpha = 1; g.setTransform(c * D, n * D, -n * ff * D, c * ff * D, x * D, (y - z * 0.6) * D); g.drawImage(this.sprites[kind]!, -s, -s, s * 2, s * 2);
    }
    g.setTransform(v.dpr * k, 0, 0, v.dpr * k, 0, 0);
    this.drawCat(g); this.drawGnome(g); g.restore();
    env.fx.draw(g); g.drawImage(this.canopy!, 0, 0, v.w, v.h);
    this.drawGust(g); for (const f of this.finds) if (f.state === 2 && f.t < 2.2) this.drawFound(g, f);
  }
  private drawFlower(g: G, f: Flower) {
    const w = Math.sin(this.t * 1.6 + f.ph) * 1.6; g.fillStyle = 'rgba(16,24,10,.35)'; oval(g, f.x + 4, f.y + 6, f.r * 0.9, f.r * 0.6);
    if (f.hp <= 0) { g.strokeStyle = '#5f7a34'; g.lineWidth = 3; g.lineCap = 'round'; g.beginPath(); g.moveTo(f.x, f.y + 4); g.quadraticCurveTo(f.x + 3, f.y - 3, f.x + 8, f.y - 1); g.stroke(); return; }
    const s = f.r * (0.8 + 0.2 * f.hp); g.save(); g.translate(f.x + w, f.y); g.rotate(f.ph * 0.2 + w * 0.05); g.drawImage(this.flowerArt[f.col]!, -s, -s, s * 2, s * 2); g.restore();
  }
  private drawFind(g: G, f: Find) {
    const p = this.env.still ? 0.5 : 0.5 + 0.5 * Math.sin(this.t * 5), a = clamp(f.t / 0.3);
    g.globalAlpha = a; g.fillStyle = rgrad(g, f.x, f.y, 2, 36 + p * 6, [0, 'rgba(255,240,170,.85)'], [1, 'rgba(255,220,110,0)']); disc(g, f.x, f.y, 42);
    g.save(); g.translate(f.x, f.y); g.rotate(-0.2 + p * 0.06); drawFindArt(g, f.id, 17); g.restore();
    g.strokeStyle = C.white; g.lineWidth = 2; g.lineCap = 'round'; for (let i = 0; i < 4; i++) { const b = i * 1.57 + this.t; const r = 25 + p * 5; g.beginPath(); g.moveTo(f.x + Math.cos(b) * r, f.y + Math.sin(b) * r); g.lineTo(f.x + Math.cos(b) * (r + 6), f.y + Math.sin(b) * (r + 6)); g.stroke(); }
    g.globalAlpha = 1;
  }
  private drawFound(g: G, f: Find) {
    const u = Math.max(1, this.v.u), a = 1 - inv(1.8, 2.2, f.t), up = smooth(f.t / 0.35); g.font = body(15, 700); const pw = Math.min(this.v.w - 20, g.measureText(f.name).width + 84), x = clamp(f.x * this.k, pw / 2 + 10, this.v.w - pw / 2 - 10), y = clamp(f.y * this.k - 40 - up * 34 * u, 84, this.v.h - 60);
    g.globalAlpha = a; plate(g, x - pw / 2, y, pw, 52, 11); g.save(); g.translate(x - pw / 2 + 34, y + 26); drawFindArt(g, f.id, 15); g.restore(); label(g, f.name, x + 22, y + 26.5, body(15, 700), C.white); g.globalAlpha = 1;
  }
  private drawCat(g: G) {
    const c = this.cat, fur = '#e39a45', dark = '#b96a26'; g.save(); g.translate(c.x, c.y); g.lineCap = 'round';
    if (c.mode === 'run') {
      g.rotate(c.rot); const s = Math.sin(c.t * 24); g.fillStyle = 'rgba(16,24,10,.35)'; oval(g, 3, 9, 31, 12);
      g.strokeStyle = fur; g.lineWidth = 7; for (const [lx, q, p] of [[14, 1, 1], [14, -1, -1], [-15, 1, -1], [-15, -1, 1]] as const) { g.beginPath(); g.moveTo(lx, q * 6); g.lineTo(lx + s * p * 14, q * 10); g.stroke(); }
      g.lineWidth = 6; g.beginPath(); g.moveTo(-24, 0); g.quadraticCurveTo(-40, s * 7, -52, s * -9); g.stroke(); g.fillStyle = fur; oval(g, 0, 0, 27, 11); g.strokeStyle = dark; g.lineWidth = 3; for (let i = -2; i < 3; i++) { g.beginPath(); g.moveTo(i * 8 - 2, -8); g.quadraticCurveTo(i * 8 + 2, 0, i * 8 - 2, 8); g.stroke(); }
      g.translate(29, 0); this.catHead(g, fur, dark, 1); g.restore(); return;
    }
    const b = 1 + Math.sin(this.t * 1.9) * 0.018; g.scale(b, b); g.fillStyle = 'rgba(80,16,10,.35)'; oval(g, 3, 6, 31, 24);
    g.fillStyle = fur; oval(g, 0, 0, 30, 23, 0.1); g.fillStyle = 'rgba(255,236,190,.34)'; oval(g, -6, -8, 18, 9, -0.2);
    g.strokeStyle = dark; g.lineWidth = 3.4; for (let i = 0; i < 6; i++) { const a = -2.7 + i * 0.42; g.beginPath(); g.moveTo(Math.cos(a) * 28, Math.sin(a) * 21); g.quadraticCurveTo(Math.cos(a + 0.12) * 20, Math.sin(a + 0.12) * 15, Math.cos(a) * 14, Math.sin(a) * 9); g.stroke(); }
    g.strokeStyle = dark; g.lineWidth = 10; g.beginPath(); g.arc(0, 1, 23, 0.5, 2.5 + (c.stir > 0.3 ? Math.sin(this.t * 14) * 0.12 : 0)); g.stroke(); g.strokeStyle = fur; g.lineWidth = 7; g.beginPath(); g.arc(0, 1, 23, 0.5, 2.3); g.stroke(); g.fillStyle = C.white; const te = 2.5; disc(g, Math.cos(te) * 23, 1 + Math.sin(te) * 23, 4.4);
    g.save(); g.translate(13, 4); g.rotate(0.5 + (c.stir > 0.55 ? -0.25 : 0)); this.catHead(g, fur, dark, c.mode === 'settle' ? 0.5 : c.stir); g.restore(); g.restore();
    const k = 11;
    if (c.stir > 0.04) { g.lineWidth = 6.5; g.strokeStyle = 'rgba(18,41,95,.65)'; g.beginPath(); g.arc(c.x, c.y, 47, 0, TAU); g.stroke(); g.lineWidth = 4; g.strokeStyle = mix(C.mustard, C.tomato, c.stir); g.beginPath(); g.arc(c.x, c.y, 47, -Math.PI / 2, -Math.PI / 2 + TAU * c.stir); g.stroke(); }
    else if (c.mode === 'sleep') for (let i = 0; i < 3; i++) { const f = (this.t * 0.42 + i / 3) % 1; g.globalAlpha = Math.sin(f * Math.PI) * 0.95; label(g, 'z', c.x + 24 + f * 17 + Math.sin(f * 6) * 3, c.y - 17 - f * 34, sign(k + f * 9), C.white); }
    g.globalAlpha = 1;
  }
  private catHead(g: G, fur: string, dark: string, wake: number) {
    const tw = wake > 0.2 ? Math.sin(this.t * 17) * 2 : 0; g.fillStyle = dark; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-3, s * 5); g.lineTo(-8 + tw, s * 16); g.lineTo(5, s * 11); g.fill(); g.fillStyle = '#f0a9a0'; g.beginPath(); g.moveTo(-1, s * 7); g.lineTo(-5 + tw, s * 13); g.lineTo(3, s * 10); g.fill(); g.fillStyle = dark; }
    g.fillStyle = fur; oval(g, 0, 0, 12.5, 12); g.fillStyle = '#fff2dc'; oval(g, 8, 0, 5, 5.5); g.fillStyle = '#c4574a'; disc(g, 12, 0, 1.8);
    for (const s of [-1, 1]) if (wake > 0.5) { g.fillStyle = '#d6e86a'; disc(g, 5, s * 5.4, 3); g.fillStyle = '#1a1a1a'; oval(g, 5.6, s * 5.4, 2.2, 1); } else { g.strokeStyle = '#6b3a16'; g.lineWidth = 1.7; g.beginPath(); g.arc(4, s * 5.4, 2.6, -1.2, 1.2); g.stroke(); }
  }
  private drawGnome(g: G) {
    const wob = this.power > 0.2 && !this.env.still ? noise(this.t * 26) * 1.1 : 0; g.save(); g.translate(this.gx, this.gy); g.rotate(this.dir);
    const d = Math.min(60, Math.hypot(this.px - this.gx, this.py - this.gy)), tip = Math.max(20, d - 3);
    g.fillStyle = 'rgba(16,30,14,.36)'; oval(g, 2, 9, 25, 21); g.lineCap = 'round'; g.strokeStyle = 'rgba(16,30,14,.3)'; g.lineWidth = 10; g.beginPath(); g.moveTo(8, 20); g.lineTo(tip + 3, 8); g.stroke();
    // Backpack engine, hose, tube.
    g.fillStyle = '#e8761f'; rr(g, -27, -13, 17, 26, 5); g.fill(); g.fillStyle = 'rgba(255,240,200,.5)'; rr(g, -25, -11, 5, 22, 2.5); g.fill(); g.fillStyle = C.ink; for (let i = -2; i < 3; i++) g.fillRect(-19, i * 4 - 1, 7, 2);
    g.fillStyle = C.cobalt; oval(g, -2, 0, 14, 20); g.fillStyle = 'rgba(255,255,255,.16)'; oval(g, -4, -8, 9, 9);
    g.strokeStyle = '#2b2f38'; g.lineWidth = 9; g.beginPath(); g.moveTo(-15, 11); g.quadraticCurveTo(0, 26, 13, 13 + wob); g.lineTo(tip, 1 + wob); g.stroke(); g.strokeStyle = '#59606e'; g.lineWidth = 3; g.beginPath(); g.moveTo(14, 11 + wob); g.lineTo(tip - 2, wob - 1); g.stroke(); g.strokeStyle = C.mustard; g.lineWidth = 11; g.beginPath(); g.moveTo(tip - 3, 1.5 + wob); g.lineTo(tip, 1 + wob); g.stroke();
    g.strokeStyle = C.cobalt; g.lineWidth = 8; g.beginPath(); g.moveTo(1, 16); g.lineTo(15, 13 + wob); g.moveTo(1, -16); g.quadraticCurveTo(16, -14, 21, 5 + wob); g.stroke(); g.fillStyle = '#f0c29b'; disc(g, 16, 12 + wob, 4.6); disc(g, 21, 6 + wob, 4.6);
    // Beard, nose, and the hat from above.
    g.fillStyle = C.white; oval(g, 9, 0, 9, 9.5); g.fillStyle = '#f0b28b'; disc(g, 14, 0, 3.7); g.fillStyle = '#a8261a'; disc(g, -1, 0, 13.5); g.fillStyle = C.tomato; disc(g, -1.6, -0.8, 12);
    const tx = -8 + Math.sin(this.t * 3) * 1.2; g.fillStyle = '#f0604a'; g.beginPath(); g.moveTo(6, -7.5); g.quadraticCurveTo(-3, -4, tx - 7, -3); g.quadraticCurveTo(tx - 11, 0, tx - 7, 3); g.quadraticCurveTo(-3, 3, 5, 6.5); g.quadraticCurveTo(9, 0, 6, -7.5); g.fill(); g.fillStyle = 'rgba(255,230,210,.5)'; oval(g, -2, -3.4, 7, 1.8, 0.16); g.restore();
    // Pointer mark: exact, no smoothing.
    g.strokeStyle = 'rgba(18,41,95,.55)'; g.lineWidth = 4; g.beginPath(); g.arc(this.px, this.py, 9, 0, TAU); g.stroke(); g.strokeStyle = C.white; g.lineWidth = 2; g.beginPath(); g.arc(this.px, this.py, 9, 0, TAU); g.stroke();
  }
  private drawGust(g: G) {
    const { v } = this, on = this.gust > 0, w = on ? Math.sin(Math.PI * clamp(1 - this.gust / this.gustLen)) : this.gustWarn > 0 ? 0.35 : 0; if (w <= 0) return;
    const c = Math.cos(this.gustA), s = Math.sin(this.gustA), D = Math.hypot(v.w, v.h); g.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const f = (this.t * (on ? 0.75 : 0.35) + i * 0.618) % 1, off = (((i * 0.377) % 1) - 0.5) * D, x = v.w / 2 + c * (f - 0.5) * D * 1.2 - s * off, y = v.h / 2 + s * (f - 0.5) * D * 1.2 + c * off, L = (80 + (i % 4) * 46) * v.u, b = Math.sin(this.t * 3 + i) * 12 * v.u;
      g.strokeStyle = `rgba(255,255,255,${(0.42 * w * Math.sin(f * Math.PI)).toFixed(3)})`; g.lineWidth = (1.6 + (i % 3)) * v.u; g.beginPath(); g.moveTo(x - c * L, y - s * L); g.quadraticCurveTo(x - s * b, y + c * b, x + c * L, y + s * L); g.stroke();
    }
    if (this.gustWarn > 0) { const px = v.w / 2, py = this.env.ctx.race ? 154 : 100; g.fillStyle = 'rgba(12,20,46,.72)'; rr(g, px - 66, py - 17, 132, 34, 17); g.fill(); label(g, 'Gust', px - 14, py + 0.5, body(16, 700), C.white); g.save(); g.translate(px + 32, py); g.rotate(this.gustA); g.fillStyle = C.mustard; g.beginPath(); g.moveTo(13, 0); g.lineTo(-7, -9); g.lineTo(-3, 0); g.lineTo(-7, 9); g.fill(); g.restore(); }
  }

  hud() {
    const n = this.onTarp + this.onBin;
    return { left: { value: `${Math.round((n / this.n) * 100)}%`, label: 'cleared' }, right: { value: this.finds.length ? `${this.finds.filter((f) => f.state === 2).length}/${this.finds.length}` : 'none', label: 'finds' } };
  }
  points() { return (this.onTarp + this.onBin * 1.5 - this.wilted * 2 - this.wakes * 15) * 10; }
  result() {
    const n = this.onTarp + this.onBin, share = (this.onTarp + this.onBin * (this.env.mastery >= 20 ? 2 : 1.5)) / this.n, got = this.finds.filter((f) => f.state === 2);
    const score = Math.max(0, curve(share, 0.355, 1.7) - this.wilted * 0.6 - this.wakes * 5);
    return {
      score: Math.round(score), headline: n ? `${n} leaves herded, ${this.wakes ? 'cat furious' : 'cat still asleep'}` : 'The leaves remain at large',
      stats: [
        { label: 'Garden cleared', value: `${Math.round((n / this.n) * 100)}%` }, { label: 'In the compost', value: String(this.onBin) },
        { label: 'Flowers lost', value: String(this.wilted) }, { label: 'Cat woken', value: this.wakes === 1 ? 'Once' : this.wakes ? `${this.wakes} times` : 'Never' },
      ],
      found: got.map((f) => f.id),
    };
  }
  probe() {
    const l: { x: number; y: number }[] = []; for (let i = 0; i < this.n; i++) if (this.live[i] === 1) l.push({ x: this.x[i]!, y: this.y[i]! });
    const put = (i: number, x: number, y: number) => { this.x[i] = x; this.y[i] = y; this.z[i] = this.vx[i] = this.vy[i] = this.vz[i] = 0; this.live[i] = 1; };
    return { put, k: this.k, W: this.W, H: this.H, leaves: l, tarp: { ...this.tarp }, cat: { x: this.cat.x, y: this.cat.y, stir: this.cat.stir }, beds: this.beds.map((b) => ({ x: b.x, y: b.y, rx: b.rx, ry: b.ry })), finds: this.finds.filter((f) => f.state === 1).map((f) => ({ x: f.x, y: f.y })) };
  }
  dispose() { freeCanvas(this.bg, this.canopy, this.heap, ...this.sprites, ...this.shade, ...this.flowerArt); }
}

const FLOWER_COLS = ['#f4f0e6', '#e9577b', '#f7b92b', '#7a5bc0', '#e23d28'];
const pickBy = <T>(a: readonly T[], f: number): T => a[Math.floor(f * a.length) % a.length]!;

/** Four real silhouettes: maple, oak, birch, ginkgo. */
function leafSprite(shape: number, col: string, seed: number, flat = false): HTMLCanvasElement {
  return layer(64, 64, 1, (g) => {
    g.translate(32, 32); g.beginPath();
    if (shape === 0) { const p = [[0, -29], [5, -17], [13, -21], [11, -10], [27, -10], [19, 0], [24, 8], [9, 9], [2, 17], [-2, 17], [-9, 9], [-24, 8], [-19, 0], [-27, -10], [-11, -10], [-13, -21], [-5, -17]]; for (const [x, y] of p) g.lineTo(x!, y!); }
    else if (shape === 1) { g.moveTo(0, -28); for (let i = 0; i < 4; i++) { const y = -24 + i * 11; g.quadraticCurveTo(19 - i * 1.5, y - 2, 13 - i, y + 7); g.quadraticCurveTo(7, y + 9, 8, y + 11); } g.lineTo(0, 22); for (let i = 3; i >= 0; i--) { const y = -24 + i * 11; g.lineTo(-8, y + 11); g.quadraticCurveTo(-7, y + 9, -13 + i, y + 7); g.quadraticCurveTo(-19 + i * 1.5, y - 2, i ? -8 : 0, i ? y : -28); } }
    else if (shape === 2) { g.moveTo(0, -28); g.bezierCurveTo(17, -15, 21, 5, 0, 20); g.bezierCurveTo(-21, 5, -17, -15, 0, -28); }
    else { g.moveTo(0, 18); g.quadraticCurveTo(-14, -2, -27, -9); g.quadraticCurveTo(-17, -27, -2, -21); g.lineTo(0, -10); g.lineTo(2, -21); g.quadraticCurveTo(17, -27, 27, -9); g.quadraticCurveTo(14, -2, 0, 18); }
    g.closePath(); if (flat) { g.fillStyle = col; g.fill(); return; }
    const l = g.createLinearGradient(-22, -26, 20, 22); l.addColorStop(0, mix(col, '#fff0b0', 0.42)); l.addColorStop(0.5, col); l.addColorStop(1, mix(col, '#4a1a10', 0.36)); g.fillStyle = l; g.fill();
    g.save(); g.clip(); g.fillStyle = 'rgba(80,20,10,.16)'; g.fillRect(0, -32, 32, 64); g.strokeStyle = 'rgba(255,236,170,.55)'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(0, -24); g.lineTo(0, 20); for (let i = 0; i < 3; i++) { const y = 8 - i * 10; g.moveTo(0, y); g.lineTo(15, y - 11); g.moveTo(0, y); g.lineTo(-15, y - 11); } g.stroke();
    if (seed % 3 === 0) { g.fillStyle = 'rgba(90,40,16,.4)'; disc(g, 7, -5, 2.6); disc(g, -8, 3, 2); } g.restore();
    g.strokeStyle = mix(col, '#4a1a10', 0.45); g.lineWidth = 2.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 16); g.quadraticCurveTo(1, 24, 4, 29); g.stroke();
  });
}
function flowerSprite(col: string): HTMLCanvasElement {
  return layer(56, 56, 1, (g) => {
    g.translate(28, 28); for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + r * 0.39, d = r ? 10 : 16; g.fillStyle = mix(col, r ? '#ffffff' : '#2a1430', r ? 0.18 : 0.14); oval(g, Math.cos(a) * d, Math.sin(a) * d, r ? 8 : 11, r ? 5 : 6.6, a); }
    g.fillStyle = col === '#f7b92b' ? '#6b3a16' : C.mustard; disc(g, 0, 0, 6.6); g.fillStyle = 'rgba(255,255,255,.45)'; disc(g, -2, -2, 2.4);
  });
}
/** Little pictures of the finds, about 2r across. */
function drawFindArt(g: G, id: string, r: number) {
  g.save(); g.scale(r / 17, r / 17); g.lineCap = 'round'; g.lineJoin = 'round';
  switch (id) {
    case 'leaf-sock': g.fillStyle = C.white; g.beginPath(); g.moveTo(-6, -16); g.lineTo(6, -16); g.lineTo(6, 2); g.lineTo(15, 8); g.quadraticCurveTo(16, 16, 6, 15); g.lineTo(-7, 8); g.fill(); g.fillStyle = C.tomato; g.fillRect(-6, -16, 12, 4); g.fillRect(-6, -8, 12, 3); break;
    case 'leaf-ball': g.fillStyle = C.tomato; disc(g, 0, 0, 14); g.fillStyle = C.white; g.beginPath(); g.arc(0, 0, 14, -0.5, 0.5); g.quadraticCurveTo(0, 0, 12, -7); g.fill(); g.beginPath(); g.arc(0, 0, 14, 2.6, 3.6); g.quadraticCurveTo(0, 0, -12, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,.6)'; oval(g, -5, -7, 4, 2.4, -0.6); break;
    case 'leaf-teaspoon': g.strokeStyle = '#cfd6da'; g.lineWidth = 4; g.beginPath(); g.moveTo(-2, 0); g.lineTo(15, 9); g.stroke(); g.fillStyle = '#e6ebed'; oval(g, -8, -4, 9, 6, 0.5); g.fillStyle = '#9aa5ab'; oval(g, -7, -3, 5.5, 3.4, 0.5); break;
    case 'leaf-hedgehog': g.fillStyle = '#6b4a2c'; g.beginPath(); for (let i = 0; i <= 16; i++) { const a = Math.PI + (i / 16) * Math.PI, d = i % 2 ? 16 : 11; g.lineTo(Math.cos(a) * d, 7 + Math.sin(a) * d); } g.fill(); g.fillStyle = '#e0b989'; g.beginPath(); g.moveTo(8, 7); g.lineTo(18, 7); g.lineTo(9, -3); g.fill(); g.fillStyle = C.ink; disc(g, 18, 6, 2); disc(g, 11, 1, 1.5); break;
    case 'leaf-key': g.strokeStyle = '#c99a3a'; g.lineWidth = 4; g.beginPath(); g.arc(-8, 0, 6, 0, TAU); g.moveTo(-2, 0); g.lineTo(15, 0); g.moveTo(14, 0); g.lineTo(14, 6); g.moveTo(8, 0); g.lineTo(8, 5); g.stroke(); break;
    case 'leaf-dentures': g.fillStyle = '#e88f92'; g.beginPath(); g.arc(0, 2, 15, Math.PI, 0); g.quadraticCurveTo(8, 6, 0, 0); g.quadraticCurveTo(-8, 6, -15, 2); g.fill(); g.fillStyle = C.white; for (let i = 0; i < 7; i++) { const a = Math.PI + 0.25 + i * 0.44; rr(g, Math.cos(a) * 11 - 2.4, Math.sin(a) * 9 + 3, 4.8, 7, 1.6); g.fill(); } break;
    case 'leaf-goldcan': g.fillStyle = '#d9b04a'; rr(g, -10, -14, 20, 28, 3); g.fill(); g.fillStyle = '#fff1bf'; g.fillRect(-7, -13, 3, 26); g.fillStyle = '#2f7a6a'; g.fillRect(-10, -7, 20, 14); g.fillStyle = C.white; oval(g, 0, 0, 7, 4.6); g.fillStyle = '#a8572c'; oval(g, 0, 0, 3.6, 2.2, 0.5); g.fillStyle = '#f7dc8a'; oval(g, 0, -14, 10, 2.6); break;
    default: g.fillStyle = '#9a9184'; g.beginPath(); g.moveTo(0, -19); g.lineTo(9, 0); g.lineTo(-9, 0); g.fill(); g.fillStyle = '#c4bbab'; disc(g, 0, 1, 7); g.fillStyle = '#b3aa9b'; rr(g, -9, 4, 18, 13, 5); g.fill(); g.fillStyle = '#ded6c8'; g.beginPath(); g.moveTo(-7, 2); g.lineTo(7, 2); g.lineTo(0, 14); g.fill(); g.fillStyle = '#6d9a4a'; oval(g, -6, 12, 4, 2.4); break;
  }
  g.restore();
}

export const leaves: QuestModule = {
  id: 'leaves',
  mount: (host, ctx) => mountGame(host, ctx, {
    title: 'Leaf Blower', seconds: 65, touchLift: 70, toEdges: true,
    line: 'Hold to blow. Herd the leaves onto the tarp or into the compost. Spare the flowers and let the cat sleep.',
    toys: ['wide nozzle', 'bigger tarp', 'soft muffler', 'double-value compost'],
  }, (env) => new Leaves(env)),
};
