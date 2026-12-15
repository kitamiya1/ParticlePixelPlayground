import { clamp, hex } from '../core/math';
import { MeshBuilder } from '../render/pixelmesh/MeshBuild';
import { anchorOf, attrOf, clonesOf, effXf, FIELD, hiddenField, IDENT, mapPoint, registerField, xfMatrix,
  type FieldAttr, type FieldLayout, type FieldXf, type V3 } from './AquaField';
import { smoothTube } from './AquariumStandBuild';
import { FlexBody, MATERIALS, vec, type Fabric, type Material, type Pattern } from './AquaFlex';

export const fabrics=Object.keys(MATERIALS) as Fabric[];
export const quantities=[
  ['mass','質量（カニ比）',.01,5],['bend','曲げ剛性',0,1],['stretch','伸びやすさ',0,.6],
  ['friction','摩擦',0,1.5],['damping','減衰',.1,14],['buoyancy','浮力 / 自重',0,1.4],
  ['radiusLimit','最小曲げ半径',0,1.5],['memory','元の形への復元',0,1],
  ['hardness','硬さ',.08,1],['rebound','弾性',0,1],['recovery','復元速度',1,32],
] as const;

function number(key:string,label:string,def:number,min:number,max:number,step=.01):FieldAttr {
  return {key,label,kind:'num',def,min,max,step};
}
function value(id:string,key:string,def:number,min:number,max:number,l:FieldLayout){
  const n=attrOf(id,key,def,l);
  return Number.isFinite(n)?clamp(n,min,max):def;
}
export function materialAttrs(m:Material):FieldAttr[]{
  return [number('thickness',m.form==='line'?'太さ':'厚み',m.thickness,.008,m.form==='pad'?1:.3,.001),
    ...quantities.filter(([k])=>k==='radiusLimit'||k==='memory'?m.form==='line':m.form==='pad'||k!=='recovery').map(([k,label,min,max])=>number(k,label,m[k],min,max))];
}
export function fabricOf(id:string,base:Material,l=FIELD.layout) {
  const m={...base};
  for(const attr of materialAttrs(m)){
    const key=attr.key as 'thickness'|typeof quantities[number][0];
    m[key]=value(id,key,m[key],attr.min!,attr.max!,l);
  }
  return m;
}
function attrs(kind:Fabric):FieldAttr[]{
  const mat=MATERIALS[kind],line=mat.form==='line',pad=mat.form==='pad',curtain=kind==='curtain';
  const props:FieldAttr[]=[
    { key:'material',label:'材質',kind:'enum',def:fabrics.indexOf(kind),
      options:fabrics.flatMap((k,i)=>MATERIALS[k].form===mat.form?[[i,MATERIALS[k].name] as const]:[]) },
    number('length','長さ',line?2.4:1.5,.25,line?18:6),
    ...materialAttrs(mat),
  ];
  if(!line) props.push(number('width','幅',1,.2,5));
  if(pad) return props;
  const point=(key:string,label:string):FieldAttr=>({key,label,kind:'vec3',def:vec(),min:-20,max:20,step:.01});
  props.push(
    {key:'shape',kind:'enum',label:'初期形状',def:curtain?2:0,options:line?[[0,'直線'],[1,'弧'],[2,'垂直']]:[[0,'平置き'],[1,'ひだ'],[2,'吊り下げ']]},
    {key:'fix',kind:'enum',label:'固定',def:curtain?4:0,options:[[0,'なし'],[1,'始点'],[2,'終点'],[3,'両端'],...(!line?[[4,'上辺'] as const]:[])]},
  );
  if(kind==='hose') props.push({key:'bulb',kind:'bool',label:'手押し式の掃除スポイト',def:false,desc:'両端を外して水中で使用。橙のゴム球をつまむと反対側から水を吹く。'});
  if(line) {
    for(const [key,label] of [['from','始点'],['to','終点']]){
      props.push({key,label:label+'の接続先',kind:'text',def:'',desc:'任意の可動物の ID または 設備ID#接続名（例 prop:trial-drawers#grip）。空欄で座標を使用。'});
    }
    props.push(point('start','始点の移動'),point('end','終点の移動'),point('middle','中央の移動'));
    for(const i of [1,2]) props.push(number('pin'+i,'途中固定 '+i+'（長さの比、0で無効）',0,0,.99),point('offset'+i,'固定点 '+i+' の移動'));
  }
  return props;
}

