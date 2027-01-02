/* EPICREW 아이디어 보드: 빈 판에 글·이미지·영상·링크를 자유롭게 붙이는 화면. (저장·할 일에 붙이기는 app.js의 '아이디어 보드')
   EpiBoard.open(자리, api) / EpiBoard.close()
   api = { cards, save(cards), url(mid), who(card)→어셋 id 목록|null(나만 보기), has(card), names()→[{id,n,k,img}],
           scenes()→[{id,n,t,ids}], image(file)→{mid,w},
           video(file)→{mid,w,pic(첫 장면)}, real(mid)→재생할 주소, big(card) 크게 보기, trash(cards)→휴지통 id, untrash(id), sweep(mids) }
   조작: 빈 곳 끌기 = 이동, 휠 = 확대·축소, 두 번 누르기 = 글, Shift+끌기 = 여러 개 고르기, 붙여 넣기·끌어다 놓기, Ctrl+Z, Delete. */
(function(){
"use strict";
const esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>"&#"+c.charCodeAt(0)+";");
const P={text:'<path d="M5 6V4.5h14V6M12 4.5v15M9 19.5h6"/>',img:'<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 3.5 2.6L16 12l4.5 4"/>',
  link:'<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7"/><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17"/>',
  loc:'<path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.4"/>',char:'<circle cx="12" cy="8" r="3.6"/><path d="M5 20a7 7 0 0 1 14 0"/>',prop:'<path d="M12 3 4 7.3v9.4L12 21l8-4.3V7.3z"/>'};
const ic=k=>'<svg class="ib-i" viewBox="0 0 24 24" aria-hidden="true">'+P[k]+'</svg>';
const PH={text:"적어 보세요",img:"무엇을 참고할지 적어 주세요",vid:"무엇을 참고할지 적어 주세요",link:"무엇을 참고할지 적어 주세요"};
const HTML='<div class="ib"><div class="ib-board" tabindex="-1"><canvas class="ib-dots"></canvas><div class="ib-world"></div><div class="ib-mq" hidden></div>'+
  '<div class="ib-empty" hidden><h2>떠오르는 것을 아무 데나 붙여 두세요</h2><p>빈 곳을 두 번 눌러 적거나, 이미지나 영상을 끌어다 놓거나, 링크를 Ctrl+V로 붙여 넣으면 돼요.</p><p>여기 둔 것은 AI가 컷·그림·영상을 만들 때 참고해요.</p></div>'+
  '<div class="ib-bar ib-float" hidden></div><div class="ib-pick ib-float" hidden></div><button class="btn ib-see" aria-pressed="false">AI가 보는 내용</button>'+
  '<div class="ib-zoom ib-float"><button data-z="-1" aria-label="작게">−</button><button data-z="1" aria-label="크게">＋</button><button data-z="0">맞추기</button></div>'+
  '<div class="ib-tools ib-float">'+[["text","글"],["img","이미지·영상"],["link","링크"]].map(([k,l])=>'<button data-a="'+k+'">'+ic(k)+l+'</button>').join("")+'</div><div class="ib-toast ib-float" hidden></div></div>'+
  '<aside class="ib-ai" hidden></aside><input type="file" accept="image/*,video/*" multiple hidden></div>';
const isVid=f=>/^video\//.test(f.type)||!f.type&&/\.(mp4|mov|webm|m4v)$/i.test(f.name), isPic=f=>/^image\//.test(f.type);
const isUrl=s=>/^https?:\/\/\S+$/i.test(String(s).trim());
let off=null;   // 열려 있을 때의 닫는 함수

function open(host,api){
  close(); host.innerHTML=HTML;
  const root=host.firstChild, $=s=>root.querySelector(s), board=$(".ib-board"), world=$(".ib-world"), barE=$(".ib-bar"), pickE=$(".ib-pick"), toastE=$(".ib-toast"), file=$("input[type=file]"), aiE=$(".ib-ai");
  const ac=new AbortController(), on=(t,k,f,o)=>t.addEventListener(k,f,Object.assign({signal:ac.signal},o));
  let cards=api.cards.map(c=>Object.assign({},c)), cam={x:0,y:0,z:1}, sel=new Set(), hist=[], editing=null, was="", wasText="", mouse=null, drag=null, uid=1, seen=false, scene=0, toastT=0; const ptr=new Map(), made=[], vids=new Map();   // vids: 한 번이라도 재생한 영상 칸(카드 id → <video>)
  const el=id=>world.querySelector('.ib-card[data-id="'+id+'"]'), get=id=>cards.find(c=>c.id===id);
  const save=()=>api.save(cards.map(c=>Object.assign({},c)));
  const names=()=>api.names(), nameOf=id=>names().find(x=>x.id===id);
  const badge=id=>{ const w=nameOf(id); if(!w)return ""; return w.img?'<img class="ib-face" src="'+esc(w.img)+'" alt="'+esc(w.n)+'">':'<span class="ib-pin" title="'+esc(w.n)+'">'+ic(w.k==="장소"?"loc":w.k==="소품"?"prop":"char")+'</span>'; };
  const marks=c=>{ const w=api.who(c); return w?w.map(badge).join(""):'<span class="ib-eye">나만 보기</span>'; };
  const nice=u=>{ try{ const x=new URL(u); let p=x.pathname+x.search; try{ p=decodeURIComponent(p); }catch(_){} return [x.hostname.replace(/^www\./,""),p==="/"?"":p]; }catch(_){ return [u,""]; } };
  const used=c=>{ const w=api.who(c), s=api.scenes()[scene]; return !!w&&api.has(c)&&(!w.length||!s||w.some(k=>s.ids.includes(k))); };
  function cardHTML(c){
    let h=""; if(c.t==="img"){ const u=api.url(c.mid); h=u?'<img class="ib-pic" src="'+esc(u)+'" alt="" draggable="false">':'<div class="ib-lost">이미지를 불러오지 못했어요</div>'; }
    if(c.t==="vid")h='<div class="ib-vid">'+(!api.has(c)||!api.url(c.mid)?'<div class="ib-lost">영상을 불러오지 못했어요</div>':(c.pic?'<img class="ib-pic" src="'+esc(c.pic)+'" alt="" draggable="false">':'<div class="ib-lost">영상</div>')+'<button class="ib-play" aria-label="재생"></button>')+'</div>';
    if(c.t==="link"){ if(c.url){ const [a,b]=nice(c.url), ok=/^https?:\/\//i.test(c.url); h='<div class="ib-lk">'+ic("link")+'<div>'+(ok?'<a href="'+esc(c.url)+'" target="_blank" rel="noopener noreferrer">'+esc(a)+'</a>':esc(a))+'<small>'+esc(b)+'</small></div></div>'; }
      else h='<div class="ib-lk"><input data-url placeholder="주소 붙여 넣기" aria-label="링크 주소" autocomplete="off" inputmode="url"></div>'; }
    return '<div class="ib-card'+(c.big?" big":"")+(c.who==="mine"?" mine":"")+'" data-id="'+esc(c.id)+'" style="left:'+(+c.x||0)+'px;top:'+(+c.y||0)+'px;width:'+(+c.w||260)+'px"><div class="ib-in">'+h+'<div class="ib-tx" data-ph="'+PH[c.t]+'">'+esc(c.s)+'</div></div><div class="ib-who">'+marks(c)+'</div><div class="ib-rs"></div></div>'; }
  // 영상: 누르면 그 자리에서 재생·멈춤. 원본은 처음 재생할 때 읽는다
  function vidPut(id){ const v=vids.get(id), e=el(id), b=e&&e.querySelector(".ib-vid"); if(!v||!b)return; const p=b.querySelector(".ib-pic,.ib-lost"); if(p)p.replaceWith(v); b.classList.toggle("on",!v.paused); const k=b.querySelector(".ib-play"); if(k)k.setAttribute("aria-label",v.paused?"재생":"멈춤"); }
  const vidStop=not=>vids.forEach((v,id)=>{ if(id!==not)v.pause(); });
  async function vidPlay(id){ const c=get(id); if(!c||!api.url(c.mid))return; let v=vids.get(id); if(v&&!v.paused){ v.pause(); return; } vidStop(id);
    if(!v){ v=document.createElement("video"); v.playsInline=true; v.preload="auto"; if(c.pic)v.poster=c.pic; vids.set(id,v); ["play","pause","ended"].forEach(k=>v.addEventListener(k,()=>vidPut(id))); v.addEventListener("loadeddata",bar);
      const u=await api.real(c.mid); if(ac.signal.aborted||vids.get(id)!==v)return; if(!u){ vids.delete(id); say("영상을 불러오지 못했어요"); return; } v.src=u; vidPut(id); }
    try{ await v.play(); }catch(e){ if(e.name!=="AbortError")say("이 영상은 재생할 수 없어요"); } }
  function render(){ const run=[...vids].filter(([,v])=>!v.paused).map(([id])=>id); world.innerHTML=cards.map(cardHTML).join(""); vids.forEach((v,id)=>{ if(!get(id))v.pause(); else if(v.src)vidPut(id); }); run.forEach(id=>{ const v=vids.get(id); if(get(id)&&v)v.play().catch(()=>{}); }); world.querySelectorAll(".ib-pic").forEach(i=>i.onload=bar); paint(); }
  function paint(){ cards.forEach(c=>{ const e=el(c.id); if(!e)return; e.classList.toggle("sel",sel.has(c.id)); e.classList.toggle("one",sel.size===1&&sel.has(c.id)); e.classList.toggle("off",seen&&!used(c)&&editing!==c.id); });
    $(".ib-empty").hidden=cards.length>0; panel(); bar(); }
  function view(){ world.style.transform="translate("+cam.x+"px,"+cam.y+"px) scale("+cam.z+")"; dots(); bar(); }
  function dots(){ const cv=$(".ib-dots"), r=devicePixelRatio||1, w=board.clientWidth, h=board.clientHeight; cv.width=w*r; cv.height=h*r; cv.style.width=w+"px"; cv.style.height=h+"px";
    const g=cv.getContext("2d"); g.scale(r,r); g.fillStyle=getComputedStyle(board).getPropertyValue("--line"); let s=28*cam.z; while(s<18)s*=2;
    for(let x=((cam.x%s)+s)%s;x<w;x+=s)for(let y=((cam.y%s)+s)%s;y<h;y+=s)g.fillRect(x,y,1.6,1.6); }
  const snap=()=>{ hist.push({b:JSON.stringify(cards)}); if(hist.length>60)hist.shift(); };
  function undo(){ const h=hist.pop(); if(!h)return; cards=JSON.parse(h.b); if(h.tid)api.untrash(h.tid); sel.clear(); toastE.hidden=true; render(); save(); }
  const toW=(px,py)=>({x:(px-cam.x)/cam.z,y:(py-cam.y)/cam.z}), pt=e=>{ const r=board.getBoundingClientRect(); return {x:e.clientX-r.left,y:e.clientY-r.top}; };
  function fit(){ const W=board.clientWidth, H=board.clientHeight; if(!cards.length){ cam={x:W/2,y:H/2,z:1}; return view(); }
    let a=1e9,t=1e9,r=-1e9,m=-1e9; cards.forEach(c=>{ const e=el(c.id); a=Math.min(a,c.x); t=Math.min(t,c.y); r=Math.max(r,c.x+c.w); m=Math.max(m,c.y+(e?e.offsetHeight:80)); });
    const z=Math.max(.2,Math.min(1.15,(W-70)/(r-a),(H-170)/(m-t))); cam={z,x:(W-(r-a)*z)/2-a*z,y:64+Math.max(0,(H-170-(m-t)*z)/2)-t*z}; view(); }
  function zoomAt(f,p){ const z=Math.min(3,Math.max(.2,cam.z*f)); cam.x=p.x-(p.x-cam.x)*z/cam.z; cam.y=p.y-(p.y-cam.y)*z/cam.z; cam.z=z; view(); }
  function add(c,p,edit){ snap(); p=p||(mouse&&toW(mouse.x,mouse.y))||toW(board.clientWidth/2-120,board.clientHeight/2-60);
    c=Object.assign({w:260,s:""},c,{id:"b"+Date.now().toString(36)+uid++,x:Math.round(p.x),y:Math.round(p.y)}); while(cards.some(o=>Math.abs(o.x-c.x)<24&&Math.abs(o.y-c.y)<24)){ c.x+=36; c.y+=36; }
    cards.push(c); sel=new Set([c.id]); render(); if(edit){ if(c.t==="link"&&!c.url)el(c.id).querySelector("input").focus(); else startEdit(c.id); } else save(); }
  function startEdit(id){ endEdit(); const c=get(id), e=el(id); if(!e)return; const t=e.querySelector(".ib-tx"); editing=id; was=JSON.stringify(cards); wasText=c.s;
    try{ t.contentEditable="plaintext-only"; }catch(_){ t.contentEditable="true"; }
    t.focus({preventScroll:true}); const r=document.createRange(); r.selectNodeContents(t); r.collapse(false); const s=getSelection(); s.removeAllRanges(); s.addRange(r); paint(); }
  function endEdit(){ if(!editing)return; const id=editing, c=get(id), e=el(id), t=e&&e.querySelector(".ib-tx"); editing=null; if(!c)return; if(t)c.s=t.innerText.replace(/\u00a0/g," ").trim();
    if(c.t==="text"&&!c.s){ cards=cards.filter(x=>x!==c); sel.delete(id); } else if(c.t==="text"&&isUrl(c.s)){ c.t="link"; c.url=c.s; c.s=""; c.big=0; }
    if(c.s!==wasText)hist.push({b:was}); render(); save(); }
  on(world,"input",e=>{ if(!editing||!e.target.classList.contains("ib-tx"))return; const c=get(editing); c.s=e.target.innerText.replace(/\u00a0/g," "); el(editing).querySelector(".ib-who").innerHTML=marks(c); panel(); bar(); save(); });
  on(world,"focusout",e=>{ if(e.target.classList.contains("ib-tx"))endEdit(); else if(e.target.matches("[data-url]"))urlDone(e.target); });
  function urlDone(i){ const id=i.closest(".ib-card").dataset.id, c=get(id); if(!c||c.url)return; let v=i.value.trim(); if(!v){ cards=cards.filter(x=>x!==c); sel.clear(); render(); save(); return; }
    if(!/^https?:\/\//i.test(v))v="https://"+v; c.url=v; render(); save(); }
  // 고른 카드 위의 작은 줄
  function bar(){ if(!sel.size||drag&&drag.moved){ barE.hidden=pickE.hidden=true; return; }
    const a=[...sel].map(get).filter(Boolean), es=a.map(c=>el(c.id)).filter(Boolean); if(!es.length){ barE.hidden=pickE.hidden=true; return; }
    const c=a[0], w=api.who(c), lab=a.length>1?"AI 참고":!w?"나만 보기":w.length?w.map(k=>(nameOf(k)||{}).n).join("·"):"작품 전체";
    barE.innerHTML='<button data-b="who" aria-haspopup="true">'+(a.length===1&&w?w.map(badge).join(""):"")+esc(lab)+' ▾</button>'+(a.every(x=>x.t==="text")?'<button data-b="big"'+(c.big?' class="on"':'')+'>큰 글자</button>':'')+(a.length===1&&c.t==="vid"?'<button data-b="see">크게 보기</button>':'')+'<button data-b="del">지우기</button>';
    barE.hidden=false; const B=board.getBoundingClientRect(), r=es.map(e=>e.getBoundingClientRect()); let x=Math.min(...r.map(q=>q.left))-B.left, y=Math.min(...r.map(q=>q.top))-B.top-62; if(y<8)y=Math.min(B.height-120,Math.max(...r.map(q=>q.bottom))-B.top+18);
    x=Math.max(8,Math.min(x,B.width-barE.offsetWidth-8)); y=Math.max(8,y); barE.style.left=pickE.style.left=x+"px"; barE.style.top=y+"px"; pickE.style.top=Math.max(8,Math.min(y+50,B.height-pickE.offsetHeight-8))+"px"; }
  function pick(){ if(!pickE.hidden){ pickE.hidden=true; return; } const c=get([...sel][0]), v=c.who||"", it=(val,h)=>'<button data-w="'+esc(val)+'"'+(v===val?' class="on"':'')+'>'+h+'</button>';
    pickE.innerHTML=it("","글에 적힌 이름대로")+it("all","작품 전체")+names().map(w=>it(w.id,badge(w.id)+esc(w.n))).join("")+it("mine","나만 보기 (AI에게 안 보냄)"); pickE.hidden=false; bar(); }
  on(barE,"click",e=>{ const b=e.target.closest("[data-b]"); if(!b)return; if(b.dataset.b==="who")return pick(); if(b.dataset.b==="del")return del(); if(b.dataset.b==="see"){ vidStop(); return api.big(get([...sel][0])); }
    snap(); const big=!get([...sel][0]).big; sel.forEach(i=>{ const c=get(i); c.big=big?1:0; if(big&&c.w<360)c.w=360; }); render(); save(); });
  on(pickE,"click",e=>{ const b=e.target.closest("[data-w]"); if(!b)return; snap(); sel.forEach(i=>{ get(i).who=b.dataset.w; }); pickE.hidden=true; render(); save(); });
  function del(){ const gone=cards.filter(c=>sel.has(c.id)); if(!gone.length)return; snap(); cards=cards.filter(c=>!sel.has(c.id)); sel.clear();
    const keep=gone.filter(api.has); if(keep.length)hist[hist.length-1].tid=api.trash(keep); render(); save();
    toastE.innerHTML=gone.length+'개를 휴지통으로 옮겼어요 <button>되돌리기</button>'; toastE.hidden=false; toastE.querySelector("button").onclick=undo; clearTimeout(toastT); toastT=setTimeout(()=>toastE.hidden=true,6000); }
  function say(m){ toastE.innerHTML='<span></span>'; toastE.firstChild.textContent=m; toastE.hidden=false; clearTimeout(toastT); toastT=setTimeout(()=>toastE.hidden=true,4000); }
  // 누르기·끌기
  const isUI=t=>t.closest(".ib-float,.ib-see,a,input");
  on(board,"pointerdown",e=>{ if(e.button>1||isUI(e.target))return; const ce=e.target.closest(".ib-card"), id=ce&&ce.dataset.id; if(editing&&editing===id&&e.target.closest(".ib-tx"))return;
    const memo=!!e.target.closest(".ib-tx"), rs=!!e.target.closest(".ib-rs"), f=document.activeElement; if(f&&f!==document.body)f.blur(); endEdit(); pickE.hidden=true; e.preventDefault(); board.focus({preventScroll:true}); board.setPointerCapture(e.pointerId); const p=pt(e); ptr.set(e.pointerId,p);
    if(ptr.size===2){ const [a,b]=[...ptr.values()]; drag={m:"pinch",d:Math.hypot(a.x-b.x,a.y-b.y)}; return; }
    if(rs&&get(id)){ drag={m:"size",id,p,w:get(id).w,pre:JSON.stringify(cards)}; return; }
    if(id&&get(id)&&e.button===0){ const one=sel.has(id)&&sel.size===1; if(e.shiftKey)sel.has(id)?sel.delete(id):sel.add(id); else if(!sel.has(id))sel=new Set([id]);
      drag={m:"move",id,p,one,memo,vid:!!e.target.closest(".ib-vid"),shift:e.shiftKey,pre:JSON.stringify(cards),from:[...sel].map(i=>[i,get(i).x,get(i).y])}; paint(); return; }
    if(e.shiftKey)drag={m:"box",p}; else { drag={m:"pan",p,c:Object.assign({},cam)}; board.classList.add("pan"); } if(sel.size){ sel.clear(); paint(); } });
  on(board,"pointermove",e=>{ mouse=pt(e); if(!drag||!ptr.has(e.pointerId))return; const p=pt(e); ptr.set(e.pointerId,p);
    if(drag.m==="pinch"){ if(ptr.size<2)return; const [a,b]=[...ptr.values()], d=Math.hypot(a.x-b.x,a.y-b.y); zoomAt(d/drag.d,{x:(a.x+b.x)/2,y:(a.y+b.y)/2}); drag.d=d; return; }
    const dx=p.x-drag.p.x, dy=p.y-drag.p.y; if(!drag.moved){ if(Math.hypot(dx,dy)<4)return; drag.moved=true; bar(); }
    if(drag.m==="pan"){ cam.x=drag.c.x+dx; cam.y=drag.c.y+dy; view(); }
    if(drag.m==="size"){ const c=get(drag.id); c.w=Math.max(120,Math.round(drag.w+dx/cam.z)); el(c.id).style.width=c.w+"px"; }
    if(drag.m==="move")for(const [i,x,y] of drag.from){ const c=get(i), n=el(i); c.x=Math.round(x+dx/cam.z); c.y=Math.round(y+dy/cam.z); n.style.left=c.x+"px"; n.style.top=c.y+"px"; }
    if(drag.m==="box"){ const q=$(".ib-mq"), l=Math.min(p.x,drag.p.x), t=Math.min(p.y,drag.p.y), w=Math.abs(dx), h=Math.abs(dy); q.hidden=false; q.style.cssText="left:"+l+"px;top:"+t+"px;width:"+w+"px;height:"+h+"px"; const a=toW(l,t), b=toW(l+w,t+h);
      sel=new Set(cards.filter(c=>c.x<b.x&&c.x+c.w>a.x&&c.y<b.y&&c.y+el(c.id).offsetHeight>a.y).map(c=>c.id)); paint(); } });
  function up(e){ ptr.delete(e.pointerId); if(!drag)return; if(drag.m==="pinch"){ if(!ptr.size)drag=null; return; } const d=drag; drag=null; $(".ib-mq").hidden=true; board.classList.remove("pan");
    if(d.moved&&d.pre){ hist.push({b:d.pre}); save(); }
    if(!d.moved&&d.m==="move"&&!d.shift&&e.type==="pointerup"&&d.memo&&(d.one||get(d.id).t!=="text"))startEdit(d.id); else paint();
    if(d.vid&&!d.moved&&!d.shift&&e.type==="pointerup")vidPlay(d.id); }
  on(world,"click",e=>{ const b=e.target.closest(".ib-play"); if(b&&!e.detail)vidPlay(b.closest(".ib-card").dataset.id); });   // 키보드로 누를 때
  on(board,"pointerup",up); on(board,"pointercancel",up);
  on(board,"dblclick",e=>{ const t=document.elementFromPoint(e.clientX,e.clientY); if(!t||isUI(t)||t.closest(".ib-vid"))return; const c=t.closest(".ib-card"); if(c){ if(editing!==c.dataset.id)startEdit(c.dataset.id); return; } const p=pt(e); add({t:"text"},toW(p.x,p.y-20),true); });
  on(board,"wheel",e=>{ if(e.target.closest(".ib-pick"))return; e.preventDefault(); zoomAt(Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*.0025),pt(e)); },{passive:false});
  // 붙여 넣기·끌어다 놓기
  async function addFiles(fs,p){ let at=p; for(const f of fs){ const v=isVid(f); if(!v&&!isPic(f)){ say("그림과 영상만 붙일 수 있어요"); continue; }
    try{ const m=await (v?api.video(f):api.image(f)); made.push(m.mid); if(ac.signal.aborted)return; add({t:v?"vid":"img",mid:m.mid,...(v&&m.pic?{pic:m.pic}:{}),w:Math.min(320,Math.max(160,m.w||320))},at); if(at||fs.length>1){ const c=cards[cards.length-1]; at={x:c.x+c.w+24,y:c.y}; } }catch(e){ say(e.message||"이 이미지는 열 수 없어요. JPG나 PNG로 넣어 주세요."); } } }
  const addText=(s,p)=>{ s=String(s||"").trim(); if(s)add(isUrl(s)?{t:"link",url:s}:{t:"text",s},p); };
  // 할 일 메모 같은 다른 글칸을 쓰는 중이거나 창이 떠 있으면 보드는 키를 받지 않는다
  const busy=t=>!!(t&&t.closest&&t.closest("input,textarea,select,[contenteditable]:not(.ib-tx)"))||!!document.querySelector("#confirm.show,#settings.show,#lightbox.show,#shot-region.show")||(t&&t!==document.body&&!root.contains(t));
  on(document,"paste",e=>{ if(busy(e.target))return; const d=e.clipboardData, fs=[...d.files].filter(f=>isPic(f)||isVid(f)); if(fs.length){ e.preventDefault(); endEdit(); addFiles(fs); } else if(!editing){ e.preventDefault(); addText(d.getData("text/plain")); } });
  on(board,"dragover",e=>{ e.preventDefault(); board.classList.add("drop"); }); on(board,"dragleave",e=>{ if(!board.contains(e.relatedTarget))board.classList.remove("drop"); });
  on(board,"drop",e=>{ e.preventDefault(); board.classList.remove("drop"); const q=pt(e), p=toW(q.x,q.y), d=e.dataTransfer; if(d.files.length)addFiles([...d.files],p); else addText(d.getData("text/uri-list")||d.getData("text/plain"),p); });
  on(document,"keydown",e=>{ if(e.isComposing)return; if(e.target.matches&&e.target.matches(".ib [data-url]")){ if(e.key==="Enter")e.target.blur(); return; } if(busy(e.target))return;
    if(e.key==="Escape"){ endEdit(); pickE.hidden=true; sel.clear(); paint(); return; } if(editing)return;
    if((e.ctrlKey||e.metaKey)&&e.code==="KeyZ"&&!e.shiftKey){ e.preventDefault(); undo(); } else if((e.key==="Delete"||e.key==="Backspace")&&sel.size){ e.preventDefault(); del(); } });
  on($(".ib-tools"),"click",e=>{ const b=e.target.closest("[data-a]"); if(!b)return; mouse=null; endEdit(); if(b.dataset.a==="img")return file.click(); const n=cards.length%5*26; add({t:b.dataset.a},toW(board.clientWidth/2-130+n,board.clientHeight/2-60+n),true); });
  on(file,"change",()=>{ mouse=null; addFiles([...file.files]); file.value=""; });
  on($(".ib-zoom"),"click",e=>{ const z=e.target.dataset.z; if(z==null)return; if(z==="0")fit(); else zoomAt(z==="1"?1.2:1/1.2,{x:board.clientWidth/2,y:board.clientHeight/2}); });
  // AI가 보는 내용: 장면을 고르면 그 장면을 만들 때 가는 카드만 남는다
  function panel(){ aiE.hidden=!seen; $(".ib-see").setAttribute("aria-pressed",seen); if(!seen)return; const ss=api.scenes(); if(scene>=ss.length)scene=0; const s=ss[scene], list=cards.filter(used), done=new Set();
    const row=c=>'<button class="ib-row" data-r="'+esc(c.id)+'">'+(c.t==="img"?'<img src="'+esc(api.url(c.mid))+'" alt="">':c.t==="vid"&&c.pic?'<img src="'+esc(c.pic)+'" alt="">':c.t==="link"?ic("link"):"")+'<span>'+esc(String(c.s||"").trim()||(c.t==="img"?"메모 없는 이미지. 분위기만 참고해요":c.t==="vid"?"메모 없는 영상. 분위기만 참고해요":nice(c.url).join("")))+'</span></button>';
    const grp=(h,f)=>{ const l=list.filter(c=>!done.has(c.id)&&f(api.who(c))); l.forEach(c=>done.add(c.id)); return l.length?'<div class="ib-grp">'+h+'</div>'+l.map(row).join(""):""; };
    const ids=s?s.ids:names().map(x=>x.id), top=aiE.scrollTop;
    aiE.innerHTML='<div class="ib-h">'+(s?'장면을 고르면, 그 장면을 만들 때 AI가 보는 것만 보드에 남아요':'AI가 보는 내용이에요')+'</div>'+(s?'<select data-sc aria-label="장면">'+ss.map((x,i)=>'<option value="'+i+'"'+(i===scene?" selected":"")+'>'+esc(x.n+" "+x.t)+'</option>').join("")+'</select>':'')+
      ids.map(k=>grp(badge(k)+esc((nameOf(k)||{n:""}).n),w=>w.includes(k))).join("")+grp("작품 전체",()=>true)+(list.length?"":'<p class="ib-note">아직 참고할 것이 없어요</p>')+'<p class="ib-note">기획, 룩 가이드, 인물·장소 시트도 지금처럼 함께 전달돼요.</p>'; aiE.scrollTop=top; }
  on(aiE,"change",e=>{ if(e.target.matches("[data-sc]")){ scene=+e.target.value; paint(); } });
  on(aiE,"click",e=>{ const r=e.target.closest("[data-r]"), k=r&&get(r.dataset.r), n=k&&el(k.id); if(!n)return; cam.x=board.clientWidth/2-(k.x+k.w/2)*cam.z; cam.y=board.clientHeight/2-(k.y+n.offsetHeight/2)*cam.z; view(); });
  on($(".ib-see"),"click",()=>{ endEdit(); seen=!seen; sel.clear(); paint(); fit(); });
  let w0=0; const ro=new ResizeObserver(()=>{ const w=board.clientWidth; if(!w)return; if(Math.abs(w-w0)>2&&!editing&&!drag){ w0=w; fit(); } else view(); }); ro.observe(board);
  on(document,"epicrew-theme",()=>setTimeout(dots,0));
  render(); fit();
  off=()=>{ off=null; endEdit(); vidStop(); const u=[...root.querySelectorAll("[data-url]")]; u.forEach(urlDone); ro.disconnect(); ac.abort(); clearTimeout(toastT);
    const live=new Set(cards.map(c=>c.mid)), gone=made.filter(m=>!live.has(m)); if(gone.length)api.sweep(gone); host.innerHTML=""; };
}
function close(){ if(off)off(); }
window.EpiBoard={open,close};
})();
