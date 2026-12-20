---
name: verify-little-island
description: Check a Little Island game in the running app before a checkpoint, gate or TestFlight build. Use for on-screen checks, input response and journey evidence.
---

# Verify a Little Island game

Unit tests show the rules are right. This shows the game is right on screen. Run it on the exact commit you will ship, and write that commit in the report.

## 1. Build and open

```bash
npm ci
npm run export:web     # writes dist/
```

Open a game with `/arcade?game=<id>` (for example `rail-parade`). `scripts/verify-game/latency.mjs` shows how to play `dist/` in a browser without starting a server. If you do need one, `npm run preview` uses port 43821; stop only the one you started.

## 2. Input response (every 3D game, before a checkpoint or gate)

```bash
node scripts/verify-game/latency.mjs                     # every game
node scripts/verify-game/latency.mjs rail-parade:left    # one input
```

Playwright is not a dependency of the app: `npm i -g playwright`, or set `PLAYWRIGHT` to its folder. `CHROME` picks another browser, `DIST` another export, and `SHOTS=<folder>` saves pictures. Any failure, or nothing measured at all, exits with 1.

- **Pass:** the picture visibly changes on the first frame after the input.
- **`FAIL … frame 2` or later:** the game waits before it answers. Fix it before anyone plays it.
- **`couldn't line up the rounds`:** nothing was measured. Run it again; if it keeps failing, something in the round isn't seeded or uses the real clock.
- **`skip`:** a game marked `off` in the script, whose level 1 is still 2D. That is not a pass.
- **`no 3D picture came`:** the game should be 3D and isn't, or it didn't load in 90 seconds.

A new 3D game adds one line to `CHECKS` in that script, with the inputs its controls use. When a game's 3D switch goes on, take away its `off`.

The clock is frozen, so a busy computer can't change the result. It also means this says nothing about smoothness, and nothing about the delay of a phone's touch screen, native gesture handling or display.

## 3. Play the journeys

Play each journey in the game's spec at phone (390×844), landscape (844×390) and iPad (1133×744) sizes. Also check:

- Pause and Resume, and that leaving during the ending still saves the result. On the web, also any keys the game has for Pause (Canoe Cargo in 3D has Escape and P).
- Reduce Motion, Helper on and off, and each Home sky and weather that the game draws.
- The Show me sheet: the start button is on screen without scrolling.

Look at every picture you save. A saved file nobody opened is not evidence.

## 4. What only a device can show

A simulator draws 3D in software and can stall on a busy computer, so a stall there isn't a game fault, and a pass there isn't proof of speed. List these as **not checked** until a person has done them on a real iPhone or iPad:

- touch delay and smoothness (test builds have a frame meter in the Pause sheet of every 3D game except Lagoon Run)
- sound and haptics
- VoiceOver, spoken

## 5. Report

For each check: pass, fail or not checked; the commit; the screen size or device; and the file that shows it. Say what wasn't checked and why. Keep pictures and recordings outside the repo, which is public, and never put a child's or family member's name in a report.
