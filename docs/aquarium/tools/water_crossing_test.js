// ?nosave&dev 専用。fetch + eval 後、__waterTest.camera('tps'|'classic'|'free'|'observe', 'tank'|'sump', 'down'|'up'|'level')。
// 固定 debugPose を使わず、通常の camera.update にドラッグ入力を渡して水面を 3 往復する。
// __waterTest.optics('down'|'up'|'level'|'funnel') は描画だけを分離して近クリップ内も調べる補助検証。
// frames の連続画像を必ず目視する。位置の最大差や WebGL エラーだけでは合格にしない。
// 物理を停止した状態で残す。終了後は検証ページを再読み込みする。observe は tank/down の組だけに使う。
(async () => {
  if (!new URLSearchParams(location.search).has('nosave')) throw new Error('?nosave の検証ページで実行してください');
  const { TANK } = await import('/src/aquarium/AquariumWorld.ts');
  const { SUMP, SUMP_IN } = await import('/src/aquarium/AquariumStand.ts');
  const a = window.__aqua, cam = a.camera, c = a.crab, input = a.input;
  const frames = [];
  const reset = () => {
    a.dbgTools.c.setPaused(false);
    a.freeze = true;
    a.RUNTIME.autoQuality = false;
    a.view.debugPose = null;
    frames.length = 0;
    input.consume();
    cam.fp = false; cam.fpW = 0; cam.closeW = 0; cam.vista = null;
  };
  const capture = (y) => {
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 200;
    canvas.getContext('2d').drawImage(a.view.renderer.domElement, 0, 0, 320, 200);
    frames.push({ canvas, y });
  };
  const render = (i, y) => {
    a.view.render(a.settings, cam, c, i / 60, 0);
    capture(y);
  };
  const camera = (style = 'tps', region = 'tank', direction = 'down') => {
    reset();
    const level = region === 'tank' ? TANK.waterY : SUMP.chambers[0].level;
    c.teleport(region === 'tank' ? -4 : (SUMP.chambers[0].x0 + SUMP.chambers[0].x1) / 2,
      region === 'tank' ? 5 : (SUMP_IN.minZ + SUMP_IN.maxZ) / 2,
      level + (direction === 'up' ? 0.8 : direction === 'level' ? -0.3 : -1.4));
    // teleport だけでは区画が更新されない。物理を止めているので通常更新と同じ問い合わせで同期する。
    c.region = a.world.regionAt(c.x, c.y, c.z);
    c.waterLevel = a.world.waterLevelAt(c.x, c.y, c.z);
    cam.mode = style === 'observe' ? 'observe' : 'adventure';
    cam.setStyle(style === 'observe' ? 'tps' : style);
    cam.placeBehind(c);
    const orbit = style === 'observe' ? cam.observe : cam.adventure;
    Object.assign(orbit, { yaw: 0, pitch: style === 'observe' ? 0.09 : direction === 'up' ? -0.49 : direction === 'level' ? -0.12 : 0.25, zoom: 3 });
    for (let i = 0; i < 120; i++) cam.update(1 / 60, input, c);
    const positions = [];
    for (let i = 0; i < 360; i++) {
      input.dragDY = (i % 120 < 60 ? 1 : -1) * (style === 'observe' ? 0.3 : 1);
      cam.update(1 / 60, input, c);
      input.consume();
      positions.push([...cam.pose.pos]);
      render(i, cam.pose.pos[1]);
    }
    const jump = Math.max(...positions.slice(1).map((p, i) => Math.hypot(...p.map((v, j) => v - positions[i][j]))));
    const minY = Math.min(...positions.map(p => p[1])), maxY = Math.max(...positions.map(p => p[1]));
    return { style, region: c.region, direction, level, minY, maxY, jump, crossed: minY < level && maxY > level,
      glError: a.view.renderer.getContext().getError(), frames: frames.length };
  };
  const optics = (direction = 'level') => {
    reset();
    cam.mode = 'adventure';
    const dy = direction === 'up' ? 0.7 : direction === 'down' ? -0.7 : 0;
    const drain = a.view.plumbing.drainMat.uniforms.uDrain.value;
    for (let i = 0; i < 96; i++) {
      const y = TANK.waterY - 0.12 + (i < 48 ? i : 95 - i) * 0.24 / 47;
      a.view.debugPose = direction === 'funnel'
        ? { pos: [drain.x, y, drain.y + 2.4], target: [drain.x, y - 0.6, drain.y] }
        : { pos: [-4, y, 7], target: [-4, y + dy, 6] };
      render(i, y);
    }
    a.view.debugPose = null;
    return { direction, frames: frames.length, glError: a.view.renderer.getContext().getError() };
  };
  const strip = (start = 0, count = 24) => {
    const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = Math.ceil(count / 4) * 222;
    const ctx = canvas.getContext('2d'); ctx.fillStyle = '#101820'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let k = 0; k < count; k++) {
      const f = frames[start + k]; if (!f) break;
      const x = k % 4 * 320, y = Math.floor(k / 4) * 222;
      ctx.drawImage(f.canvas, x, y); ctx.fillStyle = 'white'; ctx.font = '13px monospace';
      ctx.fillText(`${start + k} y=${f.y.toFixed(4)}`, x + 4, y + 215);
    }
    return canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
  };
  window.__waterTest = { camera, optics, frames, strip };
  return 'water test ready';
})()
