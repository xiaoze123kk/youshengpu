import {prepareLocalLibrary} from './private-library.mjs';
const enabled=process.argv.includes('--private');
const index=await prepareLocalLibrary({enabled,root:'artifacts/private-samples',output:'public/local-library'});
console.log(enabled?`已显式准备 ${index.length} 首本机私有曲谱，仅供当前本地验证。`:'正式构建已排除私有曲谱；仅保留空验证索引。');
