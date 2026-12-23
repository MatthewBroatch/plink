import { createBand, type MakeScore } from '../band';

/** The village band has been waiting all year for this: kazoos, tuba, accordion, a frying pan, a slide whistle and two bicycle horns. */
export const village: MakeScore = (ctx, out, noise) => {
  const { shape, osc, hiss, drum, crash, sub, st, chord, now, level } = createBand(ctx, out, noise);
  let bar = 0;

  // ---------- The band ----------
  function through(to: AudioNode, ...f: [BiquadFilterType, number, number, number][]): AudioNode { let n = to; for (const [type, hz, q, db] of f.reverse()) { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = hz; b.Q.value = q; b.gain.value = db; b.connect(n); n = b; } return n; }
  /** Humming through wax paper. Always arrives at the note a little late. */
  function kazoo(t: number, f: number, hold: number, vol: number, pan = 0, shake = 14): void {
    const end = t + hold + 0.1, m = through(shape(t, vol, 0.012, hold, 0.06, pan), ['highpass', 420, 0.7, 0], ['peaking', 1050, 1.6, 11], ['peaking', 3100, 2, 9], ['lowpass', 5600, 0.7, 0]), v = ctx.createGain(), buzz = ctx.createGain(), bz = ctx.createGain();
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(shake, t + 0.25); osc('sine', 6.4, t, end, v); buzz.gain.value = 0.72; bz.gain.value = 0.28; osc('sawtooth', f, t, end, bz); bz.connect(buzz.gain); buzz.connect(m);
    for (const [k, a] of [[1, 0], [1, 17]] as const) { const o = osc('sawtooth', f * k * 0.9, t, end, buzz, a); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); v.connect(o.detune); }
  }
  function tuba(t: number, f: number, hold: number, vol: number, sag = 1): void {
    const end = t + hold + 0.2, l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.Q.value = 2; l.frequency.setValueAtTime(180, t); l.frequency.exponentialRampToValueAtTime(900, t + 0.04); l.frequency.exponentialRampToValueAtTime(380, t + 0.18); l.connect(shape(t, vol * 0.55, 0.014, hold, 0.1));
    for (const [type, k] of [['sawtooth', 1], ['square', 1.003]] as const) { const o = osc(type, f * 0.92 * k, t, end, l); o.frequency.exponentialRampToValueAtTime(f * k, t + 0.04); if (sag !== 1) { o.frequency.setValueAtTime(f * k, t + hold * 0.45); o.frequency.exponentialRampToValueAtTime(f * k * sag, t + hold); } }
  }
  const accordion = (t: number, notes: number[], hold: number, vol: number): void => { const m = through(shape(t, vol / Math.sqrt(notes.length), 0.018, hold, 0.05, 0.3), ['lowpass', 3200, 0.7, 0], ['peaking', 1400, 1, 4]); for (const f of notes) for (const [k, c] of [[1, -11], [1, 12], [2, 0]] as const) osc('square', f * k, t, t + hold + 0.1, m, c); };
  /** Parp. */
  function honk(t: number, f: number, dur: number, vol: number, pan = 0): void {
    const m = through(shape(t, vol, 0.006, dur, 0.035, pan), ['peaking', 850, 3, 12], ['peaking', 1900, 3, 9], ['lowpass', 4200, 0.7, 0], ['highpass', 260, 0.7, 0]);
    for (const [type, k] of [['square', 1], ['sawtooth', 1.012]] as const) { const o = osc(type, f * 0.8 * k, t, t + dur + 0.1, m).frequency; o.exponentialRampToValueAtTime(f * k, t + 0.025); o.setValueAtTime(f * k, t + dur * 0.75); o.exponentialRampToValueAtTime(f * 0.86 * k, t + dur + 0.03); }
  }
  /** A slide whistle through these [seconds, hertz]. */
  function slide(t: number, path: [number, number][], vol: number, pan = 0): void {
    const dur = path.at(-1)![0], g = shape(t, vol, 0.012, dur - 0.012, 0.05, pan), v = ctx.createGain(); v.gain.value = 22; osc('sine', 9, t, t + dur + 0.1, v);
    for (const [k, a] of [[1, 1], [3, 0.1]] as const) { const m = ctx.createGain(); m.gain.value = a; m.connect(g); const o = osc('sine', path[0]![1] * k, t, t + dur + 0.1, m); v.connect(o.detune); for (const [at, f] of path.slice(1)) o.frequency.exponentialRampToValueAtTime(f * k, t + at); }
    hiss(t, dur, 'bandpass', path[0]![1] * 2, path.at(-1)![1] * 2, 2, shape(t, vol * 0.14, 0.01, dur - 0.01, 0.04, pan));
  }
  const pan_ = (t: number, vol: number): void => { for (const [f, a, d] of [[415, 1, 0.5], [1090, 0.9, 0.45], [1730, 0.6, 0.3], [2570, 0.5, 0.22], [4110, 0.3, 0.1]] as const) osc('sine', f, t, t + d * 1.4, shape(t, vol * a * 0.4, 0.001, 0.006, d, -0.25)); hiss(t, 0.02, 'highpass', 2500, 3000, 0.7, shape(t, vol * 0.7, 0.0005, 0.003, 0.012)); };
  const glock = (t: number, f: number, vol: number, pan = 0): void => { osc('sine', f, t, t + 0.6, shape(t, vol, 0.001, 0.01, 0.4, pan)); osc('sine', f * 2.76, t, t + 0.3, shape(t, vol * 0.35, 0.001, 0.005, 0.16, pan)); };
  const side = (t: number, vol: number): void => { osc('triangle', 215, t, t + 0.12, shape(t, vol * 0.5, 0.001, 0.004, 0.06)); hiss(t, 0.1, 'highpass', 2100, 1800, 0.7, shape(t, vol * 0.6, 0.0008, 0.008, 0.075)); };
  const cork = (t: number, vol: number): void => { osc('sine', 380, t, t + 0.12, shape(t, vol, 0.001, 0.012, 0.05)).frequency.exponentialRampToValueAtTime(1300, t + 0.045); hiss(t, 0.03, 'bandpass', 1800, 900, 1, shape(t, vol * 0.5, 0.0006, 0.004, 0.02)); };

  // ---------- The score ----------
  return {
    bossIn: (o) => { const [t, , v] = now(o); bar = 0; level(0.3, 0.001); slide(t, [[0, 420], [0.13, 2300]], 0.42 * v, -0.4); },
    /** Everybody comes in at once, roughly together, on the wrong chord. */
    bossHit: (o) => { const [t, p, v] = now(o); pan_(t, 0.85 * v); tuba(t, st(-12, p), 0.12, 0.75 * v); accordion(t + 0.008, chord(p, 0, 3, 6, 9, 12), 0.13, 0.5 * v); [12, 15, 18].forEach((n, i) => kazoo(t + i * 0.007, st(n, p), 0.13, 0.24 * v, i * 0.6 - 0.6)); drum(t, 66, 0.95 * v, 0.35); sub(t, 100, 0.4 * v, 0.35); crash(t, 0.22 * v, 0.7); },
    /** Oom-pah, with the kazoos creeping up on tiptoe. Second time round the goose joins in. */
    bossHorn: (o) => {
      const [t, p, v] = now(o), first = bar++ === 0, q = 0.08;
      tuba(t, st(first ? -12 : -17, p), 0.1, 0.75 * v); accordion(t + 2 * q, chord(p, ...(first ? [3, 7, 12] : [2, 5, 11])), 0.06, 0.42 * v); drum(t, 72, 0.6 * v, 0.2); side(t + 2 * q, 0.5 * v); side(t + 3 * q, 0.25 * v);
      (first ? [12, 13, 14, 15] : [16, 17, 18, 19]).forEach((n, i) => { kazoo(t + i * q, st(n, p), 0.045, 0.3 * v, -0.3, 0); glock(t + i * q, st(n + 12, p), 0.1 * v, 0.4); });
      if (!first) { honk(t + 2 * q, 330 * p, 0.05, 0.3 * v, 0.6); honk(t + 3 * q, 330 * p, 0.05, 0.34 * v, 0.6); }
    },
    /** Wheee-pop. */
    bossWhip: (o) => { const [t, , v] = now(o); slide(t, [[0, 480], [0.25, 2900]], 0.5 * v); cork(t + 0.262, 0.8 * v); for (let i = 0; i < 6; i++) hiss(t + i * 0.042, 0.03, 'bandpass', 2600 + i * 350, 3000 + i * 350, 2.5, shape(t + i * 0.042, 0.3 * v, 0.004, 0.012, 0.012, -0.6 + i * 0.2)); },
    /** The biggest thing the tuba can do. Even the tuba is not sure about it. */
    bossReveal: (o) => { const [t, p, v] = now(o); tuba(t, st(-24, p), 0.42, 1.15 * v, 0.8); tuba(t, st(-12, p), 0.42, 0.55 * v, 0.8); drum(t, 54, 0.8 * v, 0.5); sub(t, 80, 0.35 * v, 0.5); pan_(t, 0.45 * v); crash(t, 0.16 * v, 0.6); [6, 9, 12, 15].forEach((n, i) => kazoo(t + 0.06 + i * 0.03, st(n, p), 0.34 - i * 0.03, 0.17 * v, i * 0.4 - 0.6, 45)); },
    /** A circus drum roll. The slide whistle goes all the way up, and the glockenspiel takes the stairs. */
    bossRise: (o) => {
      const [t, p, v] = now(o), n = 26, b = 0.343, on = t + 0.114;
      for (let i = 0; i < n; i++) side(t + (0.8 * i) / n, (0.14 + 0.5 * (i / n) ** 2) * v);
      slide(t + 0.05, [[0, 330], [0.72, 2500]], 0.3 * v, 0.4); for (let i = 0; i < 14; i++) glock(on + i * 0.049, st(17 + i, p), 0.13 * v, i % 2 ? 0.5 : -0.5);
      for (let i = 0; i < 2; i++) { const c = i ? [-13, 5, 7, 11] : [-7, 5, 9, 12]; tuba(on + i * b, st(c[0]!, p), 0.12, 0.8 * v); accordion(on + (i + 0.5) * b, chord(p, ...c.slice(1)), 0.09, (0.46 + i * 0.1) * v); drum(on + i * b, 68, (0.6 + i * 0.15) * v, 0.2); }
    },
    /** Shave and a haircut. The bicycle horns have the last word. */
    bossTitle: (o) => {
      const [t, p, v] = now(o), e = 0.2;
      // [beat, tune, the kazoo below, how long, the accordion's chord]
      const tune: [number, number, number, number, number[]][] = [[0, 24, 19, 0.17, [0, 4, 7, 12]], [1, 19, 14, 0.07, [2, 7, 11]], [1.5, 19, 14, 0.07, [2, 7, 11]], [2, 21, 17, 0.16, [0, 5, 9]], [3, 19, 16, 0.17, [0, 4, 7]]];
      for (const [s, n, low, h, c] of tune) { const at = t + s * e; [n, low, n - 12].forEach((k, i) => kazoo(at + i * 0.006, st(k, p), h, (i ? 0.3 : 0.5) * v, i * 0.6 - 0.5)); accordion(at, chord(p, ...c), h, 0.62 * v); glock(at, st(n + 12, p), 0.2 * v, 0.4); side(at, 0.55 * v); }
      for (const [s, n] of [[0, -12], [1, -5], [2, -7], [3, -12]] as const) { tuba(t + s * e, st(n, p), 0.14, 0.95 * v); drum(t + s * e, 64, (s ? 0.6 : 1.1) * v, s ? 0.22 : 0.5); }
      tuba(t, st(-24, p), 0.15, 0.6 * v); sub(t, 120, 0.6 * v, 0.6); crash(t, 0.34 * v, 1.1); pan_(t, 0.6 * v);
      // ...two bits.
      for (const [s, n, up] of [[5, 11, 14], [6, 12, 16]] as const) { const at = t + s * e, h = s === 6 ? 0.2 : 0.11; honk(at, st(up, p), h, 0.55 * v, -0.4); honk(at + 0.008, st(n, p), h, 0.55 * v, 0.4); tuba(at, st(s === 6 ? -12 : -5, p), h, 0.95 * v); drum(at, 62, 1 * v, 0.3); accordion(at, chord(p, ...(s === 6 ? [0, 4, 7, 12] : [2, 5, 7, 11])), h, 0.6 * v); side(at, 0.7 * v); }
      crash(t + 6 * e, 0.3 * v, 0.7); cork(t + 6 * e + 0.27, 0.45 * v);
    },
    bossOut: () => level(0, 0.045),
  };
};
