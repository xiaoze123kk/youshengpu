import {describe,it,expect} from 'vitest';
import {configureChordRendering} from '../../src/engine/alphatab/chord-rendering';

describe('同谱行和弦指法图对齐',()=>{
 it('把和弦放入引擎统一的谱行效果栏，跨小节网格对齐且重复配置安全',()=>{
  const chord={effect:{effectId:'EffectChordNames',placementCategory:2},mode:2},marker={effect:{effectId:'EffectMarker',placementCategory:2},mode:2};
  const environment={defaultRenderers:[{effectBands:[marker]},{effectBands:[chord]}]};
  configureChordRendering(environment);configureChordRendering(environment);
  expect(chord.effect.placementCategory).toBe(3);expect(chord.mode).toBe(2);expect(marker.effect.placementCategory).toBe(2);
 });
 it('未知引擎结构明确报错',()=>{
  for(const environment of [{},{defaultRenderers:[]},{defaultRenderers:[{}]}])expect(()=>configureChordRendering(environment)).toThrow('和弦');
 });
});
