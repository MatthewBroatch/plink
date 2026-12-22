import * as THREE from 'three';

/** Palette from docs/DESIGN.md plus the toy colours the yard needs. */
export const PAL = {
  cobalt: 0x1b3f8f, deep: 0x12295f, lift: 0x2d59bd, white: 0xfbfaf3, tomato: 0xe23d28, mustard: 0xf7b92b,
  lawn: 0x6fb344, lawnDark: 0x3f7d33, sky: 0x8ed0ee,
  wood: 0xb9824f, woodDark: 0x8a5a34, bark: 0x7a5236, metal: 0xc6ccd2, metalDark: 0x7f8890, rubber: 0x33363d,
  skin: 0xf0b98d, skin2: 0x9b6442, straw: 0xe7c65f, denim: 0x4a73b5, stone: 0xa9a59b, pink: 0xf08a9b, mint: 0x7fd0b0,
} as const;

/** Small deterministic generator, so a zone looks the same each visit. */
export function rng32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash3 = (x: number, y: number, z: number, k: number): number => {
  const s = Math.sin(Math.round(x * 97) * 12.9898 + Math.round(y * 97) * 78.233 + Math.round(z * 97) * 37.719 + k * 11.13) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
};

export interface Place {
  rx?: number; ry?: number; rz?: number; sx?: number; sy?: number; sz?: number; s?: number;
  /** Random lightness per face, 0..1. */
  jitter?: number;
  /** Random vertex displacement in local units: makes rocks and foliage lumpy. */
  rough?: number;
  /** Wind sway at the top of the shape, metres. */
  sway?: number;
}

