import type { CrabRec } from './AquaLineage';

// ページは世界で共有。追記は一個体・一行動につき一度だけ。
export const ink = {
  seen:'出会った', watched:'観察した', held:'挟んだ', tasted:'食べた', tended:'世話をした',
  born:'子が生まれた', visited:'訪れた', feeding:'採餌を見た', puff:'膨らむ姿', hiding:'砂に潜る姿',
  planted:'植えた', young:'稚エビを見た', home:'暮らした', harvest:'株分けした',
} as const;
export type Mark = keyof typeof ink;
export type Leaf = {
  key:string; at:number; place:string;
  notes:{by:string; marks:Mark[]}[];
  photo?:string;
};
export type Journal = {
  pages:Leaf[];
  stamps:{id:string; by:string; at:number; place:string}[];
  favorite?:string;
  ribbon?:string;
  quiet?:boolean;
};
export const blankJournal=():Journal=>({pages:[],stamps:[]});

// 永続IDは表示名・並び順と独立。実績一覧には獲得したものだけを並べる。
export const seals = {
  WATCH:['水の中の静けさ','足を止めて、生き物の動きを見守った。','波'],
  GARDEN:['小さな森','別の場所へ苗を植えた。','葉'],
  NURSERY:['透きとおる春','小さな稚エビを見つけた。','泡'],
  CATCH:['はさみの間','動く生き物を挟んだ。','鋏'],
  BUFFET:['底の食卓','一匹で三種類の食べ物を味わった。','貝'],
  SHED:['ひとまわり','脱皮して新しい殻になった。','月'],
  CHILD:['手のひらの命','子ガニが生まれた。','卵'],
  INHERIT:['似たところ','親から特殊能力を受け継いだ。','糸'],
  RARE:['たったひとつ','突然変異のある子が生まれた。','星',true],
  LEGACY:['足跡の上に','先祖が残した砂の跡をたどった。','跡'],
  RETURN:['同じ水音','親子で同じ隠れ場所を訪れた。','雫',true],
  BUILD:['砂の彫刻家','掘った砂を盛り、地形を変えた。','山'],
  JOIN:['かみ合う瞬間','工作部品を取り付けた。','歯'],
  ESCAPE:['紙一重','外敵の拘束を振りほどいた。','盾'],
  REGEN:['おかえり','失った部位が脱皮で戻った。','芽'],
  FRIEND:['ふたりの散歩','仲間と一緒に新しい場所を見つけた。','友'],
  TANDEM:['息ぴったり','通信相手と同じ物を一緒に挟んだ。','結'],
  OUTSIDE:['ガラスの向こう','水槽を出て住戸の床に降りた。','窓'],
  CARE:['水守り','生き物のいる水槽の環境を整えた。','水'],
  PORTER:['小さな運び屋','つかんだ物を運んで歩いた。','荷'],
  TRAVEL:['違う水の匂い','一匹で二つの水槽を訪れた。','舟'],
  SUMMIT:['滝のてっぺん','流れの上から水槽を見下ろした。','空'],
  PORTAL:['もうひとつの海','住戸から仮想の世界へ出かけた。','灯'],
  PUFF:['まんまる','ふくらんだ魚を見つけた。','丸',true],
  TWINS:['貝のカスタネット','両方の鋏で別々の貝殻を持った。','双',true],
  CURRENT:['流れに逆らって','水の流れを押し返しながら進んだ。','渦'],
  PORTRAIT:['忘れないように','図鑑に写真を飾った。','彩'],
  NATURALIST:['水辺の隣人','五種類の生き物をじっくり観察した。','藍'],
  DYNASTY:['つづく岸辺','三世代目の子ガニが生まれた。','桜'],
} as const;
export type Seal=keyof typeof seals;
// 将来のプラットフォーム側は通常セーブの確定後、この集合との差分だけを送る。
export const achievementIds=(j:Journal)=>j.stamps.map(s=>'CRAB_'+s.id);
export const framePrize=(j:Journal)=>j.stamps.some(s=>s.id==='WATCH'||s.id==='CHILD'||s.id==='TRAVEL');

