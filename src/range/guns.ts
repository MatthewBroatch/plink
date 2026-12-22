import * as THREE from 'three';
import { Builder, PAL } from './geo';

/** The ten guns, in the order of GUN_LOOKS. Modelled along -z with the barrel at y = 0.055. All toys, each sillier than the last. */
export interface GunLook {
  build(b: Builder): void;
  /** One moving piece, in its own space around `at`. `kick` runs 1 to 0 after a shot. */
  part?: { at: [number, number, number]; build(b: Builder): void; move(m: THREE.Mesh, kick: number, t: number): void };
  /** Where corks and water come out. */
  tip: [number, number, number];
  /** Shot pitch, and how loud next to the others. */
  pitch: number; loud?: number;
  /** Rubber: how far the whole thing squashes when it fires. */
  jelly?: number;
  confetti: number[];
}
const Q = Math.PI / 2, Y = 0.055;
const GLASS = 0x1a1d28, BRASS = 0xf0b83a, BRASS_DARK = 0xb87a1e, STEEL = 0xd5dbe0, COPPER = 0xd9773f, NIGHT = 0x3b2c86, ICE = 0xc9f6ff, PINK = 0xff7d9d, PINK_DARK = 0xd9486e;
/** Tube along the barrel: centre z, front and back radius. */
const tube = (b: Builder, z: number, len: number, front: number, back: number, color: number, seg = 10, y = Y): void => { b.cyl(back, front, len, seg, color, 0, y, z, { rx: Q }); };
const mouth = (b: Builder, z: number, r: number): void => tube(b, z, 0.01, r, r, GLASS);
/** Grip, trigger ring, stock and butt plate: the same toy under every look. */
const stock = (b: Builder, wood: number, dark: number, ring: number): void => {
  b.box(0.07, 0.24, 0.1, wood, 0, -0.12, 0.05, { rx: -0.45 }).box(0.075, 0.12, 0.34, wood, 0, -0.04, 0.2, { rx: 0.22 }).box(0.08, 0.17, 0.04, dark, 0, -0.08, 0.38, { rx: 0.22 });
  b.add(new THREE.TorusGeometry(0.045, 0.01, 4, 10), ring, 0, -0.06, -0.07, { ry: Q });
};
/** Dial that faces the player, needle and all. */
const dial = (b: Builder, x: number, y: number, z: number, r: number, rim: number): void => {
  b.cyl(r, r, 0.03, 14, rim, x, y, z, { rx: Q }).cyl(r * 0.78, r * 0.78, 0.02, 14, PAL.white, x, y, z + 0.012, { rx: Q });
  b.box(r * 0.16, r * 0.85, 0.008, PAL.tomato, x + r * 0.2, y + r * 0.18, z + 0.026, { rz: -0.75 }).cyl(r * 0.16, r * 0.16, 0.012, 6, GLASS, x, y, z + 0.026, { rx: Q });
};
const tin = (b: Builder, z: number, len: number, r: number, label: number): void => {
  tube(b, z, len, r * 0.95, r * 0.95, label, 12);
  for (const s of [-1, 1]) tube(b, z + s * (len / 2 - 0.008), 0.018, r, r, STEEL, 12);
  tube(b, z, len * 0.3, r * 0.965, r * 0.965, PAL.white, 12);
};

