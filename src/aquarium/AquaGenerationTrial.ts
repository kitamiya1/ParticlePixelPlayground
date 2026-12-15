// 保存しない検証入口専用。脱皮ごとに通常の配分、上限、履歴、潜在形質を通す。
import { LEG_BUILD } from './AquaCrabBody';
import { eachPeriod, recordFood, recordMolt, type CrabLifeRecord } from './AquaLifeRecord';
import { expressTrait, type CrabGenes } from './AquaGenetics';
import { ABILITY_LABEL, JUV_TUNE, MOLT_AT, growthSize, type GrowthSave } from './AquaGrowth';
import { planMolt, type MoltChange } from './AquaMoltDevelopment';
import type { Nutrition } from './AquaEat';

export const lifestyles = {
  swim: '魚を食べ、流れに逆らって泳ぐ',
  climb: 'エビを食べ、岩壁を登る',
  burrow: '貝を食べ、左の鋏で巣を掘る',
  carry: '粒餌を食べ、右腕で石を運ぶ',
};

export function simulateSeason(style: keyof typeof lifestyles, rec: {id:string;life:CrabLifeRecord;genes?:CrabGenes},
  body: GrowthSave, food: Nutrition, snapshot:(body:GrowthSave,size:number)=>MoltChange['before'], minMolts:number) {
  const kind = ({swim:'fish',climb:'shrimp',burrow:'snail',carry:'pellet'} as const)[style];
  const life=rec.life;
  do {
    const juvenile = !!body.juv;
    const gain = juvenile ? JUV_TUNE.need : Math.max(40,(MOLT_AT[body.molts] ?? 0)-food.total);
    food.add(kind,gain);
    recordFood(life,kind,1,gain,1,style==='burrow'?'L':'R',5);
    eachPeriod(life,p=>{
      p.seconds+=60;
      const band = style==='climb' || style==='carry' ? 'land' : 'fresh';
      p.water[band]=(p.water[band]??0)+60;
      (p.localWork??={})[band]=25;
      for (const [i,key] of LEG_BUILD.entries()) (p.support??={})[key]=style==='swim' ? i%4===3 ? 25 : 2 : 12;
      if (style==='swim') { p.distance.swim=(p.distance.swim??0)+30; p.againstCurrent=(p.againstCurrent??0)+12; }
      if (style==='climb') { p.distance.climb=(p.distance.climb??0)+18; p.ascent=(p.ascent??0)+10; }
      if (style==='burrow') { p.dug+=1; p.narrow=(p.narrow??0)+32; ((p.claw??={}).L??={}).sand=(p.claw?.L?.sand??0)+1; }
      if (style==='carry') {
        p.carried++; p.carryDistance+=12; p.distance.walk=(p.distance.walk??0)+20;
        const arm=(p.claw??={}).R??={};
        arm.carry=(arm.carry??0)+12; arm.lift=(arm.lift??0)+3; arm.reach=(arm.reach??0)+6;
      }
    });
    body.soft=0;
    const before=snapshot(body,growthSize(body));
    const plan=planMolt(rec.id,body,life);
    const key=expressTrait(rec.genes,body.abilities,life.sinceMolt);
    if (key) plan.reasons=['暮らしから発現　'+ABILITY_LABEL[key], ...plan.reasons.slice(0,1)];
    body.adultSize=plan.adultSize;
    body.development=plan.development;
    if (juvenile) { body.juv=body.juv!-1; food.total-=JUV_TUNE.need; }
    else body.molts=Math.min(MOLT_AT.length,body.molts+1);
    recordMolt(life,{before,after:snapshot(body,growthSize(body)),reasons:plan.reasons,regenerated:[]},plan.carry);
  } while (body.juv || body.molts<Math.min(MOLT_AT.length,minMolts));
}
