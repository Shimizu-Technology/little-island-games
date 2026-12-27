/**
 * Mina's pictures (spec *The companion pattern* and *Everything around the game*, ruling H8). Mina the singing shell is
 * Shell Song's companion: a purple spiral shell with a face, who sits on the sand beside the child's Islander and wears
 * the star outfit chosen in the "Dress Mina" closet. The outfit never changes the Islander, who keeps the child's own
 * look. Mina is drawn front on, upright, with her spire to the top, in Little Island's ink outline and flat colours.
 *
 * There are two pictures. The level card, map and Pause sheet of a 3D level show the Islander with Mina beside them
 * ("pair"). The closet, and the result card of a 3D level, where the shared Islander already stands, show Mina alone
 * ("alone"), singing on a cleared round, so no screen ever shows two Islanders. Which levels are 3D is the entry's
 * `heroWithIslander` (play/entry.tsx); a 2D level keeps today's shelf picture.
 *
 * This module is drawing code only: no shore, engine, save or sound (tests/arcade-art-imports.test.ts guards this).
 * The shelf card, the Home icon and the "singing-shell" and "star-shell" stickers keep their illustrated pictures.
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import type { OutfitId } from '../../../progress';
import { Islander } from '../../../../islander/rig/Islander';
import { useIslanderLook } from '../../../../islander/lookContext';

/** The ink that outlines Mina: Little Island's warm dark brown. */
const INK = '#3D2B24';

/** Mina's own colours: a violet shell with pale growth bands and a pink lip, and her face. */
export const MINA_PAINT = {
  shell: '#9A72D4',
  spire: '#B08FE2',
  band: '#D9C8F6',
  seam: '#6E4CA8',
  lip: '#F6C9D6',
  eye: '#2B2238',
  shine: '#FFFFFF',
  cheek: '#F08FAE',
  mouth: '#5A2E46',
  tongue: '#F27E8E',
  note: '#FFCE45',
} as const;

/** The outfits' colours: the straw sun hat, the explorer's mask and snorkel, and the starlight crown. */
export const MINA_WEAR = {
  straw: '#F1CF76', brim: '#D9A443', ribbon: '#E0745B',
  lens: '#C9F2EC', maskRim: '#2E6E73', snorkel: '#F08A4B',
  star: '#FFE49A', starEdge: '#996B30', crown: '#F4C04E',
} as const;

/** The sand Mina sits on. */
export const MINA_SAND = '#E9D6AE';

/** A plump rounded five-point star centred on (0, 0), about 24 across. */
const STAR = 'M0-12C1.5-12 2.7-7 4-5.6C5.4-4.3 11-4.4 11.6-3C12.2-1.6 7.5 1.4 7.1 3.3C6.7 5.1 8.8 10.2 7.5 11.2C6.2 12.1 1.8 8.9 0 8.9C-1.8 8.9-6.2 12.1-7.5 11.2C-8.8 10.2-6.7 5.1-7.1 3.3C-7.5 1.4-12.2-1.6-11.6-3C-11-4.4-5.4-4.3-4-5.6C-2.7-7-1.5-12 0-12Z';

/** The spire, drawn pointing straight up from its base at (0, 0) and leaned over the body whorl's top (`SPIRE_AT`). */
const SPIRE = 'M-15 6Q-19-6-13-11Q-14-19-8-22Q-8-29-3.5-31Q-3-37.5 1-38.5Q5-38 5.5-33Q10-31 9.5-24Q15.5-21 14.5-13Q17.5-9 15 6Z';
const SPIRE_AT = 'translate(35 52) rotate(-40)';
/** The body whorl: the big round turn of the shell, where Mina's face is. */
const BODY = 'M20 68Q18 47 40 40Q62 33 78 44Q90 53 87 70Q82 87 54 88Q24 88 20 68Z';
/** The opening's lip, flaring out along the body whorl's right side. */
const LIP = 'M79 45Q93 51 91.5 67Q90 82 77 86.5Q86.5 72 79 45Z';
/** The sun hat's crown, open at the brim. */
const HAT_CROWN = 'M51 36Q51 21 63 21Q75 21 75 36Z';

/**
 * What Mina wears, on top of her body whorl, beside the spire. The sun hat and the starlight crown sit there; the
 * explorer's mask goes over the eyes, so it is drawn after the face (`overFace`).
 */
