import { CREATURE_ROSTER } from './AquaCreatureRoster';
import { catalog, placeableStudies, type Study } from './StudyCatalog';
import { bakedOnlyIds, kitSource } from './StudyKits';
import { fabricLimit } from './StudyFabric';
import { plantAssembly } from './StudyHabitats';
import { previousFly } from './StudyLand';
import { natureStudies } from './StudyNature';
import { SCAN_PROPS } from './StudyScanProps';
import inventory from './fieldInventory.json';

// 承認は版に付く。標本室の同名の旧模型へ本編の承認を移さない。
type State='承認済み・維持'|'現行品質で問題なし'|'材質保持移植で改善可能'|'原本の再選定が必要'|'独自制作・再構成が必要'|'保留';
type Result='改善'|'維持'|'保留';
export type Review={id:string; label:string; group:string; state:State; result:Result; reason:string; href?:string; study?:Study};
const work=new Map<string,string>();
function improved(ids:string,method:string){for(const key of ids.split(' '))work.set('home:'+key,method);}
improved('cube vivarium rack rail planter calendar console pinboard microwave drawers pedalBin pencilTin capsuleStand mediaBench nurseryBox serviceTank serviceBox tv tvStand vacuumDock airConditioner humidifier overheadFilter hangFilter autoFeeder paludarium printer3d magazine blind baseboard phone','板・筐体の面取り。板の外寸と接触を維持。部分改修');
improved('bed desk computer deskChair wardrobe sofa dining diningChair bench kitchen fridge fishRack growRack serviceCabinet terrarium insects store shoeCabinet linenCabinet vanity bath','住戸と共用の近景。材種別の端部、扉・引き手、布張り、ケースの枠を該当部品に反映。部分改修');
improved('rockGoby bayGoby blenny watchman betta discus oto cave apisto shellDweller','種ごとの体色を残し、体側の鱗の濃淡・鰓蓋の縁・扇状の胸びれを再構成');
improved('tadpole pondSnail worms','幼生の尾膜、殻の成長線、イトミミズの体節を種別に改修');
improved('centipede millipede','触角の節と歩脚の屈曲。体節ごとの骨を維持');
improved('airPump fan stone filter net testVial valve','機種別に目盛り・格子・気孔・網底・接続口を加工。部分改修');
improved('smartphone wirelessPad powerStrip charger usbCable','端子の接点、ケーブルの保護部、レンズ・受話口、底面を機種別に改修');
improved('cooker bottle mug dishes plates','蓋の蒸気口、キャップの溝、取っ手の曲線・釉薬の縁を品別に改修');
improved('tower mouse speaker','前面端子、左右ボタン、振動板と取り付けねじをそれぞれ再構成');
improved('bucket book pot','バケツの支点と目盛り、本の小口、鉢植えの葉身と脈を再構成');
improved('drape','ひだのねじれと裾の広がり。接触面も追従');
improved('leaf','コナラの鋸歯・側脈・破れ・裏面を一枚の葉身に再構成');
improved('fern','羽片の輪郭・葉軸と表裏を再構成');
improved('grass','根と葉先の反り、成長に沿った色の変化');
improved('alga rhizome','葉面の濃淡。根茎種には側脈を追加');
improved('twig mangrove','樹皮の色むら。小枝には節とささくれた折れ口');
improved('ant spider stag beetle','脚の節・爪と付け根。口器・触角・上翅・体毛は種別に調整');
improved('fly mosquito','胸を軸に羽ばたく翅膜・翅脈・平均棍と体表の模様');
improved('cricket roach mantid','前翅・触角・脚の節と棘。着地と採餌の実機照合は保留');
improved('isopod amphipod sowbug woodlouse','七対の歩脚の節と先端。付け根を固定して交互に動かす');
improved('daphnia','殻の内側に五対の胸脚を追加。透過表現は保留');
improved('caddis mayfly','本編共用の胸脚を三対とも屈曲。体長・遊泳制御を維持');
export function previous(row:Study):Study|undefined{
  const key=row.id.slice(5);
  if(key==='leaf'||key==='fern')return {...row,id:'old:'+key,build:()=>({tri:plantAssembly(key,1,0,true).finish()})};
  if(key==='fly'||key==='mosquito')return {...row,id:'old:'+key,build:()=>({tri:previousFly(key==='mosquito')})};
}

