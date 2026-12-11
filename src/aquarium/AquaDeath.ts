// 死亡・遺体・砂の返却（2026-12-03）。
//
// - 遺体（Corpses）：死んだカニの、死んだときの姿勢・大きさ・欠損・体色のメッシュを、挟める物（Prop 'corpse'）として残す。
//   描画は切り離した部位と同じ（AquariumRenderer.setLimbPose：全部のボーン − 欠損 − 食べられた部位）。色はくすませる（DEATH_TUNE.tint）。
//   ザリガニが食べに来て（Crayfish.meal）、食べている間に脚 → ハサミ → 体の順に減って消える。数の上限・寿命（挟んでいない古い物から消える）。
//   保存する（位置・向き・大きさ・欠損・体色・食べられた割合・経過）。個体の寸法と姿勢も保存し、姿勢のない旧セーブは立った姿勢で読む。
// - 砂の返却（SandReturn）：死んだカニが持っていた砂を、遺体のそばの砂の上へ少しずつ盛る（滝の侵食の砂と同じ置き方：AquaFall）。
//   置けない間は持ち越す（CrabController.sandElsewhere に数える＝砂の見直しで別の個体の手持ちへ足さない）。まだ置いていない分は
//   保存する（版 8：lineage.sandBack）。読み込み直した後も遺体のそばへ返し続ける（操作している個体の手持ちへは足さない）。
//   40 回置けなければ、スタート地点のそばへ場所を移して探し直す（捨てない）。

import * as THREE from 'three';
import type { TriMesh } from '../render/pixelmesh/MeshBuild';
import type { CrabRemnant } from './AquaCrabRemnant';
import type { Crayfish } from './AquaCrayfish';
import { limbMask } from './AquaEnemy';
import type { Prop, PropSystem, V3 } from './AquaGrab';
import type { LimbId } from './AquaLimbs';
import { CRAB_BONE_COUNT } from './crabModel';
import type { AquariumRenderer, PalSpec } from './AquariumRenderer';
import type { AquariumWorld } from './AquariumWorld';
import { FILL, SAND } from './AquariumDig';
import { keepOutMaxR, sandFillEnv, sandFlowRef } from './AquaSand';
import { TANK } from './AquariumWorld';

/**
 * 死亡の調整（開発用設定ボード「繁殖・個体」の死亡・遺体）
 * - show：死亡の演出（遺体を見せてから次の個体へ移るまで。秒）
 * - corpseMax：残す遺体の数・corpseLife：遺体が消えるまで（秒。挟んでいる間は消えない）・corpseEat：ザリガニが 1 体を食べ終えるまで（秒）
 * - mealR：ザリガニが食べに行く遺体の範囲（住処から。m）
 * - tint / tintK：遺体の色（くすんだ色へ寄せる強さ）
 */
export const DEATH_TUNE = { show: 2.2, corpseMax: 3, corpseLife: 300, corpseEat: 22, mealR: 6.5, tint: 0x8e8478, tintK: 0.4 };

/** 食べられる順（後ろの脚 → 前の脚 → ハサミ）。最後に体 */
const EAT_ORDER: LimbId[] = ['L3', 'R3', 'L2', 'R2', 'L1', 'R1', 'L0', 'R0', 'clawL', 'clawR'];
const ALL_BONES = (1 << CRAB_BONE_COUNT) - 1;

export interface CorpseSave {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  q: [number, number, number, number];
  s: number;
  miss: number;
  remnant?: CrabRemnant;
  colors?: [number, number, number];
  eaten: number;
  age: number;
}

export interface CorpsePose {
  bones: THREE.Matrix4[];
  root: THREE.Matrix4;
  tri: TriMesh;
}

interface Corpse {
  prop: Prop;
  id: string;
  name: string;
  size: number;
  miss: number;
  remnant?: CrabRemnant;
  colors?: [number, number, number];
  eaten: number;
  age: number;
  /** 描いている食べられた部位の数（変わったら描き直す） */
  shown: number;
  pose: CorpsePose;
  off: number[];
}

export class Corpses {
  readonly list: Corpse[] = [];
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  readonly stats = { made: 0, eaten: 0, expired: 0 };

  constructor(private readonly props: PropSystem, private readonly view: AquariumRenderer) {}

  get propList(): Prop[] {
    return this.list.map((c) => c.prop);
  }

