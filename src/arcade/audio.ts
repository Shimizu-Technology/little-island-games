import { runEffects } from './games/lagoon-run/effects.generated';
import { createAudioPlayer, useAudioPlayer, type AudioSource } from "expo-audio";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useSoundControls } from "../components/Audio";
import { useReducedMotion } from "react-native-reanimated";
import { createVoicePool, type VoiceHandle } from "./voicePool";
import { UNRECORDED } from "./unrecorded";
import { arcadeFeel, feel } from "../components/feel";
import type { Settings } from "../state/validation";
import type { ArcadeId, ArcadeLevel } from "./types";
import { BEACH_CLIPS, beachPaired, beachTone } from "./games/beach-ball/play/sounds";
import { gameSounds } from "./gameSounds";
const tones: Record<string, AudioSource> = {
  // Reuse the bundled dry tap for rail contact; wall callbacks always disable haptics.
  wall: require("../../assets/audio/tap.wav"),
  bump: require("../../assets/arcade/shell-0.wav"), coral: require("../../assets/arcade/coral.wav"), clear: require("../../assets/arcade/clear.wav"), sticker: require("../../assets/arcade/sticker.wav"),
  "shell-0": require("../../assets/arcade/shell-0.wav"), "shell-1": require("../../assets/arcade/shell-1.wav"), "shell-2": require("../../assets/arcade/shell-2.wav"), "shell-3": require("../../assets/arcade/shell-3.wav"), "shell-4": require("../../assets/arcade/shell-4.wav"), "shell-5": require("../../assets/arcade/shell-5.wav"),
};
/** Fruit Bat Flight's cleared-level chime, kept from the 2D game (play/sounds.ts plays it on a cleared level). */
const flightTones: Record<string, () => AudioSource> = {
  "flight-clear": () => require("../../assets/arcade/fruit-bat/clear.wav"),
};
/**
 * Fruit Bat Flight's 3D forest sounds (scripts/art/flight-sounds.mjs). The lift comes as fast as taps do, so it
 * has four voices; every other cue has one.
 */
