import { mountCrabSkins, type UiPrefStore } from '../AquaUiPrefs';
import './trial.css';

// 保存なしの比較リンクだけに表示する。本編と同じ選択と読み込み経路を使う。
export function mountCrabTrial(store: UiPrefStore) {
  const bar = document.createElement('div');
  bar.id = 'crab-trial';
  bar.innerHTML = '<span>保存なし</span>';
  mountCrabSkins(bar, store);
  document.body.appendChild(bar);
}
