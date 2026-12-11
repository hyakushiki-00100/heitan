/**
 * 登山遠征(D 登山)の試作の画面。
 * 上: 日数と天気予報。左: 山の断面(道の進み具合・キャンプの物資・隊員の居場所)。右: 隊員ごとの指示
 */
import {
  CLIMB_RULES,
  ORDER_NAME,
  WEATHER_NAME,
  advanceDay,
  attackChance,
  attackRisk,
  createClimb,
  nextYear,
  planCost,
  setOrder,
  startSeason,
  topCamp,
  type ClimbState,
  type Member,
  type Order,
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
let planFood = 200;
let planGear = 50;
let tutorial = !loadJson<boolean>('climb:taught', false, (v): v is boolean => typeof v === 'boolean');
let lastDid: Record<string, string> = {};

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
  const n = s.mountain.nodes.length - 1;
  const alt = s.mountain.nodes.map((x) => x.alt);
  const lo = alt[0]! - 300;
  const hi = alt[n]! + 200;
  return { x: 40 + (i / n) * (w - 80), y: h - 30 - ((alt[i]! - lo) / (hi - lo)) * (h - 60) };
}
function draw(): void {
  const r = canvas.getBoundingClientRect();
  const w = r.width;
  const h = r.height;
  if (w < 2) return;
  // 空と山肌
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#cfe0ef');
  g.addColorStop(1, '#f2f5f8');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const n = s.mountain.nodes.length;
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
  // 道: 工作済み(実線)・工作中(途中まで)・偵察済み(濃い点線)・未偵察(薄い点線)
  s.mountain.segments.forEach((seg, i) => {
    const a = pts[i]!;
    const b = pts[i + 1]!;
    const st = s.seg[i]!;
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
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const label = st.state === 'unknown' ? `${seg.name}(未偵察)` : st.state === 'fixed' || seg.length === 0 ? seg.name : `${seg.name} ${Math.floor((st.progress / seg.length) * 100)}%`;
    // 低い地図では、区間の名前を省いて進み具合だけ出す(拠点の文字と重なるため)
    const small = h < 260;
    const pct = st.state === 'scouted' && seg.length > 0 ? `${Math.floor((st.progress / seg.length) * 100)}%` : '';
    ctx.font = `${small ? 11 : 12}px sans-serif`;
    ctx.fillStyle = '#52606d';
    const text = small ? pct : label;
    if (text) ctx.fillText(text, mx + 16, my + 14);
  });
  // 拠点: キャンプ(テント)・物資・高さ
  pts.forEach((p, i) => {
    const node = s.mountain.nodes[i]!;
    const last = i === n - 1;
    if (last) {
      ctx.fillStyle = s.summited ? '#b3261e' : '#52606d';
      ctx.fillRect(p.x - 1, p.y - 26, 2, 24);
      ctx.beginPath();
      ctx.moveTo(p.x + 1, p.y - 26);
      ctx.lineTo(p.x + 16, p.y - 21);
      ctx.lineTo(p.x + 1, p.y - 16);
      ctx.fill();
    } else {
      ctx.fillStyle = s.camp[i] ? '#f2a43a' : 'rgba(255,255,255,0.6)';
      ctx.strokeStyle = '#1f2933';
      ctx.lineWidth = 1.5;
      ctx.setLineDash(s.camp[i] ? [] : [3, 3]);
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
    if (h >= 260) {
      ctx.font = '11px sans-serif';
      ctx.fillStyle = '#52606d';
      ctx.fillText(`${node.alt}m`, p.x, p.y + 25);
    }
    if (!last && (s.camp[i] || i === 0)) {
      const st = s.stock[i]!;
      ctx.font = 'bold 12px sans-serif';
      ctx.fillStyle = st.food < 3 && i > 0 ? '#b3261e' : '#2f6b3a';
      ctx.fillText(`食${st.food} 材${st.gear}`, p.x, p.y - 26);
    }
  });
  // 隊員: 拠点の上に名前の頭文字を並べる(疲れで色を変える)
  const at: Record<number, Member[]> = {};
  for (const m of s.members) if (!m.gone && s.phase !== 'plan') (at[m.at] ??= []).push(m);
  for (const [i, ms] of Object.entries(at)) {
    const p = pts[Number(i)]!;
    ms.forEach((m, k) => {
      const x = p.x - (ms.length - 1) * 9 + k * 18;
      const y = p.y - 46;
      ctx.fillStyle = m.fatigue >= 75 ? '#b3261e' : m.fatigue >= 40 ? '#d08a1a' : '#1f4e79';
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(m.name[0]!, x, y + 0.5);
    });
  }
}

// ---- 右: 隊員 ----
const ORDERS: Order[] = ['scout', 'work', 'camp', 'carry', 'rest', 'down', 'attack'];
const bar = (v: number, max: number, cls = '') => `<div class="bar ${cls}"><div style="width:${Math.max(0, Math.min(100, (v / max) * 100))}%"></div></div>`;

function memberHtml(m: Member): string {
  if (m.gone) return `<div class="m gone"><h3>${m.name}<small>LV${m.lv}</small></h3><div class="where">${m.gone}</div></div>`;
  const node = s.mountain.nodes[m.at]!.name;
  const acc = s.mountain.nodes[m.acclim]!.name;
  const last = s.mountain.nodes.length - 1;
  const btns = ORDERS.map((o) => {
    let label = ORDER_NAME[o];
    let cls = m.order === o ? 'on' : '';
    if (o === 'attack') {
      const ready = s.camp[last - 1] && m.at === last - 1;
      if (ready) {
        label += ` ${Math.round(attackChance(s, m) * 100)}%・危${Math.round(attackRisk(s, m) * 100)}%`;
        if (attackRisk(s, m) >= 0.2) cls += ' risk';
      }
    }
    if (o === 'carry') label += `→${s.mountain.nodes[Math.max(1, Math.min(m.carryTo, Math.max(1, topCamp(s))))]!.name}`;
    return `<button type="button" class="${cls}" data-m="${m.id}" data-o="${o}">${label}</button>`;
  }).join('');
  return (
    `<div class="m"><h3>${m.name}<small>LV${m.lv}</small></h3>` +
    `<div class="where">${node}・順応${acc}${m.load.food + m.load.gear ? `・荷 食${m.load.food} 材${m.load.gear}` : ''}</div>` +
    `<div class="bars"><span>体力</span>${bar(m.stamina, 100)}<span>技術</span>${bar(m.skill, 100)}<span>運搬</span>${bar(m.carry, 15)}<span>疲れ</span>${bar(m.fatigue, 100, 'f')}</div>` +
    `<div class="ords">${btns}</div>` +
    (lastDid[m.id] ? `<div class="did">${lastDid[m.id]}</div>` : '') +
    '</div>'
  );
}

function teach(): string {
  if (!tutorial || s.phase !== 'climb') return '';
  const anyOrder = s.members.some((m) => m.order !== 'rest');
  if (!anyOrder) return '隊員ごとに指示を選んで「1日進む」。まず誰かに「偵察」、誰かに「工作」';
  if (s.day < 6 && s.seg[0]!.state !== 'fixed') return '工作が終わると道が実線になる。次は「設営」でC1を作る';
  if (topCamp(s) >= 1 && s.stock[1]!.food < 3) return 'キャンプの食料が少ない。「荷上げ」で下から運ぶ';
  if (s.members.some((m) => m.fatigue >= 75 && !m.gone)) return '赤い隊員は疲れている。「休む」か「下山」';
  return '';
}

function render(): void {
  $('title').textContent = `${s.mountain.name} ・ ${s.year}年目`;
  const left = s.rules.seasonDays - s.day;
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
  $('members').innerHTML = s.members.map(memberHtml).join('');
  document.querySelectorAll<HTMLButtonElement>('[data-o]').forEach((b) => {
    b.onclick = () => {
      const m = s.members.find((x) => x.id === b.dataset.m)!;
      const o = b.dataset.o as Order;
      // 荷上げを続けて押すと、運ぶ先を一つずつ上へ(一番上のキャンプまで。越えたらC1へ)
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

function step(days: number): void {
  for (let d = 0; d < days && s.phase === 'climb'; d++) {
    const before = new Map(s.members.map((m) => [m.id, { at: m.at, f: m.fatigue }]));
    const logLen = s.log.length;
    advanceDay(s);
    lastDid = {};
    for (const m of s.members) {
      const b = before.get(m.id)!;
      lastDid[m.id] = m.gone ? '' : m.at !== b.at ? (m.at > b.at ? '登った' : '下った') : '';
    }
    // 5日進むときも、事故・登頂・遭難が起きたら止める
    if (s.log.slice(logLen).some((l) => /隊を去った|頂上|高度障害/.test(l.text))) break;
  }
  render();
}

// ---- 計画・シーズンの終わり ----
function renderSheet(): void {
  const box = $('sheet-box');
  if (s.phase === 'plan') {
    const cost = planCost(s, planFood, planGear);
    const roster = s.members.map((m) => `<div>${m.name} LV${m.lv}<br><span class="note">体${m.stamina} 技${m.skill} 運${m.carry}</span></div>`).join('');
    box.innerHTML =
      `<h2>${s.year}年目の計画</h2>` +
      `<div class="roster">${roster}</div>` +
      `<div class="row"><span class="lbl">食料</span><button data-p="f-">−</button><b>${planFood}</b><button data-p="f+">+</button><span class="note">1人1日1つ</span></div>` +
      `<div class="row"><span class="lbl">資材</span><button data-p="g-">−</button><b>${planGear}</b><button data-p="g+">+</button><span class="note">工作1日1つ・設営3つ</span></div>` +
      `<p>資金 ${cost} / ${s.rules.budget}${cost > s.rules.budget ? ' <b style="color:#b3261e">足りない</b>' : ''}</p>` +
      `<p class="note">シーズンは${s.rules.seasonDays}日。BCより上に残した物資は1つ${s.rules.finePerItem}の罰金。シーズン終わりにBCにいない隊員は遭難扱いで隊を去る</p>` +
      `<button class="primary" id="btn-start" ${cost > s.rules.budget ? 'disabled' : ''}>出発</button>`;
    box.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => {
      b.onclick = () => {
        const k = b.dataset.p!;
        if (k === 'f-') planFood = Math.max(0, planFood - 10);
        if (k === 'f+') planFood += 10;
        if (k === 'g-') planGear = Math.max(0, planGear - 5);
        if (k === 'g+') planGear += 5;
        render();
      };
    });
    $('btn-start').onclick = () => {
      startSeason(s, planFood, planGear);
      render();
    };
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
      `<h2>${s.year}年目 ${r.summited ? '登頂!' : '登頂ならず'}</h2><ul class="res">` +
      `<li>BCに戻った隊員 ${r.back}人</li>` +
      r.lost.map((x) => `<li style="color:#b3261e">${x.name}: ${x.why}</li>`).join('') +
      `<li>残した物資 食${r.leftFood}・材${r.leftGear} → 罰金 ${r.fine}</li>` +
      `<li>得点 ${r.score}</li></ul>` +
      `<p class="note">隊員の経験は次の年へ持ち越す。去った隊員の代わりに新人(LV1)が入る</p>` +
      (canNext ? `<button class="primary" id="btn-next">${s.year + 1}年目へ</button>` : `<p>${s.rules.maxYears}年の遠征が終わった</p>`) +
      ' <button class="primary" id="btn-new" style="background:#52606d">はじめから</button>';
    if (canNext)
      $('btn-next').onclick = () => {
        nextYear(s);
        lastDid = {};
        render();
      };
    $('btn-new').onclick = () => {
      s = createClimb(1 + Math.floor(Math.random() * 99999));
      lastDid = {};
      render();
    };
    $('sheet').hidden = false;
    return;
  }
  $('sheet').hidden = true;
}

$('btn-day').onclick = () => step(1);
$('btn-5').onclick = () => step(5);
new ResizeObserver(() => resize()).observe($('map-wrap'));
void CLIMB_RULES;
render();
