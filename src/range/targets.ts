import * as THREE from 'three';
import type { Skill } from '../core/types';
import { CAN_H, CAN_R, CAP_R, DUCK_POLY, PAL, COIN_R, PLATE_R, balloonGeometry, barrelGeometry, canGeometry, capGeometry, coinGeometry, coinHalo, duckGeometry, glintGeometry, plateGeometry } from './geo';
import { weakGeometry } from './bossart';
import { LOCAL_SHAPES, localGeometries } from './local';
import { rayShape, type Ray, type Shape } from './hit';

export type Kind = 'can' | 'plate' | 'balloon' | 'cap' | 'duck' | 'golden' | 'coin' | 'local' | 'foe' | 'core';
/** Taken by holding fire on it. */
export const soaks = (t: { kind: Kind }): boolean => t.kind === 'balloon' || t.kind === 'core';
export const BALLOON_RX = 0.5, BALLOON_RY = 0.6;
export interface Target {
  kind: Kind; skill: Skill; mesh: THREE.Mesh; shape: Shape;
  /** performance.now() of the first frame it was drawn. 0 = not seen yet, so it cannot be hit. */
  born: number;
  age: number; scale: number; pop: number;
  label: number; vx: number; vy: number; held: number; slot: number; phase: number; y0: number; /** Bullseyes: where on the line it hangs, however far it has swung. */ hang: number; down: number;
  /** Falls over and comes round again instead of leaving. */
  flips: boolean;
  /** Balloon jelly: how hard it is wobbling now, and how full it is, 0..1. */
  wob: number; fill: number;
  /** Coins: tier, the spinning part and its glint. */
  tier: 1 | 2 | 3; /** Hits so far on this coin. */ chain: number; spin: THREE.Mesh | null; glint: THREE.Mesh | null;
  /** Called every frame before drawing. */
  move: ((t: Target, dt: number) => void) | null;
}
export interface Hit { target: Target; point: THREE.Vector3; dist: number; /** Offset from the centre, -1..1 of the size. */ ox: number; oy: number }

const SHAPES: Record<Kind, Shape> = {
  can: { type: 'cylinder', r: CAN_R, h: CAN_H }, plate: { type: 'disc', r: PLATE_R }, cap: { type: 'disc', r: CAP_R }, duck: { type: 'poly', pts: DUCK_POLY },
  balloon: { type: 'ellipsoid', rx: BALLOON_RX, ry: BALLOON_RY }, golden: { type: 'ellipsoid', rx: 0.46, ry: 0.46 }, coin: { type: 'disc', r: COIN_R[1] }, local: LOCAL_SHAPES[0]!,
  // A boss brings its own.
  foe: { type: 'ellipsoid', rx: 0.36, ry: 0.36 }, core: { type: 'ellipsoid', rx: 0.47, ry: 0.47 },
};
const SKILL: Record<Kind, Skill> = { can: 'speed', plate: 'precision', cap: 'precision', balloon: 'tracking', duck: 'tracking', golden: 'speed', coin: 'precision', local: 'speed', foe: 'speed', core: 'tracking' };
const BALLOON_COLS = [PAL.tomato, PAL.mustard, PAL.lift, PAL.pink, PAL.mint];
const DUCK_COLS = [PAL.mustard, 0xff9a3d, PAL.white];

