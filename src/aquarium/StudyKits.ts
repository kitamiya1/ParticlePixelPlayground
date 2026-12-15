// 原本と bake_household.py の遠景用部品に同じ mm 座標を使う。
import kits from './home/kits.json';
import { furniture, type Contact } from './HouseholdFurniture';
import type { Assembly, HouseholdRow, StudyJoint } from './StudyHousehold';
import type { Point } from './StudyParts';
import { sdBox } from './aquaConst';

const baked=import.meta.glob<string>('./home/*.bin',{query:'?url&inline',import:'default',eager:true});
type Selection=[string,string,HouseholdRow[2],string,number,string,string,string?,StudyJoint?,string?];
const selections:Selection[]=[
  ['robotVacuum','ロボット掃除機','家電','本体径',340,'前面バンパー、測距塔、底の三輪とサイドブラシ。内部は未収録。','RV'],
  ['stickVacuum','スティック掃除機','家電','高さ',1106,'ダストカップ、パイプ、ヘッドと収納スタンド。','SV'],
  ['floorFan','リビング扇風機','家電','高さ',978,'前後のガード内で羽根の向きを変更。','FF','Blades',
    {axis:'z',pivot:[0,800,55],amount:360,grip:[100,800,60],label:'羽根'}],
  ['fridgeFine','二扉冷蔵庫','家電','幅',600,'右の蝶番で下扉を開く。庫内に二枚の棚。','FR2','Door0',
    {axis:'y',pivot:[300,60,325],amount:100,grip:[-265,873,376],label:'冷蔵室の扉'},'fridge'],
  ['washerFine','縦型洗濯機・内槽付き','家電','幅',560,'後ろに倒れるふた、洗濯槽と底の回転盤。','WTO','Lid',
    {axis:'x',pivot:[0,920,-255],amount:-82,grip:[0,930,140],label:'上ぶた'},'washer'],
  ['lowTable','棚付きローテーブル','家具','幅',1050,'天板下に中棚。四本脚の間と棚下に空間。','LT'],
  ['teaTable','丸いちゃぶ台','家具','直径',800,'低い丸天板を支える幕板と貫。','CB'],
  ['familyTable','四人掛け食卓','家具','幅',1350,'二人用とは天板の大きさと脚の間隔が異なる。','DT4'],
  ['futon','敷いた布団と枕','家具','敷布団の幅',1000,'掛け布団の端を折り返し、枕を頭側に置いた一組。','FTL'],
  ['foldedFuton','畳んだ布団と枕','家具','幅',1000,'敷布団の三つ折りと、重ねた掛け布団。','FTF'],
  ['monitor','液晶モニター','PC・電子機器','幅',620,'背面に映像入力と電源端子、台座に角度調整軸。','MON'],
  ['keyboard','フルキーボード','PC・電子機器','幅',450,'独立したキーキャップ、矢印とテンキー。','KBF'],
  ['compactKeyboard','テンキーレスキーボード','PC・電子機器','幅',360,'背の高いキーと短い筐体。','KBT'],
  ['handheld','携帯ゲーム機','PC・電子機器','幅',240,'横長の液晶、左右のスティック、充電端子。','HH'],
  ['pocketGame','折りたたみ携帯ゲーム機','PC・電子機器','幅',150,'背の蝶番で画面が開き、十字キーが見える。','CL','Lid',
    {axis:'x',pivot:[0,15.8,-39.5],amount:-120,grip:[0,24,39],label:'液晶側'}],
  ['gameDock','携帯ゲーム機のドック','PC・電子機器','幅',140,'端子と底の脚が付いた卓上台。','DK'],
  ['tvRemote','テレビのリモコン','生活用品','長さ',170,'方向キー、決定ボタンと裏面の電池ぶた。','TV'],
  ['acRemote','エアコンのリモコン','生活用品','長さ',145,'液晶表示、風量ボタンと送信窓。','AC'],
  ['clock','置き時計','生活用品','幅',260,'針と風防の縁、木製の台。','MC'],
  ['tissue','ティッシュ箱','生活用品','奥行',120,'両端の折り返しと口から引き出した一枚。','TB'],
  ['shirt','畳んだTシャツ','生活用品','幅',306,'襟ぐりと袖の折り目。','TSH'],
  ['sweater','畳んだスウェット','生活用品','幅',328,'袖口と丸首のリブ。','SWT'],
  ['towels','重ねたタオル','生活用品','幅',323,'長い縁と折り返しの層。','TWL'],
  ['broom','掃除用ほうき','生活用品','全長',1100,'柄と束ねた穂先。','BR'],
  ['dustpan','ちりとり','生活用品','幅',250,'柄の吊り穴と受け皿の縁。','DP'],
  ['roundRug','円形ラグ','建具・内装','直径',1400,'丸い縁と厚さ18 mmの起毛。','RGC'],
  ['carpet','長方形カーペット','建具・内装','長辺',1900,'厚さ15 mm、幅1300 mmの敷物。','RGR'],
  // 2026-12-15 机・台所の小物（room-stationery-kit・food-fruit-kit・room-cup-kit・room-vase-kit）。
  // 文房具と果物は原本の画像が大きいので頂点色だけを収録（kits.json の glb: false。近景の材質版なし）
  ['ballpen','ノック式ボールペン','生活用品','全長',140,'透明の軸、ノック部とクリップ。','BP'],
  ['pencil','鉛筆','生活用品','全長',175,'六角の軸と削った木口、芯。','PC'],
  ['marker','キャップ付きマーカー','生活用品','全長',130,'太い軸とクリップ付きのキャップ。','MK'],
  ['stapler','ホッチキス','生活用品','長さ',140,'押し板、針の入るマガジンと台座の受け金。','ST'],
  ['tapeDispenser','テープカッター','生活用品','長さ',100,'重い台座、テープの巻きと刃。','TD'],
  ['penCup','丸いペン立て','生活用品','高さ',100,'底の厚い筒。中は空。','CU'],
  ['notebook','閉じたノート','生活用品','長辺',257,'B5 の表紙と背、紙の小口。','NC'],
  ['apple','りんご','生活用品','直径',85,'へたのくぼみと赤い果皮のむら。','FR_Apple'],
  ['mikan','みかん','生活用品','直径',70,'油胞の粒が並ぶ扁平な果皮とへた。','FR_Mikan'],
  ['strawberry','いちご','生活用品','長さ',52,'表面の種とがく。','FR_Strawberry'],
  ['banana','バナナの房','生活用品','長さ',205,'房の付け根から反った三本。','FR_Banana'],
  ['grapes','ぶどうの房','生活用品','長さ',178,'軸に付いた粒の房。','FR_Grape'],
  ['glassCup','ガラスのコップ','生活用品','高さ',100,'厚い底と口の縁。','CG'],
  ['mugFine','取っ手付きマグカップ','生活用品','高さ',95,'釉薬の器と輪の取っ手。','CM'],
  ['yunomi','湯呑み','生活用品','高さ',70,'高台と口に向かって広がる胴。','CY'],
  ['budVase','一輪挿し','生活用品','高さ',150,'細い首と丸い胴。','VB'],
  ['cylinderVase','筒形の花瓶','生活用品','高さ',250,'まっすぐな筒。','VC'],
  ['gourdVase','ひょうたん形の花瓶','生活用品','高さ',380,'くびれのある長い器。','VG'],
  ['glassVase','ガラスの花瓶','生活用品','高さ',150,'口の広い透明な器（透過は未表現）。','VS'],
  ['tokkuri','徳利形の花器','生活用品','高さ',180,'すぼまった口と膨らんだ胴。','VT'],
];

