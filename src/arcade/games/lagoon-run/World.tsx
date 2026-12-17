import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export function Shell({ size = 30 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessible={false}>
      <Circle cx={16} cy={16} r={15} fill="#FFF1A0" opacity={0.24} />
      <Path
        d="M8 24L3 14Q2 8 7 7Q9 2 14 5Q19 1 23 6Q30 5 29 13L24 24L19 28H13Z"
        fill="#FFD476"
        stroke="#9B693F"
        strokeWidth={1.7}
      />
      <Path d="M14 24L8 10M17 24V8M20 24L25 10" stroke="#FFF3BF" strokeWidth={2} strokeLinecap="round" />
      <Path d="M10 25H23L20 29H13Z" fill="#E9A957" stroke="#9B693F" strokeWidth={1.3} />
      <Circle cx={8} cy={9} r={2} fill="#FFFBE0" />
    </Svg>
  );
}
