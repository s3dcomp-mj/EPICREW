/* ===== 시험판 설정 =====
   이 파일은 시험판(/beta/)에만 있다. 새 메뉴 구성을 진짜 앱에 합칠 때는 이 파일과 index.html의 trial.js 줄만 빼면 된다
   (다른 파일은 window.EPI_TRIAL이 없으면 진짜 앱과 똑같이 동작한다).
   - 시험판은 진짜 앱과 주소(origin)가 같아서 브라우저 저장소를 함께 쓴다. 섞이지 않게 저장 이름을 모두 따로 쓴다.
     · IndexedDB "epicrew_beta" (진짜 앱 = "epicrew")  · 화면 기억·임시 저장 키도 따로
   - 처음 열 때 진짜 앱의 작품을 '읽기만' 해서 복사해 온다(store.js copyFromMain). 진짜 앱 쪽에는 아무것도 쓰지 않는다.
   - 클라우드(Supabase)에는 연결하지 않는다: 아래 cloud()가 진짜 Cloud를 대신한다. 할 일은 이 브라우저에만 담긴다. */
(function () {
  window.EPI_TRIAL = {
    db: "epicrew_beta", mainDb: "epicrew",
    journalKey: "__epicrew_beta_pending", routeKey: "epicrew_beta.route.v1",
    // 복사해 오지 않는 것: 클라우드 로그인 정보, API 키, 동기화 기록(내부 키는 형식 버전만 가져온다)
    skipKeys: ["epicrew_cloud", "epicrew_apikeys"],
    cloud: function () {
      var none = function () { return Promise.resolve({ pulledKeys: [] }); };
      return {
        trial: true, startupBusy: false, defaults: {},
        isOn: function () { return true; },   // 할 일 담기를 쓸 수 있게(저장은 이 브라우저에만)
        cfg: function () { return { url: "", key: "", email: "", loggedIn: true, enabled: false, custom: false }; },
        state: function () { return {}; }, status: function () { return { state: "off", msg: "" }; },
        signIn: function () { return Promise.reject(new Error("시험판은 클라우드에 연결하지 않아요.")); },
        signOut: function () {}, sync: none, firstSync: none, setEnabled: function () {}, forget: function () {},
        onStatus: function () {}, keepLocal: function () {}, markAppStarted: function () {}, applyRemote: none, startup: none,
        kvList: function (prefix) {
          return Promise.resolve(Store.keys().filter(function (k) { return k && k.indexOf(prefix) === 0; })
            .map(function (k) { return { key: k, value: Store.getItem(k) }; }));
        },
        kvPut: function (key, value) { Store.setItem(key, value); return Promise.resolve(); },
        kvDelete: function (key) { Store.removeItem(key); return Promise.resolve(); }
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
