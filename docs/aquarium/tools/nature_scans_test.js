// 実物スキャンの自然物（StudyNature）と景色の小石の検査（2026-12-15）。
// Vite の aquarium.html?trial=household を開き（nosave では試し置きの下書きを使わない）、読み込み後にコンソールで
//   const m = await import('/docs/aquarium/tools/nature_scans_test.js');
//   m.testNatureRegistry();            // 1) 登録・寸法・当たり判定
//   m.placeNature(); location.reload(); // 2) 固定を外した試し置きをタブの下書きへ入れて読み直す
//   await m.testNaturePhysics();       // 3) 石は沈み、木は浮く。小石を鋏の目標で持ち上げられる
//   m.clearNature(); location.reload(); // 下書きを消す
import { FIELD, FIELD_TRIAL, FIELD_KEY, FIELD_REG, baseLayout, saveDraft } from '/src/aquarium/AquaField.ts';
import { FIELD_PROP_DEFS } from '/src/aquarium/AquaFieldProps.ts';
import { natureStudies, NATURE_PHYSICS } from '/src/aquarium/StudyNature.ts';
import { WORLD_PER_MM as mm } from '/src/aquarium/AquaCreatureSize.ts';
import { natureScan } from '/src/aquarium/ScanMesh.ts';

const check = (ok, msg) => { if (!ok) throw new Error(msg); };
const ids = natureStudies.map(r => r[0]);

export function testNatureRegistry() {
  const out = {};
  for (const [id, , , , length] of natureStudies) {
    const key = 'prop:trial-' + id, def = FIELD_PROP_DEFS.find(d => d.id === key);
    check(def && FIELD_REG.get(key)?.catalogOnly, '未登録または自動配置 ' + key);
    const s = def.shape(k => def.attrs?.find(q => q.key === k)?.def ?? 0);
    const size = s.box.max.map((v, i) => (v - s.box.min[i]) / mm);
    // 外接箱は当たりの楕円体の和。最長辺が標本の長さの 0.85〜1.25 倍
    const longest = Math.max(...size);
    check(longest > length * 0.85 && longest < length * 1.25, `${id} の大きさ ${longest.toFixed(0)} / ${length}`);
    // 当たりの楕円体の中心はすべて中（未配置の原型は原点が底面の中央）、外接箱の外は外
    const c = s.box.min.map((v, i) => (v + s.box.max[i]) / 2), ell = natureScan(id).ell;
    check(ell.length > 3 && ell.every(e => s.sd(e[0] * mm, e[1] * mm, e[2] * mm) < 0), id + ' の当たり判定が空');
    check(s.sd(s.box.max[0] + 0.3, c[1], c[2]) > 0, id + ' の外側');
    check(!!s.physics === false, id + ' は標準で固定');
    out[id] = size.map(v => Math.round(v));
  }
  return out;
}

/** 主水槽のカニの近くに、固定を外した自然物を並べる（このタブの下書きだけ） */
export function placeNature(a = window.__aqua) {
  check(FIELD_TRIAL === 'household', 'aquarium.html?trial=household で実行');
  const l = baseLayout(), w = a.world, x0 = a.crab.x, z0 = a.crab.z;
  ['quartzPebble', 'riverPebble', 'dryTwig', 'barkChip', 'flatStone'].forEach((id, k) => {
    const x = x0 + 0.9 + k * 0.7, z = z0 + 0.6, y = w.groundAt(x, z) + (id === 'dryTwig' || id === 'barkChip' ? 0.6 : 0.05);
    const cid = `prop:trial-${id}~1`;
    l.clones.push({ id: cid, src: 'prop:trial-' + id, t: [x, y, z], a: { fixed: false } });
  });
  saveDraft(l);
  return l.clones.map(c => c.id);
}

export function clearNature() { sessionStorage.removeItem(FIELD_KEY); }

export async function testNaturePhysics(a = window.__aqua) {
  const bodies = a.props.fieldBodies, wait = ms => new Promise(r => setTimeout(r, ms));
  const get = id => bodies.get(`prop:trial-${id}~1`);
  for (const id of ['quartzPebble', 'riverPebble', 'dryTwig', 'barkChip', 'flatStone']) check(get(id), '物理の物になっていない ' + id);
  // 置いた直後の押し戻しが収まってから比べる
  await wait(1500);
  const y0 = Object.fromEntries(['quartzPebble', 'dryTwig'].map(id => [id, get(id).p[1]]));
  await wait(2500);
  const water = a.world.bounds.waterY;
  check(get('quartzPebble').p[1] <= y0.quartzPebble + 0.05, '小石が浮いた');
  // 枯れ枝は乾いた木（浮力 / 自重 1.6）：浮き上がる、または水面に浮いている（上下に揺れるので水面の近くなら可）
  const twig = get('dryTwig').p[1];
  check(twig > y0.dryTwig + 0.3 || Math.abs(twig - water) < 0.7, '枯れ枝が浮かない');
  // 小石を鋏の目標で持ち上げる（既存の把持の解き方。入力・照準は対象外）
  const body = get('quartzPebble'), local = [0, 10 * mm, 0], start = body.p[1], target = a.props.toWorld(body, local);
  target[1] += 0.6;
  body.held = true;
  try {
    for (let i = 0; i < 30; i++) a.props.updateMany(1 / 60, a.crab, [{ prop: body, local, a0: target, a1: target, grip: 1 }]);
  } finally { body.held = false; }
  check(body.p[1] > start + 0.15, '白い小石の持ち上げ');
  return { lift: +(body.p[1] - start).toFixed(2), twig: +(get('dryTwig').p[1] - y0.dryTwig).toFixed(2), water, ids, mass: NATURE_PHYSICS.quartzPebble.mass, layout: FIELD.layout.clones.length };
}
