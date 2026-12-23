import { createBand, type MakeScore } from '../band';

/** High noon in the back garden: whip crack, twangy guitar, a lonely whistle, hooves, a church bell and two trumpets. */
export const western: MakeScore = (ctx, out, noise) => {
  const { shape, osc, hiss, brass, choir, drum, crash, sub, st, chord, now, level } = createBand(ctx, out, noise);
  let bar = 0;

  // ---------- The posse ----------
  const strings = new Map<number, AudioBuffer>();
  /** A plucked steel string: a burst of noise going round a loop that dulls it. */
  function string(n: number): AudioBuffer {
    let b = strings.get(n); if (b) return b;
    b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.6), ctx.sampleRate); const d = b.getChannelData(0); let mean = 0;
    for (let i = 0; i < n; i++) { d[i] = Math.random() * 2 - 1; mean += d[i]! / n; }
    for (let i = 0; i < n; i++) d[i] = (d[i]! - mean) * 0.9;
    for (let i = n; i < d.length; i++) d[i] = 0.997 * (0.62 * d[i - n]! + 0.38 * (d[i - n - 1] ?? 0));
    strings.set(n, b); return b;
  }
  /** Guitar with the tremolo turned right up. */
  function twang(t: number, f: number, vol: number, dur: number, pan = 0, shiver = 0.45): void {
    const n = Math.round(ctx.sampleRate / f), s = ctx.createBufferSource(), g = shape(t, vol, 0.002, dur * 0.4, dur * 0.8, pan), trem = ctx.createGain(), lfo = ctx.createGain(), snap = ctx.createBiquadFilter();
    s.buffer = string(n); s.playbackRate.value = (f * (n + 0.38)) / ctx.sampleRate; snap.type = 'peaking'; snap.frequency.value = 2100; snap.Q.value = 0.8; snap.gain.value = 9;
    trem.gain.value = 1 - shiver / 2; lfo.gain.value = shiver / 2; osc('sine', 7.5, t, t + dur * 1.7, lfo); lfo.connect(trem.gain); s.connect(snap).connect(trem).connect(g); s.start(t); s.stop(t + Math.min(1.55, dur * 1.7));
  }
  const strum = (t: number, notes: number[], vol: number, dur: number): void => notes.forEach((f, i) => twang(t + i * 0.009, f, vol, dur, (i / notes.length - 0.5) * 0.9, 0.2));
  /** Lips and a dry throat. Slides between notes: [seconds, semitones]. */
  function whistle(t: number, p: number, notes: [number, number][], dur: number, vol: number): void {
    const g = shape(t, vol, 0.03, dur - 0.05, 0.12), o = osc('sine', st(notes[0]![1], p) * 0.94, t, t + dur + 0.3, g), v = ctx.createGain(), air = ctx.createBiquadFilter(), s = ctx.createBufferSource(), ag = ctx.createGain();
    v.gain.setValueAtTime(5, t); v.gain.linearRampToValueAtTime(34, t + dur); osc('sine', 6.2, t, t + dur + 0.3, v); v.connect(o.detune);
    air.type = 'bandpass'; air.Q.value = 9; s.buffer = noise; s.loop = true; ag.gain.value = 0.55; s.connect(air).connect(ag).connect(g); s.start(t); s.stop(t + dur + 0.3);
    for (const [at, n] of notes) for (const q of [o.frequency, air.frequency]) q.setTargetAtTime(st(n, p), t + at, 0.014);
  }
  /** The bell of a church with nobody left in it. */
  const bell = (t: number, f: number, vol: number): void => { for (const [k, a, d] of [[0.5, 0.5, 2.4], [1, 1, 1.7], [1.19, 0.7, 1.4], [1.5, 0.35, 1], [2, 0.8, 1.1], [2.52, 0.3, 0.7], [2.98, 0.35, 0.5], [4.1, 0.25, 0.3]] as const) osc('sine', f * k, t, t + d * 1.3, shape(t, vol * a * 0.4, 0.002, 0.01, d)); };
  const crack = (t: number, vol: number, pan = 0): void => { hiss(t, 0.05, 'highpass', 1500, 5000, 0.7, shape(t, vol, 0.0006, 0.004, 0.035, pan)); hiss(t + 0.012, 0.16, 'bandpass', 2600, 900, 0.8, shape(t + 0.012, vol * 0.55, 0.001, 0.01, 0.12, pan)); };
  /** Two halves of a coconut. */
  const clop = (t: number, high: boolean, vol: number): void => { const f = high ? 1120 : 760; osc('sine', f, t, t + 0.12, shape(t, vol, 0.001, 0.004, 0.06, high ? 0.35 : -0.35)).frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.05); hiss(t, 0.03, 'bandpass', f * 1.7, f * 1.4, 3, shape(t, vol * 0.8, 0.0006, 0.002, 0.02)); };
  const gallop = (t: number, beat: number, vol: number): void => { clop(t, false, vol); clop(t + beat * 0.5, true, vol * 0.7); clop(t + beat * 0.75, true, vol * 0.85); };

  // ---------- The score ----------
  return {
    bossIn: (o) => { const [t, , v] = now(o); bar = 0; level(0.34, 0.001); hiss(t, 0.14, 'bandpass', 500, 3800, 2.5, shape(t, 0.6 * v, 0.12, 0, 0.02, -0.5)); },
    /** Crack. One low chord. The bell. */
    bossHit: (o) => { const [t, p, v] = now(o); crack(t, 1.1 * v); strum(t, chord(p, -12, -5, 0, 3, 7, 12), 0.62 * v, 1); twang(t, st(-24, p), 0.9 * v, 1, 0, 0.3); bell(t, st(12, p), 0.42 * v); drum(t, 62, 0.85 * v, 0.5); sub(t, 90, 0.35 * v, 0.4); },
    /** A whistled question, then its answer, over a horse in a hurry. */
    bossHorn: (o) => {
      const [t, p, v] = now(o), first = bar++ === 0;
      whistle(t, p, first ? [[0, 24], [0.1, 27], [0.2, 26]] : [[0, 31], [0.12, 30], [0.22, 24]], first ? 0.3 : 0.4, 0.42 * v);
      gallop(t, 0.32, 0.55 * v); twang(t, st(first ? -12 : -16, p), 0.75 * v, 0.3, -0.2, 0); twang(t + 0.16, st(first ? -5 : -14, p), 0.55 * v, 0.2, 0.2, 0); drum(t, 70, 0.4 * v, 0.2);
    },
    /** Ptwee-oww: something small and round leaves the garden. */
    bossWhip: (o) => {
      const [t, , v] = now(o), g = shape(t + 0.015, 0.6 * v, 0.004, 0.14, 0.2, 0.6), f = osc('triangle', 3400, t + 0.015, t + 0.4, g), w = ctx.createGain(); f.frequency.exponentialRampToValueAtTime(820, t + 0.32);
      w.gain.value = 110; osc('sine', 38, t, t + 0.4, w); w.connect(f.detune); crack(t, 1.1 * v, -0.4); hiss(t, 0.3, 'bandpass', 4200, 700, 1.4, shape(t, 0.35 * v, 0.01, 0.1, 0.12, 0.4));
    },
    /** It stands in the street. Bell, one shivering low string, a rattlesnake, and the wind. */
    bossReveal: (o) => {
      const [t, p, v] = now(o); bell(t, st(7, p), 0.85 * v); twang(t, st(-24, p), 1.15 * v, 1.2, 0, 0.85); twang(t + 0.005, st(-12, p), 0.8 * v, 1.2, 0.3, 0.85); drum(t, 50, 0.9 * v, 0.6); sub(t, 78, 0.45 * v, 0.6);
      choir(t, chord(p, -12, 0, 7), 0.12, 0.35, 0.3, 0.42 * v); hiss(t, 0.7, 'bandpass', 420, 900, 5, shape(t, 0.4 * v, 0.3, 0.1, 0.3, -0.5));
      for (let i = 0; i < 15; i++) hiss(t + 0.06 + i * 0.022, 0.018, 'highpass', 6500, 7000, 0.7, shape(t + 0.06 + i * 0.022, 0.17 * v * Math.sin(((i + 1) / 16) * Math.PI), 0.001, 0.004, 0.012, 0.6));
    },
    /** Three beats at a gallop, trumpets climbing in thirds. */
    bossRise: (o) => {
      const [t, p, v] = now(o), b = 0.343, on = t + 0.114;
      for (let i = 0; i < 2; i++) { gallop(on + i * b, b, (0.5 + i * 0.2) * v); strum(on + i * b, chord(p, ...(i ? [-14, -2, 2, 5, 10] : [-16, -4, 0, 3, 8])), (0.42 + i * 0.12) * v, 0.24); drum(on + i * b, 64, (0.55 + i * 0.2) * v, 0.22); for (const k of [0.5, 0.75]) drum(on + (i + k) * b, 96, (0.3 + i * 0.16) * v, 0.12); }
      brass(on, chord(p, 12, 15), 0.2, 0.08, 0.5 * v, 5200); brass(on + b, chord(p, 14, 17), 0.09, 0.05, 0.56 * v, 5600); brass(on + b * 1.5, chord(p, 15, 19), 0.04, 0.04, 0.56 * v, 5600); brass(on + b * 1.75, chord(p, 17, 20), 0.04, 0.04, 0.6 * v, 5800);
    },
    /** The name. Trumpets on top of the world, everybody strumming, and a last crack to finish. */
    bossTitle: (o) => {
      const [t, p, v] = now(o), b = 0.343, C = chord(p, -12, -5, 0, 4, 7, 12);
      brass(t, chord(p, 16, 19), 0.27, 0.06, 0.95 * v, 6400); brass(t + b, chord(p, 17, 21), 0.08, 0.04, 0.8 * v, 6200); brass(t + b * 1.5, chord(p, 19, 23), 0.08, 0.04, 0.85 * v, 6400); brass(t + b * 2, chord(p, 19, 24), 0.42, 0.45, 1 * v, 6800, 34); brass(t, chord(p, -12, -5, 0), 0.6, 0.4, 0.42 * v, 2200);
      bell(t, st(12, p), 0.6 * v); drum(t, 52, 1 * v, 0.6); sub(t, 112, 0.5 * v, 0.6); crash(t, 0.24 * v, 1.4); crack(t, 0.7 * v); choir(t, chord(p, 7, 12, 16), 0.05, 0.9, 0.5, 0.42 * v); twang(t, st(-24, p), 0.9 * v, 1.1, 0, 0.2);
      strum(t, C, 0.6 * v, 0.3); for (let i = 0; i < 3; i++) { gallop(t + i * b, b, 0.5 * v); for (const k of i ? [0, 0.5, 0.75] : [0.5, 0.75]) strum(t + (i + k) * b, C, (k ? 0.34 : 0.5) * v, 0.14); }
      const end = t + b * 3; strum(end, C, 0.75 * v, 0.8); crack(end, 0.8 * v, 0.3); drum(end, 58, 0.8 * v, 0.4);
    },
    bossOut: () => level(0, 0.045),
  };
};
