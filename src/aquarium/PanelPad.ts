// 保存・水槽めぐり・招待など、既存のパネルも決定・戻るを本編に渡さない。
export class PanelPad {
  private root: HTMLElement | null = null;
  private held = false;
  private previous: boolean[] = [];

  poll(root: HTMLElement | null, back: () => void, index = -1) {
    if (!root && !this.root && !this.held) return false;
    if (root !== this.root) {
      this.root = root;
      this.held = true;
    }
    const pads = navigator.getGamepads?.() ?? [];
    const g = pads[index]?.connected ? pads[index] : [...pads].find(p => p?.connected);
    if (!g) { this.held = false; this.previous = []; return !!root; }
    const down = (i: number) => !!g.buttons[i]?.pressed;
    const now = [down(1) || down(9), down(0), down(12) || g.axes[1]<-.55, down(13) || g.axes[1]>.55,
      down(14) || g.axes[0]<-.55, down(15) || g.axes[0]>.55];
    const action = now.findIndex((b,i) => b && !this.previous[i]);
    this.previous = now;
    if (this.held) {
      this.held = now.some(Boolean) || g.buttons.some(b => b.pressed) || g.axes.some(a => Math.abs(a)>.4);
      return true;
    }
    if (!root || action < 0) return !!root;
    if (!action) { back(); return true; }
    const items = [...root.querySelectorAll<HTMLElement>('button:enabled,a[href],input:enabled,select:enabled,textarea:enabled,summary')]
      .filter(el => el.offsetWidth && el.offsetHeight);
    if (!items.length) return true;
    const i = items.indexOf(document.activeElement as HTMLElement);
    const el = items[i];
    const dir = action === 2 || action === 4 ? -1 : 1;
    if (action === 1) el?.click();
    else if (action >= 4 && el instanceof HTMLInputElement && el.type === 'range') {
      el.stepUp(dir);
      el.dispatchEvent(new Event('input'));
    } else if (action >= 4 && el instanceof HTMLSelectElement) {
      el.selectedIndex = (el.selectedIndex + dir + el.length) % el.length;
      el.dispatchEvent(new Event('change'));
    } else {
      items[i < 0 ? 0 : (i+dir+items.length)%items.length].focus();
    }
    return true;
  }
}
