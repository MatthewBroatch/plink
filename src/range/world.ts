import * as THREE from 'three';
import type { SfxName, ZoneId } from '../core/types';
import type { Cut, PropSpec, ToySpec } from './props';
import { Builder, PAL, rng32 } from './geo';

/** Where targets live. Every zone dresses the same spots, so aim skills carry over. */
export const RAIL_Y = 1.15, RAIL_Z = -10;
export const POSTS: readonly { x: number; y: number; z: number }[] = [{ x: -2.7, y: 1.95, z: -11.6 }, { x: 2.7, y: 1.95, z: -11.6 }];
export const LINE_Y = 3.85, LINE_Z = -11.2;

export interface Look {
  skyTop: number; skyMid: number; skyLow: number; fog: number; fogNear: number; fogFar: number;
  sun: number; sunInt: number; sunPos: [number, number, number]; hemiSky: number; hemiGround: number; hemiInt: number;
  /** Fraction of Earth gravity for everything that tumbles. */
  gravity: number; dust: number;
}
export interface Zone { look: Look; group: THREE.Group; /** Things that react when shot. They are drawn by Props, not here. */ props: PropSpec[]; /** Pegs and such that belong to the props of narrow screens. */ near: THREE.Mesh | null; update(t: number, calm: boolean): void; dispose(): void }

/** A surface a coin can stand on: x, top y, z. */
export type Perch = readonly [number, number, number];
/** The spot (x, y, z) inside a prop that was placed with Builder.at. */
const on = (px: number, pz: number, ry: number, s: number, x: number, y: number, z: number): Perch => [px + s * (x * Math.cos(ry) + z * Math.sin(ry)), y * s, pz + s * (z * Math.cos(ry) - x * Math.sin(ry))];
/** Rail, posts and wire exist everywhere; the rest is each zone's own furniture. Blocked or off-screen spots are skipped at run time. */
const SHARED: Perch[] = [...[-4.3, -3.1, -1.9, -0.7, 0.6, 1.7, 2.9, 4.1].map((x): Perch => [x, RAIL_Y, RAIL_Z]), ...POSTS.map((p): Perch => [p.x, p.y, p.z]), ...[-3.3, -1.2, 0.3, 2.1, 3.4].map((x): Perch => [x, LINE_Y + 0.05, LINE_Z])];
const PERCH: Record<ZoneId, Perch[]> = {
  backyard: [on(-7.6, -14, 0.42, 1, 1.2, 3.33, 0), on(-7.6, -14, 0.42, 1, 0.5, 3.33, 0), [-5.6, 4.05, LINE_Z], [5.6, 4.05, LINE_Z], [6.6, 3.7, -12.3], [-1.2, 1.8, -16.5], [1.1, 1.8, -16.5]],
  fair: [[-5.6, 4.88, LINE_Z], [5.6, 4.88, LINE_Z], [-5.5, 1.95, -13.1], [5.75, 2.61, -13.4], [6.2, 2.61, -13.3], [1.2, 5.45, -30.9]],
  quarry: [[-5.62, 4.72, LINE_Z], [5.62, 4.72, LINE_Z], on(-7.2, -14.6, 0.35, 0.95, 2.3, 3.28, 0.35), on(-7.2, -14.6, 0.35, 0.95, 1.5, 2.45, 0.35), [3.4, 4.6, -21.4], [2.6, 2.25, -21.4]],
  boardwalk: [[-5.6, 5.06, LINE_Z], [5.6, 5.06, LINE_Z], [-3.6, RAIL_Y, RAIL_Z], [3.5, RAIL_Y, RAIL_Z]],
  moon: [[-5.6, 4.98, LINE_Z], [5.6, 4.98, LINE_Z], [4.4, 2.22, -13], [4.95, 2.2, -13], on(-7.7, -14.4, 0.3, 1, 0.6, 2.46, 0), on(7.6, -15.2, -0.9, 1.1, -0.3, 2.96, 0.1)],
};
export const perches = (id: ZoneId): readonly Perch[] => [...PERCH[id], ...SHARED];

const LOOKS: Record<ZoneId, Look> = {
  backyard: { skyTop: 0x4fa9dd, skyMid: PAL.sky, skyLow: 0xe6f4ee, fog: 0xcfe9ee, fogNear: 30, fogFar: 95, sun: 0xfff0cf, sunInt: 3.3, sunPos: [-8, 12, 7], hemiSky: 0xcfeaff, hemiGround: 0x86b05c, hemiInt: 1.9, gravity: 1, dust: 0xcfe0a0 },
  fair: { skyTop: 0x3f9ad8, skyMid: 0xa5dcf0, skyLow: 0xffe9c4, fog: 0xf6e6c8, fogNear: 34, fogFar: 100, sun: 0xffe7b8, sunInt: 3.3, sunPos: [8, 11, 7], hemiSky: 0xd6ecff, hemiGround: 0xb9a860, hemiInt: 1.8, gravity: 1, dust: 0xe8d9a8 },
  quarry: { skyTop: 0x6db7d6, skyMid: 0xbfe0e2, skyLow: 0xf7e3bd, fog: 0xeed9b4, fogNear: 28, fogFar: 85, sun: 0xffe2ae, sunInt: 3.4, sunPos: [-8, 12, 7], hemiSky: 0xe8f0f0, hemiGround: 0xc29a62, hemiInt: 1.7, gravity: 1, dust: 0xe0c492 },
  boardwalk: { skyTop: 0x3b4a94, skyMid: 0xe58a86, skyLow: 0xffc774, fog: 0xf0a883, fogNear: 34, fogFar: 120, sun: 0xffc188, sunInt: 2.6, sunPos: [-10, 7.5, 5], hemiSky: 0xb9a4e0, hemiGround: 0xc58a62, hemiInt: 2.0, gravity: 1, dust: 0xffd9a0 },
  moon: { skyTop: 0x070a1c, skyMid: 0x0d1330, skyLow: 0x1b2450, fog: 0x1b2450, fogNear: 60, fogFar: 200, sun: 0xffffff, sunInt: 3.5, sunPos: [9, 10, 7], hemiSky: 0x8ea4dc, hemiGround: 0x6d6f80, hemiInt: 1.25, gravity: 0.24, dust: 0xc9ccd6 },
};

type Move = (t: number) => void;
interface Ctx { b: Builder; g: THREE.Group; mat: THREE.Material; moves: Move[]; own: { dispose(): void }[]; props: PropSpec[]; near: Builder | null; mesh(b: Builder, shadow?: boolean, mat?: THREE.Material): THREE.Mesh }

/** A sheet of glass on something placed with Builder.at(px, 0, pz, ry, s). Behind it the scenery needs a dark opening. */
const glass = (c: Ctx, px: number, pz: number, ry: number, s: number, x: number, y: number, z: number, w: number, h: number, turn = 0, rx = 0, round = false): void => { const p = on(px, pz, ry, s, x, y, z); c.props.push({ kind: 'pane', x: p[0], y: p[1], z: p[2], ry: ry + turn, rx, w: w * s, h: h * s, round }); };
const DARK = 0x1d2738;
const toy = (c: Ctx, act: ToySpec['act'], x: number, y: number, z: number, o: Omit<ToySpec, 'kind' | 'act' | 'x' | 'y' | 'z'>): void => { c.props.push({ kind: 'toy', act, x, y, z, ...o }); };
/** A tent with the air let out of it when it is shot. */
const bigTop = (c: Ctx, x: number, z: number, r: number, h: number, a: number, k: number): void => toy(c, 'squash', x, 0, z, { make: (b) => tent(b, 0, 0, r, h, a, k), up: h * 0.85, r: r * 0.98, flat: 0.16, stay: 14, chips: [a, k, PAL.mustard], n: 20, word: 'PFFFFT', sound: [['deflate', 1, 0.62], ['cloth', 1, 0.6], ['poof', 0.5, 0.7]] });

