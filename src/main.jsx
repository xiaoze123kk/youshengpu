import React, { useEffect, useRef, useState } from 'react';
import {createRoot} from 'react-dom/client';
import {BookOpen, ChevronLeft, ChevronRight, Play, Pause, SkipBack, SkipForward, Settings2, Maximize2, Volume2, VolumeX, X, Check, Monitor, Smartphone, Tablet, Music2, Info} from 'lucide-react';
import {bars, BASE_BPM, STEP_SECONDS, TOTAL_STEPS, DURATION, clampStep, getPage, getVisiblePages, movePage, getLayout, formatTime, noteAt} from './model.js';
import {PracticeAudio} from './audio.js';
import {getChordDiagram} from './chords.js';
import './styles.css';

function IconButton({label, children, className='', ...props}) {
  return <button className={`icon-button ${className}`} title={label} aria-label={label} {...props}>{children}</button>;
}

function ChordDiagram({name, x, y, scale=1}) {
  const chord = getChordDiagram(name);
  if (!chord) return null;
  return <g className="chord-diagram" transform={`translate(${x} ${y}) scale(${scale})`} role="img" aria-label={`${name} 和弦指法图`}>
    <title>{name}：从左到右为六弦至一弦，实心点为按弦位置，空心圈为空弦，叉号为不弹</title>
    <text className="chord-diagram-name" textAnchor="middle" y="0">{name}</text>
    {chord.strings.map(string => <line key={string.x} className="chord-string" x1={string.x} x2={string.x} y1="22" y2="62"/>)}
    {[0,1,2,3,4].map(fret => <line key={fret} className={fret===0?'chord-nut':'chord-fret'} x1="-20" x2="20" y1={22+fret*10} y2={22+fret*10}/>)}
    {chord.strings.map(string => string.state==='fretted'
      ? <circle key={string.x} className="chord-dot" cx={string.x} cy={string.y} r="3.3"/>
      : string.state==='open'
        ? <circle key={string.x} className="chord-open" cx={string.x} cy="12" r="2.6"/>
        : <path key={string.x} className="chord-muted" d={`M ${string.x-2.5} 9.5 l 5 5 m -5 0 l 5 -5`}/>)}
  </g>;
}

