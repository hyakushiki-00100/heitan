// D 登山(作り直し)の画面。第1期 1b: 最初の画面(P1)と計画(P2〜P5)。
// 作戦の画面は 1c 以降で足す。番号は docs/d-checklist.md。
import m0 from '../../data/mountain1.json';
import m1 from '../../data/mountain2.json';
import { type TMountain, pointOf } from '../../../../packages/core/src/tozan/map';
import {
  ITEM,
  ITEMS,
  type Item,
  MONTHS,
  MONTH_NOTE,
  PARTY_MAX,
  ROSTER_MAX,
  STATS,
  STAT_NAME,
  type Plan,
  autoBuy,
  bcInfo,
  budget,
  chooseBC,
  chooseMonth,
  createPlan,
  expectedDays,
  goodsKg,
  joinAll,
  setBuy,
  setJoin,
  startProblems, rankOf } from '../../../../packages/core/src/tozan/plan';
import { setupGlossary, term } from './glossary';
import { TITLE_MENU } from './menu';
import { startOperation } from './run-view';
import { terrainImage } from './terrain';
import { fill, makeTutor, tipBox, tipOf } from './tutorial';
import { type RunState, startRun } from '../../../../packages/core/src/tozan/run';
import { type Campaign, type YearRecord, bcCounts, closeYear, evaluationOf, firstSummit, openMountains, isCampaign, newCampaign, planOf, recruit, rename, upgradeCampaign, yearsOf } from '../../../../packages/core/src/tozan/campaign';
import { awardsOf, clipOf, counts, titleOf } from '../../../../packages/core/src/tozan/record';
import { loadJson, saveJson } from '../../../../packages/platform/src/storage';

/** 表の見出しの能力: 押すと用語の説明 */
const STAT_TH = STATS.map((s) => `<th class="num">${term(s === 'stamina' ? '持久力' : STAT_NAME[s], STAT_NAME[s])}</th>`).join('');
const EXP_TH = `<th class="num">${term('高所経験', '高所')}</th>`;

/** 山の並び(S171 山の段階。1番目が易しい) */
const MOUNTAINS = [m0, m1] as unknown as TMountain[];
let mountain: TMountain = MOUNTAINS[0]!;
const app = document.getElementById('app')!;
const stepsNav = document.getElementById('steps')!;

type Screen = 'title' | 'bc' | 'month' | 'party' | 'budget' | 'newyear' | 'record' | 'roster';
const STEP_NAME: [Screen, string][] = [
  ['bc', '1 山と BC'],
  ['month', '2 時期'],
  ['party', '3 隊員'],
  ['budget', '4 予算'],
];

/** 年をまたぐ記録(第3期 3b)。localStorage に保存する(消えても遊べる) */
const SAVE_KEY = 'd-tozan-campaign';
let campaign: Campaign = upgradeCampaign(loadJson(SAVE_KEY, newCampaign(Date.now() % 100000, mountain), isCampaign));
const save = () => saveJson(SAVE_KEY, campaign);
let plan: Plan = planOf(campaign, mountain);
/** 1年が経ったときの記録(新年度の画面に出す) */
let lastYear: YearRecord | null = null;
/** 最初の遠征の短い教え。最初の画面で切り替えられる */
const tutor = makeTutor(() => campaign.history.length === 0);
let screen: Screen = 'title';
let msg = '';
/** 作戦が始まったら、計画の画面のクリックは受けない */
let started = false;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const yen = (n: number) => `${n < 0 ? '−' : ''}${Math.abs(n).toLocaleString('ja-JP')}円`;
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
const monthName = (mo: number) => `${mo}月`;
const COLOR: Record<string, string> = { red: 'var(--red)', blue: 'var(--blue)', green: 'var(--green)' };

function go(s: Screen): void {
  screen = s;
  msg = '';
  render();
  window.scrollTo(0, 0);
}

function renderSteps(): void {
  if (screen === 'title' || screen === 'newyear' || screen === 'record' || screen === 'roster') {
    stepsNav.innerHTML = '';
    return;
  }
  stepsNav.innerHTML = STEP_NAME.map(
    ([s, name]) => `<button type="button" data-go="${s}" class="${s === screen ? 'on' : 'quiet'}">${name}</button>`,
  ).join('');
}

