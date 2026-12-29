/* 3D Previz '그림에 맞추기': 컷 그림에서 사람을 찾아 카메라와 마네킹 자리를 계산한다. 그림은 이 컴퓨터 안에서만 쓰고 어디로도 보내지 않는다.
   previz 화면에서 처음 누를 때만 불러온다(js/vendor/match/: onnxruntime-web(MIT) + 사람 찾기 YOLOX-tiny(Apache-2.0) + 관절 MoveNet Thunder(Apache-2.0), 약 37MB, 그다음부터는 저장된 것을 쓴다).
   const M=await PvMatch.load();
   const P=await M.people(그림, {ratio, max})  → [{box:[x0,y0,x1,y1], kp:[[x,y,점수]×17], score, look}]  자리는 화면(ratio) 안 0~1
   PvMatch.solve(P, {ratio, heights})          → {mm, cam:{y,pitch}, men:[{x,z,r,pose}], err}  카메라는 (0,y,0)에서 -z쪽을 봄
   PvMatch.locate(그림, P, {…})                → 블렌더 공간 안에서 이 그림을 찍은 자리(아래 설명)
   PvMatch.names(P, 시트들)                    → 옷 색으로 짝지은 인물 번호(시트 순서) 목록 */
(function(){
  const DIR="../js/vendor/match/", HEAD=5;   // 관절 0~4 = 코·눈·귀
  let ready=null;
  function script(src){ return new Promise((ok,no)=>{ const s=document.createElement("script"); s.src=src; s.onload=ok; s.onerror=()=>no(new Error("load "+src)); document.head.appendChild(s); }); }
  function load(){ return ready||(ready=(async()=>{
    if(!window.ort)await script(DIR+"ort.wasm.min.js"); const at=f=>new URL(DIR+f,document.baseURI).href;
    ort.env.wasm.numThreads=1; ort.env.wasm.wasmPaths={mjs:at("ort-wasm-simd-threaded.mjs"),wasm:at("ort-wasm-simd-threaded.wasm")};
    const [person,pose]=await Promise.all(["person.onnx","pose.onnx"].map(async f=>{ const r=await fetch(at(f)); if(!r.ok)throw new Error("load "+f); return r.arrayBuffer(); }));
    const A=await ort.InferenceSession.create(person), B=await ort.InferenceSession.create(pose); return {people:(im,o)=>people(A,B,im,o||{})};
  })().catch(e=>{ ready=null; throw e; })); }
  const canvas=(w,h)=>{ const c=document.createElement("canvas"); c.width=w; c.height=h; return c; }, ctx=c=>c.getContext("2d",{willReadFrequently:true});
  const breathe=()=>new Promise(r=>setTimeout(r,0));

  /* ----- 사람과 관절 찾기 ----- */
  async function people(A,B,im,o){
    const iw=im.naturalWidth||im.width, ih=im.naturalHeight||im.height, ratio=o.ratio||iw/ih, w=Math.min(iw,ih*ratio), h=w/ratio, k=Math.max(1280,Math.min(1600,w))/w, W=Math.round(w*k), H=Math.round(h*k);   // 화면비가 다른 그림은 가운데를 쓴다(앱이 보여 주는 대로)
    const c=canvas(W,H), g=ctx(c); g.drawImage(im,(w-iw)/2*k,(h-ih)/2*k,iw*k,ih*k); const d=g.getImageData(0,0,W,H), p=d.data, raw=new Uint8ClampedArray(p);
    // 어두운 그림은 밝게 올려야 사람이 잘 찾아진다
    let s=0; for(let i=0;i<p.length;i+=4)s+=p[i]+p[i+1]+p[i+2]; s/=p.length/4*765; const gm=Math.max(.45,Math.min(1,Math.log(.42)/Math.log(Math.max(.02,Math.min(.9,s))))), L=Array.from({length:256},(_,i)=>255*Math.pow(i/255,gm)); for(let i=0;i<p.length;i+=4){ p[i]=L[p[i]]; p[i+1]=L[p[i+1]]; p[i+2]=L[p[i+2]]; } g.putImageData(d,0,0); await breathe();
    const N=416, r=Math.min(N/W,N/H), q=canvas(N,N), qg=ctx(q); qg.fillStyle="#727272"; qg.fillRect(0,0,N,N); qg.imageSmoothingQuality="high"; qg.drawImage(c,0,0,W*r,H*r); const a=qg.getImageData(0,0,N,N).data, x=new Float32Array(3*N*N); for(let i=0,n=N*N;i<n;i++){ x[i]=a[i*4+2]; x[n+i]=a[i*4+1]; x[2*n+i]=a[i*4]; }
    const y=(await A.run({images:new ort.Tensor("float32",x,[1,3,N,N])})).output.data, all=[]; let j=0;
    [8,16,32].forEach(t=>{ const n=N/t; for(let v=0;v<n;v++)for(let u=0;u<n;u++,j+=85){ const sc=y[j+4]*y[j+5]; if(sc<.25)continue; const cx=(y[j]+u)*t/r, cy=(y[j+1]+v)*t/r, bw=Math.exp(y[j+2])*t/r, bh=Math.exp(y[j+3])*t/r; all.push({s:sc,b:[Math.max(0,cx-bw/2),Math.max(0,cy-bh/2),Math.min(W,cx+bw/2),Math.min(H,cy+bh/2)]}); } });
    const area=b=>(b[2]-b[0])*(b[3]-b[1]), hit=(m,n)=>Math.max(0,Math.min(m[2],n[2])-Math.max(m[0],n[0]))*Math.max(0,Math.min(m[3],n[3])-Math.max(m[1],n[1])); let got=[];
    all.sort((m,n)=>n.s-m.s).forEach(m=>{ if(!got.some(n=>{ const i=hit(m.b,n.b); return i/(area(m.b)+area(n.b)-i)>.5; }))got.push(m); });
    got=got.filter(m=>m.b[3]-m.b[1]>H*.1);
    got.sort((m,n)=>n.s*Math.sqrt(area(n.b))-m.s*Math.sqrt(area(m.b))); got=got.slice(0,8); let out=[];
    for(const m of got){ await breathe(); const [x0,y0,x1,y1]=m.b, z=Math.max(x1-x0,y1-y0)*1.2, ox=(x0+x1-z)/2, oy=(y0+y1-z)/2, e=canvas(256,256), eg=ctx(e); eg.imageSmoothingQuality="high"; eg.drawImage(c,ox,oy,z,z,0,0,256,256); const f=eg.getImageData(0,0,256,256).data, I=new Int32Array(256*256*3); for(let i=0;i<65536;i++){ I[i*3]=f[i*4]; I[i*3+1]=f[i*4+1]; I[i*3+2]=f[i*4+2]; }
      const res=await B.run({[B.inputNames[0]]:new ort.Tensor("int32",I,[1,256,256,3])}), K=res[B.outputNames[0]].data, kp=[]; for(let i=0;i<17;i++)kp.push([(ox+K[i*3+1]*z)/W,(oy+K[i*3]*z)/H,K[i*3+2]]);
      out.push({box:[x0/W,y0/H,x1/W,y1/H],score:m.s,kp,look:look(raw,W,H,m.b,kp)}); }
    const same=(m,n)=>{ const z=Math.min(m.box[3]-m.box[1],n.box[3]-n.box[1]), d=[0,1,2,3,4,5,6].filter(i=>m.kp[i][2]>.3&&n.kp[i][2]>.3).map(i=>Math.hypot((m.kp[i][0]-n.kp[i][0])*ratio,m.kp[i][1]-n.kp[i][1])).sort((a,b)=>a-b); return d.length>2&&d[d.length>>1]<z*.12; };
    for(let i=out.length-1;i>0;i--)if(out.slice(0,i).some(m=>same(m,out[i])))out.splice(i,1);   // 한 사람을 두 번 찾은 것
    // 희미하게 찾은 것은 얼굴·어깨가 보일 때만 쓴다. 손이나 물건만 찾은 그림이면 사람이 없는 것으로 본다.
    const seen=m=>m.kp.slice(0,7).filter(k=>k[2]>.3).length; out=out.filter(m=>m.score>=.55||seen(m)>3); if(!out.some(m=>seen(m)>2))return [];
    out=out.slice(0,o.max||8);   // 거울에 비친 모습처럼 작은 것부터 뺀다
    return out.sort((m,n)=>m.box[0]+m.box[2]-n.box[0]-n.box[2]);
  }
  // 몸통 옷 색(가운데 값)
  function look(p,W,H,b,kp){
    const S=[5,6].map(i=>kp[i]), ok=S.every(s=>s[2]>.3), hy=[11,12].filter(i=>kp[i][2]>.3).map(i=>kp[i][1]*H), bw=b[2]-b[0], bh=b[3]-b[1]; let x0=b[0]+bw*.3, x1=b[2]-bw*.3, y0=b[1]+bh*.3, y1=b[1]+bh*.55;
    if(ok){ const l=Math.min(S[0][0],S[1][0])*W, r=Math.max(S[0][0],S[1][0])*W, m=(l+r)/2, w=Math.max(r-l,bw*.25); x0=m-w*.42; x1=m+w*.42; y0=(S[0][1]+S[1][1])/2*H; y1=hy.length?Math.max(...hy):y0+w*1.2; }
    const C=[[],[],[]]; for(let i=0;i<24;i++)for(let j=0;j<24;j++){ const x=Math.round(x0+(x1-x0)*i/23), y=Math.round(y0+(y1-y0)*j/23); if(x<0||y<0||x>=W||y>=H)continue; const q=(y*W+x)*4; for(let k=0;k<3;k++)C[k].push(p[q+k]); }
    return C[0].length?C.map(a=>a.sort((m,n)=>m-n)[a.length>>1]):null;
  }

  /* ----- 카메라와 자리 계산 ----- */
  // 마네킹의 관절 자리(키 1.7m, +z가 앞, +x가 왼손). previz.js의 man()과 poseMan()에서 온 값
  const side=(x,y,z)=>[[x,y,z],[-x,y,z]];
  const BODY={stand:[[0,1.645,.125],...side(.035,1.68,.1),...side(.09,1.65,-.005),...side(.2,1.42,0),null,null,null,null,...side(.095,.88,0),...side(.095,.46,0),...side(.095,.05,0)]};
  BODY.sit=BODY.stand.map((p,i)=>!p?null:i<13?[p[0],p[1]-.4,p[2]]:i<15?[p[0],.45,.42]:[p[0],.05,.44]);
  const TOP=1.78, MM=[24,35,50,85];
  function solve(P,o){
    const ratio=o.ratio, Hs=P.map((q,i)=>(o.heights&&o.heights[i]||1.7)/1.7);
    // 잴 점: 가로 = 화면 폭 1, 세로도 같은 단위
    const hip=P.map(p=>[11,12].some(j=>p.kp[j][2]>.35&&p.kp[j][1]<1));   // 골반이 안 보이면 다리로 찾은 것은 손이나 물건이다
    const obs=P.map((p,i)=>{ const [x0,y0,x1,y1]=p.box, big=Math.max(x1-x0,(y1-y0)/ratio), sg=.075*big, pts=[]; p.kp.forEach((k,j)=>{ if(BODY.stand[j]&&(j<13||hip[i])&&k[2]>(j>10?.4:.3)&&k[0]>-.02&&k[0]<1.02&&k[1]>-.02&&k[1]<1.02)pts.push([j,k[0]-.5,(.5-k[1])/ratio,Math.min(1,k[2]*1.3)*(j<HEAD?.7:1)/sg]); });
      return {pts,top:y0>.015?(.5-y0)/ratio:null,bot:y1<.985?(.5-y1)/ratio:null,cx:(x0+x1)/2-.5,bw:x1-x0,cut:x0<.01||x1>.99,side:pts.length<4&&(x0<.01)!==(x1>.99)?(x1>.99?[1,x0-.5]:[-1,x1-.5]):null,w:.5/sg,wx:(pts.length<4?.6:.12)/sg}; });
    const legs=P.map((p,i)=>hip[i]&&[13,14,15,16].filter(j=>p.kp[j][2]>.35).length>1);
    function res(i,cam,F,m,pose,out){ // 한 사람의 어긋난 정도
      const [y,ph]=cam, z=-Math.exp(m[1]), x=m[0]*-z, r=m[2], B=BODY[pose], sp=Math.sin(ph), cp=Math.cos(ph), cr=Math.cos(r), sr=Math.sin(r), H=Hs[i], O=obs[i];
      const put=(a,b,c)=>{ const X=x+(a*cr+c*sr)*H, Y=b*H-y, Z=z+(c*cr-a*sr)*H, d=Math.max(.12,Y*sp-Z*cp); return [F*X/d,F*(Y*cp+Z*sp)/d]; };
      const e=v=>{ const a=Math.abs(v); out.push(a<2?v:Math.sign(v)*2*Math.sqrt(a-1)); };   // 크게 틀린 관절 하나에 끌려가지 않게
      O.pts.forEach(([j,u,v,w])=>{ const q=put(...B[j]); e((q[0]-u)*w); e((q[1]-v)*w); });
      if(O.top!=null)e((put(0,TOP-(pose==="sit"?.4:0),0)[1]-O.top)*O.w*(O.side?.25:1)); if(O.bot!=null)e((put(0,0,0)[1]-O.bot)*O.w*.6); const q=put(0,O.pts.length<4?1.5:1.2,0); if(!O.side)e((q[0]-O.cx)*O.wx);
      if(O.top==null&&O.pts.length<4)e((put(0,TOP,0)[1]-.5/ratio-.02)*O.w*.5); if(O.pts.length<4){ const a=put(.25*cr,1.3,.25*sr), b=put(-.25*cr,1.3,-.25*sr), g=Math.abs(a[0]-b[0])-O.bw*1.05; e((O.cut?Math.min(0,g):g)*O.w); if(O.side){ const d=-O.side[0]*.17; e((put(d*cr,1.45,d*sr)[0]-O.side[1])*O.w); out.push(Math.max(0,-.2-m[1])*9); }   // 화면 가장자리에 걸친 사람(어깨 너머)은 안쪽 가장자리를 맞춘다
      out.push(Math.sin((r-Math.PI)/2)*3); }   // 관절이 안 보이면 몸 폭으로 거리를 잡고, 얼굴이 없으니 뒷모습으로 본다
      out.push(m[1]>3?(m[1]-3)*9:m[1]<-.8?(-.8-m[1])*9:0);   // 너무 멀거나 카메라에 겹치지 않게
    }
    const prior=(c,mm)=>[(c[0]-1.55)/.45,c[1]/.2,Math.log(mm/40)/.45,c[0]<.25?(.25-c[0])*12:0,Math.abs(c[1])>1.1?(Math.abs(c[1])-1.1)*12:0], sum=a=>a.reduce((s,v)=>s+v*v,0);
    function one(i,cam,F,pose){ let best=null; const O=obs[i]; for(let d=-1;d<=3;d+=.25)for(let k=0;k<12;k++){ const m=[O.cx/F,d,k*Math.PI/6], out=[]; res(i,cam,F,m,pose,out); const s=sum(out); if(!best||s<best.s)best={s,m}; } return best; }
    function fit(cam,men,poses,mm){ const F=mm/36, n=2+men.length*3; let v=[...cam,...[].concat(...men)], lam=.01; const un=v=>[v.slice(0,2),men.map((_,i)=>v.slice(2+i*3,5+i*3))];
      const all=v=>{ const [c,M]=un(v), out=prior(c,mm); M.forEach((m,i)=>res(i,c,F,m,poses[i],out)); return out; }; let R=all(v), S=sum(R);
      for(let it=0;it<40;it++){ const J=v.map((x,j)=>{ const h=1e-4, w=v.slice(); w[j]+=h; return all(w).map((q,i)=>(q-R[i])/h); }), A=J.map(a=>J.map(b=>a.reduce((s,q,i)=>s+q*b[i],0))), g=J.map(a=>-a.reduce((s,q,i)=>s+q*R[i],0)); let ok=false, gain=0;
        for(let t=0;t<7;t++){ const dv=lin(A.map((a,i)=>a.map((q,j)=>i===j?q*(1+lam)+1e-9:q)),g), w=v.map((x,i)=>x+Math.max(-.5,Math.min(.5,dv[i]))), Q=all(w), s=sum(Q); if(s<S){ gain=S-s; v=w; R=Q; S=s; lam=Math.max(1e-6,lam/4); ok=true; break; } lam*=5; } if(!ok||gain<1e-4*S)break; }
      const [c,M]=un(v); return {S,cam:c,men:M,poses,mm}; }
    let best=null; MM.forEach(mm=>[[2.6,-.5],[1.7,-.12],[1.4,.05],[.7,.3]].forEach(cam=>{ const f=fit(cam,P.map((_,i)=>one(i,cam,mm/36,"stand").m),P.map(()=>"stand"),mm); if(!best||f.S<best.S)best=f; }));
    // 다리가 보이는 사람은 앉은 모습이 훨씬 잘 맞을 때만 앉힌다
    const own=(f,i)=>{ const out=[]; res(i,f.cam,f.mm/36,f.men[i],f.poses[i],out); return sum(out); };
    P.forEach((_,i)=>{ if(!legs[i])return; const ps=best.poses.slice(), m=best.men.slice(); ps[i]="sit"; m[i]=one(i,best.cam,best.mm/36,"sit").m; const f=fit(best.cam,m,ps,best.mm); if(f.S<best.S&&own(f,i)<own(best,i)*.45&&own(best,i)>8)best=f; });
    return {mm:best.mm,own:best.men.map((_,i)=>Math.round(own(best,i))),err:best.S/P.length,cam:{y:Math.max(.1,best.cam[0]),pitch:best.cam[1]},men:best.men.map((m,i)=>{ const d=Math.exp(m[1]); return {x:m[0]*d,z:-d,r:m[2],pose:best.poses[i]}; })};
  }
  function lin(A,b){ const n=b.length; A=A.map((a,i)=>a.concat(b[i])); for(let i=0;i<n;i++){ let p=i; for(let j=i+1;j<n;j++)if(Math.abs(A[j][i])>Math.abs(A[p][i]))p=j; [A[i],A[p]]=[A[p],A[i]]; if(Math.abs(A[i][i])<1e-12)A[i][i]=1e-12; for(let j=i+1;j<n;j++){ const f=A[j][i]/A[i][i]; if(f)for(let k=i;k<=n;k++)A[j][k]-=f*A[i][k]; } } const x=[]; for(let i=n-1;i>=0;i--){ let s=A[i][n]; for(let k=i+1;k<n;k++)s-=A[i][k]*x[k]; x[i]=s/A[i][i]; } return x; }

  /* ----- 누가 누구인지: 인물 시트의 옷 색과 견준다 ----- */
  // looks = 시트마다 옷 색([r,g,b] 또는 null). 조명 색이 달라도 되게 서로의 차이만 본다.
  function names(P,looks){
    const f=c=>{ const l=v=>Math.log(4+v), [r,g,b]=c.map(l); return [(r+g+b)/3,(r-b)*1.6,(g-(r+b)/2)*1.6]; }, n=P.length, m=looks.length; if(!n||!m||P.some(p=>!p.look)||looks.some(l=>!l))return null;
    const a=P.map(p=>f(p.look)), b=looks.map(f), mean=A=>[0,1,2].map(k=>A.reduce((s,v)=>s+v[k],0)/A.length); let best=null; const pick=[];
    (function go(i){ if(i===Math.min(n,m)){ const B=pick.map(j=>b[j]), ma=mean(a.slice(0,B.length)), mb=mean(B), s=B.reduce((q,v,k)=>q+[0,1,2].reduce((t,c)=>t+Math.pow((a[k][c]-ma[c])-(v[c]-mb[c]),2),0),0); if(!best||s<best.s)best={s,pick:pick.slice()}; return; } for(let j=0;j<m;j++)if(!pick.includes(j)){ pick.push(j); go(i+1); pick.pop(); } })(0);
    return best.pick;
  }
  /* ----- 블렌더 공간 안에서 이 그림을 찍은 자리 찾기 -----
     solve로 구한 카메라·인물 묶음을 공간 여기저기에 놓아 보고, 배경(선의 방향과 밝고 어두운 곳)이 그림과 가장 닮은 자리를 고른다.
     카메라 자리마다 네 방향을 한 번만 그려 두고(pano), 방향을 돌려 보는 것은 그 그림에서 꺼내 쓴다. 인물이 있는 곳은 견주지 않는다.
     o = {ratio, fit, room:[x0,x1,z0,z1], near:[x,z] 인물들이 원래 있던 곳, yaws 파일 속 카메라들의 방향(같은 장면은 비슷한 쪽에서 찍는다), size 한 면 크기, pano([[x,z],…]) → [밝기(0~255) 배열], free(카메라 [x,z], 방향, 자세히) 인물이 설 수 있는 자리인지}
     → {x,z,yaw,score}  yaw = solve의 -z쪽을 y축으로 돌린 각도 */
  const VW=48;
  function feature(L,ok,w,h){ // 선의 방향(8x8칸쯤으로 번지게)과 밝기
    const n=w*h, a=new Float32Array(n), b=new Float32Array(n), l=new Float32Array(n), m=new Float32Array(n);
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){ const i=y*w+x; if(!ok[i]||!ok[i-1]||!ok[i+1]||!ok[i-w]||!ok[i+w])continue; const gx=L[i+1]-L[i-1], gy=L[i+w]-L[i-w], g=Math.hypot(gx,gy); m[i]=1; l[i]=L[i]; if(g<1e-3)continue; const k=Math.sqrt(g)/(g*g); a[i]=(gx*gx-gy*gy)*k; b[i]=2*gx*gy*k; }
    const t=new Float32Array(n), blur=(v,r)=>{ for(let y=0;y<h;y++){ let s=0; for(let x=-r;x<w;x++){ if(x+r<w)s+=v[y*w+x+r]; if(x-r-1>=0)s-=v[y*w+x-r-1]; if(x>=0)t[y*w+x]=s; } } for(let x=0;x<w;x++){ let s=0; for(let y=-r;y<h;y++){ if(y+r<h)s+=t[(y+r)*w+x]; if(y-r-1>=0)s-=t[(y-r-1)*w+x]; if(y>=0)v[y*w+x]=s; } } };
    blur(a,2); blur(b,2); blur(l,2); blur(m,2); for(let i=0;i<n;i++)l[i]=m[i]>1?l[i]/m[i]:0; return {a,b,l,m};
  }
  // 닮은 정도. 밋밋한 벽만 보이는 곳은 밝기가 닮아도 낮게 친다
  function alike(p,q,n){ let ab=0,aa=0,bb=0,c=0,sp=0,sq=0,pp=0,qq=0,pq=0; for(let i=0;i<n;i++){ if(!(p.m[i]>1&&q.m[i]>1))continue; ab+=p.a[i]*q.a[i]+p.b[i]*q.b[i]; aa+=p.a[i]*p.a[i]+p.b[i]*p.b[i]; bb+=q.a[i]*q.a[i]+q.b[i]*q.b[i]; c++; const x=p.l[i], y=q.l[i]; sp+=x; sq+=y; pp+=x*x; qq+=y*y; pq+=x*y; }
    if(c<n*.06)return null; const vp=Math.max(0,pp-sp*sp/c), vq=Math.max(0,qq-sq*sq/c); return ab/Math.sqrt(aa*bb+1e-6)+.6*(pq-sp*sq/c)/Math.sqrt(vp*vq+1e-6)*Math.min(1,Math.sqrt(vq/c)/.3); }
  async function locate(im,P,o){
    const {ratio,fit,room,near,size:N}=o, w=VW, h=Math.round(w/ratio), n=w*h, iw=im.naturalWidth, ih=im.naturalHeight, cw=Math.min(iw,ih*ratio), ch=cw/ratio;
    const c=canvas(w*4,h*4), g=ctx(c); g.imageSmoothingQuality="high"; g.drawImage(im,(iw-cw)/2,(ih-ch)/2,cw,ch,0,0,w*4,h*4); const px=g.getImageData(0,0,w*4,h*4).data, L=new Float32Array(n), ok=new Uint8Array(n).fill(1);
    for(let y=0;y<h*4;y++)for(let x=0;x<w*4;x++){ const i=(y*w*4+x)*4; L[(y>>2)*w+(x>>2)]+=(px[i]*.3+px[i+1]*.59+px[i+2]*.11)/16; } for(let i=0;i<n;i++)L[i]=Math.log(6+L[i]);
    P.forEach(({box:b})=>{ for(let y=0;y<h;y++)for(let x=0;x<w;x++)if((x+.5)/w>b[0]-.015&&(x+.5)/w<b[2]+.015&&(y+.5)/h>b[1]-.02&&(y+.5)/h<b[3]+.02)ok[y*w+x]=0; });
    const pic=feature(L,ok,w,h), cp=Math.cos(fit.cam.pitch), sp=Math.sin(fit.cam.pitch), az=new Float32Array(n), el=new Float32Array(n);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){ const i=y*w+x, u=((x+.5)/w-.5)*36/fit.mm, v=(.5-(y+.5)/h)*36/ratio/fit.mm, Y=v*cp+sp, Z=-(cp-v*sp); az[i]=Math.atan2(u,-Z); el[i]=Y/Math.hypot(u,Z); }
    const V=new Float32Array(n), K=new Uint8Array(n), Q=Math.PI/2;
    function look(F,yaw){ for(let i=0;i<n;i++){ if(!ok[i]){ K[i]=0; continue; } const a=az[i]-yaw, k=Math.round(a/Q), d=a-k*Q, fx=Math.tan(d), fy=el[i]/Math.cos(d), f=((k%4)+4)%4; if(Math.abs(fy)>=1){ K[i]=0; continue; } K[i]=1; V[i]=F[(f*N+Math.min(N-1,((1-fy)/2*N)|0))*N+Math.min(N-1,((fx+1)/2*N)|0)]; } return alike(pic,feature(V,K,w,h),n); }
    const mid=fit.men.reduce((s,m)=>[s[0]+m.x/fit.men.length,s[1]+m.z/fit.men.length],[0,0]), rot=(x,z,y)=>[x*Math.cos(y)+z*Math.sin(y),z*Math.cos(y)-x*Math.sin(y)];
    const score=(F,p,yaw)=>{ if(!o.free(p,yaw))return null; const s=look(F,yaw); if(s==null)return null; const m=rot(mid[0],mid[1],yaw), d=near?Math.hypot(p[0]+m[0]-near[0],p[1]+m[1]-near[1]):0; const a=o.yaws&&o.yaws.length?Math.min(...o.yaws.map(q=>Math.acos(Math.max(-1,Math.min(1,Math.cos(yaw-q)))))):0; return s-.1*Math.max(0,d-1)-.7*Math.max(0,Math.min(1.2,a-.2)); };
    const lg=F=>{ for(let i=0;i<F.length;i++)F[i]=Math.log(6+F[i]); return F; }, scan=async(ps,yaws)=>{ const out=[]; for(let i=0;i<ps.length;i+=32){ const part=ps.slice(i,i+32), Fs=(await o.pano(part)).map(lg); part.forEach((p,j)=>yaws(p).forEach(y=>{ const s=score(Fs[j],p,y); if(s!=null)out.push({x:p[0],z:p[1],yaw:y,score:s}); })); await breathe(); } return out.sort((a,b)=>b.score-a.score); };
    const far=Math.hypot(...mid)+3.5, ps=[], sx=Math.max(.5,(room[1]-room[0])/24), sz=Math.max(.5,(room[3]-room[2])/40); for(let x=room[0]+.3;x<=room[1]-.3+1e-6;x+=sx)for(let z=room[2]+.3;z<=room[3]-.3+1e-6;z+=sz)if(!near||Math.hypot(x-near[0],z-near[1])<far)ps.push([x,z]);
    const all=Array.from({length:60},(_,i)=>i*Math.PI/30); let top=[]; (await scan(ps,()=>all)).some(c=>{ if(!top.some(t=>Math.hypot(t.x-c.x,t.z-c.z)<.8&&Math.cos(t.yaw-c.yaw)>.95)&&o.free([c.x,c.z],c.yaw,true))top.push(c); return top.length>=8; });
    for(const [step,turn] of [[.25,.07],[.12,.035],[.06,.0175]]){ const next=[]; for(const t of top){ const q=[]; for(let i=-1;i<2;i++)for(let j=-1;j<2;j++)q.push([t.x+i*step,t.z+j*step]); const r=await scan(q,()=>[-2,-1,0,1,2].map(k=>t.yaw+k*turn)); next.push(r.find(c=>c.score>=t.score&&o.free([c.x,c.z],c.yaw,true))||t); } top=next.sort((a,b)=>b.score-a.score).slice(0,step>.2?4:2); if(!top.length)break; }
    return top[0]||null;
  }
  window.PvMatch={load,solve,names,locate};
})();
