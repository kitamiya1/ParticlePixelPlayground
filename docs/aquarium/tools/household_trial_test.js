// Vite の aquarium.html?trial=household で、開始直後に実行する。
import { FIELD, FIELD_TRIAL, FIELD_RANGES, FIELD_REG, FIELD_KEY, baseLayout, loadDraft, saveDraft } from '/src/aquarium/AquaField.ts';
import { FIELD_PROP_DEFS } from '/src/aquarium/AquaFieldProps.ts';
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
  for(const key of ['openShelf','cupboard','mainMat','rinseMat','shrimpTubes','drawers','serviceBox','siphon','landingNet','bucket','food','spareRing']) {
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
  // 投影した指先で、棚やマットに実際に鋏が届くこと。ガラスは対象外。
  const shelf=w.stand.props.find(p=>p.fid==='prop:trial-openShelf');
  const fixed=a.grab.fixed;
  const side=shelf.box.max[0];
  check(fixed.nearest([side+.06,1,-11])&&fixed.name==='棚板','側板を保持');
  check(!fixed.nearest([-17.94,8,-5.7]),'ガラスをつかんだ');
  const tubes=w.stand.props.find(p=>p.fid==='prop:trial-shrimpTubes');
  const grown=scaleCrabShape(crab.shape,1.12**3);
  const hole=(y,z)=>tubes.sd(-42.6,3.3+y*mm,-5.65+z*mm);
  check(hole(63,0)>crab.radius&&hole(63,0)<grown.radius&&hole(27,-27)>grown.radius,'脱皮と筒の内径');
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
  const toOther=[1,0,c=>c.x<-36.85&&w.tanks.at(c.x,c.y+c.radius,c.z)===tank&&c.y+c.radius<6.55];
  const home=[-1,0,c=>c.x>-14.3&&c.region==='tank'&&c.y+c.radius<w.bounds.waterY];
  const mat=[-13.5,w.contactSurfaceBelow(-13.5,5,-7.75)+.45,-7.75];
  const path=walk(crab.shape,mat,[toOther,home]);
  const floor=walk(crab.shape,[-19.85,-11.98,-11],[
    [1,0,c=>c.x<-25&&c.y>8],[0,-1,c=>c.z>-7.85],home]);
  const hose=walk(crab.shape,[-8.2,w.contactSurfaceBelow(-8.2,6,-4.35)+.2,-4.35],[
    [1,0,c=>c.x<-38.77&&c.y+c.radius<6.55],[-1,0,c=>c.x>-9&&c.y+c.radius<w.bounds.waterY]]);
  const large=walk(grown,mat,[toOther,home]);
  // 既存ソルバーに把持点と目標を与える。入力機器や鋏の自動照準は検査対象外。
  const body=props.fieldBodies.get('prop:trial-spareRing'), local=[6*mm,8*mm,0];
  const start=body.p[1], target=props.toWorld(body,local);
  target[1]+=.6;
  body.held=true;
  try {
    for(let i=0;i<30;i++)props.updateMany(1/60,crab,[{prop:body,local,a0:target,a1:target,grip:1}]);
    check(body.p[1]>start+.15,'ろ材の持ち上げ');
  } finally { body.held=false; }
  return {path,hose,floor,large,lift:+(body.p[1]-start).toFixed(2)};
}
