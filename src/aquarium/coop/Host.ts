import type { RenderSettings } from '../../settings';
import type { AquariumRenderer } from '../AquariumRenderer';
import { SAND } from '../AquariumDig';
import { Stream } from './Stream';
import { workshopHome, mailbox, bodies, channelName, createPeer, describe, hostMode, joinUrl, pack, Receiver, shareCode, unpack, type Body } from './Link';
import type { Partner } from './Partner';
import './coop.css';

export function installRoom(menu: HTMLElement, prepare: (body: Body, resume: boolean) => Promise<() => Partner>,
  leave: (partner: Partner) => void, toast: (text: string) => void) {
  const trial = new URLSearchParams(location.search).get('trial');
  const button = document.createElement('button');
  button.className = 'menu-btn coop';
  button.textContent = hostMode ? '招待' : 'ふたり';
  menu.append(button);
  const dialog = document.createElement('dialog');
  dialog.className = 'crab-room';
  dialog.innerHTML = `
    <header><strong>ふたりの水槽</strong><button aria-label="閉じる">×</button></header>
    <p>${workshopHome ? 'この工作机とカニの成長は、水槽とは別にこの端末に保存します。' : trial ? '協力用の試し場です。工作や配置は再読み込みで元に戻ります。' : 'この端末に協力用の世界を保存します。一人用の続きはそのまま残ります。'}</p>
    <section id="invite">
      <p>信頼できる友人とだけ交換してください。相手に IP アドレスが伝わる場合があります。送る映像は友人のカニの視点だけです。</p>
      <label><input type="checkbox" checked> 別の回線でも試す（Google の STUN を使用）</label>
      <button class="sea" id="issue">招待リンクを作る</button>
    </section>
    <section id="exchange" hidden>
      <label>1　友人にこのリンクを送る<textarea readonly rows="2" aria-label="招待リンク"></textarea></label>
      <div><button id="copy">コピー</button><button id="share">共有</button></div>
      <label>2　返信リンクをこのブラウザで開くか、ここに貼る<textarea rows="2" maxlength="49152" autocomplete="off" spellcheck="false" aria-label="返信コード"></textarea></label>
      <button class="sea" id="accept">この友人と遊ぶ</button>
    </section>
    <label id="stream-mode">友人への映像　<select aria-label="配信画質">
      <option value="-1">自動調整</option><option value="0">節約 ・ 15 fps</option>
      <option value="1">標準 ・ 24 fps</option><option value="2">高画質 ・ 30 fps</option>
    </select></label>
    <p role="status"></p>
    <button id="end" hidden>招待を取り消す</button>
    <p>${trial === 'machines' ? '電池を右鋏で挟み、工作ボタン（U）で固定。友人は車体の近くで正転を選べます。' :
      trial ? '左右の鋏で別々の把持点を操作できます。' :
      '初回は積み木場で、ふたりとも成体のサワガニがおすすめです。ホストは右鋏（E）、友人は左鋏（Q）で棒を挟み、一緒に後退します。'}
      ホストの画面は開いたままにしてください。</p>
    <p><a href="aquarium.html?coop=host${trial ? '' : '&trial=machines&home=1'}">${trial ? '保存できる協力用の水槽へ' : 'ふたりの工作机へ（別に保存）'}</a></p>
    <footer><a href="aquarium.html">一人用に戻る</a><a href="${joinUrl}">招待から参加</a></footer>`;
  const find = <T extends HTMLElement = HTMLElement>(sel: string) => dialog.querySelector<T>(sel)!;
  document.body.append(dialog);
  find('header button').onclick = () => dialog.close();
  dialog.onkeydown = e => e.stopPropagation();
  button.onclick = () => dialog.showModal();
  if (!hostMode) {
    find('#stream-mode').hidden = true;
    find('#invite').innerHTML = '<a class="sea" href="aquarium.html?coop=host">協力用の世界を開く</a>';
    find('footer a').remove();
    return null;
  }
  const issue = find<HTMLButtonElement>('#issue'), accept = find<HTMLButtonElement>('#accept');
  const end = find('#end'), status = find('[role=status]');
  const [invite, reply] = dialog.querySelectorAll('textarea');
  shareCode(invite, find('#copy'), find('#share'));
  let pc: RTCPeerConnection | null = null, channel: RTCDataChannel | null = null;
  let stream: Stream | null = null, box: BroadcastChannel | null = null;
  const mode = find<HTMLSelectElement>('#stream-mode select');
  mode.onchange = () => stream?.setMode(Number(mode.value));
  let member: Partner | null = null, receiver = new Receiver();
  let id = '', serial = 0, lastPacket = 0, nextStatus = 0, timer = 0;
  let shared = false;
  const reset = (note: string) => {
    const old = pc;
    pc = null;
    clearInterval(timer);
    channel?.close();
    channel = null;
    old?.close();
    stream?.close();
    stream = null;
    box?.close();
    box = null;
    if (member) {
      leave(member);
      member = null;
      toast(trial && !workshopHome ? '友人が退出しました' : '友人が退出しました。世界はこの端末に残ります');
    }
    shared = false;
    invite.value = reply.value = '';
    find('#copy').textContent = 'コピー';
    find('#invite').hidden = false;
    find('#exchange').hidden = end.hidden = true;
    find('#stream-mode').hidden = false;
    issue.disabled = accept.disabled = false;
    button.textContent = '招待';
    status.textContent = note;
  };
  end.onclick = () => reset('');
  window.addEventListener('pagehide', () => reset(''));
  issue.onclick = async () => {
    issue.disabled = true;
    status.textContent = '接続先を調べています…';
    let peer: RTCPeerConnection | undefined;
    try {
      const internet = find<HTMLInputElement>('input').checked;
      pc = peer = createPeer(internet);
      const current = peer;
      stream = new Stream(peer, document.querySelector<HTMLCanvasElement>('canvas#view')!);
      stream.setMode(Number(mode.value));
      const data = channel = peer.createDataChannel(channelName, { ordered: false, maxRetransmits: 0 });
      receiver = new Receiver();
      data.onclose = () => { if (current === pc) reset('接続が終了しました。もう一度招待できます。'); };
      data.onmessage = e => {
        if (current !== pc || !member) return;
        const now = performance.now();
        if (receiver.accept(e.data, now)) lastPacket = now;
      };
      peer.onconnectionstatechange = () => {
        if (current === pc && current.connectionState === 'failed') reset('直接接続できません。同じ Wi-Fi で招待し直してください。');
      };
      id = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
      const code = await pack({ id, internet, description: await describe(peer) });
      if (pc !== current) return;
      box = mailbox(id);
      if (box) box.onmessage = async e => {
        if (current !== pc || accept.disabled || typeof e.data !== 'string') return;
        try {
          const answer = await unpack(e.data, 'answer');
          if (current !== pc || accept.disabled || answer.id !== id || answer.internet !== internet) return;
          reply.value = e.data;
          status.textContent = bodies[answer.body!] + ' から返信が届きました。';
          if (!dialog.open) dialog.showModal();
          accept.focus();
          box?.postMessage('received');
        } catch { /* Unrelated tab. */ }
      };
      invite.value = new URL(joinUrl, location.href).href + '#' + code;
      find('#invite').hidden = true;
      find('#stream-mode').hidden = true;
      find('#exchange').hidden = end.hidden = false;
      end.textContent = '招待を取り消す';
      status.textContent = '招待は1回限り、10分間有効です。';
      const until = Date.now() + 600000;
      timer = window.setInterval(() => {
        if (member && performance.now()-lastPacket > 45000) reset('応答がありません。招待し直してください。');
        else if (member) button.textContent = receiver.away ? '離席中' : performance.now()-lastPacket > 2000 ? '再接続中' : '2人';
        else if (Date.now() > until) reset('招待の期限が切れました。');
      }, 1000);
      accept.onclick = async () => {
        accept.disabled = true;
        try {
          const answer = await unpack(reply.value, 'answer');
          if (answer.id !== id || answer.internet !== internet) throw Error('別の招待への返信です。');
          status.textContent = '友人のカニを準備しています…';
          const spawn = await prepare(answer.body!, !!answer.resume);
          if (current !== pc) return;
          data.onopen = () => {
            if (current !== pc) return;
            try { member = spawn(); } catch {
              reset('カニを準備できません。別のカニで招待し直してください。');
              return;
            }
            box?.close();
            box = null;
            invite.value = reply.value = '';
            lastPacket = performance.now();
            button.textContent = '2人';
            find('#stream-mode').hidden = false;
            find('#exchange').hidden = true;
            end.textContent = '友人との通信を終了';
            status.textContent = bodies[member.body] + ' と接続中';
            toast(status.textContent);
            dialog.close();
          };
          status.textContent = '直接接続しています…';
          await current.setRemoteDescription(answer.description);
          window.setTimeout(() => {
            if (current === pc && !member) reset('直接接続できません。同じ Wi-Fi で招待し直してください。');
          }, 30000);
        } catch (e) {
          if (current === pc) { accept.disabled = false; status.textContent = (e as Error).message; }
        }
      };
    } catch (e) {
      if (!peer || peer === pc) reset((e as Error).message);
    }
  };
  dialog.showModal();
  return {
    get member() { return member; },
    get quality() { return stream?.label; },
    controls: () => receiver.read(performance.now()),
    // Draw before the host so picking, the HUD and screenshots retain the local camera.
    // "between" avoids advancing creatures, particles and events a second time.
    draw(view: AquariumRenderer, settings: RenderSettings, time: number) {
      const now = performance.now();
      if (!member || !stream || receiver.away || !stream.due(now)) return;
      view.hideBody = false;
      view.near = .035;
      view.render(settings, member.camera, member.crab, time, 0, 1, true);
      const marks = member.hands.flatMap((hand, index) => {
        const p = hand.gripAt() ?? hand.hintAt ?? (member!.focus.on ? index ? member!.rig.pinchL : member!.rig.pinch : null);
        const hit = p && view.project(p[0],p[1],p[2]);
        return hit ? [{ ...hit, label: index ? 'L' : 'R', held: !!hand.held }] : [];
      });
      stream.capture(view.renderer.domElement, marks);
      if (now >= nextStatus && channel?.readyState === 'open' && channel.bufferedAmount < 1024) {
        nextStatus = now + 100;
        const prop = member.sharing;
        if (prop && !shared) toast('ふたりで運搬中・' + prop.name);
        shared = !!prop;
        const [r,l] = member.hands, c = member.crab;
        channel.send(JSON.stringify({ ...member.prompt, ...member.status, left: l.held?.name, right: r.held?.name, shared,
          frame: ++serial, ack: receiver.ack, quality: stream.label, rtt: stream.rtt, sand: Math.floor(Math.max(0,c.sandHeld)/SAND.unit) + '杯', full: c.sandFull }));
        if (dialog.open) status.textContent = bodies[member.body] + ' と接続中　' + stream.label +
          (stream.rtt ? ' ・ ' + stream.rtt + ' ms' : '');
      }
    },
  };
}
