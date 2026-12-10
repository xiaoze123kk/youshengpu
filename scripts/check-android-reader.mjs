import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {assertLayoutCoverage,isExpectedTeardownFailure} from './reader-smoke-assertions.mjs';

const endpoint=process.env.READER_CDP_ENDPOINT;
if(!endpoint&&!process.argv.includes('--headless-check'))throw new Error('请提供专用安卓WebView CDP端点；桌面脚本预检需显式 --headless-check');
const outputRoot=process.env.ANDROID_READER_OUTPUT_DIR||'D:/有声谱/artifacts/b0/android-reader';
const output=path.join(outputRoot,endpoint?'android-webview':'headless-preflight');
const temporary='D:/有声谱/.cache/android-reader-tmp';
await fs.mkdir(output,{recursive:true});await fs.mkdir(temporary,{recursive:true});
process.env.TEMP=temporary;process.env.TMP=temporary;
process.env.PLAYWRIGHT_BROWSERS_PATH='D:/有声谱/.cache/ms-playwright';
const {chromium}=await import('@playwright/test');
const browser=endpoint?await chromium.connectOverCDP(endpoint):await chromium.launch({headless:true,args:['--mute-audio'],downloadsPath:temporary,tracesDir:temporary});
const targets=endpoint?browser.contexts().flatMap(context=>context.pages()):[];
const page=endpoint?(targets.length===1?targets[0]:targets.find(page=>/tauri|127\.0\.0\.1:5187/.test(page.url()))):await browser.newPage({viewport:{width:1440,height:1000}});
if(!page)throw new Error('专用安卓端点没有明确的测试WebView目标');
page.setDefaultTimeout(45000);
const base=process.env.READER_SPIKE_BASE_URL||'http://127.0.0.1:5187';
const report={passed:false,kind:endpoint?'Android installed-app WebView with dev content via adb reverse':'desktop headless script preflight only',serial:process.env.ANDROID_READER_SERIAL||null,base,device:null,samples:[],errors:[],consoleErrors:[],requests:[],teardownRequests:[],limits:['B0 spike only; not production B02','dev-server content does not prove bundled offline resources','synthesized sample RMS does not prove speaker output','emulator does not replace physical tablet or phone']};
let succeeded=false;
let generation=0;const requestGenerations=new WeakMap();
page.on('pageerror',error=>report.errors.push(error.message));
page.on('console',message=>{if(message.type()==='error')report.consoleErrors.push(message.text());});
page.on('request',request=>requestGenerations.set(request,generation));
page.on('requestfailed',request=>{const failure=request.failure()?.errorText,startedGeneration=requestGenerations.get(request),item={url:request.url(),failure,startedGeneration,currentGeneration:generation};(isExpectedTeardownFailure(failure,startedGeneration,generation)?report.teardownRequests:report.requests).push(item);});
await page.addInitScript(()=>{
 window.readerNativeFeatures={promiseWithResolvers:typeof Promise.withResolvers==='function',objectHasOwn:typeof Object.hasOwn==='function',arrayAt:typeof Array.prototype.at==='function',symbolDisposeNative:typeof Symbol.dispose==='symbol',resizeObserver:'ResizeObserver' in window,domPoint:'DOMPoint' in window,svgBBox:typeof SVGGraphicsElement.prototype.getBBox==='function',svgMatrix:typeof SVGGraphicsElement.prototype.getCTM==='function',fonts:'fonts' in document,floatAudioSamples:typeof AnalyserNode.prototype.getFloatTimeDomainData==='function'};
 window.readerAudioContextCount=0;const NativeAudioContext=window.AudioContext;
 window.AudioContext=new Proxy(NativeAudioContext,{construct(target,args,newTarget){window.readerAudioContextCount++;return Reflect.construct(target,args,newTarget);}});
 const original=AudioNode.prototype.connect;
 AudioNode.prototype.connect=function(destination,...rest){
  if(destination instanceof AudioDestinationNode){
   const analyser=this.context.createAnalyser();analyser.fftSize=2048;
   original.call(this,analyser);original.call(analyser,destination);window.readerAudioAnalyser=analyser;return destination;
  }
  return original.call(this,destination,...rest);
 };
});
try{
 for(const sample of ['repeats','yopu']){
  generation++;
  const query=sample==='repeats'?'sample=repeats&width=300&height=180':'sample=yopu&width=570&height=660';
  await page.goto(`${base}/reader-spike.html?${query}`);
  await page.locator('#spike-layout[data-ready="true"]').waitFor();await page.waitForFunction(()=>window.readerSpike.ready);
  const device=await page.evaluate(()=>({userAgent:navigator.userAgent,secureContext:isSecureContext,audioWorklet:'AudioWorkletNode' in window,width:innerWidth,height:innerHeight,dpr:devicePixelRatio,nativeFeatures:window.readerNativeFeatures,symbolDisposeAfterEngine:typeof Symbol.dispose==='symbol'}));
  if(endpoint){assert.match(device.userAgent,/Android/);assert.match(device.userAgent,/\bwv\b/);}assert(device.secureContext);assert(device.audioWorklet);report.device=device;
  for(const [feature,supported] of Object.entries(device.nativeFeatures))if(feature!=='symbolDisposeNative')assert(supported,`WebView缺少必需能力：${feature}`);assert(device.symbolDisposeAfterEngine);
  const initial=await page.evaluate(()=>window.readerSpike);
  assert.equal(initial.apiInstances,1);assert.equal(await page.locator('#engine.alphaTab').count(),1);assert(initial.midiUnchanged);assert(initial.pageCount>=2);
  assertLayoutCoverage(initial,sample==='repeats'?5:99);
  if(sample==='repeats'){
   assert.equal(initial.allBars.length,5);assert.deepEqual(initial.playbackOrder.map(entry=>entry.barIndex),[0,1,0,2,3,0,1,0,4]);assert(initial.alternateEndings.some(value=>value>0));
  }else{assert.equal(initial.allBars.length,99);assert(initial.xCount>0);assert(initial.numberCount>0);}
  const font=await page.locator('.spike-page svg text').evaluateAll(elements=>{const glyph=elements.find(e=>/[\uE000-\uF8FF]/.test(e.textContent));return glyph?getComputedStyle(glyph).fontFamily:null;});assert.equal(font,'alphaTab');
  const positions=[];
  const occurrences=sample==='repeats'?initial.playbackOrder:[initial.playbackOrder[0],initial.playbackOrder[Math.floor(initial.playbackOrder.length/2)],initial.playbackOrder.at(-1)];
  for(const occurrence of occurrences){
   const tick=occurrence.start+Math.min(10,Math.max(1,occurrence.end-occurrence.start-1));
   await page.getByLabel('验证播放tick').fill(String(tick));
   await page.waitForFunction(expected=>window.readerSpike.barIndex===expected.barIndex&&window.readerSpike.occurrenceIndex===expected.occurrenceIndex&&Math.abs(window.readerSpike.tick-expected.tick)<2,{...occurrence,tick});
   await page.waitForFunction(expected=>document.querySelector('.spike-cursor')?.parentElement?.dataset.barIndex===String(expected),occurrence.barIndex);
   const position=await page.evaluate(()=>({tick:window.readerSpike.tick,barIndex:window.readerSpike.barIndex,occurrenceIndex:window.readerSpike.occurrenceIndex,page:window.readerSpike.positionPage}));assert.equal(position.page,occurrence.page);positions.push(position);
  }
  await page.getByLabel('验证播放tick').fill('0');await page.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>window.readerSpike.playing&&window.readerSpike.tick>100);
  const rms=await page.evaluate(async()=>{let peak=0;for(let i=0;i<30;i++){const analyser=window.readerAudioAnalyser;if(analyser){const values=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(values);peak=Math.max(peak,Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length));}await new Promise(resolve=>setTimeout(resolve,50));}return peak;});
  assert(rms>.00001,`没有检测到实际合成音频：${rms}`);assert.equal(await page.locator('.spike-cursor').count(),1);
  const audioContexts=await page.evaluate(()=>window.readerAudioContextCount);assert.equal(audioContexts,1);
  const playing=await page.evaluate(()=>({tick:window.readerSpike.tick,barIndex:window.readerSpike.barIndex,page:window.readerSpike.positionPage}));
  await page.getByRole('button',{name:'暂停',exact:true}).click();await page.waitForFunction(()=>!window.readerSpike.playing);
  const paused=await page.evaluate(()=>window.readerSpike.tick);await page.waitForTimeout(350);assert(Math.abs((await page.evaluate(()=>window.readerSpike.tick))-paused)<5);
  await page.screenshot({path:path.join(output,`${sample}.png`)});
  report.samples.push({sample,bars:initial.allBars.length,systems:initial.systemCount,fragments:initial.fragmentCount,pages:initial.pageCount,coverage:{sourceSystems:initial.sourceSystemIndices,pagedSystems:initial.allSystems,sourceBars:initial.sourceBarIndices,pagedBars:initial.allBars,exactIdentityOrder:true},apiInstances:initial.apiInstances,audioContexts,midiUnchanged:initial.midiUnchanged,musicFont:font,x:initial.xCount,numbers:initial.numberCount,positions,playing,pausedTick:paused,synthesizedRms:rms});
 }
 assert.deepEqual(report.errors,[]);assert.deepEqual(report.consoleErrors,[]);assert.deepEqual(report.requests,[]);report.passed=true;succeeded=true;
}catch(error){report.failure={name:error.name,message:error.message};try{await page.screenshot({path:path.join(output,'failure.png')});}catch{}throw error;}
finally{
 await fs.writeFile(path.join(output,'reader-smoke.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 if(!endpoint)await browser.close();else setTimeout(()=>process.exit(succeeded?0:1),0);
}
