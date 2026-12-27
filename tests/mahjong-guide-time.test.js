const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('../utils/mahjong');
const roster = require('../utils/mahjong-roster');

let guide, picker;
global.Page = config => { guide = config; };
global.Component = config => { picker = config; };
require('../pages/mahjong-guide/index');
require('../components/mahjong-time/index');
delete global.Page;
delete global.Component;

function setData(values) {
  for (const [key, value] of Object.entries(values)) {
    if (key.startsWith('dialog.')) this.data.dialog[key.slice(7)] = value;
    else this.data[key] = value;
  }
}

function setup(t) {
  const store = {};
  global.wx = {
    getStorageSync: key => structuredClone(store[key]),
    setStorageSync: (key, value) => { store[key] = structuredClone(value); },
    showToast() {}, redirectTo({complete}) { complete(); }
  };
  t.after(() => { delete global.wx; });
  const page = {...guide, data: structuredClone(guide.data), setData};
  page.onLoad();
  return {page, store};
}

const event = dataset => ({currentTarget: {dataset}});
const input = value => ({detail: {value}});

test('新手引导满六人时新增昵称仍入库，不自动选中第七人，换人后能开局', t => {
  const {page, store} = setup(t);
  for (const value of ['小五', '小六', '小七']) {
    page.openAddPlayer();
    page.changeDialogValue(input(value));
    page.savePlayer();
  }
  assert.deepEqual(roster.read().players.map(p => p.name), ['小五', '小六', '小七']);
  assert.deepEqual(page.data.players.map(p => p.present), [true,true,true,true,true,true,false]);
  const [first,,,,,,seventh] = page.data.players;
  page.togglePresent(event({id: first.id}));
  page.togglePresent(event({id: seventh.id}));
  page.next();
  page.goToPlaying();
  page.togglePlaying(event({id: seventh.id}));
  page.next();
  page.finish();
  assert.equal(store.mahjongSessions[0].players.filter(p => p.active).length, 6);
  assert.ok(store.mahjongSessions[0].rounds[0].participants.includes(seventh.id));
});

test('跨年滚轮选择次日时间，取消不提交，交叉在场时段只算一次且分摊到分', t => {
  const {page, store} = setup(t);
  page.goToPlaying();
  page.next();
  const startAt = new Date(2026,11,31,23,30).getTime();
  const endAt = new Date(2027,0,1,1,30).getTime();
  const component = {...picker.methods, data: structuredClone(picker.data), setData,
    properties: {startAt, endAt: null},
    triggerEvent(name, detail) { page.changeTime({detail}); }};
  component.editTime(event({kind: 'end'}));
  component.cancelEdit();
  assert.equal(page.data.timeModified, false);
  component.editTime(event({kind: 'end'}));
  component.changeDate(input('2026-12-31'));
  component.changeWheel(input([49, 150]));
  component.confirmEdit();
  assert.equal(page.data.startAt, startAt);
  assert.equal(page.data.endAt, endAt);
  picker.observers['startAt, endAt'].call(component, startAt, endAt);
  assert.equal(component.data.nextDay, true);
  page.choosePayer(event({id: page.data.players[0].id}));
  page.updateFee(input('7.01'));
  page.finish();
  const session = store.mahjongSessions[0];
  session.players[3].attendance = [
    {start: startAt, end: startAt+2700000},
    {start: startAt+1800000, end: startAt+3600000}
  ];
  const totals = engine.getFeeTotals(session);
  assert.equal(totals.valid, true);
  assert.deepEqual(session.players.map(p => totals.shares[p.id]), [201,200,200,100]);
  assert.equal(totals.paid[session.players[0].id], 701);
});
