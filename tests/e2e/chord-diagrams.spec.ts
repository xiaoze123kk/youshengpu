import {test,expect} from '@playwright/test';

test('和弦图使用有谱么样式，重复和弦、音符与播放在重排后保留',async({page})=>{
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const diagrams=page.locator('.reader-fragment .yopu-chord');
 const chordCount=()=>diagrams.evaluateAll(es=>es.filter(e=>{const box=e.getBoundingClientRect(),slice=e.closest('.reader-page-slice')!.getBoundingClientRect();return box.top>=slice.top-1&&box.bottom<=slice.bottom+1;}).length);
 await expect.poll(chordCount).toBe(32);
 expect(await diagrams.locator('.yopu-chord-name').evaluateAll(es=>es.every(e=>getComputedStyle(e).fill==='rgb(205, 92, 92)'&&getComputedStyle(e).fontStyle==='normal'))).toBe(true);
 expect(await diagrams.locator('.yopu-chord-grid').first().evaluate(e=>e.getBBox().width)).toBeLessThan(35);
 await expect(page.locator('.reader-fragment [data-original-fret="3"]').first()).toHaveText('3');
 for(const mode of ['单页','双页']){
  await page.getByRole('button',{name:mode,exact:true}).click();
  await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
  await expect.poll(chordCount).toBe(32);
 }
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.position.milliseconds).toBeGreaterThan(300);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.screenshot({path:'artifacts/chord-style-after.png',fullPage:true});
});
