import {test,expect} from '@playwright/test';

test('阅读区随宽屏铺满，收起与展开侧栏均只留少量左右边距',async({page})=>{
 await page.setViewportSize({width:1920,height:1000});await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible({timeout:30000});
 for(const width of [1920,2560,1440,960]){
  await page.setViewportSize({width,height:1000});
  for(const panel of [true,false]){
   if(await page.locator('.practice-workspace').getAttribute('data-panel-open')!==String(panel))await page.getByRole('button',{name:panel?'曲库与设置':'收起侧栏',exact:true}).click();
   await expect(page.locator('.practice-workspace')).toHaveAttribute('data-panel-open',String(panel));
   await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
   const gaps=await page.evaluate(()=>{
    const rail=document.querySelector('.practice-rail')!.getBoundingClientRect(),score=document.querySelector('.score-column')!.getBoundingClientRect(),workspace=document.querySelector('.practice-workspace')!.getBoundingClientRect();
    return {left:score.left-rail.right,right:innerWidth-workspace.right+parseFloat(getComputedStyle(document.querySelector('.practice-workspace')!).paddingRight),scoreRight:innerWidth-score.right,overflow:document.documentElement.scrollWidth>innerWidth+1};
   });
   expect(gaps.left).toBeGreaterThanOrEqual(6);expect(gaps.left).toBeLessThanOrEqual(12);
   expect(gaps.right).toBeGreaterThanOrEqual(6);expect(gaps.right).toBeLessThanOrEqual(12);
   if(!panel)expect(gaps.scoreRight).toBeLessThanOrEqual(12);
   expect(gaps.overflow).toBe(false);
   if(width===1920&&!panel)await page.screenshot({path:'artifacts/full-width-reader-desktop.png'});
  }
 }
});
