// フィールドの規模に依存しにくい描画・更新の基盤（2026-12-05。docs/aquarium/scale-perf/report.md）
//
// 描く量・細かく計算する量を「世界の広さ」ではなく「いま見えている物・カニの近くの物」で決めるための共通部品。
// - ScaleView：描くカメラの視錐台と「1 ワールド単位が何ドットか」（低解像度ターゲットの縦の画素数から）を 1 フレームに 1 回求める
// - pickLevel：詳細度（LOD）の段を、その段の細かさ（三角形の辺・円盤の大きさ）が画面で何ドットになるかで選ぶ（行き来しない幅つき）
// - MeshCells：1 枚に合わせた静的なメッシュ（岩・流木・台など）を空間の区画に分け、区画ごとに視野外を描かない・遠くは粗い段を描く。
//   頂点は元のメッシュと共有し、区画ごとに持つのは三角形の番号だけ（物の三角形の範囲 FIELD_RANGES は元のメッシュのまま）
// - InstLod：インスタンスで描く生き物・物の束を、描く直前に「視野外を除く・遠い個体は粗い形の束へ移す」（個体の更新側は変えない）
// - SimLod：生き物の更新を、操作しているカニからの距離で「毎刻み・間引く・休む」に分ける（溜めた時間でまとめて進める。時間は止めない）
// 描画の段・視野外の省略は見た目だけ。当たり判定・掴む・掘る・接地は元の形（SDF・高さ場）で決まり、ここでは変わらない。
import * as THREE from 'three';
import { withCellScale } from '../render/pixelmesh/MeshBuild';

/**
 * 実行時の切り替えと許容（開発用設定ボード「描画と電力」・負荷の比較・自動の画質が書く）
 * - on：新しい方式（区画・視野外の省略・詳細度）。切 = 変更前（1 枚のメッシュ・円盤 1 回・インスタンスはすべて描く）。比較用
 * - cull：視野外を描かない・lod：遠くを粗く描く（on のときだけ）
 * - meshPx：粗い段の細かさ（三角形の辺）がこのドット数以下なら粗い段を使う（岩・流木のような大きくなめらかな形）・
 *   bodyPx：生き物・物（模様・脚・触角が細かい小さな形）の同じ値・surfelPx：円盤がこのドット数以下なら間引いて 1 枚を大きくする
 * - bias：許容に掛ける倍率（自動の画質が 1 → 1.5 → 2 に上げる。大きいほど早く粗くする）
 * - freeze：段を最も細かい段に固定（フィールドの編集中）
 */
export const SCALE = {
  on: true,
  cull: true,
  lod: true,
  meshPx: 3,
  bodyPx: 1.5,
  surfelPx: 0.9,
  bias: 1,
  freeze: false,
  /** 確認用：すべての段をこの段に固定（−1 = 固定しない） */
  force: -1,
};

/** 描画の統計（1 フレームごとに作り直す。開発用設定ボード「性能」） */
export const SCALE_STATS = {
  /** 閉じた部屋の外・中で隠れて描かなかった数（区画・円盤の区画・個体） */
  occluded: 0,
  cells: 0,
  cellsDrawn: 0,
  cellsCulled: 0,
  /** 区画の段ごとの描いた数（[細かい, 粗い, さらに粗い, …]） */
  cellLod: [0, 0, 0, 0],
  surfelCells: 0,
  surfelCellsDrawn: 0,
  surfelLod: [0, 0, 0, 0],
  inst: 0,
  instCulled: 0,
  instLod: [0, 0, 0, 0],
  boned: 0,
  bonedCulled: 0,
  bonedLod: [0, 0, 0, 0],
  reset() {
    this.occluded = this.cells = this.cellsDrawn = this.cellsCulled = this.surfelCells = this.surfelCellsDrawn = this.inst = this.instCulled = this.boned = this.bonedCulled = 0;
    this.cellLod.fill(0);
    this.surfelLod.fill(0);
    this.instLod.fill(0);
    this.bonedLod.fill(0);
  },
};

