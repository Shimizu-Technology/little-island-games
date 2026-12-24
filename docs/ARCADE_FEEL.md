# Arcade feel v2: make the games feel legit

28 October 2026. Leon installed 1.8.0 (14) on his iPhone and played the arcade games. His feedback, verbatim in substance:

> A bunch of the games feel like trash. Flappy Bird is so slow and sluggish, it doesn't feel legit. In the Subway Surfers one the stuff coming in comes from off the road or off the screen and it feels terrible; the animations are terrible. You need to be able to lose — in the flappy one if you hit something you die, or maybe you have a few lives. There need to be a bunch of levels, and it shouldn't start so easy that it isn't rewarding. Tetris is too slow, it feels delayed. Other things like this. Review it all and fix it all properly.

This document replaces the "never lose / Helper bumps cost time" rules in ISLAND_ARCADE.md for the arcade games. Learning games are unchanged. The house rules about **no currency, no purchases, no waiting timers, no streak penalties, no ads or links, reading never timed** still hold.

## Root causes found in 1.8.0 (lead diagnosis)

1. **Helper is on by default** (`emptyArcadeLearner().helper = true`) for every learner and game. Helper slows physics (bat ×0.78 speed, gentler gravity; cargo fall ×1.8) and turns crashes into "Whoops! Keep going". So the default experience is slow and can't be lost.
2. **Controls fire on release.** All 42 arcade `onPress` handlers trigger on touch-up; there are no `onPressIn`, no hold-to-repeat, and no native gesture handling. Every tap feels 80–250 ms late, and holding a direction does nothing.
3. **Discrete state reaches the screen late.** `useArcadeLoop` pushes a React snapshot at most every 100 ms. Things rendered from the snapshot (Cargo's landed blocks and cleared rows, HUD counters, many overlays) appear up to 100 ms after they happen, while the next piece is already moving.
4. **Canoe Cargo** (the 2D version, since retired): 1 row/s or slower at the start (×1.8 with Helper), instant lock with no lock delay, no hold-to-repeat move, soft drop is tap-per-row, only "gentle" shapes early.
5. **Lagoon Run:** obstacles are projected with `y = h·(0.34 + 0.62·z²)` and their own lane formula, while the road is drawn by separate scenery art with a different vanishing point. Objects start above the horizon (in the sky) and drift in from beside the road. There's a single obstacle per row, no run cycle (the hero just bobs), no proper lane-change, jump or slide animation, and an instruction banner sits over the play area during play.
6. **Fruit Bat Flight:** slow scroll and soft gravity, hits never end the run, the feedback banner covers the bat, and the bat only flaps from a button (not a tap anywhere).
7. **Too few, too gentle levels:** 3 worlds × 8 + 8 learning. World 1 is mostly tutorial, so there's little reward.

## Shared requirements (all nine arcade games)

**Input**
- Every game control fires on **touch-down** (`onPressIn` / gesture begin), never on release. Directional controls **auto-repeat while held** where the original genre does (DAS/ARR style), and swipes trigger when the finger passes the threshold *during* the move, not on lift.
- The whole playfield is a touch target where the genre expects it (flap anywhere, steer by swipe anywhere).
- Use `react-native-gesture-handler` (SDK 57 compatible, installed with `npx expo install`) where it gives lower latency or multi-touch (Beach Ball's two paddles, Reef drag, runner swipes).

**Frame and latency**
- Anything that moves renders every frame through shared values (`ArcadeSprite`) or UI-thread animation. React re-renders during play are limited to discrete events, and the board's art must be memoized so a HUD update doesn't re-render sprites.
- Discrete events (piece lock, line clear, hit, pickup, score) must reach the screen in the **same frame** they happen in the engine. Push the snapshot immediately on an engine event, not on the 10 Hz timer.
- Fast real-time games (Fruit Bat Flight, Lagoon Run, Palm Patrol, Beach Ball) should run their step on the UI thread (`useFrameCallback` with worklet-safe pure engines) or prove with a simulator video that the JS loop holds 60 fps with no hitches during play. Document which you chose and why.

**Losing, lives and game over**
- Real-time games have **lives shown as hearts** in the HUD: 3 by default, 5 with Helper. A hit costs a heart, plays a hit reaction (flash, knockback, sound, haptic) and gives about 1.2 s of blinking invulnerability. At 0 hearts, a **Game over** screen shows the score and best, with **Try again** (instant restart of the same level) and **Map**.
- Fruit Bat Flight in free play was **one hit = game over** in the 2D game, with a best score. The 3D ride, the only version since p1.13 (#197), gives Endless the same hearts as every level.
- Puzzle games lose the original way: Cargo tops out, Reef Builder runs out of moves.
- A loss never removes earned stars, stickers or outfits.

**Helper**
- **Off by default** for the arcade (`emptyArcadeLearner().helper = false`; existing saves keep whatever was stored, but flip a stored default-true to false once via a validated migration flag).
- When on, it means a little slower, 5 hearts and a wider margin, never invincible. It's a small toggle on the level-start card and in pause.

**Difficulty and levels**
- **6 worlds × 8 levels + an 8-level learning world = 56 levels per game.** Stars needed to open worlds: 0 / 12 / 30 / 50 / 75 / 100. World 1, Level 1 must already feel like the real game (a short level, not a tutorial). Teaching happens in the first 5 seconds, by showing.
- Each level ramps within itself (speed and density rise across the level), and each world ramps across its 8 levels. Every world adds one new twist: a new obstacle, pattern or rule.
- **Stars must be earnable but not free.** One star for finishing, two and three for real skill (no hits, collectibles, speed). Document each game's star rules.
- Extend `LevelId`/`WorldId`, the validators, the map and the registry worlds (new world names and palettes for every game), keeping old saves valid. Stars for `w1-1`…`w3-8` and `learn-*` stay as they are.

**Feedback and animation**
- Hero animation sets: idle, move, jump/flap, hit and celebrate, as frame-based or procedural motion (squash/stretch, tilt with velocity, run-cycle legs).
- No text banners over the play area during play. Short pop-ups ("+1", "Nice!") appear away from the hero and fade in under 0.6 s.
- Every action gets a sound, and hits and clears get a haptic.

## Per-game targets

| Game | Must feel like | Concrete targets |
|---|---|---|
| **Fruit Bat Flight** (Flappy) | Snappy, twitchy, fair | Tap **anywhere** to flap, on touch-down. Flap sets an upward velocity instantly (not added). Strong gravity with a terminal velocity. Nose tilts up on flap and down when falling. Constant horizontal scroll that feels brisk at W1-1 (an obstacle about every 1.3–1.5 s). Gap shrinks and speed rises by world, and later worlds add moving gaps, then wind. Ceiling/ground and trunks are hits. Hit: bat tumbles, heart lost, respawn in the gap centre. 0 hearts: game over. Score +1 per gap with a crisp "ding". Level goal: pass N gaps (W1 12–20 … W6 40–60). This row is the 2D game's; p1.13 retired it for the 3D ride. |
| **Lagoon Run** (lane runner) | Fast, readable, polished | **One camera model** (horizon y, focal length, road half-width) drives both the road drawing and every object, so objects appear **on the road at the horizon** and grow along their lane line. Road surface scrolls (stripes or texture). Run cycle (legs and arms). Lane change tween ≈120 ms with lean. Jump arc ≈0.55 s with squash on land. Slide ≈0.6 s. Obstacle *patterns*: two lanes blocked, low/high obstacles, moving crabs. Shell trails to collect. Speed ramps through the level. Hit: stumble, flash, heart lost. Swipes fire mid-move. No instruction banner during play (teach once on the first obstacle with a ghost hand, then never again). |
| **Canoe Cargo** (falling blocks, 3D) | Crisp, immediate | The 3D game replaced the 2D one in CC1.18 (docs/ARCADE_GAMES.md). A 9×14 canoe hold at a Guam dock, with the child's Islander and Poko on the dock. Six of our own Guam cargo bundles from a bag of six; a warm lantern light shows where the bundle lands. Tap anywhere to turn, drag to slide, a slow pull lowers it (20 rows/s), a flick down lands it, each on the next drawn frame. **Lock delay 0.5 s** (0.75 s with Helper) with up to 15 move/turn resets. One steady fall speed per level, from 0.95 s a row at W1-1 to 0.30 s at W6-8. A gold clear flash, then the rows sail as canoes. 3 hearts (5 with Helper); a full hold with a heart to spare brings a Big Wave Rescue that clears the top 6 rows, and stars count rescues. Optional "Show buttons" and "Drag feel" in the Pause sheet. Number Voyage is untimed. |
| **Palm Patrol** (invaders) | Responsive shooter | A 3D grove under a fixed 70° camera. The child's Islander pushes Coco's launcher along one beach rail with the thumb below: a near finger drags with no lag, a far touch sprints there and tosses wait until arrival. Hold to toss a volley every 0.22 s; a quick tap is kept for one volley. Waves swoop in along curves, settle into breathing rows and step down only to a floor (no settled beetle below y 208); sway never speeds up as beetles thin out. From World 2, dives warn for 0.6 s first (aimed at the Islander from World 4), and power-ups fall. A beetle reaching the palms costs a heart; touching the Islander never does. A Crown Beetle on each world's level 8. Aim counts volleys; there is no time par. |
| **Beach Ball** (pong/air hockey, 3D) | Physical, fast, kind pacing | The 3D beach plays every world, Counting Coast and Free Play; the 2D game was retired in BB1.25 (docs/ARCADE_GAMES.md). One 360×600 court on every device. The child's Islander holds their paddle design at the bottom, with Bibi's driftwood paddle (or Player 2's Islander) at the top; each seat keeps its own finger. A touch within 48 u tracks 1:1; a further one glides there at 1,080 u/s. A paddle moving under 40 u/s blocks the ball back at its own speed; a faster one flicks it back at 1.04–1.22× and bends it, and the contact point angles it up to 55°. Speed cap 450 u/s (378 with Helper). Each serve drops in on a shrinking ring for 0.80 s; after a point a 1.80 s breath, then the ball goes to the side that conceded. A 1.60 s celebration on the winning point. Bibi has no random wobble: she reads only the straight path, tires after 6 returns and rests after 8. No screen shake and no hitstop. Free Play steps through six tiers every 4 qualifying points, a new tier waiting until no ball is in play. |
| **Crab Crossing** (forward hopper, 3D) | Snappy hops, a world that keeps going | The child's Islander crouches on touch-down and hops on release; a swipe hops as soon as its direction is clear. Hop 0.15 s with an ease-out, more than half the distance in the first 0.05 s, starting on the next drawn frame. Up to two hops queue. Orthographic camera at 46° elevation and 20° yaw, about 16 rows in portrait and 10 in landscape, with a forward catch-up of about 0.5 s. Rows are generated ahead and difficulty comes from the mix and lane speed, never scroll speed. A car, tram or splash costs one heart (3, or 5 with Helper), each with its own animation and sound and no camera shake, and puts the Islander back on the last rest strip with 1.2 s of protection. No timer, and no penalty for waiting: the camera's slow drift stops before the Islander is 80% down the screen. Kiko hops a row behind as a companion. |
| **Rail Parade** (parade, 3D) | Tight control, never rushed | The child's Islander leads Rilla and the chicks in a 12×16 garden. A swipe turns as soon as the finger has moved 18 points, before it lifts; up to two turns queue. The step is steady inside a level (World 1 starts at 263 ms a square), gliding between squares with a lean into corners. A brief grace pause before the fence, a hedge or the parade (0.08 s, 0.12 s with Helper) lets a late swipe still turn. A bump costs a heart (3, 5 with Helper) with a bonk and no shake, and the line regroups to three and waits for a swipe. Orthographic camera at 65° with no yaw that never scrolls; phones stay upright. Clever Chicks glides one square a swipe in 0.12 s and then waits. |
| **Reef Builder** (block placement) | Tactile | Drag follows the finger with no lag (shared values / gesture handler), lifted above the finger so it's visible. Snap preview, satisfying clear burst. A run ends when no piece fits (lose), with a best score. Later worlds start with blockers. |
| **Shell Song** (Simon) | Musical and clear | Taps respond on touch-down with an instant note and glow. Tempo rises by world. A wrong note costs a heart (3 hearts); 0 = game over. Patterns are longer in later worlds. |

Learning worlds keep their current rules (untimed reading, math choices at a slow pace), but use the same input and animation quality.

## Acceptance (lead QA)

- Unit tests for each engine's new rules: lives, game over, lock delay, DAS, bag randomizer, projection math, level data for all 56 levels, and save migration of old stars and the Helper flag.
- **Simulator video evidence** per real-time game (`xcrun simctl io <udid> recordVideo`) on a Release build: frame-step through the recording and confirm steady motion, objects emerging on the road at the horizon (Lagoon Run), immediate response to touch-down, and a game over reached.
- Full gate, Doctor, an independent review, then build **1.9.0 (15)** to TestFlight.

## Acceptance record (1.9.0 (15))

| Check | Result |
|---|---|
| Shared kit: 56 levels, Helper default off + one-time migration, hearts and Game over, touch-down / auto-repeat / mid-move swipe input, gesture-handler, same-frame events, UI-thread loop | Done (feat/feel-kit), web QA 42/42 |
| Per-game rebuilds | Done for all nine games with web recordings, inspected frames and pacing metrics in `little-island-games-artifacts/island-arcade/feel-*` |
| Fruit Bat Flight ready state | Added after native footage showed a hearts-drain on respawn: "Tap to fly" hover at level start and after each lost heart; gameplay time frozen while hovering; free play still one hit |
| Native Release (iOS 18.5, iPhone 16 Pro simulator, 1.9.0 (15)) | Recorded Fruit Bat Flight, Lagoon Run, Canoe Cargo, Palm Patrol, Beach Ball, Rail Parade, Crab Crossing: each ran on the UI-thread/gesture path without crashes and reached Game over with score/best and Try again. Lagoon objects emerge on the road at the horizon; Cargo falls at W1 pacing with a landing outline; Palm formation marches; Beach rallies score. Evidence: `island-arcade/native-1.9.0/` |
| Independent review | Round 1: two material (zero-heart run after a Helper toggle; soft-drop teleport) + one minor (multi-touch end), fixed in 8a75473 with regression tests. Round 2: two minor (hover advanced gameplay time; fixtures bypassed the ready state), fixed in 5ded892 |
| Full gate | `npm run check` 1,108 tests, typecheck, lint, offline export; Doctor 21/21 |
| Not verified | Physical iPhone/iPad feel and A12 performance, real multi-touch on glass, audio/haptic comfort, VoiceOver, and whether the games now feel right to Leon and the child |
