// 从六弦（低音 E）到一弦（高音 E）；null 表示不弹，0 表示空弦。
const fingerings = {
  Cmaj7: [null, 3, 2, 0, 0, 0],
  Am7: [null, 0, 2, 0, 1, 0],
  Fmaj7: [null, null, 3, 2, 1, 0],
  G: [3, 2, 0, 0, 0, 3],
};

export function getChordDiagram(name) {
  if (!Object.hasOwn(fingerings, name)) return null;
  return {
    name,
    strings: fingerings[name].map((fret, index) => ({
      fret,
      x: -20 + index * 8,
      state: fret === null ? 'muted' : fret === 0 ? 'open' : 'fretted',
      y: fret > 0 ? 22 + (fret - .5) * 10 : 12,
    })),
  };
}
