# PLINK: design

**Pitch.** You start alone in a sunny backyard, plinking tin cans off a fence. You end with a moon base of
garden gnomes on autocannons. Helpers earn while you rest; your own aim permanently multiplies what they earn.

**Pillars**
1. *Aim matters to the idle.* Every active thing you do raises a permanent or timed multiplier. Nothing is a chore.
2. *Always a next thing within a minute.* To-do list, milestones, freshness, tickets, golden cans.
3. *It feels great to hit things.* Plink sound climbs with combo; cans crumple and fly; the crosshair never lags.
4. *Warm and funny, never military.* No people as targets, no gore. Tin, water, balloons, ducks made of wood.

## Loops
- **Seconds:** shoot cans (speed), bullseyes (precision), balloons (tracking). Hits give tin and fill **Flow**,
  which multiplies ALL production. Flow drains when you stop.
- **Minutes:** buy helpers and upgrades. Run 30 s **drills** for a payout and a rank. Rank is permanent production.
  Each run makes that drill less *fresh*, so rotate.
- **Tens of minutes:** spend a **ticket** on a side quest: fishing, leaf blowing, firefly catching, darts. They give
  resources for the **Shed** (permanent upgrades), collectibles, and skill XP.
- **Hours:** **Road trip** (prestige): sell up for **Blue Ribbons**, buy perks, move to a better location.

| Skill | Trained by | Permanent effect |
|---|---|---|
| Speed | cans, Six Pack, Quick Draw, fireflies | helpers earn more |
| Precision | bullseyes, Bottle Caps, darts | your shots pay more, crit chance |
| Tracking | balloons, ducks, fishing, leaves | Flow goes higher and lasts longer, better offline pay |

## First person and the guide
First person is the default (cursor on touch, or where the page may not capture the mouse). Captured, the player cannot
reach the panel, so whatever the panel offers must also be reachable from the keyboard:
- **E** swaps between aiming and the panel. **F** opens the prompt. **1-7** open a tab. **B** buys what `Game.suggest()`
  names, but only with the Quick Hands perk: before a first road trip, choosing what to buy is the game.
- One prompt at a time, in this order: a short tip (once), something new (waits until opened), an idea (rare, times out).
- Each drill, side quest, the Shed and the trip has one card in `src/content/guide.ts`: what it is, how it plays, what you get.
- The "Next" plate shows progress to the next unlock on a log scale. Dialogs borrow the mouse and give it back.

## The first minutes
A new game is an empty yard. The cans make their entrance a moment after the player starts to aim, and the counter is all
there is on screen. `src/content/reveal.ts` brings in each other part when it first matters, and nothing disappears again.
The shop is a panel in the middle, shown only when opened (E). It starts with the popgun, then the targets; helpers come
once the bullseyes have arrived. Aim for one new thing about every two minutes.

## Yard targets
The entrance has its own score (`src/audio/boss.ts`), cued by the picture and a key higher for each new enemy.
One long klaxon opens it. The big hit waits for the picture: the can and the golden barrel fall through near silence and smash
as they land (`LANDS` in `src/range/show.ts`); the others are hit the moment they appear. `src/audio/lab/index.html` plays them all.
They arrive by lifetime tin (`src/content/targets.ts`), each with a NEW ENEMY entrance, and only while the player is
aiming (`arrivals` in `src/main.ts`). Levels are bought: pay per hit rises quickly and levels off, every level lifts all
tin a little (so shooting never outgrows the helpers), and levels 2, 4, 7 and 11 bring more of them.
Yard levels are few and big, for targets and the popgun alike: each one should be noticed. Helpers are the many small buys.
A road trip keeps the targets and resets their levels.
1. **Cans** are the steady income. 2. **Bullseyes** pay for precision.
3. **The balloon**: hold fire until it gives, and it squeals off into the distance. Flow fills, and Tailwind lifts all tin for a few seconds.
4. **The golden barrel** is the rare big boost: quick, and full of maple syrup, which goes everywhere.
5. **Coins** are a chase: each hit pays and the coin jumps. Its time runs down, and every shot costs some more.

**Streak** (upgrade): hits in a row pay more, up to a cap. Fast, clean hits build it quicker. One miss ends it.
**The scenery answers back.** Sunflowers go poof, windows shatter, the rubber duck deflates, the washing gets holes and
picket boards spin to a new colour, and the chimney drops bricks. In free play these shots are neither hits nor misses: no pay, and no broken streak.
Everything but the paint mends itself. On the road it is the same: tents deflate, beach huts collapse, bulbs shatter, a crate of TNT sets
off everything near it, and the Earth can be spun. Most of it is one prop, `toy` in `src/range/props.ts`: knock, burst, squash or spin.
**Every stop has an enemy of its own** (`src/content/locals.ts`, `src/range/local.ts`), with its entrance on the first visit and back about once a
minute after that. Fair: a hot dog that bolts, faster with every hit, and goes off in ketchup and mustard. Quarry: a boulder that splits in two, twice.
Boardwalk: a seagull with your coin. Moon: a gnome who keeps whatever push a shot gives him. Each leaves if ignored; nothing is lost.
**Scenery stays out of the tins' colours:** red, white, blue and yellow in the lane belong to targets.
**The gun** starts as a twig and changes its look at the levels in `src/content/gun.ts`: the first level swaps the twig,
then each look stays for at least two levels.

