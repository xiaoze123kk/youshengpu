import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium}=await import('@playwright/test');
const browser=await chromium.launch({headless:true});
const page=await browser.newPage();
await page.addInitScript(()=>{
 const connect=AudioNode.prototype.connect;
 window.audioProbe={taps:[],samples:[],phase:'initial'};
 AudioNode.prototype.connect=function(destination,...args){
  if(destination instanceof AudioDestinationNode){
   const analyser=this.context.createAnalyser(),mute=this.context.createGain();mute.gain.value=0;
   connect.call(this,analyser);connect.call(analyser,mute);connect.call(mute,destination);
   window.audioProbe.taps.push({analyser,phase:window.audioProbe.phase});return destination;
  }
  return connect.call(this,destination,...args);
 };
 setInterval(()=>{
  for(const {analyser:tap,phase} of window.audioProbe.taps){const data=new Float32Array(tap.fftSize);tap.getFloatTimeDomainData(data);
   window.audioProbe.samples.push({phase:window.audioProbe.phase,connectionPhase:phase,time:performance.now(),contextState:tap.context.state,peak:Math.max(...data.map(Math.abs))});}
 },10);
});
try{
 await page.goto('http://127.0.0.1:5173/');
 await page.evaluate(async()=>{
  const {PracticeEngine}=await import('/src/engine/alphatab/practice-engine.ts');
  const {prepareScore}=await import('/src/engine/alphatab/prepare-score.ts');
  const bytes=new Uint8Array(await(await fetch('/local-library/wXmgLLzp.yopu.json')).arrayBuffer());
  const {prepared}=prepareScore(bytes,'wXmgLLzp.yopu.json');
  const host=document.createElement('div'),measure=document.createElement('div');host.style.width='800px';document.body.append(host,measure);
  const probe={states:[],errors:[],layout:null};
  const engine=new PracticeEngine(host,measure,state=>probe.states.push(state),layout=>probe.layout=layout,error=>probe.errors.push(error));
  window.singProbe={probe,engine};await engine.activate(prepared,'verify-silent',new AbortController().signal,()=>{});
 });
 const jumps=[];
 for(const [bar,occurrence,nextBar,nextOccurrence] of [[32,0,9,1],[26,1,33,0],[34,0,35,0]]){
  const before=await page.evaluate(({bar,occurrence})=>{
   const {engine}=window.singProbe,step=engine.performances(bar).find(s=>s.occurrenceIndex===occurrence);
   window.audioProbe.phase='silent';engine.seekTick(step.endTick-240);engine.startSingAlong();return step;
  },{bar,occurrence});
  await page.waitForFunction(({nextBar,nextOccurrence})=>{const state=window.singProbe.probe.states.at(-1);return state.position.barIndex===nextBar&&state.position.occurrenceIndex===nextOccurrence;},{nextBar,nextOccurrence},{timeout:6000});
  await page.evaluate(()=>window.singProbe.engine.pause());await page.waitForTimeout(120);
  jumps.push(await page.evaluate(()=>window.singProbe.probe.states.at(-1)));
  assert.equal(jumps.at(-1).transport,'singAlong');assert.equal(jumps.at(-1).position.barIndex,nextBar);assert.equal(jumps.at(-1).position.occurrenceIndex,nextOccurrence);assert(jumps.at(-1).position.playbackTick>before.startTick);
 }
 await page.evaluate(()=>{window.singProbe.engine.seekTick(0);window.audioProbe.phase='silent';window.singProbe.engine.startSingAlong();});
 await page.waitForTimeout(700);
 await page.evaluate(()=>{const {engine}=window.singProbe;engine.pause();engine.speed(.75);engine.startSingAlong();});await page.waitForTimeout(500);
 const silent=await page.evaluate(()=>{window.singProbe.engine.pause();return {samples:window.audioProbe.samples.filter(s=>s.phase==='silent'),errors:window.singProbe.probe.errors};});
 assert(silent.samples.length>20);assert(Math.max(...silent.samples.map(s=>s.peak))<1e-7,'静音输出包含声音');assert.deepEqual(silent.errors,[]);
 await page.evaluate(()=>{const {engine}=window.singProbe;const order=engine.snapshot().prepared.score.masterBars;const last=engine.performances(order.length-1).at(-1);engine.seekTick(last.endTick-240);engine.startSingAlong();});
 await page.waitForFunction(()=>window.singProbe.probe.states.at(-1).finished,{timeout:6000});
 const ending=await page.evaluate(()=>{const {engine,probe}=window.singProbe;const ended=probe.states.at(-1);engine.startSingAlong();const restarted=engine.snapshot();engine.pause();return {ended,restarted:{tick:restarted.tick,finished:restarted.finished}};});
 assert.equal(ending.ended.position.barIndex,60,'曲终应停在最后一小节');
 assert.equal(ending.restarted.tick,0);assert.equal(ending.restarted.finished,false);
 await page.evaluate(()=>{window.audioProbe.phase='audible';window.singProbe.engine.seekTick(0);window.singProbe.engine.play();});await page.waitForTimeout(1000);
 const audible=await page.evaluate(()=>{window.singProbe.engine.pause();return window.audioProbe.samples.filter(s=>s.phase==='audible');});
 assert(Math.max(...audible.map(s=>s.peak))>.0001,'正对照没有捕获声音，采样无效');
 await page.evaluate(()=>{window.audioProbe.phase='switching';window.singProbe.engine.startSingAlong();});await page.waitForTimeout(400);
 const switching=await page.evaluate(()=>{window.singProbe.engine.pause();return window.audioProbe.samples.filter(s=>s.phase==='switching'&&s.connectionPhase==='switching');});
 await fs.writeFile('artifacts/sing-along/switching-samples.json',JSON.stringify(switching,null,2));
 assert(Math.max(...switching.map(s=>s.peak))<1e-7,'有声切换弹唱后仍然有声音');
 await page.evaluate(async()=>{const {prepareScore}=await import('/src/engine/alphatab/prepare-score.ts');const bytes=new Uint8Array(await(await fetch('/local-library/BXjDZdxp.yopu.json')).arrayBuffer());const {prepared}=prepareScore(bytes,'BXjDZdxp.yopu.json');await window.singProbe.engine.activate(prepared,'tempo-silent',new AbortController().signal,()=>{});});
 const tempoTransitions=[];
 for(const bar of [52,53]){
  await page.evaluate(bar=>{const e=window.singProbe.engine;e.seekTick(e.performances(bar)[0].endTick-240);e.startSingAlong();},bar);
  await page.waitForFunction(bar=>window.singProbe.probe.states.at(-1).position.barIndex===bar+1,bar,{timeout:6000});
  tempoTransitions.push(await page.evaluate(()=>{window.singProbe.engine.pause();return window.singProbe.probe.states.at(-1).position;}));
 }
 const result={passed:true,browser:'isolated headless Chromium, no --mute-audio; analyser before zero-gain speaker isolation',jumps,ending,tempoTransitions,silentSamples:silent.samples.length,silentPeak:Math.max(...silent.samples.map(s=>s.peak)),audiblePeak:Math.max(...audible.map(s=>s.peak)),switchingPeak:Math.max(...switching.map(s=>s.peak))};
 await fs.mkdir('artifacts/sing-along',{recursive:true});await fs.writeFile('artifacts/sing-along/engine-real.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
