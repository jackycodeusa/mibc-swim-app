/**
 * A signature made from a typed name, for people who can't draw one with a
 * finger or a mouse. It gives the same thing a drawn signature does: SVG path
 * data in a 300 x 120 box, so it is saved and shown exactly like one.
 *
 * Each letter is a few straight strokes on a grid 4 wide and 6 tall, written
 * as "x y" digit pairs: "06 20 46" is a line from 0,6 to 2,0 to 4,6.
 */
const STROKES: Record<string, string[]> = {
  A: ['06 20 46', '14 34'],
  B: ['06 00 30 41 42 33 03', '33 44 45 36 06'],
  C: ['41 30 10 01 05 16 36 45'],
  D: ['00 06 26 44 42 20 00'],
  E: ['40 00 06 46', '03 33'],
  F: ['40 00 06', '03 33'],
  G: ['41 30 10 01 05 16 36 45 43 23'],
  H: ['00 06', '40 46', '03 43'],
  I: ['20 26'],
  J: ['30 35 26 16 05'],
  K: ['00 06', '40 03 46'],
  L: ['00 06 46'],
  M: ['06 00 23 40 46'],
  N: ['06 00 46 40'],
  O: ['10 30 41 45 36 16 05 01 10'],
  P: ['06 00 30 41 42 33 03'],
  Q: ['10 30 41 45 36 16 05 01 10', '24 46'],
  R: ['06 00 30 41 42 33 03', '23 46'],
  S: ['41 30 10 01 02 13 33 44 45 36 16 05'],
  T: ['00 40', '20 26'],
  U: ['00 05 16 36 45 40'],
  V: ['00 26 40'],
  W: ['00 16 23 36 40'],
  X: ['00 46', '40 06'],
  Y: ['00 23 40', '23 26'],
  Z: ['00 40 06 46'],
  '-': ['13 33'],
  "'": ['20 22'],
};
const ADVANCE = 5.4;
const LEFT = 16;
const WIDTH = 268;
/** Where letters stand: the pad's own line. */
const BASE = 90;
const MAX_SCALE = 9;
const SLANT = 0.18;

export function typedSignature(name: string): string {
  const plain = name.normalize('NFD').replace(/\p{M}/gu, '').replace(/[‘’]/g, "'").toUpperCase();
  const known = [...plain.trim()].filter((c) => c === ' ' || STROKES[c]).join('').trim();
  if (!name.trim()) return '';
  // A name in another alphabet is signed with an X. The name itself is printed under it.
  const letters = known || 'X';
  const scale = Math.min(MAX_SCALE, WIDTH / (letters.length * ADVANCE));
  const parts: string[] = [];
  [...letters].forEach((c, i) => {
    for (const stroke of STROKES[c] ?? []) {
      const points = stroke.split(' ').map((p) => {
        const up = 6 - Number(p[1]);
        const x = LEFT + (i * ADVANCE + Number(p[0]) + up * SLANT) * scale;
        return `${x.toFixed(1)} ${(BASE - up * scale).toFixed(1)}`;
      });
      parts.push(`M ${points[0]} L ${points.slice(1).join(' L ')}`);
    }
  });
  return parts.join(' ');
}
