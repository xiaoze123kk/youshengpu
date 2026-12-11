import {describe,it,expect,vi} from 'vitest';
import {model} from '@coderline/alphatab';
import {configureStrumRendering,measureStrumWaveWidth} from '../../src/engine/alphatab/strum-rendering';
import {convertYopuScore} from '../../src/engine/alphatab/yopu';
import {readYopuScore} from '../../src/sources/yopu/score';
import {minimalColumns,sourceBytes} from '../fixtures/yopu';

function fixture(brush=model.BrushType.BrushDown){
 const score=convertYopuScore(readYopuScore(sourceBytes(minimalColumns(),['Cmaj7'])),'原创');
 const bar=score.tracks[0].staves[0].bars[0],beat=bar.voices[0].beats[0],note=beat.notes[0];
 beat.brushType=brush;note.string=5;note.fret=1;
 const calls:number[]=[],gaps:boolean[][]=[];
 const arrow={_beat:beat,x:2,y:0,width:8,paint:(cx:number,_cy:number,_canvas:unknown)=>{calls.push(cx+2+4);}};
 const head={note,isEmpty:false};
 const bg={beat,preNotes:{x:3,glyphs:[arrow]},onNotes:{x:20,stemX:4,noteNumbers:{noteGlyphs:[head]}}};
 const renderer={bar,resources:{smuflFontFamilyName:'alphaTab'},smuflMetrics:{stemThickness:1,glyphWidths:new Map([[60284,8]]),musicFontSize:36},voiceContainer:{beatGlyphs:[[bg]]},
  getNoteY:(_note:model.Note,position:number)=>position===1?10:50,
  paintBeamingStem:vi.fn((_beat:model.Beat,_cy:number,x:number,top:number,bottom:number,canvas:any)=>canvas.fillRect(x,top,1,bottom-top)),
  _buildGapCache:vi.fn(()=>{gaps.push([head.isEmpty]);}),
  paint:vi.fn((cx:number,cy:number,canvas:unknown)=>arrow.paint(cx+bg.preNotes.x,cy,canvas)),
 };
 const factory={staffId:'tab',create:vi.fn(()=>renderer)},other={staffId:'score',create:vi.fn()};
 const environment={defaultRenderers:[other,factory]};
 return {score,note,beat,bar,head,bg,arrow,renderer,factory,other,environment,calls,gaps};
}

