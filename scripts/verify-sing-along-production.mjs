import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium,expect}=await import('@playwright/test');
const browser=await chromium.launch({headless:true,args:['--mute-audio']});
const page=await browser.newPage({viewport:{width:1440,height:1000}});
const errors=[];page.on('pageerror',error=>errors.push(error.message));
const state=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent).state);
try{
 await page.goto(process.env.SING_PREVIEW_URL||'http://127.0.0.1:5181/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/wXmgLLzp.yopu.json');
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'开始跟谱',exact:true}).click();
 await expect.poll(async()=>(await state()).position.playbackTick).toBeGreaterThan(100);
 assert.equal((await state()).transport,'singAlong');
 await page.getByRole('button',{name:'暂停跟谱',exact:true}).click();await expect.poll(async()=>(await state()).playing).toBe(false);
 await page.getByRole('button',{name:'跳到第 10 小节第 1 拍',exact:true}).click();await expect(page.getByRole('dialog',{name:'选择演奏轮次'})).toBeVisible();
 await page.getByRole('button',{name:'第 2 遍',exact:true}).click();await expect.poll(async()=>(await state()).position.occurrenceIndex).toBe(1);
 const selected=await state();await page.screenshot({path:'artifacts/sing-along/production.png'});
 await page.reload();await page.getByRole('button',{name:'打开曲谱：我不难过',exact:true}).click();
 await expect(page.getByRole('button',{name:'开始跟谱',exact:true})).toBeEnabled({timeout:30000});
 await expect(page.getByLabel('滚动方式',{exact:true})).toHaveValue('singAlong');assert.equal((await state()).speed,1);assert.equal((await state()).playing,false);assert.deepEqual(errors,[]);
 const result={passed:true,kind:'production Vite preview; isolated headless Chromium',sqliteReload:true,selected,errors};
 await fs.writeFile('artifacts/sing-along/production.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