/** Collects many coloured primitives into one flat-shaded, vertex-coloured geometry: one draw call. */
export class Builder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private swy: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];
  constructor(readonly rng: () => number = rng32(7)) {}

  /** Run `fn` with everything it adds moved, turned and scaled. */
  at(x: number, y: number, z: number, ry: number, s: number, fn: () => void): this {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(s, s, s));
    this.stack.push(this.stack[this.stack.length - 1]!.clone().multiply(m));
    fn();
    this.stack.pop();
    return this;
  }

  add(geo: THREE.BufferGeometry, color: number, x = 0, y = 0, z = 0, p: Place = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const src = g.getAttribute('position');
    const s = p.s ?? 1;
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0)),
      new THREE.Vector3((p.sx ?? 1) * s, (p.sy ?? 1) * s, (p.sz ?? 1) * s));
    m.premultiply(this.stack[this.stack.length - 1]!);
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
    const n = new THREE.Vector3(), e = new THREE.Vector3(), c = new THREE.Color(), base = new THREE.Color(color);
    let minY = Infinity, maxY = -Infinity;
    if (p.sway) for (let i = 0; i < src.count; i++) { minY = Math.min(minY, src.getY(i)); maxY = Math.max(maxY, src.getY(i)); }
    for (let i = 0; i < src.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const q = v[k as 0 | 1 | 2];
        q.fromBufferAttribute(src as THREE.BufferAttribute, i + k);
        if (p.sway) this.swy.push(p.sway * (0.35 + 0.65 * (q.y - minY) / (maxY - minY || 1))); else this.swy.push(0);
        if (p.rough) { const ox = q.x, oy = q.y, oz = q.z; q.set(ox + hash3(ox, oy, oz, 1) * p.rough, oy + hash3(ox, oy, oz, 2) * p.rough, oz + hash3(ox, oy, oz, 3) * p.rough); }
        q.applyMatrix4(m);
      }
      n.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0])).normalize();
      c.copy(base);
      if (p.jitter) c.multiplyScalar(1 + (this.rng() * 2 - 1) * p.jitter);
      for (const q of v) { this.pos.push(q.x, q.y, q.z); this.nor.push(n.x, n.y, n.z); this.col.push(c.r, c.g, c.b); }
    }
    if (g !== geo) g.dispose();
    geo.dispose();
    return this;
  }
  box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0, p?: Place): this { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, p); }
  cyl(rt: number, rb: number, h: number, seg: number, color: number, x = 0, y = 0, z = 0, p?: Place): this { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y, z, p); }
  cone(r: number, h: number, seg: number, color: number, x = 0, y = 0, z = 0, p?: Place): this { return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y, z, p); }
  ico(r: number, detail: number, color: number, x = 0, y = 0, z = 0, p?: Place): this { return this.add(new THREE.IcosahedronGeometry(r, detail), color, x, y, z, p); }
  /** Pitched roof: ridge along x, sitting on y. */
  gable(w: number, h: number, d: number, color: number, x: number, y: number, z: number): this {
    const t = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, h)]);
    return this.add(new THREE.ExtrudeGeometry(t, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2), color, x, y, z, { ry: Math.PI / 2 });
  }
  /** A bar between two points: ropes, struts, legs. */
  bar(ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, color: number, seg = 5): this {
    const a = new THREE.Vector3(ax, ay, az), d = new THREE.Vector3(bx, by, bz).sub(a), len = d.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    return this.add(new THREE.CylinderGeometry(r, r, len, seg), color, ax + d.x / 2, ay + d.y / 2, az + d.z / 2, { rx: e.x, ry: e.y, rz: e.z });
  }
  /** Colours each triangle by its centre. Used for lawns and hills. */
  ground(w: number, d: number, nx: number, nz: number, z: number, height: (x: number, z: number) => number, color: (x: number, z: number, r: number) => number): this {
    const g = new THREE.PlaneGeometry(w, d, nx, nz).rotateX(-Math.PI / 2).toNonIndexed();
    const a = g.getAttribute('position'), n = new THREE.Vector3(), c = new THREE.Color();
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const, e = new THREE.Vector3();
    for (let i = 0; i < a.count; i += 3) {
      for (let k = 0; k < 3; k++) { const q = v[k as 0 | 1 | 2]; q.fromBufferAttribute(a as THREE.BufferAttribute, i + k); q.z += z; q.y = height(q.x, q.z); }
      n.subVectors(v[1], v[0]).cross(e.subVectors(v[2], v[0])).normalize();
      c.set(color((v[0].x + v[1].x + v[2].x) / 3, (v[0].z + v[1].z + v[2].z) / 3, this.rng()));
      for (const q of v) { this.pos.push(q.x, q.y, q.z); this.nor.push(n.x, n.y, n.z); this.col.push(c.r, c.g, c.b); this.swy.push(0); }
    }
    g.dispose();
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('sway', new THREE.Float32BufferAttribute(this.swy, 1));
    g.computeBoundingSphere();
    return g;
  }
}

/** Vertex-coloured matte material with wind. `wind.value` is the clock. */
export function toyMaterial(wind: { value: number }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms['uWind'] = wind;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;\nattribute float sway;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sway * sin(uWind * 1.7 + position.x * 0.9 + position.z * 0.6);\ntransformed.z += sway * 0.5 * sin(uWind * 1.3 + position.x);');
  };
  return m;
}

