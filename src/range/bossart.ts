import * as THREE from 'three';
import type { BossId } from '../content/bosses';
import { Builder, PAL } from './geo';

type Make = (b: Builder) => void;
type At = readonly [x: number, y: number, z: number];
/** Everything a boss is made of. It stands with its feet at the origin, about 3.4 high, and faces the player (+z). */
export interface BossArt {
  body: Make;
  /** Comes off when the driver has to show itself. */
  lid: { at: At; make: Make };
  /** Knocked off one at a time, in this order. */
  parts: { at: At; make: Make }[];
  /** Where a weak point can light up. */
  spots: At[];
  /** Where things are thrown from. */
  mouth: At;
  /** The driver, round its own middle, and where it pops up. */
  pilot: Make; seat: At;
  junk: Make[];
  chips: number[]; splat: string;
  /** How it carries itself. */
  walk: 'hop' | 'sway' | 'roll' | 'scuttle' | 'hover';
  /** What it sounds like when it is hurt, and how high. */
  cry: readonly ['yelp' | 'squawk' | 'deflate' | 'dart', number];
}
const INK = 0x1d2333, Q = Math.PI / 2;
/** A pair of cross eyes. `r` is the size of one and `gap` half the way between them. */
function eyes(b: Builder, y: number, z: number, r: number, gap: number, brow: number): void {
  for (const s of [-1, 1]) b.ico(r, 1, PAL.white, s * gap, y, z, { sz: 0.6 }).ico(r * 0.48, 1, INK, s * gap * 0.86, y - r * 0.1, z + r * 0.5, { sz: 0.5 }).box(r * 2.3, r * 0.5, r * 0.5, brow, s * gap, y + r * 0.95, z + r * 0.35, { rz: s * 0.38 });
}
/** A row of teeth, points down (or up), along x. */
function teeth(b: Builder, n: number, w: number, y: number, z: number, h: number, up = false): void {
  for (let i = 0; i < n; i++) b.cone((w / n) * 0.52, h, 4, PAL.white, -w / 2 + (w * (i + 0.5)) / n, y + (up ? h / 2 : -h / 2), z, { rz: up ? 0 : Math.PI, ry: Math.PI / 4 });
}
/** A ring round anything thrown, so it can always be made out against whatever threw it. */
const ringed = (make: Make): Make => (b) => { make(b); b.add(new THREE.TorusGeometry(0.4, 0.028, 5, 20), PAL.white).add(new THREE.TorusGeometry(0.44, 0.022, 5, 20), PAL.tomato); };

const GREEN = 0x3f8a4a, DARK = 0x2c6236, YELLOW = 0xf2b01e, STEEL = 0x5a626d, SHELL = 0xe0492e, BELLY = 0xf4a36a, HULL = 0xd5dbe6;

