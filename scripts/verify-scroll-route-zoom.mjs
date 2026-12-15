import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium,expect}=await import('@playwright/test');
const extension=path.resolve('.cache/scroll-route-zoom-extension');await fs.mkdir(extension,{recursive:true});
await fs.mkdir('artifacts/scroll-route',{recursive:true});
await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'滚动跟谱缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await fs.writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const context=await chromium.launchPersistentContext(await fs.mkdtemp(path.resolve('.cache/scroll-route-zoom-profile-')),{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
const checks=[],errors=[];
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:5173/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:60000});
 await page.getByLabel('画面移动',{exact:true}).selectOption('continuous');
 const ready=async()=>{await expect(page.getByRole('region',{name:'曲谱阅读区'})).toHaveAttribute('data-reader-preparing','false',{timeout:30000});await page.waitForTimeout(400);};
 const diagnostic=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent));
 const zoom=factor=>worker.evaluate(async({url,factor})=>{const c=globalThis.chrome,tab=(await c.tabs.query({})).find(tab=>tab.url===url);await c.tabs.setZoom(tab.id,factor);return c.tabs.getZoom(tab.id);},{url:page.url(),factor});
 for(const width of [1440,600]){
  await zoom(1);await page.setViewportSize({width,height:1000});
  for(const factor of [.8,1,1.25,1.5,2,1]){
   assert(Math.abs(await zoom(factor)-factor)<.001);await ready();
   await expect(page.getByRole('alert')).toHaveCount(0);await expect(page.locator('.reader-current-beat,.reader-current-bar,.reader-note-current')).toHaveCount(0);
   const layout=await page.evaluate(()=>{
    const controls=[...document.querySelectorAll('.practice-header button,.reading-tools input,.reading-tools select')].map(node=>({name:node.getAttribute('aria-label')||node.textContent,rect:node.getBoundingClientRect()})).filter(item=>item.rect.width>0);
    const header=[...document.querySelectorAll('.practice-header button,.practice-title h1,.compact-playback output')].map(node=>({name:node.getAttribute('aria-label')||node.textContent,rect:node.getBoundingClientRect()}));
    return {width:innerWidth,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,clipped:controls.filter(item=>item.rect.left<0||item.rect.right>innerWidth+1).map(item=>item.name),overlaps:header.flatMap((a,i)=>header.slice(i+1).filter(b=>Math.min(a.rect.right,b.rect.right)-Math.max(a.rect.left,b.rect.left)>1&&Math.min(a.rect.bottom,b.rect.bottom)-Math.max(a.rect.top,b.rect.top)>1).map(b=>[a.name,b.name]))};
   });
   assert(Math.abs(layout.width-width/factor)<3);assert(Math.abs(layout.dpr-factor)<.02);assert(!layout.overflow);assert.deepEqual(layout.clipped,[]);assert.deepEqual(layout.overlaps,[]);
   await page.getByLabel('连续滚动速度',{exact:true}).fill('40');const before=await diagnostic();
   await page.getByRole('button',{name:/^(开始跟谱|继续跟谱|回到暂停处继续)$/}).click();await expect.poll(async()=>(await diagnostic()).routeRunning,{timeout:9000}).toBe(true);
   const region=page.getByRole('region',{name:'曲谱阅读区'}),top=await region.evaluate(node=>node.scrollTop);await page.waitForTimeout(350);
   const moved=await region.evaluate(node=>node.scrollTop);assert(moved>top+3);
   const during=await diagnostic();assert.equal(during.state.playing,false);assert.equal(during.state.position.playbackTick,before.state.position.playbackTick);
   await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();
   checks.push({width,factor,layout,pixels:moved-top,route:during.routeReading});console.log(`通过：${width}px / ${factor*100}%`);
   if(factor===1)await page.screenshot({path:`artifacts/scroll-route/zoom-${width}-${checks.length}.png`});
  }
 }
 await zoom(1);await page.setViewportSize({width:1920,height:1000});await ready();await page.getByRole('button',{name:'双页',exact:true}).click();await ready();assert.equal((await diagnostic()).reader.pageInfo.columns,2);
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await ready();await page.getByRole('button',{name:'曲库与设置',exact:true}).click();await ready();
 await page.emulateMedia({reducedMotion:'reduce'});await page.getByRole('button',{name:/^(开始跟谱|继续跟谱)$/}).click();await expect.poll(async()=>(await diagnostic()).routeRunning,{timeout:9000}).toBe(true);await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();
 assert.deepEqual(errors,[]);await page.screenshot({path:'artifacts/scroll-route/double-reader.png'});
 await fs.writeFile('artifacts/scroll-route/real-zoom.json',JSON.stringify({passed:true,browser:'isolated headless Chromium; chrome.tabs.setZoom',checks,doublePage:true,reducedMotion:true,errors},null,2));
}finally{await context.close();}
