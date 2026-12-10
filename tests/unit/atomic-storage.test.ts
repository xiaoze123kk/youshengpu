import {expect,it,vi} from 'vitest';
vi.mock('@tauri-apps/api/core',()=>({invoke:vi.fn()}));
import {invoke} from '@tauri-apps/api/core';
import {createAtomicStorageGateway} from '../../src/platform/atomic-storage';
it('私有存储IPC保留二进制字节和相对路径，写入使用独立字节副本',async()=>{
 const call=vi.fn(async(command:string)=>command.endsWith('list_directories')?['gp-record']:command.endsWith('read_bytes')?Uint8Array.of(0,255,128).buffer:undefined);
 const gateway=createAtomicStorageGateway(call as typeof invoke);
 expect(await gateway.listDirectories('scores')).toEqual(['gp-record']);expect(await gateway.readBytes('scores/id/original.bin')).toEqual(Uint8Array.of(0,255,128));
 const bytes=Uint8Array.of(0,255);await gateway.writeBytes('staging/op/original.bin',bytes);bytes[0]=8;
 await gateway.createDirectory('staging/op');await gateway.commitDirectory('staging/op','scores/id');await gateway.removeDirectory('staging/op');
 expect(call.mock.calls).toEqual([
  ['plugin:practice-native|storage_list_directories',{path:'scores'}],['plugin:practice-native|storage_read_bytes',{path:'scores/id/original.bin'}],
  ['plugin:practice-native|storage_write_bytes',{path:'staging/op/original.bin',bytes:[0,255]}],['plugin:practice-native|storage_create_directory',{path:'staging/op'}],
  ['plugin:practice-native|storage_commit_directory',{stagingPath:'staging/op',finalPath:'scores/id'}],['plugin:practice-native|storage_remove_directory',{path:'staging/op'}],
 ]);
});
it('默认原生transport错误原样传给仓储处理恢复',async()=>{
 vi.mocked(invoke).mockRejectedValueOnce(new Error('disk-full'));await expect(createAtomicStorageGateway().writeBytes('staging/op/original.bin',Uint8Array.of(1))).rejects.toThrow('disk-full');
});
