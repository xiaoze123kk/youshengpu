import {model,Settings} from '@coderline/alphatab';
import type {Fields,YopuScore,YopuBeat,YopuNote,YopuStaff} from '../../sources/yopu/score';

const n=(f:Fields,k:string)=>f[k] as number;
const text=(f:Fields,k:string)=>f[k] as string|null;
const has=(f:Fields,bit:number)=>(n(f,'flags')&bit)!==0;
const duration=(v:number):model.Duration=>v<=8?2**(8-v):v===9?-2:-4;
const fail=(message:string)=>new Error(`有谱么转换失败：${message}`);

/** A single six-string tab staff is the v1 playback scope. All original tracks stay in the source package. */
export function convertYopuScore(source:YopuScore,title:string):model.Score {
  const selected=source.tracks.flatMap(track=>track.staves.map(staff=>({track,staff}))).find(({staff})=>n(staff.fields,'type')===1&&staff.tuning.length===6);
  if(!selected)throw fail('没有可播放的六弦吉他轨');
  const {track:originalTrack,staff:original}=selected;
  if(original.bars.length!==source.masterBars.length)throw fail('吉他轨与总谱小节数量不一致');
  if(original.tuning.some(v=>!Number.isInteger(v)||v<0||v>127))throw fail('调弦数据无效');
  const score=new model.Score();score.title=title;score.artist=text(source.fields,'artist')||'';
  score.stylesheet.globalDisplayChordDiagramsInScore=true;
  score.stylesheet.globalDisplayChordDiagramsOnTop=false;
  let tempo=n(source.fields,'tempo');if(tempo<=0||tempo>1000)throw fail('速度无效');
  for(const [index,bar] of source.masterBars.entries()){
    const m=new model.MasterBar(),f=bar.fields;
    m.timeSignatureNumerator=n(f,'numerator');m.timeSignatureDenominator=n(f,'denominator');
    if(!Number.isInteger(m.timeSignatureNumerator)||m.timeSignatureNumerator<1||m.timeSignatureNumerator>64||![1,2,4,8,16,32,64].includes(m.timeSignatureDenominator))throw fail('拍号无效');
    m.isRepeatStart=has(f,1);m.isAnacrusis=has(f,4);m.isDoubleBar=has(f,2);m.isFreeTime=has(f,8);
    m.repeatCount=n(f,'repeatCount');m.alternateEndings=n(f,'alternateEndings');m.tripletFeel=n(f,'tripletFeel');
    if(!Number.isInteger(m.repeatCount)||m.repeatCount<0||m.repeatCount>32||!Number.isInteger(m.alternateEndings)||m.alternateEndings<0||m.alternateEndings>255)throw fail('反复标记无效');
    if(bar.section){const section=new model.Section();section.marker=text(bar.section,'marker')||'';section.text=text(bar.section,'text')||'';m.section=section;}
    for(const a of bar.automations.filter(a=>n(a,'type')===0)){
      const value=n(a,'value'),ratio=n(a,'ratio');if(value<=0||value>1000||ratio<0||ratio>1)throw fail('变速数据无效');
      m.tempoAutomations.push(model.Automation.buildTempoAutomation(has(a,1),ratio,value,2));
    }
    if(index===0&&!m.tempoAutomations.some(a=>a.ratioPosition===0))m.tempoAutomations.unshift(model.Automation.buildTempoAutomation(false,0,tempo,2));
    score.addMasterBar(m);
  }
  const track=new model.Track();track.name=text(originalTrack.fields,'name')||'吉他';track.shortName='吉他';
  track.playbackInfo.program=n(originalTrack.fields,'program');track.playbackInfo.primaryChannel=0;track.playbackInfo.secondaryChannel=1;
  // Only the selected guitar is synthesized; excluded vocal/drum tracks are never silently mixed in.
  score.addTrack(track);
  const staff=new model.Staff();staff.stringTuning.tunings=[...original.tuning].reverse();staff.capo=n(original.fields,'capo');
  // Some downloaded scores encode a down-tuned arrangement as capo=-1; do not clamp its pitch to zero.
  if(!Number.isInteger(staff.capo)||staff.capo< -1||staff.capo>24)throw fail('变调参数无效');
  staff.transpositionPitch=-n(original.fields,'transposition');staff.displayTranspositionPitch=-n(original.fields,'displayTransposition');
  staff.showStandardNotation=false;staff.showTablature=true;track.addStaff(staff);
  for(const [index,chord] of original.chords.entries()){
    const c=new model.Chord();c.name=text(chord.fields,'name')||'';c.firstFret=n(chord.fields,'firstFret');c.strings=chord.strings.map(s=>n(s,'fret'));c.barreFrets=[...chord.barres];
    c.showName=true;c.showDiagram=c.strings.length===6;c.showFingering=false;
    staff.addChord(String(index),c);
  }
  let notes=0;
  for(const [index,bar] of original.bars.entries()){
    const b=new model.Bar();b.clef=n(bar.fields,'clef');b.clefOttava=n(bar.fields,'octave');b.simileMark=n(bar.fields,'simile');
    b.keySignature=n(source.masterBars[index].fields,'key');b.keySignatureType=n(source.masterBars[index].fields,'keyType');staff.addBar(b);
    if(!bar.voices.length)throw fail('小节缺少声部');
    for(const voice of bar.voices){
      const v=new model.Voice();b.addVoice(v);
      if(!voice.beats.length)throw fail('声部缺少节奏');
      for(const beat of voice.beats){
        const e=convertBeat(beat);v.addBeat(e);
        const chord=beat.fields.chord;
        if(chord!==null){if(!Number.isInteger(chord)||!staff.hasChord(String(chord)))throw fail('和弦引用不存在');e.chordId=String(chord);}
        for(const note of beat.notes){e.addNote(convertNote(note));notes++;}
      }
    }
  }
  if(!notes)throw fail('吉他轨没有音符，不能按谱播放');
  score.finish(new Settings());applyYopuLyrics(source,original,staff);return score;
}

