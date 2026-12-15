import type { Input } from '../game/Input';
import type { UiPrefStore } from './AquaUiPrefs';
import type { SaveContext } from './AquaSave';
import type { AquaAudio } from './AquaAudio';
import { PlayerMenu, element, symbol } from './PlayerMenu';
import { TitleWorlds, type StartGame } from './TitleWorlds';
import { PlayerOptions } from './PlayerOptions';
import { houseClock } from './AquaHomeTime';
import { IS_APP } from './AquaPlatform';
import { joinUrl, maxGuests } from './coop/Link';

// 仮題とロゴ。文字は画面幅に合わせる。正式ロゴはこの SVG と差し替える。
export const BRAND = {
  name: 'カニ日和',
  mark: `<svg viewBox="0 0 84 55" aria-hidden="true" fill="currentColor">
  <path d="M22 30C19 14 65 14 62 30C60 48 24 48 22 30ZM19 19C10 23 2 12 10 3L13 11L21 6Q27 13 19 19ZM65 19C74 23 82 12 74 3L71 11L63 6Q57 13 65 19Z"/>
  <g fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
  <path d="M17 16Q15 28 27 29M67 16Q69 28 57 29M26 32L13 29L6 35M58 32L71 29L78 35M28 35L16 37L11 44M56 35L68 37L73 44M32 39L24 43L21 50M52 39L60 43L63 50M34 21V15M50 21V15"/>
  </g><circle cx="34" cy="14" r="3.5"/><circle cx="50" cy="14" r="3.5"/>
  <path d="M37 29Q42 34 47 29" stroke="#933e29" fill="none" stroke-width="2" stroke-linecap="round"/></svg>`,
};

type Play = {
  connected: () => boolean;
  visits?: () => void;
  friends?: () => void;
  invite?: () => void;
  pauseAllowed: () => boolean;
  backInGame: () => boolean;
  release: () => void;
  flush: () => Promise<boolean>;
  file: () => void;
  more: () => HTMLElement;
  savePanel: () => void;
  returnHome: () => void;
  journal: () => void;
  guide: () => void;
  layout?: () => void;
  hints: () => boolean;
  toggleHints: () => void;
  molt: () => void;
  canMolt: () => boolean;
};

