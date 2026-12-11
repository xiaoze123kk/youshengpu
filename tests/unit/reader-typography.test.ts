import {describe,it,expect,vi} from 'vitest';
import {readerResources,measureLyricTextWidth} from '../../src/engine/alphatab/reader-typography';

describe('有谱么阅读字号和弦线间距',()=>{
 it('通过真实浏览器字体测量中文宽度，无法创建测量上下文时明确报错',()=>{
  const createElement=vi.fn(()=>({getContext:()=>null}));vi.stubGlobal('document',{createElement});
  try{
   expect(()=>measureLyricTextWidth('18px Arial','词')).toThrow('测量歌词');
   const context={font:'',measureText:vi.fn(()=>({width:107}))};createElement.mockImplementation(()=>({getContext:()=>context as never}));
   expect(measureLyricTextWidth('18px Arial','在 我 身 边。')).toBe(107);expect(context.font).toBe('18px Arial');
   expect(measureLyricTextWidth('18px Arial','词')).toBe(107);expect(createElement).toHaveBeenCalledTimes(2);
  }finally{vi.unstubAllGlobals();}
 });
 it('使用清楚的 18px 中文无衬线歌词，六线间距为 14px，并保留和弦图配置',()=>{
  const resources=readerResources();
  expect(resources.elementFonts.get('EffectLyrics')).toBe('18px "Microsoft YaHei", "PingFang SC", Arial, sans-serif');
  expect(resources.engravingSettings.tabLineSpacing).toBe(14);
  expect(resources.elementFonts.get('EffectChordNames')).toBe('10px Arial, sans-serif');
  expect(resources.engravingSettings.chordDiagramStringSpacing).toBe(6);
 });
});
