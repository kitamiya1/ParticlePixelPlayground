// ローカルの aquarium.html?dev&nosave で、テスト用の生活履歴から通常の脱皮を実行する。
import { comparisonLife } from '/src/aquarium/AquaMoltDevelopmentUi.ts';
import { FOOD_MATERIALS, MOLT_DEVELOPMENT, moltNutrition, planMolt } from '/src/aquarium/AquaMoltDevelopment.ts';
import { growthSize } from '/src/aquarium/AquaGrowth.ts';
import { decodeSaveFile, encodeSaveFile, SAVE_VERSION, SaveStore, validateSave } from '/src/aquarium/AquaSave.ts';

function check(value, message) { if (!value) throw new Error(message); }
const equal = (a, b) => Math.abs(a - b) < 1e-8;
const copy = (data) => JSON.parse(JSON.stringify(data));
const round = n => +n.toFixed(3);
const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
async function until(predicate) {
  for (let i = 0; i < 120; i++) {
    if (predicate()) return;
    await frame();
  }
  check(predicate(), '脱皮演出の待機');
}

function validated(a, data) {
  const result = validateSave(decodeSaveFile(encodeSaveFile(data)), a.save.ctx);
  check(result.ok, result.error ?? 'セーブの検証');
  return result.data;
}

const active = data => data.lineage.crabs.find(r => r.id === data.lineage.active);

export async function testCrabMolt(a = window.__aqua) {
  check(location.search.includes('nosave') && a?.board && a.growth.molts === 0, '新規の開発用セーブなしページ');
  const body = a.captureBody().growth;
  const initialRadius = a.crab.radius, count = a.rig.bones.length;
  const id = a.lineage.activeId;
  const [dig, carry, move, eat, compact] = Array.from({ length: 5 }, (_, i) => planMolt(id, body, comparisonLife(i)));
  check(dig.development.acquired.dig > 1 && dig.development.dimensions.armThicknessL > 1 && !dig.development.dimensions.armThicknessR, '左で掘る個体');
  check(carry.development.acquired.armStrengthR > 1 && carry.development.dimensions.armLengthR > 1 && !carry.development.acquired.armStrengthL, '右で運ぶ個体');
  check(move.development.acquired.swim > 1 && move.development.acquired.climb > 1 && move.development.dimensions.legLength > 1, '移動型');
  check(eat.development.acquired.chewRate > 1 && eat.development.acquired.biteSize > 1, '摂食型');
  check(compact.adultSize < eat.adultSize && compact.development.acquired.chewRate > 1, '小柄でも摂食が発達');
  check(FOOD_MATERIALS.snail[2] < FOOD_MATERIALS.shrimp[2], 'カワニナは殻の無機質を計上しない');
  const capped = { ...body, molts: 5, adultSize: MOLT_DEVELOPMENT.adultLimit };
  const extra = planMolt(id, capped, comparisonLife(0));
  check(extra.changed && equal(extra.adultSize, capped.adultSize) && extra.development.acquired.dig > 1, '全身体格が上限でも局所が発達');
  const history = comparisonLife(0);
  check(JSON.stringify(planMolt(id, body, history)) === JSON.stringify(planMolt(id, body, copy(history))), '生活履歴の再計算は決定的');
  const withoutRegen = planMolt(id, body, history);
  const withRegen = planMolt(id, body, history, 30);
  check(withoutRegen.development.acquired.dig > withRegen.development.acquired.dig, '再生材料と発達を別会計にする');

  // 実際の成長・保存経路には、同じ測定済み生活履歴を入力する。
  Object.assign(a.lineage.active.life, history);
  a.eat.nutrition.total = moltNutrition(history);
  const recordButton = document.querySelector('.menu-btn.status');
  recordButton.click();
  const status = document.querySelector('#aqua-status');
  check(status.open && status.textContent.includes('次の脱皮の傾向') && status.textContent.includes('砂を掘った'), '通常の個体記録に予告と理由');
  status.querySelector('.status-close').click();

  a.startMolt();
  check(a.molt.t >= 0, '通常の脱皮を開始');
  const before = validated(a, a.save.gather());
  check(before.player.growth.molts === 0 && before.player.growth.sheds.length === 0 && active(before).life.molts === 0, '殻が外れる前の保存は脱皮前');
  check(moltNutrition(active(before).life) === 40, '脱皮前に材料を保持');

  a.molt.t = 0.16;
  await until(() => !!a.molt.shed);
  const during = validated(a, a.save.gather());
  const shed = during.player.growth.sheds[0];
  check(during.player.growth.molts === 1 && during.player.growth.soft > 0 && active(during).life.molts === 1, '殻が外れた時点で確定');
  check(moltNutrition(active(during).life) === 0 && shed?.pose?.bones.length === count, '材料を締め、殻の姿勢を保存');
  if (count > 25) {
    check(shed.pose.skin === a.uiPrefs.prefs.crabSkin, '脱皮時の色型を保存');
    const invalid = copy(during);
    invalid.player.growth.sheds[0].pose.bones.pop();
    check(!validated(a, invalid).player.growth.sheds[0].pose, '不正な姿勢だけを除外');
  }
  const change = active(during).life.growthChanges[0];
  check(change.reasons.some(r => r.includes('砂を掘った')) && change.after.effective.dig > change.before.effective.dig, '脱皮差分と理由を保存');
  check(!shed.pose.dimensions.armThicknessL && during.player.growth.development.dimensions.armThicknessL > 1, '抜け殻は脱皮前の形');
  a.molt.t = 1;
  await until(() => a.molt.t < 0);
  check(a.growth.molts === 1 && a.lineage.active.life.molts === 1 && equal(a.crab.radius / initialRadius, growthSize(a.growth) * (1 + ((a.growth.development.dimensions.shellThickness ?? 1) - 1) * .25)), '完了時の二重適用なし、当たり判定も追従');
  a.startMolt();
  check(a.molt.t < 0, '続けて同じ栄養を使えない');
  recordButton.click();
  check(status.querySelectorAll('.status-molt canvas').length === 2 && status.textContent.includes('左腕の太さ'), '脱皮後の前後比較');
  status.querySelector('.status-close').click();

  a.growth.soft = 0;
  a.growth.molts = 5;
  a.growth.adultSize = MOLT_DEVELOPMENT.adultLimit;
  a.lineage.active.life.sinceMolt = comparisonLife(0).sinceMolt;
  a.startMolt();
  check(a.molt.t >= 0, '通常操作で体格上限後の脱皮を開始');
  a.molt.t = 1;
  await until(() => a.molt.t < 0);
  const atLimit = active(validated(a, a.save.gather())).life.growthChanges[1];
  check(equal(atLimit.before.size, atLimit.after.size) && atLimit.after.effective.dig > atLimit.before.effective.dig, '体格上限後も発達を確定');

  const old = copy(before);
  old.version = SAVE_VERSION - 1;
  delete old.player.growth.adultSize;
  delete active(old).life.growthChanges;
  check(validated(a, old).player.growth.adultSize === undefined, '旧セーブの段階倍率を維持');
  return { during, result: {
    profiles: [dig, carry, move, eat, compact].map(p => round(p.adultSize)),
    leftArm: round(change.after.effective.armL), rightArm: round(change.after.effective.armR),
    dig: round(change.after.effective.dig), shedBones: shed.pose.bones.length,
  } };
}

