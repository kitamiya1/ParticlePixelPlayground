// 参加用ページはタイトルを経由しないため、端末設定の読み取りを共用する。
export const pref = 'ppp-aquarium:player-controls';
export const actions: Record<string,string> = {
  KeyW:'前へ',KeyS:'後ろへ',KeyA:'左へ',KeyD:'右へ',KeyQ:'左のハサミ',KeyE:'右のハサミ',
  KeyF:'砂を扱う',KeyG:'掘る／盛る',KeyJ:'食べる',KeyV:'視点',KeyN:'脱皮',KeyC:'肩越し',KeyY:'威嚇・構える（長押し）',
  KeyX:'潜砂／集中時の左手首 ＋',KeyZ:'固有動作／集中時の左手首 −',
};
export const allowed = (code: string) => Object.hasOwn(actions,code);

export function readControls() {
  const value = { map:{} as Record<string,string>, pad:{speed:1,dead:.18,invert:false,aim:0},
    drift:!matchMedia('(prefers-reduced-motion: reduce)').matches };
  try {
    const saved = JSON.parse(localStorage.getItem(pref) ?? '{}');
    const p = saved.pad;
    if (p && p.speed >= .5 && p.speed <= 2 && p.dead >= .05 && p.dead <= .4)
      value.pad = { speed:+p.speed, dead:+p.dead, invert:!!p.invert, aim:p.aim === 1 ? 1 : 0 };
    if (typeof saved.drift === 'boolean') value.drift = saved.drift;
    const map = saved.map;
    if (map && !Array.isArray(map) && typeof map === 'object' && Object.keys(map).every(k => allowed(k) && typeof map[k] === 'string' && allowed(map[k])) &&
        new Set(Object.keys(actions).map(k => map[k] ?? k)).size === Object.keys(actions).length) value.map = map;
  } catch { /* 端末設定を読めなくても操作可能 */ }
  return value;
}

export function keyLabel(map: Record<string,string>, code: string) {
  return (Object.keys(map).find(k => map[k] === code) ?? code).replace(/^Key/,'');
}
