import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium,expect}=await import('@playwright/test');
// Sample the actual UI's output before a zero-gain connection isolates the speakers.
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
page.on('pageerror',error=>errors.push(error.message));
await page.addInitScript(()=>{
 const connect=AudioNode.prototype.connect;window.probe={phase:'silent',taps:[],samples:[]};
 AudioNode.prototype.connect=function(destination,...args){
  if(destination instanceof AudioDestinationNode){
   const analyser=this.context.createAnalyser(),mute=this.context.createGain();mute.gain.value=0;
   connect.call(this,analyser);connect.call(analyser,mute);connect.call(mute,destination);
   window.probe.taps.push({analyser,phase:window.probe.phase});return destination;
  }
  return connect.call(this,destination,...args);
 };
 setInterval(()=>{for(const tap of window.probe.taps){const data=new Float32Array(tap.analyser.fftSize);tap.analyser.getFloatTimeDomainData(data);window.probe.samples.push({phase:window.probe.phase,connectionPhase:tap.phase,peak:Math.max(...data.map(Math.abs))});}},10);
});
const state=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent).state);
try{
 await page.route('**/src/engine/alphatab/practice-engine.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('measurement.classList.add(','window.singEngine=this;window.singInstances=(window.singInstances||0)+1;measurement.classList.add(')});});
 await page.goto('http://127.0.0.1:5173/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:30000});
 await page.getByLabel('画面移动',{exact:true}).selectOption('continuous');
 await page.evaluate(()=>window.singEngine.seekTick(window.singEngine.performances(17)[0].startTick+120));
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();await page.waitForTimeout(250);
 const positions=await page.evaluate(()=>new Promise(resolve=>{
  const samples=[],start=performance.now();
  const sample=()=>{const node=document.querySelector('.reader-view'),state=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state;samples.push({time:performance.now()-start,top:node.scrollTop,tick:state.position.playbackTick,bar:state.position.barIndex});if(performance.now()-start<1500)requestAnimationFrame(sample);else resolve(samples);};sample();
 }));
 assert(positions.length>20);assert(positions.at(-1).tick>positions[0].tick);assert(positions.at(-1).top>positions[0].top+2);
 const deltas=positions.slice(1).map((s,index)=>s.top-positions[index].top);assert(Math.min(...deltas)>=-1);assert(Math.max(...deltas)<15,'正常滚动出现突跳');
 await page.getByLabel('演奏速度',{exact:true}).fill('75');assert.equal((await state()).speed,.75);
 await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();
 const paused=await page.locator('.reader-view').evaluate(node=>node.scrollTop);await page.waitForTimeout(250);assert.equal(await page.locator('.reader-view').evaluate(node=>node.scrollTop),paused);
 await page.getByLabel('画面移动',{exact:true}).selectOption('line');await page.getByLabel('画面移动',{exact:true}).selectOption('continuous');
 const jumps=[];
 for(const [bar,occurrence,nextBar,nextOccurrence] of [[32,0,9,1],[26,1,33,0],[34,0,35,0]]){
  await page.evaluate(({bar,occurrence})=>window.singEngine.seekTick(window.singEngine.performances(bar)[occurrence].endTick-240),{bar,occurrence});
  await page.getByRole('button',{name:'继续跟谱',exact:true}).click();
  await expect.poll(async()=>{const s=await state();return [s.position.barIndex,s.position.occurrenceIndex];}).toEqual([nextBar,nextOccurrence]);
  await expect(page.locator('.reader-current-beat')).toBeInViewport();await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();jumps.push((await state()).position);
 }
 await page.screenshot({path:'artifacts/continuous-follow/reader.png'});
 const silent=await page.evaluate(()=>window.probe.samples.filter(s=>s.phase==='silent'));assert(silent.length>100);assert.equal(Math.max(...silent.map(s=>s.peak)),0);
 await page.evaluate(()=>{window.probe.phase='audible';window.singEngine.seekTick(0);});await page.getByRole('button',{name:'播放曲谱',exact:true}).click();await page.waitForTimeout(800);
 const audible=await page.evaluate(()=>window.probe.samples.filter(s=>s.phase==='audible'));assert(Math.max(...audible.map(s=>s.peak))>.0001);
 await page.evaluate(()=>{window.probe.phase='switching';});await page.getByRole('button',{name:'继续跟谱',exact:true}).click();await page.waitForTimeout(300);
 const switching=await page.evaluate(()=>window.probe.samples.filter(s=>s.phase==='switching'&&s.connectionPhase==='switching'));assert(switching.length>10);assert.equal(Math.max(...switching.map(s=>s.peak)),0);
 assert.equal(await page.evaluate(()=>window.singInstances),1);assert.deepEqual(errors,[]);
 const result={passed:true,browser:'isolated headless Chromium; no --mute-audio; output analyser then zero-gain isolation',positions,maxFrameDelta:Math.max(...deltas),jumps,silentSamples:silent.length,silentPeak:Math.max(...silent.map(s=>s.peak)),audiblePeak:Math.max(...audible.map(s=>s.peak)),switchingPeak:Math.max(...switching.map(s=>s.peak)),errors};
 await fs.writeFile('artifacts/continuous-follow/real-ui.json',JSON.stringify(result,null,2));console.log(JSON.stringify({...result,positions:`${positions.length} frame samples`},null,2));
}finally{await browser.close();}