/**
 * 閉じた部屋（不透明な壁・床・天井で囲まれ、窓・扉の開口が無い箱）：カメラが部屋の中なら部屋の外の物は見えない、
 * カメラが部屋の外なら部屋の中の物は見えない（遮蔽の判定。GPU の読み戻しも、物ごとの細かい判定もしない）。
 * 現行住戸の居室は廊下・ベランダに開口があり、この閉室判定の対象外。
 * 開口のある部屋（扉・窓）は登録しない（開口から見えてしまう）
 */
export const ZONES: THREE.Box3[] = [];

/** 描くカメラの情報（1 フレームに 1 回 set） */
export class ScaleView {
  /** 閉じた部屋の遮蔽を使う（部屋の壁を描いている・編集中でない） */
  zonesOn = true;
  private readonly camIn: boolean[] = [];
  readonly frustum = new THREE.Frustum();
  readonly cam = new THREE.Vector3();
  /** 透視：距離 1 で 1 ワールド単位が何ドットか。正投影：1 ワールド単位が何ドットか */
  pxPerUnit = 1;
  ortho = false;
  private readonly m = new THREE.Matrix4();
  private readonly sp = new THREE.Sphere();

  set(camera: THREE.PerspectiveCamera | THREE.OrthographicCamera, lowH: number) {
    camera.updateMatrixWorld();
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    this.cam.setFromMatrixPosition(camera.matrixWorld);
    this.ortho = (camera as THREE.OrthographicCamera).isOrthographicCamera === true;
    this.pxPerUnit = camera.projectionMatrix.elements[5] * lowH * 0.5;
    this.camIn.length = 0;
    for (const z of ZONES) this.camIn.push(z.containsPoint(this.cam));
  }

  /** 閉じた部屋の壁に隠れている（カメラと物が別の側） */
  occluded(b: THREE.Box3): boolean {
    if (!SCALE.cull || !this.zonesOn) return false;
    for (let i = 0; i < ZONES.length; i++) {
      const z = ZONES[i];
      if (this.camIn[i] ? !z.intersectsBox(b) : z.containsBox(b)) {
        SCALE_STATS.occluded++;
        return true;
      }
    }
    return false;
  }
  private readonly sb = new THREE.Box3();

  /** 距離 d で 1 ワールド単位が何ドットか */
  pxAt(d: number): number {
    return this.ortho ? this.pxPerUnit : this.pxPerUnit / Math.max(d, 1e-3);
  }

  boxVisible(b: THREE.Box3): boolean {
    return !SCALE.cull || (this.frustum.intersectsBox(b) && !this.occluded(b));
  }

  sphereVisible(x: number, y: number, z: number, r: number): boolean {
    if (!SCALE.cull) return true;
    this.sp.center.set(x, y, z);
    this.sp.radius = r;
    if (!this.frustum.intersectsSphere(this.sp)) return false;
    if (!ZONES.length) return true;
    this.sb.min.set(x - r, y - r, z - r);
    this.sb.max.set(x + r, y + r, z + r);
    return !this.occluded(this.sb);
  }
}

/**
 * 詳細度の段を選ぶ。detail[L] = 段 L の細かさ（ワールド。三角形の辺・円盤の大きさ）、k = その距離で 1 単位が何ドットか、tol = 許容のドット数。
 * 「detail[L] × k ≤ tol」を満たす最も粗い段。粗くするのは tol の 0.8 倍以下になってから、細かく戻すのは tol を超えたとき
 * （境目でカメラが少し動いても段が行き来しない）
 */
export function pickLevel(cur: number, detail: readonly number[], k: number, tol: number): number {
  if (!SCALE.lod || SCALE.freeze) return 0;
  if (SCALE.force >= 0) return Math.min(SCALE.force, detail.length - 1);
  let L = Math.min(cur, detail.length - 1);
  while (L > 0 && detail[L] * k > tol) L--;
  while (L + 1 < detail.length && detail[L + 1] * k <= tol * 0.8) L++;
  return L;
}

/** MeshCells の 1 段：形（頂点）と、物ごとの三角形の範囲（無ければ三角形ごとに区画へ分ける） */
export interface CellLevel {
  geo: THREE.BufferGeometry;
  /** 物ごとの三角形の番号の範囲（段どうしで同じ順・同じ数。物が丸ごと同じ区画に入り、段の違う区画の境目で物が割れない） */
  groups?: { i0: number; n: number }[];
  /** この段の細かさ（ワールド。Surface Nets の格子の一辺） */
  detail: number;
}