/** Pooled target meshes and the one hit test everything uses. */
export class Targets {
  readonly group = new THREE.Group();
  readonly live: Target[] = [];
  private free: Record<Kind, Target[]> = { can: [], plate: [], balloon: [], cap: [], duck: [], golden: [], coin: [], local: [], foe: [], core: [] };
  private coinShapes: Shape[] = COIN_R.map((r) => ({ type: 'disc', r })); private coinGeos = ([1, 2, 3] as const).map(coinGeometry); private glintGeo = glintGeometry(); private glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }); private lensMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false });
  private coinMat: THREE.MeshLambertMaterial;
  calm = false;
  private geos: Record<Kind, THREE.BufferGeometry[]>;
  private balloonMats: THREE.MeshLambertMaterial[];
  private halo: THREE.Mesh; private haloMat: THREE.MeshBasicMaterial;
  private inv = new THREE.Matrix4(); private o = new THREE.Vector3(); private d = new THREE.Vector3(); private ray: Ray = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 };

  constructor(private labels: THREE.Material[], private gold: THREE.Material, private toy: THREE.Material) {
    this.geos = { can: [canGeometry()], plate: [plateGeometry(true), plateGeometry(false)], balloon: [balloonGeometry(BALLOON_RX, BALLOON_RY)], cap: [capGeometry()], duck: DUCK_COLS.map(duckGeometry), golden: [barrelGeometry()], coin: ([1, 2, 3] as const).map(coinHalo), local: localGeometries(), foe: [weakGeometry()], core: [new THREE.BufferGeometry()] };
    this.coinMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x4a4030 });
    this.balloonMats = BALLOON_COLS.map((c) => new THREE.MeshLambertMaterial({ vertexColors: true, color: c, emissive: c, emissiveIntensity: 0.16 }));
    this.haloMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8, transparent: true, opacity: 0.5, depthWrite: false, fog: false });
    this.halo = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), this.haloMat);
  }

  spawn(kind: Kind, x: number, y: number, z: number, o: { scale?: number; pop?: number; variant?: number; faceCam?: THREE.Vector3; yaw?: number; move?: Target['move']; /** Bosses: what it looks like and what counts as a hit. */ geo?: THREE.BufferGeometry; shape?: Shape } = {}): Target {
    let t = this.free[kind].pop();
    if (!t) {
      const mesh = new THREE.Mesh(this.geos[kind][0]!, this.toy);
      mesh.castShadow = kind !== 'golden' && kind !== 'coin'; mesh.receiveShadow = kind === 'plate';
      if (kind === 'golden') { mesh.material = this.gold; mesh.rotation.order = 'YXZ'; mesh.add(this.halo); }
      let spin: THREE.Mesh | null = null, glint: THREE.Mesh | null = null;
      if (kind === 'coin') { mesh.material = this.lensMat; mesh.renderOrder = 2; spin = new THREE.Mesh(this.coinGeos[0]!, this.coinMat); spin.castShadow = true; glint = new THREE.Mesh(this.glintGeo, this.glintMat); mesh.add(spin, glint); }
      this.group.add(mesh);
      t = { kind, skill: SKILL[kind], mesh, shape: SHAPES[kind], born: 0, age: 0, scale: 1, pop: 0, label: 0, vx: 0, vy: 0, held: 0, slot: -1, phase: 0, y0: 0, hang: 0, down: 0, flips: false, wob: 0, fill: 0, tier: 1, chain: 0, spin, glint, move: null };
    }
    const v = o.variant ?? Math.floor(Math.random() * 60);
    t.born = 0; t.age = 0; t.scale = o.scale ?? 1; t.pop = o.pop ?? 0.08; t.vx = t.vy = t.held = t.down = 0; t.flips = false; t.wob = t.fill = t.chain = 0; t.slot = -1; t.phase = Math.random() * 6; t.y0 = y; t.move = o.move ?? null;
    const m = t.mesh;
    m.visible = true; m.position.set(x, y, z); m.rotation.set(0, o.yaw ?? 0, 0);
    if (kind === 'can') { t.label = v % this.labels.length; m.material = this.labels[t.label]!; m.rotation.y = 0.35 * (Math.random() - 0.5) - Math.PI / 2; }
    else if (kind === 'balloon') { t.label = v % BALLOON_COLS.length; m.material = this.balloonMats[t.label]!; this.balloonMats[t.label]!.emissiveIntensity = 0.16; }
    else if (kind === 'coin') { t.tier = Math.max(1, Math.min(3, v)) as 1 | 2 | 3; t.shape = this.coinShapes[t.tier]!; m.geometry = this.geos.coin[t.tier - 1]!; t.spin!.geometry = this.coinGeos[t.tier - 1]!; t.spin!.visible = true; }
    else if (kind === 'duck') { t.label = v % DUCK_COLS.length; m.geometry = this.geos.duck[t.label]!; }
    else if (kind === 'plate') m.geometry = this.geos.plate[o.variant ?? 0]!;
    else if (kind === 'golden') t.label = -1;
    else if (kind === 'local') { t.label = v; m.geometry = this.geos.local[v]!; t.shape = LOCAL_SHAPES[v]!; }
    else if (kind === 'foe' || kind === 'core') { m.geometry = o.geo ?? this.geos.foe[0]!; t.shape = o.shape ?? SHAPES[kind]; }
    if (o.faceCam) m.lookAt(o.faceCam);
    m.scale.setScalar(t.pop > 0 ? t.scale * 0.55 : t.scale);
    this.live.push(t);
    return t;
  }
  /** One of the shapes in localGeometries, for the ones that flap. */
  form(i: number): THREE.BufferGeometry { return this.geos.local[i]!; }
  color(t: Target): number { return t.kind === 'balloon' ? BALLOON_COLS[t.label]! : t.kind === 'duck' ? DUCK_COLS[t.label]! : PAL.mustard; }

  release(t: Target): void {
    const i = this.live.indexOf(t);
    if (i < 0) return;
    this.live.splice(i, 1); t.mesh.visible = false; t.born = 0; this.free[t.kind].push(t);
  }
  clear(keep?: (t: Target) => boolean): void { for (const t of [...this.live]) if (!keep?.(t)) this.release(t); }

  update(dt: number, cam: THREE.Vector3): void {
    for (const t of [...this.live]) {
      t.age += dt;
      const k = t.pop > 0 && t.age < t.pop ? 0.55 + 0.45 * (t.age / t.pop) : 1;
      t.mesh.scale.setScalar(t.scale * k);
      if (t.kind === 'balloon') this.jelly(t, dt); else if (t.kind === 'coin') this.coin(t);
      t.move?.(t, dt);
      if (t.kind === 'golden') { this.halo.lookAt(cam); this.haloMat.opacity = 0.42 + 0.2 * Math.sin(t.age * 9); }
    }
    this.group.updateMatrixWorld(true);
  }
  /** Wobble, stretch and tremble. It all goes into the mesh matrix, so the hit area follows what you see. */
  private jelly(t: Target, dt: number): void {
    t.wob *= Math.exp(-dt * 4.5);
    const calm = this.calm ? 0.3 : 1, f = t.fill, w = (t.wob * Math.sin(t.age * 24) + f * f * 0.035 * Math.sin(t.age * 47)) * calm, s = t.mesh.scale;
    s.x *= 1 + w + f * 0.05; s.z *= 1 + w + f * 0.05; s.y *= 1 - w - f * 0.02;
    this.balloonMats[t.label]!.emissiveIntensity = 0.16 + f * 0.3 + Math.min(0.25, t.wob);
  }
  private coin(t: Target): void {
    const a = t.age * 3.6 + t.phase, r = COIN_R[t.tier], g = (t.age * 0.8 + t.phase) % 1;
    // Lingers face-on and whips through the thin part.
    t.spin!.rotation.y = this.calm ? 0.35 : a - 0.36 * Math.sin(a * 2);
    const k = this.calm ? 0 : Math.max(0, 1 - Math.abs(g - 0.5) * 6);
    t.glint!.position.set(-r * 0.45, r * 0.5, r * 1.15); t.glint!.scale.setScalar(Math.max(0.0001, k * r * 1.1)); t.glint!.rotation.z = g * 1.5;
  }
  /** Everything just drawn becomes fair game, timed from now. */
  seen(now: number): void { for (const t of this.live) if (!t.born) t.born = now; }

  private local(t: Target, o: THREE.Vector3, d: THREE.Vector3): Ray {
    this.inv.copy(t.mesh.matrixWorld).invert();
    const a = this.o.copy(o).applyMatrix4(this.inv), b = this.d.copy(d).add(o).applyMatrix4(this.inv).sub(a), r = this.ray;
    r.ox = a.x; r.oy = a.y; r.oz = a.z; r.dx = b.x; r.dy = b.y; r.dz = b.z;
    return r;
  }
  /** `padAngle` in radians: how far outside the drawn edge still counts. */
  test(t: Target, o: THREE.Vector3, d: THREE.Vector3, padAngle: number, dist: number): number {
    return rayShape(t.shape, this.local(t, o, d), (padAngle * dist) / t.mesh.scale.x);
  }
  /**
   * Nearest target under the ray. A finger is wide, so touch pads generously; an exact hit always beats a padded one.
   */
  pick(o: THREE.Vector3, d: THREE.Vector3, padAngle: number, only?: (t: Target) => boolean): Hit | null {
    let best: Target | null = null, bt = Infinity;
    for (const pad of padAngle > 0.002 ? [0, padAngle] : [padAngle]) {
      for (const t of this.live) {
        if (!t.born || t.down > 0 || (only && !only(t))) continue;
        const h = this.test(t, o, d, pad, t.mesh.position.distanceTo(o));
        if (h > 0 && h < bt) { bt = h; best = t; }
      }
      if (best) break;
    }
    if (!best) return null;
    const r = this.local(best, o, d), s = best.shape;
    let ox = 0, oy = 0;
    const x = r.ox + r.dx * bt, y = r.oy + r.dy * bt;
    if (s.type === 'disc') { ox = x / s.r; oy = y / s.r; } else if (s.type === 'ellipsoid') { ox = x / s.rx; oy = y / s.ry; } else if (s.type === 'poly') { ox = x / 0.5; oy = (y - 0.4) / 0.42; } else { ox = 0; oy = (y - s.h / 2) / (s.h / 2); }
    const point = new THREE.Vector3().copy(d).multiplyScalar(bt).add(o);
    if (s.type === 'cylinder') ox = (point.x - best.mesh.position.x) / (s.r * best.mesh.scale.x);
    return { target: best, point, dist: bt, ox, oy };
  }
  dispose(): void {
    this.group.removeFromParent();
    for (const k of Object.values(this.geos)) for (const g of k) g.dispose();
    for (const m of this.balloonMats) m.dispose();
    for (const g of this.coinGeos) g.dispose(); this.glintGeo.dispose(); this.glintMat.dispose(); this.lensMat.dispose(); this.coinMat.dispose();
    this.halo.geometry.dispose(); this.haloMat.dispose();
  }
}