function Wear({ outfit, overFace }: { outfit: OutfitId; overFace: boolean }) {
  const o = MINA_WEAR;
  if (outfit === 'sunhat' && !overFace) {
    // A wide straw sun hat with a coral ribbon, tipped a little away from the spire.
    return <G transform="rotate(8 63 37)">
      <Ellipse cx={63} cy={37} rx={20} ry={4.6} fill={o.brim} stroke={INK} strokeWidth={2} />
      <Path d={HAT_CROWN} fill={o.straw} />
      <Path d="M51.05 33.5L51.4 29.6H74.6L74.95 33.5Z" fill={o.ribbon} />
      <Path d={HAT_CROWN} fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    </G>;
  }
  if (outfit === 'starlight' && !overFace) {
    // A gold crown band over the body whorl's top with three stars standing on it.
    return <G>
      <Path d={STAR} transform="translate(48 38.5) scale(.5)" fill={o.star} stroke={o.starEdge} strokeWidth={3.4} strokeLinejoin="round" />
      <Path d={STAR} transform="translate(76.5 39) scale(.5)" fill={o.star} stroke={o.starEdge} strokeWidth={3.4} strokeLinejoin="round" />
      <Path d={STAR} transform="translate(62 32) scale(.66)" fill={o.star} stroke={o.starEdge} strokeWidth={2.8} strokeLinejoin="round" />
      <Path d="M41 45.5Q61 36.5 82 47.5L81.5 52Q61 42 41.5 50Z" fill={o.crown} stroke={INK} strokeWidth={1.8} strokeLinejoin="round" />
    </G>;
  }
  if (outfit === 'explorer' && overFace) {
    // A dive mask over both eyes, its strap running round the shell, and an orange snorkel up one side.
    return <G>
      <Path d="M21.5 59Q26 57 31 57M71 57Q76 57 80 58.5" fill="none" stroke={o.maskRim} strokeWidth={3} strokeLinecap="round" />
      <Path d="M78 65V47Q78 41 84 41" fill="none" stroke={INK} strokeWidth={7} strokeLinecap="round" />
      <Path d="M78 65V47Q78 41 84 41" fill="none" stroke={o.snorkel} strokeWidth={4} strokeLinecap="round" />
      <Path d="M31 53Q31 50 35 50H67Q71 50 71 53V62.5Q71 66.5 66 66.5H56Q51 62.5 46 66.5H36Q31 66.5 31 62.5Z" fill={o.lens} fillOpacity={0.55} stroke={o.maskRim} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M35.5 55L39.5 53.5" fill="none" stroke={MINA_PAINT.shine} strokeWidth={1.8} strokeLinecap="round" />
    </G>;
  }
  return null;
}

/**
 * Mina front on in a 100 by 100 box: a violet spiral shell sitting upright, her spire leaning up to the left with a
 * seam between each whorl, pale growth bands, a pink lip flaring at the opening, and a friendly face on the big body
 * whorl, wearing the outfit. `cheer` closes her eyes in a smile and opens her mouth in a song, with a note beside her.
 */
