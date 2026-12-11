import type {model} from '@coderline/alphatab';
import {buildChordNoteLabels} from './chord-labels';

interface NoteGlyph {note:model.Note;isEmpty:boolean;}
interface BrushGlyph {x:number;y:number;width:number;_beat?:model.Beat;_noteVibratoGlyph?:{width:number;_repeatOffsetX:number};paint(cx:number,cy:number,canvas:unknown):void;}
interface StemCanvas {fillRect(x:number,y:number,width:number,height:number):void;}
interface BeatGlyph {
 beat:model.Beat;preNotes?:{x:number;glyphs:BrushGlyph[]|null}|null;
 onNotes:{x:number;stemX:number;noteNumbers?:{noteGlyphs:NoteGlyph[]}|null};
}
interface TabRenderer {
 bar:model.Bar;resources:{smuflFontFamilyName:string};smuflMetrics:{stemThickness:number;glyphWidths:Map<number,number>;musicFontSize:number};voiceContainer:{beatGlyphs:BeatGlyph[][]};
 getNoteY(note:model.Note,position:number):number;
 paintBeamingStem(beat:model.Beat,cy:number,x:number,top:number,bottom:number,canvas:StemCanvas):void;
 _buildGapCache():void;paint(cx:number,cy:number,canvas:unknown):void;
}
interface Factory {staffId:string;create(...args:unknown[]):TabRenderer;}
const configured=new WeakSet<object>();
let waveMeasurement:CanvasRenderingContext2D|null=null;
export function measureStrumWaveWidth(font:string,text:string):number {
 waveMeasurement??=document.createElement('canvas').getContext('2d');
 if(!waveMeasurement)throw new Error('无法测量琶音波浪字体');
 waveMeasurement.font=font;
 const bounds=waveMeasurement.measureText(text);return Math.max(bounds.width,bounds.actualBoundingBoxRight);
}

/** alphaTab 1.9 reserves line gaps for the original fret text and places brush
 * glyphs before that text. Keep the note geometry/MIDI and native wave glyph,
 * but omit gaps for hidden labels and align the arrow with a separate rhythm stem.
 * All adjustments are in engine coordinates, before its scale transform.
 */
export function configureStrumRendering(environment:unknown,measureWidth=measureStrumWaveWidth):void {
 const factory=(environment as {defaultRenderers?:Factory[]}).defaultRenderers?.find(f=>f.staffId==='tab');
 if(!factory?.create)throw new Error('当前乐谱引擎不支持已验证的扫弦排版结构');
 if(configured.has(factory))return;
 const create=factory.create;
 const scores=new WeakMap<model.Score,ReturnType<typeof buildChordNoteLabels>>();
 factory.create=function(...args){
  const renderer=create.apply(this,args),score=renderer.bar.staff.track.score;
  let labels=scores.get(score);
  if(!labels){labels=buildChordNoteLabels(score,renderer.bar.staff.track.index);scores.set(score,labels);}
  const hidden=(glyph:NoteGlyph)=>labels.get(glyph.note.id)?.symbol==='';
  const ordinary=(bg:BeatGlyph)=>!bg.beat.deadSlapped&&!bg.beat.slashed;
  const build=renderer._buildGapCache;
  renderer._buildGapCache=function(){
   const saved=new Map<NoteGlyph,boolean>();
   for(const voice of this.voiceContainer.beatGlyphs)for(const bg of voice){
    if(!ordinary(bg))continue;
    for(const glyph of bg.onNotes.noteNumbers?.noteGlyphs??[])if(hidden(glyph)){saved.set(glyph,glyph.isEmpty);glyph.isEmpty=true;}
   }
   try{build.call(this);}finally{for(const [glyph,empty] of saved)glyph.isEmpty=empty;}
  };
  const paint=renderer.paint,aligned=new WeakSet<object>(),stemTops=new Map<model.Beat,number>();
  const paintStem=renderer.paintBeamingStem;
  renderer.paintBeamingStem=function(beat,cy,x,top,bottom,canvas){
   const cutoff=stemTops.get(beat);if(cutoff===undefined){paintStem.call(this,beat,cy,x,top,bottom,canvas);return;}
   const fill=canvas.fillRect;
   canvas.fillRect=function(rx,ry,w,h){const start=Math.max(ry,cutoff),end=ry+h;if(end>start)fill.call(this,rx,start,w,end-start);};
   try{paintStem.call(this,beat,cy,x,top,bottom,canvas);}finally{canvas.fillRect=fill;}
  };
  renderer.paint=function(cx,cy,canvas){
   for(const voice of this.voiceContainer.beatGlyphs)for(const bg of voice){
    const notes=bg.onNotes.noteNumbers?.noteGlyphs;
    if(!ordinary(bg)||!notes?.length||!notes.every(hidden))continue;
    const pre=bg.preNotes;if(!pre)continue;
    for(const brush of pre.glyphs??[]){
     if(brush._beat!==bg.beat||aligned.has(brush))continue;
     const original=brush.paint;
     brush.paint=function(x,y,target){
      const stem=bg.onNotes.x+bg.onNotes.stemX+renderer.smuflMetrics.stemThickness/2;
      const start=this.x+renderer.getNoteY(bg.beat.maxStringNote!,1),end=this.y+renderer.getNoteY(bg.beat.minStringNote!,3);
      const size=renderer.smuflMetrics.glyphWidths.get(60284)!;
      let arrowBottom=Math.max(start,end,bg.beat.brushType===2||bg.beat.brushType===4?start+size:end);
      original.call(this,x+stem-pre.x-this.x-this.width/2,y,target);
      const wave=this._noteVibratoGlyph;
      if(bg.beat.brushType===4&&wave){
       // Native arpeggios draw whole repeated glyphs even for a partial last
       // wave. Its advance can extend past the requested shaft length.
       const count=Math.max(1,Math.ceil(wave.width/wave._repeatOffsetX));
       const waveLength=measureWidth(`${renderer.smuflMetrics.musicFontSize}px "${renderer.resources.smuflFontFamilyName}"`,String.fromCharCode(60082).repeat(count));
       arrowBottom=Math.max(arrowBottom,start+size+waveLength);
      }
      // Keep a visible 4px gap at 100% score size; engine scaling applies to both.
      stemTops.set(bg.beat,y+arrowBottom+4);
     };
     aligned.add(brush);
    }
   }
   paint.call(this,cx,cy,canvas);
  };
  return renderer;
 };
 configured.add(factory);
}
