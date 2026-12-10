import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
process.env.PLAYWRIGHT_BROWSERS_PATH='D:/有声谱/.cache/ms-playwright';
const {chromium}=await import('@playwright/test');
const endpoint=process.env.READER_CDP_ENDPOINT;
const browser=endpoint?await chromium.connectOverCDP(endpoint):await chromium.launch({headless:true,args:['--mute-audio']});
const page=endpoint?browser.contexts()[0].pages()[0]:await browser.newPage({viewport:{width:1440,height:1000}});
if(!page)throw new Error('测试端点没有可用的WebView页面');
const errors=[];page.on('pageerror',e=>errors.push(e.message));
const base=process.env.READER_SPIKE_BASE_URL||'http://127.0.0.1:5173';
let passed=false;
try{
 await page.goto(`${base}/reader-spike.html?sample=repeats&width=300&height=180`);
 await page.locator('#spike-layout[data-ready="true"]').waitFor();await page.waitForFunction(()=>window.readerSpike.ready);
 const initial=await page.evaluate(()=>window.readerSpike);
 assert.equal(initial.allBars.length,5);assert.equal(new Set(initial.allBars).size,5);assert.equal(new Set(initial.allSystems).size,initial.systemCount);assert(initial.pageCount>=2);assert(initial.midiUnchanged);assert.equal(initial.apiInstances,1);
 const order=initial.playbackOrder;assert(order.length>initial.allBars.length);assert(order.some((entry,index)=>index>0&&entry.barIndex<order[index-1].barIndex));
 assert.deepEqual(order.map(entry=>entry.barIndex),[0,1,0,2,3,0,1,0,4]);
 assert(initial.alternateEndings.some(ending=>ending>0));
 const actual=[];
 for(const occurrence of order){
  const tick=occurrence.start+Math.min(10,Math.max(1,occurrence.end-occurrence.start-1));
  await page.getByLabel('验证播放tick').fill(String(tick));
  await page.waitForFunction(expected=>window.readerSpike.barIndex===expected.barIndex&&window.readerSpike.occurrenceIndex===expected.occurrenceIndex&&Math.abs(window.readerSpike.tick-expected.tick)<2,{...occurrence,tick});
  await page.waitForFunction(expected=>document.querySelector('.spike-cursor')?.parentElement?.dataset.barIndex===String(expected),occurrence.barIndex);
  const position=await page.evaluate(()=>({tick:window.readerSpike.tick,barIndex:window.readerSpike.barIndex,occurrenceIndex:window.readerSpike.occurrenceIndex,positionPage:window.readerSpike.positionPage}));
  assert.equal(position.positionPage,occurrence.page);actual.push(position);
 }
 await page.getByLabel('验证播放tick').fill('0');await page.getByRole('button',{name:'播放',exact:true}).click();
 await page.waitForFunction(()=>window.readerSpike.playing&&window.readerSpike.tick>100);
 assert.equal(await page.locator('.spike-cursor').count(),1);await page.getByRole('button',{name:'暂停',exact:true}).click();
 const font=await page.locator('.spike-page svg text').evaluateAll(elements=>{const glyph=elements.find(e=>/[\uE000-\uF8FF]/.test(e.textContent));return glyph?getComputedStyle(glyph).fontFamily:null;});assert.equal(font,'alphaTab');
 const result={passed:true,kind:endpoint?'isolated CDP target':'independent headless browser',sample:'upstream-repeats.gp5',barCount:initial.allBars.length,systems:initial.systemCount,pages:initial.pageCount,fragments:initial.fragmentCount,playbackOrder:order,actual,alternateEndings:initial.alternateEndings,midiUnchanged:initial.midiUnchanged,apiInstances:initial.apiInstances,errors};assert.deepEqual(errors,[]);
 await page.screenshot({path:'artifacts/reader-repeats.png'});await fs.writeFile('artifacts/reader-repeats-results.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));passed=true;
}finally{
 if(!endpoint)await browser.close();
 // End only this CLI process to detach CDP; do not send Browser.close to a native app/emulator.
 else setTimeout(()=>process.exit(passed?0:1),0);
}
