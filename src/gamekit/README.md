# Game canvas foundation

Import `GameCanvas` from `./GameCanvas`; Metro selects Metal/Skia on native and HTML canvas on web. Node tests receive a View stub. Skia is never imported by the web implementation.

```tsx
const state = useSharedValue({ x: 40, y: 80 });
const draw = useCallback((ctx: Draw2D, w: number, h: number) => {
  'worklet';
  ctx.fillRect(0, 0, w, h, '#d8f2ef');
  ctx.drawImage('fish', state.value.x, state.value.y, 48, 32);
}, [state]);
return <GameCanvas width={390} height={600} draw={draw}
  sprites={{ fish: require('../../assets/arcade/reef-builder/fish.webp') }} />;
```

Keep sprite maps and draw callbacks stable. Capture only shared values, plain data and worklet functions. Use an external `frameTick` when your game already owns a Reanimated frame loop; otherwise the canvas owns its clock. Set `active={false}` when paused. Web reads shared state each animation frame without loading CanvasKit.

Coordinates use logical pixels; rotations use radians; colors use CSS strings. `alpha()` multiplies opacity, and `save/restore` preserve it. Text uses the platform sans-serif font and an alphabetic baseline; use it for small score popups, with accessible labels in the surrounding UI. Missing/unloaded sprites draw nothing. Balance every `save` with `restore`.

Create particle pools and spring/jump/shake state once. Update them in the game's simulation worklet; native shared-value mutations must use `.modify()` or assign the new value to notify observers. All helper time inputs use seconds. `stepHitstop` returns the time available to simulation; draw particles and essential feedback even while simulation is frozen. Pass reduced-motion preferences to `stepShake`.

Audio keeps `tone(key, haptic?)` compatible and adds `tone(key, { combo: 0 })`, `play(key, options)` and `playCombo(step)`. Combo steps clamp to 0–7. Detailed Lagoon feedback uses `tone.play`; plain legacy callbacks retain their original events. Four fast voices overlap; overflow queues up to 16 attacks per cue and never steals an active tail. Mute, pause and open sheets discard that queue. Hardware frame rate, audible quality and Taptic comfort still require device acceptance.
