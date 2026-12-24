// 用語集: 画面の用語(点線の下線)を押す・マウスを乗せると説明を出す。「用語集」ボタンで一覧。中身は data/glossary.json。
// 画面は時計が進むたびに描き直されるので、説明の窓は画面の外(body の直下)に1つだけ置き、用語の名前で覚える。
import data from '../../data/glossary.json';

export interface Term {
  term: string;
  reading: string;
  group: string;
  /** word=一般的な言葉 / game=このゲームでの決まり */
  kind: 'word' | 'game';
  body: string;
}
export const TERMS = (data as { terms: Term[] }).terms;
const byTerm = new Map(TERMS.map((x) => [x.term, x]));
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** 用語に説明を付けた HTML。label は表示の文(省くと用語そのもの)。用語集にない言葉は、書き間違いに気づけるよう例外にする */
export function term(name: string, label: string = name): string {
  if (!byTerm.has(name)) throw new Error(`用語集にない言葉: ${name}`);
  return `<span class="term" tabindex="0" role="button" data-term="${esc(name)}">${esc(label)}</span>`;
}
/** 症状の札(「凍傷 中度」など)の用語: 名前の部分で引く */
export const ailmentTerm = (label: string): string => term(label.split(/[ (]/)[0]!, label);

const isGame = (x: Term) => (x.kind === 'game' ? '<span class="tip-kind">このゲームの決まり</span>' : '');

export function setupGlossary(header: HTMLElement): void {
  const tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  const groups = [...new Set(TERMS.map((x) => x.group))];
  const dialog = document.createElement('dialog');
  dialog.className = 'glossary';
  dialog.setAttribute('aria-label', '用語集');
  dialog.innerHTML = `<div class="ghead"><h2 tabindex="-1">用語集</h2><button type="button" data-gclose="1">閉じる</button></div>
    <p class="k">画面で点線の付いた言葉は、押すとその場で説明が出ます。</p>
    ${groups.map((g) => `<h3>${esc(g)}</h3><dl>${TERMS.filter((x) => x.group === g).map((x) => `<dt>${esc(x.term)} <span class="k">${/[\p{Script=Han}A-Z]/u.test(x.term) ? esc(x.reading) : ''}</span>${isGame(x)}</dt><dd>${esc(x.body)}</dd>`).join('')}</dl>`).join('')}`;
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'quiet gopen';
  open.textContent = '用語集';
  header.append(open);
  document.body.append(tip, dialog);

  let pinned = '';
  const hide = () => {
    tip.hidden = true;
    pinned = '';
  };
  const show = (el: HTMLElement) => {
    const x = byTerm.get(el.dataset.term ?? '');
    if (!x) return;
    tip.innerHTML = `<b>${esc(x.term)}</b>${isGame(x)}<br>${esc(x.body)}`;
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    tip.style.left = `${Math.max(12, Math.min(r.left, window.innerWidth - tip.offsetWidth - 12))}px`;
    const below = r.bottom + 6;
    tip.style.top = `${below + tip.offsetHeight > window.innerHeight - 8 ? Math.max(8, r.top - tip.offsetHeight - 6) : below}px`;
  };
  const termOf = (e: Event) => (e.target instanceof Element ? e.target.closest<HTMLElement>('.term') : null);

  // マウスだけ: 乗せている間だけ出す(描き直しで用語が消えても残らないよう、用語でない所へ来たら消す)
  document.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || pinned) return;
    const el = termOf(e);
    if (el) show(el);
    else tip.hidden = true;
  });
  document.addEventListener('click', (e) => {
    const el = termOf(e);
    if (!el || el.dataset.term === pinned) return hide();
    show(el);
    pinned = el.dataset.term!;
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return hide();
    const el = termOf(e);
    if (el && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      el.click();
    }
  });
  window.addEventListener('scroll', hide, { passive: true });
  open.onclick = (e) => {
    e.stopPropagation();
    hide();
    dialog.showModal();
    dialog.querySelector('h2')!.focus();
    dialog.scrollTop = 0;
  };
  dialog.onclick = (e) => {
    if (e.target === dialog || (e.target as Element).closest('[data-gclose]')) dialog.close();
  };
}
/** 用語集を開いている間は、作戦の時計を進めない */
export const reading = (): boolean => !!document.querySelector('dialog[open]');
