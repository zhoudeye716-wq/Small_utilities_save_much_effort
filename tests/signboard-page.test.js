const test = require('node:test');
const assert = require('node:assert/strict');
const defs = [];
global.Page = page => defs.push(page);
require('../pages/signboard-list/index');
require('../pages/signboard/index');
delete global.Page;

function setup(t, records) {
  global.wx = {
    getStorageSync: () => structuredClone(records),
    setStorageSync: (key, value) => { records = structuredClone(value); },
    getWindowInfo: () => ({windowWidth: 740, windowHeight: 360}),
    showToast() {}, showModal() {}
  };
  const [list, editor] = defs.map(d => ({
    ...d, data: structuredClone(d.data),
    setData(values) {
      for (const [key, value] of Object.entries(values)) {
        if (key.startsWith('dialog.')) this.data.dialog[key.slice(7)] = value;
        else this.data[key] = value;
      }
    }
  }));
  t.after(() => { editor.onUnload(); delete global.wx; });
  list.onShow();
  return {list, editor, records: () => records};
}

test('部分桌牌记录损坏时显示读取失败，保存不崩溃且不覆盖原列表', t => {
  const original = [null, {id: 'ok', text: '保留'}];
  const {list, editor, records} = setup(t, original);
  editor.onLoad({});
  editor.updateText({detail: {value: '测试'}});
  editor.saveButton();
  editor.confirmSave();
  assert.equal(list.data.invalid, true);
  assert.ok(editor.data.dialog.error);
  assert.deepEqual(records(), original);
});

test('仅顶层有文字的桌牌重新打开后保留原文，改颜色保存仍为同一条', t => {
  const {editor, records} = setup(t, [{id: 'a', name: '标题', text: '春夏\n秋冬'}]);
  editor.onLoad({id: 'a'});
  assert.deepEqual(editor.data.lines.map(l => l.text), ['春夏','秋冬']);
  editor.inputColor({detail: {value: 'Fa01bc'}});
  editor.saveButton();
  editor.confirmSave();
  assert.equal(records().length, 1);
  assert.equal(records()[0].config.text, '春夏\n秋冬');
  assert.equal(records()[0].config.color, '#fa01bc');
});

test('配置中有正文时优先用配置，存储写满仍保留编辑和原记录', t => {
  const original = [{id: 'a', text: '旧', config: {text: '新'}}];
  const {editor, records} = setup(t, original);
  editor.onLoad({id: 'a'});
  assert.equal(editor.data.text, '新');
  editor.updateText({detail: {value: '草稿'}});
  global.wx.setStorageSync = () => { throw Error('full'); };
  editor.saveButton();
  editor.confirmSave();
  assert.ok(editor.data.dialog.error);
  assert.equal(editor.data.text, '草稿');
  assert.deepEqual(records(), original);
});
