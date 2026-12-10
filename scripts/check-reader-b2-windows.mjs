import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {installReaderBrowserStorage} from './reader-browser-storage.mjs';
import {assertLayoutCoverage} from './reader-smoke-assertions.mjs';

// Browser UI verification, not native storage proof. Run after parent B2 app integration.
// node scripts/check-reader-b2-windows.mjs http://127.0.0.1:5173/practice.html
process.env.PLAYWRIGHT_BROWSERS_PATH='D:/有声谱/.cache/ms-playwright';
const {chromium}=await import('playwright');
const output='D:/有声谱/artifacts/b2-reader/windows-browser';
const url=process.argv[2]||'http://127.0.0.1:5173/practice.html';
const fixtures=JSON.parse(await readFile('D:/有声谱/artifacts/b2-reader/samples/manifest.json','utf8'));
const directory=path.join(output,'zoom-extension');
await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,'manifest.json'),JSON.stringify({manifest_version:3,name:'有声谱 B2 独立缩放测试',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(directory,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const context=await chromium.launchPersistentContext(path.join(output,'zoom-profile'),{
 headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],
 args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`],
});
const errors=[],results=[];let page;
const read=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent));
async function settled(){
 await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 await page.locator('.reader-view[aria-busy="false"] .reader-paper').first().waitFor({timeout:60000});
 // Wait for two identical committed snapshots after resize/render events, not an audio clock.
 let previous='';
 for(let tries=0;tries<150;tries++){
  const data=await read(),reader=data.reader;
  assert(reader?.layout&&reader?.pages&&reader?.pageInfo,'B2 diagnostics must expose reader.layout, pages and pageInfo');
  const signature=JSON.stringify([reader.layout.sessionId,reader.layout.revision,reader.pageInfo]);
  if(!reader.pageInfo.preparing&&signature===previous)return data;
  previous=signature;await page.waitForTimeout(100);
 }
 throw new Error('Reader layout did not settle');
}
function coverage(data,expectedBars){
 const {layout,pages,pageInfo}=data.reader;
 assert.equal(layout.sessionId,data.state.sessionId);
 assert.equal(layout.revision,data.reader.requestedRevision,'Only latest requested layout may commit');
 assert.deepEqual(data.reader.modelBarIndices,Array.from({length:expectedBars},(_,index)=>index),'Source model must independently contain the expected master bars');
 assertLayoutCoverage({systemCount:layout.systems.length,sourceSystemIndices:layout.systems.map(system=>system.index),sourceBarIndices:Array.from({length:expectedBars},(_,index)=>index),allSystems:pages.flatMap(page=>page.systemIndices),allBars:pages.flatMap(page=>page.barIndices)},expectedBars);
 assert.deepEqual(pages.map(page=>page.index),pages.map((_,index)=>index));
 const systems=new Map(layout.systems.map(system=>[system.index,system]));
 for(const page of pages){
  assert(page.bottom>page.top);
  for(const index of page.systemIndices){const row=systems.get(index);assert(row.top>=page.top-.01&&row.bottom<=page.bottom+.01,'A complete staff row must fit inside its page');}
 }
 assert.equal(pageInfo.pageCount,pages.length);
 return {revision:layout.revision,systems:layout.systems.length,bars:expectedBars,pages:pages.length,columns:pageInfo.columns,visiblePages:pageInfo.visiblePages};
}
async function actualZoom(worker,value){
 const actual=await worker.evaluate(async({value,url})=>{
  const tabs=await chrome.tabs.query({});const tab=tabs.find(tab=>tab.url===url);
  if(!tab)throw new Error('Dedicated reader tab missing');
  await chrome.tabs.setZoom(tab.id,value);return chrome.tabs.getZoom(tab.id);
 },{value,url:page.url()});
 assert(Math.abs(actual-value)<.001);return actual;
}
async function layoutMetrics(){
 return page.evaluate(()=>{
  const outside=[...document.querySelectorAll('button,select,input')].filter(node=>{
   if(node.closest('.reader-view,.practice-diagnostics')||node.matches('[type=file]'))return false;
   const r=node.getBoundingClientRect();return r.width>0&&r.height>0&&(r.left< -1||r.right>innerWidth+1);
  }).map(node=>node.ariaLabel||node.textContent);
  return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,outside};
 });
}
async function screenshots(name){
 // Playwright fullPage clips true browser zoom using CSS viewport dimensions.
 // CDP without a clip captures the actual compositor viewport at its native size.
 const session=await context.newCDPSession(page);
 try{
  for(const section of ['top','reader','transport']){
   if(section==='top')await page.evaluate(()=>window.scrollTo(0,0));
   else await page.locator(section==='reader'?'.reader-view':'.practice-transport').scrollIntoViewIfNeeded();
   await page.waitForTimeout(100);
   const result=await session.send('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
   await writeFile(path.join(output,`${name}-${section}.png`),Buffer.from(result.data,'base64'));
  }
 }finally{await session.detach();}
}
async function reachableControls(){
 const controls=await page.evaluate(async()=>{
  const results=[];
  for(const node of document.querySelectorAll('.file-action,.source-form button,.source-form input,.library-tools select,.library-tools button,.reading-tools select,.page-controls button,.practice-transport button,.practice-transport select,.practice-transport input')){
   node.scrollIntoView({block:'center',inline:'nearest'});
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const r=node.getBoundingClientRect(),hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
   results.push({name:node.ariaLabel||node.textContent.trim(),reachable:r.width>0&&r.height>0&&r.top>=-1&&r.bottom<=innerHeight+1&&(node===hit||node.contains(hit)),occluder:hit?.className});
  }return results;
 });
 assert.deepEqual(controls.filter(control=>!control.reachable),[],'Every control must scroll into an unobscured, clickable viewport location');
 return controls.length;
}
async function oddTail(worker,fixture,rows){
 let candidate=rows.find(row=>row.coverage.columns===2&&row.coverage.pages%2===1);
 // Derive an actual odd page case from the rendered score, without faking its bounds.
 if(!candidate){
  await actualZoom(worker,1);
  for(const height of [850,920,1080,1150]){
   const viewport={width:1440,height};await page.setViewportSize(viewport);
   const value=coverage(await settled(),fixture.bars);
   if(value.columns===2&&value.pages%2===1){candidate={viewport,zoom:1,coverage:value};break;}
  }
 }
 assert(candidate,'Could not establish a real odd-page double spread');
 await page.setViewportSize(candidate.viewport);await actualZoom(worker,candidate.zoom);
 let data=await settled();
 for(let steps=0;data.reader.pageInfo.canNext&&steps<200;steps++){
  await page.getByRole('button',{name:'下一页',exact:true}).click();data=await settled();
 }
 const {pageInfo,pages}=data.reader;
 assert.equal(pages.length%2,1);assert.equal(pageInfo.columns,2);
 assert.equal(pageInfo.canNext,false);assert.deepEqual(pageInfo.visiblePages,[pages.length-1]);
 assert.equal(await page.locator('.reader-paper').count(),1,'Odd final spread must have one actual page');
 assert.equal(Number(await page.locator('.reader-paper').getAttribute('data-page-index')),pages.length-1);
 assert(await page.getByRole('button',{name:'下一页',exact:true}).isDisabled());
 await screenshots(`${fixture.bars}-odd-final-spread`);
 return {viewport:candidate.viewport,zoom:candidate.zoom,...coverage(data,fixture.bars)};
}
try{
 await context.addInitScript(installReaderBrowserStorage);
 page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(url);const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});
 await actualZoom(worker,1);
 for(const fixture of [fixtures.realLongest,fixtures.generated]){
  await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles(fixture.path);
  await page.waitForFunction(name=>{const node=document.querySelector('.practice-diagnostics pre');if(!node)return false;const data=JSON.parse(node.textContent);return data.state.ready&&data.document?.originalName===name&&data.importing?.phase==='ready';},path.basename(fixture.path),{timeout:60000});
  const initial=coverage(await settled(),fixture.bars),rows=[];
  for(const viewport of [{width:1440,height:1000},{width:640,height:900}]){
   await actualZoom(worker,1);await page.setViewportSize(viewport);await settled();
   const base=await layoutMetrics();
   for(const factor of [.8,1,1.25,1.5,2,1]){
    const zoom=await actualZoom(worker,factor);const data=await settled(),metrics=await layoutMetrics();
    assert(Math.abs(metrics.width-base.width/factor)<3,'CSS viewport must reflect actual browser zoom');
    assert(Math.abs(metrics.dpr-base.dpr*factor)<.02,'DPR must reflect actual browser zoom');
    assert(!metrics.overflow,'Document must not horizontally overflow');assert.deepEqual(metrics.outside,[],'Controls must stay inside viewport');
    const reachable=await reachableControls();
    rows.push({viewport,zoom,...metrics,reachableControls:reachable,coverage:coverage(data,fixture.bars)});
    await screenshots(`${fixture.bars}-${viewport.width}-${factor}`);
   }
  }
  const odd=await oddTail(worker,fixture,rows);
  // Continuous actual tab zoom and viewport change before any layout is awaited.
  await page.setViewportSize({width:1440,height:1000});
  for(const factor of [1.5,.8,2,1.25,1])await actualZoom(worker,factor);
  const continuous=coverage(await settled(),fixture.bars);
  results.push({fixture,initial,rows,odd,continuous});
 }
 assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'results.json'),JSON.stringify({passed:true,kind:'Actual Chromium tab zoom via chrome.tabs.setZoom; formal PracticeEngine with test memory storage IPC; not native storage evidence',results,errors},null,2));
 console.log(JSON.stringify({passed:true,results:results.map(row=>({fixture:row.fixture,initial:row.initial,checks:row.rows.length,continuous:row.continuous}))},null,2));
}catch(error){
 await writeFile(path.join(output,'failure.json'),JSON.stringify({passed:false,error:String(error),stack:error.stack,results,errors,diagnostics:page?await read().catch(()=>null):null},null,2));
 throw error;
}finally{await context.close();}
