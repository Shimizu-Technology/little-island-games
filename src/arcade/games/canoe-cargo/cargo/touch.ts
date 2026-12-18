/**
 * Touch bound to one bundle (spec: "Same-frame input & Hold-swap gesture rule").
 *
 * A touch keeps the piece-identity token from the moment the finger went down. Once the engine's
 * token moves on (the bundle locked and the next one spawned, or a Deck swap succeeded) the touch
 * has expired: it sends nothing more until the finger lifts, so a drag, a held pull or a flick never
 * slides, turns or drops the bundle that replaced it. The engine already turned soft drop off, and
 * an expired pull cannot turn it back on. A refused Deck swap leaves the token alone, so the touch
 * carries on.
 */
import { cargoInputs, type CargoInput, type CargoState } from "./engine";

export type CargoTouch = {
  readonly token: number;
  /** Columns of slide already sent. */
  readonly columns: number;
  /** This touch turned soft drop on. */
  readonly soft: boolean;
  /** Lifted, flicked, tapped or expired: sends nothing more. */
  readonly done: boolean;
};
export type CargoGesture =
  | { type: "slide"; columns: number }
  | { type: "pull"; on: boolean }
  | { type: "flick" }
  | { type: "tap" }
  | { type: "lift" };

export const touchDown = (s: Pick<CargoState, "token">): CargoTouch => ({ token: s.token, columns: 0, soft: false, done: false });
/** The touch may still steer: it is unfinished, the round is on, and its bundle is still the active one. */
export const touchLive = (s: Pick<CargoState, "token" | "phase">, t: CargoTouch) => !t.done && s.phase === "play" && t.token === s.token;

/** What one gesture event sends to the engine, and the touch afterwards. */
export function touchInputs(s: Pick<CargoState, "token" | "phase">, t: CargoTouch, g: CargoGesture): { touch: CargoTouch; inputs: CargoInput[] } {
  if (!touchLive(s, t)) return { touch: { ...t, done: true, soft: false }, inputs: [] };
  switch (g.type) {
    case "slide": {
      if (!Number.isFinite(g.columns)) return { touch: t, inputs: [] };
      const columns = Math.trunc(g.columns),
        delta = columns - t.columns,
        type = delta < 0 ? "left" : "right";
      return { touch: { ...t, columns }, inputs: Array.from({ length: Math.abs(delta) }, () => ({ type }) as CargoInput) };
    }
    case "pull":
      return g.on === t.soft ? { touch: t, inputs: [] } : { touch: { ...t, soft: g.on }, inputs: [{ type: "soft", value: g.on }] };
    case "flick":
      return { touch: { ...t, done: true, soft: false }, inputs: [{ type: "drop" }] };
    case "tap":
      return { touch: { ...t, done: true }, inputs: [{ type: "rotate" }] };
    case "lift":
      return { touch: { ...t, done: true, soft: false }, inputs: t.soft ? [{ type: "soft", value: false }] : [] };
  }
}

/** Apply one gesture event to the round. */
export function cargoTouch(s: CargoState, t: CargoTouch, g: CargoGesture): { state: CargoState; touch: CargoTouch } {
  const { touch, inputs } = touchInputs(s, t, g);
  return { state: cargoInputs(s, inputs), touch };
}
