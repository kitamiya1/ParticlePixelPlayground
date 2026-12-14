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
// 選んだ種の「移動」：いる個体（自然・生成）のいちばん近い所へ。いなければ、岩・水草から離れた開けた所（水中・陸を種の暮らす場所で
// 選ぶ）に生成してから、カニをその手前へ移し、近いカメラで生き物の方へ向ける。生息環境が合わなければ水槽の環境を切り替える
// （?trial=lab の時だけ。通常の開発用では切り替えず、環境に関係なく出せるテスト生成で出す）。
import { CREATURE_ROSTER, type RosterEntry } from './AquaCreatureRoster';
import { HABITAT_LABEL, HABITATS, SPECIES, type Habitat, type Realm, type SpeciesId, type TankPopulation } from './AquaPopulation';
import { SPAWN_DEFS, type DebugTools, type SpawnDef } from './AquaDebug';
import { TANK } from './aquaConst';
import type { AquariumWorld } from './AquariumWorld';
import type { PlantField } from './AquaPlants';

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
  gokai: 'ゴカイ：本編の体節の形（AquaWormView）',
  sunamogri: 'スナモグリ：本編の手続きの形（巣穴の触角）',
  caddis: 'トビケラの幼虫と筒巣：本編の手続きの形',
  mayfly: 'カゲロウの幼虫：本編の手続きの形',
  snail: 'カワニナ：近くは ffish 標本の殻＋簡易版の体（KawaninaSpecimen）',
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
  trial: '試作', specimen: '標本（動きなし）', reuse: '既存を再利用', approved: '造形承認・本編未導入', introduced: '本編へ導入（実機評価待ち）', adopted: '正式採用',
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
    const live = r.status === 'introduced' || r.status === 'adopted';
    out.push({
      id: r.id, name: r.ja, status: live ? 'behavior' : 'shape',
      stage: live ? `本編の行動あり・${ROSTER_STAGE[r.status]}` : `形状試作のみ・${ROSTER_STAGE[r.status]}${r.provisional ? '（暫定）' : ''}`,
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
  crab: { x: number; y: number; z: number; heading: number };
  /** ?trial=lab（保存なしの検証場）。true の時だけ水槽の環境を切り替える */
  labMode: boolean;
  /** いる個体の位置（自然・生成。いなければ空） */
  where: (id: string) => readonly (readonly number[])[];
  /** カニを (x, z) へ移して heading へ向け、近いカメラにする（挟んでいる物は離す）。移せなければ false */
  moveCrab: (x: number, z: number, heading: number) => boolean;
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
  private readonly mine = new Map<string, unknown[]>();
  private where: 'water' | 'land' = 'water';
  private n = 3;
  private size = 1;
  private tickT = 0;
  /** 生成のない種を出す（ザリガニ：外敵のテストの出現）。出せたら true */
  summon: ((id: string) => boolean) | null = null;

  constructor(private readonly c: LabCtx) {}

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

  /** 選んだ種のいる所へ移る（いなければ開けた所に生成してから） */
  go(sp: LabSpecies, respawn = false) {
    const C = this.c;
    if (sp.status === 'shape') {
      C.toast(`${sp.name} は形状試作のみ（本編の行動は未実装）。比較ページ・URL の試しで確認します`);
      return;
    }
    if (C.labMode && sp.realm !== 'land' && !sp.water.includes(C.population.habitat)) {
      C.setHabitat(sp.water[0]);
      C.toast(`水槽の環境を${HABITAT_LABEL[sp.water[0]]}にしました（${sp.name}）`);
    }
    // （生成のない種の「再生成」は、いる個体へ移るだけ）
    let at = respawn && sp.spawn ? null : this.nearest(C.where(sp.id));
    if (!at) {
      if (!sp.spawn) {
        // 生成のない種（ザリガニ：外敵のテストの出現）は出してから、その場所へ
        const ok = !!this.summon?.(sp.id);
        at = ok ? this.nearest(C.where(sp.id)) : null;
        if (!at) {
          // （出現が次のフレームになる時は、もう一度押してもらう）
          C.toast(ok ? `${sp.name} を出しました。もう一度「移動」で近くへ移ります` : `${sp.name} は今この水槽にいません（生成は未対応）`);
          this.render();
          return;
        }
      }
    }
    if (!at) {
      const where = sp.realm === 'water' ? 'water' : sp.realm === 'land' ? 'land' : this.where;
      const spots = this.openSpots(where, [C.crab.x, C.crab.y, C.crab.z], 8);
      this.clear(sp);
      let made = 0;
      // 体の大きい種（ナマズなど）は開けた所の真ん中に収まらないことがあるので、周り（0.7・1.4 m）もずらして試す
      search: for (const spot of spots) {
        for (const r of [0, 0.7, 1.4]) {
          for (let k = 0; k < (r ? 8 : 1); k++) {
            const x = spot[0] + Math.sin((k * Math.PI) / 4) * r, z = spot[2] + Math.cos((k * Math.PI) / 4) * r;
            if (!C.world.insideTank(x, z, 0.4)) continue;
            made = C.tools.spawn(sp.spawn!, this.n, this.size, { x, z });
            if (!made) continue;
            const now = C.tools.spawned.slice(-made);
            this.mine.set(sp.id, now);
            // 生成は空いた所を渦巻き状に探すので、実際の位置（最初の個体）へ向かう
            const p0 = now[0]?.pos?.();
            at = p0 ? [p0[0], p0[1], p0[2]] : [x, C.world.groundAt(x, z), z];
            break search;
          }
        }
      }
      if (!at) {
        C.toast(`${where === 'water' ? '水中' : '陸'}に${sp.name}の収まる開けた所が見つかりません`);
        this.render();
        return;
      }
      if (made < this.n) C.toast(`${sp.name}：${made} / ${this.n} 匹を出せました（周りに収まる所が足りない分は省きました）`);
    }
    // カニは生き物の手前 0.9 m ＋ 体の半径（開けた向きを探す）・生き物の方へ向く
    const gap = 0.9 + (sp.spawn ? sp.spawn.radius(this.size) : 0);
    for (let k = 0; k < 12; k++) {
      const a = C.crab.heading + Math.PI + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
      const x = at[0] + Math.sin(a) * gap, z = at[2] + Math.cos(a) * gap;
      if (!C.world.insideTank(x, z, 0.3)) continue;
      if (C.moveCrab(x, z, Math.atan2(at[0] - x, at[2] - z))) break;
    }
    this.render();
  }

  /** 検証場で生成したこの種の個体を取り除く */
  clear(sp: LabSpecies) {
    const T = this.c.tools;
    for (const s of this.mine.get(sp.id) ?? []) {
      const i = T.spawned.indexOf(s as (typeof T.spawned)[number]);
      if (i >= 0) T.remove(T.spawned[i]);
    }
    this.mine.delete(sp.id);
  }

  private nearest(ps: readonly (readonly number[])[]): [number, number, number] | null {
    const C = this.c.crab;
    let best: readonly number[] | null = null, bd = Infinity;
    for (const p of ps) {
      const d = Math.hypot(p[0] - C.x, p[2] - C.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best ? [best[0], best[1], best[2]] : null;
  }

  // ---------------- 画面（開発用設定ボードの「生き物検証場」） ----------------

  mount(el: HTMLElement) {
    this.el = el;
    el.innerHTML = `
      <p class="db-note">実装済みの生き物を、ふだんのカニの操作で確かめる場。${this.c.labMode ? '保存なしの検証場（?trial=lab）：配置・保存・生活記録は通常のプレイと別。' : '通常のプレイ中：生成した個体は保存しない（水槽の環境は切り替えない）。保存なしで試すなら <a href="./aquarium.html?trial=lab&dev">生き物検証場</a>。'}</p>
      <div class="db-bar"><label>暮らす場所が水陸の種 <select class="cl-where"><option value="water">水中に出す</option><option value="land">陸に出す</option></select></label>
        <label>個体数 <input type="number" class="cl-n" value="${this.n}" min="1" max="12" step="1" style="width:3.5em"></label>
        <label>大きさ <input type="number" class="cl-size" value="${this.size}" min="0.5" max="2" step="0.1" style="width:4em"> 倍</label></div>
      <div class="cl-list"></div>
      <div class="cl-sel db-note"></div>
      <p class="db-note">「移動」：いる個体（自然・生成）のいちばん近い所へ。いなければ岩・水草から離れた開けた所へ生成してから移る。
      「再生成」：この場で出した個体を消し、個体数・大きさで出し直す。形状試作のみの種は比較ページ・本編の試し（URL）で見る。
      観察・追跡・把持・捕食・逃避・衝突は、ふだんの操作（挟む・食べる・集中モード）でそのまま確かめる。</p>`;
    const q = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!;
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
    el.querySelector('.cl-list')!.innerHTML = `<p class="db-note">水槽の環境：${HABITAT_LABEL[hab]}（${HABITATS.map((h) => HABITAT_LABEL[h]).join('・')}）</p>
      <table class="cl-table"><thead><tr><th>名前</th><th>状態</th><th>生息環境</th><th>いる数</th><th></th></tr></thead><tbody>${rows}</tbody></table>`;
    const s = this.sel;
    el.querySelector('.cl-sel')!.innerHTML = s
      ? `<b>${s.name}</b>　${s.stage}<br>使用モデル：${s.model}${s.spawn ? `<br>生成：${s.spawn.label}` : ''}`
      : '名前を押すと、使用モデルと状態を表示します。';
  }
}