  /**
   * 遺体を置く。pose = 死んだときの姿勢（根は世界）、center = 体の中心（世界）、size = 体の大きさ（倍率）
   * at = 読み込んだ遺体の位置・向き（無ければ姿勢の根から）
   */
  add(info: { id: string; name: string; size: number; miss: number; colors?: [number, number, number]; remnant?: CrabRemnant }, pose: CorpsePose, center: readonly number[], at?: { q: readonly number[]; eaten: number; age: number }): Prop {
    const off = this.v.set(center[0], center[1], center[2]).applyMatrix4(this.m.copy(pose.root).invert());
    const offA: [number, number, number] = at && info.remnant ? info.remnant.off : [off.x, off.y, off.z];
    pose.root.decompose(this.v, this.q, new THREE.Vector3());
    const pr = this.props.add(`corpse${this.n++}`, 'corpse', center[0], center[2], center[1] + 0.3, info.size, 0);
    const q = at?.q ?? [this.q.x, this.q.y, this.q.z, this.q.w];
    this.props.place(pr, center as V3, [q[0], q[1], q[2], q[3]]);
    const c: Corpse = { prop: pr, id: info.id, name: info.name, size: info.size, miss: info.miss, colors: info.colors, remnant: info.remnant && { ...info.remnant, off: offA }, eaten: at?.eaten ?? 0, age: at?.age ?? 0, shown: -1, pose, off: offA };
    this.list.push(c);
    this.stats.made++;
    this.draw(c);
    this.trim();
    return pr;
  }

  /** 食べられた部位の数（0..10）と描くボーン */
  private draw(c: Corpse) {
    const k = Math.min(EAT_ORDER.length, Math.floor(c.eaten * (EAT_ORDER.length + 1)));
    if (k === c.shown) return;
    c.shown = k;
    let keep = ALL_BONES & ~c.miss;
    for (let i = 0; i < k; i++) keep &= ~limbMask(EAT_ORDER[i]);
    const pal: PalSpec | null = c.remnant ? c.remnant.pal ?? null : c.colors ? { c: c.colors, k: 0.7 } : null;
    this.view.setLimbPose(c.prop, c.pose.bones, keep, c.off, c.pose.tri, { pal, tint: [DEATH_TUNE.tint, DEATH_TUNE.tintK] });
  }

  remove(c: Corpse) {
    const i = this.list.indexOf(c);
    if (i < 0) return;
    this.list.splice(i, 1);
    this.props.remove(c.prop);
  }

  clear() {
    for (const c of [...this.list]) this.remove(c);
  }

  /** 上限を越えたら、挟んでいないいちばん古い遺体から消す */
  private trim() {
    const max = Math.max(0, Math.round(DEATH_TUNE.corpseMax));
    for (let i = 0; i < this.list.length && this.list.length > max; ) {
      const c = this.list[i];
      if (c.prop.held || (max > 0 && i === this.list.length - 1)) {
        i++;
        continue;
      }
      this.remove(c);
    }
  }

