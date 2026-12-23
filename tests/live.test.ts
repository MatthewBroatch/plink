import { describe, expect, it } from 'vitest';
import { Arcade, newPlayer, type Player, type Seat } from '../src/live/arcade';
import { LIVE_V, RACE_LIMIT, RACE_SECONDS, READY_SECONDS, handle, inviteLink, isRoom, newRoom, raceOf, roomIn, type ToClient } from '../src/live/protocol';
import { Game } from '../src/core/game';
import { newState } from '../src/core/state';
import { TUNE } from '../src/content/meta';
import { QUEST_V, questOf } from '../src/live/protocol';

function hall() {
  let t = 1000, n = 0; const seats: (Seat & { got: ToClient[]; kicked: boolean })[] = [];
  let r = 0.1; const a = new Arcade(() => seats.filter((s) => !s.kicked), () => t, () => (r = (r * 7.13 + 0.17) % 1));
  const join = () => { let p: Player = newPlayer(`p${n++}`); const s = { got: [] as ToClient[], kicked: false, get: () => p, set: (x: Player) => { p = JSON.parse(JSON.stringify(x)); }, tell: (m: ToClient) => { s.got.push(m); }, kick: () => { s.kicked = true; } }; seats.push(s); return s; };
  const say = (s: Seat, m: unknown) => a.on(s, typeof m === 'string' ? m : JSON.stringify(m));
  const find = (s: Seat, room: string | null = null, name = '', v = LIVE_V) => say(s, { t: 'find', v, room, name });
  const last = (s: { got: ToClient[] }) => s.got.at(-1)!;
  const race = () => { const x = join(), y = join(); find(x); t++; find(y); say(x, { t: 'yes' }); say(y, { t: 'yes' }); return [x, y] as const; };
  return { a, join, say, find, last, race, seats, wait: (sec: number) => { t += sec * 1000; return a.tick(); }, hang: (s: (typeof seats)[0]) => { a.left(s); seats.splice(seats.indexOf(s), 1); } };
}

describe('finding a race', () => {
  it('pairs the two who waited longest, with the same race and made-up names', () => {
    const g = hall(), x = g.join(), y = g.join(), z = g.join();
    g.find(x, null, 'Rude Name'); expect(g.last(x)).toEqual({ t: 'looking' }); g.find(y); g.find(z);
    const a = g.last(x), b = g.last(y); if (a.t !== 'found' || b.t !== 'found') throw new Error('not paired');
    expect(a.seed).toBe(b.seed); expect(b.foe).not.toContain('Rude'); expect(b.foe).toMatch(/^\w+ \w+$/); expect(g.last(z)).toEqual({ t: 'looking' });
  });
  it('keeps friends to their own invite, by name, and versions apart', () => {
    const g = hall(), room = newRoom(), a = g.join(), b = g.join(), c = g.join(), d = g.join();
    g.find(a, room, 'Matt'); g.find(b); g.find(d, null, '', LIVE_V + 1); expect(g.last(b).t).toBe('looking'); expect(g.last(d).t).toBe('looking');
    g.find(c, room, '  Sam\n'); expect(g.last(a)).toMatchObject({ t: 'found', foe: 'Sam' }); expect(g.last(c)).toMatchObject({ t: 'found', foe: 'Matt' });
  });
  it('does not call someone who is busy until they are free', () => {
    const g = hall(), a = g.join(), b = g.join(); g.find(a); g.say(a, { t: 'hold', on: true }); g.find(b); expect(g.last(b).t).toBe('looking');
    g.say(a, { t: 'hold', on: false }); expect(g.last(a).t).toBe('found'); expect(g.last(b).t).toBe('found');
  });
  it('puts the willing one back at the front when the other passes, sleeps or hangs up', () => {
    for (const how of ['no', 'sleep', 'hang'] as const) {
      const g = hall(), a = g.join(), b = g.join(), c = g.join(); g.find(a); g.find(b); g.say(a, { t: 'yes' });
      if (how === 'no') g.say(b, { t: 'no' }); else if (how === 'hang') g.hang(b); else { expect(g.wait(READY_SECONDS - 1)).not.toBe(null); expect(g.last(a).t).toBe('found'); g.wait(2); expect(g.last(b).t).toBe('missed'); }
      expect(g.last(a).t).toBe('again'); g.find(c); expect(g.last(a).t).toBe('found'); expect(g.last(c).t).toBe('found');
    }
  });
});

