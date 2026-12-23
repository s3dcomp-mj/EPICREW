/* 3D Previz: 마네킹·상자·카메라를 놓아 컷의 구도와 움직임을 잡는 화면. app.js의 g3Open이 처음 열 때만 불러온다.
   three.js 0.186(MIT)에서 쓰는 것만 묶은 js/vendor/three-pv.min.js(window.THREE)가 먼저 있어야 한다.
   const pv = Previz.mount(칸, 데이터, {ratio, dur, names, onChange});
   pv.data() 저장할 데이터 · pv.still() 첫 화면 그림 · pv.record(진행) 가이드 영상 · pv.destroy()
   데이터: {v:1, dur, items:[{id,t,name,c,h,w,d,y,pose,a:[x,z,방향],b:[x,z,방향]|없음}], cam:{mm, move, a:{p,t}, b:{p,t}}}
   a = 처음, b = 끝(없으면 안 움직임). 길이는 m, 방향은 라디안(0 = +z 쪽을 봄). */
(function(){
  const COL=["#e2a51c","#d5d9dc","#2f64c9","#3f9f63","#c9473d","#8a5cc7","#d97a35","#3aa6a6"];
  const KIND={man:"인물",wall:"벽",door:"문",box:"상자",col:"기둥"};
  const POSE=[["stand","서기"],["sit","앉기"],["lie","눕기"]];
  const LENS=[[24,"넓게"],[35,"조금 넓게"],[50,"보통"],[85,"가까이"]];
  const MOVE=[["still","고정"],["in","다가가기"],["out","물러나기"],["left","왼쪽으로"],["right","오른쪽으로"],["up","올라가기"],["orbit","돌아가기"],["custom","직접 잡기"]];
  const esc=s=>String(s).replace(/[&<>"]/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[m]));
  const copy=o=>JSON.parse(JSON.stringify(o)), mix=(a,b,u)=>a+(b-a)*u;
  const turn=(a,b,u)=>{ let d=(b-a)%(2*Math.PI); if(d>Math.PI)d-=2*Math.PI; if(d<-Math.PI)d+=2*Math.PI; return a+d*u; };
  let seq=0; const nid=()=>"p"+Date.now().toString(36)+(seq++);

  function blank(names,dur){
    const n=names.length;
    return {v:1,dur:dur||5,items:names.map((name,i)=>({id:nid(),t:"man",name,c:COL[i%COL.length],h:1.7,pose:"stand",a:[(i-(n-1)/2)*1.1,0,0]})),
      cam:{mm:35,move:"still",a:{p:[0,1.5,Math.max(4,2.5+n)],t:[0,1.2,0]}}};
  }

  function mount(root,data,opt){
    const T=THREE; opt=opt||{}; const ratio=opt.ratio||16/9;
    let D=data?copy(data):blank(opt.names||[],opt.dur), sel="cam", u=0, big="free", playing=false, undo=[], redo=[], busy=false, dead=false, raf=0, dirty=true;
    root.classList.add("pv");
    root.innerHTML='<div class="pv-main"><div class="pv-stage"><canvas></canvas><div class="pv-labels"></div>'+
        '<div class="pv-add">'+Object.keys(KIND).map(k=>'<button data-add="'+k+'">＋ '+KIND[k]+'</button>').join("")+'</div>'+
        '<div class="pv-undo"><button data-u="undo" title="Ctrl+Z">되돌리기</button></div>'+
        '<div class="pv-mask" hidden></div><button class="pv-in"><span></span><i>눌러서 크게</i></button><div class="pv-tip"></div></div>'+
      '<div class="pv-time"><button class="pv-play" data-play="1" aria-label="재생"></button><button data-at="0">처음</button><input type="range" class="pv-u" min="0" max="1000" value="0" aria-label="시간"><button data-at="1">끝</button><label class="pv-dur"><input type="number" min="1" max="30" step="1" aria-label="길이">초</label></div></div>'+
      '<div class="pv-side"></div>';
    const $=q=>root.querySelector(q), stage=$(".pv-stage"), cv=$("canvas"), side=$(".pv-side"), inset=$(".pv-in"), mask=$(".pv-mask"), labels=$(".pv-labels");

    /* ----- 3D 무대 ----- */
    const R=new T.WebGLRenderer({canvas:cv,antialias:true}); R.setPixelRatio(Math.min(2,devicePixelRatio||1)); R.shadowMap.enabled=true; R.shadowMap.type=T.PCFShadowMap; R.autoClear=false;
    const S=new T.Scene(); S.background=new T.Color("#20262b"); S.fog=new T.Fog("#20262b",25,70);
    S.add(new T.HemisphereLight("#ffffff","#5a6068",1.7));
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
      if(it.t==="man")return man(it); const g=new T.Group(), m=std(it.c||"#7d8990"), {w,h,d}=it;
      if(it.t==="col")mesh(new T.CylinderGeometry(w/2,w/2,h,28),m,g,0,h/2);
      else if(it.t==="door"){ const f=.14, fr=std("#a9b2b7"); mesh(new T.BoxGeometry(f,h,d),fr,g,-w/2+f/2,h/2); mesh(new T.BoxGeometry(f,h,d),fr,g,w/2-f/2,h/2); mesh(new T.BoxGeometry(w-2*f,f,d),fr,g,0,h-f/2);
        const leaf=new T.Group(); leaf.position.set(-w/2+f,0,d/2); leaf.rotation.y=-1.9; g.add(leaf); mesh(new T.BoxGeometry(w-2*f,h-f,.05),m,leaf,(w-2*f)/2,(h-f)/2); }
      else mesh(new T.BoxGeometry(w,h,d),m,g,0,h/2);
      return g;
    }
    const objs=new Map(), shape=it=>[it.t,it.c,it.h,it.w,it.d].join();
    function drop(g){ g.parent&&g.parent.remove(g); g.traverse(o=>{ if(o.geometry)o.geometry.dispose(); if(o.material)o.material.dispose(); }); }
    function syncObjs(){
      D.items.forEach(it=>{ let o=objs.get(it.id); if(!o||o.userData.sig!==shape(it)){ if(o)drop(o); o=build(it); o.userData.sig=shape(it); o.userData.id=it.id; S.add(o); objs.set(it.id,o); } });
      objs.forEach((o,id)=>{ if(!D.items.some(i=>i.id===id)){ drop(o); objs.delete(id); } });
    }
    // 카메라 모양·보는 곳·고른 것 표시
    const camG=new T.Group(), dark=new T.MeshStandardMaterial({color:"#f0f0f0",roughness:.5}); const cb=mesh(new T.BoxGeometry(.26,.26,.42),dark,camG,0,0,-.12), cl=mesh(new T.CylinderGeometry(.09,.12,.18,16),new T.MeshStandardMaterial({color:"#2a2a2a"}),camG,0,0,.16); cl.rotation.x=Math.PI/2; const hit=mesh(new T.SphereGeometry(.42,8,8),new T.MeshBasicMaterial({visible:false}),camG); [cb,cl].forEach(o=>o.castShadow=false); H.add(only(camG));
    const line=(c,dash)=>{ const l=new T[dash?"Line":"LineSegments"](new T.BufferGeometry(),dash?new T.LineDashedMaterial({color:c,dashSize:.16,gapSize:.11}):new T.LineBasicMaterial({color:c})); l.frustumCulled=false; H.add(only(l)); return l; };
    const put=(l,a)=>{ l.geometry.setAttribute("position",new T.Float32BufferAttribute(a,3)); l.geometry.attributes.position.needsUpdate=true; if(l.computeLineDistances&&l.material.isLineDashedMaterial)l.computeLineDistances(); };
    const frus=line("#e8e8e8"), aim=line("#e8e8e8",true), camPath=line("#c96236",true), paths=new Map();
    const tgt=new T.Group(); mesh(new T.SphereGeometry(.09,16,12),new T.MeshBasicMaterial({color:"#c96236"}),tgt).castShadow=false; mesh(new T.SphereGeometry(.26,8,8),new T.MeshBasicMaterial({visible:false}),tgt); H.add(only(tgt));
    const ring=new T.Group(); const rm=mesh(new T.RingGeometry(.96,1,64),new T.MeshBasicMaterial({color:"#f0f0f0",side:T.DoubleSide}),ring); rm.rotation.x=-Math.PI/2; rm.castShadow=false; const knob=new T.Group(); ring.add(knob); mesh(new T.SphereGeometry(.12,16,12),new T.MeshBasicMaterial({color:"#c96236"}),knob).castShadow=false; mesh(new T.SphereGeometry(.28,8,8),new T.MeshBasicMaterial({visible:false}),knob); H.add(only(ring));

    /* ----- 시간에 따른 자리 ----- */
    function at(it,k){ const a=it.a, b=it.b; return b?[mix(a[0],b[0],k),mix(a[1],b[1],k),turn(a[2],b[2],k)]:a.slice(); }
    const dist=it=>it.b?Math.hypot(it.b[0]-it.a[0],it.b[1]-it.a[1]):0;
    function endCam(){ const c=D.cam, a=c.a, P=new T.Vector3(...a.p), G=new T.Vector3(...a.t), f=G.clone().sub(P), L=f.length(); f.y=0; const flat=f.lengthSq()>1e-6?f.normalize():new T.Vector3(0,0,-1), r=new T.Vector3(-flat.z,0,flat.x), full=G.clone().sub(P).normalize();
      if(c.move==="custom"&&c.b)return c.b; const go=v=>({p:P.clone().add(v).toArray(),t:G.clone().add(v).toArray()});
      switch(c.move){ case "in": return {p:P.clone().addScaledVector(full,L*.45).toArray(),t:a.t}; case "out": return {p:P.clone().addScaledVector(flat,-Math.max(1.5,L*.6)).toArray(),t:a.t};
        case "left": return go(r.multiplyScalar(-Math.max(1.2,L*.4))); case "right": return go(r.multiplyScalar(Math.max(1.2,L*.4))); case "up": return {p:[a.p[0],a.p[1]+Math.max(1.2,L*.4),a.p[2]],t:a.t};
        case "orbit": { const v=P.clone().sub(G).applyAxisAngle(new T.Vector3(0,1,0),Math.PI/3); return {p:G.clone().add(v).toArray(),t:a.t}; } } return a; }
    function camAt(k){ const c=D.cam, a=c.a, b=endCam(), e=.3*k+.7*k*k*(3-2*k), l=(x,y)=>x.map((v,i)=>mix(v,y[i],e)), t=l(a.t,b.t); let p=l(a.p,b.p);
      if(c.move==="orbit"||c.arc){ const A=[a.p[0]-a.t[0],a.p[2]-a.t[2]], B=[b.p[0]-b.t[0],b.p[2]-b.t[2]], r=mix(Math.hypot(...A),Math.hypot(...B),e), q=turn(Math.atan2(A[0],A[1]),Math.atan2(B[0],B[1]),e); p=[t[0]+r*Math.sin(q),p[1],t[2]+r*Math.cos(q)]; }
      return {p,t}; }
    function place(k){
      D.items.forEach(it=>{ const o=objs.get(it.id), p=at(it,k), L=dist(it); o.position.set(p[0],it.y||0,p[1]); o.rotation.y=p[2]; if(it.t==="man")poseMan(o,it,L>.15&&it.pose==="stand"?L*k:null); });
      const c=camAt(k); shot.position.set(...c.p); shot.fov=2*Math.atan(36/ratio/2/D.cam.mm)*180/Math.PI; shot.aspect=ratio; shot.updateProjectionMatrix(); shot.lookAt(...c.t); shot.updateMatrixWorld(); return c;
    }
    function helpers(c){
      camG.position.set(...c.p); camG.lookAt(...c.t); tgt.position.set(...c.t); tgt.visible=sel==="cam"; dark.color.set(sel==="cam"?"#c96236":"#f0f0f0");
      const h=Math.tan(shot.fov*Math.PI/360)*1.5, w=h*ratio, q=[[-w,h],[w,h],[w,-h],[-w,-h]].map(([x,y])=>new T.Vector3(x,y,-1.5).applyMatrix4(shot.matrixWorld)), o=c.p; put(frus,[].concat(...q.map((v,i)=>[...o,...v.toArray(),...v.toArray(),...q[(i+1)%4].toArray()])));
      aim.visible=sel==="cam"; put(aim,[...c.p,...c.t]); const cp=[]; if(D.cam.move!=="still")for(let i=0;i<=24;i++)cp.push(...camAt(i/24).p); camPath.visible=cp.length>0; if(cp.length)put(camPath,cp);
      paths.forEach((l,id)=>{ if(!D.items.some(i=>i.id===id&&i.b)){ drop(l); paths.delete(id); } });
      D.items.forEach(it=>{ if(!it.b)return; let l=paths.get(it.id); if(!l)paths.set(it.id,l=line(it.t==="man"?it.c:"#f0f0f0",true)); put(l,[it.a[0],.03,it.a[1],it.b[0],.03,it.b[1]]); });
      const it=cur(); ring.visible=!!it&&!playing; if(it){ const p=at(it,u), r=it.t==="man"?.62:Math.max(.6,Math.hypot(it.w,it.t==="col"?0:it.d)/2+.25); ring.position.set(p[0],.02,p[1]); ring.rotation.y=p[2]; ring.children[0].scale.setScalar(r); knob.position.set(0,.06,r); }
    }
    const cur=()=>D.items.find(i=>i.id===sel)||null;

    /* ----- 그리기 ----- */
    let W=0,Ht=0, box={x:0,y:0,w:0,h:0}, bigBox={x:0,y:0,w:0,h:0};
    function size(){ const w=stage.clientWidth, h=stage.clientHeight; if(!w||!h)return; W=w; Ht=h; R.setSize(w,h,false); free.aspect=w/h; free.updateProjectionMatrix();
      const iw=Math.min(big==="free"?300:190,w*.34,h*.36*ratio), ih=iw/ratio; box={x:w-iw-14,y:h-ih-14,w:iw,h:ih}; Object.assign(inset.style,{left:box.x+"px",top:box.y+"px",width:iw+"px",height:ih+"px"});
      const bw=Math.min(w,h*ratio), bh=bw/ratio; bigBox={x:(w-bw)/2,y:(h-bh)/2,w:bw,h:bh}; Object.assign(mask.style,{left:bigBox.x+"px",top:bigBox.y+"px",width:bw+"px",height:bh+"px"}); dirty=true; }
    function pass(cam,b){ R.setViewport(b.x,Ht-b.y-b.h,b.w,b.h); R.setScissor(b.x,Ht-b.y-b.h,b.w,b.h); R.setScissorTest(true); R.clear(); R.render(S,cam); }
    function draw(){
      if(!W)size(); if(!W)return; syncObjs(); const c=place(u); helpers(c); const all={x:0,y:0,w:W,h:Ht};
      R.setClearColor("#0a0a0a",1); R.setScissorTest(false); R.setViewport(0,0,W,Ht); R.clear();
      if(big==="free"){ pass(free,all); pass(shot,box); } else { pass(shot,bigBox); const a=free.aspect; free.aspect=box.w/box.h; free.updateProjectionMatrix(); pass(free,box); free.aspect=a; free.updateProjectionMatrix(); }
      drawLabels(c); $(".pv-u").value=Math.round(u*1000);
    }
    function drawLabels(c){
      const L=[]; if(big==="free"){ const add=(v,t,on)=>{ const q=v.project(free); if(q.z<1&&Math.abs(q.x)<1&&Math.abs(q.y)<1)L.push('<span class="'+(on?"on":"")+'" style="left:'+(q.x+1)/2*W+'px;top:'+(1-q.y)/2*Ht+'px">'+esc(t)+'</span>'); };
        D.items.forEach(it=>{ if(it.t!=="man")return; const p=at(it,u); add(new T.Vector3(p[0],it.pose==="stand"?it.h+.16:it.pose==="sit"?it.h*.8:.5,p[1]),it.name||"인물",sel===it.id); }); add(new T.Vector3(c.p[0],c.p[1]+.34,c.p[2]),"카메라",sel==="cam"); if(sel==="cam")add(new T.Vector3(c.t[0],c.t[1]+.16,c.t[2]),"보는 곳",false); }
      labels.innerHTML=L.join("");
    }
    let last=0; function loop(t){ if(dead)return; raf=requestAnimationFrame(loop); if(busy)return; const dt=Math.min(.1,(t-last)/1000); last=t; if(playing){ u+=dt/D.dur; if(u>=1){ u=1; playing=false; bar(); } dirty=true; } if(dirty){ dirty=false; draw(); } }

    /* ----- 옆 칸과 단추 ----- */
    const chips=(name,list,v)=>'<div class="pv-chips">'+list.map(([k,l])=>'<button data-set="'+name+'" data-v="'+k+'" class="'+(String(k)===String(v)?"on":"")+'">'+l+'</button>').join("")+'</div>';
    const range=(name,l,v,a,b,s,unit)=>'<label class="pv-r"><span>'+l+'</span><input type="range" data-r="'+name+'" min="'+a+'" max="'+b+'" step="'+s+'" value="'+v+'"><b>'+(+v).toFixed(s<1?1:0)+unit+'</b></label>';
    const deg=r=>Math.round(((r*180/Math.PI)%360+540)%360-180);
    function panel(){
      const it=cur(); if(!it&&sel!=="cam")sel="cam"; let h='<div class="pv-list"><button data-sel="cam" class="'+(sel==="cam"?"on":"")+'">카메라</button>'+D.items.map(i=>'<button data-sel="'+i.id+'" class="'+(sel===i.id?"on":"")+'">'+(i.t==="man"?'<i style="background:'+i.c+'"></i>':'')+esc(i.name||KIND[i.t])+'</button>').join("")+'</div>';
      if(!it){ const c=D.cam, y=camAt(u).p[1]; h+='<div class="k">움직임</div>'+chips("move",MOVE,c.move)+(c.move==="custom"?'<div class="s">‘끝’을 누르고 카메라를 옮기면 그 사이를 이어서 움직여요.</div>':'')+'<div class="k">렌즈</div>'+chips("mm",LENS.map(([m,l])=>[m,l+" "+m+"mm"]),c.mm)+range("cy","높이",y,.1,8,.1,"m"); }
      else { const p=at(it,u); if(it.t==="man")h+='<label class="pv-n"><span>이름</span><input data-name="1" value="'+esc(it.name||"")+'"></label><div class="k">자세</div>'+chips("pose",POSE,it.pose)+range("h","키",it.h,.8,2.2,.1,"m"); else h+=range("w",it.t==="col"?"굵기":"너비",it.w,.1,12,.1,"m")+(it.t==="col"?"":range("d","깊이",it.d,.1,12,.1,"m"))+range("h","높이",it.h,.1,6,.1,"m")+(it.t==="box"?range("y","띄우기",it.y||0,0,4,.1,"m"):"");
        h+=range("rot","방향",deg(p[2]),-180,180,1,"°")+(it.b?'<button class="pv-b" data-stop="1">움직임 없애기</button>':u<1?'<div class="s">움직이게 하려면 아래 ‘끝’을 누르고 옮겨 주세요.</div>':'')+'<button class="pv-b" data-del="1">지우기</button>'; }
      side.innerHTML=h; bar();
    }
    function bar(){ root.querySelectorAll("[data-at]").forEach(b=>b.classList.toggle("on",!playing&&u===+b.dataset.at)); $(".pv-play").textContent=playing?"❚❚":"▶"; $(".pv-dur input").value=D.dur; $('[data-u="undo"]').disabled=!undo.length; inset.querySelector("span").textContent=big==="free"?"카메라 화면":"무대"; mask.hidden=big==="free"; orb.enabled=big==="free";
      $(".pv-tip").textContent=big==="free"?"끌어서 옮기기 · 주황 점으로 방향 돌리기 · 빈 곳을 끌면 둘러보기 · 휠은 확대":"끌면 카메라가 돌아가요 · 휠은 앞뒤로 · Shift+끌기는 옆으로"; root.classList.toggle("shot",big==="shot"); }
    let last0=copy(D); function save(){ const s=JSON.stringify(D); if(s===JSON.stringify(last0))return; undo.push(last0); if(undo.length>80)undo.shift(); redo=[]; last0=copy(D); opt.onChange&&opt.onChange(copy(D)); bar(); }
    function back(from,to){ if(!from.length)return; to.push(copy(D)); D=from.pop(); last0=copy(D); if(sel!=="cam"&&!cur())sel="cam"; opt.onChange&&opt.onChange(copy(D)); panel(); dirty=true; }
    // 고칠 수 있는 시점은 처음과 끝뿐이다. 중간에서 고치면 가까운 쪽으로 옮겨 간다.
    function snap(){ playing=false; u=u<.5?0:1; dirty=true; bar(); }
    const key=it=>{ if(u===1){ if(!it.b)it.b=it.a.slice(); return it.b; } return it.a; };
    function camKey(){ const c=D.cam; if(u===1){ if(c.move!=="custom"){ const o=c.move==="orbit"; c.b=copy(endCam()); c.move="custom"; c.arc=o; } if(!c.b)c.b=copy(c.a); return c.b; } return c.a; }
    // 옮긴 쪽을 바라보고 걷게 한다. 방향을 직접 돌린 인물은 그대로 둔다.
    function face(it){ if(it.t!=="man"||it.rs||dist(it)<.3)return; const r=Math.atan2(it.b[0]-it.a[0],it.b[1]-it.a[1]); it.a[2]=it.b[2]=r; }
    function add(t){ snap(); const f=orb.target, n=D.items.filter(i=>i.t==="man").length, it={id:nid(),t,a:[Math.round(f.x*2)/2+(D.items.length%3-1)*.8,Math.round(f.z*2)/2,0]};
      if(t==="man")Object.assign(it,{name:"인물 "+(n+1),c:COL.find(c=>!D.items.some(i=>i.c===c))||COL[n%COL.length],h:1.7,pose:"stand"}); else Object.assign(it,{wall:{w:5,h:3,d:.2},door:{w:1.2,h:2.2,d:.2},box:{w:1,h:.8,d:1},col:{w:.5,h:3}}[t]); if(t==="wall")it.a[1]-=2;
      D.items.push(it); sel=it.id; save(); panel(); dirty=true; }
    function del(){ if(!cur())return; D.items=D.items.filter(i=>i.id!==sel); sel="cam"; save(); panel(); dirty=true; }
    function play(){ if(playing)playing=false; else { if(u>=1)u=0; playing=true; } dirty=true; bar(); }

    root.addEventListener("click",e=>{ const b=e.target.closest("button"); if(!b||busy)return; const d=b.dataset;
      if(d.add)add(d.add); else if(d.u)back(undo,redo); else if(d.play)play(); else if(d.at){ playing=false; u=+d.at; dirty=true; panel(); } else if(d.sel){ sel=d.sel; panel(); dirty=true; } else if(d.del)del();
      else if(d.stop){ const it=cur(); delete it.b; save(); panel(); dirty=true; } else if(b===inset){ big=big==="free"?"shot":"free"; if(big==="shot")sel="cam"; size(); panel(); }
      else if(d.set){ if(d.set==="pose")cur().pose=d.v; else if(d.set==="mm")D.cam.mm=+d.v; else { const c=D.cam; if(d.v==="custom"){ if(c.move!=="custom"){ c.arc=c.move==="orbit"; c.b=copy(endCam()); } c.move="custom"; u=1; playing=false; } else { c.move=d.v; delete c.b; delete c.arc; u=0; playing=d.v!=="still"; } } save(); panel(); dirty=true; } });
    root.addEventListener("input",e=>{ const t=e.target, it=cur(); if(t.classList.contains("pv-u")){ playing=false; u=t.value/1000; dirty=true; bar(); return; }
      if(t.dataset.name){ it.name=t.value; const b=side.querySelector('[data-sel="'+it.id+'"]'); if(b)b.lastChild.nodeType===3?b.lastChild.data=t.value:b.append(t.value); dirty=true; return; }
      const r=t.dataset.r; if(!r)return; if(u>0&&u<1&&(r==="cy"||r==="rot"))snap(); const v=+t.value; t.nextElementSibling.textContent=v.toFixed(+t.step<1?1:0)+(r==="rot"?"°":"m"); if(r==="cy")camKey().p[1]=v; else if(r==="rot"){ it.rs=1; if(u===1)key(it)[2]=v*Math.PI/180; else { it.a[2]=v*Math.PI/180; } } else it[r]=v; dirty=true; });
    root.addEventListener("change",e=>{ if(e.target.closest(".pv-dur"))D.dur=Math.max(1,Math.min(30,Math.round(+e.target.value)||5)); if(e.target.classList.contains("pv-u"))panel(); save(); bar(); });

    /* ----- 무대에서 끌기 ----- */
    const ray=new T.Raycaster(); ray.layers.enable(1); const pl=new T.Plane(), v=new T.Vector3(); let drag=null;
    const aimRay=e=>{ const r=cv.getBoundingClientRect(); ray.setFromCamera(new T.Vector2((e.clientX-r.left)/W*2-1,1-(e.clientY-r.top)/Ht*2),free); };
    function pick(){ const own=o=>{ while(o){ if(o===camG)return "cam"; if(o===knob)return "knob"; if(o===tgt)return "tgt"; if(o.userData.id)return o.userData.id; o=o.parent; } return null; };
      const list=[camG]; if(tgt.visible)list.push(tgt); if(ring.visible)list.push(knob); const hs=ray.intersectObjects(list.concat([...objs.values()]),true).map(h=>({k:own(h.object),y:h.point.y,p:h.point})); return hs.find(h=>h.k==="knob"||h.k==="tgt")||hs.find(h=>h.k)||null; }
    cv.addEventListener("pointerdown",e=>{ if(busy)return; if(document.activeElement&&document.activeElement!==document.body)document.activeElement.blur();
      if(big==="shot"){ if(e.button)return; snap(); drag={k:"look",x:e.clientX,y:e.clientY}; cv.setPointerCapture(e.pointerId); return; }
      if(e.button)return; aimRay(e); const h=pick(); if(!h)return; e.stopImmediatePropagation(); snap(); if(h.k!=="knob"&&h.k!=="tgt"){ sel=h.k; panel(); } const c=camAt(u), it=cur(), y=h.k==="knob"?.06:h.p.y; pl.set(new T.Vector3(0,1,0),-y);
      const o=h.k==="cam"?c.p:h.k==="tgt"?c.t:it?[at(it,u)[0],0,at(it,u)[1]]:[0,0,0]; drag={k:h.k,ox:o[0]-h.p.x,oz:o[2]-h.p.z,sx:e.clientX,sy:e.clientY}; cv.setPointerCapture(e.pointerId); dirty=true; },true);
    cv.addEventListener("pointermove",e=>{ if(!drag){ if(big==="free"&&!e.buttons){ aimRay(e); cv.style.cursor=pick()?"grab":""; } return; }
      if(drag.k==="look"){ const dx=e.clientX-drag.x, dy=e.clientY-drag.y; if(!dx&&!dy)return; drag.x=e.clientX; drag.y=e.clientY; const c=camKey(), P=new T.Vector3(...c.p), G=new T.Vector3(...c.t), k=shot.fov*Math.PI/180/bigBox.h;
        if(e.shiftKey){ const L=P.distanceTo(G), m=new T.Vector3(-dx,dy,0).multiplyScalar(k*L).applyQuaternion(shot.quaternion); P.add(m); P.y=Math.max(.1,P.y); G.add(m); }
        else { const f=G.clone().sub(P), L=f.length(); let yaw=Math.atan2(f.x,f.z)+dx*k, pit=Math.asin(Math.max(-1,Math.min(1,f.y/L)))+dy*k; pit=Math.max(-1.4,Math.min(1.4,pit)); G.set(P.x+L*Math.cos(pit)*Math.sin(yaw),P.y+L*Math.sin(pit),P.z+L*Math.cos(pit)*Math.cos(yaw)); } c.p=P.toArray(); c.t=G.toArray(); dirty=true; return; }
      if(!drag.mv&&Math.hypot(e.clientX-drag.sx,e.clientY-drag.sy)<4)return; drag.mv=true; aimRay(e); if(!ray.ray.intersectPlane(pl,v)||v.length()>60)return; const it=cur(), x=v.x+drag.ox, z=v.z+drag.oz;
      if(drag.k==="cam"){ const c=camKey(); c.p[0]=x; c.p[2]=z; } else if(drag.k==="tgt"){ const c=camKey(); c.t[0]=x; c.t[2]=z; } else if(drag.k==="knob"){ const p=at(it,u); let r=Math.atan2(v.x-p[0],v.z-p[1]); const s=Math.PI/12; if(Math.abs(r/s-Math.round(r/s))<.18)r=Math.round(r/s)*s; it.rs=1; if(it.b||u<1)key(it)[2]=r; else it.a[2]=r; }
      else { const k=key(it); k[0]=x; k[1]=z; if(it.b)face(it); } dirty=true; });
    const up=()=>{ if(!drag)return; drag=null; save(); panel(); }; cv.addEventListener("pointerup",up); cv.addEventListener("pointercancel",up);
    let wt=0; cv.addEventListener("wheel",e=>{ if(big!=="shot"||busy)return; e.preventDefault(); snap(); const c=camKey(), P=new T.Vector3(...c.p), G=new T.Vector3(...c.t), f=G.clone().sub(P).normalize().multiplyScalar(-Math.sign(e.deltaY)*.18); P.add(f); if(P.y<.1)return; G.add(f); c.p=P.toArray(); c.t=G.toArray(); dirty=true; clearTimeout(wt); wt=setTimeout(()=>{ if(!dead){ save(); panel(); } },300); },{passive:false});
    function onKey(e){ if(dead||busy||!root.isConnected||!root.offsetParent||/^(TEXTAREA|SELECT)$/.test(e.target.tagName)||e.target.isContentEditable||e.target.tagName==="INPUT"&&e.target.type!=="range")return; const k=e.key.toLowerCase();
      if((e.ctrlKey||e.metaKey)&&k==="z"){ e.preventDefault(); e.shiftKey?back(redo,undo):back(undo,redo); } else if((k==="delete"||k==="backspace")&&cur()){ e.preventDefault(); del(); } else if(k===" "&&e.target.tagName!=="BUTTON"){ e.preventDefault(); play(); } }
    document.addEventListener("keydown",onKey); const ro=new ResizeObserver(size); ro.observe(stage);
    size(); panel(); raf=requestAnimationFrame(loop);

    /* ----- 저장: 그림과 가이드 영상 ----- */
    function out(w){ const c=document.createElement("canvas"), h=2*Math.round(w/ratio/2), r=new T.WebGLRenderer({canvas:c,antialias:true,preserveDrawingBuffer:true}); r.setPixelRatio(1); r.setSize(w,h,false); r.shadowMap.enabled=true; r.shadowMap.type=T.PCFShadowMap;
      return {c,at(k){ syncObjs(); place(k); r.render(S,shot); },end(){ r.dispose(); r.forceContextLoss(); }}; }
    const wide=()=>ratio>=1?1280:2*Math.round(1280*ratio/2);
    function still(k){ const o=out(wide()); try{ o.at(k||0); return o.c.toDataURL("image/jpeg",.92); } finally{ o.end(); dirty=true; } }
    async function record(on){
      if(busy)return null; if(!window.MediaRecorder||!cv.captureStream)throw new Error("이 브라우저는 영상 저장을 지원하지 않아요. 크롬이나 엣지에서 열어 주세요.");
      busy=true; playing=false; let hid=false; const seen=()=>{ if(document.hidden)hid=true; }; document.addEventListener("visibilitychange",seen); const o=out(wide()), type=["video/mp4;codecs=avc1.640028","video/mp4","video/webm;codecs=vp9","video/webm"].find(t=>MediaRecorder.isTypeSupported(t))||"", bits=[];
      try{ o.at(0); const st=o.c.captureStream(24), rec=new MediaRecorder(st,{mimeType:type,videoBitsPerSecond:6e6}); rec.ondataavailable=e=>e.data.size&&bits.push(e.data); const done=new Promise((ok,no)=>{ rec.onstop=ok; rec.onerror=e=>no(e.error||new Error("영상 저장 실패")); }); rec.start();
        await new Promise((ok,no)=>{ const t0=performance.now(), f=()=>{ if(dead||hid){ rec.stop(); no(Object.assign(new Error("저장하는 동안에는 이 화면을 그대로 켜 두세요."),{hid:true})); return; } const s=(performance.now()-t0)/1000; o.at(Math.min(1,s/D.dur)); on&&on(Math.min(1,s/D.dur)); s<D.dur+.12?requestAnimationFrame(f):ok(); }; f(); }); rec.stop(); await done; st.getTracks().forEach(t=>t.stop()); return new Blob(bits,{type:(type||"video/webm").split(";")[0]}); }
      finally{ document.removeEventListener("visibilitychange",seen); o.end(); busy=false; dirty=true; } }
    return {data(){ const d=copy(D); d.view={p:free.position.toArray(),t:orb.target.toArray()}; return d; },still,record,get dur(){return D.dur;},
      destroy(){ dead=true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener("keydown",onKey); orb.dispose(); objs.forEach(drop); drop(H); R.dispose(); R.forceContextLoss(); root.innerHTML=""; root.classList.remove("pv","shot"); }};
  }
  window.Previz={mount,blank};
})();
