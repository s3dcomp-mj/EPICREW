/* 3D Previz: 마네킹·상자·블렌더 세트·카메라를 놓아 컷의 구도와 움직임을 잡는 화면. app.js의 g3Open이 처음 열 때만 불러온다.
   three.js 0.186(MIT)에서 쓰는 것만 묶은 js/vendor/three-pv.min.js(window.THREE)가 먼저 있어야 한다.
   const pv = Previz.mount(칸, 데이터, {ratio, dur, names, onChange, pick, load, say, pic, text, match});
     pick() → Promise<{mid,name}|null> 블렌더 파일 고르기 · load(mid) → Promise<ArrayBuffer> · say(글, 오류인지) 알림
     pic 스토리보드 그림 주소 · text 컷 설명 줄 목록 · match(진행 글) → Promise<{fit,men:[이름],who}|null> 그림에 맞추기(app.js g3Match)
   pv.data() 저장할 데이터 · pv.ready() 파일이 다 열릴 때까지 · pv.still() 첫 화면 그림 · pv.record(진행) 가이드 영상 · pv.destroy()
   opt.simple = 카메라 화면만(스토리보드 재생성 팝업). await pv.begin({name, fit, from, now, names, match, locate, memo}) 뒤에 pv.turn({mm,t,p,r}) 렌즈·틸트°·패닝°·회전°, pv.cam() 고친 카메라(안 고쳤으면 null)
   데이터: {v:2, dur, items:[{id,t,name,c,h,w,d,y,pose,rs, k:[[시점,x,z,방향],…]}], cam:{mm, move, arc, src, r 기울기, k:[{u:시점,p,t},…]}}
     시점 u는 0(처음)~1(끝). k가 하나면 안 움직인다. 첫 키 앞과 마지막 키 뒤는 멈춰 있는다. 길이는 m, 방향은 라디안(0 = +z 쪽을 봄).
     a·b = 첫 키와 마지막 키(v:1 때의 모양. 저장할 때 함께 적어 두고, k가 없는 옛 데이터는 a·b로 k를 만든다).
   블렌더 세트(t:"glb"): {mid 파일, s 크기, free 옮길 수 있음, lit 파일의 조명 쓰기, top 천장 보이기, clip 고른 동작}.
     파일 속 애니메이션은 컷의 초에 맞춰 그대로 돌고, 카메라는 cam.src={id,i}(move "file")로 쓴다. */
