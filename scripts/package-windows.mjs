import {spawnSync} from 'node:child_process';
import {mkdir,readFile,writeFile,access,rename} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {nativeEnvironment} from './native-environment.mjs';

const root=dirname(dirname(fileURLToPath(import.meta.url)));
const env=nativeEnvironment(process.env);
for(const key of ['TEMP','TMP','CARGO_HOME','CARGO_TARGET_DIR'])await mkdir(env[key],{recursive:true});
const args=process.argv.slice(2),option=name=>{const index=args.indexOf(name);return index<0?undefined:args[index+1];};
const config=JSON.parse(await readFile(join(root,'src-tauri/tauri.conf.json'),'utf8'));
const exe=option('--exe')??join(env.CARGO_TARGET_DIR,'release','youshengpu.exe');
const output=option('--out')??join(env.CARGO_TARGET_DIR,'release','bundle','nsis',`youshengpu_${config.version}_x64_installer.exe`);
for(const [name,path]of [['exe',exe],['output',output]])if(!/^D:[\\/]/i.test(path)||/["$\r\n\0]/.test(path)||path.split(/[\\/]/).includes('..'))throw new Error(`${name} 必须是 D 盘安全的绝对文件路径`);
if(!/^[A-Za-z0-9._-]+$/.test(config.identifier)||!/^[A-Za-z0-9.+-]+$/.test(config.version)||/["$\\/\r\n\0]/.test(config.productName))throw new Error('安装包元数据含不支持的字符');
await access(exe);await mkdir(dirname(output),{recursive:true});
const tools=join(dirname(env.CARGO_HOME),'windows-bundle-tools');await mkdir(tools,{recursive:true});
const nsis=join(tools,'nsis-3.13');
const digest=async(path,algorithm)=>createHash(algorithm).update(await readFile(path)).digest('hex').toUpperCase();
const expectedExe='6D45D4E8CCF18FE1FDAC9164058F356102A2ECF2';
if(await digest(join(nsis,'NSIS.exe'),'sha1').catch(()=>null)!==expectedExe) {
  // Pinned to tauri-cli-v2.13.0's official NSIS core distribution and checksum.
  const url='https://github.com/tauri-apps/binary-releases/releases/download/nsis-3.13/nsis-3.13.zip';
  const response=await fetch(url);if(!response.ok)throw new Error(`NSIS 核心下载失败：HTTP ${response.status}`);
  const bytes=Buffer.from(await response.arrayBuffer());
  if(bytes.length>20*1024*1024||createHash('sha1').update(bytes).digest('hex').toUpperCase()!=='DB14F8AF2EA346B786C6AE19343F61AAF5E09B8E')throw new Error('NSIS 官方压缩包校验失败，停止打包');
  const archive=join(tools,'nsis-3.13.zip');await writeFile(`${archive}.download`,bytes);await rename(`${archive}.download`,archive);
  const quote=value=>`'${value.replaceAll("'","''")}'`;
  const script=`Expand-Archive -LiteralPath ${quote(archive)} -DestinationPath ${quote(tools)} -Force`;
  const extracted=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{env,windowsHide:true,encoding:'utf8'});
  if(extracted.status!==0)throw new Error(`NSIS 核心解压失败：${extracted.stderr}`);
  if(await digest(join(nsis,'NSIS.exe'),'sha1')!==expectedExe)throw new Error('NSIS 核心执行文件校验失败，停止打包');
}
const compiler=join(nsis,'makensis.exe');
const result=spawnSync(compiler,['/INPUTCHARSET','UTF8','/OUTPUTCHARSET','UTF8','/V3',`/DINPUT_EXE=${resolve(exe)}`,`/DOUTPUT_INSTALLER=${resolve(output)}`,`/DAPP_KEY=${config.identifier}`,`/DPRODUCT_NAME=${config.productName}`,`/DAPP_VERSION=${config.version}`,join(root,'src-tauri/nsis/installer.nsi')],{cwd:root,env,windowsHide:true,encoding:'utf8'});
process.stdout.write(result.stdout??'');process.stderr.write(result.stderr??'');
if(result.status!==0)throw new Error(`NSIS 编译失败（${result.status}）：${result.error?.message??result.stderr}；未交付安装包`);
const report={installer:resolve(output),installerSha256:await digest(output,'sha256'),payload:resolve(exe),payloadSha256:await digest(exe,'sha256'),nsisCoreVersion:'3.13',nsisCoreSha1:expectedExe,nsisCompilerSha256:await digest(compiler,'sha256'),signed:false,requiresInstalledWebView2:true,privateDataDefault:'D:\\有声谱数据\\<Windows SID>\\v1'};
await writeFile(`${output}.json`,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify(report,null,2));
