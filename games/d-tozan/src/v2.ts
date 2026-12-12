/**
 * 登山遠征(D 登山)の試作 2版の画面。
 * 計画: ①隊員の募集 ②山・ルート・月 ③隊員の選抜 ④予算 → 作戦: 山の断面と、隊員ごとの指示
 */
import {
  ITEMS,
  ITEM_NAME,
  ITEM_PRICE,
  MOUNTAINS,
  ORDER_NAME,
  SEG_INFO,
  STAT_NAME,
  WEATHER_NAME,
  advanceDay,
  attackChance,
  attackRisk,
  budget,
  chooseMonth,
  chooseRoute,
  createClimb,
  dismiss,
  lastNode,
  monthNote,
  nextYear,
  planCost,
  recruit,
  routeTags,
  seasonDays,
  setOrder,
  startSeason,
  suggestBuy,
  toggleParty,
  topCamp,
  type ClimbState,
  type Item,
  type Member,
  type Order,
  type StatKey,
  type Stock,
  type Weather,
} from '@hyoro/core';
import { loadJson, saveJson } from '@hyoro/platform';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('map');
const ctx = canvas.getContext('2d')!;

function pickSeed(): number {
  const q = Number(new URLSearchParams(location.search).get('seed'));
  return Number.isInteger(q) && q > 0 ? q : 1 + Math.floor(Math.random() * 99999);
}
let s: ClimbState = createClimb(pickSeed());
/** 計画の段階(0 募集 1 山 2 選抜 3 予算) */
let step = 0;
let buy: Stock = suggestBuy(s);
let tutorial = !loadJson<boolean>('climb:taught', false, (v): v is boolean => typeof v === 'boolean');

const STATS: StatKey[] = ['climb', 'wall', 'scout', 'carry', 'evade', 'lead'];
const statLine = (m: Member) => STATS.map((k) => `${STAT_NAME[k]}${m.stats[k]}`).join(' ');

