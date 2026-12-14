/**
 * D 登山 v3a: 隊・時刻・地点(俯瞰の地図)・探査→確定→工作・テント・運搬・アタック・回収・撤収・ゴミ。
 * 設計: docs/d-v3-design.md。数値はすべて自作の仮値(手本の数値は使わない)。
 * 1刻み=10分。活動は 6:00〜18:00、夜は寝る。食事は 6:00 / 12:00 / 18:00。
 */
import { Rng } from './rng';

// ---------------- 物資 ----------------
export type XItem = 'pack' | 'meal' | 'tent' | 'rope' | 'wall';
export const X_ITEMS: XItem[] = ['pack', 'meal', 'tent', 'rope', 'wall'];
export const X_ITEM_NAME: Record<XItem, string> = { pack: '食料パック', meal: '携帯食', tent: 'テント', rope: '固定ロープ', wall: '登壁具' };
/** 1つの重さ(kg) */
export const X_ITEM_KG: Record<XItem, number> = { pack: 8, meal: 1.3, tent: 4, rope: 7, wall: 9 };
/** 1つの値段 */
export const X_ITEM_PRICE: Record<XItem, number> = { pack: 5, meal: 1.5, tent: 15, rope: 12, wall: 18 };
/** 食料パック1つ = 携帯食 6食 */
export const MEALS_PER_PACK = 6;
export type XStock = Record<XItem, number>;
export const emptyX = (): XStock => ({ pack: 0, meal: 0, tent: 0, rope: 0, wall: 0 });
export const stockKg = (st: XStock): number => X_ITEMS.reduce((a, k) => a + st[k] * X_ITEM_KG[k], 0);

// ---------------- 地図 ----------------
export type EdgeKind = 'snow' | 'ice' | 'rock' | 'wall';
export const EDGE_NAME: Record<EdgeKind, string> = { snow: '雪の斜面', ice: '氷', rock: '岩', wall: '壁' };
/** 工作に使う道具 */
export const EDGE_KIT: Record<EdgeKind, 'rope' | 'wall'> = { snow: 'rope', ice: 'rope', rock: 'rope', wall: 'wall' };
/** 工作の手間の倍率 */
const KIND_WORK: Record<EdgeKind, number> = { snow: 1, ice: 1.4, rock: 1.6, wall: 2.2 };
/** 工作していない所を歩く速さの倍率 */
const KIND_RAW: Record<EdgeKind, number> = { snow: 0.5, ice: 0.38, rock: 0.33, wall: 0.22 };

export interface XNode {
  id: string;
  name: string;
  terr: string;
  /** 俯瞰の地図の位置(0〜1) */
  x: number;
  y: number;
  alt: number;
  /** 張れるテントの最大数 */
  campMax: number;
  summit?: boolean;
  base?: boolean;
}
export interface XEdge {
  id: string;
  /** 低い方 */
  a: string;
  /** 高い方 */
  b: string;
  kind: EdgeKind;
  /** 道として通れるか(false なら探査で「この先にルートはない」) */
  pass: boolean;
  note?: string;
}
export interface XMountain {
  id: string;
  name: string;
  /** 地図の一辺(m) */
  scale: number;
  nodes: XNode[];
  edges: XEdge[];
  /** シーズンの日数 */
  days: number;
}

const N = (id: string, name: string, terr: string, x: number, y: number, alt: number, campMax: number, extra: Partial<XNode> = {}): XNode => ({ id, name, terr, x, y, alt, campMax, ...extra });
const E = (a: string, b: string, kind: EdgeKind, pass = true, note?: string): XEdge => ({ id: `${a}-${b}`, a, b, kind, pass, note });

/** 自作の山「白鷺岳」。南の雪稜(長いが易しい)と西壁(短いが壁)。行き止まりが2つ */
export const X_MOUNTAINS: XMountain[] = [
  {
    id: 'shirasagi',
    name: '白鷺岳',
    scale: 6000,
    days: 40,
    nodes: [
      N('BC', 'ベースキャンプ', 'モレーン', 0.16, 0.88, 4350, 99, { base: true }),
      N('n1', '氷河の台地', '氷河', 0.28, 0.76, 4780, 4),
      N('n2', 'アイスフォール', '氷の迷路', 0.35, 0.69, 5000, 0),
      N('n3', '雪の台地', '雪原', 0.4, 0.6, 5200, 4),
      N('n4', '雪の肩', '雪稜', 0.48, 0.5, 5560, 2),
      N('n5', '氷壁の下', '雪のテラス', 0.55, 0.41, 5900, 3),
      N('n6', '頂上稜線', '岩稜', 0.6, 0.28, 6450, 2),
      N('S', '頂上', '頂上', 0.64, 0.17, 6900, 0, { summit: true }),
      N('d1', '東のクーロワール', '氷の溝', 0.68, 0.54, 5650, 1),
      N('e1', '東の氷河', '氷河', 0.38, 0.86, 4600, 2),
      N('w1', '西の雪原', '雪原', 0.22, 0.56, 4900, 3),
      N('w2', '西壁の基部', '岩屑', 0.32, 0.41, 5480, 2),
      N('w3', '西の雪稜', '雪稜', 0.43, 0.29, 6200, 2),
    ],
    edges: [
      E('BC', 'n1', 'snow'),
      E('n1', 'n2', 'ice'),
      E('n2', 'n3', 'ice'),
      E('n3', 'n4', 'snow'),
      E('n4', 'n5', 'snow'),
      E('n5', 'n6', 'wall'),
      E('n6', 'S', 'rock'),
      E('n4', 'd1', 'ice'),
      E('d1', 'n6', 'rock', false, '落石が多く、この先にルートはない'),
      E('BC', 'e1', 'snow'),
      E('e1', 'n4', 'ice', false, '大きなクレバスで先へ進めない'),
      E('n1', 'w1', 'snow'),
      E('w1', 'w2', 'snow'),
      E('w2', 'w3', 'wall'),
      E('w3', 'S', 'rock'),
      E('w3', 'n6', 'rock'),
    ],
  },
];

// ---------------- 隊員と隊 ----------------
export type XStat = 'climb' | 'wall' | 'scout' | 'carry' | 'lead';
export const X_STAT_NAME: Record<XStat, string> = { climb: '登攀', wall: '登壁', scout: '探査', carry: '運搬', lead: '統率' };
export interface XMember {
  id: string;
  name: string;
  stats: Record<XStat, number>;
  /** 体力 0〜100。0 で倒れる(自分で動けない) */
  hp: number;
  team: string;
  summit: boolean;
  /** 遠征の終わりに BC にいなかった */
  gone?: boolean;
}

