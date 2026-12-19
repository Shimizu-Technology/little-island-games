import React from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import { C, Copy, PressableScale, ToggleRow } from '../../../../components/ui';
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
        {cargoDragFeels.map((feel) => <DragFeelChoice key={feel} label={dragFeelLabel(feel)} selected={feel === saved.cargoDragFeel} onChoose={() => choose(feel)}/>)}
      </View>
    </View>
    <CargoPauseMeter level={level} on={on}/>
  </>;
}

/**
 * One stop of the Drag feel choice, drawn as the app's chips are. It is a radio, so a screen reader hears which
 * stop is chosen on a phone and in a browser, where the shared chip says only that it is a button. A browser
 * presses a radio with Enter alone, so Space is added here.
 */
function DragFeelChoice({ label, selected, onChoose }: { label: string; selected: boolean; onChoose: () => void }) {
  const web = Platform.OS === 'web' ? {
    'aria-checked': selected,
    onKeyDown: (e: { key?: string; nativeEvent?: { key?: string }; preventDefault?: () => void }) => {
      if ((e.key ?? e.nativeEvent?.key) !== ' ') return;
      e.preventDefault?.();
      onChoose();
    },
  } : {};
  return <PressableScale accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: selected }} onPress={onChoose} {...web}
    style={[chip.box, selected && chip.selected]}>
    <Copy style={{ fontSize: 15, lineHeight: 20, fontWeight: '800', color: selected ? C.paper : C.ink }}>{label}</Copy>
  </PressableScale>;
}

/** The shared chip's look (components/ui.tsx `Chip`). */
const chip: Record<'box' | 'selected', ViewStyle> = {
  box: { minHeight: 44, paddingHorizontal: 16, paddingVertical: 11, borderRadius: 24, borderWidth: 1, borderBottomWidth: 2, borderColor: C.line, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center' },
  selected: { backgroundColor: C.teal, borderColor: '#144F4B' },
};
