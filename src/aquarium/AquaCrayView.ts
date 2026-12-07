// ザリガニの見た目（2026-12-03）：AquaCrayfish の体の座標の計算（肩・肘・ハサミの先・体を起こす角・腹の曲がり）から
// crayfishModel のボーン行列を作り、AquariumRenderer.addBonedMesh で描く。形の調整値が変わったらメッシュを作り直す。

import * as THREE from 'three';
import { CRAY_TUNE, type CrayClaw, type Crayfish } from './AquaCrayfish';
import type { AquariumRenderer } from './AquariumRenderer';
import { buildCrayfishMesh, CRAY_ABD, CRAY_ANT, CRAY_BONE, CRAY_LEGS, crayFingerHinge, crayLegBone, crayLegRest, type CrayShape } from './crayfishModel';

const UP = new THREE.Vector3(0, 1, 0);

export class CrayView {
  readonly bones: THREE.Matrix4[] = Array.from({ length: 25 }, () => new THREE.Matrix4());
  private mesh: THREE.Mesh | null = null;
  private key = '';
  triCount = 0;
  private t = 0;
  private readonly pitch = new THREE.Matrix4();
  private readonly m1 = new THREE.Matrix4();
  private readonly m2 = new THREE.Matrix4();
  private readonly va = new THREE.Vector3();
  private readonly vb = new THREE.Vector3();
  private readonly vc = new THREE.Vector3();
  private readonly vx = new THREE.Vector3();
  private readonly vy = new THREE.Vector3();
  private readonly vz = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  constructor(private readonly view: AquariumRenderer) {}

  static shape(): CrayShape {
    const T = CRAY_TUNE;
    return { s: T.size, claw: T.clawSize, tail: T.tailLen, leg: T.legLen, ant: T.antLen, colors: { body: T.colorBody, claw: T.colorClaw, dark: T.colorDark, belly: T.colorBelly } };
  }

  /** 形が変わっていればメッシュを作り直す */
  sync() {
    const S = CrayView.shape();
    const key = JSON.stringify(S);
    if (key === this.key && this.mesh) return;
    this.key = key;
    const tri = buildCrayfishMesh(S);
    this.triCount = tri.triCount;
    const vis = this.mesh?.visible ?? true;
    if (this.mesh) this.view.removeBonedMesh(this.mesh);
    this.mesh = this.view.addBonedMesh(tri, this.bones);
    this.mesh.visible = vis;
  }

  dispose() {
    if (this.mesh) this.view.removeBonedMesh(this.mesh);
    this.mesh = null;
    this.key = '';
  }

