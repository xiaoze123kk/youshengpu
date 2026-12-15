import {test,expect} from '@playwright/test';
import {libraryReady} from './library-helpers';

test('我的曲谱作为首页，展示本地真实曲谱并支持曲名和歌手搜索',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'我的曲谱',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'我的曲谱',exact:true})).toHaveAttribute('aria-pressed','true');
 await libraryReady(page);
 await expect(page.getByRole('button',{name:'打开曲谱：安静',exact:true})).toBeVisible();
 const search=page.getByRole('searchbox',{name:'搜索曲名或歌手'});
 await search.fill('安静');await expect(page.locator('.score-card')).toHaveCount(1);
 const preview=page.getByRole('img',{name:'安静的真实谱面预览'});
 await expect(preview).toBeVisible({timeout:30000});await expect.poll(()=>preview.evaluate((image:HTMLImageElement)=>image.naturalHeight)).toBeGreaterThan(100);
 await page.screenshot({path:'artifacts/library/search-an-jing.png'});
 await search.fill('周杰伦');await expect(page.getByRole('button',{name:'打开曲谱：安静',exact:true})).toBeVisible();
 await search.fill('没有这首曲谱');await expect(page.getByText('没有找到匹配的曲谱',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'清空搜索',exact:true}).click();await expect(search).toHaveValue('');
 await expect(page.getByLabel('本机已保存曲谱',{exact:true})).toHaveCount(0);
});

test('打开后默认单页，返回列表暂停并保留进度、会话、搜索和滚动位置',async({page})=>{
 await page.goto('/');
 await page.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill('安静');
 await page.getByRole('button',{name:'打开曲谱：安静',exact:true}).click();
 await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible({timeout:30000});
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await expect(page.getByLabel('阅读方式',{exact:true})).toHaveValue('single');
 await page.getByLabel('演奏速度',{exact:true}).fill('75');
 await page.getByLabel('播放进度').evaluate((e:HTMLInputElement)=>{e.value=String(Number(e.max)*.25);e.dispatchEvent(new Event('input',{bubbles:true}));});
 const diagnostics=async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!);
 await page.getByRole('button',{name:'播放',exact:true}).click();await expect.poll(async()=>(await diagnostics()).state.playing).toBe(true);
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();
 await expect(page.getByRole('heading',{name:'我的曲谱',exact:true})).toBeVisible();await expect.poll(async()=>(await diagnostics()).state.playing).toBe(false);
 const paused=await diagnostics();await expect(page.getByRole('searchbox',{name:'搜索曲名或歌手'})).toHaveValue('安静');
 await page.getByRole('button',{name:'返回曲谱',exact:true}).click();await expect(page.getByRole('heading',{name:'安静',exact:true})).toBeVisible();
 const returned=await diagnostics();expect(returned.state.sessionId).toBe(paused.state.sessionId);expect(returned.state.position.playbackTick).toBe(paused.state.position.playbackTick);expect(returned.state.speed).toBe(.75);
 await expect(page.getByLabel('本机已保存曲谱',{exact:true})).toHaveCount(0);
});

test('本地导入后首页可检索，刷新后仍能打开、预览和播放',async({page})=>{
 page.on('requestfailed',request=>console.info(`资源请求失败：${request.url()} ${request.failure()?.errorText}`));
 await page.goto('/');
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).focus();await page.keyboard.press('Enter');
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'选择本地文件',exact:true}).click();await (await chooser).setFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'我的曲谱',exact:true}).click();await page.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill('午后');
 await expect(page.getByRole('img',{name:'午后散步的真实谱面预览'})).toBeVisible({timeout:30000});
 await page.reload();await expect(page.getByRole('heading',{name:'我的曲谱',exact:true})).toBeVisible();
 await libraryReady(page);
 await page.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill('午后');await expect(page.getByRole('img',{name:'午后散步的真实谱面预览'})).toBeVisible();
 await page.getByRole('button',{name:'打开曲谱：午后散步',exact:true}).click();await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
 await page.getByRole('button',{name:'播放',exact:true}).click();await expect(page.getByRole('button',{name:'暂停',exact:true})).toBeVisible();
});
