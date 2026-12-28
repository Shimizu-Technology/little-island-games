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
import type { Song3DShoreLayout, Song3DStageFrame } from '../scene/shore';
import { playSongLesson } from './lesson';
import { song3DVoice, type Song3DDots } from './run';
import { songGameSounds } from './tones';

const INITIAL_DOTS: Song3DDots = { count: 2, lit: null, filled: 0, guide: null };
const HAND_WIDTH = 24;
const HAND_HEIGHT = 25;

function lessonLayout(width: number, height: number): Song3DShoreLayout {
  const size = Math.floor(Math.min(82, height * 0.27, width * 0.19));
  const touch = Math.round(size * 1.25);
  const fieldTop = height - HAND_HEIGHT - touch;
  const sceneTop = 22;
  const tableScene = fieldTop - sceneTop - 6;
  const spacing = size * 1.35;
  return {
    arena: { x: 0, y: 0, width, height },
    scene: { x: 0, y: sceneTop, width, height: tableScene },
    tableScene, size, rows: 1, picture: null,
    shells: [-1, 0, 1].map(offset => ({
      area: { x: (width - size) / 2 + offset * spacing, y: fieldTop, width: size, height: touch },
    })),
  };
}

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

  const width = Math.max(100, (windowWidth >= 600 ? Math.min(560, windowWidth - 48) : windowWidth) - 76);
  const height = Math.max(132, Math.min(300, Math.round(width * 0.68), windowHeight - insets.top - insets.bottom - 300));
  const layout = useMemo(() => lessonLayout(width, height), [width, height]);
  const read = useCallback((): Song3DStageFrame<Song3DShoreLayout> => ({
    clock: 0, phase: 'rest',
    ...session.current?.run.frame(),
    layout, reducedMotion: reduced, reach: null, islanderLook, outfit,
  }), [layout, reduced, islanderLook, outfit]);
  const tapped = hand === null ? undefined : layout.shells[hand]?.area;

  return <View testID="song3d-lesson" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={{ width, height, overflow: 'hidden', borderRadius: 16, backgroundColor: '#9FDCEA' }}>
    <Stage3D layout={layout} read={read} active={!done} outfit={outfit} islanderLook={islanderLook} testID="song3d-lesson-stage"/>
    <View style={{ position: 'absolute', top: 8, alignSelf: 'center', flexDirection: 'row', gap: 6 }}>
      {Array.from({ length: dots.count }, (_, i) => <View key={i} testID={dots.lit === i ? 'song3d-lesson-dot-lit' : i < dots.filled ? 'song3d-lesson-dot-filled' : 'song3d-lesson-dot'}
        style={{ width: 11, height: 11, borderRadius: 6, borderColor: '#173D4A', borderWidth: 1, backgroundColor: dots.lit === i ? '#FFD65A' : i < dots.filled ? '#FFF8E8' : '#79B6C3' }}/>)}
    </View>
    {tapped && !reduced ? <View testID="song3d-lesson-hand" style={{
      position: 'absolute', left: tapped.x + (tapped.width - HAND_WIDTH) / 2, top: tapped.y + tapped.height,
    }}>
      <Svg width={HAND_WIDTH} height={HAND_HEIGHT} viewBox="0 0 24 25">
        <Path d="M8 15V4a2 2 0 0 1 4 0v7a2 2 0 0 1 4 0v1a2 2 0 0 1 4 0v6c0 4-3 6-6 6h-2a6 6 0 0 1-5-3l-4-6a2 2 0 0 1 3-2z" fill="#FFF5DE" stroke="#173D4A" strokeWidth={1.5}/>
      </Svg>
    </View> : null}
  </View>;
}
