// 開発用設定ボードの「パッド」の欄（キーコンフィグ）。通常 / 集中のモード別に、アクションへ入力を 2 つまで割り当てる。
// - 割り当ての欄：文字で書く（'LB+RS'・'L3:tap'）か、🎮 を押してから実際に押す / 倒す（その前から押しているボタンが修飾）
// - 押し方（単押し・短押し・長押し・押下中・トグル）・競合の一覧・いまの入力とアクションの表示
// - 値は DevParams（padbind.*）に入る：すぐ効き、保存・プリセット・A / B・JSON・履歴はボードの物がそのまま使える
// - 「標準として書き出す」：AquaPadMap.ts へ貼る形（調整した割り当てを正式な標準にする）

import type { DevParams } from '../dev/DevParams';
import type { AquaGamepad } from './AquaGamepad';
import {
  BTN_NAMES, HOWS, HOW_LABEL, MODE_LABEL, PAD_ACTIONS, PAD_BINDS, PAD_BIND_CAT, PAD_CAT, PAD_MODES, SLOTS,
  actModes, bindKey, bindText, decode, encode, exportAsCode, findConflicts, parseBind, type PadMode,
} from './AquaPadMap';

export function padConfigTab(P: DevParams, pad: AquaGamepad, toast: (m: string) => void, extraCats: string[] = []) {
  let mode: PadMode = pad.focus ? 'focus' : 'normal';
  let root: HTMLElement | null = null;
  let waiting = '';
  const ids = () => [...P.defs.values()].filter((d) => d.cat === PAD_BIND_CAT || d.cat === PAD_CAT || extraCats.includes(d.cat)).map((d) => d.id);

  const render = () => {
    if (!root) return;
    const tb = root.querySelector('.pc-table')!;
    tb.innerHTML = '';
    for (const b of root.querySelectorAll<HTMLButtonElement>('.pc-mode button')) b.classList.toggle('on', b.dataset.m === mode);
    for (const a of PAD_ACTIONS) {
      if (!actModes(a).includes(mode)) continue;
      const tr = document.createElement('div');
      tr.className = 'pc-row';
      const name = document.createElement('span');
      name.className = 'pc-name';
      name.textContent = a.label;
      name.dataset.act = a.id;
      tr.appendChild(name);
      for (let s = 0; s < SLOTS; s++) {
        const key = bindKey(mode, a.id, s), pid = `padbind.${key}`;
        const b = decode(PAD_BINDS[key] ?? 0);
        const cell = document.createElement('span');
        cell.className = 'pc-cell';
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.value = bindText(b, a.kind);
        inp.placeholder = '—';
        inp.title = '例：A・LB+RS・L3:tap（押し方 :press :tap :long :held :toggle）。空 = 割り当てない';
        inp.addEventListener('change', () => {
          const t = inp.value.trim();
          const nb = t ? parseBind(t, a.kind) : { src: 0, mod: 0, how: b.how };
          if (t && !nb.src) {
            toast(`読めない入力：${t}`);
            inp.value = bindText(b, a.kind);
            return;
          }
          P.set(pid, encode(nb), `割り当て：${a.label}`);
          render();
        });
        cell.appendChild(inp);
        const cap = document.createElement('button');
        cap.type = 'button';
        cap.textContent = waiting === pid ? '…' : '🎮';
        cap.title = '押してから、割り当てたいボタンを押す / スティックを倒す（修飾は先に押しておく）';
        cap.classList.toggle('on', waiting === pid);
        cap.addEventListener('click', () => {
          if (waiting === pid) {
            waiting = '';
            pad.capture = null;
            render();
            return;
          }
          if (!pad.connected) toast('コントローラーのボタンを押すと、つながります');
          waiting = pid;
          pad.capture = (src, mod) => {
            waiting = '';
            const vecAct = a.kind === 'vec';
            if (vecAct !== (src >= 20)) {
              toast(vecAct ? 'スティックを倒してください' : 'ボタンを押してください（スティックはスティックの操作だけ）');
              render();
              return;
            }
            const how = a.kind === 'state' ? (b.src ? b.how : 'held') : b.src ? b.how : 'press';
            P.set(pid, encode({ src, mod, how }), `割り当て：${a.label}`);
            toast(`${a.label}：${bindText({ src, mod, how }, a.kind)}`);
            render();
          };
          render();
        });
        cell.appendChild(cap);
        if (a.kind === 'event' || a.kind === 'state') {
          const sel = document.createElement('select');
          for (const h of HOWS) sel.add(new Option(HOW_LABEL[h], h, false, h === b.how));
          sel.disabled = !b.src;
          sel.addEventListener('change', () => {
            P.set(pid, encode({ ...b, how: sel.value as typeof b.how }), `押し方：${a.label}`);
            render();
          });
          cell.appendChild(sel);
        }
        tr.appendChild(cell);
      }
      tb.appendChild(tr);
    }
    const cf = findConflicts();
    const cw = root.querySelector('.pc-conf')!;
    cw.textContent = cf.length ? cf.map((c) => `⚠ ${MODE_LABEL[c.mode]}：${c.text}`).join('\n') : '競合なし';
    cw.classList.toggle('warn', cf.length > 0);
  };

  const tick = () => {
    if (!root) return;
    const R = pad.raw, live = root.querySelector('.pc-live')!;
    const down = BTN_NAMES.filter((_, i) => R.down[i]).join(' ');
    const f = pad.frame, acts = f ? [...new Set([...f.fired, ...f.on, ...[...f.vec.entries()].filter(([, v]) => Math.hypot(v.x, v.y) > 0).map(([k]) => k), ...[...f.axis.entries()].filter(([, v]) => v > 0.05).map(([k]) => k)])] : [];
    const label = (id: string) => PAD_ACTIONS.find((a) => a.id === id)?.label ?? id;
    live.textContent = pad.connected
      ? `${pad.id.slice(0, 34)}${pad.standard ? '' : '（標準でない配列）'}\n押している：${down || '—'}  LS ${R.ls.x.toFixed(2)},${R.ls.y.toFixed(2)}  RS ${R.rs.x.toFixed(2)},${R.rs.y.toFixed(2)}  LT ${(R.btn[6] ?? 0).toFixed(2)} RT ${(R.btn[7] ?? 0).toFixed(2)}\n動いている：${acts.map(label).join('・') || '—'}${pad.lockL || pad.lockR ? `\nロック：${pad.lockL ? '左 ' : ''}${pad.lockR ? '右' : ''}` : ''}${waiting ? '\n割り当て待ち：ボタンを押す / スティックを倒す' : ''}`
      : 'コントローラー：つながっていません（ボタンを押すとつながります）';
    for (const n of root.querySelectorAll<HTMLElement>('.pc-name')) n.classList.toggle('hot', acts.includes(n.dataset.act ?? ''));
    if (pad.focus !== (mode === 'focus') && !waiting && !root.dataset.pin) {
      mode = pad.focus ? 'focus' : 'normal';
      render();
    }
  };

  const mount = (el: HTMLElement) => {
    root = el;
    el.innerHTML = `
      <div class="db-bar pc-mode">${PAD_MODES.map((m) => `<button type="button" data-m="${m}">${MODE_LABEL[m]}モード</button>`).join('')}
        <label title="ゲームのモードが変わっても、表示するモードを変えない"><input type="checkbox" class="pc-pin"> 固定</label></div>
      <pre class="pc-live db-meta"></pre>
      <pre class="pc-conf db-meta"></pre>
      <div class="pc-table"></div>
      <p class="db-meta">感度・遊び・反転・長押しの時間・B 方式・ダッシュは「調整」の「${PAD_CAT}」、見回せる範囲・自動追従は「視点」。
        修飾 + 入力（例 LB+RS）は、修飾を押している間だけ動き、そのあいだ修飾無しの同じ入力は止まる。保存・プリセット・A / B は「調整」の下の欄と同じ。</p>
      <div class="db-bar"><button type="button" data-a="reset">パッドを全部標準へ</button><button type="button" data-a="code">標準として書き出す（コード）</button>
        <button type="button" data-a="json">パッドの JSON をコピー</button><button type="button" data-a="load">貼った JSON を読み込む</button></div>
      <textarea class="db-json pc-out" rows="5" placeholder="書き出した物がここに出る / 読み込む JSON をここに貼る"></textarea>`;
    for (const b of el.querySelectorAll<HTMLButtonElement>('.pc-mode button')) b.addEventListener('click', () => {
      mode = b.dataset.m as PadMode;
      render();
    });
    el.querySelector<HTMLInputElement>('.pc-pin')!.addEventListener('change', (e) => {
      if ((e.target as HTMLInputElement).checked) el.dataset.pin = '1';
      else delete el.dataset.pin;
    });
    const out = el.querySelector<HTMLTextAreaElement>('.pc-out')!;
    const copy = (t: string, what: string) => {
      out.value = t;
      navigator.clipboard?.writeText(t).then(() => toast(`${what}をコピーしました`), () => toast(`${what}を下の欄に出しました`));
    };
    const act: Record<string, () => void> = {
      reset: () => {
        const vals: Record<string, number> = {};
        for (const id of ids()) vals[id] = P.defs.get(id)!.def;
        P.setMany(vals, 'パッドを標準へ');
        render();
      },
      code: () => copy(exportAsCode(), '標準の割り当て（コード）'),
      json: () => {
        const own = new Set(ids()), o = P.overrides(), values: Record<string, number> = {};
        for (const id of own) values[id] = o[id] ?? P.get(id);
        copy(JSON.stringify({ ...P.exportJson(), values }, null, 1), 'パッドの JSON');
      },
      load: () => {
        try {
          const r = P.importJson(out.value, false);
          toast(`読み込み：${r.applied} 個${r.skipped.length ? `（飛ばした ${r.skipped.length}）` : ''}`);
        } catch (e) {
          toast((e as Error).message);
        }
        render();
      },
    };
    for (const b of el.querySelectorAll<HTMLButtonElement>('.db-bar [data-a]')) b.addEventListener('click', () => act[b.dataset.a!]?.());
    P.onChange((ch) => {
      if (ch.some((id) => id.startsWith('padbind.'))) render();
    });
    render();
  };

  return { id: 'pad', label: 'パッド', mount, show: () => { render(); tick(); }, tick };
}
