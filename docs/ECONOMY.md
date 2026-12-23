# PLINK economy

**Loop.** Shoot for tin → level the popgun and yard targets → hire helpers → run drills (rank is permanent) → spend
tickets on side quests → take a road trip for blue ribbons, perks and a better location.

## Formulas
- **Helpers:** owned × rate × (2 per milestone, upgrades) × all-tin multipliers, then × Flow (1 to about 4) × boosts.
  Each one costs 15% more than the last. They open once the bullseyes have arrived.
- **A hit:** (popgun value + a small share of helper income) × shot multipliers × target multiplier × hit streak × Flow
  × boosts. Crits pay 3×.
- **Popgun:** level L costs 8 × 5.5^L. Its value follows the tin spent (`gunValue`), so the size of a level can change
  without changing the total.
- **Yard targets:** arrive by lifetime tin, then are levelled. Pay is 1 + top × (1 − 0.52^(level − 1)); every level
  also lifts all tin by 2.5%.
- **Balloon,** about every 50 s: 5 hits’ worth, then 1.25× tin for 5 s.
- **Coins,** about every 45 s: a 7 s chase, each shot taking 0.35 s off it; a hit pays 2.9 / 8 / 20 hits by tier.
- **Golden barrel,** every 7 to 13 minutes, across the yard in 5.5 s: Tin Rush (2.5× for 10 s), Hot Hands (4× for
  8 s), a ticket, or 15 seconds of helper income.
- **A stop's own enemy,** about every 55 s once met: each hit pays like a can, beating it pays 12 hits or 8 s of helper
  income, whichever is more. None in the backyard, so the first run is untouched.
- **Drill:** 12 + 22 × rank seconds of helper income, less when stale. **Quest:** up to 240 seconds of it, by score.
- **Live race:** costs a ticket; a win is 2x all tin for an hour, added to what is left. **Quest race:** free, 1.5x for an hour. Losing pays 60 s of helpers. Not in the simulation, so a regular racer is up to 3x ahead of these tables.
- **Locations:** 2 / 4 / 8 / 16 / 32x, opening at 0 / 3 / 100 / 1,500 / 8,000 ribbons ever won. Helper rates and gun values were halved so that the backyard's 2x plays as it did before.
- **Boss:** a win pays 400 s of helper income (or 150 hits), +10% ribbons this trip (5 at most) and +20% all tin for good, once per boss. A loss takes the smaller of 10% of the tin and 90 s of helpers, given back on the next win.
- **Round of the day:** the first finish pays a ticket and 40 + 20 × rank seconds of helper income. Not in the simulation: it is one drill's worth a day.
- **Ribbons:** 3 × (tin this trip / 40 B)^0.22, offered from 5. They multiply tin by (1 + 0.05 × ribbons ever)^0.55.
- **Precision softening** (`precisionSoft`) is switched off.

| Target | Arrives at (lifetime tin) | Level 2 costs | Cost per level | Top |
|---|---|---|---|---|
| Cans | first | 90 | ×12 | 5.5 |
| Bullseyes | 1.5 K | 3 K | ×13 | 2 |
| Balloon | 190 K | 150 K | ×14 | 1 |
| Golden barrel | 800 K | 600 K | ×14 | 1 |
| Coins | 5.5 M | 8 M | ×11 | 2 |

**It cannot run away.** One trip's haul grows as about ribbons^0.6 while new helpers are still arriving and ribbons^0.13
afterwards; both are under 1 (working in `src/content/meta.ts`). Measured, casual: lifetime tin 1e20.6 at 10 h, 1e23.5
at 25 h, 1e25 at 50 h, 1e26.3 at 100 h.

## First run (simulated, median of 9 seeds)

| Arrives | Aim | Idler | **Casual** | Sharp |
|---|---|---|---|---|
| Cans | | 7 s | **7 s** | 7 s |
| First popgun level | 20 s | 20 s | **15 s** | 13 s |
| Bullseyes | 1.5 min | 1m49 | **1m21** | 59 s |
| First kid | bullseyes + 15 s | 1m57 | **1m24** | 1m18 |
| Cans level 3 | under 6 min | 4m37 | **1m59** | 1m15 |
| Six Pack | 3.5 min | 6m34 | **3m33** | 1m58 |
| Balloon | 5 min | 9m17 | **5m16** | 2m29 |
| Golden barrel | 7.5 min | 13m53 | **7m21** | 3m17 |
| Fishing | 10 min | 17m21 | **9m40** | 4m21 |
| Coins | 13 min | 22m10 | **13m27** | 6m26 |

Casual, first 15 minutes: 15 yard levels, never more than 2m13 without a yard or helper purchase.

**Popgun looks, casual:** 15 s, 2 min, 4 min, 13 min, 26 min, 47 min, 2h11, 5h41, 7h54 (the last one).

**Yard pay, casual first run:** cans 40%, golden barrel 22%, balloon 15%, bullseyes 13%, coins 9% (21 seeds; the barrel reads 19 to 30% on
9, as it is luck).

**To-do list, casual first hour:** never blank for more than 2.9 minutes at a stretch, 3.5 to 5.3 minutes in all.

## Long run

| Measure | Target | Idler | **Casual** | Sharp |
|---|---|---|---|---|
| First ribbon offered | just before trip | 2h12 | **57 min** | 30 min |
| First trip (6 ribbons) | about 1h | 2h25 | **1h04** | 35 min |
| Later trips to 10 h, median (min) | 20–40 | 79 | **29** | 13 |
| Rebuild time ÷ previous run | well under 1 | 0.54 | **0.46** | 0.46 |
| Old Quarry | 3–5 h | 10h49 | **3h58** | 1h55 |
| Boardwalk | 6–10 h | 16h36 | **7h09** | 3h01 |
| Moon | 12–17 h | not in 18 h | **13h44** | 8h47 |
| Active ÷ idle at 0.5 / 3 / 10 h | sharp ≤ 20× (25× at one point) | 3.2 / 2.1 / 2.5 | **6.7 / 8.5 / 3.9** | 9.0 / 8.3 / 12 |

**Casual income, first 10 h:** helpers 25% plus Flow's lift on them 19%, drills 21%, quests 11%, yard shooting and
balloons 14%, bosses 5%, golden 4%.

**Quick Hands** is a comfort: once bought, pressing B stays within 3% of careful shopping.

## Where it misses
- **Copper coins** pay less than the same seconds spent on cans, because a copper hit is held under 3 hits' worth.
  Silver about matches cans and gold is well ahead.
- **Sharp, late:** with softening off, active ÷ idle reached 27× at 45 h (3 seeds). `precisionSoft: 50` held it at 16×.
- **Sharp, 3 h:** that sample is noisy and has read 11 to 30 between similar settings.
- **To-do rewards** are mostly small (3 to 19 seconds of income): many are already done when their turn comes, and
  larger ones paid out in a burst pulled the early game forward.
- **Yard levels late on:** pay per hit has a ceiling, so a late level is mostly the 2.5% on all tin and, at some
  levels, something new in the yard.

## Rerun
`npm run sim` (5 seeds, 16 h, under a minute) · `-- --first` for the first-run timeline · `-- --quick` for the B key ·
`-- --hours 100` for the long curve · `npx vitest run`. The simulated player is `scripts/player.ts`: they visit the shop
every 15 to 150 s and stop shooting to buy, miss 5 to 20% of shots, misjudge value, follow the to-do list, get better
at drills with practice and find collectibles by rarity and mastery level.
