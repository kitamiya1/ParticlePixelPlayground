import { CREATURE_SCALE, STUDY_SCALE, sizeRatio, WORLD_PER_MM } from './AquaCreatureSize';
import { SPECIES, type Habitat } from './AquaPopulation';
import { buildFishMesh, buildShrimpMesh, buildBuddyMesh, buildCaddisLarvaMesh, buildMayflyMesh, buildPlanariaMesh, buildSnailMesh } from './AquariumBuild';
import { buildBottomFish } from './bottomFishModel';
import { KIT_PLANTS, care, type KitPlantDef } from './KitPlantDefs';
import { plantPreview } from './KitPlants';
import { morphs, studyCrab, type Morph } from './StudyCrabs';
import { shrimpVariety, medaka, mudskipper, hermit, waterPlant, leviathan } from './StudyLife';
import { furnishings, furnishing, item, phone, type ObjectKind } from './StudyObjects';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import type { CrabShape } from './crabModel';
import { shoreStudies } from './StudyShore';
import { habitatStudies } from './StudyHabitats';
import { creatures } from './StudyCreatures';
import { householdStudies, type StudyJoint } from './StudyHousehold';
import { fishStudies } from './StudyFish';
import { smallWaterStudies } from './StudySmallWater';
import { landStudies } from './StudyLand';

export type World = 'home'|'pc';
export interface Study {
  id: string;
  world: World;
  group: 'カニ'|'生き物'|'植物'|'家具'|'生活用品'|'飼育設備'|'特殊設備'|'家電'|'PC・電子機器'|'飼育用品'|'建具・内装'|'自然物';
  label: string;
  feature: string;
  measure: string;
  mm: number;
  scale: number;
  original?: boolean;
  joint?: StudyJoint;
  plant?:KitPlantDef;
  /** 魚だけの遊泳比較。既存の小魚の遊泳枠を使える数。 */
  school?: 1|3;
  habitat?: readonly Habitat[];
  morph?: Morph;
  motion?: 'tail'|'fin'|'lid'|'float'|'wave'|'paddle'|'fringe'|'scuttle'|'fan'|'curl'|'eel'|'flick'|'ripple'|'stride'|'flap'|'sway'|'hover';
  build: () => { tri:TriMesh; shape?:CrabShape };
}

type CrabId = keyof typeof morphs;
const crabs: [CrabId,string,string,Habitat[]?][] = [
  ['mitten','モクズガニ','掌から生える褐色の毛と、がっしりした腕。',['fresh','brackish']],
  ['redhand','アカテガニ','赤い鋏の雄。厚い甲の前縁に橙色が走る。',[]],
  ['fiddler','シオマネキ','右の大鋏を振る雄。左の小鋏で泥をすくう。',['brackish']],
  ['swimmer','ガザミ','背の左右へ張り出す棘。最後の一対は平たい遊泳脚。',['marine']],
  ['box','トラフカラッパ','丸い背と、虎斑の入った盾のような鋏。',['marine']],
  ['sponge','カイカムリ','後ろ二対の脚で背中のカイメンを支える。',['marine']],
  ['boxer','キンチャクガニ','両手で小さなイソギンチャクを抱える。',['marine']],
  ['shore','イソガニ','磯の隙間に潜む。縞のある歩脚と鋏の斑点。',['marine']],
  ['clay','ツチガニ','積み重なる土の甲板。砂を固める。'],
  ['ivy','ツタガニ','つるのように曲がる鉤で壁に張り付く。'],
  ['flat','ヒラタガニ','薄く広がる甲と小ぶりの鋏で隙間を抜ける。'],
  ['titan','オオウデガニ','左右の太い腕で重量物を支える。'],
  ['firefly','ホタルガニ','背と縁に並ぶ黄緑の発光器。'],
  ['thorn','ハリガニ','外へ反った二列の棘で背を守る。'],
  ['wing','ハネガニ','翼のような青い遊泳脚で水をかく。'],
  ['micro','ミクロガニ','真珠のような丸い甲を持つ極小のカニ。'],
];

