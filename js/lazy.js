/* ===== 원본은 필요할 때만 (시험판, 2026-12-31) =====
   store.js는 시작할 때 큰 파일(그림·영상·소리)을 읽지 않는다. 화면 글(HTML)에는 원본 대신 표시(Store.TOKEN + 키)가 들어가고,
   이 파일이 그 표시가 붙은 칸이 화면에 보일 때(위아래 600px 여유) 원본을 읽어 바꿔 넣는다. 한 번 읽은 것은 새로고침할 때까지 다시 쓴다.
   - Lazy.url(키)  : 바로 주소를 준다. 읽어 둔 것이면 진짜 주소, 아니면 표시, 파일이 없으면 "". <img>·<video>·poster·href·배경 그림에 그대로 쓴다.
   - Lazy.real(주소): 그림을 캔버스에 그리거나 fetch할 때. 표시를 진짜 주소로 바꿔 주는 Promise. 표시가 아니면 그대로 돌려준다.
   ★ 화면에 없는 new Image()·fetch·<video>.play()에 표시를 바로 넣으면 투명한 그림이 되니 꼭 Lazy.real을 거칠 것. */
(function () {
  var urls = {}, waits = {}, RE = /data:image\/gif;base64,[A-Za-z0-9+\/=]*#k\.([\w.-]+)/, ATTRS = ["src", "poster", "href", "style"];
  var SEL = ATTRS.map(function (a) { return "[" + a + '*="#k."]'; }).join(",");
  function keyOf(u) { var m = RE.exec(String(u || "")); return m ? m[1] : ""; }
  function toBlob(v) {
    if (/^\s*<svg/.test(v)) return new Blob([v], { type: "image/svg+xml" });
    var i = v.indexOf(","); if (v.slice(0, 5) !== "data:" || i < 0) return null;
    var type = v.slice(5, i).split(";")[0] || "application/octet-stream", bin = atob(v.slice(i + 1)), a = new Uint8Array(bin.length);
    for (var k = 0; k < bin.length; k++) a[k] = bin.charCodeAt(k);
    return new Blob([a], { type: type });
  }
  function ready(k) {
    if (urls[k]) return Promise.resolve(urls[k]);
    return waits[k] || (waits[k] = Store.load(k).then(function (v) {
      var b = v ? toBlob(v) : null; return b ? (urls[k] = URL.createObjectURL(b)) : "";
    }).catch(function (e) { console.warn("[Lazy] 읽기 실패", k, e); return ""; }).then(function (u) { delete waits[k]; return u; }));
  }
  function keysIn(el) { return ATTRS.map(function (a) { return keyOf(el.getAttribute(a)); }).filter(Boolean); }
  function paint(el) {
    ATTRS.forEach(function (a) { var v = el.getAttribute(a), k = keyOf(v); if (k && urls[k]) el.setAttribute(a, v.replace(RE, urls[k])); });
  }
  function fill(el) { keysIn(el).forEach(function (k) { ready(k).then(function (u) { if (u) paint(el); }); }); }
  var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }); }, { rootMargin: "600px" });
  function see(el) {
    if (!el.matches || !el.matches(SEL)) return;
    var ks = keysIn(el); if (!ks.length) return;
    if (ks.every(function (k) { return urls[k]; })) paint(el); else { io.unobserve(el); io.observe(el); }
  }
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      if (m.type === "attributes") { see(m.target); return; }
      m.addedNodes.forEach(function (n) { if (n.nodeType !== 1) return; see(n); n.querySelectorAll(SEL).forEach(see); });
    });
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["src", "poster", "href"] });

  window.Lazy = {
    url: function (k) { return urls[k] || (Store.has(k) ? Store.TOKEN + k : ""); },
    real: function (u) { var k = keyOf(u); return k ? ready(k) : Promise.resolve(u || ""); },
    is: function (u) { return !!keyOf(u); },
    drop: function (k) { if (urls[k]) { URL.revokeObjectURL(urls[k]); delete urls[k]; } },
    // 그림의 진짜 크기를 알아야 할 때: 진짜 그림이 뜰 때마다 fn(가로, 세로)
    size: function (im, fn) { var f = function () { if (im.naturalWidth && !keyOf(im.src)) fn(im.naturalWidth, im.naturalHeight); }; im.addEventListener("load", f); if (im.complete) f(); }
  };
})();
