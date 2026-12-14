export type Bus = 'sfx' | 'ambience' | 'music';
export type Route = Bus | 'ui' | 'world';
export type Clip = { file: string; seconds: number; bytes: number; model: string; seed: number;
  approved?: boolean; closeAt?: number; start?: number; end?: number; edition?: number; title?: string;
  role?: string; provisional?: boolean };
export type Library = Record<string, Clip[]>;
export type Mix = Record<Bus, number>;
export type Voice = { stop: () => void };
const clamp = (v: number, limit = 1) => Math.max(0, Math.min(limit, v));
const CACHE_BYTES = 24 * 1024 * 1024;

/** 音源から視点までの距離。近距離は等倍以下に保ち、遠方では滑らかに0へ寄せる。 */
export function distanceGain(eye: readonly number[], x: number, y: number, z: number, scale = 6) {
  const dx = x - eye[0], dy = y - eye[1], dz = z - eye[2];
  return 1 / (1 + (dx * dx + dy * dy + dz * dz) / (scale * scale));
}

// 1ページ1個の AudioContext に接続。長い曲はストリーム、短音の復号済みデータは容量で制限する。
export class SoundBank {
  readonly bus: Record<Route, GainNode>;
  private readonly cache = new Map<string, AudioBuffer>();
  private readonly loading = new Map<string, Promise<AudioBuffer>>();
  private readonly failed = new Map<string, number>();
  private readonly loops = new Map<string, { file: string; gain: GainNode; src: AudioBufferSourceNode; pan?: StereoPannerNode }>();
  private readonly last = new Map<string, { index: number; time: number }>();
  private bytes = 0;
  private count = 0;
  pitchSpread = .02;
  private filter: BiquadFilterNode;
  private readonly musicTrim: GainNode;

  constructor(readonly ctx: AudioContext, output: AudioNode, readonly library: Library) {
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 20000;
    this.filter.Q.value = -3;
    this.filter.connect(output);
    this.bus = { sfx: ctx.createGain(), ambience: ctx.createGain(), music: ctx.createGain(),
      ui: ctx.createGain(), world: ctx.createGain() };
    this.bus.sfx.connect(this.bus.world);
    this.bus.world.connect(this.filter);
    this.bus.ui.connect(output);
    this.bus.ambience.connect(this.filter);
    this.musicTrim = ctx.createGain();
    this.musicTrim.connect(this.bus.music);
    this.bus.music.connect(output);
  }

  mix(values: Mix) {
    for (const bus of ['ambience', 'music'] as const)
      this.bus[bus].gain.setTargetAtTime(clamp(values[bus]) ** 2, this.ctx.currentTime, .015);
    for (const bus of ['world','ui'] as const)
      this.bus[bus].gain.setTargetAtTime(clamp(values.sfx) ** 2, this.ctx.currentTime, .015);
  }

  follow(level: number) {
    this.bus.sfx.gain.setTargetAtTime(clamp(level), this.ctx.currentTime, .085);
  }

  underwater(depth: number) {
    this.filter.frequency.setTargetAtTime(20000 * .16 ** clamp(depth), this.ctx.currentTime, .12);
  }

  // 曲だけを滑らかに補正する。個人のミックスや単発ジングルには干渉しない。
  musicLevel(level: number) {
    this.musicTrim.gain.setTargetAtTime(clamp(level), this.ctx.currentTime, .15);
  }

  private async load(file: string): Promise<AudioBuffer> {
    const cached = this.cache.get(file);
    if (cached) {
      this.cache.delete(file);
      this.cache.set(file, cached);
      return cached;
    }
    const pending = this.loading.get(file);
    if (pending) return pending;
    const request = fetch(file).then(r => {
      if (!r.ok) throw Error('音源を取得できません（' + r.status + '）');
      return r.arrayBuffer();
    }).then(data => this.ctx.decodeAudioData(data)).then(buffer => {
      const n = buffer.length * buffer.numberOfChannels * 4;
      this.cache.set(file, buffer);
      this.bytes += n;
      // 再生中の長いループは音源ノードが保持している。鋏などの短音より先にキャッシュ枠を譲る。
      if (this.bytes > CACHE_BYTES) for (const voice of this.loops.values()) {
        const playing = this.cache.get(voice.file);
        if (playing && playing.duration >= 10 && this.cache.delete(voice.file)) {
          this.bytes -= playing.length * playing.numberOfChannels * 4;
          if (this.bytes <= CACHE_BYTES) break;
        }
      }
      for (const [key, old] of this.cache) {
        if (this.bytes <= CACHE_BYTES || this.cache.size === 1) break;
        this.bytes -= old.length * old.numberOfChannels * 4;
        this.cache.delete(key);
      }
      return buffer;
    }).finally(() => this.loading.delete(file));
    this.loading.set(file, request);
    return request;
  }

  // 操作時に未読なら今回だけ従来音へ戻す。遅れて二重に鳴らさない。
  private ready(file: string) {
    const hit = this.cache.get(file);
    if (!hit && this.loading.size < 4 && !this.loading.has(file) && (this.failed.get(file) ?? 0) <= this.ctx.currentTime) {
      void this.load(file).catch(() => this.failed.set(file, this.ctx.currentTime + 60));
    }
    if (hit && this.cache.size > 1) {
      this.cache.delete(file);
      this.cache.set(file, hit);
    }
    return hit;
  }

