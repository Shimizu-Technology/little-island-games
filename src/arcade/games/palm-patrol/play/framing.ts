/**
 * The safe insets the grove frames from (spec: "Safe-area framing arithmetic"). The header's 48 pt bar is part
 * of the grove's own framing, so only what sits above it, the top safe area, is passed on. Beside a "side"
 * header, `overlayTop` is 0 and the grove takes the full height.
 */
import { HUD_BAR_PT } from '../three/view';

export const stageInsets = (overlayTop: number) => ({ top: Math.max(0, overlayTop - HUD_BAR_PT), bottom: 0 });
