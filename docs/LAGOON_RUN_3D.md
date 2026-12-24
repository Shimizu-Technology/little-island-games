# Lagoon Run 3D

16 December 2026. Leon on the arcade: the games "are not bad, but they're not the real thing." He asked to start with Lagoon Run and iterate until it plays like the best-known three-lane endless runners.

Lagoon Run stays our own game: its own name, Kai the Islander, a Guam beach world, island trams, bamboo hurdles, palm-frond awnings, gold scallop shells, our own levels and the app's own sound effects. The genre benchmark is used only for measured feel: camera, speed, timing and pacing. No characters, vehicles, art, levels or audio from any other game.

## Why a rebuild, not another pass

The 2D and 2.5D versions (Builds 14 and 15) modelled a 2.2-unit corridor with one hazard row at a time. A player never saw a long track ahead, long vehicles to run along, or a real speed ramp. Re-skinning that model can't produce the genre's feel, so the run is now a real 3D world.

## Architecture

- `src/arcade/games/lagoon-run/track/`: the engine. Pure TypeScript in metres.
  - `tuning.ts` holds every feel constant.
  - `course.ts` holds authored sections. Each one is mirrored at random and tagged with a difficulty tier.
  - `engine.ts` runs fixed 1/120 s substeps, with:
    - lanes, jump, roll and slam; roofs and ramps;
    - moving trams anchored to the moment Kai enters their section, on a clock that slows with the runner, so a hit never moves a tram on the course;
    - hits: a side bump (bounce back, slower, no heart) and a head-on crash (heart, stop, blink-through recovery) both bring the crab in for 5 s; a second hit of either kind in that time is a catch (see "The chase");
    - Shell Magnet, Kite Glide, Spring Sandals and Turtle Shield;
    - trail markers every 60 m, learning arches, results and stars.
- `src/arcade/kit3d/`: the shared three.js + `expo-gl` 3D kit (`GLStage.tsx`, `hermes.ts`, `paint.ts`, `scene.ts`, `islander.ts`).
  - Per-scene material sets let each game choose a curved horizon (Lagoon Run) or a flat world, with independent bend uniforms.
  - Shared paint/geometry helpers, cartoon ink outlines, lighting presets, contact shadows, scene disposal and the jointed Islander rig (with an optional front face, off for Lagoon Run).
- `src/arcade/games/lagoon-run/three/`: Lagoon Run's renderer on top of `kit3d`.
  - Props are merged, vertex-coloured low-poly geometry, one draw call each.
  - `runner.ts` builds Kai from the shared Islander rig, attaches Lagoon Run's kite outside the rig, and poses the joints every frame from engine state.
  - `chaser.ts` is the coconut crab, `dizzy.ts` the stars around the runner's head, and `chaseCues.ts` their sounds and screen-reader words.
  - Scenery is hashed per 7 m slot, so it streams without popping.
  - The engine, input and drawing share one JS frame loop, so a swipe affects the next drawn frame.
- `Board3D.tsx` mounts it.
  - Swipes fire as soon as the finger passes 18 px, not on release.
  - Web gets arrow and WASD keys.
  - VoiceOver gets adjustable actions.
  - The HUD is slim: shells, markers, hearts and power timers.

## The chase

Every hit goes through `takeHit` in `track/engine.ts`; the numbers are in `track/tuning.ts`.

| | Side bump | Head-on crash | Second hit within 5 s (a catch) |
| --- | --- | --- | --- |
| Heart | none | one | one |
| Speed | 55% at once, full again in 1.1 s | 25% for .55 s, full again 1.9 s later | as a crash |
| Crab | pulls up beside the runner | the same | grabs the runner for .85 s, lets go and drops back |
| Stars | five, one fewer each second | the same | all five until the crab lets go |

