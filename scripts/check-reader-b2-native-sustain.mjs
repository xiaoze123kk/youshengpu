import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const {chromium}=await import('playwright'),browser=await chromium.connectOverCDP('http://127.0.0.1:9337');
const page=browser.contexts().flatMap(context=>context.pages()).find(page=>page.url().includes('/practice.html'));
const output='D:/有声谱/artifacts/b2-reader/windows-native';let evidence;
try{
 if(await page.getByRole('button',{name:'暂停',exact:true}).count())await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.evaluate(async()=>{const app=await (await fetch('/src/app/practice.tsx')).text(),url=app.match(/from\s+["']([^"']*\/practice-engine\.ts[^"']*)["']/)?.[1];if(!url)throw new Error('Cannot resolve current HMR engine identity');const {PracticeEngine}=await import(url),original=PracticeEngine.prototype.activate;window.__sustainProbe={module:url};PracticeEngine.prototype.activate=function(...args){window.__sustainProbe.engine=this;return original.apply(this,args);};window.__sustainProbe.restore=()=>{PracticeEngine.prototype.activate=original;};});
 await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles('D:/有声谱/artifacts/private-samples/6PMV0bzp.yopu.json');
 await page.waitForFunction(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return Boolean(window.__sustainProbe.engine)&&data.importing?.phase==='ready'&&!data.reader.pageInfo.preparing&&data.document.originalName==='6PMV0bzp.yopu.json';},null,{timeout:60000});
 const expected=await page.evaluate(()=>{const engine=window.__sustainProbe.engine,score=engine.snapshot().prepared.score;engine.speed(.75);engine.seekTick(5761);return String(score.tracks[0].staves[0].bars[1].voices[0].beats[4].id);});
 await page.waitForFunction(id=>document.querySelector('.reader-current-beat')?.getAttribute('data-beat-id')===id,expected,{timeout:10000});
 const before=await page.evaluate(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),marker=document.querySelector('.reader-current-beat');return {requestedTick:5761,authorityTick:window.__sustainProbe.engine.snapshot().tick,position:data.state.position,width:parseFloat(marker.style.width),id:marker.dataset.beatId,hitButtons:document.querySelectorAll(`.reader-beat-hit[data-beat-id="${marker.dataset.beatId}"]`).length};});
 assert(Math.abs(before.authorityTick-before.requestedTick)<=1,'alphaTab tick/time roundtrip may quantize by one tick');assert(Math.abs(before.position.playbackTick-before.authorityTick)<=1);assert.equal(before.position.barIndex,1);assert.equal(before.position.voiceIndex,0);assert.equal(before.position.beatIndex,4);assert(before.width>0);assert.equal(before.hitButtons,0);
 await page.locator('.reader-current-beat').evaluate(marker=>{const r=marker.getBoundingClientRect();marker.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));});
 assert.equal(await page.evaluate(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.playbackTick),before.position.playbackTick,'Sustain cursor must not create a clickable blank zone');
 await page.evaluate(()=>window.__sustainProbe.engine.seekTick(5200));await page.getByRole('button',{name:'播放',exact:true}).click();
 const samples=[];
 for(let index=0;index<100;index++){
  const sample=await page.evaluate(()=>{const data=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent),marker=document.querySelector('.reader-current-beat');return {position:data.state.position,playing:data.state.playing,id:marker?.dataset.beatId,width:marker?parseFloat(marker.style.width):0};});
  samples.push(sample);if(sample.position.playbackTick>6500)break;await page.waitForTimeout(40);
 }
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 const sustain=samples.filter(sample=>sample.position.barIndex===1&&sample.position.voiceIndex===0&&sample.position.beatIndex===4);
 assert(sustain.length>=2,'Must observe real playback across sustaining beat, not only seek');
 for(const sample of sustain){assert.equal(sample.id,expected);assert(sample.width>0);assert(sample.playing);}
 const seen=[...new Set(samples.filter(sample=>sample.position.barIndex===1).map(sample=>sample.position.beatIndex))];assert(seen.includes(3)&&seen.includes(4)&&seen.includes(5));
 evidence={passed:true,kind:'Actual Windows Tauri exact tick and engine-driven playback through tied beat',expected,before,sustainSamples:sustain.length,seen,samples};
 const session=await page.context().newCDPSession(page),shot=await session.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await writeFile(`${output}/sustain-native.png`,Buffer.from(shot.data,'base64'));await session.detach();
 await writeFile(`${output}/sustain-native.json`,JSON.stringify(evidence,null,2));console.log(JSON.stringify({passed:true,expected,before,sustainSamples:sustain.length,seen}));
}catch(error){await writeFile(`${output}/sustain-native-failure.json`,JSON.stringify({error:String(error),evidence,diagnostics:await page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent)).catch(()=>null)},null,2));throw error;}
finally{await page.evaluate(()=>window.__sustainProbe?.restore()).catch(()=>{});await browser.close();}
