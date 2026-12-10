import {beforeEach,it,expect,vi} from 'vitest';
const platform=vi.hoisted(()=>({isTauri:vi.fn(),invoke:vi.fn(),open:vi.fn(),readFile:vi.fn()}));
vi.mock('@tauri-apps/api/core',()=>({isTauri:platform.isTauri,invoke:platform.invoke}));
vi.mock('@tauri-apps/plugin-dialog',()=>({open:platform.open}));
vi.mock('@tauri-apps/plugin-fs',()=>({readFile:platform.readFile}));
import {pickScore} from '../../src/platform/pick-score';

beforeEach(()=>{
 vi.clearAllMocks();platform.isTauri.mockReturnValue(true);
 platform.open.mockResolvedValue('content://com.android.providers.downloads.documents/document/42');
 platform.readFile.mockResolvedValue(new Uint8Array([1,2,3]));
 platform.invoke.mockResolvedValue({displayName:'upstream-repeats.gp5',size:3});
});

it('content URI使用提供者真实displayName，原样交给fs读取而不解析URI末段',async()=>{
 const result=await pickScore();
 expect(result).toEqual({name:'upstream-repeats.gp5',bytes:new Uint8Array([1,2,3])});
 expect(platform.readFile).toHaveBeenCalledWith('content://com.android.providers.downloads.documents/document/42');
 expect(platform.invoke).toHaveBeenCalledWith('plugin:practice-native|selected_file_info',{uri:'content://com.android.providers.downloads.documents/document/42'});
});

it('Windows本地路径仍使用路径文件名，不请求Android元数据',async()=>{
 platform.open.mockResolvedValue('D:\\scores\\local.gp5');
 expect((await pickScore())?.name).toBe('local.gp5');expect(platform.invoke).not.toHaveBeenCalled();
});

it('取消不读取文件；元数据缺名时明确失败而不猜名称',async()=>{
 platform.open.mockResolvedValueOnce(null);expect(await pickScore()).toBeNull();expect(platform.readFile).not.toHaveBeenCalled();
 platform.invoke.mockResolvedValueOnce({displayName:null,size:3});await expect(pickScore()).rejects.toThrow('文件名');
});

it('Android大小元数据在读取前限制，未知大小读取后仍限制',async()=>{
 platform.invoke.mockResolvedValueOnce({displayName:'large.gp5',size:20971521});await expect(pickScore()).rejects.toThrow('20 MB');expect(platform.readFile).not.toHaveBeenCalled();
 platform.invoke.mockResolvedValueOnce({displayName:'unknown.gp5',size:null});platform.readFile.mockResolvedValueOnce(new Uint8Array(20971521));await expect(pickScore()).rejects.toThrow('20 MB');
});

it('缺失或错误名称/大小元数据不允许进入文件读取',async()=>{
 for(const value of [null,{displayName:42,size:3},{displayName:' ',size:3},{displayName:'local.gp5'},{displayName:'local.gp5',size:'3'},{displayName:'local.gp5',size:-1},{displayName:'local.gp5',size:.5},{displayName:'local.gp5',size:Infinity}]){
  platform.invoke.mockResolvedValueOnce(value);await expect(pickScore()).rejects.toThrow();
 }
 expect(platform.readFile).not.toHaveBeenCalled();
});

it('Android未知大小正常文件可读；Windows仍有读取后大小限制',async()=>{
 platform.invoke.mockResolvedValueOnce({displayName:'本地曲谱.gp5',size:null});expect((await pickScore())?.name).toBe('本地曲谱.gp5');
 platform.open.mockResolvedValueOnce('/scores/big.gp');platform.readFile.mockResolvedValueOnce(new Uint8Array(20971521));await expect(pickScore()).rejects.toThrow('20 MB');
});
