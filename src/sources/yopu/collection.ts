export type CaptureAudit = {status:'not-collected'|'invalid'|'partial-rendered'|'complete-rendered';reason:string};

/** Rendering evidence is deliberately distinct from an importable music document. */
export function auditRenderedCapture(expectedId:string, captured:unknown):CaptureAudit {
  if(captured===null)return {status:'not-collected',reason:'尚未保存谱面'};
  if(typeof captured!=='object'||!captured||!('url' in captured)||!('html' in captured)||typeof captured.url!=='string'||typeof captured.html!=='string'||!captured.html.trim())return {status:'invalid',reason:'谱面结构缺失或无效'};
  if(captured.url!==`https://yopu.co/view/${expectedId}`)return {status:'invalid',reason:'来源曲谱 ID 不一致'};
  if(captured.html.includes('[Truncated]'))return {status:'partial-rendered',reason:'谱面内容在采集传输中截断'};
  if(!captured.html.trimEnd().endsWith('</div>'))return {status:'partial-rendered',reason:'谱面片段缺少完整结束标签'};
  return {status:'complete-rendered',reason:'谱面片段已保存；音符时序与离线显示尚未验证'};
}
