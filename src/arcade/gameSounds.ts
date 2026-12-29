import type { AudioSource } from "expo-audio";
import type { ArcadeId, ArcadeLevel } from "./types";
import { splashGameSounds } from "./games/fruit-splash/play/tones";
import { orderGameSounds } from "./games/tall-order/play/tones";
import { SONG_3D } from "./games/shell-song/play/choose";
import { songGameSounds } from "./games/shell-song/play/tones";
import { REEF_3D } from "./games/reef-builder/play/choose";
import { reefGameSounds } from "./games/reef-builder/play/sounds";

/**
 * A game's own sound clips. `tones` maps each cue to a loader, called when that game opens by default.
 * With `forLevel`, the game adds its tones and bed only when the selected level passes the predicate.
 * The map uses shared sounds until a level is selected. A repeated cue in `fast` gets four voices.
 * A cue in `paired` gets two so it can sound twice at once. Every other cue gets one voice.
 * A cue is in at most one of the two lists.
 * `music`, when a game gives one, is its own music bed: the arcade player plays it in place of the shared loop, at the
 * same volume and under the same rules (the screen active, no sheet open, Music and Sound on).
 */
export type GameSounds = {
  tones: Readonly<Record<string, () => AudioSource>>;
  fast?: readonly string[];
  paired?: readonly string[];
  music?: () => AudioSource;
  /**
   * When given, the game's own tones and bed load only for levels this says yes to, from the moment their card opens,
   * in a bank apart from the shared sounds. A resumed round skips the card, so its own bank is built as the board
   * appears: a game whose board plays one of these cues on its first frame tests that cue at its switch-on.
   */
  forLevel?: (level: ArcadeLevel | "endless") => boolean;
};

/**
 * Sounds a new arcade game brings, registered here by its id rather than by name in `audio.ts`. The arcade player
 * merges a game's entry after the shared and older per-game clips, so today's nine games sound exactly as before.
 *
 * The public export finds only the clips `src/arcade/audio.ts` requires. A game that registers a clip here also adds
 * its file to the export's tone list in `scripts/export-public.mjs` and to `scripts/public-audio-receipt.json`, in
 * the same change.
 */
export const gameSounds: Partial<Record<ArcadeId, GameSounds>> = {
  "fruit-splash": splashGameSounds,
  "tall-order": orderGameSounds,
  ...(SONG_3D.size ? { "shell-song": songGameSounds } : {}),
  ...(REEF_3D.size ? { "reef-builder": reefGameSounds } : {}),
};
