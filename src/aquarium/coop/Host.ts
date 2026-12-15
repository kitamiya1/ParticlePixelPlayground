import type { RenderSettings } from '../../settings';
import type { AquariumRenderer } from '../AquariumRenderer';
import { SAND } from '../AquariumDig';
import { Stream } from './Stream';
import { workshopHome, maxGuests, mailbox, isTravel, seatLabel, tripChannel, channelName, createPeer, describe, hostMode, joinUrl, pack, Receiver, shareCode, unpack, type SeatId } from './Link';
import { passport, type Passport } from './Visit';
import type { Partner } from './Partner';
import type { CrabController } from '../CrabController';
import type { AquaCamera } from '../AquaCamera';
import type { AquariumWorld } from '../AquariumWorld';
import { VoicePanel, stereo } from './Voice';
import { Spatial } from './Spatial';
import { listen, postSignal, shortCode } from './AutoReply';
import { Recovery, secret } from './Recovery';
import './coop.css';

interface Session {
  recovery?: Recovery;
  key?: string;
  pc: RTCPeerConnection;
  channel: RTCDataChannel;
  stream: Stream;
  receiver: Receiver;
  lastPacket: number;
  serial: number;
  nextStatus: number;
  trip?: RTCDataChannel;
  shared: boolean;
  row: HTMLElement;
  state: HTMLElement;
}

const failed = '直接接続できません。別の Wi-Fi かモバイル回線で新しい招待を試してください。';

