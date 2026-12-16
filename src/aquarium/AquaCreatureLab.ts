// 生き物検証場（2026-12-14）：実装済みの生き物を、本編のカニの操作でまとめて確かめる開発用の場。
//
// 新しい施設は造らない。今ある物を組み合わせる：
// - 場所 = 本編の主水槽（淡水・汽水・海水の切り替え、浅瀬と陸）。?trial=lab では配置・保存・生活記録を通常のプレイと分ける
//   （AquaField の FIELD_TRIAL：配置はタブ内の下書き・自動保存なし・生活記録を止める）
// - 生き物 = 開発用の生成（AquaDebug の SPAWN_DEFS。保存しない個体）と、本編の自然の個体
// - 名前・使用モデル・状態 = 生き物の種類（AquaPopulation の SPECIES）と生き物の登録表（AquaCreatureRoster）
// 一覧の作り方（新しい生き物を足したとき）：
// - SPECIES に種を足し、SPAWN_DEFS に同じ id の生成を足せば「本編の行動あり」として並ぶ（移動・個体数・大きさ・再生成が使える）
// - 登録表（CREATURE_ROSTER）だけにある種は「形状試作のみ」として並び、比較ページ・本編の試し（URL）へのリンクを出す
// - 使用モデルの説明は LAB_MODEL に 1 行（無ければ登録表の素材の説明）
// 通常のプレイからは選択を URL に渡し、保存なしのタブだけで環境・個体・視点を変える。
import { CREATURE_ROSTER, type RosterEntry } from './AquaCreatureRoster';
import { FISH_KINDS, HABITAT_LABEL, HABITATS, SPECIES, type Habitat, type Realm, type SpeciesId, type TankPopulation } from './AquaPopulation';
import type { SwimSpecies } from './AquaSwim';
import { SPAWN_DEFS, type DebugTools, type SpawnDef } from './AquaDebug';
import { CREATURE_SCALE, CREATURE_SIZE } from './AquaCreatureSize';
import { TANK } from './aquaConst';
import type { AquariumWorld } from './AquariumWorld';
import type { PlantField } from './AquaPlants';

/** 検証場で選んだ種が小魚の枠の別種（タカハヤ・2026-12-15 に足したキットの魚など）なら、その種（模型を読む）。メダカは標準の小魚 */
export function labFishKind(id: string | null): SwimSpecies | undefined {
  return id && id !== 'medaka' && id in FISH_KINDS ? id as SwimSpecies : undefined;
}

/** 状態：行動 = 本編の行動（動き・接触・捕食・逃避）が実装済み。形 = 形状試作のみ（比較ページ・URL の試し） */
export type LabStatus = 'behavior' | 'shape';

export interface LabSpecies {
  id: string;
  name: string;
  status: LabStatus;
  /** 状態の詳しい説明（登録表の承認の段階など） */
  stage: string;
  model: string;
  water: readonly Habitat[];
  realm: Realm;
  /** 生成（SPAWN_DEFS の id） */
  spawn?: SpawnDef;
  /** 比較ページ（model-lab.html?id=）・本編で試す URL */
  lab?: string;
  game?: string;
}

