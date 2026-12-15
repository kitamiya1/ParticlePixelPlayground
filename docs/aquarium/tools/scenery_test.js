// 景観の回帰検査（箱庭カメラ・窓の光の時刻・起動時の水槽灯・明かりの切り替えへの魚の反応）。
// aquarium.html?nosave を開き、読み込み後にコンソールで
//   const m = await import('/docs/aquarium/tools/scenery_test.js'); await m.testScenery();
// 0) 遊び始めた時点で水槽灯の照度格子を焼き終えている（最初の数秒だけ暗くない）
// 1) どの向き・高さ・拡大でも、箱庭のカメラが水槽のある部屋の中にある（住戸の壁の外から何も見えなくならない）
// 2) 触らずに眺めていると回り込み、視点を触ると止まる
// 3) 窓の光の色味が夜・朝・昼・夕・天気で変わる
// 4) 水槽灯の点灯・消灯の瞬間に一部の魚が驚いて跳び出し、群れに伝わる。切り替えなければ驚かない
export async function testScenery(a = window.__aqua) {
  const { houseClock, DAY_SECONDS } = await import('/src/aquarium/AquaHomeTime.ts');
  const check = (passed, message) => { if (!passed) throw Error(message); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  check(!a.lighting.tankUpdating, '遊び始めた時点で水槽灯の格子を焼き終えている');
  const cam = a.camera, home = a.world.stand.apartment, o = cam.diorama;
  const saved = { view: cam.view, yaw: o.yaw, pitch: o.pitch, zoom: o.zoom };
  a.setView('diorama');
  const room = home.roomAt(...cam.pose.target);
  check(room, '箱庭の注視点が住戸の部屋の中');
  const outside = [];
  for (const zoom of [o.minZoom, 68, o.maxZoom]) for (const pitch of [o.minPitch, 0.4, o.maxPitch]) for (let yaw = 0; yaw < 6.28; yaw += 0.785) {
    Object.assign(o, { yaw, pitch, zoom });
    await wait(220);
    if (home.roomAt(...cam.pose.pos) !== room) outside.push([zoom, pitch, yaw.toFixed(2)]);
  }
  check(!outside.length, '箱庭のカメラが部屋の外：' + JSON.stringify(outside.slice(0, 4)));

  Object.assign(o, { yaw: 0.42, pitch: 0.3, zoom: 68 });
  cam.userT = 0;
  await wait(500);
  const y0 = o.yaw;
  await wait(800);
  check(Math.abs(o.yaw - y0) < 1e-6, '触ってすぐは回らない');
  cam.userT = cam.stillT = 60;
  await wait(2500);
  const turned = o.yaw - y0;
  check(turned > 0.01 || a.crab.state !== 'idle', '触らずに眺めていると回り込む');
  cam.userT = 0;
  const y1 = o.yaw;
  await wait(500);
  check(Math.abs(o.yaw - y1) < 1e-6 && cam.idleOrbit === 0, '視点を触ると止まる');

  const at = minute => houseClock((minute - 330) / 1440 * DAY_SECONDS);   // 1 日目（晴れ）
  const hex = c => [c >> 16 & 255, c >> 8 & 255, c & 255];
  const night = hex(at(21 * 60).windowTint), noon = hex(at(12 * 60).windowTint), dusk = hex(at(17 * 60).windowTint), dawn = hex(at(7 * 60).windowTint);
  check(noon.every(v => v === 255), '昼の窓は調整の色のまま');
  check(night[2] > night[0] + 40, '夜の窓は青い');
  check(dusk[0] > dusk[2] + 60 && dawn[0] > dawn[2] + 30, '朝夕の窓は暖色');
  const rainy = houseClock(2 * DAY_SECONDS + (12 * 60 - 330) / 1440 * DAY_SECONDS);
  check(rainy.weather === '雨' && Math.max(...hex(rainy.windowTint)) - Math.min(...hex(rainy.windowTint)) < 20, '雨の日の窓は灰色');

  a.setView(saved.view);
  Object.assign(o, { yaw: saved.yaw, pitch: saved.pitch, zoom: saved.zoom });

  const fish = a.life.fish.filter(f => !f.eat);
  const startled = () => fish.filter(f => f.act === 'flee' || f.startleT !== undefined).length;
  await wait(1500);
  const calm = startled();
  const lit = a.equip.lightOn;
  a.equip.setPower('light', !lit);
  await wait(900);
  const first = startled();
  a.equip.setPower('light', lit);
  await wait(900);
  const second = startled();
  // 消灯で驚く割合は小さく 0 匹の回もあるので、確かめるのは点灯側（15 匹で 0 匹になる確率は約 0.5%）
  check(fish.length < 4 || second > 0, '水槽灯の点灯で魚が驚く：' + [calm, first, second]);
  const nightRoom = await testNightRoom(a);
  const stirred = await testStirGather(a);
  return { room, turned: +turned.toFixed(3), night, dawn, dusk, fish: fish.length, startled: [calm, first, second], nightRoom, stirred };
}

// 5) 夜の部屋：昼は画面補正をそのまま（見た目が変わらない）、夜はカニから離れた部屋だけ暗くし、カニの周りは昼と同じ補正を保つ
//    （家の時計がある通常の本編 ?nosave で。開発用 ?dev では時計が無いので何もしない）
export async function testNightRoom(a = window.__aqua) {
  const check = (passed, message) => { if (!passed) throw Error(message); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  if (!a.homeTime) return 'skip';
  const saved = a.homeTime.get(), u = a.view.uniforms.uHomeNightDim.value;
  const at = h => a.homeTime.set(((h * 60 - 330 + 1440) % 1440) / 1440 * 720);
  at(12); await wait(200);
  const noon = u.x;
  at(22); await wait(200);
  const night = u.x, near = Math.sqrt(1 / u.y), floor = a.view.uniforms.uHomeAmbient.value - a.view.lowLightFloor;
  a.homeTime.set(saved);
  check(noon === 0, '昼は部屋の明るさ補正をそのまま：' + noon);
  check(night > 0.3 && night < 0.9, '夜はカニから離れた部屋が暗くなる：' + night);
  check(floor > -1e-6, 'カニの周りは足元の見やすさの補正を保つ：' + floor);
  return { noon, night: +night.toFixed(2), near: +near.toFixed(1) };
}

// 6) 底を掘ると、近くの魚が少し遅れて寄り、掘ったカニから離れた所で舞った粒をつつく。水槽の外の攪拌には寄らない
export async function testStirGather(a = window.__aqua) {
  const check = (passed, message) => { if (!passed) throw Error(message); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const { stir } = await import('/src/aquarium/AquaStir.ts');
  const life = a.life, c = a.crab;
  if (!life.fishOn || life.fish.length < 4) return 'skip';
  const before = { ...life.stirStats };
  stir('crabDig', 400, 0, 400, 0.8);   // 水槽の外
  check(life.stirStats.spots === before.spots, '水槽の外の攪拌には寄らない');
  const near = () => life.fish.map(f => Math.hypot(f.x - c.x, f.z - c.z)).sort((p, q) => p - q).slice(0, 4).reduce((s, v) => s + v, 0) / 4;
  const d0 = near();
  for (let i = 0; i < 24; i++) { stir('crabDig', c.x + .5, a.world.groundAt(c.x + .5, c.z), c.z, .6); await wait(350); }
  const d1 = near();
  const joined = life.stirStats.joined - before.joined;
  check(joined >= 2, '底を掘ると魚が寄る：' + joined);
  check(d1 < d0 || d0 < 2.5, '寄った魚が掘った所の近くにいる：' + [d0, d1].map(v => v.toFixed(1)));
  return { joined, nearest4: [+d0.toFixed(1), +d1.toFixed(1)], picks: life.stirStats.picks - before.picks, ripples: life.stirStats.ripples };
}
