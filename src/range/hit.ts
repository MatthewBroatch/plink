/**
 * Ray tests in the target's local space. The caller moves the ray with the inverse of the matrix that was last
 * drawn, so what you see is exactly what you hit, whatever the pose. The direction is not normalised: `t` is the
 * same in world and local space.
 */
export type Shape =
  | { type: 'cylinder'; r: number; h: number }          // base at y = 0, axis +y
  | { type: 'disc'; r: number }                         // in the z = 0 plane
  | { type: 'ellipsoid'; rx: number; ry: number }       // centred, round in xz
  | { type: 'poly'; pts: readonly (readonly [number, number])[] }; // in the z = 0 plane

export interface Ray { ox: number; oy: number; oz: number; dx: number; dy: number; dz: number }

/** Distance along the ray, or -1. `pad` widens the shape (local units): a pixel for a mouse, a fingertip for touch. */
export function rayShape(s: Shape, r: Ray, pad = 0): number {
  switch (s.type) {
    case 'cylinder': return rayCylinder(r, s.r + pad, -pad, s.h + pad);
    case 'ellipsoid': return rayEllipsoid(r, s.rx + pad, s.ry + pad);
    case 'disc': {
      const t = planeT(r);
      if (t < 0) return -1;
      const x = r.ox + r.dx * t, y = r.oy + r.dy * t, R = s.r + pad;
      return x * x + y * y <= R * R ? t : -1;
    }
    case 'poly': {
      const t = planeT(r);
      if (t < 0) return -1;
      const x = r.ox + r.dx * t, y = r.oy + r.dy * t;
      return inPoly(s.pts, x, y) || (pad > 0 && polyDist2(s.pts, x, y) <= pad * pad) ? t : -1;
    }
  }
}

function planeT(r: Ray): number {
  if (Math.abs(r.dz) < 1e-9) return -1;
  const t = -r.oz / r.dz;
  return t > 0 ? t : -1;
}
function rayEllipsoid(r: Ray, rx: number, ry: number): number {
  const ox = r.ox / rx, oy = r.oy / ry, oz = r.oz / rx, dx = r.dx / rx, dy = r.dy / ry, dz = r.dz / rx;
  const a = dx * dx + dy * dy + dz * dz, b = ox * dx + oy * dy + oz * dz, c = ox * ox + oy * oy + oz * oz - 1;
  const d = b * b - a * c;
  if (d < 0) return -1;
  const t = (-b - Math.sqrt(d)) / a;
  return t > 0 ? t : -1;
}
function rayCylinder(r: Ray, R: number, y0: number, y1: number): number {
  let best = -1;
  const a = r.dx * r.dx + r.dz * r.dz, b = r.ox * r.dx + r.oz * r.dz, c = r.ox * r.ox + r.oz * r.oz - R * R;
  const d = b * b - a * c;
  if (d < 0) return -1;
  if (a > 1e-12) {
    const t = (-b - Math.sqrt(d)) / a, y = r.oy + r.dy * t;
    if (t > 0 && y >= y0 && y <= y1) best = t;
  }
  if (Math.abs(r.dy) > 1e-9) for (const yc of [y0, y1]) {
    const t = (yc - r.oy) / r.dy, x = r.ox + r.dx * t, z = r.oz + r.dz * t;
    if (t > 0 && x * x + z * z <= R * R && (best < 0 || t < best)) best = t;
  }
  return best;
}
export function inPoly(p: readonly (readonly [number, number])[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!, b = p[j]!;
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside;
}
function polyDist2(p: readonly (readonly [number, number])[], x: number, y: number): number {
  let best = Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i]!, b = p[j]!, ex = b[0] - a[0], ey = b[1] - a[1];
    const u = Math.max(0, Math.min(1, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1)));
    const qx = a[0] + ex * u - x, qy = a[1] + ey * u - y;
    best = Math.min(best, qx * qx + qy * qy);
  }
  return best;
}