export type XOrder =
  | { kind: 'move'; to: string; path: string[]; attack?: boolean }
  | { kind: 'scout'; to: string; turned?: boolean }
  | { kind: 'work'; to: string }
  | { kind: 'pitch' }
  | { kind: 'strike' }
  | { kind: 'collect'; to: string };

export interface XTeam {
  id: string;
  n: number;
  leader: string;
  members: string[];
  load: XStock;
  /** 地点にいる(移動中は null) */
  at: string | null;
  /** 道の途中: from から to へ t(0〜1) */
  pos: { edge: string; from: string; to: string; t: number } | null;
  order: XOrder | null;
  home: string;
  /** 食料パックを開ける・テントを張るなど、手が離せない残りの刻み */
  busy: number;
  /** 今していること(画面用) */
  doing: string;
  /** 夕方の判断: halt = その場でビバーク(翌朝まで止まる)、push = 夜も行動を続ける(翌朝まで) */
  night?: 'halt' | 'push';
}

export interface EdgeState {
  know: 'unknown' | 'scouted' | 'confirmed';
  dead: boolean;
  /** 工作の進み 0〜1(a から b へ) */
  prog: number;
  /** 取り付けた道具の数 */
  kits: number;
}
export interface NodeState {
  seen: boolean;
  visited: boolean;
  tents: number;
  stock: XStock;
}

export type XWeather = 'sun' | 'cloud' | 'snow' | 'storm';
export const X_WEATHER_NAME: Record<XWeather, string> = { sun: '晴れ', cloud: '曇り', snow: '雪', storm: '嵐' };
const WX_MOVE: Record<XWeather, number> = { sun: 1, cloud: 0.9, snow: 0.6, storm: 0 };
const WX_WORK: Record<XWeather, number> = { sun: 1, cloud: 0.85, snow: 0.45, storm: 0 };

export interface XLog {
  min: number;
  text: string;
  team?: string;
  /** 時間を止めるべき報告 */
  stop?: boolean;
}

export interface XResult {
  summit: boolean;
  summiters: string[];
  days: number;
  garbageKg: number;
  /** 持ち帰った使い残し(kg)。お金は取らず、評価の項目に入れる(ランクは v3d) */
  surplusKg: number;
  /** ゴミで減る来年の協賛金 */
  sponsorCut: number;
  /** 来年の協賛金(= sponsorBase − sponsorCut) */
  sponsorNext: number;
  gone: string[];
  journal: { day: number; text: string }[];
}

export interface XRules {
  money: number;
  /** 何も残さなければもらえる来年の協賛金 */
  sponsorBase: number;
  /** ゴミ1kgごとに減る協賛金(sponsorBase で頭打ち) */
  sponsorCutPerKg: number;
  /** 1人が持てる重さ = base + 運搬 × per */
  capBase: number;
  capPer: number;
}
export const X_RULES: XRules = { money: 1000, sponsorBase: 400, sponsorCutPerKg: 4, capBase: 10, capPer: 0.4 };

/** ゴミ kg で減る来年の協賛金(手本: ゴミを残すと協賛金が得られなくなる。減り方は自作) */
export function sponsorCutX(s: XState, kg: number): number {
  return Math.min(s.rules.sponsorBase, Math.round(kg * s.rules.sponsorCutPerKg));
}

export interface XState {
  seed: number;
  rngState: number;
  rules: XRules;
  mountain: XMountain;
  phase: 'plan' | 'run' | 'done';
  /** 遠征開始からの分(1日目 0:00 = 0) */
  min: number;
  members: XMember[];
  teams: XTeam[];
  nodes: Record<string, NodeState>;
  edges: Record<string, EdgeState>;
  /** 日ごとの天気(添字 0 = 1日目) */
  weather: XWeather[];
  bought: XStock;
  money: number;
  /** 食べた食数 */
  eaten: number;
  log: XLog[];
  journal: { day: number; text: string }[];
  result: XResult | null;
  nextTeam: number;
  /** 夕方の判断を待っている隊(17:00 に問い、答えがなければ 17:10 に「引き返す」を選んだことにする) */
  asks?: string[];
}

const NAMES = ['沢井', '森', '葛西', '早川', '三島', '吉岡', '南', '有村', '桐生', '野口'];

export function createExpedition(seed: number, rules: XRules = X_RULES, mountainId = 'shirasagi'): XState {
  const rng = new Rng(seed);
  const mountain = X_MOUNTAINS.find((m) => m.id === mountainId) ?? X_MOUNTAINS[0]!;
  const r = (lo: number, hi: number) => rng.int(lo, hi);
  const members: XMember[] = NAMES.slice(0, 8).map((name, i) => ({
    id: `m${i + 1}`,
    name,
    stats: { climb: r(35, 65), wall: r(25, 60), scout: r(25, 65), carry: r(35, 70), lead: r(25, 65) },
    hp: 100,
    team: 't1',
    summit: false,
  }));
  const days = mountain.days;
  const weather: XWeather[] = [];
  for (let d = 0; d < days + 2; d++) {
    const prev = weather[d - 1];
    if (prev && rng.next() < 0.5) {
      weather.push(prev);
      continue;
    }
    const v = rng.next();
    weather.push(v < 0.45 ? 'sun' : v < 0.75 ? 'cloud' : v < 0.92 ? 'snow' : 'storm');
  }
  const nodes: Record<string, NodeState> = {};
  for (const n of mountain.nodes) nodes[n.id] = { seen: false, visited: false, tents: 0, stock: emptyX() };
  const edges: Record<string, EdgeState> = {};
  for (const e of mountain.edges) edges[e.id] = { know: 'unknown', dead: false, prog: 0, kits: 0 };
  const s: XState = {
    seed,
    rngState: rng.state,
    rules,
    mountain,
    phase: 'plan',
    min: 6 * 60,
    members,
    teams: [],
    nodes,
    edges,
    weather,
    bought: emptyX(),
    money: rules.money,
    eaten: 0,
    log: [],
    journal: [],
    result: null,
    nextTeam: 1,
  };
  return s;
}

