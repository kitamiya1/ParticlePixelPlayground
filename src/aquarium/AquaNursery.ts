// 飼育比較専用。時刻はミリ秒、成長と抱卵はゲーム内の秒数。成長率などは遊びやすさのための仮値。
export const CARE_KEY='ppp.aquarium.nursery.v1';
export const CARE={ shrimp:12, plants:6, hatch:90, adult:200, crop:160, offline:21600, mutation:.08 };
type Sex='F'|'M';
type Kind='grass'|'rhizome';

export interface Bee {
  id:number;
  sex:Sex;
  name:string;
  age:number;
  white:number;
  red:number;
  mother:number;
  father:number;
  isolated:boolean;
}
export interface Cutting {slot:number; kind:Kind; growth:number; hue:number;}
export interface Nursery {
  version:1;
  saved:number;
  stock:Bee[];
  eggs:null|{seconds:number;young:Bee[]};
  beds:Cutting[];
  food:number;
  waste:number;
  cuttings:number;
  bubbles:boolean;
  helper:boolean;
}
export interface Conditions {
  light:boolean;
  fresh:boolean;
  substrate:number;
  depth:number;
  flow:number;
}
const limit=(x:number)=>Math.min(1,Math.max(0,x));

export function freshNursery(now:number):Nursery {
  return {version:1,saved:now,stock:['紅','更紗','朱','白雪'].map((name,i)=>({
    id:i+1,name,sex:i%2?'F':'M',white:[.24,.4,.68,.88][i],red:[.93,.82,.56,.7][i],
    age:CARE.adult,mother:0,father:0,isolated:false,
  })),eggs:null,food:.7,waste:.09,cuttings:0,bubbles:true,helper:false,
    beds:[{slot:0,kind:'grass',growth:.72,hue:0},{slot:2,kind:'rhizome',growth:1,hue:0}]};
}

export function environment(n:Nursery,c:Conditions) {
  const oxygen=limit(.44+.27*c.flow+(n.bubbles?.32:0)+(c.light?.03*n.beds.length:0)-n.waste*.39);
  const submerged=c.depth>.65;
  const water=c.fresh&&submerged?limit(1-n.waste*.82)*limit(oxygen*1.55):0;
  return {oxygen,water,fit:water>.46,status:!c.fresh?'淡水に戻そう':!submerged?'水深が足りない':oxygen<.4?'酸素が少ない':n.waste>.52?'底の掃除がおすすめ':'穏やか'};
}

export function advanceNursery(n:Nursery,c:Conditions,now:number) {
  if(!Number.isSafeInteger(now)||now<=n.saved)return 0;
  let dt=Math.min((now-n.saved)/1000,CARE.offline);
  n.saved=now;
  let born=0;
  // 抱卵時に決まった一腹だけを孵す。離席中に新しい親や事故死を発生させない。
  while(dt>0) {
    const {water,fit}=environment(n,c);
    const elapsed=Math.min(30,dt,fit&&n.eggs?n.eggs.seconds:Infinity);
    dt-=elapsed;
    const food=.15+.85*limit(n.food*3);
    for(const a of n.stock) if(!a.isolated)a.age=Math.min(CARE.adult,a.age+elapsed*food*water);
    n.food=limit(n.food-elapsed*n.stock.length/5200);
    if(n.helper&&n.food<.15&&n.cuttings>0){n.cuttings--;n.food=.49;}
    const absorption=n.beds.length*(c.light?.000054:.000009);
    n.waste=limit(n.waste+elapsed*(n.stock.length*.000028*food-absorption-(n.helper?.00015:0)));
    if(c.light) for(const plant of n.beds) {
      const factor=plant.kind==='grass'?Math.min(1,c.substrate):.7;
      plant.growth=limit(plant.growth+elapsed*factor*(.52+.48*food)*water/CARE.crop);
    }
    if(n.eggs&&fit) {
      n.eggs.seconds-=elapsed;
      if(n.eggs.seconds<1e-6){
        born=n.eggs.young.length;
        n.stock.push(...n.eggs.young);
        n.eggs=null;
      }
    }
  }
  return born;
}

export function breedBee(n:Nursery,c:Conditions,f:number,m:number,name:string,random=Math.random) {
  const mother=n.stock.find(a=>a.id===f&&a.sex==='F');
  const father=n.stock.find(a=>a.id===m&&a.sex==='M');
  if(n.eggs||!mother||!father||mother.isolated||father.isolated||mother.age<CARE.adult||father.age<CARE.adult||
    !environment(n,c).fit||n.food<.28||n.stock.length>=CARE.shrimp)return false;
  const inherit=(a:number,b:number)=>limit(a*.5+b*.5+(random()-.5)*(random()<CARE.mutation?.5:.13));
  const line=name.trim().slice(0,14)||mother.name;
  n.eggs={seconds:CARE.hatch,young:Array.from({length:Math.min(2,CARE.shrimp-n.stock.length)},(_,i)=>({
    id:n.stock.length+i+1,sex:random()<.5?'F':'M',age:0,name:line,mother:f,father:m,
    white:inherit(mother.white,father.white),red:inherit(mother.red,father.red),isolated:false,
  }))};
  n.food=limit(n.food-.16);
  return true;
}

