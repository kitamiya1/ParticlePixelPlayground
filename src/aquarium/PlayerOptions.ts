import { CAM_STYLE_LABEL, QUALITIES, QUALITY_LABEL, type CamStyle, type UiPrefStore } from './AquaUiPrefs';
import { FOCUS_SCHEMES, FOCUS_SCHEME_LABEL } from './AquaClawFocus';
import { PAD_TUNE } from './AquaPadMap';
import { CREATURE_ROSTER } from './AquaCreatureRoster';
import { CRAB_SKINS, type CrabSkin } from './AquaSawagani';
import { savePreference } from './AquaPlatform';
import type { Input } from '../game/Input';
import { element, type PlayerMenu } from './PlayerMenu';

const pref = 'ppp-aquarium:player-controls';
const actions: Record<string,string> = {
  KeyW:'前へ',KeyS:'後ろへ',KeyA:'左へ',KeyD:'右へ',KeyQ:'左のハサミ',KeyE:'右のハサミ',
  KeyF:'砂を扱う',KeyG:'掘る／盛る',KeyJ:'食べる',KeyV:'視点',KeyN:'脱皮',KeyC:'肩越し',KeyY:'構える',
  KeyX:'集中時の左手首 ＋',KeyZ:'集中時の左手首 −',
};
const allowed = (code: string) => Object.hasOwn(actions,code);
const toggle: [boolean,string][] = [[true,'オン'],[false,'オフ']];
export class PlayerOptions {
  private map: Record<string,string> = {};
  private pad = { speed:1, dead:.18, invert:false, aim:0 };
  drift = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  constructor(private m: PlayerMenu, readonly ui: UiPrefStore, private input: Input) {
    try {
      const saved = JSON.parse(localStorage.getItem(pref) ?? '{}');
      const p = saved.pad;
      if (p && p.speed >= .5 && p.speed <= 2 && p.dead >= .05 && p.dead <= .4)
        this.pad = { speed:+p.speed, dead:+p.dead, invert:!!p.invert, aim:p.aim === 1 ? 1 : 0 };
      if (typeof saved.drift === 'boolean') this.drift = saved.drift;
      const map = saved.map;
      if (map && typeof map === 'object' && Object.keys(map).every(k => allowed(k) && typeof map[k] === 'string' && allowed(map[k])) &&
          new Set(Object.keys(actions).map(k => map[k] ?? k)).size === Object.keys(actions).length) this.map = map;
    } catch { /* 端末設定を読めなくても操作可能 */ }
    this.apply(false);
  }
  apply(write = true) {
    this.input.keyMap = this.map;
    const p = this.pad;
    Object.assign(PAD_TUNE, { lookX:520*p.speed, lookY:360*p.speed, lookInvY:p.invert, deadL:p.dead, deadR:p.dead, clawStyle:p.aim });
    if (write) try { savePreference(pref,JSON.stringify({map:this.map,pad:p,drift:this.drift})); } catch { /* この回のみ */ }
  }
  key = (code: string) => (Object.keys(this.map).find(k => this.map[k] === code) ?? code).replace(/^Key/,'');
  open(back: () => void, layout?: () => void) {
    const m = this.m, ui = this.ui, a = m.audio;
    const again = () => this.open(back, layout);
    m.page('オプション', back);
    m.button('画質と表示', () => {
      m.page('画質と表示',again);
      const p = ui.prefs;
      m.choice('画質',p.quality,QUALITIES.map(k => [k,QUALITY_LABEL[k]]),quality => ui.set({quality}));
      m.note('端末が熱くなったら省電力に。標準では負荷に合わせて画質を調整します。');
      m.choice('挟める場所の印',p.clawMarks,toggle,clawMarks => ui.set({clawMarks}));
      m.choice('物の名前と操作案内',p.guides,toggle,guides => ui.set({guides}));
      m.choice('サワガニの姿',p.crabSkin,(Object.keys(CRAB_SKINS) as CrabSkin[]).map(k=>[k,CRAB_SKINS[k]]),crabSkin => ui.set({crabSkin}));
    });
    m.button('音響', () => {
      m.page('音響',again);
      m.choice('消音',a.prefs.muted,toggle,x => a.setMuted(x));
      m.range('全体',a.prefs.volume,x => a.setVolume(x));
      for (const [bus,name] of [['ambience','環境音'],['sfx','効果音'],['music','BGM']] as const)
        m.range(name, a.prefs.mix[bus],x => a.setMix(bus,x));
      m.choice('音源',a.prefs.legacy,[[false,'標準'],[true,'従来']],x => a.setLegacy(x));
      m.button('音を確かめる', () => a.bubble());
    });
    m.button('カメラと集中モード', () => {
      const p = ui.prefs;
      m.page('カメラと集中モード',again);
      m.choice('冒険カメラ',p.camStyle,(Object.keys(CAM_STYLE_LABEL) as CamStyle[]).map(k=>[k,CAM_STYLE_LABEL[k]]),camStyle => ui.set({camStyle}));
      m.choice<'work'|'fp'>('集中時の視点',p.focusCam,[['work','見下ろし'],['fp','一人称']],focusCam => ui.set({focusCam}));
      m.choice('腕の動き',p.focusScheme,FOCUS_SCHEMES.map(k => [k, FOCUS_SCHEME_LABEL[k]]),focusScheme => ui.set({focusScheme}));
      m.choice('タイトルのカメラ移動',this.drift,toggle,x => { this.drift = x; this.apply(); });
    });
    m.button('キーボード', () => this.keys(again));
    m.button('ゲームパッド', () => {
      m.page('ゲームパッド',again);
      m.note('メニューは十字キーで移動、A で決定、B で戻ります。遊んでいるときは Menu で休憩。');
      m.range('視点の速さ',this.pad.speed,x => { this.pad.speed=x; this.apply(); },50,200);
      m.range('スティックの遊び',this.pad.dead,x => { this.pad.dead=x; this.apply(); },5,40,1);
      m.choice('視点の上下反転',this.pad.invert,toggle,x => { this.pad.invert=x; this.apply(); });
      m.choice('ハサミの狙い方',this.pad.aim,[[0,'自動＋手動'],[1,'視点の方向']],x => { this.pad.aim=x; this.apply(); });
    });
    m.button('スマートフォン', () => {
      m.page('スマートフォン',again);
      const p = ui.prefs;
      const grips: ['hold'|'toggle',string][] = [['toggle','タップで切替'],['hold','長押し']];
      m.choice('ハサミ',p.grabMode,grips,grabMode => ui.set({grabMode}));
      m.choice('集中時のハサミ',p.focusToggle,grips,focusToggle => ui.set({focusToggle}));
      m.choice('ボタン名',p.labels,toggle,labels => ui.set({labels}));
      m.range('ボタンの大きさ',p.btnScale,btnScale => ui.set({btnScale}),55,110);
      m.range('ボタンの濃さ',p.btnAlpha,btnAlpha => ui.set({btnAlpha}),8,60,1);
      if (layout) m.button('ボタンの配置を編集',layout);
      else m.note('タッチ端末ではプレイ中に、ボタンの配置も変えられます。');
    });
  }
  private keys(back: () => void) {
    const m = this.m;
    m.page('キーボード',back);
    m.note('変更したい操作を選んで、一覧のキー同士を入れ替えます。');
    for (const [action,name] of Object.entries(actions)) {
      const b = m.button(name, () => {
        const old = 'Key' + this.key(action);
        const cancel = () => this.keys(back);
        m.page(name,cancel);
        const note = m.note('新しいキーを押してください。使用中のキーは入れ替わります。');
        m.button('やめる',cancel);
        m.capture(code => {
          if (code === 'Escape') return cancel();
          if (!allowed(code)) { note.textContent = '選べるキー　' + Object.keys(actions).map(this.key).join(' '); return; }
          const other = this.map[code] ?? code;
          this.map[code] = action;
          this.map[old] = other;
          this.apply();
          cancel();
        });
      });
      element(b,'strong','',this.key(action));
    }
    m.button('標準の割り当てに戻す', () => { this.map={}; this.apply(); this.keys(back); });
  }
  credits(back: () => void) {
    const m = this.m;
    m.page('クレジット',back);
    const link = (name: string, href: string) => {
      const a = element(m.content,'a','',name);
      a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
    };
    const repo = 'https://github.com/kitamiya1/ParticlePixelPlayground/blob/main/docs/aquarium/';
    m.note('制作　Particle Pixel Playground');
    link('なちゃっと水族館 / cda-social　Fish Kit · CC0','./creature-kit/LICENSE-fish-kit.txt');
    link('Squid & Shrimp Kit · CC0','./creature-kit/LICENSE-squid-shrimp-kit.txt');
    link('ffish.asia / floraZia.com　サワガニの可動標本 · CC0','https://sketchfab.com/3d-models/35559c2236d04c1a80ccbe08cae863c6');
    for (const {source} of CREATURE_ROSTER) {
      if (source.credit) link(source.credit.replace(/（https?:[^）]+）/,'') + ' · ' + source.license, source.url);
    }
    link('Free Game 3D Assets　家具と道具 · CC0','https://3d.freegameui.net/');
    link('CC0 1.0','https://creativecommons.org/publicdomain/zero/1.0/deed.ja');
    link('Creative Commons 表示 4.0','https://creativecommons.org/licenses/by/4.0/deed.ja');
    link('生き物・模型の出典と改変内容',repo+'model-ledger.md');
    m.note('水音と生活音　Web Audio・Stable Audio 3 出力素材');
    link('音響制作・素材台帳と利用条件',repo+'audio/README.md');
    link('© 2010–2026 three.js authors · MIT License','./three-LICENSE.txt');
  }
}