// ---------------- 便利関数 ----------------
export const node = (s: XState, id: string): XNode => s.mountain.nodes.find((n) => n.id === id)!;
export const edge = (s: XState, id: string): XEdge => s.mountain.edges.find((e) => e.id === id)!;
export const member = (s: XState, id: string): XMember => s.members.find((m) => m.id === id)!;
export const team = (s: XState, id: string): XTeam | undefined => s.teams.find((t) => t.id === id);
export const teamName = (t: XTeam): string => `${t.n}隊`;
export const dayOf = (min: number): number => Math.floor(min / 1440) + 1;
export const clock = (min: number): string => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
};
export const weatherToday = (s: XState): XWeather => s.weather[dayOf(s.min) - 1] ?? 'cloud';
export const weatherTomorrow = (s: XState): XWeather => s.weather[dayOf(s.min)] ?? 'cloud';
/** 気温(高いほど寒い。嵐で下がる) */
export const tempAt = (s: XState, alt: number): number => Math.round(30 - (alt / 1000) * 6.5 - (weatherToday(s) === 'storm' ? 6 : weatherToday(s) === 'snow' ? 3 : 0));
export const edgesOf = (s: XState, nid: string): XEdge[] => s.mountain.edges.filter((e) => e.a === nid || e.b === nid);
export const other = (e: XEdge, nid: string): string => (e.a === nid ? e.b : e.a);
export const edgeBetween = (s: XState, a: string, b: string): XEdge | undefined => s.mountain.edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a));
/** 地図上の水平距離(m) */
export const edgeLen = (s: XState, e: XEdge): number => {
  const A = node(s, e.a);
  const B = node(s, e.b);
  return Math.hypot(A.x - B.x, A.y - B.y) * s.mountain.scale;
};
/** 工作に必要な手間(隊の工作力 1 で何時間か) */
export const edgeWork = (s: XState, e: XEdge): number => {
  const up = node(s, e.b).alt - node(s, e.a).alt;
  return (edgeLen(s, e) / 400 + up / 150) * KIND_WORK[e.kind];
};
/** 工作に使う道具の数 */
export const edgeKitNeed = (s: XState, e: XEdge): number => Math.max(1, Math.ceil(edgeWork(s, e) / 3));
export const memberCap = (s: XState, m: XMember): number => s.rules.capBase + m.stats.carry * s.rules.capPer;
export const teamMembers = (s: XState, t: XTeam): XMember[] => t.members.map((id) => member(s, id));
export const teamCap = (s: XState, t: XTeam): number => Math.round(teamMembers(s, t).reduce((a, m) => a + (m.hp > 0 ? memberCap(s, m) : 0), 0));
export const teamKg = (t: XTeam): number => Math.round(stockKg(t.load) * 10) / 10;
const down = (s: XState, t: XTeam): boolean => teamMembers(s, t).some((m) => m.hp <= 0);
const avgStat = (s: XState, t: XTeam, k: XStat): number => {
  const ms = teamMembers(s, t);
  return ms.length ? ms.reduce((a, m) => a + m.stats[k], 0) / ms.length : 0;
};

/** 荷の重さによる速さ(上限を超えると 0) */
export function loadFactor(s: XState, t: XTeam): number {
  const cap = teamCap(s, t);
  const kg = teamKg(t);
  if (cap <= 0 || kg > cap) return 0;
  return 1 - (0.4 * kg) / cap;
}

/** この隊が道を from から歩き切るのにかかる時間(時間)。歩けなければ Infinity */
export function edgeHours(s: XState, t: XTeam, e: XEdge, from: string, mode: 'walk' | 'scout' | 'worked' = 'walk'): number {
  const A = node(s, from);
  const B = node(s, other(e, from));
  const up = B.alt - A.alt;
  const base = edgeLen(s, e) / 1000 + (up > 0 ? up / 300 : -up / 800);
  const es = s.edges[e.id]!;
  const raw = mode === 'scout' ? Math.max(KIND_RAW[e.kind], 0.45) * (0.85 + avgStat(s, t, 'scout') / 300) : KIND_RAW[e.kind];
  const mix = mode === 'worked' ? 1 : es.prog + (1 - es.prog) / raw;
  const stat = e.kind === 'wall' ? avgStat(s, t, 'wall') : avgStat(s, t, 'climb');
  const teamF = (0.7 + stat / 200) * (down(s, t) ? 0.4 : teamMembers(s, t).some((m) => m.hp < 25) ? 0.65 : 1);
  const lf = loadFactor(s, t);
  const wx = WX_MOVE[weatherToday(s)];
  if (lf <= 0 || wx <= 0 || teamF <= 0) return Infinity;
  return (base * mix) / (teamF * lf * wx);
}

/** 通れる道(探査済み以上・行き止まりでない) */
const walkable = (s: XState, e: XEdge): boolean => s.edges[e.id]!.know !== 'unknown' && !s.edges[e.id]!.dead;

/** 通れる道だけで行く道順(最短時間)。行けなければ null */
export function pathTo(s: XState, t: XTeam, from: string, to: string, onlyConfirmed = false): string[] | null {
  const dist: Record<string, number> = { [from]: 0 };
  const prev: Record<string, string> = {};
  const open = new Set([from]);
  const done = new Set<string>();
  while (open.size) {
    let cur = '';
    let best = Infinity;
    for (const id of open) if ((dist[id] ?? Infinity) < best) [cur, best] = [id, dist[id]!];
    open.delete(cur);
    done.add(cur);
    if (cur === to) break;
    for (const e of edgesOf(s, cur)) {
      if (!walkable(s, e)) continue;
      if (onlyConfirmed && s.edges[e.id]!.know !== 'confirmed') continue;
      const nx = other(e, cur);
      if (done.has(nx)) continue;
      const h = edgeHours(s, t, e, cur);
      const cost = best + (Number.isFinite(h) ? h : 1e6);
      if (cost < (dist[nx] ?? Infinity)) {
        dist[nx] = cost;
        prev[nx] = cur;
        open.add(nx);
      }
    }
  }
  if (!(to in dist)) return null;
  const path = [to];
  while (path[0] !== from) path.unshift(prev[path[0]!]!);
  return path.slice(1);
}

/** 頂上まで確定したルートがつながっているか(BC から) */
export const summitRouteReady = (s: XState): boolean => {
  const sum = s.mountain.nodes.find((n) => n.summit)!.id;
  const fake: XTeam = { id: '_', n: 0, leader: '', members: [], load: emptyX(), at: 'BC', pos: null, order: null, home: 'BC', busy: 0, doing: '' };
  return pathTo(s, fake, 'BC', sum, true) !== null;
};

const say = (s: XState, text: string, t?: XTeam, stop = false): void => {
  s.log.push({ min: s.min, text: t ? `${teamName(t)}: ${text}` : text, team: t?.id, stop });
};

