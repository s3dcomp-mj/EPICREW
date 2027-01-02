(function(){
  "use strict";

  /* ===== State ===== */
  // 새로 들어온 그림(Claude가 넣은 버전) 위 NEW 표시. 그 인물·장소·컷을 한 번 열어 보면 사라진다.
  const NEW_BADGE='<span class="new-badge" title="새로 들어온 그림. 한 번 열어 보면 사라져요">NEW</span>';
  const TL_H_MIN=180, TL_H_VER=2;   // 타임라인 처음(최소) 높이 · 높이 저장 버전. 시작 도중에도 tlLoadUI가 불려서 맨 위에 둔다
  let scenes=[], cutsByScene={}, selectedSceneId=null, lastSel=null, uid=0;
  let dragCut=null, editingSceneId=null;
  let renamingScene=null;
  let scenarios=[], activeId=null, renamingDocId=null, highlightOn=false, trash=[];
  let projectCast={chars:[],rels:[],relpos:{}};
  let projectLocs={locs:[]};
  let projectFiles={folders:[],items:[],trash:[]}, fpFolder=null, fpView=null, fpRen=null, fpSel=new Set(), fpAnchor=null;   // 라이브러리(폴더·파일 보관함, 모든 작품 공용)
  // 룩 가이드(아래 '룩 가이드' 블록) — 작품을 불러올 때부터 쓰므로 위에 둔다
  const FP_MEDIA="epicrew_media.", FP_MAX=50*1024*1024;
  const FP_KEY="epicrew_assets.v1"; projectFiles=fpLoad();   // 라이브러리 목록(공용)
  let lkView=null, lkTimer=0, lkBefore=null;
  const LK_MAX_REFS=12, LK_AI_REFS=4, LK_AI_PX=768;
  // 룩의 '피할 것'을 그림 만들 때 쓰는 법(프롬프트 블록에 함께 들어감)
  const LK_AVOID_RULE="그림을 만드는 모델에 네거티브 프롬프트 칸이 있으면 이 내용을 거기에 넣는다. 칸이 없으면 프롬프트에 '이런 것은 피할 것'이라는 문장으로 섞는다. 영어 그림 프롬프트(imgPrompt)를 쓸 때는 끝에 영어로 'Avoid: …' 한 문장을 붙인다";
  // 룩 가이드가 다루는 범위: 톤앤매너·질감·심도·조명·필름 그레인만. 화면비·해상도는 작품 설정에서 정하므로 룩에서는 참고하지도 적지도 않는다.
  const LK_SCOPE="룩 가이드는 톤앤매너, 조명, 카메라·렌즈, 심도·초점거리, 색 처리(로그·필름 스톡 느낌·계조), 질감(필름 그레인), 인물 표현(피부·실사 정도·분장·연기 톤)만 다룬다. 화면비·해상도·프레임 크기(예: 2.39:1, 시네마스코프, 16:9, 4K, 1080p)는 작품 설정을 따르므로 룩에서는 참고하지도 적지도 않는다";
  // 룩 글에서 화면비·해상도 말을 걷어 낸다(예전에 적힌 글이나 AI가 실수로 넣은 말도 그림 프롬프트에 섞이지 않게).
  function lkClean(t){ t=String(t||"");
    const spec=[/(?<![\d.:])(?:\d(?:\.\d{1,2})?|16|21|32)\s*[:：]\s*(?:1|2|3|4|5|9|16)(?![\d.:]|\s*(?:조명|키|라이팅|명암|대비|light|contrast))/g, /(?:아나모픽\s*)?시네마\s*스코프|cinema\s*scope|와이드\s*스크린|wide\s*screen|레터\s*박스|letter\s*box(?:ing)?|필러\s*박스|세로\s*(?:화면|영상)|가로\s*(?:화면|영상)/gi,
      /\b\d{3,4}\s*[x×]\s*\d{3,4}\b|\b\d{3,4}\s*[pP]\b|\b[2-8]\s*[kK]\b|\b(?:UHD|FHD|QHD|HD)\b|고\s*해상도|저\s*해상도|high[- ]?res(?:olution)?|low[- ]?res(?:olution)?|해상도|resolution|aspect\s*ratio|화면\s*비율?|화면비/gi];
    const tail="(?:\\s*(?:화면\\s*비율|화면비|비율|포맷|프레임|화면|format|frame|ratio))*(?:의|와|과|으로|로|인|에)?(?=[\\s,.)~]|$)";
    spec.forEach(r=>{ t=t.replace(new RegExp("(?:"+r.source+")"+tail,r.flags),""); });
    return t.replace(/\(\s*\)/g,"").replace(/\s*([,，、])\s*(?=[,，、.。]|$)/gm,"").replace(/^[\s,，、]+/gm,"").replace(/[ \t]{2,}/g," ").replace(/\s+([,.。])/g,"$1").trim(); }
  // 룩 항목(사용자 정리, 2026-12-17). 칸마다 비워 둬도 된다. 'etc'(그 밖에)는 예전 한 칸 설명을 옮겨 둔 곳이라 글이 있을 때만 보인다.
  // 두 묶음(사용자 결정, 2026-12-17): fix=항상 같게(영문 고정 문장 l.en으로 모든 컷 프롬프트 끝에 글자 그대로 붙음) / 아니면 컷에 맞게(기본 방향만, 컷마다 다시 씀).
  // 조명 분위기·대비는 2026-12-23부터 '항상 같게'(사용자 결정: 컷마다 다시 쓰면 무드가 약해짐). 빛의 방향·광원만 컷마다 정한다. was = 예전 칸 이름(옛 글에서 되살릴 때).
  const LK_PARTS=[
    {k:"light",fix:true,ui:"빛과 어둠",label:"조명 분위기 · 대비",was:"조명",hint:"전체 밝기 · 명암 대비 · 빛의 부드러움",ph:"예: 전체 대비 낮게, 검정은 살짝 띄우고, 약하고 부드러운 빛, 인물도 주변만큼 어둡게"},
    {k:"camera",fix:true,ui:"카메라와 렌즈",label:"카메라 · 렌즈",hint:"카메라·필름 종류 · 렌즈 성격(아나모픽, 보케, 왜곡)",ph:"예: 35mm 필름 카메라 느낌, 아나모픽 렌즈의 타원 보케, 가장자리 약한 왜곡"},
    {k:"color",fix:true,ui:"색 보정 느낌",label:"색 처리",hint:"로그·필름 스톡 느낌 · 계조 · 하이라이트",ph:"예: 로그로 찍어 보정한 듯한 넓은 계조, 필름 프린트 느낌, 부드럽게 넘어가는 하이라이트"},
    {k:"texture",fix:true,ui:"화면 질감",label:"질감",hint:"필름 그레인 · 선명도 · 빛 번짐",ph:"예: 고운 필름 그레인, 살짝 무른 선명도, 약한 할레이션"},
    {k:"people",fix:true,ui:"인물 표현",label:"인물 표현",hint:"피부 질감·톤 · 실사 정도 · 분장 · 연기 톤",ph:"예: 모공이 보이는 사실적인 피부, 옅은 분장, 절제된 표정 연기"},
    {k:"tone",ui:"색과 분위기",label:"톤앤매너",hint:"기본 팔레트 · 채도 · 색온도 · 분위기",ph:"예: 저채도 청록과 주황 대비, 차가운 색온도, 쓸쓸하고 조용한 분위기"},
    {k:"dof",ui:"초점과 흐림",label:"심도 · 초점거리",hint:"기본 경향 · 컷의 사이즈를 따라가요",ph:"예: 대체로 얕은 심도, 클로즈업은 망원 느낌, 풀샷은 표준 렌즈 느낌"}];
  const LK_FIX=LK_PARTS.filter(x=>x.fix), LK_FLEX=LK_PARTS.filter(x=>!x.fix);
  const LK_ETC={k:"etc",ui:"그 밖에",label:"그 밖에",hint:"예전 설명 · 위 칸으로 옮겨도 돼요"};
  // 화면에 보이는 순서와 쉬운 이름(ui). label은 프롬프트·저장 글에 쓰는 이름이라 바꾸지 않는다. 두 묶음과 영문은 화면에 보이지 않는다(사용자 결정, 2026-12-24).
  const LK_SHOW=["tone","light","color","texture","camera","dof","people"].map(k=>LK_PARTS.find(x=>x.k===k)).concat([LK_ETC]);
  function lkPlain(l){ const p=lkParts(l); return LK_SHOW.map(x=>p[x.k].trim()).filter(Boolean); }   // 이름표 없이 글만(미리 보기용)
  function lkParts(l){ const p=(l&&l.parts&&typeof l.parts==="object")?l.parts:{}; const o={}; LK_PARTS.concat([LK_ETC]).forEach(x=>{ o[x.k]=String(p[x.k]||""); }); return o; }
  // 항목 글을 프롬프트용 한 덩어리(desc)로 합친다: "톤앤매너: …" 줄들.
  function lkCompose(p){ return LK_PARTS.map(x=>{ const v=String(p[x.k]||"").trim(); return v?x.label.replace(" · ","·")+": "+v:""; }).filter(Boolean)
    .concat(String(p.etc||"").trim()?[String(p.etc).trim()]:[]).join("\n"); }
  // parts 없이 desc만 남은 룩(예전 앱이 저장하며 parts를 빠뜨린 경우 포함): "톤앤매너: …" 줄을 항목으로 되살린다.
  function lkPartsFromDesc(desc){ const o={}, rest=[], lab=t=>String(t).replace(/\s/g,"");
    String(desc||"").split("\n").forEach(line=>{ const m=line.match(/^\s*([^:：]{2,12})\s*[:：]\s*(.*)$/), x=m&&LK_PARTS.find(y=>lab(y.label)===lab(m[1])||y.was===lab(m[1]));
      if(x&&!o[x.k])o[x.k]=m[2].trim(); else if(line.trim())rest.push(line.trim()); });
    if(rest.length)o.etc=rest.join("\n"); return o; }
  function lkSetParts(l,p){ l.parts=lkParts({parts:p}); l.desc=lkCompose(l.parts); }
  // '항상 같게' 묶음: 한국어 글(+피할 것), 그 지문, 영문 고정 문장이 한국어보다 뒤처졌는지
  function lkFixedKo(l,noLight){ const p=lkParts(l);   // noLight: 조명이 이 묶음에 들어오기 전 글(예전 지문과 비교할 때)
    return LK_FIX.filter(x=>!(noLight&&x.k==="light")).map(x=>{ const v=lkClean(p[x.k]); return v?x.label.replace(" · ","·")+": "+v:""; }).filter(Boolean)
      .concat(lkClean(l&&l.avoid)?["피할 것: "+lkClean(l.avoid)]:[]).join("\n"); }
  function lkFixSig(l){ return ipHash(lkFixedKo(l)); }
  function lkEnStale(l){ return !!(l&&String(l.en||"").trim()&&l.enSig!==lkFixSig(l)); }
  // 조명이 '항상 같게'로 옮겨 오기 전에 쓴 영문이라 조명 분위기만 빠져 있는지
  function lkEnNoLight(l){ return lkEnStale(l)&&!!lkClean(lkParts(l).light)&&l.enSig===ipHash(lkFixedKo(l,true)); }
  // 지금 설명과 맞는 영문만. 설명을 고친 뒤의 옛 영문은 쓰지 않는다(화면에서 영문을 숨겨 사용자가 알 수 없으므로). 조명만 빠진 옛 영문은 조명을 따로 덧붙여 쓴다.
  function lkEnNow(l){ return l&&(!lkEnStale(l)||lkEnNoLight(l))?lkClean(l.en):""; }
  // 적용 룩의 영문 고정 문장(없으면 "")
  function lookFixedEn(){ return lkEnNow(curLook()); }
  // 컷의 그림 프롬프트 + 룩 고정 문장(복사·밖의 생성 사이트용 전체 프롬프트)
  function imgPromptFull(ip){ ip=String(ip||"").trim(); const en=lookFixedEn(); return ip&&en&&!ip.includes(en)?ip+"\n\n"+en:ip; }
  const lkAiCache={};
  const LK_ICON='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" stroke="none"/></svg>';
  const CUT_DEF_DUR=3;   // 길이를 정하지 않은 컷을 타임라인에서 몇 초로 칠지(컷 카드에도 흐리게 표시)
  let swSceneId=null;
  let swStage="storyboard";
  const SW_STAGE_LABEL={storyboard:"콘티",image:"이미지",video:"영상"};
  const SW_STAGE_SYS={
    storyboard:"너는 영화 콘티 아티스트다. 주어진 컷을 16:9 스토리보드 한 프레임 SVG로 그려라. viewBox=\"0 0 320 180\", 종이 질감의 옅은 회색 배경, 검정·회색 연필 선화로 인물/사물 구도와 블로킹, 카메라/동선은 화살표로 표시. 채색 없이 선화 위주. 절대 금지: 클래퍼보드(🎬)·카메라 등 어떤 아이콘, 상단 헤더바·제목바, 샷/렌즈/INT·EXT 등 라벨, 캡션·설명 텍스트, 워터마크, 테두리 안 글자. 오직 장면 구도만 그리고 프레임 안에 텍스트를 넣지 마라. 코드펜스·설명 없이 SVG만 출력.",
    image:"너는 AI 키프레임 아티스트다. 기준 스토리보드의 구도를 유지하면서 주어진 컷을 16:9 고품질 일러스트 한 장 SVG로 그려라. viewBox=\"0 0 320 180\", 분위기에 맞는 색감의 면·그라디언트와 인물/사물 실루엣, 조명·질감을 도형으로 표현. 절대 금지: 아이콘·클래퍼보드, 헤더바·제목바, 샷/라벨 텍스트, 캡션, 워터마크 등 프레임 안 모든 글자. 오직 이미지만. 코드펜스·설명 없이 SVG만 출력.",
    video:"너는 AI 영상 콘티 아티스트다. 기준 스틸 프레임에서 시작하는 모션을 16:9 SVG 한 프레임으로 표현하라. viewBox=\"0 0 320 180\", 기준 스틸과 같은 색감·구도, 카메라/피사체 움직임을 <animate> 또는 <animateTransform>로 은은하게 1~2개 넣어라. 절대 금지: 아이콘·클래퍼보드, 헤더바, 샷/라벨·캡션 등 프레임 안 모든 글자. 오직 화면만. 코드펜스·설명 없이 SVG만 출력."
  };
  function swCutArr(){const a=active();return (a&&a.cutsByScene[swSceneId])||[];}
  const SW_SETUP_KEYS=["timeOfday","weather","lighting","camera"];
  function ensureSceneSetup(sc){
    if(!sc.setup||typeof sc.setup!=="object")sc.setup={};
    SW_SETUP_KEYS.forEach(k=>{if(typeof sc.setup[k]!=="string")sc.setup[k]="";});
    // 예전 ‘장면 정보 수정’은 시간대·조명을 다른 칸(sc.time/lighting)에 적어 프롬프트에 닿지 않았다 → 한 번만 옮긴다
    [["time","timeOfday"],["lighting","lighting"]].forEach(([o,k])=>{ if(typeof sc[o]!=="string")return; if(!sc.setup[k].trim())sc.setup[k]=sc[o]; delete sc[o]; });
    return sc.setup;
  }
  /* ===== 장면 설정 =====
     장면의 모든 컷이 함께 쓰는 기본값. 시간대·날씨·조명·카메라 움직임은 sc.setup, 장면 룩은 sc.look에 저장한다.
     스토리보드 위쪽에서 바로 고치고, 컷 생성·프롬프트·그림·영상 요청에 [장면 설정]으로 들어간다(sceneSetTxt).
     one:true = 고르면 값을 바꾸고, 아니면 쉼표로 덧붙인다. */
  const SC_SET=[
    {k:"timeOfday",label:"시간대",ph:"예: 늦은 밤",one:true,opts:["새벽","아침","낮","오후","해질녘","밤","깊은 밤"]},
    {k:"weather",label:"날씨",ph:"예: 비",one:true,opts:["맑음","흐림","비","눈","안개","바람","실내라 상관없음"]},
    {k:"lighting",label:"조명",ph:"예: 책상 스탠드 하나만 켜진 어두운 사무실",opts:["자연광","부드러운 빛","강한 명암","역광","전체적으로 밝게","전체적으로 어둡게","실내 전등","네온"]},
    {k:"camera",label:"카메라 움직임",ph:"예: 대체로 고정, 마지막에만 천천히 다가가기",opts:["고정","천천히 다가가기","천천히 물러나기","인물 따라가기","옆으로 이동","좌우로 돌리기","핸드헬드(흔들림)","위에서 내려다보기"]},
    {k:"look",label:"장면 룩",ph:"비워 두면 작품 룩 그대로",opts:["따뜻하게","차갑게","채도 낮게","선명하고 밝게","어둡고 무겁게","빛바랜 회상처럼","꿈처럼 흐릿하게"]}];
  function scSetGet(sc,k){ return String((k==="look"?sc.look:ensureSceneSetup(sc)[k])||"").trim(); }
  function scSetPut(sc,k,v){ if(k==="look")sc.look=v; else ensureSceneSetup(sc)[k]=v; }
  // 이 작품에서 쓰는 칸(웹툰은 카메라가 움직이지 않으니 적어 둔 값이 있을 때만)
  function scSetList(sc){ return SC_SET.filter(x=>x.k!=="camera"||cutWord()!=="칸"||scSetGet(sc,"camera")); }
  function scSetBlank(sc){ return scSetList(sc).filter(x=>!scSetGet(sc,x.k)); }
  function sceneSetTxt(sc,noLook){
    const p=SC_SET.filter(x=>!(noLook&&x.k==="look")).map(x=>{ const v=scSetGet(sc,x.k); return v?"- "+x.label+": "+v:""; }).filter(Boolean);
    return p.length?"\n\n[장면 설정 — 이 장면의 모든 "+cutWord()+"에 공통. 작품 룩([룩 가이드])과 부딪히면 장면 설정을 따른다. 카메라 움직임은 장면의 기본이라, "+cutWord()+"에 카메라가 따로 적혀 있으면 그쪽을 따른다]\n"+p.join("\n"):"";
  }
  // 장면 설정 지문: 설정이 바뀌면 예전 설정으로 쓴 그림 프롬프트를 알아챈다(imgPromptStale)
  function sceneSig(sc){ return ipHash(SC_SET.map(x=>scSetGet(sc,x.k)).join("\u0001")); }
  function sceneOfCut(c){ for(const d of scenarios)for(const sc of d.scenes||[])if(((d.cutsByScene||{})[sc.id]||[]).includes(c))return sc; return null; }
  function sceneRefBlock(sc,look){   // look: 룩 테스트처럼 적용 룩이 아닌 룩으로 만들 때
    const parts=[];
    if(sc.characters)parts.push("등장인물: "+sc.characters);
    if(sc.location)parts.push("장소: "+sc.location);
    return (parts.length?("\n장면 레퍼런스(모든 컷 공통): "+parts.join(" · ")):"")+sceneSetTxt(sc)+assetSheetBlock(sc,look);
  }
  /* ===== 시리즈 공용 어셋 자동 첨부 =====
     작품(=시리즈)에 한 번 등록한 인물·장소·시리즈 스타일을, 장면의 '등장인물'·'장소' 이름으로 찾아
     컷 생성·룩·스토리보드/이미지 생성 요청에 자동으로 붙인다. (데이터는 이름으로만 연결 — 따로 저장하지 않음) */
  function assetNames(s){ return String(s||"").split(/[,，·、\/]|\s및\s|\s와\s|\s과\s/).map(x=>x.replace(/\(.*?\)/g,"").trim()).filter(Boolean); }
  function assetMatch(list,name){
    const n=String(name||"").trim(); if(!n)return null;
    let hit=list.find(x=>(x.name||"").trim()===n); if(hit)return hit;
    hit=list.filter(x=>{const m=(x.name||"").trim(); return m.length>=2&&(n.includes(m)||m.includes(n)&&n.length>=2);});
    return hit.length===1?hit[0]:(hit.sort((a,b)=>(b.name||"").length-(a.name||"").length)[0]||null);
  }
  function sceneAssets(sc,look){
    const chars=[], missing=[];
    if(!sc)return {chars,missing,loc:null,style:"",props:[]};
    const cl=(typeof projectCast!=="undefined"&&projectCast&&projectCast.chars)||[];
    const ll=(typeof projectLocs!=="undefined"&&projectLocs&&projectLocs.locs)||[];
    assetNames(sc.characters).forEach(n=>{ const c=assetMatch(cl,n); if(c){ if(!chars.includes(c))chars.push(c); } else if(!missing.includes(n))missing.push(n); });
    let loc=null;
    if((sc.location||"").trim()){
      loc=assetMatch(ll,sc.location);
      if(!loc){ const cand=ll.filter(l=>(l.name||"").trim().length>=2&&sc.location.includes(l.name.trim())).sort((a,b)=>b.name.length-a.name.length); loc=cand[0]||null; }
    }
    const style=(typeof projectMeta!=="undefined"&&projectMeta)?lookPromptText(look):"";   // 룩 가이드에서 적용한 룩
    const props=[]; sceneProps(sc).forEach(n=>{ const x=assetMatch(assetList("prop"),n); if(x&&!props.includes(x))props.push(x); });
    return {chars,missing,loc,style,props};
  }
  function assetSheetBlock(sc,look){
    const a=sceneAssets(sc,look), p=[];
    const fa=frameAspect(sc); p.push("[화면비] "+fa.raw+" — 모든 컷·이미지·영상의 구도를 이 비율 기준으로 잡을 것");
    if(a.style)p.push("[룩 가이드 — 작품 공통 룩. '항상 같게'는 모든 컷에 똑같이, '컷에 맞게'는 그 방향 안에서 컷마다 맞춰 반드시 지킬 것. 장면 룩이 따로 있으면 이 위에 덧붙여 따른다. 화면비는 위 [화면비]만 따르고 룩에서 가져오지 않는다]\n"+a.style);
    if(a.chars.length)p.push("[등장인물 시트 — 외형·의상·헤어를 모든 컷에서 똑같이 유지]\n"+a.chars.map(c=>"- "+c.name+": "+(String(c.prompt||"").trim()||"(묘사 없음)")).join("\n"));
    if(a.loc)p.push("[장소 시트 — 공간 구조·소품·분위기를 유지]\n- "+a.loc.name+": "+(String(a.loc.prompt||"").trim()||"(묘사 없음)"));
    if(a.props.length)p.push("[소품 시트 — 나오는 컷에서 같은 물건으로 유지]\n"+a.props.map(x=>"- "+x.name+": "+(String(x.prompt||"").trim()||"(묘사 없음)")).join("\n"));
    return p.length?"\n\n"+p.join("\n\n"):"";
  }
  // 화면에 보여 줄 '자동 첨부' 줄
  function assetChipsHTML(sc,inline){
    const a=sceneAssets(sc), chips=[], pv=x=>x.img?' data-aspv="1" title=""':'';   // 빈 title: 줄 전체 안내 말풍선이 그림을 가리지 않게
    a.chars.forEach(c=>chips.push('<span class="as-chip"'+pv(c)+'><i class="as-th">'+(c.img?'<img src="'+c.img+'" alt="">':(c.svg||''))+'</i>'+esc(c.name)+'</span>'));
    if(a.loc)chips.push('<span class="as-chip loc"'+pv(a.loc)+'><i class="as-th">'+(a.loc.img?'<img src="'+a.loc.img+'" alt="">':(a.loc.svg||''))+'</i>'+esc(a.loc.name)+'</span>');
    a.props.forEach(x=>chips.push('<span class="as-chip"'+pv(x)+'><i class="as-th">'+(x.img?'<img src="'+x.img+'" alt="">':'')+'</i>'+esc(x.name)+'</span>'));
    if(a.style){ const cl=curLook(); chips.push('<span class="as-chip sty" title="룩 가이드에서 적용한 룩">룩 · '+esc((cl&&cl.name)||"룩")+'</span>'); }
    const miss=a.missing.length?'<span class="as-miss" data-goassets="1" title="눌러서 어셋에 추가하면 이 장면 컷에 자동으로 붙어요">어셋에 없음: '+esc(a.missing.join(", "))+'</span>':'';
    if(!chips.length&&!miss)return "";
    if(inline)return '<div class="as-row inline" title="이 장면 컷에 자동으로 붙는 인물·장소·스타일">'+chips.join("")+miss+'</div>';
    return '<div class="as-row"><span class="as-lbl">자동으로 붙는 것</span>'+(chips.join("")||'<span class="as-none">없음</span>')+miss+'</div>';
  }
  // 인물·장소·소품 이름표에 마우스를 올리면 대표 그림을 크게 보여 준다
  { let pv=null, on=null;
    const hide=()=>{ on=null; if(pv)pv.hidden=true; };
    const place=()=>{ if(!on||!on.isConnected){ hide(); return; } const r=on.getBoundingClientRect(), w=pv.offsetWidth, h=pv.offsetHeight;
      pv.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+"px";
      pv.style.top=(r.bottom+8+h<=innerHeight-8?r.bottom+8:Math.max(8,r.top-h-8))+"px"; };
    document.addEventListener("mouseover",e=>{
      const c=e.target.closest&&e.target.closest("[data-aspv]"); if(c===on)return; if(!c){ hide(); return; }
      const im=c.querySelector("img"); if(!im){ hide(); return; }
      if(!pv){ pv=document.createElement("div"); pv.id="as-pv"; pv.innerHTML='<img alt=""><div></div>'; pv.firstChild.addEventListener("load",place); document.body.appendChild(pv); }
      on=c; pv.classList.toggle("sm",!!c.closest(".scene.card")); pv.firstChild.src=im.src; pv.lastChild.textContent=c.dataset.aspv==="1"?"":c.dataset.aspv; pv.hidden=false; place(); });
    ["mousedown","scroll","wheel"].forEach(k=>document.addEventListener(k,hide,true));
    document.documentElement.addEventListener("mouseleave",hide); }
  /* ===== 프롬프트에 쓰인 어셋 표시 (2026-12-22, 탑뷰 방식) =====
     프롬프트 위에는 쓰인 인물·장소·소품의 작은 그림을 줄지어 보이고, 글 안의 이름(또는 @이름)은 작은 그림이 붙은 이름표로 보인다.
     저장하는 글은 그대로다. 글칸(textarea)을 .ap로 감싸 두고, 쓰지 않을 때만 이름표가 있는 보기(.ap-v)를 대신 보여 준다. 누르면 글칸으로 바뀐다.
     글칸에서 @를 치면 어셋을 골라 넣을 수 있다. */
  function apAll(){ return [["인물",projectCast.chars],["장소",projectLocs.locs],["소품",assetList("prop")]].flatMap(([k,l])=>(l||[]).filter(x=>(x.name||"").trim()).map(x=>({k,x,n:x.name.trim()}))); }
  // 글을 [글자 | {m:쓴 글자, a:어셋}] 조각으로 나눈다. @이름은 어디서나, @ 없는 이름은 두 글자 이상이고 낱말이 시작되는 곳에서만 찾는다.
  function apParts(text){
    text=String(text||""); const all=apAll().sort((a,b)=>b.n.length-a.n.length); if(!all.length||!text)return text?[text]:[];
    const q=a=>a.n.replace(/[.*+?^${}()|[\]\\]/g,"\\$&"), end=a=>/[A-Za-z0-9]$/.test(a.n)?"(?![A-Za-z0-9])":"";
    const long=all.filter(a=>a.n.length>1), re=new RegExp("@(?:"+all.map(a=>q(a)+end(a)).join("|")+")"+(long.length?"|(?<![\\p{L}\\p{N}@])(?:"+long.map(a=>q(a)+end(a)).join("|")+")":""),"giu");
    const out=[]; let i=0; for(const m of text.matchAll(re)){ const w=m[0].replace(/^@/,"").toLowerCase(), a=all.find(z=>z.n.toLowerCase()===w); if(!a)continue; if(m.index>i)out.push(text.slice(i,m.index)); out.push({m:m[0],a}); i=m.index+m[0].length; }
    if(i<text.length)out.push(text.slice(i)); return out;
  }
  function apHTML(text){ return apParts(text).map(t=>typeof t==="string"?esc(t):t.a.x.img?'<span class="ap-c" data-aspv="'+fpA(t.a.k+" · "+t.a.n)+'"><img src="'+t.a.x.img+'" alt="">'+esc(t.m)+'</span>':esc(t.m)).join(""); }
  // 이 장면에 붙는 어셋 + 글에서 부른 어셋 → [{k,x,n}]
  function apUsed(sc,text){
    const s=sceneAssets(sc), out=[], add=(k,x)=>{ if(x&&!out.some(o=>o.x===x))out.push({k,x,n:(x.name||"").trim()}); };
    s.chars.forEach(x=>add("인물",x)); add("장소",s.loc); s.props.forEach(x=>add("소품",x)); apParts(text).forEach(t=>{ if(t.a)add(t.a.k,t.a.x); }); return out;
  }
  function apThumbs(list,max){ const a=list.filter(o=>o.x.img), m=max&&a.length>max?max-1:a.length;
    return a.slice(0,m).map(o=>'<span class="ap-t" data-aspv="'+fpA(o.k+" · "+o.n)+'"><img src="'+o.x.img+'" alt="'+fpA(o.k+" "+o.n)+'" draggable="false"></span>').join("")+(a.length>m?'<span class="ap-more">+'+(a.length-m)+'</span>':''); }
  // 장면에 없는데 글에서 부른 어셋의 시트 글(할 일에 덧붙인다)
  function apExtraBlock(sc,text){ const has=apUsed(sc,""), more=apUsed(sc,text).filter(o=>!has.some(h=>h.x===o.x));
    return more.length?"\n\n[글에서 부른 어셋 시트 — 그 이름이 나오는 곳에서 똑같이 유지]\n"+more.map(o=>"- "+o.k+" "+o.n+": "+(String(o.x.prompt||"").trim()||"(묘사 없음)")).join("\n"):""; }
  // 밖에 붙여 넣을 때는 "(@이름)" 표시를 뺀다
  function apStrip(text){ return apParts(text).reduce((o,t)=>o+(typeof t==="string"?t:t.m[0]==="@"&&/\($/.test(o)?"\u0001":t.m),"").replace(/\s*\(\u0001\)/g,"").replace(/\u0001/g,""); }
  function apPaint(ta){ const w=ta&&ta.closest(".ap"); if(!w)return; w.classList.toggle("none",!ta.value.trim()); w.querySelector(".ap-v").innerHTML=apHTML(ta.value); }
  function apWrap(inner,text){ return '<div class="ap'+(String(text||"").trim()?"":" none")+'"><div class="ap-v">'+apHTML(text)+'</div>'+inner+'</div>'; }
  function apEdit(ta){ const w=ta.closest(".ap"); if(w)w.classList.add("ed"); ta.focus(); ta.setSelectionRange(ta.value.length,ta.value.length); }
  { let menu=null, cur=null;   // @ 고르기
    const close=()=>{ if(menu)menu.hidden=true; cur=null; };
    const pick=i=>{ const c=cur, o=c&&c.list[i]; if(!o)return; close(); const ta=c.ta; ta.setRangeText("@"+o.n,c.from,ta.selectionStart,"end"); ta.dispatchEvent(new Event("input",{bubbles:true})); ta.focus(); };
    const show=ta=>{ const m=/@([^\s@]*)$/.exec(ta.value.slice(0,ta.selectionStart)); if(!m){ close(); return; }
      const w=m[1].toLowerCase(), list=apAll().filter(o=>o.n.toLowerCase().includes(w)).slice(0,8); if(!list.length){ close(); return; }
      if(!menu){ menu=document.createElement("div"); menu.id="ap-menu"; document.body.appendChild(menu); menu.addEventListener("mousedown",e=>{ e.preventDefault(); const b=e.target.closest("[data-i]"); if(b)pick(+b.dataset.i); }); }
      cur={ta,list,from:ta.selectionStart-m[0].length,i:0}; menu.innerHTML=list.map((o,i)=>'<button data-i="'+i+'"'+(i?"":' class="on"')+'>'+(o.x.img?'<img src="'+o.x.img+'" alt="">':'<i></i>')+'<span>'+esc(o.n)+'</span><em>'+o.k+'</em></button>').join("");
      menu.hidden=false; const r=ta.getBoundingClientRect(), h=menu.offsetHeight; menu.style.left=Math.max(8,Math.min(r.left,innerWidth-menu.offsetWidth-8))+"px"; menu.style.top=(r.bottom+4+h<innerHeight?r.bottom+4:Math.max(8,r.top-h-4))+"px"; };
    const inAp=t=>t&&t.tagName==="TEXTAREA"&&!t.readOnly&&t.closest(".ap");
    document.addEventListener("input",e=>{ if(inAp(e.target))show(e.target); });
    document.addEventListener("keydown",e=>{ if(!cur||e.target!==cur.ta||e.isComposing)return; const n=cur.list.length;
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){ cur.i=(cur.i+(e.key==="ArrowDown"?1:n-1))%n; menu.querySelectorAll("button").forEach((b,i)=>b.classList.toggle("on",i===cur.i)); }
      else if(e.key==="Enter"||e.key==="Tab")pick(cur.i); else if(e.key==="Escape")close(); else return;
      e.preventDefault(); e.stopPropagation(); },true);
    document.addEventListener("focusin",e=>{ if(inAp(e.target))e.target.closest(".ap").classList.add("ed"); });
    document.addEventListener("focusout",e=>{ const w=e.target.closest&&e.target.closest(".ap"); if(!w||e.target.tagName!=="TEXTAREA")return; close(); w.classList.remove("ed"); apPaint(e.target); });
    ["scroll","wheel"].forEach(k=>document.addEventListener(k,e=>{ if(menu&&!menu.contains(e.target)&&e.target!==(cur&&cur.ta))close(); },true));
    document.addEventListener("click",e=>{ const v=e.target.closest&&e.target.closest(".ap-v"); if(!v||String(getSelection()))return; const ta=v.parentNode.querySelector("textarea"); if(ta&&!ta.readOnly)apEdit(ta); }); }
  /* ===== 에피소드(=스토리 문서) 표시 이름 =====
     작품 = 시리즈, 작품 안의 스토리 문서 = 에피소드. 순서대로 1화, 2화… 로 부른다.
     예전 기본 이름('스토리 1' 등)은 숨기고 '1화'만 보여 준다. 사용자가 지은 이름은 '1화 · 이름'. */
  /* ===== 작품 유형(포맷)별 구조 =====
     저장 형식은 하나(작품 > 문서들 > 장면 > 컷)이고, 유형에 따라 '문서' 단계의 이름·숨김, 컷/칸 이름, 영상 단계, 기본 화면비만 달라진다.
     그래서 유형을 바꿔도 데이터는 그대로다. projectMeta.format 이 비어 있으면(예전 작품) 드라마 롱폼처럼 '화'로 보인다. */
  const FORMATS={
    film_short:  {desc:"한 편으로 끝나는 짧은 영화",label:"영화 · 단편",       unit:"",     cut:"컷", aspect:"2.39:1 (시네마스코프)", tree:"작품 > 장면 > 컷"},
    film_feature:{desc:"긴 영화 · 장면을 시퀀스로 묶어요",label:"영화 · 장편",       unit:"시퀀스", cut:"컷", aspect:"2.39:1 (시네마스코프)", tree:"작품 > 시퀀스 > 장면 > 컷"},
    drama_short: {desc:"1~3분짜리 짧은 화 여러 개",label:"드라마 · 숏폼",     unit:"화",    cut:"컷", aspect:"9:16 (세로)", tree:"시리즈 > 화 > 장면 > 컷"},
    drama_long:  {desc:"30분 이상 긴 화 여러 개",label:"드라마 · 롱폼",     unit:"화",    cut:"컷", aspect:"16:9", tree:"시리즈 > 화 > 장면 > 컷"},
    anim_short:  {desc:"한 편으로 끝나는 짧은 애니",label:"애니메이션 · 숏",   unit:"",     cut:"컷", aspect:"16:9", tree:"작품 > 장면 > 컷"},
    anim_long:   {desc:"여러 화로 된 시리즈",label:"애니메이션 · 롱",   unit:"화",    cut:"컷", aspect:"16:9", tree:"시리즈 > 화 > 장면 > 컷"},
    ad:          {label:"광고",              unit:"버전",  cut:"컷", aspect:"16:9", tree:"작품 > 버전 > 장면 > 컷"},
    webtoon:     {label:"웹툰",              unit:"화",    cut:"칸", aspect:"세로 스크롤 (웹툰)", tree:"시리즈 > 화 > 장면 > 칸", noVideo:true}
  };
  const FORMAT_KEYS=Object.keys(FORMATS);
  function fmtKey(){ const k=(typeof projectMeta!=="undefined"&&projectMeta&&projectMeta.format)||""; return FORMATS[k]?k:""; }
  function fmt(){ return FORMATS[fmtKey()]||FORMATS.drama_long; }
  function cutWord(){ return fmt().cut; }
  // 화면에 보이는 번호 표기(2026-12-16 사용자 결정): 장면 S01, 컷 C01 (웹툰은 칸 01). 데이터·시나리오 글의 'S#1.' 제목 줄은 그대로.
  function scNo(n){ return "S"+String(n==null||n===""?"":n).padStart(2,"0"); }
  function cutNo(n){ return (cutWord()==="칸"?"칸 ":"C")+String(n==null?"":n).padStart(2,"0"); }
  function scLabelText(t){ return String(t||"").replace(/S#\s*(\d+)/g,(m,n)=>scNo(n)); }
  function unitGroupLabel(){ const u=fmt().unit; return u==="화"?"에피소드":(u||"시나리오"); }
  function unitNoLabel(n){ const u=fmt().unit;
    if(u==="화")return n+"화";
    if(u)return u+" "+n;
    return scenarios.length>1?("시나리오 "+n):"시나리오"; }
  function formatOptionsHTML(sel){ return '<option value="">선택 안 함</option>'+FORMAT_KEYS.map(k=>'<option value="'+k+'"'+(k===sel?" selected":"")+'>'+FORMATS[k].label+'</option>').join(""); }
  // 유형 바꾸기: 화면비가 비어 있으면 그 유형의 기본값으로 채운다.
  function setProjectFormat(k){
    const prev=FORMATS[projectMeta.format], cur=String(projectMeta.aspect||"").trim();
    projectMeta.format=FORMATS[k]?k:"";
    // 화면비가 비어 있거나 이전 유형의 기본값 그대로면 새 유형의 기본값으로 바꾼다(직접 고친 값은 유지).
    if(FORMATS[k]&&(!cur||(prev&&cur===prev.aspect)))projectMeta.aspect=FORMATS[k].aspect;
  }
  /* ===== 화면비 → 생성 프레임 =====
     작품 정보의 화면비(사용자가 고른 값)를 숫자로 읽어 스토리보드·이미지·영상 생성의 프레임 비율과 프롬프트에 자동 적용한다. */
  // sc를 주면 그 장면에서 따로 고른 화면비(sc.aspect)가 우선, 없으면 작품 화면비(작품 만들 때 고른 값)가 기본.
  function frameAspect(sc){
    const raw=String((sc&&sc.aspect)||(projectMeta&&projectMeta.aspect)||"").trim();
    const m=raw.match(/(\d+(?:\.\d+)?)\s*[:：x×]\s*(\d+(?:\.\d+)?)/);
    let w=16,h=9;
    if(m&&+m[1]>0&&+m[2]>0){ w=+m[1]; h=+m[2]; }
    else if(/세로\s*스크롤/.test(raw)||(!raw&&fmt().cut==="칸")){ w=4; h=5; }
    const r=w/h, vw=r>=1?320:Math.round(320*r), vh=r>=1?Math.round(320/r):320;
    const label=(m?(m[1]+":"+m[2]):(w+":"+h))+(r<1?" 세로":"");
    return {w,h,r,vw,vh,label,raw:raw||label};
  }
  function applyFrameAspect(sc){ const f=frameAspect(sc); try{ document.documentElement.style.setProperty("--frame-ar",f.w+" / "+f.h); }catch(_){} }
  function stageSys(stage,sc){
    const f=frameAspect(sc);
    return SW_STAGE_SYS[stage].replace(/16:9/g,f.label).replace('viewBox=\"0 0 320 180\"','viewBox=\"0 0 '+f.vw+' '+f.vh+'\"');
  }
  function epIsDefaultName(n){ n=String(n||"").trim(); return !n||/^스토리\s*\d*$/.test(n)||/^\d+\s*화$/.test(n)||/^(에피소드|시퀀스|버전|시나리오)\s*\d*$/.test(n); }
  function epNo(doc){ const i=scenarios.indexOf(doc); return i<0?0:i+1; }
  // nameFull: 목록에서 이름 전체를 직접 바꾼 문서(2026-12-16 사용자 요청) → 번호 없이 적은 이름 그대로 보인다.
  function epLabel(doc){ if(!doc)return ""; if(doc.nameFull&&String(doc.name||"").trim())return doc.name.trim();
    const no=unitNoLabel(epNo(doc)); return epIsDefaultName(doc.name)?no:(no+" · "+doc.name.trim()); }
  function ensureCutPipe(cut){
    if(!cut.pipe)cut.pipe={};
    ["storyboard","image","video"].forEach(k=>{const s=cut.pipe[k]||{};const n={versions:Array.isArray(s.versions)?s.versions:[],lockedId:s.lockedId||null};
      if(typeof s._view==="number")n._view=s._view;   // 지금 보고 있는 버전(← → 넘기기) 유지. 예전엔 여기서 지워져 버전이 안 넘어갔다
      cut.pipe[k]=n;});
    return cut.pipe;
  }
  // 확정 기능은 없앴다: 각 단계의 대표 그림 = 가장 최근에 추가된 버전. (예전 데이터의 lockedId 값은 지우지 않고 그대로 두되 쓰지 않는다)
  function repVer(s){return (s&&Array.isArray(s.versions)&&s.versions.length)?s.versions[s.versions.length-1]:null;}
  function lockedVer(pipe,stage){return repVer(pipe&&pipe[stage]);}
  function stageLabel(s){return SW_STAGE_LABEL[s]||s;}
  function setSWStage(stage){
    swStage=stage;
    renderSWStepper();
    if(typeof renderSBBoard==="function")renderSBBoard();
  }
  function renderSWStepper(){
    const cuts=swCutArr();
    const anyLocked=st=>cuts.some(c=>c.pipe&&repVer(c.pipe[st]));
    const locked={storyboard:anyLocked("storyboard"),image:anyLocked("image"),video:anyLocked("video")};
    document.querySelectorAll("#sw-stepper .sw-step").forEach(b=>{
      const st=b.dataset.stage;
      b.classList.toggle("active",st===swStage);
      b.classList.toggle("done",locked[st]);
      b.classList.remove("locked");
      if(st==="video"){ b.hidden=!!fmt().noVideo; const ar=b.previousElementSibling; if(ar&&ar.classList.contains("sw-steparrow"))ar.hidden=!!fmt().noVideo; }
    });
    if(fmt().noVideo&&swStage==="video")setSWStage("image");
  }
  let projectTitle="";
  let atScene={};   // 화마다 마지막으로 보던 장면 {화 id: 장면 id}. 스토리·스토리보드·영상 생성이 함께 쓴다(sceneAt)
  let projectMeta={genre:"",logline:"",cast:"",aspect:"",resolution:"",runtime:""};
  // 새 id: 시간+순번+임의 글자. 예전엔 순번만 써서(새로고침하면 다시 100001부터) 다른 시나리오와 id가 겹쳤고,
  // 그러면 새 시나리오를 열어도 예전 시나리오의 장면이 보였다.
  const nid=p=>p+Date.now().toString(36)+(++uid).toString(36)+Math.random().toString(36).slice(2,5);
  const collapsed={tree:false,scenario:false,scenes:false};
  collapsed.tree=true;   // 왼쪽 메뉴는 늘 아이콘 줄만. 옆 목록은 따로 있는 칸(#fside)이다
  const widths={tree:0,scenario:0,scenes:0};
  const ORDER=["tree","scenario","scenes"];
  const treeOpen=new Set();
  const MIN=220, FOLD_W=50;
  const FOLD_BY={tree:52};   // 왼쪽 메뉴 = 1차 메뉴(아이콘 줄, 52px) + 2차 메뉴. 접으면 1차만 남는다
  function foldW(k){return FOLD_BY[k]||FOLD_W;}
  const MAXW={tree:420};

  /* ===== Elements ===== */
  const $=s=>document.querySelector(s);
  const ws=$("#workspace");
  const pTree=$("#p-tree"), pScenario=$("#p-scenario"), pScenes=$("#p-scenes");
  const treeBody=$("#tree-body");
  const editor=ScriptEditor.init($("#editor"));   // 문단 모양 편집기(js/script-editor.js). textarea처럼 value·selectionStart를 쓴다
  const scenesBody=$("#scenes-body");
  const sceneCount=$("#scene-count");
  const btnAnalyze=$("#btn-analyze");
  const seltool=$("#seltool");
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
  /* ===== AI 사용 비용 표시 =====
     Claude를 부르는 작업마다 화면 아래에 작은 팝업을 띄운다.
     - 시작할 때: 보내는 글의 길이로 계산한 '예상 비용'
     - 끝났을 때: API 응답의 usage(입력·출력 토큰)로 계산한 '실제 비용'과 오늘 누적
     단가는 Anthropic 공식 가격(1백만 토큰당 달러, 2026-12 기준), 원화는 고정 환율로 대략 환산한다.
     여러 번 호출하는 작업(AI 채팅의 도구 실행 등)은 aiCostBegin()~aiCostEnd() 사이를 한 작업으로 묶는다. */
  const AI_PRICE={"claude-opus-5-5":{in:4,out:20},"claude-sonnet-5-5":{in:2,out:10},"claude-fable-5-1":{in:10,out:50},
    "claude-opus-5":{in:5,out:25},"claude-opus-4-8":{in:5,out:25},"claude-sonnet-5":{in:2,out:10},"claude-haiku-5-5":{in:0.1,out:0.5}};
  const AI_WEB_SEARCH_USD=0.01;     // 웹 검색 1회 ($10 / 1,000회)
  const USD_KRW=1450;               // 원화 환산용 대략 환율
  const AI_EST_OUT=2000;            // 예상 출력 토큰 (생각 + 답변, 작업마다 다름)
  const AI_USAGE_KEY="epicrew_aiusage.v1";
  function aiPrice(m){ return AI_PRICE[m]||AI_PRICE[AI_DEFAULT_MODEL]; }
  function aiKrw(usd){ const w=usd*USD_KRW; if(!w)return "0원"; return (w<1?"1원 미만":(w<10?w.toFixed(1):Math.round(w).toLocaleString("ko-KR"))+"원"); }
  function aiCostUsd(model,u){
    const p=aiPrice(model); if(!u)return 0;
    const inTok=(u.input_tokens||0)+(u.cache_creation_input_tokens||0)*1.25+(u.cache_read_input_tokens||0)*0.1;
    const web=((u.server_tool_use||{}).web_search_requests||0)*AI_WEB_SEARCH_USD;
    return inTok/1e6*p.in+(u.output_tokens||0)/1e6*p.out+web;
  }
  // 입력 토큰 추정: 한글은 대략 글자당 1토큰, 그 밖은 3.5글자당 1토큰. 실제 값과 비교해 보정 비율을 계속 맞춘다.
  function aiUsageStore(){ try{ const d=JSON.parse(Store.getItem(AI_USAGE_KEY)||"null"); if(d&&typeof d==="object")return d; }catch(_){} return {}; }
  function aiEstInTokens(body){
    // 그림(base64)은 글자 수 대신 한 장에 약 1,600토큰으로 센다(룩 가이드 참고 이미지 등)
    let imgs=0; const t=JSON.stringify(body).replace(/"data":"[A-Za-z0-9+\/=]{200,}"/g,()=>{ imgs++; return '""'; }); let ko=0; for(let i=0;i<t.length;i++){ const c=t.charCodeAt(i); if(c>=0xAC00&&c<=0xD7A3)ko++; }
    const raw=ko+(t.length-ko)/3.5;
    const r=Number(aiUsageStore().ratio)||1;
    return Math.round(raw*Math.max(0.3,Math.min(3,r))+ (body.tools?body.tools.length*120:0) + imgs*1600);
  }
  function aiRecordUsage(usd,estIn,realIn){
    const d=aiUsageStore(), today=new Date().toLocaleDateString("sv-SE");
    if(d.day!==today){ d.day=today; d.usd=0; d.calls=0; }
    d.usd=(d.usd||0)+usd; d.calls=(d.calls||0)+1;
    if(estIn>0&&realIn>0){ const r0=Number(d.ratio)||1, rNow=r0*realIn/estIn; d.ratio=Math.round((r0*0.6+rNow*0.4)*1000)/1000; }
    try{ Store.setItem(AI_USAGE_KEY,JSON.stringify(d)); }catch(_){}
    return d.usd;
  }
  // 팝업
  let aiCostCur=null;
  function aiCostWrap(){ let w=document.getElementById("aicost"); if(!w){ w=document.createElement("div"); w.id="aicost"; document.body.appendChild(w); } return w; }
  function aiJobLabel(){
    const b=document.getElementById("busy"), m=document.getElementById("busy-msg");
    let t=(b&&!b.hidden&&m)?(m.textContent||""):"";
    t=t.replace(/\s*(하는|는)?\s*중입니다[….]*\s*$/,"").replace(/[….]+$/,"").trim();
    return t||"AI 작업";
  }
  function aiCostBegin(label){
    const el=document.createElement("div"); el.className="aicost-pop run";
    el.addEventListener("click",()=>el.remove());
    aiCostWrap().appendChild(el);
    const job={label:label||aiJobLabel(),el,est:0,usd:0,inTok:0,outTok:0,calls:0,model:"",failed:false};
    aiCostCur=job; aiCostRender(job); return job;
  }
  function aiCostRender(job){
    const run=job.el.classList.contains("run");
    let h='<div class="ac-t">'+esc(job.label)+(job.model?' <span>· '+esc(AI_MODELS[job.model]||job.model)+'</span>':'')+'</div>';
    if(run) h+='<div class="ac-v">예상 약 '+aiKrw(job.est)+(job.multi?'부터':'')+(job.calls?' · 지금까지 '+aiKrw(job.usd):'')+'<span class="ac-spin"></span></div>';
    else if(job.cancelled&&!job.calls) h+='<div class="ac-v">취소 · 비용 없음</div>';
    else if(job.failed&&!job.calls) h+='<div class="ac-v">실패 · 비용 없음</div>';
    else h+='<div class="ac-v"><b>실제 '+aiKrw(job.usd)+'</b> <span class="ac-s">(예상 '+aiKrw(job.est)+')</span></div>'+
      '<div class="ac-s">입력 '+job.inTok.toLocaleString("ko-KR")+' · 출력 '+job.outTok.toLocaleString("ko-KR")+' 토큰'+(job.calls>1?' · '+job.calls+'회 호출':'')+'</div>'+
      '<div class="ac-s">오늘 누적 '+aiKrw(Number(aiUsageStore().usd)||0)+' · 1달러≈'+USD_KRW.toLocaleString("ko-KR")+'원</div>';
    job.el.innerHTML=h;
  }
  function aiCostEnd(job){
    job=job||aiCostCur; if(!job)return;
    if(aiCostCur===job)aiCostCur=null;
    job.el.classList.remove("run"); aiCostRender(job);
    setTimeout(()=>{ job.el.classList.add("out"); setTimeout(()=>job.el.remove(),400); }, job.calls?9000:4000);
  }

  const AI_CANCELLED="사용자가 취소했습니다.";
  async function aiRequest(o){
    const key=(loadApiKeys().anthropic||"").trim();
    if(!key)throw new Error("NO_KEY");
    const model=aiNormModel(o.model)||aiModel();
    const body={model,max_tokens:o.maxTokens||16000,messages:o.messages,fallbacks:"default"};
    if(o.system)body.system=o.system;
    if(o.tools&&o.tools.length)body.tools=o.tools;
    // 비용 표시: 진행 중인 작업이 없으면 이 호출 하나를 작업으로 삼는다.
    if(aiCostCur&&aiCostCur.cancelled)throw new Error(AI_CANCELLED);
    const own=!aiCostCur, job=aiCostCur||aiCostBegin();
    const estIn=aiEstInTokens(body), p=aiPrice(model);
    const estUsd=estIn/1e6*p.in+Math.min(body.max_tokens,AI_EST_OUT)/1e6*p.out;
    if(!job.calls||own)job.est+=estUsd; job.model=model; aiCostRender(job);
    // 작업마다 처음 한 번, 예상 비용을 보여 주고 진행할지 묻는다.
    if(!job.asked){
      job.asked=true;
      const ok=await confirmDialog("["+job.label+"] "+(AI_MODELS[model]||model)+"\n예상 비용: 약 "+aiKrw(job.est)+(job.multi?" 부터 (단계가 많으면 늘어날 수 있어요)":"")+
        "\n오늘 누적: "+aiKrw(Number(aiUsageStore().usd)||0)+"\n\n진행할까요?","진행");
      if(!ok){ job.cancelled=true; if(own)aiCostEnd(job); throw new Error(AI_CANCELLED); }
    }
    try{
      const res=await fetch(AI_ENDPOINT,{
        method:"POST",
        headers:{"x-api-key":key,"anthropic-version":"2023-06-01","anthropic-beta":"server-side-fallback-2026-07-01",
          "anthropic-dangerous-direct-browser-access":"true","content-type":"application/json"},
        body:JSON.stringify(body)});
      if(!res.ok){ const tx=await res.text().catch(()=>""); throw new Error(aiErrorText(res.status,tx)); }
      const data=await res.json();
      const u=data.usage||{}, realModel=data.model||model, usd=aiCostUsd(realModel,u);
      job.calls++; job.usd+=usd; job.model=realModel;
      job.inTok+=(u.input_tokens||0)+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0); job.outTok+=(u.output_tokens||0);
      aiRecordUsage(usd,estIn,(u.input_tokens||0)+(u.cache_creation_input_tokens||0)+(u.cache_read_input_tokens||0));
      aiCostRender(job);
      if(data.stop_reason==="refusal")throw new Error("AI가 이 요청을 처리하지 않았습니다. 표현을 바꿔 다시 시도해 보세요.");
      return data;
    }catch(e){ job.failed=true; throw e; }
    finally{ if(own)aiCostEnd(job); }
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
  function toast(msg,err){
    // AI 작업을 비용 확인 창에서 취소한 경우는 오류가 아니라 안내로 보여 준다.
    if(typeof msg==="string"&&msg.indexOf("사용자가 취소했습니다")>=0){ msg="취소했습니다. 비용은 나가지 않았어요."; err=false; }
    const el=$("#toast");el.textContent=msg;el.classList.toggle("err",!!err);
    el.classList.add("show");clearTimeout(toastT);toastT=setTimeout(()=>el.classList.remove("show"),2600);}
  let busyN=0;
  function showBusy(msg){busyN++; const m=$("#busy-msg"); if(m)m.textContent=msg||"작업 중…"; const b=$("#busy"); if(b)b.hidden=false;}
  function hideBusy(){busyN=Math.max(0,busyN-1); if(busyN<=0){busyN=0; const b=$("#busy"); if(b)b.hidden=true;}}
  const loadingHTML=t=>'<div class="loading"><span class="spin"></span>'+t+'</div>';

  /* ===== Char count + scenario highlight ===== */

  /* 브라우저가 로그인 칸이 아닌 글칸에 이메일을 넣는 것 막기(2026-12-23, 기획 '목표 길이' 칸에 로그인 이메일이 저장됨).
     근본 원인은 index.html에서 로그인 칸을 <form>으로 묶어 없앴고, 여기는 확장 프로그램 등까지 막는 마지막 안전장치다.
     직접 치거나 붙여넣은 글에는 inputType이 있고 자동으로 채운 값에는 없다 → 자동으로 들어온 이메일이면 저장되기 전에 원래 값으로 되돌린다. */
  { const last=new WeakMap(), isText=t=>t instanceof HTMLTextAreaElement||(t instanceof HTMLInputElement&&/^(text|search)$/.test(t.type));
    window.addEventListener("focusin",e=>{ const t=e.target; if(!isText(t))return; last.set(t,t.value); if(!t.hasAttribute("autocomplete"))t.setAttribute("autocomplete","off"); },true);
    window.addEventListener("input",e=>{ const t=e.target; if(!isText(t))return;
      if(!e.inputType&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t.value.trim())){ t.value=last.has(t)?last.get(t):t.defaultValue; e.stopImmediatePropagation(); return; }
      last.set(t,t.value); },true); }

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

  /* 사이드바형 펼침/접힘 툴팁 */
  const TIPNAME={tree:"메뉴",scenario:"스토리",scenes:"장면",cuts:"컷"};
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
  const isHdrLine=ScriptEditor.isHead, isDivLine=ScriptEditor.isDiv;
  function updateHighlight(){
    const sc=scenes.find(s=>s.id===(highlightOn?selectedSceneId:edRead?null:stId));
    editor.setDim(sc?sceneRange(sc):null);
    queueSync();
  }
  /* 시나리오를 볼 때의 두 가지 상태 (2026-12-22)
     - 읽는 중(edRead): 휠로 넘기는 동안. 모든 글이 또렷하고, 장면 리스트의 표시가 읽는 자리를 따라간다.
     - 쓰는 중: 글을 누르거나 쓰거나 리스트에서 장면을 고른 뒤. 그 장면만 또렷하고, 장면 리스트에 그 장면이 표시된다.
     접은 장면(foldIds)은 화면에서만 감춘다. 저장하는 글과 데이터에는 아무것도 남기지 않는다. */
  var stPropFor=null, stKind="prop", stDraw=false, scView="card", foldHit=false, edRead=true, foldIds=new Set(), rdAt=0, rdRaf=0;
  try{ if(localStorage.getItem("epicrew2.scview.v1")==="list")scView="list"; }catch(_){}
  function applyFolds(){
    const heads=sceneHeaderPositions(editor.value), ok=heads.length&&heads.length===scenes.length;
    editor.setFolds(ok?scenes.map(s=>({shut:foldIds.has(s.id),sum:s.summary||""})):null);
  }
  function setRead(on){ if(edRead===on)return; edRead=on; if(on&&highlightOn){ selectedSceneId=null; highlightOn=false; } editor.setDim(null); renderThings(); if(!on)updateHighlight(); }
  function readAt(){ rdRaf=0; editor.stickHead(); const y=editor.scrollTop, k=editor.headAt(y+Math.min(y,editor.clientHeight*.35)); if(k!==rdAt){ rdAt=k; if(edRead&&scenes.length){ stId=scenes[Math.max(0,k)].id; renderThings(); markRow(true); } } }
  editor.addEventListener("scroll",()=>{ if(!rdRaf)rdRaf=requestAnimationFrame(readAt); });
  editor.addEventListener("wheel",()=>setRead(true),{passive:true});
  // 제목 줄 왼쪽 화살표: 접기·펴기 (커서는 건드리지 않는다)
  editor.addEventListener("mousedown",e=>{
    const h=e.target.closest&&e.target.closest(".k-head.fd"); if(!h||e.clientX-h.getBoundingClientRect().left>=22)return;
    e.preventDefault(); e.stopImmediatePropagation(); foldHit=true; setTimeout(()=>{ foldHit=false; },400);   // 이어지는 click이 접은 장면을 도로 펴지 않게
    const sc=scenes[[...editor.querySelectorAll(".k-head")].indexOf(h)]; if(!sc)return;
    if(!foldIds.delete(sc.id)){ foldIds.add(sc.id); if(sc.id===stId)setRead(true); } applyFolds(); readAt();
  });
  function scrollEditorToScene(){
    requestAnimationFrame(()=>{
      const sc=highlightOn&&scenes.find(s=>s.id===selectedSceneId), r=sc&&sceneRange(sc), m=r&&editor.lineAt(r.start); if(!m)return;
      // 장면을 편집기 가운데에 놓는다. 화면보다 긴 장면은 제목이 위에서 1/5쯤에 오게 한다
      m.classList.remove("stk"); const top=editor.headTop(m), H=editor.clientHeight; let n=m, end=m;
      while((n=n.nextElementSibling)&&!n.classList.contains("k-head"))if(!n.matches(".k-blank,.hid"))end=n;
      const target=Math.max(0,top-Math.max(H*.2,(H-(end.offsetTop+end.offsetHeight-top))/2)); editor.stickHead();
      try{ editor.scrollTo({top:target,behavior:"smooth"}); }
      catch(_){ editor.scrollTop=target; }
    });
  }
  editor.addEventListener("input",()=>{updateHighlight();const a=active&&active();if(a)a.text=editor.value;});
  function clearSceneSel(){
    if(!selectedSceneId&&!highlightOn)return;
    selectedSceneId=null;highlightOn=false;
   
    renderScenes();renderCuts();updateHighlight();
  }
  editor.addEventListener("mousedown",clearSceneSel);
  

  /* ===== Scenario editor toolbar (size / align / color) ===== */
  let edStyle={size:17,align:"left"};
  function applyEdStyle(st){
    edStyle={...edStyle,...(st||{})};
    const lh=Math.round(edStyle.size*1.9)+"px";
    editor.style.fontSize=edStyle.size+"px";
    editor.style.lineHeight=lh;
    editor.style.textAlign=edStyle.align;
    editor.parentNode.classList.toggle("al-left",edStyle.align==="left"||edStyle.align==="justify"); editor.repaint();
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
    const a=active(); if(a)a.text=ta.value; updateHighlight();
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
    const caret=renumberScenesInText(before+out.join("\n")).length;   // 바꾼 문단 끝에서 이어 쓰게
    ta.selectionStart=ta.selectionEnd=caret;
    try{ta.focus({preventScroll:true});}catch(_){ta.focus();}
    ta.scrollTop=st;
    updateHighlight();
  }
  document.querySelectorAll(".ptool[data-para]").forEach(b=>b.addEventListener("click",()=>applyParaType(b.dataset.para)));
  let edTheme="dark";
  function applyEdTheme(t){
    edTheme=t||"dark";
    const w=document.querySelector(".editor-wrap"), f=$("#scnfull");
    [w,f].forEach(el=>{if(!el)return;el.classList.remove("th-pc","th-letter");if(edTheme==="pc")el.classList.add("th-pc");else if(edTheme==="letter")el.classList.add("th-letter");});
  }
  $("#ed-theme").addEventListener("change",e=>{applyEdTheme(e.target.value);editor.repaint();sfEditor.repaint();});

  /* ===== 스토리 전체화면(확대) ===== */
  const sfEditor=ScriptEditor.init($("#sf-editor"));
  const sfStyle=()=>{ sfEditor.style.fontSize=edStyle.size+"px"; sfEditor.style.textAlign=edStyle.align; sfEditor.repaint(); };
  function openScnFull(){
    const a=active();
    $("#sf-title").textContent=a?epLabel(a):"스토리";
    sfEditor.value=editor.value; sfEditor.resetHistory();
    $("#sf-size").textContent=edStyle.size;
    $("#scnfull").classList.add("show");
    const th=$("#ed-theme"); if(th)th.value=edTheme;
    applyEdTheme(edTheme); sfStyle();
    requestAnimationFrame(()=>sfEditor.focus());
  }
  function closeScnFull(){
    editor.value=sfEditor.value;
    const a=active(); if(a)a.text=editor.value;
    updateHighlight();
    $("#scnfull").classList.remove("show");
  }
  $("#btn-expand").addEventListener("click",openScnFull);
  $("#sf-back").addEventListener("click",closeScnFull);
  sfEditor.addEventListener("input",()=>{editor.value=sfEditor.value;const a=active();if(a)a.text=editor.value;updateHighlight();});
  $("#sf-dec").addEventListener("click",()=>{applyEdStyle({size:Math.max(11,edStyle.size-1)});sfStyle();$("#sf-size").textContent=edStyle.size;});
  $("#sf-inc").addEventListener("click",()=>{applyEdStyle({size:Math.min(28,edStyle.size+1)});sfStyle();$("#sf-size").textContent=edStyle.size;});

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
  $("#btn-load").addEventListener("click",()=>pickFiles($("#file-load")));
  $("#file-load").addEventListener("change",e=>{
    const f=e.target.files&&e.target.files[0]; if(!f)return;
    const r=new FileReader();
    r.onload=async()=>{
      // 지금 작품에 이미 글이나 장면이 있으면 덮어쓰기 전에 확인한다(다른 작품은 건드리지 않음).
      saveActiveFromUI();
      if(scenarios.some(s=>(s.text||"").trim()||(s.scenes||[]).length)&&
         !(await confirmDialog("지금 작품의 시나리오와 장면을 불러온 파일 내용으로 바꿉니다. 계속하시겠습니까?")))return;
      let d={};
      try{
        d=JSON.parse(r.result);
        if(Array.isArray(d.scenarios)&&d.scenarios.length){
          scenarios=d.scenarios.map(s=>({id:s.id||nid("doc"),name:s.name||"스토리",nameFull:!!s.nameFull,text:s.text||"",
            scenes:Array.isArray(s.scenes)?s.scenes:[],cutsByScene:s.cutsByScene&&typeof s.cutsByScene==="object"?s.cutsByScene:{},
            style:s.style||{size:14,align:"left"}}));
          fixDupIds();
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
        const o=newScenarioObj("스토리 1"); o.text=r.result; scenarios=[o]; activeId=o.id; d={};
      }
      uid+=100000; treeOpen.add("grp-scn"); treeOpen.add(activeId);
      if(Array.isArray(d.trash)&&d.trash.length)trash=d.trash;   // 파일에 휴지통이 없으면 지금 휴지통 유지
      loadActiveIntoUI(); renderTree(); persistLocal();
      toast("스토리를 불러왔습니다."+(scenes.length?" (장면 "+scenes.length+"개)":""));
    };
    r.readAsText(f); e.target.value="";
  });

  /* ===== Scene analysis ===== */
  const SCENE_SYS="너는 영화 스토리를 장면 단위로 분해하는 분석가다. 입력 스토리를 장면별로 나눠라. "+
    "각 객체 키: number(정수), title(슬러그라인, 예 'S#1. 장소 / 시간'), summary(한 문장 요약), "+
    "description(2문장 이내의 핵심 인물·동선), "+
    "characters(이 장면에 등장하는 인물 이름들을 쉼표로), location(이 장면의 장소/로케이션), "+
    "startText(이 장면의 시작 = 슬러그라인(제목 줄)의 첫 글자다. 제목 줄(예 'S#1. …')의 첫 8~16자를 공백·줄바꿈 포함 원문 그대로 발췌하라. 본문이 아니라 반드시 제목 줄에서 시작. 절대 수정·요약 금지). "+
    "반드시 JSON 배열만 출력. 마크다운·코드펜스·여분 텍스트 금지.";
  function normScenes(arr){ return (Array.isArray(arr)?arr:[]).filter(s=>s&&typeof s==="object").map((s,i)=>({id:nid("s"),number:s.number||i+1,title:s.title||("S#"+(s.number||i+1)),
    summary:s.summary||"",description:s.description||"",characters:s.characters||"",location:s.location||"",
    status:"준비",startText:s.startText||""})); }
  btnAnalyze.addEventListener("click",()=>{
    if(!editor.value.trim()){toast("먼저 스토리를 작성하세요.",true);return;}
    if(textBlocks(editor.value).length){ splitByHeads(); return; }   // 제목 줄(S#)이 있으면 AI 없이 바로
    openRoute(btnAnalyze,"장면으로 나누기",{todo:delegateScenes,api:analyzeScenes});
  });
  async function analyzeScenes(){
    const text=editor.value.trim();
    if(!text){toast("먼저 스토리를 작성하세요.",true);return;}
    if(textBlocks(editor.value).length){ await splitByHeads(); return; }
    if(scenes.length>0 && !(await confirmDialog("장면을 다시 나누면 지금 장면과 컷은 휴지통으로 옮겨집니다(휴지통에서 되살릴 수 있어요). 계속하시겠습니까?")))return;
    btnAnalyze.classList.add("loading"); btnAnalyze.disabled=true;
    blurActiveEditable();
    scenesBody.innerHTML=loadingHTML("장면을 분할하는 중…");
    showBusy("스토리를 장면으로 분할하는 중입니다…");
    try{
      const o=await callClaude("다음 스토리를 장면(Scene) 단위로 분할해줘.\n\n"+text, SCENE_SYS);
      const arr=parseArray(o);
      scenes=normScenes(arr);
      if(active()&&(active().scenes||[]).length)trashSceneSet(trash,active());
      cutsByScene={};selectedSceneId=null;
      if(active()){active().scenes=scenes;active().cutsByScene=cutsByScene; adoptAISplit(active(),scenes);}
      renderScenes();renderCuts();updateHighlight();updateAnalyzeBtn();
      toast(scenes.length+"개 장면으로 분할했습니다.");
    }catch(e){
      if(e&&e.message===AI_CANCELLED){ renderScenes(); toast("장면 나누기를 취소했습니다."); return; }
      scenesBody.innerHTML='<div class="empty"><div class="big">분석에 실패했습니다</div><div class="sub">'+esc(e.message)+' — 잠시 후 다시 시도하세요.</div></div>';
      toast("장면 나누기 실패: "+e.message,true);
    }finally{btnAnalyze.classList.remove("loading"); btnAnalyze.disabled=false; hideBusy();}
  }

  /* ===== S# 제목 줄 = 장면 (2026-12-13) =====
     시나리오 글은 그대로 하나. 글 속 'S#1 …' 같은 제목 줄이 곧 장면의 시작이다.
     글을 고칠 때마다 앱이 제목 줄로 장면을 다시 찾고, 예전 장면과 짝지어(같은 글 → 같은 제목 → 비슷한 글 순서)
     장면 id를 그대로 이어 준다. 컷·그림은 장면 id를 따라가므로 사라지지 않는다.
     - scene.src  : 마지막으로 맞춘 그 장면 글(제목 줄 포함). 짝짓기에 쓴다.
     - scene.base : 컷을 만들 때(또는 '이대로 쓰기'를 누를 때)의 글. src와 다르면 '글 바뀜'.
     - doc.sync   : 이 방식으로 맞추는 중인 문서(true). 제목 줄이 없는 예전 문서는 예전 방식 그대로.
     - doc.gone   : 글에서 제목 줄이 사라졌지만 컷이 있는 장면 [{scene, after}]. 사용자가 고를 때까지 컷과 함께 남겨 둔다. */
  const HEAD_NUM_RE=/^[ \t]*(?:s\s*#?\s*\d+|#\s*\d+|장면\s*\d+|씬\s*\d+)\s*[.)\-·:]?\s*/i;
  function cmpKey(t){ return String(t||"").replace(HEAD_NUM_RE,"").replace(/\s+/g," ").trim(); }
  function headKey(t){ return cmpKey(String(t||"").split("\n")[0]).replace(/[\s.\/\-·,]+/g,""); }
  function textBlocks(full){
    const heads=sceneHeaderPositions(full);
    return heads.map((st,i)=>{ const en=i+1<heads.length?heads[i+1]:full.length; const text=full.slice(st,en).replace(/\s+$/,"");
      const nl=text.indexOf("\n"); return {start:st,end:en,text,head:(nl<0?text:text.slice(0,nl)).trim(),body:(nl<0?"":text.slice(nl+1)).trim()}; });
  }
  function bigrams(t){ const s=cmpKey(t).replace(/\s/g,"").slice(0,3000), m=new Map(); for(let i=0;i<s.length-1;i++){const g=s.substr(i,2);m.set(g,(m.get(g)||0)+1);} return {m,n:Math.max(0,s.length-1)}; }
  function dice(A,B){ if(!A.n||!B.n)return 0; let hit=0; A.m.forEach((c,g)=>{const d=B.m.get(g); if(d)hit+=Math.min(c,d);}); return 2*hit/(A.n+B.n); }
  function locFromHead(h){ return cmpKey(h).replace(/\s*[-–—\/]\s*(낮|밤|아침|저녁|새벽|오후|오전|해질녘|황혼|DAY|NIGHT)[^-–—\/]*$/i,"").replace(/^\((?:현재|과거|회상)\)\s*/,"").trim(); }
  function charsFromBody(body){
    const out=[], add=n=>{ n=n.replace(/\(.*?\)/g,"").trim(); if(n&&n.length<=10&&!out.includes(n))out.push(n); };
    body.split("\n").forEach(l=>{ const m=l.match(/^\s*([^\s:：(（][^:：]{0,11}?)\s*(?:\([^)]*\))?\s*[:：]/); if(m&&!/^(쪽지|자막|TV|라디오|N|E|NA|V\.?O)$/i.test(m[1].trim()))add(m[1]); });
    const cl=(projectCast&&projectCast.chars)||[];
    cl.forEach(c=>{ const nm=(c.name||"").trim(); if(nm.length>=2&&body.includes(nm))add(nm); });
    return out.join(", ");
  }
  function cutsOf(doc,s){ return ((doc.cutsByScene||{})[s.id]||[]).length; }
  let softGone={};   // 컷 없는 채로 글에서 사라진 장면(이번 사용 중에만 기억: 제목 줄을 다시 쓰면 요약 등이 돌아온다)
  // old: 예전 장면 목록(+사라진 장면), blocks: 지금 글의 장면 덩어리 → 각 덩어리에 짝지은 예전 장면(없으면 null)
  function matchScenes(old,blocks){
    const res=blocks.map(()=>null), used=new Set();
    const take=(i,s)=>{res[i]=s;used.add(s);};
    // 1) 글이 그대로인 장면
    blocks.forEach((b,i)=>{ const k=cmpKey(b.text); const s=old.find(o=>!used.has(o)&&o.src&&cmpKey(o.src)===k); if(s)take(i,s); });
    // 2) 제목 줄(번호 빼고)이 같은 장면, 순서대로
    blocks.forEach((b,i)=>{ if(res[i])return; const k=headKey(b.head); if(!k)return;
      const s=old.find(o=>!used.has(o)&&headKey(o.src||o.title)===k); if(s)take(i,s); });
    // 3) 글이 비슷한 장면(제목을 고치거나 글을 많이 고친 경우)
    const bb=blocks.map(b=>bigrams(b.text)), ob=new Map(old.map(o=>[o,o.src?bigrams(o.src):null]));
    const pairs=[];
    blocks.forEach((b,i)=>{ if(res[i])return; old.forEach(o=>{ if(used.has(o)||!ob.get(o))return; const d=dice(bb[i],ob.get(o)); if(d>=0.45)pairs.push([d,i,o]); }); });
    pairs.sort((x,y)=>y[0]-x[0]).forEach(([d,i,o])=>{ if(!res[i]&&!used.has(o))take(i,o); });
    // 4) 짝 없는 덩어리 하나가 짝 없는 예전 장면 하나와 같은 자리(앞뒤 짝이 같음)에 있으면 같은 장면으로 본다(제목과 글을 한꺼번에 고친 경우)
    const live=old.filter(o=>!o.__gone);
    blocks.forEach((b,i)=>{ if(res[i])return;
      const prev=i>0?res[i-1]:"START", next=i+1<blocks.length?res[i+1]:"END"; if(prev===null||next===null)return;
      const pi=prev==="START"?-1:live.indexOf(prev), ni=next==="END"?live.length:live.indexOf(next);
      if((prev!=="START"&&pi<0)||ni<0||ni<=pi)return;
      const between=live.slice(pi+1,ni).filter(o=>!used.has(o));
      if(between.length===1&&ni-pi-1===1)take(i,between[0]); });
    return res;
  }
  // 문서 하나를 글에 맞춘다. 결과: {same,changed,added,gone:[컷 있는 사라진 장면]} / 맞출 수 없으면 null
  function syncDoc(doc,full,opt){
    opt=opt||{};
    const blocks=textBlocks(full);
    if(!blocks.length&&!doc.sync)return null;
    doc.gone=Array.isArray(doc.gone)?doc.gone:[];
    const prevScenes=doc.scenes||[];
    if(!doc.sync){
      // 예전 문서를 처음 맞출 때: 장면 수가 같으면 순서대로, 아니면 장면 위치로 그 장면 글을 찾아 둔다.
      if(prevScenes.length===blocks.length) prevScenes.forEach((s,i)=>{ s.src=blocks[i].text; });
      else prevScenes.forEach(s=>{ if(s.src)return; const p=scenePos(full,s); if(p<0)return;
        let k=-1; blocks.forEach((b,j)=>{ if(b.start<=p+2)k=j; }); if(k>=0)s.src=blocks[k].text; });
    }
    const soft=softGone[doc.id]||[];
    const old=[...prevScenes, ...doc.gone.map(g=>Object.assign(g.scene,{__gone:1})), ...soft.map(s=>Object.assign(s,{__gone:1}))];
    const m=(!doc.sync&&prevScenes.length===blocks.length)?prevScenes.slice():matchScenes(old,blocks);
    const st={same:0,changed:0,added:0,gone:[]};
    const list=blocks.map((b,i)=>{
      let s=m[i];
      if(!s){ s={id:nid("s"),title:"",summary:"",description:"",characters:"",location:"",status:"준비",fresh:1,auto:1}; st.added++; }
      else if(s.src&&cmpKey(s.src)!==cmpKey(b.text))st.changed++; else st.same++;
      delete s.__gone; delete s.spanText;
      s.number=i+1; s.title=b.head; s.startText=b.head.slice(0,16); s.src=b.text;
      if(s.auto){ s.location=locFromHead(b.head); s.characters=charsFromBody(b.body); }
      if(cutsOf(doc,s)){ delete s.fresh; if(s.base==null)s.base=b.text; } else s.base=b.text;
      return s;
    });
    const keep=new Set(list);
    // 짝이 없는 예전 장면: 컷이 있으면 '글에서 사라짐'으로 남기고, 없으면 잠시만 기억한다.
    const gone=[], softNext=[];
    let after=null;
    const order=[...prevScenes];
    old.forEach(o=>{ if(keep.has(o))return; delete o.__gone; });
    order.forEach(o=>{ if(keep.has(o)){after=o.id;return;} if(cutsOf(doc,o))gone.push({scene:o,after}); else softNext.push(o); });
    doc.gone.forEach(g=>{ if(!keep.has(g.scene)&&!gone.some(x=>x.scene===g.scene))gone.push({scene:g.scene,after:list.some(s=>s.id===g.after)?g.after:null}); });
    soft.forEach(s=>{ if(!keep.has(s)&&!softNext.includes(s))softNext.push(s); });
    if(!opt.dry){
      doc.scenes=list; doc.gone=gone; doc.sync=true; softGone[doc.id]=softNext.slice(-30);
    }
    st.gone=gone.map(g=>g.scene);
    st.list=list;
    return st;
  }
  function sceneChanged(s){ return !!(s.base!=null&&s.src!=null&&cmpKey(s.base)!==cmpKey(s.src)); }
  let syncTimer=null, lastSyncKey="", lastSyncSig="";
  function syncSig(a){ return (a.scenes||[]).map(s=>s.id+"|"+s.title+"|"+(sceneChanged(s)?1:0)+"|"+(s.fresh?1:0)+"|"+s.characters+"|"+s.location).join("¦")+"#"+(a.gone||[]).map(g=>g.scene.id).join(","); }
  // 지금 문서를 글에 맞춘다. force: 예전 문서라도 지금 맞춘다(장면으로 나누기 버튼).
  function syncActive(force){
    clearTimeout(syncTimer); syncTimer=null;
    const a=active(); if(!a||uiStale)return null;
    const full=editor.value, key=a.id+"\u0000"+full;
    if(!force&&key===lastSyncKey)return null;
    lastSyncKey=key;
    if(!a.sync){
      if(!force){
        // 예전 문서는 컷 있는 장면이 하나도 빠지지 않을 때만 조용히 새 방식으로 옮긴다.
        const blocks=textBlocks(full); if(!blocks.length)return null;
        const snap=JSON.stringify(a.scenes||[]);
        const t=syncDoc(a,full,{dry:true});
        a.scenes=JSON.parse(snap); scenes=a.scenes; cutsByScene=a.cutsByScene;
        if(!t||t.gone.length)return null;
      }
    }
    const st=syncDoc(a,full); if(!st)return null;
    scenes=a.scenes; cutsByScene=a.cutsByScene;
    if(selectedSceneId&&!scenes.some(s=>s.id===selectedSceneId)){selectedSceneId=null;highlightOn=false;}
    const sig=syncSig(a);
    if(sig!==lastSyncSig&&!editingSceneId){ lastSyncSig=sig; renderScenes(); renderCuts(); }
    updateAnalyzeBtn();
    return st;
  }
  function queueSync(){ try{ clearTimeout(syncTimer); syncTimer=setTimeout(()=>{ if(syncActive()){ updateHighlight(); if(!edRead&&document.activeElement===editor)stFromCursor(); } },600); }catch(_){} }
  function updateAnalyzeBtn(){ const a=active&&active(); btnAnalyze.style.display=(a&&a.sync&&textBlocks(editor.value).length)?"none":""; }
  function setEditorText(full,caret){
    const st=editor.scrollTop; editor.value=full; const a=active(); if(a)a.text=full;
    if(caret!=null){ editor.selectionStart=editor.selectionEnd=Math.min(caret,full.length); }
    editor.scrollTop=st; updateHighlight();
  }
  // S# 번호를 순서대로 다시 매긴다(글을 다 쓰고 편집기에서 나올 때 — 쓰는 도중에는 커서가 흔들리지 않게 건드리지 않는다).
  function renumberHeadsNow(){
    const a=active(); if(!a||!a.sync)return;
    const v=editor.value, nv=renumberScenesInText(v); if(nv===v)return;
    setEditorText(nv); syncActive(); persistLocal();
  }
  editor.addEventListener("blur",()=>setTimeout(()=>{ if(document.activeElement!==editor)renumberHeadsNow(); },0));
  // 새 초안을 통째로 붙여 넣었을 때: 바로 맞춰 보고, 한 번 확인받는다(취소하면 붙여넣기 전으로).
  editor.addEventListener("paste",e=>{
    const a=active(); if(!a)return;
    const pasted=(e.clipboardData&&e.clipboardData.getData("text"))||"";
    if(pasted.length<300||!sceneHeaderPositions(pasted).length)return;
    const before={text:editor.value,scenes:JSON.stringify(a.scenes||[]),gone:a.gone||[],sync:a.sync,cuts:a.cutsByScene};
    if(!(a.scenes||[]).length)return;
    setTimeout(async()=>{
      const st=syncActive(true); if(!st)return;
      const goneCuts=(a.gone||[]).length;
      const msg="붙여 넣은 글을 지금 장면과 맞춰 봤어요.\n\n그대로 "+st.same+" · 글 바뀜 "+st.changed+" · 새 장면 "+st.added+" · 사라짐 "+goneCuts+
        "\n\n만든 "+cutWord()+"과 그림은 장면을 따라 그대로 남아요."+(goneCuts?" 사라진 장면은 장면 칸에 남겨 두니, 되살릴지 휴지통으로 보낼지 나중에 고르면 돼요.":"");
      if(await confirmDialog(msg,"이대로 반영하기")){ persistLocal(); return; }
      a.scenes=JSON.parse(before.scenes); a.gone=before.gone; a.sync=before.sync;
      scenes=a.scenes; cutsByScene=a.cutsByScene; lastSyncKey=""; lastSyncSig="";
      setEditorText(before.text); lastSyncKey=a.id+"\u0000"+editor.value; renderScenes(); renderCuts(); updateAnalyzeBtn();
      toast("붙여넣기를 취소했어요.");
    },0);
  });
  // 장면으로 나누기: 글에 제목 줄이 있으면 AI 없이 바로 제목 줄로 나눈다(지금 장면·컷은 짝지어 그대로 둔다).
  async function splitByHeads(){
    const a=active(); if(!a)return false;
    const blocks=textBlocks(editor.value); if(!blocks.length)return false;
    if((a.scenes||[]).length&&!a.sync){
      const snap=JSON.stringify(a.scenes), gsnap=a.gone;
      const t=syncDoc(a,editor.value,{dry:true}); a.scenes=JSON.parse(snap); a.gone=gsnap; scenes=a.scenes;
      const msg="글의 제목 줄(S#) "+blocks.length+"개로 장면을 나눌게요.\n\n그대로 "+t.same+" · 글 바뀜 "+t.changed+" · 새 장면 "+t.added+" · 사라짐 "+t.gone.length+
        "\n\n지금 "+cutWord()+"과 그림은 짝이 맞는 장면에 그대로 남아요."+(t.gone.length?" 짝이 없는 장면은 장면 칸에 남겨 둬요.":"");
      if(!(await confirmDialog(msg,"나누기")))return true;
    }
    const st=syncActive(true); persistLocal(); updateHighlight();
    if(st)toast("제목 줄로 장면 "+st.list.length+"개를 나눴어요. 이제 글을 고치면 장면이 저절로 따라와요.");
    return true;
  }
  // 제목 줄이 없는 글을 AI가 나눴을 때: 장면 제목 줄을 글에 넣어 준다(그다음부터는 제목 줄로 맞춘다).
  function insertHeadsIntoText(full,list){
    if(sceneHeaderPositions(full).length||!list.length)return null;
    const pos=list.map(s=>{ const k=(s.startText||"").trim(); if(!k)return -1; const i=full.indexOf(k); return i<0?-1:full.lastIndexOf("\n",i-1)+1; });
    if(pos.some(p=>p<0))return null;
    for(let i=1;i<pos.length;i++)if(pos[i]<=pos[i-1])return null;
    let out="",last=0;
    list.forEach((s,i)=>{ const t=String(s.title||"").trim(); const h=HEAD_NUM_RE.test(t)?t:("S#"+(i+1)+". "+t); out+=full.slice(last,pos[i])+(pos[i]>0&&full[pos[i]-1]!=="\n"?"\n":"")+h+"\n"; last=pos[i]; });
    return renumberScenesInText(out+full.slice(last));
  }
  function adoptAISplit(doc,list){
    const full=(doc.id===activeId&&!uiStale)?editor.value:(doc.text||"");
    const nt=insertHeadsIntoText(full,list); if(!nt)return false;
    doc.text=nt; const bl=textBlocks(nt); if(bl.length!==list.length)return false;
    list.forEach((s,i)=>{ s.src=bl[i].text; s.base=bl[i].text; s.title=bl[i].head; delete s.spanText; });
    doc.sync=true; doc.gone=[];
    if(doc.id===activeId&&!uiStale){ setEditorText(nt); lastSyncKey=doc.id+"\u0000"+nt; }
    return true;
  }
  function setSceneHead(sc,v){
    const a=active(); if(!a||!a.sync||a.id!==activeId)return false;
    if(!v||v===sc.title)return true;
    const i=scenes.indexOf(sc), bl=textBlocks(editor.value)[i]; if(!bl)return false;
    const head=HEAD_NUM_RE.test(v)?v:("S#"+sc.number+" "+v);
    const full=editor.value, nl=full.indexOf("\n",bl.start), he=(nl<0||nl>bl.end)?bl.end:nl;
    sc.title=head; setEditorText(full.slice(0,bl.start)+head+full.slice(he));
    return true;
  }
  function restoreGone(id){
    const a=active(); if(!a)return; const g=(a.gone||[]).find(x=>x.scene.id===id); if(!g)return;
    const full=editor.value, bl=textBlocks(full);
    let at=bl.length?bl[0].start:full.length;
    if(g.after){ const i=a.scenes.findIndex(s=>s.id===g.after); if(i>=0&&bl[i])at=bl[i].end; }
    const piece=String(g.scene.src||g.scene.title||"").replace(/\s+$/,"");
    const pre=full.slice(0,at), post=full.slice(at);
    const nt=pre+(pre&&!pre.endsWith("\n")?"\n":"")+(pre&&!/\n\s*\n$/.test(pre)?"\n":"")+piece+"\n\n"+post.replace(/^\n+/,"");
    setEditorText(renumberScenesInText(nt)); syncActive(true); persistLocal();
    toast("장면 글을 되살렸어요. "+cutWord()+"도 그대로예요.");
  }
  function trashGone(id){
    const a=active(); if(!a)return; const gi=(a.gone||[]).findIndex(x=>x.scene.id===id); if(gi<0)return;
    const sc=a.gone[gi].scene, cuts=a.cutsByScene[id]||[];
    trash.unshift({tid:nid("t"),kind:"scene",label:stripSlug(sc.title)||sc.title,ts:Date.now(),docId:a.id,pos:a.scenes.length,from:epLabel(a),data:{scene:sc,cuts}});
    a.gone.splice(gi,1); delete a.cutsByScene[id];
    lastSyncSig=""; persistLocal(); renderScenes(); renderCuts(); renderTree();
    toast("휴지통으로 옮겼어요. 휴지통에서 되살릴 수 있어요.");
  }

  // 장면 카드의 로케이션·등장인물 이름표: 어셋에 그림이 있으면 작은 아이콘을 붙이고, 마우스를 올리면 그림이 보인다(data-aspv)
  // 이름표를 누르면 어셋이 열리고(없으면 등록), ×로 빼고 ＋로 넣는다. 글에 없는 정보라 장면에서 정한다. 적는 중인 칸 = stPropFor(장면)·stKind(종류)
  function metaChip(k,name,show){
    const x=assetMatch(assetList(k),name), th=x&&(x.img?'<img src="'+x.img+'" alt="">':(x.svg||''));
    return '<span class="as-chip'+(k==="loc"?" loc":"")+(th?"":" sty")+(x?"":" miss")+'"'+(x&&x.img?' data-aspv="1"':'')+'><button class="mc" data-st="'+k+'" data-n="'+fpA(name)+'" title="'+(x?"어셋에서 열기":"아직 어셋에 없어요. 누르면 등록해요")+'">'+
      (th?'<i class="as-th">'+th+'</i>':'')+'<span class="mchip-t">'+esc(show||name)+'</span></button><button class="mx" data-stx="'+fpA(name)+'" data-k="'+k+'" title="이 장면에서 빼기" aria-label="빼기">×</button></span>';
  }
  function metaRow(s){
    const W={char:"인물",loc:"장소",prop:"소품"}, open=k=>stPropFor===s.id&&stKind===k, loc=(s.location||"").trim(), props=sceneProps(s);
    const add=(k,t)=>'<button class="madd" data-stadd="'+k+'" title="'+W[k]+' 추가">＋'+(t||"")+'</button>';
    const row=(k,names,chips,more)=>'<div class="mrow"><span class="mk">'+W[k]+'</span><span class="mchips">'+chips+
      // 한 줄 글칸은 textarea로 둔다. input이면 브라우저가 로그인 이메일을 저절로 채워 넣는다(2026-12-22)
      (open(k)?'<span class="mpick"><textarea id="st-prop" rows="1" spellcheck="false" placeholder="'+W[k]+' 이름"></textarea><span class="mpop">'+assetList(k).filter(x=>x.name&&!names.includes(x.name)).map(x=>'<button data-stpick="'+fpA(x.name)+'">'+(x.img?'<img src="'+x.img+'" alt="">':'<i></i>')+'<span>'+esc(x.name)+'</span></button>').join("")+'</span></span>':k==="loc"&&names.length?'':add(k))+(more||"")+'</span></div>';
    const cast=castRaw(s), showProp=props.length||open("prop");
    return '<div class="smeta"><div class="minfo">'+row("loc",loc?[loc]:[],loc?metaChip("loc",loc):"")+
      row("char",assetNames(s.characters),cast.map(n=>metaChip("char",assetNames(n)[0]||n,n)).join(""),showProp?"":add("prop"," 소품"))+
      (showProp?row("prop",props,props.map(n=>metaChip("prop",n)).join("")):"")+'</div></div>';
  }
  function bindStatus(card){
    const sel=card.querySelector(".sstatus"); if(!sel)return;
    sel.addEventListener("click",e=>e.stopPropagation());
    sel.addEventListener("mousedown",e=>e.stopPropagation());
    sel.addEventListener("change",e=>{e.stopPropagation();
      const sc=scenes.find(x=>x.id===sel.dataset.id); if(sc){sc.status=sel.value;sel.className="sstatus st-"+sel.value;}});
  }
  function blurActiveEditable(){ const ae=document.activeElement; if(ae&&ae.isContentEditable&&!ae.classList.contains("scr")){   /* 시나리오 편집기는 쓰는 중에 커서를 뺏지 않는다 */ try{ae.blur();}catch(_){} } }
  function renderScenes(){ flowSoon();
    blurActiveEditable();
    renderTree();
    sceneCount.textContent=scenes.length; $("#cl-scenes").textContent=scenes.length;
    const ad=active(), synced=!!(ad&&ad.sync), goneList=synced?(ad.gone||[]):[];
    if(!scenes.length&&!goneList.length){scenesBody.innerHTML='<div class="empty"><div class="big">아직 장면이 없어요</div><div class="sub">왼쪽에 스토리를 쓰고 ‘장면으로 나누기’를 누르세요.<br>글에 ‘S#1 장소 - 밤’ 같은 제목 줄이 있으면 그 줄로 바로 나눠요.</div></div>';return;}
    const wrap=document.createElement("div");wrap.className="list"+(scView==="list"?" slist":"");
    $("#scn-view").querySelectorAll("button").forEach(b=>b.classList.toggle("on",b.dataset.scview===scView));
    if(synced){ const h=document.createElement("div"); h.className="sync-hint"; h.textContent="장면은 글의 S# 제목 줄로 저절로 나뉘어요. 글은 시나리오에서 고쳐요."; wrap.appendChild(h); }
    const goneCard=g=>{
      const s=g.scene, n=(ad.cutsByScene[s.id]||[]).length, c=document.createElement("div");
      c.className="scene card lost"; c.dataset.goneId=s.id;
      c.innerHTML='<div class="row"><span class="no">S–</span><span class="title">'+esc(stripSlug(s.title))+'</span><span class="rowsp"></span><span class="sbadge lost">글에서 사라짐</span></div>'+
        (s.summary?'<div class="summary">'+esc(s.summary)+'</div>':'')+
        '<div class="sask">이 장면 글이 없어졌어요. '+cutWord()+' '+n+'개는 아직 그대로예요.<div class="sask-btns"><button class="btn xs g-restore">글 되살리기</button><button class="btn xs g-trash">휴지통으로</button></div></div>';
      c.querySelector(".g-restore").addEventListener("click",ev=>{ev.stopPropagation();restoreGone(s.id);});
      c.querySelector(".g-trash").addEventListener("click",ev=>{ev.stopPropagation();trashGone(s.id);});
      return c;
    };
    goneList.filter(g=>!g.after||!scenes.some(s=>s.id===g.after)).forEach(g=>wrap.appendChild(goneCard(g)));
    scenes.forEach(s=>{
      const c=document.createElement("div");
      const editing=s.id===editingSceneId;
      c.className="scene card"+(s.id===stId?" sel":"")+(editing?" editing":"");
      c.dataset.id=s.id;
      if(editing){
        c.innerHTML=
          '<div class="row"><span class="no">'+scNo(s.number)+'</span>'+
            '<span class="rowsp"></span><button class="iconbtn del-scene" title="장면 삭제">🗑</button><button class="btn xs primary done">완료</button></div>'+
          '<div class="title ed" contenteditable="true" data-ph="슬러그라인" data-field="title" data-id="'+s.id+'">'+esc(s.title)+'</div>'+
          '<div class="summary ed" contenteditable="true" data-ph="한 줄 요약" data-field="summary" data-id="'+s.id+'">'+esc(s.summary)+'</div>'+
          '<div class="desc ed" contenteditable="true" data-ph="장면 설명" data-field="description" data-id="'+s.id+'">'+esc(s.description)+'</div>'+
          '<div class="smeta"><div class="minfo">'+
            '<div class="mrow"><span class="mk">장소</span><span class="ed" style="flex:1" contenteditable="true" data-ph="장소" data-field="location" data-id="'+s.id+'">'+esc(s.location)+'</span></div>'+
            '<div class="mrow"><span class="mk">인물</span><span class="ed" style="flex:1" contenteditable="true" data-ph="인물" data-field="characters" data-id="'+s.id+'">'+esc(s.characters)+'</span></div>'+

          '</div></div>';
        const save=()=>c.querySelectorAll("[contenteditable]").forEach(ed=>{const sc=scenes.find(x=>x.id===ed.dataset.id);if(!sc)return;
          const f=ed.dataset.field, v=ed.innerText.trim();
          if(f==="title"&&setSceneHead(sc,v))return;
          if((f==="location"||f==="characters")&&sc[f]!==v)delete sc.auto;
          sc[f]=v;});
        c.querySelectorAll("[contenteditable]").forEach(ed=>ed.addEventListener("blur",save));
        bindStatus(c);
        c.querySelector(".done").addEventListener("click",ev=>{ev.stopPropagation();save();
          editingSceneId=null;renderScenes();updateHighlight();toast("장면을 수정했습니다.");});
        c.querySelector(".del-scene").addEventListener("click",ev=>{ev.stopPropagation();deleteScene(s.id);});
      } else {
        const nCuts=(cutsByScene[s.id]||[]).length, chg=synced&&nCuts&&sceneChanged(s), isNew=synced&&s.fresh&&!nCuts;
        if(chg)c.classList.add("chg"); if(isNew)c.classList.add("new");
        const firstLine=(!s.summary&&!s.description&&s.src)?(s.src.split("\n").slice(1).map(x=>x.trim()).find(Boolean)||""):"";
        const old=sumOld(s), wait=sumTask(s), badge=(chg||old?'<span class="sbadge chg">글 바뀜</span>':'')+(isNew?'<span class="sbadge new">새 장면</span>':'');
        if(scView==="list")c.innerHTML='<span class="no">'+scNo(s.number)+'</span><div class="sl-m"><div class="sl-t"><span class="title">'+esc(stripSlug(s.title))+'</span>'+badge+'<span class="sl-who">'+esc(assetNames(s.characters).join(", "))+'</span><span class="sl-n">'+(nCuts?cutWord()+' '+nCuts:'')+'</span></div><div class="summary'+(s.summary?'':' auto')+'">'+esc(s.summary||firstLine)+'</div></div>';
        else c.innerHTML=
          '<div class="row"><span class="no">'+scNo(s.number)+'</span>'+
            '<span class="title" data-field="title" data-id="'+s.id+'">'+esc(stripSlug(s.title))+'</span>'+
            '<span class="rowsp"></span>'+badge+
            (synced?'':'<button class="iconbtn edit" title="장면 수정">✎</button>')+'</div>'+
          (s.summary?'<div class="summary" data-field="summary" data-id="'+s.id+'">'+esc(s.summary)+'</div>':'')+
          (firstLine?'<div class="summary auto">'+esc(firstLine.length>90?firstLine.slice(0,90)+"…":firstLine)+'</div>':'')+
          (s.description?'<div class="desc" data-field="description" data-id="'+s.id+'">'+esc(s.description)+'</div>':'')+
          metaRow(s)+
          (chg||old?'<div class="sask">글이 바뀌었어요.'+(chg?' 만든 '+cutWord()+' '+nCuts+'개와 그림은 그대로 있어요.':'')+'<div class="sask-btns">'+
            (old?(wait?'<span class="s-wait">요약은 할 일 목록에 있어요</span>':'<button class="btn xs claude s-sum">✦ 요약 다시 맡기기</button>'):'')+
            (chg?'<button class="btn xs claude s-regen">✦ 이 장면 '+cutWord()+' 다시 맡기기</button>':'')+'<button class="btn xs s-keep">이대로 쓰기</button></div></div>':'')+
          (isNew?'<div class="sask-btns"><button class="btn xs claude s-regen">✦ 이 장면 '+cutWord()+' 맡기기</button></div>':'');
        const sm=c.querySelector(".s-sum"); if(sm)sm.addEventListener("click",ev=>{ ev.stopPropagation(); delegateSummary([s]); });
        const kp=c.querySelector(".s-keep");
        if(kp)kp.addEventListener("click",ev=>{ev.stopPropagation(); s.base=s.src; s.sumOf={t:s.summary||"",src:s.src}; lastSyncSig=""; persistLocal(); renderScenes(); toast("지금 "+cutWord()+"을 그대로 쓸게요.");});
        const rg=c.querySelector(".s-regen");
        if(rg)rg.addEventListener("click",ev=>{ev.stopPropagation(); selectedSceneId=s.id; highlightOn=true;
          c.classList.add("sel"); updateHighlight(); renderCuts();
          openRoute(rg,"이 장면 "+cutWord()+" 만들기",{todo:()=>delegateCuts({}),api:()=>{splitTarget=null;openCutOpts("gen",rg);}});});
        bindStatus(c);
        const genb=c.querySelector(".sc-act.gen");
        if(genb)genb.addEventListener("click",ev=>{ev.stopPropagation();
          if(selectedSceneId!==s.id)selectScene(s.id);
          splitTarget=null; openCutOpts("gen",genb);});
        const eb=c.querySelector(".edit"); if(eb)eb.addEventListener("click",ev=>{ev.stopPropagation();
          editingSceneId=s.id;renderScenes();
          requestAnimationFrame(()=>{const t=scenesBody.querySelector('.scene.card[data-id="'+s.id+'"] .title.ed');if(t)t.focus();});});
        c.addEventListener("click",e=>{if(e.target.closest(".sstatus")||e.target.closest(".sc-act"))return;if(!c.contains(e.target)||e.target.closest(".sask-btns,.mchips button,.mpick"))return;edRead=false;foldIds.delete(s.id);selectScene(s.id,true);scrollEditorToScene();});
      }
      wrap.appendChild(c);
      goneList.filter(g=>g.after===s.id).forEach(g=>wrap.appendChild(goneCard(g)));
    });
    // 이름을 적는 중에 다시 그려져도 적던 글과 커서를 지킨다
    const inp=scenesBody.querySelector("#st-prop"), typing=inp&&document.activeElement===inp?inp.value:null, top=scenesBody.scrollTop;
    stDraw=true; scenesBody.innerHTML="";scenesBody.appendChild(wrap); scenesBody.scrollTop=top; stDraw=false;
    if(typing!=null){ const i=$("#st-prop"); if(i){ i.value=typing; stFilter(i); i.focus({preventScroll:true}); } }
    applyFolds(); if(bootInitDone){ renderThings(); if(!edRead)markRow(true); }
    stSoon();
  }
  // 요약이 어느 글을 보고 쓴 것인지(sumOf)를 적어 두고, 그 뒤 글이 바뀌면 요약이 낡은 것으로 본다
  function sumOld(s){ if(!s.summary||s.src==null)return false;
    if(!s.sumOf||s.sumOf.t!==s.summary)s.sumOf={t:s.summary,src:s.sumOf||s.base==null?s.src:s.base};
    return cmpKey(s.sumOf.src)!==cmpKey(s.src); }
  function sumTask(s){ return ctasks.find(t=>t.kind==="sceneinfo"&&t.sceneId===s.id&&(t.status==="draft"||t.status==="pending")); }
  async function delegateSummary(list){
    if(!(await ctNeedCloud()))return; saveActiveFromUI(); persistLocal(); const doc=active(), ep=epLabel(doc);
    for(const sc of list)await ctAdd({kind:"sceneinfo",projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc.id,docLabel:ep,
      sceneId:sc.id,sceneNumber:sc.number,sceneTitle:stripSlug(sc.title),
      title:((projectTitle||"").trim()||"작품")+" · "+(ep?ep+" ":"")+scNo(sc.number)+" 요약 다시 쓰기",
      guide:"장면 글이 바뀌어 요약이 낡았다. 바뀐 글을 읽고 summary(무슨 일이 일어나는지 한 문장, 40자 안팎)와 description(2문장 이내 핵심)만 새로 쓴다. 제목·인물·장소는 내지 않는다.",
      prompt:"다음 장면 글의 요약을 다시 써줘:\n「"+sc.src+"」",
      output:"JSON 객체 {\"summary\", \"description\"}"});
    renderScenes();
  }
  // 장면 카드에서 지금 장면 표시. 읽는 중에는 읽는 자리, 쓰는 중에는 고른 장면(둘 다 stId)
  function markRow(show){
    if(bootInitDone&&stId&&navKey().tab==="scn"){ atScene[activeId]=stId; panelScene(stId); }
    let row=null; scenesBody.querySelectorAll(".scene.card[data-id]").forEach(r=>{ const on=r.dataset.id===stId; r.classList.toggle("sel",on); if(on)row=r; });
    if(show&&row){ const b=scenesBody.getBoundingClientRect(), r=row.getBoundingClientRect(); if(r.top<b.top+8)scenesBody.scrollTop-=b.top+8-r.top; else if(r.bottom>b.bottom-8)scenesBody.scrollTop+=Math.min(r.bottom-b.bottom+8,r.top-b.top-8); }
  }
  function selectScene(id,fromCut){
    if(fromCut){selectedSceneId=id;highlightOn=true;}
    else if(id===selectedSceneId){selectedSceneId=null;highlightOn=false;}
    else {selectedSceneId=id;highlightOn=true;}
    renderScenes(); renderCuts(); updateHighlight();
    if(highlightOn&&selectedSceneId)scrollEditorToScene();
  }

  /* ===== Scenario documents ===== */
  function active(){return scenarios.find(s=>s.id===activeId)||null;}
  // id가 겹친 시나리오(예전 버그: 새로고침하면 id 순번이 다시 시작돼 새 시나리오가 옛 시나리오와 같은 id를 받음)는
  // 뒤의 것에 새 id를 준다. 내용은 그대로 두고, 시나리오마다 자기 장면·컷을 따로 갖게 한다. 한 시나리오 안에서 겹친 장면 id도 같은 방식.
  function fixDupIds(){
    const seen=new Set();
    scenarios.forEach(s=>{
      if(seen.has(s.id))s.id=nid("doc"); seen.add(s.id);
      const ss=new Set();
      (s.scenes||[]).forEach(x=>{ if(!x||x.id==null)return;
        if(ss.has(x.id)){ const o=x.id; x.id=nid("s"); if(Array.isArray(s.cutsByScene[o]))s.cutsByScene[x.id]=JSON.parse(JSON.stringify(s.cutsByScene[o])); }
        ss.add(x.id); });
    });
  }
  function newScenarioObj(name){return {id:nid("doc"),name:name||"",
    text:"",scenes:[],cutsByScene:{},style:{size:14,align:"justify",v14:1,para:1}};}
  function loadActiveIntoUI(){
    const a=active(); if(!a)return;
    const at=atScene[a.id];   // 아래에서 글을 새로 채우는 동안 첫 장면으로 바뀌지 않게 잡아 둔다
    editor.value=a.text||""; editor.resetHistory(); scenes=a.scenes; cutsByScene=a.cutsByScene; uiStale=false;
    lastSyncKey=""; lastSyncSig=""; syncActive(); updateAnalyzeBtn();
    // 글자 크기를 14px로 통일하기 전에 저장된 작품은 한 번만 14로 맞춘다(이후 A−/A+ 로 바꾼 값은 유지).
    const st=a.style?{...a.style}:{size:14,align:"left"}; if(!st.v14){ if(!(st.size>=14)||st.size===15||st.size===16)st.size=14; st.v14=1; }
    // 문단 형식(2026-12-22): 왼쪽 정렬이던 글은 한 번만 양쪽 정렬로 바꾼다(이후 고른 정렬은 유지).
    if(!st.para){ if(st.align==="left")st.align="justify"; st.para=1; }
    applyEdStyle(st);
    selectedSceneId=null;editingSceneId=null;
    renderScenes();renderCuts();updateHighlight(); tlSoon();
    if(bootInitDone)renderThings();   // 앞 화의 장면이 '지금 장면'으로 남지 않게
    if(loadActiveIntoUI.id!==a.id){ loadActiveIntoUI.id=a.id; editor.scrollTop=0; }   // 앞 화에서 내려 둔 자리가 남지 않게
    if(at)atScene[a.id]=at; if(bootInitDone)storyAt(sceneAt());
  }
  // uiStale: 데이터를 새로 불러왔지만 아직 편집기에 띄우기 전. 이때 편집기의 빈 값을 저장하면 글이 지워지므로 건너뛴다.
  let uiStale=false;
  function saveActiveFromUI(){if(uiStale)return;const a=active();if(a){a.text=editor.value;a.style={...edStyle};}}
  /* ===== 작품(프로젝트) 저장 =====
     작품마다 따로 저장한다.
     - "epicrew_projects.v1"        : 작품 목록 {active, items:[{id,title,logline,genre,empty,createdAt,updatedAt}]}
     - "epicrew_project.<작품 id>"   : 작품 한 개의 전체 내용 (스토리·장면·컷·인물·장소·휴지통·기획 정보)
     예전 버전의 한 개짜리 저장("sceneWorkspace.save.v2")은 처음 열 때 "p_legacy" 작품으로 옮긴다(내용은 그대로 보존).
     클라우드 저장은 키 단위로 동기화하므로 작품마다 따로 올라간다. */
  const LS_KEY="sceneWorkspace.save.v2";            // 예전 형식 (옮긴 뒤에는 쓰지 않음)
  const PIDX_KEY="epicrew_projects.v1", PDATA_PREFIX="epicrew_project.";
  let curProjectId=null, projReady=false, lastSavedStr="";
  function newProjectId(){ return "p"+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
  function loadIdx(){
    try{ const d=JSON.parse(Store.getItem(PIDX_KEY)||"null");
      if(d&&Array.isArray(d.items)) return {active:d.active||null, items:d.items.filter(x=>x&&x.id)}; }catch(_){}
    return null;
  }
  function saveIdx(idx){ try{ Store.setItem(PIDX_KEY, JSON.stringify(idx)); }catch(_){} }
  function readProjectData(id){ try{ return JSON.parse(Store.getItem(PDATA_PREFIX+id)||"null"); }catch(_){ return null; } }
  // schema 2 (2026-12-09): 작품=시리즈, scenarios[i]=에피소드(i+1화), projectMeta.seriesStyle=시리즈 공용 스타일.
  //   예전(schema 없음) 데이터도 그대로 읽힌다 — 구조는 같고 이름·뜻만 넓어졌다.
  const PROJECT_SCHEMA=2;
  function projectPayload(){ return {schema:PROJECT_SCHEMA,scenarios,activeId,trash,projectTitle,projectMeta,projectCast,projectLocs}; }
  function persistLocal(){
    dashSoon();
    if(!projReady||!curProjectId)return;
    try{ saveActiveFromUI();
      const str=JSON.stringify(Store.slim(projectPayload()));   // 큰 그림은 따로 떼어 두고 표시만 남긴다(store.js slim)
      if(str===lastSavedStr)return;
      Store.setItem(PDATA_PREFIX+curProjectId, str); lastSavedStr=str; tlSoon();
      const idx=loadIdx()||{active:curProjectId,items:[]};
      let it=idx.items.find(x=>x.id===curProjectId);
      if(!it){ it={id:curProjectId,createdAt:Date.now()}; idx.items.push(it); }
      it.title=(projectTitle||"").trim(); it.logline=(projectMeta.logline||"").trim(); it.genre=(projectMeta.genre||"").trim();
      it.empty=!hasProject(); it.updatedAt=Date.now(); idx.active=curProjectId;
      saveIdx(idx);
    }catch(_){}
  }
  // 저장된 작품 내용(d)을 화면 상태로 불러온다. 없는 값은 빈 기본값으로 채운다.
  function applyProjectData(d){
    d=(d&&typeof d==="object")?d:{};
    fpAdopt(d);   // 예전 작품별 라이브러리는 공용 보관함으로
    const list=Array.isArray(d.scenarios)?d.scenarios:[];
    scenarios=list.map(s=>({id:s.id||nid("doc"),name:typeof s.name==="string"?s.name:"",nameFull:!!s.nameFull,text:s.text||"",
      scenes:Array.isArray(s.scenes)?s.scenes:[],cutsByScene:(s.cutsByScene&&typeof s.cutsByScene==="object")?s.cutsByScene:{},
      style:s.style||{size:14,align:"left"},sync:!!s.sync,gone:Array.isArray(s.gone)?s.gone:[],
      timeline:Array.isArray(s.timeline)?s.timeline:[],tlAuto:!!s.tlAuto,tlSeen:Array.isArray(s.tlSeen)?s.tlSeen:null,
      tlAudio:Array.isArray(s.tlAudio)?s.tlAudio.filter(x=>x&&x.mid):[],tlMix:Array.isArray(s.tlMix)?s.tlMix:[]}));
    fixDupIds();
    if(!scenarios.length) scenarios.push(newScenarioObj());
    activeId=(d.activeId&&scenarios.some(s=>s.id===d.activeId))?d.activeId:scenarios[0].id;
    trash=Array.isArray(d.trash)?d.trash:[];
    projectTitle=d.projectTitle||"";
    projectMeta={genre:"",logline:"",cast:"",aspect:"",resolution:"",runtime:"",...((d.projectMeta&&typeof d.projectMeta==="object")?d.projectMeta:{})};
    delete projectMeta.crew; delete projectMeta.crewSel;   // 삭제된 크루 기능의 옛 데이터
    lookNorm(); stampImgPrompts(scenarios); stampLookSig(scenarios); stampSceneSig(scenarios); lkView=null;   // 룩 가이드(예전 시리즈 스타일은 '기본 룩'으로 옮김)
    if($("#lookpage")&&$("#lookpage").classList.contains("show"))setTimeout(()=>renderLookPage(),0);
    const pc=(d.projectCast&&typeof d.projectCast==="object")?d.projectCast:{};
    projectCast={chars:Array.isArray(pc.chars)?pc.chars:[],rels:Array.isArray(pc.rels)?pc.rels:[],relpos:pc.relpos||{}};
    const pl=(d.projectLocs&&typeof d.projectLocs==="object")?d.projectLocs:{};
    projectLocs={locs:Array.isArray(pl.locs)?pl.locs:[]};
    asSyncAll();   // 밖에서 넣은 새 그림 버전도 대표로(컷 그림 요청에 붙는 그림이 최신이 되게)
    scenes=active().scenes; cutsByScene=active().cutsByScene;
    uid+=100000; uiStale=true; applyFrameAspect();
  }
  // 앱 시작 시: 작품 목록을 읽고(없으면 예전 데이터를 옮겨 만들고) 마지막으로 연 작품을 불러온다.
  function initProjects(){
    let idx=loadIdx();
    if(!idx){
      idx={active:null,items:[]};
      const legacy=Store.getItem(LS_KEY);
      if(legacy){
        let d=null; try{ d=JSON.parse(legacy); }catch(_){}
        if(d&&typeof d==="object"){
          const id="p_legacy";
          Store.setItem(PDATA_PREFIX+id, legacy);
          idx.items.push({id,title:(d.projectTitle||"").trim(),logline:((d.projectMeta||{}).logline||"").trim(),genre:((d.projectMeta||{}).genre||"").trim(),empty:false,createdAt:Date.now(),updatedAt:Date.now()});
          idx.active=id;
        }
      }
      saveIdx(idx);
      if(idx.items.length) Store.removeItem(LS_KEY);
    }
    let id=idx.active&&idx.items.some(x=>x.id===idx.active)?idx.active:null;
    if(!id&&idx.items.length) id=idx.items.slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0].id;
    const d=id?readProjectData(id):null;
    if(!id||!d){ id=id||newProjectId(); }
    curProjectId=id; applyProjectData(d); lastSavedStr="";
    projReady=true;
  }
  // 다른 작품으로 바꾼다 (지금 작품은 먼저 저장).
  function switchProject(id){
    persistLocal();
    if(id===curProjectId)return;
    curProjectId=id; applyProjectData(readProjectData(id)); lastSavedStr="";
    const idx=loadIdx(); if(idx){ idx.active=id; saveIdx(idx); }
    refreshProjectUI();
  }
  // 새 빈 작품을 만들고 그 작품으로 바꾼다. 지금 작품이 비어 있으면 그대로 다시 쓴다.
  function newProject(){
    persistLocal();
    if(hasProject()){ curProjectId=newProjectId(); }
    applyProjectData(null); lastSavedStr="";
    refreshProjectUI(); persistLocal();
  }
  function deleteProject(id){
    const idx=loadIdx()||{active:null,items:[]};
    idx.items=idx.items.filter(x=>x.id!==id);
    try{ tlMediaIdsIn(Store.getItem(PDATA_PREFIX+id)).forEach(m=>Store.removeItem(TL_MEDIA_PREFIX+m)); }catch(_){}   // 이 작품 타임라인에 올린 소리 파일
    try{ Store.removeItem(PDATA_PREFIX+id); }catch(_){}
    const tt=ttStore(); if(tt[id]){ delete tt[id]; ttSaveStore(tt); }
    if(id===curProjectId){
      const next=idx.items.filter(x=>!x.empty).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0))[0];
      curProjectId=next?next.id:newProjectId(); idx.active=curProjectId;
      applyProjectData(next?readProjectData(next.id):null); lastSavedStr="";
      if(next) lastSavedStr=JSON.stringify(projectPayload());
      refreshProjectUI();
    }
    saveIdx(idx); persistLocal(); renderIndex();
  }
  function refreshProjectUI(){
    selectedSceneId=null; editingSceneId=null;
    treeOpen.add("grp-scn"); treeOpen.add(activeId);
    loadActiveIntoUI(); applyEdStyle(); setTopTitle(); renderTree();
    if(mpView==="idea")openBoard();
  }
  function switchScenario(id){ if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage(); if(id===activeId)return; saveActiveFromUI(); activeId=id;
    treeOpen.add("grp-scn"); treeOpen.add(id); loadActiveIntoUI(); }
  function addScenario(){ saveActiveFromUI(); const o=newScenarioObj(); scenarios.push(o); activeId=o.id;
    treeOpen.add("grp-scn"); treeOpen.add(o.id); loadActiveIntoUI(); renderTree(); toast(epLabel(o)+"을(를) 추가했습니다."); }
  // 에피소드 순서 바꾸기 (화 번호는 순서로 정해진다)
  function moveScenario(id,dir){
    const i=scenarios.findIndex(s=>s.id===id), j=i+dir;
    if(i<0||j<0||j>=scenarios.length)return;
    const t=scenarios[i]; scenarios[i]=scenarios[j]; scenarios[j]=t;
    persistLocal(); renderTree(); setTopTitle(); toast(epLabel(t)+"(으)로 옮겼습니다.");
  }

  /* ===== Tree navigator ===== */
  // 어셋·룩·라이브러리 화면 안에서 다른 것을 열었을 때 옆 목록의 표시도 맞춘다
  function panelSoon(){ if(!panelSoon.t)panelSoon.t=setTimeout(()=>{ panelSoon.t=0; if(!renamingDocId)renderTree(); },0); }
  // 스토리를 읽어 내려가는 동안 2차 메뉴의 장면 표시만 바꾼다(메뉴 전체를 다시 그리지 않게)
  function panelScene(id){ let on=null; treeBody.querySelectorAll(".nrow[data-goscene]").forEach(r=>{ const k=r.dataset.goscene===id; r.classList.toggle("on",k); if(k){ on=r; r.setAttribute("aria-current","true"); } else r.removeAttribute("aria-current"); }); renderTree.h=""; panelScene.k=activeId+"/"+id; panelShow(on); }
  function panelShow(r){ if(!r)return; const b=treeBody.getBoundingClientRect(), t=r.getBoundingClientRect(), top=b.top+48; if(t.top-40<top)treeBody.scrollTop-=top-t.top+40; else if(t.bottom>b.bottom-8)treeBody.scrollTop+=t.bottom-b.bottom+8; }
  function stripSlug(t){return (t||"").replace(/^\s*S\s*#?\s*\d+\s*[.\-·:]?\s*/i,"")||t;}
  /* 장면 줄의 ⋯ 메뉴(2027-01-01 사용자 요청): 변경 = 이름을 그 자리에서(시나리오의 장면 제목 줄도 함께), 삭제 = 휴지통으로 */
  var scRen="";
  function scEdit(){ const t=treeBody.querySelector(".nsc-ed"), id=scRen; if(!t){ scRen=""; return; } let done=false;
    const end=save=>{ if(done)return; done=true; scRen=""; const d=active(), sc=scenes.find(x=>x.id===id), v=t.value; t.remove(); renderTree.h=""; if(save&&sc)renameSceneTitle(d,sc,v); renderTree(); };
    t.addEventListener("keydown",e=>{ e.stopPropagation(); if(e.isComposing)return; if(e.key==="Enter"){ e.preventDefault(); end(true); } else if(e.key==="Escape"){ e.preventDefault(); end(false); } }); t.addEventListener("blur",()=>end(true)); t.focus(); t.select(); }
  function scMenu(b,id){ nMenu(b,[["변경",()=>{ scRen=id; renderTree(); }],["삭제",()=>scDelete(id)]]); }
  async function scDelete(id){
    const i=scenes.findIndex(x=>x.id===id), sc=scenes[i]; if(!sc)return; const n=(cutsByScene[id]||[]).length, doc=activeId;
    if(!await confirmDialog(scNo(sc.number)+" "+stripSlug(sc.title)+"\n이 장면을 삭제할까요? 시나리오에 있는 이 장면의 글"+(n?"과 "+cutWord()+" "+n+"개":"")+"도 함께 휴지통으로 가요. 휴지통에서 되살릴 수 있어요.","삭제")||activeId!==doc)return;
    if(atScene[activeId]===id){ const nx=scenes[i+1]||scenes[i-1]; if(nx){ goScene(nx.id); if(treeGo.run)treeGo.run(); } }   // 보던 장면이면 옆 장면으로 먼저 옮긴다
    deleteScene(id); binFresh("scene"); renderHead();
  }
  function renderTree(){
    setTopTitle();
    // 2차 메뉴: 위 = 그 묶음의 메뉴, 아래 = 고른 메뉴의 목록(2026-12-22 사용자 구성)
    //   어셋 → 캐릭터·로케이션·소품·룩 가이드 / 콘티·필름 → 장면 / 라이브러리 → 폴더. 아이디어 → 보드·기획. 스토리에는 없다(2027-01-01 사용자 결정).
    const curId=treeGo.hint?treeGo.hint.id:activeId, key=menuKey();
    if(railPick&&railPick.key!==key)railPick=null;   // 다른 화면으로 옮겨 가면 2차 메뉴도 그 화면을 따라간다
    const pg=railPick?railPick.pg:railOf(key);
    if(/^(story|board|video)$/.test(key))docSec=key;
    if(key==="board"||key==="video")scSec=key;
    // 왼쪽 = 이 단계에서 무엇을 볼지. 줄 하나 = [누르면, 지금 보는 것, 번호, 이름, 오른쪽 표시]
    const row=(attr,on,no,label,right,tip)=>'<button class="nrow'+(on?" on":"")+'" '+attr+(on?' aria-current="true"':"")+(tip?' title="'+fpA(tip)+'"':"")+'>'+(no?'<b>'+no+'</b>':"")+'<span>'+esc(label)+'</span>'+(right?'<em>'+right+'</em>':"")+'</button>';
    let h="";
    if(key==="story");   // 스토리만 왼쪽 목록이 없다(시나리오와 장면 두 칸을 넓게 쓴다)
    else if(pg==="idea"||pg==="asset")h=(pg==="idea"?[["idea","보드"],["plan","기획"]]:[["char","캐릭터"],["loc","로케이션"],["prop","소품"],["looks","룩 가이드"]]).map(x=>row('data-ht="'+x[0]+'"',x[0]===key,"",x[1])).join("");   // 2027-01-01 사용자 요청: 위쪽 탭은 잘 안 보인다
    else if(pg==="work"){   // 작품 이름 메뉴에서 여는 화면들
      const n=id=>projectFiles.items.filter(x=>(x.folder||null)===id).length;
      const sub=(par,d)=>d>8?"":projectFiles.folders.filter(f=>(f.parent||null)===par).map(f=>row('data-gofolder="'+fpA(f.id)+'" style="padding-left:'+(24+d*14)+'px"',key==="files"&&fpFolder===f.id,"",f.name||"폴더",n(f.id)||"")+sub(f.id,d+1)).join("");
      if(key==="files"&&projectFiles.folders.length)h=row('data-gofolder=""',!fpFolder,"","모든 파일",projectFiles.items.length||"")+sub(null,0); }   // 대시보드·휴지통은 목록이 없다. 라이브러리는 폴더가 있을 때만
    else {   // 콘티·필름: 이 화의 장면. 오른쪽 표시 = 이 단계에서 어디까지 했는지
      const d=curId===activeId?active():scenarios.find(x=>x.id===curId), list=curId===activeId?scenes:(d&&d.scenes)||[], at=atScene[curId], cbs=curId===activeId?cutsByScene:(d&&d.cutsByScene)||{};
      h=list.map(x=>{ const arr=cbs[x.id]||[], t=stripSlug(x.title);   // 오른쪽에는 아무 표시도 두지 않는다: 숫자·체크 삭제(2027-01-01 사용자 요청)
        if(scRen===x.id)return '<div class="nsc"><div class="nrow on"><b>'+scNo(x.number)+'</b><textarea class="nsc-ed" rows="1" spellcheck="false" aria-label="장면 이름">'+esc(t)+'</textarea></div></div>';
        return '<div class="nsc">'+row('data-goscene="'+fpA(x.id)+'"',x.id===at,scNo(x.number),t.split("/")[0].trim()||t,"",t)+'<button class="nsc-m" data-scmenu="'+fpA(x.id)+'" aria-haspopup="true" aria-label="'+scNo(x.number)+' 메뉴">⋯</button></div>'; }).join("")||'<p>장면이 여기에 모여요</p>'; }
    if(treeBody.dataset.pg!==pg){ treeBody.dataset.pg=pg; treeBody.scrollTop=0; } if((renderTree.h!==h||!treeBody.firstChild)&&!(scRen&&treeBody.querySelector(".nsc-ed"))){ renderTree.h=h; treeBody.innerHTML=h; if(scRen)scEdit(); }
    { const k=curId+"/"+atScene[curId]; if(pg==="scenes"&&panelScene.k!==k){ panelScene.k=k; panelShow(treeBody.querySelector(".nrow.on")); } }
    $("#fside").hidden=false; libRender(); binRender(); dashRender(); renderFlow();
    if(renamingDocId){
      workMenu(true,epMany());   // 화 이름은 화 고르기 목록에서 고친다
      const inp=$("#nmenu .docname-edit");
      const scd=scenarios.find(s=>s.id===renamingDocId);
      if(inp&&scd){
        // 이름 전체(번호 글자 포함)를 고칠 수 있게 지금 보이는 이름을 그대로 채운다. 비우거나 번호 이름 그대로면 원래(자동 번호)로.
        inp.value=epLabel(scd);
        let done=false;
        const finish=save=>{
          if(done)return; done=true;
          if(save){ const v=inp.value.replace(/\s+/g," ").trim();
            if(v!==epLabel(scd)){
              if(!v||v===unitNoLabel(epNo(scd))){scd.name="";scd.nameFull=false;}
              else {scd.name=v;scd.nameFull=true;}
              persistLocal(); setTopTitle();
            } }
          renamingDocId=null;
          /* blur 도중 innerHTML 교체 시 "node no longer a child" 에러가 나므로 렌더는 이벤트 종료 후로 미룬다 */
          setTimeout(()=>{ workMenu(false); renderTree(); },0);
        };
        inp.addEventListener("blur",()=>finish(true));
        inp.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();inp.blur();}else if(ev.key==="Escape"){ev.preventDefault();finish(false);}});
        inp.focus(); inp.select();
      }
    }
    if(renamingScene){
      const inp=treeBody.querySelector(".scene-edit");
      const doc=scenarios.find(x=>x.id===renamingScene.doc), sc0=doc&&(doc.scenes||[]).find(x=>x.id===renamingScene.id);
      if(inp&&sc0){
        inp.value=stripSlug(sc0.title||"");
        let done=false;
        const finish=save=>{
          if(done)return; done=true;
          renamingScene=null;
          if(save)renameSceneTitle(doc,sc0,inp.value);
          setTimeout(()=>renderTree(),0);
        };
        inp.addEventListener("blur",()=>finish(true));
        inp.addEventListener("keydown",ev=>{if(ev.key==="Enter"){ev.preventDefault();inp.blur();}else if(ev.key==="Escape"){ev.preventDefault();finish(false);}});
        inp.focus(); inp.select();
      } else renamingScene=null;
    }
  }
  /* 왼쪽 목록에서 장면 제목 고치기(2026-12-16 사용자 요청).
     번호(S#1.)는 그대로 두고 제목 부분만 바꾼다. 시나리오 글의 장면 제목 줄도 같이 바꿔서 글·장면·컷 연결이 그대로 유지되게 한다. */
  function renameSceneTitle(doc,sc,v){
    v=String(v||"").replace(/\s+/g," ").trim();
    if(!doc||!sc||!v||v===stripSlug(sc.title||""))return false;
    const isA=doc.id===activeId;
    const pm=String(sc.title||"").match(HEAD_NUM_RE), prefix=pm?pm[0]:"";
    const tries=[prefix+v]; if(!prefix)tries.push("S#"+sc.number+". "+v);
    let head=tries[0];
    if(doc.sync){
      const full=isA?editor.value:(doc.text||""), blocks=textBlocks(full), i=(doc.scenes||[]).indexOf(sc), bl=blocks[i];
      if(bl){
        const nl=full.indexOf("\n",bl.start), he=(nl<0||nl>bl.end)?bl.end:nl;
        let nt=null;
        for(const h of tries){ const t=full.slice(0,bl.start)+h+full.slice(he); if(textBlocks(t).length===blocks.length){nt=t;head=h;break;} }
        if(nt==null){ toast("이 제목으로는 장면 제목 줄을 알아볼 수 없어요. 시나리오 글에서 직접 고쳐 주세요.",true); return false; }
        const nb=textBlocks(nt)[i];
        // 제목만 바꾼 것이니 '글 바뀜'으로 보지 않는다.
        if(nb){ const same=sc.base==null||sc.src==null||cmpKey(sc.base)===cmpKey(sc.src); sc.src=nb.text; if(same)sc.base=nb.text; }
        if(isA){ setEditorText(nt); lastSyncKey=""; } else doc.text=nt;
      }
    }
    sc.title=head; sc.startText=head.slice(0,16);
    if(sc.auto)sc.location=locFromHead(head);
    persistLocal();
    if(isA){ renderScenes(); renderCuts(); updateHighlight(); }
    if(isA&&$("#sw")&&$("#sw").classList.contains("show")){ try{ updateSWContext();}catch(_){} }
    toast("장면 제목을 고쳤어요.");
    return true;
  }
  function tog(id){treeOpen.has(id)?treeOpen.delete(id):treeOpen.add(id);renderTree();}
  function deleteScenario(id){
    if(scenarios.length<=1){toast("마지막 "+unitGroupLabel()+"는 삭제할 수 없습니다.",true);return;}
    const idx=scenarios.findIndex(s=>s.id===id); if(idx<0)return;
    const sc=scenarios[idx];
    trash.unshift({tid:nid("t"),kind:"scenario",label:epLabel(sc),ts:Date.now(),pos:idx,data:sc});
    scenarios.splice(idx,1);
    if(activeId===id){activeId=scenarios[Math.max(0,idx-1)].id;treeOpen.add(activeId);loadActiveIntoUI();}
    persistLocal(); renderTree(); toast(epLabel(sc)+"을(를) 휴지통으로 옮겼습니다.");
  }
  function deleteScene(id){
    const a=active(); if(!a)return;
    const i=a.scenes.findIndex(s=>s.id===id); if(i<0)return;
    const sc=a.scenes[i], cuts=a.cutsByScene[id]||[];
    let cutText=null;
    if(a.sync&&a.id===activeId){ const bl=textBlocks(editor.value)[i]; if(bl){ const v=editor.value; cutText=renumberScenesInText(v.slice(0,bl.start)+v.slice(bl.end)); } }
    trash.unshift({tid:nid("t"),kind:"scene",label:stripSlug(sc.title)||sc.title,ts:Date.now(),docId:a.id,pos:i,from:epLabel(a),data:{scene:sc,cuts}});
    a.scenes.splice(i,1); delete a.cutsByScene[id];
    a.scenes.forEach((s,k)=>s.number=k+1);
    if(cutText!=null){ setEditorText(cutText); syncActive(true); }
    if(selectedSceneId===id){selectedSceneId=null;highlightOn=false;}
    if(editingSceneId===id)editingSceneId=null;
    persistLocal(); renderScenes(); renderCuts(); renderTree(); updateHighlight();
    toast("장면을 휴지통으로 옮겼습니다. 휴지통에서 되살릴 수 있어요.");
  }
  // 컷 하나를 휴지통으로 옮긴다(완전히 지우지 않음). doc=스토리(에피소드), 원래 자리(pos)를 기억해 그 자리로 복원한다.
  function trashCut(doc,sceneId,idx){
    if(!doc)return null;
    const arr=doc.cutsByScene[sceneId]; const cc=arr&&arr[idx]; if(!cc)return null;
    const scn=(doc.scenes||[]).find(s=>s.id===sceneId);
    trash.unshift({tid:nid("t"),kind:"cut",label:(cc.description||cc.shot)||cutWord(),ts:Date.now(),docId:doc.id,sceneId,pos:idx,
      from:epLabel(doc)+(scn?" · S#"+scn.number:""),sceneTitle:scn?stripSlug(scn.title||""):"",data:cc});
    arr.splice(idx,1); arr.forEach((c,k)=>c.number=k+1);
    persistLocal(); renderTree();
    return cc;
  }
  // 다시 만들기로 바뀌는 옛 컷 전체를 묶음 하나로 휴지통에 (tr=그 작품의 휴지통 배열)
  function trashCutSet(tr,doc,scn){
    scn.base=null;   // 컷을 새로 만들면 '글 바뀜'은 지금 글 기준으로 다시 시작
    delete scn.ok;   // 컷이 통째로 바뀌면 콘티 확정도 다시
    const old=(doc.cutsByScene[scn.id]||[]); if(!old.length)return;
    tr.unshift({tid:nid("t"),kind:"cuts",label:"S#"+scn.number+" 바꾸기 전 "+cutWord()+" "+old.length+"개",ts:Date.now(),
      docId:doc.id,sceneId:scn.id,from:epLabel(doc)+" · S#"+scn.number,sceneTitle:stripSlug(scn.title||""),data:old});
  }
  // 장면 분석을 다시 할 때 옛 장면·컷 전체를 묶음 하나로 휴지통에
  function trashSceneSet(tr,doc){
    const old=doc.scenes||[]; if(!old.length)return;
    tr.unshift({tid:nid("t"),kind:"scenes",label:"바꾸기 전 장면 "+old.length+"개 (컷 포함)",ts:Date.now(),docId:doc.id,
      from:epLabel(doc),data:{scenes:old,cutsByScene:doc.cutsByScene||{}}});
  }
  /* ===== 휴지통 ===== */
  // 넓은 화면은 떠 있는 휴지통 창(#bin), 좁은 화면은 예전 큰 화면
  function openTrashPage(){
    if(innerWidth>900){ binShow(true); return; }
    mpClose();
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();
    if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
    $("#trashpage").classList.add("show");
    tpReposition(); renderTrashPage();
  }
  function closeTrashPage(){ $("#trashpage").classList.remove("show"); $("#trashpage").style.left=""; }
  function tpReposition(){
    const tp=$("#trashpage"); if(!tp)return;
    if(!tp.classList.contains("show")){tp.style.left="";return;}
    const tree=$("#p-tree"); if(!tree){tp.style.left="0px";return;}
    tp.style.left=Math.max(0,sideW()+Math.round(tree.getBoundingClientRect().right)+8)+"px";
  }
  /* API 고급 기능: 끄면(기본) 'API로 바로 실행'·AI 채팅·오케스트레이터 선택 등 API 전용 화면을 숨긴다(.adv). */
  const ADV_KEY="epicrew_adv_api";
  function advOn(){ try{ return Store.getItem(ADV_KEY)==="1"; }catch(_){ return false; } }
  function applyAdv(){
    const on=advOn(); document.body.classList.toggle("adv-on",on);
    const cb=$("#set-adv"); if(cb)cb.checked=on;
    if(!on&&typeof aiTab==="function"){ const ch=$("#ai-pane-chat"); if(ch&&!ch.hidden)aiTab("todo"); }
  }
  { const cb=$("#set-adv"); if(cb)cb.addEventListener("change",()=>{ try{Store.setItem(ADV_KEY,cb.checked?"1":"0");}catch(_){} applyAdv(); toast(cb.checked?"API 기능을 켰어요.":"API 기능을 껐어요. 할 일 목록으로 모두 쓸 수 있어요."); }); }
  applyAdv();
  const API_KEY_STORE="epicrew_apikeys";
  function loadApiKeys(){ try{return JSON.parse(Store.getItem(API_KEY_STORE))||{};}catch(_){return {};} }
  function openSettings(){
    const k=loadApiKeys();
    const an=$("#set-anthropic"), hg=$("#set-higgs"), gg=$("#set-google");
    if(an)an.value=k.anthropic||""; if(hg)hg.value=k.higgsfield||""; if(gg)gg.value=k.google||"";
    applyAdv();
    $("#settings").classList.add("show");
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
  /* 휴지통 카드: 무엇을 지웠는지 한눈에 — 그림 미리보기, 위치(작품 › 화 › 장면 › 컷), 내용, 지운 시각 */
  function tpCutPic(c){
    // 이미지 → 스토리보드 순으로, 가장 최근 그림
    const p=c&&c.pipe; if(!p)return "";
    for(const k of ["image","storyboard"]){ const st=p[k]; if(!st||!Array.isArray(st.versions)||!st.versions.length)continue;
      const v=repVer(st); if(v&&v.svg)return v.svg; }
    return "";
  }
  function tpThumb(c,big){
    const pic=tpCutPic(c);
    const no=(c&&c.number)?cutNo(c.number):cutWord();
    return '<div class="tp-thumb'+(big?" big":"")+(pic?"":" empty")+'"'+(pic?' data-tplight="1"':'')+'>'+(pic||'<span>그림 없음</span>')+
      '<span class="tp-no">'+esc(no)+'</span></div>';
  }
  function tpSceneTitle(t,sceneId){
    if(t.sceneTitle)return t.sceneTitle;
    const doc=scenarios.find(d=>d.id===t.docId), scn=doc&&doc.scenes.find(x=>x.id===sceneId);
    if(scn)return stripSlug(scn.title||"");
    const st=trash.find(x=>x.kind==="scene"&&x.data&&x.data.scene&&x.data.scene.id===sceneId);
    return st?stripSlug(st.data.scene.title||""):"";
  }
  function tpPath(parts){ return '<div class="tp-path">'+parts.filter(Boolean).map(x=>'<span>'+esc(x)+'</span>').join('<i>›</i>')+'</div>'; }
  function tpWhen(ts){
    if(!ts)return "";
    const d=new Date(ts), hm=String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
    const lbl=tpDateLabel(ts).split(" · ")[0];
    return (lbl==="오늘"||lbl==="어제"?lbl+" ":(d.getMonth()+1)+"월 "+d.getDate()+"일 ")+hm+"에 지움";
  }
  function tpCardBody(t){
    if(t.kind==="afile"||t.kind==="afolder")return fpTrashBody(t);
    if(t.kind==="look")return lkTrashBody(t);
    if(t.kind==="idea")return boardTrashBody(t);
    if(t.kind==="aver")return aeTrashBody(t);
    const proj=(projectTitle||"").trim()||"이 작품";
    const fromEp=(t.from||"").split(" · S#")[0] || (()=>{const d=scenarios.find(x=>x.id===t.docId);return d?epLabel(d):"";})();
    const strip=(cuts)=>{ const list=(cuts||[]).slice(0,6); if(!list.length)return '<div class="tp-none">'+cutWord()+' 없음</div>';
      return '<div class="tp-strip">'+list.map(c=>tpThumb(c,false)).join('')+((cuts.length>6)?'<span class="tp-more">외 '+(cuts.length-6)+'개</span>':'')+'</div>'; };
    if(t.kind==="cut"){
      const c=t.data||{}, scN=((t.from||"").match(/S#(\d+)/)||[])[1];
      const meta=[c.shot,c.camera,c.duration?c.duration+"초":""].filter(Boolean).join(" · ");
      return { pic:tpThumb(c,true),
        main: tpPath([proj,fromEp,scN?(scNo(scN)+" "+tpSceneTitle(t,t.sceneId)).trim():"",cutNo(c.number||"")])+
          '<div class="tp-desc">'+esc(c.description||c.prompt||"(설명 없음)")+'</div>'+
          (c.dialogue?'<div class="tp-dlg">대사 “'+esc(c.dialogue)+'”</div>':'')+
          (meta?'<div class="tp-meta">'+esc(meta)+'</div>':'') };
    }
    if(t.kind==="cuts"){
      const cuts=t.data||[], scN=((t.from||"").match(/S#(\d+)/)||[])[1];
      return { pic:"",
        main: tpPath([proj,fromEp,scN?(scNo(scN)+" "+tpSceneTitle(t,t.sceneId)).trim():""])+
          '<div class="tp-desc">다시 만들기 전 '+cutWord()+' '+cuts.length+'개 — 복원하면 지금 '+cutWord()+'과 서로 바뀌어요</div>'+strip(cuts) };
    }
    if(t.kind==="scene"){
      const sc=(t.data&&t.data.scene)||{}, cuts=(t.data&&t.data.cuts)||[];
      return { pic:"",
        main: tpPath([proj,fromEp,scNo(sc.number||"")+" "+stripSlug(sc.title||"")])+
          (sc.summary?'<div class="tp-desc">'+esc(sc.summary)+'</div>':'')+
          '<div class="tp-meta">'+cutWord()+' '+cuts.length+'개 함께 들어 있음</div>'+(cuts.length?strip(cuts):'') };
    }
    if(t.kind==="scenes"){
      const scs=(t.data&&t.data.scenes)||[], cbs=(t.data&&t.data.cutsByScene)||{};
      const n=scs.reduce((m,x)=>m+((cbs[x.id]||[]).length),0);
      return { pic:"",
        main: tpPath([proj,fromEp])+
          '<div class="tp-desc">장면을 다시 나누기 전 장면 '+scs.length+'개 ('+cutWord()+' '+n+'개) — 복원하면 지금 장면과 서로 바뀌어요</div>'+
          '<div class="tp-scenes">'+scs.slice(0,8).map(x=>'<span>'+scNo(x.number)+' '+esc(stripSlug(x.title||""))+'</span>').join('')+(scs.length>8?'<span>외 '+(scs.length-8)+'개</span>':'')+'</div>' };
    }
    const d=t.data||{};
    return { pic:"", main: tpPath([proj,t.label||epLabel(d)])+'<div class="tp-meta">장면 '+((d.scenes||[]).length)+'개</div>' };
  }
  // 휴지통 화면 = 이 작품 휴지통 + 라이브러리 휴지통(모든 작품 공용)
  function tpAll(){ return trash.concat(projectFiles.trash); }
  function tpKind(t){ return ({scenario:unitGroupLabel(),scene:"장면",cut:cutWord(),cuts:cutWord()+" 묶음",scenes:"장면 묶음",afile:"라이브러리 파일",afolder:"라이브러리 폴더",look:"룩",aver:"시트 그림",idea:"아이디어"})[t.kind]||"항목"; }
  async function tpPurge(t){
    if(!(await confirmDialog("‘"+(scLabelText(t.label)||"이 항목")+"’을(를) 영구 삭제할까요? 되돌릴 수 없어요.")))return;
    if(t.kind==="afile"||t.kind==="afolder"){ projectFiles.trash=projectFiles.trash.filter(x=>x.tid!==t.tid); fpSave(); } else { trash=trash.filter(x=>x.tid!==t.tid);persistLocal(); }
    fpSweep([t]); renderTrashPage(); renderTree(); if(t.kind==="idea")binFresh("idea"); toast("영구 삭제했습니다.");
  }
  async function tpEmpty(){
    if(!tpAll().length||!(await confirmDialog("휴지통을 비우면 모든 항목이 영구 삭제됩니다. 계속하시겠습니까?")))return;
    const old=tpAll(); trash=[]; projectFiles.trash=[]; persistLocal(); fpSave(); fpSweep(old); renderTrashPage(); renderTree(); if(old.some(t=>t.kind==="idea"))binFresh("idea"); toast("휴지통을 비웠습니다.");
  }
  function renderTrashPage(){
    const v=$("#tp-view"); if(!v)return;
    const all=tpAll();
    const cnt=$("#tp-count"); if(cnt)cnt.textContent=all.length;
    if(!all.length){ v.innerHTML='<div class="trash-empty" style="padding:60px 20px;">휴지통이 비어 있습니다.<br>지운 장면·컷과 라이브러리 파일은 여기로 옮겨져요. ‘복원’을 누르면 원래 자리로 돌아갑니다.</div>'; return; }
    const sorted=all.sort((a,b)=>(b.ts||0)-(a.ts||0));
    let h='<div class="tp-wrap"><div class="tp-inner">', lastDate=null;
    sorted.forEach(t=>{
      const dl=tpDateLabel(t.ts);
      if(dl!==lastDate){ h+='<div class="tp-date">'+dl+'</div>'; lastDate=dl; }
      let b; try{ b=tpCardBody(t); }catch(_){ b={pic:"",main:'<div class="tp-desc">'+esc(scLabelText(t.label)||"(제목 없음)")+'</div>'}; }
      h+='<div class="tp-card" data-t="'+t.tid+'">'+(b.pic||'')+
         '<div class="tp-main"><div class="tp-top"><span class="kind '+t.kind+'">'+tpKind(t)+'</span><span class="tp-when">'+esc(tpWhen(t.ts))+'</span></div>'+b.main+'</div>'+
         '<div class="tp-acts"><button class="act restore" data-act="restore" data-t="'+t.tid+'">복원</button>'+
         '<button class="act purge" data-act="purge" data-t="'+t.tid+'">영구삭제</button></div></div>';
    });
    h+='</div></div>';
    v.innerHTML=h;
    v.querySelectorAll("[data-tplight]").forEach(el=>el.addEventListener("click",()=>{ const sv=el.querySelector("svg,img"); if(sv)openLightbox(sv.outerHTML); }));
    v.querySelectorAll(".act").forEach(b=>b.addEventListener("click",async()=>{
      const t=tpAll().find(x=>x.tid===b.dataset.t); if(!t)return;
      if(b.dataset.act==="purge")tpPurge(t); else restoreTrash(t);
    }));
  }
  // 휴지통에서 되살리기: 지울 때 기억한 자리(pos)로 돌려놓는다. 자리 정보가 없는 예전 항목은 맨 뒤로.
  function putBack(arr,item,pos){ const at=(typeof pos==="number"&&pos>=0)?Math.min(pos,arr.length):arr.length; arr.splice(at,0,item); }
  function restoreTrash(t,quiet){
    const drop=()=>{ trash=trash.filter(x=>x.tid!==t.tid); };
    const done=msg=>{ persistLocal(); renderTrashPage(); renderTree(); if(!quiet)toast(msg); };
    if(t.kind==="look"){ lkRestore(t); drop(); done("룩을 룩 가이드에 복원했습니다."); return true; }
    if(t.kind==="idea"){ boardPut(boardCards().concat((t.data||{}).cards||[])); drop(); done("아이디어 보드에 복원했습니다."); return true; }
    if(t.kind==="aver"){ if(!aeRestoreVer(t))return false; drop(); done("그림을 "+asWord((t.data||{}).assetKind)+" ‘"+((t.data||{}).assetName||"")+"’의 버전으로 복원했습니다."); return true; }
    if(t.kind==="afile"||t.kind==="afolder"){ fpRestore(t); drop(); done(t.kind==="afile"?"파일을 라이브러리에 복원했습니다.":"폴더를 라이브러리에 복원했습니다."); return true; }
    if(t.kind==="scenario"){
      saveActiveFromUI(); putBack(scenarios,t.data,t.pos); drop();
      treeOpen.add("grp-scn"); done(unitGroupLabel()+"을(를) 복원했습니다.");
      return true;
    }
    if(t.kind==="scene"){
      let sc=scenarios.find(s=>s.id===t.docId);
      if(!sc){ const st=trash.find(x=>x.kind==="scenario"&&x.data&&x.data.id===t.docId); if(st&&restoreTrash(st,true))sc=scenarios.find(s=>s.id===t.docId); }
      if(!sc){toast("원래 "+unitGroupLabel()+"이(가) 없어 복원할 수 없습니다.",true);return false;}
      const isA=sc.id===activeId&&!uiStale; if(isA&&sc.sync)syncActive(true);
      const full=isA?editor.value:(sc.text||""), bl=sc.sync?textBlocks(full):[], tied=sc.sync&&bl.length===sc.scenes.length;   // 글과 장면이 이어진 화
      putBack(sc.scenes,t.data.scene,t.pos); sc.cutsByScene[t.data.scene.id]=t.data.cuts||[];
      sc.scenes.forEach((s,k)=>s.number=k+1);
      if(tied){   // 시나리오 글도 제자리에 되돌린다. 글이 없으면 다음 맞추기 때 장면이 다시 빠진다
        const i=sc.scenes.indexOf(t.data.scene), at=bl[i]?bl[i].start:full.length, pre=full.slice(0,at).replace(/\s+$/,"");
        const nt=renumberScenesInText((pre?pre+"\n\n":"")+String(t.data.scene.src||t.data.scene.title||"").trim()+"\n\n"+full.slice(at).replace(/^\n+/,""));
        if(isA){ setEditorText(nt); syncActive(true); } else sc.text=nt;
      }
      drop();
      if(sc.id===activeId){ renderScenes(); renderCuts(); updateHighlight(); }
      done("장면을 원래 자리에 복원했습니다.");
      return true;
    }
    if(t.kind==="scenes"){
      const doc=scenarios.find(s=>s.id===t.docId);
      if(!doc){toast("원래 "+unitGroupLabel()+"이(가) 없어 복원할 수 없습니다.",true);return false;}
      drop(); trashSceneSet(trash,doc);   // 지금 장면은 휴지통으로 (서로 바꾸기)
      doc.scenes=t.data.scenes||[]; doc.cutsByScene=t.data.cutsByScene||{};
      if(doc.id===activeId){ scenes=doc.scenes; cutsByScene=doc.cutsByScene; selectedSceneId=null; editingSceneId=null; renderScenes(); renderCuts(); updateHighlight(); }
      done("이전 장면으로 되돌렸습니다. 바로 전 장면은 휴지통에 있어요.");
      return true;
    }
    if(t.kind==="cuts"){
      const doc=scenarios.find(s=>s.id===t.docId);
      let scn=doc&&doc.scenes.find(s=>s.id===t.sceneId);
      if(doc&&!scn){ const st=trash.find(x=>x.kind==="scene"&&x.docId===t.docId&&x.data&&x.data.scene&&x.data.scene.id===t.sceneId); if(st&&restoreTrash(st,true))scn=doc.scenes.find(s=>s.id===t.sceneId); }
      if(!scn){toast("원래 장면이 없어 복원할 수 없습니다.",true);return false;}
      drop(); trashCutSet(trash,doc,scn);
      doc.cutsByScene[scn.id]=t.data||[];
      if(doc.id===activeId){ renderScenes(); renderCuts(); if($("#sw")&&$("#sw").classList.contains("show")&&typeof renderSBBoard==="function")renderSBBoard(); }
      done("이전 "+cutWord()+"으로 되돌렸습니다. 바로 전 "+cutWord()+"은 휴지통에 있어요.");
      return true;
    }
    if(t.kind==="cut"){
      let sc=scenarios.find(s=>s.id===t.docId);
      // 장면째 휴지통에 있으면 장면부터 함께 되살린다.
      if(!(sc&&sc.cutsByScene[t.sceneId])){
        const st=trash.find(x=>x.kind==="scene"&&x.docId===t.docId&&x.data&&x.data.scene&&x.data.scene.id===t.sceneId);
        if(st&&restoreTrash(st,true)) sc=scenarios.find(s=>s.id===t.docId);
        if(sc&&!sc.cutsByScene[t.sceneId]&&sc.scenes.some(s=>s.id===t.sceneId)) sc.cutsByScene[t.sceneId]=[];
      }
      const arr=sc&&sc.cutsByScene[t.sceneId];
      if(!arr){toast("원래 장면이 없어 복원할 수 없습니다.",true);return false;}
      putBack(arr,t.data,t.pos); arr.forEach((c,k)=>c.number=k+1);
      drop();
      if(sc.id===activeId){ renderScenes(); renderCuts(); if($("#sw")&&$("#sw").classList.contains("show")){  if(typeof renderSBBoard==="function")renderSBBoard(); } }
      done(cutWord()+"을 원래 자리에 복원했습니다.");
      return true;
    }
    return false;
  }
  { const c=$("#tp-close"); if(c)c.addEventListener("click",closeTrashPage);
    const cl=$("#tp-clear"); if(cl)cl.addEventListener("click",tpEmpty); }
  // 다크 / 라이트 모드 전환 (js/theme.js): 왼쪽 줄 맨 아래 단추
  function syncThemeUI(){
    const t=window.EpiTheme?EpiTheme.get():"dark";
    const ri=document.querySelector('.trail-ic[data-rail="theme"]'); if(ri){ ri.innerHTML=(t==="light"?'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg>':'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/></svg>'); ri.setAttribute("aria-label",t==="light"?"다크 모드로":"라이트 모드로"); }
  }
  document.addEventListener("epicrew-theme",syncThemeUI);
  { const rail=$("#trail-end"); if(rail&&!rail.querySelector('[data-rail="theme"]')){ const b=document.createElement("button"); b.className="trail-ic"; b.dataset.rail="theme"; rail.appendChild(b); syncThemeUI(); } }
  // 두 번 누르기(이름 고치기)의 두 번째 누름은 무시하고, 이름 고치기는 처음 누른 화로 한다.
  let docClicked=null;
  treeBody.addEventListener("click",e=>{
    if(e.target.closest(".docname-edit,.nsc-ed"))return;
    { const m=e.target.closest("[data-scmenu]"); if(m){ scMenu(m,m.dataset.scmenu); return; } }
    if(e.detail>1&&!e.target.closest("button"))return;
    { const d=e.target.closest(".tnode.doc"); docClicked=d&&!e.target.closest("button")?d.dataset.doc:null; }
    const scren=e.target.closest("[data-scren]");
    if(scren){e.stopPropagation();renamingDocId=null;renamingScene={doc:scren.dataset.scdoc,id:scren.dataset.scren};renderTree();return;}
    const car=e.target.closest(".caret");
    if(car&&car.dataset.toggle){e.stopPropagation();tog(car.dataset.toggle);return;}
    const dmenu=e.target.closest("[data-docmenu]");
    if(dmenu){e.stopPropagation();openDocMenu(dmenu,dmenu.dataset.docmenu);return;}
    const ddel=e.target.closest("[data-docdel]");
    if(ddel){e.stopPropagation();deleteScenario(ddel.dataset.docdel);return;}
    const gadd=e.target.closest("[data-grpadd]");
    if(gadd){e.stopPropagation();const k=gadd.dataset.grpadd;
      if(k==="scn"){ navLeave(); addScenario(); navSync(); }
      else if(k==="folder"){ if(!fpShown())openFilePage(); fpView=null; fpNewFolder(); }
      else if(k==="char")openCastPage("casting");
      else if(k==="loc")openLocPage("gen");
      return;}
    { const go=e.target.closest("[data-ht]"); if(go){ const k=go.dataset.ht; if(k!=="idea"&&k!=="plan")goAssetMenu(k); else if(k!==menuKey())treeGo(activeId,k,()=>navGo(k)); return; } }
    { const go=e.target.closest("[data-goscene]"); if(go){ goScene(go.dataset.goscene); return; } }
    { const nv=e.target.closest("[data-nav]"); if(nv){ const k=nv.dataset.nav; treeGo(activeId,k,()=>navGo(k)); return; } }
    if(e.target.closest("[data-gotrash]")){ openTrashPage(); return; }
    { const am=e.target.closest("[data-asmenu]"); if(am){ goAssetMenu(am.dataset.asmenu); return; } }
    { const go=e.target.closest("[data-gofolder]"); if(go){ fpFolder=go.dataset.gofolder||null; fpView=null; fpRen=null; fpSel.clear(); if(fpShown())renderFilePage(); else openFilePage(); return; } }
    const cnav=e.target.closest("[data-castnav]"); if(cnav){openCastPage(cnav.dataset.castnav);return;}
    const lnav=e.target.closest("[data-locnav]"); if(lnav){openLocPage(lnav.dataset.locnav);return;}
    const grp=e.target.closest(".tnode.group");
    if(grp){tog(grp.dataset.toggle);return;}
    const doc=e.target.closest(".tnode.doc");
    if(doc){ goDoc(doc.dataset.doc); return; }
    const node=e.target.closest(".tnode.scene");
    if(!node)return;
    const docId=node.dataset.doc, id=node.dataset.id;
    if(docId&&docId!==activeId)switchScenario(docId);
    treeOpen.add(id);
    selectScene(id);
    openSceneWorkspace(id);
  });
  treeBody.addEventListener("dblclick",e=>{
    if(!docClicked||e.target.closest("button,.docname-edit"))return;
    const id=docClicked; if(treeGo.run)treeGo.run();   // 화 바꾸기를 먼저 끝내야 이름 칸이 다시 그려지며 닫히지 않는다
    setTimeout(()=>{ renamingDocId=id; renderTree(); },0);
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
      const mv=(act,dir)=>{ const b=m.querySelector('[data-act="'+act+'"]'); if(b)b.addEventListener("click",()=>{ const id=docMenuId; closeDocMenu(); if(id)moveScenario(id,dir); }); };
      mv("up",-1); mv("down",1);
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
    "입력에 [룩 가이드]·[등장인물 시트]·[장소 시트]가 있으면 그것이 이 작품의 고정 설정이다: prompt에 인물을 쓸 때는 시트의 외형·의상 핵심을 짧게 넣어 컷마다 같은 인물로 보이게 하고, 장소·스타일과 어긋나게 쓰지 마라. "+
    "반드시 JSON 배열만 출력. 코드펜스·설명 금지.";
  const PANEL_SYS="너는 세로 스크롤 웹툰 콘티 작가다. 주어진 스토리 원문을 웹툰의 칸(panel) 단위로 분해하라. "+
    "원문의 대사·지문·행동·감정을 절대 누락하지 말고 각 칸에 정확히 배분하라. 한 칸에는 한 순간만 담는다. "+
    "각 객체 키: number(정수), "+
    "shot(칸 구도, 예 '전신','상반신','클로즈업','배경 컷','손 클로즈업'), "+
    "camera(앵글·시점, 예 '아이레벨','하이앵글','인물 어깨 너머'), "+
    "description(칸에 그릴 장면을 한 문장으로, 한국어), "+
    "dialogue(말풍선 대사를 원문 그대로 '인물명: 대사' 형식, 여러 개면 줄바꿈(\\n)으로 구분, 없으면 빈 문자열), "+
    "audio(효과음 글자·나레이션 박스·속마음, 없으면 빈 문자열), "+
    "duration(이 칸을 읽는 데 걸리는 대략 초, 2~6 사이 정수. 여백·긴 칸은 길게), "+
    "prompt(이 칸 그림을 생성할 한국어 이미지 프롬프트. 그림체는 [룩 가이드]을 따르고, 구도·인물 표정·동작·배경을 2~3문장으로. 말풍선·글자는 그리지 않는다). "+
    "입력에 [등장인물 시트]·[장소 시트]가 있으면 인물 외형·의상과 장소를 그 시트대로 유지하라. "+
    "반드시 JSON 배열만 출력. 코드펜스·설명 금지.";
  function cutSys(){ return fmt().cut==="칸"?PANEL_SYS:CUT_SYS; }
  /* 장면 전체가 공유하는 고정 비주얼 룩(공간·조명·색감 등) — 모든 컷 생성에 공통 주입 */
  const LOOK_SYS="너는 영화 촬영감독이다. 주어진 '장면 설정값'을 중심으로, 이 장면의 모든 컷이 공유하는 비주얼 룩을 간결하게 한 줄로 정리하라. "+
    "설정값(장소·시간대·날씨·조명·카메라 등)을 그대로 살리고, 설정에 없는 내용은 최소한으로만 자연스럽게 보완하라. "+
    "[룩 가이드]·[장소 시트]가 주어지면 그 화풍·톤·공간을 그대로 따르라. 컷마다 달라지는 샷 사이즈·카메라 움직임·인물 동작, 화면비·해상도는 절대 쓰지 마라. 한국어 1~2문장(간결하게), 본문만 출력. 머리말·따옴표·코드펜스 금지.";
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
      (sc.summary?("\n\n참고 요약: "+sc.summary):"")+assetSheetBlock(sc),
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
    $("#co-gen").textContent=(mode==="split")?"API로 바로 나누기":"API로 바로 생성";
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
    if(e.target.closest("#cutopts")||e.target.closest(".sc-act.gen")||e.target.closest(".cut-split")||e.target.closest("#sb-gencuts"))return;
    closeCutOpts();
  });
  /* AI 버튼 공통 선택창: 기본은 '할 일 목록에 담기'(Claude 구독), 보조로 'API로 바로 실행'(크레딧 사용). */
  let routeAct=null, routeAnchor=null;
  function openRoute(anchor,title,act){
    if(!advOn()){ closeRoute(); if(act&&act.todo)act.todo(); return; }   // API 기능이 꺼져 있으면 바로 할 일 목록에 담는다
    const p=$("#routepop");
    if(p.classList.contains("show")&&routeAnchor===anchor){ closeRoute(); return; }
    if(routeAnchor)routeAnchor.classList.remove("rp-on");
    routeAct=act; routeAnchor=anchor; anchor.classList.add("rp-on"); $("#rp-h").textContent=title;
    p.classList.add("show");
    const r=anchor.getBoundingClientRect();
    let left=r.right-p.offsetWidth; if(left<8)left=8; if(left+p.offsetWidth>window.innerWidth-8)left=window.innerWidth-8-p.offsetWidth;
    let top=r.bottom+6; if(top+p.offsetHeight>window.innerHeight-8)top=Math.max(8,r.top-p.offsetHeight-6);
    p.style.left=left+"px"; p.style.top=top+"px";
  }
  function closeRoute(){ $("#routepop").classList.remove("show"); if(routeAnchor)routeAnchor.classList.remove("rp-on"); routeAnchor=null; }
  $("#rp-todo").addEventListener("click",()=>{ const a=routeAct; closeRoute(); if(a&&a.todo)a.todo(); });
  $("#rp-api").addEventListener("click",()=>{ const a=routeAct; closeRoute(); if(a&&a.api)a.api(); });
  document.addEventListener("mousedown",e=>{
    if(!$("#routepop").classList.contains("show"))return;
    if(e.target.closest("#routepop")||(routeAnchor&&routeAnchor.contains(e.target)))return;
    closeRoute();
  });
  document.addEventListener("keydown",e=>{ if(e.key==="Escape"){ if($("#routepop").classList.contains("show"))closeRoute(); } });
  /* 재생성을 누르면 버튼 옆에 뜨는 작은 코멘트 창. 원하는 점을 적고 담기(Enter) → 할 일의 추가 요청(memo)으로 들어간다. 비워도 담긴다.
     바깥을 눌러 닫히면 적던 글은 key(컷)마다 기억해 두었다가 다시 열 때 보여 준다. 취소·Esc는 버린다. run(memo)는 담았으면 참을 돌려준다. */
  const genAskEl=document.createElement("div");
  genAskEl.id="gen-ask"; genAskEl.hidden=true;
  genAskEl.innerHTML='<div class="ga-h"></div><textarea rows="3" placeholder="바꾸고 싶은 점 (비워도 돼요)"></textarea>'+
    '<div class="ga-bar"><button class="ga-no">취소</button><button class="ga-ok">담기</button></div>';
  document.body.appendChild(genAskEl);
  const genAskTa=genAskEl.querySelector("textarea"), genAskDraft=new WeakMap();
  let genAsk=null;   // {anchor,key,run}
  function genAskPlace(){
    const r=genAsk.anchor.getBoundingClientRect(), w=genAskEl.offsetWidth, h=genAskEl.offsetHeight, M=8;
    let y=r.bottom+6; if(y+h>innerHeight-M)y=Math.max(M,r.top-h-6);
    genAskEl.style.left=Math.max(M,Math.min(r.right-w,innerWidth-w-M))+"px"; genAskEl.style.top=y+"px";
  }
  function genAskClose(keep){
    if(!genAsk)return; const g=genAsk, v=genAskTa.value; genAsk=null; genAskEl.hidden=true;
    if(keep&&v.trim())genAskDraft.set(g.key,v); else genAskDraft.delete(g.key);
  }
  async function genAskOpen(anchor,title,key,run){
    if(genAsk){ const same=genAsk.anchor===anchor; genAskClose(true); if(same)return; }
    if(!(await ctNeedCloud()))return;   // 다 적은 뒤에 막히지 않게 먼저 확인
    genAsk={anchor,key,run}; genAskEl.querySelector(".ga-h").textContent=title;
    genAskTa.value=genAskDraft.get(key)||""; genAskEl.hidden=false; genAskPlace(); genAskTa.focus();
  }
  async function genAskSubmit(){
    if(!genAsk)return; const g=genAsk, memo=genAskTa.value;
    genAskClose(true);   // 못 담으면(잠긴 컷 취소 등) 적은 글이 남아 있게
    if(await g.run(memo.trim()))genAskDraft.delete(g.key);
  }
  genAskEl.querySelector(".ga-ok").addEventListener("click",genAskSubmit);
  genAskEl.querySelector(".ga-no").addEventListener("click",()=>genAskClose());
  genAskTa.addEventListener("keydown",e=>{
    if(e.isComposing||e.keyCode===229)return;   // 한글 입력 중인 글자는 그대로
    if(e.key==="Enter"&&!e.shiftKey){ e.preventDefault(); genAskSubmit(); }
    else if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); genAskClose(); }
  });
  document.addEventListener("mousedown",e=>{ if(genAsk&&!genAskEl.contains(e.target)&&!genAsk.anchor.contains(e.target))genAskClose(true); },true);
  document.addEventListener("scroll",e=>{ if(genAsk&&genAsk.anchor.isConnected&&!genAskEl.contains(e.target))genAskPlace(); },true);
  function sceneSourceText(sc){const r=sceneRange(sc);return r?editor.value.slice(r.start,r.end).trim():"";}
  async function generateCuts(opts){
    opts=opts||{};
    const sc=scenes.find(s=>s.id===selectedSceneId);
    if(!sc){toast("장면을 먼저 선택하세요.",true);return;}
    if((cutsByScene[sc.id]||[]).length && !(await confirmDialog("컷을 다시 생성하면 지금 컷은 휴지통으로 옮겨집니다(휴지통에서 되살릴 수 있어요). 계속하시겠습니까?")))return;
    if(!(await lockAsk(cutsByScene[sc.id],"이 장면 "+cutWord()+"을 다시 만들까요")))return;
    const src=sceneSourceText(sc);
    let req=cutWord()==="칸"?"위 스토리 원문을 충실히 반영하여 이 장면을 세로 스크롤 웹툰의 칸(panel) 리스트로 분해해줘.":"위 스토리 원문을 충실히 반영하여 이 장면을 Seedance 2.0 영상 생성용 컷(Cut) 리스트로 분해해줘.";
    if(opts.count)req+=" 반드시 정확히 "+opts.count+"개의 컷으로 분해하라.";
    if(opts.dur)req+=" 각 컷의 duration(길이)은 약 "+opts.dur+"초를 기준으로 맞추되 동작 호흡에 따라 ±1~2초 범위에서만 조정하라.";
    blurActiveEditable();
    showBusy("컷을 생성하는 중입니다…");
    // 룩 + 컷 두 번 호출을 한 작업으로 묶어 비용 확인은 한 번만 묻는다.
    const costJob=aiCostBegin(cutWord()+" 생성"); costJob.multi=true;
    try{
      if(!(sc.look&&sc.look.trim())){ try{ sc.look=await genSceneLook(sc,src); }catch(e){ if(e&&e.message===AI_CANCELLED)throw e; } }
      const lookTxt=(sc.look&&sc.look.trim())?("\n\n=== 이 장면의 공통 비주얼 룩(모든 컷이 동일하게 공유) ===\n"+sc.look.trim()):"";
      const o=await callClaude(
        "장면 제목: "+sc.title+"\n요약: "+sc.summary+"\n설명: "+sc.description+
        "\n로케이션: "+(sc.location||"")+"\n등장인물: "+(sc.characters||"")+
        lookTxt+sceneSetTxt(sc,true)+assetSheetBlock(sc)+
        "\n\n=== 스토리 원문(이 장면) ===\n"+(src||"(원문 없음 — 요약·설명 기반으로 작성)")+
        "\n\n"+req,
        cutSys()
      );
      const newCuts=parseArray(o);
      if((cutsByScene[sc.id]||[]).length)trashCutSet(trash,active(),sc);
      cutsByScene[sc.id]=newCuts.map((c,i)=>({number:c.number||i+1,shot:c.shot||"",
        camera:c.camera||"",description:c.description||"",dialogue:c.dialogue||"",audio:c.audio||"",
        prompt:c.prompt||c.pnote||"",duration:normSec(c.duration)}));
      renderCuts(); if($("#sw")&&$("#sw").classList.contains("show")&&typeof renderSBBoard==="function")renderSBBoard(); toast(cutsByScene[sc.id].length+"개 "+cutWord()+"을 생성했습니다.");
    }catch(e){
      if(e&&e.message===AI_CANCELLED){ renderCuts(); toast(cutWord()+" 생성을 취소했습니다."); return; }
      toast("컷 생성 실패: "+e.message,true);
    }
    finally{ hideBusy(); aiCostEnd(costJob); }
  }

  /* ===== Claude에게 맡기기 · 할 일 목록 (API 크레딧 대신 Claude 구독으로 작업) =====
     오른쪽 AI 패널의 '할 일 목록' 탭에 Claude에게 시킬 일을 모아 두었다가 '전달하기'로 한꺼번에 보낸다.
     할 일은 사용자 클라우드(epicrew_kv, 키 epicrew_task.<id>)에 저장된다. 상태 흐름:
       draft(목록에 담김) → pending(전달함, Claude 대기) → done(Claude가 결과 씀) → applied(앱이 작품에 넣음) | failed
     전달하기를 누르면 문구("EPICREW 할 일 처리해줘 (N개 …)")가 복사되고, 사용자가 'Claude에서 열기'로 연 새 대화에서 보내거나 쓰던 대화에 붙여넣으면
     Claude가 tools/epicrew_cloud.py로 대기 중인 할 일을 모두 읽어 결과(result)를 쓰고 status를 "done"으로 바꾼다.
     앱은 결과를 받아 작품에 넣는다(Claude는 작품 데이터를 직접 고치지 않음 → 앱에서 고치던 내용과 부딪히지 않음).
     할 일 형식: {v:1,id,kind,status,order,createdAt,sentAt,projectId,projectTitle,docId,docLabel,sceneId,sceneNumber,sceneTitle,
                 title,memo(사용자 추가 요청),guide(지침),prompt(입력),output(결과 형식),result,error,doneAt,appliedAt}
     새 작업 종류: TASK_KINDS에 {label, apply(task)→설명}을 추가하고 할 일을 담는 버튼만 만들면 된다. */
  const TASK_PREFIX="epicrew_task.", TASK_PHRASE=window.EPI_TRIAL?"EPICREW 시험판 할 일 처리해줘":"EPICREW 할 일 처리해줘";
  const TASK_KINDS={ cuts:{label:"컷 생성", apply:applyCutsTask}, scenes:{label:"장면 나누기", apply:applyScenesTask},
    split:{label:"컷 나누기", apply:applySplitTask}, frames:{label:"그림 생성", apply:applyFramesTask},
    sceneinfo:{label:"장면 정리", apply:applySceneInfoTask}, sceneset:{label:"장면 설정", apply:applySceneSetTask}, imgprompts:{label:"프롬프트", apply:applyImgPromptsTask}, draft:{label:"스토리 초안", apply:applyDraftTask}, note:{label:"요청", apply:applyNoteTask}, asset:{label:"어셋 묘사", apply:applyAssetTask}, assetimg:{label:"어셋 그림", apply:applyAssetImgTask}, endimg:{label:"끝 그림", apply:applyEndImgTask}, lookdesc:{label:"룩 설명", apply:applyLookDescTask}, looken:{label:"룩 영문", apply:applyLookEnTask}, looktest:{label:"룩 테스트", apply:applyLookTestTask} };
  const NOTE_GUIDE="사용자가 EPICREW 앱에서 남긴 자유 요청이다. 아래 [앱 위치]의 작품·장면을 대상으로 요청을 처리하라. "+
    "필요하면 `python3 tools/epicrew_cloud.py project <작품 id>`로 작품 내용을 읽어 참고한다. 작품 데이터는 직접 고치지 말고, "+
    "사용자가 바로 읽을 결과(다듬은 글·아이디어·목록 등)를 한국어로 reply에 적는다. "+
    "요청이 컷 내용을 만들거나 고치는 일(그림 프롬프트·영상 프롬프트·컷 설명·대사 등)이면 reply와 함께 cuts 배열도 내라: "+
    "[{\"cut\": 컷 번호, 바꿀 칸만}] — 칸은 imgPrompt(영어 그림 프롬프트), prompt(한국어 영상 프롬프트), description, shot, angle(앵글), lens(렌즈), camera, expression(표정), emotion(감정), dialogue, audio, duration. "+
    "앱이 [앱 위치]의 장면(다른 장면이면 sceneId) 컷에 바로 넣는다. 컷을 새로 만들거나 지우지는 않는다.\n"+
    "[그림도 바꿀지 묻기] 컷 그림에 보이는 것(사이즈·구도·인물·행동·장소·조명 등)을 바꾸는 요청이고 그 컷에 이미 그림이 있으면, 프롬프트만 바꾸고 끝내지 않는다. "+
    "결과를 내기 전에 대화에서 사용자에게 '그림도 새로 만들까요?'라고 먼저 묻는다(요청에 그림·이미지를 새로 만들라는 말이 이미 있으면 묻지 않고 만든다). "+
    "새로 만들면 바뀐 프롬프트로 그림을 만들어 그 컷 항목의 \"svg\"에 넣는다(밖에서 만든 그림은 <svg viewBox=…><image href=\"data:image/jpeg;base64,…\"/></svg>로 감싼다) — 앱이 새 버전으로 넣는다. "+
    "그대로 두기로 하면 그 컷 항목에 \"keepImage\": true를 넣는다. 둘 다 없으면 앱이 결과를 넣은 뒤 할 일 목록에서 사용자에게 다시 묻는다.\n"+
    "[잠긴 컷] 잠긴 컷(할 일의 locks)을 바꾸는 결과를 내기 전에는 대화에서 사용자에게 '잠긴 컷인데 고칠까요?'라고 한 번 더 확인한다. "+
    "사용자가 허락하면 그 컷 항목에 \"confirmed\": true를 넣고, 아니면 그 컷은 빼고 처리한다. 앱에서 이미 확인한 컷(lockOk)은 다시 묻지 않는다. 확인 없이 낸 잠긴 컷 결과는 앱이 넣지 않는다.";
  const NOTE_CUT_FIELDS=["imgPrompt","prompt","description","shot","angle","lens","camera","expression","emotion","dialogue","audio","duration"];
  const NOTE_PIC_FIELDS=["imgPrompt","description","shot","angle","lens","camera","expression","emotion"];   // 바뀌면 그림과 달라지는 칸
  // 잠겨 있어 넣지 않은 컷 안내
  function lockHeldMsg(held){ return held&&held.length?" · 잠긴 "+held.map(n=>cutNo(n)).join(", ")+"은 그대로 둠":""; }
  // 자유 요청 결과: reply는 목록에 보여 주고, cuts가 있으면 해당 장면 컷의 칸을 바꾼다.
  // 그림에 보이는 칸이 바뀌었는데 새 그림(svg)도, 그대로 두기(keepImage)도 없으면 t.askImg에 남겨 할 일 목록에서 "그림도 새로 만들까요?"를 묻는다.
  function applyNoteTask(t){
    const r=t.result||{}, list=Array.isArray(r.cuts)?r.cuts:[], vids=Array.isArray(r.vids)?applyVids(t,r):"";
    if(!list.length)return vids||"답변";
    const sid=r.sceneId||t.sceneId;
    if(!t.docId||!sid)throw new Error("어느 장면의 컷인지 알 수 없어요(답 글은 목록에 있어요).");
    let n=0, pics=0; const held=[], ask=[];
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t), arr=(d.cutsByScene||{})[sid];
      if(!arr||!arr.length)throw new Error("장면의 컷을 찾을 수 없어요(답 글은 목록에 있어요).");
      list.forEach(x=>{ if(!x)return; const c=arr.find(c=>String(c.number)===String(x.cut)); if(!c)return;
        if(!lockPass(t,c,x)){ held.push(c.number); return; }
        let ch=false, look=false; if(x.svg)keepVerData(c,"storyboard");
        NOTE_CUT_FIELDS.forEach(k=>{ if(x[k]==null)return;
          if(k==="duration"){ const v=Number(x[k]); if(v>0){ c.duration=v; ch=true; } return; }
          const v=String(x[k]).trim(); if(v||k==="dialogue"){ if(NOTE_PIC_FIELDS.includes(k)&&v!==String(c[k]||"").trim())look=true; c[k]=v; ch=true; } });
        if(x.imgPrompt!=null&&String(x.imgPrompt).trim())markImgPromptAuto(c,null,t.lookSig,sid===t.sceneId?t.sceneSig:null);   // Claude가 지금 내용에 맞춰 쓴 프롬프트
        const svg=x.svg?extractSVG(String(x.svg)):"";
        if(svg){ const st=ensureCutPipe(c).storyboard;
          st.versions.push({id:"v"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),svg,prompt:String(c.imgPrompt||c.description||"").trim(),ts:Date.now(),by:"claude",isNew:true,data:verData(c,t.memo)});
          st._view=st.versions.length-1; pics++; ch=true; }
        else if(look&&!x.keepImage){ const p=ensureCutPipe(c); if(repVer(p.storyboard)||repVer(p.image))ask.push(c.number); }
        if(ch)n++; });
      if(!n&&!held.length)throw new Error("넣을 컷 내용이 없어요(컷 번호가 바뀌었을 수 있어요). 답 글은 목록에 있어요.");
    });
    if(ask.length){ t.askImg={sceneId:sid,cuts:ask}; } else delete t.askImg;
    if(t.projectId===curProjectId){ renderCuts(); if($("#sw")&&$("#sw").classList.contains("show")){ renderSBBoard(); } }
    return "컷 "+n+"개 수정"+(pics?"·그림 "+pics+"장":"")+lockHeldMsg(held)+(ask.length?" (그림도 새로 만들지 할 일 목록에서 골라 주세요)":"");
  }
  // Claude가 만든 컷 영상(note 결과 vids=[{cut,data:"data:video/…",name,size}])을 컷에 넣는다. 처리 도구가 파일을 Storage에 올리고, 앱이 읽을 때 data로 돌아온다.
  function applyVids(t,r){
    const sid=t.vidNode?t.sceneId:r.sceneId||t.sceneId, held=[]; let n=0, old=null;
    if(!r.vids.every(x=>/^data:video\//.test((x&&x.data)||"")))throw new Error("영상 파일을 받지 못했어요. 잠시 뒤 새로고침해 주세요.");
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t), arr=(d.cutsByScene||{})[sid]||[], sc=(d.scenes||[]).find(s=>s.id===sid);
      const make=x=>{ const mid=nid("m"); Store.setItem(FP_MEDIA+mid,x.data); return {id:nid("vd"),mid,name:x.name||"Claude 영상",type:x.data.slice(5,x.data.indexOf(";")),size:x.size||0,ts:Date.now(),by:"claude"}; };
      if(!sc)throw new Error("영상을 넣을 장면을 찾을 수 없어요(지워졌거나 다시 나뉘었을 수 있어요).");
      if(t.vidNode){ r.vids.forEach(x=>{ vgPut(sc,arr,t.vidNode,t.vidKeys||[],Object.assign(make(x),t.vidPics?{pics:t.vidPics,cams:t.vidCams||[]}:{},t.vidSet?{set:t.vidSet,res:t.vidRes,from:t.vidBase||""}:{})); n++; });
        const m=r.end&&sc.vg.nodes.find(k=>k.id===t.vidNode); if(m&&/^data:image\//.test(r.end.img||""))old=vePut(m,r.end,t.endFrom); return; }
      r.vids.forEach(x=>{ const c=arr.find(c=>String(c.number)===String(x.cut)); if(!c)return;
        if(!lockPass(t,c,x)){ held.push(c.number); return; }
        const v=make(x); if(sc.vg){ vgCids(arr); const m=sc.vg.nodes.find(k=>k.cuts.length===1&&k.cuts[0]===c.cid); vgPut(sc,arr,m?m.id:"",[c.cid],Object.assign({},v)); }
        if(!Array.isArray(c.vids))c.vids=[]; c.vids.push(v); c.vidSel=v.id; n++; });
      if(!n&&!held.length)throw new Error("영상을 넣을 컷을 찾을 수 없어요(지워졌거나 번호가 바뀌었을 수 있어요).");
    });
    if(old)vgFree([old]); if(r.end)r.end.img="";
    r.vids.forEach(x=>{ x.data=""; });   // 파일은 따로 저장했으니 할 일 기록에서는 비운다
    if(mpView==="video")renderVideo();
    return "영상 "+n+"개"+lockHeldMsg(held);
  }
  // 문구가 채워진 Claude 새 대화 주소(공식 "Pre-fill sessions" 주소 형식). 사용자가 보내기를 눌러야 시작된다.
  // 새 대화는 프로젝트의 기억을 모를 수 있어 처리 방법이 적힌 파일을 함께 알려 준다.
  const CLAUDE_REPO="s3dcomp-mj/EPICREW", CLAUDE_ENV="Default";
  function claudeLink(phrase){
    const how="처리 방법은 저장소의 tools/epicrew_cloud.py 맨 위 설명을 따라 줘."+(window.EPI_TRIAL?" 시험판이라 모든 명령에 --beta를 붙여야 해.":"")+" 코드는 고치지 말고, 끝나면 한국어로 짧게 알려 줘.";
    return "https://claude.ai/code?prompt="+encodeURIComponent(phrase+"\n\n"+how)+"&repositories="+encodeURIComponent(CLAUDE_REPO)+"&environment="+encodeURIComponent(CLAUDE_ENV);
  }
  let ctasks=[], ctPollT=null, ctBusy=false, ctLastSent=null, ctMarkRaf=0;
  const CT_TABS=[["plan","보낼 일"],["work","하는 중"],["me","확인"],["end","끝난 일"]];   // "확인할 일" 탭은 있을 때만 보인다
  let ctTab="plan", ctTabN=0; const ctOpen=new Set();   // 지금 보는 탭 / 그 탭의 개수 / 답을 펼쳐 둔 할 일
  let ctFilter="";   // 할 일 거르기: ""=전체, "p:작품id", "k:종류"
  function ctOn(){ return !!(window.Cloud&&Cloud.isOn()); }
  function ctSave(t){ return Cloud.kvPut(TASK_PREFIX+t.id, JSON.stringify(t)); }
  function ctNewId(){ return "t"+Date.now().toString(36)+Math.random().toString(36).slice(2,6); }
  function ctDrafts(){ return ctasks.filter(t=>t.status==="draft").sort((a,b)=>(a.order||0)-(b.order||0)); }
  function ctNextOrder(){ return ctasks.reduce((m,t)=>Math.max(m,t.order||0),0)+1; }
  async function copyText(s){
    try{ await navigator.clipboard.writeText(s); return true; }catch(_){}
    try{ const ta=document.createElement("textarea"); ta.value=s; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.select();
      const ok=document.execCommand("copy"); ta.remove(); return ok; }catch(_){ return false; }
  }
  async function ctNeedCloud(){
    if(ctOn())return true;
    if(await confirmDialog("Claude에게 맡기려면 클라우드 저장이 연결돼 있어야 해요.\nClaude가 클라우드에서 할 일을 읽고 결과를 넣어 주거든요.\n\n설정 > 클라우드 저장을 열까요?","설정 열기")){
      if(window.EPIData&&EPIData.openTab)EPIData.openTab("cloud"); else openSettings();
    }
    return false;
  }
  function openTodo(){
    if(typeof aiPanel!=="undefined"&&aiPanel.collapsed){ aiPanel.collapsed=false; aiSave(); applyAiPanel(); }
    aiTab("todo");
  }
  function aiTab(name){
    document.querySelectorAll("#ai-tabs .ai-tab").forEach(b=>b.classList.toggle("on",b.dataset.aitab===name));
    $("#ai-pane-chat").hidden=name!=="chat"; $("#ai-pane-todo").hidden=name!=="todo";
    const ap=$("#aipanel"); if(ap)ap.classList.toggle("tab-chat",name==="chat");
    const tf=$("#td-filter"); if(tf&&name!=="todo")tf.hidden=true;
    if(name==="todo"){ ctPaint(); if(ctOn()&&!ctBusy)pollTasks(); }
  }
  document.querySelectorAll("#ai-tabs .ai-tab").forEach(b=>b.addEventListener("click",()=>aiTab(b.dataset.aitab)));
  aiTab("todo"); // 처음 열 때는 할 일 목록이 먼저 보이게 (API 키 없이 Claude 구독으로 쓰는 게 기본)
  async function ctLookIn(t){
    // 룩 가이드: 이 작품에 적용한 룩의 지문(나중에 룩이 바뀌었는지 알아챔)과, 그림 관련 일이면 참고 이미지(작은 JPEG)를 함께 담는다.
    if(t.projectId===curProjectId){ t.lookSig=lookSig(); { const sc=t.sceneId&&scenes.find(x=>x.id===t.sceneId); if(sc)t.sceneSig=sceneSig(sc); }
      if(["cuts","frames","imgprompts"].includes(t.kind)){ let refs=[]; try{ refs=await lookRefsForAI(); }catch(_){}
        if(refs.length){ t.lookRefs=refs; t.guide=(t.guide||"")+"\n\n[룩 가이드 참고 이미지] 이 할 일에는 작품 룩 참고 이미지 "+refs.length+"장(lookRefs)이 함께 있다. 먼저 열어 보고 색감·조명·렌즈 느낌·질감·인물 표현 방식만 참고한다. 내용·구도·인물의 생김새, 그림의 가로세로 비율·해상도는 따라 하지 않는다."; } } }
  }
  // 담아 둔(아직 안 보낸) 할 일의 내용을 새로 만든 것으로 바꾼다. 번호·순서는 그대로.
  async function ctReplace(t,nt){
    await ctLookIn(nt);
    if(t.status!=="draft"||!ctasks.includes(t)){ toast("이미 전달했거나 지운 할 일이라 고칠 수 없어요.",true); return false; }
    const next=Object.assign({},nt,{v:t.v,id:t.id,status:t.status,order:t.order,createdAt:t.createdAt});
    try{ await ctSave(next); }catch(e){ toast("할 일을 저장하지 못했어요: "+e.message,true); return false; }
    Object.keys(t).forEach(k=>delete t[k]); Object.assign(t,next); ctPaint(); return true;
  }
  async function ctAdd(t,msg){
    if(["cuts","frames","imgprompts","assetimg"].includes(t.kind)&&t.projectId===curProjectId)await lkEnAuto();
    t.v=1; t.id=ctNewId(); t.status="draft"; t.order=ctNextOrder(); t.createdAt=Date.now(); t.memo=t.memo||"";
    showBusy("할 일 목록에 담는 중…");
    await ctLookIn(t);
    try{ await ctSave(t); }catch(e){ hideBusy(); toast("할 일을 저장하지 못했어요: "+e.message,true); return null; }
    hideBusy(); ctasks.push(t); ctTab="plan"; if(!document.body.classList.contains("tl-full"))openTodo(); ctPaint();
    toast(msg||"할 일 목록에 담았어요. 다 모으면 ‘전달하기’를 누르세요.");
    return t;
  }
  // 컷 생성 담기: 앱의 '컷 생성'과 똑같은 지침·입력을 담는다.
  async function delegateCuts(opts){
    opts=opts||{};
    if(!(await ctNeedCloud()))return;
    const sc=scenes.find(s=>s.id===selectedSceneId);
    if(!sc){toast("장면을 먼저 선택하세요.",true);return;}
    const doc=active(), cw=cutWord();
    if(ctasks.some(t=>(t.status==="pending"||t.status==="draft")&&t.kind==="cuts"&&t.sceneId===sc.id&&t.projectId===curProjectId)){
      openTodo(); toast("이 장면 "+cw+" 생성은 이미 할 일 목록에 있어요."); return; }
    if((cutsByScene[sc.id]||[]).length && !(await confirmDialog("Claude가 "+cw+"을 만들어 오면 지금 "+cw+" 리스트는 새 것으로 바뀝니다. 할 일 목록에 담을까요?","담기")))return;
    const lockAll=(cutsByScene[sc.id]||[]).some(c=>c&&c.locked);
    if(lockAll&&!(await lockAsk(cutsByScene[sc.id],"이 장면 "+cw+"을 다시 만들까요")))return;
    saveActiveFromUI(); persistLocal();
    const src=sceneSourceText(sc);
    let req=cw==="칸"?"위 스토리 원문을 충실히 반영하여 이 장면을 세로 스크롤 웹툰의 칸(panel) 리스트로 분해해줘.":"위 스토리 원문을 충실히 반영하여 이 장면을 Seedance 2.0 영상 생성용 컷(Cut) 리스트로 분해해줘.";
    if(opts.count)req+=" 반드시 정확히 "+opts.count+"개의 컷으로 분해하라.";
    if(opts.dur)req+=" 각 컷의 duration(길이)은 약 "+opts.dur+"초를 기준으로 맞추되 동작 호흡에 따라 ±1~2초 범위에서만 조정하라.";
    const blank=scSetBlank(sc);   // 비어 있는 장면 설정은 컷을 나누기 전에 Claude가 먼저 정한다
    const prompt="장면 제목: "+sc.title+"\n요약: "+(sc.summary||"")+"\n설명: "+(sc.description||"")+
      "\n로케이션: "+(sc.location||"")+"\n등장인물: "+(sc.characters||"")+
      sceneSetTxt(sc)+assetSheetBlock(sc)+
      "\n\n=== 스토리 원문(이 장면) ===\n"+(src||"(원문 없음 — 요약·설명 기반으로 작성)")+"\n\n"+req;
    const guide=(blank.length?"[1단계 · 장면 설정] "+SET_SYS+"\n이번에 정할 칸: "+blank.map(x=>x.k+"("+x.label+")").join(", ")+"\n\n[2단계 · "+cw+"] 1단계에서 정한 값과 입력의 [장면 설정]을 모든 "+cw+"의 공통 바탕으로 삼아 아래 지침대로 만든다.\n":"")+cutSys()+
      (blank.length?"\n\n(1단계 설정과 2단계 결과를 함께 아래 결과 형식의 JSON 객체 하나로 낸다.)":"");
    const output=blank.length?"JSON 객체 {\"set\": {"+blank.map(x=>"\""+x.k+"\": \""+x.label+"\"").join(", ")+"}, \"cuts\": [ {number, shot, camera, description, dialogue, audio, duration, prompt}, … ]}"
      :"JSON 배열 [ {number, shot, camera, description, dialogue, audio, duration, prompt}, … ]";
    await ctAdd({kind:"cuts",projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc.id,docLabel:epLabel(doc),
      sceneId:sc.id,sceneNumber:sc.number,sceneTitle:stripSlug(sc.title),cutWord:cw,lockOkAll:lockAll||undefined,
      title:((projectTitle||"").trim()||"작품")+" · "+(epLabel(doc)?epLabel(doc)+" ":"")+scNo(sc.number)+" "+cw+" 생성",
      guide,prompt,output});
  }
  // 자유 요청 담기: 지금 보는 작품·화면 정보를 함께 담는다.
  function noteContext(){
    const doc=active(), sid=($("#sw")&&$("#sw").classList.contains("show")&&swSceneId)||(mpView==="video"&&vdScene)||selectedSceneId;
    const sc=doc&&sid?doc.scenes.find(x=>x.id===sid):null;
    return {projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc?doc.id:"",docLabel:doc?epLabel(doc):"",
      sceneId:sc?sc.id:"",sceneNumber:sc?sc.number:null,sceneTitle:sc?stripSlug(sc.title):"",where:aiCtxLabel()};
  }
  function notePrompt(t){
    return "[요청]\n"+(t.memo||"").trim()+"\n\n[앱 위치]\n작품: "+t.projectTitle+" (id "+t.projectId+")"+
      (t.docLabel?"\n문서: "+t.docLabel+" (id "+t.docId+")":"")+(t.sceneId?"\n장면: "+scNo(t.sceneNumber)+" "+t.sceneTitle+" (id "+t.sceneId+")":"")+"\n보던 화면: "+t.where+
      (x=>x?sceneSetTxt(x):"")(t.sceneId&&t.projectId===curProjectId&&scenes.find(x=>x.id===t.sceneId))+
      (t.target==="shot"?"\n\n[대상]\n사용자가 앱 화면의 일부를 캡처해 함께 보냈다(캡처 그림). 그림을 먼저 보고 요청이 화면의 무엇을 가리키는지 파악하라. 그림 속 장면·컷 번호(S#, C01 등)로 대상을 찾는다.":"")+
      (t.target==="files"?"\n\n[대상]\n사용자가 라이브러리(파일 보관함)의 파일 "+(t.files||[]).length+"개를 끌어다 놓고 요청했다: "+(t.files||[]).map(f=>f.name).join(", ")+". 처리 도구가 파일을 내려받아 경로를 알려 주니 먼저 열어 보고 요청을 처리하라.":"")+
      (t.target==="scene"?"\n\n[대상]\n사용자가 이 장면 카드를 끌어다 놓고 요청했다. 이 장면 전체가 대상이다.":"")+
      (t.target==="cut"?"\n\n[대상]\n사용자가 이 컷 카드를 끌어다 놓고 요청했다. 대상은 위 장면의 컷 "+t.cutNumber+"번이다 (컷 설명: "+((t.cutKey||{}).description||"없음")+
        ((t.cutKey||{}).dialogue?" / 대사: "+t.cutKey.dialogue:"")+"). 컷 내용을 바꾸면 cuts에 이 컷 번호로 낸다.":"");
  }
  async function addNote(){
    const inp=$("#td-input"), txt=(inp.value||"").trim();
    if(!txt){ inp.focus(); return; }
    if(!(await ctNeedCloud()))return;
    saveActiveFromUI(); persistLocal();
    const t={kind:"note",...noteContext(),memo:txt,guide:NOTE_GUIDE,output:"JSON 객체 {\"reply\": \"사용자에게 보여 줄 결과(글)\", \"cuts\": [ {\"cut\": 번호, \"imgPrompt\": …} ](컷을 바꿀 때만)}"};
    t.title=txt.replace(/\s+/g," ").slice(0,40)+(txt.length>40?"…":""); t.prompt=notePrompt(t);
    if(await ctAdd(t)){ inp.value=""; ctSendBtn(); }
  }
  // 적는 칸의 단추: 글을 적는 동안만 "담기"가 보이고, 흰 단추는 담은 일과 지금 적은 글을 한꺼번에 보낸다
  function ctSendBtn(){ const sb=$("#td-send"), w=!!$("#td-input").value.trim(), n=ctDrafts().length+(w?1:0); $("#td-addbtn").hidden=!w; sb.disabled=!n; sb.firstElementChild.textContent=n?"전달하기 "+n:"전달하기"; }
  $("#td-input").addEventListener("input",ctSendBtn);
  $("#td-addbtn").addEventListener("click",addNote);
  $("#td-input").addEventListener("keydown",e=>{ if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){ e.preventDefault(); addNote(); } });
  // 전달하기: 담아 둔 일을 모두 'Claude 대기'로 바꾸고 문구를 한 번에 복사한다.
  async function sendTodos(){
    if(Cloud.trial&&!Cloud.canSend()){ toast("Claude에게 전달하려면 한 번만 로그인해 주세요."); if(window.EPIData&&EPIData.openTab)EPIData.openTab("cloud"); return; }
    if($("#td-input").value.trim()){ await addNote(); if($("#td-input").value.trim())return; }   // 적어 둔 글도 함께 보낸다
    await vgFlush();   // 영상 칸을 막 고쳤으면 할 일 내용부터 맞춘다
    const list=ctDrafts(); if(!list.length)return;
    const empty=list.find(t=>t.kind==="note"&&!(t.memo||"").trim());
    if(empty){ toast("‘"+(empty.targetLabel||empty.title)+"’에 시킬 일을 적어 주세요.",true); ctFocusMemo(empty.id); return; }
    if(!(await ctNeedCloud()))return;
    const now=Date.now();
    saveActiveFromUI();
    showBusy("Claude에게 전달하는 중…");
    try{ if(Cloud.trial)await trialCopies(list);
      for(const t of list){ ctStampLocks(t); boardUnstamp(t); planStamp(t); await boardStamp(t); t.status="pending"; t.sentAt=now; await ctSave(t); } }
    catch(e){ hideBusy(); toast("전달하지 못했어요: "+e.message,true); pollTasks(); return; }
    hideBusy();
    Cloud.sync({allowPull:false}).catch(()=>{});   // 지금 작품 내용도 올려 둔다(Claude가 참고할 수 있게)
    const names=list.map(t=>t.title); let sum=names.slice(0,3).join(", "); if(names.length>3)sum+=" 외 "+(names.length-3)+"개";
    ctLastSent={phrase:TASK_PHRASE+" ("+list.length+"개: "+sum+")",n:list.length};
    ctLastSent.copied=await copyText(ctLastSent.phrase);
    ctTab="work"; ctPaint(); ctSchedule(8000); if(mpView==="video")renderVideo();
  }
  $("#td-send").addEventListener("click",sendTodos);
  document.addEventListener("epicrew-trial-login",()=>pollTasks());
  // 시험판: 작품이 클라우드에 없으므로 할 일을 전달할 때 Claude가 읽을 사본을 함께 올린다.
  // 글과 어셋 대표 그림만 담고, 컷 그림·예전 버전·휴지통은 뺀다(크기 때문에).
  async function trialCopies(list){
    for(const pid of new Set(list.map(t=>t.projectId).filter(Boolean))){
      let d=null; if(pid===curProjectId)d=projectPayload(); else try{ d=JSON.parse(Store.getItem(PDATA_PREFIX+pid)||"null"); }catch(_){}
      if(!d)continue;
      await Cloud.putCopy("project."+pid,await Store.expand(JSON.stringify({...d,trash:[]},(k,v)=>k==="vers"?undefined:typeof v!=="string"?v:k==="svg"&&(v.length>300||Lazy.is(v))?"(그림 있음)":k!=="img"&&v.startsWith("data:")?"(파일)":v)));
    }
    for(const t of list)for(const f of t.files||[]){ const m=await Store.load(FP_MEDIA+f.mid); if(m)await Cloud.putCopy("media."+f.mid,m); }
  }
  // 전달할 때 그 이야기(문서)의 잠긴 컷 목록을 할 일에 함께 담는다 → Claude가 바꾸기 전에 사용자에게 한 번 더 확인
  function ctStampLocks(t){
    delete t.locks;
    if(t.projectId!==curProjectId)return;
    const d=scenarios.find(x=>x.id===(t.docId||activeId)); if(!d)return;
    const by=d.id===activeId?cutsByScene:(d.cutsByScene||{}), out=[];
    (d.scenes||[]).forEach(sc=>(by[sc.id]||[]).forEach(c=>{ if(c&&c.locked)out.push({scene:scNo(sc.number),sceneId:sc.id,cut:c.number,label:cutNo(c.number),description:String(c.description||"").slice(0,80)}); }));
    if(out.length)t.locks=out;
  }
  // 결과를 작품에 넣는다. 지금 연 작품이면 화면에, 아니면 저장된 작품 데이터에 넣는다.
  function ctNormCuts(arr){ return (Array.isArray(arr)?arr:[]).filter(c=>c&&typeof c==="object").map((c,i)=>({number:c.number||i+1,shot:c.shot||"",
    camera:c.camera||"",description:c.description||"",dialogue:c.dialogue||"",audio:c.audio||"",prompt:c.prompt||c.pnote||"",duration:normSec(c.duration)})); }
  function applyCutsTask(t){
    const r=t.result, cuts=ctNormCuts(Array.isArray(r)?r:(r&&r.cuts)), look=(r&&!Array.isArray(r)&&typeof r.look==="string")?r.look.trim():"";
    if(!cuts.length)throw new Error("Claude가 보낸 "+(t.cutWord||"컷")+"이 비어 있어요.");
    const put=(docs,tr)=>{ const d=(docs||[]).find(x=>x.id===t.docId); const sc=d&&(d.scenes||[]).find(x=>x.id===t.sceneId);
      if(!sc)throw new Error("장면을 찾을 수 없어요(지워졌거나 옮겨졌을 수 있어요).");
      if(!d.cutsByScene||typeof d.cutsByScene!=="object")d.cutsByScene={};
      if((d.cutsByScene[sc.id]||[]).some(c=>c&&c.locked)&&!t.lockOkAll&&!(r&&r.confirmed===true))
        throw new Error("이 장면에 잠긴 "+(t.cutWord||"컷")+"이 있어 바꾸지 않았어요. 바꾸려면 잠금을 풀고 다시 맡겨 주세요.");
      if((d.cutsByScene[sc.id]||[]).length)trashCutSet(tr,d,sc);
      d.cutsByScene[sc.id]=cuts; scSetFill(sc,Object.assign(look?{look}:{},r&&r.set)); return sc; };
    if(t.projectId===curProjectId){
      saveActiveFromUI(); put(scenarios,trash); persistLocal();
      renderCuts(); renderTree(); if($("#sw")&&$("#sw").classList.contains("show"))renderSBBoard();
    } else {
      const d=readProjectData(t.projectId); if(!d)throw new Error("작품을 찾을 수 없어요.");
      if(!Array.isArray(d.trash))d.trash=[]; put(d.scenarios,d.trash); Store.setItem(PDATA_PREFIX+t.projectId, JSON.stringify(d));
      const idx=loadIdx(); const it=idx&&idx.items.find(x=>x.id===t.projectId); if(it){ it.updatedAt=Date.now(); saveIdx(idx); }
    }
    return cuts.length+"개 "+(t.cutWord||"컷");
  }
  // 장면 설정 채우기: 빈 칸만 넣는다(그 사이 사용자가 적은 칸은 그대로 둔다). 넣은 칸 수를 돌려준다.
  function scSetFill(sc,o){ let n=0; if(!o||typeof o!=="object")return 0;
    SC_SET.forEach(x=>{ const v=String(o[x.k]==null?"":o[x.k]).replace(/\s+/g," ").trim(); if(v&&!scSetGet(sc,x.k)){ scSetPut(sc,x.k,v); n++; } }); return n; }
  const SET_SYS="너는 영화 촬영감독이다. 스토리 원문을 읽고, 그 장면의 모든 컷이 함께 쓸 기본 설정을 정한다. 칸마다 짧은 한국어로 쓴다. "+
    "timeOfday(시간대, 몇 글자), weather(날씨, 몇 글자. 실내라 드러나지 않으면 '실내라 상관없음'), lighting(광원·방향·밝기·명암을 한 문장), "+
    "camera(장면의 감정과 리듬에 맞는 기본 카메라 움직임을 한 문장. 샷 사이즈·렌즈는 쓰지 않는다), "+
    "look(작품 룩 위에 이 장면에서만 더할 색감·분위기를 한 문장. [룩 가이드]에 이미 있는 말은 되풀이하지 않는다). "+
    "이미 정해진 [장면 설정]은 바꾸지 말고 거기에 어울리게 한다. 화면비·해상도는 쓰지 않는다.";
  // 여러 장면의 빈 설정을 한 할 일로 묶는다(할 일·API 공용)
  function sceneSetJob(list){
    const items=list.map(sc=>({sceneId:sc.id,number:sc.number,need:scSetBlank(sc).map(x=>x.k)})).filter(x=>x.need.length);
    if(!items.length)return null;
    const lab=k=>SC_SET.find(x=>x.k===k).label, look=lookPromptText();
    return {items,guide:SET_SYS+"\n장면마다 '정할 칸'만 낸다. 결과는 아래 결과 형식의 JSON 배열 하나로 낸다.",
      prompt:(look?"[룩 가이드 — 작품 공통 룩]\n"+look+"\n\n":"")+items.map(it=>{ const sc=scenes.find(s=>s.id===it.sceneId);
        return "=== 장면 "+it.number+" ===\n제목: "+sc.title+(sc.summary?"\n요약: "+sc.summary:"")+(sc.description?"\n설명: "+sc.description:"")+
          (sc.location?"\n장소: "+sc.location:"")+(sc.characters?"\n등장인물: "+sc.characters:"")+sceneSetTxt(sc)+
          "\n정할 칸: "+it.need.map(k=>k+"("+lab(k)+")").join(", ")+"\n스토리 원문:\n"+(sceneSourceText(sc)||"(없음 — 요약·설명으로 판단)"); }).join("\n\n"),
      output:"JSON 배열 [ {\"scene\": 장면 번호(정수), 정할 칸의 영문 이름: \"값\", … }, … ]"};
  }
  async function delegateSceneSet(list){
    if(!(await ctNeedCloud()))return;
    const busy=new Set(); ctasks.forEach(t=>{ if(t.kind==="sceneset"&&t.projectId===curProjectId&&(t.status==="draft"||t.status==="pending"))(t.items||[]).forEach(x=>busy.add(x.sceneId)); });
    list=list.filter(sc=>!busy.has(sc.id));
    if(!list.length){ openTodo(); toast("이미 할 일 목록에 있어요."); return; }
    saveActiveFromUI(); persistLocal();
    const j=sceneSetJob(list); if(!j)return;
    const doc=active(), ep=epLabel(doc), one=j.items.length===1, f=j.items[0];
    await ctAdd({kind:"sceneset",projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc.id,docLabel:ep,
      sceneId:f.sceneId,sceneNumber:f.number,items:j.items,
      title:((projectTitle||"").trim()||"작품")+" · "+(ep?ep+" ":"")+(one?scNo(f.number):scNo(f.number)+" 외 "+(j.items.length-1)+"개 장면")+" 설정 채우기",
      guide:j.guide,prompt:j.prompt,output:j.output});
    renderSceneInfo();
  }
  async function apiSceneSet(list){
    saveActiveFromUI(); persistLocal();
    const j=sceneSetJob(list); if(!j)return;
    showBusy("장면 설정을 정하는 중입니다…");
    try{ const raw=await callClaude(j.prompt+"\n\n결과 형식: "+j.output,j.guide+"\n반드시 JSON 배열만 출력. 마크다운·코드펜스·여분 텍스트 금지.");
      toast(applySceneSetTask({projectId:curProjectId,docId:activeId,items:j.items,result:parseArray(raw)})+"을 채웠어요."); }
    catch(e){ if(!e||e.message!==AI_CANCELLED)toast("장면 설정 실패: "+e.message,true); }
    finally{ hideBusy(); }
  }
  function applySceneSetTask(t){
    const res=Array.isArray(t.result)?t.result:(t.result&&t.result.scenes)||[]; let n=0, got=false;
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t);
      res.forEach(r=>{ const it=r&&(t.items||[]).find(x=>String(x.number)===String(r.scene)), sc=it&&(d.scenes||[]).find(x=>x.id===it.sceneId);
        if(sc){ got=true; if(scSetFill(sc,r))n++; } });
      if(!got)throw new Error("설정을 넣을 장면을 찾을 수 없어요(지워졌거나 다시 나뉘었을 수 있어요).");
    });
    if(t.projectId===curProjectId&&$("#sw").classList.contains("show"))renderSBBoard();
    return "장면 "+n+"개 설정";
  }
  // 결과를 넣을 작품을 고른다: 지금 연 작품이면 화면 데이터, 아니면 저장된 작품 데이터. fn(scenarios, trash)
  function ctEditProject(t,fn){
    if(t.projectId===curProjectId){ saveActiveFromUI(); const r=fn(scenarios,trash); persistLocal(); return r; }
    const d=readProjectData(t.projectId); if(!d)throw new Error("작품을 찾을 수 없어요.");
    if(!Array.isArray(d.trash))d.trash=[];
    const r=fn(d.scenarios||[],d.trash); Store.setItem(PDATA_PREFIX+t.projectId, JSON.stringify(d));
    const idx=loadIdx(); const it=idx&&idx.items.find(x=>x.id===t.projectId); if(it){ it.updatedAt=Date.now(); saveIdx(idx); }
    return r;
  }
  function ctFindDoc(docs,t){ const d=(docs||[]).find(x=>x.id===t.docId); if(!d)throw new Error("에피소드(문서)를 찾을 수 없어요(지워졌을 수 있어요)."); return d; }
  // 어셋 묘사 담기: 대본에서 그 인물·장소가 나오는 장면을 모아 시트용 묘사를 써 달라고 한다. 결과 {"prompt": "묘사"}
  async function delegateAssetDesc(kind,x){
    if(!(await ctNeedCloud()))return;
    if(ctasks.some(t=>(t.status==="pending"||t.status==="draft")&&t.kind==="asset"&&t.assetId===x.id&&t.projectId===curProjectId)){ openTodo(); toast("이미 할 일 목록에 있어요."); return; }
    saveActiveFromUI(); persistLocal();
    const word=asWord(kind), lines=[];
    scenarios.forEach(d=>(d.scenes||[]).forEach(sc=>{
      const hit=assetInScene(kind,x,sc);
      if(hit)lines.push((epLabel(d)?epLabel(d)+" ":"")+scNo(sc.number)+" "+stripSlug(sc.title||"")+" — "+(sc.summary||"")+(sc.description?" "+sc.description:""));
    }));
    const prompt="[작품] "+((projectTitle||"").trim()||"(제목 없음)")+(projectMeta.logline?"\n로그라인: "+projectMeta.logline:"")+
      (String(projectMeta.seriesStyle||"").trim()?"\n작품 스타일: "+projectMeta.seriesStyle:"")+
      "\n\n["+word+"] "+x.name+(String(x.prompt||"").trim()?"\n지금 묘사: "+x.prompt:"")+
      "\n\n[이 "+word+"이 나오는 장면]\n"+(lines.join("\n")||"(장면 정보 없음 — 작품 내용을 읽어 참고)");
    const guide=kind==="char"
      ?"이 인물의 캐릭터 시트용 외형 묘사를 쓴다. 나이대·체형·얼굴 특징·헤어·의상·소품을 구체적으로, 모든 컷에서 똑같이 유지할 수 있게 쓴다. 한국어 2~4문장. 필요하면 `python3 tools/epicrew_cloud.py project <작품 id>`로 대본을 읽는다."
      :kind==="prop"?"이 소품의 묘사를 쓴다. 모양·크기·색·재질·낡은 정도·눈에 띄는 특징을 구체적으로, 모든 컷에서 같은 물건으로 보이게 쓴다. 한국어 1~3문장. 필요하면 `python3 tools/epicrew_cloud.py project <작품 id>`로 대본을 읽는다."
      :"이 장소의 로케이션 시트용 묘사를 쓴다. 공간 구조·크기·주요 소품·재질·빛(시간대별)·색감·분위기를 구체적으로, 모든 컷에서 같은 공간으로 보이게 쓴다. 한국어 2~4문장. 필요하면 `python3 tools/epicrew_cloud.py project <작품 id>`로 대본을 읽는다.";
    await ctAdd({kind:"asset",assetKind:kind,assetId:x.id,assetName:x.name,projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",
      title:((projectTitle||"").trim()||"작품")+" · "+word+" ‘"+x.name+"’ 묘사",guide,prompt,output:"JSON 객체 {\"prompt\": \"묘사\"}"});
  }
  function applyAssetTask(t){
    const p=String((t.result&&t.result.prompt)||"").trim(); if(!p)throw new Error("Claude가 보낸 묘사가 비어 있어요.");
    const pick=list=>{ const x=(list||[]).find(y=>y.id===t.assetId);
      if(!x)throw new Error("그 "+asWord(t.assetKind)+"을 찾을 수 없어요(지워졌을 수 있어요)."); x.prompt=p; };
    if(t.projectId===curProjectId){ pick(assetList(t.assetKind)); persistLocal();
      if($("#castpage").classList.contains("show")&&castView==="assets")renderAssets($("#cst-view")); }
    else { const d=readProjectData(t.projectId); if(!d)throw new Error("작품을 찾을 수 없어요.");
      pick(assetListIn(d,t.assetKind)); Store.setItem(PDATA_PREFIX+t.projectId, JSON.stringify(d)); }
    return (t.assetName||"")+" 묘사";
  }
  // 영문 고정 문장 쓰는 법(lookdesc·looken 공용)
  const LK_EN_RULE="en(영문 프롬프트): '항상 같게' 항목(조명 분위기·대비, 카메라·렌즈, 색 처리, 질감, 인물 표현)과 피할 것을 이미지 생성 프롬프트용 영어로 옮긴 문장. "+
    "모든 컷의 영어 그림 프롬프트 끝에 글자 그대로 붙으므로, 어느 컷에 붙어도 맞게 특정 장면·시간대·인물·사물·구도는 쓰지 않는다. "+
    "한국어의 뜻을 더하거나 빼지 않고 옮긴다. 조명 분위기·대비를 맨 앞에 구체적으로 쓰고(예: very low overall contrast, lifted soft blacks, dim diffuse light, people as dim as their surroundings), 빛이 오는 방향이나 특정 광원은 컷마다 다르니 쓰지 않는다. "+
    "짧은 구를 쉼표로 이은 한 문단(30~100단어) + 피할 것이 있으면 줄을 바꿔 'Avoid: …' 한 문장. "+
    "화면비·해상도·'aspect ratio'는 쓰지 않는다. 비어 있는 항목은 넣지 않는다";
  // 색상표를 설명으로 옮기는 법(lookdesc). 그림 모델은 색 코드를 못 따르므로 말로만 옮긴다.
  const LK_PAL_RULE="  · 입력의 [색상표]는 앱이 참고 이미지에서 잰 대표 색과 밝기 분포다. 눈으로 본 인상과 함께, 이 값에 맞게 색과 밝기를 쓴다.\n"+
    "    - light(조명 분위기·대비)와 en의 맨 앞: 밝기 분포를 문장으로 옮긴다. 화면의 어느 정도가 어두운지, 가장 어두운 곳이 완전한 검정인지 떠 있는지, 가장 밝은 곳이 순백인지 거기까지 가지 않는지, 명암 폭이 좁은지 넓은지. "+
    "(예: '화면 대부분이 아주 어둡고, 가장 밝은 곳도 중간 밝기에 머물며 순백은 없음' / 'most of the frame sits in deep shadow, the brightest areas only reach mid-tone, no pure white')\n"+
    "    - color(색 처리)와 tone(톤앤매너): 어두운 곳·중간·밝은 곳이 각각 어떤 색 기운인지와, 면적이 작은 포인트 색을 구체적인 색 이름으로 쓴다. "+
    "(예: '거의 검정에 가까운 따뜻한 갈색 그림자, 와인색 포인트, 밝은 곳은 탁한 살구색') en에는 모든 컷에 맞는 그림자·중간·밝은 곳의 색 기운만 넣는다.\n"+
    "    - 색 코드(#…)와 숫자·퍼센트는 어느 칸에도 쓰지 않는다(그림 모델이 따르지 못한다). 여러 장이면 공통된 경향을 쓰고, 한 장에만 있는 사물의 색은 룩으로 보지 않는다.";
  // 룩 설명 담기: 룩의 참고 이미지를 보고 룩 설명·피할 것을 써 달라고 한다. 결과 {"desc": "룩 설명", "avoid": "피할 것"}
  function lkDescBusy(id){ return ctasks.some(t=>(t.status==="pending"||t.status==="draft"||t.status==="done")&&t.kind==="lookdesc"&&t.lookId===id&&t.projectId===curProjectId); }
  async function delegateLookDesc(id){
    const l=(projectMeta.looks||[]).find(x=>x.id===id); if(!l)return;
    lkFlush();
    if(!(l.refs||[]).length){ toast("참고 이미지를 먼저 올려 주세요.",true); return; }
    if(!(await ctNeedCloud()))return;
    if(lkDescBusy(id)){ openTodo(); toast("이 룩 설명은 이미 할 일 목록에 있어요."); return; }
    showBusy("참고 이미지 준비 중…");
    const refs=[], pals=[];   // pals: 그 그림에서 잰 색상표·밝기 분포 글(refs와 같은 순서)
    try{ for(const r of l.refs.slice(0,LK_AI_REFS)){ const d=await lkSmall(r.mid); if(!d)continue; refs.push(d);
      const p=await lkPalOf(r.mid); if(p)pals.push("("+refs.length+"번째 이미지)\n"+EpiPalette.text(p)); } }catch(_){}
    hideBusy();
    if(!refs.length){ toast("참고 이미지를 읽지 못했어요. 잠시 뒤 다시 눌러 주세요.",true); return; }
    const title=((projectTitle||"").trim()||"작품")+" · 룩 ‘"+(l.name||"룩")+"’ 설명";
    await ctAdd({kind:"lookdesc",lookId:l.id,lookName:l.name||"룩",lookRefs:refs,projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",title,
      guide:"이 할 일에 붙은 룩 참고 이미지(lookRefs) "+refs.length+"장을 먼저 모두 열어 보고, 이 작품의 그림·영상에 공통으로 쓸 '룩'을 글로 정리한다. "+
        "그림에 무엇이 나오는지(인물·장소·사물·이야기)는 적지 않고, 어떻게 보이는지만 적는다.\n"+
        "항목마다 한국어 1~2문장(또는 쉼표로 이은 짧은 말)으로, 그림 프롬프트에 그대로 붙여도 되게 구체적으로 쓴다. 여러 장이 서로 다르면 공통점을 중심으로 쓴다. 이미지에서 알 수 없는 항목은 빈 문자열로 둔다.\n"+
        "항목은 두 묶음이다. [항상 같게]는 작품 내내 같은 것(모든 컷에 같은 문장으로 붙음), [컷에 맞게]는 기본 방향만(컷마다 시간대·장소·사이즈에 맞춰 다시 씀). "+
        "그래서 [컷에 맞게]에는 특정 시간대·장소가 아니라 이 룩의 경향(예: '대체로 얕은 심도')을 쓴다.\n"+
        "[항상 같게]\n"+LK_FIX.map(x=>"- "+x.k+"("+x.label+"): "+x.hint).join("\n")+"\n[컷에 맞게]\n"+LK_FLEX.map(x=>"- "+x.k+"("+x.label+"): "+x.hint).join("\n")+"\n"+
        "  · light(조명 분위기·대비)는 가장 중요하다. 전체 노출(얼마나 어둡거나 밝은지), 명암 대비, 검정이 뜨는 정도, 빛의 부드러움, 인물이 주변보다 밝은지를 눈에 보이는 대로 구체적으로 쓴다. 빛이 오는 방향·특정 광원은 쓰지 않는다.\n"+
        (pals.length?LK_PAL_RULE+"\n":"")+
        "  · color(색 처리)의 로그·필름 스톡·계조는 실제 파일 규격이 아니라 '로그로 찍어 보정한 듯한 넓은 계조'처럼 보이는 느낌으로 쓴다.\n"+
        "  · people(인물 표현)은 특정 인물의 생김새·의상이 아니라 사람이 어떻게 그려지는지(피부 질감·톤, 실사 정도, 분장, 표정·연기 톤)만 쓴다. 사람이 없으면 빈 문자열.\n"+
        "avoid(피할 것): 이 룩을 깨뜨리는 것을 쉼표로 이어 짧게(예: 만화풍, 과한 채도, 글자, 워터마크). 5~10개.\n"+
        LK_EN_RULE+".\n"+
        "★ "+LK_SCOPE+". 참고 이미지의 가로세로 비율·레터박스(검은 띠)·크기를 보고 화면비나 해상도를 어느 칸에도 쓰지 않는다.\n"+
        "사용자의 memo가 있으면 그것을 우선한다.",
      prompt:"[작품] "+((projectTitle||"").trim()||"(제목 없음)")+(projectMeta.logline?"\n로그라인: "+projectMeta.logline:"")+(projectMeta.genre?"\n장르: "+projectMeta.genre:"")+
        "\n\n[룩] "+(l.name||"룩")+(String(l.desc||"").trim()?"\n지금 룩 설명:\n"+String(l.desc).trim():"")+(String(l.avoid||"").trim()?"\n지금 피할 것: "+String(l.avoid).trim():"")+
        (pals.length?"\n\n[색상표 — 앱이 참고 이미지에서 잰 값]\n"+pals.join("\n\n"):""),
      output:"JSON 객체 {"+LK_PARTS.map(x=>"\""+x.k+"\": \""+x.label+"\"").join(", ")+", \"avoid\": \"피할 것(쉼표로 이음)\", \"en\": \"영문 프롬프트(항상 같게 + Avoid)\"}"},
      "할 일 목록에 담았어요. ‘전달하기’를 누르면 Claude가 참고 이미지를 보고 룩 설명을 써 줘요.");
    if($("#lookpage").classList.contains("show"))renderLookPage();
  }
  function applyLookDescTask(t){
    const r=t.result||{}, a=lkClean(r.avoid), en=lkClean(r.en), np={};
    LK_PARTS.forEach(x=>{ np[x.k]=lkClean(r[x.k]); });
    if(!LK_PARTS.some(x=>np[x.k])&&lkClean(r.desc))np.etc=lkClean(r.desc);   // 옛 형식 {"desc"}도 받음
    const has=Object.values(np).some(Boolean);
    if(!has&&!a)throw new Error("Claude가 보낸 룩 설명이 비어 있어요.");
    const put=meta=>{ const l=meta&&Array.isArray(meta.looks)&&meta.looks.find(x=>x.id===t.lookId);
      if(!l)throw new Error("그 룩을 찾을 수 없어요(지워졌을 수 있어요)."); if(lkHas(l))lkVerNew(l); if(has)lkSetParts(l,np); if(a)l.avoid=a; if(en){ l.en=en; l.enSig=lkFixSig(l); } l.ts=Date.now(); return l; };
    if(t.projectId===curProjectId){
      if(lkView===t.lookId)lkFlush();
      const before=lookSig(); put(projectMeta);
      if(t.lookId===projectMeta.lookId)lookChanged(before); else persistLocal();
      if($("#lookpage").classList.contains("show"))renderLookPage(); renderPlanLook();
    } else { const pd=readProjectData(t.projectId); if(!pd)throw new Error("작품을 찾을 수 없어요.");
      const l=put(pd.projectMeta); if(pd.projectMeta.lookId===l.id)pd.projectMeta.seriesStyle=String(l.desc||"").trim();
      Store.setItem(PDATA_PREFIX+t.projectId, JSON.stringify(pd)); }
    return "룩 ‘"+(t.lookName||"룩")+"’ 설명";
  }
  // 영문 고정 문장 담기: '항상 같게' 한글 항목과 피할 것을 영어 한 문단으로. 결과 {"en": "…"}
  // 버튼은 없다. 그림·프롬프트를 맡길 때(ctAdd) 적용 룩의 영문이 없거나 설명과 어긋나 있으면 앞에 함께 담는다.
  async function lkEnAuto(){
    const l=curLook(), ko=l?lkFixedKo(l):""; if(!ko||(String(l.en||"").trim()&&!lkEnStale(l)))return;
    if(ctasks.some(t=>["pending","draft","done"].includes(t.status)&&t.projectId===curProjectId&&t.lookId===l.id&&t.fixSig===lkFixSig(l)&&(t.kind==="looken"||(t.kind==="looktest"&&t.newEn))))return;
    await ctAdd({kind:"looken",lookId:l.id,lookName:l.name||"룩",fixSig:lkFixSig(l),projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",
      title:((projectTitle||"").trim()||"작품")+" · 룩 ‘"+(l.name||"룩")+"’ 설명을 그림용 영어로",
      guide:"룩 가이드의 '항상 같게' 묶음(한국어)을 영어 고정 문장 하나로 옮긴다. 이 문장은 이 작품 모든 컷의 영어 그림 프롬프트 끝에 글자 그대로 붙는다.\n"+LK_EN_RULE+".\n"+
        (String(l.en||"").trim()?"지금 영문이 있으면 바뀐 한국어에 맞게 고치되, 한국어와 맞는 부분의 표현은 되도록 그대로 둔다.\n":"")+"사용자의 memo가 있으면 그것을 우선한다.",
      prompt:"[룩] "+(l.name||"룩")+"\n[항상 같게 — 한국어]\n"+ko+(String(l.en||"").trim()?"\n\n[지금 영문]\n"+String(l.en).trim():""),
      output:"JSON 객체 {\"en\": \"영문 프롬프트(한 문단 + 줄 바꿔 Avoid: …)\"}"});
  }
  function applyLookEnTask(t){
    const en=lkClean((t.result||{}).en); if(!en)throw new Error("Claude가 보낸 영문이 비어 있어요.");
    const put=meta=>{ const l=meta&&Array.isArray(meta.looks)&&meta.looks.find(x=>x.id===t.lookId);
      if(!l)throw new Error("그 룩을 찾을 수 없어요(지워졌을 수 있어요)."); lkPutEn(l,en,t.fixSig||lkFixSig(l)); l.ts=Date.now(); return l; };
    if(t.projectId===curProjectId){
      if(lkView===t.lookId)lkFlush();
      const before=lookSig(); put(projectMeta); if(t.lookId===projectMeta.lookId)lookChanged(before); else persistLocal();
      if($("#lookpage").classList.contains("show"))renderLookPage(); renderPlanLook();
    } else { const pd=readProjectData(t.projectId); if(!pd)throw new Error("작품을 찾을 수 없어요.");
      put(pd.projectMeta); Store.setItem(PDATA_PREFIX+t.projectId, JSON.stringify(pd)); }
    return "룩 ‘"+(t.lookName||"룩")+"’ 영문 프롬프트";
  }
  // 장면 분석 담기: 앱의 '장면 분석'과 같은 지침·입력(지금 스토리 전체)을 담는다.
  async function delegateScenes(){
    const text=editor.value.trim();
    if(!text){toast("먼저 스토리를 작성하세요.",true);return;}
    if(textBlocks(editor.value).length){ await splitByHeads(); return; }
    if(!(await ctNeedCloud()))return;
    const doc=active(); if(!doc)return;
    if(ctasks.some(t=>(t.status==="pending"||t.status==="draft")&&t.kind==="scenes"&&t.docId===doc.id&&t.projectId===curProjectId)){
      openTodo(); toast("이 스토리 장면 나누기는 이미 할 일 목록에 있어요."); return; }
    if(scenes.length&&!(await confirmDialog("Claude가 장면을 나눠 오면 지금 장면과 컷은 휴지통으로 옮겨지고 새 장면으로 바뀝니다(휴지통에서 되살릴 수 있어요). 할 일 목록에 담을까요?","담기")))return;
    saveActiveFromUI(); persistLocal();
    const ep=epLabel(doc);
    await ctAdd({kind:"scenes",projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc.id,docLabel:ep,
      title:((projectTitle||"").trim()||"작품")+" · "+(ep?ep+" ":"")+"장면 나누기",
      guide:SCENE_SYS.replace("반드시 JSON 배열만 출력. 마크다운·코드펜스·여분 텍스트 금지.","결과는 아래 결과 형식의 JSON 배열 하나로 낸다."),
      prompt:"다음 스토리를 장면(Scene) 단위로 분할해줘.\n\n"+text,
      output:"JSON 배열 [ {number, title, summary, description, characters, location, startText}, … ]"});
  }
  function applyScenesTask(t){
    const r=t.result, list=normScenes(Array.isArray(r)?r:(r&&r.scenes));
    if(!list.length)throw new Error("Claude가 보낸 장면이 비어 있어요.");
    let merged=-1;
    ctEditProject(t,(docs,tr)=>{ const d=ctFindDoc(docs,t);
      const isAct=t.projectId===curProjectId&&d.id===activeId&&!uiStale;
      const full=isAct?editor.value:(d.text||"");
      if(sceneHeaderPositions(full).length&&(d.scenes||[]).length){
        // 글에 이미 제목 줄이 있으면 장면·컷은 그대로 두고, Claude가 정리한 요약·인물·장소만 채운다.
        merged=0;
        list.forEach((x,i)=>{ const s=(d.scenes||[]).find(o=>headKey(o.title)===headKey(x.title))||((d.scenes||[]).length===list.length?d.scenes[i]:null); if(!s)return;
          ["summary","description","characters","location"].forEach(k=>{ if(x[k])s[k]=x[k]; }); delete s.auto; merged++; });
        if(isAct){ scenes=d.scenes; lastSyncSig=""; }
        return;
      }
      if((d.scenes||[]).length)trashSceneSet(tr,d);
      d.scenes=list; d.cutsByScene={}; d.sync=false; d.gone=[];
      adoptAISplit(d,list);
      if(isAct){ scenes=d.scenes; cutsByScene=d.cutsByScene; selectedSceneId=null; }
    });
    if(t.projectId===curProjectId){ renderScenes(); renderCuts(); updateHighlight(); updateAnalyzeBtn(); if($("#sw")&&$("#sw").classList.contains("show"))renderSBBoard(); }
    return merged>=0?"장면 정보 "+merged+"개":"장면 "+list.length+"개";
  }
  // 컷 나누기 담기: 컷 하나를 여러 컷으로. 결과가 올 때 그 컷이 그대로 있는지 내용으로 확인한다.
  async function delegateSplit(sid,index,opts){
    opts=opts||{};
    const arr=cutsByScene[sid]; if(!arr||!arr[index]){toast("컷을 찾을 수 없습니다.",true);return;}
    if(!(await lockAsk([arr[index]],"나눌까요")))return;
    if(!(await ctNeedCloud()))return;
    const doc=active(), sc=scenes.find(s=>s.id===sid), c=arr[index], cw=cutWord();
    let req="아래 '대상 컷' 하나를 더 잘게 나눠서 여러 컷으로 만들어줘.";
    if(opts.count)req+=" 반드시 정확히 "+opts.count+"개의 컷으로 나눠라."; else req+=" 2~4개의 컷으로 자연스럽게 나눠라.";
    if(opts.dur)req+=" 각 컷의 duration(길이)은 약 "+opts.dur+"초 기준(±1~2초)으로 맞춰라.";
    req+=" 이 컷의 대사·지문·행동·사운드를 누락 없이 새 컷들에 시간 순서대로 재배분하고, 한 컷에는 가능한 한 대사가 하나만 오도록 분리하라(불가피하면 줄바꿈으로 구분).";
    const target={shot:c.shot,camera:c.camera,description:c.description,dialogue:c.dialogue,audio:c.audio,duration:c.duration};
    saveActiveFromUI(); persistLocal();
    const ep=epLabel(doc), no="C"+String(c.number).padStart(2,"0");
    await ctAdd({kind:"split",lockOk:c.locked?[c.number]:undefined,projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc.id,docLabel:ep,
      sceneId:sid,sceneNumber:sc?sc.number:null,sceneTitle:sc?stripSlug(sc.title):"",cutWord:cw,cutIndex:index,cutKey:{description:c.description||"",dialogue:c.dialogue||""},
      title:((projectTitle||"").trim()||"작품")+" · "+(ep?ep+" ":"")+(sc?scNo(sc.number):"S?")+" "+no+" "+cw+" 나누기",
      guide:cutSys(),
      prompt:"장면 제목: "+(sc?sc.title:"")+"\n로케이션: "+((sc&&sc.location)||"")+"\n등장인물: "+((sc&&sc.characters)||"")+(sc?sceneSetTxt(sc):"")+assetSheetBlock(sc)+
        "\n\n=== 대상 컷("+no+") ===\n"+JSON.stringify(target,null,1)+"\n\n"+req,
      output:"JSON 배열 [ {number, shot, camera, description, dialogue, audio, duration, prompt}, … ] (대상 컷 하나를 대신할 새 컷들)"});
  }
  function applySplitTask(t){
    const parts=ctNormCuts(Array.isArray(t.result)?t.result:(t.result&&t.result.cuts));
    if(!parts.length)throw new Error("Claude가 보낸 "+(t.cutWord||"컷")+"이 비어 있어요.");
    const k=t.cutKey||{}, same=c=>c&&(c.description||"")===k.description&&(c.dialogue||"")===k.dialogue;
    ctEditProject(t,(docs)=>{ const d=ctFindDoc(docs,t); const arr=(d.cutsByScene||{})[t.sceneId];
      if(!arr)throw new Error("장면을 찾을 수 없어요(지워졌거나 옮겨졌을 수 있어요).");
      let i=same(arr[t.cutIndex])?t.cutIndex:arr.findIndex(same);
      if(i<0)throw new Error("나눌 "+(t.cutWord||"컷")+"이 그사이 바뀌었거나 지워졌어요.");
      if(!lockPass(t,arr[i],t.result))throw new Error("잠긴 "+(t.cutWord||"컷")+"이라 나누지 않았어요. 잠금을 풀고 다시 맡겨 주세요.");
      arr.splice(i,1,...parts); arr.forEach((c,j)=>c.number=j+1);
    });
    if(t.projectId===curProjectId){ renderCuts(); if($("#sw")&&$("#sw").classList.contains("show"))renderSBBoard(); }
    return (t.cutWord||"컷")+" "+parts.length+"개로 나눔";
  }
  // 컷 그림(스토리보드·이미지·영상 단계) 담기: 고른 컷들을 한 할 일로. 결과는 컷마다 SVG 한 장 → 새 버전으로 쌓인다.
  async function delegateFrames(idxs,o){
    o=o||{};
    const sid=o.sceneId||swSceneId, a=active(), sc=a&&a.scenes.find(x=>x.id===sid), cuts=(a&&a.cutsByScene[sid])||[];
    if(!sc||!idxs.length)return;
    const lf=o.task?{idxs,ok:o.task.lockOk||[]}:await lockFilter(idxs,cuts,"맡길까요"); if(!lf||!lf.idxs.length)return; idxs=lf.idxs;
    const stage=o.stage||swStage, items=[], skip=[]; let chg="";
    idxs.forEach(i=>{ const c=cuts[i]; if(!c)return; const pipe=ensureCutPipe(c), key=cutGenText(c,stage);
      if(!key||(stage==="image"&&!repVer(pipe.storyboard))||(stage==="video"&&!repVer(pipe.image))){ skip.push(c.number); return; }
      let base="";
      if(stage==="image"){const b=lockedVer(pipe,"storyboard"); if(b&&b.prompt)base="기준 스토리보드(구도 유지): "+b.prompt;}
      if(stage==="video"){const b=lockedVer(pipe,"image"); if(b&&b.prompt)base="기준 스틸(이 프레임에서 시작): "+b.prompt;}
      const it={index:i,number:c.number,key,base};
      // 프롬프트를 만든 뒤 컷 내용을 고쳤으면: 이 할 일에서 프롬프트부터 새로 쓰고 그 프롬프트로 그린다.
      if(stage!=="video"&&imgPromptStale(c)){ it.regen=cutInfoText(c); it.sig=cutSig(c); }
      // 옆 창에서 고친 값: 컷은 아직 바꾸지 않고 할 일에만 담는다. 새 그림이 올 때 컷과 새 버전에 함께 들어간다.
      it.was=cutData(c); if(!c.tid)c.tid=nid("c"); it.tid=c.tid;   // 그사이 다른 그림이 와서 프롬프트가 바뀌어도 같은 컷을 찾게
      if(o.vals){ const nv=cutData(o.vals), ch=CUT_F.filter(k=>(nv[k]||"")!==(it.was[k]||"")), bp=o.ver&&o.ver!==repVer(pipe[stage])?String(o.ver.prompt||"").trim():"";
        if(o.cam){ it.cam=o.cam; it.men=o.men; }   // 3D 카메라 화면을 보며 고친 카메라
        if(ch.length||bp||it.cam){ it.vals=nv; chg=ch.map(k=>CP_LABEL[k]+" "+(nv[k]||"비움")).concat(it.cam?camText(it.cam)||[]:[]).join(" · ")||(it.cam?"렌즈 "+it.cam.mm+"mm":"");
          if(stage!=="video"){ if(!it.regen||bp)it.old=bp||key; it.regen=cutInfoText(Object.assign({duration:c.duration},nv))+(camText(it.cam)?"\n고친 카메라: "+camText(it.cam):""); it.sig=cutSig(nv); } } }
      if(o.ver&&o.ver.id)it.ver=o.ver.id;   // 어느 버전에서 재생성하는지(담은 요청을 다시 열 때 씀)
      items.push(it); });
    if(!items.length){ toast(stage==="storyboard"?"컷 내용이 비어 있어요. 먼저 내용을 적어 주세요.":"먼저 앞 단계 그림을 만들어 주세요.",true); return; }
    if(!(await ctNeedCloud()))return;
    saveActiveFromUI(); persistLocal();
    const ep=epLabel(a), cw=cutWord(), lab=stageLabel(stage);
    const nums=items.map(x=>"C"+String(x.number).padStart(2,"0")), regen=items.filter(x=>x.regen);
    const regenGuide=regen.length?("\n\n[그림 프롬프트 새로 쓰기] ‘프롬프트 새로 쓰기’ 표시가 있는 "+cw+"은 그림 프롬프트를 만든 뒤 "+cw+" 내용이나 장면 설정, 작품 룩(룩 가이드)이 바뀌었다. "+
      "‘지금 프롬프트’가 함께 적힌 "+cw+"은 그것을 바탕으로 바뀐 점만 고쳐 쓰고, 없는 "+cw+"은 예전 프롬프트를 쓰지 않는다. 먼저 아래 지침대로 바뀐 "+cw+" 내용에 맞는 영어 그림 프롬프트를 새로 쓴 뒤 그 프롬프트로 그린다. 그 "+cw+" 결과에는 \"prompt\"(새 영어 그림 프롬프트)도 함께 넣는다.\n"+
      IMGPROMPT_SYS+"\n(화면비: "+frameAspect(sc).label.replace(" 세로","")+")"):"";
    const setGuide=stage==="video"?"":"\n\n[컷 값 남기기] 결과의 \"set\"에 이 그림에 실제로 쓴 값을 한국어로 넣는다: description(내용)·shot(사이즈)·angle(앵글)·lens(렌즈)·camera(카메라)·expression(표정)·emotion(감정)·dialogue(대사). "+
      "입력에 있는 값은 그대로 두고, 비어 있던 칸은 그림에 맞게 채우고(사람이 없으면 표정·감정은 뺌), 사용자 추가 요청 때문에 달라진 칸은 바꿔 적는다. 앱이 새 버전에 이 값을 함께 남긴다. "+
      "사용자 추가 요청이 있으면 프롬프트도 요청대로 고쳐 그 프롬프트로 그리고, 고친 프롬프트를 \"prompt\"에 넣는다.";
    // 3D로 잡은 구도: 그림이 없는 컷, 또는 그림을 만든 뒤에 3D를 새로 저장한 컷은 3D 첫 화면을 함께 보낸다
    // 고친 카메라: 지금 그림과 3D 카메라 화면(구도 기준)을 함께 보낸다
    const camIt=items.find(x=>x.cam); let camGuide="", refs=null;
    if(camIt){ refs=await camRefs((o.ver||repVer(cuts[camIt.index].pipe[stage])).svg,o.shot); if(!refs){ toast("카메라 화면을 담지 못했어요. 다시 눌러 주세요.",true); return; }
      camGuide="\n\n[고친 카메라] 사용자가 3D 카메라 화면을 보면서 카메라를 직접 고쳤다: "+[camText(camIt.cam),"렌즈 "+Math.round(camIt.cam.mm)+"mm"].filter(Boolean).join(", ")+" (카메라 자리는 그대로. 렌즈 숫자가 크면 더 크게 보임, 틸트 위=카메라가 위를 봄, 패닝 오른쪽=카메라가 오른쪽을 봄, 회전 시계=화면이 시계 방향으로 기움). "+
        "참고 그림 1 = 지금 컷 그림, 참고 그림 2 = 고친 3D 카메라 화면. 참고 그림 2에서는 인물의 자리와 크기, 카메라 높이와 각도, 렌즈, 화면 기울기만 따른다. "+
        "배경에 무엇이 있는지(물건·문·가구)는 참고 그림 2가 아니라 참고 그림 1과 컷 글을 따른다. 3D 화면은 실제 장소와 다른 방향으로 열렸을 수 있다. 그리기 전에 두 그림을 견주어, 참고 그림 2에는 있는데 참고 그림 1과 컷 글에는 없는 물건이 있으면 그리지 말고 넣을지 사용자에게 먼저 묻는다. 3D 화면의 배경이 참고 그림 1과 다르면 참고 그림 2를 그림 모델에 그대로 넣지 않는다(글로 빼라고 적어도 따라 그린다). 배경을 지우고 인물 자리만 남겨 넣거나, 카메라가 넓어지기만 했으면 참고 그림 1을 줄여 회색 바탕에 놓고 바깥을 이어 그리게 한다. "+
        "인물의 동작·자세·표정·생김새·의상과 장소의 재질·색·빛은 참고 그림 1과 시트를 따르고(3D 모형의 자세가 달라도 따라 하지 않는다), 3D 모형이나 마네킹의 생김새는 쓰지 않는다. 배경은 참고 그림 1의 장소를 그 각도에서 본 모습으로 그린다. "+
        (camIt.men&&camIt.men.length?"마네킹: "+camIt.men.join(", ")+". ":"")+"사용자가 사이즈·앵글 칸을 따로 고르지 않았으면 결과의 \"set\"에 고친 구도에 맞는 shot·angle을 적는다."; }
    let pvGuide=""; if(!camIt&&stage!=="video"){ const L=[]; for(const it of items){ const c=cuts[it.index], v=repVer(c.pipe[stage]); if(!g3Img(c)||v&&(c.pv.auto||!(c.pv.ts>v.ts)))continue; const u=await vgJpg(g3Img(c)); if(!u)continue; refs=refs||[]; refs.push(u);
        const men=((c.pv.data||{}).items||[]).filter(m=>m.t==="man"); L.push("- "+cutNo(it.number)+": 참고 그림 "+refs.length+(c.pv.auto?" (앱이 "+cw+" 글을 보고 자동으로 놓은 대략의 구도. 글과 맞지 않으면 글을 따른다)":" (사용자가 직접 잡은 구도. 그대로 지킨다)")+", 렌즈 "+Math.round(c.pv.data.cam.mm)+"mm"+(men.length?", 마네킹: "+men.map(m=>(G3_COL[m.c]||m.c)+" = "+(m.name||"인물")).join(", "):"")); }
      if(L.length)pvGuide="\n\n[3D 구도] 아래 "+cw+"은 3D 화면이 참고 그림으로 함께 온다. 인물의 자리와 크기, 카메라 높이와 각도, 렌즈만 따른다. 마네킹·회색 벽·상자의 생김새와 뻣뻣한 자세는 쓰지 않는다. 생김새·의상·장소는 시트를, 동작과 표정은 "+cw+" 글을 따른다.\n"+L.join("\n"); }
    const nt={kind:"frames",refImgs:refs||undefined,memo:o.memo||"",chg:chg||undefined,lockOk:lf.ok.length?lf.ok:undefined,projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:a.id,docLabel:ep,
      sceneId:sc.id,sceneNumber:sc.number,sceneTitle:stripSlug(sc.title),cutWord:cw,stage,stageLabel:lab,items,
      title:((projectTitle||"").trim()||"작품")+" · "+(ep?ep+" ":"")+scNo(sc.number)+" "+(nums.length>3?nums.slice(0,3).join(",")+" 외 "+(nums.length-3)+"개":nums.join(","))+" "+lab,
      guide:stageSys(stage,sc)+"\n\n(여러 "+cw+"을 한 번에 그린다. "+cw+"마다 위 지침대로 SVG 한 장씩 만들고, 결과는 아래 결과 형식의 JSON 배열 하나로 낸다. 장면 공통 룩과 시트를 모든 "+cw+"에 똑같이 지킨다.)"+regenGuide+camGuide+pvGuide+setGuide,
      prompt:"장면: "+sc.title+sceneRefBlock(sc)+apExtraBlock(sc,items.map(x=>x.key).join("\n"))+"\n\n"+
        items.map(x=>"=== "+cw+" C"+String(x.number).padStart(2,"0")+(x.regen?" (프롬프트 새로 쓰기)":"")+" ===\n"+(x.base?x.base+"\n":"")+
          (x.regen?(x.old?"지금 프롬프트: "+x.old+"\n":"")+"바뀐 "+cw+" 내용:\n"+x.regen:"프롬프트: "+x.key+(setGuide?"\n"+cw+" 값:\n"+cutInfoText(x.was):""))).join("\n\n"),
      output:"JSON 배열 [ {\"cut\": 컷 번호(정수), \"svg\": \"<svg …>…</svg>\""+(stage==="video"?"":", \"prompt\": \"새 영어 그림 프롬프트(‘프롬프트 새로 쓰기’ "+cw+"이거나 추가 요청으로 고쳤을 때만)\", \"set\": {\"shot\": \"…\", \"angle\": \"…\", …}")+"}, … ]"};
    if(o.task){ if(!(await ctReplace(o.task,nt)))return; renderSBBoard(); return o.task; }
    const t=await ctAdd(nt,
      regen.length&&idxs.length>1?"할 일 목록에 담았어요. C"+regen.map(x=>String(x.number).padStart(2,"0")).join(", C")+"은 컷 내용이나 설정·룩이 바뀌어 프롬프트부터 새로 만들어요.":undefined);
    if(t){ sbSel.clear(); renderSBBoard(); if(skip.length)toast("C"+skip.join(", C")+"은 앞 단계 그림이 없거나 설명이 없어 뺐어요."); }
    return t;
  }
  function applyFramesTask(t){
    const res=Array.isArray(t.result)?t.result:(t.result&&t.result.frames)||[];
    let n=0; const held=[];
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t), arr=(d.cutsByScene||{})[t.sceneId];
      if(!arr)throw new Error("장면을 찾을 수 없어요(지워졌거나 옮겨졌을 수 있어요).");
      res.forEach(r=>{ if(!r)return; const it=(t.items||[]).find(x=>String(x.number)===String(r.cut)); const svg=extractSVG(String(r.svg||"")); if(!it||!svg)return;
        const key=c=>cutGenText(c,t.stage);
        const c=key(arr[it.index])===it.key?arr[it.index]:arr.find(x=>key(x)===it.key)||(it.tid&&arr.find(x=>x.tid===it.tid)); if(!c)return;
        if(!lockPass(t,c,r)){ held.push(c.number); return; }
        const st=ensureCutPipe(c)[t.stage]; if(!st)return;
        let used=it.key; const np=String(r.prompt||"").trim(), had=cutData(c), was=it.was||had, nv=Object.assign({},it.vals||was), auto=c.imgPromptAuto;
        const inSync=!!(auto&&!auto.manual&&auto.s===cutSig(c));
        if(t.stage!=="video"&&r.set&&typeof r.set==="object")CUT_F.forEach(k=>{ const v=typeof r.set[k]==="string"?r.set[k].trim():""; if(v)nv[k]=v; });
        keepVerData(c,t.stage);
        // 컷을 새 대표 그림의 값으로 맞춘다. 그림이 없던 컷은 그사이 사용자가 직접 고쳤을 수 있으니 고친 칸은 둔다.
        const pics=st.versions.length>0, ch=CUT_F.filter(k=>(pics||(had[k]||"")===(was[k]||""))&&(nv[k]||"")!==(had[k]||""));
        ch.forEach(k=>{ c[k]=nv[k]||""; });
        // 프롬프트를 새로 쓴 컷: 이 그림을 그린 프롬프트로 바꾼다.
        if(np&&(it.regen||(t.memo||"").trim())&&t.stage!=="video"){ used=np; c.imgPrompt=np; markImgPromptAuto(c,cutSig(nv),t.lookSig,t.sceneSig); }
        else if(inSync&&!it.regen)c.imgPromptAuto.s=cutSig(nv);
        if(ch.length)c.prompt=t.projectId===curProjectId?buildShotPrompt(c,(d.scenes||[]).find(x=>x.id===t.sceneId)):cutInfoText(c);
        const ver={id:"v"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),svg,prompt:used,ts:Date.now(),by:"claude",isNew:true,data:verData(nv,t.memo,it.cam)};
        st.versions.push(ver); st._view=st.versions.length-1; n++; });
      if(!n&&!held.length)throw new Error("넣을 그림이 없어요(컷이 그사이 바뀌었거나 SVG가 비어 있어요).");
    });
    if(t.projectId===curProjectId&&$("#sw")&&$("#sw").classList.contains("show")){ renderSBBoard(); if(typeof renderSWStepper==="function")renderSWStepper(); }
    return (t.stageLabel||"그림")+" "+n+"장"+lockHeldMsg(held);
  }
  /* ===== 컷별 그림 프롬프트 (스토리보드 이미지 생성용, 영어) =====
     컷마다 c.imgPrompt에 저장. 외부 생성 사이트(Higgsfield·Midjourney 등)에 복사해 쓰고,
     앱 안의 스토리보드·이미지 그림 생성도 이 프롬프트를 먼저 쓴다(없으면 기존 컷 프롬프트·설명). */
  function cutGenText(c,stage){
    if(!c)return "";
    const ip=(stage!=="video")?String(c.imgPrompt||"").trim():"";
    return ip||String(c.prompt||c.description||"").trim();
  }
  /* 그림 프롬프트가 컷 내용보다 뒤처졌는지(2026-12-16 사용자 결정):
     AI가 그림 프롬프트를 쓰면 c.imgPromptAuto={p:프롬프트 지문, s:그때의 컷 내용 지문}을 남긴다.
     나중에 컷 내용(설명·사이즈·카메라·대사)이 바뀌었고 프롬프트는 그대로면 = "낡은 프롬프트" →
     그림을 맡길 때 프롬프트부터 새 내용에 맞게 다시 쓰고 그린다. 사용자가 프롬프트를 직접 고친 컷은
     지문이 달라지거나 {manual:true}가 붙어 덮어쓰지 않는다. */
  // 컷의 속성 칸. 그림 버전마다 만들 때의 값을 ver.data에 같은 이름으로 남긴다(+memo: 그때 요청한 말).
  const CUT_F=["description","shot","angle","lens","camera","expression","emotion","dialogue"];
  function cutData(c){ const o={}; CUT_F.forEach(k=>{ const v=String((c&&c[k])||"").trim(); if(v)o[k]=v; }); return o; }
  function verData(c,memo,cam){ const o=cutData(c); if(cam)o.cam=cam; if(String(memo||"").trim())o.memo=String(memo).trim(); return o; }
  // 새 버전을 넣기 전에: 값 기록이 없는 마지막 버전에 지금 컷의 값을 남겨 둔다(새 값으로 덮이기 전에).
  function keepVerData(c,stage){ const v=repVer((c.pipe||{})[stage]); if(v&&!v.data)v.data=cutData(c); }
  function cutInfoText(c){ return [c.shot?"샷 사이즈: "+c.shot:"",c.angle?"카메라 앵글: "+c.angle:"",c.lens?"렌즈: "+c.lens:"",c.camera?"카메라: "+c.camera:"",c.expression?"표정: "+c.expression:"",c.emotion?"감정: "+c.emotion:"","내용: "+String(c.description||"").trim(),
    c.dialogue?"대사(참고만): "+c.dialogue:"",c.duration?"길이: "+c.duration+"초":""].filter(Boolean).join("\n"); }
  function ipHash(v){ v=String(v||"").trim(); let h=5381; for(let i=0;i<v.length;i++)h=((h<<5)+h+v.charCodeAt(i))|0; return (h>>>0).toString(36); }
  function cutSig(c){ const g=k=>String((c&&c[k])||"").trim(), more=["angle","lens","expression","emotion"].map(g);   // 뒤 네 칸은 있을 때만 더한다(예전 지문이 그대로 맞게)
    return ipHash(["description","shot","camera","dialogue"].map(g).concat(more.some(Boolean)?more:[]).join("\u0001")); }
  // l = 그때 적용 중이던 룩 지문(룩 가이드). 룩이 바뀌어도 낡은 프롬프트로 본다.
  // c = 그때의 장면 설정 지문(시간대·날씨·조명·카메라 움직임·장면 룩).
  function markImgPromptAuto(c,sig,lsig,csig){ if(!c)return; if(!String(c.imgPrompt||"").trim()){ delete c.imgPromptAuto; return; }
    c.imgPromptAuto={p:ipHash(c.imgPrompt),s:sig||cutSig(c),l:lsig!=null?lsig:lookSig()};
    if(csig==null){ const sc=sceneOfCut(c); if(sc)csig=sceneSig(sc); } if(csig!=null)c.imgPromptAuto.c=csig; }
  function imgPromptStale(c){ const ip=String((c&&c.imgPrompt)||"").trim(), a=c&&c.imgPromptAuto;
    return !!(ip&&a&&!a.manual&&a.p===ipHash(ip)&&(a.s!==cutSig(c)||(a.l!=null&&a.l!==lookSig())||(a.c!=null&&(z=>z&&a.c!==sceneSig(z))(sceneOfCut(c))))); }
  // 룩 지문이 없는 예전 기록: 지금 룩을 기준으로 한 번 남긴다(이후 룩이 바뀌면 알아챔).
  function stampLookSig(list){ const sg=lookSig(); (list||[]).forEach(d=>Object.values((d&&d.cutsByScene)||{}).forEach(arr=>(Array.isArray(arr)?arr:[]).forEach(c=>{
    const a=c&&c.imgPromptAuto; if(a&&!a.manual&&a.l==null)a.l=sg; }))); }
  // 장면 설정 지문도 마찬가지로, 없는 기록에는 지금 설정을 기준으로 남긴다.
  function stampSceneSig(list){ (list||[]).forEach(d=>(d.scenes||[]).forEach(sc=>{ const sg=sceneSig(sc); ((d.cutsByScene||{})[sc.id]||[]).forEach(c=>{
    const a=c&&c.imgPromptAuto; if(a&&!a.manual&&a.c==null)a.c=sg; }); })); }
  // 이 기능 전에 만든 프롬프트는 기록이 없다 → 불러올 때 지금 내용 기준으로 한 번 남긴다(이후 바뀌면 알아챔).
  function stampImgPrompts(list){ (list||[]).forEach(d=>Object.values((d&&d.cutsByScene)||{}).forEach(arr=>(Array.isArray(arr)?arr:[]).forEach(c=>{
    if(c&&String(c.imgPrompt||"").trim()&&!c.imgPromptAuto)markImgPromptAuto(c); }))); }
  const IMGPROMPT_SYS="너는 영화 스토리보드 아티스트이자 이미지 생성 프롬프트 작가다. 아래 컷마다 스토리보드 그림 한 장을 만들 이미지 생성용 프롬프트를 영어로 쓴다. "+
    "사용자가 Higgsfield·Midjourney·Nano Banana 같은 이미지 생성 사이트에 그대로 붙여넣어 쓸 수 있어야 한다.\n"+
    "- 컷마다 영어 한 문단, 40~90단어. 순서: 샷 사이즈·카메라 앵글 → 인물(이름보다 외형 묘사 위주, [등장인물 시트]의 나이·외형·헤어·의상 핵심 단어를 넣는다) → 행동·표정·자세 → 장소·배경([장소 시트] 반영) → 조명·색감·분위기([장면 설정] 반영) → 그림 스타일.\n"+
    "- 그림 스타일: [룩 가이드]의 [컷에 맞게] 항목(톤앤매너·심도·초점거리)을 이 컷의 시간대·장소·사이즈에 맞춰 그 방향 안에서 영어로 써 넣는다. "+
      "빛의 방향과 광원은 컷의 시간대·장소·[장면 설정]에 맞춰 쓰되, 전체 밝기·대비·빛의 부드러움은 [항상 같게]의 조명과 어긋나는 말(예: 대비 낮은 룩에 dramatic high-contrast light)을 쓰지 않는다. [장면 설정]이 룩과 다르게 정했으면 장면 설정이 먼저다. "+
      "[항상 같게]에 영문 고정 문장이 있으면 그 내용은 프롬프트에 쓰지 않는다(앱이 끝에 글자 그대로 붙임). 영문 고정 문장이 없으면 [항상 같게] 한국어를 뜻 그대로 영어로 옮겨 넣는다. 룩이 없으면 'cinematic storyboard frame, film still' 느낌으로.\n"+
    "- 정지 그림 한 장이다. 카메라 무빙은 그 움직임이 시작되는 순간의 구도로만 표현한다.\n"+
    "- [등장인물 시트]·[장소 시트]·[소품 시트]에 있는 것이 나오면 그 영어 묘사 바로 뒤에 시트 이름을 그대로 (@이름)으로 붙인다. 예: a lean woman with short black hair (@한서진). 앱이 이 표시로 어셋 그림을 보여 주고, 밖으로 복사할 때는 빼 준다.\n"+
    "- 대사는 표정·감정을 정하는 참고로만 쓰고, 글자·자막·말풍선·워터마크는 넣지 않는다(no text).\n"+
    "- 같은 장면의 컷끼리 인물 외형·의상·장소·조명은 똑같은 영어 표현으로 반복해 일관성을 지킨다.\n"+
    "- 맨 끝에 화면비를 'aspect ratio W:H' 형식으로 붙인다(입력의 [화면비] 값).";
  // 고른 컷들로 그림 프롬프트 작업 내용을 만든다(할 일·API 공용).
  function imgPromptJob(idxs){
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId), cuts=(a&&a.cutsByScene[swSceneId])||[];
    if(!sc)return null;
    const items=[];
    idxs.forEach(i=>{ const c=cuts[i]; if(!c||!String(c.description||"").trim())return; items.push({index:i,number:c.number,key:String(c.description||"").trim(),sig:cutSig(c)}); });
    if(!items.length)return null;
    const cw=cutWord(), fa=frameAspect(sc);
    const body=items.map(x=>{ const c=cuts[x.index];
      return "=== "+cw+" C"+String(c.number).padStart(2,"0")+" ===\n"+cutInfoText(c); }).join("\n\n");
    return {sc,a,items,cw,
      guide:IMGPROMPT_SYS+"\n\n(결과는 아래 결과 형식의 JSON 배열 하나로 낸다. 입력에 있는 "+cw+"마다 하나씩, cut에는 컷 번호를 정수로.)",
      prompt:"장면: "+sc.title+(sc.summary?"\n요약: "+sc.summary:"")+sceneRefBlock(sc)+
        "\n화면비(프롬프트 끝에 붙일 값): "+fa.label.replace(" 세로","")+"\n\n"+body,
      output:"JSON 배열 [ {\"cut\": 컷 번호(정수), \"prompt\": \"영어 이미지 프롬프트\"}, … ]"};
  }
  async function delegateImgPrompts(idxs){
    const lf=await lockFilter(idxs,swCutArr(),"맡길까요"); if(!lf||!lf.idxs.length)return; idxs=lf.idxs;
    const j=imgPromptJob(idxs);
    if(!j){ toast("컷 내용이 비어 있어요. 먼저 내용을 적어 주세요.",true); return; }
    if(!(await ctNeedCloud()))return;
    saveActiveFromUI(); persistLocal();
    const ep=epLabel(j.a), nums=j.items.map(x=>"C"+String(x.number).padStart(2,"0"));
    const t=await ctAdd({kind:"imgprompts",lockOk:lf.ok.length?lf.ok:undefined,projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:j.a.id,docLabel:ep,
      sceneId:j.sc.id,sceneNumber:j.sc.number,sceneTitle:stripSlug(j.sc.title),cutWord:j.cw,items:j.items,
      title:((projectTitle||"").trim()||"작품")+" · "+(ep?ep+" ":"")+scNo(j.sc.number)+" "+(nums.length>3?nums.slice(0,3).join(",")+" 외 "+(nums.length-3)+"개":nums.join(","))+" 프롬프트",
      guide:j.guide,prompt:j.prompt,output:j.output});
    if(t){ sbSel.clear(); renderSBBoard(); }
  }
  async function apiImgPrompts(idxs){
    const lf=await lockFilter(idxs,swCutArr(),"새로 만들까요"); if(!lf||!lf.idxs.length)return; idxs=lf.idxs;
    const j=imgPromptJob(idxs);
    if(!j){ toast("컷 내용이 비어 있어요. 먼저 내용을 적어 주세요.",true); return; }
    saveActiveFromUI(); persistLocal();
    showBusy("프롬프트 생성하는 중입니다…");
    try{
      const raw=await callClaude(await lookContent(j.prompt+"\n\n결과 형식: "+j.output), j.guide+"\n반드시 JSON 배열만 출력. 마크다운·코드펜스·여분 텍스트 금지.");
      const msg=applyImgPromptsTask({projectId:curProjectId,docId:j.a.id,sceneId:j.sc.id,items:j.items,lockOk:lf.ok,result:parseArray(raw)});
      sbSel.clear(); renderSBBoard(); toast(msg+"를 넣었습니다.");
    }catch(e){ toast("프롬프트 생성 실패: "+e.message,true); }
    finally{ hideBusy(); }
  }
  // API로 그림을 만들기 전에: 컷 내용이 바뀐 컷의 그림 프롬프트를 먼저 새로 쓴다. 실패하면 false(그림도 만들지 않음).
  async function apiRefreshImgPrompts(idxs){
    const j=imgPromptJob(idxs); if(!j)return true;
    showBusy("컷 내용이나 설정·룩이 바뀌어 프롬프트부터 새로 만드는 중입니다…");
    try{
      const raw=await callClaude(await lookContent(j.prompt+"\n\n결과 형식: "+j.output), j.guide+"\n반드시 JSON 배열만 출력. 마크다운·코드펜스·여분 텍스트 금지.");
      applyImgPromptsTask({projectId:curProjectId,docId:j.a.id,sceneId:j.sc.id,items:j.items,lockOkAll:true,result:parseArray(raw)});
      return true;
    }catch(e){ toast("프롬프트 새로 만들기 실패: "+e.message,true); return false; }
    finally{ hideBusy(); }
  }
  function applyImgPromptsTask(t){
    const res=Array.isArray(t.result)?t.result:(t.result&&(t.result.prompts||t.result.cuts))||[];
    let n=0; const held=[];
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t), arr=(d.cutsByScene||{})[t.sceneId];
      if(!arr)throw new Error("장면을 찾을 수 없어요(지워졌거나 옮겨졌을 수 있어요).");
      res.forEach(r=>{ if(!r)return; const it=(t.items||[]).find(x=>String(x.number)===String(r.cut)); const p=String(r.prompt||"").trim(); if(!it||!p)return;
        const key=c=>String((c&&c.description)||"").trim();
        const c=key(arr[it.index])===it.key?arr[it.index]:arr.find(x=>key(x)===it.key); if(!c)return;
        if(!lockPass(t,c,r)){ held.push(c.number); return; }
        c.imgPrompt=p; markImgPromptAuto(c,it.sig,t.lookSig,t.sceneSig); n++; });
      if(!n&&!held.length)throw new Error("넣을 프롬프트가 없어요(컷이 그사이 바뀌었을 수 있어요).");
    });
    if(t.projectId===curProjectId&&$("#sw")&&$("#sw").classList.contains("show")){ renderSBBoard(); }
    return "프롬프트 "+n+"개"+lockHeldMsg(held);
  }
  // 그림 프롬프트 버튼: 할 일 목록에 담기(기본) / API로 바로
  function imgPromptRoute(idxs,btn,title){
    openRoute(btn,title,{todo:()=>delegateImgPrompts(idxs),api:()=>apiImgPrompts(idxs)});
  }
  // 선택한 글로 장면 추가 → 제목·요약 정리 담기
  async function delegateSceneInfo(sc,span){
    if(!(await ctNeedCloud()))return;
    saveActiveFromUI(); persistLocal();
    const doc=active(), ep=epLabel(doc);
    await ctAdd({kind:"sceneinfo",projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc.id,docLabel:ep,
      sceneId:sc.id,sceneNumber:sc.number,sceneTitle:"(새 장면)",
      title:((projectTitle||"").trim()||"작품")+" · "+(ep?ep+" ":"")+scNo(sc.number)+" 새 장면 정리",
      guide:"선택한 스토리 구간을 한 장면으로 정리한다. 결과는 아래 결과 형식의 JSON 객체 하나로 낸다. title은 슬러그라인(예 'S#1. 장소 / 시간'), summary는 한 문장 요약, description은 2문장 이내 핵심, characters는 등장인물 쉼표 구분, location은 장소.",
      prompt:"다음 스토리 구간을 한 장면으로 정리해줘:\n「"+span+"」",
      output:"JSON 객체 {\"title\", \"summary\", \"description\", \"characters\", \"location\"}"});
  }
  function applySceneInfoTask(t){
    const o=t.result||{}; if(typeof o!=="object"||!String(o.title||o.summary||"").trim())throw new Error("Claude가 보낸 장면 정리가 비어 있어요.");
    let title="";
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t), sc=(d.scenes||[]).find(x=>x.id===t.sceneId);
      if(!sc)throw new Error("장면을 찾을 수 없어요(지워졌을 수 있어요).");
      ["title","summary","description","characters","location"].forEach(k=>{ if(o[k]!=null&&String(o[k]).trim())sc[k]=String(o[k]).trim(); });
      title=stripSlug(sc.title); });
    if(t.projectId===curProjectId){ renderScenes(); updateHighlight(); }
    return "장면 정리("+title+")";
  }
  // 새 작품의 스토리 초안 담기 (장면 자동 분할을 켰으면 장면까지 함께)
  async function delegateDraft(plan,transcript,withScenes){
    if(!ctOn()){ toast("초안은 클라우드 저장을 연결하면 Claude에게 맡길 수 있어요. 지금은 빈 원고로 시작해요."); return; }
    const doc=active(); if(!doc)return;
    persistLocal();
    await ctAdd({kind:"draft",projectId:curProjectId,projectTitle:plan.title,docId:doc.id,docLabel:epLabel(doc),withScenes:!!withScenes,
      title:plan.title+" · 스토리 초안"+(withScenes?" + 장면 분할":""),
      guide:"[1단계 · 초안] "+DRAFT_SYS+(withScenes?"\n\n[2단계 · 장면 분할] 1단계 초안을 아래 지침대로 장면으로 나눈다.\n"+SCENE_SYS.replace("반드시 JSON 배열만 출력. 마크다운·코드펜스·여분 텍스트 금지.","")+
        "\n\n(두 단계 결과를 함께 아래 결과 형식의 JSON 객체 하나로 낸다. startText는 text 안의 글자를 그대로 발췌.)":"\n\n(결과는 아래 결과 형식의 JSON 객체 하나로 낸다.)"),
      prompt:draftInput(plan,transcript),
      output:withScenes?"JSON 객체 {\"text\": \"스토리 초안 본문\", \"scenes\": [ {number, title, summary, description, characters, location, startText}, … ]}":"JSON 객체 {\"text\": \"스토리 초안 본문\"}"});
  }
  function applyDraftTask(t){
    const r=t.result||{}, text=String((typeof r==="string"?r:r.text)||"").trim();
    if(!text)throw new Error("Claude가 보낸 초안이 비어 있어요.");
    const list=normScenes(r.scenes); let appended=false;
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t);
      if((d.text||"").trim()){ d.text=d.text.replace(/\s+$/,"")+"\n\n"+text; appended=true; } else d.text=text;
      if(list.length&&!(d.scenes||[]).length){ d.scenes=list; d.cutsByScene={}; }
      if(t.projectId===curProjectId&&d.id===activeId)loadActiveIntoUI(); });
    if(appended)toast("원고에 이미 글이 있어서 Claude 초안은 맨 아래에 붙였어요.");
    return "스토리 초안"+(list.length?"·장면 "+list.length+"개":"");
  }
  async function pollTasks(){
    if(!ctOn()||ctBusy)return;
    // 시작할 때 클라우드 새 내용을 아직 받는 중이면(8초 넘게 걸린 경우) 다 받은 뒤에 결과를 넣는다.
    // 받기 전에 넣으면 옛 작품에 들어갔다가 곧 받은 내용에 덮여 결과가 사라진다.
    if(window.Cloud&&Cloud.startupBusy){ setTimeout(pollTasks,1000); return; }
    ctBusy=true;
    try{
      const rows=await Cloud.kvList(TASK_PREFIX);
      const list=[]; (rows||[]).forEach(r=>{ try{ const t=JSON.parse(r.value); if(t&&t.id)list.push(t); }catch(_){} });
      const got=[];
      for(const t of list){
        if(t.status==="done"){
          const k=TASK_KINDS[t.kind];
          try{ if(!k)throw new Error("이 앱 버전이 모르는 작업이에요("+t.kind+")."); got.push(k.apply(t)); t.status="applied"; t.appliedAt=Date.now(); }
          catch(e){ t.status="failed"; t.error=e.message; toast("Claude 결과를 넣지 못했어요: "+e.message,true); }
          await ctSave(t).catch(()=>{});
        } else if(t.status==="failed"&&!t.seen&&t.error){
          toast("Claude가 할 일을 처리하지 못했어요: "+t.error,true);
          t.seen=true; await ctSave(t).catch(()=>{});
        } else if(t.status==="applied"&&Date.now()-(t.appliedAt||0)>7*86400000){
          await Cloud.kvDelete(TASK_PREFIX+t.id).catch(()=>{}); t.gone=true;   // 끝난 지 7일 지난 기록은 정리
        }
      }
      if(got.length)toast("Claude가 할 일 "+got.length+"개를 끝냈어요 — "+got.join(", ")+".");
      const prevShot={}; ctasks.forEach(t=>{ if(t.target==="shot"&&/^data:image\//.test(t.shot||""))prevShot[t.id]=t.shot; });
      list.forEach(t=>{ if(t.target==="shot"&&!/^data:image\//.test(t.shot||"")&&prevShot[t.id])t.shot=prevShot[t.id]; });   // 그림을 다시 못 받아도 이미 있던 썸네일은 유지
      ctasks=list.filter(t=>!t.gone);
      if(ctLastSent&&!ctasks.some(t=>t.status==="pending"))ctLastSent=null;
    }catch(e){ console.warn("[Claude 할 일] 확인 실패:", e.message); }
    finally{ ctBusy=false; ctPaint(); }
    ctSchedule();
  }
  function ctSchedule(ms){
    clearTimeout(ctPollT);
    if(!ctOn())return;
    const pending=ctasks.some(t=>t.status==="pending");
    if(ms==null){ if(!pending)return; ms=15000; }
    ctPollT=setTimeout(()=>{ if(document.visibilityState==="visible")pollTasks(); else ctSchedule(); },ms);
  }
  document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible"&&ctasks.some(t=>t.status==="pending"))ctSchedule(800); });
  const CT_SHOT_PH="캡처한 부분에 무엇을 할까요? 예: 이 컷 인물을 더 크게, 여기 대사 다듬어줘";
  const CT_FILE_PH="이 파일로 무엇을 할까요? 예: 이 사진 느낌으로 S01 컷 프롬프트 써줘";
  const CT_DROP_PH="무엇을 할까요? 예: 대사 다듬어줘, 프롬프트 만들어줘";
  function ctAgo(ms){ const m=Math.floor((Date.now()-ms)/60000); return !ms?"":m<1?"방금":m<60?m+"분 전":m<1440?Math.floor(m/60)+"시간 전":Math.floor(m/1440)+"일 전"; }
  function ctTime(ms){ if(!ms)return ""; const d=new Date(ms); return (d.getMonth()+1)+"/"+d.getDate()+" "+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0"); }
  /* ===== 할 일 한 칸 =====
     왼쪽 = 고칠 곳의 그림(없으면 종류 아이콘), 오른쪽 = "어디(S03 · C01)  무엇(그림 생성)" 한 줄 + 요청 글.
     작품 이름·시각은 헷갈리게만 해서 평소엔 감추고, 마우스를 올리면 전체 제목이 보인다. */
  const CT_WHAT={frames:"그림 생성",imgprompts:"프롬프트 쓰기",assetimg:"새 그림",asset:"묘사 쓰기",lookdesc:"룩 설명 쓰기",looken:"그림용 영어로",note:""};
  // 컷 번호 묶기: [1,2,3,5] → "C01–C03, C05"
  function ctNums(ns){
    const a=[...new Set(ns.map(Number).filter(n=>n>0))].sort((x,y)=>x-y), out=[];
    a.forEach(n=>{ const l=out[out.length-1]; if(l&&l[1]===n-1)l[1]=n; else out.push([n,n]); });
    return out.map(r=>cutNo(r[0])+(r[1]>r[0]?"–"+cutNo(r[1]):"")).join(", ");
  }
  function ctWhat(t){
    const title=scLabelText(t.title), sc=t.sceneNumber!=null&&t.sceneNumber!==""?scNo(t.sceneNumber):(title.match(/S\d{2,}/)||[""])[0];
    const its=(t.items||[]).map(x=>x&&x.number), inT=(title.match(/(?:C|칸 )\d{2,}/)||[""])[0];
    let where="", act=t.kind in CT_WHAT?CT_WHAT[t.kind]:(TASK_KINDS[t.kind]||{}).label||t.kind;
    const at=c=>[sc,c].filter(Boolean).join(" · ");
    if(t.vidCuts){ where=at(ctNums(t.vidCuts)); act="영상 만들기"; }
    else if(t.kind==="frames"||t.kind==="imgprompts")where=at(ctNums(its));
    else if(t.kind==="split"||t.kind==="endimg")where=at(inT);
    else if(t.assetName)where=t.assetName;
    else if(t.lookName)where=t.lookName;
    else if(t.kind==="sceneset")where=(t.items||[]).length>1?sc+" 외 "+(t.items.length-1)+"개 장면":sc;
    else if(t.kind==="cuts"||t.kind==="sceneinfo")where=sc;
    else if(t.kind==="note"){
      if(t.target==="cut")where=at(cutNo(t.cutNumber)); else if(t.target==="scene")where=at(t.sceneTitle);
      else if(t.target==="shot")where="화면 캡처"; else if(t.target==="files")where=((t.files||[])[0]||{}).name+((t.files||[]).length>1?" 외 "+(t.files.length-1)+"개":"");
      else where="직접 쓴 요청";
    }
    if(!where)where=t.docLabel||"스토리";
    else if(sc&&t.docLabel&&t.projectId===curProjectId&&scenarios.length>1&&where.startsWith(sc))where=t.docLabel+" "+where;
    return {where,act};
  }
  const CT_IC={pic:'<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M4 16l4.5-4.5 4 4 3-3 4.5 4.5"/>',
    text:'<path d="M5 7h14M5 12h14M5 17h8"/>',look:'<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>'};
  function ctIcon(t){ return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+
    CT_IC[/^look/.test(t.kind)?"look":["frames","assetimg","endimg"].includes(t.kind)||t.target==="shot"||t.vidCuts?"pic":"text"]+'</svg>'; }
  // 고칠 곳의 그림: 컷 → 그 컷, 장면 → 그림 있는 첫 컷, 어셋 → 대표 그림. 다른 작품이거나 그림이 없으면 ""
  function ctPicSrc(t){
    if(t.target==="files"){ const f=(t.files||[])[0]||{}; return fpKind(f)==="img"?fpURL(f.mid):""; }
    if(t.target==="shot")return /^data:image\//.test(t.shot||"")?t.shot:"";
    if(t.projectId!==curProjectId)return "";
    if(t.assetId){ const x=assetFind(t.assetKind,t.assetId); return (x&&/^(data:image|blob:|https:)/.test(x.img||""))?x.img:""; }
    const d=t.sceneId&&scenarios.find(x=>x.id===t.docId); if(!d)return "";
    const arr=(t.docId===activeId?cutsByScene:d.cutsByScene||{})[t.sceneId]; if(!arr||!arr.length)return "";
    const pic=c=>{ const p=c&&c.pipe, v=p?(repVer(p.storyboard)||repVer(p.image)):null; return v&&v.svg?v.svg:""; };
    let svg="", want=[];
    if(t.vidCuts)want=t.vidCuts.map(n=>arr.findIndex(c=>c.number===n));
    else if((t.items||[]).length)want=t.items.map(it=>ctCutIdx(t,arr,it));
    else if(t.cutKey)want=[ctCutIdx(t,arr)];
    if(want.length)for(const i of want){ svg=i>=0?pic(arr[i]):""; if(svg)break; }
    else if(t.kind!=="note"||t.target==="scene")for(const c of arr){ svg=pic(c); if(svg)break; }
    return svg?frameDataURI(svg):"";
  }
  function ctThumb(t){
    const u=ctPicSrc(t), n=t.target==="files"?(t.files||[]).length:0;
    return '<div class="td-thumb">'+(u?'<img alt="" src="'+esc(u)+'">':ctIcon(t))+(n>1?'<b class="td-thumb-n">'+n+'</b>':'')+'</div>';
  }
  function ctHead(t){
    const w=ctWhat(t);
    return '<span class="td-where">'+esc(w.where)+'</span>'+(w.act?'<span class="td-act">'+esc(w.act)+'</span>':'')+
      (t.projectId&&t.projectId!==curProjectId?'<span class="td-proj">'+esc(t.projectTitle||"다른 작품")+'</span>':'');
  }
  // 요청 글. 앱이 자동으로 적은 영상 요청 글(제목과 같은 말)은 보여 주지 않는다. 글이 없으면 제목 끝 괄호 속 설명(예: "허리 위 크기")
  function ctSay(t){
    const m=(t.memo||"").trim(); if(m&&!(t.vidMemo&&m===t.vidMemo))return (t.chg?t.chg+"\n":"")+m;
    if(t.chg)return t.chg;
    const x=t.kind==="frames"&&String(t.title||"").match(/그림 \((.+)\)$/); return x?x[1]:"";
  }
  function ctReply(t){ return t.kind==="note"&&t.result&&typeof t.result.reply==="string"?t.result.reply:""; }
  function ctNeedsMe(t){ return t.status==="failed"||(t.status==="applied"&&!!t.askImg&&!t.askImgDone); }   // 사용자가 보고 골라야 하는 일
  // 컷 하나의 재생성 요청(컷 팝업에서 담은 것): 카드를 누르면 담은 내용 그대로 팝업이 다시 열린다. 그림 없는 컷은 카드에서 바로 적는다.
  function ctPop(t){ const it=(t.items||[])[0];
    return !!(t.kind==="frames"&&(t.status==="draft"||t.status==="pending")&&t.items&&t.items.length===1&&it&&it.was&&(it.vals||it.ver||t.memo||t.projectId!==curProjectId||ctPicSrc(t))); }
  function ctItemHTML(t,i,n){
    const draft=t.status==="draft", say=ctSay(t), reply=ctReply(t), me=ctNeedsMe(t);
    const tip=esc(scLabelText(t.title)+" · "+ctTime(t.sentAt||t.createdAt));
    const attr=' class="td-item '+esc(t.status)+(me?" me":"")+(ctOpen.has(t.id)?" open":"")+'" data-id="'+esc(t.id)+'"';
    if(!draft&&t.status!=="pending"&&t.status!=="done"&&!me)   // 끝난 일: 한 줄. 답이 있으면 누를 때 펼친다
      return '<div'+attr+'><div class="td-row" title="'+tip+'">'+ctHead(t)+'<span class="grow"></span>'+
        (reply?'<button data-a="open" class="td-link">'+(ctOpen.has(t.id)?"답 접기":"답 보기")+'</button>':'')+
        '<span class="td-when">'+esc(ctAgo(t.doneAt||t.sentAt||t.createdAt))+'</span><button data-a="del" class="td-x td-hov" title="지우기" aria-label="지우기">✕</button></div>'+
        (reply&&ctOpen.has(t.id)?'<div class="td-reply">'+esc(reply)+'</div><button data-a="copyreply" class="td-link">복사</button>':'')+'</div>';
    const need=t.kind==="note"&&!t.vidNode, pop=ctPop(t);
    return '<div'+attr+'>'+ctThumb(t)+'<div class="td-main">'+
      '<div class="td-row" title="'+tip+'">'+ctHead(t)+'</div>'+
      (draft&&t.chg&&!pop?'<div class="td-say">'+esc(t.chg)+'</div>':'')+
      (draft&&!pop?'<textarea class="td-memo" data-a="memo" rows="1" placeholder="'+esc(!need?"＋ 추가 요청":t.target==="shot"?CT_SHOT_PH:t.target==="files"?CT_FILE_PH:CT_DROP_PH)+'">'+esc(t.memo||"")+'</textarea>'
        :say?'<div class="td-say">'+esc(say)+'</div>':'')+
      (pop?'<button data-a="req" class="td-link">'+(draft?"요청 보기·고치기":"요청 보기")+'</button>':'')+
      (t.status==="failed"?'<div class="td-err">'+esc(t.error||"처리하지 못했어요.")+'</div>':'')+
      (me&&t.status==="applied"?'<div class="td-ask"><span>'+esc(ctNums(t.askImg.cuts))+' 내용이 바뀌었어요. 그림도 새로 만들까요?</span>'+
        '<span class="td-ask-btns"><button data-a="imgnew" class="on">새로 만들기</button><button data-a="imgkeep">그대로 두기</button></span></div>':'')+
      '</div><div class="td-btns td-hov">'+
      (draft?'<button data-a="up" title="위로"'+(i===0?" disabled":"")+'>↑</button><button data-a="down" title="아래로"'+(i===n-1?" disabled":"")+'>↓</button><button data-a="del" title="빼기">✕</button>'
        :t.status==="pending"?'<button data-a="back" class="wide">되돌리기</button>':t.status==="failed"?'<button data-a="del" title="지우기">✕</button>':'')+'</div></div>';
  }
  /* ===== 할 일 거르기 =====
     윗줄의 작은 선택 칸 하나로 "작품"이나 "종류"(그림 생성·요청 등) 하나만 골라 본다.
     작품이 둘 이상이거나 종류가 둘 이상일 때만 보인다. 전달하기는 거르기와 상관없이 담긴 일을 모두 보낸다. */
  function ctPass(t){
    if(!ctFilter)return true;
    const k=ctFilter.slice(2);
    return ctFilter[0]==="p"?(t.projectId||"")===k:t.kind===k;
  }
  function ctClearable(t){ return t.status==="applied"&&!ctNeedsMe(t); }   // "모두 지우기"는 끝난 일만. 받는 중(done)·확인할 일은 남긴다
  function ctFilterOpts(){
    const sel=$("#td-filter"); if(!sel)return;
    const projs=new Map(), kinds=new Map();
    ctasks.forEach(t=>{ if(t.projectId&&!projs.has(t.projectId))projs.set(t.projectId,t.projectTitle||"(제목 없음)");
      if(t.kind&&!kinds.has(t.kind))kinds.set(t.kind,(TASK_KINDS[t.kind]||{}).label||t.kind); });
    const show=projs.size>1||kinds.size>1;
    if(ctFilter&&!(ctFilter[0]==="p"?projs.has(ctFilter.slice(2)):kinds.has(ctFilter.slice(2))))ctFilter="";
    let h='<option value="">전체 보기</option>';
    if(projs.size>1)h+='<optgroup label="작품">'+[...projs].map(([id,n])=>'<option value="p:'+esc(id)+'">'+esc(n)+'</option>').join("")+'</optgroup>';
    if(kinds.size>1)h+='<optgroup label="종류">'+[...kinds].map(([id,n])=>'<option value="k:'+esc(id)+'">'+esc(n)+'</option>').join("")+'</optgroup>';
    if(sel.innerHTML!==h)sel.innerHTML=h;
    sel.value=ctFilter; sel.classList.toggle("on",!!ctFilter);
    sel.hidden=!show||$("#ai-pane-todo").hidden;
  }
  function ctPaint(){ flowSoon(); vgTasksChanged(); dashTasksChanged();
    const em=$("#sb-grid .sb-empty.guide"); if(em&&pgShown("sw")){ const sc=scenes.find(x=>x.id===swSceneId), t=sc&&sbCutsTask(sc); if(sc&&em.dataset.st!==(t?t.status:""))renderSBBoard(); }
    if(pgShown("sw")&&siOpen&&$("#sb-sceneinfo .sc-foot"))renderSceneInfo();
    ctMarkSoon(); if(typeof lkAiPaint==="function"){ lkAiPaint(); lkTestPaint(); }
    const drafts=ctDrafts(), pend=ctasks.filter(t=>t.status==="pending"), rest=ctasks.filter(t=>t.status!=="draft"&&t.status!=="pending").sort((a,b)=>(b.doneAt||b.createdAt||0)-(a.doneAt||a.createdAt||0));
    const n=$("#ai-todo-n"); if(n){ const c=drafts.length+pend.length; n.hidden=!c; n.textContent=c; }
    const pill=$("#ctask-pill"); if(pill){ pill.hidden=!pend.length; $("#ctask-pill-t").textContent="Claude 작업 대기 "+pend.length+"개"; }
    ctSendBtn();
    { const bn=$("#td-board"); if(bn)bn.hidden=!drafts.some(t=>boardFor(t).length); }
    const sent=$("#td-sent");
    if(sent){ sent.hidden=!ctLastSent;
      if(ctLastSent)sent.innerHTML='<span>'+ctLastSent.n+'개를 전달했어요. Claude를 열고 보내기만 누르세요.</span>'+
        '<a class="td-open" href="'+esc(claudeLink(ctLastSent.phrase))+'" target="_blank" rel="noopener">Claude에서 열기</a>'+
        '<button class="ctk-copy" id="td-copy" title="쓰던 대화에 붙여넣을 때: '+esc(ctLastSent.phrase)+'">문구 복사</button>'; }
    const box=$("#td-list"); if(!box)return;
    if(box.contains(document.activeElement)&&document.activeElement.classList.contains("td-memo"))return;   // 입력 중엔 다시 그리지 않음
    ctFilterOpts();
    const fd=drafts.filter(ctPass), fp=pend.filter(ctPass), fr=rest.filter(ctPass), fw=fr.filter(t=>t.status==="done"), fme=fr.filter(ctNeedsMe), fe=fr.filter(t=>t.status!=="done"&&!ctNeedsMe(t));
    const work=fp.concat(fw), by={plan:fd,work,me:fme,end:fe};
    // 보던 탭의 일이 막 다 끝났으면 다음에 볼 탭으로 옮겨 준다(하는 중 → 확인할 일/끝난 일, 확인할 일 → 보낼 일)
    if(ctTab==="work"&&ctTabN>0&&!work.length)ctTab=fme.length?"me":fe.length?"end":"plan";
    if(ctTab==="me"&&!fme.length)ctTab="plan";
    ctTabN=by[ctTab].length;
    $("#td-tabs").innerHTML=CT_TABS.filter(([k])=>k!=="me"||fme.length).map(([k,n])=>'<button role="tab" data-tdtab="'+k+'" aria-selected="'+(k===ctTab)+'" class="'+k+(k===ctTab?" on":"")+'">'+n+(by[k].length&&k!=='end'?'<span>'+by[k].length+'</span>':'')+'</button>').join("");
    $("#ai-pane-todo").dataset.tab=ctTab; { const b=$("#td-tabs"), o=b.querySelector(".on"); if(o&&b.scrollWidth>b.clientWidth)b.scrollLeft=o.offsetLeft-b.offsetLeft-20; }
    const list=by[ctTab];
    let h=ctTab==="plan"?list.map(t=>ctItemHTML(t,drafts.indexOf(t),drafts.length)).join("")
      :ctTab==="end"?(fe.length?'<div class="td-ends">'+fe.slice(0,50).map(t=>ctItemHTML(t)).join("")+'</div><button class="td-clear" id="td-clear">모두 지우기</button>':"")
      :list.map(t=>ctItemHTML(t)).join("");
    if(!h&&ctFilter&&ctasks.length)h='<div class="td-empty"><h2>이 조건에 맞는<br>할 일이 없어요</h2></div>';
    const ic1={shot:'<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><circle cx="12" cy="12" r="3"/>',file:'<path d="M3.5 7a1.5 1.5 0 0 1 1.5-1.5h4l2 2.5h8A1.5 1.5 0 0 1 20.5 9.5V17a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17z"/>',pen:'<path d="m4 20 1-4L16.5 4.5a1.8 1.8 0 0 1 2.6 0l.4.4a1.8 1.8 0 0 1 0 2.6L8 19z"/>'}, er=(k,ic,t,r)=>'<button class="td-go" data-tdgo="'+k+'"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true">'+ic1[ic]+'</svg><span>'+t+'</span>'+(r?'<em>'+r+'</em>':'')+'</button>';
    box.innerHTML=h||'<div class="td-empty">'+(ctTab==="work"?'<h2>지금 하고 있는<br>일이 없어요</h2>':ctTab==="end"?'<h2>아직 끝난<br>일이 없어요</h2>':
      '<h2>Claude에게<br>무엇을 맡길까요?</h2><p>장면이나 컷을 여기로 끌어 놓아도 담겨요.</p>'+er("shot","shot","화면에서 골라 담기","Alt+C")+(innerWidth>900?er("lib","file","라이브러리에서 가져오기"):"")+er("write","pen","적어서 맡기기"))+'</div>';
  }
  /* ===== 맡긴 부분 표시 =====
     할 일 목록에 담긴(점선) 일과 Claude에게 전달한(실선) 일이 고칠 곳(장면·컷·어셋·이야기)에 색 테두리를 두른다.
     결과가 들어오면(applied) 테두리는 사라진다. 할 일을 누르면 그 화면으로 가서 해당 부분을 잠깐 반짝인다. */
  function ctCutIdx(t,arr,it){   // 컷이 그사이 옮겨졌으면 내용으로 다시 찾는다(결과 넣을 때와 같은 방식)
    if(!arr)return -1;
    let key=null, want=null, i=it?it.index:-1;
    if(t.kind==="frames"){ key=c=>cutGenText(c,t.stage); want=it.key; }
    else if(t.kind==="imgprompts"){ key=c=>String((c&&c.description)||"").trim(); want=it.key; }
    else if(t.kind==="split"||(t.kind==="note"&&t.cutKey)){ const k=t.cutKey||{}; const same=c=>c&&(c.description||"")===k.description&&(c.dialogue||"")===k.dialogue;
      return same(arr[t.cutIndex])?t.cutIndex:arr.findIndex(same); }
    if(!key)return (i>=0&&i<arr.length)?i:-1;
    return key(arr[i])===want?i:arr.findIndex(c=>key(c)===want);
  }
  // 할 일 하나가 가리키는 곳(컷 일은 그 장면 카드도 함께 — 이야기 화면에서 어느 장면인지 보이게): {editor, allScenes, scenes:[id], sceneCuts:[id], cuts:[{sid,i}], assets:[id]}
  function ctTargets(t){
    const g={editor:false,allScenes:false,scenes:[],sceneCuts:[],cuts:[],assets:[]};
    if(t.projectId!==curProjectId||t.target==="shot"||t.target==="files")return g;
    if(t.kind==="asset"||t.kind==="assetimg"){ g.assets.push(t.assetId); return g; }
    if(t.kind==="looktest"){ if(lkView===t.lookId)g.lookTest=true; return g; }
    if(t.kind==="lookdesc"||t.kind==="looken"){ if(lkView===t.lookId)g.look=true; return g; }
    if(t.docId&&t.docId!==activeId)return g;
    const d=active(), arr=t.sceneId&&d&&d.cutsByScene?d.cutsByScene[t.sceneId]:null;
    switch(t.kind){
      case "scenes": g.allScenes=true; break;
      case "draft": g.editor=true; if(t.withScenes)g.allScenes=true; break;
      case "cuts": g.scenes.push(t.sceneId); g.sceneCuts.push(t.sceneId); break;
      case "sceneset": (t.items||[]).forEach(x=>{ g.scenes.push(x.sceneId); if(x.sceneId===swSceneId)g.setup=true; }); break;
      case "sceneinfo": case "note": case "endimg": if(t.sceneId)g.scenes.push(t.sceneId);
        if(t.kind==="note"&&t.cutKey){ const i=ctCutIdx(t,arr); if(i>=0)g.cuts.push({sid:t.sceneId,i}); } break;
      case "split": { g.scenes.push(t.sceneId); const i=ctCutIdx(t,arr); if(i>=0)g.cuts.push({sid:t.sceneId,i}); break; }
      case "frames": case "imgprompts": g.scenes.push(t.sceneId); (t.items||[]).forEach(it=>{ const i=ctCutIdx(t,arr,it); if(i>=0)g.cuts.push({sid:t.sceneId,i}); }); break;
    }
    return g;
  }
  function ctCutEls(){
    const out=[];
    const g=$("#sb-grid");
    if(g&&swSceneId&&$("#sw")&&$("#sw").classList.contains("show")){
      g.querySelectorAll(".sb-card[data-i], .sb-ctrow[data-i]").forEach(el=>out.push({el,sid:swSceneId,i:+el.dataset.i}));
      g.querySelectorAll(".cutlist > .cut.card").forEach((el,i)=>out.push({el,sid:swSceneId,i}));
    }
    return out;
  }
  function ctEls(g,cutEls){
    const els=[];
    if(g.editor){ const w=document.querySelector(".editor-wrap"); if(w)els.push(w); }
    if(g.allScenes||g.scenes.length)scenesBody.querySelectorAll(".scene.card[data-id]").forEach(el=>{ if(g.allScenes||g.scenes.includes(el.dataset.id))els.push(el); });
    if(g.sceneCuts.length||g.cuts.length)(cutEls||ctCutEls()).forEach(x=>{
      if(g.sceneCuts.includes(x.sid)||g.cuts.some(c=>c.sid===x.sid&&c.i===x.i))els.push(x.el); });
    if(g.setup&&pgShown("sw")){ const b=document.querySelector("#sb-sceneinfo .sc-set"); if(b)els.push(b); }
    if(g.look){ const b=document.querySelector("#lk-view .lk-body"); if(b)els.push(b); }
    if(g.lookTest){ const b=document.querySelector("#lk-view .lk-test"); if(b)els.push(b); }
    if(g.assets.length)document.querySelectorAll(".as2-card[data-aid], .ae-body[data-aid]").forEach(el=>{ if(g.assets.includes(el.dataset.aid))els.push(el); });
    return els;
  }
  function ctMarkPaint(){
    ctMarkRaf=0;
    const want=new Map();   // 요소 → "plan"(담김) | "work"(전달함·하는 중)
    const live=ctasks.filter(t=>t.status==="draft"||t.status==="pending"||t.status==="done");
    if(live.length){ const cutEls=ctCutEls();
      live.forEach(t=>{ const v=t.status==="draft"?"plan":"work";
        ctEls(ctTargets(t),cutEls).forEach(el=>{ if(want.get(el)!=="work")want.set(el,v); }); }); }
    document.querySelectorAll(".ct-mark").forEach(el=>{ if(!want.has(el))el.classList.remove("ct-mark","plan","work"); });
    want.forEach((v,el)=>{ el.classList.add("ct-mark"); el.classList.toggle("plan",v==="plan"); el.classList.toggle("work",v==="work"); });
  }
  function ctMarkSoon(){ if(!ctMarkRaf)ctMarkRaf=requestAnimationFrame(ctMarkPaint); }
  new MutationObserver(ms=>{ if(ms.some(m=>m.type==="childList"))ctMarkSoon(); }).observe(document.body,{childList:true,subtree:true});
  // 할 일을 누르면: 그 화면으로 가서 해당 부분을 보여 준다.
  function ctCloseOverlays(){
    mpClose();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();
    if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();
    if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
    if($("#planpage").classList.contains("show"))closePlanPage();
  }
  function ctGoto(t){
    if(t.target==="files"){ fpGotoFiles(t); return; }
    if(t.target==="shot"){ if(/^data:image\//.test(t.shot||""))openLightbox('<img alt="" src="'+t.shot+'" style="max-width:100%;max-height:100%;display:block;margin:auto">'); return; }
    if(t.projectId!==curProjectId){ toast("다른 작품("+(t.projectTitle||"")+")의 할 일이에요. 그 작품을 열면 보여 드릴게요."); return; }
    if(t.vidCuts||t.endNode){ if(t.docId&&t.docId!==activeId&&scenarios.some(d=>d.id===t.docId))switchScenario(t.docId); vdScene=t.sceneId; vgCutAt=""; vgOpen=t.endNode||""; openMp("video");
      const el=document.getElementById("vs-"+(t.vidNode||t.endNode||"")); if(el)el.scrollIntoView({block:"center",inline:"center"}); return; }
    if(t.kind==="asset"){ aeCur=null; if(AS_NAME[t.assetKind])asTab=t.assetKind; openCastPage("assets"); renderTree(); }
    else if(t.kind==="assetimg"){ if(!assetFind(t.assetKind,t.assetId)){ toast("그 "+asWord(t.assetKind)+"을 찾을 수 없어요(지워졌을 수 있어요).",true); return; } aeOpen(t.assetKind,t.assetId); }
    else if(t.kind==="lookdesc"||t.kind==="looken"||t.kind==="looktest"){ if(!(projectMeta.looks||[]).some(x=>x.id===t.lookId)){ toast("그 룩을 찾을 수 없어요(지워졌을 수 있어요).",true); return; } openLookPage(t.lookId); }
    else {
      if(t.docId&&t.docId!==activeId){ if(!scenarios.some(d=>d.id===t.docId)){ toast("그 에피소드를 찾을 수 없어요(지워졌을 수 있어요).",true); return; } switchScenario(t.docId); }
      const sc=t.sceneId&&scenes.find(s=>s.id===t.sceneId);
      if(t.sceneId&&!sc){ toast("그 장면을 찾을 수 없어요(지워졌거나 다시 나뉘었을 수 있어요).",true); return; }
      const toBoard=sc&&["cuts","split","frames","imgprompts","note","sceneset"].includes(t.kind)&&t.target!=="scene";
      if(toBoard){ if(selectedSceneId!==sc.id)selectScene(sc.id); openSceneWorkspace(sc.id); }
      else { ctCloseOverlays(); if($("#sw").classList.contains("show"))closeSceneWorkspace(); if(sc&&selectedSceneId!==sc.id)selectScene(sc.id); }
    }
    if(t.kind==="frames"&&(t.items||[]).length===1&&(t.status==="draft"||t.status==="pending")&&t.stage===swStage){
      const i=ctCutIdx(t,swCutArr(),t.items[0]); if(i>=0){ cpOpen(i,true,t); const x=$("#sb-grid").querySelector('[data-i="'+i+'"]'); if(x)x.scrollIntoView({block:"nearest"}); return; } }
    setTimeout(()=>{   // 화면이 다 그려진 뒤
      ctMarkPaint();
      const els=ctEls(ctTargets(t)).filter(el=>el.offsetParent!==null);
      if(!els.length){ if(t.status==="applied")toast("이미 반영된 일이에요."); return; }
      els[0].scrollIntoView({block:"center",behavior:"smooth"});
      els.forEach(el=>{ el.classList.remove("ct-flash"); void el.offsetWidth; el.classList.add("ct-flash"); setTimeout(()=>el.classList.remove("ct-flash"),2400); });
    },120);
  }
  /* ===== 카드 끌어다 할 일 목록에 놓기 =====
     장면 카드·컷 카드를 오른쪽 할 일 목록에 끌어 놓으면 그 카드를 가리키는 '요청' 할 일이 담긴다(무엇을 할지는 메모 칸에 적음).
     컷 카드는 원래 끌어서 순서를 바꾸던 것과 같은 끌기라, 다른 컷 위에 놓으면 순서 변경, 할 일 목록에 놓으면 할 일 담기. */
  let ctDrag=null;
  const CT_NODRAG='[contenteditable="true"],button,input,textarea,select,a,label,.sb-pager';
  function ctDragSrc(el){
    if(!el||!el.closest)return null;
    const sc=el.closest(".scene.card[data-id]");
    if(sc&&scenesBody.contains(sc))return sc.classList.contains("editing")?null:{el:sc,type:"scene",sid:sc.dataset.id};
    // 왼쪽 메뉴의 장면(S#)도 끌 수 있다(지금 연 이야기의 장면만). 스토리보드 화면에는 장면 카드가 없어서 타임라인에 올릴 때 쓴다.
    const tn=el.closest(".tnode.sc");
    if(tn&&treeBody.contains(tn))return {el:tn,type:"scene",sid:tn.dataset.goscene};
    const c=el.closest(".cut.card, .ct-row, .sb-card, .sb-ctrow"); if(!c)return null;
    const x=ctCutEls().find(x=>x.el===c); return x?{el:c,type:"cut",sid:x.sid,i:x.i}:null;
  }
  document.addEventListener("mousedown",e=>{
    if(e.button!==0||e.target.closest(CT_NODRAG))return;
    const s=ctDragSrc(e.target); if(!s)return;
    s.el.setAttribute("draggable","true");
    if(e.target.tagName==="IMG")e.target.draggable=false;   // 그림을 잡아도 그림 파일이 아니라 카드가 끌리게
  },true);
  document.addEventListener("mouseup",e=>{ const s=ctDragSrc(e.target); if(s&&!ctDrag)s.el.setAttribute("draggable","false"); },true);
  document.addEventListener("dragstart",e=>{
    const s=ctDragSrc(e.target); if(!s||s.el!==e.target)return;
    ctDrag=s;
    const dt=e.dataTransfer;
    if(!dt.types||!dt.types.length){ dt.effectAllowed="copyMove"; try{ dt.setData("text/plain",s.type); }catch(_){} }
    document.body.classList.add("ct-dragging");
  });
  // 끌던 카드가 놓는 순간 다시 그려져 사라지면 dragend가 document까지 오지 않는다 → 놓는 쪽에서 직접 부른다
  function ctDragReset(){
    if(!ctDrag)return;
    try{ ctDrag.el.setAttribute("draggable","false"); }catch(_){}
    ctDrag=null; document.body.classList.remove("ct-dragging","lib-drag","lib-away"); libMark(null); $("#aipanel").classList.remove("td-drop"); tlDropEnd(); dragTipEnd();
  }
  document.addEventListener("dragend",ctDragReset);
  { const ap=$("#aipanel");
    ap.addEventListener("dragenter",e=>{ if(!ctDrag)return; e.preventDefault(); if(aiPanel.collapsed||$("#ai-pane-todo").hidden)openTodo(); });
    ap.addEventListener("dragover",e=>{ if(!ctDrag)return; e.preventDefault();
      e.dataTransfer.dropEffect=e.dataTransfer.effectAllowed==="move"?"move":"copy"; ap.classList.add("td-drop"); });
    ap.addEventListener("dragleave",e=>{ if(!ap.contains(e.relatedTarget))ap.classList.remove("td-drop"); });
    ap.addEventListener("drop",e=>{ if(!ctDrag)return; e.preventDefault(); e.stopPropagation();
      const s=ctDrag; ap.classList.remove("td-drop"); ctDropAdd(s); });
  }
  /* 끄는 동안의 안내: 마우스 옆에 끌고 있는 것(그림·번호)과 '여기 놓으면 무엇이 되는지'를 보여 준다.
     끄는 동안에는 화면 어디서나 끌기를 받아서 금지 커서(원에 빗금)가 나오지 않게 한다. 놓아도 되는 곳이 아니면 아무 일도 없다. */
  const dragTip=document.createElement("div"); dragTip.id="dragtip"; dragTip.hidden=true; document.body.appendChild(dragTip);
  const dragBlank=document.createElement("canvas"); dragBlank.width=dragBlank.height=1;   // 브라우저 기본 끌기 그림은 비운다
  function dragTipWhat(){
    const d=ctDrag;
    if(d.type==="files"){ const g=fpGet(d.ids[0])||{}; return {t:d.ids.length>1?d.ids.length+"개":(g.name||"1개"),pic:"",img:g.mid?libTh.get(g.mid):""}; }
    const sc=scenes.find(x=>x.id===d.sid), c=d.type==="cut"&&(cutsByScene[d.sid]||[])[d.i];
    if(c)return {t:(sc?scNo(sc.number)+" · ":"")+cutNo(c.number),pic:tlShow(c)};
    return {t:sc?scNo(sc.number)+" "+stripSlug(sc.title):"장면",pic:""};
  }
  // 지금 마우스 아래에 놓으면 생기는 일 → [글, 놓을 수 있는 곳인지]
  function dragTipHint(el){
    const at=q=>el&&el.closest&&el.closest(q);
    if(at("#aipanel"))return ["놓으면 할 일로 담겨요",true];
    if(ctDrag.type==="files"){ const h=libHint(el); if(h)return h; }
    if((ctDrag.type==="cut"||ctDrag.type==="scene")&&at("#tl")&&!at("#tl-list"))return ["놓으면 타임라인에 올라가요",true];
    if(dragCut&&at(".sb-ctrow")&&at(".sb-ctrow")!==ctDrag.el)return ["놓으면 순서가 바뀌어요",true];
    const f=at("[data-fpdrop]"); if(f&&ctDrag.ids&&libCanMove(ctDrag.ids,f.dataset.fpdrop))return ["놓으면 이 폴더로 옮겨져요",true];
    if(ctDrag.type==="files")return ["넣을 곳 위에 놓으세요",false];
    return [document.body.classList.contains("tl-full")?"아래 타임라인에 놓으세요 ↓":"오른쪽 할 일 목록에 놓으세요 →",false];
  }
  function dragTipMove(e){
    if(dragTip.hidden)return;
    const h=dragTipHint(e.target), s=dragTip.querySelector(".h"); if(s.textContent!==h[0])s.textContent=h[0];
    dragTip.classList.toggle("ok",h[1]);
    const w=dragTip.offsetWidth, x=e.clientX+18+w>window.innerWidth-8?e.clientX-w-14:e.clientX+18;   // 오른쪽 끝에서는 마우스 왼쪽에
    dragTip.style.transform="translate("+Math.max(8,x)+"px,"+Math.max(8,Math.min(e.clientY+14,window.innerHeight-dragTip.offsetHeight-8))+"px)";
  }
  function dragTipEnd(){ dragTip.hidden=true; dragTip.innerHTML=""; }
  window.addEventListener("dragstart",e=>{   // 각 화면의 dragstart가 ctDrag를 정한 뒤에 온다
    if(!ctDrag||e.defaultPrevented)return;
    const w=dragTipWhat(); try{ e.dataTransfer.setDragImage(dragBlank,0,0); }catch(_){}
    dragTip.innerHTML=(w.pic||w.img?'<img alt="" src="'+(w.img||frameDataURI(w.pic))+'">':'')+'<div><div class="t">'+esc(w.t)+'</div><div class="h"></div></div>';
    dragTip.hidden=false; dragTipMove(e);
  });
  // 먼저(capture) 받아 두고, 할 일 목록·타임라인처럼 진짜 놓는 곳이 뒤에서 커서 모양을 다시 정한다
  ["dragenter","dragover"].forEach(k=>window.addEventListener(k,e=>{ if(!ctDrag)return; e.preventDefault();
    e.dataTransfer.dropEffect=e.dataTransfer.effectAllowed==="copy"?"copy":"move"; dragTipMove(e); },true));
  window.addEventListener("drop",e=>{ if(!ctDrag)return; e.preventDefault(); setTimeout(ctDragReset,0); },true);
  function ctFocusMemo(id){
    ctTab="plan"; openTodo(); ctPaint();
    requestAnimationFrame(()=>{ const m=document.querySelector('#td-list .td-item[data-id="'+id+'"] .td-memo');
      if(m){ m.scrollIntoView({block:"nearest"}); m.focus(); } });
  }
  async function ctDropAdd(s){
    if(s.type==="files")return fpTodoAdd(s.ids);
    const doc=active(), sc=doc&&scenes.find(x=>x.id===s.sid);
    if(!sc){ toast("장면을 찾을 수 없어요.",true); return; }
    const cw=cutWord(), c=s.type==="cut"?(cutsByScene[sc.id]||[])[s.i]:null;
    if(s.type==="cut"&&!c){ toast(cw+"을 찾을 수 없어요.",true); return; }
    const label=scNo(sc.number)+(c?" · "+cutNo(c.number):" "+stripSlug(sc.title));
    const cutKey=c?{description:c.description||"",dialogue:c.dialogue||""}:null;
    const same=ctasks.find(t=>t.status==="draft"&&t.kind==="note"&&t.target===s.type&&t.projectId===curProjectId&&t.sceneId===sc.id&&
      (!c||(t.cutKey&&t.cutKey.description===cutKey.description&&t.cutKey.dialogue===cutKey.dialogue)));
    if(same){ toast("이미 담겨 있어요. 시킬 일을 적어 주세요."); ctFocusMemo(same.id); return; }
    if(c&&!(await lockAsk([c],"Claude에게 맡길까요")))return;
    if(!(await ctNeedCloud()))return;
    saveActiveFromUI(); persistLocal();
    const t={kind:"note",projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",docId:doc.id,docLabel:epLabel(doc),
      sceneId:sc.id,sceneNumber:sc.number,sceneTitle:stripSlug(sc.title),where:aiCtxLabel(),
      target:s.type,targetLabel:label,memo:"",guide:NOTE_GUIDE,
      output:"JSON 객체 {\"reply\": \"사용자에게 보여 줄 결과(글)\", \"cuts\": [ {\"cut\": 번호, \"imgPrompt\": …} ](컷을 바꿀 때만)}"};
    if(c){ t.cutIndex=s.i; t.cutNumber=c.number; t.cutKey=cutKey; if(c.locked)t.lockOk=[c.number]; }
    t.title=label; t.prompt=notePrompt(t);
    if(await ctAdd(t,"할 일 목록에 담았어요. 무엇을 할지 적어 주세요."))ctFocusMemo(t.id);
  }

  /* ===== 화면 일부 캡처해서 할 일 목록에 담기 =====
     Alt+C(또는 할 일 목록의 카메라 버튼) → 화면을 끌어서 영역 선택 → 그 부분을 그림으로 찍어 할 일에 담는다(메모 칸에 요청 적기).
     그림은 브라우저 안에서 화면 요소를 그려서 만든다(html2canvas) — 화면 공유 권한 창이 뜨지 않는다.
     클라우드에 올릴 때 그림은 Storage 파일로 따로 저장되고(Cloud.kvPut), 처리하는 Claude는 epicrew_cloud.py로 받아 본다. */
  // 캡처 도구는 앱 안에 둔다. 예전 html2canvas 1.4.1은 화면 어딘가에(숨은 요소라도) color-mix 색이 하나만 있어도
  // 캡처 전체가 멈췄다(2026-12-22 카드 끌기 안내를 넣은 뒤 Alt+C가 안 됨). html2canvas-pro(MIT)는 새 색 표기를 읽는다.
  let shotLib=null;
  function shotLoadLib(){
    if(window.html2canvas)return Promise.resolve(window.html2canvas);
    return shotLib||(shotLib=loadScript("../js/vendor/html2canvas-pro.min.js").then(()=>{
      if(window.html2canvas)return window.html2canvas;
      shotLib=null; throw new Error("캡처 도구를 불러오지 못했어요(인터넷 연결 확인)");
    }));
  }
  const shotEl=document.createElement("div");
  shotEl.id="shot-region";
  shotEl.innerHTML='<div class="shot-dim"></div><div class="shot-box"></div><div class="shot-hint">Claude에게 보여 줄 부분을 끌어서 고르세요 · <b>Esc</b> 취소</div>';
  document.body.appendChild(shotEl);
  const shotBox=shotEl.querySelector(".shot-box"), shotDim=shotEl.querySelector(".shot-dim");
  let shotSel=null;
  function shotRect(){ return {x:Math.min(shotSel.x0,shotSel.x1),y:Math.min(shotSel.y0,shotSel.y1),w:Math.abs(shotSel.x1-shotSel.x0),h:Math.abs(shotSel.y1-shotSel.y0)}; }
  function shotDrawBox(){ const r=shotRect(), x2=r.x+r.w, y2=r.y+r.h;
    Object.assign(shotBox.style,{display:"block",left:r.x+"px",top:r.y+"px",width:r.w+"px",height:r.h+"px"});
    shotDim.style.clipPath="polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,"+r.x+"px "+r.y+"px,"+x2+"px "+r.y+"px,"+x2+"px "+y2+"px,"+r.x+"px "+y2+"px,"+r.x+"px "+r.y+"px)"; }   // 고른 곳만 밝게
  function shotEnd(){ shotEl.classList.remove("show","drag","hold"); shotBox.style.display="none"; shotDim.style.clipPath=""; shotSel=null; }
  async function shotStart(){
    if(shotAsk)askClose();
    if(shotEl.classList.contains("show"))return;
    if(!$("#index").classList.contains("hidden")){ toast("작품을 연 뒤에 캡처할 수 있어요."); return; }
    if(!(await ctNeedCloud()))return;
    shotLoadLib().catch(()=>{});   // 고르는 동안 미리 불러 둔다
    if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
    shotEl.classList.add("show");
  }
  shotEl.addEventListener("mousedown",e=>{ if(e.button!==0)return; e.preventDefault(); shotSel={x0:e.clientX,y0:e.clientY,x1:e.clientX,y1:e.clientY}; shotEl.classList.add("drag"); shotDrawBox(); });
  shotEl.addEventListener("mousemove",e=>{ if(!shotSel)return; shotSel.x1=e.clientX; shotSel.y1=e.clientY; shotDrawBox(); });
  shotEl.addEventListener("mouseup",e=>{
    if(!shotSel)return;
    const r=shotRect(); shotEnd();
    if(r.w<12||r.h<12){ toast("영역이 너무 작아요. Alt+C를 눌러 다시 골라 주세요.",true); return; }
    shotTake(r);
  });
  shotEl.addEventListener("contextmenu",e=>{ e.preventDefault(); shotEnd(); });
  // 캡처 도구가 그대로는 못 그리는 것을 찍기 직전 복사본에서만 바꾼다(실제 화면은 그대로).
  async function shotPrep(doc){
    doc.querySelectorAll(".key-in").forEach(i=>{ i.value="●".repeat(i.value.length); });   // API 키는 그림에 글자로 찍히지 않게 가린다
    // 크기가 적히지 않은 SVG 그림(컷 그림)은 일부만 확대돼 찍힌다 → 보통 그림으로
    await Promise.all([...doc.querySelectorAll('img[src^="data:image/svg"],img.sv')].map(async im=>{
      try{
        const o=new Image(); o.src=await Lazy.real(im.src); await o.decode(); if(!o.naturalWidth)return;
        const k=1280/Math.max(o.naturalWidth,o.naturalHeight), c=document.createElement("canvas");
        c.width=Math.max(1,Math.round(o.naturalWidth*k)); c.height=Math.max(1,Math.round(o.naturalHeight*k));
        c.getContext("2d").drawImage(o,0,0,c.width,c.height);
        im.src=c.toDataURL(); await im.decode();
      }catch(_){}
    }));
  }
  // 영역을 찍는다(그림 data URL과 크기). 고르기 화면·입력창은 그림에 넣지 않는다.
  async function shotCapture(r){
    const h2c=await shotLoadLib();
    await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));   // 고르기 화면이 사라진 뒤 찍는다
    const S=Math.min(2,Math.max(1.5,window.devicePixelRatio||1));
    const cv=await h2c(document.body,{backgroundColor:"#121212",scale:S,logging:false,useCORS:true,onclone:shotPrep,
      x:r.x+window.scrollX,y:r.y+window.scrollY,width:r.w,height:r.h,windowWidth:window.innerWidth,windowHeight:window.innerHeight,
      ignoreElements:el=>el.id==="shot-region"||el.id==="shot-ask"||el.id==="gen-ask"||el.id==="busy"||el.id==="toast"});
    let out=cv; const MAX=1600, big=Math.max(cv.width,cv.height);
    if(big>MAX){ const k=MAX/big; out=document.createElement("canvas"); out.width=Math.round(cv.width*k); out.height=Math.round(cv.height*k); out.getContext("2d").drawImage(cv,0,0,out.width,out.height); }
    return {url:out.toDataURL("image/jpeg",0.86),w:out.width,h:out.height};
  }
  /* 영역을 고르면 그 영역 바로 아래(또는 위)에 작은 입력창이 바로 뜬다 → 요청을 적고 담기(Enter) → 할 일 목록에. 취소(Esc).
     찍는 일은 입력창이 뜬 동안 뒤에서 한다. 화면 가장자리에서는 창이 잘리지 않게 안쪽으로 옮긴다. */
  const askEl=document.createElement("div");
  askEl.id="shot-ask"; askEl.hidden=true;
  askEl.innerHTML='<div class="sa-pic"><span>캡처하는 중…</span></div>'+
    '<textarea rows="2" placeholder="이 부분에 무엇을 할까요? 예: 인물을 더 크게, 대사 다듬어줘"></textarea>'+
    '<div class="sa-bar"><span class="grow"></span><button class="sa-no">취소</button><button class="sa-ok">담기</button></div>';
  document.body.appendChild(askEl);
  const askTa=askEl.querySelector("textarea"), askPic=askEl.querySelector(".sa-pic");
  let shotAsk=null;   // {cap: Promise, pt}
  // 입력창은 고른 영역에 붙여 띄운다: 영역 바로 아래(오른쪽 끝 맞춤) → 자리가 없으면 바로 위 → 그래도 없으면 영역 안 오른쪽 아래.
  function askPlace(r){
    const W=window.innerWidth, H=window.innerHeight, w=askEl.offsetWidth, h=askEl.offsetHeight, G=8, M=8;
    let x=r.x+r.w-w, y;
    if(r.y+r.h+G+h<=H-M)y=r.y+r.h+G;          // 아래
    else if(r.y-G-h>=M)y=r.y-G-h;             // 위
    else { y=r.y+r.h-h-12; x=r.x+r.w-w-12; }  // 영역 안
    x=Math.max(M,Math.min(x,W-w-M)); y=Math.max(M,Math.min(y,H-h-M));
    askEl.style.left=x+"px"; askEl.style.top=y+"px";
  }
  function askClose(){ askEl.hidden=true; shotAsk=null; askTa.value=""; shotEnd(); }
  function shotTake(r){
    const cap=shotCapture(r);
    const me={cap,r}; shotAsk=me;
    // 입력창이 떠 있는 동안 고른 영역을 계속 밝게·주황 테두리로 보여 준다(어디를 찍었는지 이어 보이게). 찍은 그림에는 안 들어간다.
    shotSel={x0:r.x,y0:r.y,x1:r.x+r.w,y1:r.y+r.h}; shotDrawBox(); shotSel=null; shotEl.classList.add("show","hold");
    askPic.className="sa-pic"; askPic.innerHTML="<span>캡처하는 중…</span>";
    askPic.style.aspectRatio=Math.max(0.5,Math.min(3,r.w/r.h)).toFixed(3);
    askTa.value=""; askEl.hidden=false; askPlace(r); askTa.focus();
    cap.then(c=>{ if(shotAsk!==me)return; askPic.innerHTML='<img alt="" src="'+c.url+'">'; askPic.classList.add("on"); askPlace(r); },
      e=>{ if(shotAsk!==me)return; askClose(); toast("캡처하지 못했어요: "+e.message,true); });
  }
  async function askSubmit(){
    const me=shotAsk; if(!me)return;
    const memo=askTa.value.trim();
    let c; try{ c=await me.cap; }catch(_){ return; }
    if(shotAsk!==me)return;
    askClose();
    saveActiveFromUI(); persistLocal();
    const ctx=noteContext();
    const t={kind:"note",...ctx,target:"shot",targetLabel:"화면 캡처 · "+ctx.where,shot:c.url,shotSize:{w:c.w,h:c.h},memo,guide:NOTE_GUIDE,
      output:"JSON 객체 {\"reply\": \"사용자에게 보여 줄 결과(글)\", \"cuts\": [ {\"cut\": 번호, \"imgPrompt\": …} ](컷을 바꿀 때만)}"};
    const m=memo.replace(/\s+/g," "); t.title=t.targetLabel+(m?" · "+m.slice(0,40)+(m.length>40?"…":""):""); t.prompt=notePrompt(t);
    const added=await ctAdd(t,memo?"캡처를 할 일 목록에 담았어요.":"캡처를 할 일 목록에 담았어요. 무엇을 할지 적어 주세요.");
    if(added&&!memo&&!document.body.classList.contains("tl-full"))ctFocusMemo(t.id);   // 타임라인 전체 보기에서는 오른쪽 패널을 열지 않는다
  }
  askEl.querySelector(".sa-ok").addEventListener("click",askSubmit);
  askEl.querySelector(".sa-no").addEventListener("click",askClose);
  askTa.addEventListener("keydown",e=>{
    if(e.isComposing||e.keyCode===229)return;   // 한글 입력 중인 글자는 그대로
    if(e.key==="Enter"&&!e.shiftKey){ e.preventDefault(); askSubmit(); }
    else if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); askClose(); }
  });
  // 바깥을 누르면: 아무것도 안 적었으면 닫고, 적은 게 있으면 그대로 둔다(적은 글이 사라지지 않게).
  document.addEventListener("mousedown",e=>{ if(shotAsk&&!askEl.contains(e.target)&&!askTa.value.trim())askClose(); },true);
  window.addEventListener("resize",()=>{ if(shotAsk)askPlace(shotAsk.r); });
  // 단축키 Alt+C (맥은 Option+C). 브라우저·윈도우 기본 단축키와 겹치지 않는다. 글을 쓰는 중에도 동작한다.
  document.addEventListener("keydown",e=>{
    if(shotEl.classList.contains("show")&&!shotEl.classList.contains("hold")){ if(e.key==="Escape"){ e.preventDefault(); e.stopImmediatePropagation(); shotEnd(); } return; }
    if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&e.code==="KeyC"&&!e.repeat){ e.preventDefault(); shotStart(); }
  },true);
  $("#td-shot").addEventListener("click",shotStart);
  $("#td-list").addEventListener("click",e=>{ const b=e.target.closest("[data-tdgo]"); if(!b)return; const k=b.dataset.tdgo; if(k==="shot")shotStart(); else if(k==="lib")libShow(true); else $("#td-input").focus(); });
  $("#td-list").addEventListener("click",e=>{
    if(e.target.closest("button,textarea,input,a"))return;
    const it=e.target.closest(".td-item"); if(!it)return;
    const t=ctasks.find(x=>x.id===it.dataset.id); if(t)ctGoto(t);
  });
  $("#td-tabs").addEventListener("click",e=>{ const b=e.target.closest("[data-tdtab]"); if(!b)return; ctTab=b.dataset.tdtab; ctTabN=0; ctPaint(); $("#td-list").scrollTop=0; });
  $("#td-filter").addEventListener("change",e=>{ ctFilter=e.target.value; ctPaint(); $("#td-list").scrollTop=0; });
  $("#td-list").addEventListener("click",async e=>{
    if(!e.target.closest("#td-clear"))return;
    const list=ctasks.filter(t=>ctClearable(t)&&ctPass(t)); if(!list.length)return;
    if(!(await confirmDialog("끝난 일 "+list.length+"개를 목록에서 모두 지울까요? 작품에 들어간 결과는 그대로 남아요.","모두 지우기")))return;
    const ids=new Set(list.map(t=>t.id));
    ctasks=ctasks.filter(t=>!ids.has(t.id)); ctPaint();
    const r=await Promise.allSettled(list.map(t=>Cloud.kvDelete(TASK_PREFIX+t.id)));
    const bad=r.filter(x=>x.status==="rejected").length;
    toast(bad?"끝난 일 "+(list.length-bad)+"개를 지웠어요. "+bad+"개는 지우지 못했어요.":"끝난 일 "+list.length+"개를 지웠어요.",!!bad);
  });
  $("#td-sent").addEventListener("click",async e=>{ const b=e.target.closest("#td-copy"); if(b&&ctLastSent){ ctLastSent.copied=await copyText(ctLastSent.phrase); b.textContent=ctLastSent.copied?"복사됨 ✓":"복사 실패"; } });
  $("#td-list").addEventListener("change",async e=>{
    const m=e.target.closest(".td-memo"); if(!m)return;
    const t=ctasks.find(x=>x.id===m.closest(".td-item").dataset.id); if(!t||t.status!=="draft")return;
    t.memo=m.value.trim();
    if(t.kind==="note"){ const m=t.memo.replace(/\s+/g," "), s=m.slice(0,40)+(m.length>40?"…":"");
      t.title=t.targetLabel?t.targetLabel+(s?" · "+s:""):s; t.prompt=notePrompt(t); }
    try{ await ctSave(t); }catch(err){ toast(err.message,true); }
    ctPaint();
  });
  $("#td-list").addEventListener("click",async e=>{
    const b=e.target.closest("button[data-a]"); if(!b)return;
    const t=ctasks.find(x=>x.id===b.closest(".td-item").dataset.id); if(!t)return;
    const a=b.dataset.a;
    try{
      if(a==="up"||a==="down"){
        const d=ctDrafts(), i=d.indexOf(t), j=a==="up"?i-1:i+1; if(j<0||j>=d.length)return;
        d.forEach((x,k)=>x.order=k+1); const o=d[i].order; d[i].order=d[j].order; d[j].order=o;
        ctPaint(); await Promise.all([ctSave(d[i]),ctSave(d[j])]);
      } else if(a==="del"){
        if(t.status==="pending"&&!(await confirmDialog("이 할 일을 지울까요?")))return;
        await Cloud.kvDelete(TASK_PREFIX+t.id); ctasks=ctasks.filter(x=>x!==t); ctPaint();
      } else if(a==="back"){
        t.status="draft"; t.order=ctNextOrder(); delete t.sentAt; await ctSave(t); ctPaint();
      } else if(a==="req"){
        ctGoto(t);
      } else if(a==="open"){
        if(!ctOpen.delete(t.id))ctOpen.add(t.id); ctPaint();
      } else if(a==="copyreply"){
        b.textContent=(await copyText(t.result.reply))?"복사됨 ✓":"복사 실패";
      } else if(a==="imgkeep"){
        t.askImgDone="keep"; ctPaint(); await ctSave(t);
      } else if(a==="imgnew"&&t.askImg){
        // 바뀐 컷 그림을 새로 만드는 할 일을 담는다(바뀐 프롬프트로 그림)
        if(t.projectId!==curProjectId||t.docId!==activeId){ toast("그 작품("+(t.projectTitle||"")+(t.docLabel?" "+t.docLabel:"")+")을 연 뒤 눌러 주세요.",true); return; }
        const arr=cutsByScene[t.askImg.sceneId]||[], idxs=t.askImg.cuts.map(n=>arr.findIndex(c=>String(c.number)===String(n))).filter(i=>i>=0);
        if(!idxs.length){ toast(cutWord()+"을 찾을 수 없어요(지워졌거나 번호가 바뀌었을 수 있어요).",true); return; }
        // 먼저 '골랐음'을 저장해 둔다(담는 동안 목록을 다시 읽어도 질문이 되살아나지 않게). 담지 않았으면 되돌린다.
        t.askImgDone="new"; await ctSave(t);
        const before=ctasks.filter(x=>x.status==="draft").length;
        await delegateFrames(idxs,{sceneId:t.askImg.sceneId,stage:"storyboard"});
        if(ctasks.filter(x=>x.status==="draft").length<=before){ const tt=ctasks.find(x=>x.id===t.id)||t; delete tt.askImgDone; await ctSave(tt); }
        ctPaint();
      }
    }catch(err){ toast(err.message,true); }
  });
  $("#ctask-pill").addEventListener("click",openTodo);
  $("#co-claude").addEventListener("click",()=>{
    const cnt=parseInt($("#co-count").value,10), dur=parseInt($("#co-dur").value,10);
    const opts={count:(cnt>0?cnt:null), dur:(dur>0?dur:null)};
    closeCutOpts();
    if(cutOptsMode==="split"&&splitTarget)delegateSplit(splitTarget.sid,splitTarget.index,opts); else delegateCuts(opts);
  });
  if(ctOn())setTimeout(pollTasks,2500);
  function renumberCuts(sid){const a=cutsByScene[sid];if(a)a.forEach((c,i)=>c.number=i+1);}
  async function splitCut(sid,index,opts){
    opts=opts||{};
    const arr=cutsByScene[sid]; if(!arr||!arr[index]){toast("컷을 찾을 수 없습니다.",true);return;}
    if(!(await lockAsk([arr[index]],"나눌까요")))return;
    const sc=scenes.find(s=>s.id===sid), c=arr[index];
    let req="아래 '대상 컷' 하나를 더 잘게 나눠서 여러 컷으로 만들어줘.";
    if(opts.count)req+=" 반드시 정확히 "+opts.count+"개의 컷으로 나눠라."; else req+=" 2~4개의 컷으로 자연스럽게 나눠라.";
    if(opts.dur)req+=" 각 컷의 duration(길이)은 약 "+opts.dur+"초 기준(±1~2초)으로 맞춰라.";
    req+=" 이 컷의 대사·지문·행동·사운드를 누락 없이 새 컷들에 시간 순서대로 재배분하고, 한 컷에는 가능한 한 대사가 하나만 오도록 분리하라(불가피하면 줄바꿈으로 구분).";
    const target={shot:c.shot,camera:c.camera,description:c.description,dialogue:c.dialogue,audio:c.audio,duration:c.duration};
    blurActiveEditable();
    showBusy("컷을 나누는 중입니다…");
    try{
      const o=await callClaude(
        "장면 제목: "+(sc?sc.title:"")+"\n로케이션: "+((sc&&sc.location)||"")+"\n등장인물: "+((sc&&sc.characters)||"")+(sc?sceneSetTxt(sc):"")+assetSheetBlock(sc)+
        "\n\n=== 대상 컷(C"+String(c.number).padStart(2,"0")+") ===\n"+JSON.stringify(target,null,1)+
        "\n\n"+req,
        cutSys()
      );
      const parts=parseArray(o).map((x,i)=>({number:0,shot:x.shot||"",camera:x.camera||"",
        description:x.description||"",dialogue:x.dialogue||"",audio:x.audio||"",
        prompt:x.prompt||x.pnote||"",duration:normSec(x.duration)}));
      if(parts.length){arr.splice(index,1,...parts);renumberCuts(sid);renderCuts();
        toast("C"+String(index+1).padStart(2,"0")+" 컷을 "+parts.length+"개로 나눴습니다.");}
      else {renderCuts();toast("나누기 결과가 없습니다.",true);}
    }catch(e){renderCuts();toast("컷 나누기 실패: "+e.message,true);}
    finally{ hideBusy(); }
  }
  function renderCuts(){
    blurActiveEditable(); tlSoon();
    renderTree();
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

    function scenarioSnippet(){
      const sc=scenes.find(s=>s.id===selectedSceneId); let s="";
      const scen=editor.value.trim();
      if(scen) s+="\n\n[현재 작업 중인 스토리]\n"+scen.slice(0,4000);
      if(sc){ s+="\n\n[선택된 장면] "+sc.title; if(sc.summary)s+=" — "+sc.summary; s+=sceneSetTxt(sc)+assetSheetBlock(sc); }
      else if(lookPromptText()) s+="\n\n[룩 가이드]\n"+lookPromptText();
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
    async function capture(targetKey){
      const el=targetKey==="scenario"?$("#p-scenario"):$("#p-scenes");
      if(!el||el.offsetParent===null){ toast("해당 패널이 화면에 없어요. 패널을 펼친 뒤 다시 시도하세요.",true); return; }
      capBtn.classList.add("on");
      try{
        const h2c=await shotLoadLib();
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
        const h2c=await shotLoadLib(); const S=1.5;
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

  /* ===== Drag-select → unified AI ===== */
  function currentSelection(e){
    const ae=document.activeElement;
    if(ae&&(ae.tagName==="TEXTAREA"||ae.classList.contains("scr"))&&ae.selectionStart!==ae.selectionEnd){
      const start=ae.selectionStart,end=ae.selectionEnd;
      return {text:ae.value.slice(start,end).trim(),where:"스토리",target:{kind:"textarea",start,end}};
    }
    const so=window.getSelection(); const sel=(so+"").trim();
    if(sel.length){
      let node=so.anchorNode, fieldEl=null;
      while(node&&node!==document.body){if(node.nodeType===1&&node.dataset&&node.dataset.field){fieldEl=node;break;}node=node.parentNode;}
      const cont=so.anchorNode?(so.anchorNode.nodeType===1?so.anchorNode:so.anchorNode.parentElement):e.target;
      const where=pScenes.contains(cont)?"장면":"본문";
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
  $("#sel-addscene").addEventListener("click",()=>{
    const sel=lastSel; if(!sel||!sel.target||sel.target.kind!=="textarea")return;
    // 장면은 바로 추가하고, 제목·요약 정리는 할 일 목록(기본) 또는 API로
    openRoute($("#sel-addscene"),"장면 추가 · 정리",{todo:()=>addSceneFromSel(sel,"todo"),api:()=>addSceneFromSel(sel,"api")});
  });
  const SCENEINFO_SYS='다음 JSON만 출력(코드펜스·여분 텍스트 금지): {"title":"슬러그라인 예 S#1. 장소 / 시간","summary":"한 문장 요약","description":"2문장 이내 핵심","characters":"등장인물 쉼표구분","location":"장소"}.';
  async function addSceneFromSel(sel,how){
    seltool.classList.remove("show");
    if(!sel||!sel.target||sel.target.kind!=="textarea")return;
    const span=editor.value.slice(sel.target.start,sel.target.end);
    if(!span.trim())return;
    if(active()&&active().sync){
      // 제목 줄 방식: 고른 글 앞에 새 제목 줄을 넣는다. 그 줄이 곧 새 장면.
      const v=editor.value, ls=v.lastIndexOf("\n",sel.target.start-1)+1;
      const nt=renumberScenesInText(v.slice(0,ls)+"S#0 새 장면\n"+v.slice(ls));
      setEditorText(nt,ls); syncActive(true); persistLocal();
      const bl=textBlocks(editor.value), k=bl.findIndex(b=>b.start===ls), ns=scenes[k];
      if(ns){ selectedSceneId=null; selectScene(ns.id,false); }
      toast("새 장면 제목 줄을 넣었어요. ‘새 장면’ 글자를 장소·시간으로 고쳐 쓰세요.");
      return;
    }
    const id=nid("s");
    const sceneObj={id,number:0,title:"S#0. (새 장면)",summary:"",description:span.trim().slice(0,140),
      characters:"",location:"",status:"준비",startText:span.slice(0,14),spanText:span};
    // 문서 순서에 맞춰 삽입
    let at=scenes.length;
    for(let k=0;k<scenes.length;k++){const p=posOf(scenes[k]);if(p>sel.target.start){at=k;break;}}
    scenes.splice(at,0,sceneObj); renumberScenes();
    renderScenes(); selectScene(id,false); toast(how==="api"?"장면을 추가했습니다. AI로 정리 중…":"장면을 추가했어요. 제목·요약 정리는 할 일 목록에 담아요.");
    requestAnimationFrame(()=>{const c=scenesBody.querySelector('.scene.card[data-id="'+id+'"]');if(c)c.scrollIntoView({block:"center",behavior:"smooth"});});
    if(how!=="api"){ persistLocal(); delegateSceneInfo(sceneObj,span); return; }
    try{
      const res=await callClaude("다음 스토리 구간을 한 장면으로 정리해줘:\n「"+span+"」",
        SCENEINFO_SYS);
      const o=parseObj(res);
      if(o.title)sceneObj.title=o.title; sceneObj.summary=o.summary||""; if(o.description)sceneObj.description=o.description;
      sceneObj.characters=o.characters||""; sceneObj.location=o.location||"";
      renderScenes(); updateHighlight();
    }catch(_){ }
  }


  // Esc는 열린 창(컷 편집·설정·확인·크게 보기·메뉴 등)만 닫는다. 인물·장소·휴지통·장면 목록 같은 "페이지"는 Esc로 나가지 않는다(돌아가기 버튼으로).
  document.addEventListener("keydown",e=>{if(e.key!=="Escape")return; const on=id=>{const el=$("#"+id);return !!(el&&el.classList.contains("show"));};if(on("confirm")){cfClose(false);return;}if(on("sbup")){closeSbUp();return;}if(on("lightbox")){closeLightbox();return;}if(cp&&!$("#routepop").classList.contains("show")){ if(!(e.target&&e.target.closest&&e.target.closest("#aipanel")))cpClose(); return;}if(on("settings")){closeSettings();return;}if(on("cutopts")){closeCutOpts();return;}});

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

  // 옆 목록(#fside)이 차지하는 폭. 화면들은 이만큼 오른쪽에서 시작한다
  function sideW(){ return 0; }   // 새 틀: 화면 자리는 css/frame.css가 정한다
  function vis(k){return !collapsed[k];}
  function present(k){return true;}
  function expandedVisible(){return FULL.filter(vis);}
  function gutterVisible(i){return present(FULL[i])&&present(FULL[i+1]);}
  function availWidth(){
    let g=0; gutters.forEach((gt,i)=>{if(gutterVisible(i))g+=8;});
    let c=0; FULL.forEach(k=>{if(collapsed[k])c+=foldW(k);});
    return Math.max(0, ws.clientWidth-12-g-c-sideW());
  }
  function normalize(){
    const E=expandedVisible(); if(!E.length)return;
    // 창이 좁아 최소 폭(220)으로도 다 안 들어가면 최소 폭을 낮춰서라도 칸이 화면 밖(오른쪽 패널 뒤)으로 밀리지 않게 한다.
    const MIN=Math.max(120,Math.min(220,Math.floor(availWidth()/E.length)));
    const avail=Math.max(E.length*MIN, availWidth());
    let sum=E.reduce((a,k)=>a+(widths[k]>0?widths[k]:1),0);
    E.forEach(k=>widths[k]=(widths[k]>0?widths[k]:1)/sum*avail);
    let deficit=0, flex=[];
    E.forEach(k=>{if(widths[k]<MIN){deficit+=MIN-widths[k];widths[k]=MIN;}else flex.push(k);});
    if(deficit>0&&flex.length){const fs=flex.reduce((a,k)=>a+widths[k],0);
      flex.forEach(k=>widths[k]=Math.max(MIN,widths[k]-deficit*(widths[k]/fs)));}
    clampMax();
  }
  // 시나리오 편집기와 장면 목록은 5:5. 처음 열 때와 패널을 접거나 펼 때 부른다(경계선을 직접 끌면 그 폭을 따른다).
  // treeW: 지킬 왼쪽 메뉴 폭. 메뉴를 뺀 나머지를 펼쳐진 칸끼리 똑같이 나눈다.
  function splitEven(treeW){
    normalize();
    const open=["scenario","scenes"].filter(vis); if(!open.length)return;
    if(!collapsed.tree&&treeW>0&&availWidth()-treeW>=open.length*MIN)widths.tree=treeW;
    const each=(availWidth()-(collapsed.tree?0:widths.tree))/open.length;
    open.forEach(k=>widths[k]=each);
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
    { const t0=$("#p-tree"), st=document.documentElement.style; if(t0)st.setProperty("--menur",Math.max(0,Math.round(t0.getBoundingClientRect().right)+8)+"px"); st.setProperty("--fsw",sideW()+"px"); }
    // 왼쪽 메뉴가 화면 맨 위까지 올라가므로, 위쪽 경로 표시 줄은 메뉴 오른쪽에서 시작
    const tr=$("#p-tree"), tb=$("#topbar");
    if(tr&&tb)tb.style.marginLeft=Math.max(6,Math.round(tr.getBoundingClientRect().right)+8)+"px";
    if($("#sw")&&$("#sw").classList.contains("show"))swReposition();
    if($("#planpage")&&$("#planpage").classList.contains("show"))ppReposition();
    if($("#castpage")&&$("#castpage").classList.contains("show"))cstReposition();
    if($("#locpage")&&$("#locpage").classList.contains("show"))locReposition();
    if($("#trashpage")&&$("#trashpage").classList.contains("show"))tpReposition();
    if($("#filepage")&&$("#filepage").classList.contains("show"))fpReposition();
    if($("#lookpage")&&$("#lookpage").classList.contains("show"))lkReposition();
    tlReposition(); navSync();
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
  let treeKeepW=0;
  function toggleFold(key){
    if(key==="tree")return;
    const expandedCount=ORDER.filter(k=>!collapsed[k]).length;
    if(!collapsed[key]&&expandedCount<=1){toast("최소 한 패널은 펼쳐져 있어야 합니다.",true);return;}
    if(!collapsed.tree)treeKeepW=widths.tree;   // 접기 전 메뉴 폭을 기억했다가 펼 때 되돌림
    collapsed[key]=!collapsed[key];
    if(collapsed[key]&&panelMap[key])panelMap[key].classList.remove("active-pane");
    splitEven(treeKeepW); applyLayout();
    if($("#sw").classList.contains("show"))swReposition();
    if($("#castpage").classList.contains("show"))cstReposition();
  }
  document.querySelectorAll(".fold[data-panel]").forEach(b=>b.addEventListener("click",e=>{e.stopPropagation();toggleFold(b.dataset.panel);}));
  ORDER.forEach(k=>panelMap[k].addEventListener("click",e=>{
    if(k!=="tree"&&collapsed[k]&&!e.target.closest(".fold"))toggleFold(k);}));
  /* 1차 메뉴(왼쪽 아이콘 줄) = 기획 · 라이브러리 · 휴지통, 아래에 홈 · 설정 · 화면 모드. 만드는 화면들은 위쪽 화살표 메뉴(renderFlow)에 있다. 옆 목록은 renderTree.
     1차를 누르면 옆 목록만 바뀌고 보던 화면은 그대로다(2026-12-22 사용자 결정). 화면은 2차 메뉴에서 고를 때 바뀐다. 2차가 닫혀 있으면 함께 열린다. */
  var railPick=null;   // 1차에서 고른 묶음 {pg, key: 그때 보던 화면}. 화면이 바뀌면 지워진다
  document.querySelectorAll("#tree-rail [data-rail]").forEach(b=>{
    b.addEventListener("mouseenter",()=>showTip(b,b.getAttribute("aria-label")));
    b.addEventListener("mouseleave",hideTip);
    b.addEventListener("click",()=>{ hideTip();
      const r=b.dataset.rail;
      if(r==="theme"){ if(window.EpiTheme)EpiTheme.set(EpiTheme.get()==="light"?"dark":"light"); return; }
      if(r==="home"){ goIndex(); return; }
      if(r==="settings"){ openSettings(); return; }
      if(r==="aichat"){ $("#ask-claude").click(); return; }   // API (고급)을 켰을 때만 보인다
      const k=menuKey(), at=railPick&&railPick.key===k?railPick.pg:railOf(k);
      railPick=at===r&&railPick?null:{pg:r,key:k};   // 다시 누르면 닫힌다
      renderTree();
    }); });
  // 지금 보는 2차 메뉴: plan·story·board·video / looks·char·loc·prop / files / trash / home(대시보드 = 작품을 열면 처음 나오는 화면)
  function menuKey(){
    if(!treeGo.hint&&g3&&g3.board)return "board";   // 콘티에서 연 3D Previz는 콘티의 일이다
    const s=treeGo.hint?treeGo.hint.sec:navKey().sec; if(s)return s;
    if(pgShown("castpage"))return aeCur?aeCur.kind:asTab;
    return ({planpage:"home",lookpage:"looks",filepage:"files",trashpage:"trash"})[["planpage","lookpage","filepage","trashpage"].find(pgShown)]||"";
  }
  function railOf(k){ return k==="idea"||k==="plan"?"idea":/^(char|loc|prop|looks)$/.test(k)?"asset":/^(home|files|trash)$/.test(k)?"work":"scenes"; }
  function goAssetMenu(k){ if(k==="home")openPlanPage(); else if(k==="looks")openLookPage(); else { asTab=k; aeCur=null; openCastPage("assets"); } renderTree(); }

  /* 한 패널을 조절하면 양쪽 그룹이 비율대로 함께 조절(유기적) */
  function snapshot(){const o={};expandedVisible().forEach(k=>o[k]=widths[k]);return o;}
  function resizeBoundary(gi,dx,base){
    const E=expandedVisible(); const j=E.indexOf(FULL[gi]);
    if(j<0||j>=E.length-1)return;
    const L=E.slice(0,j+1), R=E.slice(j+1);
    const sumL=L.reduce((a,k)=>a+base[k],0), sumR=R.reduce((a,k)=>a+base[k],0);
    if(sumL<=0||sumR<=0)return;
    const maxPos=Math.max(0,sumR-R.length*MIN), maxNeg=Math.max(0,sumL-L.length*MIN);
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

  /* ===== 시작할 때 클라우드 새 내용을 뒤에서 받는 동안 =====
     작품 목록을 먼저 보여 주고, 받기가 끝나면 받은 내용으로 화면을 다시 그린다.
     받는 동안(보통 1~3초)은 화면 조작을 잠깐 막는다: 받은 내용과 화면에 띄운 옛 내용이 섞여 저장되지 않게. */
  let bootInitDone=false, bootDoc=null;   // bootDoc: 새로고침 전에 보던 화(저장이 아직 안 끝났어도 그 화로 연다)
  function cloudBootBusy(on){ document.documentElement.classList.toggle("cloud-pulling",!!on); }
  if(window.Cloud&&Cloud.startupBusy){ cloudBootBusy(true); setTimeout(()=>cloudBootBusy(false),20000); }
  if(window.Cloud&&Cloud.onStatus) Cloud.onStatus(st=>{
    if(!st||st.state!=="startupDone")return;
    try{
      if(st.late&&bootInitDone&&st.keys&&st.keys.length){
        if(st.keys.indexOf(PIDX_KEY)>=0||st.keys.indexOf(PDATA_PREFIX+curProjectId)>=0){
          const d=readProjectData(curProjectId);
          if(d){ applyProjectData(d); lastSavedStr=""; }
          else initProjects();
          refreshProjectUI();
        }
        renderIndex();
      }
    }catch(e){ console.warn("[EPICREW] 받은 내용 다시 그리기 실패",e); }
    cloudBootBusy(false);
  });

  /* ===== Init ===== */
  requestAnimationFrame(()=>{
    const avail=availWidth();
    widths.tree=Math.min(300,Math.max(260,avail*0.24)); widths.scenario=widths.scenes=(avail-widths.tree)/2;   // 1차 메뉴 52 + 2차 메뉴
    // 첫 스토리 생성 (저장된 작업이 있으면 복원)
    initProjects();
    if(bootDoc&&bootDoc.p===curProjectId&&scenarios.some(s=>s.id===bootDoc.id))activeId=bootDoc.id;
    treeOpen.add("grp-scn"); treeOpen.add(activeId);
    // 예전 버전이 넣어 두던 샘플 데이터를 한 번 정리한다 (사용자가 만든 내용은 건드리지 않음)
    cleanSampleData();
    splitEven(); renderTree(); applyLayout(); loadActiveIntoUI(); applyEdStyle(); updateHighlight();
    renderIndex();
    bootInitDone=true; renderTree(); storyAt(sceneAt());   // 새로고침 전에 보던 장면
    setInterval(persistLocal, 4000);
    window.addEventListener("beforeunload", persistLocal);
    document.addEventListener("visibilitychange",()=>{ if(document.hidden) persistLocal(); });
  });

  /* ===== Index (My Epics / Recent Project) ===== */
  /* 홈 화면: 예전의 가짜 샘플 프로젝트 카드는 모두 없애고, 실제로 작업 중인 프로젝트만 보여준다. */
  const PROJ_GRAD="linear-gradient(135deg,#3a4654 0%,#10151b 72%)";
  // 예전 버전에 들어 있던 샘플 제목·로그라인 (이미 저장된 데이터에서 찾아 지우는 용도)
  const OLD_SAMPLE_TITLES=["1999, 신애에게","여름의 끝, Summer's End","고양이의 방 (Room No.7)","심연 : DEEP DIVE","안개의 정원 : ELARIA","모래시계 : Hourglass","Rosewood, 붉은 외투","파랑, Blue Hour","유리 정원 GLASS","자정의 라디오","소년, 바다, 카메라","차가운 별 Polaris","겨울 소나타 : Frostlight","붉은 등대, Lighthouse","터널 너머의 너, Beyond","이름 없는 도시 NEON","먼지의 왕국 : DUST","복도 끝의 방","여섯 번째 계절"];
  const OLD_SAMPLE_LOGLINE="1999년 여름 새벽 바다, 필름 카메라를 든 소년이 하얀 원피스의 소녀를 마주치고 차마 셔터를 누르지 못한 채 첫 마음을 품는다.";
  const SAMPLE_CLEAN_KEY="epicrew_sampleCleanup.v1";
  function cleanSampleData(){
    if(Store.getItem(SAMPLE_CLEAN_KEY))return;
    trash=(trash||[]).filter(t=>!(t&&(t.docId==="demo-x"||/^\[샘플\]/.test(t.label||""))));
    scenarios.forEach(s=>(s.scenes||[]).forEach(sc=>{ if(Array.isArray(sc.gallery)) sc.gallery=sc.gallery.filter(g=>!(g&&g.sample)); }));
    if(OLD_SAMPLE_TITLES.includes(projectTitle)) projectTitle="";
    if((projectMeta.logline||"").trim()===OLD_SAMPLE_LOGLINE) projectMeta.logline="";
    const tt=ttStore(); let ttChanged=false;
    OLD_SAMPLE_TITLES.forEach(t=>{ if(tt[t]){ delete tt[t]; ttChanged=true; } });
    if(ttChanged) ttSaveStore(tt);
    persistLocal();
    Store.setItem(SAMPLE_CLEAN_KEY, new Date().toISOString());
  }
  function hasProject(){
    if((projectTitle||"").trim())return true;
    if(scenarios.some(s=>(s.text||"").trim()||(s.scenes||[]).length))return true;
    if(projectCast.chars.length||projectLocs.locs.length)return true;
    return !!((projectMeta.logline||"").trim()||projectMeta.keyImage||projectMeta.poster);
  }
  // 홈 카드(포스터)에 쓸 그림을 찾는다: 포스터 → 대표 이미지 → 컷 그림(스틸 → 콘티) → 장면 갤러리 순
  function keyImageOf(d){
    if(!d)return null;
    const pm=d.projectMeta||{};
    if(pm.poster)return{url:pm.poster,poster:true};
    if(pm.keyImage)return{url:pm.keyImage};
    for(const stage of ["image","storyboard"]){
      for(const s of (d.scenarios||[])){ const cb=s.cutsByScene||{};
        for(const scn of (s.scenes||[])){ for(const c of (cb[scn.id]||[])){
          const p=c.pipe; if(p&&p[stage]){const v=repVer(p[stage]); if(v&&v.svg)return{svg:v.svg};}
        }}}
    }
    for(const s of (d.scenarios||[])){ for(const scn of (s.scenes||[])){ const g=(scn.gallery||[]).find(it=>!it.sample&&it.svg); if(g)return{svg:g.svg}; }}
    return null;
  }
  function relTime(ms){
    if(!ms)return "";
    const m=Math.floor((Date.now()-ms)/60000);
    if(m<1)return "방금 전"; if(m<60)return m+"분 전";
    const h=Math.floor(m/60); if(h<24)return h+"시간 전";
    const d=Math.floor(h/24); if(d<30)return d+"일 전";
    return new Date(ms).toLocaleDateString("ko-KR");
  }
  function renderIndex(){
    persistLocal();
    const store=ttStore();
    const idx=loadIdx()||{items:[]};
    const items=idx.items.filter(x=>!x.empty||x.id===curProjectId&&hasProject()).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
    let h='<div class="rp-section"><div class="rp-h">내 프로젝트'+(items.length?' <span class="rp-count">'+items.length+'</span>':'')+'</div><div class="rp-grid">';
    h+='<div class="rp-newcard" id="idx-new">'+
         '<div class="rp-newthumb"><span class="rp-newplus">+</span></div>'+
         '<div class="rp-meta"><div class="rp-metaline"><div class="rp-title">새 작품 만들기 →</div></div><div class="rp-sub" style="margin-top:2px">아이디어로 바로 시작하기</div></div>'+
       '</div>';
    const thumbs={};
    items.forEach((it,i)=>{
      const title=(it.title||"").trim()||"제목 없는 작품";
      const ki=keyImageOf(it.id===curProjectId?{scenarios,projectMeta}:readProjectData(it.id));
      thumbs[it.id]=ki;
      const kiHTML=ki?(ki.url?'<img class="rp-img" src="'+esc(ki.url)+'" alt="">':'<div class="rp-img rp-svgimg">'+String(ki.svg).replace(/<svg\b([^>]*?)\s*preserveAspectRatio="[^"]*"/,"<svg$1").replace(/<svg\b/,'<svg preserveAspectRatio="xMidYMid slice"')+'</div>'):'';
      // 포스터가 아닌 그림(컷 그림 등)이거나 그림이 없으면, 포스터처럼 작품 제목을 얹어 보여 준다
      const autoTitle=(!ki||!ki.poster)&&!(store[it.id]&&store[it.id].text)?'<div class="rp-postitle'+(ki?'':' noimg')+'">'+esc(title)+'</div>':'';
      h+='<div class="rp-card'+(i===0?" first":"")+'" data-pid="'+esc(it.id)+'">'+
         '<div class="rp-thumb'+(ki&&ki.poster?' is-poster':'')+'" style="background:'+PROJ_GRAD+'">'+kiHTML+autoTitle+
           ttOverlayHTML(store[it.id])+
           '<button class="rp-ttedit" data-ttedit title="썸네일 제목 편집"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg></button>'+
           '<div class="rp-ov"><div class="rp-ov-title">'+esc(title)+'</div>'+
             (it.logline?'<div class="rp-ov-logline">'+esc(it.logline)+'</div>':'')+
             '<div class="rp-ov-tags">'+(it.genre?'<span class="rp-ov-tag">'+esc(it.genre)+'</span>':'')+'</div>'+
           '</div>'+
         '</div>'+
         '<div class="rp-meta"><div class="rp-metaline"><div class="rp-title rp-title-link">'+esc(title)+'</div>'+
           '<div class="rp-right"><div class="rp-date">'+esc(relTime(it.updatedAt))+'</div><button class="rp-more" data-projinfo title="작품 정보 수정 · 삭제"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg></button></div></div></div>'+
         '</div>';
    });
    h+='</div>';
    h+='</div>';
    $("#idx-sections").innerHTML=h;
    { const nb=$("#idx-new"); if(nb)nb.addEventListener("click",()=>{ neIdeaPrefill=null; openNewEpic(); }); }
    $("#idx-sections").querySelectorAll(".rp-card[data-pid]").forEach(card=>{
      const id=card.dataset.pid, ki=thumbs[id];
      const ttb=card.querySelector("[data-ttedit]"); if(ttb)ttb.addEventListener("click",e=>{e.stopPropagation();openThumbTitle({t:id,g:PROJ_GRAD},(ki&&ki.url)||null);});
      const open=e=>{e.stopPropagation();navLoad(()=>{ switchProject(id); flowOpen(); });};
      card.querySelector(".rp-title").addEventListener("click",open);
      const thumbEl=card.querySelector(".rp-thumb"); thumbEl.style.cursor="pointer"; thumbEl.addEventListener("click",open);
      card.querySelector("[data-projinfo]").addEventListener("click",e=>{e.stopPropagation(); switchProject(id); openProjectInfo();});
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
    // 홈 입력창: 쓴 한 줄을 '한 줄 이야기'로 넣고 새 작품 창을 연다(API 없이 시작).
    function fromHome(){ const t=(homeTa&&homeTa.value||"").trim(); if(!t)return; homeTa.value=""; homeTa.style.height=""; neIdeaPrefill={title:"",logline:t}; openNewEpic(); }
    if(homeSend) homeSend.addEventListener("click",fromHome);
    if(homeTa){
      homeTa.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();fromHome();}});
      homeTa.addEventListener("input",()=>{homeTa.style.height="auto";homeTa.style.height=Math.min(200,homeTa.scrollHeight)+"px";});
    }
    if(popClose) popClose.addEventListener("click",()=>{ if(pop)pop.classList.remove("show"); });
    if(pop) pop.addEventListener("mousedown",e=>{ if(e.target===pop)pop.classList.remove("show"); });
    render();
  })();
  let newEpicType=null, newEpicLabel="", newEpicPlan=null, newEpicFormat="";
  const NE_FORMATS={movie:["film_short","film_feature"],series:["drama_short","drama_long"],animation:["anim_short","anim_long"],webtoon:["webtoon"],ad:["ad"]};
  function neRenderFormats(){
    const box=$("#ne-formats"), wrap=$("#ne-format-wrap"); if(!box)return;
    const list=NE_FORMATS[newEpicType]||[];
    if(wrap)wrap.hidden=list.length<2;
    box.innerHTML=list.map(k=>'<button type="button" class="ne-fmt'+(k===newEpicFormat?" on":"")+'" data-fmt="'+k+'"><b>'+esc(FORMATS[k].label.split(" · ").pop())+'</b><small>'+esc(FORMATS[k].desc||FORMATS[k].tree)+'</small></button>').join("");
  }
  function neSetFormat(k){
    newEpicFormat=k; neRenderFormats();
    const a=(FORMATS[k]&&FORMATS[k].aspect)||"", sel=$("#ne-spec"); if(!sel)return;
    const want=a.startsWith("2.39")?"2.39:1":(a.startsWith("9:16")||k==="webtoon")?"9:16":"16:9";
    const i=[...sel.options].findIndex(o=>o.value.startsWith(want)); if(i>=0)sel.selectedIndex=i;
  }
  // 새 작품 창(한 화면): 유형 → 길이 → 제목 → 한 줄 이야기 → 화면비
  function neSetType(type){
    const b=document.querySelector('#ne-types .ne-type[data-type="'+type+'"]'); if(!b)return;
    newEpicType=type; newEpicLabel=b.dataset.label||b.textContent.trim();
    document.querySelectorAll("#ne-types .ne-type").forEach(x=>x.classList.toggle("on",x===b));
    neSetFormat((NE_FORMATS[newEpicType]||[])[0]||"");
  }
  function openNewEpic(){
    const p=$("#ideapop"); if(p)p.classList.remove("show");
    const pf=neIdeaPrefill;
    $("#ne-name").value=(pf&&pf.title)?pf.title:"";
    $("#ne-logline").value=(pf&&pf.logline)?pf.logline:"";
    const dr=$("#ne-draftapi"); if(dr)dr.checked=false;
    neSetType("movie");
    $("#newepic").classList.add("show");
    setTimeout(()=>$("#ne-name").focus(),30);
  }
  function closeNewEpic(){ $("#newepic").classList.remove("show"); }
  async function neStart(){
    const name=($("#ne-name").value||"").trim();
    if(!name){ toast("작품명을 입력하세요.",true); $("#ne-name").focus(); return; }
    newEpicPlan={
      type:newEpicType, typeLabel:newEpicLabel, title:name,
      logline:($("#ne-logline").value||"").trim(),
      spec:$("#ne-spec").value
    };
    const transcript=neIdeaPrefill&&neIdeaPrefill.transcript;
    const autoSplit=true, draftApi=advOn()&&$("#ne-draftapi").checked;
    neIdeaPrefill=null;
    closeNewEpic(); newProject();
    { const sp=String(newEpicPlan.spec||"").split(" · ");
      if(sp[0])projectMeta.aspect=sp[0]; if(sp[1])projectMeta.resolution=sp[1];
      setProjectFormat(newEpicFormat); persistLocal(); }
    enterWorkspace(name);
    renderTree();
    if(newEpicPlan.logline&&!draftApi){ delegateDraft(newEpicPlan, transcript, autoSplit); return; }
    if(newEpicPlan.logline){
      await seedScenarioDraft(newEpicPlan, transcript);
      if(autoSplit && editor.value.trim()){ await analyzeScenes(); }
    }
    else openMp("idea");   // 새 작품은 빈 아이디어 보드에서 시작
  }
  const DRAFT_SYS="너는 한국어 스토리 작가다. 주어진 기획 정보를 바탕으로 사용자가 '이어서 쓸 수 있는' 시작 초안을 작성하라.\n"+
    "구성: 1) 첫 줄에 로그라인 한 문장, 2) 빈 줄 뒤 3~5문장 시놉시스, 3) 빈 줄 뒤 도입부 주요 장면 3개를 'S#1 장소 - 시간(낮/밤)' 형식 헤딩과 간결한 지문·짧은 대사로.\n"+
    "장면 번호는 S#1, S#2, S#3 순서. 전체를 과하게 길게 쓰지 말고 출발점 수준으로. 머리말·해설·코드블록 없이 스토리 본문만 출력하라.";
  function draftInput(plan,transcript){
    let u="작품명: "+plan.title+"\n유형: "+(plan.typeLabel||"")+"\n로그라인: "+plan.logline+"\n제작 규격: "+(plan.spec||"");
    if(transcript) u+="\n\n[기획 대화 내용]\n"+transcript;
    return u;
  }
  async function seedScenarioDraft(plan, transcript){
    const a=active(); if(!a) return;
    editor.value="스토리 초안을 작성하는 중입니다…\n로그라인과 기획 대화를 바탕으로 출발점을 만들고 있어요.";
    editor.disabled=true; editor.scrollTop=0; updateHighlight();
    try{
      const draft=await callClaude(draftInput(plan,transcript), DRAFT_SYS);
      editor.value=(draft||"").trim();
      toast("로그라인을 바탕으로 스토리 초안을 채웠어요. 이어서 다듬어 보세요.");
    }catch(e){
      editor.value=""; toast("초안 생성에 실패했어요: "+e.message, true);
    }
    editor.disabled=false;
    a.text=editor.value; editor.scrollTop=0;
    updateHighlight();
  }
  (function(){
    const ne=$("#newepic"); if(!ne)return;
    $("#ne-close").addEventListener("click",closeNewEpic);
    ne.addEventListener("click",e=>{ if(e.target===ne)closeNewEpic(); });
    document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&ne.classList.contains("show"))closeNewEpic(); });
    { const tb=$("#ne-types"); if(tb)tb.addEventListener("click",e=>{ const b=e.target.closest("[data-type]"); if(b)neSetType(b.dataset.type); }); }
    { const fb=$("#ne-formats"); if(fb)fb.addEventListener("click",e=>{ const b=e.target.closest("[data-fmt]"); if(b)neSetFormat(b.dataset.fmt); }); }
    $("#ne-start").addEventListener("click",neStart);
    $("#ne-name").addEventListener("keydown",e=>{ if(e.key==="Enter"){e.preventDefault();neStart();} });
  })();
  function enterWorkspace(title){
    mpClose();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
    if(title){projectTitle=title;}
    $("#index").classList.add("hidden");
    setTopTitle();
    renderTree();
    requestAnimationFrame(()=>{normalize();applyLayout();});
  }
  function goIndex(){railPick=null; mpClose(); if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage(); $("#index").classList.remove("hidden"); if(typeof closePlanPage==="function")closePlanPage(); persistLocal(); renderIndex();}
  function navLoad(cb,delay){
    const el=$("#navload");
    if(!el){cb();return;}
    el.classList.add("show");
    setTimeout(()=>{
      try{cb();}finally{ setTimeout(()=>el.classList.remove("show"),90); }
    }, delay||700);
  }
  /* ===== 프로젝트 기획 페이지 ===== */
  let ppCharTarget=null;
  function ppResizeImage(file,maxW,quality,cb){
    const r=new FileReader();
    r.onload=()=>{ const im=new Image();
      im.onload=()=>{ let w=im.width||maxW,h=im.height||maxW; if(w>maxW){h=Math.round(h*maxW/w);w=maxW;}
        let out; try{const cv=document.createElement("canvas");cv.width=w;cv.height=h;cv.getContext("2d").drawImage(im,0,0,w,h);out=cv.toDataURL("image/jpeg",quality);}catch(_){out=r.result;} cb(out); };
      im.onerror=()=>cb(r.result); im.src=r.result; };
    r.readAsDataURL(file);
  }
  function ppGrowLogline(){const el=$("#pp-logline"); if(el){el.style.height="auto"; el.style.height=el.scrollHeight+"px";}}
  function ppEyebrow(){
    const eb=$("#pp-eyebrow"); if(!eb)return; let h="";
    if(fmtKey())h+='<span class="pp-chip">'+esc(fmt().label)+'</span>';
    if(projectMeta.genre)h+='<span class="pp-chip accent">'+esc(projectMeta.genre)+'</span>';
    if(projectMeta.runtime)h+='<span class="pp-chip">⏱ '+esc(projectMeta.runtime)+'</span>';
    if(projectMeta.aspect)h+='<span class="pp-chip">'+esc(projectMeta.aspect)+'</span>';
    const due=dashPlan("dueDate"); if(due){ const p=due.split("-").map(Number), n=new Date(), left=Math.round((Date.UTC(p[0],p[1]-1,p[2])-Date.UTC(n.getFullYear(),n.getMonth(),n.getDate()))/864e5);
      if(!isNaN(left))h+='<span class="pp-chip">목표 '+(p[0]!==n.getFullYear()?p[0]+'년 ':'')+p[1]+'월 '+p[2]+'일 · '+(left>0?left+'일 남음':left<0?-left+'일 지남':'오늘')+'</span>'; }
    eb.innerHTML=h;
  }
  function renderPlanPage(){
    const set=(id,v)=>{const el=$(id); if(el&&document.activeElement!==el)el.value=v||"";};
    set("#pp-title-in",projectTitle); set("#pp-logline",projectMeta.logline);
    set("#pp-genre",projectMeta.genre); set("#pp-runtime",projectMeta.runtime);
    fillAspectSelect($("#pp-aspect")); set("#pp-res",projectMeta.resolution);
    renderPlanLook();
    { const pf=$("#pp-format"); if(pf&&document.activeElement!==pf){ pf.innerHTML=formatOptionsHTML(fmtKey()); } const tr=$("#pp-format-tree"); if(tr)tr.textContent=fmtKey()?FORMATS[fmtKey()].tree:"유형을 고르면 구조가 맞춰져요"; }
    renderPlanAssets();
    document.querySelectorAll(".pp-container .pp-scope").forEach(e=>e.textContent=fmt().unit==="화"?"시리즈":"작품");
    ppGrowLogline();
    ppEyebrow();
    renderDash();
    renderCast();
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
      ppCharTarget=b.dataset.char; pickFiles($("#pp-char-file"));
    }));
  }
  /* ===== 산출물 · 스킬 작업 (UI 스캐폴딩) ===== */
  function ensureDeliverables(){ if(!Array.isArray(projectMeta.deliverables))projectMeta.deliverables=[]; return projectMeta.deliverables; }
  function frameDataURI(svg){ const m=/^\s*<img\b[^>]*\ssrc="([^"]+)"/.exec(String(svg||"")); if(m)return m[1]; return "data:image/svg+xml;utf8,"+encodeURIComponent(svg); }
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
      const fr=repVer(p.image)||repVer(p.storyboard)||null;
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
    openSkillJob("콘티 덱 만드는 중…","장면의 컷 프레임을 모아 덱으로 구성하고 있어요.");
    await runJobSteps(["컷 정보 수집","컷 프레임 정렬","레이아웃 조립","덱 렌더링"]);
    const svg=buildStoryboardSheet(sc,cuts);
    const d={id:"dl"+Date.now().toString(36), type:"storyboard", title:"콘티 · "+stripSlug(sc.title), sceneTitle:sc.title, ts:Date.now(), svg};
    ensureDeliverables().unshift(d); persistLocal();
    const pv=$("#sj-preview"); pv.innerHTML=svg; pv.hidden=false; pv.onclick=()=>openLightbox(svg);
    $("#sj-foot").hidden=false;
    renderDeliverables();
  }
  function renderDeliverables(){
    const box=$("#pp-deliv"); if(!box)return;
    const list=ensureDeliverables();
    box.closest(".pp-section").hidden=!list.length;
    if(!list.length){box.innerHTML="";return;}
    let h="";
    list.forEach(d=>{ const dt=new Date(d.ts); const ds=(dt.getMonth()+1)+"/"+dt.getDate();
      h+='<div class="pp-deliv-card" data-did="'+d.id+'">'+
        '<div class="pp-deliv-thumb">'+(d.svg||"")+'</div>'+
        '<div class="pp-deliv-meta"><div class="pp-deliv-title">'+esc(d.title)+'</div>'+
          '<div class="pp-deliv-sub">'+(d.type==="storyboard"?"콘티 덱":esc(d.type))+' · '+ds+'</div>'+
          '<button class="pp-deliv-del" data-ddel="'+d.id+'" title="삭제">✕</button></div>'+
      '</div>';
    });
    box.innerHTML=h;
    box.querySelectorAll(".pp-deliv-card").forEach(card=>{
      const id=card.dataset.did;
      card.addEventListener("click",()=>{const d=(projectMeta.deliverables||[]).find(x=>x.id===id); if(d)openLightbox(d.svg);});
      const del=card.querySelector("[data-ddel]");
      if(del)del.addEventListener("click",async e=>{e.stopPropagation();
        if(!(await confirmDialog("이 파일을 삭제할까요?")))return;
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
    pp.style.left=Math.max(0,sideW()+Math.round(tree.getBoundingClientRect().right))+"px";
  }
  // 넓은 화면은 떠 있는 대시보드 창(#dash, dashShow), 좁은 화면은 예전 큰 화면
  function openPlanPage(){
    if(innerWidth>900){ if(!$("#index").classList.contains("hidden"))enterWorkspace(); dashShow(true); return; }
    $("#planpage .pp-panel").append($(".pp-container"));
    mpClose();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
    if($("#sw").classList.contains("show"))closeSceneWorkspace();
    $("#index").classList.add("hidden");
    $("#planpage").classList.add("show");
    setTopTitle(); renderTree();
    renderPlanPage();
    requestAnimationFrame(()=>{normalize();applyLayout();ppReposition();ppGrowLogline();});
  }
  function closePlanPage(){$("#planpage").classList.remove("show"); $("#planpage").style.left=""; setTopTitle();}
  { const rz=$("#pp-resize");
    if(rz)rz.addEventListener("mousedown",e=>{
      e.preventDefault();
      const startX=e.clientX, base=widths.tree, maxW=Math.max(MIN, availWidth()-260);
      const move=ev=>{ let w=base+(ev.clientX-startX); w=Math.max(MIN,Math.min(maxW,w)); widths.tree=w; applyLayout(); };
      const up=()=>{ document.removeEventListener("mousemove",move); document.removeEventListener("mouseup",up);
        document.body.style.cursor=""; document.body.style.userSelect=""; };
      document.body.style.cursor="col-resize"; document.body.style.userSelect="none";
      document.addEventListener("mousemove",move); document.addEventListener("mouseup",up);
    });
    const cf=$("#pp-char-file");
    if(cf)cf.addEventListener("change",()=>{ const f=cf.files&&cf.files[0]; if(!f||!ppCharTarget){cf.value="";return;}
      if(f.size>15*1024*1024){toast("이미지가 너무 큽니다 (최대 15MB).",true);cf.value="";return;}
      const name=ppCharTarget;
      ppResizeImage(f,400,0.82,out=>{ if(!projectMeta.charPhotos)projectMeta.charPhotos={}; projectMeta.charPhotos[name]=out; persistLocal(); renderCast(); toast(name+" 프로필 사진을 등록했습니다."); });
      cf.value="";
    });
    const bind=(id,fn)=>{const el=$(id); if(el)el.addEventListener("input",e=>{fn(e.target.value); persistLocal();});};
    bind("#pp-title-in",v=>{projectTitle=v.trim()||"제목 없음"; setTopTitle(); renderFlow();});
    bind("#pp-logline",v=>{projectMeta.logline=v; ppGrowLogline();});
    bind("#pp-genre",v=>{projectMeta.genre=v; ppEyebrow();});
    bind("#pp-runtime",v=>{projectMeta.runtime=v; ppEyebrow();});
    { const pa=$("#pp-aspect"); if(pa)pa.addEventListener("change",()=>{ projectMeta.aspect=pa.value; ppEyebrow(); persistLocal(); afterFormatChange(); toast("화면비: "+pa.value+" — 앞으로 만드는 프레임에 적용돼요."); }); }
    bind("#pp-res",v=>{projectMeta.resolution=v;});
    { const pf=$("#pp-format"); if(pf)pf.addEventListener("change",()=>{ setProjectFormat(pf.value); persistLocal(); afterFormatChange(); toast(fmtKey()?("작품 유형: "+fmt().label):"작품 유형을 비웠습니다."); }); }
    $(".pp-container").addEventListener("click",dashClick);
  }
  // 기획 화면: 시리즈 공용 어셋(인물·장소) 한눈에 보기 + 각 인물이 등장하는 에피소드
  function dashDocs(){ return scenarios.filter(d=>(d.text||"").trim()||(d.scenes||[]).length); }
  function renderPlanAssets(){
    const el=$("#pp-assets"); if(!el)return;
    const eps=match=>dashDocs().length>1&&fmt().unit?scenarios.filter(d=>(d.scenes||[]).some(match)).map(d=>unitNoLabel(epNo(d))).join(" · "):"";
    const card=(x,sub)=>{ const tag=x.img||x.svg?"button":"div";   // 그림이 있으면 눌러서 크게 보기
      return '<'+tag+' class="db-card"'+(tag==="button"?' data-dbzoom="1" title="크게 보기"':'')+'><span class="db-pic">'+(x.img?'<img loading="lazy" src="'+x.img+'" alt="">':(x.svg||'<i>그림 없음</i>'))+'</span>'+
        '<span class="db-t">'+esc(x.name||"이름 없음")+'</span>'+(sub?'<span class="db-s">'+esc(sub)+'</span>':'')+'</'+tag+'>'; };
    const sec=(kind,list,match)=>'<div class="db-h">'+asWord(kind)+' <span>'+list.length+'</span></div><div class="db-grid">'+
      (list.map(x=>card(x,eps(sc=>match(sceneAssets(sc),x)))).join("")||'<div class="db-none">아직 없어요.</div>')+'</div>';
    dashPut(el,sec("char",projectCast.chars,(a,x)=>a.chars.includes(x))+sec("loc",projectLocs.locs,(a,x)=>a.loc===x));
  }
  /* ===== 대시보드 (2026-12-23 사용자 요청) =====
     작품 요약(개수·예상 길이) | 크레딧 → 장면별 진행 → 인물·장소·룩.
     "최근 작업한 장면"과 "진행 상황" 칸은 사용자 요청으로 뺐다(같은 날).
     보기만 하는 화면이다: 다른 화면으로 가는 링크는 두지 않는다(같은 날 사용자 결정). 누를 수 있는 것은 작품 정보, 화 고르기, 인물·장소 그림 크게 보기뿐.
     숫자는 저장하지 않고 열 때마다 작품 내용에서 센다. 꺼 둔 컷(c.off)은 세지 않는다. */
  var dashDoc="", dashSig="";
  function dashPut(el,h){ if(el.dashH!==h)el.innerHTML=el.dashH=h; }   // 창을 열어 둔 채 다른 화면을 고쳐도 그림이 깜빡이지 않게
  function dashScene(d,sc){
    const all=(d.id===activeId?cutsByScene:d.cutsByScene||{})[sc.id]||[], cuts=all.filter(c=>!c.off), done=new Set();
    ((sc.vg&&sc.vg.nodes)||[]).forEach(n=>{ const v=(n.vids||[]).length?vgCur(n):null; if(v)(v.cuts||n.cuts||[]).forEach(k=>done.add(k)); });
    return {d,sc,cuts:cuts.length,pic:cuts.filter(tlPic).length,vid:cuts.filter(c=>c.cid&&done.has(c.cid)||(c.vids||[]).length).length,
      sec:cuts.reduce((n,c)=>n+vdDur(c),0),guess:cuts.filter(c=>!normSec(c.duration)).length,img:tlShow(cuts.find(tlPic)||cuts.find(tlShow))};
  }
  function dashSecTxt(n){ n=Math.round(n); const h=Math.floor(n/3600), m=Math.floor(n%3600/60), s=n%60; return [h?h+"시간":"",m?m+"분":"",s&&!h||!n?s+"초":""].filter(Boolean).join(" "); }
  function dashTaskSig(){ return ctasks.map(t=>t.id+t.status).join(); }
  function dashTasksChanged(){ if(dashShown()&&dashSig!==dashTaskSig())renderPlanPage(); }
  function dashPic(svg){ return svg?'<img loading="lazy" draggable="false" src="'+frameDataURI(svg)+'" alt="">':'<i>그림 없음</i>'; }
  /* 크레딧: Claude가 그림·영상을 만들며 쓴 Higgsfield 크레딧. Claude가 tools/epicrew_cloud.py로 클라우드 __credits.<작품 id>.<묶음> 에 적고,
     앱은 읽기만 한다("__" 키는 자동 동기화 대상이 아니라 작품 저장과 부딪히지 않는다). 줄 = {id,n,kind:"image"|"video"|"audio",ts,docId?,sceneId?,approx?} */
  const dashCr={};   // 작품 id → {at, rows}. 다시 그릴 때 깜빡이지 않게 기억해 둔다
  function dashCredits(){
    const pid=curProjectId, c=dashCr[pid]||(dashCr[pid]={at:0,rows:[]});
    if(ctOn()&&Date.now()-c.at>20000){ c.at=Date.now();
      Cloud.kvList("__credits."+pid+".").then(list=>{ const by={}, was=JSON.stringify(c.rows);
        list.forEach(r=>{ try{ JSON.parse(r.value).forEach(x=>{ if(x&&x.id&&x.n>0)by[x.id]=x; }); }catch(_){} });   // 같은 생성은 한 번만 센다
        c.rows=Object.values(by); if(pid===curProjectId&&dashShown()&&JSON.stringify(c.rows)!==was)renderDash(); }).catch(()=>{}); }
    return c.rows;
  }
  // 기획의 "크레딧 예산과 목표 날짜" 값. 기획에서 항목을 빼 두었으면(planShow.budget=false) 없는 것으로 본다
  function dashPlan(k){ return (projectMeta.planShow||{}).budget===false?"":String(projectMeta[k]||""); }
  function dashNum(n){ return (Math.round(n*10)/10).toLocaleString("ko-KR"); }
  function dashCreditHTML(rows,budget){
    const all=rows.reduce((n,x)=>n+x.n,0), day=ts=>{ const d=new Date(ts); return (d.getMonth()+1)+"월 "+d.getDate()+"일"; };
    const bar=(k,l)=>{ const n=rows.reduce((n,x)=>n+(x.kind===k?x.n:0),0);
      return n?'<div class="db-bar"><span class="k">'+l+'</span><span class="v">'+dashNum(n)+'</span><span class="trk"><i style="width:'+n/all*100+'%"></i></span></div>':''; };
    const old=rows.filter(x=>x.approx).map(x=>x.ts);
    const note=(rows.length?day(Math.min(...rows.map(x=>x.ts)))+"부터 Higgsfield에서 쓴 크레딧이에요.":"")+(old.length?" "+day(Math.max(...old))+"까지는 기록을 보고 나눈 대략의 숫자예요.":"");
    return '<div class="db-stat"'+(note?' title="'+fpA(note)+'"':'')+'><b>'+dashNum(all)+(budget?' <em>/ '+dashNum(budget)+'</em>':'')+'</b><span>'+
      (!budget?'쓴 크레딧'+(old.length?' (대략)':''):all>budget?'크레딧 · '+dashNum(all-budget)+' 넘음':'크레딧 · '+dashNum(budget-all)+' 남음')+'</span></div>'+
      bar("image","그림")+bar("video","영상")+bar("audio","소리");
  }
  function renderDash(){
    dashSig=dashTaskSig();
    const docs=dashDocs(), cw=cutWord(), noVid=!!fmt().noVideo;
    const rows=[].concat(...docs.map(d=>(d.id===activeId?scenes:d.scenes||[]).map(sc=>dashScene(d,sc)))), sum=k=>rows.reduce((n,r)=>n+r[k],0);
    const cuts=sum("cuts"), guess=sum("guess");
    // 작품 이름 줄
    const k=keyImageOf({scenarios,projectMeta});
    dashPut($("#pp-poster"),k&&k.url?'<img src="'+fpA(k.url)+'" alt="">':k?dashPic(k.svg):'<i>포스터 없음</i>');
    // 요약
    const st=(l,v,t)=>'<div class="db-stat"'+(t?' title="'+fpA(t)+'"':'')+'><b>'+v+'</b><span>'+l+'</span></div>';
    dashPut($("#db-stats"),st("시나리오",docs.length)+st("장면",rows.length)+st(cw,cuts)+
      (noVid?"":st("예상 길이",cuts?dashSecTxt(sum("sec")):"-",guess?"길이를 정하지 않은 "+cw+" "+guess+"개는 "+CUT_DEF_DUR+"초로 계산했어요":cw+" 길이를 모두 더한 시간이에요"))+
      st("인물",projectCast.chars.length)+st("장소",projectLocs.locs.length));
    const cr=dashCredits(), bud=Number(dashPlan("creditBudget"))||0, cb=$("#db-credit"); cb.hidden=!cr.length&&!(bud>0); cb.innerHTML=cb.hidden?"":dashCreditHTML(cr,bud>0?bud:0);
    const crOf=r=>cr.reduce((n,x)=>n+(x.sceneId===r.sc.id&&(!x.docId||x.docId===r.d.id)?x.n:0),0);
    // 장면별 진행. 시나리오가 여럿이면 하나씩 골라 본다
    const show=docs.find(d=>d.id===dashDoc)||docs.find(d=>d.id===activeId)||docs[0], mine=rows.filter(r=>r.d===show);
    const box=$("#db-scenes"); box.hidden=!rows.length;
    dashPut(box,'<div class="db-h">장면 <span>'+mine.length+'</span></div>'+(docs.length>1?'<div class="db-tabs">'+docs.map(d=>'<button class="'+(d===show?"on":"")+'" data-dbdoc="'+fpA(d.id)+'">'+esc(epLabel(d))+'</button>').join("")+'</div>':'')+
      (mine.length?'<div class="db-grid big">'+mine.map(r=>'<div class="db-card"><span class="db-pic">'+dashPic(r.img)+'</span><span class="db-t"><em>'+scNo(r.sc.number)+'</em>'+esc(stripSlug(r.sc.title))+'</span>'+
        '<span class="db-s">'+(r.cuts?cw+' '+r.cuts+(noVid?'':' · '+dashSecTxt(r.sec)):cw+' 없음')+(crOf(r)?' · 크레딧 '+dashNum(crOf(r)):'')+'</span>'+
        '<span class="db-mini"><span>그림 '+r.pic+'/'+r.cuts+'</span><span class="trk"><i style="width:'+(r.cuts?r.pic/r.cuts*100:0)+'%"></i></span></span>'+
        (noVid?'':'<span class="db-mini"><span>영상 '+r.vid+'/'+r.cuts+'</span><span class="trk"><i style="width:'+(r.cuts?r.vid/r.cuts*100:0)+'%"></i></span></span>')+'</div>').join("")+'</div>'
      :'<div class="db-none">아직 장면이 없어요.</div>'));
  }
  function dashClick(e){
    const q=s=>e.target.closest(s); let b;
    if(b=q("[data-dbdoc]")){ dashDoc=b.dataset.dbdoc; renderDash(); }
    else if(b=q("[data-dbzoom]")){ const im=b.querySelector(".db-pic img,.db-pic svg");
      if(im)openLightbox(im.tagName==="IMG"?'<img alt="" src="'+im.src+'" style="max-width:100%;max-height:100%;display:block;margin:auto">':im.outerHTML); }
  }
  /* ===== 작품 정보 수정 · 삭제 창 (홈 카드의 ⋯ 버튼, 기획 화면의 '작품 정보' 버튼) ===== */
  function openProjectInfo(){
    const v=(id,x)=>{const el=$(id); if(el)el.value=x||"";};
    v("#pi-title",projectTitle); v("#pi-logline",projectMeta.logline); v("#pi-genre",projectMeta.genre);
    v("#pi-runtime",projectMeta.runtime); fillAspectSelect($("#pi-aspect")); v("#pi-res",projectMeta.resolution);
    piPoster=projectMeta.poster||""; piRenderPoster();
    const pf=$("#pi-format"); if(pf){ pf.innerHTML=formatOptionsHTML(fmtKey()); const tr=$("#pi-format-tree"); if(tr)tr.textContent=fmtKey()?FORMATS[fmtKey()].tree:""; }
    $("#pinfo").classList.add("show");
    setTimeout(()=>{try{$("#pi-title").focus();}catch(_){}} ,30);
  }
  function closeProjectInfo(){ $("#pinfo").classList.remove("show"); }
  // 포스터: 창에서 고른 그림은 '저장'을 눌러야 작품에 들어간다
  let piPoster="";
  function piRenderPoster(){
    const el=$("#pi-poster"); if(!el)return;
    el.innerHTML=piPoster?'<img src="'+esc(piPoster)+'" alt="">':'<span>포스터 없음</span>';
    el.classList.toggle("empty",!piPoster);
    const c=$("#pi-poster-clear"); if(c)c.hidden=!piPoster;
    const u=$("#pi-poster-up"); if(u)u.textContent=piPoster?"다른 이미지로 바꾸기":"이미지 올리기";
  }
  // 유형이 바뀐 뒤 이름·단계가 달라지는 화면들을 다시 그린다.
  function afterFormatChange(){
    applyFrameAspect(); renderTree(); setTopTitle(); updateAiCtx(); ppEyebrow();
    if(dashShown()) renderPlanPage();
    if($("#sw").classList.contains("show")){ renderSWStepper(); renderSBBoard(); }
  }
  const ASPECTS=["16:9","9:16 (세로)","2.39:1 (시네마스코프)","1.85:1","21:9","4:3","1:1","4:5 (세로)","세로 스크롤 (웹툰)"];
  function fillAspectSelect(sel){
    if(!sel)return; const cur=String(projectMeta.aspect||"").trim();
    const list=ASPECTS.slice(); if(cur&&!list.includes(cur))list.unshift(cur);
    sel.innerHTML='<option value="">선택 안 함 (16:9로 생성)</option>'+list.map(a=>'<option value="'+esc(a)+'"'+(a===cur?" selected":"")+'>'+esc(a)+'</option>').join("");
  }
  function afterProjectInfoChange(){
    persistLocal(); setTopTitle(); renderTree(); updateAiCtx(); applyFrameAspect();
    if(dashShown()) renderPlanPage();
    if($("#sw").classList.contains("show")){ renderSWStepper(); renderSBBoard(); }
    if(!$("#index").classList.contains("hidden")) renderIndex();
  }
  { const md=$("#pinfo"); if(md){
      $("#pi-cancel").addEventListener("click",closeProjectInfo);
      md.addEventListener("mousedown",e=>{ if(e.target===md)closeProjectInfo(); });
      document.addEventListener("keydown",e=>{ if(e.key==="Escape"&&md.classList.contains("show"))closeProjectInfo(); });
      { const up=$("#pi-poster-up"), fi=$("#pi-poster-file"), clr=$("#pi-poster-clear"), box=$("#pi-poster");
        const pick=()=>pickFiles(fi);
        if(up&&fi){ up.addEventListener("click",pick); box.addEventListener("click",pick);
          fi.addEventListener("change",()=>{ const f=fi.files&&fi.files[0]; fi.value=""; if(!f)return;
            if(f.size>15*1024*1024){toast("이미지가 너무 큽니다 (최대 15MB).",true); return;}
            const r=new FileReader();
            r.onload=()=>{ const im=new Image();
              im.onload=()=>{ const maxW=1600; let w=im.width||1600, h=im.height||900;
                if(w>maxW){h=Math.round(h*maxW/w); w=maxW;}
                try{ const cv=document.createElement("canvas"); cv.width=w; cv.height=h; cv.getContext("2d").drawImage(im,0,0,w,h); piPoster=cv.toDataURL("image/jpeg",0.85); }
                catch(_){ piPoster=r.result; }
                piRenderPoster(); };
              im.onerror=()=>{ toast("이미지를 읽지 못했습니다.",true); };
              im.src=r.result; };
            r.readAsDataURL(f); });
        }
        if(clr)clr.addEventListener("click",()=>{ piPoster=""; piRenderPoster(); });
      }
      $("#pi-title").addEventListener("keydown",e=>{ if(e.key==="Enter"){ e.preventDefault(); $("#pi-save").click(); } });
      { const pf=$("#pi-format"); if(pf)pf.addEventListener("change",()=>{ const tr=$("#pi-format-tree"); if(tr)tr.textContent=FORMATS[pf.value]?FORMATS[pf.value].tree:""; }); }
      $("#pi-save").addEventListener("click",()=>{
        const g=id=>($(id).value||"").trim();
        const t=g("#pi-title"); if(!t){ toast("작품 제목을 입력하세요.",true); $("#pi-title").focus(); return; }
        projectTitle=t; projectMeta.logline=g("#pi-logline"); projectMeta.genre=g("#pi-genre");
        if(piPoster)projectMeta.poster=piPoster; else delete projectMeta.poster;
        const asp=g("#pi-aspect"), aspChanged=asp!==String(projectMeta.aspect||"").trim();
        projectMeta.runtime=g("#pi-runtime"); projectMeta.resolution=g("#pi-res");
        if($("#pi-format"))setProjectFormat($("#pi-format").value);   // 화면비를 안 건드렸으면 유형 기본값으로 맞춰질 수 있음
        if(aspChanged)projectMeta.aspect=asp;                          // 사용자가 고른 화면비가 항상 우선
        closeProjectInfo(); afterProjectInfoChange(); toast("작품 정보를 저장했습니다.");
      });
      $("#pi-delete").addEventListener("click",async()=>{
        const title=(projectTitle||"").trim()||"제목 없는 작품";
        closeProjectInfo();
        const ok=await confirmDialog("‘"+title+"’ 작품을 삭제할까요? 이 작품의 스토리·장면·컷·인물·장소·휴지통이 모두 지워지고 되돌릴 수 없어요.");
        if(!ok)return;
        if($("#index").classList.contains("hidden")) goIndex();
        deleteProject(curProjectId); toast("‘"+title+"’ 작품을 삭제했습니다.");
      });
  } }
  { const ib=$("#pp-info"); if(ib)ib.addEventListener("click",openProjectInfo); }
  renderIndex();
  const brandEl=document.querySelector(".brand");
  if(brandEl){brandEl.addEventListener("click",goIndex);
    brandEl.addEventListener("mouseenter",()=>showTip(brandEl,"프로젝트 목록"));
    brandEl.addEventListener("mouseleave",hideTip);}

  /* ===== Scene Workspace ===== */
  let swPrevTreeCol=null;
  function openSceneWorkspace(id){
    mpClose();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
    if($("#planpage").classList.contains("show"))closePlanPage();
    swSceneId=id; atScene[activeId]=id; swStage="storyboard"; sbSel.clear();
    const a=active(), sc=a&&a.scenes.find(x=>x.id===id);
    setTopTitle();
     updateSWContext();
    setSWStage("storyboard");   // 보드도 여기서 그린다
    $("#sw").classList.add("show"); document.body.classList.add("sw-open");
    mpGrowAll(document.querySelectorAll("#sb-sceneinfo textarea"));   // 화면이 숨어 있는 동안 그린 칸은 높이가 0이라 보인 뒤 다시 잰다
    if(activeId)treeOpen.add(activeId); renderTree();
    requestAnimationFrame(()=>swReposition());
  }
  function updateSWContext(){
    setTopTitle();
  }
  function switchSWScene(id){
    if(!id||id===swSceneId)return;
    swSceneId=id; atScene[activeId]=id; swStage="storyboard";
    const a=active(), sc=a&&a.scenes.find(x=>x.id===id);
    setTopTitle();
     updateSWContext();
    setSWStage("storyboard");   // 보드도 여기서 그린다
  }
  /* ===== 스토리보드 보드 (카드 그리드) ===== */
  let sbView=Store.getItem("epicrew_sbview.v1")==="list"?"list":"card", sbSel=new Set();
  async function sbRegenSelected(){
    let idxs=[...sbSel].filter(i=>i<swCutArr().length).sort((a,b)=>a-b);
    if(!idxs.length)return;
    const lf=await lockFilter(idxs,swCutArr(),"다시 만들까요"); if(!lf||!lf.idxs.length)return; idxs=lf.idxs;
    if(swStage!=="video"){ const st=idxs.filter(i=>imgPromptStale(swCutArr()[i])); if(st.length&&!(await apiRefreshImgPrompts(st)))return; }   // 낡은 프롬프트는 한 번에 먼저
    for(const i of idxs){ await sbGen(i,true); }
    sbSel.clear(); renderSBBoard();
    toast(idxs.length+"개 컷을 재생성했습니다.");
  }
  function sbCurVer(i){
    const c=swCutArr()[i]; if(!c)return null; const st=ensureCutPipe(c)[swStage];
    if(!st.versions.length)return null;
    let vi=(typeof st._view==="number")?st._view:st.versions.length-1; vi=Math.max(0,Math.min(vi,st.versions.length-1));
    return st.versions[vi];
  }
  // 컷이 없는 장면의 안내. 맡긴 뒤에는 버튼 대신 지금 어디까지 왔는지 알려 준다.
  let sbGenAt=()=>{};
  function sbCutsTask(sc){ return ctasks.find(t=>t.kind==="cuts"&&t.sceneId===sc.id&&t.projectId===curProjectId&&(t.status==="draft"||t.status==="pending")); }
  function sbEmptyHTML(sc){
    const cw=cutWord(), t=sbCutsTask(sc);
    const no=flowSheets([sc]).filter(flowNoPic).length;
    return '<div class="nempty" data-st="'+(t?t.status:"")+'"><h2>'+(!t?'아직 '+cw+'이 없어요':t.status==="draft"?'할 일 목록에 담았어요':'Claude가 만들고 있어요')+'</h2><p>'+
      (!t?'위의 흰 버튼을 누르면 이 장면을 화면 하나하나로 나눠요.'+(no?'<br>시트가 없는 인물·장소가 '+no+'개 있어요. 어셋에서 먼저 만들면 '+cw+'마다 얼굴과 장소가 같아져요.':'')
        :t.status==="draft"?'오른쪽 할 일 목록에서 ‘전달하기’를 누르면 시작돼요.':'다 되면 '+cw+'이 여기에 나타나요.')+'</p></div>';
  }
  /* ===== 스토리보드 위쪽: 장면 내용과 설정 =====
     라이브러리·휴지통과 같은 모양의 팝업(#sinfo, 2026-12-31 사용자 요청). 위에서부터 요약·설명·시나리오 원문·설정. 칸을 눌러 그 자리에서 고친다(저장 버튼 없음). 요약은 읽기 전용. */
  let siOpen=false;   // 장면 정보는 접어 두고, 위쪽 "장면 정보"로 연다
  function siScene(){ return scenes.find(x=>x.id===swSceneId)||null; }
  // 지금 설정·룩·컷 내용과 다르게 쓰인 그림 프롬프트(직접 고친 것·꺼 둔 컷 제외)
  function siStale(){ return swCutArr().map((c,i)=>i).filter(i=>{ const c=swCutArr()[i]; return !c.off&&imgPromptStale(c); }); }
  // 팝업은 콘티에서 장면을 볼 때만 보인다(컷 크게 보기·다른 화면에서는 잠깐 숨는다)
  function siWin(){ const el=$("#sinfo"), sc=siScene(), on=siOpen&&menuKey()==="board"&&!cp&&!g3&&!!sc&&(cutsByScene[sc.id]||[]).length>0; if(el.hidden===!on)return; el.hidden=!on; if(on){ libPut(el); mpGrowAll(el.querySelectorAll("textarea")); } else siPopHide(); }
  function renderSceneInfo(){
    const box=$("#sb-sceneinfo"), sc=siScene(); if(!box)return;
    if(!sc){ box.innerHTML=""; delete box.dataset.sid; return; }
    if(box.dataset.sid===sc.id&&box.contains(document.activeElement)&&document.activeElement.tagName==="TEXTAREA")return;   // 적는 중에는 다시 그리지 않는다
    box.dataset.sid=sc.id; siPopHide(); siWin(); if(!siOpen){ box.innerHTML=""; return; }
    const ta=(k,v,ph)=>'<textarea rows="1" data-si="'+k+'" placeholder="'+fpA(ph)+'">'+esc(v||"")+'</textarea>';
    const row=(k,label,v,ph,wide)=>'<label class="sc-row'+(wide?" wide":"")+'"><span class="k">'+label+'</span>'+ta(k,v,ph)+'</label>';
    const set={}; scSetList(sc).forEach(x=>{ let ph=x.ph;
      if(x.k==="timeOfday"){ const t=scTime(sc); if(t&&!scSetGet(sc,x.k))ph=t+" (제목에서)"; }
      set[x.k]=row(x.k,x.label,scSetGet(sc,x.k),ph,x.k!=="timeOfday"&&x.k!=="weather"); });
    const blank=scSetBlank(sc).length, stale=siStale().length, src=(sceneSourceText(sc)||String(sc.src||"")).trim();
    const asked=ctasks.some(t=>t.kind==="sceneset"&&t.projectId===curProjectId&&(t.status==="draft"||t.status==="pending")&&(t.items||[]).some(x=>x.sceneId===sc.id));
    box.innerHTML='<div class="sb-si-line top">'+(String(sc.summary||"").trim()?'<div class="sb-si-summary" title="시나리오를 보고 쓴 요약이에요. 이야기는 스토리의 시나리오에서 고쳐 주세요">'+esc(sc.summary)+'</div>':'<div class="sb-si-empty">아직 장면 요약이 없어요.</div>')+'</div>'+
      '<div class="sc-cols"><div class="sc-story">'+ta("description",sc.description,"장면 설명을 적어요")+
        (src?'<div class="sc-src" title="시나리오에서 쓴 글이에요. 고치려면 스토리의 시나리오에서 고쳐 주세요"><span class="k">시나리오</span>'+esc(src)+'</div>':'')+'</div>'+
      '<div class="sc-side"><div class="sc-set">'+
        row("location","장소",sc.location,"장소")+row("characters","인물",sc.characters,"쉼표로 여러 명")+Object.values(set).join("")+'</div>'+
        '<div class="sc-foot">'+assetChipsHTML(sc,true)+
          (blank?(asked?'<span class="sc-note">빈 설정은 할 일 목록에 있어요</span>':'<button class="sb-topbtn" data-siai="1">✦ 빈 설정 '+blank+'개 AI에게 맡기기</button>'):'')+'</div>'+
        (stale?'<div class="sc-foot"><span class="sc-note">프롬프트 '+stale+'개가 지금 설정과 달라요</span><button class="sb-topbtn" data-sistale="1">새로 만들기</button></div>':'')+
      '</div></div>';
    if(pgShown("sw"))mpGrowAll(box.querySelectorAll("textarea"));   // 숨어 있으면 높이를 못 재니 보일 때(openSceneWorkspace) 잰다
    ctMarkSoon();
  }
  // 칸을 누르면 바로 아래에 자주 쓰는 말이 나온다(누르면 채워지고, 직접 적어도 된다)
  let siPopFor=null;
  function siPopHide(){ siPopFor=null; const p=$("#sc-pop"); if(p)p.hidden=true; }
  function siPopShow(el){
    const x=SC_SET.find(z=>z.k===el.dataset.si); if(!x){ siPopHide(); return; }
    let p=$("#sc-pop"); if(!p){ p=document.createElement("div"); p.id="sc-pop"; document.body.appendChild(p);
      p.addEventListener("mousedown",e=>{ e.preventDefault(); const b=e.target.closest("[data-opt]"), el=siPopFor; if(!b||!el)return;
        const x=SC_SET.find(z=>z.k===el.dataset.si), v=b.dataset.opt, has=el.value.split(",").map(z=>z.trim()).filter(Boolean);
        el.value=has.includes(v)?has.filter(z=>z!==v).join(", "):x.one?v:has.concat(v).join(", ");
        el.dispatchEvent(new Event("input",{bubbles:true})); siSave(el); siPopShow(el); }); }
    siPopFor=el; const has=el.value.split(",").map(z=>z.trim()), cl=x.k==="look"&&curLook();
    p.innerHTML=(cl?'<div class="sc-note">작품 룩 ‘'+esc(cl.name||"룩")+'’ 위에 이 장면에만 더해요</div>':'')+x.opts.map(o=>'<button class="sc-opt'+(has.includes(o)?" on":"")+'" data-opt="'+fpA(o)+'">'+esc(o)+'</button>').join("");
    p.hidden=false; const r=el.getBoundingClientRect(), w=Math.min(380,Math.max(220,r.width)); p.style.width=w+"px";
    p.style.left=Math.max(8,Math.min(r.left,innerWidth-w-8))+"px"; p.style.top=(r.bottom+4)+"px";
  }
  function siSet(el){ const sc=scenes.find(x=>x.id===$("#sb-sceneinfo").dataset.sid), k=el.dataset.si; if(!sc)return null;
    const v=el.value.replace(/\s*\n\s*/g,k==="description"?"\n":" ").trim();
    if(SC_SET.some(x=>x.k===k))scSetPut(sc,k,v); else if(String(sc[k]||"")!==v){ sc[k]=v; delete sc.auto; }   // 직접 고친 칸은 글에서 다시 채우지 않는다
    return sc; }
  function siSave(el){ if(siSet(el)){ persistLocal(); renderScenes(); } }
  (function(){
    const box=$("#sb-sceneinfo"); if(!box)return;
    // 숨은 채로 그려졌거나 폭이 바뀌면 글 높이를 다시 맞춘다
    let siW=0; if(window.ResizeObserver)new ResizeObserver(()=>{ if(box.clientWidth!==siW){ siW=box.clientWidth; if(siW)box.querySelectorAll("textarea").forEach(mpGrow); } }).observe(box);
    box.addEventListener("focusin",e=>{ if(e.target.dataset.si)siPopShow(e.target); });
    box.addEventListener("focusout",()=>{ siPopHide(); setTimeout(()=>{ if(!box.contains(document.activeElement))renderSceneInfo(); },0); });
    box.addEventListener("input",e=>{ if(!e.target.dataset.si)return; mpGrow(e.target); siSet(e.target); if(siPopFor)siPopShow(e.target); });
    box.addEventListener("change",e=>{ if(e.target.dataset.si)siSave(e.target); });
    box.addEventListener("keydown",e=>{ if(!e.target.dataset.si||e.isComposing)return;
      if(e.key==="Escape"||(e.key==="Enter"&&e.target.dataset.si!=="description")){ e.preventDefault(); e.stopPropagation(); siSave(e.target); e.target.blur(); } });
    $("#sinfo").addEventListener("scroll",siPopHide,true); $("#sinfo [data-sifold]").addEventListener("click",()=>{ siOpen=false; renderSceneInfo(); renderHead(); }); window.addEventListener("resize",siPopHide);
    box.addEventListener("click",e=>{ let b; const sc=siScene(); if(!sc)return;
      if(b=e.target.closest("[data-sistale]")){ imgPromptRoute(siStale(),b,"프롬프트 새로 만들기"); return; }
      if(b=e.target.closest("[data-siai]")){
        const go=list=>openRoute(b,"빈 장면 설정 채우기",{todo:()=>delegateSceneSet(list),api:()=>apiSceneSet(list)});
        const all=scenes.filter(x=>scSetBlank(x).length); if(all.length<2){ go([sc]); return; }
        let m=$("#siaimenu"); if(!m){ m=document.createElement("div"); m.id="siaimenu"; m.className="sbaimenu"; document.body.appendChild(m);
          document.addEventListener("mousedown",ev=>{ if(!ev.target.closest("#siaimenu")&&!ev.target.closest("[data-siai]"))m.classList.remove("show"); }); }
        if(m.classList.contains("show")){ m.classList.remove("show"); return; }
        m.innerHTML='<button data-all="0"><b>이 장면만</b></button><button data-all="1"><b>빈 설정이 있는 장면 모두 ('+all.length+'개)</b></button>';
        const r=b.getBoundingClientRect(); m.style.top=(r.bottom+6)+"px"; m.style.left=Math.max(8,r.right-260)+"px"; m.classList.add("show");
        m.onclick=ev=>{ const z=ev.target.closest("[data-all]"); if(!z)return; m.classList.remove("show"); go(z.dataset.all==="1"?all:[sc]); };
      } });
  })();
  function renderSBBoard(){
    if(cp)setTimeout(cpSync,0);   // 다 그린 뒤 옆 창도 맞춘다
    const grid=$("#sb-grid"); if(!grid)return;
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId), cuts=(a&&a.cutsByScene[swSceneId])||[];
    const sceneNo=sc?sc.number:1;
    applyFrameAspect(sc);
    const info=$("#sb-sceneinfo");
    if(info){
      renderSceneInfo();
      if(!sc){ const act=$("#sb-actions"); if(act)act.innerHTML=""; }
      else {
        const act=$("#sb-actions");
        if(act) act.innerHTML=
            '<span class="sb-si-tag">🎞 '+cutWord()+' '+cuts.length+'</span>'+
            (sbSel.size?'<button class="sb-topbtn accent" id="sb-regensel">✓ 선택 '+sbSel.size+'개 재생성</button><button class="sb-topbtn" id="sb-selclear">해제</button>':'')+
            '<label class="sb-asp gone" title="이 장면의 화면비. 처음엔 작품을 만들 때 고른 화면비로 맞춰져 있어요"><span>화면비</span><select id="sb-aspect">'+
              '<option value="">작품 기본 ('+esc(String(projectMeta.aspect||"").trim()||"16:9")+')</option>'+
              ASPECTS.map(x=>'<option value="'+esc(x)+'"'+(x===sc.aspect?" selected":"")+'>'+esc(x)+'</option>').join("")+
              (sc.aspect&&!ASPECTS.includes(sc.aspect)?'<option value="'+esc(sc.aspect)+'" selected>'+esc(sc.aspect)+'</option>':'')+
            '</select></label>'+
            (cuts.length?'<button class="sb-topbtn" id="sb-upload" title="Higgsfield·Flova 등에서 만든 그림 파일을 컷에 올려요. 그림 파일을 컷 카드에 바로 끌어놓아도 돼요">'+(sbSel.size?"선택 "+sbSel.size+"개에 ":"")+'그림 올리기</button>':'')+
            (g3Bare(cuts).length?'<button class="sb-topbtn" id="sb-3d" title="그림이 없는 '+cutWord()+'에 글을 보고 잡은 3D 화면을 넣어요. 크레딧은 들지 않아요">3D로 채우기 '+g3Bare(cuts).length+'</button>':'')+
            (cuts.length?'<button class="sb-topbtn accent" id="sb-ai" title="Claude에게 맡길 일을 골라 할 일 목록에 담아요">✦ AI에게 맡기기 ▾</button>'
                        :"");   // 컷이 없을 때는 아래 빈 화면 안내에 버튼을 하나만 둔다
        { const f=$("#sb-3d"); if(f)f.addEventListener("click",()=>g3Fill(swSceneId)); }
        const sa=$("#sb-aspect"); if(sa)sa.addEventListener("change",()=>{ if(sa.value)sc.aspect=sa.value; else delete sc.aspect; persistLocal(); renderSBBoard(); toast("이 장면 화면비: "+frameAspect(sc).raw+" — 다음 생성부터 적용돼요."); });
        const genAt=anchor=>{ sbSel.clear(); selectedSceneId=swSceneId; splitTarget=null;
          if($("#cutopts").classList.contains("show")){ closeCutOpts(); return; } openCutOpts("gen",anchor); };
        const imgpAt=anchor=>{ const n=swCutArr().length;
          const idxs=sbSel.size?[...sbSel].filter(i=>i<n).sort((a,b)=>a-b):[...Array(n).keys()].filter(i=>!swCutArr()[i].off);   // 꺼 둔 컷은 한꺼번에 할 때 뺀다
          const empty=idxs.filter(i=>!String(swCutArr()[i].imgPrompt||"").trim()).length;
          imgPromptRoute(idxs,anchor,(sbSel.size?"선택 "+idxs.length+"개":"이 장면 "+cutWord()+" "+idxs.length+"개")+" 프롬프트"+(!sbSel.size&&empty<idxs.length?" (있는 것도 새로)":"")); };
        sbGenAt=genAt;
        // AI에게 맡기기 ▾ : 컷 다시 만들기 / 그림 프롬프트 만들기 (한 버튼에 모음)
        const aib=$("#sb-ai"); if(aib)aib.addEventListener("click",e=>{ e.stopPropagation();
          let m=$("#sbaimenu"); if(!m){ m=document.createElement("div"); m.id="sbaimenu"; m.className="sbaimenu"; document.body.appendChild(m);
            document.addEventListener("mousedown",ev=>{ if(!ev.target.closest("#sbaimenu")&&!ev.target.closest("#sb-ai"))m.classList.remove("show"); }); }
          if(m.classList.contains("show")){ m.classList.remove("show"); return; }
          const sel=sbSel.size;
          m.innerHTML='<button data-ai="imgp"><b>프롬프트 만들기</b><small>'+(sel?"선택한 "+sel+"개 ":"모든 ")+cutWord()+'의 그림용 영어 프롬프트</small></button>'+
            '<button data-ai="gen"><b>'+cutWord()+' 다시 만들기</b><small>이 장면을 '+cutWord()+'으로 새로 나눠요 (지금 '+cutWord()+'은 휴지통으로)</small></button>';
          const r=aib.getBoundingClientRect(); m.style.top=(r.bottom+6)+"px"; m.style.left=Math.max(8,r.right-260)+"px"; m.classList.add("show");
          m.onclick=ev=>{ const b=ev.target.closest("[data-ai]"); if(!b)return; m.classList.remove("show");
            if(b.dataset.ai==="gen")genAt(aib); else imgpAt(aib); };
        });
        const rg=$("#sb-regensel"); if(rg)rg.addEventListener("click",()=>{ const idxs=[...sbSel].filter(i=>i<swCutArr().length).sort((a,b)=>a-b); if(!idxs.length)return;
          openRoute(rg,"선택 "+idxs.length+"개 "+stageLabel(swStage),{
            todo:()=>genAskOpen(rg,"선택 "+idxs.length+"개 재생성",sbSel,memo=>delegateFrames(idxs,{memo})),api:sbRegenSelected}); });
        const upb=$("#sb-upload"); if(upb)upb.addEventListener("click",()=>sbUpPick(null));
        const cl=$("#sb-selclear"); if(cl)cl.addEventListener("click",()=>{ sbSel.clear(); renderSBBoard(); });
      }
    }
    $("#sw").classList.toggle("sb-none",!cuts.length);
    if(!cuts.length){ grid.className="sb-grid"; grid.innerHTML=sc?sbEmptyHTML(sc):"";
      const gc=$("#sb-gencuts"); if(gc)gc.addEventListener("click",()=>sbGenAt(gc)); return; }
    if(sbView==="list"){ renderSBTable(grid,cuts,sc,sceneNo); return; }
    if(sbView==="cuts"){ renderSBCutList(grid,cuts,sc); return; }
    grid.className="sb-grid";
    let h="";
    cuts.forEach((c,i)=>{
      const st=ensureCutPipe(c)[swStage], total=st.versions.length;
      let vi=(typeof st._view==="number")?st._view:total-1; vi=Math.max(0,Math.min(vi,total-1));
      const cur=total?st.versions[vi]:null;
      const pt=!cur&&vgPicTask(sc,c);
      h+='<div class="sb-card'+(c.locked?" locked":"")+(c.off?" off":"")+'" data-i="'+i+'">'+
         '<div class="sb-thumb">'+cutFlagsHTML(c,i)+
           (cur?'<div class="sb-img">'+cur.svg+'</div>'+(cur.isNew?NEW_BADGE:''):g3Img(c)?'<div class="sb-img"><img alt="3D 화면" src="'+g3Img(c)+'"></div><span class="sb-src">3D</span>':'<div class="sb-img empty"><span>아직 그림이 없어요</span></div>')+'</div>'+
         '<div class="sb-meta"><div class="sb-label"><button data-act="open">'+cutNo(c.number)+'</button><span>'+vdDur(c)+'초</span>'+(cur?'':'<button class="nb sm" data-act="pic"'+(pt?' disabled':'')+'>'+(pt?(pt.status==="draft"?"담았어요":"만드는 중"):"＋ 그림")+'</button>')+'</div>'+
           '<div class="sb-desc" data-desc>'+esc(c.description||c.prompt||"")+'</div></div></div>';
    });
    grid.innerHTML=h;
    grid.querySelectorAll(".sb-card").forEach(card=>{
      const i=+card.dataset.i;
      card.querySelectorAll('.sb-img,.sb-desc,[data-act="open"]').forEach(x=>x.addEventListener("click",()=>cpOpen(i)));
      const pb=card.querySelector('[data-act="pic"]'); if(pb)pb.addEventListener("click",()=>delegateFrames([i]));
      upDropZone(card,()=>[i]);
    });
    cutFlagBind(grid);
    upDropZone(grid,()=>null);
  }
  function sbG3(i){ const c=swCutArr()[i]; if(!c)return; vgCids(swCutArr()); g3Open(c.cid,swSceneId); }
  // 스토리보드 화면에서 컷 하나를 휴지통으로 (카드·표 보기 공용)
  async function sbTrashCut(i){
    const a=active(); if(!a||!swSceneId)return;
    if(!(await lockAsk([swCutArr()[i]],"휴지통으로 옮길까요")))return;
    if(!trashCut(a,swSceneId,i))return;
    sbSel.clear(); renderSBBoard(); if(selectedSceneId===swSceneId&&typeof renderCuts==="function")renderCuts();
    toast(cutWord()+"을 휴지통으로 옮겼습니다. 휴지통에서 되살릴 수 있어요.");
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
          cutDurHTML(c)+
          (c.shot?'<span class="shot">'+esc(c.shot)+'</span>':'')+
          '<span class="rowsp"></span>'+
          '<button class="iconbtn del" title="컷 삭제">✕</button></div>'+
        '<div class="desc" contenteditable="true" data-ph="컷 설명" data-field="description">'+esc(c.description||"")+'</div>'+
        '<div class="dlg"><span class="dk">대사</span><span class="dt" contenteditable="true" data-ph="대사 (없으면 비움)" data-field="dialogue">'+esc(c.dialogue||"")+'</span></div>';
      el.querySelectorAll("[contenteditable]").forEach(ed=>{ lockGate(ed,()=>c); ed.addEventListener("blur",()=>{ c[ed.dataset.field]=ed.innerText.trim(); persistLocal(); if(typeof renderCuts==="function")renderCuts(); }); });
      el.querySelector(".del").addEventListener("click",async()=>{ if(!(await lockAsk([c],"휴지통으로 옮길까요")))return; const arr=a.cutsByScene[sc.id]||[]; const k=arr.indexOf(c); if(k>=0&&trashCut(a,sc.id,k)){ refresh(); toast(cutWord()+"을 휴지통으로 옮겼습니다."); } });
      wrap.appendChild(el); wrap.appendChild(mkInsert(i+1));
    });
    grid.innerHTML=""; grid.appendChild(wrap);
  }
  function renderSBTable(grid,cuts,sc,sceneNo){
    grid.className="sb-grid list";
    let h='<div class="cuttable sb-cuttable"><div class="ct-row ct-head">'+
      '<div class="ct-c c-drag"></div><div class="ct-c c-thumb">그림</div><div class="ct-c c-num">번호</div><div class="ct-c c-con">내용</div><div class="ct-c c-shot">사이즈</div><div class="ct-c c-cam">카메라</div><div class="ct-c c-dur">초</div><div class="ct-c c-acts"></div></div>';
    cuts.forEach((c,i)=>{
      const st=ensureCutPipe(c)[swStage], total=st.versions.length;
      let vi=(typeof st._view==="number")?st._view:total-1; vi=Math.max(0,Math.min(vi,total-1));
      const cur=total?st.versions[vi]:null;
      const pt=!cur&&vgPicTask(sc,c), ds='data-cut-scene="'+sc.id+'" data-cut-index="'+i+'"', ce=total?'data-cpo="'+i+'"':'contenteditable="true"';   // 그림이 있는 컷의 글은 옆 창에서 재생성할 때만 고친다
      h+='<div class="ct-row sb-ctrow'+(c.locked?" locked":"")+(c.off?" off":"")+'" data-i="'+i+'">'+
        '<div class="ct-c c-drag"><span class="grip" title="드래그하여 순서 변경">⠿</span></div>'+
        '<div class="ct-c c-thumb">'+(cur?'<div class="sb-ctimg" data-cpo="'+i+'">'+cur.svg+(cur.isNew?NEW_BADGE:'')+'</div>':g3Img(c)?'<div class="sb-ctimg" data-cpo="'+i+'"><img alt="3D 화면" src="'+g3Img(c)+'"></div>':'<div class="sb-ctimg empty" data-cpo="'+i+'">그림 없음</div>')+'</div>'+
        '<div class="ct-c c-num"><button data-cpo="'+i+'">'+cutNo(c.number)+'</button>'+cutFlagsHTML(c,i)+'</div>'+
        '<div class="ct-c c-con"><div class="ctv-desc" '+ce+' data-ph="컷 설명" data-field="description" '+ds+'>'+esc(c.description||"")+'</div>'+(total&&!c.dialogue?"":'<div class="ctv-dlg" '+ce+' data-ph="＋ 대사" data-field="dialogue" '+ds+'>'+esc(c.dialogue||"")+'</div>')+'</div>'+
        '<div class="ct-c c-shot" '+ce+' data-ph="사이즈" data-field="shot" '+ds+'>'+esc(c.shot||"")+'</div>'+
        '<div class="ct-c c-cam" '+ce+' data-ph="카메라 무빙" data-field="camera" '+ds+'>'+esc(c.camera||"")+'</div>'+
        '<div class="ct-c c-dur" contenteditable="true" data-ph="초" data-field="duration" '+ds+'>'+(c.duration?c.duration:"")+'</div>'+
        '<div class="ct-c c-acts">'+(cur?'':'<button class="nb sm" data-pic="'+i+'"'+(pt?' disabled':'')+'>'+(pt?(pt.status==="draft"?"담았어요":"만드는 중"):"＋ 그림")+'</button>')+'</div>'+
      '</div>';
    });
    h+='</div>';
    grid.innerHTML=h;
    grid.querySelectorAll("[data-pic]").forEach(b=>b.addEventListener("click",()=>delegateFrames([+b.dataset.pic])));
    grid.querySelectorAll("[data-cpo]").forEach(b=>b.addEventListener("click",()=>cpOpen(+b.dataset.cpo)));
    grid.querySelectorAll(".sb-ctrow").forEach(row=>upDropZone(row,()=>[+row.dataset.i]));
    upDropZone(grid,()=>null);
    cutFlagBind(grid);
    grid.querySelectorAll(".sb-ctrow [contenteditable]").forEach(ed=>lockGate(ed,()=>{ const arr=cutsByScene[ed.dataset.cutScene]; return arr&&arr[+ed.dataset.cutIndex]; }));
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
      row.addEventListener("dragstart",e=>{dragCut={sid:sc.id,from:i};e.dataTransfer.effectAllowed="copyMove";try{e.dataTransfer.setData("text/plain",String(i));}catch(_){}row.classList.add("dragging");});
      row.addEventListener("dragend",()=>{dragCut=null;row.setAttribute("draggable","false");row.classList.remove("dragging");grid.querySelectorAll(".sb-ctrow").forEach(x=>x.classList.remove("over-top","over-bot"));});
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
    mpClose();
    castView=view||"casting";
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
    document.querySelectorAll("#castpage .cst-tab").forEach(b=>b.classList.toggle("on",b.dataset.castview===castView));
    $("#castpage").classList.toggle("assets",castView==="assets");
    { const k=$("#castpage .cst-kind"); if(k)k.textContent=castView==="assets"?"어셋":"인물"; }
    $("#castpage").classList.add("show");
    cstReposition();
    renderCastView();
  }
  function closeCastPage(){ $("#castpage").classList.remove("show"); $("#castpage").style.left=""; crLinkSrc=null; crEditRel=null; if(crRO){crRO.disconnect();crRO=null;} }
  function cstReposition(){
    const np=$("#castpage"); if(!np)return;
    if(!np.classList.contains("show")){np.style.left="";return;}
    const tree=$("#p-tree"); if(!tree){np.style.left="0px";return;}
    np.style.left=Math.max(0,sideW()+Math.round(tree.getBoundingClientRect().right)+8)+"px";
  }
  function charThumb(c){ return c.img?'<img src="'+c.img+'" alt="">':(c.svg||''); }
  function renderCastView(){
    const v=$("#cst-view"); if(!v)return;
    if(castView==="assets")renderAssets(v);
    else if(castView==="casting")renderCasting(v);
    else if(castView==="board")renderBoard(v);
    else renderRelMap(v);
  }
  /* ===== 어셋: 인물 · 장소 한 화면 (2026-12-11 심플화) =====
     projectCast.chars / projectLocs.locs 를 카드로 보여 준다. 여기 적은 '묘사'(prompt)와 사진(img)이
     장면의 등장인물·장소 이름으로 찾아져 컷·그림 요청에 자동으로 붙는다(assetSheetBlock).
     대본(장면)에 나오지만 아직 없는 이름은 위에 '추가' 칩으로 보여 준다. */
  // 종류별 목록. 소품은 projectMeta.props(작품 정보 안)에 둔다: 이 칸을 모르는 옛 앱도 작품 정보를 통째로 지켜서 사라지지 않는다.
  function assetList(kind){ return kind==="char"?projectCast.chars:kind==="prop"?(Array.isArray(projectMeta.props)?projectMeta.props:[]):projectLocs.locs; }
  // 다른(열지 않은) 작품 데이터에서 같은 목록
  function assetListIn(d,kind){ return (kind==="char"?(d.projectCast&&d.projectCast.chars):kind==="prop"?(d.projectMeta&&d.projectMeta.props):(d.projectLocs&&d.projectLocs.locs))||[]; }
  function assetInScene(kind,x,sc){ return kind==="char"?assetNames(sc.characters).some(n=>assetMatch([x],n)):kind==="prop"?sceneProps(sc).some(n=>assetMatch([x],n)):!!assetMatch([x],sc.location); }
  // 장면의 소품: 직접 적은 것(sc.props) + 어셋에 등록한 소품 이름이 그 장면 글에 나오면 자동
  function sceneProps(sc){
    const out=assetNames(sc&&sc.props), off=assetNames(sc&&sc.propsOff), src=String((sc&&sc.src)||"");
    assetList("prop").forEach(x=>{ const n=(x.name||"").trim(); if(n.length>=2&&src.includes(n)&&!off.includes(n)&&!out.some(o=>o===n))out.push(n); });
    return out;
  }
  function assetMissingNames(kind){
    const list=assetList(kind), out=[];
    scenarios.forEach(d=>(d.scenes||[]).forEach(sc=>{
      const names=kind==="char"?assetNames(sc.characters):kind==="prop"?assetNames(sc.props):((sc.location||"").trim()?[(sc.location||"").trim()]:[]);
      names.forEach(n=>{ if(!assetMatch(list,n)&&!out.includes(n))out.push(n); });
    }));
    return out;
  }
  function assetAdd(kind,name){
    const nm=String(name||"").trim()||(kind==="char"?"새 인물":kind==="prop"?"새 소품":"새 장소");
    if(kind==="char")projectCast.chars.push({id:nid("char"),name:nm,role:"none",prompt:""});
    else if(kind==="prop"){ if(!Array.isArray(projectMeta.props))projectMeta.props=[]; projectMeta.props.push({id:nid("prop"),name:nm,prompt:""}); }
    else projectLocs.locs.push({id:nid("locx"),name:nm,role:"none",prompt:""});
  }
  // 카드 = 그림·이름·두 줄 설명. 대본에만 나오고 아직 안 만든 이름(x 없음)도 같은 카드로 보인다
  function assetCardHTML(x,kind,name){
    const pic=x&&(x.img?'<img src="'+x.img+'" alt="">':x.svg||""), t=x&&!pic&&flowTasks(t=>t.kind==="assetimg"&&t.assetId===x.id)[0], nw=x&&(x.vers||[]).some(z=>z.isNew), at=x?'data-aopen="1"':'data-aaddname="'+fpA(name)+'"';
    return '<div class="ncard" data-akind="'+kind+'"'+(x?' data-aid="'+x.id+'"':"")+'><button class="ncard-p'+(pic?"":" no")+'" '+at+'>'+(pic||'<span>아직 시트가 없어요</span>')+(nw?NEW_BADGE:'')+'</button>'+
      '<div class="ncard-r"><button '+at+'>'+esc((x?x.name:name)||asWord(kind))+'</button>'+(pic?'':'<button class="nb sm" data-amake="'+fpA(x?"":name)+'"'+(t?' disabled':'')+'>'+(t?(t.status==="draft"?"담았어요":"만드는 중"):"＋ 시트 만들기")+'</button>')+'</div>'+
      '<p>'+esc(x&&x.prompt||"")+'</p></div>';
  }
  function renderAssets(v){ panelSoon();
    if(aeCur&&!aeOk(aeCur))aeCur=null;
    if(aeCur){ renderAssetEdit(v); return; }
    if(asSyncAll())persistLocal();
    const list=assetList(asTab), miss=assetMissingNames(asTab);
    v.innerHTML='<div class="npage">'+(list.length||miss.length?'<div class="ngrid">'+list.map(x=>assetCardHTML(x,asTab)).join("")+miss.map(n=>assetCardHTML(null,asTab,n)).join("")+'</div>'
      :'<div class="nempty"><h2>'+(asTab==="prop"||scenes.length?'아직 '+AS_NAME[asTab]+'이(가) 없어요'.replace("이(가)",asTab==="char"?"가":"이"):'시나리오가 먼저예요')+'</h2><p>'+(asTab==="prop"||scenes.length?'‘직접 추가’로 만들 수 있어요.':'글을 쓰면 나오는 인물과 장소가 여기에 모여요.')+'</p></div>')+'</div>';
  }
  document.addEventListener("click",e=>{ if(e.target.closest("[data-goassets]")){ aeCur=null; openCastPage("assets"); renderTree(); } });
  function assetFind(kind,id){ return assetList(kind).find(x=>x.id===id); }
  let assetUpTarget=null, assetUp=null;
  // 어셋 화면에 보이는 종류(2차 메뉴에서 고른다): char | loc | prop.
  var asTab="char";
  const AS_NAME={char:"캐릭터",loc:"로케이션",prop:"소품"};
  (function(){
    const v=$("#cst-view"); if(!v)return;
    const fi=document.createElement("input"); fi.type="file"; fi.accept="image/*"; fi.multiple=true; fi.hidden=true; document.body.appendChild(fi);
    // 올린 그림은 새 버전이 되고 대표 그림으로 쓰인다(예전처럼 올리면 바로 바뀜, 예전 그림은 버전에 남음)
    const upFiles=(files,t)=>{ files=[...(files||[])].filter(f=>/^image\//.test(f.type||"")); if(!files.length||!t)return;
      files.forEach(f=>ppResizeImage(f,1600,0.86,url=>{ const x=assetFind(t.kind,t.id); if(!x)return;
        const ver=asAddVer(x,{img:url,by:"upload",name:f.name||""},true); persistLocal();
        const tab=aeTabs.find(z=>z.kind===t.kind&&z.id===t.id); if(tab)tab.view=ver.id;
        if(castView==="assets")renderAssets(v); toast(asVerNo(x,ver)+"로 올렸어요. 이제 대표 그림이에요."); })); };
    assetUp=upFiles;
    fi.addEventListener("change",()=>{ const fs=[...(fi.files||[])]; const t=assetUpTarget; fi.value=""; upFiles(fs,t); });
    v.addEventListener("dragover",e=>{ if(castView!=="assets"||!aeCur)return; const dt=e.dataTransfer&&e.dataTransfer.types; if(dt&&[...dt].includes("Files")){ e.preventDefault(); const z=v.querySelector(".ae-vers"); if(z)z.classList.add("drop"); } });
    v.addEventListener("dragleave",e=>{ const z=v.querySelector(".ae-vers"); if(z&&!v.contains(e.relatedTarget))z.classList.remove("drop"); });
    v.addEventListener("drop",e=>{ if(castView!=="assets"||!aeCur)return; const z=v.querySelector(".ae-vers"); if(z)z.classList.remove("drop");
      const f=e.dataTransfer&&e.dataTransfer.files; if(!f||!f.length)return; e.preventDefault(); upFiles(f,{kind:aeCur.kind,id:aeCur.id}); });
    v.addEventListener("click",async e=>{
      if(castView!=="assets")return;
      if(aeCur){
        if(e.target.closest("[data-aeback]")){ aeBack(); return; }
        const tx=e.target.closest("[data-aetx]"); if(tx){ e.stopPropagation(); aeCloseTab(aeTabs[+tx.dataset.aetx]); return; }
        const tb=e.target.closest("[data-aetab]"); if(tb){ const t=aeTabs[+tb.dataset.aetab]; if(t&&t!==aeCur){ aeCur=t; renderAssets(v); } return; }
        const kind=aeCur.kind, x=assetFind(kind,aeCur.id); if(!x)return;
        const cur=(x.vers||[]).find(z=>z.id===aeCur.view);
        if(e.target.closest("[data-aeup]")){ assetUpTarget={kind,id:x.id}; pickFiles(fi); return; }
        const vb=e.target.closest("[data-aever]"); if(vb){ aeCur.view=vb.dataset.aever; renderAssets(v); return; }
        if(e.target.closest("[data-aezoom]")&&cur){ openLightbox('<img alt="" src="'+cur.img+'" style="max-width:100%;max-height:100%;display:block;margin:auto">'); return; }
        if(e.target.closest("[data-aerep]")&&cur){ aeSetRep(x,cur); renderAssets(v); toast(asVerNo(x,cur)+"을 대표 그림으로 정했어요. 이 "+asWord(kind)+"이 나오는 컷 그림 요청에 이 그림이 붙어요."); return; }
        if(e.target.closest("[data-aevdel]")&&cur){ aeCur.view=""; aeDelVer(kind,x,cur); renderAssets(v); return; }
        if(e.target.closest("[data-aeai]")){ delegateAssetDesc(kind,x); return; }
        if(e.target.closest("[data-aecopy]")){ const p=String(x.imgPrompt||"").trim(); if(!p){ toast("복사할 프롬프트가 없어요.",true); return; }
          const p0=apStrip(p), full=imgPromptFull(p0); copyText(full).then(ok=>toast(ok?(full!==p0?"프롬프트를 룩 고정 문장까지 함께 복사했어요.":"프롬프트를 복사했어요."):"복사하지 못했어요.",!ok)); return; }
        if(e.target.closest("[data-aedel]")&&(await confirmDialog("‘"+(x.name||"")+"’을(를) 지울까요? 이 이름이 나오는 컷에 더 이상 자동으로 붙지 않아요.","지우기"))){
          if(kind==="char"){ projectCast.chars=projectCast.chars.filter(c=>c!==x); castCleanRels(); } else if(kind==="prop")projectMeta.props=assetList("prop").filter(l=>l!==x); else projectLocs.locs=projectLocs.locs.filter(l=>l!==x);
          persistLocal(); aeBack(); renderTree(); }
        return;
      }
      const cd=e.target.closest(".ncard"); if(!cd)return; const kind=cd.dataset.akind, mk=e.target.closest("[data-amake]"), an=e.target.closest("[data-aaddname]");
      if(mk){ const x=cd.dataset.aid&&assetFind(kind,cd.dataset.aid); await flowMakeSheets([{kind,name:mk.dataset.amake,x}]); renderAssets(v); renderTree(); return; }
      if(an){ assetAdd(kind,an.dataset.aaddname); persistLocal(); const x=assetMatch(assetList(kind),an.dataset.aaddname); if(x)aeOpen(kind,x.id); return; }
      if(e.target.closest("[data-aopen]"))aeOpen(kind,cd.dataset.aid);
    });
    v.addEventListener("input",e=>{
      if(castView!=="assets")return;
      const ef=e.target.closest("[data-aef]"); if(ef&&aeCur){ const x=assetFind(aeCur.kind,aeCur.id); if(x){ x[ef.dataset.aef]=ef.value; persistLocal(); } return; }
    });
    v.addEventListener("change",e=>{ if(castView==="assets"&&aeCur&&e.target.closest("[data-aef]"))renderTree(); });
  })();
  /* ===== 어셋 편집 화면 (인물·장소 하나씩, 컷 편집처럼) =====
     어셋 카드를 누르면 어셋 화면 자리에 열린다(팝업 아님 → 할 일 목록을 가리지 않음).
     - 위: 보고 있는 그림(크게) + 이름·묘사·프롬프트.  아래: 이 어셋의 그림 버전 V01, V02 …
     - 데이터: x.vers=[{id,img,prompt,by:"upload"|"claude"|"",site,name,ts}], x.verSel=대표 버전 id,
       x.img = 대표 그림(예전부터 컷 그림 요청·스토리보드가 읽는 칸이라 그대로 둔다), x.imgPrompt = 시트 그림용 영어 프롬프트.
     - 예전 작품: x.img만 있으면 처음 열 때 V01로 들어간다. 밖에서(Claude가 직접) x.img만 바꿔 넣어도 새 버전으로 붙는다.
     - 탭: 여러 어셋을 열어 두고 오간다. '‹ 어셋 목록'은 목록으로만 돌아가고 탭은 남는다. 고친 내용은 바로 저장(카드와 같음). */
  var aeTabs=[], aeCur=null; // var: 초기화 전에 불려도 안전하게
  function asVers(x){
    let ch=false; if(!Array.isArray(x.vers)){ x.vers=[]; ch=true; }
    if(x.img&&!x.vers.some(v=>v.img===x.img)){ x.vers.push({id:nid("av"),img:x.img,prompt:"",by:x.vers.length?"claude":"",ts:Date.now(),isNew:x.vers.length?true:undefined}); ch=true; }
    // 새 그림이 들어오면(어디서 넣었든) 가장 최근 버전이 자동으로 대표가 된다. 사용자가 '대표로 쓰기'로 고르면 다음 새 그림이 올 때까지 그대로.
    const last=x.vers[x.vers.length-1];
    if(last&&x.verLast!==last.id){
      if(x.verLast!==undefined||x.vers.length>1){ x.img=last.img; if(last.by!=="upload"&&x.vers.length>1)last.isNew=true; }
      x.verLast=last.id; ch=true; }
    const rep=x.img?x.vers.find(v=>v.img===x.img):null, sel=rep?rep.id:"";
    if((x.verSel||"")!==sel){ x.verSel=sel; ch=true; }
    return ch;
  }
  function asSyncAll(){ let ch=false; projectCast.chars.concat(projectLocs.locs,assetList("prop")).forEach(x=>{ if(x&&(x.img||Array.isArray(x.vers))&&asVers(x))ch=true; }); return ch; }
  function asRep(x){ return (x.vers||[]).find(v=>v.id===x.verSel)||null; }
  function asAddVer(x,o,makeRep){
    asVers(x);
    const v={id:nid("av"),img:o.img,prompt:String(o.prompt||"").trim(),by:o.by||"",site:o.site||"",name:o.name||"",ts:Date.now()};
    if(v.by==="claude")v.isNew=true;   // 그림 위 NEW 표시(한 번 열어 보면 사라짐)
    x.vers.push(v); x.img=v.img; x.verSel=v.id; x.verLast=v.id;   // 새 그림 = 자동으로 대표
    return v;
  }
  function asVerNo(x,v){ return verLabel((x.vers||[]).indexOf(v)+1); }
  function asWord(kind){ return kind==="char"?"인물":kind==="prop"?"소품":"장소"; }
  function aeOk(t){ return !!(t&&assetFind(t.kind,t.id)); }
  function aeOpen(kind,id){
    const x=assetFind(kind,id); if(!x)return;
    if(asVers(x))persistLocal();
    aeTabs=aeTabs.filter(aeOk);
    let t=aeTabs.find(z=>z.kind===kind&&z.id===id);
    if(!t){ t={kind,id,view:""}; const k=aeCur?aeTabs.indexOf(aeCur):-1; aeTabs.splice(k>=0?k+1:aeTabs.length,0,t); }
    aeCur=t; asTab=kind;
    if(!($("#castpage").classList.contains("show")&&castView==="assets"))openCastPage("assets"); else renderAssets($("#cst-view"));
    renderTree();
  }
  function aeBack(){ aeCur=null; aeTabs=[]; renderAssets($("#cst-view")); renderTree(); }
  function aeCloseTab(t){
    const k=aeTabs.indexOf(t); if(k<0)return; aeTabs.splice(k,1);
    if(t===aeCur){ aeCur=aeTabs[Math.min(k,aeTabs.length-1)]||null; }
    renderAssets($("#cst-view"));
  }
  // 이 어셋이 나오는 장면 (S01, S03 …)
  function aeAppear(kind,x){
    const out=[];
    scenarios.forEach(d=>(d.scenes||[]).forEach(sc=>{
      const hit=assetInScene(kind,x,sc);
      if(hit)out.push((scenarios.length>1&&epLabel(d)?epLabel(d)+" ":"")+scNo(sc.number));
    }));
    return out;
  }
  function aeWhere(v){ return v.by==="upload"?(v.site||"올린 그림"):v.by==="claude"?(v.site?"Claude · "+v.site:"Claude"):""; }
  function aeDate(ts){ if(!ts)return ""; const d=new Date(ts); return (d.getMonth()+1)+"월 "+d.getDate()+"일"; }
  function renderAssetEdit(v){
    const t=aeCur, kind=t.kind, x=assetFind(kind,t.id), w=asWord(kind);
    if(asVers(x))persistLocal();
    const vers=x.vers, rep=asRep(x);
    let cur=vers.find(z=>z.id===t.view)||rep||vers[vers.length-1]||null;
    if(cur)t.view=cur.id;
    const ap=aeAppear(kind,x), ta=(l,k,rows,ph)=>'<div class="cp-f"><label>'+l+'</label><textarea data-aef="'+k+'" rows="'+rows+'" placeholder="'+fpA(ph)+'">'+esc(x[k]||"")+'</textarea></div>';
    const h='<div class="npage"><div class="nbig" data-aid="'+x.id+'" data-akind="'+kind+'"><div class="ae-vers">'+
      (cur?'<button class="cp-pic" data-aezoom="1" title="크게 보기"><img src="'+cur.img+'" alt=""></button><div class="cp-vs">'+vers.map((z,i)=>'<button class="'+(z===cur?"on":"")+'" data-aever="'+z.id+'"><span class="im"><img src="'+z.img+'" alt=""></span>'+verLabel(i+1)+(z===rep?" · 대표":"")+'</button>').join("")+'</div>':'<button class="cp-pic no" data-aeup="1">아직 시트가 없어요</button>')+
      '<div class="cp-tools"><button data-aeup="1">그림 올리기</button>'+(cur&&cur!==rep?'<button data-aerep="1">대표로 쓰기</button>':'')+(cur?'<button data-aevdel="1">이 버전 지우기</button>':'')+'<button data-aedel="1">'+w+' 지우기</button></div></div>'+
      '<div class="cp-side"><div class="cp-f"><label>이름</label><input data-aef="name" autocomplete="off" value="'+fpA(x.name||"")+'"></div>'+
        ta("모습","prompt",7,kind==="char"?"외형, 나이, 옷, 머리":kind==="prop"?"모양, 색, 재질, 크기":"공간, 소품, 빛, 분위기")+
        '<div><button class="nb sm" data-aeai="1">✦ 모습 글 써 달라고 하기</button></div>'+
        '<details class="cp-more"><summary>프롬프트</summary>'+ta("시트 그림용 영어 문장","imgPrompt",5,"비워 두면 Claude가 모습 글을 보고 써요")+'<button class="nb sm" data-aecopy="1">복사</button>'+(cur&&cur.prompt?'<div class="cp-f"><label>이 버전에 쓴 문장</label><p>'+esc(cur.prompt)+'</p></div>':'')+'</details>'+
        (ap.length?'<p class="cp-note">나오는 장면: '+esc(ap.join(", "))+'</p>':'')+'</div></div></div>';
    v.innerHTML=h;
    // NEW 표시는 이 화면을 한 번 열어 보면 사라진다(지금 화면에는 남아 있음)
    if(vers.some(z=>z.isNew)){ vers.forEach(z=>{ delete z.isNew; }); persistLocal(); }
  }
  // 대표 그림 바꾸기 / 버전 지우기(휴지통)
  function aeSetRep(x,ver){ x.img=ver.img; x.verSel=ver.id; persistLocal(); }
  function aeDelVer(kind,x,ver){
    const pos=x.vers.indexOf(ver); if(pos<0)return;
    const wasRep=ver.id===x.verSel;
    x.vers.splice(pos,1);
    trash.unshift({tid:nid("t"),kind:"aver",label:(x.name||asWord(kind))+" "+verLabel(pos+1),ts:Date.now(),from:"어셋",pos,
      data:{assetKind:kind,assetId:x.id,assetName:x.name||"",ver,wasRep}});
    if(wasRep){ const nx=x.vers[x.vers.length-1]; if(nx){ x.img=nx.img; x.verSel=nx.id; } else { delete x.img; x.verSel=""; } }
    { const l=x.vers[x.vers.length-1]; x.verLast=l?l.id:""; }
    persistLocal(); renderTree();
    toast(verLabel(pos+1)+"을 휴지통으로 옮겼어요."+(wasRep?(x.img?" 대표 그림은 "+asVerNo(x,asRep(x))+"로 바뀌었어요.":""):""));
  }
  function aeRestoreVer(t){
    const d=t.data||{}, x=assetFind(d.assetKind,d.assetId);
    if(!x){ toast("그 "+asWord(d.assetKind)+"을 찾을 수 없어 복원할 수 없어요.",true); return false; }
    asVers(x); putBack(x.vers,d.ver,t.pos); if(d.wasRep||!x.img){ x.img=d.ver.img; x.verSel=d.ver.id; }
    { const l=x.vers[x.vers.length-1]; if(l)x.verLast=l.id; }   // 복원은 '새 그림'이 아니므로 대표를 바꾸지 않게
    if($("#castpage").classList.contains("show")&&castView==="assets")renderAssets($("#cst-view"));
    return true;
  }
  function aeTrashBody(t){
    const d=t.data||{}, v=d.ver||{};
    return { pic:'<div class="tp-thumb big" data-tplight="1"><img src="'+(v.img||"")+'" alt=""></div>',
      main:tpPath([(projectTitle||"").trim()||"이 작품","어셋",asWord(d.assetKind)+" ‘"+(d.assetName||"")+"’"])+
        '<div class="tp-desc">'+esc(t.label||"")+(d.wasRep?" (대표였던 그림)":"")+'</div>'+(v.prompt?'<div class="tp-meta">'+esc(v.prompt.slice(0,140))+'</div>':'') };
  }
  // 새 그림 맡기기: 할 일 목록에 담는다. 결과 {"img":"data:image/…","prompt":"영어 프롬프트","site":"모델"} 또는 {"imgs":[…]}
  async function delegateAssetImg(kind,x){
    if(!(await ctNeedCloud()))return;
    if(ctasks.some(t=>(t.status==="pending"||t.status==="draft")&&t.kind==="assetimg"&&t.assetId===x.id&&t.projectId===curProjectId)){ openTodo(); toast("이미 할 일 목록에 있어요."); return; }
    saveActiveFromUI(); persistLocal();
    const w=asWord(kind), ap=aeAppear(kind,x), rep=asRep(x), en=lookFixedEn();
    const prompt="[작품] "+((projectTitle||"").trim()||"(제목 없음)")+(projectMeta.logline?"\n로그라인: "+projectMeta.logline:"")+
      "\n\n["+w+"] "+x.name+"\n묘사: "+(String(x.prompt||"").trim()||"(없음 — 대본을 읽고 정함)")+
      "\n프롬프트: "+(String(x.imgPrompt||"").trim()||"(비어 있음 — 묘사로 영어 프롬프트를 새로 씀)")+
      (en?"\n\n[작품 룩 고정 문장 — 프롬프트 끝에 그대로 붙임]\n"+en:"")+
      (ap.length?"\n\n[나오는 장면] "+ap.join(", "):"")+
      (rep?"\n\n[지금 대표 그림 "+asVerNo(x,rep)+"] refImgs 1장. 얼굴·의상·공간을 이어 가는 참고로 쓴다(메모에 다르게 하라는 말이 있으면 메모대로).":"");
    const guide=(kind==="char"
      ?"이 인물의 캐릭터 시트 그림을 새로 만든다(Higgsfield 등 그림 생성). 한 장에 정면·측면·뒷모습 전신과 얼굴 클로즈업, 무늬 없는 밝은 단색 배경, 글자 없이. 16:9 가로."
      :kind==="prop"?"이 소품의 시트 그림을 새로 만든다(Higgsfield 등 그림 생성). 같은 물건을 정면·측면·클로즈업으로, 무늬 없는 밝은 단색 배경, 손·사람 없이, 설명 글자 없이. 16:9 가로."
      :"이 장소의 로케이션 시트 그림을 새로 만든다(Higgsfield 등 그림 생성). 같은 공간을 와이드 한 컷과 다른 앵글 2~3개로, 사람 없이, 글자 없이. 16:9 가로.")+
      " 프롬프트 칸이 있으면 그대로 쓰고, 비어 있으면 묘사를 영어 프롬프트로 쓴다. 룩 고정 문장이 있으면 끝에 그대로 붙인다(화면비·해상도 말은 넣지 않음)."+
      " 만든 그림은 긴 변 1600px 이하 JPEG data URL로 넣는다. 새 그림은 새 버전(V..)으로 들어가고, 대표 그림은 사용자가 고른다. 사용자 메모가 있으면 지침보다 우선.";
    const refs=[]; if(rep){ try{ refs.push(await aeSmall(rep.img,1024)); }catch(_){} }
    await ctAdd({kind:"assetimg",assetKind:kind,assetId:x.id,assetName:x.name,projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",
      title:((projectTitle||"").trim()||"작품")+" · "+w+" ‘"+x.name+"’ 새 그림",guide,prompt,refImgs:refs,
      output:"JSON 객체 {\"img\": \"data:image/jpeg;base64,…\", \"prompt\": \"실제로 쓴 영어 프롬프트\", \"site\": \"만든 곳·모델(예: Higgsfield seedream)\"} — 여러 장이면 {\"imgs\": [ {…}, {…} ]}"});
  }
  function aeSmall(src,max){ return new Promise((res,rej)=>{ const im=new Image(); im.onload=()=>{ let w=im.width,h=im.height; const s=Math.min(1,max/Math.max(w,h)); w=Math.round(w*s); h=Math.round(h*s);
    const cv=document.createElement("canvas"); cv.width=w; cv.height=h; cv.getContext("2d").drawImage(im,0,0,w,h); res(cv.toDataURL("image/jpeg",0.85)); }; im.onerror=rej; Lazy.real(src).then(u=>{ im.src=u; }); }); }
  function applyAssetImgTask(t){
    const r=t.result||{}, list=(Array.isArray(r.imgs)?r.imgs:[r]).filter(z=>z&&/^data:image\//.test(String(z.img||"")));
    if(!list.length)throw new Error("Claude가 보낸 그림이 없어요.");
    let added=[];
    const pick=arr=>{ const x=(arr||[]).find(y=>y.id===t.assetId);
      if(!x)throw new Error("그 "+asWord(t.assetKind)+"을 찾을 수 없어요(지워졌을 수 있어요).");
      list.forEach(z=>{ const v=asAddVer(x,{img:z.img,prompt:z.prompt,by:"claude",site:z.site||""}); added.push(asVerNo(x,v)); });
      if(!String(x.imgPrompt||"").trim()){ const p=list.map(z=>String(z.prompt||"").trim()).find(Boolean); if(p)x.imgPrompt=p; }
      return x; };
    if(t.projectId===curProjectId){ const x=pick(assetList(t.assetKind)); persistLocal();
      const tab=aeTabs.find(z=>z.id===x.id); if(tab)tab.view=x.vers[x.vers.length-1].id;
      if($("#castpage").classList.contains("show")&&castView==="assets")renderAssets($("#cst-view")); }
    else { const d=readProjectData(t.projectId); if(!d)throw new Error("작품을 찾을 수 없어요.");
      pick(assetListIn(d,t.assetKind)); Store.setItem(PDATA_PREFIX+t.projectId, JSON.stringify(d)); }
    return (t.assetName||"")+" 새 그림 "+added.join(", ");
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
    mpClose();
    locView=view||"gen";
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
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
    lp.style.left=Math.max(0,sideW()+Math.round(tree.getBoundingClientRect().right)+8)+"px";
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

  /* ===== 컷 프롬프트 조립 ===== */
  function buildShotPrompt(c,sc){
    const parts=[];
    const desc=(c.description||"").trim(); if(desc)parts.push(desc);
    const cine=[];
    if((c.shot||"").trim())cine.push("샷 사이즈 "+c.shot.trim());
    if((c.angle||"").trim())cine.push("앵글 "+c.angle.trim());
    if((c.lens||"").trim())cine.push("렌즈 "+c.lens.trim());
    if((c.camera||"").trim())cine.push("카메라 "+c.camera.trim());
    if(cine.length)parts.push(cine.join(" · "));
    if((c.expression||"").trim())parts.push("표정: "+c.expression.trim());
    if((c.emotion||"").trim())parts.push("감정: "+c.emotion.trim());
    if(sc)SC_SET.forEach(x=>{ const v=scSetGet(sc,x.k); if(v&&!(x.k==="camera"&&(c.camera||"").trim()))parts.push((x.k==="look"?"룩":x.label)+": "+v); });
    const as=sceneAssets(sc);
    if(as.chars.length)parts.push("인물: "+as.chars.map(x=>x.name+(String(x.prompt||"").trim()?"("+String(x.prompt).trim()+")":"")).join(" / "));
    if(as.loc&&String(as.loc.prompt||"").trim())parts.push("장소: "+as.loc.name+"("+String(as.loc.prompt).trim()+")");
    if(as.style)parts.push("스타일: "+as.style);
    parts.push("화면비: "+frameAspect(sc).raw);
    const dlg=(c.dialogue||"").trim(); if(dlg)parts.push('대사: "'+dlg+'"');
    return parts.join("\n");
  }
  function verLabel(n){ return "V"+String(n).padStart(2,"0"); }

  /* ===== 컷 팝업 (2026-12-25 사용자 결정) =====
     따로 "편집"하는 화면은 없다. 스토리보드 위(할 일 목록 옆)에 팝업이 뜬다. 할 일 목록은 가리지 않는다.
     - 보기: 그림과 버전, 그 버전을 만들 때의 값(ver.data)을 읽기만 한다.
     - 재생성: 이때만 값을 고친다. 고친 값은 할 일에 담기고, 새 그림이 올 때 컷과 새 버전에 함께 들어간다(글과 그림이 어긋나지 않게).
     - 그림이 아직 없는 컷: 어긋날 그림이 없으니 바로 고치고 바로 저장한다. */
  const CP_SEL={
    shot:["ELS 익스트림 롱샷","LS 롱샷","FS 풀샷","MLS 미디엄 롱샷","MS 미디엄 샷","MCU 미디엄 클로즈업","CU 클로즈업","ECU 익스트림 클로즈업","OTS 어깨 너머"],
    angle:["아이레벨","로우 앵글","하이 앵글","버드아이 (위에서)","웜즈아이 (바닥에서)","더치 앵글 (기울임)"],
    lens:["14mm","24mm","35mm","50mm","85mm","135mm","매크로"],
    camera:["고정","팬","틸트","달리 인","달리 아웃","트래킹","줌 인","줌 아웃","크레인","핸드헬드"]};
  const CP_LABEL={description:"내용",shot:"사이즈",angle:"앵글",lens:"렌즈",camera:"카메라",expression:"표정",emotion:"감정",dialogue:"대사"};
  const cpEl=document.createElement("div"); cpEl.id="cutpanel";
  const cpDim=document.createElement("div"); cpDim.id="cutdim"; document.body.append(cpDim,cpEl);   // 뒤 화면을 약간 어둡게. 누르면 닫힌다
  const cpDraft=new WeakMap();   // 컷 → {memo,vals,base}. 닫았다 열어도 적던 내용이 남는다(취소하면 버림)
  var cp=null;                   // {cut,sceneId,edit}. var: 초기화 전에 renderSBBoard가 불려도 안전하게
  function cpStage(){ return ensureCutPipe(cp.cut)[swStage]; }
  function cpVerIdx(){ const st=cpStage(), n=st.versions.length; return n?Math.max(0,Math.min(typeof st._view==="number"?st._view:n-1,n-1)):-1; }
  // 이 버전의 값. 기록이 없는 예전 버전은 마지막 버전만 지금 컷의 값으로 보여 준다.
  function cpVals(k){ const L=cpStage().versions, v=L[k]; return v&&v.data?v.data:(k===L.length-1?cutData(cp.cut):null); }
  async function cpOpen(i,edit,task){
    const c=swCutArr()[i]; if(!c)return;
    const empty=!ensureCutPipe(c)[swStage].versions.length;
    if(empty&&!(cp&&cp.cut===c)&&!(await lockAsk([c],"고칠까요")))return;
    cp={cut:c,sceneId:swSceneId,edit:true};   // 새 틀: 바로 고칠 수 있게 연다(보기·고치기를 나누지 않음)
    if(!empty)cpStart(task);
    const v=cpStage().versions[cpVerIdx()]; if(v&&v.isNew){ delete v.isNew; persistLocal(); renderSBBoard(); } else cpMark();
    cpRender(); cpPlace(); cpEl.classList.add("show"); flowSoon();
  }
  // 고치기 시작: 보고 있는 버전의 값에서 출발한다. 적다 만 내용이 있으면 그대로 이어서.
  // 이 컷에 담아 둔(아직 안 보낸) 재생성 요청이 있으면 새로 만들지 않고 그것을 이어서 고친다.
  function cpTask(){ const c=cp.cut; return ctasks.find(t=>t.kind==="frames"&&t.status==="draft"&&t.projectId===curProjectId&&t.sceneId===cp.sceneId&&t.stage===swStage&&(t.items||[]).length===1&&(t.items[0].tid?t.items[0].tid===c.tid:swCutArr()[ctCutIdx(t,swCutArr(),t.items[0])]===c)); }
  function cpStart(task){ const t=task||cpTask();
    if(t){ const had=cpDraft.get(cp.cut); if(had&&had.task===t.id&&!had.ro&&t.status==="draft")return;
      const it=t.items[0], L=cpStage().versions, last=L[L.length-1], ver=L.find(v=>it.ver&&v.id===it.ver)||(it.old&&it.old!==it.key&&L.find(v=>String(v.prompt||"").trim()===it.old))||last;
      const base=cpVals(L.indexOf(ver))||cutData(cp.cut), vals=cutData(it.vals||it.was||cp.cut);
      cpDraft.set(cp.cut,{memo:t.memo||"",base,vals,ver,cam:it.cam||null,shot:it.cam&&(t.refImgs||[])[1],men:it.men,v3:!!it.cam&&t.status==="draft",task:t.id,ro:t.status!=="draft"}); return; }
    const old=cpDraft.get(cp.cut); if(old&&!old.task&&(old.memo.trim()||old.cam||CUT_F.some(x=>(old.vals[x]||"")!==(old.base[x]||""))))return;
    const k=cpVerIdx(), base=cpVals(k)||cutData(cp.cut); cpDraft.set(cp.cut,{memo:"",base,vals:Object.assign({},base),ver:cpStage().versions[k]}); }
  function cpClose(){ if(!cp)return; cp3Drop(); const d=cpDraft.get(cp.cut); if(d&&d.ro)cpDraft.delete(cp.cut); cp=null; cpEl.classList.remove("show"); cpEl.innerHTML=""; cpMark(); flowSoon(); }
  // 스토리보드 위에 크게 뜨는 팝업이라 컷 자리는 바뀌지 않는다(2026-12-25 사용자: 컷 자리가 바뀌면 시각적으로 불편). 할 일 목록은 어둡게 하지 않는다.
  cpDim.addEventListener("click",cpClose);
  function cpPlace(){ const L=$("#sw").getBoundingClientRect(); cpEl.style.setProperty("--cpl",(L.width>=760?L.left:0)+"px"); }   // 스토리보드 한가운데. 좁으면 왼쪽 메뉴까지 쓴다
  window.addEventListener("resize",()=>{ if(cp)cpPlace(); });
  function cpMark(){ const i=cp?swCutArr().indexOf(cp.cut):-1; document.querySelectorAll("#sb-grid .sb-card,#sb-grid .sb-ctrow").forEach(x=>x.classList.toggle("cpon",i>=0&&+x.dataset.i===i)); }
  // 스토리보드를 다시 그릴 때마다: 컷이 없어졌거나 장면이 바뀌었으면 닫고, 보기 중이면 새로 그린다(고치는 중에는 건드리지 않음)
  function cpSync(){
    if(!cp)return;
    if(cp.sceneId!==swSceneId||!swCutArr().includes(cp.cut)){ cpClose(); return; }
    const has=cpStage().versions.length>0;
    const d=cpDraft.get(cp.cut), n=cpStage().versions.length, idle=d&&!d.task&&!d.memo.trim()&&!d.cam&&!CUT_F.some(x=>(d.vals[x]||"")!==(d.base[x]||""));
    if(has&&(!d||idle&&n!==cp.n)){ delete cpStage()._view; cpDraft.delete(cp.cut); cpStart(); cpRender(); }   // 새 그림이 오면 그 그림으로
    else if(has?cp.n!==n:!cpEl.querySelector("[data-cpempty]"))cpRender();
    flowSoon();
    cpMark();
  }
  function cpTitle(){ const a=active(), sc=a&&a.scenes.find(x=>x.id===cp.sceneId); return (sc?scNo(sc.number)+" · ":"")+cutNo(cp.cut.number); }
  function cpHead(){ const t=cpEl.querySelector(".cp-t"); if(t)t.textContent=cpTitle(); }
  function cpField(k,v,was){
    const ch=was!=null&&String(v||"")!==String(was||""), lab='<label>'+CP_LABEL[k]+(was!=null?'<i'+(ch?'':' hidden')+'>지금 '+esc(was||"없음")+'</i>':'')+'</label>';
    let f;
    if(CP_SEL[k]){ const L=CP_SEL[k], hit=L.find(x=>x===v||x.split(" ")[0]===v), cur=hit||v||"";
      f='<select data-cpf="'+k+'"><option value="">—</option>'+(cur&&!hit?'<option selected value="'+fpA(v)+'">'+esc(v)+'</option>':'')+
        L.map(x=>'<option value="'+fpA(x===hit?v:x)+'"'+(x===hit?" selected":"")+'>'+esc(x)+'</option>').join("")+'</select>'; }
    else f=k==="description"?'<textarea rows="3" data-cpf="'+k+'">'+esc(v||"")+'</textarea>':'<input data-cpf="'+k+'" autocomplete="off" value="'+fpA(v||"")+'">';
    return '<div class="cp-f'+(CP_SEL[k]?"":" w")+(ch?" ch":"")+'">'+lab+f+'</div>';
  }
  // 세부 값은 접어 둔다(열어 둔 것은 다시 그려도 열린 채로)
  function cpMore(html){ return '<details class="cp-more"'+(cpEl._more?" open":"")+'><summary>사이즈·앵글·길이</summary><div class="cp-g">'+html+'<div class="cp-f"><label>길이(초)</label><input type="number" min="1" max="99" data-cpdur value="'+(normSec(cp.cut.duration)||"")+'" placeholder="'+CUT_DEF_DUR+'"></div></div></details>'; }
  function cpTools(){ const c=cp.cut; return '<div class="cp-tools">'+[["up","그림 올리기"],["g3","3D Previz"],["lock",c.locked?"잠금 풀기":"잠그기"],["off",c.off?"다시 켜기":"꺼 두기"],["trash","휴지통으로"]].map(x=>'<button data-cp="'+x[0]+'">'+x[1]+'</button>').join("")+'</div>'; }
  function cpRender(){
    cp3Drop(); cp.n=cpStage().versions.length;
    const st=cpStage(), L=st.versions, k=cpVerIdx(), ver=L[k], c=cp.cut, d=cp.edit&&L.length?cpDraft.get(c):null;
    const n=swCutArr().length, i=swCutArr().indexOf(c), top=cpEl.querySelector(".cp-b"), keep=top?top.scrollTop:0, same=cpEl._cut===c&&cpEl._edit===cp.edit;
    const pic=ver?'<button class="cp-pic" data-cp="zoom" title="크게 보기">'+(ver.svg||"")+'</button>':"";
    let body, foot;
    if(!L.length){   // 그림 없는 컷
      const v=cutData(c);
      body='<div class="cp-l">'+(g3Img(c)?'<div class="cp-pv"><img alt="3D 화면" src="'+g3Img(c)+'"></div>':'<div class="cp-pic no">아직 그림이 없어요</div>')+cpTools()+'</div><div class="cp-side" data-cpempty="1">'+cpField("description",v.description)+cpMore(CUT_F.filter(x=>x!=="description").map(x=>cpField(x,v[x])).join(""))+'</div>';
      foot=cpTask()?'<button class="cp-main" data-cp="close">확인</button>':'<button class="cp-main" data-cp="first">✦ 그림 만들기</button>';
    } else if(d){
      const dv=L.includes(d.ver)?d.ver:ver;
      body='<div class="cp-l">'+(swStage==="video"?'<button class="cp-pic" data-cp="zoom" title="크게 보기">'+(dv.svg||"")+'</button>':camHTML(d,dv.svg||""))+
          '<div class="cp-vs">'+L.map((x,z)=>'<button class="'+(x===dv?"on":"")+'" data-cpv="'+z+'"><span class="im">'+(x.svg||"")+'</span>'+verLabel(z+1)+(z===L.length-1?" · 대표":"")+'</button>').join("")+'</div>'+cpTools()+'</div>'+
        '<div class="cp-side">'+(d.ro?'<p class="cp-note">이미 전달한 요청이에요. 고치려면 할 일 목록에서 되돌리기를 눌러 주세요.</p>':'')+'<div class="cp-f"><label>바꾸고 싶은 점</label><textarea rows="4" data-cpmemo placeholder="비워도 돼요. 예: 휴대폰을 더 꽉 쥐게">'+esc(d.memo)+'</textarea></div>'+
          cpField("description",d.vals.description,d.base.description||"")+cpMore(CUT_F.filter(x=>x!=="description"&&(x!=="lens"||d.ro||!d.cam&&!camTwo(d))).map(x=>cpField(x,d.vals[x],d.base[x]||"")).join(""))+'</div>';
      foot=d.ro?'<span class="cp-note">이미 전달한 요청이에요. 고치려면 할 일 목록에서 되돌리기를 눌러 주세요.</span><button class="cp-main" data-cp="close">닫기</button>'
        :'<button class="cp-no" data-cp="cancel">취소</button><button class="cp-main" data-cp="ok">'+(d.task?"고친 내용 저장":"✦ 그림 다시 만들기")+'</button>';
    } else {
      const v=cpVals(k);
      body='<div class="cp-l">'+pic+'<div class="cp-vs">'+L.map((x,z)=>'<button class="'+(z===k?"on":"")+'" data-cpv="'+z+'">'+'<span class="im">'+(x.svg||"")+'</span>'+verLabel(z+1)+(z===L.length-1?" · 대표":"")+'</button>').join("")+'</div></div><div class="cp-i">'+
        (v?'<div class="cp-d">'+esc(v.description||"")+'</div>'+(v.memo?'<div class="cp-r"><span>요청한 말</span><span>'+esc(v.memo)+'</span></div>':'')+(camText(v.cam)?'<div class="cp-r"><span>고친 카메라</span><span>'+esc(camText(v.cam))+'</span></div>':'')+
            CUT_F.filter(x=>x!=="description"&&v[x]).map(x=>'<div class="cp-r"><span>'+CP_LABEL[x]+'</span><span>'+esc(v[x])+'</span></div>').join("")
          :'<div class="cp-none">이 버전은 값을 남기기 전에 만든 그림이에요.</div>')+'</div>';
      foot='<button class="cp-main" data-cp="edit">'+(cpTask()?"담은 요청 고치기":(k<L.length-1&&v?verLabel(k+1)+"에서 ":"")+"재생성")+'</button>';
    }
    cpEl.innerHTML='<div class="cp-h"><span class="cp-t">'+esc(cpTitle())+'</span><button data-cp="prev" title="이전 컷"'+(i<=0?" disabled":"")+'>←</button><button data-cp="next" title="다음 컷"'+(i>=n-1?" disabled":"")+'>→</button><button data-cp="close" title="닫기" aria-label="닫기">✕</button></div>'+
      '<div class="cp-b">'+body+'</div><div class="cp-foot">'+foot+'</div>';
    cpEl.classList.toggle("one",!L.length); cpEl.classList.toggle("two",!!d&&camTwo(d));
    if(d&&d.ro)cpEl.querySelectorAll("input,select,textarea").forEach(x=>x.disabled=true);
    if(cpEl.querySelector(".cp-3d"))cp3Open();
    cpEl._cut=c; cpEl._edit=cp.edit; if(same)cpEl.querySelector(".cp-b").scrollTop=keep;
    const on=cpEl.querySelector(".cp-vs .on"); if(on)on.parentNode.scrollLeft=on.offsetLeft-60;
  }
  /* ----- 카메라 고치기 (2026-12-25 사용자 요청) -----
     영상 생성의 3D Previz에서 카메라 화면만 가져와, 그 화면을 보면서 렌즈·틸트·패닝·회전만 고친다(무대·타임라인·움직임은 없음).
     무엇을 보여 주나(cp3Src): ① 이 컷에서 잡아 둔 3D ② 같은 장면의 다른 컷에 있는 블렌더 공간(이 컷 번호의 카메라가 있으면 그것으로, 없으면 그림의 인물·배경과 맞는 자리를 찾아서) ③ 둘 다 없으면 컷 그림에서 인물 자리를 찾아 마네킹으로.
     고친 카메라 d.cam={p,t,r,mm,v:{mm,t,p,r},src}. 여기서 고른 렌즈가 곧 컷의 렌즈 칸(d.vals.lens)이라 아래 렌즈 칸은 감춘다. 영상 생성의 3D 장면(c.pv)은 건드리지 않는다. 재생성에 담으면 3D 화면 그림(d.shot)이 구도 기준으로 함께 간다. */
  const CAM_F=[["t","틸트",-60,60],["p","패닝",-90,90],["r","회전",-45,45]], CAM_MM=CP_SEL.lens.map(x=>parseFloat(x)).filter(Boolean);
  let cp3=null;   // 열린 카메라 화면 {pv,d,src,ok}
  function camVal(k,v){ v=Math.round(v); return !v?"0°":(k==="t"?(v>0?"위":"아래"):k==="p"?(v>0?"오른쪽":"왼쪽"):(v>0?"시계":"반시계"))+" "+Math.abs(v)+"°"; }
  function camText(m){ const v=m&&m.v; return v?CAM_F.filter(([k])=>v[k]).map(([k,n])=>n+" "+camVal(k,v[k])).join(" · "):""; }   // 렌즈는 컷의 렌즈 칸에 적힌다
  function camLenses(mm){ return [...new Set(CAM_MM.concat(mm))].sort((a,b)=>a-b); }
  function cp3Drop(){ const m=cp3; if(!m)return; cp3=null; if(!m.pv)return; try{ if(m.ok&&m.d.cam&&!m.d.ro)m.d.shot=m.pv.still(0); }catch(e){ console.warn("[카메라]",e); } m.pv.destroy(); }
  function cp3Src(){ const c=cp.cut, own=c.pv&&c.pv.data; if(own)return {id:"own",data:own};
    const arr=swCutArr(), i=arr.indexOf(c), near=arr.map((k,j)=>({k,j})).filter(x=>x.k!==c&&x.k.pv&&g3Sets(x.k.pv.data).length).sort((a,b)=>Math.abs(a.j-i)-Math.abs(b.j-i))[0];
    return near?{id:"set",data:near.k.pv.data,name:new RegExp("C0*"+c.number+"(?![0-9])","i")}:{id:"fit",data:{v:2,dur:5,items:[],cam:{mm:35,move:"still",k:[{u:0,p:[0,1.5,4],t:[0,1.2,0]}]}},fit:true}; }
  function cp3Paint(v){ const m=cp3; if(!m||!m.ok)return; const had=m.d.cam; m.d.cam=m.pv.cam();
    if(m.d.cam){ m.d.cam.src=m.src; m.d.vals.lens=v.mm+"mm"; } else if(had){ delete m.d.shot; m.d.vals.lens=m.d.base.lens||""; }
    CAM_F.forEach(([k])=>{ const i=cpEl.querySelector('[data-cam="'+k+'"]'), t=cpEl.querySelector('[data-camv="'+k+'"]'); i.value=v[k]; t.textContent=camVal(k,v[k]); t.classList.toggle("ch",!!Math.round(v[k])); });
    const l=cpEl.querySelector("[data-camlens]"); if(+l.value!==v.mm||!l.options.length)l.innerHTML=camLenses(v.mm).concat(m.mm).filter((x,i,a)=>a.indexOf(x)===i).sort((a,b)=>a-b).map(x=>'<option value="'+x+'"'+(x===v.mm?" selected":"")+'>'+x+'mm</option>').join("");
    cpEl.querySelector('[data-cp="camreset"]').hidden=!m.d.cam; }
  function cp3Lens(mm){ const m=cp3; if(!m||!m.ok)return; cp3Paint(m.pv.turn({mm})); }
  const cp3Seat=new Map();   // 그림 → 블렌더 공간에서 찾은 자리(다시 열 때 또 찾지 않게)
  async function cp3Open(){
    const box=cpEl.querySelector(".cp-3d"), d=cp&&cpDraft.get(cp.cut); if(!box||!d)return; const m=cp3={d,pv:null,ok:false}, live=()=>cp3===m, say=t=>{ if(live())box.querySelector(".cp-3w").textContent=t; };
    const sc=(x=>x&&x.scenes.find(s=>s.id===cp.sceneId))(active()), L=cpStage().versions, ver=L.includes(d.ver)?d.ver:repVer(cpStage()), pic=frameDataURI((ver&&ver.svg)||""), src=cp3Src(); m.src=src.id;
    try{
      if(!window.Previz)await loadScript("../js/vendor/three-pv.min.js"); if(!window.Previz)await loadScript("js/previz.js"); if(!live())return;
      if(!window.Previz||!window.THREE)throw new Error("3D 화면을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.");
      const names=assetNames(sc.characters), said=names.filter(n=>((cp.cut.description||"")+(cp.cut.dialogue||"")).includes(n)), fit=src.fit?await g3Match(pic,[],said.length?said:names,sc,say):null; if(!live())return;
      m.pv=Previz.mount(box.querySelector(".cp-3v"),src.data,{simple:true,ratio:frameAspect(sc).r,load:g3Load,onTurn:cp3Paint,onLens:s=>{ const c=m.pv.turn({}).mm, L=camLenses(c), n=L[L.indexOf(c)+s]; if(n)cp3Lens(n); }});
      const old=ver&&ver.data&&ver.data.cam, from=how=>old&&!src.fit&&how!=="pic"&&old.src===src.id?old:null, id=how=>how==="pic"?"pic":src.id;   // 이 버전을 만든 카메라에서 이어서
      const key=pic.length+pic.slice(-200)+(src.id==="set"?g3Sets(src.data).map(i=>i.mid):""), memo=cp3Seat.get(key)||{}; let lost=null; cp3Seat.set(key,memo);
      const how=await m.pv.begin({name:src.name,fit,from,names,memo,now:how=>d.cam&&d.cam.src===id(how)?d.cam:null,
        match:async men=>{ if(memo.m)return memo.m; const f=n=>men.some(m=>m.name===n); try{ return memo.m=await g3Match(pic,men,names,sc,say,said.filter(f)); }catch(e){ lost=e; return null; } },locate:(q,o)=>PvMatch.locate(q.im,q.P,o),mm:(d.vals.lens||"")!==(d.base.lens||"")&&parseFloat(d.vals.lens)||0}); if(!how||!live())return; m.src=id(how);
      if(how==="near"&&src.id==="set"){ console.warn("[카메라]",lost||"맞는 자리를 찾지 못함"); toast(lost&&!/사람/.test(lost.message||"")?"그림에 맞추지 못해 그림과 다른 자리에서 시작해요. 인터넷 연결을 확인하고 다시 열어 주세요.":lost?"그림에서 사람을 찾지 못해 그림과 다른 자리에서 시작해요.":"그림과 맞는 자리를 찾지 못해 다른 자리에서 시작해요."); }
      m.men=m.pv.men().map(i=>(G3_COL[i.c]||i.c)+" = "+(i.name||"인물")); m.ok=true; box.classList.add("on"); const now=m.pv.turn({}); m.mm=m.pv.reset().mm; cp3Paint(m.pv.turn(now)); cpEl.querySelectorAll(".cam-row :disabled").forEach(x=>x.disabled=false);
    }catch(e){ console.warn("[카메라]",e); if(!live())return; const t=String(e&&e.message||""); d.v3=false; cpRender(); toast(src.fit&&/사람/.test(t)?"이 "+cutWord()+"은 3D 장면이 없고 그림에서 사람도 찾지 못했어요. 바꾸고 싶은 점에 적어 주세요.":/[가-힣]/.test(t)?t:"3D 화면을 열지 못했어요. 크롬이나 엣지에서 열어 주세요.",true); }
  }
  // 카메라를 고칠 때는 왼쪽 = 스토리보드 그림, 오른쪽 = 3D 카메라 화면(2026-12-25 사용자: 가로로 나란히 보면서 고치기)
  function camTwo(d){ return swStage!=="video"&&(d.ro?!!d.shot:!!d.v3); }
  function camHTML(d,pic){
    const two=camTwo(d), left='<div class="cp-pw"><button class="cp-pic" data-cp="zoom" title="크게 보기">'+pic+'</button>'+(two||d.ro?'':'<button class="cam-b" data-cp="cam">'+(d.cam?"고친 카메라 보기":"카메라 고치기")+'</button>')+'</div>';
    if(!two)return left;
    if(d.ro)return left+'<div class="cp-pic"><img alt="고친 카메라 화면" src="'+esc(d.shot)+'"></div>';
    return left+'<div class="cp-pic cp-3d"><div class="cp-3v"></div><span class="cp-3w">3D 화면을 여는 중…</span><button class="cam-b" data-cp="pic">접기</button><button class="cam-b l" data-cp="camreset" hidden>처음으로</button></div>'+
      '<div class="cam-row"><label><span>렌즈</span><select data-camlens disabled></select></label>'+CAM_F.map(([k,n,lo,hi])=>'<label><span>'+n+'</span><input type="range" data-cam="'+k+'" min="'+lo+'" max="'+hi+'" step="1" value="0" disabled><i data-camv="'+k+'">0°</i></label>').join("")+'</div>'; }
  // 할 일에 함께 보낼 것: [지금 그림, 고친 3D 카메라 화면]
  async function camRefs(svg,shot){ const a=await vgJpg(frameDataURI(svg)); return a&&shot?[a,shot]:null; }
  function cpRead(el){ return String(el.value||"").trim(); }
  // 그림 없는 컷: 바로 저장
  function cpSaveNow(k,v){ const c=cp.cut; if(String(c[k]||"").trim()===v)return; c[k]=v; c.prompt=buildShotPrompt(c,sceneOfCut(c)); persistLocal(); renderSBBoard(); renderCuts();
    const t=cpTask(); if(t)delegateFrames([swCutArr().indexOf(c)],{task:t,memo:t.memo}); }   // 이미 담아 둔 생성 할 일에도 바로 반영
  cpEl.addEventListener("toggle",e=>{ if(e.target.classList.contains("cp-more"))cpEl._more=e.target.open; },true);
  function cpOnInput(e){
    if(!cp)return;
    if(e.target.dataset.cpdur!=null){ if(e.type==="change"){ const c=cp.cut; lockAsk([c],"길이를 바꿀까요").then(ok=>{ if(ok){ c.duration=normSec(e.target.value); persistLocal(); renderSBBoard(); tlSoon(); } e.target.value=c.duration||""; }); } return; } const d=cpDraft.get(cp.cut), f=e.target.closest("[data-cpf]");
    if(e.target.dataset.camlens!=null){ cp3Lens(+e.target.value); return; }
    if(e.target.dataset.cam){ if(cp3&&cp3.ok&&!cp3.d.ro)cp3Paint(cp3.pv.turn({[e.target.dataset.cam]:+e.target.value})); return; }
    if(e.target.closest("[data-cpmemo]")){ if(d)d.memo=e.target.value; return; }
    if(!f)return;
    if(!cpStage().versions.length){ if(e.type==="change")cpSaveNow(f.dataset.cpf,cpRead(f)); return; }
    if(!d)return;
    const k=f.dataset.cpf; d.vals[k]=cpRead(f);
    const w=f.closest(".cp-f"), ch=d.vals[k]!==String(d.base[k]||""), i=w.querySelector("label i"); w.classList.toggle("ch",ch); if(i)i.hidden=!ch;
  }
  cpEl.addEventListener("input",cpOnInput); cpEl.addEventListener("change",cpOnInput);
  cpEl.addEventListener("click",async e=>{
    const vb=e.target.closest("[data-cpv]"), b=e.target.closest("[data-cp]"); if(!cp)return;
    if(vb){ const k=+vb.dataset.cpv, d=cpDraft.get(cp.cut); cpStage()._view=k;
      if(d&&!d.ro){ const base=cpVals(k)||cutData(cp.cut), vals=Object.assign({},base); CUT_F.forEach(x=>{ if((d.vals[x]||"")!==(d.base[x]||""))vals[x]=d.vals[x]; }); Object.assign(d,{ver:cpStage().versions[k],base,vals,cam:null,shot:null,v3:false}); cpRender(); } const v=cpStage().versions[cpVerIdx()]; if(v&&v.isNew){ delete v.isNew; persistLocal(); } renderSBBoard(); return; }
    if(!b)return;
    const a=b.dataset.cp, i=swCutArr().indexOf(cp.cut);
    if(a==="close")cpClose();
    else if(a==="prev"||a==="next"){ const k=i+(a==="next"?1:-1); await cpOpen(k); const x=$("#sb-grid").querySelector('[data-i="'+k+'"]'); if(x)x.scrollIntoView({block:"nearest"}); }
    else if(a==="zoom")sbLightbox(i);
    else if(a==="up")sbUpPick([i]);
    else if(a==="g3")sbG3(i);
    else if(a==="trash")sbTrashCut(i);
    else if(a==="lock"||a==="off"){ const c=cp.cut, k=a==="lock"?"locked":"off"; if(c[k])delete c[k]; else c[k]=true; persistLocal(); renderSBBoard(); tlSoon(); cpRender(); }
    else if(a==="cam"||a==="pic"){ cpDraft.get(cp.cut).v3=a==="cam"; cpRender(); }
    else if(a==="camreset"){ if(cp3&&cp3.ok){ cp3Paint(cp3.pv.reset()); } }
    else if(a==="edit"){ cpStart(); cp.edit=true; cpRender(); cpEl.querySelector("[data-cpmemo]").focus({preventScroll:true}); }
    else if(a==="cancel"){ const k=cpDraft.get(cp.cut); cpDraft.delete(cp.cut); if(k&&k.task)cpClose(); else { cp.edit=false; cpRender(); } }
    else if(a==="first"||a==="ok")cpSubmit(b);
  });
  cpEl.addEventListener("keydown",e=>{ if(e.isComposing||e.keyCode===229||e.key!=="Enter"||e.shiftKey||!cp||!e.target.closest("[data-cpmemo]"))return; e.preventDefault(); const b=cpEl.querySelector('[data-cp="ok"]'); if(b)cpSubmit(b); });
  function cpSubmit(btn){
    const c=cp.cut, d=cpStage().versions.length?cpDraft.get(c):null; if(d&&cp3&&cp3.ok&&d.cam){ d.shot=cp3.pv.still(0); d.men=cp3.men; }
    const o=d?{memo:d.memo.trim(),vals:Object.assign({},d.vals),ver:d.ver,cam:swStage!=="video"&&d.cam&&d.shot?d.cam:null,shot:d.shot,men:d.men}:{};
    const idx=()=>swCutArr().indexOf(c), done=()=>{ cpDraft.delete(c); if(cp&&cp.cut===c)cpClose(); };   // 담았으면 닫아서 할 일 목록에 들어간 것이 바로 보이게
    if(d&&d.task){ if(d.ro)return; const t=ctasks.find(x=>x.id===d.task);
      if(!t){ toast("이 할 일은 목록에서 지워졌어요. 새로 담으려면 재생성을 눌러 주세요.",true); cpDraft.delete(c); cpClose(); return; }
      delegateFrames([idx()],Object.assign(o,{task:t})).then(ok=>{ if(ok){ done(); toast("담은 요청을 고쳤어요."); } }); return; }
    openRoute(btn,cutNo(c.number)+" "+stageLabel(swStage),{
      todo:async()=>{ if(await delegateFrames([idx()],o))done(); },
      api:async()=>{ if(await sbGen(idx(),false,o))done(); } });
  }
  /* ===== 외부 그림 올리기 (Higgsfield·Flova·뉴테이크·탑뷰 등에서 만든 그림 → 컷의 새 버전) =====
     - 올린 그림은 컷의 지금 단계(콘티/스틸/클립)에 새 버전으로 추가된다. 가장 최근 버전이 대표.
     - 링크가 아니라 파일(data:image)로 버전 안에 저장 → 클라우드 동기화가 Storage 버킷에 파일로 떼어 올린다(cloud.js externalize).
     - 버전 형식: {id, svg:'<img class="up-img" src="data:…">', prompt:쓴 프롬프트, ts, by:"upload", src:{site,file,w,h,bytes}}
       (svg 칸에 <img>를 넣어 기존 화면·휴지통·크게 보기가 그대로 보여 준다. 새 칸은 선택 사항이라 데이터 버전은 그대로.)
     - 큰 그림은 긴 변 2560px JPG로 줄여 저장(무료 창고 1GB·파일 50MB 한도 고려). 50MB 넘는 파일은 받지 않는다. */
  const ZOOM_ICON='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5M8 10.5h5M10.5 8v5"/></svg>';
  /* ===== 컷 잠금·끄기 (2026-12-17 사용자 요청) =====
     c.locked = 잠긴 컷: 앱에서 고치거나(편집·재생성·그림 올리기·휴지통·칸 고치기) Claude에게 맡길 때 한 번 더 묻는다.
       Claude 결과도 사용자가 확인한 컷에만 넣는다: 맡길 때 확인 → 할 일 t.lockOk=[컷 번호] (컷 다시 만들기는 t.lockOkAll),
       또는 Claude가 대화에서 사용자에게 확인받고 결과 항목에 "confirmed": true. 확인 안 된 잠긴 컷은 그대로 두고 건너뛴다.
       전달할 때 그 작품의 잠긴 컷 목록이 할 일 t.locks로 함께 가서 Claude도 안다.
     c.off = 꺼 둔 컷: 지우지 않고 흐리게. 타임라인 재생·길이와, 고르지 않고 한꺼번에 하는 그림 일에서 빠진다. 다시 누르면 돌아온다. */
  const LOCK_ICON='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  const UNLOCK_ICON='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/></svg>';
  const OFF_ICON='<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/><path d="M6.4 6.4l11.2 11.2"/></svg>';
  function cutFlagsHTML(c,i){
    const cw=cutWord();
    return '<div class="cut-flags">'+
      '<button class="cut-flag'+(c.off?" on":"")+'" data-flag="off" data-fi="'+i+'" title="'+(c.off?"다시 켜기":"끄기 — 지우지 않고 꺼 둬요. 타임라인 재생과 한꺼번에 하는 그림 일에서 빠져요")+'" aria-label="'+(c.off?"다시 켜기":"끄기")+'">'+OFF_ICON+'</button>'+
      '<button class="cut-flag'+(c.locked?" on":"")+'" data-flag="lock" data-fi="'+i+'" title="'+(c.locked?"잠금 풀기":"잠그기 — 잠긴 "+cw+"은 고치거나 Claude에게 맡길 때 한 번 더 물어봐요")+'" aria-label="'+(c.locked?"잠금 풀기":"잠그기")+'">'+(c.locked?LOCK_ICON:UNLOCK_ICON)+'</button>'+
    '</div>';
  }
  function cutFlagBind(root){
    root.querySelectorAll("[data-flag]").forEach(b=>{
      ["mousedown","dragstart"].forEach(t=>b.addEventListener(t,e=>e.stopPropagation()));
      b.addEventListener("click",e=>{ e.stopPropagation(); e.preventDefault();
        const c=swCutArr()[+b.dataset.fi]; if(!c)return; const lock=b.dataset.flag==="lock", k=lock?"locked":"off";
        if(c[k])delete c[k]; else c[k]=true;
        persistLocal(); renderSBBoard(); if(selectedSceneId===swSceneId&&typeof renderCuts==="function")renderCuts(); if(typeof tlSoon==="function")tlSoon();
        const n=cutNo(c.number);
        toast(lock?(c.locked?n+"을 잠갔어요. 고치거나 Claude에게 맡길 때 한 번 더 물어봐요.":n+" 잠금을 풀었어요.")
                  :(c.off?n+"을 꺼 뒀어요. 타임라인 재생에서 빠져요.":n+"을 다시 켰어요."));
      }); });
  }
  // 잠긴 컷 확인. list = 컷 객체들, what = "편집할까요" 같은 말. 확인하면(또는 잠긴 컷이 없으면) true
  async function lockAsk(list,what){
    const L=(list||[]).filter(c=>c&&c.locked); if(!L.length)return true;
    return confirmDialog("잠긴 "+cutWord()+"이에요 ("+L.map(c=>cutNo(c.number)).join(", ")+").\n그래도 "+what+"?","그래도 하기");
  }
  // 여러 컷 일: 잠긴 컷이 섞여 있으면 "함께 하기 / 빼고 하기"를 묻는다. → {idxs, ok:[잠긴 컷 중 확인한 번호]} | null(취소)
  async function lockFilter(idxs,arr,what){
    const L=idxs.filter(i=>arr[i]&&arr[i].locked); if(!L.length)return {idxs,ok:[]};
    const names=L.map(i=>cutNo(arr[i].number)).join(", "), cw=cutWord();
    if(L.length===idxs.length)return (await confirmDialog("잠긴 "+cw+"이에요 ("+names+").\n그래도 "+what+"?","그래도 하기"))?{idxs,ok:L.map(i=>arr[i].number)}:null;
    if(await confirmDialog("잠긴 "+cw+"이 섞여 있어요 ("+names+").\n잠긴 "+cw+"도 함께 "+what+"?","함께 하기","잠긴 "+cw+" 빼고"))return {idxs,ok:L.map(i=>arr[i].number)};
    return {idxs:idxs.filter(i=>!L.includes(i)),ok:[]};
  }
  // 칸 고치기(글칸·길이 입력)도 잠긴 컷이면 처음 누를 때 한 번 묻는다
  function lockGate(el,getCut){
    el.addEventListener("focus",async()=>{ const c=getCut(); if(!c||!c.locked||el._lockOk)return;
      el.blur(); if(await lockAsk([c],"고칠까요")){ el._lockOk=true; el.focus(); } });
  }
  // Claude 결과를 이 컷에 넣어도 되는지(잠긴 컷은 사용자가 확인한 경우만)
  function lockPass(t,c,x){ return !c||!c.locked||!!t.lockOkAll||(t.lockOk||[]).some(n=>String(n)===String(c.number))||!!(x&&x.confirmed===true); }
  const UP_ICON='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 14v4.5a1.5 1.5 0 0 0 1.5 1.5h11a1.5 1.5 0 0 0 1.5-1.5V14"/></svg>';
  const UP_MAX_IN=50*1024*1024, UP_KEEP=3*1024*1024, UP_EDGE=2560, UP_SITE_KEY="epicrew_upload_site";
  let sbUp={items:[],targets:null,stage:"storyboard",sceneId:null};
  function upSrcLabel(v){ const s=(v&&v.src&&v.src.site)||""; return s||"올린 그림"; }
  function upFmtBytes(n){ return n>=1048576?(n/1048576).toFixed(n>=10485760?0:1)+"MB":Math.max(1,Math.round(n/1024))+"KB"; }
  function upReadURL(file){ return new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(fr.result); fr.onerror=()=>rej(fr.error); fr.readAsDataURL(file); }); }
  function upLoadImg(url){ return new Promise((res,rej)=>{ const im=new Image(); im.onload=()=>res(im); im.onerror=()=>rej(new Error("열 수 없는 그림")); Lazy.real(url).then(u=>{ im.src=u; }); }); }
  function upURLBytes(u){ const i=u.indexOf(","); return Math.round((u.length-i-1)*3/4); }
  async function upPrepare(file){
    const it={name:file.name||"그림",bytes0:file.size,prompt:"",cutIdx:0};
    if(!/^image\//.test(file.type||"")){ it.err="그림 파일이 아니에요"; return it; }
    if(file.size>UP_MAX_IN){ it.err="50MB가 넘어 올릴 수 없어요"; return it; }
    try{
      const url=await upReadURL(file), im=await upLoadImg(url);
      const ow=im.naturalWidth, oh=im.naturalHeight; it.w=ow; it.h=oh;
      const okType=/^image\/(jpeg|png|webp|gif)$/.test(file.type);
      if(okType&&file.size<=UP_KEEP&&Math.max(ow,oh)<=UP_EDGE){ it.url=url; it.bytes=file.size; return it; }
      const k=Math.min(1,UP_EDGE/Math.max(ow,oh)), w=Math.max(1,Math.round(ow*k)), h=Math.max(1,Math.round(oh*k));
      const cv=document.createElement("canvas"); cv.width=w; cv.height=h;
      const g=cv.getContext("2d"); g.fillStyle="#000"; g.fillRect(0,0,w,h); g.drawImage(im,0,0,w,h);
      let out=cv.toDataURL("image/jpeg",0.9); if(upURLBytes(out)>UP_KEEP)out=cv.toDataURL("image/jpeg",0.8);
      it.url=out; it.bytes=upURLBytes(out); it.w=w; it.h=h; it.shrunk={ow,oh}; return it;
    }catch(_){ it.err="이 형식은 열 수 없어요 (HEIC 등은 JPG·PNG로 바꿔 주세요)"; return it; }
  }
  // targets: 컷 번호 목록(인덱스). null이면 선택한 컷 → 없으면 C01부터 차례로.
  function sbUpPick(targets){
    sbUp.pickTargets=targets;
    const fi=$("#sbup-file"); if(!fi)return; pickFiles(fi);
  }
  async function sbUpOpen(files,targets){
    files=[...(files||[])]; if(!files.length)return;
    const cuts=swCutArr(); if(!cuts.length){ toast("먼저 "+cutWord()+"을 만들어 주세요.",true); return; }
    const adding=$("#sbup").classList.contains("show");
    if(!adding){
      sbUp={items:[],stage:swStage,sceneId:swSceneId};
      if(!targets){ const sel=[...sbSel].filter(i=>i<cuts.length).sort((a,b)=>a-b); targets=sel.length?sel:null; }
      sbUp.targets=targets;
    }
    files.sort((a,b)=>String(a.name).localeCompare(String(b.name),undefined,{numeric:true}));
    showBusy("그림을 읽는 중입니다…");
    try{
      for(const f of files){
        const it=await upPrepare(f); const k=sbUp.items.length, t=sbUp.targets;
        it.cutIdx=t?(t[Math.min(k,t.length-1)]):Math.min(k,cuts.length-1);
        sbUp.items.push(it);
      }
    } finally{ hideBusy(); }
    if(!adding){ const si=$("#sbup-site"); if(si)si.value=Store.getItem(UP_SITE_KEY)||""; }
    renderSbUp(); $("#sbup").classList.add("show");
  }
  function renderSbUp(){
    const cuts=swCutArr(), list=$("#sbup-list"); if(!list)return;
    const ok=sbUp.items.filter(x=>!x.err);
    $("#sbup-head").textContent="외부 그림 올리기 · "+stageLabel(sbUp.stage)+(ok.length?" "+ok.length+"장":"");
    const q=v=>esc(v).replace(/"/g,"&quot;");
    list.innerHTML=sbUp.items.map((it,k)=>'<div class="sbup-row'+(it.err?" err":"")+'" data-k="'+k+'">'+
      '<div class="sbup-th">'+(it.url?'<img src="'+it.url+'" alt="">':'<span>!</span>')+'</div>'+
      '<div class="sbup-body">'+
        '<div class="sbup-top"><span class="sbup-name" title="'+q(it.name)+'">'+esc(it.name)+'</span>'+
          (it.err?'':'<label class="sbup-to">넣을 '+cutWord()+' <select data-cut="'+k+'">'+cuts.map((c,i)=>'<option value="'+i+'"'+(i===it.cutIdx?" selected":"")+'>C'+String(c.number).padStart(2,"0")+'</option>').join("")+'</select></label>')+
          '<button class="sbup-x" data-rm="'+k+'" title="빼기">×</button></div>'+
        (it.err?'<div class="sbup-info bad">'+esc(it.err)+'</div>':
          '<div class="sbup-info">'+(it.shrunk?('큰 그림이라 줄여서 저장해요 · '+it.shrunk.ow+'×'+it.shrunk.oh+' '+upFmtBytes(it.bytes0)+' → '+it.w+'×'+it.h+' '+upFmtBytes(it.bytes)):(it.w+'×'+it.h+' · '+upFmtBytes(it.bytes)))+'</div>'+
          '<textarea class="sbup-prompt" data-pr="'+k+'" rows="2" placeholder="쓴 프롬프트 (선택) — 붙여넣어 두면 나중에 다시 쓸 수 있어요">'+esc(it.prompt)+'</textarea>')+
      '</div></div>').join("")||'<div class="sbup-empty">올릴 그림이 없어요.</div>';
    list.querySelectorAll("[data-cut]").forEach(s=>s.addEventListener("change",()=>{ sbUp.items[+s.dataset.cut].cutIdx=+s.value; }));
    list.querySelectorAll("[data-pr]").forEach(t=>t.addEventListener("input",()=>{ sbUp.items[+t.dataset.pr].prompt=t.value; }));
    list.querySelectorAll("[data-rm]").forEach(b=>b.addEventListener("click",()=>{ sbUp.items.splice(+b.dataset.rm,1); renderSbUp(); }));
    const tot=ok.reduce((n,x)=>n+(x.bytes||0),0);
    $("#sbup-note").textContent=ok.length?("링크가 아니라 파일로 저장돼요. 클라우드를 켜 두었으면 창고에도 함께 올라가요. (이번에 "+upFmtBytes(tot)+" · 무료 창고는 전체 1GB)"):"";
    $("#sbup-ok").disabled=!ok.length;
    const site=($("#sbup-site").value||"").trim();
    document.querySelectorAll("#sbup-chips [data-site]").forEach(b=>b.classList.toggle("on",b.dataset.site===site));
  }
  function closeSbUp(){ const m=$("#sbup"); if(m)m.classList.remove("show"); sbUp={items:[],targets:null,stage:swStage,sceneId:null}; }
  async function sbUpApply(){
    const a=active(); if(!a||sbUp.sceneId!==swSceneId){ closeSbUp(); toast("장면이 바뀌어 올리지 않았어요. 다시 시도해 주세요.",true); return; }
    const cuts=a.cutsByScene[swSceneId]||[], site=($("#sbup-site").value||"").trim();
    if(!(await lockAsk([...new Set(sbUp.items.filter(it=>!it.err&&it.url).map(it=>cuts[it.cutIdx]))],"그림을 올릴까요")))return;
    const done=new Set(); let n=0;
    sbUp.items.forEach((it,k)=>{
      if(it.err||!it.url)return; const c=cuts[it.cutIdx]; if(!c)return;
      const st=ensureCutPipe(c)[sbUp.stage];
      keepVerData(c,sbUp.stage);
      const src={file:it.name,w:it.w,h:it.h,bytes:it.bytes}; if(site)src.site=site;
      st.versions.push({id:"v"+Date.now().toString(36)+k+Math.random().toString(36).slice(2,5),svg:'<img class="up-img" src="'+it.url+'" alt="">',
        prompt:String(it.prompt||"").trim(),ts:Date.now(),by:"upload",src,data:cutData(c)});
      st._view=st.versions.length-1; n++; done.add("C"+String(c.number).padStart(2,"0"));
    });
    if(site)Store.setItem(UP_SITE_KEY,site);
    closeSbUp(); sbSel.clear();
    if(!n)return;
    persistLocal(); renderSBBoard(); renderSWStepper();
    toast([...done].join(", ")+"에 그림 "+n+"장을 올렸어요"+(site?" ("+site+")":"")+".");
  }
  // 그림 파일 끌어놓기: el 위에 파일을 놓으면 올리기 창을 연다. getTargets()가 null이면 선택 컷/C01부터.
  function upDropZone(el,getTargets){
    if(!el||el._upDrop)return; el._upDrop=true;
    const isFiles=e=>{ const t=e.dataTransfer&&e.dataTransfer.types; return !!t&&[...t].includes("Files"); };
    el.addEventListener("dragover",e=>{ if(!isFiles(e))return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect="copy"; el.classList.add("updrop"); });
    el.addEventListener("dragleave",e=>{ if(!el.contains(e.relatedTarget))el.classList.remove("updrop"); });
    el.addEventListener("drop",e=>{ if(!isFiles(e))return; e.preventDefault(); e.stopPropagation(); el.classList.remove("updrop");
      const fs=[...e.dataTransfer.files].filter(f=>/^image\//.test(f.type||"")||/\.(heic|heif)$/i.test(f.name||""));
      if(!fs.length){ toast("그림 파일만 올릴 수 있어요.",true); return; }
      sbUpOpen(fs,getTargets()); });
  }
  { const fi=$("#sbup-file"); if(fi)fi.addEventListener("change",()=>{ const fs=[...fi.files]; if(fs.length)sbUpOpen(fs,sbUp.pickTargets||null); sbUp.pickTargets=null; });
    const ok=$("#sbup-ok"); if(ok)ok.addEventListener("click",sbUpApply);
    const cc=$("#sbup-cancel"); if(cc)cc.addEventListener("click",closeSbUp);
    const mo=$("#sbup-more"); if(mo)mo.addEventListener("click",()=>pickFiles($("#sbup-file")));
    const md=$("#sbup"); if(md){ md.addEventListener("mousedown",e=>{ if(e.target===md)closeSbUp(); }); upDropZone(md.querySelector(".sbup-panel"),()=>null); }
    const si=$("#sbup-site"); if(si)si.addEventListener("input",renderSbUp);
    const ch=$("#sbup-chips"); if(ch)ch.addEventListener("click",e=>{ const b=e.target.closest("[data-site]"); if(!b)return; const si=$("#sbup-site"); si.value=(si.value.trim()===b.dataset.site)?"":b.dataset.site; renderSbUp(); });
    // 장면 화면 밖 빈 곳에 그림을 떨어뜨려도 브라우저가 그림을 열어 버리지 않게
    window.addEventListener("dragover",e=>{ const t=e.dataTransfer&&e.dataTransfer.types; if(t&&[...t].includes("Files")&&$("#sw")&&$("#sw").classList.contains("show"))e.preventDefault(); });
    window.addEventListener("drop",e=>{ const t=e.dataTransfer&&e.dataTransfer.types; if(t&&[...t].includes("Files")&&$("#sw")&&$("#sw").classList.contains("show"))e.preventDefault(); });
  }
  function sbPage(i,dir){
    const c=swCutArr()[i]; if(!c)return; const st=ensureCutPipe(c)[swStage]; if(!st.versions.length)return;
    let vi=(typeof st._view==="number")?st._view:st.versions.length-1;
    vi=(vi+dir+st.versions.length)%st.versions.length; st._view=vi; renderSBBoard();
  }
  // API로 바로 그리기(고급). o={memo,vals}: 옆 창에서 고친 값. 실패하면 컷을 원래대로 돌려놓는다. 그렸으면 참.
  async function sbGen(i,lockChecked,o){
    o=o||{};
    const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId), cuts=(a&&a.cutsByScene[swSceneId])||[];
    const cut=cuts[i]; if(!cut||!sc)return;
    if(!lockChecked&&!(await lockAsk([cut],"다시 만들까요")))return;
    const pipe=ensureCutPipe(cut);
    if(swStage==="image"&&!repVer(pipe.storyboard)){toast("먼저 콘티를 만들어 주세요.",true);return;}
    if(swStage==="video"&&!repVer(pipe.image)){toast("먼저 이미지를 만들어 주세요.",true);return;}
    keepVerData(cut,swStage);
    const old={}; CUT_F.concat("imgPrompt","imgPromptAuto","prompt").forEach(k=>{ old[k]=cut[k]; });
    const undo=()=>{ Object.keys(old).forEach(k=>{ if(old[k]===undefined)delete cut[k]; else cut[k]=old[k]; }); persistLocal(); };
    if(o.vals&&CUT_F.some(k=>String(o.vals[k]||"")!==String(cut[k]||"").trim())){
      CUT_F.forEach(k=>{ cut[k]=o.vals[k]||""; }); cut.prompt=buildShotPrompt(cut,sc);
      if(String(cut.imgPrompt||"").trim())cut.imgPromptAuto={p:ipHash(cut.imgPrompt),s:""}; }   // 바뀐 값으로 프롬프트부터 다시
    if(swStage!=="video"&&imgPromptStale(cut)&&!(await apiRefreshImgPrompts([i]))){ undo(); return; }
    const prompt=cutGenText(cut,swStage);
    if(!prompt){undo(); toast("컷 내용이 비어 있어요. 먼저 내용을 적어 주세요.",true);return;}
    let ok=false;
    const card=$("#sb-grid").querySelector('[data-i="'+i+'"]');
    const gb=card&&card.querySelector('[data-act="gen"]'); const gt=gb?gb.textContent:"";
    if(gb){gb.disabled=true;gb.textContent="생성 중…";}
    showBusy("C"+String(cut.number).padStart(2,"0")+" · "+stageLabel(swStage)+" 생성하는 중입니다…");
    try{
      const sys=stageSys(swStage,sc);
      const refBlock=sceneRefBlock(sc);
      let baseTxt="";
      if(swStage==="image"){const b=lockedVer(pipe,"storyboard"); if(b&&b.prompt)baseTxt="\n기준 스토리보드(구도 유지): "+b.prompt;}
      if(swStage==="video"){const b=lockedVer(pipe,"image"); if(b&&b.prompt)baseTxt="\n기준 스틸(이 프레임에서 시작): "+b.prompt;}
      const utext="장면: "+sc.title+refBlock+baseTxt+"\n컷 C"+String(cut.number).padStart(2,"0")+" 프롬프트: "+prompt+(o.memo?"\n사용자 추가 요청(프롬프트보다 우선): "+o.memo:"")+(camText(o.cam)?"\n고친 카메라(프롬프트의 구도보다 우선): "+camText(o.cam):"");
      const raw=await callClaude(swStage==="video"?utext:await lookContent(utext), sys);   // 룩 가이드 참고 이미지(있으면)
      const svg=extractSVG(raw);
      if(!svg){toast("생성에 실패했습니다. 다시 시도하세요.",true);return;}
      const ver={id:"v"+Date.now().toString(36)+Math.random().toString(36).slice(2,5),svg,prompt,ts:Date.now(),data:verData(cut,o.memo,o.cam)};
      pipe[swStage].versions.push(ver); pipe[swStage]._view=pipe[swStage].versions.length-1; ok=true;
      persistLocal(); renderSBBoard(); renderSWStepper();
      toast(stageLabel(swStage)+" 결과를 생성했습니다.");
    }catch(e){toast("생성 실패: "+e.message,true);}
    finally{ if(!ok)undo(); if(gb){gb.disabled=false;gb.textContent=gt;} hideBusy(); }
    return ok;
  }
  { const vt=$("#sb-viewtoggle"); if(vt)vt.querySelectorAll("[data-sbview]").forEach(b=>b.addEventListener("click",()=>{
      sbView=b.dataset.sbview;
      vt.querySelectorAll("[data-sbview]").forEach(x=>x.classList.toggle("on",x.dataset.sbview===sbView));
      renderSBBoard();
    })); }
  function closeSceneWorkspace(){ applyFrameAspect(); cpClose();
    $("#sw").classList.remove("show"); document.body.classList.remove("sw-open"); $("#sw").style.left=""; swSceneId=null; setTopTitle();
    if(swPrevTreeCol!==null){collapsed.tree=swPrevTreeCol; swPrevTreeCol=null; normalize(); applyLayout();}
  }
  function crumbScene(){ return mpView==="video"?vdScene:swSceneId; }
  function setTopTitle(){
    const t=$("#top-title"); if(t)t.textContent=projectTitle||"프로젝트";
    const a=active();
    const scn=$("#tb-scn"), tscn=$("#tt-scene");
    const s1=$("#tt-sep1"), s2=$("#tt-sep2");
    const show=(el,on)=>{ if(el)el.hidden=!on; };
    // 시나리오
    if(a&&scn){ const k=menuKey(); scn.textContent=({home:"대시보드",plan:"기획",idea:"아이디어",looks:"룩 가이드",files:"라이브러리",trash:"휴지통"})[k]||AS_NAME[k]||epLabel(a); }   // 화와 상관없는 화면은 그 화면 이름
    show(scn,!!a); show(s1,!!a);
    // 장면 (스토리보드와 영상 생성에서 표시)
    const sceneId=crumbScene();
    const s=(a&&sceneId)?a.scenes.find(x=>x.id===sceneId):null;
    if(s&&tscn)tscn.textContent=scNo(s.number)+" · "+stripSlug(s.title);
    show(tscn,!!s); show(s2,!!s);
    // 지금 보는 곳이 장면이면 제목을 눌러 장면 목록을 편다
    show($("#tt-dd"),!!s);
    if(tscn)tscn.title=!s?"":"다른 장면 고르기";
    // 화가 여러 개면 화 이름을 눌러 다른 화의 같은 화면으로 바로 간다
    const eps=epPickable()&&!scn.hidden;
    show($("#tb-scn-dd"),eps);
    if(scn)scn.title=eps?"다른 "+unitGroupLabel()+" 고르기":"";
    { const m=$("#scmenu"); if(m&&(m.dataset.kind==="ep"?!eps:!s))closeSceneMenu(); }
    // 지금 페이지(맨 끝 항목)는 더 굵게
    const crumbs=[t,scn,tscn].filter(el=>el&&!el.hidden);
    [t,scn,tscn].forEach(el=>{ if(el)el.classList.toggle("cur",el===crumbs[crumbs.length-1]); });
  }
  // 크게 보기. info={ver, cut, stage, idx, total}를 주면 오른쪽에 그림 정보(프롬프트·만든 곳·해상도 등)를 보여 준다.
  // info.list(버전 목록)가 있으면 ‹ › 버튼·←/→ 키·아래 썸네일로 같은 컷의 다른 버전으로 넘긴다.
  // info.sync=true(스토리보드 카드에서 연 경우)면 넘긴 버전이 카드에 보이는 버전도 된다(카드의 ← → 와 같음, 대표 버전은 안 바뀜).
  let lbCtx=null;
  function openLightbox(svg,info){const lb=$("#lightbox");if(!lb)return;$("#lb-stage").innerHTML=svg||"";
    const side=$("#lb-info"); lb.classList.toggle("has-info",!!info);
    if(side){ if(info){ side.hidden=false; renderLbInfo(side,info); } else { side.hidden=true; side.innerHTML=""; } }
    lbCtx=(info&&info.list&&info.list.length>1)?info:null; lbNavRender();
    lb.classList.add("show");}
  function lbNavRender(){
    const lb=$("#lightbox"), strip=$("#lb-strip"), pv=$("#lb-prev"), nx=$("#lb-next"); if(!lb||!strip)return;
    const on=!!lbCtx; lb.classList.toggle("has-strip",on); strip.hidden=!on; pv.hidden=nx.hidden=!on;
    if(!on){ strip.innerHTML=""; return; }
    const L=lbCtx.list, i=lbCtx.idx; pv.disabled=i<=0; nx.disabled=i>=L.length-1;
    pv.title=lbCtx.lib?"이전 (←)":"이전 버전 (←)"; nx.title=lbCtx.lib?"다음 (→)":"다음 버전 (→)";
    if(lbCtx.lib){ strip.innerHTML=L.map((v,k)=>'<button class="lb-th'+(k===i?' on':'')+'" data-lbv="'+k+'" title="'+fpA(v.x.name)+'"><i class="lib-t" data-mid="'+fpA(v.x.mid)+'">'+esc(fpExt(v.x.name).toUpperCase())+'</i></button>').join(""); strip.querySelectorAll(".lib-t").forEach(t=>{ if(!libPic(t)&&!libQ.includes(t.dataset.mid))libQ.push(t.dataset.mid); }); libPump(); }
    else strip.innerHTML=L.map((v,k)=>'<button class="lb-th'+(k===i?' on':'')+'" data-lbv="'+k+'" title="'+verLabel(k+1)+'">'+(v.svg||'')+'<span>'+verLabel(k+1)+'</span></button>').join("");
    const cur=strip.querySelector(".lb-th.on"); if(cur)cur.scrollIntoView({block:"nearest",inline:"nearest"});
  }
  function lbGo(k){ if(!lbCtx)return; const L=lbCtx.list; if(k<0||k>=L.length||k===lbCtx.idx)return;
    const v=L[k], ctx=Object.assign({},lbCtx,{ver:v,idx:k,total:L.length});
    if(ctx.sync&&ctx.cut){ ensureCutPipe(ctx.cut)[ctx.stage]._view=k; if(typeof renderSBBoard==="function")renderSBBoard(); }
    openLightbox(v.svg,ctx); }
  $("#lb-prev").addEventListener("click",()=>lbCtx&&lbGo(lbCtx.idx-1));
  $("#lb-next").addEventListener("click",()=>lbCtx&&lbGo(lbCtx.idx+1));
  $("#lb-strip").addEventListener("click",e=>{ const b=e.target.closest("[data-lbv]"); if(b)lbGo(+b.dataset.lbv); });
  // ←/→ 키: 크게 보기가 열려 있을 때만(타임라인 컷 이동·라이브러리 넘기기보다 먼저 받아서 막는다)
  window.addEventListener("keydown",e=>{
    if(!lbCtx||(e.key!=="ArrowLeft"&&e.key!=="ArrowRight")||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
    const lb=$("#lightbox"); if(!lb||!lb.classList.contains("show"))return;
    e.preventDefault(); e.stopPropagation(); lbGo(lbCtx.idx+(e.key==="ArrowLeft"?-1:1));
  },true);
  function closeLightbox(){const lb=$("#lightbox");if(!lb)return;lb.classList.remove("show");lb.classList.remove("has-info");$("#lb-stage").innerHTML="";const side=$("#lb-info");if(side){side.hidden=true;side.innerHTML="";}lbCtx=null;lbNavRender();}
  function sbLightbox(i){ const c=swCutArr()[i]; if(!c)return; const st=ensureCutPipe(c)[swStage]; const ver=sbCurVer(i); if(!ver)return;
    if(ver.isNew){ delete ver.isNew; persistLocal(); renderSBBoard(); }
    openLightbox(ver.svg,{ver,cut:c,stage:swStage,idx:st.versions.indexOf(ver),total:st.versions.length,list:st.versions,sync:true}); }
  function lbRatio(w,h){ if(!w||!h)return ""; const r=w/h;
    const known=[["16:9",16/9],["9:16",9/16],["4:3",4/3],["3:4",3/4],["1:1",1],["21:9",21/9],["2.39:1",2.39],["1.85:1",1.85],["3:2",3/2],["2:3",2/3],["4:5",4/5],["5:4",5/4]];
    let best=null; known.forEach(k=>{ const d=Math.abs(r-k[1])/k[1]; if(d<0.02&&(!best||d<best[1]))best=[k[0],d]; });
    return best?best[0]:(r>=1?r.toFixed(2)+":1":"1:"+(1/r).toFixed(2)); }
  function lbDate(ts){ if(!ts||ts<946684800000)return ""; const d=new Date(ts); if(isNaN(d))return ""; const p=n=>String(n).padStart(2,"0");
    return d.getFullYear()+"."+p(d.getMonth()+1)+"."+p(d.getDate())+" "+p(d.getHours())+":"+p(d.getMinutes()); }
  function lbBytes(ver){ const s=ver&&ver.src; if(s&&s.bytes)return s.bytes;
    const z=/epicrew_pic\.[0-9a-z]+-(\d+)-/.exec(String(ver&&ver.svg||"")); if(z)return +z[1];
    const m=String(ver&&ver.svg||"").match(/src="data:[^;"]+;base64,([^"]+)"/); if(m)return Math.round(m[1].length*3/4);
    try{ return new Blob([String(ver&&ver.svg||"")]).size; }catch(_){ return 0; } }
  function renderLbInfo(side,info){ if(info.lib){ libInfo(side,info); return; }
    const v=info.ver||{}, c=info.cut||{}, s=v.src||{};
    const isUp=v.by==="upload", pk=/epicrew_pic\.[0-9a-z-]+-([a-z0-9]+)"/.exec(String(v.svg||"")), isImg=/<img\b/i.test(String(v.svg||""))&&!(pk&&pk[1]==="svg");
    const where=isUp?(s.site||"직접 올린 그림"):(v.by==="claude"?"Claude (할 일 목록)":"Claude (API)");
    const model=v.model||s.model||"";
    const verPrompt=String(v.prompt||"").trim(), cutPrompt=String(c.imgPrompt||"").trim();
    const prompt=verPrompt||cutPrompt;
    const row=(k,val,id)=>'<div class="lbi-row"><span class="k">'+k+'</span><span class="v"'+(id?' id="'+id+'"':'')+'>'+(val?esc(val):'—')+'</span></div>';
    const bytes=lbBytes(v);
    side.innerHTML=
      '<div class="lbi-title">'+cutNo(c.number||"")+' · '+esc(stageLabel(info.stage))+'</div>'+
      '<div class="lbi-sec">'+
        row("버전",(info.total?verLabel(info.idx+1)+" / "+verLabel(info.total):"")+(info.idx===info.total-1?" (대표)":""))+
        row("만든 곳",where)+
        (model?row("모델",model):"")+
        row("만든 날짜",lbDate(v.ts))+
        row("해상도","",'lbi-res')+
        row("화면비","",'lbi-ratio')+
        row("파일 크기",bytes?upFmtBytes(bytes):"")+
        (isUp&&s.file?row("파일 이름",s.file):"")+
        row("형식",isImg?(pk?pk[1]:(String(v.svg).match(/data:image\/(\w+)/)||[])[1]||"이미지").toUpperCase():"SVG (스케치)")+
      '</div>'+
      '<div class="lbi-ph"><span>프롬프트</span>'+(prompt?'<button class="lbi-copy" id="lbi-copy">복사</button>':'')+'</div>'+
      (prompt?'<div class="lbi-note">'+(verPrompt?"이 그림을 만들 때 쓴 프롬프트":"이 그림엔 기록된 프롬프트가 없어 컷의 프롬프트를 보여 줘요")+'</div><div class="lbi-prompt">'+apHTML(prompt)+'</div>'
             :'<div class="lbi-note">기록된 프롬프트가 없어요.</div>');
    const cp=side.querySelector("#lbi-copy"); if(cp)cp.addEventListener("click",async()=>{ const ok=await copyText(apStrip(prompt)); toast(ok?"프롬프트를 복사했어요.":"복사하지 못했어요.",!ok); });
    // 해상도: 올릴 때 기록한 값 → 그림에서 직접 읽기(사진은 실제 픽셀, SVG는 viewBox)
    const setRes=(w,h,note)=>{ const r=$("#lbi-res"), a=$("#lbi-ratio"); if(r)r.textContent=(w&&h)?(w+" × "+h+(note||"")):"—"; if(a)a.textContent=(w&&h)?lbRatio(w,h):"—"; };
    if(s.w&&s.h){ setRes(s.w,s.h); return; }
    const st=$("#lb-stage"), im=st&&st.querySelector("img"), sv=st&&st.querySelector("svg");
    if(im)Lazy.size(im,(w,h)=>setRes(w,h,isImg?"":" (벡터)"));
    else if(sv){ const vb=sv.viewBox&&sv.viewBox.baseVal; if(vb&&vb.width)setRes(Math.round(vb.width),Math.round(vb.height)," (벡터)"); else setRes(0,0); }
    else setRes(0,0);
  }
  $("#lb-close").addEventListener("click",closeLightbox);
  $("#lightbox").addEventListener("mousedown",e=>{if(e.target===$("#lightbox")||e.target===$("#lb-main"))closeLightbox();});
  let cfResolve=null;
  function confirmDialog(msg,okLabel,noLabel){
    return new Promise(res=>{
      if(cfResolve){ const prev=cfResolve; cfResolve=null; prev(false); }
      const ov=$("#confirm"); $("#confirm-msg").textContent=msg; $("#confirm-ok").textContent=okLabel||"계속"; $("#confirm-no").textContent=noLabel||"취소"; ov.classList.add("show"); cfResolve=res;
    });
  }
  function cfClose(v){const ov=$("#confirm"); if(ov)ov.classList.remove("show"); const r=cfResolve; cfResolve=null; if(r)r(v);}
  $("#confirm-ok").addEventListener("click",()=>cfClose(true));
  $("#confirm-no").addEventListener("click",()=>cfClose(false));
  $("#confirm").addEventListener("mousedown",e=>{if(e.target===$("#confirm"))cfClose(false);});
  /* 경로 줄의 화 이름·장면 제목을 누르면 펴지는 목록 (kind: "ep" 화, "scene" 장면) */
  function closeSceneMenu(){ const m=$("#scmenu"); if(m)m.classList.remove("show"); }
  function epPickable(){ return /^(story|board|video)$/.test(navKey().sec); }
  function toggleSceneMenu(kind,keep){
    let m=$("#scmenu");
    if(!m){ m=document.createElement("div"); m.id="scmenu"; m.className="ctxmenu"; document.body.appendChild(m);
      document.addEventListener("mousedown",e=>{ if(!e.target.closest("#scmenu,#docmenu,#tt-scene,#tt-dd,#tb-scn,#tb-scn-dd"))closeSceneMenu(); });
      document.addEventListener("keydown",e=>{ if(e.key==="Escape")closeSceneMenu(); });
      m.addEventListener("click",e=>{ const mo=e.target.closest("[data-docmenu]"); if(mo){ e.stopPropagation(); openDocMenu(mo,mo.dataset.docmenu); return; }
        const b=e.target.closest("[data-scgo],[data-epgo],[data-epadd]"); if(!b)return; closeSceneMenu();
        if(b.dataset.epadd){ mpClose(); navLeave(); addScenario(); navSync(); return; }
        if(b.dataset.epgo){ if(b.dataset.epgo!==activeId)goDoc(b.dataset.epgo); }
        else if(b.dataset.scgo!==crumbScene())goScene(b.dataset.scgo); }); }
    if(!keep&&m.classList.contains("show")&&m.dataset.kind===kind){ closeSceneMenu(); return; }
    m.dataset.kind=kind;
    m.innerHTML=kind==="ep"
      ?scenarios.map(d=>'<div class="epr">'+(renamingDocId===d.id?'<input class="docname-edit" autocomplete="off" placeholder="'+esc(unitNoLabel(epNo(d)))+'">':
        '<button data-epgo="'+fpA(d.id)+'"'+(d.id===activeId?' class="on"':'')+'>'+esc(epLabel(d))+'</button>')+'<button class="epm" data-docmenu="'+fpA(d.id)+'" aria-label="'+fpA(epLabel(d))+' 메뉴" title="이름·순서·삭제">⋯</button></div>').join("")+'<button class="epa" data-epadd="1">＋ '+unitGroupLabel()+' 추가</button>'
      :scenes.map(s=>'<button data-scgo="'+fpA(s.id)+'"'+(s.id===crumbScene()?' class="on"':'')+'><b>'+scNo(s.number)+'</b>'+esc(stripSlug(s.title))+'</button>').join("");
    const r=$(kind==="ep"?"#tb-scn":"#tt-scene").getBoundingClientRect(); m.classList.add("show");
    m.style.top=(r.bottom+8)+"px"; m.style.left=Math.max(8,Math.min(r.left-14,innerWidth-m.offsetWidth-8))+"px";
    const on=m.querySelector(".on"); if(on)on.scrollIntoView({block:"nearest"});
  }
  $(".top-titlewrap").addEventListener("click",e=>{
    const c=e.target.closest("[data-tb]"); if(!c)return;
    const k=c.dataset.tb;
    if(k==="proj"){ openPlanPage(); }
    else if(k==="scn"&&epPickable())toggleSceneMenu("ep");
    else if(k==="scn"&&!pgShown("planpage")){
      mpClose();
      if($("#sw").classList.contains("show"))closeSceneWorkspace();
    }
    else if(k==="scene"&&!$("#tt-dd").hidden)toggleSceneMenu("scene");
    else if(k==="scene"){ const id=swSceneId||selectedSceneId; if(id)openSceneWorkspace(id); }
  });
  document.querySelectorAll("#sw-stepper .sw-step").forEach(b=>b.addEventListener("click",()=>{setSWStage(b.dataset.stage);}));

  /* ===== Scene Workspace: 레퍼런스 + Epics Asset ===== */

  /* ===== 스토리보드 화면 자리 맞추기 ===== */
  function swReposition(){
    const sw=$("#sw"); if(!sw)return;
    if(!sw.classList.contains("show")){sw.style.left="";return;}
    const tree=$("#p-tree");
    if(!tree){sw.style.left="0px";return;}
    sw.style.left=Math.max(0,sideW()+Math.round(tree.getBoundingClientRect().right))+"px";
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
  window.addEventListener("resize",()=>{if($("#sw").classList.contains("show")){swReposition();}});

  /* ===== Helpers ===== */
  function esc(s){return String(s==null?"":s).replace(/[&<>]/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[m]));}
  function extractSVG(t){const m=t.match(/<svg[\s\S]*?<\/svg>/i);return m?m[0].replace(/<script[\s\S]*?<\/script>/gi,""):null;}
  function renderRich(t){return esc(t).replace(/\*\*(.+?)\*\*/g,"<b>$1</b>").replace(/\n/g,"<br>");}
  // 컷 카드의 길이 표시. 정하지 않은 컷은 타임라인이 쓰는 기본 길이를 흐리게
  function cutDurHTML(c){ const d=normSec(c.duration); return d?'<span class="cdur">'+d+'초</span>':'<span class="cdur dim" title="길이를 정하지 않아 '+CUT_DEF_DUR+'초로 계산해요">'+CUT_DEF_DUR+'초</span>'; }
  function normSec(v){const n=parseInt(String(v==null?"":v).replace(/[^0-9]/g,""),10);return isFinite(n)&&n>0?n:null;}

  /* ===== AI 어시스턴트 패널 ===== */
  /* AI 대화 기록 저장 (오케스트레이터 패널 + 홈 아이디어 대화). 백업·클라우드에도 함께 담긴다. */
  const CHAT_KEY="epicrew_chats.v1";
  function chatLoad(){ try{ const d=JSON.parse(Store.getItem(CHAT_KEY)||"null"); if(d&&typeof d==="object")return {panel:Array.isArray(d.panel)?d.panel:[],ideas:Array.isArray(d.ideas)?d.ideas:[]}; }catch(_){} return {panel:[],ideas:[]}; }
  function chatSave(d){ try{ d.panel=d.panel.slice(-300); d.ideas=d.ideas.slice(-50); Store.setItem(CHAT_KEY,JSON.stringify(d)); }catch(_){} }
  const AI_LS="epicrew_aipanel2";
  const AI_W_DEFAULT=330;
  // 오른쪽 패널 폭
  // 왼쪽 메뉴 오른쪽 끝(px). 패널 폭 계산에 씀.
  function aiLeftEdge(){ const e=id=>{ const f=document.getElementById(id); return f?Math.round(f.getBoundingClientRect().right):0; }; return Math.max(e("fside"),e("nrail")); }
  // 끌어서 정할 수 있는 폭: 패널 최소 300, 가운데 작업 화면은 늘 560 이상 남긴다.
  function aiClampW(w){ return Math.round(Math.max(300,Math.min((window.innerWidth||1280)-aiLeftEdge()-560,w))); }
  // 실제로 보이는 폭: 창이 좁거나 왼쪽 목록이 있으면 저장한 폭은 그대로 두고 화면에서만 줄인다.
  function aiShownW(){ return aiPanel.collapsed||innerWidth<=900?0:aiClampW(aiPanel.w); }   // 닫히면 자리를 차지하지 않는다. 좁은 화면에서는 아래에서 올라온다
  let aiPanel={w:AI_W_DEFAULT,collapsed:true,model:"",wv:2};
  let aiGateRefresh=null;
  try{ const d=JSON.parse(Store.getItem(AI_LS)||"null"); if(d&&typeof d==="object"){
    if(typeof d.w==="number")aiPanel.w=(d.wv===2)?d.w:Math.max(AI_W_DEFAULT,d.w);   // 예전 기본 폭(320)은 한 번만 새 기본 폭으로
    aiPanel.collapsed=!!d.collapsed; if(typeof d.model==="string")aiPanel.model=aiNormModel(d.model); } }catch(_){}
  function aiSave(){ try{Store.setItem(AI_LS,JSON.stringify(aiPanel));}catch(_){} }
  function aiCtxLabel(){
    try{
      if($("#castpage")&&$("#castpage").classList.contains("show"))return castView==="assets"?"어셋 · "+(AS_NAME[aeCur?aeCur.kind:asTab]||""):castView==="casting"?"인물 · 캐릭터 생성":(castView==="board"?"인물 · 캐릭터 보드":"인물 · 관계도");
      if($("#locpage")&&$("#locpage").classList.contains("show"))return locView==="gen"?"장소 · 장소 생성":"장소 · 장소 보드";
      if($("#sw")&&$("#sw").classList.contains("show")){
        const a=active(), sc=a&&a.scenes.find(x=>x.id===swSceneId);
        return sc?("콘티 · "+scNo(sc.number)):"콘티";
      }
      if(mpView==="board")return "콘티"; if(mpView==="plan")return "기획"; if(mpView==="idea")return "아이디어 보드"; if(tlFullOn)return "콘티 · 타임라인";
      if(mpView==="video"){ const a=active(), sc=a&&a.scenes.find(x=>x.id===vdScene); return "필름"+(sc?" · "+scNo(sc.number):""); }
      if($("#planpage")&&$("#planpage").classList.contains("show"))return "대시보드";
      if($("#index")&&!$("#index").classList.contains("hidden"))return "홈";
      const a=active(); return a?(unitGroupLabel()+" · "+epLabel(a)):unitGroupLabel();
    }catch(_){ return "작업 중"; }
  }
  function updateAiCtx(){ const el=$("#ai-ctx-label"); if(el)el.textContent=aiCtxLabel(); }
  function applyAiPanel(){
    const w=aiShownW();
    document.documentElement.style.setProperty("--aiw",w+"px");
    const p=$("#aipanel"); if(p)p.classList.toggle("collapsed",aiPanel.collapsed); document.body.classList.toggle("todo-on",!aiPanel.collapsed); flowSoon();
    try{ normalize(); applyLayout(); }catch(_){}   // 왼쪽 작업 화면 칸 폭도 남은 공간에 맞춤
    updateAiCtx();
    if(typeof repositionOverlays==="function")repositionOverlays();
  }
  (function(){
    const p=$("#aipanel"); if(!p)return;
    const fold=$("#ai-fold"); if(fold)fold.addEventListener("click",()=>{ aiPanel.collapsed=true; aiSave(); applyAiPanel(); });
    const ex=$("#ai-expand"); if(ex)ex.addEventListener("click",()=>{ aiPanel.collapsed=false; aiSave(); applyAiPanel(); });
    const msel=$("#ai-model"); if(msel)msel.addEventListener("change",()=>{ aiPanel.model=msel.value; aiSave(); aiRenderGate(); });
    
    const gut=$("#ai-gut"); let drag=null;
    if(gut)gut.addEventListener("mousedown",e=>{ if(aiPanel.collapsed)return; drag={sx:e.clientX,w:aiShownW()}; gut.classList.add("active"); document.body.style.userSelect="none"; e.preventDefault(); });
    if(gut)gut.addEventListener("dblclick",()=>{ aiPanel.w=AI_W_DEFAULT; aiSave(); applyAiPanel(); });
    window.addEventListener("mousemove",e=>{ if(!drag)return; aiPanel.w=aiClampW(drag.w+(drag.sx-e.clientX)); applyAiPanel(); });
    window.addEventListener("mouseup",()=>{ if(drag){drag=null; gut.classList.remove("active"); document.body.style.userSelect=""; aiSave();} });
    let aiLastShown=-1;
    window.addEventListener("resize",()=>{ const w=aiShownW(); if(w!==aiLastShown){ aiLastShown=w; applyAiPanel(); } });
    const log=$("#ai-log"), input=$("#ai-input");
    function aiAppend(cls,text){ const empty=log.querySelector(".ai-empty"); if(empty)empty.remove(); const d=document.createElement("div"); d.className="ai-msg "+cls; d.textContent=text; log.appendChild(d); log.scrollTop=log.scrollHeight; return d; }
    function aiHasKey(){ return !!(loadApiKeys().anthropic||"").trim(); }
    function aiSyncModelSelect(){ const sel=$("#ai-model"); if(!sel)return; sel.value=aiPanel.model||""; sel.classList.toggle("unset",!aiPanel.model); }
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
        if(!hasMsg&&!log.querySelector(".ai-empty")){ log.innerHTML='<div class="ai-empty">'+(AI_MODELS[aiPanel.model]||"오케스트레이터")+' 연결됨.<br>말로 지시하면 앱을 직접 조작해요.<br>예: "짧은 웹툰 시나리오를 써줘", "등장인물을 인물에 등록해줘"</div>'; }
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
    /* ===== 오케스트레이터: AI가 앱 기능을 직접 실행 =====
       Claude API의 도구 사용(tool use)으로 AI가 아래 AI_TOOLS를 호출하면, aiRunTool()이 앱의 실제 기능을 실행하고
       결과를 다시 AI에게 돌려준다. AI가 바꾼 내용은 바로 화면과 저장소에 반영된다.
       - 한 번의 요청에서 처음으로 내용을 바꾸기 직전에 작품 전체를 복사해 두고, 답변 아래 '되돌리기' 버튼으로 복원할 수 있다.
       - 삭제는 실행 전에 확인 창으로 사용자에게 묻는다.
       - 대화 기록은 앞에서부터 잘라내지 않는다(추론 블록이 있는 대화는 이어 붙이기만 해야 한다). 너무 길어지면 새 대화로 시작한다. */
    let aiMsgs=[], aiBusyFlag=false;
    function aiLogSave(role,text){ const d=chatLoad(); d.panel.push({role,content:text,at:Date.now()}); chatSave(d); }
    (function restoreAiLog(){ const past=chatLoad().panel; past.forEach(m=>aiAppend(m.role==="user"?"user":"bot",m.content)); })();
    const AI_HIST_MAX=300000;   // 대화 기록(JSON 글자 수)이 이보다 길면 새 대화로 시작
    const AI_TEXT_MAX=40000;    // 상태에 함께 보내는 현재 스토리 본문 최대 글자 수
    const AI_SYSTEM=
      "너는 EPICREW(AI 영상 프리프로덕션 웹앱)의 오케스트레이터다. 사용자는 감독이고, 너는 도구를 써서 이 앱을 직접 조작해 감독의 지시를 실행한다.\n"+
      "[원칙]\n"+
      "- 사용자가 무언가를 만들거나 바꾸라고 하면, 텍스트로 내용을 보여주고 붙여넣으라고 하지 말고 반드시 도구로 직접 실행하라. 너는 앱에 직접 쓸 수 있다.\n"+
      "- 시나리오(스토리)를 쓰거나 고칠 때는 write_scenario를 쓴다. 장면마다 'S#1. 장소 / 시간' 형식의 제목 줄로 시작하는 시나리오 형식으로 써라. 기존 글이 있는데 '새로', '다시' 같은 지시가 없으면 덮어쓰기 전에 어떻게 할지 판단하라(이어 쓰기면 append).\n"+
      "- 시나리오를 새로 쓴 뒤 장면 분할이 필요하면 analyze_scenes를 호출할 수 있다. 시나리오에 등장하는 인물·장소를 등록해 달라는 요청이면 add_characters, add_locations를 쓴다.\n"+
      "- 도구 결과에 최신 상태가 담겨 오니 그것을 근거로 다음 행동을 정하라. 이름이 겹치거나 대상이 애매하면 실행 전에 짧게 물어라.\n"+
      "- 삭제 도구는 사용자에게 확인 창이 뜬다. 사용자가 취소하면 그대로 따르라.\n"+
      "- 질문에는 도구 없이 답해도 된다. 실행을 마치면 무엇을 했는지 한국어로 2~3문장 이내로 짧게 알려라. 만든 글 전체를 채팅에 다시 붙이지 마라.\n"+
      "- 매 요청 앞에 [현재 앱 상태]가 붙는다. 그것이 사용자가 지금 보고 있는 화면과 작품 데이터다.\n"+
      "[작품 구조]\n"+
      "- 작품 안에 시나리오 문서들이 있고, 각 문서는 장면(S#1, S#2…)으로, 장면은 컷(웹툰은 칸)으로 나뉜다. 문서는 작품 유형에 따라 화(드라마·애니 롱·웹툰), 시퀀스(장편 영화), 버전(광고)이라 부르고, 단편·숏 애니는 보통 문서 하나다. 도구의 episode 값은 목록 순서 번호(1부터)다. [현재 앱 상태]의 작품 유형·구조를 따라 사용자에게 그 이름으로 말하라.\n"+
      "- 작품 유형은 update_project_info의 format으로 바꿀 수 있다(데이터는 그대로).\n"+
      "- 인물·장소·룩 가이드(작품 공통 룩)는 작품(시리즈)에 한 번 등록하면 모든 에피소드가 공유한다. 컷·룩·이미지를 만들 때 장면의 등장인물·장소 이름으로 등록된 시트를 앱이 자동으로 찾아 붙이므로, 사용자에게 시트를 첨부하라고 요구하지 마라.\n"+
      "- '2화 5장면 컷 만들어줘' 같은 요청은 generate_cuts(episode=2, scene_number=5)로 바로 실행한다. 그 화에 장면이 아직 없으면 open_episode 후 analyze_scenes를 먼저 한다.\n"+
      "- 장면의 인물이 등록되어 있지 않으면(결과의 '미등록') 등록을 제안하거나, 사용자가 원하면 add_characters로 등록하라.";
    const AI_TOOLS=[
      {name:"write_scenario",description:"현재 열린 시나리오(스토리) 문서의 본문을 쓴다. mode='replace'는 본문 전체를 바꾸고, 'append'는 끝에 이어 붙인다. 결과는 시나리오 편집기에 바로 보인다.",
        input_schema:{type:"object",properties:{
          text:{type:"string",description:"쓸 시나리오 본문. 장면은 'S#1. 장소 / 시간' 제목 줄로 시작."},
          mode:{type:"string",enum:["replace","append"],description:"replace=전체 교체, append=끝에 이어 쓰기"}},
          required:["text","mode"],additionalProperties:false}},
      {name:"create_scenario_document",description:"새 에피소드(다음 화 시나리오 문서)를 목록 끝에 만들고 연다. name은 에피소드 제목(선택, 화 번호는 자동). text를 주면 본문도 함께 쓴다.",
        input_schema:{type:"object",properties:{
          name:{type:"string",description:"문서 이름"},
          text:{type:"string",description:"처음 본문(선택)"}},
          required:["name"],additionalProperties:false}},
      {name:"open_scenario_document",description:"이름으로 시나리오 문서(에피소드)를 찾아 연다. 화 번호로 열 때는 open_episode를 쓴다.",
        input_schema:{type:"object",properties:{name:{type:"string"}},required:["name"],additionalProperties:false}},
      {name:"open_episode",description:"순서 번호로 문서(화·시퀀스·버전)를 열어 시나리오 편집기에 띄운다. 예: 2화 → episode=2.",
        input_schema:{type:"object",properties:{episode:{type:"integer",minimum:1}},required:["episode"],additionalProperties:false}},
      {name:"generate_cuts",description:"지정한 문서(화·시퀀스·버전)의 장면을 컷 리스트(웹툰이면 칸)로 분해한다(앱의 '컷 생성'과 같다). 룩 가이드에서 적용한 룩과 장면의 등장인물·장소 시트가 자동으로 첨부된다. 이미 컷이 있으면 사용자에게 다시 만들지 확인 창이 뜬다. 끝나면 그 장면의 스토리보드 화면을 연다.",
        input_schema:{type:"object",properties:{
          episode:{type:"integer",minimum:1,description:"문서 순서 번호(2화=2, 시퀀스 3=3). 생략하면 지금 열린 문서"},
          scene_number:{type:"integer",minimum:1,description:"장면 번호(S#)"},
          count:{type:"integer",minimum:1,maximum:40,description:"컷 개수(선택)"},
          duration:{type:"integer",minimum:1,maximum:30,description:"컷당 길이 초(선택)"}},
          required:["scene_number"],additionalProperties:false}},
      {name:"set_series_style",description:"룩 가이드에서 지금 적용 중인 룩의 설명(모든 에피소드에 공통 적용되는 톤앤매너·조명·카메라·렌즈·색 처리·질감·인물 표현 규칙. 화면비·해상도는 넣지 않는다)을 바꾼다. 적용한 룩이 없으면 '기본 룩'을 만들어 적용한다. 컷·룩·이미지 생성에 자동으로 붙는다.",
        input_schema:{type:"object",properties:{style:{type:"string"}},required:["style"],additionalProperties:false}},
      {name:"rename_scenario_document",description:"현재 열린 시나리오 문서의 이름을 바꾼다.",
        input_schema:{type:"object",properties:{name:{type:"string"}},required:["name"],additionalProperties:false}},
      {name:"analyze_scenes",description:"현재 시나리오를 장면 단위로 분할한다(앱의 '장면 분석' 버튼과 같다). 이미 장면이 있으면 사용자에게 확인 창이 뜨고, 다시 분석하면 기존 컷이 지워진다.",
        input_schema:{type:"object",properties:{},additionalProperties:false}},
      {name:"add_characters",description:"인물(캐릭터)을 등록한다. 여러 명을 한 번에 넣을 수 있다.",
        input_schema:{type:"object",properties:{characters:{type:"array",items:{type:"object",properties:{
          name:{type:"string"},
          role:{type:"string",enum:["lead","support","none"],description:"lead=주연, support=조연, none=미배정"},
          description:{type:"string",description:"외형·성격·나이 등 묘사"}},
          required:["name"],additionalProperties:false}}},
          required:["characters"],additionalProperties:false}},
      {name:"update_character",description:"등록된 인물의 이름·역할·묘사를 바꾼다. target은 지금 이름.",
        input_schema:{type:"object",properties:{
          target:{type:"string"},name:{type:"string"},
          role:{type:"string",enum:["lead","support","none"]},description:{type:"string"}},
          required:["target"],additionalProperties:false}},
      {name:"delete_character",description:"등록된 인물을 삭제한다. 사용자 확인 창이 뜬다.",
        input_schema:{type:"object",properties:{target:{type:"string"}},required:["target"],additionalProperties:false}},
      {name:"add_locations",description:"장소를 등록한다. 여러 곳을 한 번에 넣을 수 있다.",
        input_schema:{type:"object",properties:{locations:{type:"array",items:{type:"object",properties:{
          name:{type:"string"},
          role:{type:"string",enum:["main","sub","none"],description:"main=주요 장소, sub=보조 장소, none=미배정"},
          description:{type:"string",description:"공간·분위기·시간대 등 묘사"}},
          required:["name"],additionalProperties:false}}},
          required:["locations"],additionalProperties:false}},
      {name:"update_location",description:"등록된 장소의 이름·역할·묘사를 바꾼다. target은 지금 이름.",
        input_schema:{type:"object",properties:{
          target:{type:"string"},name:{type:"string"},
          role:{type:"string",enum:["main","sub","none"]},description:{type:"string"}},
          required:["target"],additionalProperties:false}},
      {name:"delete_location",description:"등록된 장소를 삭제한다. 사용자 확인 창이 뜬다.",
        input_schema:{type:"object",properties:{target:{type:"string"}},required:["target"],additionalProperties:false}},
      {name:"update_project_info",description:"기획 정보(작품 제목, 로그라인, 장르, 기획 의도와 주제, 톤앤매너, 시놉시스, 세계관과 규칙, 참고 작품, 하지 않을 것, 작품 유형, 러닝타임, 화면비, 해상도)를 바꾼다. 바꿀 항목만 넣는다.",
        input_schema:{type:"object",properties:{
          title:{type:"string"},logline:{type:"string"},genre:{type:"string"},
          intent:{type:"string"},tone:{type:"string"},synopsis:{type:"string"},world:{type:"string"},refWorks:{type:"string"},dont:{type:"string"},
          format:{type:"string",enum:FORMAT_KEYS,description:"작품 유형: film_short=영화 단편, film_feature=영화 장편, drama_short=드라마 숏폼, drama_long=드라마 롱폼, anim_short=애니 숏, anim_long=애니 롱, ad=광고, webtoon=웹툰"},
          runtime:{type:"string"},aspect:{type:"string"},resolution:{type:"string"}},
          additionalProperties:false}},
      {name:"navigate",description:"화면을 이동한다. home=홈(작품 목록), plan=기획, scenario=시나리오 편집기, characters=인물, locations=장소, storyboard=장면 스토리보드(scene_number 필요, episode 생략 시 지금 에피소드).",
        input_schema:{type:"object",properties:{
          page:{type:"string",enum:["home","plan","scenario","characters","locations","storyboard"]},
          view:{type:"string",description:"characters: casting|board|relations, locations: gen|board"},
          episode:{type:"integer"},
          scene_number:{type:"integer"}},
          required:["page"],additionalProperties:false}}
    ];
    const AI_TOOL_LABEL={write_scenario:"시나리오 작성",create_scenario_document:"새 스토리 문서",open_scenario_document:"문서 열기",
      rename_scenario_document:"문서 이름 변경",analyze_scenes:"장면 분석",add_characters:"인물 추가",update_character:"인물 수정",
      delete_character:"인물 삭제",add_locations:"장소 추가",update_location:"장소 수정",delete_location:"장소 삭제",
      update_project_info:"기획 정보 수정",navigate:"화면 이동",
      open_episode:"에피소드 열기",generate_cuts:"컷 생성",set_series_style:"룩 수정"};
    const AI_READONLY_TOOLS=new Set(["navigate","open_scenario_document","open_episode"]);
    const CHAR_ROLE={lead:"주연",support:"조연",none:"미배정"}, LOC_ROLE={main:"주요",sub:"보조",none:"미배정"};

    function aiBuildContext(){
      const parts=[];
      parts.push("사용자 화면 위치: "+aiCtxLabel());
      parts.push("작품 제목: "+(projectTitle||"(없음)"));
      const pm=[["로그라인",projectMeta.logline],["장르",projectMeta.genre],["러닝타임",projectMeta.runtime],["화면비",projectMeta.aspect],["해상도",projectMeta.resolution]]
        .filter(x=>x[1]&&String(x[1]).trim()).map(x=>x[0]+": "+x[1]);
      parts.push("기획 정보: "+(pm.length?pm.join(" / "):"(비어 있음)"));
      { const pt=planText("note"); if(pt)parts.push("기획 화면에 적은 내용:\n"+pt); }
      parts.push("작품 유형: "+(fmtKey()?fmt().label:"(미지정 — 시리즈처럼 화 단위)")+" · 구조: "+fmt().tree+" · 문서 단계 이름: "+unitGroupLabel());
      { const cl=curLook(); parts.push("룩 가이드(적용 룩): "+(cl?(cl.name||"룩")+" — "+(String(cl.desc||"").trim()||"(설명 없음)")+((cl.refs||[]).length?" · 참고 이미지 "+cl.refs.length+"장":""):"(없음)")); }
      parts.push(unitGroupLabel()+": "+scenarios.map(s=>(s.id===activeId?"▶":"")+epLabel(s)+"(장면 "+(s.scenes||[]).length+"개)").join(", "));
      const a=active();
      if(a){
        const txt=(a.id===activeId&&!uiStale)?editor.value:(a.text||"");
        parts.push("현재 열린 에피소드: "+epLabel(a)+" · 본문 "+txt.length+"자 · 장면 "+a.scenes.length+"개");
        const scl=a.scenes.map(sc=>scNo(sc.number)+" "+stripSlug(sc.title)+((a.cutsByScene[sc.id]||[]).length?(" (컷 "+(a.cutsByScene[sc.id]||[]).length+"개)"):"")).join(" / ");
        if(scl)parts.push("장면 목록: "+scl);
        parts.push("[현재 문서 본문]\n"+(txt.trim()?(txt.length>AI_TEXT_MAX?txt.slice(0,AI_TEXT_MAX)+"\n…(이하 생략)":txt):"(비어 있음)")+"\n[본문 끝]");
      }
      if($("#sw")&&$("#sw").classList.contains("show")&&a){
        const sc=a.scenes.find(x=>x.id===swSceneId);
        if(sc){
          const d=["지금 보는 장면: "+scNo(sc.number)+" "+stripSlug(sc.title)];
          if(sc.characters)d.push("등장인물: "+sc.characters);
          if(sc.location)d.push("장소: "+sc.location);
          if(sc.look)d.push("장면 룩: "+sc.look);
          const cuts=(a.cutsByScene[sc.id]||[]);
          if(cuts.length)d.push("컷: "+cuts.map(c=>"컷"+c.number+"("+(c.shot||"?")+"/"+(c.camera||"?")+")").join(", "));
          parts.push(d.join(" · "));
        }
      }
      parts.push("등록 인물: "+(projectCast.chars.length?projectCast.chars.map(c=>c.name+"("+(CHAR_ROLE[c.role]||"미배정")+")"+(c.prompt?": "+String(c.prompt).slice(0,120):"")).join(" | "):"(없음)"));
      parts.push("등록 장소: "+(projectLocs.locs.length?projectLocs.locs.map(l=>l.name+"("+(LOC_ROLE[l.role]||"미배정")+")"+(l.prompt?": "+String(l.prompt).slice(0,120):"")).join(" | "):"(없음)"));
      return parts.join("\n");
    }
    function aiStateBrief(){
      const a=active();
      return "작품: "+(projectTitle||"(제목 없음)")+" · 에피소드 "+scenarios.length+"개 · 열린 에피소드: "+(a?epLabel(a)+" ("+((a.id===activeId?editor.value:a.text)||"").length+"자, 장면 "+a.scenes.length+"개)":"없음")+
        " · 인물 "+projectCast.chars.length+"명 · 장소 "+projectLocs.locs.length+"곳 · 화면: "+aiCtxLabel();
    }

    /* --- 화면 이동 도우미 --- */
    function aiCloseOverlays(){
      if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();
      if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();
      if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
      if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
      if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    }
    function aiShowScenario(){
      aiCloseOverlays();
      if($("#index")&&!$("#index").classList.contains("hidden"))enterWorkspace();
      treeOpen.add("grp-scn"); if(activeId)treeOpen.add(activeId);
      renderTree();
    }
    // 데이터가 바뀐 뒤 열려 있는 화면을 다시 그린다.
    function aiRefreshViews(){
      setTopTitle(); renderTree();
      if($("#castpage")&&$("#castpage").classList.contains("show"))renderCastView();
      if($("#locpage")&&$("#locpage").classList.contains("show"))renderLocView();
      if(dashShown())renderPlanPage();
      if($("#index")&&!$("#index").classList.contains("hidden"))renderIndex();
      updateAiCtx();
    }
    function aiFindByName(list,target){
      const t=String(target||"").trim(); if(!t)return {err:"대상 이름이 비어 있습니다."};
      let hit=list.filter(x=>(x.name||"").trim()===t);
      if(!hit.length)hit=list.filter(x=>(x.name||"").includes(t)||t.includes((x.name||"").trim()||"\u0000"));
      if(!hit.length)return {err:"'"+t+"'을(를) 찾지 못했습니다. 지금 목록: "+(list.map(x=>x.name).join(", ")||"(없음)")};
      if(hit.length>1)return {err:"'"+t+"'에 해당하는 항목이 여러 개입니다: "+hit.map(x=>x.name).join(", ")+". 정확한 이름을 쓰세요."};
      return {item:hit[0]};
    }
    function aiStr(v){ return typeof v==="string"?v:(v==null?"":String(v)); }

    // 화 번호(1부터)로 에피소드를 찾는다. 생략하면 지금 열린 에피소드.
    function aiEpisode(no){
      if(no==null||no==="")return active();
      const n=parseInt(no,10), d=scenarios[n-1];
      if(!d)throw new Error(unitNoLabel(n)+"이(가) 없습니다. 지금 목록: "+scenarios.map(epLabel).join(", "));
      return d;
    }
    function aiOpenEpisode(d){
      if($("#index")&&!$("#index").classList.contains("hidden"))enterWorkspace();
      if(d&&d.id!==activeId)switchScenario(d.id);
    }
    /* --- 도구 실행: 결과 문자열을 돌려준다(오류는 throw) --- */
    async function aiRunTool(name,inp){
      inp=(inp&&typeof inp==="object")?inp:{};
      switch(name){
        case "write_scenario":{
          const text=aiStr(inp.text), mode=inp.mode==="append"?"append":"replace";
          if(!text.trim())throw new Error("text가 비어 있습니다.");
          aiShowScenario();
          const a=active(); if(!a)throw new Error("열린 시나리오 문서가 없습니다.");
          const cur=editor.value;
          const next=mode==="append"&&cur.trim()?cur.replace(/\s*$/,"")+"\n\n"+text:text;
          editor.value=next; a.text=next; uiStale=false;
          updateHighlight(); persistLocal();
          editor.scrollTop=mode==="append"?editor.scrollHeight:0;
          let r="'"+epLabel(a)+"'에 "+(mode==="append"?"이어 썼습니다":"본문을 썼습니다")+" (현재 "+next.length+"자).";
          if(a.scenes.length)r+=" 주의: 이 문서에는 이전 장면 분석 결과("+a.scenes.length+"개 장면)가 남아 있어 새 본문과 맞지 않을 수 있습니다. 필요하면 analyze_scenes를 실행하세요.";
          return r;
        }
        case "create_scenario_document":{
          const nm=aiStr(inp.name).trim()||undefined;
          aiShowScenario();
          saveActiveFromUI();
          const o=newScenarioObj(nm); scenarios.push(o); activeId=o.id;
          treeOpen.add("grp-scn"); treeOpen.add(o.id); loadActiveIntoUI();
          if(aiStr(inp.text).trim()){ editor.value=aiStr(inp.text); o.text=editor.value; updateHighlight(); }
          renderTree(); persistLocal();
          return "새 에피소드 '"+epLabel(o)+"'을(를) 만들고 열었습니다"+(o.text?" (본문 "+o.text.length+"자)":"")+".";
        }
        case "open_scenario_document":{
          const f=aiFindByName(scenarios,inp.name); if(f.err)throw new Error(f.err);
          aiShowScenario();
          if(f.item.id!==activeId)switchScenario(f.item.id);
          renderTree();
          return "'"+epLabel(f.item)+"'을(를) 열었습니다. 본문 "+(f.item.text||"").length+"자, 장면 "+f.item.scenes.length+"개.";
        }
        case "rename_scenario_document":{
          const a=active(); const nm=aiStr(inp.name).trim();
          if(!a)throw new Error("열린 문서가 없습니다."); if(!nm)throw new Error("name이 비어 있습니다.");
          const old=epLabel(a); a.name=nm; a.nameFull=false; renderTree(); setTopTitle(); persistLocal();
          return "문서 이름을 '"+old+"'에서 '"+epLabel(a)+"'(으)로 바꿨습니다.";
        }
        case "analyze_scenes":{
          aiShowScenario();
          if(!editor.value.trim())throw new Error("시나리오 본문이 비어 있어 분석할 수 없습니다.");
          const before=scenes;
          await analyzeScenes();
          if(scenes===before)return "장면 분석이 실행되지 않았습니다(사용자가 취소했거나 실패).";
          persistLocal(); renderTree();
          return scenes.length+"개 장면으로 분할했습니다: "+scenes.map(s=>scNo(s.number)+" "+stripSlug(s.title)).join(" / ");
        }
        case "add_characters":{
          const list=Array.isArray(inp.characters)?inp.characters:[];
          if(!list.length)throw new Error("characters가 비어 있습니다.");
          const added=[], skipped=[];
          list.forEach(x=>{
            const nm=aiStr(x&&x.name).trim(); if(!nm)return;
            if(projectCast.chars.some(c=>(c.name||"").trim()===nm)){ skipped.push(nm); return; }
            const desc=aiStr(x.description).trim();
            const role=["lead","support","none"].includes(x.role)?x.role:"none";
            projectCast.chars.push({id:nid("char"),name:nm,role,prompt:desc,svg:genCharPortrait(desc||nm,hashStr(nm+"|"+desc+"|"+Date.now()))});
            added.push(nm+"("+CHAR_ROLE[role]+")");
          });
          persistLocal(); aiRefreshViews();
          return (added.length?"인물 "+added.length+"명 추가: "+added.join(", ")+".":"추가된 인물 없음.")+(skipped.length?" 이미 있어 건너뜀: "+skipped.join(", ")+".":"")+" 현재 인물: "+projectCast.chars.map(c=>c.name).join(", ");
        }
        case "update_character":{
          const f=aiFindByName(projectCast.chars,inp.target); if(f.err)throw new Error(f.err);
          const c=f.item, ch=[];
          if(aiStr(inp.name).trim()){ c.name=aiStr(inp.name).trim(); ch.push("이름"); }
          if(["lead","support","none"].includes(inp.role)){ c.role=inp.role; ch.push("역할"); }
          if(typeof inp.description==="string"){ c.prompt=inp.description; ch.push("묘사"); }
          if(!ch.length)throw new Error("바꿀 항목이 없습니다.");
          persistLocal(); aiRefreshViews();
          return "인물 '"+c.name+"'의 "+ch.join("·")+"을(를) 바꿨습니다.";
        }
        case "delete_character":{
          const f=aiFindByName(projectCast.chars,inp.target); if(f.err)throw new Error(f.err);
          if(!(await confirmDialog("AI가 인물 '"+f.item.name+"'을(를) 삭제하려고 합니다. 삭제할까요?")))return "사용자가 삭제를 취소했습니다.";
          projectCast.chars=projectCast.chars.filter(c=>c.id!==f.item.id); castCleanRels();
          persistLocal(); aiRefreshViews();
          return "인물 '"+f.item.name+"'을(를) 삭제했습니다.";
        }
        case "add_locations":{
          const list=Array.isArray(inp.locations)?inp.locations:[];
          if(!list.length)throw new Error("locations가 비어 있습니다.");
          const added=[], skipped=[];
          list.forEach(x=>{
            const nm=aiStr(x&&x.name).trim(); if(!nm)return;
            if(projectLocs.locs.some(l=>(l.name||"").trim()===nm)){ skipped.push(nm); return; }
            const desc=aiStr(x.description).trim();
            const role=["main","sub","none"].includes(x.role)?x.role:"none";
            projectLocs.locs.push({id:nid("locx"),name:nm,role,prompt:desc,svg:genLocScene(desc||nm,hashStr(nm+"|"+desc+"|"+Date.now()))});
            added.push(nm+"("+LOC_ROLE[role]+")");
          });
          persistLocal(); aiRefreshViews();
          return (added.length?"장소 "+added.length+"곳 추가: "+added.join(", ")+".":"추가된 장소 없음.")+(skipped.length?" 이미 있어 건너뜀: "+skipped.join(", ")+".":"")+" 현재 장소: "+projectLocs.locs.map(l=>l.name).join(", ");
        }
        case "update_location":{
          const f=aiFindByName(projectLocs.locs,inp.target); if(f.err)throw new Error(f.err);
          const l=f.item, ch=[];
          if(aiStr(inp.name).trim()){ l.name=aiStr(inp.name).trim(); ch.push("이름"); }
          if(["main","sub","none"].includes(inp.role)){ l.role=inp.role; ch.push("역할"); }
          if(typeof inp.description==="string"){ l.prompt=inp.description; ch.push("묘사"); }
          if(!ch.length)throw new Error("바꿀 항목이 없습니다.");
          persistLocal(); aiRefreshViews();
          return "장소 '"+l.name+"'의 "+ch.join("·")+"을(를) 바꿨습니다.";
        }
        case "delete_location":{
          const f=aiFindByName(projectLocs.locs,inp.target); if(f.err)throw new Error(f.err);
          if(!(await confirmDialog("AI가 장소 '"+f.item.name+"'을(를) 삭제하려고 합니다. 삭제할까요?")))return "사용자가 삭제를 취소했습니다.";
          projectLocs.locs=projectLocs.locs.filter(l=>l.id!==f.item.id);
          persistLocal(); aiRefreshViews();
          return "장소 '"+f.item.name+"'을(를) 삭제했습니다.";
        }
        case "update_project_info":{
          const ch=[];
          if(aiStr(inp.title).trim()){ projectTitle=aiStr(inp.title).trim(); ch.push("제목"); }
          [["logline","로그라인"],["genre","장르"],["intent","기획 의도와 주제"],["tone","톤앤매너"],["synopsis","시놉시스"],["world","세계관과 규칙"],["refWorks","참고 작품"],["dont","하지 않을 것"],["runtime","러닝타임"],["aspect","화면비"],["resolution","해상도"]].forEach(([k,lb])=>{
            if(typeof inp[k]==="string"){ projectMeta[k]=inp[k].trim(); ch.push(lb); }
          });
          if(FORMATS[inp.format]){ setProjectFormat(inp.format); ch.push("작품 유형("+fmt().label+")"); }
          if(!ch.length)throw new Error("바꿀 항목이 없습니다.");
          afterProjectInfoChange(); aiRefreshViews();
          return "기획 정보의 "+ch.join("·")+"을(를) 바꿨습니다.";
        }
        case "open_episode":{
          const d=aiEpisode(inp.episode); aiShowScenario(); aiOpenEpisode(d); renderTree();
          return epLabel(d)+"을(를) 열었습니다. 본문 "+(d.text||"").length+"자, 장면 "+d.scenes.length+"개"+(d.scenes.length?": "+d.scenes.map(s=>scNo(s.number)+" "+stripSlug(s.title)).join(" / "):" (장면 분석 전)")+".";
        }
        case "generate_cuts":{
          const d=aiEpisode(inp.episode);
          const n=parseInt(inp.scene_number,10);
          const sc=d.scenes.find(s=>Number(s.number)===n);
          if(!sc)throw new Error(epLabel(d)+"에 "+scNo(n)+" 장면이 없습니다. 장면 "+d.scenes.length+"개"+(d.scenes.length?"":" — 먼저 open_episode 후 analyze_scenes로 장면을 나누세요")+".");
          aiShowScenario(); aiOpenEpisode(d);
          selectedSceneId=sc.id;
          const before=cutsByScene[sc.id];
          const cnt=parseInt(inp.count,10), dur=parseInt(inp.duration,10);
          await generateCuts({count:cnt>0?cnt:null, dur:dur>0?dur:null});
          const after=cutsByScene[sc.id];
          if(after===before||!Array.isArray(after))return "컷 생성이 실행되지 않았습니다(사용자가 취소했거나 실패).";
          persistLocal();
          openSceneWorkspace(sc.id); updateAiCtx();
          const as=sceneAssets(sc);
          const att=[as.chars.length?("인물 "+as.chars.map(c=>c.name).join(", ")):"", as.loc?("장소 "+as.loc.name):"", as.style?"룩 가이드":""].filter(Boolean);
          return epLabel(d)+" "+scNo(n)+" "+stripSlug(sc.title)+": "+cutWord()+" "+after.length+"개를 만들었습니다. 자동 첨부: "+(att.join(" · ")||"없음")+
            (as.missing.length?". 미등록 인물(시트 없음): "+as.missing.join(", "):"")+". 콘티 화면을 열었습니다.";
        }
        case "set_series_style":{
          setLookText(aiStr(inp.style)); aiRefreshViews(); renderPlanLook();
          return projectMeta.seriesStyle?"룩 가이드의 적용 룩을 바꿨습니다: "+projectMeta.seriesStyle:"적용 룩 설명을 비웠습니다.";
        }
        case "navigate":{
          const pg=inp.page;
          if(pg==="home"){ aiCloseOverlays(); goIndex(); }
          else if(pg==="plan"){ openPlanPage(); }
          else if(pg==="scenario"){ aiShowScenario(); }
          else if(pg==="characters"){ if($("#index")&&!$("#index").classList.contains("hidden"))enterWorkspace(); openCastPage(["casting","board","relations"].includes(inp.view)?inp.view:"casting"); }
          else if(pg==="locations"){ if($("#index")&&!$("#index").classList.contains("hidden"))enterWorkspace(); openLocPage(["gen","board"].includes(inp.view)?inp.view:"gen"); }
          else if(pg==="storyboard"){
            const a=aiEpisode(inp.episode); const sc=a&&a.scenes.find(s=>Number(s.number)===Number(inp.scene_number));
            if(!sc)throw new Error(epLabel(a)+"에 "+scNo(inp.scene_number)+" 장면이 없습니다. 장면 수: "+(a?a.scenes.length:0)+"개(장면 분석이 먼저 필요할 수 있음).");
            aiOpenEpisode(a);
            if(selectedSceneId!==sc.id)selectScene(sc.id); openSceneWorkspace(sc.id);
          }
          else throw new Error("알 수 없는 화면: "+pg);
          updateAiCtx();
          return "화면을 이동했습니다. 지금 화면: "+aiCtxLabel();
        }
      }
      throw new Error("알 수 없는 도구: "+name);
    }

    /* --- 채팅 화면 표시 --- */
    function aiAction(text,state){
      const empty=log.querySelector(".ai-empty"); if(empty)empty.remove();
      const d=document.createElement("div"); d.className="ai-act"+(state?" "+state:""); d.textContent=text;
      log.appendChild(d); log.scrollTop=log.scrollHeight; return d;
    }
    function aiUndoButton(msgEl,snap){
      const b=document.createElement("button"); b.className="ai-undo"; b.textContent="↺ 이 변경 되돌리기";
      b.addEventListener("click",async()=>{
        if(aiBusyFlag)return;
        if(!(await confirmDialog("AI가 이번에 바꾼 내용을 모두 이전 상태로 되돌릴까요? (그 뒤에 직접 고친 내용도 함께 되돌아갑니다)")))return;
        const sw=$("#sw")&&$("#sw").classList.contains("show");
        if(sw)closeSceneWorkspace();
        applyProjectData(JSON.parse(snap)); refreshProjectUI(); persistLocal(); aiRefreshViews();
        b.disabled=true; b.textContent="되돌렸습니다";
        toast("AI 변경을 되돌렸습니다.");
      });
      msgEl.insertAdjacentElement("afterend",b); log.scrollTop=log.scrollHeight;
    }

    async function aiSend(){
      const t=(input.value||"").trim(); if(!t||aiBusyFlag)return;
      if(!aiPanel.model){ aiRenderGate(); toast("먼저 오케스트레이터를 선택하세요.",true); return; }
      input.value=""; aiAppend("user",t);
      if(JSON.stringify(aiMsgs).length>AI_HIST_MAX){ aiMsgs=[]; aiAction("대화가 길어져 새 대화로 이어갑니다.","info"); }
      const turnStart=aiMsgs.length; aiLogSave("user",t);
      saveActiveFromUI();
      aiMsgs.push({role:"user",content:"[현재 앱 상태]\n"+aiBuildContext()+"\n\n[사용자 요청]\n"+t});
      let thinking=aiAppend("bot","생각 중…");
      aiBusyFlag=true;
      const costJob=aiCostBegin("AI 채팅");
      costJob.multi=true;   // 도구를 실행하며 여러 번 호출할 수 있어 예상은 첫 호출 기준
      let snap=null, changed=false, lastText="";
      try{
        for(let step=0;step<16;step++){
          const res=await aiRequest({system:AI_SYSTEM,messages:aiMsgs,tools:AI_TOOLS,model:aiPanel.model});
          const content=res.content||[];
          aiMsgs.push({role:"assistant",content});
          const text=content.filter(b=>b.type==="text").map(b=>b.text).join("\n").trim();
          if(text)lastText=text;
          const uses=content.filter(b=>b.type==="tool_use");
          if(res.stop_reason==="max_tokens"&&uses.length){
            // 도구 입력이 잘렸을 수 있으므로 실행하지 않고 다시 요청한다.
            aiMsgs.push({role:"user",content:uses.map(u=>({type:"tool_result",tool_use_id:u.id,is_error:true,content:"응답 길이 한도에 걸려 입력이 잘렸습니다. 더 짧게 나눠서 다시 호출하세요."}))});
            continue;
          }
          if(res.stop_reason!=="tool_use"||!uses.length)break;
          if(text)thinking.textContent=text; else thinking.remove();
          const results=[];
          for(const u of uses){
            const label=AI_TOOL_LABEL[u.name]||u.name;
            const act=aiAction("⋯ "+label,"run");
            if(!snap&&!AI_READONLY_TOOLS.has(u.name)){ saveActiveFromUI(); snap=JSON.stringify(projectPayload()); }
            try{
              const out=await aiRunTool(u.name,u.input);
              act.textContent="✓ "+label; act.className="ai-act done";
              if(!AI_READONLY_TOOLS.has(u.name))changed=true;
              results.push({type:"tool_result",tool_use_id:u.id,content:out+"\n[최신 상태] "+aiStateBrief()});
            }catch(err){
              act.textContent="✕ "+label+" 실패"; act.className="ai-act fail"; act.title=(err&&err.message)||"";
              results.push({type:"tool_result",tool_use_id:u.id,is_error:true,content:"실패: "+((err&&err.message)||"알 수 없는 오류")});
            }
          }
          aiMsgs.push({role:"user",content:results});
          thinking=aiAppend("bot","생각 중…");
        }
        // 마지막 메시지가 도구 결과로 끝났다면(반복 한도) 다음 요청이 이어지도록 짧은 응답을 남긴다.
        if(aiMsgs.length&&aiMsgs[aiMsgs.length-1].role==="user")aiMsgs.push({role:"assistant",content:[{type:"text",text:"(작업 단계가 많아 여기서 멈췄습니다.)"}]});
        thinking.textContent=lastText||(changed?"요청한 작업을 실행했어요.":"(응답이 비어 있습니다)");
        aiLogSave("assistant",thinking.textContent);
        if(changed&&snap)aiUndoButton(thinking,snap);
      }catch(err){
        aiMsgs.length=turnStart;   // 실패한 요청은 대화 기록에서 뺀다
        if(err&&err.message==="NO_KEY"){
          thinking.textContent="Anthropic API 키가 없어요. 아래에 키를 입력하면 바로 시작할 수 있어요.";
          aiRenderGate();
        }else if(err&&err.message===AI_CANCELLED){
          thinking.textContent="취소했어요. 비용은 나가지 않았어요.";
        }else{
          thinking.textContent="호출에 실패했습니다: "+(err&&err.message||"알 수 없는 오류");
        }
        if(changed&&snap)aiUndoButton(thinking,snap);
      }finally{
        aiCostEnd(costJob);
        aiBusyFlag=false; log.scrollTop=log.scrollHeight;
      }
    }
    const send=$("#ai-send"); if(send)send.addEventListener("click",aiSend);
    if(input)input.addEventListener("keydown",e=>{ if(e.key==="Enter"&&e.shiftKey){ e.preventDefault(); aiSend(); } });
    document.addEventListener("click",()=>updateAiCtx(),true);
    applyAiPanel();
    aiRenderGate();
  })();
  /* ===== 라이브러리: 내 폴더·파일 보관함 (2026-12-16, 공용으로 바꿈) =====
     사용자가 마음대로 폴더를 만들고 아무 파일이나 올려 두는 곳. 모든 작품이 함께 쓴다(어느 작품에서 열어도 같은 보관함).
     - 목록: Store 키 "epicrew_assets.v1" = {folders:[{id,name,parent}], items:[{id,mid,name,type,size,folder,ts}], trash:[…]}
       (parent·folder: null = 맨 위). 예전 작품별 라이브러리(작품 데이터의 projectFiles·휴지통의 afile/afolder)은
       store.js 이주(v5)와 작품을 열 때(fpAdopt)에 이리로 옮긴다. 여러 작품에 있었으면 작품 이름 폴더로 묶는다.
     - 파일 내용: 타임라인 소리와 같은 Store 키 "epicrew_media.<mid>" 에 data:… 로 저장.
       백업에 함께 들어가고, 클라우드는 그림·소리처럼 Storage 버킷(epicrew)에 파일로 떼어 올린다. 파일당 50MB까지.
     - 지우면 라이브러리 휴지통(projectFiles.trash, kind afile / afolder)으로. 휴지통 화면에 작품 휴지통과 함께 보인다.
       휴지통에서 영구 삭제·비우기를 해야 파일 내용도 지운다(fpSweep).
     - 조작: 한 번 클릭 = 선택, 더블클릭 = 폴더 들어가기·파일 크게 보기, 체크박스·Ctrl·Shift·빈 곳에서 끌기 = 여러 개 선택,
       선택된 것의 이름을 한 번 더 클릭하거나 F2 = 이름 바꾸기, Delete = 지우기, 카드를 끌어 폴더·경로에 놓기 = 옮기기,
       오른쪽 할 일 목록에 놓기 = 그 파일을 첨부한 요청(note, target "files"). 크게 보기에서 ←/→ = 이전·다음 파일.
     - 화면은 팝업이 아니라 본문 자리(#filepage)에 열린다. 할 일 목록을 가리지 않는다. */
  // FP_MEDIA·FP_MAX·FP_KEY는 맨 위(룩 가이드도 씀)
  function fpNorm(d){
    d=(d&&typeof d==="object")?d:{};
    const folders=(Array.isArray(d.folders)?d.folders:[]).filter(x=>x&&x.id).map(x=>({id:x.id,name:String(x.name||"폴더"),parent:x.parent||null,ts:x.ts||0}));
    const ids=new Set(folders.map(x=>x.id));
    folders.forEach(x=>{ if(x.parent&&!ids.has(x.parent))x.parent=null; });
    const items=(Array.isArray(d.items)?d.items:[]).filter(x=>x&&x.id&&x.mid).map(x=>({...x,folder:(x.folder&&ids.has(x.folder))?x.folder:null}));
    const trash=(Array.isArray(d.trash)?d.trash:[]).filter(t=>t&&t.tid&&(t.kind==="afile"||t.kind==="afolder"));
    return {folders,items,trash};
  }
  function fpLoad(){ try{ return fpNorm(JSON.parse(Store.getItem(FP_KEY)||"null")); }catch(_){ return fpNorm(null); } }
  function fpSave(){ try{ Store.setItem(FP_KEY,JSON.stringify(projectFiles)); }catch(_){} }
  // 예전(작품별) 라이브러리가 작품 데이터에 남아 있으면 공용 보관함으로 옮긴다(클라우드에서 옛 형식이 와도 안전). d를 고친다.
  function fpAdopt(d){
    if(!d||typeof d!=="object")return;
    const pf=d.projectFiles; delete d.projectFiles;
    const tr=Array.isArray(d.trash)?d.trash:[], old=tr.filter(t=>t&&(t.kind==="afile"||t.kind==="afolder"));
    if(old.length)d.trash=tr.filter(t=>!old.includes(t));
    const src=fpNorm(pf), have=new Set(projectFiles.folders.map(x=>x.id).concat(projectFiles.items.map(x=>x.id)));
    const fs=src.folders.filter(x=>!have.has(x.id)), its=src.items.filter(x=>!have.has(x.id));
    const ht=new Set(projectFiles.trash.map(t=>t.tid)), ts=old.filter(t=>!ht.has(t.tid));
    if(!fs.length&&!its.length&&!ts.length)return;
    let wrap=null;
    if((fs.some(x=>!x.parent)||its.some(x=>!x.folder))&&(projectFiles.folders.length||projectFiles.items.length)){
      wrap={id:nid("fd"),name:fpUnique(null,String(d.projectTitle||"").trim()||"이전 작품 파일",true),parent:null,ts:Date.now()};
      projectFiles.folders.push(wrap); }
    fs.forEach(x=>{ if(!x.parent&&wrap)x.parent=wrap.id; projectFiles.folders.push(x); });
    its.forEach(x=>{ if(!x.folder&&wrap)x.folder=wrap.id; projectFiles.items.push(x); });
    projectFiles.trash.unshift(...ts);
    fpSave();
  }
  function fpA(s){ return esc(s).replace(/"/g,"&quot;"); }
  function fpSize(n){ n=+n||0; if(n<1024)return n+" B"; if(n<1048576)return (n/1024).toFixed(n<10240?1:0)+" KB"; return (n/1048576).toFixed(n<10485760?1:0)+" MB"; }
  function fpExt(name){ const m=/\.([a-z0-9]{1,6})$/i.exec(name||""); return m?m[1].toLowerCase():""; }
  function fpType(f){
    const t=(f.type||"").toLowerCase(); if(t)return t;
    const e=fpExt(f.name), map={png:"image/png",jpg:"image/jpeg",jpeg:"image/jpeg",webp:"image/webp",gif:"image/gif",svg:"image/svg+xml",
      mp4:"video/mp4",mov:"video/quicktime",webm:"video/webm",mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4",ogg:"audio/ogg",flac:"audio/flac",
      pdf:"application/pdf",txt:"text/plain",md:"text/markdown",json:"application/json",csv:"text/csv",zip:"application/zip",psd:"image/vnd.adobe.photoshop",blend:"application/x-blender",glb:"model/gltf-binary"};
    return map[e]||"application/octet-stream";
  }
  // 미리보기 종류: img / video / audio / pdf / text / other
  function fpKind(x){ const t=(x.type||"").toLowerCase();
    if(/^image\/(png|jpe?g|webp|gif|svg\+xml|avif|bmp)$/.test(t))return "img";
    if(t.indexOf("video/")===0)return "video"; if(t.indexOf("audio/")===0)return "audio";
    if(t==="application/pdf")return "pdf";
    if(t.indexOf("text/")===0||t==="application/json")return "text";
    return "other"; }
  // 화면에 넣을 주소. 아직 읽지 않은 파일이면 표시만 주고, 화면에 보일 때 js/lazy.js가 원본으로 바꾼다. 내용이 바로 필요하면 await Lazy.real(fpURL(mid)).
  function fpURL(mid){ return mid?Lazy.url(FP_MEDIA+mid):""; }
  function fpSubFolders(p){ return projectFiles.folders.filter(f=>(f.parent||null)===(p||null)).sort((a,b)=>a.name.localeCompare(b.name,"ko",{numeric:true})); }
  function fpFiles(p){ return projectFiles.items.filter(f=>(f.folder||null)===(p||null)).sort((a,b)=>a.name.localeCompare(b.name,"ko",{numeric:true})); }
  function fpDesc(id){ const out=[id]; for(let i=0;i<out.length;i++)projectFiles.folders.forEach(f=>{ if(f.parent===out[i])out.push(f.id); }); return out; }
  function fpPath(id){ const out=[]; let f=projectFiles.folders.find(x=>x.id===id), n=0; while(f&&n++<50){ out.unshift(f); f=projectFiles.folders.find(x=>x.id===f.parent); } return out; }
  function fpCount(id){ const set=new Set(fpDesc(id)); return projectFiles.items.filter(x=>set.has(x.folder)).length; }
  function fpGet(id){ return projectFiles.folders.find(x=>x.id===id)||projectFiles.items.find(x=>x.id===id)||null; }
  function fpIsFolder(id){ return projectFiles.folders.some(x=>x.id===id); }
  function fpUnique(parent,base,isFolder,skipId){
    const names=new Set((isFolder?fpSubFolders(parent):fpFiles(parent)).filter(x=>x.id!==skipId).map(x=>x.name));
    if(!names.has(base))return base;
    const e=isFolder?"":fpExt(base), stem=e?base.slice(0,-(e.length+1)):base;
    for(let i=2;;i++){ const n=stem+" ("+i+")"+(e?"."+e:""); if(!names.has(n))return n; }
  }
  const FP_ICON_FOLDER='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7.5a2 2 0 0 1 2-2h4.2l2 2.2H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';
  function fpThumb(x){
    const k=fpKind(x), u=(k==="img"||k==="video")?fpURL(x.mid):"";
    if(k==="img"&&u)return '<img src="'+u+'" alt="" loading="lazy" draggable="false">';
    if(k==="video"&&u)return '<video src="'+u+'#t=0.1" muted preload="metadata"></video><span class="fp-badge">영상</span>';
    return '<span class="fp-ext">'+esc((fpExt(x.name)||"파일").toUpperCase())+'</span>';
  }
  /* ===== 파일 고르기: "내 PC에서 찾기" / "라이브러리에서 찾기" (2026-12-17) =====
     앱에서 파일을 올리는 버튼(라이브러리 메뉴 자체와 백업 가져오기는 빼고)을 누르면 작은 메뉴가 떠서 둘 중 하나를 고른다.
     - 내 PC에서 찾기 = 예전처럼 그 버튼의 <input type=file>을 연다.
     - 라이브러리에서 찾기 = 라이브러리(공용 보관함)에서 그 자리에 맞는 종류(accept)의 파일만 보여 주는 화면(#apick)을 본문 자리에 연다.
       할 일 목록(오른쪽 패널)은 가리지 않는다. 고른 파일은 File로 바꿔 같은 input에 넣고 change를 보내므로,
       각 자리의 올리기 처리(크기 줄이기·검사 등)는 PC에서 고른 것과 똑같이 돈다.
     - 새로 파일 올리는 자리를 만들면 fi.click() 대신 pickFiles(fi)를 부를 것. */
  let pickXY=null, apk=null;
  document.addEventListener("pointerdown",e=>{ pickXY={x:e.clientX,y:e.clientY}; },true);
  function pickAccepts(accept,x){
    const list=String(accept||"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean); if(!list.length)return true;
    const t=(x.type||"").toLowerCase(), e="."+fpExt(x.name);
    return list.some(a=>a[0]==="."?a===e:(a.endsWith("/*")?t.indexOf(a.slice(0,-1))===0:a===t));
  }
  function pickFiles(fi){
    if(!fi)return; closePickPop();
    const pop=document.createElement("div"); pop.id="pickpop";
    pop.innerHTML='<button type="button" data-pk="pc"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>내 PC에서 찾기</button>'+
      '<button type="button" data-pk="as">'+FP_ICON_FOLDER.replace('<svg ','<svg width="15" height="15" ')+'라이브러리에서 찾기</button>';
    document.body.appendChild(pop);
    const r=pop.getBoundingClientRect(), a=document.activeElement&&document.activeElement!==document.body?document.activeElement.getBoundingClientRect():null;
    let x=pickXY?pickXY.x:(a?a.left:window.innerWidth/2), y=pickXY?pickXY.y+6:(a?a.bottom+4:window.innerHeight/2);
    x=Math.max(8,Math.min(x,window.innerWidth-r.width-8)); if(y+r.height>window.innerHeight-8)y=Math.max(8,y-r.height-12);
    pop.style.left=x+"px"; pop.style.top=y+"px";
    pop.addEventListener("click",e=>{ const b=e.target.closest("[data-pk]"); if(!b)return; closePickPop();
      if(b.dataset.pk==="pc"){ fi.value=""; fi.click(); } else openAssetPick(fi); });
    setTimeout(()=>{ document.addEventListener("pointerdown",pickPopOut,true); document.addEventListener("keydown",pickPopKey,true); },0);
  }
  function pickPopOut(e){ if(!e.target.closest("#pickpop"))closePickPop(); }
  function pickPopKey(e){ if(e.key==="Escape"){ e.stopPropagation(); closePickPop(); } }
  function closePickPop(){ const p=$("#pickpop"); if(p)p.remove(); document.removeEventListener("pointerdown",pickPopOut,true); document.removeEventListener("keydown",pickPopKey,true); }
  // 라이브러리에서 고르기 화면
  function openAssetPick(fi){
    projectFiles=fpLoad();
    apk={fi,accept:fi.accept||"",multi:!!fi.multiple,folder:null,sel:[]};
    let el=$("#apick"); if(!el){ el=document.createElement("div"); el.id="apick"; document.body.appendChild(el);
      el.addEventListener("click",apkClick); el.addEventListener("dblclick",apkDbl); }
    const tree=$("#p-tree"), tr=tree?tree.getBoundingClientRect():null;
    el.style.left=(tr&&tr.width>0)?Math.max(0,Math.round(tr.right)+8)+"px":"6px";
    el.classList.add("show"); renderAssetPick();
    document.addEventListener("keydown",apkKey,true); document.addEventListener("pointerdown",apkOut,true);
  }
  function closeAssetPick(){ const el=$("#apick"); if(el)el.classList.remove("show"); apk=null; document.removeEventListener("keydown",apkKey,true); document.removeEventListener("pointerdown",apkOut,true); }
  // 왼쪽 메뉴로 다른 곳에 가면 고르기 화면은 닫는다
  function apkOut(e){ if(e.target.closest("#p-tree,.topbar,#crumbs"))closeAssetPick(); }
  function apkKey(e){ if(!apk)return; if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); closeAssetPick(); }
    else if(e.key==="Enter"&&apk.sel.length&&!e.target.closest("input,textarea")){ e.preventDefault(); e.stopPropagation(); apkDone(); } }
  function apkOk(x){ return pickAccepts(apk.accept,x); }
  function apkCountIn(fid){ const set=new Set(fpDesc(fid)); return projectFiles.items.filter(x=>set.has(x.folder)&&apkOk(x)).length; }
  function apkKindWord(){ const a=apk.accept.toLowerCase(); if(/image\//.test(a)&&!/audio|video/.test(a))return "그림"; if(/audio\//.test(a))return "소리"; return "파일"; }
  function renderAssetPick(){
    const el=$("#apick"); if(!el||!apk)return;
    if(apk.folder&&!fpIsFolder(apk.folder))apk.folder=null;
    const path=fpPath(apk.folder), word=apkKindWord();
    let crumb='<button class="fp-cr'+(apk.folder?'':' cur')+'" data-apgo="">라이브러리</button>';
    path.forEach((f,i)=>{ crumb+='<i>›</i><button class="fp-cr'+(i===path.length-1?' cur':'')+'" data-apgo="'+fpA(f.id)+'">'+esc(f.name)+'</button>'; });
    const fds=fpSubFolders(apk.folder).map(f=>({f,n:apkCountIn(f.id)})).filter(o=>o.n>0);
    const fls=fpFiles(apk.folder).filter(apkOk);
    let g='';
    fds.forEach(o=>{ g+='<div class="fp-card fdr" data-apdir="'+fpA(o.f.id)+'"><div class="fp-th fdr">'+FP_ICON_FOLDER+'</div><div class="fp-meta"><span class="fp-name">'+esc(o.f.name)+'</span><span class="fp-sub">'+o.n+'개</span></div></div>'; });
    fls.forEach(x=>{ const on=apk.sel.includes(x.id);
      g+='<div class="fp-card'+(on?' sel':'')+'" data-apfile="'+fpA(x.id)+'" title="'+fpA(x.name)+'"><div class="fp-th">'+fpThumb(x)+'</div>'+
        (apk.multi?'<span class="fp-ck"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg></span>':'')+
        '<div class="fp-meta"><span class="fp-name">'+esc(x.name)+'</span><span class="fp-sub">'+fpSize(x.size)+'</span></div></div>'; });
    const none=!g?'<div class="apk-empty">'+(apk.folder?'이 폴더에는 고를 수 있는 '+word+'이 없어요.':'라이브러리에 고를 수 있는 '+word+'이 없어요.<br>왼쪽 메뉴 ‘라이브러리’에 먼저 올려 두거나, ‘내 PC에서 찾기’를 써 주세요.')+'</div>':'';
    const n=apk.sel.length;
    el.innerHTML='<div class="cst-top"><div class="fp-crumb">'+crumb+'</div><span class="grow"></span>'+
      '<span class="apk-hint">'+(apk.multi?'눌러서 고르기 · 여러 개 가능':'눌러서 하나 고르기')+'</span>'+
      '<button class="fp-btn" data-apx>취소</button><button class="fp-btn main" data-apok'+(n?'':' disabled')+'>'+(n>1?n+'개 ':'')+'넣기</button></div>'+
      '<div class="fp-view">'+(g?'<div class="fp-grid">'+g+'</div>':none)+'</div>';
  }
  function apkClick(e){
    if(!apk)return;
    if(e.target.closest("[data-apx]")){ closeAssetPick(); return; }
    if(e.target.closest("[data-apok]")){ apkDone(); return; }
    const go=e.target.closest("[data-apgo]"); if(go){ apk.folder=go.dataset.apgo||null; renderAssetPick(); return; }
    const d=e.target.closest("[data-apdir]"); if(d){ apk.folder=d.dataset.apdir; renderAssetPick(); return; }
    const f=e.target.closest("[data-apfile]"); if(f){ const id=f.dataset.apfile;
      if(apk.multi){ const i=apk.sel.indexOf(id); if(i>=0)apk.sel.splice(i,1); else apk.sel.push(id); }
      else apk.sel=apk.sel[0]===id?[]:[id];
      apkSelUI(); }
  }
  // 고르기만 바뀌면 다시 그리지 않고 표시만 바꾼다(다시 그리면 더블클릭이 끊김)
  function apkSelUI(){ const el=$("#apick"); if(!el||!apk)return;
    el.querySelectorAll("[data-apfile]").forEach(c=>c.classList.toggle("sel",apk.sel.includes(c.dataset.apfile)));
    const ok=el.querySelector("[data-apok]"), n=apk.sel.length; if(ok){ ok.disabled=!n; ok.textContent=(n>1?n+"개 ":"")+"넣기"; } }
  function apkDbl(e){ if(!apk)return; const f=e.target.closest("[data-apfile]"); if(!f)return; const id=f.dataset.apfile; if(!apk.multi)apk.sel=[id]; else if(!apk.sel.includes(id))apk.sel.push(id); apkDone(); }
  // 라이브러리 파일 → File. PC에서 고른 파일과 똑같이 다룰 수 있게
  async function fpAsFiles(ids){
    const out=[];
    for(const id of ids){ const x=projectFiles.items.find(i=>i.id===id); if(!x)continue;
      const u=fpURL(x.mid); if(!u){ toast("‘"+x.name+"’ 파일 내용을 찾지 못했어요. 라이브러리에서 다시 올려 주세요.",true); continue; }
      try{ const b=await (await fetch(await Lazy.real(u))).blob(); out.push(new File([b],x.name,{type:x.type||b.type,lastModified:x.ts||Date.now()})); }
      catch(_){ toast("‘"+x.name+"’ 파일을 열지 못했어요.",true); } }
    return out;
  }
  async function apkDone(){
    if(!apk||!apk.sel.length)return;
    const fi=apk.fi, ids=apk.sel.slice(); closeAssetPick();
    const out=await fpAsFiles(ids);
    if(!out.length)return;
    try{ const dt=new DataTransfer(); out.forEach(f=>dt.items.add(f)); fi.files=dt.files; fi.dispatchEvent(new Event("change",{bubbles:true})); }
    catch(_){ toast("이 브라우저에서는 라이브러리에서 넣기가 안 돼요. ‘내 PC에서 찾기’를 써 주세요.",true); }
  }
  /* --- 페이지 열기·닫기 --- */
  function openFilePage(){
    mpClose();
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();
    if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();
    if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    if($("#lookpage")&&$("#lookpage").classList.contains("show"))closeLookPage();
    $("#filepage").classList.add("show"); fpView=null; fpRen=null; fpSel.clear();
    fpReposition(); renderFilePage(); renderTree();
  }
  function closeFilePage(){ const p=$("#filepage"); if(!p)return; p.classList.remove("show"); p.style.left=""; fpView=null; fpRen=null; fpSel.clear(); setTimeout(()=>renderTree(),0); }
  function fpReposition(){
    const p=$("#filepage"); if(!p)return;
    if(!p.classList.contains("show")){p.style.left="";return;}
    const tree=$("#p-tree"); p.style.left=tree?Math.max(0,sideW()+Math.round(tree.getBoundingClientRect().right)+8)+"px":"0px";
  }
  function fpShown(){ const p=$("#filepage"); return !!(p&&p.classList.contains("show")); }
  /* --- 그리기 --- */
  function fpVisibleIds(){ return fpSubFolders(fpFolder).map(x=>x.id).concat(fpFiles(fpFolder).map(x=>x.id)); }
  function renderFilePage(){ panelSoon(); if(!fpShown()){ libRender(); binRender(); return; }   // 큰 화면이 아니라 왼쪽 라이브러리에서 고친 것
    const v=$("#fp-view"), cr=$("#fp-crumb"); if(!v||!cr)return;
    if(fpFolder&&!projectFiles.folders.some(f=>f.id===fpFolder))fpFolder=null;
    const view=fpView&&projectFiles.items.find(x=>x.id===fpView);
    if(fpView&&!view)fpView=null;
    // 경로: 라이브러리 › 폴더 › 폴더 (누르면 이동, 카드를 끌어 놓으면 그 폴더로 옮김)
    const path=fpPath(view?view.folder:fpFolder);
    cr.innerHTML='<button class="fp-cr" data-fpgo="" data-fpdrop="">라이브러리</button>'+path.map(f=>'<i>›</i><button class="fp-cr" data-fpgo="'+f.id+'" data-fpdrop="'+f.id+'">'+esc(f.name)+'</button>')
      .join("")+(view?'<i>›</i><span class="fp-cr cur">'+esc(view.name)+'</span>':"");
    const last=cr.querySelectorAll(".fp-cr"); if(last.length&&!view)last[last.length-1].classList.add("cur");
    // 위쪽 도구: 선택이 있으면 'n개 선택 · 지우기 · 선택 해제', 없으면 '새 폴더 · 파일 올리기'
    const vis=new Set(fpVisibleIds()); [...fpSel].forEach(id=>{ if(!vis.has(id))fpSel.delete(id); });
    const tools=$("#fp-tools");
    if(view)tools.innerHTML="";
    else if(fpSel.size)tools.innerHTML='<span class="fp-selcount">'+fpSel.size+'개 선택</span><button class="fp-btn del" data-fpdelsel="1">지우기</button><button class="fp-btn" data-fpclear="1">선택 해제</button>';
    else tools.innerHTML='<button class="fp-btn" data-fpnew="1">＋ 새 폴더</button><button class="fp-btn main" data-fpup="1">파일 올리기</button>';
    if(view){ v.innerHTML=fpViewerHTML(view); return; }
    const fs=fpSubFolders(fpFolder), xs=fpFiles(fpFolder);
    if(!fs.length&&!xs.length){
      v.innerHTML='<div class="fp-empty"><div class="fp-empty-ic">'+FP_ICON_FOLDER+'</div>'+
        (fpFolder?'이 폴더는 비어 있어요.':'아직 아무것도 없어요.')+'<br>파일을 이 화면에 끌어다 놓거나 ‘파일 올리기’를 누르세요.'+
        (fpFolder?'':'<br>라이브러리는 모든 작품에서 함께 볼 수 있어요.')+'</div>';
      return; }
    const name=x=>fpRen===x.id?'<input class="fp-name-edit" value="'+fpA(x.name)+'" autocomplete="off" spellcheck="false">':'<span class="fp-name" title="'+fpA(x.name)+'">'+esc(x.name)+'</span>';
    const ck=id=>'<span class="fp-ck" data-fpck="'+id+'" title="선택"><svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.5l3 3 6-7"/></svg></span>';
    const on=id=>fpSel.has(id)?" sel":"";
    let h='<div class="fp-grid">';
    fs.forEach(f=>{ const n=fpCount(f.id);
      h+='<div class="fp-card folder'+on(f.id)+'" draggable="true" data-fpid="'+f.id+'" data-fpdrop="'+f.id+'">'+ck(f.id)+'<div class="fp-th fdr">'+FP_ICON_FOLDER+'</div>'+
        '<div class="fp-meta">'+name(f)+'<span class="fp-sub">'+(n?'파일 '+n+'개':'비어 있음')+'</span></div></div>'; });
    xs.forEach(x=>{
      h+='<div class="fp-card file'+on(x.id)+'" draggable="true" data-fpid="'+x.id+'">'+ck(x.id)+'<div class="fp-th">'+fpThumb(x)+'</div>'+
        '<div class="fp-meta">'+name(x)+'<span class="fp-sub">'+fpSize(x.size)+'</span></div></div>'; });
    v.innerHTML=h+'</div>';
    const inp=v.querySelector(".fp-name-edit"); if(inp)fpBindRename(inp);
  }
  // 선택 표시만 바꾼다(다시 그리면 더블클릭이 끊기므로)
  function fpPaintSel(){
    const v=$("#fp-view"); if(!v)return;
    v.querySelectorAll(".fp-card").forEach(c=>c.classList.toggle("sel",fpSel.has(c.dataset.fpid)));
    const tools=$("#fp-tools"); if(!tools||fpView)return;
    const want=fpSel.size?"sel"+fpSel.size:"none";
    if(tools.dataset.st===want)return; tools.dataset.st=want;
    tools.innerHTML=fpSel.size?'<span class="fp-selcount">'+fpSel.size+'개 선택</span><button class="fp-btn del" data-fpdelsel="1">지우기</button><button class="fp-btn" data-fpclear="1">선택 해제</button>'
      :'<button class="fp-btn" data-fpnew="1">＋ 새 폴더</button><button class="fp-btn main" data-fpup="1">파일 올리기</button>';
  }
  function fpViewerHTML(x){
    const k=fpKind(x), u=fpURL(x.mid);
    let stage;
    if(!u)stage='<div class="fp-nopv">파일 내용을 찾을 수 없어요. 클라우드에서 아직 받는 중일 수 있어요.</div>';
    else if(k==="img")stage='<img src="'+u+'" alt="">';
    else if(k==="video")stage='<video src="'+u+'" controls></video>';
    else if(k==="audio")stage='<audio src="'+u+'" controls></audio>';
    else if(k==="pdf")stage='<iframe src="'+u+'" title="'+fpA(x.name)+'"></iframe>';
    else if(k==="text"){ Store.load(FP_MEDIA+x.mid).then(d=>{ d=d||""; const b=atob(d.slice(d.indexOf(",")+1).slice(0,400000)), el=[...document.querySelectorAll(".fp-text")].find(e=>e.dataset.mid===x.mid); if(el)el.textContent=new TextDecoder().decode(Uint8Array.from(b,c=>c.charCodeAt(0))); }).catch(()=>{});
      stage='<pre class="fp-text" data-mid="'+fpA(x.mid)+'"></pre>'; }
    else stage='<div class="fp-nopv"><span class="fp-ext big">'+esc((fpExt(x.name)||"파일").toUpperCase())+'</span>이 파일은 여기서 미리 볼 수 없어요. ‘내려받기’로 열어 보세요.</div>';
    const sib=fpFiles(x.folder), i=sib.findIndex(z=>z.id===x.id);
    const when=x.ts?new Date(x.ts):null, date=when?when.getFullYear()+'.'+String(when.getMonth()+1).padStart(2,"0")+'.'+String(when.getDate()).padStart(2,"0"):"";
    // 위쪽 줄: 순서(2 / 10)와 내려받기·이름 바꾸기·지우기만. 닫기는 그림 위 가운데 X, 파일 정보는 그림 아래.
    return '<div class="fp-viewer"><div class="fp-vbar">'+
      '<span class="fp-vinfo">'+(sib.length>1?(i+1)+' / '+sib.length:'')+'</span><span class="grow"></span>'+
      '<a class="fp-btn" data-fpdl="1" href="'+(u||"#")+'" download="'+fpA(x.name)+'">내려받기</a>'+
      '<button class="fp-btn" data-fpren="'+x.id+'">이름 바꾸기</button><button class="fp-btn del" data-fpdel="'+x.id+'">지우기</button></div>'+
      '<div class="fp-stage '+k+'">'+
        '<div class="fp-media">'+
          '<button class="fp-close" data-fpback="1" title="닫기 (Esc)"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg><span>CLOSE</span></button>'+
          stage+
          '<div class="fp-cap"><span class="fp-cap-n">'+esc(x.name)+'</span><span>'+fpSize(x.size)+'</span>'+(date?'<span>'+date+'</span>':'')+'</div>'+
        '</div>'+
        (sib.length>1?'<button class="fp-nav prev" data-fpstep="-1" title="이전 (←)"'+(i<=0?' disabled':'')+'>‹</button><button class="fp-nav next" data-fpstep="1" title="다음 (→)"'+(i>=sib.length-1?' disabled':'')+'>›</button>':'')+
      '</div></div>';
  }
  function fpStep(d){
    const x=fpView&&projectFiles.items.find(z=>z.id===fpView); if(!x)return;
    const sib=fpFiles(x.folder), i=sib.findIndex(z=>z.id===x.id), n=sib[i+d]; if(!n)return;
    const old=$("#fp-view video, #fp-view audio"); if(old)try{ old.pause(); }catch(_){}
    fpView=n.id; fpSel.clear(); fpSel.add(n.id); renderFilePage();
  }
  /* --- 이름 바꾸기 (그 자리에서) --- */
  function fpBindRename(inp){
    const id=fpRen, f=projectFiles.folders.find(x=>x.id===id), x=f||projectFiles.items.find(z=>z.id===id); if(!x){fpRen=null;return;}
    inp.focus(); const e=f?"":fpExt(x.name); inp.setSelectionRange(0,e?x.name.length-e.length-1:x.name.length);
    let done=false;
    const finish=save=>{ if(done)return; done=true; fpRen=null;
      if(save){ const v=inp.value.replace(/[\\/]/g," ").replace(/\s+/g," ").trim();
        if(v&&v!==x.name){ x.name=fpUnique(f?f.parent:x.folder,v,!!f,x.id); fpSave(); } }
      setTimeout(()=>renderFilePage(),0); };
    inp.addEventListener("blur",()=>finish(true));
    inp.addEventListener("keydown",ev=>{ ev.stopPropagation(); if(ev.key==="Enter"){ev.preventDefault();inp.blur();} else if(ev.key==="Escape"){ev.preventDefault();finish(false);} });
  }
  async function fpRename(id){
    const it=projectFiles.items.find(x=>x.id===id);
    if(fpView&&it){ // 보기 화면: 경로 끝의 이름 자리에서 바로 고친다
      const v=await fpAsk("새 이름",it.name); if(v==null)return;
      const n=v.replace(/[\\/]/g," ").replace(/\s+/g," ").trim(); if(n&&n!==it.name){ it.name=fpUnique(it.folder,n,false,it.id); fpSave(); }
      renderFilePage(); return; }
    if(!fpGet(id))return;
    fpRen=id; renderFilePage();
  }
  function fpAsk(label,val){ return new Promise(res=>{
    const cr=$("#fp-crumb"), cur=cr&&cr.querySelector(".fp-cr.cur"); if(!cur){res(null);return;}
    const inp=document.createElement("input"); inp.className="fp-name-edit inbar"; inp.value=val; inp.setAttribute("aria-label",label); cur.replaceWith(inp); inp.focus();
    const e=fpExt(val); inp.setSelectionRange(0,e?val.length-e.length-1:val.length);
    let done=false; const fin=v=>{ if(done)return; done=true; res(v); };
    inp.addEventListener("blur",()=>fin(inp.value)); inp.addEventListener("keydown",ev=>{ ev.stopPropagation(); if(ev.key==="Enter"){ev.preventDefault();inp.blur();} else if(ev.key==="Escape"){ev.preventDefault();fin(null);} }); }); }
  /* --- 새 폴더 --- */
  function fpNewFolder(){
    const f={id:nid("fd"),name:fpUnique(fpFolder,"새 폴더",true),parent:fpFolder||null,ts:Date.now()};
    projectFiles.folders.push(f); fpSave(); fpSel.clear(); fpSel.add(f.id); fpRen=f.id; renderFilePage(); renderTree();
  }
  /* --- 올리기: list = [{file, dir:["폴더","하위"]}] --- */
  async function fpUpload(list,folder){
    list=list.filter(x=>x&&x.file); if(!list.length)return;
    const base=folder===undefined?fpFolder:folder; let added=0, skipped=0;
    const dirCache={};
    const ensureDir=parts=>{ let p=base||null, key="";
      for(const nm of parts){ key+="/"+nm; if(dirCache[key]){p=dirCache[key];continue;}
        let f=projectFiles.folders.find(x=>(x.parent||null)===p&&x.name===nm);
        if(!f){ f={id:nid("fd"),name:nm,parent:p,ts:Date.now()}; projectFiles.folders.push(f); }
        p=dirCache[key]=f.id; }
      return p; };
    showBusy("파일 올리는 중…");
    try{
      for(const {file:f,dir} of list){
        if(f.size>FP_MAX){ toast("‘"+f.name+"’은 50MB보다 커서 올리지 않았어요.",true); skipped++; continue; }
        try{
          const type=fpType(f), blob=(f.type===type)?f:new Blob([f],{type});
          const data=await tlReadData(blob), mid=nid("m");
          Store.setItem(FP_MEDIA+mid,data);
          if(Store.getItem(FP_MEDIA+mid)!==data){ toast("저장 공간이 부족해서 ‘"+f.name+"’을 저장하지 못했어요.",true); skipped++; continue; }
          const at=(dir&&dir.length)?ensureDir(dir):(base||null);
          projectFiles.items.push({id:nid("fi"),mid,name:fpUnique(at,f.name||"파일",false),type,size:f.size,folder:at,ts:Date.now()});
          added++;
        }catch(e){ console.warn(e); toast("‘"+f.name+"’을 올리지 못했어요.",true); skipped++; }
      }
    } finally { hideBusy(); }
    if(added){ fpSave(); renderFilePage(); renderTree(); toast("파일 "+added+"개를 올렸어요."+(skipped?" ("+skipped+"개는 못 올림)":"")); }
  }
  // 끌어다 놓은 것 읽기: 폴더째 놓으면 안의 파일을 폴더 구조 그대로
  async function fpReadDrop(dt){
    const out=[], items=dt.items?[...dt.items]:[];
    const entries=items.map(it=>it.kind==="file"&&it.webkitGetAsEntry?it.webkitGetAsEntry():null);
    if(!entries.some(Boolean))return [...(dt.files||[])].map(file=>({file,dir:[]}));
    const readAll=r=>new Promise(res=>{ const acc=[]; const step=()=>r.readEntries(b=>{ if(!b.length)res(acc); else { acc.push(...b); step(); } },()=>res(acc)); step(); });
    const walk=async(en,dir)=>{
      if(!en)return;
      if(en.isFile){ const file=await new Promise(res=>en.file(res,()=>res(null))); if(file)out.push({file,dir}); }
      else if(en.isDirectory){ const kids=await readAll(en.createReader()); for(const k of kids)await walk(k,dir.concat(en.name)); }
    };
    for(const en of entries)await walk(en,[]);
    return out;
  }
  /* --- 옮기기 (끌어서 폴더·경로에 놓기). ids = 옮길 것들 --- */
  function fpMove(ids,to){
    to=to||null; let n=0, bad=false;
    ids.forEach(id=>{
      const x=projectFiles.items.find(z=>z.id===id);
      if(x){ if((x.folder||null)===to)return; x.folder=to; x.name=fpUnique(to,x.name,false,x.id); n++; return; }
      const f=projectFiles.folders.find(z=>z.id===id); if(!f||(f.parent||null)===to)return;
      if(to&&fpDesc(f.id).includes(to)){ bad=true; return; }
      f.parent=to; f.name=fpUnique(to,f.name,true,f.id); n++; });
    if(bad)toast("폴더를 자기 안으로 옮길 수는 없어요.",true);
    if(!n)return;
    fpSave(); fpSel.clear(); renderFilePage(); if(!bad)toast(n>1?n+"개를 옮겼어요.":"옮겼어요.");
  }
  /* --- 지우기: 라이브러리 휴지통으로 --- */
  function fpTrashOne(id,ts){
    const f=projectFiles.folders.find(x=>x.id===id), x=f?null:projectFiles.items.find(z=>z.id===id); if(!f&&!x)return;
    const from=["라이브러리"].concat(fpPath(f?f.parent:x.folder).map(z=>z.name)).join(" › ");
    if(f){
      const set=new Set(fpDesc(f.id)), its=projectFiles.items.filter(z=>set.has(z.folder));
      projectFiles.trash.unshift({tid:nid("t"),kind:"afolder",label:f.name,ts,from,data:{folders:projectFiles.folders.filter(z=>set.has(z.id)),items:its}});
      projectFiles.folders=projectFiles.folders.filter(z=>!set.has(z.id)); projectFiles.items=projectFiles.items.filter(z=>!set.has(z.folder));
      if(set.has(fpFolder))fpFolder=f.parent||null;
    } else {
      projectFiles.trash.unshift({tid:nid("t"),kind:"afile",label:x.name,ts,from,data:{item:x}});
      projectFiles.items=projectFiles.items.filter(z=>z.id!==x.id);
    }
  }
  async function fpDelete(ids){
    ids=ids.filter(id=>fpGet(id)); if(!ids.length)return;
    const one=ids.length===1?fpGet(ids[0]):null;
    let msg;
    if(one&&fpIsFolder(one.id)){ const n=fpCount(one.id); msg="‘"+one.name+"’ 폴더를 휴지통으로 옮길까요?"+(n?" 안에 든 파일 "+n+"개도 함께 옮겨져요.":""); }
    else if(one) msg="‘"+one.name+"’을(를) 휴지통으로 옮길까요?";
    else msg="선택한 "+ids.length+"개를 휴지통으로 옮길까요?"+(ids.some(fpIsFolder)?" 폴더 안의 파일도 함께 옮겨져요.":"");
    if(!(await confirmDialog(msg,"휴지통으로")))return;
    const ts=Date.now(); ids.forEach(id=>fpTrashOne(id,ts));
    if(fpView&&ids.includes(fpView))fpView=null;
    fpSel.clear(); fpSave(); renderFilePage(); renderTree(); toast("휴지통으로 옮겼어요. 휴지통에서 복원할 수 있어요.");
  }
  function fpRestore(t){
    const has=id=>!id||projectFiles.folders.some(z=>z.id===id);
    if(t.kind==="afile"){ const x={...t.data.item}; if(!has(x.folder))x.folder=null; x.name=fpUnique(x.folder,x.name,false,x.id); projectFiles.items.push(x); }
    else { const fs=(t.data.folders||[]).map(z=>({...z})), root=fs[0];
      if(root&&!has(root.parent))root.parent=null;
      if(root)root.name=fpUnique(root.parent,root.name,true,root.id);
      projectFiles.folders.push(...fs); projectFiles.items.push(...(t.data.items||[]).map(z=>({...z}))); }
    projectFiles.trash=projectFiles.trash.filter(x=>x.tid!==t.tid); fpSave();
    if(fpShown())renderFilePage();
  }
  // 휴지통에서 아주 지운 라이브러리 파일·룩 참고 이미지: 어디서도 안 쓰면 파일 내용(epicrew_media.*)도 지운다
  function fpSweep(list){
    const mids=[]; (list||[]).forEach(t=>{ if(!t||!t.data)return;
      if(t.kind==="afile"&&t.data.item)mids.push(t.data.item.mid);
      if(t.kind==="afolder")(t.data.items||[]).forEach(z=>mids.push(z.mid));
      if(t.kind==="idea")(t.data.cards||[]).forEach(z=>mids.push(z.mid));
      if(t.kind==="look")["refs","tests"].forEach(k=>((t.data.look||{})[k]||[]).forEach(z=>mids.push(z.mid))); });
    if(!mids.length)return;
    const str=JSON.stringify(projectPayload())+JSON.stringify(projectFiles);
    mids.forEach(m=>{ if(m&&str.indexOf('"mid":"'+m+'"')<0){ Store.removeItem(FP_MEDIA+m); Lazy.drop(FP_MEDIA+m); } });
  }
  function fpTrashBody(t){
    const parts=String(t.from||"라이브러리").replace(/^스토리지/,"라이브러리").split(" › ");
    if(t.kind==="afile"){ const x=(t.data&&t.data.item)||{}, k=fpKind(x), u=k==="img"?fpURL(x.mid):"";
      return { pic:'<div class="tp-thumb'+(u?'" data-tplight="1"':' empty"')+'>'+(u?'<img src="'+u+'" alt="">':'<span>'+esc((fpExt(x.name)||"파일").toUpperCase())+'</span>')+'</div>',
        main:tpPath(parts)+'<div class="tp-desc">'+esc(x.name||"")+'</div><div class="tp-meta">'+fpSize(x.size)+' · 모든 작품 공용</div>' }; }
    const fs=(t.data&&t.data.folders)||[], its=(t.data&&t.data.items)||[];
    return { pic:"", main:tpPath(parts)+'<div class="tp-desc">'+esc(t.label||"폴더")+'</div><div class="tp-meta">파일 '+its.length+'개'+(fs.length>1?' · 하위 폴더 '+(fs.length-1)+'개':'')+' · 모든 작품 공용</div>' };
  }
  /* --- 할 일 목록에 담기: 고른 파일을 첨부한 요청(note, target "files") ---
     파일 내용은 할 일에 넣지 않고 mid만 적는다. 처리하는 Claude는 epicrew_cloud.py가 클라우드의 epicrew_media.<mid>를 받아 본다. */
  async function fpTodoAdd(ids){
    const its=[];
    ids.forEach(id=>{ if(fpIsFolder(id)){ const set=new Set(fpDesc(id)); projectFiles.items.filter(z=>set.has(z.folder)).forEach(z=>its.push(z)); }
      else { const x=projectFiles.items.find(z=>z.id===id); if(x)its.push(x); } });
    const uniq=[...new Map(its.map(x=>[x.id,x])).values()];
    if(!uniq.length){ toast("담을 파일이 없어요(빈 폴더예요).",true); return; }
    if(uniq.length>20){ toast("한 번에 파일 20개까지 담을 수 있어요.",true); return; }
    if(!(await ctNeedCloud()))return;
    saveActiveFromUI(); persistLocal();
    const ctx=noteContext(), files=uniq.map(x=>({id:x.id,mid:x.mid,name:x.name,type:x.type,size:x.size}));
    const t={kind:"note",...ctx,target:"files",files,targetLabel:"라이브러리 · "+files[0].name+(files.length>1?" 외 "+(files.length-1)+"개":""),memo:"",guide:NOTE_GUIDE,
      output:"JSON 객체 {\"reply\": \"사용자에게 보여 줄 결과(글)\", \"cuts\": [ {\"cut\": 번호, \"imgPrompt\": …} ](컷을 바꿀 때만)}"};
    t.title=t.targetLabel; t.prompt=notePrompt(t);
    if(await ctAdd(t,"파일을 할 일 목록에 담았어요. 무엇을 할지 적어 주세요."))ctFocusMemo(t.id);
  }
  // 할 일 항목을 누르면: 라이브러리에서 그 파일들을 골라 보여 준다
  function fpGotoFiles(t){
    const ids=(t.files||[]).map(f=>f.id).filter(id=>projectFiles.items.some(x=>x.id===id));
    if(!ids.length){ toast("그 파일을 라이브러리에서 찾을 수 없어요(지웠을 수 있어요).",true); return; }
    if(innerWidth>900){ libReveal(ids); return; }
    if(!fpShown())openFilePage();
    const first=projectFiles.items.find(x=>x.id===ids[0]);
    fpFolder=first.folder||null; fpView=null; fpSel=new Set(ids.filter(id=>(projectFiles.items.find(x=>x.id===id)||{}).folder===first.folder));
    renderFilePage();
    requestAnimationFrame(()=>{ const c=$('#fp-view .fp-card[data-fpid="'+ids[0]+'"]'); if(c){ c.scrollIntoView({block:"center",behavior:"smooth"}); c.classList.remove("ct-flash"); void c.offsetWidth; c.classList.add("ct-flash"); setTimeout(()=>c.classList.remove("ct-flash"),2400); } });
  }
  /* --- 이벤트 --- */
  (function(){
    const page=$("#filepage"), v=$("#fp-view"), fi=$("#fp-file"); if(!page||!v)return;
    fi.addEventListener("change",()=>{ const l=[...(fi.files||[])].map(file=>({file,dir:[]})); fi.value=""; fpUpload(l); });
    $("#fp-crumb").addEventListener("click",e=>{ const g=e.target.closest("[data-fpgo]"); if(!g)return; fpFolder=g.dataset.fpgo||null; fpView=null; fpRen=null; fpSel.clear(); renderFilePage(); });
    // 선택: 클릭 = 이것만, Ctrl/⌘ = 더하기·빼기, Shift = 범위, 체크박스 = 더하기·빼기
    let renTimer=0, suppressClick=false;
    const selectClick=(id,e)=>{
      const vis=fpVisibleIds();
      if(e.shiftKey&&fpAnchor&&vis.includes(fpAnchor)){ const a=vis.indexOf(fpAnchor), b=vis.indexOf(id);
        if(!(e.ctrlKey||e.metaKey))fpSel.clear(); vis.slice(Math.min(a,b),Math.max(a,b)+1).forEach(x=>fpSel.add(x)); }
      else if(e.ctrlKey||e.metaKey){ if(fpSel.has(id))fpSel.delete(id); else fpSel.add(id); fpAnchor=id; }
      else { fpSel.clear(); fpSel.add(id); fpAnchor=id; }
      fpPaintSel();
    };
    page.addEventListener("click",e=>{
      if(e.target.closest(".fp-name-edit"))return;
      const tl=$("#fp-tools");
      if(e.target.closest("[data-fpnew]")){ fpNewFolder(); return; }
      if(e.target.closest("[data-fpup]")){ fi.click(); return; }
      if(e.target.closest("[data-fpdelsel]")){ fpDelete([...fpSel]); return; }
      if(e.target.closest("[data-fpclear]")){ fpSel.clear(); fpPaintSel(); return; }
      const ren=e.target.closest("[data-fpren]"); if(ren){ e.stopPropagation(); fpRename(ren.dataset.fpren); return; }
      const del=e.target.closest("[data-fpdel]"); if(del){ e.stopPropagation(); fpDelete([del.dataset.fpdel]); return; }
      if(e.target.closest("[data-fpback]")){ fpView=null; renderFilePage(); return; }
      const st=e.target.closest("[data-fpstep]"); if(st){ fpStep(+st.dataset.fpstep); return; }
      if(!v.contains(e.target)||tl.contains(e.target))return;
      if(suppressClick){ suppressClick=false; return; }
      const ckb=e.target.closest("[data-fpck]");
      if(ckb){ const id=ckb.dataset.fpck; if(fpSel.has(id))fpSel.delete(id); else fpSel.add(id); fpAnchor=id; fpPaintSel(); return; }
      const card=e.target.closest(".fp-card");
      if(!card){ if(!fpView&&fpSel.size){ fpSel.clear(); fpPaintSel(); } return; }
      const id=card.dataset.fpid, wasOnly=fpSel.size===1&&fpSel.has(id);
      // 이미 선택된 것의 이름을 한 번 더 누르면(더블클릭이 아니면) 이름 바꾸기
      if(wasOnly&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.target.closest(".fp-name")&&e.detail===1){
        clearTimeout(renTimer); renTimer=setTimeout(()=>{ if(fpSel.size===1&&fpSel.has(id))fpRename(id); },450); return; }
      selectClick(id,e);
    });
    page.addEventListener("dblclick",e=>{
      clearTimeout(renTimer);
      if(e.target.closest(".fp-name-edit,[data-fpck],.fp-vbar,.fp-nav"))return;
      const card=e.target.closest(".fp-card"); if(!card||!v.contains(card))return;
      const id=card.dataset.fpid;
      if(fpIsFolder(id)){ fpFolder=id; fpSel.clear(); fpRen=null; renderFilePage(); }
      else { fpView=id; fpSel.clear(); fpSel.add(id); fpRen=null; renderFilePage(); }
    });
    // 빈 곳에서 끌기 = 영역으로 여러 개 고르기 (카드 위에서 끌면 옮기기·할 일에 담기)
    const box=document.createElement("div"); box.className="fp-lasso"; box.hidden=true;
    let lasso=null;
    v.addEventListener("mousedown",e=>{
      if(e.button!==0||fpView||e.target.closest(".fp-card,.fp-name-edit,button,a,input"))return;
      const grid=v.querySelector(".fp-grid"); if(!grid)return;
      const r=v.getBoundingClientRect(); if(e.clientX>r.left+v.clientWidth)return;   // 스크롤 막대
      e.preventDefault();
      lasso={x:e.clientX,y:e.clientY,base:(e.ctrlKey||e.metaKey||e.shiftKey)?new Set(fpSel):new Set(),moved:false,
        cards:[...grid.querySelectorAll(".fp-card")].map(c=>({id:c.dataset.fpid,el:c}))};
      if(!box.parentNode)v.appendChild(box);
    });
    window.addEventListener("mousemove",e=>{
      if(!lasso)return;
      const dx=e.clientX-lasso.x, dy=e.clientY-lasso.y;
      if(!lasso.moved&&Math.abs(dx)<4&&Math.abs(dy)<4)return;
      lasso.moved=true;
      const vr=v.getBoundingClientRect();
      const L=Math.min(e.clientX,lasso.x), T=Math.min(e.clientY,lasso.y), R=Math.max(e.clientX,lasso.x), B=Math.max(e.clientY,lasso.y);
      box.hidden=false; box.style.left=(L-vr.left+v.scrollLeft)+"px"; box.style.top=(T-vr.top+v.scrollTop)+"px"; box.style.width=(R-L)+"px"; box.style.height=(B-T)+"px";
      fpSel=new Set(lasso.base);
      lasso.cards.forEach(c=>{ const q=c.el.getBoundingClientRect(); if(q.right>L&&q.left<R&&q.bottom>T&&q.top<B)fpSel.add(c.id); });
      fpPaintSel();
    });
    window.addEventListener("mouseup",()=>{ if(!lasso)return; if(lasso.moved)suppressClick=true; lasso=null; box.hidden=true; setTimeout(()=>{ suppressClick=false; },0); });
    // 키보드: F2 이름 바꾸기, Delete 지우기, Ctrl+A 모두 고르기, Enter 열기, Esc 선택 해제·목록으로, ←/→ 이전·다음(크게 보기)
    document.addEventListener("keydown",e=>{
      if(!fpShown()||e.defaultPrevented)return;
      const a=document.activeElement; if(a&&(a.matches("input,textarea,select,[contenteditable='true']")))return;
      if($("#confirm")&&$("#confirm").classList.contains("show"))return;
      if(e.altKey)return;
      if(fpView){
        if(e.key==="ArrowLeft"||e.key==="ArrowRight"){ e.preventDefault(); fpStep(e.key==="ArrowLeft"?-1:1); return; }
        if(e.key==="Escape"){ e.preventDefault(); fpView=null; renderFilePage(); return; }
        if(e.key==="F2"){ e.preventDefault(); fpRename(fpView); return; }
        if(e.key==="Delete"){ e.preventDefault(); fpDelete([fpView]); return; }
        return; }
      if(e.key==="F2"&&fpSel.size===1){ e.preventDefault(); fpRename([...fpSel][0]); return; }
      if((e.key==="Delete"||e.key==="Backspace")&&fpSel.size){ e.preventDefault(); fpDelete([...fpSel]); return; }
      if((e.ctrlKey||e.metaKey)&&(e.key==="a"||e.key==="A")){ e.preventDefault(); fpSel=new Set(fpVisibleIds()); fpPaintSel(); return; }
      if(e.key==="Escape"&&fpSel.size){ e.preventDefault(); fpSel.clear(); fpPaintSel(); return; }
      if(e.key==="Enter"&&fpSel.size===1){ e.preventDefault(); const id=[...fpSel][0];
        if(fpIsFolder(id)){ fpFolder=id; fpSel.clear(); } else fpView=id; renderFilePage(); return; }
    });
    // 끌기: 카드(옮기기·할 일에 담기) 또는 컴퓨터의 파일·폴더(올리기)
    let drag=null;
    const isFiles=e=>{ const t=e.dataTransfer&&e.dataTransfer.types; return !drag&&!!(t&&[...t].includes("Files")); };
    const clearOver=()=>page.querySelectorAll(".fp-over").forEach(x=>x.classList.remove("fp-over"));
    page.addEventListener("dragstart",e=>{ const c=e.target.closest&&e.target.closest(".fp-card"); if(!c||!v.contains(c))return;
      clearTimeout(renTimer);
      const id=c.dataset.fpid;
      if(!fpSel.has(id)){ fpSel.clear(); fpSel.add(id); fpAnchor=id; fpPaintSel(); }
      const ids=fpVisibleIds().filter(x=>fpSel.has(x));
      drag={ids};
      ctDrag={el:document.createElement("i"),type:"files",ids};   // 오른쪽 할 일 목록에 놓을 수 있게(카드 끌어놓기와 같은 흐름)
      document.body.classList.add("ct-dragging");
      e.dataTransfer.effectAllowed="copyMove"; try{ e.dataTransfer.setData("text/plain",ids.map(i=>(fpGet(i)||{}).name||"").join("\n")); }catch(_){}
      v.querySelectorAll(".fp-card.sel").forEach(x=>x.classList.add("dragging")); });
    page.addEventListener("dragend",()=>{ drag=null; clearOver(); page.classList.remove("fp-drop"); page.querySelectorAll(".dragging").forEach(x=>x.classList.remove("dragging")); });
    page.addEventListener("dragover",e=>{
      const files=isFiles(e); if(!files&&!drag)return;
      const tg=e.target.closest("[data-fpdrop]"), ok=tg&&!(drag&&drag.ids.includes(tg.dataset.fpdrop));
      if(!files&&!ok){ clearOver(); return; }
      e.preventDefault(); e.dataTransfer.dropEffect=files?"copy":"move";
      clearOver(); if(ok)tg.classList.add("fp-over"); else if(files)page.classList.add("fp-drop");
      if(ok)page.classList.remove("fp-drop");
    });
    page.addEventListener("dragleave",e=>{ if(!page.contains(e.relatedTarget)){ clearOver(); page.classList.remove("fp-drop"); } });
    page.addEventListener("drop",async e=>{
      const files=isFiles(e); if(!files&&!drag)return;
      e.preventDefault(); e.stopPropagation();
      const tg=e.target.closest("[data-fpdrop]"), to=tg?(tg.dataset.fpdrop||null):undefined;
      clearOver(); page.classList.remove("fp-drop");
      if(files){ const list=await fpReadDrop(e.dataTransfer); fpView=null; await fpUpload(list,to===undefined?fpFolder:to); return; }
      if(drag&&to!==undefined){ const d=drag; drag=null; ctDragReset(); fpMove(d.ids,to); }
    });
  })();
  /* ===== 라이브러리: 떠 있는 파일 창 (2026-12-31 사용자 요청) =====
     왼쪽 아이콘을 누르면 화면 위에 창으로 뜬다. 왼쪽 장면 목록과 가운데 화면은 그대로. 창은 위쪽을 잡아 옮기고 네 변과 네 모서리를 끌어 크기를 바꾼다.
     그림·영상을 누르면 콘티의 그림 크게 보기와 같은 전체 화면(#lightbox, info.lib).
     끌어서 아이디어 보드·캐릭터 등 시트·컷·룩 가이드·필름·할 일 목록에 놓는다(libTarget). 자료는 fp*와 같은 projectFiles.
     좁은 화면(900px 이하)은 끌 수 없어 예전 큰 화면(#filepage)을 쓴다. 처음 그릴 때(renderTree)부터 불리므로 상태는 모두 var. */
  var LIB_Z=["t","r","b","l","t l c","t r c","b l c","b r c"].map(k=>'<i class="lib-z '+k+'"></i>').join(""), LIB_KEY="epicrew_lib.v1", lib=null, libHTML="", libTh=new Map(), libQ=[], libBusy=false, libEye=null, libHit=null, libPopT=0;
  function libGet(){ if(!lib){ let d=null; try{ d=JSON.parse(Store.getItem(LIB_KEY)||"null"); }catch(_){} lib={on:!!(d&&d.on),open:new Set(d&&Array.isArray(d.open)?d.open:[]),box:d&&d.at||{},info:d&&d.info||{},dash:d&&d.dash||{},view:d&&d.view==="tree"?"tree":"col",cur:d&&d.cur||null,cbox:d&&d.cb2||{}}; } return lib; }
  function libSave(){ try{ Store.setItem(LIB_KEY,JSON.stringify({on:lib.on,open:[...lib.open],at:lib.box,info:lib.info,dash:lib.dash,view:lib.view,cur:lib.cur,cb2:lib.cbox})); }catch(_){} }
  function libOn(){ return innerWidth>900&&libGet().on; }
  function libShow(on){ if(on)binOn=dashOn=false; libGet().on=on; libSave(); libPop(null); if(on&&fpShown())flowGo("visual"); renderTree(); }
  // 창 자리: 옮긴 적이 없으면 아이콘 줄 바로 옆(CSS). 창이 작아져도 화면 밖으로 나가지 않게
  function libPlace(){ [$("#lib"),$("#bin"),$("#sinfo"),$("#dash")].forEach(el=>{ if(!el.hidden)libPut(el); }); }
  function libBox(el){ const L=libGet(); return el.id==="sinfo"?L.info:el.id==="dash"?L.dash:el.id==="lib"&&L.view==="col"?L.cbox:L.box; }   // 라이브러리와 휴지통은 자리를 함께 쓰고, 장면 정보와 대시보드는 따로
  function libPut(el){ const b=libBox(el), st=el.style; st.maxHeight=b.h?"none":""; st.width=b.w?Math.min(b.w,innerWidth-16)+"px":""; st.height=b.h?Math.min(b.h,innerHeight-14)+"px":"";
    st.left=b.x==null?"":Math.max(8,Math.min(b.x,innerWidth-el.offsetWidth-8))+"px"; st.top=b.y==null?"":Math.max(8,Math.min(b.y,innerHeight-el.offsetHeight-6))+"px"; }
  function libGrow(el){ if(el.id==="sinfo")mpGrowAll(el.querySelectorAll("textarea")); else if(el.id==="dash")ppGrowLogline(); }   // 폭이 바뀌면 글칸 높이도 다시
  /* 보기 둘(2027-01-01 사용자 요청 "맥 OS처럼"): col = 맥 파인더처럼 폴더를 누르면 오른쪽 칸에 그 안이 이어서 열린다(lib.cur = 지금 연 폴더), tree = 아래로 펼쳐지는 목록.
     칸 보기는 창 크기를 바꾼 적이 없으면 칸 수만큼 창이 넓어진다(--cols). */
  function libCol(){ return libGet().view==="col"; }
  function libCols(){
    const L=libGet(), path=fpPath(L.cur), more='<button class="lib-m" data-lm aria-haspopup="true" aria-label="메뉴">⋯</button>', nm=x=>fpRen===x.id?'<input class="fp-name-edit" value="'+fpA(x.name)+'" autocomplete="off" spellcheck="false" aria-label="새 이름">':'<span title="'+fpA(x.name)+'">'+esc(x.name)+'</span>';
    if(!path.length)L.cur=null;
    const pv=libPv(), solo=pv&&!!L.cur&&!fpSubFolders(L.cur).length, pvh=pv?'<div class="lib-pv" data-pv="'+fpA(pv.id)+'"></div>':"";
    return [null].concat(path.map(f=>f.id)).map((par,i)=>(solo&&i===path.length?'<div class="lib-pane" data-fpdrop="'+fpA(par)+'">'+pvh:"")+'<div class="lib-col" role="group" data-col="'+fpA(par||"")+'" data-fpdrop="'+fpA(par||"")+'">'+(
      fpSubFolders(par).map(f=>{ const o=!!path[i]&&path[i].id===f.id; return '<div class="lib-r dir'+(o?" open":"")+'" role="treeitem" aria-expanded="'+o+'" tabindex="0" draggable="true" data-lib="'+fpA(f.id)+'" data-fpdrop="'+fpA(f.id)+'">'+FP_ICON_FOLDER+nm(f)+more+'<svg class="lib-c" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></div>'; }).join("")+
      fpFiles(par).map(x=>'<div class="lib-r'+(x===pv?" open":"")+'" role="treeitem" tabindex="0" draggable="true" data-lib="'+fpA(x.id)+'" data-fpdrop="'+fpA(par||"")+'"><i class="lib-t" data-mid="'+fpA(x.mid)+'">'+esc((fpExt(x.name)||"파일").toUpperCase())+'</i>'+nm(x)+more+'</div>').join("")||
      '<p class="lib-0">'+(par?"비어 있어요":"그림이나 영상을 여기에 끌어다 놓으면 모여요. 모든 작품에서 함께 쓸 수 있어요.")+'</p>')+'</div>'+(solo&&i===path.length?'</div>':"")).join("")+(pv&&!solo?'<div class="lib-pane" data-fpdrop="'+fpA(L.cur||"")+'">'+pvh+'</div>':"");
  }
  /* 미리 보기(2027-01-01 사용자 요청): 파일만 든 폴더를 열면 마지막 칸이 위 = 미리 보기, 아래 = 파일 목록으로 나뉘고 첫 파일이 보인다.
     폴더와 파일이 섞인 곳(맨 위 등)은 목록이 갑자기 내려가지 않게, 파일을 누르면 오른쪽에 미리 보기 칸이 생긴다. 큰 그림은 전체 화면 버튼·그림 누르기·두 번 누르기. */
  var libSel="";
  function libPv(){ const c=libGet().cur||null, x=projectFiles.items.find(i=>i.id===libSel); if(x&&(x.folder||null)===c)return x;
    if(!c||fpSubFolders(c).length)return null; const L=fpFiles(c); return L.find(y=>fpURL(y.mid)&&/^(img|video|audio)$/.test(fpKind(y)))||L[0]||null; }
  function libPick(id){ const x=fpGet(id), L=libGet(); if(!x)return; libSel=id; L.cur=x.folder||null; libSave(); libRender(); }
  function libHush(el){ el.querySelectorAll("video,audio").forEach(m=>m.pause()); }   // 화면에서 빠진 소리가 계속 나지 않게
  function libPvFill(box){
    const x=fpGet(box.dataset.pv), k=fpKind(x), ext=(fpExt(x.name)||"파일").toUpperCase(), u=fpURL(x.mid), av=!!u&&(k==="video"||k==="audio"), I=p=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+p+'</svg>';
    box.innerHTML='<div class="lib-st '+k+'">'+(u&&k==="img"?'<img src="'+u+'" alt="'+fpA(x.name)+'" draggable="false" data-lfull>':av?(k==="audio"?'<canvas class="lib-wv" role="img" aria-label="소리 파형. 누르면 그 자리부터 들려요" title="누르면 그 자리부터 들려요"></canvas>':"")+'<'+k+' src="'+u+'" controls playsinline preload="metadata" controlslist="nofullscreen nodownload"></'+k+'>'+(k==="video"?'<button class="lib-play" data-lplay aria-label="재생">'+I('<path d="M8 5.5v13l11-6.5z"/>')+'</button>':""):'<b class="lib-au">'+esc(ext)+'</b>')+
      (u&&(k==="img"||k==="video")?'<button class="lib-full" data-lfull aria-label="전체 화면으로 보기" title="전체 화면으로 보기">'+I('<path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/>')+'</button>':"")+'</div>'+
      '<div class="lib-in"><b>'+esc(x.name)+'</b><span></span></div>';
    const m=box.querySelector("img,video,audio"), T={img:"이미지",video:"영상",audio:"소리"}[k], put=()=>{ const w=m&&(m.naturalWidth||m.videoWidth), h=m&&(m.naturalHeight||m.videoHeight), d=m&&m.duration, ok=w>1&&!Lazy.is(m.getAttribute("src"));
      box.querySelector(".lib-in span").textContent=[(T?T+" ":"")+ext,ok?w+" × "+h:"",isFinite(d)&&d>0?(d<60?Math.round(d*10)/10+"초":Math.floor(d/60)+"분 "+Math.round(d%60)+"초"):"",fpSize(x.size),u?"":"아직 받지 못한 파일"].filter(Boolean).join(" · "); }; put();
    if(u&&k==="img")Lazy.size(m,put); else if(av){ m.addEventListener("loadedmetadata",put); if(k==="audio"){ setTimeout(()=>libWave(box,m,x.mid)); return; }   /* 새로고침 때는 아래쪽 타임라인 코드(tlPeaks)가 준비된 뒤에 */ const p=box.querySelector(".lib-play"), sync=()=>{ p.hidden=!m.paused; }; ["play","pause","ended"].forEach(n=>m.addEventListener(n,sync)); }
  }
  /* 소리 파형(2027-01-01 사용자 요청): 타임라인과 같은 값(tlPeaks)을 막대로 그린다. 들은 데까지 밝게, 누르거나 끌면 그 자리부터 */
  function libWave(box,m,mid){
    const cv=box.querySelector(".lib-wv"); let raf=0, drag=false;
    const draw=()=>{ const pk=tlPeaks[mid], w=cv.clientWidth, h=cv.clientHeight, z=window.devicePixelRatio||1; if(!pk||w<8||h<8)return; cv.width=Math.round(w*z); cv.height=Math.round(h*z);
      const g=cv.getContext("2d"), cs=getComputedStyle(cv), on=cs.getPropertyValue("--text"), off=cs.getPropertyValue("--muted-2"), at=m.duration>0?m.currentTime/m.duration:0; g.scale(z,z);
      if(!pk.length){ g.fillStyle=off; g.font="14px "+cs.fontFamily; g.textAlign="center"; g.fillText("이 파일은 파형을 그릴 수 없어요",w/2,h/2); return; }
      const n=Math.floor((w+2)/5); for(let i=0;i<n;i++){ let v=0; const a=Math.floor(i/n*pk.length), b=Math.max(a+1,Math.floor((i+1)/n*pk.length)); for(let j=a;j<b&&j<pk.length;j++)if(pk[j]>v)v=pk[j];
        const bh=Math.max(3,v*h); g.fillStyle=(i+.5)/n<=at&&at>0?on:off; g.beginPath(); g.roundRect(i*5,(h-bh)/2,3,bh,1.5); g.fill(); } };
    const run=()=>{ cancelAnimationFrame(raf); draw(); if(!m.paused&&cv.isConnected)raf=requestAnimationFrame(run); };
    ["play","pause","seeked","timeupdate","loadedmetadata"].forEach(n=>m.addEventListener(n,run)); new ResizeObserver(draw).observe(cv);
    const ready=e=>{ if(!box.isConnected||e.detail===mid)window.removeEventListener("epi-peaks",ready); if(e.detail===mid)draw(); }; window.addEventListener("epi-peaks",ready);
    const mo=new MutationObserver(()=>cv.isConnected?draw():mo.disconnect()); mo.observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});
    const seek=e=>{ const q=cv.getBoundingClientRect(); if(isFinite(m.duration))m.currentTime=Math.max(0,Math.min(m.duration-.01,(e.clientX-q.left)/q.width*m.duration)); run(); };
    cv.addEventListener("pointerdown",e=>{ if(e.button)return; drag=true; cv.setPointerCapture(e.pointerId); seek(e); }); cv.addEventListener("pointermove",e=>{ if(drag)seek(e); });
    cv.addEventListener("pointerup",()=>{ if(!drag)return; drag=false; m.play().catch(()=>toast("이 파일은 여기서 재생할 수 없어요.",true)); }); cv.addEventListener("pointercancel",()=>{ drag=false; });
    tlPeakLoad(mid); draw();
  }
  function libGo(f){ const L=libGet(); if((L.cur||null)===(f||null))return; L.cur=f||null; libSave(); libRender(); }
  function libRows(par,d){
    const L=libGet(), pad='style="padding-left:'+(6+d*16)+'px"', padF='style="padding-left:'+(24+d*16)+'px"', nm=x=>fpRen===x.id?'<input class="fp-name-edit" value="'+fpA(x.name)+'" autocomplete="off" spellcheck="false" aria-label="새 이름">':'<span>'+esc(x.name)+'</span>', more='<button class="lib-m" data-lm aria-haspopup="true" aria-label="메뉴">⋯</button>';
    return (d>20?[]:fpSubFolders(par)).map(f=>{ const o=L.open.has(f.id), n=fpCount(f.id);
      return '<div class="lib-r dir'+(o?" open":"")+'" role="treeitem" aria-expanded="'+o+'" tabindex="0" draggable="true" data-lib="'+fpA(f.id)+'" data-fpdrop="'+fpA(f.id)+'" '+pad+'><svg class="lib-c" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'+FP_ICON_FOLDER+nm(f)+'<em>'+(n||"")+'</em>'+more+'</div>'+
        (o?libRows(f.id,d+1)||'<p class="lib-e" data-fpdrop="'+fpA(f.id)+'" style="padding-left:'+(48+d*16)+'px">비어 있어요</p>':""); }).join("")+
      fpFiles(par).map(x=>'<div class="lib-r" role="treeitem" tabindex="0" draggable="true" data-lib="'+fpA(x.id)+'" data-fpdrop="'+fpA(par||"")+'" '+padF+'><i class="lib-t" data-mid="'+fpA(x.mid)+'">'+esc((fpExt(x.name)||"파일").toUpperCase())+'</i>'+nm(x)+more+'</div>').join("");
  }
  function libRender(){
    const el=$("#lib"); if(!el||!libTh)return; const on=libOn(); el.hidden=!on; if(!on){ if(libHTML){ libHush(el); el.innerHTML=libHTML=""; } return; }
    const h='<div class="lib-h"><h2>라이브러리</h2>'+[["col","칸으로 보기",'<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M9.2 5v14M14.8 5v14"/>'],["tree","목록으로 보기",'<path d="M4 6h16M8 12h12M8 18h12"/>']].map(v=>'<button class="lib-x lib-v" data-lview="'+v[0]+'" aria-pressed="'+(libGet().view===v[0])+'" aria-label="'+v[1]+'" title="'+v[1]+'"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true">'+v[2]+'</svg></button>').join("")+'<button class="lib-x" data-lx aria-label="라이브러리 닫기"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>'+
      '<div class="lib-b"><button class="nb sm" data-lnew>새 폴더</button><button class="nb sm" data-lup>파일 올리기</button></div>'+
      (libCol()?'<div class="lib-l cols" role="tree" aria-label="라이브러리 파일" data-cur="'+fpA(libGet().cur||"")+(libPv()?"|1":"")+'" data-fpdrop="'+fpA(libGet().cur||"")+'">'+libCols():'<div class="lib-l" role="tree" aria-label="라이브러리 파일" data-fpdrop="">'+(libRows(null,0)||'<p class="lib-0">그림이나 영상을 여기에 끌어다 놓으면 모여요. 모든 작품에서 함께 쓸 수 있어요.</p>'))+'</div>'+LIB_Z;
    if(h===libHTML)return;
    const old=el.querySelector(".lib-l"), top=old?old.scrollTop:0, left=old?old.scrollLeft:0, was=old?old.dataset.cur:null, tops={}, fo=document.activeElement, fid=fo&&el.contains(fo)&&fo.dataset.lib;
    el.querySelectorAll(".lib-col").forEach(c=>tops[c.dataset.col]=c.scrollTop);
    const pv0=el.querySelector(".lib-pv"), m0=pv0&&pv0.querySelector("video,audio"), play=m0&&!m0.paused;
    libHush(el); libHTML=h; el.innerHTML=h; const L=el.querySelector(".lib-l"), pv1=el.querySelector(".lib-pv");
    if(pv1){ if(pv0&&pv0.dataset.pv===pv1.dataset.pv){ pv1.replaceWith(pv0); if(play)m0.play().catch(()=>{}); } else libPvFill(pv1); } el.style.setProperty("--pv",pv1?1:0); el.classList.toggle("col",libCol()); el.style.setProperty("--cols",Math.min(5,L.querySelectorAll(".lib-l>.lib-col").length||(pv1?0:1))); libPlace(); L.scrollTop=top;
    if(libCol()){ L.querySelectorAll(".lib-col").forEach(c=>c.scrollTop=tops[c.dataset.col]||0); L.scrollLeft=left; if(was!==L.dataset.cur){ L.scrollLeft=L.scrollWidth; L.querySelectorAll(".lib-r.open").forEach(x=>{ const c=x.parentNode; if(x.offsetTop<c.scrollTop||x.offsetTop+x.offsetHeight>c.scrollTop+c.clientHeight)c.scrollTop=x.offsetTop-c.clientHeight/2; }); } }
    if(libEye)libEye.disconnect();   // 섬네일은 화면에 보이는 것만 만든다
    libEye=new IntersectionObserver(es=>es.forEach(e=>{ if(!e.isIntersecting)return; libEye.unobserve(e.target); if(!libQ.includes(e.target.dataset.mid))libQ.push(e.target.dataset.mid); libPump(); }),{root:L,rootMargin:"200px"});
    L.querySelectorAll(".lib-t").forEach(t=>{ if(!libPic(t))libEye.observe(t); });
    libPaintSel();
    const inp=L.querySelector(".fp-name-edit"); if(inp){ fpBindRename(inp); inp.scrollIntoView({block:"nearest"}); } else if(fid){ const r=libRow(fid); if(r)r.focus({preventScroll:true}); }
  }
  /* ===== 휴지통: 라이브러리와 같은 자리에 뜨는 창 (2026-12-31 사용자 요청: 페이지 이동 없이) =====
     라이브러리와 자리·크기를 함께 쓰고, 한 번에 하나만 열린다. 복원하면 뒤에 보이는 화면도 바로 새로 그린다(binFresh). 좁은 화면은 예전 #trashpage. */
  var binOn=false, binSig="";
  function binShow(on){ binOn=on; if(on){ dashOn=false; libGet().on=false; libSave(); libPop(null); if(pgShown("trashpage"))flowGo("story"); } renderTree(); }
  /* ===== 대시보드: 라이브러리·휴지통처럼 뜨는 창 (2027-01-01 사용자 요청: 화면을 바꾸지 않고) =====
     셋 중 하나만 열린다. 내용(.pp-container)은 하나뿐이라 열 때 이 창으로, 좁은 화면에서는 #planpage로 옮긴다. */
  var dashOn=false, dashPid="", dashT=0;
  function dashShown(){ return pgShown("planpage")||!!dashOn&&innerWidth>900; }
  function dashShow(on){ dashOn=on; if(on){ binOn=false; libGet().on=false; libSave(); libPop(null); if(pgShown("planpage"))flowGo("story"); } renderTree(); }
  function dashSoon(){ if(!dashOn)return; clearTimeout(dashT); dashT=setTimeout(()=>{ if(dashShown())renderPlanPage(); },500); }   // 다른 화면에서 고친 것도 숫자에 바로
  function dashRender(){ const el=$("#dash"); if(!el)return; const on=!!dashOn&&innerWidth>900, was=el.hidden; el.hidden=!on; if(!on)return;
    if(was){ el.querySelector(".lib-l").append($(".pp-container")); libPut(el); } if(was||dashPid!==curProjectId){ dashPid=curProjectId; renderPlanPage(); } else dashSoon(); }
  function binPic(t){ let h=""; const d=t.data||{}, first=l=>{ for(const c of l||[]){ const p=tpCutPic(c); if(p)return p; } return ""; };
    if(t.kind==="cut")h=tpCutPic(d); else if(t.kind==="cuts")h=first(t.data); else if(t.kind==="scene")h=first(d.cuts); else if(t.kind==="scenes")(d.scenes||[]).some(s=>h=first((d.cutsByScene||{})[s.id])); else if(t.kind!=="scenario")h=tpCardBody(t).pic;
    const x=document.createElement("template"); x.innerHTML=h||""; const e=x.content.querySelector("svg,img"); if(e&&e.tagName==="IMG"){ if(!e.getAttribute("src"))return ""; e.setAttribute("loading","lazy"); e.draggable=false; } return e?e.outerHTML:""; }
  // [이름, 덧붙이는 말]
  function binText(t){ const d=t.data||{}, no=(/S#(\d+)/.exec(t.from||"")||[])[1], sc=no?scNo(no):"", swap="지금 것과 바뀌어요";
    if(t.kind==="cut")return [cutNo(d.number||"")+" "+(d.description||d.prompt||"설명 없음"),sc];
    if(t.kind==="cuts")return [(sc?sc+" ":"")+"다시 만들기 전 "+cutWord()+" "+(t.data||[]).length+"개",swap];
    if(t.kind==="scenes")return ["다시 나누기 전 장면 "+(d.scenes||[]).length+"개",swap];
    if(t.kind==="scene")return [scNo((d.scene||{}).number||"")+" "+stripSlug((d.scene||{}).title||""),cutWord()+" "+(d.cuts||[]).length+"개"];
    if(t.kind==="afolder")return [t.label,"파일 "+(d.items||[]).length+"개"];
    return [scLabelText(t.label)||"(제목 없음)",""]; }
  function binRender(){
    const el=$("#bin"); if(!el||!bootInitDone)return; const on=!!binOn&&innerWidth>900; el.hidden=!on; if(!on){ if(binSig)el.innerHTML=binSig=""; return; }
    const all=tpAll().sort((a,b)=>(b.ts||0)-(a.ts||0)), sig=curProjectId+"|"+tpDateLabel(Date.now())+"|"+all.map(t=>t.tid).join(); if(sig===binSig)return; binSig=sig; let day="";
    const row=t=>{ let pic="", x=[scLabelText(t.label)||"(제목 없음)",""]; try{ pic=binPic(t); x=binText(t); }catch(_){}
      const dt=new Date(t.ts||0), dl=tpDateLabel(t.ts), hd=dl!==day?'<p class="bin-d">'+(day=dl).replace(/^(오늘|어제) · .*/,"$1")+'</p>':"", hm=t.ts?String(dt.getHours()).padStart(2,"0")+":"+String(dt.getMinutes()).padStart(2,"0"):"", ph=t.kind==="afolder"?FP_ICON_FOLDER:t.kind==="afile"?esc((fpExt(t.label)||"파일").toUpperCase()):"글";
      return hd+'<div class="bin-r" data-bin="'+fpA(t.tid)+'">'+(pic?'<button class="lib-t" data-bsee aria-label="크게 보기">'+pic+'</button>':'<i class="lib-t">'+ph+'</i>')+'<div><b>'+esc(x[0])+'</b><small>'+esc([/^(cuts|scenes)$/.test(t.kind)?"":tpKind(t).replace("라이브러리 ",""),x[1]||hm].filter(Boolean).join(" · "))+'</small><span><button data-bback>복원</button><button data-bm aria-haspopup="true" aria-label="메뉴">⋯</button></span></div></div>'; };
    const old=el.querySelector(".lib-l"), top=old?old.scrollTop:0;
    el.innerHTML='<div class="lib-h"><h2>휴지통</h2>'+(all.length?'<button class="lib-m bin-0" data-bempty>비우기</button>':"")+'<button class="lib-x" data-bx aria-label="휴지통 닫기"><svg class="ni" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17"/></svg></button></div>'+
      '<div class="lib-l">'+(all.map(row).join("")||'<p class="lib-0">비어 있어요. 지운 것은 여기로 옮겨지고, 언제든 되살릴 수 있어요.</p>')+'</div>'+LIB_Z;
    libPut(el); el.querySelector(".lib-l").scrollTop=top;
  }
  // 되살린 것이 뒤에 보이는 화면에도 바로 나타나게
  function binFresh(kind){
    if(/^(cut|cuts|scene|scenes)$/.test(kind))cpClose();
    if(mpView==="idea"){ if(kind==="idea")openBoard(); return; } if(mpView){ renderMp(); return; }
    if(pgShown("sw")){ if(scenes.some(s=>s.id===swSceneId))renderSBBoard(); else { closeSceneWorkspace(); navGo("board"); } }
    else if(pgShown("castpage")&&castView==="assets")renderAssets($("#cst-view")); else if(pgShown("lookpage"))renderLookPage(); if(dashShown())renderPlanPage();
    navSync();
  }
  function binBack(t){ if(t.kind==="idea"&&mpView==="idea")EpiBoard.close(); restoreTrash(t); binFresh(t.kind); }   // 보드가 쥐고 있던 카드 목록이 되살린 카드를 덮어쓰지 않게 먼저 닫는다
  function libRow(id){ return [...document.querySelectorAll("#lib .lib-r")].find(r=>r.dataset.lib===id); }
  function libPic(t){ const u=libTh.get(t.dataset.mid); if(u)t.innerHTML='<img src="'+u+'" alt="" draggable="false">'; return !!u; }
  function libPaintSel(){ document.querySelectorAll("#lib .lib-r").forEach(r=>{ const k=fpSel.has(r.dataset.lib); r.classList.toggle("on",k); r.setAttribute("aria-selected",k); }); }
  // 큰 원본(8MB 등)을 그대로 줄여 보이면 무거워서, 작은 그림을 한 장씩 만들어 기억해 둔다
  async function libPump(){
    if(libBusy)return; libBusy=true;
    while(libQ.length){ const mid=libQ.shift(), x=projectFiles.items.find(i=>i.mid===mid), k=x&&fpKind(x); if(libTh.has(mid)||k!=="img"&&k!=="video")continue;
      const u=await Lazy.real(fpURL(mid)); if(!u)continue; let out="";
      const draw=(im,w,h)=>{ const c=document.createElement("canvas"), z=Math.min(1,Math.max(128/w,88/h)); c.width=Math.max(1,Math.round(w*z)); c.height=Math.max(1,Math.round(h*z)); const g=c.getContext("2d"); g.imageSmoothingQuality="high"; g.drawImage(im,0,0,c.width,c.height); return c.toDataURL("image/webp",.82); };
      try{
        if(k==="img"){ const im=new Image(); im.src=u; await im.decode(); out=draw(im,im.naturalWidth||128,im.naturalHeight||88); }
        else { const v=document.createElement("video"); v.muted=true; v.preload="auto"; const ev=n=>new Promise((ok,no)=>{ v.addEventListener(n,ok,{once:true}); v.addEventListener("error",no,{once:true}); setTimeout(no,5000); });
          const a=ev("loadeddata"); v.src=u; await a; const b=ev("seeked"); v.currentTime=Math.min(.5,(v.duration||1)/2); await b; out=draw(v,v.videoWidth,v.videoHeight); v.removeAttribute("src"); v.load(); }
      }catch(_){ if(k==="img")out=u; }
      if(out){ libTh.set(mid,out); document.querySelectorAll(".lib-t").forEach(t=>{ if(t.dataset.mid===mid)libPic(t); }); }
      await new Promise(r=>setTimeout(r,0)); }
    libBusy=false;
  }
  function libOrder(){ return [...document.querySelectorAll("#lib .lib-r")].map(r=>r.dataset.lib); }
  function libToggle(id,on){ const L=libGet(); if(libCol()){ libGo(on===false?(fpGet(id)||{}).parent:id); return; } if(on===undefined)on=!L.open.has(id); if(on)L.open.add(id); else L.open.delete(id); libSave(); libRender(); }
  function libReveal(ids){
    libGet().on=true; ids.forEach(id=>{ const x=fpGet(id); if(x)fpPath(fpIsFolder(id)?x.parent:x.folder).forEach(f=>lib.open.add(f.id)); }); { const x=fpGet(ids[0]); if(x)lib.cur=(fpIsFolder(ids[0])?x.parent:x.folder)||null; } libSave();
    fpSel=new Set(ids); if(!fpIsFolder(ids[0]))libSel=ids[0]; renderTree(); const r=libRow(ids[0]); if(r)r.scrollIntoView({block:"center"});
  }
  // 새 폴더·올리기는 고른 폴더(파일을 골랐으면 그 파일이 든 폴더) 안에
  function libAt(){ const id=[...fpSel].find(fpGet), x=id&&fpGet(id), f=x?fpIsFolder(id)?id:x.folder||null:libCol()?fpGet(libGet().cur)&&libGet().cur:null; if(x)libGet().cur=f; if(f)fpPath(f).forEach(z=>libGet().open.add(z.id)); return f; }
  // 마우스를 잠깐 올려 두면 옆에 크게
  function libPop(r){
    clearTimeout(libPopT); let p=$("#libpop"); if(!r){ if(p){ p.hidden=true; p.innerHTML=""; } return; }
    libPopT=setTimeout(()=>{ const x=projectFiles.items.find(i=>i.id===r.dataset.lib), k=x&&fpKind(x), u=(k==="img"||k==="video")&&r.isConnected&&!ctDrag?fpURL(x.mid):""; if(!u)return;
      if(!p){ p=document.createElement("div"); p.id="libpop"; document.body.appendChild(p); }
      p.innerHTML=k==="img"?'<img src="'+u+'" alt="">':'<video src="'+u+'" muted autoplay loop playsinline></video>'; p.hidden=false;
      const q=r.getBoundingClientRect(), put=()=>{ const w=$("#lib").getBoundingClientRect(); p.style.left=(w.right+10+p.offsetWidth>innerWidth-8?Math.max(8,w.left-10-p.offsetWidth):w.right+10)+"px"; p.style.top=Math.max(66,Math.min(q.top-20,innerHeight-p.offsetHeight-12))+"px"; }; put(); const m=p.firstChild; m.onload=m.onloadeddata=put; },350);
  }
  // 콘티의 크게 보기와 같은 화면: 가운데 그림, 아래 같은 폴더의 그림들, 오른쪽 정보, ←/→로 넘기기
  function libBig(x){
    const k=fpKind(x); libPop(null); if(k!=="img"&&k!=="video"&&k!=="audio"){ libSaveAs(x); return; } if(!fpURL(x.mid)){ toast("파일 내용을 아직 받지 못했어요. 잠시 뒤 다시 눌러 주세요.",true); return; }
    const pic=y=>/^(img|video)$/.test(fpKind(y)), L=(pic(x)?fpFiles(x.folder).filter(pic):[x]).map(y=>({x:y,get svg(){ const u=fpURL(y.mid), q=fpKind(y); return !u?'<p>파일 내용을 아직 받지 못했어요.</p>':q==="img"?'<img class="up-img" alt="" src="'+u+'">':'<'+q+' class="lb-av" src="'+u+'" controls autoplay></'+q+'>'; }}));
    const i=L.findIndex(v=>v.x===x); openLightbox(L[i].svg,{lib:true,ver:L[i],idx:i,total:L.length,list:L});
  }
  function libInfo(side,info){
    const x=info.ver.x, row=(k,v,id)=>'<div class="lbi-row"><span class="k">'+k+'</span><span class="v"'+(id?' id="'+id+'"':"")+'>'+(v?esc(v):"—")+'</span></div>', k=fpKind(x);
    side.innerHTML='<div class="lbi-title">'+esc(x.name)+'</div><div class="lbi-sec">'+row("폴더",["라이브러리"].concat(fpPath(x.folder).map(f=>f.name)).join(" › "))+row("올린 날짜",lbDate(x.ts))+(k==="audio"?"":row("해상도","","lbi-res")+row("화면비","","lbi-ratio"))+row("파일 크기",fpSize(x.size))+row("형식",(fpExt(x.name)||k).toUpperCase())+'</div><button class="nb sm" data-lbdl>내려받기</button>';
    side.querySelector("[data-lbdl]").onclick=()=>libSaveAs(x); fpSel=new Set([x.id]); libPaintSel();
    const m=$("#lb-stage").querySelector("img,video"), put=()=>{ const w=m.naturalWidth||m.videoWidth, h=m.naturalHeight||m.videoHeight; if(!m.isConnected||!w)return; $("#lbi-res").textContent=w+" × "+h; $("#lbi-ratio").textContent=lbRatio(w,h); };
    if(m&&m.tagName==="IMG")Lazy.size(m,put); else if(m){ put(); m.addEventListener("loadedmetadata",put); }
  }
  async function libSaveAs(x){ const u=await Lazy.real(fpURL(x.mid)); if(!u)return; const a=document.createElement("a"); a.href=u; a.download=x.name; a.click(); }
  function libRename(id){ fpRen=id; libRender(); }
  function libCanMove(ids,to){ to=to||null; return ids.some(id=>{ const x=fpGet(id); return x&&(fpIsFolder(id)?x.parent||null:x.folder||null)!==to&&!(to&&fpIsFolder(id)&&fpDesc(id).includes(to)); }); }
  /* 끌던 라이브러리 파일을 놓을 수 있는 곳. {el 표시할 칸, t 안내, go(파일들) 넣기} / 종류가 안 맞으면 no */
  function libTarget(el){
    const at=q=>el&&el.closest&&el.closest(q), D=ctDrag; if(!D||D.type!=="files"||at("#aipanel,#lib,#filepage"))return null;
    const its=D.ids.map(id=>projectFiles.items.find(x=>x.id===id)).filter(Boolean), img=its.filter(x=>fpKind(x)==="img"), vid=its.filter(x=>fpKind(x)==="video"), both=its.filter(x=>/^(img|video)$/.test(fpKind(x))); let e;
    const T=(el,t,go,L)=>(L||img).length?{el,t,go,ids:(L||img).map(x=>x.id)}:{el,no:L===both?"보드에는 그림과 영상만 놓을 수 있어요":L?"여기에는 영상만 놓을 수 있어요":"여기에는 그림만 놓을 수 있어요"};
    if(e=at(".ib-board"))return T(e,"놓으면 보드에 붙어요",(fs,xy)=>{ const dt=new DataTransfer(); fs.forEach(f=>dt.items.add(f)); e.dispatchEvent(new DragEvent("drop",{dataTransfer:dt,clientX:xy.x,clientY:xy.y,bubbles:true,cancelable:true})); },both);
    if(at("#castpage")&&castView==="assets"){
      if(aeCur){ const t={kind:aeCur.kind,id:aeCur.id}; return T(at("#cst-view")||$("#cst-view"),"놓으면 새 버전으로 들어가요",fs=>assetUp(fs,t)); }
      if(e=at(".ncard")){ const kind=e.dataset.akind, id=e.dataset.aid, an=e.querySelector("[data-aaddname]"), nm=an&&an.dataset.aaddname;
        return T(e,"놓으면 "+AS_NAME[kind]+" 그림이 돼요",fs=>{ let x=id&&assetFind(kind,id); if(!x&&nm){ if(!assetMatch(assetList(kind),nm))assetAdd(kind,nm); x=assetMatch(assetList(kind),nm); persistLocal(); } if(x)assetUp(fs,{kind,id:x.id}); }); }
      return null; }
    if(at("#cutpanel")&&cp){ const c=cp.cut, sid=cp.sceneId; return T(cpEl,"놓으면 "+cutNo(c.number)+" 그림이 돼요",fs=>libCut(fs,c,sid)); }
    if(e=at("#sb-grid .sb-card,#sb-grid .sb-ctrow")){ const c=swCutArr()[+e.dataset.i], sid=swSceneId; return c?T(e,"놓으면 "+cutNo(c.number)+" 그림이 돼요",fs=>libCut(fs,c,sid)):null; }
    if(at("#lookpage"))return lkView?T($("#lookpage .lk-refs")||at("#lookpage"),"놓으면 참고 이미지로 들어가요",lkAddRefs):null;
    if(mpView==="video"&&(e=at("[data-vn]"))){ const id=e.dataset.vn; return T(e,"놓으면 이 영상 칸에 들어가요",fs=>vdAdd(id,fs),vid); }
    return null;
  }
  // 컷 그림: PC에서 올릴 때와 같은 처리(크기 줄이기·잠금 확인·버전)를 창 없이 바로
  async function libCut(fs,c,sid){
    showBusy("그림을 넣는 중…"); const L=[]; try{ for(const f of fs)L.push(await upPrepare(f)); } finally{ hideBusy(); }
    const bad=L.find(x=>x.err), i=swCutArr().indexOf(c); if(bad)toast(bad.err,true); if(swSceneId!==sid||i<0||L.every(x=>x.err))return;
    L.forEach(x=>x.cutIdx=i); $("#sbup-site").value=""; sbUp={items:L,targets:[i],stage:swStage,sceneId:sid}; await sbUpApply();
  }
  function libHint(el){ const t=libTarget(el); return t&&(t.no?[t.no,false]:[t.t,true]); }
  function libMark(el){ if(libHit===el)return; if(libHit)libHit.classList.remove("lib-hit"); libHit=el; if(el)el.classList.add("lib-hit"); }
  (function(){
    const el=$("#lib"), row=e=>e.target.closest&&e.target.closest(".lib-r"); if(!el)return; let anchor="", expT=0, expId="";
    el.addEventListener("click",e=>{
      if(e.target.closest("[data-lx]")){ libShow(false); return; }
      { const v=e.target.closest("[data-lview]"); if(v){ if(libGet().view!==v.dataset.lview){ libGet().view=v.dataset.lview; libSave(); libPop(null); libRender(); } return; } }
      if(e.target.closest("[data-lnew]")){ fpFolder=libAt(); fpNewFolder(); return; }
      if(e.target.closest("[data-lup]")){ fpFolder=libAt(); $("#fp-file").click(); return; }
      if(e.target.closest(".fp-name-edit"))return;
      const pv=e.target.closest(".lib-pv"); if(pv){ const x=fpGet(pv.dataset.pv), m=pv.querySelector("video,audio"); if(!x)return; if(e.target.closest("[data-lfull]")){ libHush(pv); libBig(x); } else if(e.target.closest("[data-lplay]")&&m)m.play().catch(()=>toast("이 파일은 여기서 재생할 수 없어요.",true)); return; }
      const r=row(e); if(!r){ if(e.target.closest(".lib-l")&&fpSel.size){ fpSel.clear(); libPaintSel(); } const c=e.target.closest(".lib-col"); if(c)libGo(c.dataset.col); return; }
      const id=r.dataset.lib, dir=fpIsFolder(id), m=e.target.closest("[data-lm]"); libPop(null);
      if(m){ if(!fpSel.has(id)){ fpSel=new Set([id]); libPaintSel(); } const x=fpGet(id), n=fpSel.size, one=n<2;
        nMenu(m,(dir||!one?[]:[["크게 보기",()=>{ libHush(el); libBig(x); }],["내려받기",()=>libSaveAs(x)]]).concat(one?[["이름 바꾸기",()=>libRename(id)]]:[],[[(one?"":n+"개 ")+"휴지통으로",()=>fpDelete([...fpSel])]])); return; }
      if(e.shiftKey&&anchor){ const o=[...r.parentNode.querySelectorAll(".lib-r")].map(x=>x.dataset.lib), a=o.indexOf(anchor), b=o.indexOf(id); fpSel=new Set(a<0?[id]:o.slice(Math.min(a,b),Math.max(a,b)+1)); }
      else if(e.ctrlKey||e.metaKey){ fpSel.has(id)?fpSel.delete(id):fpSel.add(id); anchor=id; }
      else { fpSel=new Set([id]); anchor=id; if(dir&&e.detail<2)libToggle(id); else if(!dir&&libCol())libPick(id); }
      libPaintSel();
      if(!dir&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&(!libCol()||e.detail===2)&&/^(img|video|audio)$/.test(fpKind(fpGet(id))))libBig(fpGet(id));
    });
    const bin=$("#bin"); bin.addEventListener("click",e=>{ const at=q=>e.target.closest(q), r=at("[data-bin]"), t=r&&tpAll().find(x=>x.tid===r.dataset.bin), m=at("[data-bm]");
      if(at("[data-bx]"))binShow(false); else if(at("[data-bempty]"))tpEmpty(); else if(!t)return; else if(at("[data-bback]"))binBack(t); else if(m)nMenu(m,[["영구 삭제",()=>tpPurge(t)]]);
      else if(at("[data-bsee]"))openLightbox(at("[data-bsee]").innerHTML); });
    $("#dash [data-dashx]").addEventListener("click",()=>dashShow(false)); [$("#dash"),$("#sinfo")].forEach(x=>x.insertAdjacentHTML("beforeend",LIB_Z));
    // 창 옮기기(위쪽)와 크기 바꾸기(네 변 t r b l, 모서리는 둘을 함께). 끄는 쪽만 움직이고 맞은편은 그대로 있는다
    [el,bin,$("#sinfo"),$("#dash")].forEach(el=>el.addEventListener("pointerdown",e=>{ const z=e.target.closest(".lib-z"), h=!z&&e.target.closest(".lib-h"); if(e.button||!z&&!h||e.target.closest("button"))return; e.preventDefault(); libPop(null);
      const q=el.getBoundingClientRect(), b=libBox(el), x0=e.clientX, y0=e.clientY; el.setPointerCapture(e.pointerId); if(z)z.classList.add("active");
      const mv=v=>{ const dx=v.clientX-x0, dy=v.clientY-y0; if(z){ const k=z.classList, on=c=>k.contains(c), lim=(v,a,c)=>Math.max(a,Math.min(c,v)), mh=Math.min(260,q.height);
        if(on("l")){ b.x=lim(q.left+dx,8,q.right-240); b.w=q.right-b.x; } if(on("r")){ b.w=lim(q.right+dx,q.left+240,innerWidth-8)-q.left; if(b.x!=null||el.id==="sinfo")b.x=q.left; }
        if(on("t")){ b.y=lim(q.top+dy,8,q.bottom-mh); b.h=q.bottom-b.y; } if(on("b")){ b.h=lim(q.bottom+dy,q.top+mh,innerHeight-6)-q.top; b.y=q.top; } } else { b.x=q.left+dx; b.y=q.top+dy; } libPlace(); if(z)libGrow(el); };
      const up=()=>{ el.querySelectorAll(".lib-z.active").forEach(x=>x.classList.remove("active")); el.removeEventListener("pointermove",mv); el.removeEventListener("pointerup",up); el.removeEventListener("pointercancel",up); const p=el.getBoundingClientRect(); if(b.x!=null)b.x=p.left; if(b.y!=null)b.y=p.top; libSave(); };
      el.addEventListener("pointermove",mv); el.addEventListener("pointerup",up); el.addEventListener("pointercancel",up); }));
    el.addEventListener("keydown",e=>{ if(!e.target.matches(".lib-r"))return; const id=e.target.dataset.lib, dir=fpIsFolder(id), col=libCol(), o=[...(col?e.target.parentNode:el).querySelectorAll(".lib-r")], i=o.indexOf(e.target), k=e.key; let go=true;
      if(k==="ArrowDown"||k==="ArrowUp"){ const n=o[i+(k==="ArrowDown"?1:-1)]; if(n){ n.focus(); fpSel=new Set([anchor=n.dataset.lib]); libPaintSel(); if(col){ if(fpIsFolder(anchor))libGo(anchor); else libPick(anchor); } } }
      else if(col&&(k==="ArrowRight"&&dir||k==="ArrowLeft")){ const up=k==="ArrowLeft"&&(e.target.parentNode.dataset.col||null); if(!up&&k==="ArrowLeft"){ e.preventDefault(); return; } if(up)libGo(up); else libGo(id);
        const c=[...el.querySelectorAll(".lib-col")].find(c=>c.dataset.col===id), n=up?libRow(up):c&&c.querySelector(".lib-r"); if(n){ n.focus(); fpSel=new Set([anchor=n.dataset.lib]); libPaintSel(); if(!up){ if(fpIsFolder(anchor))libGo(anchor); else libPick(anchor); } } }
      else if(k==="ArrowRight"&&dir)libToggle(id,true); else if(k==="ArrowLeft"&&dir)libToggle(id,false);
      else if(k==="Enter"){ if(dir)libToggle(id); else { libHush(el); libBig(fpGet(id)); } } else if(k==="F2")libRename(id); else if(k==="Delete")fpDelete(fpSel.has(id)?[...fpSel]:[id]); else go=false;
      if(go){ e.preventDefault(); e.stopPropagation(); } });
    el.addEventListener("mouseover",e=>{ const r=!libCol()&&row(e); libPop(r&&e.target.closest(".lib-t,span")?r:null); }); el.addEventListener("mouseleave",()=>libPop(null));
    // 끌기 시작: 화면에 보이는 순서대로
    el.addEventListener("dragstart",e=>{ const r=row(e); if(!r)return; if(e.target.closest("input")||fpRen){ e.preventDefault(); return; } libPop(null); const id=r.dataset.lib;
      if(!fpSel.has(id)){ fpSel=new Set([id]); anchor=id; libPaintSel(); }
      const seen=libOrder().filter(i=>fpSel.has(i)); ctDrag={el:document.createElement("i"),type:"files",ids:seen};
      document.body.classList.add("ct-dragging","lib-drag"); e.dataTransfer.effectAllowed="copyMove"; try{ e.dataTransfer.setData("text/plain",seen.map(i=>(fpGet(i)||{}).name||"").join("\n")); }catch(_){} });
    // 라이브러리 위: 폴더로 옮기기, 또는 PC 파일 올리기. 접힌 폴더에 잠깐 머물면 펼쳐진다
    const pc=e=>!ctDrag&&e.dataTransfer&&[...(e.dataTransfer.types||[])].includes("Files"), mine=e=>ctDrag&&ctDrag.type==="files";
    const over=e=>{ const f=e.target.closest("[data-fpdrop]")||el.querySelector(".lib-l"), to=f.dataset.fpdrop; if(libCol())return {to,el:f.classList.contains("dir")?f:f.closest(".lib-col")||[...el.querySelectorAll(".lib-col")].pop()}; return {to,el:to?libRow(to)||f:el.querySelector(".lib-l")}; };
    el.addEventListener("dragover",e=>{ const p=pc(e); if(!p&&!mine(e))return; e.preventDefault(); const o=over(e), ok=p||libCanMove(ctDrag.ids,o.to); e.dataTransfer.dropEffect=p?"copy":"move"; libMark(ok?o.el:null);
      if(expId!==o.to){ expId=o.to; clearTimeout(expT); if(ok&&o.to&&(libCol()?o.el.matches(".dir:not(.open)"):!libGet().open.has(o.to)))expT=setTimeout(()=>{ if(expId===o.to){ libHit=null; libToggle(o.to,true); } },700); } });
    el.addEventListener("dragleave",e=>{ if(!el.contains(e.relatedTarget)){ libMark(null); expId=""; clearTimeout(expT); } });
    el.addEventListener("drop",async e=>{ const p=pc(e); if(!p&&!mine(e))return; e.preventDefault(); e.stopPropagation(); const to=over(e).to||null; libMark(null); expId=""; clearTimeout(expT);
      if(p){ const list=await fpReadDrop(e.dataTransfer); if(to)libGet().open.add(to); await fpUpload(list,to); return; }
      const ids=ctDrag.ids; ctDragReset(); if(libCanMove(ids,to)){ if(to)libGet().open.add(to); fpMove(ids,to); } });
    // 가운데 화면 위: 놓을 수 있는 칸을 표시하고, 놓으면 그 화면의 '파일 올리기'와 똑같이 넣는다
    // 끌고 창에서 멀어지면 창이 비켜 줘서(흐려지고 통과) 가려진 카드에도 놓을 수 있다
    window.addEventListener("dragover",e=>{ if(!mine(e))return; const q=el.getBoundingClientRect(), g=48; if(!el.hidden&&(e.clientX<q.left-g||e.clientX>q.right+g||e.clientY<q.top-g||e.clientY>q.bottom+g))document.body.classList.add("lib-away"); },true);
    window.addEventListener("dragover",e=>{ if(!mine(e)||!e.target.closest||e.target.closest("#aipanel,#lib,#filepage"))return; const t=libTarget(e.target); libMark(t&&!t.no?t.el:null); e.stopPropagation(); },true);
    window.addEventListener("dragenter",e=>{ if(mine(e)&&e.target.closest&&!e.target.closest("#aipanel,#lib,#filepage"))e.stopPropagation(); },true);
    window.addEventListener("drop",async e=>{ if(!mine(e)||!e.target.closest||e.target.closest("#aipanel,#lib,#filepage"))return; e.preventDefault(); e.stopPropagation();
      const t=libTarget(e.target), xy={x:e.clientX,y:e.clientY}; ctDragReset(); if(!t)return; if(t.no){ toast(t.no+".",true); return; }
      const fs=await fpAsFiles(t.ids); if(fs.length)await t.go(fs,xy); },true);
    let wide=innerWidth>900; window.addEventListener("resize",()=>{ const w=innerWidth>900; if(w!==wide){ wide=w; renderTree(); } libPlace(); });
  })();
  /* ===== 룩 가이드 (2026-12-16) =====
     그림·영상을 만들 때 작품 전체에 공통으로 붙는 '룩'을 등록해 두는 곳. 작품마다 따로(작품 데이터 안).
     - 목록: projectMeta.looks = [{id,name,desc,avoid(피할 것=네거티브),refs:[{id,mid,name,type,size}],ver(지금 설명 버전),vers(다른 버전의 설명),ts}], 적용 중인 룩: projectMeta.lookId ("" = 적용 안 함)
     - 참고 이미지 내용은 라이브러리 파일과 같은 Store 키 "epicrew_media.<mid>"(data:image/…). 백업에 들어가고 클라우드는 Storage 파일로.
     - 예전 '시리즈 스타일'(projectMeta.seriesStyle)은 처음 열 때 '기본 룩'으로 옮긴다(lookNorm).
       이후 seriesStyle은 적용 중인 룩 설명의 복사본으로만 남긴다(예전 코드·Claude가 읽어도 같은 내용이 되게).
     - 쓰임: 적용한 룩이 모든 장면의 컷 생성·그림 프롬프트·그림 생성(할 일·API) 입력에 [룩 가이드]로 들어간다(assetSheetBlock).
       참고 이미지는 API 호출엔 그림으로 붙이고(lookContent), 할 일엔 lookRefs(작은 JPEG)로 담아 Claude가 받아 본다.
       장면 룩(sc.look)은 그 위에 덧붙는 장면별 차이. 영상 프롬프트도 같은 [룩 가이드]를 읽는다.
     - 룩이 바뀌면 AI가 쓴 그림 프롬프트는 '낡은 프롬프트'가 되어 다음에 그림을 맡길 때 새 룩으로 다시 쓴다(imgPromptAuto.l).
     - 지우면 작품 휴지통으로(kind look). 화면은 본문 자리(#lookpage)에 열린다. */
  function lookNorm(){
    const m=projectMeta;
    if(!Array.isArray(m.looks)){
      m.looks=[];
      const old=String(m.seriesStyle||"").trim();
      if(old){ const id="lk_base"; m.looks.push({id,name:"기본 룩",parts:{etc:old},avoid:"",refs:[],ts:Date.now()}); m.lookId=id; }
    }
    m.looks=m.looks.filter(x=>x&&x.id).map(x=>{ const l={id:x.id,name:String(x.name||"룩"),desc:"",avoid:String(x.avoid||""),refs:(Array.isArray(x.refs)?x.refs:[]).filter(r=>r&&r.mid),ts:x.ts||0};
      if(String(x.en||"").trim()){ l.en=String(x.en); l.enSig=String(x.enSig||""); }   // 영문 고정 문장('항상 같게')과 그때의 한국어 지문
      if(Array.isArray(x.tests)&&x.tests.length)l.tests=x.tests.filter(z=>z&&z.id&&z.mid);   // 룩 테스트 그림
      l.vers=(Array.isArray(x.vers)?x.vers:[]).filter(v=>v&&v.no&&v.parts&&typeof v.parts==="object"); if(!l.vers.length)delete l.vers;   // 다른 버전의 설명
      l.ver=x.ver||(l.tests||[]).reduce((m,t)=>Math.max(m,t.ver||0),0)||1;
      lkSetParts(l,(x.parts&&typeof x.parts==="object")?x.parts:lkPartsFromDesc(x.desc));   // parts가 없으면 desc의 "항목: …" 줄에서 되살리고, 나머지는 '그 밖에'로
      return l; });
    if(m.lookId&&!m.looks.some(x=>x.id===m.lookId))m.lookId="";
    if(m.lookId==null)m.lookId="";
    lookSync();
  }
  function curLook(){ const m=projectMeta; return (m&&Array.isArray(m.looks)&&m.lookId)?m.looks.find(x=>x.id===m.lookId)||null:null; }
  function lookSync(){ const l=curLook(); projectMeta.seriesStyle=l?String(l.desc||"").trim():""; }
  // 프롬프트에 넣을 룩 글(적용 룩이 없거나 설명이 비면 "")
  /* 프롬프트에 넣을 룩 글(적용 룩이 없거나 비면 "").
     - 항상 같게: 영문 고정 문장(l.en)이 있으면 그 문장을 영어 그림 프롬프트 끝에 글자 그대로 붙인다(컷 프롬프트 본문엔 다시 쓰지 않음).
       없으면 한국어 항목을 뜻 그대로 영어로 옮겨 쓴다(예전 방식).
     - 조명 분위기·대비는 항상 같게. 빛의 방향·광원만 컷마다. 영문이 조명보다 뒤처졌으면(다시 쓰기 전) 한국어 조명을 따로 넣어 무드가 빠지지 않게 한다.
     - 컷에 맞게: 톤앤매너·심도·초점거리는 기본 방향만. 컷마다 시간대·장소·사이즈에 맞춰 그 방향 안에서 영어로 다시 쓴다. */
  function lookPromptText(l){ l=l||curLook(); if(!l)return "";
    const p=lkParts(l), en=lkEnNow(l), fixKo=lkFixedKo(l), n=(l.refs||[]).length;
    const flex=LK_FLEX.map(x=>{ const v=lkClean(p[x.k]); return v?x.label.replace(" · ","·")+": "+v:""; }).filter(Boolean).concat(lkClean(p.etc)?[lkClean(p.etc)]:[]).join("\n");
    if(!en&&!fixKo&&!flex&&!n)return "";
    let out="룩 이름: "+(l.name||"룩");
    if(en) out+="\n[항상 같게 — 영문 고정 문장. 영어 그림 프롬프트(imgPrompt)를 쓸 때는 이 내용을 본문에 다시 쓰지 않는다. 앱이 복사·생성 때 프롬프트 끝에 글자 그대로 붙인다. "+
      "그림을 직접 만들 때(SVG·밖의 생성 사이트)는 컷 프롬프트 끝에 이 문장을 한 글자도 바꾸지 않고 그대로 붙여 쓴다. 'Avoid:' 부분은 모델에 네거티브 칸이 있으면 거기에 넣어도 된다. 단 [장면 설정]과 부딪히는 구가 있으면 장면이 먼저라 그 구만 뺀다]\n"+en+
      (lkEnStale(l)&&lkClean(p.light)?"\n[조명 분위기·대비 — 위 영문에 아직 반영되지 않음. 뜻 그대로 영어로 옮겨 모든 컷 프롬프트 본문에 똑같은 표현으로 넣는다]\n"+lkClean(p.light):"");
    else if(fixKo) out+="\n[항상 같게 — 모든 컷에 똑같이. 영어로는 뜻 그대로 옮기고 컷마다 표현을 바꾸지 않는다]\n"+fixKo+(lkClean(l.avoid)?"\n("+LK_AVOID_RULE+")":"");
    if(flex) out+="\n[컷에 맞게 — 기본 방향. 컷마다 시간대·장소·컷 사이즈에 맞춰 이 방향 안에서 영어로 다시 써서 프롬프트 본문(색감·렌즈 부분)에 넣는다. 빛의 방향·광원도 컷마다 정하되 [항상 같게]의 조명 분위기·대비 안에서]\n"+flex;
    if(n) out+="\n(참고 이미지 "+n+"장이 함께 있으면 색감·조명·렌즈 느낌·질감·인물 표현 방식만 참고하고, 내용·구도·인물의 생김새·화면비·해상도는 따라 하지 않는다)";
    return out+"\n("+LK_SCOPE+")"; }
  // 룩 지문: 컷 프롬프트 본문에 들어가는 것만(컷에 맞게 항목·참고 이미지, 영문 고정 문장이 없으면 '항상 같게' 한국어도). 영문 고정 문장은 끝에 붙기만 하니 바뀌어도 컷 프롬프트를 다시 쓰지 않는다.
  // 조명은 본문의 빛 묘사와도 맞아야 하니 지문에 남긴다. 칸 순서·계산은 예전과 같게 둔다(바꾸면 이미 만든 프롬프트가 모두 낡은 것으로 보인다).
  function lookSig(){ const l=curLook(); if(!l)return ipHash("");
    const p=lkParts(l), flex=["tone","light","dof","etc"].map(k=>String(p[k]||"").trim()).join("\u0003");
    return ipHash(flex+"\u0001"+(l.refs||[]).map(r=>r.mid).join(",")+(lkEnNow(l)?"\u0004en":"\u0002"+lkFixedKo(l,true))); }
  // AI가 쓴 그림 프롬프트 중 지금 룩과 다른 룩으로 쓴 것(다음 그림 때 새로 씀)
  function lookStaleCount(){ let n=0; const s=lookSig();
    scenarios.forEach(d=>Object.values(d.cutsByScene||{}).forEach(arr=>(arr||[]).forEach(c=>{ const a=c&&c.imgPromptAuto; if(a&&!a.manual&&a.l!=null&&a.l!==s&&String(c.imgPrompt||"").trim())n++; })));
    return n; }
  // 룩이 바뀐 뒤 알림(그림 프롬프트는 다음에 그림을 맡길 때 새 룩으로 다시 씀)
  function lookChanged(beforeSig,quiet){
    lookSync(); persistLocal();
    if(beforeSig===lookSig())return "";
    const n=lookStaleCount(), msg=n?"이미 만든 프롬프트 "+n+"개는 다음에 그림을 맡길 때 새 룩에 맞춰 다시 써요.":"";
    if(n&&!quiet)toast("룩이 바뀌었어요. "+msg);
    return msg;
  }
  // 참고 이미지를 AI에 보낼 작은 JPEG로(최대 LK_AI_PX). 캐시.
  function lkSmall(mid){
    if(lkAiCache[mid])return Promise.resolve(lkAiCache[mid]);
    const u=fpURL(mid); if(!u)return Promise.resolve("");
    return new Promise(res=>{ const im=new Image();
      im.onload=()=>{ try{ const k=Math.min(1,LK_AI_PX/Math.max(im.naturalWidth||1,im.naturalHeight||1)), w=Math.max(1,Math.round(im.naturalWidth*k)), h=Math.max(1,Math.round(im.naturalHeight*k));
        const cv=document.createElement("canvas"); cv.width=w; cv.height=h; const g=cv.getContext("2d"); g.fillStyle="#000"; g.fillRect(0,0,w,h); g.drawImage(im,0,0,w,h);
        res(lkAiCache[mid]=cv.toDataURL("image/jpeg",0.85)); }catch(_){ res(""); } };
      im.onerror=()=>res(""); Lazy.real(u).then(z=>{ im.src=z; }); });
  }
  async function lookRefsForAI(){ const l=curLook(); if(!l||!(l.refs||[]).length)return [];
    const out=[]; for(const r of l.refs.slice(0,LK_AI_REFS)){ const d=await lkSmall(r.mid); if(d)out.push(d); } return out; }
  // API 호출용 내용: 적용 룩에 참고 이미지가 있으면 그림 + 글, 없으면 글 그대로
  async function lookContent(text){
    let imgs=[]; try{ imgs=await lookRefsForAI(); }catch(_){}
    if(!imgs.length)return text;
    return imgs.map(d=>({type:"image",source:{type:"base64",media_type:"image/jpeg",data:d.slice(d.indexOf(",")+1)}}))
      .concat([{type:"text",text:"[룩 가이드 참고 이미지 "+imgs.length+"장 — 위 그림들의 색감·조명·렌즈 느낌·질감·인물 표현 방식만 참고하고 내용·구도·인물의 생김새·화면비·해상도는 따라 하지 않는다]\n\n"+text}]);
  }
  // AI 도구·예전 입력칸에서 스타일 글을 바꿀 때: 적용 룩 설명을 바꾼다(없으면 '기본 룩'을 만들어 적용).
  function setLookText(v){
    v=String(v||"").trim(); const before=lookSig();
    let l=curLook();
    if(!l){ if(!v){ lookSync(); return; } l={id:nid("lk"),name:"기본 룩",desc:"",parts:lkParts(null),avoid:"",refs:[],ts:Date.now()}; projectMeta.looks.push(l); projectMeta.lookId=l.id; }
    if(lkHas(l))lkVerNew(l);
    lkSetParts(l,{etc:v}); lookChanged(before);
    if($("#lookpage")&&$("#lookpage").classList.contains("show"))renderLookPage();
  }
  /* --- 페이지 열기·닫기 --- */
  function openLookPage(id){
    mpClose();
    if($("#sw")&&$("#sw").classList.contains("show"))closeSceneWorkspace();
    if($("#planpage")&&$("#planpage").classList.contains("show"))closePlanPage();
    if($("#castpage")&&$("#castpage").classList.contains("show"))closeCastPage();
    if($("#locpage")&&$("#locpage").classList.contains("show"))closeLocPage();
    if($("#trashpage")&&$("#trashpage").classList.contains("show"))closeTrashPage();
    if($("#filepage")&&$("#filepage").classList.contains("show"))closeFilePage();
    $("#lookpage").classList.add("show"); lkView=(id&&projectMeta.looks.some(x=>x.id===id))?id:null;
    lkReposition(); renderLookPage(); renderTree();
  }
  function closeLookPage(){ const p=$("#lookpage"); if(!p)return; lkFlush(); p.classList.remove("show"); p.style.left=""; lkView=null; setTimeout(()=>renderTree(),0); }
  function lkReposition(){
    const p=$("#lookpage"); if(!p)return;
    if(!p.classList.contains("show")){p.style.left="";return;}
    const tree=$("#p-tree"); p.style.left=tree?Math.max(0,sideW()+Math.round(tree.getBoundingClientRect().right)+8)+"px":"0px";
  }
  function lkThumb(l){ const r=(l.refs||[])[0], u=r?fpURL(r.mid):"";
    return u?'<img src="'+u+'" alt="" loading="lazy">':'<span class="lk-noimg">'+LK_ICON+'</span>'; }
  /* --- 그리기 --- */
  function renderLookPage(){ panelSoon();
    const v=$("#lk-view"); if(!v)return;
    const looks=projectMeta.looks||[];
    const view=lkView&&looks.find(x=>x.id===lkView); if(lkView&&!view)lkView=null;
    if(view){ v.innerHTML=lkEditorHTML(view); lkBefore=lookSig(); lkPalPaint(); return; }
    const intro='<div class="lk-intro">그림·영상을 만들 때 작품 전체에 공통으로 붙는 룩이에요. <b>적용</b>한 룩 하나가 모든 장면의 프롬프트·그림 생성에 들어가요.<br>장면마다 다른 점은 콘티의 ‘장면 룩’에 적으면 그 위에 덧붙어요.</div>';
    // 맨 앞 칸에서 새 룩 만들기·파일에서 가져오기 (사용자 요청: 윗줄 없이 이 칸 하나로)
    let h=intro+'<div class="fp-grid lk-grid"><div class="lk-newcard"><button data-lknew="1"><b>＋</b>새 룩</button><button data-lkfile="1" title="룩 파일(.json) 가져오기">파일에서 가져오기</button></div>';
    looks.forEach(l=>{ const on=l.id===projectMeta.lookId, d=lkPlain(l).join(" ");
      h+='<div class="fp-card lk-card'+(on?' on':'')+'" data-lkopen="'+l.id+'"><div class="fp-th">'+lkThumb(l)+(on?'<span class="lk-on">적용 중</span>':'')+'</div>'+
        '<div class="fp-meta"><span class="fp-name" title="'+fpA(l.name)+'">'+esc(l.name||"룩")+'</span><span class="fp-sub lk-desc">'+(d?esc(d):'설명 없음')+'</span></div></div>'; });
    v.innerHTML=h+'</div>'+lkOthersHTML();
  }
  /* --- 다른 작품에서 만든 룩 ---
     이 브라우저에 있는 다른 작품들의 룩을 이 작품 룩 아래에 바로 보여 주고, 누르면 이 작품에 복사한다.
     참고 이미지는 새 이름(mid)으로 내용을 복사한다(한쪽에서 지워도 다른 쪽 그림이 남게). 가져온 룩은 따로 고쳐도 원래 작품엔 영향 없음. */
  const lkOthersCache={};   // 목록을 그릴 때마다 큰 작품 데이터를 다시 풀지 않게, 저장된 글이 그대로면 지난 결과를 쓴다
  function lkOtherLooks(){
    const idx=loadIdx(), out=[]; if(!idx)return out;
    idx.items.forEach(it=>{ if(!it||it.id===curProjectId)return;
      const raw=Store.getItem(PDATA_PREFIX+it.id), hit=lkOthersCache[it.id];
      if(hit&&hit.raw===raw){ if(hit.g)out.push(hit.g); return; }
      const d=readProjectData(it.id), m=(d&&d.projectMeta)||{}, n=out.length;
      const ls=(Array.isArray(m.looks)?m.looks:[]).filter(x=>x&&x.id);
      if(!ls.length&&String(m.seriesStyle||"").trim())ls.push({id:"lk_base",name:"기본 룩",parts:{etc:String(m.seriesStyle)},refs:[]});   // 룩 가이드 전 옛 작품
      if(ls.length)out.push({pid:it.id,title:String((d&&d.projectTitle)||it.title||"제목 없는 작품").trim()||"제목 없는 작품",looks:ls});
      lkOthersCache[it.id]={raw,g:out[n]||null}; });
    return out;
  }
  function lkText(l){ return lkCompose(lkParts((l.parts&&typeof l.parts==="object")?l:{parts:lkPartsFromDesc(l.desc)})); }
  // 내용이 빈 룩과, 이미 위(이 작품)나 앞에 똑같이 나온 룩(복사해 둔 것. 글이 같으면 참고 이미지만 달라도 같은 룩으로 봄)은 다시 보여 주지 않는다.
  function lkOthersHTML(){
    const key=l=>{ const t=lkText(l); return JSON.stringify([l.name||"",t,String(l.avoid||"").trim(),t?"":(l.refs||[]).map(r=>r.name||"")]); }, seen=new Set((projectMeta.looks||[]).map(key));
    let h="";
    lkOtherLooks().forEach(g=>g.looks.forEach(l=>{
      const d=lkPlain((l.parts&&typeof l.parts==="object")?l:{parts:lkPartsFromDesc(l.desc)}).join(" "), k=key(l);
      if((!d&&!String(l.avoid||"").trim()&&!String(l.en||"").trim()&&!(l.refs||[]).length)||seen.has(k))return; seen.add(k);
      h+='<div class="fp-card lk-card" data-lkcopy="'+fpA(g.pid)+'" data-lkcopyid="'+fpA(l.id)+'" title="이 작품으로 가져오기"><div class="fp-th">'+lkThumb(l)+'<span class="lk-on lk-get">＋ 가져오기</span></div>'+
        '<div class="fp-meta"><span class="fp-name" title="'+fpA(l.name)+'">'+esc(l.name||"룩")+'</span><span class="fp-sub lk-from" title="'+fpA(g.title)+'">'+esc(g.title)+'</span><span class="fp-sub lk-desc">'+(d?esc(d):'설명 없음')+'</span></div></div>'; }));
    return h?'<div class="lk-others"><div class="lk-others-t">다른 작품에서 만든 룩 <span>누르면 이 작품에 복사돼요. 고쳐도 원래 작품의 룩은 그대로예요.</span></div><div class="fp-grid lk-grid">'+h+'</div></div>':'';
  }
  async function lkCopyFrom(pid,id){
    const g=lkOtherLooks().find(x=>x.pid===pid), o=g&&g.looks.find(x=>x.id===id), at=curProjectId; if(!o||lkCopyFrom.busy)return;
    lkCopyFrom.busy=true; const got={}; try{ for(const r of (Array.isArray(o.refs)?o.refs:[]).slice(0,LK_MAX_REFS))if(r&&r.mid)got[r.mid]=await Store.load(FP_MEDIA+r.mid); }finally{ lkCopyFrom.busy=false; } if(at!==curProjectId)return;
    const before=lookSig(), l={id:nid("lk"),name:String(o.name||"룩").slice(0,80),desc:"",avoid:String(o.avoid||""),refs:[],ts:Date.now()};
    lkSetParts(l,(o.parts&&typeof o.parts==="object")?o.parts:lkPartsFromDesc(o.desc));
    if(String(o.en||"").trim()){ l.en=String(o.en); l.enSig=String(o.enSig||""); }   // 영문 고정 문장은 그때의 지문 그대로(원래 '한글 바뀜' 상태도 같이 옮김)
    let miss=0;
    (Array.isArray(o.refs)?o.refs:[]).slice(0,LK_MAX_REFS).forEach(r=>{ const data=r&&r.mid?String(got[r.mid]||""):""; if(!data){ miss++; return; }
      const mid=nid("m"); Store.setItem(FP_MEDIA+mid,data); if(Store.getItem(FP_MEDIA+mid)!==data){ miss++; return; }
      l.refs.push({id:nid("lr"),mid,name:String(r.name||"image"),type:String(r.type||data.slice(5,data.indexOf(";"))),size:r.size||Math.round((data.length-data.indexOf(",")-1)*0.75)}); });
    projectMeta.looks.push(l); if(!projectMeta.lookId)projectMeta.lookId=l.id;
    lookChanged(before); lkView=l.id; renderLookPage(); renderTree(); renderPlanLook();
    toast("‘"+g.title+"’의 ‘"+l.name+"’ 룩을 가져왔어요."+(l.id===projectMeta.lookId?" 이 작품에 적용했어요.":" ‘이 작품에 적용’을 누르면 써요.")+(miss?" (참고 이미지 "+miss+"장은 찾지 못했어요)":""));
  }
  /* --- 색상표: 참고 이미지마다 대표 색 띠 ---
     그림에서 그때그때 뽑는다(js/palette.js). 작품 데이터에는 저장하지 않고, 화면이 열려 있는 동안만 기억한다. */
  const lkPals={};
  async function lkPalOf(mid){ if(lkPals[mid])return lkPals[mid]; const u=await Lazy.real(fpURL(mid)); if(!u||!window.EpiPalette)return null;
    const p=await EpiPalette.read(u); if(p)lkPals[mid]=p; return p; }
  function lkPalHTML(p){ return p?p.colors.map(c=>'<i style="background:'+c.hex+'" title="'+c.hex+'"></i>').join(""):""; }
  async function lkPalPaint(){
    for(const b of document.querySelectorAll("#lk-view [data-lkpal]")){ if(b.firstChild||!b.isConnected)continue;
      const p=await lkPalOf(b.dataset.lkpal); if(p&&b.isConnected)b.innerHTML=lkPalHTML(p); }
  }
  // 참고 이미지를 누르면 크게: 그림 아래에 색상표와 색 코드
  function lkRefZoom(rid,src){
    const l=lkView&&projectMeta.looks.find(x=>x.id===lkView), r=l&&(l.refs||[]).find(x=>x.id===rid), p=r&&lkPals[r.mid];
    openLightbox('<div class="lk-lb"><img src="'+src+'" alt="">'+(p?'<div class="lk-pal">'+p.colors.map(c=>'<span><i style="background:'+c.hex+'"></i>'+c.hex+'</span>').join("")+'</div>':'')+'</div>');
  }
  /* --- 룩 설명 버전 ---
     지금 글은 룩에 그대로(parts·avoid·en), 번호는 l.ver. 다른 버전은 l.vers=[{no,parts,avoid,en,enSig,ts}]에 둔다.
     - Claude가 다시 쓰면 새 버전. 직접 고치면 지금 버전이 바뀌되, 그 버전으로 만든(맡긴) 테스트가 있으면 새 버전으로 남겨 "설명 V02로 만듦"이 늘 맞게 한다.
     - 룩 복사·파일 내보내기에는 지금 버전만 들어간다. */
  function lkHas(l){ return !!(lkPlain(l).length||String(l.avoid||"").trim()); }
  function lkVerSnap(l){ const v={no:l.ver||1,parts:lkParts(l),avoid:l.avoid||"",ts:l.ts||Date.now()}; if(String(l.en||"").trim()){ v.en=l.en; v.enSig=l.enSig||""; } return v; }
  function lkVerNos(l){ return (l.vers||[]).map(v=>v.no).concat([l.ver||1]).sort((a,b)=>a-b); }
  function lkVerName(no){ return "V"+String(no).padStart(2,"0"); }
  function lkVerNew(l){ const no=Math.max(...lkVerNos(l))+1; l.vers=(l.vers||[]).concat([lkVerSnap(l)]); l.ver=no; }
  function lkVerUsed(l){ const no=l.ver||1; return (l.tests||[]).some(t=>t.ver===no)||ctasks.some(t=>["pending","draft","done"].includes(t.status)&&t.kind==="looktest"&&t.lookId===l.id&&t.lookVer===no&&t.projectId===curProjectId); }
  function lkVerGo(no){
    lkFinishEdit();
    const l=lkView&&projectMeta.looks.find(x=>x.id===lkView), v=l&&(l.vers||[]).find(x=>x.no===no); if(!v)return;
    const before=lookSig(), old=lkVerSnap(l);
    l.vers=l.vers.filter(x=>x!==v).concat(lkHas(l)?[old]:[]); l.ver=no;
    lkSetParts(l,v.parts); l.avoid=String(v.avoid||""); if(v.en){ l.en=v.en; l.enSig=v.enSig||""; } else { delete l.en; delete l.enSig; }
    l.ts=Date.now(); if(l.id===projectMeta.lookId)lookChanged(before); else persistLocal();
    renderLookPage(); renderPlanLook();
  }
  // 새로 쓴 영문을 그 한국어로 된 버전에 넣는다(그사이 글을 고쳤으면 버린다)
  function lkPutEn(l,en,sig){ const v=lkFixSig(l)===sig?l:(l.vers||[]).find(x=>lkFixSig(x)===sig); if(v){ v.en=en; v.enSig=sig; } return !!v; }
  // 룩 설명 제목 줄: 버전 고르기 + 다시 쓰기(할 일 목록이 바뀌거나 새 버전이 생기면 이 줄만 다시 그림)
  function lkAiHTML(l){ const has=lkHas(l), cur=l.ver||1;
    return '<span class="lk-vt">룩 설명</span>'+(has||l.vers?lkVerNos(l).map(n=>'<button class="lk-ver'+(n===cur?' on':'')+'" data-lkver="'+n+'">'+lkVerName(n)+'</button>').join(""):'')+'<span class="grow"></span>'+
      (lkDescBusy(l.id)?'<span class="lk-ai-on">✦ 할 일 목록에 담겨 있어요</span>':(l.refs||[]).length?'<button class="fp-btn" data-lkaidesc="1">✦ 참고 이미지로 '+(has?'다시 쓰기':'설명 쓰기')+'</button>':''); }
  function lkAiPaint(){ const l=lkView&&projectMeta.looks.find(x=>x.id===lkView), b=l&&document.querySelector("#lk-view .lk-vh"); if(!b)return; const h=lkAiHTML(l); if(b._h!==h){ b.innerHTML=h; b._h=h; } }
  // 처음엔 앞부분만 짧게, '자세히 보기 · 고치기'를 누르면 항목별 칸
  let lkOpened="";   // 펼쳐 둔 룩 id
  function lkDescHTML(l){ const p=lkParts(l), av=String(l.avoid||"").trim();
    if(lkOpened!==l.id){
      if(!lkHas(l))return '<div class="lk-t-none">'+((l.refs||[]).length?'위의 ‘참고 이미지로 설명 쓰기’를 누르면 Claude가 그림을 보고 써 줘요.':'참고 이미지를 올리면 Claude가 그림을 보고 설명을 써 줄 수 있어요.')+'</div><button class="lk-more" data-lkmore="1">직접 쓰기</button>';
      const dot=t=>/[.!?。]$/.test(t)?t:t+".";
      return '<div class="lk-sum" data-lkmore="1">'+lkPlain(l).map(t=>'<p>'+esc(dot(t))+'</p>').join("")+(av?'<p>피할 것: '+esc(dot(av))+'</p>':'')+'</div><button class="lk-more" data-lkmore="1">⌄ 자세히 보기 · 고치기</button>'; }
    const cell=(id,at,lab,ph,v)=>'<div class="lk-part"><label class="lk-plbl" for="'+id+'">'+lab+'</label><textarea class="lk-in lk-ta xs" id="'+id+'" '+at+' rows="3" placeholder="'+fpA(ph)+'">'+esc(v)+'</textarea></div>';
    return '<button class="lk-more" data-lkmore="0">⌃ 접기</button><div class="lk-parts">'+
      LK_SHOW.filter(x=>x!==LK_ETC||p.etc.trim()).map(x=>cell('lk-p-'+x.k,'data-lkpart="'+x.k+'"',x.ui,x.ph||"",p[x.k])).join("")+
      cell('lk-avoid','','피할 것','예: 만화풍, 과한 채도, 글자, 워터마크',l.avoid||"")+'</div>'; }
  function lkEditorHTML(l){
    const on=l.id===projectMeta.lookId, refs=l.refs||[];
    return '<div class="lk-edit"><div class="fp-vbar"><button class="fp-btn" data-lkback="1">‹ 목록으로</button>'+
      (on?'<span class="lk-state">✓ 이 작품에 적용 중</span><button class="fp-btn" data-lkoff="1">적용 끄기</button>':'<button class="fp-btn main" data-lkapply="1">이 작품에 적용</button>')+
      '<span class="grow"></span><button class="fp-btn" data-lkexport="1" title="이 룩을 파일로 저장(다른 사람과 나누기)">파일로 내보내기</button><button class="fp-btn del" data-lkdel="1">지우기</button></div>'+
      '<div class="lk-split"><div class="lk-body">'+
        '<label class="lk-lbl" for="lk-name">이름</label><input class="lk-in" id="lk-name" value="'+fpA(l.name)+'" autocomplete="off" spellcheck="false" placeholder="예: 비 오는 밤 네온">'+
        '<div class="lk-lbl">참고 이미지 <span>'+refs.length+'/'+LK_MAX_REFS+' · 끌어다 놓아도 돼요</span></div>'+
        '<div class="lk-refs">'+refs.map(r=>{ const u=fpURL(r.mid);
          return '<div class="lk-rcell"><div class="lk-ref" data-lkref="'+r.id+'">'+(u?'<img src="'+u+'" alt="">':'<span class="lk-miss">받는 중…</span>')+
            '<button class="fp-ab del" data-lkrefdel="'+r.id+'" title="이 이미지 빼기">×</button></div><div class="lk-pal" data-lkpal="'+fpA(r.mid)+'">'+lkPalHTML(lkPals[r.mid])+'</div></div>'; }).join("")+
          (refs.length<LK_MAX_REFS?'<button class="lk-add" data-lkadd="1"><b>＋</b>이미지 올리기</button>':'')+'</div>'+
        '<div class="lk-vh">'+lkAiHTML(l)+'</div>'+lkDescHTML(l)+
      '</div><div class="lk-test">'+lkTestHTML(l)+'</div></div></div>';
  }
  /* --- 룩 테스트(편집 화면 오른쪽 반) ---
     컷 하나를 골라 이 룩으로 그려 보고, 그 컷의 지금 그림과 견준다. 왼쪽에서 룩을 고치며 되풀이한다.
     - 데이터: looks[].tests=[{id,no,ver(만들 때의 설명 버전),mid,docId,sceneId,tid(컷),label,prompt,site,ts}]. 그림은 참고 이미지와 같은 epicrew_media.<mid>.
     - 컷 그림(버전)은 바뀌지 않는다. 룩을 복사하거나 파일로 내보낼 때는 테스트 그림을 넣지 않는다.
     - 적용하지 않은 룩도 테스트할 수 있다(lookPromptText에 그 룩을 넘김). */
  const lkTestSel={};   // 룩마다 지금 보는 것: {cut:"docId|sceneId|번째", test:테스트 id 또는 ""}
  function lkTestCuts(){ const out=[];
    scenarios.forEach(d=>(d.scenes||[]).forEach(sc=>((d.cutsByScene||{})[sc.id]||[]).forEach((c,i)=>out.push({d,sc,c,v:d.id+"|"+sc.id+"|"+i,label:scNo(sc.number)+" "+cutNo(c.number||i+1)}))));
    return out; }
  function lkTestOf(x,t){ return !!(t.tid&&x.c.tid===t.tid&&x.sc.id===t.sceneId&&x.d.id===t.docId); }
  function lkTestState(l){
    const cuts=lkTestCuts(), tests=l.tests||[], s=lkTestSel[l.id]||{};
    let test=s.test===""?null:tests.find(t=>t.id===s.test)||(s.cut?null:tests[tests.length-1])||null;
    const cut=(test&&cuts.find(x=>lkTestOf(x,test)))||(!test&&cuts.find(x=>x.v===s.cut))||(test?null:cuts.find(x=>x.d.id===activeId&&tlPic(x.c))||cuts.find(x=>tlPic(x.c))||cuts[0])||null;
    return {cuts,tests,test,cut}; }
  function lkTestBusy(id){ return ctasks.some(t=>["pending","draft","done"].includes(t.status)&&t.kind==="looktest"&&t.lookId===id&&t.projectId===curProjectId); }
  function lkTestVer(t){ return t.ver?' <span>설명 '+lkVerName(t.ver)+'로 만듦</span>':''; }
  function lkTestHTML(l){
    const {cuts,tests,test,cut}=lkTestState(l), cw=cutWord();
    if(!cuts.length&&!tests.length)return '<div class="lk-t-h">룩 테스트</div><div class="lk-t-none">콘티에 '+cw+'이 생기면, '+cw+' 하나를 골라 이 룩으로 그려 볼 수 있어요.</div>';
    const many=scenarios.length>1; let opts="", g=null;
    cuts.forEach(x=>{ if(g!==x.sc){ if(g)opts+='</optgroup>'; g=x.sc; opts+='<optgroup label="'+fpA((many&&epLabel(x.d)?epLabel(x.d)+" ":"")+scNo(x.sc.number)+" "+stripSlug(x.sc.title||""))+'">'; }
      opts+='<option value="'+fpA(x.v)+'"'+(cut===x?' selected':'')+'>'+esc(x.label)+'</option>'; }); if(g)opts+='</optgroup>';
    if(!cut)opts='<option value="" selected>지워진 '+cw+'</option>'+opts;
    const u=test?fpURL(test.mid):"", now=cut?tlPic(cut.c):"";
    let h='<div class="lk-t-h"><label for="lk-t-cut">룩 테스트할 '+cw+'</label><select class="lk-in lk-t-sel" id="lk-t-cut">'+opts+'</select><span class="grow"></span>'+
      (lkTestBusy(l.id)?'<span class="lk-ai-on">✦ 할 일 목록에 담겨 있어요</span>':'<button class="fp-btn main" data-lktest="1"'+(cut?'':' disabled')+'>✦ 이 룩으로 테스트</button>')+'</div>';
    h+='<div class="lk-lbl">'+(test?'테스트 '+test.no+lkTestVer(test):'테스트 그림')+'</div>'+
      (test?'<div class="lk-t-pic" data-lktbig="1">'+(u?'<img src="'+u+'" alt="">':'<span class="lk-miss">받는 중…</span>')+'</div>'
        :'<div class="lk-t-none">아직 이 '+cw+'으로 테스트한 그림이 없어요.<br>‘이 룩으로 테스트’를 누르면 할 일 목록에 담겨요. '+cw+' 그림은 바뀌지 않아요.</div>');
    if(now)h+='<div class="lk-lbl">지금 '+cw+' 그림 <span>'+esc(cut.label)+'</span></div><div class="lk-t-pic" data-lktbig="1">'+now+'</div>';
    if(tests.length)h+='<div class="lk-lbl">지난 테스트</div><div class="lk-t-list">'+tests.slice().reverse().map(t=>{ const x=fpURL(t.mid);
      return '<div class="lk-t-item'+(t===test?' on':'')+'" data-lktpick="'+fpA(t.id)+'"><div class="lk-t-th">'+(x?'<img src="'+x+'" alt="">':'')+'<button class="fp-ab del" data-lktdel="'+fpA(t.id)+'" title="이 테스트 지우기">×</button></div>테스트 '+t.no+(cut&&lkTestOf(cut,t)?'':' <span>'+esc(t.label||"")+'</span>')+lkTestVer(t)+'</div>'; }).join("")+'</div>';
    return h;
  }
  function lkTestPaint(force){ const l=lkView&&projectMeta.looks.find(x=>x.id===lkView), b=l&&document.querySelector("#lk-view .lk-test"); if(!b)return;
    if(!force&&document.activeElement&&document.activeElement.id==="lk-t-cut")return;   // 컷 고르는 목록이 열려 있을 때 할 일이 갱신돼도 닫히지 않게
    const h=lkTestHTML(l); if(b._h!==h){ b.innerHTML=h; b._h=h; } }
  // 테스트 맡기기: 결과 {"img","prompt","site"(,"en")}
  async function delegateLookTest(id){
    const l=(projectMeta.looks||[]).find(x=>x.id===id); if(!l)return;
    lkFinishEdit();
    const {cut}=lkTestState(l); if(!cut)return;
    const {d,sc,c}=cut, cw=cutWord(), ko=lkFixedKo(l);
    if(!ko&&!String(l.en||"").trim()&&!String(l.desc||"").trim()){ toast("룩 설명을 먼저 채워 주세요. 참고 이미지를 올리면 Claude가 써 줄 수도 있어요.",true); return; }
    if(!cutGenText(c,"image")){ toast("이 "+cw+"의 설명이 비어 있어요. 콘티에서 먼저 채워 주세요.",true); return; }
    if(!(await ctNeedCloud()))return;
    if(lkTestBusy(id)){ openTodo(); toast("이 룩 테스트는 이미 할 일 목록에 있어요."); return; }
    if(!c.tid)c.tid=nid("c");
    saveActiveFromUI(); persistLocal();
    const refs=[]; for(const r of (l.refs||[]).slice(0,LK_AI_REFS)){ try{ const x=await lkSmall(r.mid); if(x)refs.push(x); }catch(_){} }
    const newEn=!!ko&&(!String(l.en||"").trim()||lkEnStale(l)), ip=String(c.imgPrompt||"").trim();
    const asIs=ip&&!newEn&&l.id===projectMeta.lookId&&!imgPromptStale(c);   // 실제 컷 그림을 맡길 때와 똑같은 프롬프트로 볼 수 있는 경우
    const look=newEn?Object.assign({},l,{en:"",enSig:""}):l;   // 한글이 바뀌었으면 옛 영문은 보내지 않는다
    await ctAdd({kind:"looktest",lookId:l.id,lookName:l.name||"룩",lookVer:l.ver||1,fixSig:lkFixSig(l),newEn,lookRefs:refs.length?refs:undefined,docId:d.id,sceneId:sc.id,cutTid:c.tid,cutLabel:cut.label,
      projectId:curProjectId,projectTitle:(projectTitle||"").trim()||"(제목 없음)",title:((projectTitle||"").trim()||"작품")+" · 룩 ‘"+(l.name||"룩")+"’ 테스트 "+cut.label,
      guide:"룩이 뜻대로 나오는지 보는 테스트 그림 1장을 만든다(Higgsfield 등 그림 생성). 결과는 룩 가이드에만 남고 "+cw+" 그림·프롬프트는 바뀌지 않는다. 작품 데이터는 직접 고치지 않는다.\n"+
        (newEn?"1) 이 룩의 '항상 같게' 한국어가 바뀌어 영문 고정 문장을 새로 쓴다. "+LK_EN_RULE+". 이 문장을 결과의 en에 넣고, 아래 프롬프트 끝에도 글자 그대로 붙인다.\n":"")+
        (asIs?"프롬프트는 입력의 [영어 프롬프트]를 고치지 않고 그대로 쓴다.\n"
          :(ip?"[영어 프롬프트]의 인물·행동·구도는 그대로 두고, 색감·렌즈 부분만 입력의 [룩 가이드]에 맞게 다시 쓴다.\n":"아래 지침대로 영어 그림 프롬프트를 쓴다.\n"+IMGPROMPT_SYS+"\n"))+
        "프롬프트 끝에는 룩의 영문 고정 문장을 글자 그대로 붙인다. 룩을 보는 테스트이므로 색·밝기를 나중에 따로 보정하지 않는다.\n"+
        "인물·장소 시트 그림이 작품에 있으면 그림 모델에 참고로 넣는다. 룩 참고 이미지(lookRefs)와 지금 "+cw+" 그림은 그림 모델에 넣지 않는다(예전 색이 섞여 테스트가 안 됨). 룩 참고 이미지는 만든 그림이 룩과 닮았는지 눈으로 견줄 때만 본다.\n"+
        "그림은 [화면비]에 맞추고, 긴 변 1600px 이하 JPEG data URL로 넣는다. 사용자의 memo가 있으면 그것을 우선한다.",
      prompt:"["+cw+"] "+cut.label+"\n"+cutInfoText(c)+(ip?"\n\n[영어 프롬프트]\n"+ip:"")+"\n\n장면: "+sc.title+sceneRefBlock(sc,look),
      output:"JSON 객체 {\"img\": \"data:image/jpeg;base64,…\", \"prompt\": \"실제로 쓴 영어 프롬프트 전체\", \"site\": \"만든 곳·모델\""+(newEn?", \"en\": \"새 영문 고정 문장\"":"")+"}"},
      "할 일 목록에 담았어요. ‘전달하기’를 누르면 Claude가 이 룩으로 테스트 그림을 만들어 줘요.");
    lkTestPaint(true);
  }
  function applyLookTestTask(t){
    const r=t.result||{}, img=String(r.img||""), en=lkClean(r.en); if(!/^data:image\//.test(img))throw new Error("Claude가 보낸 그림이 없어요.");
    const cur=t.projectId===curProjectId, pd=cur?null:readProjectData(t.projectId), meta=cur?projectMeta:pd&&pd.projectMeta;
    if(!meta)throw new Error("작품을 찾을 수 없어요.");
    if(cur&&lkView===t.lookId)lkFlush();
    const l=(meta.looks||[]).find(x=>x.id===t.lookId); if(!l)throw new Error("그 룩을 찾을 수 없어요(지워졌을 수 있어요).");
    const mid=nid("m"); Store.setItem(FP_MEDIA+mid,img); if(Store.getItem(FP_MEDIA+mid)!==img){ Store.removeItem(FP_MEDIA+mid); throw new Error("저장 공간이 부족해서 테스트 그림을 저장하지 못했어요."); }
    const before=cur?lookSig():"", no=(l.tests||[]).reduce((m,x)=>Math.max(m,x.no||0),0)+1;
    const x={id:nid("lt"),no,ver:t.lookVer||undefined,mid,docId:t.docId,sceneId:t.sceneId,tid:t.cutTid,label:t.cutLabel||"",prompt:String(r.prompt||""),site:String(r.site||""),ts:Date.now()};
    (l.tests=l.tests||[]).push(x);
    if(en&&t.newEn)lkPutEn(l,en,t.fixSig);
    if(cur){ lkTestSel[l.id]={test:x.id}; if(l.id===projectMeta.lookId)lookChanged(before); else persistLocal();
      if(lkView===l.id&&$("#lookpage").classList.contains("show"))lkTestPaint(true); }
    else Store.setItem(PDATA_PREFIX+t.projectId, JSON.stringify(pd));
    return "룩 ‘"+(t.lookName||"룩")+"’ 테스트 "+no;
  }
  async function lkTestDel(tid){
    const l=lkView&&projectMeta.looks.find(x=>x.id===lkView), t=l&&(l.tests||[]).find(x=>x.id===tid); if(!t)return;
    if(!(await confirmDialog("테스트 "+t.no+" 그림을 지울까요?\n되살릴 수 없어요.","지우기")))return;
    l.tests=l.tests.filter(x=>x!==t); if((lkTestSel[l.id]||{}).test===tid)delete lkTestSel[l.id];
    persistLocal(); fpSweep([{kind:"look",data:{look:{tests:[t]}}}]); lkTestPaint(true);
  }
  // 이름·설명 입력은 바로 저장(잠깐 쉬면 저장, 나갈 때도 저장)
  function lkFlush(){
    if(lkTimer){ clearTimeout(lkTimer); lkTimer=0; }
    const l=lkView&&projectMeta.looks.find(x=>x.id===lkView); if(!l)return;
    const n=$("#lk-name"), av=$("#lk-avoid"); let ch=false, txt=false;
    if(n){ const v=n.value.replace(/\s+/g," ").trim()||"룩"; if(v!==l.name){ l.name=v; ch=true; } }
    const p=lkParts(l); document.querySelectorAll("#lk-view [data-lkpart]").forEach(t=>{ if(t.value!==p[t.dataset.lkpart]){ p[t.dataset.lkpart]=t.value; txt=true; } });
    if(av&&av.value!==(l.avoid||""))txt=true;
    if(txt){ if(lkVerUsed(l))lkVerNew(l); lkSetParts(l,p); if(av)l.avoid=av.value; ch=true; lkAiPaint(); }
    if(ch){ l.ts=Date.now(); lookSync(); persistLocal(); renderTree(); }
  }
  function lkFinishEdit(){ lkFlush(); const b=lkBefore; lkBefore=lookSig(); if(b!=null&&lkView===projectMeta.lookId)lookChanged(b); }
  function lkNew(){
    const before=lookSig(), n=projectMeta.looks.length;
    const l={id:nid("lk"),name:n?"새 룩 "+(n+1):"기본 룩",desc:"",parts:lkParts(null),avoid:"",refs:[],ts:Date.now()};
    projectMeta.looks.push(l);
    if(!projectMeta.lookId)projectMeta.lookId=l.id;   // 첫 룩은 바로 적용
    lookChanged(before); lkView=l.id; renderLookPage(); renderTree();
    setTimeout(()=>{ const d=$("#lk-name"); if(d)d.select(); },30);
  }
  function lkApply(id){ const before=lookSig(); lkFlush(); projectMeta.lookId=id||""; const more=lookChanged(before,true); renderLookPage(); renderPlanLook(); renderTree();
    toast((id?"이 룩을 작품에 적용했어요.":"룩 적용을 껐어요.")+(more?" "+more:(id?" 앞으로 만드는 프롬프트·그림에 들어가요.":""))); }
  async function lkAddRefs(files){
    const l=lkView&&projectMeta.looks.find(x=>x.id===lkView); if(!l)return;
    files=[...(files||[])].filter(f=>f&&/^image\//.test(f.type||fpType(f)));
    if(!files.length){ toast("이미지 파일만 올릴 수 있어요.",true); return; }
    lkFlush(); const before=lookSig(); let added=0;
    showBusy("참고 이미지 올리는 중…");
    try{
      for(const f of files){
        if((l.refs||[]).length>=LK_MAX_REFS){ toast("참고 이미지는 "+LK_MAX_REFS+"장까지예요.",true); break; }
        if(f.size>FP_MAX){ toast("‘"+f.name+"’은 50MB보다 커서 올리지 않았어요.",true); continue; }
        try{ const type=f.type||fpType(f), data=await tlReadData(f.type?f:new Blob([f],{type})), mid=nid("m");
          Store.setItem(FP_MEDIA+mid,data);
          if(Store.getItem(FP_MEDIA+mid)!==data){ toast("저장 공간이 부족해서 ‘"+f.name+"’을 저장하지 못했어요.",true); continue; }
          l.refs.push({id:nid("lr"),mid,name:f.name||"image",type,size:f.size}); added++;
        }catch(e){ console.warn(e); toast("‘"+f.name+"’을 올리지 못했어요.",true); }
      }
    } finally { hideBusy(); }
    if(added){ l.ts=Date.now(); renderLookPage(); if(l.id===projectMeta.lookId)lookChanged(before); else persistLocal(); renderPlanLook(); }
  }
  function lkRefDel(rid){
    const l=lkView&&projectMeta.looks.find(x=>x.id===lkView); if(!l)return;
    lkFlush(); const before=lookSig(), r=l.refs.find(x=>x.id===rid); if(!r)return;
    l.refs=l.refs.filter(x=>x.id!==rid); l.ts=Date.now();
    // 다른 곳에서 안 쓰면 이미지 내용도 지운다(룩 이미지는 하나씩 빼는 것이라 휴지통을 거치지 않음)
    persistLocal(); fpSweep([{kind:"look",data:{look:{refs:[r]}}}]);
    renderLookPage(); renderPlanLook(); if(l.id===projectMeta.lookId)lookChanged(before);
  }
  async function lkDelete(id){
    const l=projectMeta.looks.find(x=>x.id===id); if(!l)return;
    lkFlush();
    const on=id===projectMeta.lookId;
    if(!(await confirmDialog("‘"+(l.name||"룩")+"’을 지울까요?"+(on?"\n지금 작품에 적용 중인 룩이라, 지우면 룩 없이 그림을 만들어요.":"")+"\n휴지통에서 되살릴 수 있어요.","지우기")))return;
    const before=lookSig(), pos=projectMeta.looks.indexOf(l);
    trash.unshift({tid:nid("t"),kind:"look",label:l.name||"룩",ts:Date.now(),from:"룩 가이드",pos,data:{look:l,on}});
    projectMeta.looks=projectMeta.looks.filter(x=>x.id!==id); if(on)projectMeta.lookId="";
    lkView=null; lookChanged(before); renderLookPage(); renderTree(); renderPlanLook();
    toast("휴지통으로 옮겼어요. 휴지통에서 복원할 수 있어요.");
  }
  function lkRestore(t){
    const l=t.data&&t.data.look; if(!l)return;
    if(projectMeta.looks.some(x=>x.id===l.id))l.id=nid("lk");
    const before=lookSig();
    putBack(projectMeta.looks,l,t.pos);
    if(t.data.on&&!projectMeta.lookId)projectMeta.lookId=l.id;
    lookChanged(before);
    if($("#lookpage").classList.contains("show"))renderLookPage(); renderPlanLook();
  }
  function lkTrashBody(t){
    const l=(t.data&&t.data.look)||{}, r=(l.refs||[])[0], u=r?fpURL(r.mid):"";
    return { pic:'<div class="tp-thumb'+(u?'" data-tplight="1"':' empty"')+'>'+(u?'<img src="'+u+'" alt="">':'<span>룩</span>')+'</div>',
      main:tpPath([(projectTitle||"").trim()||"이 작품","룩 가이드"])+'<div class="tp-desc">'+esc(l.name||"룩")+'</div>'+
        '<div class="tp-meta">'+esc(String(l.desc||"").trim().slice(0,120)||"설명 없음")+(String(l.avoid||"").trim()?' · 피할 것: '+esc(String(l.avoid).trim().slice(0,60)):'')+((l.refs||[]).length?' · 참고 이미지 '+l.refs.length+'장':'')+'</div>' };
  }
  // 파일로 내보내기·가져오기: {kind:"epicrew-look",version:1,name,desc,parts:{light,camera,color,texture,people,tone,dof,etc},avoid,en(영문 고정 문장),refs:[{name,type,data}]} (parts 없는 옛 파일은 desc를 '그 밖에'로)  (avoid가 없는 옛 파일도 그대로 읽힘)
  async function lkExport(id){
    const l=projectMeta.looks.find(x=>x.id===id); if(!l)return; lkFlush();
    const obj={kind:"epicrew-look",version:1,app:"EPICREW",name:l.name,desc:l.desc,parts:lkParts(l),avoid:l.avoid||"",en:String(l.en||""),
      refs:(await Promise.all((l.refs||[]).map(async r=>({name:r.name,type:r.type,data:await Store.load(FP_MEDIA+r.mid)||""})))).filter(r=>r.data)};
    const blob=new Blob([JSON.stringify(obj)],{type:"application/json"}), a=document.createElement("a");
    const d=new Date(), ymd=d.getFullYear()+String(d.getMonth()+1).padStart(2,"0")+String(d.getDate()).padStart(2,"0");
    a.href=URL.createObjectURL(blob); a.download="epicrew-look-"+ymd+".json"; document.body.appendChild(a); a.click();
    setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000);
    toast("룩을 파일로 저장했어요. 룩 가이드의 ‘파일에서 가져오기’로 넣을 수 있어요.");
  }
  async function lkImport(file){
    let o=null; try{ o=JSON.parse(await file.text()); }catch(_){}
    if(!o||o.kind!=="epicrew-look"){ toast("EPICREW 룩 파일이 아니에요.",true); return; }
    const before=lookSig(), l={id:nid("lk"),name:String(o.name||"가져온 룩").slice(0,80),desc:"",avoid:String(o.avoid||""),refs:[],ts:Date.now()};
    lkSetParts(l,(o.parts&&typeof o.parts==="object")?o.parts:{etc:String(o.desc||"")});
    if(String(o.en||"").trim()){ l.en=String(o.en); l.enSig=lkFixSig(l); }
    (Array.isArray(o.refs)?o.refs:[]).slice(0,LK_MAX_REFS).forEach(r=>{ const data=String((r&&r.data)||""); if(!/^data:image\//.test(data))return;
      const mid=nid("m"); Store.setItem(FP_MEDIA+mid,data); if(Store.getItem(FP_MEDIA+mid)!==data)return;
      l.refs.push({id:nid("lr"),mid,name:String(r.name||"image"),type:data.slice(5,data.indexOf(";")),size:Math.round((data.length-data.indexOf(",")-1)*0.75)}); });
    projectMeta.looks.push(l); if(!projectMeta.lookId)projectMeta.lookId=l.id;
    lookChanged(before); lkView=l.id; renderLookPage(); renderTree(); renderPlanLook();
    toast("‘"+l.name+"’ 룩을 가져왔어요."+(l.id===projectMeta.lookId?" 작품에 적용했어요.":" ‘이 작품에 적용’을 누르면 써요."));
  }
  // 대시보드의 '룩 가이드' 칸: 적용 중인 룩 요약 + 누르면 룩 가이드로
  function renderPlanLook(){
    const el=$("#pp-look"); if(!el)return;
    const l=curLook(), n=(projectMeta.looks||[]).length;
    if(!l){ el.innerHTML='<div class="pp-look-card"><span class="pp-look-th">'+LK_ICON+'</span><span class="pp-look-t"><b>'+(n?'적용한 룩이 없어요':'아직 룩이 없어요')+'</b><span>'+(n?'룩 가이드에서 룩 하나를 골라 적용해 주세요':'룩 가이드에서 작품의 색감·조명·질감을 정해 두세요')+'</span></span></div>'; return; }
    const d=lkPlain(l).join(" ");
    el.innerHTML='<div class="pp-look-card"><span class="pp-look-th">'+lkThumb(l)+'</span><span class="pp-look-t"><b>'+esc(l.name||"룩")+'</b><span>'+(d?esc(d):'설명 없음')+'</span></span></div>';
  }
  /* --- 이벤트 --- */
  (function(){
    const page=$("#lookpage"), v=$("#lk-view"), fi=$("#lk-file"), imp=$("#lk-impfile"); if(!page||!v)return;
    imp.addEventListener("change",()=>{ const f=imp.files&&imp.files[0]; imp.value=""; if(f)lkImport(f); });
    fi.addEventListener("change",()=>{ const l=[...(fi.files||[])]; fi.value=""; lkAddRefs(l); });
    v.addEventListener("input",e=>{ if(!e.target.closest("#lk-name,[data-lkpart],#lk-avoid"))return; if(lkTimer)clearTimeout(lkTimer); lkTimer=setTimeout(lkFlush,600); });
    v.addEventListener("change",e=>{ if(e.target.id!=="lk-t-cut"||!lkView)return; const l=projectMeta.looks.find(x=>x.id===lkView), x=lkTestCuts().find(y=>y.v===e.target.value); if(!l||!x)return;
      const last=(l.tests||[]).filter(t=>lkTestOf(x,t)).pop(); lkTestSel[l.id]={cut:x.v,test:last?last.id:""}; lkTestPaint(true); });
    v.addEventListener("focusout",e=>{ if(e.target.closest("#lk-name,[data-lkpart],#lk-avoid"))lkFinishEdit(); });
    v.addEventListener("click",e=>{
      if(e.target.closest("[data-lknew]")){ lkNew(); return; }
      if(e.target.closest("[data-lkfile]")){ pickFiles(imp); return; }
      const cp=e.target.closest("[data-lkcopy]"); if(cp){ lkCopyFrom(cp.dataset.lkcopy,cp.dataset.lkcopyid); return; }
      const op=e.target.closest("[data-lkopen]"); if(op){ lkView=op.dataset.lkopen; lkOpened=""; renderLookPage(); return; }
      if(e.target.closest("[data-lkback]")){ lkFinishEdit(); lkView=null; renderLookPage(); return; }
      if(e.target.closest("[data-lkapply]")){ lkApply(lkView); return; }
      if(e.target.closest("[data-lkoff]")){ lkApply(""); return; }
      if(e.target.closest("[data-lkexport]")){ lkExport(lkView); return; }
      if(e.target.closest("[data-lkdel]")){ lkDelete(lkView); return; }
      if(e.target.closest("[data-lkadd]")){ pickFiles(fi); return; }
      if(e.target.closest("[data-lkaidesc]")){ delegateLookDesc(lkView); return; }
      const vb=e.target.closest("[data-lkver]"); if(vb){ lkVerGo(+vb.dataset.lkver); return; }
      const mo=e.target.closest("[data-lkmore]"); if(mo){ lkFinishEdit(); lkOpened=mo.dataset.lkmore==="1"?lkView:""; renderLookPage(); return; }
      if(e.target.closest("[data-lktest]")){ delegateLookTest(lkView); return; }
      const td=e.target.closest("[data-lktdel]"); if(td){ lkTestDel(td.dataset.lktdel); return; }
      const tp=e.target.closest("[data-lktpick]"); if(tp){ lkTestSel[lkView]={test:tp.dataset.lktpick}; lkTestPaint(true); return; }
      const tb=e.target.closest("[data-lktbig]"); if(tb){ const im=tb.querySelector("img,svg"); if(im)openLightbox(im.tagName==="IMG"?'<img alt="" src="'+im.src+'" style="max-width:100%;max-height:100%;display:block;margin:auto">':tb.innerHTML); return; }
      const rd=e.target.closest("[data-lkrefdel]"); if(rd){ e.stopPropagation(); lkRefDel(rd.dataset.lkrefdel); return; }
      const rf=e.target.closest("[data-lkref]"); if(rf){ const im=rf.querySelector("img"); if(im)lkRefZoom(rf.dataset.lkref,im.src); return; }
    });
    const isFiles=e=>{ const t=e.dataTransfer&&e.dataTransfer.types; return !!(t&&[...t].includes("Files")); };
    page.addEventListener("dragover",e=>{ if(!isFiles(e)||!lkView)return; e.preventDefault(); e.dataTransfer.dropEffect="copy"; page.classList.add("fp-drop"); });
    page.addEventListener("dragleave",e=>{ if(!page.contains(e.relatedTarget))page.classList.remove("fp-drop"); });
    page.addEventListener("drop",e=>{ if(!isFiles(e))return; e.preventDefault(); page.classList.remove("fp-drop");
      if(!lkView){ toast("룩을 먼저 열고 이미지를 놓아 주세요.",true); return; }
      lkAddRefs([...(e.dataTransfer.files||[])]); });
  })();
  /* ===== 새로고침해도 보던 화면 그대로 =====
     떠나기 직전 지금 화면(작품·화·페이지·장면)을 이 탭의 sessionStorage에 적어 두고, 다시 열리면 그 화면으로 돌아간다. */
  let mpRestore=null;   // 기획·장면 정리·영상 생성은 이 아래에서 준비되는 코드를 쓰므로, 맨 끝에서 다시 연다
  (function(){
    const RK=(window.EPI_TRIAL&&EPI_TRIAL.routeKey)||"epicrew.route.v1";
    const shown=sel=>{ const e=$(sel); return !!(e&&e.classList.contains("show")); };
    function snapRoute(){
      try{
        const r={p:curProjectId, doc:activeId, sel:selectedSceneId, at:atScene};
        if($("#index")&&!$("#index").classList.contains("hidden")) r.pg="home";
        else if(shown("#castpage")){ r.pg="cast"; r.v=castView; if(castView==="assets"&&aeCur)r.ae={k:aeCur.kind,id:aeCur.id}; }
        else if(shown("#locpage")){ r.pg="loc"; r.v=locView; }
        else if(shown("#trashpage")) r.pg="trash";
        else if(shown("#filepage")){ r.pg="files"; r.f=fpFolder; }
        else if(shown("#lookpage")){ r.pg="looks"; r.l=lkView; }
        else if(shown("#sw")){ r.pg="sw"; r.sc=swSceneId; }
        else if(shown("#planpage")) r.pg="plan";
        else r.pg="ws";
        if(r.pg==="ws"&&mpView){ r.pg="mp"; r.v=mpView; r.sc=vdScene; }
        if(dashOn)r.dash=1;
        if(tlFullOn&&r.pg==="sw")r.tlf=1;   // 타임라인 전체 보기
        sessionStorage.setItem(RK,JSON.stringify(r));
      }catch(_){}
    }
    window.addEventListener("pagehide",snapRoute);
    window.addEventListener("beforeunload",snapRoute);
    let r=null; try{ r=JSON.parse(sessionStorage.getItem(RK)||"null"); }catch(_){}
    if(!r||!r.pg||r.pg==="home")return;
    try{
      if(r.p&&r.p!==curProjectId){ const idx=loadIdx(); if(!idx||!idx.items.some(x=>x.id===r.p))return; switchProject(r.p); }
      if(r.pg==="plan"){ if(innerWidth<=900){ openPlanPage(); return; } r.dash=1; }
      enterWorkspace(); bootDoc={p:r.p,id:r.doc}; atScene=r.at||{};
      if(r.doc&&r.doc!==activeId&&scenarios.some(s=>s.id===r.doc))switchScenario(r.doc);
      const a=active();
      if(r.sel&&a&&a.scenes.some(x=>x.id===r.sel)&&selectedSceneId!==r.sel)selectScene(r.sel);
      if(r.pg==="cast"){ if(r.v==="assets"&&r.ae&&assetFind(r.ae.k,r.ae.id))aeOpen(r.ae.k,r.ae.id); else openCastPage(["assets","casting","board","relations"].includes(r.v)?r.v:"casting"); }
      else if(r.pg==="loc")openLocPage(["gen","board"].includes(r.v)?r.v:"gen");
      else if(r.pg==="trash")openTrashPage();
      else if(r.pg==="looks")openLookPage(r.l);
      else if(r.pg==="files"){ openFilePage(); if(r.f&&projectFiles.folders.some(x=>x.id===r.f)){ fpFolder=r.f; renderFilePage(); } }
      else if(r.pg==="sw"&&r.sc&&a&&a.scenes.some(x=>x.id===r.sc))mpRestore=()=>openSceneWorkspace(r.sc);   // 아래쪽 코드까지 다 준비된 뒤에
      else if(r.pg==="mp"&&["plan","video","board","idea"].includes(r.v))mpRestore=()=>{ vdScene=r.sc||null; openMp(r.v); };
      if(r.dash)dashShow(true);
      updateAiCtx();
    }catch(e){ console.warn("[route] 화면 복원 실패",e); try{goIndex();}catch(_){} }
  })();
  /* ===== 하단 타임라인 (스토리 릴 미리보기) =====
     장면·컷 카드를 아래 타임라인에 끌어다 놓으면 순서대로 이어 붙고, ▶ 재생으로 컷 그림을 각 컷 길이만큼 차례로 보여 준다.
     - 이야기(시나리오·에피소드)마다 따로: doc.timeline = [{id, sid, tid?}]
       · sid만 있으면 '장면' 클립: 그 장면의 지금 컷을 전부 순서대로(컷을 다시 만들어도 따라감)
       · tid가 있으면 '컷' 클립: 그 컷 하나(컷에 tid를 붙여 찾음. 컷이 지워지면 클립도 빠짐)
     - 그림: 이미지 → 스토리보드 순으로 가장 최근 버전. 그림 없는 컷은 컷 설명 글. 대사는 자막으로.
     - 길이: 컷의 듀레이션(초). 비어 있으면 3초. 컷 없는 장면은 장면 요약을 4초.
     - 화면 상태(펼침·높이·확대)는 이 브라우저에만: epicrew_tl_ui
     - 자동 맞춤(doc.tlAuto): 켜 두면 스토리보드의 장면·컷 순서대로 클립을 늘 다시 정렬하고,
       컷 순서·길이·그림·추가·삭제를 바로(약 0.4초 안에) 반영한다. 사용자가 고른 클립(어떤 장면·컷을 올렸는지)은 그대로 둔다.
       · 장면을 모두 올려 둔 상태라면 새로 생긴 장면도 자동으로 끼운다(doc.tlSeen = 지난번에 본 장면 id 목록).
       · 타임라인에서 클립을 직접 끌어 순서를 바꾸면 자동 맞춤은 꺼진다.
     - 컷 길이 연동: 타임라인에서 컷 오른쪽 끝을 끌면 그 컷의 duration(초, 정수)이 바뀐다(자동 맞춤과 상관없이).
       스토리보드 카드·컷 목록에서 길이를 바꾸면 타임라인도 바로 따라 바뀐다. 뒤 컷은 밀리지만 소리는 놓은 시간 그대로.
     - 줄 이름표: 컷 그림 줄 = V1, 소리 줄 = A1, A2 … (다빈치 리졸브·프리미어처럼). 소리는 끌어서 줄을 옮길 수 있다.
     - 소리(노래·대사): doc.tlAudio = [{id, mid, name, start, dur, lane}] (start·dur는 초, lane 0=A1).
       · 컷 줄 아래 소리 줄에 놓인다. 위치는 시간(초)으로 저장하므로 컷 클립이 다시 배치돼도(자동 맞춤) 소리는 놓은 자리 그대로.
       · 파일 내용은 작품 데이터와 따로 Store 키 "epicrew_media.<mid>"에 data:audio/… 로 저장
         (작품을 저장할 때마다 큰 파일을 다시 쓰지 않게). 백업에 함께 들어가고, 클라우드는 그림처럼 Storage 파일로 떼어 올린다.
       · 재생하면 그 시각에 걸린 소리를 함께 틀고, 재생 위치를 옮기면 소리도 따라간다. 컷보다 소리가 길면 소리 끝까지 재생.
     - 전체 보기(body.tl-full, tlFullOn): 같은 #tl을 창 가득 다른 배치로 보여 준다(코드·데이터는 하나).
       가운데 큰 재생 화면(.tl-mon을 #tl 바로 아래로 옮김) · 아래 넓은 타임라인 · 왼쪽 컷 목록(#tl-list, 펼치기/닫기).
       할 일 목록(AI) 패널은 가려 두고, 화면 캡처(Alt+C)만 그대로 쓴다. Esc나 '전체 보기 닫기'로 나온다.
       새로고침해도 유지(epicrew.route.v1의 tlf). 높이·목록 펼침은 epicrew_tl_ui의 fh·fl. */
  var TL_PPS_MIN=1, TL_PPS_MAX=200, TL_UI_KEY="epicrew_tl_ui", TL_DEF_DUR=CUT_DEF_DUR, TL_SCENE_DUR=4, TL_MEDIA_PREFIX="epicrew_media.", TL_SND_MAX=50*1024*1024;
  var tlUI=null, tlT=0, tlPlaying=false, tlRaf=0, tlLast=0, tlSel=null, tlSegs=[], tlTotal=0, tlRenderRaf=0, tlDrag=null, tlCurSeg=-1;
  var tlEnd=0, tlSndSel=null, tlSndMove=null, tlAud={}, tlMediaURL={}, tlFullOn=false, tlListLast="", tlG=null, tlHeadsLast="";
  const TL_LW_MIN=150, TL_LW_MAX=600;   // 전체 보기 왼쪽 컷 목록 폭(오른쪽 가장자리를 끌어 바꿈)
  // 처음 높이 = 끌어서 줄일 수 있는 가장 낮은 높이(TL_H_MIN). 끌어서 바꾸면 그 높이를 기억한다.
  // 예전 기본 높이(290)로 저장된 화면은 한 번만 최소 높이로 돌린다(hv 표시). 그림 줄 높이도 낮은 칸에 맞게 자동으로.
  function tlLoadUI(){ if(tlUI)return tlUI; let u=null; try{ u=JSON.parse(Store.getItem(TL_UI_KEY)||"null"); }catch(_){}
    if(u&&u.hv!==TL_H_VER){ u.h=TL_H_MIN; u.vh=0; }
    tlUI={open:!!(u&&u.open),hv:TL_H_VER,h:(u&&u.h>=TL_H_MIN)?u.h:TL_H_MIN,pps:(u&&u.pps>=TL_PPS_MIN&&u.pps<=TL_PPS_MAX)?+u.pps:22,fh:(u&&u.fh>=200)?u.fh:0,fl:!(u&&u.fl===false),
      vh:(u&&u.vh>=40)?u.vh:0, ah:(u&&Array.isArray(u.ah))?u.ah.map(v=>(+v>=18?+v:0)):[],
      fvh:(u&&u.fvh>=40)?u.fvh:0, fah:(u&&Array.isArray(u.fah))?u.fah.map(v=>(+v>=18?+v:0)):[], mz:(u&&u.mz>=0.25&&u.mz<=3)?+u.mz:1, lw:(u&&u.lw>=TL_LW_MIN&&u.lw<=TL_LW_MAX)?+u.lw:230}; return tlUI; }
  /* 줄 높이(이 브라우저 화면 설정): V1 = vh(0이면 남는 높이를 채움), 소리 줄 A1… = ah[줄](0이면 24px). 줄 이름표 아래 가장자리를 끌어 바꾼다.
     tlGeo(n) → {top: V1 위치, vh, ah[], aTop[](소리 줄 위치, 스크롤 영역 기준), total: 전체 높이} */
  var TL_TOP=52, TL_AGAP=3, TL_VGAP=10, TL_ADEF=24;
  // 보통 화면(vh·ah)과 전체 보기(fvh·fah)는 줄 높이를 따로 기억한다
  function tlHK(){ return tlFullOn?{v:"fvh",a:"fah"}:{v:"vh",a:"ah"}; }
  function tlGeo(n){
    const u=tlLoadUI(), k=tlHK(), uv=u[k.v], ua=u[k.a], sc=$("#tl-scroll"), ch=sc?sc.clientHeight:200;
    const ah=[]; for(let l=0;l<n;l++)ah.push((ua[l]>=18)?ua[l]:TL_ADEF);
    const aTot=ah.reduce((t,h)=>t+h,0)+TL_AGAP*Math.max(0,n-1);
    const vh=uv>=40?uv:Math.max(40,ch-TL_TOP-TL_VGAP-aTot-6);
    const aTop=[]; let y=TL_TOP+vh+TL_VGAP; ah.forEach(h=>{ aTop.push(y); y+=h+TL_AGAP; });
    return {top:TL_TOP,vh,ah,aTop,total:y-TL_AGAP+6};
  }
  // 소리 줄 번호: 화면 y(clientY) → 0, 1, 2 … (줄 사이 틈은 가까운 쪽)
  function tlLaneAtY(clientY){
    const g=tlG, box=$("#tl-snd"); if(!g||!box||!g.ah.length)return 0; const y=clientY-box.getBoundingClientRect().top+g.aTop[0];
    for(let l=0;l<g.ah.length;l++)if(y<g.aTop[l]+g.ah[l]+TL_AGAP/2)return l;
    return g.ah.length-1;
  }
  /* 소리 줄 음소거·볼륨(작품 데이터, 이야기마다): doc.tlMix = [{mute, vol(0~1)}] (줄 번호 순, 없으면 켜짐·100%) */
  function tlMix(l){ const a=tlDoc(); const m=a&&Array.isArray(a.tlMix)?a.tlMix[l]:null; return {mute:!!(m&&m.mute),vol:(m&&m.vol!=null&&isFinite(+m.vol))?Math.max(0,Math.min(1,+m.vol)):1}; }
  function tlMixSet(l,ch){ const a=tlDoc(); if(!a)return; if(!Array.isArray(a.tlMix))a.tlMix=[]; while(a.tlMix.length<=l)a.tlMix.push({mute:false,vol:1});
    a.tlMix[l]=Object.assign({},tlMix(l),ch); tlSndVol(); }
  function tlSndVol(){ const a=tlDoc(); if(!a)return; a.tlAudio.forEach(x=>{ const el=tlAud[x.id]; if(!el)return; const m=tlMix(x.lane|0); el.volume=m.mute?0:m.vol; }); }
  function tlOpen(){ return tlFullOn||tlLoadUI().open; }   // 전체 보기에서는 늘 펼친 상태
  function tlListW(){ return Math.max(TL_LW_MIN,Math.min(TL_LW_MAX,window.innerWidth-480,tlLoadUI().lw)); }
  function tlFullH(){ const u=tlLoadUI(), H=window.innerHeight; return Math.max(200,Math.min(H-240,u.fh||Math.min(440,Math.round(H*0.4)))); }
  function tlSaveUI(){ try{ Store.setItem(TL_UI_KEY,JSON.stringify(tlUI)); }catch(_){} }
  function tlDoc(){ const a=(typeof active==="function")?active():null; if(a&&!Array.isArray(a.timeline))a.timeline=[]; if(a&&!Array.isArray(a.tlAudio))a.tlAudio=[]; return a; }
  function tlFmt(t){ t=Math.max(0,Math.floor(t+1e-6)); return Math.floor(t/60)+":"+String(t%60).padStart(2,"0"); }
  function tlShow(c){ const p=tlPic(c), u=p?"":g3Img(c); return p||(u?'<img src="'+u+'">':""); }   // 그림이 없으면 3D 화면이라도 보여 준다
  function tlPic(c){ const p=c&&c.pipe; if(!p)return ""; for(const k of ["image","storyboard"]){ const v=repVer(p[k]); if(v&&v.svg)return v.svg; } return ""; }
  function tlCutNo(c){ return cutNo(c.number||0); }
  function tlCssUrl(u){ return 'url("'+String(u||"").replace(/"/g,"%22").replace(/'/g,"%27")+'")'; }
  // 타임라인 항목 → 재생 조각(컷 하나씩)으로 펼친다
  function tlBuild(){
    const a=tlDoc(); tlSegs=[]; tlTotal=0; tlEnd=0; if(!a)return;
    const keep=[];
    a.timeline.forEach(it=>{
      const sc=a.scenes.find(x=>x.id===it.sid); if(!sc)return;
      const cuts=a.cutsByScene[sc.id]||[];
      let list;
      if(it.tid){ const i=cuts.findIndex(c=>c.tid===it.tid); if(i<0)return; list=[[cuts[i],i]]; }
      else list=cuts.map((c,i)=>[c,i]);
      keep.push(it);
      if(list.length){ list=list.filter(([c])=>!c.off); if(!list.length)return; }   // 꺼 둔 컷은 재생·길이에서 뺀다(클립은 남김)
      if(!list.length){ tlSegs.push({it,sc,cut:null,ci:-1,start:tlTotal,dur:TL_SCENE_DUR}); tlTotal+=TL_SCENE_DUR; return; }
      list.forEach(([c,i])=>{ const d=normSec(c.duration)||TL_DEF_DUR; tlSegs.push({it,sc,cut:c,ci:i,start:tlTotal,dur:d}); tlTotal+=d; });
    });
    if(keep.length!==a.timeline.length)a.timeline=keep;   // 지워진 장면·컷을 가리키던 클립은 뺀다
    if(a.tlAuto&&tlAutoFix(a)){ tlBuild(); return; }
    tlEnd=Math.max(tlTotal,...a.tlAudio.map(x=>(+x.start||0)+(+x.dur||0)));
  }
  // 자동 맞춤: 새 장면 끼우기 + 스토리보드 순서대로 정렬. 바뀐 게 있으면 true
  function tlAutoFix(a){
    let changed=false; const ids=a.scenes.map(x=>x.id);
    if(Array.isArray(a.tlSeen)&&a.timeline.length){
      const whole=new Set(a.timeline.filter(it=>!it.tid).map(it=>it.sid));
      const fresh=ids.filter(id=>!a.tlSeen.includes(id));
      const full=a.tlSeen.filter(id=>ids.includes(id)).every(id=>whole.has(id));
      if(fresh.length&&full){ fresh.forEach(id=>a.timeline.push({id:nid("tl"),sid:id})); changed=true; }
    }
    if(!Array.isArray(a.tlSeen)||a.tlSeen.join()!==ids.join()){ a.tlSeen=ids; changed=true; }
    const key=it=>{ const si=ids.indexOf(it.sid); let ci=-1;
      if(it.tid)ci=(a.cutsByScene[it.sid]||[]).findIndex(c=>c.tid===it.tid);
      return si*100000+ci; };
    const sorted=a.timeline.map((it,i)=>[it,key(it),i]).sort((x,y)=>x[1]-y[1]||x[2]-y[2]).map(x=>x[0]);
    if(sorted.some((it,i)=>it!==a.timeline[i])){ a.timeline=sorted; changed=true; }
    if(changed)setTimeout(persistLocal,0);
    return changed;
  }
  // 자동 맞춤이 켜져 있으면 스토리보드 변화를 잠깐마다 살펴 바로 반영(저장 없이 바뀌는 컷 길이·순서도 따라가게)
  function tlWatchSig(a){
    const pk=p=>p?((p.versions||[]).length+"."+((repVer(p)||{}).svg||"").length+((repVer(p)||{}).svg||"").slice(-60)):"";
    return a.scenes.map(sc=>sc.id+"("+(a.cutsByScene[sc.id]||[]).map(c=>(c.tid||"")+":"+(c.off?"x":"")+(c.duration||"")+":"+
      (c.description||"").length+":"+(c.dialogue||"").length+":"+pk(c.pipe&&c.pipe.image)+":"+pk(c.pipe&&c.pipe.storyboard)).join(",")+")").join("|")+
      "#"+a.timeline.map(it=>it.id).join(",");
  }
  var tlWatchLast="";
  // 컷 길이·그림은 자동 맞춤이 꺼져 있어도 늘 타임라인에 반영한다(컷 카드 ↔ 타임라인 길이 연동)
  setInterval(()=>{ if(document.hidden||tlSndMove||document.body.classList.contains("tl-trimming"))return; const a=tlDoc(); if(!a)return;
    const sig=a.id+"@"+tlWatchSig(a); if(sig===tlWatchLast)return; tlWatchLast=sig; tlSoon(); },400);
  function tlSetAuto(on){
    const a=tlDoc(); if(!a)return; a.tlAuto=!!on;
    if(on){ a.tlSeen=a.scenes.map(x=>x.id); tlAutoFix(a); }
    persistLocal(); tlRender();
  }
  function tlSegAt(t){ for(let i=0;i<tlSegs.length;i++){ const s=tlSegs[i]; if(t<s.start+s.dur)return i; } return tlSegs.length-1; }
  function tlReposition(){
    const tl=$("#tl"); if(!tl)return; const u=tlLoadUI();
    if(tlFullOn){ tl.style.left=""; tl.style.height=""; tl.style.setProperty("--tlfh",tlFullH()+"px"); tl.style.setProperty("--tllw",tlListW()+"px"); return; }
    const tr=$("#p-tree"); const left=tr?Math.max(6,sideW()+Math.round(tr.getBoundingClientRect().right)+8):6;
    tl.style.left=left+"px";
    const h=u.open?Math.min(u.h,Math.max(TL_H_MIN,window.innerHeight-260)):36;
    tl.style.height=h+"px";
    document.documentElement.style.setProperty("--tlh",(h+6)+"px");
  }
  function tlSoon(){ if(!tlRenderRaf)tlRenderRaf=requestAnimationFrame(()=>{ tlRenderRaf=0; tlRender(); }); }
  function tlRender(){
    const tl=$("#tl"); if(!tl)return; const u=tlLoadUI();
    tlBuild();
    tl.classList.toggle("open",tlOpen());
    tl.classList.toggle("nolist",!u.fl);
    const fb=$("#tl-full"), fk=tlFullOn?"1":"0";
    if(fb&&fb.dataset.k!==fk){ fb.dataset.k=fk;
      fb.innerHTML=tlFullOn?'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg><span class="tl-fl">전체 보기 닫기</span>'
        :'<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg><span class="tl-fl">전체 보기</span>';
      fb.title=tlFullOn?"전체 보기 닫기 (Esc)":"타임라인 전체 보기 (화면 가득 크게)"; }
    const lb=$("#tl-listbtn"); if(lb){ lb.setAttribute("aria-pressed",u.fl?"true":"false"); lb.classList.toggle("on",u.fl); }
    $("#tl-empty").textContent=tlFullOn?"왼쪽 "+cutWord()+" 목록에서 장면이나 "+cutWord()+"을 여기로 끌어다 놓으세요.":"장면이나 "+cutWord()+" 카드를 여기로 끌어다 놓으세요. 왼쪽 메뉴의 장면도 끌 수 있어요.";
    const n=tlSegs.length, an=(tlDoc()||{tlAudio:[]}).tlAudio.length;
    $("#tl-sum").textContent=(n||an)?((n?n+"개 "+cutWord():"")+(an?(n?" · ":"")+"소리 "+an+"개":"")+" · "+tlFmt(tlEnd)):"비어 있음";
    if(tlT>tlEnd)tlT=tlEnd;
    if(!tlOpen()){ tlReposition(); return; }
    const pps=u.pps, track=$("#tl-track");
    let h='', band='';
    const a=tlDoc(); let gi=0;
    (a?a.timeline:[]).forEach((it,idx)=>{
      const segs=tlSegs.filter(s=>s.it===it); if(!segs.length)return;
      const x0=segs[0].start*pps, w=segs.reduce((t,s)=>t+s.dur,0)*pps, sc=segs[0].sc;
      const sel=tlSel===it.id?" sel":"";
      band+='<div class="tl-band'+(it.tid?" cut":"")+(gi++%2?" alt":"")+sel+'" data-tli="'+idx+'" style="left:'+x0+'px;width:'+w+'px" title="'+scNo(sc.number)+' '+esc(stripSlug(sc.title))+'">'+
        '<span>'+scNo(sc.number)+(it.tid?"":" "+esc(stripSlug(sc.title)))+'</span>'+
        '<button class="tl-x" data-tlx="'+idx+'" title="타임라인에서 빼기">×</button></div>';
      segs.forEach(s=>{
        const pic=s.cut?tlShow(s.cut):"";
        // 캡컷처럼 썸네일을 이어 붙인 필름 띠(그림을 클립 높이에 맞춰 옆으로 되풀이). 클립 사이에는 얇은 틈.
        const film=pic?";background-image:"+tlCssUrl(frameDataURI(pic)):"";
        h+='<div class="tl-clip'+sel+(pic?"":" nopic")+'" draggable="true" data-tli="'+idx+'" style=\''+'left:'+(s.start*pps)+'px;width:'+(s.dur*pps)+'px'+film+'\'>'+
          '<span class="tl-cl">'+(s.cut?tlCutNo(s.cut):"장면")+'</span><span class="tl-cd">'+s.dur+'초</span>'+
          (s.cut?'<i class="tl-trim" data-trim="'+tlSegs.indexOf(s)+'" title="끌어서 '+cutWord()+' 길이 바꾸기"></i>':'')+'</div>';
      });
    });
    const W=Math.max(tlEnd*pps+160, (track.parentElement.clientWidth||600));
    // 눈금: 숫자는 서로 70px 이상 떨어지게(확대에 따라 1·2·5·10·15·30초…), 그 사이에 작은 눈금
    const step=[1,2,5,10,15,30,60,120,300].find(v=>v*pps>=70)||600, minor=pps>=12?1:step/5; let r='';
    for(let k=0;k*minor*pps<=W;k++){ const t=Math.round(k*minor*1000)/1000, big=Math.abs(t/step-Math.round(t/step))<1e-6;
      r+='<i class="'+(big?"b":"")+'" style="left:'+(t*pps)+'px">'+(big?'<em>'+tlFmt(t)+'</em>':'')+'</i>'; }
    $("#tl-ruler").innerHTML=r; $("#tl-ruler").style.width=W+"px";
    $("#tl-bands").innerHTML=band; $("#tl-bands").style.width=W+"px";
    track.innerHTML=h; track.style.width=W+"px";
    const lanes=tlSndRender(a,pps,W), g=tlG;
    for(const el of [track,$("#tl-empty")]){ el.style.top=g.top+"px"; el.style.height=g.vh+"px"; el.style.bottom="auto"; }
    track.classList.toggle("low",g.vh<48);
    $("#tl-ph").style.height=g.total+"px"; $("#tl-ins").style.height=(g.total-34)+"px";
    // 왼쪽 줄 이름표: 컷 그림 줄 = V1, 소리 줄 = A1, A2 … (편집 프로그램처럼). 아래 가장자리를 끌면 줄 높이가 바뀐다.
    // 소리 줄에는 음소거 버튼, 전체 보기에서는 볼륨 막대도.
    const SPK='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/>';
    let hd='<div class="tl-hd v" style="top:'+g.top+'px;height:'+g.vh+'px"><span class="tl-hn"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="M3.5 9h17M3.5 15h17M8 5v4M16 5v4M8 15v4M16 15v4"/></svg>V1</span><i class="tl-hrz" data-hrz="v" title="끌어서 줄 높이 바꾸기 (두 번 누르면 자동)"></i></div>';
    for(let l=0;l<lanes;l++){ const m=tlMix(l);
      hd+='<div class="tl-hd a'+(m.mute?" muted":"")+'" style="top:'+g.aTop[l]+'px;height:'+g.ah[l]+'px"><span class="tl-hn">A'+(l+1)+'</span>'+
        '<button class="tl-mute" data-mute="'+l+'" title="'+(m.mute?"소리 켜기":"음소거")+'">'+SPK+(m.mute?'<path d="M16 9.5l5 5M21 9.5l-5 5"/>':'<path d="M15.5 9a4.5 4.5 0 0 1 0 6"/>')+'</svg></button>'+
        '<input type="range" class="tl-vol" data-vol="'+l+'" min="0" max="100" step="1" value="'+Math.round(m.vol*100)+'" title="볼륨 '+Math.round(m.vol*100)+'%">'+
        '<i class="tl-hrz" data-hrz="'+l+'" title="끌어서 줄 높이 바꾸기"></i></div>'; }
    const hb=$("#tl-heads"); if(hd!==tlHeadsLast){ hb.innerHTML=hd; tlHeadsLast=hd; }
    hb.scrollTop=$("#tl-scroll").scrollTop;
    $("#tl-empty").hidden=!!n;
    $("#tl-play").disabled=!(n||an); $("#tl-clear").hidden=!n;
    const ab=$("#tl-auto"); if(ab){ const on=!!(a&&a.tlAuto); ab.classList.toggle("on",on); ab.setAttribute("aria-pressed",on?"true":"false"); }
    tlZoomUI(); tlWaveDraw();
    tlReposition(); tlListRender(); tlDraw(true);
  }
  /* ----- 확대·축소 (캡컷처럼 아래 막대 · 맞추기 · Ctrl+휠 · Ctrl +/-) -----
     pps = 1초가 몇 px인지. 막대는 1~200을 로그 눈금으로. 기준점(anchorX, 화면 x)의 시간이 제자리에 머물게 스크롤을 맞춘다. */
  function tlZoomUI(){ const r=$("#tl-zr"); if(!r)return; const p=tlLoadUI().pps;
    r.value=Math.round(Math.log(p/TL_PPS_MIN)/Math.log(TL_PPS_MAX/TL_PPS_MIN)*100); }
  function tlZoom(np,anchorX){
    const u=tlLoadUI(), sc=$("#tl-scroll"); if(!sc)return;
    np=Math.round(Math.max(TL_PPS_MIN,Math.min(TL_PPS_MAX,np))*100)/100; if(np===u.pps)return;
    const r=sc.getBoundingClientRect();
    let ax=anchorX==null?(tlT*u.pps-sc.scrollLeft):(anchorX-r.left);   // 기준: 마우스 자리, 없으면 재생 위치
    if(anchorX==null&&(ax<0||ax>sc.clientWidth))ax=sc.clientWidth/2;
    const t=(sc.scrollLeft+ax)/u.pps; u.pps=np; tlSaveUI(); tlRender(); sc.scrollLeft=Math.max(0,t*np-ax);
  }
  function tlZoomFit(){ const sc=$("#tl-scroll"); if(!sc||!tlEnd)return; const u=tlLoadUI();
    u.pps=Math.round(Math.max(TL_PPS_MIN,Math.min(TL_PPS_MAX,(sc.clientWidth-40)/tlEnd))*100)/100; tlSaveUI(); tlRender(); sc.scrollLeft=0; }
  /* ----- 소리 파형: 파일을 한 번 풀어 0.01초마다 가장 큰 소리 크기를 기억해 두고(메모리만), 소리 클립 안에 그린다 ----- */
  var tlPeaks={}, tlPeakBusy={}, tlACtx=null, TL_PEAK_HZ=100;
  function tlPeakLoad(mid){
    if(tlPeaks[mid]||tlPeakBusy[mid]||!Store.has(TL_MEDIA_PREFIX+mid))return; tlPeakBusy[mid]=1;
    (async()=>{ try{ const url=await tlSndLoad(mid); if(!url)return;
      const AC=window.AudioContext||window.webkitAudioContext; if(!AC)return; if(!tlACtx)tlACtx=new AC();
      const buf=await (await fetch(url)).arrayBuffer();
      const ab=await new Promise((res,rej)=>{ const p=tlACtx.decodeAudioData(buf,res,rej); if(p&&p.then)p.then(res,rej); });
      const n=Math.max(1,Math.ceil(ab.duration*TL_PEAK_HZ)), out=new Float32Array(n), step=ab.sampleRate/TL_PEAK_HZ;
      for(let c=0;c<ab.numberOfChannels;c++){ const d=ab.getChannelData(c);
        for(let i=0;i<n;i++){ let m=out[i]; const e=Math.min(d.length,Math.floor((i+1)*step)); for(let j=Math.floor(i*step);j<e;j+=4){ const v=d[j]<0?-d[j]:d[j]; if(v>m)m=v; } out[i]=m; } }
      let mx=0; for(let i=0;i<n;i++)if(out[i]>mx)mx=out[i]; if(mx>0)for(let i=0;i<n;i++)out[i]/=mx;
      tlPeaks[mid]=out; tlSoon();
    }catch(e){ console.warn("[타임라인] 파형 읽기 실패",e); tlPeaks[mid]=new Float32Array(0); } finally{ delete tlPeakBusy[mid]; if(tlPeaks[mid])window.dispatchEvent(new CustomEvent("epi-peaks",{detail:mid})); } })();
  }
  function tlWaveDraw(){
    const a=tlDoc(); if(!a)return; const dpr=window.devicePixelRatio||1;
    document.querySelectorAll("#tl-snd .tl-sc[data-snd]").forEach(el=>{
      const x=a.tlAudio.find(z=>z.id===el.dataset.snd); if(!x)return; const pk=tlPeaks[x.mid];
      if(!pk){ tlPeakLoad(x.mid); return; } if(!pk.length)return;
      const w=el.clientWidth, h=el.clientHeight; if(w<4||h<8)return;
      let cv=el.querySelector("canvas.tl-wave"); if(!cv){ cv=document.createElement("canvas"); cv.className="tl-wave"; el.insertBefore(cv,el.firstChild); }
      const cw=Math.min(8000,Math.round(w*dpr)), ch=Math.round(h*dpr); cv.width=cw; cv.height=ch;
      const g=cv.getContext("2d"); g.clearRect(0,0,cw,ch); g.fillStyle="rgba(170,226,198,.55)";
      const dur=+x.dur||0, mid=ch/2;
      for(let px=0;px<cw;px++){ const t0=px/cw*dur, t1=(px+1)/cw*dur; let m=0;
        for(let i=Math.floor(t0*TL_PEAK_HZ);i<=Math.min(pk.length-1,Math.floor(t1*TL_PEAK_HZ));i++)if(pk[i]>m)m=pk[i];
        const hh=Math.max(1,m*(ch-4*dpr)/2); g.fillRect(px,mid-hh,1,hh*2); }
    });
  }
  /* ----- 전체 보기: 왼쪽 컷 목록 -----
     지금 이야기의 장면·컷을 차례로. 누르면 타임라인에서 그 컷 자리로 이동, 끌면 타임라인에 올리기(카드 끌기와 같은 ctDrag). */
  function tlListRender(){
    const box=$("#tl-list"); if(!box)return;
    const a=tlDoc();
    if(!tlFullOn||!tlLoadUI().fl||!a){ if(tlListLast){ box.innerHTML=""; tlListLast=""; } return; }
    let h='';
    a.scenes.forEach(sc=>{
      h+='<div class="tll-sc" draggable="true" data-sid="'+esc(sc.id)+'" title="누르면 이 장면으로 이동 · 끌어서 타임라인에 올리기"><b>'+scNo(sc.number)+'</b>'+esc(stripSlug(sc.title)||"")+'</div>';
      (a.cutsByScene[sc.id]||[]).forEach((c,i)=>{
        const pic=tlShow(c);
        h+='<div class="tll-cut" draggable="true" data-sid="'+esc(sc.id)+'" data-ci="'+i+'" title="'+esc((c.description||"").slice(0,80))+'&#10;누르면 이 '+cutWord()+'으로 이동 · 끌어서 타임라인에 올리기">'+
          '<div class="tll-pic">'+(pic?'<img alt="" draggable="false" src="'+frameDataURI(pic)+'">':'')+'</div>'+
          '<div class="tll-tx"><span>'+tlCutNo(c)+'</span><span class="tll-d">'+(normSec(c.duration)||TL_DEF_DUR)+'초</span></div></div>';
      });
    });
    if(!a.scenes.length)h='<div class="tll-empty">아직 장면이 없어요.</div>';
    if(h!==tlListLast){ box.innerHTML=h; tlListLast=h; tlListMark(); }
  }
  // 지금 재생 위치의 컷을 목록에서 표시(필요하면 보이게 스크롤)
  function tlListMark(){
    const box=$("#tl-list"); if(!box||!tlFullOn)return;
    const s=tlSegs[tlCurSeg];
    box.querySelectorAll(".now").forEach(x=>x.classList.remove("now"));
    if(!s)return;
    const el=box.querySelector(s.cut?'.tll-cut[data-sid="'+s.sc.id+'"][data-ci="'+s.ci+'"]':'.tll-sc[data-sid="'+s.sc.id+'"]');
    if(el){ el.classList.add("now"); const br=box.getBoundingClientRect(), r=el.getBoundingClientRect(); if(r.top<br.top||r.bottom>br.bottom)el.scrollIntoView({block:"nearest"}); }
  }
  function tlFull(on){
    on=!!on; if(on===tlFullOn)return;
    const tl=$("#tl"); if(!tl)return;
    if(on&&(!$("#index").classList.contains("hidden")||getComputedStyle(tl).display==="none"))return;
    tlFullOn=on; document.body.classList.toggle("tl-full",on);
    // 재생 화면은 같은 것을 옮겨서 쓴다: 전체 보기 = #tl 바로 아래(가운데 크게), 보통 = 타임라인 왼쪽
    const mon=tl.querySelector(".tl-mon"), body=tl.querySelector(".tl-body");
    if(mon&&body){ if(on)tl.insertBefore(mon,$("#tl-list")); else body.insertBefore(mon,body.firstChild); }
    tlCurSeg=-99; tlListLast=""; tlRender();
    if(on)requestAnimationFrame(tlFollow);
  }
  // 재생 위치(흰 세로선)와 미리보기 화면만 다시 그린다
  function tlDraw(force){
    const u=tlLoadUI(); if(!tlOpen())return;
    const ph=$("#tl-ph"); ph.style.left=(tlT*u.pps)+"px"; ph.hidden=!tlEnd;
    $("#tl-time").textContent=tlFmt(tlT)+" / "+tlFmt(tlEnd);
    $("#tl-play").innerHTML=tlPlaying?'<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>':'<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
    const si=!tlSegs.length?-1:(tlT>=tlTotal&&tlEnd>tlTotal)?-2:tlSegAt(tlT);   // -2 = 컷은 끝났고 소리만 남은 구간
    if(si===tlCurSeg&&!force)return; tlCurSeg=si;
    const mon=$("#tl-scr"), s=tlSegs[si];
    document.querySelectorAll("#tl-track .tl-clip.now").forEach(x=>x.classList.remove("now"));
    if(si<0)tlListMark();
    const cap=$("#tl-cap"); if(cap)cap.textContent="";
    if(si===-2){ mon.innerHTML='<div class="tl-mtxt muted">'+cutWord()+' 없음 (소리만)</div>'; return; }
    if(!s){ mon.innerHTML='<div class="tl-mtxt muted">'+(tlEnd?cutWord()+' 없음 (소리만)':'장면이나 '+cutWord()+'을 올리면 여기서 재생돼요.')+'</div>'; return; }
    const clips=document.querySelectorAll("#tl-track .tl-clip"); if(clips[si])clips[si].classList.add("now");
    tlListMark();
    const pic=s.cut?tlShow(s.cut):"";
    const lbl=scNo(s.sc.number)+(s.cut?" · "+tlCutNo(s.cut):"");
    let body;
    if(pic) body='<img alt="" src="'+frameDataURI(pic)+'">';
    else body='<div class="tl-mtxt">'+esc(s.cut?(s.cut.description||"(설명 없음)"):(s.sc.summary||stripSlug(s.sc.title)))+'</div>';
    const dlg=s.cut&&s.cut.dialogue?'<div class="tl-sub">'+esc(s.cut.dialogue)+'</div>':'';
    mon.innerHTML=body+'<span class="tl-mlbl">'+esc(lbl)+'</span>'+dlg;
    // 전체 보기: 그림 아래에 컷 요약(컷 설명)을 자막처럼. 그림이 없으면 화면 안에 이미 설명이 보이므로 비워 둔다.
    if(cap&&pic)cap.textContent=s.cut?(s.cut.description||""):(s.sc.summary||"");
  }
  // 휠로 옆 넘기기: 한 번에 뛰지 않고 갈 자리까지 미끄러지듯. 다른 것이 자리를 옮기면(막대 끌기·다시 그리기) 그만둔다
  function glideX(el,e){
    const d=e.deltaY*(e.deltaMode===1?32:e.deltaMode===2?el.clientWidth:1), max=el.scrollWidth-el.clientWidth;
    if(matchMedia("(prefers-reduced-motion: reduce)").matches){ el.scrollLeft+=d; return; }
    let g=el._glide; if(g&&Math.abs(el.scrollLeft-g.at)>2)g=null;
    if(g){ if((g.to-g.x)*d<0)g.to=g.x; g.to=Math.max(0,Math.min(max,g.to+d)); return; }
    g=el._glide={x:el.scrollLeft,at:el.scrollLeft,to:Math.max(0,Math.min(max,el.scrollLeft+d)),t:performance.now()};
    const step=now=>{ if(el._glide!==g)return; if(!el.isConnected||Math.abs(el.scrollLeft-g.at)>2){ el._glide=null; return; }
      const dt=Math.max(0,Math.min(50,now-g.t)); g.t=now; g.x+=(g.to-g.x)*(1-Math.exp(-dt/110)); const end=Math.abs(g.to-g.x)<.4; if(end)g.x=g.to;
      el.scrollLeft=g.x; g.at=el.scrollLeft; if(end)el._glide=null; else requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function tlFollow(){ const sc=$("#tl-scroll"), x=tlT*tlLoadUI().pps; if(x<sc.scrollLeft+20||x>sc.scrollLeft+sc.clientWidth-40)sc.scrollLeft=Math.max(0,x-60); }
  function tlTick(now){
    if(!tlPlaying)return;
    // 소리가 나고 있으면 그 소리의 재생 위치를 시계로 삼는다(그림과 소리가 어긋나지 않게). 없으면 경과 시간.
    const m=tlSndClock();
    if(m!=null) tlT=m; else tlT+=(now-tlLast)/1000;
    tlLast=now;
    if(tlT>=tlEnd){ tlT=tlEnd; tlStop(); tlDraw(); return; }
    tlSndSync(); tlDraw(); tlFollow(); tlRaf=requestAnimationFrame(tlTick);
  }
  function tlPlay(){ if(!tlEnd)return; if(tlT>=tlEnd-0.01)tlT=0; tlPlaying=true; tlLast=performance.now(); tlSndSync(true); tlRaf=requestAnimationFrame(tlTick); tlDraw(); }
  function tlStop(){ tlPlaying=false; if(tlRaf)cancelAnimationFrame(tlRaf); tlRaf=0; tlSndSync(); tlDraw(); }
  function tlToggle(open){ const u=tlLoadUI(); u.open=(open==null)?!u.open:!!open; if(!u.open)tlStop(); tlSaveUI(); tlRender(); }
  function tlSeekX(clientX){ const sc=$("#tl-scroll"), r=sc.getBoundingClientRect(); tlT=Math.max(0,Math.min(tlEnd,(clientX-r.left+sc.scrollLeft)/tlLoadUI().pps)); if(tlPlaying)tlSndSync(true); tlDraw(); }
  // 타임라인에서 컷 길이를 바꾼 뒤 스토리보드·컷 목록 다시 그리기
  function tlCutsChanged(){
    try{ if(typeof swSceneId!=="undefined"&&swSceneId&&typeof renderSBBoard==="function")renderSBBoard(); }catch(_){}
    try{ if(typeof renderCuts==="function")renderCuts(); }catch(_){}
  }
  /* ----- 소리 줄 ----- */
  function tlMediaIdsIn(str){ const out=[], re=/"mid":"([^"\\]+)"/g; let m; while((m=re.exec(String(str||""))))out.push(m[1]); return out; }
  // 재생용 blob 주소. 타임라인에 소리가 보이면 파형을 그리느라 먼저 읽힌다. 아직이면 ""를 주고 읽기 시작한다(재생 중이면 읽히는 대로 이어서 난다).
  function tlSndLoad(mid){ return tlMediaURL[mid]?Promise.resolve(tlMediaURL[mid]):Lazy.real(Lazy.url(TL_MEDIA_PREFIX+mid)).then(u=>{ if(u&&!tlMediaURL[mid])tlMediaURL[mid]=u; return tlMediaURL[mid]||""; }); }
  function tlSndURL(mid){ if(!tlMediaURL[mid])tlSndLoad(mid); return tlMediaURL[mid]||""; }
  function tlSndEl(x){
    let el=tlAud[x.id]; if(el&&el._mid===x.mid)return el;
    if(el){ try{ el.pause(); }catch(_){} }
    const url=tlSndURL(x.mid); if(!url){ delete tlAud[x.id]; return null; }
    el=new Audio(); el.preload="auto"; el.src=url; el._mid=x.mid; tlAud[x.id]=el; return el;
  }
  // 지금 시각(tlT)에 맞춰 소리를 틀거나 멈춘다. jump=true면 위치를 바로 맞춘다(재생 시작·위치 옮김)
  function tlSndSync(jump){
    const a=tlDoc(), list=a?a.tlAudio:[], live=new Set();
    list.forEach(x=>{
      const rel=tlT-(+x.start||0), on=tlPlaying&&rel>=0&&rel<(+x.dur||0);
      const el=on?tlSndEl(x):tlAud[x.id]; if(!el)return; live.add(x.id);
      const mx=tlMix(x.lane|0), vol=mx.mute?0:mx.vol; if(el.volume!==vol)el.volume=vol;
      if(!on){ if(!el.paused)el.pause(); return; }
      if(el.paused){ try{ el.currentTime=rel; }catch(_){} const p=el.play(); if(p&&p.catch)p.catch(()=>{}); }
      else if(jump||Math.abs(el.currentTime-rel)>0.3){ try{ el.currentTime=rel; }catch(_){} }
    });
    Object.keys(tlAud).forEach(id=>{ if(!live.has(id)){ const el=tlAud[id]; if(el&&!el.paused)el.pause(); } });
  }
  // 재생 중인 소리 하나를 시계로: 그 소리의 시작 + 재생 위치
  function tlSndClock(){
    const a=tlDoc(); if(!a)return null;
    for(const x of a.tlAudio){ const el=tlAud[x.id];
      if(el&&!el.paused&&!el.seeking&&el.readyState>=2){ const t=(+x.start||0)+el.currentTime; if(Math.abs(t-tlT)<0.5)return t; } }
    return null;
  }
  // 소리 줄(A1, A2 …): 소리마다 x.lane(0=A1)에 저장. 사용자가 끌어서 줄을 고른다.
  // 줄은 늘 A1·A2를 보여 주고, 아래 줄을 쓰면 빈 줄을 하나 더 보여 준다(최대 A4).
  var TL_SND_MAXLANE=4;
  function tlSndFree(list,lane,st,dur,skip){ return !list.some(o=>o!==skip&&(o.lane|0)===lane&&(+o.start||0)<st+dur-0.001&&st<(+o.start||0)+(+o.dur||0)-0.001); }
  function tlSndPickLane(list,from,st,dur,skip){ for(let l=from;l<TL_SND_MAXLANE;l++)if(tlSndFree(list,l,st,dur,skip))return l; for(let l=from-1;l>=0;l--)if(tlSndFree(list,l,st,dur,skip))return l; return from; }
  function tlSndLanes(list){
    list.forEach(x=>{ if(!Number.isInteger(x.lane)||x.lane<0)x.lane=tlSndPickLane(list.filter(o=>Number.isInteger(o.lane)),0,+x.start||0,+x.dur||0,x); });
    const top=list.reduce((m,x)=>Math.max(m,x.lane),-1);
    return Math.min(TL_SND_MAXLANE,Math.max(2,top+2));
  }
  function tlSndRender(a,pps,W){
    const box=$("#tl-snd"); if(!box)return 1;
    const list=a?a.tlAudio:[], n=tlSndLanes(list), g=tlG=tlGeo(n), rt=l=>g.aTop[l]-g.aTop[0];
    let h='';
    if(!list.length) h='<div class="tl-snd-empty">♪ 노래·대사 같은 소리 파일을 여기로 끌어다 놓으세요</div>';
    list.forEach((x,i)=>{
      const miss=!Store.has(TL_MEDIA_PREFIX+x.mid), li=x.lane|0;
      h+='<div class="tl-sc'+(i%2?" alt":"")+(miss?" miss":"")+(tlSndSel===x.id?" sel":"")+'" data-snd="'+esc(x.id)+'" style="left:'+((+x.start||0)*pps)+'px;width:'+Math.max(6,(+x.dur||0)*pps)+'px;top:'+rt(Math.min(li,n-1))+'px;height:'+g.ah[Math.min(li,n-1)]+'px" title="'+esc(x.name||"소리")+' · '+tlFmt(+x.start||0)+'부터 '+(Math.round((+x.dur||0)*10)/10)+'초'+(miss?" (파일을 찾을 수 없어요)":"")+'">'+
        '<em>♪</em><span>'+esc(x.name||"소리")+(miss?" (파일 없음)":"")+'</span>'+
        '<button class="tl-x" data-sndx="'+esc(x.id)+'" title="소리 빼기">×</button></div>';
    });
    for(let l=0;l<n;l++)h='<div class="tl-lane" style="top:'+rt(l)+'px;height:'+g.ah[l]+'px"></div>'+h;
    box.innerHTML=h; box.style.width=W+"px"; box.style.top=g.aTop[0]+"px"; box.style.bottom="auto"; box.style.height=(g.total-6-g.aTop[0])+"px";
    return n;
  }
  function tlSndKind(f){
    const t=(f.type||"").toLowerCase(), ext=(/\.([a-z0-9]+)$/i.exec(f.name||"")||[])[1]; const e=(ext||"").toLowerCase();
    const byExt={mp3:"audio/mpeg",wav:"audio/wav",m4a:"audio/mp4",aac:"audio/aac",ogg:"audio/ogg",oga:"audio/ogg",opus:"audio/ogg",flac:"audio/flac",weba:"audio/webm"};
    if(t.indexOf("audio/")===0)return t;
    return byExt[e]||"";
  }
  function tlReadDur(url){ return new Promise(res=>{ const el=new Audio(); let done=false; const fin=v=>{ if(done)return; done=true; res(v); };
    el.preload="metadata"; el.onloadedmetadata=()=>fin(isFinite(el.duration)?el.duration:0); el.onerror=()=>fin(0); setTimeout(()=>fin(0),15000); el.src=url; }); }
  function tlReadData(blob){ return new Promise((res,rej)=>{ const fr=new FileReader(); fr.onload=()=>res(fr.result); fr.onerror=()=>rej(fr.error); fr.readAsDataURL(blob); }); }
  // 소리 파일 올리기: at(초) 자리부터 차례로 놓는다
  async function tlSndAdd(files,at,lane0){
    const a=tlDoc(); if(!a)return;
    files=[...files]; if(!files.length)return;
    let t=Math.max(0,at==null?tlT:at), added=0;
    for(const f of files){
      const type=tlSndKind(f);
      if(!type){ toast("'"+f.name+"'은 소리 파일이 아니에요. mp3·wav·m4a 같은 파일을 올려 주세요.",true); continue; }
      if(f.size>TL_SND_MAX){ toast("'"+f.name+"'은 50MB보다 커요. mp3로 바꿔서 올려 주세요.",true); continue; }
      showBusy("소리 파일 올리는 중…");
      try{
        const blob=f.type===type?f:new Blob([f],{type});
        const url=URL.createObjectURL(blob), dur=await tlReadDur(url);
        if(!(dur>0)){ URL.revokeObjectURL(url); toast("'"+f.name+"'의 길이를 읽을 수 없어요. 다른 형식(mp3)으로 올려 주세요.",true); continue; }
        const data=await tlReadData(blob), mid=nid("m");
        Store.setItem(TL_MEDIA_PREFIX+mid,data);
        if(Store.getItem(TL_MEDIA_PREFIX+mid)!==data){ URL.revokeObjectURL(url); toast("저장 공간이 부족해서 소리를 저장하지 못했어요.",true); continue; }
        tlMediaURL[mid]=url;
        const x={id:nid("snd"),mid,name:(f.name||"소리").replace(/\.[a-z0-9]+$/i,""),start:Math.round(t*100)/100,dur:Math.round(dur*100)/100};
        tlSndLanes(a.tlAudio); x.lane=tlSndPickLane(a.tlAudio,lane0==null?0:lane0,x.start,x.dur,x);
        a.tlAudio.push(x); tlSndSel=x.id; t+=x.dur; added++;
      }catch(e){ console.warn(e); toast("'"+f.name+"'을 올리지 못했어요.",true); }
      finally{ hideBusy(); }
    }
    if(added){ if(!tlOpen())tlToggle(true); persistLocal(); tlRender(); toast(added>1?"소리 "+added+"개를 올렸어요.":"소리를 올렸어요. 끌어서 위치를 옮길 수 있어요."); }
  }
  async function tlSndRemove(id){
    const a=tlDoc(); if(!a)return; const i=a.tlAudio.findIndex(x=>x.id===id); if(i<0)return;
    const x=a.tlAudio[i];
    if(!(await confirmDialog("소리 '"+(x.name||"소리")+"'를 타임라인에서 뺄까요? 올린 파일도 함께 지워져요.","빼기")))return;
    a.tlAudio.splice(i,1); if(tlSndSel===id)tlSndSel=null;
    const el=tlAud[id]; if(el){ try{ el.pause(); }catch(_){} delete tlAud[id]; }
    persistLocal();
    // 다른 곳(다른 이야기·휴지통)에서 같은 파일을 쓰지 않으면 파일도 지운다
    if(!tlMediaIdsIn(JSON.stringify(projectPayload())).includes(x.mid)){
      Store.removeItem(TL_MEDIA_PREFIX+x.mid);
      if(tlMediaURL[x.mid]){ URL.revokeObjectURL(tlMediaURL[x.mid]); delete tlMediaURL[x.mid]; } Lazy.drop(TL_MEDIA_PREFIX+x.mid);
    }
    tlRender();
  }
  // 소리 끌어 옮기기: 컷 경계·재생 위치·0초 근처(8px)면 딱 붙는다(Alt 누르면 안 붙음)
  function tlSndSnap(t,dur,alt){
    if(alt)return t; const px=8/tlLoadUI().pps; let best=t, bd=px;
    const pts=[0,tlT,tlTotal]; tlSegs.forEach(s=>pts.push(s.start));
    pts.forEach(p=>{ [[t,p],[t+dur,p]].forEach(([v,q],k)=>{ const d=Math.abs(v-q); if(d<bd){ bd=d; best=k?q-dur:q; } }); });
    return Math.max(0,best);
  }
  // 끌어 놓을 자리: 마우스 x보다 가운데가 오른쪽인 첫 항목 앞
  function tlInsertIdx(clientX){
    const a=tlDoc(); if(!a)return 0; const sc=$("#tl-scroll"), r=sc.getBoundingClientRect(), t=(clientX-r.left+sc.scrollLeft)/tlLoadUI().pps;
    for(let i=0;i<a.timeline.length;i++){ const segs=tlSegs.filter(s=>s.it===a.timeline[i]); if(!segs.length)continue;
      const st=segs[0].start, en=segs[segs.length-1].start+segs[segs.length-1].dur; if(t<(st+en)/2)return i; }
    return a.timeline.length;
  }
  function tlMarkX(i){ const a=tlDoc(), m=$("#tl-ins"); if(!a){m.hidden=true;return;}
    let x=tlTotal; if(i<a.timeline.length){ const s=tlSegs.find(z=>z.it===a.timeline[i]); if(s)x=s.start; }
    m.style.left=(x*tlLoadUI().pps)+"px"; m.hidden=false; }
  function tlDropEnd(){ const tl=$("#tl"); if(tl)tl.classList.remove("drop"); const m=$("#tl-ins"); if(m)m.hidden=true; }
  function tlAdd(items,at){
    const a=tlDoc(); if(!a||!items.length)return;
    if(at==null||at>a.timeline.length)at=a.timeline.length;
    a.timeline.splice(at,0,...items); tlSel=items[0].id; persistLocal(); tlRender();
  }
  function tlItemFromDrag(s){
    const a=tlDoc(); if(!a)return null; const sc=a.scenes.find(x=>x.id===s.sid); if(!sc)return null;
    if(s.type==="cut"){ const c=(a.cutsByScene[sc.id]||[])[s.i]; if(!c)return null; if(!c.tid)c.tid=nid("c"); return {id:nid("tl"),sid:sc.id,tid:c.tid}; }
    return {id:nid("tl"),sid:sc.id};
  }
  (function(){
    const tl=$("#tl"); if(!tl)return;
    tlLoadUI();
    $("#tl-toggle").addEventListener("click",()=>tlToggle());
    $("#tl-bar").addEventListener("dblclick",e=>{ if(!tlFullOn&&!e.target.closest("button"))tlToggle(); });
    // 줄 이름표: 음소거 버튼 · 볼륨 막대 · 아래 가장자리 끌어 줄 높이 바꾸기
    const hb=$("#tl-heads");
    hb.addEventListener("click",e=>{ const b=e.target.closest("[data-mute]"); if(!b)return; const l=+b.dataset.mute;
      tlMixSet(l,{mute:!tlMix(l).mute}); persistLocal(); tlRender(); });
    hb.addEventListener("input",e=>{ const r=e.target.closest("[data-vol]"); if(!r)return; const l=+r.dataset.vol, v=Math.max(0,Math.min(100,+r.value||0));
      tlMixSet(l,{vol:v/100,mute:v===0?tlMix(l).mute:false}); r.title="볼륨 "+v+"%"; });
    hb.addEventListener("change",e=>{ if(e.target.closest("[data-vol]")){ persistLocal(); tlRender(); } });
    hb.addEventListener("mousedown",e=>{
      const h=e.target.closest("[data-hrz]"); if(!h||e.button!==0)return; e.preventDefault();
      const k=h.dataset.hrz, u=tlLoadUI(), g=tlG||tlGeo(0), y0=e.clientY, h0=k==="v"?g.vh:(g.ah[+k]||TL_ADEF);
      document.body.classList.add("tl-resizing");
      const K=tlHK();
      const mv=ev=>{ const v=Math.round(h0+(ev.clientY-y0));
        if(k==="v")u[K.v]=Math.max(40,Math.min(900,v)); else { while(u[K.a].length<=+k)u[K.a].push(0); u[K.a][+k]=Math.max(18,Math.min(300,v)); }
        tlSoon(); };
      const up=()=>{ window.removeEventListener("mousemove",mv); window.removeEventListener("mouseup",up); document.body.classList.remove("tl-resizing"); tlSaveUI(); };
      window.addEventListener("mousemove",mv); window.addEventListener("mouseup",up);
    });
    hb.addEventListener("dblclick",e=>{ const h=e.target.closest("[data-hrz]"); if(!h)return; const u=tlLoadUI();
      const K=tlHK(); if(h.dataset.hrz==="v")u[K.v]=0; else u[K.a][+h.dataset.hrz]=0; tlSaveUI(); tlRender(); });
    // 줄이 많거나 높아 세로로 넘치면 타임라인을 위아래로 스크롤 → 이름표도 같이
    $("#tl-scroll").addEventListener("scroll",()=>{ hb.scrollTop=$("#tl-scroll").scrollTop; });
    // 전체 보기 재생 화면: 마우스 휠로 크기 키우기·줄이기(25%~300%), 두 번 누르면 맞춤(100%)
    const mon0=tl.querySelector(".tl-mon"); let mzT=0;
    const mzSet=v=>{ const u=tlLoadUI(); u.mz=Math.round(Math.max(0.25,Math.min(3,v))*100)/100; tl.style.setProperty("--mz",u.mz);
      let lb=mon0.querySelector(".tl-mz"); if(!lb){ lb=document.createElement("span"); lb.className="tl-mz"; mon0.appendChild(lb); }
      lb.textContent=Math.round(u.mz*100)+"%"; lb.hidden=false; tlSaveUI(); clearTimeout(mzT); mzT=setTimeout(()=>{ lb.hidden=true; },900); };
    mon0.addEventListener("wheel",e=>{ if(!tlFullOn)return; e.preventDefault(); mzSet(tlLoadUI().mz*(e.deltaY<0?1.1:1/1.1)); },{passive:false});
    mon0.addEventListener("dblclick",()=>{ if(tlFullOn)mzSet(1); });
    tl.style.setProperty("--mz",tlLoadUI().mz);
    // 전체 보기 들어가기/나오기 · 왼쪽 컷 목록 펼치기/닫기
    $("#tl-full").addEventListener("click",()=>tlFull(!tlFullOn));
    $("#tl-listbtn").addEventListener("click",()=>{ const u=tlLoadUI(); u.fl=!u.fl; tlSaveUI(); tlRender(); });
    // 컷 목록 폭: 목록 오른쪽 가장자리를 끌기 (두 번 누르면 기본 폭)
    // (손잡이가 없는 예전 index.html이 캐시에 남아 있어도 아래 버튼들이 멈추지 않게 없으면 건너뜀)
    const lrz=$("#tl-lrz");
    if(lrz){ lrz.addEventListener("mousedown",e=>{
      if(!tlFullOn)return; e.preventDefault(); const x0=e.clientX, w0=tlListW(); document.body.classList.add("tl-lresizing");
      const mv=ev=>{ tlUI.lw=Math.max(TL_LW_MIN,Math.min(TL_LW_MAX,w0+(ev.clientX-x0))); tlReposition(); };
      const up=()=>{ window.removeEventListener("mousemove",mv); window.removeEventListener("mouseup",up); document.body.classList.remove("tl-lresizing"); tlSaveUI(); };
      window.addEventListener("mousemove",mv); window.addEventListener("mouseup",up);
    });
    lrz.addEventListener("dblclick",()=>{ tlLoadUI().lw=230; tlSaveUI(); tlReposition(); }); }
    const lst=$("#tl-list");
    lst.addEventListener("click",e=>{
      const r=e.target.closest("[data-sid]"); if(!r)return; const ci=r.dataset.ci;
      const s=tlSegs.find(z=>z.sc.id===r.dataset.sid&&(ci==null||z.ci===+ci));
      if(!s){ toast("타임라인에 없는 "+(ci==null?"장면":cutWord())+"이에요. 끌어서 타임라인에 올려 주세요."); return; }
      tlT=s.start; if(tlPlaying)tlSndSync(true); tlDraw(); tlFollow();
    });
    lst.addEventListener("dragstart",e=>{
      const r=e.target.closest("[data-sid]"); if(!r)return;
      ctDrag={el:document.createElement("i"),type:r.dataset.ci==null?"scene":"cut",sid:r.dataset.sid,i:+r.dataset.ci};
      e.dataTransfer.effectAllowed="copy"; try{ e.dataTransfer.setData("text/plain",ctDrag.type); }catch(_){}
      document.body.classList.add("ct-dragging");
    });
    $("#tl-play").addEventListener("click",()=>{ tlPlaying?tlStop():tlPlay(); });
    $("#tl-start").addEventListener("click",()=>{ tlT=0; if(tlPlaying)tlSndSync(true); tlDraw(); $("#tl-scroll").scrollLeft=0; });
    // 소리 올리기: 버튼 → 파일 고르기 (재생 위치에 놓임)
    $("#tl-snd-add").addEventListener("click",()=>{ if(!tlDoc())return; pickFiles($("#tl-snd-file")); });
    $("#tl-snd-file").addEventListener("change",e=>{ const fs=[...(e.target.files||[])]; e.target.value=""; tlSndAdd(fs,null); });
    $("#tl-all").addEventListener("click",()=>{
      const a=tlDoc(); if(!a)return; if(!a.scenes.length){ toast("아직 장면이 없어요. 스토리에서 장면을 먼저 나눠 주세요."); return; }
      tlAdd(a.scenes.map(sc=>({id:nid("tl"),sid:sc.id})),a.timeline.length); toast("장면 "+a.scenes.length+"개를 올렸어요.");
    });
    $("#tl-auto").addEventListener("click",()=>{ const a=tlDoc(); if(!a)return; const on=!a.tlAuto; tlSetAuto(on);
      toast(on?"자동 맞춤을 켰어요. 콘티에서 "+cutWord()+" 순서나 길이를 바꾸면 타임라인이 바로 따라 바뀌어요.":"자동 맞춤을 껐어요. 타임라인 순서는 지금 그대로 둘게요."); });
    $("#tl-clear").addEventListener("click",async()=>{
      const a=tlDoc(); if(!a||!a.timeline.length)return;
      if(!(await confirmDialog("타임라인을 비울까요? (장면·"+cutWord()+"은 그대로 있어요)")))return;
      tlStop(); a.timeline=[]; tlT=0; persistLocal(); tlRender();
    });
    // 클릭: 재생 위치 옮기기 / 클립 고르기 · × 빼기 · 두 번 클릭: 그 장면 스토리보드 열기
    const sc=$("#tl-scroll");
    sc.addEventListener("mousedown",e=>{
      if(e.button!==0)return;
      const tr=e.target.closest("[data-trim]");
      if(tr){   // 컷 끝을 끌어 길이(초) 바꾸기 → 컷의 듀레이션에 바로 저장(스토리보드 카드도 같이 바뀜)
        e.preventDefault(); e.stopPropagation(); const sg=tlSegs[+tr.dataset.trim]; if(!sg||!sg.cut)return;
        const c=sg.cut, x0=e.clientX, d0=sg.dur, pps=tlLoadUI().pps; let last=d0;
        document.body.classList.add("tl-trimming");
        const mv=ev=>{ const d=Math.max(1,Math.min(99,Math.round(d0+(ev.clientX-x0)/pps))); if(d===last)return; last=d; c.duration=d; tlRender(); };
        const up=()=>{ window.removeEventListener("mousemove",mv); window.removeEventListener("mouseup",up); document.body.classList.remove("tl-trimming");
          if(last!==d0){ persistLocal(); tlCutsChanged(); toast(tlCutNo(c)+" 길이를 "+last+"초로 바꿨어요."); } };
        window.addEventListener("mousemove",mv); window.addEventListener("mouseup",up); return;
      }
      const sx=e.target.closest("[data-sndx]");
      if(sx){ e.preventDefault(); e.stopPropagation(); tlSndRemove(sx.dataset.sndx); return; }
      const sc0=e.target.closest("[data-snd]");
      if(sc0){   // 소리 클립: 고르기 + 끌어서 옮기기 (안 움직이고 놓으면 그 자리로 재생 위치 이동)
        e.preventDefault(); const a=tlDoc(), x=a&&a.tlAudio.find(z=>z.id===sc0.dataset.snd); if(!x)return;
        tlSndSel=x.id; tlSel=null;
        document.querySelectorAll("#tl .sel").forEach(el=>el.classList.remove("sel")); sc0.classList.add("sel");
        const x0=e.clientX, y0=e.clientY, s0=+x.start||0, pps=tlLoadUI().pps, nl=tlSndLanes(a.tlAudio); let moved=false;
        // 옆으로 끌면 시간, 위아래로 끌면 줄(A1, A2 …)이 바뀐다
        const mv=ev=>{ if(!moved&&Math.abs(ev.clientX-x0)<4&&Math.abs(ev.clientY-y0)<8)return; moved=true; sc0.classList.add("moving");
          x.start=Math.round(tlSndSnap(s0+(ev.clientX-x0)/pps,+x.dur||0,ev.altKey)*100)/100; sc0.style.left=(x.start*pps)+"px";
          x.lane=Math.max(0,Math.min(nl-1,tlLaneAtY(ev.clientY))); sc0.style.top=(tlG.aTop[x.lane]-tlG.aTop[0])+"px"; sc0.style.height=tlG.ah[x.lane]+"px"; };
        const up=ev=>{ window.removeEventListener("mousemove",mv); window.removeEventListener("mouseup",up); sc0.classList.remove("moving");
          if(moved){ x.lane=tlSndPickLane(a.tlAudio,x.lane,+x.start||0,+x.dur||0,x);   // 놓은 줄에 다른 소리가 겹치면 빈 줄로
            persistLocal(); tlRender(); if(tlPlaying)tlSndSync(true); } else tlSeekX(ev.clientX); };
        window.addEventListener("mousemove",mv); window.addEventListener("mouseup",up); return;
      }
      tlSndSel=null;
      const x=e.target.closest("[data-tlx]");
      if(x){ e.preventDefault(); const a=tlDoc(), i=+x.dataset.tlx; if(a&&a.timeline[i]){ a.timeline.splice(i,1); tlSel=null; persistLocal(); tlRender(); } return; }
      const c=e.target.closest("[data-tli]"); const a=tlDoc();
      tlSel=(c&&a&&a.timeline[+c.dataset.tli])?a.timeline[+c.dataset.tli].id:null;
      document.querySelectorAll("#tl .sel").forEach(el=>el.classList.remove("sel"));
      if(c)document.querySelectorAll('#tl [data-tli="'+c.dataset.tli+'"]').forEach(el=>el.classList.add("sel"));
      if(c&&c.classList.contains("tl-clip"))return;   // 클립은 끌어서 옮길 수 있게 (클릭은 click에서)
      tlSeekX(e.clientX);
      const mv=ev=>tlSeekX(ev.clientX), up=()=>{ window.removeEventListener("mousemove",mv); window.removeEventListener("mouseup",up); };
      window.addEventListener("mousemove",mv); window.addEventListener("mouseup",up);
    });
    sc.addEventListener("click",e=>{ const c=e.target.closest(".tl-clip"); if(c)tlSeekX(e.clientX); });
    sc.addEventListener("dblclick",e=>{ const c=e.target.closest("[data-tli]"); const a=tlDoc(); if(!c||!a)return;
      const it=a.timeline[+c.dataset.tli]; if(!it)return; tlStop();
      if(selectedSceneId!==it.sid)selectScene(it.sid); openSceneWorkspace(it.sid); });
    // Ctrl(⌘)+휠: 확대·축소
    // 그냥 휠: 위아래로 넘칠 게 없으면 좌우로 이동(캡컷처럼)
    sc.addEventListener("wheel",e=>{
      if(!(e.ctrlKey||e.metaKey)){ if(!e.shiftKey&&Math.abs(e.deltaY)>Math.abs(e.deltaX)&&sc.scrollHeight<=sc.clientHeight+1){ e.preventDefault(); glideX(sc,e); } return; }
      e.preventDefault(); tlZoom(tlLoadUI().pps*(e.deltaY<0?1.2:1/1.2),e.clientX); },{passive:false});
    // 확대 막대 · − · + · 맞추기
    $("#tl-zr").addEventListener("input",e=>{ const v=+e.target.value; tlZoom(TL_PPS_MIN*Math.pow(TL_PPS_MAX/TL_PPS_MIN,v/100)); });
    $("#tl-zin").addEventListener("click",()=>tlZoom(tlLoadUI().pps*1.25));
    $("#tl-zout").addEventListener("click",()=>tlZoom(tlLoadUI().pps/1.25));
    $("#tl-zfit").addEventListener("click",tlZoomFit);
    // 마우스가 있는 자리에 옅은 세로선 + 시간(눈금 위)
    const hov=$("#tl-hov");
    sc.addEventListener("mousemove",e=>{ if(document.body.classList.contains("tl-trimming")){ hov.hidden=true; return; }
      const r=sc.getBoundingClientRect(), x=e.clientX-r.left+sc.scrollLeft, t=x/tlLoadUI().pps;
      if(t<0){ hov.hidden=true; return; } hov.style.left=x+"px"; hov.style.height=sc.scrollHeight+"px"; hov.firstChild.textContent=tlFmt(t); hov.hidden=false; });
    sc.addEventListener("mouseleave",()=>{ hov.hidden=true; });
    // 타임라인 안에서 클립 끌어 순서 바꾸기
    sc.addEventListener("dragstart",e=>{ const c=e.target.closest(".tl-clip"); if(!c){ return; }
      tlDrag={from:+c.dataset.tli}; e.dataTransfer.effectAllowed="move"; try{ e.dataTransfer.setData("text/plain","tl"); }catch(_){} });
    sc.addEventListener("dragend",()=>{ tlDrag=null; tlDropEnd(); });
    // 장면·컷 카드를 끌어 오면: 접혀 있으면 펼치고, 놓을 자리를 세로선으로 보여 준다
    // 컴퓨터의 소리 파일을 끌어 오면: 놓은 자리(시간)에 소리 올리기
    const isFiles=e=>!ctDrag&&!tlDrag&&e.dataTransfer&&[...(e.dataTransfer.types||[])].includes("Files");
    tl.addEventListener("dragenter",e=>{ if(!isFiles(e))return; e.preventDefault(); if(!tlOpen())tlToggle(true); },true);
    tl.addEventListener("dragover",e=>{ if(!isFiles(e))return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect="copy"; tl.classList.add("drop-file"); },true);
    tl.addEventListener("dragleave",e=>{ if(!tl.contains(e.relatedTarget))tl.classList.remove("drop-file"); });
    tl.addEventListener("drop",e=>{ if(!isFiles(e))return; e.preventDefault(); e.stopPropagation(); tl.classList.remove("drop-file");
      let at=null, ln=null; if(tlOpen()){ const r=sc.getBoundingClientRect(); if(e.clientX>=r.left)at=Math.max(0,(e.clientX-r.left+sc.scrollLeft)/tlLoadUI().pps);
        const br=$("#tl-snd").getBoundingClientRect(); if(e.clientY>=br.top-4)ln=Math.max(0,Math.min(TL_SND_MAXLANE-1,tlLaneAtY(e.clientY))); }
      tlSndAdd(e.dataTransfer.files||[],at,ln); },true);
    const inList=e=>!!(e.target&&e.target.closest&&e.target.closest("#tl-list"));   // 전체 보기의 컷 목록 위는 놓는 곳이 아님
    tl.addEventListener("dragenter",e=>{ if(!ctDrag&&!tlDrag)return; e.preventDefault(); if(!tlOpen())tlToggle(true); });
    tl.addEventListener("dragover",e=>{ if(!ctDrag&&!tlDrag)return; if(inList(e)){ tlDropEnd(); return; } e.preventDefault();
      e.dataTransfer.dropEffect=tlDrag?"move":(e.dataTransfer.effectAllowed==="move"?"move":"copy");
      tl.classList.add("drop"); if(tlOpen())tlMarkX(tlInsertIdx(e.clientX)); });
    tl.addEventListener("dragleave",e=>{ if(!tl.contains(e.relatedTarget))tlDropEnd(); });
    tl.addEventListener("drop",e=>{
      if(!ctDrag&&!tlDrag)return; if(inList(e)){ tlDropEnd(); return; } e.preventDefault(); e.stopPropagation();
      const at=tlOpen()?tlInsertIdx(e.clientX):null; tlDropEnd();
      if(tlDrag){ const a=tlDoc(); const f=tlDrag.from; tlDrag=null; if(!a||!a.timeline[f])return;
        const [it]=a.timeline.splice(f,1); let to=at==null?a.timeline.length:at; if(to>f)to--;
        if(to===f){ a.timeline.splice(f,0,it); return; }
        a.timeline.splice(to,0,it); tlSel=it.id;
        if(a.tlAuto){ a.tlAuto=false; toast("직접 순서를 바꿔서 자동 맞춤을 껐어요."); }
        persistLocal(); tlRender(); return; }
      const it=tlItemFromDrag(ctDrag); if(!it){ toast("올릴 수 없어요(지금 연 스토리의 장면·"+cutWord()+"만 올릴 수 있어요).",true); return; }
      tlAdd([it],at);
    });
    // 높이 조절: 위쪽 가장자리를 끌기
    $("#tl-rz").addEventListener("mousedown",e=>{
      if(tlFullOn){   // 전체 보기: 타임라인 높이(위 경계를 끌기)
        e.preventDefault(); const y0=e.clientY, h0=tlFullH(); document.body.classList.add("tl-resizing");
        const mv=ev=>{ tlUI.fh=Math.max(200,Math.min(window.innerHeight-240,h0+(y0-ev.clientY))); tlReposition(); };
        const up=()=>{ window.removeEventListener("mousemove",mv); window.removeEventListener("mouseup",up); document.body.classList.remove("tl-resizing"); tlSaveUI(); tlRender(); };
        window.addEventListener("mousemove",mv); window.addEventListener("mouseup",up); return;
      }
      if(!tlLoadUI().open)return; e.preventDefault(); const y0=e.clientY, h0=tlUI.h; document.body.classList.add("tl-resizing");
      const mv=ev=>{ tlUI.h=Math.max(TL_H_MIN,Math.min(window.innerHeight-260,h0+(y0-ev.clientY))); tlReposition(); };
      const up=()=>{ window.removeEventListener("mousemove",mv); window.removeEventListener("mouseup",up); document.body.classList.remove("tl-resizing"); tlSaveUI(); tlRender(); };
      window.addEventListener("mousemove",mv); window.addEventListener("mouseup",up);
    });
    // 컷 단위 이동: 이전 컷(지금 컷 중간이면 그 컷 처음) / 다음 컷 처음으로 재생 위치를 옮긴다
    function tlJumpCut(dir){
      if(!tlSegs.length)return;
      let to;
      if(dir>0){ const s=tlSegs.find(x=>x.start>tlT+0.01); to=s?s.start:tlTotal; }
      else { let s=null; for(const x of tlSegs){ if(x.start<tlT-0.05)s=x; else break; } to=s?s.start:0; }
      tlT=Math.max(0,Math.min(tlEnd,to)); if(tlPlaying)tlSndSync(true); tlDraw(); tlFollow();
    }
    // 스페이스: 재생/멈춤, Delete: 고른 클립 빼기, ←/→: 이전·다음 컷 (전체 보기에서는 ↑/↓도). 글 입력 중에는 동작하지 않음
    document.addEventListener("keydown",e=>{
      if(!tlOpen()||e.isComposing||e.defaultPrevented)return;
      const t=e.target; if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
      if(!$("#index").classList.contains("hidden")||getComputedStyle($("#tl")).display==="none")return;   // 안 보이는 타임라인은 단축키도 받지 않는다
      if(!e.altKey){   // 확대·축소: Ctrl +/- · 맞추기: Shift+Z
        if((e.ctrlKey||e.metaKey)&&(e.key==="="||e.key==="+")){ e.preventDefault(); tlZoom(tlLoadUI().pps*1.25); return; }
        if((e.ctrlKey||e.metaKey)&&(e.key==="-"||e.key==="_")){ e.preventDefault(); tlZoom(tlLoadUI().pps/1.25); return; }
        if(e.shiftKey&&!e.ctrlKey&&!e.metaKey&&e.code==="KeyZ"){ e.preventDefault(); tlZoomFit(); return; }
      }
      if(!e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&tlSegs.length&&!document.querySelector("#confirm.show,#settings.show,#lightbox.show,#sbup.show,#shot-region.show,#cloudwelcome.show")){
        const k=e.key, d=k==="ArrowRight"?1:k==="ArrowLeft"?-1:(tlFullOn&&k==="ArrowDown")?1:(tlFullOn&&k==="ArrowUp")?-1:0;
        if(d){ e.preventDefault(); tlJumpCut(d); return; }
      }
      if(e.code==="Space"&&tlEnd){ e.preventDefault(); tlPlaying?tlStop():tlPlay(); }
      else if((e.key==="Delete"||e.key==="Backspace")&&tlSndSel){ e.preventDefault(); tlSndRemove(tlSndSel); }
      else if((e.key==="Delete"||e.key==="Backspace")&&tlSel){ const a=tlDoc(); const i=a?a.timeline.findIndex(x=>x.id===tlSel):-1;
        if(i>=0){ e.preventDefault(); a.timeline.splice(i,1); tlSel=null; persistLocal(); tlRender(); } }
    });
    // Esc: 전체 보기 닫기. 확인 창·설정·캡처 같은 다른 창이 떠 있으면 그 창이 먼저 닫히게 둔다(먼저 살펴야 해서 capture 단계).
    window.addEventListener("keydown",e=>{
      if(!tlFullOn||e.key!=="Escape"||e.isComposing)return;
      const t=e.target; if(t&&(t.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))return;
      if(document.querySelector("#confirm.show,#settings.show,#lightbox.show,#sbup.show,#shot-region.show,#cloudwelcome.show")||!$("#shot-ask").hidden)return;
      e.preventDefault(); tlFull(false);
    },true);
    window.addEventListener("resize",tlSoon);
    tlRender();
    // 새로고침 전에 전체 보기였으면 다시 전체 보기로
    try{ const r=JSON.parse(sessionStorage.getItem((window.EPI_TRIAL&&EPI_TRIAL.routeKey)||"epicrew.route.v1")||"null"); if(r&&r.tlf)tlFull(true); }catch(_){}
  })();
  /* ===== 세 묶음 메뉴와 새 화면 (2026-12-22 절충안) =====
     메뉴: 1차(아이콘 줄) = 기획 · 스토리 · 어셋 · 라이브러리 · 휴지통, 2차(옆 목록) = 고른 묶음의 메뉴와 목록(renderTree)
     - 스토리 = 시나리오 + 장면 리스트(카드/목록 보기, scView). 스토리보드는 컷 아래에 타임라인(#tl)이 붙는다.
     - 새 화면 세 개(기획 plan · 장면 정리 table · 영상 생성 video)는 #mpage 하나를 나눠 쓴다. 다른 화면을 열면 mpClose()로 닫힌다.
     - 타임라인은 스토리보드 화면에서만 보인다. 다른 화면으로 가면 재생을 멈춘다(navSync).
     새 데이터는 칸만 더한다(옛 앱은 모르는 칸을 그대로 지켜 준다):
       projectMeta.intent / synopsis / … (아래 '기획') / props[]   기획 글, 소품 어셋
       scene.props / propsOff (쉼표 글자)                     장면 소품, 자동으로 잡힌 소품 중 뺀 것
       cut.vids[{id,mid,name,type,size,ts}] / vidSel          예전 컷 영상. 파일은 Store 키 epicrew_media.<mid>
       cut.cid, scene.vg                                       영상 생성 노드(아래 '영상 생성 (노드 방식)') */
  var mpView="", docSec="story", scSec="board", vdScene=null, navLast="", stId=null, stSel=null, stRaf=0, vdUp=null;
  function icSvg(k){ return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+navIc(k)+'</svg>'; }
  // 메뉴 아이콘. r- 로 시작하는 것은 1차 메뉴
  function navIc(k){ return {
    home:'<rect x="3.5" y="3.5" width="7" height="9" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.5"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.5"/>',
    plan:'<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 3h6v3.4H9zM8.8 11.5h6.4M8.8 15.5h4.2"/>',
    "r-plan":'<path d="M9.5 18h5M10.5 21h3"/><path d="M8.5 15a6 6 0 1 1 7 0c-.6.5-1 1.1-1 1.8h-5c0-.7-.4-1.3-1-1.8z"/>',
    story:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
    board:'<rect x="3" y="3.5" width="8" height="6" rx="1.2"/><rect x="3" y="14" width="8" height="6" rx="1.2"/><path d="M14.5 5h6.5M14.5 8h4M14.5 15.5h6.5M14.5 18.5h4"/>',
    video:'<rect x="2.5" y="6" width="13" height="12" rx="2.2"/><path d="M15.5 10.8 21.5 7.5v9l-6-3.3z"/>',
    looks:'<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 2-.9 2-1.9 0-1.3-1-1.6-1-2.7 0-.9.7-1.5 1.7-1.5h2.1c2.1 0 3.7-1.5 3.7-3.7 0-4-3.8-7.2-8.5-7.2z"/><path d="M7.5 12.5v.01M9 8.3v.01M13.5 7.2v.01M17 9.8v.01" stroke-width="2.4"/>',
    char:'<circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/>',
    loc:'<path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/>',
    prop:'<path d="M12 3 4 7.3v9.4L12 21l8-4.3V7.3z"/><path d="M4 7.3l8 4.2 8-4.2M12 11.5V21"/>',
    "r-story":'<path d="M12 6.5C10.3 5 7.8 4.5 3.5 4.5v13.5c4.3 0 6.8.5 8.5 2 1.7-1.5 4.2-2 8.5-2V4.5c-4.3 0-6.8.5-8.5 2zM12 6.5V20"/>',
    "r-asset":'<circle cx="8.5" cy="8" r="3.2"/><path d="M2.5 19.5a6 6 0 0 1 11-3.3"/><path d="M18 20.5s3.5-3.2 3.5-5.8a3.5 3.5 0 0 0-7 0c0 2.6 3.5 5.8 3.5 5.8z"/><path d="M18 14.7v.01"/>',
    "r-files":'<path d="M3 7.5a2 2 0 0 1 2-2h4.2l2 2.2H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    "r-trash":'<path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l.9 12.1a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.5 7"/><path d="M10 11v6M14 11v6"/>',
    "r-home":'<path d="M3 11.2 12 4l9 7.2"/><path d="M5 9.8V20h14V9.8"/><path d="M9.5 20v-5h5v5"/>',
    "r-aichat":'<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.3 0-2.6-.3-3.7-.8L4 21l1.4-4.5A8.5 8.5 0 1 1 21 12z"/>',
    "r-settings":'<circle cx="12" cy="12" r="3.2"/><path d="M19.4 13a7.7 7.7 0 0 0 0-2l1.8-1.3-1.8-3.1-2.1.8a7.5 7.5 0 0 0-1.8-1L15 3H9l-.4 2.4a7.5 7.5 0 0 0-1.8 1l-2.1-.8-1.8 3.1L4.6 11a7.7 7.7 0 0 0 0 2l-1.8 1.3 1.8 3.1 2.1-.8a7.5 7.5 0 0 0 1.8 1L9 21h6l.4-2.4a7.5 7.5 0 0 0 1.8-1l2.1.8 1.8-3.1z"/>'}[k]||""; }
  function pgShown(id){ const e=$("#"+id); return !!(e&&e.classList.contains("show")); }
  // 지금 보고 있는 자리 → {sec: plan|story|board|video|"" , tab}
  function navKey(){
    if(!$("#index").classList.contains("hidden"))return {sec:"",tab:""};
    if(mpView)return mpView==="video"||mpView==="board"||mpView==="plan"||mpView==="idea"?{sec:mpView,tab:""}:{sec:"story",tab:mpView};
    if(["planpage","castpage","locpage","trashpage","filepage","lookpage"].some(pgShown))return {sec:"",tab:""};
    return pgShown("sw")?{sec:"board",tab:""}:{sec:"story",tab:"scn"};
  }
  function navSync(){
    const k=navKey(), inn=$("#index").classList.contains("hidden"), s=k.sec+"/"+k.tab+"/"+menuKey()+inn; if(s===navLast)return; navLast=s;
    if(k.sec==="board")tlSoon(); else if(tlPlaying)tlStop();   // 타임라인은 콘티에서만 보인다(보일 때 크기를 다시 잰다)
    const on=k.sec==="plan";
    document.body.classList.toggle("vt-on",inn);
    renderTree(); if(typeof updateAiCtx==="function")updateAiCtx();
    if(bootInitDone&&on&&k.tab==="scn"&&!editingSceneId)renderScenes();   // 어셋에서 바꾼 그림이 장면 카드 이름표에도 바로 보이게
  }
  /* ===== 위쪽 화살표 메뉴 = 제작 순서 (2026-12-30 사용자 결정: 아이디어 | 스토리 → 어셋(예전 이름 비주얼) → 콘티 → 필름) =====
     화살표는 메뉴이자 순서다. 언제든 아무 칸이나 눌러 갈 수 있고, 오른쪽 흰 버튼은 '다음 할 일' 하나만 보여 준다.
     상태는 저장하지 않고 작품 내용에서 센다. 저장하는 것은 두 가지뿐:
       scene.ok (예전 확정 버튼으로 확정한 때. 컷이 통째로 바뀌면 지워진다) / projectMeta.noSheet (시트 없이 만들기로 함) */
  const FLOW=[["idea","아이디어"],["story","스토리"],["visual","어셋"],["board","콘티"],["video","필름"]];
  function flowFilm(sc,arr){ const g=sc.vg&&sc.vg.nodes, on=arr.filter(c=>!c.off); if(!on.length)return false;
    if(g&&g.length){ const f=g.filter(n=>vgInFin(n,arr)); return f.length>0&&f.every(vgCur); }
    return on.every(c=>(c.vids||[]).length); }
  function flowHasVid(sc,arr){ return ((sc.vg&&sc.vg.nodes)||[]).some(n=>(n.vids||[]).length)||arr.some(c=>(c.vids||[]).length); }
  // 콘티를 마친 장면: 켜 둔 컷마다 그림이 있거나 이미 영상을 만든 장면. 확정 버튼은 없앴다(2026-12-31 사용자 요청. 예전에 확정한 sc.ok는 그대로 인정)
  function flowConti(sc,arr){ return arr.length>0&&(!!sc.ok||flowHasVid(sc,arr)||arr.some(c=>!c.off)&&arr.every(c=>c.off||!!tlPic(c))); }
  // 이 장면들에 나오는 인물·장소 → [{kind,name,x}] (x = 등록된 시트, 없으면 null)
  function flowSheets(list){ const out=new Map(), add=(kind,x,name)=>{ const k=x?x.id:kind+":"+name; if(!out.has(k))out.set(k,{kind,name:x?x.name:name,x}); };
    list.forEach(sc=>{ const a=sceneAssets(sc); a.chars.forEach(x=>add("char",x)); a.missing.forEach(n=>add("char",null,n));
      const l=String(sc.location||"").trim(); if(a.loc)add("loc",a.loc); else if(l)add("loc",null,l); });
    return [...out.values()]; }
  function flowNoPic(o){ return !(o.x&&(o.x.img||o.x.svg)); }
  function flowAskSheet(sc){ return projectMeta.noSheet?0:flowSheets([sc]).filter(flowNoPic).length; }
  function flowTasks(f){ return ctasks.filter(t=>t.projectId===curProjectId&&(t.status==="draft"||t.status==="pending")&&f(t)); }
  async function flowMakeSheets(need){
    if(!(await ctNeedCloud()))return;
    need.forEach(o=>{ if(!o.x){ assetAdd(o.kind,o.name); o.x=assetMatch(assetList(o.kind),o.name); } }); persistLocal();
    if(!/^(char|loc|prop)$/.test(menuKey()))flowGo("visual"); for(const o of need)if(o.x)await delegateAssetImg(o.kind,o.x);
  }
  // 화살표를 눌러 이동. 어셋은 마지막에 보던 것(캐릭터·로케이션·소품·룩)
  function flowGo(k){
    railPick=null; cpClose(); aeCur=null; if(g3)g3Close();
    if(k==="visual"){ goAssetMenu(flowGo.vis||"char"); return; }
    if(k==="idea"){ if(mpView==="idea"){ renderTree(); return; } flowLeave(); navGo("idea"); return; }
    if(navKey().sec===k){ if(k==="video")vgHome(); renderTree(); return; }
    treeGo(activeId,k,()=>{ flowLeave(); navGo(k); });
  }
  function flowLeave(){ mpClose(); navLeave();
    [["castpage",closeCastPage],["locpage",closeLocPage],["trashpage",closeTrashPage],["filepage",closeFilePage],["lookpage",closeLookPage],["planpage",closePlanPage]].forEach(([p,f])=>{ if(pgShown(p))f(); }); }
  function flowSoon(){ if(!flowSoon.r)flowSoon.r=requestAnimationFrame(()=>{ flowSoon.r=0; renderFlow(); }); }
  /* ===== 새 틀 (2026-12-30 순서 중심 전체 화면) =====
     자리: 위(#ntop) = 지금 단계(작품 준비 | 장면마다), 왼쪽(#fside) = 장면 목록(장면마다 하는 콘티·필름에서만), 가운데 = 작업, 오른쪽(#aipanel) = AI에게 맡길 일(평소에는 닫힘).
     가운데 맨 위(#nhead) = 제목 한 줄 + 설명 한 줄 + 흰 버튼 하나. 흰 버튼은 언제나 '지금 이 화면'의 다음 할 일이다(headInfo).
     할 일이 담겨 있고 목록이 열려 있으면 '전달하기'가 흰 버튼이 되고 여기 버튼은 테두리만 남는다. */
  const NI=k=>'<svg class="ni" viewBox="0 0 24 24" aria-hidden="true">'+({down:'<path d="m7 10 5 5 5-5"/>',list:'<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01" stroke-width="2.6"/>',play:'<path d="M8 5.5v13l10-6.5z"/>',
    dash:navIc("home"),file:navIc("r-files"),bin:navIc("r-trash"),home:navIc("r-home"),set:navIc("r-settings"),look:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>',ok:'<path d="M6 12.5l4 4 8-9"/>',ex:'<path d="M14 5h5v5M19 5l-8 8M10 6H6v12h12v-4"/>',copy:'<path d="M20 11a8 8 0 1 0-2.3 6M20 5v6h-6"/>'}[k]||"")+'</svg>';
  let flowHTML="", headHTML="", lineHTML="", headAct=null;
  const flowView=k=>/^(char|loc|prop|looks)$/.test(k)?"visual":k==="plan"?"idea":k;
  function flowDone(){
    const arr=sc=>cutsByScene[sc.id]||[], N=scenes.length, sh=flowSheets(scenes);
    return {story:N>0,visual:sh.length>0&&!sh.some(flowNoPic),board:N>0&&scenes.every(s=>flowConti(s,arr(s))),video:N>0&&scenes.every(s=>flowFilm(s,arr(s)))};
  }
  // 작품을 열면 하던 단계로. 아무것도 없는 작품은 아이디어부터
  function flowOpen(){
    enterWorkspace(); flowLeave(); const d=flowDone(), arr=x=>cutsByScene[x.id]||[], next=!sceneAt()&&scenes.find(x=>d.board?!flowFilm(x,arr(x)):!flowConti(x,arr(x)));
    if(next)atScene[activeId]=next.id; const any=scenes.some(s=>(cutsByScene[s.id]||[]).length);
    flowGo(!scenes.length?((editor.value||"").trim()?"story":"idea"):!any?(d.visual||projectMeta.noSheet?"board":"story"):!d.board||fmt().noVideo?"board":"video");
  }
  function renderFlow(){
    const el=$("#vtabs"); if(!el||!bootInitDone||!$("#index").classList.contains("hidden"))return;
    if(cp&&!pgShown("sw"))cpClose();
    const key=menuKey(), view=flowView(key), w=ctDrafts().length, run=ctasks.some(t=>t.status==="pending"||t.status==="done"), a=active();
    if(view==="visual")flowGo.vis=key; if(view==="idea")flowGo.idea=key;
    // 두 묶음: 작품에 한 번 하는 일 | 장면마다 하는 일. 왼쪽 장면 목록은 둘째 묶음에서만 나온다(2026-12-30 사용자 결정)
    const tip={idea:"글과 사진, 영상을 붙여 두는 보드예요. AI가 늘 참고해요",story:"시나리오를 쓰고 장면으로 나눠요",visual:"인물·장소·소품의 모습과 룩을 정해요",board:"장면을 "+cutWord()+"으로 나누고 그림을 만들어요",video:cutWord()+"을 영상으로 만들고 이어 봐요"};
    const fb=l=>l.filter(f=>f[0]!=="video"||!fmt().noVideo).map(([k,l])=>'<button data-flow="'+k+'"'+(view===k?' aria-current="step"':"")+' data-tip="'+tip[k]+'" aria-description="'+tip[k]+'">'+l+'</button>').join(""), h='<div role="group" aria-label="작품 준비"><i>작품 준비</i>'+fb(FLOW.slice(0,3))+'</div><div role="group" aria-label="장면마다"><i>장면마다</i>'+fb(FLOW.slice(3))+'</div>';
    const t='<span>'+esc((projectTitle||"").trim()||"제목 없는 작품")+'</span>'+NI("down"), ep=$("#nepk"), epH=epMany()&&/^(board|video)$/.test(key)?epPick():"";
    ep.hidden=!epH; if(ep.innerHTML!==epH&&ep.dataset.h!==epH){ ep.dataset.h=epH; ep.innerHTML=epH; }
    const j=(run?'<i class="nspin"></i>':NI("list"))+'할 일'+(w?'<b>'+w+'</b>':"");
    if(h+t+j!==flowHTML||!el.firstChild){ flowHTML=h+t+j; el.innerHTML=h; $("#nproj").innerHTML=t; $("#ntodo").innerHTML=j; }
    $("#ntodo").setAttribute("aria-expanded",!aiPanel.collapsed);
    document.body.dataset.view=g3?"g3":key; $("#nrail").querySelectorAll("button").forEach(b=>b.toggleAttribute("aria-current",b.dataset.w===key||b.dataset.w==="files"&&libOn()||b.dataset.w==="home"&&dashShown()||b.dataset.w==="trash"&&!!binOn&&innerWidth>900)); const ns=/^(story|home|trash)$/.test(key)||key==="files"&&!projectFiles.folders.length; if(ns!==document.body.classList.contains("no-side")){ document.body.classList.toggle("no-side",ns); if(!aiPanel.collapsed&&aiShownW()!==parseInt(document.documentElement.style.getPropertyValue("--aiw")))applyAiPanel(); }   // 왼쪽 목록이 나오면 할 일 폭을 줄여서라도 가운데를 지킨다
    renderHead(); renderLine();
  }

  /* ----- 가운데 맨 위 줄 -----
     {t 제목, d 설명, x:[[글자, 할 일, 속성]…] 보조 버튼, p:[글자, 할 일] 흰 버튼, wait: 이미 맡긴 일이 있으면 그 상태} */
  const AI_="✦ ";
  function headWait(ts){ return ts.length?ts.some(t=>t.status==="draft")?"할 일에 담았어요":"Claude가 만드는 중":""; }
  function headInfo(){
    const key=menuKey(), cw=cutWord(), arr=sc=>cutsByScene[sc.id]||[], sum=sc=>String(sc.summary||sc.description||"").replace(/\s+/g," ").trim(), sec=l=>vgSec(l.filter(c=>!c.off)), toStory=["스토리로 →",()=>flowGo("story")];
    if(g3)return null;
    if(key==="idea")return {t:"아이디어 보드",d:"여기 붙인 글과 사진, 영상은 AI가 늘 참고해요",p:toStory};
    if(key==="plan")return {t:"기획",d:"아는 것만 채워도 돼요. 적은 내용은 AI가 늘 참고해요",p:toStory};
    if(key==="home")return {t:"대시보드",d:"작품을 한눈에 보는 화면이에요"};
    if(key==="files")return {t:"라이브러리",d:"모든 작품에서 함께 쓰는 파일이에요"};
    if(key==="trash")return {t:"휴지통",d:"지운 것을 되살릴 수 있어요"};
    if(key==="story"){
      const ts=flowTasks(t=>(t.kind==="scenes"||t.kind==="draft")&&(!t.docId||t.docId===activeId)), has=!!(editor.value||"").trim();
      return {t:"시나리오",ep:epMany(),d:scenes.length?"":has?"아직 장면으로 나누지 않은 글이에요":"글을 쓰면 장면이 저절로 나뉘어요",p:scenes.length?["어셋으로 →",()=>flowGo("visual")]:has?[AI_+"장면으로 나누기",()=>btnAnalyze.click()]:null,wait:scenes.length?"":headWait(ts)}; }
    if(/^(char|loc|prop|looks)$/.test(key)){
      if(key!=="looks"&&aeCur&&aeOk(aeCur)){ const x=assetFind(aeCur.kind,aeCur.id);
        return {t:x.name||asWord(aeCur.kind),d:(x.prompt||"").split("\n")[0]||"어떤 모습인지 적어 주세요",x:[["목록으로",aeBack]],p:[AI_+"시트 "+(x.img?"다시 ":"")+"만들기",()=>delegateAssetImg(aeCur.kind,x)],wait:headWait(flowTasks(t=>t.kind==="assetimg"&&t.assetId===x.id))}; }
      const need=flowSheets(scenes).filter(flowNoPic), of=k=>need.filter(o=>o.kind===k), mine=of(key), ts=flowTasks(t=>t.kind==="assetimg"&&mine.some(o=>o.x&&o.x.id===t.assetId)), left=mine.filter(o=>!o.x||!ts.some(t=>t.assetId===o.x.id)), other=key==="char"&&of("loc").length?["loc","로케이션"]:key==="loc"&&of("char").length?["char","캐릭터"]:null;
      return {t:({char:"캐릭터",loc:"로케이션",prop:"소품",looks:"룩 가이드"})[key],d:({char:"이름이 나오는 "+cw+"마다 이 모습으로 그려요",loc:"이 장소가 나오는 "+cw+"마다 똑같이 그려요",prop:"모든 "+cw+"에서 같은 모양으로 그려요",looks:"작품 전체의 빛과 색을 정해요"})[key],
        x:key==="looks"?[]:[["직접 추가",()=>{ assetAdd(key,""); persistLocal(); const l=assetList(key); aeOpen(key,l[l.length-1].id); const i=$("#cst-view .ae-in"); if(i){ i.focus(); i.select(); } }]],
        p:!scenes.length?toStory:left.length?[AI_+"시트 "+left.length+"장 만들기",()=>flowMakeSheets(left)]:mine.length?["콘티로 →",()=>flowGo("board")]:other?[other[1]+"으로 →",()=>goAssetMenu(other[0])]:["콘티로 →",()=>flowGo("board")],
        wait:mine.length&&!left.length?headWait(ts):""}; }
    const film=key==="video", sc=scenes.find(s=>s.id===(film?vdScene:swSceneId));
    if(!sc)return {t:film?"필름":"콘티",d:"",p:toStory};
    const a=arr(sc), head={t:scNo(sc.number)+" "+stripSlug(sc.title),d:sum(sc)+(a.length?(sum(sc)?" · ":"")+sec(a)+"초":"")};
    if(!film){
      if(cp){ const i=swCutArr().indexOf(cp.cut), b=cpEl.querySelector(".cp-main"), step=k=>()=>{ const q=cpEl.querySelector('[data-cp="'+k+'"]'); if(q)q.click(); };
        return {t:scNo(sc.number)+" · "+cutNo(cp.cut.number),d:cp.cut.description||"",x:[["← 이전",step("prev"),i<=0?"off":""],["다음 →",step("next"),i>=a.length-1?"off":""],["목록으로",cpClose]],p:b?[b.textContent,()=>b.click()]:null,wait:(p=>p&&(p.status!=="draft"||!cpStage().versions.length)?headWait([p]):"")(vgPicTask(sc,cp.cut))}; }
      if(!a.length){ const t=sbCutsTask(sc); return Object.assign(head,{p:[AI_+cw+" 만들기",()=>{ selectedSceneId=sc.id; delegateCuts(); }],wait:headWait(t?[t]:[])}); }
      const bare=g3Bare(a).length, sel=()=>a.map((c,i)=>i).filter(i=>!a[i].off);
      head.view=true; head.x=[["장면 정보",()=>{ siOpen=!siOpen; renderSceneInfo(); renderHead(); },siOpen?"on":""],["더 보기",e=>nMenu(e,[bare?["빈 "+cw+" "+bare+"개 3D로 채우기",()=>g3Fill(sc.id)]:null,["그림 파일 올리기",()=>sbUpPick(null)],["프롬프트 만들기",()=>imgPromptRoute(sel(),e,"이 장면 "+cw+" "+sel().length+"개 프롬프트")],[cw+" 새로 나누기",()=>{ selectedSceneId=sc.id; delegateCuts(); }],["타임라인 열기",()=>tlFull(true)],["콘티 파일로 내보내기",()=>$("#sw-export").click()]].filter(Boolean)),"menu"]];
      return head; }
    if(!a.some(c=>!c.off))return Object.assign(head,{p:["콘티로 →",()=>openSceneWorkspace(sc.id)]});
    if(vgOpen||vgCutAt){ const y=vgCtx(); if(y&&y.sc===sc){ const c=!!vgCutAt, l=c?a:vgOrder(y.g,a), i=l.findIndex(k=>c?k.cid===vgCutAt:k.id===vgOpen), n=l[i], id=k=>c?k.cid:k.id, go=d=>()=>{ if(l[i+d])vgStep(c?"c":"v",id(l[i+d])); };
      if(n){ const v=!c&&vgView(n); return {t:c?scNo(sc.number)+" · "+cutNo(n.number):vgNm(i)+" · "+verLabel(v?n.vids.indexOf(v)+1:n.vids.length+1),d:head.t,
        x:[!c&&(vgUndos[sc.id]||[]).length?["되돌리기",vgUndo]:null,["← 이전",go(-1),i?"":"off"],["다음 →",go(1),i<l.length-1?"":"off"],[c&&vgCutIn?"영상으로":"목록으로",vgShut]].filter(Boolean)}; } } }
    const g=vgGet(sc,a), full=vgOrder(g,a).filter(n=>vgInFin(n,a)), no=full.filter(n=>!vgCur(n)), left=no.filter(n=>!vgTask(sc,n,a)&&!veTask(sc,n)), undo=(vgUndos[sc.id]||[]).length;
    head.x=[undo?["되돌리기",vgUndo]:null,["더 보기",e=>nMenu(e,[["영상 칸 추가",()=>$(".vs-add [data-vgadd]")&&$(".vs-add [data-vgadd]").click()],["타임라인 열기",()=>{ openSceneWorkspace(sc.id); navSync(); setTimeout(()=>tlFull(true),60); }]]),"menu"]].filter(Boolean);
    if(no.length){ head.p=[AI_+(no.length<full.length?"남은 ":"")+"영상 "+(left.length||no.length)+"개 만들기",()=>{ vgCtx(true); vgAsk(left.map(n=>n.id)); }]; head.wait=left.length?"":headWait(no.map(n=>vgTask(sc,n,a)||veTask(sc,n)).filter(Boolean)); return head; }
    const i=scenes.indexOf(sc), k=scenes.slice(i+1).concat(scenes.slice(0,i)).find(s=>!flowFilm(s,arr(s)));
    head.p=k?["다음 장면 "+scNo(k.number)+" →",()=>{ if(arr(k).some(c=>!c.off)){ atScene[activeId]=k.id; navGo("video"); renderTree(); } else openSceneWorkspace(k.id); }]:["작품 이어 보기",()=>linePlay(true)];
    return head;
  }
  function renderHead(){
    const el=$("#nhead"); if(!el)return; siWin(); const o=headInfo(); el.hidden=!o; if(!o){ headHTML=""; return; } el.classList.toggle("ln",/^(board|video)$/.test(menuKey()));
    headAct=o; const soft=ctDrafts().length&&!aiPanel.collapsed;
    const key=menuKey(), h='<div>'+'<h1>'+(o.ep?'<button class="nepk" data-eppick aria-haspopup="true" aria-label="'+fpA(unitGroupLabel())+' 고르기">'+epPick()+'</button>':esc(o.t))+'</h1>'+(o.d?'<p title="'+fpA(o.d)+'">'+esc(o.d)+'</p>':"")+'</div>'+(o.view?'<span class="nview" role="group" aria-label="보기">'+[["card","dash","카드로 보기"],["list","list","목록으로 보기"]].map(v=>'<button data-hv="'+v[0]+'" aria-pressed="'+(sbView===v[0])+'" aria-label="'+v[2]+'" title="'+v[2]+'">'+NI(v[1])+'</button>').join("")+'</span>':"")+(o.x||[]).map((b,i)=>'<button class="nb bare'+(b[2]==="on"?" on":"")+'" data-hx="'+i+'"'+(b[2]==="off"?" disabled":"")+(b[2]==="menu"?' aria-haspopup="true"':"")+'>'+esc(b[0])+(b[2]==="menu"?NI("down"):"")+'</button>').join("")+
      (o.wait?'<button class="nb" disabled>'+o.wait+'</button>':o.p?'<button class="nb'+(soft?"":" go")+'" data-hp="1">'+esc(o.p[0])+'</button>':"");
    if(h!==headHTML||!el.firstChild){ headHTML=h; el.innerHTML=h; }
  }
  $("#nhead").addEventListener("click",e=>{ const hv=e.target.closest("[data-hv]"); if(hv){ sbView=hv.dataset.hv; try{ Store.setItem("epicrew_sbview.v1",sbView); }catch(_){} renderSBBoard(); renderHead(); return; } const x=e.target.closest("[data-hx]"); if(!headAct)return; if(x){ const b=headAct.x[+x.dataset.hx]; if(b)b[1](x); } else if(e.target.closest("[data-hp]")&&headAct.p)headAct.p[1](); });
  $("#vtabs").addEventListener("click",e=>{ const g=e.target.closest("[data-flow]"); if(g)flowGo(g.dataset.flow); });
  $("#ntodo").addEventListener("click",()=>{ if(aiPanel.collapsed)openTodo(); else { aiPanel.collapsed=true; aiSave(); applyAiPanel(); } });

  // 작은 펼침 목록. list = [[글자, 할 일]…]
  function nMenu(btn,list){
    const m=$("#npop"); if(m.classList.contains("show")){ m.classList.remove("show"); return; }
    m.innerHTML=list.map((x,i)=>'<button data-i="'+i+'">'+esc(x[0])+'</button>').join(""); m.classList.add("show");
    const r=btn.getBoundingClientRect(); m.style.top=(r.bottom+6+m.offsetHeight>innerHeight-8?Math.max(8,r.top-6-m.offsetHeight):r.bottom+6)+"px"; m.style.left=Math.max(8,Math.min(r.left,innerWidth-m.offsetWidth-8))+"px";
    m.onclick=e=>{ const b=e.target.closest("[data-i]"); if(!b)return; m.classList.remove("show"); list[+b.dataset.i][1](); };
  }
  /* 왼쪽 위 = 작품 제목만. 화(에피소드)는 화마다 다른 화면에서만 고른다: 콘티·필름은 장면 목록 맨 위(#nepk), 스토리는 가운데 맨 위 이름 자리(2026-12-31 사용자: 함께 있으니 복잡해 보인다).
     화가 하나뿐인 작품은 고를 것이 없어 이름을 숨기고, 새 화 만들기는 작품 제목 메뉴에 둔다. */
  function epMany(){ return scenarios.length>1||fmt().unit==="화"; }
  function epPick(){ return '<span>'+esc(epLabel(active()))+'</span>'+NI("down"); }
  // 펼침 목록 하나를 두 곳에서 쓴다. ep = 화 고르기, 아니면 작품 제목 메뉴
  function workMenu(on,ep){
    const m=$("#nmenu"), pk=[...document.querySelectorAll("[data-eppick]")].find(x=>x.offsetWidth), b=ep&&pk||$("#nproj"); m.classList.toggle("show",on); m.dataset.ep=on&&ep?"1":""; document.querySelectorAll("#nproj,[data-eppick]").forEach(x=>x.setAttribute("aria-expanded",!!on&&x===b)); if(!on)return;
    { const r=b.getBoundingClientRect(), q=ep&&pk; m.style.left=q?Math.max(8,Math.min(r.left,innerWidth-268))+"px":""; m.style.top=q?r.bottom+4+"px":""; m.style.maxHeight=q?innerHeight-r.bottom-14+"px":""; }
    const it=(k,i,t)=>'<button data-w="'+k+'">'+NI(i)+'<span>'+t+'</span></button>', light=window.EpiTheme&&EpiTheme.get()==="light", u=unitGroupLabel();
    // 대시보드~화면 모드는 왼쪽 아이콘 줄(#nrail)에 있다. 아이콘 줄이 없는 좁은 화면에서만 여기에 보인다(.nw)
    const eps=scenarios.map(d=>'<div class="nep">'+(renamingDocId===d.id?'<input class="docname-edit" autocomplete="off" placeholder="'+esc(unitNoLabel(epNo(d)))+'">':'<button data-epgo="'+fpA(d.id)+'">'+(d.id===activeId?NI("ok"):'<i></i>')+'<span>'+esc(epLabel(d)||unitNoLabel(epNo(d)))+'</span></button>')+
        '<button class="nepm" data-docmenu="'+fpA(d.id)+'" aria-label="'+fpA(epLabel(d))+' 메뉴" title="이름·순서·삭제">⋯</button></div>').join("")+'<button data-w="add"><i>＋</i><span>새 '+esc(u)+'</span></button>'; if(ep){ m.innerHTML=eps; return; }
    m.innerHTML=(epMany()?"":eps+'<hr>')+'<div class="nw">'+
      it("home","dash","대시보드")+it("files","file","라이브러리")+it("trash","bin","휴지통")+'<hr></div>'+it("list","home","다른 작품 열기")+'<div class="nw">'+it("set","set","설정")+it("look","look",light?"다크 모드로":"라이트 모드로")+'</div>'+
      (window.EPI_TRIAL?'<hr><p>시험판이에요. 지금 쓰는 앱의 작품은 바뀌지 않아요.</p>'+it("copy","copy","작품 다시 가져오기")+it("real","ex","지금 쓰는 앱으로"):"");
  }
  if(window.EPI_TRIAL){ const d=document.createElement("div"); d.className="idx-trial"; d.innerHTML='<span>시험판이에요. 지금 쓰는 앱의 작품을 복사해 왔고, 여기서 바꿔도 원래 작품은 그대로예요.</span><button class="nb sm">작품 다시 가져오기</button><button class="nb sm">지금 쓰는 앱으로</button>';
    const b=d.querySelectorAll("button"); b[0].onclick=trialRecopy; b[1].onclick=()=>{ location.href="../"; }; $("#index").prepend(d); }
  $("#nproj").addEventListener("click",()=>workMenu(!$("#nmenu").classList.contains("show")||!!$("#nmenu").dataset.ep));
  document.addEventListener("click",e=>{ if(e.target.closest("[data-eppick]"))workMenu(!$("#nmenu").classList.contains("show")||!$("#nmenu").dataset.ep,true); });
  $("#nmenu").addEventListener("click",e=>{
    const mo=e.target.closest("[data-docmenu]"), g=e.target.closest("[data-epgo]"), w=e.target.closest("[data-w]");
    if(mo){ e.stopPropagation(); openDocMenu(mo,mo.dataset.docmenu); return; }
    if(g){ workMenu(false); if(g.dataset.epgo!==activeId)goDoc(g.dataset.epgo); return; }
    if(!w)return; workMenu(false); workGo(w.dataset.w);
  });
  function workGo(k){
    if(k==="add"){ flowLeave(); addScenario(); navSync(); }
    else if(k==="home"){ if(innerWidth>900)dashShow(!dashOn); else goAssetMenu("home"); } else if(k==="files"){ if(innerWidth>900)libShow(!libOn()); else { fpFolder=null; openFilePage(); } } else if(k==="trash"){ if(innerWidth>900)binShow(!binOn); else openTrashPage(); }
    else if(k==="list")goIndex(); else if(k==="set")openSettings(); else if(k==="look")EpiTheme.set(EpiTheme.get()==="light"?"dark":"light");
    else if(k==="copy")trialRecopy(); else if(k==="real")location.href="../";
  }
  // 왼쪽 목록 폭: 경계선을 끌어 조절(두 번 누르면 처음 폭). 가운데 작업 화면은 늘 560 이상 남긴다. --S 하나로 모든 화면 자리가 따라온다
  (function(){
    const g=$("#side-gut"), KEY="epicrew_side.v1", DEF=232; if(!g)return; let w=+Store.getItem(KEY)||DEF, d=null;
    const clamp=(v,ai)=>Math.round(Math.max(180,Math.min(480,innerWidth-56-560-ai,v))), put=v=>{ document.documentElement.style.setProperty("--S",v+"px"); applyAiPanel(); };
    const fit=()=>{ if(w===DEF){ if(document.documentElement.style.getPropertyValue("--S")){ document.documentElement.style.removeProperty("--S"); applyAiPanel(); } } else put(clamp(w,aiPanel.collapsed?0:300)); }, set=v=>{ w=v; put(v); }, save=()=>{ try{ Store.setItem(KEY,String(w)); }catch(_){} }, now=()=>$("#fside").offsetWidth;
    g.addEventListener("pointerdown",e=>{ if(e.button)return; e.preventDefault(); g.setPointerCapture(e.pointerId); d={x:e.clientX,w:now()}; g.classList.add("active"); document.body.classList.add("col-drag"); });
    g.addEventListener("pointermove",e=>{ if(d)set(clamp(d.w+e.clientX-d.x,aiShownW())); });
    const end=()=>{ if(!d)return; d=null; g.classList.remove("active"); document.body.classList.remove("col-drag"); save(); }; g.addEventListener("pointerup",end); g.addEventListener("pointercancel",end);
    g.addEventListener("dblclick",()=>{ w=DEF; fit(); save(); });
    g.addEventListener("keydown",e=>{ const k=e.key==="ArrowLeft"?-16:e.key==="ArrowRight"?16:0; if(!k)return; e.preventDefault(); set(clamp(now()+k,aiShownW())); save(); });
    window.addEventListener("resize",fit); fit();   // 처음 폭이면 css/frame.css의 값(좁은 창에서는 더 좁음)을 그대로 쓴다
  })();
  // 왼쪽 아이콘 줄: 단계와 상관없이 늘 같은 자리(2026-12-30 사용자 요청). 위 = 이 작품의 화면, 아래 = 앱
  $("#nrail").innerHTML=[["home","dash","대시보드"],["files","file","라이브러리"],["trash","bin","휴지통"],0,["list","home","다른 작품 열기"],["set","set","설정"],["look","look","다크·라이트 바꾸기"]].map(x=>x?'<button data-w="'+x[0]+'" aria-label="'+x[2]+'">'+NI(x[1])+'</button>':"<hr>").join("");
  $("#nrail").addEventListener("click",e=>{ const w=e.target.closest("[data-w]"); if(w){ hideTip(); workMenu(false); workGo(w.dataset.w); } });
  $("#nrail").querySelectorAll("button").forEach(b=>{ b.addEventListener("mouseenter",()=>showTip(b,b.getAttribute("aria-label"))); b.addEventListener("mouseleave",hideTip); });
  document.addEventListener("mousedown",e=>{ if(!e.target.closest("#nmenu,#nproj,[data-eppick],#docmenu"))workMenu(false); if(!e.target.closest("#npop,[aria-haspopup]"))$("#npop").classList.remove("show"); });
  document.addEventListener("keydown",e=>{ if(e.key!=="Escape")return; if($("#nline-play").firstChild){ linePlay(); e.stopPropagation(); return; } workMenu(false); $("#npop").classList.remove("show"); if(cp&&!$("#lightbox").classList.contains("show"))cpClose(); },true);
  async function trialRecopy(){
    if(!(await confirmDialog("지금 쓰는 앱의 작품을 다시 가져올까요?\n시험판에서 바꾼 내용은 사라져요. 지금 쓰는 앱은 그대로예요.","다시 가져오기")))return;
    showBusy("작품을 가져오는 중…"); try{ await EPI_TRIAL.recopy(); }catch(err){ hideBusy(); toast("가져오지 못했어요: "+err.message,true); }
  }

  /* ----- 아래 이어 보기 줄: 콘티에만 있다. 필름은 세로 구분선을 끝까지 쓰고 이어 보기는 더 보기 메뉴에 둔다(2027-01-01 사용자 요청) ----- */
  function lineScene(){ const k=menuKey(), sc=scenes.find(s=>s.id===(k==="video"?vdScene:k==="board"?swSceneId:"")); return sc&&!cp&&!g3&&(cutsByScene[sc.id]||[]).some(c=>!c.off)?sc:null; }
  function renderLine(){
    const el=$("#nline"); if(!el)return; const key=menuKey(), sc=key==="board"?lineScene():null; el.hidden=!sc; document.body.classList.toggle("line-on",!!sc); if(!sc){ lineHTML=""; el.innerHTML=""; return; }
    const arr=(cutsByScene[sc.id]||[]).filter(c=>!c.off);
    const h='<button class="nb" data-play="1">'+NI("play")+'이어 보기</button><div class="ntr">'+arr.map((c,i)=>'<button data-n="'+c.number+'" style="flex:'+vdDur(c)+'" title="'+fpA(c.description||"")+'" aria-label="'+cutNo(c.number)+" 크게 보기"+'">'+(tlPic(c)||g3Img(c)?vdPicHTML(c):"")+'<span>'+cutNo(c.number)+'</span></button>').join("")+'</div>';
    if(h!==lineHTML||!el.firstChild){ lineHTML=h; el.innerHTML=h; }
  }
  $("#nline").addEventListener("click",e=>{ if(e.target.closest("[data-play]")){ linePlay(); return; } const b=e.target.closest("[data-n]"), sc=lineScene(); if(!b||!sc)return; const a=cutsByScene[sc.id]||[], i=a.findIndex(c=>String(c.number)===b.dataset.n); if(i<0)return;
    cpOpen(i); });
  // 이어 보기: 완성한 영상이 있으면 영상, 없으면 그림이나 3D를 컷 길이만큼. all = 이 화의 모든 장면
  let lineT=0;
  function linePlay(all){
    const O=$("#nline-play"); clearTimeout(lineT); if(O.firstChild&&!all){ O.innerHTML=""; O.hidden=true; return; }
    const L=[], one=lineScene(), film=menuKey()==="video"; (all?scenes:one?[one]:[]).forEach(sc=>{ const a=cutsByScene[sc.id]||[]; if(!a.some(c=>!c.off))return;
      if(!film){ a.filter(c=>!c.off).forEach(c=>L.push({c,sc,d:vdDur(c)})); return; }
      vgOrder(vgGet(sc,a),a).filter(n=>vgInFin(n,a)).forEach(n=>{ const cs=vgCuts(n,a), v=vgCur(n), url=v?fpURL(v.mid):""; if(url)L.push({url,c:cs[0],sc,d:vgSec(cs)}); else cs.forEach(c=>L.push({c,sc,d:vdDur(c)})); }); });
    if(!L.length)return; document.querySelectorAll("video").forEach(v=>v.pause()); const tot=L.reduce((s,k)=>s+k.d,0); let gone=0; O.hidden=false;
    O.innerHTML='<div class="npm"></div><p></p><div class="nbar"><i></i></div><button class="nb" data-stop="1">닫기</button>'; const run=linePlay.run={}, bar=O.querySelector(".nbar i");
    const step=async i=>{ if(linePlay.run!==run||!O.firstChild)return; const k=L[i]; if(k&&k.url){ k.url=await Lazy.real(k.url); if(linePlay.run!==run||!O.firstChild)return; } if(L[i+1]&&L[i+1].url)Lazy.real(L[i+1].url); if(!k){ O.innerHTML=""; O.hidden=true; return; }
      const next=()=>{ gone+=k.d; step(i+1); }, wait=()=>{ lineT=setTimeout(next,k.d*1000); };
      O.querySelector(".npm").innerHTML=k.url?'<video src="'+k.url+'" autoplay playsinline></video>':vdPicHTML(k.c); O.querySelector("p").textContent=scNo(k.sc.number)+" "+cutNo(k.c.number)+(k.url?"":" · "+(k.c.description||""));
      bar.style.transition="none"; bar.style.width=gone/tot*100+"%"; bar.offsetWidth; bar.style.transition="width "+k.d+"s linear"; bar.style.width=(gone+k.d)/tot*100+"%";
      const v=O.querySelector("video"); if(!v){ wait(); return; } let end=false; const once=f=>()=>{ if(!end&&linePlay.run===run){ end=true; f(); } }; v.onended=once(next); v.onerror=once(wait); };
    step(0);
  }
  $("#nline-play").addEventListener("click",e=>{ if(e.target.closest("[data-stop]")){ clearTimeout(lineT); $("#nline-play").innerHTML=""; $("#nline-play").hidden=true; } });
  // 이 화에서 마지막으로 보던 장면. 스토리 → 스토리보드 → 영상 생성을 오가거나 다른 화에 다녀와도 같은 장면이 열린다(2026-12-22 사용자: 늘 첫 장면으로 감).
  function sceneAt(){ const id=atScene[activeId]; return scenes.some(s=>s.id===id)?id:""; }
  // 스토리에서 그 장면으로. 이미 그 장면을 보던 중이면 읽던 자리를 그대로 둔다.
  function storyAt(id){ if(!id||id===stId||navKey().tab!=="scn")return; stSel=null; selectScene(id,true); markRow(true); }
  // 2차 메뉴에서 장면을 눌렀을 때: 보고 있던 화면(스토리보드나 영상 생성) 그대로 그 장면을 연다. 다른 화면에서는 마지막에 쓰던 쪽으로
  function goScene(id){ if(treeGo.run)treeGo.run(); const sec=menuKey(); cpClose(); if(sec==="story"){ atScene[activeId]=id; stId=null; storyAt(id); renderTree(); return; } atScene[activeId]=id; treeGo(activeId,sec,()=>navGo(sec)); }
  function navGo(sec){
    const at=sceneAt();
    if(sec==="video"&&mpView==="video")vgHome();
    if(sec==="video"&&at&&at!==vdScene){ vdScene=at; vgOpen=vgCutAt=vgPickId=""; }
    if(sec==="video"||sec==="plan"||sec==="idea"){ openMp(sec); return; }
    if(sec==="board"){
      const id=at||(scenes[0]&&scenes[0].id);
      if(id){ openSceneWorkspace(id); navSync(); return; }
      openMp("board"); return;   // 장면이 없는 화: 스토리로 튕기지 않고 그 화의 빈 스토리보드 안내
    }
    navLeave(); storyAt(at); navSync();
  }
  // 메뉴를 누르면 왼쪽 메뉴부터 바로 바꿔 그리고, 오래 걸리는 화면 바꾸기는 그 모습이 보인 다음에 한다(2026-12-22 사용자: 누르고 바뀌기까지 느림).
  function treeGo(id,sec,fn){
    if(treeGo.run)treeGo.run();   // 앞서 누른 것이 아직이면 먼저 끝낸다
    treeGo.hint={id,sec}; renderTree();
    let t=0; const run=()=>{ if(treeGo.run!==run)return; clearTimeout(t); treeGo.run=null; treeGo.hint=null; try{ fn(); }finally{ renderTree(); } };
    treeGo.run=run; t=setTimeout(run,120);   // 창이 가려져 다음 그리기가 오지 않을 때를 위해
    requestAnimationFrame(()=>setTimeout(run,0));
  }
  // 다른 화(문서)로: 보고 있던 화면 종류는 그대로 두고 그 화의 것을 연다. 어셋처럼 화와 상관없는 화면에서는 고른 화의 마지막 화면 종류로.
  function goDoc(id){
    if(treeGo.run)treeGo.run();
    const was=navKey(), sec=/^(story|board|video)$/.test(was.sec)?was.sec:docSec;
    if(id===activeId&&/^(story|board|video)$/.test(was.sec))return;   // 이미 보고 있는 화(두 번 눌러 이름 고칠 때 다시 그리지 않게)
    treeGo(id,sec,()=>{
      mpClose(); navLeave();
      [["castpage",closeCastPage],["locpage",closeLocPage],["trashpage",closeTrashPage],["filepage",closeFilePage],["lookpage",closeLookPage],["planpage",closePlanPage]].forEach(([p,f])=>{ if(pgShown(p))f(); });
      if(id!==activeId)switchScenario(id);
      navGo(sec);
      clearTimeout(goDoc.t); goDoc.t=setTimeout(persistLocal,400);   // 곧이어 새로고침해도 이 화가 다시 열리게(bootDoc과 함께). 저장은 무거워서 화면을 바꾼 뒤에
    });
  }
  function navLeave(){ ctCloseOverlays(); if(pgShown("sw"))closeSceneWorkspace(); }
  function mpClose(){
    g3Drop();
    if(tlFullOn){ tlStop(); tlFull(false); }
    if(mpView){ vtClose(); if(mpView==="idea"&&window.EpiBoard)EpiBoard.close(); mpView=""; $("#mpage").classList.remove("show"); $("#mpage").innerHTML=""; }
  }
  function openMp(v){
    g3Drop();
    navLeave(); if(mpView==="idea"&&window.EpiBoard)EpiBoard.close(); mpView=v; $("#mpage").classList.add("show"); $("#mpage").classList.toggle("idea",v==="idea"); renderMp(); $("#mpage").scrollTop=0; navSync();
  }
  function renderMp(){ if(mpView==="plan")renderPlanTab(); else if(mpView==="video")renderVideo(); else if(mpView==="board")renderNoBoard(); else if(mpView==="idea")openBoard(); }
  // 장면이 하나도 없는 화의 스토리보드 자리. 그사이 장면이 생기면 스토리보드를 연다.
  function renderNoBoard(){
    if(scenes.length){ setTimeout(()=>{ if(mpView==="board"&&scenes.length)navGo("board"); },0); return; }
    const a=active();
    $("#mpage").innerHTML='<div class="nempty"><h2>시나리오가 먼저예요</h2><p>글을 쓰고 장면이 나뉘면 여기서 '+cutWord()+'을 만들어요.</p></div>';
  }

  /* ----- 기획 (2026-12-23 새 구성) -----
     기준: 채우면 시나리오·컷·그림·영상을 만들 때 실제로 쓰이는 것만 둔다. 적은 내용은 할 일을 전달할 때 planStamp가 함께 보낸다.
     - 기본 6칸은 늘 보이고, opt 항목은 '＋ 항목 추가'로 꺼낸다. 적은 글이 있으면 저절로 보인다.
       planShow[k] = 사용자가 직접 꺼냄(true)/뺌(false). 빼도 글은 지우지 않고, Claude에게 보내지만 않는다.
     - 저장(projectMeta): epCount, runtime(한 화/전체 길이), logline, intent, tone, synopsis, beats{start,event,crisis,climax,end}, epPlots{화 번호:글},
       world, refWorks, aspect·resolution, names[{ko,en}], dont, creditBudget(숫자), dueDate("YYYY-MM-DD")
     - 트리트먼트는 새 구성에서 빠졌다. 예전에 적은 글이 있는 작품에서만 맨 아래에 보인다.
     - 입력칸의 data-pf = 저장 자리(점으로 이은 경로), 항목의 data-ps = 항목 키 */
  const PLAN_BEATS=[["start","시작","어떤 사람이 어떤 일상을 사는지"],["event","사건","그 일상을 깨는 일"],["crisis","위기","일이 가장 나빠지는 순간"],["climax","절정","마지막으로 맞서는 순간"],["end","결말","무엇이 달라졌는지"]];
  const PLAN_F=[
    {k:"basic",t:"작품 기본",html:planBasicHTML},
    {k:"logline",t:"로그라인",d:"한두 문장으로 쓴 이야기 전체",rows:2},
    {k:"intent",t:"기획 의도와 주제",d:"왜 이 이야기를 하려는지, 무엇을 말하고 싶은지",rows:3},
    {k:"tone",t:"톤앤매너",d:"이야기의 온도. 예: 건조하고 담담하게, 끝에만 따뜻하게 (그림의 느낌은 룩 가이드에서 정해요)",rows:2},
    {k:"synopsis",t:"시놉시스",d:"처음부터 끝까지의 줄거리",rows:7},
    {k:"beats",t:"구성",html:()=>'<div class="pl-rows">'+PLAN_BEATS.map(b=>planRow(b[1],"beats."+b[0],b[2])).join("")+'</div>'},
    {k:"epPlots",t:"화별 줄거리",opt:"화마다 두세 줄",html:planEpsHTML,need:()=>fmt().unit==="화"},
    {k:"world",t:"세계관과 규칙",opt:"시대, 장소, 되는 것과 안 되는 것",d:"예: 2070년 심해 기지. 바깥과 통신은 하루 한 번만 된다",rows:4},
    {k:"refWorks",t:"참고 작품",opt:"닮고 싶은 분위기나 전개",d:"예: A의 분위기에 B의 전개",rows:2},
    {k:"spec",t:"촬영 규격",opt:"화면비와 해상도",html:planSpecHTML,has:()=>false,now:()=>[projectMeta.aspect,projectMeta.resolution].filter(Boolean).join(" · ")},
    {k:"names",t:"고유 이름 사전",opt:"인물·장소·물건의 정확한 표기와 영어 이름",html:planNamesHTML},
    {k:"dont",t:"하지 않을 것",opt:"이 작품에서 피할 표현이나 장면",d:"예: 피는 직접 보여 주지 않는다",rows:2},
    {k:"budget",t:"크레딧 예산과 목표 날짜",opt:"쓸 수 있는 크레딧과 끝낼 날",html:planBudgetHTML,has:()=>!!(projectMeta.creditBudget||projectMeta.dueDate)},
    {k:"treatment",t:"트리트먼트",opt:"예전에 적어 둔 글",d:"",rows:8,need:()=>planFull(projectMeta.treatment)}];
  function planFull(v){ return v&&typeof v==="object"?Object.values(v).some(planFull):!!String(v==null?"":v).trim(); }
  function planShown(f){ if(!f.opt)return true; if(f.need&&!f.need())return false;
    const s=(projectMeta.planShow||{})[f.k]; return s==null?(f.has?f.has():planFull(projectMeta[f.k])):!!s; }
  function planGet(path){ return path.split(".").reduce((o,k)=>o&&typeof o==="object"?o[k]:undefined,projectMeta); }
  function planPut(path,v){ const ks=path.split("."), last=ks.pop(); let o=projectMeta;
    ks.forEach((k,i)=>{ if(!o[k]||typeof o[k]!=="object")o[k]=ks[i]==="names"?[]:{}; o=o[k]; }); o[last]=v; }
  function planV(path){ const v=planGet(path); return fpA(v==null?"":String(v)); }
  function planTa(path,rows,ph,label){ return '<textarea data-pf="'+path+'" rows="'+rows+'" placeholder="'+fpA(ph||"")+'" aria-label="'+fpA(label)+'">'+esc(String(planGet(path)||""))+'</textarea>'; }
  function planRow(label,path,ph){ return '<div class="pl-row"><span>'+esc(label)+'</span>'+planTa(path,1,ph,label)+'</div>'; }
  function planIn(label,path,attr){ return '<label class="pl-in"><span>'+label+'</span><input data-pf="'+path+'" value="'+planV(path)+'" autocomplete="off" '+attr+'></label>'; }
  function planBasicHTML(){ const ser=fmt().unit==="화";
    return '<div class="pl-grid"><label class="pl-in"><span>제목</span><input data-pt="title" value="'+fpA(projectTitle||"")+'" placeholder="작품 제목" autocomplete="off"></label>'+
      '<label class="pl-in"><span>형식</span><select data-pt="format">'+formatOptionsHTML(fmtKey())+'</select></label>'+
      planIn("장르","genre",'placeholder="예: 드라마, 스릴러"')+
      (ser||projectMeta.epCount?planIn("모두 몇 화","epCount",'type="number" min="1" max="200" placeholder="예: 8"'):'')+
      planIn(ser?"한 화 길이":"목표 길이","runtime",'placeholder="'+(fmt().noVideo?"예: 60칸":ser?"예: 3분":"예: 15분")+'"')+'</div>'; }
  function planEpsHTML(){ const ks=Object.keys(projectMeta.epPlots||{}).filter(k=>planFull(projectMeta.epPlots[k])).map(Number);
    const n=Math.min(200,Math.max(1,scenarios.length,Math.floor(+projectMeta.epCount)||0,...ks.filter(Number.isFinite)));
    return '<div class="pl-rows">'+Array.from({length:n},(_,i)=>planRow((i+1)+"화","epPlots."+(i+1),"이 화에서 일어나는 일")).join("")+'</div>'+
      (projectMeta.epCount?"":'<div class="mp-note">작품 기본에 ‘모두 몇 화’를 적으면 그만큼 칸이 생겨요.</div>'); }
  function planSpecHTML(){ const cur=String(projectMeta.aspect||"").trim(), list=ASPECTS.slice(); if(cur&&!list.includes(cur))list.unshift(cur);
    return '<div class="pl-grid"><label class="pl-in"><span>화면비</span><select data-pt="aspect"><option value="">선택 안 함 (16:9로 생성)</option>'+
      list.map(a=>'<option value="'+fpA(a)+'"'+(a===cur?" selected":"")+'>'+esc(a)+'</option>').join("")+'</select></label>'+planIn("해상도","resolution",'list="sf-res" placeholder="예: 3840×2160"')+'</div>'; }
  function planBudgetHTML(){ return '<div class="pl-grid">'+planIn("크레딧 예산","creditBudget",'type="number" min="0" placeholder="예: 500"')+planIn("목표 날짜","dueDate",'type="date"')+'</div>'; }
  function planNames(){ return (Array.isArray(projectMeta.names)?projectMeta.names:[]).filter(x=>x&&(planFull(x.ko)||planFull(x.en))); }
  function planNameMiss(){ const have=new Set(planNames().map(x=>String(x.ko||"").trim()));
    return [...new Set([].concat(projectCast.chars,projectLocs.locs,projectMeta.props||[]).map(x=>String(x.name||"").trim()))].filter(n=>n&&!have.has(n)); }
  function planNamesHTML(){ const n=planNames().length, miss=planNameMiss().length;
    projectMeta.names=planNames();   // 빈 줄은 저장하지 않고, 화면에만 새로 적을 줄을 하나 둔다
    return '<div class="pl-names"><span>이름</span><span>영어 이름</span><span></span>'+Array.from({length:n+1},(_,i)=>
      '<input data-pf="names.'+i+'.ko" value="'+planV("names."+i+".ko")+'" placeholder="'+(i<n?"":"예: 해령호")+'" aria-label="이름" autocomplete="off"><input data-pf="names.'+i+'.en" value="'+planV("names."+i+".en")+'" placeholder="'+(i<n?"":"예: Haeryeong")+'" aria-label="영어 이름" autocomplete="off">'+
      (i<n?'<button class="pl-x" data-pnrm="'+i+'" aria-label="이 이름 지우기" title="이 이름 지우기">×</button>':'<span></span>')).join("")+'</div>'+
      (miss?'<button class="btn" data-pnget="1">어셋의 이름 '+miss+'개 가져오기</button>':''); }
  function planSecHTML(f){
    return '<section class="mp-f" data-ps="'+f.k+'"><div class="k"><span>'+f.t+'</span>'+(f.opt?'<button class="pl-x" data-phide="'+f.k+'" aria-label="'+f.t+' 항목 빼기" title="항목 빼기">×</button>':'')+'</div>'+
      (f.html?f.html():planTa(f.k,f.rows,f.d,f.t))+'</section>'; }
  // 한 항목만 다시 그린다. 칸을 옮겨 다니는 중일 수 있어 커서가 있던 칸으로 되돌린다.
  function planRedraw(k){ const el=$('#mpage [data-ps="'+k+'"]'), f=PLAN_F.find(x=>x.k===k); if(!el)return;
    const a=el.contains(document.activeElement)&&document.activeElement.dataset.pf; el.outerHTML=planSecHTML(f);
    const now=$('#mpage [data-ps="'+k+'"]'); mpGrowAll(now.querySelectorAll("textarea"));
    if(a){ const t=now.querySelector('[data-pf="'+a+'"]'); if(t)t.focus({preventScroll:true}); } }
  // 꺼낼 수 있는 항목 목록. 팝업 대신 그 자리에 펼친다.
  function planAddHTML(open){ const list=PLAN_F.filter(f=>f.opt&&!planShown(f)&&(!f.need||f.need())); if(!list.length)return "";
    return '<button class="btn" data-padd="1" aria-expanded="'+!!open+'">＋ 항목 추가</button>'+(open?'<div class="pl-list">'+list.map(f=>
      '<button data-pshow="'+f.k+'"><b>'+f.t+'</b><span>'+esc((f.now&&f.now())||f.opt)+'</span></button>').join("")+'</div>':''); }
  function planClick(e){
    const q=s=>e.target.closest(s); let b;
    const show=(k,on)=>{ projectMeta.planShow=Object.assign({},projectMeta.planShow,{[k]:on}); persistLocal(); renderPlanTab(); };
    if(q("[data-padd]")){ const box=$("#pl-add"); box.innerHTML=planAddHTML(!box.querySelector(".pl-list")); const l=box.querySelector(".pl-list"); if(l)l.scrollIntoView({block:"nearest"}); return true; }
    if(b=q("[data-pshow]")){ const k=b.dataset.pshow; show(k,true); const el=$('#mpage [data-ps="'+k+'"]'), t=el.querySelector("textarea,input,select"); el.scrollIntoView({block:"nearest"}); if(t)t.focus({preventScroll:true}); return true; }
    if(b=q("[data-phide]")){ const k=b.dataset.phide, f=PLAN_F.find(x=>x.k===k); show(k,false);
      toast("‘"+f.t+"’ 항목을 뺐어요."+((f.has?f.has():planFull(projectMeta[k]))?" 적은 내용은 남아 있어서 다시 추가하면 그대로 나와요.":"")); return true; }
    if(b=q("[data-pnrm]")){ projectMeta.names=planNames(); projectMeta.names.splice(+b.dataset.pnrm,1); persistLocal(); planRedraw("names"); return true; }
    if(q("[data-pnget]")){ projectMeta.names=planNames().concat(planNameMiss().map(ko=>({ko,en:""}))); persistLocal(); planRedraw("names"); return true; }
    return false;
  }
  function planChange(t){
    if(t.dataset.pt){ const v=t.value.trim();
      if(t.dataset.pt==="title"){ projectTitle=v||"제목 없음"; t.value=projectTitle; setTopTitle(); renderTree(); persistLocal(); return true; }
      if(t.dataset.pt==="format")setProjectFormat(v); else projectMeta.aspect=v;
      persistLocal(); afterFormatChange(); if(t.dataset.pt==="format")renderPlanTab(); return true; }
    const p=t.dataset.pf; if(!p)return false;
    let v=t.value.trim(); if(t.type==="number")v=v===""?"":Math.max(+t.min||0,Math.floor(+v)||0)||"";
    if(t.type==="number")t.value=v;
    planPut(p,v); persistLocal();
    // 줄 수가 달라지는 항목은 다시 그린다. 다음 칸으로 옮겨 간 뒤에 해야 커서와 누르던 버튼이 사라지지 않는다.
    const k=p.startsWith("names.")?"names":p==="epCount"?"epPlots":"";
    if(k)setTimeout(()=>{ const el=$('#mpage [data-ps="'+k+'"]'); if(!el)return;
      if(k==="epPlots"||+p.split(".")[1]>=el.querySelectorAll("[data-pnrm]").length)planRedraw(k); },150);
    return true;
  }
  function renderPlanTab(){
    $("#mpage").innerHTML='<div class="mp-wrap plan">'+PLAN_F.filter(planShown).map(planSecHTML).join("")+'<div id="pl-add">'+planAddHTML()+'</div></div>';
    mpGrowAll($("#mpage").querySelectorAll("textarea"));
  }
  // 할 일에 함께 보낼 기획 글. kind에 맞는 항목만: 이야기 일(장면·컷 나누기)에는 줄거리와 구성, 그림·영상 일에는 세계관·이름·규격.
  const PLAN_STORY=["scenes","sceneinfo","split","cuts","draft"], PLAN_PIC=["cuts","split","frames","imgprompts","asset","assetimg","endimg","sceneset","looktest"], PLAN_MARK="\n\n[작품 기획]\n";
  function planText(kind,docId){
    const all=kind==="note", st=all||PLAN_STORY.includes(kind), pic=all||PLAN_PIC.includes(kind); if(!st&&!pic)return "";
    const m=projectMeta, out=[], f=k=>planShown(PLAN_F.find(x=>x.k===k)), add=(l,v)=>{ v=String(v==null?"":v).trim(); if(v)out.push("- "+l+": "+v); };
    add("장르",m.genre); add("로그라인",m.logline); add("톤앤매너",m.tone); add("기획 의도와 주제",m.intent);
    if(st){
      add("목표 길이",[m.epCount?"모두 "+m.epCount+"화":"",m.runtime?(fmt().unit==="화"?"한 화 ":"")+m.runtime:""].filter(Boolean).join(", "));
      add("시놉시스",m.synopsis);
      add("구성",PLAN_BEATS.map(b=>[b[1],String((m.beats||{})[b[0]]||"").trim()]).filter(x=>x[1]).map(x=>"\n  "+x[0]+": "+x[1]).join(""));
      if(f("epPlots")){ const no=docId?epNo(scenarios.find(d=>d.id===docId)):0;   // 화가 정해진 일이면 그 화의 줄거리만
        add("화별 줄거리",Object.keys(m.epPlots||{}).filter(k=>planFull(m.epPlots[k])&&(!no||+k===no)).sort((a,b)=>a-b).map(k=>"\n  "+k+"화: "+m.epPlots[k]).join("")); }
      if(f("treatment"))add("트리트먼트",m.treatment);
    }
    if(f("world"))add("세계관과 규칙(어기지 않는다)",m.world);
    if(f("refWorks"))add("참고 작품(분위기와 전개만 참고)",m.refWorks);
    if(f("names"))add("고유 이름(이 표기 그대로 쓰고, 영어 프롬프트에는 영어 이름을 쓴다)",planNames().map(x=>[x.ko,x.en].filter(Boolean).join(" = ")).join(", "));
    if(f("dont"))add("하지 않을 것(반드시 지킨다)",m.dont);
    if(pic){ add("촬영 규격(장면에 따로 정한 화면비가 있으면 그것을 따른다)",[m.aspect,m.resolution].filter(Boolean).join(", "));
      if(f("budget")&&m.creditBudget)add("작품 전체 크레딧 예산",m.creditBudget+" 크레딧. 아껴 쓰고, 많이 드는 일은 먼저 알린다"); }
    return out.join("\n");
  }
  // 전달할 때 지금 기획을 할 일 글 끝에 붙인다. 여러 번 불러도 한 번만 붙는다.
  function planStamp(t){ if(t.projectId!==curProjectId||!t.prompt)return; const x=planText(t.kind,t.docId), at=t.prompt.lastIndexOf(PLAN_MARK);
    t.prompt=(at<0?t.prompt:t.prompt.slice(0,at))+(x?PLAN_MARK+x:""); }
  /* ----- 아이디어 보드 (화면은 js/board.js) -----
     projectMeta.board = {cards:[{id,t:"text"|"img"|"vid"|"link",x,y,w,big,who,s,url,mid,pic}]}. 이미지·영상은 Store 키 epicrew_media.<mid>, pic = 영상의 첫 장면.
     who: 비어 있음 = 글에 나온 이름대로 / "all" 작품 전체 / "mine" 나만 보기(AI에게 안 보냄) / 어셋 id.
     전달할 때 그 일에 맞는 카드만 할 일 글 끝에 붙인다: 장면이 정해진 일은 그 장면에 나오는 이름의 카드 + 작품 전체 카드. */
  const BOARD_MARK="\n\n[아이디어 보드]\n", BOARD_SKIP=["looktest","lookdesc"];
  function boardCards(){ const b=projectMeta.board; return b&&Array.isArray(b.cards)?b.cards:[]; }
  function boardPut(cards){ projectMeta.board=Object.assign({},projectMeta.board,{cards}); }
  // 카드가 가리키는 어셋 id 목록. [] = 작품 전체, null = 나만 보기
  function boardWho(c){ if(c.who==="mine")return null; if(c.who==="all")return []; if(c.who&&apAll().some(a=>a.x.id===c.who))return [c.who];
    return [...new Set(apParts(c.s).filter(p=>p.a).map(p=>p.a.x.id))]; }
  function boardHas(c){ return c.t==="img"||c.t==="vid"||c.t==="link"&&!!c.url||!!String(c.s||"").trim(); }
  function boardIn(ids){ return boardCards().filter(c=>{ const w=boardWho(c); return w&&boardHas(c)&&(!w.length||!ids||w.some(k=>ids.includes(k))); }); }
  function boardSceneIds(sc){ const a=sceneAssets(sc); return a.chars.concat(a.loc||[],a.props).map(x=>x.id); }
  function boardFor(t){ if(t.projectId!==curProjectId||BOARD_SKIP.includes(t.kind)||!boardCards().length)return [];
    if(t.assetId)return boardIn([t.assetId]);
    let sc=null; if(t.sceneId)scenarios.some(d=>sc=((d.id===activeId?scenes:d.scenes)||[]).find(s=>s.id===t.sceneId));
    return boardIn(sc?boardSceneIds(sc):null); }
  function boardUnstamp(t){ if(t.projectId!==curProjectId)return; const i=t.prompt?t.prompt.lastIndexOf(BOARD_MARK):-1; if(i>=0)t.prompt=t.prompt.slice(0,i); delete t.boardRefs; }
  async function boardStamp(t){ if(!t.prompt)return; const list=boardFor(t); if(!list.length)return;
    const nm=id=>(apAll().find(a=>a.x.id===id)||{n:""}).n, refs=[], out=[];
    const rank=c=>(boardWho(c).length?0:1);   // 그 인물·장소의 이미지를 먼저
    const pics=list.filter(c=>(c.t==="img"||c.t==="vid")&&c.mid).sort((a,b)=>rank(a)-rank(b)).slice(0,6);
    for(const c of pics){ const img=await (c.t==="vid"?vidStrip(c):lkSmall(c.mid)); if(img)refs.push([c,{img,s:String(c.s||"").trim()}]); }
    list.forEach(c=>{ const w=boardWho(c), s=String(c.s||"").trim(), i=refs.findIndex(r=>r[0]===c), head=w.length?"("+w.map(nm).join("·")+") ":"";
      if(c.t==="img"){ if(i>=0)out.push("- "+head+"이미지 "+(i+1)+(s?": "+s:" (메모 없음. 분위기만 참고)")); else if(s)out.push("- "+head+s); }
      else if(c.t==="vid"){ if(i>=0)out.push("- "+head+"이미지 "+(i+1)+" (영상에서 뽑은 장면. 왼쪽부터 처음·가운데·끝)"+(s?": "+s:" (메모 없음. 분위기만 참고)")); else if(s)out.push("- "+head+"(영상) "+s); }
      else out.push("- "+head+[s,c.t==="link"?c.url:""].filter(Boolean).join(" — ")); });
    if(refs.length)t.boardRefs=refs.map(r=>r[1]);
    t.prompt+=BOARD_MARK+"사용자가 이 작품에서 늘 기억해 달라고 적어 둔 것이다. 괄호 안의 이름은 그 인물·장소가 나올 때만 해당한다. 어긋나게 만들지 않는다."+(refs.length?" 이미지(boardRefs)는 열어 보고 글로 옮겨 참고하고, 그림 모델에 그대로 넣지 않는다.":"")+"\n"+out.join("\n"); }
  function boardTrashBody(t){ const l=(t.data||{}).cards||[], im=l.find(c=>c.t==="vid"?c.pic:c.mid), u=im?im.t==="vid"?im.pic:fpURL(im.mid):"";
    return {pic:u?'<div class="tp-thumb big" data-tplight="1"><img src="'+u+'" alt=""></div>':"",main:tpPath([(projectTitle||"").trim()||"이 작품","아이디어 보드"])+l.slice(0,4).map(c=>'<div class="tp-desc">'+esc(String(c.s||c.url||(c.t==="vid"?"메모 없는 영상":"메모 없는 이미지")).slice(0,140))+'</div>').join("")}; }
  // 영상에서 장면 뽑기: at = 길이에 대한 비율들. 옆으로 이어 붙인 한 장(JPG)과 영상 폭. 열 수 없는 영상이면 실패, 오래 걸리면 빈 그림
  function vidShot(src,at,px){ return new Promise((res,rej)=>{ const v=document.createElement("video"); let i=0, cv=null, g=null; const end=(f,x)=>{ clearTimeout(to); v.onseeked=v.onloadeddata=v.onerror=null; v.removeAttribute("src"); v.load(); f(x); }, to=setTimeout(()=>end(res,{img:"",w:v.videoWidth}),12000);
    const seek=()=>{ const d=isFinite(v.duration)?v.duration:0; v.currentTime=Math.max(.05,Math.min(d*at[i],d-.1)); };
    v.muted=true; v.playsInline=true; v.preload="auto"; v.onerror=()=>end(rej,new Error("이 영상은 열 수 없어요. mp4로 바꿔서 올려 주세요."));
    v.onloadeddata=()=>{ v.onloadeddata=null; if(!v.videoWidth)return v.onerror(); if(!isFinite(v.duration))at=[0]; const k=Math.min(1,px/Math.max(v.videoWidth,v.videoHeight)); cv=document.createElement("canvas"); cv.width=Math.round(v.videoWidth*k)*at.length; cv.height=Math.round(v.videoHeight*k); g=cv.getContext("2d"); seek(); };
    v.onseeked=()=>{ const w=cv.width/at.length; g.drawImage(v,i*w,0,w,cv.height); if(++i<at.length)seek(); else end(res,{img:cv.toDataURL("image/jpeg",.82),w:v.videoWidth}); };
    v.src=src; }); }
  async function vidStrip(c){ if(lkAiCache[c.mid])return lkAiCache[c.mid]; const u=await Lazy.real(fpURL(c.mid)); if(!u)return "";
    try{ const r=await vidShot(u,[0,.5,1],512); if(r.img)return lkAiCache[c.mid]=r.img; }catch(_){} return c.pic?aeSmall(c.pic,512).catch(()=>""):""; }
  function openBoard(){
    if(!window.EpiBoard)return;
    EpiBoard.open($("#mpage"),{ cards:boardCards(),
      save:cards=>{ boardPut(cards); clearTimeout(openBoard.t); openBoard.t=setTimeout(()=>{ persistLocal(); if($("#td-board"))ctPaint(); },400); },
      url:fpURL, who:boardWho, has:boardHas, names:()=>apAll().map(a=>({id:a.x.id,n:a.n,k:a.k,img:a.x.img||""})),
      scenes:()=>scenes.map(sc=>({id:sc.id,n:scNo(sc.number),t:stripSlug(sc.title),ids:boardSceneIds(sc)})),
      image:async f=>{ const it=await upPrepare(f); if(it.err)throw new Error(it.err); const d=await aeSmall(it.url,1600), mid=nid("m"); Store.setItem(FP_MEDIA+mid,d);
        if(Store.getItem(FP_MEDIA+mid)!==d){ Store.removeItem(FP_MEDIA+mid); throw new Error("저장 공간이 부족해서 넣지 못했어요"); } return {mid,w:it.w}; },
      video:async f=>{ const type=fpType(f); if(f.size>FP_MAX)throw new Error("50MB보다 큰 영상이에요. 조금 줄여서 올려 주세요");
        showBusy("영상 올리는 중…"); const o=URL.createObjectURL(f); try{ const s=await vidShot(o,[0],960), d=await upReadURL(f.type===type?f:new Blob([f],{type})), mid=nid("m"); Store.setItem(FP_MEDIA+mid,d);
          if(Store.getItem(FP_MEDIA+mid)!==d){ Store.removeItem(FP_MEDIA+mid); throw new Error("저장 공간이 부족해서 넣지 못했어요"); } return {mid,w:s.w,pic:s.img}; } finally{ URL.revokeObjectURL(o); hideBusy(); } },
      real:mid=>Lazy.real(fpURL(mid)), big:c=>openLightbox('<video class="lb-av" src="'+fpURL(c.mid)+'" controls autoplay></video>'),
      trash:cards=>{ const tid=nid("t"); trash.unshift({tid,kind:"idea",label:String(cards[0].s||cards[0].url||(cards[0].t==="vid"?"영상":"이미지")).slice(0,40)+(cards.length>1?" 외 "+(cards.length-1)+"개":""),ts:Date.now(),from:"아이디어 보드",data:{cards}}); binRender(); return tid; },
      untrash:tid=>{ trash=trash.filter(t=>t.tid!==tid); binRender(); },
      sweep:mids=>{ persistLocal(); fpSweep([{kind:"idea",data:{cards:mids.map(mid=>({mid}))}}]); } });
  }
  function mpGrow(t){ t.style.height="auto"; t.style.height=(t.scrollHeight+2)+"px"; }
  // 여러 칸을 한꺼번에: 재기와 바꾸기를 번갈아 하면 그때마다 화면 배치를 다시 계산해 느리다
  function mpGrowAll(els){ els=[...els]; els.forEach(t=>t.style.height="auto"); const h=els.map(t=>t.scrollHeight+2); els.forEach((t,i)=>t.style.height=h[i]+"px"); }

  /* ----- 장면 정리 ----- */
  function scTime(sc){ const s=scSetGet(sc,"timeOfday"); if(s)return s;
    const m=/(낮|밤|아침|저녁|새벽|오후|오전|해질녘|황혼|DAY|NIGHT)/i.exec(String(sc.src||sc.title||"").split("\n")[0]); return m?m[1]:""; }
  function regAll(list){ list.forEach(([k,n])=>{ if(!assetMatch(assetList(k),n))assetAdd(k,n); }); persistLocal(); renderTree(); renderScenes(); }
  // 소품 칸을 고쳤을 때: 자동으로 잡히던 이름을 지웠으면 propsOff에 적어 다시 나타나지 않게 한다
  function setSceneProps(sc,names){
    const auto=sceneProps({src:sc.src});
    sc.props=names.filter(n=>!auto.includes(n)).join(", ");
    const off=auto.filter(n=>!names.includes(n)).join(", "); if(off)sc.propsOff=off; else delete sc.propsOff;
  }

  /* ----- 지금 장면 · 장면 카드의 인물·장소·소품 ----- */
  function stSoon(){ if(!stRaf)stRaf=requestAnimationFrame(()=>{ stRaf=0;
    navSync(); renderThings(); if(mpView&&mpView!=="plan"&&mpView!=="idea"&&!$("#mpage").contains(document.activeElement))renderMp(); }); }
  function stFromCursor(){
    const p=editor.selectionStart, i=textBlocks(editor.value).findIndex(b=>p>=b.start&&p<b.end);
    if(i<0||!scenes[i])return; const id=scenes[i].id, moved=id!==stId||edRead;
    if(foldIds.delete(id))applyFolds();
    if(moved){ stId=id; edRead=false; renderThings(); updateHighlight(); markRow(true); }
  }
  // 인물·장소·소품은 글에 없는 정보라 장면에서 바로 넣고 뺀다. 인물·장소를 직접 고치면 글에서 다시 채우지 않는다(auto 지움).
  function castRaw(sc){ return String(sc.characters||"").split(/(?:[,，·、\/]|\s및\s|\s와\s|\s과\s)(?![^(]*\))/).map(n=>n.trim()).filter(Boolean); }
  function stPut(sc,k,names,on){
    if(k==="prop"){ const cur=sceneProps(sc); setSceneProps(sc,on?[...new Set(cur.concat(names))]:cur.filter(n=>!names.includes(n))); }
    else { delete sc.auto; if(k==="loc")sc.location=on?names.join(", "):""; else sc.characters=(on?castRaw(sc).concat(names.filter(n=>!assetNames(sc.characters).includes(n))):castRaw(sc).filter(r=>!names.includes(assetNames(r)[0]||r))).join(", "); }
    lastSyncSig=syncSig(active()); persistLocal(); renderScenes(); }
  function stPropAdd(inp){ const sc=scenes.find(x=>x.id===stPropFor), raw=inp.value.replace(/\s*\n\s*/g,", ").trim(), v=stKind==="loc"?(raw?[raw]:[]):assetNames(raw); inp.value="";
    if(sc&&v.length)stPut(sc,stKind,v,true); }
  // 적은 글자가 들어 있는 이름만 목록에 남긴다
  function stFilter(inp){ const q=inp.value.trim().toLowerCase(), pop=inp.nextElementSibling; let n=0;
    pop.querySelectorAll("button").forEach(b=>{ b.classList.remove("on"); b.hidden=!b.dataset.stpick.toLowerCase().includes(q); if(!b.hidden)n++; }); pop.hidden=!n; }
  // 지금 장면(stId)을 고른 장면과 맞추고 카드에 표시한다
  function renderThings(){
    if(selectedSceneId!==stSel){ stSel=selectedSceneId; if(stSel){ stId=stSel; edRead=false; } }
    const sc=scenes.find(x=>x.id===stId)||scenes[0]; if(sc)stId=sc.id; markRow();
  }

  /* ----- 3D Previz (2026-12-22, 처음 이름은 '3D로 잡기') -----
     영상 생성 화면의 컷과 스토리보드 카드에서 여는 3D 화면(js/previz.js). '이 컷에 저장'하면 영상을 맡길 때 3D 가이드로 함께 간다.
     - 컷에 저장: c.pv={data(3D 장면), img(첫 화면 그림 mid), vid(가이드 영상 mid), type, size, dur, ts, old}. 고치는 대로 data만 저장되고,
       img·vid는 '이 컷에 저장'을 눌러야 생긴다. old = 저장한 뒤 3D를 더 고쳤음.
       auto = 앱이 컷 글을 보고 채운 첫 화면(직접 저장한 것이 아님). 스토리보드에 보여 주기만 하고 영상에는 넣지 않는다. 움직임이 없으면 vid도 없다.
     - 블렌더 세트(.glb)는 data.items의 t:"glb"(mid)로 들어 있고, 어느 컷에서도 안 쓰게 되면 파일도 지운다.
     - three.js가 커서(약 660KB) 처음 열 때만 불러온다. */
  var g3=null;   // 열려 있는 3D 화면 {pid,sid,cid,pv,dur,busy}
  const G3_COL={"#e2a51c":"노란색(yellow)","#d5d9dc":"흰색(white)","#2f64c9":"파란색(blue)","#3f9f63":"초록색(green)","#c9473d":"빨간색(red)","#8a5cc7":"보라색(purple)","#d97a35":"주황색(orange)","#3aa6a6":"청록색(teal)"};
  // 직육면체 아이콘
  const G3_IC='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 9.5 14 12.5v8L2.5 17.5zM2.5 9.5 10 4.5l11.5 3L14 12.5M21.5 7.5v8L14 20.5"/></svg>';
  const G3_RULE="\n\n[3D 가이드] 사용자가 앱에서 3D로 직접 잡은 구도와 움직임이다. 컷 그림의 구도와 다르면 3D 가이드를 따른다.\n"+
    "- 그대로 지킬 것: 인물의 위치·크기·방향·걷는 길, 카메라의 위치·렌즈·움직임, 길이. 쓰지 않을 것: 마네킹·회색 벽·상자의 생김새(생김새는 시트와 컷 그림에서 가져온다).\n"+
    "- 블렌더 세트가 있으면 벽·가구·물건의 자리와 크기도 그대로 지킨다. 재질과 색은 장소 시트를 따른다.\n"+
    "- 만드는 법: 먼저 '3D 첫 화면'의 구도에 시트와 컷 그림의 생김새를 입힌 완성 그림을 만든다. 그 그림과 시트는 참고 이미지로, 가이드 영상은 참고 영상(video reference)으로 넣어 영상을 만든다. "+
    "프롬프트에는 'the yellow mannequin = the woman in reference image 2'처럼 마네킹 색과 인물을 짝지어 적는다.\n";
  function g3Sets(d){ return ((d||{}).items||[]).filter(i=>i.t==="glb"&&i.mid); }   // 블렌더 세트(.glb). 파일은 라이브러리 파일과 같은 키 epicrew_media.<mid>
  function g3Has(c){ return !!(c.pv&&c.pv.img&&!c.pv.auto); }   // 영상에 넣을 3D 가이드(직접 저장한 것). auto = 앱이 글을 보고 채운 3D 화면이라 보여 주기만 한다
  function g3Img(c){ return c&&c.pv&&c.pv.img?fpURL(c.pv.img):""; }
  function g3Put(d){ const mid=nid("m"); Store.setItem(FP_MEDIA+mid,d); if(Store.getItem(FP_MEDIA+mid)!==d)throw new Error("저장 공간이 부족해서 저장하지 못했어요."); return mid; }
  async function g3Lib(){ if(!window.Previz){ showBusy("3D 화면을 여는 중…"); try{ await loadScript("../js/vendor/three-pv.min.js"); await loadScript("js/previz.js"); }finally{ hideBusy(); } }
    if(window.Previz&&window.THREE)return true; toast("3D 화면을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.",true); return false; }
  /* 처음 여는 컷의 3D: 컷 글(사이즈·앵글·렌즈·카메라)과 나오는 인물로 카메라와 마네킹을 놓는다. 같은 장면의 다른 컷에서 직접 잡은 3D가 있으면 그 세트와 인물 자리에서 시작한다. */
  const G3_SIZE=[[/ECU|익스트림\s*클로즈/i,.24,1.58],[/OTS|어깨\s*너머|오버/i,.7,1.42],[/MCU|미디엄\s*클로즈|바스트/i,.68,1.42],[/CU|클로즈|인서트|insert/i,.44,1.53],[/ELS|EWS|익스트림\s*롱/i,9,1.5],[/MLS|미디엄\s*롱|니\s*샷/i,1.4,1.12],[/\bMS|미디엄|웨이스트/i,.98,1.3],[/FS|풀/i,2.15,.9],[/LS|WS|롱|와이드|전경/i,4.6,1.2]];
  function g3Auto(c,sc,arr){
    const txt=(c.description||"")+(c.dialogue||""), all=assetNames(sc.characters), said=all.filter(n=>txt.includes(n)), eye=all.find(n=>new RegExp(n+"(이|가)?의?\\s*시점").test([c.camera,c.angle,c.shot].join(" "))), who=(said.length?said:all.slice(0,2)).filter((n,_,l)=>n!==eye||l.length<2), i=arr.indexOf(c), num=v=>Math.round(v*1000)/1000;
    const from=[...arr.slice(0,i).reverse(),...arr.slice(i+1)].find(k=>k.pv&&!k.pv.auto&&((k.pv.data||{}).items||[]).length), items=from?JSON.parse(JSON.stringify(from.pv.data.items)):[], col=Object.keys(G3_COL);
    items.forEach(it=>{ const k=it.k&&it.k.length?it.k[it.k.length-1].slice(1):it.b||it.a||[0,0,0]; it.k=[[0,...k]]; delete it.a; delete it.b; });
    const men=()=>items.filter(t=>t.t==="man"), add=who.filter(n=>!men().some(m=>m.name===n)), pose=/누워|누운|눕/.test(txt)?"lie":/앉/.test(txt)?"sit":"stand";
    add.forEach((n,j)=>{ const g=add.length, x=from?men().length*.9:(j-(g-1)/2)*1.1; items.push({id:nid("p"),t:"man",name:n,c:col.find(k=>!items.some(t=>t.c===k))||col[j%col.length],h:1.7,pose:said.length<2?pose:"stand",k:[[0,num(x),0,g>1?num((j-(g-1)/2)*-.7):0]]}); });
    const T=men().filter(m=>who.includes(m.name)), M=T[0], z=G3_SIZE.find(q=>q[0].test(c.shot||""))||[0,1.2,1.2], ratio=frameAspect(sc).r, say=[c.angle,c.shot,c.camera,txt].join(" ");
    let H=z[1], y=z[2]*(M?M.h/1.7:1), w=0, x=0, zz=0, face=0; if(M&&M.pose==="sit")y=Math.max(.5,y-.4); if(M&&M.pose==="lie")y=.35;
    if(M){ const g=H>=.95&&T.length>1?T:[M]; x=g.reduce((a,m)=>a+m.k[0][1],0)/g.length; zz=g.reduce((a,m)=>a+m.k[0][2],0)/g.length; w=g.length>1?Math.max(...g.map(m=>Math.hypot(m.k[0][1]-x,m.k[0][2]-zz)))*2+.9:0; face=g.length>1?0:M.k[0][3]; }
    const mm=parseFloat(c.lens)||(H<.75?50:H<1.5?35:28), dist=Math.max(.45,Math.min(25,Math.max(H*mm*ratio/36,w*mm/36))), turn=/뒷모습|뒤에서|등\s*뒤/.test([c.angle,c.shot,c.camera].join(" "))?Math.PI:/옆모습|측면/.test([c.angle,c.shot,c.camera].join(" "))?Math.PI/2:w?0:.35;
    const up=/버드|바로 위/.test(say)?1.35:/웜즈|바닥에서/.test(say)?-.5:/하이\s*앵글|부감|내려다/.test(say)?.55:/로우\s*앵글|앙각|올려다|바닥\s*높이/.test(say)?-.3:.03, a=face+turn;
    let t=[x,y,zz], p=[x+dist*Math.sin(a)*Math.cos(up),Math.max(.12,y+dist*Math.sin(up)),zz+dist*Math.cos(a)*Math.cos(up)];
    if(z[2]===1.42&&/OTS|어깨|오버/i.test(c.shot||"")&&T.length>1){ const o=T[1], dx=o.k[0][1]-M.k[0][1], dz=o.k[0][2]-M.k[0][2], L=Math.hypot(dx,dz)||1, ux=dx/L, uz=dz/L;   // 어깨 너머: 상대의 뒤에서
      if(add.includes(M.name))M.k[0][3]=num(Math.atan2(dx,dz)); if(add.includes(o.name))o.k[0][3]=num(Math.atan2(-dx,-dz)); t=[M.k[0][1],1.45,M.k[0][2]]; p=[o.k[0][1]+ux*.8+uz*.34,1.62,o.k[0][2]+uz*.8-ux*.34]; }
    const cam=String(c.camera||""), move=/달리\s*인|줌\s*인|푸시|다가|뒤에서.*따라/i.test(cam)?"in":/아웃|물러|풀\s*백/i.test(cam)?"out":/크레인|올라/i.test(cam)?"up":/오르빗|돌아|아크/i.test(cam)?"orbit":/왼/.test(cam)?"left":/트래킹|오른|옆/i.test(cam)?"right":"still";
    return {v:2,dur:Math.min(30,vdDur(c)),items,cam:Object.assign({mm,move,k:[{u:0,p:p.map(num),t:t.map(num)}]},/더치/.test(say)?{r:.2}:{})};
  }
  // 스토리보드의 '3D로 채우기': 그림도 3D도 없는 컷마다 위 규칙으로 3D 첫 화면을 만들어 붙인다(앱 안에서, 크레딧 없음)
  function g3Bare(arr){ return arr.filter(c=>!c.off&&!tlPic(c)&&!(c.pv&&c.pv.img)); }
  async function g3Fill(sid){
    const pid=curProjectId, sc=scenes.find(s=>s.id===sid), arr=cutsByScene[sid]||[], list=g3Bare(arr); if(!sc||!list.length||g3Fill.on||!(await g3Lib()))return; g3Fill.on=true; vgCids(arr);
    const box=document.createElement("div"); box.style.cssText="position:fixed;left:-3000px;top:0;width:640px;height:420px;overflow:hidden"; document.body.appendChild(box); let n=0, bad=0;
    try{ for(const c of list){ if(pid!==curProjectId)return; showBusy("3D로 채우는 중… "+(n+bad+1)+"/"+list.length); await new Promise(f=>setTimeout(f,20)); let pv=null; const el=document.createElement("div"); box.appendChild(el);
        try{ const d=c.pv&&c.pv.data?Object.assign({},c.pv.data,{dur:Math.min(30,vdDur(c))}):g3Auto(c,sc,arr); pv=Previz.mount(el,d,{ratio:frameAspect(sc).r,dur:d.dur,load:g3Load}); await pv.ready(); const img=pv.still(0); if(pid!==curProjectId)return; c.pv={data:pv.data(),img:g3Put(img),dur:vdDur(c),ts:Date.now(),auto:true}; n++; }
        catch(e){ console.warn("[3D 채우기]",e); bad++; } finally{ if(pv)pv.destroy(); el.remove(); hideBusy(); } } }
    finally{ box.remove(); g3Fill.on=false; if(pid===curProjectId){ persistLocal(); renderSBBoard(); } }
    toast(n?cutWord()+" "+n+"개를 3D로 채웠어요."+(bad?" "+bad+"개는 만들지 못했어요.":" 카메라를 바꾸고 싶은 "+cutWord()+"만 3D Previz로 열어 보세요."):"3D 화면을 만들지 못했어요. 크롬이나 엣지에서 열어 주세요.",!n);
  }
  function g3Files(c){ return c.pv?[c.pv.img,c.pv.vid,...g3Sets(c.pv.data).map(i=>i.mid)].filter(Boolean).map(mid=>({mid})):[]; }
  function g3Name(c){ return "3D-"+cutNo(c.number)+(/mp4/.test(c.pv.type)?".mp4":".webm"); }
  function g3Stale(c){ return !!c.pv.old||c.pv.dur!==vdDur(c); }
  function g3Cut(){ return g3&&g3.pid===curProjectId?(cutsByScene[g3.sid]||[]).find(c=>c.cid===g3.cid)||null:null; }
  async function g3Lines(c,add,cnt){ const p=c.pv, men=((p.data||{}).items||[]).filter(i=>i.t==="man"); await add(fpURL(p.img),cutNo(c.number)+" 3D 첫 화면(구도 참고)");
    return "- "+cutNo(c.number)+": 첫 화면 = 참고 그림 "+cnt()+(p.vid?", 가이드 영상 = "+g3Name(c)+" ("+p.dur+"초)":", 움직임 없음(카메라 고정)")+", 렌즈 "+p.data.cam.mm+"mm"+(men.length?", 마네킹: "+men.map(i=>(G3_COL[i.c]||i.c)+" = "+(i.name||"이름 없음")).join(", "):"")+(g3Sets(p.data).length?", 블렌더 세트: "+g3Sets(p.data).map(i=>i.name||"세트").join(", "):""); }
  // 블렌더 파일 고르기. 이 작품의 다른 컷에서 이미 쓴 같은 파일이면 새로 저장하지 않고 함께 쓴다.
  function g3Pick(){ return new Promise(res=>{ const fi=document.createElement("input"); fi.type="file"; fi.accept=".glb,model/gltf-binary"; fi.oncancel=()=>res(null);
    fi.onchange=async()=>{ const f=fi.files&&fi.files[0], m=g3; if(!f||!m)return res(null);
      if(fpExt(f.name)!=="glb"){ toast("블렌더 파일은 .glb만 넣을 수 있어요. 블렌더에서 ‘파일 › 내보내기 › glTF 2.0’으로 저장해 주세요.",true); return res(null); }
      if(f.size>FP_MAX){ toast("‘"+f.name+"’은 50MB보다 커요. 그림(텍스처) 크기를 줄여서 다시 내보내 주세요.",true); return res(null); }
      try{ showBusy("블렌더 파일을 여는 중…"); const data=await upReadURL(new Blob([f],{type:"model/gltf-binary"})); if(g3!==m)return res(null);
        const have=new Set(); scenarios.forEach(d=>Object.values(d.cutsByScene||{}).forEach(a=>(a||[]).forEach(c=>g3Sets(c.pv&&c.pv.data).forEach(i=>have.add(i.mid))))); let mid=""; for(const k of have)if(await Store.load(FP_MEDIA+k)===data){ mid=k; break; } if(g3!==m)return res(null);
        if(!mid){ mid=nid("m"); Store.setItem(FP_MEDIA+mid,data); if(Store.getItem(FP_MEDIA+mid)!==data)throw new Error("저장 공간이 부족해서 이 파일을 저장하지 못했어요."); }
        m.sets.add(mid); res({mid,name:f.name}); }
      catch(e){ toast((e&&e.message)||"파일을 읽지 못했어요.",true); res(null); } finally{ hideBusy(); } };
    pickFiles(fi); }); }
  async function g3Load(mid){ const u=fpURL(mid); if(!u)throw new Error("파일이 아직 이 기기에 없어요. 동기화가 끝난 뒤 다시 열어 주세요."); return (await fetch(await Lazy.real(u))).arrayBuffer(); }
  // board = 스토리보드에서 열었을 때 그 장면 id(닫으면 스토리보드로 돌아간다)
  async function g3Open(cid,board){
    const sid=board||vdScene, pid=curProjectId; if(!(await g3Lib()))return;
    if(pid!==curProjectId||(board?swSceneId!==sid:mpView!=="video"||vdScene!==sid))return;
    if(board){ vgCids(cutsByScene[sid]||[]); vdScene=sid; openMp("video"); }
    const x=vgCtx(), c=x&&x.arr.find(k=>k.cid===cid); if(!c)return;
    g3Drop(); vtClose(); const all=assetNames(x.sc.characters), txt=(c.description||"")+(c.dialogue||""), some=all.filter(n=>txt.includes(n)), dur=Math.min(30,vdDur(c)), d=c.pv&&c.pv.data?Object.assign({},c.pv.data,{dur}):g3Auto(c,x.sc,x.arr), pic=tlPic(c);
    $("#mpage").innerHTML='<div class="g3"><div class="g3-head"><button class="btn" data-g3close="1">‹ 돌아가기</button><span class="vg-t">'+scNo(x.sc.number)+' '+cutNo(c.number)+' · 3D Previz</span><span class="grow"></span><button class="btn g3-save" data-g3save="1">이 컷에 저장</button></div><div id="g3-box"></div></div>';
    g3={pid,sid:x.sc.id,cid,dur,board,sets:new Set(g3Sets(d).map(i=>i.mid))};
    try{ g3.pv=Previz.mount($("#g3-box"),d,{ratio:frameAspect(x.sc).r,dur,names:some.length?some:all,pic:pic?frameDataURI(pic):"",text:[[c.shot,c.camera].filter(Boolean).join(" · "),c.description,c.dialogue].map(t=>String(t||"").trim()).filter(Boolean),match:(men,say)=>g3Match(frameDataURI(pic),men,all,x.sc,say),pick:g3Pick,load:g3Load,say:toast,onChange:n=>{ const k=g3Cut(); if(!k)return; k.pv=Object.assign(k.pv||{},{data:n}); if(!k.pv.img)k.pv.auto=true; if(k.pv.auto)g3.redo=true; else k.pv.old=true; persistLocal(); }}); }
    catch(e){ console.warn("[3D]",e); g3=null; g3To(board,cid); toast("이 브라우저에서는 3D 화면을 열 수 없어요. 크롬이나 엣지에서 열어 주세요.",true); }
  }
  /* 그림에 맞추기: 컷 그림에서 사람을 찾아(js/match.js, 이 컴퓨터 안에서만) 카메라·인물 자리를 계산한다.
     누가 누구인지는 인물 시트의 옷 색으로 짝짓는다. 틀리면 3D 화면 옆 칸의 '자리 바꾸기'로 고친다. */
  const g3Looks=new Map();   // 시트 그림 → 옷 색
  async function g3Match(src,men,all,sc,say,said){
    if(!window.PvMatch){ await loadScript("js/match.js"); if(!window.PvMatch)throw new Error("인터넷 연결을 확인하고 다시 눌러 주세요."); }
    if(!g3Match.on)say("준비하는 중… (처음 한 번)"); const M=await PvMatch.load(); g3Match.on=true; say("맞추는 중…");
    const pic=async u=>{ const i=new Image(); i.src=await Lazy.real(u); await i.decode(); return i; }, ratio=frameAspect(sc).r, named=men.map(m=>m.name).filter(Boolean), pool=[...new Set(named.concat(all))];
    const im=await pic(src), P=await M.people(im,{ratio,max:Math.max(1,pool.length||6)}); if(!P.length)throw new Error("그림에서 사람을 찾지 못했어요. 사람이 보이는 그림에서만 맞출 수 있어요.");
    let cand=said&&said.length&&P.length<=said.length?said:P.length<=new Set(named).size?[...new Set(named)]:pool, who=null;
    if(cand.length>1){ const looks=[]; for(const n of cand){ const a=assetMatch(assetList("char"),n), u=a&&a.img; let l=null; if(u){ l=g3Looks.get(u); if(l===undefined){ try{ const q=(await M.people(await pic(u),{max:3})).map(p=>p.look).filter(Boolean); l=q.length?[0,1,2].map(k=>q.map(v=>v[k]).sort((a,b)=>a-b)[q.length>>1]):null; }catch(e){ l=null; } g3Looks.set(u,l); } } looks.push(l); } who=PvMatch.names(P,looks); }
    if(said&&said.length===1&&P.length===2&&cand.length===2&&cand.includes(said[0])){ const f=P.map(p=>p.kp.slice(0,5).reduce((a,k)=>a+k[2],0)/5), i=f[0]>f[1]?0:1; if(f[i]>.5&&f[1-i]<.45){ const a=cand.indexOf(said[0]); who=i?[1-a,a]:[a,1-a]; } }   // 설명에 한 사람만 나오고 한 사람만 얼굴이 보이면 그 사람
    const names=P.map((_,i)=>who?cand[who[i]]:cand[i]).map((n,i)=>n||"인물 "+(i+1)), h=n=>(men.find(m=>m.name===n)||{}).h||1.7;
    return {men:names,P,im,fit:PvMatch.solve(P,{ratio,heights:names.map(h)})};
  }
  function g3To(board,cid){ if(!board){ renderVideo(); return; } openSceneWorkspace(board); navSync(); const i=swCutArr().findIndex(c=>c.cid===cid), e=$("#sb-grid").querySelector('[data-i="'+i+'"]'); if(e)e.scrollIntoView({block:"center"}); }
  function g3Close(){ const m=g3; g3Drop(); persistLocal(); if(m)g3To(m.board,m.cid); }
  // 닫기. 고친 내용은 그때그때 저장돼 있다. 아직 '이 컷에 저장'을 누른 적 없는 컷은 보이는 첫 화면만 새로 찍어 둔다(auto).
  function g3Drop(){ const m=g3; if(!m)return; const c=g3Cut(); if(m.pv){ if(c&&c.pv){ c.pv.data=m.pv.data(); if(m.redo&&c.pv.auto)try{ const old=c.pv.img; c.pv.img=g3Put(m.pv.still(0)); c.pv.ts=Date.now(); c.pv.dur=vdDur(c); if(old)setTimeout(()=>vgFree([{mid:old}]),0); }catch(e){ console.warn("[3D]",e); } } m.pv.destroy(); } g3=null; if(m.pid===curProjectId)vgFree([...m.sets].map(mid=>({mid}))); }
  async function g3Save(){
    const m=g3; if(!m||!m.pv||m.busy)return; m.busy=true; const b=$(".g3-save"), k=$("[data-g3close]"); b.disabled=k.disabled=true;
    try{
      await m.pv.ready(); if(g3!==m)return; const img=m.pv.still(0); let blob=null, only=false;
      const moves=m.pv.moves(); if(moves)try{ blob=await m.pv.record(p=>{ b.textContent="영상으로 저장하는 중 "+Math.round(p*100)+"%"; }); }catch(e){ if(g3!==m)return; if(e&&e.hid)throw e; console.warn("[3D] 영상",e); }
      const vd=blob&&blob.size&&blob.size<=FP_MAX?await upReadURL(blob):""; only=moves&&!vd; if(g3!==m)return;
      const c=g3Cut(); if(!c)return; const put=g3Put;
      const old=g3Files(c), data=m.pv.data(), pv={data,img:put(img),dur:data.dur,ts:Date.now()}; if(vd)Object.assign(pv,{vid:put(vd),type:blob.type,size:blob.size});
      m.pv.destroy(); g3=null; c.pv=pv; if(data.dur!==m.dur)c.duration=data.dur; else pv.dur=vdDur(c);
      const x=vgCtx(); if(x){ if(x.sc.vg)x.g.nodes.forEach(n=>{ if(n.no3)n.no3=n.no3.filter(k=>k!==c.cid); }); persistLocal(); g3To(m.board,m.cid); if(x.sc.vg)x.g.nodes.forEach(n=>vgLater(x,n)); }
      vgFree(old.concat([...m.sets].map(mid=>({mid})))); toast(only?"3D 첫 화면을 저장했어요. 이 브라우저에서는 움직임 영상을 만들 수 없어 그림만 넣었어요.":"3D를 저장했어요. 이 "+cutWord()+"으로 영상을 만들 때 카메라가 이대로 움직여요.");
    }catch(e){ if(g3===m)toast((e&&e.message)||"저장하지 못했어요.",true); }
    finally{ m.busy=false; if(g3===m&&b.isConnected){ b.disabled=k.disabled=false; b.textContent="이 컷에 저장"; } }
  }

  /* ----- 영상 생성 (한 줄 = 영상 하나, 2026-12-30) -----
     노드 캔버스를 대신한다. 맨 위 띠 = 장면 전체, 그 아래 한 줄이 영상 하나: 왼쪽에 이어지는 컷, 오른쪽에 만든 영상과 무엇으로 만들었는지.
     - 저장은 예전 그대로 장면에: sc.vg={v:1,nodes:[{id,cuts:[cid],noP:[cid],no3:[cid],text,out,end,vids:[{…,cuts,pics,cams}],sel}],hide}.
       noP·no3 = 이 영상에서 뺀 그림·3D. 버전의 cuts·pics·cams = 만들 때 쓴 컷·그림·3D(옛 버전에는 pics·cams가 없다). 옛 노드 자리(x·y·pos·fin·row)는 안 쓰고 그대로 둔다.
       컷은 번호가 바뀔 수 있어 컷마다 고유 이름 c.cid로 가리킨다. 손대기 전에는 저장하지 않고 vgDefault로 보여 준다. 컷 하나를 여러 영상에 넣을 수 있다.
     - 컷 아래 이름표: 밝으면 이 영상에 들어가는 재료(누르면 빼고 넣기), '＋'면 아직 없음(그림 = 할 일에 담기, 3D = 3D Previz 열기).
     - 예전 컷 영상(cut.vids)은 그 컷 하나만 있는 영상으로 보인다(cut.vids는 지우지 않는다).
     - 만들기 = 영상 하나가 할 일(note, vidNode) 하나. 결과 영상은 applyVids가 그 영상의 새 버전으로 넣는다.
     - 끝 그림(2026-12-22): n.end={text(마지막 모습), mid·name·by·prompt·ts(그림), from(만들 때의 시작 그림)}. 컷 하나짜리 영상에서만 쓴다.
       시작 그림을 고쳐서 만들어야 영상 중간에 배경이 튀지 않는다(시험으로 확인). 그림만 먼저 맡기면 할 일 endimg(endNode), 글만 적고 영상을 맡기면 Claude가 끝 그림부터 만든다.
     - 버전과 설정(2027-01-02): 영상마다 네 가지 설정(길이 dur, 콘티 그림 ref=1이면 참고만, 재료 noA·addA, 카메라 cam·camt)과 text·noP·no3(VG_K)를 가진다.
       만들 때의 설정은 버전에 남는다: v.set(그대로), v.res(그때의 길이·재료·첫 화면·3D), v.from(어느 버전에서 고쳤는지), v.th(작은 그림), v.off(치운 버전).
       n.rep = 대표(이어 보기에 나오는 것, vgCur), n.pin = 직접 고른 대표, n.sel = 지금 보는 버전(vgView, ""면 준비 중인 새 버전).
       만든 버전을 보다가 설정을 바꾸면 그 설정이 n으로 복사되고 n.dr=1(새 버전 준비), n.base=보던 버전. 이미 만든 버전은 바뀌지 않는다(vgTune).
     - n.out===false면 이어 보기에서 뺀 영상. 영상 페이지는 vgOpen(영상 id) 또는 vgCutAt(컷 cid) 하나만 열린다. 목록은 그 아래에 그대로 있어 돌아오면 보던 자리다.
     - 필름 화면 = 타임라인(2027-01-02 사용자 결정): 가로 = 영상 순서, 세로 = 같은 크기의 버전. 맨 윗줄 = 대표들(재생되는 줄, SCRATCH의 타임라인 줄), 그 아래가 다른 버전. 이름은 "Video 01". 칸은 모두 16:9.
       가장 단순하게 비운 상태에서 필요한 것만 더해 간다(같은 날 사용자 방침): 흰 재생선(영상 사이 구분선은 남긴다), 칸 안의 만들기·전달 버튼, 준비 중 칸은 지웠다. 만들기는 칸을 눌러 여는 페이지와 위쪽 흰 버튼에서. 컷과 글은 목록에 두지 않고 페이지에만 둔다.
     - 필름 화면은 버전 관리만, 설정은 영상을 눌러 들어간 페이지에서만 고친다(2027-01-02 사용자 결정, 처음에는 팝업이었다). 오른쪽 옆 창은 쓰지 않는다.
       복사·붙여넣기(vgClip)는 설정만 옮긴다: 붙인 영상에서 새 버전 준비가 된다. 다른 영상에서 온 것은 n.base="@"+버전 id.
     되돌리기(vgUndos)는 저장하지 않는다. */
  var vgOpen="", vgCutAt="", vgCutIn="", vgPickId="", vgUndos={}, vgLate={}, vgSig="", vgAt="", vgCmp=null, vgAdd="", vgFo={}, vgThQ=0, vgThBad={}, vgClip=null;
  const VG_K=["dur","ref","cam","camt","noA","addA","text","noP","no3"];
  // 할 일이 담기거나 끝나거나 지워지면 영상 칸의 표시(담김·맡김·완성)를 맞춘다
  // 콘티 카드와 시트 카드의 "담았어요·만드는 중"도 할 일에 맞춘다(글을 쓰는 중이면 그대로 둔다)
  var cardSig="";
  function cardTasksChanged(){ const k=ctasks.map(t=>t.id+t.status).join(); if(k===cardSig)return; cardSig=k;
    setTimeout(()=>{ if(/^(TEXTAREA|INPUT)$/.test(document.activeElement.tagName)&&!document.activeElement.closest("#aipanel"))return;
      if(pgShown("sw"))renderSBBoard(); else if(pgShown("castpage")&&castView==="assets"&&!aeCur)renderAssets($("#cst-view")); },0); }
  function vgTasksChanged(){ cardTasksChanged(); if(mpView!=="video")return; const k=ctasks.map(t=>t.id+t.status).join(); if(k===vgSig)return;
    setTimeout(()=>{ if(mpView!=="video"||$("#mpage").contains(document.activeElement)&&/^(TEXTAREA|VIDEO)$/.test(document.activeElement.tagName))return; vgSig=k; renderVideo(); },0); }
  function vdDur(c){ return normSec(c.duration)||CUT_DEF_DUR; }
  // how "3"이면 그림이 있어도 3D 화면을 보여 준다
  function vdPicHTML(c,how){ const p=c?tlPic(c):"", d=(!p||how==="3")&&g3Img(c); return p||d?'<img alt="" draggable="false" src="'+(d||frameDataURI(p))+'">':'<div class="vd-none">아직 그림이 없어요</div>'; }
  function vgCids(arr){ const seen=new Set(); arr.forEach(c=>{ if(!c.cid||seen.has(c.cid))c.cid=nid("c"); seen.add(c.cid); }); }
  function vgDefault(arr){
    const nodes=[]; let run=null, len=0;   // 처음에는 15초 안팎씩 묶는다(영상 모델이 한 번에 만드는 길이)
    arr.forEach(c=>{ const vids=(c.vids||[]).map(v=>Object.assign({},v,{cuts:v.cuts||[c.cid]}));
      if(vids.length){ run=null; nodes.push({id:"n"+c.cid,cuts:[c.cid],vids,sel:c.vidSel}); return; }
      if(c.off)return;
      if(!run||len+vdDur(c)>15){ nodes.push(run={id:"n"+c.cid,cuts:[],vids:[]}); len=0; } run.cuts.push(c.cid); len+=vdDur(c); });
    return {v:1,sp:1,nodes};
  }
  // 보기용. arr에서 지워진 컷은 빼고 컷 순서대로 맞춘다. edit=true면 장면에 저장할 그래프로 만든다.
  function vgGet(sc,arr,edit){
    vgCids(arr); const has=sc.vg&&Array.isArray(sc.vg.nodes), g=has?sc.vg:vgDefault(arr), at=new Map(arr.map((c,i)=>[c.cid,i])), linked=new Set();
    g.nodes.forEach(n=>{ if(!Array.isArray(n.vids))n.vids=[];
      n.cuts=[...new Set(n.cuts||[])].filter(k=>at.has(k)).sort((a,b)=>at.get(a)-at.get(b)); n.cuts.forEach(k=>linked.add(k)); });
    g.hide=(g.hide||[]).filter(k=>at.has(k)&&!linked.has(k));
    // 노드 화면 때 손대지 않고 저장된 장면(모든 컷이 영상 하나에)은 한 번만 15초 안팎으로 나눈다
    if(has&&!g.sp){ g.sp=1; g.nodes=[].concat(...g.nodes.map(n=>{ if(n.vids.length||n.end||(n.text||"").trim()||n.id!=="n"+n.cuts[0]||vgSec(vgCuts(n,arr))<=30||ctasks.some(t=>t.vidNode===n.id&&(t.status==="draft"||t.status==="pending")))return [n]; return vgDefault(vgCuts(n,arr).map(c=>({cid:c.cid,duration:c.duration}))).nodes.map(m=>Object.assign(m,n.out===false?{out:false}:{})); })); }
    if(edit)sc.vg=g; return g;
  }
  function vgCuts(n,arr){ return n.cuts.map(k=>arr.find(c=>c.cid===k)).filter(c=>c&&!c.off); }
  function vgSec(list){ return Math.round(list.reduce((s,c)=>s+vdDur(c),0)*10)/10; }
  // 대표 = 이어 보기에 나오는 버전. 예전에 만든 것은 마지막에 고른 버전이 대표다
  function vgCur(n){ const f=k=>k&&n.vids.find(v=>v.id===k); return f(n.rep)||f(n.sel)||n.vids.filter(v=>!v.off).pop()||n.vids[n.vids.length-1]||null; }
  // 지금 보는 버전. null이면 아직 안 만든 새 버전(준비 중)
  function vgView(n){ return n.vids.length&&!(n.dr&&n.sel==="")?n.vids.find(v=>v.id===n.sel)||vgCur(n):null; }
  function vgPick(o){ const k={}; VG_K.forEach(f=>{ if(o[f]!==undefined)k[f]=JSON.parse(JSON.stringify(o[f])); }); return k; }
  function vgSet(n){ const v=vgView(n); return v&&v.set||n; }   // 지금 보는 것의 설정
  const vgTxt=S=>[S.text,S.cam==="3"?"":S.camt].concat((S.addA||[]).map(k=>"@"+k.slice(k.indexOf(":")+1))).filter(Boolean).join("\n"), vgKey=o=>o.k+":"+o.n;
  function vgAs(sc,S){ return apUsed(sc,vgTxt(S)).filter(o=>!(S.noA||[]).includes(vgKey(o))); }
  // 설정이 실제로 무엇이 되는지: 길이·재료·첫 화면으로 쓰는 컷·3D를 쓰는지
  function vgRes(x,n,S){ const cs=vgCuts(n,x.arr), c=cs[0]; return {sec:S.dur||vgSec(cs),as:vgAs(x.sc,S).map(vgKey),f:!S.ref&&c&&vgPics(S,[c]).length?c.cid:"",p:vgPics(S,cs).length,k3:vgCams(S,cs).length>0}; }
  function vgResV(x,n,v){ return v.res||vgRes(x,n,v.set||n); }
  function vgInFin(n,arr){ return n.out!==false&&vgCuts(n,arr).length>0; }
  // 보여 주는 순서 = 넣은 컷 가운데 마지막 컷의 순서(앞 컷을 뒤 영상에 한 번 더 넣어도 번호가 안 바뀌게). 빈 영상은 맨 뒤.
  // ＋로 사이에 넣은 영상(n.af = 바로 앞 영상의 id, "^"는 맨 앞)은 컷과 상관없이 그 영상 바로 뒤에 둔다.
  function vgOrder(g,arr){ const f=n=>{ if(n.af==="^")return -1; const l=vgCuts(n,arr), c=l[l.length-1]; return c?arr.indexOf(c):1e6; }; return g.nodes.map((n,i)=>[f(n),i,n]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).map(x=>x[2]).reduce((o,n,i,all)=>{ const go=k=>{ if(o.includes(k))return; o.push(k); g.nodes.forEach(m=>{ if(m.af===k.id)go(m); }); }; if(!g.nodes.some(m=>m.id===n.af))go(n); if(i===all.length-1)all.forEach(go); return o; },[]); }
  // 칸 하나를 빼기: 그 뒤에 매달린 영상은 앞 영상에 이어 둔다
  function vgOut(g,arr,n,to){ if(!to){ const o=vgOrder(g,arr); to=(o[o.indexOf(n)-1]||{}).id; } g.nodes.forEach(k=>{ if(k.af===n.id){ if(to&&to!==k.id)k.af=to; else delete k.af; } }); g.nodes=g.nodes.filter(k=>k!==n); }
  // 이 영상에 들어가는 그림·3D
  function vgPics(n,list){ return list.filter(c=>tlPic(c)&&!(n.noP||[]).includes(c.cid)); }
  function vgCams(n,list){ return n.cam==="t"?[]:list.filter(c=>g3Has(c)&&!(n.no3||[]).includes(c.cid)); }
  function vgPicTask(sc,c){ return ctasks.find(t=>t.kind==="frames"&&(t.status==="draft"||t.status==="pending")&&t.projectId===curProjectId&&t.sceneId===sc.id&&(t.items||[]).some(i=>i.tid?i.tid===c.tid:i.number===c.number)); }
  function vgTask(sc,n,arr){
    return ctasks.find(t=>(t.status==="draft"||t.status==="pending")&&t.projectId===curProjectId&&t.sceneId===sc.id&&
      (t.vidNode?t.vidNode===n.id:Array.isArray(t.vidCuts)&&vgCuts(n,arr).some(c=>t.vidCuts.includes(c.number)))); }
  function vgCtx(edit){ const sc=scenes.find(s=>s.id===vdScene), arr=sc?cutsByScene[sc.id]||[]:[]; return sc?{sc,arr,g:vgGet(sc,arr,edit)}:null; }
  // 고치기: 장면에 저장하고 다시 그린다. 이미 담아 둔 할 일은 바뀐 내용으로 맞춘다(vgLater).
  function vgEdit(fn){ const x=vgCtx(true); if(!x)return; const was=vgSnap(x.g), r=fn(x.g,x); vgGet(x.sc,x.arr,true); const now=vgSnap(x.g), key=s=>JSON.stringify([s.nodes.map(n=>[n.id,n.cuts,n.out,n.noP,n.no3,n.dr,n.end,Object.entries(n.nd||{}).map(([k,d])=>d.p||d.off!==undefined?[k,d.p,d.off]:0).filter(Boolean),VG_K.map(k=>n[k])]),s.hide]);
    if(key(was)!==key(now)){ const u=vgUndos[x.sc.id]=vgUndos[x.sc.id]||[]; u.push([was,now]); if(u.length>60)u.shift(); }
    persistLocal(); renderVideo(); x.g.nodes.forEach(n=>vgLater(x,n)); return r; }
  // 되돌리기: 영상 나누기·합치기·컷 넣고 빼기를 되돌린다. 만든 영상은 잃지 않고, 그 뒤에 적은 글도 지킨다.
  function vgSnap(g){ return JSON.parse(JSON.stringify({nodes:g.nodes.map(n=>({id:n.id,af:n.af,cuts:n.cuts,out:n.out,...vgPick(n),noP:n.noP||[],no3:n.no3||[],text:n.text||"",end:n.end||null,sel:n.sel,rep:n.rep,pin:n.pin,dr:n.dr,base:n.base,nd:n.nd,vids:n.vids.map(v=>v.id)})),hide:g.hide})); }
  function vgUndo(){
    const x=vgCtx(true), u=x&&vgUndos[x.sc.id]; if(!u||!u.length)return; const [b,a]=u.pop(), g=x.g, cur=g.nodes, all=new Map(), put=new Set();
    cur.forEach(n=>n.vids.forEach(v=>all.set(v.id,v)));
    g.nodes=b.nodes.map(n=>{ const m=cur.find(k=>k.id===n.id), an=a.nodes.find(k=>k.id===n.id), mine=k=>m&&an&&JSON.stringify(m[k]||null)!==JSON.stringify(an[k]||null)?m[k]:n[k], o=Object.assign({},n,{text:mine("text"),end:mine("end"),vids:n.vids.map(k=>all.get(k)).filter(Boolean)});
      VG_K.concat(["rep","pin","dr","base"]).forEach(k=>{ if(k==="noP"||k==="no3"||k==="text")return; const q=mine(k); if(q==null)delete o[k]; else o[k]=q; });
      { const a=n.nd||{}, c=m&&m.nd||{}, w={}; new Set(Object.keys(a).concat(Object.keys(c))).forEach(k=>{ const d=Object.assign({},a[k]); if(c[k]&&c[k].x!==undefined){ d.x=c[k].x; d.y=c[k].y; } if(Object.keys(d).length)w[k]=d; }); if(Object.keys(w).length)o.nd=w; else delete o.nd; }   // 노드 자리는 지금 자리를 지킨다
      o.vids.forEach(v=>put.add(v.id)); if(!o.end)delete o.end; if(o.out!==false)delete o.out; return o; });
    cur.forEach(n=>{ const left=n.vids.filter(v=>!put.has(v.id)), o=g.nodes.find(k=>k.id===n.id); if(o){ if(left.length){ o.vids=o.vids.concat(left); if(left.some(v=>v.id===n.sel))o.sel=n.sel; } return; } if(left.length||veHas(n)&&!g.nodes.some(k=>k.end&&k.end.mid===n.end.mid))g.nodes.push(Object.assign(n,{vids:left})); else vgDropDraft(x.sc,n); });
    g.hide=b.hide; vgPickId=""; vgGet(x.sc,x.arr,true); persistLocal(); renderVideo(); g.nodes.forEach(n=>vgLater(x,n));
  }
  const vgNos=(arr,ks)=>ks.map(k=>arr.find(c=>c.cid===k)).filter(Boolean).map(c=>cutNo(c.number)).join(", ");
  // 만든 뒤에 바뀐 것
  function vgChanged(arr,n,v){ if(!v)return ""; const S=v.set||n, cs=vgCuts(n,arr), out=[], ids=l=>l.map(c=>c.cid), dif=(t,now,was)=>{ const a=now.filter(k=>!was.includes(k)), b=was.filter(k=>!now.includes(k)&&arr.some(c=>c.cid===k)); if(a.length)out.push(t+" "+vgNos(arr,a)+" 넣음"); if(b.length)out.push(t+" "+vgNos(arr,b)+" 뺌"); };
    if(Array.isArray(v.cuts))dif(cutWord(),ids(cs),v.cuts);
    if(Array.isArray(v.pics)){ const on=k=>n.cuts.includes(k); dif("그림",ids(vgPics(S,cs)),v.pics.filter(on)); dif("3D",ids(vgCams(S,cs)),(v.cams||[]).filter(on));
      const late=cs.filter(c=>v.pics.includes(c.cid)&&["image","storyboard"].map(k=>repVer((c.pipe||{})[k])).find(q=>q&&q.svg)?.ts>v.ts), l3=cs.filter(c=>(v.cams||[]).includes(c.cid)&&c.pv&&c.pv.ts>v.ts);
      if(late.length)out.push("그림 "+vgNos(arr,ids(late))+" 새로 만듦"); if(l3.length)out.push("3D "+vgNos(arr,ids(l3))+" 고침"); }
    return out.join(", "); }

  /* ----- 버전(2027-01-02 사용자 결정: 마음에 들 때까지 여러 번 만드는 일이 필름의 중심) ----- */
  function vgDiff(x,n,a,b,ra,rb){ const nm=k=>k.slice(k.indexOf(":")+1), out=[], t=s=>(s||"").trim(), ta=a.cam==="3"||ra.k3?"":t(a.camt), tb=b.cam==="3"||rb.k3?"":t(b.camt);
    if(ra.sec!==rb.sec)out.push("길이를 "+rb.sec+"초로"); rb.as.filter(k=>!ra.as.includes(k)).forEach(k=>out.push(nm(k)+" 넣음")); ra.as.filter(k=>!rb.as.includes(k)).forEach(k=>out.push(nm(k)+" 뺌"));
    if(!!ra.f!==!!rb.f)out.push(rb.f?"콘티 그림을 첫 화면으로":"콘티 그림은 참고만"); else if((a.noP||[]).join()!==(b.noP||[]).join())out.push("쓰는 콘티 그림 바꿈");
    if(ra.k3!==rb.k3)out.push("카메라를 "+(rb.k3?"3D로":"글로")); else if(ta!==tb)out.push("카메라 글 고침"); if(t(a.text)!==t(b.text))out.push("바라는 점 고침"); return out.join(", "); }
  // 어느 버전에서 무엇을 바꿨는지 한 줄. v가 없으면 준비 중인 새 버전
  function vgNote(x,n,v){ const fid=v?v.from:n.base, i=n.vids.findIndex(k=>k.id===fid), f=n.vids[i];
    if(v&&v.by!=="claude")return "직접 올린 영상"; if((fid||"")[0]==="@"){ const o=vgOrder(x.g,x.arr), k=o.findIndex(m=>m.vids.some(q=>q.id===fid.slice(1))); return (k<0?"복사한 설정":vgNm(k)+" "+verLabel(o[k].vids.findIndex(q=>q.id===fid.slice(1))+1)+" 설정")+"에서 시작"; }
    if(!f)return !v||!n.vids.indexOf(v)?"처음 설정":v.set&&!v.est?"새 설정":"예전에 만든 영상";
    const d=vgDiff(x,n,f.set||n,v?v.set||n:n,vgResV(x,n,f),v?vgResV(x,n,v):vgRes(x,n,n)); return d?verLabel(i+1)+"에서 "+d:verLabel(i+1)+" 설정 그대로 한 번 더"; }
  // 설정 고치기. 만든 버전을 보고 있었다면 그 설정을 복사해 새 버전 준비를 시작한다. 만든 버전은 그대로 남는다
  function vgTuneIn(n,x){ const v=vgView(n); if(!v)return; n.vids.forEach(k=>{ if(!k.set){ k.set=vgPick(n); k.est=1; } });
    if(n.dr)toast("준비 중이던 "+verLabel(n.vids.length+1)+" 설정을 이 설정으로 바꿨어요."); if(!n.rep)n.rep=vgCur(n).id;
    const S=vgPick(v.set); VG_K.forEach(k=>{ if(S[k]===undefined)delete n[k]; else n[k]=S[k]; }); n.base=v.id; n.dr=1; n.sel=""; }
  function vgCopy(id,vid){ const x=vgCtx(), n=x&&x.g.nodes.find(k=>k.id===id), v=n&&n.vids.find(k=>k.id===vid); if(!n)return; vgClip={pid:curProjectId,S:vgPick(v&&v.set||n),id,vid:v?v.id:"",base:n.base};
    toast(verLabel((v?n.vids.indexOf(v):n.vids.length)+1)+" 설정을 복사했어요. 원하는 영상의 ⋯ 메뉴에서 ‘붙여넣기’를 눌러 주세요."); vgGoto(id); renderVideo(); }
  function vgPaste(id){ const c=vgClip, y=vgCtx(), m=y&&y.g.nodes.find(k=>k.id===id); if(!m||!c||c.pid!==curProjectId)return; if(vgLock(y,m)){ toast("지금 만드는 영상이 끝나면 붙여 넣을 수 있어요."); return; }
    vgAt=id; vgEdit(g=>{ const n=g.nodes.find(k=>k.id===id), S=JSON.parse(JSON.stringify(c.S)); ["noP","no3"].forEach(k=>{ if(S[k])S[k]=S[k].filter(q=>n.cuts.includes(q)); });
      if(n.vids.length){ n.vids.forEach(k=>{ if(!k.set){ k.set=vgPick(n); k.est=1; } }); if(!n.rep)n.rep=vgCur(n).id; n.dr=1; n.sel=""; }
      VG_K.forEach(k=>{ if(S[k]===undefined)delete n[k]; else n[k]=S[k]; }); const b=c.id===id?c.vid||c.base:"@"+c.vid; if(b)n.base=b; else delete n.base; vgCutAt=""; vgOpen=id; });
    toast(verLabel(m.vids.length+1)+" 준비에 설정을 붙여 넣었어요."); }
  function vgLock(x,n){ const t=vgTask(x.sc,n,x.arr); return !!t&&t.status==="pending"; }
  function vgTune(id,fn){ const y=vgCtx(), m=y&&y.g.nodes.find(k=>k.id===id); if(!m)return; if(vgLock(y,m)){ toast("지금 만드는 영상이 끝나면 바꿀 수 있어요."); return; }
    vgAt=id; vgEdit((g,x)=>{ const n=g.nodes.find(k=>k.id===id); vgTuneIn(n,x); if(fn)fn(n,x); }); }
  function vgTuneBtn(id,a){ const i=a.indexOf(":"), k=a.slice(0,i), q=a.slice(i+1); vgTune(id,(n,x)=>{ const flip=f=>{ const l=n[f]||[]; n[f]=l.includes(q)?l.filter(c=>c!==q):l.concat(q); }, put=(f,on)=>{ const l=(n[f]||[]).filter(c=>c!==q); if(on)l.push(q); if(l.length)n[f]=l; else delete n[f]; };
      if(k==="dur"){ if(q==="0")delete n.dur; else n.dur=Math.max(1,Math.min(60,(q==="1"?Math.floor:Math.ceil)(vgRes(x,n,n).sec)+ +q)); }
      else if(k==="ref"){ if(q==="1")n.ref=1; else delete n.ref; } else if(k==="cam")n.cam=q; else if(k==="noP"||k==="no3")flip(k);
      else if(k==="noA"){ put("addA",false); if(vgAs(x.sc,n).some(o=>vgKey(o)===q))put("noA",true); } else if(k==="addA"){ put("noA",false); if(!vgAs(x.sc,n).some(o=>vgKey(o)===q))put("addA",true); } }); }
  // 버전 보기: 그 칸만 다시 그린다(다른 영상이 깜빡이지 않게)
  function vgLook(id,vid){ const x=vgCtx(true), n=x&&x.g.nodes.find(k=>k.id===id); if(!n)return; if(!n.rep&&n.vids.length)n.rep=vgCur(n).id; n.sel=vid; vgGoto(id); persistLocal(); vgPaint(id); if(vgOpen===id)renderVideo(); }
  function vgGoto(id){ vgAt=id; $("#mpage").querySelectorAll(".vs-row").forEach(e=>e.classList.toggle("on",e.dataset.vn===id)); }
  function vgPaint(id){ const x=vgCtx(), el=$("#vs-"+id), ord=x?vgOrder(x.g,x.arr):[], i=ord.findIndex(n=>n.id===id); if(!el||i<0)return; const l=el.querySelector(".vs-vl"), at=l?l.scrollTop:0, b=document.createElement("div");
    b.innerHTML=vgRowHTML(x,ord[i],i,ord); const nu=b.firstElementChild; el.replaceWith(nu); const k=nu.querySelector(".vs-vl"), on=k.querySelector(".vs-vc.on"); k.scrollTop=at; if(on)on.scrollIntoView({block:"nearest",inline:"nearest"}); vgThumbs(); }
  function vgRep(id,vid){ vgEdit(g=>{ const n=g.nodes.find(k=>k.id===id); if(n){ n.rep=vid; n.pin=1; } }); }
  function vgOff(id,vid,on){ vgEdit(g=>{ const n=g.nodes.find(k=>k.id===id), v=n&&n.vids.find(k=>k.id===vid); if(!v)return; if(!n.rep)n.rep=vgCur(n).id; if(on){ v.off=1; n.sel=vgCur(n).id; } else delete v.off; }); }
  function vgStop(id){ vgEdit((g,x)=>{ const n=g.nodes.find(k=>k.id===id); if(!n||vgLock(x,n))return; ctasks.filter(t=>t.vidNode===n.id&&t.sceneId===x.sc.id&&t.status==="draft").forEach(vgDrop); const v=vgCur(n); delete n.dr; delete n.base; if(v){ n.sel=v.id; if(v.set){ const S=vgPick(v.set); VG_K.forEach(k=>{ if(S[k]===undefined)delete n[k]; else n[k]=S[k]; }); } } }); }
  const vgShot=v=>v&&v.th?'<img alt="" draggable="false" src="'+v.th+'">':v&&vgThBad[v.id]&&fpURL(v.mid)?vgClipHTML(v):"", vgClipHTML=v=>'<video src="'+fpURL(v.mid)+'#t=0.1" muted playsinline preload="metadata"></video>', vgWait=t=>!t?"준비 중":t.status==="draft"?"전달 전":"만드는 중";
  function vgNm(i){ return "Video "+String(i+1).padStart(2,"0"); }
  const vgCan=()=>!!vgClip&&vgClip.pid===curProjectId;
  // 아직 안 만든 버전에 보여 줄 그림: 첫 화면으로 쓰는 컷, 없으면 참고하는 컷
  function vgFirst(x,n){ const cs=vgCuts(n,x.arr), R=vgRes(x,n,n); return cs.find(c=>c.cid===R.f)||vgPics(n,cs)[0]; }
  // 타임라인의 한 칸(모두 같은 크기). 누르면 그 버전으로 들어간다. 할 수 있는 일은 ⋯ 안에 있다
  function vgCardHTML(x,n,v,t){ const S=vgView(n), rep=v&&vgCur(n)===v, on=v?S===v||!S&&rep:!S, i=v?n.vids.indexOf(v):n.vids.length, no=verLabel(i+1), go=!v&&t&&t.status==="pending"?'<span class="vs-go">'+(i?no+" ":"")+'만드는 중<i class="vs-br"></i></span>':"";
    return '<div class="vs-vc'+(v?"":" no")+(on?" on":"")+(v&&!rep?" dim":"")+(v&&v.off?" off":"")+'"><button class="vs-vm" data-vsel="'+(v?v.id:"")+'" aria-label="'+no+' 열기" title="'+fpA(vgNote(x,n,v))+'"><span class="vs-vt"'+(v?' data-th="'+v.id+'"':'')+'>'+(v?vgShot(v):"")+'</span>'+(v?'<span class="vs-vx"><b>'+no+'</b>'+(rep&&n.vids.length>1?'<u>대표</u>':'')+'</span>':'')+'</button>'+go+'<button class="vs-mn" data-vcm="'+(v?v.id:"")+'" aria-label="'+no+' 메뉴">⋯</button></div>'; }
  function vgCardMenu(b,id,vid){ const x=vgCtx(), n=x&&x.g.nodes.find(k=>k.id===id), v=n&&n.vids.find(k=>k.id===vid), t=n&&vgTask(x.sc,n,x.arr), l=[]; if(!n)return;
    if(v&&v.off)l.push(["되살리기",()=>vgOff(id,vid,false)],["삭제",()=>vdDel(id,vid)]);
    else { if(v&&vgCur(n)!==v)l.push(["대표로",()=>vgRep(id,vid)]); l.push(["복사",()=>vgCopy(id,vid)]); if(vgCan())l.push(["붙여넣기",()=>vgPaste(id)]); if(v&&n.vids.length>1)l.push(["비교",()=>vgCmpOpen(id,vid)],["치우기",()=>vgOff(id,vid,true)]); if(!v&&n.vids.length&&!(t&&t.status==="pending"))l.push(["그만두기",()=>vgStop(id)]); }
    vgGoto(id); nMenu(b,l); }
  // 맨 위 = 대표(타임라인 줄), 그다음 지금 만들고 있는 새 버전(준비만 한 것은 페이지에서만 보인다), 그 아래로 나머지(새것부터)
  function vgRows(x,n,t){ const c=vgCur(n), l=n.vids.filter(v=>!v.off&&v!==c).reverse(); return (c?[c]:[]).concat(!c||t&&t.status==="pending"?[null]:[],l); }
  function vgStackHTML(x,n,t){ const c=vgCur(n), off=n.vids.filter(v=>v.off&&v!==c).reverse(), fo=vgFo[n.id];
    return vgRows(x,n,t).map(v=>vgCardHTML(x,n,v,t)).join("")+(off.length?'<button class="vs-of" data-vfo="1" aria-expanded="'+!!fo+'">치운 버전 '+off.length+'개 '+(fo?"접기":"보기")+'</button>'+(fo?off.map(v=>vgCardHTML(x,n,v,t)).join(""):""):""); }

  // 비교: 두 영상을 나란히, 다른 설정만 밝게
  function vgCmpHTML(x){ const n=vgCmp&&x.g.nodes.find(k=>k.id===vgCmp.id), two=n&&[vgCmp.a,vgCmp.b].map(k=>n.vids.find(v=>v.id===k)); if(!two||!two[0]||!two[1]){ vgCmp=null; return ""; }
    const row=v=>{ const S=v.set||n, R=vgResV(x,n,v), c=x.arr.find(k=>k.cid===R.f); return [["길이",R.sec+"초"],["콘티 그림",c?cutNo(c.number)+"로 시작":R.p===0?"없음":"참고만 하기"],["재료",R.as.map(k=>k.slice(k.indexOf(":")+1)).join(", ")||"없음"],["카메라",R.k3?"3D로 직접 잡기":"글"+((S.camt||"").trim()?": "+S.camt.trim():"로 설명")],["바라는 점",(S.text||"").trim()||"없음"]]; }, rs=two.map(row);
    return '<div class="vs-cmp" data-vn="'+n.id+'"><div class="vs-ch2"><b>두 버전 비교</b><span class="s">다른 곳만 밝게 보여요</span><span class="grow"></span><button class="btn" data-vcx="1">닫기</button></div><div class="vs-c2">'+two.map((v,z)=>'<div><div class="vs-tab">'+n.vids.map((k,i)=>k.off&&k!==v?'':'<button data-vcs="'+z+':'+k.id+'" aria-pressed="'+(k===v)+'">'+verLabel(i+1)+'</button>').join("")+'</div><div class="vs-fr">'+(fpURL(v.mid)?'<video src="'+fpURL(v.mid)+'#t=0.1" preload="metadata" playsinline controls></video>':'<div class="vs-none">영상 파일을 아직 받지 못했어요</div>')+'</div><dl>'+rs[z].map((q,i)=>'<dt>'+q[0]+'</dt><dd'+(q[1]!==rs[1-z][i][1]?' class="x"':'')+'>'+esc(q[1])+'</dd>').join("")+'</dl>'+(vgCur(n)===v?'<span class="vs-rp">대표</span>':'<button class="btn" data-vrep="'+v.id+'">이 버전을 대표로</button>')+'</div>').join("")+'</div></div>'; }
  // 버전의 작은 그림: 영상에서 한 장면을 떠서 버전에 넣어 둔다(한 번만)
  async function vgThumb(v){ const src=await Lazy.real(fpURL(v.mid)); if(!src)return ""; const el=document.createElement("video"); el.muted=true; el.playsInline=true; el.preload="auto";
    const on=(e,ms)=>new Promise((ok,no)=>{ const t=setTimeout(no,ms); el.addEventListener(e,()=>{ clearTimeout(t); ok(); },{once:true}); el.addEventListener("error",()=>{ clearTimeout(t); no(); },{once:true}); });
    try{ const a=on("loadeddata",9000); el.src=src; await a; const b=on("seeked",5000); el.currentTime=Math.min(.5,(isFinite(el.duration)?el.duration:1)/2); await b; if(!el.videoWidth)return "";
      const c=document.createElement("canvas"), k=420/Math.max(el.videoWidth,el.videoHeight); c.width=Math.round(el.videoWidth*k); c.height=Math.round(el.videoHeight*k); c.getContext("2d").drawImage(el,0,0,c.width,c.height); return c.toDataURL("image/jpeg",.72); }catch(_){ return ""; } finally{ el.removeAttribute("src"); el.load(); } }
  async function vgThumbs(){ if(vgThQ)return; vgThQ=1; try{ for(;;){ const x=mpView==="video"&&vgCtx(); if(!x)break; const shown=[...$("#mpage").querySelectorAll("[data-th]")].filter(e=>!e.querySelector("img")).map(e=>e.dataset.th), all=[].concat(...x.g.nodes.map(n=>n.vids)), v=all.find(k=>!k.th&&!vgThBad[k.id]&&shown.includes(k.id)&&fpURL(k.mid)); if(!v)break;
        const th=await vgThumb(v), y=vgCtx(), w=y&&[].concat(...y.g.nodes.map(n=>n.vids)).find(k=>k.id===v.id); if(!th||!w){ vgThBad[v.id]=1; if(w)document.querySelectorAll('[data-th="'+v.id+'"]').forEach(e=>{ if(!e.firstChild)e.innerHTML=vgClipHTML(w); }); continue; } w.th=th; persistLocal(); document.querySelectorAll('[data-th="'+v.id+'"]').forEach(e=>{ e.innerHTML='<img alt="" draggable="false" src="'+th+'">'; }); } }finally{ vgThQ=0; } }

  function renderVideo(){
    if(g3){ if(g3Cut()&&g3.sid===vdScene&&$("#g3-box"))return; g3Drop(); }   // 3D로 잡는 중에는 그 화면을 지킨다
    if(!scenes.some(s=>s.id===vdScene))vdScene=(scenes.find(s=>s.id===swSceneId||s.id===selectedSceneId)||scenes.find(s=>(cutsByScene[s.id]||[]).length)||scenes[0]||{}).id||null;
    if(vdScene)atScene[activeId]=vdScene;
    const x=vgCtx(), cw=cutWord(), mp=$("#mpage");
    if(!x){ mp.innerHTML='<div class="nempty"><h2>시나리오가 먼저예요</h2><p>장면을 나누고 콘티를 만들면 여기서 영상을 만들어요.</p></div>'; flowSoon(); return; }
    const {sc,arr,g}=x; applyFrameAspect(sc);
    if(!arr.some(c=>!c.off)){ mp.innerHTML='<div class="nempty"><h2>콘티가 먼저예요</h2><p>이 장면에는 아직 '+cw+'이 없어요.</p></div>'; flowSoon(); return; }
    const old=mp.querySelector(".vs"), same=old&&old.dataset.sc===sc.id, top=same?mp.querySelector(".vs-list").scrollTop:0, lft=same?mp.querySelector(".vs-list").scrollLeft:0, sb=same&&mp.querySelector(".vs-sb"), stop=sb?sb.scrollTop:0, vtop={}; if(same)mp.querySelectorAll(".vs-row").forEach(e=>{ const l=e.querySelector(".vs-vl"); if(l)vtop[e.dataset.vn]=l.scrollTop; });
    const ord=vgOrder(g,arr), full=ord.filter(n=>vgInFin(n,arr)), done=full.filter(vgCur).length, todo=ord.filter(n=>vgCuts(n,arr).length&&!vgCur(n)&&!vgTask(sc,n,arr)&&!veTask(sc,n)), used=new Set([].concat(...g.nodes.map(n=>n.cuts))), free=arr.filter(c=>!c.off&&!used.has(c.cid)), undo=(vgUndos[sc.id]||[]).length;
    if(vgOpen&&!g.nodes.some(n=>n.id===vgOpen))vgOpen=""; if(vgCutAt&&!arr.some(c=>c.cid===vgCutAt))vgCutAt=""; if(vgPickId&&vgPickId!==vgOpen)vgPickId="";
    if(vgCutAt&&!g.nodes.some(n=>n.id===vgCutIn&&n.cuts.includes(vgCutAt)))vgCutIn=(ord.find(n=>n.cuts.includes(vgCutAt))||{}).id||"";
    if(!ord.some(n=>n.id===vgAt))vgAt=(ord[0]||{}).id||""; if(vgOpen)vgAt=vgOpen;
    mp.innerHTML='<div class="vs" data-sc="'+sc.id+'"><div class="vs-list">'+   // 이어 보기·되돌리기·남은 영상 만들기는 새 틀(#nline, #nhead)에 있다
      ord.map((n,i)=>vgRowHTML(x,n,i,ord)).join("")+
      '<div class="vs-add"><button class="btn" data-vgadd="1">＋ 영상 추가</button>'+(free.length?'<span class="s">아직 영상에 안 넣은 '+cw+': '+free.map(c=>cutNo(c.number)).join(", ")+'</span>':'')+'</div></div>'+vgSideHTML(x,ord)+vgCmpHTML(x)+'</div>'; vtMount(x); mp.querySelector(".vs-list").inert=vtB.inert=vtV.inert=!!(vgOpen||vgCutAt);
    mp.querySelectorAll(".vs-row").forEach(e=>{ const n=g.nodes.find(k=>k.id===e.dataset.vn), l=e.querySelector(".vs-vl"); if(l)l.scrollTop=n&&n.vids.length&&!vgView(n)?0:vtop[n.id]||0; }); vgThumbs();
    { const l=mp.querySelector(".vs-list"), o=l.querySelector(".vs-row.on"), k=vgOpen||vgCutAt; l.scrollTop=top; l.scrollLeft=lft; if(o&&renderVideo.at!==k)o.scrollIntoView({block:"nearest",inline:"nearest"}); renderVideo.at=k; } const s2=mp.querySelector(".vs-sb"); if(s2){ s2.scrollTop=stop; s2.querySelectorAll("textarea").forEach(mpGrow); } ndMount(); renderHead(); flowSoon();
  }
  function VS_IC(d){ return '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+d+'</svg>'; }
  function vgRowHTML(x,n,i,ord){
    const {sc,arr}=x, cs=vgCuts(n,arr), v=vgCur(n), t=vgTask(sc,n,arr), nx=ord[i+1], sec=v?vgResV(x,n,v).sec:vgRes(x,n,n).sec;
    return '<article class="vs-row'+(vgAt===n.id?" on":"")+(n.out===false?' out" title="이어 보기에서 뺀 영상':"")+'" id="vs-'+n.id+'" data-vn="'+n.id+'"><div class="vs-h"><b>'+vgNm(i)+'</b><span class="s">'+(cs.length?sec+"초":"")+'</span><span class="grow"></span><button class="vs-mn" data-vmn="1" aria-label="'+vgNm(i)+' 메뉴">⋯</button></div><div class="vs-vl">'+vgStackHTML(x,n,t)+'</div></article>'+
      (nx&&cs.length&&vgCuts(nx,arr).length?'<div class="vs-sp"><div class="vs-ic"><button class="vs-mg" data-vgadd="'+n.id+'" aria-label="이 사이에 새 영상 넣기" data-t="새 영상 넣기">'+VS_IC('<path d="M12 5v14M5 12h14"/>')+'</button><button class="vs-mg" data-vmerge="'+n.id+'" aria-label="두 영상을 하나로 합치기" data-t="하나로 합치기">'+VS_IC('<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>')+'</button></div></div>':'<div class="vs-gap"></div>');
  }
  // 영상 하나의 페이지: 왼쪽 = 영상과 버전(컷이면 그림), 오른쪽 = 설정. 제목과 이전·다음·목록으로는 가운데 맨 위 줄(headInfo)에 있다
  function vgSideHTML(x,ord){
    const {sc,arr,g}=x, cw=cutWord(), wrap=(t,at,left,body,foot)=>'<section class="vs-side vs-pop" aria-label="'+t+'"'+at+'><div class="vs-pb"><div class="vs-pl">'+left+'</div><div class="vs-pr"><div class="vs-sb">'+body+'</div>'+(foot?'<div class="vs-sf">'+foot+'</div>':'')+'</div></div></section>';
    if(vgCutAt){ const i=arr.findIndex(c=>c.cid===vgCutAt), c=arr[i], p=tlPic(c), u=g3Img(c), pt=vgPicTask(sc,c), g=g3Has(c), d=g&&c.pv.data.cam, mv={in:"다가가기",out:"물러나기",left:"왼쪽으로",right:"오른쪽으로",up:"올라가기",orbit:"돌아가기",custom:"직접 잡은 움직임",file:"블렌더 카메라"};
      return wrap(scNo(sc.number)+" · "+cutNo(c.number),vgCutIn?' data-vn="'+vgCutIn+'"':"",
        (p?'<button class="vs-big" data-vbig="p">'+vdPicHTML(c)+'</button>':'')+(u?(g&&c.pv.vid&&fpURL(c.pv.vid)?'<video class="vs-big" src="'+fpURL(c.pv.vid)+'" poster="'+u+'" preload="none" controls loop muted playsinline></video>':'<button class="vs-big" data-vbig="3"><img alt="3D 화면" src="'+u+'"></button>'):'')+(p||u?'':'<div class="vs-none">글만 있는 '+cw+'이에요</div>'),
        '<p>'+esc(c.description||"")+'</p>'+(c.dialogue?'<p class="s">'+esc(c.dialogue)+'</p>':'')+
        (m=>m&&(p||g)?'<div class="vs-b">'+(p?'<button class="btn" data-vmat="noP:'+c.cid+'">'+((vgSet(m).noP||[]).includes(c.cid)?"영상에 그림 다시 쓰기":"영상에 그림 안 쓰기")+'</button>':'')+(g?'<button class="btn" data-vmat="no3:'+c.cid+'">'+((vgSet(m).no3||[]).includes(c.cid)?"영상에 3D 다시 쓰기":"영상에 3D 안 쓰기")+'</button>':'')+'</div>':'')(x.g.nodes.find(k=>k.id===vgCutIn))+
        '<button class="btn" data-g3="'+c.cid+'">'+G3_IC+' 3D Previz 열기</button><p class="s">'+(g?"카메라: "+Math.round(d.mm)+"mm · "+(mv[d.move]||"고정")+(g3Stale(c)?". 저장한 뒤에 바뀌었어요. 열어서 다시 저장해 주세요.":""):"카메라를 직접 잡고 싶을 때만 쓰면 돼요.")+'</p>'+(g?'<button class="vd-del" data-vg3x="'+c.cid+'">3D 지우기</button>':''),
        p?'<button class="btn" data-tboard="'+sc.id+'">콘티에서 재생성</button>':'<button class="btn go" data-vpic="'+c.cid+'"'+(pt?' disabled':'')+'>'+(pt?"할 일 목록에 담았어요":"그림 만들기")+'</button>'); }
    const n=g.nodes.find(k=>k.id===vgOpen); return n?ndHTML(x,n,vgNm(ord.indexOf(n))):"";
  }
  /* ----- 영상 하나의 노드 화면(2027-01-02 사용자 결정: "노드 방식으로 하고 싶어") -----
     왼쪽 재료 노드(출력 하나) → 오른쪽 영상 노드의 입력 자리. 무엇을 어디에 잇느냐가 곧 만드는 방법이다.
     선은 따로 저장하지 않는다: 이어졌는지는 그 버전의 설정(noP·ref·noA·addA·no3·cam·camt·text)과 n.end에서 읽는다. 그래서 버전마다 노드 모양도 기억된다.
     n.nd = {노드 이름:{x,y(직접 옮긴 자리), p:1(안 이어도 화면에 둔다), off(떼어 둔 글이나 끝 그림)}}
     노드 이름: cut | p:컷cid(콘티 그림) | a:인물:이름(시트) | 3:컷cid(3D 카메라) | camt(카메라 설명) | text(바라는 점) | end(끝 그림) | out(영상) */
  var nd={id:"",x:0,y:0,k:1,fit:true,sel:"",at:null}, ndRO=null;
  const ND_PORT={cut:"컷 내용",first:"첫 화면",ref:"참고 그림",as:"인물·장소",cam:"카메라",text:"바라는 점",end:"끝 그림"};
  function ndEndOk(cs){ return cs.length===1&&!!tlPic(cs[0]); }
  function ndList(x,n){ const S=vgSet(n), v=vgView(n), R=v?vgResV(x,n,v):vgRes(x,n,S), cs=vgCuts(n,x.arr), D=n.nd||{}, P=k=>!!(D[k]&&D[k].p), ro=vgLock(x,n)?" readonly":"", cw=cutWord(), pk=vgPickId===n.id, o=[], pics=vgPics(S,cs), cams=vgCams(S,cs), all=apAll();
    const add=(key,port,on,t,body,cls)=>o.push({key,port,on,t,body,cls:cls||""});
    add("cut","cut",cs.length>0,pk?"넣을 "+cw+"을 모두 눌러 주세요":"이 영상의 "+cw,(pk?x.arr.filter(c=>!c.off):cs).map(c=>'<button class="nd-c" '+(pk?'data-vput="'+c.cid+'" aria-pressed="'+n.cuts.includes(c.cid)+'"':'data-vcut="'+c.cid+'"')+' title="'+fpA(c.description||"")+'"><b>'+cutNo(c.number)+'</b><span>'+esc(c.description||"")+'</span><em>'+vdDur(c)+'초</em></button>').join("")+'<button class="nd-b" data-vpick="1">'+(pk?"다 골랐어요":"＋ "+cw+" 고르기")+'</button>');
    cs.filter(tlPic).forEach(c=>{ const on=pics.includes(c), f=on&&c.cid===R.f; if(on||P("p:"+c.cid))add("p:"+c.cid,f?"first":"ref",on,cutNo(c.number)+" 그림",'<div class="nd-p">'+vdPicHTML(c)+'</div>',f||c===cs[0]?"":"sm"); });
    all.forEach(a=>{ const k=vgKey(a), on=R.as.includes(k); if(on||P("a:"+k))add("a:"+k,"as",on,a.n,'<div class="nd-p">'+(a.x.img?'<img alt="" draggable="false" src="'+a.x.img+'">':'<span class="vd-none">그림 없음</span>')+'</div>',"sm"); });
    cs.forEach(c=>{ const on=cams.includes(c), k="3:"+c.cid; if(on||P(k))add(k,"cam",on,cutNo(c.number)+" 3D",'<button class="nd-p" data-g3="'+c.cid+'" title="3D에서 카메라 잡기">'+(g3Has(c)?'<img alt="" draggable="false" src="'+g3Img(c)+'">':'<span class="vd-none">3D 열기</span>')+'</button>'+(g3Has(c)&&g3Stale(c)?'<p>저장한 뒤에 바뀌었어요</p>':''),"sm"); });
    [["camt","cam","카메라 설명","예: 하윤 뒤에서 천천히 따라가다 멈춰요"],["text","text","바라는 점","@를 치면 인물·장소를 부를 수 있어요"]].forEach(([k,port,t,ph])=>{ const has=!!(S[k]||"").trim(), off=D[k]&&D[k].off; if(!has&&!P(k))return; const on=(has||off===undefined)&&!(k==="camt"&&S.cam==="3"), tx=has?S[k]:off||"";
      add(k,port,on,t,apWrap('<textarea '+(has||off===undefined?'data-vgt':'data-ndt')+'="'+k+'" rows="3"'+ro+' aria-label="'+t+'" placeholder="'+ph+'">'+esc(tx)+'</textarea>',tx)); });
    if(n.end)add("end","end",ndEndOk(cs),"끝 그림",veHTML(x,n,cs,vgTask(x.sc,n,x.arr),veTask(x.sc,n))); else if(D.end&&D.end.off)add("end","end",false,"끝 그림",(u=>u?'<div class="nd-p"><img alt="" draggable="false" src="'+u+'"></div>':'<p>'+esc(D.end.off.text||"아직 그림이 없어요")+'</p>')(D.end.off.mid?fpURL(D.end.off.mid):""));
    return o; }
  // 영상 노드 안: 입력 자리, 영상, 버전, 길이와 만들기
  function ndOut(x,n){ const v=vgView(n), t=vgTask(x.sc,n,x.arr), url=v?fpURL(v.mid):"", cs=vgCuts(n,x.arr), R=v?vgResV(x,n,v):vgRes(x,n,n), rep=v&&vgCur(n)===v, ch=v&&!n.dr&&!t?vgChanged(x.arr,n,v):"", on=new Set(ndList(x,n).filter(k=>k.on).map(k=>k.port));
    return '<div class="nd-m"><div class="nd-in">'+Object.keys(ND_PORT).filter(k=>k!=="end"||ndEndOk(cs)||n.end).map(k=>'<button data-port="'+k+'" aria-haspopup="true" class="'+(on.has(k)?"on":"")+'" title="'+(k==="cut"?cutWord()+" 고르기":"누르면 이을 재료를 골라요")+'"><i></i>'+(k==="cut"?cutWord()+" 내용":ND_PORT[k])+'</button>').join("")+'</div><div class="nd-v">'+(url?'<video src="'+url+'#t=0.1" preload="metadata" playsinline controls></video>':'<span>'+(v?"영상 파일을 아직 받지 못했어요":t&&t.status==="pending"?'만드는 중<i class="vs-br"></i>':"아직 만들지 않았어요")+'</span>')+'</div></div>'+
      (ch?'<p class="nd-w">만든 뒤 바뀜: '+esc(ch)+'</p>':'')+
      '<div class="nd-f"><div class="vs-len" title="'+(R.sec===vgSec(cs)?cutWord()+" 길이를 더한 값이에요":cutWord()+" 길이를 더하면 "+vgSec(cs)+"초예요")+'"><button data-vtu="dur:-1" aria-label="1초 줄이기">−</button><b>'+R.sec+'초</b><button data-vtu="dur:1" aria-label="1초 늘리기">＋</button></div>'+(v&&!v.off&&!rep?'<button class="btn" data-vrep="'+v.id+'">대표로</button>':'')+(v&&n.vids.length>1?'<button class="btn" data-vcmp="'+v.id+'">비교</button>':'')+'<div class="vs-sf">'+vgFootHTML(x,n)+'</div></div>'; }
  // 오른쪽 버전 세로 목록(2027-01-02 사용자 요청): 새것이 위. 치운 버전은 맨 아래에 접어 둔다
  function ndVers(x,n){ const t=vgTask(x.sc,n,x.arr), S=vgView(n), off=n.vids.filter(v=>v.off&&v!==vgCur(n)).reverse(), on=n.vids.filter(v=>!off.includes(v)).reverse(), fo=vgFo[n.id];
    const B=v=>{ const no=verLabel((v?n.vids.indexOf(v):n.vids.length)+1); return '<div class="nd-ve'+(v===S?" on":"")+'"><button data-vsel="'+(v?v.id:"")+'" aria-pressed="'+(v===S)+'" title="'+fpA(vgNote(x,n,v))+'"><span class="vs-vt"'+(v?' data-th="'+v.id+'"':'')+'>'+(v?vgShot(v):t&&t.status==="pending"?'<i class="vs-br"></i>':"")+'</span><span class="nd-vn"><b>'+no+'</b>'+(v?vgCur(n)===v&&n.vids.length>1?'<u>대표</u>':'':vgWait(t))+'</span></button>'+(v||n.vids.length?'<button class="vs-mn" data-vcm="'+(v?v.id:"")+'" aria-label="'+no+' 메뉴">⋯</button>':'')+'</div>'; };
    return '<h3>Version</h3>'+(!n.vids.length||n.dr||t?B(null):"")+on.map(B).join("")+(off.length?'<button class="vs-of" data-vfo="1" aria-expanded="'+!!fo+'">치운 버전 '+off.length+'개 '+(fo?"접기":"보기")+'</button>'+(fo?off.map(B).join(""):""):""); }
  function ndHTML(x,n,nm){ const box=(k,t,b,cls,del)=>'<div class="nd'+cls+(nd.sel===k?" sel":"")+'" data-k="'+fpA(k)+'"><div class="nd-h"><span>'+esc(t)+'</span>'+(del?'<button data-ndx="'+fpA(k)+'" aria-label="'+fpA(t)+' 노드 지우기" title="노드 지우기">✕</button>':'')+'</div>'+b+'</div>';
    return '<section class="vs-side vs-pop nd-c0" aria-label="'+nm+' 노드" data-vn="'+n.id+'"><div class="nd-wd"><svg class="nd-l" aria-hidden="true"></svg>'+
      ndList(x,n).map(o=>box(o.key,o.t,o.body+'<i class="nd-o" title="끌어서 영상에 이어요"></i>',(o.cls?" "+o.cls:"")+(o.on?"":" un"),o.key!=="cut")).join("")+box("out","영상",'<div class="nd-ob">'+ndOut(x,n)+'</div>'," out",false)+'</div>'+
      '<button class="btn nd-add" data-ndadd="1" aria-haspopup="true">＋ 노드 추가</button><div class="nd-z"><button data-ndz="-1" aria-label="작게">−</button><button data-ndz="0">맞추기</button><button data-ndz="1" aria-label="크게">＋</button></div><aside class="nd-vl" aria-label="버전 목록">'+ndVers(x,n)+'</aside></section>'; }
  function ndEl(){ return document.querySelector("#mpage .nd-c0"); }
  function ndNow(edit){ const x=vgCtx(edit), n=x&&x.g.nodes.find(k=>k.id===vgOpen); return n?{x,n}:null; }
  function ndView(){ const w=document.querySelector("#mpage .nd-wd"); if(w){ w.style.transform="translate("+nd.x+"px,"+nd.y+"px) scale("+nd.k+")"; const c=w.parentNode; c.style.backgroundSize=24*nd.k+"px "+24*nd.k+"px"; c.style.backgroundPosition=nd.x+"px "+nd.y+"px"; } }
  // 자리: 직접 옮긴 노드는 그 자리, 나머지는 왼쪽 한 줄에 입력 순서대로(작은 것은 두 개씩), 영상은 오른쪽 가운데
  function ndPlace(){ const c=ndEl(), q=ndNow(); if(!c||!q)return; const D=q.n.nd||{}, els=[...c.querySelectorAll(".nd")], ord=Object.keys(ND_PORT), L=new Map(ndList(q.x,q.n).map(o=>[o.key,o.port])), put=(e,x,y)=>{ e._x=x; e._y=y; e.style.left=x+"px"; e.style.top=y+"px"; }, own=e=>(D[e.dataset.k]||{}).x!==undefined, fix=els.filter(own); fix.forEach(e=>put(e,D[e.dataset.k].x,D[e.dataset.k].y));
    const clear=(h,y)=>{ for(;;){ const k=fix.find(k=>k._x<318&&k._x+k.offsetWidth>-18&&k._y<y+h+18&&k._y+k.offsetHeight>y-18); if(!k)return y; y=k._y+k.offsetHeight+18.5; } };   // 직접 옮겨 둔 노드와 겹치지 않게
    const mat=els.filter(e=>e.dataset.k!=="out"&&!own(e)).map((e,i)=>({e,i,o:ord.indexOf(L.get(e.dataset.k))})).sort((a,b)=>a.o-b.o||a.i-b.i).map(k=>k.e), W=300, G=18; let y=0, half=0;
    mat.forEach((e,i)=>{ const sm=e.classList.contains("sm"), h=e.offsetHeight; if(sm&&half){ put(e,(W+G)/2,y); y+=Math.max(half,h)+G; half=0; return; } if(half){ y+=half+G; half=0; } y=clear(h,y); put(e,0,y); if(sm&&mat[i+1]&&mat[i+1].classList.contains("sm"))half=h; else y+=h+G; }); if(half)y+=half+G;
    const o=els.find(e=>e.dataset.k==="out"); if(!own(o))put(o,W+150,Math.max(0,(y-G-o.offsetHeight)/2)); ndLines(); }
  function ndLines(tmp){ const c=ndEl(), q=ndNow(); if(!c||!q)return; const w=c.querySelector(".nd-wd"), b=w.getBoundingClientRect(), at=e=>{ const r=e.getBoundingClientRect(); return [(r.left+r.width/2-b.left)/nd.k,(r.top+r.height/2-b.top)/nd.k]; }, path=(p,t)=>{ const d=Math.max(50,Math.abs(t[0]-p[0])*.5); return "M"+p[0]+" "+p[1]+"C"+(p[0]+d)+" "+p[1]+" "+(t[0]-d)+" "+t[1]+" "+t[0]+" "+t[1]; }, el=k=>[...c.querySelectorAll(".nd")].find(e=>e.dataset.k===k);
    let h=""; ndList(q.x,q.n).forEach(o=>{ const e=el(o.key), p=c.querySelector('[data-port="'+o.port+'"] i'); if(!e||!p||!o.on||tmp&&tmp.key===o.key)return; const d=path(at(e.querySelector(".nd-o")),at(p)); h+='<g'+(o.key==="cut"?'':' data-ndcut="'+fpA(o.key)+'"')+'><path class="h" d="'+d+'"/><path d="'+d+'"/><title>누르면 선을 끊어요</title></g>'; });
    if(tmp){ const e=el(tmp.key); h+='<path class="t" d="'+path(at(e.querySelector(".nd-o")),[(tmp.x-b.left)/nd.k,(tmp.y-b.top)/nd.k])+'"/>'; } c.querySelector(".nd-l").innerHTML=h; }
  function ndFit(){ const c=ndEl(); if(!c||!c.clientWidth)return; const e=[...c.querySelectorAll(".nd")], x0=Math.min(...e.map(k=>k._x)), y0=Math.min(...e.map(k=>k._y)), x1=Math.max(...e.map(k=>k._x+k.offsetWidth)), y1=Math.max(...e.map(k=>k._y+k.offsetHeight)), l=c.querySelector(".nd-vl"), low=l.offsetWidth>c.clientWidth/2, W=c.clientWidth-(low?0:l.offsetWidth), H=c.clientHeight-(low?l.offsetHeight:0);
    nd.k=Math.max(W<700?.42:.35,Math.min(1.15,(W-80)/(x1-x0),(H-110)/(y1-y0))); nd.x=(x1-x0)*nd.k>W?W-x1*nd.k-12:(W-(x1+x0)*nd.k)/2; nd.y=Math.max(56-y0*nd.k,(H-(y1+y0)*nd.k)/2); nd.fit=true; ndView(); ndLines(); }
  function ndMount(){ const c=ndEl(); if(ndRO){ ndRO.disconnect(); ndRO=null; } if(!c)return; if(nd.id!==vgOpen)Object.assign(nd,{id:vgOpen,fit:true,sel:"",at:null}); if(nd.g3){ const w=nd.g3, q=ndNow(), k=q&&q.x.arr.find(c=>c.cid===w.c); nd.g3=null; if(k&&w.n===q.n.id&&g3Has(k)&&!ndList(q.x,q.n).some(o=>o.key==="3:"+w.c&&o.on)){ ndLink("3:"+w.c,"cam"); return; } }
    c.querySelectorAll("textarea").forEach(mpGrow); ndView(); ndPlace(); if(nd.fit)ndFit();
    ndRO=new ResizeObserver(()=>{ if(nd.fit)ndFit(); }); ndRO.observe(c); }
  function ndZoom(f,cx,cy){ const c=ndEl(), r=c.getBoundingClientRect(), k=Math.max(.25,Math.min(2.5,nd.k*f)), x=cx===undefined?r.width/2:cx-r.left, y=cy===undefined?r.height/2:cy-r.top; nd.x=x-(x-nd.x)*k/nd.k; nd.y=y-(y-nd.y)*k/nd.k; nd.k=k; nd.fit=false; ndView(); ndLines(); }
  const ndD=(n,k)=>{ n.nd=n.nd||{}; return n.nd[k]=n.nd[k]||{}; };
  // 하나라도 직접 옮기면 모두 지금 자리에 둔다(다른 노드가 저절로 밀려 겹치지 않게)
  function ndPin(n){ ndEl().querySelectorAll(".nd").forEach(e=>{ Object.assign(ndD(n,e.dataset.k),{x:e._x,y:e._y}); }); }
  // 잇기. port가 비면 그 노드에 맞는 자리에 잇는다
  function ndLink(key,port){ const q=ndNow(); if(!q)return; const {x,n}=q, cs=vgCuts(n,x.arr), id=key.slice(2), ty=/^[pa3]:/.test(key)?key[0]:key, ok={cut:["cut"],p:["first","ref"],a:["as"],3:["cam"],camt:["cam"],text:["text"],end:["end"]}[ty];
    if(port&&!ok.includes(port)){ toast("이 노드는 ‘"+ok.map(k=>ND_PORT[k]).join("’이나 ‘")+"’에 이을 수 있어요."); return; } if(ty==="cut")return;
    if(ty==="p"&&port==="first"&&id!==cs[0].cid){ toast("첫 화면에는 첫 "+cutWord()+" "+cutNo(cs[0].number)+" 그림만 이을 수 있어요."); return; }
    if(ty==="3"&&!g3Has(cs.find(c=>c.cid===id)||{})){ nd.g3={n:n.id,c:id}; g3Open(id); return; }   // 저장하고 돌아오면 이어 준다 if(ty==="end"&&!ndEndOk(cs)){ toast("끝 그림은 그림이 있는 "+cutWord()+" 하나로 만드는 영상에서 쓸 수 있어요."); return; }
    vgTune(n.id,(m,y)=>{ const rm=(f,k)=>{ const l=(m[f]||[]).filter(c=>c!==k); if(l.length)m[f]=l; else delete m[f]; }, d=ndD(m,key); d.p=1;
      if(ty==="p"){ rm("noP",id); if(id===cs[0].cid){ if(port==="ref")m.ref=1; else delete m.ref; } }
      else if(ty==="a"){ rm("noA",id); if(!vgAs(y.sc,m).some(o=>vgKey(o)===id))m.addA=(m.addA||[]).concat(id); }
      else if(ty==="3"){ if(m.cam==="t")m.no3=cs.filter(c=>g3Has(c)&&c.cid!==id).map(c=>c.cid); rm("no3",id); if((m.camt||"").trim()){ Object.assign(ndD(m,"camt"),{p:1,off:m.camt}); delete m.camt; } else if(m.nd.camt&&m.nd.camt.off===undefined)m.nd.camt.off=""; m.cam="3"; }
      else if(ty==="camt"){ vgCams(m,cs).forEach(c=>ndD(m,"3:"+c.cid).p=1); m.cam="t"; if(d.off)m.camt=d.off; delete d.off; }
      else if(ty==="text"){ if(d.off)m.text=d.off; delete d.off; }
      else { m.end=d.off||m.end||{text:""}; delete d.off; } }); }
  // 끊기. 노드는 화면에 남는다. del이면 노드까지 지운다
  function ndCut(key,del){ const q=ndNow(); if(!q||key==="cut"||key==="out")return; const o=ndList(q.x,q.n).find(k=>k.key===key), id=key.slice(2), ty=/^[pa3]:/.test(key)?key[0]:key; if(!o)return; nd.sel="";
    const off=(m,y)=>{ const d=ndD(m,key); d.p=1; if(!o.on&&ty!=="end")return;
      if(ty==="p")m.noP=[...new Set((m.noP||[]).concat(id))]; else if(ty==="a"){ m.addA=(m.addA||[]).filter(k=>k!==id); if(!m.addA.length)delete m.addA; if(vgAs(y.sc,m).some(k=>vgKey(k)===id))m.noA=(m.noA||[]).concat(id); }
      else if(ty==="3"){ m.no3=[...new Set((m.no3||[]).concat(id))]; if(!vgCams(m,vgCuts(m,y.arr)).length)delete m.cam; }
      else if(ty==="end"){ if(m.end)d.off=m.end; delete m.end; } else { d.off=m[ty]||""; delete m[ty]; } };
    const fin=(m,y)=>{ off(m,y); if(del)delete m.nd[key]; };
    if(o.on&&ty!=="end")vgTune(q.n.id,fin); else if(vgLock(q.x,q.n))toast("지금 만드는 영상이 끝나면 바꿀 수 있어요."); else vgEdit((g,y)=>{ const m=g.nodes.find(k=>k.id===q.n.id); if(m)fin(m,y); }); }
  // 노드 추가 목록. port가 있으면 그 자리에 이을 수 있는 것만(떼어 둔 노드 포함)
  function ndMenu(px,py,port){ const q=ndNow(); if(!q)return; if(vgLock(q.x,q.n)){ toast("지금 만드는 영상이 끝나면 바꿀 수 있어요."); return; } if(port==="cut"){ vgPickId=q.n.id; renderVideo(); return; }
    const {x,n}=q, cs=vgCuts(n,x.arr), have=new Map(ndList(x,n).map(o=>[o.key,o])), L=[], m=$("#npop"), cw=cutWord(), want=k=>!port||port===k, im=u=>u?'<img alt="" src="'+u+'">':'<i></i>', free=(k,p)=>{ const o=have.get(k); return !o||port&&(!o.on||p&&o.port!==p); };
    const go=k=>()=>{ const at=nd.at; if(at){ const y=ndNow(true); if(y){ ndPin(y.n); const d=ndD(y.n,k); if(d.x===undefined)Object.assign(d,at); } } ndLink(k,port||""); const t=[...document.querySelectorAll("#mpage .nd")].find(e=>e.dataset.k===k), a=t&&t.querySelector("textarea"); if(a)a.focus({preventScroll:true}); };
    if(want("first")||want("ref"))(port==="first"?cs.slice(0,1):cs).forEach(c=>{ if(!tlPic(c)){ if(!vgPicTask(x.sc,c))L.push(["콘티 그림",im(""),cutNo(c.number)+" 그림 만들기",()=>vgPicAsk(c.cid)]); } else if(free("p:"+c.cid,port))L.push(["콘티 그림",im((/src="([^"]+)"/.exec(vdPicHTML(c))||[])[1]),cutNo(c.number)+" 그림",go("p:"+c.cid)]); });
    if(want("as"))apAll().forEach(a=>{ const k="a:"+vgKey(a); if(free(k))L.push([a.k,im(a.x.img),a.n,go(k)]); });
    if(want("cam")){ if(free("camt"))L.push(["카메라",im(""),"카메라 설명",go("camt")]); cs.forEach(c=>{ const k="3:"+c.cid; if(free(k))L.push(["카메라",im(g3Has(c)?g3Img(c):""),cutNo(c.number)+(g3Has(c)?" 3D":" 3D로 직접 잡기"),go(k)]); }); }
    if(want("text")&&free("text"))L.push(["글",im(""),"바라는 점",go("text")]);
    if(want("end")&&ndEndOk(cs)&&free("end"))L.push(["끝 그림",im(""),"끝 그림",go("end")]);
    if(!L.length){ toast(port==="first"?"첫 화면에 쓸 그림이 이미 이어져 있어요.":"더 이을 것이 없어요."); return; }
    let was=""; m.innerHTML=L.map((o,i)=>(o[0]!==was?'<h4>'+(was=o[0])+'</h4>':'')+'<button data-i="'+i+'">'+o[1]+'<span>'+esc(o[2])+'</span></button>').join(""); m.classList.add("show","ndm"); m.scrollTop=0;
    m.style.left=Math.max(8,Math.min(px,innerWidth-m.offsetWidth-8))+"px"; m.style.top=Math.max(8,Math.min(py,innerHeight-m.offsetHeight-8))+"px"; m.onclick=e=>{ const b=e.target.closest("[data-i]"); if(!b)return; m.classList.remove("show"); L[+b.dataset.i][3](); }; }
  function ndClick(e){ const c=ndEl(), q=s=>e.target.closest(s); let b; if(!c||!c.contains(e.target))return false; const pop=$("#npop"), sh=pop.classList.contains("show"); 
    if(b=q("[data-ndadd]")){ if(sh){ pop.classList.remove("show"); return true; } const r=b.getBoundingClientRect(); nd.at=null; ndMenu(r.left,r.bottom+6); }
    else if(b=q("[data-port]")){ if(nd.drag){ nd.drag=false; return true; } const r=b.getBoundingClientRect(); nd.at=null; ndMenu(r.left,r.bottom+4,b.dataset.port); }
    else if(b=q("[data-ndcut]"))ndCut(b.dataset.ndcut); else if(b=q("[data-ndx]"))ndCut(b.dataset.ndx,true);
    else if(b=q("[data-ndz]")){ const z=+b.dataset.ndz; if(z)ndZoom(z>0?1.2:1/1.2); else ndFit(); } else return false; return true; }
  function ndDown(e){ const c=ndEl(); if(!c||!c.contains(e.target))return; const pop=$("#npop"); if(pop.classList.contains("show")&&!e.target.closest("[aria-haspopup]"))pop.classList.remove("show"); if(e.button>1||vgCmp||e.target.closest(".nd-vl"))return; const t=e.target, q=s=>t.closest(s), pt=q("[data-port]"), out=q(".nd-o"), nod=q(".nd"); nd.drag=false; let mode="", key="", el=null;
    if(q(".nd-add,.nd-z"))return; if(e.button===1){ mode="pan"; }
    else if(out){ mode="link"; key=nod.dataset.k; }
    else if(pt){ const l=ndList(...(k=>[k.x,k.n])(ndNow())).filter(o=>o.on&&o.port===pt.dataset.port&&o.key!=="cut"); if(l.length!==1)return; mode="link"; key=l[0].key; el=pt; }
    else if(q("[data-ndcut]"))return;
    else if(nod){ if(q("button:not(.nd-p),textarea,video,.ap,.vs-ps,a"))return; mode="move"; el=nod; key=nod.dataset.k; }
    else mode="pan";
    const sx=e.clientX, sy=e.clientY, ox=mode==="move"?el._x:nd.x, oy=mode==="move"?el._y:nd.y, pid=e.pointerId; let go=false; if(mode!=="move"||!q("button"))e.preventDefault(); if(document.activeElement&&document.activeElement!==document.body&&c.contains(document.activeElement))document.activeElement.blur();
    nd.sel=mode==="move"?key:""; c.querySelectorAll(".nd").forEach(k=>k.classList.toggle("sel",k.dataset.k===nd.sel));
    const mv=ev=>{ if(ev.pointerId!==pid)return; const dx=ev.clientX-sx, dy=ev.clientY-sy; if(!go&&Math.hypot(dx,dy)<4)return; go=nd.drag=true; if(mode==="pan"){ nd.x=ox+dx; nd.y=oy+dy; nd.fit=false; ndView(); } else if(mode==="move"){ el._x=Math.round(ox+dx/nd.k); el._y=Math.round(oy+dy/nd.k); el.style.left=el._x+"px"; el.style.top=el._y+"px"; ndLines(); } else { c.classList.add("lk"); ndLines({key,x:ev.clientX,y:ev.clientY}); const o=document.elementFromPoint(ev.clientX,ev.clientY), h=o&&o.closest("[data-port]"); c.querySelectorAll("[data-port].hit").forEach(k=>k.classList.toggle("hit",k===h)); if(h)h.classList.add("hit"); } };
    const up=ev=>{ if(ev.pointerId!==pid)return; ["pointermove","pointerup","pointercancel"].forEach((k,i)=>document.removeEventListener(k,i?up:mv)); c.classList.remove("lk"); if(!go)return; setTimeout(()=>nd.drag=false,0);
      if(mode==="move"){ nd.fit=false; const y=ndNow(true); if(y){ ndPin(y.n); persistLocal(); } const k=ev2=>{ ev2.stopPropagation(); ev2.preventDefault(); }; el.addEventListener("click",k,{capture:true,once:true}); setTimeout(()=>el.removeEventListener("click",k,true),0); }
      else if(mode==="link"){ const o=ev.type==="pointerup"&&document.elementFromPoint(ev.clientX,ev.clientY), h=o&&o.closest("[data-port]"), inn=o&&o.closest(".nd.out"); ndLines(); if(h&&h===el)return; if(inn)ndLink(key,h?h.dataset.port:""); else if(el&&ev.type==="pointerup")ndCut(key); } };
    document.addEventListener("pointermove",mv); document.addEventListener("pointerup",up); document.addEventListener("pointercancel",up); }
  function ndWheel(e){ const c=ndEl(); if(!c||!c.contains(e.target)||vgCmp)return false; $("#npop").classList.remove("show"); if(e.target.closest(".nd-vl"))return true; const t=e.target.closest("textarea,.ap-v"); if(t&&t.scrollHeight>t.clientHeight+2)return true; e.preventDefault(); ndZoom(Math.exp(-Math.max(-120,Math.min(120,e.deltaY*(e.deltaMode?30:1)))*.0016),e.clientX,e.clientY); return true; }
  function ndCtx(e){ const c=ndEl(); if(!c||!c.contains(e.target)||e.target.closest(".nd,.nd-add,.nd-z,.nd-vl,[data-ndcut]"))return; e.preventDefault(); const b=c.getBoundingClientRect(); nd.at={x:Math.round((e.clientX-b.left-nd.x)/nd.k),y:Math.round((e.clientY-b.top-nd.y)/nd.k)}; ndMenu(e.clientX,e.clientY); }
  function vgFootHTML(x,n){ const v=vgView(n), t=vgTask(x.sc,n,x.arr), nw=n.vids.length?verLabel(n.vids.length+1):"", no=v&&verLabel(n.vids.indexOf(v)+1); return t&&t.status==="pending"?'<p>'+(nw?nw+" ":"")+'만드는 중이에요. 끝나면 바꿀 수 있어요.</p>':v?'<p>설정을 바꾸면 '+nw+' 준비가 시작돼요. '+no+'도 그대로 남아요.</p>'+(n.dr||t?'':'<button class="btn" data-vmore="1">이대로 한 번 더</button>'):'<p>'+esc(vgNote(x,n,null))+'</p>'+(t?'<button class="btn go" data-vgsend="1">전달하기</button>':'<button class="btn go" data-vgask="1"'+(vgCuts(n,x.arr).length?'':' disabled')+'>'+(nw?nw+" 만들기":"영상 만들기")+'</button>'); }
  // 글을 적는 중에는 글칸을 그대로 두고 그 영상 칸과 페이지의 제목·아래 줄만 다시 그린다(한글이 끊기지 않게)
  function vgType(t){ const id=t.closest("[data-vn]").dataset.vn, x=vgCtx(true), n=x&&x.g.nodes.find(k=>k.id===id); if(!n||vgLock(x,n))return; const v=vgView(n); if(v)vgTuneIn(n,x); n[t.dataset.vgt]=t.value; if(!v)return; persistLocal(); vgPaint(id);
    const b=document.querySelector("#mpage .nd-ob"); if(b){ b.innerHTML=ndOut(x,n); document.querySelector("#mpage .nd-vl").innerHTML=ndVers(x,n); vgThumbs(); ndLines(); } renderHead(); }
  // 목록으로. 컷 페이지는 들어온 영상으로 돌아가고, 아무것도 안 넣은 새 영상은 없앤다
  function vgShut(){ if(vgCutAt){ vgOpen=vgCutIn; vgCutAt=""; renderVideo(); return; } const id=vgOpen; vgOpen=""; vgPickId=id; vgPickClose(); }
  function vgCmpOpen(id,v){ const x=vgCtx(), n=x.g.nodes.find(k=>k.id===id), c=vgCur(n), on=n.vids.filter(v=>!v.off), o=c.id!==v?c:on[on.indexOf(c)-1]||on.find(k=>k!==c)||n.vids.find(k=>k!==c); if(o){ const two=[o.id,v].sort((a,d)=>n.vids.findIndex(k=>k.id===a)-n.vids.findIndex(k=>k.id===d)); vgCmp={id,a:two[0],b:two[1]}; renderVideo(); } }
  function vgHome(){ if(!vgOpen&&!vgCutAt)return; if(vgCutAt){ vgOpen=vgCutIn; vgCutAt=""; } vgShut(); }   // 곧바로 목록까지
  function vgStep(k,id){ if(k==="v")vgShut(); vgOpen=k==="v"?id:""; vgCutAt=k==="c"?id:""; renderVideo(); }
  function vgPickClose(){ const id=vgPickId, x=vgCtx(); vgPickId=""; const n=x&&x.g.nodes.find(k=>k.id===id); if(n&&!n.cuts.length&&!n.vids.length&&!n.end&&!(n.text||"").trim())vgEdit(g=>{ g.nodes=g.nodes.filter(k=>k.id!==id); }); else renderVideo(); }
  /* 끝 그림: 영상의 마지막 화면. 시작 그림(컷 그림)과 짝이라 컷 하나짜리 칸에서만 쓴다 */
  const VE_MAKE="시작 그림 한 장만 참고로 넣고 그 그림을 '고쳐서' 만든다(새로 그리지 않는다). 사용자가 적은 마지막 모습에 맞게 인물의 자세·표정·손에 든 것만 바꾸고, "+
    "배경·물건 자리·수평선·빛·색·그림체·카메라 자리·인물 크기와 옷은 시작 그림과 똑같이 둔다(사용자가 바뀐다고 적은 것만 예외). 배경이 달라지면 영상 중간에 배경이 툭 바뀐다. "+
    "만든 뒤 시작 그림과 나란히 놓고 배경이 같은지 본다. 화면비는 시작 그림과 같게, 긴 변 1600px 이하 JPEG.";
  function veHas(n){ return !!(n.end&&n.end.mid); }
  function veFrom(c){ const p=(c&&c.pipe)||{}, v=["image","storyboard"].map(k=>repVer(p[k])).find(v=>v&&v.svg); return v?c.cid+":"+v.id:""; }
  function veOf(n,cs){ return cs.length===1&&veHas(n)?n.end:null; }   // 지금 영상에 쓰이는 끝 그림
  function veTask(sc,n){ return ctasks.find(t=>(t.status==="draft"||t.status==="pending")&&t.endNode===n.id&&t.sceneId===sc.id&&t.projectId===curProjectId); }
  function veHTML(x,n,cs,t,et){
    if(!n.end)return ""; const e=veOf(n,cs), u=e?fpURL(e.mid):"", rm='<button class="vg-tg" data-verm="1" aria-label="끝 그림 빼기" title="끝 그림 빼기">×</button>';
    if(cs.length!==1||!tlPic(cs[0]))return '<div class="ve"><div class="vg-r"><span>끝 그림</span><span class="grow"></span>'+rm+'</div><span class="s">'+(cs.length===1?cutWord()+' 그림이 있어야 쓸 수 있어요.':cutWord()+' 하나만 이었을 때 쓸 수 있어요.')+' 지금은 영상에 들어가지 않아요.</span></div>';
    return '<div class="ve"><div class="vg-r"><span>끝 그림</span><span class="s">영상이 이 모습으로 끝나요</span><span class="grow"></span>'+rm+'</div>'+
      '<div class="ve-p"><div>'+vdPicHTML(cs[0])+'<span class="vg-tag">시작</span></div>'+(u?'<button data-vebig="1" title="크게 보기"><img alt="끝 그림" src="'+u+'"><span class="vg-tag">끝</span></button>':'<div class="none">아직 없어요</div>')+'</div>'+
      (e&&e.from!==veFrom(cs[0])?'<span class="s">시작 그림이 바뀌었어요. 끝 그림도 다시 만들어야 배경이 튀지 않아요.</span>':'')+
      '<textarea data-vet="1" rows="2" aria-label="마지막 모습" placeholder="마지막에 어떤 모습인지 적어 주세요. 예: 헬멧을 내리고 미소 짓는다">'+esc(n.end.text||"")+'</textarea>'+
      '<div class="vg-r"><button class="btn" data-veup="1">그림 올리기</button><span class="grow"></span>'+(t||et?'':'<button class="btn" data-vemake="1">✦ 끝 그림 '+(u?'다시 ':'')+'만들기</button>')+'</div></div>';
  }
  // 끝 그림을 칸에 넣고 예전 그림을 돌려준다(파일은 부른 쪽이 vgFree로 지운다)
  function vePut(n,r,from){ const old=veHas(n)?{mid:n.end.mid}:null, mid=nid("m"); Store.setItem(FP_MEDIA+mid,r.img); if(Store.getItem(FP_MEDIA+mid)!==r.img)throw new Error("저장 공간이 부족해서 끝 그림을 저장하지 못했어요.");
    n.end={text:(n.end&&n.end.text)||"",mid,name:r.name||"끝 그림",by:r.by||"claude",prompt:r.prompt||"",from:from||"",ts:Date.now()}; return old; }
  async function veUp(id,file){
    const pid=curProjectId, sid=vdScene, img=file&&/^image\//.test(file.type||fpType(file))?await vgJpg(await upReadURL(file)):""; if(pid!==curProjectId||sid!==vdScene)return;
    if(!img){ toast("열 수 없는 그림이에요. jpg나 png 파일을 올려 주세요.",true); return; }
    let old=null, ok=false; try{ vgEdit((g,x)=>{ const n=g.nodes.find(k=>k.id===id), cs=n?vgCuts(n,x.arr):[]; if(!n)return; old=vePut(n,{img,name:file.name,by:"user"},veFrom(cs[0])); ok=true; }); }catch(e){ toast(e.message,true); return; }
    if(old)vgFree([old]); if(ok)toast("끝 그림을 넣었어요. 배경이 시작 그림과 다르면 영상에서 배경이 튈 수 있어요.");
  }
  async function veRemove(id){ const x=vgCtx(), n=x&&x.g.nodes.find(k=>k.id===id), e=n&&n.end; if(!e)return;
    if(e.mid&&!(await confirmDialog("끝 그림을 뺄까요? 휴지통에 남지 않아요.","빼기")))return;
    vgEdit((g,y)=>{ const m=g.nodes.find(k=>k.id===id); if(m)delete m.end; }); if(e.mid)vgFree([e]); }
  async function veTaskOf(x,n){
    const {sc,arr}=x, c=vgCuts(n,arr)[0], img=await vgJpg(frameDataURI(tlPic(c))), no=vgOrder(x.g,arr).indexOf(n)+1;
    return {kind:"endimg",...noteContext(),sceneId:sc.id,endNode:n.id,endFrom:veFrom(c),refImgs:[img],
      title:((projectTitle||"").trim()||"작품")+" · "+scNo(sc.number)+" "+vgNm(no-1)+" ("+cutNo(c.number)+") 끝 그림",
      guide:"영상의 마지막 화면이 될 '끝 그림' 한 장을 만든다(Higgsfield 등 그림 고치기 기능). "+VE_MAKE+" 컷 그림은 바꾸지 않는다. 사용자 메모가 있으면 지침보다 우선.",
      prompt:"[작품] "+((projectTitle||"").trim()||"(제목 없음)")+"\n[장면] "+scNo(sc.number)+" "+stripSlug(sc.title)+"\n[시작 그림] 참고 그림 1 = "+cutNo(c.number)+" 그림\n["+cutWord()+" 내용] "+String(c.description||"").trim()+
        ((n.text||"").trim()?"\n[영상에서 원하는 움직임] "+n.text.trim():"")+"\n\n[마지막 모습 — 꼭 지킬 것]\n"+(n.end&&n.end.text||"").trim(),
      output:"JSON 객체 {\"file\": \"만든 끝 그림 파일 경로(jpg)\", \"prompt\": \"실제로 쓴 영어 프롬프트\"}"};
  }
  async function veAsk(id){
    if(!(await ctNeedCloud()))return; const x=vgCtx(true), n=x&&x.g.nodes.find(k=>k.id===id), cs=n?vgCuts(n,x.arr):[]; if(!n||!n.end||cs.length!==1||!tlPic(cs[0])||vgTask(x.sc,n,x.arr)||veTask(x.sc,n))return;
    if(!(n.end.text||"").trim()){ toast("마지막에 어떤 모습인지 먼저 적어 주세요."); const t=document.querySelector('[data-vn="'+id+'"] [data-vet]'); if(t)t.focus(); return; }
    saveActiveFromUI(); persistLocal(); showBusy("그림을 준비하는 중…"); let t; try{ t=await veTaskOf(x,n); }finally{ hideBusy(); }
    if(!t.refImgs[0]){ toast("시작 그림을 읽지 못했어요. 잠시 뒤 다시 해 주세요.",true); return; }
    await ctAdd(t); if(mpView==="video")renderVideo();
  }
  function applyEndImgTask(t){
    const r=t.result||{}; if(!/^data:image\//.test(r.img||""))throw new Error("Claude가 보낸 그림이 없어요."); let old=null;
    ctEditProject(t,docs=>{ const d=ctFindDoc(docs,t), sc=d&&(d.scenes||[]).find(s=>s.id===t.sceneId), n=sc&&sc.vg&&(sc.vg.nodes||[]).find(k=>k.id===t.endNode);
      if(!n)throw new Error("끝 그림을 넣을 영상 칸을 찾을 수 없어요(지워졌을 수 있어요)."); old=vePut(n,r,t.endFrom); });
    if(old)vgFree([old]); r.img=""; if(mpView==="video"&&t.projectId===curProjectId)renderVideo();
    return "끝 그림을 넣었어요";
  }
  // 화살표를 누르면 그 컷 뒤에서 영상이 둘로 나뉜다. 만든 영상은 앞쪽에 남는다
  function vgSplit(id,cid){ vgEdit(g=>{ const n=g.nodes.find(k=>k.id===id), i=n?n.cuts.indexOf(cid):-1; if(i<0)return; g.nodes.splice(g.nodes.indexOf(n)+1,0,{id:nid("n"),cuts:n.cuts.slice(i+1),noP:(n.noP||[]).slice(),no3:(n.no3||[]).slice(),vids:[],...(n.af?{af:n.id}:{})}); n.cuts=n.cuts.slice(0,i+1); delete n.dur; }); toast("영상을 둘로 나눴어요. ‘되돌리기’로 돌릴 수 있어요."); }
  // 아래 영상과 합치기. 만든 영상·적은 글은 모두 합친 쪽으로 온다
  function vgMerge(id){ const x=vgCtx(), ord=x?vgOrder(x.g,x.arr):[], a=ord.find(n=>n.id===id), b=ord[ord.indexOf(a)+1]; if(!a||!b)return;
    if([a,b].some(n=>{ const t=vgTask(x.sc,n,x.arr)||veTask(x.sc,n); return t&&t.status==="pending"; })){ toast("만드는 중인 영상이 끝나면 합칠 수 있어요."); return; }
    const bid=b.id, pre=(ord[ord.indexOf(a)-1]||{}).id||"^"; vgEdit((g,y)=>{ const n=g.nodes.find(k=>k.id===id), m=g.nodes.find(k=>k.id===bid); if(n.vids.length&&!n.dr){ n.rep=n.sel=vgCur(n).id; vgTuneIn(n,y); } n.cuts=[...new Set(n.cuts.concat(m.cuts))]; ["noP","no3"].forEach(k=>{ n[k]=[...new Set((n[k]||[]).concat(m[k]||[]))]; }); const made=n.vids.length+m.vids.length; if(!n.vids.length&&m.vids.length){ n.rep=vgCur(m).id; n.pin=m.pin; } else if(n.vids.length)n.rep=vgCur(n).id; n.vids=n.vids.concat(m.vids); delete n.dur; if(made){ n.sel=n.rep; n.dr=1; if(!n.base)n.base=n.rep; }
      n.text=[n.text,m.text].map(t=>(t||"").trim()).filter(Boolean).join("\n"); if(!n.end&&m.end)n.end=m.end; vgDropDraft(y.sc,m); if(m.af&&!n.af)n.af=pre; vgOut(g,y.arr,m,id); if(vgOpen===bid)vgOpen=id; }); toast("두 영상을 하나로 합쳤어요. ‘되돌리기’로 돌릴 수 있어요."); }
  function vgDropCut(id,cid){ vgEdit((g,y)=>{ const n=g.nodes.find(k=>k.id===id); if(!n)return; n.cuts=n.cuts.filter(k=>k!==cid); if(!n.cuts.length&&!n.vids.length&&!n.end&&!(n.text||"").trim()){ vgDropDraft(y.sc,n); vgOut(g,y.arr,n); } }); }
  async function vgRemove(id){ const x=vgCtx(), n=x&&x.g.nodes.find(k=>k.id===id), sid=x&&x.sc.id; if(!n)return; const vids=n.vids.slice(), end=veHas(n)?[n.end]:[];
    if((vids.length||end.length)&&!(await confirmDialog("이 칸의 영상"+(vids.length?" "+vids.length+"개":"")+(end.length?"과 끝 그림":"")+"도 함께 지워져요. 휴지통에 남지 않고 되돌리기로도 돌아오지 않아요. "+cutWord()+"은 그대로 있어요.","지우기")))return; if(vdScene!==sid)return;
    vgEdit((g,y)=>{ const m=g.nodes.find(k=>k.id===id); if(m){ vgDropDraft(y.sc,m); vgOut(g,y.arr,m); } vgForget(y.arr,vids); }); vgFree(vids.concat(end)); }
  async function g3Remove(cid){ const x=vgCtx(), c=x&&x.arr.find(k=>k.cid===cid); if(!c||!c.pv||!(await confirmDialog("이 "+cutWord()+"의 3D를 지울까요? 잡아 둔 카메라와 인물 자리도 함께 지워지고 되돌릴 수 없어요.","지우기")))return; const files=g3Files(c); vgEdit((g,y)=>{ const k=y.arr.find(q=>q.cid===cid); if(k)delete k.pv; }); vgFree(files); }
  async function vgPicAsk(cid){ const x=vgCtx(true), i=x?x.arr.findIndex(c=>c.cid===cid):-1; if(i<0||vgPicTask(x.sc,x.arr[i]))return; await delegateFrames([i],{sceneId:x.sc.id,stage:"storyboard"}); if(mpView==="video")renderVideo(); }
  // 지운 영상: 예전 자리(cut.vids)에서도 빼고, 아무 데서도 안 쓰면 파일도 지운다
  function vgForget(arr,list){ const m=new Set(list.map(v=>v.mid)); arr.forEach(c=>{ if(Array.isArray(c.vids)){ c.vids=c.vids.filter(v=>!m.has(v.mid)); if(!c.vids.some(v=>v.id===c.vidSel))delete c.vidSel; } }); }
  function vgFree(list){ if(!list.length)return; const s=JSON.stringify([scenarios,trash]); list.forEach(v=>{ if(!s.includes(v.mid))Store.removeItem(FP_MEDIA+v.mid); }); }
  function vgDrop(t){ if(!t)return; ctasks=ctasks.filter(k=>k!==t); ctPaint(); Cloud.kvDelete(TASK_PREFIX+t.id).catch(()=>{}); }
  function vgDropDraft(sc,n){ ctasks.filter(t=>(t.vidNode===n.id||t.endNode===n.id)&&t.sceneId===sc.id&&t.status==="draft").forEach(vgDrop); }
  async function vdAdd(id,files){
    let ok=0; const pid=curProjectId, sid=vdScene;
    for(const f of [...files]){
      const type=fpType(f);
      if(!/^video\//.test(type)){ toast("'"+f.name+"'은 영상 파일이 아니에요. mp4·mov·webm 파일을 올려 주세요.",true); continue; }
      if(f.size>FP_MAX){ toast("'"+f.name+"'은 50MB보다 커요. 조금 줄여서 올려 주세요.",true); continue; }
      showBusy("영상 올리는 중…");
      try{ const data=await upReadURL(f.type===type?f:new Blob([f],{type})); if(pid!==curProjectId||sid!==vdScene)return;
        const mid=nid("m"); Store.setItem(FP_MEDIA+mid,data); if(Store.getItem(FP_MEDIA+mid)!==data)throw 0;
        vgEdit((g,x)=>{ const n=g.nodes.find(k=>k.id===id); if(!n)return; const v={id:nid("vd"),mid,name:f.name||"영상",type,size:f.size,ts:Date.now(),cuts:vgCuts(n,x.arr).map(c=>c.cid)}; if(n.vids.length&&!n.rep)n.rep=vgCur(n).id; n.vids.push(v); n.sel=v.id; if(!n.pin)n.rep=v.id; ok++; }); }
      catch(_){ toast("'"+f.name+"'을 저장하지 못했어요.",true); }
      finally{ hideBusy(); }
    }
    if(ok)toast("영상을 넣었어요.");
  }
  async function vdDel(id,vid){
    const x=vgCtx(), n=x&&x.g.nodes.find(k=>k.id===id), v=n&&n.vids.find(k=>k.id===vid); if(!v||!(await confirmDialog("이 영상을 지울까요? 휴지통에 남지 않아요.","지우기")))return;
    vgEdit((g,y)=>{ const m=g.nodes.find(k=>k.id===id); if(m){ m.vids=m.vids.filter(k=>k.id!==vid); if(m.sel===vid)delete m.sel; if(m.rep===vid){ delete m.rep; delete m.pin; } } vgForget(y.arr,[v]); }); vgFree([v]);
  }
  // 그림을 JPG로(할 일에 함께 담을 것)
  async function vgJpg(src){ if(!src)return "";
    try{ const im=await upLoadImg(src), w0=im.naturalWidth||1280, h0=im.naturalHeight||720, k=/^data:image\/svg/.test(im.src)?1600/Math.max(w0,h0):Math.min(1,1600/Math.max(w0,h0));
      const cv=document.createElement("canvas"); cv.width=Math.round(w0*k); cv.height=Math.round(h0*k); cv.getContext("2d").drawImage(im,0,0,cv.width,cv.height); return cv.toDataURL("image/jpeg",0.9); }catch(_){ return ""; } }
  // 영상 칸 하나 → 할 일 내용
  async function vgTaskOf(x,n){
    const {sc,arr}=x, list=vgCuts(n,arr), cw=cutWord(), no=vgOrder(x.g,arr).indexOf(n)+1, one=list.length===1, names=list.map(c=>cutNo(c.number)), pics=[], refs=[];
    const add=async(src,label)=>{ const u=await vgJpg(src); if(u){ refs.push(u); pics.push("참고 그림 "+refs.length+" = "+label); } };
    const pl=vgPics(n,list), hasP=c=>pl.includes(c); for(const c of pl)await add(frameDataURI(tlPic(c)),cutNo(c.number)+" 그림");
    const R=vgRes(x,n,n), txt=vgTxt(n), sheets=vgAs(sc,n), noA=apUsed(sc,txt).filter(o=>!sheets.includes(o)&&(n.noA||[]).includes(vgKey(o))), rate=R.sec/(vgSec(list)||1), r1=k=>Math.round(k*10)/10; for(const o of sheets)await add(o.x.img,o.k+" "+o.n+" 시트");
    const g3l=vgCams(n,list), g3t=[]; for(const c of g3l)g3t.push(await g3Lines(c,add,()=>refs.length));
    const eg=one&&R.f?n.end:null, em=eg&&!eg.mid&&(eg.text||"").trim(); let et="";   // 끝 그림: 있으면 함께 보내고, 글만 있으면 Claude가 먼저 만든다
    if(eg&&eg.mid)await add(fpURL(eg.mid),"끝 그림(영상의 마지막 화면)"); const en=eg&&eg.mid?refs.length:0;
    if(en||em)et="\n\n[끝 그림] "+(en?"영상의 첫 프레임 = 참고 그림 1, 마지막 프레임 = 참고 그림 "+en+".":"아직 그림이 없다. 영상을 만들기 전에 끝 그림부터 만든다: "+VE_MAKE+" 첫 프레임 = 참고 그림 1, 마지막 프레임 = 만든 끝 그림. 만든 끝 그림은 결과의 end에도 넣는다.")+
      ((eg.text||"").trim()?"\n마지막 모습: "+eg.text.trim():"")+"\n시작·끝 프레임을 따로 받는 영상 모델(start_image·end_image)로 만들고, 프롬프트에는 그 사이의 동작을 적는다(one continuous take, no cuts). 다 만들면 마지막 화면이 끝 그림과 맞는지, 중간에 배경이 튀지 않는지 확인한다. 모델이 시작·끝 프레임과 시트를 함께 받지 못하면 시트는 빼도 된다."+
      (g3l.length?" 모델이 3D 가이드 영상과 끝 그림을 함께 받지 못하면 끝 그림은 참고 그림으로 넣고, 그렇게 했다고 reply에 적는다.":"");
    let s=0; const lines=list.map(c=>{ const d=vdDur(c)*rate, r=r1(s)+"~"+r1(s+d)+"초"; s+=d; return "- "+cutNo(c.number)+" ("+r+")"+(hasP(c)?"":" [그림 없음]")+": "+String(c.description||"").trim()+(c.camera?" / 카메라: "+c.camera:"")+(c.dialogue?" / 대사: "+c.dialogue:"")+(c.audio?" / 소리: "+c.audio:"")+(c.prompt?"\n  영상 프롬프트: "+String(c.prompt).trim():""); });
    const t={kind:"note",...noteContext(),sceneId:sc.id,vidNode:n.id,vidKeys:list.map(c=>c.cid),vidCuts:list.map(c=>c.number),vidPics:pl.map(c=>c.cid),vidCams:g3l.map(c=>c.cid),vidSet:vgPick(n),vidRes:R,vidBase:n.base||(n.vids.length?vgCur(n).id:""),endFrom:eg?veFrom(list[0]):"",refImgs:refs,guides:g3l.filter(c=>c.pv.vid).map(c=>({mid:c.pv.vid,name:g3Name(c),type:c.pv.type,size:c.pv.size})),guide:NOTE_GUIDE,
      output:"JSON 객체 {\"reply\": \"사용자에게 보여 줄 결과(글)\", \"vids\": [ {\"cut\": "+list[0].number+", \"file\": \"만든 영상 파일 경로(mp4, 50MB 이하)\"} ]"+(em?", \"end\": {\"file\": \"만든 끝 그림 파일 경로(jpg)\", \"prompt\": \"쓴 영어 프롬프트\"}":"")+"} — 영상은 하나, cut은 위 번호 그대로"};
    t.memo=t.vidMemo=scNo(sc.number)+" "+names.join(", ")+(one?"":" "+list.length+"개")+(one?" 영상을 만들어 줘.":"를 이어서 영상 하나로 만들어 줘.");
    t.title=((projectTitle||"").trim()||"작품")+" · "+scNo(sc.number)+" "+vgNm(no-1)+" ("+(one?names[0]:names[0]+"~"+names[names.length-1])+")";
    t.prompt=notePrompt(t)+"\n\n[만들 영상] "+(one?"아래 "+cw+" 하나로 영상 하나를 만든다. "+(g3l.length?"구도와 움직임은 아래 [3D 가이드]를 따른다.":""):
      "아래 "+cw+" "+list.length+"개를 순서대로 담은 영상 '하나'를 한 번에 만든다. "+cw+" 그림은 순서대로 참고 이미지로 넣고, 프롬프트에 시간별로(Shot 1 (0-6s) …) 적어 "+cw+" 사이가 자연스럽게 이어지게 한다. 생성 모델이 이 길이를 한 번에 못 만들면 "+cw+" 경계에서 나눠 만든 뒤 이어 붙여 파일 하나로 낸다.")+
      (R.f?" 영상의 첫 프레임은 "+names[0]+" 그림(참고 그림 1)이다. 그 그림 그대로 시작한다."+(pl.length>1?" 나머지 "+cw+" 그림은 참고 이미지다.":""):pl.length?" "+cw+" 그림은 첫 프레임으로 쓰지 않고 참고 이미지로만 넣는다(인물 자리·구도·분위기만 따른다).":"")+
      " 전체 길이 "+R.sec+"초, 화면비 "+frameAspect(sc).label+". 인물·장소 시트가 있으면 생김새와 공간을 그대로 유지한다. 영상은 "+cw+" 내용을 바꾸지 않으므로 잠긴 "+cw+"이어도 다시 묻지 않는다."+(pics.length?"\n("+pics.join(", ")+")":"")+(g3t.length?G3_RULE+g3t.join("\n"):"")+et+
      ((n.text||"").trim()?"\n\n[사용자가 원하는 움직임 — 꼭 지킬 것. @이름은 그 이름의 시트를 가리킨다]\n"+n.text.trim():"")+(!g3l.length&&(n.camt||"").trim()?"\n\n[카메라 움직임 — 꼭 지킬 것]\n"+n.camt.trim():"")+sceneRefBlock(sc)+apExtraBlock(sc,txt)+(noA.length?"\n\n[이 영상에 넣지 않을 재료 — 위에 적혀 있어도 시트를 참고로 넣지 않는다]\n"+noA.map(o=>"- "+o.k+" "+o.n).join("\n"):"")+"\n\n["+cw+" 목록]\n"+lines.join("\n");
    return t;
  }
  async function vgAsk(ids){
    if(!(await ctNeedCloud()))return;
    vgCtx(true); saveActiveFromUI(); persistLocal(); const sid=vdScene; let n=0;
    for(const id of ids){ const x=vgCtx(true), nd=x&&x.sc.id===sid&&x.g.nodes.find(k=>k.id===id); if(!nd||!vgCuts(nd,x.arr).length||vgTask(x.sc,nd,x.arr))continue;
      if(veTask(x.sc,nd)){ toast("끝 그림을 만드는 일이 끝나면 영상을 맡겨 주세요."); continue; }
      showBusy("그림을 준비하는 중…"); let t; try{ t=await vgTaskOf(x,nd); }finally{ hideBusy(); }
      if(!(await ctAdd(t)))break; n++; }
    if(n&&mpView==="video")renderVideo();
  }
  // 이미 '담은' 할 일은 이은 컷·글이 바뀌면 내용을 맞춰 둔다. 전달하기 직전에는 vgFlush로 마저 맞춘다.
  function vgLater(x,n){
    const et=veTask(x.sc,n), cs=vgCuts(n,x.arr); if(et&&et.status==="draft"){ if(n.end&&cs.length===1&&tlPic(cs[0]))vgLate1(et,()=>veTaskOf(x,n)); else { vgDrop(et); toast("끝 그림 할 일을 목록에서 뺐어요."); if(mpView==="video")renderVideo(); } }
    const t=vgTask(x.sc,n,x.arr); if(!t||!t.vidNode||t.status!=="draft")return;
    if(!vgCuts(n,x.arr).length){ vgDropDraft(x.sc,n); toast("이은 "+cutWord()+"이 없어서 할 일 목록에서 뺐어요."); if(mpView==="video")renderVideo(); return; }
    vgLate1(t,()=>vgTaskOf(x,n)); }
  function vgLate1(t,make){
    const old=vgLate[t.id]; if(old)clearTimeout(old.h);
    const live=()=>ctasks.find(k=>k.id===t.id&&k.status==="draft");   // 목록을 다시 받으면 같은 할 일도 새 객체가 된다
    const run=async()=>{ if(vgLate[t.id]===me)delete vgLate[t.id]; if(!live())return;
      const k=await make(), y=live(); if(!y)return; if(y.memo!==y.vidMemo)delete k.memo; Object.assign(y,k); try{ await ctSave(y); }catch(_){} ctPaint(); };
    const me=vgLate[t.id]={run,h:setTimeout(run,700)}; }
  async function vgFlush(){ for(const k of Object.values(vgLate)){ clearTimeout(k.h); await k.run(); } }
  // Claude가 만든 영상을 칸에 넣는다. 칸이 그새 지워졌으면 그 컷들로 새 칸을 만든다.
  function vgPut(sc,arr,id,keys,v){
    const g=vgGet(sc,arr,true); let n=g.nodes.find(k=>k.id===id);
    if(!n)g.nodes.push(n={id:id||nid("n"),cuts:keys.filter(k=>arr.some(c=>c.cid===k)),vids:[]});
    if(n.vids.length&&!n.rep)n.rep=vgCur(n).id;   // 직접 고른 대표가 없으면 새로 만든 것이 대표
    v.cuts=keys; n.vids.push(v); n.sel=v.id; if(!n.pin)n.rep=v.id; delete n.dr; delete n.base;
  }
  /* ----- 타임라인 재생(2027-01-02 사용자 요청, SCRATCH처럼): 아래 재생 줄, 재생하면 위에 큰 화면이 열리고 지금 나오는 칸에 테두리가 생긴다 -----
     영상이 있으면 대표 영상, 없으면 그 칸의 컷 그림을 컷 길이만큼 보여 준다. 
     vt = {sid, id(지금 칸), f(칸 안의 자리 0~1), on(재생 중), open(큰 화면)}. 큰 화면(vtV)과 재생 줄(vtB)은 화면을 다시 그려도 그대로 옮겨 단다. */
  var vt={sid:"",id:"",f:0,on:false,open:false,src:"",raf:0,at:0,len:{}}, vtV=null, vtB=null;
  function vtList(x){ return vgOrder(x.g,x.arr).map((n,i)=>({n,i})).filter(k=>vgInFin(k.n,x.arr)).map(k=>{ const v=vgCur(k.n), cs=vgCuts(k.n,x.arr), url=v?fpURL(v.mid):""; return {id:k.n.id,i:k.i,v:url?v:null,url,cs,d:url&&vt.len[v.id]||(v?vgResV(x,k.n,v).sec:vgSec(cs))||1}; }); }
  const vtT=s=>{ s=Math.max(0,Math.floor(s+.05)); return Math.floor(s/60)+":"+String(s%60).padStart(2,"0"); }, vtI=d=>'<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">'+d+'</svg>';
  const VT_PLAY=vtI('<path d="M7 4.5v15l12.5-7.5z"/>'), VT_PAUSE=vtI('<path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/>');
  function vtEls(){ if(vtV)return; vtV=document.createElement("div"); vtV.className="vt-v"; vtV.hidden=true; vtV.innerHTML='<div class="vt-s"></div><span class="vt-n"></span><div class="vt-x"><button data-vt-full aria-label="전체 화면">'+VS_IC('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')+'</button><button data-vt-x aria-label="큰 화면 닫기">✕</button></div>';
    vtB=document.createElement("div"); vtB.className="vt-b"; vtB.innerHTML='<span class="vt-t"></span><button data-vt-go="-1" aria-label="앞 영상" title="앞 영상">'+vtI('<path d="M5 5h3v14H5zM20 5v14L9 12z"/>')+'</button><button class="vt-p" data-vt-play aria-label="재생" title="재생 (스페이스)"></button><button data-vt-go="1" aria-label="다음 영상" title="다음 영상">'+vtI('<path d="M16 5h3v14h-3zM4 5v14l11-7z"/>')+'</button><span></span>'; }
  function vtMount(x){ vtEls(); const r=$("#mpage .vs"); if(vt.sid!==x.sc.id){ Object.assign(vt,{sid:x.sc.id,id:"",f:0,on:false,open:false,src:""}); vtV.hidden=true; vtV.firstChild.innerHTML=""; }
    const l=vtList(x); if(!l.length){ vt.on=false; vt.open=false; } r.prepend(vtV); r.append(vtB); vtB.hidden=!l.length; if(vgOpen||vgCutAt||vgCmp)vt.on=false; vtShow(); }
  function vtClose(){ vt.on=vt.open=false; vt.src=""; if(vtV){ vtV.hidden=true; vtV.firstChild.innerHTML=""; } vtPaint(); }
  function vtPaint(l){ const x=vgCtx(); if(!x||!vtB)return; l=l||vtList(x); const k=l.find(q=>q.id===vt.id)||l[0]; if(!k)return; let t=0; for(const q of l){ if(q===k)break; t+=q.d; }
    vtB.firstChild.textContent=vtT(t+vt.f*k.d)+" / "+vtT(l.reduce((s,q)=>s+q.d,0)); const p=vtB.querySelector(".vt-p"), m=vt.on?"1":"0"; if(p.dataset.m!==m){ p.dataset.m=m; p.innerHTML=vt.on?VT_PAUSE:VT_PLAY; p.setAttribute("aria-label",vt.on?"멈춤":"재생"); p.title=(vt.on?"멈춤":"재생")+" (스페이스)"; }
    const row=$("#vs-"+k.id); document.querySelectorAll("#mpage .vs-row.now").forEach(e=>{ if(e!==row||!vt.open)e.classList.remove("now"); }); if(!row)return; if(vt.open)row.classList.add("now"); const w=row.parentNode, b=w.getBoundingClientRect(), r=row.getBoundingClientRect();
    if(vt.on&&vt.seen!==k.id){ vt.seen=k.id; if(r.left<b.left||r.right>b.right)w.scrollTo({left:r.left-b.left+w.scrollLeft-20,behavior:"smooth"}); } }
  // 지금 자리의 화면을 큰 화면에 맞춘다
  async function vtShow(){ const x=vgCtx(); if(!x)return; const l=vtList(x), k=l.find(q=>q.id===vt.id)||l[0]; if(!k)return; if(vt.id!==k.id){ vt.id=k.id; vt.f=0; } vtPaint(l); cancelAnimationFrame(vt.raf); if(!vt.open)return;
    vtV.hidden=false; const s=vtV.firstChild; let c=k.cs[0]; if(!k.url){ let t=vt.f*k.cs.reduce((a,q)=>a+vdDur(q),0); for(c of k.cs){ if(t<vdDur(c))break; t-=vdDur(c); } }
    vtV.querySelector(".vt-n").textContent=vgNm(k.i)+(k.v?" · "+verLabel(x.g.nodes.find(n=>n.id===k.id).vids.indexOf(k.v)+1):" · 아직 콘티 그림이에요"); const key=k.v?k.v.id:"c"+c.cid;
    if(vt.src!==key){ vt.src=key; if(k.v){ const u=await Lazy.real(k.url); if(vt.src!==key||!vt.open)return; const v=document.createElement("video"); v.playsInline=true; v.preload="auto"; v.src=u; v.addEventListener("loadedmetadata",()=>{ if(isFinite(v.duration)&&v.duration>0)vt.len[k.v.id]=v.duration; v.currentTime=vt.f*(isFinite(v.duration)?v.duration:k.d); },{once:true}); v.addEventListener("ended",()=>{ if(vt.src===key)vtNext(); }); v.addEventListener("error",()=>{ if(vt.src!==key)return; s.innerHTML='<p>이 영상을 열지 못했어요</p>'; if(vt.on)setTimeout(()=>{ if(vt.src===key&&vt.on)vtNext(); },1200); }); s.replaceChildren(v); } else s.innerHTML=vdPicHTML(c); }
    const v=s.querySelector("video"); if(v){ if(vt.on)v.play().catch(()=>{ if(vt.src===key&&v.paused&&v.isConnected&&!v.error){ vt.on=false; vtPaint(); } }); else v.pause(); } vt.at=performance.now(); if(vt.on)vt.raf=requestAnimationFrame(vtTick); }
  function vtTick(now){ if(!vt.on)return; if(mpView!=="video"||!vtV.isConnected||!vtV.offsetParent){ vt.on=false; const v=vtV.querySelector("video"); if(v)v.pause(); return; } const x=vgCtx(), l=x?vtList(x):[], k=l.find(q=>q.id===vt.id); if(!k){ vtShow(); return; } const v=vtV.querySelector("video");
    if(k.v){ if(v&&v.readyState>1&&!v.seeking)vt.f=Math.min(1,v.currentTime/(isFinite(v.duration)&&v.duration||k.d)); } else { vt.f+=(now-vt.at)/1000/k.d; if(vt.f>=1){ vtNext(); return; } let t=vt.f*k.d, c; for(c of k.cs){ if(t<vdDur(c))break; t-=vdDur(c); } if(vt.src!=="c"+c.cid){ vtShow(); return; } }
    vt.at=now; vtPaint(l); vt.raf=requestAnimationFrame(vtTick); }
  function vtNext(){ const x=vgCtx(), l=x?vtList(x):[], i=l.findIndex(q=>q.id===vt.id); if(i<0||i>=l.length-1){ vt.on=false; vt.f=1; vtPaint(l); return; } vt.id=l[i+1].id; vt.f=0; vtShow(); }
  function vtSeek(id,f){ vt.id=id; vt.f=Math.max(0,Math.min(1,f)); const v=vtV.querySelector("video"), x=vgCtx(), k=vtList(x).find(q=>q.id===id); if(!k)return; if(v&&k.v&&vt.src===k.v.id&&v.readyState)v.currentTime=vt.f*(isFinite(v.duration)?v.duration:k.d); vt.open=true; vt.seen=""; vtShow(); }
  function vtPlay(){ const x=vgCtx(), l=x?vtList(x):[]; if(!l.length)return; if(vt.on){ vt.on=false; vtShow(); return; } if(vt.id===l[l.length-1].id&&vt.f>=.999){ vt.id=l[0].id; vt.f=0; vt.src=""; } vt.on=vt.open=true; vt.seen=""; document.querySelectorAll("#mpage .vs video").forEach(v=>{ if(!vtV.contains(v))v.pause(); }); vtShow(); }
  function vtGo(d){ const x=vgCtx(), l=x?vtList(x):[], i=Math.max(0,l.findIndex(q=>q.id===vt.id)), k=l[d<0&&vt.f*l[i].d>1?i:Math.max(0,Math.min(l.length-1,i+d))]; if(k){ vt.open=true; vtSeek(k.id,0); } }
  window.addEventListener("keydown",e=>{ if(mpView!=="video"||!$("#mpage .vs")||e.isComposing||e.defaultPrevented)return;
    const t=e.target, c=$("#confirm"); if(c&&getComputedStyle(c).display!=="none")return;
    if(e.key==="Escape"){ if(vgCmp){ vgCmp=null; renderVideo(); } else if(vgPickId)vgPickClose(); else if((vgOpen||vgCutAt)&&!(t&&t.closest&&t.closest("textarea")))vgShut(); else if(vt.open)vtClose(); return; }
    if(t&&t.closest&&t.closest("input,textarea,select,[contenteditable=true]"))return;
    if(e.code==="Space"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!vgOpen&&!vgCutAt&&!vgCmp&&!g3&&!(t&&t.closest&&t.closest("#aipanel,.fwin,[role=menu],video"))&&!(t&&t.tagName==="BUTTON"&&!t.closest("#mpage"))){ e.preventDefault(); if(!e.repeat)vtPlay(); return; }
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.code==="KeyZ"){ e.preventDefault(); vgUndo(); return; }
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&(e.code==="KeyC"||e.code==="KeyV")&&!vgCmp&&!g3&&!(t&&t.closest&&t.closest("#aipanel,.fwin"))){ const y=vgCtx(), m=y&&y.g.nodes.find(k=>k.id===vgAt); if(!m)return;
      if(e.code==="KeyV"){ if(vgClip){ e.preventDefault(); vgPaste(m.id); } } else if(!String(getSelection())){ e.preventDefault(); vgCopy(m.id,(vgView(m)||{}).id||""); } return; }
    if((e.key==="Delete"||e.key==="Backspace")&&nd.sel&&ndEl()&&!vgCmp&&nd.sel!=="cut"&&nd.sel!=="out"){ e.preventDefault(); ndCut(nd.sel,true); return; }
    if(e.key==="Enter"&&t===document.body&&!vgOpen&&!vgCutAt&&!vgCmp&&!vgPickId&&!g3&&vgAt){ vgOpen=vgAt; renderVideo(); return; }
    // 화살표: 위아래 = 버전, 좌우 = 옆 영상
    if(!/^Arrow/.test(e.key)||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||vgCmp||vgPickId||g3||t&&t.closest&&t.closest("video,#aipanel,.fwin,.vs-side,[role=menu]"))return; const x=vgCtx(), ord=x?vgOrder(x.g,x.arr):[], i=ord.findIndex(n=>n.id===vgAt), n=ord[i]; if(!n)return; e.preventDefault();
    if(e.key==="ArrowLeft"||e.key==="ArrowRight"){ const m=ord[i+(e.key==="ArrowLeft"?-1:1)]; if(!m)return; if(vgOpen){ vgOpen=m.id; renderVideo(); } else { vgGoto(m.id); const el=$("#vs-"+m.id); if(el)el.scrollIntoView({block:"nearest",inline:"nearest"}); } return; }
    const ids=vgRows(x,n,vgTask(x.sc,n,x.arr)).map(v=>v?v.id:""), v=vgView(n), k=ids[ids.indexOf(v?v.id:"")+(e.key==="ArrowDown"?1:-1)]; if(k!==undefined){ if(k===""&&!n.dr)return; vgLook(n.id,k); } });

  (function(){
    const mp=$("#mpage");
    
    $("#scn-view").addEventListener("click",e=>{ const b=e.target.closest("[data-scview]"); if(!b||b.dataset.scview===scView)return; scView=b.dataset.scview; try{ localStorage.setItem("epicrew2.scview.v1",scView); }catch(_){} renderScenes(); markRow(true); });
    const fi=document.createElement("input"); fi.type="file"; fi.accept="video/*,.mp4,.mov,.webm"; fi.multiple=true; fi.hidden=true; document.body.appendChild(fi);
    fi.addEventListener("change",()=>{ const fs=[...(fi.files||[])], c=vdUp; vdUp=null; fi.value=""; if(c&&fs.length)vdAdd(c,fs); });   // c = 영상 칸 id
    const fe=document.createElement("input"); fe.type="file"; fe.accept="image/*,.jpg,.jpeg,.png,.webp"; fe.hidden=true; document.body.appendChild(fe); let veFor=null;   // 끝 그림 올리기
    fe.addEventListener("change",()=>{ const f=(fe.files||[])[0], id=veFor; veFor=null; fe.value=""; if(id&&f)veUp(id,f); });
    const nodeAt=t=>{ const d=t.closest&&t.closest("[data-vn]"); return d?d.dataset.vn:""; };
    mp.addEventListener("click",e=>{
      const q=s=>e.target.closest(s); let b;
      if(mpView==="plan"){ if(planClick(e))return; }
      if(ndClick(e))return;
      if(b=q("[data-g3]"))g3Open(b.dataset.g3);
      else if(q("[data-g3close]"))g3Close();
      else if(q("[data-g3save]"))g3Save();
      else if(b=q("[data-vt]"))navGo("story");
      else if(b=q("[data-tboard]"))openSceneWorkspace(b.dataset.tboard);
      else if(q("[data-vt-play]"))vtPlay();
      else if(b=q("[data-vt-go]"))vtGo(+b.dataset.vtGo);
      else if(q("[data-vt-x]"))vtClose();
      else if(q("[data-vt-full]")){ if(document.fullscreenElement)document.exitFullscreen(); else if(vtV.requestFullscreen)vtV.requestFullscreen().catch(()=>{}); }
      else if(q(".vt-s"))vtPlay();
      else if(q("[data-veadd]")){ const id=nodeAt(e.target); vgEdit(g=>{ const n=g.nodes.find(k=>k.id===id); if(n&&!n.end)n.end={text:""}; }); const t=mp.querySelector('[data-vn="'+id+'"] [data-vet]'); if(t)t.focus({preventScroll:true}); }
      else if(q("[data-verm]"))veRemove(nodeAt(e.target));
      else if(q("[data-veup]")){ veFor=nodeAt(e.target); if(veFor)pickFiles(fe); }
      else if(q("[data-vemake]"))veAsk(nodeAt(e.target));
      else if(b=q("[data-vebig]"))openLightbox('<img alt="" src="'+b.querySelector("img").src+'" style="max-width:100%;max-height:100%;display:block;margin:auto">');
      else if(b=q("[data-vsel]")){ const id=nodeAt(b), n=vgCtx().g.nodes.find(k=>k.id===id), vid=b.dataset.vsel; if(!n)return; vgCutAt=""; vgOpen=id; vgAdd=""; if(vid||n.dr)vgLook(id,vid); else renderVideo(); }
      else if(b=q("[data-vcm]"))vgCardMenu(b,nodeAt(b),b.dataset.vcm);
      else if(b=q("[data-vkm]")){ const id=nodeAt(b), k=b.dataset.vkm, n=vgCtx().g.nodes.find(m=>m.id===id), l=[["이 영상에서 빼기",()=>vgDropCut(id,k)]]; if(k!==n.cuts[n.cuts.length-1])l.unshift(["이 뒤에서 영상 나누기",()=>vgSplit(id,k)]); nMenu(b,l); }
      else if(b=q("[data-vmn]")){ const id=nodeAt(b), n=vgCtx().g.nodes.find(k=>k.id===id), out=n.out===false; vgGoto(id); nMenu(b,[...(vgCan()&&n.cuts.length?[["붙여넣기",()=>vgPaste(id)]]:[]),["영상 올리기",()=>{ vdUp=id; pickFiles(fi); }],[out?"이어 보기에 넣기":"이어 보기에서 빼기",()=>vgEdit(g=>{ const m=g.nodes.find(k=>k.id===id); if(m){ if(out)delete m.out; else m.out=false; } })],["영상 칸 지우기",()=>vgRemove(id)]]); }
      else if(b=q("[data-vtu]"))vgTuneBtn(nodeAt(b),b.dataset.vtu);
      else if(b=q("[data-vadd]")){ const id=nodeAt(b); vgAdd=vgAdd===id?"":id; renderVideo(); }
      else if(b=q("[data-vrep]"))vgRep(nodeAt(b),b.dataset.vrep);
      else if(b=q("[data-vmore]"))vgTune(nodeAt(b));
      else if(b=q("[data-vfo]")){ const id=nodeAt(b); vgFo[id]=!vgFo[id]; if(vgOpen)renderVideo(); else vgPaint(id); }
      else if(b=q("[data-vcmp]"))vgCmpOpen(nodeAt(b),b.dataset.vcmp);
      else if(b=q("[data-vcs]")){ const [z,id]=b.dataset.vcs.split(":"); vgCmp[z==="0"?"a":"b"]=id; renderVideo(); }
      else if(q("[data-vcx]")){ vgCmp=null; renderVideo(); }
      else if(q("[data-vgsend]")){ openTodo(); sendTodos(); }
      else if(b=q("[data-vcut]")){ vgCutIn=nodeAt(b); vgOpen=vgPickId=""; vgCutAt=b.dataset.vcut; renderVideo(); }
      else if(b=q("[data-vbig]"))openLightbox('<img alt="" src="'+b.querySelector("img").src+'" style="max-width:100%;max-height:100%;display:block;margin:auto">');
      else if(b=q("[data-vto]")){ const e2=$("#vs-"+b.dataset.vto); if(e2)e2.scrollIntoView({block:"nearest",inline:"start",behavior:"smooth"}); }
      else if(b=q("[data-vmerge]"))vgMerge(b.dataset.vmerge);
      else if(b=q("[data-vmat]"))vgTuneBtn(nodeAt(b),b.dataset.vmat);
      else if(b=q("[data-vpic]"))vgPicAsk(b.dataset.vpic);
      else if(b=q("[data-vg3x]"))g3Remove(b.dataset.vg3x);
      else if(b=q("[data-vpick]")){ const id=nodeAt(b); if(vgPickId===id)vgPickClose(); else { vgCutAt=""; vgOpen=vgPickId=id; renderVideo(); } }
      else if(b=q("[data-vput]")){ const k=b.dataset.vput, id=vgPickId; vgEdit(g=>{ const n=g.nodes.find(m=>m.id===id); if(n)n.cuts=n.cuts.includes(k)?n.cuts.filter(c=>c!==k):n.cuts.concat(k); }); }
      else if(b=q("[data-vgadd]")){ const id=nid("n"); vgCutAt=""; vgOpen=vgPickId=vgAt=id; vgEdit(g=>{ const at=g.nodes.findIndex(k=>k.id===b.dataset.vgadd); if(at<0)g.nodes.push({id,cuts:[],vids:[]}); else g.nodes.splice(at+1,0,{id,af:b.dataset.vgadd,cuts:[],vids:[]}); }); }
      else if(b=q("[data-vgask]"))vgAsk([nodeAt(b)]);
      else if(q("[data-vgaskall]")){ const x=vgCtx(true); vgAsk(vgOrder(x.g,x.arr).filter(n=>!vgCur(n)).map(n=>n.id)); }
      else if(q("[data-vgundo]"))vgUndo();
      else if(b=q(".vs-row"))vgGoto(b.dataset.vn);
    });
    mp.addEventListener("input",e=>{ const t=e.target; if(t.tagName==="TEXTAREA")mpGrow(t); if(t.dataset.vgt)vgType(t); if(t.dataset.pf&&t.type!=="number")planPut(t.dataset.pf,t.value); });
    mp.addEventListener("change",e=>{
      if(e.target.dataset.ndt){ const q=ndNow(true); if(q){ ndD(q.n,e.target.dataset.ndt).off=e.target.value; persistLocal(); } return; }
      const t=e.target; if(planChange(t))return;
      if(t.dataset.vet){ const id=nodeAt(t), x=vgCtx(true), n=x&&x.g.nodes.find(k=>k.id===id); if(n&&n.end){ n.end.text=t.value; persistLocal(); vgLater(x,n); } return; }
      if(t.dataset.vgt){ const id=nodeAt(t), x=vgCtx(true), n=x&&x.g.nodes.find(k=>k.id===id); if(n&&!vgView(n)&&!vgLock(x,n)){ n[t.dataset.vgt]=t.value; persistLocal(); vgLater(x,n); } return; }
    });
    const undrop=c=>mp.querySelectorAll(".drop").forEach(x=>x!==c&&x.classList.remove("drop"));
    // 영상을 옆으로 늘어놓았으니 마우스 휠도 옆으로 움직인다. 위아래로 더 볼 것이 있으면 그쪽이 먼저
    mp.addEventListener("pointerdown",ndDown); mp.addEventListener("dblclick",ndCtx); mp.addEventListener("contextmenu",ndCtx);
    mp.addEventListener("focusout",e=>{ if(!e.target.dataset||!e.target.dataset.vgt||!ndEl())return; setTimeout(()=>{ const c=ndEl(), q=ndNow(); if(!c||!q||c.contains(document.activeElement)&&document.activeElement.tagName==="TEXTAREA")return; const a=ndList(q.x,q.n).map(o=>o.key+o.on).join(), b=[...c.querySelectorAll(".nd:not(.out)")].map(k=>k.dataset.k+!k.classList.contains("un")).join(); if(a!==b)renderVideo(); },250); });   // 글에서 @로 부른 어셋이 노드로 나타나게
    mp.addEventListener("wheel",e=>{ if(mpView==="video"&&ndWheel(e))return; const vl=e.target.closest(".vs-vl"); if(vl&&vl.scrollHeight>vl.clientHeight+1)return;   // 버전이 많으면 그 안에서 위아래로
      const l=mpView==="video"&&!e.ctrlKey&&!e.shiftKey&&!e.deltaX&&!e.target.closest(".vs-side,.vs-cmp")&&mp.querySelector(".vs-list"); if(!l||l.scrollWidth<=l.clientWidth+1)return;
      if(e.deltaY>0?l.scrollTop+l.clientHeight<l.scrollHeight-1:l.scrollTop>0)return; glideX(l,e); e.preventDefault(); },{passive:false});
    let hov=null, hovT=0; const hovEnd=()=>{ clearTimeout(hovT); const v=hov&&hov.querySelector("video.vs-hv"); if(v){ v.pause(); v.remove(); } hov=null; };
    mp.addEventListener("pointerover",e=>{ if(mpView!=="video"||e.pointerType!=="mouse")return; const c=e.target.closest(".vs-vc"); if(c===hov)return; hovEnd(); hov=c; const s=c&&c.querySelector("[data-th]"); if(!s)return;
      hovT=setTimeout(async()=>{ const x=vgCtx(), w=x&&[].concat(...x.g.nodes.map(n=>n.vids)).find(k=>k.id===s.dataset.th), u=w&&await Lazy.real(fpURL(w.mid)); if(!u||hov!==c||!c.isConnected||vgOpen||vgCutAt||vgCmp)return; const v=document.createElement("video"); v.className="vs-hv"; v.muted=v.loop=v.playsInline=true; v.src=u; v.onerror=()=>v.remove(); s.appendChild(v); v.play().catch(()=>{}); },250); });
    mp.addEventListener("pointerleave",hovEnd);
    mp.addEventListener("dragover",e=>{ if(mpView!=="video"||![...(e.dataTransfer.types||[])].includes("Files"))return; e.preventDefault(); const c=e.target.closest("[data-vn]"); undrop(c); if(c)c.classList.add("drop"); });
    mp.addEventListener("dragleave",e=>{ const c=e.target.closest("[data-vn]"); if(c&&!c.contains(e.relatedTarget))c.classList.remove("drop"); });
    mp.addEventListener("drop",e=>{ if(mpView!=="video"||!e.dataTransfer.files.length)return; e.preventDefault(); undrop(); const id=nodeAt(e.target); if(id)vdAdd(id,e.dataTransfer.files); else toast("영상 파일을 넣을 영상 줄 위에 놓아 주세요."); });

    const st=scenesBody, pick=k=>{ const i=$("#st-prop"); if(i){ stFilter(i); i.focus({preventScroll:true}); const p=i.parentNode.querySelector(".mpop"); if(!p.hidden)p.scrollIntoView({block:"nearest"}); } };
    st.addEventListener("mousedown",e=>{ if(e.target.closest(".mpop"))e.preventDefault(); });   // 목록을 눌러도 글칸의 커서를 지킨다
    st.addEventListener("input",e=>{ if(e.target.id==="st-prop")stFilter(e.target); });
    st.addEventListener("click",e=>{
      let b=e.target.closest(".mchips button"); const sc=b&&scenes.find(x=>x.id===b.closest(".scene.card").dataset.id); if(!sc)return;
      if(b.dataset.stadd){ stPropFor=sc.id; stKind=b.dataset.stadd; renderScenes(); pick(); }
      else if(b.dataset.stpick){ const i=$("#st-prop"); if(i){ i.value=""; stPut(sc,stKind,[b.dataset.stpick],true); if(stKind==="loc"){ stPropFor=null; renderScenes(); } else pick(); } }
      else if(b.dataset.stx)stPut(sc,b.dataset.k,[b.dataset.stx],false);
      else { const k=b.dataset.st, a=assetMatch(assetList(k),b.dataset.n); if(a)aeOpen(k,a.id); else { regAll([[k,b.dataset.n]]); toast("'"+b.dataset.n+"'을(를) 어셋에 등록했어요. 다시 누르면 열려요."); } }
    });
    st.addEventListener("keydown",e=>{ if(e.target.id!=="st-prop"||e.isComposing)return;
      const on=st.querySelector(".mpop .on");
      if(e.key==="Enter"){ e.preventDefault(); if(on)on.click(); else { stPropAdd(e.target); pick(); } }
      else if(e.key==="ArrowDown"||e.key==="ArrowUp"){ e.preventDefault(); const l=[...st.querySelectorAll(".mpop button:not([hidden])")], i=l.indexOf(on)+(e.key==="ArrowDown"?1:-1);
        if(on)on.classList.remove("on"); if(l[i]){ l[i].classList.add("on"); l[i].scrollIntoView({block:"nearest"}); } }
      else if(e.key==="Escape"){ e.preventDefault(); e.stopPropagation(); e.target.value=""; e.target.blur(); } });
    // 다른 곳을 누르면 적던 것을 넣고 닫는다. 누르는 중인 버튼이 다시 그려져 클릭이 사라지지 않게 클릭이 끝난 뒤에 닫는다
    st.addEventListener("focusout",e=>{ if(stDraw||e.target.id!=="st-prop")return; const inp=e.target;
      setTimeout(()=>{ if(document.activeElement===inp||!inp.isConnected)return; const v=inp.value; stPropAdd(inp); if(document.activeElement&&document.activeElement.id==="st-prop")return; stPropFor=null; if(!v||!inp.isConnected)renderScenes(); },150); });
    ["click","keyup"].forEach(k=>editor.addEventListener(k,e=>{ if(k==="click"&&foldHit){ foldHit=false; return; } if(k==="keyup"&&/^(Control|Shift|Alt|Meta)$/.test(e.key))return; stFromCursor(); }));

    // 어떤 화면이 열리고 닫히든 탭 줄·메뉴 표시를 맞춘다
    const mo=new MutationObserver(navSync);
    ["index","sw","planpage","castpage","locpage","trashpage","filepage","lookpage","mpage"].forEach(id=>{ const el=$("#"+id); if(el)mo.observe(el,{attributes:true,attributeFilter:["class"]}); });
    if(mpRestore)try{ mpRestore(); }catch(e){ console.warn("[route] 화면 복원 실패",e); }
  })();

  /* 데이터 패널(js/datapanel.js)에서 쓰는 도구 */
  window.EPI={toast,confirmDialog,persistLocal,showBusy,hideBusy,openSettings};
})();
