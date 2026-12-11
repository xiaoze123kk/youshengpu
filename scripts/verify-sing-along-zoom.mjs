import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium,expect}=await import('@playwright/test');
const directory=path.resolve('.cache/sing-along-zoom-extension');await fs.mkdir(directory,{recursive:true});
await fs.writeFile(path.join(directory,'manifest.json'),JSON.stringify({manifest_version:3,name:'弹唱跟谱缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
await fs.writeFile(path.join(directory,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
const context=await chromium.launchPersistentContext(path.resolve('.cache/sing-along-zoom-profile'),{headless:true,channel:'chromium',viewport:{width:1920,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${directory}`,`--load-extension=${directory}`,'--mute-audio']});
const page=await context.newPage(),results=[];
const artifact=name=>path.join(process.env.SING_ARTIFACTS??'artifacts/sing-along',name);
const motion=process.env.SING_MOTION??'line';
try{
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker');
 await page.route('**/src/engine/alphatab/practice-engine.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('measurement.classList.add(', 'window.singEngine=this;measurement.classList.add(')});});
 await page.goto('http://127.0.0.1:5173/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');
 const region=page.getByRole('region',{name:'曲谱阅读区'});
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:30000});
 for(const width of (process.env.SING_ZOOM_WIDTHS?.split(',').map(Number)??[1920,600])){
  await page.setViewportSize({width,height:1000});
  for(const zoom of (process.env.SING_ZOOMS?.split(',').map(Number)??[.8,1,1.25,1.5,2,1])){
   const actual=await worker.evaluate(async value=>{const tabs=await chrome.tabs.query({}),tab=tabs.find(t=>t.url==='http://127.0.0.1:5173/');await chrome.tabs.setZoom(tab.id,value);return chrome.tabs.getZoom(tab.id);},zoom);
   await expect(region).toHaveAttribute('data-reader-preparing','false');await page.waitForTimeout(650);
   await page.getByLabel('滚动方式',{exact:true}).selectOption('singAlong');
   await page.getByLabel('画面移动',{exact:true}).selectOption(motion);
   await page.evaluate(()=>{const e=window.singEngine;e.pause();e.seekTick(e.performances(9)[1].startTick);});
   await page.getByRole('button',{name:/^(开始跟谱|继续跟谱|回到暂停处继续)$/}).click();
   await page.waitForFunction(()=>window.singEngine.snapshot().tick>window.singEngine.performances(9)[1].startTick+100);
   await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();
   await page.waitForFunction(()=>!JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.playing);
   const state=await page.evaluate(()=>{
    const visible=e=>{const style=getComputedStyle(e),r=e.getBoundingClientRect();return style.visibility!=='hidden'&&style.display!=='none'&&r.width>0&&r.height>0;};
    const elements=[...document.querySelectorAll('.practice-header button,.practice-title h1,.compact-playback output')].filter(visible).map(e=>({name:e.getAttribute('aria-label')||e.textContent,rect:e.getBoundingClientRect()}));
    const overlaps=elements.flatMap((a,i)=>elements.slice(i+1).filter(b=>Math.min(a.rect.right,b.rect.right)-Math.max(a.rect.left,b.rect.left)>1&&Math.min(a.rect.bottom,b.rect.bottom)-Math.max(a.rect.top,b.rect.top)>1).map(b=>[a.name,b.name]));
    const cursor=document.querySelector('.reader-current-beat').getBoundingClientRect(),view=document.querySelector('.reader-view').getBoundingClientRect();
    return {width:innerWidth,dpr:devicePixelRatio,overflow:document.documentElement.scrollWidth>innerWidth+1,overlaps,clipped:elements.filter(e=>e.rect.left<0||e.rect.right>innerWidth+1).map(e=>e.name),cursorVisible:cursor.bottom>view.top&&cursor.top<view.bottom&&cursor.right>view.left&&cursor.left<view.right,readingHeight:view.height};
   });
   assert(Math.abs(actual-zoom)<.001);assert(Math.abs(state.width-width/zoom)<3);assert(Math.abs(state.dpr-zoom)<.02);
   assert(!state.overflow,JSON.stringify(state));assert.deepEqual(state.overlaps,[]);assert.deepEqual(state.clipped,[]);assert(state.cursorVisible,JSON.stringify(state));assert(state.readingHeight>40,JSON.stringify(state));
   const motionBounds=await page.getByLabel('画面移动',{exact:true}).boundingBox();assert(motionBounds.width>20&&motionBounds.x>=0&&motionBounds.x+motionBounds.width<=state.width+1);
   const beforeChoice=await page.locator('.practice-diagnostics pre').textContent();
   await page.evaluate(()=>{
    window.choiceDebug={events:[],calls:[],occurrences:window.singEngine.performances(9)};
    for(const name of ['pointerdown','click'])document.addEventListener(name,event=>window.choiceDebug.events.push({name,label:event.target.getAttribute('aria-label'),x:event.clientX,y:event.clientY}),{capture:true,once:true});
    const e=window.singEngine,seek=e.seekBeat.bind(e),performances=e.performances.bind(e);
    e.seekBeat=(...args)=>{window.choiceDebug.calls.push({seek:args});return seek(...args);};
    e.performances=(...args)=>{const result=performances(...args);window.choiceDebug.calls.push({performances:args,result});return result;};
   });
   await page.getByRole('button',{name:'跳到第 10 小节第 1 拍',exact:true}).click();const dialog=page.getByRole('dialog',{name:'选择演奏轮次'});
   try{await expect(dialog).toBeVisible();}catch(error){await fs.writeFile(artifact('choice-failure.json'),JSON.stringify({width,zoom,debug:await page.evaluate(()=>window.choiceDebug),before:JSON.parse(beforeChoice),after:JSON.parse(await page.locator('.practice-diagnostics pre').textContent())},null,2));throw error;}
   const bounds=await dialog.boundingBox();assert(bounds.x>=0&&bounds.y>=0&&bounds.x+bounds.width<=state.width+1);
   await page.getByRole('button',{name:'第 2 遍',exact:true}).click();
   await page.getByLabel('谱面大小',{exact:true}).fill('125');await expect(region).toHaveAttribute('data-reader-preparing','false');
   await page.getByRole('button',{name:'继续跟谱',exact:true}).click();await page.waitForTimeout(200);
   await page.getByLabel('谱面大小',{exact:true}).fill('100');await page.waitForFunction(()=>!JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.playing);
   await page.getByLabel('滚动方式',{exact:true}).selectOption('free');await expect(page.getByLabel('自动滚动速度',{exact:true})).toBeVisible();
   await page.getByLabel('滚动方式',{exact:true}).selectOption('singAlong');
   await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await expect(region).toHaveAttribute('data-reader-preparing','false');
   await page.getByRole('button',{name:'双页',exact:true}).click();await expect(region).toHaveAttribute('data-reader-preparing','false');
   await page.getByRole('button',{name:'单页',exact:true}).click();await expect(region).toHaveAttribute('data-reader-preparing','false');
   if(zoom===1||zoom===2)await page.screenshot({path:artifact(`zoom-${width}-${zoom*100}.png`)});
   await page.getByRole('button',{name:'曲库与设置',exact:true}).click();await expect(region).toHaveAttribute('data-reader-preparing','false');
   results.push({motion,baseWidth:width,zoom:actual,...state});console.log(JSON.stringify(results.at(-1)));
  }
 }
 await fs.writeFile(artifact('zoom-real.json'),JSON.stringify({passed:true,method:'chrome.tabs.setZoom; isolated headless Chromium',dprCompensation:'not present in reader implementation',results},null,2));
}catch(error){await page.screenshot({path:artifact('zoom-failure.png')});throw error;}finally{await context.close();}
