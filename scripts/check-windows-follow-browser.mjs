import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {installReaderBrowserStorage} from './reader-browser-storage.mjs';
import {assertLayoutCoverage} from './reader-smoke-assertions.mjs';
process.env.PLAYWRIGHT_BROWSERS_PATH='D:/有声谱/.cache/ms-playwright';
const {chromium}=await import('playwright'),output='D:/有声谱/artifacts/b3/windows-browser';
const extension=`${output}/zoom-extension`;await mkdir(extension,{recursive:true});
await writeFile(`${extension}/manifest.json`,JSON.stringify({manifest_version:3,name:'有声谱 B3 真实缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(`${extension}/worker.js`,'chrome.runtime.onInstalled.addListener(()=>{});');
const context=await chromium.launchPersistentContext(`${output}/profile`,{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`]});
let page,stage='setup';const results=[],errors=[];
const read=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent));
function bars(data){return data.reader.pageInfo.visiblePages.flatMap(index=>data.reader.pages[index].barIndices);}
async function settled(){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.waitForFunction(()=>{const d=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return d.reader.layout?.revision===d.reader.requestedRevision&&!d.reader.pageInfo.preparing&&document.querySelector('.reader-view')?.getAttribute('aria-busy')==='false';},null,{timeout:60000});
 await page.waitForTimeout(100);return read();
}
async function zoom(worker,factor){const actual=await worker.evaluate(async({url,factor})=>{const tabs=await chrome.tabs.query({}),tab=tabs.find(tab=>tab.url===url);await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},{url:page.url(),factor});assert(Math.abs(actual-factor)<.001);}
async function metrics(){return page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1}));}
async function reachableReturn(){
 assert.equal(await page.getByText('已暂停跟随',{exact:true}).count(),1);
 const button=page.getByRole('button',{name:'回到播放处',exact:true});assert(await button.isEnabled());
 await button.evaluate(node=>node.scrollIntoView({block:'center',inline:'nearest'}));
 const reachable=await button.evaluate(node=>{const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,hit:node===hit||node.contains(hit),viewport:{width:innerWidth,height:innerHeight}};});
 assert(reachable.hit&&reachable.left>=0&&reachable.right<=reachable.viewport.width&&reachable.top>=0&&reachable.bottom<=reachable.viewport.height,'Return control must be actually reachable');return reachable;
}
function coverage(data){const {layout,pages,modelBarIndices}=data.reader;assert.equal(layout.sessionId,data.state.sessionId);assertLayoutCoverage({systemCount:layout.systems.length,sourceSystemIndices:layout.systems.map(row=>row.index),sourceBarIndices:modelBarIndices,allSystems:pages.flatMap(page=>page.systemIndices),allBars:pages.flatMap(page=>page.barIndices)},161);}
async function screenshot(name){const cdp=await context.newCDPSession(page);try{const shot=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});await writeFile(`${output}/${name}.png`,Buffer.from(shot.data,'base64'));}finally{await cdp.detach();}}
try{
 await context.addInitScript(installReaderBrowserStorage);page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));await page.goto('http://127.0.0.1:5173/practice.html');
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');await zoom(worker,1);
 await page.evaluate(async()=>{
  const source=await(await fetch('/src/app/practice.tsx')).text(),url=source.match(/from\s+["']([^"']*\/practice-engine\.ts[^"']*)["']/)?.[1];if(!url)throw new Error('Actual engine module URL missing');
  const {PracticeEngine}=await import(url),originals={},probe=window.__b3BrowserProbe={calls:{},engine:null};
  for(const name of ['activate','restore','seekTime','seekTick','seekBeat','play','pause']){const original=PracticeEngine.prototype[name];originals[name]=original;PracticeEngine.prototype[name]=function(...args){probe.calls[name]=(probe.calls[name]||0)+1;probe.engine=this;return original.apply(this,args);};}
  probe.restore=()=>Object.assign(PracticeEngine.prototype,originals);
 });
 await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles('D:/有声谱/artifacts/private-samples/6PMV0Adp.yopu.json');
 await page.waitForFunction(()=>{const d=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return window.__b3BrowserProbe.calls.activate===1&&d.importing?.phase==='ready';},null,{timeout:60000});await settled();
 const session=(await read()).state.sessionId;
 for(const viewport of [{width:1440,height:1000},{width:640,height:900}]){
  stage=`free ${viewport.width}: setup`;await zoom(worker,1);await page.setViewportSize(viewport);await settled();
  if(await page.getByRole('button',{name:'回到播放处',exact:true}).count())await page.getByRole('button',{name:'回到播放处',exact:true}).click();
  for(let index=0;index<8;index++){await page.getByRole('button',{name:'下一页',exact:true}).click();await settled();}
  const seeded=await read(),anchor=bars(seeded)[0],tick=seeded.state.position.playbackTick,base=await metrics(),rows=[];
  assert.equal(seeded.followMode,'freeReading');assert(anchor>seeded.state.position.barIndex);
  for(const factor of [.8,1,1.25,1.5,2,1]){
   stage=`free ${viewport.width}: zoom ${factor}`;await zoom(worker,factor);const data=await settled(),dimensions=await metrics();coverage(data);
   assert.equal(data.followMode,'freeReading');assert.equal(data.state.sessionId,session);assert.equal(data.state.position.playbackTick,tick);
   assert(bars(data).includes(anchor),`Free-reading anchor bar ${anchor} must remain visible through every reflow; visible ${bars(data)}`);
   assert(!dimensions.overflow);assert(Math.abs(dimensions.width-base.width/factor)<3);assert(Math.abs(dimensions.dpr-base.dpr*factor)<.02);
   const reachable=await reachableReturn();rows.push({factor,anchor,visibleBars:bars(data),revision:data.reader.layout.revision,dimensions,reachable});await screenshot(`free-${viewport.width}-${factor}`);
  }
  stage=`free ${viewport.width}: rapid zoom`;for(const factor of [1.5,.8,2,1.25,1])await zoom(worker,factor);const rapid=await settled();assert.equal(rapid.followMode,'freeReading');assert(bars(rapid).includes(anchor));
  stage=`free ${viewport.width}: return without transport calls`;
  const calls=await page.evaluate(()=>({...window.__b3BrowserProbe.calls}));await page.getByRole('button',{name:'回到播放处',exact:true}).click();const returned=await settled();
  assert.equal(returned.followMode,'following');assert(bars(returned).includes(returned.state.position.barIndex));assert.equal(returned.state.position.playbackTick,tick);assert.deepEqual(await page.evaluate(()=>window.__b3BrowserProbe.calls),calls);assert.equal(await page.getByText('已暂停跟随',{exact:true}).count(),0);
  results.push({phase:'freeReading',viewport,anchor,rows,rapidRevision:rapid.reader.layout.revision,returnedBars:bars(returned)});
 }
 stage='start actual playback';await page.getByRole('button',{name:'播放',exact:true}).click();
 for(const viewport of [{width:1440,height:1000},{width:640,height:900}]){
  await zoom(worker,1);await page.setViewportSize(viewport);await settled();const base=await metrics(),rows=[];
  for(const factor of [.8,1,1.25,1.5,2,1]){
   stage=`playing ${viewport.width}: zoom ${factor}`;const before=await read();await zoom(worker,factor);await settled();
   await page.waitForFunction(()=>{const d=JSON.parse(document.querySelector('.practice-diagnostics pre').textContent);return d.reader.pageInfo.visiblePages.some(index=>d.reader.pages[index].barIndices.includes(d.state.position.barIndex));},null,{timeout:5000});
   const data=await read(),dimensions=await metrics();coverage(data);assert.equal(data.followMode,'following');assert.equal(data.state.sessionId,session);assert(data.state.playing);assert(data.state.position.playbackTick>=before.state.position.playbackTick);assert(bars(data).includes(data.state.position.barIndex));
   assert(!dimensions.overflow);assert(Math.abs(dimensions.width-base.width/factor)<3);assert(Math.abs(dimensions.dpr-base.dpr*factor)<.02);
   rows.push({factor,before:before.state.position,after:data.state.position,visibleBars:bars(data),revision:data.reader.layout.revision});
  }
  stage=`playing ${viewport.width}: rapid zoom`;for(const factor of [2,.8,1.5,1.25,1])await zoom(worker,factor);const rapid=await settled();assert.equal(rapid.followMode,'following');assert(rapid.state.playing);assert(bars(rapid).includes(rapid.state.position.barIndex));results.push({phase:'following playback',viewport,rows,rapid:rapid.state.position});
 }
 await page.getByRole('button',{name:'暂停',exact:true}).click();const calls=await page.evaluate(()=>window.__b3BrowserProbe.calls);assert.equal(calls.activate,1);assert.equal(calls.restore||0,0);assert.equal(calls.seekTime||0,0);assert.equal(calls.seekTick||0,0);assert.equal(calls.seekBeat||0,0);assert.deepEqual(errors,[]);
 await writeFile(`${output}/results.json`,JSON.stringify({passed:true,kind:'Actual Chromium tabs.setZoom with formal PracticeEngine and test memory storage IPC; not native evidence',results,calls,errors},null,2));console.log(JSON.stringify({passed:true,matrix:results.map(row=>({phase:row.phase,viewport:row.viewport,cases:row.rows.length})),calls}));
}catch(error){await writeFile(`${output}/failure.json`,JSON.stringify({passed:false,stage,error:String(error),stack:error.stack,results,errors,diagnostics:page?await read().catch(()=>null):null},null,2));if(page)await screenshot('failure').catch(()=>{});throw error;}
finally{if(page)await page.evaluate(()=>window.__b3BrowserProbe?.restore()).catch(()=>{});await context.close();}
