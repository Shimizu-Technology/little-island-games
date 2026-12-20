import React from "react";
import type { EdgeInsets } from "react-native-safe-area-context";
import type { Atmosphere } from "../../../atmosphere/palette";
import type { ArcadeTone } from "../../audio";
import type { OutfitId } from "../../progress";
import type { ArcadeResult } from "../../types";
import { FlightCanvasBoard } from "../fruit-bat-flight/FlightCanvasBoard";
import { Board3D } from "../lagoon-run/three/Board3D";
import type { ScrollGame, ScrollLevel } from "./content";

export type LagoonInsets = Pick<EdgeInsets, "left" | "right" | "bottom">;

export type BoardProps = {
  atmosphere?: Atmosphere;
  level: ScrollLevel | "endless";
  seed: number;
  active: boolean;
  helper: boolean;
  outfit: OutfitId;
  onResult: (result: ArcadeResult, helped: boolean) => void;
  onEnd?: (fixed: { result: ArcadeResult; helped: boolean }) => void;
  onTone: ArcadeTone;
  onPause?: () => void;
  debug: boolean;
  overlayTop?: number;
  overlayInsets?: LagoonInsets;
};

export function FlightBoard(props: BoardProps) {
  return <FlightCanvasBoard {...props} />;
}

export function RunBoard(props: BoardProps) {
  return (
    <Board3D
      level={props.level}
      seed={props.seed}
      active={props.active}
      helper={props.helper}
      outfit={props.outfit}
      onResult={props.onResult}
      onEnd={props.onEnd}
      onTone={props.onTone}
      atmosphere={props.atmosphere}
      overlayTop={props.overlayTop}
      overlayInsets={props.overlayInsets}
    />
  );
}

export function ScrollBoard({ game, ...props }: BoardProps & { game: ScrollGame }) {
  return game === "fruit-bat-flight" ? <FlightBoard {...props} /> : <RunBoard {...props} />;
}