function ScorePage({page, step, onSeek, compact=false, compactRows=2, tabletLandscape=false}) {
  const start = page * (tabletLandscape ? 4 : compact ? compactRows * 2 : 8);
  const rowCount = tabletLandscape ? 2 : compact ? compactRows : 4;
  return <article className="sheet" aria-label={`第 ${page+1} 页曲谱`}>
    <svg viewBox={tabletLandscape ? '0 0 560 470' : compact ? `0 112 560 ${compactRows * 172 + 14}` : '0 0 560 840'} role="group" aria-label={`午后散步，第 ${page+1} 页六线谱`}>
      <text className={`score-title ${page>0?'continuation-title':''}`} x="280" y={tabletLandscape?42:48} textAnchor="middle">午后散步{page>0?'（续）':''}</text>
      {page===0 && <text className="score-subtitle" x="280" y={tabletLandscape?64:72} textAnchor="middle">指弹练习曲</text>}
      <text className="score-detail" x="38" y={tabletLandscape?88:96}>标准调弦　E A D G B E</text><text className="score-detail" x="522" y={tabletLandscape?88:96} textAnchor="end">有声谱　编曲</text>
      <text className="tempo" x="280" y={tabletLandscape?88:96} textAnchor="middle">♩ = 80</text><text className="section" x="522" y={tabletLandscape?108:116} textAnchor="end">{start < 16 ? 'A · 轻柔地' : 'B · 旋律渐起'}</text>
      {Array.from({length:rowCount}, (_, row) => {
        const top = (tabletLandscape ? 190 : 204) + row * 172;
        return <g key={row}>
          <text className="tab-clef" x="35" y={top+11}>T</text><text className="tab-clef" x="35" y={top+28}>A</text><text className="tab-clef" x="35" y={top+45}>B</text>
          {[0,1].map(col => {
            const bar = bars[start + row*2 + col];
            const left = 57 + col*232;
            const current = Math.floor(step / 8) === bar.index;
            return <g key={col} className="score-bar" data-bar={bar.index+1} role="button" tabIndex="0" aria-label={`跳到第 ${bar.index+1} 小节`} onClick={() => onSeek(bar.index*8)} onKeyDown={e => {if(e.key==='Enter' || e.key===' ') {e.preventDefault();onSeek(bar.index*8);}}}>
              <rect className="bar-hit-area" x={left} y={top-95} width="232" height="170" fill="transparent"/>
              <rect className={`bar-highlight ${current?'is-current':''}`} x={left} y={top-24} width="232" height="99" fill={current ? '#edf3f6' : 'transparent'}/>
              {Array.from({length:6}, (_, line) => <line key={line} className="tab-line" x1={left} x2={left+232} y1={top+line*10} y2={top+line*10}/>)}
              <text className="bar-number" x={left-8} y={top-81}>{bar.index+1}</text>
              <ChordDiagram name={bar.name} x={left+30} y={top-76} scale={.9}/>
              <line className="bar-line" x1={left} x2={left} y1={top} y2={top+50}/>
              <line className="bar-line" x1={left+232} x2={left+232} y1={top} y2={top+50}/>
              {bar.notes.map((note, n) => {
                const x = left + 21 + n*27;
                const y = top + note.string*10;
                const active = current && step % 8 === n;
                return <g key={n}>
                  {active && <><rect className="note-highlight" x={x-11} y={top-5} width="22" height="61" rx="3"/><line className="play-cursor" x1={x-12} x2={x-12} y1={top-7} y2={top+58}/></>}
                  <rect x={x-8} y={y-8} width="16" height="17" fill={active ? '#dbeaf2' : current ? '#edf3f6' : '#fff'}/>
                  <text className={`fret ${active ? 'active' : ''}`} x={x} y={y+5} textAnchor="middle">{note.fret}</text>
                  <line className="rhythm" x1={x} x2={x} y1={top+60} y2={top+74}/>
                  {n % 4 === 0 && <line className="beam" x1={x} x2={x+81} y1={top+74} y2={top+74}/>}
                </g>;
              })}
            </g>;
          })}
        </g>;
      })}
      <text className="page-footer" x="38" y={tabletLandscape?456:818}>午后散步</text><text className="page-footer" x="522" y={tabletLandscape?456:818} textAnchor="end">{page+1}</text>
    </svg>
  </article>;
}

