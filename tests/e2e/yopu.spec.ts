import {test,expect,type Page} from '@playwright/test';
import fs from 'node:fs/promises';

async function diagnostic(page:Page){return JSON.parse((await page.locator('details pre').textContent())!);}
async function openScore(page:Page,id='6PMV0bzp'){
 await page.getByLabel('已下载曲谱').selectOption(id);
 await page.getByRole('button',{name:'打开所选曲谱'}).click();
 await expect.poll(async()=>{const s=await diagnostic(page);return s.ready&&s.systems>0;},{timeout:25000}).toBe(true);
 await expect(page.getByRole('alert')).toHaveCount(0);
}
test('真实曲谱渲染、合成音频、同步高亮、暂停、定位和变速',async({page})=>{
 const external:string[]=[],errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>{if(!new URL(route.request().url()).hostname.match(/^(127\.0\.0\.1|localhost)$/)){external.push(route.request().url());return route.abort();}return route.continue();});
 await page.addInitScript(()=>{
  // Measure actual synthesized samples before the muted test output. No production hooks.
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination:AudioNode|AudioParam,...rest:number[]){
   if(destination instanceof AudioDestinationNode){
    const analyser=this.context.createAnalyser();analyser.fftSize=2048;
    connect.call(this,analyser);connect.call(analyser,destination);
    (window as unknown as {audioProbe:AnalyserNode}).audioProbe=analyser;return destination;
   }
   return (connect as Function).call(this,destination,...rest);
  } as typeof AudioNode.prototype.connect;
 });
 await page.goto('/verification.html');await openScore(page);
 const before=await diagnostic(page);
 expect(before.score).toMatchObject({title:'安静',barCount:99,noteCount:2378});
 await expect(page.locator('.engine-host svg').first()).toBeVisible();
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=> (await diagnostic(page)).milliseconds).toBeGreaterThan(1800);
 await expect(page.locator('.at-highlight')).not.toHaveCount(0);
 const rms=await page.evaluate(async()=>{
  let peak=0;for(let i=0;i<20;i++){
   const analyser=(window as unknown as {audioProbe?:AnalyserNode}).audioProbe;
   if(analyser){const data=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(data);peak=Math.max(peak,Math.sqrt(data.reduce((s,x)=>s+x*x,0)/data.length));}
   await new Promise(r=>setTimeout(r,50));
  }return peak;
 });
 expect(rms).toBeGreaterThan(.00001);
 const moving=await diagnostic(page);expect(moving.tick).toBeGreaterThan(0);expect(moving.bar).toBeGreaterThan(0);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await expect.poll(async()=> (await diagnostic(page)).playing).toBe(false);
 const paused=(await diagnostic(page)).milliseconds;
 await page.waitForTimeout(500);expect(Math.abs((await diagnostic(page)).milliseconds-paused)).toBeLessThan(200);
 await page.getByLabel('播放进度').fill('30000');
 await expect.poll(async()=>Math.abs((await diagnostic(page)).milliseconds-30000)).toBeLessThan(500);
 await page.getByLabel('演奏速度',{exact:true}).fill('50');
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await page.waitForTimeout(500);const slowStart=await diagnostic(page);
 await page.waitForTimeout(2200);const slowEnd=await diagnostic(page),slowTickDelta=slowEnd.tick-slowStart.tick;
 // alphaTab's currentTime/endTime are speed-adjusted seconds. Musical ticks, not elapsed
 // seconds, measure actual score progress: 72 BPM * 960 ticks * 2.2 sec * 50% / 60.
 expect(slowTickDelta).toBeGreaterThan(700);expect(slowTickDelta).toBeLessThan(1850);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.screenshot({path:'artifacts/yopu-reading-desktop.png',fullPage:false});
 await fs.writeFile('artifacts/yopu-playback-evidence.json',JSON.stringify({before,moving,audioRms:rms,halfSpeedTickDelta:slowTickDelta,halfSpeedWallMilliseconds:2200,externalRequests:external,pageErrors:errors},null,2));
 expect(errors).toEqual([]);expect(external).toEqual([]);
});

test('27 首本机曲谱逐首渲染并准备播放，换谱清除旧播放位置',async({page})=>{
 test.setTimeout(240000);await page.goto('/verification.html');
 const index=await (await page.request.get('/local-library/index.json')).json();expect(index).toHaveLength(27);
 const results=[];
 for(const entry of index){
  await openScore(page,entry.id);const result=await diagnostic(page);
  expect(result.score.title).toBe(entry.title);expect(result.score.noteCount).toBeGreaterThan(0);expect(result.milliseconds).toBe(0);expect(result.playing).toBe(false);
  results.push({id:entry.id,...result});
 }
 await fs.writeFile('artifacts/yopu-rendered-library.json',JSON.stringify(results,null,2));
});