/** 原本を収録せず頂点色だけで描くキットの標本（StudyQuality の評価に使う） */
export const bakedOnlyIds=new Set(selections.filter(row=>Object.values(kits).some(kit=>row[6] in kit.pieces && (kit as {glb?:boolean}).glb===false)).map(row=>'home:'+row[0]));
export const shelfIds=['home:openShelf','home:cupboard','home:cupboardTray'];
export function kitSource(id:string) {
  if(shelfIds.includes(id)){
    const shelf=id==='home:openShelf';
    return {prefix:shelf?'OSV_':'CBW_',slug:shelf?'room-open-shelf-kit':'room-cupboard-kit',
      center:shelf?-2652.5:700,moving:shelf?undefined:id==='home:cupboard'?'Door3':'Drawer1',previous:undefined};
  }
  const row=selections.find(s=>'home:'+s[0]===id);
  if(!row)return;
  const prefix=row[6];
  const [slug,kit]=Object.entries(kits).find(([,kit])=>prefix in kit.pieces)!;
  // 原本を収録しない（頂点色だけの）キットは材質保持の近景を持たない
  if((kit as {glb?:boolean}).glb===false)return;
  const pieces:Record<string,number|number[]>=kit.pieces;
  return {prefix:prefix+'_',slug,center:pieces[prefix],moving:row[7],previous:row[9] && 'home:'+row[9]};
}

