import { SoundBank, type Bus, type Voice, type Mix } from '../../audio/SoundBank';
import { AquaAudio } from '../AquaAudio';
import catalog from './catalog.json';
import { library, labels, reviewKey, reviews, pilotIds as pilot, takeLabel, musicOptions, type Reviews } from './choices';
import { legacy } from './legacy';

// フィールドの材質や出来事がまだ判別できない項目も、制作台帳には残す。
const planned = new Set([
  'foam', 'crawl', 'furniture', 'door', 'drawer', 'paper', 'bag', 'appliance',
  'key', 'plug', 'hose', 'cup', 'waterChange', 'fridge', 'fan', 'vacuum', 'theme', 'unknown', 'memory',
]);
const connected = (id: string) => !planned.has(id) && !/-(gravel|metal|cloth)$/.test(id);
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const input = (id: string) => $<HTMLInputElement>(id);
const button = (id: string) => $<HTMLButtonElement>(id);
const items = Object.entries(catalog).map(([id, row]) => ({
  id, group: String(row[0]), name: String(row[1]), bus: row[2] as Bus, sustained: row[5] === 'loop' || row[2] === 'ambience',
  old: !!legacy[id], clips: library[id] ?? [],
}));
const playable = (item: typeof items[number]) => item.old || item.clips.length > 0;
const scores = reviews();
const group = $<HTMLSelectElement>('group');
const status = $<HTMLSelectElement>('status');
const round = new URLSearchParams(location.search).get('round');
const second = round === '2';
function firstTake(item: typeof items[number]) {
  if (!item.clips.length) return -1;
  if (status.value === '追加素材') return Math.max(0, item.clips.findIndex(c => (c.edition ?? 1) >= 3));
  if (!second || status.value === '標準・暫定') {
    const standard = item.clips.findIndex(c => c.approved);
    return standard >= 0 ? standard : Math.max(0, item.clips.findIndex(c => c.provisional));
  }
  return Math.max(0, item.clips.findIndex(c => c.edition === 2));
}
const notes: Record<string, string[]> = {
  shut: ['短く乾いた二つの音', '殻が触れ合う硬い響き', '小さく開いて強く閉じる'],
  'walk-sand': ['少し沈む踏み込み', '細かな砂粒のこすれ', '表面をさっと払う軽い一歩'],
  tank: ['一粒ずつ弾ける泡', 'よく動く水と細かな飛沫', '穏やかな流れと泡の重なり'],
  daily: ['余韻の長いピアノと弦', '澄んだ笛とピアノ', '木管と弦のやわらかな揺れ'],
};
const requested = new URLSearchParams(location.search).get('pilot');
status.value = round === '3' ? '追加素材' : requested !== null || second ? '代表音の比較' : '再生できる音';
const query = input('query'), loop = input('loop'), auto = input('auto');
const canvas = document.querySelector('canvas')!, pen = canvas.getContext('2d')!;
const mix: Mix = { sfx: .72, ambience: .58, music: .5 };
const voices = new Map<Bus, Voice & { id: string; index: number }>();
let current = items.find(i => i.id === requested && pilot.includes(i.id)) ?? items[0];
let take = firstTake(current), shown = items.filter(playable);
let bank: SoundBank | undefined, analyser: AnalyserNode | undefined, frame = 0;
const wave = new Uint8Array(512);
let saved = true;

for (const name of new Set(items.map(i => i.group))) group.add(new Option(name));
const clips = items.flatMap(i => i.clips);
const newCount = clips.filter(c => c.edition === 3).length;
$('summary').textContent = '追加 ' + newCount + ' 点　収録 ' + clips.length + ' 点　全 ' + items.length + ' 項目';

function graph() {
  if (!bank) {
    const ctx = new AudioContext();
    analyser = ctx.createAnalyser();
    analyser.fftSize = wave.length;
    analyser.connect(ctx.destination);
    bank = new SoundBank(ctx, analyser, {});
    bank.mix(mix);
  }
  if (bank.ctx.state !== 'running') void bank.ctx.resume().catch(() => $('message').textContent = '再生をもう一度押してください');
  return bank;
}

