/** The hall and the players behind a NEW ENEMY entrance. A score (boss.ts) says who plays what, and when. */
export type BossCue = 'bossIn' | 'bossHit' | 'bossHorn' | 'bossWhip' | 'bossReveal' | 'bossFall' | 'bossSmash' | 'bossRise' | 'bossStab' | 'bossTitle' | 'bossOut';
export type Cue = { pitch?: number; volume?: number };
export type Score = Record<BossCue, (o: Cue) => void>;
export type MakeScore = (ctx: AudioContext, out: AudioNode, noise: AudioBuffer) => Score;

export function createBand(ctx: AudioContext, out: AudioNode, noise: AudioBuffer) {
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

  /** C below middle C, moved by semitones and by the enemy's own key. */
  const st = (n: number, p: number): number => 130.81 * p * 2 ** (n / 12), chord = (p: number, ...n: number[]): number[] => n.map((x) => st(x, p));
  const now = (o: Cue): [number, number, number] => [ctx.currentTime, o.pitch ?? 1, o.volume ?? 1];
  const level = (to: number, over: number): void => { const t = ctx.currentTime; bus.gain.cancelScheduledValues(t); bus.gain.setTargetAtTime(to, t, over); };
  return { bus, shape, osc, hiss, brass, choir, drum, crash, sub, st, chord, now, level };
}
export type Band = ReturnType<typeof createBand>;