/** 原型・プレビュー・新規配置・検証場が同じ寸法と節点構成を使う。 */
export function makeFlex(kind:Fabric,id:string,xf:FieldXf=IDENT,l=FIELD.layout) {
  const base=MATERIALS[kind],line=base.form==='line',pad=base.form==='pad';
  const selected=MATERIALS[fabrics[value(id,'material',fabrics.indexOf(kind),0,fabrics.length-1,l)]];
  const mat=fabricOf(id,selected?.form===base.form?selected:base,l);
  const L=value(id,'length',line?2.4:1.5,.25,line?18:6,l),W=value(id,'width',1,.2,5,l);
  const shape=value(id,'shape',kind==='curtain'?2:0,0,2,l),fix=value(id,'fix',kind==='curtain'?4:0,0,4,l);
  const m=xfMatrix(xf,vec());
  const point=(p:V3)=>mapPoint(m,...p);
  const vector=(v:V3)=>point(v).map((q,i)=>q-xf.t[i]) as V3;
  const shift=(v:V3,key:string)=>{
    const offset=attrOf(id,key,vec(),l);
    for(let c=0;c<3;c++) if(Number.isFinite(offset[c])) v[c]+=clamp(offset[c],-20,20);
    return v;
  };
  const fixed:number[]=[];
  let pattern:Pattern;
  if(line){
    const at=(t:number)=>shape===2?vec(0,L*(.5-t),0):shape===1
      ?vec(L*.5*Math.sin((t-.5)*2),0,L*.5*(Math.cos((t-.5)*2)-.75)):vec(L*(t-.5),0,0);
    const points=[{t:0,p:shift(at(0),'start'),pin:!!(fix&1)},{t:.5,p:shift(at(.5),'middle'),pin:false},
      {t:1,p:shift(at(1),'end'),pin:!!(fix&2)}];
    if(shape===1) for(const t of [.125,.25,.375,.625,.75,.875]) points.push({t,p:at(t),pin:false});
    for(const i of [1,2]){
      const t=value(id,'pin'+i,0,0,.99,l);
      if(!t) continue;
      const existing=points.find(q=>Math.abs(q.t-t)<.001);
      if(existing){ existing.pin=true; shift(existing.p,'offset'+i); }
      else points.push({t,p:shift(at(t),'offset'+i),pin:true});
    }
    const path=points.sort((a,b)=>a.t-b.t).map((q,i)=>{ if(q.pin) fixed.push(i); return point(q.p); });
    for(const key of ['from','to']){
      const target=attrOf<string>(id,key,'',l);
      if(!target) continue;
      const i=key==='from'?0:path.length-1;
      const [source,name]=target.split('#'),anchor=name && anchorOf(source,name,l,id);
      if(anchor) path[i]=anchor;
      if(!fixed.includes(i)) fixed.push(i);
    }
    pattern={path,fixed,spacing:.15};
  } else {
    const hang=!pad && shape===2,y=hang?W/2:0,z=hang?0:-W/2;
    if(fix&1) fixed.push(0);
    if(fix&2) fixed.push(1);
    pattern={path:[point(vec(-L/2,y,z)),point(vec(L/2,y,z))],fixed,fixedEdge:fix===4,
      width:vector(hang?vec(0,-W,0):vec(0,0,W)),depth:pad?vector(vec(0,mat.thickness,0)):undefined,
      slack:!pad && shape!==0?1.12:1,spacing:pad?.26:.17};
  }
  const bulb=kind==='hose' && L>=1.2 && !fixed.length && attrOf(id,'bulb',false,l);
  const body=new FlexBody(id,bulb?'掃除スポイト':base.name,mat,pattern);
  if(bulb){body.bulb=true;body.bounds()}
  return body;
}

function preview(body:FlexBody){
  const mb=new MeshBuilder(),rgb=body.mat.color;
  if(body.rows===1) smoothTube(mb,body.pos,body.radius,()=>hex('#'+rgb.toString(16).padStart(6,'0')),.85,7);
  else {
    for(const p of body.pos) mb.vertex(...p,0,1,0,rgb>>16,(rgb>>8)&255,rgb&255,.85,0);
    const f=body.facets;
    for(let i=0;i<f.length;i+=3){
      mb.tri(f[i],f[i+1],f[i+2],0,0,0);
      mb.tri(f[i],f[i+2],f[i+1],0,0,0);
    }
  }
  return mb.finish();
}
export function registerFlex(add:(body:FlexBody)=>void){
  for(const kind of fabrics){
    const src='flex:'+kind;
    const variant=(id:string,l:FieldLayout)=>{
      const b=makeFlex(kind,id,IDENT,l);
      return {box:b.box,sd:(x:number,y:number,z:number)=>b.closest(x,y,z).d,preview:()=>preview(b)};
    };
    for(const id of [src,...clonesOf(src).map(c=>c.id)]){
      registerField({id,src:id===src?undefined:src,kind:'prop',cat:'柔軟物',adapter:'static',catalogOnly:id===src,
        label:MATERIALS[kind].name+(id===src?'':' '+id.split('~')[1]),attrs:attrs(kind),pivot:vec(),variant,
        ops:{create:true,dup:true,del:true,rot:[true,true,true]},...variant(id,FIELD.layout),noContact:true,
        note:'座標は物の中心が原点です。反映してプレイで変形が始まります。'});
      if(id!==src && !hiddenField(id)) add(makeFlex(kind,id,effXf(id)));
    }
  }
}
