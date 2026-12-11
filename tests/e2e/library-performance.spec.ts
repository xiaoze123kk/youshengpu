import {test,expect} from '@playwright/test';
import fs from 'node:fs/promises';
import {libraryReady} from './library-helpers';
test('记录首次列表、刷新和真实曲谱打开耗时',async({page})=>{
 test.setTimeout(150000);const times:Record<string,number>={},start=Date.now();
 page.on('console',m=>{if(m.type()==='error')console.log('browser:',m.text());});
 await page.goto('/');await libraryReady(page);times.initial=Date.now()-start;
 let tick=Date.now();await page.getByRole('searchbox').fill('爱人错过');await page.getByRole('button',{name:'打开曲谱：爱人错过',exact:true}).click();
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:75000});times.open=Date.now()-tick;
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=>JSON.parse(await page.locator('.practice-diagnostics pre').textContent()||'{}').state?.position?.milliseconds??0).toBeGreaterThan(300);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();tick=Date.now();await page.reload();await libraryReady(page);times.reload=Date.now()-tick;
 console.log('timings',times);await fs.mkdir('artifacts/performance',{recursive:true});await fs.writeFile('artifacts/performance/library-timings.json',JSON.stringify(times,null,2));
});

test('离线缓存注册卡住不阻塞已保存列表和打开曲谱',async({page})=>{
 await page.goto('/');await libraryReady(page);
 await page.addInitScript(()=>{navigator.serviceWorker.register=()=>new Promise(()=>{});});
 await page.reload();
 await expect(page.getByRole('button',{name:'打开曲谱：爱人错过',exact:true})).toBeVisible({timeout:5000});
 await page.getByRole('searchbox').fill('爱人错过');await page.getByRole('button',{name:'打开曲谱：爱人错过',exact:true}).click();
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:15000});
});
