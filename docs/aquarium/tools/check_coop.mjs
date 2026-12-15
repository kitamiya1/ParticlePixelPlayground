// Run from the project root with Playwright available through Node's module path.
// Uses fresh, independent browser contexts and host-only ICE. No accounts or live saves.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 5219, hmr: false } });
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: process.env.COOP_BROWSER || 'msedge', headless: true,
    args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const hostContext = await browser.newContext({ viewport: { width: 920, height: 600 } });
  const host = await hostContext.newPage();
  const guest = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  const errors = [];
  for (const page of [host, guest]) page.on('pageerror', e => { errors.push(e.message); });
  const base = server.resolvedUrls.local[0] + 'aquarium.html';
  const ready = () => host.waitForFunction(() => window.__aqua?.room, null, { timeout: 90000 });
  const paired = async body => {
    await host.locator('#invite input').uncheck();
    await host.locator('#issue').click();
    await host.locator('#exchange').waitFor();
    const url = await host.locator('#exchange textarea').first().inputValue();
    await guest.goto(url);
    await guest.waitForFunction(link => document.querySelector('#offer textarea')?.value === link, url);
    await guest.locator('select').selectOption(body);
    await guest.locator('#answer').tap();
    await guest.locator('#answer-box').waitFor();
    const reply = await guest.locator('#answer-box textarea').inputValue();
    console.log('招待・返信の文字数', url.length, reply.length);
    const field = host.locator('#exchange textarea').last();
    await field.fill('broken');
    await host.locator('#accept').click();
    await host.locator('#accept:enabled').waitFor();
    if (body === 'adult') {
      const responsePage = await host.context().newPage();
      await responsePage.goto(reply);
      await host.waitForFunction(expected => document.querySelectorAll('#exchange textarea')[1]?.value === expected, reply, { timeout: 5000 });
      await responsePage.close();
      await host.bringToFront();
    } else await field.fill(reply);
    await host.locator('#accept').click();
    try {
      await guest.waitForFunction(() => {
        const video = document.querySelector('video');
        return video.videoWidth > 0 && video.currentTime > .1;
      });
    } catch (e) {
      console.log('接続状況', await host.locator('.crab-room [role=status]').textContent(),
        await guest.locator('[role=status]').textContent(), errors.slice(0, 2));
      throw e;
    }
    await host.waitForFunction(() => window.__aqua.room.member?.crab.grounded);
    assert.equal(await guest.evaluate(async () => (await indexedDB.databases()).length), 0);
    console.log('映像と接地', body, await guest.evaluate(() => document.querySelector('video').videoWidth));
  };
  const position = () => host.evaluate(() => {
    const a = window.__aqua, p = a.room.member, rod = a.blocks.find(b => b.kind === 'rod');
    return { rod: [...rod.p], holders: rod.holders, host: a.crab.z, guest: p?.crab.z,
      yaw: [a.camera.yaw, p?.camera.yaw], radius: p?.crab.radius, shared: p?.sharing === rod };
  });
  const exit = async () => {
    await guest.locator('#exit').tap();
    await host.waitForFunction(() => !window.__aqua.room.member);
  };
  if (!process.env.COOP_MACHINE_ONLY) {
    await host.goto(base + '?coop=host');
    await ready();
    assert.doesNotMatch(await host.title(), /潮汐書庫/);
    await paired('adult');
    const guarded = await host.evaluate(async () => {
      const { Receiver, stop } = await import('/src/aquarium/coop/Link.ts');
      const rx = new Receiver();
      const pkt = (seq, x) => JSON.stringify({ ...stop(), seq, x, y: 1, right: true, dx: 900 });
      if (rx.accept('x'.repeat(513), 0) || rx.accept(pkt(1, null), 1) || !rx.accept(pkt(2, 50), 2) ||
          rx.accept(pkt(1, -1), 3)) return false;
      const now = rx.read(4), timeout = rx.read(504);
      return Math.hypot(now.x, now.y) <= 1 && now.x > 0 && now.dx === 180 &&
        rx.read(5).dx === 0 && timeout.x === 0 && timeout.right;
    });
    assert(guarded);
    const budget = await host.evaluate(async () => {
      const { Quality } = await import('/src/aquarium/coop/Stream.ts');
      const q = new Quality();
      q.sample(15, 400, true);
      q.sample(15, 400, true);
      const min = q.level;
      for (let i=0;i<10;i++) q.sample(50, 35, false);
      return [min, q.level];
    });
    assert.deepEqual(budget,[0,2]);
    await host.locator('.menu-btn.coop').click();
    const quality = host.locator('#stream-mode select');
    await quality.selectOption('0');
    await guest.waitForFunction(() => document.querySelector('#signal')?.textContent.includes('節約'));
    await quality.selectOption('2');
    await guest.waitForFunction(() => document.querySelector('#signal')?.textContent.includes('高画質'));
    await quality.selectOption('-1');
    await host.locator('.crab-room header button').click();
    await guest.locator('#help').tap();
    await guest.locator('#guide header button').tap();
    const start = await position();
    await Promise.all([host.keyboard.down('e'), guest.locator('#left').tap()]);
    await host.waitForFunction(() => window.__aqua.room.member?.sharing?.kind === 'rod', null, { timeout: 7500 });
    await guest.waitForFunction(() => document.querySelector('output').textContent.includes('共同運搬中'));
    assert.equal((await position()).holders, 2);
    if (process.env.COOP_CAPTURE) {
      await host.screenshot({ path: process.env.COOP_CAPTURE + '/host.png' });
      await guest.screenshot({ path: process.env.COOP_CAPTURE + '/guest.png' });
    }
    await Promise.all([host.keyboard.down('s'), guest.keyboard.down('s')]);
    await host.waitForFunction(initial => {
      const a = window.__aqua, p = a.room.member;
      return Math.abs(p.sharing.p[2]-initial.rod[2]) > .55 && Math.abs(a.crab.z-initial.host) > .22 &&
        Math.abs(p.crab.z-initial.guest) > .22;
    }, start, { timeout: 8000 });
    await Promise.all([host.keyboard.up('s'), guest.keyboard.up('s')]);
    const moved = await position();
    console.log('共同運搬', start.rod, moved.rod, moved.holders);
    assert(moved.shared && moved.holders === 2);
    assert(Math.abs(start.host - moved.host) > .15 && Math.abs(start.guest - moved.guest) > .15);
    await host.keyboard.up('e');
    await host.waitForFunction(() => !window.__aqua.grab.held);
    assert.equal((await position()).holders, 1);
    await guest.locator('#focus').tap();
    await host.waitForFunction(() => window.__aqua.room.member.focus.w > .95);
    assert.equal((await position()).holders, 1);
    await guest.keyboard.down('ArrowUp');
    await guest.keyboard.down('e');
    await host.waitForFunction(() => {
      const p = window.__aqua.room.member;
      return p.focus.L.lift > .03 && Math.hypot(...p.focus.R.v) > .01;
    }, null, { timeout: 4000 });
    await guest.keyboard.up('ArrowUp');
    await guest.keyboard.up('e');
    if (process.env.COOP_CAPTURE) await guest.screenshot({ path: process.env.COOP_CAPTURE+'/focus.png' });
    await guest.locator('#focus').tap();
    await host.waitForFunction(() => !window.__aqua.room.member.focus.on);
    assert.equal((await position()).holders, 1);
    await guest.locator('#left').tap();
    await host.waitForFunction(() => !window.__aqua.room.member.hands[1].held);
    assert.equal((await position()).holders, 0);
    await guest.mouse.move(520, 144);
    await guest.mouse.down();
    await guest.mouse.move(630, 154, { steps: 6 });
    await guest.mouse.up();
    await host.waitForFunction(yaw => Math.abs(window.__aqua.room.member.camera.yaw-yaw) > .2, moved.yaw[1]);
    assert(Math.abs((await position()).yaw[0]-moved.yaw[0]) < .05);
    console.log('片方ずつの解除・個別カメラ OK');
    // Place the second controller on known sand. Its independent camera can otherwise steer onto rock.
    await host.evaluate(() => {
      const a = window.__aqua, c = a.room.member.crab;
      c.teleport(a.world.spawn.x, a.world.spawn.z);
      c.heading = 0;
    });
    await host.waitForFunction(() => window.__aqua.room.member.crab.grounded);
    await guest.keyboard.down('f');
    await host.waitForFunction(() => window.__aqua.room.member.crab.sandStats.gained > 0, null, { timeout: 7500 });
    await guest.keyboard.up('f');
    await guest.keyboard.press('g');
    await guest.keyboard.down('f');
    await host.waitForFunction(() => window.__aqua.room.member.crab.sandStats.spent > 0, null, { timeout: 7500 });
    await guest.keyboard.up('f');
    console.log('参加者による掘削と盛土 OK');
    await exit();
    await host.locator('.menu-btn.coop').click();
    await paired('young');
    const small = await position();
    assert(small.radius < start.radius);
    await host.evaluate(() => {
      const a = window.__aqua, p = a.room.member;
      p.crab.teleport(a.world.spawn.x, a.world.spawn.z);
    });
    await host.waitForFunction(() => window.__aqua.room.member.crab.grounded);
    // Seed a meal and an almost complete growth stage. All feeding and molting use guest input.
    await guest.keyboard.down('e');
    await host.evaluate(() => {
      const a = window.__aqua, p = a.room.member;
      p.eat.nutrition.total = p.growth.nextAt()-.01;
      const hand = p.hands[0], tip = p.rig.pinch;
      a.equip.spawnPellet([...tip]);
      hand.forceHold(a.equip.pellets.at(-1), tip);
    });
    await guest.keyboard.down('j');
    await host.waitForFunction(() => window.__aqua.room.member.eat.nutrition.byKind.pellet > 0, null, { timeout: 8000 });
    await guest.keyboard.up('j');
    await guest.keyboard.up('e');
    await host.waitForFunction(() => !window.__aqua.room.member.hands[0].busy);
    await guest.locator('#molt').tap({timeout:5000});
    await host.waitForFunction(r => window.__aqua.room.member.crab.radius > r, small.radius, {timeout:4000});
    console.log('参加者の食事・脱皮 OK');
    await guest.keyboard.down('w');
    await host.waitForFunction(() => window.__aqua.room.member.crab.speed > .2);
    await exit();
    await guest.keyboard.up('w');
    await host.locator('.menu-btn.coop').click();
    await paired('large');
    assert((await position()).radius > start.radius);
    // Like flex_test.js, drive two known grip points directly for this solver-level check.
    const hose = await host.evaluate(() => {
      const a = window.__aqua, p = a.room.member;
      const tube = a.flex.bodies.get('equip:airTube');
      const hands = [a.grab, p.hands[1]], bodies = [a.crab, p.crab];
      const tips = [-7, -16].map(i => {
        const v = [...tube.pos.at(i)];
        return { anchor: [...v], pinch: v, shoulder: [v[0], v[1]+.14, v[2]+.08], reachErr: 0 };
      });
      const dt = 1/60;
      for (let i=0; i<30; i++) {
        hands.forEach((h,j) => h.pre(dt, true, bodies[j], tips[j]));
        hands.forEach((h,j) => h.post(dt, bodies[j], tips[j], { force:[0,0,0], stretch:0 }));
        a.flex.step(dt, a.crab, [], [p.crab]);
      }
      const paired = hands.every(h => tube.grips.includes(h.held)) && hands[0].held !== hands[1].held;
      hands[0].release();
      const kept = tube.held;
      hands[1].release();
      return [paired, kept, tube.held];
    });
    assert.deepEqual(hose, [true, true, false]);
    console.log('エアチューブ2点把持・個別解放 OK（鋏位置を指定）');
    await exit();
    await host.locator('.menu-btn.coop').click();
    await paired('shore');
    assert.equal(await host.evaluate(() => window.__aqua.room.member.body), 'shore');
    await guest.keyboard.down('y');
    await host.waitForFunction(() => window.__aqua.room.member.crab.footing > 1, null, { timeout: 5000 });
    await guest.keyboard.up('y');
    await host.waitForFunction(() => window.__aqua.room.member.crab.footing === 1, null, { timeout: 5000 });
    await exit();
    for (const body of ['fiddler','soldier']) {
      await host.locator('.menu-btn.coop').click();
      await paired(body);
      if (body === 'soldier') {
        await host.evaluate(() => {
          const a = window.__aqua;
          a.room.member.crab.teleport(a.world.spawn.x + 1.5,a.world.spawn.z + 1.5);
        });
        await host.waitForFunction(() => window.__aqua.room.member.crab.grounded);
      }
      await guest.keyboard.down('y');
      await host.waitForFunction(id => {
        const p = window.__aqua.room.member;
        return id === 'fiddler' ? p.ability.signal > .1 && p.rig.display.power > 0 : p.eat.nutrition.total > 0;
      }, body, { timeout: 5000 });
      await guest.keyboard.up('y');
      if (body === 'soldier') {
        await guest.keyboard.down('b');
        await host.waitForFunction(() => window.__aqua.room.member.ability.depth > .2, null, {timeout: 4500});
        await guest.keyboard.up('b');
      }
      console.log('固有動作', body);
      await exit();
    }
    for (const species of ['swimmer','box','sponge','mosaic','giant']) {
      await host.locator('.menu-btn.coop').click();
      await paired(species);
      assert.equal(await host.evaluate(()=>window.__aqua.room.member.ability.id),species);
      await guest.keyboard.down('y');
      await host.waitForFunction(()=>window.__aqua.room.member.showing);
      await guest.keyboard.up('y');
      await exit();
    }
    const saved = await host.evaluate(async () => {
      const a = window.__aqua;
      a.save.saver.markImportant();
      await a.save.saver.flush();
      return [a.save.store.stats.writes, a.save.store.stats.failures, (await indexedDB.databases()).map(x => x.name)];
    });
    assert(saved[0] > 0 && !saved[1] && saved[2].includes('ppp-aquarium-coop') && !saved[2].includes('ppp-aquarium'));
    const last = await position();
    await host.goto(base);
    await host.getByRole('button',{name:'はじめから',exact:true}).click({timeout:90000});
    await host.locator('.sea-world').first().click();
    await host.getByRole('button',{name:'自由に始める'}).click();
    await ready();
    const solo = await host.evaluate(async () => {
      const a = window.__aqua;
      a.save.saver.markImportant();
      return [a.save.loaded.status, !!a.room, await a.save.saver.flush(), a.save.store.conflict];
    });
    assert.deepEqual(solo.slice(0, 3), ['empty', true, true]);
    assert(!solo[3]);
    console.log('一人用セーブ分離 OK');
    await host.goto(base + '?coop=host');
    await ready();
    const restored = await position();
    assert.equal(await host.evaluate(() => window.__aqua.save.loaded.status), 'ok');
    assert(Math.hypot(...last.rod.map((v, k) => v-restored.rod[k])) < .09);
    assert.deepEqual(errors, []);
    await paired('young');
    assert.equal(await host.evaluate(() => window.__aqua.room.member.growth.juv),1);
    const returned = await host.evaluate(() => {
      const a = window.__aqua, c = a.room.member.crab;
      const record = a.save.loaded.data.player.residents.find(r=>r.body === 'young');
      return [Math.hypot(c.x-record.x,c.z-record.z), a.room.member.eat.nutrition.byKind.pellet];
    });
    assert(returned[0] < .25 && returned[1] > 0);
    assert((await position()).radius > small.radius);
    await exit();
    console.log('再参加・保存・再開 OK');
  }
  await host.goto(base + '?coop=host&trial=machines&home=1');
  await ready();
  await paired('adult');
  const car = () => host.evaluate(() => {
    const a = window.__aqua, m = a.machines, p = a.room.member;
    const deck = m.items.find(o => o.id.startsWith('prop:kit-deck'));
    const cell = m.items.find(o => o.id.startsWith('prop:kit-cell'));
    return { held: a.grab.holding === cell, connected: m.links.get(cell) === deck,
      power: m.power(m.group(deck)).direction, z: deck.p[2], choice: p.prompt?.label, store: a.save.store.kind };
  });
  const initial = await car();
  await host.waitForFunction(() => {
    const { crab: c, camera } = window.__aqua.room.member;
    const [x,y,z] = camera.pose.target;
    return Math.hypot(c.x-x,c.y-y,c.z-z) < 1.2 && c.region === camera.region;
  }, null, { timeout: 4500 });
  console.log('工作机', initial);
  assert.equal(initial.store, 'indexeddb');
  await guest.getByRole('button', { name: '電池が必要' }).waitFor({ timeout: 6000 });
  assert(await guest.locator('#attach').isDisabled());
  assert(!initial.connected);
  await host.keyboard.down('e');
  await host.waitForFunction(() => window.__aqua.grab.holding?.id.startsWith('prop:kit-cell'), null, { timeout: 6000 });
  await host.keyboard.press('u');
  await host.waitForFunction(() => [...window.__aqua.machines.links.keys()].some(p => p.id.startsWith('prop:kit-cell')), null, { timeout: 6000 });
  assert((await car()).held);
  await host.keyboard.up('e');
  await host.waitForFunction(() => !window.__aqua.grab.held);
  console.log('電池固定後', await car());
  await guest.getByRole('button', { name: '正転', exact: true }).waitFor({ timeout: 6000 });
  if (process.env.COOP_CAPTURE) {
    await guest.waitForFunction(() => document.querySelector('video').currentTime > 1.25);
    await guest.screenshot({ path: process.env.COOP_CAPTURE+'/car.png' });
  }
  await guest.getByRole('button', { name: '正転', exact: true }).tap({ timeout: 6000 });
  await host.waitForFunction(() => [...window.__aqua.machines.controls.values()].includes(1), null, { timeout: 6000 });
  await host.waitForFunction(z => window.__aqua.machines.items.find(o => o.id.startsWith('prop:kit-deck')).p[2] < z-.3, initial.z, { timeout: 6000 });
  const driven = await car();
  console.log('ホストの電池固定と参加側の正転', driven);
  assert(driven.connected && driven.power === 1);
  await exit();
  assert(await host.evaluate(() => window.__aqua.save.saver.flush()));
  await host.reload();
  await ready();
  assert(await host.evaluate(() => [...window.__aqua.machines.links.keys()].some(p => p.id.startsWith('prop:kit-cell'))));
  console.log('工作の接合を再読込 OK');
  assert.deepEqual(errors, []);
} catch (e) {
  const host = browser?.contexts()[0]?.pages()[0];
  if (host) console.log('停止位置', await host.evaluate(() => {
    const a = window.__aqua, p = a?.room?.member, c = p?.crab;
    const deck = a?.machines?.items.find(o => o.id.startsWith('prop:kit-deck'));
    return c && [document.activeElement?.tagName, a.input.isDown('KeyE'), a.grab.state, a.blocks.find(b=>b.kind==='rod')?.p, deck?.p, deck && a.machines.power(a.machines.group(deck)).setting, a.grab.held?.name, p.prompt, a.crab.x, a.crab.z, c.x, c.y, c.z, c.state, c.tool, c.sandHeld,
      c.digAim.material, c.digAim.fillWhy, p.hands.map(h => h.state), p.sharing?.id];
  }).catch(() => null));
  throw e;
} finally {
  await browser?.close();
  await server.close();
}
