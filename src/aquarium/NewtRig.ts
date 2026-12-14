// アカハライモリの承認済み可動モデル（ffish の newt.glb）を、本編の歩く・泳ぐ・呼吸・捕食・把持へつなぐ。
//
// 2026-12-14 実機レビュー（不合格：体と脚が固まったまま進む・口が開きっぱなし）の原因と直したこと：
// - 主な原因：骨を配布の名前（'Bone.038' など）で場面から探していたが、three の GLTFLoader は節の名前から '.' を除き（'Bone038'）、
//   同じ glb のメダカ（配布の場面の相手。隠している）の骨と重なる名前には '_1' を足す（イモリの首〜尾・頭・上腕は 'Bone_1'・'Bone019_1' …）。
//   前の版で見つかっていたのは 'Bone' 1 本だけで、それは隠したメダカの骨だった。イモリの骨は一度も動いておらず、バインド姿勢のまま
//   滑って見えた。今の版は glb の節の元の名前（parser の対応表）からイモリの皮の骨だけを引く（boneNames）
// - 前の版は glb の静止姿勢（バインド姿勢）から骨を回していた。バインド姿勢は口が開いた形（下顎 Bone.020 が配布の動きの待機姿勢より
//   約 6° 開く）で、四肢は横へ広げた形。下顎は一度も動かさず、四肢は上腕・大腿の 1 本だけを硬く振っていたので、脚の形が変わらず
//   滑るように進み、口は開いたままに見えた
// - 今の版：配布の動き「Animation」（メダカを捕る 12.5 秒の場面）から姿勢を取り出して使う。
//   - 基準の姿勢 = 待機（t = IDLE_T）の全身の骨：口は閉じ、四肢は体の下へ着いた自然な構え
//   - 食いつき = 配布の場面の突き（t = OPEN_T）の頭の骨：頭（Bone.019）が前へ出て、下顎（Bone.020・Bone.086）が開く。
//     待機の姿勢との間を、本編の状態（bite・呼吸の息継ぎ）に合わせて混ぜる
//   - 四肢 = 配布元の骨格制御（3 関節の鎖 上腕 → 前腕 → 手首に、足先の IK 目標 Bone.085 / 092 / 093 / 094 を付けた構成）に合わせ、
//     上腕・前腕の 2 関節の IK で手首を足先の目標へ届ける（膝・肘の曲がる向きは待機の姿勢のまま。手首は体に対する待機の向きを保ち、
//     足の裏が地面に沿う）。足先の目標は本編の歩様：対角の肢（右前と左後ろ・左前と右後ろ）が組で、着いている間は地面に止まり
//     （位相は進んだ距離から。AquaNewt の NEWT_GAIT.strideLen）、浮いている間に前へ振り出す。泳ぐ間は体側へたたみ、挟まれている間は
//     ばたつかせる
//   - 背骨・尾：当たり判定と同じくねり（NEWT_CONTACT.bend。歩く間は C 字の定在波・泳ぐ間は尾へ進む波）を骨の回転に
// glb の皮・骨（97 本）・テクスチャはそのまま使う（モデル固有の骨格を共通骨格へ変換しない。CLAUDE.md「生き物の制作」）。
// glb の頭は −X・上は +Y。本編の体は +Z が頭なので Y まわりに 90° 回し、吻端〜尾の先を当たりの球の範囲（z = +0.31 … −0.33）に、
// 待機の姿勢の足の裏を体の中心の clearance 下に合わせる。描画は本編の光（AquariumRenderer の kitMaterial）。
// 視野外・遠くの扱いは共通の仕組み（AquaScale の simTier）で、遠い個体は骨の姿勢を作る回を間引く。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { NEWT_CONTACT, NEWT_GAIT, type Newt } from './AquaNewt';
import type { KitMaterialMaker } from './KitShrimp';

