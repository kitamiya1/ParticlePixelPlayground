import { CRAB_DEVELOPMENT, readCrabDevelopment, type CrabDevelopment, type DevelopmentLayer } from './AquaCrabBody';

const LAYERS: Record<DevelopmentLayer, string> = {
  dimensions: '身体寸法',
  acquired: '獲得した能力',
  aptitude: '先天的な素質',
};

export function mountCrabDevelopment(
  el: HTMLElement,
  current: () => CrabDevelopment,
  editable: () => boolean,
  apply: (development: CrabDevelopment) => void,
) {
  const inputs: { layer: DevelopmentLayer; key: string; input: HTMLInputElement }[] = [];
  const root = document.createElement('details');
  root.className = 'db-group';
  const title = document.createElement('summary');
  title.textContent = '個体の身体・能力を調整';
  root.append(title);
  const note = document.createElement('p');
  note.className = 'db-note';
  note.textContent = '1 倍が標準です。素質は脱皮での発達率と限界に反映されます。';
  root.append(note);
  for (const layer of Object.keys(LAYERS) as DevelopmentLayer[]) {
    const group = document.createElement('details');
    group.className = 'db-group';
    const summary = document.createElement('summary');
    summary.textContent = LAYERS[layer];
    group.append(summary);
    for (const [key, spec] of Object.entries(CRAB_DEVELOPMENT[layer])) {
      const row = document.createElement('label');
      row.className = 'db-row db-top';
      const label = document.createElement('span');
      label.className = 'db-label';
      label.textContent = spec.label;
      const ctl = document.createElement('span');
      ctl.className = 'db-ctl';
      const input = document.createElement('input');
      input.type = 'number';
      input.min = String(spec.min);
      input.max = String(spec.max);
      input.step = '0.01';
      input.dataset.bodyParameter = `${layer}.${key}`;
      const unit = document.createElement('small');
      unit.textContent = '倍';
      ctl.append(input, unit);
      row.append(label, ctl);
      group.append(row);
      const value = () => (current()[layer] as Record<string, number>)[key] ?? 1;
      input.addEventListener('change', () => {
        const n = input.valueAsNumber;
        if (editable() && Number.isFinite(n) && n !== value()) {
          apply({ ...current(), [layer]: { ...current()[layer], [key]: n } });
        }
        input.value = String(value());
      });
      inputs.push({ layer, key, input });
    }
    root.append(group);
  }
  const bar = document.createElement('div');
  bar.className = 'db-bar';
  const presets: [string, unknown][] = [
    ['標準に戻す', {}],
    ['小柄・左腕型を試す', {
      dimensions: { size: 0.82, armLengthL: 1.28, armThicknessL: 1.2, clawSizeL: 1.2 },
      acquired: { armStrengthL: 1.35, gripL: 1.3, clawSpeedL: 1.15 },
    }],
  ];
  const buttons = presets.map(([label, values]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', () => { if (editable()) apply(readCrabDevelopment(values)); });
    bar.append(button);
    return button;
  });
  root.append(bar);
  el.append(root);
  let previous: CrabDevelopment | undefined;
  let previousEditable: boolean | undefined;
  return () => {
    const d = current(), enabled = editable();
    if (d === previous && enabled === previousEditable) return;
    for (const { layer, key, input } of inputs) {
      input.value = String((d[layer] as Record<string, number>)[key] ?? 1);
      input.disabled = !enabled;
    }
    for (const button of buttons) button.disabled = !enabled;
    previous = d;
    previousEditable = enabled;
  };
}
