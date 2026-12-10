import { isTauri,invoke } from '@tauri-apps/api/core';

export interface PickedScore { name:string; bytes:Uint8Array; }
const extensions=['gp3','gp4','gp5','gpx','gp','json'];
const maxSize=20*1024*1024;

export async function pickScore():Promise<PickedScore|null> {
  if(isTauri()) {
    const {open}=await import('@tauri-apps/plugin-dialog');
    const {readFile}=await import('@tauri-apps/plugin-fs');
    const path=await open({multiple:false,directory:false,filters:[{name:'Guitar Pro / 有谱么数据包',extensions}]});
    if(!path)return null;
    let name:string;
    if(path.startsWith('content://')) {
      const metadata=await invoke<{displayName:unknown;size:unknown}>('plugin:practice-native|selected_file_info',{uri:path});
      if(!metadata||typeof metadata.displayName!=='string'||!metadata.displayName.trim())throw new Error('无法读取所选文件名，请重新选择文件');
      if(metadata.size!==null&&(typeof metadata.size!=='number'||!Number.isSafeInteger(metadata.size)||metadata.size<0))throw new Error('所选文件大小信息无效');
      if(typeof metadata.size==='number'&&metadata.size>maxSize)throw new Error('验证阶段文件上限为 20 MB');
      name=metadata.displayName;
    } else name=path.split(/[\\/]/).pop()!;
    const bytes=await readFile(path);
    if(bytes.length>maxSize)throw new Error('验证阶段文件上限为 20 MB');
    return {name,bytes};
  }
  return new Promise((resolve,reject)=>{
    const input=document.createElement('input');
    input.type='file';input.accept=extensions.map(x=>`.${x}`).join(',');
    input.style.display='none';document.body.append(input);
    const clean=()=>input.remove();
    input.addEventListener('cancel',()=>{clean();resolve(null);},{once:true});
    input.addEventListener('change',async()=>{
      try {
        const file=input.files?.[0];
        if(!file){resolve(null);return;}
        if(file.size>maxSize)throw new Error('验证阶段文件上限为 20 MB');
        resolve({name:file.name,bytes:new Uint8Array(await file.arrayBuffer())});
      }catch(error){reject(error);}finally{clean();}
    },{once:true});
    input.click();
  });
}
