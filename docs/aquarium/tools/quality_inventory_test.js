// Vite の aquarium.html?trial=household で実行。保存や配置は変更しない。
import { FIELD_REG, FIELD_TRIAL } from '/src/aquarium/AquaField.ts';
import { catalog, placeableStudies } from '/src/aquarium/StudyCatalog.ts';
import { records, reviews, changes, previous } from '/src/aquarium/StudyQuality.ts';
import { samples } from '/src/aquarium/StudyMaterials.ts';
import { CREATURE_ROSTER } from '/src/aquarium/AquaCreatureRoster.ts';
import { specimens } from '/src/aquarium/crabLab/Specimen.ts';

export function testQuality(){
  if(FIELD_TRIAL!=='household'||!FIELD_REG.size)throw Error('住戸試走の初期状態で実行');
  const ids=new Set(records.map(r=>r.id)), missing=[];
  if(ids.size!==records.length)throw Error('重複した品質記録');
  for(const r of catalog)if(!ids.has(r.id)||!reviews.find(v=>v.study===r)?.reason)missing.push(r.id);
  for(const r of CREATURE_ROSTER)if(!ids.has('roster:'+r.id))missing.push(r.id);
  for(const id of Object.keys(specimens))if(!ids.has('classic:'+id)&&!ids.has('real:'+id))missing.push(id);
  for(const id of placeableStudies)if(!FIELD_REG.has('prop:trial-'+id))missing.push(id);
  for(const id of FIELD_REG.keys()){
    if(id.startsWith('prop:trial-')? !placeableStudies.has(id.slice(11)):!ids.has(id))missing.push(id);
  }
  for(const r of records)if(r.href?.includes('&editor=')&&!FIELD_REG.has(r.id))missing.push(r.id);
  for(const id of samples)if(!changes.some(r=>r.id===id))missing.push(id);
  if(missing.length)throw Error('登録の差分 '+missing.join(', '));
  for(const row of changes){
    const old=previous(row);
    if(old&&old.build().tri.triCount===row.build().tri.triCount)throw Error('新旧が同じ '+row.id);
  }
  return {studies:catalog.length,field:FIELD_REG.size,placeable:placeableStudies.size,
    records:records.length,changed:changes.length,materials:samples.length};
}
