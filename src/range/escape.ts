import * as THREE from 'three';
import { balloonGeometry } from './geo';
import type { Bits } from './props';

/** As long as the squeal. */
const TIME = 1.8, LOOPS = 0.74;
/** A full balloon lets go: wild loops, sputtering and shrinking, then off over the roofs. Only a picture: nothing can hit it. */
export class Escape {
  readonly group = new THREE.Group();
  private mat = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false }); private m: THREE.Mesh;
  private t = -1; private size = 1; private calm = false; private puff = 0; private spin = 1; private turn = 0;
  /** All in slopes from the eye (sideways, up), so it stays in view on any screen. */
  private a = new THREE.Vector2(); private mid = new THREE.Vector2(); private end = new THREE.Vector2(); private wide = 0.15; private eye = new THREE.Vector3(); private near = 13;
  private p = new THREE.Vector3(); private last = new THREE.Vector3(); private v = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0); private q = new THREE.Quaternion();
  constructor() { this.m = new THREE.Mesh(balloonGeometry(0.5, 0.6), this.mat); this.m.visible = false; this.m.frustumCulled = false; this.group.add(this.m); }
  get busy(): boolean { return this.t >= 0; }
  /** `half` and `top` are the slopes at the side and top of the view. */
  launch(from: THREE.Vector3, eye: THREE.Vector3, color: number, scale: number, half: number, top: number, calm: boolean): void {
    this.t = 0; this.calm = calm; this.size = scale; this.eye.copy(eye); this.near = eye.z - from.z; this.puff = 0; this.turn = 0;
    this.a.set((from.x - eye.x) / this.near, (from.y - eye.y) / this.near); this.spin = this.a.x > 0 ? -1 : 1;
    this.wide = Math.min(0.17, half * 0.42, top * 0.5); this.mid.set(this.a.x * 0.35, Math.min(top - this.wide * 0.8, Math.max(this.a.y, top * 0.55)));
    this.end.set((this.a.x > 0 ? 1 : -1) * half * (0.35 + Math.random() * 0.3), Math.min(top * 0.8, 0.3));
    this.mat.color.set(color); this.mat.emissive.set(color); this.mat.emissiveIntensity = 0.3; this.last.copy(from); this.m.visible = true; this.place(0); this.last.copy(from); this.last.y -= 0.1;
  }
  private place(u: number): void {
    const { a, mid, end } = this; let x: number, y: number;
    // Straight behind everything that can be shot, then away for good.
    const back = Math.min(1, u / 0.12), dash = Math.max(0, (u - LOOPS) / (1 - LOOPS)), d = this.near + (16.6 - this.near) * back + 7 * Math.min(1, u / LOOPS) + 150 * dash * dash;
    if (this.calm) { const e = u * u * (3 - 2 * u); x = a.x + (end.x - a.x) * e; y = a.y + (end.y - a.y) * e; } else {
      const v = Math.min(1, u / LOOPS), e = v * v * (3 - 2 * v), r = this.wide * Math.sin(v * Math.PI) ** 0.55, f = this.turn;
      x = a.x + (mid.x - a.x) * e + this.spin * r * (Math.sin(f) + 0.38 * Math.sin(f * 2.3 + 1)); y = a.y + (mid.y - a.y) * e + r * 0.75 * (Math.cos(f * 1.13) - 0.4 * Math.cos(f * 2.7));
      const k = dash * dash * (3 - 2 * dash); x += (end.x - x) * k; y += (end.y - y) * k;
    }
    this.p.set(this.eye.x + x * d, Math.max(1.5, this.eye.y + y * d), this.eye.z - d);
  }
  /** true on the frame it is gone. `at` tells where. */
  update(dt: number, bits: Bits): boolean {
    if (this.t < 0) return false;
    this.t += dt; const u = this.t / TIME; if (u >= 1) { this.stop(); return true; }
    // It sputters: every so often the neck sticks and the next gust throws it on.
    this.turn += dt * (13 + 9 * Math.sin(this.t * 21)); this.place(u); this.v.subVectors(this.p, this.last); this.last.copy(this.p);
    const s = this.size * (this.calm ? 1 - 0.75 * u : 1 - 0.55 * Math.min(1, u / LOOPS) ** 1.4), gasp = this.calm ? 0 : 0.17 * Math.sin(this.t * 47);
    if (this.v.lengthSq() > 1e-8) this.m.quaternion.slerp(this.q.setFromUnitVectors(this.up, this.v.normalize()), this.calm ? 0.2 : Math.min(1, dt * 26));
    this.m.position.copy(this.p); this.m.scale.set(s * (1 - gasp * 0.6), s * (1.08 + gasp), s * (1 - gasp * 0.6));
    if ((this.puff -= dt) <= 0) { this.puff = this.calm ? 0.2 : 0.055; const w = s * 0.7; bits.cloud(this.p.x - this.v.x * w, this.p.y - this.v.y * w, this.p.z - this.v.z * w, -this.v.x * 2, -this.v.y * 2, 0xffffff, 0.2 * s + 0.05 + Math.max(0, u - LOOPS) * 1.6, 0.42); }
    return false;
  }
  get at(): THREE.Vector3 { return this.p; }
  stop(): void { this.t = -1; this.m.visible = false; }
  dispose(): void { this.group.removeFromParent(); this.m.geometry.dispose(); this.mat.dispose(); }
}
