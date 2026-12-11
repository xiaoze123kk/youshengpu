import {it,expect} from 'vitest';
import {locatePerformance,buildPerformanceOrder,locatePerformanceStep,performanceBeatTick} from '../../src/engine/alphatab/performance-order';
const order=[0,1,0,2,3,0,1,0,4].map((index,n)=>({start:n*100,end:(n+1)*100,masterBar:{index}}));
it('按实际演奏顺序定位反复与不同结尾，tick边界归下一次演奏',()=>{
 expect(order.map(entry=>locatePerformance(order,entry.start))).toEqual([
  {barIndex:0,occurrenceIndex:0},{barIndex:1,occurrenceIndex:0},{barIndex:0,occurrenceIndex:1},
  {barIndex:2,occurrenceIndex:0},{barIndex:3,occurrenceIndex:0},{barIndex:0,occurrenceIndex:2},
  {barIndex:1,occurrenceIndex:1},{barIndex:0,occurrenceIndex:3},{barIndex:4,occurrenceIndex:0},
 ]);
});
it('展开顺序保留演奏序号、轮次及起止tick，边界定位归下一小节',()=>{
 const steps=buildPerformanceOrder(order);
 expect(steps[2]).toEqual({performanceIndex:2,barIndex:0,occurrenceIndex:1,startTick:200,endTick:300});
 expect(locatePerformanceStep(steps,200)).toBe(steps[2]);
 expect(locatePerformanceStep(steps,-10)).toBe(steps[0]);
 expect(locatePerformanceStep(steps,10000)).toBe(steps.at(-1));
 expect(locatePerformanceStep([],0)).toBeNull();
 expect(performanceBeatTick(steps,0,1,40)).toBe(240);
 expect(performanceBeatTick(steps,0,8,40)).toBeNull();
 expect(performanceBeatTick(steps,0,0,Number.NaN)).toBeNull();
 expect(performanceBeatTick(steps,0,0,-1)).toBeNull();
 expect(performanceBeatTick(steps,0,0,100)).toBeNull();
});
it('曲终保持最后演奏次序，不把反复次数重置为零',()=>{
 expect(locatePerformance(order.slice(0,8),800)).toEqual({barIndex:0,occurrenceIndex:3});
 expect(locatePerformance([],0)).toEqual({barIndex:0,occurrenceIndex:0});
 expect(locatePerformance(order,-1)).toEqual({barIndex:0,occurrenceIndex:0});
});
