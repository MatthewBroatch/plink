import type { Game, GameEvent, QuestPayout, DrillPayout, RoundPayout, AwayReport } from '../core/game';
import { NAME_MAX, challengeLink, cleanName, dayOf, roundOf, untilNext, type Ghost } from '../core/round';
import { COUNT_SITE, refused } from '../counts';
import { inviteLink, newRoom, questOf, raceOf, type RaceKind } from '../live/protocol';
import { liveOn, type LiveNow } from '../live/client';
import { masteryXpAt, skillXpAt } from '../core/game';
import type { DrillDef, DrillResult, QuestId, QuestResult, Resource, Settings, Sfx } from '../core/types';
import { RANK_NAMES } from '../core/types';
import { exportCode } from '../core/state';
import { fmt, mult, pct, time } from '../core/format';
import { HELPER, HELPERS } from '../content/helpers';
import { UPGRADE } from '../content/upgrades';
import { DRILLS } from '../content/drills';
import { COLLECTIBLES } from '../content/collectibles';
import { DRILL_UNLOCK, PERKS, QUEST_DEFS, RES_NAMES, SHED, SKILLS, TUNE, ZONES } from '../content/meta';
import { BOSSES } from '../content/bosses';
import { ACHIEVEMENTS, TODOS } from '../content/goals';
import { TARGETS, TARGET_STEPS } from '../content/targets';
import { GUN_LOOKS } from '../content/gun';
import { reveal } from '../content/reveal';
import { TIPS, gateProgress, nextUp, waiting, type GuideEntry } from '../content/guide';
import { GEAR, HELPER_ICONS, RES_ICONS, RIBBON, RIG_ICON, TWIG_ICON, TAB_ICONS, TARGET_ICONS, TICKET, TIN } from './icons';
import { View, h, svg } from './dom';

export interface Actions {
  startDrill(d: DrillDef): void;
  /** Something worth counting happened in the interface. */
  count(what: string): void;
  startQuest(id: QuestId, practice: boolean): void;
  /** Live races: looking for one goes on behind everything else. */
  live(): LiveNow;
  findRace(room: string | null, kind: RaceKind): void;
  /** Have it out with a boss that got away, now. */
  fightBoss(): void;
  stopRace(): void;
  answerRace(yes: boolean): void;
  settingsChanged(): void;
  /** The player's mouse goes to a dialog, and comes back after it if they were aiming. */
  lendMouse(): void;
  returnMouse(): void;
  /** Back to the yard: aim again. */
  takeMouse(): void;
  importSave(code: string): void;
  wipe(): void;
}
type Tab = keyof typeof TAB_ICONS;
const TABS: { id: Tab; name: string }[] = [
  { id: 'yard', name: 'Yard' }, { id: 'shop', name: 'Helpers' }, { id: 'drills', name: 'Drills' }, { id: 'quests', name: 'Quests' },
  { id: 'shed', name: 'Shed' }, { id: 'trip', name: 'Trip' }, { id: 'almanac', name: 'Almanac' },
];
const RES: Resource[] = ['fish', 'mulch', 'glow', 'chalk'];