describe('a race', () => {
  it('starts for both at once, passes scores on, and agrees who won', () => {
    const g = hall(), [x, y] = g.race(); expect(g.last(x)).toEqual({ t: 'go' }); expect(g.last(y)).toEqual({ t: 'go' });
    g.say(x, { t: 'score', n: 300 }); expect(g.last(y)).toEqual({ t: 'them', n: 300 });
    g.say(x, { t: 'done', n: 900 }); expect(g.last(x)).toEqual({ t: 'go' }); g.say(y, { t: 'done', n: 700 });
    expect(g.last(x)).toEqual({ t: 'end', you: 900, them: 700, won: true, left: false }); expect(g.last(y)).toEqual({ t: 'end', you: 700, them: 900, won: false, left: false });
    expect(g.wait(0)).toBe(null); g.find(x); g.find(y); expect(g.last(x).t).toBe('found');
  });
  it('can be a dead heat', () => { const g = hall(), [x, y] = g.race(); g.say(x, { t: 'done', n: 5 }); g.say(y, { t: 'done', n: 5 }); expect(g.last(x)).toMatchObject({ won: null }); expect(g.last(y)).toMatchObject({ won: null }); });
  it('goes to whoever stays, but not from someone who had already finished ahead', () => {
    let g = hall(), [x, y] = g.race(); g.say(x, { t: 'score', n: 999 }); g.hang(x); expect(g.last(y).t).toBe('them'); g.say(y, { t: 'done', n: 10 }); expect(g.last(y)).toMatchObject({ t: 'end', them: 999, won: true, left: true });
    g = hall(); [x, y] = g.race(); g.say(x, { t: 'done', n: 999 }); g.hang(x); g.say(y, { t: 'done', n: 10 }); expect(g.last(y)).toMatchObject({ t: 'end', them: 999, won: false, left: false });
    g = hall(); [x, y] = g.race(); g.say(x, { t: 'done', n: 50 }); g.hang(y); expect(g.last(x)).toMatchObject({ t: 'end', won: true, left: true });
  });
  it('never waits for ever', () => { const g = hall(), [x, y] = g.race(); g.say(x, { t: 'done', n: 50 }); g.wait(RACE_LIMIT + 1); expect(g.last(x)).toMatchObject({ t: 'end', won: true, left: true }); expect(g.last(y).t).toBe('missed'); expect(g.wait(0)).toBe(null); });
  it('shrugs off nonsense', () => {
    const g = hall(); for (const m of ['', '{', 'null', '7', 'x'.repeat(400)]) { const s = g.join(); g.say(s, m); expect(s.kicked, m).toBe(true); }
    const [x, y] = g.race(); for (const n of ['9', null, {}]) g.say(x, { t: 'score', n }); expect(g.last(y).t).toBe('go'); g.say(x, { t: 'score', n: 1e99 }); expect(g.last(y)).toEqual({ t: 'them', n: 200000 }); g.say(x, { t: 'score', n: -5 }); expect(g.last(y)).toEqual({ t: 'them', n: 0 });
    for (const t of ['yes', 'no', 'find', 'hold', 'wat', '__proto__']) g.say(x, { t }); expect(x.get().at).toBe('race');
    const s = g.join(); for (let i = 0; i < 70 && !s.kicked; i++) g.say(s, { t: 'yes' }); expect(s.kicked).toBe(true);
  });
  it('survives a crowd doing anything in any order', () => {
    const g = hall(); let k = 0.37; const rnd = () => (k = (k * 9301.7 + 0.2113) % 1);
    for (let i = 0; i < 6000; i++) {
      if (g.seats.length < 9) g.join(); const s = g.seats[Math.floor(rnd() * g.seats.length)]!, w = Math.floor(rnd() * 11);
      if (w < 3) g.find(s); else if (w < 5) g.say(s, { t: 'yes' }); else if (w === 5) g.say(s, { t: 'no' }); else if (w === 6) g.say(s, { t: 'score', n: i }); else if (w === 7) g.say(s, { t: 'done', n: i }); else if (w === 8) g.hang(s); else if (w === 9) g.say(s, { t: 'hold', on: rnd() < 0.5 }); else g.wait(rnd() * 20);
      for (const x of g.seats) { const p = x.get(); if (p.foe) { const f = g.seats.find((q) => q.get().id === p.foe); expect(f?.get().foe, `step ${i}`).toBe(p.id); } if (p.at === 'found' || p.at === 'ready') expect(p.foe).not.toBe(null); }
    }
  });
});

