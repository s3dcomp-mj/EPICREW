/* 그림에서 색상표 뽑기 (룩 가이드 참고 이미지)
 * EpiPalette.read(이미지 주소) → Promise<{colors:[{hex,share}], tone:{...}} | null>
 * - colors: 대표 색 최대 9개, 어두운 색 → 밝은 색 순서. share = 화면에서 차지하는 비율(0~1).
 *   좁은 면적의 포인트 색(빨간 모자 같은 것)도 남도록, 넓은 면적만 우대하지 않고 색 차이를 함께 본다.
 * - tone: 밝기 분포. 밝기는 눈에 보이는 밝기(CIE L*, 0 검정 ~ 100 순백).
 * 저장하지 않고 그림에서 그때그때 계산한다(같은 그림이면 항상 같은 결과).
 */
(function(){
  var N=9, PX=112;   // 색 칸 수, 계산할 때 줄이는 크기
  var CH=2;          // 색감 차이를 밝기 차이보다 이만큼 크게 본다(어두운 화면의 와인색 같은 포인트가 검정에 묻히지 않게)
  function lin(v){ v/=255; return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4); }
  function f(t){ return t>0.008856?Math.cbrt(t):7.787*t+16/116; }
  function lab(r,g,b){ r=lin(r); g=lin(g); b=lin(b);
    var x=f((0.4124*r+0.3576*g+0.1805*b)/0.95047), y=f(0.2126*r+0.7152*g+0.0722*b), z=f((0.0193*r+0.1192*g+0.9505*b)/1.08883);
    return [116*y-16,CH*500*(x-y),CH*200*(y-z)]; }
  function d2(a,b){ var l=a[0]-b[0],m=a[1]-b[1],n=a[2]-b[2]; return l*l+m*m+n*n; }
  function hex(r,g,b){ return "#"+[r,g,b].map(function(v){ return Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0"); }).join("").toUpperCase(); }

  // 위아래·양옆의 검은 띠(레터박스)는 그림이 아니므로 뺀다. 원래 어두운 화면을 자르지 않게 한쪽 1/4까지만.
  function trim(px,w,h){
    function black(x,y){ var i=(y*w+x)*4; return px[i]<=6&&px[i+1]<=6&&px[i+2]<=6; }
    function row(y){ for(var x=0;x<w;x++)if(!black(x,y))return false; return true; }
    function col(x){ for(var y=0;y<h;y++)if(!black(x,y))return false; return true; }
    var t=0,b=0,l=0,r=0, mh=Math.floor(h/4), mw=Math.floor(w/4);
    while(t<mh&&row(t))t++; while(b<mh&&row(h-1-b))b++; while(l<mw&&col(l))l++; while(r<mw&&col(w-1-r))r++;
    return {x0:l,x1:w-r,y0:t,y1:h-b};
  }

  function fromPixels(px,w,h){
    var box=trim(px,w,h), P=[], x, y, i, k;
    for(y=box.y0;y<box.y1;y++)for(x=box.x0;x<box.x1;x++){ i=(y*w+x)*4; P.push({c:[px[i],px[i+1],px[i+2]],q:lab(px[i],px[i+1],px[i+2])}); }
    var n=P.length; if(!n)return null;
    // 1) 서로 가장 먼 색부터 씨앗 18개 → 가까운 색끼리 묶기(k-means)
    var mean=[0,0,0]; P.forEach(function(p){ for(k=0;k<3;k++)mean[k]+=p.q[k]/n; });
    var C=[mean], near=P.map(function(p){ return d2(p.q,mean); });
    while(C.length<18){ var far=0; for(i=1;i<n;i++)if(near[i]>near[far])far=i; if(near[far]<4)break;
      var s=P[far].q.slice(); C.push(s); for(i=0;i<n;i++)near[i]=Math.min(near[i],d2(P[i].q,s)); }
    var G=[];
    for(var it=0;it<10;it++){
      G=C.map(function(){ return {n:0,q:[0,0,0],c:[0,0,0]}; });
      P.forEach(function(p){ var bi=0,bd=Infinity; for(var j=0;j<C.length;j++){ var d=d2(p.q,C[j]); if(d<bd){bd=d;bi=j;} }
        var g=G[bi]; g.n++; for(k=0;k<3;k++){ g.q[k]+=p.q[k]; g.c[k]+=p.c[k]; } });
      C=G.map(function(g,j){ return g.n?g.q.map(function(v){ return v/g.n; }):C[j]; });
    }
    G=G.filter(function(g){ return g.n; }).map(function(g){ return {n:g.n,q:g.q.map(function(v){ return v/g.n; }),c:g.c.map(function(v){ return v/g.n; })}; });
    // 2) 비슷한 색끼리 합쳐 9칸으로. 합치는 값 = 색 차이 × 면적^0.4 → 아주 작은 티끌은 먼저 사라지고 뚜렷한 포인트 색은 남는다
    function near2(a,b){ return d2(a.q,b.q)<9; }   // 눈으로 구별이 안 되는 색
    while(G.length>1){ var A=0,B=1,best=Infinity;
      for(i=0;i<G.length;i++)for(k=i+1;k<G.length;k++){ var a=G[i],b=G[k], v=near2(a,b)?-1:d2(a.q,b.q)*Math.pow(a.n*b.n/(a.n+b.n)/n,0.4); if(v<best){best=v;A=i;B=k;} }
      if(G.length<=N&&best>=0)break;
      var g1=G[A],g2=G[B],m=g1.n+g2.n, mix=function(u,v){ return u.map(function(z,j){ return (z*g1.n+v[j]*g2.n)/m; }); };
      G[A]={n:m,q:mix(g1.q,g2.q),c:mix(g1.c,g2.c)}; G.splice(B,1); }
    G.sort(function(a,b){ return a.q[0]-b.q[0]; });
    // 밝기 분포
    var L=P.map(function(p){ return p.q[0]; }).sort(function(a,b){ return a-b; });
    function at(q){ return Math.round(L[Math.min(n-1,Math.floor(q*n))]); }
    function part(lo,hi){ return L.filter(function(v){ return v>=lo&&v<hi; }).length/n; }
    return {colors:G.map(function(g){ return {hex:hex(g.c[0],g.c[1],g.c[2]),share:g.n/n}; }),
      tone:{black:at(0.01),low:at(0.1),mid:at(0.5),high:at(0.9),white:at(0.99),
        parts:[part(-1,15),part(15,35),part(35,60),part(60,85),part(85,101)]}};
  }

  function read(src){
    return new Promise(function(res){
      if(!src){ res(null); return; }
      var im=new Image();
      im.onload=function(){ try{
        var W=im.naturalWidth||1,H=im.naturalHeight||1,k=Math.min(1,PX/Math.max(W,H)),w=Math.max(1,Math.round(W*k)),h=Math.max(1,Math.round(H*k));
        var cv=document.createElement("canvas"); cv.width=w; cv.height=h;
        var g=cv.getContext("2d",{willReadFrequently:true}); g.imageSmoothingQuality="high"; g.fillStyle="#000"; g.fillRect(0,0,w,h); g.drawImage(im,0,0,w,h);
        res(fromPixels(g.getImageData(0,0,w,h).data,w,h));
      }catch(e){ console.warn(e); res(null); } };
      im.onerror=function(){ res(null); }; im.src=src;
    });
  }

  // Claude에게 넘길 글(그림 한 장 분량)
  var PART_NAMES=["아주 어두움","어두움","중간","밝음","아주 밝음"];
  function pc(v){ var p=v*100; return p>0&&p<1?"1% 미만":Math.round(p)+"%"; }
  function text(p){
    if(!p)return "";
    var t=p.tone;
    return "색(어두운 → 밝은, 화면 비율): "+p.colors.map(function(c){ return c.hex+" "+pc(c.share); }).join(" · ")+
      "\n밝기 분포: "+t.parts.map(function(v,i){ return PART_NAMES[i]+" "+pc(v); }).join(" · ")+
      "\n밝기(0 검정 ~ 100 순백): 가장 어두운 곳 "+t.black+" · 중간값 "+t.mid+" · 가장 밝은 곳 "+t.white+" · 명암 폭(하위 10%~상위 10%) "+t.low+"~"+t.high;
  }
  window.EpiPalette={read:read,fromPixels:fromPixels,text:text};
})();