// ---------------- 計画 ----------------
export function planCostX(buy: XStock): number {
  return X_ITEMS.reduce((a, k) => a + buy[k] * X_ITEM_PRICE[k], 0);
}
/** 素朴なおすすめの買い物 */
export function suggestBuyX(s: XState): XStock {
  const n = s.members.length;
  // 一番易しそうなルート(南の雪稜)の工作に要る道具 + 予備
  const south = ['BC-n1', 'n1-n2', 'n2-n3', 'n3-n4', 'n4-n5', 'n5-n6', 'n6-S'].map((id) => s.mountain.edges.find((e) => e.id === id)).filter((e): e is XEdge => !!e);
  const rope = south.filter((e) => EDGE_KIT[e.kind] === 'rope').reduce((a, e) => a + edgeKitNeed(s, e), 0);
  const wall = south.filter((e) => EDGE_KIT[e.kind] === 'wall').reduce((a, e) => a + edgeKitNeed(s, e), 0);
  return { pack: Math.ceil((n * 3 * 22) / MEALS_PER_PACK), meal: n * 6, tent: 6, rope: rope + 2, wall: wall + 1 };
}
export function startExpedition(s: XState, buy: XStock): { ok: boolean; error?: string } {
  if (s.phase !== 'plan') return { ok: false, error: 'もう出発している' };
  if (X_ITEMS.some((k) => buy[k] < 0 || !Number.isInteger(buy[k]))) return { ok: false, error: '数が正しくない' };
  const cost = planCostX(buy);
  if (cost > s.money) return { ok: false, error: `お金が足りない(${cost} / ${s.money})` };
  s.money -= cost;
  s.bought = { ...buy };
  s.nodes.BC!.stock = { ...buy };
  s.nodes.BC!.seen = true;
  s.nodes.BC!.visited = true;
  reveal(s, 'BC');
  s.teams = [{ id: 't1', n: 1, leader: s.members[0]!.id, members: s.members.map((m) => m.id), load: emptyX(), at: 'BC', pos: null, order: null, home: 'BC', busy: 0, doing: '待機' }];
  s.nextTeam = 2;
  s.phase = 'run';
  s.journal.push({ day: 1, text: `BC設営(${node(s, 'BC').alt}m)・登山開始` });
  say(s, `${s.mountain.name}のBCに着いた。まず隊を分けて、探査に出そう`, undefined, true);
  return { ok: true };
}

/** 地点に着いたら、そこから出る道の先が見える */
function reveal(s: XState, nid: string): void {
  s.nodes[nid]!.visited = true;
  s.nodes[nid]!.seen = true;
  for (const e of edgesOf(s, nid)) s.nodes[other(e, nid)]!.seen = true;
}

// ---------------- 編成・積み替え ----------------
/** テントの設営・撤去の最中で手が離せない(食料パックを開けている間は、命令は受けられる) */
export const xTied = (t: XTeam): boolean => t.busy > 0 && (t.order?.kind === 'pitch' || t.order?.kind === 'strike');
const idle = (t: XTeam): boolean => t.at !== null && t.order === null && !xTied(t);

export function newTeam(s: XState, fromTeam: string, memberIds: string[]): { ok: boolean; error?: string; team?: XTeam } {
  const src = team(s, fromTeam);
  if (!src || !idle(src)) return { ok: false, error: '止まっている隊からだけ分けられる' };
  if (!memberIds.length || memberIds.some((id) => !src.members.includes(id))) return { ok: false, error: '隊員の指定が正しくない' };
  if (memberIds.length >= src.members.length) return { ok: false, error: '元の隊に1人は残す' };
  const t: XTeam = { id: `t${s.nextTeam}`, n: s.nextTeam, leader: memberIds[0]!, members: [...memberIds], load: emptyX(), at: src.at, pos: null, order: null, home: src.home, busy: 0, doing: '待機' };
  s.nextTeam++;
  src.members = src.members.filter((id) => !memberIds.includes(id));
  if (!src.members.includes(src.leader)) src.leader = src.members[0]!;
  for (const id of memberIds) member(s, id).team = t.id;
  s.teams.push(t);
  return { ok: true, team: t };
}

/** 隊員を同じ地点にいる別の隊へ移す。空になった隊は荷を地点に置いて解散 */
export function moveMember(s: XState, memberId: string, toTeam: string): { ok: boolean; error?: string } {
  const m = member(s, memberId);
  const src = team(s, m.team);
  const dst = team(s, toTeam);
  if (!src || !dst || src === dst) return { ok: false, error: '隊の指定が正しくない' };
  if (!idle(src) || !idle(dst) || src.at !== dst.at) return { ok: false, error: '同じ地点で止まっている隊どうしだけ' };
  src.members = src.members.filter((id) => id !== memberId);
  dst.members.push(memberId);
  m.team = dst.id;
  if (!src.members.length) {
    addStock(dst.load, src.load);
    s.teams = s.teams.filter((t) => t !== src);
  } else if (src.leader === memberId) src.leader = src.members[0]!;
  return { ok: true };
}

export function setLeader(s: XState, teamId: string, memberId: string): void {
  const t = team(s, teamId);
  if (t && t.members.includes(memberId)) t.leader = memberId;
}

function addStock(to: XStock, from: XStock): void {
  for (const k of X_ITEMS) {
    to[k] += from[k];
    from[k] = 0;
  }
}

/** n > 0: 地点 → 隊(積む)、n < 0: 隊 → 地点(降ろす) */
export function transfer(s: XState, teamId: string, item: XItem, n: number): { ok: boolean; error?: string } {
  const t = team(s, teamId);
  if (!t || t.at === null) return { ok: false, error: '地点にいる隊だけ' };
  if (xTied(t)) return { ok: false, error: '手が離せない' };
  const st = s.nodes[t.at]!.stock;
  if (n > 0) {
    if (st[item] < n) return { ok: false, error: 'そこに無い' };
    if (teamKg(t) + n * X_ITEM_KG[item] > teamCap(s, t) + 1e-9) return { ok: false, error: '重すぎて持てない' };
    st[item] -= n;
    t.load[item] += n;
  } else if (n < 0) {
    if (t.load[item] < -n) return { ok: false, error: '持っていない' };
    t.load[item] += n;
    st[item] -= n;
  }
  return { ok: true };
}

export function setHome(s: XState, teamId: string): void {
  const t = team(s, teamId);
  if (t && t.at && (s.nodes[t.at]!.tents > 0 || node(s, t.at).base)) t.home = t.at;
}

// ---------------- 命令 ----------------
type R = { ok: boolean; error?: string };
const ready = (s: XState, t: XTeam | undefined): t is XTeam => !!t && s.phase === 'run' && !xTied(t);

