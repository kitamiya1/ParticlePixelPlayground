// ローカルの aquarium.html?dev&nosave で、繁殖・遺伝・突然変異と保存を確かめる（2026-12-11）。
// 使い方：開発サーバーの 127.0.0.1 のページで
//   const t = await import('/docs/aquarium/tools/crab_genetics_test.js'); await t.testCrabGenetics();
import { compareBreeding, conceive, GENE_TUNE, TRAITS, trainedOf, WILD_MATE } from '/src/aquarium/AquaGenetics.ts';
import { CRAB_ABILITIES } from '/src/aquarium/AquaCrabBody.ts';
import { decodeSaveFile, encodeSaveFile, SAVE_VERSION, validateSave } from '/src/aquarium/AquaSave.ts';

function check(value, message) { if (!value) throw new Error(message); }
const copy = (data) => JSON.parse(JSON.stringify(data));
const round = (n) => +n.toFixed(3);
/** キーの順を問わない比較（保存の検証は項目を並べ直す） */
const canon = (o) => JSON.stringify(o, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x));

function validated(a, data) {
  const result = validateSave(decodeSaveFile(encodeSaveFile(data)), a.save.ctx);
  check(result.ok, result.error ?? 'セーブの検証');
  return result.data;
}

/** 親の記録：素質・鍛えた値・特徴・体色が違う 2 匹 */
const strong = {
  id: 'p-strong', name: '力持ち', gen: 2, molts: 5, adultSize: 1.6, abilities: { sandBridge: true },
  colors: [0x6b4a32, 0xd8562e, 0x8a6a4a], pattern: { kind: 1, scale: 26, strength: 0.4, seed: 3 },
  development: { aptitude: { armStrengthR: 1.22, gripR: 1.2, dig: 0.85 }, acquired: { armStrengthR: 1.9, gripR: 1.8 }, dimensions: { armThicknessR: 1.4, armLengthR: 1.3 } },
  genes: { parents: [], egg: '', innate: { armThicknessR: 1.05 }, traits: [{ key: 'sandBridge', from: [] }], mutations: [] },
};
const swimmer = {
  id: 'p-swim', name: '泳ぎ手', gen: 3, molts: 3, adultSize: 1.2, abilities: { swimLegs: true },
  colors: [0x3f7f74, 0x7fae8e, 0x5f8f80],
  development: { aptitude: { swim: 1.24, legLength: 1.15, armStrengthR: 0.8 }, acquired: { swim: 1.55, climb: 1.2 }, dimensions: { legLength: 1.2 } },
  genes: { parents: [], egg: '', innate: { size: 0.96 }, traits: [{ key: 'swimLegs', from: [] }], mutations: [] },
};

