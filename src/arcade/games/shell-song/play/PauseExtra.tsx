/**
 * Shell Song 3D's part of the Pause sheet (SS1.16, issue #615; spec *Pausing, leaving and turning* and *Everything
 * around the game*, "Performance"). The 3D round plays under the shared "controls" bar, which has no title, so the
 * sheet names where the child is: the world and the level, or Free Play. Under that, Little Island Dev alone shows the
 * frame meter (time measured and the share of frames slower than 33 ms, since the level map last opened).
 *
 * The entry wrapper shows this only for a level that plays 3D; a 2D level's sheet stays as it is.
 */
import React, { Suspense } from 'react';
import { View } from 'react-native';
import { Copy } from '../../../../components/ui';
import { songWorlds } from '../../../registry';
import type { ArcadeLevel } from '../../../types';
import { SONG3D_FREE_PLAY } from './words';

/** The meter, and the app config it reads, load the first time a 3D round's Pause sheet draws it. */
const SongPauseMeterLazy = React.lazy(() => import('./PauseMeter').then(m => ({ default: m.SongPauseMeter })));

const INK = '#24414A';

/** The place line: the world's name over the level's, or Free Play. */
export function song3DPlace(level: ArcadeLevel | 'endless'): { world: string; level: string | null } {
  if (level === 'endless') return { world: SONG3D_FREE_PLAY, level: null };
  return { world: songWorlds.find(w => w.id === level.world)?.name ?? level.world, level: level.name };
}

export function SongPauseExtra({ level }: { level: ArcadeLevel | 'endless' }) {
  const place = song3DPlace(level);
  return <>
    <View testID="song3d-pause-place" accessible accessibilityLabel={place.level ? `${place.world}, ${place.level}` : place.world} style={{ alignItems: 'center', gap: 2 }}>
      <Copy style={{ fontWeight: '800', fontSize: 17, color: INK, textAlign: 'center' }}>{place.world}</Copy>
      {place.level ? <Copy style={{ fontSize: 15, color: INK, textAlign: 'center' }}>{place.level}</Copy> : null}
    </View>
    <Suspense fallback={null}><SongPauseMeterLazy/></Suspense>
  </>;
}