/** 地点へ移動(道の途中なら、まず元の地点か行き先へ) */
export function orderMove(s: XState, teamId: string, to: string, attack = false): R {
  const t = team(s, teamId);
  if (!ready(s, t)) return { ok: false, error: '今は命令できない' };
  // 道の途中なら、まず近い方の端へ向かう(path には、今の道の行き先より先の地点だけを入れる)
  let start = t.at;
  let flip = false;
  if (!start && t.pos) {
    flip = t.pos.t < 0.5 && t.pos.to !== to;
    start = flip ? t.pos.from : t.pos.to;
  }
  if (!start) return { ok: false, error: '今は命令できない' };
  const path = start === to ? [] : pathTo(s, t, start, to, attack);
  if (path === null) return { ok: false, error: attack ? '頂上まで確定したルートがない' : '通れる道がない' };
  if (t.pos && flip) t.pos = { ...t.pos, from: t.pos.to, to: t.pos.from, t: 1 - t.pos.t };
  if (!t.pos && !path.length) return { ok: false, error: 'もうそこにいる' };
  t.order = { kind: 'move', to, path, attack };
  t.doing = attack ? 'アタック' : `${node(s, to).name}へ移動`;
  return { ok: true };
}

export function orderAttack(s: XState, teamId: string): R {
  const t = team(s, teamId);
  if (!ready(s, t) || !t.at) return { ok: false, error: '地点で止まっている隊だけ' };
  if (down(s, t)) return { ok: false, error: '倒れた隊員がいる' };
  const sum = s.mountain.nodes.find((n) => n.summit)!.id;
  if (!summitRouteReady(s)) return { ok: false, error: '頂上までのルートが確定していない' };
  const r = orderMove(s, teamId, sum, true);
  if (r.ok) {
    say(s, '頂上へアタックを開始する!', t);
    s.journal.push({ day: dayOf(s.min), text: `${teamName(t)} アタック開始` });
  }
  return r;
}

export function orderScout(s: XState, teamId: string, to: string): R {
  const t = team(s, teamId);
  if (!ready(s, t) || !t.at) return { ok: false, error: '地点で止まっている隊だけ' };
  if (down(s, t)) return { ok: false, error: '倒れた隊員がいる' };
  const e = edgeBetween(s, t.at, to);
  if (!e) return { ok: false, error: 'となりの地点だけ探査できる' };
  if (s.edges[e.id]!.know !== 'unknown') return { ok: false, error: 'もう探査した道' };
  t.order = { kind: 'scout', to };
  t.doing = `${node(s, to).name}へ探査`;
  return { ok: true };
}

/** 探査した道をルートとして確定する(すぐ終わる) */
export function confirmEdge(s: XState, edgeId: string): R {
  const es = s.edges[edgeId];
  if (!es || es.know !== 'scouted' || es.dead) return { ok: false, error: '探査済みで通れる道だけ確定できる' };
  es.know = 'confirmed';
  return { ok: true };
}

export function orderWork(s: XState, teamId: string, to: string): R {
  const t = team(s, teamId);
  if (!ready(s, t)) return { ok: false, error: '今は命令できない' };
  if (down(s, t)) return { ok: false, error: '倒れた隊員がいる' };
  // 地点にいるか、その道の途中で止まっているとき
  const e = t.at ? edgeBetween(s, t.at, to) : t.pos && edge(s, t.pos.edge).b === to ? edge(s, t.pos.edge) : undefined;
  if (!e) return { ok: false, error: 'となりの地点への道だけ' };
  const es = s.edges[e.id]!;
  if (es.know !== 'confirmed') return { ok: false, error: '確定したルートだけ工作できる' };
  if (t.at && e.a !== t.at) return { ok: false, error: '工作は下から上へ' };
  if (t.pos) t.pos = { edge: e.id, from: e.a, to: e.b, t: t.pos.from === e.a ? t.pos.t : 1 - t.pos.t };
  if (es.prog >= 1) return { ok: false, error: 'もう工作済み' };
  if (t.load[EDGE_KIT[e.kind]] <= 0) return { ok: false, error: `${X_ITEM_NAME[EDGE_KIT[e.kind]]}を持っていない` };
  t.order = { kind: 'work', to };
  t.doing = `${node(s, to).name}へ工作`;
  return { ok: true };
}

export function orderPitch(s: XState, teamId: string): R {
  const t = team(s, teamId);
  if (!ready(s, t) || !t.at) return { ok: false, error: '地点で止まっている隊だけ' };
  const n = node(s, t.at);
  if (n.base) return { ok: false, error: 'BCには大テントがある' };
  if (s.nodes[t.at]!.tents >= n.campMax) return { ok: false, error: n.campMax ? 'もう張れる場所がない' : 'ここはテントを張れない' };
  if (t.load.tent <= 0) return { ok: false, error: 'テントを持っていない' };
  t.order = { kind: 'pitch' };
  t.busy = s.nodes[t.at]!.tents === 0 ? 12 : 6;
  t.doing = 'テント設営';
  return { ok: true };
}

export function orderStrike(s: XState, teamId: string): R {
  const t = team(s, teamId);
  if (!ready(s, t) || !t.at) return { ok: false, error: '地点で止まっている隊だけ' };
  if (s.nodes[t.at]!.tents <= 0) return { ok: false, error: 'テントがない' };
  if (teamKg(t) + X_ITEM_KG.tent > teamCap(s, t)) return { ok: false, error: '重すぎて持てない' };
  t.order = { kind: 'strike' };
  t.busy = 6;
  t.doing = 'テント撤去';
  return { ok: true };
}

/** 取り付けた道具を外しながら、となりの地点へ歩く */
export function orderCollect(s: XState, teamId: string, to: string): R {
  const t = team(s, teamId);
  if (!ready(s, t) || !t.at) return { ok: false, error: '地点で止まっている隊だけ' };
  const e = edgeBetween(s, t.at, to);
  if (!e || s.edges[e.id]!.kits <= 0) return { ok: false, error: '道具を取り付けた道だけ' };
  t.order = { kind: 'collect', to };
  t.doing = `${node(s, to).name}へ回収`;
  return { ok: true };
}

export function orderStop(s: XState, teamId: string): void {
  const t = team(s, teamId);
  if (!t || xTied(t)) return;
  t.night = undefined;
  // 道の途中で止めると、そこで待つ(探査・回収の途中なら、その道はまだ分からない・回収していないまま)
  t.order = null;
  t.doing = t.pos ? '道の途中で待機' : '待機';
}

// ---------------- 1刻み(10分) ----------------
const DAY_START = 6 * 60;
const DAY_END = 18 * 60;
/** 移動だけは暗くなるまで続ける */
const WALK_END = 20 * 60;
const MEALS = [6 * 60, 12 * 60, 18 * 60];

