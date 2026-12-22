import * as THREE from 'three';
import type { DrillId } from '../core/types';
import { Builder, PAL } from './geo';
import { DUCK, type Region } from './scoring';

export const BOOTH_Z = -9.1, WING = 1.25;
export const SHELF_Y = [1.05, 2.0, 2.95] as const;
export function gridX(r: Region): number[] {
  const half = Math.min(r.x, 3.1), n = THREE.MathUtils.clamp(Math.floor((2 * half) / 1.2) + 1, 3, 5);
  return Array.from({ length: n }, (_, i) => -half + (2 * half * i) / (n - 1));
}
/** Fairground shooting gallery that rises for the board drills: a calm backdrop, so targets read at once. */
export function boothGeometry(id: DrillId, r: Region): THREE.BufferGeometry {
  const b = new Builder(), ducks = id === 'ducks', hw = r.x + 0.6, z = BOOTH_Z - 0.42, top = 4.15;
  b.box(hw * 2, top - 0.35, 0.12, 0x23509f, 0, (top + 0.35) / 2, z, { jitter: 0.02 });
  for (let i = 0; i < 6; i++) b.box(hw * 2, 0.02, 0.02, 0x1d4690, 0, 0.75 + i * 0.62, z + 0.065);
  for (const s of [-1, 1]) {
    if (ducks) { for (let i = 0; i < 5; i++) b.box(WING / 5, top + 0.1, 0.14, i % 2 ? PAL.white : PAL.tomato, s * (r.x + WING * (i + 0.5) / 5), (top + 0.1) / 2, BOOTH_Z + 0.3); }
    else b.box(0.22, top + 0.1, 0.4, PAL.white, s * (hw + 0.08), (top + 0.1) / 2, z + 0.12).box(0.24, 0.3, 0.42, PAL.tomato, s * (hw + 0.08), 0.15, z + 0.12);
  }
  const wide = ducks ? r.x + WING : hw + 0.3, n = Math.round((wide * 2) / 0.46), w = (wide * 2) / n;
  for (let i = 0; i < n; i++) {
    const x = -wide + (i + 0.5) * w, c = i % 2 ? PAL.white : PAL.tomato;
    b.box(w, 0.06, 0.95, c, x, top + 0.24, BOOTH_Z - 0.02, { rx: 0.42 }).add(new THREE.CylinderGeometry(w / 2, w / 2, 0.05, 8), c, x, top + 0.0, BOOTH_Z + 0.42, { rx: Math.PI / 2, sz: 0.8 });
  }
  b.box(wide * 2, 0.4, 0.5, PAL.white, 0, 0.2, z + 0.15).box(wide * 2, 0.08, 0.6, PAL.mustard, 0, 0.42, z + 0.17);
  if (id === 'sixpack') for (const y of SHELF_Y) for (const x of gridX(r)) b.box(0.74, 0.06, 0.5, PAL.white, x, y - 0.03, BOOTH_Z - 0.12).box(0.06, 0.16, 0.4, PAL.mustard, x, y - 0.13, BOOTH_Z - 0.17);
  if (ducks) DUCK.rows.forEach((d, k) => {
    const sh = new THREE.Shape(), L = r.x + 0.5, m = Math.round(L * 2 / 0.42);
    sh.moveTo(-L, -0.16);
    for (let i = 0; i <= m * 2; i++) sh.lineTo(-L + (L * i) / m, i % 2 ? 0.1 : -0.04);
    sh.lineTo(L, -0.16);
    b.add(new THREE.ExtrudeGeometry(sh, { depth: 0.06, bevelEnabled: false }), [0x7cc4e8, 0x5fb0dd, 0x9ad5ef][k]!, 0, d.y - 0.02, BOOTH_Z + 0.08);
  });
  return b.build();
}