const natureIds=new Set(natureStudies.map(r=>'home:'+r[0]));
function assess(row:Study):Review {
  const {id,label,group}=row;
  const base={id,label,group:row.world==='pc'?'PC内':group,study:row};
  if(row.plant)return {...base,state:'材質保持移植で改善可能',result:'改善',reason:'Objects Kit（CC0）の原寸と葉の質感を保持。配置後は水深・生育度で大きさが変わる。'};
  if(kitSource(id))return {...base,state:'材質保持移植で改善可能',result:'改善',
    reason:'近景は原本の材質とUV、遠景は頂点色。'+(fabricLimit(id)?'布の起伏を再構成、画像は長辺512。':'可動部別に結合。')};
  if(['home:wc','home:washer'].includes(id))
    return {...base,state:'原本の再選定が必要',result:'保留',reason:'端部のみ加工。陶器の曲面・洗濯槽の開口は仮の箱形で、実寸が合う原本を再選定'};
  if(bakedOnlyIds.has(id))return {...base,state:'材質保持移植で改善可能',result:'改善',
    reason:'Free Game 3D Assets（CC0）の原本の色と遮蔽を頂点色へ焼き込み。原本は画像が大きく未収録のため近景の材質版なし'};
  const scan=SCAN_PROPS[id.slice(5)];
  if(scan&&id.startsWith('home:'))return {...base,state:'材質保持移植で改善可能',result:'改善',
    reason:(scan.source==='objects-kit'?'なちゃっと水族館 Objects Kit（CC0）の水景素材':scan.source==='polyhaven'?'Poly Haven（CC0）の実物スキャン':'Free Game 3D Assets（CC0）の配布模型')+
      'を実寸へ合わせ、色と陰影を頂点色へ焼き込み。当たりは'+(id.match(/clayPot|plasticCrate|seedTray|wickerBasket|rubberBoot|hotateShell/)?'殻の距離の格子（中へ入れる）':'楕円体の和')+'、重さ・浮力・摩擦は材質別。ユーザー未承認'};
  if(natureIds.has(id))return {...base,state:'材質保持移植で改善可能',result:'改善',
    reason:'Poly Haven（CC0）の実物スキャンを実寸へ縮め、色と陰影を頂点色へ焼き込み。当たりは楕円体の和、重さ・浮力は材質別'};
  const method=work.get(id);
  if(method)return {...base,state:'独自制作・再構成が必要',result:'改善',reason:method};
  if(row.world==='pc')return {...base,state:'現行品質で問題なし',result:'維持',reason:'仮想世界の意匠を維持。実在種との写実比較の対象外'};
  if(['home:cupboardFine','home:cupboardTrayFine','home:openShelfFine'].includes(id))
    return {...base,state:'保留',result:'維持',reason:'暫定OKの比較版を保護。通常配置は未採用'};
  if(['home:sawagani','home:fish','home:medaka','home:redBee','home:shrimp','home:loach','home:snail','home:star','home:guppy','home:clown','home:tetra'].includes(id))
    return {...base,state:'保留',result:'維持',reason:'旧造形・比較個体を保存。承認版は一覧の別項目で確認'};
  if(group==='カニ')return {...base,state:'保留',result:'維持',reason:'共通骨格の比較用。リアル版の部位・動作審査とは別管理'};
  if(['home:controller','home:strawHat','home:sandals'].includes(id))return {...base,state:'原本の再選定が必要',result:'保留',reason:'現行の簡易形状では実物の接合部・素材感が不足。寸法が合う配布原本の選定待ち'};
  if(['home:shrimpTubes','home:mainMat','home:rinseMat','home:siphon','home:landingNet','home:canister','home:forceps','home:thermometer','home:foodPouch','home:headphones','home:drinkCan'].includes(id))
    return {...base,state:'現行品質で問題なし',result:'維持',reason:'標本の全体像で輪郭と使用部位を識別。近接・実機承認は未実施'};
  if(group==='生き物'||group==='植物')return {...base,state:'保留',result:'保留',
    reason:row.school?'遊泳枠の尾の変形を保てる原本・骨格の照合待ち':row.motion?'種固有の輪郭と可動部の接続を確認できる資料・原本の照合待ち':'実物の体表と輪郭を照合できる原本の選定待ち'};
  return {...base,state:'独自制作・再構成が必要',result:'保留',reason:row.joint?'把持点と可動域を保つ部品分離が必要':group==='飼育設備'?'接触形状と通水・開口部の対応を要確認':'実寸と使用面に合う材質・細部の資料が不足'};
}

