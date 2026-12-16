import { FISH_KINDS, SPECIES, HABITAT_LABEL } from './AquaPopulation';
import { ROOM_NAMES } from './ApartmentPlan';
import { FIELD_REG } from './AquaField';
import { rosterById } from './AquaCreatureRoster';
import { catalog, type Study } from './StudyCatalog';
import { plants,residents } from './HabitatPlan';
import { kitDef,care } from './KitPlantDefs';
import { PLANT_PARAMS } from './AquaPlants';
import { FOOD_KIND, type FoodKind } from './AquaEat';
import { marksOf, type Leaf, type FieldJournal } from './AquaJournal';
import { specimens } from './crabLab/Specimen';
import type { TankSpace } from './AquaTankSpace';
import type { Spot } from './AquariumSpots';
import type { Lineage } from './AquaLineage';
import { names as gates } from './ArchiveMap';
import { encounter } from './AquaHeritage';
import { CREATURE_SCALE, STUDY_SCALE } from './AquaCreatureSize';
import { buildPropMeshes } from './AquariumBuild';
import { CrayView } from './AquaCrayView';
import { buildCrayfishMesh } from './crayfishModel';
import { buildFrog } from './frogModel';
import { buildNewt } from './newtModel';

export type Book={
  world:import('./AquariumWorld').AquariumWorld;
  journal:FieldJournal; tanks:TankSpace; lineage:Lineage; spots:Spot[]; visited:Set<string>;
  flags:Record<string,boolean>; tankName:(id:string)=>string; big:boolean; bridge:boolean;
};
const facts:Record<string,[string,string]>={
  sawagani:['若いサワガニは、流れのゆるい場所の小石や落ち葉の下に隠れる。','鋏の使い方や過ごした水辺で、脱皮した後の体つきが変わる。'],
  medaka:['上向きに開く口。明るい間は水面近くを群れで泳ぐ。','急に迫ると群れがぎゅっと寄る。ゆっくり近づいてみよう。'],
  takahaya:['山あいの川の淵に暮らす、丸みを帯びた小魚。','流れに頭を向ける。胴が太い時は、尾の付け根に鋏が届くかも。'],
  shrimp:['赤と白の帯が目を引く、小さな観賞用のエビ。','底を歩き、驚くと跳ねる。草の茂みは稚エビの隠れ家になる。'],
  caddis:['トビケラの仲間には砂粒をつないで筒のような巣を作るものがいる。','筒の端をしばらく見ていると、小さな頭がのぞく。'],
  mayfly:['平たい体で水底の石に沿うカゲロウの幼虫。','石を動かした後の、底に残る小さな動きに注目。'],
  newt:['暗い背中と、赤と黒の斑紋がある腹。','底の小動物や沈んだ餌を狙う。'],
  hermit:['巻貝の空の殻を背負い、育つと大きな殻へ住み替える。','空の殻を運んで近くに置くと、寄ってきて鋏で中を調べる。'],
  tenaga:['雄の長い腕は体より長い。昼は石の陰に潜み、夜に歩き回る。','近づくと腕を持ち上げて向き直る。腕の届く所まで寄ると、鋏で突いて引き寄せる。'],
  frog:['背中の斑点と、折りたたんだ長い後ろ脚が目印。','水中で脚を開いて水を蹴り、岸に上がる。'],
  loach:['砂泥の底で暮らす、口ひげのある細長い魚。','砂に潜る。姿を見失ったら、水底が動くのを待ってみよう。'],
  catfish:['口のまわりに長いひげ。大きな頭から尾へ細くなる。','明かりを変えると、隠れ場所から出てくることがある。'],
  snail:['川にすむ、殻の先が細くとがった巻き貝。','驚くと殻に引っ込む。しばらく離れて待ってみよう。'],
  crayfish:['赤みのある体に大きな一対の鋏を持つ。','鋏を引いたら、横にかわすか、空いた鋏で受けられる。'],
  planaria:['石の下にすむ平たい体。切れた体を再生する仲間。','石の下をのぞくと、ゆっくり滑っていく。'],
  sunamogri:['干潟に穴を掘って暮らす甲殻類。','巣穴から伸びる触角が手がかり。'],
  gokai:['砂泥にすむ、たくさんの節を持つ動物。','引く力をゆるめると、穴に戻ろうとする。'],
};
let props:ReturnType<typeof buildPropMeshes>|undefined;
const items:Record<string,string>={pebble:'小石',shell:'貝殻',snailShell:'巻き貝の殻',stone:'石',block:'積み木',slab:'板',rod:'棒',pillar:'柱',floor:'床板',molt:'抜け殻',pellet:'餌の粒',airstone:'エアストーン',rock:'岩',wood:'流木'};
const green=['','草の茂みは稚エビの隠れ家。','石に沿って広がる小さな緑。','薄い葉が水の中で揺れる。','羽のように小葉を広げる。'];
const lookup=<T>(map:Record<string,T>,id:string)=>Object.hasOwn(map,id)?map[id]:undefined;
const study=(id:string)=>catalog.find(x=>x.id==='home:'+id);
export type Page=ReturnType<typeof describe>;
function describe(b:Book,leaf:Leaf){
  const {key}=leaf,i=key.indexOf(':'),type=key.slice(0,i),id=key.slice(i+1),marks=marksOf(leaf);
  let group='道具と物',label='',tag='',real='',play='',measure='',model:Study|undefined,fish='',crab='';
  if(type==='life'){
    group='生き物';
    const resident=residents.find(r=>r[0]===id);
    const species=lookup(SPECIES,id),swim=lookup(FISH_KINDS,id);
    const bio=rosterById(({snail:'kawanina',loach:'dojou'} as Record<string,string>)[id]??id);
    const rig=lookup(specimens,id);
    if(rig||id==='sawagani')crab=id;
    if(swim||id==='loach')fish=id==='loach'?'dojou':id;
    model=study(id==='shrimp'?'redBee':id);
    if(id==='frog'||id==='newt')model={...study('medaka')!,id:'home:'+id,motion:undefined,build:()=>({tri:id==='frog'?buildFrog():buildNewt()})};
    if(id==='crayfish')model={...study('medaka')!,id:'home:crayfish',motion:undefined,build:()=>({tri:buildCrayfishMesh(CrayView.shape())})};
    label=id==='shrimp'?'レッドビーシュリンプ':species?.name??swim?.name??resident?.[1]??rig?.[0]??model?.label??bio?.ja??'水辺の生き物';
    tag=crab?'カニ':fish||id==='catfish'?'魚':id==='caddis'||id==='mayfly'?'水生昆虫':model?.group??group;
    const mm=bio?.mm??lookup(CREATURE_SCALE,id)?.mm??lookup(STUDY_SCALE,id)?.mm??model?.mm;
    measure=[bio?.sci??rig?.[1],mm?(crab?'甲幅':bio?.measure.split('（')[0]??'代表長')+' 約 '+mm+' mm':''].filter(Boolean).join('　');
    const pair=lookup(facts,id);
    measure=measure.replace(/（[^）]*）/g,'');
    real=pair?.[0]??resident?.[5]??bio?.habitat.zone??model?.feature??'';
    play=pair?.[1]??(resident?'水温と水質が合う水槽で出会える。'+(rig?.[4]??''):bio?.body.split(/[（。]/)[0]??'動き出す瞬間を見てみよう。');
  }else if(type==='kit'){
    const d=kitDef(id);
    group='草木';tag='植物';label=d?.label??'水草';
    if(d){
      model=catalog.find(r=>r.plant===d);
      real=d.sci+'。'+d.feature+care(d);
      measure='草丈 約 '+d.cm[1]+' cm（原寸）';
      play='葉の途中を挟んで切るか、根元を引いて抜く。65%育つと「水槽」で株分けして別の淡水槽にも運べる。';
    }
  }else if(type==='plant'||type==='crop'){
    group='草木';tag='植物';
    const crop=type==='crop',k=Number(id);
    label=crop?plants[k]:PLANT_PARAMS[k]?.name;
    real=crop?green[k]:['細く長い葉を水中に伸ばす。','茎の節から葉を広げる。','小葉が左右に並ぶ。','幅のある葉が重なる。','水際に細い葉が集まる。'][k];
    play=crop?'育った株から苗を分けられる。水質の合う所へ。':'葉を挟んで引くと、しなりが腕に伝わる。';
    model=study((crop?['','grass','','alga','fern']:['','hornwort','fern','rhizome','grass'])[k]);
    if(model)measure='形の参考　'+model.label;
  }else if(['spot','tank','room','world','gate'].includes(type)){
    group='訪れた所';
    if(type==='gate'){
      label=gates[Number(id)];tag='潮汐書庫';play='光を送って、輪を灯した。';
    }else if(type==='spot'){
      const s=b.spots.find(s=>s.id===id);
      label=s?.name??'水辺';tag=s?.kind==='hidden'?'隠れ場所':'景色';play=s?.desc??'';
    }else if(type==='tank'){
      const t=b.tanks.instances.get(id)?.placement;
      label=b.tankName(id);tag=t?.land?'陸上ケース':'水槽';
      play=t?(t.land?'陸上':HABITAT_LABEL[t.habitat])+'　現在 '+b.tanks.instances.get(id)!.garden.temperature+'℃':'滝と砂地のある、暮らしの始まり。';
    }else if(type==='room'){
      label=ROOM_NAMES[id]??'住戸';tag='住戸';play='床に降りて見つけた、もうひとつの景色。';
    }else{
      label=id==='archive'?'潮汐書庫':'机の中の海';tag='仮想世界';play='住戸の機械に触れて入った世界。';
    }
  }else if(type==='field'){
    const e=FIELD_REG.get(id);
    model=catalog.find(s=>s.id===id.replace(/^prop:trial-/,'home:'));
    tag=model?.group??e?.cat??'身の回り';
    if(tag==='植物')group='草木';
    label=model?.label??e?.label??'身の回りの物';
    if(model){
      measure=model.measure+' 約 '+model.mm+' mm';
      real=/仮配置|候補|制作|検証|暫定|移植|原本/.test(model.feature)?'':model.feature;
    }
    play=model?.joint?'取っ手に鋏をかけると動かせる。':marks.has('held')?'鋏で挟んだ時の手ごたえを覚えている。':'足元から見上げた姿を覚えておこう。';
  }else{
    label=type==='food'?FOOD_KIND[id as FoodKind]?.name:items[id];tag=type==='food'?'食べ物':'拾い物';
    if(type==='item'&&items[id]&&!['rock','wood','molt'].includes(id)){
      model={...study('book')!,id:'prop:'+id,build:()=>({tri:(props??=buildPropMeshes())[id as keyof ReturnType<typeof buildPropMeshes>]})};
    }
    if(['rock','wood','stone','shell','snailShell','pebble'].includes(id))tag='自然物';
    play=type==='food'?'口もとで確かめた味。':id==='wood'||id==='rock'?'表面には藻が育つ。':id==='shell'||id==='snailShell'?'鋏にひとつずつ持てる。':'持つ場所を変えると、動かしやすさも変わる。';
  }
  return {key,leaf,group,label:label||'水辺の記憶',tag,real,play,measure,model,fish,crab,marks};
}

