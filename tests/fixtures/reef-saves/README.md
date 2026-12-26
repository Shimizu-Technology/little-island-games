# Reef Builder saves for the unfinished-reef work

Produced once on 26 December 2026 for RB1.01 (issue #575). Star and Wave are made-up names; the third learner is the built-in Family profile. No family data.

| File | What it is | Bytes | SHA-256 |
|---|---|---:|---|
| `program-4.0-87da8bdd.json` | A family save as `program/4.0` writes it at `87da8bdd`, opened once more so its one-time migrations have settled. Family has Reef stars, a Free Play best on the board and a half-built W5-4 reef with the "Free 8 fish" dare; Star has stars in two worlds, a best and a half-built W1-4 reef with the "Free 4 fish" dare; Wave has only a Canoe Cargo finish and no Reef progress | 20,761 | `36d467b00d82f1d3a12f9c5276ebb9dc521ff2454e3c80de6334b19d23a49213` |
| `v2-sessions.json` | Eight half-built 2D rounds (`w1-3`, `w2-5`, `w3-2`, `w4-6`, `w5-4`, `w6-7`, `learn-3`, `endless`), five drops each of the real 2D engine | 13,659 | `dcecde581b3bd22600baedac2e13c5a456660d91f42dc2c6a36708c927605136` |
| `previous-rules.mjs` | The arcade save rules of `87da8bdd` (`validArcade`, `migrateArcade`, `arcadeTransition`), bundled from its source | 26,269 | `4db3274acc1738fa7fdfa5df642a1fe290beac0c1e17942b9e48c297e844ac22` |

Both JSON files were written by `PRODUCER.ts.txt` through the app's own Store and 2D engine. The branch that produced them changes nothing on that path: the 2D engine, `finish`, `save-round` and the family save's writes are as at `87da8bdd`. To repeat them, copy the producer to `tests/reef-producer.test.tsx` and run `REEF_OUT=tests/fixtures/reef-saves npx vitest run tests/reef-producer.test.tsx`. Learner ids and save revisions come from the clock, so a repeat gives new ids: don't replace these files, add new ones.

`previous-rules.mjs` is `rolldown --format esm --platform node` over one entry file at `87da8bdd`, with a lint comment added on its first line:

```ts
export { validArcade, migrateArcade, arcadeTransition } from './src/arcade/progress';
```

Its save check is today's `validReef`, the one `legacy/v2.ts` freezes. `tests/reef-drop-round.test.ts` runs it over saves after `drop-round`.
