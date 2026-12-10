import test from 'node:test';
import assert from 'node:assert/strict';
import { getChordDiagram } from '../src/chords.js';
import { bars } from '../src/model.js';

test('Cmaj7 指法按低音弦到高音弦排列，区分不弹、空弦与按弦', () => {
  const chord = getChordDiagram('Cmaj7');
  assert.deepEqual(chord.strings.map(s => s.fret), [null, 3, 2, 0, 0, 0]);
  assert.deepEqual(chord.strings.map(s => s.state), ['muted', 'fretted', 'fretted', 'open', 'open', 'open']);
  assert.deepEqual(chord.strings.map(s => s.x), [-20, -12, -4, 4, 12, 20]);
  assert.deepEqual(chord.strings.filter(s => s.state === 'fretted').map(s => s.y), [47, 37]);
});

test('示例曲中每种和弦都有六根弦和正确的常用开放指法', () => {
  const expected = {Cmaj7:[null,3,2,0,0,0],Am7:[null,0,2,0,1,0],Fmaj7:[null,null,3,2,1,0],G:[3,2,0,0,0,3]};
  for (const name of new Set(bars.map(bar => bar.name))) {
    const chord = getChordDiagram(name);
    assert.equal(chord.name, name);
    assert.equal(chord.strings.length, 6);
    assert.deepEqual(chord.strings.map(s => s.fret), expected[name]);
    assert.ok(chord.strings.filter(s => s.state === 'fretted').every(s => s.y > 22 && s.y < 62));
  }
});

test('没有指法的和弦返回空值，避免画出错误指法', () => {
  assert.equal(getChordDiagram('unknown'), null);
  assert.equal(getChordDiagram(), null);
});
