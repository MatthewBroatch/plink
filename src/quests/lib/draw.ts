import { TAU, clamp, lerp, rand } from './util';

export type G = CanvasRenderingContext2D;
export const C = {
  cobalt: '#1b3f8f', deep: '#12295f', lift: '#2d59bd', white: '#fbfaf3', tomato: '#e23d28', mustard: '#f7b92b',
  lawn: '#6fb344', darkLawn: '#3f7d33', sky: '#8ed0ee', ink: '#1a2233',
} as const;

export const sign = (px: number) => `400 ${Math.round(px)}px "Bowlby One", "Arial Black", sans-serif`;
export const body = (px: number, weight = 600) => `${weight} ${Math.max(13, Math.round(px))}px "Figtree Variable", Figtree, system-ui, sans-serif`;

export function makeCanvas(w: number, h: number): [HTMLCanvasElement, G] {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d')!];
}
/** Paint something once into an offscreen canvas, in CSS pixels. */
export function layer(w: number, h: number, scale: number, paint: (g: G) => void): HTMLCanvasElement {
  const [c, g] = makeCanvas(w * scale, h * scale);
  g.scale(c.width / Math.max(1, w), c.height / Math.max(1, h));
  paint(g);
  return c;
}
/** Give the memory back at once instead of waiting for the collector. */
export function freeCanvas(...cs: (HTMLCanvasElement | null | undefined)[]) {
  for (const c of cs) if (c) { c.width = 0; c.height = 0; }
}