export const reviews=catalog.map(assess);
export const changes=reviews.filter(r=>r.result==='改善').map(r=>r.study!);
export const records:Review[]=[...reviews];
function extra(id:string,label:string,group:string,result:Result,state:State,reason:string,href?:string){
  records.push({id,label,group,result,state,reason,href});
}
for(const [group,entries] of Object.entries(inventory))for(const [id,label] of Object.entries(entries)){
  const natural=/^(rock|wood):/.test(id);
  if(/^(bottom|group):/.test(id)){
    extra(id,label,group,'維持','保留','出現点または親登録。独立した形状なし');
    continue;
  }
  if(id.endsWith('Floor')&&id!=='home:balconyFloor'){
    extra(id,label,group,'改善','独自制作・再構成が必要','板の継ぎ目・タイルの目地を近景に追加。床高は維持','./aquarium.html?trial=household&editor='+encodeURIComponent(id));
    continue;
  }
  if(/^box:(basket|wool|sponge)/.test(id)){
    extra(id,label,group,'改善','独自制作・再構成が必要','ろ材かごの補強リブ、スポンジの気孔、綿の繊維色を部品別に加工','./aquarium.html?trial=household&editor='+encodeURIComponent(id));
    continue;
  }
  if(/^home:(lamp-|switch-|switchTrim-|remote-bed|bedside)/.test(id)){
    extra(id,label,group,'改善','独自制作・再構成が必要','近景の照明カバー・スイッチ・木縁を部品別に加工。点灯制御を維持','./aquarium.html?trial=household&editor='+encodeURIComponent(id));
    continue;
  }
  if(/^home:.*(Door|Window|Sash|guard)$/.test(id)){
    extra(id,label,group,'改善','独自制作・再構成が必要','扉の引き手・建具の枠・笠木の端部。開口と配置を維持','./aquarium.html?trial=household&editor='+encodeURIComponent(id));
    continue;
  }
  extra(id,label,group,natural?'改善':'保留',natural?'独自制作・再構成が必要':'保留',
    natural?'岩の鉱物脈・流木の繊維を着色。共通LODと距離場を維持':
    group==='設備'||group==='配管'?'設備との連結・作動範囲を保つ部品資料の照合待ち':'既存配置と支持面を維持。単体の近接評価は未実施',
    './aquarium.html?trial=household&editor='+encodeURIComponent(id));
}
for(const row of CREATURE_ROSTER){
  const provisional=row.provisional, trial=row.status==='trial';
  // 試作（2026-12-15 の配布キットの魚など）は承認待ち。比較用水槽・生き物検証場で置ける
  extra('roster:'+row.id,row.ja,'生物登録表',trial?'改善':'維持',provisional?'保留':trial?'材質保持移植で改善可能':'承認済み・維持',
    (provisional?'暫定承認':row.status==='introduced'?'本編導入済み':trial?'試作（実機評価待ち）':'造形承認済み')+' ／ '+row.source.label,
    './model-lab.html?id='+row.lab);
}
for(const [id,label,link] of [
  ['sawagani','リアルサワガニ','crab-lab.html'],['fiddler','シオマネキ雄','crab-lab.html?species=fiddler&rig&action=special'],
  ['sponge','カイカムリ雄','crab-lab.html?species=sponge&rig&action=special'],['swimmer','ガザミ雌','crab-lab.html?species=swimmer&rig&action=special'],['medaka','主水槽のメダカ','model-lab.html?id=medaka-swim'],
  ['shore','イソガニ雌','crab-lab.html?species=shore&rig&action=special'],
  ['redBee','主水槽のレッドビー','model-lab.html?id=redbee-life']]){
  extra('real:'+id,label,'承認版','維持','承認済み・維持','原形・骨格・動作を保護','./'+link);
}
extra('classic:mosaic','スベスベマンジュウガニ','クラシック承認版','維持','承認済み・維持','クラシック系の形状・模様・動作を保護','./crab-lab.html?species=mosaic&rig');
extra('classic:rock','イワガニ','比較資料','保留','原本の再選定が必要','旧作は独自造形の審査不合格。比較専用','./crab-lab.html?species=rock&rig');
extra('game:pebble','小石','本編の動的モデル','改善','材質保持移植で改善可能','景色の小石と持てる小石・石を実物スキャン（Poly Haven CC0）8形状へ置き換え。旧形状は ?pebbles=old','./aquarium.html?pebbles=old');
extra('game:stone','石','本編の動的モデル','改善','材質保持移植で改善可能','持てる重い石を苔の付いた川石のスキャン（Poly Haven CC0）へ置き換え。当たり・重さは維持');
for(const [id,label] of Object.entries({redhand:'アカテガニ雌',mitten:'モクズガニ雌',box:'トラフカラッパ'}))
  extra('real:'+id,label,'リアル比較版','維持','保留','部位・動作を別途再審査中。比較データを保護','./crab-lab.html?species='+id+'&rig');
for(const [id,label] of Object.entries({corpse:'カニの遺体',limb:'欠損部位',molt:'抜け殻',cray:'ザリガニの残骸',snailShell:'カワニナの空殻'}))
  extra('derived:'+id,label,'遺体・殻','維持','保留','生体由来の形と状態を維持。欠損・消費後の近接照合は未実施');
for(const [id,label] of Object.entries({shell:'二枚貝の殻',spiral:'巻貝の殻'}))
  extra('find:'+id,label,'遺体・殻','改善','独自制作・再構成が必要','成長線を追加。二枚貝には放射状の起伏も反映');
for(const [id,label] of Object.entries({frog:'カエル',gokai:'ゴカイ',weed:'切れた水草',pellet:'餌粒',block:'積み木',slab:'板',rod:'棒',pillar:'柱',floor:'積み木の床',airstone:'泡の出る石',stem:'有茎草',broadleaf:'広葉の水草',algae:'藻'}))
  extra('game:'+id,label,'本編の動的モデル','保留','保留','接触・挙動を維持。単体の近接評価と置き換え用の資料が不足');

export function fieldKey(r:Study){
  return placeableStudies.has(r.id.slice(5))?'prop:trial-'+r.id.slice(5):r.id;
}
