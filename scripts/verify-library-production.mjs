import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

// An isolated local preview server and headless browser; no foreground input.
const temporary=path.resolve('.cache/test-temp');await fs.mkdir(temporary,{recursive:true});
process.env.TEMP=temporary;process.env.TMP=temporary;
process.env.PLAYWRIGHT_BROWSERS_PATH=path.resolve('.cache/ms-playwright');
const {chromium,expect}=await import('@playwright/test');
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port','5193','--strictPort','--outDir','artifacts/library-build'],{windowsHide:true,stdio:'ignore'});
let browser;
try{
 for(let attempt=0;attempt<60;attempt++){
  if(server.exitCode!==null)throw new Error('独立生产预览端口 5193 启动失败');
  try{if((await fetch('http://127.0.0.1:5193/')).ok)break;}catch{}
  await new Promise(resolve=>setTimeout(resolve,250));
 }
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const ready=()=>page.locator('.library-view[data-loading=false][data-indexing=false]').waitFor({timeout:60000});
 await page.goto('http://127.0.0.1:5193/');await ready();
 await expect(page.getByText('还没有本地曲谱',{exact:true})).toBeVisible();
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();await page.getByRole('searchbox').fill('午后');
 await expect(page.getByRole('img',{name:'午后散步的真实谱面预览'})).toBeVisible({timeout:30000});
 await page.screenshot({path:'artifacts/library/production-home.png'});
 await page.reload();await ready();
 await page.getByRole('searchbox').fill('午后');
 await expect(page.getByRole('img',{name:'午后散步的真实谱面预览'})).toBeVisible({timeout:30000});
 await page.getByRole('button',{name:'打开曲谱：午后散步',exact:true}).click();
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=>JSON.parse(await page.locator('.practice-diagnostics pre').textContent()).state.position?.milliseconds??0).toBeGreaterThan(300);
 await page.getByRole('button',{name:'暂停',exact:true}).click();expect(errors).toEqual([]);
 await fs.writeFile('artifacts/library/production-checks.json',JSON.stringify({passed:true,kind:'production build; real SQLite; original GP import; online reload then search, cached preview, reopening and playback; not an offline site cold-start test',errors},null,2));
 console.log('生产构建验证通过：空曲库、导入、真实预览、刷新恢复、刷新后搜索和重新打开播放。');
}finally{await browser?.close();server.kill();}