function draw() {
  frame = 0;
  if (analyser && voices.size) analyser.getByteTimeDomainData(wave);
  else wave.fill(128);
  pen.clearRect(0, 0, canvas.width, canvas.height);
  pen.lineWidth = 3;
  pen.strokeStyle = '#abe6c6';
  pen.beginPath();
  for (let i = 0; i < wave.length; i++)
    pen.lineTo(i * canvas.width / (wave.length - 1), 57 + Math.max(-55, Math.min(55, (wave[i] - 128) * 2)));
  pen.stroke();
  if (voices.size) frame = requestAnimationFrame(draw);
}

for (const bus of Object.keys(labels) as Bus[]) {
  const lane = document.createElement('div');
  lane.className = 'track';
  lane.innerHTML = '<b>' + labels[bus] + '</b><span id="now-' + bus + '">—</span>' +
    '<input type="range" min="0" max="100" aria-label="' + labels[bus] + 'の音量"><button id="off-' + bus + '">停止</button>';
  const slider = lane.querySelector('input')!;
  slider.value = String(mix[bus] * 100);
  slider.oninput = () => { mix[bus] = Number(slider.value) / 100; bank?.mix(mix); };
  lane.querySelector('button')!.onclick = () => stop(bus);
  $('mix').append(lane);
}

function state() {
  const params = new URLSearchParams();
  const choose = (id: string, i: number) => {
    if (library[id]?.[i]?.role === 'walk-rock' && id !== 'walk-rock') params.set('walk-rock', id + '/' + i);
    else params.set(id, String(i));
  };
  for (const v of voices.values()) if (v.index >= 0) choose(v.id, v.index);
  if (current.clips[take]) {
    if (current.bus === 'music' && current.id !== 'daily' && current.clips[take].seconds > 10)
      params.set('daily', current.id + '/' + take);
    else choose(current.id, take);
  }
  $<HTMLAnchorElement>('trial').href = './aquarium.html?nosave&soundtrial&' + params;
  const playing = voices.get(current.bus);
  button('play').textContent = playing?.id === current.id && playing.index === take ? '■　停止' : '▶　再生';
  button('play').disabled = !playable(current) || !shown.length;
  button('stop').disabled = !voices.size;
  button('prev').disabled = button('next').disabled = shown.length < 2;
  for (const bus of Object.keys(labels) as Bus[]) {
    button('off-' + bus).disabled = !voices.has(bus);
    const v = voices.get(bus);
    $('now-' + bus).textContent = v ? items.find(i => i.id === v.id)!.name : '—';
  }
  if (!frame) draw();
}
function stop(bus: Bus) {
  voices.get(bus)?.stop();
  voices.delete(bus);
  state();
}
function stopAll() {
  for (const bus of voices.keys()) stop(bus);
}
function preview() {
  if (!playable(current) || !shown.length) return;
  const b = graph(), ctx = b.ctx;
  const item = current, index = take, bus = item.bus;
  stop(bus);
  const end = (error?: string) => {
    voices.delete(bus);
    state();
    if (error) { $('message').textContent = error; return; }
    if (item !== current || index !== take) return;
    if (loop.checked) preview();
    else if (auto.checked) {
      if (status.value === '代表音の比較' && take + 1 < item.clips.length) {
        take++;
        detail();
        preview();
      } else move(1, true);
    }
  };
  let voice: Voice;
  if (index < 0) {
    let cancelled = false, timeout: number, synth: AquaAudio | undefined;
    const start = () => {
      if (cancelled) return;
      if (ctx.state !== 'running') { end('再生できません。端末の設定をご確認ください。'); return; }
      synth = new AquaAudio({ ctx, output: b.bus[bus] });
      legacy[item.id](synth);
      if (item.sustained && loop.checked) return;
      const ms = item.sustained ? 4200 : item.id === 'visitor' ? 1950 : 850;
      timeout = window.setTimeout(() => { synth?.stopPreview(); end(); }, ms);
    };
    voice = { stop: () => { cancelled = true; clearTimeout(timeout); synth?.stopPreview(); } };
    void ctx.resume().then(start, () => { if (!cancelled) end('再生をもう一度押してください'); });
  } else if (item.clips[index].seconds < .6 && (loop.checked || auto.checked)) {
    // ごく短い音は一歩ずつ聞き取れる間隔を空ける。待ち時間も「停止」で取り消せる。
    let timer = 0;
    const playing = b.play(item.clips[index], bus, false, error => {
      if (error) end(error);
      else timer = window.setTimeout(end, 360);
    });
    voice = { stop: () => { clearTimeout(timer); playing.stop(); } };
  } else voice = b.play(item.clips[index], bus, loop.checked, end);
  voices.set(bus, { ...voice, id: item.id, index });
  state();
}

