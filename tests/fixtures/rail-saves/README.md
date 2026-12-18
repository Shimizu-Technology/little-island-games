# Rail Parade saves from earlier versions

Produced once on 18 December 2026. Each save was played by an unmodified `git archive` of that version: its own old Rail Parade engine played every round, led by that archive's own route fixture (`tests/grid-fixtures.ts`), and its own reducer and encoder saved it. The data is made up. Two learners have made-up names, Nova and Pip. The third is the built-in Family profile, and Tala is a made-up name on the free-play board. The clock was fixed to one made-up moment. There are no real names, no family data and no device ids. Everything else in the files is the app's own defaults for a new save.

| File | Version | Bytes | SHA-256 |
|---|---|---:|---|
| `test-4.0.0-21.json` | 4.0.0 (21) test build, `d6385dc2`, the last build before the 3D garden. Envelope 3, with dares | 24,792 | `0e33eb81cfe28c9802fcb198771a59356cca423159b5afd4012e0e7004bd225e` |
| `family-3.0.0-28.json` | 3.0.0 (28) family build, `0f428c2f`. Envelope 2, from before dares existed | 20,002 | `1fef847d825d7b4a7babf87b5d6b5f7c28b26bce768b75eff0bd30627720e56f` |

What each save holds for Rail Parade:

- Nova played Worlds 1 to 4 and the first Clever Chicks level, with one bump on W1-1 (2 stars there), for 98 stars over 33 levels. Nova has every outfit and wears the Ocean explorer outfit, and has an Endless best of 1,200 (30 chicks). Nova opened the sticker chests of Worlds 1 and 2, which include `tiny-rail` and `island-flower`, and left the W3-1 chest waiting. In the test build, Nova also has both dare marks.
- Pip played World 1 with Helper on and a bump on every third level, for 22 stars, and wears the Sun hat. In the test build, Pip has the 6-in-a-row mark, earned with Helper.
- Family played W1-1 with a bump. In the test build, Family also has a 160-point Endless score saved under Tala. 3.0.0 keeps Endless shut until more stars are earned.

To repeat a save, put `PRODUCER.ts.txt` in the archive as `tests/rail-producer.test.ts`, link `node_modules`, and run:

```bash
RAIL_DARES=1 RAIL_OUT=/tmp/save.json npx vitest run tests/rail-producer.test.ts   # without RAIL_DARES for 3.0.0
```

The previous version's save rules are Crab Crossing's `tests/fixtures/crossing-saves/previous-rules.mjs`, bundled from the same `d6385dc2` (see the README there). They cover the two parts of a save Rail Parade writes: Arcade progress and Challenge marks. To check a whole save in an older version, run `tests/rail-progress.test.tsx` with `RAIL_NEW_SAVE=<file>` and parse that file with the older version's own `parseSave`.

`tests/rail-progress.test.tsx` pins these bytes. Don't regenerate them with newer engines; add a new fixture instead.