// 旧版の訪問は読み取り専用で合成。初回日時や発見者、未記録の行動は補完しない。
export function pagesOf(b:Book){
  const pages=new Map(b.journal.data.pages.map(p=>[p.key,p]));
  function old(key:string,by?:string){
    let p=pages.get(key);
    if(!p){p={key,at:-1,place:'',notes:[]};pages.set(key,p);}
    if(by&&p.at<0&&!p.notes.some(n=>n.by===by))p.notes.push({by,marks:['visited']});
  }
  if(!b.journal.writable)return [...pages.values()].map(p=>describe(b,p)).reverse();
  for(const id of b.visited)old('spot:'+id);
  for(const r of [...b.lineage.recs,...b.lineage.dead])if(!r.test){
    for(const id of r.life.lifetime.spots)old('spot:'+id,r.id);
    for(const id of r.life.lifetime.tanks)old('tank:'+id,r.id);
  }
  for(const id of b.tanks.instances.keys())if(b.flags['visited:'+id])old('tank:'+id);
  if(b.flags.tidalArchive)old('world:archive');
  return [...pages.values()].map(p=>describe(b,p)).sort((a,c)=>c.leaf.at-a.leaf.at);
}

export function ideas(b:Book,pages:Page[]){
  const out:{title:string;line:string;key?:string}[]=[];
  const active=b.lineage.active,has=(key:string)=>pages.some(p=>p.key===key);
  const seen=pages.find(p=>p.group==='生き物'&&p.marks.has('seen')&&!p.marks.has('watched'));
  out.push({title:'ひと息',key:seen?.key,line:seen?seen.label+'を画面の真ん中に。足を止めると何をするだろう。':'水草の葉先で足を止めて、近づいてくるものを眺めてみよう。'});
  const tank=[...b.tanks.instances.values()].find(t=>!has('tank:'+t.placement.id));
  if(tank)out.push({title:'水槽めぐり',line:'「水槽」から'+tank.placement.label+'へ。貝殻をおみやげにしても。'});
  const patch=pages.find(p=>p.key.startsWith('crop:')&&!p.marks.has('planted'));
  if(patch)out.push({title:'小さな庭',key:patch.key,line:patch.label+'が育ったら、株のそばで「水槽」を開いてみよう。'});
  if(!has('spot:overlook'))out.push({title:'高い所へ',line:b.bridge?'崩れない砂で、滝を見渡す足場を延ばせそう。':'滝の音を上へ。届かない段差には盛り砂や、砂を固められる子の力も。'});
  const fork=b.spots.find(s=>s.kind==='hidden'&&s.parent&&has('spot:'+s.parent)&&!has('spot:'+s.id));
  if(fork)out.push({title:'見覚えのある曲がり角',key:'spot:'+fork.parent,line:'前に訪れた場所に、まだ通っていない枝道がありそう。横から眺めてみよう。'});
  if(!active.life.lifetime.narrow)out.push({title:'泡の行き先',line:b.big?'今の甲羅には窮屈な管。脱皮直後の柔らかい殻や、小柄な次の世代なら？':'小さい今なら、水面近くの丸い穴に入れるかもしれない。'});
  const family=pages.find(p=>p.tag==='隠れ場所'&&p.leaf.notes.some(n=>active.life.parentIds.includes(n.by))&&!p.leaf.notes.some(n=>n.by===active.id));
  if(family)out.push({title:'親の足跡',key:family.key,line:'親が見た'+family.label+'。今の体でたどると、どんな道になるだろう。'});
  else if(!b.journal.data.stamps.some(s=>s.id==='LEGACY'))out.push({title:'いつかの子へ',line:'砂に道を刻んでおこう。いつか子や孫が同じ場所を歩くかもしれない。'});
  if(has('world:archive')&&!has('gate:3')&&!b.flags.tidalArchive)out.push({title:'光の届く所',key:'world:archive',line:'住戸の机から、もう一度あの海へ。空いた鋏で輪に光を送ってみよう。'});
  if(!pages.some(p=>p.key.startsWith('room:')))out.push({title:'水の外',line:'ガラスの向こうにも部屋がある。陸を歩きやすい体になったら、縁からの景色を。'});
  else if(!has('world:archive'))out.push({title:'指先の海',line:'机のキーに空の鋏で触れたら、何が見えるだろう。'});
  const guest=b.lineage.heritage.meetings.at(-1);
  if(guest&&encounter(guest.visitor))out.push({title:'出会いの続き',line:'「繁殖」で、出会った相手から受け継げる特徴をのぞいてみよう。'});
  out.push({title:'一枚の景色',line:'「個体記録」で好きな景色を撮ったら、思い出のページに飾ってみよう。'});
  return out;
}
