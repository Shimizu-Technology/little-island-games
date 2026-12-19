import React, { memo, useEffect, useRef } from 'react';
import { View, type TextStyle, type ViewStyle } from 'react-native';
import { sendReaderTo } from '../../../../components/readerFocus';
import { Text } from '../../../../components/Text';
import { Button, PressableScale } from '../../../../components/ui';
import type { Mode, Seat } from './controls';
import type { BeachFraming, HudPlacement, Rect } from './framing';
import type { DrawnHud, Showing } from './hudView';
import { bannerWords, countLabel, countWords, PHEW, popWords, scoreLabel } from './hudWords';
import { MATCH_POINT, type SpokenNames } from './voice';
import { FINISH, PAUSE_LABEL } from './words';

export type BeachHudProps = {
  framing: BeachFraming;
  drawn: DrawnHud;
  mode: Mode;
  names: SpokenNames;
  /** Solo Free Play offers Finish. */
  freePlay: boolean;
  /** The shared header is hidden, so the HUD draws the only Pause. */
  ownPause: boolean;
  active: boolean;
  /** The result is fixed: the celebration is running, or the match has ended. */
  over: boolean;
  reduced: boolean;
  onPause?: () => void;
  onFinish: () => void;
};

/** Seat 0 is the circle and Seat 1 the diamond, as on their paddles. */
const MARK: readonly [string, string] = ['●', '◆'];
/** The light marks sit on the dark pills and over the surf, and the deep ones straight on the side sand, at 3:1 or more under every sky. */
const TINT: readonly [string, string] = ['#8CE8DC', '#FFB3A0'];
export const DEEP: readonly [string, string] = ['#044C54', '#8A2210'];
const CREAM = '#FFF8E8';
const INK = '#173D4A';

/** A cautious width for `text` in ems, so a name in wide letters still fits where it is drawn. */
export function emsOf(text: string): number {
  let ems = 0;
  for (const c of text) ems += c.codePointAt(0)! >= 0x2190 ? 1.15 : /[MWmw]/.test(c) ? 0.98 : c === ' ' ? 0.3 : 0.66;
  return Math.max(1, ems);
}
/** The text size that fits a box, at most `base`, and how far larger system text may still grow it there. */
export function fitted(ems: number, width: number, height: number, base: number) {
  const fit = Math.min(width / ems, height / 1.25),
    fontSize = Math.max(1, Math.min(base, fit));
  return { style: { fontSize, lineHeight: fontSize * 1.2 }, maxFontSizeMultiplier: Math.max(1, Math.min(1.5, fit / fontSize)) };
}

const at = (r: Rect): ViewStyle => ({ position: 'absolute', left: r.x, top: r.y, width: r.width, height: r.height });

/**
 * One piece of the HUD that never takes a touch. It clips to its own rectangle, so that rectangle is all
 * it can ever cover, and its content turns inside it. Without a label it is hidden from a screen reader.
 */
function Piece({ place, testID, label, show, reduced, children }: {
  place: HudPlacement; testID: string; label?: string; show?: Showing; reduced?: boolean; children: React.ReactNode;
}) {
  const side = place.rotation === 90,
    width = side ? place.height : place.width,
    height = side ? place.width : place.height;
  const turn: ViewStyle['transform'] = [{ rotate: `${place.rotation}deg` }, { scale: reduced || !show ? 1 : show.scale }];
  return <View pointerEvents="none" testID={testID} style={[at(place), styles.piece, { opacity: show?.opacity ?? 1 }]}
    {...(label === undefined
      ? { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const }
      : { accessible: true, accessibilityRole: 'text' as const, accessibilityLabel: label })}>
    <View style={[styles.inner, { left: (place.width - width) / 2, top: (place.height - height) / 2, width, height, transform: turn }]}>{children}</View>
  </View>;
}

/** The solo score line in the top bar: "● Wren 3 · 2 Bibi ◆". A long name gives way; the numbers never do. */
function ScoreLine({ place, names, points }: { place: Rect; names: SpokenNames; points: readonly [number, number] }) {
  const text: TextStyle = { ...styles.text, fontSize: place.width < 200 ? 14 : 16 };
  const label = `${scoreLabel(names[0], points[0])} ${scoreLabel(names[1], points[1])}`;
  return <Piece place={{ ...place, rotation: 0 }} testID="beach-scores" label={label}>
    <View style={[styles.pill, styles.row]}>
      <Text maxFontSizeMultiplier={1.15} style={[text, { color: TINT[0] }]}>{MARK[0]}</Text>
      <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={[text, styles.name]}>{names[0]}</Text>
      <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={text}>{`${points[0]} · ${points[1]}`}</Text>
      <Text maxFontSizeMultiplier={1.15} numberOfLines={1} style={text}>{names[1]}</Text>
      <Text maxFontSizeMultiplier={1.15} style={[text, { color: TINT[1] }]}>{MARK[1]}</Text>
    </View>
  </Piece>;
}

