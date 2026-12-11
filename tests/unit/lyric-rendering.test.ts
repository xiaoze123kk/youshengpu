import {describe,it,expect,vi} from 'vitest';
import {configureLyricRendering} from '../../src/engine/alphatab/lyric-rendering';

describe('alphaTab 1.9 歌词排版兼容',()=>{
 it('简谱歌词贴近减时线，仍预留完整字体行盒',()=>{
  const paint=vi.fn(),effect={effectId:'EffectLyrics',createNewGlyph:(_renderer:unknown,_beat:unknown)=>({width:20,height:18,_linePositions:[0],_lines:['词'],_maxLineWidth:20,font:{toCssString:()=> '18px Arial'},doLayout(){},paint,getBoundingBoxLeft:()=>-10,getBoundingBoxRight:()=>10})};
  configureLyricRendering({defaultRenderers:[{effectBands:[{effect,mode:2}]}]},()=>20);
  const glyph=effect.createNewGlyph({bar:{staff:{showNumbered:true}}},{});glyph.doLayout();expect(glyph.height).toBe(28);glyph.paint(10,20,{});expect(paint).toHaveBeenCalledWith(10,24,{});
 });
 it('简谱使用同一个下方歌词效果栏，重复配置不复制',()=>{
  const lyric={effect:{effectId:'EffectLyrics'},mode:2},numbered={staffId:'numbered',effectBands:[] as typeof lyric[]};
  const environment={defaultRenderers:[{staffId:'tab',effectBands:[lyric]},numbered]};
  configureLyricRendering(environment);configureLyricRendering(environment);
  expect(numbered.effectBands).toEqual([lyric]);expect(lyric.mode).toBe(1);
  configureLyricRendering({defaultRenderers:[{effectBands:[lyric]},{staffId:'numbered'}]});
 });
 it('使用引擎的下方效果栏为歌词排版，其他效果保持原位置，重复配置安全',()=>{
  const lyric={effect:{effectId:'EffectLyrics',contributesToBeatSpacing:false,shouldCreateGlyph:(_r:unknown,_b:{lyrics?:string[]|null}|null)=>true},mode:2},chord={effect:{effectId:'EffectChordNames'},mode:0};
  const environment={defaultRenderers:[{effectBands:[chord]},{effectBands:[lyric]}]};
  configureLyricRendering(environment);configureLyricRendering(environment);
  expect(lyric.mode).toBe(1);expect(lyric.effect.contributesToBeatSpacing).toBe(true);expect(chord.mode).toBe(0);
  for(const beat of [null,{}, {lyrics:null},{lyrics:[]},{lyrics:['',' ']}])expect(lyric.effect.shouldCreateGlyph(null,beat)).toBe(false);
  expect(lyric.effect.shouldCreateGlyph(null,{lyrics:['','原创']})).toBe(true);
 });
 it('引擎版本结构不符时明确失败，不默默使用错误的位置',()=>{
  for(const environment of [{},{defaultRenderers:[]},{defaultRenderers:[{}]}])expect(()=>configureLyricRendering(environment)).toThrow('歌词排版');
 });
 it('给歌词字形预留两侧间距，重复配置不累加，实际绘制文本不变',()=>{
  const paint=vi.fn();
  const effect={effectId:'EffectLyrics',createNewGlyph:()=>({width:20,height:18,_linePositions:[0],_lines:['原创'],_maxLineWidth:20,font:{toCssString:()=> '18px Arial'},doLayout(){this.width=20;this.height=18;},paint,getBoundingBoxLeft:()=>-10,getBoundingBoxRight:()=>10})};
  const environment={defaultRenderers:[{effectBands:[{effect,mode:2}]}]};configureLyricRendering(environment,()=>20);configureLyricRendering(environment,()=>20);
  const glyph=effect.createNewGlyph();glyph.doLayout();expect(glyph.width).toBe(28);expect(glyph.getBoundingBoxLeft()).toBe(-14);expect(glyph.getBoundingBoxRight()).toBe(14);
  expect(glyph.height).toBe(34);const canvas={};glyph.paint(20,30,canvas);expect(paint).toHaveBeenCalledWith(20,40,canvas);
  glyph.doLayout();expect(glyph.height).toBe(34);
 });
 it('拖音符号和多行歌词预留完整字体行盒，不以符号墨迹高度截断歌词',()=>{
  for(const positions of [[0],[0,32],[]]){
   const effect={effectId:'EffectLyrics',createNewGlyph:()=>({width:2,height:1,_linePositions:positions,_lines:['~'],_maxLineWidth:2,font:{toCssString:()=> '18px Arial'},doLayout(){this.height=1;},paint(){},getBoundingBoxLeft:()=>-1,getBoundingBoxRight:()=>1})};
   configureLyricRendering({defaultRenderers:[{effectBands:[{effect,mode:2}]}]},()=>2);
   const glyph=effect.createNewGlyph();glyph.doLayout();expect(glyph.height).toBe((positions.at(-1)??0)+34);
  }
 });
 it('多字歌词使用真实中文宽度，避免缩小音符间距后相邻长词重叠',()=>{
  const effect={effectId:'EffectLyrics',createNewGlyph:()=>({width:20,height:18,_linePositions:[0],_lines:['在 我 身 边。'],_maxLineWidth:20,font:{toCssString:()=> '18px Arial'},doLayout(){},paint(){},getBoundingBoxLeft(){return -this._maxLineWidth/2;},getBoundingBoxRight(){return this._maxLineWidth/2;}})};
  const measure=vi.fn(()=>107);configureLyricRendering({defaultRenderers:[{effectBands:[{effect,mode:2}]}]},measure);
  const glyph=effect.createNewGlyph();glyph.doLayout();expect(glyph.width).toBe(115);expect(glyph.getBoundingBoxLeft()).toBe(-57.5);expect(glyph.getBoundingBoxRight()).toBe(57.5);
  expect(measure).toHaveBeenCalledWith('18px Arial','在 我 身 边。');
 });
});
