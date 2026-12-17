import { AccessibilityInfo, Platform } from "react-native";

/** Sends VoiceOver or TalkBack to a text or button. Not to a plain box: Android drops that, and iOS reads the first button inside. The browser has no such call. */
export function sendReaderTo(node: Parameters<typeof AccessibilityInfo.sendAccessibilityEvent>[0] | null) {
  if (node && Platform.OS !== "web") AccessibilityInfo.sendAccessibilityEvent(node, "focus");
}