test('桌面、平板横竖屏、手机和五档等效视口下工具可达',async({page})=>{
 test.setTimeout(180000);await page.goto('/verification.html');await openScore(page);
 const results=[];
 for(const [width,height] of [[1440,900],[600,900],[1280,800],[800,1280],[393,852],[480,400]]){
  for(const zoom of [.8,1,1.25,1.5,2]){
   const viewport={width:Math.round(width/zoom),height:Math.round(height/zoom)};
   await page.setViewportSize(viewport);await page.waitForTimeout(350);
   const result=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth+1,controls:[...document.querySelectorAll<HTMLButtonElement>('button,select,input')].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.left< -1||r.right>innerWidth+1);}).map(e=>e.textContent||e.ariaLabel)}));
   expect(result.overflow,JSON.stringify({width,height,zoom,result})).toBe(false);expect(result.controls).toEqual([]);
   results.push({width,height,equivalentZoom:zoom,viewport,...result});
  }
 }
 await page.setViewportSize({width:800,height:1280});await page.waitForTimeout(800);await page.screenshot({path:'artifacts/yopu-reading-tablet-portrait.png'});
 await page.setViewportSize({width:1280,height:800});await page.waitForTimeout(800);await page.screenshot({path:'artifacts/yopu-reading-tablet-landscape.png'});
 await fs.writeFile('artifacts/yopu-layout-checks.json',JSON.stringify({kind:'equivalent viewport, not actual browser zoom or DPR emulation',results},null,2));
});

test('本地数据包打开失败后保留原曲谱，可继续练习',async({page})=>{
 await page.goto('/verification.html');await openScore(page);
 const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'打开本地文件'}).click();
 await (await chooser).setFiles({name:'broken.yopu.json',mimeType:'application/json',buffer:Buffer.from('{}')});
 await expect(page.getByRole('alert')).toContainText('不受支持');await expect(page.getByRole('heading',{name:'安静'})).toBeVisible();
 await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=> (await diagnostic(page)).milliseconds).toBeGreaterThan(500);
});

test('写入测试报告不会刷新页面或打断播放',async({page})=>{
 const path='artifacts/watch-regression.html';await fs.writeFile(path,'<!doctype html><title>initial report</title>');
 await page.goto('/verification.html');await openScore(page);await page.getByRole('button',{name:'播放',exact:true}).click();
 await expect.poll(async()=> (await diagnostic(page)).milliseconds).toBeGreaterThan(400);
 const navigations:string[]=[];page.on('framenavigated',frame=>{if(frame===page.mainFrame())navigations.push(frame.url());});
 try{await fs.writeFile(path,'<!doctype html><title>local test artifact</title>');await page.waitForTimeout(1400);expect(navigations).toEqual([]);expect((await diagnostic(page)).playing).toBe(true);}
 finally{await fs.rm(path,{force:true});}
});

test('暂停时连续定位不会回退到旧进度',async({page})=>{
 await page.goto('/verification.html');await openScore(page);
 await page.getByRole('button',{name:'播放',exact:true}).click();await expect.poll(async()=> (await diagnostic(page)).milliseconds).toBeGreaterThan(2800);
 await page.getByRole('button',{name:'暂停',exact:true}).click();await expect.poll(async()=> (await diagnostic(page)).playing).toBe(false);
 await page.waitForTimeout(500);
 for(const position of [30000,60000,12000,90000,15000,45000,10000,100000,25000,80000]){
  await page.getByLabel('播放进度').fill(String(position));
  await expect.poll(async()=>Math.abs((await diagnostic(page)).milliseconds-position),{timeout:1500}).toBeLessThan(100);
 }
});

test('和弦指法内音显示 X，其他品格保留数字，重排后仍正确',async({page})=>{
 await page.goto('/verification.html');await openScore(page);
 await expect.poll(()=>page.locator('text.chord-tone').count()).toBeGreaterThan(0);
 const marks=await page.locator('text[data-tab-symbol]').evaluateAll(elements=>elements.map(e=>({symbol:(e as SVGTextElement).dataset.tabSymbol,text:e.textContent,fret:(e as SVGTextElement).dataset.originalFret})));
 expect(marks.some(m=>m.symbol==='X'&&m.text==='X')).toBe(true);expect(marks.some(m=>m.symbol!=='X'&&m.text===m.fret)).toBe(true);
 const before=await diagnostic(page);expect(before.score.noteCount).toBe(2378);
 await page.setViewportSize({width:800,height:1280});
 await expect.poll(()=>page.locator('text.chord-tone').count()).toBeGreaterThan(0);
 await page.screenshot({path:'artifacts/yopu-chord-x.png'});
 await page.getByRole('button',{name:'播放',exact:true}).click();await expect.poll(async()=> (await diagnostic(page)).milliseconds).toBeGreaterThan(1000);
 await expect(page.locator('.at-highlight')).not.toHaveCount(0);
 await fs.writeFile('artifacts/yopu-chord-x-evidence.json',JSON.stringify({marks,score:before.score},null,2));
});
