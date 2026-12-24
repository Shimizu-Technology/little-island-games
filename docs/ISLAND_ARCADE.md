# Island Arcade, board classics and learning levels

Authorized 27 October 2026. Leon asked for arcade games in the spirit of Flappy Bird, Subway Surfers, Tetris and Block Blast, older classics with an island twist, learning built into the games, and a clear easy-to-hard level system for the learning games. He asked for all of them to be built properly and delivered to the private TestFlight group.

Base: `feat/learning-growth` at `01d5e68` (private TestFlight 1.7.0 (13)). Integration branch: `feat/island-arcade`, owned by the lead (Claude). Target build: **1.8.0 (14)**. PRs 13–15 remain held for family acceptance, so this work stacks on them.

## Leon's decisions

- **Inspiration is fine.** Close mechanics are accepted for this private, non-commercial family build. We still use our own names, art and island setting, and we never put another game's name in the UI. Public release stays a separate gate.
- **Fun and enticing, not manipulative.** Kids should want to play, and parents should trust what they're playing.
- **Learning inside the games.** This includes problems between levels and learning built into the mechanics.
- **Build all of them properly**, not a sample.

## House rules for every arcade and board game

Allowed:
- Level maps grouped into worlds
- 1–3 stars per level with goals shown before play
- Every world, level and Endless open from the start (Leon's decision D1, 8 November 2026). Stars are achievements, not keys
- Cosmetic outfits that are earned with stars, kept as themed showpieces
- A shared sticker book
- Personal bests and a local family high-score board using the remembered player names
- Celebrations, music, sound effects and haptics

Never allowed:
- Currency, purchases, ads or external links
- Lives or energy that refill over time
- Streak penalties or notifications
- Random paid-style rewards. A chest always shows which sticker it holds before it's opened.

Other rules:
- **Gentle start.** The first world of every game is forgiving and teaches by showing. Each real-time game has a **Helper** option (slower speed, wider gaps, or bumps that cost time instead of ending the run). Stars stay earnable with Helper on.
- **Grown-up controls,** behind the existing grown-up gate: an optional **arcade break reminder** (off by default; 15/20/30/45 minutes). The reminder appears only between levels, never during play.
- **Learning:**
  1. **Treasure chest.** After a cleared level, an optional chest offers one question from the existing practice engine (`src/practice`) at the active learner's practice settings, or the game's natural subject. Help is always available and helped answers count. A wrong answer gives a hint and another try. Skipping costs nothing; a chest comes back after the next level. Solving it adds the shown sticker. Results go to the existing learner and practice notes.
  2. **Learning world.** Every arcade game has at least one world where the learning is the mechanic itself. See the game table.
  3. **Reading is never under time pressure.** In real-time games, reading only happens in paused or turn-based moments. Quick math choices in a slow learning world are fine.
- **Saves.**
  - Progress is stored per learner, using the active learner from `src/learn/learners.ts` with "family" as the default. It covers stars, open worlds, stickers, outfits, bests and settings, kept in new optional, strictly validated fields; the save version stays 1.
  - Old saves load unchanged. Corrupt data is preserved through the existing recovery path.
  - Unfinished Reef Builder rounds are saved per learner in an optional version-1 session envelope (engine state version 2), through the existing Store commit/recovery path. Map Continue restores the exact reef and tray. Starting another Reef round replaces it; finishing clears it. Shell Song playback and other real-time rounds are not persisted.
  - A level in progress in a real-time game is not saved. It pauses on background, sheets and navigation, and restarts if the app is closed.
- **Platforms.** Native iPhone/iPad and the offline web export (first load online, then offline), in phone and tablet sizes, portrait and landscape where the game allows. Touch first; keyboard on web is a bonus.
- **Performance.** Smooth play on the 2019 iPad mini (5th gen, A12) class of device. Real-time games show their frame budget in the kit's dev overlay. Simulator numbers are evidence, not physical acceptance.
- **Accessibility.**
  - Large touch targets and labelled controls.
  - Color plus shape for meaning.
  - Reduce Motion removes decorative motion only, never the gameplay.
  - Text is always visible when sound is off.
- **Content.**
  - Original vector art and original names.
  - CHamoru words only from the existing source-backed list in `src/learn/content/chamoru.ts`, with exact spelling and no new terms. English names otherwise.
  - Latte stones are not used as game pieces.
- **Speech.** New spoken lines are English and are registered with the existing narration generator source (`scripts/generate-neural-audio.py`). Workers do not run Kokoro; the lead generates both voice banks once at integration. Until then, games must work with the clip missing: text stays visible and the tone falls back.

## 4.0 Arcade changes (slice A1, November 2026)

- **Open worlds (AR-13, D1).** Every world, level and Endless opens with zero stars. Stars, stickers and outfits are unchanged; outfits stay earned showpieces at 12/30/60 stars. The grown-up unlock-all is retired: an old `unlockAll` value is kept byte for byte and ignored. `tests/fixtures/arcade/arcade-d1-shipped.json`, produced with the shipped 3.0.0 source, proves an old save keeps everything through envelope 3.
- **Boundary table (AR-00).** `docs/ARCADE_BOUNDARIES.md` is generated by `npm run arcade:boundaries` from the real descriptors and, for reaction and spawn metrics, from the engines' runtime curve functions at the start of each level and at its hardest point in play. Each easing between adjacent levels is a named rest beat or carries a reason and the ledger row that owns it, in `src/arcade/restBeats.ts`, and each note states the largest easing that was reviewed (`upTo`, a percentage). An unexplained easing, an easing larger than its review, a stale note or a Helper value harder than Helper off fails `npm test`. `tests/arcade-boundaries-runtime.test.ts` mutates engine functions to prove an engine-only easing is caught.
- **Dares (AR-10).** Two optional dares per game, listed in `src/arcade/dares.ts`. A child picks one on the level card before Start, or none. The engine publishes a few counts with its terminal result (`facts`), and a cleared finish that meets the dare writes one permanent mark in the learner's Challenge marks, in the same save as the stars. Missing a dare costs nothing. No dare needs three stars, a hit-free level, Helper off or a chosen Beach Ball rival. Two-player matches and young-child mode show no dares. Real-time rounds still never resume; a paused reef keeps its chosen dare and whether Helper was used, so a resumed helped round still records as helped. Crab Crossing's clean count is stretches of 10 new rows in a row without a bump; any bump starts the next stretch over. Beach Ball's rally fact is one ball's own rally, so two balls never add up to one rally. The catalog lives in inline banks 500–508 and dare slots 4000–4071 of `src/state/save-catalog.json`; `npm run arcade:dares` re-appends them after a merge.

## 4.0 Arcade curves, part 1 (slice A3a, November 2026)

Shell Song, Rail Parade, Crab Crossing and Palm Patrol now climb from W1-1 to W6-8 without unexplained easing in `docs/ARCADE_BOUNDARIES.md`. Each changed descriptor carries `rulesVersion: 2` (Crab Crossing and Rail Parade have since moved to `rulesVersion: 3`, proved by their planning bots in `crossing/proved.ts` and `parade/proved.ts`, and Palm Patrol's 3D levels are proved by its planning bots in `patrol/proved.ts`; see below). Real-time rounds never resume, so no saved round holds an old descriptor; earned stars and bests are kept exactly as they were won and are never rescored. `npm run arcade:certify` (`scripts/arcade/certify-curves.ts`) writes the certified pools below (Palm Patrol has no pars any more; the script only checks that its proved pools cover every level and Endless). `tests/arcade-curves-a3a.test.ts` replays the certified pools, and `tests/patrol-proofs.test.ts` and `tests/patrol-number-grove-proofs.test.ts` replay Palm Patrol's proved seeds.

- **Shell Song (AR-02).** Each level stores the independent motif units of every phrase beside the taps the child presses: a paired echo is one unit shown as two taps. The longest phrase in units is the memory measure. Phrase count never falls back (three phrases in W1-1 to W1-5, four from W1-6, five in the last three finale levels). Playback has one tempo curve that never slows at a world entry and quickens by the same 10 ms a phrase in every world, separate from recall load. World entries rest only on units, each a named rest beat: a fourth shell, a fifth shell, new phrases, paired echoes. W6 enters at World 5's exit units (10). Worlds 4–6 are named New phrases, Paired echoes and Long finale, and their goals say what they ask. Recall stays untimed and Replay is always there.
- **Rail Parade (AR-03).** Superseded by the 3D parade (`rulesVersion: 3`): each level's step is steady, and step time and chicks climb world by world on the boundary table. Every served seed, Endless included, is proved by the planning bot with Helper off and on (`npm run prove:parade`). See the Rail Parade section of `docs/ARCADE_GAMES.md`.
- **Crab Crossing (AR-04).** Superseded by the 3D crossing (`rulesVersion: 3`): distance, rest share, lane speed and longest hazard run now climb on the boundary table, and every served seed is proved by the planning bot with Helper off and on. See the Crab Crossing section of `docs/ARCADE_GAMES.md`.
- **Palm Patrol (AR-05).** Superseded by the 3D grove: every served seed, Endless included, is proved by the planning bots with Helper off and on (`scripts/arcade/prove-patrol.ts`, `scripts/arcade/prove-number-grove.ts`). World 1 nets 5, 5, 5, 8, 10, 12 and 14 beetles in one wave, and W1-8 adds a Crown wave. World 2 is two waves of 10, where warned dives and power-ups arrive. Worlds 3–5 are three waves of 9 and World 6 is four; armor adds nets rather than beetles. Waves swoop in along curves, and the breathing formation steps down only to a capped floor: no settled beetle's centre goes below y 208. The engine enforces the 15 s burst limit itself, counted from the start of a wave's entry: in scored levels and Endless, once 15 s of play have run without a break, a 2 s breather starts even with beetles on the board. Divers fly back to their own slots, the formation returns to its start height, husks already thrown still land, tosses and Twin Toss wait, and nothing can reach the Islander's palms. A beetle can dive again only once it has settled in its slot, so a dive from the floor takes at least 2.10 s to reach the palms, its 0.6 s warning included. Then play goes on with every beetle and its progress kept, and the view says "The beetles rest a moment". Learn stays untimed. The workload counts crowns too (beetles to net, extra nets for armor, and every net needed), and the two world entries where it drops after a crown, W4-1 and W5-1, are the named rest beats; sway, dive speed and dive interval climb steadily, so the old march-speed rest beats are retired. At the steady pace (1.11 tosses a second) every served level clears with no heart lost, three stars and no breather, Helper off and on. The time par is retired: three stars need no hearts lost and the aim target, which keeps the 55–67.5% ladder and counts volleys. Endless is rebuilt as one wave per beat, 10 rising to 15 beetles and a 15-beetle Crown wave every 6 waves, and its breaks between waves last 2 s like every other break.

## Arcade games (new Arcade island on Home)

| Game | Inspired by | Island version | Learning world |
|---|---|---|---|
| Reef Builder | Block placement puzzles | Drag coral pieces onto an 8×8 reef; full rows and columns release fish. Level goals: clear lines, free trapped fish, reach a score. No timer | Number pieces where a line clears when it makes 10 (or a goal sum) |
| Shell Song | Simon | Shells glow and sing a growing pattern to repeat | Shells say letter sounds that build a short word, then she picks its picture. Untimed |
| Rail Parade | Snake | The child's Islander leads Rilla the Guam rail and a growing line of chicks through a 3D garden, and avoids the brown tree snake | Clever Chicks, step mode (moves only when she swipes): collect numbers in counting or skip-counting order, or letters to spell the pictured word |
| Crab Crossing | Forward hoppers | The child's Islander hops forward across roads, tram crossings and the lagoon in 3D, with Kiko the land crab behind | Number Lagoon: hop onto the stone with the next number in the pattern |
| Palm Patrol | Space Invaders | Launch coconut husks to stop rhinoceros beetles before they reach the palms | Slow beetles carry answers; stop the one that matches the math fact |
| Beach Ball | Pong / air hockey | On a 3D beach, the child's Islander holds their chosen paddle design against Bibi's driftwood paddle, or against Player 2's Islander at the other end of one device. Still blocks return softly and flicks add speed and angle. From World 2 a float ring guards the napping sea turtle in the tide pool; later worlds add a second ball, spin, reversing gusts and a moving tide. Free Play climbs six tiers | Counting Coast: the score counts by twos or fives, untimed, with no practice credit; chests between matches |
| Fruit Bat Flight | Flappy Bird | In a 3D forest, the child's Islander rides Tavi the fruit bat: tap to lift through the openings between the trees and gather golden fruit. Three hearts (five with Helper) | Number Canopy: Tavi waits before three rings; pick the one with the answer. Untimed |
| Lagoon Run | Lane runners | Three lanes on the beach and lagoon: swipe to switch, jump coconuts, duck palm fronds | Lanes marked with answers in a slow math world |
| Canoe Cargo | Falling-block puzzles | In 3D, the child's Islander and Poko load six Guam cargo bundles into a 9×14 canoe hold at the dock; a warm lantern light shows where each lands, and full rows sail as canoes. Three hearts (five with Helper); a Big Wave Rescue clears the top of a full hold, and stars count rescues | Number Voyage: untimed, numbered cargo; a row that makes the level's sum sails two canoes |

## Board classics (Classic games island)

| Game | Inspired by | Notes |
|---|---|---|
| Coconut Drop | Four in a row | Computer opponent (3 strengths), two players on one device with family match |
| Fishing Nets | Dots and boxes | Small to large boards; computer opponent |
| Hidden Canoes | Battleship | Find canoes hidden in the lagoon grid; letter-number coordinates; no war theme |
| Shell Pits | Mancala | Counting and planning; shows how many shells will land before the move |
| Reef Sweep | Minesweeper | Find pearls while avoiding sea urchins; gentle sizes and a safe first tap |

## Learning levels (existing learning games)

The shipped build already has five difficulty steps per learning game: three foundation paces (Gentle, Growing, Challenge) and two concept stages (Stretch, Deep). They're hidden in the setup sheet. The change:

- Show each learning game as **Level 1–5**: foundation easy/medium/hard → Levels 1–3, `stretch` → Level 4, `deep` → Level 5. Each level has a short plain name, e.g. "Level 2 · Sounds like sh and ch".
- Show the level prominently in the game header and as a five-stone path in setup and at the end of a round. Island shelf cards show "Level N of 5".
- Start at Level 1 the first time, and after that continue at the learner's last level.
- At the end of a round, suggest "Try Level N+1?" only when that learner has independent success at the current level across at least two rounds on different days. Speed never counts. Never advance automatically, never lock a level, and keep every level choosable.
- Where content has a difficulty signal, order a round's items from easier to harder, without breaking the validation of existing saved rounds.
- Old saves and options keep loading; the level is derived from the existing `pace` and `stage`.

## Acceptance ledger

| ID | Scenario | Status |
|---|---|---|
| A01 | Arcade island: Home → Arcade → game → level map → play → stars → chest → sticker → back, phone and iPad, native and web | Pass (web, all nine games, 390×844 and 1024×768; unify QA 72/72). Native Release: Home → Arcade → each of the nine games → map → start → play on iPad mini (5th gen) iOS 18.5 simulator; iPhone 16 Pro run recorded below |
| A02 | Every arcade game: every world reachable (grown-up unlock), first level of each world played to a result, learning world played, Helper on/off | Pass (web): first level of every world, each learning world and Helper on/off for all nine games across the worker QA ledgers in ARCADE_GAMES.md and the unify report |
| A03 | Chest: skip, wrong then help, correct; sticker saved per learner; practice notes record helped/independent | Pass (web): skip, wrong then help, correct; sticker saved per learner. Learning-world credit: wrong answers now mark the round helped in all nine games (review rounds 1–2 fixes 9b025f8, 5de5861) |
| A04 | Pause/resume on background, sheet and navigation; restart after kill; Reduce Motion; sound off shows text | Pass (web): pause on background/sheet/navigation, restart at map after reload, Reduce Motion, sound off. Native background pause covered by the kit run; physical device not run |
| A05 | Real-time frame budget on owned iPad mini Release simulator and web export; no dropped-input regressions | Partial: web export p95 ≈ 9 ms (120 Hz host) for every real-time game; iPad mini 5 Release simulator plays all nine smoothly by observation. Physical A12 hardware not measured |
| A06 | Board classics: every game vs. computer at 3 strengths and two-player to a finished game with family match, save/reload mid-game | Pass (web): every board classic vs. computer at three strengths and two-player with family match, mid-game reload exact (BOARD_CLASSICS.md). Native: Coconut Drop opens on iPad simulator |
| A07 | Learning levels: Level path visible for all twelve games; level mapping round-trips; suggestion only after independent multi-day success; legacy saves load | Pass (web): Level 1–5 path for all twelve games, readiness rule, legacy saves (LEARNING_LEVELS.md). Native: "Level 1 of 5 · Cat, hen and sun" on iPad simulator |
| A08 | Saves: new fields validated; malformed data preserved via recovery; backup/restore round-trip includes arcade progress | Pass: strict validation, malformed-save preservation, backup round-trip incl. arcade progress (kit/unify QA); 324 legacy rounds load (review round 1) |
| A09 | Full gate (`npm run check`, `npm run doctor`), advisory design scan, independent final-code review | Pass: npm run check (826 tests), Doctor 21/21, advisory design scan clean; independent reviews: round 1 (one material, fixed), round 2 (two material, fixed), round 3 on the fixes |
| A10 | Both voice banks regenerated and decoded; offline web reload with server stopped | Pass: 280 new clips (140 lines × warm/calm) generated with the pinned Kokoro banks, all decode; offline reload with server stopped passed in worker QA |
| A11 | 1.8.0 (14) signed, uploaded, VALID and available to the existing Leon internal group | Pass: 1.8.0 (14) from 91685c1, Apple build 165fbf73-3a09-48ea-ae4b-a29c88ab0238 VALID / IN_BETA_TESTING in the Leon internal group (TESTFLIGHT.md) |

Physical iPad play, audio comfort, VoiceOver and whether the child chooses these games remain family acceptance on real hardware.