/** 使用モデル（本編で描いている形）。無い種は登録表の素材の説明 */
const LAB_MODEL: Partial<Record<string, string>> = {
  fish: 'メダカ：なちゃっと Fish Kit の形と泳ぎ（FishActor）',
  shrimp: 'レッドビー：Squid & Shrimp Kit の骨つき glb＋逆運動学（改善版）',
  loach: 'ドジョウ：Fish Kit「dojou」（?loach=old で従来の形）',
  catfish: 'ナマズ：本編の手続きの形（bottomFishModel）',
  newt: 'ffish の可動モデル newt.glb（骨 97。NewtRig。?newt=old で従来の形）',
  frog: 'トウキョウダルマガエル：本編の手続きの形（frogModel）',
  tenaga: 'テナガエビ：Squid & Shrimp Kit の骨つき tenaga.glb＋逆運動学（殻は写真の投影）',
  hermit: 'ホンヤドカリ：本編の部位の形（hermitModel。関節をインスタンスで動かす）＋殻は挟める物の巻き貝の殻',
  gokai: 'ゴカイ：本編の体節の形（AquaWormView）',
  sunamogri: 'スナモグリ：本編の手続きの形（巣穴の触角）',
  caddis: 'トビケラの幼虫と筒巣：本編の手続きの形',
  mayfly: 'カゲロウの幼虫：本編の手続きの形',
  snail: 'カワニナ：近くは ffish 標本の殻＋殻口へ続く軟体部（KawaninaSpecimen）',
  planaria: 'プラナリア：本編の手続きの形',
  crayfish: 'アメリカザリガニ：本編の関節つきの形（crayfishModel）',
  takahaya: 'タカハヤ：制作キットの手順で作った形（Fish Kit の泳ぎ）',
};
/** 本編の種の id と登録表の id が違うもの・登録表に無い種の比較ページ */
const ROSTER_ALIAS: Partial<Record<string, string>> = { loach: 'dojou', snail: 'kawanina' };
const LAB_LINK: Partial<Record<string, string>> = { fish: 'medaka', shrimp: 'redbee-life' };
/** 生成の id と種の id が違うもの */
const SPAWN_ALIAS: Partial<Record<string, string>> = {};
/** 一覧に出さない種（プレイヤー自身） */
const SKIP = new Set<string>(['sawagani']);

const ROSTER_STAGE: Record<RosterEntry['status'], string> = {
  trial: '試作', specimen: '標本（動きなし）', reuse: '既存を再利用', approved: '造形承認', introduced: '本編へ導入（実機評価待ち）', adopted: '正式採用',
};

/** 一覧（SPECIES・SPAWN_DEFS・CREATURE_ROSTER から作る） */
export function labSpecies(): LabSpecies[] {
  const out: LabSpecies[] = [];
  const roster = new Map(CREATURE_ROSTER.map((r) => [r.id, r]));
  const rosterOf = (id: string) => roster.get(ROSTER_ALIAS[id] ?? id);
  for (const [id, s] of Object.entries(SPECIES) as [SpeciesId, (typeof SPECIES)[SpeciesId]][]) {
    if (SKIP.has(id)) continue;
    const spawn = SPAWN_DEFS.find((d) => d.id === (SPAWN_ALIAS[id] ?? id));
    const r = rosterOf(id);
    out.push({
      id, name: s.name, status: 'behavior', water: s.habitat, realm: s.realm, spawn,
      stage: r ? `本編の行動あり・${ROSTER_STAGE[r.status]}${r.provisional ? '（暫定）' : ''}` : '本編の行動あり',
      model: LAB_MODEL[id] ?? r?.source.label ?? s.model, lab: r?.lab ?? LAB_LINK[id],
    });
  }
  // 登録表だけの種（本編の枠に入っていない・別種の群れ）
  for (const r of CREATURE_ROSTER) {
    if (out.some((o) => o.id === r.id || o.lab === r.lab)) continue;
    // 本編の生成（SPAWN_DEFS）がある種は、試作でも本編の行動（泳ぎ方・習性・把持・捕食）で確かめられる
    const spawn = SPAWN_DEFS.find(d => d.id === r.id);
    const live = r.status === 'introduced' || r.status === 'adopted' || !!spawn;
    out.push({
      id: r.id, name: r.ja, status: live ? 'behavior' : 'shape',
      spawn, stage: live ? `本編の行動あり・${ROSTER_STAGE[r.status]}${r.provisional ? '（暫定）' : ''}` : `形状試作のみ・${ROSTER_STAGE[r.status]}${r.provisional ? '（暫定）' : ''}`,
      model: LAB_MODEL[r.id] ?? r.source.label, water: [r.habitat.water], realm: 'water', lab: r.lab, game: r.game,
    });
  }
  return out;
}

/** 生き物検証場が使うゲームの物（main が渡す） */
export interface LabCtx {
  tools: DebugTools;
  world: AquariumWorld;
  plants: PlantField;
  population: TankPopulation;
  crab: { x: number; y: number; z: number; heading: number; radius:number };
  /** ?trial=lab（保存なしの検証場）。true の時だけ水槽の環境を切り替える */
  labMode: boolean;
  /** いる個体の位置（自然・生成。いなければ空） */
  where: (id: string, arrival?: boolean) => readonly (readonly number[])[];
  /** カニを (x, z) へ移して heading へ向け、近いカメラにする（挟んでいる物は離す）。移せなければ false */
  moveCrab: (x: number, z: number, heading: number, zoom: number, pitch: number) => boolean;
  ready: () => boolean;
  singleton: (id: string, x: number, z: number, yaw: number) => boolean;
  setHabitat: (h: Habitat) => void;
  toast: (msg: string) => void;
}