/** 当たりの球の吻端・尾の先（本編の体の座標 z）と、足の裏の高さ（体の中心から） */
const SNOUT_Z = 0.31, TAIL_Z = -0.33, FOOT_Y = -0.066;
/** 配布の動きの時刻：待機（口を閉じ、四肢を着いた構え）・突き（頭が前へ出て口が開ききる） */
const IDLE_T = 1.0, OPEN_T = 2.79, SWIM_T = 11;
/** 背骨・尾の鎖（首 → 尾の先） */
const SPINE = ['Bone', 'Bone.001', 'Bone.018', 'Bone.002', 'Bone.003', 'Bone.016', 'Bone.004', 'Bone.005', 'Bone.006', 'Bone.007', 'Bone.008', 'Bone.009',
  'Bone.010', 'Bone.011', 'Bone.012', 'Bone.013', 'Bone.014', 'Bone.015', 'Bone.017'];
/** 頭（背骨とは別の鎖の根元）と下顎（Bone.020 → Bone.086 → 先の縁）。突きで動く骨 */
const HEAD = 'Bone.019', JAW = ['Bone.020', 'Bone.086'];
/** 四肢の鎖（上腕・大腿 → 前腕・下腿 → 手首・足首）と、前肢か。配布元の IK 目標は Bone.085 / 092（前）・093 / 094（後ろ） */
const LIMBS: readonly (readonly [string, string, string, boolean])[] = [
  ['Bone.038', 'Bone.039', 'Bone.091', true], ['Bone.049', 'Bone.050', 'Bone.090', true],
  ['Bone.060', 'Bone.061', 'Bone.088', false], ['Bone.073', 'Bone.074', 'Bone.089', false],
];
/**
 * 歩様・姿勢の調整値（体の大きさ 1 あたり）：duty = 着いている割合・lift = 振り出す足の高さ・reach = 足先が前後へ動く量の上限
 * （肢の長さの倍率）・遊泳は配布の SWIM_T の姿勢・flail = 挟まれている間に
 * ばたつかせる量（肢の長さの倍率）・bite = 食いつきの時間（秒）・gulp = 水面の息継ぎで口を開く量（0..1）
 */
export const NEWT_RIG = { duty: 0.60, lift: 0.011, reach: 0.94, flail: 0.32, bite: 0.42, gulp: 0.55 };

interface Joint {
  bone: THREE.Bone;
  /** 待機の姿勢（配布の動き t = IDLE_T）の骨の向き */
  base: THREE.Quaternion;
  /** モデルの上の軸（骨の待機の姿勢の座標） */
  up: THREE.Vector3;
  /** 骨の位置の本編の体の軸の座標（z） */
  z: number;
}
interface Limb {
  a: THREE.Bone;
  b: THREE.Bone;
  c: THREE.Bone;
  fore: boolean;
  /** 体の右（+1）・左（−1） */
  side: number;
  /** 待機の姿勢の手首の位置（体の座標 = root の座標）・肘・膝の位置（曲がる向き）・手首の体に対する向き */
  home: THREE.Vector3;
  knee: THREE.Vector3;
  rotations: { bone: THREE.Bone; idle: THREE.Quaternion; swim: THREE.Quaternion }[];
  swinging: boolean;
  ground: number;
  cRel: THREE.Quaternion;
  /** 上腕・前腕の長さ（体の座標） */
  len: number;
  /**
   * 歩く間の足先（世界）：着いている間は地面に止める所（plant）・浮かせた所（lift。振り出しはここから次の着く所へ）。
   * 体の座標の目標だけで動かすと、向きを変える・くねる・肢の届く量が進む量より短い時に足が地面を滑る
   */
  plant: THREE.Vector3 | null;
  lift: THREE.Vector3;
}
interface Actor {
  root: THREE.Group;
  /** 体の軸の横ずれ（頭の付け根の当たり判定のずれ）を合わせる */
  shift: THREE.Group;
  spine: Joint[];
  head: Joint | null;
  headPos: THREE.Vector3;
  jaw: { bone: THREE.Bone; base: THREE.Quaternion; open: THREE.Quaternion }[];
  headOpen: { q: THREE.Quaternion; p: THREE.Vector3 } | null;
  limbs: Limb[];
  /** 姿勢を作り直す間引き（遠い個体） */
  skip: number;
  /** 食いつきの経過（秒。−1 = していない）・水面の息継ぎの経過・前のフレームの状態 */
  biteT: number;
  gulpT: number;
  last: string;
  swim: number;
  walk: number;
}
/** 待機・突きの骨の局所の向きと位置（名前 → 値。読み込んだ時に配布の動きから取り出す） */
type Pose = Map<string, { q: THREE.Quaternion; p: THREE.Vector3 }>;

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _e = new THREE.Euler();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _u = new THREE.Vector3();

