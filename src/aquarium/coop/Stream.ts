// One encoder per remote view. Limit extra renders before decreasing image size.
// A slow host and a slow network both benefit from fewer frames.
const presets = [
  { name: '節約', fps: 15, bitrate: 620000, width: 640 },
  { name: '標準', fps: 24, bitrate: 1500000, width: 960 },
  { name: '高画質', fps: 30, bitrate: 2400000, width: 1280 },
];

export class Quality {
  level = 1;
  private bad = 0;
  private good = 0;

  sample(fps: number, ms: number, limited: boolean) {
    const low = limited || fps < 21 || ms > 240;
    const high = !limited && fps > 36 && ms < 130;
    this.bad = low ? this.bad + 1 : 0;
    this.good = high || (!low && this.level === 0 && ms < 160 && fps >= 24) ? this.good + 1 : 0;
    if (this.bad >= 2 && this.level > 0) this.level--;
    else if (this.good >= 5 && this.level < 2) this.level++;
    else return;
    this.bad = this.good = 0;
  }
}

export class Stream {
  private policy = new Quality();
  private mode = -1;
  private viewers = 1;
  private applied = -1;
  private next = 0;
  private last = 0;
  private frames = 0;
  private checking = false;
  private stopped = false;
  private limited = false;
  private base = performance.now();
  private sent = 0;
  private encoded = 0;
  rtt = 0;
  private output = document.createElement('canvas');
  private ctx = this.output.getContext('2d', { alpha: false })!;
  readonly media: MediaStream;
  private sender: RTCRtpSender;
  private get level() {
    const target = this.mode < 0 ? this.policy.level : this.mode;
    return Math.min(target, this.viewers >= 3 ? 1 : 2);
  }

  budget(count: number) {
    if (count === this.viewers) return;
    this.viewers = count;
    this.applied = -1;
  }
  get label() { return presets[this.level].name; }

  constructor(private peer: RTCPeerConnection, initial: HTMLCanvasElement) {
    if (!this.ctx || !this.output.captureStream) throw Error('映像を送信できるブラウザで開いてください。');
    this.size(initial);
    this.media = this.output.captureStream(30);
    const [track] = this.media.getVideoTracks();
    track.contentHint = 'motion';
    const video = peer.addTransceiver(track, { direction: 'sendonly', streams: [this.media] });
    this.sender = video.sender;
    // Keep the invitation compact and preserve retransmission codecs.
    const codecs = RTCRtpReceiver.getCapabilities?.('video')?.codecs.filter(c =>
      /^video\/(VP8|rtx|red|ulpfec)$/i.test(c.mimeType) ||
      (/^video\/H264$/i.test(c.mimeType) && /profile-level-id=42/i.test(c.sdpFmtpLine ?? '')));
    if (codecs?.some(c => /VP8/i.test(c.mimeType))) {
      try { video.setCodecPreferences?.(codecs); } catch { /* Native defaults. */ }
    }
  }

  setMode(mode: number) {
    this.mode = mode;
    this.applied = -1;
  }

  private size(src: HTMLCanvasElement) {
    const scale = Math.min(1, presets[this.level].width / Math.max(src.width, src.height, 1));
    const w = Math.max(2, 2*Math.round(src.width*scale/2));
    const h = Math.max(2, 2*Math.round(src.height*scale/2));
    if (this.output.width !== w || this.output.height !== h) {
      this.output.width = w;
      this.output.height = h;
    }
  }

  private async stats(fps: number) {
    if (this.checking) return;
    this.checking = true;
    try {
      const report = await this.peer.getStats();
      if (this.stopped) return;
      let ms = 0;
      this.limited = false;
      let loss = false;
      report.forEach(s => {
        if (s.type === 'candidate-pair' && s.nominated && s.state === 'succeeded') ms = (s.currentRoundTripTime ?? 0)*1000;
        if (s.type==='remote-inbound-rtp' && s.kind==='video' && s.fractionLost>.04) loss = true;
        if (s.type !== 'outbound-rtp' || s.kind !== 'video') return;
        const count = s.framesEncoded - this.sent;
        const seconds = s.totalEncodeTime - this.encoded;
        this.sent = s.framesEncoded;
        this.encoded = s.totalEncodeTime;
        this.limited = s.qualityLimitationReason === 'bandwidth' || s.qualityLimitationReason === 'cpu' ||
          (count > 0 && seconds/count > .029);
      });
      this.rtt = Math.round(ms);
      this.policy.sample(fps, ms, this.limited || loss);
    } catch { /* Statistics are optional. */ }
    finally { this.checking = false; }
  }

  due(now: number, available: boolean) {
    this.frames++;
    if (now - this.base >= 2000) {
      void this.stats(this.frames * 1000 / (now-this.base));
      this.base = now;
      this.frames = 0;
    }
    if (!available || now < this.next - 1) return false;
    const preset = presets[this.level];
    const fps = Math.min(preset.fps, Math.floor(48/this.viewers));
    const period = 1000/fps;
    this.next = Math.max(now, this.next + period);
    if (now-this.last > period*2) this.next = now+period;
    this.last = now;
    if (this.applied !== this.level) {
      const params = this.sender.getParameters();
      if (params.encodings.length) {
        this.applied = this.level;
        params.encodings[0].maxBitrate = Math.min(preset.bitrate, Math.floor(3200000/this.viewers));
        params.encodings[0].maxFramerate = fps;
        void this.sender.setParameters(params).catch(() => {});
      }
    }
    return true;
  }

  capture(src: HTMLCanvasElement, marks: { x: number; y: number; label: string; held: boolean; speaking?: boolean }[]) {
    this.size(src);
    const { ctx, output: { width, height } } = this;
    ctx.drawImage(src, 0, 0, width, height);
    for (const m of marks) {
      const x = m.x * width / src.clientWidth, y = m.y * height / src.clientHeight;
      if (m.speaking) {
        ctx.font = 'bold '+Math.max(13,height/34)+'px sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 5;
        ctx.strokeStyle = '#052932';
        ctx.strokeText(m.label,x,y);
        ctx.fillStyle = '#93ffdc';
        ctx.fillText(m.label,x,y);
        continue;
      }
      const radius = Math.max(6, height/48);
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI*2);
      ctx.strokeStyle = '#09252b';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.strokeStyle = m.held ? '#ffde7d' : '#b8fff1';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.font = 'bold ' + Math.max(10, radius*1.4) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(m.label, x, y-radius-3);
    }
  }

  close() {
    this.stopped = true;
    for (const t of this.media.getTracks()) t.stop();
  }
}
