// PC の aquarium.html?nosave で実行。淡水の標準配置と LOD の準備完了を待つ。
// await (await import('/docs/aquarium/tools/player_feedback_test.js')).testPlayerFeedback()
import { EatSystem, foodNutrition } from '/src/aquarium/AquaEat.ts';
import { baseCreatureSize } from '/src/aquarium/AquaCreatureSize.ts';
import { addFieldBodies } from '/src/aquarium/AquaFieldBodies.ts';
import { PropSystem } from '/src/aquarium/AquaGrab.ts';
import { SandFlow, sandFillEnv } from '/src/aquarium/AquaSand.ts';
import { ScaleView } from '/src/aquarium/AquaScale.ts';
import { AquariumWorld } from '/src/aquarium/AquariumWorld.ts';
import { CrabController } from '/src/aquarium/CrabController.ts';

const dt = 1 / 60;
const round = v => +v.toFixed(3);
function check(ok, label, details) {
  if (!ok) throw new Error(`${label}: ${JSON.stringify(details)}`);
}

export function testMound() {
  const w = new AquariumWorld();
  const flow = new SandFlow(w, () => {});
  const props = new PropSystem(w, (min, max, moving) => {
    flow.activateBox(min, max, 0.08);
    if (moving) flow.pushBed(moving);
  });
  addFieldBodies(w, props);
  const rock = props.fieldBodies.get('rock:step'), start = [...rock.p];
  const dummy = { x: 0, y: 0, z: 8, radius: 0.24 };
  const x = start[0] + 1.6, z = start[2] + 0.6;
  const y = w.contactSurfaceBelow(x, 3.8, z);
  const env = sandFillEnv(w, false, undefined, flow);
  let peakRise = 0, peakFrame = 0, peakSpeed = 0, fills = 0;
  for (let k = 0; k < 12; k++) {
    w.dig.beginEdit();
    const res = w.dig.place([x, y, z], [0, 1, 0], k * 0.17, (_a, _b, r) => r, [1, 0, 0], 10, env);
    if (res.changed) {
      fills++;
      flow.activateBox(w.dig.editBox.min, w.dig.editBox.max, 0.1);
      w.startMeasureEdit(() => {});
    } else w.dig.endEdit();
    for (let i = 0; i < 10; i++) {
      const before = [...rock.p];
      w.dig.measureStep(Infinity);
      w.dig.snapshot();
      w.dig.commit();
      props.updateMany(dt, dummy, []);
      flow.update(dt);
      peakRise = Math.max(peakRise, rock.p[1] - start[1]);
      peakFrame = Math.max(peakFrame, Math.hypot(...rock.p.map((v, j) => v - before[j])));
      peakSpeed = Math.max(peakSpeed, Math.hypot(...rock.v));
    }
  }
  const result = { fills, peakFrame: round(peakFrame), peakRise: round(peakRise), peakSpeed: round(peakSpeed) };
  check(fills > 3 && peakFrame < 0.04 && peakRise < 0.15, '盛土で岩が跳ねない', result);
  return result;
}

export function testMeals() {
  // 通常の生成範囲。生き物は描画モデル原寸から求める栄養量もそのまま検証する。
  const cases = [
    ['algae', 'algae', undefined, 0.5, 2, 3, 5],
    ['plant', 'plant', undefined, 0.4, 2.5, 3, 9],
    ['shrimp', 'shrimp', 'shrimp', 1, 1, 6, 6],
    ['fish', 'fish', 'fish', 1, 1, 7, 7],
    ['worm', 'worm', 'gokai', (0.72 / 0.87) * 0.85, (1.02 / 0.87) * 1.15, 6, 9],
    ['caddis', 'bug', 'caddis', 1, 1, 5, 5],
    ['mayfly', 'bug', 'mayfly', 1, 1, 5, 5],
    ['snail', 'snail', 'snail', 1, 1, 6, 6],
    ['planaria', 'planaria', 'planaria', 0.8, 1, 4, 5],
    ['pellet', 'pellet', undefined, 0.85, 1.15, 4, 4],
    ['crayfishClaw', 'crayfish', 'crayfish', 0.28, 0.28, 5, 5],
    ['crayfishTail', 'crayfish', 'crayfish', 0.13, 0.13, 4, 4],
    ['crayfish', 'crayfish', 'crayfish', 1, 1, 11, 11],
  ];
  const measure = (kind, species, chewSize, eater = { size: 1 }, editedScale = 1, pause = false) => {
    const eat = new EatSystem();
    const size = species ? chewSize * (baseCreatureSize(species) * editedScale) ** 2 : chewSize;
    let began = 0;
    const food = { id: kind, kind, name: kind, size, chewSize: chewSize * editedScale ** 2, left: 1,
      begin() { began++; }, setLeft(v) { this.left = v; }, finish() {}, at: () => [0, 0, 0] };
    const claws = [{ side: 'R', target: { kind: 'food', food } }];
    let frames = 0;
    while (!eat.stats.finished && frames++ < 1500) {
      const want = !pause || eat.stats.bites !== 1 || eat.stats.resumes > 0 || eat.phase === 'idle';
      eat.update(dt, want, claws, eater);
    }
    check(began === 1 && food.left === 0 && Math.abs(eat.nutrition.total - foodNutrition(kind, size)) < 1e-6, '栄養を保って完食', kind);
    if (pause) check(eat.stats.resumes === 1, '食べかけから再開', kind);
    return { bites: eat.stats.bites, time: round(frames * dt) };
  };
  const result = Object.fromEntries(cases.map(([name, kind, species, small, large, min, max]) => {
    const lo = measure(kind, species, small).bites, hi = measure(kind, species, large).bites;
    check(lo === min && hi === max, '標準の食材の咀嚼数', { name, lo, hi });
    return [name, lo === hi ? lo : [lo, hi]];
  }));
  const adult = measure('snail', 'snail', 1);
  const grown = measure('snail', 'snail', 1, { size: 1.5 });
  const young = measure('snail', 'snail', 1, { size: 0.45 });
  const faster = measure('snail', 'snail', 1, { size: 1, chewRate: 2 });
  const larger = measure('snail', 'snail', 1, undefined, 1.2);
  const resumed = measure('snail', 'snail', 1, undefined, 1, true);
  check(grown.bites < adult.bites && young.bites > adult.bites && larger.bites > adult.bites && faster.bites === adult.bites &&
    faster.time < adult.time && resumed.bites === adult.bites, '体格・咀嚼速度・中断の効果', { adult, grown, young, faster, larger, resumed });
  return { ...result, snailGrown: grown.bites, snailYoung: young.bites, snailLarger: larger.bites };
}

