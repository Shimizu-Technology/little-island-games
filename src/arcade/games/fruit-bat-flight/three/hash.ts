/** Small helpers the forest and its raised layer share: placement hashes (neither uses Math.random) and the dev flag. */

/** True in development builds and tests: pools warn once when they overflow. */
export const IS_DEV =
  (typeof __DEV__ !== 'undefined' && __DEV__) ||
  (typeof process !== 'undefined' && process.env?.NODE_ENV !== undefined && process.env.NODE_ENV !== 'production');

/** Deterministic unsigned integer hash for scenery placement. */
export function hashInt(n: number): number {
  let x = (n | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return (x ^ (x >>> 16)) >>> 0;
}

/** The same hash as a fraction, 0 up to 1. */
export const hash01 = (n: number): number => hashInt(n) / 0x100000000;

/** `a` modulo `m`, never negative. */
export function positiveMod(a: number, m: number): number {
  return ((a % m) + m) % m;
}
