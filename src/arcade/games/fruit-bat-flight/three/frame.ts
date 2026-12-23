import type { Group } from 'three';
import type { Atmosphere } from '../../../../atmosphere/palette';
import type { FlightCompanionExtra } from './companion';
import type { FlightEffectsExtra } from './effects';
import type { FlightRingsExtra } from './rings';
import type { FlightView } from './view';

/**
 * What the rules hand the view each frame (shared contract between p2.01 and p2.03, joined by p2.04).
 * Distances in playfield heights (H): y = 0 leaf tops, y = 1 cloud layer, x grows forward.
 */
export type FlightTreeData = {
  /** Trunk centre along the flight (H). */
  readonly x: number;
  /** Trunk width (H), 0.06 to 0.09. */
  readonly width: number;
  /** Opening middle right now (H); drift and breathing already applied. */
  readonly openingY: number;
  /** Opening height right now (H); breathing already applied. */
  readonly openingHeight: number;
  readonly id?: number;
};

export type FlightFruitKind = 'golden' | 'trail';

export type FlightFruitData = {
  readonly x: number;
  readonly y: number;
  readonly kind: FlightFruitKind;
  readonly taken?: boolean;
  /** True while a broken trail fades; the view fades it out over about 0.4 s, then stops drawing it. */
  readonly fading?: boolean;
  readonly id?: number;
};

export type FlightWindData = {
  /** +1 pushes up, -1 pushes down. */
  readonly direction: 1 | -1;
  /** 'coming' during the warning before the gust starts; 'blowing' while it acts. */
  readonly state: 'coming' | 'blowing';
  /** Seconds until the gust starts (coming) or ends (blowing). */
  readonly secondsRemaining: number;
};

/**
 * Dawn Canopy's tailwind pulse right now (p2.07): `share` is how much faster (+) or slower (-) than its
 * plain speed the glider is flying, read from the rules' own speed, and `amp` the pulse's size.
 */
export type FlightTailwindData = {
  readonly share: number;
  readonly amp: number;
};
/** How strongly the tailwind pulse shows, 0 at its slowest to 1 at its fastest. */
export const tailwindStrength = (t: FlightTailwindData) => Math.max(0, Math.min(1, (t.share / t.amp + 1) / 2));
/** Under Reduce Motion the tailwind's still sign keeps one of three steps: slow, steady and fast. */
export const tailwindStep = (t: FlightTailwindData): 0 | 1 | 2 => {
  const u = tailwindStrength(t);
  return u < 1 / 3 ? 0 : u < 2 / 3 ? 1 : 2;
};

export type FlightIslanderFrame = {
  /** Centre of the 0.06 H x 0.06 H touch oval along the flight (H). */
  readonly x: number;
  /** Centre of the touch oval, height (H). */
  readonly y: number;
  /** Seconds since the last lift (the view derives the nose angle from this and `hovering`). */
  readonly secondsSinceLift: number;
  /** True while hovering (before the first tap, after a hit). */
  readonly hovering: boolean;
  readonly visible?: boolean;
  readonly protected?: boolean;
  /** Out of hearts: fluttering down to the leaves, then down (the ride drifts clear of the trunks to land). */
  readonly landing?: boolean;
};

export type FlightSceneFrame = {
  readonly islander: FlightIslanderFrame;
  readonly trees: readonly FlightTreeData[];
  readonly fruit: readonly FlightFruitData[];
  readonly wind?: FlightWindData | null;
  /** The tailwind pulse while flying in a world that has one; null or absent for none. */
  readonly tailwind?: FlightTailwindData | null;
  /** Viewport size in pixels (> 0). */
  readonly width: number;
  readonly height: number;
  /** Share of the height, from the top, that the header and HUD cover; the playfield starts below it (flightView). */
  readonly clearTop?: number;
  /** Scene clock in seconds. */
  readonly clock: number;
  readonly reducedMotion: boolean;
  /** Home sky and weather (defaults to the world's own). */
  readonly atmosphere?: Atmosphere;
  /** One typed field per slot, carried through to that slot untouched. */
  readonly companion?: FlightCompanionExtra;
  readonly effects?: FlightEffectsExtra;
  readonly rings?: FlightRingsExtra;
};

/** Where the rider is drawn this frame. */
export type FlightRiderPlacement = {
  /** Rules position of the oval centre (H). */
  readonly x: number;
  readonly y: number;
  /** Drawn oval centre in world units, including the hover bob. */
  readonly worldX: number;
  readonly worldY: number;
  /** Eased nose angle the glider is drawn at (degrees, + is nose up). */
  readonly noseDeg: number;
  /** 0 flying .. 1 hovering, eased over a few frames. */
  readonly hoverBlend: number;
  readonly hovering: boolean;
  readonly visible: boolean;
  readonly protected: boolean;
  /**
   * Where the ride draws its landing, x in world units, when it draws it somewhere other than the rules' x
   * (Amendment 2: the ride settles up to about 1.5 units back, clear of the trunk). Landing bursts start here
   * when it is given, and at the rules' landing x otherwise, so the look with the switch off is today's.
   */
  readonly landingWorldX?: number | null;
};

/** Everything a slot sees each frame: the whole scene frame, the view, the rider and the step. */
export type FlightSlotContext<Extra> = {
  readonly frame: FlightSceneFrame;
  readonly view: FlightView;
  readonly rider: FlightRiderPlacement;
  /** Seconds since the previous frame. */
  readonly step: number;
  /** This slot's own field from the frame, if the frame carried one. */
  readonly extra: Extra | undefined;
};

/** A module mounted into the flight scene that draws from the frame it is given. */
export type FlightSlot<Extra> = {
  readonly root: Group;
  update(context: FlightSlotContext<Extra>): void;
  dispose(): void;
};
