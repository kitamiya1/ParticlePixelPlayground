import type { LifePeriod } from './AquaLifeRecord';

// 一日はプレイ12分、季節は7日ごと。オフライン・一時停止・記録の閲覧中は進めない。
export const DAY_SECONDS=720;
const START_MINUTE=5*60+30;
const WEEK_SECONDS=DAY_SECONDS*7;
const FIRST_VISIT=DAY_SECONDS*(6+(11*60-START_MINUTE)/1440);
const week='月火水木金土日';
const seasons=['春','夏','秋','冬'];
const pad=(n:number)=>String(n).padStart(2,'0');

export function houseClock(seconds:number) {
  const total=Math.floor(Math.max(0,seconds)*1440/DAY_SECONDS)+START_MINUTE;
  const day=Math.floor(total/1440);
  const minute=total%1440;
  const season=Math.floor(day/7)%seasons.length;
  const sky=(day*19+Math.floor(day/3)*7)%13;
  const weather=sky<6?'晴れ':sky<10?'曇り':season===3?'雪':'雨';
  const half=[360,429,346,292][season];
  const daylight=Math.max(0,Math.cos((minute-720)*Math.PI/(2*half)));
  const gain=daylight*(weather==='晴れ' ? 1 : weather==='曇り' ? .62 : .38);
  // 部屋の暗さ（0 = 昼、1 = 夜）：外の光が窓の 45% を切ると暗くなり始める。雨の日中は少し暗い
  const night=1-Math.min(1,gain/.45);
  return {day,minute,weather,night,windowGain:.15+Math.round(gain*12)/12,windowTint:windowTint(daylight,minute<720,weather),
    label:seasons[season]+'　'+(day+1)+'日目（'+week[day%7]+'） '+pad(Math.floor(minute/60))+':'+pad(minute%60)+'　'+weather};
}

// 窓から入る光の色味（調整の窓の色に掛ける）。日中は白、朝は桃色がかった橙、夕方は琥珀色、夜は月明かりの青。
// 曇り・雨・雪は灰色へ寄せる。段は 1/8 刻み（色が変わるたびに照度を合成し直すので、ゲーム内の毎分は変えない）
const TINT={day:[255,255,255],dawn:[255,178,150],dusk:[255,158,96],night:[118,140,205],grey:[210,214,222]};
export function windowTint(daylight:number,morning:boolean,weather:string){
  const q=(v:number)=>Math.round(Math.max(0,Math.min(1,v))*8)/8;
  const low=morning?TINT.dawn:TINT.dusk;
  // 日の出・日の入りの前後（daylight 0〜0.45）で夜→朝焼け・夕焼け→昼
  const dayK=q((daylight-.16)/.3);
  const sky=daylight<=0?TINT.night:daylight<.16?mix(TINT.night,low,q(daylight/.16)):mix(low,TINT.day,dayK);
  const c=weather==='晴れ'?sky:mix(sky,TINT.grey,weather==='曇り'?.5:.7);
  return (Math.round(c[0])<<16)|(Math.round(c[1])<<8)|Math.round(c[2]);
}
function mix(a:number[],b:number[],k:number){return a.map((v,i)=>v+(b[i]-v)*k);}

// 経過時間の区間境界を一回だけ通る。ロード時に過去の訪問を再生しない。
export function visitDue(before:number,now:number){
  return Math.floor((now-FIRST_VISIT)/WEEK_SECONDS)>Math.floor((before-FIRST_VISIT)/WEEK_SECONDS);
}

export function refillBag(bag:{bodyHeld:boolean;sealHeld:boolean;left:number;phi:number},capacity:number) {
  if(bag.bodyHeld||bag.sealHeld||bag.left!==0||bag.phi>.1||!Number.isFinite(capacity)||capacity<1)return false;
  bag.left=Math.round(capacity);
  return true;
}

/** 一度に一つだけ。見つけていない場所の名前、未記録の履歴を先取りしない。 */
export function homeHint(p:LifePeriod,found:number) {
  if((p.distance.walk??0)<.65)return 'まずは足元の砂を少し歩いて、動きやすい向きを探そう。';
  if(!p.carried)return '小石のそばで片方のハサミを閉じたまま、横へ一歩。運べるかな。';
  if(!Object.values(p.food).some(food=>food.amount>0))return '食べられるものを挟んだら、食べる操作を長押ししてみよう。';
  if(!p.dug)return '明るい砂の上で掘ってみよう。小さなくぼみが隠れ場所になる。';
  if(!p.filled)return '手元の砂を平らな場所に盛って、段差を作ってみよう。';
  if(found<3)return '水の流れをたどって、岩陰から違う景色を探そう。';
  return '景色を残すなら「個体記録」の写真から。訪れた場所のことも読めるよ。';
}