/** 開けた所の探し方：体の上の空き（岩・流木・ガラスまで）・水草の茎からの距離 */
const OPEN = { step: 0.3, clear: 0.42, plant: 0.6, depth: 0.7 };

export class CreatureLab {
  readonly list = labSpecies();
  private el: HTMLElement | null = null;
  private sel: LabSpecies | null = null;
  /** 検証場で生成した個体（種ごと。再生成で入れ替える） */
  private readonly mine = new Map<string, DebugTools['spawned']>();
  private where: 'water' | 'land' = 'water';
  private n = 1;
  private size = 1;
  private tickT = 0;
  private lastHtml = '';
  constructor(private readonly c: LabCtx) {}

  /** Optional encounters in the unsaved species trial. Keep the player,
   * the current grips and the chosen substrate where they are. */
  lure(kind:'fish'|'shrimp'|'crayfish'){
    const C=this.c;
    if(!C.labMode||!C.ready()) return;
    const c=C.crab, h=c.heading, d=c.radius+(kind==='crayfish'?1.9:1.1);
    const x=c.x+d*Math.sin(h), z=c.z+d*Math.cos(h);
    if(kind==='crayfish'){
      if(C.where(kind).length){C.toast('外敵はすでに水槽内にいます');return;}
      if(!C.singleton(kind,x,z,h+Math.PI)) C.toast('前方に広い砂地が必要です');
      return;
    }
    const def=this.list.find(s=>s.id===kind)?.spawn;
    if(def) C.tools.spawn(def,3,1,{x,z});
  }

  get label() {
    return HABITAT_LABEL[this.c.population.habitat] + 'ラボ';
  }

  /** 水中・陸の開けた所（near に近い順で、空きの広い所）。見つからなければ null */
  openSpot(where: 'water' | 'land', near: readonly number[]): [number, number, number] | null {
    return this.openSpots(where, near, 1)[0] ?? null;
  }

  /**
   * 開けた所の候補を良い順に k 個（互いに 1 m 以上離す）。生き物の体が地形に収まらない所（両生類の placement が断る所など）では
   * 生成が 0 になるので、go は次の候補を試す
   */
  openSpots(where: 'water' | 'land', near: readonly number[], k: number): [number, number, number][] {
    const W = this.c.world;
    const all: { p: [number, number, number]; s: number }[] = [];
    for (let x = TANK.minX + 0.6; x <= TANK.maxX - 0.6; x += OPEN.step) {
      for (let z = TANK.minZ + 0.6; z <= TANK.maxZ - 0.6; z += OPEN.step) {
        if (!W.insideTank(x, z, 0.5)) continue;
        const y = W.groundAt(x, z);
        const wet = TANK.waterY - y;
        if (where === 'water' ? wet < OPEN.depth : wet > -0.05) continue;
        // 体の上の空き（低い所と目の高さ）。カメラが岩越しにならない
        const c1 = Math.min(W.hardSolid(x, y + 0.25, z), W.contactSolid(x, y + 0.6, z));
        if (c1 < OPEN.clear) continue;
        const stem = this.c.plants.nearestStem([x, y + 0.2, z], OPEN.plant * 2);
        const pd = stem ? stem.d : OPEN.plant * 2;
        if (pd < OPEN.plant) continue;
        const s = Math.min(c1, 1.2) + 0.5 * pd - 0.08 * Math.hypot(x - near[0], z - near[2]);
        all.push({ p: [x, y, z], s });
      }
    }
    all.sort((a, b) => b.s - a.s);
    const out: [number, number, number][] = [];
    for (const c of all) {
      if (out.length >= k) break;
      if (out.every((o) => Math.hypot(o[0] - c.p[0], o[2] - c.p[2]) >= 1)) out.push(c.p);
    }
    return out;
  }