export function rr(g: G, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}
export function disc(g: G, x: number, y: number, r: number) { g.beginPath(); g.arc(x, y, Math.max(0, r), 0, TAU); g.fill(); }
export function oval(g: G, x: number, y: number, rx: number, ry: number, rot = 0) {
  g.beginPath(); g.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU); g.fill();
}
export function vgrad(g: G, y0: number, y1: number, ...stops: [number, string][]) {
  const l = g.createLinearGradient(0, y0, 0, y1);
  for (const [o, c] of stops) l.addColorStop(o, c);
  return l;
}
export function rgrad(g: G, x: number, y: number, r0: number, r1: number, ...stops: [number, string][]) {
  const l = g.createRadialGradient(x, y, r0, x, y, r1);
  for (const [o, c] of stops) l.addColorStop(o, c);
  return l;
}
const hex = (c: string): [number, number, number] => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export function mix(a: string, b: string, t: number): string {
  const p = hex(a), q = hex(b);
  return '#' + p.map((v, i) => Math.round(clamp(lerp(v, q[i]!, t), 0, 255)).toString(16).padStart(2, '0')).join('');
}
export function alpha(c: string, a: number): string { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a.toFixed(3)})`; }

/** Soft round light, drawn with 'lighter'. */
export function glowSprite(color: string, size = 128, core = 0.12): HTMLCanvasElement {
  const [c, g] = makeCanvas(size, size);
  const h = size / 2;
  g.fillStyle = rgrad(g, h, h, 0, h, [0, alpha('#ffffff', 1)], [core * 0.7, alpha(mix(color, '#ffffff', 0.6), 0.95)],
    [core * 1.6, alpha(color, 0.5)], [0.5, alpha(color, 0.13)], [1, alpha(color, 0)]);
  g.fillRect(0, 0, size, size);
  return c;
}

/** Vitreous enamel sign: cobalt plate, white inset rule, a little sheen and shadow. */
export function plate(g: G, x: number, y: number, w: number, h: number, r = 12, color: string = C.cobalt) {
  g.save();
  g.fillStyle = 'rgba(8,14,34,.28)'; rr(g, x, y + 4, w, h, r); g.fill();
  g.fillStyle = vgrad(g, y, y + h, [0, mix(color, '#ffffff', 0.12)], [0.5, color], [1, mix(color, '#000000', 0.18)]);
  rr(g, x, y, w, h, r); g.fill();
  g.strokeStyle = C.white; g.lineWidth = 2;
  rr(g, x + 5, y + 5, w - 10, h - 10, Math.max(3, r - 5)); g.stroke();
  g.restore();
}
export function label(g: G, s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'center', base: CanvasTextBaseline = 'middle') {
  g.font = font; g.textAlign = align; g.textBaseline = base; g.fillStyle = color; g.fillText(s, x, y);
}
/** Text that stays readable on any scene. */
export function outlined(g: G, s: string, x: number, y: number, font: string, color: string, edge = 'rgba(10,18,44,.85)', w = 5) {
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = edge; g.lineWidth = w; g.strokeText(s, x, y);
  g.fillStyle = color; g.fillText(s, x, y);
}
export function wrap(g: G, s: string, font: string, max: number): string[] {
  g.font = font;
  const out: string[] = []; let line = '';
  for (const w of s.split(' ')) {
    const n = line ? line + ' ' + w : w;
    if (line && g.measureText(n).width > max) { out.push(line); line = w; } else line = n;
  }
  if (line) out.push(line);
  return out;
}

/** Fixed pool of simple particles. Shapes: 0 dot, 1 spark line, 2 petal/leaf bit, 3 ring. */
export class Particles {
  private n: number; private at = 0;
  private d: Float32Array; private col: string[];
  static S = 12;
  constructor(max: number) { this.n = max; this.d = new Float32Array(max * Particles.S); this.col = new Array<string>(max).fill('#fff'); }
  add(x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, shape = 0, grav = 0, drag = 0) {
    const i = this.at; this.at = (this.at + 1) % this.n;
    const o = i * Particles.S, d = this.d;
    d[o] = x; d[o + 1] = y; d[o + 2] = vx; d[o + 3] = vy; d[o + 4] = life; d[o + 5] = life; d[o + 6] = size;
    d[o + 7] = shape; d[o + 8] = grav; d[o + 9] = drag; d[o + 10] = rand(0, TAU); d[o + 11] = rand(-8, 8);
    this.col[i] = color;
  }
  burst(x: number, y: number, count: number, speed: number, life: number, size: number, colors: readonly string[], shape = 0, grav = 0, drag = 2) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU), s = speed * rand(0.35, 1);
      this.add(x, y, Math.cos(a) * s, Math.sin(a) * s, life * rand(0.6, 1), size * rand(0.6, 1.2), colors[i % colors.length]!, shape, grav, drag);
    }
  }
  update(dt: number) {
    const d = this.d;
    for (let o = 0; o < d.length; o += Particles.S) {
      if (d[o + 4]! <= 0) continue;
      d[o + 4]! -= dt;
      const k = Math.exp(-d[o + 9]! * dt);
      d[o + 2]! *= k; d[o + 3] = d[o + 3]! * k + d[o + 8]! * dt;
      d[o]! += d[o + 2]! * dt; d[o + 1]! += d[o + 3]! * dt; d[o + 10]! += d[o + 11]! * dt;
    }
  }
  draw(g: G) {
    const d = this.d;
    for (let i = 0; i < this.n; i++) {
      const o = i * Particles.S, life = d[o + 4]!;
      if (life <= 0) continue;
      const f = life / d[o + 5]!, x = d[o]!, y = d[o + 1]!, s = d[o + 6]!, shape = d[o + 7]!;
      g.globalAlpha = clamp(f * 1.6); g.fillStyle = g.strokeStyle = this.col[i]!;
      if (shape === 0) disc(g, x, y, s * (0.4 + 0.6 * f));
      else if (shape === 1) { g.lineWidth = s; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.lineTo(x - d[o + 2]! * 0.045, y - d[o + 3]! * 0.045); g.stroke(); }
      else if (shape === 2) oval(g, x, y, s, s * (0.25 + 0.4 * Math.abs(Math.sin(d[o + 10]! * 1.3))), d[o + 10]!);
      else { g.lineWidth = 2.5 * f; g.beginPath(); g.arc(x, y, s * (1.25 - f), 0, TAU); g.stroke(); }
    }
    g.globalAlpha = 1;
  }
  clear() { this.d.fill(0); }
}

interface Float { x: number; y: number; s: string; c: string; px: number; t: number; life: number }
/** Little rising labels ("+12", "Snap!"). */
export class Floats {
  private a: Float[] = [];
  add(x: number, y: number, s: string, c: string = C.white, px = 20, life = 0.95) {
    if (this.a.length > 24) this.a.shift();
    this.a.push({ x, y, s, c, px, t: 0, life });
  }
  update(dt: number) { for (const f of this.a) f.t += dt; if (this.a.length && this.a[0]!.t > this.a[0]!.life) this.a = this.a.filter((f) => f.t < f.life); }
  draw(g: G, w: number, still: boolean) {
    for (const f of this.a) {
      const k = f.t / f.life;
      if (k >= 1) continue;
      g.globalAlpha = clamp((1 - k) * 3);
      const pop = still ? 1 : 0.7 + 0.3 * clamp(f.t / 0.1) + 0.12 * Math.max(0, 1 - f.t / 0.2);
      g.font = sign(f.px * pop);
      const half = g.measureText(f.s).width / 2 + 8;
      const x = half * 2 > w ? w / 2 : clamp(f.x, half, w - half);
      outlined(g, f.s, x, Math.max(f.px, f.y - (still ? 14 : 46 * (1 - (1 - k) * (1 - k)))), sign(f.px * pop), f.c);
    }
    g.globalAlpha = 1;
  }
}
