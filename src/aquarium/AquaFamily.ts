import type { StatusIndividual } from './AquaCrabStatus';
import { encounter } from './AquaHeritage';
import { WILD_MATE } from './AquaGenetics';

type Relative = Pick<StatusIndividual,'id'|'name'|'generation'|'state'|'parentIds'>;
export interface Kin {
  id:string;
  name:string;
  record?:Relative;
}

// 表示時に参照する。古い片親の記録を補完せず、所在不明の親を野生扱いしない。
export function familyOf(current: Relative, all: readonly Relative[]) {
  const index=new Map(all.map(row=>[row.id,row]));
  const parents=(r:Relative)=>[...new Set(r.parentIds)].filter(id=>id && id!==r.id).slice(0,2);
  const kin=(id:string):Kin=>{
    const record=index.get(id);
    const name=record?.name ?? encounter(id)?.name ?? (id===WILD_MATE.id || id==='mate' ? WILD_MATE.name : '記録のない親');
    return {id,name,record};
  };
  const up=parents(current).map(kin);
  const down=all.filter(row=>row.id!==current.id && parents(row).includes(current.id)).map(r=>kin(r.id));
  const grandparents=up.map(parent=>parent.record ? parents(parent.record).map(kin) : []);
  return {grandparents,parents:up,children:down};
}

// 既存の生活記録からのみ判定。解除時刻・親の履歴・過去の姿を作らない。
export function milestones({life}: Pick<StatusIndividual,'life'>) {
  const p=life.lifetime, results:string[]=[];
  if(Object.values(p.food).some(v=>v.finished>0)) results.push('はじめての完食');
  if(p.dug>0 && p.filled>0) results.push('砂の造形師');
  if(p.carried>0 && p.carryDistance>1) results.push('小さな運び屋');
  if(p.spots.length>=3) results.push('寄り道びより');
  if(p.tanks.length>=2) results.push('水槽を渡って');
  if(p.combat.escaped) results.push('九死に一生');
  if(p.combat.regenerated) results.push('もう一度、この脚で');
  if(life.molts>=3) results.push('三枚目の殻');
  return results;
}
