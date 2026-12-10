import test from 'node:test';
import assert from 'node:assert/strict';
import { clampStep, getPage, getVisiblePages, movePage, getLayout, formatTime, noteAt, TOTAL_STEPS, STEPS_PER_PAGE } from '../src/model.js';

test('定位始终位于曲谱内，异常输入回到开头', () => {
  assert.equal(clampStep(-5), 0);
  assert.equal(clampStep(TOTAL_STEPS), TOTAL_STEPS - 1);
  assert.equal(clampStep(12.8), 12);
  assert.equal(clampStep(NaN), 0);
  assert.equal(clampStep(Infinity), 0);
});
test('播放跨页与双页成组映射正确', () => {
  assert.equal(getPage(STEPS_PER_PAGE - 1), 0);
  assert.equal(getPage(STEPS_PER_PAGE), 1);
  assert.equal(getPage(32, 32), 1);
  assert.equal(getPage(16, 16), 1);
  assert.deepEqual(getVisiblePages(1, 2), [0, 1]);
  assert.deepEqual(getVisiblePages(2, 2), [2, 3]);
  assert.deepEqual(getVisiblePages(3, 1), [3]);
  assert.deepEqual(getVisiblePages(4, 2, 5), [4]);
});
test('翻页边界和单页切换不产生无效页', () => {
  assert.equal(movePage(0, -1, 2), 0);
  assert.equal(movePage(0, 1, 2), 2);
  assert.equal(movePage(2, 1, 2), 2);
  assert.equal(movePage(1, 1, 1), 2);
  assert.equal(movePage(4, 1, 2, 5), 4);
  assert.equal(movePage(4, 1, 2, 8), 6);
});
test('桌面双页与手机横竖屏使用可用宽度决定布局', () => {
  assert.equal(getLayout(1280, 800, 'auto'), 2);
  assert.equal(getLayout(393, 852, 'auto'), 1);
  assert.equal(getLayout(852, 393, 'auto'), 2);
  assert.equal(getLayout(393, 852, 'double'), 1);
  assert.equal(getLayout(1280, 800, 'single'), 1);
  assert.equal(getLayout(852, 393, 'double'), 2);
});
test('平板横屏优先双页、竖屏优先单页，并允许手动选择双页', () => {
  assert.equal(getLayout(1280, 800, 'auto', 'tablet'), 2);
  assert.equal(getLayout(800, 1280, 'auto', 'tablet'), 1);
  assert.equal(getLayout(800, 1280, 'double', 'tablet'), 2);
  assert.equal(getLayout(1280, 800, 'single', 'tablet'), 1);
  assert.equal(getLayout(800, 1280, 'auto', 'windows'), 2);
  assert.equal(getLayout(393, 852, 'auto', 'phone'), 1);
});
test('时间格式能显示开头和完整曲目时长', () => {
  assert.equal(formatTime(0), '00:00');
  assert.equal(formatTime(96), '01:36');
});
test('示例谱面的弦品位置对应实际发声音高', () => {
  assert.equal(noteAt(0), 43);
  assert.equal(noteAt(3), 64);
  assert.equal(noteAt(-1), 43);
  assert.equal(noteAt(129), 57);
});
