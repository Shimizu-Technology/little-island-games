# Arcade games

## Shell Song

Feel v2 worker, 28 October 2026, branch `feat/feel-song`, based on `c872d1b`. Sources: `ARCADE_FEEL.md`, `ARCADE_KIT.md`, the feel audit and `full-feel-g5.md`. Shell Song is offline musical memory for the family. The repeat turn is untimed. The shared kit owns learner progress, earned stars, Helper migration, pause, game over and retry; active songs are not saved.

Normal play has three hearts; Helper adds two hearts and 120 ms to each note without showing answers. Each wrong note costs a heart and replays the same phrase, with a short shell shake/dim and the shared hit reaction. Zero hearts shows Game over, score/best and instant Try again. Earned progress survives a loss. Stars: one for completion, two for at most one slip, three for zero slips. Optional replay is free. Learning retains its slow 3,200 ms cadence, unlimited mistakes, phoneme narration, explicit help and untimed picture choice.

There are 56 authored levels. W1 grows a three-shell tune; W2 adds a fourth voice; W3 expands to five/six voices; W4 replaces each completed call with a fresh, longer response phrase; W5 plays twin-note echoes that must each be tapped twice; W6 starts with longer songs and adds two notes per round. The final levels of each world have four rounds. Cadence accelerates after each successful round; mistakes/replays keep that round's cadence and melody. Changing Helper restarts the same phrase at its new tempo without adding slips or refilling damage. W5 uses paired echoes rather than simultaneous harmony because the shared effect player is monophonic.

| Constant, Helper off | W1-1 | W3-8 | W6-8 |
| --- | --- | --- | --- |
| Shells | 3 | 6 | 6 |
| Phrase lengths | 2 → 3 → 4 | 6 → 7 → 8 → 9 | 9 → 11 → 13 → 15 |
| Note onset intervals, ms | 650 → 600 → 550 | 418 → 398 → 378 → 358 | 318 → 298 → 278 → 258 |
| First glow / first repeat turn, s | .45 / 1.75 | .45 / 2.958 | .45 / 3.312 |
| Perfect score | 90 | 300 | 480 |

Automatic onset IDs advance in the pure 60 Hz engine. The loop's event frame calls audio and publishes the glow snapshot together; the note counter retriggers identical consecutive shells. Recall input uses shared `PressControl` on touch-down with a 220 ms manual glow, synchronous rule dispatch and a fresh animation cue on every tap. JS is appropriate here: the shortest finite cadence is 258 ms, the loop carries at most six fixed steps per frame, and there are only six stationary targets. This is event timing, not sample-accurate audio or native latency acceptance. Static shell art is memoized; decorative bounce and note particles use shared animations and honor Reduce Motion.

Feedback lasts 450 ms beside the phase label. The shared measured full-height arena replaces the scrolling Song board. Shell size uses available height, with a 148 px two-row tablet cap and a single row in short landscape layouts. No audio-bank, save-schema, native-directory or release-version changes. No new spoken keys; existing introduction/phoneme/word clips and tones remain the speech path. New twist labels are visible text. Learning pictures appear after the last 220 ms note envelope so the releasing shell touch cannot select a picture beneath it. The untimed picture phase hides its progress row on short landscape screens to keep replay and help fully visible.

Engineering and runtime receipts are in `/Users/leonshimizu/Desktop/ShimizuTechnology/little-island-games-artifacts/island-arcade/feel-song/`. Final QA results and source SHA are recorded there in `REPORT.md`. Native simulators, physical audio/haptics, VoiceOver, A12 performance and family acceptance are not run under the worker brief; the lead owns those checks and integration review.


## Canoe Cargo

