import {expect,type Page} from '@playwright/test';

export async function libraryReady(page:Page){
 await expect(page.locator('.library-view')).toHaveAttribute('data-loading','false',{timeout:60000});
 await expect(page.locator('.library-view')).toHaveAttribute('data-indexing','false',{timeout:60000});
}
export async function openLibraryScore(page:Page,title:string){
 if(await page.locator('.practice-app').getAttribute('data-view')!=='library')await page.getByRole('button',{name:'我的曲谱',exact:true}).click();
 await libraryReady(page);
 await page.getByRole('searchbox',{name:'搜索曲名或歌手'}).fill(title);
 await page.getByRole('button',{name:`打开曲谱：${title}`,exact:true}).click();
 await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible({timeout:30000});
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:30000});
}
