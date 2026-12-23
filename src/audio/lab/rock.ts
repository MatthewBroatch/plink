import { createBand, type MakeScore } from '../band';

/** Forty thousand people came to see a tin can: chugging guitars, double kick, a dive bomb, twin leads and the crowd. */
export const rock: MakeScore = (ctx, out, noise) => {
  const { shape, osc, hiss, crash, sub, choir, st, chord, now, level } = createBand(ctx, out, noise);
  let bar = 0;

  // ---------- The group ----------
  const fuzz = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = (i - 1024) / 1024; fuzz[i] = (Math.tanh(x * 9 + 0.35) - Math.tanh(0.35)) * 0.9; } // nothing in, exactly nothing out: an amp that hums never gets switched off
  type Play = { mute?: boolean; from?: number; bend?: number; shake?: number; pan?: number; bright?: number };
  /** One guitar, one amplifier, everything on ten. `bend` is how long it takes to arrive from `from` semitones away. */
  function amp(t: number, notes: number[], hold: number, fall: number, vol: number, k: Play = {}): void {
    const end = t + hold + fall * 1.5, pick = ctx.createBiquadFilter(), pre = ctx.createGain(), sh = ctx.createWaveShaper(), hp = ctx.createBiquadFilter(), bite = ctx.createBiquadFilter(), cab = ctx.createBiquadFilter(), cab2 = ctx.createBiquadFilter();
    sh.curve = fuzz; hp.type = 'highpass'; hp.frequency.value = 95; bite.type = 'peaking'; bite.frequency.value = 2300; bite.Q.value = 0.9; bite.gain.value = 6; cab.type = cab2.type = 'lowpass'; cab.frequency.value = cab2.frequency.value = k.bright ?? 4600;
    pick.type = 'lowpass'; pick.Q.value = k.mute ? 2 : 0.7; pick.frequency.setValueAtTime(k.mute ? 1900 : 7000, t); pick.frequency.exponentialRampToValueAtTime(k.mute ? 240 : 2600, t + (k.mute ? 0.07 : 0.5));
    pre.gain.value = (notes.length > 1 ? 1 : 0.55) / Math.sqrt(notes.length); pick.connect(pre).connect(sh).connect(hp).connect(bite).connect(cab).connect(cab2).connect(shape(t, vol, 0.002, hold, fall, k.pan ?? 0));
    let depth: GainNode | null = null; if (k.shake) { depth = ctx.createGain(); depth.gain.setValueAtTime(0, t + 0.12); depth.gain.linearRampToValueAtTime(k.shake, t + 0.5); osc('sine', 5.6, t, end, depth); }
    for (const f of notes) for (const c of notes.length > 1 ? [k.pan! > 0 ? 5 : -4] : [-4, 5]) { const o = osc('sawtooth', f * 2 ** ((k.from ?? 0) / 12), t, end, pick, c + (k.pan ?? 0) * 6); if (k.from) o.frequency.exponentialRampToValueAtTime(f, t + (k.bend ?? 0.1)); depth?.connect(o.detune); }
  }
  /** A power chord, played twice and put on both sides of the stage. */
  const power = (t: number, p: number, n: number, hold: number, fall: number, vol: number, mute = false): void => { for (const pan of [-0.75, 0.75]) amp(t + (pan > 0 ? 0.006 : 0), chord(p, n, n + 7, n + 12), hold, fall, vol, { mute, pan }); osc('triangle', st(n, p), t, t + hold + fall * 1.4, shape(t, vol * 0.9, 0.003, hold, fall)); };
  const kick = (t: number, vol: number): void => { const o = osc('sine', 190, t, t + 0.3, shape(t, vol, 0.001, 0.03, 0.16)); o.frequency.exponentialRampToValueAtTime(52, t + 0.045); hiss(t, 0.02, 'bandpass', 3600, 2500, 1, shape(t, vol * 0.5, 0.0005, 0.003, 0.012)); };
  const snare = (t: number, vol: number): void => { osc('triangle', 240, t, t + 0.2, shape(t, vol * 0.7, 0.001, 0.01, 0.1)).frequency.exponentialRampToValueAtTime(170, t + 0.05); hiss(t, 0.24, 'highpass', 1700, 1300, 0.6, shape(t, vol * 0.75, 0.001, 0.02, 0.18)); };
  const tom = (t: number, f: number, vol: number, pan: number): void => { osc('sine', f * 1.7, t, t + 0.4, shape(t, vol, 0.001, 0.02, 0.24, pan)).frequency.exponentialRampToValueAtTime(f, t + 0.06); hiss(t, 0.05, 'bandpass', 1500, 700, 0.8, shape(t, vol * 0.4, 0.001, 0.003, 0.04, pan)); };
  /** The front rows, losing their minds. */
  function crowd(t: number, up: number, hold: number, fall: number, vol: number): void {
    const end = up + hold + fall * 1.4;
    for (const [f, to, pan, k] of [[620, 900, -0.8, 1], [1050, 1350, 0.8, 0.9], [2300, 2700, 0.1, 0.4]] as const) hiss(t, end, 'bandpass', f, to, 1.6, shape(t, vol * k, up, hold, fall, pan));
    choir(t, Array.from({ length: 4 }, () => 190 + Math.random() * 330), up, hold, fall, vol);
    osc('sine', 1900, t + up, t + up + 0.5, shape(t + up, vol * 0.16, 0.04, 0.22, 0.12, 0.7)).frequency.exponentialRampToValueAtTime(3100, t + up + 0.28); // somebody can whistle
  }

  // ---------- The score ----------
  return {
    /** A plectrum dragged up the string. */
    bossIn: (o) => { const [t, p, v] = now(o); bar = 0; level(0.28, 0.001); hiss(t, 0.14, 'bandpass', 900, 5200, 5, shape(t, 1 * v, 0.12, 0, 0.02, -0.5)); amp(t, [st(12, p)], 0.12, 0.02, 0.2 * v, { from: -10, bend: 0.14 }); },
    bossHit: (o) => { const [t, p, v] = now(o); power(t, p, -12, 0.12, 0.06, 0.52 * v); kick(t, 1.1 * v); snare(t, 0.7 * v); crash(t, 0.3 * v, 1.2); sub(t, 95, 0.4 * v, 0.4); },
    /** The riff, twice, with a nastier ending the second time. */
    bossHorn: (o) => {
      const [t, p, v] = now(o), first = bar++ === 0, s = 0.08;
      for (let i = 0; i < 4; i++) { const n = i < 2 ? -12 : first ? (i === 3 ? -9 : -12) : i === 2 ? -7 : -6, open = n !== -12; power(t + i * s, p, n, open ? 0.055 : 0.03, 0.03, (open ? 0.5 : 0.56) * v, !open); kick(t + i * s, (i % 2 ? 0.55 : 0.85) * v); }
      snare(t + 2 * s, 0.75 * v); for (const i of [0, 2]) hiss(t + i * s, 0.06, 'highpass', 7500, 7000, 0.7, shape(t + i * s, 0.2 * v, 0.001, 0.005, 0.05, 0.4));
    },
    /** Round the toms and off the end of the whammy bar. */
    bossWhip: (o) => { const [t, p, v] = now(o); [190, 150, 118, 88].forEach((f, i) => tom(t + i * 0.068, f, 0.95 * v, -0.7 + i * 0.45)); amp(t, [st(12, p)], 0.24, 0.03, 0.3 * v, { from: 0, shake: 60 }); amp(t, [st(31, p)], 0.24, 0.03, 0.26 * v, { from: -17, bend: 0.27, pan: 0.4 }); },
    /** Half speed, twice as heavy, with a squeal off the edge of the pick. */
    bossReveal: (o) => {
      const [t, p, v] = now(o); power(t, p, -24, 0.3, 0.1, 0.62 * v); power(t, p, -12, 0.3, 0.1, 0.34 * v); kick(t, 1.2 * v); snare(t, 0.5 * v); crash(t, 0.3 * v, 0.8); sub(t, 120, 0.6 * v, 0.7);
      amp(t + 0.05, [st(34, p)], 0.22, 0.16, 0.17 * v, { from: -2, bend: 0.06, shake: 90, bright: 7000, pan: 0.3 }); crowd(t, 0.25, 0.2, 0.4, 0.2 * v);
    },
    /** Both feet and both hands, faster and louder, while the lead guitar runs up the stairs. */
    bossRise: (o) => {
      const [t, p, v] = now(o), n = 16, b = 0.343, on = t + 0.114;
      for (let i = 0; i < n; i++) { const u = i / n, s = t + 0.8 * u; kick(s, (0.35 + 0.4 * u) * v); if (i % 2 === 0 || i > 7) snare(s, (0.16 + 0.62 * u * u) * v); }
      power(on, p, -16, 0.26, 0.05, 0.38 * v); power(on + b, p, -14, 0.26, 0.05, 0.44 * v);
      [12, 15, 17, 19, 20, 22, 23].forEach((k, i) => amp(on + b + i * 0.049, [st(k, p)], 0.04, 0.02, 0.4 * v, { pan: 0.25, bright: 5600 })); crowd(t, 0.7, 0.1, 0.2, 0.22 * v);
    },
    /** The name, forty feet high and on fire. */
    bossTitle: (o) => {
      const [t, p, v] = now(o), b = 0.343;
      power(t, p, -12, b * 1.4, 0.05, 0.5 * v); power(t + b * 1.5, p, -7, b * 0.4, 0.04, 0.44 * v); power(t + b * 2, p, -5, b * 0.8, 0.05, 0.46 * v); power(t + b * 3, p, -12, 0.3, 0.5, 0.54 * v); power(t + b * 3, p, -24, 0.3, 0.5, 0.4 * v);
      // Twin leads, a third apart: up, and hold it with the eyes shut.
      for (const [d, pan] of [[0, -0.35], [1, 0.35]] as const) { const at = (s: number, n: number, h: number, k: Play = {}): void => amp(t + s * b, [st(n, p)], h, 0.05, 0.46 * v, { pan, bright: 6000, ...k }); at(0, d ? 28 : 24, b * 1.4, { from: -2, bend: 0.09, shake: 26 }); at(1.5, d ? 29 : 26, b * 0.4); at(2, d ? 31 : 28, b * 0.8, { shake: 20 }); amp(t + b * 3, [st(d ? 36 : 31, p)], 0.35, 0.5, 0.5 * v, { pan, bright: 6000, from: -2, bend: 0.12, shake: 38 }); }
      for (const [s, k, sn] of [[0, 1.2, 1], [0.5, 0.8, 0], [1, 0.6, 1], [1.5, 0.9, 0], [2, 1, 1], [2.5, 0.8, 1], [2.75, 0.8, 1], [3, 1.2, 1]] as const) { kick(t + s * b, k * v); if (sn) snare(t + s * b, 0.8 * v); }
      crash(t, 0.4 * v, 1.2); crash(t + b * 2, 0.22 * v, 0.6); crash(t + b * 3, 0.38 * v, 1.1); sub(t, 130, 0.6 * v, 0.7); crowd(t, 0.1, 0.9, 0.6, 0.4 * v);
    },
    bossOut: () => level(0, 0.045),
  };
};
