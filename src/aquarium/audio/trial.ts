import type { AquaAudio, AudioMenu } from '../AquaAudio';
import type { Library } from '../../audio/SoundBank';
import { library, playable, takeLabel } from './choices';
import { MUSIC_AUDIO, STEP_AUDIO } from './size';

export function mountSoundTrial(menu: AudioMenu, audio: AquaAudio, params: URLSearchParams) {
  const block = document.createElement('section');
  block.id = 'sound-trial';
  block.innerHTML = `<div class="sec">音響比較（保存なし）</div>
    <p class="sub">音を選び、×で閉じて操作します。右上の音ボタンで再度比較できます。</p>`;
  const titles: Record<string, string> = { shut: '鋏', 'walk-sand': '砂の足音', 'walk-rock': '岩の足音', tank: '水槽', daily: 'BGM' };
  const picks = new Map<string, HTMLSelectElement>();
  function update(restartMusic = false) {
    const pool: Library = {};
    for (const [id, select] of picks) {
      if (select.value === 'auto') {
        const [air, flow, under] = library.tank.filter(c => c.edition === 2);
        pool.tank = [air];
        pool.waterfall = [flow];
        pool.underwater = [under];
      } else if (select.value !== '') {
        const [name, index] = select.value.split('/');
        pool[id] = index === undefined ? [library[id][Number(name)]] : [library[name][Number(index)]];
      }
    }
    audio.compare(playable(pool), restartMusic);
  }
  for (const id of Object.keys(titles)) {
    const row = document.createElement('label');
    row.className = 'row';
    row.textContent = titles[id];
    const select = document.createElement('select');
    select.dataset.sound = id;
    select.add(new Option(id === 'shut' ? '従来音' : 'なし', ''));
    if (id === 'tank') select.add(new Option('自動・陸上／流水／水中', 'auto'));
    let standard = id === 'tank' ? 'auto' : String(library[id].findIndex(c => c.approved && (!c.role || c.role === id)));
    if (id === 'walk-rock') {
      library['walk-sand'].forEach((c, n) => {
        if (c.approved && c.role === id) {
          standard = 'walk-sand/' + n;
          select.add(new Option('標準・砂から' + takeLabel('walk-sand', c, n), standard));
        }
      });
    }
    for (const edition of [3, 2, 1]) {
      const group = document.createElement('optgroup');
      group.label = edition === 3 ? '追加' : edition === 2 ? '第2回' : '第1回';
      library[id].forEach((c, n) => {
        if ((c.edition ?? 1) !== edition) return;
        group.append(new Option(takeLabel(id, c, n) + (c.title ? '　' + c.title : ''), String(n)));
      });
      select.append(group);
    }
    if (id === 'daily') {
      const group = document.createElement('optgroup');
      group.label = '場面別BGM';
      for (const [key, clips] of Object.entries(library)) {
        if (key !== 'daily' && clips[0].model === 'small-music' && clips[0].seconds > 10)
          group.append(new Option(clips[0].title ?? key, key + '/0'));
      }
      select.append(group);
    }
    const wanted = params.get(id);
    select.value = wanted && Array.from(select.options).some(o => o.value === wanted) ? wanted : standard;
    picks.set(id, select);
    select.onchange = () => { audio.unlock(); audio.setLegacy(false); update(id === 'daily'); };
    row.append(select);
    block.append(row);
  }
  const slider = (label: string, min: number, max: number, value: number, set: (v: number) => void) => {
    const row = document.createElement('label');
    row.className = 'row';
    row.innerHTML = label + '<input type="range" step="1"><output></output>';
    const range = row.querySelector('input')!;
    Object.assign(range, { min, max, value });
    const change = () => {
      row.querySelector('output')!.value = range.value + '%';
      set(Number(range.value) / 100);
    };
    range.oninput = change;
    change();
    block.append(row);
  };
  slider('鋏の揺れ', 0, 10, 3, v => {
    audio.pitchSpread = v;
    if (audio.bank) audio.bank.pitchSpread = v;
  });
  slider('足音の音量', 0, 150, STEP_AUDIO.level * 100, v => { STEP_AUDIO.level = v; });
  slider('足音の揺れ', 0, 10, STEP_AUDIO.spread * 100, v => { STEP_AUDIO.spread = v; });
  slider('足音の頻度', 50, 160, STEP_AUDIO.frequency * 100, v => { STEP_AUDIO.frequency = v; });
  slider('陸上BGM', 0, 100, MUSIC_AUDIO.air * 100, v => { MUSIC_AUDIO.air = v; });
  slider('ポンプ・泡', 0, 100, 30, v => { audio.equipmentVolume = v; });
  const controls = document.createElement('div');
  controls.className = 'row';
  controls.innerHTML = '<button type="button">BGMを頭から</button><a href="./sound-lab.html?round=3">試聴室に戻る</a>';
  controls.querySelector('button')!.onclick = () => { audio.unlock(); update(true); };
  block.append(controls);
  menu.panel.querySelector('.head')!.after(block);
  block.addEventListener('keydown', e => e.stopPropagation());
  audio.setLegacy(false);
  update(true);
  menu.toggle(true);
}
