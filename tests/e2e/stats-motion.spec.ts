import {test,expect} from '@playwright/test';

async function openStats(page:import('@playwright/test').Page){
 await page.goto('/');
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'练琴统计',exact:true}).click();
 return page.getByRole('main',{name:'练琴统计'});
}

test('卡片和背景响应鼠标，暂停后停止，切换页面保留动效偏好',async({page})=>{
 const view=await openStats(page);
 await expect(view).toHaveAttribute('data-motion','running');
 const card=page.locator('.practice-stat-card').first(),before=await card.boundingBox();
 await card.hover({position:{x:60,y:40}});
 await expect.poll(()=>card.evaluate(e=>getComputedStyle(e).transform)).not.toBe('none');
 expect((await card.boundingBox())!.y).toBeLessThan(before!.y);
 await expect.poll(()=>view.evaluate(e=>e.style.getPropertyValue('--scene-x'))).not.toBe('');
 await expect.poll(()=>card.evaluate(e=>e.style.getPropertyValue('--light-x'))).not.toBe('');
 const background=page.locator('.stats-background');
 expect(await background.evaluate(e=>e.getAnimations({subtree:true}).some(a=>a.playState==='running'))).toBe(true);
 const summary=await page.locator('.practice-stats-grid').innerText();
 await page.getByRole('button',{name:'暂停动效',exact:true}).click();
 await expect(view).toHaveAttribute('data-motion','paused');
 expect(await background.evaluate(e=>e.getAnimations({subtree:true}).some(a=>a.playState==='running'))).toBe(false);
 await card.hover();await expect(card).toHaveCSS('transform','none');
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'我的曲谱',exact:true}).click();
 await expect(view).toBeHidden();
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'练琴统计',exact:true}).click();
 await expect(view).toHaveAttribute('data-motion','paused');
 await page.getByRole('button',{name:'开启动效',exact:true}).click();
 await expect(view).toHaveAttribute('data-motion','running');
 expect(await page.locator('.practice-stats-grid').innerText()).toBe(summary);
});

test('跟随系统减少动态效果，后台暂停并恢复，窄屏开关可达',async({page})=>{
 await page.emulateMedia({reducedMotion:'reduce'});
 const view=await openStats(page);
 await expect(view).toHaveAttribute('data-motion','paused');
 await expect(page.getByRole('button',{name:'动效已关闭',exact:true})).toBeDisabled();
 await page.locator('.practice-stat-card').first().hover();
 await expect(page.locator('.practice-stat-card').first()).toHaveCSS('transform','none');
 expect(await view.evaluate(e=>e.getAnimations({subtree:true}).filter(a=>a.playState==='running').length)).toBe(0);
 await page.emulateMedia({reducedMotion:'no-preference'});
 await expect(view).toHaveAttribute('data-motion','running');
 // Chromium automation keeps background tabs visible; exercise the visibility event explicitly.
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
 await expect(view).toHaveAttribute('data-motion','paused');
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'));});
 await expect(view).toHaveAttribute('data-motion','running');
 await page.setViewportSize({width:393,height:852});
 await page.locator('.practice-stats-foot').scrollIntoViewIfNeeded();
 await expect(page.getByRole('button',{name:'暂停动效',exact:true})).toBeInViewport();
 expect(await view.evaluate(e=>getComputedStyle(e).touchAction)).toBe('auto');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('触屏按压有反馈，手指滑动可滚动，不触发鼠标视差',async({browser})=>{
 const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:393,height:852}});
 try{
  const page=await context.newPage(),view=await openStats(page);
  const session=await context.newCDPSession(page),card=page.locator('.practice-stats-hero'),box=(await card.boundingBox())!;
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+70}]});
  await expect.poll(()=>card.evaluate(e=>getComputedStyle(e).transform)).not.toBe('none');
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(card).toHaveCSS('transform','none');
  expect(await view.evaluate(e=>e.style.getPropertyValue('--scene-x'))).toBe('');
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:280,y:650}]});
  for(let y=620;y>=230;y-=30){
   await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:280,y}]});
   await page.waitForTimeout(30);
  }
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect.poll(()=>view.evaluate(e=>e.scrollTop)).toBeGreaterThan(100);
  await page.locator('.practice-stats-foot').scrollIntoViewIfNeeded();
  await page.getByRole('button',{name:'暂停动效',exact:true}).tap();
  await expect(view).toHaveAttribute('data-motion','paused');
 }finally{await context.close();}
});
