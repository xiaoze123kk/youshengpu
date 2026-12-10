import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=process.env.YOUSHENGPU_PROJECT_ROOT||fileURLToPath(new URL('../',import.meta.url));
const artifacts=path.join(root,'artifacts/b3/windows-native');
const expectedRepeatOrder=[[0,0],[1,0],[0,1],[2,0],[3,0],[0,2],[1,1],[0,3],[4,0]];
const plan={
 kind:'B3 Windows actual application acceptance plan',
 fixtures:['saved full 99-bar yopu source','upstream-repeats.gp5'],
 assertions:[
  'Actual playback crosses a page group while following; session remains unchanged.',
  'Manual page navigation enters freeReading; visible pages stay fixed while ticks and actual audio continue.',
  'Return to playback changes visible pages only: zero seek/activate/restore/play/pause calls.',
  'Pause, resume and speed changes preserve freeReading.',
  'Progress seek and real score beat hit restore following and display the position bar.',
  'Actual repeated playback yields the exact source bar/occurrence sequence with nondecreasing ticks.',
  'After switching scores, no observed position or committed layout belongs to the previous session.'
 ],
 expectedRepeatOrder,
 controls:{previous:'上一页',next:'下一页',return:'回到播放处'},
 diagnostics:{required:['state','document','followMode','layoutSessionId'],optional:['pageInfo']},
 productionChanges:false,secondPlayer:false,defaultMode:'plan; no CDP connection until --run'
};
if(!process.argv.includes('--run')){console.log(JSON.stringify(plan,null,2));process.exit(0);}