function crab(id:'sawagani'|CrabId,label:string,feature:string,habitat?:readonly Habitat[]):Study {
  const original=id==='sawagani', size=original ? CREATURE_SCALE[id] : STUDY_SCALE[id];
  const morph=original ? undefined : morphs[id];
  const world=habitat ? 'home' : 'pc';
  return {id:world+':'+id,world,label,group:'カニ',feature,original,habitat,morph,
    measure:'甲幅',mm:size.mm,scale:sizeRatio(size),build:()=>studyCrab(morph)};
}
const reuse = {
  shrimp:buildShrimpMesh, fish:buildFishMesh, loach:()=>buildBottomFish('loach'), catfish:()=>buildBottomFish('catfish'),
  sunamogri:buildBuddyMesh, caddis:buildCaddisLarvaMesh, mayfly:buildMayflyMesh, snail:buildSnailMesh, planaria:buildPlanariaMesh,
};
const newLife: [keyof typeof STUDY_SCALE,string,string,string,()=>TriMesh,Habitat|undefined,Study['motion']?][] = [
  ['redBee','レッドビーシュリンプ','体長','頭と腹節にまたがる紅白の帯。',()=>shrimpVariety(true),'fresh','tail'],
  ['cherry','チェリーシュリンプ','体長','赤い腹節と淡い背筋。',()=>shrimpVariety(false),'fresh','tail'],
  ['medaka','ミナミメダカ','全長','上向きの口と背の細い光沢。',medaka,'fresh','tail'],
  ['mudskipper','トビハゼ','体長','頭の上の目と、泥を押して進む大きな胸びれ。',mudskipper,'brackish','fin'],
  ['hermit','ホンヤドカリ','甲長','大きな右鋏と背に背負った巻貝。',hermit,'marine'],
  ['leviathan','環灯の主','体長','装甲の隙間に光が走る仮想水槽の巨体。',leviathan,undefined,'wave'],
];
export const goods:[ObjectKind,string,Study['group'],string,number,string][]=[
  ['tower','デスクトップ PC','PC・電子機器','幅',170,'光る電源ボタンとディスクトレイ。'],
  ['mouse','有線マウス','PC・電子機器','全長',106,'中央のホイールと前へ伸びたコード。'],
  ['speaker','卓上スピーカー','PC・電子機器','高さ',162,'木目色の箱と大小の振動板。'],
  ['book','しおりのある本','生活用品','背の長さ',184,'厚い表紙の間から赤いしおりがのぞく。'],
  ['glue','スティックのり','生活用品','高さ',68,'溝のある青いふた。接着道具の候補。'],
  ['thread','糸巻き','生活用品','高さ',42,'芯に巻いた赤い糸と垂れた端。'],
  ['ruler','竹の定規','生活用品','長さ',150,'細かな刻み目のある平板。'],
  ['capsule','カプセル玩具','生活用品','直径',48,'二色の半球と合わせ目。'],
  ['pot','植木鉢','植物','鉢の高さ',95,'素焼きの鉢に植えた観葉植物。'],
  ['heater','水槽ヒーター','飼育設備','本体長',116,'保護カバーと背面の吸盤。'],
  ['bucket','水換えバケツ','飼育用品','持ち手を除く高さ',227,'内側が空いた容器とアーチ状の持ち手。'],
  ['food','餌の容器','飼育用品','高さ',68,'橙色のキャップが目印。'],
  ['ruin','浮遊門','特殊設備','柱の高さ',192,'浮かぶ結晶を支える二本の柱。'],
];

// 配置の対象も標本と同じ ID から導く。比較槽は固有の水槽登録を使う。
export const placeableStudies=new Set([
  'phone',...habitatStudies.map(r=>r.id.slice(5)),
  ...householdStudies.map(r=>r.id.slice(5)),...goods.map(([id])=>id),
]);
placeableStudies.delete('serviceTank');
placeableStudies.delete('ruin');

export const catalog: Study[] = [
  crab('sawagani',SPECIES.sawagani.name,'共通の縮尺の基準。右の鋏が少し大きい。',SPECIES.sawagani.habitat),
  ...crabs.map(row=>crab(...row)),
  ...shoreStudies,
  ...creatures,
  ...habitatStudies,
  ...householdStudies,
  ...fishStudies,
  ...smallWaterStudies,
  ...landStudies,
  ...newLife.map(([id,label,measure,feature,build,habitat,motion]):Study=>{
    const world=habitat?'home':'pc';
    return {id:world+':'+id,label,world,group:'生き物',measure,feature,motion,habitat:habitat?[habitat]:undefined,
      mm:STUDY_SCALE[id].mm,scale:sizeRatio(STUDY_SCALE[id]),build:()=>({tri:build()})};
  }),
  ...(Object.keys(reuse) as (keyof typeof reuse)[]).map((id):Study=>({
    id:'home:'+id,label:SPECIES[id].name,world:'home',group:'生き物',measure:id==='snail'?'殻高':'代表長',
    feature:SPECIES[id].model,habitat:SPECIES[id].habitat,mm:CREATURE_SCALE[id].mm,scale:sizeRatio(CREATURE_SCALE[id]),
    original:true,build:()=>({tri:reuse[id]()}),motion:['fish','shrimp','sunamogri'].includes(id)?'tail':undefined,
  })),
  {id:'home:hornwort',label:'マツモ',world:'home',group:'植物',feature:'節を囲むように並んだ二又の葉。',measure:'茎の長さ',
    habitat:['fresh'],mm:200,scale:200*WORLD_PER_MM,build:()=>({tri:waterPlant(false)})},
  {id:'home:duckweed',label:'アオウキクサ',world:'home',group:'植物',feature:'水面に浮かび、一枚ずつ細い根を伸ばす。',measure:'葉状体の長さ',
    habitat:['fresh'],mm:6,scale:12*WORLD_PER_MM,build:()=>({tri:waterPlant(true)})},
  {id:'home:phone',label:'折りたたみ携帯（ガラケー）',world:'home',group:'PC・電子機器',feature:'赤い筐体と数字キー。蝶番で液晶側が開閉する。',measure:'閉じた長さ',
    mm:111,scale:WORLD_PER_MM,build:()=>({tri:phone()}),motion:'lid'},
  ...goods.map(([id,label,group,measure,mm,feature]):Study=>({
    id:(id==='ruin'?'pc:':'home:')+id,label,world:id==='ruin'?'pc':'home',group,measure,mm,feature,
    scale:WORLD_PER_MM,build:()=>({tri:item(id)}),motion:id==='ruin'?'float':undefined,
  })),
  ...furnishings.map((f):Study=>{
    const model=furnishing(f);
    return {id:f.id,label:f.label,world:'home',group:'家具',measure:'幅',mm:model.mm,scale:1000*WORLD_PER_MM,original:true,
      feature:f.cat+'の仮配置。フィールドと同じ寸法・材質を使用。',build:()=>({tri:model.build()})};
  }),
  ...KIT_PLANTS.map((plant):Study=>({
    id:'plant:kit-'+plant.id,plant,world:'home',group:'植物',label:plant.label,
    feature:plant.sci+'。'+plant.feature+care(plant),measure:'草丈',mm:plant.cm[1]*10,scale:1,
    habitat:['fresh'],motion:'sway',build:()=>({tri:plantPreview(plant)}),
  })),
];

export function studyById(world:World,id:string) {
  return catalog.find(row=>row.world===world && row.id===id);
}
