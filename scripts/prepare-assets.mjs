import { mkdir, copyFile, writeFile, readdir } from 'node:fs/promises';
import { importer, exporter, model } from '@coderline/alphatab';
import { bars } from '../src/model.js';
import { getChordDiagram } from '../src/chords.js';

await mkdir('public/samples', { recursive:true });
await mkdir('public/licenses', { recursive:true });
const music=bars.map(bar=>bar.notes.map(note=>`${note.fret}.${note.string+1}.8`).join(' ')).join(' | ');
const score=importer.ScoreLoader.loadAlphaTex(String.raw`\title "午后散步" \artist "原创验证曲" \tempo 80 \instrument 25 . `+music);
const staff=score.tracks[0].staves[0];
for(const name of new Set(bars.map(bar=>bar.name))) {
  const diagram=getChordDiagram(name);
  const chord=new model.Chord();chord.name=name;chord.firstFret=1;
  chord.strings=diagram.strings.map(string=>string.fret??-1).reverse();
  chord.showDiagram=true;chord.showName=true;chord.showFingering=false;
  staff.addChord(name,chord);
}
for(const bar of staff.bars)bar.voices[0].beats[0].chordId=bars[bar.index].name;
await writeFile('public/samples/afternoon.gp',new exporter.Gp7Exporter().export(score));
await writeFile('public/samples/README.txt','午后散步：项目原创验证曲。由 scripts/prepare-assets.mjs 使用原型数据生成真实 GP 格式，用于验证解析/指法/播放；不替代外部真实样本验收。\n');
await copyFile('node_modules/@coderline/alphatab/LICENSE','public/licenses/alphaTab-MPL-2.0.txt');
await copyFile('node_modules/@coderline/alphatab/dist/soundfont/LICENSE','public/licenses/SONiVOX-Apache-2.0.txt');
const fonts=await readdir('node_modules/@coderline/alphatab/dist/font');
for(const name of fonts.filter(x=>/license|ofl/i.test(x)))await copyFile(`node_modules/@coderline/alphatab/dist/font/${name}`,`public/licenses/Bravura-${name}`);
console.log('已准备原创 GP 验证曲与第三方许可证；字体和音色由 alphaTab Vite 插件本地打包。');
