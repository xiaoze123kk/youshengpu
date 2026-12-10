export const BARS = 32;
export const STEPS_PER_BAR = 8;
export const BARS_PER_PAGE = 8;
export const STEPS_PER_PAGE = BARS_PER_PAGE * STEPS_PER_BAR;
export const TOTAL_STEPS = BARS * STEPS_PER_BAR;
export const BASE_BPM = 80;
export const STEP_SECONDS = 60 / BASE_BPM / 2;
export const DURATION = TOTAL_STEPS * STEP_SECONDS;
export const clampStep = step => Number.isFinite(step) ? Math.min(TOTAL_STEPS - 1, Math.max(0, Math.floor(step))) : 0;
export const getPage = (step, stepsPerPage = STEPS_PER_PAGE) => Math.floor(clampStep(step) / stepsPerPage);
export function getVisiblePages(page, count, total = 4) {
  const first = Math.floor(page / count) * count;
  return Array.from({ length: Math.min(count, total - first) }, (_, i) => first + i);
}
export const movePage = (page, direction, count, total = 4) => Math.max(0, Math.min(Math.floor((total - 1) / count) * count, Math.floor(page / count) * count + direction * count));
export function getLayout(width, height, mode, device = 'windows') {
  if (mode === 'single' || width < 680) return 1;
  if (mode === 'auto' && device === 'tablet' && height > width) return 1;
  return 2;
}
export const formatTime = seconds => `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

const shapes = [
  { name: 'Cmaj7', notes: [[5,3],[2,0],[1,0],[0,0],[3,2],[2,0],[1,0],[0,3]] },
  { name: 'Am7', notes: [[4,0],[2,0],[1,1],[0,0],[3,2],[2,0],[1,1],[0,3]] },
  { name: 'Fmaj7', notes: [[5,1],[2,2],[1,1],[0,0],[3,3],[2,2],[1,1],[0,0]] },
  { name: 'G', notes: [[5,3],[2,0],[1,0],[0,3],[3,0],[2,0],[1,3],[0,2]] },
];
export const bars = Array.from({length:BARS}, (_, index) => ({
  ...shapes[index % 4], index,
  notes: shapes[index % 4].notes.map(([string, fret], i) => ({string, fret: index >= 16 && i % 3 === 1 ? fret + 2 : fret})),
}));
export function noteAt(step) {
  const safe = clampStep(step);
  const note = bars[Math.floor(safe / 8)].notes[safe % 8];
  return [64,59,55,50,45,40][note.string] + note.fret;
}
