// テナガエビ・ホンヤドカリの回帰試験（2026-12-16。docs/aquarium/creature-shrimp-hermit/report.md）
// aquarium.html?trial=lab&nosave&dev=1 で await (await import('/docs/aquarium/tools/shrimp_hermit_test.js')).testShrimpHermit()
// 試験の個体は検証用（debug：保存しない）で出し、最後に消す。カニの鋏は本物の入力（a.hold）で挟む
export async function testShrimpHermit(A = window.__aqua) {
  const { TenagaGrip } = await import('/src/aquarium/AquaTenaga.ts');
  const { shellFit } = await import('/src/aquarium/AquaHermit.ts');
  const check = (ok, name) => { if (!ok) throw new Error(name); };
  const T = A.tenagas, H = A.hermits, crab = A.crab, claw = A.rig, G = A.grab;
  const far = { x: crab.x + 80, y: crab.y, z: crab.z, speed: 0, radius: .3 };
  const out = {};
  const made = [];
  try {
    // ---- テナガエビ：カニの前に出すと腕を上げて向き直り、腕の届く所なら鋏で突いてカニを引き寄せる
    const f = T.spawn(crab.x + Math.sin(crab.heading) * 1.4, crab.z + Math.cos(crab.heading) * 1.4, 1, 'test-tenaga-a', crab.heading + Math.PI, 'walk', true, true);
    check(f, 'テナガエビを置けない');
    made.push(() => T.remove(f));
    const grip = new TenagaGrip(T, f);
    A.addCreature?.(grip) ?? (G.creatures.push(grip), A.grabL.creatures.push(grip));
    made.push(() => { for (const g of [G, A.grabL]) { const i = g.creatures.indexOf(grip); if (i >= 0) g.creatures.splice(i, 1); } });
    const s0 = { ...T.stats };
    A.freeze = false;
    A.step(600, 1 / 60, false);
    out.tenaga = { displays: T.stats.displays - s0.displays, hits: T.stats.hits - s0.hits };
    check(out.tenaga.displays > 0 && out.tenaga.hits > 0, 'テナガエビの威嚇と突き');
    // 挟むと鋏を開くまで離れない（4 秒）。開くと後ろへ跳ねて逃げる
    f.cool = 99; f.calm = 99;
    const tip = claw.anchor;
    T.place(f, tip[0], tip[2]);
    A.hold = true; A.step(30);
    check(G.state === 'holding' && f.held, 'テナガエビを挟めない');
    A.step(240);
    check(G.state === 'holding' && f.held, 'テナガエビが鋏から外れた');
    A.hold = false; A.step(12);
    check(!f.held && f.state === 'flip', '離した後の逃避');
    // 口元のカゲロウを食べる
    const prey = A.fresh.spawn('mayfly', f.x, f.z);
    made.push(() => prey && A.fresh.remove(prey));
    f.satiated = 0; f.foodRetry = 0; f.state = 'forage'; f.timer = 3;
    let eaten = false;
    for (let i = 0; i < 180 && !eaten && prey; i++) {
      const h = T.head(f);
      Object.assign(prey, { x: h[0] + Math.sin(f.heading) * .2, y: f.y - .05, z: h[2] + Math.cos(f.heading) * .2, state: 'forage' });
      T.update(1 / 60, far, false, A.fresh, [], () => {});
      eaten = !prey.alive || !!prey.eat;
    }
    check(eaten, 'テナガエビが口元のカゲロウを食べない');

    // ---- ホンヤドカリ：窮屈な殻（0.8 倍）の個体は、近くの予備の殻を見つけて調べ、合う殻へ住み替える
    const h = H.spawn(crab.x - 2.2, crab.z - 2.2, 1, 'test-hermit-a', 0, true, .8, 3);
    check(h && h.shell, 'ヤドカリを置けない');
    made.push(() => H.remove(h));
    const fit0 = shellFit(h, h.shell), sw0 = H.stats.swaps;
    for (let i = 0; i < 1800 && H.stats.swaps === sw0; i++) H.update(1 / 60, far, []);
    for (let i = 0; i < 400 && h.state !== 'walk'; i++) H.update(1 / 60, far, []);
    out.hermit = { from: +fit0.toFixed(2), to: +shellFit(h, h.shell).toFixed(2), inspects: H.stats.inspects };
    check(H.stats.swaps > sw0 && Math.abs(Math.log(out.hermit.to / 1.1)) < Math.abs(Math.log(fit0 / 1.1)), '合う殻へ住み替えない');
    // 保存：背負っている殻の大きさが戻る
    const row = { id: h.id, x: h.x, y: h.y, z: h.z, heading: h.heading, state: 'walk', timer: 1, shell: h.shell.scale };
    h.debug = false;
    const rows = H.snapshot();
    h.debug = true;
    check(rows.some(r => r.id === h.id && Math.abs(r.shell - row.shell) < 1e-6), '殻の大きさの保存');
    // 殻ごと鋏で挟むと引っ込んで運ばれる。離すと殻が落ち着いてから起き直る
    const sh = h.shell, dx = sh.p[0] - h.x, dz = sh.p[2] - h.z;
    H.place(h, claw.anchor[0] - dx, claw.anchor[2] - dz);
    A.step(2);
    const y0 = sh.p[1];
    A.hold = true; A.step(100);
    check(G.state === 'holding' && G.target === sh && h.state === 'carried' && h.retract > .9, '殻ごと挟んで運べない');
    out.lift = +(sh.p[1] - y0).toFixed(3);
    A.hold = false;
    let back = false;
    for (let i = 0; i < 40 && !back; i++) { A.step(20); back = h.state === 'walk' && sh.carrier === h; }
    check(back, '離した後に起き直らない');
    // カニが速く迫ると引っ込む
    const hide0 = H.stats.hides;
    H.update(1 / 60, { x: h.x + .3, y: h.y, z: h.z, speed: 4, radius: .3 }, []);
    check(H.stats.hides > hide0 && h.state === 'hide', '迫られて引っ込まない');
  } finally {
    A.hold = false;
    for (const undo of made.reverse()) undo();
  }
  return out;
}
