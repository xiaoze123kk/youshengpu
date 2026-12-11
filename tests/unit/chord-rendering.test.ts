import {describe,it,expect} from 'vitest';
import {configureChordRendering} from '../../src/engine/alphatab/chord-rendering';

describe('同谱行和弦指法图对齐',()=>{
 it('把和弦放入引擎统一的谱行效果栏，跨小节网格对齐且重复配置安全',()=>{
  const chord={effect:{effectId:'EffectChordNames',placementCategory:2},mode:2},marker={effect:{effectId:'EffectMarker',placementCategory:2},mode:2};
  const environment={defaultRenderers:[{effectBands:[marker]},{effectBands:[chord]}]};
  configureChordRendering(environment);configureChordRendering(environment);
  expect(chord.effect.placementCategory).toBe(3);expect(chord.mode).toBe(2);expect(marker.effect.placementCategory).toBe(3);
 });
 it('和弦图优先贴近谱面，段落、速度与变调夹依次向外排，所有谱表工厂保持相同顺序',()=>{
  const bands=['EffectCapo','EffectTempo','EffectMarker','EffectChordNames','EffectLyrics'].map(effectId=>({effect:{effectId,placementCategory:2},order:0,mode:2}));
  const duplicate={effect:{effectId:'EffectChordNames',placementCategory:2},order:0,mode:2};
  configureChordRendering({defaultRenderers:[{effectBands:bands},{effectBands:[duplicate]}]});
  const [capo,tempo,marker,chord,lyrics]=bands;
  expect(chord.order).toBeGreaterThan(marker.order);expect(marker.order).toBeGreaterThan(tempo.order);expect(tempo.order).toBeGreaterThan(capo.order);
  expect(bands.slice(0,4).every(b=>b.effect.placementCategory===3)).toBe(true);
  expect(duplicate.order).toBe(chord.order);expect(lyrics.order).toBe(0);expect(lyrics.effect.placementCategory).toBe(2);
 });
 it('未知引擎结构明确报错',()=>{
  for(const environment of [{},{defaultRenderers:[]},{defaultRenderers:[{}]}])expect(()=>configureChordRendering(environment)).toThrow('和弦');
 });
});