function convertBeat(source:YopuBeat):model.Beat {
  const f=source.fields,b=new model.Beat();b.duration=duration(n(f,'duration'));b.dots=n(f,'dots');
  b.tupletNumerator=n(f,'tupletNumerator');b.tupletDenominator=n(f,'tupletDenominator');
  if(b.dots<0||b.dots>2||((b.tupletNumerator>0||b.tupletDenominator>0)&&!(b.tupletNumerator>0&&b.tupletDenominator>0&&b.tupletNumerator<=64&&b.tupletDenominator<=64)))throw fail('附点或连音数据无效');
  b.isEmpty=has(f,512);b.ottava=n(f,'octave');b.text=text(f,'text');b.dynamics=n(f,'dynamics');
  b.graceType=n(f,'grace');b.pickStroke=n(f,'pick');b.brushType=n(f,'brush');b.brushDuration=n(f,'brushDuration');
  b.vibrato=n(f,'vibrato');b.crescendo=n(f,'crescendo');b.lyrics=source.lyrics.map(l=>text(l,'text')||'');
  b.whammyBarType=n(f,'whammyType');b.whammyStyle=n(f,'bendStyle');
  for(const point of source.whammy)b.addWhammyBarPoint(new model.BendPoint(n(point,'offset'),n(point,'value')));
  for(const a of source.automations){const auto=new model.Automation();auto.type=n(a,'type');auto.value=n(a,'value');auto.ratioPosition=n(a,'ratio');auto.isLinear=has(a,1);b.automations.push(auto);}
  return b;
}

function convertNote(source:YopuNote,virtual=false):model.Note {
  const f=source.fields,note=new model.Note();const string=n(f,'string'),fret=n(f,'fret');
  if(!Number.isInteger(string)||string<0||string>5||!Number.isInteger(fret)||(virtual?Math.abs(fret)>127:fret< -1||fret>36||(fret===-1&&!has(f,32))))throw fail('音符弦号或品位无效');
  note.string=string+1;note.fret=fret;note.octave=n(f,'octave');note.tone=n(f,'tone');
  note.accentuated=n(f,'accent');note.harmonicType=n(f,'harmonicType');note.harmonicValue=n(f,'harmonicValue');
  note.bendType=n(f,'bendType');note.bendStyle=n(f,'bendStyle');note.slideInType=n(f,'slideIn');note.slideOutType=n(f,'slideOut');
  note.vibrato=n(f,'vibrato');note.leftHandFinger=n(f,'leftFinger');note.rightHandFinger=n(f,'rightFinger');
  note.durationPercent=n(f,'durationPercent');note.isVisible=!has(f,8);note.isTieDestination=has(f,32);
  note.isHammerPullOrigin=has(f,256);note.isGhost=has(f,64);note.isDead=has(f,2);note.isStaccato=has(f,1);
  note.isLetRing=has(f,16);note.isPalmMute=has(f,1024);note.isLeftHandTapped=has(f,2048);
  for(const p of source.bends)note.addBendPoint(new model.BendPoint(n(p,'offset'),n(p,'value')));
  return note;
}

