import {it,expect} from 'vitest';
import {buildLibraryZip,buildZip,safeName} from '../../src/application/library-export';
import type {StoredScore} from '../../src/storage/score-repository';
import {defaultRecordMetadata,type LibraryScore} from '../../src/core/library';
const score:LibraryScore={...defaultRecordMetadata(),id:'gp-a',title:'安静',artist:'周杰伦',status:'available',tags:['tag-1'],categories:[]};
const stored={document:{schemaVersion:1 as const,id:'gp-a',title:'安静',format:'guitar-pro' as const,originalName:'安静.gp5',originalRef:'scores/gp-a/original.bin',sha256:'a'.repeat(64),parserVersion:'test',importedAt:'2026-12-14T00:00:00.000Z',source:{kind:'local' as const,originalName:'安静.gp5'},capabilities:{canRender:true as const,canPlay:true as const}},bytes:Uint8Array.of(1,2,3)} satisfies StoredScore;
it('保留原始字节并写入 manifest，生成标准 ZIP 头尾',()=>{const zip=buildLibraryZip([{score,stored}],'2026-12-14T00:00:00.000Z');expect([...zip.slice(0,4)]).toEqual([80,75,3,4]);expect(new TextDecoder().decode(zip)).toContain('manifest.json');expect([...zip.slice(-22,-18)]).toEqual([80,75,5,6]);});
it('安全文件名和重复文件路径、默认元数据均可导出',()=>{expect(safeName('..')).toBe('score');expect(safeName('a/b?.gp ')).toBe('a_b_.gp');const bare={...score,artist:undefined,lastOpenedAt:undefined};const zip=buildLibraryZip([{score:bare,stored},{score:bare,stored}]);expect(new TextDecoder().decode(zip)).toContain('gp-a/gp-a-安静.gp5');});
it('ZIP32边界拒绝文件数、长文件名与超大文件',()=>{expect(()=>buildZip(Array.from({length:65535},()=>({name:'a',bytes:new Uint8Array()})))).toThrow('过多');expect(()=>buildZip([{name:'a'.repeat(65536),bytes:new Uint8Array()}])).toThrow('过大');const bytes={length:0x100000000} as Uint8Array;expect(()=>buildZip([{name:'a',bytes}])).toThrow('过大');});
