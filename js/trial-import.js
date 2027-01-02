/* ===== 시험판에서 만든 작품 가져오기 =====
   시험판(/beta/)은 2027-01-02에 정식 앱이 되었다. 시험판에서 고친 작품은 그 브라우저의 "epicrew_beta2" 저장소에만 남아 있어서,
   그런 작품이 있으면 첫 화면에서 물어보고 '새 작품'으로 가져온다. 지금 작품은 덮어쓰지 않고, 시험판 저장소도 지우지 않는다.
   시험판을 쓴 사람이 모두 가져온 뒤에는 이 파일과 index.html의 loadScript 줄, css/frame.css의 .trial-in만 빼면 된다. */
(function () {
  var DB = "epicrew_beta2", DONE = "__trialImport", IDX = "epicrew_projects.v1", DATA = "epicrew_project.", MEDIA = "epicrew_media.", LIB = "epicrew_assets.v1";
  if (!window.indexedDB || Store.mode !== "indexeddb" || Store.getItem(DONE)) return;
  function req(r) { return new Promise(function (res, rej) { r.onsuccess = function () { res(r.result); }; r.onerror = function () { rej(r.error); }; }); }
  function open() {
    return new Promise(function (res) {
      var r = indexedDB.open(DB), none = false;   // 버전을 적지 않는다 = 지금 있는 그대로 연다
      r.onupgradeneeded = function () { none = true; r.transaction.abort(); };   // 시험판을 쓴 적이 없으면 만들지 않는다
      r.onerror = function (e) { e.preventDefault(); res(null); };
      r.onsuccess = function () { if (none || !r.result.objectStoreNames.contains("kv")) { r.result.close(); res(null); } else res(r.result); };
    });
  }
  function parse(v) { try { return JSON.parse(v || "null"); } catch (_) { return null; } }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function when(t) { var d = new Date(t); return (d.getMonth() + 1) + "월 " + d.getDate() + "일 " + d.getHours() + "시 " + d.getMinutes() + "분"; }
  function count(d) {
    var s = 0, c = 0, v = 0;
    ((d && d.scenarios) || []).forEach(function (o) {
      s += (o.scenes || []).length; (o.scenes || []).forEach(function (x) { ((x.vg && x.vg.nodes) || []).forEach(function (n) { v += (n.vids || []).length; }); });
      Object.keys(o.cutsByScene || {}).forEach(function (k) { c += (o.cutsByScene[k] || []).length; });
    });
    return "장면 " + s + " · 컷 " + c + " · 영상 " + v;
  }
  open().then(function (db) {
    if (!db) return;
    db.onversionchange = function () { db.close(); };
    var get = function (k) { return req(db.transaction("kv", "readonly").objectStore("kv").get(k)); };
    return Promise.all([get(IDX), get("__migratedFromLocalStorage"), get(LIB), req(db.transaction("kv", "readonly").objectStore("kv").getAllKeys())]).then(function (a) {
      var from = Date.parse(a[1]) || 0, keys = a[3].map(String), lib = parse(a[2]) || {};
      var work = ((parse(a[0]) || {}).items || []).filter(function (x) { return !x.empty && (x.updatedAt || 0) > from; });   // 작품을 복사해 온 뒤에 바뀐 것만
      var mine = Store.getItem(LIB) || "";
      var files = (lib.items || []).filter(function (x) { return x && x.mid && mine.indexOf(x.mid) < 0 && keys.indexOf(MEDIA + x.mid) >= 0; });
      if (!work.length && !files.length) { db.close(); return; }
      return Promise.all(work.map(function (x) { return get(DATA + x.id).then(function (v) { x.raw = v; }); })).then(function () { ask(db, get, keys, work.filter(function (x) { return x.raw; }), files); });
    });
  }).catch(function (e) { console.warn("[시험판 가져오기]", e); });

  function ask(db, get, keys, work, files) {
    var el = document.createElement("section"); el.className = "trial-in";
    el.innerHTML = '<h2>시험판에서 작업한 내용이 있어요</h2><p>고른 것을 새 작품으로 가져와요. 지금 작품은 그대로 있어요.</p>' + work.map(function (x, i) {
      var now = Store.getItem(DATA + x.id);
      return '<label><input type="checkbox" checked data-i="' + i + '"><span>' + esc(x.title || "제목 없는 작품") + '<small>' + when(x.updatedAt) + "에 고침 · 시험판: " + count(parse(x.raw)) + (now ? " / 지금 작품: " + count(parse(now)) : "") + '</small></span></label>';
    }).join("") + (files.length ? '<label><input type="checkbox" checked data-i="f"><span>라이브러리 파일 ' + files.length + '개<small>시험판에서 새로 올린 파일</small></span></label>' : "") +
      '<div><button class="nb go" data-k="in">가져오기</button><button class="nb" data-k="later">나중에</button><button class="nb" data-k="no">가져오지 않기</button></div>';
    document.querySelector(".idx-main").prepend(el);
    el.addEventListener("click", function (e) {
      var b = e.target.closest("[data-k]"); if (!b) return;
      if (b.dataset.k === "later") { el.remove(); return; }
      if (b.dataset.k === "no") {
        EPI.confirmDialog("시험판 내용을 가져오지 않을까요?\n다시 묻지 않아요. 지금 작품은 그대로 있어요.", "가져오지 않기").then(function (ok) { if (ok) { Store.rawSet(DONE, "no"); Store.flush(); db.close(); el.remove(); } });
        return;
      }
      var on = [].map.call(el.querySelectorAll("input:checked"), function (i) { return i.dataset.i; }); if (!on.length) { EPI.toast("가져올 것을 하나 이상 골라 주세요."); return; }
      el.querySelectorAll("button,input").forEach(function (x) { x.disabled = true; }); b.textContent = "가져오는 중…";
      EPI.persistLocal();
      Store.takeSnapshot("시험판에서 가져오기 전").then(function () {
        return on.reduce(function (p, i) { return p.then(function () { return i === "f" ? bringFiles(get, files) : bringWork(get, keys, work[+i]); }); }, Promise.resolve());
      }).then(function () { Store.rawSet(DONE, new Date().toISOString()); return Store.settle(); })
        .then(function () { Store.lock(); location.reload(); }, function (err) {
          EPI.toast("다 가져오지 못했어요: " + err.message, true); el.querySelectorAll("button,input").forEach(function (x) { x.disabled = false; }); b.textContent = "가져오기";
        });
    });
  }
  // 파일 하나씩 옮기고 저장이 끝나기를 기다린다(큰 영상이 메모리에 쌓이지 않게)
  function put(k, v) { if (v == null) return Promise.resolve(); Store.setItem(k, v); return Store.settle(); }
  var n = 0; function newId(p) { return p + Date.now().toString(36) + (n++).toString(36) + Math.random().toString(36).slice(2, 7); }
  function bringWork(get, keys, x) {
    if (x.done) return Promise.resolve();   // 중간에 멈췄다가 다시 누른 경우
    var raw = x.raw, id = newId("p");
    // 영상·소리 파일은 새 이름으로 복사한다: 두 작품이 같은 파일을 쓰면 한쪽을 지울 때 다른 쪽 파일도 사라진다.
    var files = keys.filter(function (k) { return k.indexOf(MEDIA) === 0 && raw.indexOf(k.slice(MEDIA.length)) >= 0; });
    var pics = Array.from(new Set(raw.match(/epicrew_pic\.[0-9a-z-]+/g) || []));
    return pics.reduce(function (p, k) { return p.then(function () { return Store.has(k) ? null : get(k).then(function (v) { if (v != null) Store.rawSet(k, v); }); }); }, Promise.resolve()).then(function () {
      return files.reduce(function (p, k) {
        return p.then(function () { return get(k); }).then(function (v) { var mid = newId("m"); raw = raw.split(k.slice(MEDIA.length)).join(mid); return put(MEDIA + mid, v); });
      }, Promise.resolve());
    }).then(function () {
      var d = JSON.parse(raw), idx = parse(Store.getItem(IDX)) || { active: null, items: [] }; d.projectTitle = ((d.projectTitle || "제목 없는 작품") + " (시험판)");
      Store.setItem(DATA + id, JSON.stringify(d));
      idx.items.push({ id: id, title: d.projectTitle, logline: x.logline || "", genre: x.genre || "", empty: false, createdAt: Date.now(), updatedAt: x.updatedAt });
      Store.setItem(IDX, JSON.stringify(idx)); x.done = true; return Store.settle();
    });
  }
  function bringFiles(get, files) {
    var A = parse(Store.getItem(LIB)) || {}, fid = newId("fd"); A.folders = A.folders || []; A.items = A.items || []; A.trash = A.trash || [];
    return files.reduce(function (p, x) { return p.then(function () { return get(MEDIA + x.mid); }).then(function (v) { return put(MEDIA + x.mid, v); }); }, Promise.resolve()).then(function () {
      A.folders.push({ id: fid, name: "시험판에서 올린 파일", parent: null, ts: Date.now() });
      files.forEach(function (x) { A.items.push(Object.assign({}, x, { folder: fid })); });
      Store.setItem(LIB, JSON.stringify(A)); files.length = 0; return Store.settle();
    });
  }
})();