/** P1 最初の画面: 登山計画・登山隊の記録・隊員の編集・システム(記録と隊員の編集は第3期) */
function titleView(): string {
  const bs = TITLE_MENU.map((x) =>
    x.go
      ? `<button type="button" class="primary" data-go="${x.go}">${x.label}</button>`
      : `<button type="button" disabled>${x.label}<small>${x.later}</small></button>`,
  ).join('');
  const ev = evaluationOf(campaign);
  return `<p class="k">${campaign.year}年目・登録 ${campaign.roster.length}人・隊の評価 ${ev.grade}/15・${esc(titleOf(ev.grade))}</p><div class="menu">${bs}</div>
    <p class="k teach"><label><input type="checkbox" data-teach="1" ${tutor.on() ? 'checked' : ''}> はじめての人向けの教えを出す(次の遠征の間だけ)</label></p>`;
}

const back = '<div class="row"><button type="button" data-go="title">もどる</button></div>';

/** 登山隊の記録(S168・S170・S243。手本 img138〜144 の項目。見た目は自作) */
function recordView(): string {
  const c = campaign;
  const ev = evaluationOf(c);
  const cnt = counts(yearsOf(c), c.roster.length)
    .map((x) => `<tr><th>${x.label}</th><td class="num">${x.n}</td></tr>`)
    .join('');
  const items = ev.items.length
    ? `<table><tr><th>項目</th><th class="num">値</th><th class="num">点</th></tr>${ev.items.map((x) => `<tr><td>${x.name}</td><td class="num">${esc(x.value)}</td><td class="num ${x.pt < 0 ? 'warn' : ''}">${x.pt}</td></tr>`).join('')}<tr><th>合計</th><td></td><th class="num">${ev.total}</th></tr></table>`
    : '<p class="k">まだ作戦をしていない</p>';
  const hist = c.history.length
    ? `<div class="scroll"><table><tr><th>年</th><th>山・BC</th><th class="num">日数</th><th>結果</th><th class="num">登頂</th><th class="num">ゴミ</th><th class="num">余剰</th></tr>${c.history
        .map(
          (h) =>
            `<tr><td>${h.year}年目 ${h.month}月</td><td>${esc(h.mountainName)} ${esc(h.bcName)}</td><td class="num">${h.days}</td><td>${h.summits ? '登頂' : '<span class="warn">失敗</span>'}</td><td class="num">${h.summitN}/${h.participants}</td><td class="num">${h.garbageKg}kg</td><td class="num">${h.surplusKg}kg</td></tr>`,
        )
        .join('')}</table></div>`
    : '<p class="k">なし</p>';
  const aw = c.awards.length ? `<ul>${c.awards.map((a) => `<li>${a.year}年目 ${a.who ? esc(a.who) : '隊'}: ${esc(a.name)}</li>`).join('')}</ul>` : '<p class="k">なし</p>';
  const clips = c.clips.length ? c.clips.map((x) => `<blockquote class="clip"><small>${x.year}年目 ${x.month}月</small><br>${esc(x.text)}</blockquote>`).join('') : '<p class="k">なし</p>';
  const titles = `<ul>${c.titles.map((t) => `<li>${t.year}年目 ${esc(t.name)}</li>`).join('')}</ul>`;
  return `<h2>登山隊の記録</h2>
    <div class="cols"><div class="box"><table>${cnt}</table></div>
    <div class="box"><p>隊の評価 <span class="big">${ev.grade}</span> / 15 <span class="k">(点の付け方は仮)</span></p>${items}</div></div>
    <h3>登攀記録</h3>${hist}
    <h3>獲得した表彰</h3>${aw}
    <h3>新聞の切り抜き</h3>${clips}
    <h3>隊長の経歴(称号)</h3>${titles}
    ${back}`;
}

/** 隊員の編集(タイトルの「隊員の編集」。名前を変える S15) */
function rosterView(): string {
  const head = `<tr><th>名前</th><th class="num">年齢</th><th class="num">年目</th>${STAT_TH}${EXP_TH}<th>ランク</th><th></th></tr>`;
  const rows = campaign.roster
    .map(
      (mb) => `<tr><td>${esc(mb.name)}</td><td class="num">${mb.age}</td><td class="num">${mb.years}</td>${STATS.map((s) => `<td class="num">${mb.stats[s]}</td>`).join('')}<td class="num">${mb.exp}</td><td>${rankOf(mb)}</td>
        <td><button type="button" class="small quiet" data-rename="${mb.id}">名前</button></td></tr>`,
    )
    .join('');
  const aw = (id: string) => campaign.awards.filter((a) => a.id === id).length;
  const badges = campaign.roster.filter((mb) => aw(mb.id)).map((mb) => `<li>${esc(mb.name)}: ${campaign.awards.filter((a) => a.id === mb.id).map((a) => esc(a.name)).join('・')}</li>`).join('');
  return `<h2>隊員の編集</h2><p class="k">登録 ${campaign.roster.length}/${ROSTER_MAX} 人</p>
    <div class="scroll"><table>${head}${rows}</table></div>
    <h3>隊員の表彰</h3>${badges ? `<ul>${badges}</ul>` : '<p class="k">なし</p>'}
    ${back}`;
}

