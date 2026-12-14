// Vite の aquarium.html?trial=household で、開始直後に実行する。
import { FIELD, FIELD_TRIAL, FIELD_RANGES, FIELD_REG, FIELD_KEY, baseLayout, loadDraft, saveDraft } from '/src/aquarium/AquaField.ts';
import { FIELD_PROP_DEFS } from '/src/aquarium/AquaFieldProps.ts';
import { AquaCamera } from '/src/aquarium/AquaCamera.ts';
import { CrabRig } from '/src/aquarium/CrabRig.ts';
import { scaleCrabShape } from '/src/aquarium/crabModel.ts';
import { CrabController } from '/src/aquarium/CrabController.ts';
import { WORLD_PER_MM as mm } from '/src/aquarium/AquaCreatureSize.ts';

export function testHousehold(a=window.__aqua) {
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const {world:w,crab,props}=a, tank=w.tanks.comparison;
  check(FIELD_TRIAL==='household'&&!FIELD.test&&a.save.store.kind==='memory','試走専用セーブ');
  check(crab.region==='tank'&&crab.y+crab.radius<w.bounds.waterY&&tank.placement.habitat==='fresh','主槽から開始');
  check(!w.stand.tilted.some(p=>p.name==='ramp'),'旧脱出板');
  for(const key of ['mainMat','rinseMat','siphon','openShelfFine','cupboardFine','canister']) {
    const id='prop:trial-'+key;
    check(FIELD_REG.get(id)?.catalogOnly && !FIELD_RANGES.has(id) && !w.stand.props.some(p=>p.fid===id),'未配置 '+id);
  }
  for(const key of ['openShelf','cupboard','shrimpTubes','drawers','serviceBox','landingNet','bucket','food','spareRing']) {
    const id='prop:trial-'+key;
    check(FIELD_REG.has(id)&&FIELD_RANGES.get(id)?.some(r=>r.n>0),'未登録 '+id);
  }
  // 収納の前板の中央・把手の位置。閉じた板が開いた後も残っていないこと。
  for(const [id,x,z,point] of [['drawers',-26.12,-4.5,[0,620,190]],['serviceBox',-40,-7.45,[0,145,141]]]) {
    const def=FIELD_PROP_DEFS.find(d=>d.id==='prop:trial-'+id);
    const sd=(open,p)=>def.shape(()=>open).sd(x+p[0]*mm,-12+p[1]*mm,z+p[2]*mm);
    check(sd(0,point)<0&&sd(100,point)>.1,id+' 開口');
    const end=id==='drawers'?[0,620,463]:[-200+200*Math.cos(96*Math.PI/180)+4*Math.sin(96*Math.PI/180),145,
      145+200*Math.sin(96*Math.PI/180)-4*Math.cos(96*Math.PI/180)];
    check(sd(0,end)>.1&&sd(100,end)<0,id+' 全開の接触');
  }
  const cabinet=FIELD_PROP_DEFS.find(d=>d.id==='prop:trial-cupboard');
  const panel=(angle,x,z)=>cabinet.shape(()=>angle).sd(-41.6+x*mm,-12+300*mm,24.8+z*mm);
  check(panel(0,-400,235)<0&&panel(100,-400,235)>.1&&panel(100,-608,423)<0,'食器棚の左扉');
  const regular='aqua.fieldLayout.v1', before=localStorage.getItem(regular), old=sessionStorage.getItem(FIELD_KEY);
  try {
    const draft=baseLayout();
    draft.objects['prop:trial-drawers'].a.opening=31;
    saveDraft(draft);
    check(loadDraft().objects['prop:trial-drawers'].a.opening===31&&localStorage.getItem(regular)===before,'編集の分離');
  } finally {
    if(old===null)sessionStorage.removeItem(FIELD_KEY);
    else sessionStorage.setItem(FIELD_KEY,old);
  }
  // 投影した指先で、棚に実際に鋏が届くこと。ガラスは対象外。
  const shelf=w.stand.props.find(p=>p.fid==='prop:trial-openShelf');
  const fixed=a.grab.fixed;
  const side=shelf.box.max[0];
  check(fixed.nearest([side+.06,1,-11])&&fixed.name==='棚板','側板を保持');
  check(!fixed.nearest([-17.94,8,-5.7]),'ガラスをつかんだ');
  const tubes=w.stand.props.find(p=>p.fid==='prop:trial-shrimpTubes');
  const grown=scaleCrabShape(crab.shape,1.12**3);
  const hole=(y,z)=>tubes.sd(-42.6,3.3+y*mm,-5.65+z*mm);
  check(hole(63,0)>crab.radius&&hole(63,0)<grown.radius&&hole(27,-27)>grown.radius,'脱皮と筒の内径');
  // 既存ソルバーに把持点と目標を与える。入力機器や鋏の自動照準は検査対象外。
  const body=props.fieldBodies.get('prop:trial-spareRing'), local=[6*mm,8*mm,0];
  const start=body.p[1], target=props.toWorld(body,local);
  target[1]+=.6;
  body.held=true;
  try {
    for(let i=0;i<30;i++)props.updateMany(1/60,crab,[{prop:body,local,a0:target,a1:target,grip:1}]);
    check(body.p[1]>start+.15,'ろ材の持ち上げ');
  } finally { body.held=false; }
  return {lift:+(body.p[1]-start).toFixed(2)};
}

