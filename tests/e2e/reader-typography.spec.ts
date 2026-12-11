import {test,expect} from '@playwright/test';

test('有谱么式歌词字体与六线间距进入真实引擎排版',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/rp8o375P.yopu.json');
 await expect(page.getByRole('heading',{name:'老街',exact:true})).toBeVisible({timeout:30000});
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const style=await page.locator('.reader-fragment svg text').filter({hasText:/^一$/}).first().evaluate(e=>({family:e.style.fontFamily,size:e.style.fontSize,style:e.style.fontStyle}));
 expect(style.family).toContain('Microsoft YaHei');expect(style.size).toBe('18px');expect(style.style).toBe('normal');
 const lines=await page.locator('.reader-fragment svg').evaluateAll(svgs=>svgs.some(svg=>{
  const ys=[...new Set([...svg.querySelectorAll('rect')].filter(r=>!r.closest('.yopu-chord')&&Number(r.getAttribute('width'))>20&&Number(r.getAttribute('height'))<=1.5).map(r=>Number(r.getAttribute('y'))))].sort((a,b)=>a-b);
  return ys.some((y,i)=>i+5<ys.length&&Array.from({length:5},(_,j)=>ys[i+j+1]-ys[i+j]).every(gap=>Math.abs(gap-14)<.1));
 }));
 expect(lines).toBe(true);
 const clearance=await page.locator('.reader-fragment svg text').filter({hasText:/^一$/}).first().evaluate(word=>{
  const lyric=word.getBoundingClientRect();
  const ink=[...word.closest('svg')!.querySelectorAll('rect,path')].filter(e=>!e.closest('.yopu-chord')).map(e=>e.getBoundingClientRect()).filter(r=>r.width>1&&r.height>0&&r.bottom<=lyric.top&&r.right>=lyric.left&&r.left<=lyric.right);
  return lyric.top-Math.max(...ink.map(r=>r.bottom));
 });
 expect(clearance).toBeGreaterThanOrEqual(12);expect(clearance).toBeLessThan(32);
 await page.screenshot({path:'artifacts/typography/yopu-style.png',fullPage:true});
});

test('放大的中法双行歌词仍有独立行距',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/aXYlvbO1.yopu.json');
 await expect(page.getByRole('heading',{name:'刻在我心底的名字',exact:true})).toBeVisible({timeout:30000});
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 const pairs=await page.locator('.reader-fragment svg').evaluateAll(svgs=>svgs.flatMap(svg=>{
  const texts=[...svg.querySelectorAll('text')],upper=texts.find(e=>e.textContent==='Je'),lower=texts.find(e=>e.textContent==='寻');if(!upper||!lower)return [];
  const a=upper.getBoundingClientRect(),b=lower.getBoundingClientRect();
  return b.y>a.y&&b.y-a.y<60&&Math.abs(b.x-a.x)<30?[{bottom:a.bottom,nextTop:b.top}]:[];
 }));
 expect(pairs.length).toBeGreaterThan(0);expect(pairs.every(pair=>pair.nextTop>=pair.bottom-1)).toBe(true);
});