function detail() {
  const clip = current.clips[take];
  const old = current.old && take < 0;
  $('category').textContent = labels[current.bus] + '　/　' + current.group;
  $('position').textContent = String(shown.indexOf(current) + 1).padStart(2, '0') + ' / ' + shown.length;
  $('name').textContent = shown.length ? current.name : '該当する音がありません';
  $('tone').textContent = shown.length ? clip?.title ?? notes[current.id]?.[take] ??
    (current.id === 'shut' && old ? '従来音は閉じる音のみ' : '') : '';
  $('takes').replaceChildren();
  if (shown.length) {
    for (let i = current.old ? -1 : 0; i < current.clips.length; i++) {
      const btn = document.createElement('button');
      btn.textContent = i < 0 ? '従来音' : takeLabel(current.id, current.clips[i], i) +
        (current.clips[i].provisional ? '・暫定' : current.clips[i].approved ?
          current.id === 'walk-sand' ? current.clips[i].role === 'walk-rock' ? '・岩の標準' : '・砂の標準' : '・標準' : '') +
        (scores[current.clips[i].file] ? '・' + scores[current.clips[i].file] : '');
      if (i >= 0 && current.clips[i].edition === 2) btn.className = 'second';
      btn.setAttribute('aria-pressed', String(i === take));
      btn.onclick = () => { take = i; detail(); preview(); };
      $('takes').append(btn);
    }
    const alt = musicOptions[current.id];
    if (alt) {
      const btn = document.createElement('button');
      btn.textContent = '日常 ' + alt + ' と比較';
      btn.onclick = () => {
        status.value = '再生できる音';
        group.value = '音楽';
        query.value = '';
        filter();
        select(items.find(i => i.id === 'daily')!);
        take = 3 + 'ABCDEF'.indexOf(alt);
        detail();
        preview();
      };
      $('takes').append(btn);
    }
  }
  $('message').textContent = !shown.length ? '検索語や分類を変えてください。' : clip ?
    clip.model + '　' + clip.seconds.toFixed(2) + ' 秒　' + Math.ceil(clip.bytes / 1024) + ' KB　seed ' + clip.seed :
    old ? '本編の合成音' + (current.clips.length ? '' : '　・　新規候補は未収録') :
      connected(current.id) ? '本編に接続済み　・　未収録' : '制作予定　・　本編未接続';
  for (const btn of $('ratings').querySelectorAll('button')) {
    btn.disabled = !clip || !shown.length;
    btn.setAttribute('aria-pressed', String(!!clip && scores[clip.file] === btn.textContent));
    btn.onclick = () => {
      const rating = btn.textContent as Reviews[string];
      if (scores[clip.file] === rating) delete scores[clip.file];
      else scores[clip.file] = rating;
      try { localStorage.setItem(reviewKey, JSON.stringify(scores)); saved = true; } catch { saved = false; }
      filter();
    };
  }
  button('export').disabled = !Object.keys(scores).length;
  $('note').textContent = !saved ? '端末に保存できません。閉じる前に評価を書き出してください。' :
    !connected(current.id) && shown.length ? '本編への接続は準備中です。候補の評価はこのブラウザに保存されます。' :
    clip ? '評価はこのブラウザに保存されます。採用した音は本編を開き直すと反映されます。' :
    '新規候補を選ぶと評価できます。採用するまで従来の音が鳴ります。';
  state();
}

