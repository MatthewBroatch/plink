import * as THREE from 'three';
import type { LocalId } from '../content/locals';
import type { HitReward } from '../core/types';
import { Builder, COIN_COLORS, PAL } from './geo';
import type { Shape } from './hit';
import type { Stage } from './modes';
import type { Hit, Target } from './targets';

// ---------- What they look like ----------
export const LOCAL_IDS: readonly LocalId[] = ['hotdog', 'boulder', 'gull', 'gnome'];
const BUN = 0xe0a24e, SAUSAGE = 0xb8432a, ROCK = 0x8790a3, SLATE = [ROCK, 0xaab2c2, 0x666f82, 0xc9cfdb] as const;
/** Facing +x, wheels and all. Middle of it at the origin. */
function hotdog(): THREE.BufferGeometry {
  const b = new Builder(), q = Math.PI / 2;
  const roll = (r: number, l: number, c: number, y: number, z: number, sy = 1): void => { b.add(new THREE.CapsuleGeometry(r, l, 4, 9), c, 0, y, z, { rz: q, sx: sy }); };
  roll(0.17, 0.62, BUN, -0.02, -0.13); roll(0.17, 0.62, BUN, -0.02, 0.13); roll(0.135, 0.86, SAUSAGE, 0.1, 0, 1);
  b.box(0.72, 0.06, 0.2, 0xc4863a, 0, -0.17, 0);
  // Mustard, in one long wiggle.
  for (let i = 0; i < 9; i++) b.bar(-0.4 + i * 0.09, 0.235, i % 2 ? 0.055 : -0.055, -0.31 + i * 0.09, 0.235, i % 2 ? -0.055 : 0.055, 0.028, PAL.mustard, 4);
  for (const x of [-0.3, 0.3]) { b.cyl(0.03, 0.03, 0.5, 5, PAL.metalDark, x, -0.24, 0, { rx: q }); for (const s of [-1, 1]) b.cyl(0.13, 0.13, 0.07, 10, PAL.rubber, x, -0.24, s * 0.25, { rx: q }).cyl(0.06, 0.06, 0.08, 7, PAL.white, x, -0.24, s * 0.255, { rx: q }); }
  // Eyes on the front end, wide open. It has seen the grill.
  for (const s of [-1, 1]) b.ico(0.075, 1, PAL.white, 0.43, 0.25, s * 0.08).ico(0.036, 0, 0x1d2333, 0.485, 0.265, s * 0.085);
  return b.build();
}
/** One lump, a metre across. The pieces are the same lump, smaller. */
function boulder(): THREE.BufferGeometry {
  // Slate, not sandstone: it has to show up against the cliffs. The face goes round with it.
  const b = new Builder().ico(0.5, 1, ROCK, 0, 0, 0, { rough: 0.075, jitter: 0.13 }).ico(0.2, 0, SLATE[1], 0.3, 0.3, 0.12, { rough: 0.03, jitter: 0.1 }).ico(0.17, 0, SLATE[2], -0.36, -0.12, 0.16, { rough: 0.03, jitter: 0.1 }).ico(0.15, 0, SLATE[1], -0.12, 0.4, 0.1, { rough: 0.02, jitter: 0.1 });
  for (const s of [-1, 1]) b.ico(0.095, 1, PAL.white, s * 0.15, 0.08, 0.45).ico(0.045, 0, 0x1d2333, s * 0.13, 0.065, 0.54).box(0.25, 0.07, 0.1, 0x3d4454, s * 0.16, 0.19, 0.49, { rz: s * 0.38 });
  return b.box(0.24, 0.045, 0.08, 0x3d4454, 0, -0.17, 0.47).build();
}
/** Facing +x with your coin. Drawn twice, wings up and wings down, and swapped to flap. */
function gull(up: boolean): THREE.BufferGeometry {
  const b = new Builder(), grey = 0x9fb0c4;
  b.ico(0.22, 1, PAL.white, 0, 0, 0, { sx: 1.7, sy: 0.9 }).ico(0.15, 1, PAL.white, 0.36, 0.13, 0).cone(0.055, 0.24, 5, 0xf39a1e, 0.55, 0.11, 0, { rz: -Math.PI / 2 }).box(0.22, 0.04, 0.2, 0x3a4252, -0.42, 0.04, 0, { rz: -0.15 });
  for (const s of [-1, 1]) {
    b.ico(0.032, 0, 0x1d2333, 0.42, 0.18, s * 0.115).box(0.11, 0.025, 0.03, 0x3a4252, 0.42, 0.225, s * 0.11, { rz: -0.35 }).bar(-0.08, -0.16, s * 0.07, -0.16, -0.3, s * 0.07, 0.018, 0xf39a1e, 4);
    const y = up ? 0.42 : -0.24, tip = up ? 0.55 : -0.42;
    b.bar(0.03, 0.08, s * 0.12, 0, 0.08 + y * 0.62, s * 0.5, 0.1, grey, 4).bar(0, 0.08 + y * 0.62, s * 0.5, -0.12, 0.08 + tip, s * 0.86, 0.075, grey, 4).ico(0.08, 0, 0x3a4252, -0.13, 0.08 + tip, s * 0.88);
  }
  b.cyl(0.13, 0.13, 0.03, 14, COIN_COLORS[3], 0.7, 0.03, 0, { rx: Math.PI / 2 }).cyl(0.095, 0.095, 0.036, 12, 0xc98a08, 0.7, 0.03, 0, { rx: Math.PI / 2 });
  return b.build();
}
/** Facing the player. Hat inside the helmet, somehow. */
function gnome(): THREE.BufferGeometry {
  const b = new Builder(), suit = 0xe9edf3, q = Math.PI / 2;
  b.cyl(0.2, 0.26, 0.4, 9, suit, 0, -0.1, 0).cyl(0.265, 0.265, 0.06, 9, PAL.cobalt, 0, -0.16, 0).box(0.09, 0.08, 0.03, PAL.mustard, 0, -0.16, 0.26).box(0.14, 0.1, 0.05, PAL.tomato, 0.0, 0.02, 0.215);
  b.box(0.3, 0.36, 0.14, PAL.metalDark, 0, -0.04, -0.26).cone(0.06, 0.12, 7, PAL.rubber, -0.08, -0.28, -0.26).cone(0.06, 0.12, 7, PAL.rubber, 0.08, -0.28, -0.26);
  for (const s of [-1, 1]) b.bar(s * 0.2, 0.03, 0, s * 0.44, s > 0 ? 0.26 : -0.1, 0.06, 0.075, suit, 6).ico(0.09, 1, PAL.tomato, s * 0.46, s > 0 ? 0.29 : -0.12, 0.07).bar(s * 0.11, -0.28, 0, s * 0.17, -0.48, 0.03, 0.085, suit, 6).box(0.16, 0.09, 0.24, PAL.tomato, s * 0.18, -0.53, 0.06);
  // Face, beard and hat, then the helmet as a ring and a neck, so the glass needs no see-through.
  b.ico(0.16, 1, PAL.skin, 0, 0.27, 0.02).ico(0.15, 1, PAL.white, 0, 0.17, 0.1, { sy: 1.1, sz: 0.6 }).ico(0.045, 0, 0xe58a70, 0, 0.27, 0.18).cone(0.16, 0.34, 9, PAL.tomato, 0, 0.5, 0, { rx: -0.12 });
  for (const s of [-1, 1]) b.ico(0.028, 0, 0x1d2333, s * 0.07, 0.31, 0.155);
  b.cyl(0.24, 0.27, 0.07, 12, PAL.metal, 0, 0.1, 0).add(new THREE.TorusGeometry(0.31, 0.032, 6, 22), 0xbfe3f5, 0, 0.35, 0).add(new THREE.TorusGeometry(0.31, 0.022, 5, 20), 0xbfe3f5, 0, 0.35, 0, { ry: q }).bar(0.27, 0.45, 0, 0.36, 0.74, 0, 0.014, PAL.metal, 4).ico(0.04, 0, PAL.mustard, 0.36, 0.76, 0);
  return b.build();
}
/** In the order of LOCAL_IDS, then the gull with its wings down. */
export const localGeometries = (): THREE.BufferGeometry[] => [hotdog(), boulder(), gull(true), gnome(), gull(false)];
export const localGeometry = (id: LocalId): THREE.BufferGeometry => (id === 'hotdog' ? hotdog() : id === 'boulder' ? boulder() : id === 'gull' ? gull(true) : gnome());
const DOWN = 4;
/** What counts as a hit. A little rounder than what is drawn: they are all on the move. */
export const LOCAL_SHAPES: readonly Shape[] = [
  { type: 'poly', pts: [[-0.6, 0.1], [-0.5, 0.27], [0.5, 0.34], [0.62, 0.12], [0.5, -0.32], [0.3, -0.4], [-0.3, -0.4], [-0.5, -0.3]] },
  { type: 'ellipsoid', rx: 0.54, ry: 0.54 }, { type: 'ellipsoid', rx: 0.52, ry: 0.4 }, { type: 'ellipsoid', rx: 0.42, ry: 0.68 },
];

