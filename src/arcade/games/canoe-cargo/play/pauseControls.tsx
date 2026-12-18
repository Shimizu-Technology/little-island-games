import React from 'react';
import { View } from 'react-native';
import { C, Chip, Copy, ToggleRow } from '../../../../components/ui';
import { useStore } from '../../../../state/Store';
import { cargoDragFeels, cargoSettings, type CargoDragFeel } from '../../../../state/validation';
import type { ArcadeLevel } from '../../../types';
import { CARGO_3D, playsCargo3D, type Cargo3DSwitch } from './choose';
import { dragFeelLabel } from './feel';
import { CargoPauseMeter } from './PauseMeter';

/** What the "Show buttons" row says under its name. */
export const SHOW_BUTTONS_DETAIL = 'Add five buttons to slide, turn, lower and land the bundle. Tapping, dragging and flicking always work.';
/** What the "Drag feel" choice says under its name. */
export const DRAG_FEEL_DETAIL = 'How far one drag slides the bundle.';

/**
 * Canoe Cargo's part of the Pause sheet in a 3D round (spec: "Controls, accessibility and sound"): the
 * "Show buttons" switch (`showCargoButtons`, off by default), the three-stop "Drag feel" choice
 * (`cargoDragFeel`, Standard by default), then the test build's frame meter. Both settings are saved
 * through the store's existing settings path, so they stay chosen for the next round and the next visit.
 */
export function CargoPauseControls({ level, on = CARGO_3D }: { level: ArcadeLevel | 'endless'; on?: Cargo3DSwitch }) {
  const store = useStore();
  if (!playsCargo3D(level, on)) return null;
  const saved = cargoSettings(store.save.settings);
  const choose = (cargoDragFeel: CargoDragFeel) => {
    if (cargoDragFeel !== saved.cargoDragFeel) store.settings({ cargoDragFeel });
  };
  return <>
    <ToggleRow label="Show buttons" detail={SHOW_BUTTONS_DETAIL}
      value={saved.showCargoButtons} onChange={showCargoButtons => store.settings({ showCargoButtons })}/>
    <View testID="cargo-drag-feel" style={{ gap: 8, padding: 14, borderRadius: 16, backgroundColor: C.paper, borderWidth: 1, borderColor: C.line }}>
      <Copy style={{ fontSize: 17, fontWeight: '700', color: C.ink }}>Drag feel</Copy>
      <Copy style={{ fontSize: 13, lineHeight: 18 }}>{DRAG_FEEL_DETAIL}</Copy>
      <View accessibilityRole="radiogroup" accessibilityLabel="Drag feel" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {cargoDragFeels.map((feel) => <Chip key={feel} label={dragFeelLabel(feel)} selected={feel === saved.cargoDragFeel}
          onPress={() => choose(feel)}>{dragFeelLabel(feel)}</Chip>)}
      </View>
    </View>
    <CargoPauseMeter level={level} on={on}/>
  </>;
}
