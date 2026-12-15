import React,{useState} from 'react';
import {ArrowLeft,FolderOpen,Link,LoaderCircle,Check,X} from 'lucide-react';
import type {ImportState} from '../core/contracts';
import type {SourceImportAdapter} from '../application/import-registry';
import type {WebSourceSession} from '../platform/web-source-import';
import './import.css';
import {ExportView,type ExportViewProps} from './ExportView';
import {ImportAmbience} from './ImportAmbience';

interface Props {
 active:boolean;busy:boolean;state:ImportState|null;message:string;error:boolean;currentTitle?:string;
 sources:SourceImportAdapter[];onFiles():void;onSource(id:string,link:string):void;onCancel():void;onLibrary():void;onReturn():void;
 sourceSession?:WebSourceSession|null;onSourceLogin?():void;onSourceTarget?():void;sourceActionBusy?:boolean;
 exportOptions?:Omit<ExportViewProps,'active'|'busy'>;exportBusy?:boolean;
}
const labels={pending:'等待导入',reading:'正在读取',validating:'正在校验',saving:'正在保存',saved:'已保存',failed:'导入失败',cancelled:'已取消'};
export function ImportView(props:Props){
 const blocked=props.busy||Boolean(props.exportBusy);
 const [sourceId,setSourceId]=useState(props.sources[0]?.id??''),[link,setLink]=useState('');
 const source=props.sources.find(source=>source.id===sourceId),batch=props.state?.batch;
 const success=batch?.filter(item=>item.status==='saved'&&!item.duplicate).length??0,duplicates=batch?.filter(item=>item.status==='saved'&&item.duplicate).length??0,failed=batch?.filter(item=>item.status==='failed').length??0,cancelled=batch?.filter(item=>item.status==='cancelled').length??0;
 return <main className="import-view" hidden={!props.active} aria-label="曲谱导入导出工作区" tabIndex={0}>
  <ImportAmbience/>
  <header className="import-heading"><div><h1>导入导出曲谱</h1><p>把想练的曲子加入曲库，也把喜欢的曲谱带走。</p></div>{props.currentTitle&&<button className="action quiet" disabled={props.busy} onClick={props.onReturn} title={props.currentTitle}><ArrowLeft size={16}/>返回曲谱</button>}</header>
  <div className="import-methods">
   <section className="import-card"><span className="import-method-icon"><FolderOpen size={26} strokeWidth={1.5}/></span><h2>本地文件</h2><p>可以一次选择多个曲谱文件。批量导入后，前往“我的曲谱”打开练习。</p><button className="action primary" disabled={blocked} onClick={props.onFiles}><FolderOpen size={17}/>选择本地文件</button><p className="import-caption">支持 GP、GP3、GP4、GP5、GPX 和有谱么 JSON<br/>每个文件不超过 20 MB</p></section>
   {source&&<section className="import-card"><span className="import-method-icon"><Link size={26} strokeWidth={1.5}/></span><h2>网站链接</h2><form className="import-source" onSubmit={event=>{event.preventDefault();if(!blocked&&!source.unavailableReason&&link.trim())props.onSource(source.id,link.trim());}}><label htmlFor="import-provider">曲谱来源</label><select id="import-provider" value={sourceId} disabled={blocked} onChange={event=>{setSourceId(event.target.value);setLink('');}}>{props.sources.map(source=><option key={source.id} value={source.id}>{source.label}</option>)}</select><label htmlFor="import-link">单首曲谱链接</label><input id="import-link" aria-label={`${source.label}单首曲谱链接`} placeholder={source.placeholder} value={link} disabled={blocked||Boolean(source.unavailableReason)} onChange={event=>setLink(event.target.value)}/><button className="action" disabled={blocked||Boolean(source.unavailableReason)||!link.trim()}>从{source.label}导入</button></form>{source.unavailableReason&&<p className="import-caption">{source.unavailableReason}</p>}</section>}
  </div>
  {(props.message||props.busy)&&<div className={`import-feedback ${props.error?'has-error':''}`} role={props.error?'alert':'status'}>{props.busy&&<LoaderCircle size={17} className="spin"/>}<span>{props.message||'正在导入曲谱…'}</span>{!props.busy&&props.state?.duplicate&&<button className="action small" onClick={props.onLibrary}>查看我的曲谱</button>}{props.busy&&<button className="action small" onClick={props.onCancel}>取消导入</button>}{props.busy&&props.sourceSession?.needsLogin&&<div className="import-source-actions"><button className="action small" disabled={props.sourceActionBusy} onClick={props.onSourceLogin}>打开来源登录窗口</button>{props.sourceSession.loginOpened&&<button className="action small" disabled={props.sourceActionBusy} onClick={props.onSourceTarget}>已登录，读取曲谱</button>}<p>登录在独立来源窗口完成。完成后返回此页读取曲谱，账号信息不会写入曲库。</p></div>}</div>}
  {batch&&<section className="import-results" aria-label="批量导入结果"><div className="import-results-heading"><h2>{props.busy?`正在导入：已处理 ${success+duplicates+failed} / ${batch.length} 个`:`导入完成：成功 ${success} 个${duplicates?`，重复 ${duplicates} 个`:''}，失败 ${failed} 个，取消 ${cancelled} 个`}</h2><button className="action quiet" disabled={props.busy} onClick={props.onLibrary}>查看我的曲谱</button></div><ul>{batch.map((item,index)=><li key={index} data-status={item.status}><span className="import-result-icon">{item.status==='saved'?<Check size={18}/>:item.status==='failed'?<X size={18}/>:null}</span><div><strong>{item.name}</strong><p>{item.error??(item.duplicate?'曲库中已有，已跳过':labels[item.status])}</p></div><span className="import-result-status">{item.duplicate?'重复，已跳过':labels[item.status]}</span></li>)}</ul></section>}
  {props.exportOptions&&<ExportView {...props.exportOptions} active={props.active} busy={props.busy}/>}
  <p className="import-storage-note">曲谱保存在本机。导出的 ZIP 请先解压，再选择其中的原始曲谱文件导入。</p>
 </main>;
}
