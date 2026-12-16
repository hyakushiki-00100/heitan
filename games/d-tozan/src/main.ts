/**
 * D 登山 v3a の画面: 俯瞰の地図・隊ごとの命令・積み替え・時間の進行/停止・計画と結果。
 * 設計: docs/d-v3-design.md
 */
import {
  EDGE_KIT,
  EDGE_NAME,
  X_ITEMS,
  X_BUY_ITEMS,
  X_MONTHS,
  X_MONTH_NOTE,
  TENT_CAP,
  KIT_M,
  MEALS_PER_PACK,
  budgetX,
  darkAt,
  leadCap,
  teamLeadCap,
  setMonthX,
  X_ITEM_KG,
  X_ITEM_NAME,
  X_ITEM_PRICE,
  X_STAT_NAME,
  X_WEATHER_NAME,
  clock,
  confirmEdge,
  createExpedition,
  dayOf,
  edge,
  edgeKitNeed,
  edgesOf,
  finishX,
  garbageKg,
  answerDusk,
  answerScout,
  answerFood,
  X_SCOUT_REPLY,
  type XScoutReply,
  xTied,
  X_DUSK_NAME,
  type XDuskChoice,
  sponsorCutX,
  moveMember,
  newTeam,
  node,
  orderAttack,
  orderCollect,
  orderCarry,
  teamSpeed,
  teamWall,
  teamScout,
  X_CARRY_ITEMS,
  orderMove,
  orderPitch,
  orderScout,
  orderStop,
  orderStrike,
  orderWork,
  other,
  pathTo,
  planCostX,
  setHome,
  setLeader,
  startExpedition,
  stockKg,
  suggestBuyX,
  summitRouteReady,
  team,
  teamCap,
  teamKg,
  teamMembers,
  teamName,
  tempAt,
  tickX,
  transfer,
  weatherToday,
  weatherTomorrow,
  type XItem,
  type XNode,
  type XStat,
  type XState,
  type XStock,
  type XTeam,
} from '@hyoro/core';
import { loadJson, saveJson } from '@hyoro/platform';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const svg = document.getElementById('map') as unknown as SVGSVGElement;
const esc = (v: unknown) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const SAVE = 'climb3a2:save';
const yen = (n: number) => `${n.toLocaleString('ja-JP')}円`;

function pickSeed(): number {
  const q = Number(new URLSearchParams(location.search).get('seed'));
  return Number.isInteger(q) && q > 0 ? q : 1 + Math.floor(Math.random() * 99999);
}
const isState = (v: unknown): v is XState => typeof v === 'object' && v !== null && (v as XState).phase === 'run' && Array.isArray((v as XState).teams) && typeof (v as XState).rules?.fundPer === 'number';

let s: XState = createExpedition(pickSeed());
let buy: XStock = suggestBuyX(s);
let saved: XState | null = loadJson<XState | null>(SAVE, null, (v): v is XState | null => v === null || isState(v));
let sel: { kind: 'team' | 'node'; id: string } = { kind: 'team', id: 't1' };
let target: { kind: 'scout' | 'work' | 'move' | 'collect'; team: string } | null = null;
let running = false;
let speed = 1;
let lastLog = 0;
let hint = '';

// ---------------- 計画 ----------------
const STATS: XStat[] = ['climb', 'wall', 'scout', 'carry', 'lead'];
function showPlan(): void {
  const cost = planCostX(buy);
  const kg = Math.round(stockKg(buy));
  const bg = budgetX(s);
  const step = (k: XItem) => (k === 'pack' || k === 'rope' ? 5 : 1);
  $('sheet-box').innerHTML = `
    <h1>${esc(s.mountain.name)}(${node(s, 'S').alt}m)へ</h1>
    <p>隊員${s.members.length}人で、シーズン${s.mountain.days}日のうちに頂上を目指し、<b>全員と荷物をBCまで下ろして撤収</b>します(撤収は全隊がBCにいるときだけ)。山に残したテント・道具・物資はゴミになり、<b>来年の協賛金が減ります</b>(評価も下がる)。</p>
    <p class="k">進め方: 隊を分ける → 探査を始める地点を選んで探査させる(報告を見て、ルートを確定するか、同じ地点で別のルートを探すか、別の地点で探すかを決める) → 道を確定する → 道具で工作する → テントを張ってキャンプを作る → 荷を上げる → 頂上までルートが確定したらアタック。時間は「進める」で流れ、報告が来ると止まります。</p>
    ${saved ? `<p><button id="resume" class="primary" type="button">続きから(${dayOf(saved.min)}日目)</button></p>` : ''}
    <h3>時期</h3>
    <p><select id="month" aria-label="登る月">${X_MONTHS.map((m) => `<option value="${m}" ${m === s.month ? 'selected' : ''}>${m}月</option>`).join('')}</select> <span class="k">${esc(X_MONTH_NOTE[s.month] ?? '')}</span></p>
    <h3>隊員</h3>
    <div class="roster">${s.members.map((m) => `<div><b>${esc(m.name)}</b><br>${STATS.map((k) => `${X_STAT_NAME[k]}${m.stats[k]}`).join(' ')}</div>`).join('')}</div>
    <h3>予算</h3>
    <p class="k">収入: 隊員積立金 ${yen(bg.fund)} + 協賛金 ${yen(bg.sponsor)} / 支出: 登山料 ${yen(bg.fee)} + 渡航費 ${yen(bg.travel)} → 物資に使えるお金 <b>${yen(bg.total)}</b></p>
    <h3>買い物</h3>
    <div class="buy">${X_BUY_ITEMS.map((k) => `<span>${X_ITEM_NAME[k]}<span class="k"> ${X_ITEM_KG[k]}kg・${yen(X_ITEM_PRICE[k])}${k === 'pack' ? `・${MEALS_PER_PACK}食分` : k === 'rope' || k === 'wall' ? `・${KIT_M}m分` : ''}</span></span><button class="small" data-b="${k}" data-d="-${step(k)}" type="button">−</button><span class="n">${buy[k]}</span><button class="small" data-b="${k}" data-d="${step(k)}" type="button">+</button>`).join('')}</div>
    <p>合計 <b class="${cost > s.money ? 'warn' : ''}">${yen(cost)}</b> / ${yen(s.money)}・重さ ${kg}kg <button id="sug" class="small quiet" type="button">自動設定</button></p>
    <p class="k">食事は1日2回(5時台と18時台)。携帯食料を持っている隊だけが、その場で食べます。テントのあるキャンプで待機中の隊は、キャンプの携帯食料を、なければキャンプの食料パックを開けて食べます。食料パック1つは${MEALS_PER_PACK}食分。外にいる隊は、携帯食料が切れて腹が減ると連絡してくるので「食料パックから食べてくれ」と答えると、止まってパックを開けて食べます。テントは1張${TENT_CAP}人。工作は、岩壁・雪壁などの壁は登壁セット、それ以外は登攀セットを使い、1セットで${KIT_M}m進みます。整地セット・酸素ボンベは、この試作ではまだ使えません(運ぶだけ)。</p>
    <p><button id="go" class="primary" type="button" ${cost > s.money ? 'disabled' : ''}>BCへ出発</button></p>`;
  $('sheet').hidden = false;
  document.querySelectorAll<HTMLButtonElement>('[data-b]').forEach((b) =>
    b.addEventListener('click', () => {
      const k = b.dataset.b as XItem;
      buy[k] = Math.max(0, buy[k] + Number(b.dataset.d));
      showPlan();
    }),
  );
  $('sug').addEventListener('click', () => {
    buy = suggestBuyX(s);
    showPlan();
  });
  $<HTMLSelectElement>('month').addEventListener('change', (ev) => {
    setMonthX(s, Number((ev.target as HTMLSelectElement).value));
    showPlan();
  });
  $('go').addEventListener('click', () => {
    const r = startExpedition(s, buy);
    if (!r.ok) return alertHint(r.error!);
    $('sheet').hidden = true;
    sel = { kind: 'team', id: 't1' };
    render();
  });
  document.getElementById('resume')?.addEventListener('click', () => {
    s = saved!;
    saved = null;
    lastLog = s.log.length;
    $('sheet').hidden = true;
    sel = { kind: 'team', id: s.teams[0]!.id };
    render();
  });
}

