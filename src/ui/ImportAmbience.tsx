import React from 'react';

const upper='M-120 340C110 470 226 16 476 130S728 414 1020 178';
const lower='M-120 850C126 580 332 1080 584 870S786 568 1020 660';

/** Decorative motion only. It never observes playback or intercepts user input. */
export function ImportAmbience(){
 return <div className="import-ambience" aria-hidden="true">
  <svg className="import-ambience-art" viewBox="0 0 900 1000" fill="none" focusable="false">
   <g className="ambience-strings">{Array.from({length:6},(_,index)=><g key={index} transform={`translate(0 ${index*14})`}>
    <path className="ambience-string-track" d={upper}/><path className="ambience-string-flow" d={upper} style={{animationDelay:`${-index*1.2}s`}}/>
    <path className="ambience-string-track" d={lower}/><path className="ambience-string-flow ambience-string-return" d={lower} style={{animationDelay:`${-index*1.2}s`}}/>
   </g>)}</g>
   <g className="ambience-guitar"><g transform="translate(610 504) rotate(18)" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
    <g transform="translate(0 112)" className="ambience-resonance"><circle className="ambience-ring" r="48"/><circle className="ambience-ring ambience-ring-delayed" r="48"/></g>
    <path d="M-17 0C-100-25-125 32-102 82C-80 125-138 144-132 205C-122 298 122 298 132 205C138 144 80 125 102 82C125 32 100-25 17 0"/>
    <path d="M-17 0V-216H17V0M-17-216L-26-270Q0-286 26-270L17-216"/>
    <path d="M-25-260H-36M-22-244H-33M-19-228H-30M25-260H36M22-244H33M19-228H30" strokeWidth="4" strokeLinecap="round"/>
    <circle cy="112" r="39"/><circle cy="112" r="45" opacity=".45"/>
    <path d="M-39 204H39V216H-39Z"/>
    <path d="M-17-195H17M-17-173H17M-17-151H17M-17-129H17M-17-107H17M-17-85H17M-17-63H17M-17-41H17M-17-19H17" opacity=".5"/>
    <path d="M-9-264V210M-5.4-264V210M-1.8-264V210M1.8-264V210M5.4-264V210M9-264V210" strokeWidth=".65"/>
   </g></g>
  </svg>
 </div>;
}