export class AquaFront {
  readonly m: PlayerMenu;
  readonly options: PlayerOptions;
  private worlds!: TitleWorlds;
  private clock?: HTMLElement;
  private game?: Play;
  private slot = 1;
  private ready = false;
  private syncSound?: () => void;
  get paused() { return this.ready && this.m.root.open; }
  constructor(audio: AquaAudio, ui: UiPrefStore, input: Input) {
    this.m = new PlayerMenu(audio);
    this.options = new PlayerOptions(this.m, ui, input);
    document.title = BRAND.name;
  }
  async title(ctx: SaveContext, draw: (dt: number, seconds: number) => void): Promise<StartGame> {
    const m = this.m;
    this.worlds = new TitleWorlds(m, ctx, this.home);
    await this.worlds.read();
    document.body.classList.add('sea-boot');
    this.home();
    let next = 0, elapsed = 0, frame = 0;
    const animate = (now: number) => {
      frame = requestAnimationFrame(animate);
      m.poll();
      this.syncSound?.();
      const rate = this.options.ui.prefs.quality === 'power' ? 15 : 24;
      if (now - next < 1000/rate - 1 || document.hidden) return;
      const dt = Math.min(.075, (now - next)/1000);
      next = now;
      elapsed += dt;
      const seconds = 95 + elapsed * 1.4;
      const clock = houseClock(seconds);
      if (this.clock) this.clock.textContent = clock.label.split(' ')[1];
      draw(dt, seconds);
    };
    animate(performance.now());
    const result = await this.worlds.chosen;
    this.slot = result.slot;
    m.page('水槽へ', () => {}, 'sea-depart');
    element(m.content,'div','sea-mark').innerHTML = BRAND.mark;
    element(m.content,'p','','水槽へ…');
    await new Promise(resolve => setTimeout(resolve, 440));
    cancelAnimationFrame(frame);
    return result;
  }
  private home = () => {
    const m = this.m, shelf = this.worlds;
    m.page(BRAND.name, () => this.watch(), 'sea-title');
    const title = element(m.root, 'div', 'sea-title-main');
    const logo = element(title,'div','sea-logo');
    element(logo,'div','sea-mark').innerHTML = BRAND.mark;
    element(logo,'h1','',BRAND.name);
    element(logo,'div','sea-caption','水槽の、小さな暮らし');
    m.content = element(title, 'nav');
    const latest = shelf.latest;
    if (latest) m.button('つづきから', () => shelf.list('load'), 'play');
    m.button('はじめから', () => shelf.list('new'), latest ? 'add' : 'play');
    if (!IS_APP) m.button('みんなで遊ぶ', () => this.coop(), 'people');
    if (!IS_APP) m.button('水槽めぐり', () => {
      m.page('水槽めぐり', this.home);
      m.note('渓流から干潟や海へ。水槽ボタンで移動し、出会ったカニに交代できます。見本の配置で暮らす、独立した自動保存の世界です。');
      m.button('水槽めぐりで暮らす', () => location.assign('?habitats'), 'play');
      m.button('タイトルへ戻る', this.home, 'back');
    }, 'eye');
    m.button('セーブ管理', () => shelf.list('manage'), 'save');
    m.button('オプション', () => this.options.open(this.home), 'options');
    m.button('クレジット', () => this.options.credits(this.home), 'book');
    const nav = m.content;
    m.content = element(m.root, 'div','sea-tools');
    const audio = m.audio;
    let muted = !audio.ready || audio.prefs.muted;
    let pressed: boolean | undefined;
    const b = m.button('', () => {
      audio.unlock();
      audio.setMuted(!(pressed ?? muted));
      pressed = undefined;
    });
    b.onpointerdown = () => { pressed = muted; };
    b.onpointercancel = () => { pressed = undefined; };
    this.syncSound = () => {
      if (!b.isConnected) { this.syncSound = undefined; return; }
      const value = !audio.ready || audio.prefs.muted;
      if (value === muted && b.title) return;
      muted = value;
      b.innerHTML = symbol(muted ? 'mute' : 'sound');
      b.title = muted ? '音を出す' : '消音';
      b.setAttribute('aria-label', b.title);
    };
    this.syncSound();
    m.button('水槽を眺める', () => this.watch(), 'eye');
    m.content = nav;
    const time = element(m.root,'div','sea-time');
    time.innerHTML = symbol('sun');
    this.clock = element(time,'span');
  };
  private watch() {
    this.m.page('水槽を眺める', this.home, 'sea-watch');
    const b = this.m.button('メニューに戻る', this.home, 'back');
    b.setAttribute('aria-label','メニューに戻る');
  }
  private coop() {
    const m = this.m;
    m.page('みんなの水槽', this.home);
    m.note('いつもの水槽で最大' + (maxGuests+1) + '人まで。休憩メニューの「水槽と仲間」から友だちを招待できます。');
    m.button('自分の水槽を選ぶ', () => this.worlds.list(this.worlds.latest ? 'load' : 'new'), 'people');
    m.button('招待を受けて参加', () => location.assign(joinUrl), 'play');
    m.button('以前の協力用の水槽', () => location.assign('?coop=host'), 'people');
    m.button('協力工作机を開く', () => location.assign('?coop=host&trial=machines&home=1'), 'add');
    m.note('招く人は水槽を開いたまま、信頼できる友だちに招待リンクを送ります。通話は参加後に「声」から。マイクは最初はオフです。');
  }
  attach(menu: HTMLElement, game: Play) {
    this.game = game;
    const b = element(menu,'button','menu-btn sea-pause','Ⅱ');
    b.title = '休憩メニュー（Esc）';
    b.setAttribute('aria-label','休憩メニュー');
    b.onclick = () => this.pause();
    menu.prepend(b);
    window.addEventListener('keydown', e => {
      if (this.m.root.open || e.repeat || e.code !== 'Escape' || game.backInGame() || !game.pauseAllowed()) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      this.pause();
    }, true);
    this.m.close();
    this.ready = true;
    document.body.classList.remove('sea-boot');
    document.body.classList.add('sea-playing');
  }
  pause(guide = false) {
    const g = this.game;
    if (!this.ready || !g?.pauseAllowed()) return;
    g.release();
    if (guide) g.guide();
    else this.rest();
  }
  private rest = () => {
    const m = this.m, g = this.game!;
    const resume = () => m.close();
    m.page('ひとやすみ　水槽 ' + this.slot, resume);
    if (g.connected()) m.note('友だちが参加中です。メニューを開いても時間は進みます。タイトルに戻ると通信を終了します。');
    m.button('遊びに戻る', resume, 'play');
    if (g.canMolt()) m.button('脱皮する', () => { resume(); g.molt(); });
    m.button('水辺の図鑑', () => { resume(); g.journal(); }, 'book');
    if (g.visits || g.friends || g.invite) m.button('水槽と仲間', () => {
      m.page('水槽と仲間', this.rest);
      if (g.visits) m.button('水槽めぐり', () => { resume(); g.visits!(); });
      if (g.friends) m.button('仲間への指示', () => { resume(); g.friends!(); });
      if (g.invite) m.button('友だちを招待', () => { resume(); g.invite!(); });
    }, 'people');
    m.button('遊び方', () => g.guide(), 'book');
    m.button('ヒントを' + (g.hints() ? '休む' : 'もう一度見る'), () => { g.toggleHints(); this.rest(); });
    m.button('オプション', () => this.options.open(this.rest, g.layout && (() => { resume(); g.layout!(); })), 'options');
    m.button('セーブ', () => {
      m.page('水槽 ' + this.slot + ' の記録', this.rest);
      m.note('遊んでいる間は自動で保存します。別の水槽を選ぶときはタイトルへ戻ってください。');
      m.button('今すぐ保存', async () => { m.note(await g.flush() ? '保存しました。' : '保存できません。バックアップを書き出してください。'); });
      m.button('バックアップを書き出す', g.file);
      m.button('その他の保存操作', () => { resume(); g.savePanel(); });
    }, 'save');
    m.button('詳しい操作を読む', () => {
      m.page('詳しい操作', this.rest);
      const body = g.more();
      body.className = 'sea-guide';
      m.content.append(body);
      m.button('休憩に戻る', this.rest);
    });
    m.button('スタート地点へ戻る', () => {
      m.page('スタート地点へ戻る', this.rest);
      m.note('挟んだものは、その場に置いていきます。');
      m.button('やめる', this.rest);
      m.button('移動する', () => { resume(); g.returnHome(); });
    });
    m.button('タイトルへ戻る', () => {
      m.page('タイトルへ戻る', this.rest);
      m.button('保存して戻る', async () => {
        if (await g.flush()) location.reload();
        else {
          m.note('保存できませんでした。先にバックアップを書き出してください。');
          m.button('バックアップを書き出す', g.file);
          m.button('保存せずに戻る', () => { if (confirm('保存していない進行を破棄しますか？')) location.reload(); }, undefined, 'danger');
        }
      });
      m.button('やめる', this.rest);
    }, 'back');
  };
  guideBack = () => this.rest();
}
