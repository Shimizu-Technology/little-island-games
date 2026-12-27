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

## Added for RB1.03 (issue #577)

Produced once on 26 December 2026. Star and Wave are made-up learner names; Coral, Shelly, Reed and Moana are made-up names on the Free Play board. No family data.

| File | What it is | Bytes | SHA-256 |
|---|---|---:|---|
| `family-3.0.0-28.json` | The 3.0.0 (28) family build's save (`0f428c2f`, envelope 2), written by an unmodified `git archive` of that build with this branch's `node_modules` linked, through its own Store and 2D engine (`PRODUCER-3.0.0.ts.txt`). Family has a star on every World 1 level, Pip's sun hat open and worn, one sticker, three Free Play names on the board and a half-built W5-4 reef; Star has a star on every World 1 level, a Free Play best and a half-built W1-3 reef; Wave has only a Canoe Cargo finish | 18,778 | `8b922d4c509ac77064298509a9079530548c3f4aeba80e1f3bd52a11dbaf369e` |
| `program-4.0-964880e4.json` | A family save as `program/4.0` writes it at `964880e4`, the base RB1.03 starts from, opened twice more so it is at rest (`PRODUCER-964880e4.ts.txt`). Family has stars in two worlds, the sun hat worn, a sticker and a chest waiting, a board of five Reef names, and a half-built W5-4 reef with the "Free 8 fish" dare whose column 3 is filled around its two rocks, with a fish in it, so it can never clear in 2D; Star has stars in two worlds, a Free Play best and a half-built W1-3 reef; Wave has no Reef progress | 21,472 | `080d57dc8127a36a3a7a28b934a1b4fb4091ca90fb235d9176fd0e754a55ad3d` |
| `read-before-rb.json` | What `program/4.0` at `964880e4` reads from each of the three family saves above (each learner's Reef progress, stickers, chest, rounds, session and dare marks, the board's Reef rows, and hashes of the whole save as held and as stored). Written once on the base by running `tests/reef-retired-2d-saves.test.ts` with `REEF_RECORD` set to its path, before any RB1.03 change. Never regenerated | 36,957 | `033a9fc194da1dfc7ee48eac62f32813e8d91e0ccc247c7cf0fa8b82aed8a6e5` |

To repeat `program-4.0-964880e4.json`, copy `PRODUCER-964880e4.ts.txt` to `tests/reef-producer.test.tsx` on `964880e4` and run `REEF_OUT=tests/fixtures/reef-saves npx vitest run tests/reef-producer.test.tsx`. Learner ids and save revisions come from the clock, so a repeat gives new ids: add a new file rather than replacing this one.
