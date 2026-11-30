# Crab Crossing canvas

Build 14 Wave 4 starts at `e5f8c6cca08f887f3f03e7ae7692ab183f5d0b52` on `program/4.0`.
The product contract remains the family-first, offline collection in `docs/PRD.md` and
`docs/QA.md`. The requested feel changes follow the Crab tear-down in the external
`little-island-games-artifacts/v4/feel-audit/ARCADE-FEEL-AUDIT.md`.

## Runtime and rules

`View.tsx` keeps the accessible HUD, result timing and controls around one `GameCanvas`.
Native uses Skia; web uses the foundation's HTML canvas without CanvasKit. The canvas
projects ground anchors and extruded slabs, then sorts upright actors by world row Y.
Scenery stays outside playable cells: this presentation rebuild does not add blockers
or change certified routes.

`useCanvasLoop.ts` owns shared values and a bounded 120 Hz fixed-step UI simulation.
It calls the same pure engine as tests and rules. Only cues and changed HUD fields go
back to JS. Native input uses `Gesture.Manual`; web uses pointer capture. Touch-down
crouches immediately, release hops forward, and displacement/velocity swipes launch
before release. Cancellation, a second finger and pausing cannot leave a held crouch.
Arrow controls act on press-in; keyboard arrows, WASD and Space remain available.

`crabHopHeight` is the visual 0.6-unit parabola. The older `crabPosition.arc` remains
part of the certified collision envelope and is deliberately unchanged. Drawing
subtracts visual height from screen Y only, with the shadow on the ground or log.
Neither anticipation nor hitstop adds fields to persisted engine state.

`presentation.ts` owns bounded particles/ripples, landing recoil, log dip, impact
poses, hitstop, damped shake and the ground-follow camera spring. Reduce Motion
removes decorative water motion, dip, particles, shake and hop stretch/lift; the
static collision pose remains readable. Goal results wait for finger-up. A final
hit retains its impact pose before the surrounding result screen.

The shared audio callback supplies polyphonic hops, splash, goal and optional
pentatonic progress chimes. Legacy string/boolean callbacks keep their original
hop/goal events. `audioRuntime.ts` supplies a local two-voice bonk pool because the
shared Crab bank does not register that cue. It follows sound/effects, active state
and Reduce Motion. Disabled play (pause, sound off or effects off) stops queued attacks
and disposes both voices/listeners; resuming creates a fresh pool. Unmount does the
same cleanup. Late cue/rewind callbacks cannot revive a disposed pool.

## Native performance and lifecycle follow-up (R3)

`canvasScene.ts` allocates the round's lanes, actor slots, four polygon points,
projected-anchor buffers and gradient colors once. Drawing inverse-projects the
viewport corners to a padded row band, intersects each row with the horizontal
and vertical viewport bounds, and reuses those buffers. Flat road paint emits only
a top quad. Actor ordering uses an in-place insertion sort; no lane generation,
object-list construction or polygon/coordinate array literals run in the draw pass.
The high-rank phone probe drops from 2,828 calls / 631 polygons to 881 / 259, with
zero degenerate quads. These are operation budgets, not physical-device FPS claims.

Text temporarily cancels world scale and uses logical-pixel font sizes of at least
8 px. The jeepney cabin/windows leave a clear body panel for the sign below them.
The same crash-visibility predicate controls camera hold, actor location and pancake:
nonfatal hits hold until the engine actually respawns; fatal hits hold through the
result handoff. Camera return uses the spring after respawn, respecting Reduce Motion.

The input hook owns the held-pointer gate independently of parent React touch
cancellation. Native move/up/cancel events process every changed touch ID. Arrows
own their separate press-in/press-out gate and reset at the pause boundary. Runtime
initialization is lazy, frame ticks only increment, resume drops its stale first
frame delta, and terminal feedback settles before both simulation and canvas clocks
stop. A held winning pointer can still release/cancel after those clocks stop.

## Acceptance and limits

Required automated coverage is in `tests/crab-skia-feel.test.tsx` and
`tests/crab-camera.test.ts`, alongside the existing arcade rule/seed fixtures. The
new suite executes production Babel output and recursively audits engine, drawing,
frame, input, native gesture and nested `modify` callable captures. Frame cadence
and native gesture support are architectural targets, not measured hardware claims.

Agent browser acceptance uses the production export at 390×844 and 1024×768:
start, crouch/release, swipes/arrows/keyboard, pause/resume, learning numbers, clear
and saved stars. External screenshots, logs and the case ledger live under
`little-island-games-artifacts/v4/b14-w4-crab-crossing/`.

The legacy premium suite now checks the canvas commands and UI-loop state for
buffered hops, shadow fade/lift, landing recoil, full hero/outfit bounds, water
feedback and the finger-up goal gate, with Reduce Motion coverage. Its illustration
asset/ink and PCM contracts remain unchanged. The feel suite also exercises the
actual platform audio hook with instrumented players, including pause/mute/unmount,
queued async rewinds, fresh resume voices and reduced-motion haptics.

Native device gestures, physical 120 Hz performance, audible polyphony, Taptic
comfort, VoiceOver and family acceptance remain unrun. Public distribution remains
a separate gate; this change does not authorize a store release.
