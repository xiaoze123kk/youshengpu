import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {assertLayoutCoverage} from './reader-smoke-assertions.mjs';
const {chromium}=await import('playwright');
const output='D:/有声谱/artifacts/b2-reader/windows-native';await mkdir(output,{recursive:true});
const browser=await chromium.connectOverCDP(process.argv[2]||'http://127.0.0.1:9337');
const page=browser.contexts().flatMap(context=>context.pages()).find(page=>new URL(page.url()).pathname==='/practice.html');
assert(page,'Exclusive native practice page must exist');
const errors=[],checks=[];let stage='attach';page.on('pageerror',error=>errors.push(error.message));
const read=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent));
async function screenshot(file){const session=await page.context().newCDPSession(page);try{const result=await session.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await writeFile(file,Buffer.from(result.data,'base64'));}finally{await session.detach();}}
async function settled(){
 await page.locator('.reader-view[aria-busy="false"] .reader-paper').first().waitFor({timeout:60000});
 await page.waitForFunction(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return !data.reader.pageInfo.preparing&&data.reader.layout?.revision===data.reader.requestedRevision;},null,{timeout:60000});
 return read();
}
function cover(data){
 const {layout,pages,modelBarIndices}=data.reader;
 assert.equal(layout.sessionId,data.state.sessionId);assert.equal(layout.revision,data.reader.requestedRevision);
 assertLayoutCoverage({systemCount:layout.systems.length,sourceSystemIndices:layout.systems.map(row=>row.index),sourceBarIndices:modelBarIndices,allSystems:pages.flatMap(p=>p.systemIndices),allBars:pages.flatMap(p=>p.barIndices)},99);
 return {revision:layout.revision,bars:modelBarIndices.length,systems:layout.systems.length,pages:pages.length,columns:data.reader.pageInfo.columns};
}
try{
 await page.locator('.practice-diagnostics pre').waitFor({state:'attached',timeout:15000});
 assert(await page.evaluate(()=>Boolean(window.__TAURI_INTERNALS__)&&!window.__readerStorageHarness),'Must be actual native IPC, without browser storage harness');
 if(await page.getByRole('button',{name:'暂停',exact:true}).count())await page.getByRole('button',{name:'暂停',exact:true}).click();
 stage='install read-only public engine instrumentation';
 await page.evaluate(async()=>{
  const app=await (await fetch('/src/app/practice.tsx')).text(),engineUrl=app.match(/from\s+["']([^"']*\/practice-engine\.ts[^"']*)["']/)?.[1];
  if(!engineUrl)throw new Error('Cannot resolve current HMR engine identity');
  const {PracticeEngine}=await import(engineUrl);
  const source=await (await fetch(engineUrl)).text();
  const alphaUrl=source.match(/from\s+["']([^"']*alphatab[^"']*)["']/i)?.[1];if(!alphaUrl)throw new Error('Cannot find actual alphaTab module');
  const alpha=await import(alphaUrl);const originals={};
  const probe=window.__b2ReaderNative={calls:{},activeLayouts:0,maxLayouts:0,analyser:null,engine:null};
  for(const name of ['activate','restore','requestLayout','seekBeat','seekTick','seekTime']){
   const original=PracticeEngine.prototype[name];originals[name]=original;
   PracticeEngine.prototype[name]=function(...args){
    probe.calls[name]=(probe.calls[name]||0)+1;probe.engine=this;
    if(name!=='requestLayout')return original.apply(this,args);
    probe.activeLayouts++;probe.maxLayouts=Math.max(probe.maxLayouts,probe.activeLayouts);
    return original.apply(this,args).finally(()=>probe.activeLayouts--);
   };
  }
  probe.midi=()=>{const score=probe.engine.snapshot().prepared.score,file=new alpha.midi.MidiFile();new alpha.midi.MidiFileGenerator(score,new alpha.Settings(),new alpha.midi.AlphaSynthMidiFileHandler(file)).generate();return JSON.stringify(file.tracks.map(track=>track.events));};
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination,...args){
   if(destination instanceof AudioDestinationNode){const analyser=this.context.createAnalyser();analyser.fftSize=2048;connect.call(this,analyser);connect.call(analyser,destination);probe.analyser=analyser;return destination;}
   return connect.call(this,destination,...args);
  };
  probe.restore=()=>{Object.assign(PracticeEngine.prototype,originals);AudioNode.prototype.connect=connect;};
 });
 stage='import native real99';
 await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles('D:/有声谱/artifacts/private-samples/6PMV0bzp.yopu.json');
 await page.waitForFunction(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return window.__b2ReaderNative.calls.activate===1&&data.state.ready&&data.importing?.phase==='ready'&&data.document?.originalName==='6PMV0bzp.yopu.json';},null,{timeout:75000});
 let data=await settled();const session=data.state.sessionId,originalMidi=await page.evaluate(()=>window.__b2ReaderNative.midi());
 checks.push({stage,coverage:cover(data),session});
 assert.equal(await page.evaluate(()=>window.__b2ReaderNative.calls.activate),1,'Instrumentation must observe exactly one actual activation');
 stage='right page exact beat';
 await page.getByLabel('阅读方式',{exact:true}).selectOption('double');await page.getByLabel('谱面大小',{exact:true}).selectOption('1');data=await settled();
 assert.equal(data.reader.pageInfo.columns,2);
 const target=page.locator('.reader-paper').nth(1).locator('.reader-beat-hit').first(),label=await target.getAttribute('aria-label'),bar=Number(label.match(/第 (\d+) 小节/)[1])-1;
 await target.click();await page.waitForFunction(index=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position?.barIndex===index,bar);
 data=await read();checks.push({stage,bar,tick:data.state.position.playbackTick,session:data.state.sessionId});
 stage='blank does not seek';const beforeBlank=data.state.position.playbackTick;
 await page.locator('.reader-paper').first().evaluate(paper=>{const rect=paper.querySelector('.reader-page-content').getBoundingClientRect();paper.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:rect.left+2,clientY:rect.top+2,detail:1}));});
 await page.waitForTimeout(180);assert.equal((await read()).state.position.playbackTick,beforeBlank);
 stage='native mode and size relayout retains position';
 for(const mode of ['single','double','auto'])for(const scale of ['0.75','1','1.25','1.5','2','1']){
  await page.getByLabel('阅读方式',{exact:true}).selectOption(mode);await page.getByLabel('谱面大小',{exact:true}).selectOption(scale);data=await settled();
  assert.equal(data.state.sessionId,session);assert.equal(data.state.position.playbackTick,beforeBlank);
  assert.equal(await page.evaluate(()=>window.__b2ReaderNative.midi()),originalMidi,'Display must not mutate MIDI');
  checks.push({mode,scale,coverage:cover(data),tick:data.state.position.playbackTick});
 }
 stage='playback stays authoritative during relayout';
 await page.getByLabel('播放速度',{exact:true}).selectOption('0.75');await page.getByRole('button',{name:'播放',exact:true}).click();
 const playStart=(await read()).state.position.playbackTick;
 for(const scale of ['1.5','0.75','2','1.25','1'])await page.getByLabel('谱面大小',{exact:true}).selectOption(scale);
 data=await settled();
 const rms=await page.evaluate(async()=>{let peak=0;for(let index=0;index<20;index++){const analyser=window.__b2ReaderNative.analyser;if(analyser){const values=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(values);peak=Math.max(peak,Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length));}await new Promise(resolve=>setTimeout(resolve,50));}return peak;});
 data=await read();assert(data.state.playing);assert.equal(data.state.speed,.75);assert.equal(data.state.sessionId,session);assert(data.state.position.playbackTick>playStart);assert(rms>.00001);
 await page.getByRole('button',{name:'暂停',exact:true}).click();await page.waitForTimeout(300);
 const probe=await page.evaluate(()=>({calls:window.__b2ReaderNative.calls,maxLayouts:window.__b2ReaderNative.maxLayouts,midi:window.__b2ReaderNative.midi(),font:[...document.querySelectorAll('.reader-paper svg text')].filter(node=>/[\uE000-\uF8FF]/.test(node.textContent)).slice(0,3).map(node=>getComputedStyle(node).fontFamily),x:document.querySelectorAll('.reader-paper [data-tab-symbol="X"]').length}));
 assert.equal(probe.calls.activate,1);assert.equal(probe.calls.restore||0,0);assert.equal(probe.maxLayouts,1);assert.equal(probe.midi,originalMidi);assert(probe.font.length>0);assert(probe.font.every(font=>font==='alphaTab'));assert(probe.x>0);
 delete probe.midi;checks.push({stage,rms,playStart,playEnd:data.state.position.playbackTick,probe});
 assert.deepEqual(errors,[]);await settled();await screenshot(`${output}/reader-native.png`);
 await writeFile(`${output}/results.json`,JSON.stringify({passed:true,kind:'Actual Windows Tauri WebView via CDP, real native private storage, development localhost service; not packaged offline verification',checks,errors},null,2));
 console.log(JSON.stringify({passed:true,checks:checks.length,rms,probe}));
}catch(error){await writeFile(`${output}/failure.json`,JSON.stringify({passed:false,stage,error:String(error),stack:error.stack,checks,errors,diagnostics:await read().catch(()=>null)},null,2));await screenshot(`${output}/failure.png`).catch(()=>{});throw error;}
finally{await page.evaluate(()=>window.__b2ReaderNative?.restore()).catch(()=>{});await browser.close();}
