import React from 'react';
import { Pressable } from 'react-native';
import { PictureObject } from '../../../../learn/art/Objects';
import type { Song3DWordState } from '../song/soundWord';
import { song3DPictureLabel } from './a11y';
import type { Song3DRect } from './layout';

export function WordPictureCards({ pictures, state, word, pick, active }: {
  pictures: readonly Song3DRect[];
  state: Song3DWordState;
  word: string;
  pick?: (choice: string) => void;
  active: boolean;
}) {
  return <>{state.choices.map((choice, i) => {
    const rect = pictures[i];
    const faded = state.faded.includes(choice);
    const shown = state.shown && choice === word;
    const disabled = !active || faded;
    return <Pressable key={choice} testID={`song3d-picture-${i}`} accessibilityRole="button"
      accessibilityLabel={song3DPictureLabel(choice)} accessibilityState={{ disabled, selected: shown }}
      disabled={disabled} onPress={pick ? () => pick(choice) : undefined}
      style={{
        position: 'absolute', left: rect.x, top: rect.y, width: rect.width, height: rect.height,
        justifyContent: 'center', alignItems: 'center', borderRadius: Math.min(26, rect.width / 4),
        borderWidth: shown ? 5 : 3, borderColor: shown ? '#D68C1A' : '#765F89',
        backgroundColor: '#FFF4D8', opacity: faded ? 0.28 : 1,
      }}>
      <PictureObject name={choice} size={Math.floor(rect.width * 0.72)}/>
    </Pressable>;
  })}</>;
}
