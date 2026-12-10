import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';

async function observeSheetMotion(page:import('@playwright/test').Page){
 await page.addInitScript(()=>{
  const animate=Element.prototype.animate;
  (window as unknown as {sheetArrivals:number}).sheetArrivals=0;
  Element.prototype.animate=function(...args:Parameters<Element['animate']>){
   if(this.classList.contains('verification-reader'))(window as unknown as {sheetArrivals:number}).sheetArrivals++;
   return animate.apply(this,args);
  };
 });
}

test('圆润按钮有按压反馈，曲谱切换有过渡且不重建播放器',async({page})=>{
 await observeSheetMotion(page);
 await page.goto('/verification.html');
 await expect(page.locator('.reader-header')).toHaveCSS('background-color','rgb(0, 47, 167)');
 const button=page.getByRole('button',{name:'打开所选曲谱'});
 await expect(button).toBeEnabled();
 expect(await button.evaluate(e=>parseFloat(getComputedStyle(e).borderRadius))).toBeGreaterThanOrEqual(20);
 await page.getByLabel('已下载曲谱').selectOption('6PMV0bzp');
 const box=(await button.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
 await expect(page.locator('.button-ripple')).toHaveCount(1);await page.mouse.up();
 await expect.poll(async()=>JSON.parse((await page.locator('details pre').textContent())!).systems).toBeGreaterThan(0);
 await expect(page.locator('.engine-host svg').first()).toBeVisible();
 expect(await page.evaluate(()=>(window as unknown as {sheetArrivals:number}).sheetArrivals)).toBe(1);
 await page.waitForTimeout(600);await expect(page.locator('.button-ripple')).toHaveCount(0);
 await page.screenshot({path:'artifacts/rounded-reader-desktop.png'});
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect(page.getByRole('button',{name:'暂停',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect.poll(async()=>JSON.parse((await page.locator('details pre').textContent())!).milliseconds).toBeGreaterThan(600);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.setViewportSize({width:800,height:1280});await page.waitForTimeout(800);await page.screenshot({path:'artifacts/rounded-reader-tablet.png'});
 await page.setViewportSize({width:393,height:852});await page.waitForTimeout(800);await page.screenshot({path:'artifacts/rounded-reader-phone.png'});
 await page.locator('.engine-host').evaluate(e=>(e as HTMLElement).dataset.sessionIdentity='retained');
 await page.getByLabel('已下载曲谱').selectOption('8Xw3glNX');await page.getByRole('button',{name:'打开所选曲谱'}).click();
 await expect(page.getByRole('heading',{name:'花海'})).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>(window as unknown as {sheetArrivals:number}).sheetArrivals)).toBe(2);
 await expect(page.locator('.engine-host')).toHaveAttribute('data-session-identity','retained');
});

test('减少动态效果时关闭涟漪与切谱动画，保留播放和键盘操作',async({page})=>{
 await observeSheetMotion(page);
 await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/verification.html');
 await page.getByLabel('已下载曲谱').selectOption('6PMV0bzp');await page.getByRole('button',{name:'打开所选曲谱'}).click();
 await expect.poll(async()=>JSON.parse((await page.locator('details pre').textContent())!).systems).toBeGreaterThan(0);
 await expect(page.locator('.button-ripple')).toHaveCount(0);
 const animations=await page.locator('.verification-reader').evaluate(e=>e.getAnimations().filter(a=>a.playState==='running').length);expect(animations).toBe(0);
 expect(await page.evaluate(()=>(window as unknown as {sheetArrivals:number}).sheetArrivals)).toBe(0);
 const button=page.getByRole('button',{name:'播放',exact:true});await expect(button).toBeEnabled();await button.focus();await page.keyboard.press('Enter');
 await expect(page.getByRole('button',{name:'暂停',exact:true})).toHaveAttribute('aria-pressed','true');
 await fs.writeFile('artifacts/rounded-reader-motion.json',JSON.stringify({reducedMotion:true,runningSheetAnimations:animations,keyboardPlayback:true},null,2));
});
