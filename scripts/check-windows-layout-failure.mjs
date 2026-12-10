import {chromium} from 'playwright';
import {readFile,writeFile,mkdir,access} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const root=process.env.YOUSHENGPU_PROJECT_ROOT||fileURLToPath(new URL('../',import.meta.url));
const out=path.join(root,'artifacts/b2-reader/native-layout-failure');
const session=JSON.parse(await readFile(path.join(root,'artifacts/b1/windows-native/session.json'),'utf8'));
const fixture=path.join(root,'artifacts/b2-reader/samples/original-synthetic-201.gp');
const original=await readFile(fixture),digest=createHash('sha256').update(original).digest('hex'),candidateId=`gp-${digest}`;
const browser=await chromium.connectOverCDP(session.cdp);
const page=browser.contexts().flatMap(context=>context.pages()).find(page=>new URL(page.url()).pathname==='/practice.html');
assert(page,'没有本项目受信实际应用主页面');await mkdir(out,{recursive:true});
let stage='attached';
const report={kind:'Windows actual app, explicitly injected latest formal layout failure',injected:true,packagedOffline:false,pid:session.pid,candidateId};
const read=async()=>JSON.parse(await page.locator('.practice-diagnostics pre').textContent());
const snapshot=()=>page.evaluate(()=>{const value=window.__layoutFailureProbe.instance.snapshot();return value?{sessionId:value.sessionId,tick:value.tick,speed:value.speed}:null;});
const inputProgress=async value=>page.getByLabel('播放进度',{exact:true}).evaluate((input,time)=>{input.value=String(time);input.dispatchEvent(new Event('input',{bubbles:true}));},value);
try{
 await page.reload();await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).library.some(entry=>entry.status==='available'&&entry.id.startsWith('yp-')));
 const initial=await read(),oldId=initial.library.find(entry=>entry.status==='available'&&entry.id.startsWith('yp-')).id;
 report.candidateAlreadySaved=initial.library.some(entry=>entry.id===candidateId);
 await page.evaluate(async()=>{
  const script=Array.from(document.scripts).find(script=>script.src.includes('/src/app/practice.tsx'));if(!script)throw new Error('实际应用模块入口不存在');
  const code=await (await fetch(script.src)).text(),match=/from\s*["']([^"']*\/practice-engine\.ts[^"']*)["']/.exec(code);if(!match)throw new Error('无法确定实际引擎模块身份');
  const {PracticeEngine}=await import(match[1]);
  const original=PracticeEngine.prototype.requestLayout;
  const probe=window.__layoutFailureProbe={prototype:PracticeEngine.prototype,original,instance:null,armed:false,oldSession:null,claimed:false,injected:false,requests:[],phases:[],seekCalls:0};
  const originalSeek=PracticeEngine.prototype.seekBeat;probe.originalSeek=originalSeek;
  PracticeEngine.prototype.seekBeat=function(...args){probe.seekCalls++;return originalSeek.apply(this,args);};
  PracticeEngine.prototype.requestLayout=function(request){
   probe.instance=this;probe.requests.push({sessionId:request.sessionId,revision:request.revision,width:request.width,height:request.height});
   const inject=probe.armed&&!probe.claimed&&request.sessionId!==probe.oldSession&&request.revision>0;
   if(inject)probe.claimed=true;
   const pending=original.call(this,request);
   if(!inject)return pending;
   // Let the real engine finish the requested dimensions, then reject exactly once before Reader commit.
   return pending.then(snapshot=>{probe.completedActualLayout={sessionId:snapshot.sessionId,revision:snapshot.revision,width:snapshot.width,height:snapshot.height,systems:snapshot.systems.length};probe.injected=true;throw new Error('injected: 首次新会话正式阅读器排版失败');});
  };
  const sample=()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);probe.phases.push({phase:data.importing?.phase,candidate:data.importing?.document?.id,sessionId:data.state.sessionId,layoutSessionId:data.reader?.layout?.sessionId,layoutRevision:data.reader?.layout?.revision});};
  probe.observer=new MutationObserver(sample);probe.observer.observe(document.querySelector('.practice-diagnostics pre'),{subtree:true,childList:true,characterData:true});sample();
 });
 stage='open-and-position-old-score';
 await page.getByLabel('本机已保存曲谱',{exact:true}).selectOption(oldId);await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
 await page.waitForFunction(id=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return data.document?.id===id&&data.importing?.phase==='ready'&&data.state.ready&&data.reader.layout?.revision>0&&!data.reader.pageInfo.preparing;},oldId,{timeout:75000});
 assert(await page.evaluate(()=>window.__layoutFailureProbe.requests.length>0),'requestLayout包装未绑定真实现有引擎实例');
 await page.getByLabel('播放速度',{exact:true}).selectOption('0.75');await inputProgress(5000);
 await page.waitForFunction(()=>{const state=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state;return state.speed===.75&&!state.playing&&Math.abs(state.position.milliseconds-5000)<1;});
 const old=await read(),oldSnapshot=await snapshot();assert(oldSnapshot.tick>0);assert.equal(oldSnapshot.speed,.75);report.before={documentId:old.document.id,snapshot:oldSnapshot,position:old.state.position,layout:old.reader.layout};
 await page.evaluate(sessionId=>{const probe=window.__layoutFailureProbe;probe.oldSession=sessionId;probe.armed=true;probe.phases=[];},oldSnapshot.sessionId);

 stage='inject-new-first-formal-layout';await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles(fixture);
 await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).importing?.phase==='failed',null,{timeout:75000});
 await page.waitForFunction(expected=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return data.state.ready&&!data.state.playing&&data.state.sessionId===expected&&data.reader.layout?.sessionId===expected&&data.reader.layout.revision>0&&data.reader.layout.revision===data.reader.requestedRevision&&!data.reader.pageInfo.preparing;},oldSnapshot.sessionId,{timeout:75000});
 const failed=await read(),restored=await snapshot();
 const probe=await page.evaluate(()=>{const p=window.__layoutFailureProbe;return {claimed:p.claimed,injected:p.injected,completedActualLayout:p.completedActualLayout,requests:p.requests,phases:p.phases,seekCalls:p.seekCalls};});
 assert(probe.claimed&&probe.injected,'没有执行约定的一次实际正式排版结果拒绝');assert(probe.completedActualLayout.revision>0);
 assert.equal(failed.importing.document.id,candidateId);assert.match(failed.importing.error,/已保存.*打开失败/);assert.match(failed.importing.error,/injected/);
 assert.equal(failed.document.id,old.document.id);assert.equal(restored.sessionId,oldSnapshot.sessionId);assert.equal(restored.speed,oldSnapshot.speed);assert(Math.abs(restored.tick-oldSnapshot.tick)<=1,'恢复后的权威播放器tick与旧快照不一致');
 assert(!probe.phases.some(frame=>frame.candidate===candidateId&&frame.phase==='ready'),'失败候选曾被提前公布ready');
 const saved=await readFile(path.join(session.data,'library',failed.importing.document.originalRef));assert.deepEqual(saved,original);
 let bad=false;try{await access(path.join(session.data,'library',`scores/${candidateId}/bad.json`));bad=true;}catch(error){if(error.code!=='ENOENT')throw error;}assert.equal(bad,false,'排版失败错误地标坏了有效正式原始谱');
 await page.waitForFunction(id=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).library.some(entry=>entry.id===id&&entry.status==='available'),candidateId);
 await page.waitForTimeout(500);assert.equal((await read()).state.playing,false);assert(Math.abs((await snapshot()).tick-restored.tick)<=1,'恢复暂停后tick漂移');
 report.failure={state:failed.importing,documentId:failed.document.id,snapshot:restored,position:failed.state.position,layout:{sessionId:failed.reader.layout.sessionId,revision:failed.reader.layout.revision},candidateSavedBytes:saved.length,candidateAvailable:true,badMarker:false,probe};

 stage='click-restored-formal-reader';
 const beat=page.locator('.reader-beat-hit').filter({hasNot:page.locator('[data-current-beat="true"]')}).first();
 const target=await beat.getAttribute('aria-label'),match=/第 (\d+) 小节第 (\d+) 拍/.exec(target);assert(match);
 await beat.click();await page.waitForFunction(expected=>{const position=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position;return position.barIndex===expected.bar&&position.beatIndex===expected.beat;},{bar:Number(match[1])-1,beat:Number(match[2])-1});
 const hitCalls=await page.evaluate(()=>window.__layoutFailureProbe.seekCalls);assert.equal(hitCalls,probe.seekCalls+1);
 assert.equal((await read()).state.playing,false);report.restoredReaderHit={target,seekBeatCalls:hitCalls,position:(await read()).state.position};
 await inputProgress(5000);await page.waitForFunction(tick=>Math.abs(JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.playbackTick-tick)<=1,oldSnapshot.tick);
 report.finalSnapshot=await snapshot();assert.equal((await read()).state.playing,false);report.passed=true;
 await page.screenshot({path:path.join(out,'failure-restored.png')});await writeFile(path.join(out,'result.json'),JSON.stringify(report,null,2));
 console.log(JSON.stringify({passed:true,injected:true,candidateAlreadySaved:report.candidateAlreadySaved,candidateId,oldSession:oldSnapshot.sessionId,oldTick:oldSnapshot.tick,restoredTick:restored.tick,speed:restored.speed,readerClickable:true}));
}catch(error){report.passed=false;report.stage=stage;report.error=error.stack;report.diagnostics=await read().catch(()=>null);await page.screenshot({path:path.join(out,'red.png')}).catch(()=>{});await writeFile(path.join(out,'red.json'),JSON.stringify(report,null,2));console.error(JSON.stringify({passed:false,injected:true,stage,error:error.message}));process.exitCode=1;}
finally{
 await page.evaluate(()=>{const p=window.__layoutFailureProbe;if(p){p.observer.disconnect();p.prototype.requestLayout=p.original;p.prototype.seekBeat=p.originalSeek;delete window.__layoutFailureProbe;}}).catch(()=>{});
 await browser.close();
}
