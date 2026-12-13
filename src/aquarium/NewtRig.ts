// アカハライモリの承認済み可動モデル（ffish の newt.glb。2026-12-14 の実機レビューで暫定承認）を、本編の歩く・泳ぐ・呼吸・捕食へつなぐ。
//
// glb の皮・骨（97 本）・テクスチャはそのまま使う（モデル固有の骨格を共通骨格へ変換しない。CLAUDE.md「生き物の制作」）。配布の動き
// 「Animation」（12.5 秒の場面）は再生しない：本編の AquaNewt が決める位置・向き・状態と、当たり判定と同じ体のくねり
// （NEWT_CONTACT.bend）・四肢の歩様（NEWT_CONTACT.stride）を、骨の回転として毎フレーム渡す。
// - 背骨・尾の骨の鎖（Bone → … → Bone.005（腰）→ Bone.006 … Bone.017（尾の先））：各骨の位置の体の軸の座標で、くねりの傾きを
//   モデルの上の軸まわりの回転にする（親の回転を引いた差を骨ごとに掛ける）。当たり判定の球と同じ曲がり方になる
// - 四肢（前 Bone.038 / Bone.049、後 Bone.060 / Bone.073 の上腕・大腿）：歩く間は歩様の前後の振り、泳ぐ間は体側へたたむ
//   （イモリは泳ぐとき四肢を体に沿わせ、尾で進む）。挟まれている間は暴れて四肢を振る
// - glb の頭は −X・上は +Y。本編の体は +Z が頭（NEWT_BODY・newtSpheres）なので、Y まわりに 90° 回し、吻端〜尾の先を当たりの球の
//   範囲（z = +0.31 … −0.33）に、足の裏を体の中心の clearance 下に合わせる
// 描画は本編の光（AquariumRenderer の meshFragment。KIT_SHRIMP の頂点シェーダーと KIT_TEX：glb のテクスチャの色）。
// 視野外・遠くの扱いは共通の仕組み（AquaScale の pickLevel）で、遠い個体は骨の姿勢を作る回を間引く。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { NEWT_CONTACT, type Newt } from './AquaNewt';
import type { KitMaterialMaker } from './KitShrimp';

/** 当たりの球の吻端・尾の先（本編の体の座標 z）と、足の裏の高さ（体の中心から） */
const SNOUT_Z = 0.31, TAIL_Z = -0.33, FOOT_Y = -0.066;
/** 背骨・尾の鎖（根元 → 尾の先） */
const SPINE = ['Bone', 'Bone.001', 'Bone.018', 'Bone.002', 'Bone.003', 'Bone.016', 'Bone.004', 'Bone.005', 'Bone.006', 'Bone.007', 'Bone.008', 'Bone.009',
  'Bone.010', 'Bone.011', 'Bone.012', 'Bone.013', 'Bone.014', 'Bone.015', 'Bone.017'];
/** 四肢の付け根（上腕・大腿）と、前肢か */
const LIMBS: readonly (readonly [string, boolean])[] = [['Bone.038', true], ['Bone.049', true], ['Bone.060', false], ['Bone.073', false]];
/** 四肢をたたむ角度（泳ぐ）・歩く振りの倍率（歩様の前後の量 / 肢の長さ） */
const FOLD = 1.05, SWING = 7;

interface Joint {
  bone: THREE.Bone;
  rest: THREE.Quaternion;
  /** モデルの上の軸（骨の静止姿勢の座標） */
  up: THREE.Vector3;
  /** 骨の位置の本編の体の軸の座標（z） */
  z: number;
}
interface Limb extends Joint {
  fore: boolean;
  /** 体の左右（モデルの z の符号：+ = 本編の体の右 x+） */
  side: number;
}
interface Actor {
  root: THREE.Group;
  spine: Joint[];
  limbs: Limb[];
  /** 姿勢を作り直す間引き（遠い個体） */
  skip: number;
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _ax = new THREE.Vector3();

export class NewtRig {
  readonly group = new THREE.Group();
  private readonly actors = new Map<Newt, Actor>();
  private material: THREE.Material | null = null;
  /** 体の大きさを合わせる倍率・置く所（glb の座標 → 本編の体の座標） */
  private readonly k: number;
  private readonly minX: number;
  private readonly minY: number;
  readonly stats = { actors: 0, tris: 0, tex: '' };

