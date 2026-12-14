import {test,expect as baseExpect,type Page} from '@playwright/test';
const expect=baseExpect.configure({timeout:10000});
test.setTimeout(120000);
async function open(page:Page,file='artifacts/private-samples/wXmgLLzp.yopu.json'){
 await page.route('**/src/engine/alphatab/practice-engine.ts*',async route=>{
  const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('measurement.classList.add(', 'window.singEngine=this;window.singInstances=(window.singInstances||0)+1;measurement.classList.add(')});
 });
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles(file);
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:30000});
 await expect(page.getByRole('region',{name:'曲谱阅读区'})).toHaveAttribute('data-reader-preparing','false');
}
const diagnostic=(page:Page)=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent!).state);

test('准备按钮在桌面和窄屏五档等效缩放视口内可达',async({page})=>{
 await open(page,'public/samples/afternoon.gp');
 for(const base of [1440,720])for(const zoom of [.8,1,1.25,1.5,2]){
  await page.setViewportSize({width:Math.round(base/zoom),height:Math.round(1000/zoom)});
  await expect(page.getByRole('region',{name:'曲谱阅读区'})).toHaveAttribute('data-reader-preparing','false');
  await page.waitForTimeout(400);
  await page.getByRole('button',{name:'开始跟谱',exact:true}).click();
  const cancel=page.getByRole('button',{name:/准备 \d 秒 · 取消/});await expect(cancel).toBeVisible();
  const bounds=await cancel.boundingBox();expect(bounds!.x).toBeGreaterThanOrEqual(0);expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.screenshot({path:`artifacts/sing-along/countdown-${base}-${zoom}.png`});await cancel.click();
 }
});

test('拿琴准备五秒后才开始，取消、返回、后台和布局调整废弃倒数',async({page})=>{
 await open(page,'public/samples/afternoon.gp');
 const start=page.getByRole('button',{name:'开始跟谱',exact:true});
 await start.click();
 await expect(page.getByRole('button',{name:'准备 5 秒 · 取消',exact:true})).toBeVisible();
 const tick=(await diagnostic(page)).position?.playbackTick;
 await page.waitForTimeout(2100);expect((await diagnostic(page)).playing).toBe(false);
 expect((await diagnostic(page)).position?.playbackTick).toBe(tick);
 await page.getByRole('button',{name:/准备 \d 秒 · 取消/}).click();await expect(start).toBeVisible();
 await page.waitForTimeout(3200);expect((await diagnostic(page)).playing).toBe(false);
 await start.click();await page.getByRole('button',{name:'我的曲谱',exact:true}).click();
 await page.getByRole('button',{name:'返回曲谱',exact:true}).click();await expect(start).toBeVisible();
 await start.click();await page.getByRole('button',{name:'双页',exact:true}).click();
 await expect(page.getByRole('region',{name:'曲谱阅读区'})).toHaveAttribute('data-reader-preparing','false');await expect(start).toBeVisible();
 await start.click();await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 await expect(start).toBeVisible();await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});});
 await start.click();await expect(page.getByRole('button',{name:'暂停跟谱',exact:true})).toBeVisible({timeout:8000});
 expect((await diagnostic(page)).transport).toBe('singAlong');
 await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();
 await page.getByRole('button',{name:'继续跟谱',exact:true}).click();await expect(page.getByRole('button',{name:'准备 5 秒 · 取消',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'播放曲谱',exact:true}).click();await expect(page.getByRole('button',{name:/准备 \d 秒 · 取消/})).toHaveCount(0);
 await expect.poll(async()=>(await diagnostic(page)).transport).toBe('audible');
});

