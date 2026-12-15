import { IS_APP, savePreference } from './AquaPlatform';
import { SoundBank, type Bus, type Route, type Mix, type Voice } from '../audio/SoundBank';
import type { CrabShape } from './crabModel';
import { bodyVoice, CLAW_AUDIO, clawVoice } from './audio/size';
import { labels, selected } from './audio/choices';

// 採用済みの素材が未登録・未読・読込失敗なら従来の Web Audio 合成をその場で鳴らす。
// - 引っ張っている間：砂のこすれる音（ノイズを帯域フィルターに通す。張力・こすれ・引き出しの速さで大きく・明るく）と、
//   踏ん張る低い唸り（張力が高いほど音程が上がる）。生き物が引き戻した・暴れた瞬間に短い「ぐっ」
// - 抜けた瞬間：「スポン！」（高い音から一気に下がる短い音 + 栓が抜けるような破裂のノイズ + 泡の粒の音）
// - 滑った：きしむ音。挟んだ・離した：小さなカチッ。泡：ぷくっ
// 音量とミュートは localStorage（ppp-aquarium:audio）に覚える。
// iPhone の Safari：AudioContext は利用者の操作（タッチ・クリック・キー）の中でないと音が出ないので、最初の操作で作って
// resume し、無音の短い音を鳴らして鳴る状態にする（unlock）。裏へ回ったら suspend、戻ったら次の操作で resume。
// 本体の消音スイッチ（マナーモード）が入っていると Web Audio は鳴らない端末がある（ゲームからは変えられない）。

export const AUDIO_KEY = 'ppp-aquarium:audio';

export interface AudioPrefs {
  /** 0..1 */
  volume: number;
  muted: boolean;
  mix: Mix;
  legacy: boolean;
}

const defaults = (): AudioPrefs => ({ volume: .7, muted: false, mix: { sfx: 1, ambience: 1, music: .55 }, legacy: false });

