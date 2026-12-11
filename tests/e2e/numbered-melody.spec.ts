import {test,expect} from '@playwright/test';
import {writeFile} from 'node:fs/promises';

test('安静保留六线谱下的人声简谱、独立歌词和原有播放器',async({page})=>{
 if(process.env.MELODY_BASELINE)await page.route('**/src/engine/alphatab/prepare-score.ts*',async route=>{
  const response=await route.fetch(),source=await response.text(),body=source.replace(/prepared\.displayScore\s*=\s*createYopuDisplayScore\(source,\s*prepared.score\);/,'');
  expect(body).not.toBe(source);await route.fulfill({response,body});
 });
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/6PMV0bzp.yopu.json');
 await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await page.getByRole('button',{name:'单页',exact:true}).click();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 await expect(page.locator('.reader-fragment .yopu-melody').first()).toBeAttached();
 const melody=await page.locator('.reader-fragment .yopu-melody text').allTextContents();
 expect(melody.filter(t=>/^[1-7]$/.test(t)).length).toBeGreaterThan(100);expect(melody).toContain('0');
 await expect(page.getByRole('button',{name:'跳到第 12 小节简谱第 1 拍',exact:true})).toBeAttached();
 const aligned=await page.evaluate(()=>{
  let checked=0;
  for(const svg of document.querySelectorAll('.reader-fragment svg'))for(const dot of svg.querySelectorAll('circle.yopu-octave-dot')){
   const x=Number(dot.getAttribute('cx')),y=Number(dot.getAttribute('cy'));
   const segments=[...svg.querySelectorAll('.yopu-duration-line')].filter(line=>Math.abs(Number(line.getAttribute('data-line-y'))-y)<.01);
   if(segments.some(line=>{const values=line.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number);return Math.abs(values[2]-x)<5||Math.abs(values[0]-x)<5;}))checked++;
  }
  return checked;
 });expect(aligned).toBeGreaterThan(10);
 const spacing=await page.evaluate(()=>{
  const canvas=document.createElement('canvas').getContext('2d')!,gaps:number[]=[];
  for(const svg of document.querySelectorAll('.reader-fragment svg')){
   const digits=[...svg.querySelectorAll<SVGTextElement>('.yopu-melody > text')];
   for(const line of svg.querySelectorAll('.yopu-duration-line[data-line-level="0"]')){
    const values=line.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number),left=Math.min(values[0],values[2]),right=Math.max(values[0],values[2]),y=Number(line.getAttribute('data-line-y'));
    const digit=digits.find(d=>{const b=d.getBBox();return b.x+b.width/2>=left&&b.x+b.width/2<=right&&Number(d.getAttribute('y'))<y&&y-Number(d.getAttribute('y'))<20;});if(!digit)continue;
    canvas.font=getComputedStyle(digit).font;const m=canvas.measureText(digit.textContent!),b=digit.getBBox();
    const inkBottom=b.y+m.fontBoundingBoxAscent+m.actualBoundingBoxDescent;gaps.push(Math.min(...values.filter((_,i)=>i%2===1))-inkBottom);
   }
  }
  return {checked:gaps.length,min:Math.min(...gaps),max:Math.max(...gaps)};
 });
 await writeFile('artifacts/melody-spacing/ink-clearance.json',JSON.stringify(spacing,null,2));
 expect(spacing.checked).toBeGreaterThan(100);expect(spacing.min).toBeGreaterThanOrEqual(1);expect(spacing.max).toBeLessThanOrEqual(5);
 await page.screenshot({path:'artifacts/melody/an-jing-single.png',fullPage:true});
 const play=page.getByRole('button',{name:'播放',exact:true});await expect(play).toBeEnabled();await play.click();
 await expect.poll(()=>page.locator('.reader-beat-hit[data-current-beat="true"]').count()).toBeGreaterThan(0);
 await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.position?.milliseconds??0).toBeGreaterThan(300);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.getByRole('button',{name:'跳到第 13 小节第 1 拍',exact:true}).scrollIntoViewIfNeeded();
 await page.screenshot({path:'artifacts/melody/dots-and-duration-lines.png'});
 const dots=page.locator('.yopu-octave-dot');
 const detailIndex=await dots.evaluateAll(elements=>elements.findIndex(e=>{
   const r=e.getBoundingClientRect(),slice=e.closest('.reader-page-slice')!.getBoundingClientRect();if(r.top<slice.top||r.bottom>slice.bottom)return false;
   const y=Number(e.getAttribute('cy')),x=Number(e.getAttribute('cx'));
   return [...e.closest('svg')!.querySelectorAll('.yopu-duration-line')].some(line=>Math.abs(Number(line.getAttribute('data-line-y'))-y)<.01&&line.getAttribute('d')!.match(/-?\d+(?:\.\d+)?/g)!.map(Number).some((value,i)=>i%2===0&&Math.abs(value-x)<5));
 }));
 expect(detailIndex).toBeGreaterThanOrEqual(0);await dots.nth(detailIndex).scrollIntoViewIfNeeded();
 const dot=(await dots.nth(detailIndex).boundingBox())!,view=(await page.locator('.reader-view').boundingBox())!;
 const width=Math.min(650,view.width-2),x=Math.min(Math.max(view.x,dot.x-100),view.x+view.width-width-2),y=Math.max(view.y+2,dot.y-52);
 await page.screenshot({path:'artifacts/melody/dot-line-detail.png',clip:{x,y,width,height:Math.min(105,view.y+view.height-y-2)}});
});