interface Cell {
  box: THREE.Box3;
  meshes: THREE.Mesh[];
  tris: number[];
  level: number;
}

/**
 * 静的なメッシュを空間の区画に分けて描く。src = 元のメッシュ（段 0。頂点・材質を共有する）、levels = 段 0 と粗い段の形。
 * 区画の大きさ cell（横）・cellY（縦）。物の範囲 groups があれば物の中心で、無ければ三角形の中心で区画を決める。
 * 三角形が minTris より少ない区画は近くの区画へまとめる
 */
export class MeshCells {
  readonly group = new THREE.Group();
  readonly cells: Cell[] = [];
  readonly detail: number[];
  /** 区画を使う（false = 元のメッシュを描く：フィールドの編集中・変更前の方式） */
  active = true;

  constructor(readonly src: THREE.Mesh, levels: CellLevel[], cell: number, cellY = cell, readonly name = '', minTris = 3000) {
    this.detail = levels.map((l) => l.detail);
    const map = new Map<string, Cell>();
    const keyOf = (x: number, y: number, z: number) => `${Math.floor(x / cell)},${Math.floor(y / cellY)},${Math.floor(z / cell)}`;
    const gKey: string[] = [];
    // 1) 段ごとに、区画の鍵 → 三角形の番号の並び
    const v = new THREE.Vector3();
    const perLevel = levels.map((lv, L) => {
      const g = lv.geo;
      const idx = g.getIndex()!.array as ArrayLike<number>;
      const pos = g.getAttribute('position') as THREE.BufferAttribute;
      const nTri = idx.length / 3;
      // 物ごとの区画（物の三角形の外接箱の中心）。区画は段 0 の物の位置で決め、粗い段も同じ物を同じ区画へ入れる
      const owner = new Int32Array(nTri).fill(-1);
      const bb = new THREE.Box3(), c = new THREE.Vector3();
      lv.groups?.forEach((gr, gi) => {
        if (L === 0 || gKey[gi] === undefined) {
          bb.makeEmpty();
          for (let i = gr.i0; i < gr.i0 + gr.n; i++) bb.expandByPoint(v.fromBufferAttribute(pos, idx[i]));
          bb.getCenter(c);
          gKey[gi] = keyOf(c.x, c.y, c.z);
        }
        for (let t = gr.i0 / 3; t < (gr.i0 + gr.n) / 3; t++) owner[t] = gi;
      });
      const lists = new Map<string, number[]>();
      for (let t = 0; t < nTri; t++) {
        const a = idx[t * 3], b = idx[t * 3 + 1], d = idx[t * 3 + 2];
        if (a === b && b === d) continue; // 隠した三角形（番号 0 で埋めた範囲）
        let key: string;
        if (owner[t] >= 0) key = gKey[owner[t]];
        else {
          const x = (pos.getX(a) + pos.getX(b) + pos.getX(d)) / 3, y = (pos.getY(a) + pos.getY(b) + pos.getY(d)) / 3, z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3;
          key = keyOf(x, y, z);
        }
        let l = lists.get(key);
        if (!l) lists.set(key, (l = []));
        l.push(a, b, d);
      }
      return { g, pos, lists };
    });
    // 2) 三角形の少ない区画は、近くの大きな区画へまとめる（描く回数を増やしすぎない。小さな区画を細かく省いても軽くならない）
    const L0 = perLevel[0];
    const center = new Map<string, THREE.Vector3>();
    for (const [key, list] of L0.lists) {
      const b = new THREE.Box3();
      for (const i of list) b.expandByPoint(v.fromBufferAttribute(L0.pos, i));
      center.set(key, b.getCenter(new THREE.Vector3()));
    }
    const big = [...L0.lists].filter(([, l]) => l.length / 3 >= minTris).map(([k]) => k);
    const remap = new Map<string, string>();
    if (big.length) for (const [key, list] of L0.lists) {
      if (list.length / 3 >= minTris) continue;
      const c = center.get(key)!;
      let best = big[0], bd = Infinity;
      for (const k of big) {
        const d = center.get(k)!.distanceToSquared(c);
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      remap.set(key, best);
    }
    // 3) 区画のメッシュ（段ごと。頂点は共有し、三角形の番号だけ持つ）
    perLevel.forEach(({ g, pos, lists }, L) => {
      const merged = new Map<string, number[]>();
      for (const [key, list] of lists) {
        const k = remap.get(key) ?? key;
        const m = merged.get(k);
        if (m) for (const i of list) m.push(i);
        // lists はこの段の構築用。先頭の配列をそのまま使い、全インデックスの複製を避ける。
        else merged.set(k, list);
      }
      for (const [key, list] of merged) {
        let cl = map.get(key);
        if (!cl) {
          map.set(key, (cl = { box: new THREE.Box3(), meshes: [], tris: [], level: 0 }));
          this.cells.push(cl);
        }
        const cg = new THREE.BufferGeometry();
        for (const [k, a] of Object.entries(g.attributes)) cg.setAttribute(k, a);
        cg.setIndex(new THREE.BufferAttribute(pos.count > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1));
        const box = new THREE.Box3();
        for (const i of list) box.expandByPoint(v.fromBufferAttribute(pos, i));
        cg.boundingBox = box;
        cg.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        cl.box.union(box);
        const m = new THREE.Mesh(cg, src.material);
        m.frustumCulled = false;
        m.matrixAutoUpdate = false;
        m.visible = false;
        m.renderOrder = src.renderOrder;
        m.name = `${name}:${key}:L${L}`;
        cl.meshes[L] = m;
        cl.tris[L] = list.length / 3;
        this.group.add(m);
      }
    });
    // 段が欠けた区画（粗い段で三角形が無くなった小さな物）は、1 つ細かい段で埋める
    for (const cl of this.cells) for (let L = 1; L < levels.length; L++) if (!cl.meshes[L]) { cl.meshes[L] = cl.meshes[L - 1]; cl.tris[L] = cl.tris[L - 1]; }
    // 段 0 が無い区画（粗い段だけに三角形がある）は描かない
    for (let i = this.cells.length - 1; i >= 0; i--) if (!this.cells[i].meshes[0]) this.cells.splice(i, 1);
    this.group.matrixAutoUpdate = false;
  }

  /** 区画ごとに見える・段を決める。戻り値 = 描く三角形の数 */
  update(view: ScaleView): number {
    const S = SCALE_STATS;
    let tris = 0;
    for (const cl of this.cells) {
      for (const m of cl.meshes) m.visible = false;
      S.cells++;
      if (!view.boxVisible(cl.box)) {
        S.cellsCulled++;
        continue;
      }
      cl.level = pickLevel(cl.level, this.detail, view.pxAt(cl.box.distanceToPoint(view.cam)), SCALE.meshPx * SCALE.bias);
      cl.meshes[cl.level].visible = true;
      S.cellsDrawn++;
      S.cellLod[Math.min(3, cl.level)]++;
      tris += cl.tris[cl.level];
    }
    return tris;
  }

  get count(): number {
    return this.cells.length;
  }

  /** 負荷テスト用の写し（形・材質は共有。dx, dy, dz だけずらした所に描く。copy = true） */
  copy = false;
  cloneAt(dx: number, dy: number, dz: number): MeshCells {
    const c = Object.create(MeshCells.prototype) as MeshCells;
    const group = new THREE.Group();
    group.matrixAutoUpdate = false;
    group.matrix.makeTranslation(dx, dy, dz);
    Object.assign(c, { src: this.src, detail: this.detail, name: `${this.name}+`, active: true, copy: true, group, cells: [] });
    const off = new THREE.Vector3(dx, dy, dz);
    for (const cl of this.cells) {
      const made = new Map<THREE.Mesh, THREE.Mesh>();
      const meshes = cl.meshes.map((m) => {
        let k = made.get(m);
        if (!k) {
          k = new THREE.Mesh(m.geometry, m.material);
          k.frustumCulled = false;
          k.matrixAutoUpdate = false;
          k.visible = false;
          group.add(k);
          made.set(m, k);
        }
        return k;
      });
      c.cells.push({ box: cl.box.clone().translate(off), meshes, tris: cl.tris.slice(), level: 0 });
    }
    return c;
  }

  /** 変更前の方式：すべての区画を最も細かい段で描く */
  showAll(): number {
    let tris = 0;
    for (const cl of this.cells) {
      for (const m of cl.meshes) m.visible = false;
      cl.meshes[0].visible = true;
      tris += cl.tris[0];
    }
    return tris;
  }
}

/**
 * インスタンスの束の詳細度と視野外の省略。base = 個体を書く束（今までどおり毎フレーム全部書く）、lods = 粗い形の束（同じ材質・同じ属性）。
 * apply は描く直前に、base の個体を「視野外は捨てる・近い個体は base に詰める・遠い個体は粗い束へ移す」（行列とインスタンスの属性を写す）。
 * radius = 形の外接球の半径（大きさ 1 のとき。動き・揺れの余裕込み）
 */
export class InstLod {
  private readonly attrs: string[];
  private prev = new Uint8Array(64);
  /** 前の apply で詰めた直後の元の束の版（instanceMatrix.version）。同じなら書き手がまだ書き直していない */
  private applied = -1;
  readonly detail: number[];