function select(item: typeof current) {
  current = item;
  take = firstTake(item);
  detail();
  for (const btn of $('list').querySelectorAll('button')) btn.setAttribute('aria-pressed', String(btn.value === item.id));
}

function move(direction: number, play: boolean) {
  if (!shown.length) return;
  let i = shown.indexOf(current) + direction;
  if (auto.checked && direction === 1) {
    while (i < shown.length && !playable(shown[i])) i++;
  }
  if (auto.checked && play && i >= shown.length) { auto.checked = false; return; }
  const item = shown[(i + shown.length) % shown.length];
  select(item);
  if (play && playable(item)) preview();
  if (!matchMedia('(max-width:780px)').matches)
    $('list').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
}

function filter() {
  const q = query.value.trim().normalize('NFKC').toLowerCase();
  shown = items.filter(i => {
    if (group.value && i.group !== group.value) return false;
    if (!(i.group + i.name + i.id + labels[i.bus]).normalize('NFKC').toLowerCase().includes(q)) return false;
    switch (status.value) {
      case '代表音の比較': return pilot.includes(i.id);
      case '追加素材': return i.clips.some(c => (c.edition ?? 1) >= 3);
      case '標準・暫定': return i.clips.some(c => c.approved || c.provisional);
      case '再生できる音': return playable(i);
      case '全項目': return true;
      case '未制作': return !playable(i);
      case '新規音あり': return !!i.clips.length;
      default: return i.clips.some(c => scores[c.file] === status.value);
    }
  });
  $('count').textContent = shown.length + ' 件';
  $('list').replaceChildren();
  if (!shown.length) $('list').innerHTML = '<p>条件に合う音がありません。制作予定は「全項目」で確認できます。</p>';
  for (const item of shown) {
    const btn = document.createElement('button');
    btn.value = item.id;
    btn.className = 'item';
    const badge = item.clips.length ? '候補 ' + item.clips.length : item.old ? '従来音' : connected(item.id) ? '未収録' : '接続予定';
    btn.innerHTML = '<span><small>' + item.group + '</small>' + item.name + '</span><span>' + badge + '</span>';
    btn.setAttribute('aria-pressed', String(item === current));
    btn.onclick = () => {
      select(item);
      if (playable(item)) preview();
      if (matchMedia('(max-width:780px)').matches) document.querySelector('.desk')!.scrollIntoView({ block: 'start' });
    };
    $('list').append(btn);
  }
  if (shown.length && !shown.includes(current)) select(shown[0]);
  else detail();
}
query.oninput = filter;
group.onchange = () => {
  if (status.value === '代表音の比較' && group.value) status.value = '全項目';
  if (status.value === '再生できる音' && group.value && !items.some(i => i.group === group.value && playable(i))) status.value = '全項目';
  filter();
};
status.onchange = () => {
  if (status.value === '代表音の比較') { query.value = ''; group.value = ''; }
  if (status.value === '標準・暫定' || status.value === '追加素材') {
    stopAll();
    take = firstTake(current);
  }
  filter();
};
button('play').onclick = () => {
  if (voices.get(current.bus)?.id === current.id && voices.get(current.bus)?.index === take) stop(current.bus);
  else preview();
};
button('prev').onclick = () => move(-1, true);
button('next').onclick = () => move(1, true);
button('stop').onclick = stopAll;
loop.onchange = () => { if (loop.checked) auto.checked = false; if (voices.get(current.bus)?.id === current.id) preview(); };
auto.onchange = () => {
  if (auto.checked && loop.checked) {
    loop.checked = false;
    if (voices.get(current.bus)?.id === current.id) preview();
  }
};
button('export').onclick = () => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(scores, null, 2)], { type: 'application/json' }));
  link.download = 'aquarium-audio-review.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopAll(); void bank?.ctx.suspend(); }
});
filter();
