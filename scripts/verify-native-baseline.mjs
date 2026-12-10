import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const endpoint=process.argv[2]||'http://127.0.0.1:9335';
const browser=await chromium.connectOverCDP(endpoint);
const page=browser.contexts().flatMap(c=>c.pages()).find(p=>/verification\.html/.test(p.url()));
assert(page,'原生 WebView 未暴露本项目验证页');
const context=page.context();
await context.addInitScript(()=>{
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination,...args){
    if(destination instanceof AudioDestinationNode){
      const analyser=this.context.createAnalyser();analyser.fftSize=2048;
      connect.call(this,analyser);connect.call(analyser,destination);window.__nativeAudioProbe=analyser;return destination;
    }
    return connect.call(this,destination,...args);
  };
});
await page.reload();
await page.getByRole('button',{name:'原创验证曲',exact:true}).click();
await page.waitForFunction(()=>{const e=document.querySelector('details pre');if(!e)return false;const s=JSON.parse(e.textContent);return s.ready&&s.systems>0;},{},{timeout:30000});
const read=()=>page.locator('details pre').textContent().then(JSON.parse);
await page.getByRole('button',{name:'播放',exact:true}).click();
await page.waitForFunction(()=>JSON.parse(document.querySelector('details pre').textContent).milliseconds>1200,{},{timeout:15000});
const rms=await page.evaluate(async()=>{
  let peak=0;
  for(let i=0;i<15;i++){
    const analyser=window.__nativeAudioProbe;
    if(analyser){const values=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(values);peak=Math.max(peak,Math.sqrt(values.reduce((s,x)=>s+x*x,0)/values.length));}
    await new Promise(resolve=>setTimeout(resolve,50));
  }
  return peak;
});
assert(rms>0.00001,'原生实际合成采样为空');
const playing=await read();
await page.getByRole('button',{name:'暂停',exact:true}).click();
await page.waitForFunction(()=>!JSON.parse(document.querySelector('details pre').textContent).playing);
await page.waitForTimeout(350);const paused=await read();
await page.waitForTimeout(500);const later=await read();
assert(Math.abs(later.tick-paused.tick)<10,'暂停后音乐位置继续推进');
await mkdir('artifacts/b0',{recursive:true});
await page.screenshot({path:'artifacts/b0/windows-native-baseline.png'});
const result={kind:'Windows native WebView2 baseline, debug build',url:page.url(),score:playing.score,synthesizedRms:rms,playingTick:playing.tick,pausedTick:paused.tick,laterTick:later.tick,passed:true};
await writeFile('artifacts/b0/windows-native-baseline.json',JSON.stringify(result,null,2));
console.log(JSON.stringify({passed:result.passed,synthesizedRms:rms,playingTick:playing.tick,pausedTick:paused.tick}));
await browser.close();
