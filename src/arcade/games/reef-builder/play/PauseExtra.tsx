/**
 * Reef Builder 3D's part of the Pause sheet (RB1.13, issue #587; spec *Pausing, leaving and turning* and *Everything
 * around the game*, "Performance"). The 3D round plays under the shared "controls" bar, which has no title, so the
 * sheet names where the child is: the world and the level, or Free Play. Under that, Little Island Dev alone shows the
 * frame meter (time measured and the share of frames slower than 33 ms, since the level map last opened).
 *
 * The entry wrapper shows this only for a level that plays 3D; a 2D level's sheet stays as it is.
 */
import React from "react";
import { View } from "react-native";
import Constants from "expo-constants";
import { Copy } from "../../../../components/ui";
import { reefWorlds } from "../../../registry";
import type { ArcadeLevel } from "../../../types";
import { describeReef3DTally, reef3DTally, showReef3DFrameMeter } from "./meter";
import { REEF3D_FREE_PLAY } from "./words";

const INK = "#24414A";

/** The place line: the world's name over the level's, or Free Play. */
export function reef3DPlace(level: ArcadeLevel | "endless"): { world: string; level: string | null } {
  if (level === "endless") return { world: REEF3D_FREE_PLAY, level: null };
  return { world: reefWorlds.find((w) => w.id === level.world)?.name ?? level.world, level: level.name };
}

export function ReefPauseExtra({ level }: { level: ArcadeLevel | "endless" }) {
  const place = reef3DPlace(level);
  const meter = showReef3DFrameMeter(Constants.expoConfig) ? describeReef3DTally(reef3DTally()) : null;
  return <>
    <View testID="reef3d-pause-place" accessible accessibilityLabel={place.level ? `${place.world}, ${place.level}` : place.world} style={{ alignItems: "center", gap: 2 }}>
      <Copy style={{ fontWeight: "800", fontSize: 17, color: INK, textAlign: "center" }}>{place.world}</Copy>
      {place.level ? <Copy style={{ fontSize: 15, color: INK, textAlign: "center" }}>{place.level}</Copy> : null}
    </View>
    {meter ? <View testID="reef3d-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: "#F4EBDC", gap: 2 }}>
      <Copy style={{ fontWeight: "800", fontSize: 14, color: INK }}>Frame meter (test build)</Copy>
      <Copy style={{ fontSize: 14, color: INK }}>{meter.text}</Copy>
    </View> : null}
  </>;
}