function App() {
  const [device, setDevice] = useState(() => new URLSearchParams(window.location.search).get('view') === 'tablet' ? 'landscape' : 'windows');
  const [size, setSize] = useState({width:1280,height:800});
  const [layout, setLayout] = useState('auto');
  const [page, setPage] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [follow, setFollow] = useState(true);
  const [muted, setMuted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [panel, setPanel] = useState(null);
  const [notice, setNotice] = useState('');
  const frame = useRef(null);
  const paperStage = useRef(null);
  const audio = useRef(new PracticeAudio());
  const position = useRef(0);
  const speedRef = useRef(speed);
  const mutedRef = useRef(muted);
  const lastSound = useRef(-1);
  const isTablet = device === 'portrait' || device === 'landscape';
  const count = getLayout(size.width,size.height,layout,isTablet ? 'tablet' : device);
  const mobile = size.width < 680;
  const landscape = size.height < 490 && size.width >= 680;
  const tabletLandscape = isTablet && size.width >= size.height && !landscape;
  const compactRows = size.height < 380 ? 1 : 2;
  const stepsPerPage = tabletLandscape ? 32 : landscape ? compactRows * 16 : 64;
  const pageCount = TOTAL_STEPS / stepsPerPage;
  const visible = getVisiblePages(Math.min(page,pageCount-1),count,pageCount);

  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize({width:entry.contentRect.width,height:entry.contentRect.height}));
    observer.observe(frame.current); return () => observer.disconnect();
  }, []);
  useEffect(() => {speedRef.current=speed;}, [speed]);
  useEffect(() => {mutedRef.current=muted;if(muted)audio.current.silence();}, [muted]);
  useEffect(() => {if(follow)setPage(getPage(step,stepsPerPage));}, [step,follow,stepsPerPage]);
  useEffect(() => {setPage(getPage(position.current,stepsPerPage));}, [stepsPerPage]);
  useEffect(() => {if(!notice)return;const id=setTimeout(()=>setNotice(''),3200);return()=>clearTimeout(id);},[notice]);
  useEffect(() => {if(paperStage.current)paperStage.current.scrollTop=0;},[page,count]);
  useEffect(() => {
    if(!panel)return;
    const previous=document.activeElement;
    const dialog=frame.current.querySelector('[role="dialog"]');
    const focusable=()=>[...dialog.querySelectorAll('button:not(:disabled),select')];
    focusable()[0]?.focus();
    const handleKey=e=>{
      if(e.key==='Escape'){setPanel(null);return;}
      if(e.key!=='Tab')return;
      const controls=focusable();const first=controls[0];const last=controls.at(-1);
      if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
    };
    dialog.addEventListener('keydown',handleKey);
    return()=>{dialog.removeEventListener('keydown',handleKey);previous?.focus();};
  },[panel]);
  useEffect(() => {
    if(!playing)return;
    let raf; let previous=audio.current.time;
    const animate=()=>{
      const now=audio.current.time;
      position.current += Math.max(0,now-previous) / STEP_SECONDS * speedRef.current;
      previous=now;
      if(position.current>=TOTAL_STEPS){position.current=0;setStep(0);setPlaying(false);audio.current.silence();return;}
      const next=clampStep(position.current);
      if(next!==lastSound.current){lastSound.current=next;if(!mutedRef.current)audio.current.pluck(noteAt(next));setStep(next);}
      raf=requestAnimationFrame(animate);
    };
    raf=requestAnimationFrame(animate);return()=>cancelAnimationFrame(raf);
  },[playing]);
  useEffect(()=>{
    const visibility=()=>{if(document.hidden){setPlaying(false);audio.current.silence();}};
    document.addEventListener('visibilitychange',visibility);return()=>document.removeEventListener('visibilitychange',visibility);
  },[]);
  async function togglePlay(){
    if(playing){setPlaying(false);audio.current.silence();return;}
    try{await audio.current.ready();lastSound.current=-1;if(follow)setPage(getPage(position.current,stepsPerPage));setPlaying(true);}catch{setNotice('音频暂时无法启动，请再次点击播放。');}
  }
  function seek(value){const next=clampStep(value);position.current=next;setStep(next);lastSound.current=-1;if(follow)setPage(getPage(next,stepsPerPage));}
  function turn(direction){setPage(movePage(page,direction,count,pageCount));setFollow(false);}
  function chooseDevice(next){setDevice(next);setLayout('auto');setZoom(1);setPanel(null);}
  async function fullscreen(){try{if(document.fullscreenElement)await document.exitFullscreen();else await frame.current.requestFullscreen();}catch{setNotice('当前预览环境不支持全屏。');}}
  return <div className={`studio ${device==='windows'?'desktop-preview':'device-preview'}`}>
    <div className="preview-toolbar">
      <div className="preview-caption">有声谱<span>界面预览</span></div>
      <div className="device-tabs" aria-label="预览设备">
        <button aria-pressed={device==='windows'} className={device==='windows'?'selected':''} onClick={()=>chooseDevice('windows')}><Monitor size={15}/><span>Windows 双页</span></button>
        <button aria-pressed={device==='landscape'} className={device==='landscape'?'selected':''} onClick={()=>chooseDevice('landscape')}><Tablet size={15} className="rotated"/><span>平板横屏</span></button>
        <button aria-pressed={device==='portrait'} className={device==='portrait'?'selected':''} onClick={()=>chooseDevice('portrait')}><Tablet size={15}/><span>平板竖屏</span></button>
        <button aria-pressed={device==='phone'} className={device==='phone'?'selected':''} onClick={()=>chooseDevice('phone')}><Smartphone size={15}/><span>手机随身</span></button>
      </div>
      <a className="preview-hint" href="/verification.html">打开已下载的有谱么曲谱 →</a>
    </div>
    <div className="preview-stage">
      <div ref={frame} className={`app-frame ${device} ${isTablet?'tablet':''} ${mobile?'compact':''} ${landscape?'short-landscape':''}`} data-layout={count} style={{'--compact-ratio':560/(compactRows*172+14),'--tablet-ratio':tabletLandscape?560/470:560/840}}>
        <header className="app-header">
          <button className="library-button" aria-label="示例曲谱" onClick={()=>setPanel('library')}><BookOpen size={19}/><span>曲谱</span></button>
          <div className="document-title"><h1>午后散步</h1><span>六线谱</span></div>
          <div className="reading-actions">
            <div className="segmented" aria-label="阅读模式"><button aria-pressed={count===1} className={count===1?'active':''} onClick={()=>setLayout('single')}><BookOpen size={16}/><span>单页</span></button><button aria-pressed={count===2} className={count===2?'active':''} onClick={()=>{setLayout('double');if(mobile)setNotice('当前宽度使用单页；切换横屏可体验双页。');}}><span className="spread-icon">▯▯</span><span>双页</span></button></div>
            <label className="zoom-control"><select aria-label="谱面缩放" value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value="1">适合页面</option><option value="1.2">120%</option><option value="1.5">150%</option></select></label>
            <IconButton label="全屏看谱" className="fullscreen-button" onClick={fullscreen}><Maximize2 size={18}/></IconButton>
            <IconButton label="阅读与播放设置" onClick={()=>setPanel('settings')}><Settings2 size={19}/></IconButton>
          </div>
        </header>
        <div className="app-body">
          <main className="reader">
            <div className="score-stage" ref={paperStage}>
              <div className={`sheets pages-${count} ${zoom>1?'zoomed':''}`} style={{'--score-zoom':zoom}}>
                {visible.map(number=><ScorePage key={number} page={number} step={step} onSeek={seek} compact={landscape} compactRows={compactRows} tabletLandscape={tabletLandscape}/>)}
              </div>
            </div>
            <div className="page-navigation"><span className="reading-tip">标准调弦　4/4</span><div className="page-stepper"><IconButton label="上一组谱页" disabled={visible[0]===0} onClick={()=>turn(-1)}><ChevronLeft size={18}/></IconButton><span><strong>{visible.map(x=>x+1).join(' – ')}</strong> / {pageCount}</span><IconButton label="下一组谱页" disabled={visible.at(-1)===pageCount-1} onClick={()=>turn(1)}><ChevronRight size={18}/></IconButton></div><button className="score-info" aria-label="关于此原型" onClick={()=>setPanel('about')}><Info size={14}/><span>曲谱信息</span></button></div>
            <footer className="transport">
              <div className="progress-row"><span>{formatTime(step*STEP_SECONDS)}</span><input aria-label="播放进度" type="range" min="0" max={TOTAL_STEPS-1} value={step} onChange={e=>seek(Number(e.target.value))} style={{'--progress':`${step/(TOTAL_STEPS-1)*100}%`}}/><span>{formatTime(DURATION)}</span></div>
              <div className="transport-controls">
                <div className="playback-group"><IconButton label="上一小节" onClick={()=>seek((Math.floor(step/8)-1)*8)}><SkipBack size={18}/></IconButton><button className="play-button" aria-label={playing?'暂停':'播放'} onClick={togglePlay}>{playing?<Pause size={21} fill="currentColor"/>:<Play size={21} fill="currentColor"/>}</button><IconButton label="下一小节" onClick={()=>seek((Math.floor(step/8)+1)*8)}><SkipForward size={18}/></IconButton><div className="measure-readout"><strong>第 {Math.floor(step/8)+1} 小节</strong><span>共 32 小节</span></div></div>
                <div className="speed-group"><span className="control-label">速度</span><label className="speed-select"><select aria-label="播放速度" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.5,.75,1,1.25,1.5].map(value=><option key={value} value={value}>{value*100}%</option>)}</select><span>♩ {Math.round(BASE_BPM*speed)}</span></label></div>
                <div className="transport-right"><button className={`follow-toggle ${follow?'enabled':''}`} aria-pressed={follow} onClick={()=>setFollow(!follow)}><span className="follow-check">{follow&&<Check size={13}/>}</span><span>跟随播放</span></button><span className="transport-divider"/><IconButton label={muted?'取消静音':'静音'} onClick={()=>setMuted(!muted)}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</IconButton></div>
              </div>
            </footer>
          </main>
        </div>
        {notice&&<div className="toast" role="status">{notice}</div>}
        {panel&&<div className="overlay" onClick={()=>setPanel(null)}><section className={`dialog ${panel==='settings'?'settings-dialog':''}`} role="dialog" aria-modal="true" aria-label={panel==='settings'?'阅读与播放设置':panel==='library'?'示例曲谱':'曲谱信息'} onClick={e=>e.stopPropagation()}><div className="dialog-heading"><h2>{panel==='settings'?'阅读与播放':panel==='library'?'我的曲谱':'曲谱信息'}</h2><IconButton label="关闭弹窗" onClick={()=>setPanel(null)}><X size={20}/></IconButton></div>
          {panel==='settings'?<>
            <label className="setting-row">阅读布局<select aria-label="设置阅读布局" value={layout} onChange={e=>setLayout(e.target.value)}><option value="auto">适合屏幕</option><option value="single">单页</option><option value="double">双页</option></select></label>
            <label className="setting-row">谱面大小<select aria-label="设置谱面大小" value={zoom} onChange={e=>setZoom(Number(e.target.value))}><option value="1">适合页面</option><option value="1.2">120%</option><option value="1.5">150%</option></select></label>
            <label className="setting-row">播放速度<select aria-label="设置播放速度" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.5,.75,1,1.25,1.5].map(v=><option value={v} key={v}>{v*100}%</option>)}</select></label>
            <button className="setting-row setting-button" aria-pressed={follow} onClick={()=>setFollow(!follow)}>翻页跟随播放<span className={`switch ${follow?'on':''}`}><i/></span></button>
            <button className="primary-button" onClick={()=>setPanel(null)}>完成</button>
          </>:panel==='library'?<>
            <button className="song-card" onClick={()=>{seek(0);setPage(0);setFollow(true);setPanel(null);}}><span className="song-art"><Music2 size={28}/></span><span><strong>午后散步</strong><small>原创示例 · 六线谱 · 80 BPM</small></span><Check size={18}/></button>
            <p className="prototype-note">有谱么及本地文件导入将在后续接入。</p>
          </>:<>
            <dl className="score-information">
              {[['曲名','午后散步'],['谱式','吉他六线谱'],['调弦','E A D G B E'],['拍号','4/4'],['速度','♩ = 80'],['来源','原创示例']].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
            <p className="prototype-note">当前为浏览器交互原型，使用原创示例六线谱与简易合成音色。真实曲谱导入与原生安装包尚未接入。</p>
            <button className="primary-button" onClick={()=>setPanel(null)}>关闭</button>
          </>}
        </section></div>}
      </div>
      {device!=='windows'&&<div className="device-caption">{device==='portrait'?'安卓平板 · 竖屏':device==='landscape'?'安卓平板 · 横屏':'手机 · 外出看谱'}</div>}
    </div>
  </div>;
}

createRoot(document.getElementById('root')).render(<App/>);