  /** 視線と足場を一緒に選ぶ。水面を挟んだ岸・頭上の岩・カメラの手前の茎も避ける。 */
  private approach(p: readonly number[], land: boolean, radius: number) {
    const { world: W, plants, crab } = this.c;
    const [x, y, z] = p;
    if (![x, y, z].every(Number.isFinite) || !W.insideTank(x, z, .35)) return false;
    const floor = W.groundAt(x, z);
    if ((land ? floor < TANK.waterY + .03 : floor > TANK.waterY - .45 || y > TANK.waterY) ||
        y < floor - .08 || y > floor + 1.15 || W.hardSolid(x,y+.15,z) < .16 ||
        plants.nearestStem([x,y+.12,z], .42)) return false;
    const gap = .92 + radius;
    // 縦長の画面でも横に広がる体を収める。
    const zoom = Math.max(innerHeight > innerWidth ? 2.2 : 1.45, radius * Math.max(2, innerHeight / innerWidth * 1.65));
    for (let k = 0; k < 16; k++) {
      const heading = crab.heading + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * Math.PI / 8;
      const dx = Math.sin(heading), dz = Math.cos(heading);
      const cx = x - dx * gap, cz = z - dz * gap;
      if (!W.insideTank(cx,cz,.4)) continue;
      const cy = W.contactSurfaceBelow(cx,TANK.topY,cz);
      if (Math.abs(cy-floor) > .42 || (land ? cy < TANK.waterY : cy > TANK.waterY-.32)) continue;
      const pitch = Math.max(.4, Math.min(.93, .77 - (y - cy) * .36));
      const length = gap + zoom * Math.cos(pitch);
      const height = cy + .3 + zoom * Math.sin(pitch);
      let clear = true;
      for (let d = .16; d <= length; d += .18) {
        const px = x - dx*d, pz = z - dz*d;
        const py = y + .12 + (height - y - .12)*d/length;
        if (W.contactSolid(px,py,pz) < Math.min(.24,.08+d*.2) ||
            plants.nearestStem([px,py,pz], .35)) { clear = false; break; }
      }
      if (clear && this.c.moveCrab(cx, cz, heading, zoom, pitch)) return true;
    }
    return false;
  }

  go(sp: LabSpecies, respawn = false) {
    const C = this.c;
    if (sp.status !== 'behavior') return;
    if (!C.labMode) {
      const q = new URLSearchParams({ trial: 'lab', species: sp.id, where: this.where,
        count: String(this.n), size: String(this.size), again: respawn ? '1' : '0' });
      window.open('./aquarium.html?' + q, '_blank', 'noopener');
      return;
    }
    if (!C.ready()) return C.toast('脱皮・死亡・編集中は移動できません');
    if (sp.realm !== 'land' && !sp.water.includes(C.population.habitat)) this.changeWater(sp.water[0]);
    const land = sp.realm === 'land' || (sp.realm === 'both' && this.where === 'land');
    const radius = sp.id === 'fish' || sp.id === 'takahaya'
      ? CREATURE_SCALE[sp.id].model * CREATURE_SIZE[sp.id] / 2
      : sp.spawn?.radius(this.size) ?? .85;
    const dist = (p: readonly number[]) => Math.hypot(p[0]-C.crab.x, p[2]-C.crab.z);

    if (!respawn) {
      for (const p of [...C.where(sp.id, true)].sort((a,b) => dist(a)-dist(b))) {
        if (this.approach(p, land, radius)) return this.render();
      }
    }
    this.clear(sp);
    // 体の大きい種は8方向すべてに向き直れる砂底が必要。広い候補から試し、周囲も細かく探す。
    const spots = this.openSpots(land ? 'land' : 'water', [C.crab.x, C.crab.y, C.crab.z], 32);
    if (radius > .7) {
      for (const [x,y,z] of [...spots]) {
        for (let i = 0; i < 8; i++) {
          const a = i * Math.PI / 4;
          const px = x + Math.sin(a)*.7, pz = z + Math.cos(a)*.7;
          if (C.world.insideTank(px,pz,.4)) spots.push([px,y,pz]);
        }
      }
    }
    for (const [x,,z] of spots) {
      if (!sp.spawn || sp.id === 'sunamogri') {
        if (C.singleton(sp.id,x,z,C.crab.heading) &&
            C.where(sp.id).some(p => this.approach(p,land,radius))) return this.render();
        continue;
      }
      const made = C.tools.spawn(sp.spawn, 1, this.size, { x,z });
      if (!made) continue;
      const first = C.tools.spawned.at(-1)!;
      const p = first.pos?.() ?? (first.critter && [first.critter.x, first.critter.y, first.critter.z]);
      if (p && this.approach(p, land, radius)) {
        const extra = this.n > 1 ? C.tools.spawn(sp.spawn, this.n-1, this.size, {x,z}) : 0;
        this.mine.set(sp.id, C.tools.spawned.slice(-1-extra));
        if (extra + 1 < this.n) C.toast(sp.name + '：' + (extra + 1) + ' / ' + this.n + ' 匹を出しました');
        return this.render();
      }
      C.tools.remove(first);
    }
    this.render();
    C.toast(sp.name + 'を見通せる足場が見つかりません。大きさを下げてください');
  }

