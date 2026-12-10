/** Match the exact fret on this string in the active source fingering, not pitch classes. */
export function getTabSymbol(fret:number,chordFret:number|undefined):string {
  return fret>=0&&fret===chordFret?'X':String(fret);
}
