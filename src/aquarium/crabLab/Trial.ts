import { anatomy } from './Anatomy';
import { Scan, loadScan } from './Scan';
import { realSkin } from './RealSkin';
import { crabBodyMesh, bodyClawShape } from '../CrabBodyGeometry';
import { scaleCrabShape } from '../crabModel';
import type { CrabDimensions } from '../AquaCrabBody';
import './trial.css';

export async function prepareCrabTrial() {
  const data = await loadScan('sawagani');
  const standard = anatomy('sawagani', {}, new Scan(data, false));
  const real = await realSkin().catch(error => {
    console.error('サワガニ原本を読み込めません', error);
    return null;
  });
  const choices = ['クラシック', '標準候補', 'リアル・赤', 'リアル・青'];
  let selected = 0;
  return {
    get key() { return selected; },
    shape(scale: number, d: CrabDimensions) {
      if (selected >= 2 && real) return real.shape(scale, d);
      if (selected === 1) return scaleCrabShape(bodyClawShape(standard.shape, d), scale);
      // クラシックは通常版と同じ生成経路。
      return undefined;
    },
    mesh(scale: number, d: CrabDimensions) {
      if (selected >= 2 && real) return real.mesh(selected === 3);
      if (selected === 1) return crabBodyMesh(standard.tri, scale, d);
      return undefined;
    },
    mount(refresh: () => void) {
      const bar = document.createElement('div');
      bar.id = 'crab-trial';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'サワガニの模型と体色');
      bar.innerHTML = '<span>保存なし</span>';
      const buttons = choices.map((label, i) => {
        const button = document.createElement('button');
        button.textContent = label;
        button.disabled = i >= 2 && !real;
        if (button.disabled) button.title = '原本読込失敗';
        button.setAttribute('aria-pressed', String(i === selected));
        button.onclick = () => {
          selected = i;
          buttons.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
          refresh();
          button.blur();
        };
        bar.appendChild(button);
        return button;
      });
      document.body.appendChild(bar);
    },
  };
}
