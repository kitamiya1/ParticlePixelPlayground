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
  const original = await realSkin(standard.shape).catch(error => {
    console.error('サワガニのリアルスキンを読み込めません', error);
    return null;
  });
  const real = original && { ...original.tri, skin: { texture: original.texture, uv: original.uv } };
  let selected = false;
  return {
    shape(scale: number, d: CrabDimensions) {
      return scaleCrabShape(bodyClawShape(standard.shape, d), scale);
    },
    mesh(scale: number, d: CrabDimensions) {
      return crabBodyMesh(selected && real ? real : standard.tri, scale, d);
    },
    mount(refresh: () => void) {
      const bar = document.createElement('div');
      bar.id = 'crab-trial';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'サワガニの外見');
      bar.innerHTML = '<span>保存なし</span><button aria-pressed="true">標準</button><button aria-pressed="false">リアル</button>';
      const [normal, photo] = bar.querySelectorAll('button');
      if (!real) {
        photo.disabled = true;
        photo.textContent = '原本読込失敗';
      }
      for (const button of [normal, photo]) button.onclick = () => {
        selected = button === photo;
        normal.setAttribute('aria-pressed', String(!selected));
        photo.setAttribute('aria-pressed', String(selected));
        refresh();
        button.blur();
      };
      document.body.appendChild(bar);
    },
  };
}
