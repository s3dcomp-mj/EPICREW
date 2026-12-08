(function(){
  "use strict";

  /* ===== State ===== */
  let scenes=[], cutsByScene={}, selectedSceneId=null, lastSel=null, uid=0;
  let highlightedCut=null, dragCut=null, editingSceneId=null;
  let scenarios=[], activeId=null, renamingDocId=null, highlightOn=false, trash=[];
  let projectCast={chars:[],rels:[],relpos:{}};
  let projectLocs={locs:[]};
  let swSceneId=null, swMode="image", swSelCut=0, swRefs=[], swDragFrom=null, swGalMode="image", swGenCat="image", swDragRef=null;
  let swStage="storyboard";
  const SW_STAGE_LABEL={storyboard:"스토리보드",image:"이미지",video:"영상"};
  const SW_STAGE_SYS={
    storyboard:"너는 영화 콘티 아티스트다. 주어진 컷을 16:9 스토리보드 한 프레임 SVG로 그려라. viewBox=\"0 0 320 180\", 종이 질감의 옅은 회색 배경, 검정·회색 연필 선화로 인물/사물 구도와 블로킹, 카메라/동선은 화살표로 표시. 채색 없이 선화 위주. 절대 금지: 클래퍼보드(🎬)·카메라 등 어떤 아이콘, 상단 헤더바·제목바, 샷/렌즈/INT·EXT 등 라벨, 캡션·설명 텍스트, 워터마크, 테두리 안 글자. 오직 장면 구도만 그리고 프레임 안에 텍스트를 넣지 마라. 코드펜스·설명 없이 SVG만 출력.",
    image:"너는 AI 키프레임 아티스트다. 기준 스토리보드의 구도를 유지하면서 주어진 컷을 16:9 고품질 일러스트 한 장 SVG로 그려라. viewBox=\"0 0 320 180\", 분위기에 맞는 색감의 면·그라디언트와 인물/사물 실루엣, 조명·질감을 도형으로 표현. 절대 금지: 아이콘·클래퍼보드, 헤더바·제목바, 샷/라벨 텍스트, 캡션, 워터마크 등 프레임 안 모든 글자. 오직 이미지만. 코드펜스·설명 없이 SVG만 출력.",
    video:"너는 AI 영상 콘티 아티스트다. 기준 스틸 프레임에서 시작하는 모션을 16:9 SVG 한 프레임으로 표현하라. viewBox=\"0 0 320 180\", 기준 스틸과 같은 색감·구도, 카메라/피사체 움직임을 <animate> 또는 <animateTransform>로 은은하게 1~2개 넣어라. 절대 금지: 아이콘·클래퍼보드, 헤더바, 샷/라벨·캡션 등 프레임 안 모든 글자. 오직 화면만. 코드펜스·설명 없이 SVG만 출력."
  };
  function swCutArr(){const a=active();return (a&&a.cutsByScene[swSceneId])||[];}
  let swSceneEdit=false, swEditCut=-1;
  const SW_SETUP_KEYS=["timeOfday","weather","lighting","camera"];
  function ensureSceneSetup(sc){
    if(!sc.setup||typeof sc.setup!=="object")sc.setup={};
    SW_SETUP_KEYS.forEach(k=>{if(typeof sc.setup[k]!=="string")sc.setup[k]="";});
    return sc.setup;
  }
  function sceneRefBlock(sc){
    const s=ensureSceneSetup(sc), parts=[];
    if(sc.characters)parts.push("등장인물: "+sc.characters);
    if(sc.location)parts.push("장소: "+sc.location);
    if(s.timeOfday)parts.push("시간대: "+s.timeOfday);
    if(s.weather)parts.push("날씨: "+s.weather);
    if(s.lighting)parts.push("조명: "+s.lighting);
    if(s.camera)parts.push("카메라: "+s.camera);
    return parts.length?("\n장면 레퍼런스(모든 컷 공통): "+parts.join(" · ")):"";
  }
  function ensureCutPipe(cut){
    if(!cut.pipe)cut.pipe={};
    ["storyboard","image","video"].forEach(k=>{const s=cut.pipe[k]||{};cut.pipe[k]={versions:Array.isArray(s.versions)?s.versions:[],lockedId:s.lockedId||null};});
    return cut.pipe;
  }
  function lockedVer(pipe,stage){const s=pipe[stage];return s?s.versions.find(v=>v.id===s.lockedId)||null:null;}
  function stageLabel(s){return SW_STAGE_LABEL[s]||s;}
  function pipeDotsHTML(cut){
    const p=cut.pipe; const st=k=>(p&&p[k]&&p[k].lockedId)?" on":((p&&p[k]&&p[k].versions&&p[k].versions.length)?" part":"");
    return '<span class="sw-pipe" title="콘티 · 스틸 · 클립 진행"><i class="pd'+st("storyboard")+'"></i><i class="pd'+st("image")+'"></i><i class="pd'+st("video")+'"></i></span>';
  }
  function setSWStage(stage){
    swStage=stage; swMode=(stage==="video")?"video":"image";
    document.querySelectorAll("#sw-galmodes .sw-galmode").forEach(b=>b.classList.toggle("on",b.dataset.stage===stage));
    const ph={storyboard:"구도·블로킹을 묘사…",
              image:"디테일·표정·질감을 묘사…",
              video:"카메라 무빙·동작·속도감을 묘사…"}[stage];
    const pe=$("#sw-prompt"); if(pe)pe.placeholder=ph;
    renderSWStepper(); updateStageHint(); renderSWGallery();
    if(typeof renderSBBoard==="function")renderSBBoard();
  }
  function renderSWStepper(){
    const cuts=swCutArr();
    const anyLocked=st=>cuts.some(c=>c.pipe&&c.pipe[st]&&c.pipe[st].lockedId);
    const locked={storyboard:anyLocked("storyboard"),image:anyLocked("image"),video:anyLocked("video")};
    document.querySelectorAll("#sw-stepper .sw-step").forEach(b=>{
      const st=b.dataset.stage;
      b.classList.toggle("active",st===swStage);
      b.classList.toggle("done",locked[st]);
      b.classList.remove("locked");
    });
  }
  function updateStageHint(){ if(!document.getElementById("sw-hint"))return;
    const el=$("#sw-hint"); if(!el)return;
    const cut=swCutArr()[swSelCut];
    if(!cut){el.textContent="";return;}
    const p=ensureCutPipe(cut);
    el.textContent={
      storyboard:"",
      image:p.storyboard.lockedId?"":"⚠ 스토리보드를 먼저 확정하세요.",
      video:p.image.lockedId?"":"⚠ 이미지를 먼저 확정하세요."
    }[swStage];
  }
  function swSyncStage(){renderSWStepper();updateStageHint();renderSWGallery();}
  let projectTitle="1999, 신애에게", treeQuery="";
  let projectMeta={genre:"",logline:"",cast:"",aspect:"",resolution:"",runtime:""};
  const brandLogoSrc=(document.querySelector(".brand-logo")||{}).src||"";
  const nid=p=>p+(++uid);
  const collapsed={tree:false,scenario:false,scenes:false};
  const widths={tree:0,scenario:0,scenes:0};
  const ORDER=["tree","scenario","scenes"];
  const treeOpen=new Set();
  const MIN=220, FOLD_W=50;
  const FOLD_BY={};
  function foldW(k){return FOLD_BY[k]||FOLD_W;}
  const MAXW={tree:350};

  /* ===== Elements ===== */
  const $=s=>document.querySelector(s);
  const ws=$("#workspace");
  const pTree=$("#p-tree"), pScenario=$("#p-scenario"), pScenes=$("#p-scenes"), pCuts=$("#p-cuts");
  const treeBody=$("#tree-body");
  const editor=$("#editor"), editorHL=$("#editor-hl"), charcount=$("#charcount");
  const scenesBody=$("#scenes-body"), cutsBody=$("#cuts-body"), cutTitleEl=$("#cut-scene-title");
  const sceneCount=$("#scene-count"), cutCount=$("#cut-count");
  const btnAnalyze=$("#btn-analyze"), btnAddcut=$("#btn-addcut");
  let cutsView="card";
  const seltool=$("#seltool"), scrim=$("#scrim"), out=$("#m-out");
  const panelMap={tree:pTree,scenario:pScenario,scenes:pScenes};

  /* ===== AI 클라이언트 =====
     모든 Claude 호출은 aiRequest()를 거친다.
     지금은 사용자 본인 API 키(개인 도구)로 브라우저에서 직접 호출하고,
     나중에 서비스로 전환할 때는 이 함수의 호출 대상만 중간 서버로 바꾸면 된다. */
  const AI_ENDPOINT="https://api.anthropic.com/v1/messages";
  const AI_MODELS={"claude-opus-5-5":"Claude Opus 5.5","claude-sonnet-5-5":"Claude Sonnet 5.5","claude-fable-5-1":"Claude Fable 5.1"};
  const AI_DEFAULT_MODEL="claude-opus-5-5";
  const AI_LEGACY_MODELS={"claude-sonnet-4-6":"claude-sonnet-5-5","claude-opus-4-8":"claude-opus-5-5","claude-fable-5":"claude-fable-5-1"};
  function aiNormModel(m){ m=AI_LEGACY_MODELS[m]||m; return AI_MODELS[m]?m:""; }
  function aiModel(){ try{ return aiNormModel(aiPanel.model)||AI_DEFAULT_MODEL; }catch(_){ return AI_DEFAULT_MODEL; } }
  // 웹 검색 도구는 모델에 맞는 버전을 쓴다 (Fable은 기본 버전).
  function aiWebTools(model){ model=model||aiModel(); return [{type:(model==="claude-fable-5-1"?"web_search_20250305":"web_search_20260209"),name:"web_search"}]; }
  function aiErrorText(status,body){
    let msg=""; try{ msg=(JSON.parse(body).error||{}).message||""; }catch(_){ msg=(body||"").slice(0,180); }
    const base={401:"API 키가 올바르지 않습니다. 설정에서 키를 확인하세요.",403:"이 API 키로는 해당 모델을 쓸 수 없습니다.",404:"모델을 찾을 수 없습니다.",429:"요청이 많거나 사용 한도에 도달했습니다. 잠시 후 다시 시도하세요.",529:"API 서버가 혼잡합니다. 잠시 후 다시 시도하세요."}[status];
    return (base||("요청 실패 ("+status+")"))+(msg&&!base?(": "+msg):"");
  }
  async function aiRequest(o){
    const key=(loadApiKeys().anthropic||"").trim();
    if(!key)throw new Error("NO_KEY");
    const model=aiNormModel(o.model)||aiModel();
    const body={model,max_tokens:o.maxTokens||16000,messages:o.messages,fallbacks:"default"};
    if(o.system)body.system=o.system;
    if(o.tools&&o.tools.length)body.tools=o.tools;
    const res=await fetch(AI_ENDPOINT,{
      method:"POST",
      headers:{"x-api-key":key,"anthropic-version":"2023-06-01","anthropic-beta":"server-side-fallback-2026-07-01",
        "anthropic-dangerous-direct-browser-access":"true","content-type":"application/json"},
      body:JSON.stringify(body)});
    if(!res.ok){ const tx=await res.text().catch(()=>""); throw new Error(aiErrorText(res.status,tx)); }
    const data=await res.json();
    if(data.stop_reason==="refusal")throw new Error("AI가 이 요청을 처리하지 않았습니다. 표현을 바꿔 다시 시도해 보세요.");
    return data;
  }
  function aiText(data){ return ((data&&data.content)||[]).filter(b=>b.type==="text").map(b=>b.text).join("\n").trim(); }

  async function callClaude(user,system){
    return callChat([{role:"user",content:user}],system);
  }
  async function callChat(messages,system,tools){
    try{ return aiText(await aiRequest({messages,system,tools})); }
    catch(e){
      if(e&&e.message==="NO_KEY"){ if(typeof openSettings==="function")openSettings(); throw new Error("설정에서 Anthropic API 키를 먼저 입력하세요."); }
      throw e;
    }
  }
  // 잘린 응답도 마지막 완성 객체까지 복구
  function parseArray(txt){
    let t=txt.replace(/```json/gi,"").replace(/```/g,"").trim();
    const a=t.indexOf("["); if(a!==-1) t=t.slice(a);
    try{return JSON.parse(t);}catch(_){}
    const last=t.lastIndexOf("}");
    if(last!==-1){ try{return JSON.parse(t.slice(0,last+1)+"]");}catch(_){}}
    throw new Error("응답을 해석할 수 없습니다");
  }
  function parseObj(txt){
    let t=txt.replace(/```json/gi,"").replace(/```/g,"").trim();
    const a=t.indexOf("{"); if(a!==-1) t=t.slice(a);
    try{return JSON.parse(t);}catch(_){}
    const last=t.lastIndexOf("}");
    if(last!==-1){ try{return JSON.parse(t.slice(0,last+1));}catch(_){}}
    throw new Error("응답을 해석할 수 없습니다");
  }

  /* ===== Toast / loading ===== */
  let toastT;
  function toast(msg,err){const el=$("#toast");el.textContent=msg;el.classList.toggle("err",!!err);
    el.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove("show"),2600);}
  let busyN=0;
  function showBusy(msg){busyN++; const m=$("#busy-msg"); if(m)m.textContent=msg||"작업 중…"; const b=$("#busy"); if(b)b.hidden=false;}
  function hideBusy(){busyN=Math.max(0,busyN-1); if(busyN<=0){busyN=0; const b=$("#busy"); if(b)b.hidden=true;}}
  function loadBtn(btn,on,label){
    if(on){btn.dataset.label=btn.textContent;btn.disabled=true;btn.innerHTML='<span class="spin"></span>'+(label||"작업 중");showBusy(label||"작업 중…");}
    else{btn.disabled=false;btn.textContent=btn.dataset.label||label||"";hideBusy();}}
  const loadingHTML=t=>'<div class="loading"><span class="spin"></span>'+t+'</div>';

  /* ===== Char count + scenario highlight ===== */
  function refreshCount(){updateTopDrawer();}
  function updateTopDrawer(){
    let scn=0,cut=0; const chars=new Set();
    scenarios.forEach(s=>{
      const ss=Array.isArray(s.scenes)?s.scenes:[];
      scn+=ss.length;
      const cb=s.cutsByScene||{};
      ss.forEach(x=>{
        cut+=((cb[x.id]||[]).length);
        (x.characters||"").split(/[,，·]/).map(c=>c.trim()).filter(Boolean).forEach(c=>chars.add(c));
      });
    });
    const d=$("#ps-cnt-doc"),sc=$("#ps-cnt-scn"),ct=$("#ps-cnt-cut"),ca=$("#ps-cast");
    if(d)d.textContent=scenarios.length+"개";
    if(sc)sc.textContent=scn+"개";
    if(ct)ct.textContent=cut+"개";
    if(ca)ca.textContent=chars.size?[...chars].join(", "):"–";
  }
  /* 프로젝트 상세 표시 (읽기 전용) */
  function fillProjectForm(){
    const set=(id,v)=>{const el=$(id);if(el)el.textContent=(v&&String(v).trim())?v:"–";};
    const lg=$("#ps-logline"); if(lg){const v=(projectMeta.logline||"").trim(); lg.textContent=v||"–"; lg.title=v;}
    set("#ps-genre",projectMeta.genre);
    set("#ps-aspect",projectMeta.aspect);
    set("#ps-res",projectMeta.resolution);
    set("#ps-runtime",projectMeta.runtime);
    updateTopDrawer();
  }
  $("#tree-search").addEventListener("input",e=>{treeQuery=e.target.value;renderTree();});
  (function(){
    const chip=$("#userchip"), pop=$("#userpop"); let uopen=false;
    function place(){
      const r=chip.getBoundingClientRect(); const w=pop.offsetWidth, hgt=pop.offsetHeight;
      let left=r.left; if(left+w>window.innerWidth-8) left=window.innerWidth-8-w; if(left<8) left=8;
      let top=r.bottom+8; if(top+hgt>window.innerHeight-8) top=r.top-hgt-8; if(top<8) top=8;
      pop.style.left=left+"px"; pop.style.top=top+"px";
    }
    function openU(){pop.classList.add("show");place();uopen=true;}
    function closeU(){pop.classList.remove("show");uopen=false;}
    chip.addEventListener("click",e=>{e.stopPropagation();uopen?closeU():openU();});
    pop.addEventListener("click",e=>e.stopPropagation());
    pop.querySelectorAll(".ui-item").forEach(b=>b.addEventListener("click",()=>{
      const u=b.dataset.u;
      if(u==="logout")toast("로그아웃은 데모입니다.");
      else toast(b.textContent.trim()+" (데모)");
      closeU();
    }));
    document.addEventListener("click",()=>{if(uopen)closeU();});
    document.addEventListener("keydown",e=>{if(e.key==="Escape"&&uopen)closeU();});
  })();

  /* 상단 메뉴바 */
  function subList(){return ["하위 1","하위 2","하위 3"];}
  function mkItems(){return [1,2,3,4,5].map(n=>({label:"서브메뉴 "+n,children:subList()}));}
  const MENUS=[
    {name:"파일",items:mkItems()},
    {name:"사용자",items:mkItems()},
    {name:"도움말",items:mkItems()},
  ];
  let openMenu=null;
  function sep(){return '<div class="menu-sep"></div>';}
  function openMenuAt(i,btn){
    openMenu=i; const m=MENUS[i], pop=$("#menupop");
    closeSub();
    pop.innerHTML=m.items.map((it,j)=>{
      const sub=it.children&&it.children.length;
      return '<button class="mi'+(sub?" has-sub":"")+'" data-i="'+j+'">'+esc(it.label)+(sub?'<span class="ar">›</span>':'')+'</button>';
    }).join(sep());
    const r=btn.getBoundingClientRect();
    pop.style.left=r.left+"px"; pop.style.top=(r.bottom+6)+"px"; pop.classList.add("show");
    document.querySelectorAll(".menu-t").forEach(x=>x.classList.toggle("open",+x.dataset.menu===i));
    pop.querySelectorAll(".mi").forEach(el=>{
      const it=m.items[+el.dataset.i];
      el.addEventListener("mouseenter",()=>{
        pop.querySelectorAll(".mi").forEach(x=>x.classList.remove("act"));
        if(it.children&&it.children.length){el.classList.add("act");openSub(m,it,el);}else closeSub();
      });
      el.addEventListener("click",e=>{e.stopPropagation();
        if(it.children&&it.children.length)return;
        toast(m.name+" · "+it.label); closeMenu();});
    });
  }
  function openSub(m,it,el){
    const pop=$("#menupop2");
    pop.innerHTML=it.children.map((c,k)=>'<button class="mi" data-k="'+k+'">'+esc(c)+'</button>').join(sep());
    const r=el.getBoundingClientRect();
    pop.style.left=(r.right+5)+"px"; pop.style.top=(r.top-7)+"px"; pop.classList.add("show");
    pop.querySelectorAll(".mi").forEach(ci=>ci.addEventListener("click",e=>{e.stopPropagation();
      toast(m.name+" · "+it.label+" · "+it.children[+ci.dataset.k]); closeMenu();}));
  }
  function closeSub(){$("#menupop2").classList.remove("show");}
  function closeMenu(){openMenu=null;$("#menupop").classList.remove("show");closeSub();
    document.querySelectorAll(".menu-t").forEach(x=>x.classList.remove("open"));}
  (function buildMenubar(){
    const bar=$("#menubar");
    if(!bar)return;
    bar.innerHTML=MENUS.map((m,i)=>'<button class="menu-t" data-menu="'+i+'">'+esc(m.name)+'</button>').join("");
    bar.querySelectorAll(".menu-t").forEach(b=>{
      b.addEventListener("click",e=>{e.stopPropagation();const i=+b.dataset.menu; if(openMenu===i)closeMenu();else openMenuAt(i,b);});
      b.addEventListener("mouseenter",()=>{if(openMenu!==null&&openMenu!==+b.dataset.menu)openMenuAt(+b.dataset.menu,b);});
    });
  })();
  document.addEventListener("click",()=>{if(openMenu!==null)closeMenu();});

  /* 작업 중 패널 하이라이트 (1회 페이드인 후 2초 뒤 페이드아웃) */
  let lastFlashEl=null,lastFlashT=0;
  function flashPane(el){
    if(!el||el.classList.contains("collapsed"))return;
    const now=Date.now(); if(el===lastFlashEl&&now-lastFlashT<450)return;
    lastFlashEl=el; lastFlashT=now;
    el.classList.remove("active-pane"); void el.offsetWidth; el.classList.add("active-pane");
  }
  function markPane(p){flashPane(p);}
  ws.addEventListener("mousedown",e=>{const p=e.target.closest(".panel");if(p)markPane(p);});
  ws.addEventListener("focusin",e=>{const p=e.target.closest(".panel");if(p)markPane(p);});
  function markSW(c){flashPane(c);}

  /* 사이드바형 펼침/접힘 툴팁 */
  const TIPNAME={tree:"구조",scenario:"스토리",scenes:"장면",cuts:"컷"};
  function showTip(el,text){const tip=$("#tip");tip.textContent=text;tip.classList.add("show");
    const r=el.getBoundingClientRect();const tw=tip.offsetWidth;
    tip.style.top=(r.top+r.height/2)+"px";
    tip.style.left=((el.dataset.side==="right")?(r.left-tw-8):(r.right+8))+"px";}
  function hideTip(){$("#tip").classList.remove("show");}
  document.querySelectorAll(".fold[data-panel],.picon[data-panel]").forEach(el=>{
    el.addEventListener("mouseenter",()=>{const k=el.dataset.panel;showTip(el,TIPNAME[k]+(collapsed[k]?" 열기":" 닫기"));});
    el.addEventListener("mouseleave",hideTip);
    el.addEventListener("click",hideTip);
  });
  function scenePos(full,s){
    if(!s)return -1;
    if(s.spanText){const i=full.indexOf(s.spanText);if(i>=0)return i;}
    if(s.title){const t=s.title.trim();if(t){const i=full.indexOf(t);if(i>=0)return i;}}
    if(s.startText){let i=full.indexOf(s.startText);if(i>=0)return i;const t=s.startText.trim();if(t){i=full.indexOf(t);if(i>=0)return i;}}
    return -1;
  }
  function sceneHeaderPositions(full){
    const re=/^[ \t]*(?:s\s*#?\s*\d+|#\s*\d+|장면\s*\d+|씬\s*\d+)/gim, arr=[];
    let m; while((m=re.exec(full))){arr.push(m.index); if(re.lastIndex===m.index)re.lastIndex++;}
    return arr;
  }
  function sceneRange(sc){
    const full=editor.value;
    if(sc.spanText){const i=full.indexOf(sc.spanText);if(i>=0)return{start:i,end:i+sc.spanText.length};}
    const idx=scenes.indexOf(sc);
    const heads=sceneHeaderPositions(full);
    if(idx>=0&&heads.length===scenes.length){
      return {start:heads[idx], end:(idx+1<heads.length?heads[idx+1]:full.length)};
    }
    const a=scenePos(full,sc);
    if(a<0)return null;
    let end=full.length;
    for(let j=idx+1;j<scenes.length;j++){const p=scenePos(full,scenes[j]);if(p>a){end=p;break;}}
    return {start:a,end};
  }
  function isHdrLine(line){return /^\s*(?:s\s*#?\s*\d+|#\s*\d+|장면\s*\d+|씬\s*\d+)/i.test(line);}
  function isNoteLine(line){return /^\s*※/.test(line);}
  function isDivLine(line){return /^[\s\-─—_]{3,}$/.test(line)&&/[-─—_]/.test(line);}
  function fmtBlock(t){
    return t.split("\n").map(line=>{
      if(isDivLine(line))return '<span class="hr"></span>';
      if(isHdrLine(line))return '<span class="shl">'+esc(line)+'</span>';
      if(isNoteLine(line))return '<span class="note">'+esc(line)+'</span>';
      return esc(line);
    }).join("\n");
  }
  function updateHighlight(){
    if(!editorHL)return;
    const full=editor.value;
    const sc=scenes.find(s=>s.id===selectedSceneId);
    const r=(highlightOn&&sc)?sceneRange(sc):null;
    if(!r){editorHL.innerHTML=fmtBlock(full);}
    else editorHL.innerHTML='<span class="dim">'+fmtBlock(full.slice(0,r.start))+'</span><span id="hl-active">'+fmtBlock(full.slice(r.start,r.end))+'</span><span class="dim">'+fmtBlock(full.slice(r.end))+'</span>';
    editorHL.scrollTop=editor.scrollTop;
  }
  function scrollEditorToScene(){
    requestAnimationFrame(()=>{
      const m=editorHL&&editorHL.querySelector("#hl-active"); if(!m)return;
      const target=Math.max(0, m.offsetTop-28);
      try{ editor.scrollTo({top:target,behavior:"smooth"}); }
      catch(_){ editor.scrollTop=target; editorHL.scrollTop=target; }
    });
  }
  editor.addEventListener("input",()=>{refreshCount();updateHighlight();const a=active&&active();if(a)a.text=editor.value;});
  editor.addEventListener("scroll",()=>{editorHL.scrollTop=editor.scrollTop;});
  function clearSceneSel(){
    if(!selectedSceneId&&!highlightOn)return;
    selectedSceneId=null;highlightOn=false;highlightedCut=null;
    if(btnAddcut)btnAddcut.disabled=true;
    renderScenes();renderCuts();updateHighlight();
  }
  editor.addEventListener("mousedown",clearSceneSel);
  refreshCount();

  /* ===== Scenario editor toolbar (size / align / color) ===== */
  let edStyle={size:17,align:"left"};
  function applyEdStyle(st){
    edStyle={...edStyle,...(st||{})};
    const lh=Math.round(edStyle.size*2.34)+"px";
    editor.style.fontSize=editorHL.style.fontSize=edStyle.size+"px";
    editor.style.lineHeight=editorHL.style.lineHeight=lh;
    editor.style.textAlign=editorHL.style.textAlign=edStyle.align;
    $("#ed-size").textContent=edStyle.size;
    document.querySelectorAll(".etool[data-align]").forEach(b=>b.classList.toggle("on",b.dataset.align===edStyle.align));
    const a=active&&active(); if(a)a.style={...edStyle};
  }
  $("#ed-dec").addEventListener("click",()=>applyEdStyle({size:Math.max(11,edStyle.size-1)}));
  $("#ed-inc").addEventListener("click",()=>applyEdStyle({size:Math.min(28,edStyle.size+1)}));
  document.querySelectorAll(".etool[data-align]").forEach(b=>b.addEventListener("click",()=>applyEdStyle({align:b.dataset.align})));
  applyEdStyle();

  function insertAtCursor(text){
    const ta=editor, s=(ta.selectionStart!=null?ta.selectionStart:ta.value.length), e=(ta.selectionEnd!=null?ta.selectionEnd:s);
    ta.value=ta.value.slice(0,s)+text+ta.value.slice(e);
    const pos=s+text.length; ta.focus(); ta.selectionStart=ta.selectionEnd=pos;
    const a=active(); if(a)a.text=ta.value; refreshCount(); updateHighlight();
  }
  $("#ed-divider").addEventListener("click",()=>insertAtCursor("\n- - - - - - - -\n"));
  function renumberScenesInText(t){
    let k=0;
    return t.split("\n").map(line=>{
      if(!isHdrLine(line))return line;
      k++;
      return line.replace(/^(\s*)(s\s*#?\s*|장면\s*|씬\s*|#\s*)(\d+)/i,(m,a,b)=>a+b+k);
    }).join("\n");
  }
  function applyParaType(type){
    const ta=editor, v=ta.value, s=ta.selectionStart, e=ta.selectionEnd;
    const ls=v.lastIndexOf("\n",s-1)+1;
    let le=v.indexOf("\n",e); if(le<0)le=v.length;
    const before=v.slice(0,ls), block=v.slice(ls,le), after=v.slice(le);
    const stripTab=l=>l.replace(/^\t+/,"");
    const stripScene=l=>l.replace(/^\s*(?:s\s*#?\s*\d+[.)]?\s*|장면\s*\d+[.)]?\s*|씬\s*\d+[.)]?\s*)/i,"");
    const stripNote=l=>l.replace(/^\s*※\s?/,"");
    const base=l=>stripNote(stripScene(stripTab(l)));
    const out=block.split("\n").map(line=>{
      if(isDivLine(line))return line;
      if(type==="body")return base(line);
      if(type==="dlg")return "\t"+base(line);
      if(type==="note")return "\t※ "+base(line);
      let l=stripNote(stripTab(line)); if(!isHdrLine(l))l="S#1. "+l; return l;
    });
    let full=renumberScenesInText(before+out.join("\n")+after);
    const st=ta.scrollTop;
    ta.value=full;
    const a=active(); if(a)a.text=full;
    const caret=Math.min(ls,full.length);
    ta.selectionStart=ta.selectionEnd=caret;
    try{ta.focus({preventScroll:true});}catch(_){ta.focus();}
    ta.scrollTop=st;
    refreshCount(); updateHighlight();
  }
  document.querySelectorAll(".ptool[data-para]").forEach(b=>b.addEventListener("click",()=>applyParaType(b.dataset.para)));
  let edTheme="dark";
  function applyEdTheme(t){
    edTheme=t||"dark";
    const w=document.querySelector(".editor-wrap"), f=$("#scnfull");
    [w,f].forEach(el=>{if(!el)return;el.classList.remove("th-pc","th-letter");if(edTheme==="pc")el.classList.add("th-pc");else if(edTheme==="letter")el.classList.add("th-letter");});
  }
  $("#ed-theme").addEventListener("change",e=>applyEdTheme(e.target.value));

  /* ===== 스토리 전체화면(확대) ===== */
  const sfEditor=$("#sf-editor");
  function openScnFull(){
    const a=active();
    $("#sf-title").textContent=(a&&a.name)||"스토리";
    sfEditor.value=editor.value;
    sfEditor.style.fontSize=edStyle.size+"px";
    sfEditor.style.textAlign=edStyle.align;
    $("#sf-size").textContent=edStyle.size;
    $("#scnfull").classList.add("show");
    const th=$("#ed-theme"); if(th)th.value=edTheme;
    applyEdTheme(edTheme);
    requestAnimationFrame(()=>sfEditor.focus());
  }
  function closeScnFull(){
    editor.value=sfEditor.value;
    const a=active(); if(a)a.text=editor.value;
    refreshCount(); updateHighlight();
    $("#scnfull").classList.remove("show");
  }
  $("#btn-expand").addEventListener("click",openScnFull);
  $("#sf-back").addEventListener("click",closeScnFull);
  sfEditor.addEventListener("input",()=>{editor.value=sfEditor.value;const a=active();if(a)a.text=editor.value;refreshCount();updateHighlight();});
  $("#sf-dec").addEventListener("click",()=>{applyEdStyle({size:Math.max(11,edStyle.size-1)});sfEditor.style.fontSize=edStyle.size+"px";$("#sf-size").textContent=edStyle.size;});
  $("#sf-inc").addEventListener("click",()=>{applyEdStyle({size:Math.min(28,edStyle.size+1)});sfEditor.style.fontSize=edStyle.size+"px";$("#sf-size").textContent=edStyle.size;});

  /* ===== Save / Load ===== */
  $("#btn-save").addEventListener("click",()=>{
    saveActiveFromUI();
    const data={app:"scene-workspace",version:2,scenarios,activeId,trash};
    const blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"});
    const a=document.createElement("a");a.href=URL.createObjectURL(blob);
    a.download="scenario-"+new Date().toISOString().slice(0,10)+".json";
    document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(a.href);
    toast("스토리를 저장했습니다.");
  });
  $("#btn-load").addEventListener("click",()=>$("#file-load").click());
  $("#file-load").addEventListener("change",e=>{
    const f=e.target.files&&e.target.files[0]; if(!f)return;
    const r=new FileReader();
    r.onload=()=>{
      try{
        const d=JSON.parse(r.result);
        if(Array.isArray(d.scenarios)&&d.scenarios.length){
          scenarios=d.scenarios.map(s=>({id:s.id||nid("doc"),name:s.name||"스토리",text:s.text||"",
            scenes:Array.isArray(s.scenes)?s.scenes:[],cutsByScene:s.cutsByScene&&typeof s.cutsByScene==="object"?s.cutsByScene:{},
            style:s.style||{size:14,align:"left"}}));
          activeId=d.activeId&&scenarios.some(s=>s.id===d.activeId)?d.activeId:scenarios[0].id;
        } else {
          // v1 단일 스토리 호환
          const o=newScenarioObj("스토리 1");
          o.text=d.scenario||""; o.scenes=Array.isArray(d.scenes)?d.scenes:[];
          o.cutsByScene=d.cutsByScene&&typeof d.cutsByScene==="object"?d.cutsByScene:{};
          if(d.style)o.style=d.style;
          scenarios=[o]; activeId=o.id;
        }
      }catch(_){
        const o=newScenarioObj("스토리 1"); o.text=r.result; scenarios=[o]; activeId=o.id;
      }
      uid+=100000; treeOpen.add("grp-scn"); treeOpen.add(activeId);
      trash=Array.isArray(d.trash)?d.trash:[];
      loadActiveIntoUI(); renderTree();
      toast("스토리를 불러왔습니다.");
    };
    r.readAsText(f); e.target.value="";
  });

  /* ===== Scene analysis ===== */
  btnAnalyze.addEventListener("click",analyzeScenes);
  async function analyzeScenes(){
    const text=editor.value.trim();
    if(!text){toast("먼저 스토리를 작성하세요.",true);return;}
    if(scenes.length>0 && !(await confirmDialog("장면 분석을 다시 실행하면 장면별 컷 리스트는 삭제됩니다. 계속하시겠습니까?")))return;
    btnAnalyze.classList.add("loading"); btnAnalyze.disabled=true;
    blurActiveEditable();
    scenesBody.innerHTML=loadingHTML("장면을 분할하는 중…");
    showBusy("스토리를 장면으로 분할하는 중입니다…");
    try{
      const o=await callClaude(
        "다음 스토리를 장면(Scene) 단위로 분할해줘.\n\n"+text,
        "너는 영화 스토리를 장면 단위로 분해하는 분석가다. 입력 스토리를 장면별로 나눠라. "+
        "각 객체 키: number(정수), title(슬러그라인, 예 'S#1. 장소 / 시간'), summary(한 문장 요약), "+
        "description(2문장 이내의 핵심 인물·동선), "+
        "characters(이 장면에 등장하는 인물 이름들을 쉼표로), location(이 장면의 장소/로케이션), "+
        "startText(이 장면의 시작 = 슬러그라인(제목 줄)의 첫 글자다. 제목 줄(예 'S#1. …')의 첫 8~16자를 공백·줄바꿈 포함 원문 그대로 발췌하라. 본문이 아니라 반드시 제목 줄에서 시작. 절대 수정·요약 금지). "+
        "반드시 JSON 배열만 출력. 마크다운·코드펜스·여분 텍스트 금지."
      );
      const arr=parseArray(o);
      scenes=arr.map((s,i)=>({id:nid("s"),number:s.number||i+1,title:s.title||("S#"+(s.number||i+1)),
        summary:s.summary||"",description:s.description||"",characters:s.characters||"",location:s.location||"",
        status:"준비",startText:s.startText||""}));
      cutsByScene={};selectedSceneId=null;highlightedCut=null;
      if(active()){active().scenes=scenes;active().cutsByScene=cutsByScene;}
      renderScenes();renderCuts();updateHighlight();
      toast(scenes.length+"개 장면으로 분할했습니다.");
    }catch(e){
      scenesBody.innerHTML='<div class="empty"><div class="big">분석에 실패했습니다</div><div class="sub">'+esc(e.message)+' — 잠시 후 다시 시도하세요.</div></div>';
      toast("장면 분석 실패: "+e.message,true);
    }finally{btnAnalyze.classList.remove("loading"); btnAnalyze.disabled=false; hideBusy();}
  }

  const STATUSES=["준비","진행중","완료"];
  function statusSelect(s){
    let o=STATUSES.map(v=>'<option value="'+v+'"'+(s.status===v?" selected":"")+'>'+v+'</option>').join("");
    return '<select class="sstatus st-'+(s.status||"준비")+'" data-id="'+s.id+'">'+o+'</select>';
  }
  function metaRow(s){
    const info=
      (s.location?'<div class="mrow"><span class="mk">로케이션</span><span>'+esc(s.location)+'</span></div>':'')+
      (s.characters?'<div class="mrow"><span class="mk">등장인물</span><span>'+esc(s.characters)+'</span></div>':'')+
      '<div class="mrow"><span class="mk">상태</span>'+statusSelect(s)+'</div>';
    const actions=(s.id===selectedSceneId)?
      '<div class="scene-actions">'+

      '</div>':'';
    return '<div class="smeta"><div class="minfo">'+info+'</div></div>'+actions;
  }
  function bindStatus(card){
    const sel=card.querySelector(".sstatus"); if(!sel)return;
    sel.addEventListener("click",e=>e.stopPropagation());
    sel.addEventListener("mousedown",e=>e.stopPropagation());
    sel.addEventListener("change",e=>{e.stopPropagation();
      const sc=scenes.find(x=>x.id===sel.dataset.id); if(sc){sc.status=sel.value;sel.className="sstatus st-"+sel.value;}});
  }
  function blurActiveEditable(){ const ae=document.activeElement; if(ae&&ae.isContentEditable){ try{ae.blur();}catch(_){} } }
  function renderScenes(){
    blurActiveEditable();
    renderTree();
    sceneCount.textContent=scenes.length; $("#cl-scenes").textContent=scenes.length;
    if(!scenes.length){scenesBody.innerHTML='<div class="empty"><div class="big">아직 분석된 장면이 없습니다</div><div class="sub">왼쪽에 스토리를 작성하고 ‘장면 분석’을 누르세요.</div></div>';return;}
    const wrap=document.createElement("div");wrap.className="list";
    scenes.forEach(s=>{
      const c=document.createElement("div");
      const editing=s.id===editingSceneId;
      c.className="scene card"+(s.id===selectedSceneId?" sel":"")+(editing?" editing":"");
      c.dataset.id=s.id;
      if(editing){
        c.innerHTML=
          '<div class="row"><span class="no">S#'+s.number+'</span>'+
            '<span class="rowsp"></span><button class="iconbtn del-scene" title="장면 삭제">🗑</button><button class="btn xs primary done">완료</button></div>'+
          '<div class="title ed" contenteditable="true" data-ph="슬러그라인" data-field="title" data-id="'+s.id+'">'+esc(s.title)+'</div>'+
          '<div class="summary ed" contenteditable="true" data-ph="한 줄 요약" data-field="summary" data-id="'+s.id+'">'+esc(s.summary)+'</div>'+
          '<div class="desc ed" contenteditable="true" data-ph="장면 설명" data-field="description" data-id="'+s.id+'">'+esc(s.description)+'</div>'+
          '<div class="smeta"><div class="minfo">'+
            '<div class="mrow"><span class="mk">로케이션</span><span class="ed" style="flex:1" contenteditable="true" data-ph="로케이션" data-field="location" data-id="'+s.id+'">'+esc(s.location)+'</span></div>'+
            '<div class="mrow"><span class="mk">등장인물</span><span class="ed" style="flex:1" contenteditable="true" data-ph="등장인물" data-field="characters" data-id="'+s.id+'">'+esc(s.characters)+'</span></div>'+
            '<div class="mrow"><span class="mk">상태</span>'+statusSelect(s)+'</div>'+
          '</div></div>';
        const save=()=>c.querySelectorAll("[contenteditable]").forEach(ed=>{const sc=scenes.find(x=>x.id===ed.dataset.id);if(sc)sc[ed.dataset.field]=ed.innerText.trim();});
        c.querySelectorAll("[contenteditable]").forEach(ed=>ed.addEventListener("blur",save));
        bindStatus(c);
        c.querySelector(".done").addEventListener("click",ev=>{ev.stopPropagation();save();
          editingSceneId=null;renderScenes();updateHighlight();toast("장면을 수정했습니다.");});
        c.querySelector(".del-scene").addEventListener("click",ev=>{ev.stopPropagation();deleteScene(s.id);});
      } else {
        c.innerHTML=
          '<div class="row"><span class="no">S#'+s.number+'</span>'+
            '<span class="title" data-field="title" data-id="'+s.id+'">'+esc(stripSlug(s.title))+'</span>'+
            '<span class="rowsp"></span><button class="iconbtn edit" title="장면 수정">✎</button></div>'+
          (s.summary?'<div class="summary" data-field="summary" data-id="'+s.id+'">'+esc(s.summary)+'</div>':'')+
          (s.description?'<div class="desc" data-field="description" data-id="'+s.id+'">'+esc(s.description)+'</div>':'')+
          metaRow(s);
        bindStatus(c);
        const genb=c.querySelector(".sc-act.gen");
        if(genb)genb.addEventListener("click",ev=>{ev.stopPropagation();
          if(selectedSceneId!==s.id)selectScene(s.id);
          splitTarget=null; openCutOpts("gen",genb);});
        c.querySelector(".edit").addEventListener("click",ev=>{ev.stopPropagation();
          editingSceneId=s.id;renderScenes();
          requestAnimationFrame(()=>{const t=scenesBody.querySelector('.scene.card[data-id="'+s.id+'"] .title.ed');if(t)t.focus();});});
        c.addEventListener("click",e=>{if(e.target.closest(".sstatus")||e.target.closest(".sc-act"))return;if((window.getSelection()+"").trim().length)return;selectScene(s.id);});
      }
      wrap.appendChild(c);
    });
    scenesBody.innerHTML="";scenesBody.appendChild(wrap);
  }
  function selectScene(id,fromCut){
    if(fromCut){selectedSceneId=id;highlightOn=true;}
    else if(id===selectedSceneId){selectedSceneId=null;highlightOn=false;highlightedCut=null;}
    else {highlightedCut=null;selectedSceneId=id;highlightOn=true;}
    const has=!!selectedSceneId; if(btnAddcut)btnAddcut.disabled=!has;
    renderScenes(); renderCuts(); updateHighlight();
    if(highlightOn&&selectedSceneId)scrollEditorToScene();
  }

  /* ===== Scenario documents ===== */
  function active(){return scenarios.find(s=>s.id===activeId)||null;}
  function newScenarioObj(name){return {id:nid("doc"),name:name||("스토리 "+(scenarios.length+1)),
    text:"",scenes:[],cutsByScene:{},style:{size:14,align:"left"}};}
  function loadActiveIntoUI(){
    const a=active(); if(!a)return;
    editor.value=a.text||""; scenes=a.scenes; cutsByScene=a.cutsByScene;
    applyEdStyle(a.style||{size:14,align:"left"});
    selectedSceneId=null;editingSceneId=null;highlightedCut=null;
    refreshCount();renderScenes();renderCuts();updateHighlight();
  }
  function saveActiveFromUI(){const a=active();if(a){a.text=editor.value;a.style={...edStyle};}}
  /* ===== auto local persistence (works in downloaded file; no-op where storage is blocked) ===== */
  const LS_KEY="sceneWorkspace.save.v2";
  function persistLocal(){
    try{ saveActiveFromUI();
      Store.setItem(LS_KEY, JSON.stringify({scenarios,activeId,trash,projectTitle,projectMeta,projectCast,projectLocs}));
    }catch(_){}
  }
  function restoreLocal(){
    try{
      const raw=Store.getItem(LS_KEY); if(!raw)return false;
      const d=JSON.parse(raw);
      if(!Array.isArray(d.scenarios)||!d.scenarios.length)return false;
      scenarios=d.scenarios.map(s=>({id:s.id||nid("doc"),name:s.name||"스토리",text:s.text||"",
        scenes:Array.isArray(s.scenes)?s.scenes:[],cutsByScene:(s.cutsByScene&&typeof s.cutsByScene==="object")?s.cutsByScene:{},
        style:s.style||{size:14,align:"left"}}));
      activeId=(d.activeId&&scenarios.some(s=>s.id===d.activeId))?d.activeId:scenarios[0].id;
      trash=Array.isArray(d.trash)?d.trash:[];
      if(d.projectTitle)projectTitle=d.projectTitle;
      if(d.projectMeta&&typeof d.projectMeta==="object")projectMeta={...projectMeta,...d.projectMeta};
      if(d.projectCast&&typeof d.projectCast==="object")projectCast={chars:Array.isArray(d.projectCast.chars)?d.projectCast.chars:[],rels:Array.isArray(d.projectCast.rels)?d.projectCast.rels:[],relpos:d.projectCast.relpos||{}};
      if(d.projectLocs&&typeof d.projectLocs==="object")projectLocs={locs:Array.isArray(d.projectLocs.locs)?d.projectLocs.locs:[]};
      scenes=active().scenes; cutsByScene=active().cutsByScene;
      uid+=100000;
      return true;
    }catch(_){ return false; }
  }
  function switchScenario(id){ if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage(); if(id===activeId)return; saveActiveFromUI(); activeId=id;
    treeOpen.add("grp-scn"); treeOpen.add(id); loadActiveIntoUI(); }
  function addScenario(){ saveActiveFromUI(); const o=newScenarioObj(); scenarios.push(o); activeId=o.id;
    treeOpen.add("grp-scn"); treeOpen.add(o.id); loadActiveIntoUI(); toast("새 스토리를 추가했습니다."); }

  /* ===== Tree navigator ===== */
  function stripSlug(t){return (t||"").replace(/^\s*S\s*#?\s*\d+\s*[.\-·:]?\s*/i,"")||t;}
  function cutTitle(c){const t=(c.description||"").trim();return t?(t.length>22?t.slice(0,22)+"…":t):(c.shot||"컷");}
  function charLocSets(){
    const chars=new Set(), locs=new Set();
    scenarios.forEach(sc=>(sc.scenes||[]).forEach(s=>{
      (s.characters||"").split(/[,，·]/).map(x=>x.trim()).filter(Boolean).forEach(c=>chars.add(c));
      if(s.location&&s.location.trim()) locs.add(s.location.trim());
    }));
    return {chars:[...chars],locs:[...locs]};
  }
  function caretHTML(id,has){return has?'<button class="caret'+(treeOpen.has(id)?" open":"")+'" data-toggle="'+id+'">▸</button>':'<span class="tw"></span>';}
  function group(id,label,count,open,addType){
    const right=addType?'<button class="grp-add" data-grpadd="'+addType+'" title="추가">＋</button>'
                       :'<span class="gcount">'+count+'</span>';
    return '<div class="tnode group" data-toggle="'+id+'" style="padding-left:6px">'+
      '<button class="caret'+(open?" open":"")+'"></button><span class="tlbl">'+label+'</span>'+right+'</div>';
  }
  function renderTree(){
    setTopTitle();
    const onPlan = $("#planpage") && $("#planpage").classList.contains("show");
    const fq=treeQuery.trim().toLowerCase(), filtering=!!fq;
    let h='<div class="tree">';
    h+='<div class="tnode home-row" data-home="1"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11.2 12 4l9 7.2"/><path d="M5 9.8V20h14V9.8"/><path d="M9.5 20v-5h5v5"/></svg><span class="tlbl">홈으로</span></div>';
    h+='<div class="tdiv"></div>';
    const {chars,locs}=charLocSets();
    const onCrew=$("#crewpage")&&$("#crewpage").classList.contains("show");
    h+='<div class="tnode group'+(onPlan?" active":"")+'" data-index="1" style="padding-left:6px"><span class="tw"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><path d="M3.5 9h17M9 9v11.5"/></svg></span><span class="tlbl">기획</span></div>';
    h+='<div class="tdiv"></div>';
    h+='<div class="tnode group'+(onCrew?" active":"")+'" data-crewpage="1" style="padding-left:6px"><span class="tw"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8.5" r="2.5"/><circle cx="16" cy="8.5" r="2.5"/><path d="M3.5 19a4.5 4.5 0 0 1 9 0M11.5 19a4.5 4.5 0 0 1 9 0"/></svg></span><span class="tlbl">크루</span></div>';
    h+='<div class="tdiv"></div>';
    const gC=treeOpen.has("grp-char")||filtering;
    h+=group("grp-char","인물",projectCast.chars.length,gC,"char");
    if(gC){
      h+='<div class="tnode leaf" data-castnav="casting" style="padding-left:12px"><span class="tw"><svg class="leafico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/></svg></span><span class="tlbl">캐릭터 생성</span></div>';
      h+='<div class="tnode leaf" data-castnav="board" style="padding-left:12px"><span class="tw"><svg class="leafico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="16" rx="1.5"/><rect x="13" y="4" width="7" height="9" rx="1.5"/></svg></span><span class="tlbl">캐릭터 보드</span></div>';
      h+='<div class="tnode leaf" data-castnav="rel" style="padding-left:12px"><span class="tw"><svg class="leafico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="7" r="2.5"/><circle cx="18" cy="7" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M7.7 8.8 10.6 16M16.3 8.8 13.4 16M8 7h8"/></svg></span><span class="tlbl">관계도</span></div>';
    }
    h+='<div class="tdiv"></div>';
    const gL=treeOpen.has("grp-loc")||filtering;
    h+=group("grp-loc","장소",projectLocs.locs.length,gL,"loc");
    if(gL){
      h+='<div class="tnode leaf" data-locnav="gen" style="padding-left:12px"><span class="tw"><svg class="leafico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"/><path d="M19 14l.8 2.2L22 17l-2.2.8L19 20l-.8-2.2L16 17l2.2-.8z"/></svg></span><span class="tlbl">장소 생성</span></div>';
      h+='<div class="tnode leaf" data-locnav="board" style="padding-left:12px"><span class="tw"><svg class="leafico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="7" height="16" rx="1.5"/><rect x="13" y="4" width="7" height="9" rx="1.5"/></svg></span><span class="tlbl">장소 보드</span></div>';
    }
    h+='<div class="tdiv"></div>';
    const gS=treeOpen.has("grp-scn")||filtering;
    h+=group("grp-scn","시나리오",scenarios.length,gS,"scn");
    if(gS){
      const onSW=$("#sw")&&$("#sw").classList.contains("show");
      scenarios.forEach(sc=>{
        const open=treeOpen.has(sc.id)||filtering, hasS=sc.scenes.length>0, isA=!onPlan && sc.id===activeId;
        const nm=(renamingDocId===sc.id)?'<input class="docname-edit" autocomplete="off">':'<span class="tlbl">'+esc(sc.name)+'</span>';
        h+='<div class="tnode doc'+(isA&&!onSW?" active":"")+'" data-doc="'+sc.id+'" style="padding-left:12px">'+
           caretHTML(sc.id,hasS)+
           '<svg class="docico" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>'+
           nm+
           '<span class="docbtns"><button class="dbtn menu" data-docmenu="'+sc.id+'" title="메뉴">⋯</button></span></div>';
        if(open&&hasS) sc.scenes.forEach(s=>{
          const sceneActive = onSW && s.id===swSceneId;
          h+='<div class="tnode scene'+(sceneActive?" active":"")+'" data-doc="'+sc.id+'" data-id="'+s.id+'" style="padding-left:22px">'+
             '<span class="tw"></span><span class="tlbl"><span class="no">S#'+s.number+'</span>'+esc(stripSlug(s.title))+'</span></div>';
        });
      });
    }
    h+='<div class="tdiv"></div>';
    h+='<div class="tnode group trashbtn" data-trash="1" style="padding-left:6px"><span class="tw"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l.9 12.1a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.5 7"/><path d="M10 11v6M14 11v6"/></svg></span><span class="tlbl">휴지통</span><span class="gcount">'+trash.length+'</span></div>';
    h+='</div>'; treeBody.innerHTML=h;
    renderTreeActions();
    if(renamingDocId){
      const inp=treeBody.querySelector(".docname-edit");
      const scd=scenarios.find(s=>s.id===renamingDocId);
      if(inp&&scd){
        inp.value=scd.name;
        let done=false;
        const finish=save=>{
          if(done)return; done=true;
          if(save){const v=inp.value.trim(); if(v)scd.name=v;}
          renamingDocId=null;
          /* blur 도중 innerHTML 교체 시 "node no longer a child" 에러가 나므로 렌더는 이벤트 종료 후로 미룬다 */
          setTimeout(()=>renderTree(),0);
        };
        inp.addEventListener("blur",()=>finish(true));
        inp.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();inp.blur();}else if(ev.key==="Escape"){ev.preventDefault();finish(false);}});
        inp.focus(); inp.select();
      }
    }
    updateTopDrawer();
    if(fq)filterTree(fq);
  }
  function filterTree(q){
    const rows=[...treeBody.querySelectorAll(".tnode")];
    rows.filter(r=>r.classList.contains("cut")).forEach(r=>{if(!r.textContent.toLowerCase().includes(q))r.style.display="none";});
    rows.filter(r=>r.classList.contains("scene")).forEach(r=>{
      const id=r.dataset.id, self=r.textContent.toLowerCase().includes(q);
      const cuts=rows.filter(x=>x.classList.contains("cut")&&x.dataset.id===id);
      if(self){cuts.forEach(c=>c.style.display="");}
      else if(!cuts.some(c=>c.style.display!=="none"))r.style.display="none";
    });
    rows.filter(r=>r.classList.contains("doc")).forEach(r=>{
      const id=r.dataset.doc, self=r.textContent.toLowerCase().includes(q);
      const scs=rows.filter(x=>x.classList.contains("scene")&&x.dataset.doc===id);
      if(!self&&!scs.some(s=>s.style.display!=="none"))r.style.display="none";
    });
    rows.filter(r=>r.classList.contains("leaf")).forEach(r=>{if(!r.textContent.toLowerCase().includes(q))r.style.display="none";});
  }
  function tog(id){treeOpen.has(id)?treeOpen.delete(id):treeOpen.add(id);renderTree();}
  function deleteScenario(id){
    if(scenarios.length<=1){toast("마지막 스토리는 삭제할 수 없습니다.",true);return;}
    const idx=scenarios.findIndex(s=>s.id===id); if(idx<0)return;
    const sc=scenarios[idx];
    trash.unshift({tid:nid("t"),kind:"scenario",label:sc.name,ts:Date.now(),data:sc});
    scenarios.splice(idx,1);
    if(activeId===id){activeId=scenarios[Math.max(0,idx-1)].id;treeOpen.add(activeId);loadActiveIntoUI();}
    renderTree(); toast("스토리를 휴지통으로 옮겼습니다.");
  }
  function deleteScene(id){
    const a=active(); if(!a)return;
    const i=a.scenes.findIndex(s=>s.id===id); if(i<0)return;
    const sc=a.scenes[i], cuts=a.cutsByScene[id]||[];
    trash.unshift({tid:nid("t"),kind:"scene",label:stripSlug(sc.title)||sc.title,ts:Date.now(),docId:a.id,data:{scene:sc,cuts}});
    a.scenes.splice(i,1); delete a.cutsByScene[id];
    a.scenes.forEach((s,k)=>s.number=k+1);
    if(selectedSceneId===id){selectedSceneId=null;highlightOn=false;}
    if(editingSceneId===id)editingSceneId=null;
    renderScenes(); renderCuts(); renderTree(); updateHighlight();
    toast("장면을 휴지통으로 옮겼습니다.");
  }
  /* ===== 휴지통 ===== */
  function openTrashPage(){
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#charpage")&&$("#charpage").classList.contains("show"))closeCharPage();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();
    if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    $("#trashpage").classList.add("show");
    tpReposition(); renderTrashPage();
  }
  function closeTrashPage(){ $("#trashpage").classList.remove("show"); $("#trashpage").style.left=""; }
  function tpReposition(){
    const tp=$("#trashpage"); if(!tp)return;
    if(!tp.classList.contains("show")){tp.style.left="";return;}
    const tree=$("#p-tree"); if(!tree){tp.style.left="0px";return;}
    tp.style.left=Math.max(0,Math.round(tree.getBoundingClientRect().right)+8)+"px";
  }
  const API_KEY_STORE="epicrew_apikeys";
  function loadApiKeys(){ try{return JSON.parse(Store.getItem(API_KEY_STORE))||{};}catch(_){return {};} }
  function openSettings(){
    const k=loadApiKeys();
    const an=$("#set-anthropic"), hg=$("#set-higgs"), gg=$("#set-google");
    if(an)an.value=k.anthropic||""; if(hg)hg.value=k.higgsfield||""; if(gg)gg.value=k.google||"";
    $("#settings").classList.add("show");
    if(an)setTimeout(()=>an.focus(),30);
  }
  function closeSettings(){$("#settings").classList.remove("show");}
  function saveSettings(){
    const k={ anthropic:(($("#set-anthropic")||{}).value||"").trim(), higgsfield:($("#set-higgs").value||"").trim(), google:($("#set-google").value||"").trim() };
    try{Store.setItem(API_KEY_STORE,JSON.stringify(k));}catch(_){}
    closeSettings(); toast("API 키를 저장했습니다."); if(typeof aiGateRefresh==="function")aiGateRefresh();
  }
  $("#set-x").addEventListener("click",closeSettings);
  $("#set-save").addEventListener("click",saveSettings);
  $("#settings").addEventListener("mousedown",e=>{if(e.target===$("#settings"))closeSettings();});
  function tpDateLabel(ts){
    if(!ts)return "날짜 없음";
    const d=new Date(ts), now=new Date();
    const day=(x)=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
    const diff=Math.round((day(now)-day(d))/86400000);
    const base=d.getFullYear()+"."+String(d.getMonth()+1).padStart(2,"0")+"."+String(d.getDate()).padStart(2,"0");
    if(diff===0)return "오늘 · "+base;
    if(diff===1)return "어제 · "+base;
    return base;
  }
  function renderTrashPage(){
    const v=$("#tp-view"); if(!v)return;
    const cnt=$("#tp-count"); if(cnt)cnt.textContent=trash.length;
    if(!trash.length){ v.innerHTML='<div class="trash-empty" style="padding:60px 20px;">휴지통이 비어 있습니다.<br>삭제한 스토리·장면·컷이 여기에 날짜순으로 정리됩니다.</div>'; return; }
    const kn={scenario:"스토리",scene:"장면",cut:"컷"};
    const sorted=trash.slice().sort((a,b)=>(b.ts||0)-(a.ts||0));
    let h='<div class="tp-wrap"><div class="tp-inner">', lastDate=null;
    sorted.forEach(t=>{
      const dl=tpDateLabel(t.ts);
      if(dl!==lastDate){ h+='<div class="tp-date">'+dl+'</div>'; lastDate=dl; }
      const tm=t.ts?new Date(t.ts):null;
      const time=tm?(String(tm.getHours()).padStart(2,"0")+":"+String(tm.getMinutes()).padStart(2,"0")):"—";
      h+='<div class="trash-row" data-t="'+t.tid+'"><span class="kind '+t.kind+'">'+kn[t.kind]+'</span>'+
         '<span class="lbl">'+esc(t.label||"(제목 없음)")+'</span>'+
         '<span class="tp-time">'+time+'</span>'+
         '<button class="act restore" data-act="restore" data-t="'+t.tid+'">복원</button>'+
         '<button class="act purge" data-act="purge" data-t="'+t.tid+'">영구삭제</button></div>';
    });
    h+='</div></div>';
    v.innerHTML=h;
    v.querySelectorAll(".act").forEach(b=>b.addEventListener("click",()=>{
      const t=trash.find(x=>x.tid===b.dataset.t); if(!t)return;
      if(b.dataset.act==="purge"){trash=trash.filter(x=>x.tid!==t.tid);persistLocal();renderTrashPage();renderTree();toast("영구 삭제했습니다.");}
      else restoreTrash(t);
    }));
  }
  function restoreTrash(t){
    if(t.kind==="scenario"){
      scenarios.push(t.data); trash=trash.filter(x=>x.tid!==t.tid);
      treeOpen.add("grp-scn"); persistLocal(); renderTrashPage(); renderTree(); toast("스토리를 복원했습니다.");
    } else if(t.kind==="scene"){
      const sc=scenarios.find(s=>s.id===t.docId);
      if(!sc){toast("원본 스토리가 없어 복원할 수 없습니다.",true);return;}
      sc.scenes.push(t.data.scene); sc.cutsByScene[t.data.scene.id]=t.data.cuts||[];
      sc.scenes.forEach((s,k)=>s.number=k+1);
      trash=trash.filter(x=>x.tid!==t.tid);
      if(sc.id===activeId)loadActiveIntoUI();
      persistLocal(); renderTrashPage(); renderTree(); toast("장면을 복원했습니다.");
    } else if(t.kind==="cut"){
      const sc=scenarios.find(s=>s.id===t.docId);
      const arr=sc&&sc.cutsByScene[t.sceneId];
      if(!arr){toast("원본 장면이 없어 복원할 수 없습니다.",true);return;}
      arr.push(t.data); arr.forEach((c,k)=>c.number=k+1);
      trash=trash.filter(x=>x.tid!==t.tid);
      if(sc.id===activeId)renderCuts();
      persistLocal(); renderTrashPage(); renderTree(); toast("컷을 복원했습니다.");
    }
  }
  { const c=$("#tp-close"); if(c)c.addEventListener("click",closeTrashPage);
    const cl=$("#tp-clear"); if(cl)cl.addEventListener("click",async()=>{ if(!trash.length)return; if(!(await confirmDialog("휴지통을 비우면 모든 항목이 영구 삭제됩니다. 계속하시겠습니까?")))return; trash=[]; persistLocal(); renderTrashPage(); renderTree(); toast("휴지통을 비웠습니다."); }); }
  function renderTreeActions(){
    const el=$("#tree-actions"); if(!el)return;
    el.innerHTML=
      '<button class="tact" data-settings="1"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 13a7.7 7.7 0 0 0 0-2l1.8-1.3-1.8-3.1-2.1.8a7.5 7.5 0 0 0-1.8-1L15 3H9l-.4 2.4a7.5 7.5 0 0 0-1.8 1l-2.1-.8-1.8 3.1L4.6 11a7.7 7.7 0 0 0 0 2l-1.8 1.3 1.8 3.1 2.1-.8a7.5 7.5 0 0 0 1.8 1L9 21h6l.4-2.4a7.5 7.5 0 0 0 1.8-1l2.1.8 1.8-3.1z"/></svg></span><span class="tl">설정</span></button>'+
      '<button class="tact" data-guide="1"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.3 9.2a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.2-2.7 4"/><circle cx="12" cy="17.2" r=".6" fill="currentColor" stroke="none"/></svg></span><span class="tl">제작 가이드</span></button>'+
      '<button class="tact" data-aichat="1"><span class="ti"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.3 0-2.6-.3-3.7-.8L4 21l1.4-4.5A8.5 8.5 0 1 1 21 12z"/></svg></span><span class="tl">AI채팅</span></button>';
  }
  $("#tree-actions").addEventListener("click",e=>{
    if(e.target.closest("[data-trash]")){openTrashPage();return;}
    if(e.target.closest("[data-settings]")){openSettings();return;}
    if(e.target.closest("[data-guide]")){toast("제작 가이드는 준비 중입니다.");return;}
    if(e.target.closest("[data-aichat]")){const f=$("#ask-claude"); if(f)f.click(); return;}
  });
  treeBody.addEventListener("click",e=>{
    if(e.target.closest(".docname-edit"))return;
    const car=e.target.closest(".caret");
    if(car&&car.dataset.toggle){e.stopPropagation();tog(car.dataset.toggle);return;}
    const dmenu=e.target.closest("[data-docmenu]");
    if(dmenu){e.stopPropagation();openDocMenu(dmenu,dmenu.dataset.docmenu);return;}
    const ddel=e.target.closest("[data-docdel]");
    if(ddel){e.stopPropagation();deleteScenario(ddel.dataset.docdel);return;}
    const gadd=e.target.closest("[data-grpadd]");
    if(gadd){e.stopPropagation();const k=gadd.dataset.grpadd;
      if(k==="scn")addScenario();
      else if(k==="char")openCastPage("casting");
      else if(k==="loc")openLocPage("gen");
      return;}
    if(e.target.closest("[data-home]")){goIndex();return;}
    if(e.target.closest("[data-index]")){openPlanPage();return;}
    if(e.target.closest("[data-guide]")){toast("제작 가이드는 준비 중입니다.");return;}
    if(e.target.closest("[data-trash]")){openTrashPage();return;}
    if(e.target.closest("[data-crewpage]")){openCrewPage();return;}
    const cnav=e.target.closest("[data-castnav]"); if(cnav){openCastPage(cnav.dataset.castnav);return;}
    const lnav=e.target.closest("[data-locnav]"); if(lnav){openLocPage(lnav.dataset.locnav);return;}
    const grp=e.target.closest(".tnode.group");
    if(grp){tog(grp.dataset.toggle);return;}
    const doc=e.target.closest(".tnode.doc");
    if(doc){const id=doc.dataset.doc;
      if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
      if($("#planpage").classList.contains("show"))closePlanPage();
      if($("#charpage").classList.contains("show"))closeCharPage();if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
      if($("#sw").classList.contains("show"))closeSceneWorkspace();
      if(id!==activeId)switchScenario(id);
      return;}
    const node=e.target.closest(".tnode.scene");
    if(!node)return;
    const docId=node.dataset.doc, id=node.dataset.id;
    if(docId&&docId!==activeId)switchScenario(docId);
    treeOpen.add(id);
    selectScene(id);
    openSceneWorkspace(id);
  });
  treeBody.addEventListener("dblclick",e=>{
    const doc=e.target.closest(".tnode.doc");
    if(!doc||e.target.closest(".caret")||e.target.closest("[data-docmenu]"))return;
    renamingDocId=doc.dataset.doc; renderTree();
  });
  let docMenuId=null;
  function openDocMenu(btn,id){
    docMenuId=id; const m=$("#docmenu"); if(!m)return;
    m.classList.add("show");
    const r=btn.getBoundingClientRect(), mw=m.offsetWidth||130, mh=m.offsetHeight||80;
    let left=r.left, top=r.bottom+4;
    if(left+mw>window.innerWidth-8)left=window.innerWidth-mw-8;
    if(top+mh>window.innerHeight-8)top=r.top-mh-4;
    m.style.left=Math.max(8,left)+"px"; m.style.top=Math.max(8,top)+"px";
  }
  function closeDocMenu(){ const m=$("#docmenu"); if(m)m.classList.remove("show"); docMenuId=null; }
  { const m=$("#docmenu"); if(m){
      m.addEventListener("mousedown",e=>e.stopPropagation());
      const rn=m.querySelector('[data-act="rename"]'); if(rn)rn.addEventListener("click",()=>{ const id=docMenuId; closeDocMenu(); if(id){renamingDocId=id; renderTree();} });
      const dl=m.querySelector('[data-act="delete"]'); if(dl)dl.addEventListener("click",()=>{ const id=docMenuId; closeDocMenu(); if(id)deleteScenario(id); });
    }
    document.addEventListener("mousedown",e=>{ if(!e.target.closest("#docmenu")&&!e.target.closest("[data-docmenu]"))closeDocMenu(); });
    document.addEventListener("keydown",e=>{ if(e.key==="Escape")closeDocMenu(); });
    window.addEventListener("scroll",()=>closeDocMenu(),true);
  }

  /* ===== Cut generation ===== */
  const CUT_SYS="너는 생성형 AI 영상(Seedance 2.0) 제작 콘티 작가다. 주어진 스토리 원문을 컷 단위로 분해하라. "+
    "원문의 대사·지문·행동·감정을 절대 누락하지 말고 각 컷에 정확히 배분하라. "+
    "각 객체 키: number(정수), "+
    "shot(샷 사이즈 약어, 예 'WS','MS','CU','ECU','2-shot'), "+
    "camera(카메라 앵글·움직임, 예 '아이레벨 고정','로우앵글 천천히 팬','핸드헬드 트래킹'), "+
    "description(피사체·동작·구도를 한 문장으로, 한국어), "+
    "dialogue(이 컷에서 실제로 나오는 대사를 원문 그대로. '인물명: 대사' 형식, 없으면 빈 문자열. 한 컷에 둘 이상의 대사가 들어가면 각 대사를 줄바꿈(\\n)으로 구분하라), "+
    "audio(사운드·효과음·음악·분위기 소리, 없으면 빈 문자열), "+
    "duration(예상 길이, 동작 호흡에 맞춰 보통 3~10초 사이 초 단위 정수), "+
    "prompt(Seedance 2.0 영상 생성용 한국어 프롬프트. 위 '공통 비주얼 룩'은 이 장면의 모든 컷에 이미 동일하게 적용되므로 조명·색온도·공간·날씨·질감을 새로 바꾸거나 룩과 모순되게 쓰지 말고, 그 룩을 전제로 이 컷에서만 달라지는 요소—샷 사이즈·카메라 움직임·인물의 표정과 미세한 몸짓·행동·감정선—을 2~4문장으로 구체적으로 묘사하라. 공통 룩과 어긋나는 새 조명·장소를 도입하지 마라. 해당 컷에 대사가 있으면 프롬프트 안에 '대사: \"…\"' 로 반드시 포함하라). "+
    "반드시 JSON 배열만 출력. 코드펜스·설명 금지.";
  /* 장면 전체가 공유하는 고정 비주얼 룩(공간·조명·색감 등) — 모든 컷 생성에 공통 주입 */
  const LOOK_SYS="너는 영화 촬영감독이다. 주어진 '장면 설정값'을 중심으로, 이 장면의 모든 컷이 공유하는 비주얼 룩을 간결하게 한 줄로 정리하라. "+
    "설정값(장소·시간대·날씨·조명·카메라 등)을 그대로 살리고, 설정에 없는 내용은 최소한으로만 자연스럽게 보완하라. "+
    "컷마다 달라지는 샷 사이즈·카메라 움직임·인물 동작은 절대 쓰지 마라. 한국어 1~2문장(간결하게), 본문만 출력. 머리말·따옴표·코드펜스 금지.";
  async function genSceneLook(sc,src){
    const s=ensureSceneSetup(sc);
    const fields=[
      sc.location?("장소: "+sc.location):"",
      s.timeOfday?("시간대: "+s.timeOfday):"",
      s.weather?("날씨: "+s.weather):"",
      s.lighting?("조명: "+s.lighting):"",
      s.camera?("카메라: "+s.camera):"",
      sc.characters?("등장인물: "+sc.characters):""
    ].filter(Boolean).join("\n");
    const o=await callClaude(
      "장면 제목: "+(sc.title||"")+
      "\n\n=== 장면 설정값(이 값을 중심으로 룩 작성) ===\n"+(fields||"(설정값 없음 — 제목·요약 기반으로 간결히)")+
      (sc.summary?("\n\n참고 요약: "+sc.summary):""),
      LOOK_SYS
    );
    return (o||"").replace(/```/g,"").trim();
  }
  let cutOptsMode="gen", splitTarget=null;
  /* (컷 생성은 각 장면 카드의 ‘＋ 컷 생성’ 버튼에서 실행) */
  function openCutOpts(mode,anchor){
    cutOptsMode=mode;
    const p=$("#cutopts");
    $("#co-h").textContent=(mode==="split")?"컷 나누기 옵션":"컷 생성 옵션";
    $("#co-gen").textContent=(mode==="split")?"나누기":"컷 생성";
    $("#co-count").value=""; $("#co-dur").value="";
    $("#co-count").placeholder=(mode==="split")?"2~4":"자동";
    p.classList.add("show");
    const r=anchor.getBoundingClientRect();
    let left=r.right-p.offsetWidth; if(left<8)left=8;
    let top=r.bottom+6; if(top+p.offsetHeight>window.innerHeight-8)top=Math.max(8,r.top-p.offsetHeight-6);
    p.style.left=left+"px"; p.style.top=top+"px";
    requestAnimationFrame(()=>{const c=$("#co-count");if(c)c.focus();});
  }
  function closeCutOpts(){$("#cutopts").classList.remove("show");}
  $("#co-gen").addEventListener("click",()=>{
    const cnt=parseInt($("#co-count").value,10), dur=parseInt($("#co-dur").value,10);
    const opts={count:(cnt>0?cnt:null), dur:(dur>0?dur:null)};
    closeCutOpts();
    if(cutOptsMode==="split"&&splitTarget)splitCut(splitTarget.sid,splitTarget.index,opts);
    else generateCuts(opts);
  });
  document.addEventListener("mousedown",e=>{
    if(!$("#cutopts").classList.contains("show"))return;
    if(e.target.closest("#cutopts")||e.target.closest(".sc-act.gen")||e.target.closest(".cut-split"))return;
    closeCutOpts();
  });
  function sceneSourceText(sc){const r=sceneRange(sc);return r?editor.value.slice(r.start,r.end).trim():"";}
  async function generateCuts(opts){
    opts=opts||{};
    const sc=scenes.find(s=>s.id===selectedSceneId);
    if(!sc){toast("장면을 먼저 선택하세요.",true);return;}
    if((cutsByScene[sc.id]||[]).length && !(await confirmDialog("컷을 다시 생성하면 기존 컷 리스트는 삭제됩니다. 계속하시겠습니까?")))return;
    const src=sceneSourceText(sc);
    let req="위 스토리 원문을 충실히 반영하여 이 장면을 Seedance 2.0 영상 생성용 컷(Cut) 리스트로 분해해줘.";
    if(opts.count)req+=" 반드시 정확히 "+opts.count+"개의 컷으로 분해하라.";
    if(opts.dur)req+=" 각 컷의 duration(길이)은 약 "+opts.dur+"초를 기준으로 맞추되 동작 호흡에 따라 ±1~2초 범위에서만 조정하라.";
    blurActiveEditable();
    if(cutsBody)cutsBody.innerHTML=loadingHTML("장면 룩을 정하는 중…");
    showBusy("컷을 생성하는 중입니다…");
    try{
      if(!(sc.look&&sc.look.trim())){ try{ sc.look=await genSceneLook(sc,src); }catch(_){ } }
      if(cutsBody)cutsBody.innerHTML=loadingHTML("컷을 분해하는 중…");
      const lookTxt=(sc.look&&sc.look.trim())?("\n\n=== 이 장면의 공통 비주얼 룩(모든 컷이 동일하게 공유) ===\n"+sc.look.trim()):"";
      const o=await callClaude(
        "장면 제목: "+sc.title+"\n요약: "+sc.summary+"\n설명: "+sc.description+
        "\n로케이션: "+(sc.location||"")+"\n등장인물: "+(sc.characters||"")+
        lookTxt+crewBlock()+
        "\n\n=== 스토리 원문(이 장면) ===\n"+(src||"(원문 없음 — 요약·설명 기반으로 작성)")+
        "\n\n"+req,
        CUT_SYS
      );
      cutsByScene[sc.id]=parseArray(o).map((c,i)=>({number:c.number||i+1,shot:c.shot||"",
        camera:c.camera||"",description:c.description||"",dialogue:c.dialogue||"",audio:c.audio||"",
        prompt:c.prompt||c.pnote||"",duration:normSec(c.duration)}));
      renderCuts(); if($("#sw")&&$("#sw").classList.contains("show")&&typeof renderSBBoard==="function")renderSBBoard(); toast(cutsByScene[sc.id].length+"개 컷을 생성했습니다.");
    }catch(e){
      if(cutsBody)cutsBody.innerHTML='<div class="empty"><div class="big">컷 생성에 실패했습니다</div><div class="sub">'+esc(e.message)+'</div></div>';
      toast("컷 생성 실패: "+e.message,true);
    }
    finally{ hideBusy(); }
  }
  function renumberCuts(sid){const a=cutsByScene[sid];if(a)a.forEach((c,i)=>c.number=i+1);}
  async function splitCut(sid,index,opts){
    opts=opts||{};
    const arr=cutsByScene[sid]; if(!arr||!arr[index]){toast("컷을 찾을 수 없습니다.",true);return;}
    const sc=scenes.find(s=>s.id===sid), c=arr[index];
    let req="아래 '대상 컷' 하나를 더 잘게 나눠서 여러 컷으로 만들어줘.";
    if(opts.count)req+=" 반드시 정확히 "+opts.count+"개의 컷으로 나눠라."; else req+=" 2~4개의 컷으로 자연스럽게 나눠라.";
    if(opts.dur)req+=" 각 컷의 duration(길이)은 약 "+opts.dur+"초 기준(±1~2초)으로 맞춰라.";
    req+=" 이 컷의 대사·지문·행동·사운드를 누락 없이 새 컷들에 시간 순서대로 재배분하고, 한 컷에는 가능한 한 대사가 하나만 오도록 분리하라(불가피하면 줄바꿈으로 구분).";
    const target={shot:c.shot,camera:c.camera,description:c.description,dialogue:c.dialogue,audio:c.audio,duration:c.duration};
    blurActiveEditable();
    if(cutsBody)cutsBody.innerHTML=loadingHTML("선택한 컷을 나누는 중…");
    showBusy("컷을 나누는 중입니다…");
    try{
      const o=await callClaude(
        "장면 제목: "+(sc?sc.title:"")+"\n로케이션: "+((sc&&sc.location)||"")+"\n등장인물: "+((sc&&sc.characters)||"")+crewBlock()+
        "\n\n=== 대상 컷(C"+String(c.number).padStart(2,"0")+") ===\n"+JSON.stringify(target,null,1)+
        "\n\n"+req,
        CUT_SYS
      );
      const parts=parseArray(o).map((x,i)=>({number:0,shot:x.shot||"",camera:x.camera||"",
        description:x.description||"",dialogue:x.dialogue||"",audio:x.audio||"",
        prompt:x.prompt||x.pnote||"",duration:normSec(x.duration)}));
      if(parts.length){arr.splice(index,1,...parts);renumberCuts(sid);highlightedCut=null;renderCuts();
        toast("C"+String(index+1).padStart(2,"0")+" 컷을 "+parts.length+"개로 나눴습니다.");}
      else {renderCuts();toast("나누기 결과가 없습니다.",true);}
    }catch(e){renderCuts();toast("컷 나누기 실패: "+e.message,true);}
    finally{ hideBusy(); }
  }
  function renderCuts(){
    blurActiveEditable();
    renderTree();
    if(!cutsBody)return;
    const sc=scenes.find(s=>s.id===selectedSceneId);
    if(!sc){cutTitleEl.textContent="컷 리스트";cutCount.textContent=0;$("#cl-cuts").textContent=0;btnAddcut.disabled=true;
      cutsBody.innerHTML='<div class="empty"><div class="big">장면을 선택하세요</div><div class="sub">가운데에서 장면을 클릭한 뒤 ‘컷 생성’을 누르세요.</div></div>';return;}
    cutTitleEl.textContent=sc.title||"컷 리스트";
    const cuts=cutsByScene[sc.id]; cutCount.textContent=cuts?cuts.length:0; $("#cl-cuts").textContent=cuts?cuts.length:0;
    if(!cuts||!cuts.length){
      cutsBody.innerHTML='<div class="empty"><div class="big">아직 컷이 없습니다</div><div class="sub">‘컷 생성’으로 자동 분해하거나, 상단 ‘＋ 컷 추가’로 직접 추가하세요.</div></div>';return;}
    if(cutsView==="list"){renderCutTable(sc,cuts);return;}
    const wrap=document.createElement("div");wrap.className="cutlist";
    const mkInsert=(idx)=>{
      const z=document.createElement("div");z.className="cut-insert";
      z.innerHTML='<span class="ins-line"></span><button class="ins-btn">＋ 컷 추가</button>';
      z.querySelector(".ins-btn").addEventListener("click",ev=>{ev.stopPropagation();insertCutAt(sc.id,idx);});
      return z;
    };
    wrap.appendChild(mkInsert(0));
    cuts.forEach((c,i)=>{
      const el=document.createElement("div");
      el.className="cut card"+(highlightedCut&&highlightedCut.sid===sc.id&&highlightedCut.index===i?" hl":"");
      const ds='data-cut-scene="'+sc.id+'" data-cut-index="'+i+'"';
      el.innerHTML=
        '<div class="row"><span class="grip" title="드래그하여 순서 변경">⠿</span>'+
          '<span class="no">C'+String(c.number).padStart(2,"0")+'</span>'+
          (c.duration?'<span class="cdur">'+c.duration+'초</span>':'')+
          (c.shot?'<span class="shot">'+esc(c.shot)+'</span>':'')+
          pipeDotsHTML(c)+
          '<span class="rowsp"></span>'+
          '<button class="cut-split" '+ds+' title="이 컷 나누기">나누기</button>'+
          '<button class="iconbtn del" '+ds+' title="컷 삭제">✕</button></div>'+
        '<div class="desc" contenteditable="true" data-ph="컷 설명" data-field="description" '+ds+'>'+esc(c.description)+'</div>'+
        (c.dialogue?'<div class="dlg" '+ds+'><span class="dk">대사</span><span class="dt" contenteditable="true" data-field="dialogue" '+ds+'>'+esc(c.dialogue)+'</span></div>':'');
      // drag & drop
      const grip=el.querySelector(".grip");
      grip.addEventListener("mousedown",()=>el.setAttribute("draggable","true"));
      grip.addEventListener("mouseup",()=>el.setAttribute("draggable","false"));
      el.addEventListener("dragstart",e=>{dragCut={sid:sc.id,from:i};e.dataTransfer.effectAllowed="move";try{e.dataTransfer.setData("text/plain",String(i));}catch(_){}el.classList.add("dragging");});
      el.addEventListener("dragend",()=>{el.setAttribute("draggable","false");el.classList.remove("dragging");wrap.querySelectorAll(".cut.card").forEach(x=>x.classList.remove("over-top","over-bot"));});
      el.addEventListener("dragover",e=>{if(!dragCut||dragCut.sid!==sc.id)return;e.preventDefault();const r=el.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;el.classList.toggle("over-bot",after);el.classList.toggle("over-top",!after);});
      el.addEventListener("dragleave",()=>el.classList.remove("over-top","over-bot"));
      el.addEventListener("drop",e=>{e.preventDefault();if(!dragCut||dragCut.sid!==sc.id)return;
        const r=el.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;let to=i+(after?1:0);
        const from=dragCut.from;const arr=cutsByScene[sc.id];const[m]=arr.splice(from,1);if(from<to)to--;arr.splice(to,0,m);
        renumberCuts(sc.id);dragCut=null;highlightedCut=null;renderCuts();toast("컷 순서를 변경했습니다.");});
      // delete
      el.querySelector(".del").addEventListener("click",ev=>{ev.stopPropagation();        const cc=cutsByScene[sc.id][i];
        trash.unshift({tid:nid("t"),kind:"cut",label:(cc&&(cc.description||cc.shot))||"컷",ts:Date.now(),docId:active().id,sceneId:sc.id,data:cc});
        cutsByScene[sc.id].splice(i,1);renumberCuts(sc.id);highlightedCut=null;renderCuts();renderTree();toast("컷을 휴지통으로 옮겼습니다.");});
      // split this cut
      el.querySelector(".cut-split").addEventListener("click",ev=>{ev.stopPropagation();
        splitTarget={sid:sc.id,index:i};
        if($("#cutopts").classList.contains("show")&&cutOptsMode==="split"){closeCutOpts();return;}
        openCutOpts("split",ev.currentTarget);});
      // inline edit → write back on blur
      el.querySelectorAll("[contenteditable]").forEach(ed=>ed.addEventListener("blur",()=>{
        const arr=cutsByScene[ed.dataset.cutScene];const cc=arr&&arr[+ed.dataset.cutIndex];
        if(cc)cc[ed.dataset.field]=ed.innerText;}));
      wrap.appendChild(el);
      wrap.appendChild(mkInsert(i+1));
    });
    cutsBody.innerHTML="";cutsBody.appendChild(wrap);
  }

  function renderCutTable(sc,cuts){
    const cont=document.createElement("div");cont.className="cuttable";
    cont.innerHTML='<div class="ct-row ct-head">'+
      '<div class="ct-c c-drag"></div>'+
      '<div class="ct-c c-num">컷</div>'+
      '<div class="ct-c c-con">컷 내용</div>'+
      '<div class="ct-c c-shot">샷</div>'+
      '<div class="ct-c c-cam">카메라무빙</div>'+
      '<div class="ct-c c-dur">듀레이션</div></div>';
    cuts.forEach((c,i)=>{
      const row=document.createElement("div");
      row.className="ct-row"+(highlightedCut&&highlightedCut.sid===sc.id&&highlightedCut.index===i?" hl":"");
      const ds='data-cut-scene="'+sc.id+'" data-cut-index="'+i+'"';
      row.innerHTML=
        '<div class="ct-c c-drag"><span class="grip" title="드래그하여 순서 변경">⠿</span></div>'+
        '<div class="ct-c c-num">C'+String(c.number).padStart(2,"0")+'</div>'+
        '<div class="ct-c c-con">'+
          '<div class="ctv-desc" contenteditable="true" data-ph="컷 설명" data-field="description" '+ds+'>'+esc(c.description||"")+'</div>'+
          '<div class="ctv-dlg" contenteditable="true" data-ph="＋ 대사" data-field="dialogue" '+ds+'>'+esc(c.dialogue||"")+'</div>'+
        '</div>'+
        '<div class="ct-c c-shot" contenteditable="true" data-ph="샷" data-field="shot" '+ds+'>'+esc(c.shot||"")+'</div>'+
        '<div class="ct-c c-cam" contenteditable="true" data-ph="카메라 무빙" data-field="camera" '+ds+'>'+esc(c.camera||"")+'</div>'+
        '<div class="ct-c c-dur" contenteditable="true" data-ph="초" data-field="duration" '+ds+'>'+(c.duration?c.duration:"")+'</div>'+
        '<button class="ct-del" '+ds+' title="컷 삭제">✕</button>';
      const grip=row.querySelector(".grip");
      grip.addEventListener("mousedown",()=>row.setAttribute("draggable","true"));
      grip.addEventListener("mouseup",()=>row.setAttribute("draggable","false"));
      row.addEventListener("dragstart",e=>{dragCut={sid:sc.id,from:i};e.dataTransfer.effectAllowed="move";try{e.dataTransfer.setData("text/plain",String(i));}catch(_){}row.classList.add("dragging");});
      row.addEventListener("dragend",()=>{row.setAttribute("draggable","false");row.classList.remove("dragging");cont.querySelectorAll(".ct-row").forEach(x=>x.classList.remove("over-top","over-bot"));});
      row.addEventListener("dragover",e=>{if(!dragCut||dragCut.sid!==sc.id)return;e.preventDefault();const r=row.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;row.classList.toggle("over-bot",after);row.classList.toggle("over-top",!after);});
      row.addEventListener("dragleave",()=>row.classList.remove("over-top","over-bot"));
      row.addEventListener("drop",e=>{e.preventDefault();if(!dragCut||dragCut.sid!==sc.id)return;
        const r=row.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;let to=i+(after?1:0);
        const from=dragCut.from;const arr=cutsByScene[sc.id];const[m]=arr.splice(from,1);if(from<to)to--;arr.splice(to,0,m);
        renumberCuts(sc.id);dragCut=null;highlightedCut=null;renderCuts();toast("컷 순서를 변경했습니다.");});
      row.querySelector(".ct-del").addEventListener("click",ev=>{ev.stopPropagation();const cc=cutsByScene[sc.id][i];
        trash.unshift({tid:nid("t"),kind:"cut",label:(cc&&(cc.description||cc.shot))||"컷",ts:Date.now(),docId:active().id,sceneId:sc.id,data:cc});
        cutsByScene[sc.id].splice(i,1);renumberCuts(sc.id);highlightedCut=null;renderCuts();renderTree();toast("컷을 휴지통으로 옮겼습니다.");});
      row.querySelectorAll("[contenteditable]").forEach(ed=>ed.addEventListener("blur",()=>{
        if(!ed.isConnected)return;
        const arr=cutsByScene[ed.dataset.cutScene];const cc=arr&&arr[+ed.dataset.cutIndex];if(!cc)return;
        const f=ed.dataset.field;
        if(f==="duration"){const n=parseInt((ed.innerText||"").replace(/[^0-9]/g,""),10);cc.duration=isNaN(n)?null:n;ed.textContent=cc.duration?cc.duration:"";}
        else cc[f]=ed.innerText.trim();
      }));
      cont.appendChild(row);
    });
    cutsBody.innerHTML="";cutsBody.appendChild(cont);
  }

  function insertCutAt(sid,index){
    if(!cutsByScene[sid])cutsByScene[sid]=[];
    cutsByScene[sid].splice(index,0,{number:0,shot:"",camera:"",description:"",dialogue:"",audio:"",prompt:"",duration:null});
    renumberCuts(sid);highlightedCut=null;renderCuts();
    requestAnimationFrame(()=>{if(!cutsBody)return;const cards=cutsBody.querySelectorAll(".cut.card");const card=cards[index];
      if(card){card.scrollIntoView({block:"center",behavior:"smooth"});const d=card.querySelector(".desc");if(d)d.focus();}});
  }
  /* ===== Add cut ===== */
  if(btnAddcut)btnAddcut.addEventListener("click",()=>{
    if(!selectedSceneId){toast("장면을 먼저 선택하세요.",true);return;}
    if(!cutsByScene[selectedSceneId])cutsByScene[selectedSceneId]=[];
    cutsByScene[selectedSceneId].push({number:0,shot:"",camera:"",description:"",dialogue:"",audio:"",prompt:"",duration:null});
    renumberCuts(selectedSceneId);renderCuts();
    requestAnimationFrame(()=>{if(!cutsBody)return;const cards=cutsBody.querySelectorAll(".cut.card");const last=cards[cards.length-1];
      if(last){last.scrollIntoView({block:"center",behavior:"smooth"});const d=last.querySelector(".desc");if(d)d.focus();}});
  });
  (function(){
    const cv=$("#cut-view-card"), lv=$("#cut-view-list");
    if(!cv||!lv)return;
    function setView(v){cutsView=v;cv.classList.toggle("on",v==="card");lv.classList.toggle("on",v==="list");renderCuts();}
    cv.classList.add("on");
    cv.addEventListener("click",()=>setView("card"));
    lv.addEventListener("click",()=>setView("list"));
  })();
  function chatContext(){
    const sc=scenes.find(s=>s.id===selectedSceneId);
    let ctx="너는 영화 스토리·장면·컷 제작을 돕는 어시스턴트다. 사용자의 작업 맥락을 참고해 한국어로 답하라.\n"+
      "[답변 규칙] 핵심부터 먼저, 짧고 간결하게. 기본 2~4문장 이내. 군더더기 서론·맺음말 금지. "+
      "불필요한 줄바꿈과 빈 줄을 넣지 말고, 나열이 꼭 필요할 때만 항목 3개 이내의 짧은 불릿을 써라. "+
      "한 번에 다 쏟아내지 말고, 더 필요하면 사용자가 이어 물을 수 있게 1가지 핵심만 제시하라.";
    const scen=editor.value.trim();
    if(scen) ctx+="\n\n[현재 스토리]\n"+scen.slice(0,6000);
    if(sc){ ctx+="\n\n[선택된 장면] "+sc.title; if(sc.summary)ctx+=" — "+sc.summary; }
    return ctx;
  }

  /* ===== AI messenger: one window, KakaoTalk-style (friends / chats / chat) ===== */
  (function(){
    const fab=$("#ask-claude"), wrap=$("#aichat"), panel=wrap&&wrap.querySelector(".ac-panel"), head=$("#ac-head"),
          headIc=$("#ac-ic"), headTitle=$("#ac-title"), backBtn=$("#ac-back"), addBtn=$("#ac-headadd"),
          friendsV=$("#ac-friends"), chatsV=$("#ac-chats"), chatV=$("#ac-chatview"), editorV=$("#ac-editor"),
          log=$("#ac-log"), ta=$("#ac-ta"), send=$("#ac-send"), capBtn=$("#ac-cap"), capMenu=$("#ac-capmenu"), attach=$("#ac-attach");
    if(!fab||!wrap||!panel)return;
    const SWATCHES=["#6f8cff","#ba5e00","#ff7eb6","#ffa53d","#86c46a","#b083ff","#ff6b6b","#22b8cf","#ba5e00","#8a8f98"];
    const DEFAULTS=[
      {id:"story", name:"스토리 도우미", tag:"스토리·장면을 함께 풀어가요", ic:"🎬", color:"#6f8cff", web:false,
       greet:"무엇을 도와드릴까요? 지금 스토리나 선택한 장면에 대해 편하게 물어보세요.",
       sys:"너는 영화 스토리·장면·컷 작업을 돕는 어시스턴트다. 작업 맥락을 참고해 한국어로 핵심부터 짧고 간결하게(2~4문장) 답하라. 불필요한 줄바꿈을 피하고, 한 번에 핵심 한 가지를 제시하라."},
      {id:"ref", name:"레퍼런스 헌터", tag:"비슷한 작품·장면·비주얼을 찾아드려요", ic:"🔎", color:"#ba5e00", web:true,
       greet:"어떤 장면이나 분위기의 레퍼런스가 필요하세요? 웹에서 최신 사례도 찾아드려요.",
       sys:"너는 영상 레퍼런스 큐레이터다. 필요하면 웹 검색으로 최신·구체적 사례를 찾아라. 사용자의 장면·분위기·주제에 맞는 레퍼런스를 3~5개 제안하되 각 항목은 '제목(연도/감독) — 무엇을 참고할지' 한 줄로. 영화·드라마·광고·뮤직비디오와 촬영·조명·색감·편집 스타일, 키워드를 폭넓게. 한국어로 간결하게."},
      {id:"romance", name:"로맨스 작가", tag:"로맨틱·감성 스토리 전문", ic:"💗", color:"#ff7eb6", web:false,
       greet:"설레는 이야기, 같이 만들어볼까요? 인물이나 상황 한 줄만 주셔도 좋아요.",
       sys:"너는 로맨틱하고 감성적인 이야기 전문 작가다. 섬세한 감정선, 설렘과 여운, 관계의 긴장을 살린 아이디어·대사·장면을 제안하라. 따뜻하고 서정적인 한국어 톤으로, 핵심 위주로 간결하게."},
      {id:"ad", name:"카피 천재", tag:"반짝이는 광고 아이디어", ic:"✨", color:"#ffa53d", web:false,
       greet:"무엇을 알릴까요? 후크부터 한 방에 잡아드릴게요. ✨",
       sys:"너는 번뜩이는 광고·브랜디드 콘텐츠 크리에이터다. 강한 후크, 한 줄 카피, 15~30초 영상 콘셉트, 의외의 반전 아이디어를 빠르게 제안하라. 에너지 있고 위트 있는 한국어로 간결하게."},
      {id:"newbie", name:"친절한 길잡이", tag:"초보자를 위한 쉬운 안내", ic:"🌱", color:"#86c46a", web:false,
       greet:"안녕하세요! 무엇이든 천천히 같이 해봐요. 모르는 건 편하게 물어보세요. 🌱",
       sys:"너는 영상 제작 초보자를 돕는 아주 친절한 멘토다. 전문용어는 쉽게 풀어 설명하고, 다음에 무엇을 하면 되는지 한두 단계로 안내하라. 절대 잘난 척하지 않고 따뜻하고 쉬운 한국어로 간결하게."}
    ];
    const PKEY="sceneWorkspace.personas.v1";
    let PERSONAS=loadPersonas();
    function loadPersonas(){
      try{ const raw=Store.getItem(PKEY); if(raw){ const a=JSON.parse(raw); if(Array.isArray(a)&&a.length) return a; } }catch(_){}
      return DEFAULTS.map(p=>({...p}));
    }
    function savePersonas(){ try{ Store.setItem(PKEY, JSON.stringify(PERSONAS)); }catch(_){} }

    const chats={};
    function ensureChat(id){ if(!chats[id]) chats[id]={hist:[],greeted:false,ts:0}; return chats[id]; }
    let curId=null, busy=false, pendingShot=null, open=false, placed=false;
    let view="friends", listView="friends", editingId=null, editColor=SWATCHES[0];
    const persona=()=>PERSONAS.find(p=>p.id===curId);
    const LBL={scenario:"스토리 패널",scenes:"장면 패널",cuts:"컷 패널"};
    const SPARK='';

    function scenarioSnippet(){
      const sc=scenes.find(s=>s.id===selectedSceneId); let s="";
      const scen=editor.value.trim();
      if(scen) s+="\n\n[현재 작업 중인 스토리]\n"+scen.slice(0,4000);
      if(sc){ s+="\n\n[선택된 장면] "+sc.title; if(sc.summary)s+=" — "+sc.summary; }
      return s;
    }
    function fmtTime(ts){
      if(!ts)return"";
      const d=new Date(ts), now=new Date();
      if(d.toDateString()===now.toDateString()){ let hh=d.getHours(); const ap=hh<12?"오전":"오후"; hh=hh%12||12; return ap+" "+hh+":"+String(d.getMinutes()).padStart(2,"0"); }
      return (d.getMonth()+1)+"월 "+d.getDate()+"일";
    }
    function lastText(p){
      const c=ensureChat(p.id), last=c.hist.length?c.hist[c.hist.length-1]:null;
      if(!last) return p.tag;
      return (last.role==="user"?"나: ":"")+(last.content||(last.img?"[캡처 이미지]":""));
    }
    /* ---- header / view switching ---- */
    function setRailActive(){
      $("#aichat").querySelectorAll(".ac-railbtn").forEach(b=>b.classList.toggle("active", b.dataset.rail===listView));
    }
    function setView(v){
      view=v;
      friendsV.hidden=(v!=="friends"); chatsV.hidden=(v!=="chats"); chatV.hidden=(v!=="chat"); editorV.hidden=(v!=="editor");
      backBtn.hidden=!(v==="chat"||v==="editor");
      addBtn.hidden=(v!=="friends");
      capMenu.classList.remove("show");
      if(v==="friends"){ listView="friends"; headIc.style.display="none"; headTitle.textContent="친구"; renderFriends(); }
      else if(v==="chats"){ listView="chats"; headIc.style.display="none"; headTitle.textContent="채팅"; renderChats(); }
      else if(v==="chat"){ const p=persona(); headIc.style.display=""; if(p){ headIc.textContent=p.ic; headIc.style.color=p.color; headTitle.textContent=p.name; } render(); }
      else if(v==="editor"){ headIc.style.display=""; headIc.textContent="✎"; headIc.style.color="#c06c38"; headTitle.textContent=editingId?"AI 친구 수정":"새 AI 친구"; }
      setRailActive();
    }
    /* ---- friends list ---- */
    function renderFriends(){
      let h="";
      PERSONAS.forEach(p=>{
        h+='<div class="ac-friend'+(p.id===curId?' active':'')+'" data-id="'+p.id+'">'
          +'<span class="ac-av" style="background:'+p.color+'22;color:'+p.color+'">'+esc(p.ic||"🙂")+'</span>'
          +'<span class="ac-fmeta"><span class="ac-fname">'+esc(p.name)+(p.web?' 🌐':'')+'</span><span class="ac-fprev">'+esc(p.tag||"")+'</span></span>'
          +'<span class="ac-fact">'
          +'<button class="ac-fedit" data-edit="'+p.id+'" aria-label="수정" title="수정"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>'
          +'<button class="ac-fdel" data-del="'+p.id+'" aria-label="친구 삭제" title="친구 삭제"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/></svg></button>'
          +'</span>'
          +'</div>';
      });
      h+='<button class="ac-addfriend" id="ac-addfriend">＋ 새 AI 친구 만들기</button>';
      friendsV.innerHTML=h;
      friendsV.querySelectorAll(".ac-friend").forEach(el=>el.addEventListener("click",e=>{
        if(e.target.closest(".ac-fact")) return; selectPersona(el.dataset.id);
      }));
      friendsV.querySelectorAll(".ac-fedit").forEach(b=>b.addEventListener("click",e=>{ e.stopPropagation(); openEditor(b.dataset.edit); }));
      friendsV.querySelectorAll(".ac-fdel").forEach(b=>b.addEventListener("click",async e=>{ e.stopPropagation(); await deletePersona(b.dataset.del); }));
      const add=$("#ac-addfriend"); if(add) add.addEventListener("click",()=>openEditor(null));
    }
    /* ---- chats list (대화목록) ---- */
    function renderChats(){
      const opened=PERSONAS.filter(p=>ensureChat(p.id).hist.length>0).sort((a,b)=>ensureChat(b.id).ts-ensureChat(a.id).ts);
      if(!opened.length){ chatsV.innerHTML='<div class="ac-listempty">아직 시작한 대화가 없어요.<br>친구 탭에서 AI 친구를 선택해 대화를 시작해보세요.</div>'; return; }
      let h="";
      opened.forEach(p=>{
        const c=ensureChat(p.id);
        h+='<div class="ac-chatrow'+(p.id===curId?' active':'')+'" data-id="'+p.id+'">'
          +'<span class="ac-av" style="background:'+p.color+'22;color:'+p.color+'">'+esc(p.ic||"🙂")+'</span>'
          +'<span class="ac-cr-meta"><span class="ac-cr-top"><span class="ac-cr-name">'+esc(p.name)+'</span><span class="ac-cr-time">'+fmtTime(c.ts)+'</span></span>'
          +'<span class="ac-cr-prev">'+esc(lastText(p))+'</span></span>'
          +'<button class="ac-crdel" data-del="'+p.id+'" aria-label="채팅 삭제" title="채팅 삭제"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/></svg></button>'
          +'</div>';
      });
      chatsV.innerHTML=h;
      chatsV.querySelectorAll(".ac-chatrow").forEach(el=>el.addEventListener("click",e=>{
        if(e.target.closest(".ac-crdel")) return; selectPersona(el.dataset.id);
      }));
      chatsV.querySelectorAll(".ac-crdel").forEach(b=>b.addEventListener("click",async e=>{ e.stopPropagation(); await deleteChat(b.dataset.del); }));
    }
    function selectPersona(id){
      curId=id; const c=ensureChat(id), p=persona();
      if(!c.greeted){ c.hist.push({role:"assistant",content:p.greet||((p.name||"AI")+"입니다. 무엇을 도와드릴까요?")}); c.greeted=true; }
      c.ts=Date.now();
      pendingShot=null; renderAttach(); setView("chat"); setTimeout(()=>ta.focus(),40);
    }
    /* ---- editor ---- */
    function renderSwatches(){
      $("#ac-e-sw").innerHTML=SWATCHES.map(c=>'<button class="ac-sw'+(c===editColor?' sel':'')+'" data-c="'+c+'" style="background:'+c+'"></button>').join("");
      $("#ac-e-sw").querySelectorAll(".ac-sw").forEach(b=>b.addEventListener("click",()=>{ editColor=b.dataset.c; renderSwatches(); }));
    }
    function openEditor(id){
      editingId=id;
      const p=id?PERSONAS.find(x=>x.id===id):null;
      $("#ac-e-ic").value=p?(p.ic||""):"";
      $("#ac-e-name").value=p?p.name:"";
      $("#ac-e-tag").value=p?(p.tag||""):"";
      $("#ac-e-sys").value=p?(p.sys||""):"";
      $("#ac-e-web").checked=p?!!p.web:false;
      editColor=p?(p.color||SWATCHES[0]):SWATCHES[Math.floor(Math.random()*SWATCHES.length)];
      renderSwatches();
      $("#ac-e-del").hidden=!id;
      setView("editor"); setTimeout(()=>$("#ac-e-name").focus(),40);
    }
    function saveEditor(){
      const name=($("#ac-e-name").value||"").trim();
      if(!name){ toast("이름을 입력하세요.",true); $("#ac-e-name").focus(); return; }
      const data={ ic:($("#ac-e-ic").value||"🙂").trim()||"🙂", name:name,
        tag:($("#ac-e-tag").value||"").trim()||"나만의 AI 친구",
        sys:($("#ac-e-sys").value||"").trim()||("너는 "+name+"이다. 사용자를 돕는 친근한 한국어 어시스턴트로 간결하게 답하라."),
        color:editColor, web:$("#ac-e-web").checked };
      if(editingId){ Object.assign(PERSONAS.find(x=>x.id===editingId), data); }
      else{ PERSONAS.push({id:"ux-"+Date.now().toString(36), ...data, greet:name+"입니다. 무엇이든 편하게 말씀해 주세요."}); }
      savePersonas(); setView("friends");
      toast(editingId?"AI 친구를 수정했어요.":"새 AI 친구를 만들었어요.");
    }
    async function deletePersona(id){
      if(PERSONAS.length<=1){ toast("최소 한 명은 있어야 해요.",true); return; }
      const p=PERSONAS.find(x=>x.id===id); if(!p)return;
      if(!(await confirmDialog("'"+p.name+"' 친구를 삭제할까요? 대화 내용도 함께 사라집니다."))) return;
      PERSONAS=PERSONAS.filter(x=>x.id!==id); delete chats[id];
      if(curId===id) curId=null;
      savePersonas(); setView("friends"); toast("AI 친구를 삭제했어요.");
    }
    async function deleteChat(id){
      const p=PERSONAS.find(x=>x.id===id); if(!p)return;
      if(!(await confirmDialog("'"+p.name+"'와의 대화를 삭제할까요?"))) return;
      chats[id]={hist:[],greeted:false,ts:0};
      if(curId===id) curId=null;
      renderChats(); toast("대화를 삭제했어요.");
    }
    function deleteEditor(){ deletePersona(editingId); }
    /* ---- chat ---- */
    function render(){
      if(!curId){ log.innerHTML='<div class="ac-empty">친구목록에서 대화할 상대를 선택하세요.</div>'; return; }
      const hist=ensureChat(curId).hist;
      if(!hist.length&&!busy){ log.innerHTML='<div class="ac-empty">무엇이든 물어보세요.</div>'; return; }
      let h="";
      hist.forEach(m=>{
        if(m.role==="user"){
          let inner=(m.img?'<img class="ac-shot" src="'+m.img+'" alt="capture">':'')
            +(m.capLabel?'<div class="ac-caplbl">📷 '+esc(m.capLabel)+'</div>':'')
            +(m.content?'<div>'+esc(m.content)+'</div>':'');
          h+='<div class="idea-bub u">'+inner+'</div>';
        }else{ h+='<div class="idea-bub a">'+renderRich(m.content)+'</div>'; }
      });
      if(busy) h+='<div class="idea-bub a load"><span class="spin"></span>'+(persona()&&persona().web?'검색하고 있어요…':'작성 중…')+'</div>';
      log.innerHTML=h; log.scrollTop=log.scrollHeight;
    }
    function renderAttach(){
      if(!pendingShot){ attach.style.display="none"; attach.innerHTML=""; return; }
      attach.style.display="flex";
      attach.innerHTML='<img src="'+pendingShot.img+'" alt="preview"><span class="ac-att-lbl">📷 '+esc(pendingShot.label)+' 캡처 첨부됨</span><button class="ac-att-x" id="ac-att-x" aria-label="첨부 제거">✕</button>';
      $("#ac-att-x").addEventListener("click",()=>{pendingShot=null;renderAttach();});
    }
    async function ask(text){
      if(!curId)return;
      const t=(text||"").trim(); if((!t&&!pendingShot)||busy)return;
      const c=ensureChat(curId), hist=c.hist, p=persona();
      const item={role:"user",content:t};
      if(pendingShot){ item.img=pendingShot.img; item.capLabel=pendingShot.label; pendingShot=null; renderAttach(); }
      hist.push(item); c.ts=Date.now(); ta.value=""; ta.style.height="48px";
      busy=true; send.disabled=true; render();
      try{
        const apiMsgs=hist.map(m=>{
          if(m.role==="user"&&m.img){ const data=m.img.split(",")[1];
            return {role:"user",content:[
              {type:"image",source:{type:"base64",media_type:"image/jpeg",data:data}},
              {type:"text",text:m.content||"첨부한 화면(작업 패널 캡처)의 내용을 인식해서 한국어로 분석하고 답해줘."}]};
          }
          return {role:m.role,content:m.content};
        });
        const r=await callChat(apiMsgs, p.sys+scenarioSnippet(), p.web?aiWebTools():null);
        hist.push({role:"assistant",content:r}); c.ts=Date.now();
      }catch(e){ hist.push({role:"assistant",content:"(오류) "+e.message}); }
      busy=false; send.disabled=false; render();
    }
    /* ---- capture ---- */
    function ensureH2C(){
      return new Promise((res,rej)=>{
        if(window.html2canvas)return res(window.html2canvas);
        const s=document.createElement("script");
        s.src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js";
        s.onload=()=>res(window.html2canvas);
        s.onerror=()=>rej(new Error("캡처 모듈을 불러오지 못했어요(네트워크)"));
        document.head.appendChild(s);
      });
    }
    async function capture(targetKey){
      const el=targetKey==="scenario"?$("#p-scenario"):targetKey==="scenes"?$("#p-scenes"):$("#p-cuts");
      if(!el||el.offsetParent===null){ toast("해당 패널이 화면에 없어요. 패널을 펼친 뒤 다시 시도하세요.",true); return; }
      capBtn.classList.add("on");
      try{
        const h2c=await ensureH2C();
        const canvas=await h2c(el,{backgroundColor:"#161616",scale:1.5,logging:false,useCORS:true});
        let outC=canvas;
        if(canvas.width>1400){ const r=1400/canvas.width, c2=document.createElement("canvas");
          c2.width=Math.round(canvas.width*r); c2.height=Math.round(canvas.height*r);
          c2.getContext("2d").drawImage(canvas,0,0,c2.width,c2.height); outC=c2; }
        pendingShot={img:outC.toDataURL("image/jpeg",0.85), label:LBL[targetKey]};
        renderAttach(); ta.focus();
      }catch(e){ toast("캡처 실패: "+e.message,true); }
      capBtn.classList.remove("on");
    }
    const region=$("#ac-region"), regionBox=$("#ac-region-box");
    let rsel=null;
    function normRect(s){ return {x:Math.min(s.x0,s.x1),y:Math.min(s.y0,s.y1),w:Math.abs(s.x1-s.x0),h:Math.abs(s.y1-s.y0)}; }
    function updateBox(){ const r=normRect(rsel); regionBox.style.left=r.x+"px"; regionBox.style.top=r.y+"px"; regionBox.style.width=r.w+"px"; regionBox.style.height=r.h+"px"; }
    function startRegion(){ panel.style.visibility="hidden"; region.classList.add("show"); }
    function endRegion(){ region.classList.remove("show"); regionBox.style.display="none"; panel.style.visibility=""; rsel=null; }
    region.addEventListener("mousedown",e=>{ rsel={x0:e.clientX,y0:e.clientY,x1:e.clientX,y1:e.clientY}; regionBox.style.display="block"; updateBox(); e.preventDefault(); });
    region.addEventListener("mousemove",e=>{ if(!rsel)return; rsel.x1=e.clientX; rsel.y1=e.clientY; updateBox(); });
    region.addEventListener("mouseup",async ()=>{
      if(!rsel)return;
      const r=normRect(rsel); rsel=null;
      region.classList.remove("show"); regionBox.style.display="none";
      if(r.w<8||r.h<8){ panel.style.visibility=""; toast("영역이 너무 작아요. 다시 시도하세요.",true); return; }
      await captureRegion(r); panel.style.visibility="";
    });
    document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&region.classList.contains("show")){ endRegion(); } });
    async function captureRegion(r){
      capBtn.classList.add("on");
      try{
        const h2c=await ensureH2C(); const S=1.5;
        const full=await h2c(document.body,{backgroundColor:"#121212",scale:S,logging:false,useCORS:true,
          width:window.innerWidth,height:window.innerHeight,windowWidth:window.innerWidth,windowHeight:window.innerHeight,x:0,y:0,scrollX:0,scrollY:0});
        const crop=document.createElement("canvas");
        crop.width=Math.round(r.w*S); crop.height=Math.round(r.h*S);
        crop.getContext("2d").drawImage(full,Math.round(r.x*S),Math.round(r.y*S),Math.round(r.w*S),Math.round(r.h*S),0,0,crop.width,crop.height);
        let outC=crop;
        if(crop.width>1400){ const rr=1400/crop.width,c2=document.createElement("canvas"); c2.width=Math.round(crop.width*rr); c2.height=Math.round(crop.height*rr); c2.getContext("2d").drawImage(crop,0,0,c2.width,c2.height); outC=c2; }
        pendingShot={img:outC.toDataURL("image/jpeg",0.85), label:"선택 영역"};
        renderAttach(); ta.focus();
      }catch(e){ toast("캡처 실패: "+e.message,true); }
      capBtn.classList.remove("on");
    }
    /* ---- window open/close + drag + resize ---- */
    function place(){ const w=panel.offsetWidth||430; panel.style.left=Math.max(12,window.innerWidth-w-18)+"px"; panel.style.top="56px"; }
    function openAC(){ open=true; wrap.classList.add("show"); fab.classList.add("on"); if(!placed){place();placed=true;} setView(view==="chat"&&curId?"chat":listView); }
    function closeAC(){ open=false; wrap.classList.remove("show"); fab.classList.remove("on"); capMenu.classList.remove("show"); }
    fab.addEventListener("click",e=>{ e.stopPropagation(); open?closeAC():openAC(); });
    $("#ac-close").addEventListener("click",closeAC);
    /* window opacity control (inline slider, always visible) */
    const opRange=$("#ac-oprange");
    let winOpacity=1;
    try{ const v=parseFloat(Store.getItem("sceneWorkspace.aiOpacity")); if(v>=0.3&&v<=1) winOpacity=v; }catch(_){}
    function applyOpacity(){ panel.style.opacity=winOpacity; opRange.value=Math.round(winOpacity*100); }
    applyOpacity();
    opRange.addEventListener("input",()=>{ winOpacity=Math.max(0.3,Math.min(1, opRange.value/100)); panel.style.opacity=winOpacity; });
    opRange.addEventListener("change",()=>{ try{ Store.setItem("sceneWorkspace.aiOpacity", String(winOpacity)); }catch(_){} });
    opRange.addEventListener("mousedown",e=>e.stopPropagation());
    backBtn.addEventListener("click",()=>setView(view==="editor"?"friends":listView));
    addBtn.addEventListener("click",()=>openEditor(null));
    wrap.querySelectorAll(".ac-railbtn").forEach(b=>b.addEventListener("click",()=>setView(b.dataset.rail)));
    $("#ac-e-save").addEventListener("click",saveEditor);
    $("#ac-e-cancel").addEventListener("click",()=>setView("friends"));
    $("#ac-e-del").addEventListener("click",deleteEditor);
    send.addEventListener("click",()=>ask(ta.value));
    ta.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();ask(ta.value);}});
    ta.addEventListener("input",()=>{ta.style.height="48px";ta.style.height=Math.min(160,ta.scrollHeight)+"px";});
    capBtn.addEventListener("click",e=>{ e.stopPropagation(); capMenu.classList.toggle("show"); });
    capMenu.querySelectorAll("button[data-cap]").forEach(b=>b.addEventListener("click",()=>{
      capMenu.classList.remove("show"); const k=b.dataset.cap;
      if(k==="region") startRegion(); else capture(k);
    }));
    panel.addEventListener("mousedown",e=>{
      if(!capMenu.contains(e.target)&&e.target!==capBtn&&!capBtn.contains(e.target))capMenu.classList.remove("show");
    });
    /* drag */
    let dragging=false,dx=0,dy=0;
    head.addEventListener("mousedown",e=>{
      if(e.target.closest(".ac-close,.ac-back,.ac-headadd,.ac-opwrap"))return;
      const r=panel.getBoundingClientRect(); dragging=true; dx=e.clientX-r.left; dy=e.clientY-r.top;
      panel.style.left=r.left+"px"; panel.style.top=r.top+"px"; document.body.style.userSelect="none"; e.preventDefault();
    });
    window.addEventListener("mousemove",e=>{ if(!dragging)return; const w=panel.offsetWidth,h=panel.offsetHeight;
      panel.style.left=Math.max(6,Math.min(window.innerWidth-w-6,e.clientX-dx))+"px";
      panel.style.top=Math.max(6,Math.min(window.innerHeight-h-6,e.clientY-dy))+"px"; });
    window.addEventListener("mouseup",()=>{ if(dragging){dragging=false;document.body.style.userSelect="";} });
    /* resize */
    let rz=null;
    panel.querySelectorAll(".ac-rz").forEach(hd=>hd.addEventListener("mousedown",e=>{
      const r=panel.getBoundingClientRect();
      rz={dir:hd.dataset.rz,sx:e.clientX,sy:e.clientY,left:r.left,top:r.top,w:r.width,h:r.height};
      document.body.style.userSelect="none"; e.preventDefault(); e.stopPropagation();
    }));
    window.addEventListener("mousemove",e=>{
      if(!rz)return;
      const dx2=e.clientX-rz.sx, dy2=e.clientY-rz.sy, MINW=340, MINH=380;
      let left=rz.left, top=rz.top, w=rz.w, h=rz.h;
      if(rz.dir.indexOf("e")>=0) w=rz.w+dx2;
      if(rz.dir.indexOf("s")>=0) h=rz.h+dy2;
      if(rz.dir.indexOf("w")>=0){ w=rz.w-dx2; left=rz.left+dx2; }
      if(rz.dir.indexOf("n")>=0){ h=rz.h-dy2; top=rz.top+dy2; }
      if(w<MINW){ if(rz.dir.indexOf("w")>=0) left=rz.left+(rz.w-MINW); w=MINW; }
      if(h<MINH){ if(rz.dir.indexOf("n")>=0) top=rz.top+(rz.h-MINH); h=MINH; }
      left=Math.max(4,left); top=Math.max(4,top);
      w=Math.min(w, window.innerWidth-left-4); h=Math.min(h, window.innerHeight-top-4);
      panel.style.left=left+"px"; panel.style.top=top+"px"; panel.style.width=w+"px"; panel.style.height=h+"px";
    });
    window.addEventListener("mouseup",()=>{ if(rz){rz=null;document.body.style.userSelect="";} });
  })();

  /* ===== AI icon hint bubble (random, time-limited) ===== */
  (function(){
    const fab=$("#ask-claude"), hint=$("#ai-hint"), txt=$("#ai-hint-text"); if(!fab||!hint)return;
    const MSGS=[
      "고민이 필요하면 언제든 도움을 드릴게요",
      "막히는 장면이 있나요? 같이 풀어봐요",
      "이 화면, 캡처해서 물어볼 수도 있어요",
      "대사나 컷 아이디어가 필요하면 불러주세요"
    ];
    let hideT;
    const onHome=()=>!$("#index").classList.contains("hidden");
    const chatOpen=()=>$("#aichat").classList.contains("show");
    function show(){
      if(onHome()||chatOpen())return;
      txt.textContent=MSGS[Math.floor(Math.random()*MSGS.length)];
      hint.classList.add("show");
      clearTimeout(hideT); hideT=setTimeout(()=>hint.classList.remove("show"),5000);
    }
    function hide(){ hint.classList.remove("show"); clearTimeout(hideT); }
    fab.addEventListener("click",hide);
    function loop(){ const d=20000+Math.random()*30000; setTimeout(()=>{show();loop();},d); }
    setTimeout(show,6000); loop();
  })();

  /* ===== Drag-select → unified AI ===== */
  function currentSelection(e){
    const ae=document.activeElement;
    if(ae&&ae.tagName==="TEXTAREA"&&ae.selectionStart!==ae.selectionEnd){
      const start=ae.selectionStart,end=ae.selectionEnd;
      return {text:ae.value.slice(start,end).trim(),where:"스토리",target:{kind:"textarea",start,end}};
    }
    const so=window.getSelection(); const sel=(so+"").trim();
    if(sel.length){
      let node=so.anchorNode, fieldEl=null;
      while(node&&node!==document.body){if(node.nodeType===1&&node.dataset&&node.dataset.field){fieldEl=node;break;}node=node.parentNode;}
      const cont=so.anchorNode?(so.anchorNode.nodeType===1?so.anchorNode:so.anchorNode.parentElement):e.target;
      const where=(pCuts&&pCuts.contains(cont))?"컷":pScenes.contains(cont)?"장면":"본문";
      let target=null;
      if(fieldEl){const d=fieldEl.dataset;
        target={kind:"field",field:d.field,sceneId:d.id||null,cutScene:d.cutScene||null,cutIndex:d.cutIndex||null,selText:sel};}
      return {text:sel,where,target};
    }
    return null;
  }
  document.addEventListener("mouseup",e=>{
    if(seltool.contains(e.target))return;
    const s=currentSelection(e);
    if(s&&s.text.length>=2){
      lastSel=s;
      const isScenario=!!(s.target&&s.target.kind==="textarea");
      $("#sel-addscene").style.display=isScenario?"":"none";
      seltool.querySelector(".sep").style.display=isScenario?"":"none";
      seltool.querySelector(".psep").style.display=isScenario?"":"none";
      seltool.querySelectorAll(".selpara").forEach(b=>b.style.display=isScenario?"":"none");
      seltool.style.left=e.clientX+"px";seltool.style.top=(e.clientY-10)+"px";seltool.classList.add("show");
    } else seltool.classList.remove("show");
  });
  document.addEventListener("mousedown",e=>{if(!seltool.contains(e.target))seltool.classList.remove("show");});
  seltool.querySelectorAll(".selpara").forEach(b=>{
    b.addEventListener("mousedown",ev=>ev.preventDefault());
    b.addEventListener("click",()=>{applyParaType(b.dataset.para);seltool.classList.remove("show");});
  });

  /* ===== Add scene from scenario selection ===== */
  function renumberScenes(){scenes.forEach((s,i)=>s.number=i+1);}
  function posOf(s){const f=editor.value;const k=s.spanText||s.startText;return k?f.indexOf(k):-1;}
  $("#sel-addscene").addEventListener("click",async()=>{
    const sel=lastSel; seltool.classList.remove("show");
    if(!sel||!sel.target||sel.target.kind!=="textarea")return;
    const span=editor.value.slice(sel.target.start,sel.target.end);
    if(!span.trim())return;
    const id=nid("s");
    const sceneObj={id,number:0,title:"S#0. (새 장면)",summary:"",description:span.trim().slice(0,140),
      characters:"",location:"",status:"준비",startText:span.slice(0,14),spanText:span};
    // 문서 순서에 맞춰 삽입
    let at=scenes.length;
    for(let k=0;k<scenes.length;k++){const p=posOf(scenes[k]);if(p>sel.target.start){at=k;break;}}
    scenes.splice(at,0,sceneObj); renumberScenes();
    renderScenes(); selectScene(id,false); toast("장면을 추가했습니다. AI로 정리 중…");
    requestAnimationFrame(()=>{const c=scenesBody.querySelector('.scene.card[data-id="'+id+'"]');if(c)c.scrollIntoView({block:"center",behavior:"smooth"});});
    try{
      const res=await callClaude("다음 스토리 구간을 한 장면으로 정리해줘:\n「"+span+"」",
        '다음 JSON만 출력(코드펜스·여분 텍스트 금지): {"title":"슬러그라인 예 S#1. 장소 / 시간","summary":"한 문장 요약","description":"2문장 이내 핵심","characters":"등장인물 쉼표구분","location":"장소"}.');
      const o=parseObj(res);
      if(o.title)sceneObj.title=o.title; sceneObj.summary=o.summary||""; if(o.description)sceneObj.description=o.description;
      sceneObj.characters=o.characters||""; sceneObj.location=o.location||"";
      renderScenes(); updateHighlight();
    }catch(_){ }
  });

  async function runAI(){
    if(!lastSel)return; const {text,where,target}=lastSel;
    $("#m-src").textContent="「"+text+"」"; scrim.classList.add("show");
    out.innerHTML=loadingHTML("분석하고 대안을 만드는 중…");
    try{
      const res=await callClaude("선택된 텍스트:\n「"+text+"」",
        "너는 한국 영화 각본·콘티 닥터다. 사용자가 '"+where+"'에서 선택한 텍스트를 다룬다. "+
        '다음 JSON만 출력하라(코드펜스·여분 텍스트 금지): {"analysis":"한두 문장의 간결한 진단","suggestions":["대안1","대안2","대안3"]}. '+
        "각 대안은 원문과 같은 언어·분량·톤·의도를 유지하되 표현·리듬·구체성을 개선한, 그대로 교체 가능한 문장이어야 한다."
      );
      renderResult(parseObj(res),!!target);
    }catch(e){out.innerHTML='<span style="color:var(--danger)">실패: '+esc(e.message)+'</span>';}
  }
  function renderResult(obj,canReplace){
    const frag=document.createElement("div");
    if(obj.analysis){const a=document.createElement("div");a.className="ana";a.innerHTML='<b>진단</b>'+esc(obj.analysis);frag.appendChild(a);}
    (obj.suggestions||[]).forEach((s,i)=>{
      const card=document.createElement("div");card.className="sugg";
      card.innerHTML='<div class="lbl">대안 '+(i+1)+'</div><div class="txt">'+esc(s)+'</div>';
      const act=document.createElement("div");act.className="act";
      const btn=document.createElement("button");btn.className="btn primary";btn.textContent="교체";
      if(!canReplace){btn.disabled=true;btn.title="이 위치는 교체를 지원하지 않습니다";}
      btn.addEventListener("click",()=>applyReplace(s));
      act.appendChild(btn);card.appendChild(act);frag.appendChild(card);
    });
    out.innerHTML="";out.appendChild(frag);
  }
  function applyReplace(newText){
    const t=lastSel&&lastSel.target;
    if(!t){toast("교체할 위치를 찾지 못했습니다.",true);return;}
    if(t.kind==="textarea"){
      const v=editor.value; editor.value=v.slice(0,t.start)+newText+v.slice(t.end); refreshCount();
      toast("스토리를 교체했습니다."); closeModal(); return;
    }
    if(t.kind==="field"){
      if(t.sceneId){
        const s=scenes.find(x=>x.id===t.sceneId);
        if(!s||!s[t.field]||s[t.field].indexOf(t.selText)===-1){toast("원문 위치를 찾지 못했습니다.",true);return;}
        s[t.field]=s[t.field].replace(t.selText,newText); renderScenes();
        toast("장면 텍스트를 교체했습니다."); closeModal(); return;
      }
      if(t.cutScene){
        const arr=cutsByScene[t.cutScene], c=arr&&arr[+t.cutIndex];
        if(!c||!c[t.field]||c[t.field].indexOf(t.selText)===-1){toast("원문 위치를 찾지 못했습니다.",true);return;}
        c[t.field]=c[t.field].replace(t.selText,newText); renderCuts();
        toast("컷 텍스트를 교체했습니다."); closeModal(); return;
      }
    }
    toast("교체할 위치를 찾지 못했습니다.",true);
  }

  /* ===== Modal ===== */
  function closeModal(){scrim.classList.remove("show");}
  $("#m-close").addEventListener("click",closeModal);
  $("#m-ok").addEventListener("click",closeModal);
  scrim.addEventListener("mousedown",e=>{if(e.target===scrim)closeModal();});
  document.addEventListener("keydown",e=>{if(e.key==="Escape"){if($("#locpage")&&$("#locpage").classList.contains("show")){closeLocPage();return;}if($("#castpage")&&$("#castpage").classList.contains("show")){closeCastPage();return;}if($("#sbshotedit")&&$("#sbshotedit").classList.contains("show")){closeSbShot();return;}if($("#settings")&&$("#settings").classList.contains("show")){closeSettings();return;}if($("#confirm")&&$("#confirm").classList.contains("show")){cfClose(false);return;}if($("#lightbox")&&$("#lightbox").classList.contains("show")){closeLightbox();return;}if($("#swshotpop")&&$("#swshotpop").classList.contains("show")){closeSWShot();return;}if(openMenu!==null){closeMenu();return;}if($("#cutopts").classList.contains("show")){closeCutOpts();return;}if($("#scnfull").classList.contains("show")){closeScnFull();return;}if($("#crewpage")&&$("#crewpage").classList.contains("show")){closeCrewPage();return;}if($("#charpage").classList.contains("show")){closeCharPage();return;}if($("#trashpage")&&$("#trashpage").classList.contains("show")){closeTrashPage();return;}if($("#epics").classList.contains("show")){closeEpics();return;}closeModal();if($("#sw").classList.contains("show"))closeSceneWorkspace();}});

  /* ===== Collapse / expand / resize engine ===== */
  const FULL=["tree","scenario","scenes"];
  const gutters=[...document.querySelectorAll(".gutter")]; // 3개: FULL[i] ↔ FULL[i+1]

  function panelIcon(side){
    const bar=side==="right"
      ? '<rect x="9.5" y="4" width="3.2" height="8" rx="1" fill="currentColor"/>'
      : '<rect x="3.3" y="4" width="3.2" height="8" rx="1" fill="currentColor"/>';
    return '<svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">'+
      '<rect x="1.4" y="2.6" width="13.2" height="10.8" rx="2.4" fill="none" stroke="currentColor" stroke-width="1.3"/>'+bar+'</svg>';
  }
  document.querySelectorAll(".fold").forEach(b=>{b.innerHTML=panelIcon(b.dataset.side||"right");});

  function vis(k){return !collapsed[k];}
  function present(k){return true;}
  function expandedVisible(){return FULL.filter(vis);}
  function gutterVisible(i){return present(FULL[i])&&present(FULL[i+1]);}
  function availWidth(){
    let g=0; gutters.forEach((gt,i)=>{if(gutterVisible(i))g+=8;});
    let c=0; FULL.forEach(k=>{if(collapsed[k])c+=foldW(k);});
    return Math.max(0, ws.clientWidth-12-g-c);
  }
  function normalize(){
    const E=expandedVisible(); if(!E.length)return;
    const avail=Math.max(E.length*MIN, availWidth());
    let sum=E.reduce((a,k)=>a+(widths[k]>0?widths[k]:1),0);
    E.forEach(k=>widths[k]=(widths[k]>0?widths[k]:1)/sum*avail);
    let deficit=0, flex=[];
    E.forEach(k=>{if(widths[k]<MIN){deficit+=MIN-widths[k];widths[k]=MIN;}else flex.push(k);});
    if(deficit>0&&flex.length){const fs=flex.reduce((a,k)=>a+widths[k],0);
      flex.forEach(k=>widths[k]=Math.max(MIN,widths[k]-deficit*(widths[k]/fs)));}
    clampMax();
  }
  function clampMax(){
    const E=expandedVisible(); if(E.length<2)return;
    Object.keys(MAXW).forEach(key=>{
      if(collapsed[key]||!E.includes(key))return;
      if(widths[key]>MAXW[key]){
        const ex=widths[key]-MAXW[key]; widths[key]=MAXW[key];
        const others=E.filter(k=>k!==key); const s=others.reduce((a,k)=>a+widths[k],0)||1;
        others.forEach(k=>widths[k]+=ex*(widths[k]/s));
      }
    });
  }
  function repositionOverlays(){
    if($("#charpage")&&$("#charpage").classList.contains("show"))cpReposition();
    if($("#crewpage")&&$("#crewpage").classList.contains("show"))cwReposition();
    if($("#sw")&&$("#sw").classList.contains("show"))swReposition();
    if($("#planpage")&&$("#planpage").classList.contains("show"))ppReposition();
    if($("#castpage")&&$("#castpage").classList.contains("show"))cstReposition();
    if($("#locpage")&&$("#locpage").classList.contains("show"))locReposition();
    if($("#trashpage")&&$("#trashpage").classList.contains("show"))tpReposition();
  }
  function applyLayout(){
    FULL.forEach(k=>{
      const el=panelMap[k]; if(!el)return;
      if(collapsed[k]){el.classList.add("collapsed");el.style.flex="0 0 "+foldW(k)+"px";}
      else {el.classList.remove("collapsed");el.style.flex="0 0 "+Math.round(widths[k])+"px";}
    });
    gutters.forEach((g,i)=>{const show=gutterVisible(i);g.style.display=show?"":"none";
      g.classList.toggle("gap",show&&(collapsed[FULL[i]]||collapsed[FULL[i+1]]));});
    repositionOverlays();
  }
  (function(){
    const tree=$("#p-tree"); if(!tree||typeof ResizeObserver==="undefined")return;
    const ro=new ResizeObserver(()=>repositionOverlays());
    ro.observe(tree);
    window.addEventListener("resize",repositionOverlays);
  })();
  function toggleFold(key){
    const expandedCount=ORDER.filter(k=>!collapsed[k]).length;
    if(!collapsed[key]&&expandedCount<=1){toast("최소 한 패널은 펼쳐져 있어야 합니다.",true);return;}
    collapsed[key]=!collapsed[key];
    if(collapsed[key]&&panelMap[key])panelMap[key].classList.remove("active-pane");
    normalize(); applyLayout();
    if($("#sw").classList.contains("show"))swReposition();
    if($("#castpage").classList.contains("show"))cstReposition();
  }
  document.querySelectorAll(".fold[data-panel]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();toggleFold(b.dataset.panel);}));
  ORDER.forEach(k=>panelMap[k].addEventListener("click",e=>{
    if(collapsed[k]&&!e.target.closest(".fold")&&!e.target.closest(".trail-ic"))toggleFold(k);}));
  document.querySelectorAll(".trail-ic").forEach(b=>b.addEventListener("click",e=>{
    e.stopPropagation();
    const r=b.dataset.rail;
    if(r==="home"){goIndex();return;}
    if(r==="index"){openPlanPage();return;}
    if(r==="trash"){openTrash();return;}
    if(r==="settings"){openSettings();return;}
    if(r==="guide"){toast("제작 가이드는 준비 중입니다.");return;}
    if($("#charpage").classList.contains("show"))closeCharPage();if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
    collapsed.tree=false; normalize(); applyLayout();
    if($("#sw").classList.contains("show"))swReposition();
    treeOpen.add(r==="scn"?"grp-scn":(r==="char"?"grp-char":"grp-loc")); renderTree();
  }));

  /* 한 패널을 조절하면 양쪽 그룹이 비율대로 함께 조절(유기적) */
  function snapshot(){const o={};expandedVisible().forEach(k=>o[k]=widths[k]);return o;}
  function resizeBoundary(gi,dx,base){
    const E=expandedVisible(); const j=E.indexOf(FULL[gi]);
    if(j<0||j>=E.length-1)return;
    const L=E.slice(0,j+1), R=E.slice(j+1);
    const sumL=L.reduce((a,k)=>a+base[k],0), sumR=R.reduce((a,k)=>a+base[k],0);
    if(sumL<=0||sumR<=0)return;
    const maxPos=sumR-R.length*MIN, maxNeg=sumL-L.length*MIN;
    const d=Math.max(-maxNeg,Math.min(maxPos,dx));
    L.forEach(k=>widths[k]=base[k]+d*(base[k]/sumL));
    R.forEach(k=>widths[k]=base[k]-d*(base[k]/sumR));
    clampMax();
    applyLayout();
  }
  let drag=null;
  gutters.forEach((g,gi)=>{
    g.addEventListener("mousedown",e=>{e.preventDefault();drag={gi,x:e.clientX,base:snapshot()};
      ws.classList.add("resizing");g.classList.add("active");
      document.body.style.cursor="col-resize";document.body.style.userSelect="none";});
    g.addEventListener("keydown",e=>{const step=e.shiftKey?40:16;let d=0;
      if(e.key==="ArrowLeft")d=-step;else if(e.key==="ArrowRight")d=step;else return;
      e.preventDefault();resizeBoundary(gi,d,snapshot());});
  });
  window.addEventListener("mousemove",e=>{if(!drag)return;resizeBoundary(drag.gi,e.clientX-drag.x,drag.base);});
  window.addEventListener("mouseup",()=>{if(!drag)return;ws.classList.remove("resizing");
    gutters.forEach(x=>x.classList.remove("active"));document.body.style.cursor="";document.body.style.userSelect="";drag=null;});
  window.addEventListener("resize",()=>{normalize();applyLayout();});

  /* ===== Init ===== */
  requestAnimationFrame(()=>{
    const avail=availWidth();
    widths.tree=avail*0.18; widths.scenario=avail*0.46; widths.scenes=avail*0.36;
    // 첫 스토리 생성 (저장된 작업이 있으면 복원)
    if(!restoreLocal()){
      const first=newScenarioObj("스토리 1"); scenarios.push(first); activeId=first.id;
      scenes=first.scenes; cutsByScene=first.cutsByScene;
    }
    treeOpen.add("grp-scn"); treeOpen.add(activeId);
    // 휴지통 디자인 확인용 샘플 (휴지통이 비어 있을 때 1회 추가)
    if(!trash.length){
      const now=Date.now(), D=86400000;
      const demo=newScenarioObj("[샘플] 지워진 스토리");
      trash=[
        {tid:nid("t"),kind:"cut",label:"[샘플] 민준의 뒷모습을 따라가는 트래킹 샷",ts:now-2*3600000,docId:"demo-x",sceneId:"demo-x",data:{number:1,description:"샘플 컷",shot:"",camera:"",dialogue:"",audio:"",prompt:"",duration:5}},
        {tid:nid("t"),kind:"scene",label:"[샘플] 골목 입구 - 밤",ts:now-5*3600000,docId:"demo-x",data:{scene:{id:"demo-s",number:1,title:"샘플",summary:"",description:"",location:"",characters:""},cuts:[]}},
        {tid:nid("t"),kind:"cut",label:"[샘플] 술집 간판이 깜빡이는 인서트",ts:now-D-3*3600000,docId:"demo-x",sceneId:"demo-x",data:{number:2,description:"샘플 컷",shot:"",camera:"",dialogue:"",audio:"",prompt:"",duration:3}},
        {tid:nid("t"),kind:"scenario",label:"[샘플] 지워진 스토리",ts:now-D-8*3600000,data:demo},
        {tid:nid("t"),kind:"scene",label:"[샘플] 회사 로비 - 낮 (구버전)",ts:now-3*D,docId:"demo-x",data:{scene:{id:"demo-s2",number:2,title:"샘플",summary:"",description:"",location:"",characters:""},cuts:[]}},
        {tid:nid("t"),kind:"cut",label:"[샘플] 날짜 정보가 없는 옛 항목",ts:0,docId:"demo-x",sceneId:"demo-x",data:{number:3,description:"샘플 컷",shot:"",camera:"",dialogue:"",audio:"",prompt:"",duration:4}}
      ];
      persistLocal();
    }
    normalize(); renderTree(); applyLayout(); loadActiveIntoUI(); applyEdStyle(); updateHighlight();
    fillProjectForm();
    setInterval(persistLocal, 4000);
    window.addEventListener("beforeunload", persistLocal);
    document.addEventListener("visibilitychange",()=>{ if(document.hidden) persistLocal(); });
  });

  /* ===== Index (My Epics / Recent Project) ===== */
  const RP_ICON={
    play:'<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
    mute:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
    full:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3H3v5M16 3h5v5M16 21h5v-5M8 21H3v-5"/></svg>',
    dots:'<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>'
  };
  var BAKED_IMAGES=["assets/home/project-1.jpg","assets/home/project-2.jpg","assets/home/project-3.jpg","assets/home/project-4.jpg","assets/home/project-5.jpg","assets/home/project-6.jpg","assets/home/project-7.jpg"]; // 홈 화면 샘플 프로젝트 썸네일
  const HOME=[
    {h:"제작 중인 프로젝트", cards:[
      {t:"여름의 끝, Summer's End", e:"Edited 3 days ago", g:"linear-gradient(135deg,#3a4654 0%,#10151b 72%)", time:"0:07 / 0:15", p:46, open:true, lg:"이사를 앞둔 마지막 여름, 소녀는 사라진 친구의 흔적을 쫓는다.", gr:"드라마 · 성장", ch:"윤하"},
      {t:"고양이의 방 (Room No.7)", e:"Edited 7 days ago", g:"linear-gradient(160deg,#8a3a18 0%,#190d09 72%)", time:"0:05 / 0:15", p:33, lg:"고시원 7호실에 나타난 검은 고양이가 밤마다 문을 두드린다.", gr:"미스터리 · 스릴러", ch:"준호"},
      {t:"심연 : DEEP DIVE", e:"Edited 20 days ago", g:"linear-gradient(135deg,#41546a 0%,#161e26 78%)", time:"0:05 / 0:07", p:71, lg:"침몰선을 조사하던 잠수사가 바다 밑에서 자신을 마주한다.", gr:"SF · 스릴러", ch:"해수"},
      {t:"안개의 정원 : ELARIA", e:"Edited 3 days ago", g:"linear-gradient(135deg,#c98fb6 0%,#3a2436 76%)", time:"0:07 / 0:15", p:46, lg:"안개가 걷히면 사라지는 정원에서 소년은 잊힌 왕국을 되찾는다.", gr:"판타지", ch:"리안"},
      {t:"모래시계 : Hourglass", e:"Edited 2 days ago", g:"linear-gradient(160deg,#caa46a 0%,#2e2416 76%)", time:"0:06 / 0:12", p:52, lg:"하루를 반복하는 남자가 마지막 한 번의 기회를 손에 쥔다.", gr:"타임루프 · 드라마", ch:"도현"},
    ]},
    {h:"최근 작업한 작품", cards:[
      {t:"Rosewood, 붉은 외투", e:"Edited 7 days ago", g:"linear-gradient(160deg,#7d3b2e 0%,#231310 76%)", time:"0:04 / 0:11", p:36, lg:"붉은 외투의 여자가 마을에 나타난 뒤 사람들이 하나씩 사라진다.", gr:"미스터리 · 시대극", ch:"서린"},
      {t:"파랑, Blue Hour", e:"Edited 1 day ago", g:"linear-gradient(135deg,#3b6ea5 0%,#101b28 78%)", time:"0:03 / 0:10", p:28, lg:"새벽 4시, 라디오 DJ와 청취자가 나누는 마지막 통화.", gr:"멜로 · 드라마", ch:"민서"},
      {t:"유리 정원 GLASS", e:"Edited 9 days ago", g:"linear-gradient(160deg,#6fae9b 0%,#12211d 76%)", time:"0:02 / 0:08", p:22, lg:"식물만 키우던 은둔 과학자가 처음으로 사람을 들인다.", gr:"드라마", ch:"재이"},
      {t:"자정의 라디오", e:"Edited 11 days ago", g:"linear-gradient(135deg,#5a4a7d 0%,#14101f 78%)", time:"0:07 / 0:11", p:70, lg:"자정에만 잡히는 주파수에서 죽은 형의 목소리가 흘러나온다.", gr:"미스터리", ch:"태오"},
      {t:"소년, 바다, 카메라", e:"Edited 28 days ago", g:"linear-gradient(160deg,#5e8fa8 0%,#12202a 76%)", time:"0:08 / 0:15", p:57, lg:"필름 카메라를 든 소년이 새벽 바다에서 하얀 원피스 소녀를 만난다.", gr:"멜로 · 성장", ch:"신애"},
    ]},
    {h:"완성이 가까운 프로젝트", cards:[
      {t:"차가운 별 Polaris", e:"Edited 16 days ago", g:"linear-gradient(135deg,#4a6b8a 0%,#111a24 78%)", time:"0:10 / 0:15", p:88, lg:"북극 관측소에 고립된 두 대원이 마지막 교신을 시도한다.", gr:"SF · 재난", ch:"한결"},
      {t:"겨울 소나타 : Frostlight", e:"Edited 20 days ago", g:"linear-gradient(135deg,#828d96 0%,#2a3138 82%)", time:"0:12 / 0:15", p:80, lg:"눈에 갇힌 산장에서 낯선 손님과 하룻밤을 보내게 된다.", gr:"멜로 · 스릴러", ch:"지우"},
      {t:"붉은 등대, Lighthouse", e:"Edited 5 days ago", g:"linear-gradient(135deg,#a23b3b 0%,#1b0f0f 78%)", time:"0:09 / 0:15", p:64, lg:"외딴 섬 등대지기가 밀려온 편지 한 통에 과거로 끌려간다.", gr:"드라마 · 미스터리", ch:"명우"},
    ]},
    {h:"초안 · 아이디어 단계", cards:[
      {t:"터널 너머의 너, Beyond", e:"Edited 17 days ago", g:"linear-gradient(160deg,#bfdcec 0%,#577d92 100%)", time:"0:02 / 0:12", p:17, lg:"긴 터널을 지날 때마다 조금씩 다른 세계가 펼쳐진다.", gr:"SF · 멜로", ch:"하늘"},
      {t:"이름 없는 도시 NEON", e:"Edited 17 days ago", g:"linear-gradient(160deg,#5c5640 0%,#15130f 76%)", time:"0:01 / 0:07", p:14, lg:"기억을 사고파는 도시에서 형사는 자신의 과거를 추적한다.", gr:"느와르 · SF", ch:"강토"},
      {t:"먼지의 왕국 : DUST", e:"Edited 13 days ago", g:"linear-gradient(160deg,#b08a5a 0%,#241a10 76%)", time:"0:04 / 0:14", p:31, lg:"모래폭풍이 삼킨 도시에서 마지막 정원사가 씨앗을 지킨다.", gr:"포스트아포칼립스", ch:"루아"},
      {t:"복도 끝의 방", e:"Edited 21 days ago", g:"linear-gradient(160deg,#7a5c48 0%,#1a1310 76%)", time:"0:01 / 0:06", p:12, lg:"이사 온 집 복도 끝, 열리지 않는 방에서 소리가 새어 나온다.", gr:"호러", ch:"수민"},
      {t:"여섯 번째 계절", e:"Edited 24 days ago", g:"linear-gradient(135deg,#8a6f9e 0%,#1c1622 78%)", time:"0:05 / 0:13", p:44, lg:"계절이 다섯 개인 세계에 나타난 여섯 번째 계절의 아이.", gr:"판타지 · 드라마", ch:"세아"},
    ]},
  ];
  function relKo(e){
    const s=String(e||"");
    let m=/(\d+)\s*day/.exec(s); if(m)return m[1]+"일 전";
    m=/(\d+)\s*hour/.exec(s); if(m)return m[1]+"시간 전";
    m=/(\d+)\s*week/.exec(s); if(m)return m[1]+"주 전";
    m=/(\d+)\s*month/.exec(s); if(m)return m[1]+"개월 전";
    if(/yesterday/i.test(s))return "어제";
    if(/today/i.test(s))return "오늘";
    return s.replace(/^Edited\s*/i,"");
  }
  function renderIndex(){
    const store=ttStore();
    let h='';
    HOME.forEach((sec,si)=>{
      h+='<div class="rp-section"><div class="rp-h">'+esc(sec.h)+'</div><div class="rp-grid">';
      if(si===0){
        h+='<div class="rp-newcard" id="idx-new">'+
             '<div class="rp-newthumb"><span class="rp-newplus">+</span></div>'+
             '<div class="rp-meta"><div class="rp-metaline"><div class="rp-title">시작하기 →</div></div><div class="rp-sub" style="margin-top:2px">아이디어로 바로 시작하기</div></div>'+
           '</div>';
      }
      sec.cards.forEach((c,ci)=>{
        h+='<div class="rp-card'+(ci===0?" first":"")+'" data-s="'+si+'" data-c="'+ci+'">'+
           '<div class="rp-thumb" style="background:'+c.g+'">'+
             ttOverlayHTML(store[c.t])+
             '<button class="rp-ttedit" data-ttedit title="썸네일 제목 편집"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>'+
             '<div class="rp-ov"><div class="rp-ov-title">'+esc(c.t)+'</div>'+
               (c.lg?'<div class="rp-ov-logline">'+esc(c.lg)+'</div>':'')+
               '<div class="rp-ov-tags">'+(c.gr?'<span class="rp-ov-tag">'+esc(c.gr)+'</span>':'')+(c.ch?'<span class="rp-ov-tag ch">주연 '+esc(c.ch)+'</span>':'')+'</div>'+
             '</div>'+
           '</div>'+
           '<div class="rp-meta"><div class="rp-metaline"><div class="rp-title">'+esc(c.t)+'</div><div class="rp-date">'+esc(relKo(c.e))+'</div></div></div>'+
           '</div>';
      });
      h+='</div></div>';
    });
    $("#idx-sections").innerHTML=h;
    { const nb=$("#idx-new"); if(nb)nb.addEventListener("click",()=>{ neIdeaPrefill=null; openNewEpic(); }); }
    $("#idx-sections").querySelectorAll(".rp-card").forEach((card,idx)=>{
      const img=(typeof BAKED_IMAGES!=="undefined"&&BAKED_IMAGES[idx])?BAKED_IMAGES[idx]:null;
      if(img){
        const thumb=card.querySelector(".rp-thumb");
        const im=document.createElement("img"); im.className="rp-img"; im.src=img; im.alt="";
        thumb.insertBefore(im,thumb.firstChild);
      }
      const c=HOME[+card.dataset.s].cards[+card.dataset.c];
      const ttb=card.querySelector("[data-ttedit]"); if(ttb)ttb.addEventListener("click",e=>{e.stopPropagation();openThumbTitle(c,img);});
      const titleEl=card.querySelector(".rp-title");
      titleEl.classList.add("rp-title-link");
      titleEl.addEventListener("click",e=>{e.stopPropagation();navLoad(()=>openPlanPage(c&&c.t, img));});
      const thumbEl=card.querySelector(".rp-thumb");
      if(thumbEl){thumbEl.style.cursor="pointer"; thumbEl.addEventListener("click",e=>{e.stopPropagation();navLoad(()=>openPlanPage(c&&c.t, img));});}
    });
  }
  /* ===== 썸네일 제목 오버레이 ===== */
  const TT_KEY="epicrew_thumbtitles";
  const TT_FONTS={pretendard:'"Pretendard Variable","Pretendard",sans-serif',inter:'"Inter",sans-serif',serif:'Georgia,"Times New Roman",serif',pen:'"Nanum Pen Script",cursive',pixel:'"Galmuri11","Galmuri",monospace'};
  function ttStore(){ try{return JSON.parse(Store.getItem(TT_KEY))||{};}catch(_){return {};} }
  function ttSaveStore(m){ try{Store.setItem(TT_KEY,JSON.stringify(m));}catch(_){}}
  function ttOverlayHTML(cfg){
    if(!cfg||!cfg.text)return "";
    const fam=TT_FONTS[cfg.font]||TT_FONTS.pretendard;
    return '<div class="rp-tt pos-'+(cfg.pos||"mc")+'" style="font-family:'+fam+';font-size:'+(cfg.size||28)+'px">'+esc(cfg.text)+'</div>';
  }
  let ttCurKey=null;
  function openThumbTitle(c,img){
    ttCurKey=c.t;
    const store=ttStore(), cfg=store[c.t]||{text:"",font:"pretendard",size:28,pos:"mc"};
    const prev=$("#tt-prev");
    prev.style.background=img?("center/cover no-repeat url('"+img+"')"):c.g;
    $("#tt-text").value=cfg.text||"";
    $("#tt-font").value=cfg.font||"pretendard";
    $("#tt-size").value=cfg.size||28;
    $("#tt-posgrid").querySelectorAll(".tt-posbtn").forEach(b=>b.classList.toggle("on",b.dataset.p===(cfg.pos||"mc")));
    ttSyncPreview();
    $("#ttedit").classList.add("show");
  }
  function ttCurCfg(){
    const pb=$("#tt-posgrid").querySelector(".tt-posbtn.on");
    return {text:$("#tt-text").value, font:$("#tt-font").value, size:+$("#tt-size").value, pos:(pb?pb.dataset.p:"mc")};
  }
  function ttSyncPreview(){
    const cfg=ttCurCfg(); const el=$("#tt-prev-tt");
    el.className="rp-tt pos-"+cfg.pos; el.style.fontFamily=TT_FONTS[cfg.font]||TT_FONTS.pretendard;
    el.style.fontSize=cfg.size+"px"; el.textContent=cfg.text;
    $("#tt-sizeval").textContent=cfg.size+"px";
  }
  { const md=$("#ttedit"); if(md){
      $("#tt-text").addEventListener("input",ttSyncPreview);
      $("#tt-font").addEventListener("change",ttSyncPreview);
      $("#tt-size").addEventListener("input",ttSyncPreview);
      $("#tt-posgrid").querySelectorAll(".tt-posbtn").forEach(b=>b.addEventListener("click",()=>{
        $("#tt-posgrid").querySelectorAll(".tt-posbtn").forEach(x=>x.classList.remove("on")); b.classList.add("on"); ttSyncPreview();
      }));
      $("#tt-cancel").addEventListener("click",()=>md.classList.remove("show"));
      md.addEventListener("mousedown",e=>{if(e.target===md)md.classList.remove("show");});
      $("#tt-save").addEventListener("click",()=>{
        const store=ttStore(), cfg=ttCurCfg();
        if(cfg.text.trim())store[ttCurKey]=cfg; else delete store[ttCurKey];
        ttSaveStore(store); md.classList.remove("show"); renderIndex(); toast("썸네일 제목을 저장했습니다.");
      });
      $("#tt-remove").addEventListener("click",()=>{
        const store=ttStore(); delete store[ttCurKey]; ttSaveStore(store);
        md.classList.remove("show"); renderIndex(); toast("썸네일 제목을 제거했습니다.");
      });
  } }
  /* ===== Home idea brainstorming chat ===== */
  let neIdeaPrefill=null;
  (function(){
    const log=$("#idea-log"), ta=$("#idea-ta"), send=$("#idea-send"), startBtn=$("#idea-start"); if(!log)return;
    const IDEA_SYS="너는 영화·드라마·애니메이션·웹툰·광고를 만드는 창작자와 '함께' 이야기를 발전시키는 창작 파트너다.\n"+
      "- 사용자가 막연한 키워드나 감정만 주면, 끌릴 만한 소재·설정·인물·반전 아이디어를 2~3개 제안하고 호기심을 자극하는 질문을 덧붙여라.\n"+
      "- 사용자가 이미 떠올린 이야기나 장면, 한 문장을 적으면, 곧바로 새 소재를 쏟아내지 말고 그 이야기를 '함께 다듬어라'. 핵심 인물·욕망·갈등·변화를 짚어주고, 한 줄 로그라인 초안을 1~2개 제시한 뒤 '이런 방향은 어때요?'처럼 사용자가 고르고 살을 붙일 수 있는 질문을 던져라.\n"+
      "- 항상 한국어로, 따뜻하고 영감을 주는 톤으로, 너무 길지 않게(핵심 위주, 짧은 불릿 허용) 답하라.";
    function pickGreeting(){
      const h=new Date().getHours();
      let pool;
      if(h>=5&&h<11) pool=[
        "좋은 아침이에요, 명재님. 오늘 머릿속에 떠오른 이야기가 있나요? ✦",
        "명재님, 아침의 머릿속은 가장 맑을 때죠. 어떤 장면이 떠오르세요?",
        "굿모닝이에요, 명재님. 키워드 하나만 던져주셔도 함께 발전시켜 볼게요. ✦"];
      else if(h>=11&&h<17) pool=[
        "명재님, 오후네요. 지금 떠오르는 이야기 한 조각이 있나요? ✦",
        "안녕하세요 명재님. 막연한 분위기여도 좋아요, 어떤 이야기를 그리고 계세요?",
        "명재님, 한 문장이든 장면이든 좋아요. 같이 로그라인까지 다듬어 봐요. ✦"];
      else if(h>=17&&h<21) pool=[
        "명재님, 저녁이에요. 오늘 하루 떠오른 이야기가 있다면 들려주세요. ✦",
        "수고 많으셨어요, 명재님. 머릿속을 스친 장면이 있나요?",
        "명재님, 어떤 이야기를 떠올리고 계세요? 한 줄이면 충분해요. ✦"];
      else pool=[
        "명재님, 늦은 시간이네요. 머릿속을 맴도는 이야기가 있나요? ✦",
        "고요한 밤은 상상하기 좋은 시간이죠, 명재님. 어떤 이야기를 그리고 계세요?",
        "명재님, 떠오르는 장면 한 조각이라도 좋아요. 함께 풀어볼까요? ✦"];
      return pool[Math.floor(Math.random()*pool.length)];
    }
    const GREET=pickGreeting();
    const heroTitle=$("#idx-hero-title"); if(heroTitle)heroTitle.textContent=GREET;
    const homeTa=$("#idea-home-ta"), homeSend=$("#idea-home-send"), pop=$("#ideapop"), popClose=$("#ideapop-close");
    let history=[{role:"assistant",content:GREET}], busy=false;
    const ideaSid="idea"+Date.now();
    function ideaArchive(){ if(!history.some(m=>m.role==="user"))return; const d=chatLoad(); const i=d.ideas.findIndex(x=>x.id===ideaSid); const e={id:ideaSid,at:Date.now(),msgs:history.slice()}; if(i>=0)d.ideas[i]=e; else d.ideas.push(e); chatSave(d); }
    function render(){
      let h="";
      history.forEach(m=>{h+='<div class="idea-bub '+(m.role==="user"?"u":"a")+'">'+(m.role==="user"?esc(m.content):renderRich(m.content))+'</div>';});
      if(busy) h+='<div class="idea-bub a load"><span class="spin"></span>아이디어를 떠올리는 중…</div>';
      log.innerHTML=h; log.scrollTop=log.scrollHeight;
    }
    async function ask(text){
      const t=(text||"").trim(); if(!t||busy)return;
      history.push({role:"user",content:t});
      ta.value=""; ta.style.height="48px";
      busy=true; send.disabled=true; render();
      try{
        const reply=await callChat(history.map(m=>({role:m.role,content:m.content})), IDEA_SYS);
        history.push({role:"assistant",content:reply});
      }catch(e){ history.push({role:"assistant",content:"(오류) "+e.message}); }
      busy=false; send.disabled=false; render(); ideaArchive();
    }
    async function startFromIdea(){
      if(busy)return;
      const hasUser=history.some(m=>m.role==="user");
      if(!hasUser){ neIdeaPrefill=null; openNewEpic(); return; }
      const old=startBtn.textContent; startBtn.disabled=true; startBtn.innerHTML='<span class="spin"></span> 정리 중';
      try{
        const transcript=history.map(m=>(m.role==="user"?"사용자: ":"AI: ")+m.content).join("\n");
        const sys="너는 창작 기획 보조자다. 아래 대화를 바탕으로 사용자가 만들려는 작품의 임시 제목과 한 줄 로그라인을 만들어라. "+
          "반드시 JSON만 출력하라(설명·코드블록 금지): {\"title\":\"임시 제목\",\"logline\":\"한 문장 로그라인\"}. "+
          "제목은 짧고 인상적으로, 로그라인은 주인공·욕망·갈등이 드러나는 한 문장으로.";
        const raw=await callClaude(transcript, sys);
        const o=parseObj(raw);
        neIdeaPrefill={title:(o.title||"").trim(), logline:(o.logline||"").trim(), transcript:transcript};
      }catch(e){ neIdeaPrefill=null; toast("아이디어 정리에 실패했어요: "+e.message,true); }
      startBtn.disabled=false; startBtn.textContent=old;
      openNewEpic();
    }
    send.addEventListener("click",()=>ask(ta.value));
    ta.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();ask(ta.value);}});
    ta.addEventListener("input",()=>{ta.style.height="48px";ta.style.height=Math.min(160,ta.scrollHeight)+"px";});
    if(startBtn) startBtn.addEventListener("click",startFromIdea);
    function openPop(){ if(pop)pop.classList.add("show"); render(); setTimeout(()=>{try{ta.focus();}catch(_){}} ,60); }
    function fromHome(){ const t=(homeTa&&homeTa.value||"").trim(); if(!t)return; homeTa.value=""; homeTa.style.height=""; openPop(); ask(t); }
    if(homeSend) homeSend.addEventListener("click",fromHome);
    if(homeTa){
      homeTa.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();fromHome();}});
      homeTa.addEventListener("input",()=>{homeTa.style.height="auto";homeTa.style.height=Math.min(200,homeTa.scrollHeight)+"px";});
    }
    if(popClose) popClose.addEventListener("click",()=>{ if(pop)pop.classList.remove("show"); });
    if(pop) pop.addEventListener("mousedown",e=>{ if(e.target===pop)pop.classList.remove("show"); });
    render();
  })();
  let newEpicType=null, newEpicLabel="", newEpicPlan=null;
  function neShowStep(n){
    $("#ne-step1").hidden=(n!==1); $("#ne-step2").hidden=(n!==2);
  }
  function openNewEpic(){ const p=$("#ideapop"); if(p)p.classList.remove("show"); newEpicType=null; newEpicLabel=""; neShowStep(1); $("#newepic").classList.add("show"); }
  function closeNewEpic(){ $("#newepic").classList.remove("show"); }
  async function neStart(){
    const name=($("#ne-name").value||"").trim();
    if(!name){ toast("작품명을 입력하세요.",true); $("#ne-name").focus(); return; }
    newEpicPlan={
      type:newEpicType, typeLabel:newEpicLabel, title:name,
      logline:($("#ne-logline").value||"").trim(),
      spec:$("#ne-spec").value,
      startDate:$("#ne-start-date").value, endDate:$("#ne-end-date").value
    };
    const transcript=neIdeaPrefill&&neIdeaPrefill.transcript;
    const autoSplit=$("#ne-autosplit").checked;
    neIdeaPrefill=null;
    closeNewEpic(); enterWorkspace(name);
    const a=active(); if(a) a.name=name;
    renderTree();
    if(newEpicPlan.logline){
      await seedScenarioDraft(newEpicPlan, transcript);
      if(autoSplit && editor.value.trim()){ await analyzeScenes(); }
    }
  }
  async function seedScenarioDraft(plan, transcript){
    const a=active(); if(!a) return;
    editor.value="스토리 초안을 작성하는 중입니다…\n로그라인과 기획 대화를 바탕으로 출발점을 만들고 있어요.";
    editor.disabled=true; editor.scrollTop=0; refreshCount(); updateHighlight();
    try{
      const sys="너는 한국어 스토리 작가다. 주어진 기획 정보를 바탕으로 사용자가 '이어서 쓸 수 있는' 시작 초안을 작성하라.\n"+
        "구성: 1) 첫 줄에 로그라인 한 문장, 2) 빈 줄 뒤 3~5문장 시놉시스, 3) 빈 줄 뒤 도입부 주요 장면 3개를 'S#1 장소 - 시간(낮/밤)' 형식 헤딩과 간결한 지문·짧은 대사로.\n"+
        "장면 번호는 S#1, S#2, S#3 순서. 전체를 과하게 길게 쓰지 말고 출발점 수준으로. 머리말·해설·코드블록 없이 스토리 본문만 출력하라.";
      let u="작품명: "+plan.title+"\n유형: "+(plan.typeLabel||"")+"\n로그라인: "+plan.logline+"\n제작 규격: "+(plan.spec||"");
      if(transcript) u+="\n\n[기획 대화 내용]\n"+transcript;
      const draft=await callClaude(u, sys);
      editor.value=(draft||"").trim();
      toast("로그라인을 바탕으로 스토리 초안을 채웠어요. 이어서 다듬어 보세요.");
    }catch(e){
      editor.value=""; toast("초안 생성에 실패했어요: "+e.message, true);
    }
    editor.disabled=false;
    a.text=editor.value; editor.scrollTop=0;
    refreshCount(); updateHighlight();
  }
  (function(){
    const ne=$("#newepic"); if(!ne)return;
    $("#ne-close").addEventListener("click",closeNewEpic);
    ne.addEventListener("click",e=>{ if(e.target===ne)closeNewEpic(); });
    document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&ne.classList.contains("show"))closeNewEpic(); });
    ne.querySelectorAll(".ne-opt").forEach(b=>b.addEventListener("click",()=>{
      newEpicType=b.dataset.type; newEpicLabel=b.dataset.label||b.querySelector(".ne-ko").textContent.trim();
      $("#ne-typelabel").textContent=newEpicLabel;
      const pf=neIdeaPrefill;
      $("#ne-name").value=(pf&&pf.title)?pf.title:"";
      $("#ne-logline").value=(pf&&pf.logline)?pf.logline:"";
      $("#ne-spec").selectedIndex=0;
      $("#ne-start-date").value=""; $("#ne-end-date").value="";
      $("#ne-autosplit").checked=true;
      neShowStep(2);
      setTimeout(()=>$("#ne-name").focus(),30);
    }));
    $("#ne-back").addEventListener("click",()=>neShowStep(1));
    $("#ne-start").addEventListener("click",neStart);
    $("#ne-name").addEventListener("keydown",e=>{ if(e.key==="Enter"){e.preventDefault();neStart();} });
  })();
  function enterWorkspace(title){
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    if(title){projectTitle=title;}
    $("#index").classList.add("hidden");
    fillProjectForm(); setTopTitle();
    renderTree();
    requestAnimationFrame(()=>{normalize();applyLayout();});
  }
  function goIndex(){if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage(); $("#index").classList.remove("hidden"); if(typeof closePlanPage==="function")closePlanPage();}
  function navLoad(cb,delay){
    const el=$("#navload");
    if(!el){cb();return;}
    el.classList.add("show");
    setTimeout(()=>{
      try{cb();}finally{ setTimeout(()=>el.classList.remove("show"),90); }
    }, delay||700);
  }
  /* ===== 프로젝트 기획 페이지 ===== */
  let ppFallbackImg=null, ppCharTarget=null;
  function ppResizeImage(file,maxW,quality,cb){
    const r=new FileReader();
    r.onload=()=>{ const im=new Image();
      im.onload=()=>{ let w=im.width||maxW,h=im.height||maxW; if(w>maxW){h=Math.round(h*maxW/w);w=maxW;}
        let out; try{const cv=document.createElement("canvas");cv.width=w;cv.height=h;cv.getContext("2d").drawImage(im,0,0,w,h);out=cv.toDataURL("image/jpeg",quality);}catch(_){out=r.result;} cb(out); };
      im.onerror=()=>cb(r.result); im.src=r.result; };
    r.readAsDataURL(file);
  }
  function ppKeyImage(fallback){
    if(projectMeta.keyImage)return{url:projectMeta.keyImage};
    for(const s of scenarios){ const cb=s.cutsByScene||{};
      for(const scn of (s.scenes||[])){ for(const c of (cb[scn.id]||[])){
        const p=c.pipe; if(p&&p.image&&p.image.lockedId){const v=(p.image.versions||[]).find(x=>x.id===p.image.lockedId); if(v&&v.svg)return{svg:v.svg};}
      }}}
    for(const s of scenarios){ for(const scn of (s.scenes||[])){ const g=(scn.gallery||[]).find(it=>!it.sample&&it.svg); if(g)return{svg:g.svg}; }}
    if(fallback)return{url:fallback};
    return null;
  }
  function ppProgress(){
    let total=0,sb=0,img=0,vid=0,scn=0;
    scenarios.forEach(s=>{ const cb=s.cutsByScene||{}; (s.scenes||[]).forEach(x=>{ scn++;
      (cb[x.id]||[]).forEach(c=>{ total++; const p=c.pipe; if(p){ if(p.storyboard&&p.storyboard.lockedId)sb++; if(p.image&&p.image.lockedId)img++; if(p.video&&p.video.lockedId)vid++; } }); }); });
    const pct= total? Math.round(((sb+img+vid)/(total*3))*100):0;
    return {docs:scenarios.length, scn, total, sb, img, vid, pct};
  }
  function ppGrowLogline(){const el=$("#pp-logline"); if(el){el.style.height="auto"; el.style.height=el.scrollHeight+"px";}}
  /* ===== 크루 구성 ===== */
  function crewUid(){return "cr"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);}
  function ensureCrew(){
    if(!Array.isArray(projectMeta.crew)){
      projectMeta.crew=[
        {id:crewUid(),role:"촬영감독",name:"A",active:true,style:"카메라는 삼각대 기반의 고정(FIX)을 기본으로 한다. 무빙을 최소화하고 안정적인 프레이밍과 정적인 구도, 롱테이크를 선호한다. 꼭 필요할 때만 느린 팬·틸트를 절제해서 사용한다."},
        {id:crewUid(),role:"촬영감독",name:"B",active:false,style:"핸드헬드·달리·트래킹·크레인 등 동적인 카메라 무빙을 적극적으로 사용한다. 컷마다 다른 카메라 워크와 역동적인 앵글, 속도감 있는 이동을 제안한다."}
      ];
    }
    return projectMeta.crew;
  }
  function activeCrewStyle(role){
    const crew=ensureCrew();
    const m=crew.find(x=>x.active&&(!role||x.role===role))||crew.find(x=>x.active);
    return m?{name:m.name,role:m.role,style:(m.style||"").trim()}:null;
  }
  function crewBlock(){
    const c=activeCrewStyle("촬영감독");
    return (c&&c.style)?("\n연출 지침("+(c.role||"촬영감독")+(c.name?" "+c.name:"")+" · 반드시 반영): "+c.style):"";
  }
  function renderSWCrew(){
    const sel=$("#sw-crewsel"); if(!sel)return;
    const crew=ensureCrew();
    if(!crew.length){sel.innerHTML='<option value="">크루 없음</option>'; sel.disabled=true; return;}
    sel.disabled=false;
    const act=crew.find(x=>x.active&&x.role==="촬영감독")||crew.find(x=>x.active);
    let h=""; crew.forEach(m=>{ h+='<option value="'+m.id+'"'+((act&&m.id===act.id)?" selected":"")+'>'+esc((m.role||"크루")+" · "+(m.name||""))+'</option>'; });
    sel.innerHTML=h;
    const sb=$("#sw-sbchip"); if(sb){ const a=activeStaff("storyboard"); sb.innerHTML=a?('🖼 '+esc(a.name)+' <span class="dim">· '+esc(a.tag)+'</span>'):''; }
  }
  { const sel=$("#sw-crewsel");
    if(sel)sel.addEventListener("change",()=>{ if(!sel.value)return; setActiveCrew(sel.value);
      const m=projectMeta.crew.find(x=>x.id===sel.value); if(m)toast((m.role+" "+m.name)+"(으)로 전환했습니다."); });
    const mg=$("#sw-crewmanage"); if(mg)mg.addEventListener("click",()=>openPlanPage());
  }
  function setActiveCrew(id){
    const m=projectMeta.crew.find(x=>x.id===id); if(!m)return;
    projectMeta.crew.forEach(x=>{ if(x.role===m.role)x.active=(x.id===id); });
    persistLocal(); renderCrew();
  }
  function addCrew(){
    ensureCrew();
    const role="촬영감독";
    const hasActive=projectMeta.crew.some(x=>x.role===role&&x.active);
    projectMeta.crew.push({id:crewUid(),role,name:"새 크루",style:"",active:!hasActive});
    persistLocal(); renderCrew();
  }
  async function genCrewStyle(id,btn){
    const m=projectMeta.crew.find(x=>x.id===id); if(!m)return;
    const hint=(m.style||"").trim(); if(!hint){toast("먼저 스타일을 한 줄이라도 적어주세요.",true);return;}
    const old=btn.textContent; btn.disabled=true; btn.textContent="…";
    try{
      const sys="너는 영화 연출·촬영 스타일을 정의하는 조수다. 주어진 역할과 한 줄 스타일 메모를 AI 생성 프롬프트에 넣을 구체적 연출 지시문으로 확장하라. 그 크루가 선호/회피하는 카메라 무빙·앵글·프레이밍·리듬을 명확히 하라. 한국어 2~3문장, 본문만. 머리말·따옴표·코드펜스 금지.";
      const out=await callClaude("역할: "+(m.role||"촬영감독")+"\n스타일 메모: "+hint, sys);
      const t=(out||"").replace(/```/g,"").trim();
      if(t){m.style=t; persistLocal(); renderCrew(); toast("스타일 지시문을 확장했습니다.");}
    }catch(e){toast("확장 실패: "+e.message,true);}
    finally{btn.disabled=false; btn.textContent=old;}
  }
  function renderCrew(){
    const box=$("#pp-crew-list"); if(!box)return;
    const crew=ensureCrew();
    const av=v=>esc(v||"").replace(/"/g,"&quot;");
    if(!crew.length){box.innerHTML='<div class="pp-crew-empty">아직 크루가 없습니다. ‘＋ 크루 추가’로 만들어 보세요.</div>';return;}
    let h="";
    crew.forEach((m,idx)=>{
      const letter=String.fromCharCode(65+(idx%26));
      h+='<div class="pp-crew'+(m.active?" active":"")+'" data-cid="'+m.id+'">'+
        '<div class="pp-crew-top">'+
          '<span class="pp-crew-av">'+letter+'</span>'+
          '<button class="pp-crew-act'+(m.active?" on":"")+'" data-crewact>'+(m.active?"● 활성":"○ 활성화")+'</button>'+
          '<input class="pp-crew-role" data-cf="role" value="'+av(m.role)+'" placeholder="역할" autocomplete="off">'+
          '<input class="pp-crew-name" data-cf="name" value="'+av(m.name)+'" placeholder="이름/구분" autocomplete="off">'+
          '<button class="pp-crew-gen" data-crewgen title="한 줄 스타일을 상세 지시문으로 확장">✨</button>'+
          '<button class="pp-crew-del" data-crewdel title="삭제">✕</button>'+
        '</div>'+
        '<textarea class="pp-crew-style" data-cf="style" placeholder="이 크루원의 연출 스타일 지시문… (예: 정적인 고정 카메라를 선호)">'+esc(m.style||"")+'</textarea>'+
      '</div>';
    });
    box.innerHTML=h;
    box.querySelectorAll(".pp-crew").forEach(card=>{
      const cid=card.dataset.cid;
      card.querySelectorAll("[data-cf]").forEach(inp=>{
        inp.addEventListener("input",()=>{const m=projectMeta.crew.find(x=>x.id===cid); if(m){m[inp.dataset.cf]=inp.value; persistLocal();}});
      });
      const act=card.querySelector("[data-crewact]"); if(act)act.addEventListener("click",()=>setActiveCrew(cid));
      const gen=card.querySelector("[data-crewgen]"); if(gen)gen.addEventListener("click",()=>genCrewStyle(cid,gen));
      const del=card.querySelector("[data-crewdel]"); if(del)del.addEventListener("click",async()=>{
        const m=projectMeta.crew.find(x=>x.id===cid);
        if(!(await confirmDialog((m?(m.role+" "+m.name):"크루")+"을(를) 삭제할까요?")))return;
        projectMeta.crew=projectMeta.crew.filter(x=>x.id!==cid); persistLocal(); renderCrew();
      });
    });
  }
  function ppEyebrow(){
    const eb=$("#pp-eyebrow"); if(!eb)return; let h="";
    if(projectMeta.genre)h+='<span class="pp-chip accent">'+esc(projectMeta.genre)+'</span>';
    if(projectMeta.runtime)h+='<span class="pp-chip">⏱ '+esc(projectMeta.runtime)+'</span>';
    if(projectMeta.aspect)h+='<span class="pp-chip">'+esc(projectMeta.aspect)+'</span>';
    eb.innerHTML=h;
  }
  function renderPlanPage(){
    const set=(id,v)=>{const el=$(id); if(el&&document.activeElement!==el)el.value=v||"";};
    set("#pp-title-in",projectTitle); set("#pp-logline",projectMeta.logline);
    set("#pp-genre",projectMeta.genre); set("#pp-runtime",projectMeta.runtime);
    set("#pp-aspect",projectMeta.aspect); set("#pp-res",projectMeta.resolution);
    ppGrowLogline();
    ppEyebrow();
    const bg=$("#pp-hero-bg");
    if(bg){ const k=ppKeyImage(ppFallbackImg);
      if(k&&k.svg){bg.innerHTML=k.svg;bg.style.backgroundImage="";}
      else if(k&&k.url){bg.innerHTML="";bg.style.backgroundImage="url('"+k.url+"')";}
      else{bg.innerHTML="";bg.style.background="linear-gradient(135deg,#2e1810,#0c0c0c)";}
    }
    const clr=$("#pp-imgclear"); if(clr)clr.hidden=!projectMeta.keyImage;
    renderCast();
    renderCrew();
    renderDeliverables();
  }
  function renderCast(){
    const cast=$("#pp-cast"); if(!cast)return;
    if(!projectMeta.charPhotos||typeof projectMeta.charPhotos!=="object")projectMeta.charPhotos={};
    const chars=new Set();
    scenarios.forEach(s=>(s.scenes||[]).forEach(sc=>{(sc.characters||"").split(/[,，·]/).map(c=>c.trim()).filter(Boolean).forEach(c=>chars.add(c));}));
    if(!chars.size){cast.innerHTML='<div class="pp-cast-empty">아직 등장인물이 없습니다. 장면 세팅의 등장인물에 이름을 넣으면 여기에 표시됩니다.</div>';return;}
    const ph='<span class="ph"><svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8.5" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/></svg><span>사진 추가</span></span>';
    let h="";
    [...chars].forEach(name=>{
      const img=projectMeta.charPhotos[name];
      h+='<div class="pp-cast-card">'+
        '<button class="pp-cast-photo" data-char="'+esc(name).replace(/"/g,"&quot;")+'">'+(img?'<img src="'+img+'">':ph)+'</button>'+
        '<div class="pp-cast-name">'+esc(name)+'</div>'+
      '</div>';
    });
    cast.innerHTML=h;
    cast.querySelectorAll(".pp-cast-photo").forEach(b=>b.addEventListener("click",()=>{
      ppCharTarget=b.dataset.char; const fi=$("#pp-char-file"); if(fi)fi.click();
    }));
  }
  /* ===== 산출물 · 스킬 작업 (UI 스캐폴딩) ===== */
  function ensureDeliverables(){ if(!Array.isArray(projectMeta.deliverables))projectMeta.deliverables=[]; return projectMeta.deliverables; }
  function frameDataURI(svg){ return "data:image/svg+xml;utf8,"+encodeURIComponent(svg); }
  function buildStoryboardSheet(sc,cuts){
    const cols=2, cw=320, ch=180, gap=22, padX=28, padTop=88, labelH=26;
    const rows=Math.max(1,Math.ceil(cuts.length/cols));
    const W=padX*2 + cols*cw + (cols-1)*gap;
    const H=padTop + rows*(ch+labelH+gap) + 12;
    let cells="";
    cuts.forEach((c,i)=>{
      const col=i%cols, row=Math.floor(i/cols);
      const x=padX+col*(cw+gap), y=padTop+row*(ch+labelH+gap);
      const p=c.pipe||{};
      const fr=(p.image&&p.image.lockedId&&(p.image.versions||[]).find(v=>v.id===p.image.lockedId))
             ||(p.storyboard&&p.storyboard.lockedId&&(p.storyboard.versions||[]).find(v=>v.id===p.storyboard.lockedId))||null;
      if(fr&&fr.svg){
        cells+='<image href="'+frameDataURI(fr.svg)+'" x="'+x+'" y="'+y+'" width="'+cw+'" height="'+ch+'" preserveAspectRatio="xMidYMid slice"/>';
      } else {
        cells+='<rect x="'+x+'" y="'+y+'" width="'+cw+'" height="'+ch+'" rx="6" fill="#161616"/>'+
               '<text x="'+(x+cw/2)+'" y="'+(y+ch/2+4)+'" text-anchor="middle" fill="#555" font-family="sans-serif" font-size="12">프레임 없음</text>';
      }
      cells+='<rect x="'+x+'" y="'+y+'" width="'+cw+'" height="'+ch+'" rx="6" fill="none" stroke="#333"/>';
      const label='C'+String(c.number).padStart(2,"0")+(c.shot?("  "+c.shot):"")+(c.duration?("  "+c.duration+"s"):"");
      cells+='<text x="'+x+'" y="'+(y+ch+18)+'" fill="#bbb" font-family="sans-serif" font-size="11.5" font-weight="600">'+esc(label)+'</text>';
    });
    return '<svg viewBox="0 0 '+W+' '+H+'" xmlns="http://www.w3.org/2000/svg">'+
      '<rect width="'+W+'" height="'+H+'" fill="#0d0d0d"/>'+
      '<text x="'+padX+'" y="44" fill="#fff" font-family="sans-serif" font-size="20" font-weight="800">'+esc(stripSlug(sc.title))+'</text>'+
      '<text x="'+padX+'" y="66" font-family="sans-serif" font-size="12" font-weight="700" style="fill:#6d6d6d">STORYBOARD · '+cuts.length+' CUTS</text>'+
      '<text x="'+(W-padX)+'" y="44" text-anchor="end" fill="#666" font-family="sans-serif" font-size="11" font-weight="700">EPICREW</text>'+
      cells+'</svg>';
  }
  function openSkillJob(head,sub){ $("#sj-head").textContent=head; $("#sj-sub").textContent=sub;
    $("#sj-steps").innerHTML=""; const pv=$("#sj-preview"); pv.hidden=true; pv.innerHTML=""; $("#sj-foot").hidden=true;
    $("#skilljob").classList.add("show"); }
  function runJobSteps(steps){
    return new Promise(res=>{
      const box=$("#sj-steps");
      box.innerHTML=steps.map((s,i)=>'<div class="sj-step" data-si="'+i+'"><span class="dot"></span><span>'+esc(s)+'</span></div>').join("");
      const els=box.querySelectorAll(".sj-step"); let i=0;
      const tick=()=>{
        if(i>0){els[i-1].classList.remove("doing");els[i-1].classList.add("done");els[i-1].querySelector(".dot").innerHTML='<span class="chk">✓</span>';}
        if(i>=steps.length){res();return;}
        els[i].classList.add("doing"); els[i].querySelector(".dot").innerHTML='<span class="spin"></span>';
        i++; setTimeout(tick, 420+Math.random()*280);
      };
      tick();
    });
  }
  async function exportStoryboardDeck(){
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId); if(!sc){toast("장면을 먼저 여세요.",true);return;}
    const cuts=(a.cutsByScene[sc.id]||[]);
    if(!cuts.length){toast("이 장면에 컷이 없습니다.",true);return;}
    openSkillJob("스토리보드 덱 만드는 중…","장면의 컷 프레임을 모아 덱으로 구성하고 있어요.");
    await runJobSteps(["컷·샷 정보 수집","확정된 프레임 정렬","레이아웃 조립","덱 렌더링"]);
    const svg=buildStoryboardSheet(sc,cuts);
    const d={id:"dl"+Date.now().toString(36), type:"storyboard", title:"스토리보드 · "+stripSlug(sc.title), sceneTitle:sc.title, ts:Date.now(), svg};
    ensureDeliverables().unshift(d); persistLocal();
    const pv=$("#sj-preview"); pv.innerHTML=svg; pv.hidden=false; pv.onclick=()=>openLightbox(svg);
    $("#sj-foot").hidden=false;
    renderDeliverables();
  }
  function renderDeliverables(){
    const box=$("#pp-deliv"); if(!box)return;
    const list=ensureDeliverables();
    if(!list.length){box.innerHTML='<div class="pp-deliv-empty">아직 산출물이 없습니다. 스토리보드 워크스페이스에서 ‘스토리보드 덱 내보내기’로 만들어 보세요.</div>';return;}
    let h="";
    list.forEach(d=>{ const dt=new Date(d.ts); const ds=(dt.getMonth()+1)+"/"+dt.getDate();
      h+='<div class="pp-deliv-card" data-did="'+d.id+'">'+
        '<div class="pp-deliv-thumb">'+(d.svg||"")+'</div>'+
        '<div class="pp-deliv-meta"><div class="pp-deliv-title">'+esc(d.title)+'</div>'+
          '<div class="pp-deliv-sub">'+(d.type==="storyboard"?"스토리보드 덱":esc(d.type))+' · '+ds+'</div>'+
          '<button class="pp-deliv-del" data-ddel="'+d.id+'" title="삭제">✕</button></div>'+
      '</div>';
    });
    box.innerHTML=h;
    box.querySelectorAll(".pp-deliv-card").forEach(card=>{
      const id=card.dataset.did;
      card.addEventListener("click",()=>{const d=(projectMeta.deliverables||[]).find(x=>x.id===id); if(d)openLightbox(d.svg);});
      const del=card.querySelector("[data-ddel]");
      if(del)del.addEventListener("click",async e=>{e.stopPropagation();
        if(!(await confirmDialog("이 산출물을 삭제할까요?")))return;
        projectMeta.deliverables=(projectMeta.deliverables||[]).filter(x=>x.id!==id); persistLocal(); renderDeliverables();
      });
    });
  }
  { const ex=$("#sw-export"); if(ex)ex.addEventListener("click",exportStoryboardDeck);
    const sjc=$("#sj-close"); if(sjc)sjc.addEventListener("click",()=>$("#skilljob").classList.remove("show"));
    const sj=$("#skilljob"); if(sj)sj.addEventListener("mousedown",e=>{if(e.target===sj)sj.classList.remove("show");}); }
  function ppReposition(){
    const pp=$("#planpage"); if(!pp)return;
    if(!pp.classList.contains("show")){pp.style.left="";return;}
    const tree=$("#p-tree");
    if(!tree){pp.style.left="0px";return;}
    pp.style.left=Math.max(0,Math.round(tree.getBoundingClientRect().right))+"px";
  }
  function openPlanPage(title,img){
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    if(title)projectTitle=title;
    if(!projectMeta.logline||!projectMeta.logline.trim()){
      projectMeta.logline="1999년 여름 새벽 바다, 필름 카메라를 든 소년이 하얀 원피스의 소녀를 마주치고 차마 셔터를 누르지 못한 채 첫 마음을 품는다.";
      persistLocal();
    }
    ppFallbackImg=img||null;
    if($("#charpage").classList.contains("show"))closeCharPage();if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
    if($("#sw").classList.contains("show"))closeSceneWorkspace();
    $("#index").classList.add("hidden");
    $("#planpage").classList.add("show");
    fillProjectForm(); setTopTitle(); renderTree();
    renderPlanPage();
    requestAnimationFrame(()=>{normalize();applyLayout();ppReposition();ppGrowLogline();});
  }
  function closePlanPage(){$("#planpage").classList.remove("show"); $("#planpage").style.left="";}
  { const pb=$("#pp-back"); if(pb)pb.addEventListener("click",goIndex);
    const rz=$("#pp-resize");
    if(rz)rz.addEventListener("mousedown",e=>{
      e.preventDefault();
      const startX=e.clientX, base=widths.tree, maxW=Math.max(MIN, availWidth()-260);
      const move=ev=>{ let w=base+(ev.clientX-startX); w=Math.max(MIN,Math.min(maxW,w)); widths.tree=w; applyLayout(); };
      const up=()=>{ document.removeEventListener("mousemove",move); document.removeEventListener("mouseup",up);
        document.body.style.cursor=""; document.body.style.userSelect=""; };
      document.body.style.cursor="col-resize"; document.body.style.userSelect="none";
      document.addEventListener("mousemove",move); document.addEventListener("mouseup",up);
    });
    const po=$("#pp-open"); if(po)po.addEventListener("click",closePlanPage);
    const up=$("#pp-upload"), fi=$("#pp-file"), clr=$("#pp-imgclear");
    if(up&&fi){ up.addEventListener("click",()=>fi.click());
      fi.addEventListener("change",()=>{ const f=fi.files&&fi.files[0]; if(!f)return;
        if(f.size>15*1024*1024){toast("이미지가 너무 큽니다 (최대 15MB).",true); fi.value=""; return;}
        const r=new FileReader();
        r.onload=()=>{
          const im=new Image();
          im.onload=()=>{
            const maxW=1280; let w=im.width||maxW, h=im.height||720;
            if(w>maxW){h=Math.round(h*maxW/w); w=maxW;}
            let out;
            try{ const cv=document.createElement("canvas"); cv.width=w; cv.height=h;
              cv.getContext("2d").drawImage(im,0,0,w,h); out=cv.toDataURL("image/jpeg",0.82); }
            catch(_){ out=r.result; }
            projectMeta.keyImage=out; persistLocal(); renderPlanPage(); toast("대표 이미지를 업로드했습니다.");
          };
          im.onerror=()=>{ projectMeta.keyImage=r.result; persistLocal(); renderPlanPage(); };
          im.src=r.result;
        };
        r.readAsDataURL(f); fi.value="";
      });
    }
    if(clr)clr.addEventListener("click",()=>{ projectMeta.keyImage=""; persistLocal(); renderPlanPage(); toast("대표 이미지를 제거했습니다."); });
    const ca=$("#pp-crew-add"); if(ca)ca.addEventListener("click",addCrew);
    const cf=$("#pp-char-file");
    if(cf)cf.addEventListener("change",()=>{ const f=cf.files&&cf.files[0]; if(!f||!ppCharTarget){cf.value="";return;}
      if(f.size>15*1024*1024){toast("이미지가 너무 큽니다 (최대 15MB).",true);cf.value="";return;}
      const name=ppCharTarget;
      ppResizeImage(f,400,0.82,out=>{ if(!projectMeta.charPhotos)projectMeta.charPhotos={}; projectMeta.charPhotos[name]=out; persistLocal(); renderCast(); toast(name+" 프로필 사진을 등록했습니다."); });
      cf.value="";
    });
    const bind=(id,fn)=>{const el=$(id); if(el)el.addEventListener("input",e=>{fn(e.target.value); persistLocal();});};
    bind("#pp-title-in",v=>{projectTitle=v.trim()||"제목 없음"; setTopTitle();});
    bind("#pp-logline",v=>{projectMeta.logline=v; ppGrowLogline();});
    bind("#pp-genre",v=>{projectMeta.genre=v; ppEyebrow();});
    bind("#pp-runtime",v=>{projectMeta.runtime=v; ppEyebrow();});
    bind("#pp-aspect",v=>{projectMeta.aspect=v; ppEyebrow();});
    bind("#pp-res",v=>{projectMeta.resolution=v;});
  }
  renderIndex();
  const brandEl=document.querySelector(".brand");
  if(brandEl){brandEl.addEventListener("click",goIndex);
    brandEl.addEventListener("mouseenter",()=>showTip(brandEl,"홈으로"));
    brandEl.addEventListener("mouseleave",hideTip);}
  { const hb=$("#home-back");
    if(hb){ hb.addEventListener("click",()=>{
        if($("#crewpage")&&$("#crewpage").classList.contains("show")){closeCrewPage();return;}if($("#charpage").classList.contains("show")){closeCharPage();return;}
        if($("#sw").classList.contains("show")){closeSceneWorkspace();return;}
        goIndex();
      });
      hb.addEventListener("mouseenter",()=>showTip(hb,"뒤로가기")); hb.addEventListener("mouseleave",hideTip); } }

  /* ===== Scene Workspace ===== */
  let swPrevTreeCol=null;
  function openSceneWorkspace(id){
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    if($("#planpage").classList.contains("show"))closePlanPage();
    if($("#charpage").classList.contains("show"))closeCharPage();if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
    swSceneId=id; swSelCut=-1; swStage="storyboard"; swMode="image"; swRefs=[]; swSceneEdit=false; swEditCut=-1; sbSel.clear();
    const a=active(), sc=a&&a.scenes.find(x=>x.id===id);
    if(sc&&(!sc.gallery||!sc.gallery.length)) sc.gallery=sampleGallery();
    setTopTitle();
    if(swPrevTreeCol===null)swPrevTreeCol=collapsed.tree;
    swVInit=false; swHInit=false;
    collapsed.tree=false; normalize(); applyLayout();
    renderSWCrew(); renderSWSceneSel(); updateSWContext();
    setSWStage("storyboard");
    renderSBBoard();
    const lk=$("#sw-look"); if(lk)lk.value=(sc&&sc.look)||"";
    $("#sw").classList.add("show"); document.body.classList.add("sw-open");
    if(activeId)treeOpen.add(activeId); renderTree();
    requestAnimationFrame(()=>swReposition());
  }
  function renderSWSceneSel(){
    const sel=$("#sw-scenesel"); if(!sel)return;
    const a=active(), scenes=(a&&a.scenes)||[];
    sel.innerHTML=scenes.map(s=>'<option value="'+s.id+'"'+(s.id===swSceneId?" selected":"")+'>S#'+s.number+' · '+esc(stripSlug(s.title))+'</option>').join("");
  }
  function updateSWContext(){
    const el=$("#sb-crumb"); if(!el)return;
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId);
    el.textContent = a ? (a.name + (sc?("  ›  S#"+sc.number):"")) : "";
  }
  function switchSWScene(id){
    if(!id||id===swSceneId)return;
    swSceneId=id; swSelCut=-1; swStage="storyboard"; swMode="image"; swRefs=[]; swSceneEdit=false; swEditCut=-1;
    const a=active(), sc=a&&a.scenes.find(x=>x.id===id);
    if(sc&&(!sc.gallery||!sc.gallery.length)) sc.gallery=sampleGallery();
    setTopTitle();
    renderSWCrew(); renderSWSceneSel(); updateSWContext();
    setSWStage("storyboard");
    renderSBBoard();
    const lk=$("#sw-look"); if(lk)lk.value=(sc&&sc.look)||"";
  }
  { const sel=$("#sw-scenesel"); if(sel)sel.addEventListener("change",()=>switchSWScene(sel.value)); }
  /* ===== 스토리보드 보드 (카드 그리드) ===== */
  let sbView="card", sbInfoEdit=false, sbSel=new Set(), sbEditIdx=-1;
  async function sbRegenSelected(){
    const idxs=[...sbSel].filter(i=>i<swCutArr().length).sort((a,b)=>a-b);
    if(!idxs.length)return;
    for(const i of idxs){ await sbGen(i); }
    sbSel.clear(); renderSBBoard();
    toast(idxs.length+"개 컷을 재생성했습니다.");
  }
  async function sbGenSceneInfo(){
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId); if(!sc)return;
    showBusy("장면 정보를 정리하는 중입니다…");
    try{
      const src=(typeof sceneSourceText==="function")?sceneSourceText(sc):"";
      const raw=await callClaude(
        "아래 장면을 분석해서 지정한 JSON 객체 하나만 출력해줘. 설명·마크다운·코드펜스 금지.\n"+
        "키: summary(장면 한 줄 요약), description(2~3문장 상세 설명), location(장소), characters(주요 등장인물 쉼표구분), time(시간대, 예: '겨울 오후'), lighting(조명 특징, 예: '창을 통한 낮은 자연광').\n\n"+
        "장면 제목: "+sc.title+"\n기존 요약: "+(sc.summary||"")+"\n기존 설명: "+(sc.description||"")+"\n장소: "+(sc.location||"")+"\n등장인물: "+(sc.characters||"")+
        (src?("\n\n장면 원문:\n"+src):""),
        "너는 영화 스크립트 분석가다. 요청한 JSON 객체만 정확히 출력한다."
      );
      let txt=(raw||"").replace(/```json|```/g,"").trim();
      const m=txt.match(/\{[\s\S]*\}/); if(m)txt=m[0];
      const o=JSON.parse(txt);
      ["summary","description","location","characters","time","lighting"].forEach(k=>{ if(o[k]!=null&&String(o[k]).trim())sc[k]=String(o[k]).trim(); });
      persistLocal(); renderSBBoard(); if(typeof renderScenes==="function")renderScenes();
      toast("장면 정보를 채웠습니다.");
    }catch(e){ toast("정보 생성 실패: "+e.message,true); }
    finally{ hideBusy(); }
  }
  function sbCurVer(i){
    const c=swCutArr()[i]; if(!c)return null; const st=ensureCutPipe(c)[swStage];
    if(!st.versions.length)return null;
    let vi=(typeof st._view==="number")?st._view:st.versions.length-1; vi=Math.max(0,Math.min(vi,st.versions.length-1));
    return st.versions[vi];
  }
  function crewRationaleHTML(c,sc){
    const V='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 10l6-3v10l-6-3z"/></svg>';
    const B='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.3 1 2.5h6c0-1.2.3-1.8 1-2.5A6 6 0 0 0 12 3z"/></svg>';
    const S='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 8 20 18M8.5 16 20 6"/></svg>';
    const chev='<svg class="sb-crew-chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
    const camTx=c.camera?("‘"+c.camera+"’ 무빙으로 인물의 상태를 강조합니다."):"샷 사이즈·앵글로 인물의 상태를 강조합니다.";
    const litTx=(sc&&sc.look)?("장면 룩 ‘"+sc.look+"’ 기준으로 톤을 잡습니다."):"장면 룩에 맞춰 조명·색·무드를 정합니다.";
    const edTx="앞뒤 컷의 리듬을 고려해 컷 길이를 조정합니다.";
    const row=(ic,role,tx)=>'<div class="sb-crew-row"><span class="sb-crew-ic">'+ic+'</span><div class="sb-crew-tx"><b>'+role+'</b><p>'+esc(tx)+'</p></div><button class="sb-crew-redo" data-crewredo="'+role+'">다시</button></div>';
    return '<div class="sb-crew" data-crew>'+
      '<button class="sb-crew-head" data-crewtog>'+chev+'<span class="sb-crew-t">AI 연출 근거</span><span class="sb-crew-tag">예시</span></button>'+
      '<div class="sb-crew-body">'+row(V,"촬영",camTx)+row(B,"조명",litTx)+row(S,"편집",edTx)+'</div>'+
    '</div>';
  }
  function renderSBBoard(){
    const grid=$("#sb-grid"); if(!grid)return;
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId), cuts=(a&&a.cutsByScene[swSceneId])||[];
    const sceneNo=sc?sc.number:1;
    const info=$("#sb-sceneinfo");
    if(info){
      if(!sc){ info.innerHTML=""; const act=$("#sb-actions"); if(act)act.innerHTML=""; }
      else {
        const f=k=>esc((sc[k]||"").toString());
        const has=sc.summary||sc.description||sc.location||sc.characters||sc.time||sc.lighting;
        let body;
        if(sbInfoEdit){
          body='<div class="sb-si-body">'+
            '<div class="sb-si-field"><label>장면 요약</label><div class="sb-si-input" contenteditable="true" data-ph="한 줄 요약" data-sf="summary">'+f("summary")+'</div></div>'+
            '<div class="sb-si-field"><label>상세 설명</label><div class="sb-si-input" contenteditable="true" data-ph="장면 상세 설명" data-sf="description">'+f("description")+'</div></div>'+
            '<div class="sb-si-cols">'+
              '<div class="sb-si-field"><label>장소</label><div class="sb-si-input" contenteditable="true" data-ph="장소" data-sf="location">'+f("location")+'</div></div>'+
              '<div class="sb-si-field"><label>등장인물</label><div class="sb-si-input" contenteditable="true" data-ph="등장인물" data-sf="characters">'+f("characters")+'</div></div>'+
              '<div class="sb-si-field"><label>시간대</label><div class="sb-si-input" contenteditable="true" data-ph="예: 겨울 오후" data-sf="time">'+f("time")+'</div></div>'+
              '<div class="sb-si-field"><label>조명</label><div class="sb-si-input" contenteditable="true" data-ph="예: 로우키·자연광" data-sf="lighting">'+f("lighting")+'</div></div>'+
            '</div>'+
          '</div>';
        } else if(has){
          const m=(l,v)=>v?'<span class="sb-si-m"><b>'+l+'</b>'+esc(v)+'</span>':'';
          body='<div class="sb-si-view">'+
            (sc.summary?'<div class="sb-si-summary">'+f("summary")+'</div>':'')+
            (sc.description?'<div class="sb-si-desc">'+f("description")+'</div>':'')+
            '<div class="sb-si-meta">'+m("장소",sc.location)+m("등장인물",sc.characters)+m("시간대",sc.time)+m("조명",sc.lighting)+'</div>'+
          '</div>';
        } else {
          body='<div class="sb-si-view"><div class="sb-si-empty">장면 정보가 아직 없어요. ‘✨ 정보 자동’ 또는 ‘편집’으로 채워 주세요.</div></div>';
        }
        info.innerHTML=body;
        const act=$("#sb-actions");
        if(act) act.innerHTML=
            '<span class="sb-si-tag">🎞 컷 '+cuts.length+'</span>'+
            (sbSel.size?'<button class="sb-topbtn accent" id="sb-regensel">✓ 선택 '+sbSel.size+'개 재생성</button><button class="sb-topbtn" id="sb-selclear">해제</button>':'')+
            '<button class="sb-topbtn'+(sbInfoEdit?" accent":"")+'" id="sb-siedit">'+(sbInfoEdit?"완료":"편집")+'</button>'+
            '<button class="sb-topbtn accent" id="sb-gencuts">'+(cuts.length?"↻ 컷 재생성":"＋ 컷 생성")+'</button>';
        const gc=$("#sb-gencuts"); if(gc)gc.addEventListener("click",()=>{ sbSel.clear(); selectedSceneId=swSceneId; generateCuts(); });
        const ed=$("#sb-siedit"); if(ed)ed.addEventListener("click",()=>{
          if(sbInfoEdit){ info.querySelectorAll("[data-sf]").forEach(x=>{ sc[x.dataset.sf]=x.innerText.trim(); }); persistLocal(); }
          sbInfoEdit=!sbInfoEdit; renderSBBoard();
        });
        const rg=$("#sb-regensel"); if(rg)rg.addEventListener("click",sbRegenSelected);
        const cl=$("#sb-selclear"); if(cl)cl.addEventListener("click",()=>{ sbSel.clear(); renderSBBoard(); });
        if(sbInfoEdit)info.querySelectorAll("[data-sf]").forEach(x=>x.addEventListener("blur",()=>{ if(!x.isConnected)return; sc[x.dataset.sf]=x.innerText.trim(); persistLocal(); }));
      }
    }
    if(!cuts.length){ grid.className="sb-grid"; grid.innerHTML='<div class="sb-empty">이 장면에 컷이 없습니다.<br>위의 ‘＋ 컷 생성’으로 이 장면을 컷으로 분해해 주세요.</div>'; return; }
    if(sbView==="list"){ renderSBTable(grid,cuts,sc,sceneNo); return; }
    if(sbView==="cuts"){ renderSBCutList(grid,cuts,sc); return; }
    grid.className="sb-grid";
    let h="";
    cuts.forEach((c,i)=>{
      const st=ensureCutPipe(c)[swStage], total=st.versions.length;
      let vi=(typeof st._view==="number")?st._view:total-1; vi=Math.max(0,Math.min(vi,total-1));
      const cur=total?st.versions[vi]:null, locked=cur&&st.lockedId===cur.id;
      h+='<div class="sb-card'+(sbSel.has(i)?" selected":"")+'" data-i="'+i+'">'+
         '<label class="sb-check" title="선택"><input type="checkbox" data-check="'+i+'"'+(sbSel.has(i)?" checked":"")+'></label>'+
         '<div class="sb-thumb">'+
           (cur?'<div class="sb-img">'+cur.svg+'</div>':'<div class="sb-img empty"><span>'+stageLabel(swStage)+' 미생성</span></div>')+
           (locked?'<span class="sb-lockbadge">✓ 확정</span>':'')+
           (total>1?'<div class="sb-pager"><button data-pg="-1">←</button><span>'+(vi+1)+' / '+total+'</span><button data-pg="1">→</button></div>':'')+
         '</div>'+
         '<div class="sb-meta"><div class="sb-label">Shot. '+String(c.number).padStart(2,"0")+'</div>'+
           '<div class="sb-desc" data-desc>'+esc(c.description||c.prompt||"—")+'</div></div>'+
         crewRationaleHTML(c,sc)+
         '<div class="sb-foot"><button class="sb-fbtn" data-act="edit">편집</button><button class="sb-fbtn" data-act="gen">'+(total?"재생성":"생성")+'</button><button class="sb-fbtn ic'+(locked?" on":"")+'" data-act="lock" title="확정">✓</button><button class="sb-fbtn ic" data-act="light" title="크게 보기">⤢</button></div>'+
         '</div>';
    });
    sbEditIdx=-1;
    grid.innerHTML=h;
    grid.querySelectorAll(".sb-card").forEach(card=>{
      const i=+card.dataset.i;
      const cb=card.querySelector('[data-check]'); if(cb)cb.addEventListener("change",()=>{ if(cb.checked)sbSel.add(i); else sbSel.delete(i); renderSBBoard(); });
      card.querySelectorAll("[data-pg]").forEach(b=>b.addEventListener("click",()=>sbPage(i,+b.dataset.pg)));
      const ctog=card.querySelector("[data-crewtog]"); if(ctog)ctog.addEventListener("click",()=>{ const cw=card.querySelector("[data-crew]"); if(cw)cw.classList.toggle("open"); });
      card.querySelectorAll("[data-crewredo]").forEach(b=>b.addEventListener("click",ev=>{ ev.stopPropagation(); toast("오케스트레이터 연결 시 '"+b.dataset.crewredo+"'만 다시 연출합니다."); }));
      card.querySelector('[data-act="gen"]').addEventListener("click",()=>sbGen(i));
      const eb=card.querySelector('[data-act="edit"]');
      if(eb){ eb.addEventListener("click",()=>openSbShot(i)); }
      card.querySelector('[data-act="lock"]').addEventListener("click",()=>sbLock(i));
      const lt=card.querySelector('[data-act="light"]'); if(lt)lt.addEventListener("click",()=>{ const cur=sbCurVer(i); if(cur)openLightbox(cur.svg); else toast("먼저 생성하세요.",true); });
    });
  }
  function renderSBCutList(grid,cuts,sc){
    grid.className="sb-grid list";
    const a=active(); if(!a)return;
    const wrap=document.createElement("div"); wrap.className="cutlist"; wrap.style.padding="0"; wrap.style.maxWidth="860px"; wrap.style.margin="0 auto";
    const refresh=()=>{ persistLocal(); if(typeof renderCuts==="function")renderCuts(); renderSBBoard(); };
    const mkInsert=(idx)=>{
      const z=document.createElement("div"); z.className="cut-insert";
      z.innerHTML='<span class="ins-line"></span><button class="ins-btn">＋ 컷 추가</button>';
      z.querySelector(".ins-btn").addEventListener("click",ev=>{ ev.stopPropagation();
        if(!a.cutsByScene[sc.id])a.cutsByScene[sc.id]=[];
        a.cutsByScene[sc.id].splice(idx,0,{number:0,shot:"",camera:"",description:"",dialogue:"",audio:"",prompt:"",duration:null});
        renumberCuts(sc.id); refresh();
      });
      return z;
    };
    wrap.appendChild(mkInsert(0));
    cuts.forEach((c,i)=>{
      const el=document.createElement("div"); el.className="cut card";
      el.innerHTML=
        '<div class="row"><span class="no">C'+String(c.number).padStart(2,"0")+'</span>'+
          (c.duration?'<span class="cdur">'+c.duration+'초</span>':'')+
          (c.shot?'<span class="shot">'+esc(c.shot)+'</span>':'')+
          '<span class="rowsp"></span>'+
          '<button class="iconbtn del" title="컷 삭제">✕</button></div>'+
        '<div class="desc" contenteditable="true" data-ph="컷 설명" data-field="description">'+esc(c.description||"")+'</div>'+
        '<div class="dlg"><span class="dk">대사</span><span class="dt" contenteditable="true" data-ph="대사 (없으면 비움)" data-field="dialogue">'+esc(c.dialogue||"")+'</span></div>';
      el.querySelectorAll("[contenteditable]").forEach(ed=>ed.addEventListener("blur",()=>{ c[ed.dataset.field]=ed.innerText.trim(); persistLocal(); if(typeof renderCuts==="function")renderCuts(); }));
      el.querySelector(".del").addEventListener("click",()=>{ const arr=a.cutsByScene[sc.id]||[]; const k=arr.indexOf(c); if(k>=0){arr.splice(k,1); renumberCuts(sc.id); refresh();} });
      wrap.appendChild(el); wrap.appendChild(mkInsert(i+1));
    });
    grid.innerHTML=""; grid.appendChild(wrap);
  }
  function renderSBTable(grid,cuts,sc,sceneNo){
    grid.className="sb-grid list";
    let h='<div class="cuttable sb-cuttable"><div class="ct-row ct-head">'+
      '<div class="ct-c c-drag"></div><div class="ct-c c-thumb">'+stageLabel(swStage)+'</div><div class="ct-c c-num">컷</div><div class="ct-c c-con">컷 내용</div><div class="ct-c c-shot">샷</div><div class="ct-c c-cam">카메라무빙</div><div class="ct-c c-dur">듀레이션</div><div class="ct-c c-acts"></div></div>';
    cuts.forEach((c,i)=>{
      const st=ensureCutPipe(c)[swStage], total=st.versions.length;
      let vi=(typeof st._view==="number")?st._view:total-1; vi=Math.max(0,Math.min(vi,total-1));
      const cur=total?st.versions[vi]:null, locked=cur&&st.lockedId===cur.id;
      const ds='data-cut-scene="'+sc.id+'" data-cut-index="'+i+'"';
      h+='<div class="ct-row sb-ctrow" data-i="'+i+'">'+
        '<div class="ct-c c-drag"><span class="grip" title="드래그하여 순서 변경">⠿</span></div>'+
        '<div class="ct-c c-thumb">'+
          (cur?'<div class="sb-ctimg" data-sblight="'+i+'">'+cur.svg+'</div>':'<div class="sb-ctimg empty" data-sbgen="'+i+'">＋</div>')+
          (total>1?'<div class="sb-ctpg"><button data-pg="-1">‹</button><span>'+(vi+1)+'/'+total+'</span><button data-pg="1">›</button></div>':'')+
        '</div>'+
        '<div class="ct-c c-num">C'+String(c.number).padStart(2,"0")+(locked?' <span class="sb-ctlock">✓</span>':'')+'</div>'+
        '<div class="ct-c c-con"><div class="ctv-desc" contenteditable="true" data-ph="컷 설명" data-field="description" '+ds+'>'+esc(c.description||"")+'</div><div class="ctv-dlg" contenteditable="true" data-ph="＋ 대사" data-field="dialogue" '+ds+'>'+esc(c.dialogue||"")+'</div></div>'+
        '<div class="ct-c c-shot" contenteditable="true" data-ph="샷" data-field="shot" '+ds+'>'+esc(c.shot||"")+'</div>'+
        '<div class="ct-c c-cam" contenteditable="true" data-ph="카메라 무빙" data-field="camera" '+ds+'>'+esc(c.camera||"")+'</div>'+
        '<div class="ct-c c-dur" contenteditable="true" data-ph="초" data-field="duration" '+ds+'>'+(c.duration?c.duration:"")+'</div>'+
        '<div class="ct-c c-acts"><button class="sb-lbtn" data-sbgen="'+i+'">'+(total?"재생성":"생성")+'</button><button class="sb-lbtn ic'+(locked?" on":"")+'" data-sblock="'+i+'" title="확정">✓</button></div>'+
      '</div>';
    });
    h+='</div>';
    grid.innerHTML=h;
    grid.querySelectorAll("[data-sbgen]").forEach(b=>b.addEventListener("click",()=>sbGen(+b.dataset.sbgen)));
    grid.querySelectorAll("[data-sblock]").forEach(b=>b.addEventListener("click",()=>sbLock(+b.dataset.sblock)));
    grid.querySelectorAll("[data-sblight]").forEach(b=>b.addEventListener("click",()=>{ const cur=sbCurVer(+b.dataset.sblight); if(cur)openLightbox(cur.svg); }));
    grid.querySelectorAll(".sb-ctpg [data-pg]").forEach(b=>b.addEventListener("click",()=>{ const row=b.closest(".sb-ctrow"); if(row)sbPage(+row.dataset.i,+b.dataset.pg); }));
    grid.querySelectorAll(".sb-ctrow [contenteditable]").forEach(ed=>ed.addEventListener("blur",()=>{
      if(!ed.isConnected)return;
      const arr=cutsByScene[ed.dataset.cutScene]; const cc=arr&&arr[+ed.dataset.cutIndex]; if(!cc)return;
      const f=ed.dataset.field;
      if(f==="duration"){const n=parseInt((ed.innerText||"").replace(/[^0-9]/g,""),10);cc.duration=isNaN(n)?null:n;ed.textContent=cc.duration?cc.duration:"";}
      else cc[f]=ed.innerText.trim();
      persistLocal();
    }));
    grid.querySelectorAll(".sb-ctrow").forEach(row=>{
      const i=+row.dataset.i, grip=row.querySelector(".grip");
      if(grip){ grip.addEventListener("mousedown",()=>row.setAttribute("draggable","true")); grip.addEventListener("mouseup",()=>row.setAttribute("draggable","false")); }
      row.addEventListener("dragstart",e=>{dragCut={sid:sc.id,from:i};e.dataTransfer.effectAllowed="move";try{e.dataTransfer.setData("text/plain",String(i));}catch(_){}row.classList.add("dragging");});
      row.addEventListener("dragend",()=>{row.setAttribute("draggable","false");row.classList.remove("dragging");grid.querySelectorAll(".sb-ctrow").forEach(x=>x.classList.remove("over-top","over-bot"));});
      row.addEventListener("dragover",e=>{if(!dragCut||dragCut.sid!==sc.id)return;e.preventDefault();const r=row.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;row.classList.toggle("over-bot",after);row.classList.toggle("over-top",!after);});
      row.addEventListener("dragleave",()=>row.classList.remove("over-top","over-bot"));
      row.addEventListener("drop",e=>{e.preventDefault();if(!dragCut||dragCut.sid!==sc.id)return;
        const r=row.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;let to=i+(after?1:0);
        const from=dragCut.from;const arr=cutsByScene[sc.id];const[m]=arr.splice(from,1);if(from<to)to--;arr.splice(to,0,m);
        renumberCuts(sc.id);dragCut=null;sbSel.clear();persistLocal();renderSBBoard();renderCuts();toast("컷 순서를 변경했습니다.");});
    });
  }
  /* ===== 인물 워크스페이스 (캐스팅 · 보드 · 관계도) ===== */
  let castView="casting", castLastPrompt="";
  function hashStr(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
  function genCharPortrait(prompt,seed){
    const s=seed>>>0, hue=s%360, hue2=(hue+35)%360;
    const bg="hsl("+hue+",22%,14%)", hair="hsl("+hue2+",34%,"+(26+s%20)+"%)", cloth="hsl("+hue+",30%,"+(28+(s>>3)%24)+"%)", skin="hsl(28,32%,"+(60+(s>>5)%14)+"%)";
    const eyeY=(s>>7)%2?1:3;
    return '<svg viewBox="0 0 150 200" xmlns="http://www.w3.org/2000/svg"><rect width="150" height="200" fill="'+bg+'"/>'+
      '<ellipse cx="75" cy="150" rx="52" ry="40" fill="'+cloth+'"/>'+
      '<circle cx="75" cy="86" r="34" fill="'+skin+'"/>'+
      '<path d="M41 82 q0 -40 34 -40 q34 0 34 40 q-12 -20 -34 -20 q-22 0 -34 20z" fill="'+hair+'"/>'+
      '<circle cx="63" cy="'+(84+eyeY)+'" r="3" fill="#20140c"/><circle cx="87" cy="'+(84+eyeY)+'" r="3" fill="#20140c"/>'+
      '<path d="M67 100 q8 5 16 0" fill="none" stroke="#20140c" stroke-width="2" stroke-linecap="round"/></svg>';
  }
  function castCleanRels(){ const ids=new Set(projectCast.chars.map(c=>c.id)); projectCast.rels=projectCast.rels.filter(r=>ids.has(r.from)&&ids.has(r.to)); }
  function openCastPage(view){
    castView=view||"casting";
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#charpage")&&$("#charpage").classList.contains("show"))closeCharPage();
    if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    document.querySelectorAll("#castpage .cst-tab").forEach(b=>b.classList.toggle("on",b.dataset.castview===castView));
    $("#castpage").classList.add("show");
    cstReposition();
    renderCastView();
  }
  function closeCastPage(){ $("#castpage").classList.remove("show"); $("#castpage").style.left=""; crLinkSrc=null; crEditRel=null; if(crRO){crRO.disconnect();crRO=null;} }
  function cstReposition(){
    const np=$("#castpage"); if(!np)return;
    if(!np.classList.contains("show")){np.style.left="";return;}
    const tree=$("#p-tree"); if(!tree){np.style.left="0px";return;}
    np.style.left=Math.max(0,Math.round(tree.getBoundingClientRect().right)+8)+"px";
  }
  function charThumb(c){ return c.img?'<img src="'+c.img+'" alt="">':(c.svg||''); }
  function renderCastView(){
    const v=$("#cst-view"); if(!v)return;
    if(castView==="casting")renderCasting(v);
    else if(castView==="board")renderBoard(v);
    else renderRelMap(v);
  }
  /* --- 캐스팅 --- */
  function renderCasting(v){
    const cs=projectCast.chars;
    const feed = cs.length
      ? '<div class="cg-grid">'+cs.slice().reverse().map(c=>(
          '<div class="cg-card">'+
            '<div class="cg-img">'+charThumb(c)+'</div>'+
            '<div class="cg-cbody">'+
              '<input class="cg-name" data-cname="'+c.id+'" value="'+esc(c.name||"")+'">'+
              '<div class="cg-cprompt">'+esc(c.prompt||"")+'</div>'+
              '<div class="cg-cfoot"><select class="cg-role" data-crole="'+c.id+'">'+
                '<option value="none"'+(c.role==="none"?" selected":"")+'>미배정</option>'+
                '<option value="lead"'+(c.role==="lead"?" selected":"")+'>주연</option>'+
                '<option value="support"'+(c.role==="support"?" selected":"")+'>조연</option>'+
              '</select><button class="cg-x" data-cdel="'+c.id+'"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12"/></svg></button></div>'+
            '</div>'+
          '</div>')).join('')+'</div>'
      : '<div class="cg-empty">아직 생성한 인물이 없어요.<br>아래 입력창에 인물을 묘사하고 생성해 보세요.</div>';
    v.innerHTML=
      '<div class="cg-feed" id="cg-feed">'+feed+'</div>'+
      '<div class="cg-promptbar"><div class="cg-promptinner">'+
        '<textarea id="cg-prompt" rows="1" placeholder="인물을 묘사하세요. 예: 지친 눈빛의 30대 남성, 낡은 회색 정장">'+esc(castLastPrompt)+'</textarea>'+
        '<button class="cg-send" id="cg-send"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg> 생성</button>'+
      '</div><div class="cg-hint">같은 프롬프트로 계속 생성하면 매번 다른 인물이 만들어져요 · Enter로 생성</div></div>';
  }
  function castGenerate(){
    const ta=$("#cg-prompt"); const prompt=(ta?ta.value:"").trim(); if(!prompt){ if(ta)ta.focus(); return; }
    castLastPrompt=prompt;
    showBusy("인물을 생성하는 중입니다…");
    setTimeout(()=>{
      const seed=hashStr(prompt+"|"+Date.now()+"|"+Math.random());
      const c={id:nid("char"),name:"인물 "+(projectCast.chars.length+1),role:"none",prompt:prompt,svg:genCharPortrait(prompt,seed)};
      projectCast.chars.push(c); persistLocal(); renderCasting($("#cst-view"));
      const f=$("#cg-feed"); if(f)f.scrollTop=0;
      const t=$("#cg-prompt"); if(t)t.focus();
      hideBusy(); toast("인물을 생성했습니다.");
    },600);
  }
  /* --- 캐릭터 보드 --- */
  function renderBoard(v){
    const byRole=r=>projectCast.chars.filter(c=>c.role===r);
    const sec=(title,role,list)=>
      '<div class="cb-sec"><div class="cb-sec-h"><span class="cb-sec-t">'+title+'</span><span class="cb-sec-c">'+list.length+'</span></div>'+
      (list.length
        ? '<div class="cb-grid" data-dropzone="'+role+'">'+list.map(c=>
            '<div class="cb-card" draggable="true" data-cbcard="'+c.id+'"><div class="cb-cimg">'+charThumb(c)+'</div><div class="cb-cname">'+esc(c.name||"")+'</div></div>').join('')+'</div>'
        : '<div class="cb-grid" data-dropzone="'+role+'"><div class="cb-drop">여기로 드래그해 '+title+'으로 지정</div></div>')+'</div>';
    v.innerHTML='<div class="cb-wrap"><div class="cb-inner">'+
      sec("주연","lead",byRole("lead"))+
      sec("조연","support",byRole("support"))+
      sec("미배정","none",byRole("none"))+
      '</div></div>';
    v.querySelectorAll("[data-cbcard]").forEach(card=>{
      card.addEventListener("dragstart",e=>{ e.dataTransfer.setData("text/plain",card.dataset.cbcard); card.classList.add("dragging"); });
      card.addEventListener("dragend",()=>card.classList.remove("dragging"));
    });
    v.querySelectorAll("[data-dropzone]").forEach(z=>{
      z.addEventListener("dragover",e=>e.preventDefault());
      z.addEventListener("drop",e=>{ e.preventDefault(); const id=e.dataTransfer.getData("text/plain"); const c=projectCast.chars.find(x=>x.id===id); if(c){ c.role=z.dataset.dropzone; persistLocal(); renderBoard(v); } });
    });
  }
  /* --- 관계도 --- */
  /* --- 관계도 (CastStudio 참고) --- */
  const CR_TYPES={"가족":"#e8a84c","연인":"#d9788f","친구":"#6fae9a","협력":"#6f9bd1","적대":"#cf6b5a","기타":"#a99bc4"};
  const CR_KEYS=Object.keys(CR_TYPES);
  let crView={scale:1,px:0,py:0}, crDimW=800, crDimH=560, crHover=null, crLinkSrc=null, crEditRel=null, crRO=null, crPan=null, crNodeDrag=null;
  const crClamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const crRoleLabel=r=>r==="lead"?"주연":(r==="support"?"조연":"미배정");
  const crNodeSize=c=>c.role==="lead"?{w:172,h:80}:{w:150,h:64};
  function crNodeLeft(c){const s=crNodeSize(c),p=projectCast.relpos[c.id]||{cx:.5,cy:.5};return crClamp(p.cx*crDimW-s.w/2,0,Math.max(0,crDimW-s.w));}
  function crNodeTop(c){const s=crNodeSize(c),p=projectCast.relpos[c.id]||{cx:.5,cy:.5};return crClamp(p.cy*crDimH-s.h/2,0,Math.max(0,crDimH-s.h));}
  function crCenter(c){const s=crNodeSize(c);return {x:crNodeLeft(c)+s.w/2,y:crNodeTop(c)+s.h/2};}
  function crById(id){return projectCast.chars.find(c=>c.id===id);}
  function crTypeColor(t){return CR_TYPES[t]||CR_TYPES["기타"];}
  function crTidyLayout(chars,rels){
    const TAU=Math.PI*2,C=0.5,cF=v=>crClamp(v,0.08,0.92),pos={};
    const leads=chars.filter(c=>c.role==="lead"), supps=chars.filter(c=>c.role!=="lead");
    if(leads.length===0){ const n=chars.length||1; chars.forEach((c,i)=>{const a=(i/n)*TAU-Math.PI/2; pos[c.id]={cx:cF(C+.34*Math.cos(a)),cy:cF(C+.34*Math.sin(a))};}); return pos; }
    const leadIds=new Set(leads.map(c=>c.id)), leadAngle={};
    if(leads.length===1){ leadAngle[leads[0].id]=-Math.PI/2; pos[leads[0].id]={cx:C,cy:C}; }
    else { const RL=0.18; leads.forEach((c,i)=>{const a=(i/leads.length)*TAU-Math.PI/2; leadAngle[c.id]=a; pos[c.id]={cx:cF(C+RL*Math.cos(a)),cy:cF(C+RL*Math.sin(a))};}); }
    const connectedLead=sid=>{ for(const r of rels){ if(r.from===sid&&leadIds.has(r.to))return r.to; if(r.to===sid&&leadIds.has(r.from))return r.from; } return null; };
    const groups=new Map(), loose=[];
    supps.forEach(s=>{const L=connectedLead(s.id); if(L){ if(!groups.has(L))groups.set(L,[]); groups.get(L).push(s);} else loose.push(s);});
    const RS=0.36;
    if(leads.length===1){ const n=supps.length||1; supps.forEach((s,i)=>{const a=(i/n)*TAU-Math.PI/2; pos[s.id]={cx:cF(C+RS*Math.cos(a)),cy:cF(C+RS*Math.sin(a))};}); }
    else { groups.forEach((arr,leadId)=>{ const base=leadAngle[leadId],m=arr.length,span=Math.min((TAU/leads.length)*.85,.45*m); arr.forEach((s,j)=>{const a=m===1?base:base-span/2+(span*j)/(m-1); pos[s.id]={cx:cF(C+RS*Math.cos(a)),cy:cF(C+RS*Math.sin(a))};}); });
      const RL2=0.47,nl=loose.length||1; loose.forEach((s,i)=>{const a=(i/nl)*TAU-Math.PI/2+Math.PI/nl; pos[s.id]={cx:cF(C+RL2*Math.cos(a)),cy:cF(C+RL2*Math.sin(a))};}); }
    return pos;
  }
  function crEnsurePos(){
    if(!projectCast.relpos)projectCast.relpos={};
    const miss=projectCast.chars.filter(c=>!projectCast.relpos[c.id]||typeof projectCast.relpos[c.id].cx!=="number");
    if(miss.length){ const pos=crTidyLayout(projectCast.chars,projectCast.rels); projectCast.chars.forEach(c=>{ if(!projectCast.relpos[c.id]||typeof projectCast.relpos[c.id].cx!=="number") projectCast.relpos[c.id]=pos[c.id]||{cx:.5,cy:.5}; }); }
    projectCast.rels.forEach(r=>{ if(!CR_KEYS.includes(r.type))r.type="기타"; });
  }
  function renderRelMap(v){
    castCleanRels(); crEnsurePos();
    v.innerHTML='<div class="cr-wrap">'+
      '<div class="cr-toolbar">'+
        (projectCast.chars.length?'<button class="cr-tbtn" id="cr-tidy">⤢ 노드 정리</button>':'')+
        '<div class="cr-legend"><span class="cr-leg lead"><i class="ld"></i>주연</span>'+CR_KEYS.map(k=>'<span class="cr-leg"><i style="background:'+CR_TYPES[k]+'"></i>'+k+'</span>').join('')+'</div>'+
      '</div>'+
      '<div class="cr-board" id="cr-board">'+
        (projectCast.chars.length?'<div class="cr-hint2">카드 드래그로 배치 · ● 연결점으로 관계 잇기 · 휠 확대·축소 · 빈 곳 드래그로 이동</div>':'<div class="cr-empty2">캐릭터 생성에서 인물을 먼저 만들어 주세요.</div>')+
        '<div class="cr-vp" id="cr-vp"></div>'+
        '<div class="cr-zoom"><button data-crzoom="out">−</button><span class="zv" id="cr-zv">100%</span><button data-crzoom="in">＋</button><button data-crzoom="reset" title="맞춤">⤾</button></div>'+
      '</div>'+
    '</div>';
    const board=$("#cr-board"); if(!board)return;
    const r=board.getBoundingClientRect(); crDimW=Math.max(240,r.width); crDimH=Math.max(240,r.height);
    if(crRO)crRO.disconnect();
    crRO=new ResizeObserver(()=>{ const rr=board.getBoundingClientRect(); crDimW=Math.max(240,rr.width); crDimH=Math.max(240,rr.height); crRenderGraph(); });
    crRO.observe(board);
    crRenderGraph(); crApplyView(); crBindBoard(board);
  }
  function crRenderGraph(){
    const vp=$("#cr-vp"); if(!vp)return;
    vp.style.width=crDimW+"px"; vp.style.height=crDimH+"px";
    let paths="",labels="",nodes="";
    projectCast.rels.forEach(r=>{ const a=crById(r.from),b=crById(r.to); if(!a||!b)return;
      const pa=crCenter(a),pb=crCenter(b),mx=(pa.x+pb.x)/2,my=(pa.y+pb.y)/2,dx=pb.x-pa.x,dy=pb.y-pa.y,len=Math.hypot(dx,dy)||1;
      const cx=mx+(-dy/len)*26,cy=my+(dx/len)*26;
      paths+='<path data-credge="'+r.id+'" d="M '+pa.x+' '+pa.y+' Q '+cx+' '+cy+' '+pb.x+' '+pb.y+'" fill="none" stroke="'+crTypeColor(r.type)+'" stroke-width="2.5" stroke-linecap="round" opacity="0.85"/>';
      const lx=mx+(-dy/len)*13,ly=my+(dx/len)*13;
      labels+='<button class="cr-lbl" data-crlbl="'+r.id+'" style="left:'+lx+'px;top:'+ly+'px;border-color:'+crTypeColor(r.type)+';color:'+crTypeColor(r.type)+';">'+esc(r.label||r.type)+'</button>';
    });
    projectCast.chars.forEach(c=>{ const s=crNodeSize(c);
      nodes+='<div class="cr-node'+(c.role==="lead"?" lead":"")+(crLinkSrc===c.id?" src":"")+'" data-crnode="'+c.id+'" style="left:'+crNodeLeft(c)+'px;top:'+crNodeTop(c)+'px;width:'+s.w+'px;height:'+s.h+'px;">'+
        (c.role==="lead"?'<span class="cr-nbadge">★ 주연</span>':'')+
        '<span class="cr-navatar">'+charThumb(c)+'</span>'+
        '<div class="cr-nid"><div class="cr-nname">'+esc(c.name||"")+'</div><div class="cr-nrole">'+esc(crRoleLabel(c.role))+'</div></div>'+
        '<button class="cr-nx" data-crnx="'+c.id+'" title="삭제">✕</button>'+
        '<button class="cr-ndot" data-crdot="'+c.id+'" title="연결">●</button>'+
      '</div>';
    });
    vp.innerHTML='<svg class="cr-threads" id="cr-threads" width="'+crDimW+'" height="'+crDimH+'">'+paths+'</svg>'+labels+nodes;
    if(crEditRel)crRenderPop();
    crApplyHover();
  }
  function crRenderPop(){
    const vp=$("#cr-vp"); const r=projectCast.rels.find(x=>x.id===crEditRel); if(!vp||!r)return;
    const a=crById(r.from),b=crById(r.to); if(!a||!b)return;
    const pa=crCenter(a),pb=crCenter(b),mx=(pa.x+pb.x)/2,my=(pa.y+pb.y)/2;
    const pop=document.createElement("div"); pop.className="cr-pop"; pop.style.left=mx+"px"; pop.style.top=(my+16)+"px";
    pop.innerHTML='<div class="cr-pop-h"><span>'+esc(a.name)+' ↔ '+esc(b.name)+'</span><button data-crpop="close">✕</button></div>'+
      '<input data-crpop="label" value="'+esc(r.label||"")+'" placeholder="관계 설명 (예: 옛 연인)">'+
      '<div class="cr-pop-types">'+CR_KEYS.map(k=>'<button class="cr-pop-type" data-crtype="'+k+'" style="'+(r.type===k?'background:'+CR_TYPES[k]+';border-color:'+CR_TYPES[k]+';color:#1a1620;font-weight:700':'')+'">'+k+'</button>').join('')+'</div>'+
      '<button class="cr-pop-del" data-crpop="del">관계 삭제</button>';
    vp.appendChild(pop);
    const inp=pop.querySelector('[data-crpop="label"]'); if(inp){ inp.onmousedown=e=>e.stopPropagation(); inp.oninput=()=>{ r.label=inp.value; const l=vp.querySelector('[data-crlbl="'+r.id+'"]'); if(l)l.textContent=r.label||r.type; }; inp.onchange=()=>persistLocal(); }
  }
  function crApplyView(){ const vp=$("#cr-vp"); if(vp)vp.style.transform='translate('+crView.px+'px,'+crView.py+'px) scale('+crView.scale+')'; const zv=$("#cr-zv"); if(zv)zv.textContent=Math.round(crView.scale*100)+"%"; }
  function crApplyHover(){
    const vp=$("#cr-vp"); if(!vp)return;
    const rel=crHover?new Set([crHover]):null;
    if(rel)projectCast.rels.forEach(r=>{ if(r.from===crHover)rel.add(r.to); if(r.to===crHover)rel.add(r.from); });
    vp.querySelectorAll(".cr-node").forEach(n=>{ const id=n.dataset.crnode; n.classList.toggle("hover",crHover===id); n.classList.toggle("dim",!!rel&&!rel.has(id)); });
    vp.querySelectorAll("[data-credge]").forEach(p=>{ const r=projectCast.rels.find(x=>x.id===p.dataset.credge); if(!r)return; const touch=r.from===crHover||r.to===crHover, dim=rel&&!touch; p.setAttribute("stroke",dim?"#5d5870":crTypeColor(r.type)); p.setAttribute("stroke-width",touch?"3.5":"2.5"); p.setAttribute("opacity",dim?"0.18":(touch?"1":"0.85")); });
    vp.querySelectorAll(".cr-lbl").forEach(l=>{ const r=projectCast.rels.find(x=>x.id===l.dataset.crlbl); const touch=r&&(r.from===crHover||r.to===crHover); l.classList.toggle("dim",!!rel&&!touch); });
  }
  function crLayout(){ const vp=$("#cr-vp"); if(!vp)return; projectCast.chars.forEach(c=>{ const n=vp.querySelector('[data-crnode="'+c.id+'"]'); if(n){n.style.left=crNodeLeft(c)+"px"; n.style.top=crNodeTop(c)+"px";} }); crRedrawEdges(); }
  function crRedrawEdges(){
    const svg=$("#cr-threads"), vp=$("#cr-vp"); if(!svg||!vp)return; let paths="";
    projectCast.rels.forEach(r=>{ const a=crById(r.from),b=crById(r.to); if(!a||!b)return;
      const pa=crCenter(a),pb=crCenter(b),mx=(pa.x+pb.x)/2,my=(pa.y+pb.y)/2,dx=pb.x-pa.x,dy=pb.y-pa.y,len=Math.hypot(dx,dy)||1;
      const cx=mx+(-dy/len)*26,cy=my+(dx/len)*26;
      paths+='<path data-credge="'+r.id+'" d="M '+pa.x+' '+pa.y+' Q '+cx+' '+cy+' '+pb.x+' '+pb.y+'" fill="none" stroke="'+crTypeColor(r.type)+'" stroke-width="2.5" stroke-linecap="round" opacity="0.85"/>';
      const l=vp.querySelector('[data-crlbl="'+r.id+'"]'); if(l){ l.style.left=(mx+(-dy/len)*13)+"px"; l.style.top=(my+(dx/len)*13)+"px"; }
    });
    svg.innerHTML=paths; crApplyHover();
  }
  function crToWorld(board,cx,cy){ const r=board.getBoundingClientRect(); return {x:(cx-r.left-crView.px)/crView.scale, y:(cy-r.top-crView.py)/crView.scale}; }
  function crZoomAt(board,px,py,factor){ const s=crView.scale, ns=crClamp(s*factor,0.4,2.6), wx=(px-crView.px)/s, wy=(py-crView.py)/s; crView.px=px-wx*ns; crView.py=py-wy*ns; crView.scale=ns; crApplyView(); }
  function crConnect(id){
    if(!crLinkSrc){ crLinkSrc=id; crRenderGraph(); return; }
    if(crLinkSrc===id){ crLinkSrc=null; crRenderGraph(); return; }
    const rel={id:nid("rel"),from:crLinkSrc,to:id,label:"",type:"기타"}; projectCast.rels.push(rel); crLinkSrc=null; crEditRel=rel.id; persistLocal(); crRenderGraph();
  }
  function crBindBoard(board){
    board.onwheel=e=>{ e.preventDefault(); const r=board.getBoundingClientRect(); crZoomAt(board,e.clientX-r.left,e.clientY-r.top,e.deltaY<0?1.12:1/1.12); };
    board.onmousedown=e=>{
      if(e.target.closest("[data-crnx]")){ const id=e.target.closest("[data-crnx]").dataset.crnx; projectCast.chars=projectCast.chars.filter(c=>c.id!==id); projectCast.rels=projectCast.rels.filter(r=>r.from!==id&&r.to!==id); delete projectCast.relpos[id]; persistLocal(); renderTree(); crRenderGraph(); return; }
      if(e.target.closest("[data-crdot]")){ e.stopPropagation(); crConnect(e.target.closest("[data-crdot]").dataset.crdot); return; }
      if(e.target.closest("[data-crlbl]")){ e.stopPropagation(); crEditRel=e.target.closest("[data-crlbl]").dataset.crlbl; crRenderGraph(); return; }
      if(e.target.closest(".cr-pop")){ e.stopPropagation();
        const t=e.target.closest("[data-crtype]"); if(t){ const r=projectCast.rels.find(x=>x.id===crEditRel); if(r){r.type=t.dataset.crtype; persistLocal(); crRenderGraph();} return; }
        const act=e.target.closest("[data-crpop]"); if(act){ if(act.dataset.crpop==="close"){crEditRel=null;crRenderGraph();} else if(act.dataset.crpop==="del"){ projectCast.rels=projectCast.rels.filter(r=>r.id!==crEditRel); crEditRel=null; persistLocal(); crRenderGraph(); } return; }
        return;
      }
      const nd=e.target.closest("[data-crnode]");
      if(nd){ e.preventDefault(); const id=nd.dataset.crnode; if(crLinkSrc){ crConnect(id); return; } crHover=id; crApplyHover(); const w=crToWorld(board,e.clientX,e.clientY), ctr=crCenter(crById(id)); crNodeDrag={id,offX:w.x-ctr.x,offY:w.y-ctr.y,moved:false}; document.body.style.userSelect="none"; return; }
      if(crEditRel){ crEditRel=null; crRenderGraph(); }
      if(crLinkSrc){ crLinkSrc=null; crRenderGraph(); return; }
      crPan={sx:e.clientX,sy:e.clientY,px:crView.px,py:crView.py}; board.classList.add("panning");
    };
    board.onmouseover=e=>{ const nd=e.target.closest("[data-crnode]"); if(nd&&!crNodeDrag&&!crPan&&crHover!==nd.dataset.crnode){ crHover=nd.dataset.crnode; crApplyHover(); } };
    board.onmouseout=e=>{ const nd=e.target.closest("[data-crnode]"); if(nd&&!crNodeDrag){ const to=e.relatedTarget; if(!to||!to.closest||!to.closest('[data-crnode="'+nd.dataset.crnode+'"]')){ if(crHover===nd.dataset.crnode){crHover=null;crApplyHover();} } } };
    const tidy=$("#cr-tidy"); if(tidy)tidy.onclick=()=>{ const pos=crTidyLayout(projectCast.chars,projectCast.rels); projectCast.chars.forEach(c=>projectCast.relpos[c.id]=pos[c.id]||{cx:.5,cy:.5}); crView={scale:1,px:0,py:0}; persistLocal(); crRenderGraph(); crApplyView(); };
    board.querySelectorAll("[data-crzoom]").forEach(b=>b.onclick=()=>{ const r=board.getBoundingClientRect(),d=b.dataset.crzoom; if(d==="reset"){crView={scale:1,px:0,py:0};crApplyView();} else crZoomAt(board,r.width/2,r.height/2,d==="in"?1.15:1/1.15); });
  }
  window.addEventListener("mousemove",e=>{
    const board=$("#cr-board");
    if(crPan&&board){ crView.px=crPan.px+(e.clientX-crPan.sx); crView.py=crPan.py+(e.clientY-crPan.sy); crApplyView(); return; }
    if(crNodeDrag&&board){ const c=crById(crNodeDrag.id); if(!c)return; const w=crToWorld(board,e.clientX,e.clientY),s=crNodeSize(c); const cx=crClamp(w.x-crNodeDrag.offX,s.w/2,crDimW-s.w/2),cy=crClamp(w.y-crNodeDrag.offY,s.h/2,crDimH-s.h/2); projectCast.relpos[crNodeDrag.id]={cx:cx/crDimW,cy:cy/crDimH}; crNodeDrag.moved=true; crLayout(); }
  });
  window.addEventListener("mouseup",()=>{ const board=$("#cr-board"); if(crPan){crPan=null; if(board)board.classList.remove("panning");} if(crNodeDrag){ if(crNodeDrag.moved)persistLocal(); crNodeDrag=null; document.body.style.userSelect=""; } });
  { const close=$("#cst-close"); if(close)close.addEventListener("click",closeCastPage);
    const tabs=$("#castpage"); if(tabs)tabs.addEventListener("click",e=>{ const t=e.target.closest("[data-castview]"); if(t){openCastPage(t.dataset.castview);} });
    const view=$("#cst-view");
    if(view){
      view.addEventListener("click",e=>{
        if(e.target.closest("#cg-send")){castGenerate();return;}
        const del=e.target.closest("[data-cdel]"); if(del){ const i=projectCast.chars.findIndex(c=>c.id===del.dataset.cdel); if(i>=0){projectCast.chars.splice(i,1); persistLocal(); renderCasting(view); renderTree();} return; }
      });
      view.addEventListener("change",e=>{ const r=e.target.closest("[data-crole]"); if(r){ const c=projectCast.chars.find(x=>x.id===r.dataset.crole); if(c){c.role=r.value; persistLocal();} return;} if(e.target.closest("[data-cname]"))persistLocal(); });
      view.addEventListener("input",e=>{ const n=e.target.closest("[data-cname]"); if(n){ const c=projectCast.chars.find(x=>x.id===n.dataset.cname); if(c){c.name=n.value;} } });
      view.addEventListener("keydown",e=>{ if(e.target.id==="cg-prompt"&&e.key==="Enter"&&!e.shiftKey){ e.preventDefault(); castGenerate(); } });
    }
  }

  /* ===== 장소 워크스페이스 (생성 · 보드) ===== */
  let locView="gen", locLastPrompt="";
  function genLocScene(prompt,seed){
    const s=seed>>>0, hue=s%360, hue2=(hue+30)%360;
    const sky="hsl("+hue+",24%,"+(16+s%10)+"%)", far="hsl("+hue2+",22%,"+(20+(s>>3)%10)+"%)", near="hsl("+hue+",26%,"+(13+(s>>5)%8)+"%)";
    const glow="hsl("+hue2+",42%,62%)"; const gx=30+(s>>7)%90, gy=34+(s>>9)%26;
    const m1=46+(s>>4)%40, m2=40+(s>>6)%50;
    return '<svg viewBox="0 0 200 150" xmlns="http://www.w3.org/2000/svg"><rect width="200" height="150" fill="'+sky+'"/>'+
      '<circle cx="'+gx+'" cy="'+gy+'" r="11" fill="'+glow+'" opacity=".55"/>'+
      '<path d="M0 96 L'+m1+' '+(58+(s>>8)%14)+' L'+(m1+52)+' 96 Z" fill="'+far+'"/>'+
      '<path d="M'+(200-m2-60)+' 96 L'+(200-m2)+' '+(52+(s>>10)%18)+' L200 96 L200 96 Z" fill="'+far+'" opacity=".85"/>'+
      '<rect y="96" width="200" height="54" fill="'+near+'"/>'+
      '<rect x="'+(20+(s>>11)%60)+'" y="72" width="14" height="24" fill="'+near+'" opacity=".9"/>'+
      '<rect x="'+(120+(s>>12)%50)+'" y="66" width="18" height="30" fill="'+far+'" opacity=".9"/></svg>';
  }
  function openLocPage(view){
    locView=view||"gen";
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#charpage")&&$("#charpage").classList.contains("show"))closeCharPage();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    document.querySelectorAll("#locpage .cst-tab").forEach(b=>b.classList.toggle("on",b.dataset.locview===locView));
    $("#locpage").classList.add("show");
    locReposition();
    renderLocView();
  }
  function closeLocPage(){ $("#locpage").classList.remove("show"); $("#locpage").style.left=""; }
  function locReposition(){
    const lp=$("#locpage"); if(!lp)return;
    if(!lp.classList.contains("show")){lp.style.left="";return;}
    const tree=$("#p-tree"); if(!tree){lp.style.left="0px";return;}
    lp.style.left=Math.max(0,Math.round(tree.getBoundingClientRect().right)+8)+"px";
  }
  function locThumb(l){ return l.img?'<img src="'+l.img+'" alt="">':(l.svg||''); }
  function renderLocView(){
    const v=$("#loc-view"); if(!v)return;
    if(locView==="gen")renderLocGen(v); else renderLocBoard(v);
  }
  function renderLocGen(v){
    const ls=projectLocs.locs;
    const feed = ls.length
      ? '<div class="cg-grid">'+ls.slice().reverse().map(l=>(
          '<div class="cg-card">'+
            '<div class="cg-img" style="aspect-ratio:4/3;">'+locThumb(l)+'</div>'+
            '<div class="cg-cbody">'+
              '<input class="cg-name" data-lname="'+l.id+'" value="'+esc(l.name||"")+'">'+
              '<div class="cg-cprompt">'+esc(l.prompt||"")+'</div>'+
              '<div class="cg-cfoot"><select class="cg-role" data-lrole="'+l.id+'">'+
                '<option value="none"'+(l.role==="none"?" selected":"")+'>미배정</option>'+
                '<option value="main"'+(l.role==="main"?" selected":"")+'>주요 장소</option>'+
                '<option value="sub"'+(l.role==="sub"?" selected":"")+'>보조 장소</option>'+
              '</select><button class="cg-x" data-ldel="'+l.id+'"><svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 7h16M9 7V5h6v2M7 7l1 12h8l1-12"/></svg></button></div>'+
            '</div>'+
          '</div>')).join('')+'</div>'
      : '<div class="cg-empty">아직 생성한 장소가 없어요.<br>아래 입력창에 공간을 묘사하고 생성해 보세요.</div>';
    v.innerHTML=
      '<div class="cg-feed" id="lg-feed">'+feed+'</div>'+
      '<div class="cg-promptbar"><div class="cg-promptinner">'+
        '<textarea id="lg-prompt" rows="1" placeholder="공간을 묘사하세요. 예: 낡은 골목 끝 술집, 노란 백열등, 젖은 아스팔트, 밤">'+esc(locLastPrompt)+'</textarea>'+
        '<button class="cg-send" id="lg-send"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg> 생성</button>'+
      '</div><div class="cg-hint">같은 프롬프트로 계속 생성하면 매번 다른 장소가 만들어져요 · Enter로 생성</div></div>';
  }
  function locGenerate(){
    const ta=$("#lg-prompt"); const prompt=(ta?ta.value:"").trim(); if(!prompt){ if(ta)ta.focus(); return; }
    locLastPrompt=prompt;
    showBusy("장소를 생성하는 중입니다…");
    setTimeout(()=>{
      const seed=hashStr(prompt+"|"+Date.now()+"|"+Math.random());
      projectLocs.locs.push({id:nid("locx"),name:"장소 "+(projectLocs.locs.length+1),role:"none",prompt:prompt,svg:genLocScene(prompt,seed)});
      persistLocal(); renderLocGen($("#loc-view"));
      const f=$("#lg-feed"); if(f)f.scrollTop=0;
      const t=$("#lg-prompt"); if(t)t.focus();
      hideBusy(); toast("장소를 생성했습니다.");
    },600);
  }
  function renderLocBoard(v){
    const byRole=r=>projectLocs.locs.filter(l=>l.role===r);
    const sec=(title,role,list)=>
      '<div class="cb-sec"><div class="cb-sec-h"><span class="cb-sec-t">'+title+'</span><span class="cb-sec-c">'+list.length+'</span></div>'+
      (list.length
        ? '<div class="cb-grid" data-ldropzone="'+role+'">'+list.map(l=>
            '<div class="cb-card" draggable="true" data-lbcard="'+l.id+'"><div class="cb-cimg" style="aspect-ratio:4/3;">'+locThumb(l)+'</div><div class="cb-cname">'+esc(l.name||"")+'</div></div>').join('')+'</div>'
        : '<div class="cb-grid" data-ldropzone="'+role+'"><div class="cb-drop">여기로 드래그해 '+title+'로 지정</div></div>')+'</div>';
    v.innerHTML='<div class="cb-wrap"><div class="cb-inner">'+
      sec("주요 장소","main",byRole("main"))+
      sec("보조 장소","sub",byRole("sub"))+
      sec("미배정","none",byRole("none"))+
      '</div></div>';
    v.querySelectorAll("[data-lbcard]").forEach(card=>{
      card.addEventListener("dragstart",e=>{ e.dataTransfer.setData("text/plain",card.dataset.lbcard); card.classList.add("dragging"); });
      card.addEventListener("dragend",()=>card.classList.remove("dragging"));
    });
    v.querySelectorAll("[data-ldropzone]").forEach(z=>{
      z.addEventListener("dragover",e=>e.preventDefault());
      z.addEventListener("drop",e=>{ e.preventDefault(); const id=e.dataTransfer.getData("text/plain"); const l=projectLocs.locs.find(x=>x.id===id); if(l){ l.role=z.dataset.ldropzone; persistLocal(); renderLocBoard(v); } });
    });
  }
  { const close=$("#loc-close"); if(close)close.addEventListener("click",closeLocPage);
    const page=$("#locpage"); if(page)page.addEventListener("click",e=>{ const t=e.target.closest("[data-locview]"); if(t){openLocPage(t.dataset.locview);} });
    const view=$("#loc-view");
    if(view){
      view.addEventListener("click",e=>{
        if(e.target.closest("#lg-send")){locGenerate();return;}
        const del=e.target.closest("[data-ldel]"); if(del){ const i=projectLocs.locs.findIndex(l=>l.id===del.dataset.ldel); if(i>=0){projectLocs.locs.splice(i,1); persistLocal(); renderLocGen(view); renderTree();} return; }
      });
      view.addEventListener("change",e=>{ const r=e.target.closest("[data-lrole]"); if(r){ const l=projectLocs.locs.find(x=>x.id===r.dataset.lrole); if(l){l.role=r.value; persistLocal();} return;} if(e.target.closest("[data-lname]"))persistLocal(); });
      view.addEventListener("input",e=>{ const n=e.target.closest("[data-lname]"); if(n){ const l=projectLocs.locs.find(x=>x.id===n.dataset.lname); if(l){l.name=n.value;} } });
      view.addEventListener("keydown",e=>{ if(e.target.id==="lg-prompt"&&e.key==="Enter"&&!e.shiftKey){ e.preventDefault(); locGenerate(); } });
    }
  }

  /* ===== 샷 편집 팝업 ===== */

  let sseIdx=-1, ssePromptMode="auto";
  function buildShotPrompt(c,sc){
    const parts=[];
    const desc=(c.description||"").trim(); if(desc)parts.push(desc);
    const cine=[];
    if((c.shot||"").trim())cine.push("샷 "+c.shot.trim());
    if((c.camera||"").trim())cine.push("카메라 "+c.camera.trim());
    if(cine.length)parts.push(cine.join(" · "));
    const look=(sc&&sc.look||"").trim(); if(look)parts.push("룩: "+look);
    const dlg=(c.dialogue||"").trim(); if(dlg)parts.push('대사: "'+dlg+'"');
    return parts.join("\n");
  }
  function sseCtx(){ const c=swCutArr()[sseIdx]; const a=active(); const sc=a&&a.scenes.find(x=>x.id===swSceneId); return {c,sc}; }
  function sseRenderPrompt(){
    const box=$("#sse-prompt"); if(!box)return;
    const {c,sc}=sseCtx(); if(!c)return;
    document.querySelectorAll("#sse-prompt-sec .sse-mode").forEach(b=>b.classList.toggle("on",b.dataset.ssemode===ssePromptMode));
    const note=$("#sse-prompt-note");
    if(ssePromptMode==="auto"){
      box.value=buildShotPrompt(c,sc);
      box.setAttribute("readonly","");
      if(note)note.textContent="의도(설명·샷·카메라·룩·장면 룩)를 바탕으로 자동 조립된 프롬프트입니다. 직접 편집으로 전환하면 수정할 수 있어요.";
    } else {
      if(!box.value.trim()) box.value=(c.prompt&&c.prompt.trim())?c.prompt:buildShotPrompt(c,sc);
      box.removeAttribute("readonly");
      if(note)note.textContent="이 프롬프트가 그대로 생성에 사용됩니다. 의도 필드를 바꿔도 자동으로 덮어쓰지 않아요.";
    }
  }
  function sseSetMode(m){
    ssePromptMode=(m==="manual")?"manual":"auto";
    if(ssePromptMode==="manual"){ const {c,sc}=sseCtx(); const box=$("#sse-prompt"); if(box&&!box.value.trim())box.value=buildShotPrompt(c,sc); }
    sseRenderPrompt();
    if(ssePromptMode==="manual"){ const box=$("#sse-prompt"); if(box)requestAnimationFrame(()=>box.focus()); }
  }
  function camDiagram(text){
    const t=(text||"").toLowerCase();
    const has=(...ks)=>ks.some(k=>t.includes(k));
    const L=has("좌","왼","left","l ")||/\bl\b/.test(t);
    const DN=has("다운","아래","down","하강");
    let kind="static", label="고정 (정적 샷)";
    if(!t.trim()){ kind="static"; label="카메라 무빙 없음"; }
    else if(has("고정","정지","static","fixed","lock","락")){ kind="static"; label="고정 (정적 샷)"; }
    else if(has("줌","zoom")){ kind=has("아웃","out","백")?"zoomout":"zoomin"; label=kind==="zoomin"?"줌 인":"줌 아웃"; }
    else if(has("돌리","dolly","트래킹","tracking","트랙","전진","후진","push","pull")){ kind=has("백","아웃","out","뒤","후진","pull","후퇴")?"back":"forward"; label=kind==="forward"?"트래킹 / 돌리 인":"트래킹 / 돌리 백"; }
    else if(has("트럭","truck","횡이동","횡")){ kind=L?"truckL":"truckR"; label="트럭 ("+(L?"좌":"우")+")"; }
    else if(has("팬","pan")){ kind=L?"panL":"panR"; label="팬 ("+(L?"좌":"우")+")"; }
    else if(has("틸트","tilt")){ kind=DN?"tiltD":"tiltU"; label="틸트 ("+(DN?"다운":"업")+")"; }
    else if(has("오빗","궤도","orbit","arc","아크","선회","회전","돌며")){ kind="orbit"; label="오빗 / 선회"; }
    else if(has("크레인","crane","붐","boom","지미집","jib")){ kind=DN?"craneD":"craneU"; label="크레인 ("+(DN?"다운":"업")+")"; }
    else if(has("핸드헬드","handheld","hand","흔들","쉐이크","shake")){ kind="handheld"; label="핸드헬드"; }
    else { kind="forward"; label=text; }
    // base scene
    const subj='<g><ellipse cx="110" cy="52" rx="26" ry="9" fill="rgba(255,255,255,.05)"/>'+
      '<circle cx="110" cy="40" r="8" fill="none" stroke="#8a8a8a" stroke-width="2"/>'+
      '<path d="M99 60c0-8 5-12 11-12s11 4 11 12" fill="none" stroke="#8a8a8a" stroke-width="2"/></g>';
    const fov='<path d="M110 116 L86 66 L134 66 Z" fill="rgba(255,255,255,.045)" stroke="#3a3a3a" stroke-width="1"/>';
    const cam='<g><rect x="100" y="112" width="20" height="13" rx="2.5" fill="#242424" stroke="#9a9a9a" stroke-width="1.6"/>'+
      '<path d="M120 115 l7 -3 v11 l-7 -3 z" fill="#242424" stroke="#9a9a9a" stroke-width="1.6"/>'+
      '<circle cx="108" cy="118.5" r="2.4" fill="#0e0e0e" stroke="#9a9a9a" stroke-width="1.2"/></g>';
    const AR="#f2f2f2";
    let mv="";
    const arrow=(x1,y1,x2,y2,dash)=>'<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+AR+'" stroke-width="2.4" stroke-linecap="round" marker-end="url(#ah)"'+(dash?' stroke-dasharray="5 4"':'')+'/>';
    if(kind==="forward") mv=arrow(110,110,110,74);
    else if(kind==="back") mv=arrow(110,74,110,110);
    else if(kind==="truckR") mv=arrow(84,131,150,131);
    else if(kind==="truckL") mv=arrow(150,131,84,131);
    else if(kind==="panR") mv='<path d="M96 128 a24 24 0 0 1 34 6" fill="none" stroke="'+AR+'" stroke-width="2.4" marker-end="url(#ah)"/>';
    else if(kind==="panL") mv='<path d="M124 128 a24 24 0 0 0 -34 6" fill="none" stroke="'+AR+'" stroke-width="2.4" marker-end="url(#ah)"/>';
    else if(kind==="orbit") mv='<ellipse cx="110" cy="60" rx="52" ry="20" fill="none" stroke="'+AR+'" stroke-width="2.2" stroke-dasharray="6 5"/><path d="M60 66 a52 20 0 0 0 10 10" fill="none" stroke="'+AR+'" stroke-width="2.4" marker-end="url(#ah)"/>';
    else if(kind==="zoomin") mv=arrow(110,108,110,80,true)+'<text x="150" y="100" fill="'+AR+'" font-size="10" font-weight="700">↔ FOV</text>';
    else if(kind==="zoomout") mv=arrow(110,80,110,108,true);
    else if(kind==="tiltU") mv='<path d="M150 78 a26 26 0 0 1 0 -34" fill="none" stroke="'+AR+'" stroke-width="2.4" marker-end="url(#ah)"/>';
    else if(kind==="tiltD") mv='<path d="M150 44 a26 26 0 0 1 0 34" fill="none" stroke="'+AR+'" stroke-width="2.4" marker-end="url(#ah)"/>';
    else if(kind==="craneU") mv=arrow(150,120,150,60)+'<line x1="140" y1="120" x2="160" y2="120" stroke="#6a6a6a" stroke-width="1.5"/>';
    else if(kind==="craneD") mv=arrow(150,60,150,120)+'<line x1="140" y1="60" x2="160" y2="60" stroke="#6a6a6a" stroke-width="1.5"/>';
    else if(kind==="handheld") mv='<path d="M96 130 q6 -7 12 0 q6 7 12 0 q6 -7 12 0" fill="none" stroke="'+AR+'" stroke-width="2.2" stroke-linecap="round"/>';
    else if(kind==="static") mv='<circle cx="110" cy="131" r="9" fill="none" stroke="#6a6a6a" stroke-width="2"/><path d="M106 131 h8 M110 127 v8" stroke="#6a6a6a" stroke-width="2" stroke-linecap="round"/>';
    return '<svg viewBox="0 0 220 150" xmlns="http://www.w3.org/2000/svg">'+
      '<defs><marker id="ah" markerWidth="8" markerHeight="8" refX="5" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="'+AR+'"/></marker></defs>'+
      '<rect x="18" y="90" width="184" height="44" rx="6" fill="none" stroke="#232323" stroke-width="1"/>'+
      fov+subj+cam+mv+'</svg>';
  }
  function renderCamDiagram(){
    const el=$("#sse-cam"); if(!el)return;
    const val=$("#sse-camera")?$("#sse-camera").value:"";
    const t=(val||"").trim();
    const label = t ? t : "카메라 무빙 없음";
    el.innerHTML=camDiagram(val)+'<div class="cam-cap">'+esc(label)+'</div>';
  }
  function sseRenderPreview(){
    const c=swCutArr()[sseIdx]; const imgEl=$("#sse-img"), pager=$("#sse-pager"); if(!c||!imgEl)return;
    const st=ensureCutPipe(c)[swStage], total=st.versions.length, cur=sbCurVer(sseIdx);
    imgEl.innerHTML = cur? cur.svg : '<div class="sse-empty">'+stageLabel(swStage)+' 미생성</div>';
    if(total>1){ let vi=(typeof st._view==="number")?st._view:total-1; vi=Math.max(0,Math.min(vi,total-1));
      pager.innerHTML='<button data-ssepg="-1">←</button><span>'+(vi+1)+' / '+total+'</span><button data-ssepg="1">→</button>';
      pager.style.display="flex";
    } else { pager.innerHTML=""; pager.style.display="none"; }
  }
  function openSbShot(i){
    const c=swCutArr()[i]; if(!c)return;
    sseIdx=i;
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId);
    $("#sse-scenehead").textContent = sc ? ("S#"+sc.number+" · "+stripSlug(sc.title)+"    ·    Shot. "+String(c.number).padStart(2,"0")) : ("Shot. "+String(c.number).padStart(2,"0"));
    $("#sse-desc").value=c.description||"";
    $("#sse-shot").value=c.shot||"";
    $("#sse-camera").value=c.camera||"";
    $("#sse-dur").value=(c.duration!=null?c.duration:"");
    $("#sse-dialogue").value=c.dialogue||"";
    $("#sse-notes").value=c.notes||"";
    sseRenderPreview();
    renderCamDiagram();
    ssePromptMode=(c.promptMode==="manual")?"manual":"auto";
    const pb=$("#sse-prompt"); if(pb)pb.value=(ssePromptMode==="manual"&&c.prompt)?c.prompt:"";
    const psec=$("#sse-prompt-sec"); if(psec)psec.classList.remove("collapsed");
    sseRenderPrompt();
    $("#sbshotedit").classList.add("show");
    requestAnimationFrame(()=>{const d=$("#sse-desc"); if(d)d.focus();});
  }
  function closeSbShot(){ $("#sbshotedit").classList.remove("show"); sseIdx=-1; }
  function sseSave(){
    const {c,sc}=sseCtx(); if(!c){closeSbShot();return;}
    c.description=$("#sse-desc").value.trim();
    c.shot=$("#sse-shot").value.trim();
    c.camera=$("#sse-camera").value.trim();
    const d=parseInt($("#sse-dur").value,10); c.duration=isNaN(d)?c.duration:d;
    c.dialogue=$("#sse-dialogue").value.trim();
    c.notes=$("#sse-notes").value.trim();
    c.promptMode=ssePromptMode;
    c.prompt=(ssePromptMode==="manual") ? $("#sse-prompt").value.trim() : buildShotPrompt(c,sc);
    persistLocal(); renderSBBoard(); if(typeof renderCuts==="function")renderCuts();
    closeSbShot(); toast("샷을 저장했습니다.");
  }
  { const x=$("#sse-x"); if(x)x.addEventListener("click",closeSbShot);
    const sv=$("#sse-save"); if(sv)sv.addEventListener("click",sseSave);
    const rt=$("#sse-retry"); if(rt)rt.addEventListener("click",()=>{ const i=sseIdx; closeSbShot(); if(i>=0)sbGen(i); });
    const bg=$("#sbshotedit"); if(bg)bg.addEventListener("mousedown",e=>{ if(e.target===bg)closeSbShot(); });
    const pg=$("#sse-pager"); if(pg)pg.addEventListener("click",e=>{ const b=e.target.closest("[data-ssepg]"); if(!b)return; sbPage(sseIdx,+b.dataset.ssepg); sseRenderPreview(); });
    const cam=$("#sse-camera"); if(cam)cam.addEventListener("input",renderCamDiagram);
    const modeBar=$("#sse-prompt-sec"); if(modeBar)modeBar.addEventListener("click",e=>{ const m=e.target.closest("[data-ssemode]"); if(m){sseSetMode(m.dataset.ssemode);} });
    const ptog=$("#sse-prompt-toggle"); if(ptog)ptog.addEventListener("click",()=>{ const s=$("#sse-prompt-sec"); if(s){const col=s.classList.toggle("collapsed"); ptog.setAttribute("aria-expanded",col?"false":"true");} });
    ["sse-desc","sse-shot","sse-camera","sse-dialogue"].forEach(id=>{ const el=$("#"+id); if(el)el.addEventListener("input",()=>{ if(ssePromptMode==="auto")sseRenderPrompt(); }); });
  }
  function sbPage(i,dir){
    const c=swCutArr()[i]; if(!c)return; const st=ensureCutPipe(c)[swStage]; if(!st.versions.length)return;
    let vi=(typeof st._view==="number")?st._view:st.versions.length-1;
    vi=(vi+dir+st.versions.length)%st.versions.length; st._view=vi; renderSBBoard();
  }
  function sbLock(i){
    const c=swCutArr()[i]; if(!c)return; const st=ensureCutPipe(c)[swStage]; const cur=sbCurVer(i);
    if(!cur){toast("먼저 생성하세요.",true);return;}
    st.lockedId=(st.lockedId===cur.id)?null:cur.id; persistLocal(); renderSBBoard(); renderSWStepper();
    toast(st.lockedId?(stageLabel(swStage)+" 확정 — 다음 단계의 기준이 됩니다."):"확정을 해제했습니다.");
  }
  function finishSbEdit(){
    if(sbEditIdx===-1)return;
    const i=sbEditIdx; sbEditIdx=-1;
    const card=$("#sb-grid")&&$("#sb-grid").querySelector('[data-i="'+i+'"]'); if(!card)return;
    const d=card.querySelector("[data-desc]");
    if(d){
      const cuts=swCutArr(); if(cuts[i]){cuts[i].description=d.textContent.trim(); persistLocal();}
      d.removeAttribute("contenteditable"); d.classList.remove("editing");
      if(d._sbBlur){d.removeEventListener("blur",d._sbBlur); d._sbBlur=null;}
    }
    const btn=card.querySelector('[data-act="edit"]');
    if(btn){btn.textContent="편집"; btn.classList.remove("on");}
  }
  function sbEdit(i){
    if(sbEditIdx===i){ finishSbEdit(); return; }
    if(sbEditIdx!==-1) finishSbEdit();
    const card=$("#sb-grid").querySelector('[data-i="'+i+'"]'); if(!card)return;
    const d=card.querySelector("[data-desc]"); if(!d)return;
    sbEditIdx=i;
    d.setAttribute("contenteditable","true"); d.classList.add("editing"); d.focus();
    const r=document.createRange(); r.selectNodeContents(d); const s=window.getSelection(); s.removeAllRanges(); s.addRange(r);
    const btn=card.querySelector('[data-act="edit"]'); if(btn){btn.textContent="완료"; btn.classList.add("on");}
    const onBlur=()=>{ if(sbEditIdx===i) finishSbEdit(); };
    d._sbBlur=onBlur; d.addEventListener("blur",onBlur);
  }
  async function sbGen(i){
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId), cuts=(a&&a.cutsByScene[swSceneId])||[];
    const cut=cuts[i]; if(!cut||!sc)return;
    const pipe=ensureCutPipe(cut);
    if(swStage==="image"&&!pipe.storyboard.lockedId){toast("먼저 스토리보드를 생성하고 ✓ 로 확정하세요.",true);return;}
    if(swStage==="video"&&!pipe.image.lockedId){toast("먼저 이미지를 생성하고 ✓ 로 확정하세요.",true);return;}
    const prompt=(cut.prompt||cut.description||"").trim();
    if(!prompt){toast("컷 설명이 비어 있습니다. ‘편집’으로 내용을 채워주세요.",true);return;}
    const card=$("#sb-grid").querySelector('[data-i="'+i+'"]');
    const gb=card&&card.querySelector('[data-act="gen"]'); const old=gb?gb.textContent:"";
    if(gb){gb.disabled=true;gb.textContent="생성 중…";}
    showBusy("C"+String(cut.number).padStart(2,"0")+" · "+stageLabel(swStage)+" 생성하는 중입니다…");
    try{
      const sys=SW_STAGE_SYS[swStage];
      const look=(sc.look||"").trim();
      const lookTxt=look?("\n공통 비주얼 룩(장면 전 컷 동일): "+look):"";
      const refBlock=sceneRefBlock(sc);
      let baseTxt="";
      if(swStage==="image"){const b=lockedVer(pipe,"storyboard"); if(b&&b.prompt)baseTxt="\n기준 스토리보드(구도 유지): "+b.prompt;}
      if(swStage==="video"){const b=lockedVer(pipe,"image"); if(b&&b.prompt)baseTxt="\n기준 스틸(이 프레임에서 시작): "+b.prompt;}
      const artistTxt=(swStage==="storyboard")?sbArtistBlock():"";
      const raw=await callClaude("장면: "+sc.title+refBlock+lookTxt+crewBlock()+artistTxt+baseTxt+"\n컷 C"+String(cut.number).padStart(2,"0")+" 프롬프트: "+prompt, sys);
      const svg=extractSVG(raw);
      if(!svg){toast("생성에 실패했습니다. 다시 시도하세요.",true);return;}
      const ver={id:"v"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),svg,prompt,ts:Date.now()};
      pipe[swStage].versions.push(ver); pipe[swStage]._view=pipe[swStage].versions.length-1;
      if(!pipe[swStage].lockedId)pipe[swStage].lockedId=ver.id;
      persistLocal(); renderSBBoard(); renderSWStepper();
      toast(stageLabel(swStage)+" 결과를 생성했습니다.");
    }catch(e){toast("생성 실패: "+e.message,true);}
    finally{ if(gb){gb.disabled=false;gb.textContent=old;} hideBusy(); }
  }
  { const ob=$("#sb-look"); if(ob)ob.addEventListener("click",()=>{ const a=active(),sc=a&&a.scenes.find(x=>x.id===swSceneId); const lk=$("#sw-look"); if(lk)lk.value=(sc&&sc.look)||""; $("#sblook").classList.add("show"); });
    const cc=$("#sblook-cancel"); if(cc)cc.addEventListener("click",()=>$("#sblook").classList.remove("show"));
    const sv=$("#sblook-save"); if(sv)sv.addEventListener("click",()=>{ const a=active(),sc=a&&a.scenes.find(x=>x.id===swSceneId); const lk=$("#sw-look"); if(sc&&lk){sc.look=lk.value.trim(); persistLocal();} $("#sblook").classList.remove("show"); toast("장면 룩을 저장했습니다. 이후 생성에 반영됩니다."); });
    const md=$("#sblook"); if(md)md.addEventListener("mousedown",e=>{if(e.target===md)md.classList.remove("show");});
  }
  { const vt=$("#sb-viewtoggle"); if(vt)vt.querySelectorAll("[data-sbview]").forEach(b=>b.addEventListener("click",()=>{
      sbView=b.dataset.sbview;
      vt.querySelectorAll("[data-sbview]").forEach(x=>x.classList.toggle("on",x.dataset.sbview===sbView));
      renderSBBoard();
    })); }
  function sampleGallery(){
    const sets=[
      {a:"#2b3a57",b:"#0d1626",t:"교실 창가",sun:1},
      {a:"#5a4026",b:"#1d130a",t:"골목 노을",sun:1},
      {a:"#2f5040",b:"#0e1f17",t:"놀이터",sun:0},
      {a:"#532f3c",b:"#1c0e15",t:"신애 클로즈업",sun:0},
      {a:"#3a2f55",b:"#140e24",t:"버스 안",sun:0},
      {a:"#554a26",b:"#1d190a",t:"문방구",sun:1},
      {a:"#26455a",b:"#0a181f",t:"비 오는 거리",sun:0},
      {a:"#42532a",b:"#161d0b",t:"운동장",sun:1},
      {a:"#5a2a2a",b:"#1d0a0a",t:"정우 뒷모습",sun:0},
      {a:"#2a2a35",b:"#0b0b11",t:"밤 골목",sun:0},
      {a:"#1f3a4a",b:"#0a161d",t:"눈 내리는 창",sun:0},
      {a:"#4a3552",b:"#180f1f",t:"복도",sun:0},
      {a:"#4f4030",b:"#1c1509",t:"오락실",sun:1},
      {a:"#2c4a3a",b:"#0d1c14",t:"공원 벤치",sun:1},
      {a:"#3f2a45",b:"#150c18",t:"신애 방",sun:0},
      {a:"#52473a",b:"#1c160e",t:"분식집",sun:1},
      {a:"#243f52",b:"#0a161d",t:"육교 위",sun:0},
      {a:"#46502c",b:"#171c0d",t:"학교 정문",sun:1},
      {a:"#4f3030",b:"#1c0e0e",t:"골목 모퉁이",sun:0},
      {a:"#30303f",b:"#0c0c14",t:"가로등 아래",sun:0},
      {a:"#2b4555",b:"#0a181f",t:"버스 정류장",sun:0},
      {a:"#5a4a2a",b:"#1d180a",t:"노을 옥상",sun:1},
      {a:"#2f4a44",b:"#0e1c19",t:"분수대",sun:0},
      {a:"#4a2f48",b:"#180e17",t:"정우 클로즈업",sun:0},
      {a:"#3a3258",b:"#100e22",t:"기차 안",sun:0},
      {a:"#55502c",b:"#1d1a0a",t:"슈퍼 앞",sun:1},
      {a:"#264a50",b:"#0a1b1d",t:"비 갠 거리",sun:0},
      {a:"#3f5230",b:"#141c0c",t:"공터",sun:1},
      {a:"#5a3030",b:"#1d0c0c",t:"두 사람",sun:0},
      {a:"#27272f",b:"#0a0a10",t:"눈길",sun:0}
    ];
    return sets.map((s,i)=>{
      const g="sg"+i+Math.random().toString(36).slice(2,6);
      const sun=s.sun?'<circle cx="236" cy="60" r="22" fill="#ffd79a" opacity=".5"/><circle cx="236" cy="60" r="40" fill="#ffd79a" opacity=".12"/>':"";
      const fig=(i%3===0)?'<ellipse cx="160" cy="158" rx="26" ry="40" fill="#000" opacity=".4"/><circle cx="160" cy="120" r="13" fill="#000" opacity=".4"/>':"";
      const svg='<svg viewBox="0 0 320 180" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid slice">'+
        '<defs><linearGradient id="'+g+'" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="'+s.a+'"/><stop offset="1" stop-color="'+s.b+'"/></linearGradient>'+
        '<radialGradient id="v'+g+'" cx="50%" cy="46%" r="72%"><stop offset="62%" stop-color="#000" stop-opacity="0"/><stop offset="100%" stop-color="#000" stop-opacity=".55"/></radialGradient></defs>'+
        '<rect width="320" height="180" fill="url(#'+g+')"/>'+sun+
        '<rect x="0" y="118" width="320" height="62" fill="#000" opacity=".26"/>'+fig+
        '<rect width="320" height="180" fill="url(#v'+g+')"/>'+
        '<text x="12" y="25" font-family="monospace" font-size="11" fill="#fff" opacity=".82">SHOT '+String(i+1).padStart(2,"0")+'</text>'+
        '<text x="12" y="169" font-family="sans-serif" font-size="11" fill="#fff" opacity=".8">'+s.t+'</text>'+
        '<text x="296" y="169" text-anchor="end" font-family="monospace" font-size="9.5" fill="#fff" opacity=".5">16:9</text>'+
        '</svg>';
      return {svg, sample:true, kind:"image"};
    });
  }
  function closeSceneWorkspace(){
    $("#sw").classList.remove("show"); document.body.classList.remove("sw-open"); $("#sw").style.left=""; swSceneId=null; setTopTitle();
    if(swPrevTreeCol!==null){collapsed.tree=swPrevTreeCol; swPrevTreeCol=null; normalize(); applyLayout();}
  }
  function setTopTitle(){
    const t=$("#top-title"); if(t)t.textContent=projectTitle||"프로젝트";
    const a=active();
    const scn=$("#tb-scn"), tscn=$("#tt-scene"), tcut=$("#tb-cut");
    const s1=$("#tt-sep1"), s2=$("#tt-sep2"), s3=$("#tt-sep3");
    const show=(el,on)=>{ if(el)el.hidden=!on; };
    // 시나리오
    if(a&&scn)scn.textContent=a.name;
    show(scn,!!a); show(s1,!!a);
    // 장면 (스토리보드 보드에서만 표시)
    const sceneId=swSceneId;
    const s=(a&&sceneId)?a.scenes.find(x=>x.id===sceneId):null;
    if(s&&tscn)tscn.textContent="S#"+s.number+" · "+stripSlug(s.title);
    show(tscn,!!s); show(s2,!!s);
    // 컷
    let cutTxt="";
    if(s&&highlightedCut&&highlightedCut.sid===sceneId){
      const cuts=cutsByScene[sceneId]||[]; const c=cuts[highlightedCut.index];
      if(c)cutTxt="C"+String(c.number).padStart(2,"0");
    }
    if(tcut)tcut.textContent=cutTxt;
    show(tcut,!!cutTxt); show(s3,!!cutTxt);
  }
  function swSceneCard(sc){
    if(!sc)return "";
    const a=active(), cuts=(a&&a.cutsByScene[sc.id])||[];
    const real=(sc.gallery||[]).find(it=>!it.sample&&it.svg);
    const thumb=real?'<div class="sw-sc-thumb">'+real.svg+'</div>':'';
    const s=ensureSceneSetup(sc);
    const av=v=>esc(v||"").replace(/"/g,"&quot;");
    const f=(key,label,val,ph,list)=>'<label class="sw-setup-f'+(key==="characters"?" wide":"")+'">'+
      '<span class="k">'+label+'</span>'+
      '<input data-sf="'+key+'" value="'+av(val)+'" placeholder="'+ph+'"'+(list?' list="'+list+'"':'')+(swSceneEdit?"":" readonly")+' autocomplete="off"></label>';
    const grid='<div class="sw-setup-grid">'+
      f("characters","등장인물",sc.characters,"쉼표로 구분 · 신애, 정우")+
      f("location","장소",sc.location,"실내/실외 · 구체적 공간")+
      f("timeOfday","시간대",s.timeOfday,"낮·밤·황혼…","sf-time")+
      f("weather","날씨",s.weather,"맑음·비·안개…","sf-weather")+
      f("lighting","조명",s.lighting,"자연광·역광·네온…")+
      f("look","룩",sc.look,"공간·색감·질감·톤 한 줄")+
      f("camera","카메라",s.camera,"바디·렌즈 · ARRI 35mm…")+
      '</div>';
    return '<div class="sw-scene'+(swSceneEdit?" editing":"")+'">'+
      '<div class="sw-scene-head">'+thumb+
        '<div class="sw-scene-title">'+
          '<div class="sw-scene-row1"><span class="sw-sc-no">S#'+sc.number+'</span>'+
            '<span class="sw-sc-ttl">'+esc(stripSlug(sc.title))+'</span><span class="grow"></span><span class="sw-sc-cnt">컷 '+cuts.length+'</span>'+
            '<button class="sw-editbtn" id="sw-scene-edit">'+(swSceneEdit?"✓ 완료":"✎ 편집")+'</button></div>'+
          (sc.summary?'<div class="sw-sc-sum">'+esc(sc.summary)+'</div>':'')+
        '</div>'+
      '</div>'+grid+
    '</div>';
  }
  function wireSceneSetup(){
    const box=$("#sw-cuts"); if(!box)return;
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId); if(!sc)return;
    const eb=box.querySelector("#sw-scene-edit");
    if(eb)eb.addEventListener("click",e=>{e.stopPropagation();
      swSceneEdit=!swSceneEdit;
      const scene=box.querySelector(".sw-scene");
      if(scene)scene.classList.toggle("editing",swSceneEdit);
      box.querySelectorAll(".sw-setup-f input[data-sf]").forEach(inp=>{
        if(swSceneEdit)inp.removeAttribute("readonly"); else inp.setAttribute("readonly","");
      });
      eb.textContent=swSceneEdit?"✓ 완료":"✎ 편집";
      if(swSceneEdit){const first=box.querySelector(".sw-setup-f input[data-sf]"); if(first)first.focus();}
    });
    box.querySelectorAll(".sw-setup-f input[data-sf]").forEach(inp=>{
      const key=inp.dataset.sf;
      const write=()=>{
        const v=inp.value;
        if(key==="characters"||key==="location"){sc[key]=v; renderTree();}
        else if(key==="look"){sc.look=v; const lk=$("#sw-look"); if(lk&&document.activeElement!==lk)lk.value=v;}
        else{ensureSceneSetup(sc)[key]=v;}
        persistLocal();
      };
      inp.addEventListener("input",write);
      inp.addEventListener("change",write);
    });
  }
  function renderSWCuts(){ if(!document.getElementById("sw-cuts"))return;
    if(typeof closeSWShot==="function")closeSWShot();
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId), cuts=(a&&a.cutsByScene[swSceneId])||[];
    const head=swSceneCard(sc);
    if(!cuts.length){$("#sw-cuts").innerHTML=head+'<div class="sw-empty">컷이 없습니다.<br>컷 패널에서 ‘컷 생성’ 후 다시 열어보세요.</div>';wireSceneSetup();if(typeof swSyncStage==="function")swSyncStage();return;}
    let h=head+'<div class="sw-cutlist">';
    const ins=idx=>'<div class="sw-ins" data-ins="'+idx+'"><div class="sw-ins-line"></div><button class="sw-ins-btn">＋ 컷 추가</button></div>';
    cuts.forEach((c,i)=>{
      h+=ins(i);
      const ce=(i===swEditCut)?"true":"false", dis=(i===swEditCut)?"":" disabled", edon=(i===swEditCut);
      h+='<div class="sw-cut'+(i===swSelCut?" sel":"")+(edon?" editing":"")+'" data-i="'+i+'">'+
         '<div class="r"><span class="grip" title="드래그로 순서 이동">⠿</span><span class="n">C'+String(c.number).padStart(2,"0")+'</span>'+
           '<button class="sw-pick shot" data-f="shot"'+dis+'>'+(c.shot?esc(c.shot):'<span class="ph">샷</span>')+'</button>'+
           '<span class="grow"></span>'+pipeDotsHTML(c)+
           '<input class="sw-f dur" data-f="duration" placeholder="–" value="'+(c.duration||"")+'"'+dis+'><span class="unit">초</span>'+
           '<button class="sw-cutedit" data-cutedit="'+i+'" title="편집">'+(edon?"✓":"✎")+'</button>'+
           '<button class="sw-cutdel" data-cutdel="'+i+'" title="컷 삭제">✕</button></div>'+
         '<div class="sw-ed" contenteditable="'+ce+'" data-f="description" data-ph="화면·동작 설명">'+esc(c.description||"")+'</div>'+
         '<div class="sw-collapsible"><div class="sw-collapsible-inner">'+
           '<div class="sw-camrow"><button class="sw-pick cam" data-f="camera"'+dis+'>'+(c.camera?esc(c.camera):'<span class="ph">카메라 무빙</span>')+'</button></div>'+
           '<div class="sw-lbl">대사</div>'+
           '<div class="sw-ed dlg" contenteditable="'+ce+'" data-f="dialogue" data-ph="인물명: 대사">'+esc(c.dialogue||"")+'</div>'+
           '<div class="sw-lbl">사운드</div>'+
           '<div class="sw-ed" contenteditable="'+ce+'" data-f="audio" data-ph="효과음·음악·앰비언스">'+esc(c.audio||"")+'</div>'+
           '<div class="sw-promptbox"><div class="ph">생성 프롬프트</div>'+
             '<div class="sw-ed pr" contenteditable="'+ce+'" data-f="prompt" data-ph="생성용 프롬프트">'+esc(c.prompt||"")+'</div>'+
             '<div class="sw-promptbtns"><button class="sw-genprompt" data-gp="'+i+'"'+dis+'>⟳ 자동생성</button>'+
               '<button class="sw-usebtn" data-use="'+i+'">사용 →</button></div></div>'+
         '</div></div>'+
         '<button class="sw-cardexpand" title="펼치기"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>'+
         '</div>';
    });
    h+=ins(cuts.length);
    h+='</div>';
    $("#sw-cuts").innerHTML=h;
    wireSceneSetup();
    $("#sw-cuts").querySelectorAll(".sw-ins").forEach(z=>{
      z.querySelector(".sw-ins-btn").addEventListener("click",e=>{e.stopPropagation();swInsertCut(+z.dataset.ins);});
    });
    $("#sw-cuts").querySelectorAll(".sw-cut").forEach(card=>{
      const i=+card.dataset.i;
      const ceb=card.querySelector(".sw-cutedit");
      if(ceb)ceb.addEventListener("click",e=>{e.stopPropagation();
        if(swEditCut===i){swEditCut=-1;}
        else{swEditCut=i; swSelCut=i;}
        renderSWCuts();
        if(swEditCut===i){const box=$("#sw-cuts");const t=box&&box.querySelector('.sw-cut[data-i="'+i+'"] .sw-ed[data-f="description"]');if(t){t.focus();}}
      });
      const cdb=card.querySelector(".sw-cutdel");
      if(cdb)cdb.addEventListener("click",async e=>{e.stopPropagation();
        const c=cuts[i]; if(!c)return;
        if(!(await confirmDialog("C"+String(c.number).padStart(2,"0")+" 컷을 삭제할까요?")))return;
        const arr=(active().cutsByScene[swSceneId]||[]); arr.splice(i,1);
        renumberCuts(swSceneId); swSelCut=-1; swEditCut=-1; renderSWCuts();
        if(selectedSceneId===swSceneId)renderCuts();
        toast("컷을 삭제했습니다.");
      });
      card.addEventListener("mousedown",e=>{
        if(e.target.closest("input,[contenteditable],button,.grip"))return;
        swSelCut=(swSelCut===i?-1:i);
        $("#sw-cuts").querySelectorAll(".sw-cut").forEach(x=>x.classList.toggle("sel",+x.dataset.i===swSelCut));
        swSyncStage();
      });
      card.querySelectorAll(".sw-f,[contenteditable]").forEach(f=>{
        const write=()=>{const c=cuts[i];if(!c)return;const k=f.dataset.f;
          const v=f.tagName==="INPUT"?f.value:f.innerText;
          c[k]=(k==="duration")?normSec(v):v;};
        f.addEventListener("blur",write);
        if(f.tagName==="INPUT")f.addEventListener("change",write);
      });
      const ub=card.querySelector(".sw-usebtn");
      ub.addEventListener("click",e=>{e.stopPropagation();
        const c=cuts[i]; swSelCut=i;
        $("#sw-cuts").querySelectorAll(".sw-cut").forEach(x=>x.classList.toggle("sel",+x.dataset.i===i));
        $("#sw-prompt").value=c.prompt||c.description||"";
        $("#sw-prompt").focus();
        swSyncStage();
        toast("프롬프트를 가져왔습니다.");
      });
      const gp=card.querySelector(".sw-genprompt");
      gp.addEventListener("click",e=>{e.stopPropagation();regenSWPrompt(i,card);});
      const pk=card.querySelector(".sw-pick.shot");
      if(pk)pk.addEventListener("click",e=>{e.stopPropagation();openSWShot(pk,cuts[i]);});
      const pkc=card.querySelector(".sw-pick.cam");
      if(pkc)pkc.addEventListener("click",e=>{e.stopPropagation();openSWCam(pkc,cuts[i]);});
      const ex=card.querySelector(".sw-cardexpand");
      if(ex)ex.addEventListener("click",e=>{e.stopPropagation();
        swSelCut=(swSelCut===i?-1:i);
        $("#sw-cuts").querySelectorAll(".sw-cut").forEach(x=>x.classList.toggle("sel",+x.dataset.i===swSelCut));
        swSyncStage();
      });
      // drag & drop 순서 이동
      const grip=card.querySelector(".grip");
      grip.addEventListener("mousedown",()=>card.setAttribute("draggable","true"));
      grip.addEventListener("mouseup",()=>card.setAttribute("draggable","false"));
      card.addEventListener("dragstart",e=>{swDragFrom=i;e.dataTransfer.effectAllowed="move";try{e.dataTransfer.setData("text/plain",String(i));}catch(_){}card.classList.add("dragging");});
      card.addEventListener("dragend",()=>{card.setAttribute("draggable","false");card.classList.remove("dragging");$("#sw-cuts").querySelectorAll(".sw-cut").forEach(x=>x.classList.remove("over-top","over-bot"));});
      card.addEventListener("dragover",e=>{if(swDragFrom==null)return;e.preventDefault();const r=card.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;card.classList.toggle("over-bot",after);card.classList.toggle("over-top",!after);});
      card.addEventListener("dragleave",()=>card.classList.remove("over-top","over-bot"));
      card.addEventListener("drop",e=>{e.preventDefault();if(swDragFrom==null)return;
        const r=card.getBoundingClientRect();const after=(e.clientY-r.top)>r.height/2;let to=i+(after?1:0);
        const arr=(active().cutsByScene[swSceneId]||[]);const from=swDragFrom;const[m]=arr.splice(from,1);if(from<to)to--;arr.splice(to,0,m);
        renumberCuts(swSceneId);swDragFrom=null;swSelCut=-1;renderSWCuts();
        if(selectedSceneId===swSceneId)renderCuts();
        toast("컷 순서를 변경했습니다.");});
    });
    if(typeof swSyncStage==="function")swSyncStage();
  }
  function swInsertCut(index){
    const a=active(); if(!a)return; const arr=a.cutsByScene[swSceneId]||(a.cutsByScene[swSceneId]=[]);
    arr.splice(index,0,{number:0,shot:"",camera:"",duration:"",description:"",dialogue:"",audio:"",prompt:""});
    renumberCuts(swSceneId); swSelCut=index; renderSWCuts();
    if(selectedSceneId===swSceneId)renderCuts();
    toast("컷을 추가했습니다.");
  }
  const SHOT_OPTS=[["ECU","익스트림 클로즈업"],["CU","클로즈업"],["MCU","미디엄 클로즈업"],["MS","미디엄 샷"],["MLS","미디엄 롱 샷"],["WS","와이드 샷"],["LS","롱 샷"],["ELS","익스트림 롱 샷"],["OTS","오버 더 숄더"],["POV","시점 샷"],["2S","투 샷"],["INSERT","인서트"]];
  const CAM_OPTS=[["FIX","고정"],["PAN","팬"],["TILT","틸트"],["DOLLY","달리"],["TRACK","트래킹"],["ZOOM","줌"],["PUSH IN","푸시 인"],["PULL OUT","풀 아웃"],["HANDHELD","핸드헬드"],["STEADICAM","스테디캠"],["CRANE","크레인"],["ARC","아크"],["WHIP PAN","휩 팬"]];
  let swPickTarget=null;
  function openSWShot(btn,cut){openSWPick(btn,cut,"shot",SHOT_OPTS,"샷");}
  function openSWCam(btn,cut){openSWPick(btn,cut,"camera",CAM_OPTS,"카메라 무빙");}
  function openSWPick(btn,cut,key,opts,ph){
    const pop=$("#swshotpop"); if(!pop||!cut)return;
    if(pop.classList.contains("show")&&swPickTarget&&swPickTarget.btn===btn){closeSWShot();return;}
    swPickTarget={btn,cut,key};
    pop.innerHTML=opts.map(([c,l])=>'<button class="swshot-item'+(cut[key]===c?" on":"")+'" data-code="'+c+'"><span class="c">'+c+'</span><span class="l">'+l+'</span></button>').join("")
      +'<div class="swshot-div"></div><button class="swshot-item clear" data-code=""><span class="l">지우기</span></button>';
    pop.classList.add("show");
    const r=btn.getBoundingClientRect();
    pop.style.left=Math.round(r.right+6)+"px";
    pop.style.top=Math.round(r.top)+"px";
    const pr=pop.getBoundingClientRect();
    if(pr.right>window.innerWidth-8) pop.style.left=Math.round(r.left-pr.width-6)+"px";
    if(pr.bottom>window.innerHeight-8) pop.style.top=Math.round(window.innerHeight-pr.height-8)+"px";
    pop.querySelectorAll(".swshot-item").forEach(it=>it.addEventListener("click",e=>{e.stopPropagation();
      const code=it.dataset.code; cut[key]=code;
      btn.innerHTML=code?esc(code):'<span class="ph">'+ph+'</span>';
      if(selectedSceneId===swSceneId)renderCuts();
      closeSWShot();
    }));
  }
  function closeSWShot(){const pop=$("#swshotpop"); if(pop)pop.classList.remove("show"); swPickTarget=null;}
  document.addEventListener("mousedown",e=>{
    const pop=$("#swshotpop");
    if(pop&&pop.classList.contains("show")&&!e.target.closest("#swshotpop")&&!e.target.closest(".sw-pick"))closeSWShot();
  });
  async function regenSWPrompt(i,card){
    const a=active(); if(!a)return;
    const cuts=a.cutsByScene[swSceneId]||[], c=cuts[i]; if(!c)return;
    card.querySelectorAll(".sw-f,[contenteditable]").forEach(f=>{const k=f.dataset.f;if(!k)return;
      const v=f.tagName==="INPUT"?f.value:f.innerText; c[k]=(k==="duration")?normSec(v):v;});
    const sc=a.scenes.find(x=>x.id===swSceneId);
    const btn=card.querySelector(".sw-genprompt"), old=btn.textContent;
    btn.disabled=true; btn.textContent="생성 중…"; showBusy("컷 프롬프트를 작성하는 중입니다…");
    try{
      const look=((sc&&sc.look)||"").trim();
      const lookCtx=look?("\n공통 비주얼 룩(모든 컷 동일): "+look):"";
      const o=await callClaude(
        "장면: "+(sc?sc.title:"")+lookCtx+crewBlock()+"\n샷: "+(c.shot||"")+" / 카메라: "+(c.camera||"")+
        "\n화면: "+(c.description||"")+"\n대사: "+(c.dialogue||"")+"\n사운드: "+(c.audio||"")+"\n길이: "+(c.duration||"")+"초",
        "너는 Seedance 2.0 영상 생성 프롬프트 작가다. 위 컷 정보를 바탕으로 한국어 생성 프롬프트를 2~4문장으로 작성하라. '공통 비주얼 룩'은 이 장면 모든 컷에 이미 동일 적용되므로 조명·색감·공간을 새로 바꾸지 말고 그 룩을 전제로 이 컷에서만 달라지는 표정·몸짓·행동·카메라 움직임을 구체적으로 묘사하라. 대사가 있으면 프롬프트 안에 '대사: \"…\"'를 포함하라. 프롬프트 본문만 출력(따옴표 감싸기·코드펜스·머리말 금지)."
      );
      const txt=(o||"").replace(/```/g,"").trim();
      if(txt){c.prompt=txt; const pf=card.querySelector(".sw-ed.pr"); if(pf)pf.innerText=txt; toast("프롬프트를 생성했습니다.");}
      else toast("프롬프트 생성 결과가 비었습니다.",true);
    }catch(err){toast("프롬프트 생성 실패: "+err.message,true);}
    finally{btn.disabled=false; btn.textContent=old; hideBusy();}
  }
  function renderSWGallery(){ if(!document.getElementById("sw-gallery"))return;
    const cut=swCutArr()[swSelCut];
    if(!cut){$("#sw-gallery").innerHTML='';return;}
    const pipe=ensureCutPipe(cut), stage=pipe[swStage], g=stage.versions;
    if(!g.length){$("#sw-gallery").innerHTML='<div class="sw-empty">아직 '+stageLabel(swStage)+' 결과가 없습니다.</div>';return;}
    const rev=g.slice().reverse();
    let h="";
    rev.forEach(it=>{
      const isLk=it.id===stage.lockedId;
      h+='<div class="sw-item'+(isLk?" locked":"")+'" data-vid="'+it.id+'">'+
           '<div class="media">'+it.svg+'</div>'+
           '<div class="sw-ovl">'+
             '<button class="sw-lock'+(isLk?" on":"")+'" data-vid="'+it.id+'" title="이 버전을 기준으로 확정">'+(isLk?"✓ 확정":"확정")+'</button>'+
             '<div class="sw-acts">'+
               '<button class="sw-act" data-a="dl" title="다운로드">⬇</button>'+
               '<button class="sw-act" data-a="more" title="더보기">⋯</button>'+
             '</div>'+
           '</div>'+
         '</div>';
    });
    $("#sw-gallery").innerHTML=h;
    $("#sw-gallery").querySelectorAll(".sw-item").forEach(card=>{
      const vid=card.dataset.vid, it=g.find(v=>v.id===vid);
      card.setAttribute("draggable","true");
      card.addEventListener("dragstart",e=>{ if(it){swDragRef={svg:it.svg}; card.classList.add("dragging"); e.dataTransfer.effectAllowed="copy"; try{e.dataTransfer.setData("text/plain","ref");}catch(_){}}});
      card.addEventListener("dragend",()=>{swDragRef=null; card.classList.remove("dragging");});
      card.addEventListener("click",()=>{ if(it)openLightbox(it.svg); });
      const lk=card.querySelector(".sw-lock");
      lk.addEventListener("click",e=>{e.stopPropagation();
        stage.lockedId=(stage.lockedId===vid?null:vid);
        renderSWGallery(); renderSWStepper(); updateStageHint(); renderSWCuts(); persistLocal();
        toast(stage.lockedId?(stageLabel(swStage)+"을(를) 확정했습니다. 다음 단계의 기준이 됩니다."):"확정을 해제했습니다.");
      });
      card.querySelectorAll(".sw-act").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();}));
    });
  }
  function openLightbox(svg){const lb=$("#lightbox");if(!lb)return;$("#lb-stage").innerHTML=svg||"";lb.classList.add("show");}
  function closeLightbox(){const lb=$("#lightbox");if(!lb)return;lb.classList.remove("show");$("#lb-stage").innerHTML="";}
  $("#lb-close").addEventListener("click",closeLightbox);
  $("#lightbox").addEventListener("mousedown",e=>{if(e.target===$("#lightbox"))closeLightbox();});
  let cfResolve=null;
  function confirmDialog(msg){
    return new Promise(res=>{
      const ov=$("#confirm"); $("#confirm-msg").textContent=msg; ov.classList.add("show"); cfResolve=res;
    });
  }
  function cfClose(v){const ov=$("#confirm"); if(ov)ov.classList.remove("show"); const r=cfResolve; cfResolve=null; if(r)r(v);}
  $("#confirm-ok").addEventListener("click",()=>cfClose(true));
  $("#confirm-no").addEventListener("click",()=>cfClose(false));
  $("#confirm").addEventListener("mousedown",e=>{if(e.target===$("#confirm"))cfClose(false);});
  $(".top-titlewrap").addEventListener("click",e=>{
    const c=e.target.closest("[data-tb]"); if(!c)return;
    const k=c.dataset.tb;
    if(k==="proj"){ openPlanPage(); }
    else if(k==="scn"){
      if($("#charpage").classList.contains("show"))closeCharPage();
      if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
      if($("#sw").classList.contains("show"))closeSceneWorkspace();
      if($("#planpage").classList.contains("show"))closePlanPage();
    }
    else if(k==="scene"){ const id=swSceneId||selectedSceneId; if(id)openSceneWorkspace(id); }
  });
  document.querySelectorAll("#sw-stepper .sw-step").forEach(b=>b.addEventListener("click",()=>{setSWStage(b.dataset.stage);}));
  document.querySelectorAll(".sw-canvasbtn").forEach(b=>b.addEventListener("click",()=>toast("캔바스는 준비 중입니다.")));
  (function(){
    const refs=$("#sw-refs"); if(!refs)return;
    refs.addEventListener("dragover",e=>{ if(!swDragRef)return; e.preventDefault(); e.dataTransfer.dropEffect="copy"; refs.classList.add("dragover"); });
    refs.addEventListener("dragleave",e=>{ if(!refs.contains(e.relatedTarget)) refs.classList.remove("dragover"); });
    refs.addEventListener("drop",e=>{
      if(!swDragRef)return; e.preventDefault(); refs.classList.remove("dragover");
      if(swRefs.length<5){ swRefs.push({svg:swDragRef.svg}); renderSWRefs(); toast("레퍼런스에 추가했습니다."); }
      else toast("레퍼런스는 최대 5개까지 등록할 수 있습니다.",true);
      swDragRef=null;
    });
  })();
  document.querySelectorAll("#sw-galmodes .sw-galmode").forEach(b=>b.addEventListener("click",()=>{
    setSWStage(b.dataset.stage);}));
  {const _g=$("#sw-gen");if(_g)_g.addEventListener("click",genSWMedia);}
  (function(){
    const lk=$("#sw-look"); if(!lk)return;
    lk.addEventListener("input",()=>{
      const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId); if(sc)sc.look=lk.value;
      const gf=$("#sw-cuts .sw-setup-f input[data-sf='look']"); if(gf&&document.activeElement!==gf)gf.value=lk.value;
    });
    const gb=$("#sw-lookgen");
    if(gb)gb.addEventListener("click",async()=>{
      const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId); if(!sc){toast("장면을 선택하세요.",true);return;}
      const old=gb.textContent; gb.disabled=true; gb.textContent="생성 중…"; showBusy("장면 룩을 정하는 중입니다…");
      try{
        const look=await genSceneLook(sc,sceneSourceText(sc));
        if(look){ sc.look=look; lk.value=look; const gf=$("#sw-cuts .sw-setup-f input[data-sf='look']"); if(gf)gf.value=look; toast("장면 룩을 생성했습니다. 이후 모든 컷·생성에 반영됩니다."); }
        else toast("룩 생성 결과가 비었습니다.",true);
      }catch(e){toast("룩 생성 실패: "+e.message,true);}
      finally{gb.disabled=false; gb.textContent=old; hideBusy();}
    });
  })();
  async function genSWMedia(){
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId); if(!sc)return;
    const cut=swCutArr()[swSelCut];
    if(!cut){toast("먼저 왼쪽 컷 리스트에서 컷을 선택하세요.",true);return;}
    const pipe=ensureCutPipe(cut);
    if(swStage==="image"&&!pipe.storyboard.lockedId){toast("먼저 스토리보드를 생성하고 한 컷을 ‘확정’하세요.",true);setSWStage("storyboard");return;}
    if(swStage==="video"&&!pipe.image.lockedId){toast("먼저 이미지를 생성하고 한 컷을 ‘확정’하세요.",true);setSWStage("image");return;}
    const prompt=($("#sw-prompt").value.trim())||cut.prompt||cut.description||"";
    if(!prompt){toast("프롬프트를 입력하거나 컷의 ‘사용 →’로 가져오세요.",true);return;}
    const btn=$("#sw-gen"); btn.disabled=true; btn.innerHTML='<span class="spin"></span>생성 중';
    showBusy(stageLabel(swStage)+" 생성하는 중입니다…");
    try{
      const sys=SW_STAGE_SYS[swStage];
      const look=(sc.look||"").trim();
      const lookTxt=look?("\n공통 비주얼 룩(이 장면 모든 컷 동일 적용): "+look):"";
      const refBlock=sceneRefBlock(sc);
      let baseTxt="";
      if(swStage==="image"){const b=lockedVer(pipe,"storyboard"); if(b&&b.prompt)baseTxt="\n기준 스토리보드(구도·블로킹 유지): "+b.prompt;}
      if(swStage==="video"){const b=lockedVer(pipe,"image"); if(b&&b.prompt)baseTxt="\n기준 스틸(이 프레임에서 시작): "+b.prompt;}
      const refTxt=swRefs.length?("\n레퍼런스 분위기(반영): "+swRefs.map(r=>r.prompt).filter(Boolean).join(" / ")):"";
      const artistTxt=(swStage==="storyboard")?sbArtistBlock():"";
      const raw=await callClaude("장면: "+sc.title+refBlock+lookTxt+crewBlock()+artistTxt+baseTxt+"\n컷 C"+String(cut.number).padStart(2,"0")+" 프롬프트: "+prompt+refTxt, sys);
      const svg=extractSVG(raw);
      if(!svg){toast("생성에 실패했습니다. 다시 시도하세요.",true);return;}
      const ver={id:"v"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),svg,prompt,ts:Date.now()};
      pipe[swStage].versions.push(ver);
      if(!pipe[swStage].lockedId)pipe[swStage].lockedId=ver.id;
      renderSWGallery(); renderSWStepper(); updateStageHint(); renderSWCuts(); persistLocal();
      const cw=activeCrewStyle("촬영감독");
      toast(stageLabel(swStage)+" 결과를 생성했습니다."+(cw&&cw.style?(" · "+(cw.role||"촬영감독")+" "+cw.name+" 스타일 적용"):""));
    }catch(e){toast("생성 실패: "+e.message,true);}
    finally{btn.disabled=false;btn.innerHTML="✦ 생성";hideBusy();}
  }

  /* ===== Scene Workspace: 레퍼런스 + Epics Asset ===== */
  function renderSWRefs(){ if(!document.getElementById("sw-refs"))return;
    let h="";
    for(let i=0;i<5;i++){
      const r=swRefs[i];
      if(r) h+='<div class="sw-ref">'+r.svg+'<button class="x" data-ref="'+i+'">×</button></div>';
      else h+='<button class="sw-ref add" data-add="'+i+'">+</button>';
    }
    $("#sw-refs").innerHTML=h;
    $("#sw-refs").querySelectorAll(".x").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();swRefs.splice(+b.dataset.ref,1);renderSWRefs();}));
    $("#sw-refs").querySelectorAll(".sw-ref.add").forEach(b=>b.addEventListener("click",openEpics));
  }
  function collectAssets(){
    const a=active(); const out=[]; if(!a)return out;
    a.scenes.forEach(sc=>{
      (sc.gallery||[]).forEach(it=>out.push({svg:it.svg,prompt:it.prompt,type:it.type,scene:sc.title}));
      (a.cutsByScene[sc.id]||[]).forEach(c=>{ if(c.pipe)["storyboard","image","video"].forEach(k=>{
        ((c.pipe[k]||{}).versions||[]).forEach(v=>out.push({svg:v.svg,prompt:v.prompt,type:k,scene:sc.title}));
      });});
    });
    return out.reverse();
  }
  function openEpics(){
    const assets=collectAssets();
    let h="";
    if(!assets.length){
      h='<div class="epics-empty">아직 등록된 에셋이 없습니다.<br>장면별로 이미지·영상을 생성하면 Epics Asset에 모입니다.</div>';
    } else assets.forEach((as,i)=>{
      h+='<div class="epics-card" data-i="'+i+'"><div class="media">'+as.svg+'</div>'+
         '<div class="cap"><span class="tg">'+(as.type==="video"?"영상":"이미지")+'</span><span>'+esc((as.prompt||as.scene||"").slice(0,40))+'</span></div></div>';
    });
    $("#epics-grid").innerHTML=h;
    $("#epics-grid").querySelectorAll(".epics-card").forEach(c=>c.addEventListener("click",()=>{
      const as=assets[+c.dataset.i]; if(as){swRefs.push({svg:as.svg,prompt:as.prompt});renderSWRefs();toast("레퍼런스를 추가했습니다.");}
      closeEpics();
    }));
    $("#epics").classList.add("show");
  }
  function closeEpics(){$("#epics").classList.remove("show");}
  $("#epics-x").addEventListener("click",closeEpics);
  $("#epics").addEventListener("mousedown",e=>{if(e.target===$("#epics"))closeEpics();});

  /* ===== Scene Workspace: 리사이즈 / 접기 엔진 (좌 + 우상하) ===== */
  const swEl={
    left:document.querySelector("#sw .sw-col.left"),
    stack:document.querySelector("#sw .sw-stack"),
    top:document.querySelector("#sw .sw-row.top"),
    bot:document.querySelector("#sw .sw-row.bot")
  };
  const swHGut=document.querySelector("#sw .sw-gutter.h");
  const swVGut=document.querySelector("#sw .sw-vgutter");
  const swBody=document.querySelector("#sw .sw-body");
  if(swBody){swBody.addEventListener("mousedown",e=>{const c=e.target.closest(".sw-col,.sw-row");if(c)markSW(c);});
    swBody.addEventListener("focusin",e=>{const c=e.target.closest(".sw-col,.sw-row");if(c)markSW(c);});}
  let swLeftW=280, swTopH=300, swLeftCol=false, swTopCol=false, swBotCol=false;
  let swVInit=false, swHInit=false;
  const SW_MIN=200, SW_FOLD=120, SW_STACK_MIN=300, SW_ROW_HEAD=38, SW_ROW_MIN=130;
  function swNormalize(){ if(!document.querySelector("#sw .sw-col.left"))return;
    if(!swBody)return;
    const bw=swBody.clientWidth-12-8;
    if(!swHInit && bw>0){ swLeftW=Math.round(bw*0.3); swHInit=true; }
    const maxLeft=Math.max(SW_MIN, bw-SW_STACK_MIN);
    swLeftW=Math.max(SW_MIN, Math.min(swLeftW, maxLeft));
    const sh=(swEl.stack?swEl.stack.clientHeight:0)-8;
    if(sh>0){
      if(!swVInit){ swTopH=Math.round(sh*0.6); swVInit=true; }
      const maxTop=Math.max(SW_ROW_MIN, sh-SW_ROW_MIN);
      swTopH=Math.max(SW_ROW_MIN, Math.min(swTopH, maxTop));
    }
  }
  function swApplyLayout(){ if(!document.querySelector("#sw .sw-col.left"))return;
    if(swEl.left){
      if(swLeftCol){swEl.left.classList.add("collapsed");swEl.left.style.flex="0 0 "+SW_FOLD+"px";}
      else{swEl.left.classList.remove("collapsed");swEl.left.style.flex="0 0 "+Math.round(swLeftW)+"px";}
    }
    if(swEl.stack)swEl.stack.style.flex="1 1 0";
    if(swHGut)swHGut.classList.toggle("gap",swLeftCol);
    const tp=swEl.top, bt=swEl.bot;
    if(tp&&bt){
      tp.classList.toggle("collapsed",swTopCol);
      bt.classList.toggle("collapsed",swBotCol);
      if(swTopCol&&!swBotCol){tp.style.flex="0 0 "+SW_ROW_HEAD+"px";bt.style.flex="1 1 0";}
      else if(swBotCol&&!swTopCol){bt.style.flex="0 0 "+SW_ROW_HEAD+"px";tp.style.flex="1 1 0";}
      else if(swTopCol&&swBotCol){tp.style.flex="0 0 "+SW_ROW_HEAD+"px";bt.style.flex="1 1 0";}
      else{tp.style.flex="0 0 "+Math.round(swTopH)+"px";bt.style.flex="1 1 0";}
    }
    if(swVGut)swVGut.classList.toggle("gap",swTopCol||swBotCol);
  }
  function swReposition(){
    const sw=$("#sw"); if(!sw)return;
    if(!sw.classList.contains("show")){sw.style.left="";return;}
    const tree=$("#p-tree");
    if(!tree){sw.style.left="0px";return;}
    sw.style.left=Math.max(0,Math.round(tree.getBoundingClientRect().right))+"px";
  }
  // 스토리보드에서도 좌측 트리 폭을 시나리오와 동일하게 조절
  (function(){
    const sw=$("#sw"); if(!sw)return;
    const gut=document.createElement("div"); gut.id="sw-treegut"; gut.title="트리 폭 조절";
    sw.appendChild(gut);
    let dt=null;
    gut.addEventListener("mousedown",e=>{
      if(collapsed.tree)return;
      e.preventDefault();
      dt={x:e.clientX,base:Math.round(widths.tree||MIN)};
      gut.classList.add("active");
      document.body.style.cursor="col-resize"; document.body.style.userSelect="none";
    });
    window.addEventListener("mousemove",e=>{
      if(!dt)return;
      const max=(MAXW.tree||350);
      widths.tree=Math.max(MIN,Math.min(max,dt.base+(e.clientX-dt.x)));
      normalize(); applyLayout();
    });
    window.addEventListener("mouseup",()=>{
      if(!dt)return;
      dt=null; gut.classList.remove("active");
      document.body.style.cursor=""; document.body.style.userSelect="";
    });
  })();
  // 인물·장소 페이지에서도 좌측 트리 폭 조절
  (function(){
    function attachTreeGut(el){
      if(!el)return;
      const gut=document.createElement("div"); gut.className="ovl-treegut"; gut.title="트리 폭 조절";
      el.appendChild(gut);
      let dt=null;
      gut.addEventListener("mousedown",e=>{
        if(collapsed.tree)return;
        e.preventDefault();
        dt={x:e.clientX,base:Math.round(widths.tree||MIN)};
        gut.classList.add("active");
        document.body.style.cursor="col-resize"; document.body.style.userSelect="none";
      });
      window.addEventListener("mousemove",e=>{
        if(!dt)return;
        const max=(MAXW.tree||350);
        widths.tree=Math.max(MIN,Math.min(max,dt.base+(e.clientX-dt.x)));
        normalize(); applyLayout();
      });
      window.addEventListener("mouseup",()=>{
        if(!dt)return;
        dt=null; gut.classList.remove("active");
        document.body.style.cursor=""; document.body.style.userSelect="";
      });
    }
    attachTreeGut($("#castpage")); attachTreeGut($("#locpage")); attachTreeGut($("#trashpage"));
  })();
  function swToggleLeft(){swLeftCol=!swLeftCol;swNormalize();swApplyLayout();}
  function swToggleRow(which){
    if(which==="top"){ swTopCol=!swTopCol; if(swTopCol)swBotCol=false; }
    else{ swBotCol=!swBotCol; if(swBotCol)swTopCol=false; }
    swNormalize();swApplyLayout();
  }
  const swLeftFold=document.querySelector("#sw .fold[data-swleft]");
  if(swLeftFold)swLeftFold.addEventListener("click",e=>{e.stopPropagation();swToggleLeft();});
  document.querySelectorAll("#sw .fold[data-swrow]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();swToggleRow(b.dataset.swrow);}));
  if(swEl.left)swEl.left.addEventListener("click",e=>{if(swLeftCol&&!e.target.closest(".fold"))swToggleLeft();});
  [["top",swEl.top],["bot",swEl.bot]].forEach(([k,el])=>{if(el)el.querySelector(".sw-colhead").addEventListener("click",e=>{
    if(e.target.closest(".fold"))return;
    if((k==="top"&&swTopCol)||(k==="bot"&&swBotCol))swToggleRow(k);
  });});
  // 드래그 리사이즈
  let swDragH=null, swDragV=null;
  if(swHGut)swHGut.addEventListener("mousedown",e=>{if(swLeftCol)return;e.preventDefault();swDragH={x:e.clientX,base:swLeftW};swBody.classList.add("resizing");swHGut.classList.add("active");document.body.style.cursor="col-resize";document.body.style.userSelect="none";});
  if(swVGut)swVGut.addEventListener("mousedown",e=>{if(swTopCol||swBotCol)return;e.preventDefault();swDragV={y:e.clientY,base:swTopH};swBody.classList.add("resizing");swVGut.classList.add("active");document.body.style.cursor="row-resize";document.body.style.userSelect="none";});
  window.addEventListener("mousemove",e=>{
    if(swDragH){swLeftW=swDragH.base-(e.clientX-swDragH.x);swNormalize();swApplyLayout();}
    if(swDragV){swTopH=swDragV.base+(e.clientY-swDragV.y);swNormalize();swApplyLayout();}
  });
  window.addEventListener("mouseup",()=>{
    if(swDragH||swDragV){swBody.classList.remove("resizing");if(swHGut)swHGut.classList.remove("active");if(swVGut)swVGut.classList.remove("active");document.body.style.cursor="";document.body.style.userSelect="";swDragH=null;swDragV=null;}
  });
  window.addEventListener("resize",()=>{if($("#sw").classList.contains("show")){swReposition();}});

  /* ===== 인물 노드 캔버스 ===== */
  const cpCanvas=$("#cp-canvas"), cpWorld=$("#cp-world"), cpEG=$("#cp-eg");
  let cpNodes=[], cpEdges=[], cpPan={x:60,y:60}, cpUid=0, cpPrevTreeCol=null;
  let cpDragNode=null, cpConnect=null, cpPanning=null;
  function cpReposition(){
    const cp=$("#charpage"); if(!cp)return;
    if(!cp.classList.contains("show")){cp.style.left="";return;}
    const tree=$("#p-tree");
    if(!tree){cp.style.left="0px";return;}
    cp.style.left=Math.max(0,Math.round(tree.getBoundingClientRect().right))+"px";
  }
  function openCharPage(){
    const a=active(); if(!a)return;
    if($("#planpage").classList.contains("show"))closePlanPage();
    if($("#sw").classList.contains("show"))closeSceneWorkspace();
    $("#cp-scn").textContent=a.name?("· "+a.name):"";
    if(!a.charGraph)a.charGraph={nodes:[],edges:[],pan:{x:60,y:60}};
    cpNodes=a.charGraph.nodes; cpEdges=a.charGraph.edges; cpPan=a.charGraph.pan||{x:60,y:60};
    cpUid=cpNodes.reduce((m,n)=>Math.max(m,+String(n.id).replace(/\D/g,"")||0),0);
    if(cpPrevTreeCol===null)cpPrevTreeCol=collapsed.tree;
    collapsed.tree=true; normalize(); applyLayout();
    cpRender(); $("#charpage").classList.add("show");
    requestAnimationFrame(()=>cpReposition());
  }
  function closeCharPage(){
    $("#charpage").classList.remove("show"); $("#charpage").style.left="";
    if(cpPrevTreeCol!==null){collapsed.tree=cpPrevTreeCol; cpPrevTreeCol=null; normalize(); applyLayout();}
  }
  /* ===== 크루 페이지 (AI 스태프) ===== */
  const CREW_CATS=[
    {key:"director", title:"연출 / 각본", color:"#3f7fd4", staff:[
      {name:"하준", tag:"정통 드라마", desc:"인물의 감정선을 촘촘히 쌓는 클래식 연출. 절제된 대사와 여백을 선호합니다."},
      {name:"세라", tag:"실험적 · 비선형", desc:"시간을 뒤섞고 상징을 심는 작가주의. 구조 자체를 이야기로 만듭니다."},
      {name:"도윤", tag:"장르 · 긴장감", desc:"스릴러·미스터리의 리듬에 강합니다. 반전과 페이스 조절이 특기."},
      {name:"민서", tag:"따뜻한 성장물", desc:"일상과 관계의 온기를 그리는 각본가. 대사가 다정합니다."},
      {name:"레온", tag:"대사 중심 · 위트", desc:"티키타카 대사에 능한 각본 AI. 캐릭터 보이스가 뚜렷합니다."},
    ]},
    {key:"storyboard", title:"스토리보드", color:"#6d6d6d", staff:[
      {name:"콘티", tag:"러프 스케치", desc:"빠르게 컷을 잡아내는 콘티 아티스트. 동선과 구도를 선으로 명확히 합니다."},
      {name:"프레임", tag:"시네마틱 구도", desc:"황금비·리드룸을 따지는 구도 설계자. 렌즈감을 미리 그립니다."},
      {name:"블록", tag:"블로킹 · 동선", desc:"인물 배치와 카메라 이동을 설계합니다. 액션의 공간감을 잡습니다."},
      {name:"무드", tag:"톤 · 분위기", desc:"명암과 색으로 감정을 먼저 그리는 무드보드형입니다."},
    ]},
    {key:"camera", title:"촬영", color:"#c47a2e", staff:[
      {name:"정우", tag:"정적 · 고정", desc:"삼각대 기반 안정적 프레이밍. 정갈한 대칭과 롱테이크를 선호합니다."},
      {name:"바람", tag:"핸드헬드 · 무빙", desc:"현장감 있는 움직임. 짐벌·핸드헬드로 몰입감을 만듭니다."},
      {name:"노을", tag:"자연광 · 저조도", desc:"가용광과 실루엣을 살리는 조명 감각. 골든아워를 사랑합니다."},
      {name:"망원", tag:"망원 · 얕은 심도", desc:"피사계심도로 인물을 분리. 압축된 원경을 즐깁니다."},
      {name:"광야", tag:"광각 · 공간감", desc:"넓은 화각으로 공간을 담습니다. 건축적 프레이밍이 특기."},
    ]},
    {key:"art", title:"아트디렉터", color:"#a85fc0", staff:[
      {name:"팔레트", tag:"색채 설계", desc:"장면별 컬러 스크립트를 짜는 색 전문. 감정을 색으로 번역합니다."},
      {name:"세트", tag:"프로덕션 디자인", desc:"공간과 소품으로 세계관을 구축합니다. 디테일에 집착합니다."},
      {name:"직조", tag:"의상 · 코스튬", desc:"의상으로 인물을 말하게 합니다. 질감과 실루엣에 민감합니다."},
      {name:"고증", tag:"시대 · 질감", desc:"특정 연대의 질감을 재현합니다. 필름 그레인과 소품 고증에 강합니다."},
    ]},
  ];
  function ensureCrewSel(){
    if(!projectMeta.crewSel){ projectMeta.crewSel={}; CREW_CATS.forEach(c=>{projectMeta.crewSel[c.key]=c.staff[0].name;}); }
  }
  function activeStaff(catKey){
    ensureCrewSel();
    const nm=projectMeta.crewSel[catKey]; if(!nm)return null;
    const cat=CREW_CATS.find(c=>c.key===catKey);
    return cat?cat.staff.find(s=>s.name===nm)||null:null;
  }
  function sbArtistBlock(){
    const s=activeStaff("storyboard"); if(!s)return "";
    return "\n스토리보드 작가 성향(그림 스타일·선·구도에 반드시 반영): "+s.name+" — "+s.tag+". "+s.desc;
  }
  function renderCrewPage(){
    const body=$("#cw-body"); if(!body)return;
    ensureCrewSel();
    let h="";
    CREW_CATS.forEach((cat,i)=>{
      h+='<div class="cw-cat"><div class="cw-cat-head"><span class="cw-cat-title">'+(i+1)+'. '+esc(cat.title)+'</span><span class="cw-cat-num">'+cat.staff.length+'명</span></div><div class="cw-grid">';
      cat.staff.forEach(s=>{
        const on=projectMeta.crewSel[cat.key]===s.name;
        h+='<div class="cw-card'+(on?" on":"")+'" data-cat="'+cat.key+'" data-name="'+esc(s.name)+'"><div class="cw-card-top"><div class="cw-ava" style="background:'+cat.color+'">'+esc(s.name.slice(0,1))+'</div>'+
           '<div style="flex:1"><div class="cw-card-name">'+esc(s.name)+'</div><div class="cw-card-tag">'+esc(s.tag)+'</div></div>'+(on?'<span class="cw-badge">참여 중</span>':'')+'</div>'+
           '<div class="cw-card-desc">'+esc(s.desc)+'</div>'+
           '<div class="cw-card-foot"><button class="cw-pick'+(on?" on":"")+'" data-pick>'+(on?"✓ 선택됨":"선택")+'</button><button class="cw-chat" data-cwchat="'+esc(cat.title+' · '+s.name)+'">대화</button></div></div>';
      });
      h+='</div></div>';
    });
    body.innerHTML=h;
    body.querySelectorAll(".cw-card [data-pick]").forEach(btn=>btn.addEventListener("click",()=>{
      const card=btn.closest(".cw-card"), k=card.dataset.cat, nm=card.dataset.name;
      projectMeta.crewSel[k]=(projectMeta.crewSel[k]===nm)?"":nm;
      persistLocal(); renderCrewPage();
      if(k==="storyboard")toast(nm?(nm+" 작가가 스토리보드 생성에 반영됩니다."):"스토리보드 작가 선택을 해제했습니다.");
    }));
    body.querySelectorAll("[data-cwchat]").forEach(b=>b.addEventListener("click",()=>toast(b.dataset.cwchat+" 스태프와의 대화는 준비 중입니다.")));
  }
  let cwPrevTreeCol=null;
  function cwReposition(){
    const cw=$("#crewpage"); if(!cw)return;
    if(!cw.classList.contains("show")){cw.style.left="";return;}
    const tree=$("#p-tree"); if(!tree){cw.style.left="0px";return;}
    cw.style.left=Math.max(0,Math.round(tree.getBoundingClientRect().right))+"px";
  }
  function openCrewPage(){
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    if($("#planpage").classList.contains("show"))closePlanPage();
    if($("#charpage").classList.contains("show"))closeCharPage();if($("#crewpage")&&$("#crewpage").classList.contains("show"))closeCrewPage();
    if($("#sw").classList.contains("show"))closeSceneWorkspace();
    $("#index").classList.add("hidden");
    if(cwPrevTreeCol===null)cwPrevTreeCol=collapsed.tree;
    collapsed.tree=false; normalize(); applyLayout();
    $("#crewpage").classList.add("show"); renderCrewPage(); renderTree();
    requestAnimationFrame(()=>cwReposition());
  }
  function closeCrewPage(){
    $("#crewpage").classList.remove("show"); $("#crewpage").style.left="";
    if(cwPrevTreeCol!==null){collapsed.tree=cwPrevTreeCol; cwPrevTreeCol=null; normalize(); applyLayout();}
  }
  { const b=$("#cw-back"); if(b)b.addEventListener("click",()=>{closeCrewPage(); openPlanPage();}); }
  function cpSave(){const a=active();if(a)a.charGraph={nodes:cpNodes,edges:cpEdges,pan:cpPan};}
  function cpNid(){return "cn"+(++cpUid);}
  function addCharNode(name,role,desc,x,y){
    const n={id:cpNid(),name:name||"새 인물",role:role||"",desc:desc||"",
      x:(x==null?(180-cpPan.x+cpNodes.length*26):x),y:(y==null?(120-cpPan.y+cpNodes.length*22):y)};
    cpNodes.push(n); cpRender(); cpSave(); return n;
  }
  function cpPortPos(n,out){return {x:n.x+(out?204:0),y:n.y+24};}
  function cpEdgePath(a,b){const dx=Math.max(40,Math.abs(b.x-a.x)*0.5);
    return "M"+a.x+","+a.y+" C"+(a.x+dx)+","+a.y+" "+(b.x-dx)+","+b.y+" "+b.x+","+b.y;}
  function cpRenderEdges(){
    let h="";
    cpEdges.forEach((e,i)=>{const f=cpNodes.find(n=>n.id===e.from),t=cpNodes.find(n=>n.id===e.to);
      if(!f||!t)return; h+='<path d="'+cpEdgePath(cpPortPos(f,true),cpPortPos(t,false))+'" data-edge="'+i+'"></path>';});
    if(cpConnect&&cpConnect.cur){const f=cpNodes.find(n=>n.id===cpConnect.from);
      if(f)h+='<path class="temp" d="'+cpEdgePath(cpPortPos(f,true),cpConnect.cur)+'"></path>';}
    cpEG.innerHTML=h; cpEG.setAttribute("transform","translate("+cpPan.x+","+cpPan.y+")");
  }
  function cpRender(){
    cpWorld.style.transform="translate("+cpPan.x+"px,"+cpPan.y+"px)";
    let h="";
    cpNodes.forEach(n=>{
      h+='<div class="cp-node" data-id="'+n.id+'" style="left:'+n.x+'px;top:'+n.y+'px">'+
         '<div class="cp-port in" data-port="in" data-id="'+n.id+'"></div>'+
         '<div class="cp-port out" data-port="out" data-id="'+n.id+'"></div>'+
         '<div class="cp-nhead"><span class="av">'+esc((n.name||"?").slice(0,1))+'</span>'+
           '<span class="nm" contenteditable="true" data-f="name">'+esc(n.name||"")+'</span>'+
           '<button class="del" title="삭제">×</button></div>'+
         '<div class="cp-nbody"><span class="lb">역할</span>'+
           '<div class="ed" contenteditable="true" data-f="role" data-ph="주연·조연·…">'+esc(n.role||"")+'</div>'+
           '<span class="lb">설명</span>'+
           '<div class="ed" contenteditable="true" data-f="desc" data-ph="성격·외형·관계">'+esc(n.desc||"")+'</div></div>'+
         '</div>';
    });
    cpWorld.innerHTML=h; cpRenderEdges();
    cpWorld.querySelectorAll(".cp-node").forEach(el=>{
      const id=el.dataset.id, n=cpNodes.find(x=>x.id===id); if(!n)return;
      el.querySelector(".del").addEventListener("click",ev=>{ev.stopPropagation();
        cpNodes=cpNodes.filter(x=>x.id!==id); cpEdges=cpEdges.filter(e=>e.from!==id&&e.to!==id); cpRender(); cpSave();});
      el.querySelectorAll("[contenteditable]").forEach(ed=>ed.addEventListener("blur",()=>{
        n[ed.dataset.f]=ed.innerText; if(ed.dataset.f==="name")el.querySelector(".av").textContent=(ed.innerText||"?").slice(0,1); cpSave();}));
      el.querySelector(".cp-nhead").addEventListener("mousedown",ev=>{
        if(ev.target.closest(".del,[contenteditable]"))return; ev.preventDefault();
        cpDragNode={id,ox:ev.clientX,oy:ev.clientY,nx:n.x,ny:n.y};});
      el.querySelector(".cp-port.out").addEventListener("mousedown",ev=>{ev.preventDefault();ev.stopPropagation();
        cpConnect={from:id,cur:cpPortPos(n,true)};});
    });
  }
  cpCanvas.addEventListener("mousedown",e=>{
    if(e.target.closest(".cp-node")||e.target.closest(".cp-port"))return;
    cpPanning={ox:e.clientX,oy:e.clientY,px:cpPan.x,py:cpPan.y}; cpCanvas.classList.add("panning");});
  window.addEventListener("mousemove",e=>{
    if(cpDragNode){const n=cpNodes.find(x=>x.id===cpDragNode.id);if(n){n.x=cpDragNode.nx+(e.clientX-cpDragNode.ox);n.y=cpDragNode.ny+(e.clientY-cpDragNode.oy);
      const el=cpWorld.querySelector('.cp-node[data-id="'+n.id+'"]');if(el){el.style.left=n.x+"px";el.style.top=n.y+"px";}cpRenderEdges();}return;}
    if(cpConnect){const r=cpCanvas.getBoundingClientRect();cpConnect.cur={x:e.clientX-r.left-cpPan.x,y:e.clientY-r.top-cpPan.y};cpRenderEdges();return;}
    if(cpPanning){cpPan.x=cpPanning.px+(e.clientX-cpPanning.ox);cpPan.y=cpPanning.py+(e.clientY-cpPanning.oy);
      cpWorld.style.transform="translate("+cpPan.x+"px,"+cpPan.y+"px)";cpRenderEdges();return;}});
  window.addEventListener("mouseup",e=>{
    if(cpDragNode){cpDragNode=null;cpSave();}
    if(cpConnect){const tgt=document.elementFromPoint(e.clientX,e.clientY),nd=tgt&&tgt.closest(".cp-node");
      if(nd&&nd.dataset.id!==cpConnect.from){const to=nd.dataset.id,from=cpConnect.from;
        if(!cpEdges.some(x=>x.from===from&&x.to===to)){cpEdges.push({from,to});cpSave();}}
      cpConnect=null;cpRender();}
    if(cpPanning){cpPanning=null;cpCanvas.classList.remove("panning");cpSave();}});
  $("#cp-back").addEventListener("click",closeCharPage);
  $("#cp-add").addEventListener("click",()=>addCharNode());
  $("#cp-seed").addEventListener("click",()=>{
    const {chars}=charLocSets(); let added=0;
    chars.forEach(c=>{if(!cpNodes.some(n=>n.name===c)){addCharNode(c);added++;}});
    toast(added?(added+"명을 불러왔습니다."):"새로 추가할 인물이 없습니다.");});

  /* ===== Helpers ===== */
  function esc(s){return String(s==null?"":s).replace(/[&<>]/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[m]));}
  function extractSVG(t){const m=t.match(/<svg[\s\S]*?<\/svg>/i);return m?m[0].replace(/<script[\s\S]*?<\/script>/gi,""):null;}
  function renderRich(t){return esc(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/\n/g,"<br>");}
  function normSec(v){const n=parseInt(String(v==null?"":v).replace(/[^0-9]/g,""),10);return isFinite(n)&&n>0?n:null;}

  /* ===== AI 어시스턴트 패널 ===== */
  /* AI 대화 기록 저장 (오케스트레이터 패널 + 홈 아이디어 대화). 백업·클라우드에도 함께 담긴다. */
  const CHAT_KEY="epicrew_chats.v1";
  function chatLoad(){ try{ const d=JSON.parse(Store.getItem(CHAT_KEY)||"null"); if(d&&typeof d==="object")return {panel:Array.isArray(d.panel)?d.panel:[],ideas:Array.isArray(d.ideas)?d.ideas:[]}; }catch(_){} return {panel:[],ideas:[]}; }
  function chatSave(d){ try{ d.panel=d.panel.slice(-300); d.ideas=d.ideas.slice(-50); Store.setItem(CHAT_KEY,JSON.stringify(d)); }catch(_){} }
  const AI_LS="epicrew_aipanel";
  let aiPanel={w:320,collapsed:false,model:""};
  let aiGateRefresh=null;
  try{ const d=JSON.parse(Store.getItem(AI_LS)||"null"); if(d&&typeof d==="object"){ if(typeof d.w==="number")aiPanel.w=Math.max(272,Math.min(572,d.w)); aiPanel.collapsed=!!d.collapsed; if(typeof d.model==="string")aiPanel.model=aiNormModel(d.model); } }catch(_){}
  function aiSave(){ try{Store.setItem(AI_LS,JSON.stringify(aiPanel));}catch(_){} }
  function aiCtxLabel(){
    try{
      if($("#castpage")&&$("#castpage").classList.contains("show"))return castView==="casting"?"인물 · 캐릭터 생성":(castView==="board"?"인물 · 캐릭터 보드":"인물 · 관계도");
      if($("#locpage")&&$("#locpage").classList.contains("show"))return locView==="gen"?"장소 · 장소 생성":"장소 · 장소 보드";
      if($("#sw")&&$("#sw").classList.contains("show")){
        const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId);
        return sc?("스토리보드 · S#"+sc.number):"스토리보드";
      }
      if($("#planpage")&&$("#planpage").classList.contains("show"))return "기획";
      if($("#crewpage")&&$("#crewpage").classList.contains("show"))return "크루";
      if($("#index")&&!$("#index").classList.contains("hidden"))return "홈";
      const a=active(); return a?("시나리오 · "+(a.name||"스토리")):"시나리오";
    }catch(_){ return "작업 중"; }
  }
  function updateAiCtx(){ const el=$("#ai-ctx-label"); if(el)el.textContent=aiCtxLabel(); }
  function applyAiPanel(){
    const w=aiPanel.collapsed?54:aiPanel.w;
    document.documentElement.style.setProperty("--aiw",w+"px");
    const p=$("#aipanel"); if(p)p.classList.toggle("collapsed",aiPanel.collapsed);
    updateAiCtx();
    if(typeof repositionOverlays==="function")repositionOverlays();
  }
  (function(){
    const p=$("#aipanel"); if(!p)return;
    const fold=$("#ai-fold"); if(fold)fold.addEventListener("click",()=>{ aiPanel.collapsed=true; aiSave(); applyAiPanel(); });
    const ex=$("#ai-expand"); if(ex)ex.addEventListener("click",()=>{ aiPanel.collapsed=false; aiSave(); applyAiPanel(); });
    const msel=$("#ai-model"); if(msel)msel.addEventListener("change",()=>{ aiPanel.model=msel.value; aiSave(); aiRenderGate(); });
    p.addEventListener("click",e=>{ if(aiPanel.collapsed&&!e.target.closest("#ai-gut")&&!e.target.closest(".fold")){ aiPanel.collapsed=false; aiSave(); applyAiPanel(); } });
    const gut=$("#ai-gut"); let drag=null;
    if(gut)gut.addEventListener("mousedown",e=>{ if(aiPanel.collapsed)return; drag={sx:e.clientX,w:aiPanel.w}; gut.classList.add("active"); document.body.style.userSelect="none"; e.preventDefault(); });
    window.addEventListener("mousemove",e=>{ if(!drag)return; aiPanel.w=Math.max(272,Math.min(572,drag.w+(drag.sx-e.clientX))); applyAiPanel(); });
    window.addEventListener("mouseup",()=>{ if(drag){drag=null; gut.classList.remove("active"); document.body.style.userSelect=""; aiSave();} });
    const log=$("#ai-log"), input=$("#ai-input");
    function aiAppend(cls,text){ const empty=log.querySelector(".ai-empty"); if(empty)empty.remove(); const d=document.createElement("div"); d.className="ai-msg "+cls; d.textContent=text; log.appendChild(d); log.scrollTop=log.scrollHeight; return d; }
    function aiHasKey(){ return !!(loadApiKeys().anthropic||"").trim(); }
    function aiSyncModelSelect(){ const sel=$("#ai-model"); if(!sel)return; sel.value=aiPanel.model||""; sel.classList.toggle("empty",!aiPanel.model); }
    function aiModelHTML(){ return '<div class="ai-gate"><div class="ai-gate-t">오케스트레이터 선택</div><p>이 프로젝트를 함께 연출할 모델을 선택하세요. 언제든 상단에서 바꿀 수 있어요.</p><div class="ai-gate-opts">'+
      '<button class="ai-gate-opt" data-aimodel="claude-opus-5-5"><b>Claude Opus 5.5</b><small>기본 추천 · 시나리오 보강, 장면 분할, 연출 설계</small></button>'+
      '<button class="ai-gate-opt" data-aimodel="claude-sonnet-5-5"><b>Claude Sonnet 5.5</b><small>빠르고 저렴 · 대화, 컷 수정, 맥락 질의</small></button>'+
      '<button class="ai-gate-opt" data-aimodel="claude-fable-5-1"><b>Claude Fable 5.1</b><small>최상위 모델 · 가장 높은 품질, 비용과 시간이 더 듦</small></button>'+
      '</div></div>'; }
    function aiGateHTML(){ return '<div class="ai-gate"><div class="ai-gate-t">오케스트레이터 연결</div><p>Claude API 키를 입력하면 이 패널에서 프로젝트 맥락을 아는 어시스턴트가 활성화돼요. 키는 이 브라우저에만 저장됩니다.</p><input type="password" id="ai-key-input" autocomplete="off" spellcheck="false" placeholder="sk-ant-..."><button id="ai-key-save">저장하고 시작</button><small>좌측 하단 ‘설정’에서도 입력할 수 있어요.</small></div>'; }
    function aiRenderGate(){
      aiSyncModelSelect();
      const hasMsg=!!log.querySelector(".ai-msg");
      const gate=log.querySelector(".ai-gate");
      if(!aiPanel.model){
        if(!gate||!gate.querySelector("[data-aimodel]")){ if(gate)gate.remove(); const empty=log.querySelector(".ai-empty"); if(empty)empty.remove(); log.insertAdjacentHTML("beforeend",aiModelHTML()); }
      }else if(!aiHasKey()){
        if(!gate||!gate.querySelector("#ai-key-input")){ if(gate)gate.remove(); const empty=log.querySelector(".ai-empty"); if(empty)empty.remove(); log.insertAdjacentHTML("beforeend",aiGateHTML()); }
      }else{
        if(gate)gate.remove();
        if(!hasMsg&&!log.querySelector(".ai-empty")){ log.innerHTML='<div class="ai-empty">'+(AI_MODELS[aiPanel.model]||"오케스트레이터")+' 연결됨.<br>현재 화면의 맥락을 이해하는 어시스턴트예요.<br>예: "이 장면 공간을 더 넓게 바꿔줘"</div>'; }
      }
      log.scrollTop=log.scrollHeight;
    }
    aiGateRefresh=aiRenderGate;
    log.addEventListener("click",e=>{
      const mo=e.target.closest("[data-aimodel]");
      if(mo){ aiPanel.model=mo.dataset.aimodel; aiSave(); toast((AI_MODELS[aiPanel.model]||"모델")+"를 오케스트레이터로 선택했습니다."); aiRenderGate(); return; }
      if(e.target.closest("#ai-key-save")){
        const inp=$("#ai-key-input"); const v=(inp&&inp.value||"").trim();
        if(!v){ if(inp)inp.focus(); return; }
        const k=loadApiKeys(); k.anthropic=v;
        try{Store.setItem(API_KEY_STORE,JSON.stringify(k));}catch(_){}
        toast("Claude API 키를 저장했습니다.");
        aiRenderGate();
        if(input)input.focus();
      }
    });
    log.addEventListener("keydown",e=>{ if(e.target.id==="ai-key-input"&&e.key==="Enter"){ e.preventDefault(); const b=$("#ai-key-save"); if(b)b.click(); } });
    let aiMsgs=[], aiBusyFlag=false;
    function aiLogSave(role,text){ const d=chatLoad(); d.panel.push({role,content:text,at:Date.now()}); chatSave(d); }
    (function restoreAiLog(){
      const past=chatLoad().panel; if(!past.length)return;
      past.forEach(m=>aiAppend(m.role==="user"?"user":"bot",m.content));
      aiMsgs=past.filter(m=>m.content&&!/^\(/.test(m.content)).slice(-20).map(m=>({role:m.role,content:m.content}));
      while(aiMsgs.length&&aiMsgs[0].role!=="user")aiMsgs.shift();
    })();
    function aiBuildContext(){
      const parts=[];
      parts.push("프로젝트: "+(projectTitle||"무제"));
      if(projectMeta.logline)parts.push("로그라인: "+projectMeta.logline);
      if(projectMeta.genre)parts.push("장르: "+projectMeta.genre);
      const a=active();
      if(a){
        parts.push("현재 스토리: "+(a.name||"스토리")+" · 장면 "+a.scenes.length+"개");
        const scl=a.scenes.map(sc=>"S#"+sc.number+" "+stripSlug(sc.title)+((a.cutsByScene[sc.id]||[]).length?(" (컷 "+(a.cutsByScene[sc.id]||[]).length+"개)"):"")).join(" / ");
        if(scl)parts.push("장면 목록: "+scl);
      }
      if($("#sw")&&$("#sw").classList.contains("show")&&a){
        const sc=a.scenes.find(x=>x.id===swSceneId);
        if(sc){
          const d=["지금 보는 장면: S#"+sc.number+" "+stripSlug(sc.title)];
          if(sc.characters)d.push("등장인물: "+sc.characters);
          if(sc.location)d.push("장소: "+sc.location);
          if(sc.look)d.push("장면 룩: "+sc.look);
          const cuts=(a.cutsByScene[sc.id]||[]);
          if(cuts.length)d.push("컷: "+cuts.map(c=>"컷"+c.number+"("+(c.shot||"?")+"/"+(c.camera||"?")+")").join(", "));
          parts.push(d.join(" · "));
        }
      }
      if(projectCast.chars.length)parts.push("등록 인물: "+projectCast.chars.map(c=>c.name+"("+(c.role==="lead"?"주연":c.role==="support"?"조연":"미배정")+")").join(", "));
      if(projectLocs.locs.length)parts.push("등록 장소: "+projectLocs.locs.map(l=>l.name+"("+(l.role==="main"?"주요":l.role==="sub"?"보조":"미배정")+")").join(", "));
      parts.push("사용자 화면 위치: "+aiCtxLabel());
      return parts.join("\n");
    }
    function callClaude(system,messages){ return aiRequest({system,messages,model:aiPanel.model}); }
    async function aiSend(){
      const t=(input.value||"").trim(); if(!t||aiBusyFlag)return;
      if(!aiPanel.model){ aiRenderGate(); toast("먼저 오케스트레이터를 선택하세요.",true); return; }
      input.value=""; aiAppend("user",t);
      aiMsgs.push({role:"user",content:t}); aiLogSave("user",t);
      if(aiMsgs.length>20)aiMsgs=aiMsgs.slice(-20);
      const thinking=aiAppend("bot","생각 중…");
      aiBusyFlag=true;
      try{
        const system="너는 EPICREW(단편영화 프리프로덕션 웹앱)의 오케스트레이터 어시스턴트다. 사용자의 프로젝트 상태가 아래에 주어진다. 이 맥락을 근거로 현재 화면과 작품에 맞게 한국어로 간결하고 실용적으로 답하라. 연출·시나리오·인물·장소에 대한 구체적 제안을 할 때는 근거를 짧게 덧붙여라.\n\n[프로젝트 상태]\n"+aiBuildContext();
        const res=await callClaude(system,aiMsgs);
        const text=(res.content||[]).filter(b=>b.type==="text").map(b=>b.text).join("\n").trim()||"(응답이 비어 있습니다)";
        thinking.textContent=text;
        aiMsgs.push({role:"assistant",content:text}); aiLogSave("assistant",text);
      }catch(err){
        if(err&&err.message==="NO_KEY"){
          thinking.textContent="Anthropic API 키가 없어요. 아래에 키를 입력하면 바로 시작할 수 있어요.";
          aiMsgs.pop(); aiRenderGate();
        }else{
          thinking.textContent="호출에 실패했습니다: "+(err&&err.message||"알 수 없는 오류");
          aiMsgs.pop();
        }
      }finally{
        aiBusyFlag=false; log.scrollTop=log.scrollHeight;
      }
    }
    const send=$("#ai-send"); if(send)send.addEventListener("click",aiSend);
    if(input)input.addEventListener("keydown",e=>{ if(e.key==="Enter"&&e.shiftKey){ e.preventDefault(); aiSend(); } });
    document.addEventListener("click",()=>updateAiCtx(),true);
    applyAiPanel();
    aiRenderGate();
  })();
  /* 데이터 패널(js/datapanel.js)에서 쓰는 도구 */
  window.EPI={toast,confirmDialog,persistLocal,showBusy,hideBusy,openSettings};
})();
