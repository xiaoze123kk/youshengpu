/** Test-only IPC boundary. Passed directly to Playwright addInitScript, so keep closure-free. */
export function installReaderBrowserStorage(target=globalThis){
 const directories=new Set(['staging','scores']),files=new Map(),calls=[];
 const invoke=async(command,args={})=>{
  calls.push(command);
  const prefix='plugin:practice-native|storage_';
  if(!command.startsWith(prefix))throw new Error(`Unsupported UI harness command: ${command}`);
  switch(command.slice(prefix.length)){
   case 'list_directories':return [...directories].filter(p=>p.startsWith(`${args.path}/`)&&!p.slice(args.path.length+1).includes('/')).map(p=>p.slice(args.path.length+1)).sort();
   case 'create_directory':directories.add(args.path);return;
   case 'write_bytes':files.set(args.path,Uint8Array.from(args.bytes));return;
   case 'read_bytes':{const bytes=files.get(args.path);if(!bytes)throw new Error(`missing file: ${args.path}`);return bytes.slice().buffer;}
   case 'commit_directory':{
    const {stagingPath,finalPath}=args;
    if(!directories.has(stagingPath))throw new Error('missing staging directory');
    if(directories.has(finalPath))throw new Error('final directory exists');
    for(const [key,value] of [...files])if(key.startsWith(`${stagingPath}/`)){files.set(finalPath+key.slice(stagingPath.length),value);files.delete(key);}
    directories.delete(stagingPath);directories.add(finalPath);return;
   }
   case 'remove_directory':
    for(const key of [...files.keys()])if(key.startsWith(`${args.path}/`))files.delete(key);
    for(const key of [...directories])if(key===args.path||key.startsWith(`${args.path}/`))directories.delete(key);
    return;
   default:throw new Error(`Unsupported UI harness command: ${command}`);
  }
 };
 target.isTauri=true;
 target.__TAURI_INTERNALS__={invoke};
 target.__readerStorageHarness={kind:'memory storage UI harness; no native persistence evidence',calls};
}
