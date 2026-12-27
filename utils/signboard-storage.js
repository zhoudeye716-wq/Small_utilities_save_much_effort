'use strict';

var KEY = 'savedSignboards';

function read() {
  try {
    var value = wx.getStorageSync(KEY);
    if (value === '' || value === null || value === undefined) return { ok: true, items: [] };
    var valid = Array.isArray(value) && value.every(function (item) {
      return item && typeof item.id === 'string' && item.id &&
        (item.config === undefined || (item.config && typeof item.config === 'object' && !Array.isArray(item.config)));
    });
    return valid ? { ok: true, items: value } : { ok: false, items: [] };
  } catch (error) { return { ok: false, items: [] }; }
}

function save(items) {
  try { wx.setStorageSync(KEY, items); return true; } catch (error) { return false; }
}

module.exports = { read: read, save: save };
