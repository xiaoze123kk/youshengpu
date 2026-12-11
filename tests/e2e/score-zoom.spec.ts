import {test,expect} from '@playwright/test';
test('谱面大小持续等比例缩放，松手不自动填充或改变分行',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
 const diagnostics=async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!);
 for(const width of [1440,600]){
  await page.setViewportSize({width,height:1000});await page.waitForTimeout(600);
  await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
  const before=await diagnostics(),paper=page.locator('.reader-paper').first(),base=Number(await paper.evaluate(e=>(e as HTMLElement).style.width.replace('px','')));
  for(const percent of [80,100,125,150,200,76,100]){
   await page.getByRole('slider',{name:'谱面大小'}).fill(String(percent));await page.waitForTimeout(350);
   const after=await diagnostics();expect(after.reader.layout.revision).toBe(before.reader.layout.revision);
   expect(after.reader.layout.systems).toEqual(before.reader.layout.systems);
   expect((await paper.boundingBox())!.width/base).toBeCloseTo(percent/100,2);
   await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
   if(percent===76)await page.screenshot({path:`artifacts/score-zoom-${width}-76.png`});
  }
 }
 await page.screenshot({path:'artifacts/score-zoom.png'});
});
