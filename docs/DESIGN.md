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
- The build is one HTML file that runs in a sandboxed iframe: no network, no `alert`, pointer lock may be refused.
- `src/core` is pure (no DOM, no Date.now, no Math.random except through injected `now`/`rng`) and tested.
- 60 fps on a laptop iGPU. No allocation in hot loops where easy to avoid; dispose what you create.
- Mouse first; touch and trackpad must work in cursor mode.