/** 骨 bone の世界の向きを q にする（親の世界の向きを外して局所へ） */
function setWorldQuat(bone: THREE.Object3D, q: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(_q3).invert();
  bone.quaternion.copy(_q3.multiply(q));
  bone.updateMatrixWorld(true);
}

/** 骨 bone を世界で回して、from（世界の向き）を to へ向ける */
function aim(bone: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3) {
  if (from.lengthSq() < 1e-12 || to.lengthSq() < 1e-12) return;
  _q.setFromUnitVectors(from.normalize(), to.normalize());
  bone.getWorldQuaternion(_q2);
  setWorldQuat(bone, _q.multiply(_q2));
}

export class NewtRig {
  readonly group = new THREE.Group();
  private readonly actors = new Map<Newt, Actor>();
  private material: THREE.Material | null = null;
  /** 体の大きさを合わせる倍率・置く所（glb の座標 → 本編の体の座標） */
  private readonly k: number;
  private readonly minX: number;
  private readonly minY: number;
  readonly stats = { actors: 0, tris: 0, tex: '', limb: 0 };

  private constructor(private readonly scene: THREE.Group, private readonly body: THREE.SkinnedMesh, bb: THREE.Box3,
    private readonly idle: Pose, private readonly open: Pose, private readonly swimming: Pose, private readonly boneNames: ReadonlyMap<string, string>) {
    this.k = (SNOUT_Z - TAIL_Z) / (bb.max.x - bb.min.x);
    this.minX = bb.min.x;
    this.minY = bb.min.y;
    this.group.name = 'newt-rig';
    const g = body.geometry;
    this.stats.tris = (g.index ? g.index.count : g.getAttribute('position').count) / 3;
    const img = (body.material as THREE.MeshStandardMaterial).map?.image as { width: number; height: number } | undefined;
    this.stats.tex = img ? `${img.width}×${img.height}` : '';
  }

