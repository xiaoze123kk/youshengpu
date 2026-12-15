import {spawn,spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {PDFDocument} from 'pdf-lib';

const root=process.cwd(),output=path.join(root,'artifacts/web-package');
process.env.PLAYWRIGHT_BROWSERS_PATH=path.join(root,'.cache/ms-playwright');
process.env.TEMP=process.env.TMP=path.join(root,'.cache/test-temp');await mkdir(process.env.TEMP,{recursive:true});
const {chromium,expect}=await import('@playwright/test');
const {version}=JSON.parse(await readFile('package.json','utf8'));
const name=`youshengpu-web-${version}-win-x64`,zip=path.join(output,name+'.zip');
const extracted=await mkdtemp(path.join(output,'解压验证 空格-'));
const quote=value=>`'${value.replaceAll("'","''")}'`;
const script=`$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory(${quote(zip)},${quote(extracted)})`;
const unpack=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,encoding:'utf8'});
if(unpack.status!==0)throw new Error(unpack.stderr);
const packageRoot=path.join(extracted,name),runtime=path.join(packageRoot,'runtime/node.exe');
const env={...process.env,Path:'C:\\Windows\\System32',TEMP:path.join(packageRoot,'.cache/tmp'),TMP:path.join(packageRoot,'.cache/tmp')};
delete env.NODE_PATH;delete env.NODE_OPTIONS;delete env.PLAYWRIGHT_BROWSERS_PATH;
const errors=[],checks=[],logs=[];let server,browser,blocker;
const launch=()=>{const child=spawn(runtime,[path.join(packageRoot,'launch.mjs'),'--no-open'],{cwd:extracted,env,windowsHide:true,stdio:['ignore','pipe','pipe']});child.stdout.on('data',b=>logs.push(b.toString()));child.stderr.on('data',b=>logs.push(b.toString()));return child;};
const stop=async child=>{if(child&&child.exitCode===null){const exited=new Promise(resolve=>child.once('exit',resolve));child.kill();await exited;}};
const base='http://127.0.0.1:5273';
async function started(){await expect.poll(async()=>fetch(base+'/api/local-status').then(r=>r.json()).catch(()=>null),{timeout:30000}).toEqual({app:'youshengpu-web',version});}
try{
 assert.equal(spawnSync(runtime,['--version'],{encoding:'utf8',env}).stdout.trim(),'v24.21.0');
 assert.deepEqual(JSON.parse(await readFile(path.join(packageRoot,'dist/local-library/index.json'),'utf8')),[]);
 checks.push('ZIP完整解压到含中文和空格的独立目录；内置Node可运行；不含私有曲谱索引');
 server=launch();await started();
 const duplicate=launch();await new Promise(resolve=>duplicate.once('exit',resolve));assert.equal(duplicate.exitCode,0);
 checks.push('移除开发工具PATH后从独立目录启动；重复启动复用固定5273端口');
 const response=await fetch(base);assert.equal(response.headers.get('cross-origin-embedder-policy'),'require-corp');
 browser=await chromium.launch({headless:true,args:['--mute-audio']});
 const context=await browser.newContext({viewport:{width:1440,height:960}}),page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));await page.goto(base);
 await expect(page.getByText('还没有本地曲谱',{exact:true})).toBeVisible({timeout:60000});
 await page.getByLabel('导入本地曲谱文件').setInputFiles(path.join(packageRoot,'dist/samples/afternoon.gp'));
 await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:60000});
 await expect(page.locator('.reader-view')).toHaveAttribute('data-reader-preparing','false');
 await page.getByRole('button',{name:'播放',exact:true}).click();
 const data=()=>page.locator('.practice-diagnostics pre').evaluate(node=>JSON.parse(node.textContent));
 await expect.poll(async()=>(await data()).state.position.milliseconds,{timeout:30000}).toBeGreaterThan(300);
 await page.getByRole('button',{name:'暂停',exact:true}).click();
 await page.screenshot({path:path.join(output,'packaged-reader.png')});
 checks.push('正式构建空曲库；真实GP导入、SQLite持久化、谱面排版和播放器进度');
 await page.getByRole('navigation',{name:'主导航'}).getByRole('button',{name:'导入导出曲谱',exact:true}).click();
 await expect(page.getByRole('button',{name:'导出全部（1 首）',exact:true})).toBeEnabled();
 for(const format of ['original','pdf']){
  if(format==='pdf')await page.getByRole('radio',{name:'PDF',exact:true}).check();
  const pending=page.waitForEvent('download',{timeout:60000});await page.getByRole('button',{name:'导出全部（1 首）',exact:true}).click();
  const download=await pending,file=path.join(output,'packaged-'+format+(format==='pdf'?'.pdf':'.gp'));await download.saveAs(file);
  if(format==='pdf'){const pdf=await PDFDocument.load(await readFile(file));assert(pdf.getPageCount()>0);}else assert.deepEqual(await readFile(file),await readFile(path.join(packageRoot,'dist/samples/afternoon.gp')));
 }
 checks.push('原始文件逐字节导出、完整PDF生成并可解析');
 // Real packaged Chromium, without opening a visible login window or using credentials.
 const source=await fetch(base+'/api/source-import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({operationId:'package-smoke',sourceId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'})});
 const {ticket}=await source.json();assert(ticket);
 await expect.poll(async()=>{const state=await (await fetch(base+'/api/source-import/'+ticket)).json();return state.status==='pending'?(state.notice!=='正在读取有谱么曲谱…'?state.notice:null):state;},{timeout:45000}).not.toBeNull();
 const sourceState=await (await fetch(base+'/api/source-import/'+ticket)).json();
 assert.notEqual(sourceState.status,'failed',JSON.stringify(sourceState));
 await fetch(base+'/api/source-import/'+ticket,{method:'DELETE'});
 checks.push({packagedSourceBrowser:sourceState,scope:'真实内置Chromium读取来源页；未测试账号登录或受限完整曲谱'});
 await stop(server);server=launch();await started();await page.reload();
 await expect(page.getByRole('button',{name:'打开曲谱：午后散步',exact:true})).toBeVisible({timeout:60000});
 await page.getByRole('button',{name:'打开曲谱：午后散步',exact:true}).click();await expect(page.getByRole('button',{name:'播放',exact:true})).toBeEnabled({timeout:60000});
 checks.push('服务停止重启、刷新后SQLite曲库恢复并可重新打开');
 await stop(server);server=null;
 blocker=createServer((req,res)=>res.end('{}'));await new Promise(resolve=>blocker.listen(5273,'127.0.0.1',resolve));
 const conflict=launch();await new Promise(resolve=>conflict.once('exit',resolve));assert.equal(conflict.exitCode,1);
 checks.push('端口被其他服务占用时明确失败，不切换曲库地址');
 assert.deepEqual(errors,[]);
 await writeFile(path.join(output,'verification.json'),JSON.stringify({passed:true,packageRoot,checks,errors,viewport:{width:1440,height:960},zoom:'100% only; no layout changes',browser:'headless Chromium',automaticDefaultBrowserOpeningTested:false},null,2));
 console.log(JSON.stringify({passed:true,checks,errors},null,2));
}catch(error){await writeFile(path.join(output,'verification-failure.json'),JSON.stringify({error:error.stack,checks,errors,logs},null,2));throw error;}
finally{await browser?.close();await stop(server);if(blocker)await new Promise(resolve=>blocker.close(resolve));await writeFile(path.join(output,'launcher.log'),logs.join(''));}
