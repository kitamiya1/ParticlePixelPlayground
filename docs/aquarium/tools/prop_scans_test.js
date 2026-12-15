// フィールド制作の配置素材 50 点（StudyScanProps）の検査（2026-12-15）。
// Vite の aquarium.html?trial=household を開き、読み込み後にコンソールで
//   const m = await import('/docs/aquarium/tools/prop_scans_test.js');
//   m.testPropRegistry();              // 1) 登録・寸法・当たり判定（中空の物は中が空いている）
//   m.placeProps(); location.reload(); // 2) 固定を外した試し置きをタブの下書きへ入れて読み直す
//   await m.testPropPhysics();         // 3) 浮く物・沈む物・持ち上げ・鉢の中に入れる
//   m.clearProps(); location.reload(); // 下書きを消す
import { FIELD_TRIAL, FIELD_KEY, FIELD_TEST_KEY, FIELD_REG, baseLayout, saveDraft } from '/src/aquarium/AquaField.ts';
import { FIELD_PROP_DEFS } from '/src/aquarium/AquaFieldProps.ts';
import { scanPropStudies, SCAN_PROPS } from '/src/aquarium/StudyScanProps.ts';
import { studyById } from '/src/aquarium/StudyCatalog.ts';
import { WORLD_PER_MM as mm } from '/src/aquarium/AquaCreatureSize.ts';
import { natureScan } from '/src/aquarium/ScanMesh.ts';

const check = (ok, msg) => { if (!ok) throw new Error(msg); };
/** 中空の物：口の中心の高さ（外接箱に対する比）で当たりの外にいること */
const HOLLOW = { clayPot: 0.6, plasticCrate: 0.55, wickerBasket: 0.7, rubberBoot: 0.85, seedTray: 0.8 };

export function testPropRegistry() {
  const out = {};
  for (const [id, label, group, , length] of scanPropStudies) {
    const key = 'prop:trial-' + id, def = FIELD_PROP_DEFS.find(d => d.id === key);
    check(def && FIELD_REG.get(key)?.catalogOnly, '未登録または自動配置 ' + key);
    check(studyById('home', 'home:' + id)?.group === group, '標本室に無い ' + id);
    const scan = natureScan(id);
    check(scan && scan.pos.length > 0, '形が未読込 ' + id);
    const s = def.shape(k => def.attrs?.find(q => q.key === k)?.def ?? 0);
    const size = s.box.max.map((v, i) => (v - s.box.min[i]) / mm);
    const longest = Math.max(...size);
    check(longest > length * 0.8 && longest < length * 1.35, `${id} の大きさ ${longest.toFixed(0)} / ${length}`);
    const c = s.box.min.map((v, i) => (v + s.box.max[i]) / 2);
    check(s.sd(s.box.max[0] + 0.3, c[1], c[2]) > 0, id + ' の外側');
    check(!s.physics, id + ' は標準で固定');
    // 描いた頂点の 9 割以上が当たりの面から 4% 以内（浮き・めり込みの目安）
    let fit = 0;
    for (let i = 0; i < scan.pos.length; i += 3) if (Math.abs(s.sd(scan.pos[i] * mm, scan.pos[i + 1] * mm, scan.pos[i + 2] * mm)) < length * 0.04 * mm) fit++;
    check(fit / (scan.pos.length / 3) > 0.9, `${id} の当たりが形から離れている ${(fit / (scan.pos.length / 3) * 100).toFixed(0)}%`);
    if (scan.grid && !scan.grid.signed) {
      const h = HOLLOW[id];
      if (h) {
        // 口の中心：その高さより上の頂点の中心（長靴は胴の真上。外接箱の中心ではない）
        const y = s.box.min[1] + (s.box.max[1] - s.box.min[1]) * h;
        let sx = 0, sz = 0, k = 0;
        for (let i = 0; i < scan.pos.length; i += 3) if (scan.pos[i + 1] * mm > y) { sx += scan.pos[i] * mm; sz += scan.pos[i + 2] * mm; k++; }
        const inner = s.sd(sx / k, y, sz / k);
        check(inner > 0.02, id + ' の中に入れない ' + inner.toFixed(3));
      }
    }
    check(!!scan.grid, id + ' の距離の格子が無い');
    out[id] = [label, ...size.map(v => Math.round(v)), scan.idx.length / 3, scan.grid.signed ? 'sdf' : 'shell' + scan.grid.half, +(fit / (scan.pos.length / 3)).toFixed(2)];
  }
  return out;
}

const TRY = ['rubberDuck', 'blockCube', 'fuzan5', 'asariShell', 'clayPot', 'curveWood'];

/** 主水槽のカニの近くに、固定を外した素材を並べる（このタブの下書きだけ） */
export function placeProps(a = window.__aqua) {
  check(FIELD_TRIAL === 'household', 'aquarium.html?trial=household で実行');
  const l = baseLayout(), w = a.world, x0 = a.crab.x, z0 = a.crab.z;
  TRY.forEach((id, k) => {
    const x = x0 + 1 + k * 1.6, z = z0 + 1.2, y = w.groundAt(x, z) + 0.4;
    l.clones.push({ id: `prop:trial-${id}~1`, src: 'prop:trial-' + id, t: [x, y, z], a: { fixed: false } });
  });
  saveDraft(l);
  sessionStorage.setItem(FIELD_TEST_KEY, '1'); // 下書きは試走（テスト）の時だけ読まれる
  return l.clones.map(c => c.id);
}

export function clearProps() { sessionStorage.removeItem(FIELD_KEY); sessionStorage.removeItem(FIELD_TEST_KEY); }

export async function testPropPhysics(a = window.__aqua) {
  const bodies = a.props.fieldBodies, wait = ms => new Promise(r => setTimeout(r, ms));
  const get = id => bodies.get(`prop:trial-${id}~1`);
  for (const id of TRY) check(get(id), '物理の物になっていない ' + id);
  await wait(1500);
  const y0 = Object.fromEntries(TRY.map(id => [id, get(id).p[1]]));
  await wait(3000);
  const water = a.world.bounds.waterY, dy = id => +(get(id).p[1] - y0[id]).toFixed(2);
  // ゴムのアヒル（浮力 / 自重 4）と積み木は浮き上がる。石・貝殻・植木鉢は沈んだまま
  for (const id of ['rubberDuck', 'blockCube']) check(dy(id) > 0.3 || Math.abs(get(id).p[1] - water) < 0.8, id + ' が浮かない');
  for (const id of ['fuzan5', 'asariShell', 'clayPot']) check(dy(id) < 0.05, id + ' が浮いた');
  // 貝殻を鋏の目標で持ち上げる（既存の把持の解き方）
  const body = get('asariShell'), local = [0, 8 * mm, 0], start = body.p[1], target = a.props.toWorld(body, local);
  target[1] += 0.5;
  body.held = true;
  try {
    for (let i = 0; i < 30; i++) a.props.updateMany(1 / 60, a.crab, [{ prop: body, local, a0: target, a1: target, grip: 1 }]);
  } finally { body.held = false; }
  check(body.p[1] > start + 0.12, 'アサリの貝殻の持ち上げ');
  return { lift: +(body.p[1] - start).toFixed(2), rise: Object.fromEntries(TRY.map(id => [id, dy(id)])), water,
    mass: Object.fromEntries(TRY.map(id => [id, SCAN_PROPS[id].mass])) };
}
