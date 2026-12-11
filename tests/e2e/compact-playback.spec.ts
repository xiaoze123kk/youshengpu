import {test,expect} from '@playwright/test';

test('播放时间和圆形按钮与曲名同行，不再占用底部一行',async({page})=>{
 await page.goto('/');
 const playback=page.getByRole('group',{name:'播放控制',exact:true});
 await expect(playback.getByRole('button',{name:'播放',exact:true})).toBeDisabled();
 await expect(page.getByLabel('播放时间', {exact:true})).toHaveText('0:00 / 0:00');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('public/samples/afternoon.gp');
 await expect(page.getByRole('heading',{name:'午后散步',exact:true})).toBeVisible();
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 await expect(page.locator('footer.practice-transport')).toHaveCount(0);
 const title=(await page.locator('.practice-title').boundingBox())!,controls=(await playback.boundingBox())!;
 expect(controls.y).toBeGreaterThanOrEqual(title.y);expect(controls.y+controls.height).toBeLessThanOrEqual(title.y+title.height+1);
 const play=playback.getByRole('button',{name:'播放',exact:true}),box=(await play.boundingBox())!;
 expect(box.width).toBe(box.height);expect(box.width).toBeLessThanOrEqual(44);
 await play.click();
 await expect(playback.getByRole('button',{name:'暂停',exact:true})).toBeVisible();
 await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.position?.milliseconds??0).toBeGreaterThan(1100);
 await expect(page.getByLabel('播放时间',{exact:true})).not.toHaveText(/^0:00 \/ /);
 await playback.getByRole('button',{name:'暂停',exact:true}).click();
 await page.getByLabel('播放速度').selectOption('0.75');
 await page.getByLabel('播放进度').fill('5000');
 await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.speed).toBe(.75);
 await expect(page.getByLabel('播放时间',{exact:true})).toHaveText(/^0:05 \/ /);
 await page.getByRole('button',{name:'收起侧栏',exact:true}).click();
 await expect(playback.getByRole('button',{name:'播放',exact:true})).toBeVisible();
 await page.screenshot({path:'artifacts/compact-playback-desktop.png',fullPage:true});
});