const hasLyrics=(beat:YopuBeat)=>beat.lyrics.some(line=>typeof line.text==='string'&&line.text.trim().length>0);

/** Reuse the engine's duration arithmetic, including rests, dots and tuplets.
 * Grace notes consume no written time. Lyrics use written positions so that
 * stolen grace time and repeat playback never move words to a different bar.
 */
function writtenDuration(beat:YopuBeat,barTicks:number,onlyBeat:boolean):number {
 const f=beat.fields;if(f.grace!==0)return 0;
 if(onlyBeat&&f.duration===8&&beat.notes.length===0)return barTicks;
 const value=f.duration as number;
 const rhythm=new model.Beat();rhythm.duration=value<=8?2**(8-value):value===9?-2:-4;
 rhythm.dots=f.dots as number;rhythm.tupletNumerator=f.tupletNumerator as number;rhythm.tupletDenominator=f.tupletDenominator as number;
 // A detached timing probe, never attached to the playable score. The note
 // bypasses alphaTab's full-bar-rest lookup, handled explicitly above.
 rhythm.addNote(new model.Note());rhythm.updateDurations();return rhythm.displayDuration;
}

/** The source often stores words on a separate vocal staff. Copy only words
 * onto the guitar's existing rhythm; never add vocal notes, tracks or MIDI.
 * When several syllables fall inside one guitar beat, keep them in order on
 * that beat and let alphaTab measure their width and reserve the lyric band.
 */
function applyYopuLyrics(source:YopuScore,selected:YopuStaff,target:model.Staff):void {
 if(selected.bars.some(bar=>bar.voices.some(voice=>voice.beats.some(hasLyrics))))return;
 const lyricStaff=source.tracks.flatMap(track=>track.staves).find(staff=>staff!==selected&&staff.bars.length===target.bars.length&&staff.bars.some(bar=>bar.voices.some(voice=>voice.beats.some(hasLyrics))));
 if(!lyricStaff)return;
 // One source voice owns a lyric line. Do not duplicate it from harmony voices.
 const voiceIndex=lyricStaff.bars.flatMap(bar=>bar.voices.map((voice,index)=>voice.beats.some(hasLyrics)?index:Infinity)).reduce((a,b)=>Math.min(a,b),Infinity);
 for(const [index,bar] of target.bars.entries()){
  const sourceVoice=lyricStaff.bars[index].voices[voiceIndex];if(!sourceVoice)continue;
  const beats=bar.voices[0].beats.filter(beat=>beat.graceType===0);if(!beats.length)continue;
  let tick=0,position=0;
  for(const lyricBeat of sourceVoice.beats){
   while(position+1<beats.length&&beats[position+1].displayStart<=tick)position++;
   if(hasLyrics(lyricBeat)){
    const targetLines=beats[position].lyrics!;
    lyricBeat.lyrics.forEach((line,lineIndex)=>{
     const text=typeof line.text==='string'?line.text:'';
     const previous=targetLines[lineIndex]??'';
     targetLines[lineIndex]=previous&&text?`${previous} ${text}`:previous||text;
    });
   }
   tick+=writtenDuration(lyricBeat,bar.masterBar.calculateDuration(false),sourceVoice.beats.length===1);
  }
 }
}

/** Keep the vocal rhythm as its own display staff. Projecting it onto guitar
 * beats loses syllable timing and cannot represent the numbered melody.
 * This score is never passed to the synthesizer or stored in place of source. */
