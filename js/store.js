/* ===== 저장소 (Store) =====
   앱 데이터를 IndexedDB에 저장한다. 브라우저 기본 저장소(localStorage, 약 5MB)보다 훨씬 많이 담을 수 있다.
   - 앱은 Store.getItem / setItem / removeItem 을 localStorage와 똑같이 동기적으로 쓴다.
   - 시작할 때 IndexedDB 내용을 메모리로 모두 불러오고(Store.ready), 쓰기는 모아서 IndexedDB에 저장한다.
   - 처음 실행 시 기존 localStorage 데이터를 IndexedDB로 옮긴다(원본은 백업으로 남겨둔다).
   - IndexedDB를 쓸 수 없는 환경(일부 사생활 보호 모드 등)에서는 localStorage로 동작한다. */
(function () {
  var DB_NAME = "epicrew", STORE_NAME = "kv", MIGRATED_KEY = "__migratedFromLocalStorage";
  // 창을 닫거나 새로고침하는 순간에는 IndexedDB 쓰기가 끝나기 전에 페이지가 사라질 수 있다.
  // 그래서 그때 아직 저장이 끝나지 않은 값을 localStorage(즉시 저장됨)에 임시로 적어 두고, 다음 실행 때 다시 반영한다.
  var JOURNAL_KEY = "__epicrew_pending";
  var cache = new Map(), dirty = new Map(), pending = new Map(), db = null, timer = null, mode = "indexeddb";

  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }

  function openDB() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error("no indexedDB")); return; }
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE_NAME); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
      r.onblocked = function () { rej(new Error("indexedDB blocked")); };
    });
  }

  function loadAll() {
    return new Promise(function (res, rej) {
      var cur = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).openCursor();
      cur.onsuccess = function () { var c = cur.result; if (c) { cache.set(String(c.key), c.value); c.continue(); } else res(); };
      cur.onerror = function () { rej(cur.error); };
    });
  }

  function migrateFromLocalStorage() {
    if (cache.has(MIGRATED_KEY)) return;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k != null && k !== JOURNAL_KEY && !cache.has(k)) { cache.set(k, localStorage.getItem(k)); dirty.set(k, localStorage.getItem(k)); }
      }
    } catch (_) {}
    cache.set(MIGRATED_KEY, new Date().toISOString());
    dirty.set(MIGRATED_KEY, cache.get(MIGRATED_KEY));
    flush();
  }

  function flush() {
    clearTimeout(timer); timer = null;
    if (!db || !dirty.size) return;
    var batch = dirty; dirty = new Map();
    try {
      var tx = db.transaction(STORE_NAME, "readwrite"), os = tx.objectStore(STORE_NAME);
      batch.forEach(function (v, k) { pending.set(k, v); if (v === null) os.delete(k); else os.put(v, k); });
      tx.oncomplete = function () {
        batch.forEach(function (v, k) { if (pending.get(k) === v) pending.delete(k); });
        if (!pending.size && !dirty.size) { try { localStorage.removeItem(JOURNAL_KEY); } catch (_) {} }
      };
      tx.onerror = function () { console.error("[Store] 저장 실패", tx.error); batch.forEach(function (v, k) { if (!dirty.has(k)) dirty.set(k, v); }); };
    } catch (e) { console.error("[Store] 저장 실패", e); batch.forEach(function (v, k) { if (!dirty.has(k)) dirty.set(k, v); }); }
  }
  // 페이지가 사라지기 직전: 남은 쓰기를 보내고, 아직 끝나지 않은 값은 localStorage에 임시로 적어 둔다.
  function flushOnExit() {
    if (mode !== "indexeddb" || !db) return;
    flush();
    if (!pending.size) return;
    var list = []; pending.forEach(function (v, k) { list.push([k, v]); });
    try { localStorage.setItem(JOURNAL_KEY, JSON.stringify(list)); } catch (e) { console.warn("[Store] 임시 저장 실패", e); }
  }
  // 지난번에 끝나지 못한 쓰기가 있으면 다시 반영한다.
  function replayJournal() {
    var raw = null; try { raw = localStorage.getItem(JOURNAL_KEY); } catch (_) {}
    if (!raw) return;
    try {
      JSON.parse(raw).forEach(function (e) {
        var k = String(e[0]), v = e[1];
        if (v === null) cache.delete(k); else cache.set(k, String(v));
        dirty.set(k, v === null ? null : String(v));
      });
    } catch (e) { console.warn("[Store] 임시 저장 복구 실패", e); }
    try { localStorage.removeItem(JOURNAL_KEY); } catch (_) {}
    flush();
  }
  function schedule() { if (!timer) timer = setTimeout(flush, 150); }

  var Store = {
    get mode() { return mode; },
    getItem: function (k) {
      if (mode === "local") { try { return localStorage.getItem(k); } catch (_) { return null; } }
      k = String(k); return cache.has(k) ? cache.get(k) : null;
    },
    setItem: function (k, v) {
      if (mode === "local") { localStorage.setItem(k, v); return; }
      k = String(k); v = String(v); cache.set(k, v); dirty.set(k, v); schedule();
    },
    removeItem: function (k) {
      if (mode === "local") { try { localStorage.removeItem(k); } catch (_) {} return; }
      k = String(k); cache.delete(k); dirty.set(k, null); schedule();
    },
    flush: flush,
    // 저장된 모든 키 (백업용)
    keys: function () {
      if (mode === "local") { try { return Object.keys(localStorage); } catch (_) { return []; } }
      return Array.from(cache.keys());
    },
    // 남은 쓰기가 IndexedDB에 다 들어갈 때까지 기다린다 (복원 후 새로고침 전에 사용)
    settle: function () {
      flush();
      return new Promise(function (res) {
        var t0 = Date.now();
        (function wait() { if ((!pending.size && !dirty.size) || Date.now() - t0 > 5000) { flushOnExit(); res(); } else setTimeout(wait, 50); })();
      });
    }
  };

  Store.ready = openDB()
    .then(function (d) { db = d; return loadAll(); })
    .then(migrateFromLocalStorage)
    .then(replayJournal)
    .catch(function (e) { console.warn("[Store] IndexedDB를 쓸 수 없어 localStorage로 동작합니다.", e); mode = "local"; });

  // 탭을 닫거나 숨길 때 남은 쓰기를 바로 저장한다.
  window.addEventListener("pagehide", flushOnExit);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flushOnExit(); });

  window.Store = Store;
})();
