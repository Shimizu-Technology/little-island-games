import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export type Feel = "tap" | "select" | "success" | "warning" | "medium" | "soft" | "heavy";

/**
 * Light physical confirmation on iPhone. iPad has no Taptic Engine and the system
 * setting (Settings → Sounds & Haptics) can turn it off, so nothing depends on it.
 * Web is skipped: browser vibration is unreliable and can surprise a child.
 */
export function feel(kind: Feel, options: { enabled?: boolean; reduceMotion?: boolean } = {}) {
  if (Platform.OS === "web" || options.enabled === false || options.reduceMotion) return;
  try {
    const done =
      kind === "success"
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
        : kind === "warning"
          ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
          : kind === "select"
            ? Haptics.selectionAsync()
            : Haptics.impactAsync(kind === "heavy" ? Haptics.ImpactFeedbackStyle.Heavy : kind === "soft" ? Haptics.ImpactFeedbackStyle.Soft : kind === "medium" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
    void done.catch(() => {});
  } catch {
    /* Haptics are optional feedback. */
  }
}

/** Feedback tones double as haptic cues so every game gets the same feel. */
export const toneFeel: Record<string, Feel> = { tap: "tap", match: "select", win: "success" };

/** Action vocabulary shared by arcade callers; old feel(kind) calls remain valid. */
export const arcadeFeel: Record<string, Feel> = {
  'flight-clear': 'success',
  'crab-hop': 'tap', 'crab-goal': 'success',
  'crossing-blocked': 'soft', 'crossing-car-bump': 'heavy', 'crossing-tram-bump': 'heavy', 'crossing-splash': 'medium', 'crossing-milestone': 'success',
  'lagoon-snap': 'soft', 'lagoon-jump': 'medium', 'lagoon-roll': 'medium', 'lagoon-lane': 'soft',
  'lagoon-land': 'medium', 'lagoon-splash': 'medium', 'lagoon-shell': 'tap', 'lagoon-thump': 'heavy',
  'lagoon-power': 'success', 'run-near': 'warning', 'run-edge': 'warning',
  'clear': 'success', 'sticker': 'success', 'checkpoint': 'success', 'star': 'success',
  'coral': 'heavy', 'bump': 'heavy',
  // Rail Parade's garden: a light tick on a turn, a crisp pop on a pickup, a warm pulse at the nest, a soft thud on a bump.
  'rail-swoosh-up': 'select', 'rail-swoosh-right': 'select', 'rail-swoosh-down': 'select', 'rail-swoosh-left': 'select',
  'rail-mango': 'tap', 'rail-cozy': 'success', 'rail-bonk': 'soft',
  // Palm Patrol's 3D grove: the lightest tick on a toss, a crisp pop on a net, a warm pulse on a power-up caught,
  // and a soft thud on a leaf shield or a lost heart. Its wave clear plays the shared clear tone's warm pulse.
  'palm-toss': 'select', 'palm-net': 'tap', 'palm-twin': 'success', 'palm-repair': 'success', 'palm-shield': 'soft', 'palm-heart': 'soft',
  // Fruit Bat's 3D flight: a soft lift, a crisp pop on golden fruit, a firm but gentle tree bump, a warm right ring.
  'flight3d-lift': 'soft', 'flight3d-golden': 'tap', 'flight3d-bump': 'medium', 'flight3d-ring-right': 'success',
  // Canoe Cargo's 3D hold: a subtle tick on a slide or a turn, a crisp wood thump on a drop or a lock, a warm pulse
  // on a row sent that grows stronger for two, three and four rows, and a gentle splash pulse on a Big Wave Rescue.
  'cargo-slide': 'select', 'cargo-turn': 'select', 'cargo-drop': 'medium', 'cargo-lock': 'medium',
  'cargo-clear-1': 'soft', 'cargo-clear-2': 'medium', 'cargo-clear-3': 'heavy', 'cargo-clear-4': 'success', 'cargo-rescue': 'soft',
  // Beach Ball's 3D beach plays clip N as beach-N (play/sounds.ts): a light tap on a paddle hit, a subtle tick on a wall or
  // float ring bounce, and a warm pulse on a point and a match win. Its other clips are sent without a haptic.
  'beach-0': 'tap', 'beach-1': 'tap', 'beach-2': 'select', 'beach-3': 'select', 'beach-4': 'success', 'beach-8': 'success',
  'beach-9': 'success', 'beach-10': 'success', 'beach-11': 'success', 'beach-12': 'success', 'beach-13': 'success',
  // Shell Song's 3D shore: a light tap on a child's own note, and on a spoken Sound a Word tap (`song3d-say-tap` is a
  // haptic only, with no clip, so `cue.play` gives the tap and plays nothing), and a soft thud on a slip's "hmm".
  'song3d-voice-0': 'tap', 'song3d-voice-1': 'tap', 'song3d-voice-2': 'tap', 'song3d-voice-3': 'tap', 'song3d-voice-4': 'tap', 'song3d-voice-5': 'tap',
  'song3d-say-tap': 'tap', 'song3d-hmm': 'soft',
};
