import React from "react";
import type { ArcadeId } from "./types";
import { PalmShelfArt } from "./games/palm-patrol/play/pictures";
import { FlightShelfArt } from "./games/fruit-bat-flight/play/pictures";
import { RailShelfArt } from "./games/rail-parade/play/pictures";
import { OrderShelfArt } from "./games/tall-order/play/pictures";
import { SplashShelfArt } from "./games/fruit-splash/play/pictures";

/**
 * A game's own still picture for the shelf and Home icon (src/components/GameIcon.tsx), in place of its
 * illustrated one, one row a game. It sits beside Art.tsx rather than in it, so the icons load only these
 * rows and no test that stands in for Art.tsx loses them. A row gives nothing until its game wants the new
 * picture. Palm Patrol's shows the child's Islander with Coco's launcher under a palm frond. Fruit Bat Flight's shows the child's Islander
 * riding Tavi (#466): the shelf is the whole game's, not one world's.
 * Rail Parade's shows the child's
 * Islander leading Rilla and her chicks. Tall Order's shows the child's Islander holding the tray with a short tower, and
 * Rio on the rock; like every row, it draws only once its game is switched on (GameIcon asks `hasArcadeArt` first). Fruit Splash's shows the child's Islander with the basket every child starts with, and Flip tossing a fruit from the waves; it too draws only once its game is switched on. The stickers never read this table: they keep drawing the illustrated picture.
 * A listed picture is drawing code only (the module is checked by tests/arcade-art-imports.test.ts).
 */
const shelfArt: Partial<Record<ArcadeId, (size: number) => React.ReactElement | undefined>> = {
  "palm-patrol": size => <PalmShelfArt size={size} />,
  "fruit-bat-flight": size => <FlightShelfArt size={size} />,
  "rail-parade": size => <RailShelfArt size={size} />,
  "tall-order": size => <OrderShelfArt size={size} />,
  "fruit-splash": size => <SplashShelfArt size={size} />,
};

/** The shelf and Home icon's own picture for a game at `size`, or undefined to keep the illustrated one. */
export const arcadeShelfArt = (id: ArcadeId, size: number) => shelfArt[id]?.(size);
