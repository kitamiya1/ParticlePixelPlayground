import { FISH_KINDS, SPECIES, HABITAT_LABEL } from '../AquaPopulation';

type Choices = Record<string, string>;
type Control = { key: string; label: string; options: Choices; when?: [string,string[]]; unless?: string };
export interface Entry {
  id: string;
  group: string;
  name: string;
  hint: string;
  route: string;
  save: '通常セーブ' | '別保存' | '保存なし';
  controls: Control[];
}
const entries: Entry[] = [];
function group(group: string) {
  return (id:string, name:string, hint:string, route:string, controls:Control[] = [], save:Entry['save']='保存なし') =>
    entries.push({ id, group, name, hint, route, controls, save });
}
const choose = (key:string, label:string, options:Choices, when?:Control['when']):Control => ({key,label,options,when});
const start = (choices:Choices) => choose('start','開始地点',choices);
const numbers = (values:number[]) => Object.fromEntries(values.map(n=>[String(n),String(n)]));
const crabs = {sawagani:'サワガニ',fiddler:'シオマネキ',swimmer:'ガザミ',sponge:'カイカムリ',shore:'イソガニ',
  box:'トラフカラッパ',soldier:'ミナミコメツキガニ',mosaic:'スベスベマンジュウガニ',giant:'タスマニアキングクラブ'};
const play = choose('play','操作するカニ',crabs);
const blue = (key:string)=>choose('color','ガザミの体色',{'':'原本',blue:'青'},[key,['swimmer']]);
const creatures:Choices = {'':'指定なし'};
const fish=Object.fromEntries(Object.entries(FISH_KINDS).map(([id,s])=>[id,s.name]));
for (const [id,s] of Object.entries(SPECIES)) if (id!=='sawagani') creatures[id]=id==='fish'?'メダカ':s.name;
for (const [id,s] of Object.entries(FISH_KINDS)) if (!['medaka','dojou'].includes(id)) creatures[id]=s.name;
const machines = start({car:'模型車と電池',ride:'乗車・試運転',loose:'ばらの部品',lift:'滑車と荷台',raft:'いかだ'});
const workshop = start({tin:'筆箱と留め金',door:'ひも付き収納扉',pedal:'踏み板とろ材',plug:'電源タップ',hose:'掃除スポイト',box:'隔離箱',drawer:'三段引き出し'});
const combat = [
  choose('opponent','相手',{adult:'ザリガニ 70 mm',small:'小柄 46 mm',large:'大柄 86 mm',shrimp:'エビの追い込み'}),
  choose('clock','環境',{day:'昼',night:'夜'}),choose('help','仲間',{solo:'ひとり',rescue:'救助',guard:'見張り'}),
  choose('temper','気質',{normal:'自然',shy:'慎重',bold:'強気'}),choose('go','開始',{'':'準備画面','1':'すぐ稽古'})
];

const field = group('制作');
field('studio','フィールド制作','配置・検査・試遊。下書きは端末に自動保存','?studio=1',[],'別保存');
field('media','素材ライブラリ','写真・動画・GLB を取り込み、フィールドに配置','?studio=1&panel=media',[],'別保存');
field('media-lab','素材の試し場','テレビ・リモコン・本と物理操作を専用の下書きで試す','?studio=1&mediaLab=1',[],'別保存');
field('terrain','地形・自然を編集','制作中の地形・植生・水辺を開く','?studio=1&panel=terrain',[],'別保存');
field('publish','保存・共有・正式公開','履歴と復元。共有・公開には別途 GitHub 本人確認','?studio=1&panel=save',[],'別保存');
field('catalog','フィールドエディター','従来の一覧・配置検索・JSON 入出力','?tools=field&editor=1',[],'別保存');
field('sample','オブジェクト登録見本','置き物の属性と当たり判定を確認','?tools=field&editor=fieldSample&fieldsample=1',[],'別保存');
field('landscape','景観制作場','本編と分けた平地で自然環境を試作','?landscape=1');
field('standard','正式フィールド確認','個人配置と進行を読み込まずに試遊','?field=standard&nosave');

