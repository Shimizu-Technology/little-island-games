# Acceptance ledger

For the program/4.0 required coverage, execution protocol and historical observations, use [QA_MATRIX.md](QA_MATRIX.md). Its machine source is checked by `npm test`; this historical ledger does not replace the two-pass program matrix.

The learning-growth/build13 implementation and its remaining device/audio acceptance are recorded in [LEARNING_GROWTH.md](LEARNING_GROWTH.md). This is the historical first-release ledger. Current V2 source/build evidence, remaining integration gates and physical family checks are recorded in [V2_QA.md](V2_QA.md). Leon has explicitly authorized reviewed source integration and an internal beta; physical/child and public-release acceptance remain separate.

Executor: agent for automated/browser/simulator checks; Leon and the child for physical-device usability. Comprehensive first-release scope. Record exact source/build and evidence before calling a scenario passed. Case status includes every required device dimension; browser-only coverage remains partial until native acceptance is recorded.

| ID  | Required journey                              | Expected outcome                                                  | Status                                                           |
| --- | --------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| A01 | Home, game choice, help, return and new round | Every game reachable; clear controls and preserved progress       | PARTIAL — recorded browser/native passes; remaining matrix below |
| A02 | Tic-tac-toe solo/together                     | Legal moves, win/draw, difficulty, hint, complete decision undo   | PARTIAL — recorded browser/native passes; remaining matrix below |
| A03 | Word Rescue pack/parent word                  | Valid secret handling, hints, reveal/audio, replay                | PARTIAL — recorded browser/native passes; remaining matrix below |
| A04 | Memory solo/cooperative/together              | Matching/scoring/turns, interrupted mismatch recovery             | PARTIAL — recorded browser/native passes; remaining matrix below |
| A05 | Checkers tutorial/solo/together               | Correct captures/chains/kings/win/draw; responsive opponent; undo | PARTIAL — recorded browser/native passes; remaining matrix below |
| A06 | Maze explore/undo/hint                        | Every maze solvable; wall rejection; visible finish               | PARTIAL — recorded browser/native passes; remaining matrix below |
| A07 | Number Island roll/select/close               | Dice targets, legal sums, counting/addition, clear completion     | PARTIAL — recorded browser/native passes; remaining matrix below |
| A08 | Force-close/resume, including AI turn         | Exact valid game resumes without duplicate moves                  | PARTIAL — recorded browser/native passes; remaining matrix below |
| A09 | Native release app cold launch without server | All games/content/audio work offline                              | PARTIAL — native cold launch; physical airplane/audio pending    |
| A10 | Update installed app with saves               | Existing progress/settings preserved                              | PASSED — iPad 1→2 and iPhone 2→3; exact saved data               |
| A11 | Parent backup/restore and bad/older saves     | Validated restore; errors recoverable without losing original     | PARTIAL — recorded browser/native passes; remaining matrix below |
| A12 | iPhone/iPad portrait/landscape                | Reachable touch controls, legible boards, no clipped content      | PARTIAL — recorded browser/native passes; remaining matrix below |
| A13 | Sound off, larger text, screen-reader labels  | Essential instructions remain understandable                      | PARTIAL — recorded browser/native passes; remaining matrix below |
| A14 | Child's physical iPad observation           | Independently choose/move/help/resume/replay                      | BLOCKED — physical device unavailable                            |
| A15 | Signed family install                         | TestFlight artifact installs on a family device                   | PARTIAL — Leon reports phone installation/use; iPad unverified   |

Simulator/browser checks do not establish physical-device or child usability acceptance. Do not conflate automated checks, review, merged source, build success, and family installation.

## Agent run — 2026-10-19

Source 8383e007eed5b8145dd44610f5fb1315667e6a70, Expo 58 browser export 337654db8081. Native toolchain is being aligned to the proven Expo 57/RN 0.86.3 reference after an upstream artifact download connection reset; integration acceptance will be refreshed after that change.

- Engineering: typecheck, lint, 44 regression tests and web export passed; Expo Doctor 20/20; advisory Impeccable scan returned[] (not usability acceptance).
- Browser at iPad-mini768×1024 and compact-phone375×667: six home choices and no horizontal overflow. Completed two-player Tic win (5moves), reloaded exact board, undid to4moves. Word-pack BLUE completed with hints; clue/word audio loaded without console errors. Family secret STAR typed securely, one letter persisted across reload.
- Memory: a mismatch survived reload, explicit turn-over changed player, six matching pairs completed; final scores0–6 remained visible.
- Checkers: full solo human/computer decision, all four playable lessons including forced multi-jump and crowning, then exact original full-round position/history restored. Undo returned to original player decision.
- Maze: followed actual UI route through a generated5×5 maze in19cells, completion visible, undo resumed exploration.
- Number Island: rolled, selected valid combination, closed numbers, reached a no-combination end state, then undo restored prior dice/open numbers.
- Backups: UI export produced JSON download; UI import/confirmation restored all six sessions and sound settings. Bad startup JSON fixture displayed recovery; explicit fresh start preserved corrupt original before replacement; valid backup restored all six sessions.
- Offline: stopped owned static server PID42108, verified no listener on 43821. All six routes cold-reloaded from service-worker cache (158entries), instructions audio loaded with no console error, Number Island hint/close updated its persisted turn. This establishes browser offline behavior, not native airplane-mode proof.
- Browser screenshots: browser-screenshot-127-0-0-1-mvf2lq7r-36d7e006.png (tablet), browser-screenshot-127-0-0-1-mvf2lqa3-ceba0c5c.png (phone), under local T3 browser-artifacts.
- Remaining: native installed release build, force-close/AI interruption, native keyboard/rotation/larger text, update preservation, signed family installation, and the child's physical playtest. Do not mark these passed from browser results.

Review: independent engine reviewer found/fixed oversized checkers saves, stale restore snapshots, invalid imported states, and recovery-key collision. Independent UI reviewer found/fixed tutorial replacing full round and hidden final memory scores. Final engine/save recheck and UI/config review passed after Expo 57 alignment; no remaining material source objections. Native artifact acceptance remains separate.

## SDK 57 integration refresh — 2026-10-19

Source 8383e00 plus the committed dependency/tooling alignment (see Git history). Expo 57/RN 0.86.3 export fingerprint 9d450c5136ee. Engineering gate passed again: typecheck, lint,44 tests, web export, Expo Doctor 21/21.

At768×1024, completed/reloaded a two-player Tic win and verified the exact five-move saved board. Started all other five games through their setup UI. At375×667, Number Island roll/hint/close updated persisted progress with no horizontal overflow. Stopped and released owned static server PID87902; all six saved game routes cold-reloaded with no console errors from cache 9d450c5136ee (153 entries after route visits). A further Number Island roll/hint/close saved turn 2 with the server stopped. Closed the owned browser tab.

Native dependencies installed using React Native's supported local-tarball environment overrides with matching 0.86.3 and Hermes 250829098.0.17 archives already present on this machine. These environment values and absolute paths are local QA inputs, not committed app configuration. Native Release compilation and acceptance results follow below when available.

Dependency audit residuals are tracked in [DEPENDENCIES.md](DEPENDENCIES.md); the report is not clean and public release requires review of the remaining upstream advisories. Final tooling/docs integration review also found no actionable material issues. CodeRabbit has not supplied a review on the new private repository at the initial PR inspection; independent engine/save and UI/config reviewers are the completed source-review fallback, not a claim of CodeRabbit approval.