// ---------- Reusable props ----------
function tree(b: Builder, x: number, z: number, s: number, leaf: number, r: () => number): void {
  b.at(x, 0, z, r() * 6, s, () => {
    b.cyl(0.16, 0.26, 1.8, 6, PAL.bark, 0, 0.9, 0, { jitter: 0.08 }).bar(0, 1.3, 0, 0.7, 2.1, 0.1, 0.08, PAL.bark);
    b.ico(1.15, 1, leaf, 0, 2.7, 0, { rough: 0.16, jitter: 0.09, sway: 0.05 });
    b.ico(0.8, 1, leaf, 0.85, 2.3, 0.2, { rough: 0.14, jitter: 0.09, sway: 0.05 });
    b.ico(0.75, 1, leaf, -0.8, 2.35, -0.1, { rough: 0.14, jitter: 0.09, sway: 0.05 });
  });
}
function pine(b: Builder, x: number, z: number, s: number, c: number, r: () => number): void {
  b.at(x, 0, z, r() * 6, s, () => {
    b.cyl(0.13, 0.18, 0.7, 6, PAL.bark, 0, 0.35, 0);
    for (let i = 0; i < 3; i++) b.cone(1 - i * 0.24, 1.25, 8, c, 0, 1.15 + i * 0.72, 0, { jitter: 0.08, sway: 0.02 * (i + 1) });
  });
}
function bush(b: Builder, x: number, z: number, s: number, c: number): void {
  b.ico(0.6 * s, 1, c, x, 0.35 * s, z, { rough: 0.1, jitter: 0.1, sy: 0.85, sway: 0.02 });
  b.ico(0.42 * s, 1, c, x + 0.5 * s, 0.25 * s, z + 0.1, { rough: 0.1, jitter: 0.1, sway: 0.02 });
}
function flower(b: Builder, x: number, z: number, h: number, c: number): void {
  b.bar(x, 0, z, x, h, z, 0.018, 0x4f8f3a, 3).ico(0.085, 0, c, x, h, z, { sway: 0.03 }).ico(0.045, 0, PAL.mustard, x, h + 0.03, z + 0.06, { sway: 0.03 });
}
function rock(b: Builder, x: number, y: number, z: number, s: number, c: number, r: () => number): void {
  b.ico(s, 1, c, x, y, z, { rough: s * 0.22, jitter: 0.08, sy: 0.6 + r() * 0.4, ry: r() * 6 });
}
/** Striped cone-roof tent. */
function tent(b: Builder, x: number, z: number, r: number, h: number, a: number, c: number): void {
  const n = 12;
  b.at(x, 0, z, 0.13, 1, () => {
    for (let i = 0; i < n; i++) {
      const th = (i / n) * Math.PI * 2, w = (Math.PI * 2) / n, col = i % 2 ? a : c;
      b.add(new THREE.CylinderGeometry(r, r * 1.04, h, 1, 1, true, th, w), col, 0, h / 2, 0);
      b.add(new THREE.CylinderGeometry(0.04, r * 1.16, h * 0.85, 1, 1, true, th, w), col, 0, h * 1.42, 0);
      b.add(new THREE.CylinderGeometry(r * 1.16, r * 1.1, 0.28, 1, 1, true, th, w), i % 2 ? c : a, 0, h * 0.9, 0);
    }
    b.bar(0, h * 1.8, 0, 0, h * 1.8 + 0.8, 0, 0.03, PAL.white).box(0.6, 0.32, 0.03, PAL.mustard, 0.32, h * 1.8 + 0.62, 0, { sway: 0.05 });
  });
}
function bunting(b: Builder, ax: number, ay: number, bx: number, by: number, z: number, sag: number, n: number, cols: readonly number[]): void {
  let px = ax, py = ay;
  for (let i = 1; i <= n; i++) {
    const u = i / n, x = ax + (bx - ax) * u, y = ay + (by - ay) * u - sag * 4 * u * (1 - u);
    b.bar(px, py, z, x, y, z, 0.012, PAL.white, 3);
    b.add(new THREE.CylinderGeometry(0.17, 0.001, 0.32, 3), cols[i % cols.length]!, (px + x) / 2, (py + y) / 2 - 0.17, z, { sz: 0.12, sway: 0.03 });
    px = x; py = y;
  }
}
function sag(b: Builder, x0: number, x1: number, y: number, z: number, drop: number, r: number, c: number): void {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const f = (u: number): number => y - drop * 4 * u * (1 - u), a = i / n, q = (i + 1) / n;
    b.bar(x0 + (x1 - x0) * a, f(a), z, x0 + (x1 - x0) * q, f(q), z, r, c, 4);
  }
}
function clouds(c: Ctx, color: number, y: number): void {
  const r = rng32(21), soft = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: color, emissiveIntensity: 0.38 });
  c.own.push(soft);
  for (let i = 0; i < 6; i++) {
    const b = new Builder(rng32(i + 40));
    for (let k = 0; k < 4; k++) b.ico(1.5 + r() * 1.3, 1, color, (k - 1.5) * 2 + r(), r() * 0.7, r() * 1.2, { sy: 0.55, rough: 0.15, jitter: 0.02 });
    const m = c.mesh(b, false, soft), x0 = -48 + i * 17 + r() * 6, sp = 0.25 + r() * 0.25;
    m.position.set(x0, y + r() * 9, -55 - r() * 16);
    m.scale.setScalar(1 + r() * 0.8);
    c.moves.push((t) => { m.position.x = ((x0 + t * sp + 52) % 104) - 52; });
  }
}
const posts = (b: Builder, top: (x: number, y: number, z: number) => void, r: number, col: number, seg = 7): void => {
  for (const p of POSTS) { b.cyl(r, r * 1.15, p.y, seg, col, p.x, p.y / 2 - 0.02, p.z, { jitter: 0.06 }); top(p.x, p.y, p.z); }
};

