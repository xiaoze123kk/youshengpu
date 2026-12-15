import type {LibraryStorageGateway} from '../core/contracts';
import {createDefaultLibraryState,defaultRecordMetadata,defaultLibraryView,type LibraryLabel,type LibraryLabelKind,type LibraryRecordMetadata,type LibraryStateSnapshot} from '../core/library';

const encoder=new TextEncoder(),decoder=new TextDecoder();
const object=(value:unknown):value is Record<string,unknown>=>typeof value==='object'&&value!==null&&!Array.isArray(value);
const cleanIds=(value:unknown)=>Array.isArray(value)?[...new Set(value.filter((x):x is string=>typeof x==='string'&&x.length>0))]:[];
function normalize(raw:unknown):LibraryStateSnapshot{
 const base=createDefaultLibraryState();if(!object(raw)||raw.schemaVersion!==1)return base;
 const labels=Array.isArray(raw.labels)?raw.labels.filter((x):x is LibraryLabel=>object(x)&&typeof x.id==='string'&&typeof x.name==='string'&&x.name.trim()!==''&&(x.kind==='tag'||x.kind==='category')).map(x=>({id:x.id,kind:x.kind,name:x.name.trim()})):base.labels;
 const records:Record<string,LibraryRecordMetadata>={};if(object(raw.records))for(const [id,value] of Object.entries(raw.records))if(object(value))records[id]={favorite:value.favorite===true,practicing:value.practicing===true,lastOpenedAt:typeof value.lastOpenedAt==='string'?value.lastOpenedAt:undefined,tags:cleanIds(value.tags),categories:cleanIds(value.categories)};
 const view:LibraryStateSnapshot['view']=object(raw.view)?{...defaultLibraryView(),query:typeof raw.view.query==='string'?raw.view.query:'',quickFilter:['all','favorite','recent','practicing'].includes(String(raw.view.quickFilter))?raw.view.quickFilter as LibraryStateSnapshot['view']['quickFilter']:'all',tagIds:cleanIds(raw.view.tagIds),categoryIds:cleanIds(raw.view.categoryIds),sortKey:['title','artist','lastOpenedAt','importedAt','source','format'].includes(String(raw.view.sortKey))?raw.view.sortKey as LibraryStateSnapshot['view']['sortKey']:'lastOpenedAt',sortDirection:raw.view.sortDirection==='ascending'?'ascending':'descending',anchor:object(raw.view.anchor)&&typeof raw.view.anchor.id==='string'&&typeof raw.view.anchor.offset==='number'?{id:raw.view.anchor.id,offset:raw.view.anchor.offset}:undefined}:defaultLibraryView();
 return {schemaVersion:1,labels,records,view,excludedSources:cleanIds(raw.excludedSources)};
}
export class LibraryStateRepository {
 private tail:Promise<unknown>=Promise.resolve();private state:LibraryStateSnapshot|null=null;
 warning='';
 constructor(private storage:Pick<LibraryStorageGateway,'readLibraryState'|'writeLibraryState'|'withExclusiveAccess'>,private now=()=>new Date().toISOString()){}
 private exclusive<T>(work:()=>Promise<T>){const guarded=()=>this.storage.withExclusiveAccess?this.storage.withExclusiveAccess(work):work();const task=this.tail.then(guarded,guarded);this.tail=task.catch(()=>{});return task;}
 private async loadUnlocked(){const bytes=await this.storage.readLibraryState();this.warning='';try{const raw=bytes?JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)):null;if(bytes&&(!object(raw)||raw.schemaVersion!==1))throw new Error('invalid');this.state=raw?normalize(raw):createDefaultLibraryState();return this.state;}catch{this.warning='曲库组织信息损坏，已恢复默认状态；原始曲谱仍保留。';this.state=createDefaultLibraryState();return this.state;}}
 async load():Promise<LibraryStateSnapshot>{return this.exclusive(async()=>structuredClone(await this.loadUnlocked()));}
 private async save(state:LibraryStateSnapshot){await this.storage.writeLibraryState(encoder.encode(JSON.stringify(state)));this.state=state;return structuredClone(state);}
 async update(work:(state:LibraryStateSnapshot)=>LibraryStateSnapshot|void){return this.exclusive(async()=>{const state=await this.loadUnlocked();const next=work(state)||state;return this.save(next);});}
 async ensureRecord(id:string){return this.update(state=>{if(!state.records[id])state.records[id]=defaultRecordMetadata();});}
 async setRecord(id:string,patch:Partial<LibraryRecordMetadata>){return this.update(state=>{const current=state.records[id]??defaultRecordMetadata();state.records[id]={...current,...patch,tags:patch.tags?cleanIds(patch.tags):current.tags,categories:patch.categories?cleanIds(patch.categories):current.categories};});}
 async markOpened(id:string,at=this.now()){return this.setRecord(id,{lastOpenedAt:at});}
 async toggle(id:string,key:'favorite'|'practicing'){return this.update(state=>{const current=state.records[id]??defaultRecordMetadata();state.records[id]={...current,[key]:!current[key]};});}
 async upsertLabel(kind:LibraryLabelKind,name:string,id=`${kind}-${crypto.randomUUID()}`){const clean=name.trim();if(!clean)throw new Error('名称不能为空');return this.update(state=>{if(state.labels.some(label=>label.kind===kind&&label.name.toLocaleLowerCase()===clean.toLocaleLowerCase()))throw new Error('已有同名标签或分类');state.labels.push({id,kind,name:clean});});}
 async renameLabel(id:string,name:string){const clean=name.trim();if(!clean)throw new Error('名称不能为空');return this.update(state=>{const label=state.labels.find(x=>x.id===id);if(!label)throw new Error('标签或分类不存在');if(state.labels.some(x=>x.id!==id&&x.kind===label.kind&&x.name.toLocaleLowerCase()===clean.toLocaleLowerCase()))throw new Error('已有同名标签或分类');label.name=clean;});}
 async deleteLabel(id:string){return this.update(state=>{const label=state.labels.find(x=>x.id===id);if(!label)return;state.labels=state.labels.filter(x=>x.id!==id);state.view.tagIds=state.view.tagIds.filter(x=>x!==id);state.view.categoryIds=state.view.categoryIds.filter(x=>x!==id);for(const record of Object.values(state.records)){if(label.kind==='tag')record.tags=record.tags.filter(x=>x!==id);else record.categories=record.categories.filter(x=>x!==id);}});}
 async batchLabels(ids:string[],kind:LibraryLabelKind,mode:'add'|'remove',labelIds:string[]){return this.update(state=>{const key=kind==='tag'?'tags':'categories';const valid=labelIds.filter(id=>state.labels.some(label=>label.id===id&&label.kind===kind));for(const id of new Set(ids)){const record=state.records[id]??defaultRecordMetadata();record[key]=mode==='add'?[...new Set([...record[key],...valid])]:record[key].filter(x=>!valid.includes(x));state.records[id]=record;}});}
 async updateView(view:Partial<LibraryStateSnapshot['view']>){return this.update(state=>{state.view={...state.view,...view};});}
 async removeRecord(id:string){return this.update(state=>{delete state.records[id];});}
 async excludeSource(sourceId:string){return this.update(state=>{state.excludedSources=[...new Set([...(state.excludedSources??[]),sourceId])];});}
}