Signed native device Release 1.0.0/build 1 succeeded on Xcode 26.6/iphoneos26.5; `codesign --verify --deep --strict` returned 0. The local development profile contains one registered device and expires 2027-02-19. This does not establish the child's iPad eligibility or installation. The 13.99 MB local IPA and a SHA256/source manifest are under the sibling `little-island-games-artifacts` directory, outside Git because provisioning metadata belongs locally. No family device was connected at verification.

The first generic/universal simulator compile failed importing ExpoModulesJSI from ExpoModulesCore during ExpoSymbols compilation. A serialized simulator-only build for the owned iPad mini architecture is being verified; do not treat the successful device compile as a simulator acceptance pass.

The serialized, six-worker arm64 simulator Release build succeeded (log: /tmp/little-island-sim-final.log). The successful device Release and simulator Release both embed JavaScript/assets; no task Metro server was started. Installed simulator journeys and build1→build2 preservation are being recorded next.

Native large-text recovery exposed clipped lower buttons in landscape because Recovery used a non-scrolling View. Changed it to a ScrollView within the existing SafeAreaView; regression acceptance is recorded against build3 below. Original screenshot: docs/evidence/recovery-large-before-native.png.

## Final installed native and web verification — 2026-10-19

Executor: agent with isolated fixtures. Native targets were an iPad mini (6th generation) and iPhone 16 Pro, both on iOS 18.5. These were task-owned simulators, not family hardware. Source 85aaf18 produced build 2; source 2643aa6 produced build 3 with the Recovery scrolling fix. Device and simulator Release builds succeeded for build 3; device signature verification returned 0. No task Metro server was started.

- iPad: reached and started all six games through home/setup. Tic together moves 1,4,2,5,3 showed X's win. Force termination/reopen restored the exact five-move board from SQLite; undo returned to four moves.
- Word Rescue: native pack SUN completed with three reveal actions; clue and word playback controls invoked without an error. Family word STAR stayed masked in the keyboard, started correctly and saved a found letter. Physical audible quality and airplane-mode playback remain operator checks.
- Memory: boat/kite mismatch survived force termination and home Continue. Explicit turnover changed player. Six actual matching pairs completed in seven turns; final scores 0–6 stayed visible.
- Checkers: solo B6–A5 received a computer response. All four lessons exercised a step, compulsory capture, two-jump chain and crowning. SQLite comparison verified exact original position/history restoration afterward. Complete-decision undo returned from four plies to two. A termination attempt found the computer had already replied; it proves completed-turn recovery, not interruption during an in-flight search.
- Maze: a blocked up move left path [0]. Hint and ten actual cell moves completed a generated 5×5 maze; undo reopened exploration.
- Number Island: roll 2, combination hint and close persisted turn 1 with number 2 closed. At accessibility-large in landscape, scrolled to controls and undid to the prior die/open numbers.
- Native backup: export created valid JSON with six sessions and opened the iOS share sheet. Save to Files dismissed the sheet without a confirmed destination; destination persistence is NOT PASSED. Copied that exported fixture into the owned simulator's local Files provider, selected it through the actual import picker, confirmed replacement, and verified six sessions/sound-off restored plus a recovery copy of the preceding save.
- Corrupt-save recovery: while terminated, replaced only the owned fixture's save with unreadable JSON. Cold launch displayed recovery. Build 3 at accessibility-large in iPad landscape scrolled to both fresh-start controls, preserved the exact corrupt original before creating a fresh save, then restored all six sessions through the Files picker. Recovery data remained present after restoration. Screenshots record the clipping before the fix and the reachable controls afterward.
- Update preservation: installed iPad build 2 over build 1 without uninstalling; all six sessions and settings were exactly equal. Installed iPhone build 3 over build 2; all three phone sessions were exactly equal. Verified installed CFBundleVersion after each update.
- iPhone: native solo Tic human/computer turn, hint and full undo; secure STAR keyboard entry, Return dismissal, start and letter guess; Checkers B6–A5 and computer response. Safe-area controls and scrolling were reachable. Phone screenshot records the keyboard. Phone landscape and its remaining three game boards were not run.
- iPad portrait/landscape and larger text were exercised. Actual VoiceOver speech/focus, minimum-iOS hardware performance, real touch accuracy and the child's independent usability remain unverified.

Final web regression on source 2643aa6: at 375×375, Recovery's scroll container had clientHeight 375 and scrollHeight 521; an actual container scroll reached scrollTop 146. Fresh-start confirmation preserved the malformed original. At 375×667, Tic moves 1,2,3,5,4,6,8,7,9 showed “A good draw!”; undo persisted eight moves. This refresh covers the shared Recovery source change.

Engineering on source 2643aa6: typecheck, lint, 44 regression tests, production web export and Expo Doctor 21/21 passed again. Recovery's advisory design scan returned []. Independent UI review approved the final scrolling change and unchanged recovery/save handlers. CodeRabbit reported “Review limit reached”; its walkthrough is not a completed review. Completed independent engine/save and UI/config reviews provide the repository's advisory fallback.

### Remaining required acceptance

A10 update preservation passed on both owned simulators. Other rows remain partial where the full mode/device matrix, actual audio/VoiceOver, native Files destination, or in-flight AI interruption is unverified. A14/A15 are blocked because no family iPad/iPhone is connected and the iPad's exact model/OS/profile eligibility is unknown. The PR stays held. Passing engineering/source review and extensive simulator journeys do not finish family release acceptance. Execute each remaining matrix before marking its whole case passed.

The development-signed build 3 IPA and SHA256/source manifest are local in the sibling little-island-games-artifacts directory. This is not an App Store/TestFlight release. The one-device profile does not establish the child's iPad eligibility. Public distribution also retains the content-rights and dependency gates documented elsewhere.

Final source web cache fingerprint: 82820aa3c993. Stopped owned static server PID 69995 and verified no listener on 43821. All six routes cold-reloaded again from this cache without console errors. Task-owned native simulators were shut down by exact UDID after closing their Device panels; borrowed simulators/services were left running.

## Internal TestFlight delivery, October 19, 2026

Leon requested TestFlight for his own testing after the family preview. Source `567b5174146123dc630e13cd09d69e99f7e7d2c8` produced a local Xcode 26.6 Release archive and App Store distribution export, version 1.0.0 (4). The runtime game code is unchanged from the recorded build 3 tests. The source configuration gate passed typecheck, lint, 44 tests, web export and Expo Doctor 21/21; CI passed the release configuration, and an independent reviewer approved it. Strict signature, exact bundle/version, both device families, minimum OS16.4 and App Store profile entitlements passed. The temporary signing credentials/keychain/profile were cleaned.

EAS cloud build creation was rejected because the free monthly iOS allowance was exhausted; no upgrade was purchased. The local artifact was submitted instead. Submission `6e2572ae-676d-4c08-8b2f-9113efdf16cc` finished. App Store Connect app `6824481437` processed Apple build `25e90130-e46b-46b0-a271-f3dc0ea3e38d`. Agent-executed UI verification confirmed the Leon internal group has one tester and one build, **1.0.0 (4) — Testing**, with the existing tester account **Invited**. Automatic distribution is off; no public link was created. The final API check timed out, so the final availability evidence comes from the actual group/tester views. See [release details](TESTFLIGHT.md) and [structured evidence](evidence/testflight-build4.json).