/** Half of the twig, so it can also be snapped in two. */
const twig = (b: Builder, front: boolean): void => {
  const w = 0x8d6242, d = 0x6f4a31, cut = 0xe6c795, p: [number, number, number, number][] = front ? [[0.018, 0.078, -0.3, 0.024], [-0.022, 0.03, -0.5, 0.021], [0.012, 0.066, -0.68, 0.017], [0, Y, -0.84, 0.014]] : [[-0.012, -0.13, 0.38, 0.034], [0.014, -0.045, 0.16, 0.032], [-0.012, 0.022, -0.06, 0.029], [0.018, 0.078, -0.3, 0.026]];
  for (let i = 1; i < p.length; i++) { const [ax, ay, az] = p[i - 1]!, [bx, by, bz, r] = p[i]!; b.bar(ax, ay, az, bx, by, bz, r, i % 2 ? w : d, 6).ico(r * 1.22, 0, i % 2 ? d : w, bx, by, bz); }
  const e = p[front ? 3 : 0]!, f = front ? -1 : 1; b.cyl(e[3] * 0.9, e[3] * 0.9, 0.014, 7, cut, e[0], e[1], e[2] + f * 0.012, { rx: Q });
  if (front) b.bar(-0.022, 0.03, -0.5, -0.1, 0.1, -0.57, 0.009, d, 5).ico(0.013, 0, 0x7fb24a, -0.1, 0.1, -0.57);
  else { b.bar(0.005, -0.01, 0.02, 0, -0.17, 0.075, 0.026, d, 6).cyl(0.022, 0.022, 0.012, 7, cut, 0, -0.178, 0.078, { rx: -0.32 }); b.bar(0.014, -0.045, 0.16, 0.06, 0.02, 0.13, 0.01, w, 5); for (const [x, y, z] of [[-0.004, 0.03, -0.12], [0.012, 0.062, -0.22]] as const) b.ico(0.012, 0, 0x5d3d28, x, y + 0.02, z); }
};
export const TWIG_BITS: readonly ((b: Builder) => void)[] = [(b) => twig(b, true), (b) => twig(b, false)];

