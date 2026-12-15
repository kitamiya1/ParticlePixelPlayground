import { defineFieldProp } from './AquaFieldProps';
import { mapPoint, xfMatrix, xfInverse, type V3, editOf } from './AquaField';

// 本体寸法。車輪や歯車の回転軸は X、前進は -Z。物性はゲーム内の模型用。
const parts = {
  deck:    ['穴あきシャーシ',1.32,.16,2.32,.18,.82,.54],
  axle:    ['車軸',1.84,.13,.13,.038,.25,.4],
  wheel:   ['ゴム車輪',.24,.62,.62,.042,.72,.94],
  gear:    ['減速ギア',.14,.32,.32,.024,.54,.34],
  motor:   ['小型モーター',.56,.36,.38,.12,.26,.42],
  cell:    ['乾電池',.68,.28,.28,.13,.25,.48],
  wire:    ['二芯リード線',.48,.13,.23,.02,.72,.58],
  switch:  ['正逆スイッチ',.38,.18,.27,.024,.8,.55],
  bolt:    ['固定ネジ',.24,.19,.19,.035,.18,.42],
  magnet:  ['棒磁石',.49,.18,.23,.1,.18,.45],
  pulley:  ['巻き上げ滑車',.33,.48,.48,.06,.44,.47],
  beam:    ['角材',.28,1.92,.28,.14,1.42,.68],
  pontoon:['中空フロート',.44,.48,2.2,.13,7,.6],
} as const;
export type Part = keyof typeof parts;
export const partId = (k:Part)=>'prop:kit-'+k;
export function kind(id:string):Part|'material' {
  const k=id.split('~')[0].slice(9);
  return id.startsWith('prop:kit-') && Object.hasOwn(parts,k) ? k as Part : 'material';
}
export const size=(k:Part):V3=>[parts[k][1],parts[k][2],parts[k][3]];
export const nameOf=(k:Part)=>parts[k][0];

