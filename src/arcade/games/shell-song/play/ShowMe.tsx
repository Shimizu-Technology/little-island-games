import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { createAudioPlayer } from 'expo-audio';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '../../../../components/motion';
import { announce, useScreenReader } from '../../../../components/screenReader';
import { useActiveIslanderLook } from '../../../../islander/active';
import { useStore } from '../../../../state/Store';
import type { ArcadeTone } from '../../../audio';
import type { ArcadeTeachProps } from '../../../PlayTeaching';
import { createVoicePool } from '../../../voicePool';
import { Stage3D } from '../scene/Stage3D';
import type { Song3DStageFrame } from '../scene/shore';
import { song3DLayout } from './layout';
import { playSongLesson } from './lesson';
import { song3DVoice, type Song3DDots } from './run';
import { songGameSounds } from './tones';

const INITIAL_DOTS: Song3DDots = { count: 2, lit: null, filled: 0, guide: null };
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

/** The sheet owns the controls. Mount the picture and its sources only while the lesson is active. */
export function SongLesson({ active = true, outfit }: ArcadeTeachProps) {
  // SS1.20 adds the Sound a Word showing here, inside the same sheet frame.
  return active ? <ShoreLesson outfit={outfit}/> : null;
}

function ShoreLesson({ outfit }: Pick<ArcadeTeachProps, 'outfit'>) {
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const reader = useScreenReader();
  const islanderLook = useActiveIslanderLook();
  const { sound, effects } = useStore().save.settings;
  const [dots, setDots] = useState(INITIAL_DOTS);
  const [hand, setHand] = useState<number | null>(null);
  const [done, setDone] = useState(false);
  const session = useRef<ReturnType<typeof playSongLesson> | null>(null);
  const readerNow = useRef(reader);
  const soundNow = useRef(sound && effects !== false);
  const pools = useRef(new Map<string, ReturnType<typeof createVoicePool>>());
  const enabled = sound && effects !== false;
  useLayoutEffect(() => { readerNow.current = reader; }, [reader]);
  useLayoutEffect(() => {
    soundNow.current = enabled;
    for (const pool of pools.current.values()) pool.setEnabled(enabled);
  }, [enabled]);

  useLayoutEffect(() => {
    // The game's effects bank is muted while the shared sheet is up. The lesson owns just the clips it uses.
    const bank = pools.current;
    const poolFor = (key: string) => {
      const load = songGameSounds.tones[key];
      if (!load) return;
      let pool = bank.get(key);
      if (!pool) {
        const source = load();
        pool = createVoicePool(() => createAudioPlayer(source, { updateInterval: 50 }), 1);
        bank.set(key, pool);
      }
      return pool;
    };
    const hold: NonNullable<ArcadeTone['hold']> = key => soundNow.current ? poolFor(key)?.play() : undefined;
    const tone = Object.assign((key: string) => { hold(key); }, { hold });
    const showing = playSongLesson(tone, {
      dots: setDots, tap: setHand, done: () => setDone(true),
      reader: () => readerNow.current, announce,
    });
    if (soundNow.current) {
      for (const shell of showing.run.engine.round.pattern) poolFor(song3DVoice(shell));
      poolFor('song3d-sweep');
    }
    session.current = showing;
    return () => {
      showing.close();
      session.current = null;
      for (const pool of bank.values()) pool.dispose();
      bank.clear();
    };
  }, []);

  const width = (windowWidth >= 600 ? Math.min(560, windowWidth - 48) : windowWidth) - 76;
  const height = Math.max(106, Math.min(300, Math.round(width * 0.68), windowHeight - insets.top - insets.bottom - 300));
  // Show the shore and shell field, cropping away the round's header and controls bands.
  const layout = useMemo(() => song3DLayout(width, height + 128, NO_INSETS, 1, 3, 'world'), [width, height]);
  const trim = layout.scene.y - 20;
  const read = useCallback((): Song3DStageFrame => ({
    clock: 0, phase: 'rest',
    ...session.current?.run.frame(),
    layout, reducedMotion: reduced, reach: null, islanderLook, outfit,
  }), [layout, reduced, islanderLook, outfit]);
  const tapped = hand === null ? undefined : layout.shells[hand]?.area;

  return <View testID="song3d-lesson" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width, height, overflow: 'hidden', borderRadius: 16, backgroundColor: '#9FDCEA' }}>
    <View style={{ position: 'absolute', top: -trim, width, height: layout.arena.height }}>
      <Stage3D layout={layout} read={read} active={!done} outfit={outfit} islanderLook={islanderLook} testID="song3d-lesson-stage"/>
    </View>
    <View style={{ position: 'absolute', top: 8, alignSelf: 'center', flexDirection: 'row', gap: 6 }}>
      {Array.from({ length: dots.count }, (_, i) => <View key={i} testID={dots.lit === i ? 'song3d-lesson-dot-lit' : i < dots.filled ? 'song3d-lesson-dot-filled' : 'song3d-lesson-dot'}
        style={{ width: 11, height: 11, borderRadius: 6, borderColor: '#173D4A', borderWidth: 1, backgroundColor: dots.lit === i ? '#FFD65A' : i < dots.filled ? '#FFF8E8' : '#79B6C3' }}/>)}
    </View>
    {tapped && !reduced ? <View testID="song3d-lesson-hand" style={{
      position: 'absolute', left: tapped.x + tapped.width / 2 - 12, top: Math.min(height - 25, tapped.y + tapped.height - trim - 2),
    }}>
      <Svg width={24} height={25} viewBox="0 0 24 25">
        <Path d="M8 15V4a2 2 0 0 1 4 0v7a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v6c0 4-3 6-6 6h-2a6 6 0 0 1-5-3l-4-6a2 2 0 0 1 3-2z" fill="#FFF5DE" stroke="#173D4A" strokeWidth={1.5}/>
      </Svg>
    </View> : null}
  </View>;
}
