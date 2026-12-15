import {test,expect,type Page} from '@playwright/test';
import fs from 'node:fs/promises';
test.setTimeout(120000);
const diagnostic=(page:Page)=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent!));
async function ready(page:Page){await expect(page.getByRole('region',{name:'曲谱阅读区'})).toHaveAttribute('data-reader-preparing','false',{timeout:60000});}
async function open(page:Page,file='artifacts/private-samples/wXmgLLzp.yopu.json'){
 await page.route('**/src/engine/alphatab/practice-engine.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('measurement.classList.add(','window.routeEngine=this;window.routeInstances=(window.routeInstances||0)+1;measurement.classList.add(')});});
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles(file);
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:60000});await ready(page);
 await page.getByLabel('画面移动',{exact:true}).selectOption('continuous');await ready(page);
 await expect.poll(async()=>Boolean((await diagnostic(page)).routeReading)).toBe(true);
 await expect(page.getByRole('alert')).toHaveCount(0);
}
async function start(page:Page,clocked=false){
 const button=page.getByRole('button',{name:/^(开始跟谱|继续跟谱|回到暂停处继续)$/});if(clocked)await button.dispatchEvent('click');else await button.click();
 await expect(page.getByRole('button',{name:'准备 5 秒 · 取消',exact:true})).toBeVisible();
 if(clocked)await page.clock.runFor(5050);else await expect.poll(async()=>(await diagnostic(page)).routeRunning,{timeout:9000}).toBe(true);expect((await diagnostic(page)).routeRunning).toBe(true);
}
async function choose(page:Page,bar:number,occurrence:number,clocked=false){
 const target=page.getByRole('button',{name:`跳到第 ${bar+1} 小节第 1 拍`,exact:true}).first();if(clocked)await target.dispatchEvent('click');else await target.click();
 if(await page.getByRole('dialog',{name:'选择演奏轮次'}).count()){const button=page.getByRole('button',{name:`第 ${occurrence+1} 遍`,exact:true});if(clocked)await button.dispatchEvent('click');else await button.click();}
}
async function rowPosition(page:Page,bar:number){return page.evaluate(bar=>{
 const d=JSON.parse(document.querySelector('.practice-diagnostics pre')!.textContent!),row=d.reader.layout.systems.find((r:any)=>r.barIndices.includes(bar)),page=d.reader.pages.find((p:any)=>p.systemIndices.includes(row.index));
 const viewport=document.querySelector('.reader-view')!,paper=viewport.querySelector(`[data-page-index="${page.index}"]`)!,content=paper.querySelector('.reader-page-content')!.getBoundingClientRect(),bounds=viewport.getBoundingClientRect(),ratio=paper.getBoundingClientRect().width/d.reader.layout.width;
 return {top:content.top+(row.top-page.top)*ratio-bounds.top,bottom:content.top+(row.bottom-page.top)*ratio-bounds.top,bars:row.barIndices};
 },bar);}

test('连续滚动不显示指针，静止音乐tick下匀速移动、调速和暂停恢复',async({page})=>{
 await open(page);const region=page.locator('.reader-view');
 await expect(page.locator('.reader-current-beat,.reader-current-bar,.reader-note-current')).toHaveCount(0);
 await page.getByLabel('连续滚动速度',{exact:true}).fill('20');
 const tick=(await diagnostic(page)).state.position.playbackTick;
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();const before=await region.evaluate(e=>e.scrollTop);
 await page.waitForTimeout(1000);await expect(page.getByRole('button',{name:/准备 \d 秒 · 取消/})).toBeVisible();expect(await region.evaluate(e=>e.scrollTop)).toBe(before);expect((await diagnostic(page)).state.playing).toBe(false);
 await expect.poll(async()=>(await diagnostic(page)).routeRunning,{timeout:7000}).toBe(true);const first=await region.evaluate(e=>({top:e.scrollTop,time:performance.now()}));await page.waitForTimeout(1000);const slow=await region.evaluate(e=>({top:e.scrollTop,time:performance.now()}));expect((slow.top-first.top)*1000/(slow.time-first.time)).toBeGreaterThan(18);expect((slow.top-first.top)*1000/(slow.time-first.time)).toBeLessThan(22);
 await page.getByLabel('连续滚动速度',{exact:true}).fill('60');const second=await region.evaluate(e=>({top:e.scrollTop,time:performance.now()}));await page.waitForTimeout(1000);const fast=await region.evaluate(e=>({top:e.scrollTop,time:performance.now()}));expect((fast.top-second.top)*1000/(fast.time-second.time)).toBeGreaterThan(57);expect((fast.top-second.top)*1000/(fast.time-second.time)).toBeLessThan(63);
 expect((await diagnostic(page)).state.position.playbackTick).toBe(tick);expect((await diagnostic(page)).state.playing).toBe(false);
 await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();const paused=await region.evaluate(e=>e.scrollTop);await page.waitForTimeout(300);expect(await region.evaluate(e=>e.scrollTop)).toBe(paused);
 await start(page);await page.getByRole('button',{name:'我的曲谱',exact:true}).click();const hidden=await region.evaluate(e=>e.scrollTop);await page.waitForTimeout(300);expect(await region.evaluate(e=>e.scrollTop)).toBe(hidden);
 await page.getByRole('button',{name:'返回曲谱',exact:true}).click();expect((await diagnostic(page)).routeRunning).toBe(false);await expect(page.getByLabel('连续滚动速度',{exact:true})).toHaveValue('60');
 await page.screenshot({path:'artifacts/scroll-route/continuous-reader.png'});
});

test('真实曲谱滚到行尾才按33→10、第二遍27→34及35→36继续，保留轮次',async({page})=>{
 await open(page);await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+1000));await page.getByLabel('连续滚动速度',{exact:true}).fill('80');const evidence=[];
 for(const [bar,occurrence,nextBar,nextOccurrence] of [[32,0,9,1],[26,1,33,0],[34,0,35,0]]){
  await choose(page,bar,occurrence,true);await start(page,true);const from=await rowPosition(page,bar),tick=(await diagnostic(page)).state.position.playbackTick;
  const duration=Math.max(0,from.bottom-24)/80*1000;
  await page.clock.runFor(Math.max(0,duration-60));
  const before=await diagnostic(page),order=await page.evaluate(()=>(window as any).routeEngine.performanceOrder());
  expect(order[before.routeReading.performanceIndex].barIndex).toBeLessThanOrEqual(bar);
  expect(order[before.routeReading.performanceIndex].occurrenceIndex).toBe(occurrence);
  await page.clock.runFor(100);const after=await diagnostic(page),step=order[after.routeReading.performanceIndex];
  expect(step).toMatchObject({barIndex:nextBar,occurrenceIndex:nextOccurrence});
  const target=await rowPosition(page,nextBar);expect(Math.abs(target.top-24)).toBeLessThan(70);
  expect(after.state.position.playbackTick).toBe(tick);expect(after.state.playing).toBe(false);
  evidence.push({from:[bar+1,occurrence+1],to:[nextBar+1,nextOccurrence+1],source:from,target,step});
  await page.getByRole('button',{name:'暂停跟谱',exact:true}).dispatchEvent('click');
 }
 expect(await page.evaluate(()=>(window as any).routeInstances)).toBe(1);
 await fs.mkdir('artifacts/scroll-route',{recursive:true});await fs.writeFile('artifacts/scroll-route/real-routes.json',JSON.stringify(evidence,null,2));
});