describe('what a race is', () => {
  it('comes from one number, for both', () => { const ids = new Set<string>(); for (let i = 0; i < 300; i++) { const d = raceOf(i * 7919), e = raceOf(i * 7919); expect(d).toEqual(e); expect(d.seconds).toBe(RACE_SECONDS); ids.add(d.id); } expect(ids.size).toBe(6); });
  it('has names for everyone and links that hold together', () => {
    for (let i = 0; i < 256; i++) expect(handle(i / 256)).not.toContain('undefined'); const r = newRoom(), u = inviteLink('https://x.test/plink/?a=1#vs=old', r, 'drill'), q = inviteLink('https://x.test/plink/', r, 'quest'); expect(isRoom(r)).toBe(true); expect(u).toBe(`https://x.test/plink/#live=${r}`); expect(roomIn(new URL(u).hash)).toEqual({ room: r, kind: 'drill' }); expect(roomIn(new URL(q).hash)).toEqual({ room: r, kind: 'quest' }); expect(roomIn('#live=<b>')).toBe(null); expect(roomIn('#vs=abc')).toBe(null);
  });
  it('costs a ticket and pays a multiplier on all tin', () => {
    const g = new Game({ ...newState(0), targets: { can: 1 } }, () => 0.99); g.s.helpers.kid = 10; g.s.tickets = 1; const base = g.tps(), shot = g.shotValue();
    expect(g.enterRace()).toBe(true); expect(g.s.tickets).toBe(0); expect(g.enterRace()).toBe(false);
    g.finishRace(true); expect(g.tps() / base).toBeCloseTo(TUNE.champMult); expect(g.shotValue() / shot).toBeCloseTo(TUNE.champMult); for (let i = 0; i < 9; i++) g.finishRace(true);
    expect(g.s.buffs.filter((b) => b.id === 'champ')).toHaveLength(1); expect(g.s.buffs[0]!.left).toBe(TUNE.champSec * 10); expect(TUNE.champSec).toBe(3600); expect(g.tps() / base).toBeCloseTo(TUNE.champMult);
    expect(g.finishRace(false).tin).toBeGreaterThan(0); g.finishRace(null); expect(g.s.tickets).toBe(1); expect(g.s.live).toEqual({ races: 12, wins: 10 });
  });
  it('races quests for nothing, with a multiplier of their own that sits on top', () => {
    const g = new Game({ ...newState(0), targets: { can: 1 } }, () => 0.99); g.s.helpers.kid = 10; g.s.tickets = 0; const base = g.tps();
    g.finishRace(true, true); expect(g.tps() / base).toBeCloseTo(TUNE.questerMult); expect(g.s.buffs.find((b) => b.id === 'quester')!.left).toBe(3600); expect(g.s.liveQuests).toEqual({ races: 1, wins: 1 }); expect(g.s.live).toEqual({ races: 0, wins: 0 });
    g.finishRace(true); expect(g.tps() / base).toBeCloseTo(TUNE.questerMult * TUNE.champMult); g.finishRace(null, true); expect(g.s.tickets).toBe(0);
    g.away(1000); expect(g.s.buffs.find((b) => b.id === 'quester')!.left).toBe(3600); /* it waits for the player */
    g.s.runTin = g.s.lifeTin = 1e14; expect(g.ribbonGain()).toBeGreaterThan(0); g.prestige(); expect(g.s.buffs.map((b) => b.id).sort()).toEqual(['champ', 'quester']);
  });
  it('gives both sides the same quest, and never pairs it with a drill', () => {
    for (let i = 1; i < 60; i++) expect(questOf(i * 7919).id).toBe(questOf(i * 7919).id); expect(new Set(Array.from({ length: 60 }, (_, i) => questOf(i * 7919).id)).size).toBe(4); expect(QUEST_V).not.toBe(LIVE_V);
    const g = hall(), x = g.join(), y = g.join(), z = g.join(); g.find(x, null, '', QUEST_V); g.find(y); expect(g.last(x).t).toBe('looking'); g.find(z, null, '', QUEST_V); expect(g.last(x).t).toBe('found');
  });
});