/** 結果の画面に足す表彰(S242。手本 img132〜136)。closeYear で記録するものと同じ */
function resultAwards(s: RunState): string {
  const aw = awardsOf(s, campaign.year);
  const clip = clipOf(s, campaign.year, firstSummit(campaign, s.mountain.id));
  const list = aw.length ? `<ul>${aw.map((a) => `<li>${a.who ? esc(a.who) : '<b>隊</b>'}: ${esc(a.name)}</li>`).join('')}</ul>` : '<p class="k">なし</p>';
  return `<h3>表彰</h3>${list}${clip ? `<h3>新聞</h3><blockquote class="clip">${esc(clip.text)}</blockquote>` : ''}`;
}

/** P9・S15 新年度: 去年の結果(引退・隊を去った人・協賛金・繰越し金)と隊員募集 */
function newYearView(): string {
  const r = lastYear;
  const names = (xs: string[]) => (xs.length ? xs.map(esc).join('・') : 'なし');
  const head = `<tr><th>名前</th><th class="num">年齢</th>${STAT_TH}<th>ランク</th><th></th></tr>`;
  const rows = campaign.applicants
    .map(
      (mb) => `<tr><td>${esc(mb.name)}</td><td class="num">${mb.age}</td>${STATS.map((s) => `<td class="num">${mb.stats[s]}</td>`).join('')}<td>${rankOf(mb)}</td>
        <td><button type="button" class="small" data-hire="${mb.id}" ${campaign.roster.length >= ROSTER_MAX ? 'disabled' : ''}>雇う</button> <button type="button" class="small quiet" data-rename="${mb.id}">名前</button></td></tr>`,
    )
    .join('');
  return `<h2>${campaign.year}年目(新年度)</h2>
    ${r ? `<table><tr><th>去年の登頂</th><td>${r.summits}隊(${names(r.summiters)})</td></tr>
      <tr><th>山に残した${term('ゴミ')}</th><td>${r.garbageKg}kg</td></tr>
      <tr><th>重傷で隊を去った</th><td>${names(r.out)}</td></tr>
      <tr><th>引退した</th><td>${names(r.retired)}</td></tr>
      <tr><th>今年の${term('協賛金')}</th><td class="num">${yen(campaign.sponsor)}</td></tr>
      <tr><th>繰越し金</th><td class="num">${yen(campaign.carry)}</td></tr>
      <tr><th>隊の評価</th><td>${evaluationOf(campaign).grade}/15・${esc(campaign.titles[campaign.titles.length - 1]!.name)}${campaign.titles[campaign.titles.length - 1]!.year === r.year ? ' <b>(称号が上がった)</b>' : ''}</td></tr></table>` : ''}
    <h3>隊員募集</h3><p class="k">登録 ${campaign.roster.length}/${ROSTER_MAX} 人。応募 ${campaign.applicants.length}人。</p>
    <div class="scroll"><table>${head}${rows}</table></div>
    <div class="row"><button type="button" class="primary" data-go="bc">登山計画へ</button></div>`;
}

/** 撤収のあと「次の年へ」(P9) */
function nextYear(s: RunState): void {
  const r = closeYear(campaign, plan, s);
  lastYear = r.ok ? r.record : null;
  // 教えは1回の遠征だけ
  tutor.set(false);
  save();
  plan = planOf(campaign, mountain);
  started = false;
  go('newyear');
}