/** 10分進める */
export function tickX(s: XState): void {
  if (s.phase !== 'run') return;
  s.min += 10;
  const hm = s.min % 1440;
  if (hm === 0) {
    const d = dayOf(s.min);
    if (d > s.mountain.days) {
      say(s, 'シーズンが終わった。山に残ったものはゴミになり、BCにいない隊員は隊を去る', undefined, true);
      finishX(s, true);
      return;
    }
  }
  if (hm === 5 * 60) {
    const w = weatherToday(s);
    say(s, `${dayOf(s.min)}日目の朝。天気は${X_WEATHER_NAME[w]}、明日は${X_WEATHER_NAME[weatherTomorrow(s)]}の見込み(残り${s.mountain.days - dayOf(s.min) + 1}日)`, undefined, true);
  }
  if (hm === DAY_START) for (const t of s.teams) t.night = undefined;
  if (MEALS.includes(hm)) for (const t of s.teams) eat(s, t);
  if (hm === DAY_END - 60) askDusk(s);
  if (hm === DAY_END - 50) for (const id of [...(s.asks ?? [])]) answerDusk(s, id, 'auto');
  const day = hm >= DAY_START && hm < DAY_END;
  const dusk = hm >= DAY_END && hm < WALK_END;
  if (hm === WALK_END)
    for (const t of s.teams) if (t.pos && t.order && t.night !== 'push' && t.night !== 'halt') say(s, '暗くなったので、その場でビバークする(明日の朝に続ける)', t);
  for (const t of [...s.teams]) {
    const halted = t.night === 'halt';
    const pushing = t.night === 'push' && !day;
    const walking = !halted && dusk && t.pos !== null && (t.order?.kind === 'move' || t.order?.kind === 'scout' || t.order?.kind === 'collect');
    const moving = (day && !halted) || walking || pushing;
    if (moving) act(s, t, pushing ? NIGHT_SPEED : 1);
    if (t.night === 'push' && !t.order && t.busy === 0) t.night = undefined;
    body(s, t, day || walking || pushing, halted, pushing);
  }
}

/** 夜の行動は遅い */
const NIGHT_SPEED = 0.5;

/** 夕方の判断が要る隊: 道の途中で、工作・探査・回収をしている隊と、20時までに着きそうにない移動中の隊 */
function needsDusk(s: XState, t: XTeam): boolean {
  const o = t.order;
  if (!o || !t.pos || t.night) return false;
  if (o.kind === 'work' || o.kind === 'scout' || o.kind === 'collect') return true;
  if (o.kind !== 'move') return false;
  let h = (1 - t.pos.t) * edgeHours(s, t, edge(s, t.pos.edge), t.pos.from);
  let at = t.pos.to;
  for (const nx of o.path) {
    const e = edgeBetween(s, at, nx);
    if (!e) break;
    h += edgeHours(s, t, e, at);
    at = nx;
  }
  return !(h <= (WALK_END - (DAY_END - 60)) / 60);
}

function askDusk(s: XState): void {
  s.asks = s.teams.filter((t) => needsDusk(s, t)).map((t) => t.id);
  for (const id of s.asks) say(s, '日が傾いてきた。どうする?(引き返す/その場でビバーク/夜も進む)', team(s, id), true);
}

export type XDuskChoice = 'back' | 'halt' | 'push';
export const X_DUSK_NAME: Record<XDuskChoice, string> = { back: '引き返す', halt: 'その場でビバーク', push: '夜も進む' };

/** 夕方の問いに答える。'auto' は答えなかったとき(工作は戻る、探査・回収は半分を過ぎていれば進む、移動は20時まで歩く) */
export function answerDusk(s: XState, teamId: string, c: XDuskChoice | 'auto'): R {
  const t = team(s, teamId);
  if (!t || !(s.asks ?? []).includes(teamId)) return { ok: false, error: '問いかけていない隊' };
  s.asks = s.asks!.filter((id) => id !== teamId);
  if (c === 'auto') {
    callItADay(s, t);
    return { ok: true };
  }
  if (c === 'back') {
    const o = t.order;
    if (o?.kind === 'move' && t.pos) {
      t.order = null;
      if (orderMove(s, t.id, t.pos.from).ok) say(s, `引き返して${node(s, t.pos.from).name}へ戻る`, t);
      return { ok: true };
    }
    callItADay(s, t, true);
    return { ok: true };
  }
  t.night = c;
  t.doing = c === 'halt' ? 'ビバーク' : t.doing;
  say(s, c === 'halt' ? 'その場でビバークする。明日の朝に続ける' : '夜も行動を続ける(暗いので遅く、疲れる)', t);
  return { ok: true };
}

/** 17:00: 工作の途中なら切り上げて下の地点へ戻る。探査・回収は半分を過ぎていれば最後まで行き、まだなら引き返す(v3b で無線の問いかけにする) */
function callItADay(s: XState, t: XTeam, always = false): void {
  const o = t.order;
  if (!o || !t.pos) return;
  if (o.kind === 'work') {
    t.order = null;
    if (orderMove(s, t.id, t.pos.from).ok) say(s, `日が傾いてきたので切り上げて、${node(s, t.pos.from).name}へ戻る`, t);
    return;
  }
  if ((o.kind === 'scout' || o.kind === 'collect') && (always || t.pos.t < 0.5) && !(o.kind === 'scout' && o.turned)) {
    if (o.kind === 'scout') {
      o.turned = true;
      t.pos = { ...t.pos, from: t.pos.to, to: t.pos.from, t: 1 - t.pos.t };
      say(s, '日が傾いてきたので、探査を切り上げて引き返す', t);
    } else {
      t.order = null;
      if (orderMove(s, t.id, t.pos.from).ok) say(s, '日が傾いてきたので、回収を切り上げて戻る', t);
    }
  }
}

function eat(s: XState, t: XTeam): void {
  const hungry: string[] = [];
  for (const m of teamMembers(s, t)) {
    if (t.load.meal <= 0) {
      if (t.load.pack > 0) {
        t.load.pack--;
        t.load.meal += MEALS_PER_PACK;
        t.busy = Math.max(t.busy, 3);
      } else if (t.at && s.nodes[t.at]!.stock.meal > 0) {
        s.nodes[t.at]!.stock.meal--;
        t.load.meal++;
      } else if (t.at && s.nodes[t.at]!.stock.pack > 0) {
        s.nodes[t.at]!.stock.pack--;
        t.load.meal += MEALS_PER_PACK;
        t.busy = Math.max(t.busy, 3);
      }
    }
    if (t.load.meal > 0) {
      t.load.meal--;
      s.eaten++;
    } else {
      m.hp = Math.max(Math.min(m.hp, 5), m.hp - 10);
      hungry.push(m.name);
    }
  }
  if (hungry.length) say(s, `食べる物がない(${hungry.join('・')})`, t, true);
}

