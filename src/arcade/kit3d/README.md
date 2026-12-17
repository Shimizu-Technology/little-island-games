# Arcade 3D kit (`src/arcade/kit3d/`)

Shared three.js + `expo-gl` building blocks for Little Island's 3D arcade games (Lagoon Run, and future 3D games).

## Files

- `hermes.ts`: Lightweight `FinalizationRegistry` and `WeakRef` polyfills for Hermes. Must be imported before `three` (see `GLStage.tsx`).
- `GLStage.tsx`: Mounted `expo-gl` surface and `WebGLRenderer` frame loop (`requestAnimationFrame` lockstep, resize handling, pause idle-freeze).
- `paint.ts`: Per-scene material sets (`createMaterials`), optional per-scene curved horizon (`{ curved: true | false, bend }`), vertex-colour geometry helpers (`paint`, `merge`, `box`, `cyl`, `cone`, `ball`, `capsule`, `rbox`), cartoon ink outline (`inflate`, `outlined`), and contact shadow builders (`contactShadowDisc`, `contactShadowRect`, `contactShadow`).
- `scene.ts`: Sunlit lighting presets (`addLights`) and recursive GPU resource disposal (`disposeScene`).
- `islander.ts`: Jointed 3D Islander rig (`buildIslander`, `islanderStyle`) built from the child's saved `IslanderLook`, with an optional storybook front face (`{ face: true }`) and exposed joints so games attach their own props outside the rig.

## Rules

- **Per-scene horizon curve:** Call `createMaterials({ curved: false })` for flat worlds and `createMaterials({ curved: true, bend })` for curved worlds. Each material set owns its own bend uniform, so a curved game can never bend a flat game that runs after it in the same session.
- **Hex colours only:** `patches/three+0.187.0.patch` empties three's CSS colour-name table. Always pass `#RRGGBB` hex strings or numeric hex values to three (checked by `tests/three-colour-names.test.ts`).
- **Dispose on unmount:** Call `disposeScene` (and `materials.dispose()`) when tearing down a world, or `rig.dispose()` for a standalone Islander rig.
