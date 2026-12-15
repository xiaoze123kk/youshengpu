import {test,expect,type Page} from '@playwright/test';

test.setTimeout(90000);
const data=(page:Page)=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent!));
const ready=(page:Page)=>expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false',{timeout:30000});
async function open(page:Page,file='public/samples/afternoon.gp'){
 await page.route('**/src/engine/alphatab/practice-engine.ts*',async route=>{const response=await route.fetch();await route.fulfill({response,body:(await response.text()).replace('measurement.classList.add(','window.focusEngine=this;window.focusInstances=(window.focusInstances||0)+1;measurement.classList.add(')});});
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles(file);
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});await ready(page);
}
async function enter(page:Page){await page.getByRole('button',{name:'进入全屏阅读',exact:true}).click();await ready(page);}
async function settings(page:Page){await page.getByRole('button',{name:'设置',exact:true}).click();await ready(page);}

test('全屏只保留必要工具栏，临时设置分栏，退出恢复原侧栏状态',async({page})=>{
 await open(page);
 for(const panel of [true,false]){
  if(!panel)await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await ready(page);
  const before=(await page.locator('.reader-view').boundingBox())!;
  await enter(page);await expect(page.locator('.practice-app')).toHaveAttribute('data-reading-focus','true');
  await expect(page.getByRole('navigation',{name:'主导航',exact:true})).toBeHidden();await expect(page.locator('.practice-sidebar')).toBeHidden();
  for(const name of ['播放','返回我的曲谱','设置','退出全屏阅读'])await expect(page.getByRole('button',{name,exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();await expect(page.getByLabel('播放时间',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'单页',exact:true})).toBeHidden();await expect(page.getByRole('button',{name:'关闭曲谱',exact:true})).toBeHidden();
  expect((await page.locator('.reader-view').boundingBox())!.width).toBeGreaterThan(before.width);
  await settings(page);await expect(page.locator('.practice-sidebar')).toBeVisible();await expect(page.getByRole('button',{name:'设置',exact:true})).toHaveAttribute('aria-expanded','true');
  const divided=(await page.locator('.reader-view').boundingBox())!.width;
  await expect(page.getByLabel('阅读方式',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeVisible();
  await settings(page);expect((await page.locator('.reader-view').boundingBox())!.width).toBeGreaterThan(divided);
  await settings(page);await page.getByRole('button',{name:'退出全屏阅读',exact:true}).click();await ready(page);
  await expect(page.locator('.practice-workspace')).toHaveAttribute('data-panel-open',String(panel));await expect(page.locator('.practice-app')).toHaveAttribute('data-reading-focus','false');
 }
 expect(await page.evaluate(()=>document.fullscreenElement)).toBeNull();
 expect(await page.evaluate(()=>(window as any).focusInstances)).toBe(1);
 await enter(page);await page.screenshot({path:'artifacts/fullscreen-reader-desktop.png'});
});

test('暂停位置、速度和手动阅读谱行在连续切换中保留，返回列表保留会话',async({page})=>{
 await open(page);await page.getByLabel('演奏速度',{exact:true}).fill('75');await page.getByLabel('播放进度').fill('5000');
 const before=(await data(page)).state,region=page.locator('.reader-view');
 await region.evaluate(node=>{node.scrollTop=550;});await expect(page.getByRole('button',{name:'回到播放处',exact:true})).toBeVisible();
 // A visible musical anchor survives reflow; its original pixel scrollTop need not.
 const anchor=await region.locator('.reader-beat-hit').evaluateAll(nodes=>nodes.find(node=>{const r=node.getBoundingClientRect(),v=node.closest('.reader-view')!.getBoundingClientRect();return r.top>=v.top&&r.bottom<=v.bottom;})?.getAttribute('aria-label'));
 expect(anchor).toBeTruthy();
 for(let i=0;i<3;i++){
  await enter(page);await expect(page.getByRole('button',{name:anchor!,exact:true}).first()).toBeInViewport();
  await page.keyboard.press('Escape');await ready(page);
  expect((await data(page)).state).toMatchObject({sessionId:before.sessionId,speed:.75,playing:false});expect((await data(page)).state.position.playbackTick).toBe(before.position.playbackTick);
  await expect(page.getByRole('button',{name:anchor!,exact:true}).first()).toBeInViewport();
 }
 await enter(page);await page.getByRole('button',{name:'返回我的曲谱',exact:true}).click();await expect(page.locator('.practice-app')).toHaveAttribute('data-view','library');
 await page.getByRole('button',{name:'返回曲谱',exact:true}).click();await ready(page);await expect(page.locator('.practice-app')).toHaveAttribute('data-reading-focus','false');
 expect((await data(page)).state.sessionId).toBe(before.sessionId);expect((await data(page)).state.position.playbackTick).toBe(before.position.playbackTick);
});

test('有声播放在全屏及设置切换中继续，返回列表才暂停',async({page})=>{
 await open(page);await page.getByRole('button',{name:'播放',exact:true}).click();await expect.poll(async()=>(await data(page)).state.position.playbackTick).toBeGreaterThan(100);
 const session=(await data(page)).state.sessionId;
 await enter(page);await settings(page);await settings(page);await page.keyboard.press('Escape');await ready(page);
 expect((await data(page)).state).toMatchObject({sessionId:session,playing:true,transport:'audible'});
 await enter(page);await page.getByRole('button',{name:'返回我的曲谱',exact:true}).click();expect((await data(page)).state.playing).toBe(false);
});

test('Escape先关闭轮次弹窗，全屏设置和双页仍可操作，新曲谱与刷新恢复普通模式',async({page})=>{
 await page.setViewportSize({width:1920,height:1000});await page.emulateMedia({reducedMotion:'reduce'});
 await open(page,'artifacts/private-samples/wXmgLLzp.yopu.json');await enter(page);
 await page.getByRole('button',{name:'跳到第 10 小节第 1 拍',exact:true}).first().click();
 await expect(page.getByRole('dialog',{name:'选择演奏轮次'})).toBeVisible();await page.keyboard.press('Escape');
 await expect(page.getByRole('dialog',{name:'选择演奏轮次'})).toHaveCount(0);await expect(page.locator('.practice-app')).toHaveAttribute('data-reading-focus','true');
 await settings(page);await page.getByLabel('阅读方式',{exact:true}).selectOption('double');await ready(page);
 expect((await data(page)).reader.pageInfo.columns).toBe(2);await settings(page);await page.keyboard.press('Escape');await ready(page);
 await expect(page.getByRole('button',{name:'双页',exact:true})).toHaveAttribute('aria-pressed','true');
 await enter(page);await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible({timeout:30000});await ready(page);
 await expect(page.locator('.practice-app')).toHaveAttribute('data-reading-focus','false');expect(await page.evaluate(()=>(window as any).focusInstances)).toBe(1);
 await enter(page);await page.reload();await expect(page.locator('.practice-app')).toHaveAttribute('data-reading-focus','false');
});

test('全屏布局切换取消倒数并暂停跟谱、连续和自由滚动，设置仍可启动',async({page})=>{
 await open(page);await page.getByRole('button',{name:'开始跟谱',exact:true}).click();await enter(page);await settings(page);
 await expect(page.getByRole('button',{name:/准备 \d 秒/})).toHaveCount(0);
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();await expect(page.getByRole('button',{name:'暂停跟谱',exact:true})).toBeVisible({timeout:8000});
 await settings(page);expect((await data(page)).state.playing).toBe(false);
 await settings(page);await page.getByLabel('画面移动',{exact:true}).selectOption('continuous');await ready(page);
 await page.getByRole('button',{name:/^(开始跟谱|继续跟谱)$/}).click();await expect.poll(async()=>(await data(page)).routeRunning,{timeout:8000}).toBe(true);
 await settings(page);expect((await data(page)).routeRunning).toBe(false);
 await settings(page);await page.getByLabel('滚动方式',{exact:true}).selectOption('free');await page.getByRole('button',{name:'自动滚动',exact:true}).click();
 await expect(page.getByRole('button',{name:'暂停滚动',exact:true})).toBeVisible();await page.keyboard.press('Escape');await ready(page);
 await expect(page.getByRole('button',{name:'自动滚动',exact:true})).toBeVisible();
});

test('窄窗口与等效缩放下全屏工具栏可达、设置独立滚动',async({page})=>{
 await open(page);await enter(page);
 for(const base of [1440,600])for(const zoom of [.8,1,1.25,1.5,2]){
  await page.setViewportSize({width:Math.round(base/zoom),height:Math.round(900/zoom)});await ready(page);
  for(const panel of [false,true]){
   if(panel)await settings(page);
   const layout=await page.evaluate(()=>{
    const nodes=[...document.querySelectorAll<HTMLElement>('.practice-header button,.practice-title h1,.compact-playback output')].map(e=>({name:e.ariaLabel||e.textContent,r:e.getBoundingClientRect()})).filter(e=>e.r.width&&e.r.height);
    return {overflow:document.documentElement.scrollWidth>innerWidth+1,clipped:nodes.filter(e=>e.r.left<0||e.r.right>innerWidth+1||e.r.bottom>innerHeight+1).map(e=>e.name),overlap:nodes.flatMap((a,i)=>nodes.slice(i+1).filter(b=>Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left)>1&&Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top)>1).map(b=>[a.name,b.name]))};
   });expect(layout).toEqual({overflow:false,clipped:[],overlap:[]});
   if(panel){await page.getByRole('button',{name:'下一页',exact:true}).scrollIntoViewIfNeeded();await expect(page.getByRole('button',{name:'下一页',exact:true})).toBeInViewport();await settings(page);}
  }
 }
 await page.screenshot({path:'artifacts/fullscreen-reader-narrow.png'});
});
