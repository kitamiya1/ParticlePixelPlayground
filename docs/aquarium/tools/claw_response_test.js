// ハサミの反応の測定（開発用ページ ?nosave で fetch + eval。先に focus_helpers.js（__focus）を読み込む）。window.__resp：
// 実際のループと同じ処理（__aqua.step、1/60 秒）で、入力に対する鋏の先（描いている鋏の先 rig.pinch）の動きを測る。
// 変更前（main）と変更後で同じ道具を使う（開発用設定ボード __aqua.dev が無ければ、いまの設定のまま測る）。
//   move(side)    … 集中モードでスティックを右へ倒しきって 0.6 秒 → 離す → 反対へ 0.4 秒：
//                   動き出すまで（鋏の先が 5 mm 動くまで）・最高の速さ・90% の速さに届くまで・離してから止まるまで（行き過ぎ）・
//                   反対へ倒して向きが変わるまで（frames は 60 = 1 秒）
//   close(side)   … 集中モードで閉じる量 1 → 0：閉じきるまで（close ≥ 0.95）・開ききるまで（close ≤ 0.05）
//   normal()      … 通常モードの右（E 相当 debug.hold）：閉じきるまで・離して開ききるまで
//   preset(name)  … 開発用設定ボードの組み込みのプリセットにする（無ければ何もしない）
//   all(presets)  … presets（例 ['legacy', 'snappy', 'fast']）ごとに move / close / normal
(() => {
  const a = window.__aqua, X = window.__focus;
  const r3 = (v) => +(+v).toFixed(3);
  const pin = (s) => (s === 'R' ? a.rig.pinch : a.rig.pinchL);
  const G = (s) => (s === 'R' ? a.grab : a.grabL);
  const move = (side = 'R') => {
    X.setup();
    X.run(30);
    const yaw = a.camera.yaw;
    // カメラから見た右（世界）
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    // 体から見て外向きに動かす（右の鋏は右へ、左の鋏は左へ）：届く範囲の端で止まらない量だけ（0.6 秒）
    const dir = side === 'R' ? 1 : -1;
    // 最初に体の内側へ寄せておく（端で止まらないよう）
    X.ctl(side, { mx: -dir });
    X.run(25);
    X.ctl(side, { mx: 0 });
    X.run(40);
    const p0 = [...pin(side)];
    const along = () => (pin(side)[0] - p0[0]) * rx * dir + (pin(side)[2] - p0[2]) * rz * dir;
    const trace = [];
    let prev = 0;
    X.ctl(side, { mx: dir });
    for (let f = 0; f < 36; f++) {
      X.run(1);
      const d = along();
      trace.push({ f, d, v: (d - prev) * 60 });
      prev = d;
    }
    const start = trace.find((t) => t.d > 0.005)?.f ?? -1;
    const vmax = Math.max(...trace.map((t) => t.v));
    const reach90 = trace.find((t) => t.v > vmax * 0.9)?.f ?? -1;
    const atRelease = along();
    X.ctl(side, { mx: 0 });
    let stopF = -1, peak = atRelease;
    const after = [];
    for (let f = 0; f < 40; f++) {
      X.run(1);
      const d = along();
      after.push(d);
      peak = Math.max(peak, d);
      if (stopF < 0 && Math.abs(d - prev) * 60 < 0.01) stopF = f;
      prev = d;
    }
    // 反対へ：鋏の先が戻り始めるまで
    const atRev = along();
    X.ctl(side, { mx: -dir });
    let revF = -1;
    for (let f = 0; f < 24; f++) {
      X.run(1);
      if (revF < 0 && along() < atRev - 0.005) revF = f;
    }
    X.ctl(side, { mx: 0 });
    X.run(20);
    X.release();
    return { side, startFrames: start, vmax: r3(vmax), to90Frames: reach90, overshoot: r3(peak - atRelease), stopFrames: stopF, reverseFrames: revF, travel06: r3(atRelease) };
  };
  const close = (side = 'R') => {
    X.setup();
    X.ctl(side, { close: 0 });
    X.run(20);
    // 何も挟まない所で（物から離して上げる）
    X.lift(side, 0.14, 50);
    X.run(10);
    let fc = -1, fo = -1;
    X.ctl(side, { close: 1 });
    for (let f = 0; f < 60 && fc < 0; f++) {
      X.run(1);
      if (G(side).close >= 0.95) fc = f + 1;
    }
    X.ctl(side, { close: 0 });
    for (let f = 0; f < 60 && fo < 0; f++) {
      X.run(1);
      if (G(side).close <= 0.05) fo = f + 1;
    }
    X.release();
    return { side, closeFrames: fc, openFrames: fo };
  };
  const normal = () => {
    a.setFocus(false);
    a.goto('spawn');
    a.freeze = false;
    a.step(30);
    let fc = -1, fo = -1;
    a.hold = true;
    for (let f = 0; f < 60 && fc < 0; f++) {
      a.step(1);
      if (a.grab.close >= 0.95) fc = f + 1;
    }
    a.hold = false;
    for (let f = 0; f < 60 && fo < 0; f++) {
      a.step(1);
      if (a.grab.close <= 0.05) fo = f + 1;
    }
    a.freeze = true;
    return { closeFrames: fc, openFrames: fo, grabbed: a.grab.stats.grabs };
  };
  const preset = (name) => {
    if (!a.dev || !name) return false;
    return a.dev.applyBuiltin(name);
  };
  const all = (names = [null]) => {
    const out = {};
    for (const n of names) {
      preset(n);
      out[n ?? 'current'] = { moveR: move('R'), moveL: move('L'), closeR: close('R'), closeL: close('L'), normal: normal() };
    }
    return out;
  };
  window.__resp = { move, close, normal, preset, all };
})();