const binzilla: BossArt = {
  body(b) {
    b.cyl(1.72, 1.36, 2.35, 4, GREEN, 0, 1.45, 0, { ry: Math.PI / 4, sz: 0.78 }).cyl(1.86, 1.86, 0.2, 4, DARK, 0, 2.66, 0, { ry: Math.PI / 4, sz: 0.78 });
    for (const x of [-0.62, 0, 0.62]) b.box(0.09, 1.6, 0.08, DARK, x * 1.25, 0.95, 0.84, { rx: 0.085 });
    b.box(1.85, 0.64, 0.12, INK, 0, 1.38, 0.86, { rx: 0.085 }); teeth(b, 6, 1.75, 1.7, 1.0, 0.27); teeth(b, 6, 1.75, 1.07, 0.97, 0.25, true); eyes(b, 2.14, 0.98, 0.27, 0.45, DARK);
    b.box(0.5, 0.09, 0.42, PAL.tomato, 0.15, 1.12, 1.12, { rx: 0.35 });
    for (const s of [-1, 1]) b.cyl(0.34, 0.34, 0.2, 14, PAL.rubber, s * 0.86, 0.34, -0.35, { rz: Q }).cyl(0.16, 0.16, 0.22, 9, PAL.metal, s * 0.88, 0.34, -0.35, { rz: Q });
    // What is left of dinner.
    b.ico(0.2, 0, 0x8a6b3a, 0.8, 2.72, 0.5, { jitter: 0.1 }).bar(-0.9, 2.7, 0.5, -1.15, 2.25, 0.72, 0.06, 0xf3d64b, 5).bar(-1.15, 2.25, 0.72, -1.1, 1.95, 0.78, 0.045, 0xf3d64b, 5);
  },
  lid: { at: [0, 2.78, 0], make: (b) => { b.box(2.75, 0.16, 2.1, DARK, 0, 0.06, 0).box(2.4, 0.12, 1.75, GREEN, 0, 0.17, 0).bar(-0.75, 0.3, -0.92, 0.75, 0.3, -0.92, 0.07, DARK, 6); } },
  parts: [
    { at: [-1.38, 1.75, 0.25], make: (b) => { b.bar(0, 0, 0, -0.55, -0.35, 0.3, 0.11, PAL.metalDark, 6).bar(-0.55, -0.35, 0.3, -0.5, 0.35, 0.75, 0.1, PAL.metalDark, 6).cyl(0.2, 0.2, 0.52, 12, PAL.tomato, -0.5, 0.55, 0.8).cyl(0.21, 0.21, 0.05, 12, PAL.metal, -0.5, 0.82, 0.8).cyl(0.205, 0.205, 0.14, 12, PAL.white, -0.5, 0.55, 0.8); } },
    { at: [1.38, 1.75, 0.25], make: (b) => { b.bar(0, 0, 0, 0.55, -0.35, 0.3, 0.11, PAL.metalDark, 6).bar(0.55, -0.35, 0.3, 0.5, 0.35, 0.75, 0.1, PAL.metalDark, 6).cyl(0.2, 0.2, 0.52, 12, PAL.cobalt, 0.5, 0.55, 0.8).cyl(0.21, 0.21, 0.05, 12, PAL.metal, 0.5, 0.82, 0.8).cyl(0.205, 0.205, 0.14, 12, PAL.mustard, 0.5, 0.55, 0.8); } },
    { at: [0, 0.55, 0.88], make: (b) => { b.box(0.86, 0.36, 0.05, PAL.white, 0, 0, 0).box(0.74, 0.06, 0.06, PAL.cobalt, 0, 0.07, 0.01).box(0.56, 0.06, 0.06, PAL.cobalt, 0, -0.06, 0.01); } },
  ],
  spots: [[-0.95, 2.35, 1.12], [0.95, 2.35, 1.12], [0, 0.55, 1.12], [-0.98, 0.85, 1.05], [0.98, 0.85, 1.05], [0, 2.62, 1.2]],
  mouth: [0, 2.8, 0.6], seat: [0, 3.35, 0.4],
  pilot(b) {
    const g = 0x8d95a3; b.ico(0.42, 1, g, 0, 0, 0, { sy: 0.88 }).ico(0.2, 1, 0xdfe3ea, 0, -0.13, 0.32, { sz: 0.8 }).ico(0.07, 0, INK, 0, -0.08, 0.49);
    for (const s of [-1, 1]) b.ico(0.17, 1, INK, s * 0.18, 0.07, 0.29, { sx: 1.25, sy: 0.85, sz: 0.6 }).ico(0.075, 1, PAL.white, s * 0.17, 0.08, 0.4).ico(0.036, 0, INK, s * 0.155, 0.08, 0.465).cone(0.13, 0.22, 5, g, s * 0.28, 0.4, 0, { rz: -s * 0.35 }).ico(0.1, 0, g, s * 0.36, -0.32, 0.26);
    b.cyl(0.2, 0.24, 0.1, 9, PAL.tomato, 0, 0.42, -0.02).cone(0.05, 0.12, 5, PAL.mustard, 0, 0.52, -0.02);
  },
  junk: [
    ringed((b) => { for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.5; b.bar(0, 0.16, 0, Math.sin(a) * 0.24, -0.06, Math.cos(a) * 0.15, 0.06, 0xf6d743, 5).bar(Math.sin(a) * 0.24, -0.06, Math.cos(a) * 0.15, Math.sin(a) * 0.28, -0.24, Math.cos(a) * 0.18, 0.035, 0xe0b92c, 4); } b.cyl(0.035, 0.05, 0.12, 5, 0x6b5320, 0, 0.22, 0); }),
    ringed((b) => { b.cyl(0.19, 0.19, 0.16, 10, 0xd8422f, 0, 0.13, 0).cyl(0.08, 0.08, 0.2, 7, 0xfff3d0, 0, 0, 0).cyl(0.19, 0.19, 0.12, 10, 0xd8422f, 0, -0.14, 0).bar(0, 0.2, 0, 0.06, 0.32, 0, 0.02, 0x6b4a30, 4); }),
    ringed((b) => { b.bar(-0.22, 0, 0, 0.2, 0, 0, 0.03, PAL.white, 5).ico(0.13, 1, PAL.white, 0.26, 0, 0, { sx: 1.2 }).ico(0.035, 0, INK, 0.29, 0.03, 0.11); for (const x of [-0.12, 0, 0.12]) b.bar(x, -0.14, 0, x, 0.14, 0, 0.022, PAL.white, 4); b.bar(-0.22, 0, 0, -0.32, 0.12, 0, 0.03, PAL.white, 4).bar(-0.22, 0, 0, -0.32, -0.12, 0, 0.03, PAL.white, 4); }),
  ],
  chips: [GREEN, DARK, 0xf6d743, PAL.white, 0xd8422f], splat: '#8a9a3c', walk: 'hop', cry: ['dart', 0.5],
};

