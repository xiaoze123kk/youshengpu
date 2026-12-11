import {test,expect,chromium} from '@playwright/test';
import {mkdtemp} from 'node:fs/promises';

test('已有下载曲谱迁入 SQLite 并可打开安静',async({page})=>{
 await page.goto('/');
 await expect(page.getByLabel('本机已保存曲谱').locator('option')).toHaveCount(28,{timeout:30000});
 await page.getByLabel('本机已保存曲谱').selectOption({label:'安静'});
 await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
 await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible();
 await expect(page.locator('.reader-paper').first()).toBeVisible();
 await page.screenshot({path:'artifacts/web-practice-an-jing.png',fullPage:true});
});

test('Web 阅读工作台可导入、播放并在刷新后打开保存的曲谱',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('complementary',{name:'曲库与阅读设置'})).toBeVisible();
 await expect(page.getByLabel('导入本地曲谱文件')).toBeEnabled();
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
 await expect(page.locator('.reader-paper').first()).toBeVisible();
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled();
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect(page.getByRole('button',{name:'暂停',exact:true})).toBeVisible();
 await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.position?.milliseconds??0).toBeGreaterThan(300);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.reload();
 await expect(page.getByLabel('本机已保存曲谱')).toContainText('午后散步');
 await page.getByLabel('本机已保存曲谱').selectOption({label:'午后散步'});
 await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
 await expect(page.locator('.reader-paper').first()).toBeVisible();
 await page.screenshot({path:'artifacts/web-practice-desktop.png',fullPage:true});
});

test('已加载曲谱在桌面与窄屏的五档等效视口下控件可达，无页面横向溢出',async({page})=>{
 await page.goto('/');
 await expect(page.getByLabel('本机已保存曲谱').locator('option')).toHaveCount(28,{timeout:30000});
 await page.getByLabel('本机已保存曲谱').selectOption({label:'安静'});await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
 await expect(page.locator('.reader-paper').first()).toBeVisible();
 for(const desktop of [true,false])for(const zoom of [.8,1,1.25,1.5,2]){
  const width=Math.round((desktop?1440:600)/zoom),height=Math.round(900/zoom);
  await page.setViewportSize({width,height});
  await expect.poll(()=>page.locator('.reader-view').getAttribute('data-reader-preparing')).toBe('false');
  await page.waitForTimeout(200);
  expect(await page.locator('.reader-paper').first().evaluate(e=>e.getBoundingClientRect().width)).toBeGreaterThanOrEqual(440);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  for(const selector of ['.practice-header .action','.practice-transport','.reading-tools select','.file-action','.page-controls']){
   for(const element of await page.locator(selector).all()){
    await element.scrollIntoViewIfNeeded();const box=(await element.boundingBox())!;expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width+1);
   }
  }
  await page.evaluate(()=>window.scrollTo(0,0));await page.screenshot({path:`artifacts/web-layout-${desktop?'desktop':'narrow'}-${zoom*100}.png`,fullPage:true});
 }
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();await expect(page.getByRole('complementary',{name:'曲库与阅读设置'})).toBeHidden();
 await page.getByRole('button',{name:'阅读设置',exact:true}).click();await expect(page.getByRole('complementary',{name:'曲库与阅读设置'})).toBeVisible();
});

test('关闭浏览器后 SQLite 曲库仍在，下载目录不可用时仍能打开与离线播放',async()=>{
 const profile=await mkdtemp('D:/youshengpu/.cache/web-sqlite-profile-');
 let context=await chromium.launchPersistentContext(profile,{headless:true});
 try{
  let page=await context.newPage();await page.goto('http://127.0.0.1:5173/');
  await expect(page.getByLabel('本机已保存曲谱').locator('option')).toHaveCount(28,{timeout:30000});
  await context.close();context=await chromium.launchPersistentContext(profile,{headless:true});
  page=await context.newPage();await page.route('**/local-library/**',route=>route.abort());await page.goto('http://127.0.0.1:5173/');
  await expect(page.getByLabel('本机已保存曲谱').locator('option')).toHaveCount(28);
  await page.getByLabel('本机已保存曲谱').selectOption({label:'安静'});await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
  await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled();
  await context.setOffline(true);await page.getByRole('button',{name:'播放',exact:true}).click();
  await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.position?.milliseconds??0).toBeGreaterThan(300);
 }finally{await context.close();}
});
