import {invoke} from '@tauri-apps/api/core';
import type {AtomicStorageGateway} from '../core/contracts';

/** All paths are checked again by the native main-window-only private storage boundary. */
export function createAtomicStorageGateway(native:typeof invoke=invoke):AtomicStorageGateway {
  const call=<T>(command:string,args:Record<string,unknown>)=>native<T>(`plugin:practice-native|storage_${command}`,args);
  return {
    listDirectories:path=>call<string[]>('list_directories',{path}),
    async readBytes(path) {return new Uint8Array(await call<ArrayBuffer>('read_bytes',{path}));},
    writeBytes:(path,bytes)=>call<void>('write_bytes',{path,bytes:Array.from(bytes)}),
    createDirectory:path=>call<void>('create_directory',{path}),
    commitDirectory:(stagingPath,finalPath)=>call<void>('commit_directory',{stagingPath,finalPath}),
    removeDirectory:path=>call<void>('remove_directory',{path}),
  };
}