/** 計画の地図: BC と、作戦アドバイスのルート(主な地点を結んだ線)だけを出す。細かい道は探査で分かる */
function planMap(bcId: string | null): string {
  const S = 1000;
  const P = (id: string) => {
    const p = pointOf(mountain, id);
    return [40 + p.x * (S - 80), 40 + p.y * (S - 80)] as const;
  };
  let g = '';
  for (const b of mountain.bcs) {
    if (bcId && b.id !== bcId) continue;
    for (const r of b.routes) {
      const pts = r.keys.map((k) => P(k).join(',')).join(' ');
      g += `<polyline points="${pts}" fill="none" stroke="${COLOR[r.color] ?? 'var(--ink)'}" stroke-width="6" stroke-dasharray="18 10" stroke-linecap="round" opacity=".85"/>`;
    }
  }
  const [sx, sy] = P(mountain.summit);
  const top = pointOf(mountain, mountain.summit);
  g += `<circle cx="${sx}" cy="${sy}" r="14" fill="var(--ink)"/><text x="${sx + 20}" y="${sy - 12}">頂上 ${top.alt}m</text>`;
  for (const b of mountain.bcs) {
    const [x, y] = P(b.id);
    const on = b.id === bcId;
    g += `<g data-bc="${b.id}" style="cursor:pointer"><rect x="${x - 16}" y="${y - 16}" width="32" height="32" rx="6" fill="${on ? 'var(--ink)' : 'var(--bg)'}" stroke="var(--ink)" stroke-width="4"/>`;
    g += `<text x="${x + 22}" y="${y + 8}">${esc(b.name)} ${pointOf(mountain, b.id).alt}m</text></g>`;
  }
  return `<svg class="map" viewBox="0 0 ${S} ${S}" role="img" aria-label="${esc(mountain.name)}の俯瞰図">${terrainImage(mountain)}${g}</svg>`;
}

/** P2 計画1: 山と BC */
function bcView(): string {
  // S171 山の段階: 登れる山を選ぶ(2番目からは1つ前の山に登頂すると選べる。仮)
  const open = openMountains(campaign, MOUNTAINS);
  const ms = MOUNTAINS.map((mt, i) => {
    const ok = open.includes(mt);
    return `<button type="button" data-mountain="${mt.id}" class="${mt === mountain ? 'on' : ''}" ${ok ? '' : 'disabled'}>${esc(mt.name)} ${pointOf(mt, mt.summit).alt}m${ok ? '' : ` <small>${esc(MOUNTAINS[i - 1]!.name)}に登頂すると選べる</small>`}</button>`;
  }).join('');
  const bcs = mountain.bcs
    .map((b) => `<button type="button" data-bc="${b.id}" class="${plan.bc === b.id ? 'on' : ''}">${esc(b.name)}</button>`)
    .join('');
  let detail = '<p class="k">BC を選ぶと、作戦アドバイスが出ます。地図の四角でも選べます。</p>';
  if (plan.bc) {
    const i = bcInfo(mountain, plan.bc);
    const rows = i.bc.routes
      .map((r, k) => {
        const e = i.routes[k]!;
        return `<tr><td><span class="sw" style="background:${COLOR[r.color]}"></span>${esc(r.name)}</td><td>${r.diff}</td>
          <td class="stars">${stars(r.fall)}</td><td class="stars">${stars(r.aval)}</td><td class="stars">${stars(r.wind)}</td><td class="stars">${stars(r.rock)}</td>
          <td class="num">${e.m.toLocaleString('ja-JP')}m</td><td class="num">${e.kits.rope}</td><td class="num">${e.kits.wall}</td></tr>
          <tr><td></td><td colspan="8" class="k">${esc(r.note)}</td></tr>`;
      })
      .join('');
    detail = `<h3>作戦アドバイス</h3><p>${esc(i.bc.advice)}</p>
      <table><tr><th>BC の標高</th><td class="num">${i.alt}m</td><th>予想の標高差</th><td class="num">${i.heightDiff}m</td></tr>
      <tr><th>予想のルート総距離</th><td class="num">${i.routeM.toLocaleString('ja-JP')}m</td><th>作戦・登頂</th><td class="num">${bcCounts(campaign, mountain.id, plan.bc).ops}回・${bcCounts(campaign, mountain.id, plan.bc).summits}回</td></tr></table>
      <h3>ルート</h3><div class="scroll"><table>
      <tr><th>ルート</th><th>難易度</th><th>${term('滑落')}</th><th>${term('雪崩')}</th><th>強風</th><th>${term('落石')}</th><th>距離</th><th>${term('登攀セット', '登攀')}</th><th>${term('登壁セット', '登壁')}</th></tr>${rows}</table></div>
      <p class="k">距離と道具(セットの数)は目安です。実際の道は探査で見つけます。</p>`;
  }
  return `<div class="bcs mts">${ms}</div><h2>${esc(mountain.name)}(${pointOf(mountain, mountain.summit).alt}m)</h2>
    ${mountain.cold ? `<p class="k">雪の山。${mountain.cold.above}m を超えると急に冷え込み、凍傷になりやすい。</p>` : ''}
    <div class="cols"><div>${planMap(plan.bc)}</div><div><div class="bcs">${bcs}</div>${detail}
    <div class="row"><button type="button" class="primary" data-go="month" ${plan.bc ? '' : 'disabled'}>次へ: 時期</button></div></div></div>`;
}