(function(){
  const COL=["#e2a51c","#d5d9dc","#2f64c9","#3f9f63","#c9473d","#8a5cc7","#d97a35","#3aa6a6"];
  const KIND={man:"인물",wall:"벽",door:"문",box:"상자",col:"기둥"}, EPS=.05;
  const POSE=[["stand","서기"],["sit","앉기"],["lie","눕기"]];
  const LENS=[[24,"넓게"],[35,"조금 넓게"],[50,"보통"],[85,"가까이"]];
  const MOVE=[["still","고정"],["in","다가가기"],["out","물러나기"],["left","왼쪽으로"],["right","오른쪽으로"],["up","올라가기"],["orbit","돌아가기"],["custom","직접 잡기"]];
  const esc=s=>String(s).replace(/[&<>"]/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[m]));
  const copy=o=>JSON.parse(JSON.stringify(o)), mix=(a,b,u)=>a+(b-a)*u;
  const turn=(a,b,u)=>{ let d=(b-a)%(2*Math.PI); if(d>Math.PI)d-=2*Math.PI; if(d<-Math.PI)d+=2*Math.PI; return a+d*u; };
  const near=(a,b,dur)=>Math.abs(a-b)*dur<EPS;
  // 키 사이를 매끄럽게 잇는다(단조 3차 곡선: 지나치지 않고, 중간 키에서 멈추지 않는다). 키가 둘이면 천천히 출발해 천천히 멈춘다.
  function curve(us,vs,u){
    const n=us.length; if(n===1||u<=us[0])return vs[0]; if(u>=us[n-1])return vs[n-1]; let i=0; while(u>us[i+1])i++;
    const h=j=>us[j+1]-us[j], d=j=>(vs[j+1]-vs[j])/h(j), m=j=>{ if(j===0)return .3*d(0); if(j===n-1)return .3*d(n-2); const a=d(j-1), b=d(j); if(a*b<=0)return 0; const p=2*h(j)+h(j-1), q=h(j)+2*h(j-1); return (p+q)/(p/a+q/b); };
    const x=(u-us[i])/h(i), x2=x*x, x3=x2*x; return (2*x3-3*x2+1)*vs[i]+(x3-2*x2+x)*h(i)*m(i)+(3*x2-2*x3)*vs[i+1]+(x3-x2)*h(i)*m(i+1);
  }
  // 옛 데이터(a·b)에 키 목록을 만든다
  function norm(d){
    d.items.forEach(it=>{ if(!it.k)it.k=[[0,...it.a]].concat(it.b?[[1,...it.b]]:[]); delete it.a; delete it.b; });
    const c=d.cam; if(!c.k)c.k=[{u:0,p:c.a.p,t:c.a.t}].concat(c.move==="custom"&&c.b?[{u:1,p:c.b.p,t:c.b.t}]:[]); delete c.a; delete c.b; d.v=2; return d;
  }
  // 저장할 때는 첫 키와 마지막 키를 a·b로도 적는다
  function pack(d){
    d=copy(d); d.items.forEach(it=>{ it.a=it.k[0].slice(1); if(it.k.length>1)it.b=it.k[it.k.length-1].slice(1); });
    const k=d.cam.k, z=k[k.length-1]; d.cam.a={p:k[0].p,t:k[0].t}; if(k.length>1)d.cam.b={p:z.p,t:z.t}; return d;
  }
  let seq=0; const nid=()=>"p"+Date.now().toString(36)+(seq++);

  function blank(names,dur){
    const n=names.length;
    return {v:1,dur:dur||5,items:names.map((name,i)=>({id:nid(),t:"man",name,c:COL[i%COL.length],h:1.7,pose:"stand",a:[(i-(n-1)/2)*1.1,0,0]})),
      cam:{mm:35,move:"still",a:{p:[0,1.5,Math.max(4,2.5+n)],t:[0,1.2,0]}}};
  }

  function mount(root,data,opt){
    const T=THREE; opt=opt||{}; const ratio=opt.ratio||16/9;
    let D=norm(data?copy(data):blank(opt.names||[],opt.dur)), sel="cam", onKeyMark=false, u=0, big=opt.simple?"shot":"free", playing=false, undo=[], redo=[], busy=false, dead=false, raf=0, dirty=true;
    root.classList.add("pv"); if(opt.simple)root.classList.add("simple");
    root.innerHTML='<div class="pv-main"><div class="pv-stage"><canvas></canvas><div class="pv-labels"></div>'+
        '<div class="pv-add">'+Object.keys(KIND).map(k=>'<button data-add="'+k+'">＋ '+KIND[k]+'</button>').join("")+(opt.pick?'<button data-add="glb">＋ 블렌더 파일</button>':'')+'</div>'+
        '<div class="pv-undo"><button data-u="undo" title="Ctrl+Z">되돌리기</button></div>'+
        '<div class="pv-mask" hidden></div>'+(opt.pic||opt.text?'<div class="pv-bd"><span>스토리보드</span>'+(opt.pic?'<img alt="스토리보드 그림" draggable="false">':'<em>아직 그림이 없어요</em>')+'<div class="pv-tx">'+(opt.text||[]).map(t=>'<p>'+esc(t)+'</p>').join("")+'</div></div><i class="pv-rs" data-rs="bd" title="끌어서 크기 조절"></i>':'')+
        '<button class="pv-in"><span></span><i>눌러서 크게</i></button><i class="pv-rs" data-rs="in" title="끌어서 크기 조절"></i>'+(opt.pic&&opt.match?'<button class="pv-mt" data-match="1" title="스토리보드 그림대로 카메라와 인물 자리를 맞춰요">그림에 맞추기</button>':'')+'<div class="pv-tip"></div></div>'+
      '<div class="pv-time"><div class="pv-bar"><button class="pv-play" data-play="1" aria-label="재생"></button><b class="pv-now"></b><span class="pv-hint"></span><button data-kdel="1" hidden>◆ 지우기</button><label class="pv-dur"><input type="number" min="1" max="30" step="1" aria-label="길이">초</label></div>'+
        '<div class="pv-tl"><div class="pv-rul" tabindex="0" role="slider" aria-label="시점" aria-valuemin="0"><span></span><div class="pv-tr"></div></div><div class="pv-rows"></div><div class="pv-phb"><i class="pv-ph"></i></div></div></div></div>'+
      '<div class="pv-side"></div>';
    const $=q=>root.querySelector(q), stage=$(".pv-stage"), cv=$("canvas"), side=$(".pv-side"), inset=$(".pv-in"), mask=$(".pv-mask"), labels=$(".pv-labels"), bd=$(".pv-bd"), mt=$(".pv-mt"); if(opt.pic)bd.querySelector("img").src=opt.pic;
    // 스토리보드와 카메라 화면의 폭. 이 컴퓨터에만 기억한다.
    const VIEW="epicrew.previz.v1", view={bd:300,in:300}; try{ Object.assign(view,JSON.parse(localStorage.getItem(VIEW)||"{}")); }catch(e){}

    /* ----- 3D 무대 ----- */
    const R=new T.WebGLRenderer({canvas:cv,antialias:true,preserveDrawingBuffer:true});   // preserve…: Alt+C 화면 캡처에 3D가 검게 비지 않게
    R.setPixelRatio(Math.min(2,devicePixelRatio||1)); R.shadowMap.enabled=true; R.shadowMap.type=T.PCFShadowMap; R.autoClear=false; R.localClippingEnabled=true;
    const S=new T.Scene(); S.background=new T.Color("#20262b"); S.fog=new T.Fog("#20262b",25,70);
    const sky=new T.HemisphereLight("#ffffff","#5a6068",1.7); S.add(sky);
    const sun=new T.DirectionalLight("#ffffff",2.1); sun.position.set(5,11,7); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); Object.assign(sun.shadow.camera,{left:-14,right:14,top:14,bottom:-14,far:40}); sun.shadow.bias=-.0006; sun.shadow.normalBias=.03; S.add(sun);
    const floor=new T.Mesh(new T.PlaneGeometry(200,200),new T.MeshStandardMaterial({color:"#3a444b",roughness:.95})); floor.rotation.x=-Math.PI/2; floor.receiveShadow=true; S.add(floor);
    // H = 잡는 화면에만 보이는 것(격자·카메라 모양·손잡이). 저장한 그림과 영상에는 나오지 않는다.
    const H=new T.Group(); S.add(H); const only=o=>{ o.traverse(x=>x.layers.set(1)); return o; };
    const grid=new T.GridHelper(40,40,"#66747d","#4a555c"); grid.position.y=.004; H.add(only(grid));
    const free=new T.PerspectiveCamera(45,1,.05,200); free.layers.enable(1); free.position.set(...(D.view?D.view.p:[8.5,6.5,12.5]));
    const shot=new T.PerspectiveCamera(40,ratio,.05,200);
    const orb=new T.OrbitControls(free,cv); orb.target.set(...(D.view?D.view.t:[0,.8,2.2])); orb.maxPolarAngle=1.54; orb.minDistance=1; orb.maxDistance=45; orb.addEventListener("change",()=>dirty=true); orb.update();

    const std=c=>new T.MeshStandardMaterial({color:c,roughness:.72});
    const mesh=(g,m,p,x,y,z)=>{ const o=new T.Mesh(g,m); o.position.set(x||0,y||0,z||0); o.castShadow=o.receiveShadow=true; p.add(o); return o; };
    function limb(p,m,len,r,x,y){ const g=new T.CapsuleGeometry(r,Math.max(.01,len-r),5,14); g.translate(0,-len/2,0); return mesh(g,m,p,x,y,0); }
    // 마네킹(키 1.7m 기준으로 만들고 전체를 늘린다). +z가 앞.
    function man(it){
      const g=new T.Group(), m=std(it.c), skin=std("#c99a7c"), hair=std("#23262b"), body=new T.Group(), hip=new T.Group(), J={}; g.add(body); body.add(hip); hip.position.y=.9;
      const pel=mesh(new T.CapsuleGeometry(.13,.1,5,16),m,hip,0,.03); pel.scale.set(1.15,1,.9);
      const chest=new T.Group(); chest.position.y=.12; hip.add(chest);
      const tor=mesh(new T.CylinderGeometry(.19,.145,.42,20),m,chest,0,.2); tor.scale.z=.68; const sh=mesh(new T.SphereGeometry(.19,20,12),m,chest,0,.4); sh.scale.set(1,.36,.68);
      mesh(new T.CylinderGeometry(.052,.058,.12,12),skin,chest,0,.5); const hd=mesh(new T.SphereGeometry(.105,20,16),skin,chest,0,.63); hd.scale.set(.88,1.18,1);
      const hr=mesh(new T.SphereGeometry(.112,20,12,0,Math.PI*2,0,1.75),hair,chest,0,.655,-.018); hr.scale.set(.93,1.05,1); hr.rotation.x=-.35; mesh(new T.ConeGeometry(.02,.05,8),skin,chest,0,.625,.108).rotation.x=Math.PI/2;
      [["L",1],["R",-1]].forEach(([k,s])=>{ const th=limb(hip,m,.42,.078,s*.095,-.02), kn=limb(th,m,.42,.055,0,-.42), ft=mesh(new T.BoxGeometry(.095,.07,.25),m,kn,0,-.425,.06), ua=limb(chest,m,.29,.05,s*.235,.39), fa=limb(ua,m,.26,.041,0,-.29); limb(fa,skin,.13,.036,0,-.26); ua.rotation.z=s*.1; J[k]={th,kn,ua,fa,ft}; });
      g.userData={body,hip,chest,J}; g.scale.setScalar(it.h/1.7); return g;
    }
    // 걸음은 간 거리(m)로 정해져서 어느 시점이든 같은 모습이 나온다
    function poseMan(g,it,walk){
      const {body,hip,chest,J}=g.userData; hip.position.set(0,.9,0); body.rotation.set(0,0,0); body.position.set(0,0,0); chest.rotation.set(0,0,0);
      const set=(k,th,kn,ua,fa)=>{ const j=J[k]; j.th.rotation.x=-th; j.kn.rotation.x=kn; j.ua.rotation.x=-ua; j.fa.rotation.x=-fa; };
      if(it.pose==="sit"){ hip.position.y=.5; set("L",1.5,1.45,.45,.7); set("R",1.5,1.45,.45,.7); return; }
      if(it.pose==="lie"){ set("L",.05,.1,.1,.1); set("R",-.03,.05,.15,.15); body.rotation.x=-Math.PI/2; body.position.set(0,.14,.85); return; }
      if(walk==null){ set("L",0,.03,.02,.12); set("R",0,.03,.02,.12); return; }
      const w=2*Math.PI*walk/(1.25*it.h/1.7); hip.position.y=.885+.018*Math.cos(2*w); chest.rotation.x=.04;
      [["L",0],["R",Math.PI]].forEach(([k,o])=>{ const s=Math.sin(w+o); set(k,.43*s,.1+.6*Math.max(0,Math.cos(w+o)),-.38*s,.35); });
    }
    function build(it){
      if(it.t==="man")return man(it);
      if(it.t==="glb"){ const o=new T.Group(); let g=glbs.get(it.id); if(!g){ glbs.set(it.id,g={}); openGlb(it,g); } if(g.root)o.add(g.root); return o; }
      const g=new T.Group(), m=std(it.c||"#7d8990"), {w,h,d}=it;
      if(it.t==="col")mesh(new T.CylinderGeometry(w/2,w/2,h,28),m,g,0,h/2);
      else if(it.t==="door"){ const f=.14, fr=std("#a9b2b7"); mesh(new T.BoxGeometry(f,h,d),fr,g,-w/2+f/2,h/2); mesh(new T.BoxGeometry(f,h,d),fr,g,w/2-f/2,h/2); mesh(new T.BoxGeometry(w-2*f,f,d),fr,g,0,h-f/2);
        const leaf=new T.Group(); leaf.position.set(-w/2+f,0,d/2); leaf.rotation.y=-1.9; g.add(leaf); mesh(new T.BoxGeometry(w-2*f,h-f,.05),m,leaf,(w-2*f)/2,(h-f)/2); }
      else mesh(new T.BoxGeometry(w,h,d),m,g,0,h/2);
      return g;
    }
    /* ----- 블렌더 세트(.glb) ----- */
    // 파일은 물건마다 한 번만 읽어 두고(되돌리기로 돌아와도 다시 읽지 않게) 화면을 닫을 때 버린다.
    const glbs=new Map(), roof=new T.Plane(new T.Vector3(0,-1,0),1e4);   // roof = 잡는 화면에서만 천장 위를 잘라 안이 보이게 한다
    function openGlb(it,g){
      g.wait=Promise.resolve().then(()=>opt.load(it.mid)).then(buf=>{ if(!buf||new TextDecoder().decode(new Uint8Array(buf,0,4))!=="glTF")throw new Error("이 파일은 열 수 없어요. 블렌더에서 ‘파일 › 내보내기 › glTF 2.0’, 형식 ‘glTF 바이너리(.glb)’로 저장해 주세요.");
        return new Promise((ok,no)=>new T.GLTFLoader().parse(buf,"",ok,no)); }).then(f=>{ if(dead)return; const root=g.root=f.scene; g.lights=[]; g.cams=[];
        root.traverse(o=>{ if(o.isLight){ g.lights.push(o); return; } if(!o.isMesh)return; o.castShadow=o.receiveShadow=true; if(o.isSkinnedMesh)o.frustumCulled=false; [].concat(o.material).forEach(m=>{ if(m.metalness!=null)m.metalness=Math.min(m.metalness,.3); m.clippingPlanes=[roof]; }); });
        // 조명: 블렌더 밝기(와트)는 숫자가 커서, 가장 밝은 것을 기준으로 비율만 살린다
        const d2=new T.Box3().setFromObject(root).getSize(new T.Vector3()).lengthSq(); [[o=>o.isDirectionalLight,2.4],[o=>!o.isDirectionalLight,Math.max(6,Math.min(250,d2*.13))]].forEach(([is,max])=>{ const L=g.lights.filter(is), top=Math.max(0,...L.map(l=>l.intensity)); if(top>0)L.forEach(l=>l.intensity*=max/top); });
        // 동작: 같은 뼈대를 움직이는 동작이 여럿이면 하나만 쓴다
        g.clips=f.animations.filter(c=>c.duration>.05); g.of=c=>new Set(c.tracks.map(t=>t.name)); g.mix=g.clips.length?new T.AnimationMixer(root):null; g.dur=0; choose(it,g);
        const box=new T.Box3().setFromObject(root); g.box=box.isEmpty()?new T.Box3(new T.Vector3(-1,0,-1),new T.Vector3(1,1,1)):box;
        const ray=new T.Raycaster(), c=g.box.getCenter(new T.Vector3()), z=g.box.getSize(new T.Vector3()); g.roof=g.box.max.y>2.6&&[[0,0],[.25,.25],[-.25,.25],[.25,-.25],[-.25,-.25]].filter(([x,y])=>{ ray.set(new T.Vector3(c.x+x*z.x,g.box.max.y+1,c.z+y*z.z),new T.Vector3(0,-1,0)); const h=ray.intersectObject(root,true)[0]; return h&&h.point.y>2.4; }).length>2;
        const cams=[]; root.traverse(o=>{ if(o.isPerspectiveCamera)cams.push(o); });
        cams.forEach((o,i)=>{ const n=g.mix?Math.ceil(Math.min(30,g.dur)*24):0, S=[]; for(let j=0;j<=n;j++){ run(g,j/24); root.updateMatrixWorld(true); const p=new T.Vector3(), q=new T.Quaternion(), e=new T.Vector3(); root.matrixWorld.clone().invert().multiply(o.matrixWorld).decompose(p,q,e); S.push({p,q}); }
          g.cams.push({name:o.name||o.parent&&o.parent.name||"카메라 "+(i+1),mm:18/(Math.tan(o.fov*Math.PI/360)*(o.aspect===1?ratio:o.aspect)),S}); });
        g.ok=true; const o=objs.get(it.id); if(o)o.add(root); dirty=true; if(!playing&&!drag)panel(); return g;
      }).catch(e=>{ console.warn("[3D] 블렌더 파일",e); const m=String(e&&e.message||""); g.err=/DRACO|KTX2|Meshopt/i.test(m)?"압축된 파일이에요. 블렌더에서 내보낼 때 ‘압축(Compression)’을 끄고 다시 저장해 주세요.":/[가-힣]/.test(m)?m:"블렌더 파일을 열지 못했어요."; if(!dead)panel(); });
    }
    function choose(it,g){
      if(!g.mix)return; g.mix.stopAllAction(); const list=g.clips.slice(), used=new Set(), on=[]; if(list[it.clip])list.unshift(list.splice(it.clip,1)[0]);
      list.forEach(c=>{ const t=[...g.of(c)]; if(t.some(n=>used.has(n)))return; t.forEach(n=>used.add(n)); on.push(c); });
      g.acts=on.map(c=>{ const a=g.mix.clipAction(c); a.setLoop(T.LoopOnce,1); a.clampWhenFinished=true; a.play(); return a; }); g.many=on.length<g.clips.length; g.dur=Math.max(...on.map(c=>c.duration)); g.pick=it.clip;
    }
    // 파일 속 애니메이션을 s초의 모습으로
    function run(g,s){ if(!g.mix)return; g.acts.forEach(a=>{ a.enabled=true; a.paused=false; a.time=Math.min(s,a.getClip().duration); }); g.mix.update(0); }
    const glbOf=it=>{ const g=it&&glbs.get(it.id); return g&&g.ok?g:null; };

    const objs=new Map(), shape=it=>[it.t,it.c,it.h,it.w,it.d,it.mid].join();
    function drop(g){ const f=glbs.get(g.userData.id); if(f&&f.root&&f.root.parent===g)g.remove(f.root); g.parent&&g.parent.remove(g); g.traverse(o=>{ if(o.geometry)o.geometry.dispose(); if(o.material)o.material.dispose(); }); }
    function syncObjs(){
      D.items.forEach(it=>{ let o=objs.get(it.id); if(!o||o.userData.sig!==shape(it)){ if(o)drop(o); o=build(it); o.userData.sig=shape(it); o.userData.id=it.id; S.add(o); objs.set(it.id,o); } });
      objs.forEach((o,id)=>{ if(!D.items.some(i=>i.id===id)){ drop(o); objs.delete(id); } });
      const G=D.items.map(it=>[it,glbOf(it)]).filter(x=>x[1]), lit=G.some(([it,g])=>it.lit&&g.lights.length); sky.intensity=lit?.6:1.7; sun.visible=!lit;
      G.forEach(([it,g])=>{ g.root.scale.setScalar(it.s||1); if(g.pick!==it.clip)choose(it,g); g.lights.forEach(l=>{ l.visible=!!it.lit; }); });
      floor.visible=!G.some(([it,g])=>g.box.min.y*(it.s||1)+(it.y||0)<-.1); floor.position.y=G.length?-.02:0; grid.visible=!G.length; const far=Math.max(25,...G.map(([it,g])=>g.box.getSize(new T.Vector3()).length()*(it.s||1)*1.2)); S.fog.near=far; S.fog.far=far*2.8;
    }
    // 카메라 모양·보는 곳·고른 것 표시
    const camG=new T.Group(), dark=new T.MeshStandardMaterial({color:"#f0f0f0",roughness:.5}); const cb=mesh(new T.BoxGeometry(.26,.26,.42),dark,camG,0,0,-.12), cl=mesh(new T.CylinderGeometry(.09,.12,.18,16),new T.MeshStandardMaterial({color:"#2a2a2a"}),camG,0,0,.16); cl.rotation.x=Math.PI/2; const hit=mesh(new T.SphereGeometry(.42,8,8),new T.MeshBasicMaterial({visible:false}),camG); [cb,cl].forEach(o=>o.castShadow=false); H.add(only(camG));
    const line=(c,dash)=>{ const l=new T[dash?"Line":"LineSegments"](new T.BufferGeometry(),dash?new T.LineDashedMaterial({color:c,dashSize:.16,gapSize:.11}):new T.LineBasicMaterial({color:c})); l.frustumCulled=false; H.add(only(l)); return l; };
    const put=(l,a)=>{ l.geometry.setAttribute("position",new T.Float32BufferAttribute(a,3)); l.geometry.attributes.position.needsUpdate=true; if(l.computeLineDistances&&l.material.isLineDashedMaterial)l.computeLineDistances(); };
    const frus=line("#e8e8e8"), aim=line("#e8e8e8",true), camPath=line("#c96236",true), paths=new Map();
    const tgt=new T.Group(); mesh(new T.SphereGeometry(.09,16,12),new T.MeshBasicMaterial({color:"#c96236"}),tgt).castShadow=false; mesh(new T.SphereGeometry(.26,8,8),new T.MeshBasicMaterial({visible:false}),tgt); H.add(only(tgt));
    const ring=new T.Group(); const rm=mesh(new T.RingGeometry(.96,1,64),new T.MeshBasicMaterial({color:"#f0f0f0",side:T.DoubleSide}),ring); rm.rotation.x=-Math.PI/2; rm.castShadow=false; const knob=new T.Group(); ring.add(knob); mesh(new T.SphereGeometry(.12,16,12),new T.MeshBasicMaterial({color:"#c96236"}),knob).castShadow=false; mesh(new T.SphereGeometry(.28,8,8),new T.MeshBasicMaterial({visible:false}),knob); H.add(only(ring));

    /* ----- 시간에 따른 자리 ----- */
    const hyp=(a,b)=>Math.hypot(b[1]-a[1],b[2]-a[2]), len=it=>it.k.slice(1).reduce((s,q,i)=>s+hyp(it.k[i],q),0);
    const auto=it=>it.t==="man"&&!it.rs&&len(it)>=.3;   // 방향을 직접 돌리지 않은 인물은 가는 쪽을 본다
    const legs=it=>it.k.slice(1).map((q,i)=>({a:it.k[i],b:q})).filter(l=>hyp(l.a,l.b)>.05);
    function head(it,k){
      const L=legs(it), dir=l=>Math.atan2(l.b[1]-l.a[1],l.b[2]-l.a[2]); let r=dir(L[0]);
      for(let i=1;i<L.length;i++){ const p=L[i-1], q=L[i], w=Math.min(.06,(p.b[0]-p.a[0])/2,(q.b[0]-q.a[0])/2), x=(k-p.b[0]+w)/(q.a[0]-p.b[0]+2*w); if(x<=0)break; const e=Math.min(1,x); r=turn(r,dir(q),e*e*(3-2*e)); } return r;
    }
    function at(it,k){ const K=it.k, n=K.length; let i=0; while(i<n-1&&k>K[i+1][0])i++; const a=K[i], b=K[Math.min(n-1,i+1)], x=b===a?0:Math.max(0,Math.min(1,(k-a[0])/(b[0]-a[0]))); return [mix(a[1],b[1],x),mix(a[2],b[2],x),auto(it)?head(it,k):turn(a[3],b[3],x)]; }
    // 지금까지 걸은 거리. 서 있는 동안은 null
    function walked(it,k){ if(len(it)<=.15)return null; let s=0, on=false; it.k.slice(1).forEach((q,i)=>{ const p=it.k[i], h=hyp(p,q); if(k>=p[0])s+=h*Math.min(1,(k-p[0])/(q[0]-p[0])); if(h>.05&&k>=p[0]&&k<=q[0])on=true; }); return on?s:null; }
    function endCam(){ const c=D.cam, a=c.k[0], P=new T.Vector3(...a.p), G=new T.Vector3(...a.t), f=G.clone().sub(P), L=f.length(); f.y=0; const flat=f.lengthSq()>1e-6?f.normalize():new T.Vector3(0,0,-1), r=new T.Vector3(-flat.z,0,flat.x), full=G.clone().sub(P).normalize();
      const go=v=>({p:P.clone().add(v).toArray(),t:G.clone().add(v).toArray()});
      switch(c.move){ case "in": return {p:P.clone().addScaledVector(full,L*.45).toArray(),t:a.t}; case "out": return {p:P.clone().addScaledVector(flat,-Math.max(1.5,L*.6)).toArray(),t:a.t};
        case "left": return go(r.multiplyScalar(-Math.max(1.2,L*.4))); case "right": return go(r.multiplyScalar(Math.max(1.2,L*.4))); case "up": return {p:[a.p[0],a.p[1]+Math.max(1.2,L*.4),a.p[2]],t:a.t};
        case "orbit": { const v=P.clone().sub(G).applyAxisAngle(new T.Vector3(0,1,0),Math.PI/3); return {p:G.clone().add(v).toArray(),t:a.t}; } } return a; }
    // 카메라 키 목록. 정해진 움직임(다가가기 등)은 처음과 끝 두 개로 본다.
    function camKeys(){ const c=D.cam; if(c.move==="custom")return c.k; if(c.move==="still"||c.move==="file")return [c.k[0]]; const e=endCam(); return [c.k[0],{u:1,p:e.p,t:e.t}]; }
    const camSrc=()=>{ const c=D.cam, it=c.move==="file"&&c.src&&D.items.find(i=>i.id===c.src.id), g=glbOf(it); return g&&g.cams[c.src.i]?{it,g,cam:g.cams[c.src.i]}:null; };
    function fileCam(f,k){ const S=f.cam.S, x=Math.min(S.length-1,k*D.dur*24), i=Math.floor(x), a=S[i], b=S[Math.min(S.length-1,i+1)], o=at(f.it,k), r=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),o[2]);
      const p=a.p.clone().lerp(b.p,x-i).multiplyScalar(f.it.s||1).applyQuaternion(r).add(new T.Vector3(o[0],f.it.y||0,o[1])), q=r.multiply(a.q.clone().slerp(b.q,x-i)); return {p:p.toArray(),t:new T.Vector3(0,0,-4).applyQuaternion(q).add(p).toArray(),q}; }
    function camAt(k){ const f=camSrc(); if(f)return fileCam(f,k); return camOn(camKeys(),k,D.cam.move==="orbit"||D.cam.arc); }
    function camOn(K,k,arc){ const us=K.map(q=>q.u), l=n=>[0,1,2].map(i=>curve(us,K.map(q=>q[n][i]),k)), t=l("t"); let p=l("p"); if(K.length===1)return {p,t};
      if(arc){ let w=0; const A=K.map(q=>[q.p[0]-q.t[0],q.p[2]-q.t[2]]), an=A.map((v,i)=>{ const q=Math.atan2(v[0],v[1]); return w=i?turn(w,q,1):q; }), r=curve(us,A.map(v=>Math.hypot(...v)),k), q=curve(us,an,k); p=[t[0]+r*Math.sin(q),p[1],t[2]+r*Math.cos(q)]; }
      return {p,t}; }
    function place(k){
      D.items.forEach(it=>{ const o=objs.get(it.id), p=at(it,k); o.position.set(p[0],it.y||0,p[1]); o.rotation.y=p[2]; if(it.t==="man")poseMan(o,it,it.pose==="stand"?walked(it,k):null); else if(glbOf(it))run(glbOf(it),k*D.dur); });
      const c=camAt(k); shot.position.set(...c.p); shot.fov=2*Math.atan(36/ratio/2/D.cam.mm)*180/Math.PI; shot.aspect=ratio; shot.updateProjectionMatrix(); if(c.q)shot.quaternion.copy(c.q); else { shot.lookAt(...c.t); if(D.cam.r)shot.rotateZ(D.cam.r); } shot.updateMatrixWorld(); return c;
    }
    function helpers(c){
      camG.position.set(...c.p); camG.lookAt(...c.t); tgt.position.set(...c.t); tgt.visible=sel==="cam"; dark.color.set(sel==="cam"?"#c96236":"#f0f0f0");
      const h=Math.tan(shot.fov*Math.PI/360)*1.5, w=h*ratio, q=[[-w,h],[w,h],[w,-h],[-w,-h]].map(([x,y])=>new T.Vector3(x,y,-1.5).applyMatrix4(shot.matrixWorld)), o=c.p; put(frus,[].concat(...q.map((v,i)=>[...o,...v.toArray(),...v.toArray(),...q[(i+1)%4].toArray()])));
      aim.visible=sel==="cam"; put(aim,[...c.p,...c.t]); const cp=[]; if(D.cam.move!=="still")for(let i=0;i<=24;i++)cp.push(...camAt(i/24).p); camPath.visible=cp.length>0; if(cp.length)put(camPath,cp);
      paths.forEach((l,id)=>{ if(!D.items.some(i=>i.id===id&&i.k.length>1)){ drop(l); paths.delete(id); } });
      D.items.forEach(it=>{ if(it.k.length<2)return; let l=paths.get(it.id); if(!l)paths.set(it.id,l=line(it.t==="man"?it.c:"#f0f0f0",true)); put(l,[].concat(...it.k.map(q=>[q[1],.03,q[2]]))); });
      const it=cur(); ring.visible=!!it&&!playing&&(it.t!=="glb"||!!it.free); if(it){ const p=at(it,u), r=it.t==="man"?.62:it.t==="glb"?1.6:Math.max(.6,Math.hypot(it.w,it.t==="col"?0:it.d)/2+.25); ring.position.set(p[0],.02,p[1]); ring.rotation.y=p[2]; ring.children[0].scale.setScalar(r); knob.position.set(0,.06,r); }
    }
    const cur=()=>D.items.find(i=>i.id===sel)||null;

    /* ----- 그리기 ----- */
    let W=0,Ht=0, box={x:0,y:0,w:0,h:0}, bigBox={x:0,y:0,w:0,h:0};
    function size(){ const w=stage.clientWidth, h=stage.clientHeight; if(!w||!h)return; W=w; Ht=h; R.setSize(w,h,false); free.aspect=w/h; free.updateProjectionMatrix();
      if(opt.simple){ const bw=Math.min(w,h*ratio), bh=bw/ratio; bigBox={x:(w-bw)/2,y:(h-bh)/2,w:bw,h:bh}; dirty=true; return; }
      // 왼쪽 위에 스토리보드, 그 아래 컷 설명, 그 아래 카메라 화면. 무대가 낮으면 둘 다 보이게 줄인다. 카메라 화면을 크게 볼 때는 둘을 맨 위에 나란히 둔다.
      const X=14, on=big==="shot", top=on?58:$(".pv-add").offsetHeight+48, end=h-$(".pv-tip").offsetHeight-20, room=end-top-(bd?36:0), wide=on?(w-X*3)/2:w-X*2, lo=Math.min(110,wide*.4), put=(e,x,y,a,b)=>Object.assign(e.style,{left:x+"px",top:y+"px",width:a+"px",height:b+"px"}), grip=(k,b)=>{ const e=$('[data-rs="'+k+'"]'); if(e)Object.assign(e.style,{left:b.x+b.w-9+"px",top:b.y+b.h-9+"px"}); };
      const tall=v=>Math.max(lo,Math.min(v,wide))/ratio, a0=bd?tall(view.bd):0, b0=tall(view.in), tx=bd&&bd.querySelector(".pv-tx"), th=(()=>{ if(!tx)return 0; tx.hidden=on||!tx.firstChild; if(tx.hidden)return 0; tx.style.width=a0*ratio+"px"; const h=tx.offsetHeight+6; if(room-h<150){ tx.hidden=true; return 0; } return h; })(), fit=on?Math.min(1,h*.22/Math.max(a0,b0)):Math.min(1,(room-th)/(a0+b0)), bh0=a0*fit, ih=b0*fit, iw=ih*ratio, side0=on&&bd;
      box={x:X+(side0?bh0*ratio+X:0),y:top+(bd&&!on?bh0+th+36:0),w:iw,h:ih}; put(inset,box.x,box.y,iw,ih); grip("in",box);
      if(bd){ const b={x:X,y:top,w:bh0*ratio,h:bh0}; put(bd,b.x,b.y,b.w,b.h); grip("bd",b); tx.style.width=b.w+"px"; }
      if(mt){ const x=box.x+iw+10; mt.style.left=x+"px"; mt.style.top=box.y+"px"; mt.hidden=on&&x+mt.offsetWidth>w-X; }
      const y0=on?top+Math.max(bh0,ih)+12:0, hh=Math.max(40,(on?end:h)-y0);
      const bw=Math.min(w,hh*ratio), bh=bw/ratio; bigBox={x:(w-bw)/2,y:y0+(hh-bh)/2,w:bw,h:bh}; Object.assign(mask.style,{left:bigBox.x+"px",top:bigBox.y+"px",width:bw+"px",height:bh+"px"}); dirty=true; }
    function pass(cam,b){ R.setViewport(b.x,Ht-b.y-b.h,b.w,b.h); R.setScissor(b.x,Ht-b.y-b.h,b.w,b.h); R.setScissorTest(true); roof.constant=cam===free&&D.items.some(it=>{ const g=glbOf(it); return g&&g.roof&&!it.top; })?2.4:1e4; R.clear(); R.render(S,cam); }
    function draw(){
      if(!W)size(); if(!W)return; syncObjs(); const c=place(u); helpers(c); const all={x:0,y:0,w:W,h:Ht};
      R.setClearColor("#0a0a0a",1); R.setScissorTest(false); R.setViewport(0,0,W,Ht); R.clear();
      if(big==="free"){ pass(free,all); pass(shot,box); } else if(opt.simple)pass(shot,bigBox); else { pass(shot,bigBox); const a=free.aspect; free.aspect=box.w/box.h; free.updateProjectionMatrix(); pass(free,box); free.aspect=a; free.updateProjectionMatrix(); }
      drawLabels(c); head0();
    }
    function drawLabels(c){
      const under=q=>{ const x=(q.x+1)/2*W, y=(1-q.y)/2*Ht; return x>box.x&&x<box.x+box.w&&y>box.y-26&&y<box.y+box.h+22; }, L=[]; if(big==="free"){ const add=(v,t,on)=>{ const q=v.project(free); if(q.z<1&&Math.abs(q.x)<1&&Math.abs(q.y)<1&&!under(q))L.push('<span class="'+(on?"on":"")+'" style="left:'+(q.x+1)/2*W+'px;top:'+(1-q.y)/2*Ht+'px">'+esc(t)+'</span>'); };
        D.items.forEach(it=>{ if(it.t!=="man")return; const p=at(it,u); add(new T.Vector3(p[0],it.pose==="stand"?it.h+.16:it.pose==="sit"?it.h*.8:.5,p[1]),it.name||"인물",sel===it.id); }); add(new T.Vector3(c.p[0],c.p[1]+.34,c.p[2]),"카메라",sel==="cam"); if(sel==="cam")add(new T.Vector3(c.t[0],c.t[1]+.16,c.t[2]),"보는 곳",false); }
      if(big==="free"&&sel==="cam"&&!playing&&camKeys().length>1){ const seen=[]; camKeys().forEach(q=>{ const v=new T.Vector3(...q.p).project(free); if(v.z<1&&Math.abs(v.x)<1&&Math.abs(v.y)<1&&!under(v))L.push('<b class="'+(near(q.u,u,D.dur)?"on":"")+'" style="left:'+(v.x+1)/2*W+'px;top:'+(1-v.y)/2*Ht+'px">'+(seen.some(m=>Math.hypot(m[0]-v.x*W/2,(m[1]-v.y*Ht/2)*1.6)<48)?'':(seen.push([v.x*W/2,v.y*Ht/2]),'<em>'+sec(q.u)+'</em>'))+'</b>'); }); }
      labels.innerHTML=L.join("");
    }
    let last=0; function loop(t){ if(dead)return; raf=requestAnimationFrame(loop); if(busy)return; const dt=Math.min(.1,(t-last)/1000); last=t; if(playing){ u+=dt/D.dur; if(u>=1){ u=1; playing=false; bar(); } dirty=true; } if(dirty){ dirty=false; draw(); } }

    /* ----- 옆 칸과 단추 ----- */
    const chips=(name,list,v)=>'<div class="pv-chips">'+list.map(([k,l])=>'<button data-set="'+name+'" data-v="'+k+'" class="'+(String(k)===String(v)?"on":"")+'">'+l+'</button>').join("")+'</div>';
    const range=(name,l,v,a,b,s,unit)=>'<label class="pv-r"><span>'+l+'</span><input type="range" data-r="'+name+'" min="'+a+'" max="'+b+'" step="'+s+'" value="'+v+'"><b>'+(+v).toFixed(s<1?1:0)+unit+'</b></label>';
    const deg=r=>Math.round(((r*180/Math.PI)%360+540)%360-180);
    function glbPanel(it){
      const g=glbs.get(it.id)||{}; let h='<label class="pv-n"><span>이름</span><input data-name="1" value="'+esc(it.name||"")+'"></label>'; if(g.err)return h+'<div class="s">'+esc(g.err)+'</div>'; if(!g.ok)return h+'<div class="s">파일을 여는 중…</div>';
      const n=Math.max(1,Math.min(30,Math.ceil(g.dur-.05))); if(g.dur)h+='<div class="s">움직임 '+g.dur.toFixed(1)+'초</div>'+(n!==D.dur?'<button class="pv-b" data-fit="'+n+'">컷 길이를 '+n+'초로</button>':'');
      if(g.many)h+='<div class="k">동작</div>'+chips("clip",g.clips.map((c,i)=>[i,esc(c.name||"동작 "+(i+1))]),it.clip||0);
      if(g.lights.length)h+='<div class="k">조명</div>'+chips("lit",[[0,"밝게"],[1,"블렌더 조명"]],it.lit?1:0);
      if(g.roof)h+='<div class="k">천장 (잡는 화면에서만)</div>'+chips("top",[[0,"가리기"],[1,"보이기"]],it.top?1:0);
      return h+'<div class="k">자리</div>'+chips("free",[[0,"고정"],[1,"옮기기"]],it.free?1:0)+(it.free?range("s","크기",it.s||1,.1,5,.1,"배")+range("y","높이",it.y||0,-3,3,.1,"m"):''); }
    function panel(){
      const it=cur(); if(!it&&sel!=="cam")sel="cam"; let h='<div class="pv-list"><button data-sel="cam" class="'+(sel==="cam"?"on":"")+'">카메라</button>'+D.items.map(i=>'<button data-sel="'+i.id+'" class="'+(sel===i.id?"on":"")+'">'+(i.t==="man"?'<i style="background:'+i.c+'"></i>':'')+esc(i.name||KIND[i.t]||"세트")+'</button>').join("")+'</div>';
      if(!it){ const c=D.cam, y=camAt(u).p[1], own=[].concat(...D.items.map(i=>(glbOf(i)||{cams:[]}).cams.map((k,j)=>[i.id+":"+j,k.name]))), at0=c.move==="file"&&c.src?c.src.id+":"+c.src.i:""; h+='<div class="k">움직임</div>'+chips("move",MOVE,c.move)+(own.length?'<div class="k">블렌더 카메라</div>'+chips("src",own.map(([k,n])=>[k,esc(n)]),at0):'')+'<div class="s">'+(c.move==="file"?"블렌더에서 만든 움직임 그대로예요. 직접 옮기면 ◆로 바뀌어요.":"원하는 시점에서 카메라를 옮기면 거기에 ◆가 생겨요.")+'</div>'+'<div class="k">렌즈</div>'+chips("mm",(LENS.some(q=>q[0]===c.mm)?[]:[[c.mm,(c.move==="file"?"블렌더 ":"")+Math.round(c.mm)+"mm"]]).concat(LENS.map(([m,l])=>[m,l+" "+m+"mm"])),c.mm)+range("cy","높이",y,.1,8,.1,"m"); }
      else { const p=at(it,u); if(it.t==="man")h+='<label class="pv-n"><span>이름</span><input data-name="1" value="'+esc(it.name||"")+'"></label><div class="k">자세</div>'+chips("pose",POSE,it.pose)+range("h","키",it.h,.8,2.2,.1,"m"); else if(it.t==="glb")h+=glbPanel(it); else h+=range("w",it.t==="col"?"굵기":"너비",it.w,.1,12,.1,"m")+(it.t==="col"?"":range("d","깊이",it.d,.1,12,.1,"m"))+range("h","높이",it.h,.1,6,.1,"m")+(it.t==="box"?range("y","띄우기",it.y||0,0,4,.1,"m"):"");
        if(it.t!=="glb"||it.free)h+=range("rot","방향",deg(p[2]),-180,180,1,"°")+(it.k.length>1?'<button class="pv-b" data-stop="1">움직임 없애기</button>':'<div class="s">움직이게 하려면 아래에서 '+(it.t==="man"?'시점을 고르고':'시점을 맨 끝에 두고')+' 옮겨 주세요.</div>'); const O=it.t==="man"?D.items.filter(i=>i.t==="man"&&i!==it):[]; if(O.length)h+='<div class="k">자리 바꾸기</div><div class="pv-chips">'+O.map(i=>'<button data-swap="'+i.id+'"><i style="background:'+i.c+'"></i>'+esc(i.name||"인물")+'</button>').join("")+'</div>'; h+='<button class="pv-b" data-del="1">지우기</button>'; }
      side.innerHTML=h; bar();
    }
    function bar(){ tl(); $(".pv-play").textContent=playing?"❚❚":"▶"; $(".pv-dur input").value=D.dur; $('[data-u="undo"]').disabled=!undo.length; inset.querySelector("span").textContent=big==="free"?"카메라 화면":"무대"; mask.hidden=big==="free"; orb.enabled=big==="free";
      $(".pv-tip").textContent=big==="free"?"끌어서 옮기기 · 주황 점으로 방향 돌리기 · 빈 곳을 끌면 둘러보기 · 휠은 확대":"끌면 카메라가 돌아가요 · 휠은 앞뒤로 · Shift+끌기는 옆으로"; root.classList.toggle("shot",big==="shot"); }
    /* ----- 타임라인: 카메라와 움직이는 것마다 한 줄, 키는 ◆ ----- */
    const sec=k=>(k*D.dur).toFixed(1).replace(/\.0$/,"")+"초", pct=k=>(k*100).toFixed(3)+"%";
    const keysOf=id=>id==="cam"?camKeys().map(q=>q.u):((D.items.find(i=>i.id===id)||{k:[]}).k).map(q=>q[0]);
    let rows=[], tlSig="";
    function tl(){
      const g=i=>{ const x=glbOf(i); return x&&x.dur?Math.min(1,x.dur/D.dur):0; }; if(!drag||drag.k==="key")rows=["cam"].concat(D.items.filter(i=>i.k.length>1||g(i)).map(i=>i.id));   // 끄는 중에 줄이 늘면 무대 크기가 바뀌어 손이 어긋난다
      const ks=keysOf(sel), j=ks.findIndex(k=>near(k,u,D.dur)), b=$("[data-kdel]"); b.hidden=playing||ks.length<2||j<0;
      const sig=JSON.stringify([D.dur,sel,j,rows.map(id=>[id,keysOf(id)]),D.items.map(i=>[i.name,i.c,g(i)]),D.cam.move]); if(sig===tlSig)return; tlSig=sig;
      $(".pv-hint").textContent=rows.some(id=>keysOf(id).length>1)?"◆를 끌면 시점이 바뀌어요":"";
      const st=D.dur<=10?1:D.dur<=20?2:5, mi=D.dur<=6?.1:D.dur<=12?.5:1; let t=""; for(let s=0;s<=D.dur;s+=st)t+='<b style="left:'+pct(s/D.dur)+'">'+s+'초</b>'; for(let i=0;i*mi<=D.dur+1e-6;i++)t+='<i style="left:'+pct(i*mi/D.dur)+'"></i>'; $(".pv-rul .pv-tr").innerHTML=t;
      $(".pv-rows").innerHTML=rows.map(id=>{ const it=D.items.find(i=>i.id===id), k=keysOf(id), n=it?it.name||KIND[it.t]||"세트":"카메라", f=it?g(it):(q=>q&&q.g.dur?Math.min(1,q.g.dur/D.dur):0)(camSrc());
        return '<div class="pv-row'+(sel===id?" on":"")+'" data-row="'+id+'"><button data-sel="'+id+'">'+(it&&it.t==="man"?'<i style="background:'+it.c+'"></i>':'')+esc(n)+'</button><div class="pv-tr">'+(f?'<u style="width:'+pct(f)+'"></u>':'')+(k.length>1?'<s style="left:'+pct(k[0])+';width:'+pct(k[k.length-1]-k[0])+'"></s>':'')+
          (k.length>1||!it&&!f?k.map((q,i)=>'<button class="pv-k'+(sel===id&&i===j?" on":"")+'" data-k="'+i+'" style="left:'+pct(q)+'" aria-label="'+esc(n)+' '+sec(q)+'" title="'+sec(q)+'"></button>').join(""):'')+'</div></div>'; }).join("");
    }
    function head0(){ $(".pv-ph").style.left=pct(u); $(".pv-now").textContent=(u*D.dur).toFixed(1)+"초"; const r=$(".pv-rul"); r.setAttribute("aria-valuemax",D.dur); r.setAttribute("aria-valuenow",(u*D.dur).toFixed(1)); }
    // 키의 시점 바꾸기. 이웃 키를 넘어가지 않는다.
    function moveKey(id,i,k){ if(id==="cam"&&D.cam.move!=="custom")own(); const K=id==="cam"?D.cam.k:D.items.find(q=>q.id===id).k, f=id==="cam"?"u":0, g=.1/D.dur; K[i][f]=u=Math.max(i?K[i-1][f]+g:0,Math.min(i<K.length-1?K[i+1][f]-g:1,k)); dirty=true; }
    function delKey(){
      const i=keysOf(sel).findIndex(k=>near(k,u,D.dur)), it=cur(); if(i<0||keysOf(sel).length<2)return; onKeyMark=false;
      if(it){ it.k.splice(i,1); if(it.k.length===1)it.k[0][0]=0; } else { const c=D.cam; if(c.move!=="custom")own(); c.k.splice(i,1); if(c.k.length===1){ c.k[0].u=0; c.move="still"; delete c.arc; } }
      save(); panel(); dirty=true; }
    const tlBox=$(".pv-tl"), tlAt=e=>{ const r=$(".pv-rul .pv-tr").getBoundingClientRect(); return {k:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),w:r.width}; }, tick=k=>Math.min(1,Math.round(k*D.dur*10)/10/D.dur);
    tlBox.addEventListener("pointerdown",e=>{ if(busy||e.button||e.target.closest("[data-sel]"))return; const row=e.target.closest("[data-row]"), b=e.target.closest(".pv-k"); playing=false; onKeyMark=!!b; if(row)sel=row.dataset.row;
      if(b){ const i=+b.dataset.k; u=keysOf(sel)[i]; drag={k:"key",id:sel,i,x:e.clientX}; } else { drag={k:"scrub"}; scrub(e); } tlBox.setPointerCapture(e.pointerId); if(!b)$(".pv-rul").focus({preventScroll:true}); else if(document.activeElement)document.activeElement.blur(); e.preventDefault(); dirty=true; panel(); });
    function scrub(e){ const {k,w}=tlAt(e), n=keysOf(sel).find(q=>Math.abs(q-k)*w<7); u=n!=null?n:tick(k); dirty=true; }
    tlBox.addEventListener("pointermove",e=>{ if(!drag)return; if(drag.k==="scrub")scrub(e); else if(drag.k==="key"){ if(!drag.mv&&Math.abs(e.clientX-drag.x)<4)return; drag.mv=true; moveKey(drag.id,drag.i,tick(tlAt(e).k)); } bar(); });
    const tlUp=()=>{ if(!drag)return; const m=drag.mv; drag=null; if(m)save(); panel(); }; tlBox.addEventListener("pointerup",tlUp); tlBox.addEventListener("pointercancel",tlUp);
    $(".pv-rul").addEventListener("keydown",e=>{ const s={ArrowLeft:-.1,ArrowRight:.1,ArrowDown:-1,ArrowUp:1}[e.key]; if(s)u=Math.max(0,tick(u+s/D.dur)); else if(e.key==="Home")u=0; else if(e.key==="End")u=1; else return; e.preventDefault(); playing=false; dirty=true; panel(); });

    let last0=copy(D); function save(){ const s=JSON.stringify(D); if(s===JSON.stringify(last0))return; undo.push(last0); if(undo.length>80)undo.shift(); redo=[]; last0=copy(D); opt.onChange&&opt.onChange(pack(D)); bar(); }
    function back(from,to){ if(!from.length)return; to.push(copy(D)); D=from.pop(); last0=copy(D); if(sel!=="cam"&&!cur())sel="cam"; opt.onChange&&opt.onChange(pack(D)); panel(); dirty=true; }
    // 지금 시점의 키를 고친다. 그 시점에 키가 없으면 새로 만든다.
    function hold(){ if(!playing)return; playing=false; u=tick(u); dirty=true; bar(); }
    function key(it){ const K=it.k; if(K.length===1&&(near(K[0][0],u,D.dur)||it.t!=="man"&&u<1))return K[0]; let q=K.find(q=>near(q[0],u,D.dur)); if(!q){ q=[u,...at(it,u)]; K.push(q); K.sort((a,b)=>a[0]-b[0]); } return q; }
    // 정해진 움직임이나 블렌더 카메라를 고칠 수 있는 키로 바꾼다
    function own(){ const c=D.cam; if(c.move==="file")c.k=thin(); else { c.arc=c.move==="orbit"; c.k=copy(camKeys()); } delete c.src; c.move="custom"; }
    // 블렌더 카메라 길을 비슷하게 지나는 가장 적은 키로 줄인다
    function thin(){ const N=Math.max(2,Math.round(D.dur*12)), P=[]; for(let i=0;i<=N;i++){ const c=camAt(i/N); P.push({u:i/N,p:c.p,t:c.t}); } const d=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i])), K=[P[0],P[N]];
      if(P.every(q=>d(q.p,P[0].p)<.02&&d(q.t,P[0].t)<.05))return [copy(P[0])];
      while(K.length<14){ let w=0, z=null; P.forEach(q=>{ if(K.includes(q))return; const c=camOn(K,q.u), e=d(c.p,q.p)+d(c.t,q.t)*.4; if(e>w){ w=e; z=q; } }); if(w<.25)break; K.push(z); K.sort((a,b)=>a.u-b.u); } return copy(K); }
    function camKey(){ const c=D.cam; if(c.move!=="custom"){ if(c.move!=="file"&&near(u,0,D.dur))return c.k[0]; own(); }
      let q=c.k.find(q=>near(q.u,u,D.dur)); if(!q){ const v=camAt(u); q={u,p:v.p.slice(),t:v.t.slice()}; c.k.push(q); c.k.sort((a,b)=>a.u-b.u); } return q; }
    function face(it,r){ if(auto(it))it.k.forEach(q=>{ q[3]=head(it,q[0]); }); if(it.t==="man")it.rs=1; key(it)[3]=r; }   // 방향 직접 돌리기
    async function addGlb(){ if(!opt.pick)return; const f=await opt.pick(); if(!f||dead)return; hold(); const it={id:nid(),t:"glb",mid:f.mid,name:String(f.name||"세트").replace(/\.glb$/i,""),s:1,k:[[0,0,0,0]]}, g={}; glbs.set(it.id,g); openGlb(it,g); D.items.push(it); sel=it.id; u=0; dirty=true; panel(); await g.wait; if(dead)return;
      if(!g.ok){ D.items=D.items.filter(i=>i!==it); sel="cam"; panel(); dirty=true; opt.say&&opt.say(g.err,true); return; }
      const c=g.box.getCenter(new T.Vector3()), z=Math.min(30,Math.max(4,g.box.getSize(new T.Vector3()).length()*.62)); orb.target.set(c.x,Math.min(1,c.y),c.z); free.position.set(c.x+z*.55,Math.min(1,c.y)+z*.7,c.z+z*.75); orb.update();
      const mv=g.cams.findIndex(k=>k.S.some(q=>q.p.distanceTo(k.S[0].p)>.05||q.q.angleTo(k.S[0].q)>.02)); if(g.cams.length&&D.cam.move==="still")useCam(it.id+":"+Math.max(0,mv));   // 파일에 움직이는 카메라가 있으면 그것부터 쓴다
      save(); panel(); dirty=true; }
    function useCam(v){ const [id,i]=v.split(":"), g=glbOf(D.items.find(q=>q.id===id)); if(!g)return; const c=D.cam; c.move="file"; c.src={id,i:+i}; delete c.arc; c.mm=Math.round(g.cams[i].mm*10)/10; const f=camAt(0); c.k=[{u:0,p:f.p,t:f.t}]; u=0; playing=!!g.dur; }
    function add(t){ if(t==="glb"){ addGlb(); return; } playing=false; u=0; const f=orb.target, n=D.items.filter(i=>i.t==="man").length, it={id:nid(),t,k:[[0,Math.round(f.x*2)/2+(D.items.length%3-1)*.8,Math.round(f.z*2)/2,0]]};
      if(t==="man")Object.assign(it,{name:"인물 "+(n+1),c:COL.find(c=>!D.items.some(i=>i.c===c))||COL[n%COL.length],h:1.7,pose:"stand"}); else Object.assign(it,{wall:{w:5,h:3,d:.2},door:{w:1.2,h:2.2,d:.2},box:{w:1,h:.8,d:1},col:{w:.5,h:3}}[t]); if(t==="wall")it.k[0][2]-=2;
      D.items.push(it); sel=it.id; save(); panel(); dirty=true; }
    function del(){ if(!cur())return; if(D.cam.src&&D.cam.src.id===sel)own(); D.items=D.items.filter(i=>i.id!==sel); sel="cam"; save(); panel(); dirty=true; }
    function play(){ if(playing)playing=false; else { if(u>=1)u=0; playing=true; } dirty=true; bar(); }

    root.addEventListener("click",e=>{ const b=e.target.closest("button"); if(!b||busy)return; const d=b.dataset;
      if(d.add)add(d.add); else if(d.u)back(undo,redo); else if(d.play)play(); else if(d.match)match(); else if(d.swap){ const a=cur(), b=D.items.find(i=>i.id===d.swap); if(a&&b){ [a.k,b.k]=[b.k,a.k]; [a.pose,b.pose]=[b.pose,a.pose]; [a.rs,b.rs]=[b.rs,a.rs]; save(); panel(); dirty=true; } } else if(d.kdel)delKey(); else if(d.fit){ const n=+d.fit; D.dur=n; save(); panel(); dirty=true; } else if(d.sel){ onKeyMark=false; sel=d.sel; panel(); dirty=true; } else if(d.del)del();
      else if(d.stop){ const it=cur(); it.k.length=1; it.k[0][0]=0; save(); panel(); dirty=true; } else if(b===inset){ big=big==="free"?"shot":"free"; if(big==="shot")sel="cam"; size(); panel(); }
      else if(d.set){ const it=cur(), c=D.cam; if(d.set==="pose")it.pose=d.v; else if(d.set==="mm")c.mm=+d.v; else if(d.set==="src")useCam(d.v); else if(d.set!=="move"){ if(+d.v)it[d.set]=+d.v; else delete it[d.set]; }
        else if(d.v==="custom"){ if(c.move!=="custom"){ own(); if(c.k.length<2)c.k.push(Object.assign(copy(c.k[0]),{u:1})); } u=1; playing=false; }
        else { const f=camAt(0); c.k=[{u:0,p:f.p.slice(),t:f.t.slice()}]; c.move=d.v; delete c.arc; delete c.src; u=0; playing=d.v!=="still"; } save(); panel(); dirty=true; } });
    root.addEventListener("input",e=>{ const t=e.target, it=cur(); if(t.closest(".pv-dur"))return;
      if(t.dataset.name){ it.name=t.value; const b=side.querySelector('[data-sel="'+it.id+'"]'); if(b)b.lastChild.nodeType===3?b.lastChild.data=t.value:b.append(t.value); dirty=true; return; }
      const r=t.dataset.r; if(!r)return; if(r==="cy"||r==="rot")hold(); const v=+t.value; t.nextElementSibling.textContent=v.toFixed(+t.step<1?1:0)+(r==="rot"?"°":r==="s"?"배":"m"); if(r==="cy")camKey().p[1]=v; else if(r==="rot")face(it,v*Math.PI/180); else it[r]=v; tl(); dirty=true; });
    root.addEventListener("change",e=>{ if(e.target.closest(".pv-dur"))D.dur=Math.max(1,Math.min(30,Math.round(+e.target.value)||5)); save(); panel(); dirty=true; });

    stage.querySelectorAll(".pv-rs").forEach(g=>{ let d=null; g.addEventListener("pointerdown",e=>{ if(e.button)return; e.preventDefault(); const k=g.dataset.rs; d={k,x:e.clientX,y:e.clientY,w:k==="bd"?bd.offsetWidth:box.w}; g.setPointerCapture(e.pointerId); });
      g.addEventListener("pointermove",e=>{ if(!d)return; const dx=e.clientX-d.x, dy=(e.clientY-d.y)*ratio; view[d.k]=Math.max(110,Math.round(d.w+(Math.abs(dx)>Math.abs(dy)?dx:dy))); size(); });
      const end=()=>{ if(!d)return; view[d.k]=Math.round(d.k==="bd"?bd.offsetWidth:box.w); d=null; try{ localStorage.setItem(VIEW,JSON.stringify(view)); }catch(e){} }; g.addEventListener("pointerup",end); g.addEventListener("pointercancel",end); });

    /* ----- 그림에 맞추기 ----- */
    async function match(){
      if(mt.disabled)return; playing=false; mt.disabled=true; const say=t=>{ if(!dead)mt.textContent=t; }; say("맞추는 중…");
      try{ const mans=D.items.filter(i=>i.t==="man"), m=await opt.match(mans.map(i=>({name:i.name||"",h:i.h})),say); if(dead||!m)return; const out=fitTo(m); save(); sel="cam"; panel(); dirty=true;
        opt.say&&opt.say("그림에서 찾은 "+m.men.length+"명에 맞췄어요."+(out.length?" 그림에 없는 "+out.join(", ")+" 인물은 카메라 뒤에 있어요.":"")); }
      catch(e){ console.warn("[3D] 맞추기",e); if(!dead&&opt.say)opt.say(/[가-힣]/.test(e&&e.message||"")?e.message:"그림에 맞추지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.",true); }
      finally{ if(!dead){ mt.disabled=false; say("그림에 맞추기"); } } }
    // 계산한 자리를 무대에 놓는다. 첫 시점을 맞추고, 이미 만든 움직임은 그만큼 함께 옮긴다.
    function fitTo({fit,men}){
      const mans=D.items.filter(i=>i.t==="man"), left=mans.slice(), who=men.map(n=>{ const j=left.findIndex(i=>i.name===n); return j<0?null:left.splice(j,1)[0]; }); who.forEach((it,i)=>{ if(it)return; it=left.find(q=>!men.includes(q.name)&&/^인물 \d+$/.test(q.name||"")); if(it){ left.splice(left.indexOf(it),1); it.name=men[i]; } else D.items.push(it={id:nid(),t:"man",name:men[i],c:COL.find(c=>!D.items.some(q=>q.c===c))||COL[D.items.length%COL.length],h:1.7,pose:"stand",k:[[0,0,0,0]]}); who[i]=it; });
      // 계산은 카메라가 원점에서 -z를 보는 자리다. 블렌더 세트나 상자가 있으면 지금 카메라 방향과 인물들 가운데를 지킨다.
      const set=D.items.some(i=>i.t!=="man"), c0=camAt(0), yaw=set?Math.atan2(c0.p[0]-c0.t[0],c0.p[2]-c0.t[2]):0, avg=a=>a.reduce((s,v)=>[s[0]+v[0]/a.length,s[1]+v[1]/a.length],[0,0]), go=(x,z)=>[x*Math.cos(yaw)+z*Math.sin(yaw),z*Math.cos(yaw)-x*Math.sin(yaw)];
      const P=fit.men.map(m=>go(m.x,m.z)), mid=avg(P), to=set&&mans.length?avg(mans.map(i=>i.k[0].slice(1,3))):[0,0], ox=to[0]-mid[0], oz=to[1]-mid[1], r2=n=>Math.round(n*1000)/1000;
      const seat=(it,x,z,r)=>{ const k=it.k, dx=x-k[0][1], dz=z-k[0][2]; k.forEach(q=>{ q[1]=r2(q[1]+dx); q[2]=r2(q[2]+dz); }); if(r!=null){ k[0][3]=r2(r); if(k.length===1)it.rs=1; } };
      who.forEach((it,i)=>{ const m=fit.men[i]; seat(it,P[i][0]+ox,P[i][1]+oz,m.r+yaw); it.pose=m.pose; });
      left.forEach((it,i)=>{ const q=go((i-(left.length-1)/2)*.9,1.8); seat(it,q[0]+ox,q[1]+oz); });
      const far=Math.max(.6,fit.men.reduce((s,m)=>s-m.z/fit.men.length,0)), f=go(0,-far*Math.cos(fit.cam.pitch)), p=[ox,fit.cam.y,oz], t=[f[0]+ox,fit.cam.y+far*Math.sin(fit.cam.pitch),f[1]+oz], c=D.cam; if(c.move==="file"){ c.move="still"; delete c.src; c.k.length=1; } const dp=p.map((v,i)=>v-c.k[0].p[i]), dt=t.map((v,i)=>v-c.k[0].t[i]); c.k.forEach(k=>{ k.p=k.p.map((v,i)=>r2(v+dp[i])); k.t=k.t.map((v,i)=>r2(v+dt[i])); }); c.k.forEach(k=>{ k.p[1]=Math.max(.1,k.p[1]); }); c.mm=fit.mm; u=0;
      if(opt.simple)return left.map(i=>i.name||"이름 없는");
      // 카메라와 인물이 다 보이게 무대를 돌려 놓는다. 왼쪽 위 두 화면에 가리지 않는 빈 곳(오른쪽이나 아래)에 오게 한다.
      const B3=new T.Box3().setFromPoints([new T.Vector3(...p)].concat(...who.map(it=>[0,1.7].map(y=>new T.Vector3(it.k[0][1],y,it.k[0][2]))))), cen=B3.getCenter(new T.Vector3()), rad=Math.max(1.3,B3.getSize(new T.Vector3()).length()/2);
      if(big==="shot"){ big="free"; size(); } const rx=box.x+Math.max(box.w,bd?bd.offsetWidth:0), by=box.y+box.h, A={x:rx,y:60,w:W-rx,h:Ht-100}, B={x:0,y:by,w:W,h:Ht-by-30}, Q=Math.min(A.w,A.h)>=Math.min(B.w,B.h)?A:B, k=Math.tan(free.fov*Math.PI/360), z=Math.min(40,rad/(k*Math.max(.2,Math.min(Q.w,Q.h)/Ht)*.8)), b=go(.8,.6), dir=new T.Vector3(b[0],.55,b[1]).normalize();
      free.position.copy(cen).addScaledVector(dir,z); free.lookAt(cen); const right=new T.Vector3(1,0,0).applyQuaternion(free.quaternion), up0=new T.Vector3(0,1,0).applyQuaternion(free.quaternion), mv=right.multiplyScalar(-((Q.x+Q.w/2)-W/2)/(Ht/2)*k*z).add(up0.multiplyScalar(((Q.y+Q.h/2)-Ht/2)/(Ht/2)*k*z)); free.position.add(mv); orb.target.copy(cen).add(mv); orb.update();
      return left.map(i=>i.name||"이름 없는"); }

    /* ----- 무대에서 끌기 ----- */
    const ray=new T.Raycaster(); ray.layers.enable(1); const pl=new T.Plane(), v=new T.Vector3(); let drag=null;
    const aimRay=e=>{ const r=cv.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX-r.left)/W*2-1,1-(e.clientY-r.top)/Ht*2),free); };
    function pick(){ const own=o=>{ while(o){ if(o===camG)return "cam"; if(o===knob)return "knob"; if(o===tgt)return "tgt"; if(o.userData.id)return o.userData.id; o=o.parent; } return null; };
      const list=[camG]; if(tgt.visible)list.push(tgt); if(ring.visible)list.push(knob); const hs=ray.intersectObjects(list.concat(D.items.filter(i=>objs.has(i.id)&&(i.t!=="glb"||i.free&&sel===i.id)).map(i=>objs.get(i.id))),true).map(h=>({k:own(h.object),y:h.point.y,p:h.point})); return hs.find(h=>h.k==="knob"||h.k==="tgt")||hs.find(h=>h.k)||null; }
    cv.addEventListener("pointerdown",e=>{ if(busy||opt.simple)return; onKeyMark=false; if(document.activeElement&&document.activeElement!==document.body)document.activeElement.blur();
      if(big==="shot"){ if(e.button)return; hold(); drag={k:"look",x:e.clientX,y:e.clientY}; cv.setPointerCapture(e.pointerId); return; }
      if(e.button)return; aimRay(e); const h=pick(); if(!h)return; e.stopImmediatePropagation(); hold(); if(h.k!=="knob"&&h.k!=="tgt"){ sel=h.k; panel(); } const c=camAt(u), it=cur(), y=h.k==="knob"?.06:h.p.y; pl.set(new T.Vector3(0,1,0),-y);
      const o=h.k==="cam"?c.p:h.k==="tgt"?c.t:it?[at(it,u)[0],0,at(it,u)[1]]:[0,0,0]; drag={k:h.k,ox:o[0]-h.p.x,oz:o[2]-h.p.z,sx:e.clientX,sy:e.clientY}; cv.setPointerCapture(e.pointerId); dirty=true; },true);
    cv.addEventListener("pointermove",e=>{ if(!drag){ if(big==="free"&&!e.buttons){ aimRay(e); cv.style.cursor=pick()?"grab":""; } return; }
      if(drag.k==="look"){ const dx=e.clientX-drag.x, dy=e.clientY-drag.y; if(!dx&&!dy)return; drag.x=e.clientX; drag.y=e.clientY; const c=camKey(), P=new T.Vector3(...c.p), G=new T.Vector3(...c.t), k=shot.fov*Math.PI/180/bigBox.h;
        if(e.shiftKey){ const L=P.distanceTo(G), m=new T.Vector3(-dx,dy,0).multiplyScalar(k*L).applyQuaternion(shot.quaternion); P.add(m); P.y=Math.max(.1,P.y); G.add(m); }
        else { const f=G.clone().sub(P), L=f.length(); let yaw=Math.atan2(f.x,f.z)+dx*k, pit=Math.asin(Math.max(-1,Math.min(1,f.y/L)))+dy*k; pit=Math.max(-1.4,Math.min(1.4,pit)); G.set(P.x+L*Math.cos(pit)*Math.sin(yaw),P.y+L*Math.sin(pit),P.z+L*Math.cos(pit)*Math.cos(yaw)); } c.p=P.toArray(); c.t=G.toArray(); tl(); dirty=true; return; }
      if(!drag.mv&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<4)return; drag.mv=true; aimRay(e); if(!ray.ray.intersectPlane(pl,v)||v.length()>60)return; const it=cur(), x=v.x+drag.ox, z=v.z+drag.oz;
      if(drag.k==="cam"){ const c=camKey(); c.p[0]=x; c.p[2]=z; } else if(drag.k==="tgt"){ const c=camKey(); c.t[0]=x; c.t[2]=z; } else if(drag.k==="knob"){ const p=at(it,u); let r=Math.atan2(v.x-p[0],v.z-p[1]); const s=Math.PI/12; if(Math.abs(r/s-Math.round(r/s))<.18)r=Math.round(r/s)*s; face(it,r); }
      else { const k=key(it); k[1]=x; k[2]=z; } tl(); dirty=true; });
    const up=()=>{ if(!drag)return; drag=null; save(); panel(); }; cv.addEventListener("pointerup",up); cv.addEventListener("pointercancel",up);
    let wt=0; cv.addEventListener("wheel",e=>{ if(big!=="shot"||busy||opt.simple)return; e.preventDefault(); hold(); const c=camKey(), P=new T.Vector3(...c.p), G=new T.Vector3(...c.t), f=G.clone().sub(P).normalize().multiplyScalar(-Math.sign(e.deltaY)*.18); P.add(f); if(P.y<.1)return; G.add(f); c.p=P.toArray(); c.t=G.toArray(); dirty=true; clearTimeout(wt); wt=setTimeout(()=>{ if(!dead){ save(); panel(); } },300); },{passive:false});
    function onKey(e){ if(opt.simple||dead||busy||!root.isConnected||!root.offsetParent||/^(TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable||e.target.tagName==="INPUT"&&e.target.type!=="range")return; const k=e.key.toLowerCase();
      if((e.ctrlKey||e.metaKey)&&k==="z"){ e.preventDefault(); e.shiftKey?back(redo,undo):back(undo,redo); } else if((k==="delete"||k==="backspace")&&(onKeyMark||cur())){ e.preventDefault(); onKeyMark?delKey():del(); } else if(k===" "&&e.target.tagName!=="BUTTON"){ e.preventDefault(); play(); } }
    document.addEventListener("keydown",onKey); const ro=new ResizeObserver(size); ro.observe(stage);
    size(); panel(); raf=requestAnimationFrame(loop);

    /* ----- 카메라 화면만 쓰기(opt.simple): 렌즈·틸트·패닝·회전. 카메라 자리는 그대로, 각도는 처음 카메라에서 돌린 만큼 ----- */
    const LIM={mm:[10,200],t:[-60,60],p:[-90,90],r:[-45,45]}; let B0=null, C0=null;   // B0 = 처음 카메라, C0 = 지금 {mm,t,p,r}
    function setCam(){ const y=B0.yaw-C0.p*Math.PI/180, q=Math.max(-1.45,Math.min(1.45,B0.pit+C0.t*Math.PI/180)), f=new T.Vector3(Math.cos(q)*Math.sin(y),Math.sin(q),Math.cos(q)*Math.cos(y)), c=D.cam; c.mm=C0.mm; c.k[0].p=B0.P.toArray(); c.k[0].t=B0.P.clone().addScaledVector(f,4).toArray(); c.r=B0.r+C0.r*Math.PI/180; dirty=true; }
    /* 이 컷의 카메라가 없는 블렌더 공간: 컷 그림에서 찾은 인물·카메라(o.match)를 공간 안 맞는 자리에 놓는다.
       파일 속 인물(이름이 "이든_…"처럼 인물 이름으로 시작하는 것)은 그 자리로 옮겨 쓰고, 없는 인물은 마네킹, 그림에 없는 인물은 감춘다. */
    async function seatIn(it,g,o){
      D.items=D.items.filter(i=>i.t!=="man"); syncObjs(); const nd={}, tops=[]; g.root.updateWorldMatrix(true,true); (function go(q){ q.children.forEach(c=>{ const nm=o.names.find(n=>(c.name||"").replace(/_/g," ").startsWith(n)); if(nm){ (nd[nm]=nd[nm]||[]).push(c); tops.push(c); } else go(c); }); })(g.root);
      const v=new T.Vector3(), who=Object.keys(nd).map(name=>{ // 키, 선 자리, 앞 방향(발끝이 발목보다 나간 쪽)
        const pts=[]; nd[name].forEach(q=>q.traverse(m=>{ if(!m.isMesh)return; const a=m.geometry.attributes.position; for(let i=0;i<a.count;i++)pts.push(v.fromBufferAttribute(a,i).applyMatrix4(m.matrixWorld).toArray()); }));
        const y0=pts.reduce((s,p)=>Math.min(s,p[1]),1e9), h=pts.reduce((s,p)=>Math.max(s,p[1]),-1e9)-y0, avg=(a,b)=>{ const q=pts.filter(p=>p[1]-y0>=a*h&&p[1]-y0<=b*h); return q.length?[0,2].map(k=>{ const l=q.map(p=>p[k]); return (Math.min(...l)+Math.max(...l))/2; }):null; }, f=avg(0,.03), k=avg(.07,.14); if(!f||!k||h<.8||h>2.4)return {name}; const d=[f[0]-k[0],f[1]-k[1]]; return {name,h:h/1.05,x:k[0],z:k[1],r:Math.hypot(...d)>.015?Math.atan2(...d):null}; }), fig=n=>who.find(w=>w.name===n&&w.r!=null);
      const m=await o.match(who.filter(w=>w.h).map(w=>({name:w.name,h:w.h}))); if(dead||!m)return false;
      tops.forEach(q=>{ q.visible=false; }); const {fit}=m, b=new T.Box3(); const ms=[]; g.root.traverse(q=>{ if(q.isMesh)ms.push(q); }); const solid=ms.filter(q=>{ let p=q; while(p){ if(!p.visible)return false; p=p.parent; } return true; }); solid.forEach(q=>b.expandByObject(q));
      const room=[b.min.x,b.max.x,b.min.z,b.max.z], rot=(x,z,y)=>[x*Math.cos(y)+z*Math.sin(y),z*Math.cos(y)-x*Math.sin(y)], known=who.filter(w=>w.h), near=known.length?["x","z"].map(k=>known.reduce((s,w)=>s+w[k]/known.length,0)):null;
      const yaws=g.cams.map(c=>{ const d=new T.Vector3(0,0,-1).applyQuaternion(c.S[0].q).transformDirection(g.root.matrixWorld); return Math.atan2(-d.x,-d.z); });
      const ray=new T.Raycaster(), P=new T.Vector3(), Q=new T.Vector3(), free=(c,yaw,deep)=>fit.men.every(q=>{ const [dx,dz]=rot(q.x,q.z,yaw), x=c[0]+dx, z=c[1]+dz; if(x<room[0]+.2||x>room[1]-.2||z<room[2]+.2||z>room[3]-.2)return false; if(!deep)return true;
        P.set(c[0],fit.cam.y,c[1]); Q.set(x,1.35,z).sub(P); const L=Q.length(); ray.set(P,Q.normalize()); ray.far=L; if(ray.intersectObjects(solid,false).length)return false; P.set(x,1.2,z); return [0,1,2,3].every(i=>{ ray.set(P,Q.set(Math.sin(i*Math.PI/2),0,Math.cos(i*Math.PI/2))); ray.far=.2; return !ray.intersectObjects(solid,false).length; }); });
      const N=64, SS=2, GX=16, GY=8, cs=document.createElement("canvas"), rr=new T.WebGLRenderer({canvas:cs,preserveDrawingBuffer:true}), c2=document.createElement("canvas"), g2=c2.getContext("2d",{willReadFrequently:true}), eye=new T.PerspectiveCamera(90,1,.05,200); rr.setPixelRatio(1); rr.setSize(N*SS*GX,N*SS*GY,false); c2.width=N*GX; c2.height=N*GY; rr.setScissorTest(true); syncObjs(); place(0); roof.constant=1e4;
      const pano=async ps=>{ ps.forEach((p,i)=>{ eye.position.set(p[0],fit.cam.y,p[1]); for(let f=0;f<4;f++){ const k=i*4+f, X=k%GX*N*SS, Y=((k/GX)|0)*N*SS; eye.rotation.y=-f*Math.PI/2; rr.setViewport(X,Y,N*SS,N*SS); rr.setScissor(X,Y,N*SS,N*SS); rr.render(S,eye); } }); g2.drawImage(cs,0,0,N*GX,N*GY); const d=g2.getImageData(0,0,N*GX,N*GY).data;
        return ps.map((_,i)=>{ const F=new Float32Array(4*N*N); for(let f=0;f<4;f++){ const k=i*4+f, X=k%GX*N, Y=(GY-1-((k/GX)|0))*N; for(let y=0;y<N;y++)for(let x=0;x<N;x++){ const q=((Y+y)*N*GX+X+x)*4; F[(f*N+y)*N+x]=d[q]*.3+d[q+1]*.59+d[q+2]*.11; } } return F; }); };
      let at=o.memo.at||null; try{ if(!at)at=await o.locate(m,{ratio,fit,room,near,yaws,size:N,pano,free}); }finally{ rr.dispose(); rr.forceContextLoss(); } if(dead||!at)return false; o.memo.at=at;
      m.men.forEach((n,i)=>{ const q=fit.men[i], [dx,dz]=rot(q.x,q.z,at.yaw), x=at.x+dx, z=at.z+dz, w=q.pose==="stand"&&fig(n);
        if(!w){ D.items.push({id:nid(),t:"man",name:n,c:COL[i%COL.length],h:(who.find(k=>k.name===n)||{}).h||1.7,pose:q.pose,k:[[0,x,z,q.r+at.yaw]]}); return; }
        const M=new T.Matrix4().makeTranslation(x,0,z).multiply(new T.Matrix4().makeRotationY(q.r+at.yaw-w.r)).multiply(new T.Matrix4().makeTranslation(-w.x,0,-w.z)); nd[n].forEach(c=>{ c.visible=true; const W=M.clone().multiply(c.matrixWorld); new T.Matrix4().copy(c.parent.matrixWorld).invert().multiply(W).decompose(c.position,c.quaternion,c.scale); }); });
      const f=rot(0,-Math.cos(fit.cam.pitch),at.yaw); D.cam={mm:fit.mm,move:"still",k:[{u:0,p:[at.x,fit.cam.y,at.z],t:[at.x+f[0]*4,fit.cam.y+4*Math.sin(fit.cam.pitch),at.z+f[1]*4]}]}; return true; }
    const zero=()=>({mm:B0.mm,t:0,p:0,r:0});
    async function begin(o){
      syncObjs(); await Promise.all(D.items.filter(i=>i.t==="glb").map(i=>(glbs.get(i.id)||{}).wait)); if(dead)return false; const bad=D.items.find(i=>i.t==="glb"&&!glbOf(i)); if(bad)throw new Error((glbs.get(bad.id)||{}).err||"블렌더 파일을 열지 못했어요.");
      const mine=o.name&&D.items.some(it=>{ const g=glbOf(it), i=g?g.cams.findIndex(c=>o.name.test(c.name)):-1; if(i<0)return false; useCam(it.id+":"+i); return true; }); let how=mine?"mine":"";
      if(o.name&&!mine){ playing=false; u=0; const it=D.items.find(i=>glbOf(i)&&!glbOf(i).mix); syncObjs(); place(0); if(it&&await seatIn(it,glbOf(it),o))how="pic"; if(dead)return false; }
      const from=o.from&&o.from(how), now=o.now&&o.now(how);
      if(o.fit)fitTo(o.fit); playing=false; u=0; syncObjs(); const c=place(0), f0=new T.Vector3(0,0,-1).applyQuaternion(shot.quaternion), up=new T.Vector3(0,1,0).applyQuaternion(shot.quaternion), rt=new T.Vector3(-f0.z,0,f0.x);
      let P=new T.Vector3(...c.p), F=f0, roll=rt.lengthSq()>1e-6?Math.atan2(-up.dot(rt.normalize()),up.dot(rt.clone().cross(f0))):0, mm=D.cam.mm;
      if(from){ P=new T.Vector3(...from.p); F=new T.Vector3(...from.t).sub(P).normalize(); roll=from.r||0; mm=from.mm||mm; }
      B0={P,mm,yaw:Math.atan2(F.x,F.z),pit:Math.asin(Math.max(-1,Math.min(1,F.y))),r:roll}; C0=Object.assign(zero(),now&&now.v); if(o.mm)C0.mm=o.mm;
      D.cam={mm,move:"still",r:roll,k:[{u:0,p:[0,0,0],t:[0,0,1]}]}; setCam(); return how||"near"; }
    function turnCam(v){ if(!B0)return null; Object.keys(LIM).forEach(k=>{ if(v[k]!=null)C0[k]=Math.max(LIM[k][0],Math.min(LIM[k][1],v[k])); }); setCam(); return Object.assign({},C0); }
    if(opt.simple){ let g=null, w0=0; cv.addEventListener("pointerdown",e=>{ if(e.button||!B0)return; g={x:e.clientX,y:e.clientY,p:C0.p,t:C0.t}; cv.setPointerCapture(e.pointerId); e.preventDefault(); });
      cv.addEventListener("pointermove",e=>{ if(!g)return; const k=shot.fov/bigBox.h; opt.onTurn(turnCam({p:g.p-(e.clientX-g.x)*k,t:g.t+(e.clientY-g.y)*k})); }); ["pointerup","pointercancel"].forEach(t=>cv.addEventListener(t,()=>{ g=null; }));
      cv.addEventListener("wheel",e=>{ if(!B0||!e.deltaY)return; e.preventDefault(); if(e.timeStamp-w0<140)return; w0=e.timeStamp; opt.onLens(e.deltaY<0?1:-1); },{passive:false}); }
    const camNow=()=>{ if(!B0)return null; const v={mm:C0.mm}; ["t","p","r"].forEach(k=>{ v[k]=Math.round(C0[k]); }); if(v.mm===B0.mm&&!v.t&&!v.p&&!v.r)return null; const c=D.cam, r3=a=>a.map(x=>Math.round(x*1000)/1000); return {p:r3(c.k[0].p),t:r3(c.k[0].t),r:Math.round(c.r*1e4)/1e4,mm:c.mm,v}; };

    /* ----- 저장: 그림과 가이드 영상 ----- */
    function out(w){ roof.constant=1e4; const c=document.createElement("canvas"), h=2*Math.round(w/ratio/2), r=new T.WebGLRenderer({canvas:c,antialias:true,preserveDrawingBuffer:true}); r.setPixelRatio(1); r.setSize(w,h,false); r.shadowMap.enabled=true; r.shadowMap.type=T.PCFShadowMap;
      return {c,at(k){ syncObjs(); place(k); r.render(S,shot); },end(){ r.dispose(); r.forceContextLoss(); }}; }
    const wide=()=>ratio>=1?1280:2*Math.round(1280*ratio/2);
    function still(k){ const o=out(wide()); try{ o.at(k||0); return o.c.toDataURL("image/jpeg",.92); } finally{ o.end(); dirty=true; } }
    async function record(on){
      if(busy)return null; if(!window.MediaRecorder||!cv.captureStream)throw new Error("이 브라우저는 영상 저장을 지원하지 않아요. 크롬이나 엣지에서 열어 주세요.");
      busy=true; playing=false; let hid=false; const seen=()=>{ if(document.hidden)hid=true; }; document.addEventListener("visibilitychange",seen); const o=out(wide()), type=["video/mp4;codecs=avc1.640028","video/mp4","video/webm;codecs=vp9","video/webm"].find(t=>MediaRecorder.isTypeSupported(t))||"", bits=[];
      try{ o.at(0); const st=o.c.captureStream(24), rec=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:6e6}); rec.ondataavailable=e=>e.data.size&&bits.push(e.data); const done=new Promise((ok,no)=>{ rec.onstop=ok; rec.onerror=e=>no(e.error||new Error("영상 저장 실패")); }); rec.start();
        await new Promise((ok,no)=>{ const t0=performance.now(), f=()=>{ if(dead||hid){ rec.stop(); no(Object.assign(new Error("저장하는 동안에는 이 화면을 그대로 켜 두세요."),{hid:true})); return; } const s=(performance.now()-t0)/1000; o.at(Math.min(1,s/D.dur)); on&&on(Math.min(1,s/D.dur)); s<D.dur+.12?requestAnimationFrame(f):ok(); }; f(); }); rec.stop(); await done; st.getTracks().forEach(t=>t.stop()); return new Blob(bits,{type:(type||"video/webm").split(";")[0]}); }
      finally{ document.removeEventListener("visibilitychange",seen); o.end(); busy=false; dirty=true; } }
    // 움직이는 것이 있는지. 없으면 저장할 때 영상을 찍지 않고 첫 화면만 남긴다
    const moves=()=>D.cam.move!=="still"&&(D.cam.move!=="custom"||D.cam.k.length>1)||D.items.some(it=>it.k.length>1||(glbs.get(it.id)||{}).dur>0);
    return {moves,data(){ const d=pack(D); d.view={p:free.position.toArray(),t:orb.target.toArray()}; return d; }, async ready(){ await Promise.all(D.items.filter(i=>i.t==="glb").map(i=>(glbs.get(i.id)||{}).wait)); const x=D.items.find(i=>i.t==="glb"&&!glbOf(i)); if(x)throw new Error("‘"+x.name+"’ 파일을 열지 못해서 저장할 수 없어요. 목록에서 골라 확인해 주세요."); },still,record,begin,turn:turnCam,cam:camNow,reset(){ return B0?turnCam(zero()):null; },men(){ return D.items.filter(i=>i.t==="man"); },get dur(){return D.dur;},
      destroy(){ dead=true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener("keydown",onKey); orb.dispose(); objs.forEach(drop); glbs.forEach(g=>{ if(!g.root)return; if(g.mix)g.mix.stopAllAction(); g.root.traverse(o=>{ if(o.geometry)o.geometry.dispose(); if(o.material)[].concat(o.material).forEach(m=>{ Object.values(m).forEach(t=>{ if(t&&t.isTexture)t.dispose(); }); m.dispose(); }); }); }); drop(H); R.dispose(); R.forceContextLoss(); root.innerHTML=""; root.classList.remove("pv","shot","simple"); }};
  }
  window.Previz={mount,blank};
})();