const flight3DTones: Record<string, () => AudioSource> = {
  "flight3d-lift": () => require("../../assets/arcade/kit/flight3d-lift.wav"),
  "flight3d-golden": () => require("../../assets/arcade/kit/flight3d-golden.wav"),
  "flight3d-trail-1": () => require("../../assets/arcade/kit/flight3d-trail-1.wav"),
  "flight3d-trail-2": () => require("../../assets/arcade/kit/flight3d-trail-2.wav"),
  "flight3d-trail-3": () => require("../../assets/arcade/kit/flight3d-trail-3.wav"),
  "flight3d-trail-4": () => require("../../assets/arcade/kit/flight3d-trail-4.wav"),
  "flight3d-trail-5": () => require("../../assets/arcade/kit/flight3d-trail-5.wav"),
  "flight3d-cloud": () => require("../../assets/arcade/kit/flight3d-cloud.wav"),
  "flight3d-leaves": () => require("../../assets/arcade/kit/flight3d-leaves.wav"),
  "flight3d-gust": () => require("../../assets/arcade/kit/flight3d-gust.wav"),
  "flight3d-bump": () => require("../../assets/arcade/kit/flight3d-bump.wav"),
  "flight3d-land": () => require("../../assets/arcade/kit/flight3d-land.wav"),
  "flight3d-cheer": () => require("../../assets/arcade/kit/flight3d-cheer.wav"),
  "flight3d-ring-right": () => require("../../assets/arcade/kit/flight3d-ring-right.wav"),
  "flight3d-ring-wrong": () => require("../../assets/arcade/kit/flight3d-ring-wrong.wav"),
};
const lagoonTones: Record<string, () => AudioSource> = {
  "lagoon-jump": () => runEffects.jump,
  "lagoon-roll": () => runEffects.roll,
  "lagoon-lane": () => require("../../assets/arcade/kit/lane.wav"),
  "lagoon-land": () => require("../../assets/arcade/kit/land.wav"),
  "lagoon-splash": () => require("../../assets/arcade/kit/splash.wav"),
  "lagoon-snap": () => require("../../assets/arcade/lagoon-sfx/snap.wav"),
  "lagoon-shell": () => require("../../assets/arcade/lagoon-sfx/shell.wav"),
  "lagoon-power": () => runEffects.power,
  "lagoon-thump": () => runEffects.hit,
  "run-near": () => runEffects.near,
  "run-edge": () => require("../../assets/audio/tap.wav"),
};
const crabTones: Record<string, () => AudioSource> = {
  "crab-hop": () => require("../../assets/arcade/kit/hop.wav"),
  "crab-goal": () => require("../../assets/arcade/crab-sfx/goal.wav"),
  // The 3D crossing's own sounds (scripts/art/crossing-sounds.mjs).
  "crossing-land": () => require("../../assets/arcade/crossing-sfx/land.wav"),
  "crossing-blocked": () => require("../../assets/arcade/crossing-sfx/blocked.wav"),
  "crossing-car-pass": () => require("../../assets/arcade/crossing-sfx/car-pass.wav"),
  "crossing-car-bump": () => require("../../assets/arcade/crossing-sfx/car-bump.wav"),
  "crossing-tram-bell": () => require("../../assets/arcade/crossing-sfx/tram-bell.wav"),
  "crossing-tram-pass": () => require("../../assets/arcade/crossing-sfx/tram-pass.wav"),
  "crossing-tram-bump": () => require("../../assets/arcade/crossing-sfx/tram-bump.wav"),
  "crossing-splash": () => require("../../assets/arcade/crossing-sfx/splash.wav"),
  "crossing-milestone": () => require("../../assets/arcade/crossing-sfx/milestone.wav"),
};
/**
 * Rail Parade's garden sounds (scripts/art/rail-premium-sounds.mjs). One voice each: every clip is
 * short, and the same turn swoosh comes again at most every second step.
 */
const railTones: Record<string, () => AudioSource> = {
  "rail-mango": () => require("../../assets/arcade/rail-sfx/mango.wav"),
  "rail-chick": () => require("../../assets/arcade/rail-sfx/chick.wav"),
  "rail-cozy": () => require("../../assets/arcade/rail-sfx/cozy.wav"),
  "rail-swoosh-up": () => require("../../assets/arcade/rail-sfx/swoosh-up.wav"),
  "rail-swoosh-right": () => require("../../assets/arcade/rail-sfx/swoosh-right.wav"),
  "rail-swoosh-down": () => require("../../assets/arcade/rail-sfx/swoosh-down.wav"),
  "rail-swoosh-left": () => require("../../assets/arcade/rail-sfx/swoosh-left.wav"),
  "rail-bonk": () => require("../../assets/arcade/rail-sfx/bonk.wav"),
  "rail-boop": () => require("../../assets/arcade/rail-sfx/boop.wav"),
  "rail-rustle": () => require("../../assets/arcade/rail-sfx/rustle.wav"),
  "rail-cheer": () => require("../../assets/arcade/rail-sfx/cheer.wav"),
};
/**
 * Palm Patrol's 3D grove sounds (scripts/art/palm-premium-sounds.mjs). The toss and the net come back fastest,
 * so each has two voices; every other cue has one.
 */
