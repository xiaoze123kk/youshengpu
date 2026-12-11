import {lyricLineHeight,measureLyricTextWidth} from './reader-typography';
interface LyricGlyph {width:number;height:number;_linePositions:number[];_lines:string[];_maxLineWidth:number;font:{toCssString():string};doLayout():void;paint(cx:number,cy:number,canvas:unknown):void;getBoundingBoxLeft():number;getBoundingBoxRight():number;}
interface EffectBand {effect:{effectId:string;contributesToBeatSpacing?:boolean;shouldCreateGlyph?:(renderer:unknown,beat:{lyrics?:string[]|null}|null)=>boolean;createNewGlyph?:(renderer:unknown,beat:unknown)=>LyricGlyph};mode:number;}
interface RendererFactory {staffId?:string;effectBands?:EffectBand[];}
const padded=new WeakSet<object>();
const lyricStaffClearance=10;

/** alphaTab 1.9 places TAB lyrics above the staff (shared-top mode 2).
 * Its public settings expose visibility, but not the side of an effect band.
 * Keep this pinned-version adjustment in the engine adapter. Mode 1 makes
 * the engine reserve and measure the lyric band below its own TAB notation.
 */
export function configureLyricRendering(environment:unknown,measureWidth=measureLyricTextWidth):void {
 const factories=(environment as {defaultRenderers?:RendererFactory[]}).defaultRenderers;
 const lyric=factories?.flatMap(factory=>factory.effectBands??[]).find(band=>band.effect.effectId==='EffectLyrics');
 if(!lyric)throw new Error('当前乐谱引擎不支持已验证的歌词排版结构');
 lyric.mode=1;
 const numbered=factories?.find(factory=>factory.staffId==='numbered');
 if(numbered?.effectBands&&!numbered.effectBands.includes(lyric))numbered.effectBands.push(lyric);
 // Lyrics are overlays by default in 1.9.0. Include their measured extents in
 // beat spacing, otherwise a multi-syllable word can overlap the next word.
 lyric.effect.contributesToBeatSpacing=true;
 lyric.effect.shouldCreateGlyph=(_renderer,beat)=>Boolean(beat?.lyrics?.some(text=>text.trim().length>0));
 const create=lyric.effect.createNewGlyph;
 if(create&&!padded.has(lyric.effect)){
  lyric.effect.createNewGlyph=(renderer,beat)=>{
   const clearance=(renderer as {bar?:{staff?:{showNumbered?:boolean}}})?.bar?.staff?.showNumbered?4:lyricStaffClearance;
   const glyph=create(renderer,beat),layout=glyph.doLayout.bind(glyph),paint=glyph.paint.bind(glyph),left=glyph.getBoundingBoxLeft.bind(glyph),right=glyph.getBoundingBoxRight.bind(glyph);
   // Reserve the blank space in the measured band as well as the drawing,
   // so following systems and page boundaries include the extra clearance.
   // SVG text-before-edge uses the full 24px font box, even when the ink of
   // a lyric such as "~" is only a few pixels high. Reserve its final line too.
   glyph.doLayout=()=>{
    layout();
    glyph._maxLineWidth=Math.max(0,...glyph._lines.map(line=>measureWidth(glyph.font.toCssString(),line)));
    glyph.width=Math.max(glyph.width,glyph._maxLineWidth)+8;
    glyph.height=Math.max(glyph.height,(glyph._linePositions.at(-1)??0)+lyricLineHeight)+clearance;
   };
   glyph.paint=(cx,cy,canvas)=>paint(cx,cy+clearance,canvas);
   glyph.getBoundingBoxLeft=()=>left()-4;glyph.getBoundingBoxRight=()=>right()+4;
   return glyph;
  };
  padded.add(lyric.effect);
 }
}
