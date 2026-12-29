/**
 * Little Island Dev only: Reef Builder's frame meter on the Pause sheet of a 3D round, never during play (RB1.13,
 * issue #587). It loads the first time a 3D round's Pause sheet draws it, never with the arcade.
 */
import React from "react";
import { View } from "react-native";
import { Copy } from "../../../../components/ui";
import { describeReef3DTally, reef3DTally } from "./meter";

import { useReef3DFrameMeter } from "./useFrameMeter";

const INK = "#24414A";

export function ReefPauseMeter() {
  if (!useReef3DFrameMeter()) return null;
  const t = describeReef3DTally(reef3DTally());
  return <View testID="reef3d-frame-meter" style={{ padding: 10, borderRadius: 14, backgroundColor: "#F4EBDC", gap: 2 }}>
    <Copy style={{ fontWeight: "800", fontSize: 14, color: INK }}>Frame meter (test build)</Copy>
    <Copy style={{ fontSize: 14, color: INK }}>{t.text}</Copy>
  </View>;
}