const steel=0xaabfc8, dark=0x263647, cream=0xffedbf, red=0xe74d36, gold=0xf2ae35, teal=0x198783;
export function registerMachineParts(){
  for(const k of Object.keys(parts) as Part[]){
    const [label,w,h,d,mass,buoyancy,friction]=parts[k], id=partId(k);
    const round=['wheel','axle','motor','gear','cell','pulley','bolt'].includes(k);
    defineFieldProp({id,label,cat:'工作部品',catalogOnly:!editOf(id),
      note:'鋏で挟んで工作。車軸の両端に車輪、電源とリード線でモーターを駆動。',
      attrs:[
        {key:'mass',label:'質量',kind:'num',def:mass,min:.01,max:5,step:.01},
        {key:'friction',label:'摩擦係数',kind:'num',def:friction,min:0,max:2,step:.01},
        {key:'buoyancy',label:'全没時の浮力 / 自重',kind:'num',def:buoyancy,min:0,max:10,step:.05},
      ],
      shape:a=>({
        box:{min:[-w/2,-h/2,-d/2],max:[w/2,h/2,d/2]}, color:steel,
        physics:{material:k==='beam'?'wood':'rock',mass:Number(a('mass')),friction:Number(a('friction')),
          buoyancy:Number(a('buoyancy')),soaked:0,absorption:0},
        sd(x,y,z){
          const u=Math.abs(x)-w/2,v=round?Math.hypot(y,z)-h/2:Math.abs(y)-h/2,t=round?-1:Math.abs(z)-d/2;
          return Math.hypot(Math.max(0,u),Math.max(0,v),Math.max(0,t))+Math.min(0,Math.max(u,v,t));
        },
        draw(mb,xf,pivot){
          const m=xfMatrix(xf,pivot), n=xfInverse(xf,pivot);
          const quad=(p:V3[],normal:V3,c:number)=>{
            const [x,y,z]=normal;
            const base=mb.vertexCount;
            for(const v of p)mb.vertex(...mapPoint(m,...v),n[0]*x+n[4]*y+n[8]*z,n[1]*x+n[5]*y+n[9]*z,
              n[2]*x+n[6]*y+n[10]*z,c>>16,(c>>8)&255,c&255,.84,.15);
            mb.triByNormals(base,base+1,base+2);mb.triByNormals(base,base+2,base+3);
          };
          const box=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>{
            for(let i=0;i<3;i++)for(const s of [-1,1]){
              const normal:V3=[0,0,0];normal[i]=s;
              quad([0,1,3,2].map(j=>[x,y,z].map((v,b)=>v+[w,h,d][b]*.5*(b===i?s:(j&(b===(i+1)%3?1:2))?1:-1)) as V3),normal,c);
            }
          };
          // 同心の輪と端面を一つのフィールドメッシュに焼く。
          const drum=(x:number,l:number,r:number,c:number, stripe=c,count=20)=>{
            for(let j=0;j<count;j++){
              const angle=(i:number)=>2*Math.PI*i/count;
              const p=(side:number,i:number,t=r):V3=>[x+side*l/2,t*Math.cos(angle(i)),t*Math.sin(angle(i))];
              quad([p(-1,j),p(1,j),p(1,j+1),p(-1,j+1)],[0,Math.cos(angle(j+.5)),Math.sin(angle(j+.5))],j%2?c:stripe);
              for(const s of [-1,1]){
                const a=mb.vertexCount;
                for(const v of [p(s,j),p(s,j+1),p(s,j,0)])mb.vertex(...mapPoint(m,...v),s*n[0],s*n[1],s*n[2],c>>16,(c>>8)&255,c&255,.86,.15);
                mb.triByNormals(a,a+1,a+2);
              }
            }
          };
          switch(k){
            case 'deck':
              box(0,0,0,w,h,d,teal);
              for(const s of [-1,1]){
                box(.61*s,.085,0,.064,.034,d,0x55c5ae);
                box(0,.084,s*1.075,1.16,.02,.067,s===1?red:cream);
                for(let i=-4;i<=4;i++)box(.52*s,.082,.22*i,.072,.012,.078,dark);
              }
              break;
            case 'wheel':
              drum(0,.21,.31,0x202532,0x374050,32);
              drum(0,.22,.215,cream);drum(0,.228,.164,teal);drum(0,.24,.081,steel);
              for(let i=0;i<6;i++)box(0,.12*Math.cos(i*Math.PI/3),.12*Math.sin(i*Math.PI/3),.231,.047,.047,cream);
              break;
            case 'axle':drum(0,w,.055,steel);for(const s of [-1,1])drum(s*.67,.095,.077,gold);break;
            case 'cell':drum(0,.62,.14,dark);drum(.2,.17,.143,red);drum(-.29,.041,.143,steel);drum(.32,.04,.072,gold);
              box(.2,.144,0,.1,.012,.022,cream);box(.2,.144,0,.022,.012,.1,cream);break;
            case 'motor':drum(-.033,.41,.18,steel);drum(-.23,.09,.179,0x2c72a6);drum(.2,.16,.046,steel);drum(.236,.066,.082,gold,dark,12);break;
            case 'gear':
              drum(0,.1,.136,gold);drum(0,.14,.059,steel);
              for(let i=0;i<12;i++)box(0,.143*Math.cos(i*Math.PI/6),.143*Math.sin(i*Math.PI/6),.09,.047,.047,gold);
              break;
            case 'wire':
              for(const s of [-1,1]){
                box(0,0,s*.054,.43,.062,.067,s>0?red:dark);
                box(s*.187,0,0,.106,.13,.23,cream);box(s*.192,.067,0,.038,.009,.18,gold);
              }
              break;
            case 'switch':box(0,-.029,0,w,.122,d,dark);box(0,.047,0,.31,.025,.17,steel);box(-.058,.073,0,.136,.06,.17,red);break;
            case 'bolt':drum(0,.24,.052,steel,dark,12);drum(.078,.084,.095,steel);box(.12,0,0,.008,.15,.024,dark);break;
            case 'magnet':for(const s of [-1,1])box(s*w/4,0,0,w/2,h,d,s<0?red:0x3064bf);box(0,0,0,.052,.19,.24,cream);break;
            case 'pulley':drum(0,w,.074,steel);drum(0,.2,.155,0xb88047);
              for(const s of [-1,1])drum(s*.112,.065,.24,gold);
              drum(0,.317,.094,dark);break;
            case 'beam':box(0,0,0,w,h,d,0xcb9253);
              for(let i=-3;i<=3;i++)box(0,i*.25,0,.084,.075,.283,0x764631);break;
            case 'pontoon':box(0,0,0,w,h,d,cream);
              for(const s of [-1,1])box(0,0,s*.74,.45,.49,.145,red);break;
          }
        }
      })
    });
  }
}

