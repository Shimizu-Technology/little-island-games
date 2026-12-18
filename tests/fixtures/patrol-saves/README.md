# Palm Patrol saves from earlier versions

Produced once on 18 December 2026. Each save was played by an unmodified `git archive` of that version: its own 2D Palm Patrol engine played every round, and its own reducer and encoder saved it. Two of the three learners have made-up names, Nova and Pip; the third is the built-in Family profile. Tala is a made-up name on the free-play board. No family data.

| File | Version | Bytes | SHA-256 |
|---|---|---:|---|
| `program-4.0-5b2dc8dd.json` | `program/4.0` at `5b2dc8dd`, the base of PP1.08, where Palm Patrol still plays the 2D board. Envelope 3, with dares | 24,626 | `e006dcad8d448f73182b50e1daabedc6b19f22980a95cc60c4de8ca6286aa2b5` |
| `family-3.0.0-28.json` | 3.0.0 (28) family build, `0f428c2f`. Envelope 2, from before dares existed | 20,519 | `32175f4d5101bd3382c5f792d9713cd9a0951969868e395a257b37e0b65bf5bc` |

What each save holds for Palm Patrol:

- Nova: Worlds 1 to 3 and the first Number Grove level, an Endless best, all four outfits unlocked with the third (`explorer`) chosen, all 16 stickers, and a W3-8 sticker chest still waiting. In the `program/4.0` save Nova also has both Palm Patrol dare marks (`w1-5` and `w3-4`), earned with careful rounds.
- Pip: Worlds 1 and 2 with Helper on, `sunhat` chosen, only the `"coconut"` and `"sun-coral"` stickers kept, and (in `program/4.0`) a `w1-5` dare tried and missed, so there is an attempt with no mark.
- Family: one level, no outfit; in `program/4.0` a small Endless score under the name Tala.

To repeat a save, put `PRODUCER.ts.txt` in the archive as `tests/patrol-producer.test.ts`, link `node_modules`, and run:

```bash
PATROL_DARES=1 PATROL_OUT=/tmp/save.json npx vitest run tests/patrol-producer.test.ts   # without PATROL_DARES for 3.0.0
```

The previous build's save rules are the ones Crab Crossing already froze: `tests/fixtures/crossing-saves/previous-rules.mjs`, bundled from the 4.0.0 (21) test build `d6385dc2` (see that folder's README). They cover Arcade progress and Challenge marks, the two parts of a save Palm Patrol writes.

`tests/patrol-progress.test.tsx` pins these bytes. Don't regenerate them with newer engines; add a new fixture instead.
