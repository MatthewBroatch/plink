import { describe, expect, it } from 'vitest';
import { outBack } from '../src/quests/lib/util';
import { rr } from '../src/quests/lib/draw';

describe('quest drawing', () => {
  // A sign growing from nothing once crashed every side quest as it ended.
  it('growing signs start at exactly nothing and finish full size', () => {
    expect(outBack(0)).toBe(0); expect(outBack(-1)).toBe(0); expect(outBack(1)).toBe(1);
    for (let t = 0; t <= 1; t += 0.0001) expect(outBack(t)).toBeGreaterThanOrEqual(0);
  });
  it('rounded boxes never ask for a negative radius', () => {
    const radii: number[] = [], g = { beginPath() {}, roundRect: (...a: number[]) => { radii.push(a[4]!); } } as unknown as CanvasRenderingContext2D;
    for (const w of [-5e-14, -3, 0, 4, 200]) rr(g, 0, 0, w, 90, 18);
    expect(radii).toEqual([0, 0, 0, 2, 18]);
  });
});
