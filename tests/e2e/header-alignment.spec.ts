import {test,expect} from '@playwright/test';
test('首行变调夹与速度音符和调弦标题左对齐',async({page})=>{
 await page.goto('/');await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/0XRdeLzp.yopu.json');
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 const geometry=await page.locator('.reader-fragment').evaluateAll(parts=>{
 const texts=parts.flatMap(p=>[...p.querySelectorAll('text')]);const tuning=texts.find(t=>t.textContent==='Guitar Standard Tuning')!,capo=texts.find(t=>t.textContent?.startsWith('Capo. fret'))!,tempo=texts.find(t=>t.textContent===' = 72')!.previousElementSibling!;
 return [tuning,capo,tempo].map(t=>t.getBoundingClientRect().left);
 });
 expect(Math.abs(geometry[1]-geometry[0])).toBeLessThan(2);expect(Math.abs(geometry[2]-geometry[0])).toBeLessThan(2);
 await page.screenshot({path:'artifacts/header-left-aligned.png'});
});
