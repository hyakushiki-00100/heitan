/**
 * 国盗り兵站(試作)の画面。地図の拠点(本城・砦・陣・自分の国)を押すと、左にできることが出る。
 * 説明文は出さない。最初の1回だけ、短い「教え」を出す(チュートリアル)
 */
import {
  CQ_ATTACK_MONTHS,
  FORT_NAMES,
  cqActions,
  cqAdvance,
  cqArmyEat,
  cqCalendar,
  cqChain,
  cqCol,
  cqDo,
  cqForecast,
  cqFreePorters,
  cqFreeSoldiers,
  cqResult,
  cqWillAttack,
  cqWinChance,
  createConquest,
  type CqRef,
  type CqState,
} from '@hyoro/core';
import { loadJson, saveJson } from '@hyoro/platform';
import { drawNodeIcon, drawPorter, type NodeIcon } from '../icons';
import { paintPaper } from '../washi';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('map');
const ctx = canvas.getContext('2d')!;

function pickSeed(): number {
  const q = Number(new URLSearchParams(location.search).get('seed'));
  return Number.isInteger(q) && q > 0 ? q : 1 + Math.floor(Math.random() * 99999);
}

let seed = pickSeed();
let s: CqState = createConquest(seed);
let sel: CqRef | null = null;
/** 最初の1回はチュートリアル(短い教えを出す) */
let tutorial = !loadJson<boolean>('cq:taught', false, (v): v is boolean => typeof v === 'boolean');
let sentThisMonth = false;

function newGame(sameSeed: boolean): void {
  if (!sameSeed) seed = 1 + Math.floor(Math.random() * 99999);
  s = createConquest(seed);
  sel = null;
  sentThisMonth = false;
  const url = new URL(location.href);
  url.searchParams.set('seed', String(seed));
  history.replaceState(null, '', url);
  render();
}

// ---- 地図の形 ----
interface Box {
  w: number;
  h: number;
}
const ROWS = 3;
function size(): Box {
  const r = canvas.getBoundingClientRect();
  return { w: r.width, h: r.height };
}
function pad(b: Box) {
  return { x: Math.max(12, b.w * 0.03), y: Math.max(10, b.h * 0.05) };
}
/** 格子の角(少しずらして国境らしくする。地図はシードで決まる) */
function corner(b: Box, c: number, r: number): { x: number; y: number } {
  const p = pad(b);
  const C = s.rules.cols;
  const edge = c === 0 || c === C || r === 0 || r === ROWS;
  const h = Math.sin((c * 12.9898 + r * 78.233 + (seed % 97)) * 43758.5453);
  const j = edge ? 0 : (h - Math.floor(h) - 0.5) * 0.45;
  const k = Math.cos((c * 39.3468 + r * 11.135 + (seed % 89)) * 24634.6345);
  const jy = edge ? 0 : (k - Math.floor(k) - 0.5) * 0.35;
  return { x: p.x + ((c + j) / C) * (b.w - 2 * p.x), y: p.y + ((r + jy) / ROWS) * (b.h - 2 * p.y) };
}
/** 真ん中の段の国の中心(拠点を置く所) */
function center(b: Box, c: number): { x: number; y: number } {
  const a = corner(b, c, 1);
  const d = corner(b, c + 1, 2);
  return { x: (a.x + d.x) / 2, y: (a.y + d.y) / 2 };
}
function scale(b: Box): number {
  return Math.max(0.5, Math.min(1.8, (b.w - 2 * pad(b).x) / s.rules.cols / 60, b.h / 300));
}