function swim() {
  const w = new AquariumWorld(), c = new CrabController(w);
  const { x, z } = w.spawn;
  const tick = jumpHeld => c.update(dt, { move: { x: 0, y: 0 }, cameraYaw: 0, run: false, jumpHeld });
  c.teleport(x, z, w.waterLevelAt(x, 3, z) - 1.0);
  c.swimStamina = 0.08;
  tick(true);
  check(c.swimming, '残量が 15% 未満でも水中で再遊泳できる', c.swimStamina);
  for (let i = 0; i < 60 && c.swimming; i++) tick(true);
  check(c.swimExhausted && c.swimStamina <= dt * 0.9 && !c.swimming, '使い切ると遊泳を停止する', c.swimStamina);
  const y = c.y;
  let wentDown = false, partial = 0, restart = false;
  for (let i = 0; i < 110 && !restart; i++) {
    const before = c.swimStamina;
    tick(i > 3);
    if (!c.grounded && c.y < y - 0.04 && c.swimStamina > 0.2 && !c.swimming) wentDown = true;
    if (c.swimming) {
      check(before >= 0.98, '満タンまで遊泳を再開しない', before);
      restart = true;
    } else if (c.swimStamina < 1) partial = Math.max(partial, c.swimStamina);
  }
  check(wentDown && restart && partial > 0.9, '水中を沈みながら回復し、満タンで再開', { wentDown, restart, partial });
  return { sankWhileRecovering: wentDown, beforeRestart: round(partial), restart };
}

async function planaria(a) {
  const { fresh, view, world } = a;
  const normal = fresh.planaria.filter(c => fresh.active(c) && !c.debug);
  const distance = c => Math.hypot(c.x - world.spawn.x, c.z - world.spawn.z);
  const nearest = Math.min(...normal.map(distance));
  check(normal.length === 3 && nearest < 2.5, '淡水標準配置が3匹、開始地点近くに1匹', { count: normal.length, nearest });
  const creature = normal.reduce((best, c) => distance(c) < distance(best) ? c : best);
  const mesh = view.fresh.plan;
  let lod;
  const until = performance.now() + 120_000;
  while (!lod && performance.now() < until) {
    lod = view.instLods.find(l => l.base === mesh);
    if (!lod) await new Promise(resolve => setTimeout(resolve, 250));
  }
  check(lod?.lods.length, 'プラナリアの粗い描画用メッシュ', { instanceGroups: view.instLods.length });
  a.freeze = true;
  const scale = new ScaleView(), camera = view.camera.clone();
  const { x, y, z } = creature;
  const levelAt = distance => {
    camera.position.set(x, y + distance * 0.5, z + distance);
    camera.lookAt(x, y, z);
    scale.set(camera, 360);
    view.updateFresh();
    lod.apply(scale);
    return [mesh, ...lod.lods].findIndex(m => {
      for (let i = 0; i < m.count; i++) {
        const j = i * 16, p = m.instanceMatrix.array;
        if (Math.hypot(p[j + 12] - x, p[j + 13] - y, p[j + 14] - z) < 1e-4) return true;
      }
      return false;
    });
  };
  const nearLod = levelAt(0.3), farLod = levelAt(6);
  check(nearLod === 0 && farLod > 0, '近距離と遠距離の両方で描画対象になる', { nearLod, farLod });
  const old = new Set(fresh.planaria);
  creature.alive = false;
  const threat = { x: world.spawn.x, y: 0, z: world.spawn.z, speed: 0, tips: [] };
  for (let i = 0; i < 410 && !fresh.planaria.some(c => !old.has(c)); i++) fresh.update(0.1, threat);
  const spawned = fresh.planaria.find(c => !old.has(c));
  check(spawned && distance(spawned) > fresh.population.distance.planaria &&
    world.contactSolid(spawned.x, spawned.y + 0.12, spawned.z) > 0.07, '生息域とプレイヤーからの距離を満たす面に再出現', spawned);
  return { initial: normal.length, nearest: round(nearest), lod: [nearLod, farLod], respawnDistance: round(distance(spawned)) };
}

export async function testPlayerFeedback(a = window.__aqua) {
  const frozen = a.freeze;
  try {
    return { mound: testMound(), meals: testMeals(), swim: swim(), planaria: await planaria(a) };
  } finally {
    a.freeze = frozen;
  }
}
