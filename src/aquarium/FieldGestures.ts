export interface StudioGesture {
  drag(dx:number,dy:number):void;
  end(cancel:boolean):void;
}

type Point={x:number;y:number};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);

// 物を操作できるのは最初の一本だけ。ピンチ終了後も全て離すまでは選択・確定しない。
export function bindGestures(surface:HTMLElement, pad:HTMLElement, actions:{
  tap(x:number,y:number,more:boolean,add:boolean):void;
  start(x:number,y:number,pad:boolean,button:number):StudioGesture;
  camera(dx:number,dy:number,zoom:number):void;
  idle():void;
}){
  const pts=new Map<number,Point>();
  let first:Point, timer=0, multi=false, consumed=false, fromPad=false, button=0;
  let drag:StudioGesture|undefined;
  const stop=(cancel:boolean)=>{
    clearTimeout(timer);
    pts.clear();
    const last=drag;
    drag=undefined;
    last?.end(cancel);
    actions.idle();
  };
  for(const el of [surface,pad]){
    el.oncontextmenu=e=>e.preventDefault();
    el.onpointerdown=e=>{
      e.preventDefault();
      if(e.pointerType==='mouse'&&pts.size) stop(true);
      const p={x:e.clientX,y:e.clientY};
      el.setPointerCapture(e.pointerId);
      pts.set(e.pointerId,p);
      clearTimeout(timer);
      if(pts.size>1){
        multi=true;
        drag?.end(true);
        drag=undefined;
        return;
      }
      first=p;fromPad=el===pad;button=e.button;
      multi=consumed=false;
      if(!fromPad&&!button) timer=window.setTimeout(()=>{
        consumed=true;
        actions.tap(p.x,p.y,true,e.shiftKey);
      },480);
    };
    el.onpointermove=e=>{
      const old=pts.get(e.pointerId);
      if(!old) return;
      const p={x:e.clientX,y:e.clientY};
      pts.set(e.pointerId,p);
      if(multi){
        if(pts.size!==2) return;
        const q=[...pts.values()].find(v=>v!==p)!;
        actions.camera((p.x-old.x)/2,(p.y-old.y)/2,Math.max(10,distance(old,q))/Math.max(10,distance(p,q)));
        return;
      }
      if(consumed||(!drag&&distance(first,p)<(e.pointerType==='mouse'?3:8))) return;
      clearTimeout(timer);
      drag??=actions.start(first.x,first.y,fromPad,button);
      drag.drag(p.x-first.x,p.y-first.y);
    };
    el.onpointerup=e=>{
      if(!pts.delete(e.pointerId)) return;
      if(pts.size) return;
      if(!multi&&!drag&&!consumed&&!button&&!fromPad) actions.tap(first.x,first.y,false,e.shiftKey);
      stop(false);
    };
    el.onpointercancel=el.onlostpointercapture=e=>{if(pts.has(e.pointerId))stop(true);};
    el.addEventListener('wheel',e=>{
      e.preventDefault();
      if(!pts.size){ actions.camera(0,0,Math.exp(Math.max(-1,Math.min(1,e.deltaY*.001)))); actions.idle(); }
    },{passive:false});
  }
  window.addEventListener('blur',()=>stop(true));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(true);});
  document.addEventListener('touchend',e=>{if(!e.touches.length&&pts.size)stop(true);},{passive:true});
  return {busy:()=>pts.size>0,cancel:()=>stop(true)};
}
