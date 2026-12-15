import type {LibraryScore} from '../core/library';
import type {StoredScore} from '../storage/score-repository';

const encoder=new TextEncoder();
function crc32(bytes:Uint8Array){let crc=0xffffffff;for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
function u16(value:number){return Uint8Array.of(value&255,(value>>>8)&255);}
function u32(value:number){return Uint8Array.of(value&255,(value>>>8)&255,(value>>>16)&255,(value>>>24)&255);}
function concat(parts:Uint8Array[]){const result=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let offset=0;for(const part of parts){result.set(part,offset);offset+=part.length;}return result;}
export function safeName(name:string){return name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').trim().replace(/[. ]+$/,'').replace(/^\.+$/,'')||'score';}
export interface LibraryExportItem {score:LibraryScore;stored:StoredScore;}
export function buildLibraryZip(items:readonly LibraryExportItem[],exportedAt=new Date().toISOString()):Uint8Array{
 const files:{name:string;bytes:Uint8Array}[]=[];const used=new Set<string>();
 for(const {score,stored} of items){let name=`${score.id}/${safeName(stored.document.originalName)}`;if(used.has(name))name=`${score.id}/${score.id}-${safeName(stored.document.originalName)}`;used.add(name);files.push({name,bytes:stored.bytes});}
 const manifest=items.map(({score,stored})=>({id:score.id,title:stored.document.title,artist:score.artist??'',format:stored.document.format,source:stored.document.source,originalName:stored.document.originalName,importedAt:stored.document.importedAt,lastOpenedAt:score.lastOpenedAt??null,favorite:score.favorite,practicing:score.practicing,tags:score.tags,categories:score.categories}));files.push({name:'manifest.json',bytes:encoder.encode(JSON.stringify({schemaVersion:1,exportedAt,scores:manifest},null,2))});
 return buildZip(files);
}
export interface ZipFile {name:string;bytes:Uint8Array;}
export function buildZip(files:readonly ZipFile[]):Uint8Array{
 if(files.length>=65535)throw new Error('导出文件过多，请分批导出');
 const local:Uint8Array[]=[];const central:Uint8Array[]=[];let offset=0;for(const file of files){const name=encoder.encode(file.name);if(name.length>65535||offset+file.bytes.length>0xffffffff)throw new Error('导出文件过大，请分批导出');const crc=crc32(file.bytes);local.push(concat([u32(0x04034b50),u16(20),u16(0x800),u16(0),u16(0),u16(0),u32(crc),u32(file.bytes.length),u32(file.bytes.length),u16(name.length),u16(0),name,file.bytes]));central.push(concat([u32(0x02014b50),u16(20),u16(20),u16(0x800),u16(0),u16(0),u16(0),u32(crc),u32(file.bytes.length),u32(file.bytes.length),u16(name.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(offset),name]));offset+=local.at(-1)!.length;}
 const body=concat(local),directory=concat(central);return concat([body,directory,u32(0x06054b50),u16(0),u16(0),u16(files.length),u16(files.length),u32(directory.length),u32(body.length),u16(0)]);
}
