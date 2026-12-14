import {test,expect,type Page} from '@playwright/test';
import fs from 'node:fs/promises';
import path from 'node:path';

async function open(page:Page){
 await page.route('**/src/engine/alphatab/practice-engine.ts*',async route=>{
  const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('measurement.classList.add(','window.cursorEngine=this;measurement.classList.add(')});
 });
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:60000});
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
}

test('真实曲谱的单音、多音、扫弦在同拍内向右滑动，听谱与静音共用引擎',async({page})=>{
 await open(page);
 const samples=await page.evaluate(()=>{
  const e=(window as any).cursorEngine,a=e.active,result:any[]=[];
  for(const staff of a.prepared.score.tracks[a.prepared.selectedTrack].staves)for(const bar of staff.bars)for(const voice of bar.voices)for(const beat of voice.beats){
   const kind=beat.brushType>0?'strum':beat.notes.length===1?'single':beat.notes.length>1?'multiple':null;
   if(!kind)continue;
   const start=a.api.tickCache.getBeatStart(beat),lookup=a.api.tickCache.findBeat(new Set([a.prepared.selectedTrack]),start+1);
   if(lookup?.beat.id!==beat.id||lookup.end-lookup.start<200)continue;
   const value={kind,id:String(beat.id),start:lookup.start,end:lookup.end,notes:beat.notes.length},index=result.findIndex(v=>v.kind===kind);
   if(index<0)result.push(value);else if(lookup.end-lookup.start>result[index].end-result[index].start)result[index]=value;
  }
  return result;
 });
 expect(samples.map(s=>s.kind).sort()).toEqual(['multiple','single','strum']);
 const checks=[];
 for(const transport of ['singAlong','audible'])for(const sample of samples){
  await page.evaluate(({sample,transport})=>{const e=(window as any).cursorEngine;e.pause();e.speed(.25);e.seekTick(sample.start+1);if(transport==='singAlong')e.startSingAlong();else e.play();},{sample,transport});
  // Start sampling after the audio worklet has actually advanced, excluding its cold start.
  await expect.poll(()=>page.evaluate(()=>(window as any).cursorEngine.state.position.playbackTick)).toBeGreaterThan(sample.start+10);
  const frames=await page.evaluate(()=>new Promise<any[]>(resolve=>{
   const frames:any[]=[],started=performance.now();
   const sample=()=>{const state=JSON.parse(document.querySelector('.practice-diagnostics pre')!.textContent!).state,marker=document.querySelector<HTMLElement>('.reader-current-beat');
    frames.push({time:performance.now()-started,beatId:marker?.dataset.beatId,x:parseFloat(marker?.style.left??'0'),tick:state.position.playbackTick});
    if(performance.now()-started<450)requestAnimationFrame(sample);else resolve(frames);
   };requestAnimationFrame(sample);
  }));
  await page.evaluate(()=>(window as any).cursorEngine.pause());
  await fs.mkdir('artifacts/playback-cursor',{recursive:true});await fs.writeFile(`artifacts/playback-cursor/${transport}-${sample.kind}.json`,JSON.stringify({sample,frames},null,2));
  const same=frames.filter(f=>f.beatId===sample.id),xs=same.map(f=>f.x);
  expect(new Set(xs).size,`${sample.kind} ${transport}: 同拍内多个指针位置`).toBeGreaterThan(3);
  expect(Math.max(...xs)-Math.min(...xs)).toBeGreaterThan(1);
  for(let i=1;i<same.length;i++)expect(same[i].x-same[i-1].x).toBeGreaterThanOrEqual(-.01);
  const paused=await page.locator('.reader-current-beat').evaluate(e=>(e as HTMLElement).style.left);await page.waitForTimeout(120);
  expect(await page.locator('.reader-current-beat').evaluate(e=>(e as HTMLElement).style.left)).toBe(paused);
  checks.push({sample,transport,frames});
 }
 await page.screenshot({path:'artifacts/playback-cursor/reader.png'});
 await fs.writeFile('artifacts/playback-cursor/frames.json',JSON.stringify(checks,null,2));
});

test('桌面和窄屏五档真实浏览器缩放与连续切换保持指针对齐',async()=>{
 test.setTimeout(180000);
 const {chromium}=await import('@playwright/test'),extension=path.resolve('.cache/cursor-zoom-extension');await fs.mkdir(extension,{recursive:true});
 await fs.writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'指针缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
 await fs.writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 const context=await chromium.launchPersistentContext(await fs.mkdtemp(path.resolve('.cache/cursor-zoom-profile-')),{headless:true,channel:'chromium',viewport:{width:1440,height:1000},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio','--autoplay-policy=no-user-gesture-required']});
 try{
  const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker'),page=await context.newPage();page.setDefaultTimeout(30000);await open(page);
  const zoom=(factor:number)=>worker.evaluate(async({url,factor})=>{const c=(globalThis as any).chrome,t=(await c.tabs.query({})).find((t:any)=>t.url===url);await c.tabs.setZoom(t.id,factor);return c.tabs.getZoom(t.id);},{url:page.url(),factor});
  const ready=()=>page.waitForFunction(()=>document.querySelector('.reader-view')?.getAttribute('data-reader-preparing')==='false');
  const checks=[];
  for(const width of [1440,600]){
   await zoom(1);await page.setViewportSize({width,height:1000});
   for(const factor of [.8,1,1.25,1.5,2,1]){
    console.info(`cursor zoom ${width} ${factor}`);expect(await zoom(factor)).toBeCloseTo(factor);await page.waitForTimeout(450);await ready();
    for(const scoreScale of [1,1.5]){
     await page.getByLabel('谱面大小',{exact:true}).fill(String(Math.round(scoreScale*100)));await page.waitForTimeout(180);
     await page.evaluate(()=>{const e=(window as any).cursorEngine;e.seekTick(240);});
     const g=await page.locator('.reader-current-beat').evaluate(marker=>{
      const e=(window as any).cursorEngine,p=e.state.position;
      const content=marker.closest('.reader-page-content')!.getBoundingClientRect(),paper=marker.closest('.reader-paper')!.getBoundingClientRect(),r=marker.getBoundingClientRect();
      return {x:r.left,expected:content.left+parseFloat((marker as HTMLElement).style.left)*paper.width/parseFloat((marker.closest('.reader-paper') as HTMLElement).style.width),width:r.width,beatId:(marker as HTMLElement).dataset.beatId,cursor:p.playbackCursor,overflow:document.documentElement.scrollWidth>innerWidth+1};
     });
     expect(g.cursor).toBeTruthy();expect(Math.abs(g.x-g.expected)).toBeLessThan(.6);expect(g.width).toBeGreaterThan(0);expect(g.overflow).toBe(false);
     checks.push({width,factor,scoreScale,...g});
    }
   }
  }
  for(const factor of [2,.8,1.5,1.25,1])await zoom(factor);await page.waitForTimeout(450);await ready();
  await fs.mkdir('artifacts/playback-cursor',{recursive:true});await fs.writeFile('artifacts/playback-cursor/zoom.json',JSON.stringify(checks,null,2));
 }finally{await context.close();}
});
