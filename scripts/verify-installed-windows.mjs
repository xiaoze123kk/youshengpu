import {chromium} from 'playwright';
import {spawn,spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {openSync,closeSync} from 'node:fs';
import {dirname,join,resolve,basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {nativeEnvironment} from './native-environment.mjs';

// Deliberately no imports from src or development services. Player assertions use
// the installed page's public DOM/diagnostics; only documented native IPC is used
// for app-directory/title inspection and opening an owned source window to close.
const root=dirname(dirname(fileURLToPath(import.meta.url))),args=process.argv.slice(2);
const option=name=>{const index=args.indexOf(name);return index<0?undefined:args[index+1];};
const required=name=>{const value=option(name);assert(value,`Missing ${name}`);return value;};
function onD(path){assert(/^D:[\\/]/i.test(path)&&!path.split(/[\\/]/).includes('..'),`D absolute path required: ${path}`);return resolve(path);}
const installer=onD(required('--installer')),gp=onD(required('--gp')),sourcePackage=onD(required('--source-package'));
const output=onD(option('--output')??join(String.raw`D:\有声谱\artifacts`,`b4-installed-${Date.now()}`));
const installDir=String.raw`D:\Apps\有声谱`,installedExe=join(installDir,'youshengpu.exe');
const runRoot=join(String.raw`D:\youshengpu-test`,'installed-e2e',randomUUID()),dataRoot=join(runRoot,'data'),profile=join(runRoot,'webview-profile');
const endpoint='http://127.0.0.1:9340',formalUrl='https://tauri.localhost/index.html';
const env={...nativeEnvironment(process.env),YOUSHENGPU_HEADLESS_TEST:'1',YOUSHENGPU_DATA_DIR:dataRoot,WEBVIEW2_USER_DATA_FOLDER:profile,
 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=9340 --proxy-server=http://127.0.0.1:9 --proxy-bypass-list=tauri.localhost;ipc.localhost;<-loopback>'};
for(const path of [output,runRoot,profile,env.TEMP,env.TMP])await mkdir(path,{recursive:true});
const report={kind:'installed Windows release basic E2E',installer,installedExe,installDir,dataRoot,profile,endpoint,formalUrl,startedAt:new Date().toISOString(),passed:false,tenMinutePlaybackVerified:false,tenMinutePlaybackStatus:'user-cancelled/not-required',steps:[],blockedRequests:[],pageErrors:[]};
const mark=(name,data={})=>{report.steps.push({name,...data});console.log(JSON.stringify({phase:name,...data}));};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hash=async path=>createHash('sha256').update(await readFile(path)).digest('hex').toUpperCase();
function powershell(script) {
 const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env,windowsHide:true,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr||result.stdout);return result.stdout.trim();
}
const quote=value=>`'${value.replaceAll("'","''")}'`;
function processInfo() {
 const result=powershell(`ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process -Filter "Name='youshengpu.exe'" | Where-Object {[string]::Equals($_.ExecutablePath,${quote(installedExe)},[StringComparison]::OrdinalIgnoreCase)} | Select-Object ProcessId,ExecutablePath) -Compress`);
 return result?JSON.parse(result):[];
}
async function diagnostics(page){return JSON.parse(await page.locator('.practice-diagnostics pre').textContent());}
async function ready(page,expected) {
 await page.waitForFunction(expected=>{
  const node=document.querySelector('.practice-diagnostics pre');if(!node)return false;const d=JSON.parse(node.textContent);
  if(!d.importing||d.importing.operationId===expected.previousOperationId)return false;
  if(['failed','cancelled'].includes(d.importing.phase))return true;
  return d.importing.phase==='ready'&&d.document?.originalName===expected.originalName&&d.document?.id===expected.documentId&&d.state.ready&&d.state.sessionId!==expected.previousSessionId&&d.reader?.pageInfo?.pageCount>0&&!d.reader.pageInfo.preparing;
 },expected,{timeout:90000});
 const current=await diagnostics(page);assert.equal(current.importing.phase,'ready',current.importing.error??`Import ${current.importing.phase}`);
 assert.equal(await page.locator('[role=alert]').count(),0,await page.locator('[role=alert]').allTextContents());
}
let owned=null,browser=null,page=null,phase='startup';
async function start() {
 assert.equal((await fetch(`${endpoint}/json/version`).then(()=>true,()=>false)),false,'CDP 9340 is already occupied; refusing to reuse another app');
 const stdout=openSync(join(output,`app-${report.steps.length}.stdout.log`),'a'),stderr=openSync(join(output,`app-${report.steps.length}.stderr.log`),'a');
 const child=spawn(installedExe,[],{env,windowsHide:true,detached:true,stdio:['ignore',stdout,stderr]});closeSync(stdout);closeSync(stderr);
 const exited=new Promise(resolve=>child.once('exit',(code,signal)=>resolve({code,signal})));child.once('error',error=>{report.launchError=error.message;});owned={child,exited};
 for(let i=0;i<150;i++){assert(child.exitCode===null,`Installed app exited before CDP: ${child.exitCode}`);if(await fetch(`${endpoint}/json/version`).then(r=>r.ok,()=>false))break;await sleep(200);}
 browser=await chromium.connectOverCDP(endpoint);const context=browser.contexts()[0];assert(context,'Installed WebView context missing');
 await context.route('**/*',route=>{
  const url=new URL(route.request().url());
  if((url.protocol==='https:'&&['tauri.localhost','ipc.localhost'].includes(url.hostname))||['ipc:','blob:','data:','about:'].includes(url.protocol))return route.continue();
  report.blockedRequests.push({phase,origin:url.origin,path:url.pathname});return route.abort('blockedbyclient');
 });
 await context.addInitScript(()=>{
  window.__installedSynthAnalysers=[];const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(destination,...args){
   if(destination instanceof AudioDestinationNode){const analyser=this.context.createAnalyser();analyser.fftSize=2048;connect.call(this,analyser);connect.call(analyser,destination);window.__installedSynthAnalysers.push(analyser);return destination;}
   return connect.call(this,destination,...args);
  };
 });
 page=context.pages().find(candidate=>new URL(candidate.url()).hostname==='tauri.localhost');
 assert(page,'Binary did not open its embedded tauri.localhost entry; development URL is forbidden');
 assert.equal(new URL(page.url()).protocol,'https:');assert(['/','/index.html'].includes(new URL(page.url()).pathname),'Installed app opened a non-production page');
 page.on('pageerror',error=>report.pageErrors.push({phase,message:error.message}));
 await page.goto(formalUrl);await page.locator('.practice-diagnostics pre').waitFor({state:'attached',timeout:30000});
 const directories=await page.evaluate(async()=>{const result={};for(const id of [13,14,15,16,17])result[id]=await window.__TAURI_INTERNALS__.invoke('plugin:path|resolve_directory',{directory:id});return result;});
 for(const path of Object.values(directories))assert(/^D:[\\/]/i.test(path),'An app private directory fell back to C');
 assert.equal(resolve(directories[14]),resolve(dataRoot),'Data override was not used');
 owned.mainTitle=await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('plugin:window|title',{label:'main'}));
 const browsers=powershell(`ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object {$_.CommandLine -like ${quote(`*${profile}*`)}} | ForEach-Object {if($_.CommandLine -match '--user-data-dir=(?:"([^\"]+)"|([^ ]+))') {@{pid=$_.ProcessId;userDataDir=if($Matches[1]){$Matches[1]}else{$Matches[2]}}}}) -Compress`);
 const browserProfiles=browsers?JSON.parse(browsers):[];assert(browserProfiles.length>0,'Actual WebView user-data-dir was not found');for(const item of browserProfiles)assert(resolve(item.userDataDir).toLowerCase().startsWith(resolve(profile).toLowerCase()),'WebView profile escaped test D directory');
 mark('installed-app-started',{pid:child.pid,url:page.url(),directories,browserProfiles});return {child,context};
}
async function rms() {
 return page.evaluate(async()=>{let peak=0;for(let i=0;i<60;i++){for(const analyser of window.__installedSynthAnalysers??[]){if(analyser.context.state!=='running')continue;const values=new Float32Array(analyser.fftSize);analyser.getFloatTimeDomainData(values);peak=Math.max(peak,Math.sqrt(values.reduce((sum,value)=>sum+value*value,0)/values.length));}await new Promise(resolve=>setTimeout(resolve,50));}return peak;});
}
async function pause() {
 if(await page.getByRole('button',{name:'暂停',exact:true}).count())await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.waitForFunction(()=>!JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.playing);await sleep(300);
 const before=await diagnostics(page);await sleep(500);const after=await diagnostics(page);assert(Math.abs(after.state.position.playbackTick-before.state.position.playbackTick)<20,'Paused tick keeps advancing');
}
async function exercise(path,kind) {
 phase=`import-${kind}`;const previous=await diagnostics(page),expected={previousOperationId:previous.importing?.operationId??null,previousSessionId:previous.state.sessionId,originalName:basename(path),documentId:`${kind==='source'?'yp':'gp'}-${(await hash(path)).toLowerCase()}`};
 await page.getByLabel('导入本地曲谱文件',{exact:true}).setInputFiles(path);await ready(page,expected);
 const initial=await diagnostics(page);assert(initial.document,'Imported document missing');
 const original=join(dataRoot,'library','scores',initial.document.id,'original.bin');assert.equal(await hash(original),await hash(path),'Saved original bytes were modified');
 assert(initial.reader.layout.systems.length>0&&initial.reader.layout.fragmentsCount>0);assert(await page.locator('.reader-paper svg').count()>0);
 if(kind==='source'){assert.equal(initial.reader.modelBarIndices.length,Number(option('--source-bars')??99),'Source is not the expected complete score');assert(initial.reader.pageInfo.pageCount>1);}
 if(await page.getByRole('button',{name:'下一页',exact:true}).isEnabled()){const previous=initial.reader.pageInfo.visiblePages;await page.getByRole('button',{name:'下一页',exact:true}).click();await page.waitForFunction(previous=>JSON.stringify(JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).reader.pageInfo.visiblePages)!==JSON.stringify(previous),previous);}
 phase=`play-${kind}`;await page.getByRole('button',{name:'播放',exact:true}).click();await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.milliseconds>800,null,{timeout:15000});
 const peak=await rms();assert(peak>0.00001,'Actual synthesized PCM sample is empty');await pause();
 await page.getByLabel('播放速度',{exact:true}).selectOption('1.5');await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.speed===1.5);
 const state=await diagnostics(page),target=Math.floor(state.state.position.duration*.37);
 await page.getByLabel('播放进度',{exact:true}).evaluate((input,target)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,String(target));input.dispatchEvent(new Event('input',{bubbles:true}));},target);
 await page.waitForFunction(target=>Math.abs(JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.milliseconds-target)<250,target);
 const located=await diagnostics(page);await page.getByRole('button',{name:'播放',exact:true}).click();await page.waitForFunction(tick=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).state.position.playbackTick>tick+200,located.state.position.playbackTick,{timeout:15000});await pause();
 await page.screenshot({path:join(output,`${kind}-installed.png`)});mark(`import-save-read-play-${kind}`,{id:initial.document.id,name:basename(path),originalHash:await hash(path),bars:initial.reader.modelBarIndices.length,pages:initial.reader.pageInfo.pageCount,actualSynthesizedRms:peak,speed:1.5,seekMilliseconds:target});return initial.document.id;
}
async function normalClose() {
 const title=owned.mainTitle??await page.evaluate(()=>window.__TAURI_INTERNALS__.invoke('plugin:window|title',{label:'main'}));
 const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-File',join(root,'scripts/close-owned-window.ps1'),'-ProcessId',String(owned.child.pid),'-ExpectedExe',installedExe,'-WindowTitle',title],{env,windowsHide:true,encoding:'utf8'});
 assert.equal(result.status,0,result.stderr||result.stdout);const closed=JSON.parse(result.stdout.trim());
 const exit=await Promise.race([owned.exited,sleep(15000).then(()=>{throw new Error('Normal WM_CLOSE did not exit the app/source windows');})]);assert.equal(exit.code,0,'Normal application exit was not clean');
 await browser.close().catch(()=>{});browser=null;page=null;
 const recycleStarted=Date.now();let recycled=false;
 while(Date.now()-recycleStarted<30000){
  const cdpAlive=await fetch(`${endpoint}/json/version`,{signal:AbortSignal.timeout(1000)}).then(response=>response.ok,()=>false);
  if(!cdpAlive){const remaining=JSON.parse(powershell(`ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object {$_.CommandLine -like ${quote(`*${profile}*`)}} | Select-Object ProcessId) -Compress`));if(remaining.length===0){recycled=true;break;}}
  await sleep(200);
 }
 assert(recycled,'Owned WebView profile/CDP did not recycle after normal app exit; refusing to reuse its port');
 owned=null;mark('normal-close',{...closed,exit,webViewRecycleMilliseconds:Date.now()-recycleStarted});
}
try {
 for(const file of [installer,gp,sourcePackage])await access(file);
 assert.equal(processInfo().length,0,'An installed app is already active; do not replace or close somebody else’s session');
 const manifest=JSON.parse(await readFile(`${installer}.json`,'utf8'));assert.equal(await hash(installer),manifest.installerSha256.toUpperCase(),'Installer differs from its build manifest');
 mark('install-start');const installed=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(`$p=Start-Process -FilePath ${quote(installer)} -ArgumentList @('/S',${quote(`/D=${installDir}`)}) -WindowStyle Hidden -Wait -PassThru;exit $p.ExitCode`,'utf16le').toString('base64')],{env,windowsHide:true,encoding:'utf8'});assert.equal(installed.status,0,installed.stderr||installed.stdout);
 assert.equal(await hash(installedExe),manifest.payloadSha256.toUpperCase(),'Installed executable differs from release payload');mark('install-hash-verified',{payloadSha256:manifest.payloadSha256});
 await start();await page.waitForFunction(()=>JSON.parse(document.querySelector('.practice-diagnostics pre').textContent).library.length===0);await exercise(gp,'gp');const savedId=await exercise(sourcePackage,'source');
 const unexpected=report.blockedRequests.filter(item=>item.phase!=='source-window-close');assert.equal(unexpected.length,0,'The packaged app attempted an external or development-server request');
 phase='source-window-close';const beforePages=browser.contexts().flatMap(context=>context.pages()).length;
 await page.evaluate(operationId=>window.__TAURI_INTERNALS__.invoke('plugin:practice-native|open_source',{args:{operationId,targetId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'}}),`installed_close_${randomUUID()}`);
 for(let i=0;i<50&&browser.contexts().flatMap(context=>context.pages()).length<=beforePages;i++)await sleep(100);
 assert(browser.contexts().flatMap(context=>context.pages()).length>beforePages,'Owned source window did not open');mark('owned-source-window-opened',{externalNetworkBlocked:true});
 await normalClose();phase='offline-restart';await start();await page.getByLabel('本机已保存曲谱',{exact:true}).selectOption(savedId);const beforeReopen=await diagnostics(page);await page.getByRole('button',{name:'打开曲谱',exact:true}).click();await ready(page,{previousOperationId:beforeReopen.importing?.operationId??null,previousSessionId:beforeReopen.state.sessionId,originalName:basename(sourcePackage),documentId:savedId});
 const reopened=await diagnostics(page);assert.equal(reopened.document.id,savedId);assert.equal(reopened.reader.modelBarIndices.length,Number(option('--source-bars')??99));assert.equal(reopened.state.playing,false);assert(reopened.reader.pageInfo.pageCount>1);
 assert.equal(report.blockedRequests.filter(item=>item.phase!=='source-window-close').length,0,'Offline restart attempted an external or development-server request');
 mark('offline-reopen-saved',{id:savedId,bars:reopened.reader.modelBarIndices.length,pid:owned.child.pid});
 await page.screenshot({path:join(output,'offline-reopened.png')});await normalClose();report.passed=true;report.leftRunning=null;
} catch(error) {
 report.error=error instanceof Error?error.stack:String(error);if(page)await page.screenshot({path:join(output,'failure.png')}).catch(()=>{});
 if(owned&&(page||owned.mainTitle))await normalClose().catch(closeError=>{report.cleanupError=String(closeError);});if(owned)report.cleanupRemainingPid=owned.child.pid;process.exitCode=1;
} finally {
 if(browser)await browser.close().catch(()=>{});
 report.finishedAt=new Date().toISOString();await writeFile(join(output,'installed-windows-basic.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,report:join(output,'installed-windows-basic.json'),leftRunning:report.leftRunning??null,error:report.error??null}));
 if(owned)owned.child.unref();
}