test('普通GP切换模式、倒数取消、重排、后台与曲终停止',async({page})=>{
 await open(page,'public/samples/afternoon.gp');const region=page.locator('.reader-view');
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();await page.getByRole('button',{name:'准备 5 秒 · 取消',exact:true}).click();await page.waitForTimeout(5200);expect((await diagnostic(page)).routeRunning).toBe(false);
 await start(page);await region.dispatchEvent('wheel',{deltaY:100});expect((await diagnostic(page)).routeRunning).toBe(false);
 await start(page);await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});expect((await diagnostic(page)).routeRunning).toBe(false);
 await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,value:false}));
 await page.getByRole('button',{name:'双页',exact:true}).click();await ready(page);expect((await diagnostic(page)).routeRunning).toBe(false);
 await page.getByLabel('画面移动',{exact:true}).selectOption('line');await ready(page);await expect(page.locator('.reader-current-beat')).toHaveCount(1);
 await page.getByLabel('画面移动',{exact:true}).selectOption('continuous');await ready(page);await expect(page.locator('.reader-current-beat')).toHaveCount(0);
 await page.getByLabel('连续滚动速度',{exact:true}).fill('80');
 const last=await page.evaluate(()=>(window as any).routeEngine.performanceOrder().at(-1));await choose(page,last.barIndex,last.occurrenceIndex);await start(page);
 const row=await rowPosition(page,last.barIndex);await expect.poll(async()=>(await diagnostic(page)).routeReading.finished,{timeout:Math.max(5000,row.bottom/80*1000+2000)}).toBe(true);
 expect((await diagnostic(page)).routeReading.finished).toBe(true);expect((await diagnostic(page)).routeRunning).toBe(false);
 const final=await rowPosition(page,last.barIndex);expect(final.top).toBeGreaterThanOrEqual(0);expect(final.top).toBeLessThan(50);
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeVisible();
});