export async function testCrabGenetics(a = window.__aqua) {
  check(location.search.includes('nosave') && a?.board && a.lineage, '開発用・セーブなしのページ');
  const saved = { ...GENE_TUNE };
  const out = {};
  try {
    // 1. 両親の素質と鍛えた実績が子の素質へ入る。決定的（同じ親・卵 ID・選択で同じ結果）
    const c1 = conceive(strong, swimmer, 'eA', null), c2 = conceive(strong, swimmer, 'eA', null);
    check(JSON.stringify(c1) === JSON.stringify(c2), '産卵の計算は決定的');
    const apt = c1.development.aptitude;
    check(apt.armStrengthR > 1 && apt.swim > 1.05, '両親それぞれの得意な素質を受け継ぐ');
    check(trainedOf(strong, 'armStrengthR') > 0.85 && trainedOf(swimmer, 'armStrengthR') === 0, '鍛えた実績は獲得値から');
    const untrained = conceive({ ...strong, development: { ...strong.development, acquired: {} }, adultSize: 1 }, swimmer, 'eA', null);
    check(c1.development.aptitude.armStrengthR > untrained.development.aptitude.armStrengthR, '親が鍛えた能力の一部が子の素質へ');
    // 獲得した腕の寸法・欠損は写さない（生まれつきの形は ±0.1 の範囲）
    check((c1.development.dimensions.armThicknessR ?? 1) <= 1.1 && (c1.development.dimensions.armLengthR ?? 1) <= 1.1 && !c1.development.acquired.armStrengthR, '獲得した寸法・能力は写さない');
    check(Object.keys(c1.genes.parents).length === 2 && c1.genes.parents.includes('p-strong') && c1.genes.parents.includes('p-swim'), '両親の ID');
    out.child = { armStrengthR: round(apt.armStrengthR), swim: round(apt.swim), untrained: round(untrained.development.aptitude.armStrengthR) };

    // 2. 世代を重ねても素質は上限の手前で止まる（突然変異なし・毎世代最大まで鍛える）
    Object.assign(GENE_TUNE, { mutation: 0, rareMutation: 0 });
    let line = strong;
    for (let g = 0; g < 30; g++) {
      const c = conceive(line, line === strong ? swimmer : { ...line, id: `mate${g}` }, `g${g}`, null);
      const acquired = Object.fromEntries(Object.entries(CRAB_ABILITIES).map(([k, s]) => [k, s.max]));
      line = { ...line, id: `gen${g}`, genes: c.genes, development: { ...c.development, acquired }, adultSize: 1.76 };
    }
    const top = Math.max(...Object.values(line.development.aptitude));
    check(top < 1.25 - 0.05, `世代を重ねても素質は上限 1.25 に届かない（${top.toFixed(3)}）`);
    out.generations30 = round(top);

    // 3. 特殊能力：選んだ特徴は約 70%、相反する特徴（遊泳脚と登攀の鉤爪）は同時に持たない、体に合わない特徴は働かない
    const pick = compareBreeding(strong, swimmer, 'sandBridge', 400);
    check(pick.chosen / pick.chosenTried > 0.6 && pick.chosen / pick.chosenTried < 0.8, `選んだ特徴の遺伝率（${pick.chosen}/${pick.chosenTried}）`);
    const auto = compareBreeding(strong, swimmer, null, 400);
    check((auto.traits.sandBridge ?? 0) < pick.traits.sandBridge, '選ぶと継承しやすい');
    const hooks = { ...swimmer, id: 'p-hook', abilities: { climbHooks: true, swimLegs: false } };
    for (let i = 0; i < 200; i++) {
      const c = conceive(swimmer, hooks, `x${i}`, 'climbHooks');
      check(!(c.abilities.swimLegs && c.abilities.climbHooks), '相反する特徴は同時に持たない');
    }
    const big = { ...swimmer, id: 'p-big', genes: { ...swimmer.genes, innate: { size: 1.1 } } };
    const bigKids = compareBreeding(big, { ...big, id: 'p-big2' }, 'swimLegs', 200);
    check(!bigKids.traits.swimLegs, `体が大きい系統では遊泳脚が働かない（${TRAITS.swimLegs.misfit}）`);
    out.traits = { chosen: round(pick.chosen / pick.chosenTried), sandAuto: auto.traits.sandBridge ?? 0, sandChosen: pick.traits.sandBridge };

    // 4. 突然変異：率 1 で必ず 1 系統、まれな変異で新しい特殊能力
    Object.assign(GENE_TUNE, { mutation: 1, rareMutation: 1 });
    const mut = compareBreeding(WILD_MATE, { ...strong, abilities: {} }, null, 200);
    const kinds = mut.mutations;
    check(kinds.color + kinds.pattern + kinds.shape + kinds.aptitude === 200, '変異率 1 では全員に 1 系統');
    check(kinds.color > 20 && kinds.pattern > 20 && kinds.shape > 20 && kinds.aptitude > 20 && kinds.ability > 50, `体色・模様・形・素質・特殊能力の変異（${JSON.stringify(kinds)}）`);
    out.mutations = kinds;
    Object.assign(GENE_TUNE, saved);

    // 5. 実際の繁殖：操作中の個体 × 操作していない個体。相手が卵を抱え、遺伝情報は産卵時に確定し、保存・読み込みで変わらない
    const b0 = a.captureBody();
    a.growth.juv = 0;
    a.growth.molts = 3;
    a.growth.soft = 0;
    a.growth.applyMul();
    a.lineage.active.breedFrom = a.eat.nutrition.total - 30;
    a.lineage.active.breedCd = 0;
    a.lineage.active.colors = [...strong.colors];
    a.growth.development = { aptitude: { ...strong.development.aptitude }, acquired: { ...strong.development.acquired }, dimensions: {} };
    const h = a.crab.heading, x = a.crab.x + Math.sin(h) * 0.5, z = a.crab.z + Math.cos(h) * 0.5;
    const partnerRec = a.lineage.addFounder(x, a.world.contactSurfaceBelow(x, a.crab.y + 0.6, z) + 0.02, z, h + Math.PI, 0);
    Object.assign(partnerRec.body.growth, { molts: 3, soft: 0, abilities: { swimLegs: true }, development: copy(swimmer.development) });
    partnerRec.body.nutrition.total = 40;
    partnerRec.genes = copy(swimmer.genes);
    a.lineage.spawn(partnerRec);
    const info = { molts: 3, juv: 0, soft: 0, molting: false, total: a.eat.nutrition.total, x: a.crab.x, z: a.crab.z, radius: a.crab.radius };
    const partner = a.lineage.nearPartner(info);
    check(partner && partner.id === partnerRec.id, `そばのカニが繁殖相手になる（${partner?.name}）`);
    check(a.lineage.whyNotBreed(info, false, partner) === null, `条件を満たすカニ同士で繁殖できる（${a.lineage.whyNotBreed(info, false, partner)}）`);
    const egg = a.lineage.breed(info, partner, a.growth.toSave([]), 'swimLegs');
    check(egg && egg.carrier === partnerRec.id && egg.child && egg.parents.length === 2, '相手が遺伝情報を持つ卵を抱える');
    const data = validated(a, a.save.gather());
    check(data.version === SAVE_VERSION && data.lineage.eggs.length === 1, '卵を保存する');
    check(canon(data.lineage.eggs[0].child) === canon(egg.child), '保存した卵の遺伝情報が同じ');
    // 読み込み直し（同じ検証済みのデータを lineage へ）→ 孵化
    a.lineage.restore(data.lineage);
    const reloaded = a.lineage.eggOf(partnerRec.id);
    check(reloaded && canon(reloaded.child) === canon(egg.child), '読み込み直しても遺伝情報は再抽選されない');
    // 卵を抱えたまま相手の殻を欠損させても、子には遺伝しない
    a.lineage.rec(partnerRec.id).body.limbs.lost = ['clawL', 'L1'];
    const child = a.lineage.hatch(reloaded);
    check(child.genes && child.genes.parents.length === 2 && child.life.parentIds.length === 2, '子に両親の ID');
    check(child.body.limbs.lost.length === 0, '親の欠損は遺伝しない');
    check(canon(child.body.growth.development) === canon(egg.child.development), '確定した素質・形で生まれる');
    check(child.gen === Math.max(a.lineage.active.gen, partnerRec.gen) + 1, '世代');
    const childSave = validated(a, a.save.gather()).lineage.crabs.find((c) => c.id === child.id);
    check(childSave && canon(childSave.genes) === canon(child.genes), '子の遺伝の記録を保存する');
    // 6. 親の死亡後も親子関係が残る
    const parentId = partnerRec.id;
    a.lineage.kill(parentId, 'eaten', 10, { size: 1, lost: [], abilities: {} });
    const after = validated(a, a.save.gather());
    check(after.lineage.dead.some((r) => r.id === parentId && r.genes) && after.lineage.crabs.find((c) => c.id === child.id).genes.parents.includes(parentId), '死亡した親の記録と親子関係が残る');
    check(a.lineage.nameOf(parentId) === partnerRec.name, '死亡した親の名前を引ける');

    // 7. 個体記録に両親・特徴・素質・突然変異
    document.querySelector('.menu-btn.status').click();
    const status = document.querySelector('#aqua-status');
    const sel = status.querySelector('select');
    sel.value = child.id;
    sel.dispatchEvent(new Event('change'));
    const text = status.textContent;
    check(status.open && text.includes('遺伝') && text.includes('両親') && text.includes(partnerRec.name) && text.includes('得意な素質') && text.includes('突然変異'), '個体記録に遺伝の欄');
    out.statusSample = [...status.querySelectorAll('.status-profile dl')].map((d) => d.textContent).find((t) => t.includes('両親'))?.slice(0, 300);
    status.querySelector('.status-close').click();

    // 8. 旧セーブ（版 17・繁殖相手の卵）を読める
    const old = copy(a.save.gather());
    old.version = SAVE_VERSION - 1;
    old.lineage.eggs = undefined;
    old.lineage.mate.egg = { t: 12, parent: old.lineage.active, abilities: { sandBridge: true } };
    for (const c of old.lineage.crabs) { delete c.genes; delete c.pattern; }
    const legacy = validated(a, old);
    a.lineage.restore(legacy.lineage);
    const le = a.lineage.eggOf('mate');
    check(le && !le.child && le.abilities.sandBridge, '版 17 の卵を遺伝情報なしの卵として読む');
    const lc = a.lineage.hatch(le);
    check(lc && lc.body.growth.abilities.sandBridge && lc.life.parentIds.length === 1 && !lc.genes, '旧来の卵は従来どおりに孵化（推定で親を補わない）');
    out.ok = true;
    void b0;
    return out;
  } finally {
    Object.assign(GENE_TUNE, saved);
  }
}
