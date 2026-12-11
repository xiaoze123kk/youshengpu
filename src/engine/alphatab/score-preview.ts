import {AlphaTabApi,Environment,NotationElement,StaveProfile} from '@coderline/alphatab';
import type {LibraryMetadata,ScorePreview} from '../../core/library';
import type {StoredScore} from '../../storage/score-repository';
import {prepareScore} from './prepare-score';
import {LayoutOutput} from './layout-output';
import {annotateLayout} from './layout-notation';
import {readerResources,lyricLinesPaddingBetween} from './reader-typography';
import {readerNotationElements} from './notation-visibility';
import {configureLyricRendering} from './lyric-rendering';
import {configureChordRendering} from './chord-rendering';
import {configureStrumRendering} from './strum-rendering';
import {bindDisplayScore} from './display-score';
import {readYopuPackage} from '../../sources/yopu/package';
import musicFont from '@coderline/alphatab/font/Bravura.woff2?inline';

export function describeLibraryScore(stored:StoredScore):LibraryMetadata{
 const metadata=/\.json$/i.test(stored.document.originalName)?readYopuPackage(stored.bytes).metadata:null;
 const sourceArtist=typeof metadata?.artist==='string'?metadata.artist.trim():'';
 const artist=sourceArtist||prepareScore(stored.bytes,stored.document.originalName).prepared.score.artist.trim();
 return artist?{artist}:{};
}

/** An independent, silent renderer: never creates a synthesizer or touches the active player. */
export async function renderScorePreview(stored:StoredScore,width:number,signal:AbortSignal):Promise<ScorePreview>{
 if(signal.aborted)throw new Error('曲谱预览已取消');
 const {prepared}=prepareScore(stored.bytes,stored.document.originalName),score=prepared.displayScore??prepared.score;
 configureLyricRendering(Environment);configureChordRendering(Environment);configureStrumRendering(Environment);
 const container=document.createElement('div'),host=document.createElement('div'),measurement=document.createElement('div');
 container.className='at-surface at';container.style.cssText=`position:fixed;left:-20000px;top:0;width:${width}px;opacity:0;pointer-events:none`;
 container.append(host,measurement);document.body.append(container);
 return new Promise<ScorePreview>((resolve,reject)=>{
  let api:AlphaTabApi|undefined,output:LayoutOutput|undefined,settled=false;
  const finish=(error:Error|null,preview?:ScorePreview)=>{
   if(settled)return;settled=true;clearTimeout(timeout);signal.removeEventListener('abort',abort);output?.dispose();api?.destroy();container.remove();
   if(error)reject(error);else resolve(preview!);
  };
  const abort=()=>finish(new Error('曲谱预览已取消'));
  const timeout=setTimeout(()=>finish(new Error('预览排版超时，可直接打开曲谱')),30000);
  signal.addEventListener('abort',abort,{once:true});
  try{
   api=new AlphaTabApi(host,{core:{fontDirectory:'/font/',engine:'svg',useWorkers:false,includeNoteBounds:true,enableLazyLoading:false},
    display:{staveProfile:prepared.displayScore?StaveProfile.Default:StaveProfile.Tab,startBar:1,barCount:4,scale:1,padding:[12,8,12,8],resources:readerResources(Boolean(prepared.displayScore)),lyricLinesPaddingBetween,systemPaddingTop:4,systemPaddingBottom:18,effectBandPaddingBottom:3,stretchForce:.7},
    notation:{elements:new Map([...readerNotationElements(),[NotationElement.ScoreTitle,false]])},player:{enablePlayer:false,enableCursor:false,enableUserInteraction:false}});
   if(prepared.displayScore)bindDisplayScore(api.renderer,prepared.score,prepared.displayScore);
   score.stylesheet.globalDisplayChordDiagramsOnTop=false;score.stylesheet.globalDisplayChordDiagramsInScore=true;
   api.error.on(error=>finish(new Error(error.message)));
   output=new LayoutOutput(api.renderer,raw=>{
    if(settled)return;
    try{
     const layout=annotateLayout(raw,score,prepared.selectedTrack,api!.boundsLookup!,measurement);
     const width=Math.max(layout.width,...layout.fragments.map(part=>part.bounds.x+part.bounds.width));
     const height=Math.max(layout.height,...layout.fragments.map(part=>part.bounds.y+part.bounds.height));
     const fragments=layout.fragments.map(part=>`<g transform="translate(${part.bounds.x} ${part.bounds.y})">${part.svg}</g>`).join('');
     const fontSize=api!.settings.display.resources.engravingSettings.musicFontSize??34;
     const style=`<defs><style>@font-face{font-family:alphaTab;src:url('${musicFont}') format('woff2')}.at{font-family:alphaTab;font-size:${fontSize}px;font-weight:normal;font-style:normal}</style></defs>`;
     finish(null,{width,height,svg:`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${style}${fragments}</svg>`});
    }catch(error){finish(error instanceof Error?error:new Error('预览生成失败'));}
   });
   output.begin(stored.document.id,0);api.renderScore(prepared.score,[prepared.selectedTrack]);
  }catch(error){finish(error instanceof Error?error:new Error('预览生成失败'));}
 });
}