// ---------- What they do ----------
const Z = -9.3, rand = (a: number, b: number): number => a + Math.random() * (b - a), clamp = THREE.MathUtils.clamp;
/** Hits each one takes. The boulder's come from its pieces: one, two, four. */
const HITS: Record<LocalId, number> = { hotdog: 5, boulder: 7, gull: 4, gnome: 5 };
/** Seconds before it has had enough and leaves. */
const STAYS: Record<LocalId, number> = { hotdog: 15, boulder: 18, gull: 15, gnome: 20 };
const ROCKS = [1.15, 0.78, 0.5];
interface Body { t: Target; x: number; y: number; vx: number; vy: number; a: number; w: number; size: number; hop: number }

/** The enemy that belongs to this stop. One at a time: it comes, takes its hits or leaves, and is back in a while. */
export class Local {
  /** Everything of it that can still be shot. */
  private all: Body[] = []; private bye: Body[] = [];
  private id: LocalId | null = null; private next = 0.8; private every = 0; private since = 0; private hits = 0; private time = 0;
  constructor(private s: Stage) {}
  get here(): boolean { return this.all.length > 0; }

  update(dt: number, id: LocalId | null, every: number): void {
    const known = this.s.known; this.time += dt;
    if (id !== this.id) { this.drop(); this.id = id; this.next = id && known.local !== id ? 0.4 : every * rand(0.3, 0.6); known.local = id; }
    this.every = every;
    for (const b of [...this.bye]) this.leave(b, dt);
    if (!id) return;
    if (!this.all.length) { this.next -= dt; if (this.next <= 0) this.arrive(id); return; }
    this.since += dt;
    const going = this.since > STAYS[id];
    for (const b of [...this.all]) { this[id](b, dt, going); if (going && this.outside(b)) this.free(b); }
    if (!this.all.length) this.rest();
  }
  private get edge(): number { return Math.min(9.5, this.s.sky(Z).edge); }
  /** Half-width it keeps to. In first person the player can look round, but the middle is where the cans are. */
  private get reach(): number { return Math.min(4.9, this.edge * 0.86); }
  private outside(b: Body): boolean { return Math.abs(b.x) > this.edge + 1.4 || b.y > this.s.sky(Z).top + 1.6; }
  private rest(): void { this.next = this.every * rand(0.8, 1.2); }

