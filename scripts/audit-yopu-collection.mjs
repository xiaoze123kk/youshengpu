import {readFile,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {auditRenderedCapture} from '../src/sources/yopu/collection.ts';

const directory=new URL('../artifacts/private-samples/',import.meta.url);
const manifest=JSON.parse(await readFile(new URL('yopu-favorites.json',directory),'utf8'));
const counts={};
for(const record of manifest.records){
  let captured=null;
  try{captured=JSON.parse(await readFile(new URL(`yopu-${record.id}.json`,directory),'utf8'));}
  catch(error){if(error.code!=='ENOENT')throw error;}
  const audit=auditRenderedCapture(record.id,captured);
  record.contentStatus=audit.status;record.contentReason=audit.reason;
  record.playbackStatus='unverified';
  delete record.error;
  if(captured){record.svgCount=captured.svgCount;record.capturedCharacters=captured.html.length;record.sha256=createHash('sha256').update(captured.html).digest('hex');}
  counts[audit.status]=(counts[audit.status]??0)+1;
}
manifest.catalogComplete=manifest.records.length===manifest.expectedTotal&&new Set(manifest.records.map(x=>x.id)).size===manifest.expectedTotal;
delete manifest.complete;
manifest.contentComplete=manifest.records.every(x=>x.contentStatus==='complete-rendered');
manifest.contentCounts=counts;
manifest.stopReason='daily-free-quota-exhausted';
manifest.auditedAt=new Date().toISOString();
await writeFile(new URL('yopu-favorites.json',directory),JSON.stringify(manifest,null,2));
const labels={'complete-rendered':'谱面片段完整／播放未验证','partial-rendered':'谱面片段截断／待补采','not-collected':'未取得谱面／额度限制','invalid':'无效／待检查'};
const rows=manifest.records.map((x,i)=>`| ${i+1} | [${x.title}](${x.url}) | ${x.artist} | ${x.kind} | ${x.key} | ${labels[x.contentStatus]} |`);
await writeFile(new URL('收藏曲谱清单.md',directory),`# 我的曲谱采集清单\n\n来源：有谱么 → 我的曲谱 → 已收藏 → 吉他。采集日期：2026-12-10。\n\n列表 3 页（20、20、16），56 个不同曲谱 ID；27 首弹唱谱、29 首和弦谱。\n\n当前状态：${JSON.stringify(counts)}。长谱已采用分段读取和长度校验补采。未取得的曲谱仍被站点“今日免费额度已用完”拦截。完整的 HTML 片段不代表已经取得完整音符时序或通过离线阅读验证。\n\n谱面 JSON 保存已渲染内容；CDP API 下载与容器解码另见 yopu-api-downloads.json 和 *.yopu.json。后者保留内部二进制曲谱，不能改名为 GP 文件使用。现有文件保留在本目录，未放入 public，不会打包进软件。\n\n| 序号 | 曲目 | 演唱者 | 类型 | 调 | 采集状态 |\n| --- | --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`);
console.log(JSON.stringify({catalogComplete:manifest.catalogComplete,expected:manifest.expectedTotal,counts,contentComplete:manifest.contentComplete},null,2));