/** 体力: 動く・働くと減り、夜にテントで寝ると戻る */
function body(s: XState, t: XTeam, day: boolean, halted = false, pushing = false): void {
  const at = t.at ? node(s, t.at) : null;
  const alt = at ? at.alt : (node(s, t.pos!.from).alt + node(s, t.pos!.to).alt) / 2;
  const high = Math.max(0, (alt - 5500) / 500) * 0.4;
  const cap = teamCap(s, t);
  const loadR = cap > 0 ? teamKg(t) / cap : 0;
  // テントに入れる人数(同じ地点の隊で分ける)
  let tentOk = false;
  if (at) {
    if (at.base) tentOk = true;
    else {
      const room = s.nodes[at.id]!.tents * 2;
      const before = s.teams.filter((o) => o.at === at.id && s.teams.indexOf(o) < s.teams.indexOf(t)).reduce((a, o) => a + o.members.length, 0);
      tentOk = before + t.members.length <= room;
    }
  }
  for (const m of teamMembers(s, t)) {
    let dh: number;
    if (day) {
      const active = !halted && (t.busy > 0 || (t.order !== null && WX_MOVE[weatherToday(s)] > 0));
      dh = active ? -(1.4 + 0.8 * loadR + high) - (pushing ? NIGHT_COST : 0) : at?.base ? 2 : tentOk ? 0.5 : -0.5 - high;
    } else {
      dh = at?.base ? 5 : tentOk ? 3.5 - high * 0.5 : -1 - high;
    }
    // 疲れでは 5 より下がらない(倒れるのは事故とけが。v3c)
    const before = m.hp;
    m.hp = Math.min(100, Math.max(Math.min(before, 5), m.hp + dh / 6));
    if (before >= 20 && m.hp < 20) say(s, `${m.name}がひどく疲れている`, t, true);
  }
}

/** 夜に動くと、さらに疲れる(1時間あたり) */
const NIGHT_COST = 1.2;

function act(s: XState, t: XTeam, speed = 1): void {
  if (t.busy > 0) {
    t.busy--;
    if (t.busy === 0 && (t.order?.kind === 'pitch' || t.order?.kind === 'strike')) finishBusy(s, t);
    return;
  }
  const o = t.order;
  if (!o) return;
  if (WX_MOVE[weatherToday(s)] <= 0) {
    t.doing = '嵐で動けない';
    return;
  }
  const dt = speed / 6;
  if (o.kind === 'move') {
    if (!t.pos) {
      const nx = o.path.shift();
      if (!nx) return arrive(s, t);
      const e = edgeBetween(s, t.at!, nx)!;
      t.pos = { edge: e.id, from: t.at!, to: nx, t: 0 };
      t.at = null;
    }
    const e = edge(s, t.pos.edge);
    const h = edgeHours(s, t, e, t.pos.from);
    if (!Number.isFinite(h)) {
      t.doing = loadFactor(s, t) <= 0 ? '重すぎて動けない' : '動けない';
      return;
    }
    t.doing = o.attack ? 'アタック' : `${node(s, o.to).name}へ移動`;
    t.pos.t += dt / h;
    if (t.pos.t >= 1) {
      t.at = t.pos.to;
      t.pos = null;
      reveal(s, t.at);
      if (node(s, t.at).summit) summit(s, t);
      if (!o.path.length) arrive(s, t);
    }
    return;
  }
  if (o.kind === 'scout' || o.kind === 'collect') {
    if (!t.pos) {
      const e = edgeBetween(s, t.at!, o.to)!;
      t.pos = { edge: e.id, from: t.at!, to: o.to, t: 0 };
      t.at = null;
    }
    const e = edge(s, t.pos.edge);
    const h = edgeHours(s, t, e, t.pos.from, o.kind === 'scout' ? 'scout' : 'walk');
    if (!Number.isFinite(h)) {
      t.doing = '動けない';
      return;
    }
    t.pos.t += dt / h;
    if (o.kind === 'scout' && !e.pass && !o.turned && t.pos.t >= 0.5) {
      const es = s.edges[e.id]!;
      es.know = 'scouted';
      es.dead = true;
      o.turned = true;
      say(s, `${e.note ?? 'この先にルートはない'}。引き返す`, t, true);
      t.pos = { edge: e.id, from: t.pos.to, to: t.pos.from, t: 1 - t.pos.t };
      return;
    }
    if (t.pos.t >= 1) {
      t.at = t.pos.to;
      t.pos = null;
      reveal(s, t.at);
      if (o.kind === 'scout') {
        if (!o.turned) {
          s.edges[e.id]!.know = 'scouted';
          const n = node(s, t.at);
          say(s, `${n.name}(${n.alt}m)まで探査した。${n.campMax ? `テントは${n.campMax}張まで張れる` : 'テントを張れる場所はない'}。ルートとして確定できる`, t, true);
        } else say(s, '引き返して戻った', t);
      } else {
        const es = s.edges[e.id]!;
        const kit = EDGE_KIT[e.kind];
        const free = Math.floor((teamCap(s, t) - teamKg(t)) / X_ITEM_KG[kit]);
        const take = Math.max(0, Math.min(es.kits, free));
        es.kits -= take;
        t.load[kit] += take;
        if (es.kits === 0) es.prog = 0;
        say(s, es.kits ? `${X_ITEM_NAME[kit]}を${take}つ回収した(重くて${es.kits}つ残した)` : `${X_ITEM_NAME[kit]}を${take}つ回収した`, t, true);
      }
      t.order = null;
      t.doing = '待機';
    }
    return;
  }
  if (o.kind === 'work') {
    const e = edgeBetween(s, t.at ?? t.pos!.from, o.to) ?? edge(s, t.pos!.edge);
    const es = s.edges[e.id]!;
    if (!t.pos) {
      t.pos = { edge: e.id, from: e.a, to: e.b, t: 0 };
      t.at = null;
    }
    // 工作済みの所までは歩く
    if (t.pos.t < es.prog - 1e-9) {
      const h = edgeHours(s, t, e, e.a, 'worked');
      if (!Number.isFinite(h)) return;
      t.pos.t = Math.min(es.prog, t.pos.t + dt / h);
      return;
    }
    const kit = EDGE_KIT[e.kind];
    const need = edgeKitNeed(s, e);
    const want = Math.min(need, Math.floor(es.prog * need + 1e-9) + 1);
    if (es.kits < want) {
      if (t.load[kit] <= 0) {
        say(s, `${X_ITEM_NAME[kit]}がなくなった。工作を止めて待つ`, t, true);
        t.order = null;
        t.doing = '道の途中で待機';
        return;
      }
      t.load[kit]--;
      es.kits++;
    }
    const stat = e.kind === 'wall' ? 'wall' : 'climb';
    const power = teamMembers(s, t).reduce((a, m) => a + (m.hp > 0 ? 0.15 + m.stats[stat] / 400 : 0), 0) * WX_WORK[weatherToday(s)];
    es.prog = Math.min(1, es.prog + (power * dt) / edgeWork(s, e));
    t.pos.t = es.prog;
    if (es.prog >= 1) {
      t.at = e.b;
      t.pos = null;
      reveal(s, t.at);
      say(s, `${node(s, e.a).name}〜${node(s, e.b).name}の工作が終わった`, t, true);
      t.order = null;
      t.doing = '待機';
    }
  }
}