const PLUSH = [0xe9577b, 0x4b86dc, PAL.mustard, 0x7fd0b0, 0x9a6bc4];
const grabber: BossArt = {
  body(b) {
    b.box(2.3, 1.15, 1.5, PAL.tomato, 0, 0.62, 0).box(2.44, 0.14, 1.64, PAL.mustard, 0, 1.24, 0).box(2.44, 0.12, 1.64, 0x9c2415, 0, 0.06, 0);
    for (const x of [-1.08, 1.08]) for (const z of [-0.68, 0.68]) b.box(0.13, 1.35, 0.13, PAL.mustard, x, 1.95, z);
    b.box(2.1, 1.35, 0.06, 0x9fd3e8, 0, 1.95, -0.66); for (let i = 0; i < 13; i++) b.ico(0.21, 1, PLUSH[i % 5]!, -0.86 + (i % 6) * 0.35, 1.42 + Math.floor(i / 6) * 0.25, 0.2 + ((i * 7) % 5) * 0.09 - 0.2, { jitter: 0.03 });
    b.box(2.5, 0.72, 1.6, PAL.tomato, 0, 2.95, 0).box(2.2, 0.5, 0.06, PAL.deep, 0, 2.95, 0.8); eyes(b, 2.98, 0.84, 0.21, 0.42, PAL.mustard);
    // The prize door is its mouth. Nothing has ever come out of it.
    b.box(1.25, 0.52, 0.08, INK, -0.35, 0.66, 0.74); teeth(b, 5, 1.15, 0.92, 0.82, 0.2); teeth(b, 5, 1.15, 0.41, 0.82, 0.18, true);
    b.cyl(0.05, 0.05, 0.3, 6, PAL.metal, 0.72, 1.42, 0.62).ico(0.12, 1, INK, 0.72, 1.6, 0.62).cyl(0.1, 0.1, 0.06, 9, 0x7fd0b0, 0.42, 1.34, 0.64).box(0.36, 0.3, 0.05, PAL.metalDark, 0.75, 0.72, 0.76).box(0.05, 0.14, 0.03, INK, 0.75, 0.75, 0.8);
    for (let i = 0; i < 9; i++) b.ico(0.075, 0, i % 2 ? PAL.white : PAL.mustard, -1.12 + i * 0.28, 3.36, 0.72);
  },
  lid: { at: [0, 3.32, 0], make: (b) => { b.box(2.2, 0.16, 1.4, PAL.mustard, 0, 0.05, 0).cone(0.3, 0.5, 8, PAL.white, 0, 0.36, 0).ico(0.12, 1, PAL.tomato, 0, 0.66, 0); } },
  parts: [
    { at: [-1.28, 2.1, 0.2], make: (b) => { b.bar(0, 0, 0, -0.5, 0.45, 0.35, 0.08, PAL.metal, 6).bar(-0.5, 0.45, 0.35, -0.62, -0.1, 0.72, 0.07, PAL.metal, 6); for (let i = 0; i < 3; i++) { const a = i * 2.1; b.bar(-0.62, -0.1, 0.72, -0.62 + Math.sin(a) * 0.26, -0.38, 0.72 + Math.cos(a) * 0.26, 0.05, PAL.metalDark, 5).bar(-0.62 + Math.sin(a) * 0.26, -0.38, 0.72 + Math.cos(a) * 0.26, -0.62 + Math.sin(a) * 0.08, -0.66, 0.72 + Math.cos(a) * 0.08, 0.045, PAL.metalDark, 5); } } },
    { at: [1.28, 2.1, 0.2], make: (b) => { b.bar(0, 0, 0, 0.5, 0.45, 0.35, 0.08, PAL.metal, 6).bar(0.5, 0.45, 0.35, 0.62, -0.1, 0.72, 0.07, PAL.metal, 6); for (let i = 0; i < 3; i++) { const a = i * 2.1; b.bar(0.62, -0.1, 0.72, 0.62 + Math.sin(a) * 0.26, -0.38, 0.72 + Math.cos(a) * 0.26, 0.05, PAL.metalDark, 5).bar(0.62 + Math.sin(a) * 0.26, -0.38, 0.72 + Math.cos(a) * 0.26, 0.62 + Math.sin(a) * 0.08, -0.66, 0.72 + Math.cos(a) * 0.08, 0.045, PAL.metalDark, 5); } } },
    { at: [0, 1.95, 0.7], make: (b) => { b.box(0.14, 1.3, 0.06, PAL.white, -0.94, 0, 0).box(0.14, 1.3, 0.06, PAL.white, 0.94, 0, 0).box(1.9, 0.14, 0.06, PAL.white, 0, 0.6, 0).box(1.9, 0.14, 0.06, PAL.white, 0, -0.6, 0); } },
  ],
  spots: [[-0.95, 2.62, 1.0], [0.95, 2.62, 1.0], [0.85, 0.35, 0.95], [-0.95, 1.24, 1.0], [0.72, 1.62, 1.0], [0, 3.36, 0.95]],
  mouth: [0, 2, 0.9], seat: [0, 3.8, 0.4],
  pilot(b) {
    const c = 0x9a6235; b.ico(0.42, 1, c, 0, 0, 0).ico(0.2, 1, 0xe0b98a, 0, -0.1, 0.33, { sz: 0.7 }).ico(0.075, 0, INK, 0, -0.02, 0.48).box(0.14, 0.025, 0.03, INK, 0, -0.17, 0.47);
    for (const s of [-1, 1]) b.ico(0.15, 1, c, s * 0.32, 0.33, 0).ico(0.085, 1, 0xe0b98a, s * 0.32, 0.33, 0.1).cyl(0.06, 0.06, 0.04, 9, INK, s * 0.16, 0.1, 0.38, { rx: Q }).ico(0.12, 1, c, s * 0.38, -0.32, 0.22);
    b.cone(0.13, 0.13, 4, PAL.tomato, -0.1, -0.38, 0.33, { rz: -Q }).cone(0.13, 0.13, 4, PAL.tomato, 0.1, -0.38, 0.33, { rz: Q });
  },
  junk: [
    ringed((b) => { b.ico(0.24, 1, 0xe9577b, 0, 0, 0); for (const s of [-1, 1]) b.ico(0.09, 1, 0xe9577b, s * 0.17, 0.2, 0).ico(0.035, 0, INK, s * 0.08, 0.05, 0.22); b.ico(0.08, 1, PAL.white, 0, -0.05, 0.2); }),
    ringed((b) => { b.cyl(0.21, 0.15, 0.32, 4, PAL.white, 0, -0.08, 0, { ry: Math.PI / 4 }).box(0.07, 0.3, 0.02, PAL.tomato, 0, -0.08, 0.14).box(0.05, 0.3, 0.02, PAL.tomato, 0.11, -0.08, 0.13).box(0.05, 0.3, 0.02, PAL.tomato, -0.11, -0.08, 0.13); for (let i = 0; i < 7; i++) b.ico(0.08, 0, 0xfff0bf, -0.13 + (i % 3) * 0.13, 0.13 + (i % 2) * 0.07, -0.07 + (i % 4) * 0.05); }),
    ringed((b) => { b.ico(0.2, 1, PAL.mustard, -0.02, -0.05, 0, { sx: 1.25 }).ico(0.13, 1, PAL.mustard, 0.14, 0.15, 0).cone(0.05, 0.13, 5, 0xff8a2a, 0.3, 0.13, 0, { rz: -Q }).ico(0.025, 0, INK, 0.19, 0.19, 0.11); }),
  ],
  chips: [PAL.tomato, PAL.mustard, PAL.white, 0xe9577b, 0x4b86dc], splat: '#e9577b', walk: 'sway', cry: ['dart', 0.7],
};