  /** ザリガニが食べに行く遺体（住処から mealR 以内で、ザリガニにいちばん近い） */
  private mealFor(cf: Crayfish): Corpse | null {
    let best: Corpse | null = null, bd = Infinity;
    for (const c of this.list) {
      const p = c.prop.p;
      if (c.prop.held || Math.hypot(p[0] - cf.home[0], p[2] - cf.home[2]) > DEATH_TUNE.mealR) continue;
      const d = Math.hypot(p[0] - cf.x, p[2] - cf.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /** 毎フレーム：寿命・ザリガニが食べる・食べに行く遺体を教える */
  update(dt: number, cf: Crayfish | null) {
    if (dt <= 0) return;
    this.trim();
    const meal = cf && cf.present ? this.mealFor(cf) : null;
    if (cf) {
      if (meal) {
        if (!cf.meal) cf.meal = [meal.prop.p[0], meal.prop.p[2]];
        else {
          cf.meal[0] = meal.prop.p[0];
          cf.meal[1] = meal.prop.p[2];
        }
      } else cf.meal = null;
    }
    for (const c of [...this.list]) {
      c.age += dt;
      // 食べる：ザリガニが食事の状態で、口がこの遺体のそば
      if (cf && c === meal && cf.state === 'eat' && Math.hypot(c.prop.p[0] - cf.x, c.prop.p[2] - cf.z) < 0.6 * cf.s + 0.3 * c.size) {
        c.eaten = Math.min(1, c.eaten + dt / Math.max(1, DEATH_TUNE.corpseEat));
        cf.hunger = Math.max(0, cf.hunger - dt * 0.02);
        if (c.eaten >= 1) {
          this.stats.eaten++;
          this.remove(c);
          if (cf) cf.meal = null;
          continue;
        }
        this.draw(c);
      }
      if (c.age > DEATH_TUNE.corpseLife && !c.prop.held) {
        this.stats.expired++;
        this.remove(c);
      }
    }
  }

  toSave(): CorpseSave[] {
    return this.list.map((c) => ({
      id: c.id, name: c.name, x: c.prop.p[0], y: c.prop.p[1], z: c.prop.p[2], q: [c.prop.q[0], c.prop.q[1], c.prop.q[2], c.prop.q[3]], s: c.size, miss: c.miss,
      ...(c.colors ? { colors: [...c.colors] as [number, number, number] } : {}), remnant: c.remnant, eaten: c.eaten, age: c.age,
    }));
  }

  debugText(): string {
    return `遺体 ${this.list.length} / ${Math.round(DEATH_TUNE.corpseMax)}${this.list.length ? `（${this.list.map((c) => `${c.name} 食べられた ${Math.round(c.eaten * 100)}%・${Math.round(c.age)} 秒`).join('／')}）` : ''}・これまで：置いた ${this.stats.made}・食べられた ${this.stats.eaten}・消えた ${this.stats.expired}`;
  }
}

/** 死んだカニが持っていた砂を、遺体のそばの砂の上へ少しずつ盛る（置ききれなければ持ち越す） */
export class SandReturn {
  pending = 0;
  private x = 0;
  private z = 0;
  private t = 0;
  private tries = 0;
  private clock = 1e5;
  private measuring = false;
  readonly stats = { placed: 0, given: 0 };

  constructor(private readonly world: AquariumWorld, private readonly onChange: () => void, private readonly keepOut: () => { x: number; y: number; z: number; r: number }[]) {}

  /** 保存：まだ置いていない砂と、置く場所（無ければ null） */
  toSave(): { v: number; x: number; z: number } | null {
    return this.pending >= SAND.minPlace ? { v: this.pending, x: this.x, z: this.z } : null;
  }

  /** 砂 v を (x, z) のそばへ返す */
  give(x: number, z: number, v: number) {
    if (v < SAND.minPlace) return;
    this.pending += v;
    this.stats.given += v;
    this.x = x;
    this.z = z;
    this.t = 0.6;
    this.tries = 0;
  }

  update(dt: number) {
    if (this.pending < SAND.minPlace || this.measuring) return;
    this.t -= dt;
    if (this.t > 0) return;
    this.t = 0.5;
    const w = this.world, D = w.dig;
    if (D.measuring) return;
    // 置けなければ周りを少しずつ広く探す（40 回置けなければ、スタート地点のそばへ移して探し直す。捨てない）
    if (++this.tries > 40) {
      this.x = w.spawn.x;
      this.z = w.spawn.z;
      this.tries = 0;
      this.t = 4;
      return;
    }
    const a = this.tries * 2.399, r = 0.35 + 0.06 * this.tries;
    const x = this.x + Math.cos(a) * r, z = this.z + Math.sin(a) * r;
    if (!w.insideTank(x, z, 0.5)) return;
    const g = w.contactSurfaceBelow(x, TANK.waterY - 0.05, z);
    if (g < TANK.floorY + 0.05 || w.surfaceMaterial(x, g - 0.03, z) !== 'sand') return;
    for (const b of this.keepOut()) if (Math.hypot(b.x - x, b.y - g, b.z - z) < b.r + FILL.rMax + FILL.clearance) return;
    // （返す砂は通常の砂：置いた所から安息角に従って転がって止まる。AquaSand。時間をかけて流れるときは置いた後に少しずつ）
    const env = sandFillEnv(w, false);
    D.beginEdit();
    this.clock += 10;
    const res = D.place([x, g, z] as V3, [0, 1, 0] as V3, this.clock, keepOutMaxR(this.keepOut(), FILL.rMax * 0.8), [1, 0, 0], this.pending, env);
    if (!res.changed) {
      D.endEdit();
      return;
    }
    // （置いた砂山は、まわりの傾きに従ってこれから少しずつ流れる：AquaSand.SandFlow）
    sandFlowRef.cur?.activateBox(D.editBox.min, D.editBox.max, 0.05);
    this.measuring = true;
    w.startMeasureEdit((v) => {
      this.measuring = false;
      const put = Math.max(0, v);
      this.stats.placed += put;
      this.pending = Math.max(0, this.pending - put);
    });
    this.onChange();
  }
}
