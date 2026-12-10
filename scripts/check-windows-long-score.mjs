import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {assertLayoutCoverage} from './reader-smoke-assertions.mjs';
const root='D:/有声谱',output=`${root}/artifacts/b4/windows-long-score`;
await mkdir(output,{recursive:true});
const manifest=JSON.parse(await readFile(`${root}/artifacts/external-samples/manifest.json`,'utf8'));
const fixture=manifest.entries.find(entry=>entry.upstreamPath==='packages/alphatab/test-data/guitarpro5/canon.gp5');
assert(fixture&&fixture.bars===224&&fixture.gitBlobVerified);const bytes=await readFile(fixture.path);
assert.equal(createHash('sha256').update(bytes).digest('hex'),fixture.sha256);assert.equal(bytes.length,fixture.bytes);
const {chromium}=await import('playwright'),browser=await chromium.connectOverCDP(process.argv[2]||'http://127.0.0.1:9337');
const page=browser.contexts().flatMap(context=>context.pages()).find(page=>new URL(page.url()).pathname==='/practice.html');assert(page);
const checks=[],errors=[];let stage='reload';
const read=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent));
async function screenshot(name){const cdp=await page.context().newCDPSession(page);try{const shot=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await writeFile(`${output}/${name}.png`,Buffer.from(shot.data,'base64'));}finally{await cdp.detach();}}
async function settled(){await page.waitForFunction(()=>{const d=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return d.reader.layout?.revision===d.reader.requestedRevision&&!d.reader.pageInfo.preparing&&document.querySelector('.reader-view')?.getAttribute('aria-busy')==='false';},null,{timeout:75000});return read();}
function coverage(d){
 const {layout,pages,modelBarIndices,pageInfo}=d.reader;assert.equal(layout.sessionId,d.state.sessionId);assert.equal(layout.revision,d.reader.requestedRevision);
 assertLayoutCoverage({systemCount:layout.systems.length,sourceSystemIndices:layout.systems.map(row=>row.index),sourceBarIndices:modelBarIndices,allSystems:pages.flatMap(page=>page.systemIndices),allBars:pages.flatMap(page=>page.barIndices)},224);
 assert.deepEqual(pages.map(page=>page.index),pages.map((_,index)=>index));assert.equal(pageInfo.pageCount,pages.length);
 const systems=new Map(layout.systems.map(row=>[row.index,row]));
 for(const page of pages){assert(page.bottom>page.top);for(const index of page.systemIndices){const row=systems.get(index);assert(row.top>=page.top-.01&&row.bottom<=page.bottom+.01,'Whole staff system must fit inside page boundaries');}}
 assert.equal(pages[0].top,0);assert(pages.at(-1).bottom>=layout.height-.01);
 return {revision:layout.revision,bars:modelBarIndices.length,systems:layout.systems.length,pages:pages.length,columns:pageInfo.columns,visiblePages:pageInfo.visiblePages};
}
async function ready(activations){await page.waitForFunction(({activations,name})=>{const d=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return window.__longScoreProbe?.calls.activate===activations&&d.importing?.phase==='ready'&&d.state.ready&&d.document.originalName===name;},{activations,name:'guitarpro5-canon.gp5'},{timeout:90000});return settled();}
async function nextToEnd(){let d=await settled(),steps=0;while(d.reader.pageInfo.canNext){assert(steps++<600);const first=d.reader.pageInfo.visiblePages[0];await page.getByRole('button',{name:'下一页',exact:true}).click();await page.waitForFunction(previous=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).reader.pageInfo.visiblePages[0]!==previous,first);d=await settled();}return {data:d,turns:steps};}
async function clickBeat(target){
 const id=await target.getAttribute('data-beat-id'),expected=await page.evaluate(id=>window.__longScoreProbe.beats[id],id);assert(expected);
 await target.click();await page.waitForFunction(expected=>{const p=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position;return p.barIndex===expected.bar&&p.voiceIndex===expected.voice&&p.beatIndex===expected.beat;},expected);
 const d=await read();assert.equal(d.followMode,'following');return {id,expected,position:d.state.position};
}
try{
 await page.reload();await page.locator('.practice-diagnostics pre').waitFor({state:'attached'});page.on('pageerror',error=>errors.push(error.message));
 assert(await page.evaluate(()=>Boolean(window.__TAURI_INTERNALS__)&&!window.__readerStorageHarness));
 stage='instrument actual engine module';
 await page.evaluate(async()=>{
  const app=await(await fetch('/src/app/practice.tsx')).text(),url=app.match(/from\s+["']([^"']*\/practice-engine\.ts[^"']*)["']/)?.[1];if(!url)throw new Error('Actual engine module missing');
  const {PracticeEngine}=await import(url),source=await(await fetch(url)).text(),alphaUrl=source.match(/from\s+["']([^"']*alphatab[^"']*)["']/i)?.[1];if(!alphaUrl)throw new Error('alphaTab module missing');
  const alpha=await import(alphaUrl),originals={},probe=window.__longScoreProbe={calls:{},engine:null,beats:{},layouts:0,maxLayouts:0,analyser:null};
  for(const name of ['activate','restore','requestLayout','seekBeat','seekTick','seekTime']){const original=PracticeEngine.prototype[name];originals[name]=original;PracticeEngine.prototype[name]=function(...args){probe.calls[name]=(probe.calls[name]||0)+1;probe.engine=this;if(name!=='requestLayout')return original.apply(this,args);probe.layouts++;probe.maxLayouts=Math.max(probe.maxLayouts,probe.layouts);return original.apply(this,args).finally(()=>probe.layouts--);};}
  probe.midiHash=async()=>{const score=probe.engine.snapshot().prepared.score,file=new alpha.midi.MidiFile();new alpha.midi.MidiFileGenerator(score,new alpha.Settings(),new alpha.midi.AlphaSynthMidiFileHandler(file)).generate();const bytes=new TextEncoder().encode(JSON.stringify(file.tracks.map(track=>track.events)));return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');};
  probe.index=()=>{const prepared=probe.engine.snapshot().prepared;for(const staff of prepared.score.tracks[prepared.selectedTrack].staves)for(const bar of staff.bars)for(const voice of bar.voices)for(const beat of voice.beats)probe.beats[String(beat.id)]={bar:bar.index,voice:voice.index,beat:beat.index,notes:beat.notes.length,rest:beat.isRest};return {bars:prepared.score.masterBars.length,selectedTrack:prepared.selectedTrack,title:prepared.score.title,firstAudible:Object.keys(probe.beats).find(id=>probe.beats[id].notes>0&&!probe.beats[id].rest)};};
  const connect=AudioNode.prototype.connect;AudioNode.prototype.connect=function(destination,...args){if(destination instanceof AudioDestinationNode){const analyser=this.context.createAnalyser();analyser.fftSize=2048;connect.call(this,analyser);connect.call(analyser,destination);probe.analyser=analyser;return destination;}return connect.call(this,destination,...args);};
  probe.restore=()=>{Object.assign(PracticeEngine.prototype,originals);AudioNode.prototype.connect=connect;};
 });
 stage='actual native file input';await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles(fixture.path);let d=await ready(1);
 assert.equal(d.document.sha256,fixture.sha256);assert.equal(d.document.id,`gp-${fixture.sha256}`);assert.equal(d.document.format,'guitar-pro');
 const savedHash=await page.evaluate(async path=>{const bytes=await window.__TAURI_INTERNALS__.invoke('plugin:practice-native|storage_read_bytes',{path});return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(byte=>byte.toString(16).padStart(2,'0')).join('');},d.document.originalRef);assert.equal(savedHash,fixture.sha256);
 checks.push({stage,coverage:coverage(d),savedOriginalHash:savedHash,documentId:d.document.id});const documentId=d.document.id;
 stage='close and reopen native saved record';await page.getByRole('button',{name:'关闭曲谱',exact:true}).click();await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.sessionId===null);
 await page.getByLabel('本机已保存曲谱',{exact:true}).selectOption(documentId);await page.getByRole('button',{name:'打开曲谱',exact:true}).click();d=await ready(2);const session=d.state.sessionId;
 const model=await page.evaluate(()=>window.__longScoreProbe.index());assert.equal(model.bars,224);assert.equal(model.selectedTrack,fixture.selectedTrack);assert(model.firstAudible);
 const midi=await page.evaluate(()=>window.__longScoreProbe.midiHash());checks.push({stage,coverage:coverage(d),model,midi});
 for(const mode of ['single','double']){
  stage=`${mode}: whole score and last page`;await page.getByLabel('阅读方式',{exact:true}).selectOption(mode);await page.getByLabel('谱面大小',{exact:true}).selectOption('1');await settled();
  const end=await nextToEnd();d=end.data;assert.equal(d.reader.pageInfo.columns,mode==='single'?1:2);assert(d.reader.pageInfo.visiblePages.includes(d.reader.pages.length-1));assert(d.reader.pages.at(-1).barIndices.includes(223));assert(await page.getByRole('button',{name:'下一页',exact:true}).isDisabled());
  const target=page.locator('.reader-paper').last().locator('.reader-beat-hit[aria-label^="跳到第 224 小节"]').last();assert(await target.count());
  const last=await clickBeat(target);assert.equal(last.position.barIndex,223);assert.equal(last.position.sessionId,session);assert.equal(await page.evaluate(()=>window.__longScoreProbe.midiHash()),midi);
  checks.push({stage,turns:end.turns,coverage:coverage(await settled()),last});await screenshot(`${mode}-last-page`);
 }
 stage='actual left and right valid note clicks';d=await settled();if(await page.locator('.reader-paper').count()===1){await page.getByRole('button',{name:'上一页',exact:true}).click();d=await settled();}assert.equal(await page.locator('.reader-paper').count(),2);
 const noteIds=await page.evaluate(()=>Object.keys(window.__longScoreProbe.beats).filter(id=>window.__longScoreProbe.beats[id].notes>0&&!window.__longScoreProbe.beats[id].rest));
 for(const side of [0,1]){const target=page.locator('.reader-paper').nth(side).locator('.reader-beat-hit');let found;
  for(const id of await target.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-beat-id'))))if(noteIds.includes(id)){found=id;break;}assert(found,`Page ${side} must expose an actual note beat`);
  const hit=await clickBeat(page.locator(`.reader-beat-hit[data-beat-id="${found}"]`));checks.push({stage,side,hit});
 }
 stage='reflow preserves MIDI and musical position';const tick=(await read()).state.position.playbackTick;
 for(const [mode,scale] of [['single','1.25'],['double','0.75'],['auto','1.5'],['auto','1']]){await page.getByLabel('阅读方式',{exact:true}).selectOption(mode);await page.getByLabel('谱面大小',{exact:true}).selectOption(scale);d=await settled();assert.equal(d.state.sessionId,session);assert.equal(d.state.position.playbackTick,tick);assert.equal(await page.evaluate(()=>window.__longScoreProbe.midiHash()),midi);checks.push({stage,mode,scale,coverage:coverage(d),tick});}
 stage='actual audible playback and speed';const audio=[];
 for(const speed of ['1','0.75']){
  await page.getByLabel('播放速度',{exact:true}).selectOption(speed);await page.evaluate(id=>window.__longScoreProbe.engine.seekBeat(id),model.firstAudible);await settled();await page.getByRole('button',{name:'播放',exact:true}).click();await page.waitForTimeout(300);
  const start=await read(),wallStart=performance.now();const rms=await page.evaluate(async()=>{let peak=0;for(let i=0;i<30;i++){const analyser=window.__longScoreProbe.analyser;if(analyser){const values=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(values);peak=Math.max(peak,Math.sqrt(values.reduce((sum,x)=>sum+x*x,0)/values.length));}await new Promise(resolve=>setTimeout(resolve,60));}return peak;});const end=await read(),elapsed=performance.now()-wallStart;
  assert(end.state.playing);assert.equal(end.state.sessionId,session);assert.equal(end.state.speed,Number(speed));assert(end.state.position.playbackTick>start.state.position.playbackTick);assert(rms>.00001);audio.push({speed:Number(speed),rms,start:start.state.position,end:end.state.position,elapsed,ticksPerSecond:(end.state.position.playbackTick-start.state.position.playbackTick)*1000/elapsed});
  await page.getByRole('button',{name:'暂停',exact:true}).click();await page.waitForTimeout(150);const paused=(await read()).state.position.playbackTick;await page.waitForTimeout(250);assert.equal((await read()).state.position.playbackTick,paused);
 }
 const ratio=audio[1].ticksPerSecond/audio[0].ticksPerSecond;assert(Math.abs(ratio-.75)<.15,`Measured speed ratio ${ratio} must reflect 75% playback`);checks.push({stage,audio,measured75PercentRatio:ratio});
 const calls=await page.evaluate(()=>({calls:window.__longScoreProbe.calls,maxLayouts:window.__longScoreProbe.maxLayouts}));assert.equal(calls.calls.activate,2);assert.equal(calls.calls.restore||0,0);assert.equal(calls.maxLayouts,1);assert.equal(await page.evaluate(()=>window.__longScoreProbe.midiHash()),midi);coverage(await settled());assert.deepEqual(errors,[]);await screenshot('final-paused');
 await writeFile(`${output}/results.json`,JSON.stringify({passed:true,kind:'Actual Windows Tauri WebView via native CDP and private storage; development service, not installed release acceptance',fixture,checks,calls,errors},null,2));console.log(JSON.stringify({passed:true,bars:224,checks:checks.length,calls,audio:audio.map(sample=>({speed:sample.speed,rms:sample.rms,ticksPerSecond:sample.ticksPerSecond})),ratio}));
}catch(error){await writeFile(`${output}/failure.json`,JSON.stringify({passed:false,stage,error:String(error),stack:error.stack,checks,errors,diagnostics:await read().catch(()=>null)},null,2));await screenshot('failure').catch(()=>{});throw error;}
finally{await page.evaluate(()=>{window.__longScoreProbe?.engine?.pause();window.__longScoreProbe?.restore();}).catch(()=>{});await browser.close();}