  constructor(readonly base: THREE.InstancedMesh, readonly lods: THREE.InstancedMesh[], detail: number[], readonly radius: number) {
    this.detail = detail;
    this.attrs = Object.keys(base.geometry.attributes).filter((k) => (base.geometry.attributes[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    for (const m of lods) {
      m.count = 0;
      m.visible = false;
    }
  }

  /** 使わない（変更前の方式）：粗い束を描かない */
  off() {
    this.applied = -1;
    for (const m of this.lods) {
      m.count = 0;
      m.visible = false;
    }
  }

  apply(view: ScaleView) {
    const B = this.base, n = B.count;
    // 前の apply の後に書き手（updateCreatures など）が束を書き直していない：中身は前の apply で詰めた後の形（B.count = 近い段の数だけ。
    // 全部が粗い段なら 0）。もう一度振り分けると、粗い段へ移した個体が元の束に無いので消える。前の振り分けのまま描く
    // （物理の刻みが進まない補間のフレーム render(between) は生き物を書かない。120 Hz の画面では 1 フレームおきにメダカが消えて点滅した。2026-12-15）
    if (B.visible && B.instanceMatrix.version === this.applied) return;
    this.applied = -1;
    for (const m of this.lods) m.count = 0;
    if (!B.visible || n === 0) {
      for (const m of this.lods) m.visible = false;
      return;
    }
    const S = SCALE_STATS;
    if (this.prev.length < n) {
      const p = new Uint8Array(Math.max(n, this.prev.length * 2));
      p.set(this.prev);
      this.prev = p;
    }
    const me = B.instanceMatrix.array as Float32Array;
    const all = [B, ...this.lods];
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      const sx = Math.hypot(me[o], me[o + 1], me[o + 2]), sy = Math.hypot(me[o + 4], me[o + 5], me[o + 6]), sz = Math.hypot(me[o + 8], me[o + 9], me[o + 10]);
      const s = Math.max(sx, sy, sz);
      if (s < 1e-6) continue; // 大きさ 0 = 描かない個体（食べ終えた・隠した）
      S.inst++;
      const x = me[o + 12], y = me[o + 13], z = me[o + 14], r = this.radius * s;
      if (!view.sphereVisible(x, y, z, r)) {
        S.instCulled++;
        continue;
      }
      const d = Math.max(0, Math.hypot(x - view.cam.x, y - view.cam.y, z - view.cam.z) - r);
      const L = this.lods.length ? pickLevel(this.prev[i], this.detail, view.pxAt(d) * s, SCALE.bodyPx * SCALE.bias) : 0;
      this.prev[i] = L;
      S.instLod[Math.min(3, L)]++;
      const T = all[L], k = counts[L]++;
      if (T === B && k === i) continue;
      (T.instanceMatrix.array as Float32Array).set(me.subarray(o, o + 16), k * 16);
      for (const a of this.attrs) {
        const src = B.geometry.getAttribute(a) as THREE.InstancedBufferAttribute, dst = T.geometry.getAttribute(a) as THREE.InstancedBufferAttribute;
        const w = src.itemSize;
        (dst.array as Float32Array).set((src.array as Float32Array).subarray(i * w, i * w + w), k * w);
      }
    }
    B.count = counts[0];
    // count=0 で近距離の描画は止まる。visible は環境設定など入力側が決める。
    this.lods.forEach((m, j) => {
      m.count = counts[j + 1];
      m.visible = m.count > 0;
      if (m.count) {
        m.instanceMatrix.needsUpdate = true;
        for (const a of this.attrs) (m.geometry.getAttribute(a) as THREE.InstancedBufferAttribute).needsUpdate = true;
      }
    });
    B.instanceMatrix.needsUpdate = true;
    for (const a of this.attrs) (B.geometry.getAttribute(a) as THREE.InstancedBufferAttribute).needsUpdate = true;
    this.applied = B.instanceMatrix.version;
  }
}

// ---------------- 更新の細かさ（シミュレーションの詳細度） ----------------

/**
 * 生き物の更新の段（操作しているカニからの距離。描画とは別）：
 * 0 = 毎刻み（near より近い・大事な状態：食べられている・掴まれている・逃げている等は呼ぶ側が important で渡す）、
 * 1 = midEvery 刻みに 1 回、2 = farEvery 刻みに 1 回。間引いた刻みの時間は溜めておき、進めるときにまとめて渡す（ゲームの時間は止めない）。
 * on = false で全部 0（比較用）。near = 0 なら間引かない（画質の段階「高品質」）
 */
export const SIM = { on: true, near: 9, far: 18, midEvery: 2, farEvery: 4, maxDt: 0.1 };
export const SIM_STATS = { tier: [0, 0, 0], reset() { this.tier.fill(0); } };

export function simTier(dist: number, important = false): 0 | 1 | 2 {
  if (!SIM.on || important || SIM.near <= 0 || dist < SIM.near) return 0;
  return dist < Math.max(SIM.near, SIM.far) ? 1 : 2;
}

/**
 * 1 体の溜めた時間。step(dt, tier, slot, frame) が進める時間（0 = この刻みは休む）を返す。
 * slot（個体の通し番号）で休む刻みをずらし、同じ刻みに更新が集まらないようにする
 */
export class SimClock {
  acc = 0;
  step(dt: number, tier: 0 | 1 | 2, slot: number, frame: number): number {
    SIM_STATS.tier[tier]++;
    if (tier === 0) {
      const t = this.acc + dt;
      this.acc = 0;
      return Math.min(SIM.maxDt, t);
    }
    this.acc += dt;
    const every = tier === 1 ? SIM.midEvery : SIM.farEvery;
    if ((frame + slot) % Math.max(1, every) !== 0) return 0;
    const t = Math.min(SIM.maxDt, this.acc);
    this.acc = 0;
    return t;
  }
}

/**
 * SDF から作る形の粗い段（格子 2 倍・4 倍）。build は同じ形を作る関数（withCellScale の中で呼ぶ）。
 * 三角形があまり減らない段（SDF を使わない形）・無くなった段は使わない
 */
export function lodLevels<T extends { triCount: number }>(base: T, build: () => T, scales = [2, 4]): T[] {
  return keepCoarse(base, scales.map((k) => withCellScale(k, build)));
}

export function keepCoarse<T extends { triCount: number }>(base: T, list: T[]): T[] {
  const out: T[] = [];
  let prev = base.triCount;
  for (const t of list) {
    if (t.triCount < 8 || t.triCount > prev * 0.7) break;
    out.push(t);
    prev = t.triCount;
  }
  return out;
}

/** 三角形の辺の長さの平均（詳細度の段の細かさ。最大 4000 枚を見る） */
export function meanEdge(t: { index: Uint32Array; pos: Float32Array; triCount: number }): number {
  const n = t.triCount, step = Math.max(1, Math.floor(n / 4000));
  let sum = 0, c = 0;
  const P = t.pos, I = t.index;
  for (let i = 0; i < n; i += step) {
    const a = I[i * 3] * 3, b = I[i * 3 + 1] * 3;
    const d = Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]);
    if (d > 0) {
      sum += d;
      c++;
    }
  }
  return c ? sum / c : 0.01;
}
