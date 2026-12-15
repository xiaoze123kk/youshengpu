import {mkdir,mkdtemp,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.resolve('.cache/test-temp');
await mkdir(process.env.TEMP,{recursive:true});
const {chromium}=await import('playwright');
const output=path.resolve('artifacts/fullscreen-reader'),extension=path.join(output,'zoom-extension');
await mkdir(extension,{recursive:true});
await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'全屏阅读缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const profile=await mkdtemp(path.resolve('.cache/fullscreen-zoom-profile-'));
const context=await chromium.launchPersistentContext(profile,{
 headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],
 args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio'],
});
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});
 const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:5173/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await page.getByRole('button',{name:'播放',exact:true}).waitFor();
 async function settled(){
  await page.waitForFunction(()=>document.querySelector('.reader-view')?.getAttribute('data-reader-preparing')==='false');
  await page.waitForTimeout(350);
 }
 await settled();
 const initialDpr=await page.evaluate(()=>devicePixelRatio),results=[];
 for(const baseWidth of [1440,600]){
  await page.setViewportSize({width:baseWidth,height:900});
  for(const zoom of [.8,1,1.25,1.5,2,1]){
   const applied=await worker.evaluate(async zoom=>{
    const tab=(await chrome.tabs.query({})).find(tab=>tab.url==='http://127.0.0.1:5173/');
    if(!tab)throw Error('独立测试页不存在');await chrome.tabs.setZoom(tab.id,zoom);return chrome.tabs.getZoom(tab.id);
   },zoom);
   await settled();assert(Math.abs(applied-zoom)<.001);
   for(const focus of [false,true]){
    if(focus){await page.getByRole('button',{name:'进入全屏阅读',exact:true}).click();await settled();}
    for(const panel of [false,true]){
     const workspace=page.locator('.practice-workspace');
     if(await workspace.getAttribute('data-panel-open')!==String(panel)){
      await page.getByRole('button',{name:focus?'设置':panel?'曲库与设置':'收起侧栏',exact:true}).click();await settled();
     }
     const state=await page.evaluate(()=>{
      const controls=[...document.querySelectorAll('.practice-header button,.practice-title h1,.compact-playback output')].map(e=>({name:e.getAttribute('aria-label')||e.textContent,rect:e.getBoundingClientRect()})).filter(e=>e.rect.width>0&&e.rect.height>0);
      const overlaps=controls.flatMap((a,i)=>controls.slice(i+1).filter(b=>Math.min(a.rect.right,b.rect.right)-Math.max(a.rect.left,b.rect.left)>1&&Math.min(a.rect.bottom,b.rect.bottom)-Math.max(a.rect.top,b.rect.top)>1).map(b=>[a.name,b.name]));
      return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,clipped:controls.filter(e=>e.rect.left<0||e.rect.right>innerWidth+1||e.rect.bottom>innerHeight+1).map(e=>e.name),overlaps,readerHeight:document.querySelector('.reader-view').clientHeight};
     });
     assert(Math.abs(state.width-baseWidth/zoom)<3,'未应用真实浏览器缩放');assert(Math.abs(state.dpr-initialDpr*zoom)<.02,'DPR未反映真实缩放');
     assert(!state.overflow,JSON.stringify(state));assert.deepEqual(state.clipped,[]);assert.deepEqual(state.overlaps,[]);assert(state.readerHeight>40);
     if(panel){
      await page.getByRole('button',{name:'下一页',exact:true}).scrollIntoViewIfNeeded();
      const reachable=await page.getByRole('button',{name:'下一页',exact:true}).evaluate(e=>{const r=e.getBoundingClientRect(),b=e.closest('.practice-sidebar').getBoundingClientRect();return r.top>=b.top&&r.bottom<=b.bottom+1;});assert(reachable,'侧栏底部操作不可达');
     }
     if(focus&&[1,2].includes(zoom))await page.screenshot({path:path.join(output,`zoom-${baseWidth}-${zoom}-${panel}.png`)});
     results.push({baseWidth,zoom:applied,focus,panel,...state});
    }
    if(focus){await page.keyboard.press('Escape');await settled();}
   }
  }
 }
 assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'real-zoom.json'),JSON.stringify({kind:'actual browser tab zoom via chrome.tabs.setZoom; isolated headless Chromium',initialDpr,results,errors,passed:true},null,2));
 console.log(JSON.stringify({passed:true,checks:results.length,zoom:[80,100,125,150,200],baseWidths:[1440,600],errors}));
}finally{await context.close();}
