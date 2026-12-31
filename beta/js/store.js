/* ===== 저장소 (Store) =====
   앱 데이터를 IndexedDB에 저장한다. 브라우저 기본 저장소(localStorage, 약 5MB)보다 훨씬 많이 담을 수 있다.
   - 앱은 Store.getItem / setItem / removeItem 을 localStorage와 똑같이 동기적으로 쓴다.
   - 시작할 때 IndexedDB 내용을 메모리로 모두 불러오고(Store.ready), 쓰기는 모아서 IndexedDB에 저장한다.
   - 처음 실행 시 기존 localStorage 데이터를 IndexedDB로 옮긴다(원본은 백업으로 남겨둔다).
   - ★ 원본 파일(그림·영상·소리)은 시작할 때 읽지 않는다(2026-12-31). 이름만 알아 두고, 쓸 때 Store.load(키)로 하나씩 읽는다.
       · "epicrew_media.<mid>"  라이브러리 파일·영상·소리·룩 참고 이미지
       · "epicrew_pic.<해시-크기-종류>"  작품 안의 그림. 작품 데이터에는 그림 대신 짧은 표시(TOKEN)만 남는다(slim).
       · 이 키들은 Store.getItem이 null을 줄 수 있다. 있는지는 Store.has, 내용은 await Store.load. 화면 표시는 js/lazy.js가 한다.
   - IndexedDB를 쓸 수 없는 환경(일부 사생활 보호 모드 등)에서는 localStorage로 동작한다.

   ── 데이터 보호 장치 ──
   1) 데이터 버전(SCHEMA_VERSION)과 이주(MIGRATIONS)
      코드를 고치다가 저장 형식을 바꿔야 할 때는 기존 데이터를 버리지 말고,
      아래 MIGRATIONS 목록에 "옛 형식 → 새 형식" 변환을 한 칸 추가하고 SCHEMA_VERSION을 1 올린다.
      앱이 시작될 때 자동으로 변환하고, 변환 직전에 스냅샷을 남긴다.
   2) 자동 스냅샷: 하루 한 번, 그리고 가져오기·이주·클라우드 덮어쓰기 직전에 전체 데이터를 복사해 둔다(최근 SNAP_KEEP개).
   3) 전체 백업 내보내기 / 가져오기: Store.exportBackup() / Store.importBackup(). */