// ---------- Zones ----------
function backyard(c: Ctx): void {
  const { b } = c, r = b.rng;
  const hill = (x: number, z: number): number => (z > -19 ? 0 : Math.min(6, (-19 - z) * 0.07) * (0.6 + 0.4 * Math.sin(x * 0.12 + 1)));
  b.ground(132, 90, 88, 60, -38, hill, (x, z, q) => {
    if (z < -19) return q > 0.5 ? 0x7dbb55 : 0x73b04d;
    const stripe = Math.floor((x + 66) / 1.5) % 2 === 0;
    return new THREE.Color(stripe ? PAL.lawn : 0x62a63b).multiplyScalar(0.965 + q * 0.07).getHex();
  });
  // Front fence: the cans stand on it.
  b.box(32, 0.07, 0.36, PAL.wood, 0, RAIL_Y - 0.035, RAIL_Z, { jitter: 0.03 }).box(32, 0.12, 0.05, PAL.woodDark, 0, 0.42, RAIL_Z - 0.13);
  c.props.push({ kind: 'fence', x: -15.9, y: 0, z: RAIL_Z, step: 0.27 });
  posts(b, (x, y, z) => b.cyl(0.34, 0.34, 0.08, 8, PAL.wood, x, y - 0.04, z), 0.2, PAL.bark);
  // Washing line, with laundry kept to the sides.
  for (const s of [-1, 1]) b.cyl(0.07, 0.09, 4.05, 6, PAL.white, s * 5.6, 2.02, LINE_Z).box(0.1, 0.1, 1.2, PAL.white, s * 5.6, 3.95, LINE_Z);
  sag(b, -5.6, 5.6, LINE_Y + 0.06, LINE_Z, 0.06, 0.014, 0xe9e6da);
  const cloth: [number, Cut, number][] = [[-5.02, 'shirt', PAL.tomato], [-4.25, 'towel', PAL.lift], [4.3, 'trousers', PAL.white], [5.05, 'shorts', PAL.mustard]];
  for (const [x, cut, color] of cloth) { c.props.push({ kind: 'cloth', x, y: LINE_Y + 0.02, z: LINE_Z, cut, color }); for (const s of [-1, 1]) b.box(0.05, 0.12, 0.06, PAL.wood, x + s * 0.17, LINE_Y + 0.01, LINE_Z); }
  // Back fence and hedge.
  for (let x = -30; x <= 30; x += 0.52) b.box(0.48, 1.75 + r() * 0.05, 0.07, PAL.wood, x, 0.87, -16.6, { jitter: 0.08 });
  b.box(60, 0.12, 0.06, PAL.woodDark, 0, 1.4, -16.53).box(60, 0.12, 0.06, PAL.woodDark, 0, 0.5, -16.53);
  for (let x = -14; x <= 14; x += 1.7) if (Math.abs(x) > 1.5) bush(b, x + r() * 0.4, -15.9, 0.75 + r() * 0.5, r() > 0.5 ? PAL.lawnDark : 0x4c8f3a);
  // Shed.
  b.at(-7.6, 0, -14, 0.42, 1, () => {
    b.box(3, 2.2, 2.4, PAL.tomato, 0, 1.1, 0);
    for (let x = -1.4; x <= 1.4; x += 0.28) b.box(0.03, 2.2, 0.02, 0xb52e1d, x, 1.1, 1.21);
    b.box(0.95, 1.7, 0.06, PAL.white, -0.5, 0.86, 1.22).box(0.78, 1.52, 0.07, PAL.cobalt, -0.5, 0.82, 1.23).ico(0.05, 0, PAL.mustard, -0.2, 0.82, 1.3);
    b.box(0.72, 0.6, 0.06, PAL.white, 0.8, 1.35, 1.22).box(0.56, 0.44, 0.06, DARK, 0.8, 1.35, 1.225).box(0.05, 0.44, 0.08, PAL.white, 0.8, 1.35, 1.24);
    b.gable(3.4, 1.15, 3, 0x5b4a4f, 0, 2.18, 0);
  });
  for (const s of [-1, 1]) glass(c, -7.6, -14, 0.42, 1, 0.8 + s * 0.1525, 1.35, 1.265, 0.255, 0.44);
  // House beyond the fence.
  b.at(9.5, 0, -25, -0.35, 1.25, () => {
    b.box(7, 3.6, 4.5, 0xf6ead0, 0, 1.8, 0).gable(7.8, 2.5, 5.4, PAL.cobalt, 0, 3.55, 0);
    for (const x of [-2.2, 0, 2.2]) b.box(1.1, 1.1, 0.08, PAL.white, x, 2.2, 2.26).box(0.9, 0.9, 0.08, DARK, x, 2.2, 2.27).box(0.06, 0.9, 0.12, PAL.white, x, 2.2, 2.28);
  });
  for (const x of [-2.2, 0, 2.2]) for (const s of [-1, 1]) glass(c, 9.5, -25, -0.35, 1.25, x + s * 0.24, 2.2, 2.325, 0.42, 0.9);
  { const p = on(9.5, -25, -0.35, 1.25, 2, 0, 0); c.props.push({ kind: 'chimney', x: p[0], y: 0, z: p[2], ry: -0.35, s: 1.25 }); }
  tree(b, 7.3, -14, 1.25, 0x55a03c, r); tree(b, -11, -18.5, 1.55, 0x4a9038, r); tree(b, -2.8, -23, 1.5, 0x67ae47, r); tree(b, 3.2, -21, 1.15, 0x3f8536, r); tree(b, 14, -19, 1.6, 0x5aa843, r);
  for (let i = 0; i < 9; i++) pine(b, -30 + i * 7.4 + r() * 3, -36 - r() * 14, 2 + r(), 0x3d8048, r);
  // Tyre swing, paddling pool, barbecue, flower beds.
  b.bar(8.3, 3.9, -13.7, 8.3, 1.25, -13.7, 0.02, 0xd9c79a, 3).add(new THREE.TorusGeometry(0.34, 0.13, 6, 12), PAL.rubber, 8.3, 0.85, -13.7, { ry: 0.5 });
  c.props.push({ kind: 'duck', x: -4.25, y: 0, z: -8.1 }); // brings its pool
  // A narrow screen sees none of the washing or the flower bed, so it gets its own, all of it lower than the rail the cans stand on.
  const low = c.near = new Builder(rng32(5));
  for (const [x, cut, color] of [[-0.44, 'shirt', PAL.tomato], [0.44, 'shorts', PAL.mustard]] as const) { c.props.push({ kind: 'cloth', x, y: 1.07, z: RAIL_Z + 0.13, cut, color, near: true }); for (const s of [-1, 1]) low.box(0.05, 0.12, 0.06, PAL.wood, x + s * 0.15, 1.05, RAIL_Z + 0.16); }
  for (const [x, y] of [[-2.25, 0.8], [-1.3, 0.72], [1.3, 0.78], [2.25, 0.7]] as const) c.props.push({ kind: 'sunflower', x, y, z: RAIL_Z + 0.3, near: true });
  const cols = [PAL.tomato, PAL.mustard, PAL.white, PAL.pink];
  for (let i = 0; i < 46; i++) { const s = r() > 0.5 ? 1 : -1; flower(b, s * (2.2 + r() * 7), -10.5 - r() * 0.5, 0.2 + r() * 0.25, cols[i % 4]!); }
  for (const x of [5.08, 5.64, 6.74, 7.3, 7.86]) { r(); c.props.push({ kind: 'sunflower', x, y: 1.95, z: -12.4 }); }
  for (let i = 0; i < 60; i++) { const x = (r() - 0.5) * 22, z = -4 - r() * 11; b.cone(0.05, 0.16, 3, r() > 0.5 ? 0x7fc152 : 0x4f9433, x, 0.07, z, { sway: 0.015 }); }
  clouds(c, 0xffffff, 17);
}

