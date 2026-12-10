import {spawn} from 'node:child_process';
import {mkdir,open,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import path from 'node:path';
const executable=process.argv[2]||path.resolve('artifacts/native-b0-cargo/debug/youshengpu-b1.exe');
const port=Number(process.env.WINDOWS_TEST_CDP_PORT||9337),root=path.resolve('artifacts/b1/windows-native');
await mkdir(root,{recursive:true});
const output=await open(path.join(root,'process.txt'),'a');
const profile=process.env.WEBVIEW2_USER_DATA_FOLDER||path.resolve('artifacts/native-b0-main-profile');
const data=process.env.YOUSHENGPU_DATA_DIR||path.resolve('artifacts/b1/windows-data');
const child=spawn(executable,[],{cwd:process.cwd(),detached:true,windowsHide:true,stdio:['ignore',output.fd,output.fd],env:{...process.env,
 WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:`--remote-debugging-port=${port} --remote-allow-origins=*`,WEBVIEW2_USER_DATA_FOLDER:profile,YOUSHENGPU_DATA_DIR:data,
 TEMP:path.resolve('.cache/tmp'),TMP:path.resolve('.cache/tmp'),
}});child.unref();await output.close();
let browser;
for(let attempt=0;attempt<80;attempt++){try{browser=await chromium.connectOverCDP(`http://127.0.0.1:${port}`);break;}catch{await new Promise(resolve=>setTimeout(resolve,250));}}
if(!browser)throw new Error('独立 Windows 测试程序 CDP 未启动');
let page;
for(let attempt=0;attempt<80;attempt++){page=browser.contexts().flatMap(context=>context.pages()).find(page=>/verification\.html|practice\.html/.test(page.url()));if(page)break;await new Promise(resolve=>setTimeout(resolve,250));}
if(!page)throw new Error('未找到受信主窗口');
await page.goto('http://127.0.0.1:5173/practice.html');await page.getByRole('heading',{name:'我的练习室'}).waitFor();
const result={pid:child.pid,executable,cdp:`http://127.0.0.1:${port}`,profile,data,url:page.url(),native:await page.evaluate(()=>Boolean(window.__TAURI_INTERNALS__))};
await writeFile(path.join(root,'session.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));process.exit(0);