const palm3DTones: Record<string, () => AudioSource> = {
  "palm-toss": () => require("../../assets/arcade/kit/palm-toss.wav"),
  "palm-bonk": () => require("../../assets/arcade/kit/palm-bonk.wav"),
  "palm-net": () => require("../../assets/arcade/kit/palm-net.wav"),
  "palm-shield": () => require("../../assets/arcade/kit/palm-shield.wav"),
  "palm-dive": () => require("../../assets/arcade/kit/palm-dive.wav"),
  "palm-drop": () => require("../../assets/arcade/kit/palm-drop.wav"),
  "palm-twin": () => require("../../assets/arcade/kit/palm-twin.wav"),
  "palm-repair": () => require("../../assets/arcade/kit/palm-repair.wav"),
  "palm-crown": () => require("../../assets/arcade/kit/palm-crown.wav"),
  "palm-confetti": () => require("../../assets/arcade/kit/palm-confetti.wav"),
  "palm-heart": () => require("../../assets/arcade/kit/palm-heart.wav"),
  "palm-breather": () => require("../../assets/arcade/kit/palm-breather.wav"),
  "palm-boop": () => require("../../assets/arcade/kit/palm-boop.wav"),
};
/**
 * Canoe Cargo's 3D hold sounds (scripts/art/cargo-premium-sounds.mjs), loaded with Canoe Cargo. The slide click and the turn blip come back
 * fastest, so each has two voices; every other cue has one.
 */
const cargo3DTones: Record<string, () => AudioSource> = {
  "cargo-slide": () => require("../../assets/arcade/kit/cargo-slide.wav"),
  "cargo-turn": () => require("../../assets/arcade/kit/cargo-turn.wav"),
  "cargo-bump": () => require("../../assets/arcade/kit/cargo-bump.wav"),
  "cargo-drop": () => require("../../assets/arcade/kit/cargo-drop.wav"),
  "cargo-lock": () => require("../../assets/arcade/kit/cargo-lock.wav"),
  "cargo-clear-1": () => require("../../assets/arcade/kit/cargo-clear-1.wav"),
  "cargo-clear-2": () => require("../../assets/arcade/kit/cargo-clear-2.wav"),
  "cargo-clear-3": () => require("../../assets/arcade/kit/cargo-clear-3.wav"),
  "cargo-clear-4": () => require("../../assets/arcade/kit/cargo-clear-4.wav"),
  "cargo-streak-1": () => require("../../assets/arcade/kit/cargo-streak-1.wav"),
  "cargo-streak-2": () => require("../../assets/arcade/kit/cargo-streak-2.wav"),
  "cargo-streak-3": () => require("../../assets/arcade/kit/cargo-streak-3.wav"),
  "cargo-streak-4": () => require("../../assets/arcade/kit/cargo-streak-4.wav"),
  "cargo-streak-5": () => require("../../assets/arcade/kit/cargo-streak-5.wav"),
  "cargo-streak-6": () => require("../../assets/arcade/kit/cargo-streak-6.wav"),
  "cargo-high": () => require("../../assets/arcade/kit/cargo-high.wav"),
  "cargo-rescue": () => require("../../assets/arcade/kit/cargo-rescue.wav"),
  "cargo-cheer": () => require("../../assets/arcade/kit/cargo-cheer.wav"),
};
/**
 * Beach Ball's 3D beach sounds (scripts/art/beach-premium-sounds.mjs) are offline PCM data URIs. Their module is
 * required only when Beach Ball plays, so no other game loads it.
 * The six short clips two balls can make together have two voices; a further repeat waits and is never dropped.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro bundles the clips' module, and this loads it only when Beach Ball plays.
const beachClip = (clip: number) => (require("./games/beach-ball/play/effects.generated") as typeof import("./games/beach-ball/play/effects.generated")).beachClips[clip];
const beach3DTones: Record<string, () => AudioSource> = Object.fromEntries(Array.from({ length: BEACH_CLIPS }, (_, clip) => [beachTone(clip), () => beachClip(clip)]));
const musicSources = { reef: require("../../assets/arcade/kit/reef-loop.wav"), song: require("../../assets/arcade/kit/song-loop.wav") };
/** Eight actual PCM pitches: C D E G A C D E. No runtime source replacement. */
const comboSources: AudioSource[] = [
  require('../../assets/arcade/kit/combo-0.wav'), require('../../assets/arcade/kit/combo-1.wav'),
  require('../../assets/arcade/kit/combo-2.wav'), require('../../assets/arcade/kit/combo-3.wav'),
  require('../../assets/arcade/kit/combo-4.wav'), require('../../assets/arcade/kit/combo-5.wav'),
  require('../../assets/arcade/kit/combo-6.wav'), require('../../assets/arcade/kit/combo-7.wav'),
];
export function comboIndex(step: number) { return Number.isFinite(step) ? Math.max(0, Math.min(7, Math.floor(step))) : 0; }
export type ArcadeAudioOptions = { combo?: number; haptic?: boolean };
/** Optional capability lets existing game callback consumers keep their string API. */
export type ArcadeTone = ((key: string, haptic?: boolean) => void) & { play?: (key: string, options?: ArcadeAudioOptions) => void; /** Cut these sounds off now. */ hush?: (keys: readonly string[]) => void;
  /**
   * Play like `play`, through the same Sound and effects gate and the same haptic, and return the note's handle:
   * `release()` fades it out over 80 ms. Undefined when Sound or effects is off, or the key has no clip.
   */
  hold?: (key: string, options?: ArcadeAudioOptions) => VoiceHandle | undefined };
