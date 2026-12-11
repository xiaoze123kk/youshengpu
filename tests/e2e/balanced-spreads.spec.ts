import {test,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';

test('双页保留连续页组并均衡每组谱行，重排后小节完整且首行对齐',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/rp8o375P.yopu.json');
 await expect(page.getByRole('heading',{name:'老街',exact:true})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await page.getByRole('button',{name:'双页',exact:true}).click();
 const results=[];
 for(const size of [{width:1440,height:1000},{width:1440,height:700},{width:1600,height:1100}]){
  await page.setViewportSize(size);await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
  await expect.poll(()=>page.locator('.reader-spread').first().getAttribute('data-columns')).toBe('2');
  const result=await page.evaluate(()=>{
   const d=JSON.parse(document.querySelector('.practice-diagnostics pre')!.textContent!).reader;
   const pageHeight=Math.floor(document.querySelector('.reader-view')!.getBoundingClientRect().height-32);
   const pairs=[];
   for(let i=0;i<d.pages.length;i+=2){
    const pair=d.pages.slice(i,i+2),rows=pair.flatMap((p:{systemIndices:number[]})=>p.systemIndices.map(index=>d.layout.systems.find((s:{index:number})=>s.index===index)));
    const counts=pair.map((p:{systemIndices:number[]})=>p.systemIndices.length),difference=pair.length===2?Math.abs(counts[0]-counts[1]):rows.length;
    const better=[];
    for(let cut=1;cut<rows.length;cut++)if(rows[cut].top>=rows[cut-1].bottom&&Math.abs(rows.length-2*cut)<difference&&
      (rows[cut-1].bottom-pair[0].top<=pageHeight||cut===1)&&(rows.at(-1).bottom-rows[cut].top<=pageHeight||rows.length-cut===1))better.push(cut);
    pairs.push({counts,better});
   }
   return {pairs,bars:d.pages.flatMap((p:{barIndices:number[]})=>p.barIndices),expected:d.modelBarIndices,
    alignment:[...document.querySelectorAll('.reader-spread')].map(spread=>[...spread.querySelectorAll('.reader-paper')].map(paper=>Math.min(...[...paper.querySelectorAll('.reader-beat-hit')].map(beat=>beat.getBoundingClientRect().top))))};
  });
  expect(result.bars).toEqual(result.expected);expect(result.pairs.every(p=>p.better.length===0)).toBe(true);
  for(const tops of result.alignment)if(tops.length===2)expect(Math.abs(tops[0]-tops[1])).toBeLessThan(1);
  results.push({size,...result});
 }
 await writeFile('artifacts/typography/balanced-spreads.json',JSON.stringify(results,null,2));
 await page.screenshot({path:'artifacts/typography/balanced-spreads.png',fullPage:true});
});
