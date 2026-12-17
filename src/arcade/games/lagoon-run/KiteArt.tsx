import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
import type { OutfitId } from '../../progress';
import { KITES } from './kites';

/** The unlockable kite as the closet shows it: the same sail, pattern and bowed tail as in the run. */
export function KiteArt({ outfit, size = 96 }: { outfit: OutfitId; size?: number }) {
  const k = KITES[outfit];
  return <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
    <Path d="M50 6L78 40L50 74L22 40Z" fill={k.sail} stroke="#3D2B24" strokeWidth={2.5} strokeLinejoin="round"/>
    {k.pattern === 'halves' && <Path d="M50 6L78 40H22Z" fill={k.trim}/>}
    {k.pattern === 'stripes' && <Path d="M33 26H67V32H32ZM24 38H76V44H24ZM32 50H68V56H33Z" fill={k.trim}/>}
    {k.pattern === 'star' && <Path d="M50 28L54 37L64 38L56 44L59 54L50 48L41 54L44 44L36 38L46 37Z" fill={k.trim}/>}
    <Path d="M50 6V74M22 40H78" stroke={k.pattern === 'cross' ? k.trim : '#7A5236'} strokeWidth={3}/>
    <Path d="M50 74Q44 82 52 88Q58 93 50 98" fill="none" stroke="#FFF4DA" strokeWidth={2}/>
    {[0, 1, 2].map(i => <Circle key={i} cx={i === 1 ? 54 : 47} cy={80 + i * 7} r={3.4} fill={i % 2 ? k.trim : k.sail}/>)}
  </Svg>;
}
