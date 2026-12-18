# Crab Crossing

The child's own Islander hops forward across Guam in 3D, with Kiko the crab one hop behind.
The product contract is `docs/PRD.md` and `docs/QA.md`; the game is described in
`docs/ARCADE_GAMES.md` and its feel in `docs/ARCADE_FEEL.md`.

## Layout

- `crossing/` holds the pure rules, with no React and no three.js. `engine.ts` has the seam
  (create, step, reduce, result, validate) that play, tests and the planning bot all use. `levels.ts`
  is the level table: 48 crossing levels and Number Lagoon's eight counting levels. `generator.ts`
  and `world.ts` build the seeded rows. `course.ts` joins proved stretches for Endless. `bot.ts`,
  `fairness.ts` and `prove.ts` prove every served seed, and `npm run crossing:prove` writes the
  results to `proved.ts`.
- `three/` holds the 3D world on the shared arcade kit (`src/arcade/kit3d/`): rows, pieces,
  scenery, the orthographic camera and the hop arc. It reads run state and never changes it.
- `play/` joins the game to the app: the board, touch and keyboard input, the HUD, Kiko, the
  idle bird, hit reactions and sounds, the Endless mark, the "Show me" lesson, Number Lagoon's
  HUD and the frame meter on the Pause sheet in test builds.

## Tests

- `tests/crossing-*.test.ts(x)` cover the engine, levels and proofs, the scene, the camera, the
  board, the lesson, Number Lagoon, dares and saves.
- `tests/arcade-*.test.ts` cover what the game shares with the rest of the arcade: the play
  table, the boundaries table, the pictures and the saves.

Motion and frame rate can't be checked in the simulator, so they are judged on a device and
recorded in `docs/QA.md`.