// 専用の新しい試作タブで実行。公開版と同じ入力欄を操作し、「反映してプレイ」の前で止める。
export function editShelf(ed=window.__fieldEd) {
  if(FIELD_TRIAL!=='household' || FIELD.test || sessionStorage.getItem(FIELD_KEY)) throw Error('新しい試作タブが必要');
  const panel=ed.el??document.createElement('div');
  if(!ed.el)ed.mount(panel);
  ed.setActive(true);
  const set=(key,value)=>{
    const input=panel.querySelector('[data-a="'+key+'"]');
    if(!input)throw Error(key);
    if(value===undefined)input.click();
    else {
      if(typeof value==='boolean')input.checked=value;
      else input.value=String(value);
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
  };
  const select=id=>set('sel:prop:trial-'+id);
  select('siphon');set('create');
  if(!ed.ghosts.get(ed.sel.id)?.length)throw Error('未配置品のプレビュー');
  set('del');
  select('openShelf');set('at:climbMode',1);set('at:climbAngle',90);set('at:ceilingMax:1',.5);
  if(!ed.climbWire.visible)throw Error('登攀枠');
  set('dup');set('n:r:1',90);set('n:s:0',.8);set('n:t:0',45);
  select('openShelf');set('dup');set('n:t:0',-32);set('at:climbAngle',75);
  select('openShelf');set('dup');set('n:t:0',-46);set('at:climbMode',2);
  select('openShelfFine');set('create');set('n:t:0',-8);set('n:t:1',-12);set('n:t:2',24);
  set('at:climbMode',1);set('at:ceilingWalk',true);
  select('cupboardFine');set('create');set('n:t:0',15);set('n:t:1',-12);set('n:t:2',24);
  set('at:opening',45);set('dup');set('at:opening',0);set('n:t:0',52);
  const draft=loadDraft();
  if(draft.clones.length!==6 || draft.clones[0].a.ceilingMax[1]!==.5 || draft.clones[0].a.climbAngle!==90 ||
     draft.clones[1].a.climbAngle!==75 || draft.clones[2].a.climbMode!==2) throw Error('複製・保存');
  return draft.clones.length;
}

// 編集後の再読み込みで実行。棚の下半分だけ許可。入力と足の接地を通す。
export function testClimb(a=window.__aqua) {
  const {crab,world:w}=a, shelf=w.stand.props.find(p=>p.fid==='prop:trial-openShelf');
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const prop=id=>w.stand.props.find(p=>p.fid==='prop:trial-'+id);
  const rotated=prop('openShelf~1').box;
  const front=rotated.max[2]+.2, x=(rotated.max[0]+rotated.min[0])/2;
  check(w.climbSolid(x,-8,front)<.25 && w.climbSolid(x,3,front)>.4,'回転・拡縮後の部分許可');
  for(const id of ['openShelf~2','openShelf~3']) {
    const b=prop(id).box;
    check(w.climbSolid(b.max[0]+.2,-8,(b.min[2]+b.max[2])/2)>.4,'角度・禁止 '+id);
  }
  check(w.ceilingAllowed(-8,-12+290.3*mm,24),'棚の下面');
  check(prop('cupboardFine~1').box.max[2]>prop('cupboardFine~2').box.max[2]+1,'複製の開度');
  const side=shelf.box.max[0], z=-11;
  check(FIELD.test && w.climbSolid(side+.24,-9,z)<.25 && w.climbSolid(side+.24,3,z)>.4,'範囲境界');
  check(w.climbSolid(-25.65,-9,-9)>.5,'空洞に足場');
  // 物理更新だけでなく、通常歩行と同じ接地 IK に次の足場と支持脚数を判定させる。
  function walk(shape,origin,legs) {
    const c=new CrabController(w,shape), rig=new CrabRig(shape);
    rig.attachFeet(w);
    c.teleport(origin[0],origin[2],origin[1]);
    c.heading=-Math.PI/2;
    const path=[];
    for(const [forward,right,arrived] of legs) {
      let i=0;
      while(!arrived(c)&&i++<1000) {
        c.update(1/60,{move:{x:right,y:forward},cameraYaw:Math.PI/2,run:true,jumpHeld:false,
          lead:true,support:rig.ikW>.5?rig.feet.support:null});
        rig.update(1/60,c);
      }
      check(i<1000,'経路 '+JSON.stringify([origin,path,c.x,c.y,c.z,c.state,c.radius]));
      path.push([c.x,c.y,c.z].map(v=>+v.toFixed(2)));
    }
    return path;
  }
  return walk(crab.shape,[-19.85,-11.98,z],[[1,0,c=>c.climbing&&c.y>-7]]);
}

export function testCamera(a=window.__aqua) {
  if(FIELD_TRIAL!=='household') throw Error('試作タブのみ');
  const {crab,world:w}=a;
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
  let min=Infinity, maxStep=0, frames=0;
  const tank=w.tanks.comparison, aux=tank.toWorld(1,tank.world.groundAt(1,0),0);
  for(const [x,y,z] of [[-13.5,w.groundAt(-13.5,-7.75),-7.75],[-19.85,-12,-11],aux]) {
    for(const scale of [1,1.12**3]) for(const style of ['free','tps']) {
      const c=new CrabController(w,scaleCrabShape(crab.shape,scale)), cam=new AquaCamera(w);
      c.teleport(x,z,y+.015);
      c.region=w.regionAt(x,y+c.radius,z);
      cam.placeBehind(c);
      cam.setStyle(style);
      cam.adventure.zoom=scale===1?2:6;
      let prev;
      for(let i=0;i<110;i++) {
        cam.update(1/60,{dragDX:i<70?2:0,dragDY:i<70?-6:0,wheel:0},c);
        const p=cam.pose.pos, gap=w.cameraTerrain(...p);
        check(Number.isFinite(gap)&&gap>0,'侵入 '+[style,scale,x,y,z,i,p,gap]);
        if(prev && style==='free') {
          const step=Math.hypot(...p.map((v,j)=>v-prev[j]));
          maxStep=Math.max(maxStep,step);
          check(step<.65,'急移動 '+[i,x,y,z,step]);
          if(i>100)check(step<.01,'静止中に振動 '+step);
        }
        min=Math.min(min,gap);
        prev=[...p];
        frames++;
      }
      if(style==='free')check(cam.pose.target[1]>cam.pose.pos[1],'見上げ');
    }
  }
  // 同じ座標で掘削・盛土。描画と同じ commit 後から地形に反映する。
  const x=-4,z=4,y=w.groundAt(x,z), d=w.dig;
  const p=[x,y-.12,z];
  check(w.cameraTerrain(...p)<0,'掘る前');
  d.carveSphere([x,y,z],.43);d.snapshot();d.commit();
  check(w.cameraTerrain(...p)>0,'掘削');
  d.addLoose([x,y+.05,z],.37);d.snapshot();d.commit();
  check(w.cameraTerrain(x,y+.2,z)<0,'盛土');
  return {frames,min,maxStep};
}

// 新規の aquarium.html?trial=household&editor=1 で実行。試作タブの下書きだけを変更。
export async function editModern(ed=window.__fieldEd) {
  if(FIELD_TRIAL!=='household'||FIELD.test||sessionStorage.getItem(FIELD_KEY))throw Error('新しい試作タブが必要');
  const {modernIds}=await import('/src/aquarium/StudyHousehold.ts');
  const ids=[...modernIds,'tv','tvStand','plates','mug','fern','grass','alga','leaf','rhizome','mangrove'];
  const check=(ok,msg)=>{if(!ok)throw Error(msg)};
  const key=id=>'prop:trial-'+id;
  for(const id of ids){
    const e=FIELD_REG.get(key(id));
    check(e?.catalogOnly && !FIELD_RANGES.has(e.id) && e.ops.dup && e.ops.del && e.ops.create && e.sd && e.preview,id);
    for(const name of ['climbMode','climbAngle','ceilingWalk','ceilingMin','ceilingMax'])check(e.attrs.some(a=>a.key===name),id+name);
    const tri=e.preview();
    check(tri.triCount>0 && tri.pos.every(Number.isFinite) && tri.nrm.every(Number.isFinite),'配置版 '+id);
    for(let i=0;i<tri.pos.length;i++){
      const a=i%3;
      check(tri.pos[i]>=e.box.min[a]-.01&&tri.pos[i]<=e.box.max[a]+.01,'判定範囲 '+id+' '+a+' '+tri.pos[i]);
    }
  }
  for(const [id,p,inside] of [['fridgeFine',[0,500,300],[0,500,0]],['washerFine',[0,930,0],[0,650,0]]]){
    const d=FIELD_PROP_DEFS.find(d=>d.id===key(id));
    const sd=(opening,pt)=>d.shape(k=>k==='opening'?opening:0).sd(...pt.map(x=>x*mm));
    const one=d.shape(k=>k==='opening'?100:0);
    check(one.anchors.grip.every(Number.isFinite) && Math.abs(one.sd(...one.anchors.grip))<.35,'把持点 '+id);
    check(sd(0,p)<0&&sd(100,p)>.1&&sd(100,inside)>.1,'開口と空洞 '+id);
  }
  const search=value=>{
    const input=ed.el.querySelector('.fe-query');
    input.value=value;
    input.dispatchEvent(new Event('input',{bubbles:true}));
  };
  const set=(k,value)=>{
    const input=ed.el.querySelector('[data-a="'+k+'"]');
    check(input,k);
    if(value===undefined)return input.click();
    if(typeof value==='boolean')input.checked=value;else input.value=String(value);
    input.dispatchEvent(new Event('change',{bubbles:true}));
  };
  search('家電 ろぼっと');
  check(ed.el.querySelectorAll('.fe-results button').length===2,'検索');
  set('sel:'+key('robotVacuum'));set('create');set('dup');set('del');
  search('fridgefine');set('sel:'+key('fridgeFine'));set('create');
  set('n:t:0',36);set('n:r:1',45);set('n:s:0',.9);
  set('at:opening',75);set('at:climbMode',1);set('at:ceilingWalk',true);
  set('at:climbAngle',100);set('at:ceilingMax:1',.6);
  set('dup');set('at:opening',0);
  search('smartphone');set('sel:'+key('smartphone'));set('create');set('at:fixed',false);
  const text=JSON.stringify(loadDraft());
  ed.importText(text);
  const {clones}=ed.draft, c=clones[1];
  check(clones.length===4&&c.r[1]===45&&c.s[0]===.9&&c.t[0]===36&&c.a.opening===75&&clones[2].a.opening===0&&
    c.a.ceilingWalk&&c.a.ceilingMax[1]===.6&&c.a.climbMode===1&&c.a.climbAngle===100&&clones[3].a.fixed===false,'配置JSON復元');
  return {registered:ids.length,clones:clones.length};
}