test('双页从左页到右页及下一页组按路线定位后继续下滑',async({page})=>{
 await page.setViewportSize({width:1920,height:1000});await open(page);
 await page.getByRole('button',{name:'双页',exact:true}).click();await ready(page);
 expect((await diagnostic(page)).reader.pageInfo.columns).toBe(2);
 await page.clock.install();await page.clock.pauseAt(new Date(Date.now()+1000));await page.getByLabel('连续滚动速度',{exact:true}).fill('80');
 const pages=(await diagnostic(page)).reader.pages;
 for(const index of [0,1]){
  const bar=pages[index].barIndices.at(-1),targetBar=pages[index+1].barIndices[0];
  await choose(page,bar,0,true);await start(page,true);const from=await rowPosition(page,bar);
  await page.clock.runFor(Math.max(0,from.bottom-24)/80*1000+50);
  const d=await diagnostic(page),order=await page.evaluate(()=>(window as any).routeEngine.performanceOrder());
  expect(order[d.routeReading.performanceIndex].barIndex).toBe(targetBar);expect(Math.abs((await rowPosition(page,targetBar)).top-24)).toBeLessThan(10);
  await page.getByRole('button',{name:'暂停跟谱',exact:true}).dispatchEvent('click');
 }
});

test('连续模式切有声播放显示指针，暂停继续保留准确音乐位置',async({page})=>{
 await open(page,'public/samples/afternoon.gp');await choose(page,5,0);
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=>(await diagnostic(page)).state.playing).toBe(true);await expect(page.locator('.reader-current-beat')).toHaveCount(1);
 await page.waitForTimeout(400);await page.getByRole('button',{name:'暂停',exact:true}).click();
 const paused=(await diagnostic(page)).state.position.playbackTick;await page.waitForTimeout(150);expect((await diagnostic(page)).state.position.playbackTick).toBe(paused);
 await page.getByRole('button',{name:'播放',exact:true}).click();await expect.poll(async()=>(await diagnostic(page)).state.position.playbackTick).toBeGreaterThan(paused);
 await page.getByRole('button',{name:'暂停',exact:true}).click();expect((await diagnostic(page)).routeRunning).toBe(false);
 await page.getByLabel('滚动方式',{exact:true}).selectOption('free');await page.getByLabel('自动滚动速度',{exact:true}).fill('35');
 await page.getByLabel('滚动方式',{exact:true}).selectOption('singAlong');await ready(page);await expect(page.getByLabel('连续滚动速度',{exact:true})).toHaveValue('15');
});
