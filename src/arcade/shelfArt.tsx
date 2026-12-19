import React from "react";
import type { ArcadeId } from "./types";
import { PalmShelfArt } from "./games/palm-patrol/play/pictures";
import { PALM_3D } from "./games/palm-patrol/play/switch";
import { FlightShelfArt } from "./games/fruit-bat-flight/play/pictures";
import { flightWholeGame } from "./games/fruit-bat-flight/play/switch";
import { RailShelfArt } from "./games/rail-parade/play/pictures";
import { railWholeGame } from "./games/rail-parade/play/switch";

/**
 * A game's own still picture for the shelf and Home icon (src/components/GameIcon.tsx), in place of its
 * illustrated one, one row a game. It sits beside Art.tsx rather than in it, so the icons load only these
 * rows and no test that stands in for Art.tsx loses them. A row gives nothing until its game wants the new
 * picture. Palm Patrol's shows the child's Islander with Coco's launcher under a palm frond, wherever a
 * world plays the 3D grove. Fruit Bat Flight's shows the woven glider and Tavi, once every mode plays the
 * new flight (its step 2): the shelf is the whole game's, not one world's. Rail Parade's shows the child's
 * Islander leading Rilla and her chicks, once every mode plays the 3D parade. The stickers never read this table: they keep drawing the illustrated picture.
 * A listed picture is drawing code only (the module is checked by tests/arcade-art-imports.test.ts).
 */
const shelfArt: Partial<Record<ArcadeId, (size: number) => React.ReactElement | undefined>> = {
  "palm-patrol": size => (PALM_3D.size ? <PalmShelfArt size={size} /> : undefined),
  "fruit-bat-flight": size => (flightWholeGame() ? <FlightShelfArt size={size} /> : undefined),
  "rail-parade": size => (railWholeGame() ? <RailShelfArt size={size} /> : undefined),
};

/** The shelf and Home icon's own picture for a game at `size`, or undefined to keep the illustrated one. */
export const arcadeShelfArt = (id: ArcadeId, size: number) => shelfArt[id]?.(size);