- Only losing the last heart ends a run. If that happens in a catch, the crab keeps hold. `catchRunner` is the one place that says what a catch means. Making a catch end the run would also need `validRun` to allow a stumbled run with hearts left.
- The Turtle Shield takes a costly hit first, and sends the crab away. So does picking up a Kite. W1-1 costs no heart until its three moves are learned. Number Lagoon has no hits.
- The blink after a crash (`touch` in the engine):
  - Nothing counts while the runner blinks. For its own 2.75 s they pass through everything.
  - If that time runs out while they are inside something, the blink goes on only until they are clear of it (`through`). Nothing new joins the list: sideways into another obstacle just bounces them back, and anything they have run into by then counts once the blink is over.
  - One step counts at most one hit. Everything in reach is looked at before anything is decided, so the order of obstacles and sections never matters. A head-on touch wins over a side touch.
- Jumps and falls run on the trams' clock, which slows with the runner. So height follows the ground covered, and a jump lands in the same place with or without a hit. Slams and the stop after a crash stay on real time.
- A slowed runner in the air may graze a top by 13 cm (`SLOWED_GRAZE`). They take shorter steps, so a jump that only just clears a hurdle at full speed would otherwise clip its far edge.
- The crab runs beside the runner because the ground straight behind is below the edge of the screen. In its last 2 s it slips back and its claws sink.
- The runner passes through the thing they hit, and it would hide them. So the runner, the crab and the stars are drawn over the scenery in a second pass through the crash, the grab, and for as long as what they hit head-on (`struck`) stands between them and the camera. Their contact shadows stay in the first pass. The runner never blinks off during the stagger or the grab.
- The stars are small, lilac and four-pointed, unlike the gold stars a child earns. A star passes any one spot 2.5 times a second, under the 3 Hz limit. With Reduce Motion they sit still.

## Contracts kept

The level ids, worlds, Helper, hearts and the three-star rules are unchanged. The learning world still slows down for numbers, a wrong lane just brings the question round again, and nothing in it costs hearts. W1-1 still teaches jump, roll and lane changes before a heart can be lost. Results go through the same `onResult`.

The level goals now use the 3D shell density: no hits plus 6 shells per trail marker.

## Fairness proof

`tests/lagoon-track-engine.test.ts` drives a look-ahead planning bot through:
- every authored section, both mirrors, at the slowest level where its tier can appear and at the fastest course;
- full courses;
- the first 1.5 km of endless play.

`tests/lagoon-chase-proof.test.ts` then makes every possible mistake along the same routes: swerve left, swerve right, jump, duck, or do nothing, tried on every frame. From each first hit, the slowed runner must have a way on with no second hit. It covers:
- every section, at its slowest and fastest, mirrored, with Helper, on Spring Sandals, and for a player in a side lane who leaves every move late;
- the joins between sections in real generated courses, played on until the crab has gone.

Bumps and crashes are counted apart, and each section needs enough of both. `up-the-ramp` is the one exception, and the test says so: the only place to bump its tram is a lane that crates already close off, so a runner there is stuck with or without the bump.

A section that can trap a careful player fails the suite. Three such traps were found and fixed while authoring.

## Open

- Tune camera and timing against the measured reference (`little-island-games-artifacts/v4/run-real-feel/reference/REFERENCE.md`).
- Native frame rate on iPhone 15 and iPad, then Leon's device verdict. The crab and stars take 11 draws while they show; the old crab took 9.
- Leon to decide, after trying the build, whether a catch should end the run whatever hearts are left.
- The crab runs through hurdles and crates instead of round them.
- A runner who swipes into a different tram while blinking is still hidden by that one. Only what they hit is drawn behind them.
- How the chase sounds and feels on a device, and VoiceOver through a hit and a catch.

## Retired 2D path

The 2D Skia renderer (`LagoonSkiaScene`, `skiaTrackDraw`, `LegacyRunBoard` and its board-only helpers and tests) has been removed. Shared assets and helpers still used by the 3D board, teaching rehearsals or collection screens remain in place. Fruit Bat Flight used some of them too, until p1.13 retired its 2D game.