Canoe Cargo is a 3D game only. Its 2D version, with the seven-shape set, its turn tables, the flat board and its art, was retired in CC1.18 (#266), after the product owner played build 29 on family devices and accepted the 3D game. Rules live in `src/arcade/games/canoe-cargo/cargo/`, the 3D harbor in `three/`, and the round, lesson and Pause controls in `play/`. Shared progress, map, Helper, pause, results and retry come from the kit; a round in progress is never saved.

**The hold and the harbor.** A wooden canoe hold, **9 columns × 14 rows**, sits at a Guam harbor dock. The child's own Islander stands on the dock and Poko, the cargo captain, waits on his piling; full rows sail away as canoes. Each world is its own Guam harbor in its own light; Number Voyage uses Picnic Harbor and Free Play sails through all six.

**Six Guam cargo bundles.** Our own shapes, drawn from a seeded bag of six (each used once before the bag refills): Twin Crate (2 parcels), Bamboo Plank (3), Corner Basket (3), Lashed Square (4), Canoe Mast (4) and Outrigger Boom (4). Each parcel shows a crate, coconut, fish or taro. A warm golden **lantern light** shows exactly where the bundle will land. Levels show the next 2 bundles and Endless the next 3. The **Deck** keeps one bundle aside, once per bundle until it lands.

**Controls.** Tap anywhere to turn, drag to slide, flick down to land. A slow pull lowers the bundle (20 rows/s, 12.5 with Helper). A landed bundle has 0.50 s to move or turn (0.75 s with Helper), restarted by up to 15 successful moves. Two optional switches in the Pause sheet: **Show buttons** adds five buttons to slide, turn, lower and land (tapping, dragging and flicking always work), and **Drag feel** sets how far one drag slides the bundle: Gentle 0.80×, Standard 1.00× or Snappy 1.25×.

**Worlds.** Six worlds of eight levels: Picnic Harbor, Trade Wind Bay, Moon Tide, Outrigger Passage, Monsoon Harbor and Star Compass Bay. Each level falls at one steady speed, from 0.95 s a row at W1-1 to 0.30 s at W6-8, and asks for more canoes (4 at W1-1, 17 at W6-8). From World 2 on, levels open with rows of weathered stuck crates (one more row each world). From World 3 on, tide rows rise from the keel every few loads: wide gaps in World 3, narrow in World 4, shifting in World 5 and narrow and quicker in World 6. A clear beat flashes the sent rows gold before they sail.

**Hearts and Big Wave Rescue.** Worlds 1–6 and Endless give **3 hearts** (5 with Helper). A high-water warning shows while cargo sits in the top 4 rows. When the hold fills with a heart to spare, a **Big Wave Rescue** costs a heart and clears the top 6 rows; the next bundle waits until the child chooses Continue, then play goes straight on (only coming back from Pause mid-play runs a 3, 2, 1 count). Losing the last heart ends the round.

**Stars.** Stars count rescues, not loads: send the level's canoes with no rescue for 3 stars, one rescue for 2, more for 1. Helper makes each row take 1.25× as long to fall and adds landing time, two more hearts and two loads between tides, for the same stars. Score is 5 a load and 100 a row, with extra for several rows at once and for clears in a row.

**Number Voyage.** Eight untimed learning levels. Bundles never fall on their own; there are no hearts and no tides. Parcels carry 1, 2 or 3, and each level opens with one row of numbered stuck crates around a 4-wide gap. Each level has a sum (9, 9, 12, 12, 15, 15, 18 and 21) and a canoe target (4, 4, 5, 5, 6, 6, 7 and 7). Row totals show as the child slides. A full row that makes the sum sails **two** canoes; one that misses sails one and marks the round helped. A full hold brings a gentle "Tide makes room!" wave, never a loss, and also marks the round helped. Stars: 3 when every row made the sum with no wave, 2 with one missed row and no wave, 1 otherwise. Helper highlights a helpful spot with a lantern shimmer and gives the same stars. A clean round counts as independent learning; a missed sum, a wave or Helper on counts as helped.

**Free Play (Endless).** An empty hold, seven speed tiers of ten rows each (0.80 s down to 0.30 s a row) and tides that start after the first tier. Finish keeps the score; no level stars.

**Show me.** The lesson is a short scripted round of the real 3D game on a proved seed: W2-1 for the worlds (slide, flick, turn and the lantern light filling a gap), and for Number Voyage a round that makes the child's own level's sum.

**Certification.** `npm run arcade:certify` re-proves Canoe Cargo's seed pool with its own bot (`scripts/arcade/prove-cargo.ts`): 8 three-star seeds for each of the 56 levels (48 arcade, 8 Number Voyage), written to `cargo/proved.ts`. Rounds are served from that pool.

## Reef Builder

Feel v3 shares the Cargo worker/base and product sources. Fill rows or columns on an **8×8** reef with three offered original coral pieces. W1-1 asks for **three lines**, starts with only three occupied cells in one row, and offers a line, square and corner. No opening move can finish the level. A tray refills only after all three pieces are used, so preserving room matters.

A dragged piece lifts **72 px** above the finger at **board cell scale**. Gesture-handler and Reanimated shared values track it on the UI thread; React receives hover updates only when the snapped cell changes. The occupied cell grabbed, including the fraction within it, remains the anchor. The same pure `reefDrag` transform determines art, preview and drop. Board measurement excludes decorative borders; phone/tablet cells stay square. Tap a piece then tap a board cell remains the labelled, touch-down alternative. Every coral has the same square plate in the tray, floating piece, preview and board. Version-2 runtime states store a validated appearance ID (0–3) per occupied cell, independently of its number value; empty cells use −1. Placement retains the offered appearance, and clearing removes both value and appearance. migrateReef upgrades only strictly valid legacy states into a new object, preserving their prior appearance and original data. Runtime boards are still not persisted; earned-progress saves are unchanged. Cancelled drags cannot place.

| Normal tuning | W1-1 | W3-8 | W6-8 |
| --- | ---: | ---: | ---: |
| Lines to clear | 3 | 9 | 15 |
| Starting occupied coral cells | 3 | 3 | 3 |
| Permanent rocks | 0 | 0 | 6 |
| Initial shape-pool size | 7 | 10 | 11 |
| Three-star moves, seed-42 fixture | 10 | 21 | 37 |
| Two-star moves | 14 | 25 | 41 |

W1 offers varied short pieces; W2 expands the corner/long-piece pool; W3 adds the large rectangle and cross-planning; W4 adds two rocks; W5 uses four rocks to make winding channels; W6 scatters six rocks while preserving six open columns. Rocks occupy cells and block clears along their own rows/columns; they cannot disappear in a clear. The shape pool grows after each three trays within a level, bounded by the eleven original shapes. Targets ramp within each world.

**No offered piece fits = Game over**, including with Helper, even if empty cells remain. Helper's **Show a fit** selects a legal placement and preview; it never replaces pieces, clears cells, revives a loss or changes star thresholds. Free play Finish is a voluntary stopped result. A **160 ms** flash retains cleared-cell positions, fish launch from the actual rescued cells, and the local score pop fades by **450 ms**. Input continues during effects. Reduce Motion keeps a still flash and suppresses travel.

Stars: one for clearing, two within `goodMoves`, three within `greatMoves`. All 56 pars come from replayable deterministic fixtures in `tests/fixtures/puzzle-feel.json`; the fixtures assert the saved score/line/move outcome and Helper parity. These are feasible planning benchmarks, not optimality proofs. Number reefs remain turn-based and clear when rows/columns total ten, with wrong sums marking helped learning credit. Both games retain the shared validated per-learner earned-progress format; no in-progress runtime state is persisted.

### Feel puzzle verification (historical v2)

Agent-executed web QA, gate logs, recordings, frame sequences and `metrics.json` live outside Git at `little-island-games-artifacts/island-arcade/feel-puzzle/`. The final external report records the tested source, scenario statuses and limitations. Native simulators were prohibited; native touch, physical A12 performance, VoiceOver, audible/haptic comfort and family acceptance are **not run**. No PR, merge, version bump, audio generation or public release is part of this worker task.

## Fruit Bat Flight

Feel v2 · 28 October 2026 · `feat/feel-scroll`, based on `c872d1b`. Sources: `ARCADE_FEEL.md`, the feel audit, shared `ARCADE_KIT.md`, and the full-feel-g1 brief. Private offline family play; native builds and family acceptance remain with the lead. This section supersedes the earlier scrolling-game rules and receipt below.

Touch anywhere in the sky or Flap on **touch-down**. Each down sets upward velocity to −0.65 arena heights/s; gravity is 1.9 heights/s² and falling is capped at 1.2 heights/s. The bat tilts from −25° to +65°, articulates its wings for 120 ms, tumbles on a hit, and celebrates a clear. Helper uses 1.75 gravity, a 4% gentler flap, 12% slower scroll and an extra .06 height of opening. Four recycled palm slots and a uniformly scaled **390×660** arena keep collision geometry and art consistent on phone/tablet, with letterboxing as needed.

| Constant, Helper off | W1-1 | W3-8 | W6-8 |
| --- | ---: | ---: | ---: |
| Successful gaps to clear | 12 | 32 | 60 |
| Starting scroll, arena widths/s | .360 | .442 | .544 |
| Gap spacing, arena widths | .50 | .48 | .45 |
| Opening cadence, seconds | 1.389 | 1.086 | .827 |
| Base gap, arena heights | .360 | .3035 | .2345 |
| First trunk contact, seconds | 1.439 | 1.172 | .952 |

There are **56 levels**: six eight-level arcade worlds and eight math levels. W1 starts at 12 gaps and reaches 20. W2 adds staggered high/low palms; W3 moving gaps; W4 vertical gusts; W5 breathing openings and quicker moving gaps; W6 pulsed scroll alongside the tightest openings. Level speed rises 12% as successful gaps accumulate. W5–W6 openings breathe ±.01 height; W6 scroll pulses ±3.5%, so the table gives t=0 opening values. Wind and centre motion are seeded/clocked, never random frame-to-frame jumps. The next centre is bounded against the previous palm.

The bat hovers ("Tap to fly") at the start of a level and after each lost heart; the world and the protection timer wait for the next tap. Arcade levels start with **3 hearts**, or **5 with Helper**. A trunk, ceiling or ground hit spends one heart, gives 1.2 s of protection, tumbles briefly and respawns near the upcoming opening; the world keeps scrolling and the hit awards no progress. At zero hearts the shared Game over screen offers score/best, immediate Try again and Map. **Free Flight is one hit even with Helper**, scoring **+1 per successful gap**. Voluntary Finish remains available. Old saved bests retain their original numeric values; this worker does not rewrite historical scores or earned progress.

Stars: one for clearing; two for clearing with at most one hit; three for **zero hits and at least ceil(.85 × target) fruit**. Each centered successful gap collects one fruit. These goals are shown before play and exercised by deterministic legal-input fixtures. Stars are performance rewards, never currency. No round positions enter saves.

Number Canopy keeps slow three-choice arithmetic, same-fact retries, unlimited attempts and helped-credit tracking after a wrong answer. No reading is timed. Controls, rules, safe rehearsal and live play use the same pure engine. Shared tone/haptic and hit feedback apply; Reduce Motion removes wing/tilt/tumble decoration and particles while preserving necessary gameplay movement. Score pops sit above/right of the bat and expire within 450 ms; no instruction banner covers play.

Both scrolling games run fixed 60 Hz pure steps on **`useArcadeUiLoop`**, using worklet-safe transitive functions. A bounded serial command mailbox consumes fast downs once in order. Shared-value poses update every rendered frame; HUD/event snapshots use the shared immediate-event path. Memoized static art layers and articulated rigs do not receive clock snapshots. No dependency, native project, audio bank or save-schema changes.

## Lagoon Run

Lagoon Run now runs on the 3D board (`src/arcade/games/lagoon-run/three/Board3D.tsx`, built on the shared 3D kit in `src/arcade/kit3d/`); see `docs/LAGOON_RUN_3D.md`. The 2D pinhole/Skia board (`LegacyRunBoard`) described below has been retired, and this section is kept as the historical feel-v2 record.

Same feel-v2 scope and source as Flight. **One pinhole camera** projects the road edges, lane lines, moving stripes, hero contact point, shadows, shell trails and every obstacle. Horizon y=.32H; contact y=.84H; road half-width=.46W; lanes are ±⅔ of that half-width. Perspective factor is `z / (2 − z)`; z=0 is the common horizon and z=1 the collision plane. Every sprite uses a compensated bottom-centre anchor. Objects are clipped before the horizon, appear within the road, and grow along its lane lines. The uniform 390×660 arena preserves these relationships on phone/tablet in either orientation.

| Constant, Helper off | W1-1 | W3-8 | W6-8 |
| --- | ---: | ---: | ---: |
| Successful rows to clear | 14 | 31 | 46 |
| Starting depth speed/s | .420 | .517 | .631 |
| Row spacing, depth | .640 | .596 | .530 |
| Opening cadence, seconds | 1.524 | 1.153 | .840 |
| First contact, seconds | 2.000 | 1.625 | 1.331 |
| Contact motion, arena widths/s | .739 | .910 | 1.111 |

W1 introduces coconuts and two-lane blocks after the first three rows. W2 adds high fronds/lines; W3 moving crabs; W4 mixed low/high two-lane patterns; W5 crabs sweep between adjacent blocked lanes; W6 occasionally adds a low obstacle in the shell lane, requiring a timed jump. A safe collectible lane remains available in earlier worlds. Crossing crabs cannot sweep through the unblocked shell lane. Speed rises **18% within each finite arcade level**; Helper slows it by 12%. The 56 authored levels include eight slow, unlimited-retry arithmetic levels.

Swipes trigger while the finger crosses **20 physical pixels**, without waiting for release. Arrow controls fire on down. Lane changes ease out over **120 ms**, with lean and interruption from the current visible pose. Jump is **.55 s**, with a sine arc and 130 ms landing squash; slide is **.60 s**, with a folded-limb crouch. The runner has an alternating ~8 Hz run cycle, stumble, hit flash and raised-arm clear pose. Collision checks use the interpolated visible lane and actual jump height (above .42 of the arc), rather than granting immediate immunity at jump start. Shell trails contain three shells: a successful row gives 10 points plus 30 for following the trail. Local +10/+40 pops reflect the actual award and fade by 450 ms. The only initial demonstration is a small, fading gesture cue; there are no repeated instruction banners.

Shared hearts and failure rules match Flight levels: 3/5 hearts, 1.2 s protection, no paused world motion on impact, terminal Game over/score/best/Try again/Map, and monotone earned progress. Stars: one for clearing; two for at most one hit; three for **zero hits and ceil(.85 × 3 × target) shells**. W6 requires both lane planning and jump timing for three stars. Free Run permits voluntary Finish and shared local bests. Learning rows repeat the same fact after errors, spend no hearts and mark the round helped.

Current feel-v2 verification is recorded in the worker report and `island-arcade/feel-scroll/` evidence folder. Native/simulator, physical A12 performance, VoiceOver, audio/haptic comfort and child acceptance are separate lead/operator gates.

### Feel-v2 verification receipt (both games)

Agent-executed touch Chromium on runtime code `24203f3`: **16/16 required game/scenario/viewport entries passed** at 390×844 and 1024×768. Both games cleared W1-1, W4-1 and learning level 1, saved stars and returned to the map after reload; deliberate game overs retained earlier stars and Try again restored full hearts. **10/10 supplemental entries passed**: touch-down flap and mid-move swipe while the finger remained down, jump/duck poses, pause freezing, persisted five-heart Helper, mid-round reload, full-size controls at 768×1024 and 844×390, Reduce Motion, and one-hit Helper Free Flight with a positive saved best/family score and one-heart retry. The two offline clears passed after explicit service-worker readiness/reload, with the exact owned server stopped and browser networking disabled (5,850 cached entries).

Frame inspection found a fatal Flight hit respawning before its tumble. Final runtime `e9271a1` keeps the impact position; **4/4 focused final-code phone/tablet level/free-play death retests passed**, including a measured zero jump at the terminal pose and correct retry hearts/bests. Use `videos-impact/` for the final fatal reactions; the earlier loss videos retain the superseded reaction. Clears, camera, inputs and offline paths are unchanged by that fix. Deterministic legal inputs earn three stars on **all 112 authored levels** (`fixtures.json` and the regression suite).

Final runtime full gate: `npm run check` passed typecheck, lint, **918 tests / 60 files**, and production export. Doctor **21/21**; advisory Impeccable 4.6.0 `[]`. The required matrix measured Mac web rAF scheduling p95 **9.0–9.3 ms**, maximum **108.4 ms**, with **one >25 ms interval** while recording/screenshooting. This is scheduling evidence, not GPU presentation or native performance proof. Both production engines use the shared UI-thread option; the dev overlay samples UI frame scheduling.

Evidence: `/Users/leonshimizu/Desktop/ShimizuTechnology/little-island-games-artifacts/island-arcade/feel-scroll/` contains the ledgers, scripts, 22 videos, frame sequences, pacing metrics, deterministic fixtures, gate logs and final report. Initial export-overlap/harness failures and the first offline-readiness failure remain under `attempts/`; corrected retests passed. Native Release, physical A12/family feel, VoiceOver, audible/haptic comfort and independent final-code review remain with the lead. No simulator, dependency, voice-bank, global Store/validation or app-version changes; no new speech keys. Owned browsers and previews are stopped; no runtime resource is handed off. The branch/worktree is retained for integration; no PR or merge.

Lead integration notes outside this slice: old Flight bests keep their original numeric units while new runs score one point per gap. Shared `registry.ts` still calls W6 Flight “paired palms”, and `plays.tsx` learning copy says flight/run waits while choosing, although these math worlds move slowly with unlimited retries. Align that shared copy and choose any historical-best migration centrally; this worker preserves the original saved data and edits only its owned paths.

### Historical pre-feel-v2 receipt (superseded rules)

### W6 web QA receipt (both games)

Agent executed on isolated Chromium touch contexts, 27 October 2026. Primary mechanics matrix: `ac1c1da`; rear-view character/orientation checks: `de267ee`; final scene feedback and profiling: `71f31c5`. `build-manifest.json` in the evidence folder records the final web bundle hash. Functional runs use a controlled clock that executes every animation frame; frame measurements use the real clock. Pure engines choose legal inputs in Flight, while Lagoon follows visible shells and math portals through touch input. No result or saved star is injected. The primary save receipts contain three earned stars for the first level of every world in both games.

| Per-game scenario | 390×844 touch / Reduce Motion | 1024×768 touch / normal motion | 768×1024 and 844×390 touch |
| --- | --- | --- | --- |
| Map → start/teaching → play → result → saved stars | Passed | Passed | Passed; final character art and rehearsal |
| Every world reachable through grown-up unlock; first level of all four worlds cleared | Passed | Passed | First normal level repeated |
| Learning world + wrong/help/correct optional chest; sticker and practice note saved | Passed | Passed | Chest skip retained rewards |
| Helper on; Helper-off deliberate failure and retry to a saved clear | Passed | Passed | Helper-on completion repeated |
| Pause/settings; browser visibility loss latches Resume; reload starts at map with progress retained | Passed | Passed | Not separately repeated |
| Touch sky flap / four-direction runner swipes; keyboard; outfit closet | Arrow controls in primary matrix | Arrow controls in primary matrix | Passed; saved Sun hat and visible pose responses |
| Free play: positive score, local player name, voluntary finish, saved family board | Kit gates covered by pure tests | Kit gates covered by pure tests | Passed for both games in both orientations |

Primary ledger: **26/26 cases passed** (`qa-ledger.json`). Orientation/input/closet/skip/free-play ledger: **20/20 passed** (`extra-ledger.json`). Browser visibility was simulated through the browser event boundary; this does not establish native AppState behavior. Native, physical family touch/VoiceOver, audio comfort, and A12 GPU/presented-frame acceptance are **not run**, per the worker's explicit no-simulator scope. The lead still owns independent final-code review and integrated/native acceptance.

Final web export, Mac Chromium, 1024×768 touch; two-second warmup and twenty-second sample per scene. Helper on. The math samples stress the maximal portal pool and retries; they are not claims of clearing level 8. These measure JS requestAnimationFrame scheduling, accompanied by the kit overlay, rather than GPU presentation.

| Game | Scene | Frames | Mean fps | p95 interval | Maximum | >25 ms |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| fruit-bat-flight | w3-8 | 2394 | 119.70 | 9.20 ms | 58.90 ms | 1 |
| lagoon-run | w3-8 | 2400 | 120.00 | 9.00 ms | 9.40 ms | 0 |
| fruit-bat-flight | learn-8 | 2394 | 119.70 | 8.90 ms | 58.60 ms | 1 |
| lagoon-run | learn-8 | 2400 | 120.00 | 9.00 ms | 10.70 ms | 0 |

The two isolated Flight intervals around 59 ms remain in the receipt; p95 meets the kit's 16.7 ms scheduling budget. No physical-device smoothness claim follows from this Mac result. Final sprites remain bounded, with decorative camera movement off under Reduce Motion. `profile.json`, `profile-learning.json` and the corresponding PNGs preserve the overlay and measurements.

Engineering: final typecheck and lint pass; **708/710 full-suite tests pass**, including **17 new engine/content/validation tests** and legal completion of all 64 authored levels. The two failures are unchanged base voice-bank completeness tests: the live base manifest contains 2,860 lines per voice, while the protected generated bank/receipt contains 2,766. The difference is the base's 94 board-classics lines; the worker changed none of those inputs and did not stage its four pending arcade lines into the live manifest. `audio-baseline.json` records that comparison. `npm run check` therefore **fails** at those two tests; web export passes separately. Doctor passes **21/21**. Advisory Impeccable 4.6.0 scan returns `[]`. This branch does not claim a passing full gate or completed independent review.

Retest history: initial QA navigation overlapped an export and received a transient 404; the completed export was then used exclusively. The harness originally read a nonexistent switch attribute instead of its checked property, then a mirrored runner controller attempted moves after its model had finished; both harness faults were corrected. The final controller follows visible shell/answer positions using real touch input and all primary cases passed. Original failure receipts remain beside the final ledgers. Live left/right buttons and lane taps were independently verified in `input-probe.log`; no app input defect was found.

Speech remains pending in `scripts/arcade-speech.json`: `arcade-flight-intro`, `arcade-flight-math`, `arcade-run-intro`, `arcade-run-math`. No speech or other audio assets were generated or edited. Missing clips keep the visible instructions and kit tones/silence.

Final-source offline receipt (`71f31c5`, export cache `little-island-4097a05037a0`): **4/4 passed**. Separate 390×844 and 1024×768 touch contexts each cached 5,570 entries; the exact owned preview process was terminated with SIGTERM, then browser networking was disabled. Both games cold-loaded, played the first normal level to a visible clear and saved a new distinct round. `offline-ledger.json`, `offline.log` and four `offline-*.png` files preserve the outcome. This also retests final foreground input/result flow after the last decorative feedback change.

Resource disposition: no Metro or simulators were started. Preview PID 77506 was stopped before offline checks. All scoped Playwright browsers/contexts were closed, and the owned T3 preview tab was closed and released. The worker's clean branch/worktree is retained for lead integration; no PR, merge, native release, or public publication was performed. No runtime resource is handed off.

## Rail Parade

The child's own Islander leads a parade through a 3D garden: Rilla the Guam rail walks behind them, and the chicks they gather join at the tail. The code is in `src/arcade/games/rail-parade/`: pure rules, levels, the planning bot and the proved seeds in `parade/`, the three.js garden in `three/` on the shared arcade 3D kit, and the join to the app in `play/`. The old flat 2D board, its sprites and its sounds are gone. Every level carries `rulesVersion: 3`.

**The parade.** A swipe anywhere turns the parade as soon as the finger has moved 18 points one way, before it lifts, and a finger that keeps going can turn again. Up to two turns queue, and a turn straight back is refused. The parade glides from square to square and leans into corners. Each mango gathered adds a chick at the tail, worth 40 points. At the start, and after every regroup, the parade stands still as a line of three (the Islander, Rilla and one chick) and waits for the first swipe. The keyboard on the web (arrows and WASD) sends the same turns.

**The garden.** Every arcade level is a 12 by 16 garden with a fence around it. Its step time is steady inside a level, never ramping as chicks join. A world's levels go from its first step time to its eighth in even steps, and one more chick is needed every second level. Hedges never touch the outer ring, the bottom two rows or the snake's row, and every open square has at least two ways out. From World 1, level 5, the brown tree snake patrols one row near the top. It treats Rilla and the chicks as a wall, so it turns back or waits instead of crossing the parade.

**Worlds.** Each of the six worlds has its own layout and look, and `tests/parade-worlds.test.ts` checks every layout rule:

| World | Chicks (level 1) | Step (level 1 → 8) | Its own idea |
| --- | ---: | --- | --- |
| Garden Parade | 6 | 263 → 245 ms | Open sunlit lawn; the snake arrives at level 5 |
| Fern Valley | 9 | 242 → 224 ms | Two fern islands in the middle to loop around |
| Firefly Grove | 12 | 221 → 203 ms | Staggered fern pockets in a twilight grove, with fireflies |
| Bamboo Bend | 15 | 200 → 186 ms | Two parallel bamboo rows with wide turns at both ends |
| Mango Maze | 18 | 184 → 177 ms | Four grove blocks that make figure-eight loops |
| Sunrise Nest | 21 | 176 → 172 ms | Stepped terraces that curl the parade through two turns |

`docs/ARCADE_BOUNDARIES.md` lists every level's step, chicks, hedge squares and snake. `npm test` fails if one gets easier without a written reason.

**Fairness.** A planning bot plays the real engine with a 0.35 s reaction delay and at most four inputs a second. Every seed a level serves is proved with Helper off and on: the bot brings every chick to the nest with no bump. Each level serves eight such seeds, and Endless serves eight seeds proved to 60 chicks. `npm run prove:parade` writes them to `parade/proved.ts` and proves them again. Its fingerprint covers only the `parade/*.ts` files, and `tests/parade-proofs.test.ts` checks it. Nothing else is served. A mango appears at least two steps from the Islander.

**Hits and hearts.** Three hearts, five with Helper, in Endless too. Just before the fence, a hedge or the parade itself, the parade pauses briefly so a late swipe can still turn: 0.08 s, or 0.12 s with Helper. A real bump costs one heart with a comic bonk and no screen shake. The line regroups to three on a clear runway at least four squares long, and the gathered chicks still count. It then waits for a swipe, with 1.2 s of protection once it moves. A protected touch on the snake stops softly and regroups instead of passing through. Out of hearts, the round ends after a short beat, and the level awards no stars. Waiting costs nothing: the parade stays still until the child swipes.

**Helper.** Each step takes 1.25 times as long, so the parade moves at 0.8 of its speed. Helper also gives five hearts and a wider pause before a bump, for the same stars. A round counts as helped only when Helper was on at some point in it.

**The camera.** The camera is orthographic, tilted 65° above the garden and square on, with no yaw. It never scrolls, zooms or shakes: the whole garden is always on screen, under the slim top bar. Phones stay upright for the whole Rail Parade screen, and leaving the screen gives back the app's default rotation. iPads and the web turn freely, and the garden is framed again for the new shape without changing the round.

**The arrow pad.** Off until the child turns on "Show arrows" on the Pause sheet, which is saved as Rail Parade's own setting. When it is on, the garden makes room for a band of arrows along the bottom in portrait, or down the right side in landscape. With a screen reader running, the pad shows anyway.

**Goals and score.** Every level has three stars: bring the level's chicks to the nest; do it with at most one bump; do it with no bumps. The card and the engine read the same numbers.

**Endless.** One fixed open figure-eight garden with two small fern clumps and a four-square snake. It starts at 238 ms a step and gets 11 ms quicker every 10 chicks, until it stops getting quicker at 60 chicks. The line draws at most 40 (the Islander, Rilla and 38 chicks), and the count keeps going. Rilla cheers every 10 chicks, and again when the chosen player passes their own best on the family board. A Finish button ends the run and keeps the score.

**Clever Chicks.** Eight untimed levels in a 10 by 10 garden with no hedges, snake or hearts. Levels 1 to 4 count on by ones, twos and fives. Levels 5 to 8 spell a pictured three-letter word, one letter on each tile. One swipe glides one square in 0.12 s, and then the garden waits. The next right tile lands two to six steps from the Islander, with a wrong tile at least two steps away. The fence and the parade itself are soft stops. A wrong tile bounces the Islander back, costs nothing and leaves the tiles where they were. Stars are for finishing, finishing with at most one wrong tile, and finishing with none.

**Dares.** "6 chicks in a row" (W1-5) and "12 chicks in a row" (W4-3) count chicks gathered in a row without a bump. Their slots, bank, hash and every frozen catalogue field are unchanged from earlier builds.

**Rilla.** "Show me" plays a short round of the real engine: the child's Islander leads Rilla and a chick, with one still picture under Reduce Motion. Level cards, the map and Pause show the child's Islander leading Rilla, who wears the saved outfit, with a chick behind her. On the result card, Rilla and her chick stand beside the Islander. The closet still says "Dress Rilla", at the same star counts. The shelf and Home icon show the Islander leading Rilla and her chicks. Old saves keep their stars, bests, outfits and dare marks, including records made on the 2D board, and nothing is rewritten on load. In test builds the Pause sheet shows a frame meter (Little Island Dev only).

Motion and frame rate are judged on a device. `docs/QA.md` lists the phase 1 gate journeys.

## Crab Crossing

The child's own Islander hops forward across Guam in 3D, and new rows keep appearing ahead. Kiko the land crab hops along a row behind and a column to the side. He never blocks the Islander, never gets hit and moves off any square the Islander is hopping to. The code is in `src/arcade/games/crab-crossing/`: pure rules in `crossing/`, the three.js world in `three/` on the shared arcade 3D kit, and the join to the app in `play/`. The old flat 2D board is gone.

**The hop.** The Islander crouches the moment a finger touches the screen and hops forward on release. A swipe hops left, right or back as soon as its direction is clear. A hop takes 0.15 s, eases out, and covers more than half its distance in the first 0.05 s. Up to two hops queue, so a burst of taps gives a burst of hops. The Islander turns to face the way they hop. Palms, hibiscus, boulders and mangrove clumps block with a soft bump and no penalty. The on-screen arrows, the keyboard (arrows, WASD and Space) and the web's touch and mouse all send the same hops.

**The world.** A seeded generator builds the rows in bands: rest strips of sand or grass (1–2 rows), roads with island cars and the Håfa Adai bus (1–4), tram crossings (1), and the lagoon with logs, rafts and canoes to ride (1–4). The playfield is 9 columns wide, with scenery closing both sides. A tram rings its bell and flashes its light at least 1.5 s before it arrives, or 2.5 s with Helper. A log is a ride, not a place to rest: being carried off the edge is a splash. Neighbouring water rows drift in opposite directions. Every rest strip has an open way on, and an Islander who lands more than 1.25 s from the edge always has a way up within 3 s. The child can hop back as far as 8 rows behind the furthest row they reached.

**Worlds.** Each of the six worlds has its own idea, and a test checks it on every served seed:

| World | Its own idea |
| --- | --- |
| Sunny Coast | Roads and wide, slow logs; trams from level 5 |
| Canoe Lagoon | Most hazard rows are water; canoes are the main ride |
| Moonlit Tide | Night light; the highest share of tram rows |
| Mangrove Channels | The widest lagoon bands (3–4 rows); mangrove clumps leave two ways through |
| Rainy Coast | Rain; the widest mix of road speeds, with two or more vehicle kinds in each road band |
| Sunrise Sandbar | The only hazard runs of 6 rows, broken by single sandbar rows |

Difficulty comes from the mix and lane speed, never from scroll speed. From W1-1 to W6-8 the distance grows from 30 to 90 rows, rest strips fall from 60% of rows to about 25%, and lane speeds rise. Hazard runs stop at 4 rows in Worlds 1–2, 5 in Worlds 3–5 and 6 in World 6. `docs/ARCADE_BOUNDARIES.md` lists every level, and `npm test` fails if one gets easier without a written reason.

**Fairness.** A planning bot plays the real engine with a 0.35 s reaction delay. Every seed a level serves is proved with Helper off and on: crossed with no bump, and finished with three stars. Each crossing level serves eight such seeds (`crossing/proved.ts`, written by `npm run crossing:prove`). Endless joins only stretches the bot proved at the slowest and fastest speeds they can appear at.

**Hits and hearts.** Three hearts, five with Helper. A car, a tram and a splash each have their own animation and sound, with no camera shake. A hit costs one heart and puts the Islander back on an open square of the last rest strip they stood on, with 1.2 s of protection. Out of hearts, the round ends after the hit animation, the level awards no stars, and one tap plays again. Nothing is lost for stopping to think. After 8 s without input on a rest strip a frigatebird circles overhead with a "Hop!" cue, at most every 20 s, and it changes nothing in the game.

**Helper.** Cars, trams, logs, rafts and canoes move at 0.8 of their speed. Helper also gives five hearts, a longer tram warning and no camera drift, for the same stars. In Number Lagoon it highlights the next stone.

**The camera.** The camera is orthographic, at 46° elevation and 20° yaw. Portrait shows about 16 rows and landscape about 10. It catches up forward with a time constant of about 0.47 s and follows sideways within 0.3 s. While the child waits it drifts forward at 0.45 rows a second until the Islander sits 80% down the screen, then stops. It never moves the Islander or ends the run. There is no drift with Helper, with Reduce Motion or in Number Lagoon. If the Islander would sit lower than 85% down the screen (after a hit, a hop back or a turn of the device), the camera eases back until they sit at 80%. With Reduce Motion it cuts there instead.

**Goals and score.** Every crossing level has three stars: reach the level's distance; reach it with at most one bump; reach it with no bumps and the level's shells (about one shell for every three rows, with at least a third more placed than the goal asks for). The card and the engine read the same numbers. Each new row scores 10 points, so ten rows score 100, the same distance as one crossing in earlier builds. A round counts as helped only when Helper was on.

**Endless.** Endless starts as gently as W1-1 and gets harder by distance until row 150, where its lane speeds reach W6-8's and stop. The scenery moves to the next world every 50 rows. A Finish button ends the run and keeps the score. The player name chosen on the card gets a mark on the ground at its best Endless row.

**Number Lagoon.** The eight counting levels keep their number patterns: count on, count back, and count on and back by 2 and by 5. Walkway rows alternate with rows of three stepping stones, one of which is next in the pattern. Sideways hops along the walkway are free, and only a forward hop onto a stone is an answer. A wrong stone bounces the Islander back to the walkway, costs no heart and leaves the same three stones. Water beside the stones only stops the Islander with a soft bump. Stars are for finishing the pattern, finishing with at most one wrong stone, and finishing with none. There is no traffic, drift, timer, idle bird or lost heart, and with Helper on the next stone is highlighted. The round counts as helped when Helper was on or any stone was wrong.

**Dares.** "One clean stretch" (W2-2) and "Two clean stretches" (W5-3) count stretches of 10 new rows in a row without a bump. Their slots, bank, hash and every frozen catalogue field are unchanged from earlier builds.

**Around the game.** "Show me" plays a short round of the real engine: the Islander, with Kiko, crosses a road and rides a log. Level cards, the map, Pause and results show the child's Islander with Kiko beside them, or the Islander alone in Number Lagoon. Kiko's closet still dresses Kiko, at the same star counts. Old saves keep their stars, bests, outfits and dare marks, and nothing is rewritten on load. In test builds the Pause sheet shows a frame meter (Little Island Dev only).

Motion and frame rate are judged on a device, because the simulator shows only the first 3D frame. `docs/QA.md` lists the gate journeys.

## Grid games: Feel v2 verification (historical), 28 October 2026

This receipt covers the 2D Rail Parade and Crab Crossing boards, both since replaced by 3D games. It is kept as history only.

Final gameplay source `e7c1388`, cache `little-island-e4e1b7e06ca5`, Node 22.22.3. `npm run check` passed typecheck, lint, **918 tests / 60 files** and production web export (5,848 bundled resources). Doctor passed **21/21**; the advisory Impeccable 4.6.0 scan returned `[]`. The final receipt commit changes documentation only.

**42 scoped web dimension/fixture entries passed**, executed by the agent in isolated touch Chromium contexts. The 16 required recordings cover both games at 390×844 and 1024×768: W1-1 clear with three saved stars, actual zero-heart game over and same-level retry, W4-1 play, and learning level 1 clear with saved progress. The 20 additional entries cover 768×1024 / 844×390 controls, portrait Free play Finish, down-before-release and mid-move swipe input, Helper choice/reload/five-heart HUD, a held winning touch through release, saved-star map/reload, and scheduling. Four separate real-time pause cases verify unchanged sprite transforms while paused and renewed movement after Resume. Two final Rail learning checks verify 16–17 intermediate positions on the winning 120 ms step and its exact final tile while the finger stays down. General journeys were recorded on `52271f4`; affected Rail learning clears and held-win checks were retested on `e7c1388`, with per-entry source IDs in the ledgers. W4 video is a short played sample, not a browser clear of every late level; all 112 levels clear through deterministic engine fixtures.

Each recording has twelve extracted native-size 25 fps frames and a contact sheet, all inspected by the worker. They show intermediate cell/hop positions, Rail corners and continuous lane movement, plus local hit effects and blinking protection. Result screenshots and save receipts establish the clears and losses separately from motion samples. Evidence is outside Git in `/Users/leonshimizu/Desktop/ShimizuTechnology/little-island-games-artifacts/island-arcade/feel-grid/`: `qa.json`, `extra-qa.json`, `pause-qa.json`, `video/`, `frames/`, `frames.json`, `frame-review.json`, `metrics.json`, gate logs and the capture scripts.

Mac Chromium scheduling after warmup: Rail W1-1 played clear, **1,408 intervals, 119.41 fps, p95 9.1 ms, max 66.2 ms, one >25 ms**; Crab W6-8 moving lanes, **2,392 intervals, 119.65 fps, p95 9.0 ms, max 58.1 ms, one >25 ms**. The longer intervals remain in the receipt. These are JS rAF scheduling measurements, not GPU presentation, native UI-runtime isolation or physical-device acceptance.

QA caught and fixed a winning touch reaching the newly mounted result menu, a portrait-tablet HUD overlapping the header, and the last learning move retaining its previous pose. The final learning step now has an independent 120 ms visual clock before celebration, and its completed distractor is removed rather than displaying an expired number. Clears now retain the control until finger-up and then show a 300 ms celebration; measured-height caps keep the HUD and Finish reachable. Earlier capture faults (remote video retrieval, route-model catchup and compressed scheduled input) and failed attempts remain beside their final retests. The final required and extra ledgers contain no failed or unrun entries.

No new speech keys, voice assets, packages, save schema or protected integration files changed. Shared grid edits were `grid/Art.tsx` (memoized backdrop and exact-width lane art), the shared grid controls (repeat/keyboard and touch-release tracking) and a new shared grid feedback file (450 ms local effects); the controls and feedback files have since been removed. Native/simulator/Android, VoiceOver, physical sound/haptics and family acceptance were not run; the brief forbids simulators. Independent final-code review, combined native acceptance and release remain with the lead. No PR, merge, release or public publication was performed. Owned browser contexts/processes and preview are cleaned; no Metro, simulator, emulator or container was started, and no runtime resource is handed off. The branch/worktree is retained for integration.

## Grid games v1 verification receipt (historical)

This receipt also predates the 3D crossing: its Crab Crossing rows describe the retired 2D board.

Full matrix and supplementary source `1181fd80f2dd7e1fae25a3e230d697770db41f33`; final application source `02c2ad4127c7fcda85471cc0871e525b2216fb6c` adds safe-area sizing. Zero-inset web geometry is unchanged. Node 22.22.3; Chromium export on the Mac host, using the brief’s Chromium executable and isolated touch-enabled contexts. Agent-executed QA; no simulators, Metro server, native builds or public publication. `tested-build.json` binds the source to the exported bundle SHA256.

`qa.cjs` / `qa-ledger.json` contain 36 passed records, including two fixture preflights; `extra.cjs` / `extra-ledger.json` contain ten passed supplementary cases. All moves and questions went through actual UI input. The main matrix uses a controlled clock and a fixed RNG seed for repeatability, including React Native’s delayed quick-tap dispatch. Performance samples use the normal browser clock. Phone QA enables Reduce Motion; tablet QA uses normal motion. Sound was turned off through the grown-up UI; all goals and feedback stayed visible.

| Required flow, both games | 390×844 web | 1024×768 web | Native / physical |
| --- | --- | --- | --- |
| Home → Arcade → map → teaching → play → result → chest → saved sticker/notes | Passed | Passed from Arcade lobby | Not run; worker brief excludes simulators |
| Grown-up unlock; first level in every world to saved three-star result | Passed | Passed | Not run |
| Rail counting and pictured-word learning; Crab count on, count back and skip count | Passed | Passed | Not run |
| Helper on/off, actual collision failure and fresh retry | Passed | Passed | Not run |
| Pause, teaching sheet, simulated visibility return latches pause, reload restarts round with earned stars retained | Passed | Passed | Native interruption / termination not run |
| Portrait 768×1024 / landscape 844×390 actual learning results, both games | Passed supplemental | Passed supplemental | Native rotation / large text not run |
| Touch swipe and keyboard each move one square; untimed scene stays still | Passed supplemental | Not separately repeated | Physical touch / VoiceOver not run |
| Outfit save, new learner isolation, scored named free-play finishes | Passed supplemental | Not separately repeated | Not run |

The initial QA harness attempts are retained: a continuously bouncing node required an explicit touch target; the chest helper read the visible word/equation instead of relying on unsupported selected-state attributes; sheet closing and quick taps needed their real dispatch delay under the controlled clock; the outfit fixture first needed twelve earned stars. A duplicate SVG gradient ID found during visual QA was fixed before the final run. No product failure remains in the final ledgers. Screenshots and profile video retain the motion evidence.

Engineering: `npm run check` passes typecheck and lint, then reports **767 passed / 2 failed across 51 files**. Both failures are inherited `tests/neural-audio.test.ts` bank-completeness failures: the base commit includes 94 Board Classics manifest keys, while the existing complete-bank receipt still covers 2,766 keys per voice rather than 2,860. The base’s `scripts/learn/board-classics.json` is byte-identical, and this branch does not change the live manifest or audio assets. The worker brief reserves generation for the lead; no test was weakened or skipped. `npm run export:web` passes separately because the full check stops at the inherited failures. `npm run doctor`: **21/21 passed**. Final Impeccable 4.6.0 scan: `[]`.

The **76 new engine/progress tests** prove every normal level can finish with Helper off (deterministic reachability seed 120), every learning level finishes through real moves, deterministic seeds, turn buffering/reversal rejection, the vacating tail, snake/hedge/body/edge collisions, platform carry and traffic/water collisions, Helper behavior, scores/stars, terminal input, canonical level validation, hostile/malformed states, and strict kit save round trips.

Four English lines are pending in `scripts/arcade-speech.json`: `arcade-rail-intro`, `arcade-rail-learn`, `arcade-crab-intro`, `arcade-crab-learn`. No generator was run. Existing text and kit tones work with missing clips. Minimal shared edits: `src/arcade/registry.ts` adds the two descriptors/world lists; `src/arcade/ArcadeScreen.tsx` dispatches only these two IDs to the dedicated scene frame; `src/arcade/Art.tsx` dispatches their hero art; the pending speech source adds only these four keys. Store, validation, Home, native directories, version/build configuration and voice banks are unchanged.

Remaining gates: combined final-code review by the lead; complete combined voice banks and decode checks; native/physical A12 performance, real iPhone/iPad touch/VoiceOver/large text, audio/haptic comfort and family acceptance. No PR or merge is authorized for this worker.


Final safe-area check: `insets.cjs` / `insets-ledger.json` passed four actual learning journeys on final source, with Chromium CDP overrides of top/bottom 47/34 at 390×844 and left/right/bottom 44/44/21 at 844×390. CSS environment values were independently checked. Maps have no horizontal overflow; playfields and arrow controls stay inside the inset bounds. This verifies the web inset path and sizing arithmetic, not native or physical-device acceptance.

### Web frame-budget receipt

Final application source `02c2ad4`, busiest normal level (`w3-8`) in each game, normal motion and normal browser clock. Each sample follows 2.5 seconds of scene/input warmup and captures 20 seconds. Rail uses keyboard turns around the lower garden with Helper on; Crab uses Helper off with all seven lanes moving while the crab waits on the starting bank. Kit overlay and an independent requestAnimationFrame interval sampler agree. These are Mac-host scheduling measurements, not GPU or physical A12 frame presentation.

| Game / touch viewport | Frames | Mean fps | p95 interval | Max interval | >25 ms | Kit clamped time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Rail / 390×844 | 2,400 | 120.00 | 9.1 ms | 9.4 ms | 0 | 0.00 s |
| Crab / 390×844 | 2,400 | 120.00 | 9.2 ms | 9.4 ms | 0 | 0.00 s |
| Rail / 1024×768 | 2,400 | 120.00 | 9.1 ms | 9.4 ms | 0 | 0.00 s |
| Crab / 1024×768 | 2,400 | 120.00 | 9.1 ms | 9.4 ms | 0 | 0.00 s |

Evidence: `profile.json`, `profile-run.log`, four `profile-*.png` overlay captures, and `profile-video/`. The earlier pre-HUD phone Rail sample had one 275.1 ms interval and 0.18 s clamped while starting keyboard input. It is retained in `before-hud-profile.json`; an input-warmed repeat had no interval over 25 ms, and all four final samples above were clean. This does not establish physical-device smoothness or audio comfort.

Offline on final source: `offline.cjs` / `offline-ledger.json` verified the installed service-worker cache, stopped exact owned preview PID 86607, then cold-navigated each game, played its learning level through touch input, verified saved three-star results and reloaded again with the server still stopped. `offline-cache.json`, `offline-final-save.json`, `offline-rail.png` and `offline-crab.png` are the receipts. This is offline Chromium web acceptance; native airplane mode remains not run.

Cleanup completed for lifecycle session `01a17ce3-38ed-7d52-adad-f40b40e97c03`: every owned headless browser/context closed, preview port 43861 stopped, and `dev-lifecycle cleanup --execute` / `status` reported no active owned resources. No Metro or simulator was started. Other workers' resources were left unchanged. The implementation branch/worktree remains for the lead's integration; no PR, merge, store action, live manifest staging or speech generation occurred.


## Palm Patrol

The child's own Islander guards a 3D palm grove from friendly rhinoceros beetles, tossing coconut nets from Coco, the wooden launcher they push along the beach. The code is in `src/arcade/games/palm-patrol/`: pure rules, levels, the planning bots and the proved seeds in `patrol/`, the three.js grove in `three/` on the shared arcade 3D kit, and the join to the app in `play/`. The old flat 2D board, its sprites, its certified pars and the switch that chose between them are gone. The product owner accepted the 3D game on family devices in build 29.

**Aiming and tossing.** Every device and orientation plays the same 360 by 600 field. The Islander moves along one rail across the beach (x 28 to 332, at y 515), with room for the thumb below. A finger near the launcher (within 36 units) drags it with no lag. A finger put down further away sends the Islander sprinting there at 960 units a second, and tossing waits until they arrive, so no husk is wasted in transit. A second finger is ignored while the first is down. Holding tosses a volley every 0.22 s, and a quick tap during the cooldown is kept for one volley. Husks fly at 560 units a second, at most five volleys at once. Lifting the finger stops tossing. On the web, ArrowLeft/ArrowRight and A/D slide, and Space, ArrowUp and W toss while held. The first-toss tip ("← Slide · hold to toss ↑") fades for good after the first toss.

**The grove.** The camera is orthographic, tilted 70° above the grove and square on, with no pan, zoom or shake, so every aim line from the Islander to a beetle runs straight up the screen. Every wave swoops in along curved paths over 1.5 s (1.8 s with Helper), from the canopy or from the sides behind a short warm glow, and a beetle can be netted mid-entry. Settled formations sit on rows at y 93, 149 and 205 (Crown waves 77, 141 and 205), bob 3 units and breathe in and out every 5.85 s, and no two beetles ever overlap. After each sway reversal the formation steps down 10 to 14 units, but never past the floor: no settled beetle's centre goes below y 208. Each breather and each lost heart puts the formation back at its start height. Sway is steady inside a wave and never speeds up as beetles thin out.

**Dives.** From World 2, a beetle picked to dive first warns for 0.6 s (0.75 s with Helper): it puffs up, buzzes with a golden rim and loops up 24 units, and it can be netted while it warns. Dives then fall at 130 units a second at W2-1, rising evenly to 195 at W6-8. From World 4 a dive is aimed at where the Islander is when the warning ends, and never steers after that. Only a beetle settled in its own slot can be picked, so a beetle sent back up by a shield, a breeze or a breather must settle first. From the floor, every dive gives at least 1.73 s before it reaches a leaf shield and 2.10 s before the palms.

**Worlds.** Each of the six worlds has its own idea, and `tests/patrol-worlds.test.ts` checks them:

| World | Waves × beetles (+ Crown on level 8) | Sway (level 1 → 8) | Dives | Its own idea |
| --- | --- | --- | --- | --- |
| Coconut Cove | 1 × 5 to 14 | 32.0 → 35.5 u/s | none | Gentle arcs and classic rows; no dives or power-ups |
| Breezy Palms | 2 × 10 | 36.0 → 39.5 u/s | every 3.80 → 3.37 s, one at a time | First warned S-curve dives, staggered arches, first power-ups |
| Moonlit Grove | 3 × 9 | 40.0 → 43.5 u/s | 3.31 → 2.88 s, two at once from level 5 | Two-net armoured beetles in V shapes |
| Breadfruit Ridge | 3 × 9 | 44.0 → 47.5 u/s | 2.82 → 2.38 s, two at once | Aimed dives and twin-wing entries |
| Rain Garden | 3 × 9 | 48.0 → 51.5 u/s | 2.32 → 1.89 s, three at once from level 5 | One leaf shield missing from here on, a different one each level |
| Sunrise Palms | 4 × 9 | 52.0 → 55.5 u/s | 1.83 → 1.40 s, three at once | Four mixed waves; on W6-8 the Crown flies in a diamond of escorts in the last wave |

From World 3, two of each wave's nine beetles are armoured: the first net turns the shell from green to gold and shows a two-pip bar. Every world's level 8 has a Crown Beetle that takes five nets, announced by a friendly "Here comes the Crown Beetle!" banner. `docs/ARCADE_BOUNDARIES.md` lists every level's sway, beetles, armour, nets, dive interval, dive speed and divers. `npm test` fails if one gets easier without a written reason.

**Power-ups.** From World 2 and from Endless Wave 4, a bubble drifts down at 42 units a second, to be caught with the launcher. Twin Toss (a golden coconut) fires two husks side by side for 8 s; Leaf Repair (an emerald frond) mends the most worn leaf shield, or gives a 3 s breeze shield when every shield is whole. A wave drops one bubble, on its third netted beetle, but only when another wave comes after it; W2-1's first wave always drops one, on its first netted beetle. There are none in World 1, Endless Waves 1 to 3 or Number Grove. Power-ups score no points.

**Shields and hearts.** Three woven leaf shields (y 450) take three bumps each; from Rain Garden on, one of them is missing, a different one each level. A diving beetle that touches one spends a bump and flies straight back to its slot. A beetle that reaches the palms (y 500) costs one heart; touching the Islander never does. Several at once cost one heart. A lost heart sends every diver back up, resets the formation's height and raises a 1.8 s breeze shield; every round also starts with a 2 s one. Three hearts, five with Helper. Out of hearts, the Islander sits in the sand for a calm 1 s, then the result card opens; the level awards no stars, and one tap plays again with no countdown. Nothing shakes the screen.

**Breathers.** A wave never runs more than 15 s of play without a rest. If beetles are left after 15 s (counted from the start of the entry), a 2 s breather starts: "The beetles rest a moment", divers fly back to their slots, the formation returns to its start height, husks already thrown still land, and tosses and Twin Toss wait. Then play goes on with every beetle and its progress kept.

**Helper.** Sway and dives run at 0.82 of their speed, warnings last 0.75 s, entries 1.8 s, and there are five hearts, for the same stars. A round counts as helped only when Helper was on at some point in it.

**Goals and score.** One star for netting every wave, two for losing at most one heart, three for losing none and meeting the level's aim: 55% in World 1, 2.5% more each world, 67.5% in World 6. There is no time limit. Aim counts volleys: a volley counts once, landed if any of its husks nets a beetle, so Twin Toss never lowers it. Each beetle netted is 40 points.

**Endless.** One wave per beat, with a 2 s break between waves. Waves 1 to 3 have ten beetles and no dives or power-ups; dives and power-ups start at Wave 4, armour at Wave 5, two divers at Wave 8, aimed dives at Wave 10 and three divers at Wave 13. Waves grow from 10 to 15 beetles and stop getting harder at Wave 16. Every sixth wave is a Crown wave of 15 beetles. The scenery moves to the next world every 4 waves, with no change to the rules. A Finish button ends the run and keeps the score, and the Islander cheers on passing the chosen player's own best.

**Number Grove.** Eight untimed math levels, three to five facts each, with the same addition and subtraction facts and skill credit as before. Three beetles hover at y 156 with big number badges, under the prompt. Tapping a beetle glides the Islander under it and tosses one husk; sliding under it and tapping works too, and on the web 1, 2 and 3 pick a beetle. A wrong answer bounces back with "Try another" and leaves the same fact in place. There are no dives, hearts, power-ups or breathers. "Help · count it together" shows countable dots and glows the right beetle. Stars are for finishing, finishing with at most one wrong answer, and every answer right first time.

**Fairness.** Planning bots play the real rules. Every arcade seed is proved with Helper off and on: at the steady pace of 1.11 tosses a second, the bot clears it with no heart lost, three stars and no breather, with its power-ups dropped as the rules say. Each level serves eight such seeds, and the Endless runs are proved through 18 waves. `scripts/arcade/prove-patrol.ts` writes `patrol/proved.ts`, and `scripts/arcade/prove-number-grove.ts` writes `patrol/numberGroveProved.ts` (eight seeds per Number Grove level, each cleared with every answer right first time). Nothing else is served. `npm run arcade:certify` writes nothing for Palm; it checks that those pools cover all 48 arcade levels and all 8 Number Grove levels.

**Dares.** "Land 6 of 10 tosses" (W1-5, aim at least 60) and "Land 7 of 10 tosses" (W3-4, aim at least 70) count volleys. Their slots and every frozen catalogue field are unchanged from earlier builds.

**The Islander and Coco.** "Show me" plays a short round of the real rules. Level cards, the map, Pause and the result card show the child's Islander with their chosen launcher. The closet is called "Launchers", and its four designs open at the same star counts as the old outfits (0, 12, 30 and 60): Island launcher, Sun-hat basket, Ocean explorer and Starlight. Each saved outfit maps to its design, and the Islander keeps their own look. The shelf and Home icon show the Islander with the launcher. The "coconut" and "sun-coral" stickers keep their illustrated pictures. Old saves keep their stars, bests, outfits and dare marks, and nothing is rewritten on load. Phones and iPads turn freely. In test builds the Pause sheet shows a frame meter (Little Island Dev only).

Motion and frame rate are judged on a device. `docs/QA.md` lists the phase gate.

## Beach Ball

For the gate build (BB1.24), every world, Counting Coast and Free Play (solo and two-player) play the 3D beach: `BEACH_3D` in `src/arcade/games/beach-ball/play/choose.ts` holds all eight entries. The code is in `src/arcade/games/beach-ball/play/` (rules, court table, Bibi, the board, HUD and lesson) and `three/` (the beach on the shared arcade 3D kit). Today's 2D game, described under "The 2D game" below, stays in the code behind the switch: with `BEACH_3D` empty, every level plays it exactly as before (`tests/beach-play-switch.test.ts`). It is removed only after the family accepts the gate build (BB1.25). Motion and frame rate are judged on a device.

**The court and the players.** Every device and orientation plays the same 360 by 600 court. The child's own Islander stands at the bottom (paddle centre y 535) holding the paddle design they chose; Bibi, the computer opponent, plays the driftwood paddle at the top (y 65). In a two-player match, Player 2's Islander stands at the top facing Player 1: a saved learner picked in Family Setup, or a typed name that matches exactly one saved learner (up to 24 characters, ignoring case), and otherwise a neutral coral Islander. The ball's radius is 14 u. A paddle is a capsule 86 u wide and 20 u thick; with Helper on, the child's paddle (both players' in a two-player match) is 116 u, and Bibi's stays 86 u.

**Paddle feel.** A touch at or below the middle line takes Seat 0 and one above it takes Seat 1; each seat keeps its own finger, and extra fingers never steal a paddle. A touch within 48 u of the paddle tracks 1:1 at once; a further touch glides the paddle there at 1,080 u/s and locks on within 18 u. Below a paddle speed of 40 u/s a return is a still block, sent back at the incoming speed. Faster, it is a flick: the paddle's own speed bends the return and sends it back at 1.04 to 1.22 times the incoming speed, and the contact point bends it too, up to 55° from straight. No ball goes faster than 450 u/s (378 u/s with Helper). On the web, ArrowLeft/ArrowRight move Player 1 and A/D move Player 2.

**Serves and points.** Each serve shrinks onto its spot in a drop-in ring for 0.80 s and can't be touched until it lands. On a two-ball court the second ball drops in 0.60 s after the first, on its own lane beside the tide pool. After a point the ball waits out a 1.80 s breath (an edge splash, a score pop beside the end it left, and from 0.90 s a "Match point!" ribbon when it applies), then is served toward the side that conceded, so a child who loses a point gets the next ball. The winning point starts a 1.60 s on-court celebration before the result card. Coming back to a live rally runs a calm 3, 2, 1 count over 1.5 s. Nothing shakes the screen and nothing freezes the game on a hit.

**Bibi.** Bibi is the same every time for the same moves: no random wobble. Her top paddle speed is 76, 135 or 180 u/s (Gentle, Steady, Zippy), and she waits 0.30, 0.22 or 0.20 s on seeing a ball. She reads the ball's straight path and never its bounce off a wall, so a wide or banked shot beats her. Steady and Zippy angle returns toward the open corner. From her 6th return since the last point she is tired, and "Phew!" shows beside her paddle until the next point: she stops drifting, waits 0.20 s longer on seeing a ball, and goes for her 7th and 8th returns at 0.70 and then 0.40 of her speed. From her 8th return she rests: she drifts back to the middle of her end and lets every ball through until the next point. Helper slows her to 0.85 of her speed and her reactions to 1.20 times as long.

**Worlds.** `src/arcade/games/beach-ball/play/court.ts` holds the table, and `docs/ARCADE_BOUNDARIES.md` lists every level. Across the 48 arcade levels, the serve, the serve at its peak, the wind and the edge spin rise on every level, with no drop at a world's first level. The serve starts at 240 u/s on W1-1 and rises by 2 a level to 334 on W6-8; during a match it ramps up by 10% in World 1 to 17.5% in World 6.

| World | Points to win | Balls | Its own idea |
| --- | --- | --- | --- |
| Sunny Sands (W1) | 5 | 1 | Open court, served from the middle |
| Turtle Breeze (W2) | 5 | 1 | A turning sea breeze (12.4 to 15.2 u/s²) and the tide pool: a protective float ring around the napping sea turtle. A ball bounces off the ring 44 u from its centre and never reaches the turtle |
| Sunset Splash (W3) | 5 | 2 | A second ball |
| Sandbar Spin (W4) | 7 | 2 | Edge and flick returns spin the ball (34.2 to 38.4 u/s²) |
| Monsoon Match (W5) | 7 | 2 | Gusts that reverse together and push every ball the same way |
| Starfish Finals (W6) | 7 | 2 | The float ring glides with the tide, from x 116 to 244; the tide always starts from the middle |

Wind ends at 28.0 u/s² and spin at 48.0 u/s² on W6-8. One star wins, two concede at most one point, three concede none. Helper serves at 0.84 of the speed and widens the child's paddle, for the same stars, and a round counts as helped once Helper is on at any point in it.

**Counting Coast.** Eight calm levels with no wind, tide pool or timer, served at 210 u/s rising by 3 a level. Levels 1 to 4 count by twos to 10 and levels 5 to 8 by fives to 25, with "+2" or "+5" pops that never block the ball. Watching the score count is exposure: Counting Coast never writes math practice credit (`learningSkill` gives null).

**Free Play.** Solo and two-player Free Play climb the same six tiers, one every four qualifying points: W1-1, W2-2 (breeze and the tide pool), W3-4 (a second ball), W4-5 (spin), W5-7 (reversing gusts) and W6-8 (moving tide), each with no in-match ramp, and the beach scenery changes with each tier. In solo play only the child's own points count toward the next tier, so points Bibi wins never make it harder. In a two-player match both players' points count. A new tier waits until no ball is in play, and moving tide always starts from the middle. Solo Free Play runs until Finish, keeps its score (every paddle hit, Bibi's included, adds 10 points and every point the child wins adds 100) and never awards level stars; the Islander cheers on passing the chosen name's best. Two-player Free Play ends when a side has at least 7 and leads once both balls have landed.

**The two-player HUD.** In two-player portrait, both scores (turned to face each player) and Pause sit in a right beach rail outside the court, about 59 to 60 pt wide on a phone (a 44 pt Pause button, 4 pt clearance each side and room for the ball's drawn bounce), so no thumb or live ball meets the UI. A short landscape phone (at most 450 pt tall) moves the HUD into the side margins. Score pops and match banners move off a lane that a live ball is crossing; the end banners say "<Winner> wins!" to the winner and "Great match!" to the other player.

**The Islander, paddles and pictures.** "Show me" plays the real 3D engine: World 1's lesson for every world and Free Play, solo or two-player as the card is, and Counting Coast's own by twos or fives. Level cards, the map, Pause and the result card show the child's Islander holding their paddle design (`IslanderWithPaddle`). The closet is called "Paddles", and its four designs open at the same star counts as the old outfits; each saved outfit maps to its design and the Islander keeps their own look. The shelf, Home icon and "sea-star" sticker keep `assets/art/arcade/beach-ball.webp`. The intros are the 3D lines (`arcade-beach-intro-3d`, `arcade-beach-together-3d`, `arcade-beach-count-3d`), recorded in both voices. The game's sound cues are made offline by `scripts/art/beach-premium-sounds.mjs` and bundled with the app. In test builds the Pause sheet shows a frame meter (Little Island Dev only), and solo Free Play's Pause sheet offers a watchable 20-point match that climbs every tier.

**Dares.** "Rally of 6" (W2-1) and "Rally of 8" (W4-1) count one ball's own rally, so two balls never add up. A helped run is recorded as helped and never as an independent one, and two-player matches show no dares and write no mark. Their slots and every frozen catalogue field are unchanged.

### The 2D game (kept until BB1.25)

Feel v2, 28 October 2026. Bibi and both paddles use the same uniform, centred 360×600 camera as Palm Patrol. Paddle width/thickness, ball radius, turtle and touch conversion all share logical units. Swept circle/capsule contact follows the drawn rounded paddle, including its curved ends; it does not add a stretched invisible hit strip on iPad. The ball radius is 12, paddle thickness 20, and paddle centres are y=65/535. The shared UI-thread loop steps physics at 60 Hz; gesture-handler shared values track two independent fingers without per-move React updates. One finger owns each seat from its initial half, retains it across the centre and releases independently; extra fingers cannot steal an occupied paddle. Static sprite art is memoized separately from the HUD.

A normal opening serve travels at 250 units/s, each paddle hit adds 4%, and the total speed cap is 450 units/s, including wind/spin and Helper changes. Contact offset determines the outgoing angle. A marked centre serve follows a .65-second pause; two-ball courts use alternating lanes and stagger the second ball by .45 seconds. Starting speed rises through a match. Impact squash lasts .18 seconds; .2-second sparks originate at the actual contact, and .45-second point pops sit beside the scorer. Concurrent two-ball effects are retained independently. No large central feedback covers the ball.

Sunny Sands plays first to five; Turtle Breeze adds wind and the sleeping turtle; Sunset Splash adds the second ball; Sandbar Spin adds edge-return spin and seven-point matches; Monsoon Match adds reversing gusts; Starfish Finals moves the turtle with the tide. Every world has eight progressively faster levels. Count Coast keeps eight levels counting by twos/fives at a gentler speed. Watching shared scores is exposure, not independently answered math credit; optional chests record actual practice. Reading remains untimed.

| Normal constants | W1-1 | W3-8 | W6-8 |
| --- | ---: | ---: | ---: |
| Points to win / balls | 5 / 1 | 5 / 2 | 7 / 2 |
| Starting speed, units/s | 250 | 297 | 336 |
| In-match starting-speed ramp | 10% | 13% | 17.5% |
| Wind acceleration, units/s² | 0 | 22 | 28 |
| Spin acceleration at paddle edge | 0 | 0 | 48 |
| Turtle / reversing gust / moving turtle | no / no / no | yes / no / no | yes / yes / yes |

Computer strengths have explicit reach, aim error and reaction intervals. Gentle starts at 80 units/s, 50 units error and 160 ms; Steady at 150 / 35 / 110 ms; Zippy at 230 / 32 / 70 ms. Stronger computers predict wall-reflected arrival and intentionally angle returns. Errors exceed the audit's proposed starting values after measured overlong rallies demonstrated that accurate centre returns could become indefinite. Deterministic simulated-opponent win rates, fixture policy, seeds and match durations are recorded in `feel-action/metrics.json`; these measure the policy fixture, not family win rates. Native/physical feel remains lead/operator acceptance.

Beach Ball keeps its point/match loss, as explicitly accepted by the lead, with no unrelated hearts. Solo loses when the computer reaches the point target; either family seat may win. Simultaneous final points tie and play continues. One star wins, two concede at most one point, three concede none. Five/seven-point matches make those thresholds substantive. Helper widens the human paddle to 116 (both family seats), slows serves to 84%, reduces AI reach and increases its error; it never removes point loss. Free play uses all six-world mechanics; together free play goes to seven, solo continues until Finish. Names, match tally, remembered names, monotone earned progress and reload-to-map behavior continue through the shared frame/Store.

Original glossy ball, shape-marked teal/coral paddles, turtle, island court and four kit outfits are preserved. Reduce Motion suppresses decorative squash/particles while retaining ball/paddle travel. No new spoken lines, audio banks, dependency, Store, validation boundary, Home, Settings or save-schema edits. Web recordings, inspected frames, saved outcomes, strength measurements and QA results live in the external `island-arcade/feel-action/` folder. The receipts below are historical W5 evidence and describe the older rules; current feel v2 acceptance is recorded separately there. No simulator was started by this worker.

### W5 engineering receipt and shared integration

Final implementation source: `db14b27` (the following receipt commit changes documentation only). Node 22.22.3, Expo 57.0.31 / React Native 0.86.3. `npm run check` passed typecheck and lint, then reported **705 passing tests and two failing inherited neural-audio checks**. The existing live manifest has 2,860 lines, while the unchanged receipt/banks cover 2,766; all 94 additional lines are in the base's `scripts/learn/board-classics.json`. The worker's five Arcade lines remain in the pending source and do not affect this mismatch. No audio assets, manifests in `scripts/learn`, neural source maps, receipts or tests were changed to hide the failure. Combined bank generation remains the lead's integration gate. `npm run export:web` passed separately; final offline fingerprint `0ea26a624130`, 5,568 bundled resources. `npm run doctor` passed **21/21**. The final advisory Impeccable 4.6.0 UI scan returned `[]`.

Shared edits are limited to `src/arcade/registry.ts` (two descriptors/four worlds each), `src/arcade/Art.tsx` (new hero dispatch), `src/arcade/ArcadeScreen.tsx` (action-game wrapper; original two views retained) and `scripts/arcade-speech.json` (pending English cues). No Store, save validator, Home, Settings, native directories, package versions or release numbers changed. New game logic, art, maps and screens live in the two owned game folders and `src/arcade/action/`. The lead owns independent final-code review, combined integration, voice banks and native/family release acceptance; this worker neither opened a PR nor merged.

New speech keys: `arcade-palm-intro`, `arcade-palm-math`, `arcade-beach-intro`, `arcade-beach-together`, `arcade-beach-count`. Existing tone/music assets supply feedback while speech is unavailable. Family names and kit-earned progress persist; Beach Ball's running match tally is intentionally limited to the current game-screen session, in keeping with the unsaved real-time round contract.

Retest history is retained in the external evidence folder. The early harness attempted clicks before a controlled-clock sheet update settled; isolated actual pause/toggle/resume checks passed, and the harness now waits for updates. Its original interruption assertion also included the teaching card's decorative ball; final assertions scope the real court. Visual review fixed duplicate SVG gradient IDs that caused web scenes to share palettes. Tablet play exposed a material Helper issue: widening the solo computer's paddle while slowing the ball made rallies harder. Final code widens only the human paddle in solo mode, softens computer movement, preserves wider paddles for both family seats, and has a focused regression assertion. Beach acceptance was rerun after that fix.

### W5 functional QA receipts

Agent-executed, isolated touch-enabled Chromium contexts. Palm Patrol's four-world/failure matrix is from `8bac6f9`; the later `db14b27` change is confined to Beach Ball's Helper widths/policy and its renderer. The final combined export is additionally exercised by the orientation, interruption, profile and offline checks. The main journey harness uses a controlled browser clock to shorten waits, and actual touch/keyboard input; its frame readings are not performance evidence. Real-clock profiles are separate. Every recorded result was verified in localStorage; no engine state, score, win or sticker was injected to finish a journey.

| Palm Patrol scenario | 390×844 touch, Reduce Motion | 1024×768 touch, normal motion | Evidence |
| --- | --- | --- | --- |
| Home → Arcade → map → teaching → play → stars → chest | Passed | Passed | `phone/tablet-palm-w1-result.png`, `*-palm-first-claimed.png` |
| Grown-up unlock; first level of all three normal worlds and Number Grove to a saved clear | Passed | Passed | `*-palm-w2-1-result.png`, `*-palm-w3-1-result.png`, `*-palm-learn-1-result.png` |
| Learning chest: wrong answer → Help → answer → saved sticker and helped practice note | Passed | Passed | `*-palm-learning-claimed.png`, `qa-ledger.json` |
| Helper on/off; deliberate failure and fresh retry to clear | Passed | Passed | `*-palm-failure.png`, `*-palm-retry-result.png` |
| Pause/toggle/resume | Passed in isolated explicit interaction | Covered by shared action frame and extra receipt | `pause.cjs`, `pause-failure.cjs`, `pause-debug.png`; extra ledger |
| Free play: actual input → Finish → named positive best → reload | Not repeated | Passed, 1,000-point named result | `palm-patrol-freeplay-result.png`, `strengths-ledger.json` |

| Beach Ball scenario | 390×844 touch, Reduce Motion | 1024×768 touch, normal motion | Evidence |
| --- | --- | --- | --- |
| Home/island → map → teaching → play → result | Passed | Passed | `*-beach-map.png`, `*-beach-w1-1-result.png` |
| First level of all four worlds to a saved win; Helper on/off | Passed | Passed | `*-beach-w1-1/w2-1/w3-1/learn-1-result.png` |
| Learning chest: wrong/Help/retry → sticker and practice note; normal chest Skip | Passed | Passed | `*-beach-learning-claimed.png`, `qa-ledger.json` |
| Actual Zippy loss → Play again → fresh retry; Gentle + Helper result | Passed | Passed | `*-beach-retry-result.png`, `qa-beach-final-run2.log` |
| Both paddles at once, named family result and tally; remembered names | Passed | Passed | `*-both-paddles.png`, `*-multitouch.json`, `*-family-result.png` |
| Pause and teaching sheet freeze actual ball positions; background visibility latches Pause; resume/reload retains stars | Passed | Passed | `qa-ledger.json`, `phone/tablet-save.json` |
| Steady and Zippy selected through setup and played to finished solo rounds | Not repeated | Passed (losses); Gentle wins covered above | `beach-steady/zippy-finished.png`, `strengths-ledger.json` |
| Free play: actual paddle input → Finish → named best → exact reload | Not repeated | Passed, 410-point named result | `beach-ball-freeplay-result.png`, `strengths-ledger.json` |

`qa-ledger.json` records 24 passed device-specific primary cases; `strengths-ledger.json` records four additional passed cases. Scripts and failed harness attempts remain outside Git. The final Beach run is `qa-beach-final.cjs` / `qa-beach-final-run2.log`; Palm's retained matrix is in `qa.cjs` / `qa-tablet.cjs` and their logs. These scripts use independent local fixtures, not the family's browser storage. Sound-off visible goals/feedback were exercised in both required sizes. Reading tasks are only on paused/start cards or untimed chests; Palm's numeric choices do not expire.

Native/physical iPhone/iPad, VoiceOver, native keyboard/rotation, audio comfort and A12 GPU/presented-frame performance are **not run** under the no-simulator worker brief. Physical family acceptance, complete independent chest/learner-isolation/backup-restore journeys and combined release/voice-bank work remain with the lead; this receipt does not claim the full application-wide acceptance plan passed.

### W5 orientation, offline and frame-budget receipt

Final `db14b27` export, agent-executed Chromium touch context on the Mac host. `extra-ledger.json` records eight additional passed cases: two real-clock profiles, both games at 768×1024 and 844×390, Palm's navigation/background/restart check, and offline operation. Both orientation checks observed a full-width playfield, actual touch response, pause/resume and no horizontal overflow. The extra Palm restart compared an unchanged saved snapshot on a fresh fixture; the offline phase subsequently earned and verified saved Palm stars.

| Actual busy playfield, 1024×768, 2.2-second warmup + 20-second sample | Frames | Mean fps | p95 interval | Max | >25 ms | Kit clamped time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Palm Patrol, Moonlit Grove level 7, maximum formation/wave configuration | 2,400 | 120.00 | 9.20 ms | 11.40 ms | 0 | 0.000 s |
| Beach Ball, two-ball free play with wind and turtle | 2,402 | 120.07 | 9.20 ms | 11.80 ms | 0 | 0.000 s |

The in-game kit overlay was visible in both profile screenshots and recorded approximately 120 fps / 9.1–9.2 ms p95, without clamped time. `palm-patrol-performance.json`, `beach-ball-performance.json` and `*-profile.png` hold the numbers and visual evidence. These are JavaScript requestAnimationFrame scheduling measurements on a high-refresh Mac Chromium host, not GPU/presented frames or evidence of A12 physical performance. No controlled clock was used for profiling.

Offline: the complete cache was verified, browser transport was disabled, and Beach Ball cold-reloaded and accepted touch input. After the owned preview process was stopped through validated lifecycle cleanup, another cached reload started Beach Ball, and Palm Patrol cold-loaded, cleared its first level through real touches, and saved stars with no server. Evidence: `beach-offline.png`, `beach-server-stopped.png`, `palm-server-stopped-result.png`, `extra-run.log`, `extra-storage.json` and `extra-ledger.json`.

Final runtime disposition: all owned headless browsers and preview roots were stopped. Lifecycle session `01a17ce3-4932-7890-b1d9-8bc07b5fd2f9` reports no active owned resources; no simulators, Metro server, Docker services or user browser tabs were started. Baseline/shared resources were left unchanged. The clean feature worktree/branch is retained for the lead; no PR or merge was performed.


## Unified arcade verification · 27 October 2026

Implementation `3dc0ddb`, based on integration `89ff4bf`, routes every registered game through `ArcadeGameScreen` and `plays.tsx`. One shared `LevelMap` retains world gates, NEXT, padlocks, stars, waiting chests, free play and the scrolling storm note. Game scenery also frames start/results. Beach Ball retains strengths, two names, simultaneous paddles and its local family tally. Learning skill/config ranges are unchanged; shared counting does not produce individual math credit. Engines, level data and save formats are unchanged.

Agent-executed web acceptance passed **72/72 required game/viewport cases** at touch Chromium 390×844 and 1024×768: W1 wins/stars, learning first-level wins and wrong/help/correct chests with saved stickers/notes, Helper-off failures/retries, pause/teaching/resume, leave cancellation/confirmation, and reload to map with stars kept. Reef failure used unlocked W3-8. All nine also passed simulated visibility pause, 844×390 landscape and 768×1024 portrait input/layout checks. Beach Ball's two simultaneous contacts, remembered names, strengths and retained family score passed at both required sizes. Reduce Motion and sound-off text were exercised.

Final export `little-island-b62e901d86bc` contains 5,848 cached resources. After stopping the exact owned preview listener, all nine cold-loaded and accepted input at both required sizes with earned stars intact. `npm run check` passed 823 tests across 55 files, typecheck, lint and web export; Doctor passed 21/21; advisory Impeccable 4.6.0 returned `[]`.

Evidence: `/Users/leonshimizu/Desktop/ShimizuTechnology/little-island-games-artifacts/island-arcade/arcade-unify/` — `report.md`, `final-ledger.json`, final gate/runtime logs, per-game `before/` and `after/` screenshots, phone/iPad galleries, offline cache/save receipts. Earlier harness failures remain in the raw logs and are superseded by completed retests. Native/simulator/physical audio, VoiceOver, A12 performance and family acceptance were not run; controlled-clock browser results do not establish those outcomes. The lead owns independent review, integration and release. No PR, merge or new speech keys. All owned runtime resources were stopped; the implementation branch/worktree is retained.