/** One voice pool per clip: four for a tap that comes again and again, two for a paired cue, one otherwise. */
function poolsOf(game: ArcadeId, sources: Record<string, AudioSource>, own: { fast?: readonly string[]; paired?: readonly string[] } | undefined) {
  const bank: Record<string, ReturnType<typeof createVoicePool>> = {};
  for (const [key, source] of Object.entries(sources)) {
    const fast = game === 'shell-song' && key.startsWith('shell-')
      || ['flight3d-lift', 'crab-hop', 'lagoon-jump', 'lagoon-roll', 'lagoon-lane', 'lagoon-land'].includes(key)
      || !!own?.fast?.includes(key);
    // Short clips that come again and again: the next never waits for the last to rewind.
    const pair = key === 'crossing-tram-bell' || key === 'crossing-land' || key === 'palm-toss' || key === 'palm-net' || key === 'cargo-slide' || key === 'cargo-turn' || beachPaired(key) || !!own?.paired?.includes(key);
    bank[key] = createVoicePool(() => createAudioPlayer(source, { updateInterval: 50 }), fast ? 4 : pair ? 2 : 1);
  }
  return bank;
}
export type SayFn = ((key: string, automatic?: boolean) => boolean) & { stop?: () => void };

/**
 * `quiet` pauses the music loop while it is true (`ArcadePlay.quietDuringPlay`); it never starts the loop.
 * `lessonNarration` gives the lesson a lower-priority callback on the same player.
 */