// 一つのノードに結合された部品とくぼみは個別に扱う。開閉する部品の接触にも同じ骨を使う。
function contact(b:Assembly,key:string):Contact {
  return (name,lo,hi,bone)=>{
    const slab=(min:Point,max:Point)=>{
      const box={min,max};
      b.panels.push({box,bone,sdf:(x,y,z)=>sdBox(x,y,z,box)});
    };
    const disk=(x:number,z:number,r:number,y:number,top:number,hole=0)=>{
      b.panels.push({box:{min:[x-r,y,z-r],max:[x+r,top,z+r]},bone,sdf:(u,v,w)=>{
        const d=Math.hypot(u-x,w-z);
        return Math.max(y-v,v-top,d-r,hole?hole-d:-Infinity);
      }});
    };
    if(key==='FR2' && name==='Body') {
      slab(lo,[300,1500,-275]);
      for(const x of [-300,275])slab([x,0,-275],[x+25,1500,280]);
      for(const [y,h] of [[0,72],[1058,1082],[1470,1500]])slab([-275,y,-275],[275,h,280]);
    } else if(key==='FR2' && name.startsWith('Door')) {
      slab(lo,[300,hi[1],325]);
      const [bottom,top]=name==='Door0'?[704,1042]:[1128,1303];
      slab([-276,bottom,351],[-254,top,hi[2]]);
      for(const y of [bottom,top-18])slab([-276,y,325],[-254,y+18,352]);
    } else if(key==='WTO' && name==='Body') {
      slab(lo,[280,356,290]);
      for(const x of [-280,260])slab([x,356,-290],[x+20,840,290]);
      for(const z of [-290,270])slab([-260,356,z],[260,840,z+20]);
    } else if(key==='WTO' && name==='TopHousing') {
      b.panels.push({box:{min:lo,max:hi},bone,sdf:(x,y,z)=>Math.max(sdBox(x,y,z,{min:lo,max:hi}),177-Math.hypot(x,z+35))});
    } else if(key==='WTO' && (name==='Tub'||name==='TubRing')) {
      disk(0,-35,hi[0],lo[1],hi[1],name==='Tub'?197:180);
    } else if(key==='RV' && name==='Wheels') {
      for(const x of [-110,110])slab([x-12,0,-22],[x+12,44,22]);
      disk(0,120,10,0,20);
    } else if(key==='RV' && name==='Bumper') {
      b.panels.push({box:{min:lo,max:hi},bone,sdf:(x,y,z)=>Math.max(sdBox(x,y,z,{min:lo,max:hi}),Math.hypot(x,z)-176)});
    } else if(key==='RV' && name==='SideBrush') {
      // 上から見た回転域。
      const r=Math.max(hi[0]-lo[0],hi[2]-lo[2])/2;
      disk((hi[0]+lo[0])/2,(hi[2]+lo[2])/2,r,lo[1],hi[1]);
    } else if(key==='RV'||key==='RGC'||key==='CB' && ['Top','ApronRing'].includes(name) || key==='FF' && name==='Base') {
      disk((hi[0]+lo[0])/2,(hi[2]+lo[2])/2,(hi[0]-lo[0])/2,lo[1],hi[1],name==='ApronRing'?360:0);
    } else if(key==='FF' && /Guard|Blades/.test(name)) {
      const radius=(hi[0]-lo[0])/2;
      const box={min:[-radius,800-radius,lo[2]] as Point,max:[radius,800+radius,hi[2]] as Point};
      b.panels.push({box,bone,sdf:(x,y,z)=>Math.max(Math.hypot(x,y-800)-radius,lo[2]-z,z-hi[2])});
    } else if(name==='CornerBlocks') {
      for(const x of [lo[0],hi[0]-48])for(const z of [lo[2],hi[2]-48])slab([x,lo[1],z],[x+48,hi[1],z+48]);
    } else slab(lo,hi);
  };
}

export const kitStudies:HouseholdRow[]=selections.map(([id,label,group,measure,mm,note,key,moving,joint])=>[
  id,label,group,measure,mm,note+' Free Game 3D Assets ／ CC0',
  b=>furniture(b,baked['./home/'+key+'.bin'],moving,false,contact(b,key)),joint,
]);
