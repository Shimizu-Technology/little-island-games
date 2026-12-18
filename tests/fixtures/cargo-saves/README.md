# Canoe Cargo saves from earlier versions

Produced once on 18 December 2026. Each save was played by an unmodified `git archive` of that version: its own 2D Canoe Cargo engine played every round, and its own reducer and encoder saved it. Two of the three learners have made-up names, Nova and Pip; the third is the built-in Family profile. Tala is a made-up name on the free-play board. No family data.

| File | Version | Bytes | SHA-256 |
|---|---|---:|---|
| `program-4.0-4ef45d69.json` | `program/4.0` at `4ef45d69` (CC1.07 merged), the last build before the new canoe hold is played. Envelope 3, with both Canoe Cargo dares | 25,321 | `2a5c05db91942011c6c0be275d23cef96e40fe41ca034732f06ae984cd4d4393` |
| `family-3.0.0-28.json` | 3.0.0 (28) family build, `0f428c2f`. Envelope 2, from before dares existed | 20,067 | `5ebed7bfbb8a2a7fd352f6fb896b7b33de845c7441663220a8ea89e4ed773361` |

What they hold:

- Nova plays Worlds 1 to 3 (and, in `program/4.0`, World 4, `w5-1` and `w5-2` too), earns both dares in `program/4.0`, unlocks all four Poko outfits and wears Explorer, opens all 16 sticker chests (the moon canoe among them), leaves a World 3 chest waiting and sets an Endless best.
- Pip plays World 1 and `w2-1` to `w2-5` with Helper on, earns "Two canoes at once" with Helper on in `program/4.0`, opens only the moon canoe's chest and wears the Sun hat.
- Family plays two levels. In `program/4.0` it also posts a small Endless score under the name Tala.

To repeat a save, put `PRODUCER.ts.txt` in the archive as `tests/cargo-producer.test.ts`, link `node_modules`, and run:

```bash
CARGO_DARES=1 CARGO_OUT=/tmp/save.json npx vitest run tests/cargo-producer.test.ts   # without CARGO_DARES for 3.0.0
```

Both runs were repeated and wrote the same bytes.

`tests/cargo-progress.test.tsx` checks a save the new version writes against the previous version's own Arcade and Challenge rules (`../crossing-saves/previous-rules.mjs`, from the 4.0.0 (21) test build). To check a whole save in an older version, run that test with `CARGO_NEW_SAVE=<file>` and parse that file with the older version's own `parseSave`.

`tests/cargo-progress.test.tsx` pins these bytes. Don't regenerate them with newer engines; add a new fixture instead.