export function createYopuDisplayScore(source:YopuScore,playback:model.Score):model.Score|undefined {
 const guitar=source.tracks.flatMap(t=>t.staves).find(s=>s.fields.type===1&&s.tuning.length===6)!;
 if(guitar.bars.some(b=>b.voices.some(v=>v.beats.some(hasLyrics))))return;
 const vocal=source.tracks.flatMap(t=>t.staves).find(s=>s!==guitar&&s.fields.type!==3&&s.bars.length===playback.masterBars.length&&s.bars.some(b=>b.voices.some(v=>v.beats.some(hasLyrics))));
 if(!vocal)return;
 const voiceIndex=vocal.bars.flatMap(b=>b.voices.map((v,i)=>v.beats.some(hasLyrics)?i:Infinity)).reduce((a,b)=>Math.min(a,b),Infinity);
 if(!vocal.bars.some(b=>b.voices[voiceIndex]?.beats.some(b=>b.notes.length>0)))return;
 // The engine JSON round-trip preserves IDs and all guitar notation. Renderer
 // mutations and vocal duration calculations cannot affect the playback score.
 const display=model.JsonConverter.jsObjectToScore(model.JsonConverter.scoreToJsObject(playback));
 display.stylesheet.bracketExtendMode=model.BracketExtendMode.NoBrackets;
 for(const staff of display.tracks[0].staves)for(const bar of staff.bars)for(const voice of bar.voices)for(const beat of voice.beats)beat.lyrics=[];
 const staff=new model.Staff();staff.showStandardNotation=false;staff.showTablature=false;staff.showNumbered=true;
 staff.stringTuning.tunings=[...vocal.tuning].reverse();staff.capo=n(vocal.fields,'capo');
 staff.transpositionPitch=-n(vocal.fields,'transposition');staff.displayTranspositionPitch=-n(vocal.fields,'displayTransposition');
 // Yopu's string-based vocal staff uses guitar's octave convention. Written
 // melody sits one octave above sounding pitch; keep this display-only.
 if(vocal.tuning.length)staff.displayTranspositionPitch-=12;
 display.tracks[0].addStaff(staff);
 for(const [index,sourceBar] of vocal.bars.entries()){
  const bar=new model.Bar();bar.keySignature=n(source.masterBars[index].fields,'key');bar.keySignatureType=n(source.masterBars[index].fields,'keyType');
  bar.clef=n(sourceBar.fields,'clef');bar.clefOttava=n(sourceBar.fields,'octave');staff.addBar(bar);
  const voice=new model.Voice();bar.addVoice(voice);
  const sourceVoice=sourceBar.voices[voiceIndex];
  if(!sourceVoice){const empty=new model.Beat();empty.isEmpty=true;empty.duration=model.Duration.Whole;voice.addBeat(empty);continue;}
  for(const sourceBeat of sourceVoice.beats){
   const beat=convertBeat(sourceBeat);voice.addBeat(beat);
   for(const sourceNote of sourceBeat.notes){
    const fields=sourceNote.fields;
    if(n(fields,'string')>=0&&vocal.tuning.length){beat.addNote(convertNote(sourceNote,true));}
    else {
     const note=new model.Note();note.octave=n(fields,'octave');note.tone=n(fields,'tone');note.isTieDestination=has(fields,32);note.isVisible=!has(fields,8);note.accidentalMode=n(fields,'accidental');beat.addNote(note);
    }
   }
  }
 }
 display.finish(new Settings());
 // Empty lyric slots after a syllable are its melisma. Native numbered
 // notation draws these display-only arcs alongside explicit source ties.
 let origin:model.Note|null=null,end:model.Note|null=null;
 const flush=()=>{
  if(origin&&end&&origin!==end&&!origin.effectSlurDestination&&!end.effectSlurOrigin){origin.effectSlurDestination=end;end.effectSlurOrigin=origin;}
  origin=end=null;
 };
 for(const bar of staff.bars)for(const beat of bar.voices[0].beats){
  const note=beat.notes[0];
  if(!note||beat.lyrics?.some(line=>line.trim())||note.isTieDestination)flush();
  if(!note)continue;
  if(beat.lyrics?.some(line=>line.trim()))origin=note;
  if(origin)end=note;
 }
 flush();return display;
}
