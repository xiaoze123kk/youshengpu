import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';

const serial=process.env.ANDROID_READER_SERIAL||'emulator-5556';
const endpoint=process.env.READER_CDP_ENDPOINT;
if(!endpoint)throw new Error('需要安装应用的专用 Android WebView CDP 端点');
const adb=process.env.YOUSHENGPU_ADB||'D:/有声谱/.cache/android-sdk/platform-tools/adb.exe';
const app='com.youshengpu.desktop';
const output=`D:/有声谱/artifacts/b0/android-lifecycle/${serial}`;
await mkdir(output,{recursive:true});
const shell=(...args)=>execFileSync(adb,['-s',serial,'shell',...args],{encoding:'utf8'}).trim();
const {chromium}=await import('@playwright/test');
const browser=await chromium.connectOverCDP(endpoint);
const pages=browser.contexts().flatMap(context=>context.pages());
assert.equal(pages.length,1,'仅在独立主阅读 WebView 上测试');
const page=pages[0];page.setDefaultTimeout(30000);
const report={passed:false,serial,kind:'B0 real Android AudioManager and Activity lifecycle with spike event-to-pause harness',events:[],limits:['dev content; not bundled offline validation','test harness handles events; B4 must verify production wiring','emulator does not prove physical speaker output']};
let passed=false;
try {
  await page.goto('http://127.0.0.1:5187/reader-spike.html?sample=repeats&width=300&height=180');
  await page.waitForFunction(()=>window.readerSpike?.ready);
  report.userAgent=await page.evaluate(()=>navigator.userAgent);assert.match(report.userAgent,/Android.*; wv\)/);
  await page.evaluate(async()=>{
    const {Channel,invoke}=await import('/node_modules/@tauri-apps/api/core.js');
    window.nativeSpike={events:[],invoke};
    const channel=new Channel();
    channel.onmessage=event=>{
      window.nativeSpike.events.push({...event,tick:window.readerSpike.tick,playing:window.readerSpike.playing});
      if(event.kind==='background'||event.kind==='audioInterrupted'){
        if(window.readerSpike.playing)document.querySelector('#play').click();
        void invoke('plugin:practice-native|release_audio_focus');
      }
    };
    window.nativeSpike.channel=channel;
    await invoke('plugin:practice-native|set_lifecycle_listener',{channel});
  });
  async function play(){
    const focus=await page.evaluate(()=>window.nativeSpike.invoke('plugin:practice-native|acquire_audio_focus'));
    assert.equal(focus.granted,true,'前台应能获取音频焦点');
    await page.getByRole('button',{name:'播放',exact:true}).click();
    await page.waitForFunction(()=>window.readerSpike.playing&&window.readerSpike.tick>100);
  }
  async function stablePaused(){
    await page.waitForFunction(()=>!window.readerSpike.playing);
    const tick=await page.evaluate(()=>window.readerSpike.tick);await page.waitForTimeout(500);
    assert(Math.abs(await page.evaluate(()=>window.readerSpike.tick)-tick)<5,'中断后必须保持暂停');return tick;
  }
  await play();shell('input','keyevent','KEYCODE_HOME');
  // adb input targets only this headless emulator, never the user's host input devices.
  await page.waitForFunction(()=>window.nativeSpike.events.some(event=>event.kind==='background'));
  report.backgroundPausedTick=await stablePaused();
  const component=shell('cmd','package','resolve-activity','--brief',app).split(/\r?\n/).at(-1);
  assert.match(component,/^com\.youshengpu\.desktop\//);
  shell('am','start','-n',component);
  await page.waitForFunction(()=>window.nativeSpike.events.some(event=>event.kind==='foreground'));
  report.foregroundPausedTick=await stablePaused();
  await play();
  const before=await page.evaluate(()=>window.nativeSpike.events.filter(event=>event.kind==='background').length);
  shell('am','start-foreground-service','-n','com.youshengpu.focusprobe/.FocusService');
  await page.waitForFunction(()=>window.nativeSpike.events.some(event=>event.kind==='audioInterrupted'));
  report.focusPausedTick=await stablePaused();
  assert.equal(await page.evaluate(()=>window.nativeSpike.events.filter(event=>event.kind==='background').length),before,'焦点竞争不应通过后台事件伪装');
  report.focusProbeLog=shell('logcat','-d','-s','YoushengpuFocusProbe:I','*:S');assert.match(report.focusProbeLog,/focus-request=1/);
  shell('am','stopservice','-n','com.youshengpu.focusprobe/.FocusService');
  report.afterCompetitorStoppedTick=await stablePaused();
  report.events=await page.evaluate(()=>window.nativeSpike.events);
  await page.evaluate(async()=>{await window.nativeSpike.invoke('plugin:practice-native|release_audio_focus');await window.nativeSpike.invoke('plugin:practice-native|clear_lifecycle_listener');});
  await page.screenshot({path:`${output}/paused.png`});report.passed=true;passed=true;
} catch(error){report.failure={name:error.name,message:error.message};throw error;}
finally {
  try{shell('am','stopservice','-n','com.youshengpu.focusprobe/.FocusService');}catch{}
  await writeFile(`${output}/lifecycle.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
  setTimeout(()=>process.exit(passed?0:1),0);
}
