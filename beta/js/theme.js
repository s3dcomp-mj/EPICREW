/* 다크 / 라이트 모드
 * - 고른 모드는 브라우저에 저장(localStorage "epicrew.theme.v1")하고 <html data-theme="..."> 로 표시한다.
 * - 색 변수(--text, --panel 등)는 style.css 의 html[data-theme=light] 에서 바꾼다.
 * - style.css 에 직접 적힌 어두운 회색(#1c1c1c 같은 것)은 이 파일이 읽어서 밝은 색으로 바꾼 규칙을 자동으로 만든다.
 *   그래서 나중에 style.css 를 고쳐도 라이트 모드가 따로 손볼 필요 없이 따라간다.
 *   빨강·초록·주황 같은 색 있는 색은 그대로 두고, 무채색(회색)만 바꾼다.
 */
(function(){
  // 시험판은 진짜 앱의 모드로 시작하되, 바꾼 값은 따로 저장한다
  var MAIN="epicrew.theme.v1", KEY=window.EPI_TRIAL?"epicrew_beta.theme.v1":MAIN;
  var root=document.documentElement;
  var theme="dark";
  try{ theme=(localStorage.getItem(KEY)||localStorage.getItem(MAIN))==="light"?"light":"dark"; }catch(e){}
  root.setAttribute("data-theme",theme);

  function clamp(v){ return Math.max(0,Math.min(255,Math.round(v))); }
  function hex(l,warm){ // l: 0~1 밝기 → 아주 살짝 따뜻한 회색
    var v=clamp(l*255), w=warm?Math.round(Math.min(3,(v-180)/25)):0; if(w<0)w=0;
    return "rgb("+v+", "+v+", "+clamp(v-w)+")";
  }
  // 배경·테두리용 어두운 회색 → 밝은 회색 (작을수록 어두움)
  function mapDark(L){
    if(L<=0.045) return 0.905;   // #0b 이하: 가장 바깥 틀
    if(L<=0.06)  return 0.915;   // #0c~#0f: 바깥 틀·그림 자리
    if(L<=0.075) return 0.945;   // #12: 작업 패널 (흰색보다 약간 어두운 바탕)
    if(L<=0.092) return 0.965;   // #14~#17: 카드
    if(L<=0.122) return 0.978;   // #18~#1f: 떠 있는 창·입력칸
    if(L<=0.155) return 0.905;   // #20~#27: 마우스 올림·선택
    if(L<=0.19)  return 0.865;   // #28~#30: 선
    if(L<=0.25)  return 0.81;    // #31~#3f: 진한 선
    if(L<=0.38)  return 0.72;    // #40~#60
    return 0.62;                 // #61~#73
  }
  function parse(c){
    var m=/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/.exec(c);
    if(!m)return null;
    return {r:+m[1],g:+m[2],b:+m[3],a:m[4]==null?1:+m[4]};
  }
  function neutral(c){ return Math.max(c.r,c.g,c.b)-Math.min(c.r,c.g,c.b)<=14; }
  function lum(c){ return (c.r+c.g+c.b)/765; }
  function withA(s,a){ return a>=1?s:s.replace("rgb(","rgba(").replace(")",", "+a+")"); }

  // 배경·테두리 색 하나 바꾸기 (바꿀 게 없으면 null)
  function mapBgColor(str){
    var c=parse(str); if(!c||c.a===0)return null;
    if(!neutral(c))return null;
    var L=lum(c);
    if(c.r>=235&&c.g>=235&&c.b>=235&&c.a<0.5) return "rgba(0, 0, 0, "+(+(c.a*0.9).toFixed(3))+")"; // 흰색 살짝 덮기 → 검정 살짝 덮기
    if(c.a<1&&L<0.03) return null;            // 반투명 검정(그림 위 덮개·그림자)은 그대로
    if(L>0.46) return null;                   // 이미 밝은 색(흰 창 등)은 그대로
    return withA(hex(mapDark(L),true),c.a);
  }
  // 글자 색: 밝은 회색 글자 → 어두운 회색 글자. 순수 흰색(그림 위 글자)은 그대로.
  function mapText(str){
    var c=parse(str); if(!c)return null;
    var L=lum(c);
    if(!neutral(c)){ // 밝은 색 글자(연두·노랑·연주황 등)는 같은 색을 진하게
      if(L<0.5)return null;
      var k=0.34/L; if(k>0.65)k=0.65;
      return withA("rgb("+clamp(c.r*k)+", "+clamp(c.g*k)+", "+clamp(c.b*k)+")",c.a);
    }
    if(L<0.55)return null;
    if(c.r>=253&&c.g>=253&&c.b>=253)return null;
    return withA(hex(Math.max(0.07,0.08+0.85*(0.94-L))),c.a);
  }
  function mapColorsIn(val,fn){
    return val.replace(/rgba?\([^)]*\)/g,function(m){ var r=fn(m); return r||m; });
  }

  var SKIP_SEL=/th-pc|th-letter|#busy|#tip\b|\.lb-|#lightbox/;

  function prefixSel(sel){
    var parts=[],depth=0,cur="";
    for(var i=0;i<sel.length;i++){var ch=sel[i];
      if(ch==="("||ch==="[")depth++; else if(ch===")"||ch==="]")depth--;
      if(ch===","&&depth===0){parts.push(cur);cur="";continue;}
      cur+=ch;}
    parts.push(cur);
    return parts.map(function(p){
      p=p.trim();
      if(/^(html|:root)\b/.test(p)) return p.replace(/^(html|:root)/,"html[data-theme=light]");
      return "html[data-theme=light] "+p;
    }).join(",");
  }

  // 규칙 하나를 라이트용으로 다시 적는다. 바꿀 색은 바꾸고, 나머지 색 관련 값은 그대로 옮겨 적어
  // 라이트 규칙끼리 원래 순서·우선순위(예: 버튼:hover, :disabled)가 똑같이 유지되게 한다.
  var COPY_PROPS=["color","background-color","border-top-color","border-right-color","border-bottom-color","border-left-color","outline-color","background-image","scrollbar-color","caret-color","fill","stroke"];
  var VAR_SHORT=["background","border","border-color","border-top","border-right","border-bottom","border-left","outline"];
  function convertRule(rule,out){
    var st=rule.style, decl=[], seen={};
    var skip=SKIP_SEL.test(rule.selectorText);
    function put(p,v){ if(seen[p])return; seen[p]=1; decl.push(p+":"+v+imp(st,p)); }
    var bgOrig=st.getPropertyValue("background-color"), colOrig=st.getPropertyValue("color");
    var bgc=parse(bgOrig), cc=parse(colOrig);
    if(!skip){
      // 밝은 회색 버튼 + 어두운 글자(주 버튼) → 라이트에선 어두운 버튼 + 밝은 글자
      if(bgc&&cc&&neutral(bgc)&&neutral(cc)&&lum(bgc)>0.86&&lum(bgc)<0.96&&lum(cc)<0.2&&!/input|textarea|select|field/.test(rule.selectorText)){
        put("background-color","rgb(38, 38, 38)"); put("color","rgb(245, 245, 243)");
      }
      // 어두운 바탕(바뀜) 위 흰 글자 → 어두운 글자
      if(cc&&cc.r>=253&&cc.g>=253&&cc.b>=253&&bgc&&bgc.a>=0.5&&mapBgColor(bgOrig)) put("color","rgb(31, 31, 31)");
    }
    COPY_PROPS.forEach(function(p){
      var v=st.getPropertyValue(p); if(!v||v.indexOf("url(")>=0)return;
      if(v.indexOf("var(")<0&&!skip){
        var fn=(p==="color"||p==="fill"||p==="stroke"||p==="caret-color")?mapText:mapBgColor;
        v=mapColorsIn(v,function(m){ return fn(m)||(p==="scrollbar-color"?mapText(m):null); });
      }
      put(p,v);
    });
    // var() 가 들어간 묶음 값(background:var(--panel) 등)은 그대로 옮긴다
    VAR_SHORT.forEach(function(p){
      var v=st.getPropertyValue(p); if(!v||v.indexOf("var(")<0||v.indexOf("url(")>=0)return;
      put(p,v);
    });
    if(decl.length) out.push(prefixSel(rule.selectorText)+"{"+decl.join(";")+"}");
  }
  function imp(st,p){ return st.getPropertyPriority(p)==="important"?" !important":""; }
  function walk(rules,out){
    for(var i=0;i<rules.length;i++){var r=rules[i];
      if(r.type===1) convertRule(r,out);
      else if(r.type===4){ var inner=[]; walk(r.cssRules,inner); if(inner.length) out.push("@media "+r.conditionText+"{"+inner.join("\n")+"}"); }
    }
  }
  function build(){
    if(document.getElementById("theme-light-gen"))return;
    var out=[];
    for(var i=0;i<document.styleSheets.length;i++){var sh=document.styleSheets[i];
      if(!sh.href||sh.href.indexOf("/css/style.css")<0)continue;
      try{ walk(sh.cssRules,out); }catch(e){ return; }
    }
    if(!out.length)return;
    var s=document.createElement("style"); s.id="theme-light-gen"; s.textContent=out.join("\n");
    document.head.appendChild(s);
  }

  window.EpiTheme={
    get:function(){ return root.getAttribute("data-theme")||"dark"; },
    set:function(t){
      t=t==="light"?"light":"dark";
      if(t==="light")build();
      root.setAttribute("data-theme",t);
      try{ localStorage.setItem(KEY,t); }catch(e){}
      document.dispatchEvent(new CustomEvent("epicrew-theme",{detail:t}));
    },
    build:build
  };
  // 이 파일은 style.css 다음에 불러오므로 바로 만들 수 있다. 혹시 못 만들면 다 불러온 뒤 다시 시도.
  if(theme==="light"){ build(); if(!document.getElementById("theme-light-gen")) window.addEventListener("load",build); }
})();