(function () {
  var TRIAL = window.EPI_TRIAL || null;   // 시험판이면 저장 이름을 따로 쓴다(js/trial.js)
  var DB_NAME = TRIAL ? TRIAL.db : "epicrew", STORE_NAME = "kv", SNAP_STORE = "snapshots", DB_VERSION = 2;
  var MIGRATED_KEY = "__migratedFromLocalStorage", SCHEMA_KEY = "__schemaVersion", MODTIME_KEY = "__modTimes";
  var SCHEMA_VERSION = 6, SNAP_KEEP = 5, BACKUP_FORMAT = "epicrew-backup";
  // 백업/클라우드에서 기본으로 빼는 키: API 키(비밀)와 내부 관리용 키.
  var SECRET_KEYS = ["epicrew_apikeys", "epicrew_cloud"];

  /* 데이터 형식 변환 목록. 예)
     { to: 2, note: "장면에 mood 필드 추가", run: function (S) {
         var d = JSON.parse(S.get("sceneWorkspace.save.v2") || "null"); if (!d) return;
         d.scenarios.forEach(function (sc) { sc.scenes.forEach(function (s) { if (s.mood == null) s.mood = ""; }); });
         S.set("sceneWorkspace.save.v2", JSON.stringify(d)); } } */
  var MIGRATIONS = [
    // v2 (2026-12-16): 타임라인 소리. 이야기마다 tlAudio=[{id,mid,name,start,dur}] (없으면 빈 목록으로 읽음),
    // 소리 파일은 키 "epicrew_media.<mid>"(data:audio/…). 옛 데이터는 고칠 것이 없어 그대로 둔다.
    { to: 2, note: "타임라인 소리(tlAudio, epicrew_media.*) 추가", run: function () {} },
    // v3 (2026-12-16): 어셋(폴더·파일 보관함). 작품 데이터에 projectFiles={folders,items} (없으면 빈 보관함으로 읽음),
    // 파일 내용은 소리와 같은 키 "epicrew_media.<mid>"(data:…). 옛 데이터는 고칠 것이 없어 그대로 둔다.
    { to: 3, note: "어셋 폴더·파일(projectFiles) 추가", run: function () {} },
    // v4 (2026-12-16): 룩 가이드. projectMeta.looks=[{id,name,desc,refs:[{id,mid,name,type,size}],ts}], projectMeta.lookId(적용 룩).
    // 예전 시리즈 스타일(projectMeta.seriesStyle)은 '기본 룩'(id lk_base)으로 옮겨 적용한다. seriesStyle은 적용 룩 설명의 복사본으로 남는다.
    // 참고 이미지 내용은 어셋과 같은 키 "epicrew_media.<mid>". (앱도 작품을 열 때 같은 변환을 한다 — 클라우드에서 옛 형식이 와도 안전)
    { to: 4, note: "룩 가이드(projectMeta.looks) 추가, 시리즈 스타일을 기본 룩으로", run: function (S) {
      S.keys().forEach(function (k) {
        if (k.indexOf("epicrew_project.") !== 0) return;
        var d; try { d = JSON.parse(S.get(k) || "null"); } catch (_) { return; }
        if (!d || typeof d !== "object" || !d.projectMeta || Array.isArray(d.projectMeta.looks)) return;
        var m = d.projectMeta, old = String(m.seriesStyle || "").trim();
        m.looks = old ? [{ id: "lk_base", name: "기본 룩", desc: old, refs: [], ts: Date.now() }] : [];
        m.lookId = old ? "lk_base" : "";
        S.set(k, JSON.stringify(d));
      }); } },
    // v5 (2026-12-17): 어셋을 모든 작품 공용으로. 작품 데이터의 projectFiles와 휴지통의 afile/afolder 항목을
    // 공용 키 "epicrew_assets.v1" = {folders, items, trash} 로 옮긴다(파일 내용 epicrew_media.*는 그대로).
    // 어셋이 있던 작품이 둘 이상이면 작품마다 '작품 이름' 폴더로 묶는다. (앱도 작품을 열 때 같은 일을 한다 — fpAdopt)
    { to: 5, note: "어셋을 모든 작품 공용(epicrew_assets.v1)으로 옮김", run: function (S) {
      var A; try { A = JSON.parse(S.get("epicrew_assets.v1") || "null"); } catch (_) { A = null; }
      A = A && typeof A === "object" ? A : {};
      A.folders = Array.isArray(A.folders) ? A.folders : []; A.items = Array.isArray(A.items) ? A.items : []; A.trash = Array.isArray(A.trash) ? A.trash : [];
      var titles = {}; try { (JSON.parse(S.get("epicrew_projects.v1") || "null") || {}).items.forEach(function (x) { titles[x.id] = x.title; }); } catch (_) {}
      var found = [];
      S.keys().forEach(function (k) {
        if (k.indexOf("epicrew_project.") !== 0) return;
        var d; try { d = JSON.parse(S.get(k) || "null"); } catch (_) { return; }
        if (!d || typeof d !== "object") return;
        var pf = d.projectFiles || {}, tr = Array.isArray(d.trash) ? d.trash : [];
        var old = tr.filter(function (t) { return t && (t.kind === "afile" || t.kind === "afolder"); });
        if (!d.projectFiles && !old.length) return;
        found.push({ title: String(d.projectTitle || titles[k.slice(16)] || "").trim(), folders: Array.isArray(pf.folders) ? pf.folders : [], items: Array.isArray(pf.items) ? pf.items : [], trash: old });
        delete d.projectFiles; d.trash = tr.filter(function (t) { return old.indexOf(t) < 0; });
        S.set(k, JSON.stringify(d));
      });
      var withFiles = found.filter(function (f) { return f.folders.length || f.items.length; });
      var wrapEach = withFiles.length > 1 || A.folders.length || A.items.length;
      found.forEach(function (f, n) {
        var wrap = null;
        if (wrapEach && (f.folders.length || f.items.length)) {
          wrap = { id: "fd_mig" + Date.now().toString(36) + n, name: f.title || "작품 " + (n + 1), parent: null, ts: Date.now() };
          A.folders.push(wrap);
        }
        var ids = {}; f.folders.forEach(function (x) { if (x && x.id) ids[x.id] = 1; });
        f.folders.forEach(function (x) { if (!x || !x.id) return; if (!x.parent || !ids[x.parent]) x.parent = wrap ? wrap.id : null; A.folders.push(x); });
        f.items.forEach(function (x) { if (!x || !x.id || !x.mid) return; if (!x.folder || !ids[x.folder]) x.folder = wrap ? wrap.id : null; A.items.push(x); });
        f.trash.forEach(function (t) { A.trash.push(t); });
      });
      if (found.length) S.set("epicrew_assets.v1", JSON.stringify(A));
    } },
    // v6 (2026-12-16): 레퍼런스(링크 즐겨찾기, 모든 작품 공용) 새 키 "epicrew_refs.v1" = {folders, items, trash}.
    // 새 키만 생겨서 옛 데이터는 고칠 것이 없다. 레퍼런스 기능은 2026-12-22에 삭제(저장된 링크는 지우지 않고 남겨 둠).
    { to: 6, note: "레퍼런스(epicrew_refs.v1) 추가", run: function () {} },
  ];

  // 창을 닫거나 새로고침하는 순간에는 IndexedDB 쓰기가 끝나기 전에 페이지가 사라질 수 있다.
  // 그래서 그때 아직 저장이 끝나지 않은 값을 localStorage(즉시 저장됨)에 임시로 적어 두고, 다음 실행 때 다시 반영한다.
  var JOURNAL_KEY = TRIAL ? TRIAL.journalKey : "__epicrew_pending";
  var cache = new Map(), dirty = new Map(), pending = new Map(), db = null, timer = null, mode = "indexeddb";
  var listeners = [], locked = false, modTimes = {};

  var MEDIA_PREFIX = "epicrew_media.", PIC_PREFIX = "epicrew_pic.";
  function isMedia(k) { return k.indexOf(MEDIA_PREFIX) === 0; }
  function isPic(k) { return k.indexOf(PIC_PREFIX) === 0; }
  function isLazy(k) { return isMedia(k) || isPic(k); }

  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }

  function openDB() {
    return new Promise(function (res, rej) {
      if (!window.indexedDB) { rej(new Error("no indexedDB")); return; }
      var r = indexedDB.open(DB_NAME, DB_VERSION);
      r.onupgradeneeded = function () {
        var d = r.result;
        if (!d.objectStoreNames.contains(STORE_NAME)) d.createObjectStore(STORE_NAME);
        if (!d.objectStoreNames.contains(SNAP_STORE)) d.createObjectStore(SNAP_STORE, { keyPath: "id" });
      };
      r.onsuccess = function () { var d = r.result; d.onversionchange = function () { flush(); d.close(); }; res(d); };
      r.onerror = function () { rej(r.error); };
      // 다른 탭에 옛 버전 EPICREW가 열려 있으면 그 탭이 닫힐 때까지 기다린다(데이터가 비어 보이는 일을 막기 위해).
      r.onblocked = function () { try { alert("EPICREW가 다른 탭에도 열려 있습니다. 다른 탭을 닫으면 이 탭이 이어서 열립니다."); } catch (_) {} };
    });
  }

  // 큰 파일(isLazy)은 이름만 lazy에 적어 두고 내용은 읽지 않는다.
  var lazy = new Set();
  function loadAll() { return readSmall(db, function (k) { lazy.add(k); }, function (k, v) { cache.set(k, v); }); }
  function readSmall(d, big, small) {
    var os = d.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME);
    return req(os.getAllKeys()).then(function (keys) {
      var os2 = d.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME);
      return Promise.all(keys.map(String).map(function (k) { if (isLazy(k)) { big(k); return; } return req(os2.get(k)).then(function (v) { small(k, v); }); }));
    });
  }
  function has(k) { k = String(k); return mode === "local" ? getRaw(k) != null : cache.has(k) || lazy.has(k); }
  // 큰 파일 하나를 지금 읽는다(없으면 null). 읽은 것을 여기 쌓아 두지 않는다.
  function load(k) {
    k = String(k); if (mode === "local" || cache.has(k) || !db) return Promise.resolve(getRaw(k));
    return req(db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(k)).then(function (v) { return v == null ? null : String(v); });
  }

  /* 시험판 전용: 진짜 앱 저장소의 내용을 읽기만 해서 복사해 온다. 진짜 앱 저장소가 이 브라우저에 없으면 아무것도 하지 않는다.
     replace = 시험판에 있던 내용을 비우고 새로 복사. 복사한 묶음 수를 돌려준다. */
  function copyFromMain(replace) {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(TRIAL.mainDb), missing = false;   // 버전을 적지 않는다 = 지금 있는 그대로 연다
      r.onupgradeneeded = function () { missing = true; r.transaction.abort(); };   // 없던 저장소면 만들지 않고 그만둔다
      r.onerror = function (e) { if (missing) { e.preventDefault(); res(null); } else rej(r.error); };
      r.onsuccess = function () {
        var d = r.result, got = [], big = [];
        d.onversionchange = function () { d.close(); };
        if (!d.objectStoreNames.contains(STORE_NAME)) { d.close(); res(null); return; }
        readSmall(d, function (k) { big.push(k); }, function (k, v) { got.push([k, v]); }).then(function () { res({ d: d, got: got, big: big }); }, function (e) { d.close(); rej(e); });
      };
    }).then(function (o) {
      if (!o) return 0;
      if (replace) allKeys().forEach(function (k) { if (!isInternal(k) && !isLazy(k) && TRIAL.skipKeys.indexOf(k) < 0) rawSet(k, null); });   // 시험판 로그인은 남긴다
      var n = 0;
      o.got.forEach(function (e) {
        var k = e[0]; if ((isInternal(k) && k !== SCHEMA_KEY) || TRIAL.skipKeys.indexOf(k) >= 0) return;
        rawSet(k, e[1]); n++;
      });
      // 큰 파일은 한 번에 하나씩 옮긴다. 이미 있는 이름은 내용도 같다(한 번 만든 파일은 바뀌지 않는다).
      return o.big.reduce(function (p, k) {
        return p.then(function () {
          n++; if (lazy.has(k)) return;
          return req(o.d.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(k))
            .then(function (v) { return req(db.transaction(STORE_NAME, "readwrite").objectStore(STORE_NAME).put(v, k)); })
            .then(function () { lazy.add(k); });
        });
      }, Promise.resolve()).then(function () { o.d.close(); return n; }, function (e) { o.d.close(); throw e; });
    });
  }
  function firstCopy() {
    if (!TRIAL || !db || cache.has(MIGRATED_KEY)) return;
    return copyFromMain(false).then(function (n) {
      if (!n) return;   // 복사할 작품이 아직 없으면 다음에 열 때 다시 찾아본다
      rawSet(MIGRATED_KEY, new Date().toISOString()); flush();
    });
  }
  function migrateFromLocalStorage() {
    if (TRIAL || cache.has(MIGRATED_KEY)) return;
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
        batch.forEach(function (v, k) {
          if (pending.get(k) !== v) return; pending.delete(k);
          if (isLazy(k) && v !== null && !dirty.has(k)) cache.delete(k);   // 저장이 끝난 큰 파일은 메모리에서 내린다
        });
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
        if (v === null) { cache.delete(k); lazy.delete(k); } else { cache.set(k, String(v)); if (isLazy(k)) lazy.add(k); }
        dirty.set(k, v === null ? null : String(v));
      });
    } catch (e) { console.warn("[Store] 임시 저장 복구 실패", e); }
    try { localStorage.removeItem(JOURNAL_KEY); } catch (_) {}
    flush();
  }
  function schedule() { if (!timer) timer = setTimeout(flush, 150); }

  function isInternal(k) { return k.slice(0, 2) === "__"; }
  function touch(k) {
    if (isInternal(k)) return;
    modTimes[k] = Date.now();
    rawSet(MODTIME_KEY, JSON.stringify(modTimes));
    listeners.forEach(function (fn) { try { fn(k); } catch (e) { console.error(e); } });
  }
  // 내부 쓰기(이주·가져오기·클라우드 반영용). 변경 알림은 보내지 않는다.
  function rawSet(k, v) {
    if (mode === "local") { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) {} return; }
    if (v === null) cache.delete(k); else cache.set(k, v);
    if (isLazy(k)) { if (v === null) lazy.delete(k); else lazy.add(k); }
    dirty.set(k, v); schedule();
  }

  function allKeys() {
    if (mode === "local") { var a = []; try { for (var i = 0; i < localStorage.length; i++) a.push(localStorage.key(i)); } catch (_) {} return a; }
    return Array.from(new Set(Array.from(cache.keys()).concat(Array.from(lazy))));
  }
  function getRaw(k) { return mode === "local" ? (function () { try { return localStorage.getItem(k); } catch (_) { return null; } })() : (cache.has(k) ? cache.get(k) : null); }

  // 사용자 데이터만 모은다(내부 키 제외, 필요하면 비밀 키도 제외).
  function collect(includeSecrets) {
    var out = {};
    allKeys().forEach(function (k) {
      if (k == null || isInternal(k) || isLazy(k)) return;   // 큰 파일은 exportBackup에서 따로 읽는다
      if (!includeSecrets && SECRET_KEYS.indexOf(k) >= 0) return;
      var v = getRaw(k); if (v != null) out[k] = v;
    });
    return out;
  }

  /* ----- 스냅샷 ----- */
  function snapTx(m) { return db.transaction(SNAP_STORE, m).objectStore(SNAP_STORE); }
  // 어셋·소리 파일(epicrew_media.*)은 크고(한 개 수십 MB) 한 번 만들면 내용이 바뀌지 않는다(새로 올리면 새 이름).
  // 그래서 스냅샷에는 넣지 않는다. 스냅샷을 되돌릴 때도 지금 있는 파일은 그대로 둔다.
  var SNAPV_KEY = "__snapVersion";
  // 스냅샷 id 앞 글자: d = 하루 1회, q = 클라우드에서 받기 전(받을 것만), s = 그 밖(수동·가져오기·복원 전 등).
  // 정리할 때 내용을 읽지 않고 id만 보고 지운다(예전엔 모든 스냅샷 내용을 통째로 읽어서 몇 초씩 걸렸다).
  var SNAP_KEEP_BY = { d: 3, q: 5, s: SNAP_KEEP };
  function snapAt(id) { var n = parseInt(String(id).slice(1, 14), 10); return isNaN(n) ? 0 : n; }
  function snapIds() { return db ? req(snapTx("readonly").getAllKeys()).then(function (a) { return (a || []).map(String); }) : Promise.resolve([]); }
  function pruneSnapshots() {
    return snapIds().then(function (ids) {
      var groups = {};
      ids.forEach(function (id) { var g = SNAP_KEEP_BY[id[0]] ? id[0] : "s"; (groups[g] = groups[g] || []).push(id); });
      var os = null;
      Object.keys(groups).forEach(function (g) {
        groups[g].sort(function (a, b) { return snapAt(b) - snapAt(a); }).slice(SNAP_KEEP_BY[g]).forEach(function (id) { (os = os || snapTx("readwrite")).delete(id); });
      });
    });
  }
  function listSnapshots() {
    if (!db) return Promise.resolve([]);
    return req(snapTx("readonly").getAll()).then(function (a) {
      return a.map(function (s) { return { id: s.id, at: s.at, reason: s.reason, size: s.size, partial: !!s.partial, keys: Object.keys(s.data || {}).length }; })
              .sort(function (x, y) { return y.at - x.at; });
    });
  }
  // opts.keys: 이 키들만 남긴다(클라우드에서 받기 전엔 바뀔 것만 복사하면 충분하다).
  function takeSnapshot(reason, opts) {
    if (!db) return Promise.resolve(null);
    opts = opts || {};
    flush();
    var data = {}, size = 0, all = collect(true);
    (opts.keys ? opts.keys.filter(function (k) { return k in all; }) : Object.keys(all)).forEach(function (k) { data[k] = all[k]; });
    for (var k in data) size += data[k].length;
    if (!Object.keys(data).length) return Promise.resolve(null);
    var pre = opts.keys ? "q" : (opts.daily ? "d" : "s");
    var snap = { id: pre + Date.now() + Math.random().toString(36).slice(2, 6), at: Date.now(), reason: reason || "수동", size: size, schema: SCHEMA_VERSION, data: data };
    if (opts.keys) snap.partial = true;
    return req(snapTx("readwrite").put(snap)).then(function () {
      return pruneSnapshots().then(function () { return snap.id; });
    }).catch(function (e) { console.warn("[Store] 스냅샷 실패", e); return null; });
  }
  function getSnapshot(id) { return db ? req(snapTx("readonly").get(id)) : Promise.resolve(null); }
  // 한 번만: 예전 방식 스냅샷(어셋·소리 파일까지 통째로, 한 개 수백 MB가 되기도 함)은 가장 최근 1개만 남긴다.
  function trimLegacySnapshots() {
    if (getRaw(SNAPV_KEY)) return Promise.resolve();
    return snapIds().then(function (ids) {
      var old = ids.sort(function (a, b) { return snapAt(b) - snapAt(a); }).slice(1);
      if (old.length) { var os = snapTx("readwrite"); old.forEach(function (id) { os.delete(id); }); }
      rawSet(SNAPV_KEY, "2"); flush();
    });
  }
  function dailySnapshot() {
    return snapIds().then(function (ids) {
      var last = 0; ids.forEach(function (id) { if (id[0] === "d") last = Math.max(last, snapAt(id)); });
      if (Date.now() - last > 20 * 3600 * 1000) return takeSnapshot("자동(하루 1회)", { daily: true }).then(sweepPics);
    });
  }

  /* ----- 데이터 버전 이주 ----- */
  function runMigrations() {
    var cur = parseInt(getRaw(SCHEMA_KEY), 10) || 1;
    if (cur > SCHEMA_VERSION) { console.warn("[Store] 데이터가 이 코드보다 새 버전입니다(" + cur + " > " + SCHEMA_VERSION + "). 데이터를 건드리지 않습니다."); Store.newerData = true; return; }
    var todo = MIGRATIONS.filter(function (m) { return m.to > cur && m.to <= SCHEMA_VERSION; }).sort(function (a, b) { return a.to - b.to; });
    var p = todo.length ? takeSnapshot("데이터 형식 업데이트 전 (v" + cur + ")") : Promise.resolve();
    return p.then(function () {
      var api = { get: getRaw, set: function (k, v) { rawSet(k, v == null ? null : String(v)); }, keys: allKeys };
      todo.forEach(function (m) { console.info("[Store] 데이터 형식 v" + m.to + "로 변환: " + (m.note || "")); m.run(api); cur = m.to; });
      rawSet(SCHEMA_KEY, String(SCHEMA_VERSION)); flush();
    });
  }

  /* ----- 백업 내보내기 / 가져오기 ----- */
  // 백업 파일에는 원본을 모두 넣는다: 라이브러리 파일은 그대로, 작품 속 그림 표시는 다시 그림으로(예전 앱에서도 열리는 형식).
  function exportBackup(opts) {
    opts = opts || {};
    var out = backupHead(opts), keys = Object.keys(out.data).concat(allKeys().filter(isMedia));
    return keys.reduce(function (p, k) {
      return p.then(function () { return isMedia(k) ? load(k) : expand(out.data[k]); }).then(function (v) { if (v != null) out.data[k] = v; });
    }, Promise.resolve()).then(function () { return out; });
  }
  // 백업 크기(대략). 파일을 읽지 않고 이름과 목록에 적힌 크기로 센다.
  function backupInfo() {
    var d = backupHead({}).data, n = 0, seen = {}, sizes = {}, m;
    for (var k in d) { n += d[k].length; while ((m = PIC_KEY_RE.exec(d[k]))) if (!seen[m[0]]) { seen[m[0]] = 1; n += (+m[1] || 0) * 4 / 3; }
      var re = /"mid":"([^"]+)"[^{}]*?"size":(\d+)/g; while ((m = re.exec(d[k]))) sizes[m[1]] = +m[2]; }
    var med = allKeys().filter(isMedia); med.forEach(function (k) { n += (sizes[k.slice(MEDIA_PREFIX.length)] || 0) * 4 / 3; });
    return { size: n, count: Object.keys(d).length + med.length };
  }
  function backupHead(opts) {
    flush();
    return { format: BACKUP_FORMAT, formatVersion: 1, app: "EPICREW", schemaVersion: SCHEMA_VERSION,
             exportedAt: new Date().toISOString(), includesSecrets: !!opts.includeSecrets, data: collect(!!opts.includeSecrets) };
  }
  function validateBackup(obj) {
    // 예전 백업 형식(kind: "epicrew-backup")도 받아들인다.
    if (obj && obj.kind === BACKUP_FORMAT && !obj.format) { obj.format = BACKUP_FORMAT; obj.schemaVersion = 1; obj.exportedAt = obj.exportedAt || obj.savedAt; }
    if (!obj || typeof obj !== "object" || obj.format !== BACKUP_FORMAT || !obj.data || typeof obj.data !== "object") throw new Error("EPICREW 백업 파일이 아닙니다.");
    if ((obj.schemaVersion || 1) > SCHEMA_VERSION) throw new Error("이 백업은 더 새 버전의 앱에서 만들어졌습니다. 앱을 최신으로 받은 뒤 가져오세요.");
    return obj;
  }
  // 현재 데이터를 백업의 데이터로 통째로 바꾼다(스냅샷을 먼저 남김). API 키는 백업에 없으면 지금 것을 유지한다.
  function replaceAll(data, schema, reason, opts) {
    opts = opts || {};
    return takeSnapshot(reason || "가져오기 전").then(function () {
      var keep = {};
      SECRET_KEYS.forEach(function (k) { if (!(k in data)) { var v = getRaw(k); if (v != null) keep[k] = v; } });
      // 스냅샷에는 어셋·소리 파일이 없으므로, 되돌릴 때 지금 있는 파일은 그대로 둔다.
      // 작품 속 그림(epicrew_pic.*)도 남겨 둔다. 스냅샷이 쓰고 있을 수 있고, 안 쓰는 것은 sweepPics가 나중에 지운다.
      allKeys().forEach(function (k) { if (k != null && !isInternal(k) && !isPic(k) && !(opts.keepMedia && isMedia(k))) rawSet(k, null); });
      Object.keys(data).forEach(function (k) { if (!isInternal(k)) rawSet(k, String(data[k])); });
      Object.keys(keep).forEach(function (k) { rawSet(k, keep[k]); });
      rawSet(SCHEMA_KEY, String(schema || 1)); // 다음 시작 때 이주가 필요하면 자동 실행된다.
      modTimes = {}; Object.keys(data).forEach(function (k) { modTimes[k] = Date.now(); });
      rawSet(MODTIME_KEY, JSON.stringify(modTimes));
      return Store.settle();
    });
  }
  function importBackup(obj) { validateBackup(obj); return replaceAll(obj.data, obj.schemaVersion, "가져오기 전"); }
  function restoreSnapshot(id) {
    return getSnapshot(id).then(function (s) {
      if (!s) throw new Error("스냅샷을 찾을 수 없습니다.");
      if (!s.partial) return replaceAll(s.data, s.schema, "스냅샷 복원 전", { keepMedia: true });
      // 일부만 담긴 스냅샷(클라우드에서 받기 전): 담긴 데이터만 그때 값으로 되돌리고 나머지는 그대로 둔다.
      var keys = Object.keys(s.data);
      return takeSnapshot("스냅샷 복원 전", { keys: keys }).then(function () {
        var now = Date.now();
        keys.forEach(function (k) { if (!isInternal(k)) { rawSet(k, String(s.data[k])); modTimes[k] = now; } });
        rawSet(MODTIME_KEY, JSON.stringify(modTimes));
        return Store.settle();
      });
    });
  }

  /* ----- 작품 속 그림 떼어 두기 -----
     작품 데이터(epicrew_project.*) 안의 큰 그림을 "epicrew_pic.<해시-크기-종류>"로 옮기고, 그 자리에 짧은 표시를 남긴다.
     표시 = 투명한 1칸짜리 그림 + "#k.<키>". 그래서 <img src>나 /^data:image/ 검사에 그대로 통하고, js/lazy.js가 진짜 그림으로 바꿔 보여 준다.
     - "data:image/…"            → 표시
     - <svg>…그림…</svg>(컷 그림) → <img class="up-img sv" alt="" src="표시">, svg 글은 통째로 저장
     - <img src="data:…">        → src만 표시로
     그림의 이름은 내용으로 정하므로 같은 그림은 한 번만 저장되고, 같은 그림끼리의 비교(===)도 그대로 맞는다. */
  var BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", TOKEN = BLANK + "#k.";
  var PIC_KEY_RE = /epicrew_pic\.[0-9a-z]+-(\d+)-[a-z0-9]+/g, PIC_MIN = 2048;
  function picKey(v, kind) {
    var a = 0xdeadbeef, b = 0x41c6ce57, i, c;
    for (i = 0; i < v.length; i++) { c = v.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    var n = kind === "svg" ? v.length : Math.round((v.length - v.indexOf(",") - 1) * 3 / 4);
    return PIC_PREFIX + ("0000000" + (a >>> 0).toString(16)).slice(-8) + ("0000000" + (b >>> 0).toString(16)).slice(-8) + "-" + n + "-" + kind;
  }
  function putPic(v, kind) {
    var k = picKey(v, kind);
    if (!has(k)) rawSet(k, v);
    modTimes[k] = Date.now(); rawSet(MODTIME_KEY, JSON.stringify(modTimes));
    return TOKEN + k;
  }
  var DATA_RE = /data:image\/([a-zA-Z0-9.+-]+);base64,[A-Za-z0-9+\/=]{2000,}/g;
  function kindOf(t) { t = t.toLowerCase().replace("svg+xml", "svgb").replace(/[^a-z0-9]/g, ""); return t || "bin"; }
  // svg 글을 혼자서도 열리는 그림 파일로 다듬는다(크기·이름공간). 그림으로 열 수 없는 글이면 "".
  function svgFile(s) {
    s = s.trim().replace(/^<svg\b[^>]*>/, function (t) {
      if (!/\sxmlns=/.test(t)) t = t.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
      if (/xlink:/.test(s) && !/xmlns:xlink=/.test(t)) t = t.replace("<svg", '<svg xmlns:xlink="http://www.w3.org/1999/xlink"');
      var b = /\sviewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(t);
      if (b && !/\swidth=/.test(t) && !/\sheight=/.test(t)) t = t.replace("<svg", '<svg width="' + b[1] + '" height="' + b[2] + '"');
      return t;
    });
    try { return new DOMParser().parseFromString(s, "image/svg+xml").querySelector("parsererror") ? "" : s; } catch (_) { return ""; }
  }
  function slimText(s) {
    if (s.length < PIC_MIN || s.indexOf("data:image/") < 0) return s;
    if (s.indexOf(TOKEN) < 0 && /^\s*<svg\b/.test(s)) { DATA_RE.lastIndex = 0; if (!DATA_RE.test(s)) return s; var f = svgFile(s); if (f) return '<img class="up-img sv" alt="" src="' + putPic(f, "svg") + '">'; }
    if (/^\s*<(svg|img)\b/.test(s) || s.indexOf("data:image/") === 0) return s.replace(DATA_RE, function (d, t) { return putPic(d, kindOf(t)); });
    return s;
  }
  // 작품 데이터(객체)를 훑어 그 자리에서 바꾼다. 하나가 실패해도 그 그림만 예전처럼 둔다.
  function slim(o) {
    if (mode === "local" || !o || typeof o !== "object") return o;
    for (var k in o) { var v = o[k];
      if (typeof v === "string") { if (v.length >= PIC_MIN) try { var t = slimText(v); if (t !== v) o[k] = t; } catch (e) { console.warn("[Store] 그림 떼어 두기 실패", e); } }
      else if (v && typeof v === "object") slim(v); }
    return o;
  }
  // 저장된 글(JSON) 속 표시를 다시 그림으로. 백업 파일과 클라우드로 보내는 사본에 쓴다.
  function expand(s) {
    if (typeof s !== "string" || s.indexOf("#k.") < 0) return Promise.resolve(s);
    var ks = {}, m, q = function (t) { return JSON.stringify(t).slice(1, -1); };
    PIC_KEY_RE.lastIndex = 0; while ((m = PIC_KEY_RE.exec(s))) ks[m[0]] = "";
    return Object.keys(ks).reduce(function (p, k) { return p.then(function () { return load(k); }).then(function (v) { ks[k] = v || ""; }); }, Promise.resolve()).then(function () {
      s = s.replace(/<img class=\\?"up-img sv\\?" alt=\\?"\\?" src=\\?"[^"\\]*#k\.(epicrew_pic\.[0-9a-z-]+)\\?">/g, function (t, k) { return ks[k] ? (t.indexOf("\\") < 0 ? ks[k] : q(ks[k])) : t; });
      return s.replace(/data:image\/gif;base64,R0lGOD[A-Za-z0-9+\/=]*#k\.(epicrew_pic\.[0-9a-z-]+)/g, function (t, k) { return ks[k] && !/-svg$/.test(k) ? ks[k] : t; });
    });
  }
  // 시작할 때: 아직 그림이 통째로 든 작품(예전 데이터, 진짜 앱에서 복사, 백업·스냅샷 복원)을 한 번 옮긴다.
  // 그림과 고친 작품은 같은 저장 묶음(flush)으로 들어가므로 하나만 저장되는 일은 없다.
  function slimAll() {
    if (mode === "local" || Store.newerData) return;
    allKeys().forEach(function (k) {
      if (k.indexOf("epicrew_project.") !== 0) return; var v = cache.get(k); DATA_RE.lastIndex = 0;
      if (!v || v.length < PIC_MIN || !DATA_RE.test(v)) return;
      try { var d = JSON.parse(v), t = JSON.stringify(slim(d)); if (t !== v) rawSet(k, t); } catch (e) { console.warn("[Store] 작품 그림 옮기기 실패", k, e); }
    });
    flush();
  }
  // 하루 한 번: 어떤 작품·스냅샷에서도 안 쓰고 이틀 넘게 손대지 않은 작품 속 그림을 지운다.
  function sweepPics() {
    var pics = allKeys().filter(isPic); if (!db || !pics.length) return Promise.resolve();
    return req(snapTx("readonly").getAll()).then(function (snaps) {
      var used = {}, look = function (v) { ((typeof v === "string" && v.match(PIC_KEY_RE)) || []).forEach(function (k) { used[k] = 1; }); };
      snaps.forEach(function (s) { for (var k in s.data || {}) look(s.data[k]); });
      cache.forEach(function (v, k) { if (!isLazy(k) && k !== MODTIME_KEY) look(v); });
      var old = Date.now() - 2 * 86400000, n = 0;
      pics.forEach(function (k) { if (!used[k] && (modTimes[k] || 0) < old) { rawSet(k, null); delete modTimes[k]; n++; } });
      if (n) { rawSet(MODTIME_KEY, JSON.stringify(modTimes)); flush(); }
    });
  }

  var Store = {
    get mode() { return mode; },
    getItem: function (k) {
      if (mode === "local") { try { return localStorage.getItem(k); } catch (_) { return null; } }
      k = String(k); return cache.has(k) ? cache.get(k) : null;
    },
    setItem: function (k, v) {
      if (locked) return;
      k = String(k); v = String(v);
      if (mode === "local") { localStorage.setItem(k, v); touch(k); return; }
      if (cache.get(k) === v) return; // 값이 그대로면 저장·동기화하지 않는다.
      cache.set(k, v); if (isLazy(k)) lazy.add(k); dirty.set(k, v); touch(k); schedule();
    },
    removeItem: function (k) {
      if (locked) return;
      k = String(k);
      if (mode === "local") { try { localStorage.removeItem(k); } catch (_) {} touch(k); return; }
      if (!has(k)) return;
      cache.delete(k); lazy.delete(k); dirty.set(k, null); touch(k); schedule();
    },
    has: has, load: load, slim: slim, expand: expand, TOKEN: TOKEN, backupInfo: backupInfo,
    flush: flush, copyFromMain: copyFromMain,
    // 데이터 보호용 공개 기능
    SCHEMA_VERSION: SCHEMA_VERSION, SECRET_KEYS: SECRET_KEYS,
    keys: allKeys, collect: collect, modTime: function (k) { return modTimes[k] || 0; },
    rawSet: function (k, v) { rawSet(k, v); }, setModTime: function (k, t) { modTimes[k] = t; rawSet(MODTIME_KEY, JSON.stringify(modTimes)); },
    onChange: function (fn) { listeners.push(fn); },
    // 가져오기·복원 직후 새로고침할 때, 화면에 남은 옛 데이터가 다시 저장되지 않도록 잠근다.
    lock: function () { locked = true; },
    exportBackup: exportBackup, importBackup: importBackup, validateBackup: validateBackup, replaceAll: replaceAll,
    listSnapshots: listSnapshots, takeSnapshot: takeSnapshot, restoreSnapshot: restoreSnapshot,
    // 브라우저가 저장소를 함부로 지우지 않도록 요청(가능한 브라우저에서만).
    persist: function () { try { if (navigator.storage && navigator.storage.persist) return navigator.storage.persist(); } catch (_) {} return Promise.resolve(false); },
    usage: function () { try { if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate(); } catch (_) {} return Promise.resolve(null); },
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
    .then(firstCopy)
    .then(migrateFromLocalStorage)
    .then(replayJournal)
    .catch(function (e) {
      // 시험판은 localStorage(진짜 앱과 함께 쓰는 곳)로 넘어가지 않는다. 이 탭에서만 잠깐 써 볼 수 있다.
      if (TRIAL) { console.warn("[Store] 시험판 저장소를 열 수 없어 이 탭에서만 동작합니다.", e); return; }
      console.warn("[Store] IndexedDB를 쓸 수 없어 localStorage로 동작합니다.", e); mode = "local"; })
    .then(function () { try { modTimes = JSON.parse(getRaw(MODTIME_KEY) || "{}") || {}; } catch (_) { modTimes = {}; } })
    .then(runMigrations)
    .then(slimAll)
    // 하루 1회 스냅샷은 전체 데이터를 한 번 더 저장하는 일이라(소리·파일이 많으면 몇 초) 기다리지 않는다.
    // 복사할 내용은 부르는 순간 메모리에서 바로 모으므로, 앱이 먼저 열려도 스냅샷 내용은 시작 시점 그대로다.
    .then(function () { trimLegacySnapshots().then(dailySnapshot).catch(function () {}); })
    .then(function () { Store.persist(); })
    .catch(function (e) { console.error("[Store] 시작 중 오류", e); });

  // 탭을 닫거나 숨길 때 남은 쓰기를 바로 저장한다.
  window.addEventListener("pagehide", flushOnExit);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flushOnExit(); });

  window.Store = Store;
})();