// ---------------- 結果 ----------------
function showResult(): void {
  const r = s.result!;
  saveJson(SAVE, null);
  $('sheet-box').innerHTML = `
    <h1>${r.summit ? '登頂成功' : '登頂ならず'}</h1>
    <p class="big">${r.days}日・ゴミ ${r.garbageKg}kg</p>
    <p>${r.summit ? `頂上に立った隊員: ${esc(r.summiters.join('・'))}` : '頂上には届かなかった。'}${r.gone.length ? `<br><span class="warn">BCに戻れず隊を去った隊員: ${esc(r.gone.join('・'))}</span>` : ''}</p>
    <p>来年の協賛金: <b class="${r.sponsorCut ? 'warn' : ''}">${yen(r.sponsorNext)}</b> / ${yen(s.rules.sponsor)}${r.sponsorCut ? `(ゴミで −${yen(r.sponsorCut)})` : '(山をきれいに残した)'}</p>
    <h3>評価に入る項目</h3>
    <ul class="journal"><li><b>ゴミ</b>${r.garbageKg}kg</li><li><b>余剰</b>持ち帰った使い残し ${r.surplusKg}kg(お金は取られないが、買いすぎは評価が下がる)</li></ul>
    <h3>作戦日誌</h3>
    <ul class="journal">${r.journal.map((j) => `<li><b>${j.day}日目</b>${esc(j.text)}</li>`).join('')}</ul>
    <p class="k">v3a の試作です(手本の仕様に合わせて作り直し中: 段階1)。同じ2地点の間の別ルート・地形16種、能力8種と体力・持久力、評価(ランク)・隊員の成長・年の持ち越し・事故は、これから入れます。</p>
    <p><button id="again" class="primary" type="button">新しい遠征</button></p>`;
  $('sheet').hidden = false;
  $('again').addEventListener('click', () => {
    s = createExpedition(pickSeed());
    buy = suggestBuyX(s);
    lastLog = 0;
    showPlan();
  });
}

// ---------------- 時間 ----------------
function setRunning(v: boolean): void {
  running = v;
  $('btn-run').textContent = running ? '⏸ 止める' : '▶ 進める';
  $('btn-run').classList.toggle('on', running);
  if (!running && s.phase === 'run') saveJson(SAVE, s);
}
function step(): void {
  if (!running || s.phase !== 'run') return;
  // 暗くなってから朝5時までは、強行している隊がいなければ一気に飛ばす(手本で早送りだったかは未確認)
  let n = speed;
  const hm = s.min % 1440;
  if ((hm >= darkAt(s) + 60 || hm < 5 * 60) && !s.teams.some((t) => t.night === 'push')) n = 200;
  for (let i = 0; i < n; i++) {
    tickX(s);
    const stop = s.log.slice(lastLog).some((l) => l.stop);
    if (s.phase !== 'run') break;
    if (stop) {
      setRunning(false);
      if (pendingAsks()) showDusk();
      break;
    }
    const h = s.min % 1440;
    if (n === 200 && h === 5 * 60) break;
  }
  if ((s.phase as XState['phase']) === 'done') {
    setRunning(false);
    render();
    showResult();
    return;
  }
  render();
}
setInterval(step, 180);

