import * as THREE from 'three';
import type { Skill } from '../core/types';
import { CAN_H, CAN_R, CAP_R, DUCK_POLY, PAL, PLATE_R, balloonGeometry, canGeometry, capGeometry, duckGeometry, plateGeometry } from './geo';
import { rayShape, type Ray, type Shape } from './hit';

export type Kind = 'can' | 'plate' | 'balloon' | 'cap' | 'duck' | 'golden';
export const BALLOON_RX = 0.5, BALLOON_RY = 0.6;
export interface Target {
  kind: Kind; skill: Skill; mesh: THREE.Mesh; shape: Shape;
  /** performance.now() of the first frame it was drawn. 0 = not seen yet, so it cannot be hit. */
  born: number;
  age: number; scale: number; pop: number;
  label: number; vx: number; vy: number; held: number; slot: number; phase: number; y0: number; down: number;
  /** Falls over and comes round again instead of leaving. */
  flips: boolean;
  /** Called every frame before drawing. */
  move: ((t: Target, dt: number) => void) | null;
}
export interface Hit { target: Target; point: THREE.Vector3; dist: number; /** Offset from the centre, -1..1 of the size. */ ox: number; oy: number }

const SHAPES: Record<Kind, Shape> = {
  can: { type: 'cylinder', r: CAN_R, h: CAN_H }, plate: { type: 'disc', r: PLATE_R }, cap: { type: 'disc', r: CAP_R }, duck: { type: 'poly', pts: DUCK_POLY },
  balloon: { type: 'ellipsoid', rx: BALLOON_RX, ry: BALLOON_RY }, golden: { type: 'ellipsoid', rx: 0.46, ry: 0.46 },
};
const SKILL: Record<Kind, Skill> = { can: 'speed', plate: 'precision', cap: 'precision', balloon: 'tracking', duck: 'tracking', golden: 'speed' };
const BALLOON_COLS = [PAL.tomato, PAL.mustard, PAL.lift, PAL.pink, PAL.mint];
const DUCK_COLS = [PAL.mustard, 0xff9a3d, PAL.white];

/** Pooled target meshes and the one hit test everything uses. */
export class Targets {
  readonly group = new THREE.Group();
  readonly live: Target[] = [];
  private free: Record<Kind, Target[]> = { can: [], plate: [], balloon: [], cap: [], duck: [], golden: [] };
  private geos: Record<Kind, THREE.BufferGeometry[]>;
  private balloonMats: THREE.MeshLambertMaterial[];
  private goldGeo: THREE.BufferGeometry; private halo: THREE.Mesh; private haloMat: THREE.MeshBasicMaterial;
  private inv = new THREE.Matrix4(); private o = new THREE.Vector3(); private d = new THREE.Vector3(); private ray: Ray = { ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0 };

  constructor(private labels: THREE.Material[], private gold: THREE.Material, private toy: THREE.Material) {
    this.goldGeo = canGeometry();
    this.geos = { can: [canGeometry()], plate: [plateGeometry(true), plateGeometry(false)], balloon: [balloonGeometry(BALLOON_RX, BALLOON_RY)], cap: [capGeometry()], duck: DUCK_COLS.map(duckGeometry), golden: [this.goldGeo.translate(0, -CAN_H / 2, 0)] };
    this.balloonMats = BALLOON_COLS.map((c) => new THREE.MeshLambertMaterial({ vertexColors: true, color: c, emissive: c, emissiveIntensity: 0.16 }));
    this.haloMat = new THREE.MeshBasicMaterial({ color: 0xfff0a8, transparent: true, opacity: 0.5, depthWrite: false, fog: false });
    this.halo = new THREE.Mesh(new THREE.CircleGeometry(0.46, 28), this.haloMat);
  }

  spawn(kind: Kind, x: number, y: number, z: number, o: { scale?: number; pop?: number; variant?: number; faceCam?: THREE.Vector3; yaw?: number; move?: Target['move'] } = {}): Target {
    let t = this.free[kind].pop();
    if (!t) {
      const mesh = new THREE.Mesh(this.geos[kind][0]!, this.toy);
      mesh.castShadow = kind !== 'golden'; mesh.receiveShadow = kind === 'plate';
      if (kind === 'golden') { mesh.material = this.gold; mesh.add(this.halo); }
      this.group.add(mesh);
      t = { kind, skill: SKILL[kind], mesh, shape: SHAPES[kind], born: 0, age: 0, scale: 1, pop: 0, label: 0, vx: 0, vy: 0, held: 0, slot: -1, phase: 0, y0: 0, down: 0, flips: false, move: null };
    }
    const v = o.variant ?? Math.floor(Math.random() * 60);
    t.born = 0; t.age = 0; t.scale = o.scale ?? 1; t.pop = o.pop ?? 0.08; t.vx = t.vy = t.held = t.down = 0; t.flips = false; t.slot = -1; t.phase = Math.random() * 6; t.y0 = y; t.move = o.move ?? null;
    const m = t.mesh;
    m.visible = true; m.position.set(x, y, z); m.rotation.set(0, o.yaw ?? 0, 0);
    if (kind === 'can') { t.label = v % this.labels.length; m.material = this.labels[t.label]!; m.rotation.y = 0.35 * (Math.random() - 0.5) - Math.PI / 2; }
    else if (kind === 'balloon') { t.label = v % BALLOON_COLS.length; m.material = this.balloonMats[t.label]!; }
    else if (kind === 'duck') { t.label = v % DUCK_COLS.length; m.geometry = this.geos.duck[t.label]!; }
    else if (kind === 'plate') m.geometry = this.geos.plate[o.variant ?? 0]!;
    else if (kind === 'golden') t.label = -1;
    if (o.faceCam) m.lookAt(o.faceCam);
    m.scale.setScalar(t.pop > 0 ? t.scale * 0.55 : t.scale);
    this.live.push(t);
    return t;
  }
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
      t.move?.(t, dt);
      if (t.kind === 'golden') { this.halo.lookAt(cam); this.haloMat.opacity = 0.42 + 0.2 * Math.sin(t.age * 9); }
    }
    this.group.updateMatrixWorld(true);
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
    this.halo.geometry.dispose(); this.haloMat.dispose();
  }
}
