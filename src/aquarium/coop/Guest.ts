import type { Traveler, Trip } from './Visit';
import { bodies, seats, travelSeats, tripChannel, type SeatId, deliver, returnUrl, channelName, createPeer, describe, pack, shareCode, stop, unpack, type Body } from './Link';
import { VoicePanel, remoteInput, type Seat } from './Voice';
import { keyLabel, readControls } from '../PlayerControls';
import { GuestPad } from './GuestPad';
import { GuestSound } from './GuestSound';
import { postSignal, readShort, requestOffer } from './AutoReply';
import { Recovery } from './Recovery';
import './coop.css';

const {map, pad:padSettings} = readControls();
const label = (letters:string) => [...letters].map(k => keyLabel(map,'Key'+k)).join(' ');
document.title = 'みんなの水槽 ｜ 参加';
document.body.className = 'crab-guest';
document.body.innerHTML = `
  <main class="crab-room">
    <header><strong>みんなの水槽</strong><a href="aquarium.html">一人用へ</a></header>
    <section id="offer">
      <label>招待リンク<textarea rows="2" spellcheck="false" maxlength="49152"></textarea></label>
      <button id="load-crabs">自分のカニを連れていく</button>
      <label>あなたのカニ<select></select></label>
      <p id="trait">最初の共同運搬におすすめ。左鋏で棒を挟んでみましょう。</p>
      <label><input type="checkbox" id="resume" checked> 前回の場所から再開する</label>
      <p id="policy">初めてならこのまま参加できます。貸し出しのカニは同じ世界の同じ枠で成長を共有します。</p>
      <small id="credit" hidden>標本原本　<a href="https://sketchfab.com/3d-models/7fead18e47bc467a9a91f933ac807b26" target="_blank" rel="noreferrer">ffish.asia / floraZia.com</a>　<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>　軽量化・可動化</small>
      <p>友人の端末に直接接続します。相手に IP アドレスが伝わる場合があります。信頼できる友人の招待でのみ参加してください。</p>
      <p id="network"></p>
      <label id="fast" hidden><input type="checkbox" checked> ntfy.sh で暗号化した自動返信と回線復旧を使う</label>
      <button class="sea" id="answer">返信リンクを作る</button>
    </section>
    <section id="answer-box" hidden>
      <label>ホストに送り返すリンク<textarea readonly rows="3"></textarea></label>
      <div><button id="copy">コピー</button><button id="share">共有</button><button id="cancel-join">取り消す</button></div>
      <p>ホストが招待したブラウザで返信リンクを開き、参加を許可するとつながります。送信後はこのページに戻ってください。</p>
    </section>
    <p role="status"></p>
    <p>左側で移動、右側で視点をドラッグ。鋏はタップで保持・解除。PC は WASD・Q / E 長押し・F で作業・G で掘る／盛る・Space で泳ぎます。</p>
    <a href="aquarium.html?coop=join">別の招待を使う</a>
  </main>
  <div id="lagoon" hidden>
    <video autoplay muted playsinline></video>
    <div id="steer"><i hidden></i></div>
    <div id="look"><i hidden></i></div>
    <div id="readout">
      <div><strong id="species"></strong> <small id="signal">接続中</small></div>
      <output>映像を待っています…</output>
      <div id="diet"><meter min="0" max="1" value="0"></meter><span></span></div>
    </div>
    <nav>
      <button id="focus" aria-pressed="false">集中</button>
      <button id="out" aria-label="遠く">−</button><button id="in" aria-label="近く">＋</button>
      <button id="speak">声</button><button id="help" aria-label="水槽と操作方法">水槽・？</button><button id="exit">退出</button>
    </nav>
    <section id="build" hidden><button id="attach"></button><button id="next">次へ</button></section>
    <p id="feedback" hidden></p>
    <section class="precision" id="left-pad"><button id="raiseL">左腕 ↕<small>ひねり ↔</small></button></section>
    <section class="precision" id="right-pad"><button id="raiseR">右腕 ↕<small>ひねり ↔</small></button></section>
    <div id="left-tools">
      <button id="run">走る</button><button id="show">構え</button><button id="bury" hidden>潜砂</button>
      <button id="molt" hidden>脱皮</button>
    </div>
    <aside>
      <button id="left">左鋏</button><button id="right">右鋏</button>
      <button id="work">掘る</button><button id="jump">泳ぐ</button>
      <button id="tool">盛るへ</button><button id="eat">食べる</button>
    </aside>
    <dialog class="crab-room" id="call">
      <header><strong>声とゲーム音</strong><button>閉じる</button></header>
      <label>ゲーム音量<input type="range" id="game-level"></label>
    </dialog>
    <dialog class="crab-room" id="guide">
      <header><strong>水槽と操作方法</strong><button>閉じる</button></header>
      <p>左半分で歩き、右半分で視点を動かします。鋏はタップで保持・解除。「掘る」と「食べる」「構え」は長押し。成長に必要な栄養は左上に表示します。</p>
      <section id="destinations" hidden></section>
      <p>パッド　左で移動、右で視点。LT・RT で握り、A で泳ぐ、RB で走る。X で砂、RB＋X で食事。Y で砂の切替か工作、R3 で次の候補。View 長押しで固有動作、L3 長押しで潜砂。B で集中、左右のスティックで両腕、LB・RB と合わせて高さと手首。Menu でこの画面。</p>
      <button id="camera">視点を切り替える（${label('V')}）</button>
      <p>集中中は左右の画面でそれぞれの腕を動かせます。腕のボタンを上下にずらして高さを、左右にずらして手首を調整します。</p>
      <p>PC　移動 ${label('WASD')}、鋏 ${label('QE')}、作業 ${label('F')}、切替 ${label('G')}、食事 ${label('J')}、構え・固有動作 ${label('Y')}、潜砂 B、工作 U / O、集中 Tab。</p>
      <p>集中中　左腕 ${label('WASD')}・右腕 矢印、持ち上げ ${label('QE')}・PageDown / PageUp、ひねり ${label('ZX')}・${label('N')} M、握る 左Shift・Enter。</p>
    </dialog>
  </div>`;
