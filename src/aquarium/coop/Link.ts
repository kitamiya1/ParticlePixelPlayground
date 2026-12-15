// The invitation and reply travel through a private messenger, never a room directory.
export const bodies = {
  adult: 'サワガニ・成体', young: 'サワガニ・幼体', large: 'サワガニ・大柄', shore: 'イソガニ・成体',
  fiddler: 'シオマネキ・大鋏', soldier: 'ミナミコメツキガニ・小型',
  swimmer: 'ガザミ', box: 'トラフカラッパ', sponge: 'カイカムリ', mosaic: 'スベスベマンジュウガニ', giant: 'タスマニアキングクラブ',
};
export const travelSeats = ['visit1','visit2','visit3'] as const;
export type Body = keyof typeof bodies;
export type SeatId = Body | typeof travelSeats[number];
export const isTravel = (id: SeatId): id is typeof travelSeats[number] => !Object.hasOwn(bodies,id);
export const seatLabel = (id: SeatId) => isTravel(id) ? 'お客さん ' + id.slice(-1) : bodies[id];
export const tripChannel = 'crab-visit-1';
const page = new URLSearchParams(globalThis.location?.search);
export const hostMode = page.get('coop') === 'host';
export const workshopHome = hostMode && page.get('trial') === 'machines' && page.get('home') === '1' && !page.has('start');
export const joinUrl = 'aquarium.html?coop=join';
export const channelName = 'claws-v4';

export const maxGuests = 3;
export const seats = ['host', ...Object.keys(bodies), ...travelSeats] as const;
export interface Signal {
  taken?: SeatId[];
  auto?: boolean;
  id: string;
  internet: boolean;
  description: RTCSessionDescriptionInit;
  body?: SeatId;
  resume?: boolean;
}

const limit = 32768;
const prefix = 'crab4.';
export async function pack(signal: Signal) {
  const bytes = new TextEncoder().encode(JSON.stringify(signal));
  if (bytes.length > limit) throw Error('接続情報が長すぎます。不要なネットワークを切ってやり直してください。');
  const compress = typeof CompressionStream !== 'undefined';
  const data = compress ? new Uint8Array(await new Response(
    new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')),
  ).arrayBuffer()) : bytes;
  return prefix + (compress ? 'z' : 's') + btoa(String.fromCharCode(...data))
    .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function unpack(text: string, type: 'offer' | 'answer'): Promise<Signal> {
  const error = Error(type === 'offer' ? '招待リンク全体を貼ってください。' : 'この招待への返信コードを貼ってください。');
  try {
    const code = text.trim().split('#').pop()!;
    if (code.length > limit * 1.5 || !code.startsWith(prefix)) throw error;
    const bytes = Uint8Array.from(atob(code.slice(prefix.length + 1).replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
    let stream = new Blob([bytes]).stream();
    if (code[prefix.length] === 'z') stream = stream.pipeThrough(new DecompressionStream('deflate'));
    const reader = stream.getReader(), decoded = new Uint8Array(limit);
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (n + value.length > limit) { void reader.cancel(); throw error; }
      decoded.set(value, n);
      n += value.length;
    }
    const { id, description, internet, body, resume, taken, auto } = JSON.parse(new TextDecoder().decode(decoded.subarray(0, n)));
    const sdp = description.sdp;
    if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id) || typeof internet !== 'boolean' ||
      description.type !== type || typeof sdp !== 'string' || !sdp.startsWith('v=0') ||
      sdp.match(/^m=/gm)?.length !== 3 || !/^m=audio /m.test(sdp) || !/^m=video /m.test(sdp) || !/^m=application /m.test(sdp) ||
      (type === 'answer' && (typeof body !== 'string' || !seats.slice(1).includes(body)))) throw error;
    return { id, internet, description: { type, sdp }, body, resume: resume === true, auto: auto === true,
      taken: Array.isArray(taken) ? seats.slice(1).filter(k => taken.includes(k)) as SeatId[] : [] };
  } catch { throw error; }
}

export function createPeer(internet: boolean, turn?: RTCIceServer) {
  if (!globalThis.RTCPeerConnection) throw Error('このブラウザは WebRTC に対応していません。');
  const iceServers: RTCIceServer[] = internet ? [{ urls: 'stun:stun.l.google.com:19302' }] : [];
  if (internet && turn) iceServers.push(turn);
  return new RTCPeerConnection({ iceServers });
}

