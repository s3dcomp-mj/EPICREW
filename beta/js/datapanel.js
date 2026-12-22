/* ===== 설정 > 백업·복원 / 클라우드 저장 화면 =====
   js/store.js(백업·스냅샷)와 js/cloud.js(Supabase)를 설정 창에 연결한다. */
(function () {
  var $ = function (s) { return document.querySelector(s); };
  var E = window.EPI || {};
  var toast = E.toast || function (m) { console.log(m); };
  var confirmDialog = E.confirmDialog || function (m) { return Promise.resolve(window.confirm(m)); };
  var TITLES = { api: "API 연결", backup: "백업·복원", cloud: "클라우드 저장" };

  function fmtTime(t) {
    if (!t) return "-";
    var d = new Date(t), p = function (n) { return ("0" + n).slice(-2); };
    return d.getFullYear() + "." + p(d.getMonth() + 1) + "." + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes());
  }
  function fmtSize(n) { if (!n && n !== 0) return ""; if (n < 1024) return n + "B"; if (n < 1048576) return (n / 1024).toFixed(0) + "KB"; return (n / 1048576).toFixed(1) + "MB"; }
  function saveNow() { try { if (E.persistLocal) E.persistLocal(); } catch (_) {} Store.flush(); }
  function reloadSoon() { Store.lock(); setTimeout(function () { location.reload(); }, 600); }

  /* ----- 탭 ----- */
  function showTab(name) {
    document.querySelectorAll(".set-tab").forEach(function (b) { b.classList.toggle("on", b.dataset.settab === name); });
    document.querySelectorAll("[data-setpane]").forEach(function (p) { p.hidden = p.dataset.setpane !== name; });
    var t = $("#set-ttl"); if (t) t.textContent = TITLES[name] || "설정";
    if (name === "backup") renderBackup();
    if (name === "cloud") renderCloud();
  }
  document.querySelectorAll(".set-tab").forEach(function (b) { b.addEventListener("click", function () { showTab(b.dataset.settab); }); });
  // 설정을 열 때마다 첫 탭(클라우드 저장)에서 시작
  var settingsEl = $("#settings");
  if (settingsEl) new MutationObserver(function () { if (settingsEl.classList.contains("show") && !settingsEl.dataset.keepTab) showTab("cloud"); delete settingsEl.dataset.keepTab; })
    .observe(settingsEl, { attributes: true, attributeFilter: ["class"] });
  function openTab(name) { if (settingsEl) settingsEl.dataset.keepTab = "1"; if (E.openSettings) E.openSettings(); showTab(name); }

  /* ----- 백업 ----- */
  function renderBackup() {
    saveNow();
    var b = Store.exportBackup({ includeSecrets: false }), n = 0;
    for (var k in b.data) n += b.data[k].length;
    var sz = $("#bk-size"); if (sz) sz.textContent = "약 " + fmtSize(n) + " · 데이터 묶음 " + Object.keys(b.data).length + "개";
    var box = $("#bk-snaps"); if (!box) return;
    Store.listSnapshots().then(function (list) {
      if (!list.length) { box.innerHTML = '<div class="set-empty">아직 스냅샷이 없습니다.</div>'; return; }
      box.innerHTML = list.map(function (s) {
        return '<div class="set-snap"><span class="when">' + fmtTime(s.at) + '</span><span class="why">' + String(s.reason || "").replace(/[<>&]/g, "") + (s.partial ? " · 바뀐 데이터 " + s.keys + "개만" : "") + " · " + fmtSize(s.size) + '</span><button data-snap="' + s.id + '">이 시점으로 되돌리기</button></div>';
      }).join("");
    });
  }
  function download(name, text) {
    var a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function backupName() {
    var d = new Date(), p = function (n) { return ("0" + n).slice(-2); };
    return "EPICREW-백업-" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes()) + ".json";
  }
  function exportNow() {
    saveNow();
    var inc = !!($("#bk-secrets") && $("#bk-secrets").checked);
    download(backupName(), JSON.stringify(Store.exportBackup({ includeSecrets: inc })));
    toast("백업 파일을 내려받았습니다.");
    try { Store.rawSet("__lastBackupAt", String(Date.now())); Store.flush(); } catch (_) {}
  }
  function importFile(file) {
    var r = new FileReader();
    r.onload = function () {
      var obj;
      try { obj = Store.validateBackup(JSON.parse(r.result)); }
      catch (e) { toast(e instanceof SyntaxError ? "백업 파일을 읽을 수 없습니다(.json 형식이 아님)." : e.message, true); return; }
      var cnt = Object.keys(obj.data).length;
      confirmDialog("‘" + file.name + "’ (" + fmtTime(Date.parse(obj.exportedAt)) + " 백업, 데이터 묶음 " + cnt + "개)으로 지금 데이터를 바꿉니다. 지금 상태는 자동 스냅샷으로 남겨 둡니다. 계속할까요?")
        .then(function (ok) {
          if (!ok) return;
          saveNow(); Store.lock();
          return Store.importBackup(obj).then(function () { toast("백업을 불러왔습니다. 다시 시작합니다…"); reloadSoon(); });
        })
        .catch(function (e) { toast("가져오기 실패: " + e.message, true); setTimeout(function () { location.reload(); }, 1500); });
    };
    r.readAsText(file);
  }
  var ex = $("#bk-export"); if (ex) ex.addEventListener("click", exportNow);
  var im = $("#bk-import"), fi = $("#bk-file");
  if (im && fi) { im.addEventListener("click", function () { fi.click(); }); fi.addEventListener("change", function () { var f = fi.files && fi.files[0]; fi.value = ""; if (f) importFile(f); }); }
  var sn = $("#bk-snap-now"); if (sn) sn.addEventListener("click", function () { saveNow(); Store.takeSnapshot("수동").then(function () { toast("스냅샷을 남겼습니다."); renderBackup(); }); });
  var snaps = $("#bk-snaps");
  if (snaps) snaps.addEventListener("click", function (e) {
    var b = e.target.closest("[data-snap]"); if (!b) return;
    confirmDialog("이 스냅샷 시점으로 모든 데이터를 되돌립니다. 지금 상태도 스냅샷으로 남겨 둡니다. 계속할까요?").then(function (ok) {
      if (!ok) return;
      saveNow(); Store.lock();
      return Store.restoreSnapshot(b.dataset.snap).then(function () { toast("되돌렸습니다. 다시 시작합니다…"); reloadSoon(); });
    }).catch(function (e) { toast("되돌리기 실패: " + e.message, true); setTimeout(function () { location.reload(); }, 1500); });
  });

  /* ----- 클라우드 ----- */
  var C = window.Cloud;
  var STATUS_TEXT = { off: "클라우드에 연결되어 있지 않습니다. 지금은 이 브라우저에만 저장돼요.", ok: "클라우드에 안전하게 저장되어 있습니다.", syncing: "동기화 중…", dirty: "바뀐 내용을 곧 클라우드에 올립니다…", error: "", first: "로그인했어요. 아래에서 어느 쪽 데이터를 쓸지 골라 주세요.", pending: "다른 기기에서 바뀐 내용이 있습니다." };
  function dotClass(st) { return st === "ok" ? "ok" : st === "error" ? "err" : (st === "syncing" || st === "dirty" || st === "pending" || st === "first") ? "busy" : ""; }
  // 시험판: 작품은 이 브라우저에만 두고, Claude에게 할 일을 전달할 때 쓰는 로그인만 받는다.
  function renderTrialCloud() {
    var pane = document.querySelector('[data-setpane="cloud"]'); if (!pane) return;
    var on = C.canSend();
    pane.innerHTML = '<p class="set-desc">시험판에서 만든 작품은 이 브라우저에 따로 저장돼요. 진짜 앱의 작품은 바뀌지 않아요.</p>' + (on
      ? '<p class="set-desc">Claude에게 할 일을 전달할 수 있어요. 로그인한 계정: <span id="tr-who"></span></p><div class="set-row"><button class="set-btn" id="tr-out">로그아웃</button></div>'
      : '<p class="set-desc">Claude에게 할 일을 전달하려면 한 번만 로그인해 주세요. 평소 앱에서 쓰는 이메일과 비밀번호예요.</p>' +
        '<div class="set-field"><label for="tr-email">이메일</label><input id="tr-email" type="email" autocomplete="username"></div>' +
        '<div class="set-field"><label for="tr-pw">비밀번호</label><input id="tr-pw" type="password" autocomplete="current-password"></div>' +
        '<p id="tr-msg" class="set-desc" role="alert"></p><div class="set-row"><button class="set-save" id="tr-in">로그인</button></div>');
    if (on) {
      $("#tr-who").textContent = C.email();
      $("#tr-out").addEventListener("click", function () { C.signOut(); renderTrialCloud(); });
      return;
    }
    var go = function () {
      var b = $("#tr-in"), m = $("#tr-msg"); b.disabled = true; m.textContent = "로그인하는 중…";
      C.signIn($("#tr-email").value, $("#tr-pw").value).then(function () { renderTrialCloud(); document.dispatchEvent(new CustomEvent("epicrew-trial-login")); },
        function (e) { b.disabled = false; m.textContent = e.message; });
    };
    $("#tr-in").addEventListener("click", go);
    $("#tr-pw").addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
  }
  function renderCloud() {
    if (!C) return;
    if (C.trial) { renderTrialCloud(); return; }
    var cf = C.cfg(), st = C.status(), on = cf.loggedIn;
    var s = $("#cl-status");
    if (s) {
      var txt = st.state === "error" ? "문제가 생겼어요: " + st.msg : (STATUS_TEXT[st.state] || st.msg || "");
      if (on && st.state === "off") txt = cf.enabled ? "연결됨 · 확인 중…" : "연결됨 · 자동 동기화가 꺼져 있어요.";
      if (!on) txt = STATUS_TEXT.off;
      s.textContent = txt; s.className = "set-status " + dotClass(on ? st.state : "off");
    }
    $("#cl-form").hidden = on;
    $("#cl-on").hidden = !on || st.state === "first";
    $("#cl-first").hidden = !(on && st.state === "first");
    if (!on) {
      // 기본 창고면 주소·키 칸은 비워 둔다(비우면 기본 창고). 따로 쓰는 창고만 채워서 보여 준다.
      if (cf.custom) { if (!$("#cl-url").value) $("#cl-url").value = cf.url; if (!$("#cl-key").value) $("#cl-key").value = cf.key; $("#cl-adv").open = true; }
      if (!$("#cl-email").value) $("#cl-email").value = cf.email;
    }
    else { $("#cl-acc").textContent = cf.email || "-"; $("#cl-where").textContent = cf.custom ? cf.url.replace(/^https:\/\//, "") + " (내 창고)" : "기본 EPICREW 창고"; $("#cl-last").textContent = fmtTime(C.state().lastSyncAt); $("#cl-auto").checked = cf.enabled; }
  }
  function paintDot() { var d = $("#set-cloud-dot"); if (d && C) d.className = "set-dot " + (C.cfg().loggedIn ? dotClass(C.status().state) : ""); }

  function afterLogin(res) {
    if (res && res.first) {
      var desc = $("#cl-first-desc");
      if (!res.remoteCount) { return C.firstSync("up").then(function () { toast("클라우드에 처음으로 올렸습니다."); renderCloud(); }); }
      if (desc) desc.textContent = "클라우드에 이미 데이터 묶음 " + res.remoteCount + "개가 있습니다. 이 브라우저의 데이터로 클라우드를 채울지, 클라우드 데이터를 이 브라우저로 받을지 골라 주세요. 어느 쪽이든 바꾸기 전 상태는 스냅샷으로 남깁니다.";
      renderCloud();
    } else renderCloud();
  }
  if (C) {
    $("#cl-login").addEventListener("click", function () {
      var btn = this, pw = $("#cl-pw").value;
      if (!pw) { toast("비밀번호를 입력하세요.", true); return; }
      btn.disabled = true; btn.textContent = "연결 중…";
      C.signIn($("#cl-url").value, $("#cl-key").value, $("#cl-email").value, pw)
        .then(function () { $("#cl-pw").value = ""; saveNow(); return C.sync({ allowPull: false }); })
        .then(afterLogin)
        .catch(function (e) { toast(e.message, true); var s = $("#cl-status"); if (s) { s.textContent = "연결하지 못했어요: " + e.message; s.className = "set-status err"; } })
        .then(function () { btn.disabled = false; btn.textContent = "로그인하고 연결"; });
    });
    $("#cl-sync").addEventListener("click", function () {
      saveNow();
      C.sync({ allowPull: false }).then(function (r) {
        if (r && r.first) return afterLogin(r);
        if (r && r.pending && r.pending.length) return askRemote(r.pending);
        toast("동기화했습니다."); renderCloud();
      }).catch(function (e) { toast(e.message, true); renderCloud(); });
    });
    $("#cl-logout").addEventListener("click", function () {
      confirmDialog("클라우드에서 로그아웃할까요? 이 브라우저의 데이터는 그대로 남고, 자동 저장만 멈춥니다.").then(function (ok) { if (ok) { C.signOut(); renderCloud(); paintDot(); } });
    });
    $("#cl-auto").addEventListener("change", function () { C.setEnabled(this.checked); renderCloud(); });
    $("#cl-up").addEventListener("click", function () {
      confirmDialog("이 브라우저의 데이터로 클라우드를 채웁니다. 계속할까요?").then(function (ok) {
        if (!ok) return; saveNow();
        return C.firstSync("up").then(function () { toast("클라우드에 올렸습니다."); renderCloud(); });
      }).catch(function (e) { toast(e.message, true); renderCloud(); });
    });
    $("#cl-down").addEventListener("click", function () {
      confirmDialog("클라우드의 데이터로 이 브라우저를 바꿉니다. 지금 상태는 스냅샷으로 남겨 둡니다. 계속할까요?").then(function (ok) {
        if (!ok) return; saveNow(); Store.lock();
        return C.firstSync("down").then(function () { toast("클라우드에서 받았습니다. 다시 시작합니다…"); reloadSoon(); });
      }).catch(function (e) { toast(e.message, true); setTimeout(function () { location.reload(); }, 1500); });
    });

    var asking = false;
    function askRemote(keys) {
      if (asking) return; asking = true;
      confirmDialog("다른 기기(또는 다른 탭)에서 바뀐 내용이 클라우드에 있습니다. 지금 불러올까요? (지금 상태는 스냅샷으로 남깁니다. ‘취소’하면 이 화면의 내용이 클라우드에 저장됩니다.)").then(function (ok) {
        asking = false;
        if (ok) { saveNow(); toast("불러오는 중…"); C.applyRemote().catch(function (e) { toast(e.message, true); }); }
        else { C.keepLocal(keys || []); }
      });
    }
    C.onStatus(function (st) {
      if (st && st.state === "remoteNewer") { askRemote(st.keys); return; }
      paintDot();
      if (settingsEl && settingsEl.classList.contains("show") && !$('[data-setpane="cloud"]').hidden) renderCloud();
    });
    paintDot();
    // 시작 직후 한 번 확인
    if (C.isOn()) setTimeout(function () { C.sync({ allowPull: false }).catch(function () {}); }, 3000);
    else setTimeout(showWelcome, 400);
  }

  /* ----- 새 브라우저: 이메일·비밀번호만으로 로그인하고 작품 불러오기 ----- */
  var OFF_KEY = "__cloudWelcomeOff", LATER_KEY = "epicrew_cloud_later";
  var cw = $("#cloudwelcome");
  // 이 브라우저에 아직 손댄 작품이 없으면 true (그럼 묻지 않고 클라우드 내용을 그대로 받는다)
  function localEmpty() {
    var idx = null; try { idx = JSON.parse(Store.getItem("epicrew_projects.v1") || "null"); } catch (_) {}
    var items = (idx && idx.items) || [];
    return !items.some(function (x) { return x && (!x.empty || String(x.title || "").trim()); });
  }
  function cwMsg(text, cls) { var m = $("#cw-msg"); if (!m) return; m.hidden = !text; m.textContent = text || ""; m.className = "set-status " + (cls || ""); }
  function closeWelcome() { if (cw) cw.classList.remove("show"); }
  function showWelcome(force) {
    if (!C || !cw || C.cfg().loggedIn) return;
    if (!force) {
      if (Store.getItem(OFF_KEY)) return;
      try { if (sessionStorage.getItem(LATER_KEY)) return; } catch (_) {}
    }
    var cf = C.cfg(); if (!$("#cw-email").value) $("#cw-email").value = cf.email || "";
    cwMsg(""); cw.classList.add("show");
    setTimeout(function () { ($("#cw-email").value ? $("#cw-pw") : $("#cw-email")).focus(); }, 30);
  }
  function later() {
    if ($("#cw-never") && $("#cw-never").checked) { Store.rawSet(OFF_KEY, "1"); Store.flush(); }
    try { sessionStorage.setItem(LATER_KEY, "1"); } catch (_) {}
    closeWelcome();
  }
  function welcomeLogin() {
    var btn = $("#cw-login"), email = $("#cw-email").value.trim(), pw = $("#cw-pw").value;
    if (!email || !pw) { cwMsg("이메일과 비밀번호를 모두 입력하세요.", "err"); return; }
    var cf = C.cfg();
    btn.disabled = true; btn.textContent = "연결 중…"; cwMsg("로그인하는 중…", "busy");
    var done = function () { btn.disabled = false; btn.textContent = "로그인하고 불러오기"; };
    C.signIn(cf.custom ? cf.url : "", cf.custom ? cf.key : "", email, pw)
      .then(function () { $("#cw-pw").value = ""; saveNow(); return C.sync({ allowPull: false }); })
      .then(function (res) {
        paintDot();
        if (res && res.first) {
          if (!res.remoteCount) return C.firstSync("up").then(function () { closeWelcome(); toast("로그인했어요. 이 브라우저의 작업을 클라우드에 올렸습니다."); });
          if (localEmpty()) {
            cwMsg("작품을 불러오는 중…", "busy"); Store.lock();
            return C.firstSync("down").then(function () { toast("작품을 불러왔습니다. 다시 시작합니다…"); reloadSoon(); });
          }
          // 이 브라우저에도 작업이 있으면 어느 쪽을 쓸지 설정 창에서 고르게 한다.
          closeWelcome(); openTab("cloud"); afterLogin(res); return;
        }
        if (res && res.pending && res.pending.length) { cwMsg("새 내용을 불러오는 중…", "busy"); saveNow(); return C.applyRemote(); }
        closeWelcome(); toast("로그인했어요. 클라우드와 연결되었습니다.");
      })
      .catch(function (e) { cwMsg("연결하지 못했어요: " + e.message, "err"); })
      .then(done, done);
  }
  if (cw && C) {
    $("#cw-login").addEventListener("click", welcomeLogin);
    $("#cw-pw").addEventListener("keydown", function (e) { if (e.key === "Enter") welcomeLogin(); });
    $("#cw-later").addEventListener("click", later);
    $("#cw-x").addEventListener("click", later);
  }

  window.EPIData = { openTab: openTab, exportNow: exportNow, showCloudLogin: function () { showWelcome(true); } };
})();