This passes beta delivery to the invited account. It does not pass physical installation or the remaining acceptance matrix above. TestFlight no longer requires registering the iPad’s device ID for this route. Its actual model/iPadOS, offline audio and cold launch, Files export/import round trip, VoiceOver, remaining modes/devices and family usability still need verification before overall release acceptance and merge.

## Family feedback integration, October 19, 2026

Leon explicitly requested review, fixes and merge of PR1 after testing TestFlight build4 on his phone. His screenshots establish adult phone installation, home/Tic/checkers/word play and the reported defects. They do not establish child/iPad/offline/audio/VoiceOver acceptance. TestFlight installation supersedes device-registration requirements for A15. Earlier blanket PR holds above describe the previous agent's release workflow; the current source-integration gates and execution ledger are in [POLISH_REVIEW.md](POLISH_REVIEW.md). Public release and the unfinished family acceptance matrix remain separate and unpassed.


## Math practice and optional practice before play — 26 October 2026

Application source `aba07b2`, private TestFlight 1.6.0 (12). The scoped scenario ledger, browser receipt, final code-review status and native host limits are in [MATH_PRACTICE.md](MATH_PRACTICE.md). Full check: 520 tests/40 files and Doctor 21/21 passed; browser practice, cancellation, saved-state and offline journeys passed. Native math interaction did not run because the simulator host/runner failed before interaction. This remains an acceptance gap; it is not superseded by archive/signature checks. Leon explicitly authorized the private beta for real-device testing. Delivery is verified in [testflight-build12.json](evidence/testflight-build12.json). No public release or merge. Owned runtime resources were cleaned.


## Learning growth and warmer voices — 26 October 2026

Private TestFlight1.7.0(13), source `70ed873c8dc3d4b6ae648e7e39b4b020f54fe0e3`, was verified VALID/IN_BETA_TESTING in the existing Leon internal group. The full source gate and CI passed574 tests across45 files, typecheck, lint, web export and Doctor21/21. Both complete offline voice banks contain2766 scripts; all5535 referenced files decoded and match the signed IPA bytes. Both stages across all12 learning games passed actual browser interaction, with original activities/saves, learners, warmups, backups, layouts and final-bank offline checks recorded in [LEARNING_GROWTH.md](LEARNING_GROWTH.md).

Native automation remained blocked by the device daemon timeout. Physical installation/update, audible comfort, native background/rotation/VoiceOver, Files and child usability remain operator acceptance. The held PR13/14/15 stack is not merged and public release is not authorized. [Build13 delivery evidence](evidence/testflight-build13.json) separates beta availability from these unpassed cases. Task-owned runtime resources were cleaned.

## Lagoon Run ramp alignment — 2026-10-29

Agent-executed affected-flow QA on `feat/run-ramp`, based on `bab60fa`; offline web export `0103a6b8e3e5`. A shared worklet surface profile now drives ramp support, incline/deck geometry, shell and hazard heights, power approach height, and shadows. The incline is drawn separately from the flat deck; its three projected sections keep contact within two arena pixels in regression tests. Ground-lane obstacles beside ramps retain their ground height and collision thresholds.

- Passed: `npm run check` (typecheck, lint, 1,165 tests across 71 files, offline web export) and `npm run doctor` (21/21). The unchanged fixtures clear all 56 levels for three stars with Helper off and on; chunk validation, endless runs and pacing checks pass.
- Passed at 390×844 and 1024×768: W1-2 sand → ramp incline → flat deck/boardwalk → raised obstacle and gap → clear; 15 markers, 45 shells, zero hits, three stars, saved stars retained after reload, no page errors. Inspected frames show feet/shadow on the incline/deck and shells at the matching heights.
- Evidence: sibling `little-island-games-artifacts/island-arcade/run-ramp/`, including `final-check.log`, `final-doctor.log`, `final-ledger.json`, `frames60/final-w1-2-*`, and `video/*-fixed60.mp4`. Each seven-second clip contains 420 images, one per controlled browser 60 Hz step. These establish web motion/alignment, not physical presented-frame performance. An earlier tablet reload-readiness failure is retained in `attempts/`; both final viewport runs pass.
- Not run: simulators/native builds and physical family devices, as scoped for this worker. Public-release gates remain unchanged. Independent final-code review belongs to the parent task; this worker did not delegate or open a PR.


## Crab Crossing in 3D (program 4.0, phase 1 gate)

