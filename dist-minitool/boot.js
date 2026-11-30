/**
 * 小工具启动引导（经典脚本，先于 app.js 执行）
 *   1. 容器不提供 localStorage：这里用内存表顶上，并桥接到 window.xhs.miniTool 的 Storage
 *   2. 先把容器 Storage 里的旧数据水合进内存，再加载 app.js —— 业务的同步读写因此拿到的是真实存档
 *   3. 写入节流 250ms 回写；页面隐藏时立即冲刷
 * 容器没有 Storage（低版本、非小工具环境）时退化为纯内存，不读写任何浏览器存储。
 */
(function () {
  var mem = Object.create(null);
  var dirty = Object.create(null);
  var timer = 0;
  var flushedAt = 0;

  function api() {
    var xhs = window.xhs;
    var mt = xhs && xhs.miniTool;
    return mt && typeof mt.getStorage === 'function' && typeof mt.setStorage === 'function' ? mt : null;
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = 0; }
    var mt = api();
    if (!mt) return;
    var keys = Object.keys(dirty);
    if (!keys.length) return;
    dirty = Object.create(null);
    flushedAt = Date.now();
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = mem[k];
      try {
        if (v === undefined) mt.removeStorage({ key: k });
        else mt.setStorage({ key: k, data: String(v) });
      } catch (e) { /* 写不进：本次只留在内存里 */ }
    }
  }

  function mark(k) {
    dirty[k] = 1;
    if (!timer) timer = setTimeout(flush, 250);
  }

  var shim = {
    getItem: function (k) { k = String(k); return k in mem ? mem[k] : null; },
    setItem: function (k, v) { k = String(k); mem[k] = String(v); mark(k); },
    removeItem: function (k) { k = String(k); if (!(k in mem)) return; delete mem[k]; mark(k); },
    clear: function () { for (var k in mem) { delete mem[k]; mark(k); } },
    key: function (i) { var ks = Object.keys(mem); return i >= 0 && i < ks.length ? ks[i] : null; }
  };
  try {
    Object.defineProperty(shim, 'length', { get: function () { return Object.keys(mem).length; } });
  } catch (e) { /* 极老内核：length 不可用，业务不用它 */ }

  try {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: shim });
  } catch (e) {
    try { window.localStorage = shim; } catch (e2) { /* 无妨 */ }
  }

  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); });

  function loadApp() {
    var s = document.createElement('script');
    s.src = './app.js';
    s.async = false;
    document.body.appendChild(s);
  }

  var mt = api();
  if (!mt || typeof mt.getStorageInfo !== 'function' || typeof mt.getStorage !== 'function') {
    loadApp();
    return;
  }

  var started = false;
  function start() { if (started) return; started = true; loadApp(); }
  // 存储读得慢也不能卡住入园
  setTimeout(start, 800);

  try {
    mt.getStorageInfo({}).then(function (info) {
      var keys = (info && info.keys) || [];
      var jobs = keys.map(function (k) {
        return mt.getStorage({ key: k }).then(function (r) {
          if (r && typeof r.data === 'string') mem[k] = r.data;
        }).catch(function () { /* 单个键读失败：当作没有 */ });
      });
      return Promise.all(jobs);
    }).then(start, start);
  } catch (e) { start(); }
})();
