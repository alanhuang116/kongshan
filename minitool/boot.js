/**
 * 小工具启动引导（经典脚本，先于 app.js 执行）
 *   1. 容器不提供 localStorage：这里用内存表顶上，并桥接到 window.xhs.miniTool 的 Storage
 *   2. 先把容器 Storage 里的旧数据水合进内存，再加载 app.js —— 业务的同步读写因此拿到的是真实存档
 *   3. 写入节流 250ms 回写本地；页面隐藏时立即冲刷
 *   4. 云存档（内测，9.51+）：按「小红书账号 × 小工具」隔离，同账号跨设备恢复。
 *      启动时与本地按时间戳对账（新的赢），本地变更后分钟级节流写云；未授权/低版本静默降级为纯本地。
 * 容器没有 Storage（低版本、非小工具环境）时退化为纯内存，不读写任何浏览器存储。
 */
(function () {
  var SAVE_KEY = 'anlewo:v1';        // 与 src/app/store.ts 的 KEY 一致
  var AT_KEY = 'anlewo:saveAt';      // 本地存档的最近修改时间（我们自己维护，云端对账用）
  var COLL = 'anlewo_save';          // 云存储 collection
  var PART_CHARS = 12000;            // 每片 1.2 万字符，CJK 也远低于单条 64KB 上限
  var CLOUD_INTERVAL = 60000;        // 云端写入最小间隔（接口按小工具×接口限频）

  var mem = Object.create(null);
  var dirty = Object.create(null);
  var timer = 0;

  function api() {
    var xhs = window.xhs;
    var mt = xhs && xhs.miniTool;
    return mt && typeof mt.getStorage === 'function' && typeof mt.setStorage === 'function' ? mt : null;
  }
  function cloud() {
    var mt = api();
    return mt && typeof mt.queryCloudStorage === 'function' &&
      typeof mt.addCloudStorage === 'function' && typeof mt.updateCloudStorage === 'function' ? mt : null;
  }

  function flush() {
    if (timer) { clearTimeout(timer); timer = 0; }
    var mt = api();
    if (!mt) return;
    var keys = Object.keys(dirty);
    if (!keys.length) return;
    dirty = Object.create(null);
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
    if (k === SAVE_KEY) {
      mem[AT_KEY] = String(Date.now());
      dirty[AT_KEY] = 1;
      saveDirty = true;
      scheduleCloud();
    }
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

  window.addEventListener('pagehide', function () { flush(); pushCloud(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) { flush(); pushCloud(); } });

  /* ---------------- 云存档 ---------------- */

  var saveDirty = false;
  var cloudBlocked = false;   // 未授权（1006）或接口报错后不再重试，避免打扰玩家
  var cloudTimer = 0;
  var lastPush = 0;
  var pushing = false;

  function isDenied(e) {
    var code = e && (e.errCode !== undefined ? e.errCode : e.code);
    return Number(code) === 1006;
  }

  function queryAll(c) {
    var items = [];
    function page(cursor) {
      var q = { collection: COLL, limit: 100 };
      if (cursor) q.cursor = cursor;
      return Promise.resolve(c.queryCloudStorage(q)).then(function (r) {
        var list = (r && r.items) || [];
        items = items.concat(list);
        if (r && r.hasMore && r.nextCursor && items.length < 500) return page(r.nextCursor);
        return items;
      });
    }
    return page(null);
  }

  /** 启动对账：云端比本地新才覆盖；读失败就当没有云端，本地照常进游戏 */
  function pullCloud(done) {
    var c = cloud();
    if (!c) { done(); return; }
    var finished = false;
    var once = function () { if (!finished) { finished = true; done(); } };
    setTimeout(once, 1500); // 云端慢也不能卡住入园
    queryAll(c).then(function (items) {
      var meta = null, parts = [];
      for (var i = 0; i < items.length; i++) {
        var it = items[i], ct = it && it.content;
        if (!ct) continue;
        if (ct.kind === 'meta') meta = ct;
        else if (ct.kind === 'part') parts.push(ct);
      }
      if (!meta || !meta.at || !meta.parts) return once();
      var localAt = Number(mem[AT_KEY] || 0);
      if (meta.at <= localAt) return once();
      parts.sort(function (a, b) { return a.seq - b.seq; });
      if (parts.length < meta.parts) return once(); // 云端还没写全，不用它盖本地
      var text = '';
      for (var j = 0; j < meta.parts; j++) {
        if (!parts[j] || parts[j].seq !== j || typeof parts[j].data !== 'string') return once();
        text += parts[j].data;
      }
      mem[SAVE_KEY] = text;
      mem[AT_KEY] = String(meta.at);
      dirty[SAVE_KEY] = 1; dirty[AT_KEY] = 1; // 回写本地 Storage
      flush();
      once();
    }).catch(function (e) { if (isDenied(e)) cloudBlocked = true; once(); });
  }

  function scheduleCloud() {
    if (cloudBlocked || !cloud() || cloudTimer) return;
    var wait = Math.max(3000, lastPush + CLOUD_INTERVAL - Date.now());
    cloudTimer = setTimeout(function () { cloudTimer = 0; pushCloud(); }, wait);
  }

  function batch(call, items) {
    // 单批最多 100 条，这里按 50 一批串行，避免瞬时限频
    var i = 0;
    function next() {
      if (i >= items.length) return Promise.resolve();
      var slice = items.slice(i, i + 50);
      i += 50;
      return Promise.resolve(call(slice)).then(next);
    }
    return next();
  }

  function pushCloud() {
    var c = cloud();
    if (!c || cloudBlocked || pushing || !saveDirty) return;
    var text = mem[SAVE_KEY];
    if (typeof text !== 'string' || !text) return;
    pushing = true;
    saveDirty = false;
    lastPush = Date.now();
    var at = Number(mem[AT_KEY] || Date.now());

    var parts = [];
    for (var i = 0, seq = 0; i < text.length; i += PART_CHARS, seq++) {
      parts.push({ kind: 'part', seq: seq, data: text.slice(i, i + PART_CHARS) });
    }

    queryAll(c).then(function (items) {
      var metaId = '', partIds = [];
      for (var j = 0; j < items.length; j++) {
        var it = items[j], ct = it && it.content;
        if (!ct || !it.id) continue;
        if (ct.kind === 'meta') metaId = it.id;
        else if (ct.kind === 'part') partIds[ct.seq] = it.id;
      }
      // 先写分片、再写 meta：读者只看到完整的一代
      return batch(function (slice) {
        var adds = [], updates = [];
        for (var k = 0; k < slice.length; k++) {
          var p = slice[k];
          if (partIds[p.seq]) updates.push({ id: partIds[p.seq], content: p });
          else adds.push({ content: p });
        }
        var jobs = [];
        if (updates.length) jobs.push(c.updateCloudStorage({ collection: COLL, items: updates }));
        if (adds.length) jobs.push(c.addCloudStorage({ collection: COLL, items: adds }));
        return Promise.all(jobs);
      }, parts).then(function () {
        var meta = { kind: 'meta', at: at, parts: parts.length, bytes: text.length };
        if (metaId) return c.updateCloudStorage({ collection: COLL, items: [{ id: metaId, content: meta }] });
        return c.addCloudStorage({ collection: COLL, items: [{ content: meta }] });
      }).then(function () {
        // 这一代分片变少了，把多余的老分片清掉
        var surplus = [];
        for (var s = parts.length; s < partIds.length; s++) if (partIds[s]) surplus.push(partIds[s]);
        if (surplus.length && typeof c.removeCloudStorage === 'function') {
          return c.removeCloudStorage({ collection: COLL, ids: surplus }).catch(function () {});
        }
      });
    }).catch(function (e) {
      saveDirty = true; // 失败不丢：下次变更或退出时再试
      if (isDenied(e)) cloudBlocked = true;
    }).then(function () { pushing = false; });
  }

  /* ---------------- 启动 ---------------- */

  function loadApp() {
    var s = document.createElement('script');
    s.src = './app.js';
    s.async = false;
    document.body.appendChild(s);
  }

  var mt = api();
  if (!mt || typeof mt.getStorageInfo !== 'function') {
    loadApp();
    return;
  }

  var started = false;
  function start() { if (started) return; started = true; loadApp(); }
  // 存储读得慢也不能卡住入园
  setTimeout(start, 2500);

  try {
    mt.getStorageInfo({}).then(function (info) {
      var keys = (info && info.keys) || [];
      var jobs = keys.map(function (k) {
        return mt.getStorage({ key: k }).then(function (r) {
          if (r && typeof r.data === 'string') mem[k] = r.data;
        }).catch(function () { /* 单个键读失败：当作没有 */ });
      });
      return Promise.all(jobs);
    }).then(function () {
      // 本地水合完再对账云端，都好了才进游戏
      pullCloud(start);
    }, start);
  } catch (e) { start(); }
})();