  private body(id: LocalId, x: number, y: number, size = 0, scale = 1): Body {
    const t = this.s.targets.spawn('local', x, y, Z, { variant: LOCAL_IDS.indexOf(id), scale, pop: 0 });
    const b: Body = { t, x, y, vx: 0, vy: 0, a: 0, w: 0, size, hop: 0 }; this.all.push(b); return b;
  }
  arrive(id: LocalId): void {
    this.drop(); this.id = id; this.since = 0; this.hits = 0;
    const side = Math.random() < 0.5 ? 1 : -1, x = -side * (this.edge + 0.9), a = this.s.sky(Z), sfx = this.s.api.sfx;
    if (id === 'hotdog') { const b = this.body(id, x, 2.4); b.vx = side * 3.4; sfx.play('yelp', { volume: 0.6, pan: -side * 0.6 }); }
    if (id === 'boulder') { const b = this.body(id, x, 4.2, 0, ROCKS[0]); b.vx = side * 2.4; b.w = -side * 2; sfx.play('miss', { volume: 1, pitch: 0.4, pan: -side * 0.6 }); }
    if (id === 'gull') { const b = this.body(id, x, a.y1, 0, 1.15); b.vx = side * 4; sfx.play('squawk', { volume: 0.7, pan: -side * 0.6 }); }
    if (id === 'gnome') { const b = this.body(id, x, (a.y0 + a.y1) / 2, 0, 1.05); b.vx = side * 1.7; b.vy = rand(-0.2, 0.2); b.w = -side * 0.7; sfx.play('whoosh', { volume: 0.5, pitch: 0.5, pan: -side * 0.6 }); }
  }

