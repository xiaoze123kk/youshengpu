import fs from 'node:fs/promises';
import {model,midi,Settings} from '@coderline/alphatab';
import {readYopuScore} from '../src/sources/yopu/score.ts';
import {readYopuPackage} from '../src/sources/yopu/package.ts';
import {convertYopuScore} from '../src/engine/alphatab/yopu.ts';

const root='artifacts/private-samples';
const names=(await fs.readdir(root)).filter(n=>/^[A-Za-z0-9]{8}\.yopu\.json$/.test(n));
if(!names.length)throw new Error('没有已下载的私有有谱么数据包');
const results=[];
for(const name of names){
 const entry={file:name};
 try{
  const pack=readYopuPackage(new Uint8Array(await fs.readFile(`${root}/${name}`)));
  const source=readYopuScore(pack.bytes),score=convertYopuScore(source,pack.title);
  const staff=score.tracks[0].staves[0],beats=staff.bars.flatMap(b=>b.voices).flatMap(v=>v.beats),notes=beats.flatMap(b=>b.notes);
  const file=new midi.MidiFile(),generator=new midi.MidiFileGenerator(score,new Settings(),new midi.AlphaSynthMidiFileHandler(file));generator.generate();
  const events=file.tracks.flatMap(t=>t.events);
  Object.assign(entry,{id:pack.id,title:pack.title,bars:score.masterBars.length,notes:notes.length,chordOccurrences:beats.filter(b=>b.chordId!==null).length,midiNoteEvents:events.filter(e=>e instanceof midi.NoteOnEvent).length,midiTicks:Math.max(...events.map(e=>e.tick)),ok:true});
  try{
   const reference=JSON.parse(await fs.readFile(`${root}/${pack.id}-reference.json`,'utf8'));
   const ref=reference.tracks.flatMap(t=>t.staves).find(s=>s.p===1&&s.tuning.length===6);
   const refBeats=ref.bars.flatMap(b=>b.voices).flatMap(v=>v.beats),refNotes=refBeats.flatMap(b=>b.notes);
   const mismatch=[];
   if(refNotes.length!==notes.length||refBeats.length!==beats.length)throw new Error('音符/节拍数量不一致');
   // Engines assign stolen grace duration to different beat objects. Compare the complete
   // voice timeline, plus each ordinary beat outside a grace group, rather than display ticks.
   beats.forEach((b,i)=>{if(!refBeats[i].q_&&!refBeats[i-1]?.q_&&b.playbackDuration!==refBeats[i].US)mismatch.push({kind:'duration',bar:b.voice.bar.index,beat:b.index,actual:b.playbackDuration,expected:refBeats[i].US});});
   staff.bars.forEach((bar,bi)=>bar.voices.forEach((voice,vi)=>{
    const actual=voice.beats.reduce((sum,b)=>sum+b.playbackDuration,0),expected=ref.bars[bi].voices[vi].beats.reduce((sum,b)=>sum+b.US,0);
    if(actual!==expected)mismatch.push({kind:'voice-duration',bar:bi,voice:vi,actual,expected});
   }));
   notes.forEach((n,i)=>{if(n.realValue!==refNotes[i].pitch)mismatch.push({kind:'pitch',bar:n.beat.voice.bar.index,actual:n.realValue,expected:refNotes[i].pitch,harmonic:refNotes[i].my});});
   entry.referenceMismatches=mismatch.length;entry.examples=mismatch.slice(0,6);entry.ok=mismatch.length===0;
  }catch(e){if(e.code!=='ENOENT')throw e;entry.reference='not available';}
 }catch(e){entry.ok=false;entry.error=e.message;}
 results.push(entry);
}
await fs.writeFile('artifacts/yopu-conversion-results.json',JSON.stringify(results,null,2));
console.log(JSON.stringify({total:results.length,passed:results.filter(r=>r.ok).length,failed:results.filter(r=>!r.ok)},null,2));
if(results.some(r=>!r.ok))process.exitCode=1;