export function installRoom(menu: HTMLElement, prepare: (body: SeatId, resume: boolean, visitor?:Passport) => Promise<() => Partner>,
  leave: (partner: Partner) => void, toast: (text: string) => void,
  scene: { release: () => void; members: Partner[]; crab: CrabController; camera: AquaCamera; world: AquariumWorld;
    visits: { routes:string[]; visitWith:(c:CrabController,index:number,edit:boolean)=>string } | null }) {
  const trial = new URLSearchParams(location.search).get('trial');
  const button = document.createElement('button');
  button.className = 'menu-btn coop';
  button.textContent = '招待';
  menu.append(button);
  const dialog = document.createElement('dialog');
  dialog.className = 'crab-room';
  dialog.innerHTML = `
    <header><strong>みんなの水槽</strong><button aria-label="閉じる">×</button></header>
    <p>${workshopHome ? 'この工作机とカニの成長は、水槽とは別にこの端末に保存します。' : trial ? '協力用の試し場です。工作や配置は再読み込みで元に戻ります。' : hostMode ? '以前の協力用の水槽をこの端末に保存します。' : '今遊んでいる世界に招きます。地形や工作の変更はこの水槽に残ります。'}</p>
    <section id="participants"></section>
    <div id="network-options">
      <label id="auto-reply"><input type="checkbox"> 短い招待・自動返信・回線復旧を使う</label>
      <small>任意。ntfy.sh に暗号化した接続情報を送ります。手動でも返信できます。</small>
      <details id="relay">
        <summary>直結できないとき ・ 手持ちの TURN</summary>
        <small>信頼する中継先と短期の認証情報をお持ちの場合のみ。契約先の通信料に注意。認証情報は保存・共有しません。</small>
        <label>中継先<input autocomplete="off" placeholder="turns:example.org:5349"></label>
        <label>利用者名<input autocomplete="off"></label>
        <label>一時パスワード<input type="password" autocomplete="off"></label>
      </details>
    </div>
    <section id="invite">
      <p>信頼できる友人とだけ交換してください。相手に IP アドレスが伝わる場合があります。送る映像は友人のカニの視点だけです。</p>
      <label><input type="checkbox" checked> 別の回線でも試す（Google の STUN を使用）</label>
      <p>友人を1人ずつ招待できます。合計${maxGuests+1}人まで。</p>
      <button class="sea" id="issue">招待リンクを作る</button>
    </section>
    <section id="exchange" hidden>
      <label>1　このリンクを友人1人に送る<textarea readonly rows="2" aria-label="招待リンク"></textarea></label>
      <div><button id="copy">コピー</button><button id="share">共有</button><button id="manual" hidden>長いリンクに戻す</button></div>
      <label>2　自動返信を待つか、友人の返信をここに貼る<textarea rows="2" maxlength="49152" autocomplete="off" spellcheck="false" aria-label="返信コード"></textarea></label>
      <label><input type="checkbox" id="allow-work" ${hostMode?'checked':''}> 共同作業を許可する</label>
      <small>オフなら移動と見学のみ。オンにすると掘削・把持・食事・工作ができます。参加後も変更できます。</small>
      <button class="sea" id="accept">この友人と遊ぶ</button>
    </section>
    <label id="stream-mode">友人への映像　<select aria-label="配信画質">
      <option value="-1">自動調整</option><option value="0">節約 ・ 15 fps</option>
      <option value="1">標準 ・ 24 fps</option><option value="2">高画質 ・ 30 fps</option>
    </select></label>
    <p role="status"></p>
    <section id="conversation" hidden></section>
    <button id="end" hidden>招待を取り消す</button>
    <p>${trial === 'machines' ? '電池を右鋏で挟み、工作ボタン（U）で固定。友人は車体の近くで正転を選べます。' :
      trial ? '左右の鋏で別々の把持点を操作できます。' :
      '共同作業では、別々の鋏で同じ物を挟んで一緒に運べます。'}
      ホストの画面は開いたままにしてください。</p>
    <p><a href="aquarium.html?coop=host${trial ? '' : '&trial=machines&home=1'}">${trial ? '保存できる協力用の水槽へ' : 'みんなの工作机へ（別に保存）'}</a></p>
    <footer><a href="aquarium.html">一人用に戻る</a><a href="${joinUrl}">招待から参加</a></footer>`;
  const find = <T extends HTMLElement = HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  document.body.append(dialog);
  find('header button').onclick = () => dialog.close();
  dialog.onkeydown = e => e.stopPropagation();
  const open = () => { scene.release(); dialog.showModal(); };
  button.onclick = open;
  const allow = find<HTMLInputElement>('#allow-work');
  if (!hostMode) find('footer a').remove();
  const issue = find<HTMLButtonElement>('#issue'), accept = find<HTMLButtonElement>('#accept');
  const end = find('#end'), status = find('[role=status]');
  const [invite, reply] = dialog.querySelectorAll('textarea');
  shareCode(invite, find('#copy'), find('#share'));
  const { members, crab, camera, world } = scene;
  const live = new Map<Partner,Session>();
  const mode = find<HTMLSelectElement>('#stream-mode select');
  const auto = find<HTMLInputElement>('#auto-reply input');
  const internet = find<HTMLInputElement>('#invite input');
  const rows = find('#participants');
  mode.onchange = () => live.forEach(s => s.stream.setMode(Number(mode.value)));
  let ctx: AudioContext | undefined, mix: Spatial | undefined;
  let cancel: (() => void) | undefined;
  window.addEventListener('pointerdown',() => {
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(()=>{});
  },{passive:true});
  const panel = new VoicePanel(track => mix?.source('host',track), on => {
    button.classList.toggle('talking',on);
    button.title = on ? 'マイク ON ・ 仲間と通話中' : '招待・通話設定';
  });
  find('#conversation').append(panel.panel);
  const refresh = () => {
    const full = live.size >= maxGuests;
    find('#invite').hidden = !!cancel || full;
    find('#network-options').hidden = !!cancel || full || !internet.checked;
    find('#exchange').hidden = end.hidden = !cancel;
    find('#conversation').hidden = !live.size;
    issue.disabled = false;
    if (!cancel) accept.disabled = false;
    button.textContent = live.size ? (live.size+1)+'人・声' : '招待';
    panel.roster(members.map(p=>p.body));
  };
  internet.onchange = refresh;
  const drop = (p: Partner, note: string) => {
    const s = live.get(p);
    if (!s) return;
    live.delete(p);
    members.splice(members.indexOf(p),1);
    s.recovery?.stop();
    mix?.leave(p.body);
    s.row.remove();
    s.channel.close();
    s.pc.close();
    s.stream.close();
    leave(p);
    if (!live.size) panel.stop();
    toast(p.label+' が退出しました');
    status.textContent = note;
    refresh();
  };
  const tick = () => {
    const now = performance.now();
    for (const [p,s] of live) {
      if (s.trip?.readyState==='open' && s.trip.bufferedAmount<1024)
        s.trip.send(JSON.stringify({earned:p.earned}));
      const gap = now-s.lastPacket;
      if (gap > 45000) { drop(p,'応答がありません。もう一度招待してください。'); continue; }
      if (!s.receiver.away) s.recovery?.check(gap);
      const state = gap > 2000 ? '再接続中' : s.receiver.away ? '離席中' :
        s.stream.label + (s.stream.rtt ? ' ・ '+s.stream.rtt+' ms' : '');
      s.state.textContent = p.label+'　'+state;
    }
  };
  let timer = window.setInterval(tick,1000);
  window.addEventListener('pageshow', e => { if (e.persisted) timer = window.setInterval(tick,1000); });
  end.onclick = () => cancel?.();
  window.addEventListener('pagehide', () => {
    cancel?.();
    dialog.querySelectorAll<HTMLInputElement>('#relay input').forEach(field=>field.value='');
    for (const p of [...members]) drop(p,'');
    clearInterval(timer);
    void ctx?.close();
    ctx = mix = undefined;
  });
  issue.onclick = async () => {
    if (cancel || live.size >= maxGuests) return;
    issue.disabled = true;
    allow.checked = hostMode;
    status.textContent = '接続先を調べています…';
    const online = internet.checked, relay = online && auto.checked;
    let pc: RTCPeerConnection | undefined, stream: Stream | undefined;
    let box: BroadcastChannel | null = null, unsubscribe: (()=>void) | undefined;
    let expiry = 0, timeout = 0;
    const finish = (note = '', joined = false) => {
      if (cancel !== finish) return;
      cancel = undefined;
      accept.onclick = null;
      find<HTMLButtonElement>('#manual').onclick = null;
      clearTimeout(expiry);
      clearTimeout(timeout);
      box?.close();
      unsubscribe?.();
      if (!joined) { pc?.close(); stream?.close(); }
      invite.value = reply.value = '';
      find('#copy').textContent = 'コピー';
      status.textContent = note;
      refresh();
    };
    cancel = finish;
    try {
      const [url, user, pass] = dialog.querySelectorAll<HTMLInputElement>('#relay input');
      const urls = url.value.trim(), username = user.value.trim(), credential = pass.value;
      const turn = online && !!(urls || username || credential);
      if (turn && (!/^turns?:[^\s@/]+$/i.test(urls) || !username || !credential))
        throw Error('TURN の中継先、利用者名、一時パスワードをすべて入力するか、空欄にしてください。');
      const peer = pc = createPeer(online,turn ? {urls,username,credential} : undefined);
      const video = stream = new Stream(peer, document.querySelector<HTMLCanvasElement>('canvas#view')!);
      video.setMode(Number(mode.value));
      const audio = peer.addTransceiver('audio', { direction:'sendrecv' });
      const channel = peer.createDataChannel(channelName,{ ordered:false, maxRetransmits:0 });
      const id = secret();
      const description = await describe(peer);
      const hasRelay = description.sdp?.includes(' typ relay');
      const taken = members.map(p=>p.body);
      const code = await pack({ id, internet:online, auto:relay, taken, description });
      if (cancel !== finish) return;
      const receive = async (text: string) => {
        if (accept.disabled || cancel !== finish || typeof text !== 'string' || text === 'received') return;
        try {
          const response = await unpack(text,'answer');
          if (accept.disabled || cancel !== finish || response.id !== id || response.internet !== online) return;
          reply.value = text;
          status.textContent = seatLabel(response.body!)+' から返信が届きました。';
          if (!dialog.open) open();
          accept.focus();
          box?.postMessage('received');
        } catch { /* Unrelated response. */ }
      };
      box = mailbox(id);
      if (box) box.onmessage = e => void receive(e.data);
      const base = new URL(joinUrl,location.href).href+'#';
      const manual = find('#manual');
      const longLink = () => {
        manual.hidden = true;
        invite.value = base+code;
        find('#copy').textContent = 'コピー';
      };
      manual.onclick = longLink;
      longLink();
      refresh();
      accept.disabled = false;
      status.textContent = (turn && !hasRelay ? '中継先が応答しないため直結のみです。' : '')+'招待は1回限り、10分間有効です。';
      expiry = window.setTimeout(()=>finish('招待の期限が切れました。'),600000);
      if (relay) {
        const offline = () => {
          if (cancel !== finish || reply.value) return;
          longLink();
          status.textContent = '長いリンクを送り直し、返信を貼ってください。';
        };
        let requests = 0;
        void listen(id, signal => {
          if (cancel !== finish) return;
          if (signal === 'request' && ++requests <= 3) void postSignal(id,'offer:'+code).catch(offline);
          else if (!signal.startsWith('offer:')) void receive(signal);
        },offline,()=>{
          if (cancel !== finish || code.length > 3030 || reply.value || find('#copy').textContent !== 'コピー') return;
          invite.value = base+shortCode(id,taken);
          manual.hidden = false;
        }).then(close=>{
          if (cancel === finish) unsubscribe = close; else close();
        }).catch(offline);
      }
      let member: Partner | undefined;
      const closed = (note: string) => { if (member) drop(member,note); else finish(note); };
      channel.onclose = () => closed('通信が終了しました。もう一度招待できます。');
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'failed' && !(member && live.get(member)?.recovery)) closed(failed);
      };
      accept.onclick = async () => {
        if (accept.disabled || cancel !== finish) return;
        accept.disabled = true;
        try {
          // Unlock inside the gesture, without requesting microphone permission.
          try {
            if (!ctx && window.AudioContext) { ctx = new AudioContext(); mix = new Spatial(ctx,world); }
            void ctx?.resume().catch(()=>{});
          } catch { toast('音声なしで接続します'); }
          const answer = await unpack(reply.value,'answer');
          if (cancel !== finish) return;
          if (answer.id !== id || answer.internet !== online) throw Error('別の招待への返信です。');
          if (members.some(p=>p.body===answer.body)) throw Error('このカニは参加中です。別のカニで返信してください。');
          status.textContent = '友人のカニを準備しています…';
          const seat = answer.body!, editable = allow.checked;
          const service = peer.createDataChannel(tripChannel);
          const trip = isTravel(seat) ? service : undefined;
          const identity = trip && new Promise<Passport | Error>(resolve=>{
            trip.onmessage = e=>{
              trip.onmessage = null;
              if (typeof e.data!=='string' || e.data.length>4096) return resolve(Error('個体情報が長すぎます。'));
              try { resolve(passport(JSON.parse(e.data))); } catch { resolve(Error('個体の情報を確認できません。')); }
            };
            trip.onclose = ()=>closed('旅の通信が終了しました。');
          });
          if (cancel !== finish) return;
          channel.onopen = async () => {
            if (cancel !== finish || member) return;
            try {
              const visitor = await identity;
              if (visitor instanceof Error) throw visitor;
              if (cancel !== finish) return;
              const spawn = await prepare(seat,!!answer.resume,visitor);
              if (cancel !== finish) return;
              member = spawn();
              member.editable = editable;
            } catch (err) {
              finish('合流できません。'+(err as Error).message);
              return;
            }
            const p = member, row = document.createElement('div');
            row.className = 'visitor';
            const state = document.createElement('span'), kick = document.createElement('button');
            kick.textContent = '退出';
            kick.onclick = () => drop(p,'通信を終了しました。');
            const permission = document.createElement('button');
            const update = () => {
              permission.textContent = p.editable ? '共同作業' : '見学中';
              permission.setAttribute('aria-pressed',String(p.editable));
              permission.title = p.editable ? '見学に切り替える' : '共同作業を許可する';
            };
            permission.onclick = () => {
              p.editable = !p.editable;
              update();
              status.textContent = p.label+' を'+(p.editable?'共同作業':'見学')+'に切り替えました。';
            };
            update();
            row.append(state,permission,kick);
            rows.append(row);
            const s: Session = { pc:peer, trip, channel, stream:video, receiver:new Receiver(), lastPacket:performance.now(),
              serial:0, nextStatus:0, shared:false, row, state };
            if (relay && answer.auto) {
              s.key = secret();
              s.recovery = new Recovery(peer,s.key);
            }
            let nextMove = 0;
            const openService = () => {
              if (scene.visits) service.send(JSON.stringify({routes:scene.visits.routes.slice(0,128)}));
            };
            if (service.readyState==='open') openService(); else service.onopen=openService;
            service.onmessage = e=>{
              if (!live.has(p) || service.readyState!=='open') return;
              if (trip && e.data==='return') {
                trip.send(JSON.stringify({earned:p.earned,done:true}));
                service.onmessage = null;
              } else if (scene.visits && performance.now()>=nextMove && typeof e.data==='string' &&
                         e.data.length<10 && /^go:(-?[0-9]{1,3})$/.test(e.data)) {
                nextMove = performance.now()+750;
                p.visit(Number(e.data.slice(3)),scene.visits.visitWith);
              }
            };
            members.push(p);
            live.set(p,s);
            channel.onmessage = e => {
              const now = performance.now();
              if (s.receiver.accept(e.data,now)) s.lastPacket = now;
            };
            video.setMode(Number(mode.value));
            panel.stop();
            finish(p.label+' と接続しました。',true);
            tick();
            toast(status.textContent!);
            dialog.close();
            try {
              void mix?.join(p.body,audio).catch(()=>toast('音声を接続できませんでした'));
            } catch { toast('音声を接続できませんでした'); }
          };
          status.textContent = '直接接続しています…';
          await peer.setRemoteDescription(stereo(answer.description));
          if (cancel === finish) timeout = window.setTimeout(()=>finish(failed),30000);
        } catch (e) {
          if (cancel === finish) { accept.disabled = false; status.textContent = (e as Error).message; }
        }
      };
    } catch (e) { finish((e as Error).message); }
  };
  let cursor = 0;
  refresh();
  if (hostMode) dialog.showModal();
  return {
    members, dialog, button,
    get member() { return members[0] ?? null; },
    get quality() { return live.get(members[0])?.stream.label; },
    controls: (p: Partner) => live.get(p)!.receiver.read(performance.now()),
    speakers: (view: AquariumRenderer) => mix?.show(view),
    draw(view: AquariumRenderer, settings: RenderSettings, time: number) {
      const now = performance.now();
      const active = members.filter(p=>{
        const s = live.get(p)!;
        return !s.receiver.away && now-s.lastPacket < 3000;
      });
      mix?.update(now,[{ id:'host', crab, yaw:camera.yaw, away:document.hidden, effect:+panel.effect.value,
        levels:panel.levels.map(n=>n*Number(panel.volume.value)/100) }, ...members.map(p=>{
        const { receiver, lastPacket } = live.get(p)!;
        return { id:p.body, species:p.ability.id, crab:p.crab, yaw:p.camera.yaw, away:receiver.away || now-lastPacket>2000,
          effect:receiver.state.effect, levels:receiver.state.voice };
      })]);
      // Stagger independent cameras. Advance the simulation only once. Never hold up controls for video.
      let rendered = false;
      const start = cursor;
      for (let i=0; i<active.length; i++) {
        const index = (start+i)%active.length, p = active[index], s = live.get(p)!;
        const { receiver, stream, channel } = s;
        stream.budget(active.length);
        if (stream.due(now,!rendered)) {
          cursor = index+1;
          rendered = true;
          view.hideBody = false;
          view.near = .035;
          view.render(settings,p.camera,p.crab,time,0,1,true);
          const marks = p.hands.flatMap((hand,j)=>{
            const point = hand.gripAt() ?? hand.hintAt ?? (p.focus.on ? j ? p.rig.pinchL : p.rig.pinch : null);
            const hit = point && view.project(point[0],point[1],point[2]);
            return hit ? [{ ...hit, label:j ? 'L' : 'R', held:!!hand.held }] : [];
          });
          stream.capture(view.renderer.domElement,[...marks,...(mix?.marks(p.body,view) ?? [])]);
        }
        if (now < s.nextStatus || channel.readyState !== 'open' || channel.bufferedAmount >= 1024) continue;
        s.nextStatus = now+(active.length===1 ? 60 : 100);
        const prop = p.sharing;
        if (prop && !s.shared) toast('共同運搬中・'+prop.name);
        s.shared = !!prop;
        const [r,l] = p.hands, c = p.crab;
        channel.send(JSON.stringify({ ...p.prompt, ...p.status, left:l.held?.name, right:r.held?.name, shared:s.shared,
          editable:p.editable, frame:++s.serial, ack:receiver.ack, quality:stream.label, rtt:stream.rtt,
          key:s.key, peers:members.map(m=>m.body), sound:p.sound, wet:c.submerged, speed:c.speed, step:c.stridePhase,
          ground:c.grounded || c.climbing, material:world.surfaceMaterial(c.x,c.y,c.z), radius:c.radius,
          sand:Math.floor(Math.max(0,c.sandHeld)/SAND.unit)+'杯', full:c.sandFull }));
      }
    },
  };
}
