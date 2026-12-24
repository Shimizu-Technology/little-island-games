# Fruit Bat Flight saves from earlier versions

Produced on 19 December 2026, and again the same day with a fourth learner (the first pair held no learner with a single outfit open). Each save was played by an unmodified `git archive` of that version: its own 2D Fruit Bat Flight engine played every round, and its own reducer and encoder saved it. Three of the four learners have made-up names, Nova, Pip and Wren; the fourth is the built-in Family profile. Tala is a made-up name on the free-play board. No family data.

| File | Version | Bytes | SHA-256 |
|---|---|---:|---|
| `test-4.0.0-21.json` | 4.0.0 (21) test build, `d6385dc2`: the last one before the new 3D flight. Envelope 3, with both Fruit Bat dares | 31,869 | `4efa8ba3cd59b2b253a71285eba15a543ea756ed49982c5004e7e51c40a62dde` |
| `family-3.0.0-28.json` | 3.0.0 (28) family build, `0f428c2f`. Envelope 2, from before dares existed | 25,795 | `77ddd0f99cd50c900cef335a5dab0d8fd8a0622685dacaacd37127bab107726a` |
| `chose-starlight-3.0.0-28.json` | `family-3.0.0-28.json` with Nova choosing Starlight (#466) | 25,796 | `5612143e561ebb20fdd412067dc4b600c23fdb957927822f9b9a564c4a3ab32b` |
| `chose-starlight-4.0.0-21.json` | `test-4.0.0-21.json` with Nova choosing Starlight (#466) | 31,870 | `95c6da4d2de43890edbd5762d430bfc4bb84707a37f38c64f524e7bb85005b2f` |
| `mid-worlds-4.0.0-21.json` | `test-4.0.0-21.json` with more 2D-era rounds in Worlds 4 to 6 and Number Canopy (step 2) | 32,572 | `bfa0c7da926b1d8789f1b0bde75dcf57cc68bb7c8ab1b11a13b8054895619e20` |

What they hold:

- Nova clears Worlds 1 to 3 with three stars (and, in 4.0.0 (21), W4-1 to W4-4 too), earns both dares in 4.0.0 (21) ("Collect 15 fruit" on W1-6, "Collect 28 fruit" on W4-4), unlocks all four outfits and chooses Ocean explorer, opens all 16 sticker chests of Worlds 1 and 2, leaves a World 3 chest waiting, and sets an Endless best of 37.
- Pip clears World 1 and W2-1 to W2-3 with Helper on (three outfits open), earns "Collect 15 fruit" with Helper on in 4.0.0 (21), opens one sticker chest and chooses the Sun hat. No Endless score.
- Wren clears W1-1 only: Island friend is the one outfit open, and chosen. No Endless score.
- Family clears four levels (two outfits open) and keeps Island friend. In 4.0.0 (21) it also posts a small Endless score under the name Tala; 3.0.0's own rules refuse that one, so its save has none.

The two `chose-starlight` saves (23 December 2026) are the frozen saves with one more choice: 4.0.0 (21)'s own outfit rule (`arcadeTransition` in `../crossing-saves/previous-rules.mjs`; 3.0.0 (28)'s `src/arcade/progress.ts` has the same line) applied to Nova, who has all four outfits open, choosing Starlight, then the save written back as it was read. Only Nova's `outfit` changes. `tests/flight-saddles.test.tsx` makes each again from its frozen save and checks the bytes.

The `mid-worlds` save (24 December 2026) is the frozen 4.0.0 (21) save with 24 more rounds finished by 4.0.0 (21)'s own finish rule (`arcadeTransition` in `../crossing-saves/previous-rules.mjs`), so it sits in the middle of the 2D game's later worlds and Number Canopy: Nova clears to W6-3 and Number Canopy's first three levels, Pip clears Number Canopy's first two (still in the middle of World 2), and Wren clears Number Canopy's first four, each with a sticker chest waiting. `tests/flight-step2-saves.test.ts` makes it again from the frozen save and checks the bytes, then opens it at step 2 of the off switch.

So between them the saves hold one, two, three and four outfits open, every outfit chosen (Starlight only in the `chose-starlight` saves), stickers, a waiting chest, Endless bests and earned dare marks.

To repeat a save, put `PRODUCER.ts.txt` in the archive as `tests/flight-producer.test.ts`, link `node_modules`, and run:

```bash
FLIGHT_DARES=1 FLIGHT_OUT=/tmp/save.json npx vitest run tests/flight-producer.test.ts   # without FLIGHT_DARES for 3.0.0
```

Both runs were repeated and wrote the same bytes.

`tests/flight-saves.test.ts` opens both saves through the app's Store as the game ships, and checks their values and stored bytes. Until p1.13 retired the 2D game it did so three times: with the off switch empty, at the checkpoint (`w1`, `endless`) and with every mode on. It then checks a save this build writes after new flights against the previous version's own Arcade and Challenge rules (`../crossing-saves/previous-rules.mjs`, from the 4.0.0 (21) test build). To check a whole save in an older version, run that test with `FLIGHT_NEW_SAVE=<file>` and parse that file with the older version's own `parseSave`.

`tests/flight-saves.test.ts` pins these bytes. Don't regenerate them with newer engines; add a new fixture instead.

`read-before-p1.13.json` (24 December 2026) records what the app's Store read from each of the five saves on `program/4.0` at 41ba9205, the last commit with the 2D game in it, before the 2D game was retired (p1.13, issue #197). `tests/flight-retired-2d-saves.test.ts` wrote it once there with `FLIGHT_RECORD` set to its path, and checks every later build against it. Don't regenerate it.