function fair(c: Ctx): void {
  const { b } = c, r = b.rng;
  b.ground(140, 90, 70, 46, -38, (_x, z) => (z < -34 ? (-34 - z) * 0.06 : 0), (x, z, q) => {
    const path = Math.abs(x + Math.sin(z * 0.3) * 0.7) < 2.4 && z < -11;
    return new THREE.Color(path ? 0xe6cd92 : 0x8fbb4c).multiplyScalar(0.94 + q * 0.12).getHex();
  });
  // Counter with a striped skirt. Quiet colours all through the fair: red, white, blue and yellow belong to the tins.
  const cream = 0xf1e6cc, plum = 0x76508c, mint = 0x86c7b3, lilac = 0xb39ad2, peach = 0xf0b48e;
  b.box(32, 0.09, 0.5, 0xc99a68, 0, RAIL_Y - 0.045, RAIL_Z);
  // The scallops hang from under the shelf and stand clear of the skirt, so no two faces ever share a plane.
  for (let i = 0; i < 64; i++) { const x = -15.75 + i * 0.5; b.box(0.5, 1.0, 0.05, i % 2 ? cream : plum, x, 0.54, RAIL_Z + 0.12).add(new THREE.CylinderGeometry(0.248, 0.248, 0.03, 12, 1, false, -Math.PI / 2, Math.PI), i % 2 ? 0x8d64a4 : 0xfff6df, x, RAIL_Y - 0.095, RAIL_Z + 0.2, { rx: Math.PI / 2 }); }
  posts(b, (x, y, z) => { b.cyl(0.36, 0.36, 0.1, 10, 0xc99a68, x, y - 0.05, z).cyl(0.23, 0.23, 0.1, 8, cream, x, y - 0.24, z); }, 0.18, plum);
  for (const s of [-1, 1]) { b.cyl(0.09, 0.11, 4.6, 8, plum, s * 5.6, 2.3, LINE_Z).ico(0.2, 1, PAL.mustard, s * 5.6, 4.68, LINE_Z); }
  const flags = [PAL.tomato, PAL.white, PAL.mustard, PAL.cobalt];
  sag(b, -5.6, 5.6, LINE_Y + 0.03, LINE_Z, 0.03, 0.014, PAL.white);
  bunting(b, -5.6, 4.6, 5.6, 4.6, LINE_Z, 0.2, 22, flags);
  bunting(b, -13, 5.6, -5.6, 4.6, LINE_Z - 1, 0.4, 14, flags); bunting(b, 5.6, 4.6, 13, 5.6, LINE_Z - 1, 0.4, 14, flags);
  for (const [x, z, R, h, a] of [[-7.6, -17, 2.9, 2.6, mint], [8.2, -19, 3.4, 2.9, lilac], [-16, -26, 4, 3.4, peach], [1.4, -31, 3.4, 3, mint], [19, -27, 3.6, 3, peach], [-17.5, -11, 2.7, 2.5, lilac], [17.5, -11.5, 2.7, 2.5, mint]] as const) bigTop(c, x, z, R, h, a, cream);
  // Ticket booth and popcorn cart.
  b.at(5.9, 0, -13.6, -0.3, 1, () => {
    b.box(1.5, 1.1, 1.1, 0x4f8f86, 0, 0.55, 0).box(1.7, 0.1, 1.3, cream, 0, 1.12, 0).box(1.7, 0.5, 1.3, 0x4f8f86, 0, 2.35, 0);
    for (const [x, z] of [[-0.7, 0.5], [0.7, 0.5], [-0.7, -0.5], [0.7, -0.5]] as const) b.box(0.09, 1.2, 0.09, PAL.white, x, 1.6, z);
  });
  b.at(-5.7, 0, -13.2, 0.4, 1, () => {
    b.box(1.2, 0.7, 0.8, plum, 0, 0.75, 0).box(1.3, 0.12, 0.9, 0xc99a68, 0, 1.88, 0); for (const x of [-0.55, 0.55]) for (const z of [-0.35, 0.35]) b.box(0.05, 0.75, 0.05, cream, x, 1.46, z);
    for (const s of [-1, 1]) b.add(new THREE.TorusGeometry(0.34, 0.05, 5, 12), PAL.white, 0.1, 0.36, s * 0.45);
  });
  toy(c, 'burst', -5.7, 1.1, -13.2, { ry: 0.4, up: 0.36, r: 0.55, n: 60, word: 'POP POP POP', chips: [0xfffaf0, 0xffe9ad, 0xfff3cf], sound: [['pop', 0.8, 1.5], ['pop', 0.6, 2], ['poof', 0.5, 1.5]],
    make: (q) => { q.box(0.96, 0.5, 0.6, 0xffefb0, 0, 0.27, 0, { jitter: 0.12 }); for (let i = 0; i < 26; i++) q.ico(0.09 + q.rng() * 0.03, 0, i % 3 ? 0xfffaf0 : 0xffe9ad, (q.rng() - 0.5) * 0.84, 0.52 + q.rng() * 0.14, (q.rng() - 0.5) * 0.5); } });
  // Prizes nobody has ever won, and a sign that says so.
  { const p = on(5.9, -13.6, -0.3, 1, 0, 2.35, 0.69); toy(c, 'spin', ...p, { ry: -0.3, axis: 'x', up: 0, r: 0.42, chips: [cream, PAL.mustard], n: 6, sound: [['dart', 0.8, 0.8], ['whoosh', 0.6, 1.4]], make: (q) => { q.box(1.3, 0.36, 0.05, cream).box(1.16, 0.24, 0.07, plum); for (let i = 0; i < 5; i++) q.add(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 5), PAL.mustard, -0.44 + i * 0.22, 0, 0, { rx: Math.PI / 2 }); } }); }
  for (const [i, k] of [0xc58a5a, 0xf08a9b, 0x8d6a4a].entries()) { const p = on(5.9, -13.6, -0.3, 1, -0.48 + i * 0.48, 1.17, 0.3); toy(c, 'knock', ...p, { ry: -0.3, up: 0.27, r: 0.27, chips: [k, PAL.white, 0xfff4dd], n: 12, word: ['SQUEAK', 'OOF', 'SQUEAK'][i]!, sound: [['yelp', 0.35, 1.7], ['cloth', 0.6, 1.3]],
    make: (q) => { q.ico(0.16, 1, k, 0, 0.16, 0).ico(0.13, 1, k, 0, 0.38, 0).ico(0.075, 1, 0xfff0d8, 0, 0.35, 0.09).ico(0.025, 0, 0x2a2228, 0, 0.375, 0.16); for (const s of [-1, 1]) q.ico(0.055, 1, k, s * 0.1, 0.48, 0).ico(0.065, 1, k, s * 0.15, 0.22, 0.06).ico(0.07, 1, k, s * 0.1, 0.06, 0.13).ico(0.02, 0, 0x2a2228, s * 0.05, 0.415, 0.115); } }); }
  // Ferris wheel.
  const w = new Builder(), R = 7.5, seats = 10;
  w.add(new THREE.TorusGeometry(R, 0.16, 5, 30), PAL.white).add(new THREE.TorusGeometry(R * 0.7, 0.09, 5, 24), peach).cyl(0.6, 0.6, 0.7, 10, plum, 0, 0, 0, { rx: Math.PI / 2 });
  for (let i = 0; i < seats; i++) { const a = (i / seats) * Math.PI * 2; w.bar(0, 0, 0, Math.cos(a) * R, Math.sin(a) * R, 0, 0.07, PAL.white, 4); }
  const wheel = c.mesh(w, false); wheel.position.set(-9, 10, -46);
  b.bar(-9, 10, -46.6, -12.5, 0, -46, 0.25, plum).bar(-9, 10, -46.6, -5.5, 0, -46, 0.25, plum);
  const cars: THREE.Mesh[] = [];
  const carCols = [peach, mint, lilac];
  const carGeo = carCols.map((k) => { const q = new Builder().box(1.3, 0.7, 1, k, 0, -0.9, 0).box(1.4, 0.12, 1.1, PAL.white, 0, -0.1, 0).bar(-0.6, -0.9, 0, -0.6, 0, 0, 0.04, PAL.white).bar(0.6, -0.9, 0, 0.6, 0, 0, 0.04, PAL.white).build(); c.own.push(q); return q; });
  for (let i = 0; i < seats; i++) { const m = new THREE.Mesh(carGeo[i % 3]!, c.mat); c.g.add(m); cars.push(m); }
  // The big wheel goes round by itself. Shot, it goes round a great deal faster.
  const ride = (t: number): void => cars.forEach((m, i) => { const a = t + (i / seats) * Math.PI * 2; m.position.set(-9 + Math.cos(a) * R, 10 + Math.sin(a) * R, -45.8); }); ride(0);
  toy(c, 'spin', -9, 10, -46, { obj: wheel, axis: 'z', idle: 0.12, turned: ride, up: 0, r: R + 0.9, chips: [peach, mint, lilac, cream], n: 16, word: 'WHEEEEE', sound: [['whoosh', 1, 0.7], ['yelp', 0.25, 1.5], ['yelp', 0.2, 1.9]] });
  for (let i = 0; i < 10; i++) tree(b, -34 + i * 7.6 + r() * 2, -44 - r() * 10, 1.7 + r() * 0.8, r() > 0.5 ? 0x6fae45 : 0x86b94a, r);
  for (let i = 0; i < 70; i++) b.box(0.1, 0.012, 0.07, flags[i % 4]!, (r() - 0.5) * 20, 0.012, -4 - r() * 9, { ry: r() * 6 });
  clouds(c, 0xfffaf0, 19);
}

