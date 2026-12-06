/* ===== 저장소 (Store) =====
   앱 데이터를 IndexedDB에 저장한다. 브라우저 기본 저장소(localStorage, 약 5MB)보다 훨씬 많이 담을 수 있다.
   - 앱은 Store.getItem / setItem / removeItem 을 localStorage와 똑같이 동기적으로 쓴다.
   - 시작할 때 IndexedDB 내용을 메모리로 모두 불러오고(Store.ready), 쓰기는 모아서 IndexedDB에 저장한다.
   - 처음 실행 시 기존 localStorage 데이터를 IndexedDB로 옮긴다(원본은 백업으로 남겨둔다).
   - IndexedDB를 쓸 수 없는 환경(일부 사생활 보호 모드 등)에서는 localStorage로 동작한다. */
(function () {
  var DB_NAME = "epicrew", STORE_NAME = "kv", MIGRATED_KEY = "__migratedFromLocalStorage";
  var cache = new Map(), dirty = new Map(), db = null, timer = null, mode = "indexeddb";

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
        if (k != null && !cache.has(k)) { cache.set(k, localStorage.getItem(k)); dirty.set(k, localStorage.getItem(k)); }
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
      batch.forEach(function (v, k) { if (v === null) os.delete(k); else os.put(v, k); });
      tx.onerror = function () { console.error("[Store] 저장 실패", tx.error); batch.forEach(function (v, k) { if (!dirty.has(k)) dirty.set(k, v); }); };
    } catch (e) { console.error("[Store] 저장 실패", e); batch.forEach(function (v, k) { if (!dirty.has(k)) dirty.set(k, v); }); }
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
    flush: flush
  };

  Store.ready = openDB()
    .then(function (d) { db = d; return loadAll(); })
    .then(migrateFromLocalStorage)
    .catch(function (e) { console.warn("[Store] IndexedDB를 쓸 수 없어 localStorage로 동작합니다.", e); mode = "local"; });

  // 탭을 닫거나 숨길 때 남은 쓰기를 바로 저장한다.
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });

  window.Store = Store;
})();
