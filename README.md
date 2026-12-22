# PLINK

An aim-training idle game for the browser. Shoot cans in the backyard, hire the kid next door, and work your way up from a twig.

```
npm install
npm run dev     # http://localhost:5199
npm test
npm run build   # one self-contained dist/index.html
```

How it is designed: [docs/DESIGN.md](docs/DESIGN.md). The numbers: [docs/ECONOMY.md](docs/ECONOMY.md).

## Where it stands (22 December 2026)
Paused part way through a balance pass. Everything plays, but:
- One test fails: in `tests/pacing.test.ts` the golden barrel earns 2.7% of all tin, just under its 3% floor.
- Prices and unlock times are still being tuned, and docs/ECONOMY.md may lag behind the code.
- Still to check: mouse capture with the new controls, how the new sounds come across, and the new yard on a phone.
