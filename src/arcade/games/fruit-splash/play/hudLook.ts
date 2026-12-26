/**
 * The score pill's and the board's own Pause button's look (splash p1.20), kept apart from the HUD (Hud.tsx) so the
 * contrast test reads it without React Native. A deep teal fill and a cream edge: the fill stands out on the light day
 * and sunset lagoon, the edge on the dark night one, so on every sky and weather a child can see what to tap.
 * tests/splash-trial-polish.test.ts measures both against every colour the lagoon can draw behind them.
 */

/** A deep teal fill at `fillOpacity`, a cream edge `edgeWidth` pt wide drawn inside the box (so no place moves), and cream text. */
export const HUD_LOOK = { fill: '#11323E', fillOpacity: 0.92, edge: '#FFF8E8', edgeWidth: 2.5, text: '#FFF8E8' } as const;

const channel = (at: number) => parseInt(HUD_LOOK.fill.slice(at, at + 2), 16);
/** The shape both controls share: their fill and edge as styles. */
export const HUD_SHAPE = {
  backgroundColor: `rgba(${channel(1)},${channel(3)},${channel(5)},${HUD_LOOK.fillOpacity})`,
  borderWidth: HUD_LOOK.edgeWidth,
  borderColor: HUD_LOOK.edge,
} as const;