const lab = group('生き物');
lab('lab','生き物検証場','出現種と水域を選択。適さない水域は自動調整','?trial=lab&field=standard',[
  choose('species','出現する生き物',creatures),choose('water','水域',HABITAT_LABEL),
  choose('play','操作するカニ',{'':'通常のサワガニ',...crabs}),
  choose('where','開始地点',{water:'水中',land:'陸上'},['species',['frog','newt']]),
  choose('count','数（単独種を除く）',numbers(Array.from({length:12},(_,i)=>i+1)),['species',Object.keys(creatures).filter(Boolean)]),
  choose('size','大きさ',{'1':'標準','2':'2 倍','0.5':'半分','1.5':'1.5 倍'},['species',Object.keys(creatures).filter(Boolean)]),
  choose('again','出現方法',{'1':'新しく出す','':'近くへ移動'},['species',Object.keys(creatures).filter(Boolean)]),
  {...choose('closeup','カメラ',{'':'通常','1':'接写'},['species',['newt','snail']]),unless:'play'}
]);
lab('play','カニの操作・固有能力','体格・歩行・遊泳・採餌を比べる','?trial=lab&nosave&field=standard',[
  play,blue('play'),choose('individual','個体差',{'':'標準',small:'小柄',large:'大柄'},['play',Object.keys(crabs).slice(1)])
]);
lab('skin','サワガニ着せ替え','本編でクラシックとリアルを操作','?crabtrial&nosave');
lab('school','魚の比較水槽','水域別に泳ぎとカニの体型を比較','?trial=shoal',[
  choose('water','水域',HABITAT_LABEL),
  choose('fish','淡水魚',{'home:tetra':'カージナルテトラ','home:guppy':'グッピー','home:rockGoby':'カワヨシノボリ','home:betta':'ベタ','home:discus':'ディスカス','home:oto':'オトシンクルス','home:cave':'ブラインドケーブフィッシュ','home:apisto':'アピストグラマ','home:shellDweller':'マルチファスキアータス'},['water',['fresh']]),
  choose('fish','汽水魚',{'home:bayGoby':'マハゼ'},['water',['brackish']]),
  choose('fish','海水魚',{'home:clown':'カクレクマノミ','home:blenny':'イシガキカエルウオ','home:watchman':'ギンガハゼ'},['water',['marine']])
]);
lab('tide','干潟の比較槽','シオマネキの体型で試す','?trial=tide');
lab('reef','岩礁の比較槽','ガザミの体型で試す','?trial=reef');
lab('desk','机上の比較','アカテガニと身の回りの小物','?trial=desk');
lab('nursery','飼育比較・手帳','エビの繁殖・水草の移植。飼育手帳だけ記録','?trial=nursery&field=standard',[],'別保存');
lab('nursery-test','飼育比較・体験','手帳を使わず隔離・給餌・離席を試す','?trial=nursery&nosave');
lab('models','本編モデルの比較','魚・エビ・旧モデルを切り替え','?nosave',[
  choose('kitfish','小魚',fish),
  choose('kittex','テクスチャ上限',{'':'標準',256:'256',1024:'1024',2048:'2048'}),
  choose('redbee','レッドビー',{'':'標準',prev:'前版',off:'簡易'}),
  ...['loach','newt','kawanina','pebbles'].map((k,i)=>choose(k,['ドジョウ','イモリ','カワニナ','小石'][i],{'':'標準',old:'旧版'}))
]);