  // ---------- Moving about ----------
  private place(b: Body, yaw: number, roll: number, pitch = 0): void { const m = b.t.mesh; m.position.set(b.x, b.y, Z); m.rotation.set(pitch, yaw, roll); }
  /** Turned back at the edges, unless it is on its way out. */
  private turn(b: Body, going: boolean, bounce = 1): boolean {
    const X = this.reach; if (going || Math.abs(b.x) < X || Math.sign(b.vx) !== Math.sign(b.x)) return false;
    b.vx *= -bounce; return true;
  }
  /** Bounds along above the cans. The more it is hit, the more it wants to be somewhere else. */
  private hotdog(b: Body, dt: number, going: boolean): void {
    const calm = this.s.calm();
    if (this.turn(b, going)) this.s.api.sfx.play('squeal', { volume: 0.05, pitch: 2, pan: b.x / 8 });
    b.x += b.vx * dt; b.hop += dt * (1.15 + this.hits * 0.12);
    const u = b.hop % 1, y = 2.25 + (1.35 + this.hits * 0.12) * 4 * u * (1 - u); if (y < b.y && u < 0.1 && b.vy < 0) this.s.fx.burst(b.x, 1.95, Z, { n: 4, speed: 1.2, colors: [0xe8d9a8, PAL.white], size: 0.6, life: 0.4, up: 0.4 });
    b.vy = y - b.y; b.y = y; b.w *= Math.exp(-dt * 2.6); b.a += b.w * dt; if (Math.abs(b.w) < 1.5) b.a *= Math.exp(-dt * 8);
    const dir = Math.sign(b.vx), nose = calm ? 0 : (0.5 - u) * 0.75; this.place(b, dir > 0 ? -0.35 : Math.PI + 0.35, nose + b.a);
  }
  /** Bounces, for ever and to the same height, as no boulder ever did. */
  private boulder(b: Body, dt: number, going: boolean): void {
    const r = 0.5 * ROCKS[b.size]!, floor = 1.88 + r, high = [2.0, 1.9, 1.75][b.size]!; this.turn(b, going);
    b.vy -= 7.5 * dt; b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y < floor && b.vy < 0) { b.y = floor; b.vy = Math.sqrt(2 * 7.5 * high) * rand(0.86, 1.02); this.s.fx.burst(b.x, floor - r, Z, { n: 5 - b.size, speed: 1.5, colors: [0xe0c492, ROCK], size: 0.7, life: 0.5, up: 0.5 }); this.s.api.sfx.play('miss', { volume: 0.5 - b.size * 0.13, pitch: 0.5 + b.size * 0.2, pan: b.x / 8 }); }
    b.a += b.w * dt * (this.s.calm() ? 0.2 : 1); this.place(b, 0.4 + b.size, b.a, b.a * 0.4);
  }
  /** Swoops about over the cans with your coin, and never quite where you are pointing. */
  private gull(b: Body, dt: number, going: boolean): void {
    const a = this.s.sky(Z), t = this.time, mid = (a.y0 + a.y1) / 2 - 0.35, fast = 2.5 + this.hits * 0.45;
    if (going) b.vy += dt * 3; else { this.turn(b, false); b.vy += (mid + Math.sin(t * 1.9) * 0.85 - b.y) * 7 * dt - b.vy * 2.6 * dt; b.vx += (Math.sign(b.vx || 1) * fast - b.vx) * Math.min(1, dt * 2.2); if (Math.random() < dt * 0.35) b.vx = -Math.sign(b.vx) * fast * 0.8; }
    b.x += b.vx * dt; b.y += b.vy * dt;
    const flap = this.s.calm() ? 0.24 : Math.max(0.07, 0.13 - this.hits * 0.012); b.t.mesh.geometry = this.s.targets.form(t % (flap * 2) < flap ? LOCAL_IDS.indexOf('gull') : DOWN);
    this.place(b, b.vx > 0 ? -0.3 : Math.PI + 0.3, clamp(b.vy * 0.16, -0.45, 0.45));
  }
  /** Drifts. Shoot his left side and he goes right, turning as he goes: he keeps whatever push he is given. */
  private gnome(b: Body, dt: number, going: boolean): void {
    const a = this.s.sky(Z), low = a.y0 - 0.75; this.turn(b, going, 0.85);
    if (!going) { if ((b.y > a.y1 && b.vy > 0) || (b.y < low && b.vy < 0)) b.vy *= -0.85; b.vx += (clamp(b.vx, -2.6, 2.6) - b.vx) * dt; if (Math.abs(b.vx) < 0.5) b.vx += Math.sign(b.vx || 1) * dt * 0.4; } else b.vy += dt * 0.5;
    b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.w * dt * (this.s.calm() ? 0.3 : 1); b.w += (Math.sign(b.w || 1) * 0.6 - b.w) * dt * 0.25;
    this.place(b, Math.sin(this.time * 0.6) * 0.5, b.a);
  }

  // ---------- Being shot ----------
  hit(h: Hit, r: HitReward): void {
    const s = this.s, id = this.id!, b = this.all.find((q) => q.t === h.target); if (!b) return;
    const p = h.point, pan = clamp(p.x / 6, -0.6, 0.6), sfx = s.api.sfx, n = this.hits++, calm = s.calm(), last = id === 'boulder' ? this.all.length === 1 && b.size === 2 : this.hits >= HITS[id];
    s.hud.hitmark(true); s.fx.star(p, s.eye(), 0.6, PAL.mustard); s.hud.float(p, r.text, r.crit ? 'crit' : ''); sfx.play('plink', { pitch: 0.8 * 2 ** (n * 2 / 12), volume: 0.7, pan });
    // Which side it was hit on, as the player sees it, however it was turned.
    const ox = clamp((p.x - b.x) / 0.42, -1, 1), oy = clamp((p.y - b.y) / 0.68, -1, 1), away = Math.sign(-ox || b.vx || 1);
    if (id === 'hotdog') {
      sfx.play('yelp', { pitch: 1 + n * 0.09, volume: 0.9, pan }); s.fx.burst(p.x, p.y, p.z, { n: calm ? 5 : 16, speed: 3.4, colors: [0xd8301c, 0xd8301c, PAL.mustard], size: 0.9, life: 0.8, up: 1.4, dz: 1.2 });
      b.vx = -Math.sign(b.vx) * (3.4 + this.hits * 0.55); b.w = calm ? 0 : 15 * Math.sign(b.vx); b.a = 0;
    } else if (id === 'boulder') {
      sfx.play('dart', { pitch: 0.55 + b.size * 0.2, volume: 1.2, pan }); sfx.play('poof', { pitch: 0.7 + b.size * 0.2, volume: 0.5, pan });
      s.fx.burst(b.x, b.y, Z, { n: calm ? 6 : 22 - b.size * 5, speed: 4 - b.size * 0.6, colors: SLATE, size: 1.3 - b.size * 0.25, life: 0.9, up: 1.6 });
      this.free(b); if (b.size < 2) for (const k of [-1, 1]) { const c = this.body(id, b.x + k * 0.16, b.y, b.size + 1, ROCKS[b.size + 1]); c.vx = k * rand(1.5, 2.3) + b.vx * 0.25; c.vy = rand(2.6, 3.8); c.w = -k * rand(2, 5); }
    } else if (id === 'gull') {
      sfx.play('squawk', { pitch: 1 + n * 0.08, volume: 1, pan }); this.feathers(b, calm ? 3 : 9); b.vx = away * (5.5 + n); b.vy = rand(-1.5, 3);
    } else {
      sfx.play('miss', { pitch: 1.4, volume: 0.8, pan }); sfx.play('whoosh', { pitch: 0.7, volume: 0.6, pan }); s.fx.burst(p.x, p.y, p.z, { n: calm ? 4 : 12, speed: 2.4, colors: [PAL.white, 0xbfe3f5, PAL.metal], size: 0.7, life: 1.1, grav: 0.2 });
      b.vx += -ox * 2.6; b.vy += -oy * 1.5; b.w += clamp(ox * 5 + Math.sign(ox || 1) * 1.2, -6, 6);
    }
    if (last) this.beaten(b, p);
  }
  private feathers(b: Body, n: number): void { for (let i = 0; i < n; i++) this.s.bits.fling(b.x, b.y, Z, rand(-2.4, 2.4), rand(0, 3), rand(-1, 1.6), i % 3 ? PAL.white : 0x9fb0c4, rand(0.07, 0.12), rand(1.4, 2.4), 3.2, 2.2); }
  private beaten(b: Body, p: THREE.Vector3): void {
    const s = this.s, r = s.api.beaten(), calm = s.calm(), sfx = s.api.sfx, at = new THREE.Vector3(b.x, b.y, Z), id = this.id!;
    s.hud.hush(); s.hud.float(at, r.title, 'pop', 2.2, -36); s.hud.float(at, r.text, 'popsub', 2.2, -5); s.fx.star(at, s.eye(), 1.5, PAL.mustard, 0.16); sfx.play('golden', { volume: 0.7, pitch: 1.1 });
    if (id === 'hotdog') { s.sauce(at); sfx.play('splat'); s.fx.burst(at.x, at.y, at.z, { n: calm ? 8 : 30, speed: 5, colors: [BUN, BUN, SAUSAGE, PAL.mustard, 0xd8301c], size: 1.6, life: 1.3, up: 2.6 }); this.free(b); }
    if (id === 'boulder') s.fx.burst(p.x, p.y, p.z, { n: calm ? 8 : 34, speed: 5, colors: [ROCK, SLATE[3], PAL.mustard, PAL.white], size: 1, life: 1.2, up: 2.4 });
    if (id === 'gull') { this.feathers(b, calm ? 6 : 26); s.fx.burst(at.x, at.y, at.z, { n: calm ? 8 : 34, speed: 3.6, colors: [COIN_COLORS[3], COIN_COLORS[3], 0xffe89a, COIN_COLORS[1]], size: 1.2, life: 1.6, up: 2 }); for (let i = 0; i < 4; i++) sfx.play('plink', { pitch: 1.3 + i * 0.22, volume: 0.35 }); sfx.play('squawk', { pitch: 0.7, volume: 1.2 }); this.off(b); }
    if (id === 'gnome') { sfx.play('blower', { volume: 2, pitch: 1.4 }); sfx.play('squeal', { volume: 0.4, pitch: 0.7 }); s.fx.burst(at.x, at.y - 0.5, at.z, { n: calm ? 8 : 30, speed: 4, colors: [PAL.mustard, 0xff8a2a, PAL.white], size: 1.1, life: 0.9, grav: 0.2 }); this.off(b); }
    if (!this.all.length) this.rest();
  }
  /** Out of the fight, but still seen leaving. */
  private off(b: Body): void { this.all = this.all.filter((q) => q !== b); b.t.down = 1; b.hop = 0; b.vy = 1; this.bye.push(b); }
  private leave(b: Body, dt: number): void {
    b.hop += dt;
    if (b.t.kind !== 'local' || this.outside(b) || b.hop > 4) { this.bye = this.bye.filter((q) => q !== b); this.s.targets.release(b.t); return; }
    if (b.t.shape === LOCAL_SHAPES[2]) { b.vy += dt * 6; b.vx = Math.sin(b.hop * 11) * 3; b.t.mesh.geometry = this.s.targets.form(b.hop % 0.1 < 0.05 ? 2 : DOWN); b.x += b.vx * dt; b.y += b.vy * dt; this.place(b, b.vx > 0 ? -0.3 : Math.PI + 0.3, Math.sin(b.hop * 23) * 0.4); return; }
    // Rocket pack stuck on: round and round and up.
    b.vy += dt * 5; b.x += Math.cos(b.hop * 9) * 3.2 * dt; b.y += (b.vy + Math.sin(b.hop * 9) * 2) * dt; b.a += dt * (this.s.calm() ? 1 : 13); this.place(b, 0, b.a);
    if (Math.random() < dt * 50) this.s.fx.burst(b.x, b.y, Z, { n: 2, speed: 1.4, colors: [PAL.mustard, 0xff8a2a, PAL.white], size: 0.9, life: 0.7, grav: 0.1 });
  }
  private free(b: Body): void { this.all = this.all.filter((q) => q !== b); this.s.targets.release(b.t); }
  /** Gone without a word: a drill is starting, or the van is. */
  drop(): void { for (const b of [...this.all, ...this.bye]) this.s.targets.release(b.t); this.all = []; this.bye = []; }
}
