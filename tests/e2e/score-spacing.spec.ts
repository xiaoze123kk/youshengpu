import {test,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';

test('同一谱行和弦网格等高，歌词与下一行和弦图之间保留空隙',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/6PMV0bzp.yopu.json');
 await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await page.getByRole('button',{name:'单页',exact:true}).click();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const geometry=await page.evaluate(()=>{
  const d=JSON.parse(document.querySelector('.practice-diagnostics pre')!.textContent!).reader,rows=new Map<number,number[]>(),lyrics=new Map<number,number[]>(),names=new Map<number,number[]>();
  for(const grid of document.querySelectorAll('.reader-fragment .yopu-chord-grid')){
   const box=grid.getBoundingClientRect(),slice=grid.closest('.reader-page-slice')!.getBoundingClientRect();if(box.bottom<=slice.top||box.top>=slice.bottom)continue;
   const p=d.pages[Number((grid.closest('.reader-paper') as HTMLElement).dataset.pageIndex)],y=box.top-slice.top+p.top;
   const system=d.layout.systems.find((s:{top:number;bottom:number})=>s.top<=y&&s.bottom>=y);if(!system)throw new Error('和弦图脱离谱行');
   const tops=rows.get(system.index)??[];tops.push(y);rows.set(system.index,tops);
  }
  for(const word of document.querySelectorAll('.reader-fragment svg text')){
   if(!(word as SVGTextElement).style.fontFamily.includes('Microsoft YaHei')&&!word.classList.contains('yopu-chord-name'))continue;
   const box=word.getBoundingClientRect(),slice=word.closest('.reader-page-slice')!.getBoundingClientRect();if(box.bottom<=slice.top||box.top>=slice.bottom)continue;
   const p=d.pages[Number((word.closest('.reader-paper') as HTMLElement).dataset.pageIndex)],y=box.top-slice.top+p.top;
   const system=d.layout.systems.find((s:{top:number;bottom:number})=>s.top<=y&&s.bottom>=y);if(!system)continue;
   const map=word.classList.contains('yopu-chord-name')?names:lyrics,positions=map.get(system.index)??[];
   positions.push(word.classList.contains('yopu-chord-name')?y:y+box.height);map.set(system.index,positions);
  }
  const clearances=[...lyrics].flatMap(([index,bottoms])=>names.has(index+1)?[Math.min(...names.get(index+1)!)-Math.max(...bottoms)]:[]);
  return {rows:[...rows].map(([system,tops])=>({system,tops,range:Math.max(...tops)-Math.min(...tops)})),clearances};
 });
 const {rows,clearances}=geometry;
 await writeFile('artifacts/typography/chord-alignment.json',JSON.stringify(geometry,null,2));
 expect(rows.length).toBeGreaterThan(3);expect(Math.max(...rows.map(r=>r.range))).toBeLessThanOrEqual(1);
 expect(clearances.length).toBeGreaterThan(0);expect(Math.min(...clearances)).toBeGreaterThanOrEqual(18);
 await page.screenshot({path:'artifacts/typography/chords-aligned.png',fullPage:true});
});

test('横向音符间距比原有排版收紧，保留字号与六线间距',async({browser})=>{
 const results=[];
 for(const baseline of [true,false]){
  const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
  try{
   if(baseline)await page.route('**/src/engine/alphatab/practice-engine.ts*',async route=>{
    const response=await route.fetch(),source=await response.text(),body=source.replace(/stretchForce:\s*0?\.7\b/,'stretchForce: 1');
    expect(body).not.toBe(source);await route.fulfill({response,body});
   });
   if(baseline)await page.route('**/src/engine/alphatab/lyric-rendering.ts*',async route=>{
    const response=await route.fetch(),source=await response.text();
    const body=source.replace(/glyph.width = (.*) \+ 8;/,'glyph.width = $1 + 16;').replace(/left\(\) - 4/,'left() - 8').replace(/right\(\) \+ 4/,'right() + 8');
    expect(body).not.toBe(source);await route.fulfill({response,body});
   });
   await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/6PMV0bzp.yopu.json');
   await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible({timeout:30000});
   await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await page.getByRole('button',{name:'单页',exact:true}).click();
   await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
   const result=await page.evaluate(()=>{
    const d=JSON.parse(document.querySelector('.practice-diagnostics pre')!.textContent!).reader;
    const bars=new Map<string,number[]>();
    for(const b of document.querySelectorAll('.reader-beat-hit')){const key=b.getAttribute('aria-label')!.match(/第 (\d+) 小节/)![1],xs=bars.get(key)??[];xs.push(b.getBoundingClientRect().x);bars.set(key,xs);}
    const gaps=[...bars.values()].flatMap(values=>{const xs=[...new Set(values)].sort((a,b)=>a-b);return xs.slice(1).map((x,i)=>x-xs[i]);});
    return {systems:d.layout.systems.length,averageSpacing:gaps.reduce((a,b)=>a+b,0)/gaps.length};
   });results.push({baseline,...result});
   if(!baseline)await page.screenshot({path:'artifacts/typography/compact-notes.png',fullPage:true});
  }finally{await context.close();}
 }
 await writeFile('artifacts/typography/note-spacing.json',JSON.stringify(results,null,2));
 expect(results[1].systems).toBeLessThanOrEqual(results[0].systems);
 expect(results[1].averageSpacing).toBeLessThan(results[0].averageSpacing-1);
});