/** One player's score on its own: rotated and without a panel beside two players, or named in a solo side margin. */
function SeatScore({ place, seat, name, points, named }: { place: HudPlacement; seat: Seat; name: string; points: number; named: boolean }) {
  const score = `${points}`,
    length = place.rotation === 90 ? place.height : place.width,
    one = fitted(emsOf(`${MARK[seat]} ${score}`), length - 2, 40, 28),
    two = fitted(Math.max(emsOf(MARK[seat]), emsOf(score)), length - 2, 20, 28),
    // A score of two digits, as Counting Coast's totals reach, goes under its mark where that reads larger.
    stacked = score.length > 1 && two.style.fontSize > one.style.fontSize,
    fit = stacked ? two : one;
  const testID = `beach-score-${seat}`, label = scoreLabel(name, points);
  if (!named) return <Piece place={place} testID={testID} label={label}>
    <Text maxFontSizeMultiplier={fit.maxFontSizeMultiplier} style={[styles.text, styles.halo, styles.middle, fit.style]}>
      <Text style={{ color: DEEP[seat] }}>{MARK[seat]}</Text>{`${stacked ? '\n' : ' '}${score}`}
    </Text>
  </Piece>;
  return <Piece place={place} testID={testID} label={label}>
    <View style={[styles.pill, styles.row]}>
      <Text maxFontSizeMultiplier={1.4} style={[styles.text, { color: TINT[seat] }]}>{MARK[seat]}</Text>
      <Text maxFontSizeMultiplier={1.4} numberOfLines={1} style={[styles.text, styles.name]}>{name}</Text>
      <Text maxFontSizeMultiplier={1.4} style={styles.text}>{score}</Text>
    </View>
  </Piece>;
}

/** Counting Coast's subtitle, "Count +2" or "Count +5": on a pill for one player, and panel-free in the rail for two. */
function CountLine({ place, countBy, words, panel }: { place: HudPlacement; countBy: number; words: string; panel: boolean }) {
  const side = place.rotation === 90,
    fit = fitted(emsOf(words), (side ? place.height : place.width) - 16, side ? place.width : place.height, 16);
  return <Piece place={place} testID="beach-count-by" label={countLabel(countBy)}>
    <View style={panel ? [styles.pill, styles.slim] : undefined}>
      <Text maxFontSizeMultiplier={fit.maxFontSizeMultiplier} style={[styles.text, panel ? null : styles.halo, fit.style]}>{words}</Text>
    </View>
  </Piece>;
}

/** A match-end banner in one line, or in two when a long name reads larger that way. */
function Banner({ place, words, show, reduced, testID }: { place: HudPlacement; words: string; show: Showing; reduced: boolean; testID: string }) {
  const ems = emsOf(words),
    one = fitted(ems, place.width - 36, place.height - 8, 30),
    two = fitted(ems * 0.6, place.width - 36, (place.height - 8) / 2, 30),
    lines = two.style.fontSize > one.style.fontSize ? 2 : 1,
    fit = lines === 2 ? two : one;
  return <Piece place={place} testID={testID} show={show} reduced={reduced}>
    <View style={styles.banner}>
      <Text adjustsFontSizeToFit minimumFontScale={0.6} numberOfLines={lines} maxFontSizeMultiplier={fit.maxFontSizeMultiplier} style={[styles.bannerText, fit.style]}>{words}</Text>
    </View>
  </Piece>;
}

/**
 * The drawn HUD over the 3D beach (spec-beach-ball: "HUD (zero overlap with live-ball paths on every listed
 * viewport)"). It reads what the rules say through run.ts and decides nothing. Its only controls are Pause,
 * when the shared header is hidden, and Finish in solo Free Play; both stay outside the court. Everything
 * else lets touches through, so a touch on the court always reaches a paddle.
 */
