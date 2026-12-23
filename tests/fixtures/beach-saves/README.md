# Beach Ball saves from earlier versions

Produced on 19 December 2026. Each save was played by an unmodified `git archive` of that version: its own 2D Beach Ball engine played every round, and its own reducer and encoder saved it. Three of the four learners have made-up names, Comet, Pebble and Fern; the fourth is the built-in Family profile. Biscuit is Fern's made-up Player 2, and Marble is a made-up name on the Free Play board. No family data.

| File | Version | Bytes | SHA-256 |
|---|---|---:|---|
| `test-4.0.0-21.json` | 4.0.0 (21) test build, `d6385dc2`: the last one before the new 3D Beach Ball. Envelope 3, with both rally dares | 31,549 | `dfa66e15dc2c46fcef0e8982f2f1dcc3b4407c785ef506e4e7e94912443f6e8c` |
| `family-3.0.0-28.json` | 3.0.0 (28) family build, `0f428c2f`. Envelope 2, from before dares existed | 25,587 | `ea355cc85c77d652cd5c5f98131b3899330d43f4ff73fb8f838128c6c78941a7` |
| `program-4.0-d1ed535c.json` | `program/4.0` at `d1ed535c`, the last build with the 2D game in its code: the 4.0.0 (21) save after this build's new 3D matches, written by `tests/beach-ball-saves.test.ts` with `BEACH_NEW_SAVE` | 32,618 | `a6895dc8a682cad361effe282f95ceb8afafca2b3b0fb0a090548630bba6507e` |

What they hold:

- Comet clears Worlds 1 to 3 with three stars (and, in 4.0.0 (21), W4-1 and W4-2 too), earns both dares alone in 4.0.0 (21) ("Rally of 6" on W2-1 and "Rally of 8" on W4-1), opens all four paddle designs and chooses `starlight`, opens all 16 sticker chests of Worlds 1 and 2 (the sea star among them), leaves a World 3 chest waiting, and sets an Endless best of 1,790.
- Pebble clears World 1 and W2-1 to W2-4 with Helper on (three designs open), earns "Rally of 6" with Helper on in 4.0.0 (21), has the `"sea-star"` sticker alone, and chooses `explorer`. No Endless score.
- Fern clears W1-1 alone and again with Player 2: `island` is the one design open, and chosen. No Endless score.
- Family clears four levels (two designs open) and chooses `sunhat`. In 4.0.0 (21) it also posts a small Endless score under the name Marble; 3.0.0's own rules refuse that one, so its save has none.

So both saves hold one, two, three and four designs open, all four designs chosen, the sea star sticker, a waiting chest, remembered names and an Endless best, and the 4.0.0 (21) save holds both dare marks, earned alone and with Helper on.

To repeat a save, put `PRODUCER.ts.txt` in the archive as `tests/beach-producer.test.ts`, link `node_modules`, and run:

```bash
BEACH_DARES=1 BEACH_OUT=/tmp/save.json npx vitest run tests/beach-producer.test.ts   # without BEACH_DARES for 3.0.0
```

Both runs were repeated and wrote the same bytes.

`tests/beach-ball-saves.test.ts` opens both saves through the app's Store and checks the values and stored bytes. Until BB1.25 retired the 2D game it did so with the off switch empty, at the checkpoint (`w1`, `endless`) and with every mode on. It then checks a save this build writes after new 3D matches against the previous version's own Arcade and Challenge rules (`../crossing-saves/previous-rules.mjs`, from the 4.0.0 (21) test build). To check a whole save in an older version, run that test with `BEACH_NEW_SAVE=<file>` and parse that file with the older version's own `parseSave`.

`tests/beach-ball-saves.test.ts` pins these bytes. Don't regenerate them with newer engines; add a new fixture instead.

BB1.25 retired the 2D game. `read-before-bb1.25.json` (12,710 bytes, SHA-256 `c5d3e8a0dbc27e5e72802731dccdd488bd0c22fd906aef29f2ca95e92ab9113d`) records what `d1ed535c`'s Store read from each of the three saves above: every Beach Ball star, best, design, chosen design, sticker, chest, name and Free Play score, and the bytes it stored. It was written once on `d1ed535c` by running `tests/beach-retired-2d-saves.test.ts` with `BEACH_RECORD` set to its path, and that test now checks this build reads every save the same way. Don't regenerate it.
