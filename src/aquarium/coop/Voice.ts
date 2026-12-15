import { seatLabel, seats, type SeatId } from './Link';

export type Seat = 'host' | SeatId;
export const nickname = (seat: Seat) => seat === 'host' ? 'ホスト' : seatLabel(seat).split('・')[0] +
  (seat === 'young' ? '幼' : seat === 'large' ? '大' : '');

export class VoicePanel {
  readonly panel = document.createElement('section');
  readonly levels = seats.map(() => 100);
  private rows = new Map<Seat, HTMLButtonElement>();
  private mic = document.createElement('button');
  private info = document.createElement('small');
  private epoch = 0;
  private stream?: MediaStream;
  private pending = false;
  private enabled = false;
  private muted = new Set<Seat>();
  readonly effect: HTMLInputElement;
  readonly volume: HTMLInputElement;

  constructor(private change: (track: MediaStreamTrack | null) => void, private indicator: (live: boolean) => void) {
    this.panel.className = 'voices';
    this.panel.innerHTML = `<p>声はホスト経由で近くの仲間に届きます。録音しません。画面を離れるとマイクはオフになります。</p>
      <label>仲間の声量<input type="range" value="85"></label>
      <label>自分のカニ声<input type="range" value="55"></label>`;
    [this.volume, this.effect] = this.panel.querySelectorAll('input');
    this.panel.prepend(this.mic, this.info);
    this.mic.className = 'mic';
    this.mic.onclick = () => {
      if (this.pending || this.stream) this.stop();
      else void this.start();
    };
    this.refresh();
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.stop(); });
    window.addEventListener('pagehide', () => this.stop());
  }

  private refresh() {
    const live = !!this.stream;
    this.mic.disabled = !this.enabled;
    this.mic.textContent = this.pending ? '許可待ち・取消' : live ? 'マイク ON ・ 切る' : 'マイク OFF ・ 話す';
    this.mic.setAttribute('aria-pressed', String(live));
    this.indicator(live);
  }

  private async start() {
    if (!this.enabled || document.hidden) return;
    const epoch = ++this.epoch;
    this.pending = true;
    this.info.textContent = '';
    this.refresh();
    try {
      const media = await navigator.mediaDevices.getUserMedia({ video: false,
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      if (this.epoch !== epoch || document.hidden) { media.getTracks().forEach(t => t.stop()); return; }
      this.stream = media;
      const track = media.getAudioTracks()[0];
      track.onended = () => { if (epoch === this.epoch) this.stop(); };
      this.pending = false;
      this.change(track);
      this.refresh();
    } catch {
      if (epoch === this.epoch) this.stop('マイクを使えません。ブラウザの許可と入力機器を確認してください。');
    }
  }

  stop(note = '') {
    ++this.epoch;
    const old = this.stream;
    this.stream = undefined;
    this.pending = false;
    old?.getTracks().forEach(t => t.stop());
    if (old) this.change(null);
    this.info.textContent = note;
    this.refresh();
  }

  roster(others: Seat[]) {
    const active = !!others.length;
    if (active !== this.enabled) {
      this.enabled = active;
      if (active) this.refresh();
      else this.stop();
    }
    for (const [id, row] of this.rows) if (!others.includes(id)) {
      row.remove();
      this.rows.delete(id);
    }
    for (const id of others) if (!this.rows.has(id)) {
      const row = document.createElement('button');
      const update = () => {
        this.levels[seats.indexOf(id)] = this.muted.has(id) ? 0 : 100;
        row.textContent = nickname(id) + (this.muted.has(id) ? ' ・ 解除' : ' ・ ミュート');
        row.setAttribute('aria-pressed', String(this.muted.has(id)));
      };
      row.onclick = () => {
        if (this.muted.has(id)) this.muted.delete(id); else this.muted.add(id);
        update();
      };
      update();
      this.rows.set(id,row);
      this.panel.append(row);
    }
  }
}

// Chrome needs an active sink for remote RTP before a MediaStream source can pull it.
// Only Web Audio is audible. Never play the unfiltered track through the element.
export function remoteInput(ctx: AudioContext, track: MediaStreamTrack) {
  const stream = new MediaStream([track]);
  const sink = new Audio();
  sink.muted = true;
  sink.srcObject = stream;
  void sink.play().catch(() => {});
  const source = ctx.createMediaStreamSource(stream);
  return { source, close() { source.disconnect(); sink.srcObject = null; } };
}

// Ask the sender for stereo Opus when supported. A mono-only browser still hears attenuation and filtering.
export function stereo(desc: RTCSessionDescriptionInit) {
  const sdp = desc.sdp ?? '';
  const pt = /^a=rtpmap:(\d+) opus\/48000\/2/im.exec(sdp)?.[1];
  if (!pt) return desc;
  return { ...desc, sdp: sdp.replace(/^a=fmtp:(\d+) (.+)$/gm, (line, id) =>
    id !== pt || /\bstereo=/.test(line) ? line : line + ';stereo=1') };
}
