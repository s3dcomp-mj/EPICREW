/* ===== 시험판 설정 =====
   이 파일은 시험판(/beta/)에만 있다. 새 메뉴 구성을 진짜 앱에 합칠 때는 이 파일과 index.html의 trial.js 줄만 빼면 된다
   (다른 파일은 window.EPI_TRIAL이 없으면 진짜 앱과 똑같이 동작한다).
   - 시험판은 진짜 앱과 주소(origin)가 같아서 브라우저 저장소를 함께 쓴다. 섞이지 않게 저장 이름을 모두 따로 쓴다.
     · IndexedDB "epicrew_beta2" (진짜 앱 = "epicrew")  · 화면 기억·임시 저장 키도 따로
   - 처음 열 때 진짜 앱의 작품을 '읽기만' 해서 복사해 온다(store.js copyFromMain). 진짜 앱 쪽에는 아무것도 쓰지 않는다.
   - 작품은 클라우드와 맞추지 않는다. 할 일을 전달할 때만 클라우드의 시험판 칸("__beta2.…")에 할 일과 작품 사본을 쓴다.
     처리하는 쪽은 `python3 tools/epicrew_cloud.py --beta tasks --full` 처럼 --beta를 붙인다. */
(function () {
  window.EPI_TRIAL = {
    db: "epicrew_beta2", mainDb: "epicrew",
    journalKey: "__epicrew_beta2_pending", routeKey: "epicrew_beta2.route.v1",
    // 복사해 오지 않는 것: 클라우드 로그인 정보, API 키, 동기화 기록(내부 키는 형식 버전만 가져온다)
    skipKeys: ["epicrew_cloud", "epicrew_apikeys"],
    // 클라우드에서 시험판이 쓸 수 있는 칸 이름의 앞 글자(cloud.js guard가 지킨다)
    cloudPrefix: "__beta2.",
    // 진짜 Cloud(real)를 감싸서 할 일만 주고받는다. 담아 둔 할 일은 이 브라우저에만, 전달한 할 일은 클라우드의 시험판 칸에도 둔다.
    cloud: function (real) {
      var P = "__beta2.", none = function () { return Promise.resolve({ pulledKeys: [] }); };
      function on() { return real.cfg().loggedIn; }
      function status(v) { try { return JSON.parse(v).status; } catch (_) { return ""; } }
      function localRows(prefix) {
        return Store.keys().filter(function (k) { return k && k.indexOf(prefix) === 0; }).map(function (k) { return { key: k, value: Store.getItem(k) }; });
      }
      return {
        trial: true, startupBusy: false, defaults: {},
        isOn: function () { return true; },   // 할 일 담기는 로그인 없이도 된다
        cfg: function () { return { url: "", key: "", email: "", loggedIn: true, enabled: false, custom: false }; },
        state: function () { return {}; }, status: function () { return { state: "off", msg: "" }; },
        // 전달하기에 필요한 로그인. 진짜 앱의 로그인과 따로라서 서로 로그아웃시키지 않는다.
        rpc: real.rpc, canSend: on, email: function () { return real.cfg().email; },
        signIn: function (email, pw) { return real.signIn("", "", email, pw); },
        signOut: real.signOut, sync: none, firstSync: none, setEnabled: function () {}, forget: function () {},
        onStatus: function () {}, keepLocal: function () {}, markAppStarted: function () {}, applyRemote: none, startup: none,
        kvList: function (prefix) {
          var rows = localRows(prefix);
          if (!on()) return Promise.resolve(rows);
          return real.kvList(P + prefix).then(function (far) {
            var by = {}; rows.forEach(function (r) { by[r.key] = r; });
            (far || []).forEach(function (r) {
              var k = r.key.slice(P.length);
              if (by[k] && status(by[k].value) === "applied") return;   // 이미 작품에 넣은 결과를 다시 넣지 않는다
              by[k] = { key: k, value: r.value };
            });
            return Object.keys(by).map(function (k) { return by[k]; });
          }, function (e) { console.warn("[시험판] 클라우드 할 일 확인 실패:", e.message); return rows; });
        },
        kvPut: function (key, value) {
          var st = status(value);
          if (st === "draft" || !on()) { Store.setItem(key, value); return Promise.resolve(); }
          var up = function (v) { return real.kvPut(P + key, v); };   // 떼어 둔 그림 표시가 있으면 그림으로 되돌려 보낸다
          if (st === "applied") { Store.setItem(key, value); return Store.expand(value).then(up); }
          return Store.expand(value).then(up).then(function () { Store.setItem(key, value); });   // 전달에 실패하면 '담김'으로 남는다
        },
        kvDelete: function (key) { Store.removeItem(key); return on() ? real.kvDelete(P + key) : Promise.resolve(); },
        // Claude가 참고할 작품 사본·어셋 파일(시험판 칸에만)
        putCopy: function (key, value) { return real.kvPut(P + key, value); }
      };
    },
    // 진짜 앱의 지금 작품을 다시 복사해 온다(시험판에서 바꾼 것은 사라진다).
    recopy: function () {
      return Store.takeSnapshot("진짜 앱에서 다시 복사하기 전").then(function () { Store.lock(); return Store.copyFromMain(true); }).then(function (n) {
        return Store.settle().then(function () { try { sessionStorage.removeItem(window.EPI_TRIAL.routeKey); } catch (_) {} location.reload(); return n; });
      });
    }
  };
})();