  /** 姿勢を書く */
  update(cf: Crayfish, dt: number) {
    if (!this.mesh) return;
    this.mesh.visible = cf.present;
    if (!cf.present) return;
    this.t += dt;
    const s = cf.s, T = CRAY_TUNE;
    // 根：位置・向き
    const root = this.mesh.matrix;
    root.makeRotationY(cf.heading).setPosition(cf.x, cf.y, cf.z);
    this.mesh.matrixWorld.copy(root);
    // 体：後ろの付け根のまわりに起こす（AquaCrayfish.toWorld と同じ）
    const a = cf.raise + cf.slope, py = 0.14 * s, pz = -0.12 * s;
    this.pitch.makeTranslation(0, py, pz).multiply(this.m1.makeRotationX(-a)).multiply(this.m2.makeTranslation(0, -py, -pz));
    const B = this.bones;
    B[CRAY_BONE.body].copy(this.pitch);
    // ハサミ：肩 → 肘（腕）・肘 → 先（手）・可動指
    for (const k of cf.claws) this.claw(cf, k);
    // 歩脚：付け根は体（起こすと上がる）・足先は根の座標の地面。左右交互の 4 本ずつで踏み替える
    const moving = cf.air ? 0 : Math.min(1, cf.speed / (0.15 * s));
    for (const sx of [1, -1] as const) {
      CRAY_LEGS.forEach((L, i) => {
        const Lm = T.legLen * (i === 0 ? 0.92 : 1);
        const hip = this.va.set(sx * L.hip[0] * s, L.hip[1] * s, L.hip[2] * s).applyMatrix4(this.pitch);
        const group = (i + (sx > 0 ? 0 : 1)) % 2;
        const ph = cf.phase + group * Math.PI;
        const swing = Math.sin(ph) * 0.07 * s * moving;
        const lift = Math.max(0, Math.cos(ph)) * 0.05 * s * moving + (cf.air ? 0.04 * s : 0);
        // 滑走中も脚を少したたみ、腹を戻すときに走り足にしない。
        const tuck = cf.air ? 0.4 + cf.curl * 0.6 : cf.curl;
        const foot = this.vb.set(sx * L.out * s * Lm * (1 - 0.35 * tuck), lift + tuck * 0.06 * s, L.fwd * s * Lm + swing + tuck * 0.1 * s);
        const rest = crayLegRest(sx, s * Lm);
        const r = this.vc.set(rest[0], rest[1], rest[2]);
        const t = foot.sub(hip);
        const sc = Math.min(1.35, Math.max(0.7, t.length() / r.length()));
        this.q.setFromUnitVectors(r.normalize(), t.normalize());
        B[crayLegBone(sx, i)].compose(hip, this.q, this.vx.set(sc, sc, sc));
      });
    }
    // 腹：2 つの節と尾扇を下へ巻き込む。滑走では伸び、停止中はゆっくり上下にそよぐ。
    const idle = cf.swimming ? 0 : Math.sin(this.t * 1.3) * 0.04, bend = cf.tailBend;
    const L1 = CRAY_ABD.seg1 * s * T.tailLen, L2 = CRAY_ABD.seg2 * s * T.tailLen;
    B[CRAY_BONE.abd1].copy(this.pitch).multiply(this.m1.makeTranslation(CRAY_ABD.base[0] * s, CRAY_ABD.base[1] * s, CRAY_ABD.base[2] * s)).multiply(this.m2.makeRotationX(-(bend * CRAY_ABD.fold1 + idle + 0.05)));
    B[CRAY_BONE.abd2].copy(B[CRAY_BONE.abd1]).multiply(this.m1.makeTranslation(0, -0.005 * s, -L1)).multiply(this.m2.makeRotationX(-(bend * CRAY_ABD.fold2 + idle * 0.8)));
    const fanBend = bend * (1 - CRAY_ABD.fold1 - CRAY_ABD.fold2);
    B[CRAY_BONE.fan].copy(B[CRAY_BONE.abd2]).multiply(this.m1.makeTranslation(0, -0.005 * s, -L2)).multiply(this.m2.makeRotationX(0.05 - fanBend)).multiply(this.m1.makeScale(1 - cf.curl * 0.25, 1, 1));
    // 第 2 触角：ゆっくり揺れる（警戒・威嚇では大きく前へ振る）
    const alert = cf.state === 'alert' || cf.state === 'notice' || cf.state === 'threat' || cf.state === 'lost' ? 1 : 0;
    for (const [sx, bone] of [[1, CRAY_BONE.antL], [-1, CRAY_BONE.antR]] as const) {
      const sw = Math.sin(this.t * (1.4 + alert * 2.2) + sx * 1.3) * (0.12 + alert * 0.25);
      B[bone].copy(this.pitch).multiply(this.m1.makeTranslation(sx * CRAY_ANT[0] * s, CRAY_ANT[1] * s, CRAY_ANT[2] * s))
        .multiply(this.m2.makeRotationY(sx * 0.1 + sw)).multiply(this.m1.makeRotationX(-0.08 + Math.sin(this.t * 0.9 + sx) * 0.05 - alert * 0.12));
    }
  }

  private readonly sh: [number, number, number] = [0, 0, 0];
  private readonly el: [number, number, number] = [0, 0, 0];

  /** 1 本のハサミ：origin から to へ +Z を向けた基底（上は体の上） */
  private claw(cf: Crayfish, k: CrayClaw) {
    const B = this.bones, s = cf.s * CRAY_TUNE.clawSize;
    const arm = k.side === 'L' ? CRAY_BONE.armL : CRAY_BONE.armR, hand = k.side === 'L' ? CRAY_BONE.handL : CRAY_BONE.handR, finger = k.side === 'L' ? CRAY_BONE.fingerL : CRAY_BONE.fingerR;
    const S = cf.shoulderLocal(k, this.sh), E = cf.elbow(k, this.el);
    this.aim(B[arm], S, E);
    this.aim(B[hand], E, k.tip);
    const h = crayFingerHinge(k.sx, s);
    B[finger].copy(B[hand]).multiply(this.m1.makeTranslation(h[0], h[1], h[2])).multiply(this.m2.makeRotationY(k.sx * (0.04 + k.open * 0.75)));
  }

  private aim(out: THREE.Matrix4, from: readonly number[], to: readonly number[]) {
    const z = this.vz.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
    const x = this.vx.crossVectors(UP, z);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
    x.normalize();
    const y = this.vy.crossVectors(z, x);
    out.makeBasis(x, y, z).setPosition(from[0], from[1], from[2]);
    out.premultiply(this.pitch);
  }
}
