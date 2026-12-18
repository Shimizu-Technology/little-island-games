/**
 * Where each sparkle of a burst is, a given time after it started (spec: "Hit, capture, armor, Crown and
 * player-hit feedback"). Pure and allocation-free: the grove asks once per burst per frame and draws what
 * it is told. Offsets are on screen, in logical units from the burst's own point, so a piece drawn at the
 * burst's altitude lands exactly where it is meant to (see view.ts). Under Reduce Motion the grove draws
 * no bursts at all: the spec removes sparkle bursts and confetti, and keeps the flash.
 */
import { hash01 } from './pieces';

/**
 * hit: the soft sparkle on every hit. ring: a net's radial leaf-and-star ring. confetti: the Crown's golden
 * net-confetti and palm blossoms. catch-twin and catch-repair: the catch sparkle at the Islander. rustle: leaf
 * bits off a leaf shield as a beetle bounces off it.
 */
export type BurstKind = 'hit' | 'ring' | 'confetti' | 'catch-twin' | 'catch-repair' | 'rustle';
/** star: a gold sparkle star. white: a white one. leaf: a little palm leaf. gold and net: confetti scraps. blossom: a palm blossom. */
export type BurstPiece = 'star' | 'white' | 'leaf' | 'gold' | 'net' | 'blossom';

/** How long each burst lasts (s). The net ring is the spec's 0.35 s and the Crown's celebration its 1.2 s. */
export const BURST_SECONDS: Readonly<Record<BurstKind, number>> = { hit: .25, ring: .35, confetti: 1.2, 'catch-twin': .45, 'catch-repair': .45, rustle: .35 };
/** The most pieces any one burst draws. */
export const BURST_PIECES: Readonly<Record<BurstKind, number>> = { hit: 5, ring: 10, confetti: 32, 'catch-twin': 8, 'catch-repair': 8, rustle: 3 };

/** One piece of a burst: its kind, where it is from the burst's point (u), its size (u) and its turn (rad). */
export type BurstParticle = { piece: BurstPiece; dx: number; dy: number; size: number; spin: number };

const easeOut = (u: number) => 1 - (1 - u) * (1 - u);
/** Pops in at 40% size on its first frame, is full size within a tenth of the burst, and shrinks away over its last third. */
const life = (u: number) => Math.min(1, .4 + 6 * u, (1 - u) / .33);

/**
 * Piece `i` of a burst `t` seconds after it started, written into `out`; false once the burst is over or for
 * a piece it does not have. `seed` keeps two bursts from looking the same.
 */
export function burstParticle(kind: BurstKind, t: number, i: number, seed: number, out: BurstParticle): boolean {
  const total = BURST_SECONDS[kind];
  if (!(t >= 0) || t >= total || i < 0 || i >= BURST_PIECES[kind]) return false;
  const u = t / total, r0 = hash01(seed * 31 + i * 7 + 1), r1 = hash01(seed * 17 + i * 13 + 5);
  switch (kind) {
    case 'hit': {
      // Five small stars puff out a little way and fade: soft, never a blast.
      const a = (i / 5) * Math.PI * 2 + seed, r = 7 + 15 * easeOut(u);
      return set(out, i % 2 ? 'white' : 'star', Math.cos(a) * r, Math.sin(a) * r, 3.4 * life(u), u * 3);
    }
    case 'ring': {
      // Ten pieces, leaf and star in turn, spread out evenly in a ring that opens to 36 u.
      const a = (i / 10) * Math.PI * 2 + seed * .3, r = 12 + 24 * easeOut(u);
      return set(out, i % 2 ? 'star' : 'leaf', Math.cos(a) * r, Math.sin(a) * r, (i % 2 ? 4.2 : 5.2) * life(u), i % 2 ? u * 4 : a);
    }
    case 'confetti': {
      // Thirty-two pieces burst up and out, slow down in the air and drift gently down: gold and cream net
      // scraps, and every fourth a palm blossom.
      const a = (i / 32) * Math.PI * 2 + r0 * .5, speed = 90 + 80 * r1, drag = (1 - Math.exp(-3 * t)) / 3;
      const dx = Math.cos(a) * speed * drag, dy = (Math.sin(a) * speed - 55) * drag + 38 * t * t;
      const piece: BurstPiece = i % 4 === 3 ? 'blossom' : i % 2 ? 'net' : 'gold';
      return set(out, piece, dx, dy, (piece === 'blossom' ? 5.5 : 5) * life(u), piece === 'blossom' ? t * 2 : t * (4 + 6 * r0));
    }
    case 'catch-twin':
    case 'catch-repair': {
      // A ring of eight round the Islander that opens and rises: gold stars for Twin Toss, leaves and stars
      // for Leaf Repair.
      const a = (i / 8) * Math.PI * 2, r = 14 + 26 * easeOut(u);
      const piece: BurstPiece = kind === 'catch-twin' ? 'star' : i % 2 ? 'star' : 'leaf';
      return set(out, piece, Math.cos(a) * r, Math.sin(a) * r * .6 - 18 * u, 4.6 * life(u), piece === 'leaf' ? a : u * 5);
    }
    case 'rustle': {
      // Three leaf bits flutter up off the top of the shield.
      const dx = (i - 1) * 16 + Math.sin(t * 14 + i * 2) * 4, dy = -8 - 30 * easeOut(u);
      return set(out, 'leaf', dx, dy, 4 * life(u), Math.sin(t * 10 + i) * .8);
    }
  }
}

function set(out: BurstParticle, piece: BurstPiece, dx: number, dy: number, size: number, spin: number) {
  out.piece = piece;
  out.dx = dx;
  out.dy = dy;
  out.size = Math.max(0, size);
  out.spin = spin;
  return true;
}

/** Cartoon dizzy stars: how many circle a dizzy head, and how fast (rad/s). Still under Reduce Motion. */
export const DIZZY_STARS = 3;
export const DIZZY_SPIN = 6;
/** Where dizzy star `i` sits on its little orbit (u across, u up the screen): fixed angles under Reduce Motion. */
export function dizzyAt(i: number, clock: number, reducedMotion: boolean, radius: number, out: { x: number; y: number }) {
  const a = (i / DIZZY_STARS) * Math.PI * 2 + (reducedMotion ? 0 : clock * DIZZY_SPIN);
  out.x = Math.cos(a) * radius;
  out.y = Math.sin(a) * radius * .35;
  return out;
}