function finishBusy(s: XState, t: XTeam): void {
  const o = t.order!;
  const st = s.nodes[t.at!]!;
  const n = node(s, t.at!);
  if (o.kind === 'pitch' && st.tents >= n.campMax) {
    say(s, 'ほかの隊が先に張って、張る場所がなくなった', t);
  } else if (o.kind === 'strike' && st.tents <= 0) {
    say(s, 'ほかの隊が先にたたんでいた', t);
  } else if (o.kind === 'pitch') {
    t.load.tent--;
    st.tents++;
    if (st.tents === 1) s.journal.push({ day: dayOf(s.min), text: `${n.name}にキャンプ設営(${n.alt}m)` });
    say(s, `${n.name}にテントを張った(${st.tents}/${n.campMax}張)`, t, true);
  } else if (o.kind === 'strike') {
    st.tents--;
    t.load.tent++;
    if (st.tents === 0) s.journal.push({ day: dayOf(s.min), text: `${n.name}のキャンプ撤去` });
    say(s, `${n.name}のテントを1張たたんだ(残り${st.tents}張)`, t, true);
  }
  t.order = null;
  t.doing = '待機';
}

function arrive(s: XState, t: XTeam): void {
  const o = t.order;
  if (o?.kind === 'move' && o.attack) {
    // 頂上から帰還先へ
    const back = pathTo(s, t, t.at!, t.home);
    if (back && back.length) {
      t.order = { kind: 'move', to: t.home, path: back };
      t.doing = `${node(s, t.home).name}へ下山`;
      return;
    }
  }
  t.order = null;
  t.doing = '待機';
  say(s, `${node(s, t.at!).name}に着いた`, t, true);
}

function summit(s: XState, t: XTeam): void {
  const names: string[] = [];
  for (const m of teamMembers(s, t)) {
    if (m.hp > 0) {
      m.summit = true;
      names.push(m.name);
    }
  }
  const n = node(s, t.at!);
  say(s, `登頂成功! ${n.alt}m(${names.join('・')})`, t, true);
  s.journal.push({ day: dayOf(s.min), text: `登頂成功 ${teamName(t)} ${clock(s.min)}(${names.join('・')})` });
}

// ---------------- 撤収と結果 ----------------
/** 山に残ったものの重さ(BC以外の地点・張ったテント・取り付けた道具。withTeams なら BCにいない隊の荷も) */
export function garbageKg(s: XState, withTeams = true): number {
  let kg = 0;
  for (const n of s.mountain.nodes) {
    if (n.base) continue;
    const st = s.nodes[n.id]!;
    kg += stockKg(st.stock) + st.tents * X_ITEM_KG.tent;
  }
  for (const e of s.mountain.edges) kg += s.edges[e.id]!.kits * X_ITEM_KG[EDGE_KIT[e.kind]];
  if (withTeams) for (const t of s.teams) if (t.at !== 'BC') kg += stockKg(t.load);
  return Math.round(kg);
}

/** 撤収できるか(全隊がBCにいるか)。forced なら、いない隊員は隊を去る */
export function finishX(s: XState, forced = false): R {
  if (s.phase !== 'run') return { ok: false, error: '作戦中ではない' };
  const out = s.teams.filter((t) => t.at !== 'BC');
  if (out.length && !forced) return { ok: false, error: `まだBCに戻っていない隊がある(${out.map(teamName).join('・')})` };
  const gone: string[] = [];
  for (const t of out) for (const m of teamMembers(s, t)) {
    m.gone = true;
    gone.push(m.name);
  }
  const garbage = garbageKg(s);
  let surplus = stockKg(s.nodes.BC!.stock);
  for (const t of s.teams) if (t.at === 'BC') surplus += stockKg(t.load);
  const sponsorCut = sponsorCutX(s, garbage);
  const sumNames = s.members.filter((m) => m.summit).map((m) => m.name);
  s.journal.push({ day: dayOf(s.min), text: 'BC撤去・作戦終了' });
  s.result = { summit: sumNames.length > 0, summiters: sumNames, days: dayOf(s.min), garbageKg: garbage, surplusKg: Math.round(surplus), sponsorCut, sponsorNext: s.rules.sponsorBase - sponsorCut, gone, journal: [...s.journal] };
  s.phase = 'done';
  return { ok: true };
}

/** 帳簿の確認: 買った数 = 地点 + 隊の荷 + 張ったテント + 取り付けた道具 + 食べた数。ずれを返す(0 なら正しい) */
export function xLedgerGap(s: XState): { food: number; tent: number; rope: number; wall: number } {
  let pack = 0;
  let meal = 0;
  let tent = 0;
  let rope = 0;
  let wall = 0;
  const add = (st: XStock) => {
    pack += st.pack;
    meal += st.meal;
    tent += st.tent;
    rope += st.rope;
    wall += st.wall;
  };
  for (const n of s.mountain.nodes) {
    add(s.nodes[n.id]!.stock);
    tent += s.nodes[n.id]!.tents;
  }
  for (const t of s.teams) add(t.load);
  for (const e of s.mountain.edges) {
    if (EDGE_KIT[e.kind] === 'rope') rope += s.edges[e.id]!.kits;
    else wall += s.edges[e.id]!.kits;
  }
  const food = pack * MEALS_PER_PACK + meal + s.eaten - (s.bought.pack * MEALS_PER_PACK + s.bought.meal);
  return { food, tent: tent - s.bought.tent, rope: rope - s.bought.rope, wall: wall - s.bought.wall };
}
