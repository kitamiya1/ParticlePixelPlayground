// Vite の aquarium.html?dev&nosave を開いて実行する。
// await (await import('/docs/aquarium/tools/crab_growth_test.js')).testCrabGrowth()
import { readCrabDevelopment } from '/src/aquarium/AquaCrabBody.ts';
import { EatSystem, foodNutrition } from '/src/aquarium/AquaEat.ts';
import { growthMultipliers, growthSize } from '/src/aquarium/AquaGrowth.ts';
import { decodeSaveFile, encodeSaveFile, validateSave } from '/src/aquarium/AquaSave.ts';
import { CRAB_BONE } from '/src/aquarium/crabModel.ts';
import { testMeals } from './player_feedback_test.js';

function assert(ok, name) {
  if (!ok) throw new Error(name);
}

const same = (a, b) => Math.abs(a - b) < 1e-6;
const frames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
const button = (root, label) => [...root.querySelectorAll('button')].find(b => b.textContent === label);
const round = n => +n.toFixed(3);

function measureMeal(body) {
  const eat = new EatSystem();
  const food = {
    id: 'fish', kind: 'fish', name: '小魚', size: 1, chewSize: 1, left: 1,
    at: () => [0, 0, 0], begin() {}, setLeft(v) { this.left = v; }, finish() {},
  };
  for (let i = 1; i < 1200; i++) {
    eat.update(1 / 60, true, [{ side: 'R', target: { kind: 'food', food } }], body);
    if (eat.stats.finished) {
      assert(same(eat.nutrition.total, foodNutrition('fish', 1)), '食材の栄養総量');
      return { seconds: round(i / 60), bites: eat.stats.bites };
    }
  }
  throw new Error('完食しなかった');
}

export async function testCrabGrowth(a = window.__aqua) {
  assert(location.search.includes('nosave') && a?.board, '開発用の保存なしページ');
  const compare = testMeals();
  const { crab, rig, grab, grabL, view, lineage, save } = a;
  const first = lineage.activeId;
  const section = document.querySelector('#dev-board section[data-t=growth]');
  a.board.setState('open');
  const tools = document.querySelector('#dev-board select.db-tools');
  tools.value='growth';
  tools.dispatchEvent(new Event('change'));
  const standard = a.captureBody().growth;
  assert(standard.molts === 0 && growthSize(standard) === 1, '標準の体格');
  const savedLegacy = save.gather();
  delete savedLegacy.player.growth.development;
  const legacy = validateSave(savedLegacy, save.ctx);
  assert(legacy.ok && growthSize(legacy.data.player.growth) === 1, '旧セーブの標準補完');

  const radius = crab.radius, right = grab.armReach, left = grabL.armReach;
  const orig = view.crabPose().tri;
  const arm = rig.shape.claws?.L.armLength ?? rig.shape.armLength;
  const armVertex = orig.bone.findIndex(b => b === CRAB_BONE.armL) * 3 + 2;
  const rightVertex = orig.bone.findIndex(b => b === CRAB_BONE.armR) * 3 + 2;

  section.querySelector('summary').click();
  button(section, '小柄・左腕型を試す').click();
  await frames();
  const after = a.captureBody().growth;
  const tuned = view.crabPose().tri;
  assert(same(crab.radius / radius, 0.82), '胴の当たり判定');
  if(orig.skin){
    assert(tuned.pos===orig.pos && tuned.skin.count===rig.bones.length, 'リアルは同一メッシュの関節で成長');
    assert(same(rig.shape.claws.L.armLength/arm, .82*1.28) && same(rig.shape.claws.R.armLength/arm, .82), '実物由来の腕長と左右独立のIK');
  } else {
    assert(same(tuned.pos[armVertex] / orig.pos[armVertex], 0.82 * 1.28), '左腕のSDFメッシュ');
    assert(same(tuned.pos[rightVertex] / orig.pos[rightVertex], 0.82), '右腕は全身倍率だけ変化');
    assert(same(rig.shape.claws.L.armLength / rig.shape.armLength, 1.28), '左腕のIK寸法');
  }
  assert(same(grab.armReach / right, 0.82) && grabL.armReach / left > 1, '左右独立した把持距離');
  assert(crab.bodyGrowth.armL > 1 && crab.bodyGrowth.gripL > 1 && crab.bodyGrowth.armR === 1, '左右独立した発揮値');
  const geometry = { radius: round(crab.radius), reachL: round(grabL.armReach), reachR: round(grab.armReach), armL: round(crab.bodyGrowth.armL) };
  const invalid = readCrabDevelopment({ dimensions: { size: Infinity, armLengthL: 99 }, acquired: { biteSize: -75 } });
  assert(invalid.dimensions.size === undefined && invalid.dimensions.armLengthL === 1.35 && invalid.acquired.biteSize === undefined, '保存値の正規化');
  const inheritedOnly = { ...standard, development: readCrabDevelopment({ aptitude: { armStrengthL: 1.25 } }) };
  assert(growthMultipliers(inheritedOnly, 1).armL === 1, '素質は現在の腕力から独立');

  const other = lineage.addFounder(crab.x + 0.7, crab.y, crab.z, crab.heading, 0);
  assert(a.switchCrab(other.id), '標準個体に切り替え');
  await frames();
  assert(same(crab.radius, radius) && crab.bodyGrowth.armL === 1, '切り替えで補正が漏れない');
  const npc = lineage.npcs.get(first);
  assert(npc.ctrl.shape.claws.L.armLength > npc.ctrl.shape.armLength && npc.ctrl.bodyGrowth.armL > 1, 'NPCにも個体寸法と能力が残る');

  const decoded = validateSave(decodeSaveFile(encodeSaveFile(save.gather())), save.ctx);
  assert(decoded.ok, 'セーブの符号化・復号・検証');
  const inactive = decoded.data.lineage.crabs.find(rec => rec.id === first);
  assert(inactive.body.growth.development.dimensions.armLengthL === 1.28, '非操作個体の寸法を復元');
  assert(a.switchCrab(first), '育成個体に戻る');
  await frames();
  assert(same(crab.radius / radius, 0.82) && a.captureBody().growth.development.acquired.gripL === 1.3, '操作個体への身体と能力の復元');
  await save.store.save(save.gather());
  const current = await save.store.load(save.ctx);
  assert(current.data?.player.growth.development.dimensions.size === 0.82, '操作個体を保存して復元');
  assert(a.captureBody().growth.development.acquired.armStrengthL === after.development.acquired.armStrengthL, '成長値が切替で変化しない');

  const meal = measureMeal({ size: 1 }), faster = measureMeal({ size: 1, chewRate: 1.5 }), larger = measureMeal({ size: 1, biteSize: 1.5 });
  assert(faster.bites === meal.bites && faster.seconds < meal.seconds, '咀嚼速度だけを変更');
  assert(larger.bites < meal.bites && larger.seconds < meal.seconds, '一口量だけを変更');
  return { geometry, meal, faster, larger, standardMeals: Object.keys(compare).filter(key => !key.startsWith('snail') || key === 'snail').length };
}