  private changeWater(h: Habitat) {
    if (!this.c.labMode || !HABITATS.includes(h)) return;
    for (const s of this.list) if (s.realm !== 'land' && !s.water.includes(h)) this.clear(s);
    this.c.setHabitat(h);
    this.render();
  }

  /** 通常の設定ボードの「移動」から引き継ぐ。 */
  start(params: URLSearchParams) {
    const water = HABITATS.find(h => h === params.get('water'));
    if (water) this.changeWater(water);
    const sp = this.list.find(s => s.id === params.get('species') && s.status === 'behavior');
    if (!sp || !this.el) return;
    this.sel = sp;
    this.where = params.get('where') === 'land' ? 'land' : 'water';
    this.n = Math.max(1, Math.min(12, Math.round(Number(params.get('count')) || 1)));
    this.size = Math.max(.5, Math.min(2, Number(params.get('size')) || 1));
    this.el.querySelector<HTMLSelectElement>('.cl-where')!.value = this.where;
    this.el.querySelector<HTMLInputElement>('.cl-n')!.value = String(this.n);
    this.el.querySelector<HTMLInputElement>('.cl-size')!.value = String(this.size);
    this.go(sp, params.get('again') === '1');
  }

  /** 検証場で生成したこの種の個体を取り除く */
  clear(sp: LabSpecies) {
    const T = this.c.tools;
    for (const s of this.mine.get(sp.id) ?? []) {
      const i = T.spawned.indexOf(s);
      if (i >= 0) T.remove(T.spawned[i]);
    }
    this.mine.delete(sp.id);
  }

  // ---------------- 画面（開発用設定ボードの「生き物検証場」） ----------------

