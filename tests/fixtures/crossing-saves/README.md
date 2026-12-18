# Crab Crossing saves from earlier versions

Produced once on 18 December 2026. Each save was played by an unmodified `git archive` of that version: its own Crab Crossing engine played every round, and its own reducer and encoder saved it. Two of the three learners have made-up names, Nova and Pip; the third is the built-in Family profile. Tala is a made-up name on the free-play board. No family data.

| File | Version | Bytes | SHA-256 |
|---|---|---:|---|
| `test-4.0.0-21.json` | 4.0.0 (21) test build, `d6385dc2`: the last one with the old board in World 1 and Endless. Envelope 3, with dares | 24,649 | `37090c186d3f712a9d0ae4b6387c35f391341ee865294da33acca5ac860ff2c6` |
| `family-3.0.0-28.json` | 3.0.0 (28) family build, `0f428c2f`. Envelope 2, from before dares existed | 19,753 | `1145f88910d8a1371b585fb77f4310d62a206df64eb5c05c6b3361ad5435f1a3` |
| `previous-rules.mjs` | The save rules of `d6385dc2`, bundled from its source | 39,098 | `43f6a44798364ef9083c71b0d04a2312bc01f471d833f244eeaa5811e0419895` |

To repeat a save, put `PRODUCER.ts.txt` in the archive as `tests/crossing-producer.test.ts`, link `node_modules`, and run:

```bash
CROSSING_DARES=1 CROSSING_OUT=/tmp/save.json npx vitest run tests/crossing-producer.test.ts   # without CROSSING_DARES for 3.0.0
```

`previous-rules.mjs` is `rolldown --format esm --platform node` over one file in that archive, with a lint comment added on its first line:

```ts
export { validArcade, migrateArcade, arcadeTransition } from './src/arcade/progress';
export { validChallengeProgress, dareBits } from './src/state/challenge';
export { arcadeDareCatalog } from './src/arcade/dares';
```

It covers the two parts of a save Crab Crossing writes: Arcade progress and Challenge marks. To check a whole save in an older version, run `tests/crossing-progress.test.tsx` with `CROSSING_NEW_SAVE=<file>` and parse that file with the older version's own `parseSave`.

`tests/islander-make-later.test.tsx` does that in the suite for `test-4.0.0-21.json`: it loads `d6385dc2`'s own `parseSave` and `encodeSave` from git history and reads the save this build writes after "Make it later".

`tests/crossing-progress.test.tsx` pins these bytes. Don't regenerate them with newer engines; add a new fixture instead.