function quarry(c: Ctx): void {
  const { b } = c, r = b.rng;
  const terr = (x: number, z: number): number => {
    const d = Math.max(Math.abs(x) * 0.95 - 10.5, -z - 17.5) + Math.sin(x * 0.7) * 0.8 + Math.sin(z * 0.9 + x * 0.3) * 0.6;
    return d < 0 ? 0 : Math.min(5, Math.floor(d / 3.2) + 1) * 2.4;
  };
  const strata = [0xe2bd82, 0xd3a566, 0xc58f52, 0xdcae72, 0xb98048, 0xe8c78f];
  b.ground(110, 80, 74, 54, -36, terr, (x, z, q) => new THREE.Color(strata[Math.round(terr(x, z) / 2.4) % 6]!).multiplyScalar(0.92 + q * 0.14).getHex());
  // Plank on oil drums.
  b.box(32, 0.1, 0.42, PAL.wood, 0, RAIL_Y - 0.05, RAIL_Z, { jitter: 0.05 });
  const drum = [0x54749c, 0xb0664c, 0xc7a04c];
  for (let i = 2; i < 11; i++) { const k = drum[i % 3]!; toy(c, 'squash', -15.6 + i * 2.4, 0, RAIL_Z, { up: 0.5, r: 0.46, flat: 0.62, stay: 0.5, chips: [k, 0xe0c492], n: 5, word: i % 3 ? undefined : 'BONG', sound: [['plink', 0.8, 0.3 + (i % 5) * 0.045], ['dart', 0.6, 0.6]],
    make: (q) => { q.cyl(0.36, 0.36, 1.05, 12, k, 0, 0.525, 0, { jitter: 0.03 }).cyl(0.385, 0.385, 0.05, 12, k, 0, 0.35, 0).cyl(0.385, 0.385, 0.05, 12, k, 0, 0.72, 0); } }); }
  posts(b, (x, y, z) => b.box(0.85, 0.12, 0.7, 0xa87a49, x, y - 0.06, z), 0.3, 0xc99a5f, 6);
  // Crane mast and cable.
  for (const s of [-1, 1]) {
    for (const [dx, dz] of [[-0.22, 0.2], [0.22, 0.2], [0, -0.22]] as const) b.bar(s * 5.7 + dx, 0, LINE_Z + dz, s * 5.7 + dx * 0.6, 4.7, LINE_Z + dz * 0.6, 0.045, PAL.mustard, 4);
    for (let i = 0; i < 8; i++) b.bar(s * 5.7 - 0.2, i * 0.58, LINE_Z + 0.18, s * 5.7 + 0.2, i * 0.58 + 0.5, LINE_Z + 0.18, 0.025, PAL.mustard, 3);
    b.box(0.5, 0.2, 0.5, PAL.rubber, s * 5.7, 0.1, LINE_Z);
  }
  sag(b, -5.7, 5.7, LINE_Y + 0.04, LINE_Z, 0.04, 0.022, PAL.rubber);
  // Toy excavator.
  const ex = (x: number, z: number, ry: number, s: number): void => { b.at(x, 0, z, ry, s, () => {
    for (const k of [-1, 1]) b.box(2.3, 0.5, 0.5, PAL.rubber, 0, 0.27, k * 0.75).cyl(0.27, 0.27, 0.52, 8, PAL.metalDark, -0.95, 0.27, k * 0.75, { rx: Math.PI / 2 }).cyl(0.27, 0.27, 0.52, 8, PAL.metalDark, 0.95, 0.27, k * 0.75, { rx: Math.PI / 2 });
    b.box(2, 0.9, 1.6, PAL.mustard, -0.2, 1.05, 0).box(0.9, 0.95, 0.8, PAL.mustard, 0.2, 1.9, -0.35).box(0.92, 0.55, 0.6, DARK, 0.23, 2, -0.35).box(0.6, 0.6, 1.62, PAL.rubber, -1.1, 1.1, 0);
    b.bar(0.7, 1.3, 0.35, 2.3, 3.1, 0.35, 0.17, PAL.mustard, 4).bar(2.3, 3.1, 0.35, 3.3, 1.5, 0.35, 0.13, PAL.mustard, 4).box(0.7, 0.55, 0.75, PAL.metalDark, 3.3, 1.2, 0.35, { rz: 0.4 });
  }); glass(c, x, z, ry, s, 0.7, 2, -0.35, 0.6, 0.55, Math.PI / 2); };
  ex(-7.2, -14.6, 0.35, 0.95);
  // Dump truck, rails, conveyor, rock piles.
  b.at(7.4, 0, -14.8, -2.75, 0.9, () => {
    b.box(3.2, 0.3, 1.5, PAL.rubber, 0, 0.7, 0).box(1, 1.2, 1.5, PAL.tomato, 1.2, 1.4, 0).box(0.2, 0.55, 1.3, DARK, 1.72, 1.65, 0).box(2, 0.9, 1.7, PAL.mustard, -0.5, 1.4, 0);
    for (const x of [-1, 1.1]) for (const z of [-0.75, 0.75]) b.cyl(0.45, 0.45, 0.35, 9, 0x2b2d33, x, 0.45, z, { rx: Math.PI / 2 });
  });
  const rubble: readonly (readonly [SfxName, number, number])[] = [['dart', 1, 0.5], ['poof', 0.6, 0.8]];
  { const p = on(7.4, -14.8, -2.75, 0.9, -0.5, 1.85, 0); toy(c, 'burst', ...p, { ry: -2.75, s: 0.9, up: 0.22, r: 0.8, n: 34, word: 'CRUNCH', chips: [PAL.stone, 0x8f8b82, 0xc4c0b6], sound: rubble, make: (q) => { for (let i = 0; i < 7; i++) rock(q, -0.7 + q.rng() * 1.4, 0.1, (q.rng() - 0.5) * 1.1, 0.35, PAL.stone, q.rng); } }); }
  // Somebody left this lying about. Everything near it finds out.
  b.box(1.1, 1.1, 1.0, PAL.wood, -4.15, 0.55, -14.6, { jitter: 0.05, ry: 0.2 }).box(1.16, 0.1, 1.06, PAL.woodDark, -4.15, 1.08, -14.6, { ry: 0.2 });
  toy(c, 'burst', -4.15, 1.13, -14.6, { ry: 0.25, up: 0.34, r: 0.5, n: 60, boom: 17, word: 'BOOM', chips: [0xffd34a, 0xff8a2a, 0xb9824f, 0x4a444c], sound: [['bossSmash', 0.55, 1], ['poof', 1.4, 0.5]],
    make: (q) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) q.cyl(0.115, 0.115, 0.62, 9, 0xd4452c, -0.24 + i * 0.24, 0.13 + j * 0.23, 0, { rx: Math.PI / 2 }).cyl(0.118, 0.118, 0.1, 9, 0xf6ead0, -0.24 + i * 0.24, 0.13 + j * 0.23, 0.1, { rx: Math.PI / 2 }); q.box(0.8, 0.06, 0.12, PAL.rubber, 0, 0.25, -0.1).bar(0, 0.46, 0.2, 0.1, 0.7, 0.24, 0.018, 0xe9e2cf, 4).ico(0.05, 0, 0xffd34a, 0.1, 0.72, 0.24); } });
  glass(c, 7.4, -14.8, -2.75, 0.9, 1.832, 1.65, 0, 1.3, 0.55, Math.PI / 2);
  b.bar(9.5, 0.4, -19, 3.4, 4.6, -21.5, 0.35, PAL.metalDark, 4).bar(3.4, 0, -21.5, 3.4, 4.5, -21.5, 0.12, PAL.mustard);
  toy(c, 'squash', 3.4, 0, -16.6, { s: 0.72, up: 0.8, r: 1.2, flat: 0.4, stay: 9, n: 30, word: 'FLUMP', chips: [0xd9b27a, 0xe8cf9f, 0xc99f68], sound: [['poof', 1, 0.5], ['rustle', 3, 0.5]], make: (q) => { q.cone(2.4, 2.2, 9, 0xd9b27a, 0, 1.1, 0, { jitter: 0.06 }); } });
  for (let i = 0; i < 26; i++) { const s = r() > 0.5 ? 1 : -1; rock(b, s * (3.6 + r() * 7), 0.05, -11.5 - r() * 6, 0.16 + r() * 0.5, r() > 0.4 ? 0xc99f68 : PAL.stone, r); }
  for (let i = 0; i < 30; i++) rock(b, (r() - 0.5) * 20, 0, -4 - r() * 9, 0.05 + r() * 0.09, 0xb98d57, r);
  for (let i = 0; i < 7; i++) toy(c, 'knock', -5.2 + (i % 4) * 0.5, 0, -8.4 + Math.floor(i / 4) * 0.4, { up: 0.2, r: 0.23, n: 5, chips: [PAL.tomato, PAL.white], sound: [['pop', 0.6, 0.8], ['whoosh', 0.5, 1.3]], make: (q) => { q.cone(0.15, 0.42, 7, PAL.tomato, 0, 0.21, 0).cyl(0.075, 0.105, 0.09, 7, PAL.white, 0, 0.23, 0).box(0.32, 0.03, 0.32, PAL.tomato, 0, 0.015, 0); } });
  for (const [x, z, s] of [[-13, -23, 1.6], [13, -25, 1.4], [-18, -33, 2]] as const) pine(b, x, z, s, 0x5f8f4a, r);
  clouds(c, 0xfff7e8, 20);
}

