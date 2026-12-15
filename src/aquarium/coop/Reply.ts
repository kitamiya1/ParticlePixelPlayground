import { deliver, shareCode, unpack } from './Link';
import './coop.css';

document.title = 'ふたりの水槽 ｜ 返信';
document.body.className = 'crab-guest';
document.body.innerHTML = `<main class="crab-room">
  <header><strong>友人からの返信</strong></header>
  <p role="status">招待したタブを探しています…</p>
  <section hidden><p>別のブラウザで招待した場合は、下のリンクを元の水槽の「返信」欄に貼ってください。</p>
    <textarea readonly aria-label="返信リンク" rows="2"></textarea>
    <div><button>コピー</button><button>共有</button></div></section>
</main>`;
async function forward() {
  const status = document.querySelector('[role=status]')!;
  const link = location.href;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const { id } = await unpack(link, 'answer');
    const field = document.querySelector('textarea')!;
    const [copy, share] = document.querySelectorAll('button');
    field.value = link;
    shareCode(field, copy, share);
    const timer = setTimeout(() => {
      status.textContent = '招待したタブが見つかりませんでした。';
      document.querySelector('section')!.hidden = false;
    }, 1500);
    deliver(id, link, () => {
      clearTimeout(timer);
      status.textContent = '返信を届けました。元の水槽タブに戻り「この友人と遊ぶ」を押してください。';
      document.querySelector('section')!.hidden = true;
    });
  } catch {
    status.textContent = '返信リンクの全文を開き直してください。';
  }
}
window.addEventListener('hashchange', forward);
void forward();