  /** glb を読む（url = public/creature-kit/ffish/newt.glb） */
  static async load(url: string): Promise<NewtRig> {
    const g = await new GLTFLoader().loadAsync(url);
    const body = g.scene.getObjectByName('Result') as THREE.SkinnedMesh;
    if (!body?.isSkinnedMesh) throw new Error('newt.glb: 皮（Result）が見つからない');
    const clip = g.animations[0];
    // 配布の骨の元の名前 → 読み込んだ後の名前（イモリの皮の骨だけ。メダカの骨と重なる名前は '_1' 付きになっている）
    const boneNames = new Map<string, string>();
    const nodes = (g.parser.json as { nodes?: { name?: string }[] }).nodes ?? [];
    for (const b of body.skeleton.bones) {
      const i = g.parser.associations.get(b)?.nodes;
      const orig = i !== undefined ? nodes[i]?.name : undefined;
      if (orig) boneNames.set(orig, b.name);
    }
    // 配布の動きから、待機・突きの骨の姿勢を取り出す（読み込んだ時に 1 回だけ。毎フレームは再生しない）
    const sample = (t: number): Pose => {
      const mixer = new THREE.AnimationMixer(g.scene);
      if (clip) {
        mixer.clipAction(clip).play();
        mixer.setTime(t);
      }
      const pose: Pose = new Map();
      body.skeleton.bones.forEach((b) => pose.set(b.name, { q: b.quaternion.clone(), p: b.position.clone() }));
      mixer.stopAllAction();
      mixer.uncacheRoot(g.scene);
      return pose;
    };
    const open = sample(OPEN_T), swimming = sample(SWIM_T);
    const idle = sample(IDLE_T);
    // 待機の姿勢で変形した体の箱（足の裏・吻端・尾の先を合わせる）
    for (const b of body.skeleton.bones) {
      const s = idle.get(b.name);
      if (s) { b.quaternion.copy(s.q); b.position.copy(s.p); }
    }
    g.scene.updateMatrixWorld(true);
    body.skeleton.update();
    body.computeBoundingBox();
    const bb = body.boundingBox!.clone().applyMatrix4(body.matrixWorld);
    // 同じ glb のメダカ（Result.001。配布の場面の相手）は使わない
    g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== body) o.visible = false; });
    return new NewtRig(g.scene, body, bb, idle, open, swimming, boneNames);
  }

  /** 本編の光の材質で描く（AquariumRenderer が作る） */
  setMaterial(make: KitMaterialMaker) {
    const map = (this.body.material as THREE.MeshStandardMaterial).map ?? null;
    if (map) {
      map.colorSpace = THREE.NoColorSpace;
      map.needsUpdate = true;
    }
    this.material = make({ defines: { KIT_TEX: '' }, uniforms: { uKitColor: { value: new THREE.Vector4(1, 1, 1, 1) }, uKitMap: { value: map } } });
  }

  private make(): Actor {
    const c = skeletonClone(this.scene) as THREE.Group;
    let skin: THREE.SkinnedMesh | null = null;
    c.traverse((o) => {
      o.frustumCulled = false;
      if ((o as THREE.SkinnedMesh).isSkinnedMesh && o.name === 'Result') skin = o as THREE.SkinnedMesh;
      else if ((o as THREE.Mesh).isMesh) o.visible = false;
    });
    if (skin && this.material) (skin as THREE.SkinnedMesh).material = this.material;
    // 待機の姿勢（配布の動き）にそろえる
    c.traverse((o) => {
      const s = (o as THREE.Bone).isBone ? this.idle.get(o.name) : undefined;
      if (s) { o.quaternion.copy(s.q); o.position.copy(s.p); }
    });
    // glb の座標 → 本編の体の座標：吻端（min x）を z = SNOUT_Z、足の裏（min y）を FOOT_Y へ。頭の −X を +Z へ回す
    const turn = new THREE.Group();
    turn.rotation.y = Math.PI / 2;
    turn.scale.setScalar(this.k);
    c.position.set(-this.minX, -this.minY, 0);
    turn.position.set(0, FOOT_Y, SNOUT_Z);
    turn.add(c);
    const shift = new THREE.Group();
    shift.add(turn);
    const root = new THREE.Group();
    root.add(shift);
    root.updateMatrixWorld(true);
    const rq = turn.getWorldQuaternion(new THREE.Quaternion());
    // 骨は配布の元の名前でイモリの皮の骨から引く（場面の名前で探すと隠したメダカの骨に当たる）
    const own = new Map((skin as THREE.SkinnedMesh | null)?.skeleton.bones.map((b) => [b.name, b] as const) ?? []);
    const find = (orig: string) => own.get(this.boneNames.get(orig) ?? '');
    const pose = (p: Pose, orig: string) => p.get(this.boneNames.get(orig) ?? '');
    const joint = (name: string): Joint | null => {
      const bone = find(name);
      if (!bone) return null;
      const wq = bone.getWorldQuaternion(new THREE.Quaternion());
      // （上の軸は turn の座標 = モデルの +Y。骨の世界の向きから turn の向きを外して骨の座標へ）
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rq).applyQuaternion(wq.invert());
      const p = bone.getWorldPosition(new THREE.Vector3());
      return { bone, base: bone.quaternion.clone(), up, z: p.z };
    };
    const spine = SPINE.map(joint).filter((j): j is Joint => !!j);
    const head = joint(HEAD);
    const jaw = JAW.map((n) => {
      const bone = find(n), o = pose(this.open, n);
      return bone && o ? { bone, base: bone.quaternion.clone(), open: o.q.clone() } : null;
    }).filter((j): j is NonNullable<typeof j> => !!j);
    const ho = pose(this.open, HEAD);
    const limbs: Limb[] = [];
    for (const [an, bn, cn, fore] of LIMBS) {
      const a = find(an), b = find(bn), cc = find(cn);
      if (!a || !b || !cc) continue;
      const pa = a.getWorldPosition(new THREE.Vector3()), pb = b.getWorldPosition(new THREE.Vector3()), pc = cc.getWorldPosition(new THREE.Vector3());
      const side = Math.sign(pc.x - pa.x) || 1;
      // 待機の構えの後肢は伸びきりに近い（付け根から足先まで肢の長さの 0.95 前後）。歩く・くねるとすぐ届かなくなるので、
      // 足先の基準を水平に付け根の方へ寄せ、肢の長さの 0.8 にする（高さ = 足の裏の高さと、水平の向きは待機の構えのまま）
      const len = pa.distanceTo(pb) + pb.distanceTo(pc);
      const rotations:Limb['rotations']=[];
      a.traverse(o=>{
        const idle=this.idle.get(o.name), swim=this.swimming.get(o.name);
        if(idle && swim && (o as THREE.Bone).isBone) rotations.push({bone:o as THREE.Bone,idle:idle.q,swim:swim.q});
      });
      // 骨盤からの向きを保存。目標が肘の上を通っても曲がる側が反転しない。
      pb.sub(pa);
      pb.z=fore?-.034:.022;
      pb.y=.009;
      limbs.push({ a, b, c: cc, fore, side, home: pc, knee: pb, cRel: cc.getWorldQuaternion(new THREE.Quaternion()), len,
        rotations, swinging:false, ground:0, plant: null, lift: new THREE.Vector3() });
    }
    this.stats.limb = limbs.length ? limbs.reduce((s, l) => s + l.len, 0) / limbs.length : 0;
    this.group.add(root);
    return { root, shift, spine, head, headPos: head ? head.bone.position.clone() : new THREE.Vector3(), jaw, headOpen: ho ? { q: ho.q.clone(), p: ho.p.clone() } : null, limbs, skip: 0, biteT: -1, gulpT: -1, last: '', swim:0, walk:0 };
  }

  /**
   * 1 フレーム：生きている個体の姿勢を骨へ。draw = 描くか（環境で居ない個体は描かない）、far = 姿勢を作る間引き（1 = 毎回）、
   * roll = 挟まれている間の体の傾き、dt = 経過（秒。食いつき・息継ぎの口の動き）
   */
  update(animals: readonly Newt[], draw: (f: Newt) => boolean, far: (f: Newt) => number, roll: (f: Newt) => number, dt = 1 / 60) {
    for (const [f, a] of this.actors) if (!animals.includes(f)) {
      this.group.remove(a.root);
      this.actors.delete(f);
    }
    for (const f of animals) {
      let a = this.actors.get(f);
      if (!draw(f)) {
        if (a) a.root.visible = false;
        continue;
      }
      a ??= this.make();
      this.actors.set(f, a);
      a.root.visible = true;
      a.root.position.set(f.x, f.y, f.z);
      _e.set(-f.pitch, f.heading, roll(f), 'YXZ');
      a.root.quaternion.setFromEuler(_e);
      a.root.scale.setScalar(f.size);
      const blend=a.last ? 1-Math.exp(-14*dt) : 1;
      const afloat=!f.held && !f.contact.planted && f.activity>0;
      a.swim+=((afloat?clamp01((f.activity-.05)/.7):0)-a.swim)*blend;
      a.walk+=((f.contact.planted && !f.held?clamp01(-f.activity/.76):0)-a.walk)*blend;
      this.mouth(f, a, dt);
      // 遠い個体は姿勢を 2・4 回に 1 回（位置・向きは毎回）
      const every = far(f);
      if (every > 1 && (a.skip = (a.skip + 1) % every) !== 0) continue;
      this.pose(f, a);
    }
    this.stats.actors = this.actors.size;
  }

  /** 口の動きの経過（食いつき：bite に入った時から・息継ぎ：breathe に入った時から） */
  private mouth(f: Newt, a: Actor, dt: number) {
    if (f.state === 'bite' && a.last !== 'bite') a.biteT = 0;
    else if (a.biteT >= 0) a.biteT += dt;
    if (a.biteT > NEWT_RIG.bite) a.biteT = f.state === 'bite' ? 0 : -1;
    if (f.state === 'breathe' && a.last !== 'breathe') a.gulpT = 0;
    else if (a.gulpT >= 0 && (a.gulpT += dt) > 0.8) a.gulpT = -1;
    a.last = f.state;
  }

  /** くねり（背骨・尾・頭）・口・四肢 */
  private pose(f: Newt, a: Actor) {
    const C = NEWT_CONTACT, dz = 0.004;
    // 体の軸の座標 z での、くねりの傾き（横のずれ / z）：当たり判定と同じ式
    const slope = (z: number) => (C.bend(f, z + dz) - C.bend(f, z - dz)) / (2 * dz);
    // 首の付け根の横のずれ（骨の鎖は首から回すので、首の所を当たり判定に合わせる）
    const neck = a.spine[0];
    a.shift.position.x = neck ? C.bend(f, neck.z) : 0;
    let parent = 0;
    for (const j of a.spine) {
      // 尾の向き（−z）へ進むとき、横のずれ（+x）が増える向きへ回す。親の骨までに回した分を引く
      const yaw = Math.atan(slope(j.z));
      j.bone.quaternion.copy(j.base).multiply(_q.setFromAxisAngle(j.up, yaw - parent));
      parent = yaw;
    }
    // 口：食いつき（配布の突きの姿勢へ：開いて頭が前へ出る → 閉じる）・水面の息継ぎ（少し開いて閉じる）
    const bt = a.biteT >= 0 ? a.biteT / NEWT_RIG.bite : -1;
    const strike = bt < 0 ? 0 : bt < 0.3 ? smooth(bt / 0.3) : bt < 0.55 ? 1 : 1 - smooth((bt - 0.55) / 0.3);
    const lunge = bt < 0 ? 0 : Math.sin(Math.PI * Math.min(1, bt / 0.75));
    const gulp = a.gulpT < 0 ? 0 : NEWT_RIG.gulp * Math.sin(Math.PI * Math.min(1, a.gulpT / 0.45));
    const open = Math.max(strike, gulp);
    for (const j of a.jaw) j.bone.quaternion.copy(j.base).slerp(j.open, open);
    if (a.head) {
      const ho = a.headOpen;
      // 頭は背骨と別の鎖：首のくねりの向きをそのまま足す
      const yaw = neck ? Math.atan(slope(a.head.z)) : 0;
      a.head.bone.quaternion.copy(a.head.base);
      if (ho) a.head.bone.quaternion.slerp(ho.q, lunge);
      a.head.bone.quaternion.premultiply(_q.setFromAxisAngle(_u.copy(a.head.up).applyQuaternion(a.head.base), yaw));
      a.head.bone.position.copy(a.headPos);
      if (ho) a.head.bone.position.lerp(ho.p, lunge);
    }
    // 毎回配布の局所回転から解き直す。前フレームの IK のねじれを累積させない。
    for(const l of a.limbs) for(const j of l.rotations) j.bone.quaternion.copy(j.idle);
    a.shift.position.y=-.005*a.walk;
    a.root.updateMatrixWorld(true);
    this.limbs(f, a);
  }

  /** 四肢：足先の目標（体の座標）へ 2 関節の IK で手首を届ける */
  private limbs(f: Newt, a: Actor) {
    const R = NEWT_RIG, g = NEWT_GAIT;
    const {swim,walk}=a, held=f.held;
    a.root.getWorldQuaternion(_q2);
    const rootQ = _q2.clone();
    for (const L of a.limbs) {
      // 歩様：右前と左後ろ（side × fore が +）が sin(phase) = 1 で前へ出きる（AquaNewt の stride と同じ位相）
      const ph = f.phase + (L.side * (L.fore ? 1 : -1) > 0 ? 0 : Math.PI);
      const u = (((ph - Math.PI / 2) / (2 * Math.PI)) % 1 + 1) % 1;
      // 着いている間に足先が体に対して後ろへ動く量 = 1 周期に進む距離 × 着いている割合（肢の長さで頭打ち）
      const S = Math.min(g.strideLen * R.duty, L.len * R.reach);
      // 着いている間は前（+S/2）から後ろ（−S/2）へ。浮いている間は前へ振り出す（踏み替える歩きでは、目標は次に着く所（前）で、
      // 浮かせた所からの振り出しは下で混ぜる）
      const stepping = walk > 0.35 && !held && swim < 0.3;
      const v = u < R.duty ? 0 : (u - R.duty) / (1 - R.duty);
      const fa = u < R.duty ? S / 2 - S * (u / R.duty) : stepping ? S / 2 : -S / 2 + S * smooth(v);
      _t.copy(L.home);
      // 付け根（肩・腰）は胴のくねりで横へずれる：足先の目標も同じだけ横へ（当たり判定と同じ式）
      _t.x += NEWT_CONTACT.bend(f, L.home.z);
      _t.z += fa * walk;
      if (!stepping && u >= R.duty) _t.y += R.lift * walk * Math.sin(Math.PI * v);
      // 泳ぐ：足先を後ろへ寄せ、体へたたむ（尾で進む）
      // AmphibiousMotion が記録した面までの差から検査の余裕 .005 を除く。
      const index=(L.fore?0:2)+(L.side>0?1:0);
      const height=f.contact.planted&&!held?f.contact.feet[index]-.005:0;
      L.ground+=.55*(Math.max(-.015,Math.min(.019,height))-L.ground);
      _t.y+=L.ground+(L.fore?0:-.002);
      // 挟まれている：前後・上下にばたつかせる
      if (held) {
        const w = f.phase * 1.3 + (L.fore ? 0 : 1.7) + L.side;
        _t.z += L.len * R.flail * Math.sin(w);
        _t.y += L.len * R.flail * 0.6 * Math.max(0, Math.cos(w));
        _t.x += L.side * L.len * 0.25 * Math.abs(Math.sin(w));
      }
      a.root.localToWorld(_t);
      // 歩く間：着いている足は地面（世界）に止め、浮いている間に浮かせた所から次の着く所へ振り出す
      if (stepping && u < R.duty) {
        L.swinging=false;
        if (!L.plant) L.plant = _t.clone();
        // 体から離れすぎた（向きを大きく変えた・押された）ら、足を置き直す
        else if (L.plant.distanceTo(_t) > L.len * f.size * 0.55) L.plant.lerp(_t, 0.35);
        else {
          // 肢が伸びきる手前（付け根から肢の長さの 0.97）まで：それより遠くなる分だけ足を体の方へ寄せる（伸びきった肢で引きずらない）
          L.a.getWorldPosition(_a);
          const over = L.plant.distanceTo(_a) - L.len * f.size * 0.97;
          if (over > 0) L.plant.lerp(_t, Math.min(1, over / Math.max(1e-6, L.plant.distanceTo(_t))));
        }
        _t.copy(L.plant);
      } else if (stepping) {
        // 初回や遠景からの復帰で遊脚から始まっても、世界原点から足が飛んでこないようにする。
        if (!L.swinging || L.lift.distanceTo(_t)>2*L.len*f.size) {
          L.lift.copy(L.plant && L.plant.distanceTo(_t)<2*L.len*f.size?L.plant:_t);
          L.plant=null;
          L.swinging=true;
        }
        _t.lerp(L.lift, 1 - smooth(v));
        a.root.localToWorld(_d.set(0, 0, 0));
        a.root.localToWorld(_u.set(0, R.lift * walk * Math.sin(Math.PI * v), 0)).sub(_d);
        _t.add(_u);
      } else {
        L.plant = null;
        L.swinging=false;
        L.lift.copy(_t);
      }
      // 肘・膝の曲がる向き：待機の姿勢の肘・膝の位置（体の座標 → 世界）
      if(swim<.999 && (walk>.001 || held || Math.abs(L.ground)>.0005)) {
        L.a.getWorldPosition(_a);
        _p.copy(L.knee).applyQuaternion(rootQ).multiplyScalar(f.size).add(_a);
        this.solve(L, _t, _p, rootQ);
        // 指先の向きは配布のまま。特異姿勢でも元の皮を裏返すほど回さない。
        for(const j of L.rotations) {
          if(j.bone!==L.a && j.bone!==L.b && j.bone!==L.c) continue;
          const angle=j.idle.angleTo(j.bone.quaternion);
          const limit=j.bone===L.a?1.05:1.28;
          if(angle>limit) j.bone.quaternion.slerp(j.idle,1-limit/angle);
        }
      }
      if(swim>0) for(const j of L.rotations) j.bone.quaternion.slerp(j.swim,swim);
    }
  }

  /** 2 関節の IK：上腕 a・前腕 b を回して手首 c を t へ。pole = 肘・膝を向ける所。手首は体に対する待機の向き */
  private solve(L: Limb, t: THREE.Vector3, pole: THREE.Vector3, rootQ: THREE.Quaternion) {
    L.a.getWorldPosition(_a);
    L.b.getWorldPosition(_b);
    L.c.getWorldPosition(_c);
    const l1 = _a.distanceTo(_b), l2 = _b.distanceTo(_c);
    _d.subVectors(t, _a);
    let d = _d.length();
    if (d < 1e-6 || l1 < 1e-6 || l2 < 1e-6) return;
    _d.divideScalar(d);
    d = Math.min(Math.max(d, Math.abs(l1 - l2) * 1.05 + 1e-5), (l1 + l2) * 0.995);
    // 曲がる向き：肘・膝の目標から、付け根 → 足先の線に垂直な成分
    _u.subVectors(pole, _a);
    _u.addScaledVector(_d, -_u.dot(_d));
    if (_u.lengthSq() < 1e-12) _u.subVectors(_b, _a).addScaledVector(_d, -_b.clone().sub(_a).dot(_d));
    _u.normalize();
    const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    // 肘・膝の位置 → 上腕を向ける
    _p.copy(_a).addScaledVector(_d, x).addScaledVector(_u, h);
    aim(L.a, _b.clone().sub(_a), _p.clone().sub(_a));
    // 前腕を足先へ
    L.b.getWorldPosition(_b);
    L.c.getWorldPosition(_c);
    _t.copy(_a).addScaledVector(_d, d);
    aim(L.b, _c.clone().sub(_b), _t.clone().sub(_b));
    // 手首：体に対する待機の向き（足の裏が体の下の面に沿う）
    setWorldQuat(L.c, _q.copy(rootQ).multiply(L.cRel));
  }

  /** 描いている個体の数（検証用） */
  get visible(): number {
    let n = 0;
    for (const a of this.actors.values()) if (a.root.visible) n++;
    return n;
  }
}

function clamp01(v: number) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
function smooth(v: number) {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
}
