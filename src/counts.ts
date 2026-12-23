import type { GameState } from './core/types';
import { atHome } from './site';

/**
 * Anonymous play counts: how many people open the game, stay, and reach each part of it. One tiny request per step, to
 * GoatCounter, which keeps daily totals and no cookies. Nothing here says who anyone is, and no id is made or stored.
 * Off with the switch in Settings, when the browser asks not to be tracked, and everywhere but the real page.
 */
/** The GoatCounter site code (CODE.goatcounter.com). Empty: nothing is ever sent, and the switch is hidden. */
export const COUNT_SITE: string = 'plink-game';

/** Steps passed between two looks at the save. Each can only ever be passed once per save, so nothing has to be remembered. */
export interface Mark { seen: number; helpers: boolean; drills: boolean; quests: boolean; trips: number; days: number; wins: number; races: number; raceWins: number; questRaces: number; bosses: number }
export const mark = (s: GameState): Mark => ({
  seen: s.stats.seenSec, helpers: s.prestiges > 0 || Object.values(s.helpers).some((n) => n > 0), drills: Object.keys(s.drills).length > 0,
  quests: Object.values(s.quests).some((q) => q.plays > 0), trips: s.prestiges, days: s.daily.days, wins: s.daily.wins, races: s.live.races, raceWins: s.live.wins, questRaces: s.liveQuests.races, bosses: Object.values(s.boss.beaten).reduce((a, n) => a + n, 0),
});
const STAYS = [[60, 'stayed-01-min'], [300, 'stayed-05-min'], [900, 'stayed-15-min'], [3600, 'stayed-60-min']] as const;
export function passed(a: Mark, b: Mark): string[] {
  const out: string[] = STAYS.filter(([t]) => a.seen < t && b.seen >= t).map(([, n]) => n);
  if (!a.helpers && b.helpers) out.push('first-helper');
  if (!a.drills && b.drills) out.push('first-drill');
  if (!a.quests && b.quests) out.push('first-side-quest');
  if (!a.trips && b.trips) out.push('first-road-trip');
  if (b.days > a.days) out.push('daily-round');
  if (b.wins > a.wins) out.push('challenge-won');
  if (b.races > a.races) out.push('live-race');
  if (b.raceWins > a.raceWins) out.push('live-race-won');
  if (b.questRaces > a.questRaces) out.push('live-quest-race');
  if (!a.bosses && b.bosses) out.push('first-boss-beaten');
  return out;
}
export const countUrl = (site: string, path: string, event: boolean, from = '', width = 0): string =>
  `https://${site}.goatcounter.com/count?${new URLSearchParams({ p: path, t: path, ...(event ? { e: 'true' } : {}), ...(from ? { r: from } : {}), ...(width > 0 ? { s: String(Math.round(width)) } : {}), rnd: Math.random().toString(36).slice(2, 7) })}`;

type Nav = Navigator & { globalPrivacyControl?: boolean };
export const countable = (): boolean => COUNT_SITE !== '' && atHome(location.hostname) && !navigator.webdriver;
export const refused = (): boolean => (navigator as Nav).globalPrivacyControl === true || navigator.doNotTrack === '1';

export function createCounts(state: () => GameState) {
  let was = mark(state());
  const send = (path: string, event = true, from = ''): void => {
    if (!countable() || refused() || !state().settings.counts) return;
    try { const url = countUrl(COUNT_SITE, path, event, from, screen.width); if (!navigator.sendBeacon?.(url)) new Image().src = url; } catch { /* blocked: fine */ }
  };
  return {
    send,
    opened(back: boolean): void { let from = ''; try { from = document.referrer ? new URL(document.referrer).hostname : ''; } catch { /* odd referrer */ } send('/plink', false, from); if (back) send('came-back-another-day'); },
    look(): void { const now = mark(state()); for (const n of passed(was, now)) send(n); was = now; },
  };
}
