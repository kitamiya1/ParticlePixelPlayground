import { bodies, channelName, createPeer, describe, pack, shareCode, stop, unpack, type Body } from './Link';
import './coop.css';

document.title = 'ふたりの水槽 ｜ 参加';
document.body.className = 'crab-guest';
document.body.innerHTML = `
  <main class="crab-room">
    <header><strong>ふたりの水槽</strong><a href="aquarium.html">一人用へ</a></header>
    <section id="offer">
      <label>招待リンク<textarea rows="2" spellcheck="false" maxlength="49152"></textarea></label>
      <label>あなたのカニ<select></select></label>
      <p>最初の共同運搬にはサワガニの成体がおすすめです。左鋏で棒を挟んでみましょう。</p>
      <small id="credit" hidden>イソガニ原本　<a href="https://sketchfab.com/3d-models/7fead18e47bc467a9a91f933ac807b26" target="_blank" rel="noreferrer">ffish.asia / floraZia.com</a>　<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>　軽量化・可動化</small>
      <p>友人の端末に直接接続します。相手に IP アドレスが伝わる場合があります。信頼できる友人の招待でのみ参加してください。</p>
      <p id="network"></p>
      <button class="sea" id="answer">返信コードを作る</button>
    </section>
    <section id="answer-box" hidden>
      <label>友人へ送り返すコード<textarea readonly rows="3"></textarea></label>
      <div><button id="copy">コピー</button><button id="share">共有</button></div>
      <p>このページを開いたまま、友人がコードを入れるのを待ってください。接続するとあなたの視点に切り替わります。</p>
    </section>
    <p role="status"></p>
    <p>左側で移動、右側で視点をドラッグ。鋏はタップで保持・解除。PC は WASD・Q / E 長押し・F で作業・G で掘る／盛る・Space で泳ぎます。</p>
    <a href="aquarium.html?coop=join">別の招待を使う</a>
  </main>
  <div id="lagoon" hidden>
    <video autoplay muted playsinline></video>
    <div id="steer"><i></i></div>
    <div id="look"></div>
    <output>映像を待っています…</output>
    <nav><button id="exit">退出</button><button id="out">−</button><button id="in">＋</button></nav>
    <section id="build" hidden><button id="attach"></button><button id="next">次へ</button></section>
    <aside>
      <button id="left">左鋏</button><button id="right">右鋏</button>
      <button id="work">掘る</button><button id="jump">泳ぐ</button>
      <button id="tool">盛るへ</button><button id="run">走る</button>
    </aside>
  </div>`;
const get = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const form = get('main'), stage = get('#lagoon'), notice = get('[role=status]');
const video = get<HTMLVideoElement>('video'), output = get('output');
const [invite, reply] = document.querySelectorAll('textarea');
const choice = get<HTMLSelectElement>('select'), answer = get<HTMLButtonElement>('#answer');
for (const [id, name] of Object.entries(bodies)) choice.add(new Option(name, id));
choice.onchange = () => { get('#credit').hidden = choice.value !== 'shore'; };
shareCode(reply, get('#copy'), get('#share'));
if (location.hash) {
  invite.value = location.href;
  history.replaceState(null, '', location.pathname + location.search);
}
const network = get('#network');
const check = async () => {
  try {
    const signal = await unpack(invite.value, 'offer');
    network.textContent = signal.internet ? 'この招待は接続先の確認に Google の STUN を使います。' : '同じ Wi-Fi 向けの招待です。';
  } catch { network.textContent = ''; }
};
invite.oninput = check;
void check();

let peer: RTCPeerConnection | null = null, sendTimer = 0, expiry = 0;
let channel: RTCDataChannel | null = null, seq = 0;
let controls = stop(), lastStatus = 0, ticket = 0;
const build = get('#build');
function workbench(next: boolean) {
  if (!ticket || build.hidden) return;
  controls.action = next ? -ticket : ticket;
  send();
}
get('#attach').onclick = () => workbench(false);
get('#next').onclick = () => workbench(true);
const keys = new Set<string>();
const send = () => {
  if (channel?.readyState !== 'open' || channel.bufferedAmount > 1500) return;
  const key = (code: string) => Number(keys.has(code));
  channel.send(JSON.stringify({ ...controls, seq: ++seq,
    x: controls.x + key('KeyD')-key('KeyA'), y: controls.y + key('KeyW')-key('KeyS'),
    left: controls.left || keys.has('KeyQ'), right: controls.right || keys.has('KeyE'),
    run: controls.run || keys.has('ShiftLeft') || keys.has('ShiftRight'),
    jump: controls.jump || keys.has('Space'), work: controls.work || keys.has('KeyF') }));
  controls.dx = controls.dy = controls.zoom = 0;
};
function end(note: string) {
  clearInterval(sendTimer);
  clearTimeout(expiry);
  const old = peer;
  peer = channel = null;
  old?.close();
  video.srcObject = null;
  stage.hidden = true;
  form.hidden = false;
  get('#answer-box').hidden = true;
  get('#offer').hidden = false;
  notice.textContent = note;
  answer.disabled = false;
  keys.clear();
  controls = stop();
  build.hidden = true;
  ticket = 0;
  for (const el of stage.querySelectorAll('.on')) el.classList.remove('on');
  get('#work').textContent = '掘る';
  get('#tool').textContent = '盛るへ';
}