test('连续弹唱随音乐缓慢滚动，保留反复跳转和暂停轮次，按行选项可恢复',async({page})=>{
 await open(page);const motion=page.getByLabel('画面移动',{exact:true}),region=page.getByRole('region',{name:'曲谱阅读区'});
 await expect(motion).toHaveValue('line');await motion.selectOption('continuous');
 await page.evaluate(()=>{const engine=(window as any).singEngine;engine.seekTick(engine.performances(17)[0].startTick+120);});
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();
 const start=await region.evaluate(e=>e.scrollTop);await expect.poll(()=>region.evaluate(e=>e.scrollTop)).toBeGreaterThan(start+2);
 expect((await diagnostic(page)).transport).toBe('singAlong');
 await expect(page.locator('.reader-current-beat')).toBeInViewport();
 await motion.selectOption('line');await expect.poll(async()=>(await diagnostic(page)).playing).toBe(false);
 const tick=(await diagnostic(page)).position.playbackTick;await page.waitForTimeout(250);expect((await diagnostic(page)).position.playbackTick).toBe(tick);
 await motion.selectOption('continuous');
 for(const [bar,occurrence,nextBar,nextOccurrence] of [[32,0,9,1],[26,1,33,0],[34,0,35,0]]){
  await page.evaluate(({bar,occurrence})=>{const engine=(window as any).singEngine;engine.seekTick(engine.performances(bar).find((s:any)=>s.occurrenceIndex===occurrence).endTick-240);},{bar,occurrence});
  await page.getByRole('button',{name:'继续跟谱',exact:true}).click();
  await expect.poll(async()=>{const s=await diagnostic(page);return [s.position.barIndex,s.position.occurrenceIndex];}).toEqual([nextBar,nextOccurrence]);
  await expect(page.locator('.reader-current-beat')).toBeInViewport();await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();
 }
 await region.hover();await page.mouse.wheel(0,250);await expect(page.getByRole('button',{name:'回到暂停处继续',exact:true})).toBeVisible();
 const paused=(await diagnostic(page)).position;await page.getByRole('button',{name:'回到暂停处继续',exact:true}).click();
 await expect.poll(async()=>(await diagnostic(page)).position.playbackTick).toBeGreaterThan(paused.playbackTick);
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();await page.getByRole('button',{name:'返回曲谱',exact:true}).click();await expect(motion).toHaveValue('continuous');
 await page.getByLabel('滚动方式',{exact:true}).selectOption('free');await expect(motion).toBeHidden();await page.getByLabel('滚动方式',{exact:true}).selectOption('singAlong');await expect(motion).toHaveValue('continuous');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');await expect(motion).toHaveValue('line');
});
test('默认静音跟谱准备后开始，手动操作暂停，继续回到音乐位置，返回列表不自动恢复',async({page})=>{
 await open(page);await expect(page.getByLabel('滚动方式',{exact:true})).toHaveValue('singAlong');
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();
 await expect.poll(async()=>(await diagnostic(page)).position.playbackTick).toBeGreaterThan(100);
 expect((await diagnostic(page)).transport).toBe('singAlong');
 expect(await page.evaluate(()=>(window as any).singInstances)).toBe(1);
 await page.getByLabel('演奏速度',{exact:true}).fill('75');expect((await diagnostic(page)).speed).toBe(.75);
 const region=page.getByRole('region',{name:'曲谱阅读区'});await region.hover();await page.mouse.wheel(0,500);
 await expect(page.getByRole('button',{name:'回到暂停处继续',exact:true})).toBeVisible();
 const paused=(await diagnostic(page)).position.playbackTick;await page.waitForTimeout(200);expect((await diagnostic(page)).position.playbackTick).toBe(paused);
 await page.getByRole('button',{name:'回到暂停处继续',exact:true}).click();await expect.poll(async()=>(await diagnostic(page)).position.playbackTick).toBeGreaterThan(paused);
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();const hidden=(await diagnostic(page)).position.playbackTick;await page.waitForTimeout(200);expect((await diagnostic(page)).position.playbackTick).toBe(hidden);
 await page.getByRole('button',{name:'返回曲谱',exact:true}).click();expect((await diagnostic(page)).playing).toBe(false);
 await page.screenshot({path:'artifacts/sing-along/reader.png'});
});
test('普通GP跟谱重排和后台暂停，进度与速度保留，新曲谱重置默认',async({page})=>{
 await open(page,'public/samples/afternoon.gp');
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();
 await expect.poll(async()=>(await diagnostic(page)).position.playbackTick).toBeGreaterThan(100);
 await page.getByRole('button',{name:'双页',exact:true}).click();
 await expect(page.getByRole('region',{name:'曲谱阅读区'})).toHaveAttribute('data-reader-preparing','false');
 expect((await diagnostic(page)).playing).toBe(false);
 await page.getByRole('button',{name:'继续跟谱',exact:true}).click();
 await expect(page.getByRole('button',{name:'暂停跟谱',exact:true})).toBeVisible();
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 await expect.poll(async()=>(await diagnostic(page)).playing).toBe(false);
 const tick=(await diagnostic(page)).position.playbackTick;
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});await page.waitForTimeout(200);
 expect((await diagnostic(page)).position.playbackTick).toBe(tick);
 await page.getByLabel('滚动方式',{exact:true}).selectOption('free');
 await page.getByLabel('播放速度').selectOption('0.75');
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();
 await page.getByRole('button',{name:'打开曲谱：我不难过',exact:true}).click();
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:30000});
 await expect(page.getByLabel('滚动方式',{exact:true})).toHaveValue('singAlong');expect((await diagnostic(page)).speed).toBe(1);
});
test('真实反复路线、重复小节选遍、自由滚动和有声播放切换',async({page})=>{
 await open(page);
 for(const [bar,occurrence,nextBar,nextOccurrence] of [[32,0,9,1],[26,1,33,0],[34,0,35,0]]){
  await page.evaluate(({bar,occurrence})=>{const engine=(window as any).singEngine,step=engine.performances(bar).find((s:any)=>s.occurrenceIndex===occurrence);engine.pause();engine.seekTick(step.endTick-240);},{bar,occurrence});
  await page.getByRole('button',{name:/^(开始跟谱|继续跟谱)$/}).click();
  await expect.poll(async()=>{const s=await diagnostic(page);return [s.position.barIndex,s.position.occurrenceIndex];}).toEqual([nextBar,nextOccurrence]);
  await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();
  await expect(page.locator('.reader-current-beat')).toBeInViewport();
 }
 await page.getByRole('button',{name:'跳到第 10 小节第 1 拍',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'选择演奏轮次'})).toBeVisible();await page.getByRole('button',{name:'第 2 遍',exact:true}).click();
 expect((await diagnostic(page)).position).toMatchObject({barIndex:9,occurrenceIndex:1});expect((await diagnostic(page)).playing).toBe(false);
 await page.getByRole('button',{name:'继续跟谱',exact:true}).click();await page.getByRole('button',{name:'播放曲谱',exact:true}).click();
 await expect.poll(async()=>(await diagnostic(page)).transport).toBe('audible');await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.getByLabel('滚动方式',{exact:true}).selectOption('free');await expect(page.getByLabel('自动滚动速度',{exact:true})).toBeVisible();
 const tick=(await diagnostic(page)).position.playbackTick;await page.getByRole('button',{name:'自动滚动',exact:true}).click();await page.waitForTimeout(200);expect((await diagnostic(page)).position.playbackTick).toBe(tick);
});
test('打开新曲谱激活失败后恢复静音会话、第二遍位置和速度，保持暂停',async({page})=>{
 await open(page);await page.getByRole('button',{name:'开始跟谱',exact:true}).click();
 await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();await expect.poll(async()=>(await diagnostic(page)).playing).toBe(false);
 await page.getByLabel('演奏速度',{exact:true}).fill('75');
 await page.evaluate(()=>{const e=(window as any).singEngine;e.seekTick(e.performances(9)[1].startTick+120);});
 await expect.poll(async()=>(await diagnostic(page)).position.occurrenceIndex).toBe(1);const before=await diagnostic(page);
 await page.evaluate(()=>{const e=(window as any).singEngine,activate=e.activate;e.activate=function(){e.activate=activate;e.cancel();return Promise.reject(new Error('模拟新曲谱激活失败'));};});
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect.poll(async()=>{const d=await page.locator('.practice-diagnostics pre').evaluate(n=>JSON.parse(n.textContent!));return d.importing?.phase==='failed'&&d.state.ready;},{timeout:30000}).toBe(true);
 const restored=await diagnostic(page);expect(restored).toMatchObject({transport:'singAlong',playing:false,speed:.75,sessionId:before.sessionId});
 expect(restored.position.occurrenceIndex).toBe(1);expect(Math.abs(restored.position.playbackTick-before.position.playbackTick)).toBeLessThanOrEqual(1);
});