const room = group('標本・比較');
room('atlas','標本室','原寸・並列比較・可動部・配置可否','atlas.html',[
  choose('set','展示',{'':'全体',materials:'素材比較',quality:'品質改善',modern:'新しい生活用品',household:'生活用品'}),
  choose('list','調査記録',{'':'閉じる','改善':'改善','維持':'維持','保留':'保留'}),
  choose('versions','版の比較',{'':'通常','1':'旧版・原本と比較'}),
  choose('grip','把持点',{'':'通常','1':'表示'}),
  choose('pixel','ピクセル表示',{'':'展示に従う','1':'あり','0':'なし'})
]);
room('parts','可動部と把持点','電子レンジと引き出しを並べる','atlas.html?id=home:microwave&pair=home:drawers&open=80&grip=1');
room('asset-library','制作資産','素材台帳・モデル・音源の容量と重複を検索','asset-library.html');
room('scale','カニの実寸比較','シオマネキとモクズガニを同縮尺で確認','atlas.html?id=home:fiddler&pair=home:mitten&scale=1');
room('crab','カニ比較室','造形・歩脚・固有動作を観察','crab-lab.html',[
  choose('species','種類',{...crabs,akategani:'アカテガニ AK-01',redhand:'アカテガニ S3',mitten:'モクズガニ',rock:'イワガニ',ranina:'アサヒガニ'}),
  blue('species'),choose('gaits','歩き方',{'':'通常','1':'比較'},['species',['sponge']]),
  choose('legacy','シオマネキ',{'':'標準','1':'従来版'},['species',['fiddler']]),
  choose('v1','造形',{'':'標準','1':'初版'},['species',['swimmer','mitten','box','sponge','shore','fiddler']]),
  choose('camera','視点',{'':'初期位置',top:'上',side:'横',front:'正面',belly:'腹',back:'背面'},['species',['swimmer','mitten','box','sponge','shore','fiddler','giant','mosaic','rock','soldier','redhand']]),
  choose('eyes','目の比較',{'':'通常','1':'クラシック系'},['species',['akategani']])
]);
room('rig','サワガニ骨格比較','スキン・歩行を同時表示','crab-lab.html?skins',[choose('action','動き',{'':'停止',walk:'歩く'})]);
room('real','リアル系の資料','アカテガニの造形を確認','crab-lab.html?species=akategani&real');
room('model','生き物比較室','モデルの質感・動き・群れの負荷','model-lab.html',[
  choose('id','展示',{batch:'生き物一括',fish1216:'魚の一括比較・12/16',fish1215:'魚の一括比較・12/15',tenaga:'テナガエビ',crayfish:'ザリガニ',kawanina:'カワニナ',star:'イトマキヒトデ',aori:'アオリイカ',newt:'イモリ','redbee-life':'レッドビーの暮らし','medaka-swim':'メダカの泳ぎ',...fish,redbee:'レッドビー',glasscat:'グラスキャット'}),
  choose('pixel','ピクセル表示',{'':'そのまま','3':'細かい','5':'本編に近い','8':'遠景'}),
  choose('count','個体数',{'':'展示に従う',...numbers([1,8,16,64,256])}),choose('size','縮尺',{same:'同じ大きさ',real:'実寸'}),
  choose('motion','動作',{swim:'遊泳',turn:'旋回',pivot:'方向転換',dart:'急進',still:'静止'}),
  choose('flow','水流',{'0':'なし','0.8':'弱い','2':'中','4':'強い','8':'激しい'},['id',['medaka-swim']]),
  choose('dir','流れの方向',{'':'右','270':'左','0':'手前','180':'奥','45':'斜め'},['id',['medaka-swim']]),
  choose('turb','乱れ',{'0':'なし','0.3':'弱い','0.8':'強い'},['id',['medaka-swim']]),
  choose('night','時間',{ '':'昼','1':'夜'},['id',['medaka-swim']])
]);
room('mesh','観察窓・モデル比較','メッシュと SDF の見え方','mesh-ui.html');
room('window','観察窓の描画方式','本編でメッシュと SDF を確認','?nosave&field=standard',[choose('meshui','描画',{mesh:'メッシュ',sdf:'SDF'})]);
room('sound','音響試聴室','候補の試聴。端末に評価だけ記録','sound-lab.html',[choose('round','一覧',{'':'再生できる音','2':'代表音の比較','3':'追加素材'})],'別保存');
room('soundplay','本編の音響比較','鋏・足音・水槽の音をプレイで確認','?soundtrial&nosave');

const craft = group('工作・生活');
craft('machines','工作机','模型車・部品・滑車・いかだ','?trial=machines',[machines]);
craft('workshop','道具の試し場','留め金・扉・電源・引き出し','?trial=workshop',[workshop]);
craft('house','水換え中の二槽','住戸・生活用品と登攀','?trial=household',[start({'':'主槽側',floor:'床',hose:'ホース'})]);
craft('soft','柔軟物の試験場','曲げ・接触・引っ張りを確認','?trial=lab&field=standard',[
  choose('flex','試料',{tube:'シリコンチューブ',hose:'軟質ホース',cord:'電源コード',rope:'ひも',cloth:'布',towel:'タオル',curtain:'カーテン',paper:'紙',film:'ビニール袋',pouch:'エサ袋',sponge:'スポンジ',rubber:'ゴム',cushion:'クッション',plant:'水草'})
]);
craft('plants','水草の展示','植物キットを一括配置','?trial=lab&flex=plant&kitplants=all&field=standard');
craft('archive','潮汐書庫','仮想世界の探索・転送・工作','?archive&nosave');
craft('pc','携帯ゲーム機','仮想世界の遊び方ごとに記録','pc-tank.html',[],'別保存');
craft('demo','携帯ゲーム機・体験版','記録を残さず遊ぶ','pc-tank.html?nosave');

