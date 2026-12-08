// Vite の aquarium.html?dev=1&nosave で実行。プレイヤーと同じワールド・操作を使う独立のカニ。
export async function testApartment(a = window.__aqua) {
  const { CrabController } = await import('/src/aquarium/CrabController.ts');
  const { METRE, planPoint } = await import('/src/aquarium/ApartmentPlan.ts');
  const c = new CrabController(a.world, a.crab.shape);
  const [x, y, z] = planPoint(5.30, 0, 2.50);
  c.teleport(x, z, a.world.contactSurfaceBelow(x, y + 2, z) + 0.02);
  const routes = {
    'LDKから廊下': [[5.30, 2.95], [4.18, 2.95], [4.18, 4.02]],
    '水槽部屋': [[2.16, 4.02], [2.16, 5.76], [2.16, 4.02]],
    '玄関の段差': [[1.38, 4.12], [0.36, 4.12], [1.38, 4.12]],
    '洗面・浴室': [[3.73, 4.02], [3.73, 5.38], [4.06, 5.38], [4.06, 6.28], [4.06, 5.38], [3.73, 5.38], [3.73, 4.02]],
    'トイレ': [[5.04, 4.02], [5.04, 4.95], [5.04, 4.02]],
    '爬虫類・昆虫室': [[6.23, 4.02], [6.23, 5.69], [6.23, 4.02]],
    '寝室・PC': [[2.82, 4.02], [2.82, 2.83], [3.28, 2.83], [3.28, 1.02], [2.77, 1.02]],
    'ベランダからLDK': [[2.77, -0.49], [7.70, -0.49], [7.70, 1.85]],
  };
  let metres = 0;
  for (const [room, points] of Object.entries(routes)) {
    for (const [px, pz] of points) {
      const [tx, , tz] = planPoint(px, 0, pz);
      const distance = () => Math.hypot(tx - c.x, tz - c.z);
      const start = distance();
      for (let i = 0; i < Math.ceil(start * 26 + 120) && distance() > 0.22; i++) {
        const d = distance();
        c.update(1 / 60, { move: { x: (tx - c.x) / d, y: (c.z - tz) / d }, cameraYaw: 0, run: true, jumpHeld: false });
      }
      if (distance() > 0.22 || !Number.isFinite(c.y) || c.region !== 'room') throw Error(room + ' ' + [px, pz] + ' 残り ' + distance().toFixed(2));
      metres += start / METRE;
    }
  }
  return { routes: Object.keys(routes), metres: +metres.toFixed(1) };
}