  warm(id: string) {
    for (const c of this.library[id] ?? []) this.ready(c.file);
  }

  // 従来音のない単発イベントだけ、短い初回読み込みを許す。
  cue(id: string, level: number, pan: number, rate: number, bus: Route, enabled: () => boolean, spread = this.pitchSpread, panTo = pan) {
    if (this.hit(id, level, pan, rate, 0, bus, spread, panTo)) return;
    const file = this.library[id]?.[0]?.file;
    if (!file) return;
    const deadline = performance.now() + (bus === 'music' ? 1200 : 110);
    void this.loading.get(file)?.then(() => {
      if (enabled() && performance.now() < deadline) this.hit(id, level, pan, rate, 0, bus, spread, panTo);
    }).catch(() => {});
  }

  private route(src: AudioBufferSourceNode, bus: Route, volume: number, pan: number, panTo = pan) {
    const g = this.ctx.createGain();
    g.gain.value = clamp(volume);
    src.connect(g);
    if ((pan || panTo) && this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      if (panTo !== pan) panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, panTo)), this.ctx.currentTime + .045, .135);
      g.connect(panner).connect(this.bus[bus]);
    } else g.connect(this.bus[bus]);
    return g;
  }

  hit(id: string, volume = .6, pan = 0, rate = 1, when = 0, bus: Route = 'sfx', spread = this.pitchSpread, panTo = pan) {
    const pool = this.library[id];
    if (!pool?.length) return false;
    const now = Math.max(this.ctx.currentTime, when);
    const prev = this.last.get(id);
    if (this.count >= 12 || (prev && Math.abs(now - prev.time) < .055)) return true;
    const start = (prev ? prev.index + 1 : 0) + Math.floor(Math.random() * Math.max(1, pool.length - (prev ? 1 : 0)));
    let index = start % pool.length;
    let buffer = this.ready(pool[index].file);
    for (let i = 1; !buffer && i < pool.length; i++) {
      index = (start + i) % pool.length;
      buffer = this.ready(pool[index].file);
    }
    if (!buffer) return false;
    this.last.set(id, { index, time: now });
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = Math.max(.75, clamp(rate * (1 + (Math.random() * 2 - 1) * spread), 1.3));
    this.route(src, bus, volume, pan, panTo);
    this.count++;
    src.onended = () => { this.count--; src.disconnect(); };
    const clip = pool[index], startAt = clip.start ?? 0;
    if (clip.end) src.start(now, startAt, clip.end - startAt);
    else src.start(now, startAt);
    return true;
  }

  loop(id: string, volume: number, bus: Bus = 'ambience', key = id, pan = 0, keep = false, rate = 1) {
    const file = this.library[id]?.[0]?.file;
    const old = this.loops.get(key);
    const now = this.ctx.currentTime;
    if (old && ((!keep && volume <= .001) || file !== old.file)) {
      old.gain.gain.setTargetAtTime(0, now, .06);
      old.src.stop(now + .35);
      this.loops.delete(key);
    }
    if (!file || (!keep && volume <= .001)) return false;
    let voice = this.loops.get(key);
    if (!voice) {
      if (this.loops.size >= 9) return false;
      const buffer = this.ready(file);
      if (!buffer) return false;
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      const spatial = pan || (key === id && bus === 'ambience');
      const panner = spatial && this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : undefined;
      if (panner) gain.connect(panner).connect(this.bus[bus]);
      else gain.connect(this.bus[bus]);
      src.playbackRate.value = rate;
      src.start();
      this.loops.set(key, voice = { file, gain, src, pan: panner });
    }
    voice.pan?.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, .06);
    if (rate !== 1 || voice.src.playbackRate.value !== 1) voice.src.playbackRate.setTargetAtTime(rate, now, .18);
    voice.gain.gain.setTargetAtTime(clamp(volume), now, bus === 'ambience' ? .18 : .04);
    return true;
  }

  stopLoops() {
    for (const [key, voice] of this.loops) {
      voice.src.stop();
      this.loops.delete(key);
    }
  }

  // 試聴と曲の再生。取得中に停止・曲変更されても開始しない。
  play(clip: Clip, bus: Bus, repeat: boolean, done: (error?: string) => void, level = 1): Voice {
    let stopped = false, release = () => {};
    const stop = () => { if (!stopped) { stopped = true; release(); } };
    const end = (error?: string) => { if (!stopped) { stop(); done(error); } };
    const fail = () => end('音源を再生できません。通信状態と音声形式をご確認ください。');
    if (bus === 'music') {
      const el = new Audio(clip.file);
      const source = this.ctx.createMediaElementSource(el);
      const g = this.ctx.createGain();
      g.gain.value = level;
      source.connect(g).connect(this.musicTrim);
      el.loop = repeat;
      el.onended = () => end();
      el.onerror = fail;
      release = () => {
        el.onended = el.onerror = null;
        el.pause();
        el.removeAttribute('src');
        el.load();
        source.disconnect();
        g.disconnect();
      };
      void el.play().catch(fail);
    } else {
      void this.load(clip.file).then(buffer => {
        if (stopped) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = repeat;
        this.route(src, bus, level, 0);
        src.onended = () => end();
        release = () => { src.onended = null; src.stop(); src.disconnect(); };
        src.start();
      }).catch(fail);
    }
    return { stop };
  }
}
