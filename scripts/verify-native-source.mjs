import {spawn} from 'node:child_process';
import {mkdir,writeFile,open} from 'node:fs/promises';
import {chromium} from 'playwright';
await mkdir('artifacts/native-b0',{recursive:true});
const output=await open('artifacts/native-b0/windows-process.txt','a');
const child=spawn('D:\\有声谱\\artifacts\\native-b0-cargo\\debug\\youshengpu.exe',[],{
 cwd:process.cwd(),detached:true,windowsHide:true,stdio:['ignore',output.fd,output.fd],
 env:{...process.env,WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=9336 --remote-allow-origins=*',WEBVIEW2_USER_DATA_FOLDER:'D:\\有声谱\\artifacts\\native-b0-main-profile'}
});
child.unref();await output.close();
let browser;
for(let i=0;i<60;i++) {
 try{browser=await chromium.connectOverCDP('http://127.0.0.1:9336');break;}catch{await new Promise(r=>setTimeout(r,250));}
}
if(!browser)throw new Error('native CDP9336 not ready');
const pages=browser.contexts().flatMap(c=>c.pages());
const page=pages.find(p=>/verification\.html/.test(p.url()))||pages[0];
if(!page)throw new Error('trusted main reader not found');
await page.waitForURL(/verification\.html/,{timeout:30000});
await page.waitForFunction(()=>Boolean(window.__TAURI_INTERNALS__));
const operationId='b0_native_source_'+Date.now();
const result=await page.evaluate(args=>window.__TAURI_INTERNALS__.invoke('plugin:practice-native|open_source',{args}),{operationId,targetId:'6PMV0bzp',url:'https://yopu.co/view/6PMV0bzp'});
await writeFile('artifacts/native-b0/native-source-session.json',JSON.stringify({kind:'Windows native source capture B0',pid:child.pid,cdp:'http://127.0.0.1:9336',operationId,targetId:'6PMV0bzp',mainUrl:page.url(),result,userLoginRequired:true},null,2));
console.log(JSON.stringify({pid:child.pid,operationId,result}));
await browser.close();