const digger: BossArt = {
  body(b) {
    for (const s of [-1, 1]) {
      b.box(0.62, 0.62, 1.7, PAL.rubber, s * 0.95, 0.4, -0.05); for (const z of [-0.88, 0.78]) b.cyl(0.31, 0.31, 0.62, 12, PAL.rubber, s * 0.95, 0.4, z, { rz: Q });
      for (let i = 0; i < 4; i++) b.cyl(0.17, 0.17, 0.66, 9, STEEL, s * 0.95, 0.4, -0.72 + i * 0.45, { rz: Q }); for (let i = 0; i < 6; i++) b.box(0.66, 0.05, 0.12, STEEL, s * 0.95, 0.73, -0.75 + i * 0.28);
    }
    b.cyl(0.75, 0.85, 0.24, 14, STEEL, 0, 0.84, 0).box(2.5, 1.0, 1.75, YELLOW, 0, 1.45, -0.05).box(2.54, 0.16, 1.79, 0xc98a08, 0, 1.0, -0.05);
    b.box(1.5, 1.05, 1.3, YELLOW, 0, 2.4, 0).box(1.62, 0.12, 1.42, 0xc98a08, 0, 2.95, 0).box(1.26, 0.7, 0.05, 0x8fc8de, 0, 2.45, 0.66); eyes(b, 2.44, 0.7, 0.2, 0.32, 0xc98a08);
    b.box(1.5, 0.44, 0.08, INK, 0, 1.42, 0.84); teeth(b, 6, 1.42, 1.64, 0.92, 0.2); teeth(b, 6, 1.42, 1.2, 0.92, 0.18, true);
    for (let i = 0; i < 5; i++) b.box(0.24, 0.13, 0.03, i % 2 ? YELLOW : INK, -0.98 + i * 0.49, 1.1, 0.86, { rz: 0.5 });
    b.cyl(0.08, 0.1, 0.7, 7, STEEL, -0.95, 2.25, -0.5).cyl(0.11, 0.08, 0.12, 7, INK, -0.95, 2.62, -0.5);
  },
  lid: { at: [0, 3.0, 0], make: (b) => { b.box(1.66, 0.12, 1.46, 0xc98a08, 0, 0.04, 0).cyl(0.13, 0.16, 0.16, 9, 0xff7a1e, 0, 0.18, 0).ico(0.12, 1, 0xffa24a, 0, 0.28, 0); } },
  parts: [
    { at: [1.2, 1.75, 0.1], make: (b) => { b.bar(0, 0, 0, 0.62, 1.05, 0.1, 0.16, YELLOW, 4).bar(0.62, 1.05, 0.1, 0.88, 0.1, 0.75, 0.12, YELLOW, 4).bar(0.1, 0.1, 0.12, 0.5, 0.6, 0.22, 0.06, PAL.metal, 6).box(0.72, 0.5, 0.52, STEEL, 0.88, -0.2, 0.85, { rx: 0.4 }); for (let i = 0; i < 4; i++) b.cone(0.09, 0.24, 4, PAL.white, 0.61 + i * 0.18, -0.36, 1.18, { rx: 2.0 }); } },
    { at: [-1.3, 1.6, 0.1], make: (b) => { b.bar(0, 0, 0, -0.62, 0.1, 0.4, 0.1, YELLOW, 5).cyl(0.16, 0.16, 0.42, 8, STEEL, -0.72, 0.12, 0.55, { rx: Q }).cone(0.13, 0.5, 6, PAL.metal, -0.72, 0.12, 0.98, { rx: Q }); } },
    { at: [0, 1.98, 0.86], make: (b) => { for (const s of [-1, 1]) b.cyl(0.17, 0.14, 0.14, 10, PAL.white, s * 0.92, 0, 0.02, { rx: Q }).cyl(0.2, 0.2, 0.06, 10, INK, s * 0.92, 0, -0.04, { rx: Q }); } },
  ],
  spots: [[-0.92, 1.98, 1.1], [0.92, 1.98, 1.1], [0, 2.95, 0.95], [-0.95, 0.42, 1.2], [0.95, 0.42, 1.2], [0, 1.0, 1.1]],
  mouth: [0.4, 2.9, 0.9], seat: [0, 3.5, 0.35],
  pilot(b) {
    const c = 0x5b4a52; b.ico(0.42, 1, c, 0, -0.02, 0).cone(0.17, 0.34, 7, 0x7a656c, 0, -0.03, 0.44, { rx: Q }).ico(0.085, 1, 0xf08a9b, 0, -0.03, 0.62);
    for (const s of [-1, 1]) b.cyl(0.13, 0.13, 0.08, 11, INK, s * 0.17, 0.12, 0.32, { rx: Q }).cyl(0.1, 0.1, 0.1, 11, 0x9fd6ea, s * 0.17, 0.12, 0.325, { rx: Q }).ico(0.13, 0, 0xf0b0a8, s * 0.42, -0.26, 0.24).bar(s * 0.05, -0.12, 0.5, s * 0.32, -0.16, 0.44, 0.01, PAL.white, 3);
    b.ico(0.4, 1, PAL.mustard, 0, 0.17, -0.03, { sy: 0.72 }).cyl(0.46, 0.46, 0.04, 14, PAL.mustard, 0, 0.18, 0).cyl(0.1, 0.1, 0.08, 9, PAL.white, 0, 0.32, 0.31, { rx: 1.2 });
  },
  junk: [0, 1, 2].map((i) => ringed((b) => { b.ico(0.25, 1, [0x8790a3, 0xa0764a, 0x6f7a90][i]!, 0, 0, 0, { rough: 0.07, jitter: 0.14 }).ico(0.09, 0, 0xc9cfdb, 0.14, 0.12, 0.14, { jitter: 0.1 }); if (i === 1) for (const s of [-1, 1]) b.ico(0.05, 0, PAL.white, s * 0.08, 0.03, 0.24).ico(0.025, 0, INK, s * 0.08, 0.03, 0.285); })),
  chips: [YELLOW, STEEL, 0xc98a08, 0x8790a3, PAL.white], splat: '#8a6a48', walk: 'roll', cry: ['dart', 0.4],
};