describe('扫弦与琶音的谱线及节奏列',()=>{
 it.each([model.BrushType.BrushUp,model.BrushType.BrushDown,model.BrushType.ArpeggioUp,model.BrushType.ArpeggioDown])('类型 %s 的箭头与节奏竖线之间留 4px 空隙，不能连成一条线',brush=>{
  const f=fixture(brush),fillRect=vi.fn(),canvas={fillRect};configureStrumRendering(f.environment);const r=f.factory.create();
  r.paint(100,200,canvas);r.paintBeamingStem(f.beat,200,124,200,280,canvas);
  expect(fillRect).toHaveBeenLastCalledWith(124,254,1,26);expect(canvas.fillRect).toBe(fillRect);
 });
 it.each([model.BrushType.BrushUp,model.BrushType.BrushDown,model.BrushType.ArpeggioUp,model.BrushType.ArpeggioDown])('类型 %s 的已省略音符不再产生谱线缺口，箭头轴与节奏竖线中心重合',brush=>{
  const f=fixture(brush),original=model.JsonConverter.scoreToJsObject(f.score);
  configureStrumRendering(f.environment);const r=f.factory.create();r._buildGapCache();
  expect(f.gaps).toEqual([[true]]);expect(f.head.isEmpty).toBe(false);
  r.paint(100,200,{});expect(f.calls).toEqual([124.5]);
  f.bg.onNotes.x=40;r.paint(100,200,{});expect(f.calls.at(-1)).toBe(144.5);
  expect(model.JsonConverter.scoreToJsObject(f.score)).toEqual(original);expect(f.other.create).not.toHaveBeenCalled();
 });
 it('非和弦品格、闷音、泛音、普通分解和弦保留缺口和原箭头位置',()=>{
  for(const patch of [{fret:2},{isDead:true},{harmonicType:model.HarmonicType.Natural},{}]){
   const f=fixture();Object.assign(f.note,patch);if(Object.keys(patch).length===0)f.beat.brushType=model.BrushType.None;
   configureStrumRendering(f.environment);const r=f.factory.create();r._buildGapCache();r.paint(100,200,{});
   expect(f.gaps).toEqual([[false]]);expect(f.calls).toEqual([109]);
  }
 });
 it('重复配置及重复绘制不累加偏移；异常后恢复 glyph 的状态',()=>{
  const f=fixture();f.head.isEmpty=true;
  configureStrumRendering(f.environment);configureStrumRendering(f.environment);const r=f.factory.create();
  r.paint(100,200,{});r.paint(100,200,{});expect(f.calls).toEqual([124.5,124.5]);
  r._buildGapCache();expect(f.head.isEmpty).toBe(true);
  const broken=fixture();broken.renderer._buildGapCache=vi.fn(()=>{throw new Error('绘制失败');});
  configureStrumRendering(broken.environment);const br=broken.factory.create();expect(()=>br._buildGapCache()).toThrow('绘制失败');expect(broken.head.isEmpty).toBe(false);
 });
 it('不支持的引擎结构明确报错',()=>{
  for(const environment of [{},{defaultRenderers:[]},{defaultRenderers:[{staffId:'tab'}]}])expect(()=>configureStrumRendering(environment)).toThrow('扫弦');
 });
 it('未调整的节奏线保持原样，留白内不画线，绘制异常也恢复画布方法',()=>{
  const f=fixture(),fillRect=vi.fn(),canvas={fillRect};configureStrumRendering(f.environment);const r=f.factory.create();
  r.paintBeamingStem(f.beat,200,124,200,280,canvas);expect(fillRect).toHaveBeenLastCalledWith(124,200,1,80);
  fillRect.mockClear();r.paint(100,200,canvas);r.paintBeamingStem(f.beat,200,124,200,220,canvas);expect(fillRect).not.toHaveBeenCalled();
  fillRect.mockImplementation(()=>{throw new Error('画布失败');});
  expect(()=>r.paintBeamingStem(f.beat,200,124,200,280,canvas)).toThrow('画布失败');expect(canvas.fillRect).toBe(fillRect);
 });
 it('向下琶音按完整波浪字形的实际长度留白，末个波浪不能伸进节奏线',()=>{
  const f=fixture(model.BrushType.ArpeggioDown),fillRect=vi.fn(),canvas={fillRect};
  Object.assign(f.arrow,{_noteVibratoGlyph:{width:30,_repeatOffsetX:6.5}});
  const measure=vi.fn((_font:string,text:string)=>text.length*7);
  configureStrumRendering(f.environment,measure);const r=f.factory.create();r.paint(100,200,canvas);r.paintBeamingStem(f.beat,200,124,200,280,canvas);
  expect(measure).toHaveBeenCalledWith('36px "alphaTab"',String.fromCharCode(60082).repeat(5));
  expect(fillRect).toHaveBeenLastCalledWith(124,259,1,21);
 });
 it('保留拍弦、节奏斜线和混合奏法，缺少原箭头或音符时不生成新标记',()=>{
  for(const patch of [{deadSlapped:true},{slashed:true}]){
   const f=fixture();Object.assign(f.beat,patch);configureStrumRendering(f.environment);const r=f.factory.create();r._buildGapCache();r.paint(100,200,{});
   expect(f.gaps).toEqual([[false]]);expect(f.calls).toEqual([109]);
  }
  for(const patch of [{noteNumbers:null},{noteNumbers:{noteGlyphs:[]}}]){
   const f=fixture();Object.assign(f.bg.onNotes,patch);configureStrumRendering(f.environment);const r=f.factory.create();r._buildGapCache();r.paint(100,200,{});expect(f.calls).toEqual([109]);
  }
  const mixed=fixture(),other=new model.Note();other.fret=7;other.string=3;mixed.beat.addNote(other);
  mixed.bg.onNotes.noteNumbers.noteGlyphs.push({note:other,isEmpty:false});
  configureStrumRendering(mixed.environment);const mr=mixed.factory.create();mr._buildGapCache();mr.paint(100,200,{});expect(mixed.calls).toEqual([109]);
  for(const preNotes of [null,{x:3,glyphs:null},{x:3,glyphs:[{x:0,width:0,paint:vi.fn()}]}]){
   const f=fixture();Object.assign(f.bg,{preNotes});f.renderer.paint=vi.fn();configureStrumRendering(f.environment);const r=f.factory.create();r.paint(0,0,{});
  }
  const cached=fixture();configureStrumRendering(cached.environment);cached.factory.create();cached.factory.create();
 });
});

it('按实际字体的字形右边界留白，字体测量不可用时明确报错',()=>{
 vi.stubGlobal('document',{createElement:()=>({getContext:()=>null})});expect(()=>measureStrumWaveWidth('36px alphaTab','波浪')).toThrow('无法测量');
 const context={font:'',measureText:vi.fn().mockReturnValueOnce({width:30,actualBoundingBoxRight:32}).mockReturnValueOnce({width:34,actualBoundingBoxRight:32})};
 vi.stubGlobal('document',{createElement:()=>({getContext:()=>context})});
 expect(measureStrumWaveWidth('36px alphaTab','波浪')).toBe(32);expect(context.font).toBe('36px alphaTab');expect(measureStrumWaveWidth('36px alphaTab','波浪')).toBe(34);vi.unstubAllGlobals();
});
