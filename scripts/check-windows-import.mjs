import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.env.YOUSHENGPU_PROJECT_ROOT||'D:/有声谱';
const artifacts=path.join(root,'artifacts/b1/windows-native');
const session=JSON.parse(await readFile(path.join(artifacts,'session.json'),'utf8'));
const mode=process.argv[2]||'local';
const browser=await chromium.connectOverCDP(session.cdp);
const page=browser.contexts().flatMap(context=>context.pages()).find(page=>new URL(page.url()).pathname==='/practice.html');
assert(page,'指定测试实例缺少实际应用主页面');
await mkdir(artifacts,{recursive:true});
let stage='attached';const report={kind:'Windows actual app on localhost development service',mode,executable:session.executable,pid:session.pid,native:true,packagedOffline:false,checks:[]};
const diagnostics=async()=>JSON.parse(await page.locator('.practice-diagnostics pre').textContent());
const ready=async(name)=>{
 await page.waitForFunction(expected=>{
  const pre=document.querySelector('.practice-diagnostics pre');if(!pre)return false;
  const data=JSON.parse(pre.textContent);
  return data.importing?.phase==='failed'||(data.importing?.phase==='ready'&&data.state.ready&&(!expected||data.document?.originalName===expected));
 },name,{timeout:75000});
 const value=await diagnostics();assert.equal(value.importing.phase,'ready',value.importing.error);return value;
};
const installAudioProbe=async()=>{
 await page.addInitScript(()=>{
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination,...args){
   if(destination instanceof AudioDestinationNode){
    const analyser=this.context.createAnalyser();analyser.fftSize=2048;
    connect.call(this,analyser);connect.call(analyser,destination);window.__importAudioProbe=analyser;return destination;
   }
   return connect.call(this,destination,...args);
  };
 });
 await page.reload();await page.locator('.practice-diagnostics pre').waitFor({state:'attached'});
};
const playCheck=async(label)=>{
 stage=`${label}:play`;
 const before=await diagnostics();await page.getByRole('button',{name:'播放',exact:true}).click();
 await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position?.milliseconds>700,null,{timeout:20000});
 const rms=await page.evaluate(async()=>{
  let peak=0;for(let i=0;i<20;i++){
   const analyser=window.__importAudioProbe;
   if(analyser){const values=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(values);peak=Math.max(peak,Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length));}
   await new Promise(resolve=>setTimeout(resolve,50));
  }return peak;
 });
 assert(rms>0.00001,`实际音频采样为空: ${rms}`);
 const playing=await diagnostics();await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.waitForTimeout(350);const paused=(await diagnostics()).state.position;
 await page.waitForTimeout(450);const later=(await diagnostics()).state.position;
 assert(Math.abs(later.playbackTick-paused.playbackTick)<10,'暂停后音乐位置仍推进');
 stage=`${label}:speed`;await page.getByLabel('播放速度',{exact:true}).selectOption('0.75');
 await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.speed===0.75);
 stage=`${label}:seek`;
 const target=Math.min(1000,Math.floor(playing.state.position.duration/4));
 await page.getByLabel('播放进度',{exact:true}).evaluate((input,value)=>{input.value=String(value);input.dispatchEvent(new Event('input',{bubbles:true}));},target);
 await page.waitForFunction(expected=>Math.abs(JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.milliseconds-expected)<120,target);
 const sought=await diagnostics();
 report.checks.push({label,sessionId:before.state.sessionId,rms,playingTick:playing.state.position.playbackTick,pausedTick:paused.playbackTick,laterTick:later.playbackTick,speed:sought.state.speed,seekMilliseconds:sought.state.position.milliseconds,duration:sought.state.position.duration});
};
try{
 assert(await page.evaluate(()=>Boolean(window.__TAURI_INTERNALS__)),'页面未处于实际 Tauri WebView');
 if(mode==='local'){
  await installAudioProbe();stage='local:file-input';
  const fixture=path.join(root,'artifacts/private-samples/upstream-repeats.gp5');
  const initial=await diagnostics(),original=await readFile(fixture),digest=createHash('sha256').update(original).digest('hex');
  const expectedCount=initial.library.some(item=>item.id===`gp-${digest}`)?initial.library.length:initial.library.length+1;
  await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles(fixture);
  const imported=await ready('upstream-repeats.gp5');stage='local:persistence';
  const saved=await readFile(path.join(session.data,'library',imported.document.originalRef));
  assert.deepEqual(saved,original);assert.equal(imported.document.sha256,createHash('sha256').update(original).digest('hex'));
  await page.waitForFunction(count=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).library.length===count,expectedCount);
  const count=(await diagnostics()).library.length;
  await playCheck('local');
  stage='local:duplicate';await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles(fixture);await ready('upstream-repeats.gp5');
  assert.equal((await diagnostics()).library.length,count,'重复内容错误新增正式记录');
  report.documentId=imported.document.id;report.sha256=imported.document.sha256;report.libraryCount=count;report.originalBytes=saved.length;report.duplicateStable=true;
 }else if(mode==='source'){
  if(!await page.evaluate(()=>Boolean(window.__importAudioProbe)))await installAudioProbe();
  stage='source:normal-ui-submit';await page.getByLabel('有谱么单首曲谱链接',{exact:true}).fill('https://yopu.co/view/6PMV0bzp');
  await page.getByRole('button',{name:'从有谱么导入',exact:true}).click();
  const imported=await ready('6PMV0bzp.yopu.json');stage='source:persistence';
  const saved=await readFile(path.join(session.data,'library',imported.document.originalRef));
  const pack=JSON.parse(saved.toString('utf8'));assert.equal(pack.source.id,'6PMV0bzp');
  if(pack.metadata.totalBarNum!==undefined)assert.equal(pack.metadata.totalBarNum,99);
  const model=await page.evaluate(async bytes=>{
   const {prepareScore}=await import('/src/engine/alphatab/prepare-score.ts');const value=prepareScore(Uint8Array.from(bytes),'6PMV0bzp.yopu.json');return {barCount:value.barCount,noteCount:value.prepared.summary.noteCount};
  },[...saved]);assert.equal(model.barCount,99);
  await playCheck('source');report.documentId=imported.document.id;report.sha256=imported.document.sha256;report.barCount=model.barCount;report.noteCount=model.noteCount;report.originalBytes=saved.length;
 }else if(mode==='tempo'){
  await page.reload();await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).library.filter(entry=>entry.status==='available').length>=2);
  const entries=(await diagnostics()).library.filter(entry=>entry.status==='available');
  for(const entry of entries){
   stage=`tempo:open:${entry.id}`;await page.getByLabel('本机已保存曲谱',{exact:true}).selectOption(entry.id);await page.getByRole('button',{name:'打开曲谱',exact:true}).click();await ready();
   const rates=[];
   for(const speed of ['1','0.75']){
    stage=`tempo:measure:${entry.id}:${speed}`;await page.getByLabel('播放速度',{exact:true}).selectOption(speed);
    await page.getByLabel('播放进度',{exact:true}).evaluate(input=>{input.value='1000';input.dispatchEvent(new Event('input',{bubbles:true}));});
    await page.getByRole('button',{name:'播放',exact:true}).click();
    await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.milliseconds>1150);
    rates.push(await page.evaluate(async()=>{
     const initial=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position,start=initial.milliseconds,wall=performance.now();
     await new Promise(resolve=>setTimeout(resolve,1500));
     const final=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position,end=final.milliseconds;
     return {speed:JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.speed,start,end,startTick:initial.playbackTick,endTick:final.playbackTick,duration:final.duration,elapsedMilliseconds:end-start,wallMilliseconds:performance.now()-wall,ticksPerWallMillisecond:(final.playbackTick-initial.playbackTick)/(performance.now()-wall)};
    }));
    await page.getByRole('button',{name:'暂停',exact:true}).click();
    await page.waitForFunction(()=>!JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.playing);
   }
   const relative=rates[1].ticksPerWallMillisecond/rates[0].ticksPerWallMillisecond;
   report.checks.push({id:entry.id,rates,relativeSlowRate:relative});
   assert(relative>.55&&relative<.9,`75%速度未改变真实音乐推进速率: ${relative}`);
   assert(Math.abs(rates[1].duration-rates[0].duration/.75)<1,'75%总时长未与实际演奏时间坐标保持一致');
  }
 }else if(mode==='offline'){
  const blocked=[];await page.context().route('**/*',route=>{
   const url=new URL(route.request().url());
   if(['http:','https:'].includes(url.protocol)&&!['127.0.0.1','localhost','ipc.localhost'].includes(url.hostname)){blocked.push(url.origin);return route.abort('internetdisconnected');}
   return route.continue();
  });
  await installAudioProbe();stage='offline:saved-list';
  await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).library.some(item=>item.status==='available'));
  const saved=(await diagnostics()).library.filter(item=>item.status==='available');assert(saved.length>=2,'重启后缺少GP5或来源保存记录');
  for(const entry of saved){
   stage=`offline:open:${entry.id}`;await page.getByLabel('本机已保存曲谱',{exact:true}).selectOption(entry.id);await page.getByRole('button',{name:'打开曲谱',exact:true}).click();await ready();await playCheck(`offline:${entry.id}`);
  }
  report.offline={outsideHttpBlocked:true,blockedOrigins:[...new Set(blocked)],localhostRetained:true,reopened:saved.length};
 }else throw new Error(`Unknown test mode: ${mode}`);
 stage='complete';report.passed=true;
 await page.screenshot({path:path.join(artifacts,`import-${mode}.png`)});
 await writeFile(path.join(artifacts,`import-${mode}.json`),JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
}catch(error){
 report.passed=false;report.stage=stage;report.error=error.stack;report.diagnostics=await diagnostics().catch(()=>null);
 await page.screenshot({path:path.join(artifacts,`import-${mode}-red.png`)}).catch(()=>{});
 await writeFile(path.join(artifacts,`import-${mode}-red.json`),JSON.stringify(report,null,2));
 console.error(JSON.stringify({passed:false,stage,error:error.message}));process.exitCode=1;
}finally{await browser.close();}
