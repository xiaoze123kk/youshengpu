import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const source=readFileSync(new URL('../scripts/verify-installed-windows.mjs',import.meta.url),'utf8');
const start=source.indexOf('async function ready('),end=source.indexOf('\nlet owned=',start);
const expected={previousOperationId:1,previousSessionId:'old',originalName:'second.gp5',documentId:'gp-new'};
const state=(overrides={})=>({importing:{operationId:2,phase:'ready'},document:{originalName:'second.gp5',id:'gp-new'},state:{ready:true,sessionId:'new'},reader:{pageInfo:{pageCount:2,preparing:false}},...overrides});
function invoke(data){
 const sandbox={assert,diagnostics:async()=>data,document:{querySelector:()=>({textContent:JSON.stringify(data)})}};
 const ready=vm.runInNewContext(`(${source.slice(start,end)})`,sandbox);
 const page={waitForFunction:async(callback,arg)=>{if(!callback(arg))throw new Error('pending');},locator:()=>({count:async()=>0,allTextContents:async()=>[]})};
 return ready(page,expected);
}
test('上一首ready不能满足新文件导入等待',async()=>{
 await assert.rejects(invoke(state({importing:{operationId:1,phase:'ready'},document:{originalName:'first.gp5',id:'gp-old'},state:{ready:true,sessionId:'old'}})),/pending/);
});
test('新operation仍需匹配文件名、字节hash和新播放器会话',async()=>{
 for(const patch of [{document:{originalName:'wrong.gp5',id:'gp-new'}},{document:{originalName:'second.gp5',id:'gp-old'}},{state:{ready:true,sessionId:'old'}},{reader:{pageInfo:{pageCount:2,preparing:true}}}])await assert.rejects(invoke(state(patch)),/pending/);
 await invoke(state());
});
test('本次导入failed或cancelled立即暴露原因',async()=>{
 await assert.rejects(invoke(state({importing:{operationId:2,phase:'failed',error:'测试解析失败'}})),/测试解析失败/);
 await assert.rejects(invoke(state({importing:{operationId:2,phase:'cancelled'}})),/cancelled/);
});
