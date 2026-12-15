import {spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile,cp,access,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'vite';

const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const {version}=JSON.parse(await readFile(path.join(root,'package.json'),'utf8'));
if(process.platform!=='win32'||process.arch!=='x64')throw new Error('当前打包脚本面向 Windows x64 上运行的 Web 本机包');
const name=`youshengpu-web-${version}-win-x64`;
const directory=path.join(root,'artifacts/web-package',name);
const cache=path.join(root,'.cache/web-package');
await mkdir(cache,{recursive:true});
const environment={...process.env,TEMP:cache,TMP:cache,npm_config_cache:path.join(root,'.cache/npm')};
const shellQuote=value=>`'${value.replaceAll("'","''")}'`;
function powershell(script){const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from("$ErrorActionPreference='Stop'; $ProgressPreference='SilentlyContinue'; "+script,'utf16le').toString('base64')],{cwd:root,env:environment,windowsHide:true,encoding:'utf8'});if(result.status!==0)throw new Error(result.stderr||result.error?.message||'打包失败');}
async function get(url){const response=await fetch(url,{signal:AbortSignal.timeout(180000)});if(!response.ok)throw new Error(`下载失败 ${response.status}: ${url}`);return Buffer.from(await response.arrayBuffer());}
const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
await access(directory).then(()=>{throw new Error(`输出目录已存在，请先换名保留旧包：${directory}`);},()=>{});
await mkdir(directory,{recursive:true});
// Only official Node.js redistributables; verify the archive against the upstream SHA-256 list.
const nodeVersion='24.21.0',nodeArchive=`node-v${nodeVersion}-win-x64.zip`;
const base=`https://nodejs.org/dist/v${nodeVersion}/`;
const checksums=(await get(base+'SHASUMS256.txt')).toString('utf8');
const expected=checksums.split(/\r?\n/).find(line=>line.endsWith('  '+nodeArchive))?.split(/\s+/)[0];
if(!expected)throw new Error('Node.js 官方校验清单中未找到运行环境');
const archive=path.join(cache,nodeArchive);
let bytes=await readFile(archive).catch(()=>null);
if(!bytes||sha256(bytes)!==expected){bytes=await get(base+nodeArchive);if(sha256(bytes)!==expected)throw new Error('Node.js 运行环境 SHA-256 校验失败');await writeFile(archive,bytes);}
const extracted=path.join(cache,`node-v${nodeVersion}-win-x64`);
try{await access(path.join(extracted,'node.exe'));}catch{powershell(`Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory(${shellQuote(archive)},${shellQuote(cache)})`);}
await mkdir(path.join(directory,'runtime'),{recursive:true});
await cp(path.join(extracted,'node.exe'),path.join(directory,'runtime/node.exe'));
await cp(path.join(extracted,'LICENSE'),path.join(directory,'runtime/LICENSE'));
// npm run package:web runs the normal production build through prepackage:web.
const index=JSON.parse(await readFile(path.join(root,'dist/local-library/index.json'),'utf8'));
if(index.length)throw new Error('检测到私有曲谱索引，停止打包；请先运行 npm run build');
await cp(path.join(root,'dist'),path.join(directory,'dist'),{recursive:true});
await build({configFile:false,build:{ssr:path.join(root,'src/server/local-web-server.ts'),outDir:directory,emptyOutDir:false,rollupOptions:{external:id=>id.startsWith('node:')||id==='playwright',output:{entryFileNames:'server.mjs'}}}});
for(const dependency of ['playwright','playwright-core'])await cp(path.join(root,'node_modules',dependency),path.join(directory,'node_modules',dependency),{recursive:true});
const browsers=JSON.parse(await readFile(path.join(root,'node_modules/playwright-core/browsers.json'),'utf8'));
const revision=browsers.browsers.find(item=>item.name==='chromium').revision;
const browserFolder=`chromium-${revision}`;
await cp(path.join(root,'.cache/ms-playwright',browserFolder),path.join(directory,'.cache/ms-playwright',browserFolder),{recursive:true});
await mkdir(path.join(directory,'src-tauri'),{recursive:true});
await cp(path.join(root,'src-tauri/source-capture.js'),path.join(directory,'src-tauri/source-capture.js'));
await cp(path.join(root,'scripts/web-launcher.mjs'),path.join(directory,'launch.mjs'));
await writeFile(path.join(directory,'package.json'),JSON.stringify({name:'youshengpu-web-local',version,type:'module',private:true},null,2));
await writeFile(path.join(directory,'启动有声谱.cmd'),'@echo off\r\nchcp 65001 >nul\r\ncd /d "%~dp0"\r\n"%~dp0runtime\\node.exe" "%~dp0launch.mjs"\r\nif errorlevel 1 pause\r\n');
await writeFile(path.join(directory,'使用说明.txt'),`有声谱 Web 本机版 ${version}\r\n\r\n适用：Windows 10/11，64 位；在 Chrome 或 Edge 浏览器中使用。\r\n无需安装 Node.js、npm 或开发工具，也不是 Windows 原生应用。\r\n\r\n1. 先将 ZIP 完整解压到自己选择的文件夹，不要在压缩包内直接运行。\r\n2. 双击“启动有声谱.cmd”，浏览器会自动打开 http://127.0.0.1:5273/ 。\r\n3. 保持启动窗口运行，导入自己的 Guitar Pro 文件或有谱么曲谱开始练习。\r\n4. 关闭启动窗口或按 Ctrl+C 停止服务，下次仍双击相同文件启动。\r\n\r\n数据保存：曲库和练琴统计保存在当前浏览器当前站点中，不在解压目录。\r\n请始终使用 http://127.0.0.1:5273/ 和同一浏览器配置；清理网站数据会删除曲库。\r\n建议保留原始曲谱或导出原文件备份；导出不包含分类、标签及练琴统计。\r\n\r\n有谱么导入需要联网；如需登录，按页面提示在独立来源窗口自行登录。\r\n来源登录资料保存在本包 .cache/web-source-profile 中，请勿将使用过的目录直接转发给他人。\r\n本包不含曲库、账号、私有曲谱。PDF 可导出，不支持导入 PDF 或图片识谱。\r\n\r\n如果浏览器没有自动打开，请手动输入上述地址。\r\n如果提示 5273 端口占用，请关闭占用程序后重试。\r\n本服务只监听本机，不支持其他电脑或手机通过局域网访问。\r\n`,{encoding:'utf8'});
const manifest={name,version,node:{version:nodeVersion,archive:nodeArchive,sha256:expected},playwright:JSON.parse(await readFile(path.join(root,'node_modules/playwright/package.json'),'utf8')).version,chromiumRevision:revision,commit:spawnSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim(),privateScoresIncluded:false};
await writeFile(path.join(directory,'build-info.json'),JSON.stringify(manifest,null,2)+'\n');
const zip=path.join(root,'artifacts/web-package',name+'.zip');
powershell(`Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::CreateFromDirectory(${shellQuote(directory)},${shellQuote(zip+'.partial')},[System.IO.Compression.CompressionLevel]::Optimal,$true)`);
await rename(zip+'.partial',zip);
const digest=sha256(await readFile(zip));await writeFile(zip+'.sha256',digest+'  '+path.basename(zip)+'\n');
console.log(JSON.stringify({zip,sha256:digest,...manifest},null,2));