export const BeachHud = memo(function BeachHud({ framing, drawn, mode, names, freePlay, ownPause, active, over, reduced, onPause, onFinish }: BeachHudProps) {
  const { layout, hud } = framing, { points, countBy, pops, ribbon, phew, banner } = drawn;
  // With no header to return to, a screen reader goes to this Pause when play comes back from a sheet.
  const pauseRef = useRef(null), wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current && ownPause) sendReaderTo(pauseRef.current);
    wasActive.current = active;
  }, [active, ownPause]);

  // The top bar keeps Finish's place free only in Free Play. A level centres its scores between Back and Pause.
  const left = hud.scores.seat0.x,
    right = freePlay || !hud.finish ? hud.scores.seat1.x + hud.scores.seat1.width : hud.finish.x + hud.finish.width;
  const inBar = (r: Rect): Rect => ({ x: left, y: r.y, width: right - left, height: r.height });
  const topBar = layout === 'top-bar';
  const count = countWords(countBy);
  const ribbons = topBar ? hud.matchPoint.map((r) => ({ ...inBar(r), rotation: r.rotation })) : hud.matchPoint;

  return <View pointerEvents="box-none" testID="beach-hud" style={styles.fill}>
    {topBar ? <ScoreLine place={inBar(hud.scores.seat0)} names={names} points={points}/> : <>
      <SeatScore place={hud.scores.seat1} seat={1} name={names[1]} points={points[1]} named={mode === 'solo'}/>
      <SeatScore place={hud.scores.seat0} seat={0} name={names[0]} points={points[0]} named={mode === 'solo'}/>
    </>}
    {/* In the top bar, Match point takes the subtitle's row for its 0.90 s and then gives it back. */}
    {count && !(topBar && ribbon) ? <CountLine place={topBar ? { ...inBar(hud.count), rotation: 0 } : hud.count} countBy={countBy} words={count} panel={mode === 'solo'}/> : null}
    {pops.map((p) => {
      const words = popWords(p.value), fit = fitted(emsOf(words), p.place.width, p.place.height, 60);
      return <Piece key={p.id} place={p.place} testID="beach-pop" show={p} reduced={reduced}>
        <Text maxFontSizeMultiplier={1} style={[styles.text, styles.shadow, fit.style, { color: TINT[p.scorer] }]}>{words}</Text>
      </Piece>;
    })}
    {phew ? <Piece place={{ ...phew, rotation: 0 }} testID="beach-phew">
      <Text maxFontSizeMultiplier={1} style={[styles.text, styles.shadow, fitted(emsOf(PHEW), phew.width, phew.height, 30).style]}>{PHEW}</Text>
    </Piece> : null}
    {ribbon ? ribbons.map((r, i) => {
      const long = r.rotation === 90 ? r.height : r.width, tall = r.rotation === 90 ? r.width : r.height,
        fit = fitted(emsOf(MATCH_POINT), long - 12, tall, 20);
      return <Piece key={i} place={r} testID="beach-ribbon" show={ribbon} reduced={reduced}>
        <View style={styles.ribbon}><Text maxFontSizeMultiplier={fit.maxFontSizeMultiplier} numberOfLines={1} style={[styles.ribbonText, fit.style]}>{MATCH_POINT}</Text></View>
      </Piece>;
    }) : null}
    {banner ? banner.places.map((r, i) => <Banner key={i} place={r} testID={`beach-banner-${i}`} show={banner} reduced={reduced} words={bannerWords(mode, i as Seat, banner.winner, names)}/>) : null}
    {ownPause ? <PressableScale testID="beach-pause" accessibilityRole="button" accessibilityLabel={PAUSE_LABEL} onPress={() => onPause?.()}
      style={[at(hud.pause), styles.pause]} {...{ ref: pauseRef }}>
      <Text maxFontSizeMultiplier={1.2} style={styles.pauseText} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">||</Text>
    </PressableScale> : null}
    {freePlay && hud.finish && !over ? <View pointerEvents="box-none" testID="beach-finish" style={at(hud.finish)}>
      <Button compact quiet label={FINISH} disabled={!active} onPress={onFinish} numberOfLines={1} maxFontSizeMultiplier={1.3}
        style={{ width: hud.finish.width, height: hud.finish.height, paddingHorizontal: 4, paddingVertical: 4 }}>{FINISH}</Button>
    </View> : null}
  </View>;
});

const styles: Record<string, ViewStyle & TextStyle> = {
  fill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  piece: { overflow: 'hidden' },
  inner: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  text: { color: CREAM, fontSize: 16, fontWeight: '900', flexShrink: 0, includeFontPadding: false },
  name: { flexShrink: 1 },
  middle: { textAlign: 'center' },
  slim: { paddingVertical: 0 },
  // Text with a shadow sets no line limit, because on the web a limit clips the shadow to the text's own box.
  shadow: { textShadowColor: 'rgba(16,47,57,.9)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  halo: { color: INK, textShadowColor: CREAM, textShadowRadius: 5, textShadowOffset: { width: 0, height: 0 } },
  pill: { maxWidth: '100%', backgroundColor: 'rgba(23,61,74,.72)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 13 },
  ribbon: { maxWidth: '100%', maxHeight: '100%', backgroundColor: '#FFD98A', paddingHorizontal: 6, borderRadius: 12 },
  ribbonText: { color: INK, fontWeight: '900', textAlign: 'center', includeFontPadding: false },
  banner: { maxWidth: '100%', maxHeight: '100%', backgroundColor: 'rgba(255,248,232,.94)', paddingHorizontal: 18, paddingVertical: 4, borderRadius: 20 },
  bannerText: { color: INK, fontWeight: '900', textAlign: 'center', includeFontPadding: false },
  pause: { borderRadius: 22, backgroundColor: 'rgba(23,61,74,.72)', alignItems: 'center', justifyContent: 'center' },
  pauseText: { color: CREAM, fontSize: 18, fontWeight: '900' },
};
