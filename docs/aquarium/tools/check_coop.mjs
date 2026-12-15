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
  const host = await browser.newPage({ viewport: { width: 920, height: 600 } });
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
    const field = host.locator('#exchange textarea').last();
    await field.fill('broken');
    await host.locator('#accept').click();
    await host.locator('#accept:enabled').waitFor();
    await field.fill(reply);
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
  await host.goto(base + '?coop=host');
  await ready();
  await paired('adult');
  const start = await position();
  await Promise.all([host.keyboard.down('e'), guest.locator('#left').tap()]);
  await host.waitForFunction(() => window.__aqua.room.member?.sharing?.kind === 'rod', null, { timeout: 7500 });
  await guest.waitForFunction(() => document.querySelector('output').textContent.includes('共同運搬中'));
  assert.equal((await position()).holders, 2);
  await Promise.all([host.keyboard.down('s'), guest.keyboard.down('s')]);
  await host.waitForFunction(z => Math.abs(window.__aqua.room.member.sharing.p[2]-z) > .5, start.rod[2], { timeout: 8000 });
  await Promise.all([host.keyboard.up('s'), guest.keyboard.up('s')]);
  const moved = await position();
  console.log('共同運搬', start.rod, moved.rod, moved.holders);
  assert(moved.shared && moved.holders === 2);
  assert(Math.abs(start.host - moved.host) > .15 && Math.abs(start.guest - moved.guest) > .15);
  await host.keyboard.up('e');
  await host.waitForFunction(() => !window.__aqua.grab.held);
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
  await exit();
  await host.locator('.menu-btn.coop').click();
  await paired('young');
  assert((await position()).radius < start.radius);
  await guest.keyboard.down('w');
  await host.waitForFunction(() => window.__aqua.room.member.crab.speed > .2);
  await exit();
  await guest.keyboard.up('w');
  await host.locator('.menu-btn.coop').click();
  await paired('shore');
  assert.equal(await host.evaluate(() => window.__aqua.room.member.body), 'shore');
  await exit();
  const saved = await host.evaluate(async () => {
    const a = window.__aqua;
    a.save.saver.markImportant();
    await a.save.saver.flush();
    return [a.save.store.stats.writes, a.save.store.stats.failures, (await indexedDB.databases()).map(x => x.name)];
  });
  assert(saved[0] > 0 && !saved[1] && saved[2].includes('ppp-aquarium-coop') && !saved[2].includes('ppp-aquarium'));
  const last = await position();
  await host.reload();
  await ready();
  const restored = await position();
  assert.equal(await host.evaluate(() => window.__aqua.save.loaded.status), 'ok');
  assert(Math.hypot(...last.rod.map((v, k) => v-restored.rod[k])) < .09);
  assert.deepEqual(errors, []);
  console.log('再参加・保存・再開 OK');
} finally {
  await browser?.close();
  await server.close();
}
