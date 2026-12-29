# Arcade 3D kit (`src/arcade/kit3d/`)

Shared three.js + `expo-gl` building blocks for Little Island's 3D arcade games, among them Lagoon Run, Crab Crossing and Rail Parade.

## Files

- `hermes.ts`: Lightweight `FinalizationRegistry` and `WeakRef` polyfills for Hermes. three needs them when a `WebGLRenderer` is created, so only create renderers through `GLStage.tsx`, which imports them first.
- `GLStage.tsx`: Mounted `expo-gl` surface and `WebGLRenderer` frame loop (`requestAnimationFrame` lockstep, resize handling, pause idle-freeze).
- `firstFrame.ts`: How a GLStage reports its first picture. The arcade screen gives `FirstFrame` around a round's board, and `LessonFirstFrame` (src/arcade) gives one around a Show me lesson, so each can stay covered until its first frame reaches the screen, with a bounded wait. `FirstFrameWait` is the Suspense fallback for a lazily loaded board. `FirstFrameRetry` draws a held round's board again while its code loads, so a moving lesson's updates can't hold its mount back until the limit.
- `preload.ts`: `preloadableLazy(loader)` is `React.lazy` with a `preload()` an entry calls from `preloadBoard` or `preloadLesson` (plays.tsx). Once its code is in, it draws the loaded component straight away, so a preloaded board never suspends.
- `backlog.ts`: Keeps the stage from queueing frames faster than expo-gl's GL thread draws them. On iOS builds with our expo-gl patch (`patches/README.md`) it reads the drawn-frame count once per tick in play and holds the next frame while two sent frames are still undrawn, with a valve that lets one frame through per half second if the count stops. Elsewhere it never holds.
- `shownFrames.ts`: When frames reached the screen, for the test-build frame meters. On iOS it reads our expo-gl patch (`patches/README.md`) and the Pause sheet says "(screen)". Elsewhere the meters time the JS callback and say "(JS timing)".
- `paint.ts`: Per-scene material sets (`createMaterials`), optional per-scene curved horizon (`{ curved: true | false, bend }`), vertex-colour geometry helpers (`paint`, `merge`, `box`, `cyl`, `cone`, `ball`, `capsule`, `rbox`), cartoon ink outline (`inflate`, `outlined`), and contact shadow builders (`contactShadowDisc`, `contactShadowRect`, `contactShadow`).
- `scene.ts`: Sunlit island lights (`addLights`) and recursive GPU resource disposal (`disposeScene`).
- `islander.ts`: Jointed 3D Islander rig (`buildIslander`, `islanderStyle`) built from the child's saved `IslanderLook`, with an optional storybook front face (`{ face: true }`) and exposed joints so games attach their own props outside the rig.

## Rules

- **Per-scene horizon curve:** Call `createMaterials({ curved: false })` for flat worlds and `createMaterials({ curved: true, bend })` for curved worlds. Each material set owns its own bend uniform, so a curved game can never bend a flat game that runs after it in the same session.
- **Hex colours only:** `patches/three+0.187.0.patch` empties three's CSS colour-name table. Always pass `#RRGGBB` hex strings or numeric hex values to three (checked by `tests/three-colour-names.test.ts`).
- **Dispose on unmount:** Call `disposeScene` (and `materials.dispose()`) when tearing down a world. `rig.dispose()` frees one Islander's own geometry, never the scene's materials or props a game attached.