function boardwalk(c: Ctx): void {
  const { b, g } = c, r = b.rng;
  // Planks up to the rail, then sea. The front runs on both ways until the haze takes it, so there is no end to look off.
  b.box(260, 0.1, 40, 0x7d573f, 0, -0.17, 2.9);
  for (let i = 0; i < 26; i++) for (let k = 0; k < 6; k++) b.box(5.96, 0.12, 0.66, k % 2 ? 0xb98560 : 0xae7a54, -15 + k * 6 + ((i * 7) % 5) * 1.2, -0.06, 0.4 - i * 0.7, { jitter: 0.07 });
  for (let i = 0; i < 40; i++) for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { const x0 = s < 0 ? -18 + ((i * 7) % 5) * 1.2 : 18 + ((i * 7) % 5) * 1.2; b.box(23.94, 0.12, 0.66, (k + i) % 2 ? 0xb98560 : 0xae7a54, x0 + s * (12 + k * 24), -0.06, 10.2 - i * 0.7, { jitter: 0.07 }); }
  for (let i = 0; i < 14; i++) for (let k = 0; k < 3; k++) b.box(11.94, 0.12, 0.66, k % 2 ? 0xb98560 : 0xae7a54, -12 + k * 12 + ((i * 7) % 5) * 1.2, -0.06, 10.2 - i * 0.7, { jitter: 0.07 });
  // Beach huts along the front, none of them up to code.
  const huts = [0x7fb7a6, 0xd9a48c, 0x9aa7d0, 0xdcc48a, 0xb58fb0];
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) { const k = huts[(i + (s > 0 ? 2 : 0)) % 5]!; toy(c, 'squash', s * (15.5 + i * 3.1), 0, -8.2 + (i % 2) * 0.25, { up: 1.2, r: 1.25, flat: 0.1, stay: 16, n: 26, word: 'CRASH', chips: [k, 0xf4ecd8, PAL.wood], sound: [['dart', 1.2, 0.5], ['cloth', 1, 0.5], ['snap', 0.5, 0.6]],
    make: (q) => { q.box(2.1, 2, 1.9, k, 0, 1.05, 0).box(2.12, 0.1, 1.92, 0xf4ecd8, 0, 0.1, 0); for (let j = 0; j < 4; j++) q.box(0.22, 1.9, 0.03, 0xf4ecd8, -0.9 + j * 0.6, 1.05, 0.96); q.box(0.8, 1.5, 0.05, 0xf4ecd8, 0, 0.8, 0.99).box(0.66, 1.38, 0.06, k, 0, 0.78, 1.0).ico(0.05, 0, PAL.mustard, 0.22, 0.8, 1.06).add(new THREE.CylinderGeometry(0.001, 1.72, 0.95, 4, 1, false, Math.PI / 4), 0x6d5a6d, 0, 2.5, 0, { sz: 0.95 }).ico(0.09, 0, 0xf4ecd8, 0, 2.98, 0); } }); }
  const seaCols = [0x2f5f9a, 0x376ba6, 0x3f78b0, 0x5486b4, 0x7f8fb6, 0xb993a8];
  for (let i = 0; i < 9; i++) {
    const w = new Builder(rng32(i + 3)), n = 70, L = 270, col = seaCols[Math.min(5, i)]!;
    const s = new THREE.Shape(); s.moveTo(-L / 2, -4);
    for (let k = 0; k <= n * 2; k++) s.lineTo(-L / 2 + (L * k) / (n * 2), (k % 2 ? 0.34 : 0) * (1 - i * 0.05));
    s.lineTo(L / 2, -4);
    w.add(new THREE.ExtrudeGeometry(s, { depth: 4 + i * 1.5, bevelEnabled: false }), col, 0, 0, 0, { jitter: 0.03 });
    const m = c.mesh(w, false), z = -18.5 - i * (3.8 + i * 0.8), ph = i * 1.3;
    m.position.set(0, -1.15 + i * 0.13, z);
    c.moves.push((t) => { m.position.x = Math.sin(t * 0.35 + ph) * 1.5; m.position.y = -1.15 + i * 0.13 + Math.sin(t * 0.8 + ph) * 0.09; });
  }
  // Low sun on the water.
  const sun = new THREE.Mesh(new THREE.CircleGeometry(7, 32), new THREE.MeshBasicMaterial({ color: 0xfff0b8, fog: false }));
  sun.position.set(-15, 6.5, -88); g.add(sun); c.own.push(sun.geometry, sun.material);
  const glit = new THREE.MeshBasicMaterial({ color: 0xffe2a0, fog: false }), gq = new THREE.PlaneGeometry(1, 0.12); c.own.push(glit, gq);
  const glim = new THREE.InstancedMesh(gq, glit, 42); glim.frustumCulled = false; g.add(glim); c.own.push(glim);
  const seeds = Array.from({ length: 42 }, () => [r(), r(), r()] as const), m4 = new THREE.Matrix4();
  c.moves.push((t) => {
    seeds.forEach(([a, q, k], i) => {
      const z = -20 - a * 46, x = -15 * (z / -88) * 1.02 + (q - 0.5) * (2 + a * 7), w = Math.max(0.01, Math.sin(t * (1.2 + k * 2) + k * 20)) * (0.8 + a * 1.6);
      m4.makeScale(w, 1 + a, 1).setPosition(x, -0.35 + a * 0.9, z);
      glim.setMatrixAt(i, m4);
    });
    glim.instanceMatrix.needsUpdate = true;
  });
  // Railing with a flat top for the cans.
  b.box(200, 0.1, 0.4, 0xf4ecd8, 0, RAIL_Y - 0.05, RAIL_Z).box(200, 0.07, 0.07, 0xf4ecd8, 0, 0.72, RAIL_Z).box(200, 0.07, 0.07, 0xf4ecd8, 0, 0.36, RAIL_Z);
  for (let i = 0; i < 110; i++) b.box(0.16, 1.1, 0.16, 0xf4ecd8, -98.1 + i * 1.8, 0.55, RAIL_Z);
  posts(b, (x, y, z) => { b.cyl(0.3, 0.3, 0.09, 9, 0xf4ecd8, x, y - 0.045, z); for (let i = 0; i < 3; i++) b.add(new THREE.TorusGeometry(0.23, 0.05, 5, 10), 0xd8c08a, x, 1.2 + i * 0.09, z, { rx: Math.PI / 2 }); }, 0.21, 0x7a5236);
  // Lamp posts and string lights.
  for (const s of [-1, 1]) { b.cyl(0.07, 0.12, 4.7, 7, PAL.deep, s * 5.6, 2.35, LINE_Z).cyl(0.05, 0.32, 0.2, 8, PAL.deep, s * 5.6, 4.95, LINE_Z); }
  sag(b, -5.6, 5.6, LINE_Y + 0.05, LINE_Z, 0.05, 0.014, PAL.rubber);
  sag(b, -12, -5.6, 4.6, LINE_Z, 0.45, 0.014, PAL.rubber); sag(b, 5.6, 12, 4.6, LINE_Z, 0.45, 0.014, PAL.rubber); sag(b, -5.6, 5.6, 4.6, LINE_Z, 0.2, 0.014, PAL.rubber);
  const bulbM = new THREE.MeshBasicMaterial({ color: 0xffe9a8 }), bulbG = new THREE.IcosahedronGeometry(0.075, 1), bulbs = new THREE.InstancedMesh(bulbG, bulbM, 60); bulbs.frustumCulled = false;
  c.own.push(bulbM, bulbG, bulbs); g.add(bulbs);
  let n = 0;
  const string = (x0: number, x1: number, y: number, d: number, k: number): void => { for (let i = 1; i < k; i++) { const u = i / k; bulbs.setMatrixAt(n++, m4.makeTranslation(x0 + (x1 - x0) * u, y - d * 4 * u * (1 - u) - 0.09, LINE_Z)); } };
  string(-12, -5.6, 4.6, 0.45, 13); string(5.6, 12, 4.6, 0.45, 13); string(-5.6, 5.6, 4.6, 0.2, 22);
  for (const s of [-1, 1]) bulbs.setMatrixAt(n++, m4.makeScale(2.6, 2.6, 2.6).setPosition(s * 5.6, 4.76, LINE_Z));
  bulbs.count = n; c.props.push({ kind: 'bulbs', x: 0, y: 0, z: LINE_Z, mesh: bulbs, r: 0.075 });
  // Kiosk, deckchairs, sailboats, lighthouse, gulls.
  b.at(7.2, 0, -8.7, -0.7, 0.95, () => {
    b.box(2.2, 1.05, 1.5, PAL.mint, 0, 0.52, 0).box(2.4, 0.1, 1.8, PAL.white, 0, 1.08, 0);
    for (const [x, z] of [[-1, 0.7], [1, 0.7], [-1, -0.7], [1, -0.7]] as const) b.box(0.1, 1.3, 0.1, PAL.white, x, 1.7, z);
    for (let i = 0; i < 6; i++) b.box(0.42, 0.08, 2.1, i % 2 ? PAL.white : PAL.tomato, -1.05 + i * 0.42, 2.42, 0.1, { rx: 0.18 });
    b.cone(0.22, 0.6, 8, 0xd9a05a, 0, 2.9, 0.3, { rx: Math.PI });
  });
  { const p = on(7.2, -8.7, -0.7, 0.95, 0, 3.02, 0.3); toy(c, 'burst', ...p, { s: 0.95, up: 0.28, r: 0.3, n: 26, word: 'SPLAT', chips: [PAL.pink, 0xf7b3bf, 0xfff0f2], sound: [['splat', 0.7, 1.4]], make: (q) => { q.ico(0.26, 1, PAL.pink, 0, 0.28, 0).ico(0.05, 1, PAL.tomato, 0, 0.56, 0); } }); }
  // Beach balls, left where they stopped.
  for (const [x, z, s] of [[-4.1, -8.6, 1], [4.4, -9.1, 0.8], [-9.6, -8.9, 1.1]] as const) toy(c, 'knock', x, 0, z, { s, up: 0.3, r: 0.32, n: 4, chips: [PAL.white, PAL.mustard], sound: [['pop', 0.7, 0.6], ['cloth', 0.5, 1.6]], make: (q) => { for (let i = 0; i < 6; i++) q.add(new THREE.SphereGeometry(0.3, 2, 8, (i / 6) * Math.PI * 2, Math.PI / 3), [PAL.tomato, PAL.white, PAL.mustard, PAL.white, PAL.lift, PAL.white][i]!, 0, 0.3, 0); } });
  for (const [x, col] of [[-5.7, PAL.tomato], [-6.9, PAL.cobalt]] as const) toy(c, 'squash', x, 0, -7.7, { ry: 2.7, up: 0.5, r: 0.55, flat: 0.12, stay: 8, n: 8, word: 'SNAP', chips: [col, PAL.white, PAL.wood], sound: [['snap', 1, 0.8], ['cloth', 0.8, 0.9]], make: (q) => { for (let i = 0; i < 5; i++) q.box(0.13, 0.03, 1.2, i % 2 ? PAL.white : col, -0.26 + i * 0.13, 0.5, 0, { rx: -0.65 }); q.bar(-0.35, 0, 0.4, -0.35, 0.95, -0.5, 0.03, PAL.wood).bar(0.35, 0, 0.4, 0.35, 0.95, -0.5, 0.03, PAL.wood).bar(-0.35, 0, -0.5, -0.35, 0.5, 0.35, 0.03, PAL.wood).bar(0.35, 0, -0.5, 0.35, 0.5, 0.35, 0.03, PAL.wood); } });
  const boat = (x: number, z: number, s: number, col: number, sp: number): void => {
    const q = new Builder().add(new THREE.CylinderGeometry(1.5, 0.9, 0.7, 6), col, 0, 0.2, 0, { sz: 0.45 }).bar(0, 0.4, 0, 0, 4, 0, 0.06, PAL.wood).add(new THREE.CylinderGeometry(0.02, 1.4, 3, 3), PAL.white, 0.25, 2.2, 0, { sz: 0.08 });
    const m = c.mesh(q, false); m.scale.setScalar(s); c.moves.push((t) => { m.position.set(x + Math.sin(t * sp) * 5, -0.1 + Math.sin(t * 0.9 + x) * 0.12, z); m.rotation.z = Math.sin(t * 0.7 + x) * 0.05; });
    toy(c, 'squash', x, -0.1, z, { obj: m, s, up: 1.8, r: 1.7, flat: 0.03, stay: 10, n: 24, word: 'GLUG', chips: [0xbfe3f5, PAL.white, 0x5486b4], sound: [['splash', 1, 0.6], ['splat', 0.5, 0.6]] });
  };
  boat(9, -34, 1.1, PAL.tomato, 0.05); boat(-4, -48, 1.3, PAL.cobalt, 0.04);
  b.at(24, 0, -52, 0, 1.5, () => { b.ico(4, 1, 0x6d5a6d, 0, -1.4, 0, { rough: 0.5, sy: 0.6, jitter: 0.06 }); for (let i = 0; i < 5; i++) b.cyl(0.95 - i * 0.09, 1.04 - i * 0.09, 1.5, 10, i % 2 ? PAL.white : PAL.tomato, 0, 1.4 + i * 1.5, 0); b.cyl(0.8, 0.8, 0.2, 10, PAL.deep, 0, 8.3, 0).cyl(0.42, 0.42, 0.8, 8, 0xffefb0, 0, 8.8, 0).cone(0.7, 0.7, 8, PAL.tomato, 0, 9.5, 0); });
  clouds(c, 0xf6b6a2, 15);
}

