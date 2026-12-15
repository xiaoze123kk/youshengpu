import {test,expect,chromium} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';
import {libraryReady} from './library-helpers';

test('曲库首页覆盖桌面、窄屏五档真实浏览器缩放及连续切换',async()=>{
 test.setTimeout(180000);
 const extension=path.resolve('.cache/library-zoom-extension');await fs.mkdir(extension,{recursive:true});
 await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'曲库后台缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
 await fs.writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 const profile=await fs.mkdtemp(path.resolve('.cache/library-zoom-profile-'));
 const context=await chromium.launchPersistentContext(profile,{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
 try{
  const worker=context.serviceWorkers().find(worker=>worker.url().startsWith('chrome-extension:'))||await context.waitForEvent('serviceworker',{predicate:worker=>worker.url().startsWith('chrome-extension:')});
  const page=await context.newPage(),errors:string[]=[],checks=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(test.info().project.use.baseURL!+'/');await libraryReady(page);
  await page.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill('安静');
  const zoom=(factor:number)=>worker.evaluate(async({url,factor})=>{const chrome=(globalThis as any).chrome,tab=(await chrome.tabs.query({})).find((tab:any)=>tab.url===url);await chrome.tabs.setZoom(tab.id,factor);return chrome.tabs.getZoom(tab.id);},{url:page.url(),factor});
  for(const width of [1440,600]){
   await zoom(1);await page.setViewportSize({width,height:1000});
   for(const factor of [.8,1,1.25,1.5,2]){
    expect(await zoom(factor)).toBeCloseTo(factor);
    await page.waitForTimeout(450);
    await expect(page.getByRole('img',{name:'安静的真实谱面预览'})).toBeVisible({timeout:30000});
    const geometry=await page.evaluate(()=>{
     const bounds=(selector:string)=>{const b=document.querySelector(selector)!.getBoundingClientRect();return {x:b.x,y:b.y,width:b.width,height:b.height,right:b.right,bottom:b.bottom};};
     return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,bodyScroll:document.documentElement.scrollHeight>innerHeight+1,search:bounds('.library-search'),list:bounds('.library-view'),card:bounds('.score-card'),image:bounds('.score-card-preview img'),nav:bounds('.practice-rail')};
    });
    expect(Math.abs(geometry.width-width/factor)).toBeLessThan(3);expect(geometry.overflow).toBe(false);expect(geometry.bodyScroll).toBe(false);
    expect(geometry.search.x).toBeGreaterThanOrEqual(geometry.nav.right);expect(geometry.search.right).toBeLessThanOrEqual(geometry.width+1);
    expect(geometry.list.height).toBeGreaterThan(60);expect(geometry.list.bottom).toBeLessThanOrEqual(geometry.height+1);
    expect(geometry.image.right).toBeLessThanOrEqual(geometry.card.right+1);
    await page.locator('.library-view').evaluate(e=>{e.scrollTop=e.scrollHeight;});await page.locator('.library-view').evaluate(e=>{e.scrollTop=0;});
    await expect(page.getByRole('button',{name:'打开曲谱：安静',exact:true})).toBeEnabled();
    checks.push({baseWidth:width,factor,...geometry});
    await page.screenshot({path:`artifacts/library/layout-${width}-${factor*100}.png`});
   }
  }
  for(const factor of [2,.8,1.5,1.25,1])await zoom(factor);
  await page.waitForTimeout(500);await expect(page.getByRole('img',{name:'安静的真实谱面预览'})).toBeVisible();
  expect(errors).toEqual([]);
  await fs.writeFile('artifacts/library/layout-checks.json',JSON.stringify({kind:'actual chrome.tabs.setZoom; independent headless Chromium; no DPR compensation switch',checks,rapidZoom:true,errors},null,2));
 }finally{await context.close();}
});

test('曲库页面整体滚动，打开并返回后保留搜索与列表位置',async({page})=>{
 await page.goto('/');await libraryReady(page);
 const list=page.getByRole('region',{name:'本地曲谱列表'});await list.evaluate(e=>{e.scrollTop=400;});
 await expect.poll(()=>list.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);
 const first=page.locator('.score-card').nth(4).locator('.score-card-open');await first.scrollIntoViewIfNeeded();
 // Lazy previews can expand while Playwright is preparing the click. Capture the actual navigation point.
 await first.evaluate(button=>button.addEventListener('click',()=>{
  (window as any).libraryPositionAtOpen={scroll:button.closest('.library-view')!.scrollTop,top:button.getBoundingClientRect().top};
 },{capture:true,once:true}));
 await first.click();const before=await page.evaluate(()=>(window as any).libraryPositionAtOpen);
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();
 await expect.poll(async()=>(await first.boundingBox())!.y).toBeCloseTo(before.top,0);
 expect(await list.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);expect(before.scroll).toBeGreaterThan(100);
 expect(await page.evaluate(()=>scrollY)).toBe(0);
});
