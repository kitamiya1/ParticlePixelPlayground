import {defineFieldProp} from '../AquaFieldProps';
import {WORLD_PER_MM as mm} from '../AquaCreatureSize';
import {type FieldAttr,type FieldAttrValue,type V3} from '../AquaField';
import type {Card} from '../../media/library';

export const mediaProp='prop:media';
export function physical(card:Card,style:number){
  const [w,h,d]=card.size??[100,100,30],model=style===4;
  const scale=model?Math.min(1,2000/Math.max(w,h,d)):(style===1?130:style===2?48:style===3?54:210)/Math.max(w,h);
  const sizes:V3=[w*scale,h*scale,model?d*scale:style===1?18:style===3?5:2];
  return {style,dimensions:sizes.map(v=>Math.max(1,+v.toFixed(2))) as V3,fixed:style===0,
    mass:model?.035:style===1?.12:.008,material:style===2?1:0,peel:style===2,collision:model&&card.profile?2:0,profile:card.profile??''};
}
const attrs:FieldAttr[]=[
  {key:'dimensions',kind:'vec3',label:'実寸 幅・高さ・奥行',def:[130,90,4],unit:'mm',min:1,max:2400},
  {key:'origin',kind:'vec3',label:'原点 中心からのずれ',def:[0,0,0],unit:'mm'},
  {key:'fixed',kind:'bool',label:'固定する',def:true},
  {key:'peel',kind:'bool',label:'可動時に鋏で剥がす',def:false},
  {key:'material',kind:'enum',label:'材質',def:0,options:[[0,'樹脂・石'],[1,'木・紙（吸水）']]},
  {key:'mass',kind:'num',label:'質量',def:.035,min:.001,max:50,step:.001,unit:'kg'},
  {key:'friction',kind:'num',label:'摩擦係数',def:.54,min:0,max:2,step:.01},
  {key:'buoyancy',kind:'num',label:'全没時の浮力 / 自重',def:.6,min:0,max:3,step:.01},
  {key:'collision',kind:'enum',label:'当たり判定',def:0,options:[[0,'箱'],[1,'楕円体'],[2,'モデルの輪郭（5段）'],[3,'表示のみ']]},
  {key:'hit',kind:'vec3',label:'当たり判定の倍率',def:[1,1,1],min:.1,max:2,step:.01},
];
export function dimensions(a:(key:string)=>FieldAttrValue){
  const vec=(k:string,def:V3,lo:number,hi:number)=>{
    const v=a(k);
    return (Array.isArray(v)?v:def).map(n=>Math.min(hi,Math.max(lo,n))) as V3;
  };
  const size=vec('dimensions',[130,90,4],1,2400).map(v=>v*mm) as V3;
  const center=vec('origin',[0,0,0],-2400,2400).map(v=>-v*mm) as V3;
  return {size,center,hit:vec('hit',[1,1,1],.1,2)};
}
export function registerMedia(){
  defineFieldProp({id:mediaProp,label:'素材パネル・立体',cat:'取り込み素材',catalogOnly:true,attrs,pivot:[0,0,0],
    shapeDefaults:{profile:''},
    note:'素材ライブラリで差し替え・画質・再生を調整。固定を外すと把持可能。ひもの接続点は #grip。',
    shape(a){
      const {size,center,hit}=dimensions(a);
      const semi=size.map((v,i)=>v*hit[i]/2) as V3;
      const min=center.map((n,i)=>n-semi[i]) as V3,max=center.map((n,i)=>n+semi[i]) as V3;
      const collision=a('collision'),wood=a('material')===1;
      const slabs:number[][]=[];
      if(collision===2)try{
        const profile=JSON.parse(String(a('profile')));
        if(Array.isArray(profile)&&profile.length===5)profile.forEach((b,i)=>{
          if(Array.isArray(b)&&b.length===4&&b.every(n=>Number.isFinite(n)&&n>=0&&n<=1)&&b[2]>b[0]&&b[3]>b[1])
            slabs.push([min[0]+2*b[0]*semi[0],min[1]+i*.4*semi[1],min[2]+2*b[1]*semi[2],
              min[0]+2*b[2]*semi[0],min[1]+(i+1)*.4*semi[1],min[2]+2*b[3]*semi[2]]);
        });
      }catch{ /* 箱に戻す */ }
      return {box:{min,max},solid:collision!==3,color:0x8caea9,gripName:'素材',
        anchors:{grip:[center[0],max[1],center[2]]},
        sd(x,y,z){
          if(collision===1)return (Math.hypot((x-center[0])/semi[0],(y-center[1])/semi[1],(z-center[2])/semi[2])-1)*Math.min(...semi);
          if(!slabs.length)return Math.max(min[0]-x,min[1]-y,min[2]-z,x-max[0],y-max[1],z-max[2]);
          let d=Infinity;
          for(const b of slabs)d=Math.min(d,Math.max(b[0]-x,b[1]-y,b[2]-z,x-b[3],y-b[4],z-b[5]));
          return d;
        },
        // The textured surface is supplied separately, after the visibility test.
        draw(){},
        physics:a('fixed')||collision===3?undefined:{material:wood?'wood':'rock',mass:Math.max(.001,Number(a('mass'))),
          friction:Number(a('friction')),buoyancy:Number(a('buoyancy')),absorption:wood?.25:0,soaked:0,peel:a('peel')===true},
      };
    },
  });
}
