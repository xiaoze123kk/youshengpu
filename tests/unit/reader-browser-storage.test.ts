import {describe,it,expect} from 'vitest';
import {installReaderBrowserStorage} from '../../scripts/reader-browser-storage.mjs';

describe('reader browser test storage (never native evidence)',()=>{
 it('roundtrips copies, commits atomically and removes staging',async()=>{
  const target:any={};installReaderBrowserStorage(target);
  const invoke=(name:string,args:any)=>target.__TAURI_INTERNALS__.invoke(`plugin:practice-native|storage_${name}`,args);
  expect(target.isTauri).toBe(true);
  await invoke('create_directory',{path:'staging/token'});
  await invoke('write_bytes',{path:'staging/token/original.bin',bytes:[1,2,3]});
  const first=await invoke('read_bytes',{path:'staging/token/original.bin'});new Uint8Array(first)[0]=99;
  expect([...new Uint8Array(await invoke('read_bytes',{path:'staging/token/original.bin'}))]).toEqual([1,2,3]);
  await invoke('commit_directory',{stagingPath:'staging/token',finalPath:'scores/gp-test'});
  expect(await invoke('list_directories',{path:'scores'})).toEqual(['gp-test']);
  expect(await invoke('list_directories',{path:'staging'})).toEqual([]);
  await expect(invoke('read_bytes',{path:'staging/token/original.bin'})).rejects.toThrow('missing');
  await invoke('create_directory',{path:'staging/second'});
  await expect(invoke('commit_directory',{stagingPath:'staging/second',finalPath:'scores/gp-test'})).rejects.toThrow('exists');
  await invoke('remove_directory',{path:'scores/gp-test'});
  expect(await invoke('list_directories',{path:'scores'})).toEqual([]);
 });
 it('fails unknown native commands and missing commits rather than faking success',async()=>{
  const target:any={};installReaderBrowserStorage(target);
  await expect(target.__TAURI_INTERNALS__.invoke('plugin:practice-native|open_source',{})).rejects.toThrow('Unsupported');
  await expect(target.__TAURI_INTERNALS__.invoke('plugin:practice-native|storage_commit_directory',{stagingPath:'missing',finalPath:'scores/new'})).rejects.toThrow('missing');
  expect(target.__readerStorageHarness.kind).toBe('memory storage UI harness; no native persistence evidence');
 });
});