// ---------- Targets ----------
export const CAN_R = 0.26, CAN_H = 0.66;
/** Label sheet rows: metal below 0.1 and above 0.9, paper between. */
export function canGeometry(crumple = 0): THREE.BufferGeometry {
  const r = CAN_R, h = CAN_H, b = r * 0.955;
  const prof: [number, number, number][] = [
    [0.0001, 0, 0], [r * 0.93, 0, 0.02], [r, 0.02, 0.04], [r, 0.045, 0.07], [b, 0.065, 0.1],
    [b, h * 0.35, 0.36], [b, h * 0.65, 0.64], [b, h - 0.065, 0.9], [r, h - 0.045, 0.93], [r, h - 0.02, 0.95], [r * 0.93, h, 0.97], [r * 0.9, h - 0.02, 0.98], [0.0001, h - 0.02, 1]];
  const seg = 14;
  const lathe = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const uv = lathe.getAttribute('uv') as THREE.BufferAttribute, pos = lathe.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, prof[i % prof.length]![2]);
  if (crumple) {
    const k = crumple * 1.9;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i) - h / 2, z = pos.getZ(i);
      const a = Math.atan2(z, x), mid = 1 - Math.abs(y) / (h / 2);
      const pinch = 1 - 0.55 * mid * Math.max(0, Math.cos(a - k)) - 0.22 * mid * Math.max(0, Math.cos(a - k - 2.4));
      x *= pinch; z *= pinch;
      y *= 0.74; x += y * 0.3 * Math.cos(k); z += y * 0.3 * Math.sin(k);
      y += 0.05 * Math.sin(a * 2 + k) * (1 - mid * 0.4);
      pos.setXYZ(i, x, y, z);
    }
  }
  const g = lathe.toNonIndexed();
  lathe.dispose();
  g.computeVertexNormals();
  return g;
}

const LABELS: { word: string; bg: string; band: string; ink: string }[] = [
  { word: 'BEANS', bg: '#e23d28', band: '#fbfaf3', ink: '#e23d28' },
  { word: 'PEAS', bg: '#3f8f43', band: '#fbfaf3', ink: '#2c6b33' },
  { word: 'CORN', bg: '#f7b92b', band: '#1b3f8f', ink: '#fbfaf3' },
  { word: 'SOUP', bg: '#fbfaf3', band: '#e23d28', ink: '#fbfaf3' },
  { word: 'TUNA', bg: '#2d59bd', band: '#fbfaf3', ink: '#1b3f8f' },
];
export const LABEL_COLORS = LABELS.map((l) => new THREE.Color(l.bg).getHex());
/** One can's label. `k` times the usual sharpness, for a can seen close up. */
export function canMaterial(i: number, k = 1): THREE.MeshLambertMaterial {
    const l = LABELS[i]!;
    const cv = document.createElement('canvas');
    cv.width = 512 * k; cv.height = 128 * k;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const draw = (): void => {
      const c = cv.getContext('2d')!;
      c.setTransform(k, 0, 0, k, 0, 0);
      c.fillStyle = '#d5dade'; c.fillRect(0, 0, 512, 128);
      c.fillStyle = l.bg; c.fillRect(0, 13, 512, 102);
      c.fillStyle = l.band; c.fillRect(0, 36, 512, 56);
      c.fillStyle = l.ink; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = '40px "Bowlby One", "Arial Black", sans-serif';
      for (const x of [128, 384]) c.fillText(l.word, x, 66, 170);
      tex.needsUpdate = true;
    };
    draw();
    void document.fonts?.load('40px "Bowlby One"').then(draw, () => {});
    return new THREE.MeshLambertMaterial({ map: tex });
}
export const canMaterials = (): THREE.MeshLambertMaterial[] => LABELS.map((_, i) => canMaterial(i));

