/** The score for a NEW ENEMY entrance: brass, choir, drums, cymbals and one very old car horn. Cued by range/show.ts, so it stays with the picture. */
export type BossCue = 'bossIn' | 'bossHit' | 'bossHorn' | 'bossWhip' | 'bossReveal' | 'bossRise' | 'bossTitle' | 'bossOut';
type Cue = { pitch?: number; volume?: number };

export function createBoss(ctx: AudioContext, out: AudioNode, noise: AudioBuffer): Record<BossCue, (o: Cue) => void> {
  // ---------- The hall ----------
  const bus = ctx.createGain(), drive = ctx.createWaveShaper(), hall = ctx.createConvolver(), wet = ctx.createGain(), lows = ctx.createBiquadFilter();
  const curve = new Float32Array(1025); for (let i = 0; i < 1025; i++) curve[i] = Math.tanh(((i - 512) / 512) * 1.5);
  drive.curve = curve;
  const len = Math.floor(ctx.sampleRate * 1.7), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3.2; }
  hall.buffer = ir; lows.type = 'highpass'; lows.frequency.value = 220; wet.gain.value = 0.3;
  bus.connect(drive).connect(out); bus.connect(lows).connect(hall).connect(wet).connect(out);

  // ---------- The band ----------
  /** Up fast, held, let go. */
  function shape(t: number, vol: number, attack: number, hold: number, fall: number, pan = 0): GainNode {
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + attack + hold); g.gain.setTargetAtTime(0, t + attack + hold, fall / 4);
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p).connect(bus); } else g.connect(bus);
    return g;
  }
  function osc(type: OscillatorType, f: number, t: number, end: number, to: AudioNode, cents = 0): OscillatorNode {
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = cents; o.connect(to); o.start(t); o.stop(end); return o;
  }
  function hiss(t: number, dur: number, type: BiquadFilterType, f: number, to: number, q: number, g: AudioNode): void {
    const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(); s.buffer = noise; s.loop = true; fl.type = type; fl.Q.value = q;
    fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(to, t + dur); s.connect(fl).connect(g); s.start(t, Math.random()); s.stop(t + dur);
  }
  /** A brass section: scooped into the note, with a blare at the front. `shake` is the show-off vibrato of a held last chord. */
  function brass(t: number, notes: number[], hold: number, fall: number, vol: number, bright: number, shake = 0): void {
    const fl = ctx.createBiquadFilter(), end = t + hold + fall * 1.6; fl.type = 'lowpass'; fl.Q.value = 1.2;
    fl.frequency.setValueAtTime(350, t); fl.frequency.exponentialRampToValueAtTime(bright, t + 0.05); fl.frequency.exponentialRampToValueAtTime(bright * 0.5, t + 0.3); fl.frequency.setTargetAtTime(500, t + hold, fall / 3);
    fl.connect(shape(t, vol / Math.sqrt(notes.length), 0.014, hold, fall));
    let depth: GainNode | null = null;
    if (shake) { depth = ctx.createGain(); depth.gain.setValueAtTime(0, t + 0.2); depth.gain.linearRampToValueAtTime(shake, t + 0.6); osc('sine', 5.8, t, end, depth); }
    for (const f of notes) for (const c of [-9, 8]) { const o = osc('sawtooth', f * 0.93, t, end, fl, c); o.frequency.exponentialRampToValueAtTime(f, t + 0.045); depth?.connect(o.detune); }
  }
  /** Ladies and gentlemen of the choir: "aah". */
  function choir(t: number, notes: number[], swell: number, hold: number, fall: number, vol: number): void {
    const g = shape(t, vol, swell, hold, fall), end = t + swell + hold + fall * 1.6, mouth = ctx.createGain(), wave = ctx.createGain();
    for (const [f, k] of [[760, 1], [1180, 0.6], [2700, 0.25]] as const) { const b = ctx.createBiquadFilter(), m = ctx.createGain(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = 6; m.gain.value = k; mouth.connect(b).connect(m).connect(g); }
    wave.gain.value = 16; osc('sine', 5.1, t, end, wave);
    for (const f of notes) for (const c of [-13, 11]) wave.connect(osc('sawtooth', f, t, end, mouth, c).detune);
  }
  function drum(t: number, f: number, vol: number, dur = 0.4): void {
    const o = osc('sine', f * 2.1, t, t + dur + 0.3, shape(t, vol, 0.002, 0.01, dur)); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + dur);
    hiss(t, 0.09, 'lowpass', 1800, 300, 0.7, shape(t, vol * 0.5, 0.001, 0.004, 0.06));
  }
  function crash(t: number, vol: number, dur: number): void {
    for (const p of [-0.6, 0.6]) hiss(t, dur, 'highpass', 5200 + p * 900, 3300, 0.5, shape(t, vol, 0.002, 0.03, dur, p));
    for (const f of [3170, 4230, 5410]) osc('square', f, t, t + dur * 0.6, shape(t, vol * 0.045, 0.002, 0.01, dur * 0.5));
  }
  const sub = (t: number, f: number, vol: number, dur: number): void => { osc('sine', f, t, t + dur * 1.3, shape(t, vol, 0.004, dur * 0.2, dur)).frequency.exponentialRampToValueAtTime(34, t + dur * 0.8); };

  // ---------- The score ----------
  // Everything hangs off C, moved by `pitch`: a dark C minor for the threat, then A flat, B flat, C MAJOR for the name.
  const C = 130.81, st = (n: number, p: number): number => C * p * 2 ** (n / 12), chord = (p: number, ...n: number[]): number[] => n.map((x) => st(x, p));
  const now = (o: Cue): [number, number, number] => [ctx.currentTime, o.pitch ?? 1, o.volume ?? 1];
  const level = (to: number, over: number): void => { const t = ctx.currentTime; bus.gain.cancelScheduledValues(t); bus.gain.setTargetAtTime(to, t, over); };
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
}
