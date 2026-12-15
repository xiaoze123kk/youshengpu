import {expect,it} from 'vitest';
import {routeBreaks,splitRouteSystems,buildRowVisits,advanceRoute} from '../../src/reader/scroll-route';
const order=[0,1,2,0,1,3,4].map((barIndex,performanceIndex)=>({barIndex,performanceIndex,occurrenceIndex:performanceIndex===3||performanceIndex===4?1:0,startTick:performanceIndex*100,endTick:(performanceIndex+1)*100}));
const rows=[{index:0,top:0,bottom:200,barIndices:[0,1]},{index:1,top:200,bottom:400,barIndices:[2]},{index:2,top:400,bottom:600,barIndices:[3,4]}];
it('从权威路线提取反复和结尾的分行边界，保留自然分行',()=>{
 expect(routeBreaks(order)).toEqual([0,2,3]);
 expect(splitRouteSystems([{...rows[0],barIndices:[0,1,2,3]},{...rows[1],barIndices:[4]}],order)).toEqual([2,1,1,1]);
 expect(routeBreaks([])).toEqual([]);
 expect(splitRouteSystems([{...rows[0],barIndices:[]}],[])).toEqual([]);
 const fine=[0,1,2,3,4,0,1].map((barIndex,i)=>({...order[0],barIndex,performanceIndex:i}));
 expect(routeBreaks(fine)).toEqual([0,2,5]);
});
it('同一行不同轮次分别访问，不跨反复或跳过的结尾合并',()=>{
 expect(buildRowVisits(order,rows)).toEqual([
  {start:0,end:1,systemIndex:0},{start:2,end:2,systemIndex:1},
  {start:3,end:4,systemIndex:0},{start:5,end:6,systemIndex:2},
 ]);
 expect(()=>buildRowVisits([],rows)).toThrow('路线');
 expect(()=>buildRowVisits(order,rows.slice(1))).toThrow('位置');
 expect(()=>buildRowVisits(order,[{...rows[0],barIndices:[0,1,2,3,4]}])).toThrow('分行');
});
const visits=[{start:0,end:1,systemIndex:0,top:100,bottom:300,left:0,column:0},{start:2,end:2,systemIndex:1,top:300,bottom:500,left:0,column:0},{start:3,end:4,systemIndex:0,top:100,bottom:300,left:0,column:0},{start:5,end:6,systemIndex:2,top:500,bottom:700,left:0,column:0}];
it('持续匀速、越过自然谱行不停顿，反复立即回跳，跳过一房继续前进',()=>{
 expect(advanceRoute(visits,{visit:0,top:200,finished:false},20)).toEqual({visit:0,top:220,finished:false});
 expect(advanceRoute(visits,{visit:0,top:270,finished:false},10)).toEqual({visit:1,top:280,finished:false});
 expect(advanceRoute(visits,{visit:1,top:470,finished:false},10)).toEqual({visit:2,top:80,finished:false});
 expect(advanceRoute(visits,{visit:2,top:270,finished:false},10)).toEqual({visit:3,top:480,finished:false});
});
it('跨列立即定位，曲终停在末行可读位置，重复调用不再推进',()=>{
 const columns=[visits[0],{...visits[1],top:100,bottom:300,left:500,column:1}];
 expect(advanceRoute(columns,{visit:0,top:270,finished:false},10)).toEqual({visit:1,top:80,finished:false});
 const ended=advanceRoute(visits,{visit:3,top:670,finished:false},10);
 expect(ended).toEqual({visit:3,top:476,finished:true});
 expect(advanceRoute(visits,ended,100)).toEqual(ended);
 expect(advanceRoute([],{visit:0,top:0,finished:false},10)).toEqual({visit:0,top:0,finished:true});
});