const crab: BossArt = {
  body(b) {
    b.ico(1.25, 2, SHELL, 0, 1.55, -0.1, { sy: 0.82, sz: 0.82, jitter: 0.05 }).ico(1.12, 2, BELLY, 0, 1.36, 0.14, { sy: 0.74, sz: 0.78 }).cyl(1.24, 1.27, 0.14, 18, 0xb8331d, 0, 1.5, -0.08, { sz: 0.84 });
    for (const [x, y] of [[-0.6, 2.3], [0.5, 2.35], [0.85, 1.95], [-0.95, 1.9]] as const) b.ico(0.15, 1, 0xffd9b0, x, y, 0.42, { sz: 0.5 });
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) { const z = 0.35 - i * 0.4, k = 1.35 + i * 0.12; b.bar(s * 0.95, 1.15, z * 0.7, s * k, 1.35, z, 0.1, SHELL, 5).bar(s * k, 1.35, z, s * (k + 0.3), 0, z * 1.4, 0.075, 0xb8331d, 5); }
      b.bar(s * 0.34, 2.3, 0.3, s * 0.42, 2.82, 0.48, 0.07, SHELL, 6).ico(0.25, 1, PAL.white, s * 0.42, 2.98, 0.5).ico(0.12, 1, INK, s * 0.39, 2.96, 0.69, { sz: 0.5 }).box(0.5, 0.11, 0.14, 0xb8331d, s * 0.42, 3.18, 0.58, { rz: s * 0.36 });
      b.bar(0, 1.62, 1.0, s * 0.4, 1.5, 0.98, 0.09, 0x7a2616, 5).bar(s * 0.4, 1.5, 0.98, s * 0.62, 1.68, 0.88, 0.06, 0x7a2616, 5);
    }
    b.box(0.95, 0.3, 0.08, INK, 0, 1.28, 0.96); teeth(b, 5, 0.9, 1.43, 1.02, 0.15); teeth(b, 5, 0.9, 1.13, 1.02, 0.14, true);
  },
  lid: { at: [0, 2.5, -0.1], make: (b) => { b.ico(0.72, 1, 0xb8331d, 0, -0.1, 0, { sy: 0.35, sz: 0.8 }).add(new THREE.TorusGeometry(0.5, 0.06, 5, 18), 0xd8a81c, 0, 0.14, 0, { rx: Q }); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.ico(0.12, 0, 0x5aa045, Math.cos(a) * 0.52, 0.2, Math.sin(a) * 0.52, { sy: 1.6, sx: 0.6 }); } } },
  parts: [
    { at: [-1.2, 1.65, 0.3], make: (b) => { b.bar(0, 0, 0, -0.5, 0.35, 0.3, 0.13, SHELL, 6).ico(0.42, 1, SHELL, -0.66, 0.72, 0.45, { sz: 0.6 }).cone(0.2, 0.62, 6, SHELL, -0.86, 1.2, 0.45, { rz: 0.12, sz: 0.7 }).cone(0.15, 0.5, 6, 0xb8331d, -0.44, 1.14, 0.45, { rz: -0.2, sz: 0.7 }); } },
    { at: [1.2, 1.65, 0.3], make: (b) => { b.bar(0, 0, 0, 0.5, 0.35, 0.3, 0.13, SHELL, 6).ico(0.42, 1, SHELL, 0.66, 0.72, 0.45, { sz: 0.6 }).cone(0.2, 0.62, 6, SHELL, 0.86, 1.2, 0.45, { rz: -0.12, sz: 0.7 }).cone(0.15, 0.5, 6, 0xb8331d, 0.44, 1.14, 0.45, { rz: 0.2, sz: 0.7 }); } },
    { at: [0, 0.92, 0.9], make: (b) => { b.cyl(0.24, 0.24, 0.05, 14, 0xd8a81c, 0, 0, 0.04, { rx: Q }).cyl(0.17, 0.17, 0.06, 12, 0xffcb30, 0, 0, 0.05, { rx: Q }).bar(-0.7, 0.35, -0.1, 0, 0.05, 0, 0.035, 0x9a6bc4, 4).bar(0.7, 0.35, -0.1, 0, 0.05, 0, 0.035, 0x9a6bc4, 4); } },
  ],
  spots: [[-0.8, 2.15, 1.05], [0.8, 2.15, 1.05], [0, 0.92, 1.2], [-0.95, 1.2, 1.1], [0.95, 1.2, 1.1], [0, 2.3, 1.05]],
  mouth: [0, 2.6, 0.7], seat: [0, 3.15, 0.35],
  pilot(b) {
    const c = 0xff8a4a; b.ico(0.36, 1, c, 0, -0.04, 0, { sx: 1.15, sy: 0.8 }).box(0.16, 0.025, 0.03, INK, 0, -0.12, 0.35);
    for (const s of [-1, 1]) { b.bar(s * 0.13, 0.2, 0.1, s * 0.15, 0.36, 0.14, 0.03, c, 5).ico(0.1, 1, PAL.white, s * 0.15, 0.42, 0.16).ico(0.045, 0, INK, s * 0.145, 0.42, 0.245).ico(0.13, 1, c, s * 0.46, 0.14, 0.14).cone(0.06, 0.18, 5, c, s * 0.52, 0.3, 0.14, { rz: -s * 0.3 }).cone(0.05, 0.15, 5, c, s * 0.41, 0.29, 0.14, { rz: s * 0.2 }); for (let i = 0; i < 3; i++) b.bar(s * 0.3, -0.2, 0.12 - i * 0.12, s * 0.46, -0.4, 0.14 - i * 0.14, 0.028, c, 4); }
    b.cyl(0.12, 0.14, 0.1, 6, 0xffcb30, 0, 0.28, -0.02); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.cone(0.035, 0.1, 4, 0xffcb30, Math.cos(a) * 0.1, 0.36, -0.02 + Math.sin(a) * 0.1); }
  },
  junk: [
    ringed((b) => { for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + Q; b.bar(0, 0, 0, Math.cos(a) * 0.27, Math.sin(a) * 0.27, 0, 0.075, 0xff8a5a, 5).ico(0.05, 0, 0xffd9b0, Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.07); } b.ico(0.12, 1, 0xff8a5a, 0, 0, 0); }),
    ringed((b) => { b.ico(0.25, 1, 0xfff0d8, 0, 0, 0, { sz: 0.45 }); for (let i = -2; i <= 2; i++) b.bar(0, -0.2, 0.1, i * 0.1, 0.2, 0.07, 0.022, 0xf08a9b, 4); }),
    ringed((b) => { b.ico(0.25, 1, 0xe8c98a, 0, 0, 0, { jitter: 0.08 }).ico(0.25, 1, 0xf6dfa8, 0, 0.02, 0.02, { sy: 0.5, jitter: 0.05 }); }),
  ],
  chips: [SHELL, BELLY, 0xb8331d, 0xffcb30, PAL.white], splat: '#5fb7c9', walk: 'scuttle', cry: ['squawk', 0.5],
};