const session=JSON.parse(await readFile(path.join(root,'artifacts/b1/windows-native/session.json'),'utf8'));
const browser=await chromium.connectOverCDP(session.cdp);
const page=browser.contexts().flatMap(context=>context.pages()).find(page=>new URL(page.url()).pathname==='/practice.html');
assert(page,'指定测试实例没有正式应用页面');
await mkdir(artifacts,{recursive:true});
let stage='attached';
const report={kind:'B3 Windows actual application on localhost development service',packagedOffline:false,pid:session.pid,checks:[]};
const raw=async()=>JSON.parse(await page.locator('.practice-diagnostics pre').textContent());
const read=async()=>{const data=await raw();assert(['following','freeReading'].includes(data.followMode),'缺少正式top.followMode诊断字段');return data;};
const visible=()=>page.locator('.reader-paper').evaluateAll(papers=>papers.map(paper=>Number(paper.dataset.pageIndex)));
const waitMode=mode=>page.waitForFunction(expected=>{
 const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return data.followMode===expected;
},mode);
const waitPositionVisible=()=>page.waitForFunction(()=>{
 const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),bar=data.state.position?.barIndex;
 const expected=data.reader?.pages?.find(page=>page.barIndices.includes(bar))?.index;
 const paper=Array.from(document.querySelectorAll('.reader-paper')).find(paper=>Number(paper.dataset.pageIndex)===expected),marker=paper?.querySelector('.reader-current-beat'),viewport=document.querySelector('.reader-view');
 if(!marker||!viewport)return false;
 const rect=marker.getBoundingClientRect(),clip=paper.getBoundingClientRect(),view=viewport.getBoundingClientRect();
 return rect.width>0&&rect.height>0&&Math.min(rect.bottom,clip.bottom,view.bottom)>Math.max(rect.top,clip.top,view.top)&&Math.min(rect.right,clip.right,view.right)>Math.max(rect.left,clip.left,view.left);
});
const ready=async id=>{
 await page.waitForFunction(expected=>{
  const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);
  return data.importing?.phase==='failed'||(data.importing?.phase==='ready'&&data.state.ready&&data.document?.id===expected&&document.querySelector('.reader-view')?.getAttribute('aria-busy')==='false'&&data.reader.layout?.revision>0&&data.reader.layout.revision===data.reader.requestedRevision);
 },id,{timeout:75000});
 const state=await read();assert.equal(state.importing.phase,'ready',state.importing.error);assert.equal(state.layoutSessionId,state.state.sessionId,'已提交布局不属于当前音乐会话');return state;
};
const open=async id=>{await page.getByLabel('本机已保存曲谱',{exact:true}).selectOption(id);await page.getByRole('button',{name:'打开曲谱',exact:true}).click();return ready(id);};
const pause=async()=>{if((await read()).state.playing)await page.getByRole('button',{name:'暂停',exact:true}).click();await page.waitForFunction(()=>!JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.playing);};
const play=async()=>{await page.getByRole('button',{name:'播放',exact:true}).click();await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.playing);};
const counts=()=>page.evaluate(()=>({...window.__followProbe.calls}));
const assertNoCalls=(before,after,names)=>{for(const name of names)assert.equal(after[name]??0,before[name]??0,`${name}不应被页面导航调用`);};
const rms=()=>page.evaluate(async()=>{
 let peak=0;for(let i=0;i<12;i++){
  const analyser=window.__followAudioProbe;if(analyser){const data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data);peak=Math.max(peak,Math.sqrt(data.reduce((sum,value)=>sum+value*value,0)/data.length));}
  await new Promise(resolve=>setTimeout(resolve,50));
 }return peak;
});
const manual=async()=>{
 const previous=page.getByRole('button',{name:'上一页',exact:true}),next=page.getByRole('button',{name:'下一页',exact:true});
 if(await previous.isEnabled())await previous.click();else {assert(await next.isEnabled(),'长谱没有可用的人工翻页控件');await next.click();}
 await waitMode('freeReading');
};
const seek=async milliseconds=>{
 await page.getByLabel('播放进度',{exact:true}).evaluate((input,value)=>{input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));},milliseconds);
 await page.waitForFunction(expected=>Math.abs(JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.milliseconds-expected)<120,milliseconds);await waitMode('following');await waitPositionVisible();
};
try{
 await page.addInitScript(()=>{
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination,...args){
   if(destination instanceof AudioDestinationNode){const analyser=this.context.createAnalyser();analyser.fftSize=2048;connect.call(this,analyser);connect.call(analyser,destination);window.__followAudioProbe=analyser;return destination;}
   return connect.call(this,destination,...args);
  };
 });
 await page.reload();await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).library.filter(entry=>entry.status==='available').length>=2);
 await page.evaluate(async()=>{
  // Count existing public commands without adding a player or changing their implementation.
  const script=Array.from(document.scripts).find(script=>script.src.includes('/src/app/practice.tsx'));if(!script)throw new Error('实际应用模块入口不存在');
  const code=await (await fetch(script.src)).text(),match=/from\s*["']([^"']*\/practice-engine\.ts[^"']*)["']/.exec(code);if(!match)throw new Error('无法确认实际引擎模块身份');
  const {PracticeEngine}=await import(match[1]);
  const probe=window.__followProbe={calls:{},trace:[],prototype:PracticeEngine.prototype,originals:{}};
  for(const name of ['activate','restore','seekTime','seekTick','seekBeat','play','pause','speed','cancel','close']){
   const original=PracticeEngine.prototype[name];if(typeof original!=='function')throw new Error(`Engine method missing: ${name}`);
   probe.originals[name]=original;
   PracticeEngine.prototype[name]=function(...args){probe.calls[name]=(probe.calls[name]??0)+1;return original.apply(this,args);};
  }
  const sample=()=>{
   const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),state=data.state;
   probe.trace.push({at:performance.now(),sessionId:state.sessionId,playing:state.playing,position:state.position,followMode:data.followMode,layoutSessionId:data.layoutSessionId,documentId:data.document?.id,phase:data.importing?.phase,visiblePages:Array.from(document.querySelectorAll('.reader-paper'),paper=>Number(paper.dataset.pageIndex))});
  };
  probe.observer=new MutationObserver(sample);probe.observer.observe(document.querySelector('.practice-diagnostics pre'),{subtree:true,childList:true,characterData:true});sample();
 });
 const catalog=(await read()).library.filter(entry=>entry.status==='available');
 const gp=catalog.find(entry=>entry.id==='gp-10e1cb4a2a37081dec1eb690f0f1ffc90eb4ae3aa4d35ec350bcbc60f4eff1a5');
 const source=catalog.find(entry=>entry.id.startsWith('yp-'));assert(gp&&source,'需要B1已保存的GP5与完整来源长谱');

 stage='automatic-page-crossing';const initial=await open(source.id);await waitMode('following');
 assert((await counts()).activate>0,'命令计数包装未绑定实际引擎实例，不能用零计数判定通过');
 const initialPages=await visible();assert(await page.getByRole('button',{name:'下一页',exact:true}).isEnabled(),'来源长谱没有后续页组');
 await page.locator('.reader-paper').last().locator('.reader-beat-hit').last().click();const crossingCalls=await counts();await play();
 await page.waitForFunction(previous=>JSON.stringify(Array.from(document.querySelectorAll('.reader-paper'),paper=>Number(paper.dataset.pageIndex)))!==JSON.stringify(previous),initialPages,{timeout:15000});
 await waitMode('following');await waitPositionVisible();const crossed=await read();assert.equal(crossed.state.sessionId,initial.state.sessionId);assertNoCalls(crossingCalls,await counts(),['activate','restore']);
 report.checks.push({kind:stage,fromPages:initialPages,toPages:await visible(),position:crossed.state.position});

 stage='free-reading-with-audio';const beforeManual=await counts();await manual();const heldPages=await visible(),freeStart=await read();
 const freeRms=await rms();await page.waitForTimeout(500);const freeEnd=await read();assert(freeRms>.00001,'人工翻页后音频停止');
 assert(freeEnd.state.playing);assert(freeEnd.state.position.playbackTick>freeStart.state.position.playbackTick);assert.deepEqual(await visible(),heldPages);
 assertNoCalls(beforeManual,await counts(),['activate','restore','seekTime','seekTick','seekBeat','play','pause']);
 report.checks.push({kind:stage,pages:heldPages,rms:freeRms,startTick:freeStart.state.position.playbackTick,endTick:freeEnd.state.position.playbackTick});

 stage='return-without-seek-or-restart';const beforeReturn=await counts(),returnStart=await read();
 await page.getByRole('button',{name:'回到播放处',exact:true}).click();await waitMode('following');await waitPositionVisible();
 assertNoCalls(beforeReturn,await counts(),['activate','restore','seekTime','seekTick','seekBeat','play','pause']);
 const returned=await read();assert(returned.state.playing);assert.equal(returned.state.sessionId,returnStart.state.sessionId);assert(returned.state.position.playbackTick>=returnStart.state.position.playbackTick);
 report.checks.push({kind:stage,pages:await visible(),sessionId:returned.state.sessionId});

 stage='pause-resume-speed-preserve-mode';await manual();await pause();await waitMode('freeReading');await play();await waitMode('freeReading');
 await page.getByLabel('播放速度',{exact:true}).selectOption('0.75');await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.speed===.75);await waitMode('freeReading');await pause();
 report.checks.push({kind:stage,mode:(await read()).followMode,speed:(await read()).state.speed});

 stage='progress-and-score-hit-resume-following';await seek(1000);await manual();
 const target=page.locator('.reader-paper').first().locator('.reader-beat-hit').first(),targetLabel=await target.getAttribute('aria-label');
 await target.click();await waitMode('following');await waitPositionVisible();report.checks.push({kind:stage,targetLabel,position:(await read()).state.position});

 stage='actual-repeat-occurrences';await open(gp.id);await page.getByLabel('播放速度',{exact:true}).selectOption('0.5');await seek(0);
 const repeatSession=(await read()).state.sessionId;await page.evaluate(()=>{window.__followProbe.trace=[];});await play();
 await page.waitForFunction(id=>window.__followProbe.trace.some(frame=>frame.sessionId===id&&frame.playing&&frame.position?.barIndex===4),repeatSession,{timeout:20000});await pause();
 const repeatFrames=await page.evaluate(id=>window.__followProbe.trace.filter(frame=>frame.sessionId===id&&frame.playing&&frame.position),repeatSession);
 const observed=[];for(const frame of repeatFrames){const pair=[frame.position.barIndex,frame.position.occurrenceIndex];if(JSON.stringify(pair)!==JSON.stringify(observed.at(-1)))observed.push(pair);}
 assert.deepEqual(observed,expectedRepeatOrder);
 for(let index=1;index<repeatFrames.length;index++)assert(repeatFrames[index].position.playbackTick>=repeatFrames[index-1].position.playbackTick,'反复播放的展开tick发生倒退');
 report.checks.push({kind:stage,observed,positions:repeatFrames.map(frame=>({tick:frame.position.playbackTick,bar:frame.position.barIndex,occurrence:frame.position.occurrenceIndex}))});

 stage='score-switch-late-event-isolation';await open(source.id);await play();await page.waitForTimeout(500);const oldSession=(await read()).state.sessionId;
 await page.evaluate(()=>{window.__followProbe.trace=[];});const next=await open(gp.id);const readyCalls=await counts(),traceStart=await page.evaluate(()=>window.__followProbe.trace.length);
 await play();await page.waitForTimeout(1200);
 const late=await page.evaluate(index=>window.__followProbe.trace.slice(index),traceStart);
 assert(late.length>0,'切谱后未记录任何实际播放事件，不能空集合判定隔离通过');
 assert.notEqual(next.state.sessionId,oldSession);for(const frame of late){assert.equal(frame.sessionId,next.state.sessionId);if(frame.position)assert.equal(frame.position.sessionId,next.state.sessionId);assert.equal(frame.layoutSessionId,next.state.sessionId);}
 assertNoCalls(readyCalls,await counts(),['activate','restore']);assert.equal((await read()).state.sessionId,next.state.sessionId);assert.equal((await read()).followMode,'following');
 await pause();
 report.checks.push({kind:stage,oldSession,newSession:next.state.sessionId,observedLateFrames:late.length});
 report.passed=true;await page.screenshot({path:path.join(artifacts,'follow.png')});await writeFile(path.join(artifacts,'follow.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,checks:report.checks.map(check=>check.kind)}));
}catch(error){
 report.passed=false;report.stage=stage;report.error=error.stack;report.diagnostics=await read().catch(()=>null);
 await page.screenshot({path:path.join(artifacts,'follow-red.png')}).catch(()=>{});await writeFile(path.join(artifacts,'follow-red.json'),JSON.stringify(report,null,2));console.error(JSON.stringify({passed:false,stage,error:error.message}));process.exitCode=1;
}finally{
 await page.evaluate(()=>{const probe=window.__followProbe;if(probe){probe.observer?.disconnect();for(const [name,original] of Object.entries(probe.originals))probe.prototype[name]=original;delete window.__followProbe;}}).catch(()=>{});
 await browser.close();
}