// ---------------- 隊からの問いかけ(夕方・探査の報告・空腹) ----------------
const pendingAsks = (): number => (s.asks?.length ?? 0) + (s.scoutAsks?.length ?? 0) + (s.foodAsks?.length ?? 0);
const DUSK_HELP: Record<XDuskChoice, string> = {
  retreat: '今の行動をやめて帰還先へ戻る。暗くなるまでに着かなければ、道の途中でビバーク',
  push: '今の行動を続ける。暗くなっても進むが、遅く、ひどく疲れる',
};
const SCOUT_HELP: Record<XScoutReply, string> = {
  ahead: '見つけたルートの先の地点まで行き、そこから探査する',
  again: '同じ地点で、別のルートを探す',
  home: '探査をやめて帰還先へ戻る',
};
function teamLine(t: XTeam): string {
  const low = Math.min(...teamMembers(s, t).map((m) => Math.round(m.hp)));
  const hungry = Math.min(...teamMembers(s, t).map((m) => Math.round(m.full)));
  return `<span class="k">${esc(where(t))}・いちばん疲れた人の体力 ${low}・満腹度 ${hungry}・携帯食料 ${t.load.meal}個・食料パック ${t.load.pack}個</span>`;
}
/** 隊の問いかけへの返事のボタン(シートと隊の欄で共用) */
function askButtons(t: XTeam): string {
  let h = '';
  if ((s.asks ?? []).includes(t.id))
    h += `<p>「今日はもう遅いので、引き上げたい」<br>${(['retreat', 'push'] as XDuskChoice[]).map((c) => `<button class="small" data-dusk="${t.id}:${c}" type="button" title="${DUSK_HELP[c]}">${X_DUSK_NAME[c]}</button>`).join(' ')}</p>`;
  const sa = (s.scoutAsks ?? []).find((x) => x.team === t.id);
  if (sa) {
    const rs: XScoutReply[] = sa.found ? ['ahead', 'again', 'home'] : ['again', 'home'];
    const e = sa.found ? edge(s, sa.found) : null;
    const txt = e && t.at ? `${node(s, other(e, t.at)).name}へのルートを見つけた(確定は地点の欄から)` : 'ルートを見つけられなかった';
    h += `<p>探査の報告: ${txt}<br>${rs.map((r) => `<button class="small" data-scout="${t.id}:${r}" type="button" title="${SCOUT_HELP[r]}">${X_SCOUT_REPLY[r]}</button>`).join(' ')}</p>`;
  }
  if ((s.foodAsks ?? []).includes(t.id)) {
    const packs = t.load.pack + (t.at ? s.nodes[t.at]!.stock.pack : 0);
    h += `<p>「携帯食料が切れて、腹が減って力が出ない」<br><button class="small" data-food="${t.id}:1" type="button" ${packs ? '' : 'disabled'}>食料パックから食べてくれ</button> <button class="small" data-food="${t.id}:0" type="button">そのまま続けてくれ</button></p>`;
  }
  return h;
}
function answerButton(b: HTMLElement): boolean {
  if (b.dataset.dusk) {
    const [id, c] = b.dataset.dusk.split(':') as [string, XDuskChoice];
    answerDusk(s, id, c);
  } else if (b.dataset.scout) {
    const [id, r] = b.dataset.scout.split(':') as [string, XScoutReply];
    const res = answerScout(s, id, r);
    if (!res.ok) alertHint(res.error!);
  } else if (b.dataset.food) {
    const [id, v] = b.dataset.food.split(':') as [string, string];
    const res = answerFood(s, id, v === '1');
    if (!res.ok) alertHint(res.error!);
  } else return false;
  return true;
}
function showDusk(): void {
  const ids = s.teams.filter((t) => askButtons(t)).map((t) => t.id);
  if (!ids.length) {
    $('sheet').hidden = true;
    render();
    return;
  }
  $('sheet-box').innerHTML = `<h1>隊からの連絡</h1>
    <p class="k">答えないと、隊は今の行動を続けるか、その場で待ちます(夕方の連絡に答えないと、暗くなった(${clock(darkAt(s))})ところでビバーク)。</p>
    ${ids
      .map((id) => {
        const t = team(s, id)!;
        return `<h3>${esc(teamName(t))} ${teamLine(t)}</h3>${askButtons(t)}`;
      })
      .join('')}
    <p><button id="dusk-later" class="small quiet" type="button">あとで答える</button></p>`;
  $('sheet').hidden = false;
  for (const b of $('sheet-box').querySelectorAll<HTMLButtonElement>('[data-dusk],[data-scout],[data-food]'))
    b.addEventListener('click', () => {
      answerButton(b);
      showDusk();
    });
  $('dusk-later').addEventListener('click', () => {
    $('sheet').hidden = true;
    render();
  });
}

