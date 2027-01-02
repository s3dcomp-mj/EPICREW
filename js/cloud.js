/* ===== 클라우드 저장 (Supabase) =====
   이 브라우저의 데이터(Store)를 사용자 본인의 Supabase 프로젝트에 자동으로 올리고 내려받는다.
   - 글·장면·설정 같은 데이터는 DB 표(epicrew_kv)에, 이미지는 Storage 버킷(epicrew)에 따로 저장한다.
     (데이터 속 이미지(data:image/...)와 소리(data:audio/..., 타임라인의 노래·대사)를 파일로 떼어 올리고,
      표에는 "epicrew-img:해시" 표시만 남긴다. 이름은 img지만 소리 파일도 같은 방식.)
   - 기본 창고(EPICREW 공용 Supabase)의 주소와 publishable 키는 아래 DEFAULT_* 로 코드에 들어 있다.
     publishable 키는 브라우저에 공개돼도 되는 키이고, 데이터는 로그인 + RLS로 본인만 볼 수 있다.
     그래서 새 PC·새 브라우저에서는 이메일과 비밀번호만 넣으면 된다.
     설정 > 클라우드 > "내 창고 따로 쓰기"에서 다른 Supabase 주소·키로 바꿀 수 있다(그때만 브라우저에 저장).
   - 로그인 토큰은 이 브라우저에만 저장한다. 비밀번호는 저장하지 않는다.
   - 보안: 로그인한 본인만 자기 행·파일을 읽고 쓸 수 있도록 Supabase RLS 정책을 쓴다(supabase/setup.sql).
   - API 키(epicrew_apikeys)와 클라우드 접속 정보는 클라우드에 올리지 않는다.
   - 동기화 규칙: 키(데이터 묶음)마다 "마지막으로 맞춘 시각"을 기억해 두고,
       · 이 브라우저만 바뀌었으면 올리고, · 클라우드만 바뀌었으면 내려받고,
       · 둘 다 바뀌었으면 더 최근 것을 쓴다. 덮어쓰기 전에는 항상 스냅샷을 남긴다.
   - 작품 데이터 속 그림은 이 브라우저에서는 짧은 표시(store.js slim)로 떼어 두지만, 클라우드에는 예전과 같은 모양
     (epicrew-img:파일)으로 올린다. 올릴 때 outward, 받을 때 inward가 서로 바꾼다. 그래서 tools/epicrew_cloud.py는 표시를 몰라도 된다.
   - 영상·소리·라이브러리 파일은 다른 기기에서 올린 것을 미리 받지 않는다. 화면이 필요로 할 때 하나씩 받아 이 브라우저에 남긴다.
     앱이 열려 있는 동안 다른 기기의 변경이 보이면 바로 덮어쓰지 않고 "불러올까요?"라고 묻는다. */
