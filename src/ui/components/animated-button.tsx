import React,{useEffect,useRef,type ButtonHTMLAttributes} from 'react';

/** Interaction-only animation. Native button semantics and disabled behavior are retained. */
export function AnimatedButton({className='',children,onPointerDown,onKeyDown,...props}:ButtonHTMLAttributes<HTMLButtonElement>){
  const rippleLayer=useRef<HTMLSpanElement>(null);
  useEffect(()=>{const layer=rippleLayer.current;return()=>{for(const element of layer?.children??[]){element.getAnimations().forEach(animation=>animation.cancel());}};},[]);
  function ripple(button:HTMLButtonElement,x?:number,y?:number){
    if(button.disabled||window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const layer=rippleLayer.current;if(!layer)return;
    const rect=button.getBoundingClientRect(),size=Math.hypot(rect.width,rect.height)*2;
    const element=document.createElement('span');element.className='button-ripple';element.setAttribute('aria-hidden','true');
    Object.assign(element.style,{width:`${size}px`,height:`${size}px`,left:`${(x??rect.left+rect.width/2)-rect.left}px`,top:`${(y??rect.top+rect.height/2)-rect.top}px`});
    layer.append(element);
    const animation=element.animate([{transform:'translate(-50%, -50%) scale(0)',opacity:.2},{transform:'translate(-50%, -50%) scale(1)',opacity:0}],{duration:520,easing:'cubic-bezier(.2,.7,.2,1)'});
    void animation.finished.then(()=>element.remove(),()=>element.remove());
  }
  return <button {...props} className={`reader-button ${className}`} onPointerDown={event=>{onPointerDown?.(event);if(!event.defaultPrevented)ripple(event.currentTarget,event.clientX,event.clientY);}} onKeyDown={event=>{onKeyDown?.(event);if(!event.defaultPrevented&&!event.repeat&&(event.key==='Enter'||event.key===' '))ripple(event.currentTarget);}}>
    <span className="button-ripple-layer" ref={rippleLayer} aria-hidden="true"/>
    <span className="button-content">{children}</span>
  </button>;
}