const get = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const form = get('main'), stage = get('#lagoon'), notice = get('[role=status]');
const video = get<HTMLVideoElement>('video'), output = get('output');
const [invite, reply] = document.querySelectorAll('textarea');
const choice = get<HTMLSelectElement>('select'), answer = get<HTMLButtonElement>('#answer');
for (const [id, name] of Object.entries(bodies)) choice.add(new Option(name, id));
let roster: Traveler[] = [];
let trip: Trip | undefined, travel: RTCDataChannel | undefined;
const loadCrabs = get<HTMLButtonElement>('#load-crabs');
const selected = () => choice.value.startsWith('own-') ? roster[Number(choice.value.slice(4))] : undefined;
loadCrabs.onclick = async () => {
  loadCrabs.disabled = true;
  try {
    const [{SaveStore,WORLD_SLOTS},{candidates,sourceName}] = await Promise.all([import('../AquaSave'),import('./Visit')]);
    const slots = [...WORLD_SLOTS,'coop','habitats'] as const;
    const list = (await Promise.all(slots.map(async slot=>{
      try { return candidates(await SaveStore.departure(slot),slot); } catch { return []; }
    }))).flat();
    if (choice.disabled) return;
    roster = list;
    choice.querySelector('optgroup')?.remove();
    const group = document.createElement('optgroup');
    group.label = '自分のカニ';
    roster.forEach(({slot,crab:c},i)=>group.append(new Option(
      sourceName(slot)+' ・ '+c.name+' ・ '+(c.species?bodies[c.species]:c.juv?'サワガニ幼体':'サワガニ 脱皮'+c.molts+'回'),'own-'+i)));
    if (list.length) {
      choice.prepend(group);
      choice.value = 'own-0';
      notice.textContent = '';
    } else notice.textContent = '連れていける記録が見つかりません。自分の水槽で一度保存するか、貸し出しのカニを選んでください。';
    describeBody();
  } catch { notice.textContent = '保存先を読めません。貸し出しのカニで参加できます。'; }
  finally { loadCrabs.disabled = false; }
};
const traits: Record<Body,string> = {
  swimmer:'後脚のパドルで泳ぎ、砂地で潜れます。', box:'鋏をそろえて防御し、砂に隠れます。',
  sponge:'軽い物を後脚で背負えます。', mosaic:'太い鋏を甲羅に収めて守ります。', giant:'右の大鋏で砕きます。',
  adult: '最初の共同運搬におすすめ。左鋏で棒を挟んでみましょう。',
  young: '狭いすき間を通れる幼体。砂地で休んで栄養を取り、脱皮で大きくなれます。',
  large: '成体から3回脱皮。長い腕と力を活かして重い物を支えます。',
  shore: '歩脚で踏ん張って重い物の引きに耐えます。鋏を使いながら支えられます。',
  fiddler: '右の大鋏と左の小鋏を使い分けます。構えると招きます。',
  soldier: '小型で狭い場所に入れます。静かな砂地で採餌や潜砂ができます。',
};
const scans: Partial<Record<Body,string>> = {
  swimmer:'b0a61a9b9e654739acc43a18ac7b9129', box:'01ccc4a955334f30b3529555d27d71c6', sponge:'6d53b6fe69ff4f88afa40658e022e3b2',
  shore: '7fead18e47bc467a9a91f933ac807b26', fiddler: '290ed6a2d8b74bf491662aad3ecb0465', soldier: '24c2366329c64f5f9b0158cb0562b17d',
};
function describeBody() {
  const own = selected();
  const id = own ? own.crab.species ?? (own.crab.juv?'young':'adult') : choice.value as Body;
  get('#policy').textContent = own
    ? '再開を外すとホストのそばに合流。名前・姿・能力・識別情報を相手に送ります。自分の水槽を閉じて参加してください。旅の栄養と活動は次に自宅を開くと反映します。脱皮・繁殖は自宅で。死亡・負傷・持ち物は持ち帰りません。'
    : '貸し出しのカニは同じ世界の同じ枠で成長を共有します。再開を外すとホストのそばに合流します。';
  get('#trait').textContent = traits[id];
  get('#credit').hidden = !scans[id];
  if (scans[id]) get<HTMLAnchorElement>('#credit a').href = 'https://sketchfab.com/3d-models/'+scans[id];
}
choice.onchange = describeBody;
try {
  const recent = localStorage.getItem('crab:last-body');
  if (recent && Object.hasOwn(bodies, recent)) choice.value = recent;
} catch { /* Preferences may be disabled. */ }
describeBody();
shareCode(reply, get('#copy'), get('#share'));
if (location.hash) {
  invite.value = location.href;
  history.replaceState(null, '', location.pathname + location.search);
}
const network = get('#network');
const fast = get<HTMLInputElement>('#fast input');
const autoReply = () => !get('#fast').hidden && fast.checked;
function updateAction() { answer.textContent = autoReply() ? '参加をリクエスト' : '返信リンクを作る'; }
fast.onchange = updateAction;
const check = async () => {
  try {
    const raw = invite.value;
    const short = readShort(raw);
    const signal = short ?? await unpack(raw, 'offer');
    if (raw !== invite.value) return;
    for (const o of choice.options) {
      if (o.value.startsWith('own-')) continue;
      o.disabled = !!signal.taken?.includes(o.value as Body);
      o.textContent = bodies[o.value as Body]+(o.disabled ? '（参加中）' : '');
    }
    if (choice.selectedOptions[0]?.disabled) choice.value = [...choice.options].find(o=>!o.disabled)?.value ?? '';
    describeBody();
    get('#fast').hidden = !signal.auto;
    fast.disabled = !!short;
    if (short) fast.checked = true;
    updateAction();
    network.textContent = short ? '短い招待です。参加を押すと ntfy.sh で接続情報を交換し、Google の STUN を使います。' : signal.internet ? 'この招待は接続先の確認に Google の STUN を使います。' : '同じ Wi-Fi 向けの招待です。';
  } catch { network.textContent = ''; get('#fast').hidden = true; updateAction(); }
};
invite.oninput = check;
void check();

