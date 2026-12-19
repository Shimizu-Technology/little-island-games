import React from "react";
import { Button } from "../board/WarmUI";
import { SheetFooter } from "../components/ui";

/**
 * The lesson's start button, pinned at the bottom of the "Show me" sheet. A child can start at once on the smallest
 * phone, with no scrolling past the lesson first. Its text stops growing at 2x, as the arcade's start dock does, so
 * at the largest sizes it leaves the lesson room.
 */
export function TeachStart({ onPlay }: { onPlay: () => void }) {
  return <SheetFooter><Button maxFontSizeMultiplier={2} onPress={onPlay}>I’m ready · let’s play</Button></SheetFooter>;
}