answer.onclick = async () => {
  answer.disabled = true;
  notice.textContent = '接続先を調べています…';
  try {
    const signal = await unpack(invite.value, 'offer');
    const current = peer = createPeer(signal.internet);
    const body = choice.value as Body;
    const fail = () => { if (peer === current) end('接続が終了しました。友人から新しい招待を受け取ってください。'); };
    current.onconnectionstatechange = () => { if (current.connectionState === 'failed') fail(); };
    current.ontrack = e => {
      if (e.track.kind !== 'video' || current !== peer) return;
      video.srcObject = new MediaStream([e.track]);
    };
    current.ondatachannel = ({ channel: data }) => {
      if (peer !== current || channel || data.label !== channelName) { data.close(); return; }
      channel = data;
      data.onclose = fail;
      data.onmessage = e => {
        if (peer !== current || typeof e.data !== 'string' || e.data.length > 512) return;
        try {
          const m = JSON.parse(e.data);
          output.textContent = (m.shared ? '共同運搬中　' : '') + '左 ' + (m.left || '空') + '　右 ' + (m.right || '空') + '　砂 ' + (m.full ? '満杯' : m.sand);
          ticket = Number.isSafeInteger(m.ticket) ? m.ticket : 0;
          build.hidden = !ticket;
          get('#attach').textContent = m.label ?? '';
          get('#next').hidden = !m.more;
          lastStatus = performance.now();
        } catch { /* Drop invalid status. */ }
      };
      const begin = () => {
        if (peer !== current || !stage.hidden) return;
        clearTimeout(expiry);
        form.hidden = true;
        stage.hidden = false;
        output.textContent = bodies[body] + ' ・ 映像を待っています…';
        void video.play().catch(() => { output.textContent = '画面をタップして再生'; });
        lastStatus = performance.now();
        send();
        sendTimer = window.setInterval(() => {
          send();
          if (performance.now()-lastStatus > 2500) output.textContent = 'ホストの応答を待っています…';
          if (performance.now()-lastStatus > 20000) fail();
        }, 40);
      };
      data.onopen = begin;
      if (data.readyState === 'open') begin();
    };
    await current.setRemoteDescription(signal.description);
    const code = await pack({ id: signal.id, internet: signal.internet, description: await describe(current), body });
    if (peer !== current) return;
    reply.value = code;
    notice.textContent = '';
    get('#offer').hidden = true;
    get('#answer-box').hidden = false;
    get('#copy').textContent = 'コピー';
    expiry = window.setTimeout(fail, 600000);
  } catch (e) { end((e as Error).message); }
};
// A second invitation can navigate an already open guest tab by changing only the fragment.
window.addEventListener('hashchange', () => {
  if (!location.hash || channel) return;
  end('');
  invite.value = location.href;
  history.replaceState(null, '', location.pathname + location.search);
  void check();
});
get('#exit').onclick = () => end('退出しました。世界はホストに残ります。');
window.addEventListener('pagehide', () => end('再参加には新しい招待が必要です。'));
stage.addEventListener('pointerdown', () => { if (video.paused) void video.play().catch(() => {}); });
window.addEventListener('keydown', e => {
  if (stage.hidden || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.code === 'KeyU' || e.code === 'KeyO') workbench(e.code === 'KeyO');
  else if (e.code === 'KeyG') get('#tool').click();
  else keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  send();
});
window.addEventListener('keyup', e => { if (keys.delete(e.code)) send(); });
for (const name of ['left','right','run'] as const) {
  const button = get('#' + name);
  button.onclick = () => {
    controls[name] = !controls[name];
    button.classList.toggle('on', controls[name]);
    send();
  };
}
get('#tool').onclick = () => {
  controls.fill = !controls.fill;
  get('#work').textContent = controls.fill ? '盛る' : '掘る';
  get('#tool').textContent = controls.fill ? '掘るへ' : '盛るへ';
  send();
};
get('#out').onclick = () => { controls.zoom++; send(); };
get('#in').onclick = () => { controls.zoom--; send(); };
stage.onwheel = e => { controls.zoom += Math.sign(e.deltaY); };
const stick = get('#steer i');
function relax() {
  keys.clear();
  controls = { ...stop(), left: controls.left, right: controls.right, fill: controls.fill };
  stick.hidden = true;
  for (const name of ['work','jump','run']) get('#'+name).classList.remove('on');
  send();
}
window.addEventListener('blur', relax);
document.addEventListener('visibilitychange', () => { if (document.hidden) relax(); });
stick.hidden = true;
for (const name of ['steer','look','work','jump'] as const) {
  const el = get('#'+name);
  let x = 0, y = 0, pointer = -1;
  el.onpointerdown = e => {
    if (pointer !== -1 && el.hasPointerCapture(pointer)) return;
    el.setPointerCapture(pointer = e.pointerId);
    x = e.clientX; y = e.clientY;
    if (name === 'steer') {
      stick.style.transform = '';
      stick.style.left = x+'px';
      stick.style.top = y+'px';
      stick.hidden = false;
    } else if (name !== 'look') {
      controls[name] = true;
      el.classList.add('on');
      send();
    }
  };
  el.onpointermove = e => {
    if (e.pointerId !== pointer) return;
    const dx = e.clientX-x, dy = e.clientY-y;
    if (name === 'steer') {
      const length = Math.max(48, Math.hypot(dx,dy));
      controls.x = dx/length; controls.y = -dy/length;
      stick.style.transform = `translate(${controls.x*40}px,${-controls.y*40}px)`;
    } else if (name === 'look') {
      controls.dx += dx;
      controls.dy += dy;
      x = e.clientX; y = e.clientY;
    } else if (name === 'work') {
      controls.aimX = dx/50; controls.aimY = -dy/50;
    }
  };
  el.onlostpointercapture = e => {
    if (e.pointerId !== pointer) return;
    pointer = -1;
    if (name === 'steer') { controls.x = controls.y = 0; stick.hidden = true; }
    if (name === 'work' || name === 'jump') {
      controls[name] = false;
      controls.aimX = controls.aimY = 0;
      el.classList.remove('on');
    }
    send();
  };
}