export class AquaAudio {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  get mediaOutput(){return this.master;}
  private output: GainNode | null = null;
  bank: SoundBank | null = null;
  private track: Voice | null = null;
  private nextMusic = 15;
  private library = selected();
  private noiseBuf: AudioBuffer | null = null;
  /** 砂のこすれ（ループのノイズ → 帯域 → 音量） */
  private scrape: { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  /** 踏ん張りの唸り（のこぎり波 → 低域 → 音量） */
  private strain: { osc: OscillatorNode; filter: BiquadFilterNode; gain: GainNode } | null = null;
  prefs = defaults();
  readonly stats = { unlocks: 0, plays: 0, state: 'none' as string, lastError: '' };
  /** 状態が変わったとき（設定の欄の表示） */
  onChange: () => void = () => {};

  constructor(preview?: { ctx: AudioContext; output: AudioNode }) {
    if (preview) {
      this.ctx = preview.ctx;
      this.master = preview.ctx.createGain();
      this.master.connect(preview.output);
      this.prefs.volume = 1;
      this.prefs.legacy = true;
      this.noiseBuf = this.makeNoise(1.5);
      return;
    }
    this.prefs = readPrefs();
    // 最初の利用者の操作で作る・止まっていれば再開する（iOS は touchend / click の中で resume する必要がある）
    const unlock = () => this.unlock();
    for (const t of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const) window.addEventListener(t, unlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.visibilityState === 'hidden') {
        this.stopMusic();
        void this.ctx.suspend().catch(() => {});
      }
    });
  }

  /** 利用者の操作の中で呼ぶ：AudioContext を作る・再開する */
  unlock() {
    try {
      if (!this.ctx) {
        const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!C) {
          this.stats.state = 'unsupported';
          return;
        }
        this.ctx = new C();
        this.output = this.ctx.createGain();
        this.output.connect(this.ctx.destination);
        this.bank = new SoundBank(this.ctx, this.output, this.library);
        this.bank.pitchSpread = this.pitchSpread;
        if (!this.prefs.legacy && !this.prefs.muted) this.bank.warm('walk-sand');
        this.master = this.bank.bus.sfx;
        this.applyVolume();
        if (this.useClips && !this.prefs.muted) this.bank.warm('shut');
        this.noiseBuf = this.makeNoise(1.5);
        // 無音の短い音（iOS で鳴る状態にする）
        const b = this.ctx.createBuffer(1, 1, 22050);
        const s = this.ctx.createBufferSource();
        s.buffer = b;
        s.connect(this.master);
        s.start(0);
        this.stats.unlocks++;
      }
      if (this.ctx.state !== 'running') void this.ctx.resume().then(() => this.onChange()).catch((e) => (this.stats.lastError = String(e)));
      else if (this.retryMusic) {
        const id = this.retryMusic;
        this.retryMusic = '';
        this.music(id, true);
      }
      this.stats.state = this.ctx.state;
    } catch (e) {
      this.stats.lastError = String(e);
    }
  }

  get ready(): boolean {
    return !!this.ctx && this.ctx.state === 'running' && !!this.master;
  }

  setVolume(v: number) {
    this.prefs.volume = Math.max(0, Math.min(1, v));
    this.applyVolume();
    writePrefs(this.prefs);
    this.onChange();
  }

  setMuted(m: boolean) {
    this.prefs.muted = m;
    this.applyVolume();
    writePrefs(this.prefs);
    if (m) {
      this.setTug(null);
      this.setAir(0, 0);
    }
    this.onChange();
  }

  private applyVolume() {
    if (!this.output || !this.ctx) return;
    const v = this.prefs.muted ? 0 : this.prefs.volume * this.prefs.volume;
    this.output.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    this.bank?.mix(this.prefs.mix);
    if (!v || !this.prefs.mix.music || this.prefs.legacy) this.stopMusic();
    if (!v || this.prefs.legacy) this.bank?.stopLoops();
  }

  setMix(bus: Bus, value: number) {
    this.prefs.mix[bus] = Math.min(1, Math.max(0, value));
    this.applyVolume();
    writePrefs(this.prefs);
    this.onChange();
  }

  setLegacy(value: boolean) {
    this.prefs.legacy = value;
    if (value) this.bank?.underwater(0);
    this.applyVolume();
    writePrefs(this.prefs);
    this.onChange();
  }

  get useClips() { return !!this.bank && !this.prefs.legacy && this.hasClips; }
  private hasClips = Object.keys(this.library).length > 0;

  hit(id: string, level = .5, pan = 0, rate = 1, when = 0, bus: Route = 'sfx', spread?: number) {
    if (!this.useClips || !this.canPlay() || !this.bank!.hit(id, level, pan, rate, when, bus, spread)) return false;
    this.stats.plays++;
    return true;
  }

  private stopMusic() {
    this.track?.stop();
    this.track = null;
    this.retryMusic = '';
  }

  private retryMusic = '';
  trial = false;
  shape?: () => CrabShape;
  clawSample(side: 'L' | 'R', open: boolean, level: number, pan: number) {
    if (!this.shape || !this.useClips) return false;
    const voice = clawVoice(this.shape(), side);
    return this.hit(open ? 'open' : side === 'R' ? 'shut' : 'shutSmall',
      level * voice.level, pan, voice.pitch, 0, 'sfx', this.trial ? this.pitchSpread : CLAW_AUDIO.spread);
  }
  pitchSpread = .02;
  equipmentVolume = 1;

  // 試聴専用。設定の保存と再生中の別系統を触らず、同じ出力とキャッシュを使う。
  compare(pool: typeof this.library, restartMusic: boolean) {
    this.trial = true;
    if (restartMusic) {
      this.stopMusic();
      this.nextMusic = 0;
    }
    for (const id of Object.keys(this.library)) delete this.library[id];
    Object.assign(this.library, pool);
    this.hasClips = Object.keys(pool).length > 0;
    if (!this.hasClips) this.bank?.stopLoops();
    if (this.bank) {
      this.bank.pitchSpread = this.pitchSpread;
      this.bank.warm('shut');
      this.bank.warm('walk-sand');
      if (restartMusic) this.music('daily', true);
    }
  }

  cue(id: string, level = .45, pan = 0, rate = 1, bus: Route = 'sfx', spread?: number, panTo = pan) {
    if (bus === 'sfx' && UI_SOUNDS.has(id)) bus = 'ui';
    if (this.useClips && this.canPlay() && this.prefs.mix[bus === 'ui' || bus === 'world' ? 'sfx' : bus])
      this.bank!.cue(id, level, pan, rate, bus, () => this.useClips && this.canPlay(), spread, panTo);
  }

  warm(id: string) {
    if (this.useClips && this.canPlay() && this.prefs.mix.sfx) this.bank!.warm(id);
  }

  moltSound(id: 'molt' | 'crack' | 'shed') {
    const v = bodyVoice(this.shape?.().radius ?? .267);
    this.cue(id, v.level * (id === 'shed' ? .23 : .38), 0, v.pitch);
  }

  music(id: string, gesture = false) {
    const ctx = this.ctx;
    if (!this.useClips || !ctx || !this.canPlay() || !this.prefs.mix.music || this.track || (!gesture && ctx.currentTime < this.nextMusic)) return;
    const clip = this.library[id]?.[0];
    if (!clip) return;
    this.track = this.bank!.play(clip, 'music', false, error => {
      this.track = null;
      this.nextMusic = ctx.currentTime + 45 + Math.random() * 60;
      if (error) {
        this.stats.lastError = error;
        if (!gesture) this.retryMusic = id;
      }
    }, .6);
  }

  stopPreview() {
    this.master?.disconnect();
    this.setAir(0, 0);
    this.setTug(null);
    for (const c of Object.values(this.creak)) {
      c?.src.stop();
      c?.lfo.stop();
    }
  }

  private makeNoise(sec: number): AudioBuffer {
    const ctx = this.ctx!;
    const n = Math.floor(ctx.sampleRate * sec);
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    // 少し低い方へ寄せたノイズ（砂のざらつき）
    let last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      last = last * 0.55 + w * 0.45;
      d[i] = last;
    }
    return b;
  }

  private canPlay(): boolean {
    return this.ready && !this.prefs.muted && this.prefs.volume > 0.001;
  }

  private airLoop: { hum: OscillatorNode; hf: BiquadFilterNode; hg: GainNode; src: AudioBufferSourceNode; bf: BiquadFilterNode; bg: GainNode } | null = null;

  visitorSteps(volume: number, pan: number) {
    if (!this.canPlay() || volume <= .002) return;
    if (this.hit('visitor', volume, pan, 1, 0, 'world')) return;
    const now = this.ctx!.currentTime, out = this.outAt(pan, this.bank?.bus.world);
    for (let i = 0; i < 4; ++i) {
      const t = now + i * .46, v = volume * (.55 + i * .15);
      this.noiseBurst(t, .16, i % 2 ? 132 : 115, 1.25, v, out);
      this.noiseBurst(t + .075, .07, 680, 1.4, v * .14, out);
    }
    this.stats.plays++;
  }

  frogCall(volume: number, marking: number) {
    if (volume < .002 || !this.canPlay()) return;
    if (this.hit('frog', volume, 0, .95 + marking * .1, 0, 'world')) return;
    const ctx = this.ctx!, now = ctx.currentTime;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass'; filter.frequency.value = 880 + marking*240; filter.Q.value = 1.25;
    filter.connect(this.bank?.bus.world ?? this.master!);
    for (let i=0; i<5; i++) {
      const start=now+i*.065, osc=ctx.createOscillator();
      osc.type='sawtooth';
      osc.frequency.setValueAtTime(155+marking*30+i*4,start);
      osc.frequency.exponentialRampToValueAtTime(110+marking*25,start+.050);
      osc.connect(this.env(start,.006,.054,volume*.16)).connect(filter);
      osc.start(start); osc.stop(start+.060);
      if (i===4) osc.onended=()=>filter.disconnect();
    }
    this.stats.plays++;
  }

  /**
   * エアレーションの音（毎フレーム。AquaAir）：ポンプの小さな唸り（ダイヤフラムの約 50 Hz の倍音）と、泡のぷくぷくという水音。
   * hum / bubble = 0..1（距離で弱めた後）。両方 0 なら止める（ノードを捨てる：電源を切っている間は何も鳴らさない）
   */
  setAir(hum: number, bubble: number, pumpPan = 0, stonePan = 0, flow = .5) {
    hum *= this.equipmentVolume;
    bubble *= this.equipmentVolume;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    if (this.useClips && this.canPlay()) {
      if (!this.prefs.mix.ambience) hum = bubble = 0;
      if (this.bank!.loop('pump', hum * .3, 'ambience', 'pump', pumpPan, false, .97 + .06 * flow)) hum = 0;
      if (this.bank!.loop('air', bubble * .35, 'ambience', 'air', stonePan, false, .87 + .26 * flow)) bubble = 0;
    }
    if ((hum < 0.002 && bubble < 0.002) || !this.canPlay()) {
      if (this.airLoop) {
        const a = this.airLoop;
        this.airLoop = null;
        a.hg.gain.setTargetAtTime(0, now, 0.08);
        a.bg.gain.setTargetAtTime(0, now, 0.08);
        a.hum.stop(now + 0.5);
        a.src.stop(now + 0.5);
      }
      return;
    }
    if (!this.airLoop) {
      const hum = ctx.createOscillator();
      hum.type = 'triangle';
      hum.frequency.value = 100;
      const hf = ctx.createBiquadFilter();
      hf.type = 'lowpass';
      hf.frequency.value = 320;
      const hg = ctx.createGain();
      hg.gain.value = 0;
      const out = this.bank?.bus.ambience ?? this.master;
      hum.connect(hf).connect(hg).connect(out);
      hum.start();
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      src.playbackRate.value = 0.7;
      const bf = ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.value = 900;
      bf.Q.value = 2.2;
      const bg = ctx.createGain();
      bg.gain.value = 0;
      src.connect(bf).connect(bg).connect(out);
      src.start();
      this.airLoop = { hum, hf, hg, src, bf, bg };
    }
    const a = this.airLoop;
    a.hg.gain.setTargetAtTime(Math.min(0.05, hum * 0.05), now, 0.1);
    // （泡の水音：帯域を少し揺らして、ぷくぷくと粒立たせる）
    a.bg.gain.setTargetAtTime(Math.min(0.08, bubble * 0.08) * (0.7 + 0.3 * Math.random()), now, 0.05);
    a.bf.frequency.setTargetAtTime(700 + Math.random() * 700, now, 0.04);
  }

  /**
   * 引っ張っている間の音（毎フレーム）。null で止める。load = 張力 / 握る力（0..1+）、rub = 縁にこすれる強さ、
   * extV = 引き出しの速さ、env = 暴れる強さ（0..1）
   */
  setTug(t: { load: number; rub: number; extV: number; env: number } | null) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    const now = ctx.currentTime;
    if (this.useClips && this.bank!.loop('tug', t && this.canPlay() ? .1 + t.load * .28 + t.rub * .08 + t.extV * .15 : 0, 'sfx')) t = null;
    if (!t || !this.canPlay()) {
      if (this.scrape) {
        this.scrape.gain.gain.setTargetAtTime(0, now, 0.06);
        const s = this.scrape;
        this.scrape = null;
        s.src.stop(now + 0.4);
      }
      if (this.strain) {
        this.strain.gain.gain.setTargetAtTime(0, now, 0.06);
        const s = this.strain;
        this.strain = null;
        s.osc.stop(now + 0.4);
      }
      return;
    }
    if (!this.scrape) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.4;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(this.master);
      src.start();
      this.scrape = { src, filter, gain };
    }
    if (!this.strain) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 260;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(this.master);
      osc.start();
      this.strain = { osc, filter, gain };
    }
    const load = Math.max(0, Math.min(1.3, t.load));
    // こすれ：張っているほど・引き出しているほど大きく、張力で明るく（高く）なる
    const sg = Math.min(0.55, 0.04 + load * 0.22 + Math.min(1, t.rub * 0.4) * 0.12 + Math.min(1, t.extV * 6) * 0.25);
    this.scrape.gain.gain.setTargetAtTime(sg, now, 0.05);
    this.scrape.filter.frequency.setTargetAtTime(380 + load * 1500 + t.env * 600, now, 0.05);
    // 踏ん張り：強く張ったときだけ。張力で音程が上がる（ぐぐぐ…）
    const strainG = load > 0.45 ? Math.min(0.12, (load - 0.45) * 0.22) : 0;
    this.strain.gain.gain.setTargetAtTime(strainG, now, 0.08);
    this.strain.osc.frequency.setTargetAtTime(58 + load * 70 + t.env * 25, now, 0.08);
    this.strain.filter.frequency.setTargetAtTime(200 + load * 260, now, 0.08);
  }

  /** 短い「ぐっ」（生き物が引き戻した・暴れた）。level 0..1 */
  grunt(level: number) {
    if (!this.canPlay()) return;
    if (this.hit('grunt', .32 + level * .35)) return;
    const ctx = this.ctx!, now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(150 + level * 60, now);
    o.frequency.exponentialRampToValueAtTime(70, now + 0.14);
    const g = this.env(now, 0.005, 0.16, 0.16 + level * 0.14);
    o.connect(g).connect(this.master!);
    o.start(now);
    o.stop(now + 0.2);
    this.noiseBurst(now, 0.08, 500, 2, 0.05 + level * 0.08);
    this.stats.plays++;
  }

  /** 「スポン！」：抜けた瞬間。power 0..1 */
  pop(power: number) {
    if (!this.canPlay()) return;
    if (this.hit('pop', .45 + power * .4)) return;
    const ctx = this.ctx!, now = ctx.currentTime;
    // 1. 栓が抜ける破裂（短いノイズ・高めの帯域）
    this.noiseBurst(now, 0.06, 2400, 0.9, 0.35 + power * 0.2);
    // 2. 「ポン」：高い音から一気に下がる（音程の滑り）
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1350 + power * 300, now + 0.005);
    o.frequency.exponentialRampToValueAtTime(170, now + 0.13);
    const g = this.env(now, 0.004, 0.2, 0.5 + power * 0.25);
    o.connect(g).connect(this.master!);
    o.start(now);
    o.stop(now + 0.25);
    // 3. 低い「ドン」（勢い）
    const o2 = ctx.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(110, now);
    o2.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    const g2 = this.env(now, 0.003, 0.22, 0.35 * power + 0.15);
    o2.connect(g2).connect(this.master!);
    o2.start(now);
    o2.stop(now + 0.25);
    // 4. 泡の粒（後から少しずつ）
    for (let i = 0; i < 4; i++) this.bubble(now + 0.12 + i * 0.07 + Math.random() * 0.04, 0.12 + Math.random() * 0.08);
    this.stats.plays++;
  }

  /**
   * 「ちゅぽん」：ゴカイが砂から抜けた瞬間。power 0..1。吸い付いていた栓が抜ける湿った破裂 → 低く落ちる「ぽん」→
   * 伸びていた体が縮む「ぷるるん」（揺れながら上がる短い音）→ 泡の粒
   */
  slurp(power: number) {
    if (!this.canPlay()) return;
    if (this.hit('slurp', .35 + power * .4)) return;
    const ctx = this.ctx!, now = ctx.currentTime;
    // 1. 湿った破裂（低めの帯域のノイズ・短い）
    this.noiseBurst(now, 0.05, 900, 1.2, 0.28 + power * 0.18);
    // 2. 「ちゅ」→「ぽん」：高い所から一気に下がる
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(900 + power * 260, now + 0.004);
    o.frequency.exponentialRampToValueAtTime(120, now + 0.16);
    const g = this.env(now, 0.004, 0.22, 0.45 + power * 0.22);
    o.connect(g).connect(this.master!);
    o.start(now);
    o.stop(now + 0.26);
    // 3. 「ぷるるん」：体が縮んで揺れる（音程を揺らしながら上がる）
    const o2 = ctx.createOscillator();
    o2.type = 'triangle';
    const t2 = now + 0.1;
    o2.frequency.setValueAtTime(260, t2);
    o2.frequency.exponentialRampToValueAtTime(520 + power * 160, t2 + 0.22);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 22;
    const lg = ctx.createGain();
    lg.gain.value = 45;
    lfo.connect(lg).connect(o2.frequency);
    const g2 = this.env(t2, 0.01, 0.24, 0.12 + power * 0.08);
    o2.connect(g2).connect(this.master!);
    o2.start(t2);
    lfo.start(t2);
    o2.stop(t2 + 0.3);
    lfo.stop(t2 + 0.3);
    for (let i = 0; i < 3; i++) this.bubble(now + 0.16 + i * 0.08 + Math.random() * 0.04, 0.1 + Math.random() * 0.06);
    this.stats.plays++;
  }

  /** 泡：ぷくっ（短く上がる音） */
  bubble(at?: number, vol = 0.14) {
    if (!this.canPlay()) return;
    if (this.hit('bubble', vol * 1.8, 0, 1, at)) return;
    const ctx = this.ctx!, now = at ?? ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    const f = 520 + Math.random() * 500;
    o.frequency.setValueAtTime(f, now);
    o.frequency.exponentialRampToValueAtTime(f * 2.1, now + 0.06);
    const g = this.env(now, 0.003, 0.07, vol);
    o.connect(g).connect(this.master!);
    o.start(now);
    o.stop(now + 0.1);
  }

  /** 滑った：きしむ音 */
  slip() {
    if (!this.canPlay()) return;
    if (this.hit('slip')) return;
    const ctx = this.ctx!, now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(980, now);
    o.frequency.exponentialRampToValueAtTime(420, now + 0.16);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 3;
    const g = this.env(now, 0.005, 0.18, 0.12);
    o.connect(f).connect(g).connect(this.master!);
    o.start(now);
    o.stop(now + 0.22);
    this.noiseBurst(now, 0.14, 1600, 1.5, 0.12);
    this.stats.plays++;
  }

  /** 挟んだ・離した：小さなカチッ */
  click(close: boolean) {
    if (!this.canPlay()) return;
    if (this.hit(close ? 'clickOn' : 'clickOff', .32)) return;
    const now = this.ctx!.currentTime;
    this.noiseBurst(now, 0.025, close ? 3200 : 2200, 4, close ? 0.12 : 0.07);
  }

  /**
   * 噛み取る（食事の 1 口。顎脚が閉じる瞬間に合わせる）：kind ごとの音色。k = 1 口の大きさ（0..1）。
   * leaf = 藻・水草（しゃくっ：細かい繊維が切れる高めのノイズ 2 粒）、crunch = エビ（こりっ：殻が割れる鋭い破裂と短い高音）、
   * soft = 小魚（もぐっ：柔らかい低めのノイズと鈍い音）、squish = ゴカイ（むにゅ：湿った低いノイズと揺れて下がる音）。
   * どれも最後に口の中の水が動く小さな泡
   */
  munch(kind: 'leaf' | 'crunch' | 'soft' | 'squish', k = 0.5) {
    if (!this.canPlay()) return;
    const bite = bodyVoice(this.shape?.().radius ?? .267);
    if (this.hit('eat-' + kind, (.24 + .19 * Math.min(1, k * 4)) * bite.level, 0, bite.pitch, 0, 'sfx', .055)) return;
    const ctx = this.ctx!, now = ctx.currentTime;
    const v = 0.6 + 0.6 * Math.min(1, k * 4);
    const jit = 0.9 + Math.random() * 0.2;
    if (kind === 'leaf') {
      this.noiseBurst(now, 0.035, 3400 * jit, 2.5, 0.09 * v);
      this.noiseBurst(now + 0.045, 0.03, 2600 * jit, 3, 0.07 * v);
    } else if (kind === 'crunch') {
      this.noiseBurst(now, 0.022, 4200 * jit, 1.4, 0.16 * v);
      const o = ctx.createOscillator();
      o.type = 'square';
      o.frequency.setValueAtTime(1900 * jit, now);
      o.frequency.exponentialRampToValueAtTime(700, now + 0.03);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1800;
      f.Q.value = 4;
      const g = this.env(now, 0.002, 0.05, 0.05 * v);
      o.connect(f).connect(g).connect(this.master!);
      o.start(now);
      o.stop(now + 0.07);
      this.noiseBurst(now + 0.05, 0.03, 3000 * jit, 2, 0.07 * v);
    } else if (kind === 'soft') {
      this.noiseBurst(now, 0.07, 800 * jit, 1.1, 0.12 * v);
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(260 * jit, now);
      o.frequency.exponentialRampToValueAtTime(130, now + 0.09);
      const g = this.env(now, 0.004, 0.1, 0.08 * v);
      o.connect(g).connect(this.master!);
      o.start(now);
      o.stop(now + 0.12);
    } else {
      this.noiseBurst(now, 0.08, 620 * jit, 1.6, 0.12 * v);
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(340 * jit, now);
      o.frequency.exponentialRampToValueAtTime(150, now + 0.12);
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 28;
      const lg = ctx.createGain();
      lg.gain.value = 30;
      lfo.connect(lg).connect(o.frequency);
      const g = this.env(now, 0.006, 0.13, 0.07 * v);
      o.connect(g).connect(this.master!);
      o.start(now);
      lfo.start(now);
      o.stop(now + 0.15);
      lfo.stop(now + 0.15);
    }
    if (Math.random() < 0.6) this.bubble(now + 0.08 + Math.random() * 0.06, 0.04 + Math.random() * 0.03);
    this.stats.plays++;
  }

  /** 食べ終えた：ごくん（低く短い音と、口の中の水が動く泡 2 粒） */
  gulp() {
    if (!this.canPlay()) return;
    if (this.hit('gulp', .36)) return;
    const ctx = this.ctx!, now = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(220, now);
    o.frequency.exponentialRampToValueAtTime(95, now + 0.12);
    const g = this.env(now, 0.008, 0.16, 0.14);
    o.connect(g).connect(this.master!);
    o.start(now);
    o.stop(now + 0.2);
    this.noiseBurst(now, 0.06, 500, 1.4, 0.05);
    this.bubble(now + 0.1, 0.07);
    this.bubble(now + 0.17, 0.05);
    this.stats.plays++;
  }

  /** 食べられない物を押し戻した：ぷっ（短い息のようなノイズと泡）。bring = 口元へ運んだ物 */
  spit(bring: boolean) {
    if (!this.canPlay()) return;
    if (this.hit(bring ? 'spitHeld' : 'spit', .32)) return;
    const now = this.ctx!.currentTime;
    this.noiseBurst(now, 0.05, bring ? 1300 : 1800, 1.2, bring ? 0.08 : 0.04);
    this.bubble(now + 0.03, 0.06);
    if (bring) this.bubble(now + 0.09, 0.05);
    this.stats.plays++;
  }

  /** 藻をむしり取った：細かく裂ける音 */
  tear() {
    if (!this.canPlay()) return;
    if (this.hit('tear', .36)) return;
    const now = this.ctx!.currentTime;
    for (let i = 0; i < 3; i++) this.noiseBurst(now + i * 0.03, 0.025, 2200 + i * 500, 2.2, 0.06);
    this.stats.plays++;
  }

  // ---------------- 鋏の音（2026-11-29：空振り・接触・滑り・解放。左右の鋏で音の位置を変える） ----------------

  /** 音の位置（−1 = 左 … 1 = 右）の出口。StereoPanner が無い環境はそのまま */
  private outAt(pan: number, target = this.master!): AudioNode {
    const ctx = this.ctx!;
    if (typeof ctx.createStereoPanner !== 'function') return target;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(target);
    return p;
  }

  /** 何も挟まずに閉じきった：硬いカチッ（2 つの短い破裂） */
  clawShut(pan = 0, big = true) {
    if (!this.canPlay()) return;
    if (this.clawSample(big ? 'R' : 'L', false, .46, pan)) return;
    const ctx = this.ctx!, now = ctx.currentTime, out = this.outAt(pan);
    this.noiseBurst(now, 0.016, big ? 3600 : 4300, 5, 0.16, out);
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.setValueAtTime(big ? 2300 : 2800, now);
    o.frequency.exponentialRampToValueAtTime(big ? 1500 : 1900, now + 0.02);
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2400;
    f.Q.value = 6;
    const g = this.env(now, 0.001, 0.028, 0.05);
    o.connect(f).connect(g).connect(out);
    o.start(now);
    o.stop(now + 0.04);
    this.noiseBurst(now + 0.012, 0.012, 5200, 4, 0.06, out);
    this.stats.plays++;
  }

  /**
   * 物を挟んだ瞬間の接触の音（材質ごと）：stone = コツッ、shell = カチ（高め）、wood = コトッ（低め）、plant = クシュッ、
   * soft = 柔らかく湿った音（生き物）。k = 強さ（0..1。握る強さ・挟んだ速さ）
   */
  clawTouch(kind: 'stone' | 'shell' | 'plant' | 'soft' | 'wood' | 'glass', pan = 0, k = 0.7, mass = .2) {
    if (!this.canPlay()) return;
    const weight = Math.min(1, mass / (mass + .3));
    if (this.hit('touch-' + kind, .12 + .35 * k + .14 * weight, pan, 1 + k * .08 - weight * .18)) return;
    const ctx = this.ctx!, now = ctx.currentTime, out = this.outAt(pan);
    const v = 0.55 + 0.45 * Math.max(0, Math.min(1, k)), jit = 0.92 + Math.random() * 0.16;
    const tone = (type: OscillatorType, f0: number, f1: number, len: number, vol: number, q = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.setValueAtTime(f0 * jit, now);
      o.frequency.exponentialRampToValueAtTime(f1 * jit, now + len);
      const g = this.env(now, 0.002, len, vol * v);
      if (q > 0) {
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = f0;
        f.Q.value = q;
        o.connect(f).connect(g).connect(out);
      } else o.connect(g).connect(out);
      o.start(now);
      o.stop(now + len + 0.02);
    };
    if (kind === 'stone') {
      this.noiseBurst(now, 0.03, 1700 * jit, 3, 0.16 * v, out);
      tone('triangle', 880, 520, 0.05, 0.09);
    } else if (kind === 'shell') {
      this.noiseBurst(now, 0.022, 2900 * jit, 4, 0.13 * v, out);
      tone('triangle', 1500, 980, 0.04, 0.07);
    } else if (kind === 'glass') {
      // ガラス・管（壁のノック）：軽い高めのコツッと、短く澄んだ響き
      this.noiseBurst(now, 0.012, 4200 * jit, 5, 0.08 * v, out);
      tone('sine', 2350, 2250, 0.11, 0.05);
      tone('sine', 4700, 4500, 0.05, 0.018);
    } else if (kind === 'wood') {
      this.noiseBurst(now, 0.04, 850 * jit, 2.2, 0.15 * v, out);
      tone('sine', 420, 300, 0.07, 0.1);
    } else if (kind === 'plant') {
      this.noiseBurst(now, 0.06, 3200 * jit, 1.1, 0.1 * v, out);
      this.noiseBurst(now + 0.025, 0.05, 4600 * jit, 1.4, 0.06 * v, out);
    } else {
      this.noiseBurst(now, 0.085, 520 * jit, 1.3, 0.13 * v, out);
      tone('sine', 240, 120, 0.1, 0.08);
      this.bubble(now + 0.05, 0.035);
    }
    this.stats.plays++;
  }

  /** 手放した：控えめなパチッ（指が開く音と小さな水の動き） */
  clawRelease(pan = 0, held = true, side: 'L' | 'R' = 'R') {
    if (!this.canPlay()) return;
    if (this.clawSample(side, true, .34, pan)) {
      if (held) this.cue('release', .13, pan);
      return;
    }
    if (this.hit(held ? 'release' : 'open', held ? .32 : .19, pan)) return;
    const ctx = this.ctx!, now = ctx.currentTime, out = this.outAt(pan);
    this.noiseBurst(now, 0.022, 2500, 2.4, held ? 0.08 : 0.04, out);
    this.noiseBurst(now + 0.01, 0.018, 1400, 2, held ? 0.05 : 0.025, out);
    if (held) this.bubble(now + 0.03, 0.03);
    this.stats.plays++;
  }

  /** 鋏の滑り・きしみ（左右それぞれ・続く音）：ノイズ → 狭い帯域（揺らす）→ 音量。level 0 で止める */
  private creak: Record<'R' | 'L', { src: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; pan: StereoPannerNode | null; lfo: OscillatorNode } | null> = { R: null, L: null };

  /** 毎フレーム：level = 滑りそうな度合い（0..1）。演出と物理の滑り（つかみ点の滑り・滑り落ちるまでの時間）は同じ値 */
  setClawStrain(side: 'R' | 'L', level: number, pan = 0) {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    let c = this.creak[side];
    const active = this.canPlay() && level > 0.04;
    const replaced = this.useClips && this.bank!.loop('creak', active ? level * .25 : 0, 'sfx', 'creak' + side, pan);
    const on = active && !replaced;
    if (!c && !on) return;
    if (c && !on) {
      c.gain.gain.setTargetAtTime(0, ctx.currentTime, .04);
      c.src.stop(ctx.currentTime + .24);
      c.lfo.stop(ctx.currentTime + .24);
      this.creak[side] = null;
      return;
    }
    if (!c) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      filter.Q.value = 9;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const pan = typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
      // きしみ：帯域の高さを小刻みに揺らす（爪が表面を引っかく感じ）
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 23;
      const lg = ctx.createGain();
      lg.gain.value = 260;
      lfo.connect(lg).connect(filter.frequency);
      src.connect(filter).connect(gain);
      if (pan) gain.connect(pan).connect(this.master);
      else gain.connect(this.master);
      src.start();
      lfo.start();
      c = this.creak[side] = { src, filter, gain, pan, lfo };
    }
    const t = ctx.currentTime, L = on ? Math.min(1, level) : 0;
    c.gain.gain.setTargetAtTime(L * L * 0.09, t, 0.04);
    c.filter.frequency.setTargetAtTime(650 + L * 1100, t, 0.05);
    c.lfo.frequency.setTargetAtTime(14 + L * 22, t, 0.1);
    if (c.pan) c.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), t, 0.05);
  }

  /** 音量の包絡（立ち上がり a 秒・全体 len 秒、最大 peak） */
  private env(now: number, a: number, len: number, peak: number): GainNode {
    const g = this.ctx!.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), now + a);
    g.gain.exponentialRampToValueAtTime(0.0001, now + len);
    return g;
  }

  /** 短いノイズ（帯域 freq・鋭さ q・出口 out = 既定は全体の音量） */
  private noiseBurst(now: number, len: number, freq: number, q: number, vol: number, out: AudioNode | null = null) {
    const ctx = this.ctx!;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.env(now, 0.003, len, vol);
    s.connect(f).connect(g).connect(out ?? this.master!);
    s.start(now, Math.random() * 0.5);
    s.stop(now + len + 0.02);
  }
}

