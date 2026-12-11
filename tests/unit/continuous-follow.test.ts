import {expect,it} from 'vitest';
import {performedLineSpan,continuousScrollTarget} from '../../src/reader/continuous-follow';
const order=[0,1,2,0,1,3,4].map((barIndex,performanceIndex)=>({barIndex,performanceIndex,occurrenceIndex:performanceIndex>2?1:0,startTick:performanceIndex*100,endTick:(performanceIndex+1)*100}));
it('按实际轮次和tick确定本次谱行区间，不跨反复或跳过一房',()=>{
 expect(performedLineSpan(order,1,[0,1,2])).toEqual({startTick:0,endTick:300,nextBarIndex:0});
 expect(performedLineSpan(order,4,[0,1,2])).toEqual({startTick:300,endTick:500,nextBarIndex:3});
 expect(performedLineSpan(order,5,[3,4])).toEqual({startTick:500,endTick:700,nextBarIndex:null});
 expect(performedLineSpan(order,1,[1])).toEqual({startTick:100,endTick:200,nextBarIndex:2});
 expect(performedLineSpan([],0,[0])).toBeNull();expect(performedLineSpan(order,9,[0])).toBeNull();expect(performedLineSpan(order,0,[])).toBeNull();
 expect(performedLineSpan([{...order[0],endTick:0}],0,[0])).toBeNull();
});
it('连续滚动随引擎tick缓慢移动，首尾钳制并保留当前节拍及歌词区域',()=>{
 const target=(progress:number)=>continuousScrollTarget(1000,1300,1320,progress,1100,1200,900,3000);
 expect(target(0)).toBe(700);expect(target(.5)).toBe(860);expect(target(1)).toBe(1020);
 expect(target(-1)).toBe(target(0));expect(target(2)).toBe(target(1));
 expect(continuousScrollTarget(0,100,150,0,20,70,900,3000)).toBe(0);
 expect(continuousScrollTarget(1000,1300,null,.5,1100,1200,900,3000)).toBe(850);
 expect(continuousScrollTarget(1000,1300,100,.5,1100,1200,900,3000)).toBe(850);
 expect(continuousScrollTarget(1000,2300,null,1,1100,1250,900,3000)).toBe(1088);
 expect(continuousScrollTarget(1000,2300,null,0,1800,2100,900,3000)).toBe(1212);
 expect(continuousScrollTarget(1000,2300,null,0,1800,2900,900,3000)).toBe(2012);
 expect(continuousScrollTarget(1000,1300,1320,1,1100,1200,900,800)).toBe(800);
});
