const test = require('node:test');
const assert = require('node:assert/strict');
const Room = require('../utils/lan-test/room');

test('测试页隐藏时不启动正反向测量，返回后仍能接受新测试', t => {
  let definition;
  global.wx = {getStorageSync() {}, setStorageSync() {}, getDeviceInfo: () => ({}), getAppBaseInfo: () => ({})};
  global.Page = value => { definition = value; };
  require('../pages/lan-test/index');
  const page = {...definition, data: structuredClone(definition.data),
    setData(data) { Object.assign(this.data, data); }};
  const packets = [];
  t.mock.method(Room.prototype, 'sendTo', (id, packet) => { packets.push(packet); return true; });
  page.onLoad();
  page.onShow();
  t.after(() => { page.leave(); page.onUnload(); delete global.Page; delete global.wx; });
  const peer = {id:'other',name:'设备二'};
  page.selectPeer({currentTarget:{dataset:{id:peer.id}}});
  page.setDirection({currentTarget:{dataset:{direction:'remote'}}});
  page.startTest({currentTarget:{dataset:{kind:'latency'}}});
  const command = packets.at(-1).run;
  page.onHide();
  page.receive({type:'test_start',run:'late',command,kind:'latency',count:30},peer);
  assert.equal(packets.at(-1).type, 'test_busy');
  assert.match(page.data.requestStatus, /中断/);
  page.receive({type:'test_command',run:'reverse',kind:'speed'},peer);
  assert.equal(packets.at(-1).type, 'test_command_ack');
  assert.equal(packets.at(-1).accepted, false);
  assert.equal(page.data.progress, null);
  page.onShow();
  page.receive({type:'test_start',run:'fresh',kind:'latency',count:30},peer);
  assert.equal(packets.at(-1).type, 'test_ready');
  assert.equal(packets.at(-1).run, 'fresh');
});