The 3D crossing is the only Crab Crossing: all six worlds, Number Lagoon and Endless. The old 2D board, its art and its tests are gone. The game is described in [ARCADE_GAMES.md](ARCADE_GAMES.md#crab-crossing). These journeys and checks make up the phase gate. Motion and frame rate count only on a device, because the simulator draws just the first 3D frame.

Before installing the gate build on the phone with old stars, save a backup from Settings and take three screenshots: the top of the Crab Crossing screen (total stars), the Free play card (best score) and Kiko's closet. Journey 5 compares against them, and the backup is the way back.

| Journey | Device and user | Expected outcome | Status |
| --- | --- | --- | --- |
| 1. First hop | iPhone; a child of six or seven on a profile that has never played Crab Crossing; W1-1 | The lesson shows what to do without reading. Their own Islander stands on the sand with Kiko behind, crouches on touch, hops on release and crosses the first road. The fourth tap after opening the game is the first hop, with no adult help | Not run |
| 2. A real run | iPhone and the family iPad; Endless with an unused player name | Stop near row 20 and tap Finish; play again with that name and hop past the mark at its best row. About two minutes of fast tapping drops no taps, moves smoothly, always rings the tram first, reacts differently to a car, a tram and a splash, and plays again with one tap after the last heart. One screenshot of the Pause frame meter on the iPad: at most 1% of frames slower than 33 ms, and the line ends "(screen)". "(JS timing)" doesn't count | Not run |
| 3. Stopping to think | iPhone; stop on a rest strip for 30 s | The view settles and waits, the bird appears with "Hop!", and no heart is lost | Not run |
| 4. Counting | iPad; Number Lagoon level 3, "Count on by 2", one wrong stone on purpose | A gentle bounce back, the same three stones, no heart lost, a finish at the last number, and two stars | Not run |
| 5. Nothing lost, and a dare | The phone with old stars; then W2-2 with its dare and Helper on (W5-3's dare, or a new learner, if it's already earned) | At least the same total stars, the same or better best score, every outfit still on Kiko while the Islander keeps their own look, and a result that says the dare was done | Not run |

Checks the lead runs before the gate: VoiceOver through W1-1 and one Number Lagoon level; Reduce Motion through one hit and one tram; the arrows hidden and shown; keyboard and touch on the web build; the iPad in portrait and landscape, turned mid-run; and a save from 3.0.0. Status: not run.

Automated coverage (`npm test`): the engine, levels and proofs (`tests/crossing-rules`, `-levels`, `-proofs`, `-edges`, `-validate`), the world, camera and scene (`tests/crossing-world-*`, `-scenery`, `-colours`), the board and lesson (`tests/crossing-board`, `-first-hop`, `-lesson*`, `-play*`), hits, Kiko and pictures (`tests/crossing-hits*`, `-kiko*`), Number Lagoon (`tests/crossing-numbers*`), dares and saves (`tests/crossing-dares`, `-progress`, with real saves from 3.0.0 (28) and 4.0.0 (21) in `tests/fixtures/crossing-saves/`), and the boundary table (`tests/arcade-boundaries`).

## Rail Parade in 3D (phase 1 gate)

The 3D parade is the only Rail Parade: all six worlds, Clever Chicks and Endless. The old 2D board, its art, its sounds, its certified seeds and the switch that chose between them are gone. The game is described in [ARCADE_GAMES.md](ARCADE_GAMES.md#rail-parade). These journeys make up the phase gate. Motion and frame rate count only on a device.

Gate build: Little Island Dev 4.0.0 (26) on TestFlight, from program/4.0 at `942927d4`. Before installing it on the phone with old stars, the family saved a backup from Settings and took three screenshots: the top of the Rail Parade screen (total stars), the Free play card (best score) and Rilla's closet. Journey 5 compares against them.

| Journey | Device and user | Expected outcome | Status |
| --- | --- | --- | --- |
| J1. First parade | iPhone; a child on a profile that has never played Rail Parade; W1-1 | "Show me" shows swiping to turn without reading. The child's own Islander is at the front, with Rilla and one chick behind, in the sunny open garden: no arrow pad and no snake. The fourth tap or swipe after opening Rail Parade starts the parade, with no adult help, and they gather at least three chicks in their first two tries | Accepted by the family on build 26 |
| J2. A real parade | iPhone and iPad; Endless with an unused player name, about two minutes each, quick one-square U-turns | (a) Turns start the moment of the swipe, with a small lean, and nothing turns by accident; corners glide and new chicks join softly at the tail. (b) The iPad turned from portrait to landscape and back mid-parade keeps the same garden and the round. (c) "Show arrows" on, then off: the board makes room for the pad and gives it back. (d) One screenshot of the Pause frame meter on the iPad near the end. (e) A bump costs a heart with no shake, the line shrinks back to three, the gathered chicks still count, and it waits for a swipe. (f) Finish ends a parade with the score on the board | Accepted by the family on build 26. Not checked: (b) the iPad turned mid-parade, and (d) the iPad frame-meter screenshot |
| J3. Near the fence, the snake, and waiting | iPhone; a child; W1-5, where the snake first appears | Tight turns along the fence feel fair and responsive. One bump on purpose, then 20 s without touching: one heart, no shake, the line back to three, and the parade waits calmly. Past the snake, the phone turned sideways mid-parade stays upright and the round carries on, here and in a World 2 level | Accepted by the family on build 26 |
| J4. Counting and spelling | iPad; a child; Clever Chicks level 3 ("Two by two") and level 5 (the first pictured word) | (a) Waiting 20 s before moving: the garden waits, with no timer. (b) One fence nudge and one wrong tile in each level: a soft stop with no penalty, a gentle bounce back, no heart lost, the tiles where they were, and two stars. (c) On the iPhone, Clever Chicks level 1 stays upright when the phone is turned after a step. (d) The spoken intro, then "Hear how to play" in the other voice: both natural, saying "One swipe, one step. Step onto the numbers in order, or spell the picture word. The parade waits for you." | Accepted by the family on build 26. Not checked: (d) the intro heard by ear in both voices; speech-to-text matched the script |
| J5. Nothing lost, and a dare | The phone with old stars; then W1-5 with its dare ("6 chicks in a row") and Helper on (W4-3's "12 chicks in a row", or a new learner, if it's already earned) | At least the same total stars, the same or a better best score, every outfit still unlocked and chosen on Rilla while the Islander keeps their own look, and a result that says the dare was done | Accepted by the family on build 26 |

The steps marked "Not checked" were not run on a device; they are not passes. The journeys were first run in a web browser at iPhone and iPad sizes, because the simulators could not draw the 3D garden smoothly.

Automated coverage (`npm test`): the rules, levels and proofs (`tests/parade-*`, including `parade-proofs` for the proof fingerprint), the garden, camera and scene (`tests/rail-garden-*`), the board, steering and lesson (`tests/rail-play*`, `rail-steering`, `rail-chicks-board`, `rail-first-parade`, `rail-lesson*`), access, the arrow pad and the upright lock (`tests/rail-access*`, `rail-upright`), Rilla's pictures (`tests/rail-rilla-pictures`), sounds (`tests/rail-moments`), dares and saves (`tests/rail-dares`, `rail-helped-chain`, `rail-progress`, `rail-play-saves`, with real saves made on the 2D board by 3.0.0 (28) and 4.0.0 (21) in `tests/fixtures/rail-saves/`), and the boundary table (`tests/rail-parade-boundaries`, `tests/arcade-boundaries`).

## Canoe Cargo in 3D (program 4.0 gate)

The 3D canoe hold is the only Canoe Cargo: all six worlds, Number Voyage and Endless. The old 2D board, its seven shapes and turn tables, its art and its tests are gone, and so is the switch that chose between them (CC1.18, #266). The game is described in [ARCADE_GAMES.md](ARCADE_GAMES.md#canoe-cargo). These journeys make up the gate. Motion and frame rate count only on a device.

Gate build: build 29. The product owner played it on family devices on 22 December 2026 and accepted the 3D game as a whole; results for each journey step are not recorded here, and a step without a recorded result is not a pass. Before installing it on the phone with old stars, the family saves a backup from Settings and takes three screenshots: the top of the Canoe Cargo screen (total stars), the Free Play card (best score) and Poko's closet. Journey 5 compares against them.

| Journey | Device and user | Expected outcome | Status |
| --- | --- | --- | --- |
| J1. First voyage | iPhone; a child of six or seven on a profile that has never played Canoe Cargo; W1-1 | "Show me" shows sliding, turning and dropping without reading. Their own Islander and Poko stand on the dock by the 3D canoe hold. Tapping anywhere turns a bundle on the first try, dragging anywhere slides it, and the warm lantern light shows the exact cells where it will land. A full row flashes gold and a canoe sails out. The fourth tap after opening Canoe Cargo starts placing the first bundle, with no adult help | Build 29 accepted as a whole |
| J2. A real Endless voyage | iPhone and iPad; Free Play with an unused player name, about two minutes each | Slow pulls and quick flicks feel different; a bundle swapped into the Deck comes back; a multi-row sail has its own celebration; the hull dips with no sideways shake. One screenshot of the Pause frame meter on the iPad near the end. Finish keeps the score on the family board | Build 29 accepted as a whole |
| J3. Full hold, Big Wave Rescue and Pause | iPhone; a child; W3-1 (Moon Tide) | Cargo in the top four rows brings the high-water warning. Filling the hold costs one heart and a friendly Big Wave Rescue clears the top rows, then waits on "Continue" for as long as it takes. Pausing mid-fall and resuming shows "Continue" and a calm 3, 2, 1 | Build 29 accepted as a whole |
| J4. Number Voyage | iPad; a child; level 1 (sum 9) and level 5 (sum 15), waiting 20 s before the first drop, and one row that misses the sum in level 5 | Bundles never fall on their own; the row totals update as they slide; a matching row sails two canoes and the missed one sails one; no hearts are shown or lost. Level 1 finishes with 3 stars and level 5 with 2 | Build 29 accepted as a whole |
| J5. Nothing lost, a dare and buttons | The phone with old stars; Pause's "Show buttons" on and off; W1-6 with its dare ("Two canoes at once") and Helper on (W5-2's "Three canoes at once", or a new learner, if it's already earned) | At least the same total stars, the same or a better best score, every Poko outfit still unlocked with the same one chosen, the "moon-canoe" sticker unchanged, the Islander's own look unchanged, the five buttons appearing and leaving cleanly, and a result that says the dare was done | Build 29 accepted as a whole |

Automated coverage (`npm test`): the rules and bundles (`tests/cargo-bundles`, `-turns`, `-landing`, `-gravity`, `-clears`, `-beats`, `-deck`, `-tides`, `-hearts`, `-pause`, `-validate`, `-determinism`, `-invariance`), the worlds, levels and proofs (`tests/cargo-worlds*`, `-levels`, `-bot`, `-proofs`, `-voyage-proofs`), Number Voyage (`tests/cargo-voyage*`), the harbor and scene (`tests/cargo-harbor-*`, `-play-scene`, `-worlds-3d`), the board, touch, buttons and Pause switches (`tests/cargo-play*`, `-touch`, `-controls`, `-feel*`, `-board-controls`, `-buttons-layout`, `-pause-controls`, `-settings`, `-escape-pause`, `-sheet-focus`), the lesson (`tests/cargo-lesson*`, `-first-bundle`), access (`tests/cargo-access*`), Poko (`tests/cargo-poko-*`), sounds (`tests/cargo-sounds`, `-cues`), dares and saves (`tests/cargo-dares`, `-dare-words`, `-progress`, with real saves from 3.0.0 (28) and program 4.0 in `tests/fixtures/cargo-saves/`), the whole screen as it ships (`tests/cargo-shipped-screen`, `-on-screen*`) and the boundary table (`tests/arcade-boundaries`).
## Palm Patrol in 3D (phase gate)

The 3D grove is the only Palm Patrol: all six worlds, Number Grove and Endless. The old 2D board, its art, its certified pars and the `PALM_3D` switch that chose between them are gone. The game is described in [ARCADE_GAMES.md](ARCADE_GAMES.md#palm-patrol). Motion and frame rate count only on a device.

Gate journeys: (1) a first toss on W1-1 by a child who can't read the hints; (2) about two minutes of Endless on the iPhone and the iPad, with one Finish and one frame-meter screenshot on the iPad; (3) W2-1's dives, leaf shield and guaranteed power-up, and W3-8's armor, 15 s breather and Crown Beetle; (4) Number Grove level 4 with a wait, one wrong beetle and Help, for two stars; (5) old stars, bests, launcher designs and stickers kept, and the W1-5 dare done with Helper on.

Status: the product owner played build 29 on 22 December 2026 and accepted the full 3D game on family devices. This ledger holds no journey-by-journey notes from that play.

Automated coverage (`npm test`): the rules, levels, bots and proofs (`tests/patrol-grove`, `-dives`, `-powerups`, `-hits`, `-crown-end`, `-worlds*`, `-bot`, `-proofs`, `-pool`, `-validate`, `-run`, `-play`), the entry and the shipped screen (`tests/patrol-entry`, `-shipped-screen`), the grove, camera and scene (`tests/palm-grove-*`, `patrol-drawn`, `-scenery-fixes`), the board, controls and lesson (`tests/patrol-board`, `-control`, `-first-toss`, `-lesson*`), access (`tests/patrol-access*`), Number Grove (`tests/patrol-number-grove*`), pictures, stickers and sounds (`tests/patrol-pictures`, `-stickers`, `-sounds`), dares and saves (`tests/patrol-dares`, `-progress`, with real saves in `tests/fixtures/patrol-saves/`), and the boundary table (`tests/arcade-boundaries`).

## Beach Ball in 3D: Stage 3 gate build (program 4.0)

The gate build turns on the 3D beach for every world, Counting Coast and Free Play, solo and two-player (BB1.24, #292). BB1.25 (#293) then retired the 2D Beach Ball: its engine, its flat court and pictures, its 2D ball and paddle art, the `BEACH_3D` switch and the off-switch tests are gone, so the 3D beach is the only Beach Ball. That change waits to merge until the family accepts build 31's all-worlds Beach Ball. Every save from the 2D game reads as it did before the retirement (`tests/beach-retired-2d-saves.test.ts`, against what `d1ed535c` read). The game is described in [ARCADE_GAMES.md](ARCADE_GAMES.md#beach-ball). Motion and frame rate count only on a device, because the simulator draws just the first 3D frame.

Gate build: family build 31. Before installing it on the phone with old stars, the family saves a backup from Settings and takes three screenshots: the top of the Beach Ball screen (total stars), the Free Play card (best score) and the closet ("Paddles" since the checkpoint). Journey 5 compares against them, and the backup is the way back.

| Journey | Device and user | Expected outcome | Status |
| --- | --- | --- | --- |
| J1. First solo rally | iPhone; a child of six or seven on a profile that has never played Beach Ball; W1-1 against Gentle Bibi | "Show me" shows dragging the paddle and curving a return without reading. Their own Islander holds the paddle at the bottom with Bibi's paddle across the sand. A swipe across the ball adds speed and angle; holding still gives a soft return. Each point gives a splash and a shrinking drop-in ring served to whoever conceded. They win W1-1 in their first two tries and see the 1.60 s celebration. The fourth tap after opening Beach Ball starts the first match, with no adult help | Not run |
| J2. Two players on one device | iPhone and the family iPad, portrait; once with a saved learner picked for Player 2 in Family Setup, once with a typed name that isn't saved | Both Islanders face each other on the same court (a name that isn't saved shows the neutral coral Islander). Both scores, turned to each player, and Pause sit in the right beach rail outside the court, so no thumb or live ball touches the UI. Two fingers at once never steal or jitter a paddle. "Match point!" at 4–x (or 6–x); the winner sees "<Winner> wins!" and the other player "Great match!"; the match tally updates on the result card | Not run |
| J3. Free Play, the tiers and Bibi | iPhone and iPad; first the test build's watchable 20-point match from solo Free Play's Pause sheet, then about two minutes of solo Free Play on Steady and Zippy with an unused name, letting Bibi win early points | The 20-point match changes beach in order at 4, 8, 12, 16 and 20 points, and the moving tide waits until no ball is in play and starts from the middle. Difficulty steps up only on the child's own points. Bibi never drifts off straight shots, misses wide and banked shots, tires after 6 returns and rests after 8. One screenshot of the Pause frame meter on the iPad near the end, then Finish: the result shows the exact score, and the family board follows its own rule (a zero score changes nothing; a positive one keeps that name's higher score; the top five stay) | Not run |
| J4. Twists, the turtle and Counting Coast | iPad; a child; W2-1, W6-1, then Counting Coast level 1 ("Two by two") and level 5 ("High fives") | The ball bounces off the float ring while the turtle naps undisturbed. In W6-1 two balls, reversing gusts and the moving ring never stall a ball on a wall, and no pop or "Match point!" banner covers a live ball. Counting Coast stays calm and untimed, with "+2" and "+5" pops to 10 and 25 | Not run |
| J5. Nothing lost, and a helped dare | The phone with old stars; then, on a profile that shows dares and hasn't earned it, W2-1's "Rally of 6" (W4-1's "Rally of 8" if it's earned) with Helper on, using still blocks | At least the same total stars, the same or a better best score, a paddle design unlocked and chosen for every outfit they had, the Islander's own look unchanged, and the same shelf picture and "sea-star" sticker. The result says the dare was done, and after closing and reopening the app the mark is still earned, recorded as helped | Not run |

Checks the lead runs on the gate build: VoiceOver through match start, scoring and the finish in W1-1 and Counting Coast; Reduce Motion through paddle hits, the bounce shadow, drop-in rings, Bibi tiring and the celebration; keyboard (ArrowLeft/ArrowRight, and A/D for Player 2) and touch on the web build; the iPhone and iPad turned mid-rally, including the compact 375×667 two-player rail and the 667×375 side HUD; Pause, Back to level map, backgrounding and Helper during the celebration; every Home sky and weather; Helper on and off mid-rally; and a save from 3.0.0. Status: not run. Nothing in this section was tried on a device before the build; build 31 is the device test.

Pre-gate checks run for the BB1.24 pull request (automated, not on a device). They are kept as that pull request ran them; the switch, the off-switch tests and the three switch states they name were retired in BB1.25:

- Every `tests/beach-*` file except the skilled sweeps (`tests/beach-skilled-*`), plus `tests/beach-skilled-bot`: passed.
- The boundary table: `npm run arcade:boundaries` regenerated `docs/ARCADE_BOUNDARIES.md` with no Beach Ball easing on any of the 56 levels, and all 11 old Beach Ball notes are retired from `src/arcade/restBeats.ts`. `tests/arcade-boundaries` passes with no stale note and Helper strictly easier everywhere. `tests/beach-play-boundaries` proves all three stages: an empty switch with the 11 old notes put back, the checkpoint (World 1 and Free Play) with 10, and everything on with none.
- The off switch: `tests/beach-play-switch` ("with BEACH_3D empty") and `tests/beach-access-switch` route every world, Counting Coast and Free Play to today's 2D game unchanged; its "as it ships" test plays all 56 levels and Free Play in 3D, solo and together.
- The arcade tests that read Beach Ball's switch (`tests/arcade-closet-words`, `-end-beat-save-once`, `-family-setup`, `-header-*`, `-own-lesson`, `-plays`, `-resume-focus`, `-speech-keys`, `-teaching-by-level`, `-action*`, `-dares`, `-feel3*`, `-art-imports`), `tests/free-play-helper`, the closet, presentation and lexicon tests (`tests/lexicon-switch-guard`, `tests/flight-lexicon`, `tests/arcade-correctness`, `tests/profile-separation`), `tests/gamekit-canvas-audio` and `tests/word-search-adoption`: passed.
- Save exactly once: `tests/beach-end-beat-save-once` mounts the real 3D board in the real arcade screen with the shipped switch. A match left to the map from Pause, sent to the background, or with Helper switched on during its 1.60 s celebration is saved once, solo on W1-1, W2-1 and W5-1 and in a two-player match through the board's own Pause; the two-player match tally counts each win once.
- Saves: `tests/beach-ball-saves` opens the 3.0.0 (28) and 4.0.0 (21) saves with every star, best, design, sticker, name and dare mark at all three switch states, and a save this build writes is read by the previous version's own rules.
- Typecheck, lint, `npm run doctor`, `npm run export:web` and the word guard on the export: passed.

Automated coverage (`npm test`): the rules, court, serves and physics (`tests/beach-play-rules`, `-serve`, `-physics`, `-court`, `-controls`, `-pause`, `-validate`, `-worlds`, `-twists`), Bibi and the bots (`tests/beach-play-bibi`, `-child-bot*`, `tests/beach-skilled-*`), Free Play and its fixture (`tests/beach-play-free`, `-free-scoreboard`, `tests/beach-fixture*`), Counting Coast (`tests/beach-counting`), the beach, camera and scene (`tests/beach-3d-*`, `-worlds-3d`, `-paddle-scene`, `-effects*`), the board and HUD (`tests/beach-board*`, `-first-match`, `-ball-framing`, `-ball-screen`), the play entry and level table (`tests/beach-play-entry`, `tests/beach-levels`), the lesson (`tests/beach-lesson*`), access (`tests/beach-access-*`), pictures and words (`tests/beach-ball-pictures`, `-paddle-pictures`, `-paddle-words`), sounds (`tests/beach-sounds`), dares and saves (`tests/beach-ball-dares*`, `-saves`, `tests/beach-retired-2d-saves`, `tests/beach-end-beat-save-once`, with real saves in `tests/fixtures/beach-saves/`) and the boundary table (`tests/beach-play-boundaries`, `tests/arcade-boundaries`).

## Fruit Bat Flight in 3D: checkpoint (program 4.0)

The checkpoint is the first playable, not a gate. World 1 (Sunset Forest) and Endless play the new 3D flight; Worlds 2 to 6 and Number Canopy still play the 2D game, and the closet, shelf, Home icon and tagline stay as they were. Motion and frame rate count only on a device, because the simulator draws just the first 3D frame.

Checkpoint build: Little Island Dev 4.0.0 (30) on TestFlight, from program/4.0 at `98d5a636`. Before installing it on the phone with old stars, the family saves a backup from Settings and takes three screenshots: the top of the Fruit Bat Flight screen (total stars), the Free play card (best score) and Tavi's closet. Journey 5 compares against them, and the backup is the way back.

On 22 December 2026 an agent ran the parts a browser can show on a web export of exactly `98d5a636`, in T3's preview browser at 390×844, 320×568, 844×390 and 820×1180 turned to 1180×820. Browser checks are not family acceptance, and a step not run is not a pass. Some flights were flown by a small script that sends the same key presses as the keyboard; the journeys' taps and buttons were pressed through the browser. Evidence is in the sibling `little-island-games-artifacts/v4/fruit-bat-checkpoint-qa/`, outside this repository; files named below are in that folder, and those starting `r1-` were added after review.

Method: before sending a scripted key, check that the preview is drawing frames, and judge a lift only after a frame has drawn. A preview tab that isn't in front can slow to about one frame a second, and a key then shows only on the next drawn frame.

| Journey | Device and user | Expected outcome | Status |
| --- | --- | --- | --- |
| J1. First flight | iPhone; a child of six or seven on a profile that has never played Fruit Bat Flight; W1-1 | The lesson shows what to do without reading; their own Islander hovers on the glider with Tavi nearby; the first tap lifts at once; at least three trees in their first two tries. The fourth tap after opening the game is the first lift, with no adult help | Passed in web build at 390×844 (agent), on a fresh profile: after the game opened from the Arcade shelf, tap 1 "Play · W1-1", tap 2 "Show me & play", tap 3 "I'm ready · let's play", and tap 4 on the play area lifts. A page trace of the flight on every drawn frame shows the glider resting before tap 4 and rising (phase start to fly, upward speed 0.611) on the first frame drawn after it (`r1-j1-0` to `r1-j1-5`, `r1-j1-taps-1-4-and-lift-trace.txt`). The lesson shows the glider lifting through openings with a tap ring; the Islander is on the glider with Tavi behind (`j1-390x844-lesson-frames.png`). Not checked (device): a child playing, three trees in two tries, and touch delay |
| J2. A real flight | iPhone and the family iPad; Endless with an unused player name, about two minutes each | Every tap lifts, quick, not floaty; motion smooth on both; the first hits cost a heart and wait; one tap flies again after the last heart; that name's best finished score is on the board. One screenshot of the Pause frame meter on the iPad | Passed in web build at 390×844 (agent): a made-up name, one flight ended with Finish at 10, and "Zephyr · 10 points" on the family board; after the last heart, one tap on Fly again starts a new flight with three hearts (`j2-390x844-endless-name-fly-finish-board.png`, `j2-390x844-out-of-hearts-fly-again.png`). Not checked (device): feel, smoothness, two minutes on each device, and the iPad frame meter (shown only in Little Island Dev, not in the web export) |
| J3. Soft sky, soft ground, real wind | iPhone; a child; W4-1 | No heart lost at the clouds or the leaves, one heart for a tree, wind streaks before each gust, and a hover that waits 30 s | Not run (World 4 is still 2D at the checkpoint). The soft edges were checked in World 1 instead (below) |
| J4. A sum | iPad; a child; Number Canopy level 1, a 20 s wait and one wrong ring | The glider waits; the same sum comes back; no hearts lost; two stars | Not run (Number Canopy is still 2D at the checkpoint) |
| J5. Nothing lost, and a dare | The phone with old stars; W1-6 with its dare and Helper on (W4-4's, or a new learner, if it's already earned) | At least the same total stars, the same or better best, the old outfits still unlocked with the same one chosen, the Islander's own look unchanged, and a result that says the dare was done | Not checked (device): waits for the family's phone. A 3.0.0 save restored in the browser kept its stars, best and outfits (below) |

Lead checks:

- Soft edges in World 1: passed in web build at 390×844 (agent). Rising into the clouds and sinking to the leaves left three hearts; the next tree took one (`soft-edges-390x844-clouds-leaves-tree.png`, `soft-edges-390x844-hearts-3-3-2-2.png`).
- Keyboard and touch: passed in web build at 390×844 (agent). On W1-1, real Space, W and Up key presses each lifted the glider on the first frame drawn after the key (upward speed back to 0.611, height rising), and a pointer tap lifts (J1). Tab reaches Map, then Pause, and Enter on the focused Pause opened "Your game is paused" mid-flight (`r1-keys-1` to `r1-keys-4`, `r1-keyboard-trace.txt`). Fruit Bat has no Pause key of its own (Canoe Cargo has P and Escape); the spec doesn't ask for one.
- Helper switched on and off mid-flight: passed in web build at 390×844 (agent). On: five hearts with the hit already taken still counted, and the flight waits for a tap. Off after four hits: the flight ends, as the spec says (`helper-midflight-390x844-hearts.png`, `keyboard-pause-helper-390x844-frames.png`).
- Endless Finish during the landing: passed in web build at 390×844 (agent). From the last hit until the result, Finish stays in place, dimmed and disabled (`j2-endless-landing-trace.txt`).
- The iPad size turned mid-flight: passed in web build at 820×1180 turned to 1180×820 (agent). The same round carries on: the flight stops on "Tap to fly", counts 3, 2, 1 and goes on from the same tree. No screenshot; a recording at this size made the preview app run out of memory, so the evidence is a state trace (`ipad-turn-820x1180-to-1180x820-trace.txt`).
- Home skies and weather: passed in web build at 390×844 (agent). W1-1 opened and flew under Night with rain, Sunset with snow, Night with fireflies and Sunset with leaves, one frame each (`sky-night-rain-390x844-w1-1.png`, `r1-sky-sunset-snow-…`, `r1-sky-night-fireflies-…`, `r1-sky-sunset-leaves-…`), and the board was given each sky and weather (`r1-skies-trace.txt`); then back to Day and clear.
- Landscape 844×390 and small 320×568: passed in web build (agent). At 844×390 the W1-1 level card's "Let's play" button is on screen without scrolling (`r1-landscape-844x390-w1-1-level-card.png`), and the flight's HUD, Map and Pause fit and a tap lifts (`w1-1-844x390-landscape-hover-lift.png`). At 320×568 the card and the flight fit the same way (`w1-1-320x568-card-and-flight.png`). Nothing scrolls sideways at either size.
- Labels: passed in web build at 390×844 (agent), read from the page: the level buttons ("Sunset Forest, level 1, First flutter, 0 stars"), "Pause", the play area ("Fruit Bat Flight. Double-tap to lift the glider through the openings.") and Endless's "Finish, and keep your score" (`accessibility-labels.txt`). VoiceOver: not checked (device).
- Nothing changed where it shouldn't: passed in web build at 390×844 (agent), one frame each. W2-1's card ("Tap to flap. Follow the glowing fruit.") and Show me lesson ("Tap ↑ then glide") and Number Canopy level 1's card ("Fly through the answer.") and Show me lesson ("2 + 1 = ?") are today's, and the Number Canopy board is the old 2D game ("Flight sky. Tap to flap") (`r1-unchanged-…`). The closet is still "Dress Tavi" with today's four outfits and words (`r1-unchanged-closet-dress-tavi-390x844.png`), and the Arcade shelf keeps today's picture and tagline, "Little wings. A glowing forest adventure." (`r1-shelf-390x844-tagline-picture.png`). The shelf and Home icon stay on today's art in code until step 2 turns `flightWholeGame()` on.
- A save from 3.0.0: passed in web build at 390×844 (agent). `tests/fixtures/flight-saves/family-3.0.0-28.json`, restored through Settings' "Choose a backup to restore", kept its Fruit Bat stars (72), stickers (16), Free-play record and board (37) and all four outfits with Ocean explorer chosen (as Nova) (`save-3.0.0-390x844-fruit-bat-screen.png`, `save-3.0.0-restore.txt`).
- Reduce Motion through one hit and one gust: not checked. The preview browser can't set Reduce Motion.
- 320×568 at the largest text: not checked on device; covered by `tests/flight-controls-header` and `flight-every-way-text`.
- Motion, frame rate and the Pause frame meter: not checked (device).

The delayed lift seen in the first run was the preview browser, not the app: the tab had stopped drawing frames, so a lift key was taken and applied on the next drawn frame. With frames drawing normally, the key lifted within one frame.

Known on web: after Pause and then "Resume play", keyboard focus is back on the Pause button, so Space opens Pause again; Up and W still lift. Touch can't hit it. It's tracked for the gate.

Automated coverage (`npm test`): the rules, course, levels and proofs (`tests/flight-rules`, `-lift`, `-course`, `-worlds*`, `-bot`, `-proofs`, `-prove-cache`, `-proved-lazy`, `-fuzz`, `-validate`, `-never-counted`, `-pause`), the forest, camera and scene (`tests/flight-world-*`, `-play-scene`, `-effects`, `-animation`), the board, controls and lesson (`tests/flight-play-*`, `-first-lift`, `-controls-header`, `-lesson*`, `-skia-feel`, `-premium`), every way in (`tests/flight-every-way-*`: Helper, motion, sky, text size, turning and voice), the ride through the raised forest, its one look and Tavi's cheers (`tests/flight-ride*`, `-raised-*`, `-one-look`, `-tavi*`), the saddles (`tests/flight-saddles`), Number Canopy (`tests/flight-canopy*`), sounds and words (`tests/flight-sounds`, `-moments`, `-lexicon`), dares and saves (`tests/flight-dares`, `-saves`, `-play-saves`, with real saves from 3.0.0 (28) and 4.0.0 (21) in `tests/fixtures/flight-saves/`), and the boundary table (`tests/flight-boundaries*`, `tests/arcade-boundaries`).

## Fruit Bat Flight: the 3D flight is the only one (p1.13)

p1.13 (#197) retired the 2D Fruit Bat Flight. Its engine, flat sky and palms, bat pictures, flap, fruit and bump sounds, combo chimes, two spoken intros (`arcade-flight-intro` and `arcade-flight-math`, with their clips) and the `FLIGHT_3D` switch are gone. Every world, Number Canopy and Endless now play the 3D forest, with the child's Islander riding Tavi. The cleared-level chime stays. The checkpoint record above is kept as history.

Saves are kept. `tests/flight-retired-2d-saves.test.ts` opens all five Fruit Bat save fixtures through the real Store and matches `tests/fixtures/flight-saves/read-before-p1.13.json`, which was recorded at 41ba9205 before anything was deleted. Opening writes nothing, except that a 3.0.0 save upgrades its envelope once, as it always has. Number Canopy keeps the 2D game's sums, number of questions, skills and credit (`tests/flight-canopy`, checked against `tests/fixtures/flight-canopy/today-2d.json`).

Build 34 comes from p1.13's merge. Before installing it on the phone with old stars, the family saves a backup from Settings and takes screenshots of the Fruit Bat screen (total stars), the Endless card (best) and the closet ("Saddles").

| Check | Expected outcome | Status |
| --- | --- | --- |
| Nothing lost | The same Fruit Bat stars, Endless best, saddles (chosen one included) and dare marks as in the screenshots | Not run |
| First ride | On a profile that has never played Fruit Bat, W1-1's "Show me" shows the ride, and the first tap lifts Tavi | Not run |
| Number Canopy | Level 1 asks its sums at the rings, untimed, and a wrong ring brings the same question back | Not run |
| Endless | Ride past a few trees, finish from Pause, and the best is saved once | Not run |
| Sound | The lift, golden fruit, tree bump and cleared chime play; nothing plays the old flap | Not run |

The pre-merge checks for the p1.13 pull request are in its description.

## Native family-preview build path (Library 3.0)

The Library catalog, asset, speech and vector maps (`src/library/{catalog,assets,speech,vectors}.generated.*`) are committed in **default** mode: 0 reviewed items and the 50 legacy Explore topics. Xcode and EAS bundle whatever is on disk, so a native build made straight from a clean checkout silently ships the legacy catalog. (Build 7 of the combined 3.0 QA did exactly that.) Use the committed path:

```bash
# one command: regenerate for preview, assert, build, restore (also if the build fails or is interrupted)
npm run ios:preview-build -- xcodebuild -workspace ios/LittleIsland.xcworkspace -scheme LittleIsland \
  -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath build/dd CODE_SIGNING_ALLOWED=NO build

# or in two steps, around any build you drive yourself (EAS, Xcode, an archive)
npm run ios:preview-bundle-prep   # EXPO_PUBLIC_LIBRARY_PREVIEW=1 regenerate; asserts preview:true and >100 items
#   ... build ...
npm run ios:restore-generated     # git checkout the four generated files; asserts the default catalog is back
```

- The script refuses to start if the four generated files have uncommitted edits, because restoring would discard them. **Never commit preview-mode generated files**; `git status` must be clean afterwards.
- It sets `EXPO_PUBLIC_LIBRARY_PREVIEW=1` for the build. Add any other `EXPO_PUBLIC_*` flag (for example `EXPO_PUBLIC_HOME_LAB=1`) on the command line before `npm run`.
- Check the build, not just the script: the installed app's Library must show the reviewed collections, not "50 topics". The bundle hash and the preview item count belong in the QA record.
- The release path regenerates **default** mode after `--approve`; this path is only for family preview and TestFlight preview builds.
- `ios/` is generated (gitignored). After `npm ci`, **re-run `pod install`**: `npm ci` wipes ExpoSQLite's generated sources. CocoaPods 1.16 here fails on Ruby `json` 3, so pin it:

  ```bash
  cd ios && ruby -e "gem 'json', '< 3'; load Gem.bin_path('cocoapods','pod')" install
  ```

  If ExpoSQLite still fails to compile, clear its stale build outputs under `build/dd` and rebuild.

## Launch recovery and save status (program 4.0)

How launch, the error boundaries and save status behave is described in [PROFILE_SAVES.md](PROFILE_SAVES.md#launch-notices-and-error-boundaries-program-40). Evidence for the rows below is in the sibling `little-island-games-artifacts/v4/f-launch-recover/` and `v4/f-followups/` folders. Simulator checks are not family-device acceptance, and none of these rows has been run on a physical iPhone or iPad yet.

| Journey | Expected outcome | Status |
| --- | --- | --- |
| Save naming content this build lacks | Launch reaches the map; only those rounds and marks rows are set aside; original kept in Previous saves; only that person sees one line with OK | PASSED on simulator (F launch-recover round 1, G5 container) |
| Notices row read fails | Retried once; a second failure opens Recovery and changes neither the save nor the row; Try opening again keeps every notice | Component tests only |
| Restore or Start fresh with notices showing | The row clears in the same write as the replacement; a failed replacement keeps save and notices and shows the error | Component and SQLite adapter tests |
| A screen fails to render mid-write | Only that screen shows "Little Island needs another try."; Try again re-renders it with the held save still pending; the save lands and a relaunch keeps it; Back to the map works | PASSED on iOS 26.5 simulator (probe builds, F launch-recover fix rounds 2 and 3) |
| The navigator fails mid-write (UI boundary) | Same error screen; the Store isn't remounted or reloaded; Try again opens the map and reopens the child's screen with its board; the held save lands; relaunch keeps it. Failing again on the reopened screen goes to the map | PASSED on iOS 26.5 and 18.5 simulators for reopen; repeat-failure-to-map by component tests only |
| The Store fails | "Little Island needs a restart." with no buttons and how to close and reopen; nothing new written; accepted writes drain; a cold start opens the last durable save | PASSED on iOS 26.5 simulator |
| First load hangs | "Getting your island ready…", then the 15 s timeout Recovery; Try opening again opens the map; a late load writes nothing | PASSED on iOS 26.5 simulator |
| Per-key draft status | One game's saved move never clears another game's unsaved one; a successful full save (Try saving again, discard, Cove person change, a Challenge start or finish) clears all draft debt; Library pause then saves without asking again; a refused Library change still shows | Component tests (`launch-recover-store-above`, `launch-followups`) |
| Fast Refresh or a development double effect | The same Store keeps accepted changes, its queue and ownership, reads storage once, and never writes stale settings over a newer save | Component tests through the real React Refresh runtime and a replayed effect (`launch-followups-refresh`, `launch-followups`). Development only; not run in Metro on a device |

Still open: the launch-log ring is best effort; reopening restores one screen, not the whole stack; a Store-failure restart can't wait for a write still draining.
