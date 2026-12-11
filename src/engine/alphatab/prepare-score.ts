import type {model} from '@coderline/alphatab';
import type {ScoreCapabilities} from '../../core/contracts';
import {inspectGuitarPro,inspectScore,type ScoreSummary} from './inspect';
import {readYopuPackage} from '../../sources/yopu/package';
import {readYopuScore} from '../../sources/yopu/score';
import {validateYopuCompleteness} from '../../sources/yopu/completeness';
import {convertYopuScore,createYopuDisplayScore} from './yopu';

export interface PreparedScore {score:model.Score; displayScore?:model.Score; selectedTrack:number; summary:ScoreSummary;}
export function prepareScore(bytes:Uint8Array,name:string,metadata?:Record<string,unknown>):{prepared:PreparedScore;title:string;barCount:number;capabilities:ScoreCapabilities} {
 const pack=/\.json$/i.test(name)?readYopuPackage(bytes):null;
 const source=pack?readYopuScore(pack.bytes):null;
 const prepared:PreparedScore=pack?inspectScore(convertYopuScore(source!,pack.title),name):inspectGuitarPro(bytes,name);
 if(source)prepared.displayScore=createYopuDisplayScore(source,prepared.score);
 if(pack)validateYopuCompleteness(metadata??pack.metadata,prepared.summary.barCount);
 return {prepared,title:prepared.summary.title,barCount:prepared.summary.barCount,capabilities:{canRender:true,canPlay:prepared.summary.noteCount>0}};
}
