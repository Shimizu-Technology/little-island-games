# Shell Song saves for the 3D shore

Produced once on 27 December 2026 for SS1.09 (issue #608). Pearl and Tide are made-up learner names; the third learner is the built-in Family profile. Conch, Kelp and Drift are made-up names on the Free Play board. No family data.

| File | What it is | Bytes | SHA-256 |
|---|---|---:|---|
| `family-3.0.0-28.json` | The 3.0.0 (28) family build's save (`0f428c2f`, envelope 2), written by an unmodified `git archive` of that build with this branch's `node_modules` linked, through its own Store and 2D engine (`PRODUCER-3.0.0.ts.txt`). Family has a star on every World 1 level, the star shell from a chest, a Canoe Cargo chest waiting, two Shell Song names and two Canoe Cargo names on the board; Pearl has three stars on every level of Worlds 1 and 2, four of World 3 and three of Sound a Word, Starlight open and worn, the star shell and the singing shell, a chest waiting and a Free Play best; Tide has only a Canoe Cargo finish. That build had no dares and no arcade learning credit | 18,957 | `c5038f0607eb3d56dc95eabe35905d690e1d9e35d530f2ed66208d748f7ae43a` |
| `program-4.0-d07ed6d0.json` | A family save as `program/4.0` writes it at `d07ed6d0`, written by an unmodified `git archive` of that commit with this branch's `node_modules` linked, through its own Store and 2D engine, and opened twice more so it is at rest (`PRODUCER-d07ed6d0.ts.txt`). Pearl has Shell Song stars in all six worlds and in Sound a Word (100 stars), Starlight worn, the singing shell and the star shell, an open chest offer, both listen-only dare marks (W1-6 and W3-6, each with a slip and no Replay), reading records from `learn-1` to `learn-4` and the board's top Free Play score; Family has three stars on five World 1 levels (15 stars) and a Free Play best; Tide has three stars on three levels (9 stars) and no board row. The board holds five Shell Song names, two Reef Builder rows, a Canoe Cargo row and a Beach Ball row | 24,618 | `3e52e7a06507718f0416a0a17fecd716cad37db60ec70a2e4f6127ab3aebe464` |
| `read-before-song.json` | What `program/4.0` at `d19c6ba7` reads from each save above: each learner's Shell Song progress and every game's, stickers, chest, rounds, session, both dare marks and learning record, the whole board, and hashes of the whole save as held and as stored, with its writes. Written once on that base by running `tests/song-saves.test.ts` with `SONG_RECORD` set to its path, before any SS1.09 change. Never regenerated | 24,953 | `3821b20d229db3d223675b7fa766cb4d81a12283920b1c731e55a62cadd0bdd2` |
| `previous-rules.mjs` | The arcade save rules of `program/4.0` at `d19c6ba7` (`validArcade`, `migrateArcade`, `arcadeTransition`), bundled from its source | 42,167 | `a9dc050363baab9856e25fb5ce3db5dc3092244eb886eeee9fdba129983585ce` |
| `previous-rules.d.mts` | Its types, for lint and the type check: today's, because the save contract it checks is today's | 189 | `c503b48c2c2ddc0b4d47be8622cbbda8dd4889496a5fa954417c35bd69ba7b8e` |

To repeat a save, put its producer in a `git archive` of its commit as `tests/song-producer.test.tsx`, link `node_modules`, and run `SONG_OUT=<folder> npx vitest run tests/song-producer.test.tsx`. Learner ids and save revisions come from the clock, so a repeat gives new ids: don't replace these files, add new ones. Never hand-edit a generated fixture; if one is wrong, produce a new file beside it.

`previous-rules.mjs` is `rolldown --format esm --platform node` (rolldown 1.2.14) over one entry file at the repository root of `d19c6ba7`, with a lint comment added on its first line:

```ts
export { validArcade, migrateArcade, arcadeTransition } from './src/arcade/progress';
```
