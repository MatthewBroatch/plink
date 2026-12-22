# PLINK economy

**Loop.** Shoot for tin and Flow → buy helpers and upgrades → run drills (rank is permanent) → spend tickets on side
quests → take a road trip for blue ribbons, perks and a better location.

## Formulas
- **Helpers:** owned × rate × (2 per milestone, upgrades) × all-tin multipliers, then × Flow (1 to about 4) × Tin Rush (5).
  Each one costs 15% more than the last.
- **A hit:** (popgun value + a small share of helper income) × shot multipliers × Flow × boosts. Crits pay 3×.
- **Drill:** 12 + 22 × rank seconds of helper income, less when stale. **Quest:** up to 240 seconds of it, by score.
- **Golden can**, every 2.5 to 5.5 minutes: Tin Rush, Hot Hands, a ticket, or 60 seconds of helper income.
- **Ribbons:** 3 × (tin this trip / 9.5 B)^0.22. They multiply tin by (1 + 0.05 × ribbons ever)^0.55.

**It cannot run away.** One trip's haul grows as about ribbons^0.6 while new helpers are still arriving and ribbons^0.13
afterwards; both are under 1 (working in `src/content/meta.ts`). Measured, casual: lifetime tin 1e19 at 10 h, 1e23 at
25 h, 1e24 at 50 h, 1e26 at 100 h.

## Pacing (played time, median of 9 seeds, 100 h)

| Measure | Target | Idler | **Casual** | Sharp |
|---|---|---|---|---|
| First helper / upgrade | 30 s / 3 min | 14 s / 47 s | **14 s / 31 s** | 10 s / 31 s |
| First drill opens | 90 s | 12 s | **10 s** | 7 s |
| Fishing opens | 8–12 min | 14 min | **8.8 min** | 4.4 min |
| Longest wait to buy, hour 1 / hours 1–3 | 4 / 8 min | 6.6 / 13 | **4.5 / 8.8** | 2.8 / 11 |
| First ribbon offered, before / now | just before trip | 35 min / 2h31 | **19 min / 1h06** | 11 / 35 min |
| First trip (6 ribbons) | 75–90 min | 2h56 (2.25× later) | **1h18** | 40 min (1.95× sooner) |
| Later trips to 10 h, median (range) | 40–60 min | 87 (76–149) | **51 (27–85)** | 26 (12–144) |
| Rebuild time ÷ previous run | well under 1 | 0.52 | **0.40** | 0.34 |
| Old Quarry | 3–5 h | 11h13 | **4h22** | 2h04 |
| Boardwalk | 6–9 h | 23h | **8h36** | 3h58 |
| Moon | 10–15 h | 35h | **14h24** | 6h49 |
| Active ÷ idle at 0.5 / 3 / 10 h | 2–4× | 1.8 / 1.7 / 1.7 | **4.8 / 3.7 / 4.4** | 5.5 / 18 / 12 |
| To-do tin rewards worth 20–90 s | all 16 | 8 | **16** | 5 |

County Fair opens on trip 1 for everyone.

**Casual income, first 10 h:** helpers 25%, shots (with Flow's boost to helpers) 29%, drills 18%, quests 10%, golden 17%.

## Where it misses
- **Early to-dos:** the five rewards from the first drill to 10 gnomes sit below the target on purpose. The simulated player shops perfectly; a scripted run in the browser earned about 18 tin a second at one minute, and the simulated values would have skipped the early game.
- **First ribbon:** six ribbons need 3,000x the tin of one, so a trip is only offered from `ribbonMin` ribbons up.
- **Casual:** trips 2 and 3 take about 30 min and a few later ones 80. Active ÷ idle starts at 4.8×.
- **Sharp** earns up to 18× idle. Precision's 5% a level and the golden boosts are fixed in `game.ts` and stack with
  a high hit rate. A cap on the precision bonus would be the lever.
- **To-do rewards** are fixed tin, so only the casual player's timing fits. Ticket rewards are not valued.

## Faults found in `src/core`
Each has an `it.fails` test in `tests/fuzz.test.ts`; after the fix, change those to `it`.

| Fault | Fix |
|---|---|
| A save with an unknown location, a null boost or text for a count crashes or misbehaves | repair these after `merge` in `state.ts` |
| A NaN quest score, hit quality or drill score turns tin or records into NaN | treat non-numbers as 0 |
| `buyHelper` accepts 1.5 and NaN | require a whole number |
| `maxBuy` can return one too few when tin equals the price exactly | step up after stepping down |
| Golden-can boosts inflate the drill and quest payout floor (10× under Hot Hands) | divide the boosts out, like Flow |
| First ribbon is offered an hour before a sensible trip | offer a trip from `TUNE.ribbonMin` (5) |

## Rerun
`npm run sim` (5 seeds, 16 h, a few seconds) · `npm run sim -- --hours 100 --seeds 9` (under a minute) · add
`--profile casual`, `--trips` or `--todos` for detail · `npx vitest run`. The simulated player is `scripts/player.ts`:
they visit the shop every 15 to 150 s, misjudge value, follow the to-do list, get better at drills with practice and
find collectibles by rarity and mastery level.
