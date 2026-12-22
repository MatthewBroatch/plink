import type { Game } from '../core/game';
import { HELPERS } from './helpers';

/**
 * What a player can see. A new one gets the yard, the cans and a tin counter; each part turns up when it first matters.
 * Everything here rests on things a road trip keeps, so nothing disappears again.
 */
export function reveal(g: Game) {
  const s = g.s, old = s.prestiges > 0, life = s.lifeTin, helpers = g.helpersOpen();
  const drills = g.drillOpen('sixpack'), quests = g.questOpen('fishing');
  return {
    /** The shop opens with the popgun alone, then the targets, then helpers. */
    shop: old || helpers || life >= 15,
    targets: old || helpers || life >= 40,
    helpers,
    rate: old || HELPERS.some((h) => g.owned(h.id) > 0) || life >= 5_000,
    todo: old || helpers || life >= 40,
    flow: old || s.stats.hits >= 40,
    amounts: old || life >= 2_000,
    next: old || life >= 300,
    drills, quests,
    shed: old || Object.values(s.quests).some((q) => q.plays > 0),
    trip: old || s.runTin >= g.ribbonNextAt() * 0.1 || g.ribbonGain() > 0,
    almanac: old || Object.keys(s.drills).length > 0,
  };
}
