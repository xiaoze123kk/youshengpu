import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright');
const output=path.resolve('artifacts/import');await mkdir(output,{recursive:true});
const extension=path.resolve('.cache/import-zoom-extension');await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'导入页后台缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/import-zoom-profile-'));
const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
const results=[],errors=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:5173/');await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 const baseDpr=await page.evaluate(()=>devicePixelRatio);
 const zoom=async factor=>worker.evaluate(async({url,factor})=>{const tab=(await chrome.tabs.query({})).find(tab=>tab.url===url);await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},{url:page.url(),factor});
 for(const width of [1440,960,600]){
  await zoom(1);await page.setViewportSize({width,height:900});
  for(const factor of [.8,1,1.25,1.5,2,1]){
   assert(Math.abs(await zoom(factor)-factor)<.001);await page.waitForTimeout(300);
   const state=await page.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1}));
   assert(!state.overflow);assert(Math.abs(state.width-width/factor)<3);assert(Math.abs(state.dpr-baseDpr*factor)<.02);
   for(const control of await page.locator('.import-view button,.import-view select,.import-view input,.import-view h1,.import-view h2,.practice-rail button').filter({visible:true}).all()){
    await control.scrollIntoViewIfNeeded();const box=await control.boundingBox();assert(box.x>=-1&&box.x+box.width<=state.width+1);assert(box.y>=-1&&box.y+box.height<=state.height+1);
   }
   const note=page.locator('.import-storage-note');await note.scrollIntoViewIfNeeded();const box=await note.boundingBox();assert(box.y+box.height<=state.height+1);
   if(factor===1||factor===2){await page.locator('.import-view').evaluate(e=>e.scrollTop=0);await page.screenshot({path:path.join(output,`import-${width}-${factor*100}.png`)});}
   results.push({baseWidth:width,zoom:factor,...state});console.log(`PASS 导入页 ${width}px ${factor*100}% 真实浏览器缩放`);
  }
 }
 await zoom(1);await page.setViewportSize({width:1440,height:900});
 await page.getByLabel('导入本地曲谱文件').setInputFiles(['public/samples/afternoon.gp','public/samples/afternoon.gp']);
 await page.getByText('导入完成：成功 1 个，重复 1 个，失败 0 个，取消 0 个',{exact:true}).waitFor();
 for(const factor of [.8,1,1.25,1.5,2]){
  await page.setViewportSize({width:600,height:900});await zoom(factor);await page.waitForTimeout(250);
  const action=page.getByRole('button',{name:'查看我的曲谱',exact:true});await action.scrollIntoViewIfNeeded();const box=await action.boundingBox();
  const size=await page.evaluate(()=>({width:innerWidth,height:innerHeight}));assert(box.x>=0&&box.x+box.width<=size.width+1&&box.y+box.height<=size.height+1);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await page.screenshot({path:path.join(output,'batch-600-200.png')});
 // Also cover a short viewport so navigation and the bottom operation can be reached by scrolling.
 await zoom(1);await page.setViewportSize({width:360,height:360});await page.getByRole('button',{name:'查看我的曲谱',exact:true}).scrollIntoViewIfNeeded();
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'zoom-verification.json'),JSON.stringify({passed:true,kind:'独立无界面 Chromium；chrome.tabs.setZoom 真实标签页缩放，无 DPR 补偿',results,batchNarrowZooms:[80,100,125,150,200],shortViewport:{width:360,height:360},errors},null,2));
}finally{await context.close();}