export const GUNS: readonly GunLook[] = [
  { // Twig: a stick. The leaf will not come off.
    tip: [0, Y, -0.855], pitch: 2.1, loud: 0.45, confetti: [0x7fb24a, 0x8d6242, 0xe6c795],
    build(b) { twig(b, true); twig(b, false); },
    part: { at: [0.012, 0.072, -0.66], build(b) {
      b.bar(0, 0, 0, 0, 0.05, 0, 0.006, 0x5f8f38, 4);
      for (const s of [-1, 1]) for (const [y0, y1, w0, w1] of [[0.045, 0.1, 0.004, 0.05], [0.1, 0.15, 0.05, 0.035], [0.15, 0.2, 0.035, 0.002]] as const) for (const k of [-1, 1]) {
        const g = new THREE.BufferGeometry(), a = [0, y0, 0, s * w0, y0, 0.012, s * w1, y1, 0.012, 0, y0, 0, s * w1, y1, 0.012, 0, y1, 0]; if (s * k < 0) for (let i = 0; i < 18; i += 9) for (let c = 0; c < 3; c++) { const t = a[i + 3 + c]!; a[i + 3 + c] = a[i + 6 + c]!; a[i + 6 + c] = t; }
        g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3)); b.add(g, s > 0 ? 0x86c04b : 0x6aa53c);
      } },
      move(m, k, t) { m.rotation.x = -0.35 - k * 1.5 + 0.12 * Math.sin(t * 2.1); m.rotation.z = -0.3 + 0.16 * Math.sin(t * 3.3) + k * Math.sin(t * 70) * 0.5; } },
  },
  { // Popgun
    tip: [0, Y, -0.86], pitch: 1, confetti: [PAL.cobalt, PAL.mustard, PAL.white],
    build(b) {
      tube(b, -0.5, 0.62, 0.055, 0.055, PAL.cobalt); tube(b, -0.79, 0.07, 0.075, 0.075, PAL.mustard); tube(b, -0.6, 0.04, 0.068, 0.068, PAL.white); tube(b, -0.27, 0.04, 0.068, 0.068, PAL.white); mouth(b, -0.827, 0.036);
      b.box(0.02, 0.045, 0.02, PAL.tomato, 0, 0.145, -0.76).cyl(0.052, 0.045, 0.3, 8, PAL.wood, 0, -0.015, -0.42, { rx: Q }).box(0.09, 0.13, 0.26, PAL.metal, 0, 0.03, -0.1).box(0.1, 0.03, 0.2, PAL.tomato, 0, 0.09, -0.1);
      stock(b, PAL.wood, PAL.woodDark, PAL.metalDark);
    },
  },
  { // Cork Shooter: short, fat and orange, with the cork on a string.
    tip: [0, Y, -0.78], pitch: 0.9, confetti: [0xff8b2e, PAL.white, 0xd9ab74],
    build(b) {
      tube(b, -0.38, 0.42, 0.078, 0.066, 0xff8b2e, 12); tube(b, -0.6, 0.06, 0.098, 0.088, PAL.white, 12); tube(b, -0.45, 0.035, 0.083, 0.081, PAL.white, 12); tube(b, -0.31, 0.035, 0.078, 0.076, PAL.white, 12); mouth(b, -0.632, 0.07);
      b.box(0.095, 0.12, 0.2, PAL.lawnDark, 0, 0.03, -0.08).ico(0.035, 0, PAL.white, 0, 0.12, -0.05);
      stock(b, 0xe0a25a, PAL.lawnDark, PAL.white);
    },
    part: { at: [0, Y, -0.66], build(b) { b.cyl(0.05, 0.062, 0.13, 9, 0xd9ab74, 0, 0, 0, { rx: Q }).cyl(0.052, 0.052, 0.012, 9, 0xa87843, 0, 0, -0.066, { rx: Q });
      const p: [number, number, number][] = [[0, -0.05, -0.02], [0.03, -0.15, 0.08], [0.02, -0.19, 0.22], [0, -0.13, 0.38], [0, -0.07, 0.5]]; for (let i = 1; i < p.length; i++) b.bar(...p[i - 1]!, ...p[i]!, 0.008, PAL.white, 4); },
      move(m, k) { m.position.z = -0.66 - k * 0.12; m.rotation.z = k * 0.8; } },
  },
  { // Pump Popper: twin tubes, a bicycle-pump slide and a pressure dial.
    tip: [0, Y + 0.02, -0.9], pitch: 1.12, confetti: [0x35b58a, PAL.mustard, PAL.white],
    build(b) {
      tube(b, -0.5, 0.7, 0.036, 0.036, 0x35b58a, 10, 0.075); tube(b, -0.84, 0.09, 0.066, 0.036, PAL.white, 10, 0.075); tube(b, -0.888, 0.008, 0.045, 0.045, GLASS, 10, 0.075);
      tube(b, -0.48, 0.6, 0.026, 0.026, STEEL, 8, -0.01); b.box(0.05, 0.14, 0.03, PAL.mustard, 0, 0.03, -0.7).box(0.05, 0.14, 0.03, PAL.mustard, 0, 0.03, -0.24);
      b.box(0.085, 0.13, 0.22, 0x1f7d63, 0, 0.03, -0.09).cyl(0.012, 0.012, 0.06, 6, STEEL, 0, 0.115, -0.05); dial(b, 0, 0.175, -0.05, 0.058, PAL.mustard);
      stock(b, 0x35b58a, PAL.mustard, STEEL);
    },
    part: { at: [0, -0.01, -0.52], build(b) { tube(b, 0, 0.2, 0.052, 0.052, PAL.tomato, 8, 0); for (const z of [-0.07, 0, 0.07]) tube(b, z, 0.025, 0.06, 0.06, 0xb32c1a, 8, 0); },
      move(m, k) { m.position.z = -0.52 + Math.sin(Math.min(1, k) * Math.PI) * 0.18; } },
  },
  { // Balloon Animal: a dog, twisted from one long balloon. Shots come out of its nose.
    tip: [0, Y, -0.88], pitch: 1.55, jelly: 0.3, confetti: [PINK, PAL.mustard, PAL.lift, PAL.mint, PAL.tomato],
    build(b) {
      const o = (x: number, y: number, z: number, rx: number, ry: number, rz: number, tilt = 0, side = 0): void => { b.add(new THREE.SphereGeometry(1, 18, 12), PINK, x, y, z, { sx: rx, sy: ry, sz: rz, rx: tilt, rz: side }); }, knot = (x: number, y: number, z: number): void => { b.ico(0.021, 1, PINK_DARK, x, y, z); }, shine = (x: number, y: number, z: number, l: number): void => { b.add(new THREE.SphereGeometry(1, 7, 5), 0xffffff, x, y, z, { sx: 0.011, sy: 0.008, sz: l }); };
      o(0, Y, -0.72, 0.064, 0.062, 0.125); shine(-0.032, Y + 0.052, -0.74, 0.045); b.cyl(0.026, 0.03, 0.03, 9, PINK_DARK, 0, Y, -0.855, { rx: Q }).cyl(0.02, 0.02, 0.006, 9, GLASS, 0, Y, -0.873, { rx: Q }); knot(0, Y, -0.6);
      for (const s of [-1, 1]) { o(s * 0.062, Y + 0.1, -0.55, 0.036, 0.09, 0.04, 0.35, -s * 0.45); shine(s * 0.062 - 0.012, Y + 0.15, -0.52, 0.012); b.ico(0.012, 0, 0x1d2333, s * 0.036, Y + 0.052, -0.65); }
      o(0, Y - 0.005, -0.52, 0.046, 0.046, 0.066); knot(0, Y - 0.01, -0.45);
      for (const s of [-1, 1]) o(s * 0.04, -0.045, -0.42, 0.034, 0.088, 0.036, -0.18, s * 0.22);
      o(0, Y - 0.012, -0.24, 0.076, 0.074, 0.185); shine(-0.036, Y + 0.052, -0.26, 0.075); knot(0, Y - 0.02, -0.045);
      for (const s of [-1, 1]) o(s * 0.036, -0.09, 0.03, 0.04, 0.12, 0.042, -0.4, s * 0.16); o(0, 0.02, 0.05, 0.05, 0.05, 0.06); knot(0, 0.05, 0.1);
    },
    part: { at: [0, 0.05, 0.1], build(b) { b.add(new THREE.SphereGeometry(1, 10, 7), PINK, 0, 0.09, 0.03, { sx: 0.029, sy: 0.085, sz: 0.029, rx: 0.3 }).ico(0.015, 1, PINK_DARK, 0, 0.175, 0.058).ico(0.032, 1, PINK, 0, 0.205, 0.066).add(new THREE.SphereGeometry(1, 6, 4), 0xffffff, -0.012, 0.13, 0.06, { sx: 0.006, sy: 0.02, sz: 0.006 }); },
      move(m, k, t) { m.rotation.z = 0.32 * Math.sin(t * 7) + k * Math.sin(t * 55) * 0.7; } },
  },
  { // Brass Trumpet: a flared bell, looped tubing and three valves.
    tip: [0, Y, -0.88], pitch: 1.26, confetti: [BRASS, 0xffe9a8, PAL.tomato],
    build(b) {
      const bell = [[0.12, 0], [0.113, 0.008], [0.076, 0.05], [0.054, 0.12], [0.038, 0.22], [0.032, 0.3]].map(([r, y]) => new THREE.Vector2(r, y));
      b.add(new THREE.LatheGeometry(bell, 14), BRASS, 0, Y, -0.87, { rx: Q }); tube(b, -0.868, 0.006, 0.115, 0.115, BRASS_DARK, 14); mouth(b, -0.873, 0.06);
      tube(b, -0.38, 0.4, 0.032, 0.032, BRASS); for (const z of [-0.56, -0.2]) tube(b, z, 0.03, 0.042, 0.042, 0xffe08a);
      for (const y of [-0.045]) b.bar(0, y, -0.5, 0, y, -0.18, 0.018, BRASS_DARK, 6);
      b.add(new THREE.TorusGeometry(0.05, 0.018, 5, 8, Math.PI), BRASS_DARK, 0, 0.005, -0.5, { ry: Q }).add(new THREE.TorusGeometry(0.05, 0.018, 5, 8, Math.PI), BRASS_DARK, 0, 0.005, -0.18, { ry: -Q });
      for (const z of [-0.42, -0.34, -0.26]) b.cyl(0.03, 0.03, 0.17, 8, 0xffd05e, 0, 0.055, z).cyl(0.034, 0.034, 0.02, 8, BRASS_DARK, 0, 0.14, z);
      b.box(0.075, 0.1, 0.16, 0x8e2036, 0, 0.03, -0.08); stock(b, 0x8e2036, BRASS, BRASS);
    },
    part: { at: [0, 0.17, -0.34], build(b) { for (const z of [-0.08, 0, 0.08]) b.cyl(0.008, 0.008, 0.05, 5, STEEL, 0, 0, z).cyl(0.022, 0.022, 0.016, 8, PAL.white, 0, 0.03, z); }, move(m, k) { m.position.y = 0.17 - k * 0.035; } },
  },
  { // Pressure Cooker: a pot with a rattling valve, a dial and a copper spout.
    tip: [0, Y, -0.84], pitch: 0.8, confetti: [STEEL, COPPER, PAL.tomato],
    build(b) {
      tube(b, -0.54, 0.5, 0.036, 0.05, COPPER); tube(b, -0.79, 0.07, 0.066, 0.05, PAL.tomato); mouth(b, -0.828, 0.042); for (const z of [-0.66, -0.5]) tube(b, z, 0.025, 0.054, 0.054, 0xf0a06a);
      b.cyl(0.094, 0.088, 0.12, 14, STEEL, 0, 0.055, -0.22).cyl(0.102, 0.102, 0.02, 14, PAL.metalDark, 0, 0.117, -0.22).cyl(0.052, 0.096, 0.033, 14, 0xeef2f4, 0, 0.142, -0.22);
      for (const s of [-1, 1]) b.box(0.042, 0.028, 0.06, PAL.tomato, s * 0.112, 0.085, -0.22);
      dial(b, 0, 0.055, -0.112, 0.046, PAL.tomato); b.box(0.07, 0.07, 0.12, PAL.metalDark, 0, -0.01, -0.06); stock(b, PAL.tomato, 0x8f2415, STEEL);
    },
    part: { at: [0, 0.158, -0.22], build(b) { b.cyl(0.01, 0.01, 0.04, 5, PAL.metalDark, 0, 0.01, 0).cyl(0.02, 0.034, 0.045, 8, GLASS, 0, 0.045, 0).ico(0.018, 0, PAL.tomato, 0, 0.078, 0); },
      move(m, k, t) { m.position.y = 0.158 + k * 0.05; m.rotation.z = Math.sin(t * 31) * (0.05 + k * 0.4); } },
  },
  { // Fairground Special: candy stripes under a turning carousel top.
    tip: [0, Y, -0.88], pitch: 1.18, confetti: [PAL.tomato, PAL.white, PAL.mustard, PAL.lift],
    build(b) {
      for (let i = 0; i < 8; i++) tube(b, -0.27 - i * 0.065, 0.065, 0.052, 0.052, i % 2 ? PAL.white : PAL.tomato);
      tube(b, -0.8, 0.07, 0.078, 0.054, PAL.mustard, 12); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.ico(0.017, 0, i % 2 ? PAL.white : PAL.lift, Math.cos(a) * 0.076, Y + Math.sin(a) * 0.076, -0.835); } mouth(b, -0.838, 0.06);
      b.box(0.078, 0.11, 0.2, PAL.cobalt, 0, 0.025, -0.09).box(0.086, 0.018, 0.21, PAL.mustard, 0, 0.085, -0.09); b.cyl(0.011, 0.011, 0.12, 6, PAL.mustard, 0, 0.15, -0.13);
      stock(b, PAL.cobalt, PAL.mustard, PAL.mustard);
    },
    part: { at: [0, 0.205, -0.13], build(b) {
      for (let i = 0; i < 10; i++) b.add(new THREE.ConeGeometry(0.09, 0.07, 1, 1, true, (i / 10) * Math.PI * 2, Math.PI / 5), i % 2 ? PAL.white : PAL.tomato, 0, 0.03, 0);
      b.cyl(0.088, 0.083, 0.02, 10, PAL.mustard, 0, -0.012, 0); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; b.bar(Math.cos(a) * 0.068, -0.02, Math.sin(a) * 0.068, Math.cos(a) * 0.068, -0.075, Math.sin(a) * 0.068, 0.005, PAL.mustard, 4).ico(0.015, 0, i % 2 ? PAL.lift : PAL.pink, Math.cos(a) * 0.068, -0.06, Math.sin(a) * 0.068); }
      b.bar(0, 0.06, 0, 0, 0.12, 0, 0.005, PAL.mustard, 4).box(0.05, 0.028, 0.004, PAL.lift, 0.026, 0.106, 0); },
      move(m, k, t) { m.rotation.y = t * 0.8 + k * 1.4; } },
  },
  { // Tin Can Alley: the barrel is a row of tins, with a pyramid to match.
    tip: [0, Y, -0.89], pitch: 0.94, confetti: [PAL.cobalt, PAL.lawn, PAL.tomato, PAL.mustard],
    build(b) {
      tin(b, -0.305, 0.19, 0.07, PAL.cobalt); tin(b, -0.495, 0.19, 0.064, PAL.lawnDark); tin(b, -0.675, 0.17, 0.058, PAL.tomato); tin(b, -0.82, 0.12, 0.052, PAL.mustard); mouth(b, -0.882, 0.042);
      b.box(0.075, 0.11, 0.2, PAL.woodDark, 0, 0.02, -0.1).box(0.18, 0.016, 0.075, PAL.wood, 0, 0.094, -0.12).box(0.022, 0.05, 0.05, PAL.wood, 0.055, 0.066, -0.12).box(0.022, 0.05, 0.05, PAL.wood, -0.055, 0.066, -0.12);
      stock(b, PAL.wood, PAL.cobalt, STEEL);
    },
    part: { at: [0, 0.102, -0.12], build(b) { const c = (x: number, y: number, k: number): void => { b.cyl(0.024, 0.024, 0.06, 9, k, x, y + 0.03, 0).cyl(0.026, 0.026, 0.008, 9, STEEL, x, y + 0.005, 0).cyl(0.026, 0.026, 0.008, 9, STEEL, x, y + 0.057, 0).cyl(0.025, 0.025, 0.016, 9, PAL.white, x, y + 0.03, 0); }; c(-0.053, 0, PAL.tomato); c(0, 0, PAL.mustard); c(0.053, 0, PAL.lawnDark); c(-0.027, 0.062, PAL.cobalt); c(0.027, 0.062, PAL.tomato); },
      move(m, k, t) { m.position.y = 0.102 + Math.abs(Math.sin(k * 9)) * k * 0.03; m.rotation.z = Math.sin(t * 40) * k * 0.1; } },
  },
  { // Comet Launcher: a comet on rails, a ringed planet for a sight and rocket fins.
    tip: [0, Y, -0.9], pitch: 0.86, confetti: [ICE, 0xb99cff, PAL.mustard, 0xff7ac0],
    build(b) {
      tube(b, -0.32, 0.26, 0.05, 0.062, NIGHT, 12); tube(b, -0.46, 0.03, 0.07, 0.066, PAL.mustard, 12);
      for (const z of [-0.66, -0.85]) b.add(new THREE.TorusGeometry(0.095, 0.011, 5, 18), z < -0.8 ? 0xff7ac0 : PAL.mustard, 0, Y, z);
      for (let i = 0; i < 3; i++) { const a = Q + (i / 3) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a); b.bar(x * 0.055, Y + y * 0.055, -0.46, x * 0.1, Y + y * 0.1, -0.86, 0.009, 0xb99cff, 5); }
      for (const [x, y, z] of [[0.03, 0.104, -0.3], [-0.035, 0.1, -0.38], [0.012, 0.108, -0.43], [-0.02, 0.112, -0.26]] as const) b.ico(0.011, 0, 0xffe48a, x, y, z);
      for (const s of [-1, 1]) b.box(0.012, 0.06, 0.11, 0xff7ac0, s * 0.07, Y, -0.2, { rz: s * Q, rx: 0 }); b.box(0.012, 0.07, 0.13, 0xff7ac0, 0, 0.13, -0.2);
      b.box(0.074, 0.11, 0.18, NIGHT, 0, 0.02, -0.07).bar(0, 0.08, -0.04, 0, 0.135, -0.04, 0.007, PAL.mustard, 5).ico(0.03, 1, PAL.mustard, 0, 0.16, -0.04).add(new THREE.TorusGeometry(0.049, 0.007, 4, 16), ICE, 0, 0.165, -0.04, { rx: Q - 0.35, ry: 0.25 });
      stock(b, NIGHT, 0xff7ac0, PAL.mustard);
    },
    part: { at: [0, Y, -0.78], build(b) { b.ico(0.074, 1, ICE).cone(0.062, 0.15, 8, 0x6fd8ff, 0, 0, 0.1, { rx: Q }).cone(0.043, 0.24, 7, PAL.mustard, 0, 0, 0.13, { rx: Q }).cone(0.022, 0.32, 5, 0xff7ac0, 0, 0, 0.16, { rx: Q }); },
      move(m, k, t) { m.position.z = -0.78 - k * 0.12; m.rotation.z = t * 2.4; m.scale.setScalar(1 + 0.05 * Math.sin(t * 7) - k * 0.35); } },
  },
];