/** Rings as fractions of the plate radius. The mustard eye is exactly the "bull" zone of plateQuality. */
export const PLATE_R = 0.44;
export const PLATE_DROP = 0.95;
export function plateGeometry(hanging: boolean): THREE.BufferGeometry {
  const b = new Builder(), r = PLATE_R, q = Math.PI / 2;
  if (hanging) for (const s of [-1, 1]) b.bar(s * 0.2, 0.36, -0.05, s * 0.2, PLATE_DROP, -0.05, 0.011, 0xf4f1e6, 3);
  const ring = (f: number, c: number, z: number): void => { b.cyl(r * f, r * f, 0.03, 26, c, 0, 0, z, { rx: q }); };
  ring(1, PAL.cobalt, -0.045); ring(0.84, PAL.white, -0.035); ring(0.62, PAL.tomato, -0.026); ring(0.42, PAL.white, -0.02); ring(0.22, PAL.mustard, -0.015);
  return b.build();
}
export function balloonGeometry(rx: number, ry: number): THREE.BufferGeometry {
  return new Builder()
    .add(new THREE.SphereGeometry(1, 18, 12), 0xffffff, 0, 0, 0, { sx: rx, sy: ry, sz: rx })
    .cone(rx * 0.13, rx * 0.2, 6, 0xdddddd, 0, -ry - rx * 0.05, 0)
    .bar(0, -ry - rx * 0.1, 0, 0.03, -ry - 0.55, 0, 0.008, 0xf4f1e6, 3)
    .add(new THREE.SphereGeometry(1, 6, 4), 0xffffff, -rx * 0.36, ry * 0.42, rx * 0.74, { sx: rx * 0.1, sy: ry * 0.18, sz: 0.02, rz: 0.5 })
    .build();
}
/** Maple leaf, one unit from stalk to tip and back. */
const HALF: readonly (readonly [number, number])[] = [[0, 1], [0.2, 0.62], [0.4, 0.72], [0.32, 0.2], [0.58, 0.44], [0.66, 0.3], [1, 0.32], [0.88, 0.02], [0.96, -0.08], [0.5, -0.44], [0.56, -0.62], [0.07, -0.54], [0.05, -1]];
export const LEAF: readonly (readonly [number, number])[] = [...HALF, ...HALF.slice(1).reverse().map(([x, y]): [number, number] => [-x, y])];
/** Golden barrel, axis along z. Its corners stay inside the round hit area whichever way it rolls. */
export function barrelGeometry(): THREE.BufferGeometry {
  const b = new Builder(), q = Math.PI / 2, n = 14, prof = [[0.225, -0.34], [0.272, -0.2], [0.29, 0], [0.272, 0.2], [0.225, 0.34]].map(([r, y]) => new THREE.Vector2(r, y));
  for (let i = 0; i < n; i++) b.add(new THREE.LatheGeometry(prof, 1, (i / n) * Math.PI * 2, (Math.PI * 2) / n), i % 2 ? 0xffd34a : 0xf2ab1c, 0, 0, 0, { rx: q });
  for (const [z, r] of [[-0.29, 0.256], [-0.13, 0.294], [0.13, 0.294], [0.29, 0.256]] as const) b.cyl(r, r, 0.05, 16, 0xa8650c, 0, 0, z, { rx: q });
  for (const s of [-1, 1]) {
    b.cyl(0.21, 0.21, 0.02, 14, 0xffe48a, 0, 0, s * 0.332, { rx: q });
    b.add(new THREE.ShapeGeometry(new THREE.Shape(LEAF.map(([x, y]) => new THREE.Vector2(x * 0.17, y * 0.17)))), 0xc22e18, 0, 0, s * 0.3435, { ry: s > 0 ? 0 : Math.PI });
  }
  b.cyl(0.04, 0.05, 0.05, 8, 0xfff6cf, 0, 0.295, 0);
  return b.build();
}
export const CAP_R = 0.11;
export function capGeometry(): THREE.BufferGeometry {
  const b = new Builder(), q = Math.PI / 2;
  b.cyl(CAP_R * 0.86, CAP_R, 0.05, 18, PAL.tomato, 0, 0, -0.025, { rx: q });
  b.cyl(CAP_R * 0.6, CAP_R * 0.6, 0.02, 14, PAL.white, 0, 0, -0.006, { rx: q });
  return b.build();
}
/** Coin radius by tier at 10 m: about 60%, 45% and 30% of a can's width across. */
export const COIN_R = [0, 0.156, 0.117, 0.08] as const;
export const COIN_COLORS = [0, 0xe0803c, 0xdfe7ee, 0xffcb30] as const;
/** Dark rim, so a coin stands off a pale sky as well as a dark fence. */
const COIN_RIM = [0, 0x6e2f10, 0x33465e, 0x7a4a00] as const;
const COIN_DARK = [0, 0xa9511f, 0x97a5b3, 0xc98a08] as const;
/** Raised rim, sunk face, a tin-can stamp on both sides. */
export function coinGeometry(tier: 1 | 2 | 3): THREE.BufferGeometry {
  const b = new Builder(), r = COIN_R[tier], q = Math.PI / 2, t = r * 0.2;
  b.cyl(r, r, t, 20, COIN_COLORS[tier], 0, 0, 0, { rx: q }).cyl(r * 0.78, r * 0.78, t * 1.06, 18, COIN_DARK[tier], 0, 0, 0, { rx: q });
  b.box(r * 0.62, r * 0.84, t * 1.25, COIN_COLORS[tier]).box(r * 0.74, r * 0.13, t * 1.32, 0xffffff, 0, r * 0.4, 0).box(r * 0.74, r * 0.13, t * 1.32, 0xffffff, 0, -r * 0.4, 0);
  return b.build();
}
/** Pale lens that always faces you and is exactly the hit area, so an edge-on coin still shows its full target. */
export function coinHalo(tier: 1 | 2 | 3): THREE.BufferGeometry {
  const r = COIN_R[tier], n = 28, dark = new THREE.Color(COIN_RIM[tier]), p: number[] = [], c: number[] = [], in_ = 0.8;
  const v = (a: number, f: number, al: number, rim = false): void => { p.push(Math.cos(a) * r * f, Math.sin(a) * r * f, 0); if (rim) c.push(dark.r, dark.g, dark.b, al); else c.push(1, 1, 0.9, al); };
  const ring = (a: number, b: number, f: number, g: number, al: number, rim: boolean): void => { v(a, f, al, rim); v(a, g, al, rim); v(b, g, al, rim); v(a, f, al, rim); v(b, g, al, rim); v(b, f, al, rim); };
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; v(0, 0, 0.12); v(a, in_, 0.3); v(b, in_, 0.3); ring(a, b, in_, 0.89, 0.9, false); ring(a, b, 0.89, 1, 0.95, true); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4));
  return g;
}
export function glintGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, r = i % 2 ? 0.16 : 1; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(r, 0); }
  return new THREE.ShapeGeometry(s);
}
/** Duck outline, facing +x, feet at y = 0. The same points draw the duck and decide hits. */
export const DUCK_POLY: [number, number][] = [
  [-0.4, 0.44], [-0.54, 0.58], [-0.5, 0.34], [-0.42, 0.16], [-0.26, 0.05], [0.0, 0.0], [0.2, 0.04], [0.34, 0.16], [0.39, 0.32], [0.35, 0.46],
  [0.4, 0.53], [0.62, 0.55], [0.6, 0.63], [0.42, 0.68], [0.36, 0.78], [0.24, 0.84], [0.1, 0.8], [0.03, 0.69], [0.05, 0.55], [0.08, 0.47], [-0.08, 0.41], [-0.24, 0.4]];
export function duckGeometry(body: number): THREE.BufferGeometry {
  const sh = (p: [number, number][]): THREE.Shape => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)));
  const ext = (p: [number, number][], d: number): THREE.BufferGeometry => new THREE.ExtrudeGeometry(sh(p), { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
  return new Builder()
    .add(ext(DUCK_POLY, 0.07), body)
    .add(ext([[0.38, 0.53], [0.62, 0.55], [0.6, 0.63], [0.4, 0.68]], 0.085), PAL.tomato)
    .add(ext([[-0.36, 0.33], [-0.2, 0.15], [0.05, 0.12], [0.16, 0.22], [0.12, 0.33], [-0.1, 0.35]], 0.11), PAL.white)
    .cyl(0.035, 0.035, 0.1, 8, PAL.rubber, 0.26, 0.71, 0, { rx: Math.PI / 2 })
    .box(0.05, 0.4, 0.04, PAL.woodDark, 0, -0.18, 0)
    .build();
}