  private constructor(private readonly scene: THREE.Group, private readonly body: THREE.SkinnedMesh, bb: THREE.Box3) {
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
    g.scene.updateMatrixWorld(true);
    body.skeleton.update();
    body.computeBoundingBox();
    const bb = body.boundingBox!.clone().applyMatrix4(body.matrixWorld);
    // 同じ glb のメダカ（Result.001。配布の場面の相手）は使わない
    g.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh && o !== body) o.visible = false; });
    return new NewtRig(g.scene, body, bb);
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
    // glb の座標 → 本編の体の座標：吻端（min x）を z = SNOUT_Z、足の裏（min y）を FOOT_Y へ。頭の −X を +Z へ回す
    const turn = new THREE.Group();
    turn.rotation.y = Math.PI / 2;
    turn.scale.setScalar(this.k);
    c.position.set(-this.minX, -this.minY, 0);
    turn.position.set(0, FOOT_Y, SNOUT_Z);
    turn.add(c);
    const root = new THREE.Group();
    root.add(turn);
    root.updateMatrixWorld(true);
    // 静止姿勢の骨（モデルの上の軸を骨の座標で持つ。体の軸の座標は骨の位置から）
    const joint = (name: string): Joint | null => {
      const bone = c.getObjectByName(name) as THREE.Bone | undefined;
      if (!bone) return null;
      const wq = bone.getWorldQuaternion(new THREE.Quaternion());
      const rq = turn.getWorldQuaternion(new THREE.Quaternion());
      // （上の軸は turn の座標 = モデルの +Y。骨の世界の向きから turn の向きを外して骨の座標へ）
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(rq).applyQuaternion(wq.clone().invert());
      const p = bone.getWorldPosition(new THREE.Vector3());
      return { bone, rest: bone.quaternion.clone(), up, z: p.z };
    };
    const spine = SPINE.map(joint).filter((j): j is Joint => !!j);
    const limbs: Limb[] = [];
    for (const [name, fore] of LIMBS) {
      const j = joint(name);
      if (!j) continue;
      // 肢の先（子の子）の位置で左右を決める
      const tip = j.bone.children[0]?.children[0] ?? j.bone.children[0] ?? j.bone;
      const side = Math.sign(tip.getWorldPosition(_v).x - j.bone.getWorldPosition(new THREE.Vector3()).x) || 1;
      limbs.push({ ...j, fore, side });
    }
    this.group.add(root);
    return { root, spine, limbs, skip: 0 };
  }

  /** 1 フレーム：生きている個体の姿勢を骨へ。draw = 描くか（環境で居ない個体は描かない）、far = 遠い（姿勢を作る回を間引く） */
  update(animals: readonly Newt[], draw: (f: Newt) => boolean, far: (f: Newt) => number, roll: (f: Newt) => number) {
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
      // 遠い個体は姿勢を 2・4 回に 1 回（位置・向きは毎回）
      const every = far(f);
      if (every > 1 && (a.skip = (a.skip + 1) % every) !== 0) continue;
      this.pose(f, a);
    }
    this.stats.actors = this.actors.size;
  }

  /** くねり（背骨・尾）と四肢の振り・たたみ */
  private pose(f: Newt, a: Actor) {
    const C = NEWT_CONTACT, dz = 0.004;
    // 体の軸の座標 z での、くねりの傾き（横のずれ / z）：当たり判定と同じ式
    const slope = (z: number) => (C.bend(f, z + dz) - C.bend(f, z - dz)) / (2 * dz);
    let parent = 0;
    for (const j of a.spine) {
      // 尾の向き（−z）へ進むとき、横のずれ（+x）が増える向きへ回す（Y まわりの +角は −z を −x へ回すので、傾きと同じ符号）。
      // 親の骨までに回した分を引く
      const yaw = Math.atan(slope(j.z));
      j.bone.quaternion.copy(j.rest).multiply(_q.setFromAxisAngle(j.up, yaw - parent));
      parent = yaw;
    }
    const swim = Math.max(0, Math.min(1, f.activity));
    const walk = Math.max(0, -f.activity);
    const thrash = f.held ? 1 : 0;
    for (const L of a.limbs) {
      // 歩く：歩様の前後の振り（前肢と後肢、左右で位相が逆）。泳ぐ：尾の側へたたむ。挟まれている：ばたつかせる
      const right = L.side > 0 ? 1 : -1;
      const step = C.stride(f, right, L.fore) * SWING * walk;
      const fold = FOLD * swim * (L.fore ? 0.9 : 1);
      const flail = thrash * 0.6 * Math.sin(f.phase * 2 + (L.fore ? 0 : 1.7) + right);
      // （Y まわりの +角は、体の右 +x の肢先を尾の −z へ回す。左は逆）
      const ang = (fold + step + flail) * L.side;
      L.bone.quaternion.copy(L.rest).multiply(_q.setFromAxisAngle(_ax.copy(L.up), ang));
    }
  }

  /** 描いている個体の数（検証用） */
  get visible(): number {
    let n = 0;
    for (const a of this.actors.values()) if (a.root.visible) n++;
    return n;
  }
}
