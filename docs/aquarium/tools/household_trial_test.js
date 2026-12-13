// Vite の aquarium.html?trial=household で、開始直後に実行する。
import { FIELD, FIELD_TRIAL, FIELD_RANGES, FIELD_REG, FIELD_KEY, baseLayout, loadDraft, saveDraft } from '/src/aquarium/AquaField.ts';
import { FIELD_PROP_DEFS } from '/src/aquarium/AquaFieldProps.ts';
import { CrabController } from '/src/aquarium/CrabController.ts';
import { WORLD_PER_MM as mm } from '/src/aquarium/AquaCreatureSize.ts';

export function testHousehold(a=window.__aqua) {
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const {world:w,crab,props}=a, tank=w.tanks.comparison;
  check(FIELD_TRIAL==='household'&&!FIELD.test&&a.save.store.kind==='memory','試走専用セーブ');
  check(crab.region==='tank'&&crab.y+crab.radius<w.bounds.waterY&&tank.placement.habitat==='fresh','主槽から開始');
  check(!w.stand.tilted.some(p=>p.name==='ramp'),'旧脱出板');
  for(const key of ['drawers','serviceBox','siphon','landingNet','bucket','food','spareRing']) {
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
  const c=new CrabController(w,crab.shape);
  c.teleport(crab.x,crab.z,crab.y);
  let exterior=false;
  const path=[];
  for(const [x,dir] of [[-38.82,1],[-8.2,-1]]) {
    let i=0;
    while((c.x-x)*dir>.05&&i++<1200) {
      c.update(1/60,{move:{x:0,y:dir},cameraYaw:Math.PI/2,run:true,jumpHeld:false});
      if(c.region==='room'&&c.x<-23&&c.x>-29&&c.y>6) exterior=true;
    }
    check(i<1200&&exterior,'室内を通過 '+c.x+','+c.y);
    const y=c.y+c.radius;
    check(dir===1?w.tanks.at(c.x,y,c.z)===tank&&tank.toLocal(c.x,y,c.z)[1]<tank.placement.bounds.waterY:
      c.region==='tank'&&y<w.bounds.waterY,'水中へ到着');
    path.push([c.x,c.y,c.z].map(v=>+v.toFixed(2)));
  }
  // 既存ソルバーに把持点と目標を与える。入力機器や鋏の自動照準は検査対象外。
  const body=props.fieldBodies.get('prop:trial-spareRing'), local=[6*mm,8*mm,0];
  const start=body.p[1], target=props.toWorld(body,local);
  target[1]+=.6;
  body.held=true;
  try {
    for(let i=0;i<30;i++)props.updateMany(1/60,crab,[{prop:body,local,a0:target,a1:target,grip:1}]);
    check(body.p[1]>start+.15,'ろ材の持ち上げ');
  } finally { body.held=false; }
  return {path,lift:+(body.p[1]-start).toFixed(2)};
}