function moon(c: Ctx): void {
  const { b, g } = c, r = b.rng;
  const cr = [[-6, -15, 2.6], [7.5, -17, 3.2], [1, -24, 4], [-14, -26, 5], [15, -30, 5], [4.6, -7.4, 0.9], [-4.9, -7, 0.7], [-1.5, -5.4, 0.45]] as const;
  const h = (x: number, z: number): number => {
    let y = z < -20 ? Math.min(7, (-20 - z) * 0.14) * (0.5 + 0.5 * Math.sin(x * 0.17 + z * 0.05)) : 0;
    for (const [cx, cz, R] of cr) { const d = Math.hypot(x - cx, z - cz) / R; if (d < 1.35) y += d < 0.85 ? -0.12 * R * (1 - d * d * 1.1) : 0.09 * R * (1 - Math.abs(d - 1) / 0.35); }
    return y;
  };
  b.ground(120, 90, 150, 100, -38, h, (_x, _z, q) => new THREE.Color(0xa9acb8).multiplyScalar(0.92 + q * 0.13).getHex());
  // Pipe rail on struts.
  b.box(32, 0.08, 0.42, 0xdfe3ea, 0, RAIL_Y - 0.04, RAIL_Z).cyl(0.09, 0.09, 32, 8, PAL.tomato, 0, 0.86, RAIL_Z, { rz: Math.PI / 2 });
  for (let i = 0; i < 15; i++) { const x = -15.4 + i * 2.2; b.bar(x - 0.35, 0, RAIL_Z, x, 1.08, RAIL_Z, 0.045, PAL.metal).bar(x + 0.35, 0, RAIL_Z, x, 1.08, RAIL_Z, 0.045, PAL.metal).cyl(0.14, 0.17, 0.06, 8, PAL.mustard, x - 0.35, 0.03, RAIL_Z).cyl(0.14, 0.17, 0.06, 8, PAL.mustard, x + 0.35, 0.03, RAIL_Z); }
  posts(b, (x, y, z) => b.cyl(0.4, 0.3, 0.14, 8, PAL.white, x, y - 0.07, z).cyl(0.2, 0.2, 0.18, 8, PAL.mustard, x, y - 0.4, z), 0.13, PAL.metal);
  for (const s of [-1, 1]) b.cyl(0.05, 0.1, 4.8, 6, PAL.metal, s * 5.6, 2.4, LINE_Z).ico(0.12, 1, PAL.tomato, s * 5.6, 4.85, LINE_Z);
  for (const s of [-1, 1]) toy(c, 'spin', s * 6.25, 3.5, LINE_Z, { ry: s * 0.4, up: 0, r: 0.5, chips: [PAL.lift, 0x9fb8ff, PAL.white], n: 8, sound: [['plink', 0.7, 0.6], ['whoosh', 0.7, 1.1]], make: (q) => { q.box(1.1, 0.6, 0.04, PAL.lift).box(1.12, 0.03, 0.06, PAL.white).box(0.03, 0.62, 0.06, PAL.white).cyl(0.03, 0.03, 0.75, 6, PAL.metal); } });
  sag(b, -5.6, 5.6, LINE_Y + 0.02, LINE_Z, 0.02, 0.016, PAL.metal);
  // Greenhouse dome with a tree in it, lander, buggy, gnome flag.
  b.at(-7.7, 0, -14.4, 0.3, 1, () => {
    b.cyl(2.2, 2.35, 0.4, 14, PAL.white, 0, 0.2, 0);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI; for (let k = 0; k < 6; k++) { const p = (k / 6) * Math.PI, q = ((k + 1) / 6) * Math.PI, f = (t: number): [number, number, number] => [Math.cos(t) * 2.1 * Math.cos(a), 0.4 + Math.sin(t) * 2.1, Math.cos(t) * 2.1 * Math.sin(a)]; b.bar(...f(p), ...f(q), 0.04, PAL.white, 4); } }
    b.cyl(1.9, 1.9, 0.1, 12, 0x5a3d2a, 0, 0.42, 0).cyl(0.1, 0.14, 0.9, 5, PAL.bark, 0, 0.85, 0).ico(0.75, 1, 0x5fb548, 0, 1.6, 0, { rough: 0.1, jitter: 0.1 });
  });
  for (const [x, y, z] of [[0.4, 1.6, 0.66], [-0.34, 1.9, 0.62], [0.05, 1.3, 0.78]] as const) { const p = on(-7.7, -14.4, 0.3, 1, x, y, z); toy(c, 'burst', ...p, { up: 0, r: 0.15, n: 18, word: 'SPLAT', chips: [PAL.tomato, 0xff7a5e, 0xffd9a0], sound: [['splat', 0.6, 1.7]], make: (q) => { q.ico(0.12, 1, PAL.tomato, 0, 0, 0).cone(0.05, 0.06, 5, 0x3f8536, 0, 0.12, 0); } }); }
  b.at(7.6, 0, -15.2, -0.9, 1.1, () => {
    b.cyl(1.2, 1.35, 1.1, 8, PAL.mustard, 0, 1.4, 0, { jitter: 0.08 }).cyl(0.7, 1.1, 1, 8, PAL.white, 0, 2.45, 0).cyl(0.36, 0.36, 0.08, 12, PAL.metal, 0, 2.5, 0.92, { rx: 1.2 }).cyl(0.3, 0.3, 0.1, 12, DARK, 0, 2.5, 0.92, { rx: 1.2 }).cone(0.55, 0.7, 8, PAL.metalDark, 0, 0.75, 0);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.78; b.bar(Math.cos(a), 1.3, Math.sin(a), Math.cos(a) * 1.9, 0.05, Math.sin(a) * 1.9, 0.07, PAL.metal).cyl(0.28, 0.3, 0.08, 8, PAL.metal, Math.cos(a) * 1.9, 0.04, Math.sin(a) * 1.9); }
    b.bar(0.4, 2.9, 0, 0.8, 3.9, 0, 0.03, PAL.metal).ico(0.1, 0, PAL.tomato, 0.8, 3.95, 0);
  });
  glass(c, 7.6, -15.2, -0.9, 1.1, 0, 2.5 + 0.056 * Math.cos(1.2), 0.92 + 0.056 * Math.sin(1.2), 0.3, 0.3, 0, 1.2 - Math.PI / 2, true);
  b.bar(4.4, 0, -13, 4.4, 2.2, -13, 0.035, PAL.white);
  toy(c, 'spin', 4.4, 1.9, -13, { up: 0, r: 0.62, chips: [PAL.cobalt, PAL.white], n: 6, sound: [['cloth', 0.9, 1], ['whoosh', 0.8, 1]], make: (q) => { q.box(0.95, 0.58, 0.03, PAL.cobalt, 0.5, 0, 0).cone(0.12, 0.28, 6, PAL.tomato, 0.5, 0.12, 0.04).ico(0.09, 1, PAL.white, 0.5, -0.08, 0.04); } });
  // Loose rocks. There is not much holding them down.
  for (const [i, [x, z, s]] of ([[-3.6, -8.3, 0.34], [3.7, -8.8, 0.3], [-5.9, -9, 0.42], [6.4, -9.1, 0.4], [-8.6, -10.8, 0.5], [9.2, -11.4, 0.55]] as const).entries()) toy(c, 'knock', x, 0, z, { up: s * 0.55, r: s * 1.05, n: 12, word: i % 3 ? undefined : 'BYE', chips: [0x8d909d, 0xb7bac5, 0xd6d9e2], sound: [['dart', 0.9, 0.6], ['poof', 0.4, 0.9]], make: (q) => { q.ico(s, 1, i % 2 ? 0x9da0ad : 0xb7bac5, 0, s * 0.55, 0, { rough: s * 0.2, jitter: 0.09, sy: 0.8 }); } });
  for (let i = 0; i < 40; i++) { const s = r() > 0.5 ? 1 : -1; rock(b, s * (2 + r() * 10), 0, -5 - r() * 14, 0.08 + r() * 0.26, r() > 0.5 ? 0x8d909d : 0xb7bac5, r); }
  for (let i = 0; i < 12; i++) b.cone(4 + r() * 5, 5 + r() * 8, 6, 0x7f8290, -60 + i * 11 + r() * 4, 1, -70 - r() * 8, { jitter: 0.07, ry: r() * 3 });
  const n = 420, p = new Float32Array(n * 3), sg = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { const a = r() * Math.PI * 2, e = Math.asin(r() * 0.98); p.set([Math.cos(a) * Math.cos(e) * 150, Math.sin(e) * 150, Math.sin(a) * Math.cos(e) * 150], i * 3); }
  sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const sm = new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false });
  g.add(new THREE.Points(sg, sm)); c.own.push(sg, sm);
  // Earth.
  const eg = new THREE.IcosahedronGeometry(9, 5), ep = eg.getAttribute('position'), ec = new Float32Array(ep.count * 3), k = new THREE.Color();
  for (let i = 0; i < ep.count; i += 3) {
    const x = (ep.getX(i) + ep.getX(i + 1) + ep.getX(i + 2)) / 27, y = (ep.getY(i) + ep.getY(i + 1) + ep.getY(i + 2)) / 27, z = (ep.getZ(i) + ep.getZ(i + 1) + ep.getZ(i + 2)) / 27;
    const land = Math.sin(x * 4.2 + 1.3) * Math.sin(y * 3.7 + z * 2.1) + 0.55 * Math.sin(z * 6.3 + x * 3) * Math.cos(y * 5.1), cloud = Math.sin(y * 13 + Math.sin(x * 5 + z * 4) * 2);
    k.set(Math.abs(y) > 0.88 ? 0xffffff : cloud > 0.86 ? 0xf4f8ff : land > 0.28 ? (Math.abs(y) < 0.3 ? 0x86b356 : 0x5a9c4c) : 0x2f74c9);
    for (let q = 0; q < 3; q++) ec.set([k.r, k.g, k.b], (i + q) * 3);
  }
  eg.setAttribute('color', new THREE.BufferAttribute(ec, 3)); eg.computeVertexNormals();
  const em = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false, emissive: 0x223355 }), earth = new THREE.Mesh(eg, em);
  earth.position.set(-19, 24, -78); earth.rotation.z = 0.4; c.own.push(eg, em); // not added here: as part of the zone it would stand in its own way
  toy(c, 'spin', -19, 24, -78, { obj: earth, idle: 0.03, up: 0, r: 9, n: 20, chips: [0x2f74c9, 0x86b356, PAL.white], word: 'OI!', sound: [['whoosh', 1, 0.5], ['bull', 0.5, 0.5]] });
}