(function () {
  var CFG_KEY = "epicrew_cloud", STATE_KEY = "__cloudSync", TABLE = "epicrew_kv", BUCKET = "epicrew", IMG_PREFIX = "epicrew-img:";
  var DEFAULT_URL = "https://wlarvmmfverjgveodexe.supabase.co",
      DEFAULT_KEY = "sb_publishable_K8VtNQp3mSNV4dqB8DSIqA_TjS1bBIl";
  var listeners = [], timer = null, running = false, again = false, appStarted = false, status = { state: "off", msg: "" };

  // 저장된 값이 없으면 기본 창고 주소·키를 쓴다.
  function cfg() {
    var c; try { c = JSON.parse(Store.getItem(CFG_KEY) || "null") || {}; } catch (_) { c = {}; }
    if (!c.url || !c.key) { c.url = DEFAULT_URL; c.key = DEFAULT_KEY; }
    return c;
  }
  function isDefault(c) { return c.url.replace(/\/+$/, "") === DEFAULT_URL && c.key === DEFAULT_KEY; }
  function saveCfg(c) { Store.rawSet(CFG_KEY, JSON.stringify(c)); Store.flush(); }
  function state() { try { return JSON.parse(Store.getItem(STATE_KEY) || "null") || {}; } catch (_) { return {}; } }
  function saveState(s) { Store.rawSet(STATE_KEY, JSON.stringify(s)); Store.flush(); }
  function setStatus(st, msg) { status = { state: st, msg: msg || "", at: Date.now() }; listeners.forEach(function (fn) { try { fn(status); } catch (_) {} }); }
  // epicrew_task.* = "Claude에게 맡기기" 할 일. 클라우드에만 두고 앱이 직접 읽고 쓴다(자동 동기화 대상 아님).
  var TASK_PREFIX = "epicrew_task.";
  // epicrew_media.* = 영상·소리·라이브러리 파일(한 번 만들면 내용이 바뀌지 않는다). epicrew_pic.* = 작품 속 그림(작품과 함께 올라간다).
  function isFile(k) { return k.indexOf("epicrew_media.") === 0; }
  function syncable(k) { return k && k.slice(0, 2) !== "__" && k.indexOf(TASK_PREFIX) !== 0 && k.indexOf("epicrew_pic.") !== 0 && Store.SECRET_KEYS.indexOf(k) < 0; }
  function isOn() { var c = cfg(); return !!(c.url && c.key && c.refresh_token && c.enabled !== false); }

  function base() { return cfg().url.replace(/\/+$/, ""); }
  function errText(r, body) {
    var m = body && (body.msg || body.message || body.error_description || body.error);
    if (r.status === 400 && /invalid login/i.test(m || "")) return "이메일 또는 비밀번호가 맞지 않습니다.";
    if (r.status === 401 || r.status === 403) return "권한이 없습니다(" + r.status + "). 로그인 정보나 SQL 설정을 확인하세요." + (m ? " · " + m : "");
    if (r.status === 404) return "찾을 수 없습니다(404). Project URL과 SQL 설정(표·버킷 만들기)을 확인하세요." + (m ? " · " + m : "");
    return "요청 실패(" + r.status + ")" + (m ? ": " + m : "");
  }
  function call(path, opt) {
    opt = opt || {};
    return fetch(base() + path, opt).then(function (r) {
      if (opt.raw && r.ok) return r;
      return r.text().then(function (t) {
        var b = null; try { b = t ? JSON.parse(t) : null; } catch (_) { b = t; }
        if (!r.ok) { var e = new Error(errText(r, b)); e.status = r.status; throw e; }
        return b;
      });
    }, function () { throw new Error("서버에 연결할 수 없습니다. 인터넷 연결과 Project URL을 확인하세요."); });
  }

  /* ----- 로그인 ----- */
  function applySession(c, b) {
    c.access_token = b.access_token; c.refresh_token = b.refresh_token;
    c.expires_at = Date.now() + ((b.expires_in || 3600) - 60) * 1000;
    if (b.user) { c.user_id = b.user.id; c.email = b.user.email || c.email; }
    saveCfg(c); return c;
  }
  function signIn(url, key, email, password) {
    // 주소·키를 비워 두면 기본 창고를 쓴다.
    var c = { url: String(url || "").trim().replace(/\/+$/, "") || DEFAULT_URL, key: String(key || "").trim() || DEFAULT_KEY, email: String(email || "").trim(), enabled: true };
    if (!c.email) return Promise.reject(new Error("이메일을 입력하세요."));
    if (!/^https:\/\/.+/.test(c.url)) return Promise.reject(new Error("Project URL은 https:// 로 시작해야 합니다."));
    if (!c.key) return Promise.reject(new Error("API 키(publishable 또는 anon)를 입력하세요."));
    return fetch(c.url + "/auth/v1/token?grant_type=password", { method: "POST", headers: { apikey: c.key, "Content-Type": "application/json" }, body: JSON.stringify({ email: c.email, password: password }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { if (!r.ok) throw new Error(errText(r, b)); return b; }); },
            function () { throw new Error("서버에 연결할 수 없습니다. Project URL을 확인하세요."); })
      .then(function (b) {
        var prev = cfg();
        if (prev.user_id && b.user && (prev.user_id !== b.user.id || prev.url !== c.url)) { saveState({}); kvImgSt = {}; } // 다른 계정·창고면 동기화 기록을 새로 시작
        return applySession(c, b);
      });
  }
  function session() {
    var c = cfg();
    if (!c.refresh_token) return Promise.reject(new Error("클라우드에 로그인되어 있지 않습니다."));
    if (c.access_token && c.expires_at > Date.now()) return Promise.resolve(c);
    return fetch(c.url + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { apikey: c.key, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: c.refresh_token }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) {
        if (!r.ok) { if (r.status === 400 || r.status === 401) { c.refresh_token = ""; c.access_token = ""; saveCfg(c); throw new Error("로그인이 만료되었습니다. 설정 > 클라우드에서 다시 로그인하세요."); } throw new Error(errText(r, b)); }
        return applySession(c, b); }); },
        function () { throw new Error("오프라인이라 클라우드에 연결할 수 없습니다."); });
  }
  function signOut() { var c = cfg(); c.access_token = ""; c.refresh_token = ""; saveCfg(c); setStatus("off", "로그아웃했습니다."); }
  function hdr(c, extra) { var h = { apikey: c.key, Authorization: "Bearer " + c.access_token }; for (var k in extra || {}) h[k] = extra[k]; return h; }

  /* ----- 이미지 분리/복원 ----- */
  function hashText(s) {
    try { if (window.crypto && crypto.subtle && window.TextEncoder) return crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function (b) { return Array.from(new Uint8Array(b)).slice(0, 16).map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }); } catch (_) {}
    var h1 = 0x811c9dc5, h2 = 0x01000193; for (var i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619); h2 = Math.imul(h2 ^ s.charCodeAt(i), 2246822519); }
    return Promise.resolve(("0000000" + (h1 >>> 0).toString(16)).slice(-8) + ("0000000" + (h2 >>> 0).toString(16)).slice(-8) + s.length.toString(16));
  }
  // 그림·소리·어셋 파일(영상·PDF 등 모든 종류)의 data:…;base64 를 Storage 파일로 떼어 올린다.
  var IMG_RE = /data:([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+\/=]+)/g;
  function b64ToBlob(b64, type) { var bin = atob(b64), a = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: type }); }
  function extFor(type) { return ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg",
    "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/wave": "wav", "audio/mp4": "m4a", "audio/x-m4a": "m4a",
    "audio/aac": "aac", "audio/ogg": "ogg", "audio/flac": "flac", "audio/x-flac": "flac", "audio/webm": "weba",
    "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "application/pdf": "pdf", "text/plain": "txt", "application/json": "json",
    "application/zip": "zip", "text/csv": "csv", "text/markdown": "md" })[type] || "bin"; }
  // 값 속 이미지를 Storage로 올리고 참조로 바꾼 문자열을 돌려준다.
  function externalize(c, value, st) {
    var found = [], m; IMG_RE.lastIndex = 0;
    while ((m = IMG_RE.exec(value))) if (!isToken(value, m.index + m[0].length)) found.push({ full: m[0], type: m[1], b64: m[2] });
    if (!found.length) return Promise.resolve(value);
    st.uploaded = st.uploaded || {};
    var map = {};
    return found.reduce(function (p, f) {
      return p.then(function () {
        if (map[f.full]) return;
        return hashText(f.full).then(function (h) {
          var path = c.user_id + "/" + h + "." + extFor(f.type);
          map[f.full] = IMG_PREFIX + path;
          if (st.uploaded[path]) return;
          return call("/storage/v1/object/" + BUCKET + "/" + path, { method: "POST", headers: hdr(c, { "Content-Type": f.type, "x-upsert": "true" }), body: b64ToBlob(f.b64, f.type) })
            .then(function () { st.uploaded[path] = 1; });
        });
      });
    }, Promise.resolve()).then(function () { return value.replace(IMG_RE, function (full, type, b64, at) { return !isToken(value, at + full.length) && map[full] || full; }); });
  }
  // 떼어 둔 그림의 표시("…#k.키")인지. 그 앞의 투명 그림을 진짜 그림으로 알고 올리지 않게 한다.
  function isToken(s, end) { return s.substr(end, 3) === "#k."; }
  // 클라우드로 보낼 글: 떼어 둔 그림 표시를 파일 참조로 바꾼다. 한 번 올린 그림은 st.pics에 적어 두고 다시 읽지 않는다.
  function outward(c, value, st) {
    st.pics = st.pics || {};
    return Store.expand(value, function (k) {
      if (st.pics[k]) return Promise.resolve(st.pics[k]);
      return Store.load(k).then(function (v) { return v && externalize(c, v, st); }).then(function (v) { if (v && v.length < 4000) st.pics[k] = v; return v; });
    }).then(function (v) { return externalize(c, v, st); });
  }
  // 클라우드에서 받은 글: 참조를 그림으로 되돌리고, 작품이면 그림을 다시 떼어 표시로 바꾼다.
  function inward(c, key, value, st) {
    var paths = {}, m; REF_RE.lastIndex = 0;
    while ((m = REF_RE.exec(value))) paths[m[1]] = 1;
    return knownImages(c, Store.getItem(key), paths, st).then(function (known) { return internalize(c, value, st, known); }).then(function (v) {
      if (key.indexOf("epicrew_project.") !== 0) return v;
      try { return JSON.stringify(Store.slim(JSON.parse(v))); } catch (_) { return v; }
    });
  }
  var kvImgSt = {};   // 할 일(kv) 그림: 이번 실행 중 이미 올린 파일
  var REF_RE = /epicrew-img:([A-Za-z0-9_\-]+\/[A-Za-z0-9]+\.[a-z0-9]+)/g;
  // 이 브라우저에 이미 있는 그림: Storage 경로(내용 해시) → 그림 데이터. want = 필요한 경로들.
  // 작품 하나가 조금 바뀌어도 그림 수십 장을 다시 받지 않도록, 예전 값(oldValue)과 올린 기록(st.pics)에 있는 그림은 여기서 꺼내 쓴다.
  function knownImages(c, oldValue, want, st) {
    var known = {}, pics = st.pics || {}, first = [], rest = {};
    function left() { return Object.keys(want).some(function (p) { return !known[p]; }); }
    function look(text) {
      var m, seen = {}; IMG_RE.lastIndex = 0;
      while ((m = IMG_RE.exec(text || ""))) if (!isToken(text, m.index + m[0].length)) seen[m[0]] = m[1];
      return Promise.all(Object.keys(seen).map(function (full) {
        return hashText(full).then(function (h) { var p = c.user_id + "/" + h + "." + extFor(seen[full]); if (want[p]) known[p] = full; });
      }));
    }
    (String(oldValue || "").match(/epicrew_pic\.[0-9a-z-]+/g) || []).forEach(function (k) { if (!pics[k]) rest[k] = 1; });
    Object.keys(pics).forEach(function (k) { REF_RE.lastIndex = 0; var m; while ((m = REF_RE.exec(pics[k]))) if (want[m[1]]) { first.push(k); break; } });
    return look(oldValue).then(function () {
      return first.concat(Object.keys(rest)).reduce(function (p, k) { return p.then(function () { return left() ? Store.load(k).then(look) : null; }); }, Promise.resolve());
    }).then(function () { return known; }, function () { return known; });
  }
  function internalize(c, value, st, known) {
    var paths = {}, m; REF_RE.lastIndex = 0;
    while ((m = REF_RE.exec(value))) paths[m[1]] = 1;
    var list = Object.keys(paths); if (!list.length) return Promise.resolve(value);
    var map = {};
    known = known || {};
    return Promise.all(list.map(function (p) {
      if (known[p]) { map[p] = known[p]; st.uploaded = st.uploaded || {}; st.uploaded[p] = 1; return; }
      return call("/storage/v1/object/authenticated/" + BUCKET + "/" + p, { headers: hdr(c), raw: true })
        .then(function (r) { return r.blob(); })
        .then(function (b) { return new Promise(function (res) { var fr = new FileReader(); fr.onload = function () { res(fr.result); }; fr.onerror = function () { res(""); }; fr.readAsDataURL(b); }); })
        .then(function (d) { if (d) { map[p] = d; st.uploaded = st.uploaded || {}; st.uploaded[p] = 1; } })
        .catch(function (e) {
          // 파일이 정말 없으면(404) 빈 칸으로 둔다. 연결 문제면 멈춘다: 그림이 빠진 작품을 받은 것으로 치면 다음에 클라우드까지 덮어쓴다.
          if (e.status !== 404 && e.status !== 400) throw e;
          console.warn("[Cloud] 이미지 받기 실패", p, e);
        });
    })).then(function () { return value.replace(REF_RE, function (full, p) { return map[p] || ""; }); });
  }

  // 할 일 목록은 자주 다시 읽으므로 받은 그림은 기억해 두고 다시 받지 않는다.
  var kvImgCache = {};
  function kvInternalize(c, value) {
    var paths = {}, m; REF_RE.lastIndex = 0;
    while ((m = REF_RE.exec(value))) if (!kvImgCache[m[1]]) paths[m[1]] = 1;
    return Promise.all(Object.keys(paths).map(function (p) {
      return internalize(c, IMG_PREFIX + p, kvImgSt).then(function (d) { if (d) kvImgCache[p] = d; });
    })).then(function () { REF_RE.lastIndex = 0; return value.replace(REF_RE, function (full, p) { return kvImgCache[p] || full; }); });
  }

  /* ----- 표 읽기/쓰기 ----- */
  function remoteList(c) { return call("/rest/v1/" + TABLE + "?select=key,updated_at", { headers: hdr(c) }); }
  function remoteValues(c, keys) {
    var out = [], chunks = [];
    for (var i = 0; i < keys.length; i += 20) chunks.push(keys.slice(i, i + 20));
    return chunks.reduce(function (p, ch) {
      return p.then(function () {
        var inList = ch.map(function (k) { return '"' + k.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '"'; }).join(",");
        return call("/rest/v1/" + TABLE + "?select=key,value,updated_at&key=in.(" + encodeURIComponent(inList) + ")", { headers: hdr(c) }).then(function (rows) { out = out.concat(rows || []); });
      });
    }, Promise.resolve()).then(function () { return out; });
  }
  function upsert(c, rows) {
    return call("/rest/v1/" + TABLE + "?on_conflict=user_id,key", { method: "POST", headers: hdr(c, { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }), body: JSON.stringify(rows) });
  }
  function ms(t) { var v = Date.parse(t); return isNaN(v) ? 0 : v; }

  function pushKeys(c, keys, st) {
    st.remoteAt = st.remoteAt || {};
    return keys.reduce(function (p, k) {
      return p.then(function () {
        var iso = new Date(Store.modTime(k) || Date.now()).toISOString();
        return Store.load(k).then(function (v) {
          if (v == null) return;
          return outward(c, v, st).then(function (cv) { return upsert(c, [{ user_id: c.user_id, key: k, value: cv, updated_at: iso }]); }).then(function () { st.remoteAt[k] = ms(iso); });
        });
      });
    }, Promise.resolve());
  }
  function deleteKeys(c, keys, st) {
    return keys.reduce(function (p, k) {
      return p.then(function () { return call("/rest/v1/" + TABLE + "?key=eq." + encodeURIComponent(k), { method: "DELETE", headers: hdr(c, { Prefer: "return=minimal" }) }).then(function () { if (st.remoteAt) delete st.remoteAt[k]; }); });
    }, Promise.resolve());
  }
  function pullKeys(c, keys, st) {
    st.remoteAt = st.remoteAt || {};
    return remoteValues(c, keys).then(function (rows) {
      return rows.reduce(function (p, r) {
        return p.then(function () { return inward(c, r.key, r.value || "", st); })
          .then(function (v) { Store.rawSet(r.key, v); Store.setModTime(r.key, ms(r.updated_at)); st.remoteAt[r.key] = ms(r.updated_at); });
      }, Promise.resolve()).then(function () { Store.flush(); return rows.length; });
    });
  }

  // 클라우드에만 있는 파일 하나를 지금 받는다(Store.load가 부른다). 받은 것은 이 브라우저에 남긴다.
  var fetching = {};
  function fetchFile(k) {
    return fetching[k] || (fetching[k] = session().then(function (c) {
      return remoteValues(c, [k]).then(function (rows) {
        if (!rows.length) return null;
        return internalize(c, rows[0].value || "", {}).then(function (v) {
          if (v) { Store.rawSet(k, v); Store.setModTime(k, ms(rows[0].updated_at)); Store.flush(); }
          return v || null;
        });
      });
    }).then(function (v) { delete fetching[k]; return v; }, function (e) { delete fetching[k]; throw e; }));
  }

  /* 한 번 맞추기. allowPull=false면(앱 실행 중) 내려받을 것이 있어도 적용하지 않고 목록만 돌려준다. */
  function sync(opts) {
    opts = opts || {};
    if (!isOn()) return Promise.resolve({ skipped: true });
    // 이미 맞추는 중이면 끝난 뒤 한 번 더 맞춘다(그 사이 바뀐 내용이 빠지지 않게).
    if (running) { again = true; return Promise.resolve({ busy: true }); }
    running = true; again = false; setStatus("syncing", "동기화 중…");
    var c, st = state(), result = { pushed: 0, pulled: 0, pending: [], pulledKeys: [] };
    // 시작 동기화: 앱이 먼저 열리고 목록이 뒤에 도착할 수 있다. 앱이 열리면서 저장하는 값(목록 정리 등)이
    // '이 브라우저에서 새로 고친 것'으로 오해받지 않도록, 앱이 열리기 전의 수정 시각으로 판단한다.
    var t0 = null;
    if (opts.startup) { t0 = {}; Store.keys().forEach(function (k) { t0[k] = Store.modTime(k); }); }
    function localTime(k) { return t0 && (k in t0) ? t0[k] : Store.modTime(k); }
    return session().then(function (s) { c = s; return remoteList(c); }).then(function (rows) {
      if (!st.uid || st.uid !== c.user_id) { var e = new Error("FIRST_SYNC"); e.remoteCount = (rows || []).length; throw e; }
      st.remoteAt = st.remoteAt || {};
      var remote = {}; (rows || []).forEach(function (r) { remote[r.key] = ms(r.updated_at); });
      var local = Store.keys().filter(syncable), here = {}, push = [], pull = [], files = [];
      local.forEach(function (k) {
        var localAt = localTime(k), seen = st.remoteAt[k] || 0, rAt = remote[k];
        here[k] = 1;
        if (rAt == null) { push.push(k); return; }
        if (isFile(k)) { st.remoteAt[k] = rAt; return; }   // 같은 이름이면 내용도 같다
        var localChanged = localAt > seen, remoteChanged = rAt !== seen;
        if (remoteChanged && (!localChanged || rAt >= localAt)) pull.push(k);
        else if (localChanged && (!remoteChanged || localAt > rAt)) push.push(k);
      });
      // 이 브라우저에서 지운 데이터(작품 삭제 등)는 클라우드에서도 지운다. 클라우드 쪽이 더 최근에 바뀌었으면 다시 받는다.
      var del = [];
      Object.keys(remote).forEach(function (k) {
        if (!syncable(k) || here[k]) return;
        var goneAt = localTime(k);
        if (goneAt && goneAt > remote[k]) del.push(k); else (isFile(k) ? files : pull).push(k);
      });
      Store.expectFiles(files, fetchFile);
      var p = Promise.resolve();
      if (pull.length) {
        if (opts.allowPull && (opts.force || opts.startup || !appStarted)) p = p.then(function () { return Store.takeSnapshot("클라우드에서 받기 전", { keys: pull }); }).then(function () { return pullKeys(c, pull, st); }).then(function (n) { result.pulled = n; result.pulledKeys = pull; });
        else { result.pending = pull; push = push.filter(function (k) { return pull.indexOf(k) < 0; }); }
      }
      // 받을 것을 다 받았으면 알린다(앱 시작은 여기까지만 기다리고, 올리기·지우기는 앱이 열린 뒤 이어서 한다).
      return p.then(function () { if (opts.onPulled) try { opts.onPulled(result); } catch (_) {} return pushKeys(c, push, st); }).then(function () { result.pushed = push.length; return deleteKeys(c, del, st); });
    }).then(function () {
      Object.keys(st.pics || {}).forEach(function (k) { if (!Store.has(k)) delete st.pics[k]; });
      st.lastSyncAt = Date.now(); saveState(st);
      setStatus(result.pending.length ? "pending" : "ok", result.pending.length ? "다른 기기에서 바뀐 내용이 있습니다." : "동기화 완료");
      if (result.pending.length) listeners.forEach(function (fn) { try { fn({ state: "remoteNewer", keys: result.pending }); } catch (_) {} });
      return result;
    }).catch(function (e) {
      if (e.message === "FIRST_SYNC") { setStatus("first", "처음 연결: 어느 쪽 데이터를 쓸지 골라 주세요."); return { first: true, remoteCount: e.remoteCount }; }
      setStatus("error", e.message); throw e;
    }).then(function (r) { running = false; if (again) schedule(1000); return r; }, function (e) { running = false; if (again) schedule(1000); throw e; });
  }

  /* 처음 연결할 때 방향 정하기: "up" = 이 브라우저 → 클라우드, "down" = 클라우드 → 이 브라우저 */
  function firstSync(direction) {
    running = true; setStatus("syncing", direction === "down" ? "클라우드에서 받는 중…" : "클라우드에 올리는 중…");
    var c, st = { uid: null, remoteAt: {}, uploaded: {} };
    return session().then(function (s) { c = s; st.uid = c.user_id; return remoteList(c); }).then(function (rows) {
      if (direction === "down") {
        var keys = (rows || []).map(function (r) { return r.key; }).filter(function (k) { return syncable(k) && !isFile(k); });   // 파일은 필요할 때 받는다
        return Store.takeSnapshot("클라우드에서 받기 전").then(function () {
          return remoteValues(c, keys).then(function (vals) {
            var data = {}, times = {};
            return vals.reduce(function (p, r) { return p.then(function () { return inward(c, r.key, r.value || "", st).then(function (v) { data[r.key] = v; times[r.key] = ms(r.updated_at); }); }); }, Promise.resolve())
              .then(function () { return Store.replaceAll(data, Store.SCHEMA_VERSION, "클라우드에서 받기 전", { keepMedia: true }); })
              .then(function () { Object.keys(times).forEach(function (k) { Store.setModTime(k, times[k]); st.remoteAt[k] = times[k]; }); });
          });
        });
      }
      return pushKeys(c, Store.keys().filter(syncable), st);
    }).then(function () {
      st.lastSyncAt = Date.now(); saveState(st); Store.flush();
      setStatus("ok", "동기화 완료"); running = false; return { direction: direction };
    }, function (e) { running = false; Store.unlock(); setStatus("error", e.message); throw e; });   // 다 받기 전에는 아무것도 바꾸지 않으므로 그대로 이어서 쓰면 된다
  }

  function schedule(delay) { clearTimeout(timer); timer = setTimeout(function () { sync({ allowPull: !appStarted }).catch(function () {}); }, delay == null ? 8000 : delay); }

  Store.onChange(function (k) { if (syncable(k) && isOn()) { setStatus("dirty", "저장 대기 중…"); schedule(); } });
  window.addEventListener("online", function () { if (isOn()) schedule(1000); });
  document.addEventListener("visibilitychange", function () {
    if (!isOn()) return;
    if (document.visibilityState === "visible") schedule(1500);
    else if (status.state === "dirty") { clearTimeout(timer); sync({ allowPull: false }).catch(function () {}); }
  });
  setInterval(function () { if (isOn() && document.visibilityState === "visible" && !running) sync({ allowPull: !appStarted }).catch(function () {}); }, 5 * 60 * 1000);

  window.Cloud = {
    isOn: isOn, cfg: function () { var c = cfg(); return { url: c.url || "", key: c.key || "", email: c.email || "", loggedIn: !!c.refresh_token, enabled: c.enabled !== false, custom: !isDefault(c) }; },
    defaults: { url: DEFAULT_URL },
    state: function () { return state(); }, status: function () { return status; },
    signIn: signIn, signOut: signOut, sync: sync, firstSync: firstSync,
    setEnabled: function (on) { var c = cfg(); c.enabled = !!on; saveCfg(c); if (on) schedule(500); else setStatus("off", "자동 동기화 꺼짐"); },
    forget: function () { Store.rawSet(CFG_KEY, null); Store.rawSet(STATE_KEY, null); Store.flush(); setStatus("off", ""); },
    onStatus: function (fn) { listeners.push(fn); },
    // 다른 기기 변경을 받지 않고 이 브라우저 내용을 최신으로 삼아 올린다.
    keepLocal: function (keys) { var now = Date.now(); keys.forEach(function (k) { if (Store.getItem(k) != null) Store.setModTime(k, now); }); Store.flush(); schedule(300); },
    markAppStarted: function () { appStarted = true; },
    // 클라우드 표를 직접 읽고 쓰기 (이 브라우저 저장소는 건드리지 않음) — Claude 할 일(epicrew_task.*)에 쓴다.
    // 값 속 그림(data:image)은 Storage 파일로 올리고 참조(epicrew-img:…)로 바꿔 저장한다(화면 캡처 할 일). 읽을 때 다시 그림으로 바꾼다.
    kvList: function (prefix) {
      return session().then(function (c) {
        return call("/rest/v1/" + TABLE + "?select=key,value,updated_at&key=like." + encodeURIComponent(prefix) + "*", { headers: hdr(c) }).then(function (rows) {
          return Promise.all((rows || []).map(function (r) {
            REF_RE.lastIndex = 0;
            if (!r.value || !REF_RE.test(r.value)) return r;
            return kvInternalize(c, r.value).then(function (v) { r.value = v; return r; });
          }));
        });
      });
    },
    // 값이 정규식에 맞는 줄이 있는지만 가볍게 확인한다(내용·그림은 받지 않음).
    kvHas: function (prefix, re) {
      return session().then(function (c) {
        return call("/rest/v1/" + TABLE + "?select=key&limit=1&key=like." + encodeURIComponent(prefix) + "*&value=match." + encodeURIComponent(re), { headers: hdr(c) }).then(function (rows) { return !!(rows && rows.length); });
      });
    },
    kvPut: function (key, value) {
      return session().then(function (c) {
        return outward(c, value, kvImgSt).then(function (v) { return upsert(c, [{ user_id: c.user_id, key: key, value: v, updated_at: new Date().toISOString() }]); });
      });
    },
    kvDelete: function (key) {
      return session().then(function (c) { return call("/rest/v1/" + TABLE + "?key=eq." + encodeURIComponent(key), { method: "DELETE", headers: hdr(c, { Prefer: "return=minimal" }) }); });
    },
    // 앱 실행 중 다른 기기의 변경을 받아 적용하고 새로고침한다(화면의 옛 내용이 다시 저장되지 않게 먼저 잠근다).
    applyRemote: function () { Store.lock(); return sync({ allowPull: true, force: true }).then(function () { location.reload(); }, function (e) { location.reload(); throw e; }); },
    // 앱 시작 전: 클라우드에 새 내용이 있으면 먼저 받아 둔다(최대 timeoutMs 기다림).
    // quickMs: 이 브라우저에 이미 작품이 있으면 그만큼만 기다리고 앱(작품 목록)을 먼저 연다.
    //   받기는 뒤에서 이어지고, 끝나면 { state: "startupDone", late: true, keys } 알림 → 앱이 받은 내용으로 화면을 다시 그린다.
    //   그동안 앱은 startupBusy를 보고 화면 조작을 잠깐 막는다(받은 내용과 화면 내용이 섞이지 않게).
    startupBusy: false,
    startup: function (timeoutMs, quickMs) {
      var self = this;
      if (!isOn()) return Promise.resolve();
      // 시작할 때는 '클라우드에서 받기'까지만 기다린다. 이 브라우저의 바뀐 내용 올리기(큰 그림·소리 파일이면 몇 초)는
      // 앱이 열린 뒤 뒤에서 이어서 한다. 그래야 첫 화면 작품 목록이 늦게 뜨지 않는다.
      return new Promise(function (res) {
        var opened = false, pulledDone = false, result = null;
        self.startupBusy = true;
        function open() { if (opened) return; opened = true; res(); }
        function done() {
          if (pulledDone) return; pulledDone = true; self.startupBusy = false;
          var late = opened && appStarted, keys = (result && result.pulledKeys) || [];
          listeners.forEach(function (fn) { try { fn({ state: "startupDone", late: late, keys: keys }); } catch (_) {} });
          open();
        }
        sync({ allowPull: true, startup: true, onPulled: function (r) { result = r; done(); } })
          .then(function (r) { result = r; }, function (e) { console.warn("[Cloud] 시작 동기화 실패:", e.message); })
          .then(done);
        setTimeout(open, quickMs > 0 ? quickMs : (timeoutMs || 8000));
      });
    }
  };
})();
