import {test,expect} from '@playwright/test';

test.beforeEach(async({page})=>{
 await page.setViewportSize({width:1920,height:1000});
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
});

test('宽屏导入曲谱默认单页，收起侧栏后仍保持单页',async({page})=>{
 await expect(page.getByLabel('阅读方式',{exact:true})).toHaveValue('single');
 await expect(page.getByRole('button',{name:'单页',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('.reader-spread').first()).toHaveAttribute('data-columns','1');
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 await expect(page.locator('.reader-spread').first()).toHaveAttribute('data-columns','1');
 await page.screenshot({path:'artifacts/default-single-page.png'});
});

test('手动双页后重新打开和刷新后打开已保存曲谱均默认单页',async({page})=>{
 const select=page.getByLabel('本机已保存曲谱');
 for(const reload of [false,true]){
  await page.getByRole('button',{name:'双页',exact:true}).click();
  await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
  await expect(page.locator('.reader-spread').first()).toHaveAttribute('data-columns','2');
  if(reload)await page.reload();
  await select.selectOption({label:'午后散步'});
  await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
  await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled();
  await expect(page.getByLabel('阅读方式',{exact:true})).toHaveValue('single');
  await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
  await expect(page.locator('.reader-spread').first()).toHaveAttribute('data-columns','1');
 }
});