let paperCache: { key: string; c: HTMLCanvasElement } | null = null;
function resize(): void {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(r.width * dpr));
  canvas.height = Math.max(1, Math.round(r.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

function text(t: string, x: number, y: number, color: string, px: number, bold = true): void {
  ctx.font = `${bold ? 'bold ' : ''}${px}px "Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(250,244,230,0.95)';
  ctx.lineWidth = 4;
  ctx.strokeText(t, x, y);
  ctx.fillStyle = color;
  ctx.fillText(t, x, y);
}
function pill(t: string, x: number, y: number, fg: string, bg: string, border: string): void {
  ctx.font = 'bold 12px sans-serif';
  const w = ctx.measureText(t).width + 12;
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 10, w, 20, 10);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(t, x, y + 0.5);
}

function fortIcon(rank: number): NodeIcon {
  return rank === 0 ? 'toride' : rank === 1 ? 'seki' : 'shiro';
}

function draw(): void {
  const b = size();
  if (b.w < 2 || b.h < 2) return;
  const dpr = ctx.getTransform().a || 1;
  const key = `${b.w}|${b.h}|${dpr}`;
  if (!paperCache || paperCache.key !== key) {
    const c = document.createElement('canvas');
    c.width = Math.round(b.w * dpr);
    c.height = Math.round(b.h * dpr);
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintPaper(g, b.w, b.h, 5, true);
    paperCache = { key, c };
  }
  ctx.drawImage(paperCache.c, 0, 0, b.w, b.h);
  const C = s.rules.cols;
  const k = scale(b);
  // 国: 自分の国は朱、敵の国は藍、敵城の国は濃い藍
  for (let c = 0; c < C; c++) {
    for (let r = 0; r < ROWS; r++) {
      const pts = [corner(b, c, r), corner(b, c + 1, r), corner(b, c + 1, r + 1), corner(b, c, r + 1)];
      ctx.beginPath();
      pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      const own = c <= s.front;
      const shade = r === 1 ? 1 : 0.85;
      ctx.fillStyle = own ? `rgba(214,120,92,${0.55 * shade})` : c === C - 1 ? 'rgba(52,76,116,0.55)' : `rgba(130,150,185,${0.5 * shade})`;
      ctx.fill();
      ctx.strokeStyle = 'rgba(43,38,32,0.6)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  // 補給の道(本城 → 砦 → 陣)
  const chain = cqChain(s);
  for (let i = 0; i + 1 < chain.length; i++) {
    const p = center(b, chain[i]!.col);
    const q = center(b, chain[i + 1]!.col);
    const raided = s.raid && Math.min(chain[i + 1]!.col, s.raid.b) > Math.max(chain[i]!.col, s.raid.a);
    ctx.strokeStyle = raided ? '#a3322a' : '#2b2620';
    ctx.lineWidth = 5;
    ctx.setLineDash(raided ? [10, 6] : []);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(q.x, q.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // 運んでいる荷
  for (const cv of s.convoys) {
    const travel = Math.max(1, Math.abs(cv.b - cv.a));
    const f = Math.max(0, Math.min(1, 1 - (cv.arrive - s.month) / travel)) * 0.8 + 0.1;
    const p = center(b, cv.a);
    const q = center(b, cqCol(s, cv.to));
    const x = p.x + (q.x - p.x) * f;
    const y = p.y + (q.y - p.y) * f;
    drawPorter(ctx, x, y + 6 * k, k * 0.8, 1);
    text(`+${Math.round(cv.rice)}`, x + 14 * k, y - 16 * k, '#2f5f2d', 11);
  }
  // 拠点
  const selCol = sel ? cqCol(s, sel) : -1;
  const ring = (c: number, color: string, dash: boolean) => {
    const p = center(b, c);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash(dash ? [5, 4] : []);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - 4 * k, 30 * k, 26 * k, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (sel) ring(selCol, '#a3322a', false);
  {
    const p = center(b, 0);
    drawNodeIcon(ctx, 'shiro', p.x, p.y, k, false);
    text('本城', p.x, p.y + 22 * k, '#2b2620', 13);
  }
  for (const [cs, f] of Object.entries(s.forts)) {
    const c = Number(cs);
    if (c >= s.front) continue;
    const p = center(b, c);
    ctx.globalAlpha = f.buildingUntil !== null && f.rank === 0 ? 0.5 : 1;
    drawNodeIcon(ctx, fortIcon(f.rank), p.x, p.y, k * 0.85, false);
    ctx.globalAlpha = 1;
    text(`${FORT_NAMES[f.rank]}${'★'.repeat(f.rank + 1)}`, p.x, p.y - 26 * k, '#9a6512', 11);
    text(`${Math.round(f.stock)}/${s.rules.fortCap[f.rank]}`, p.x, p.y + 22 * k, '#2b2620', 12);
    if (f.buildingUntil !== null) text(`普請 あと${f.buildingUntil - s.month}`, p.x, p.y + 36 * k, '#9a6512', 11);
  }
  // 敵城
  {
    const p = center(b, C - 1);
    drawNodeIcon(ctx, 'shiro', p.x, p.y, k, false);
    text('敵城', p.x, p.y + 22 * k, '#1f3a5f', 13);
  }
  // 陣: 俵(1つ=1か月分)と、来月の見込み
  {
    const p = center(b, s.front);
    drawNodeIcon(ctx, 'jin', p.x, p.y, k * 0.9, false);
    const fc = cqForecast(s);
    const n = Math.min(8, Math.floor(fc.nowMonths + 1e-9));
    const bw = 10 * Math.max(0.8, k);
    const x0 = p.x - (Math.min(8, Math.max(n, 1)) * (bw + 2)) / 2;
    for (let i = 0; i < Math.max(n, 1); i++) {
      ctx.fillStyle = i < n ? '#cfae6c' : 'rgba(255,255,255,0.6)';
      ctx.strokeStyle = '#2b2620';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x0 + i * (bw + 2), p.y + 16 * k, bw, bw * 0.75, 3);
      ctx.fill();
      ctx.stroke();
    }
    const nowM = Math.floor(fc.nowMonths * 10) / 10;
    const nextM = Math.floor(fc.nextMonths * 10) / 10;
    const low = fc.nextMonths < CQ_ATTACK_MONTHS + 1;
    text(`${nowM}か月${nextM < nowM ? ` →${nextM}` : ''}`, p.x, p.y + 32 * k + 6, low ? '#a3322a' : '#2b2620', 12);
    // 進軍の矢印と勝率
    const q = center(b, Math.min(C - 1, s.front + 1));
    const go = cqWillAttack(s);
    ctx.strokeStyle = go.ok ? '#1f3a5f' : 'rgba(31,58,95,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(p.x + 22 * k, p.y - 16 * k);
    ctx.lineTo(q.x - 22 * k, q.y - 16 * k);
    ctx.stroke();
    ctx.setLineDash([]);
    text(go.ok ? `${Math.round(cqWinChance(s) * 100)}%` : '×', (p.x + q.x) / 2, (p.y + q.y) / 2 - 28 * k, '#1f3a5f', 14);
  }
  // 襲撃の予告: 道の真ん中に「敵」と、あと何か月
  if (s.raid) {
    const p = center(b, s.raid.a);
    const q = center(b, s.raid.b);
    const x = (p.x + q.x) / 2;
    const y = (p.y + q.y) / 2;
    ctx.fillStyle = '#a3322a';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 12 * Math.max(0.8, k), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('敵', x, y + 1);
    pill(`あと${s.raid.month - s.month}か月`, x, y - 24 * Math.max(0.8, k), '#a3322a', '#fff', '#a3322a');
  }
}

/** 押した所の拠点 */
canvas.addEventListener('click', (e) => {
  if (s.outcome !== 'playing') return;
  const r = canvas.getBoundingClientRect();
  const b = size();
  const x = e.clientX - r.left;
  let best = -1;
  let bd = Infinity;
  for (let c = 0; c < s.rules.cols; c++) {
    const d = Math.abs(center(b, c).x - x);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  if (best === 0) sel = 'home';
  else if (best === s.front) sel = 'front';
  else if (best > 0 && best < s.front) sel = s.forts[best] ? (`fort:${best}` as CqRef) : (`prov:${best}` as CqRef);
  else sel = null;
  render();
});

// ---- 左の札・上の帯 ----
const costText = (c: { rice?: number; porters?: number; soldiers?: number; months?: number }) =>
  [c.rice ? `米${c.rice}` : '', c.porters ? `人足${c.porters}` : '', c.soldiers ? `兵${c.soldiers}` : '', c.months ? `${c.months}か月` : '']
    .filter(Boolean)
    .map((t) => `<span>${t}</span>`)
    .join('');

function title(ref: CqRef): { name: string; star: string; stock: string } {
  if (ref === 'home') return { name: '本城', star: '', stock: `米 ${Math.round(s.homeRice)}` };
  if (ref === 'front') {
    const f = cqForecast(s);
    return { name: '陣', star: `兵${s.troops}`, stock: `米 ${Math.round(s.frontRice)}(${(Math.floor(f.nowMonths * 10) / 10).toString()}か月分)` };
  }
  const c = cqCol(s, ref);
  if (ref.startsWith('fort:')) {
    const f = s.forts[c]!;
    return { name: FORT_NAMES[f.rank] ?? '砦', star: '★'.repeat(f.rank + 1), stock: `蓄え ${Math.round(f.stock)}/${s.rules.fortCap[f.rank]}` };
  }
  return { name: '自分の国', star: '', stock: '' };
}

function teach(): string {
  if (!tutorial) return '';
  if (s.month === 0 && !sentThisMonth) return sel === 'home' ? '「陣へ運ぶ」を押す' : '地図の本城を押す';
  if (s.month === 0) return '「月を進める」を押す';
  if (s.raid && !s.convoys.length && s.month < 6) return '赤い道を敵が襲う。護衛すれば防げる';
  if (s.front >= 3 && !Object.keys(s.forts).length) return '遠いほど届く量が減る。途中の国を押して砦を築く';
  if (cqForecast(s).nextMonths < CQ_ATTACK_MONTHS + 1) return `陣の米が${CQ_ATTACK_MONTHS + 1}か月分ないと軍は動かない。「→」は来月の量`;
  return '';
}

function render(): void {
  const cal = cqCalendar(s);
  $('goal').innerHTML = `敵城まで あと<b>${s.rules.cols - 1 - s.front}</b>国`;
  $('cal').textContent = `${cal.year}年目 ${cal.season}(${cal.month}月) ・ 残り${s.rules.maxMonths - s.month}か月`;
  $('r-rice').textContent = `米 ${Math.round(s.homeRice)}`;
  $('r-porters').textContent = `人足 ${cqFreePorters(s)}/${s.porters}`;
  $('r-soldiers').textContent = `護衛 ${cqFreeSoldiers(s)}/${s.rules.garrison}`;
  const tt = teach();
  $('teach').textContent = tt;
  $('teach').hidden = !tt;
  const panel = $('panel');
  if (!sel) {
    panel.innerHTML = '<p class="empty">本城・砦・陣を押す</p>';
  } else {
    const t = title(sel);
    const acts = cqActions(s, sel);
    panel.innerHTML =
      `<p class="sel"><b>${t.name}</b><span class="star">${t.star}</span></p><p class="stock">${t.stock}</p>` +
      (acts.length
        ? acts
            .map(
              (a) =>
                `<button type="button" class="act${a.counter ? ' counter' : ''}" data-act="${a.id}" ${a.disabled ? 'disabled' : ''}>` +
                `<span class="nm">${a.label}<small>${a.effect}</small></span><span class="cost">${costText(a.cost)}</span>` +
                (a.disabled && a.why ? `<span class="why">${a.why}</span>` : '') +
                '</button>',
            )
            .join('')
        : '<p class="empty">ここでできることはない</p>');
    panel.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((bt) => {
      bt.onclick = () => {
        if (!sel) return;
        const r = cqDo(s, sel, bt.dataset.act!);
        if (r.ok && bt.dataset.act!.startsWith('send')) sentThisMonth = true;
        if (r.ok && bt.dataset.act!.startsWith('build')) sel = `fort:${cqCol(s, sel)}` as CqRef;
        render();
      };
    });
  }
  const go = cqWillAttack(s);
  $('btn-next').innerHTML = `月を進める<small>${go.ok ? `進軍 ${Math.round(cqWinChance(s) * 100)}%` : `動けない: ${go.why}`}</small>`;
  $('btn-next').hidden = s.outcome !== 'playing';
  renderResult();
  draw();
}

function renderResult(): void {
  const box = $('result');
  if (s.outcome === 'playing') {
    box.hidden = true;
    return;
  }
  const r = cqResult(s);
  if (tutorial) {
    tutorial = false;
    saveJson('cq:taught', true);
  }
  $('result-box').innerHTML =
    `<h2>${r.won ? '敵城を落とした' : s.reason}</h2>` +
    `<p class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</p>` +
    `<p>${r.months}か月 ・ 村の負担 ${r.burden}</p>` +
    `<p style="font-size:13px;color:#5f564a">★2: 24か月以内 ・ ★3: 20か月以内で負担60以下</p>` +
    '<button type="button" class="primary" id="btn-again">もう一度</button><button type="button" id="btn-new">別の地図</button>';
  box.hidden = false;
  $('btn-again').onclick = () => newGame(true);
  $('btn-new').onclick = () => newGame(false);
}

$('btn-next').onclick = () => {
  cqAdvance(s);
  sentThisMonth = true;
  render();
};
new ResizeObserver(() => resize()).observe($('map-wrap'));
newGame(true);