let joining: AbortController | undefined;
let recovery: Recovery | undefined;
let peer: RTCPeerConnection | null = null, sendTimer = 0, expiry = 0;
let channel: RTCDataChannel | null = null, seq = 0;
let controls = stop(), lastStatus = 0, ticket = 0;
const build = get('#build');
const call = get<HTMLDialogElement>('#call'), sound = new GuestSound();
const game = get<HTMLInputElement>('#game-level');
game.value = String(sound.audio.prefs.muted ? 0 : Math.round(sound.audio.prefs.volume*100));
game.oninput = () => { sound.audio.setMuted(false); sound.audio.setVolume(+game.value/100); };
let sender: RTCRtpSender | undefined, input: ReturnType<typeof remoteInput> | undefined;
const panel = new VoicePanel(track => {
  const current = sender;
  if (current) void current.replaceTrack(track).catch(()=>{
    if (track && current === sender) panel.stop('音声を送信できません。');
  });
}, live => {
  get('#speak').classList.toggle('talking',live);
  get('#speak').textContent = live ? '声 ON' : '声';
});
call.append(panel.panel);
get('#speak').onclick = () => { relax(); call.showModal(); };
get('#call header button').onclick = () => call.close();
function cycleCamera() { if (!controls.focus) { controls.camera++; send(); } }
get('#camera').onclick = () => { cycleCamera(); guide.close(); };
function workbench(next: boolean) {
  if (!ticket || build.hidden || (!next && get<HTMLButtonElement>('#attach').disabled)) return;
  controls.action = next ? -ticket : ticket;
  send();
}
get('#attach').onclick = () => workbench(false);
get('#next').onclick = () => workbench(true);
const keys = new Set<string>();
const pad = new GuestPad(padSettings);
let lastSent = '', sentAt = 0, lastFrame = 0;
const send = () => {
  if (channel?.readyState !== 'open' || channel.bufferedAmount > 1200) return;
  const key = (code: string) => Number(keys.has(code));
  const f = controls.focus;
  const snapshot = { ...controls, effect: +panel.effect.value,
    voice: panel.levels.map(n=>Math.round(n*Number(panel.volume.value)/100)), away: document.hidden,
    x: controls.x + key('KeyD')-key('KeyA'), y: controls.y + key('KeyW')-key('KeyS'),
    left: controls.left || keys.has(f ? 'ShiftLeft' : 'KeyQ'), right: controls.right || keys.has(f ? 'Enter' : 'KeyE'),
    rx: controls.rx + key('ArrowRight')-key('ArrowLeft'), ry: controls.ry + key('ArrowUp')-key('ArrowDown'),
    liftL: controls.liftL + key('KeyE')-key('KeyQ'), liftR: controls.liftR + key('PageUp')-key('PageDown'),
    rollL: controls.rollL + key('KeyX')-key('KeyZ'), rollR: controls.rollR + key('KeyM')-key('KeyN'),
    run: controls.run || keys.has('ShiftLeft') || keys.has('ShiftRight'),
    eat: controls.eat || keys.has('KeyJ'), show: controls.show || keys.has('KeyY'), bury: controls.bury || keys.has('KeyB'),
    jump: controls.jump || keys.has('Space'), work: controls.work || keys.has('KeyF') };
  pad.apply(snapshot);
  const compact = JSON.stringify(snapshot, (_,v) => typeof v === 'number' ? Math.round(v*1000)/1000 : v);
  const now = performance.now();
  if (compact === lastSent && !snapshot.dx && !snapshot.dy && !snapshot.zoom && now-sentAt < 130) return;
  sentAt = now;
  lastSent = compact;
  channel.send('{"seq":' + (++seq) + ',' + compact.slice(1));
  controls.dx = controls.dy = controls.zoom = 0;
};
function end(note: string) {
  if (trip) {
    note += ' 帰還先は自分の水槽です。次に開くと受信済みの経験を確認できます。';
    trip.release();
    trip = undefined;
  }
  travel = undefined;
  get('#destinations').hidden = true;
  get('#destinations').replaceChildren();
  loadCrabs.disabled = false;
  get<HTMLButtonElement>('#exit').disabled = false;
  recovery?.stop();
  recovery = undefined;
  joining?.abort();
  joining = undefined;
  choice.disabled = invite.disabled = false;
  clearInterval(sendTimer);
  clearTimeout(expiry);
  const old = peer;
  peer = channel = null;
  panel.roster([]);
  panel.stop();
  sound.stop();
  input?.close();
  input = sender = undefined;
  if (call.open) call.close();
  old?.close();
  video.srcObject = null;
  stage.hidden = true;
  stage.classList.remove('precision-mode');
  get('#focus').textContent = '集中';
  get('#focus').setAttribute('aria-pressed', 'false');
  get('#molt').hidden = get('#feedback').hidden = true;
  get('#signal').textContent = '接続中';
  get('#left').classList.remove('held');
  get('#right').classList.remove('held');
  if (guide.open) guide.close();
  lastFrame = 0;
  lastSent = '';
  form.hidden = false;
  get('#answer-box').hidden = true;
  get('#offer').hidden = false;
  notice.textContent = note;
  answer.disabled = false;
  keys.clear();
  pad.reset();
  controls = stop();
  build.hidden = true;
  ticket = 0;
  for (const el of stage.querySelectorAll('.on')) el.classList.remove('on');
  get('#work').textContent = '掘る';
  get('#tool').textContent = '盛るへ';
}