export function readJournal(value:unknown,ids:Set<string>):Journal {
  const book=blankJournal();
  if(value===undefined)return book;
  const j=value as Journal;
  const str=(s:unknown)=>typeof s==='string' && s.length<=160;
  const valid=(x:Leaf|Journal['stamps'][number])=>x && Number.isFinite(x.at)&&x.at>=0&&str(x.place);
  const keys=new Set<string>();
  if(!j||!Array.isArray(j.pages)||!Array.isArray(j.stamps)||j.pages.length>4096||j.stamps.length>512)
    throw Error('図鑑の形式が違います');
  let remaining=65536;
  for(const p of j.pages){
    if(!valid(p)||!str(p.key)||!p.key||keys.has(p.key)||!Array.isArray(p.notes)||(remaining-=p.notes.length)<0)
      throw Error('図鑑のページが壊れています');
    keys.add(p.key);
    const page:Leaf={key:p.key,at:p.at,place:p.place,notes:[]};
    const authors=new Set<string>();
    for(const n of p.notes){
      if(!n||!ids.has(n.by)||authors.has(n.by)||!Array.isArray(n.marks)||n.marks.length>32)continue;
      const marks=[...new Set(n.marks.filter(k=>typeof k==='string' && Object.hasOwn(ink,k)))];
      if(marks.length){page.notes.push({by:n.by,marks});authors.add(n.by);}
    }
    if(str(p.photo)&&p.photo)page.photo=p.photo;
    if(page.notes.length)book.pages.push(page);
  }
  for(const s of j.stamps)if(valid(s)&&ids.has(s.by)&&typeof s.id==='string'&&Object.hasOwn(seals,s.id)&&!book.stamps.some(t=>t.id===s.id))
    book.stamps.push({by:s.by,at:s.at,place:s.place,id:s.id});
  if(j.favorite&&keys.has(j.favorite))book.favorite=j.favorite;
  if(j.ribbon&&book.stamps.some(s=>s.id===j.ribbon))book.ribbon=j.ribbon;
  if(j.quiet===true)book.quiet=true;
  return book;
}

export type Moment={by:string;at:number;place:string};
export const marksOf=(p:Leaf)=>new Set(p.notes.flatMap(n=>n.marks));
export class FieldJournal {
  private index=new Map<string,Leaf>();
  private awards=new Set<string>();
  private observed=0;
  constructor(readonly data:Journal,private moment:()=>Moment|undefined,private dirty:()=>void){
    for(const page of data.pages){
      this.index.set(page.key,page);
      if(page.key.startsWith('life:')&&marksOf(page).has('watched'))this.observed++;
    }
    for(const s of data.stamps)this.awards.add(s.id);
  }
  get writable(){return !!this.moment()}
  award(id:Seal,by?:string){
    if(this.awards.has(id))return;
    const m=this.moment();
    if(!m)return;
    this.awards.add(id);
    this.data.stamps.push({...m,by:by??m.by,id});
    this.dirty();
  }
  note(key:string,mark:Mark,by?:string){
    const m=this.moment();
    if(!m)return;
    const author=by??m.by;
    let page=this.index.get(key);
    if(!page){
      page={key,at:m.at,place:m.place,notes:[]};
      this.data.pages.push(page);
      this.index.set(key,page);
    }
    let row=page.notes.find(n=>n.by===author);
    if(row?.marks.includes(mark))return;
    if(mark==='watched'&&key.startsWith('life:')){
      this.award('WATCH',author);
      if(!marksOf(page).has(mark)&&++this.observed>=5)this.award('NATURALIST',author);
    }
    if(!row){row={by:author,marks:[]};page.notes.push(row);}
    row.marks.push(mark);
    if(mark==='held'&&key.startsWith('life:'))this.award('CATCH',author);
    if(mark==='planted')this.award('GARDEN',author);
    if(mark==='young')this.award('NURSERY',author);
    if(mark==='tended'&&key.startsWith('life:'))this.award('CARE',author);
    if(mark==='puff')this.award('PUFF',author);
    this.dirty();
  }
  birth(child:CrabRec){
    if(child.test||!this.writable)return;
    const key='life:'+(child.species??'sawagani');
    this.note(key,'home',child.id);
    const parent=child.parent??child.life.parentIds[0];
    if(parent)this.note(key,'born',parent);
    this.award('CHILD',child.id);
    if(child.gen>=3)this.award('DYNASTY',child.id);
    if(child.genes?.mutations.length)this.award('RARE',child.id);
    if(child.genes?.traits.some(t=>t.from.some(id=>child.genes!.parents.includes(id))))this.award('INHERIT',child.id);
  }
  progress(r:CrabRec){
    if(r.test||!this.writable)return;
    const p=r.life.lifetime;
    if(r.life.molts)this.award('SHED',r.id);
    if(p.combat.escaped)this.award('ESCAPE',r.id);
    if(p.combat.regenerated)this.award('REGEN',r.id);
    if((p.againstCurrent??0)>2)this.award('CURRENT',r.id);
    if(p.carryDistance>=1)this.award('PORTER',r.id);
    if(p.dug>.01&&p.filled>.01)this.award('BUILD',r.id);
    if(Object.values(p.food).filter(f=>f.nutrition>0).length>=3)this.award('BUFFET',r.id);
    if(p.tanks.length>=2)this.award('TRAVEL',r.id);
  }
  // 先にその場を訪れた親の記録と、訪ねてきた子の記録を照合。
  secret(id:string,r:CrabRec){
    const key='spot:'+id;
    this.note(key,'visited',r.id);
    if(this.index.get(key)?.notes.some(n=>r.life.parentIds.includes(n.by)))this.award('RETURN',r.id);
  }
  edit(fn:(j:Journal)=>void){
    if(this.writable){fn(this.data);this.dirty();}
  }
}