const BUILD: Record<ZoneId, (c: Ctx) => void> = { backyard, fair, quarry, boardwalk, moon };

export function buildZone(id: ZoneId, mat: THREE.Material): Zone {
  const look = LOOKS[id], g = new THREE.Group(), own: { dispose(): void }[] = [], moves: Move[] = [];
  const c: Ctx = {
    b: new Builder(rng32(11)), g, mat, moves, own, props: [], near: null,
    mesh(b, shadow = true, own2 = mat) { const geo = b.build(), m = new THREE.Mesh(geo, own2); m.castShadow = shadow; m.receiveShadow = shadow; g.add(m); own.push(geo); return m; },
  };
  BUILD[id](c);
  const ground = c.mesh(c.b), near = c.near ? c.mesh(c.near) : null;
  ground.matrixAutoUpdate = false;
  // Sky dome: three-stop gradient on vertices.
  const sky = new THREE.SphereGeometry(170, 24, 24), p = sky.getAttribute('position'), col = new Float32Array(p.count * 3);
  const top = new THREE.Color(look.skyTop), mid = new THREE.Color(look.skyMid), low = new THREE.Color(look.skyLow), k = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const e = Math.max(0, p.getY(i) / 170);
    if (e < 0.22) k.lerpColors(low, mid, e / 0.22); else k.lerpColors(mid, top, Math.min(1, (e - 0.22) / 0.5));
    col.set([k.r, k.g, k.b], i * 3);
  }
  sky.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const sm = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  const dome = new THREE.Mesh(sky, sm); dome.renderOrder = -10; dome.frustumCulled = false; g.add(dome); own.push(sky, sm);
  let last = 0;
  return {
    look, group: g, props: c.props, near,
    update(t, calm) { last = calm ? 0 : t; for (const m of moves) m(last); },
    dispose() { g.removeFromParent(); for (const o of own) o.dispose(); },
  };
}
