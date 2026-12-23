import { createBand, type MakeScore } from './band';

/** The score for a NEW ENEMY entrance: brass, choir, drums, cymbals and one very old car horn. Cued by range/show.ts, so it stays with the picture. */
export const createBoss: MakeScore = (ctx, out, noise) => {
  const { bus, shape, osc, hiss, brass, choir, drum, crash, sub, st, chord, now, level } = createBand(ctx, out, noise);

  // ---------- The score ----------
  // Everything hangs off C, moved by `pitch`: a dark C minor for the threat, then A flat, B flat, C MAJOR for the name.
  return {
    /** The banner flies in: a cymbal played backwards, 0.14 s long. */
    bossIn: (o) => { const [t, , v] = now(o); level(0.5, 0.001); hiss(t, 0.15, 'bandpass', 700, 7000, 0.8, shape(t, 0.5 * v, 0.13, 0, 0.03, -0.4)); },
    /** ...and hits. */
    bossHit: (o) => {
      const [t, p, v] = now(o); brass(t, chord(p, -12, -5, 0, 3, 7, 12, 15), 0.1, 0.22, 0.62 * v, 5200);
      drum(t, 58, 0.8 * v, 0.5); sub(t, 105, 0.5 * v, 0.55); crash(t, 0.2 * v, 1.1);
    },
    /** a-ROO-gah, once per throb of the banner's red, with drums underneath. */
    bossHorn: (o) => {
      const [t, , v] = now(o), g = shape(t, 0.21 * v, 0.02, 0.44, 0.12), b = ctx.createBiquadFilter(), rasp = ctx.createGain(), wob = ctx.createGain();
      b.type = 'peaking'; b.frequency.value = 1150; b.Q.value = 1.4; b.gain.value = 12; rasp.gain.value = 0.62; wob.gain.value = 0.38; rasp.connect(b).connect(g);
      osc('square', 47, t, t + 0.7, wob); wob.connect(rasp.gain);
      for (const [k, type] of [[1, 'sawtooth'], [1.414, 'sawtooth'], [0.5, 'square']] as const) {
        const f = osc(type, 190 * k, t, t + 0.7, rasp).frequency; f.exponentialRampToValueAtTime(430 * k, t + 0.13); f.setValueAtTime(430 * k, t + 0.34); f.exponentialRampToValueAtTime(215 * k, t + 0.52);
      }
      [0, 0.16, 0.32, 0.4, 0.48, 0.56].forEach((s, i) => drum(t + s, i % 2 ? 88 : 66, (0.26 + i * 0.05) * v, 0.22));
    },
    /** The view is thrown at the sky, left to right. */
    bossWhip: (o) => {
      const [t, p, v] = now(o), g = ctx.createGain(), pan = ctx.createStereoPanner();
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.75 * v, t + 0.24); g.gain.linearRampToValueAtTime(0, t + 0.3); pan.pan.setValueAtTime(-0.8, t); pan.pan.linearRampToValueAtTime(0.8, t + 0.28); g.connect(pan).connect(bus);
      hiss(t, 0.31, 'bandpass', 380, 5200, 0.9, g);
      osc('sawtooth', st(0, p), t, t + 0.31, shape(t, 0.12 * v, 0.2, 0.05, 0.04)).frequency.exponentialRampToValueAtTime(st(24, p), t + 0.28);
    },
    /** There it is. A horn the size of a barn, and the choir has seen it too. */
    bossReveal: (o) => {
      const [t, p, v] = now(o); brass(t, chord(p, -24, -12, -12.1, -5, 0), 0.3, 0.3, 0.5 * v, 2100); sub(t, 82, 0.5 * v, 0.6); drum(t, 52, 0.7 * v, 0.6); crash(t, 0.1 * v, 0.7);
      choir(t, chord(p, 0, 7, 12, 15), 0.3, 0.2, 0.3, 0.5 * v);
    },
    /** 0.8 s of drum roll and rising wind, with two chords of fanfare on the way up. */
    bossRise: (o) => {
      const [t, p, v] = now(o), n = 20;
      for (let i = 0; i < n; i++) { const k = i / n, s = t + 0.8 * k; drum(s, 98, (0.08 + 0.26 * k * k) * v, 0.1); hiss(s, 0.05, 'bandpass', 2300, 1700, 0.6, shape(s, (0.06 + 0.3 * k * k) * v, 0.001, 0.004, 0.05, i % 2 ? 0.25 : -0.25)); }
      hiss(t, 0.8, 'bandpass', 400, 6500, 1.2, shape(t, 0.24 * v, 0.76, 0, 0.03));
      brass(t + 0.32, chord(p, -16, -4, 3, 8, 12), 0.12, 0.09, 0.42 * v, 4200); drum(t + 0.32, 55, 0.6 * v, 0.25);
      brass(t + 0.56, chord(p, -14, -2, 5, 10, 14), 0.12, 0.09, 0.54 * v, 4800); drum(t + 0.56, 62, 0.7 * v, 0.25);
    },
    /** The name lands. Everybody plays. */
    bossTitle: (o) => {
      const [t, p, v] = now(o); brass(t, chord(p, -24, -12, -5, 0), 0.85, 0.8, 0.66 * v, 2600); brass(t, chord(p, 4, 7, 12, 16, 19), 0.85, 0.8, 0.8 * v, 6200, 26);
      choir(t, chord(p, 12, 16, 19, 24), 0.05, 0.8, 1, 0.5 * v); drum(t, 50, 0.95 * v, 0.8); sub(t, 125, 0.6 * v, 0.8); crash(t, 0.28 * v, 1.9);
      // Bells running up and off the top, side to side.
      [24, 28, 31, 36, 40, 43, 48].forEach((n, i) => { const s = t + 0.1 + i * 0.06, f = st(n, p); osc('sine', f, s, s + 0.9, shape(s, 0.075 * v, 0.002, 0.02, 0.6, i % 2 ? 0.5 : -0.5)); osc('sine', f * 2.76, s, s + 0.4, shape(s, 0.022 * v, 0.002, 0.01, 0.25)); });
    },
    /** Skipped: the band is cut off mid-note. */
    bossOut: () => level(0, 0.045),
  };
};