## The round of the day
- One minute, a drill and a twist, the same for everyone. The date alone decides all of it (`src/core/round.ts`), so there is no server.
- In a round every kind of target has its own seeded sequence, measured from the last target and not from the crosshair. Phones have a
  narrower field, so positions are squeezed there. In Full Yard, cans also depend on which posts are free, so they can differ.
- Unlimited goes, best one counts, the first finish of the day pays. Days played only ever go up: nothing is lost by missing one.
- A challenge link holds the day, a name and the score every two seconds, after the #, which browsers do not send to a server. Links
  are untrusted: anything not whole and sensible is refused. Someone determined can forge one. Beating a friend is counted, never paid.

## Live races
- Thirty seconds against a person, same drill, twist and targets, from one seed (`src/live/protocol.ts`). A ticket is taken at the starting line, never
  for looking. The winner gets double tin for an hour, every further win adds an hour with no limit, and the clock stops while the game is closed. Second place gets a little tin, a dead heat or a cut-off race gives the ticket back.
- **Quest races** are the same on the side quests: 35 seconds, free, with their own 1.5x that stacks with the drill one. Both sides get the same quest and the same
  spawns: everything rolled through `env.seeded(kind, …)` in `src/quests/lib/stage.ts`. They queue under their own version number (`QUEST_V`), so the server needed no change.
- Looking happens in the background: the yard, shop, drills and quests all carry on, and nobody is called while busy. F answers, so the mouse stays put.
- Strangers see names the server deals out, never typed ones. Typed names only cross between friends with the same invite link.
- `server/` is a Cloudflare Worker with one Durable Object. Its rules are in `src/live/arcade.ts`, tested without Cloudflare. It keeps nothing: what it knows lives
  on the connection. Scores come from the players, so a cheat can win; the prize only touches their opponent's pride and a save they could edit anyway.
- It runs at `LIVE_URL` (`src/live/client.ts`); empty switches live races off. To update it: `npx wrangler login`, then `npm run deploy` in `server/`, before the game when `LIVE_V` changes. Local: `npm run dev` in `server/`, then the game's own dev server. Bump `LIVE_V` when a race would play differently (the server only compares it, so that alone needs no server update).

## Bosses
- One to a stop (`src/content/bosses.ts`), turning up by itself once enough tin has been made there, and only while the player is aiming. Three stages, one for each
  skill: shoot down what it throws (speed), hit the bullseyes (precision), hold fire on whoever is driving (tracking). Rules in `src/range/boss.ts`, looks in `src/range/bossart.ts`.
- **They can win.** Five hearts, one lost to everything that gets through, and a clock. A boss that wins takes up to a tenth of the tin (at most 90 seconds of helper
  income) and keeps it until it is beaten. A rematch is offered at once. Walking off costs nothing.
- Winning pays tin, 10% more ribbons this trip (five times at most) and, the first time for each boss, 20% on all tin for good.
- Every win on a trip and every further stop makes the next one harder (`terms(level)`, level 0 to 5). A steady beginner should win the first.

## Address
- The game lives at `HOST` in `src/site.ts`, a Cloudflare Pages site called `plink-game`. Browsers keep saves by address, so `forward/index.html` is what the old address
  (the `gh-pages` branch) serves: it sends players on with their save after the # (`#move=`), which no server sees. To update the game: `npx vite build`, then, from a folder without a `wrangler.jsonc`, `wrangler pages deploy <repo>/dist --project-name plink-game --branch main`. A save only moves in where hardly anything has been played.

## Play counts
- `src/counts.ts` sends one tiny request per step to GoatCounter: opened, minutes played, first helper, drill, side quest and trip, daily
  round, challenges, races, bosses, with the screen's width. No cookies, no ids, no names. Only sent from the real page. Totals: plink-game.goatcounter.com.
- Off by the switch in Settings, or when the browser sends Global Privacy Control or Do Not Track. Players are told once.

## Look
Low-poly, flat-shaded, sunlit; long soft shadows, chunky toy shapes. UI is **vitreous enamel signage**: cobalt plates
with a white inset rule, tomato red for the main action, mustard for tin. Bowlby One for signs and figures, Figtree
for text. No neon, no glassmorphism, no emoji icons, no tracked capitals.

| Token | Value |
|---|---|
| cobalt / deep / lift | `#1b3f8f` / `#12295f` / `#2d59bd` |
| enamel white | `#fbfaf3` |
| tomato | `#e23d28` |
| mustard | `#f7b92b` |
| lawn / dark lawn | `#6fb344` / `#3f7d33` |
| sky | `#8ed0ee` |

## Technical rules
- TypeScript, strict, no framework. Three.js for the range. No assets: geometry, textures and sound are made in code.
- The build is one HTML file that must also run in a sandboxed iframe: nothing may depend on the network, no `alert`, pointer lock may be refused.
- `src/core` is pure (no DOM, no Date.now, no Math.random except through injected `now`/`rng`) and tested.
- 60 fps on a laptop iGPU. No allocation in hot loops where easy to avoid; dispose what you create.
- Mouse first; touch and trackpad must work in cursor mode.
- On touch a thumb must never hide or fail to reach its target: a hooked fish is followed by dragging anywhere, a hold below
  a balloon grabs it, and the leaf blower reaches every edge and turns back at the hedge.