  mount(el: HTMLElement) {
    this.el = el;
    this.lastHtml = '';
    el.innerHTML = `
      <p class="db-note">実装済みの生き物を、ふだんのカニの操作で確かめる場。${this.c.labMode ? '進行保存なし。右は陸、左奥は登攀壁、奥は岩陰、左手前は段差と軽石・重石。' : '移動・再生成は保存なしの別タブで開きます。 <a href="./aquarium.html?trial=lab&dev">生き物検証場</a>。'}</p>
      <div class="db-bar">${this.c.labMode ? `<label>水質 <select class="cl-water">${HABITATS.map(h => `<option value="${h}">${HABITAT_LABEL[h]}</option>`).join('')}</select></label>` : ''}
        <label>水陸両生 <select class="cl-where"><option value="water">水中に出す</option><option value="land">陸に出す</option></select></label>
        <label>個体数 <input type="number" class="cl-n" value="${this.n}" min="1" max="12" step="1" style="width:3.5em"></label>
        <label>大きさ <input type="number" class="cl-size" value="${this.size}" min="0.5" max="2" step="0.1" style="width:4em"> 倍</label></div>
      <div class="cl-list"></div>
      <div class="cl-sel db-note"></div>
      <details><summary>移動・再生成の使い方</summary><p class="db-note">「移動」：生息環境に合う見通しのよい個体へ。いなければ岩・水草から離れた開けた所へ生成してから移る。
      「再生成」：この場で出した個体を消し、個体数・大きさで出し直す。形状試作のみの種は比較ページ・本編の試し（URL）で見る。
      観察・追跡・把持・捕食・逃避・衝突は、ふだんの操作（挟む・食べる・集中モード）でそのまま確かめる。</p></details>`;
    const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
    q<HTMLSelectElement>('.cl-water')?.addEventListener('change', e => this.changeWater((e.target as HTMLSelectElement).value as Habitat));
    q<HTMLSelectElement>('.cl-where').addEventListener('change', (e) => { this.where = (e.target as HTMLSelectElement).value as 'water' | 'land'; });
    q<HTMLInputElement>('.cl-n').addEventListener('change', (e) => { this.n = Math.max(1, Math.min(12, Math.round(Number((e.target as HTMLInputElement).value) || 1))); });
    q<HTMLInputElement>('.cl-size').addEventListener('change', (e) => { this.size = Math.max(0.5, Math.min(2, Number((e.target as HTMLInputElement).value) || 1)); });
    el.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-cl]');
      if (!b) return;
      const sp = this.list.find((s) => s.id === b.dataset.id);
      if (!sp) return;
      this.sel = sp;
      if (b.dataset.cl === 'go') this.go(sp);
      else if (b.dataset.cl === 'again') this.go(sp, true);
      else if (b.dataset.cl === 'clear') { this.clear(sp); this.render(); }
      else this.render();
    });
    this.render();
  }

  /** ボードが開いている間（0.25 秒ごと）：いる数を書き直す（1.5 秒ごと。操作中は書き直さない） */
  tick() {
    const now = performance.now();
    if (now - this.tickT < 1500 || this.el?.matches(':hover')) return;
    this.tickT = now;
    this.render();
  }

  render() {
    const el = this.el;
    if (!el) return;
    const hab = this.c.population.habitat;
    const water = el.querySelector<HTMLSelectElement>('.cl-water');
    if (water) water.value = hab;
    const rows = [...this.list].sort((a, b) => (a.status === b.status ? 0 : a.status === 'behavior' ? -1 : 1)).map((s) => {
      const n = this.c.where(s.id).length, mine = this.mine.get(s.id)?.length ?? 0;
      const fit = s.realm === 'land' || s.water.includes(hab);
      const act = s.status === 'behavior'
        ? `<button type="button" data-cl="go" data-id="${s.id}">移動</button>${s.spawn ? `<button type="button" data-cl="again" data-id="${s.id}">再生成</button>` : ''}${mine ? `<button type="button" data-cl="clear" data-id="${s.id}">消す</button>` : ''}`
        : '';
      const links = [s.lab ? `<a href="./model-lab.html?id=${s.lab}" target="_blank" rel="noopener">比較</a>` : '', s.game ? `<a href="./${s.game}" target="_blank" rel="noopener">本編で試す</a>` : ''].filter(Boolean).join(' ');
      return `<tr class="${s === this.sel ? 'on' : ''}"><td><button type="button" data-cl="pick" data-id="${s.id}" class="cl-name">${s.name}</button></td>
        <td>${s.status === 'behavior' ? '<b>行動あり</b>' : '形のみ'}</td><td>${s.water.map((h) => HABITAT_LABEL[h]).join('・')}${s.realm === 'both' ? '・陸' : s.realm === 'land' ? '（陸）' : ''}${s.status === 'behavior' && !fit ? '<small>（今の環境に合わない）</small>' : ''}</td>
        <td>${s.status === 'behavior' ? `${n}${mine ? `（出した ${mine}）` : ''}` : '―'}</td><td>${act} ${links}</td></tr>`;
    }).join('');
    const html = `<p class="db-note">水質が合わなければ移動時に自動で切り替えます。</p>
      <table class="cl-table"><thead><tr><th>名前</th><th>状態</th><th>生息環境</th><th>候補</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
    const list = el.querySelector('.cl-list')!;
    if (this.lastHtml !== html) {
      list.innerHTML = html;
      this.lastHtml = html;
    }
    const s = this.sel;
    el.querySelector('.cl-sel')!.innerHTML = s
      ? `<b>${s.name}</b>　${s.stage}<br>使用モデル：${s.model}${s.spawn ? `<br>生成：${s.spawn.label}` : ''}`
      : '名前を押すと、使用モデルと状態を表示します。';
  }
}
