/* 시나리오 편집기: 글을 문단(줄) 단위로 보여 준다 (2026-12-22)
   글 자체는 예전처럼 보통 글자열 하나다. 문단 모양(제목·지문·대사·주석·구분선)은 화면에서만 입히고 글에는 아무것도 더하지 않는다.
   - 장면 제목(S#1. …) : 굵고 조금 크게, 앞 장면과 넓게 띄움
   - 대사(이름 : 말)    : 들여쓰기, 긴 대사의 둘째 줄은 말이 시작한 자리에 맞춤
   - 지문과 대사 사이   : 글에 빈 줄이 없어도 띄워 보임
   예전에는 투명한 글칸 위에 보이는 글을 겹쳐서, 줄마다 모양을 다르게 하면 커서가 어긋났다.
   지금은 보이는 글을 바로 고치므로(contenteditable) 줄마다 크기·굵기·들여쓰기가 달라도 커서가 맞는다.
   앱의 다른 코드가 그대로 쓰도록 textarea처럼 value·selectionStart·selectionEnd·disabled·focus()를 갖춘다. */
(function(){
  "use strict";
  const HEAD=/^\s*(?:s\s*#?\s*\d+|#\s*\d+|장면\s*\d+|씬\s*\d+)/i;
  const isHead=l=>HEAD.test(l), isNote=l=>/^\s*※/.test(l), isDiv=l=>/^[\s\-─—_]{3,}$/.test(l)&&/[-─—_]/.test(l);
  // "이름 : 말", "이름(감정): 말". 이름은 10자·두 낱말까지. '컷:'이나 '자막:' 같은 표시는 대사가 아니라 지문으로 둔다.
  const SAY=/^(\s*)([^\s:：()（）\[\]'"]{1,10}(?: [^\s:：()（）\[\]'"]{1,8})?)\s*(?:[(（][^)）]*[)）])?\s*[:：]\s*/;
  const NOT_NAME=/^(컷|칸|샷|쪽지|편지|문자|자막|화면|제목|부제|로그라인|시놉시스|기획 ?의도|장르|형식|시간|장소|때|곳|등장 ?인물|인물|음악|효과음|소리|TV|SE|BGM|CUT)$/i;
  const NAME_ONLY=/^\s*[가-힣A-Za-z0-9]{1,8}(?: [가-힣A-Za-z0-9]{1,6})?\s*$/;
  function sayPrefix(l){ const m=SAY.exec(l); if(!m||NOT_NAME.test(m[2])||/\d$/.test(m[2])&&/^\d/.test(l.slice(m[0].length)))return ""; return m[0]; }

  // 줄마다 모양을 정한다: head 제목 / body 지문 / dlg 대사 / note 주석 / hr 구분선 / blank 빈 줄. pre = 둘째 줄을 맞출 앞부분("이름 : ")
  function classify(lines){
    const count={}; lines.forEach(l=>{ if(NAME_ONLY.test(l)){ const k=l.trim(); count[k]=(count[k]||0)+1; } });
    const anyHead=lines.some(isHead); let started=!anyHead, block=false, hang="";
    return lines.map((l,i)=>{
      const o={k:"body",pre:""};
      if(!l.trim()){ block=false; hang=""; o.k="blank"; return o; }
      if(isHead(l)){ started=true; block=false; hang=""; o.k="head"; return o; }
      if(isDiv(l)){ block=false; o.k="hr"; return o; }
      if(isNote(l)){ o.k="note"; return o; }
      const pre=started?sayPrefix(l):"";
      if(pre){ block=false; hang=pre; o.k="dlg"; o.pre=pre; return o; }
      if(block){ o.k="dlg"; return o; }
      if(/^(\t| {2,})/.test(l)){ o.k="dlg"; o.under=/^\t/.test(l)?hang:""; o.pre=/^ /.test(l)?/^ */.exec(l)[0]:""; return o; }
      hang="";
      // 이름만 한 줄에 쓰고 다음 줄부터 말이 오는 방식
      const nx=lines[i+1]||"", pv=i?lines[i-1]:"";
      if(started&&NAME_ONLY.test(l)&&nx.trim()&&!isHead(nx)&&(!pv.trim()||isHead(pv))&&(/^\s*[(（]/.test(nx)||count[l.trim()]>1)){ block=true; o.k="dlg"; }
      return o;
    });
  }

  function init(el){
    el.classList.add("scr"); el.setAttribute("contenteditable","true"); el.setAttribute("role","textbox"); el.setAttribute("aria-multiline","true");
    let text=null, composing=false, dim=null, folds=null, stick=-1, cur={t:"",s:0,e:0}, undo=[], redo=[], group="", groupAt=0, tail=-1, off=false;
    const ctx=document.createElement("canvas").getContext("2d"); let mFont="", mCache={};

    /* ----- 글 ↔ 줄 ----- */
    const newLine=t=>{ const d=document.createElement("div"); d.className="ln"; if(t)d.textContent=t; else d.appendChild(document.createElement("br")); return d; };
    // 줄 하나 = 글자 조각들. 대사 줄은 앞의 이름과 쌍점만 span으로 감싼다(색·간격용). 글은 그대로라 textContent가 곧 그 줄의 글이다
    const okPart=n=>n.nodeType===3||n.nodeName==="SPAN"&&/^(nm|cl)$/.test(n.className)&&!n.hasAttribute("style")&&n.childNodes.length===1&&n.firstChild.nodeType===3;
    const okLine=d=>d.nodeType===1&&d.tagName==="DIV"&&!(d.textContent.includes("\n"))&&
      (d.childNodes.length===1&&d.firstChild.nodeName==="BR"||d.childNodes.length>0&&[...d.childNodes].every(okPart));
    // 이름·쌍점·말로 나눈다. 이미 그 모양이면 건드리지 않는다(한글 조합이 끊기지 않게). 바꿨으면 true
    function split(d,pre){
      const t=d.textContent, m=/^(\s*\S.*?)(\s*[:：])\s*$/.exec(pre), want=m&&t.startsWith(m[0])?[m[1],m[2],t.slice(m[1].length+m[2].length)]:null, c=d.childNodes;
      if(want?(c.length===(want[2]?3:2)&&c[0].className==="nm"&&c[0].textContent===want[0]&&c[1].className==="cl"&&c[1].textContent===want[1]):![...c].some(n=>n.nodeName==="SPAN"))return false;
      const sp=(k,x)=>{ const e=document.createElement("span"); e.className=k; e.textContent=x; return e; };
      if(want)d.replaceChildren(sp("nm",want[0]),sp("cl",want[1]),...(want[2]?[document.createTextNode(want[2])]:[])); else d.replaceChildren(t?document.createTextNode(t):document.createElement("br"));
      return true;
    }
    // 브라우저가 줄 안에 다른 태그를 만들어 넣었을 때: 들어 있는 글만 줄로 풀어낸다
    function readNode(n){
      let out="";
      (function walk(x,top){
        if(x.nodeType===3){ out+=x.data; return; }
        if(x.nodeName==="BR"){ if(x.nextSibling||!x.previousSibling&&top!==x.parentNode)out+="\n"; return; }
        if(x!==top&&/^(DIV|P)$/.test(x.nodeName)&&x.previousSibling)out+="\n";
        x.childNodes.forEach(c=>walk(c,top));
      })(n,n);
      return out;
    }
    const readAll=()=>[...el.childNodes].map(n=>okLine(n)?n.textContent:n.nodeName==="BR"?"":readNode(n)).join("\n");
    function getText(){ if(text==null)text=readAll(); return text; }
    function render(t){
      const L=t.split("\n"), ch=[...el.childNodes], same=(d,l)=>okLine(d)&&d.textContent===l;
      let a=0; while(a<L.length&&a<ch.length&&same(ch[a],L[a]))a++;
      let b=0; while(b<L.length-a&&b<ch.length-a&&same(ch[ch.length-1-b],L[L.length-1-b]))b++;
      const at=ch[ch.length-b]||null; for(let i=a;i<ch.length-b;i++)ch[i].remove();
      const f=document.createDocumentFragment(); for(let i=a;i<L.length-b;i++)f.appendChild(newLine(L[i]));
      el.insertBefore(f,at); text=t;
    }

    /* ----- 커서 ----- */
    function offsetOf(node,o){
      if(node===el){ let n=0; for(let i=0;i<o&&i<el.childNodes.length;i++)n+=el.childNodes[i].textContent.length+1; return Math.min(n,getText().length); }
      let top=node; while(top.parentNode!==el)top=top.parentNode;
      let n=0; for(let p=top.previousSibling;p;p=p.previousSibling)n+=p.textContent.length+1;
      const r=document.createRange(); r.setStart(top,0); r.setEnd(node,o); return n+r.toString().length;
    }
    function live(){ const s=getSelection(); if(!s.rangeCount)return null; const r=s.getRangeAt(0);
      if(!el.contains(r.startContainer)||!el.contains(r.endContainer))return null;
      return {s:offsetOf(r.startContainer,r.startOffset),e:offsetOf(r.endContainer,r.endOffset)}; }
    function keep(){ const v=live(); if(v){ cur.s=v.s; cur.e=v.e; } return cur; }
    function point(o){ let n=0; const ch=el.childNodes;
      for(let i=0;i<ch.length;i++){ const len=ch[i].textContent.length; if(o<=n+len||i===ch.length-1){ let k=Math.min(o-n,len);
        const w=document.createTreeWalker(ch[i],NodeFilter.SHOW_TEXT); let t=w.nextNode(); while(t){ const nx=w.nextNode(); if(k<t.length||!nx)return [t,Math.min(k,t.length)]; k-=t.length; t=nx; } return [ch[i],0]; } n+=len+1; }
      return [el,0]; }
    function put(s,e){ const m=getText().length; cur.s=Math.max(0,Math.min(s,m)); cur.e=Math.max(cur.s,Math.min(e,m));
      if(document.activeElement!==el)return; const a=point(cur.s), b=cur.e===cur.s?a:point(cur.e); getSelection().setBaseAndExtent(a[0],a[1],b[0],b[1]); }
    function reveal(){ const [n]=point(cur.e), r=document.createRange(); let b;
      if(n.nodeType===3){ r.setStart(...point(cur.e)); r.collapse(true); b=r.getClientRects()[0]||n.parentNode.getBoundingClientRect(); } else b=n.getBoundingClientRect();
      const v=el.getBoundingClientRect(); if(b.bottom>v.bottom-24)el.scrollTop+=b.bottom-v.bottom+24; else if(b.top<v.top+8)el.scrollTop-=v.top+8-b.top; }

    /* ----- 문단 모양 ----- */
    function width(t){ const cs=getComputedStyle(el), f=cs.fontWeight+" "+cs.fontSize+" "+cs.fontFamily+"|"+cs.letterSpacing; if(f!==mFont){ mFont=f; mCache={}; }
      if(mCache[t]==null){ ctx.font=f.split("|")[0]; const s=t.replace(/\t/g,""); mCache[t]=Math.round((ctx.measureText(s).width+s.length*(parseFloat(cs.letterSpacing)||0))*10)/10; } return mCache[t]; }
    const lead=t=>Math.round((width(t)+(/[:：]/.test(t)?parseFloat(getComputedStyle(el).fontSize):0))*10)/10;   // 이름과 말 사이 간격(.cl의 좌우 1em)까지
    function paint(){
      if(composing)return;
      const ch=el.children, L=getText().split("\n"); if(ch.length!==L.length)return;
      const K=classify(L); let pos=0, hi=-1, shut=false, moved=false;
      K.forEach((o,i)=>{
        const p=i?K[i-1].k:"", start=pos, end=pos+L[i].length; pos=end+1;
        let c="ln k-"+o.k;
        if(o.k==="head"&&i)c+=p!=="blank"?" g2":(i>1&&K[i-2].k==="blank"?"":" g1");
        else if(o.k==="dlg"&&p==="body"||o.k==="body"&&p==="dlg")c+=" gp";
        // 대사 말풍선: 한 사람의 말이 여러 줄이면 줄들을 이어 한 상자로 보인다(up = 윗줄과, dn = 아랫줄과 이어짐)
        if(o.k==="dlg"){ const joins=(a,b)=>a&&b&&a.k==="dlg"&&b.k==="dlg"&&!/\S/.test(b.pre); if(joins(K[i-1],o))c+=" up"; if(joins(o,K[i+1]))c+=" dn"; }
        if(dim&&!(start<dim.end&&end>=dim.start))c+=" dim";
        const d=ch[i];
        let sum=null;
        if(o.k==="head"){ hi++; const f=folds&&folds[hi]; shut=!!(f&&f.shut); if(folds)c+=" fd"; if(hi)c+=" sep"; if(shut){ c+=" shut"; sum=f.sum||""; } if(hi===stick&&!shut)c+=" stk"; }
        else if(shut)c+=" hid";
        if((d.getAttribute("data-sum"))!==sum){ if(sum==null)d.removeAttribute("data-sum"); else d.setAttribute("data-sum",sum); }
        if(d.className!==c)d.className=c;
        if(split(d,o.k==="dlg"?o.pre:""))moved=true;
        let h="";
        if(o.k==="dlg"){ if(o.pre)h=lead(o.pre)+"px"; else if(o.under){ h=lead(o.under)+"px"; } }
        const st=!h?"":(o.pre?"--hang:"+h+(/^ {2}/.test(o.pre)?";--ind:0px":""):"--under:"+h);
        if((d.getAttribute("style")||"")!==st){ if(st)d.setAttribute("style",st); else d.removeAttribute("style"); }
      });
      el.classList.toggle("no-text",!getText());
      if(moved&&document.activeElement===el)put(cur.s,cur.e);
    }

    /* ----- 고치기 · 되돌리기 ----- */
    function record(t,s,e,kind){
      const now=Date.now(); if(t===cur.t){ cur.s=s; cur.e=e; return; }
      if(!kind||kind!==group||now-groupAt>900||cur.s!==cur.e||cur.s!==tail){   // 이어 쓰는 중일 때만 한 번에 되돌린다
         undo.push(cur); if(undo.length>200)undo.shift(); }
      redo=[]; group=kind||""; groupAt=now; tail=e; cur={t,s,e};
    }
    function fire(){ el.dispatchEvent(new Event("input",{bubbles:true})); }
    let own=false;
    function apply(s,e,ins,kind){ const v=getText(), t=v.slice(0,s)+ins+v.slice(e), at=s+ins.length; own=true;
      render(t); record(t,at,at,kind); paint(); put(at,at); reveal(); fire(); own=false; }
    function step(from,to){ const x=from.pop(); if(!x)return; keep(); to.push(cur); cur=x; group=""; own=true; render(x.t); paint(); put(x.s,x.e); reveal(); fire(); own=false; }

    el.addEventListener("input",()=>{   // 다른 input 처리보다 먼저 돈다
      if(own)return; text=null;
      if(composing){ el.classList.remove("no-text"); return; }
      settle();
    });
    function settle(){
      const v=live(); let bad=!el.firstChild; for(const n of el.childNodes)if(!okLine(n)){ bad=true; break; }
      const t=getText(), s=v?v.s:cur.s, e=v?v.e:cur.e;
      if(bad){ render(t); }
      record(t,s,e,"type"); paint(); if(bad)put(s,e);
    }
    el.addEventListener("compositionstart",()=>{ keep(); composing=true; });
    el.addEventListener("compositionend",()=>{ composing=false; text=null; settle(); fire(); });

    el.addEventListener("beforeinput",ev=>{
      if(off){ ev.preventDefault(); return; }
      if(ev.isComposing||composing||!ev.cancelable)return;
      const ty=ev.inputType, v=getText(), c=keep(); let {s,e}=c;
      if(/^history/.test(ty)){ ev.preventDefault(); ty==="historyUndo"?step(undo,redo):step(redo,undo); return; }
      if(/^format/.test(ty)){ ev.preventDefault(); return; }
      if(/^delete/.test(ty)){
        if(s===e){ const r=ev.getTargetRanges&&ev.getTargetRanges()[0], back=/Backward/.test(ty);
          if(ty==="deleteContentBackward"&&s&&v[s-1]==="\n")s--; else if(ty==="deleteContentForward"&&v[s]==="\n")e++;
          else if(r&&el.contains(r.startContainer)&&el.contains(r.endContainer)){ s=offsetOf(r.startContainer,r.startOffset); e=offsetOf(r.endContainer,r.endOffset); }
          else if(back?!s:s>=v.length){ ev.preventDefault(); return; } }
        if(s!==e&&!v.slice(s,e).includes("\n"))return;   // 한 줄 안에서 지우기는 브라우저에 맡긴다
        ev.preventDefault(); if(s!==e)apply(s,e,"","del"); return;
      }
      if(ty==="insertParagraph"||ty==="insertLineBreak"){ ev.preventDefault(); apply(s,e,"\n",""); return; }
      if(ty==="insertText"){ if(!v.slice(s,e).includes("\n"))return; ev.preventDefault(); apply(s,e,ev.data||"","type"); return; }
      if(ty==="insertReplacementText")return;
      const d=ev.dataTransfer?ev.dataTransfer.getData("text/plain"):ev.data; ev.preventDefault();
      if(ty==="insertFromDrop"){ const r=ev.getTargetRanges()[0]; if(r)s=e=offsetOf(r.startContainer,r.startOffset); }
      if(d)apply(s,e,d.replace(/\r\n?/g,"\n"),"");
    });
    el.addEventListener("paste",ev=>{ ev.preventDefault(); if(off)return; const d=ev.clipboardData&&ev.clipboardData.getData("text/plain"); if(d){ keep(); apply(cur.s,cur.e,d.replace(/\r\n?/g,"\n"),""); } });
    const copy=ev=>{ keep(); if(cur.s===cur.e)return; ev.preventDefault(); ev.clipboardData.setData("text/plain",getText().slice(cur.s,cur.e)); if(ev.type==="cut"&&!off)apply(cur.s,cur.e,"",""); };
    el.addEventListener("copy",copy); el.addEventListener("cut",copy);
    el.addEventListener("dragstart",ev=>ev.preventDefault());
    el.addEventListener("keydown",ev=>{
      if(ev.isComposing||!(ev.ctrlKey||ev.metaKey)||ev.altKey)return;
      if(ev.code==="KeyZ"){ ev.preventDefault(); ev.shiftKey?step(redo,undo):step(undo,redo); }
      else if(ev.code==="KeyY"){ ev.preventDefault(); step(redo,undo); }
    });
    // 세 번 눌러 한 줄을 고르면 다음 줄 첫머리까지 잡히지 않게 줄 끝에서 멈춘다
    el.addEventListener("mouseup",ev=>{ if(ev.detail!==3)return; keep(); if(cur.e>cur.s&&getText()[cur.e-1]==="\n")put(cur.s,cur.e-1); });
    document.addEventListener("selectionchange",()=>{ if(!composing&&document.activeElement===el)keep(); });

    /* ----- textarea처럼 쓰기 ----- */
    const def=(k,get,set)=>Object.defineProperty(el,k,{configurable:true,get,set});
    def("value",getText,x=>{ x=String(x==null?"":x).replace(/\r\n?/g,"\n"); if(x===getText()&&el.firstChild){ return; }
      keep(); const s=cur.s, e=cur.e; render(x); record(x,Math.min(s,x.length),Math.min(e,x.length),""); paint(); put(cur.s,cur.e); });
    def("selectionStart",()=>keep().s,x=>{ keep(); put(x,Math.max(x,cur.e)); });
    def("selectionEnd",()=>keep().e,x=>{ keep(); put(Math.min(cur.s,x),x); });
    def("disabled",()=>off,x=>{ off=!!x; el.setAttribute("contenteditable",off?"false":"true"); });
    el.focus=function(o){ const s=cur.s, e=cur.e, st=el.scrollTop; HTMLElement.prototype.focus.call(el,{preventScroll:true}); put(s,e); el.scrollTop=st; if(!(o&&o.preventScroll))reveal(); };
    el.resetHistory=()=>{ undo=[]; redo=[]; group=""; cur={t:getText(),s:0,e:0}; };
    el.setDim=r=>{ dim=r||null; paint(); };        // r={start,end}: 그 범위만 또렷하게
    el.setFolds=f=>{ folds=f||null; paint(); };    // 장면(제목 줄) 순서대로 [{shut, sum}]. 접으면 제목과 한 줄 요약만 보인다. 글은 그대로 남아 있다
    // 지금 읽는 장면의 제목 줄을 위에 붙여 둔다. 그 장면의 순서를 돌려준다(제목 앞이면 -1)
    el.stickHead=()=>{ const hs=el.querySelectorAll(".k-head"), was=el.querySelector(".stk"); if(was)was.classList.remove("stk");
      const y=el.scrollTop+1; let k=-1; for(let i=0;i<hs.length;i++){ if(el.headTop(hs[i])<=y)k=i; else break; }
      stick=k; if(k>=0&&!hs[k].classList.contains("shut"))hs[k].classList.add("stk"); return k; };
    // 높이 y에 있는 장면의 순서(제목 앞이면 -1)
    el.headAt=y=>{ const hs=el.querySelectorAll(".k-head:not(.stk)"), st=el.querySelector(".stk"); let k=-1; for(const h of hs){ if(h.offsetTop<=y)k++; else break; } return st?Math.max(stick,k+1):k; };
    // 구분선 아래, 제목 글이 시작하는 높이
    el.headTop=h=>h.offsetTop+(h.classList.contains("sep")?Math.max(0,parseFloat(getComputedStyle(h).paddingTop)-5):0);
    el.lineAt=o=>{ const p=point(o)[0]; let n=p; while(n&&n!==el&&n.parentNode!==el)n=n.parentNode; return n===el?null:n; };
    el.repaint=()=>{ mFont=""; paint(); };
    render(""); paint();
    return el;
  }
  window.ScriptEditor={init,isHead,isNote,isDiv,classify};
})();