/** P3 計画2: 時期 */
function monthView(): string {
  const bs = MONTHS.map(
    (mo) => `<button type="button" data-month="${mo}" class="${plan.month === mo ? 'on' : ''}"><b>${monthName(mo)}</b><span>${esc(MONTH_NOTE[mo]!)}</span></button>`,
  ).join('');
  return `<h2>時期</h2><p class="k">登る月を選びます(2月は登れません)。</p><div class="months">${bs}</div>
    <div class="row"><button type="button" class="primary" data-go="party" ${plan.month === null ? 'disabled' : ''}>次へ: 隊員</button></div>`;
}

/** P4 計画3: 隊員 */
function partyView(): string {
  const head = `<tr><th>参加</th><th>名前</th>${STAT_TH}${EXP_TH}<th>ランク</th><th class="num">年齢</th><th class="num">年目</th></tr>`;
  const rows = plan.roster
    .map((mb) => {
      const on = plan.party.includes(mb.id);
      return `<tr><td><input type="checkbox" data-join="${mb.id}" ${on ? 'checked' : ''} aria-label="${esc(mb.name)}を連れて行く"></td><td>${esc(mb.name)}</td>
        ${STATS.map((s) => `<td class="num">${mb.stats[s]}</td>`).join('')}<td class="num">${mb.highest ? `${mb.highest}m` : '—'}</td><td>${rankOf(mb)}</td><td class="num">${mb.age}</td><td class="num">${mb.years}</td></tr>`;
    })
    .join('');
  return `<h2>隊員</h2>
    <p class="k">登録 ${plan.roster.length}/${ROSTER_MAX} 人。山に連れて行くのは ${plan.party.length}/${PARTY_MAX} 人。</p>
    <div class="row"><button type="button" data-act="all">全員参加</button><button type="button" class="quiet" data-act="none">全員外す</button></div>
    <div class="scroll"><table>${head}${rows}</table></div>
    <div class="row"><button type="button" class="primary" data-go="budget" ${plan.party.length ? '' : 'disabled'}>次へ: 予算</button></div>`;
}

/** P5 計画4: 予算(S3・S4・S5・S6・S7) */
function budgetView(): string {
  const b = budget(plan);
  const n = plan.party.length;
  const items = ITEMS.map((k) => {
    const it = ITEM[k];
    const q = plan.buy[k];
    return `<tr><td>${k === 'level' ? term('整地', it.name) : term(it.name)}</td><td class="num">${yen(it.price)}</td><td class="num">${it.kg}kg</td>
      <td><span class="qty"><button type="button" class="small" data-buy="${k}" data-d="-10">−10</button><button type="button" class="small" data-buy="${k}" data-d="-1">−</button>
      <input type="number" min="0" step="1" value="${q}" data-set="${k}" aria-label="${it.name}の数">
      <button type="button" class="small" data-buy="${k}" data-d="1">＋</button><button type="button" class="small" data-buy="${k}" data-d="10">＋10</button></span></td>
      <td class="num">${yen(q * it.price)}</td></tr>`;
  }).join('');
  const probs = startProblems(plan);
  return `<h2>予算</h2>
    <div class="cols"><div class="box"><h3>収入</h3><table>
      <tr><td>隊員積立金(${n}人)</td><td class="num">${yen(b.fund)}</td></tr>
      <tr><td>${term('協賛金')}</td><td class="num">${yen(b.sponsor)}</td></tr>
      <tr><td>繰越し金</td><td class="num">${yen(b.carry)}</td></tr>
      <tr><th>計</th><th class="num">${yen(b.income)}</th></tr></table>
      <h3>支出</h3><table>
      <tr><td>登山料</td><td class="num">${yen(b.fee)}</td></tr>
      <tr><td>渡航費用(${n}人)</td><td class="num">${yen(b.travel)}</td></tr>
      <tr><td>物資</td><td class="num">${yen(b.goods)}</td></tr>
      <tr><th>計</th><th class="num">${yen(b.expense)}</th></tr></table>
      <p>残り <span class="big ${b.rest < 0 ? 'warn' : ''}">${yen(b.rest)}</span></p></div>
    <div class="box"><p>予想作戦可能日数 <span class="big">${expectedDays(plan)}日</span></p>
      <p class="k">食料パック1つ=10食。${n}人が1日2食で数えた日数です。</p>
      <p>物資の重さ <b>${goodsKg(plan.buy).toLocaleString('ja-JP')}kg</b></p>
      <div class="row"><button type="button" data-act="auto">自動設定</button></div></div></div>
    <h3>物資</h3><div class="scroll"><table><tr><th>物資</th><th class="num">単価</th><th class="num">重さ</th><th>数</th><th class="num">金額</th></tr>${items}</table></div>
    <p class="msg warn" role="status">${esc(msg)}</p>
    <div class="row"><button type="button" class="primary" data-act="start" ${probs.length ? 'disabled' : ''}>この計画で出発</button>
    ${probs.length ? `<span class="k">${probs.map(esc).join('・')}</span>` : ''}</div>`;
}

