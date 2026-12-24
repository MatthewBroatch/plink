import { describe, expect, it } from 'vitest';
import { Game } from '../src/core/game';
import { deserialize, newState, serialize } from '../src/core/state';
import { TRACE_LEN, TWISTS, challengeLink, cleanName, codeIn, dayOf, deal, ghostAt, packChallenge, readChallenge, roundOf, untilNext } from '../src/core/round';
import { COUNT_SITE, countUrl, mark, passed } from '../src/counts';
import type { DrillResult } from '../src/core/types';

const trace = (per: number) => Array.from({ length: TRACE_LEN }, (_, i) => (i + 1) * per);
const make = () => new Game({ ...newState(0), targets: { can: 1, plate: 1 } }, () => 0.99);
const result = (day: number, per: number): DrillResult => ({ id: roundOf(day).id, score: trace(per).at(-1)!, accuracy: 0.9, hits: 50, shots: 55, reactionMs: null, bestStreak: 9, trace: trace(per) });

describe('the round of the day', () => {
  it('is decided by the date alone', () => {
    for (let d = 1; d < 400; d++) { const a = roundOf(d), b = roundOf(d); expect(a).toEqual(b); expect(a.seconds).toBe(60); expect(TWISTS[a.round.twist.id]).toBe(a.round.twist); expect([...a.thresholds].sort((x, y) => x - y)).toEqual(a.thresholds); }
  });
  it('never repeats a drill two days running, and uses all six every six days', () => {
    for (let d = 1; d < 600; d++) expect(roundOf(d).id, `day ${d}`).not.toBe(roundOf(d + 1).id);
    for (let b = 0; b < 60; b++) expect(new Set(Array.from({ length: 6 }, (_, i) => roundOf(b * 6 + i + 1).id)).size).toBe(6);
  });
  it('keeps the top balloon medal within reach of a flawless minute', () => {
    const flawless = { small: 18720, big: 18720, finale: 24210 } as Record<string, number>; let seen = 0;
    for (let d = 1; d < 200; d++) { const r = roundOf(d); if (r.id === 'balloon') { seen++; expect(r.thresholds[4], r.round.twist.id).toBeLessThan(flawless[r.round.twist.id]! * 0.97); } }
    expect(seen).toBeGreaterThan(20);
  });
  it('changes at the player’s own midnight', () => {
    const late = new Date(2026, 11, 26, 23, 59, 30).getTime();
    expect(dayOf(late)).toBe(4); expect(dayOf(late + 60_000)).toBe(5); expect(untilNext(late)).toBe(30); expect(dayOf(0)).toBe(1);
  });
  it('deals the nth thing the same way every time', () => {
    expect(deal(5, 3)()).toBe(deal(5, 3)()); expect(deal(5, 3)()).not.toBe(deal(5, 4)());
    const xs = Array.from({ length: 4000 }, (_, i) => deal(77, i)()); expect(xs.reduce((a, b) => a + b) / 4000).toBeCloseTo(0.5, 1); expect(Math.min(...xs)).toBeLessThan(0.01); expect(Math.max(...xs)).toBeGreaterThan(0.99);
  });
  it('pays once a day and keeps the best go', () => {
    const g = make(), d = roundOf(9); g.s.helpers.kid = 20; const tickets = g.s.tickets;
    const a = g.finishRound(result(9, 100), d, 9); expect(a).toMatchObject({ ticket: true, best: true, tries: 1, won: null }); expect(a.tin).toBeGreaterThan(0); expect(g.s.tickets).toBe(tickets + 1);
    const b = g.finishRound(result(9, 60), d, 9); expect(b).toMatchObject({ ticket: false, best: false, tin: 0, tries: 2, prevBest: 3000 }); expect(g.s.daily.best).toBe(3000);
    expect(g.finishRound(result(9, 200), d, 9).best).toBe(true); expect(g.s.daily).toMatchObject({ best: 6000, tries: 3, days: 1 }); expect(g.s.tickets).toBe(tickets + 1);
    g.finishRound(result(10, 10), roundOf(10), 10); expect(g.s.daily).toMatchObject({ day: 10, best: 300, tries: 1, days: 2 });
  });
  it('racing an old round is only for fun', () => {
    const g = make(), t = g.s.tickets, r = g.finishRound(result(3, 100), roundOf(3, { name: 'Sam', trace: trace(90) }), 9);
    expect(r).toMatchObject({ won: true, ticket: false, tin: 0 }); expect(g.s.tickets).toBe(t); expect(g.s.daily.days).toBe(0);
  });
  it('counts a beaten friend once, and never yourself', () => {
    const g = make(), ghost = { name: 'Sam', trace: trace(90) }; g.challenged({ day: 3, ghost });
    g.finishRound(result(3, 80), roundOf(3, ghost), 9); expect(g.s.daily.wins).toBe(0);
    g.finishRound(result(3, 100), roundOf(3, ghost), 9); g.finishRound(result(3, 100), roundOf(3, ghost), 9); expect(g.s.daily.wins).toBe(1);
    g.challenged({ day: 3, ghost }); expect(g.s.rival!.beaten).toBe(true);
    expect(g.finishRound(result(3, 100), roundOf(3, { ...ghost, self: true }), 9).won).toBe(null);
  });
  it('the ghost moves smoothly between the notes', () => { const t = trace(100); expect(ghostAt(t, 0)).toBe(0); expect(ghostAt(t, 1)).toBe(50); expect(ghostAt(t, 2)).toBe(100); expect(ghostAt(t, 60)).toBe(3000); expect(ghostAt(t, 99)).toBe(3000); });
});