answer.onclick = async () => {
  answer.disabled = true;
  const request = joining = new AbortController();
  get('#answer-box').hidden = true;
  sound.audio.unlock();
  notice.textContent = '接続先を調べています…';
  try {
    const short = readShort(invite.value);
    loadCrabs.disabled = choice.disabled = invite.disabled = true;
    const raw = short ? await requestOffer(short.id,request.signal) : invite.value;
    const signal = await unpack(raw,'offer');
    if (request.signal.aborted) return;
    if (short && (short.id !== signal.id || !signal.auto)) throw Error('招待が一致しません。');
    if (signal.taken?.includes(choice.value as Body)) throw Error('参加中のカニです。別のカニを選んでください。');
    const own = selected();
    const body:SeatId | undefined = own ? travelSeats.find(k=>!signal.taken?.includes(k)) : choice.value as Body;
    if (!body) throw Error('満員です。空きができてから招待を受け取ってください。');
    if (own) {
      const [{SaveStore},{Trip,reserve,candidates}] = await Promise.all([import('../AquaSave'),import('./Visit')]);
      const release = await reserve(own.crab.world,false);
      try {
        const fresh = candidates(await SaveStore.departure(own.slot),own.slot).find(t=>t.crab.individual===own.crab.individual);
        if (request.signal.aborted) { release(); return; }
        if (!fresh || fresh.base!==own.base || fresh.crab.world!==own.crab.world || fresh.crab.owner!==own.crab.owner)
          throw Error('水槽が更新されました。「自分のカニを連れていく」から選び直してください。');
        trip = new Trip(fresh,release);
      } catch (e) { release(); throw e; }
    }
    const automatic = signal.auto && autoReply();
    const current = peer = createPeer(signal.internet);
    const species:Body = own ? own.crab.species ?? 'adult' : choice.value as Body;
    const fail = () => { if (peer === current) end('接続が終了しました。友人から新しい招待を受け取ってください。'); };
    current.onconnectionstatechange = () => {
      if (current !== peer) return;
      if (current.connectionState === 'disconnected') panel.stop('回線が途切れたためマイクを停止しました。');
      if (current.connectionState === 'failed' && !recovery) fail();
    };
    current.ontrack = e => {
      if (e.track.kind !== 'video' || current !== peer) return;
      if ('jitterBufferTarget' in e.receiver) {
        try { e.receiver.jitterBufferTarget = 45; } catch { /* Browser-managed delay. */ }
      }
      video.srcObject = new MediaStream([e.track]);
    };
    current.ondatachannel = ({ channel: data }) => {
      if (current===peer && data.label===tripChannel && !travel) {
        travel = data;
        const session = trip;
        const identify = () => { if (session && trip===session) data.send(JSON.stringify(session.t.crab)); };
        if (data.readyState==='open') identify(); else data.onopen = identify;
        data.onclose = fail;
        data.onmessage = e=>{
          if (current!==peer || trip!==session || typeof e.data!=='string' || e.data.length>16384) return;
          try {
            const msg = JSON.parse(e.data);
            if (Array.isArray(msg.routes)) {
              const section = get('#destinations');
              section.hidden = false;
              section.replaceChildren('水槽めぐり ・ 手ぶらで移動');
              const route = (name:string,i:number)=>{
                const b = document.createElement('button');
                b.textContent = String(name).slice(0,44);
                b.onclick = () => {
                  if (data.readyState==='open') data.send('go:'+i);
                  guide.close();
                };
                section.append(b);
              };
              msg.routes.slice(0,128).forEach(route);
              if (msg.routes.length>1) {
                section.append(document.createElement('br'),'共同作業 ・ 今いる水槽の世話');
                route('灯り切替',-1); route('＋1℃',-2); route('−1℃',-3);
              }
              return;
            }
            if (!session || e.data.length>1024) return;
            session.checkpoint(msg.earned);
            if (msg.done) end('退出しました。');
          } catch { end('旅の記録を保存できませんでした。空き容量を確認してください。'); }
        };
        return;
      }
      if (peer !== current || channel || data.label !== channelName) { data.close(); return; }
      channel = data;
      data.onclose = fail;
      data.onmessage = e => {
        if (peer !== current || typeof e.data !== 'string' || e.data.length > 2048) return;
        try {
          const m = JSON.parse(e.data);
          if (!Number.isSafeInteger(m.frame) || m.frame <= lastFrame) return;
          lastFrame = m.frame;
          if (automatic && !recovery && typeof m.key === 'string' && /^[a-f0-9]{32}$/.test(m.key))
            recovery = new Recovery(current,m.key,body);
          if (Array.isArray(m.peers)) {
            const others: Seat[] = (seats.slice(1) as SeatId[]).filter(id=>id!==body && m.peers.includes(id));
            panel.roster(['host',...others]);
          }
          sound.update(m);
          const delayed = seq - m.ack > 12;
          get('#signal').textContent = !m.editable ? '見学中 ・ 作業はホストが許可' : delayed ? '操作の応答待ち' : String(m.quality || '') + (m.rtt > 0 ? ' ・ '+m.rtt+' ms' : '');
          const level = m.stage < 0 ? '幼体 残り'+(-m.stage)+'回' : '脱皮 '+m.stage+'回';
          get('#diet span').textContent = (m.soft ? '硬化中' : m.need ? level : '') + '　栄養 '+m.nutrition+(m.need ? ' / '+m.need : '');
          const meter = get<HTMLMeterElement>('meter');
          meter.value = m.need ? m.nutrition/m.need : 1;
          meter.hidden = !m.need;
          get('#molt').hidden = !m.ready || !m.editable;
          get('#feedback').hidden = !m.message;
          get('#feedback').textContent = m.message || '';
          get('#left').classList.toggle('held', !!m.left);
          get('#right').classList.toggle('held', !!m.right);
          output.textContent = (m.shared ? '共同運搬中　' : '') + '左 ' + (m.left || '空') + '　右 ' + (m.right || '空') + '　砂 ' + (m.full ? '満杯' : m.sand);
          ticket = Number.isSafeInteger(m.ticket) ? m.ticket : 0;
          build.hidden = !ticket;
          const attach = get<HTMLButtonElement>('#attach');
          if (attach.textContent !== (m.label ?? '')) attach.textContent = m.label ?? '';
          attach.disabled = !!m.disabled;
          get('#next').hidden = !m.more;
          lastStatus = performance.now();
        } catch { /* Drop invalid status. */ }
      };
      const begin = () => {
        if (peer !== current || !stage.hidden) return;
        clearTimeout(expiry);
        form.hidden = true;
        get('#species').textContent = own ? own.crab.name+' ・ '+body.slice(-1) : bodies[species];
        const actions:Partial<Record<Body,string>> = {shore:'踏ん張る',soldier:'採餌',fiddler:'招き',swimmer:'遊泳',box:'防御',sponge:'背負う',mosaic:'守る',giant:'砕く'};
        get('#show').textContent = actions[species] ?? '構え';
        get('#bury').hidden = !['soldier','box','swimmer'].includes(species);
        try { if (!own) localStorage.setItem('crab:last-body',body); } catch { /* Optional preference. */ }
        stage.hidden = false;
        panel.roster(['host']);
        output.textContent = bodies[species] + ' ・ 映像を待っています…';
        void video.play().catch(() => { output.textContent = '画面をタップして再生'; });
        lastStatus = performance.now();
        send();
        sendTimer = window.setInterval(() => {
          pad.poll(controls.focus, guide.open ? guide : call.open ? call : null, id => {
            if (id === 'tool' && !build.hidden && ticket) workbench(false);
            else if (id === 'next') workbench(true);
            else if (id === 'camera') cycleCamera();
            else if (id !== 'tool' || !controls.focus) get('#'+id).click();
          });
          send();
          if (performance.now()-lastStatus > 2500) {
            recovery?.check(performance.now()-lastStatus);
            if (get('#speak').classList.contains('talking')) panel.stop();
            output.textContent = '再接続中… ホストの画面を開いたままお待ちください';
          }
          if (!document.hidden && performance.now()-lastStatus > 45000) fail();
        }, 30);
      };
      data.onopen = begin;
      if (data.readyState === 'open') begin();
    };
    await current.setRemoteDescription(signal.description);
    if (peer !== current) return;
    const audio = current.getTransceivers().find(t=>t.receiver.track.kind==='audio');
    if (audio) {
      audio.direction = 'sendrecv';
      sender = audio.sender;
      const ctx = sound.audio.ctx;
      if (ctx) try {
        input = remoteInput(ctx,audio.receiver.track);
        input.source.connect(ctx.destination);
      } catch { get('#speak').textContent = '音声なし'; }
    }
    const code = await pack({ id: signal.id, internet: signal.internet, auto: automatic, description: await describe(current), body, resume: get<HTMLInputElement>('#resume').checked });
    if (peer !== current) return;
    reply.value = returnUrl(code);
    deliver(signal.id, reply.value, () => {
      if (current === peer) notice.textContent = 'このブラウザのホストに返信しました。参加許可を待っています。';
    });
    notice.textContent = '';
    get('#offer').hidden = true;
    get('#answer-box').hidden = false;
    get('#copy').textContent = 'コピー';
    expiry = window.setTimeout(fail, 600000);
    if (automatic) {
      notice.textContent = '参加をリクエスト中…';
      try {
        await postSignal(signal.id,code);
        if (current === peer) notice.textContent = '返信を送信しました。ホストの許可を待っています。届かない時は上のリンクを送ってください。';
      } catch {
        if (current === peer) notice.textContent = '自動返信ができません。上のリンクを送ってください。';
      }
    }
  } catch (e) { if (request === joining) end((e as Error).message); }
};
// A second invitation can navigate an already open guest tab by changing only the fragment.
window.addEventListener('hashchange', () => {
  if (!location.hash || channel) return;
  end('');
  invite.value = location.href;
  history.replaceState(null, '', location.pathname + location.search);
  void check();
});
get('#cancel-join').onclick = () => end('参加を取り消しました。');
get('#exit').onclick = () => {
  if (!trip || travel?.readyState!=='open') return end('退出しました。世界はホストに残ります。');
  const session = trip;
  get<HTMLButtonElement>('#exit').disabled = true;
  travel.send('return');
  setTimeout(()=>{ if (trip===session) end('退出しました。'); },2000);
};
window.addEventListener('pagehide', () => end('再参加には新しい招待が必要です。'));
stage.addEventListener('pointerdown', () => { if (video.paused) void video.play().catch(() => {}); });
const guide = get<HTMLDialogElement>('#guide');
for (const [id,label] of [['molt','脱皮する'],['speak','声とゲーム音'],['exit','退出']]) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => { guide.close(); get('#'+id).click(); };
  b.dataset.action = id;
  guide.append(b);
}
get('#help').onclick = () => {
  relax();
  guide.querySelector<HTMLElement>('[data-action=molt]')!.hidden = get('#molt').hidden;
  guide.showModal();
};
get('#guide header button').onclick = () => guide.close();
get('#focus').onclick = () => {
  const active = !controls.focus;
  relax(false);
  controls.focus = active;
  stage.classList.toggle('precision-mode', active);
  get('#focus').classList.toggle('on', active);
  get('#focus').setAttribute('aria-pressed', String(active));
  get('#focus').textContent = active ? '通常へ' : '集中';
  send();
};
window.addEventListener('keydown', e => {
  if (stage.hidden || guide.open || call.open || e.metaKey || e.ctrlKey || e.altKey) return;
  if (['Tab','Space','Enter','PageUp','PageDown'].includes(e.code) || e.code.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  const code = map[e.code] ?? e.code;
  if (code === 'Escape') get(controls.focus ? '#focus' : '#help').click();
  else if (code === 'KeyV') cycleCamera();
  else if (e.code === 'KeyU' || e.code === 'KeyO') workbench(e.code === 'KeyO');
  else if (code === 'KeyG' && !controls.focus) get('#tool').click();
  else if (e.code === 'Tab') get('#focus').click();
  else keys.add(code);
  send();
});
window.addEventListener('keyup', e => { if (keys.delete(map[e.code] ?? e.code)) send(); });
for (const name of ['left','right','run'] as const) {
  const button = get('#' + name);
  button.onclick = () => {
    controls[name] = !controls[name];
    button.classList.toggle('on', controls[name]);
    send();
  };
}
get('#molt').onclick = () => {
  controls.molt = true;
  send();
  window.setTimeout(() => { controls.molt = false; send(); }, 350);
};
get('#tool').onclick = () => {
  controls.fill = !controls.fill;
  get('#work').textContent = controls.fill ? '盛る' : '掘る';
  get('#tool').textContent = controls.fill ? '掘るへ' : '盛るへ';
  send();
};
get('#out').onclick = () => { controls.zoom++; send(); };
get('#in').onclick = () => { controls.zoom--; send(); };
stage.onwheel = e => { if (!guide.open) controls.zoom += Math.sign(e.deltaY); };
function relax(transmit: boolean | Event = true) {
  keys.clear();
  pad.reset();
  controls = { ...stop(), camera: controls.camera, left: controls.left, right: controls.right, fill: controls.fill, focus: controls.focus };
  for (const i of stage.querySelectorAll('i')) i.hidden = true;
  for (const name of ['work','jump','run','show','bury','eat','raiseL','raiseR']) get('#'+name).classList.remove('on');
  if (transmit) send();
}
window.addEventListener('blur', relax);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) relax();
  else {
    lastStatus = performance.now();
    send();
    if (video.srcObject && video.paused) void video.play().catch(() => {});
  }
});
for (const name of ['steer','look','work','jump','eat','show','bury','raiseL','raiseR'] as const) {
  const el = get('#'+name);
  const stick = el.querySelector('i');
  let x = 0, y = 0, pointer = -1;
  el.onpointerdown = e => {
    if (pointer !== -1 && el.hasPointerCapture(pointer)) return;
    el.setPointerCapture(pointer = e.pointerId);
    x = e.clientX; y = e.clientY;
    if (stick && (name === 'steer' || controls.focus)) {
      stick.style.transform = '';
      stick.style.left = x+'px';
      stick.style.top = y+'px';
      stick.hidden = false;
    } else if (name !== 'look' && name !== 'steer') {
      if (name !== 'raiseL' && name !== 'raiseR') controls[name] = true;
      el.classList.add('on');
      send();
    }
  };
  el.onpointermove = e => {
    if (e.pointerId !== pointer || document.hidden) return;
    const dx = e.clientX-x, dy = e.clientY-y;
    const length = Math.max(46, Math.hypot(dx,dy)), u = dx/length, v = -dy/length;
    if (name === 'steer' || name === 'look' && controls.focus) {
      if (name === 'steer') { controls.x = u; controls.y = v; }
      else { controls.rx = u; controls.ry = v; }
      stick!.style.transform = `translate(${u*38}px,${-v*38}px)`;
    } else if (name === 'look') {
      controls.dx += dx;
      controls.dy += dy;
      x = e.clientX; y = e.clientY;
    } else if (name === 'work') {
      controls.aimX = u; controls.aimY = v;
    } else if (name === 'raiseL') { controls.liftL = v; controls.rollL = u; }
    else if (name === 'raiseR') { controls.liftR = v; controls.rollR = u; }
  };
  el.onlostpointercapture = e => {
    if (e.pointerId !== pointer) return;
    pointer = -1;
    if (stick) stick.hidden = true;
    if (name === 'steer') controls.x = controls.y = 0;
    else if (name === 'look') controls.rx = controls.ry = 0;
    else if (name === 'raiseL') controls.liftL = controls.rollL = 0;
    else if (name === 'raiseR') controls.liftR = controls.rollR = 0;
    else {
      controls[name] = false;
      if (name === 'work') controls.aimX = controls.aimY = 0;
    }
    el.classList.remove('on');
    send();
  };
}
