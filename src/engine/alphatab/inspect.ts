import { importer, type model } from '@coderline/alphatab';

export interface ScoreSummary {
  title: string;
  barCount: number;
  noteCount: number;
  tempo: number;
  tracks: { index: number; name: string; tuning: number[] }[];
}

export function inspectGuitarPro(bytes: Uint8Array, filename: string) {
  if (!/\.(gp3|gp4|gp5|gpx|gp)$/i.test(filename)) throw new Error('首版仅验证 Guitar Pro 曲谱（gp3/gp4/gp5/gpx/gp）');
  if (!bytes.length) throw new Error('文件为空');
  let score: model.Score;
  try { score = importer.ScoreLoader.loadScoreFromBytes(bytes); }
  catch { throw new Error('曲谱解析失败：文件损坏或不是受支持的 Guitar Pro 曲谱'); }
  return inspectScore(score,filename);
}

export function inspectScore(score:model.Score,filename:string){
  const tracks = score.tracks.filter(track => track.staves.some(staff => staff.tuning.length === 6 && !staff.isPercussion));
  if (!tracks.length) throw new Error('曲谱没有可用的六弦吉他轨');
  const selectedTrack = tracks[0].index;
  const summary: ScoreSummary = {
    title: score.title || filename,
    barCount: score.masterBars.length,
    tempo: score.tempo,
    noteCount: tracks.flatMap(t=>t.staves).flatMap(s=>s.bars).flatMap(b=>b.voices).flatMap(v=>v.beats).reduce((count,b)=>count+b.notes.length,0),
    tracks: tracks.map(track=>({ index:track.index, name:track.name, tuning:[...track.staves.find(s=>s.tuning.length===6)!.tuning] })),
  };
  return { score, summary, selectedTrack };
}