export function MinaArt({ size = 100, outfit = 'island', cheer = false }: { size?: number; outfit?: OutfitId; cheer?: boolean }) {
  const c = MINA_PAINT;
  return <View testID={`song-mina-art-${outfit}`} accessible={false} pointerEvents="none">
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      {/* The spire, with the seam between each whorl and a pale band on each turn. */}
      <G transform={SPIRE_AT}>
        <Path d={SPIRE} fill={c.spire} stroke={INK} strokeWidth={2.2} strokeLinejoin="round" />
        <Path d="M-11.5-14.5Q0-10.5 12.5-16.5" fill="none" stroke={c.band} strokeWidth={2.6} strokeLinecap="round" />
        <Path d="M-6.5-25.5Q1-22.5 8-27.5" fill="none" stroke={c.band} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M-13-11Q0-6 14.5-13" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" />
        <Path d="M-8-22Q1-18 9.5-24" fill="none" stroke={INK} strokeWidth={1.9} strokeLinecap="round" />
        <Path d="M-3.5-31Q1.5-28.5 5.5-33" fill="none" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
      </G>
      {/* The body whorl, a pale growth band over its top and a seam low down. */}
      <Path d={BODY} fill={c.shell} stroke={INK} strokeWidth={2.4} strokeLinejoin="round" />
      <Path d="M27 53Q44 42 61 42Q75 43 81 51" fill="none" stroke={c.band} strokeWidth={3.4} strokeLinecap="round" />
      <Path d="M26 79Q50 87 79 80" fill="none" stroke={c.seam} strokeWidth={1.8} strokeLinecap="round" opacity={0.7} />
      {/* The opening's pink lip, flaring out along her right side. */}
      <Path d={LIP} fill={c.lip} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M84 55Q88 66 83 79" fill="none" stroke={c.cheek} strokeWidth={1.6} strokeLinecap="round" />
      <Wear outfit={outfit} overFace={false} />
      {/* The face. */}
      {cheer
        ? <G>
          <Path d="M37.5 61Q42 55.5 46.5 61" fill="none" stroke={c.eye} strokeWidth={2.8} strokeLinecap="round" />
          <Path d="M55.5 61Q60 55.5 64.5 61" fill="none" stroke={c.eye} strokeWidth={2.8} strokeLinecap="round" />
        </G>
        : <G>
          <Ellipse cx={42} cy={60} rx={4.2} ry={5} fill={c.eye} />
          <Ellipse cx={60} cy={60} rx={4.2} ry={5} fill={c.eye} />
          <Circle cx={40.5} cy={58} r={1.6} fill={c.shine} />
          <Circle cx={58.5} cy={58} r={1.6} fill={c.shine} />
        </G>}
      <Ellipse cx={34} cy={69} rx={5} ry={3} fill={c.cheek} />
      <Ellipse cx={68} cy={69} rx={5} ry={3} fill={c.cheek} />
      {cheer
        ? <G>
          <Path d="M45 69Q51 68 57 69Q56.5 78 51 78Q45.5 78 45 69Z" fill={c.mouth} stroke={c.mouth} strokeWidth={1.4} strokeLinejoin="round" />
          <Path d="M47.5 75.2Q51 73 54.5 75.2Q53 77.4 51 77.4Q49 77.4 47.5 75.2Z" fill={c.tongue} />
        </G>
        : <Path d="M45.5 69.5Q51 74.5 56.5 69.5" fill="none" stroke={c.mouth} strokeWidth={2.4} strokeLinecap="round" />}
      <Wear outfit={outfit} overFace />
      {cheer && <G>
        {/* A sung note above her on a cheer. */}
        <Path d="M89 10V27" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M89 10Q93.5 11 95 16.5" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
        <Ellipse cx={85.5} cy={27.5} rx={4.4} ry={3.4} transform="rotate(-20 85.5 27.5)" fill={c.note} stroke={INK} strokeWidth={1.8} />
      </G>}
    </Svg>
  </View>;
}

/**
 * Mina sitting on a patch of sand, in a box `size` across. The sand is a small oval tucked under her, so that in
 * either picture it stays well inside the medallion's ring.
 */
function MinaOnSand({ size, outfit, cheer }: { size: number; outfit: OutfitId; cheer: boolean }) {
  return <View testID="song-mina-sit" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: 0, top: 0 }}>
      <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
        <Ellipse cx={52} cy={89} rx={28} ry={5} fill={MINA_SAND} />
      </Svg>
    </View>
    <View style={{ position: 'absolute', left: size * 0.03, top: size * 0.04 }}><MinaArt size={size * 0.94} outfit={outfit} cheer={cheer} /></View>
  </View>;
}

/**
 * Shell Song's pictures in the spaces Crab Crossing gives Kiko. With `alone` false the picture shows the child's
 * Islander with Mina sitting beside them (level card, map and Pause sheet of a 3D level). With `alone` true Mina is by
 * herself: in the closet, and on a 3D level's result card, where the shared Islander already stands, so a result never
 * shows two Islanders. `happy` makes Mina (and the Islander in the pair) cheer.
 */
export function SongCompanionArt({ size, outfit, happy, alone }: { size: number; outfit: OutfitId; happy: boolean; alone: boolean }) {
  const look = useIslanderLook();
  if (alone) {
    return <View testID="song-hero-alone" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
      <View style={{ position: 'absolute', left: size * 0.02, top: size * 0.03 }}><MinaOnSand size={size * 0.96} outfit={outfit} cheer={happy} /></View>
    </View>;
  }
  return <View testID="song-hero-pair" accessible={false} pointerEvents="none" style={{ width: size, height: size }}>
    <View style={{ position: 'absolute', left: size * 0.02, top: size * 0.04 }}>
      <Islander view="front" pose={happy ? 'cheer' : 'idle'} look={look} size={size * 0.86} />
    </View>
    <View style={{ position: 'absolute', left: size * 0.43, top: size * 0.34 }}><MinaOnSand size={size * 0.56} outfit={outfit} cheer={happy} /></View>
  </View>;
}
