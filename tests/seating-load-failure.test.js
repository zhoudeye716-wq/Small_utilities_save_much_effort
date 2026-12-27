const test = require('node:test');
const assert = require('node:assert/strict');

for (const route of ['seating-editor', 'seating-export']) {
  test(route + ' 读取失败时保留错误提示，不继续初始化画布', t => {
    let page;
    global.Page = config => { page = {...config, data: structuredClone(config.data)}; };
    global.wx = {showModal() {}, createSelectorQuery() { assert.fail('读取失败后不应查询画布'); }};
    t.after(() => { delete global.Page; delete global.wx; });
    require('../pages/' + route + '/index');
    page.setData = patch => Object.assign(page.data, patch);
    page.getStore = () => ({load() { throw Error('ENOENT'); }});
    page.onLoad({id: 'missing'});
    assert.match(page.data.loadError, /无法读取/);
    page.onReady();
    page.onUnload();
  });
}
