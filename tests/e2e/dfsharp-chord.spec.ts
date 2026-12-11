import {test,expect,chromium} from '@playwright/test';
import {mkdir,mkdtemp,readFile,readdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {readYopuPackage} from '../../src/sources/yopu/package';
import {readYopuScore} from '../../src/sources/yopu/score';

test('开放式 D/F# 使用非大横按图示，真实样本、单双页和浏览器缩放均保留完整指法',async()=>{
 test.setTimeout(300000);
 const output=path.resolve('artifacts/dfsharp-chord'),extension=path.resolve('.cache/dfsharp-zoom-extension');
 await mkdir(output,{recursive:true});await mkdir(extension,{recursive:true});
 await writeFile(path.join(extension,'manifest.json'),JSON.stringify({manifest_version:3,name:'D/F# 后台缩放验证',version:'1.0',permissions:['tabs'],background:{service_worker:'worker.js'}}));
 await writeFile(path.join(extension,'worker.js'),'chrome.runtime.onInstalled.addListener(()=>{});');
 const context=await chromium.launchPersistentContext(await mkdtemp(path.resolve('.cache/dfsharp-profile-')),{headless:true,channel:'chromium',viewport:{width:1440,height:900},ignoreDefaultArgs:['--disable-extensions'],args:[`--disable-extensions-except=${extension}`,`--load-extension=${extension}`,'--mute-audio']});
 const samples:{file:string;title:string;sourceBarres:number[]}[]=[],checks:unknown[]=[],errors:string[]=[];
 try{
  for(const file of (await readdir('artifacts/private-samples')).filter(f=>/^[a-z0-9]{8}\.yopu\.json$/i.test(f))){
   const pack=readYopuPackage(new Uint8Array(await readFile(`artifacts/private-samples/${file}`))),source=readYopuScore(pack.bytes);
   const chord=source.tracks.flatMap(t=>t.staves).flatMap(s=>s.chords).find(c=>c.fields.name==='D/F#');
   if(chord)samples.push({file,title:pack.title,sourceBarres:chord.barres});
  }
  expect(samples.filter(s=>s.sourceBarres.length).map(s=>s.title).sort()).toEqual(['我不难过','莉莉安']);
  const page=await context.newPage(),worker=context.serviceWorkers()[0]??await context.waitForEvent('serviceworker');
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:5173/');
  const ready=()=>page.waitForFunction(()=>{
   const pre=document.querySelector('.practice-diagnostics pre');if(!pre)return false;
   const d=JSON.parse(pre.textContent!);return d.document&&d.reader.layout?.revision===d.reader.requestedRevision&&document.querySelector('.reader-view')?.getAttribute('data-reader-preparing')==='false';
  });
  const inspect=async()=>{
   const state=await page.evaluate(()=>{
    const diagrams=[...document.querySelectorAll('.reader-fragment .yopu-chord')],targets=diagrams.filter(e=>e.querySelector('.yopu-chord-name')?.textContent==='D/F#');
    const info=JSON.parse(document.querySelector('.practice-diagnostics pre')!.textContent!);
    const clipped=diagrams.filter(e=>{
     const r=e.getBoundingClientRect(),slice=e.closest('.reader-page-slice')!.getBoundingClientRect(),paper=e.closest('.reader-paper')!.getBoundingClientRect();
     if(r.bottom<=slice.top+1||r.top>=slice.bottom-1)return false;
     return r.top<slice.top-1||r.bottom>slice.bottom+1||r.left<paper.left-1||r.right>paper.right+1;
    }).map(e=>e.textContent);
    return {targets:targets.map(e=>({barres:e.querySelectorAll('.yopu-chord-barre').length,dots:e.querySelectorAll('.yopu-chord-dot').length,open:e.querySelectorAll('.yopu-chord-open').length,muted:e.querySelectorAll('.yopu-chord-muted').length})),
     otherBarres:diagrams.filter(e=>!targets.includes(e)).reduce((n,e)=>n+e.querySelectorAll('.yopu-chord-barre').length,0),clipped,width:innerWidth,dpr:devicePixelRatio,
     completeBars:JSON.stringify(info.reader.pages.flatMap((p:{barIndices:number[]})=>p.barIndices))===JSON.stringify(info.reader.modelBarIndices),session:info.state.sessionId,overflow:document.documentElement.scrollWidth>innerWidth+1};
   });
   expect(state.targets.length).toBeGreaterThan(0);
   for(const chord of state.targets){expect(chord.barres).toBe(0);expect(chord.dots).toBe(4);expect(chord.open+chord.muted).toBe(2);}
   expect(state.clipped).toEqual([]);expect(state.completeBars).toBe(true);expect(state.overflow).toBe(false);return state;
  };
  for(const sample of samples.filter(s=>s.sourceBarres.length)){
   await page.getByLabel('导入本地曲谱文件').setInputFiles(`artifacts/private-samples/${sample.file}`);
   await expect(page.getByRole('heading',{name:sample.title,exact:true})).toBeVisible({timeout:30000});await ready();
   checks.push({title:sample.title,...await inspect()});console.log(`PASS ${sample.title}: D/F# 无大横按，原按弦点和空弦保留`);
  }
  const sample=samples.find(s=>s.title==='莉莉安')!;
  await page.getByLabel('导入本地曲谱文件').setInputFiles(`artifacts/private-samples/${sample.file}`);await expect(page.getByRole('heading',{name:sample.title,exact:true})).toBeVisible({timeout:30000});await ready();
  const initial=await inspect(),session=initial.session;expect(initial.otherBarres).toBeGreaterThan(0);
  for(const mode of ['双页','单页']){await page.getByRole('button',{name:mode,exact:true}).click();await ready();expect((await inspect()).session).toBe(session);}
  const setZoom=(factor:number)=>worker.evaluate(async factor=>{
   const api=(globalThis as any).chrome,tabs=await api.tabs.query({}),tab=tabs.find((t:{url:string})=>t.url==='http://127.0.0.1:5173/');
   await api.tabs.setZoom(tab.id,factor);return api.tabs.getZoom(tab.id);
  },factor);
  const baseDpr=await page.evaluate(()=>devicePixelRatio);
  for(const width of [1440,600]){
   await setZoom(1);await page.setViewportSize({width,height:900});
   for(const zoom of [.8,1,1.25,1.5,2,1]){
    expect(await setZoom(zoom)).toBe(zoom);await page.waitForTimeout(450);await ready();const state=await inspect();
    expect(state.session).toBe(session);expect(Math.abs(state.width-width/zoom)).toBeLessThan(3);expect(state.dpr).toBeCloseTo(baseDpr*zoom,1);checks.push({baseWidth:width,zoom,...state});
   }
  }
  for(const zoom of [2,.8,1.5,1.25,1])await setZoom(zoom);await page.waitForTimeout(450);await ready();await inspect();
  await page.setViewportSize({width:1440,height:900});await page.getByRole('button',{name:'收起侧栏',exact:true}).click();await ready();
  const targets=page.locator('.reader-fragment .yopu-chord').filter({has:page.locator('.yopu-chord-name').filter({hasText:/^D\/F#$/})});
  const index=await targets.evaluateAll(es=>es.findIndex(e=>{const r=e.getBoundingClientRect(),s=e.closest('.reader-page-slice')!.getBoundingClientRect();return r.top>=s.top&&r.bottom<=s.bottom;}));
  expect(index).toBeGreaterThanOrEqual(0);await targets.nth(index).scrollIntoViewIfNeeded();
  await targets.nth(index).screenshot({path:path.join(output,'dfsharp.png')});await page.screenshot({path:path.join(output,'lilian-score.png')});
  await page.getByRole('button',{name:'播放',exact:true}).click();
  await expect.poll(async()=>JSON.parse((await page.locator('.practice-diagnostics pre').textContent())!).state.position?.milliseconds??0).toBeGreaterThan(300);
  await page.getByRole('button',{name:'暂停',exact:true}).click();expect(errors).toEqual([]);
  await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,kind:'后台 Chromium；chrome.tabs.setZoom 真实浏览器缩放；无 DPR 补偿开关',samples,checks,rapidZoom:true,playback:true,errors},null,2));
 }finally{await context.close();}
});
