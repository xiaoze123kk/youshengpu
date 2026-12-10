import {describe,it,expect} from 'vitest';
import {selectSpikeSample} from '../../src/reader/spike-sample';
describe('双页技术验证样本白名单',()=>{
 it('默认真实样本与已知GP样本使用固定路径',()=>{
  expect(selectSpikeSample(new URLSearchParams())).toBe('/samples/afternoon.gp');
  expect(selectSpikeSample(new URLSearchParams('gp=1'))).toBe('/samples/afternoon.gp');
  expect(selectSpikeSample(new URLSearchParams('sample=repeats'))).toBe('/local-library/reader-repeats.gp5');
 });
 it('拒绝任意URL、路径及未知样本，显式sample优先',()=>{
  for(const value of ['https://example.com/a.gp','../secret','missing'])expect(()=>selectSpikeSample(new URLSearchParams({sample:value}))).toThrow('未知的验证样本');
  expect(selectSpikeSample(new URLSearchParams('gp=1&sample=repeats'))).toBe('/local-library/reader-repeats.gp5');
  expect(selectSpikeSample(new URLSearchParams('gp=http://example.com'))).toBe('/samples/afternoon.gp');
  expect(selectSpikeSample(new URLSearchParams('sample=yopu'))).toBe('/local-library/6PMV0bzp.yopu.json');
 });
});
