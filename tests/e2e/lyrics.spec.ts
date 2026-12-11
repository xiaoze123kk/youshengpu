import {test,expect} from '@playwright/test';

test('老街人声轨歌词在吉他谱显示，单双页重排、刷新和离线播放后保留',async({page,context})=>{
 await page.goto('/');
 await page.getByLabel('导入本地曲谱文件').setInputFiles('artifacts/private-samples/rp8o375P.yopu.json');
 await expect(page.getByRole('heading',{name:'老街',exact:true})).toBeVisible({timeout:30000});
 const ready=()=>expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');await ready();
 const lyric=page.locator('.reader-fragment svg text').filter({hasText:/^一$/});
 await expect(lyric.first()).toBeAttached();
 const aligned=async()=>{
  const d=JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!);
  const index=d.reader.pages.findIndex((p:{barIndices:number[]})=>p.barIndices.includes(8));
  const paper=page.locator(`.reader-paper[data-page-index="${index}"]`);
  const word=(await paper.locator('svg text').filter({hasText:/^一$/}).first().boundingBox())!;
  const beat=(await paper.getByRole('button',{name:'跳到第 9 小节第 1 拍',exact:true}).boundingBox())!;
  expect(word.y).toBeGreaterThan(beat.y+beat.height);
  expect(word.y-(beat.y+beat.height)).toBeLessThan(45);
  expect(Math.abs(word.x+word.width/2-beat.x)).toBeLessThan(30);
 };await aligned();
 const before=JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.sessionId;
 for(const mode of ['单页','双页']){
  await page.getByRole('button',{name:mode,exact:true}).click();await ready();await expect(lyric.first()).toBeAttached();
  await aligned();
  expect(JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.sessionId).toBe(before);
 }
 await page.screenshot({path:'artifacts/lyrics/laojie-double.png',fullPage:true});
 await page.reload();await page.getByLabel('本机已保存曲谱').selectOption({label:'老街'});
 await page.getByRole('button',{name:'打开曲谱',exact:true}).click();await ready();await expect(lyric.first()).toBeAttached();
 await context.setOffline(true);await page.getByLabel('播放速度').selectOption('0.75');
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.position.milliseconds).toBeGreaterThan(300);
 await page.getByRole('button',{name:'暂停',exact:true}).click();await expect(lyric.first()).toBeAttached();
});