export async function saveMoltForReload(a, data) {
  check(location.hostname === '127.0.0.1' && location.search.includes('nosave'), 'ローカルの検証ポートのみ');
  const store = await SaveStore.open();
  // 同じポートの通常ページが実際に読み込む形式で保存する。
  await store.load(a.save.ctx);
  check(await store.save(data), '読み込み用の途中セーブを書き込む');
}

export async function testMoltReload(a = window.__aqua) {
  check(a.save.loaded.data?.player.growth.molts === 1 && a.molt.t < 0, '演出途中のセーブから成長確定済みで再開');
  const restored = validated(a, a.save.gather());
  const molt = active(restored).life.growthChanges[0];
  check(molt.number === 1 && active(restored).life.molts === 1 && equal(molt.after.size, growthSize(a.growth)), '結果を再抽選しない');
  const savedPose = a.save.loaded.data.player.growth.sheds[0].pose;
  const restoredPose = restored.player.growth.sheds[0].pose;
  check(restoredPose.bones.length === (savedPose.skin ? 87 : 25) && restoredPose.skin === savedPose.skin, '抜け殻を実際に復元');
  a.killActive('eaten');
  const death = validated(a, a.save.gather());
  const corpse = death.lineage.corpses[0];
  check(death.lineage.dead[0]?.appearance?.model === a.uiPrefs.prefs.crabSkin, '死亡記録のモデルと色型');
  check(corpse?.remnant?.bones.length === a.rig.bones.length && corpse.remnant.dimensions.armThicknessL > 1, '死亡時の姿勢と成長形状を保存');
  check(death.lineage.dead[0].life.growthChanges[0].number === 1, '死亡記録に脱皮を引き継ぐ');
  return { death, corpseLeft: round(corpse.remnant.dimensions.armThicknessL) };
}