const life = group('戦闘・仲間');
life('battle','岩陰の稽古','戦闘・救助・エビの追い込み','?encounter&nosave',combat);
life('duel','種類別の戦闘','検証場でカニと相手を選ぶ','?trial=lab&encounter&field=standard',[play,...combat]);
life('lineage','繁殖・三世代','家系・遺伝・世代交代を試す','?lineagetrial&nosave');
life('journey','水槽めぐり・早送り','飼育環境と出会いを短時間で確認','?habitats&nosave');
life('friends','仲間と協力','棒の二点把持と砂運び','?nosave&field=standard',[choose('friends','課題',{rod:'棒を運ぶ',sand:'砂を運ぶ'})]);
life('lift','仲間と滑車','工作机で荷台を動かす','?trial=machines&start=lift&friends=lift');
life('pedal','仲間と踏み板','道具の試し場で連携','?trial=workshop&start=pedal&friends=pedal');

const coop=group('マルチ');
coop('host','協力用の水槽','従来のホスト専用記録・招待と通話','?coop=host',[],'別保存');
coop('join','招待を受けて参加','貸し出しはホスト側、持ち込みは元の記録に一部反映','?coop=join',[],'別保存');
coop('bench','協力工作机','ホスト用の工作机に進行を保存','?coop=host&trial=machines&home=1',[],'別保存');
coop('coop-car','協力工作の練習','模型車・部品・滑車・いかだ','?coop=host&trial=machines',[machines]);
coop('coop-tool','協力で道具を試す','友だちと試し場に入る','?coop=host&trial=workshop',[workshop]);
coop('coop-battle','協力で稽古','友だちを招いて戦闘','?coop=host&encounter&nosave',combat);

const dev=group('調整・計測');
for (const [tab,name,hint] of [
  ['tune','開発用設定ボード','画質・描画・カメラ・物理を一時調整'],
  ['compare','描画比較','見え方と負荷を比較'],['perf','性能モニター','FPS・CPU・GPU・描画数'],
  ['rec','性能記録','フレームの計測・書き出し'],['test','テスト・生成','移動・物の生成・デバッグ表示'],
  ['creative','クリエイティブ','自由移動で配置を確認'],['growth','成長・脱皮','体格と発達を試す'],
  ['lineage','繁殖・個体','親子と個体を検証'],['enemy','外敵','ザリガニの行動を検証'],
  ['creatures','本編の生き物一覧','本編の生息状況と比較ページ'],
  ['equip','設備','配管・エア・電源の確認'],['flex','柔軟物の設定','素材と挙動を調整'],
  ['pad','パッド','ボタンとスティックを確認'],['io','設定の入出力','調整値の JSON とプリセット'],
  ['hist','設定履歴','この起動中の変更を確認']
]) dev('board-'+tab,name,hint,'?nosave&tools='+tab,tab==='tune'?[choose('category','分類',Object.fromEntries(
  ['描画と電力','照明','景色','物の物理','穴掘り・盛り土','砂煙り・濁り','滝・水流','カメラ','カニの移動','カニの脚・歩行','つかむ力','生き物の挙動','デバッグ表示'].map(s=>[s,s])
))]:[]);
dev('diag','起動診断','読み込みとフレームの診断ログ','?nosave&diag');
dev('legacy','従来の DEV を有効化','端末に記憶。次回からタイトルを省略・調整値を保存','?dev=1&nosave');
dev('restore','従来の DEV を解除','端末の自動起動を解除。次回はタイトルへ','?dev=0&nosave');

const game=group('本編');
game('home','カニ日和','タイトル・セーブ管理・招待・オプション','?title',[],'通常セーブ');
game('habitats','水槽めぐりで暮らす','専用の世界と家系を保存','?habitats',[],'別保存');

export const registry:readonly Entry[] = entries;

// 常に登録した相対パスから組み立てる。招待・返信のハッシュや現在の検索条件は引き継がない。
export function destination(entry:Entry, values:Record<string,string>) {
  const url = new URL(entry.route.startsWith('?') ? 'aquarium.html'+entry.route : entry.route,location.href);
  for (const control of entry.controls) {
    const value = values[control.key];
    if (value && Object.hasOwn(control.options,value)) url.searchParams.set(control.key,value);
  }
  return url.href;
}