export type CareAction='feed'|'clean'|'air'|'divide'|'harvest'|'transplant'|'isolate'|'helper';
export function tend(n:Nursery,action:CareAction,id:number,random=Math.random) {
  const bed=n.beds.find(p=>p.slot===id);
  const bee=n.stock.find(a=>a.id===id);
  if(action==='clean') n.waste*=.32;
  else if(action==='feed') {n.waste=limit(n.waste+(n.food>.8?.17:.04));n.food=limit(n.food+.36);}
  else if(action==='air') n.bubbles=!n.bubbles;
  else if(action==='helper') n.helper=!n.helper;
  else if(action==='isolate') {
    if(!bee||n.eggs?.young[0].mother===bee.id)return false;
    bee.isolated=!bee.isolated;
  } else {
    if(!bed)return false;
    if(action==='harvest') {
      if(bed.growth<1||n.cuttings>=99)return false;
      bed.growth=.38;
      n.cuttings++;
    } else {
      const empty=Array.from({length:CARE.plants},(_,i)=>(id+i+1)%CARE.plants).find(s=>!n.beds.some(p=>p.slot===s));
      if(empty===undefined)return false;
      if(action==='transplant')bed.slot=empty;
      else {
        if(bed.growth<.75)return false;
        bed.growth=.52;
        n.beds.push({...bed,slot:empty,growth:.3,hue:random()<CARE.mutation?1-bed.hue:bed.hue});
      }
    }
  }
  return true;
}

function valid(n:Nursery) {
  const unit=(x:number,max=1)=>Number.isFinite(x)&&x>=0&&x<=max;
  const index=(x:number,max:number)=>Number.isInteger(x)&&unit(x,max);
  if(!n||n.version!==1||!Number.isSafeInteger(n.saved)||n.saved<0||!Array.isArray(n.stock)||n.stock.length<4||
    n.stock.length>CARE.shrimp||!Array.isArray(n.beds)||n.beds.length<2||n.beds.length>CARE.plants||
    !unit(n.food)||!unit(n.waste)||!index(n.cuttings,99)||typeof n.bubbles!=='boolean'||typeof n.helper!=='boolean')return false;
  if(n.eggs!==null&&(!n.eggs||!Array.isArray(n.eggs.young)||n.eggs.young.length<1||n.eggs.young.length>2||
    !unit(n.eggs.seconds,CARE.hatch)||n.eggs.seconds<=0))return false;
  const all=n.stock.concat(n.eggs?.young??[]);
  if(all.length>CARE.shrimp||!all.every((a,i)=>a&&a.id===i+1&&['F','M'].includes(a.sex)&&typeof a.name==='string'&&a.name.length<=14&&
    unit(a.white)&&unit(a.red)&&unit(a.age,CARE.adult)&&typeof a.isolated==='boolean'&&
    (i<4 ? a.mother===0&&a.father===0 :
      index(a.mother,i)&&index(a.father,i)&&n.stock[a.mother-1]?.sex==='F'&&n.stock[a.father-1]?.sex==='M')))return false;
  if(n.eggs&&!n.eggs.young.every(a=>a.age===0&&!a.isolated&&a.mother===n.eggs!.young[0].mother&&
    a.father===n.eggs!.young[0].father&&!n.stock[a.mother-1].isolated))return false;
  return n.beds.every(p=>p&&index(p.slot,CARE.plants-1)&&['grass','rhizome'].includes(p.kind)&&unit(p.growth)&&index(p.hue,1))&&
    new Set(n.beds.map(p=>p.slot)).size===n.beds.length;
}

/** 比較槽だけの小さな記録。通常版のスロットとPC内ゲームには接続しない。 */
export function openNursery(store:Pick<Storage,'getItem'|'setItem'>|null,now:number) {
  let last:string|null=null;
  let n=freshNursery(now);
  let message=store?'飼育記録のみ自動保存':'今回だけ・記録なし';
  try{
    last=store?.getItem(CARE_KEY)??null;
    if(last!==null) {
      const prior=JSON.parse(last) as Nursery;
      if(!valid(prior))throw new Error();
      n=prior;
    }
  }catch{store=null;message='記録を読めず、上書きせずに体験中';}
  return {n, status:()=>message, save(){
    if(!store)return false;
    try {
      if(last!==store.getItem(CARE_KEY)){
        message='別タブで更新済み・保存停止';
        store=null;
        return false;
      }
      const next=JSON.stringify(n);
      store.setItem(CARE_KEY,next);
      last=next;
      return true;
    }catch{store=null;message='保存できません・今回だけ';return false;}
  }};
}