describe('challenge links', () => {
  const bumpy = trace(300).map((n, i) => (i % 3 === 1 ? n - 340 : n));
  it('survive the trip, whatever the name', () => {
    for (const name of ['Sam', 'Zoë 🦆', '李小龙', 'a'.repeat(16)]) {
      const url = challengeLink('https://x.test/plink/?v=2#old', { day: 300, ghost: { name, trace: bumpy } });
      expect(url.startsWith('https://x.test/plink/#vs=')).toBe(true); expect(url.length).toBeLessThan(230);
      expect(readChallenge(codeIn(url.slice(url.indexOf('#')))!)).toEqual({ day: 300, ghost: { name, trace: bumpy } });
    }
  });
  it('turn away anything cut short, changed or made up', () => {
    const good = packChallenge({ day: 5, ghost: { name: 'Sam', trace: bumpy } });
    for (let i = 0; i < good.length; i++) expect(readChallenge(good.slice(0, i))).toBe(null);
    let through = 0; for (let i = 0; i < 4000; i++) { const s = Array.from({ length: 20 + (i % 120) }, () => 'ABCxyz019-_'[Math.floor(Math.random() * 11)]).join(''); if (readChallenge(s)) through++; } expect(through).toBe(0);
    for (const s of ['', '<script>', 'A'.repeat(5000)]) expect(readChallenge(s)).toBe(null);
    expect(codeIn('#save')).toBe(null); expect(codeIn('')).toBe(null);
  });
  it('keep names to one short plain line', () => { expect(cleanName('  a\n\tb\u202e  c ')).toBe('ab c'); expect(cleanName('x'.repeat(50))).toHaveLength(16); expect(readChallenge(packChallenge({ day: 1, ghost: { name: '', trace: bumpy } }))!.ghost.name).toBe('A friend'); });
});

describe('saves', () => {
  it('old ones load, and broken round data is dropped', () => {
    const old = JSON.parse(serialize(newState(0))); delete old.daily; delete old.rival; delete old.name; delete old.stats.seenSec; old.stats.playSec = 500;
    const s = deserialize(JSON.stringify(old), 0); expect(s.daily.day).toBe(0); expect(s.rival).toBe(null); expect(s.stats.seenSec).toBe(500);
    const bad = JSON.parse(serialize(newState(0))); bad.daily.trace = ['x']; bad.rival = { day: 'z' }; const t = deserialize(JSON.stringify(bad), 0); expect(t.daily.trace).toEqual([]); expect(t.rival).toBe(null);
    const g = make(); g.challenged({ day: 2, ghost: { name: 'Sam', trace: trace(5) } }); expect(deserialize(serialize(g.s), 0).rival).toEqual(g.s.rival);
  });
});

describe('play counts', () => {
  it('report each step once, and carry nothing about the player', () => {
    const g = make(), a = mark(g.s); expect(passed(a, a)).toEqual([]);
    g.s.stats.seenSec = 301; g.s.helpers.kid = 1; g.s.daily.days = 1; g.s.name = 'Sam'; const b = mark(g.s);
    expect(passed(a, b)).toEqual(['stayed-01-min', 'stayed-05-min', 'first-helper', 'daily-round']); expect(passed(b, mark(g.s))).toEqual([]);
    const u = new URL(countUrl('test', 'first-helper', true)); expect(u.origin).toBe('https://test.goatcounter.com'); expect([...u.searchParams.keys()].sort()).toEqual(['e', 'p', 'rnd', 't']); expect(new URL(countUrl('test', '/plink', false, '', 390)).searchParams.get('s')).toBe('390');
  });
  it('has a site code that is only a code', () => { expect(COUNT_SITE).toMatch(/^[a-z0-9-]*$/); });
});
