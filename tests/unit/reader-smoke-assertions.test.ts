import {describe,it,expect} from 'vitest';
import {assertLayoutCoverage,isExpectedTeardownFailure} from '../../scripts/reader-smoke-assertions.mjs';

const valid=()=>({systemCount:3,sourceSystemIndices:[0,1,2],sourceBarIndices:[0,1,2,3,4],allSystems:[0,1,2],allBars:[0,1,2,3,4]});
describe('B0验收的完整覆盖断言',()=>{
 it('接受完整、按源顺序出现一次的谱行和小节',()=>expect(()=>assertLayoutCoverage(valid(),5)).not.toThrow());
 it('拒绝数量相同但替换了源小节的结果',()=>expect(()=>assertLayoutCoverage({...valid(),allBars:[0,1,2,3,99]},5)).toThrow());
 it('拒绝完整集合之外又重复出现的谱行',()=>expect(()=>assertLayoutCoverage({...valid(),allSystems:[0,1,2,2]},5)).toThrow());
 it('拒绝同数量的错误谱行和乱序内容',()=>{
  expect(()=>assertLayoutCoverage({...valid(),allSystems:[0,1,99]},5)).toThrow();
  expect(()=>assertLayoutCoverage({...valid(),allBars:[0,2,1,3,4]},5)).toThrow();
  expect(()=>assertLayoutCoverage({...valid(),allSystems:[0,2,1]},5)).toThrow();
 });
 it('拒绝缺少、重复小节和无效计数',()=>{
  expect(()=>assertLayoutCoverage({...valid(),allBars:[0,1,2,3]},5)).toThrow();
  expect(()=>assertLayoutCoverage({...valid(),allBars:[0,1,2,3,3]},5)).toThrow();
  for(const count of [0,-1,1.5,NaN])expect(()=>assertLayoutCoverage(valid(),count)).toThrow();
  for(const systemCount of [0,-1,1.5,NaN])expect(()=>assertLayoutCoverage({...valid(),systemCount},5)).toThrow();
  expect(()=>assertLayoutCoverage({...valid(),sourceBarIndices:[0,1,2,3,99]},5)).toThrow();
  expect(()=>assertLayoutCoverage({...valid(),sourceSystemIndices:[0,1,99]},5)).toThrow();
 });
});
describe('B0换样本请求分类',()=>{
 it('只把上一样本已发出、换页后被取消的请求视为清理',()=>expect(isExpectedTeardownFailure('net::ERR_ABORTED',1,2)).toBe(true));
 it('当前样本取消、真正网络错误及未知请求仍是失败',()=>{
  expect(isExpectedTeardownFailure('net::ERR_ABORTED',2,2)).toBe(false);
  expect(isExpectedTeardownFailure('net::ERR_FAILED',1,2)).toBe(false);
  expect(isExpectedTeardownFailure('net::ERR_ABORTED',undefined,2)).toBe(false);
 });
});