export function createApp(root: HTMLElement, game: Game, sfx: Sfx, act: Actions) {
  const s = () => game.s;
  let tab: Tab = 'yard', amount: 1 | 10 | 100 | 0 = 1;

  let rv = reveal(game);
  const tabOpen = (t: Tab) => ({ yard: rv.shop, shop: rv.helpers, drills: rv.drills, quests: rv.quests, shed: rv.shed, trip: rv.trip, almanac: rv.almanac })[t];

  // ---------- Frame ----------
  const range = h('div.range'), quest = h('div.quest', { hidden: true });
  const toasts = h('div.toasts', { role: 'status', 'aria-live': 'polite' });
  const modalHost = h('div.modals');
  const tin = h('strong.tin-n');
  const ready = () => { const t = TODOS[s().todo]; return !t?.ready || t.ready(game); };
  const streakPlate = (v: View) => {
    const e = h('div.flow.streak', { title: 'Hits in a row. Each one pays more. A miss resets it.' }, h('span', null, 'Streak'),
      v.bar('b.bar', () => (game.streakMult() - 1) / game.mods().streak), v.text('strong', () => `${game.streak}`), v.text('span', () => `+${pct(game.streakMult() - 1)}`));
    v.watch(() => game.streakMult() - 1 >= game.mods().streak, (full) => { e.classList.toggle('full', full); });
    let was = 0;
    v.watch(() => String(game.streak), () => { if (game.streak < was && was >= 5 && !s().settings.reducedMotion) e.animate([{ translate: '-7px' }, { translate: '6px' }, { translate: '-4px' }, { translate: '0' }], 260); was = game.streak; });
    return e;
  };
  const hud = new View('div.hud', () => [s().buffs.map((b) => b.id).join(), s().todo, rv.rate, rv.flow, rv.todo && ready(), rv.next, game.mods().streak > 0, act.live().at === 'queue'].join('|'), (v) => {
    const todo = TODOS[s().todo];
    return [
      h('div.counter', null, svg(TIN), h('div', null, tin, rv.rate && v.text('span.rate', () => `${fmt(game.tps())} per second`))),
      rv.flow && h('div.flow', { title: 'Flow multiplies all tin. Keep hitting things to fill it.' },
        h('span', null, 'Flow'), v.bar('b.bar', () => s().flow), v.text('strong', () => mult(Math.round(game.flowMult() * 100) / 100))),
      game.mods().streak > 0 && streakPlate(v),
      ...s().buffs.map((b) => h('div.buff', null, h('span', null, `${b.name} ${mult(b.mult)}`), v.bar('b.bar', () => { const x = s().buffs.find((y) => y.id === b.id); return x ? x.left / x.total : 0; }), b.total > 600 && v.text('small', () => time(Math.ceil((s().buffs.find((y) => y.id === b.id)?.left ?? 0) / 60) * 60)))),
      act.live().at === 'queue' && h('div.flow.seek', null, h('i'), v.text('span', looking)),
      rv.todo && todo && ready() && h('div.todo', null, h('span', null, 'To do'), h('strong', null, todo.text), todo.at && v.bar('b.bar', () => { const [a, n] = todo.at!(game); return a / n; })),
      rv.next && v.block('div.next', () => nextUp(game)?.name ?? '', () => { const n = nextUp(game)!; return [h('span', null, `Next: ${n.name}`), v.bar('b.bar', () => nextUp(game)?.at ?? 1), v.text('small', () => { const m = nextUp(game); return m ? `${fmt(m.have)} of ${fmt(m.need)} tin` : ''; })]; }),
    ];
  });
  const gear = h('button.gear', { id: 'open-settings', 'aria-label': 'Settings', onclick: () => { sfx.play('click'); settings(); } }, svg(GEAR));
  // The way into the shop, and the quick-buy plate once it is earned.
  const keys = new View('div.keys', () => String(game.perk('quick')), (v) => {
    const left = () => (s().tin >= game.suggest().cost ? 1 : s().tin / game.suggest().cost);
    const what = () => { const o = game.suggest(); return o.kind === 'helper' ? `Hire ${o.name}` : o.kind === 'rig' ? (s().rig ? 'Improve your gun' : 'Get the popgun') : o.kind === 'target' ? `Level up ${o.name}` : o.name; };
    return [
      game.perk('quick') > 0 && lit(v, h('button.key.quick', { id: 'quick-buy', onclick: () => buy(game.buySuggested()) }, h('kbd', null, 'B'), h('div', null, v.text('span', what), v.bar('b.bar', left)), v.text('strong', () => fmt(game.suggest().cost))), () => left() >= 1),
      lit(v, h('button.key', { id: 'open-shop', onclick: () => { sfx.play('click'); openShop(); } }, h('kbd', null, 'E'), h('span', null, 'Shop')), () => game.canAfford()),
    ];
  });
  keys.el.hidden = true;
  /** What the search is up to, in a few words. */
  function looking(): string { const l = act.live(); return l.at !== 'queue' ? '' : !l.online && Date.now() - l.since > 4000 ? 'Reconnecting…' : `${l.room ? 'Waiting for your friend' : l.kind === 'quest' ? 'Looking for a quest race' : 'Looking for a race'} ${time((Date.now() - l.since) / 1000)}`; }
  const raceName = (kind: RaceKind, seed: number): string => { if (kind === 'quest') { const q = questOf(seed); return `${q.name}: ${q.blurb}`; } const d = raceOf(seed); return `${d.name}: ${d.round.twist.text}`; };
  const prize = (kind: RaceKind) => `${mult(kind === 'quest' ? TUNE.questerMult : TUNE.champMult)} tin for an hour`;
  /** Both sorts share a card. A quest race is free, and its boost is separate. */
  const wins = (kind: RaceKind) => (kind === 'quest' ? s().liveQuests : s().live);
  // Someone is there: this sits above everything, shop included, and F answers it without letting go of the mouse.
  const call = new View('div.call', () => { const l = act.live(); return l.at === 'found' ? `f${l.seed}${l.yes}` : l.at === 'race' && l.home ? 'home' : ''; }, (v) => {
    const l = act.live();
    if (l.at === 'race' && l.home) return [h('strong', null, `Waiting for ${l.foe} to finish`)];
    if (l.at !== 'found') return [];
    const what = raceName(l.kind, l.seed);
    if (l.yes) return [h('strong', null, `You’re in. Waiting for ${l.foe}`), h('span', null, what)];
    return [h('strong', null, `${l.foe} is up for a ${l.kind === 'quest' ? 'quest race' : 'race'}`), h('span', null, what), v.bar('b.bar', () => { const x = act.live(); return x.at === 'found' ? Math.max(0, (x.till - Date.now()) / 15_000) : 0; }),
      h('div', null, h('button.quiet', { id: 'race-no', onclick: () => act.answerRace(false) }, 'Skip'), h('button.go', { id: 'race-yes', onclick: () => act.answerRace(true) }, 'Race', h('kbd', null, 'F')))];
  });
  const promptEl = h('button.prompt', { id: 'prompt', hidden: true, onclick: () => usePrompt() });
  const fps = h('div.fps', { hidden: true });
  const stage = h('div.stage', null, range, hud.el, gear, keys.el, promptEl, toasts);

  const body = h('div.panel-body');
  const tabBtns = TABS.map((t) => h('button', { id: `tab-${t.id}`, role: 'tab', onclick: () => { sfx.play('click'); show(t.id); } }, svg(TAB_ICONS[t.id]), h('span', null, t.name)));
  const nav = h('nav.tabs', { role: 'tablist', 'aria-label': 'Sections' }, ...tabBtns);
  const purse = h('strong');
  const panel = h('section.panel', { role: 'dialog', 'aria-label': 'Shop', tabindex: '-1' },
    h('header', null, h('h1', null, 'Shop'), h('div.purse', null, svg(TIN), purse), h('button.quiet', { id: 'close-shop', onclick: () => { sfx.play('click'); closeShop(); } }, 'Back to the yard', h('kbd', null, 'E'))), nav, body);
  const shade = h('div.shop-shade', { hidden: true, onclick: (e: Event) => { if (e.target === shade) closeShop(); } }, panel);
  root.replaceChildren(stage, shade, quest, modalHost, call.el, fps);

  let rang = 0;
  const buy = (ok: boolean) => { const now = performance.now(); if (!ok || now - rang > 85) { rang = now; sfx.play(ok ? 'buy' : 'deny'); } if (ok) tick(); };
  // Shopping Spree: a button held down buys again and again, a little faster as it goes, and waits when the tin runs out.
  let spree: { id: string; next: number; n: number } | null = null, ate = 0;
  const HOLDS = /^(quick-buy|buy-|target-)/;
  const grab = (id: string) => { if (game.perk('hold') && HOLDS.test(id)) spree = { id, next: performance.now() + 380, n: 0 }; };
  const drop = () => { if (spree?.n) ate = performance.now() + 60; spree = null; };
  setInterval(() => {
    if (!spree || performance.now() < spree.next) return;
    const b = document.getElementById(spree.id);
    if (!b || !b.offsetParent || document.hidden) { spree = null; return; }
    if (!/\b(lit|can)\b/.test(b.className)) return;
    spree.n++; spree.next = performance.now() + Math.max(50, 130 - spree.n * 6); b.click();
  }, 25);
  root.addEventListener('pointerdown', (e) => { const b = (e.target as Element).closest?.('button'); if (b && !e.button) grab(b.id); });
  for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, drop);
  // Letting go is not one more buy, and a long press on a phone is not a menu.
  root.addEventListener('click', (e) => { if (e.isTrusted && performance.now() < ate && HOLDS.test((e.target as Element).closest?.('button')?.id ?? '')) { e.stopPropagation(); e.preventDefault(); } }, true);
  root.addEventListener('contextmenu', (e) => { if ((e.target as Element).closest?.('button')) e.preventDefault(); });
  const price = (v: View, get: () => string, can: () => boolean, onclick: () => void, id: string, label = '') => {
    const b = h('button.buy', { id, onclick }, label && h('small', null, label), v.text('span', get));
    v.watch(can, (c) => { b.classList.toggle('can', c); b.setAttribute('aria-disabled', String(!c)); });
    return b;
  };
  const lit = (v: View, el: HTMLElement, can: () => boolean) => { v.watch(can, (c) => { el.classList.toggle('lit', c); }); return el; };

  // ---------- Opening and closing ----------
  const shopOpen = () => !shade.hidden;
  function openShop(t: Tab = tab) {
    if (!rv.shop) return;
    act.lendMouse(); shade.hidden = false; show(tabOpen(t) ? t : 'yard'); panel.focus({ preventScroll: true });
  }
  function closeShop(aim = true) {
    if (!shopOpen()) return;
    shade.hidden = true; (document.activeElement as HTMLElement | null)?.blur();
    if (aim) act.takeMouse();
  }

  // ---------- Shop ----------
  const count = (id: string) => (amount === 0 ? Math.max(1, game.maxBuy(id)) : amount);
  const upgradeList = (v: View, gun: boolean) => {
    const ups = game.openUpgrades().filter((u) => (u.fx.t !== 'helper' && u.fx.t !== 'all') === gun).slice(0, 4);
    return ups.length ? [h('h2', null, 'Upgrades'), h('div.ups', null, ...ups.map((u) => lit(v, h('button.up', { id: `up-${u.id}`, onclick: () => buy(game.buyUpgrade(u.id)) },
      u.fx.t === 'helper' ? svg(HELPER_ICONS[u.fx.id], 'pic') : svg(u.fx.t === 'all' ? TIN : RIG_ICON, 'pic'),
      h('span', null, h('strong', null, u.name), h('span', null, u.blurb)), h('b', null, fmt(u.cost))), () => s().tin >= UPGRADE[u.id].cost)))] : [];
  };
  const shop = new View('div.view', () => [amount, rv.amounts, s().upgrades.length, game.openUpgrades().map((u) => u.id), HELPERS.map((_, i) => +game.helperVisible(i)).join('')].join('|'), (v) => {
    const next = HELPERS.find((_, i) => !game.helperVisible(i));
    return [
      ...upgradeList(v, false),
      h('div.head', null, h('h2', null, 'Helpers'), rv.amounts && h('div.seg', { role: 'group', 'aria-label': 'How many to buy' },
        ...([1, 10, 100, 0] as const).map((n) => h('button', { id: `amt-${n}`, 'aria-pressed': String(amount === n), onclick: () => { amount = n; sfx.play('click'); tick(); } }, n ? `${n}` : 'Max')))),
      ...HELPERS.filter((_, i) => game.helperVisible(i)).map((d) => {
        const can = () => s().tin >= game.helperCost(d.id, count(d.id));
        return lit(v, h('div.row', { title: d.blurb }, svg(HELPER_ICONS[d.id], 'pic'),
          h('div.info', null, h('strong', null, d.name),
            v.text('span', () => game.owned(d.id) ? `${fmt(game.helperRate(d.id) * game.owned(d.id))}/s, ${pct(game.helperRate(d.id) * game.owned(d.id) / (game.baseTps() || 1))} of the total` : d.blurb),
            v.bar('b.bar', () => { const n = game.nextMilestone(d.id); return n ? game.owned(d.id) / n : 1; }),
            v.text('small', () => { const n = game.nextMilestone(d.id); return n ? `Doubles at ${n}` : 'Fully doubled'; })),
          v.text('em', () => String(game.owned(d.id))),
          price(v, () => fmt(game.helperCost(d.id, count(d.id))), can, () => buy(game.buyHelper(d.id, count(d.id))), `buy-${d.id}`, amount === 1 ? 'Hire' : `Hire ${amount || 'max'}`)), can);
      }),
      next && rv.amounts && h('p.hint', null, `Someone new turns up at ${fmt(next.cost * 0.5)} tin.`),
    ];
  });

  // ---------- The boss ----------
  /** What is known about the boss here: how near it is, and a way to call it back after a defeat. */
  function bossCard(v: View) {
    const b = game.bossHere(), st = s().boss, met = !!st.beaten[b.id] || st.losses > 0, near = game.bossDue();
    if (!near && !met && s().runTin < b.at * 0.02) return false;
    const can = () => game.canCallBoss(), go = h('button.go', { id: 'boss-fight', onclick: () => { if (can()) act.fightBoss(); else sfx.play('deny'); } }, st.lost ? 'Fight it again' : 'Bring it on');
    v.watch(can, (c) => { go.setAttribute('aria-disabled', String(!c)); });
    return h('div.card.boss', null,
      h('p.kind', null, 'Boss'), h('div.card-top', null, h('strong', null, met || near ? b.name : 'Something big'), !!st.beaten[b.id] && h('em', null, `Beaten ${st.beaten[b.id]}`)),
      h('p', null, near || met ? b.line : 'It has heard about all this tin.'),
      h('div.facts', null, h('span', null, `A win pays ${pct(TUNE.bossRibbons)} more ribbons this trip${st.run ? ` (${st.run} so far)` : ''}`), !st.beaten[b.id] && h('span', null, `The first lifts all tin ${pct(TUNE.bossTrophy)}, for good`), st.loot >= 1 && h('span', null, `It has ${fmt(st.loot)} of your tin`)),
      near ? h('div.card-foot', null, v.text('span', () => (st.lost ? 'It got away' : st.rest > 0 ? `Back in ${time(st.rest)}` : 'It’s here. Go and aim.')), go)
        : v.bar('b.bar', () => gateProgress(s().runTin, b.at)));
  }

  // ---------- Yard: the popgun and what it shoots at ----------
  const yard = new View('div.view', () => [JSON.stringify([s().boss.beaten, s().boss.run, s().boss.lost, s().boss.loot]), s().zone, game.bossDue(), s().runTin >= game.bossHere().at * 0.02, rv.targets, game.gunLook(), JSON.stringify(s().targets), s().upgrades.length, game.openUpgrades().map((u) => u.id)].join('|'), (v) => {
    const look = game.gunNext(), from = GUN_LOOKS[game.gunLook()]!.at;
    return [
      lit(v, h('div.row', null, svg(s().rig ? RIG_ICON : TWIG_ICON, 'pic'),
        h('div.info', null, h('strong', null, game.gunName()), v.text('span', () => `Level ${s().rig}. A hit pays about ${fmt(game.shotValue())}. Next level: ${mult(Math.round(game.rigValue(s().rig + 1) / game.rigValue() * 10) / 10)} gun power`),
          look && v.bar('b.bar', () => (s().rig - from) / (look.at - from)), h('small', null, look ? `New look at level ${look.at}` : 'The grandest there is')),
        price(v, () => fmt(game.rigCost()), () => s().tin >= game.rigCost(), () => buy(game.buyRig()), 'buy-rig', s().rig ? 'Improve' : 'Swap it')), () => s().tin >= game.rigCost()),
      rv.targets && bossCard(v),
      ...upgradeList(v, true),
      rv.targets && h('h2', null, 'Targets'),
      ...(rv.targets ? TARGETS : []).filter((_, i) => game.targetVisible(i)).map((d) => {
        const l = game.target(d.id);
        if (!l) return h('div.card.locked', null, h('strong', null, 'A new enemy'), v.text('span', () => s().lifeTin >= d.open ? 'On its way. Go and aim.' : `Turns up at ${fmt(d.open)} tin earned`), v.bar('b.bar', () => gateProgress(s().lifeTin, d.open)));
        const next = game.targetNext(d.id), can = () => s().tin >= game.targetCost(d.id), base = TARGET_STEPS.filter((n) => n <= l).at(-1) ?? 1;
        return lit(v, h('div.row', { title: d.blurb }, svg(TARGET_ICONS[d.id], 'pic'),
          h('div.info', null, h('strong', null, d.name), h('span', null, `Level ${l}. Pays ${mult(Math.round(game.targetMult(d.id) * 100) / 100)}${l > 1 ? `, all tin +${pct(TUNE.targetAll * (l - 1))}` : ''}`),
            next && v.bar('b.bar', () => (l - base) / (next.at - base)), h('small', null, next ? `Level ${next.at}: ${next.brings}` : 'As many as the yard can hold')),
          price(v, () => fmt(game.targetCost(d.id)), can, () => buy(game.buyTarget(d.id)), `target-${d.id}`, 'Level up')), can);
      }),
    ];
  });

  // ---------- Drills ----------
  const rankDots = (r: number) => h('div.dots', { role: 'img', 'aria-label': `Rank ${RANK_NAMES[r]}` }, ...[1, 2, 3, 4, 5].map((i) => h(i <= r ? 'i.on' : 'i')));
  const spark = (xs: number[]) => {
    const e = h('div.spark', { role: 'img', 'aria-label': `Last ${xs.length} scores, latest ${xs.at(-1)}` }), top = Math.max(...xs, 1);
    e.append(...xs.slice(-20).map((x) => h('i', { style: `height:${Math.max(6, (x / top) * 100)}%` })));
    return e;
  };
  const today = () => dayOf(Date.now());
  /** Today's best run as a ghost, once there is one. */
  const mine = (day: number): Ghost | null => (s().daily.day === day && s().daily.trace.length ? { name: 'Your best', trace: s().daily.trace, self: true } : null);
  const num = (n: number) => Math.round(n).toLocaleString('en-US');
  const race = (day: number, ghost: Ghost | null) => { closeShop(false); act.startDrill(roundOf(day, ghost)); };
  function dailyCard(v: View) {
    const day = today(), d = roundOf(day), done = s().daily.day === day, r = s().rival;
    return h('div.card.daily', null,
      h('p.kind', null, `Today’s round, no. ${day}`),
      h('div.card-top', null, h('strong', null, d.name), h('em', null, done ? num(s().daily.best) : 'New')),
      h('p', null, d.blurb), h('p.twist', null, h('b', null, `${d.round.twist.name}. `), d.round.twist.text),
      h('div.facts', null, h('span', null, done ? `${s().daily.tries} ${s().daily.tries === 1 ? 'go' : 'goes'} so far` : 'First go pays a ticket and tin'), v.text('span', () => `Next in ${time(untilNext(Date.now()))}`), s().daily.days > 1 && h('span', null, `${s().daily.days} days played`)),
      h('div.card-foot', null, done ? h('button.quiet', { id: 'daily-send', onclick: () => share(day, s().daily.trace) }, 'Challenge a friend') : h('span', null, 'The same for everyone'),
        h('button.go', { id: 'daily-play', onclick: () => race(day, mine(day)) }, done ? 'Go again' : 'Play')),
      r && h('div.rival', null, h('span', null, h('b', null, r.name), ` got ${num(r.trace.at(-1)!)} in round ${r.day}${r.beaten ? '. You beat it.' : ''}`), h('button.quiet', { id: 'rival', onclick: () => race(r.day, r) }, 'Race')));
  }
  function liveCard(v: View, kind: RaceKind) {
    const l = act.live(), idle = l.at === 'off', q = kind === 'quest', id = q ? 'qlive' : 'live', free = () => q || entry(), book = wins(kind);
    const other = !idle && l.kind !== kind;
    return h('div.card.live', null,
      h('p.kind', null, q ? 'Live quest race' : 'Live race'),
      h('div.card-top', null, h('strong', null, 'You against someone, right now'), book.races > 0 && h('em', null, `${book.wins} of ${book.races} won`)),
      h('p', null, q ? `Half a minute of a surprise side quest, the same for both, on level terms. The winner gets ${prize(kind)}, on top of any other boost.` : `Thirty seconds, a surprise drill, the same targets for both. The winner gets ${prize(kind)}.`),
      h('div.facts', null, q ? h('span', null, 'Free, every time') : h('span', null, `Takes a ticket when it starts. You have ${s().tickets}`), h('span', null, 'Each win adds an hour')),
      other ? h('p.note', null, `You’re already looking for ${q ? 'a race' : 'a quest race'}. One at a time.`)
        : idle ? h('div.card-foot', null, h('button.quiet', { id: `${id}-invite`, onclick: () => free() && invite(kind) }, 'Invite a friend'), h('button.go', { id: `${id}-find`, onclick: () => free() && (sfx.play('click'), act.findRace(null, kind), tick()) }, 'Find a race'))
        : h('div.card-foot', null, v.text('span', () => looking() || 'Race on'), h('button.quiet', { id: `${id}-stop`, onclick: () => { act.stopRace(); tick(); } }, 'Stop looking')),
      !idle && !other && h('p.note', null, 'Carry on playing. We’ll call you when someone turns up.'));
  }
  function entry(): boolean { if (s().tickets > 0) return true; sfx.play('deny'); toast('No tickets', 'A live race takes one. They print every few minutes.'); return false; }
  const drills = new View('div.view', () => [act.live().at, act.live().kind, s().live.races, s().tickets, today(), s().daily.day, s().daily.tries, s().rival?.name, s().rival?.day, s().rival?.beaten].join() + DRILLS.map((d) => [+game.drillOpen(d.id), s().drills[d.id]?.plays ?? 0].join(':')).join() + s().xp.speed.toFixed(0).length, (v) => [
    dailyCard(v), liveOn() && liveCard(v, 'drill'),
    h('p.lead', null, 'Thirty seconds, one skill. Your best rank in each drill raises all tin by 6% a step, for good.'),
    // One locked drill at most: what is next, not everything that is missing.
    ...DRILLS.filter((d) => game.drillOpen(d.id) || d === DRILLS.find((x) => !game.drillOpen(x.id))).map((d) => {
      const r = s().drills[d.id];
      if (!game.drillOpen(d.id)) return h('div.card.locked', null, h('strong', null, d.name), h('span', null, `Opens at ${fmt(DRILL_UNLOCK[d.id])} tin earned`), v.bar('b.bar', () => gateProgress(s().lifeTin, DRILL_UNLOCK[d.id])));
      const nextT = r ? (d.thresholds as number[])[r.rank] : d.thresholds[0];
      return h('div.card', null,
        h('div.card-top', null, h('strong', null, d.name), rankDots(r?.rank ?? 0)),
        h('p', null, d.blurb),
        r && h('div.facts', null, h('span', null, 'Best ', h('b', null, String(Math.round(r.best)))), h('span', null, `${RANK_NAMES[r.rank]}${nextT ? `, ${RANK_NAMES[r.rank + 1]} at ${nextT}` : ''}`), !!r.bestReaction && d.id === 'quickdraw' && h('span', null, `Reaction ${r.bestReaction} ms`)),
        r && r.history.length > 1 && spark(r.history),
        h('div.card-foot', null,
          v.text('span', () => { const f = s().drills[d.id]?.fresh ?? 1; return f > 0.98 ? 'Full pay' : `Pays ${pct(f)}, rising`; }),
          h('button.go', { id: `drill-${d.id}`, onclick: () => { closeShop(false); act.startDrill(d); } }, 'Start')));
    }),
  ]);

  // ---------- Quests ----------
  const quests = new View('div.view', () => [act.live().at, act.live().kind, s().liveQuests.races, Math.floor(s().tickets), ...QUEST_DEFS.map((q) => [+game.questOpen(q.id), s().quests[q.id].plays].join(':'))].join(), (v) => [
    h('div.tickets', null, svg(TICKET), h('div', null, h('strong', null, `${s().tickets} ${s().tickets === 1 ? 'ticket' : 'tickets'}`),
      v.text('span', () => s().tickets >= game.ticketMax() ? 'Full. Go and play.' : `Next one in ${time(game.ticketEvery() - s().ticketT)}`))),
    liveOn() && liveCard(v, 'quest'),
    ...QUEST_DEFS.filter((q) => game.questOpen(q.id) || q === QUEST_DEFS.find((x) => !game.questOpen(x.id))).map((q) => {
      if (!game.questOpen(q.id)) return h('div.card.locked', null, h('strong', null, q.name), h('span', null, `Opens at ${fmt(q.unlock)} tin earned`), v.bar('b.bar', () => gateProgress(s().lifeTin, q.unlock)));
      const m = game.mastery(q.id), st = s().quests[q.id], has = s().tickets > 0;
      return h('div.card', null,
        h('div.card-top', null, svg(RES_ICONS[q.res], 'pic'), h('strong', null, q.name), h('em', null, `Lv ${m}`)),
        h('p', null, q.blurb),
        m < 20 && v.bar('b.bar', () => (st.xp - masteryXpAt(m)) / (masteryXpAt(m + 1) - masteryXpAt(m))),
        h('div.facts', null, st.plays > 0 && h('span', null, 'Best ', h('b', null, String(st.best))),
          h('span', null, m >= 5 ? `${q.keeper} bring in ${fmt(game.trickle(q.id))} ${RES_NAMES[q.res].toLowerCase()} an hour` : `Pays ${RES_NAMES[q.res].toLowerCase()} for the Shed`)),
        h('div.card-foot', null, h('button.quiet', { id: `practice-${q.id}`, onclick: () => { closeShop(false); act.startQuest(q.id, true); } }, 'Practise free'),
          h('button.go', { id: `quest-${q.id}`, 'aria-disabled': String(!has), onclick: () => has ? (closeShop(false), act.startQuest(q.id, false)) : (sfx.play('deny'), toast('No tickets', 'One prints every few minutes. Practice is free.')) }, 'Use a ticket')));
    }),
  ]);

  // ---------- Shed ----------
  const shed = new View('div.view', () => JSON.stringify(s().shed) + QUEST_DEFS.map((q) => +game.questOpen(q.id)).join(''), (v) => [
    h('div.res', null, ...RES.map((r) => h('div', { title: RES_NAMES[r] }, svg(RES_ICONS[r]), v.text('strong', () => fmt(Math.floor(s().res[r]))), h('span', null, RES_NAMES[r])))),
    h('p.lead', null, 'Built from side-quest hauls. Everything here survives a road trip.'),
    ...SHED.map((d) => {
      const lvl = game.shed(d.id), done = lvl >= d.max;
      return lit(v, h('div.row', null, h('div.info', null, h('strong', null, d.name), h('span', null, d.per)), h('em', null, String(lvl)),
        done ? h('span.max', null, 'Finished') : (() => {
          const b = h('button.buy.multi', { id: `shed-${d.id}`, onclick: () => buy(game.buyShed(d.id)) },
            ...Object.entries(game.shedCost(d.id)).map(([r, c]) => h('span', null, svg(RES_ICONS[r as Resource]), fmt(c!))));
          v.watch(() => game.canShed(d.id), (c) => { b.classList.toggle('can', c); b.setAttribute('aria-disabled', String(!c)); });
          return b;
        })()), () => !done && game.canShed(d.id));
    }),
  ]);

  // ---------- Trip ----------
  const trip = new View('div.view', () => [s().ribbons, s().ribbonsEver, JSON.stringify(s().perks), s().zone, game.ribbonGain() > 0].join('|'), (v) => {
    const go = h('button.go.big', { id: 'road-trip', onclick: confirmTrip }, 'Take a road trip');
    v.watch(() => game.ribbonGain() > 0, (c) => { go.setAttribute('aria-disabled', String(!c)); });
    return [
      h('div.trip', null, svg(RIBBON), h('div', null,
        v.text('strong', () => `${fmt(game.ribbonGain())} ${game.ribbonGain() === 1 ? 'ribbon' : 'ribbons'} waiting`),
        v.text('span', () => `Next at ${fmt(game.ribbonNextAt())} tin this trip. You have ${fmt(s().runTin)}.`))),
      h('p.lead', null, 'Sell the lot and start again somewhere better. You keep your aim, ranks, Shed, finds and ribbons. Every ribbon you ever win raises all tin, for good.'),
      go,
      h('div.head', null, h('h2', null, 'Perks'), h('span.purse', null, svg(RIBBON), `${fmt(s().ribbons)} to spend`)),
      ...PERKS.filter((p) => !p.after || game.perk(p.after)).map((p) => {
        const l = game.perk(p.id), done = l >= p.max, can = () => !done && s().ribbons >= game.perkCost(p.id);
        return lit(v, h('div.row', null, h('div.info', null, h('strong', null, p.name), h('span', null, p.per)), h('em', null, String(l)),
          done ? h('span.max', null, 'Finished') : price(v, () => fmt(game.perkCost(p.id)), can, () => buy(game.buyPerk(p.id)), `perk-${p.id}`, 'Ribbons')), can);
      }),
      h('h2', null, 'Locations'),
      ...ZONES.map((z) => {
        const open = game.zoneOpen(z.id), here = s().zone === z.id;
        return h(`div.card${open ? '' : '.locked'}`, null, h('div.card-top', null, h('strong', null, z.name), h('em', null, mult(z.mult))),
          open ? h('p', null, z.blurb) : h('span', null, `Opens at ${fmt(z.ribbons)} ribbons ever won`),
          open && h('div.card-foot', null, h('span', null, here ? 'You are here' : ''), !here && h('button.quiet', { id: `zone-${z.id}`, onclick: () => { game.setZone(z.id); sfx.play('whoosh'); tick(); } }, 'Move here')));
      }),
    ];
  });
  function confirmTrip() {
    const g = game.ribbonGain();
    if (g < 1) { sfx.play('deny'); return; }
    modal('Pack up and go?', [
      h('p', null, `You will win ${fmt(g)} blue ${g === 1 ? 'ribbon' : 'ribbons'}. Your tin, helpers, upgrades and gun stay behind.`),
      s().prestiges === 0 && h('p', null, 'The first trip is the big one: everything after it goes faster.'),
    ], [{ label: 'Stay a while' }, { label: `Go, for ${fmt(g)} ${g === 1 ? 'ribbon' : 'ribbons'}`, main: true, run: () => { game.prestige(); sfx.play('ribbon'); show('trip'); } }]);
  }

  // ---------- Almanac ----------
  const almanac = new View('div.view', () => [s().achievements.length, game.collected(), SKILLS.map((k) => game.level(k.id)), game.rankPoints(), JSON.stringify(s().boss.beaten), s().ribbonsEver, s().perks.word, s().zone].join('|'), (v) => [
    h('h2', null, 'Your aim'),
    ...SKILLS.map((k) => { const l = game.level(k.id); return h('div.skill', null, h('div', null, h('strong', null, `${k.name} ${l}`), h('span', null, k.effect)), v.bar('b.bar', () => (s().xp[k.id] - skillXpAt(l)) / (skillXpAt(l + 1) - skillXpAt(l)))); }),
    h('h2', null, 'Where your tin comes from'),
    h('div.sources', null, ...game.sources().map((x) => h('div', null, h('span', null, x.name), h('strong', null, mult(x.x))))),
    h('h2', null, 'Record book'),
    h('div.sources', null, ...([
      ['Accuracy', () => pct(s().stats.hits / Math.max(1, s().stats.shots), 1)], ['Targets hit', () => fmt(s().stats.hits)], ['Dead centres', () => fmt(s().stats.bulls)],
      ['Time on moving targets', () => time(s().stats.trackSec)], ['Golden barrels', () => fmt(s().stats.golden)], ['Balloons burst', () => fmt(s().stats.pops)], ['Coins', () => fmt(s().stats.coins)], ['Best tin per second', () => fmt(s().stats.bestTps)], ['Tin ever', () => fmt(s().lifeTin)], ['Time played', () => time(s().stats.playSec)],
    ] as [string, () => string][]).map(([n, f]) => h('div', null, h('span', null, n), v.text('strong', f)))),
    COLLECTIBLES.length > 0 && h('div.head', null, h('h2', null, 'Finds'), h('span', null, `${game.collected()} of ${COLLECTIBLES.length}`)),
    ...QUEST_DEFS.map((q) => {
      const all = COLLECTIBLES.filter((c) => c.quest === q.id);
      return all.length > 0 && h('div.finds', null, h('h3', null, q.name), ...all.map((c) => {
        const n = s().found[c.id] ?? 0;
        return h(`div.find.${c.rarity}${n ? '' : '.unknown'}`, null, h('strong', null, n ? c.name : 'Not found yet'), n > 1 && h('em', null, `x${n}`), h('span', null, n ? c.blurb : c.rarity[0].toUpperCase() + c.rarity.slice(1)));
      }));
    }),
    (game.trophies() > 0 || s().boss.losses > 0) && h('div.head', null, h('h2', null, 'Boss trophies'), h('span', null, `${game.trophies()} of ${BOSSES.length}, ${pct(TUNE.bossTrophy)} tin each`)),
    (game.trophies() > 0 || s().boss.losses > 0) && h('div.finds', null, ...BOSSES.map((b) => { const n = s().boss.beaten[b.id] ?? 0; return h(`div.find.legendary${n ? '' : '.unknown'}`, null, h('strong', null, n ? b.name : 'Not beaten yet'), n > 1 && h('em', null, `x${n}`), h('span', null, n ? b.beaten : ZONES.find((z) => z.id === b.zone)!.name)); })),
    h('div.head', null, h('h2', null, 'Achievements'), h('span', null, `${s().achievements.length} of ${ACHIEVEMENTS.length}, 1% each`)),
    h('div.achs', null, ...ACHIEVEMENTS.map((a) => h(s().achievements.includes(a.id) ? 'div.ach.got' : 'div.ach', null, h('strong', null, a.name), h('span', null, a.text)))),
  ]);

  const views: Record<Tab, View> = { shop, yard, drills, quests, shed, trip, almanac };
  function show(t: Tab) {
    tab = t; body.replaceChildren(views[t].el); body.scrollTop = 0;
    TABS.forEach((x, i) => { tabBtns[i].setAttribute('aria-selected', String(x.id === t)); if (x.id === t) tabBtns[i].classList.remove('news'); });
    views[t].update();
  }

  // ---------- Toasts and dialogs ----------
  function toast(title: string, text: string, kind = '', stay = 4000) {
    const e = h(`div.toast${kind && '.' + kind}`, null, h('strong', null, title), h('span', null, text));
    toasts.append(e);
    while (toasts.children.length > 3) toasts.firstElementChild!.remove();
    setTimeout(() => e.classList.add('out'), stay - 400); setTimeout(() => e.remove(), stay);
  }
  type Btn = { label: string; main?: boolean; run?: () => void };
  function modal(title: string, kids: (Node | string | false | null | undefined)[], btns: Btn[], cls = '') {
    const back = document.activeElement as HTMLElement | null;
    act.lendMouse();
    const close = () => { wrap.remove(); removeEventListener('keydown', key, true); back?.isConnected && back.focus({ preventScroll: true }); };
    const els = btns.map((b) => h(b.main ? 'button.go' : 'button.quiet', { onclick: () => { close(); sfx.play('click'); b.run?.(); if (!modalHost.childElementCount) act.returnMouse(); } }, b.label));
    const box = h(`div.modal${cls && '.' + cls}`, { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' }, h('h1', null, title), ...kids, h('div.btns', null, ...els));
    const wrap = h('div.shade', null, box);
    const key = (e: KeyboardEvent) => {
      if (!wrap.isConnected || modalHost.lastElementChild !== wrap) return;
      if (e.key === 'Escape') { e.stopPropagation(); close(); btns.find((b) => !b.main)?.run?.(); }
      if (cls === 'guide' && (e.key === 'f' || e.key === 'F' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); els[btns.findIndex((b) => b.main)].click(); return; }
      if (e.key === 'Tab') {
        const f = [...box.querySelectorAll<HTMLElement>('button,input,select,textarea')], i = f.indexOf(document.activeElement as HTMLElement);
        if (f.length) { e.preventDefault(); f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus(); }
      }
    };
    addEventListener('keydown', key, true);
    modalHost.append(wrap);
    // Not the main button: a player still clicking or holding space should not dismiss a result by accident.
    box.focus({ preventScroll: true });
    return close;
  }

  function drillResult(d: DrillDef, r: DrillResult, p: DrillPayout) {
    const up = p.rank > p.prevRank;
    sfx.play(up ? 'rankUp' : 'drillEnd');
    modal(d.name, [
      h('div.score', null, h('strong', null, String(Math.round(r.score))), h('span', null, up ? `New rank: ${RANK_NAMES[p.rank]}` : p.best ? 'New best' : `${RANK_NAMES[p.rank]} run. Best is ${Math.round(p.prevBest)}`)),
      rankDots(p.rank),
      p.nextAt !== null && h('p', null, `${Math.max(1, Math.round(p.nextAt - r.score))} more for ${RANK_NAMES[p.rank + 1]}.`),
      h('div.sources', null,
        h('div', null, h('span', null, d.skill === 'tracking' && d.id === 'balloon' ? 'Time on target' : 'Accuracy'), h('strong', null, pct(r.accuracy, 1))),
        h('div', null, h('span', null, 'Best streak'), h('strong', null, String(r.bestStreak))),
        r.reactionMs !== null && h('div', null, h('span', null, 'Median time to hit'), h('strong', null, `${Math.round(r.reactionMs)} ms`)),
        h('div', null, h('span', null, p.fresh < 0.98 ? `Pay, at ${pct(p.fresh)} freshness` : 'Pay'), h('strong', null, `+${fmt(p.tin)} tin`)),
        up && h('div', null, h('span', null, 'All tin, for good'), h('strong', null, `+${(p.rank - p.prevRank) * 6}%`))),
    ], [{ label: 'Run it again', run: () => act.startDrill(d) }, { label: 'Back to the yard', main: true }], up ? 'up' : '');
  }
  // ---------- The round of the day ----------
  function roundResult(d: DrillDef, r: DrillResult, p: RoundPayout) {
    const { day, ghost } = d.round!, friend = ghost && !ghost.self ? ghost : null, gap = ghost ? p.score - ghost.trace.at(-1)! : 0;
    sfx.play(p.won && friend ? 'rankUp' : 'drillEnd');
    if (prompt?.id.startsWith('daily-')) { prompt = null; shown = ''; promptEl.hidden = true; } // it has just been played
    const line = friend ? (gap > 0 ? `You beat ${friend.name} by ${num(gap)}` : gap < 0 ? `${friend.name} wins by ${num(-gap)}` : `A dead heat with ${friend.name}`) : p.best && p.prevBest ? `New best, up ${num(p.score - p.prevBest)}` : p.prevBest ? `${RANK_NAMES[p.rank]} run. Best today is ${num(p.prevBest)}` : `${RANK_NAMES[p.rank]} run`;
    modal(`Round ${day}: ${d.name}`, [
      h('div.score', null, h('strong', null, num(p.score)), h('span', null, line)), rankDots(p.rank),
      p.nextAt !== null && h('p', null, `${num(Math.max(1, p.nextAt - p.score))} more for ${RANK_NAMES[p.rank + 1]}.`),
      h('div.sources', null,
        h('div', null, h('span', null, d.id === 'balloon' ? 'Time on target' : 'Accuracy'), h('strong', null, pct(r.accuracy, 1))),
        h('div', null, h('span', null, 'Best streak'), h('strong', null, String(r.bestStreak))),
        p.ticket && h('div', null, h('span', null, 'First go today'), h('strong', null, `+1 ticket, +${fmt(p.tin)} tin`))),
      h('div.btns.left', null, h('button.quiet', { onclick: () => share(day, r.trace ?? []) }, friend ? `Send it back to ${friend.name}` : 'Challenge a friend')),
    ], [{ label: 'Run it again', run: () => race(day, friend ?? mine(day)) }, { label: 'Back to the yard', main: true }], p.won && friend ? 'up' : '');
  }
  function share(day: number, trace: number[]) {
    if (!trace.length) return;
    const d = roundOf(day), score = num(trace.at(-1)!), note = h('p.note', { role: 'status' });
    const name = h('input', { id: 'my-name', type: 'text', maxlength: NAME_MAX, value: s().name, placeholder: 'Your name', autocomplete: 'nickname', spellcheck: 'false', oninput: () => { s().name = cleanName((name as HTMLInputElement).value); text.value = words(); note.textContent = ''; } });
    const link = () => challengeLink(location.href, { day, ghost: { name: s().name || 'A friend', trace } });
    const words = () => `I got ${score} in PLINK round ${day} (${d.name}, ${d.round.twist.name}). Race me:\n${link()}`;
    const text = h('textarea', { id: 'challenge-text', rows: '5', readonly: true, 'aria-label': 'Your challenge' }) as HTMLTextAreaElement; text.value = words();
    const copy = () => { text.select(); navigator.clipboard?.writeText(text.value).then(() => { note.textContent = 'Copied. Paste it to a friend.'; }, () => { note.textContent = 'Copy it from the box.'; }); act.count('challenge-sent'); };
    const send = () => { navigator.share!({ text: text.value }).then(() => act.count('challenge-sent'), () => { /* changed their mind */ }); };
    modal('Challenge a friend', [
      h('p', null, `They play the same round and race your ${score}, second by second.`),
      h('label.field.wide', { for: 'my-name' }, h('span', null, 'Your name'), name), text,
      h('div.btns.left', null, h('button.go', { id: 'copy-challenge', onclick: copy }, 'Copy'), typeof navigator.share === 'function' && h('button.quiet', { onclick: send }, 'Send with…')), note,
      h('p.note', null, 'Your name and score travel inside the link. They are not stored anywhere else.'),
    ], [{ label: 'Done' }], 'settings');
  }
  function invite(kind: RaceKind) {
    const room = newRoom(), text = h('textarea', { id: 'invite-text', rows: '3', readonly: true, 'aria-label': 'Your invite' }) as HTMLTextAreaElement, note = h('p.note', { role: 'status' });
    text.value = `Race me live in PLINK, right now:\n${inviteLink(location.href, room, kind)}`;
    const name = h('input', { id: 'my-name', type: 'text', maxlength: NAME_MAX, value: s().name, placeholder: 'Your name', autocomplete: 'nickname', spellcheck: 'false', oninput: () => { s().name = cleanName((name as HTMLInputElement).value); } });
    const wait = () => { act.findRace(room, kind); act.count('live-invite'); tick(); }; // a quick friend must not find the room empty
    const copy = () => { text.select(); navigator.clipboard?.writeText(text.value).then(() => { note.textContent = 'Copied. Paste it to a friend.'; }, () => { note.textContent = 'Copy it from the box.'; }); wait(); };
    modal('Invite a friend', [
      h('p', null, 'Send this, then carry on playing. We’ll call you as soon as they open it.'),
      h('label.field.wide', { for: 'my-name' }, h('span', null, 'Your name'), name), text,
      h('div.btns.left', null, h('button.go', { id: 'copy-invite', onclick: copy }, 'Copy'), typeof navigator.share === 'function' && h('button.quiet', { onclick: () => { navigator.share!({ text: text.value }).then(wait, () => { /* changed their mind */ }); } }, 'Send with…')), note,
      h('p.note', null, 'Keep the game open: the link works while you are here. Your friend sees your name and score, and neither is kept.'),
    ], [{ label: 'Cancel', run: () => { act.stopRace(); tick(); } }, { label: 'Wait for them', main: true, run: () => { act.findRace(room, kind); tick(); } }], 'settings');
  }
  /** A friend's live invite. */
  function invited(room: string, kind: RaceKind) {
    const q = kind === 'quest';
    modal(q ? 'A friend wants a quest race' : 'A friend wants a live race', [
      h('p', null, q ? 'Half a minute of a surprise side quest, the same for both of you.' : 'Thirty seconds, a surprise drill, and the same targets for both of you at the same moment.'),
      h('div.gain', null, h('span', null, 'The winner gets'), h('strong', null, prize(kind))), h('p', null, q ? 'It’s free.' : 'It takes one ticket.'),
    ], [{ label: 'Not now' }, { label: 'I’m in', main: true, run: () => { if (q || entry()) { act.findRace(room, kind); tick(); } } }]);
  }
  function raceResult(r: { you: number; them: number; won: boolean | null; left: boolean; foe: string; room: string | null; kind: RaceKind }, tin: number) {
    const q = r.kind === 'quest', left = s().buffs.find((b) => b.id === (q ? 'quester' : 'champ'))?.left ?? 0;
    sfx.play(r.won ? 'rankUp' : 'drillEnd');
    modal(r.won ? `You beat ${r.foe}` : r.won === null ? 'Dead heat' : `${r.foe} wins`, [
      h('div.score', null, h('strong', null, num(r.you)), h('span', null, r.left ? `${r.foe} left before the end` : r.won === null ? `Exactly the same as ${r.foe}` : `${num(Math.abs(r.you - r.them))} ${r.won ? 'ahead' : 'behind'}`)),
      h('div.sources', null, h('div', null, h('span', null, r.foe), h('strong', null, num(r.them))),
        h('div', null, h('span', null, r.won ? 'Your prize' : r.won === null && !q ? 'Your ticket' : 'For your trouble'), h('strong', null, r.won ? prize(r.kind) : r.won === null && !q ? 'Back in your pocket' : `+${fmt(tin)} tin`)),
        r.won && left > TUNE.champSec + 60 && h('div', null, h('span', null, 'Boost left'), h('strong', null, time(Math.round(left / 60) * 60)))),
    ], [{ label: r.room ? 'Race again' : 'Find another', run: () => { if (q || entry()) { act.findRace(r.room, r.kind); tick(); } } }, { label: 'Back to the yard', main: true }], r.won ? 'up' : '');
  }
  /** Someone followed a friend's link. It works from the very first second, before there is even a yard. */
  function challenged(day: number, ghost: Ghost) {
    const d = roundOf(day, ghost);
    modal(`${ghost.name} wants a race`, [
      h('div.score', null, h('strong', null, num(ghost.trace.at(-1)!)), h('span', null, 'to beat, in one minute')),
      h('div.gain', null, h('span', null, d.name), h('strong', null, d.blurb)), h('p', null, `${d.round.twist.name}: ${d.round.twist.text}`),
    ], [{ label: 'Later' }, { label: `Race ${ghost.name}`, main: true, run: () => race(day, ghost) }]);
  }
  function questResult(id: QuestId, r: QuestResult, p: QuestPayout | null) {
    const q = QUEST_DEFS.find((x) => x.id === id)!;
    sfx.play(p && p.levelAfter > p.levelBefore ? 'rankUp' : 'drillEnd');
    modal(q.name, [
      h('div.score', null, h('strong', null, String(Math.round(r.score))), h('span', null, r.headline)),
      h('div.sources', null, ...r.stats.map((x) => h('div', null, h('span', null, x.label), h('strong', null, x.value))),
        p && h('div', null, h('span', null, RES_NAMES[p.res]), h('strong', null, `+${fmt(p.amount)}`)),
        p && h('div', null, h('span', null, 'Tin'), h('strong', null, `+${fmt(p.tin)}`)),
        p && p.levelAfter > p.levelBefore && h('div', null, h('span', null, 'Mastery'), h('strong', null, `Level ${p.levelAfter}`))),
      ...(p?.newFinds ?? []).map((f) => { const c = COLLECTIBLES.find((x) => x.id === f)!; return h(`div.find.${c.rarity}`, null, h('strong', null, `New: ${c.name}`), h('span', null, c.blurb)); }),
      !p && h('p', null, 'That was practice, so no loot. Use a ticket to keep what you find.'),
    ], [{ label: 'Practise again', run: () => act.startQuest(id, true) }, { label: 'Back to the yard', main: true, run: () => { if (p && p.amount > 0 && s().quests[id].plays <= 1) openTab('shed'); } }]);
  }
  function away(r: AwayReport) {
    if (r.tin < 1) return;
    const res = Object.entries(r.res).filter(([, n]) => n! >= 1);
    modal('While you were out', [
      h('div.score', null, h('strong', null, `+${fmt(r.tin)}`), h('span', null, 'tin')),
      h('p', null, `You were gone ${time(r.seconds)}. The helpers worked ${r.counted < r.seconds ? `the first ${time(r.counted)} of it` : 'the whole time'} at ${pct(game.awayRate())} pace.`),
      res.length > 0 && h('div.sources', null, ...res.map(([k, n]) => h('div', null, h('span', null, RES_NAMES[k as Resource]), h('strong', null, `+${fmt(Math.floor(n!))}`)))),
    ], [{ label: 'Good work, everyone', main: true }]);
  }

  // ---------- Settings ----------
  function settings() {
    const st = s().settings, changed = () => act.settingsChanged();
    const slider = (id: string, label: string, min: number, max: number, step: number, get: () => number, set: (n: number) => void, show2: (n: number) => string) => {
      const out = h('output', null, show2(get()));
      return h('label.field', { for: id }, h('span', null, label), h('input', { id, type: 'range', min, max, step, value: get(), oninput: (e: Event) => { set(+(e.target as HTMLInputElement).value); out.textContent = show2(get()); changed(); } }), out);
    };
    const pick = <T extends string>(id: string, label: string, opts: [T, string][], get: () => T, set: (t: T) => void) => {
      const bs = opts.map(([k, n]) => h('button', { id: `${id}-${k}`, 'aria-pressed': String(get() === k), onclick: () => { set(k); bs.forEach((b, i) => b.setAttribute('aria-pressed', String(opts[i][0] === k))); sfx.play('click'); changed(); } }, n));
      return h('div.field', null, h('span', null, label), h('div.seg', { role: 'group', 'aria-label': label }, ...bs));
    };
    const code = h('textarea', { id: 'save-code', rows: '3', spellcheck: 'false', 'aria-label': 'Save code', placeholder: 'Paste a save code here' }) as HTMLTextAreaElement;
    const note = h('p.note', { role: 'status' });
    let sure = false;
    const wipe = h('button.quiet.danger', { id: 'wipe', onclick: () => { if (!sure) { sure = true; wipe.textContent = 'Really erase everything?'; return; } act.wipe(); } }, 'Erase save');
    modal('Settings', [
      slider('set-vol', 'Volume', 0, 1, 0.05, () => st.master, (n) => { st.master = n; }, (n) => pct(n)),
      pick('set-aim', 'Aiming', [['fps', 'First person'], ['cursor', 'Cursor']], () => st.aimMode, (m) => { st.aimMode = m; }),
      h('p.note', null, 'First person locks your mouse and turns the camera, like a shooter. Click the yard to aim. E opens and closes the shop.'),
      slider('set-sens', 'Sensitivity', 0.005, 0.2, 0.001, () => st.sensitivity, (n) => { st.sensitivity = n; }, (n) => n.toFixed(3)),
      slider('set-fov', 'Field of view', 70, 110, 1, () => st.fov, (n) => { st.fov = n; }, (n) => `${n}°`),
      pick('set-cross', 'Crosshair', [['cross', 'Cross'], ['dot', 'Dot'], ['circle', 'Circle']], () => st.crosshair.style, (c) => { st.crosshair.style = c; }),
      slider('set-csize', 'Crosshair size', 3, 24, 1, () => st.crosshair.size, (n) => { st.crosshair.size = n; }, String),
      h('label.field', { for: 'set-ccol' }, h('span', null, 'Crosshair colour'), h('input', { id: 'set-ccol', type: 'color', value: st.crosshair.color, oninput: (e: Event) => { st.crosshair.color = (e.target as HTMLInputElement).value; changed(); } })),
      pick('set-q', 'Graphics', [['high', 'High'], ['low', 'Low']], () => st.quality, (q) => { st.quality = q; }),
      pick('set-m', 'Motion', [['full', 'Full'], ['less', 'Reduced']], () => (st.reducedMotion ? 'less' : 'full'), (m) => { st.reducedMotion = m === 'less'; }),
      pick('set-fps', 'Frame rate', [['off', 'Hidden'], ['on', 'Shown']], () => (st.showFps ? 'on' : 'off'), (m) => { st.showFps = m === 'on'; }),
      pick<Settings['notation']>('set-n', 'Numbers', [['suffix', '1.23M'], ['scientific', '1.23e6']], () => st.notation, (n) => { st.notation = n; }),
      COUNT_SITE !== '' && pick('set-counts', 'Play counts', [['on', 'Shared'], ['off', 'Off']], () => (st.counts ? 'on' : 'off'), (m) => { st.counts = m === 'on'; }),
      COUNT_SITE !== '' && h('p.note', null, 'Adds you to anonymous totals, such as how many people reach their first drill, so we know what to improve. It notes your browser, screen width, rough location and the site you came from. No cookies, no names, nothing that follows you.' + (refused() ? ' Your browser asks sites not to track you, so nothing is sent either way.' : '')),
      h('h2', null, 'Your save'), code,
      h('div.btns.left', null,
        h('button.quiet', { id: 'export', onclick: () => { code.value = exportCode(s()); code.select(); navigator.clipboard?.writeText(code.value).then(() => { note.textContent = 'Copied. Keep it somewhere safe.'; }, () => { note.textContent = 'Here it is. Copy it from the box.'; }); } }, 'Copy save code'),
        h('button.quiet', { id: 'import', onclick: () => { try { act.importSave(code.value); } catch { note.textContent = 'That is not a PLINK save code. Check that you copied all of it.'; } } }, 'Load code'), wipe),
      note,
    ], [{ label: 'Done', main: true }], 'settings');
  }

  // ---------- Quest frame ----------
  function openQuest(id: QuestId, onLeave: () => void): HTMLElement {
    const host = h('div.quest-host'), q = QUEST_DEFS.find((x) => x.id === id)!;
    quest.replaceChildren(h('header', null, h('strong', null, q.name), h('button.quiet', { id: 'leave-quest', onclick: onLeave }, 'Leave')), host);
    quest.hidden = false;
    return host;
  }
  const closeQuest = () => { quest.hidden = true; quest.replaceChildren(); };

  const news = (t: Tab) => { if (tab !== t || !shopOpen()) tabBtns[TABS.findIndex((x) => x.id === t)].classList.add('news'); };
  const seen = new Set<string>(); let primed = false;
  function unlocks() {
    const check = (key: string, open: boolean, t: Tab, title = '', text = '') => {
      if (!open || seen.has(key)) return;
      seen.add(key);
      if (primed) { news(t); sfx.play('unlock'); if (title) toast(title, text, 'unlock'); }
    };
    for (const d of DRILLS) check(d.id, game.drillOpen(d.id), 'drills');
    for (const q of QUEST_DEFS) check(q.id, game.questOpen(q.id), 'quests');
    check('trip', game.ribbonGain() > 0, 'trip');
    check('helpers', rv.helpers, 'shop');
    for (const d of TARGETS.slice(1)) check(`target-${d.id}`, game.target(d.id) > 0, 'yard');
    primed = true;
  }

  game.on((e: GameEvent) => {
    if (e.t === 'achievement' && rv.almanac) { toast(e.name, e.text, 'medal'); sfx.play('unlock'); }
    if (e.t === 'todo' && rv.todo) { toast('Done', `${e.text}. ${e.reward}`, 'done'); sfx.play('unlock'); }
    if (e.t === 'target' && e.brings) { toast(`${TARGETS.find((d) => d.id === e.id)!.name}, level ${e.level}`, `Brings ${e.brings}.`, 'unlock'); sfx.play('unlock'); }
    if (e.t === 'gun') toast(e.name, s().rig === 1 ? 'Much better than a twig.' : 'Your gun has a new look.', 'unlock');
    if (e.t === 'level' && rv.almanac) toast(`${SKILLS.find((k) => k.id === e.skill)!.name} ${e.level}`, SKILLS.find((k) => k.id === e.skill)!.effect);
    if (e.t === 'milestone') toast(`${e.count} ${HELPER[e.id].plural.toLowerCase()}`, 'Their output doubled.');
  });

  // ---------- Guide ----------
  type Prompt = { id: string; kind: 'new' | 'idea' | 'tip'; title: string; text: string; run?: () => void };
  let prompt: Prompt | null = null, promptTill = 0, ideaAfter = 90, shown = '';
  let guideAt = 0;
  const snooze: Record<string, number> = {};
  const clock = () => s().stats.playSec;

  function openGuide(e: GuideEntry) {
    if (!s().seen.includes(e.id)) s().seen.push(e.id);
    const free = e.go.t === 'quest' && s().tickets < 1;
    modal(e.title, [
      h('p.kind', null, e.kind), ...e.lines(game).map((l) => h('p', null, l)),
      h('div.gain', null, h('span', null, 'What you get'), h('strong', null, e.gain)),
    ], [{ label: 'Later' }, {
      label: free ? 'Practise free' : e.button, main: true, run: () => {
        closeShop(false);
        if (e.go.t === 'drill') { const id = e.go.id; act.startDrill(DRILLS.find((d) => d.id === id)!); }
        else if (e.go.t === 'quest') act.startQuest(e.go.id, free);
        else openTab(e.go.id);
      },
    }], 'guide');
  }
  const openTab = (t: Tab) => { layout(); openShop(t); };

  /** Gentle reminders of things already explained, one at a time and well apart. */
  function idea(): Prompt | null {
    const fresh = DRILLS.filter((d) => s().drills[d.id] && s().drills[d.id]!.fresh > 0.98 && s().drills[d.id]!.rank < 5).sort((a, b) => s().drills[a.id]!.rank - s().drills[b.id]!.rank)[0];
    const q = QUEST_DEFS.filter((x) => s().quests[x.id].plays > 0).sort((a, b) => s().quests[a.id].plays - s().quests[b.id].plays)[0];
    const gain = game.ribbonGain(), day = today(), all: (Prompt | false | undefined)[] = [
      rv.drills && s().daily.day !== day && { id: `daily-${day}`, kind: 'idea', title: 'Today’s round is up', text: `${roundOf(day).name}, for a ticket`, run: () => race(day, null) },
      s().prestiges > 0 && gain >= Math.max(5, s().ribbonsEver * 0.4) && { id: 'trip', kind: 'idea', title: 'Time for a road trip?', text: `It would win ${fmt(gain)} ribbons`, run: () => openTab('trip') },
      q && s().tickets >= game.ticketMax() && { id: 'ticket', kind: 'idea', title: 'Your tickets are full', text: `Play ${q.name}`, run: () => act.startQuest(q.id, false) },
      SHED.some((d) => game.canShed(d.id)) && Object.keys(s().shed).length > 0 && { id: 'shed', kind: 'idea', title: 'You can build in the Shed', text: 'Open it', run: () => openTab('shed') },
      fresh && { id: 'drill', kind: 'idea', title: `${fresh.name} is at full pay`, text: `Beat ${Math.round(s().drills[fresh.id]!.best)}`, run: () => act.startDrill(fresh) },
    ];
    return all.find((x): x is Prompt => !!x && (snooze[x.id] ?? 0) < clock()) ?? null;
  }
  function guide() {
    const t = clock(), gone = t - guideAt;
    guideAt = t;
    if (modalHost.childElementCount || shopOpen()) { promptTill += gone; return; } // time behind a dialog does not count
    if (prompt && prompt.kind !== 'new' && t > promptTill) prompt = null;
    if (prompt?.kind === 'tip' && TIPS.some((x) => x.id === prompt!.id && !x.when(game))) prompt = null; // done already: no need to keep saying it
    const wait = waiting(game);
    if (s().stats.hits < 3 && game.target('can')) { prompt = { id: 'start', kind: 'tip', title: 'Shoot the cans', text: '' }; promptTill = t + 1; }
    if (!prompt || prompt.kind === 'new') {
      const tip = TIPS.find((x) => !s().seen.includes(x.id) && x.when(game));
      if (tip) { s().seen.push(tip.id); prompt = { id: tip.id, kind: 'tip', title: tip.text(game), text: '' }; promptTill = t + 9; }
      else if (wait[0]) prompt = { id: wait[0].id, kind: 'new', title: `${wait[0].kind}: ${wait[0].title}`, text: wait.length > 1 ? `and ${wait.length - 1} more to see` : 'See how it works', run: () => openGuide(wait[0]) };
      else {
        prompt = null;
        const i = t > ideaAfter ? idea() : null;
        if (i) { prompt = i; promptTill = t + 25; snooze[i.id] = t + 600; ideaAfter = t + 180; }
      }
    } else if (prompt.kind === 'idea' && wait[0]) prompt = null;
    const key = prompt ? `${prompt.id}|${prompt.title}|${prompt.text}` : '';
    if (key === shown) return;
    shown = key; promptEl.hidden = !prompt;
    if (!prompt) return;
    promptEl.className = `prompt ${prompt.kind}${shopOpen() ? ' under' : ''}`;
    promptEl.replaceChildren(...[prompt.run && h('kbd', null, 'F'), h('div', null, h('strong', null, prompt.title), prompt.text && h('span', null, prompt.text))].filter((x): x is HTMLElement => !!x));
  }
  /** Straight after a fight. A defeat offers a rematch while it still stings. */
  function bossOver(won: boolean | null) {
    layout();
    if (won !== false) return;
    prompt = { id: 'boss', kind: 'idea', title: `${game.bossHere().name} is gloating`, text: 'Fight it again', run: () => act.fightBoss() }; promptTill = clock() + 30; ideaAfter = Math.max(ideaAfter, clock() + 60);
  }
  function usePrompt() {
    const p = prompt;
    if (!p?.run) return;
    prompt = null; sfx.play('click'); p.run(); guide();
  }

  // ---------- Frame rate ----------
  let frames = 0, since = performance.now();
  function countFrame() {
    frames++;
    const now = performance.now(), on = s().settings.showFps;
    if (fps.hidden === on) fps.hidden = !on;
    if (now - since < 500) return;
    if (on) fps.textContent = `${Math.round(frames * 1000 / (now - since))} fps`;
    frames = 0; since = now;
  }

  function layout() {
    rv = reveal(game);
    const open = TABS.filter((x) => tabOpen(x.id)).length;
    nav.hidden = open < 2;
    TABS.forEach((x, i) => { tabBtns[i]!.hidden = !tabOpen(x.id); });
    keys.el.hidden = !rv.shop || shopOpen();
    promptEl.classList.toggle('under', shopOpen());
    if (shopOpen()) purse.textContent = fmt(Math.floor(s().tin));
    keys.el.classList.toggle('news', tabBtns.some((b) => !b.hidden && b.classList.contains('news')));
  }
  function tick() { layout(); hud.update(); call.update(); call.el.hidden = !call.el.childElementCount; root.classList.toggle('calling', !call.el.hidden); if (!keys.el.hidden) keys.update(); if (shopOpen()) views[tab].update(); unlocks(); guide(); }
  show('yard'); tick();
  return {
    range, tick, toast, bossOver, invited, raceResult, drillResult, roundResult, challenged, questResult, away, openQuest, closeQuest, show,
    frame() { const t = fmt(Math.floor(s().tin)); if (tin.textContent !== t) tin.textContent = t; countFrame(); },
    focus(on: boolean) { if (on) closeShop(false); root.classList.toggle('focus', on); },
    /** Aiming and shopping exclude each other: whoever takes the mouse closes the other. */
    locked(on: boolean) { if (on) closeShop(false); },
    shopOpen, openShop, closeShop,
    canShop: () => rv.shop,
    tabOpen,
    usePrompt,
    quickBuy() { if (!game.perk('quick')) return; buy(game.buySuggested()); grab('quick-buy'); },
    quickDone: drop,
    dialogOpen: () => modalHost.childElementCount > 0,
    closeDialogs() { modalHost.replaceChildren(); },
  };
}
export type App = ReturnType<typeof createApp>;