// Non-trickle ICE. Include all candidates in a single message in each direction.
export async function describe(peer: RTCPeerConnection) {
  await peer.setLocalDescription();
  // During an ICE restart the previous generation can still report "complete"
  // for one task, while the new local description has no candidates yet.
  const ready = () => peer.iceGatheringState === 'complete' && peer.localDescription?.sdp.includes('a=candidate:');
  if (!ready()) await new Promise<void>(resolve => {
    const finish = () => {
      clearTimeout(timer);
      peer.removeEventListener('icegatheringstatechange', check);
      resolve();
    };
    const check = () => { if (ready()) finish(); };
    const timer = setTimeout(finish, 5000);
    peer.addEventListener('icegatheringstatechange', check);
  });
  const desc = peer.localDescription;
  if (!desc?.sdp.includes('a=candidate:')) throw Error('接続先を取得できません。通信環境とブラウザの許可を確認してください。');
  return desc.toJSON() as RTCSessionDescriptionInit;
}

export function shareCode(field: HTMLTextAreaElement, copy: HTMLButtonElement, share: HTMLButtonElement) {
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(field.value);
      copy.textContent = 'コピー済み';
    } catch {
      field.focus();
      field.select();
      copy.textContent = '選択中・手動でコピー';
    }
  };
  share.hidden = !navigator.share;
  share.onclick = () => { void navigator.share({ text: field.value }).catch(() => {}); };
}

export const returnUrl = (code: string) => new URL('aquarium.html?coop=reply#' + code, location.href).href;
export function mailbox(id: string) {
  try { return new BroadcastChannel('crab-reply-' + id); } catch { return null; }
}

// Relay only to the waiting invitation in this browser. The host still confirms before connecting.
export function deliver(id: string, link: string, received: () => void) {
  const box = mailbox(id);
  if (!box) return;
  const close = () => box.close();
  const timer = setTimeout(close, 5000);
  box.onmessage = e => {
    if (e.data === 'received') {
      clearTimeout(timer);
      close();
      received();
    }
  };
  box.postMessage(link);
}

export const stop = () => ({ camera: 0, voice: seats.map(() => 100), effect: 55, x: 0, y: 0, dx: 0, dy: 0, zoom: 0, right: false, left: false,
  run: false, jump: false, work: false, fill: false, action: 0, aimX: 0, aimY: 0,
  focus: false, eat: false, show: false, bury: false, molt: false, away: false, rx: 0, ry: 0, liftL: 0, liftR: 0, rollL: 0, rollR: 0 });
export type Controls = ReturnType<typeof stop>;

// Full state, never a remote DOM event or a world mutation. Lost releases heal on the next packet.
export class Receiver {
  state = stop();
  private sequence = -1;
  get ack() { return this.sequence; }
  get away() { return this.state.away; }
  private last = 0;
  private windowStart = 0;
  private received = 0;

  accept(raw: unknown, time: number) {
    if (time - this.windowStart >= 1000) { this.received = 0; this.windowStart = time; }
    if (++this.received > 90 || typeof raw !== 'string' || raw.length > 512) return false;
    let p;
    try { p = JSON.parse(raw); } catch { return false; }
    if (!p || !Number.isSafeInteger(p.seq) || p.seq <= this.sequence) return false;
    const next = stop();
    // The signed number refers only to the choice displayed by the host (negative = cycle).
    if (!Number.isSafeInteger(p.action)) return false;
    next.action = p.action;
    const percent = (v: unknown) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100;
    if (!Number.isSafeInteger(p.camera) || p.camera < 0 || !percent(p.effect) ||
        !Array.isArray(p.voice) || p.voice.length !== seats.length || !p.voice.every(percent)) return false;
    next.camera = p.camera;
    next.voice = p.voice;
    next.effect = p.effect;
    for (const key of ['right','left','work','jump','run','fill','focus','eat','show','bury','molt','away'] as const) {
      if (typeof p[key] !== 'boolean') return false;
      next[key] = p[key];
    }
    for (const key of ['x','y','aimX','aimY','dx','dy','zoom','rx','ry','liftL','liftR','rollL','rollR'] as const) {
      if (!Number.isFinite(p[key])) return false;
      const bound = key === 'dx' || key === 'dy' ? 180 : key === 'zoom' ? 3 : 1;
      const delta = key === 'dx' || key === 'dy' || key === 'zoom' ? this.state[key] : 0;
      next[key] = Math.max(-bound, Math.min(bound, p[key] + delta));
    }
    const len = Math.max(1, Math.hypot(next.x, next.y));
    next.x /= len;
    next.y /= len;
    this.state = next;
    this.sequence = p.seq;
    this.last = time;
    return true;
  }

  read(now: number) {
    const s = this.state;
    if (s.away || now - this.last > 500) {
      s.dx = s.dy = s.zoom = 0;
      return { ...stop(), left: s.left, right: s.right, fill: s.fill, focus: s.focus };
    }
    const frame = { ...s };
    s.dx = s.dy = s.zoom = 0;
    return frame;
  }
}