export function useArcadeAudio(game: ArcadeId, settings: Settings, music: boolean, active: boolean, sheetOpen = false, quiet = false, level?: ArcadeLevel | "endless" | null, lessonNarration = false) {
  type Pools = Record<string, ReturnType<typeof createVoicePool>>;
  // The game's shared bank (shared tones, older games' own clips, and a `gameSounds` entry without `forLevel`) is
  // keyed on the game alone. A `forLevel` entry's own clips are a second bank keyed on whether the chosen level
  // wants them, so moving between a 2D and a 3D level makes and disposes only those clips: the shared players, and
  // any result chime still sounding on them, are never cut (review 1 on #681).
  const effects = useRef<Pools>({});
  const shared = useRef<Pools>({});
  const levelOwn = useRef<Pools>({});
  const reduced = useReducedMotion();
  const sounds = gameSounds[game];
  const wants3D = !sounds?.forLevel || (level != null && sounds.forLevel(level));
  useEffect(() => {
    const sources: Record<string, AudioSource> = {};
    // Shared teaching/star-reveal callers use shell-0..4; only Shell Song uses shell-5.
    for (const [key, source] of Object.entries(tones)) {
      if (game === 'shell-song' || key !== 'shell-5') sources[key] = source;
    }
    const gameTones = game === 'fruit-bat-flight' ? { ...flightTones, ...flight3DTones } : game === 'lagoon-run' ? lagoonTones
      : game === 'crab-crossing' ? crabTones : game === 'rail-parade' ? railTones
      : game === 'palm-patrol' ? palm3DTones
      : game === 'beach-ball' ? beach3DTones
      : game === 'canoe-cargo' ? cargo3DTones : {};
    // A newer game brings its own clips through gameSounds.ts, merged after today's games' own. One with `forLevel`
    // brings them in the level bank below instead.
    const own = gameSounds[game];
    const always = own && !own.forLevel ? own : undefined;
    for (const [key, source] of Object.entries({ ...gameTones, ...always?.tones })) sources[key] = source();
    if (game === 'crab-crossing' || game === 'lagoon-run') {
      comboSources.forEach((source, i) => { sources[`combo-${i}`] = source; });
    }
    const bank = poolsOf(game, sources, always);
    shared.current = bank;
    effects.current = { ...bank, ...levelOwn.current };
    return () => { shared.current = {}; effects.current = { ...levelOwn.current }; for (const pool of Object.values(bank)) pool.dispose(); };
  }, [game]);
  useEffect(() => {
    const own = gameSounds[game];
    if (!own?.forLevel || !wants3D) return;
    const sources: Record<string, AudioSource> = {};
    for (const [key, source] of Object.entries(own.tones)) sources[key] = source();
    const bank = poolsOf(game, sources, own);
    levelOwn.current = bank;
    effects.current = { ...shared.current, ...bank };
    return () => { levelOwn.current = {}; effects.current = { ...shared.current }; for (const pool of Object.values(bank)) pool.dispose(); };
  }, [game, wants3D]);
  // A game's own music bed (gameSounds.ts `music`) plays in place of the shared loop, so only one bed ever plays.
  const bed = useMemo(() => wants3D ? gameSounds[game]?.music?.() : undefined, [game, wants3D]);
  const loop = useAudioPlayer(bed ?? (game === 'shell-song' ? musicSources.song : musicSources.reef));
  const { play: speak, stop: stopSpeech, player } = useSoundControls(settings.sound && active);
  const speech = useRef({ speak, stopSpeech, player });
  const speaking = useRef<"hub" | "lesson" | null>(null);
  const hubStatus = useRef<{ generation: number; subscription?: { remove(): void } }>({ generation: 0 });
  const clearHub = useCallback(() => {
    const hub = hubStatus.current;
    hub.generation++;
    hub.subscription?.remove();
    hub.subscription = undefined;
  }, []);
  useLayoutEffect(() => {
    // A changed speech configuration also stops the player in useSoundControls.
    speech.current = { speak, stopSpeech, player };
    speaking.current = null;
    return clearHub;
  }, [speak, stopSpeech, player, lessonNarration, clearHub]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability -- SDK AudioPlayer properties intentionally mutate its native handle.
    loop.loop = true; loop.volume = .2;
    try { if (active && !sheetOpen && !quiet && music && settings.sound) loop.play(); else loop.pause(); } catch { /* Browser playback may need the next touch. */ }
    return () => { try { loop.pause(); } catch { /* Unmounted player. */ } };
  }, [loop, music, settings.sound, active, sheetOpen, quiet]);
  useEffect(() => {
    const enabled = active && !sheetOpen && settings.sound && settings.effects !== false;
    for (const pool of Object.values(effects.current)) pool.setEnabled(enabled);
  }, [game, wants3D, settings.sound, settings.effects, active, sheetOpen]);
  // `hold` and `play` are one path: the same gate, the same haptic and the same pool. `play` drops the handle.
  const hold = useCallback((key: string, options: ArcadeAudioOptions = {}): VoiceHandle | undefined => {
    if (!active || sheetOpen || !settings.sound || settings.effects === false) return;
    if (options.haptic !== false) feel(arcadeFeel[key] ?? (key.startsWith('shell-') ? 'tap' : 'select'), { reduceMotion: reduced });
    const sound = options.combo === undefined ? key : `combo-${comboIndex(options.combo)}`;
    return effects.current[sound]?.play();
  }, [settings.sound, settings.effects, active, sheetOpen, reduced]);
  const play = useCallback((key: string, options: ArcadeAudioOptions = {}) => { hold(key, options); }, [hold]);
  const tone = useMemo(() => {
    function cue(key: string, hapticOrOptions: boolean | ArcadeAudioOptions = true, options: ArcadeAudioOptions = {}) {
      play(key, typeof hapticOrOptions === 'boolean' ? { ...options, haptic: hapticOrOptions } : hapticOrOptions);
    }
    // eslint-disable-next-line react-hooks/immutability -- Initialize a capability on this newly constructed callback; no existing callback/ref is mutated.
    cue.play = play;
    // eslint-disable-next-line react-hooks/immutability -- As above: a capability on this newly constructed callback.
    cue.hush = (keys: readonly string[]) => { for (const key of keys) effects.current[key]?.stop(); };
    // eslint-disable-next-line react-hooks/immutability -- As above: a capability on this newly constructed callback.
    cue.hold = hold;
    return cue;
  }, [play, hold]);
  const playCombo = useCallback((step: number) => play('lagoon-shell', { combo: step }), [play]);
  // A line whose words changed after it was recorded stays quiet until it is recorded again (unrecorded.ts).
  const speakKnown = useCallback((key: string, automatic = false) => !UNRECORDED.has(key) && speech.current.speak(key, automatic), []);
  const protectHubLine = useCallback(() => {
    clearHub();
    speaking.current = "hub";
    const { player: narrator } = speech.current;
    const hub = hubStatus.current;
    const generation = hub.generation;
    hub.subscription = narrator?.addListener("playbackStatusUpdate", status => {
      if (generation !== hub.generation || narrator.playing) return;
      // Status events identify the player, and an update from its previous source can arrive after replacement.
      const current = narrator.currentStatus;
      const ended = status.didJustFinish && (!current?.isBuffering || (current.duration > 0 && current.currentTime >= current.duration));
      const settled = status.isLoaded && !status.playing && !status.isBuffering && current?.isLoaded !== false && !current?.isBuffering;
      if (!current?.playing && (ended || status.error || settled)) {
        speaking.current = null;
        clearHub();
      }
    });
  }, [clearHub]);
  const stopNarration = useCallback(() => {
    clearHub();
    speaking.current = null;
    speech.current.stopSpeech();
  }, [clearHub]);
  const stop = lessonNarration ? stopNarration : stopSpeech;
  const say = useMemo<SayFn>(() => {
    function line(key: string, automatic = false) {
      const played = speakKnown(key, automatic);
      if (played && lessonNarration) protectHubLine();
      return played;
    }
    // eslint-disable-next-line react-hooks/immutability -- Initialize the stop capability on this new callback.
    line.stop = stop;
    return line;
  }, [lessonNarration, protectHubLine, speakKnown, stop]);
  // A lesson advances even when its line is blocked. It never queues speech behind the hub.
  const sayLesson = useMemo<SayFn>(() => {
    function line(key: string, automatic = false) {
      if (speaking.current === "hub" || !speakKnown(key, automatic)) return false;
      speaking.current = "lesson";
      return true;
    }
    line.stop = () => {
      if (speaking.current !== "lesson") return;
      speaking.current = null;
      try { speech.current.player?.pause(); } catch { /* The narration player may already be disposed. */ }
    };
    return line;
  }, [speakKnown]);
  return { tone, play, playCombo, say, stop, sayLesson: lessonNarration ? sayLesson : undefined };
}