// ---------------- 運搬(どこから・どこへ・何をいくつ積むか) ----------------
function showCarry(tid: string, from: string, to: string, items: Partial<Record<XItem, number>>): void {
  const t = team(s, tid)!;
  const reach = (a: string, b: string) => a === b || !!pathTo(s, t, a, b);
  const places = s.mountain.nodes.filter((n) => s.nodes[n.id]!.seen && !n.summit && reach(t.at!, n.id));
  const nm = (id: string) => (node(s, id).base ? 'BC' : node(s, id).name);
  const st = s.nodes[from]!.stock;
  const kg = Math.round(teamKg(t) + X_CARRY_ITEMS.reduce((a, k) => a + (items[k] ?? 0) * X_ITEM_KG[k], 0));
  const cap = teamCap(s, t);
  const opt = (sel: string, skip: string) => places.filter((n) => n.id !== skip).map((n) => `<option value="${n.id}" ${n.id === sel ? 'selected' : ''}>${esc(nm(n.id))}</option>`).join('');
  $('sheet-box').innerHTML = `<h1>運搬(${esc(teamName(t))})</h1>
    <p class="k">積む地点へ行って荷を積み、行き先まで運んで止まります。荷を置く数は、着いてから積み替えで決めます。携帯食料は運搬では運べません。</p>
    <p>積む地点 <select id="c-from" aria-label="積む地点">${opt(from, '')}</select> → 行き先 <select id="c-to" aria-label="行き先"><option value="">選ぶ</option>${opt(to, from)}</select></p>
    <table class="xfer"><tr><th>物</th><th>${esc(nm(from))}にある</th><th></th><th>積む</th></tr>
    ${X_CARRY_ITEMS.map((k) => `<tr><td>${X_ITEM_NAME[k]}</td><td>${st[k]}</td><td>
      <button class="small" data-c="${k}" data-d="-5" type="button" ${(items[k] ?? 0) > 0 ? '' : 'disabled'}>−5</button>
      <button class="small" data-c="${k}" data-d="-1" type="button" ${(items[k] ?? 0) > 0 ? '' : 'disabled'}>−</button>
      <button class="small" data-c="${k}" data-d="1" type="button" ${(items[k] ?? 0) < st[k] ? '' : 'disabled'}>+</button>
      <button class="small" data-c="${k}" data-d="5" type="button" ${(items[k] ?? 0) < st[k] ? '' : 'disabled'}>+5</button></td><td>${items[k] ?? 0}</td></tr>`).join('')}</table>
    <p>荷の重さ(今持っている物を含む) <b class="${kg > cap ? 'warn' : ''}">${kg} / ${cap}kg</b></p>
    <p id="c-err" class="warn"></p>
    <p><button id="c-go" class="primary" type="button">運搬させる</button> <button id="c-no" class="small quiet" type="button">やめる</button></p>`;
  $('sheet').hidden = false;
  const box = $('sheet-box');
  (box.querySelector('#c-from') as HTMLSelectElement).addEventListener('change', (ev) => showCarry(tid, (ev.target as HTMLSelectElement).value, '', {}));
  (box.querySelector('#c-to') as HTMLSelectElement).addEventListener('change', (ev) => showCarry(tid, from, (ev.target as HTMLSelectElement).value, items));
  for (const b of box.querySelectorAll<HTMLButtonElement>('[data-c]'))
    b.addEventListener('click', () => {
      const k = b.dataset.c as XItem;
      const n = Math.max(0, Math.min(st[k], (items[k] ?? 0) + Number(b.dataset.d)));
      showCarry(tid, from, to, { ...items, [k]: n });
    });
  box.querySelector('#c-no')!.addEventListener('click', () => {
    $('sheet').hidden = true;
    render();
  });
  box.querySelector('#c-go')!.addEventListener('click', () => {
    if (!to) {
      box.querySelector('#c-err')!.textContent = '行き先を選ぶ';
      return;
    }
    const r = orderCarry(s, tid, from, to, items);
    if (!r.ok) {
      box.querySelector('#c-err')!.textContent = r.error!;
      return;
    }
    $('sheet').hidden = true;
    alertHint('');
    render();
  });
}

// ---------------- 地図 ----------------
const P = (n: XNode, W: number, H: number) => [16 + (W - 32) * n.x, 16 + (H - 32) * n.y] as const;
function contours(W: number, H: number): string {
  const sum = s.mountain.nodes.find((n) => n.summit)!;
  const [cx, cy] = [sum.x, sum.y];
  let g = '';
  const X = (x: number) => 16 + (W - 32) * x;
  const Y = (y: number) => 16 + (H - 32) * y;
  g += `<path d="M${X(0.05)} ${Y(1.02)} Q${X(0.18)} ${Y(0.8)} ${X(0.3)} ${Y(0.7)} Q${X(0.36)} ${Y(0.8)} ${X(0.46)} ${Y(1.02)}Z" fill="var(--ice)"/>`;
  for (let lv = 4500; lv <= 6750; lv += 250) {
    const r = (sum.alt - lv) / 3110;
    let d = '';
    for (let i = 0; i <= 72; i++) {
      const th = (i / 72) * Math.PI * 2;
      const rr = r * (1 + 0.13 * Math.sin(3 * th + 1) + 0.06 * Math.sin(5 * th + lv / 300));
      d += `${i ? 'L' : 'M'}${X(cx + rr * Math.cos(th) * 0.95).toFixed(1)} ${Y(cy + rr * Math.sin(th) * 1.05).toFixed(1)}`;
    }
    const bold = lv % 500 === 0;
    g += `<path d="${d}Z" fill="none" stroke="var(--rock)" stroke-width="${bold ? 1.5 : 0.7}" opacity="${bold ? 0.9 : 0.55}"/>`;
    if (bold) {
      const lx = X(cx + r * 0.95 * Math.cos(2.4));
      const ly = Y(cy + r * 1.05 * Math.sin(2.4));
      if (lx > 30 && ly > 20 && ly < H - 10) g += `<text x="${lx}" y="${ly}" text-anchor="middle" style="fill:var(--sub);font-size:11px">${lv}</text>`;
    }
  }
  return g;
}

function validTargets(): Set<string> {
  const out = new Set<string>();
  if (!target) return out;
  const t = team(s, target.team);
  if (!t) return out;
  const at = t.at;
  if (target.kind === 'scout') {
    // 探査を始める地点: 見つけていて、今いる所から行ける地点
    if (!at) return out;
    for (const n of s.mountain.nodes) if (s.nodes[n.id]!.seen && !n.summit && (n.id === at || pathTo(s, t, at, n.id))) out.add(n.id);
    return out;
  }
  if (target.kind === 'move') {
    const from = at ?? t.pos!.to;
    for (const n of s.mountain.nodes) if (s.nodes[n.id]!.seen && n.id !== at && (n.id === from || pathTo(s, t, from, n.id))) out.add(n.id);
    return out;
  }
  if (!at) {
    if (target.kind === 'work' && t.pos) out.add(edge(s, t.pos.edge).b);
    return out;
  }
  for (const e of edgesOf(s, at)) {
    const es = s.edges[e.id]!;
    const nx = other(e, at);
    if (target.kind === 'work' && es.know === 'confirmed' && e.a === at && es.prog < 1) out.add(nx);
    if (target.kind === 'collect' && es.kits > 0) out.add(nx);
  }
  return out;
}

