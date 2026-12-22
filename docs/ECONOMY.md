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
- **Drill:** 12 + 22 × rank seconds of helper income, less when stale. **Quest:** up to 240 seconds of it, by score.
- **Golden barrel,** every 7 to 13 minutes: Tin Rush, Hot Hands, a ticket, or 30 seconds of helper income.
- **Ribbons:** 3 × (tin this trip / 17 B)^0.22, offered from 5. They multiply tin by (1 + 0.05 × ribbons ever)^0.55.

| Target | Arrives at (lifetime tin) | Level 2 costs | Cost per level | Top |
|---|---|---|---|---|
| Cans | first | 90 | ×12 | 3 |
| Bullseyes | 900 | 3 K | ×13 | 2 |
| Balloon | 90 K | 150 K | ×14 | 1 |
| Golden barrel | 450 K | 600 K | ×14 | 1 |
| Coins | 3 M | 8 M | ×11 | 1 |

**It cannot run away.** One trip's haul grows as about ribbons^0.6 while new helpers are still arriving and ribbons^0.13
afterwards; both are under 1 (working in `src/content/meta.ts`). Measured, casual: lifetime tin 1e21 at 10 h, 1e23.5 at
25 h, 1e25 at 50 h, 1e26 at 100 h.

## First run (simulated, median of 9 seeds)

| Arrives | Aim | Idler | **Casual** | Sharp |
|---|---|---|---|---|
| Cans | | 7 s | **7 s** | 7 s |
| First popgun level | 20 s | 20 s | **15 s** | 13 s |
| Bullseyes | 1.5 min | 1m47 | **1m20** | 58 s |
| First kid | bullseyes + 15 s | 2m02 | **1m25** | 1m11 |
| Cans level 3 | under 6 min | 5m01 | **2m31** | 1m30 |
| Six Pack | 3.5 min | 4m56 | **3m29** | 2m01 |
| Balloon | 5 min | 8m59 | **5m16** | 2m34 |
| Golden barrel | 7.5 min | 11m16 | **7m40** | 3m28 |
| Fishing | 10 min | 16m09 | **10m10** | 4m17 |
| Coins | 13 min | 19m21 | **12m52** | 6m12 |

Casual, first 15 minutes: 16 yard levels, never more than about 2 minutes without a yard or helper purchase.

**Popgun looks, casual:** 15 s, 26 s, 2m26, 6 min, 17 min, 27 min, 49 min, 4 h, 7h50 (the last one).

## Long run

| Measure | Target | Idler | **Casual** | Sharp |
|---|---|---|---|---|
| First ribbon offered | just before trip | 2h30 | **1h08** | 34 min |
| First trip (6 ribbons) | about 1h20 | 2h56 | **1h19** | 39 min |
| Later trips to 10 h, median (min) | 40–60 | 87 | **44** | 21 |
| Rebuild time ÷ previous run | well under 1 | 0.58 | **0.37** | 0.36 |
| Old Quarry | 3–5 h | 11h05 | **4h09** | 1h56 |
| Boardwalk | 7–10 h | not in 16 h | **7h56** | 3h29 |
| Moon | 12–17 h | not in 16 h | **15h21** | 8h28 |
| Active ÷ idle at 0.5 / 3 / 10 h | casual 4–7×, sharp ≤ 20× | 1.7 / 1.4 / 1.6 | **6.4 / 3.5 / 4.1** | 5.9 / 15 / 10 |

**Casual income, first 10 h:** helpers 25% plus Flow's lift on them 21%, drills 20%, golden 11%, quests 11%,
yard shooting and balloons 13%.

**Quick Hands** is a comfort: once bought, pressing B stays within 4% of careful shopping.

## Where it misses
- **The golden barrel is too much of the yard:** 45–50% of what the yard pays a casual player (aim 10–25% a target,
  cans largest). Rush 5×/30 s, Hot Hands 10×/20 s and the level cap of 2 are fixed in `Game.golden()`; they need to
  be in `TUNE` to be tuned.
- **Yard levels late on:** pay per hit has a ceiling, so from about level 4 a level is mostly the 2.5% on all tin and,
  at levels 7 and 11, something new in the yard.
- **To-do list:** it is hidden for about half of a casual first run, because "Take your first road trip" holds the list
  until a trip is on offer.
- **Sharp:** the 3 h sample of active ÷ idle is noisy; it has read 11 to 30 between similar settings.
- **Sharp, late:** the Moon comes at 8h28, later than the 6h52 of the previous table, because the lead over idling
  was cut.

## Rerun
`npm run sim` (5 seeds, 16 h, under a minute) · `-- --first` for the first-run timeline · `-- --quick` for the B key ·
`-- --hours 100` for the long curve · `npx vitest run`. The simulated player is `scripts/player.ts`: they visit the shop
every 15 to 150 s and stop shooting to buy, miss 5 to 20% of shots, misjudge value, follow the to-do list, get better
at drills with practice and find collectibles by rarity and mastery level.