const UI_SOUNDS = new Set(['select','confirm','cancel','save','record','photo','discover']);

function readPrefs(): AudioPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(AUDIO_KEY) ?? 'null');
    if (v && typeof v.volume === 'number' && typeof v.muted === 'boolean') {
      const p = defaults();
      for (const key of Object.keys(p.mix) as Bus[]) {
        if (Number.isFinite(v.mix?.[key])) p.mix[key] = Math.min(1, Math.max(0, v.mix[key]));
      }
      return { ...p, volume: Math.max(0, Math.min(1, v.volume)), muted: v.muted, legacy: v.legacy === true };
    }
  } catch {
    /* 読めなければ既定 */
  }
  return defaults();
}

function writePrefs(p: AudioPrefs) {
  try {
    savePreference(AUDIO_KEY, JSON.stringify(p));
  } catch {
    /* 覚えられない環境では、このページの間だけ */
  }
}

/**
 * 右上のメニューの「音」ボタンと設定の欄（ミュート・音量・試し聞き）。欄の上の指はゲームに渡さない
 */
export class AudioMenu {
  readonly button: HTMLButtonElement;
  readonly panel: HTMLElement;

  constructor(menu: HTMLElement, private readonly audio: AquaAudio) {
    this.button = document.createElement('button');
    this.button.type = 'button';
    this.button.className = 'menu-btn audio-btn';
    this.button.setAttribute('aria-label', '音と設定');
    this.button.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.button.addEventListener('click', () => this.toggle());
    menu.appendChild(this.button);

    const p = document.createElement('div');
    p.id = 'audio-panel';
    p.setAttribute('role', 'dialog');
    p.setAttribute('aria-label', '音と設定');
    p.innerHTML = `<div class="head"><b>音と設定</b><button type="button" class="close" aria-label="閉じる">×</button></div>
      <label class="row"><input type="checkbox" data-k="mute"> 消音（ミュート）</label>
      <label class="row">音量 <input type="range" min="0" max="100" step="5" data-k="vol"><span data-k="v"></span></label>
      ${Object.entries(labels).map(([k, label]) => `<label class="row">${label} <input type="range" min="0" max="100" step="5" data-bus="${k}"><span data-value="${k}"></span></label>`).join('')}
      <label class="row"><input type="checkbox" data-k="legacy"> 従来音だけで遊ぶ</label>
      <div class="row"><button type="button" data-k="test">試しに鳴らす</button>${IS_APP ? '' : '<a href="./sound-lab.html" style="color:inherit">音響試聴室へ</a>'}</div>
      <div class="sub" data-k="st"></div>`;
    document.body.appendChild(p);
    this.panel = p;
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'wheel', 'contextmenu'] as const) p.addEventListener(t, (e) => e.stopPropagation());
    p.querySelector('.close')!.addEventListener('click', () => this.toggle(false));
    const mute = p.querySelector<HTMLInputElement>('[data-k="mute"]')!;
    const vol = p.querySelector<HTMLInputElement>('[data-k="vol"]')!;
    mute.addEventListener('change', () => audio.setMuted(mute.checked));
    vol.addEventListener('input', () => audio.setVolume(Number(vol.value) / 100));
    for (const range of p.querySelectorAll<HTMLInputElement>('[data-bus]'))
      range.addEventListener('input', () => audio.setMix(range.dataset.bus as Bus, Number(range.value) / 100));
    const legacy = p.querySelector<HTMLInputElement>('[data-k="legacy"]')!;
    legacy.addEventListener('change', () => audio.setLegacy(legacy.checked));
    p.querySelector('[data-k="test"]')!.addEventListener('click', () => {
      audio.unlock();
      setTimeout(() => audio.pop(0.8), 30);
    });
    p.addEventListener('change', e => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'checkbox') audio.cue('confirm', .2);
    });
    audio.onChange = () => this.render();
    this.render();
  }

  toggle(on = !this.panel.classList.contains('show')) {
    this.panel.classList.toggle('show', on);
    this.button.classList.toggle('on', on);
    this.render();
  }

  render() {
    const a = this.audio, P = a.prefs;
    this.button.textContent = P.muted || P.volume <= 0.001 ? '🔇' : '🔊';
    this.button.title = P.muted ? '音：消音中（音と設定）' : `音：${Math.round(P.volume * 100)}（音と設定）`;
    const p = this.panel;
    p.querySelector<HTMLInputElement>('[data-k="mute"]')!.checked = P.muted;
    p.querySelector<HTMLInputElement>('[data-k="legacy"]')!.checked = P.legacy;
    for (const k of Object.keys(P.mix) as Bus[]) {
      const value = String(Math.round(P.mix[k] * 100));
      p.querySelector<HTMLInputElement>('[data-bus="' + k + '"]')!.value = value;
      p.querySelector('[data-value="' + k + '"]')!.textContent = value;
    }
    p.querySelector<HTMLInputElement>('[data-k="vol"]')!.value = String(Math.round(P.volume * 100));
    p.querySelector('[data-k="v"]')!.textContent = `${Math.round(P.volume * 100)}`;
    const st = !a.ctx ? '画面に触れると音が出せるようになります' : a.ctx.state === 'running' ? '音を出せます（端末の消音スイッチが入っていると鳴らないことがあります）' : `音の準備中（${a.ctx.state}）：画面に触れてください`;
    p.querySelector('[data-k="st"]')!.textContent = st;
  }
}
