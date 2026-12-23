import { createBand, type MakeScore } from './band';

/** The score for a NEW ENEMY entrance: brass, choir, drums, cymbals and one very old car horn. Cued by range/show.ts, so it stays with the picture. */
export const createBoss: MakeScore = (ctx, out, noise) => {
  const { bus, shape, osc, hiss, brass, choir, drum, crash, sub, st, chord, now, level } = createBand(ctx, out, noise);

  // ---------- The score ----------
  // Everything hangs off C, moved by `pitch`: a dark C minor for the threat, then A flat, B flat (bossStab twice), C MAJOR for the name.
  return {
    /** The banner flies in: a cymbal played backwards, 0.14 s long. */
    bossIn: (o) => { const [t, , v] = now(o); level(0.5, 0.001); hiss(t, 0.15, 'bandpass', 700, 7000, 0.8, shape(t, 0.5 * v, 0.13, 0, 0.03, -0.4)); },
    /** ...and hits. */
    bossHit: (o) => {
      const [t, p, v] = now(o); brass(t, chord(p, -12, -5, 0, 3, 7, 12, 15), 0.1, 0.22, 0.62 * v, 5200);
      drum(t, 58, 0.8 * v, 0.5); sub(t, 105, 0.5 * v, 0.55); crash(t, 0.2 * v, 1.1);
    },
    /** One long a-ROOOO-gah from two horns that have never agreed on a note, straight through a blown speaker. Drums underneath. */
    bossHorn: (o) => {
      const [t, , v] = now(o), end = t + 0.8, cone = ctx.createBiquadFilter(), edge = ctx.createBiquadFilter(), blown = ctx.createWaveShaper();
      const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) c[i] = Math.tanh(((i - 512) / 512) * 5); blown.curve = c;
      cone.type = 'peaking'; cone.frequency.value = 1150; cone.Q.value = 1.2; cone.gain.value = 13; edge.type = 'lowpass'; edge.frequency.value = 5200;
      blown.connect(cone).connect(edge).connect(shape(t, 0.29 * v, 0.018, 0.56, 0.11));
      for (const [tune, pan] of [[1, -0.5], [1.035, 0.5]] as const) {
        const rasp = ctx.createGain(), wob = ctx.createGain(), side = ctx.createStereoPanner(); rasp.gain.value = 0.3; wob.gain.value = 0.2; side.pan.value = pan; osc('square', 44 * tune, t, end, wob); wob.connect(rasp.gain); rasp.connect(side).connect(blown);
        for (const [k, type] of [[1, 'sawtooth'], [1.414, 'sawtooth'], [0.5, 'square']] as const) {
          const f = osc(type, 170 * k * tune, t, end, rasp).frequency; f.exponentialRampToValueAtTime(455 * k * tune, t + 0.13); f.linearRampToValueAtTime(485 * k * tune, t + 0.44); f.exponentialRampToValueAtTime(190 * k * tune, t + 0.64);
        }
      }
      [0, 0.16, 0.32, 0.4, 0.48, 0.56, 0.6].forEach((s, i) => drum(t + s, i % 2 ? 88 : 66, (0.32 + i * 0.06) * v, 0.22));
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
    /** Something is coming down. The choir holds its breath for 0.4 s: end it with bossSmash. */
    bossFall: (o) => {
      const [t, p, v] = now(o); hiss(t, 0.4, 'bandpass', 500, 5200, 1, shape(t, 0.34 * v, 0.385, 0, 0.02)); choir(t, chord(p, 0, 1, 7, 8), 0.37, 0.01, 0.05, 0.42 * v);
      osc('sine', 1900, t, t + 0.42, shape(t, 0.13 * v, 0.05, 0.33, 0.03)).frequency.exponentialRampToValueAtTime(430, t + 0.4);
    },
    /** It lands: the ground, the tin, every cymbal in the building, and then the dirt comes back down. No note in it anywhere. */
    bossSmash: (o) => {
      const [t, , v] = now(o); drum(t, 46, 1 * v, 0.7); sub(t, 135, 0.6 * v, 0.7); crash(t, 0.4 * v, 1);
      hiss(t, 0.42, 'lowpass', 3800, 160, 0.8, shape(t, 1.1 * v, 0.001, 0.05, 0.3)); hiss(t, 0.12, 'bandpass', 2400, 900, 0.8, shape(t, 0.7 * v, 0.0008, 0.012, 0.09));
      for (const [f, k] of [[287, 0.3], [611, 0.24], [977, 0.18], [1543, 0.12]] as const) osc('triangle', f, t, t + 0.45, shape(t, k * v, 0.001, 0.02, 0.28)).frequency.exponentialRampToValueAtTime(f * 0.9, t + 0.3);
      for (let i = 0; i < 13; i++) { const s = t + 0.13 + i * 0.033 + Math.random() * 0.02, f = 320 + Math.random() * 700; hiss(s, 0.05, 'bandpass', f * 1.5, f, 1.6, shape(s, (0.5 - i * 0.03) * v, 0.001, 0.005, 0.035, Math.random() * 1.6 - 0.8)); }
    },
    /** 0.8 s of drum roll and rising wind. */
    bossRise: (o) => {
      const [t, , v] = now(o), n = 20;
      for (let i = 0; i < n; i++) { const k = i / n, s = t + 0.8 * k; drum(s, 98, (0.08 + 0.26 * k * k) * v, 0.1); hiss(s, 0.05, 'bandpass', 2300, 1700, 0.6, shape(s, (0.06 + 0.3 * k * k) * v, 0.001, 0.004, 0.05, i % 2 ? 0.25 : -0.25)); }
      hiss(t, 0.8, 'bandpass', 400, 6500, 1.2, shape(t, 0.24 * v, 0.76, 0, 0.03));
    },
    /** A chord of fanfare on the way up. Two of these, the second a tone higher, lead into the name. */
    bossStab: (o) => { const [t, p, v] = now(o); brass(t, chord(p, -16, -4, 3, 8, 12), 0.12, 0.09, 0.54 * v, 4500); drum(t, 58, 0.7 * v, 0.25); },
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
