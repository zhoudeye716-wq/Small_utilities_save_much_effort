const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../utils/mahjong');

let definition;
global.Page = page => { definition = page; };
require('../pages/mahjong-session/index');
delete global.Page;

function setup(t, count = 4) {
  const session = engine.createSession();
  session.rulesVersion = 2;
  session.players = Array.from({length: count}, (_, i) => ({id: 'p' + i, name: '玩家' + i}));
  session.rounds = [engine.createRound(session.players.map(p => p.id), '50')];
  const store = {};
  global.wx = {
    getStorageSync: key => store[key],
    setStorageSync: (key, value) => { store[key] = structuredClone(value); },
    showToast() {}
  };
  t.after(() => { delete global.wx; });
  const page = {...definition, data: {...definition.data, expandedRoundId: session.rounds[0].id},
    setData(data) { Object.assign(this.data, data); }};
  page.refresh(session, false);
  const view = () => page.data.roundViews[0];
  const round = () => page.data.session.rounds[0];
  function event(i, channel, value) {
    return {currentTarget: {dataset: {index: 0, id: 'p' + i, channel}}, detail: {value}};
  }
  const press = key => page.pressScoreKey({currentTarget: {dataset: {key}}});
  function enter(i, channel, value) {
    page.openScorePad(event(i, channel));
    if (page.data.scorePad.value !== '-' || value.startsWith('-') || !value) press('清空');
    for (const key of value) press(key === '-' ? '−' : key);
    page.closeScorePad();
  }
  function sign(i, channel) {
    page.openScorePad(event(i, channel));
    press('−');
    page.closeScorePad();
  }
  return {page, view, round, event, store, press, enter, sign};
}

test('键盘负号位于 0 左侧，退格保留负号草稿，关闭后不再接收按键', t => {
  const {page, event, press, round} = setup(t);
  assert.deepEqual(page.data.scoreKeys.slice(-3), ['−','0','退格']);
  page.openScorePad(event(1, 'delta'));
  for (const key of ['−','2','3','退格']) press(key);
  assert.equal(page.data.scorePad.value, '-2');
  assert.equal(round().scores.p1, '48');
  press('退格');
  assert.equal(page.data.scorePad.value, '-');
  press('8');
  press('−');
  assert.equal(round().scores.p1, '58');
  page.closeScorePad();
  press('7');
  assert.equal(round().scores.p1, '58');
});

test('负号可在输入数字前后切换，两个输入框始终换算，清空不保留负号', t => {
  const {enter, sign, round, view, store} = setup(t);
  sign(0, 'delta');
  assert.equal(round().deltas.p0, '-');
  assert.equal(round().scores.p0, '');
  enter(0, 'delta', '65');
  assert.equal(round().scores.p0, '-15');
  assert.equal(round().deltas.p0, '-65');
  assert.equal(view().rows[0].fields[0].negative, true);
  assert.equal(view().rows[0].fields[0].value, '-15');
  sign(0, 'remaining');
  assert.equal(round().scores.p0, '15');
  assert.equal(round().deltas.p0, '-35');
  sign(0, 'delta');
  assert.equal(store.mahjongSessions[0].rounds[0].scores.p0, '85');
  sign(0, 'remaining');
  enter(0, 'remaining', '');
  assert.equal(round().scores.p0, '');
  assert.equal(round().deltas.p0, '');
  sign(0, 'remaining');
  sign(0, 'remaining');
  assert.equal(round().scores.p0, '');
});

test('最后一人显示两个参考值，未确认前不保存、不通过核对、不参与清算', t => {
  const {enter, view, page, event, store} = setup(t);
  enter(0, 'remaining', '90');
  enter(2, 'delta', '30');
  assert.ok(view().rows.every(row => !row.hint));
  enter(3, 'remaining', '40');
  const row = view().rows[1];
  assert.deepEqual(row.fields.map(f => f.placeholder), ['参考 -10', '参考 -60']);
  assert.ok(row.fields.every(f => f.value === ''));
  assert.equal(store.mahjongSessions[0].rounds[0].scores.p1, undefined);
  assert.equal(view().valid, false);
  assert.equal(engine.summarize(page.data.session, false).valid, false);
  page.applyScoreHint(event(1));
  assert.equal(view().valid, true);
  assert.equal(view().rows[1].hint, false);
  assert.equal(store.mahjongSessions[0].rounds[0].scores.p1, '-10');
  assert.deepEqual(engine.summarize(page.data.session, false).players.map(p => p.points), [40,-60,30,-10]);
});