// ---- 山の断面 ----
function resize(): void {
  const r = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(r.width * dpr));
  canvas.height = Math.max(1, Math.round(r.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}
function nodePos(w: number, h: number, i: number): { x: number; y: number } {
  const nodes = s.route.nodes;
  const n = nodes.length - 1;
  const lo = nodes[0]!.alt - 300;
  const hi = nodes[n]!.alt + 200;
  return { x: 40 + (i / n) * (w - 80), y: h - 30 - ((nodes[i]!.alt - lo) / (hi - lo)) * (h - 60) };
}
const short: Record<Item, string> = { food: '食', tent: 'テ', rope: '攀', wallkit: '壁' };
function draw(): void {
  const r = canvas.getBoundingClientRect();
  const w = r.width;
  const h = r.height;
  if (w < 2) return;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#cfe0ef');
  g.addColorStop(1, '#f2f5f8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const n = s.route.nodes.length;
  const pts = Array.from({ length: n }, (_, i) => nodePos(w, h, i));
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, pts[0]!.y + 20);
  pts.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(w, pts[n - 1]!.y + 40);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fillStyle = '#dfe5ea';
  ctx.fill();
  ctx.strokeStyle = '#8a97a3';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const small = h < 260;
  const climbing = s.phase !== 'plan';
  s.route.segments.forEach((seg, i) => {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const st = climbing ? s.seg[i]! : { state: 'unknown' as const, progress: 0 };
    const line = (x1: number, y1: number, x2: number, y2: number, color: string, wd: number, dash: number[]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = wd;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
    };
    if (st.state === 'fixed') line(a.x, a.y, b.x, b.y, '#1f4e79', 5, []);
    else {
      line(a.x, a.y, b.x, b.y, st.state === 'scouted' ? '#52606d' : '#b8c2cc', 2.5, [6, 5]);
      if (seg.length > 0 && st.progress > 0) {
        const f = st.progress / seg.length;
        line(a.x, a.y, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, '#d08a1a', 5, []);
      }
    }
    const info = SEG_INFO[seg.kind];
    const danger = [seg.kind === 'wall' ? '壁' : '', info.avalanche ? '雪崩' : '', info.slip ? '滑落' : '', info.windy && seg.kind !== 'summit' ? '突風' : ''].filter(Boolean).join('・');
    const pct = st.state !== 'fixed' && seg.length > 0 && st.progress > 0 ? ` ${Math.floor((st.progress / seg.length) * 100)}%` : '';
    const label = small ? pct.trim() : `${info.name}${danger ? `(${danger})` : ''}${st.state === 'unknown' && climbing ? '・未偵察' : ''}${pct}`;
    ctx.font = `${small ? 11 : 12}px sans-serif`;
    ctx.fillStyle = danger ? '#9a3b1e' : '#52606d';
    if (label) ctx.fillText(label, (a.x + b.x) / 2 + 18, (a.y + b.y) / 2 + 14);
  });
  pts.forEach((p, i) => {
    const node = s.route.nodes[i]!;
    const last = i === n - 1;
    if (last) {
      ctx.fillStyle = s.summited && climbing ? '#b3261e' : '#52606d';
      ctx.fillRect(p.x - 1, p.y - 26, 2, 24);
      ctx.beginPath();
      ctx.moveTo(p.x + 1, p.y - 26);
      ctx.lineTo(p.x + 16, p.y - 21);
      ctx.lineTo(p.x + 1, p.y - 16);
      ctx.fill();
    } else {
      const has = climbing && s.camp[i];
      ctx.fillStyle = has ? '#f2a43a' : 'rgba(255,255,255,0.6)';
      ctx.strokeStyle = '#1f2933';
      ctx.lineWidth = 1.5;
      ctx.setLineDash(has ? [] : [3, 3]);
      ctx.beginPath();
      ctx.moveTo(p.x - 12, p.y);
      ctx.lineTo(p.x, p.y - 16);
      ctx.lineTo(p.x + 12, p.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.font = 'bold 13px sans-serif';
    ctx.fillStyle = '#1f2933';
    ctx.fillText(node.name, p.x, p.y + 12);
    if (!small) {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#52606d';
      ctx.fillText(`${node.alt}m`, p.x, p.y + 25);
    }
    if (climbing && !last && s.camp[i]) {
      const st = s.stock[i]!;
      ctx.font = 'bold 11px sans-serif';
      ctx.fillStyle = st.food < 3 && i > 0 ? '#b3261e' : '#2f6b3a';
      ctx.fillText(ITEMS.filter((k) => st[k] > 0 || k === 'food').map((k) => `${short[k]}${st[k]}`).join(' '), p.x, p.y - 26);
    }
  });
  if (!climbing) return;
  const at: Record<number, Member[]> = {};
  for (const m of s.members) if (!m.gone) (at[m.at] ??= []).push(m);
  for (const [i, ms] of Object.entries(at)) {
    const p = pts[Number(i)]!;
    ms.forEach((m, k) => {
      const x = p.x - (ms.length - 1) * 9 + k * 18;
      const y = p.y - 46;
      const r = m.hp / m.maxHp;
      ctx.fillStyle = r <= 0.25 ? '#b3261e' : r <= 0.6 ? '#d08a1a' : '#1f4e79';
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(m.name[0]!, x, y + 0.5);
    });
  }
}

// ---- 作戦: 隊員 ----
const ORDERS: Order[] = ['scout', 'work', 'camp', 'carry', 'rest', 'down', 'attack'];
const bar = (v: number, max: number, cls = '') => `<div class="bar ${cls}"><div style="width:${Math.max(0, Math.min(100, (v / max) * 100))}%"></div></div>`;

function memberHtml(m: Member): string {
  if (m.gone) return `<div class="m gone"><h3>${m.name}<small>LV${m.lv}</small></h3><div class="where">${m.gone}</div></div>`;
  const node = s.route.nodes[m.at]!.name;
  const acc = s.route.nodes[m.acclim]!.name;
  const last = lastNode(s);
  const loadTxt = ITEMS.filter((k) => m.load[k] > 0).map((k) => `${short[k]}${m.load[k]}`).join(' ');
  const btns = ORDERS.map((o) => {
    let label = ORDER_NAME[o];
    let cls = m.order === o ? 'on' : '';
    if (o === 'attack' && s.camp[last - 1] && m.at === last - 1) {
      label += ` ${Math.round(attackChance(s, m) * 100)}%・危${Math.round(attackRisk(s, m) * 100)}%`;
      if (attackRisk(s, m) >= 0.2) cls += ' risk';
    }
    if (o === 'carry') label += `→${s.route.nodes[Math.max(1, Math.min(m.carryTo, Math.max(1, topCamp(s))))]!.name}`;
    return `<button type="button" class="${cls}" data-m="${m.id}" data-o="${o}">${label}</button>`;
  }).join('');
  return (
    `<div class="m"><h3>${m.name}<small>LV${m.lv}</small></h3>` +
    `<div class="where">${node}・順応${acc}${loadTxt ? `・荷 ${loadTxt}` : ''}</div>` +
    `<div class="bars"><span>体力</span>${bar(m.hp, m.maxHp, m.hp < m.maxHp * 0.3 ? 'f' : '')}<span>満腹</span>${bar(m.full, 100)}<span>士気</span>${bar(m.morale, 100)}</div>` +
    `<div class="stat">${statLine(m)}</div>` +
    `<div class="ords">${btns}</div></div>`
  );
}

function teach(): string {
  if (!tutorial || s.phase !== 'climb') return '';
  if (!s.members.some((m) => m.order !== 'rest')) return '隊員ごとに指示を選んで「1日進む」。まず誰かに「偵察」、誰かに「工作」';
  if (s.day < 8 && s.seg[0]!.state !== 'fixed') return '工作が終わると道が実線に。次は「設営」でC1を作る(テントを使う)';
  if (topCamp(s) >= 1 && s.stock[1]!.food < 3) return 'キャンプの食料が少ない。「荷上げ」で下から運ぶ';
  if (s.members.some((m) => !m.gone && m.hp < m.maxHp * 0.3)) return '赤い隊員は体力が少ない。「休む」か「下山」';
  return '';
}

function render(): void {
  $('title').textContent = `${s.mountain.name} ${s.route.name} ・ ${s.year}年目`;
  const left = seasonDays(s) - s.day;
  $('days').innerHTML = s.phase === 'climb' ? `${s.day}日目 ・ 残り<b>${left}</b>日` : '';
  $('wx').innerHTML =
    s.phase === 'climb'
      ? '予報 ' +
        s.weather
          .slice(0, 5)
          .map((w: Weather, i) => `<span class="${i === 0 ? 'today ' : ''}${w === 'wind' ? 'storm' : w === 'snow' ? 'bad' : ''}">${WEATHER_NAME[w]}</span>`)
          .join('')
      : '';
  const tt = teach();
  $('teach').textContent = tt;
  $('teach').hidden = !tt;
  $('members').innerHTML = s.phase === 'climb' ? s.members.map(memberHtml).join('') : '';
  document.querySelectorAll<HTMLButtonElement>('[data-o]').forEach((b) => {
    b.onclick = () => {
      const m = s.members.find((x) => x.id === b.dataset.m)!;
      const o = b.dataset.o as Order;
      let to: number | undefined;
      if (o === 'carry') to = m.order === 'carry' ? (m.carryTo >= Math.max(1, topCamp(s)) ? 1 : m.carryTo + 1) : Math.max(1, topCamp(s));
      setOrder(s, m.id, o, to);
      render();
    };
  });
  $('log').textContent = s.log
    .filter((l) => l.day >= s.day - 1)
    .map((l) => l.text)
    .join(' / ');
  renderSheet();
  draw();
}

function stepDays(days: number): void {
  for (let d = 0; d < days && s.phase === 'climb'; d++) {
    const n = s.log.length;
    advanceDay(s);
    if (s.log.slice(n).some((l) => /隊を去った|頂上|高度障害|雪崩/.test(l.text))) break;
  }
  render();
}

// ---- 計画 ----
const tabs = ['① 隊員の募集', '② 山・ルート', '③ 隊員の選抜', '④ 予算'];

function planHtml(): string {
  const head = `<h2>${s.year}年目の計画</h2><div class="tabs">${tabs.map((t, i) => `<button type="button" data-step="${i}" class="${i === step ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  const nav = `<div class="nav">${step > 0 ? '<button type="button" data-step-go="-1">戻る</button>' : ''}${step < 3 ? '<button type="button" class="primary" data-step-go="1">次へ</button>' : ''}</div>`;
  if (step === 0) {
    const list = s.applicants
      .map(
        (m) =>
          `<div class="card"><b>${m.name}</b> ${m.age}歳 LV1 <span class="note">体力${m.maxHp} 持久${m.endurance}</span><div class="note">${statLine(m)}</div>` +
          `<button type="button" data-recruit="${m.id}" ${s.roster.length >= s.rules.maxRoster ? 'disabled' : ''}>登録する</button></div>`,
      )
      .join('');
    const roster = s.roster.map((m) => `<span class="chip">${m.name} LV${m.lv}<button type="button" data-dismiss="${m.id}" title="登録を外す">×</button></span>`).join('');
    return (
      head +
      `<p class="note">応募 ${s.applicants.length}人 ・ 登録 ${s.roster.length}/${s.rules.maxRoster}人(登録した人数だけ積立金が入る)</p>` +
      list +
      `<p class="note">登録隊員</p><div class="chips">${roster}</div>` +
      nav
    );
  }
  if (step === 1) {
    const ms = MOUNTAINS.map((mt) => {
      const routes = mt.routes
        .map((r, i) => {
          const t = routeTags(r);
          const on = s.mountain.id === mt.id && s.route === r;
          return `<button type="button" class="route ${on ? 'on' : ''}" data-route="${mt.id}:${i}"><b>${r.name}</b><span>標高差${t.rise}m・工作${t.work}</span><span class="tags">${t.tags.map((x) => `<i>${x}</i>`).join('')}</span></button>`;
        })
        .join('');
      const done = s.firstSummits[mt.id];
      return `<div class="mt"><b>${mt.name} ${mt.alt}m</b> <span class="note">作戦${mt.days}日${done ? `・${done}年目に初登頂` : ''}</span><div class="routes">${routes}</div></div>`;
    }).join('');
    const months = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1]
      .map((mo) => `<button type="button" class="${s.month === mo ? 'on' : ''}" data-month="${mo}">${mo}月<small>${monthNote(mo)}</small></button>`)
      .join('');
    return head + ms + `<p class="note">出発の月</p><div class="months">${months}</div>` + nav;
  }
  if (step === 2) {
    const list = s.roster
      .map((m) => {
        const on = s.party.includes(m.id);
        return `<button type="button" class="card pick ${on ? 'on' : ''}" data-party="${m.id}"><b>${on ? '◉' : '○'} ${m.name}</b> LV${m.lv} ${m.age}歳 <span class="note">体力${m.maxHp} 持久${m.endurance} 登頂${m.record.summits}回</span><div class="note">${statLine(m)}</div></button>`;
      })
      .join('');
    return head + `<p class="note">連れて行く隊員 ${s.party.length}/${s.rules.maxParty}人(1人ごとに渡航費用${s.rules.travelPerMember})</p>` + list + nav;
  }
  const c = planCost(s, buy);
  const b = budget(s);
  const rows = ITEMS.map(
    (k) =>
      `<div class="row"><span class="lbl">${ITEM_NAME[k]}</span><button type="button" data-buy="${k}:-">−</button><b>${buy[k]}</b><button type="button" data-buy="${k}:+">+</button><span class="note">単価${ITEM_PRICE[k]}</span></div>`,
  ).join('');
  return (
    head +
    `<p class="note">${s.mountain.name} ${s.route.name} ・ ${s.month}月出発 ・ ${s.party.length}人 ・ 作戦${seasonDays(s)}日</p>` +
    rows +
    `<div class="row"><button type="button" id="btn-auto">自動設定</button><span class="note">ルートと人数から目安を入れる</span></div>` +
    `<table class="money"><tr><td>予算(繰越し${s.money}+協賛${s.rules.sponsor}+積立${s.roster.length * s.rules.dues})</td><td>${b}</td></tr>` +
    `<tr><td>登山料・渡航費用</td><td>−${c.permit + c.travel}</td></tr><tr><td>物資</td><td>−${c.goods}</td></tr><tr><td>送料(${c.weight}kg)</td><td>−${c.ship}</td></tr>` +
    `<tr><td><b>残り(翌年へ繰越し)</b></td><td><b style="color:${b - c.total < 0 ? '#b3261e' : '#2f6b3a'}">${b - c.total}</b></td></tr></table>` +
    `<p class="note">BCより上に残した物資は1つ${s.rules.finePerItem}の罰金。期日にBCにいない隊員は遭難扱いで隊を去る</p>` +
    nav +
    `<button class="primary" id="btn-start" ${b - c.total < 0 || !s.party.length ? 'disabled' : ''}>作戦開始</button>`
  );
}

function renderSheet(): void {
  const box = $('sheet-box');
  if (s.phase === 'plan') {
    box.innerHTML = planHtml();
    box.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((b) => (b.onclick = () => ((step = Number(b.dataset.step)), render())));
    box.querySelectorAll<HTMLButtonElement>('[data-step-go]').forEach((b) => (b.onclick = () => ((step = Math.max(0, Math.min(3, step + Number(b.dataset.stepGo)))), render())));
    box.querySelectorAll<HTMLButtonElement>('[data-recruit]').forEach((b) => (b.onclick = () => (recruit(s, b.dataset.recruit!), render())));
    box.querySelectorAll<HTMLButtonElement>('[data-dismiss]').forEach((b) => (b.onclick = () => (dismiss(s, b.dataset.dismiss!), render())));
    box.querySelectorAll<HTMLButtonElement>('[data-route]').forEach((b) => {
      b.onclick = () => {
        const [mid, i] = b.dataset.route!.split(':');
        chooseRoute(s, mid!, Number(i));
        render();
      };
    });
    box.querySelectorAll<HTMLButtonElement>('[data-month]').forEach((b) => (b.onclick = () => (chooseMonth(s, Number(b.dataset.month)), render())));
    box.querySelectorAll<HTMLButtonElement>('[data-party]').forEach((b) => (b.onclick = () => (toggleParty(s, b.dataset.party!), render())));
    box.querySelectorAll<HTMLButtonElement>('[data-buy]').forEach((b) => {
      b.onclick = () => {
        const [k, d] = b.dataset.buy!.split(':') as [Item, string];
        const stepN = k === 'food' ? 10 : 1;
        buy[k] = Math.max(0, buy[k] + (d === '+' ? stepN : -stepN));
        render();
      };
    });
    const auto = box.querySelector<HTMLButtonElement>('#btn-auto');
    if (auto) auto.onclick = () => ((buy = suggestBuy(s)), render());
    const start = box.querySelector<HTMLButtonElement>('#btn-start');
    if (start) start.onclick = () => (startSeason(s, buy), render());
    $('sheet').hidden = false;
    return;
  }
  if (s.phase === 'over' && s.result) {
    const r = s.result;
    if (tutorial) {
      tutorial = false;
      saveJson('climb:taught', true);
    }
    const canNext = s.year < s.rules.maxYears;
    box.innerHTML =
      `<h2>${s.year}年目 ${s.mountain.name} ${r.summited ? '登頂!' : '登頂ならず'}</h2><ul class="res">` +
      `<li>BCに戻った隊員 ${r.back}人</li>` +
      r.lost.map((x) => `<li style="color:#b3261e">${x.name}: ${x.why}</li>`).join('') +
      `<li>残した物資 ${r.left}個 → 罰金 ${r.fine}</li>` +
      `<li>手持ち(翌年へ繰越し) ${s.money}</li></ul>` +
      `<p class="note">隊員の能力とLVは次の年へ持ち越す</p>` +
      (canNext ? `<button class="primary" id="btn-next">${s.year + 1}年目の計画へ</button>` : `<p>${s.rules.maxYears}年の遠征が終わった</p>`) +
      ' <button class="primary" id="btn-new" style="background:#52606d">はじめから</button>';
    const nx = box.querySelector<HTMLButtonElement>('#btn-next');
    if (nx)
      nx.onclick = () => {
        nextYear(s);
        step = 0;
        buy = suggestBuy(s);
        render();
      };
    $('btn-new').onclick = () => {
      s = createClimb(1 + Math.floor(Math.random() * 99999));
      step = 0;
      buy = suggestBuy(s);
      render();
    };
    $('sheet').hidden = false;
    return;
  }
  $('sheet').hidden = true;
}

$('btn-day').onclick = () => stepDays(1);
$('btn-5').onclick = () => stepDays(5);
new ResizeObserver(() => resize()).observe($('map-wrap'));
render();
