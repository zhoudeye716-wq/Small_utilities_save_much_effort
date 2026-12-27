const test = require('node:test');
const assert = require('node:assert/strict');

let definition;
global.Page = value => { definition = value; };
require('../pages/timer/index');
delete global.Page;

function setup(t) {
  let now = 1000000;
  t.mock.method(Date, 'now', () => now);
  const store = {};
  global.wx = {
    getStorageSync: key => structuredClone(store[key]),
    setStorageSync: (key, value) => { store[key] = structuredClone(value); },
    getWindowInfo: () => ({windowWidth: 375})
  };
  t.after(() => { delete global.wx; });
  const page = {...definition, data: structuredClone(definition.data),
    setData(patch) { Object.assign(this.data, patch); }};
  page.onLoad();
  page.data.mode = 'board';
  page.visible = true;
  return {page, advance(ms) { now += ms; }};
}

const side = n => ({currentTarget: {dataset: {side: n}}});

for (const action of ['playChess', 'toggleChess']) {
  test('对战到零后、刷新前的' + (action === 'playChess' ? '换手' : '暂停') + '仍判当前一方超时', t => {
    const {page, advance} = setup(t);
    page.playChess(side(1));
    advance(300001);
    page[action](side(0));
    assert.equal(page.data.chess.running, -1);
    advance(500);
    page.tick();
    assert.equal(page.data.alert?.name, '玩家 A');
    assert.equal(page.data.alertQueue, 1);
    assert.equal(page.data.chess.displayB, '05:00');
  });
}

test('桌游刚好到零时点暂停，提醒仍出现且只出现一次', t => {
  const {page, advance} = setup(t);
  page.resetBoard();
  advance(60000);
  page.toggleBoard();
  advance(500);
  page.tick();
  assert.equal(page.data.alert?.name, '桌游计时');
  assert.equal(page.data.alertQueue, 1);
  assert.equal(page.data.board.running, false);
});

test('过期泡泡在刷新前被点按，仍进提醒队列，不会冻结在零秒', t => {
  const {page, advance} = setup(t);
  page.addTimer();
  advance(300050);
  page.pauseById(page.items[0].id);
  advance(500);
  page.tick();
  assert.equal(page.data.paused.length, 0);
  assert.equal(page.data.alert?.name, '计时 1');
});

test('截止前一毫秒仍可正常换手，暂停与继续保留双方剩余时间', t => {
  const {page, advance} = setup(t);
  page.playChess(side(1));
  advance(299999);
  page.playChess(side(0));
  advance(3000);
  page.toggleChess();
  advance(60000);
  page.toggleChess();
  assert.equal(page.data.chess.running, 1);
  assert.equal(page.data.chess.displayB, '04:57');
  assert.equal(page.data.alertQueue, 0);
});