function render(): void {
  renderSteps();
  document.getElementById('title')!.textContent = `${mountain.name} 遠征`;
  const v: Record<Screen, () => string> = { title: titleView, bc: bcView, month: monthView, party: partyView, budget: budgetView, newyear: newYearView, record: recordView, roster: rosterView };
  const tip = tutor.on() && !tutor.seen().includes(screen) ? tipOf(screen) : undefined;
  app.innerHTML = (tip ? tipBox(fill(tip, plan.party.length || plan.roster.length)) : '') + v[screen]();
}

function buyBy(k: Item, n: number): void {
  const r = setBuy(plan, k, Math.max(0, n));
  msg = r.ok ? '' : r.why;
  render();
}

document.addEventListener('click', (e) => {
  if (started) return;
  const t = (e.target as Element).closest<HTMLElement | SVGElement>('[data-go],[data-bc],[data-mountain],[data-month],[data-act],[data-buy],[data-hire],[data-rename],[data-tip]');
  if (!t) return;
  const d = t.dataset;
  if (d.tip) {
    if (d.tip === 'off') tutor.set(false);
    else tutor.done(screen);
    return render();
  }
  if (d.go) return go(d.go as Screen);
  if (d.hire) {
    const r = recruit(campaign, d.hire);
    msg = r.ok ? '' : r.why;
    if (r.ok) {
      save();
      plan = planOf(campaign, mountain);
    } else alert(r.why);
    return render();
  }
  if (d.rename) {
    const name = prompt('新しい名前(1〜8文字)');
    if (name !== null) {
      const r = rename(campaign, d.rename, name);
      if (!r.ok) alert(r.why);
      else save();
    }
    return render();
  }
  if (d.mountain) {
    const mt = openMountains(campaign, MOUNTAINS).find((x) => x.id === d.mountain);
    if (mt && mt !== mountain) {
      mountain = mt;
      plan = planOf(campaign, mountain);
    }
    return render();
  }
  if (d.bc) {
    chooseBC(plan, d.bc);
    return render();
  }
  if (d.month) {
    chooseMonth(plan, Number(d.month));
    return render();
  }
  if (d.buy) return buyBy(d.buy as Item, plan.buy[d.buy as Item] + Number(d.d));
  switch (d.act) {
    case 'all':
      joinAll(plan);
      return render();
    case 'none':
      plan.party = [];
      return render();
    case 'auto': {
      const r = autoBuy(plan);
      msg = r.ok ? '' : r.why;
      return render();
    }
    case 'start':
      if (startProblems(plan).length) return;
      // 作戦へ(P6)。計画の画面の操作は止める
      started = true;
      stepsNav.innerHTML = '';
      {
        const s = startRun(plan, Date.now() % 100000, campaign.knowledge[mountain.id]);
        startOperation(s, app, stepsNav, () => nextYear(s), () => resultAwards(s), tutor);
      }
      return;
    case 'reset':
      plan = planOf(campaign, mountain);
      return go('title');
  }
});
document.addEventListener('change', (e) => {
  if (started) return;
  const t = e.target as HTMLInputElement;
  if (t.dataset.teach) return tutor.set(t.checked);
  if (t.dataset.join) {
    const r = setJoin(plan, t.dataset.join, t.checked);
    msg = r.ok ? '' : r.why;
    if (!r.ok) alert(r.why);
    return render();
  }
  if (t.dataset.set) buyBy(t.dataset.set as Item, Math.floor(Number(t.value) || 0));
});

setupGlossary(document.getElementById('top')!);
render();
