import { decodeSaveFile, encodeSaveFile, SaveStore, validateSave, WORLD_SLOTS, type SaveData, type SaveContext, type WorldPreview, type WorldSlot } from './AquaSave';
import { IS_APP, openTextFile, saveTextFile } from './AquaPlatform';
import { element, type PlayerMenu } from './PlayerMenu';

const maxFile = 8 * 1024 * 1024;
const date = (n: number) => new Date(n).toLocaleString('ja-JP', { dateStyle:'short', timeStyle:'short' });
const describe = (d: SaveData) => date(d.savedAt) + '　・　' + Math.floor(d.playTime / 60) + '分　・　脱皮 ' + d.player.growth.molts + '回';
type World = { store: SaveStore; slot: WorldSlot; preview: WorldPreview };
export type StartGame = { slot: WorldSlot; store: SaveStore; fresh: boolean; hints: boolean };

export class TitleWorlds {
  private worlds: World[] = [];
  private start!: (world: StartGame) => void;
  readonly chosen = new Promise<StartGame>(resolve => { this.start = resolve; });

  constructor(private menu: PlayerMenu, private ctx: SaveContext, private home: () => void) {}
  async read() {
    this.worlds = await Promise.all(WORLD_SLOTS.map(async slot => {
      const store = await SaveStore.open({ slot });
      return { slot, store, preview: await store.preview(this.ctx) };
    }));
  }
  get latest() {
    return this.worlds.filter(w => w.preview.data && !w.preview.unreadable)
      .sort((a,b) => b.preview.data!.savedAt - a.preview.data!.savedAt)[0];
  }
  private free(w: World) { return !w.preview.data && !w.preview.unreadable; }
  async enter(w: World, hints = false) {
    const now = await w.store.preview(this.ctx);
    if (w.store.conflict || now.unreadable || now.data?.saveId !== w.preview.data?.saveId || !!now.data !== !!w.preview.data)
      return this.changed();
    this.start({ slot:w.slot, store:w.store, fresh:this.free(w), hints });
  }
  private changed() {
    this.menu.page('保存先を再確認', this.home);
    this.menu.note('別のタブで更新されたか、保存先を読み取れません。進行中のタブを閉じてから、読み直してください。');
    this.menu.button('読み直す', () => location.reload());
  }
  list(mode: 'new' | 'load' | 'manage') {
    const m = this.menu;
    m.page(({new:'はじめから',load:'つづきから',manage:'セーブ管理'})[mode], this.home);
    const full = !this.worlds.some(w => this.free(w));
    if (mode === 'new') m.note(full ? '空きがありません。セーブ管理で大切な記録をファイルに残してから、枠を空けてください。' : '空いている水槽を選んでください。遊んでいる間は自動で保存します。');
    if (mode === 'manage') m.note('この端末に保存します。復元先は空き枠です。写真は端末に残り、バックアップには含まれません。');
    for (const w of this.worlds) {
      const { data, unreadable, backup } = w.preview;
      const b = m.button('水槽 ' + w.slot, () => {
        if (mode === 'manage' || unreadable) return this.manage(w);
        if (mode === 'load') return this.enter(w);
        this.begin(w);
      }, undefined, 'sea-world');
      element(b, 'small', '', unreadable ? '読み込みに問題があります' : data ? describe(data) :
        backup ? '空き　・　前の記録あり' : '空き');
      b.disabled = mode === 'load' ? this.free(w) : mode === 'new' && !this.free(w);
    }
    if (mode !== 'manage') m.button('セーブ管理', () => this.list('manage'), 'save');
    else m.button('ファイルから復元', () => this.importFile(), 'save');
  }
  private begin(w: World) {
    const m = this.menu;
    m.page('水槽 ' + w.slot + ' で暮らす', () => this.list('new'));
    if (w.store.kind === 'memory') m.note('保存先が使えません。この画面を閉じると記録が消えます。');
    if (w.store.kind === 'localStorage') m.note('予備の保存先を使います。以前の記録が見えない場合は読み直してください。');
    m.button('小さなヒントと始める', () => this.enter(w, true), 'play');
    m.button('自由に始める', () => this.enter(w), 'play');
    m.note('ヒントは遊びながら短く表示します。休憩メニューでいつでも切り替えられます。');
  }
  private manage(w: World) {
    const m = this.menu, { data, backup, unreadable } = w.preview;
    const back = () => this.list('manage');
    m.page('水槽 ' + w.slot, back);
    if (unreadable) m.note('読めない記録があるため、上書きを止めています。');
    if (data) {
      m.note(describe(data));
      if (!unreadable) m.button('この水槽でつづける', () => this.enter(w), 'play');
      m.button('バックアップを書き出す', () => this.export(w.slot, data), 'save');
    } else if (!unreadable) m.button('はじめから', () => this.begin(w), 'add');
    if (backup) {
      m.note('一つ前の記録　' + describe(backup));
      m.button('一つ前の記録を復元', () => this.restore(backup, '水槽 ' + w.slot + ' の控え'));
      m.button('一つ前の記録を書き出す', () => this.export(w.slot, backup));
    }
    if (data && !unreadable) m.button('この枠を空ける…', () => {
      const cancel = () => this.manage(w);
      m.page('水槽 ' + w.slot + ' を空けますか', cancel);
      m.note(describe(data));
      m.note('今の記録を一つ前の控えへ移します。古い控えは置き換わり、新しく遊ぶと今の記録も消えます。大切な記録は先に書き出してください。');
      m.button('やめる', cancel);
      m.button('バックアップを書き出す', () => this.export(w.slot, data));
      m.button('水槽 ' + w.slot + ' を空ける', async () => {
        if (!await w.store.vacate(this.ctx, data)) return this.changed();
        w.preview = await w.store.preview(this.ctx);
        back();
      }, undefined, 'danger');
    }, undefined,'danger');
  }
  private async export(slot: WorldSlot, data: SaveData) {
    await saveTextFile(encodeSaveFile(data), 'aquarium-' + slot + '-' + data.savedAt + '.json');
  }
  private async importFile() {
    const m = this.menu;
    const check = (text: string) => {
      const r = validateSave(decodeSaveFile(text), this.ctx);
      if (!r.ok) throw new Error('このファイルは使えません。' + r.error);
      this.restore(r.data, 'バックアップ', r.warnings.length);
    };
    if (IS_APP) {
      const file = await openTextFile(maxFile);
      if (file) check(file.text);
      return;
    }
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = '.json,application/json';
    file.onchange = async () => {
      const f = file.files?.[0];
      if (!f) return;
      try {
        if (f.size > maxFile) throw new Error('8 MB 以下のファイルを選んでください。');
        check(await f.text());
      } catch (e) { m.error(e); }
    };
    file.click();
  }
  private restore(d: SaveData, source: string, warnings = 0) {
    const m = this.menu, back = () => this.list('manage');
    m.page('復元先を選ぶ', back);
    m.note(source + '　' + describe(d));
    if (warnings) m.note('読み込めない項目を ' + warnings + ' 件補正しました。');
    const free = this.worlds.filter(w => this.free(w) && w.store.kind !== 'memory');
    if (!free.length) m.note('保存できる空き枠がありません。セーブ管理で枠を空けてください。');
    for (const w of free) m.button('水槽 ' + w.slot + ' に復元', async () => {
      if (!await w.store.restoreEmpty(this.ctx, d)) return this.changed();
      w.preview = await w.store.preview(this.ctx);
      this.manage(w);
    }, 'save');
  }
}
