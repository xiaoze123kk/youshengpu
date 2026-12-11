import {test,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';

test('谱页连续衔接不撑满空白，双页首行对齐且有清楚分隔',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.goto('/');
 await expect(page.getByLabel('本机已保存曲谱').locator('option')).toHaveCount(28,{timeout:30000});
 await page.getByLabel('本机已保存曲谱').selectOption({label:'老街'});await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
 await expect(page.getByRole('heading',{name:'老街',exact:true})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'单页',exact:true}).click();await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const gaps=await page.locator('.reader-paper').evaluateAll(papers=>papers.map(paper=>paper.getBoundingClientRect().height-paper.querySelector('.reader-page-slice')!.getBoundingClientRect().height));
 await writeFile('artifacts/reader-density-gaps.json',JSON.stringify({gaps},null,2));
 expect(Math.max(...gaps)).toBeLessThanOrEqual(1);
 await page.screenshot({path:'artifacts/reader-density-single.png',fullPage:true});
 await page.getByRole('button',{name:'双页',exact:true}).click();await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const spread=page.locator('.reader-spread').first();await expect(spread).toHaveAttribute('data-columns','2');
 const alignment=await spread.evaluate(element=>{
  const papers=[...element.querySelectorAll<HTMLElement>('.reader-paper')];
  return {paperTops:papers.map(paper=>paper.getBoundingClientRect().top),paperBottoms:papers.map(paper=>paper.getBoundingClientRect().bottom),
   musicTops:papers.map(paper=>Math.min(...[...paper.querySelectorAll('.reader-beat-hit')].map(beat=>beat.getBoundingClientRect().top))),gap:parseFloat(getComputedStyle(element).columnGap),separator:getComputedStyle(element,'::after').backgroundColor};
 });
 expect(Math.abs(alignment.paperTops[0]-alignment.paperTops[1])).toBeLessThanOrEqual(1);
 expect(Math.abs(alignment.paperBottoms[0]-alignment.paperBottoms[1])).toBeLessThanOrEqual(1);
 expect(Math.abs(alignment.musicTops[0]-alignment.musicTops[1])).toBeLessThanOrEqual(1);
 expect(alignment.gap).toBeGreaterThanOrEqual(20);expect(alignment.separator).not.toBe('rgba(0, 0, 0, 0)');
 const last=page.locator('.reader-spread').last();
 if(await last.getAttribute('data-page-count')==='1'){
  const left=await spread.locator('.reader-paper').first().evaluate(e=>e.getBoundingClientRect().left),lastLeft=await last.locator('.reader-paper').evaluate(e=>e.getBoundingClientRect().left);
  expect(Math.abs(left-lastLeft)).toBeLessThanOrEqual(1);expect(await last.evaluate(e=>getComputedStyle(e,'::after').display)).toBe('none');
 }
 await page.screenshot({path:'artifacts/reader-density-double.png',fullPage:true});
});

test('紧凑曲名栏将空间还给谱面，暂停跟随不再新增整行横幅',async({page})=>{
 await page.setViewportSize({width:1440,height:900});await page.goto('/');
 await expect(page.getByLabel('本机已保存曲谱').locator('option')).toHaveCount(28,{timeout:30000});
 await page.getByLabel('本机已保存曲谱').selectOption({label:'老街'});
 await page.getByRole('button',{name:'打开曲谱',exact:true}).click();
 await expect(page.getByRole('heading',{name:'老街',exact:true})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'单页',exact:true}).click();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 await expect.poll(()=>page.locator('.practice-score').evaluate(e=>e.getBoundingClientRect().top)).toBeLessThanOrEqual(120);
 await expect.poll(()=>page.locator('.reader-current-beat').evaluate(e=>e.getBoundingClientRect().top)).toBeLessThanOrEqual(330);
 expect(await page.locator('.reader-view svg text').allTextContents()).not.toContain('老街');
 const region=page.getByRole('region',{name:'曲谱阅读区'}),before=await region.boundingBox();
 await page.screenshot({path:'artifacts/reader-space-desktop.png',fullPage:true});
 await region.hover();await page.mouse.wheel(0,650);
 await expect(page.getByRole('button',{name:'回到播放处',exact:true})).toBeVisible();
 const after=await region.boundingBox();expect(after!.y).toBe(before!.y);expect(after!.height).toBe(before!.height);
 for(const name of ['单页','双页','关闭曲谱','收起侧栏','回到播放处']){
  const box=await page.getByRole('button',{name,exact:true}).boundingBox();expect(box!.y).toBeLessThan(before!.y);expect(box!.x+box!.width).toBeLessThanOrEqual(1440);
 }
 await page.screenshot({path:'artifacts/reader-space-free-reading.png',fullPage:true});
 await page.getByRole('button',{name:'回到播放处',exact:true}).click();
 await expect.poll(()=>region.evaluate(e=>e.scrollTop)).toBeLessThan(2);
});
