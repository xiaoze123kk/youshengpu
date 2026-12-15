import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {mkdir,readFile} from 'node:fs/promises';
import {spawn} from 'node:child_process';

const root=dirname(fileURLToPath(import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH=join(root,'.cache/ms-playwright');
process.env.TEMP=process.env.TMP=join(root,'.cache/tmp');
await mkdir(process.env.TEMP,{recursive:true});
const {version}=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const url='http://127.0.0.1:5273/';
const open=()=>{
 if(process.argv.includes('--no-open'))return;
 const child=spawn('cmd.exe',['/d','/c','start','',url],{windowsHide:true,stdio:'ignore'});
 child.on('error',()=>console.log(`请在浏览器打开 ${url}`));child.unref();
};
try{
 const existing=await fetch(url+'api/local-status',{signal:AbortSignal.timeout(1200)}).then(r=>r.json()).catch(()=>null);
 if(existing?.app==='youshengpu-web'){
  console.log(`有声谱已经启动：${url}`);open();
 }else{
  const {createLocalWebServer}=await import('./server.mjs');
  const server=createLocalWebServer({root,version});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(5273,'127.0.0.1',resolve);});
  console.log(`有声谱 Web 版 ${version}\n\n浏览器地址：${url}\n请保持此窗口运行。停止服务请按 Ctrl+C，或关闭此窗口。\n下次仍双击“启动有声谱.cmd”，使用同一浏览器即可找回曲库。`);
  open();
  const stop=()=>server.close(()=>process.exit(0));
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
 }
}catch(error){
 console.error(error?.code==='EADDRINUSE'?'启动失败：5273 端口被其他程序占用。请关闭占用程序后重试，不要更换地址以免看不到原曲库。':`启动失败：${error.message}`);
 process.exitCode=1;
}
