import {test,expect} from '@playwright/test';

test('看谱自动滚动可调速、暂停、到底停止，返回列表后不再继续',async({page})=>{
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible({timeout:30000});
 await page.getByLabel('滚动方式',{exact:true}).selectOption('free');
 const region=page.getByRole('region',{name:'曲谱阅读区'}),start=page.getByRole('button',{name:'自动滚动',exact:true}),pause=page.getByRole('button',{name:'暂停滚动',exact:true});
 await expect(start).toBeEnabled({timeout:30000});
 await page.getByLabel('自动滚动速度',{exact:true}).fill('10');
 await start.click();await expect(pause).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>region.evaluate(e=>e.scrollTop)).toBeGreaterThan(5);
 const before=await region.evaluate(e=>e.scrollTop);await page.waitForTimeout(1000);const slow=(await region.evaluate(e=>e.scrollTop))-before;
 expect(slow).toBeGreaterThan(5);expect(slow).toBeLessThan(20);
 await page.getByLabel('自动滚动速度',{exact:true}).fill('60');
 const fastBefore=await region.evaluate(e=>e.scrollTop);await page.waitForTimeout(1000);const fast=(await region.evaluate(e=>e.scrollTop))-fastBefore;
 expect(fast).toBeGreaterThan(slow*3);
 await expect(page.getByLabel('播放时间',{exact:true})).toHaveText(/^0:00 \/ /);
 await pause.click();const paused=await region.evaluate(e=>e.scrollTop);await page.waitForTimeout(250);expect(await region.evaluate(e=>e.scrollTop)).toBe(paused);
 await start.click();await region.hover();await page.mouse.wheel(0,80);await expect(start).toBeVisible();
 await start.click();await page.getByRole('button',{name:'我的曲谱',exact:true}).click();await expect(region).toBeHidden();
 const hidden=await page.locator('.reader-view').evaluate(e=>e.scrollTop);await page.waitForTimeout(250);expect(await page.locator('.reader-view').evaluate(e=>e.scrollTop)).toBe(hidden);
 await page.getByRole('button',{name:'返回曲谱',exact:true}).click();await expect(start).toBeVisible();
 await region.evaluate(e=>{e.scrollTop=e.scrollHeight-e.clientHeight-2;});await start.click();await expect(start).toBeVisible();
 expect(await region.evaluate(e=>Math.abs(e.scrollHeight-e.clientHeight-e.scrollTop))).toBeLessThanOrEqual(1);
 await page.screenshot({path:'artifacts/auto-scroll-desktop.png'});
});

test('滚动跨页不跳动，播放保持自由阅读，回到播放处会停止滚动',async({page})=>{
 await page.setViewportSize({width:960,height:600});
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await page.getByLabel('滚动方式',{exact:true}).selectOption('free');
 const region=page.getByRole('region',{name:'曲谱阅读区'}),start=page.getByRole('button',{name:'自动滚动',exact:true});await expect(start).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await expect(region).toHaveAttribute('data-reader-preparing','false');await page.waitForTimeout(500);
 const boundary=await region.locator('.reader-spread').nth(1).evaluate(e=>(e as HTMLElement).offsetTop);
 await region.evaluate((e,top)=>{e.scrollTop=top;},boundary-8);await start.click();
 await expect.poll(()=>region.evaluate(e=>e.scrollTop)).toBeGreaterThan(boundary+5);
 const current=await region.evaluate(e=>e.scrollTop);expect(current).toBeLessThan(boundary+30);
 await page.getByRole('button',{name:'播放',exact:true}).click();await expect(page.getByRole('button',{name:'暂停滚动',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'回到播放处',exact:true}).click();await expect(start).toBeVisible();
 await page.getByRole('button',{name:'暂停',exact:true}).click();
});

test('窄屏从跟随播放开始滚动不会被新增控件引起的重排打断',async({page})=>{
 await page.setViewportSize({width:750,height:1125});await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await page.getByLabel('滚动方式',{exact:true}).selectOption('free');
 const start=page.getByRole('button',{name:'自动滚动',exact:true}),region=page.getByRole('region',{name:'曲谱阅读区'});await expect(start).toBeEnabled({timeout:30000});
 await start.click();await page.waitForTimeout(400);
 await expect(page.getByRole('button',{name:'暂停滚动',exact:true})).toBeVisible();
 await expect.poll(()=>region.evaluate(e=>e.scrollTop)).toBeGreaterThan(3);
});