const saucer: BossArt = {
  body(b) {
    b.cyl(0.95, 1.75, 0.42, 22, HULL, 0, 2.02, 0, { sz: 0.8 }).cyl(1.75, 1.05, 0.42, 22, 0xaab4c6, 0, 1.6, 0, { sz: 0.8 }).cyl(1.78, 1.78, 0.1, 22, PAL.cobalt, 0, 1.81, 0, { sz: 0.8 });
    for (const [x, y, z, r] of [[-0.85, 2.1, 0.72, 0.26], [0.75, 2.16, 0.62, 0.22], [1.25, 1.96, 0.42, 0.18], [-1.3, 1.97, 0.4, 0.16], [0.3, 1.5, 0.95, 0.2]] as const) b.ico(r, 1, INK, x, y, z, { sy: 0.45, sz: 0.35, jitter: 0.03 });
    for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI; b.ico(0.1, 1, i % 2 ? PAL.mustard : PAL.tomato, Math.cos(a) * 1.78, 1.81, Math.sin(a) * 1.42); }
    eyes(b, 1.86, 1.32, 0.25, 0.4, PAL.cobalt); b.box(0.9, 0.26, 0.08, INK, 0, 1.42, 1.0); teeth(b, 5, 0.85, 1.56, 1.06, 0.13);
    // No expense was spared. Including the udder.
    b.ico(0.42, 1, 0xf2a3ad, 0, 1.2, 0.1, { sy: 0.7 }); for (const x of [-0.2, 0.2]) for (const z of [-0.05, 0.3]) b.cyl(0.06, 0.045, 0.2, 6, 0xe57f8e, x, 0.86, z);
    b.bar(-0.95, 1.5, -0.4, -1.25, 0.95, -0.5, 0.05, STEEL, 5).bar(0.95, 1.5, -0.4, 1.25, 0.95, -0.5, 0.05, STEEL, 5);
  },
  lid: { at: [0, 2.24, 0], make: (b) => { b.ico(0.82, 2, 0x9fd9ea, 0, 0, 0, { sy: 0.8 }).cyl(0.9, 0.94, 0.12, 18, PAL.metal, 0, 0, 0).bar(-0.35, 0.35, 0.55, -0.12, 0.58, 0.42, 0.04, PAL.white, 4); } },
  parts: [
    { at: [-0.95, 2.2, 0], make: (b) => { b.bar(0, 0, 0, -0.45, 0.3, 0, 0.13, 0xf3e6c8, 6).bar(-0.45, 0.3, 0, -0.55, 0.8, 0.05, 0.085, 0xf3e6c8, 6).ico(0.09, 0, INK, -0.55, 0.86, 0.05); } },
    { at: [0.95, 2.2, 0], make: (b) => { b.bar(0, 0, 0, 0.45, 0.3, 0, 0.13, 0xf3e6c8, 6).bar(0.45, 0.3, 0, 0.55, 0.8, 0.05, 0.085, 0xf3e6c8, 6).ico(0.09, 0, INK, 0.55, 0.86, 0.05); } },
    { at: [0, 1.15, 0.72], make: (b) => { b.add(new THREE.TorusGeometry(0.2, 0.035, 5, 14), PAL.tomato, 0, 0.12, 0).cyl(0.12, 0.2, 0.3, 9, PAL.mustard, 0, -0.18, 0).ico(0.07, 0, 0xc98a08, 0, -0.36, 0); } },
  ],
  spots: [[-1.1, 1.82, 1.35], [1.1, 1.82, 1.35], [0, 1.12, 1.15], [-0.7, 2.25, 1.0], [0.7, 2.25, 1.0], [0, 2.42, 1.0]],
  mouth: [0, 1.5, 1.0], seat: [0, 3.0, 0.3],
  pilot(b) {
    b.ico(0.38, 1, PAL.white, 0, 0.03, 0).ico(0.24, 1, 0xf2a3ad, 0, -0.17, 0.27, { sx: 1.2, sy: 0.75, sz: 0.8 }).ico(0.16, 1, INK, 0.2, 0.15, 0.24, { sy: 1.2, sz: 0.6 }).ico(0.14, 1, INK, -0.28, 0.2, -0.08);
    for (const s of [-1, 1]) b.ico(0.085, 1, PAL.white, s * 0.16, 0.13, 0.34).ico(0.042, 0, INK, s * 0.15, 0.13, 0.415).ico(0.03, 0, 0xa85c68, s * 0.09, -0.15, 0.46).ico(0.13, 0, INK, s * 0.45, 0.1, 0, { sx: 1.5, sy: 0.6 }).cone(0.055, 0.2, 5, 0xf3e6c8, s * 0.2, 0.42, 0, { rz: -s * 0.35 });
    b.add(new THREE.TorusGeometry(0.5, 0.025, 5, 24), 0xbfe3f5, 0, 0.02, 0).cyl(0.26, 0.32, 0.1, 10, PAL.metal, 0, -0.42, 0);
  },
  junk: [
    ringed((b) => { b.cyl(0.13, 0.13, 0.3, 10, PAL.white, 0, -0.08, 0).cyl(0.065, 0.13, 0.13, 10, PAL.white, 0, 0.13, 0).cyl(0.07, 0.07, 0.07, 10, PAL.cobalt, 0, 0.23, 0).box(0.16, 0.14, 0.03, 0x4b86dc, 0, -0.08, 0.125); }),
    ringed((b) => { b.ico(0.25, 1, 0xb9c0ce, 0, 0, 0, { rough: 0.05, jitter: 0.08 }).cyl(0.07, 0.07, 0.03, 8, 0x8a93a6, 0.05, 0.08, 0.235, { rx: Q }).cyl(0.045, 0.045, 0.03, 8, 0x8a93a6, -0.1, -0.06, 0.23, { rx: Q }); }),
    ringed((b) => { b.box(0.4, 0.24, 0.24, 0x8fc254, 0, -0.03, 0, { jitter: 0.12 }).box(0.42, 0.05, 0.26, 0xd9b85a, 0, 0.03, 0); }),
  ],
  chips: [HULL, INK, PAL.cobalt, 0xf2a3ad, PAL.white], splat: '#f4f0e6', walk: 'hover', cry: ['deflate', 0.6],
};

export const BOSS_ART: Record<BossId, BossArt> = { binzilla, grabber, digger, crab, saucer };
export const one = (make: Make): THREE.BufferGeometry => { const b = new Builder(); make(b); return b.build(); };
/** All of it in one piece, round its own middle, for the entrance. */
export function bossGeometry(id: BossId): THREE.BufferGeometry {
  const a = BOSS_ART[id], b = new Builder(); a.body(b);
  for (const p of [a.lid, ...a.parts]) b.at(p.at[0], p.at[1], p.at[2], 0, 1, () => p.make(b));
  return b.build().translate(0, -1.7, 0);
}
/** What lights up when it is time to be precise. Faces +z. */
export const weakGeometry = (): THREE.BufferGeometry => one((b) => { for (const [r, c, z] of [[0.27, INK, -0.03], [0.245, PAL.white, 0], [0.18, PAL.tomato, 0.012], [0.105, PAL.white, 0.024], [0.055, PAL.tomato, 0.036]] as const) b.cyl(r, r, 0.03, 20, c, 0, 0, z, { rx: Q }); });
