import React,{useEffect,useId,useRef,useState} from 'react';
import './score-scale-control.css';
export interface ScoreScaleControlProps {value:number;disabled?:boolean;onChange(value:number):void;onAdjustingChange?(adjusting:boolean):void;}
export function ScoreScaleControl({value,disabled=false,onChange,onAdjustingChange}:ScoreScaleControlProps){
 const id=useId(),input=useRef<HTMLInputElement>(null),latest=useRef({value,disabled,onChange,onAdjustingChange}),dragging=useRef(false);
 latest.current={value,disabled,onChange,onAdjustingChange};const percent=Math.round(value*100);
 const [draft,setDraft]=useState(String(percent));
 useEffect(()=>setDraft(String(percent)),[percent,disabled]);
 const commit=()=>{
  if(disabled)return;
  const parsed=draft.trim()===''?NaN:Number(draft);
  const next=Number.isFinite(parsed)?Math.max(75,Math.min(200,Math.round(parsed))):percent;
  setDraft(String(next));
  if(next!==percent)onChange(next/100);
 };
 const finish=()=>{if(dragging.current){dragging.current=false;latest.current.onAdjustingChange?.(false);}};
 useEffect(()=>{
  const element=input.current!;
  const wheel=(event:WheelEvent)=>{
   const current=latest.current;
   if(current.disabled||event.ctrlKey||event.deltaY===0)return;
   event.preventDefault();
   const next=Math.max(75,Math.min(200,Math.round(current.value*100)+(event.deltaY<0?1:-1)))/100;
   if(next===current.value)return;
   latest.current={...current,value:next};current.onChange(next);
  };
  // React's delegated wheel listeners are passive; this local listener keeps the sidebar still.
  element.addEventListener('wheel',wheel,{passive:false});
  window.addEventListener('pointerup',finish);window.addEventListener('pointercancel',finish);window.addEventListener('blur',finish);
  return()=>{element.removeEventListener('wheel',wheel);window.removeEventListener('pointerup',finish);window.removeEventListener('pointercancel',finish);window.removeEventListener('blur',finish);};
 },[]);
 return <div className="score-scale-control" data-disabled={disabled}>
  <div className="score-scale-heading"><label htmlFor={id}>谱面大小</label><span className="score-scale-value"><input type="number" inputMode="numeric" min="75" max="200" step="1" aria-label="谱面大小百分比" title="输入 75–200，按回车或离开输入框应用" value={draft} disabled={disabled} onChange={event=>setDraft(event.currentTarget.value)} onBlur={commit} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();commit();}else if(event.key==='Escape'){event.preventDefault();event.stopPropagation();setDraft(String(percent));}}}/><span aria-hidden="true">%</span></span></div>
  <input ref={input} id={id} type="range" min="75" max="200" step="1" value={percent} disabled={disabled} aria-valuetext={`${percent}%`} title="拖动滑块或使用滚轮，每次调节 1%" style={{'--scale-progress':`${(percent-75)/125*100}%`} as React.CSSProperties} onPointerDown={()=>{if(!disabled){dragging.current=true;onAdjustingChange?.(true);}}} onBlur={finish} onChange={event=>onChange(Number(event.currentTarget.value)/100)}/>
 </div>;
}