test('仅计算本轮上场者，零值可见，改分和轮换后重新计算，手填不同分数照常报差额', t => {
  const {page, enter, view, event, round} = setup(t);
  enter(0, 'delta', '-10');
  enter(1, 'remaining', '60');
  enter(2, 'remaining', '100');
  assert.equal(view().rows[3].fields[0].placeholder, '参考 0');
  page.toggleRoundPlayer(event(2));
  assert.equal(view().rows[3].fields[1].placeholder, '参考 0');
  enter(0, 'delta', '-15');
  assert.equal(view().rows[3].fields[1].placeholder, '参考 +5');
  enter(3, 'remaining', '54');
  assert.match(view().message, /还差 1 点/);
  page.applyScoreHint(event(3));
  assert.equal(round().scores.p3, '54');
  enter(3, 'remaining', '');
  page.toggleRoundPlayer(event(1));
  assert.ok(view().rows.every(row => !row.hint));
});

test('负号草稿、无效初始点、溢出、重复参与者均不给出错误参考', t => {
  const {enter, sign, page, view, event} = setup(t, 3);
  enter(0, 'remaining', '20');
  enter(1, 'remaining', '30');
  sign(2, 'delta');
  assert.equal(view().rows[2].hint, false);
  sign(2, 'delta');
  const change = event(0, null, '');
  change.currentTarget.dataset.key = 'initial';
  page.updateRound(change);
  assert.equal(view().rows[2].hint, false);
  assert.equal(view().rows[0].fields[1].value, '');
  change.detail.value = '40';
  page.updateRound(change);
  assert.equal(view().rows[2].fields[0].placeholder, '参考 70');
  enter(0, 'remaining', '-9007199254740991');
  assert.equal(view().rows[2].hint, false);
  assert.equal(engine.validateRound({initial: 10, participants: ['a','a','b'], scores: {a: 10}}).hint, undefined);
});

test('六人旧记录没有 deltas 也可切换正负号，新小轮与上一轮互不影响', t => {
  const {page, view, sign, round} = setup(t, 6);
  round().scores = {p0: 30, p1: 50, p2: 50, p3: 50, p4: 50};
  page.refresh(page.data.session, false);
  sign(0, 'delta');
  assert.equal(round().scores.p0, '70');
  assert.equal(view().rows[5].fields[0].placeholder, '参考 30');
  page.addRound();
  assert.ok(page.data.roundViews[1].rows.every(row => !row.hint));
  assert.equal(view().rows[5].hint, true);
});

test('初始点数留空时先录输赢，逐位补填初始点数不丢草稿，已知剩余点数不变', t => {
  const {page, event, enter, sign, view, round, store} = setup(t, 4);
  function initial(value) {
    const change = event(0, null, value);
    change.currentTarget.dataset.key = 'initial';
    page.updateRound(change);
  }
  initial('');
  enter(0, 'delta', '-15');
  enter(1, 'remaining', '65');
  sign(2, 'delta');
  initial('5');
  initial('50');
  assert.equal(round().scores.p0, '35');
  assert.equal(round().scores.p1, '65');
  assert.equal(view().rows[1].fields[1].value, '15');
  assert.equal(store.mahjongSessions[0].rounds[0].deltas.p2, '-');
  assert.equal(view().rows[3].hint, false);
  enter(2, 'delta', '5');
  assert.equal(view().rows[3].fields[0].placeholder, '参考 55');
  initial('60');
  assert.equal(round().scores.p0, '35');
  assert.equal(view().rows[0].fields[1].value, '-25');
});