function drawMap(): void {
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  if (!W || !H) return;
  let g = contours(W, H);
  const ok = validTargets();
  // 道
  for (const e of s.mountain.edges) {
    const es = s.edges[e.id]!;
    const A = node(s, e.a);
    const B = node(s, e.b);
    const na = s.nodes[e.a]!;
    const nb = s.nodes[e.b]!;
    if (es.know === 'unknown') continue;
    if (!na.seen || !nb.seen) continue;
    const [x1, y1] = P(A, W, H);
    const [x2, y2] = P(B, W, H);
    if (es.dead) {
      g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--grey)" stroke-width="2" stroke-dasharray="7 5"/>`;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      g += `<path d="M${mx - 6} ${my - 6} l12 12 m0 -12 l-12 12" stroke="var(--red)" stroke-width="2.5"/>`;
    } else if (es.know === 'scouted') g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--blue)" stroke-width="2.5" stroke-dasharray="7 5"/>`;
    else {
      g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="var(--ink)" stroke-width="2.5"/>`;
      if (es.prog > 0) g += `<line x1="${x1}" y1="${y1}" x2="${x1 + (x2 - x1) * es.prog}" y2="${y1 + (y2 - y1) * es.prog}" stroke="var(--red)" stroke-width="5" stroke-linecap="round"/>`;
    }
  }
  // 地点
  for (const n of s.mountain.nodes) {
    const ns = s.nodes[n.id]!;
    if (!ns.seen) continue;
    const [x, y] = P(n, W, H);
    const on = sel.kind === 'node' && sel.id === n.id;
    if (ok.has(n.id)) g += `<circle cx="${x}" cy="${y}" r="15" fill="none" stroke="var(--red)" stroke-width="3" stroke-dasharray="4 3"/>`;
    if (ns.tents > 0 || n.base) g += `<path d="M${x - 11} ${y + 1} L${x} ${y - 16} L${x + 11} ${y + 1}Z" fill="${on ? 'var(--red)' : 'var(--tent)'}" stroke="var(--ink)" stroke-width="1.5"/>`;
    else g += `<circle cx="${x}" cy="${y}" r="${on ? 7 : 5}" fill="${on ? 'var(--red)' : ns.visited ? 'var(--bg)' : 'var(--line)'}" stroke="var(--ink)" stroke-width="2"/>`;
    const stockN = X_ITEMS.reduce((a, k) => a + ns.stock[k], 0);
    if (stockN > 0 && !n.base) g += `<rect x="${x + 6}" y="${y + 3}" width="9" height="9" fill="var(--blue)" stroke="var(--bg)"/>`;
    const label = n.summit ? `頂上 ${n.alt}m` : ns.visited ? `${n.base ? 'BC' : n.name}${ns.tents ? ` ⛺${ns.tents}` : ''} ${n.alt}m` : '?';
    g += `<text x="${n.base ? x - 24 : x + 14}" y="${n.base ? y + 26 : y - 6}" style="${n.base || n.summit || ns.tents ? 'font-weight:700' : 'fill:var(--sub)'}">${esc(label)}</text>`;
    g += `<circle class="hit" data-n="${n.id}" cx="${x}" cy="${y}" r="18" fill="transparent"/>`;
  }
  // 隊
  const atCount: Record<string, number> = {};
  for (const t of s.teams) {
    let x: number;
    let y: number;
    if (t.at) {
      [x, y] = P(node(s, t.at), W, H);
      const k = (atCount[t.at] = (atCount[t.at] ?? 0) + 1) - 1;
      // 竿の根元を地点に立てる。同じ地点に何隊もいれば左へずらす
      x -= k * 26;
    } else {
      const [x1, y1] = P(node(s, t.pos!.from), W, H);
      const [x2, y2] = P(node(s, t.pos!.to), W, H);
      x = x1 + (x2 - x1) * t.pos!.t;
      y = y1 + (y2 - y1) * t.pos!.t;
    }
    const on = sel.kind === 'team' && sel.id === t.id;
    g += `<g class="hit" data-t="${t.id}"><line x1="${x}" y1="${y}" x2="${x}" y2="${y - 28}" stroke="var(--ink)" stroke-width="2" pointer-events="none"/><path d="M${x} ${y - 28} h-22 l5 7 -5 7 h22z" fill="${on ? 'var(--red)' : 'var(--ink)'}"/><text x="${x - 13}" y="${y - 17}" style="fill:var(--bg);stroke:none;font-weight:700;font-size:11px">${t.n}</text>${t.night === 'halt' ? `<text x="${x + 4}" y="${y - 20}" style="font-size:11px">⛺</text>` : t.night === 'push' ? `<text x="${x + 4}" y="${y - 20}" style="font-size:11px">🔦</text>` : ''}<circle cx="${x - 11}" cy="${y - 22}" r="11" fill="transparent"/></g>`;
  }
  g += `<g transform="translate(${W - 30} 30)"><path d="M0 -14 L6 6 L0 2 L-6 6Z" fill="var(--ink)"/><text x="0" y="22" text-anchor="middle" style="font-weight:700">N</text></g>`;
  svg.innerHTML = g;
}

svg.addEventListener('click', (ev) => {
  const el = (ev.target as Element).closest('[data-n],[data-t]');
  if (!el) return;
  const nid = el.getAttribute('data-n');
  const tid = el.getAttribute('data-t');
  if (target && nid) {
    const ok = validTargets();
    if (ok.has(nid)) issueTarget(nid);
    else alertHint('その地点は選べない。赤い丸の地点を選ぶ');
    return;
  }
  if (tid) sel = { kind: 'team', id: tid };
  else if (nid) sel = { kind: 'node', id: nid };
  target = null;
  render();
});

function issueTarget(nid: string): void {
  const tg = target!;
  const r = tg.kind === 'scout' ? orderScout(s, tg.team, nid) : tg.kind === 'work' ? orderWork(s, tg.team, nid) : tg.kind === 'collect' ? orderCollect(s, tg.team, nid) : orderMove(s, tg.team, nid);
  target = null;
  if (!r.ok) alertHint(r.error!);
  else alertHint('');
  render();
}

function alertHint(t: string): void {
  hint = t;
  $('hint').textContent = t;
}

// ---------------- 横の欄 ----------------
const hpBar = (hp: number) => `<span class="bar"><i class="${hp < 25 ? 'low' : ''}" style="width:${Math.round(hp)}%"></i></span>`;
function teamChips(): string {
  return `<div class="teams">${s.teams.map((t) => `<button class="small ${sel.kind === 'team' && sel.id === t.id ? 'on' : ''}" data-selt="${t.id}" type="button">${teamName(t)}</button>`).join('')}</div>`;
}
function where(t: XTeam): string {
  if (t.at) return node(s, t.at).base ? 'BC' : node(s, t.at).name;
  return `${node(s, t.pos!.from).name}→${node(s, t.pos!.to).name}の途中`;
}

function teamPanel(t: XTeam): string {
  const tied = xTied(t);
  const idle = t.at !== null && t.order === null && !tied;
  const cap = teamCap(s, t);
  const kg = teamKg(t);
  const ms = teamMembers(s, t);
  const others = s.teams.filter((o) => o !== t && o.at && o.at === t.at && o.order === null && !xTied(o));
  const ns = t.at ? s.nodes[t.at]! : null;
  const btn = (id: string, label: string, on: boolean) => `<button class="small" data-o="${id}" type="button" ${on ? '' : 'disabled'}>${label}</button>`;
  return `
    <h2>${teamName(t)}<span class="k">(${ms.length}人 / 統率で${teamLeadCap(s, t)}人まで・帰還先 ${esc(node(s, t.home).base ? 'BC' : node(s, t.home).name)})</span></h2>
    <p class="k">${esc(where(t))}・<b>${esc(t.doing)}</b></p>
    ${ms
      .map(
        (m) => `<div class="mem"><span>${m.id === t.leader ? '★' : ''}</span><span>${esc(m.name)}${m.summit ? ' 🏔' : ''}</span>${hpBar(m.hp)}<span class="st">満腹${Math.round(m.full)} ${STATS.map((k) => `${X_STAT_NAME[k]}${m.stats[k]}`).join(' ')}</span></div>`,
      )
      .join('')}
    <h3>隊の能力</h3>
    <p class="k">速度 <b class="${teamSpeed(s, t) < 2000 ? 'warn' : ''}">${teamSpeed(s, t)}</b>・登壁 ${teamWall(s, t)}・探査 ${teamScout(s, t)}・運搬 ${cap}kg・総荷重量 ${kg}kg${teamSpeed(s, t) < 2000 ? '(速度が2000を切っている。荷が重い)' : ''}</p>
    <h3>荷物 <span class="kg ${kg > cap ? 'warn' : ''}">${kg} / ${cap}kg</span></h3>
    <p class="k">${X_ITEMS.filter((k) => t.load[k] > 0).map((k) => `${X_ITEM_NAME[k]}${t.load[k]}`).join('・') || 'なし'}</p>
    ${askButtons(t) ? `<div class="warn">${askButtons(t)}</div>` : ''}
    ${(t.eating ?? 0) > 0 ? `<p class="k">食事中(あと${(t.eating ?? 0) * 10}分)</p>` : ''}
    <h3>命令</h3>
    ${tied ? `<p class="k warn">テントの${t.order?.kind === 'pitch' ? '設営' : '撤去'}中で手が離せない(あと${t.busy * 10}分)</p>` : !idle && t.order ? `<p class="k">命令を実行中。別の命令は「止める」か「移動…」で</p>` : ''}
    <div class="orders">
      ${btn('scout', '探査…', idle)}
      ${btn('work', '工作…', idle || (t.pos !== null && t.order === null))}
      ${btn('move', '移動…', !tied)}
      ${btn('carry', '運搬…', idle)}
      ${btn('collect', '回収…', idle)}
      ${btn('pitch', 'テント設営', idle && t.load.tent > 0)}
      ${btn('strike', 'テント撤去', idle && (ns?.tents ?? 0) > 0)}
      ${btn('attack', 'アタック', idle && summitRouteReady(s))}
      ${btn('home', '帰還先にする', idle && t.at !== t.home && (!!ns && (ns.tents > 0 || node(s, t.at!).base === true)))}
      ${btn('stop', '止める', t.order !== null && !tied)}
    </div>
    ${
      idle && ns
        ? `<h3>積み替え(左: ${esc(node(s, t.at!).base ? 'BC' : node(s, t.at!).name)} / 右: ${teamName(t)})</h3>
      <table class="xfer"><tr><th>物</th><th>地点</th><th></th><th>隊</th></tr>
      ${X_ITEMS.map(
        (k) => `<tr><td>${X_ITEM_NAME[k]}</td><td>${ns.stock[k]}</td><td>
        <button class="small" data-x="${k}" data-d="-999" type="button" ${t.load[k] ? '' : 'disabled'}>◀全</button>
        <button class="small" data-x="${k}" data-d="-1" type="button" ${t.load[k] ? '' : 'disabled'}>◀</button>
        <button class="small" data-x="${k}" data-d="1" type="button" ${ns.stock[k] ? '' : 'disabled'}>▶</button>
        <button class="small" data-x="${k}" data-d="5" type="button" ${ns.stock[k] ? '' : 'disabled'}>▶5</button></td><td>${t.load[k]}</td></tr>`,
      ).join('')}</table>
      <h3>編成</h3>
      <p class="k">同じ地点で止まっている隊どうしで、隊員を移せます。人数はリーダー(★)の統率で決まる上限まで。</p>
      <table class="form">${ms
        .map((m) => {
          const tos = others.map((o) => {
            const full = o.members.length + 1 > teamLeadCap(s, o);
            return `<button class="small" data-fm="${m.id}" data-to="${o.id}" type="button" ${full ? 'disabled' : ''} title="${teamName(o)} ${o.members.length}/${teamLeadCap(s, o)}人">${teamName(o)}へ${full ? '(満員)' : ''}</button>`;
          });
          const leadOk = m.id !== t.leader && leadCap(m) >= ms.length;
          return `<tr><td>${m.id === t.leader ? '★' : ''}${esc(m.name)}<span class="k"> 統率${m.stats.lead}(${leadCap(m)}人)</span></td><td class="fb">
            <button class="small" data-lead="${m.id}" type="button" ${leadOk ? '' : 'disabled'}>リーダーに</button>
            <button class="small" data-fm="${m.id}" data-to="new" type="button" ${ms.length > 1 ? '' : 'disabled'}>新しい隊へ</button>
            ${tos.join(' ')}</td></tr>`;
        })
        .join('')}</table>`
        : ''
    }`;
}

function nodePanel(nid: string): string {
  const n = node(s, nid);
  const ns = s.nodes[nid]!;
  if (!ns.visited) return `<h2>${esc(n.name)}</h2><p class="k">探査で見つけたルートの先の地点(${n.alt}m)。まだ誰も行っていない。</p>`;
  const roads = edgesOf(s, nid).filter((e) => s.edges[e.id]!.know !== 'unknown');
  const alts = s.mountain.nodes.filter((m) => s.nodes[m.id]!.visited).sort((a, b) => a.alt - b.alt);
  const here = s.teams.filter((t) => t.at === nid);
  return `
    <h2>${esc(n.base ? 'ベースキャンプ' : n.name)}</h2>
    <p class="k">${esc(n.terr)}・${n.alt}m・気温 ${tempAt(s, n.alt)}℃・BCから+${n.alt - node(s, 'BC').alt}m</p>
    <div class="gauge" title="分かっている地点の高さ">${alts.map((m) => `<span class="${m.id === nid ? 'here' : ''}" style="height:${Math.round(((m.alt - 4000) / 3000) * 100)}%" title="${esc(m.name)} ${m.alt}m"></span>`).join('')}</div>
    <p>テント ${n.base ? `${ns.tents}張(${ns.tents * TENT_CAP}人まで泊まれる。撤去して持って行ける)` : `${ns.tents} / ${n.campMax}張${ns.tents ? `(${ns.tents * TENT_CAP}人まで泊まれる)` : n.campMax ? '(まだ張っていない。テントの外で寝ると疲れる)' : '(張れる場所がない)'}`}</p>
    <p class="k">置いてある物: ${X_ITEMS.filter((k) => ns.stock[k] > 0).map((k) => `${X_ITEM_NAME[k]}${ns.stock[k]}`).join('・') || 'なし'}</p>
    ${here.length ? `<p class="k">いる隊: ${here.map(teamName).join('・')}</p>` : ''}
    <h3>道</h3>
    <ul class="roads">${roads
      .map((e) => {
        const es = s.edges[e.id]!;
        const to = node(s, other(e, nid));
        const name = s.nodes[to.id]!.visited ? (to.base ? 'BC' : to.name) : '?';
        const st = es.know === 'unknown' ? '未探査' : es.dead ? '行き止まり' : es.know === 'scouted' ? `探査済み(${EDGE_NAME[e.kind]})` : `確定・工作${Math.round(es.prog * 100)}%(${EDGE_NAME[e.kind]}、${X_ITEM_NAME[EDGE_KIT[e.kind]]} ${es.kits}/${edgeKitNeed(s, e)})`;
        return `<li>${esc(name)}へ: ${st} ${es.know === 'scouted' && !es.dead ? `<button class="small" data-confirm="${e.id}" type="button">確定</button>` : ''}</li>`;
      })
      .join('')}</ul>`;
}

function renderSide(): void {
  const t = sel.kind === 'team' ? team(s, sel.id) : undefined;
  if (sel.kind === 'team' && !t) sel = { kind: 'team', id: s.teams[0]!.id };
  $('side').innerHTML = teamChips() + (sel.kind === 'team' ? teamPanel(team(s, sel.id)!) : nodePanel(sel.id));
}

$('side').addEventListener('click', (ev) => {
  const el = ev.target as HTMLElement;
  const b = el.closest('button');
  if (!b) return;
  if (b.dataset.selt) {
    sel = { kind: 'team', id: b.dataset.selt };
    target = null;
  } else if (b.dataset.confirm) {
    const r = confirmEdge(s, b.dataset.confirm);
    alertHint(r.ok ? 'ルートとして確定した。工作できるようになった' : r.error!);
  } else if (b.dataset.x) {
    const k = b.dataset.x as XItem;
    const t = team(s, sel.id)!;
    let d = Number(b.dataset.d);
    if (d === -999) d = -t.load[k];
    if (d > 0) {
      const fit = Math.floor((teamCap(s, t) - teamKg(t)) / X_ITEM_KG[k] + 1e-9);
      d = Math.min(d, s.nodes[t.at!]!.stock[k], fit);
      if (d <= 0) return alertHint('重すぎて持てない');
    }
    const r = transfer(s, t.id, k, d);
    if (!r.ok) alertHint(r.error!);
  } else if (answerButton(b)) {
  } else if (b.dataset.fm) {
    const t = team(s, sel.id)!;
    if (b.dataset.to === 'new') {
      const r = newTeam(s, t.id, [b.dataset.fm]);
      alertHint(r.ok ? `${teamName(r.team!)}を作った` : r.error!);
    } else {
      const r = moveMember(s, b.dataset.fm, b.dataset.to!);
      alertHint(r.ok ? '' : r.error!);
      if (r.ok && !s.teams.includes(t)) sel = { kind: 'team', id: b.dataset.to! };
    }
  } else if (b.dataset.lead) {
    const r = setLeader(s, sel.id, b.dataset.lead);
    alertHint(r.ok ? '' : r.error!);
  } else if (b.dataset.o) {
    order(b.dataset.o);
    return;
  }
  render();
});

function order(o: string): void {
  const t = team(s, sel.id)!;
  if (o === 'carry') {
    showCarry(t.id, t.at!, '', {});
    return;
  }
  let r: { ok: boolean; error?: string } = { ok: true };
  if (o === 'scout' || o === 'work' || o === 'move' || o === 'collect') {
    target = { kind: o, team: t.id };
    const ok = validTargets();
    if (!ok.size) {
      target = null;
      alertHint(o === 'scout' ? 'ここから探査できる道がない' : o === 'work' ? 'ここから工作できる道がない(探査して確定した道だけ。下から上へ)' : o === 'collect' ? 'ここに道具を取り付けた道がない' : '行ける地点がない');
    } else alertHint(o === 'scout' ? '地図で、探査を始める地点(赤い丸)を選ぶ。隊はそこへ行って探査し、見つけたルートを報告する' : '地図で行き先(赤い丸)を選ぶ');
    render();
    return;
  }
  if (o === 'pitch') r = orderPitch(s, t.id);
  else if (o === 'strike') r = orderStrike(s, t.id);
  else if (o === 'attack') r = orderAttack(s, t.id);
  else if (o === 'stop') orderStop(s, t.id);
  else if (o === 'home') setHome(s, t.id);
  alertHint(r.ok ? '' : r.error!);
  render();
}

// ---------------- 上の欄・記録 ----------------
function renderTop(): void {
  if (s.phase === 'plan') {
    $('clock').textContent = '';
    $('wx').textContent = '';
    return;
  }
  const left = s.mountain.days - dayOf(s.min) + 1;
  $('clock').textContent = `${dayOf(s.min)}日目 ${clock(s.min)}`;
  $('wx').textContent = `今日 ${X_WEATHER_NAME[weatherToday(s)]}・明日 ${X_WEATHER_NAME[weatherTomorrow(s)]}・残り${left}日・山に置いた物 ${garbageKg(s, false)}kg`;
  document.querySelectorAll<HTMLButtonElement>('.sp').forEach((b) => b.classList.toggle('on', Number(b.dataset.sp) === speed));
}
function renderLog(): void {
  const items = s.log.slice(-40).reverse();
  $('log').innerHTML = items.map((l) => `<li class="${l.stop ? 'stop' : ''}"><time>${dayOf(l.min)}日 ${clock(l.min)}</time>${esc(l.text)}</li>`).join('');
  if (s.log.length > lastLog) {
    const fresh = s.log.slice(lastLog).filter((l) => l.stop);
    if (fresh.length) alertHint(fresh[fresh.length - 1]!.text);
    lastLog = s.log.length;
  }
}
function render(): void {
  renderTop();
  renderLog();
  drawMap();
  if (s.phase !== 'plan') renderSide();
  $('hint').textContent = hint;
}

$('btn-run').addEventListener('click', () => {
  if (s.phase !== 'run') return;
  target = null;
  setRunning(!running);
});
document.querySelectorAll<HTMLButtonElement>('.sp').forEach((b) =>
  b.addEventListener('click', () => {
    speed = Number(b.dataset.sp);
    renderTop();
  }),
);
$('btn-end').addEventListener('click', () => {
  if (s.phase !== 'run') return;
  setRunning(false);
  const out = s.teams.filter((t) => t.at !== 'BC');
  const gk = garbageKg(s);
  if (out.length) {
    $('sheet-box').innerHTML = `<h1>まだ撤収できない</h1>
      <p class="warn">撤収は、すべての隊がBCに戻ってからです。まだ戻っていない隊: ${out.map(teamName).join('・')}</p>
      <p>山に残っているゴミ: <b>${gk}kg</b>(このまま撤収すると来年の協賛金 −${yen(sponsorCutX(s, gk))})</p>
      <p><button id="no" type="button">閉じる</button></p>`;
    $('sheet').hidden = false;
    $('no').addEventListener('click', () => ($('sheet').hidden = true));
    return;
  }
  $('sheet-box').innerHTML = `<h1>撤収しますか?</h1>
    <p>全員がBCにいます。</p>
    <p>山に残っているゴミ: <b>${gk}kg</b>(来年の協賛金 −${yen(sponsorCutX(s, gk))})</p>
    <p><button id="yes" class="primary" type="button">撤収する</button> <button id="no" type="button">やめる</button></p>`;
  $('sheet').hidden = false;
  $('no').addEventListener('click', () => ($('sheet').hidden = true));
  $('yes').addEventListener('click', () => {
    const r = finishX(s);
    if (!r.ok) return alertHint(r.error!);
    showResult();
    render();
  });
});
document.addEventListener('keydown', (e) => {
  if (e.key === ' ' && s.phase === 'run' && $('sheet').hidden) {
    e.preventDefault();
    setRunning(!running);
  } else if (e.key === 'Escape') {
    target = null;
    alertHint('');
    render();
  }
});
new ResizeObserver(() => drawMap()).observe(svg as unknown as Element);

// 計画のあいだも地図(BCだけ)を出しておく
showPlan();
render();
