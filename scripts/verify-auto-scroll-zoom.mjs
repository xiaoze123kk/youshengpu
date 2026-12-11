import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium}=await import('playwright');
const directory=path.resolve('artifacts/auto-scroll-zoom-extension');
await mkdir(directory,{recursive:true});
await writeFile(path.join(directory,'manifest.json'),JSON.stringify({manifest_version:3,name:'自动滚动缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await writeFile(path.join(directory,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const context=await chromium.launchPersistentContext(path.resolve('.cache/auto-scroll-zoom-profile'),{
 headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],
 args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`,'--mute-audio'],
});
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});
 const page=await context.newPage();await page.goto('http://127.0.0.1:5173/');
 await page.locator('.library-view[data-loading=false][data-indexing=false]').waitFor();
 await page.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill('老街');
 await page.getByRole('button',{name:'打开曲谱：老街',exact:true}).click();
 await page.getByRole('heading',{name:'老街',exact:true}).waitFor();
 const results=[];
 for(const width of [1920,600]){
  await page.setViewportSize({width,height:900});
  for(const zoom of [.8,1,1.25,1.5,2,1]){
   const applied=await worker.evaluate(async value=>{
    const tabs=await chrome.tabs.query({}),tab=tabs.find(t=>t.url==='http://127.0.0.1:5173/');
    if(!tab)throw new Error('独立测试页不存在');await chrome.tabs.setZoom(tab.id,value);return chrome.tabs.getZoom(tab.id);
   },zoom);
   await page.waitForFunction(()=>document.querySelector('.reader-view')?.getAttribute('data-reader-preparing')==='false');
   await page.waitForTimeout(700);
   const state=await page.evaluate(()=>{
    const title=document.querySelector('.practice-title').getBoundingClientRect(),playback=document.querySelector('.compact-playback').getBoundingClientRect();
    const controls=[...document.querySelectorAll('.practice-header button,.playback-settings input,.playback-settings select,.reading-tools input,.reading-tools select,.file-action,.page-controls')].map(e=>({name:e.getAttribute('aria-label')||e.textContent,rect:e.getBoundingClientRect()})).filter(e=>e.rect.width>0);
    const headerControls=[...document.querySelectorAll('.practice-header button,.practice-title h1,.compact-playback output')].map(e=>({name:e.getAttribute('aria-label')||e.textContent,rect:e.getBoundingClientRect()}));
    const overlaps=headerControls.flatMap((a,i)=>headerControls.slice(i+1).filter(b=>Math.min(a.rect.right,b.rect.right)-Math.max(a.rect.left,b.rect.left)>1&&Math.min(a.rect.bottom,b.rect.bottom)-Math.max(a.rect.top,b.rect.top)>1).map(b=>[a.name,b.name]));
    return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,sameTitleRow:playback.top>=title.top&&playback.bottom<=title.bottom+1,footer:!!document.querySelector('footer.practice-transport'),clipped:controls.filter(e=>e.rect.left<0||e.rect.right>innerWidth+1).map(e=>e.name),overlaps};
   });
   assert(Math.abs(applied-zoom)<.001);assert(Math.abs(state.width-width/zoom)<3,'未应用真实浏览器缩放');assert(Math.abs(state.dpr-zoom)<.02,'DPR未反映真实缩放');
   assert(!state.overflow,JSON.stringify(state));assert(state.sameTitleRow);assert(!state.footer);assert.deepEqual(state.clipped,[]);assert.deepEqual(state.overlaps,[]);
   await page.getByRole('region',{name:'曲谱阅读区'}).evaluate(e=>{e.scrollTop=0;});
   await page.getByLabel('滚动方式',{exact:true}).selectOption('free');
   await page.getByLabel('自动滚动速度',{exact:true}).fill('30');
   await page.getByRole('button',{name:'自动滚动',exact:true}).click();
   const region=page.getByRole('region',{name:'曲谱阅读区'});
   const top=await region.evaluate(e=>e.scrollTop);await page.waitForTimeout(300);
   const motion=await region.evaluate(e=>({top:e.scrollTop,max:e.scrollHeight-e.clientHeight,preparing:e.getAttribute('data-reader-preparing')}));
   if(motion.top<=top+2){await page.screenshot({path:'artifacts/auto-scroll-zoom-failure.png'});console.log(JSON.stringify({width,zoom,top,motion,buttons:await page.locator('.practice-header').innerText()}));}
   assert(motion.top>top+2,'自动滚动没有向下移动');
   await page.getByRole('button',{name:'暂停滚动',exact:true}).click();
   await page.getByLabel('播放速度').selectOption('0.75');await page.getByLabel('播放进度').fill('5000');
   const time=page.getByLabel('播放时间',{exact:true});await time.scrollIntoViewIfNeeded();assert.match(await time.textContent(),/^0:05 \/ /);
   await page.getByRole('button',{name:'播放',exact:true}).click();await page.getByRole('button',{name:'暂停',exact:true}).click();
   await page.getByRole('button',{name:'播放',exact:true}).waitFor();
   await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
   await page.waitForFunction(()=>document.querySelector('.reader-view')?.getAttribute('data-reader-preparing')==='false');
   await page.waitForTimeout(200);
   const margins=await page.evaluate(()=>{
    const rail=document.querySelector('.practice-rail').getBoundingClientRect(),score=document.querySelector('.score-column').getBoundingClientRect();
    return {left:score.left-rail.right,right:innerWidth-score.right};
   });
   assert(margins.left>=6&&margins.left<=12,JSON.stringify(margins));assert(margins.right>=6&&margins.right<=12,JSON.stringify(margins));
   await page.evaluate(()=>scrollTo(0,0));
   if([1,2].includes(zoom))await page.screenshot({path:`artifacts/auto-scroll-${width}-${zoom*100}.png`});
   results.push({baseWidth:width,zoom:applied,...state,margins});
   await page.getByRole('button',{name:'曲库与设置',exact:true}).click();
  }
 }
 await writeFile('artifacts/auto-scroll-real-zoom.json',JSON.stringify({kind:'actual browser tab zoom via chrome.tabs.setZoom; isolated headless Chromium',results,passed:true},null,2));
 console.log(JSON.stringify({passed:true,checks:results.length,results}));
}finally{await context.close();}
