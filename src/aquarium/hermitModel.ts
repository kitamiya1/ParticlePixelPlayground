// ホンヤドカリの体の部位（甲長 1。+Z が前）。2026-12-16
// 色と比率は図鑑の標本ページ（StudyLife.hermit、Wikipedia「ホンヤドカリ」の写真）に合わせた：
// 緑がかった褐色の頭胸甲、橙の長い第 2 触角、黒い眼と淡い眼柄、右が大きい鋏（粒の多い緑褐色・指先は淡色）、歩脚の先は淡色で黒い輪。
// 部位ごとに別の形（関節の付け根が原点、+Z へ伸びる）にして、AquariumRenderer がインスタンスで関節を動かす。
// 腹は殻の中（住み替えの途中と殻の無い時だけ描く）。
import { buildCrabMesh } from './AquariumBuild';
import { StudyParts } from './StudyParts';

const SHIELD = 0x657353, SOFT = 0x7a7f58, EYE = 0x172623, STALK = 0xbda55c, ANT = 0xed9137;
const CLAW = 0x8f8f5a, TIP = 0xf3dfbd, LEG = 0x6a6e4b, RING = 0x393c35, LEGTIP = 0xe3c591, BELLY = 0xcdbf93;

export type HermitPart = 'body' | 'abd' | 'arm' | 'claw' | 'legA' | 'legB';

export function buildHermitParts() {
  const body = new StudyParts();
  body.oval([0, .06, .2], [.34, .18, .42], SHIELD);
  body.oval([0, .02, -.12], [.36, .2, .28], SOFT);
  body.rod([0, .1, .5], [0, .12, .66], .05, .02, SHIELD);
  for (const s of [-1, 1]) {
    body.rod([s * .1, .12, .55], [s * .17, .3, .74], .05, .045, STALK);
    body.oval([s * .17, .32, .76], [.07, .075, .07], EYE);
    body.rod([s * .07, .08, .6], [s * .42, .36, 1.45], .025, .012, ANT);
    body.rod([s * .04, .14, .62], [s * .1, .3, .9], .02, .012, STALK);
  }
  const abd = new StudyParts();
  // 柔らかい腹：右巻きの殻に合わせて右へねじれる（殻の軸をつかむ尾肢つき）
  abd.oval([.05, .05, -.5], [.27, .25, .45], BELLY);
  abd.oval([.14, .12, -.95], [.18, .17, .25], BELLY);
  abd.oval([.2, .16, -1.18], [.09, .08, .09], SOFT);
  const arm = new StudyParts();
  arm.rod([0, 0, 0], [0, 0, .55], .12, .11, CLAW);
  const claw = new StudyParts();
  claw.oval([0, 0, .28], [.19, .16, .32], (_x, y) => y > .1 ? 0xa1a06a : CLAW);
  claw.rod([.03, -.05, .5], [.02, -.04, .86], .08, .025, (_x, _y, z) => z > .72 ? TIP : CLAW);
  claw.rod([.05, .07, .48], [.03, .03, .86], .07, .025, (_x, _y, z) => z > .72 ? TIP : CLAW);
  const legA = new StudyParts();
  legA.rod([0, 0, 0], [0, 0, .75], .07, .06, LEG);
  const legB = new StudyParts();
  legB.rod([0, 0, 0], [0, 0, .85], .06, .015, (_x, _y, z) => z > .62 ? LEGTIP : z > .46 ? RING : LEG);
  return {
    body: buildCrabMesh(body.parts), abd: buildCrabMesh(abd.parts), arm: buildCrabMesh(arm.parts),
    claw: buildCrabMesh(claw.parts), legA: buildCrabMesh(legA.parts), legB: buildCrabMesh(legB.parts),
  } satisfies Record<HermitPart, ReturnType<typeof buildCrabMesh>>;
}

/** 関節の付け根（胴の座標・甲長 1）。歩脚は左右 2 対（第 2・第 3 胸脚。第 4・5 胸脚は殻の中で殻を支える） */
export const HERMIT_JOINTS = {
  arm: [[.22, -.02, .5], [-.22, -.02, .5]] as const, // 右（大）・左（小）
  legs: [[.3, -.06, .32], [.33, -.08, .08]] as const,
};
/** 右の鋏の大きさ（左は CLAW_L） */
export const CLAW_R = 1, CLAW_L = .62;
