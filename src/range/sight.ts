import * as THREE from 'three';

/** Answers "can the player see this disc?" against still scenery. Every triangle is kept with its bounds as seen from the eye,
 *  so a question is a quick scan and a few exact tests, not a full raycast (which cost a dropped frame per coin). */
export class Sight {
  /** How many triangles can stop a shot. The `soft` ones after them only matter to coins. */
  private hard = 0; private n = 0; private t = new Float32Array(0); private b = new Float32Array(0);
  constructor(private eye: THREE.Vector3, solid: readonly THREE.Object3D[], soft: readonly THREE.Object3D[] = []) {
    const parts: { g: THREE.BufferGeometry; m: THREE.Matrix4 }[] = []; let total = 0, first = -1;
    for (const root of [...solid, ...soft]) {
      if (root === soft[0]) first = parts.length;
      root.updateWorldMatrix(true, true);
      root.traverse((o) => {
        const mesh = o as THREE.InstancedMesh; if (!mesh.isMesh) return;
        const g = mesh.geometry, size = Math.floor((g.index?.count ?? g.getAttribute('position').count) / 3);
        if (!mesh.isInstancedMesh) { parts.push({ g, m: mesh.matrixWorld }); total += size; return; }
        for (let i = 0; i < mesh.count; i++) { const m = new THREE.Matrix4(); mesh.getMatrixAt(i, m); parts.push({ g, m: m.premultiply(mesh.matrixWorld) }); total += size; }
      });
    }
    this.t = new Float32Array(total * 9); this.b = new Float32Array(total * 5);
    const v = new THREE.Vector3();
    for (const [index, { g, m }] of parts.entries()) {
      if (index === first) this.hard = this.n;
      const pos = g.getAttribute('position'), ix = g.index, count = Math.floor((ix?.count ?? pos.count) / 3) * 3;
      for (let i = 0; i < count; i += 3) {
        const o = this.n * 9; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, near = 1e9, far = -1e9;
        for (let k = 0; k < 3; k++) {
          v.fromBufferAttribute(pos, ix ? ix.getX(i + k) : i + k).applyMatrix4(m).sub(eye);
          this.t[o + k * 3] = v.x; this.t[o + k * 3 + 1] = v.y; this.t[o + k * 3 + 2] = v.z;
          const d = Math.max(0.05, -v.z), x = v.x / d, y = v.y / d;
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); near = Math.min(near, -v.z); far = Math.max(far, -v.z);
        }
        if (far < 0.05) continue; // behind the player
        if (near < 0.05) { x0 = y0 = -1e9; x1 = y1 = 1e9; } // reaches past the player: always test it exactly
        this.b.set([x0, x1, y0, y1, near], this.n * 5); this.n++;
      }
    }
    if (first < 0 || first >= parts.length) this.hard = this.n;
  }
  /** First thing seen from the eye along unit `d`: how far, and which way it faces. Allocates nothing. */
  cast(d: THREE.Vector3, out: { t: number; n: THREE.Vector3 }): boolean {
    const { t, b } = this, far = -d.z > 0.05, x = d.x / -d.z, y = d.y / -d.z; let best = Infinity;
    for (let i = 0, k = 0, j = 0; i < this.n; i++, k += 9, j += 5) {
      if (far && (x < b[j]! || x > b[j + 1]! || y < b[j + 2]! || y > b[j + 3]! || b[j + 4]! > best)) continue;
      const ax = t[k]!, ay = t[k + 1]!, az = t[k + 2]!, ex = t[k + 3]! - ax, ey = t[k + 4]! - ay, ez = t[k + 5]! - az, fx = t[k + 6]! - ax, fy = t[k + 7]! - ay, fz = t[k + 8]! - az;
      const hx = d.y * fz - d.z * fy, hy = d.z * fx - d.x * fz, hz = d.x * fy - d.y * fx, det = ex * hx + ey * hy + ez * hz; if (det < 1e-9) continue;
      const u = -(ax * hx + ay * hy + az * hz); if (u < 0 || u > det) continue;
      const qx = -ay * ez + az * ey, qy = -az * ex + ax * ez, qz = -ax * ey + ay * ex, v = d.x * qx + d.y * qy + d.z * qz; if (v < 0 || u + v > det) continue;
      const w = (fx * qx + fy * qy + fz * qz) / det; if (w > 0.01 && w < best) { best = w; out.t = w; out.n.set(ey * fz - ez * fy, ez * fx - ex * fz, ex * fy - ey * fx); }
    }
    if (best === Infinity) return false; out.n.normalize(); return true;
  }
  /** Is there anything in the way of a shot from `o` to `p`? Allocates nothing. */
  blocked(o: THREE.Vector3, p: THREE.Vector3): boolean {
    const t = this.t, ox = o.x - this.eye.x, oy = o.y - this.eye.y, oz = o.z - this.eye.z, dx = p.x - o.x, dy = p.y - o.y, dz = p.z - o.z, end = 1 - 0.12 / Math.hypot(dx, dy, dz);
    for (let i = 0, k = 0; i < this.hard; i++, k += 9) {
      const ax = t[k]!, ay = t[k + 1]!, az = t[k + 2]!, ex = t[k + 3]! - ax, ey = t[k + 4]! - ay, ez = t[k + 5]! - az, fx = t[k + 6]! - ax, fy = t[k + 7]! - ay, fz = t[k + 8]! - az;
      const hx = dy * fz - dz * fy, hy = dz * fx - dx * fz, hz = dx * fy - dy * fx, det = ex * hx + ey * hy + ez * hz;
      if (det < 1e-9) continue; // facing away: not drawn
      const sx = ox - ax, sy = oy - ay, sz = oz - az, u = sx * hx + sy * hy + sz * hz; if (u < 0 || u > det) continue;
      const qx = sy * ez - sz * ey, qy = sz * ex - sx * ez, qz = sx * ey - sy * ex, v = dx * qx + dy * qy + dz * qz; if (v < 0 || u + v > det) continue;
      const w = fx * qx + fy * qy + fz * qz; if (w > 0 && w < det * end) return true;
    }
    return false;
  }
  /** Back faces do not count: they are not drawn. */
  clear(x: number, y: number, z: number, r: number): boolean {
    const { b, t, eye } = this, d = eye.z - z, cx = (x - eye.x) / d, cy = (y - eye.y) / d, s = r / d, ray = new THREE.Ray(), hit = new THREE.Vector3(), a = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0, k = 0; i < this.n; i++, k += 5) {
      if (b[k]! > cx + s || b[k + 1]! < cx - s || b[k + 2]! > cy + s || b[k + 3]! < cy - s || b[k + 4]! > d) continue;
      a.fromArray(t, i * 9); p.fromArray(t, i * 9 + 3); q.fromArray(t, i * 9 + 6);
      for (const [dx, dy] of [[0, 0], [0.92, 0], [-0.92, 0], [0, 0.92], [0, -0.85]] as const) {
        ray.direction.set(x + dx * r - eye.x, y + dy * r - eye.y, -d); const len = ray.direction.length(); ray.direction.divideScalar(len);
        if (ray.intersectTriangle(a, p, q, true, hit) && hit.length() < len - 0.05) return false;
      }
    }
    return true;
  }
}
