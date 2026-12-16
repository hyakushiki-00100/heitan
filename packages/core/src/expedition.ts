/**
 * D 登山 v3a: 隊・時刻・地点(俯瞰の地図)・探査→確定→工作・テント・運搬・アタック・回収・撤収・ゴミ。
 * 仕様: docs/d-model-spec.md(手本の仕様の書き起こし)。手本の数値が分かる所は手本に合わせ、
 * 分からない所は「仮」と書いた自作の値を使う。
 * 1刻み=10分。食事は 5:00〜6:00 と 18:00〜19:00(携帯食料を持つ隊だけ)。活動は 6:00 から暗くなるまで。
 */
import { Rng } from './rng';

// ---------------- 物資 ----------------
/** 手本の6種の物資と、食料パックを開けてできる携帯食料。rope=登攀セット、wall=登壁セット、level=整地セット、oxy=酸素ボンベ */
export type XItem = 'pack' | 'meal' | 'tent' | 'rope' | 'wall' | 'level' | 'oxy';
export const X_ITEMS: XItem[] = ['pack', 'meal', 'tent', 'rope', 'wall', 'level', 'oxy'];
/** 計画で買える物(携帯食料は買えない。パックを開けて作る) */
export const X_BUY_ITEMS: XItem[] = ['pack', 'tent', 'rope', 'wall', 'level', 'oxy'];
export const X_ITEM_NAME: Record<XItem, string> = { pack: '食料パック', meal: '携帯食料', tent: 'テント', rope: '登攀セット', wall: '登壁セット', level: '整地セット', oxy: '酸素ボンベ' };
/** 1つの重さ(kg)。手本どおり */
export const X_ITEM_KG: Record<XItem, number> = { pack: 10, meal: 1, tent: 3, rope: 6, wall: 8, level: 5, oxy: 8 };
/** 1つの値段(円)。手本どおり。携帯食料は売っていない */
export const X_ITEM_PRICE: Record<XItem, number> = { pack: 3000, meal: 0, tent: 3000, rope: 3000, wall: 4000, level: 3000, oxy: 15000 };
/** 食料パック1つ = 携帯食料10個(手本どおり) */
export const MEALS_PER_PACK = 10;
/** テント1張に入れる人数(手本どおり) */
export const TENT_CAP = 3;
/** 登攀セット・登壁セット1つで工作できる長さ(m。手本どおり) */
export const KIT_M = 50;
export type XStock = Record<XItem, number>;
export const emptyX = (): XStock => ({ pack: 0, meal: 0, tent: 0, rope: 0, wall: 0, level: 0, oxy: 0 });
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

/** 自作の山「白鷺岳」。南の雪稜(長いが易しい)と西壁(短いが壁)。行き止まり(その先の道がない地点)が2つ: 東のクーロワール・東の氷河 */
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
      E('BC', 'e1', 'snow'),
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
  /** 満腹度 0〜99(手本: 99→0 は BC でじっとしていて4日と3時間) */
  full: number;
  team: string;
  summit: boolean;
  /** 遠征の終わりに BC にいなかった */
  gone?: boolean;
}

export type XOrder =
  | { kind: 'move'; to: string; path: string[]; attack?: boolean }
  /** 探査: at の地点へ行き(path)、そこで探査する。left は探査の残りの刻み */
  | { kind: 'scout'; at: string; path: string[]; left: number }
  | { kind: 'work'; to: string }
  | { kind: 'pitch' }
  | { kind: 'strike' }
  | { kind: 'collect'; to: string }
  /** 運搬: from へ行って items を積み、to へ運んで止まる(荷を置くのは着いてから積み替えで) */
  | { kind: 'carry'; from: string; to: string; items: XStock; path: string[]; loaded: boolean };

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
  /** テントを張る・たたむなど、手が離せない残りの刻み */
  busy: number;
  /** 食事中の残りの刻み(この間は進まない) */
  eating?: number;
  /** 今していること(画面用) */
  doing: string;
  /** halt = 暗くなって道の途中でビバーク(翌朝まで止まる)、push = 強行(夜も行動を続ける) */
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

/** 手本の7種: 快晴/晴/風/曇り/雪/大雪/吹雪 */
export type XWeather = 'clear' | 'sun' | 'wind' | 'cloud' | 'snow' | 'heavy' | 'blizzard';
export const X_WEATHERS: XWeather[] = ['clear', 'sun', 'wind', 'cloud', 'snow', 'heavy', 'blizzard'];
export const X_WEATHER_NAME: Record<XWeather, string> = { clear: '快晴', sun: '晴', wind: '風', cloud: '曇り', snow: '雪', heavy: '大雪', blizzard: '吹雪' };
/** 速さの倍率(仮。並びは手本: 風・雪で遅く、大雪でさらに遅い。吹雪は迷走(v3c)が入るまで動けないことにする) */
const WX_MOVE: Record<XWeather, number> = { clear: 1, sun: 1, wind: 0.8, cloud: 1, snow: 0.8, heavy: 0.5, blizzard: 0 };
const WX_WORK: Record<XWeather, number> = { clear: 1, sun: 1, wind: 0.8, cloud: 0.95, snow: 0.7, heavy: 0.4, blizzard: 0 };
/** 気温の下がり方(℃) */
const WX_COLD: Record<XWeather, number> = { clear: 0, sun: 0, wind: 2, cloud: 1, snow: 3, heavy: 5, blizzard: 8 };

/** 月(3月〜1月。手本どおり)。month は 1〜12 */
export const X_MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1];
/** 月の説明(手本の傾向を自作の文で) */
export const X_MONTH_NOTE: Record<number, string> = {
  3: '天気は変わりやすい。標準的',
  4: '春。天気は安定に向かう',
  5: '暖かくなり、登りやすい',
  6: '天気が安定し、日が長い。いちばん登りやすい',
  7: 'モンスーン。悪天候が多く、雪崩も多い',
  8: 'モンスーンが続く。一年でいちばん暖かい',
  9: '暖かく安定していて、登りやすい',
  10: 'とても安定している。じっくり挑める',
  11: '安定しているが、日が短く動ける時間が短い',
  12: '本格的な冬。天気が厳しい',
  1: '厳冬期。いちばん難しい',
};
/** 月ごとの天気の出やすさ(X_WEATHERS の順。仮。傾向は手本どおり) */
const MONTH_WX: Record<number, number[]> = {
  3: [12, 22, 16, 20, 18, 8, 4],
  4: [16, 26, 14, 18, 16, 6, 4],
  5: [22, 28, 12, 16, 14, 5, 3],
  6: [26, 30, 10, 16, 12, 4, 2],
  7: [5, 12, 8, 25, 28, 16, 6],
  8: [6, 14, 8, 26, 26, 14, 6],
  9: [20, 28, 12, 18, 14, 5, 3],
  10: [30, 30, 12, 14, 9, 3, 2],
  11: [24, 28, 18, 14, 10, 4, 2],
  12: [12, 18, 24, 14, 16, 8, 8],
  1: [8, 14, 28, 12, 18, 10, 10],
};
/** 暗くなる時刻(分。仮。手本: 11月は日が短く、6月は日が長い) */
const MONTH_DARK: Record<number, number> = { 3: 1110, 4: 1140, 5: 1140, 6: 1170, 7: 1170, 8: 1140, 9: 1110, 10: 1080, 11: 1050, 12: 1050, 1: 1050 };
/** 寒さ(℃。冬は下がる。仮) */
const MONTH_COLD: Record<number, number> = { 3: 4, 4: 2, 5: 0, 6: 0, 7: 0, 8: 0, 9: 1, 10: 3, 11: 6, 12: 10, 1: 12 };
export const darkAt = (s: XState): number => MONTH_DARK[s.month] ?? 1110;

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
  /** 来年の協賛金(= sponsor − sponsorCut) */
  sponsorNext: number;
  gone: string[];
  journal: { day: number; text: string }[];
}

export interface XRules {
  /** 隊員積立金(1人。手本どおり) */
  fundPer: number;
  /** 渡航費用(1人。手本どおり) */
  travelPer: number;
  /** 登山料(山ごと。値は仮) */
  fee: number;
  /** 協賛金(今年。値は仮)。何も残さなければ来年も同じだけもらえる */
  sponsor: number;
  /** ゴミ1kgごとに減る来年の協賛金(仮。sponsor で頭打ち) */
  sponsorCutPerKg: number;
  /** 1人が持てる重さ = base + 運搬 × per(仮。手本の式はわからない) */
  capBase: number;
  capPer: number;
}
export const X_RULES: XRules = { fundPer: 100000, travelPer: 16000, fee: 300000, sponsor: 500000, sponsorCutPerKg: 5000, capBase: 10, capPer: 0.4 };

/** 予算の内訳(送料は手本の計算がわからないので入れない) */
export function budgetX(s: XState): { fund: number; sponsor: number; fee: number; travel: number; total: number } {
  const n = s.members.length;
  const fund = s.rules.fundPer * n;
  const travel = s.rules.travelPer * n;
  return { fund, sponsor: s.rules.sponsor, fee: s.rules.fee, travel, total: fund + s.rules.sponsor - s.rules.fee - travel };
}

/** ゴミ kg で減る来年の協賛金(手本: ゴミを残すと協賛金が得られなくなる。減り方は仮) */
export function sponsorCutX(s: XState, kg: number): number {
  return Math.min(s.rules.sponsor, Math.round(kg * s.rules.sponsorCutPerKg));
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
  /** 登る月(1〜12) */
  month: number;
  bought: XStock;
  /** BC に最初から張ってあるテント(買い物とは別。撤去して持って行ける) */
  bcTents: number;
  /** 使えるお金(予算 − 買い物) */
  money: number;
  /** 食べた食数 */
  eaten: number;
  log: XLog[];
  journal: { day: number; text: string }[];
  result: XResult | null;
  nextTeam: number;
  /** 「今日はもう引き上げたい」と言ってきて、返事を待っている隊 */
  asks?: string[];
  /** 探査の結果を報告して、返事を待っている隊(found: 見つけた道。null は見つからなかった) */
  scoutAsks?: { team: string; found: string | null }[];
  /** 携帯食料が切れて腹を空かせ、返事を待っている隊 */
  foodAsks?: string[];
}

const NAMES = ['沢井', '森', '葛西', '早川', '三島', '吉岡', '南', '有村', '桐生', '野口'];

function genWeather(seed: number, month: number, days: number): XWeather[] {
  const rng = new Rng(seed * 31 + month * 7919);
  const w = MONTH_WX[month] ?? MONTH_WX[3]!;
  const sum = w.reduce((a, b) => a + b, 0);
  const out: XWeather[] = [];
  for (let d = 0; d < days + 2; d++) {
    const prev = out[d - 1];
    if (prev && rng.next() < 0.5) {
      out.push(prev);
      continue;
    }
    let v = rng.next() * sum;
    let i = 0;
    while (i < w.length - 1 && v >= w[i]!) v -= w[i++]!;
    out.push(X_WEATHERS[i]!);
  }
  return out;
}

/** 計画で月を選ぶ(天気が選び直しになる) */
export function setMonthX(s: XState, month: number): void {
  if (s.phase !== 'plan' || !X_MONTHS.includes(month)) return;
  s.month = month;
  s.weather = genWeather(s.seed, month, s.mountain.days);
}

export function createExpedition(seed: number, rules: XRules = X_RULES, mountainId = 'shirasagi', month = 5): XState {
  const rng = new Rng(seed);
  const mountain = X_MOUNTAINS.find((m) => m.id === mountainId) ?? X_MOUNTAINS[0]!;
  const r = (lo: number, hi: number) => rng.int(lo, hi);
  const members: XMember[] = NAMES.slice(0, 8).map((name, i) => ({
    id: `m${i + 1}`,
    name,
    stats: { climb: r(35, 65), wall: r(25, 60), scout: r(25, 65), carry: r(35, 70), lead: r(25, 65) },
    hp: 100,
    full: 99,
    team: 't1',
    summit: false,
  }));
  const weather = genWeather(seed, month, mountain.days);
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
    month,
    bought: emptyX(),
    bcTents: Math.ceil(members.length / TENT_CAP),
    money: 0,
    eaten: 0,
    log: [],
    journal: [],
    result: null,
    nextTeam: 1,
  };
  s.money = budgetX(s).total;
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
/** 気温(高いほど寒い。天気と月で下がる) */
export const tempAt = (s: XState, alt: number): number => Math.round(30 - (alt / 1000) * 6.5 - WX_COLD[weatherToday(s)] - (MONTH_COLD[s.month] ?? 0));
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
/** 道の長さ(m。高さも含めた斜めの長さ) */
export const edgeRouteM = (s: XState, e: XEdge): number => Math.hypot(edgeLen(s, e), node(s, e.b).alt - node(s, e.a).alt);
/** 工作に使う道具の数(手本: 1セットで50m) */
export const edgeKitNeed = (s: XState, e: XEdge): number => Math.max(1, Math.ceil(edgeRouteM(s, e) / KIT_M));
export const memberCap = (s: XState, m: XMember): number => s.rules.capBase + m.stats.carry * s.rules.capPer;
export const teamMembers = (s: XState, t: XTeam): XMember[] => t.members.map((id) => member(s, id));
export const teamCap = (s: XState, t: XTeam): number => Math.round(teamMembers(s, t).reduce((a, m) => a + (m.hp > 0 ? memberCap(s, m) : 0), 0));
export const teamKg = (t: XTeam): number => Math.round(stockKg(t.load) * 10) / 10;
const down = (s: XState, t: XTeam): boolean => teamMembers(s, t).some((m) => m.hp <= 0);
const avgStat = (s: XState, t: XTeam, k: XStat): number => {
  const ms = teamMembers(s, t);
  return ms.length ? ms.reduce((a, m) => a + m.stats[k], 0) / ms.length : 0;
};

/** 隊の登壁 = いちばん登壁の高い1人の値(手本: wiki「隊員の合計ではなく、いちばん高い1人で決まる」) */
export const teamWall = (s: XState, t: XTeam): number => Math.max(0, ...teamMembers(s, t).filter((m) => m.hp > 0).map((m) => m.stats.wall));
export const teamScout = (s: XState, t: XTeam): number => Math.round(avgStat(s, t, 'scout'));
/**
 * 隊の速度(手本: 隊の能力として数字で出る。チュートリアルの目安「2000以下にならないように」)。
 * 式と大きさは仮: 平らな道を歩く速さを、空荷の標準的な隊で約3000、上限まで積むと半分になるように合わせた
 */
export function teamSpeed(s: XState, t: XTeam): number {
  const hurt = down(s, t) ? 0.4 : teamMembers(s, t).some((m) => m.hp < 25) ? 0.65 : 1;
  return Math.round(3000 * (0.7 + avgStat(s, t, 'climb') / 200) * hurt * loadFactor(s, t));
}

/** 荷の重さによる速さ(上限を超えると 0) */
export function loadFactor(s: XState, t: XTeam): number {
  const cap = teamCap(s, t);
  const kg = teamKg(t);
  if (cap <= 0 || kg > cap) return 0;
  return 1 - (0.5 * kg) / cap;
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
  const stat = e.kind === 'wall' ? teamWall(s, t) : avgStat(s, t, 'climb');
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
  return X_BUY_ITEMS.reduce((a, k) => a + buy[k] * X_ITEM_PRICE[k], 0);
}
/** 自動設定の買い物。食料は手本の自動設定と同じ「人数 × 作戦可能日数 × 1日2食」。道具は南の雪稜の工作の分 + 予備(仮) */
export function suggestBuyX(s: XState): XStock {
  const n = s.members.length;
  const south = ['BC-n1', 'n1-n2', 'n2-n3', 'n3-n4', 'n4-n5', 'n5-n6', 'n6-S'].map((id) => s.mountain.edges.find((e) => e.id === id)).filter((e): e is XEdge => !!e);
  const rope = south.filter((e) => EDGE_KIT[e.kind] === 'rope').reduce((a, e) => a + edgeKitNeed(s, e), 0);
  const wall = south.filter((e) => EDGE_KIT[e.kind] === 'wall').reduce((a, e) => a + edgeKitNeed(s, e), 0);
  return { ...emptyX(), pack: Math.ceil((n * s.mountain.days * 2) / MEALS_PER_PACK), tent: 6, rope: rope + 4, wall: wall + 2 };
}
export function startExpedition(s: XState, buy: XStock): { ok: boolean; error?: string } {
  if (s.phase !== 'plan') return { ok: false, error: 'もう出発している' };
  if (X_ITEMS.some((k) => buy[k] < 0 || !Number.isInteger(buy[k]))) return { ok: false, error: '数が正しくない' };
  if (buy.meal > 0) return { ok: false, error: '携帯食料は買えない(食料パックを開けて作る)' };
  const cost = planCostX(buy);
  if (cost > s.money) return { ok: false, error: `お金が足りない(${cost} / ${s.money})` };
  s.money -= cost;
  s.bought = { ...buy };
  s.nodes.BC!.stock = { ...buy };
  s.nodes.BC!.tents = s.bcTents;
  s.nodes.BC!.seen = true;
  s.nodes.BC!.visited = true;
  reveal(s, 'BC');
  s.teams = [{ id: 't1', n: 1, leader: bestLeader(s, s.members.map((m) => m.id)), members: s.members.map((m) => m.id), load: emptyX(), at: 'BC', pos: null, order: null, home: 'BC', busy: 0, doing: '待機' }];
  s.nextTeam = 2;
  s.phase = 'run';
  s.journal.push({ day: 1, text: `BC設営(${node(s, 'BC').alt}m)・登山開始` });
  say(s, `${s.mountain.name}のBCに着いた(${s.month}月)。隊を分けて探査に出そう`, undefined, true);
  return { ok: true };
}

/** 地点に着いた(そこから出る道は、探査して見つけるまで分からない) */
function reveal(s: XState, nid: string): void {
  s.nodes[nid]!.visited = true;
  s.nodes[nid]!.seen = true;
}

/** シード付きの乱数を1つ引く(状態は s に残す) */
function roll(s: XState): number {
  const r = new Rng(s.rngState);
  const v = r.next();
  s.rngState = r.state;
  return v;
}

// ---------------- 編成・積み替え ----------------
/** テントの設営・撤去、食料パックの開封の最中で手が離せない */
export const xTied = (t: XTeam): boolean => t.busy > 0 && (t.order?.kind === 'pitch' || t.order?.kind === 'strike');
const idle = (t: XTeam): boolean => t.at !== null && t.order === null && !xTied(t);

/**
 * 統率で決まる、率いられる人数の上限(手本: 隊の画面に「人数/上限」が出る。上限を超える人数の隊は編成できない。2026-12-16 ユーザー確認)。
 * 式は仮(手本の式はわからない): 統率25で4人、65で8人
 */
export const leadCap = (m: XMember): number => 2 + Math.floor(m.stats.lead / 10);
export const teamLeadCap = (s: XState, t: XTeam): number => leadCap(member(s, t.leader));
/** 編成できる隊: 地点にいて、命令を実行していない(移動中・作業中は編成できない。2026-12-16 ユーザー確認) */
export const canForm = (t: XTeam): boolean => idle(t);
/** いちばん統率の高い隊員 */
const bestLeader = (s: XState, ids: string[]): string => ids.reduce((a, b) => (member(s, b).stats.lead > member(s, a).stats.lead ? b : a));

/** 隊員を抜き出して新しい隊を作る。リーダーは抜き出した中で統率がいちばん高い人(後で変えられる) */
export function newTeam(s: XState, fromTeam: string, memberIds: string[]): { ok: boolean; error?: string; team?: XTeam } {
  const src = team(s, fromTeam);
  if (!src || !canForm(src)) return { ok: false, error: '移動中・作業中の隊は編成できない' };
  if (!memberIds.length || memberIds.some((id) => !src.members.includes(id))) return { ok: false, error: '隊員の指定が正しくない' };
  if (memberIds.length >= src.members.length) return { ok: false, error: '全員を抜くと元の隊と同じになる' };
  const leader = bestLeader(s, memberIds);
  if (memberIds.length > leadCap(member(s, leader))) return { ok: false, error: `統率が足りない(${member(s, leader).name}が率いられるのは${leadCap(member(s, leader))}人まで)` };
  const t: XTeam = { id: `t${s.nextTeam}`, n: s.nextTeam, leader, members: [...memberIds], load: emptyX(), at: src.at, pos: null, order: null, home: src.home, busy: 0, doing: '待機' };
  s.nextTeam++;
  src.members = src.members.filter((id) => !memberIds.includes(id));
  if (!src.members.includes(src.leader)) src.leader = bestLeader(s, src.members);
  for (const id of memberIds) member(s, id).team = t.id;
  s.teams.push(t);
  return { ok: true, team: t };
}

/**
 * 隊員を、同じ地点で止まっている別の隊へ移す(キャンプでも、キャンプでない地点でもよい)。
 * 移す先の隊が統率の上限に達していたら移せない。最後の1人を移すと元の隊はなくなり、荷は移す先の隊へ
 */
export function moveMember(s: XState, memberId: string, toTeam: string): { ok: boolean; error?: string } {
  const m = member(s, memberId);
  const src = team(s, m.team);
  const dst = team(s, toTeam);
  if (!src || !dst || src === dst) return { ok: false, error: '隊の指定が正しくない' };
  if (!canForm(src) || !canForm(dst)) return { ok: false, error: '移動中・作業中の隊は編成できない' };
  if (src.at !== dst.at) return { ok: false, error: '同じ地点にいる隊どうしだけ' };
  if (dst.members.length + 1 > teamLeadCap(s, dst)) return { ok: false, error: `${teamName(dst)}は統率の上限(${teamLeadCap(s, dst)}人)に達している` };
  src.members = src.members.filter((id) => id !== memberId);
  dst.members.push(memberId);
  m.team = dst.id;
  if (!src.members.length) {
    addStock(dst.load, src.load);
    s.teams = s.teams.filter((t) => t !== src);
  } else if (src.leader === memberId) src.leader = bestLeader(s, src.members);
  return { ok: true };
}

/** リーダーを変える。新しいリーダーの統率で今の人数を率いられないと変えられない */
export function setLeader(s: XState, teamId: string, memberId: string): { ok: boolean; error?: string } {
  const t = team(s, teamId);
  if (!t || !t.members.includes(memberId)) return { ok: false, error: '隊員の指定が正しくない' };
  if (!canForm(t)) return { ok: false, error: '移動中・作業中の隊は編成できない' };
  const m = member(s, memberId);
  if (leadCap(m) < t.members.length) return { ok: false, error: `${m.name}の統率では${leadCap(m)}人までしか率いられない` };
  t.leader = memberId;
  return { ok: true };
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
  // 道の途中なら、今いる道のどちらかの端へ向かう(今いる道は、探査中でも歩いて戻れる)。
  // path には、今の道の端より先の地点だけを入れる
  let start = t.at;
  let flip = false;
  let path: string[] | null = null;
  if (!start && t.pos) {
    const fwd = t.pos.to === to ? [] : pathTo(s, t, t.pos.to, to, attack);
    const back = t.pos.from === to ? [] : pathTo(s, t, t.pos.from, to, attack);
    // 探査で行き先が分かっていない道は、先へは抜けられない(戻るだけ)
    const fwdOk = fwd !== null && s.edges[t.pos.edge]!.know !== 'unknown';
    flip = back !== null && (!fwdOk || (t.pos.t < 0.5 && t.pos.to !== to));
    start = flip ? t.pos.from : t.pos.to;
    path = flip ? back : fwdOk ? fwd : null;
  } else if (start) path = start === to ? [] : pathTo(s, t, start, to, attack);
  if (!start) return { ok: false, error: '今は命令できない' };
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

/** 探査にかかる刻み(仮: 2時間。手本の長さはわからない) */
export const SCOUT_TICKS = 12;

/**
 * 探査: 隊を at の地点へ向かわせ、そこで探査させる(手本: 探索指示→隊移動→探索開始→結果報告)。
 * 結果は「道を1本見つけた」か「見つからなかった」。隊は探査を始めた地点に残る
 */
export function orderScout(s: XState, teamId: string, at: string): R {
  const t = team(s, teamId);
  if (!ready(s, t) || !t.at) return { ok: false, error: '地点で止まっている隊だけ' };
  if (down(s, t)) return { ok: false, error: '倒れた隊員がいる' };
  if (!s.nodes[at]?.seen) return { ok: false, error: '見つけている地点からだけ探査できる' };
  const path = at === t.at ? [] : pathTo(s, t, t.at, at);
  if (!path) return { ok: false, error: 'そこへ行ける道がない' };
  t.order = { kind: 'scout', at, path, left: SCOUT_TICKS };
  t.doing = at === t.at ? '探査' : `${node(s, at).base ? 'BC' : node(s, at).name}へ行って探査`;
  dropAsk(s, t.id);
  return { ok: true };
}

/** 探査の結果を決める。見つかる見込みは探査の能力と天気で変わり、その地点の道を出し尽くすと見つからない(式は仮) */
function scoutResult(s: XState, t: XTeam, at: string): void {
  const cands = edgesOf(s, at).filter((e) => s.edges[e.id]!.know === 'unknown');
  const p = Math.min(0.9, 0.2 + avgStat(s, t, 'scout') / 100) * WX_WORK[weatherToday(s)];
  const here = node(s, at).base ? 'BC' : node(s, at).name;
  t.order = null;
  t.doing = '探査の報告';
  if (!cands.length || roll(s) >= p) {
    s.scoutAsks = [...(s.scoutAsks ?? []), { team: t.id, found: null }];
    say(s, `${here}から探査したが、ルートを見つけられなかった`, t, true);
    return;
  }
  const e = cands[Math.floor(roll(s) * cands.length)]!;
  s.edges[e.id]!.know = 'scouted';
  const to = node(s, other(e, at));
  s.nodes[to.id]!.seen = true;
  s.scoutAsks = [...(s.scoutAsks ?? []), { team: t.id, found: e.id }];
  say(s, `${here}から${to.name}(${to.alt}m)へのルートを見つけた。${EDGE_NAME[e.kind]}、約${Math.round(edgeRouteM(s, e))}m。${to.campMax ? `テントは${to.campMax}張まで張れそうだ` : 'テントを張れる場所はなさそうだ'}`, t, true);
}

/** 探査の報告への返事(手本の3つ) */
export type XScoutReply = 'ahead' | 'again' | 'home';
export const X_SCOUT_REPLY: Record<XScoutReply, string> = {
  ahead: '引き続き前方の探査を続けよ',
  again: '他のルートは検討できないか?',
  home: '探査を終えて、帰還せよ',
};
const dropAsk = (s: XState, id: string): void => {
  s.scoutAsks = (s.scoutAsks ?? []).filter((a) => a.team !== id);
};
export function answerScout(s: XState, teamId: string, r: XScoutReply): R {
  const ask = (s.scoutAsks ?? []).find((a) => a.team === teamId);
  const t = team(s, teamId);
  if (!ask || !t || !t.at) return { ok: false, error: '報告していない隊' };
  if (r === 'ahead') {
    if (!ask.found) return { ok: false, error: '見つけたルートがない' };
    return orderScout(s, teamId, other(edge(s, ask.found), t.at));
  }
  if (r === 'again') return orderScout(s, teamId, t.at);
  dropAsk(s, teamId);
  if (t.at === t.home) {
    t.doing = '待機';
    return { ok: true };
  }
  return orderMove(s, teamId, t.home);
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

/** 運搬で運べる物(携帯食料は運搬では運べない。手本どおり) */
export const X_CARRY_ITEMS: XItem[] = X_ITEMS.filter((k) => k !== 'meal');
const placeName = (s: XState, id: string): string => (node(s, id).base ? 'BC' : node(s, id).name);

/**
 * 運搬(手本: 命令で決めるのは どこから・どこへ・何をいくつ積むか。行き先に着いたら止まって次の指示を待つ。
 * 荷を置く数は、着いてから積み替えで入れる。2026-12-16 ユーザー確認)
 */
export function orderCarry(s: XState, teamId: string, from: string, to: string, items: Partial<XStock>): R {
  const t = team(s, teamId);
  if (!ready(s, t) || !t.at) return { ok: false, error: '地点で止まっている隊だけ' };
  if (down(s, t)) return { ok: false, error: '倒れた隊員がいる' };
  if (from === to) return { ok: false, error: '積む地点と行き先が同じ' };
  if (node(s, to).summit) return { ok: false, error: '頂上へはアタックでしか行けない' };
  const want = emptyX();
  for (const k of X_CARRY_ITEMS) want[k] = Math.max(0, Math.floor(items[k] ?? 0));
  if ((items.meal ?? 0) > 0) return { ok: false, error: '携帯食料は運搬では運べない' };
  if (!X_CARRY_ITEMS.some((k) => want[k] > 0)) return { ok: false, error: '積む物を決める' };
  for (const k of X_CARRY_ITEMS) if (want[k] > s.nodes[from]!.stock[k]) return { ok: false, error: `${placeName(s, from)}に${X_ITEM_NAME[k]}が${want[k]}つない` };
  if (teamKg(t) + stockKg(want) > teamCap(s, t) + 1e-9) return { ok: false, error: `重すぎて持てない(${Math.round(teamKg(t) + stockKg(want))} / ${teamCap(s, t)}kg)` };
  const p1 = from === t.at ? [] : pathTo(s, t, t.at, from);
  if (!p1) return { ok: false, error: `${placeName(s, from)}へ行ける道がない` };
  if (!pathTo(s, t, from, to)) return { ok: false, error: `${placeName(s, to)}へ行ける道がない` };
  t.order = { kind: 'carry', from, to, items: want, path: p1, loaded: false };
  t.doing = `運搬(${placeName(s, from)}→${placeName(s, to)})`;
  return { ok: true };
}

/** 分かっている道を1刻み歩く。道順の終わりに着いたら true */
function walkStep(s: XState, t: XTeam, path: string[], dt: number): boolean {
  if (!t.pos) {
    const nx = path.shift();
    if (!nx) return true;
    const e = edgeBetween(s, t.at!, nx)!;
    t.pos = { edge: e.id, from: t.at!, to: nx, t: 0 };
    t.at = null;
  }
  const e = edge(s, t.pos.edge);
  const h = edgeHours(s, t, e, t.pos.from);
  if (!Number.isFinite(h)) {
    t.doing = loadFactor(s, t) <= 0 ? '重すぎて動けない' : '動けない';
    return false;
  }
  t.pos.t += dt / h;
  if (t.pos.t >= 1) {
    t.at = t.pos.to;
    t.pos = null;
    reveal(s, t.at);
    return path.length === 0;
  }
  return false;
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
  t.night = t.night === 'push' ? undefined : t.night;
  s.asks = (s.asks ?? []).filter((id) => id !== teamId);
  // 道の途中で止めると、そこで待つ(探査・回収の途中なら、その道はまだ分からない・回収していないまま)
  t.order = null;
  t.doing = t.pos ? '道の途中で待機' : '待機';
}

// ---------------- 1刻み(10分) ----------------
const DAY_START = 6 * 60;
/** 食事の時刻(手本: 5:00〜6:00 と 18:00〜19:00) */
const MEALS = [5 * 60, 18 * 60];
const MEAL_TICKS = 6;
/** 行動中の隊が「今日はもう引き上げたい」と言ってくる時刻(仮。手本: 昼過ぎに渋りだす) */
const ASK_AT = 16 * 60;
/** 満腹度: 1食で戻る量・1時間に減る量(仮。手本: じっとしていて 99→0 が 4日と3時間 ≒ 1時間に1) */
const FULL_MEAL = 50;
const FULL_REST = 1;
const FULL_ACTIVE = 2;

/** 10分進める */
export function tickX(s: XState): void {
  if (s.phase !== 'run') return;
  s.min += 10;
  const hm = s.min % 1440;
  // 別の命令を受けた隊の、探査の報告への返事待ちは消す
  if (s.scoutAsks?.length) s.scoutAsks = s.scoutAsks.filter((a) => team(s, a.team)?.order === null);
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
  if (hm === DAY_START) for (const t of s.teams) if (t.night === 'halt') t.night = undefined;
  if (MEALS.includes(hm)) for (const t of s.teams) eat(s, t);
  if (hm % 60 === 0) askFood(s);
  if (hm === ASK_AT) askRetreat(s);
  const dark = darkAt(s);
  if (hm === dark) {
    for (const t of s.teams) {
      if (t.night === 'push' || !t.order) continue;
      if (t.pos) {
        t.night = 'halt';
        t.doing = 'ビバーク';
        say(s, '暗くなったので、その場でビバークする(明日の朝に続ける)', t, true);
      }
    }
    s.asks = [];
  }
  const day = hm >= DAY_START && hm < dark;
  for (const t of [...s.teams]) {
    const halted = t.night === 'halt';
    const pushing = t.night === 'push' && !day;
    const moving = (day && !halted) || pushing;
    const eatingNow = (t.eating ?? 0) > 0;
    if (eatingNow) t.eating!--;
    else if (moving) act(s, t, pushing ? NIGHT_SPEED : 1);
    if (t.night === 'push' && !t.order && t.busy === 0) t.night = undefined;
    body(s, t, (day || pushing) && !eatingNow, halted, pushing);
  }
}

/** 夜の行動は遅い(仮。手本: 日が落ちると行動速度がさらに落ちる) */
const NIGHT_SPEED = 0.5;

/** 行動中(移動・探査・工作・回収)で、帰還先にいない隊が「引き上げたい」と言ってくる */
function askRetreat(s: XState): void {
  s.asks = s.teams.filter((t) => t.order && t.order.kind !== 'pitch' && t.order.kind !== 'strike' && !t.night && !(t.order.kind === 'move' && t.order.to === t.home)).map((t) => t.id);
  for (const id of s.asks) say(s, '今日はもう遅いので、引き上げたい', team(s, id), true);
}

/** retreat = 撤退させる(帰還先へ戻る。暗くなれば途中でビバーク)、push = 強行させる(暗くなっても遅い足で続ける) */
export type XDuskChoice = 'retreat' | 'push';
export const X_DUSK_NAME: Record<XDuskChoice, string> = { retreat: '撤退させる', push: '強行させる' };

/** 「引き上げたい」に答える。答えないままなら今の行動を続け、暗くなったらビバークする */
export function answerDusk(s: XState, teamId: string, c: XDuskChoice): R {
  const t = team(s, teamId);
  if (!t || !(s.asks ?? []).includes(teamId)) return { ok: false, error: '問いかけていない隊' };
  s.asks = s.asks!.filter((id) => id !== teamId);
  if (c === 'push') {
    t.night = 'push';
    say(s, '強行する(暗くなっても進む。遅く、疲れる)', t);
    return { ok: true };
  }
  t.order = null;
  if (t.at === t.home) {
    t.doing = '待機';
    say(s, '行動を切り上げた', t);
    return { ok: true };
  }
  if (orderMove(s, t.id, t.home).ok) say(s, `撤退して${node(s, t.home).base ? 'BC' : node(s, t.home).name}へ戻る`, t);
  else {
    t.doing = t.pos ? '道の途中で待機' : '待機';
    say(s, '帰還先へ戻る道がない。ここで待つ', t, true);
  }
  return { ok: true };
}

/** 食事: 携帯食料を持つ隊だけが、その場で食べる。テントで待機中ならキャンプの携帯食料を先に食べる。
 *  食べる物がない隊員は食べない(パックは自動では開けない)。食事は1時間かかる */
function eat(s: XState, t: XTeam): void {
  const at = t.at;
  // テントのあるキャンプ(BC を含む)で待機中なら、キャンプの携帯食料を先に食べ、なければキャンプの食料パックを開けて食べる
  const waiting = !!at && !t.order && (s.nodes[at]!.tents > 0 || node(s, at).base === true);
  const st = waiting ? s.nodes[at!]!.stock : null;
  let ate = 0;
  let opened = 0;
  for (const m of teamMembers(s, t)) {
    if (st && st.meal <= 0 && st.pack > 0) {
      st.pack--;
      st.meal += MEALS_PER_PACK;
      opened++;
    }
    if (st && st.meal > 0) st.meal--;
    else if (t.load.meal > 0) t.load.meal--;
    else continue;
    s.eaten++;
    ate++;
    m.full = Math.min(99, m.full + FULL_MEAL);
  }
  if (ate) t.eating = MEAL_TICKS;
  if (opened) say(s, `キャンプの食料パックを${opened}つ開けて食べた`, t);
}

/** 空腹(満腹度がこれ未満)。携帯食料を持たず食料パックを持つ隊は「食料パックから食べてくれ」を待つ(値は仮) */
const HUNGRY = 15;
function askFood(s: XState): void {
  for (const t of s.teams) {
    if ((s.foodAsks ?? []).includes(t.id) || (t.eating ?? 0) > 0 || t.load.meal > 0) continue;
    const waiting = !!t.at && !t.order && (s.nodes[t.at]!.tents > 0 || node(s, t.at).base === true);
    if (waiting) continue;
    if (!teamMembers(s, t).some((m) => m.full < HUNGRY)) continue;
    const packs = t.load.pack + (t.at ? s.nodes[t.at]!.stock.pack : 0);
    s.foodAsks = [...(s.foodAsks ?? []), t.id];
    say(s, packs ? '携帯食料が切れて、腹が減って力が出ない' : '携帯食料も食料パックもなく、腹が減って力が出ない', t, true);
  }
}
/** 「食料パックから食べてくれ」: 隊の荷(なければ、いる地点)の食料パックを開けて全員が食べる。食べ終わるまで止まる */
export function answerFood(s: XState, teamId: string, eatPack: boolean): R {
  const t = team(s, teamId);
  if (!t || !(s.foodAsks ?? []).includes(teamId)) return { ok: false, error: '問いかけていない隊' };
  if (!eatPack) {
    s.foodAsks = s.foodAsks!.filter((id) => id !== teamId);
    return { ok: true };
  }
  const src = t.load.pack > 0 ? t.load : t.at && s.nodes[t.at]!.stock.pack > 0 ? s.nodes[t.at]!.stock : null;
  if (!src) return { ok: false, error: '食料パックを持っていない' };
  s.foodAsks = s.foodAsks!.filter((id) => id !== teamId);
  let ate = 0;
  for (const m of teamMembers(s, t)) {
    if (src.meal <= 0) {
      if (src.pack <= 0) break;
      src.pack--;
      src.meal += MEALS_PER_PACK;
    }
    src.meal--;
    s.eaten++;
    ate++;
    m.full = Math.min(99, m.full + FULL_MEAL);
  }
  // 開けた残りは携帯食料として隊が持つ
  if (src !== t.load) {
    t.load.meal += src.meal;
    src.meal = 0;
  }
  if (ate) t.eating = MEAL_TICKS;
  say(s, '食料パックを開けて食べた', t);
  return { ok: true };
}

/** 体力: 動く・働くと減り、夜にテントで寝ると戻る */
function body(s: XState, t: XTeam, day: boolean, halted = false, pushing = false): void {
  const at = t.at ? node(s, t.at) : null;
  const alt = at ? at.alt : (node(s, t.pos!.from).alt + node(s, t.pos!.to).alt) / 2;
  const high = Math.max(0, (alt - 5500) / 500) * 0.4;
  const cap = teamCap(s, t);
  const loadR = cap > 0 ? teamKg(t) / cap : 0;
  // テントに入れる人数(1張3人。同じ地点の隊で分ける。BC も同じ)
  let tentOk = false;
  if (at) {
    const room = s.nodes[at.id]!.tents * TENT_CAP;
    const before = s.teams.filter((o) => o.at === at.id && s.teams.indexOf(o) < s.teams.indexOf(t)).reduce((a, o) => a + o.members.length, 0);
    tentOk = before + t.members.length <= room;
  }
  const active = day && !halted && (t.busy > 0 || (t.order !== null && WX_MOVE[weatherToday(s)] > 0));
  for (const m of teamMembers(s, t)) {
    let dh: number;
    if (day) {
      dh = active ? -(1.4 + 0.8 * loadR + high) - (pushing ? NIGHT_COST : 0) : at?.base && tentOk ? 2 : tentOk ? 0.5 : -0.5 - high;
    } else {
      dh = at?.base && tentOk ? 5 : tentOk ? 3.5 - high * 0.5 : -1 - high;
    }
    // 満腹度が減る。ひどく空腹だと BC にいても体力が落ちる(手本どおり。量は仮)
    m.full = Math.max(0, m.full - (active ? FULL_ACTIVE : FULL_REST) / 6);
    if (m.full <= 0) dh -= 4;
    else if (m.full < 15) dh -= 1.5;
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
    t.doing = `${X_WEATHER_NAME[weatherToday(s)]}で動けない`;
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
  if (o.kind === 'scout') {
    // 探査する地点まで、分かっている道を歩く
    if (t.pos || o.path.length) {
      if (!t.pos) {
        const nx = o.path.shift()!;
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
      t.doing = `${node(s, o.at).base ? 'BC' : node(s, o.at).name}へ行って探査`;
      t.pos.t += dt / h;
      if (t.pos.t >= 1) {
        t.at = t.pos.to;
        t.pos = null;
        reveal(s, t.at);
      }
      return;
    }
    t.doing = '探査中';
    o.left -= speed;
    if (o.left <= 0) scoutResult(s, t, o.at);
    return;
  }
  if (o.kind === 'carry') {
    t.doing = `運搬(${placeName(s, o.from)}→${placeName(s, o.to)})`;
    if (!o.loaded) {
      if (t.at !== o.from && !walkStep(s, t, o.path, dt)) return;
      if (t.at !== o.from) return;
      // 積む(ほかの隊が先に持って行っていれば、ある分だけ。重すぎる分は積まない)
      const st = s.nodes[o.from]!.stock;
      const short: string[] = [];
      for (const k of X_CARRY_ITEMS) {
        const fit = Math.floor((teamCap(s, t) - teamKg(t)) / X_ITEM_KG[k] + 1e-9);
        const n = Math.max(0, Math.min(o.items[k], st[k], fit));
        if (n < o.items[k]) short.push(`${X_ITEM_NAME[k]}${o.items[k] - n}`);
        st[k] -= n;
        t.load[k] += n;
      }
      if (short.length) say(s, `${placeName(s, o.from)}で積めなかった物がある(${short.join('・')})`, t, true);
      o.loaded = true;
      o.path = pathTo(s, t, o.from, o.to) ?? [];
      if (!o.path.length) {
        t.order = null;
        t.doing = '待機';
        say(s, `${placeName(s, o.to)}へ行ける道がない`, t, true);
      }
      return;
    }
    if (!walkStep(s, t, o.path, dt)) return;
    t.order = null;
    t.doing = '待機';
    say(s, `運搬: ${placeName(s, o.to)}に着いた。荷を置く数は積み替えで決める`, t, true);
    return;
  }
  if (o.kind === 'collect') {
    if (!t.pos) {
      const e = edgeBetween(s, t.at!, o.to)!;
      t.pos = { edge: e.id, from: t.at!, to: o.to, t: 0 };
      t.at = null;
    }
    const e = edge(s, t.pos.edge);
    const h = edgeHours(s, t, e, t.pos.from);
    if (!Number.isFinite(h)) {
      t.doing = '動けない';
      return;
    }
    t.pos.t += dt / h;
    if (t.pos.t >= 1) {
      t.at = t.pos.to;
      t.pos = null;
      reveal(s, t.at);
      const es = s.edges[e.id]!;
      const kit = EDGE_KIT[e.kind];
      const free = Math.floor((teamCap(s, t) - teamKg(t)) / X_ITEM_KG[kit]);
      const take = Math.max(0, Math.min(es.kits, free));
      es.kits -= take;
      t.load[kit] += take;
      if (es.kits === 0) es.prog = 0;
      say(s, es.kits ? `${X_ITEM_NAME[kit]}を${take}つ回収した(重くて${es.kits}つ残した)` : `${X_ITEM_NAME[kit]}を${take}つ回収した`, t, true);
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
    if (st.tents === 1 && !n.base) s.journal.push({ day: dayOf(s.min), text: `${n.name}にキャンプ設営(${n.alt}m)` });
    say(s, `${n.name}にテントを張った(${st.tents}/${n.campMax}張)`, t, true);
  } else if (o.kind === 'strike') {
    st.tents--;
    t.load.tent++;
    if (st.tents === 0 && !n.base) s.journal.push({ day: dayOf(s.min), text: `${n.name}のキャンプ撤去` });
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

/** 撤収する。全隊が BC にいないとできない(手本どおり)。forced はシーズン切れのときだけ(いない隊員は隊を去る) */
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
  // 余剰: BC に持ち帰った使い残し(BC に最初からあったテントの分は数えない)
  let surplus = stockKg(s.nodes.BC!.stock) + (s.nodes.BC!.tents - s.bcTents) * X_ITEM_KG.tent;
  for (const t of s.teams) if (t.at === 'BC') surplus += stockKg(t.load);
  surplus = Math.max(0, surplus);
  const sponsorCut = sponsorCutX(s, garbage);
  const sumNames = s.members.filter((m) => m.summit).map((m) => m.name);
  s.journal.push({ day: dayOf(s.min), text: 'BC撤去・作戦終了' });
  s.result = { summit: sumNames.length > 0, summiters: sumNames, days: dayOf(s.min), garbageKg: garbage, surplusKg: Math.round(surplus), sponsorCut, sponsorNext: s.rules.sponsor - sponsorCut, gone, journal: [...s.journal] };
  s.phase = 'done';
  return { ok: true };
}

/** 帳簿の確認: 買った数 = 地点 + 隊の荷 + 張ったテント + 取り付けた道具 + 食べた数。ずれを返す(0 なら正しい) */
export function xLedgerGap(s: XState): { food: number; tent: number; rope: number; wall: number; level: number; oxy: number } {
  const sum = emptyX();
  let tent = 0;
  const add = (st: XStock) => {
    for (const k of X_ITEMS) sum[k] += st[k];
  };
  for (const n of s.mountain.nodes) {
    add(s.nodes[n.id]!.stock);
    tent += s.nodes[n.id]!.tents;
  }
  for (const t of s.teams) add(t.load);
  for (const e of s.mountain.edges) sum[EDGE_KIT[e.kind]] += s.edges[e.id]!.kits;
  const food = sum.pack * MEALS_PER_PACK + sum.meal + s.eaten - (s.bought.pack * MEALS_PER_PACK + s.bought.meal);
  return { food, tent: sum.tent + tent - s.bought.tent - s.bcTents, rope: sum.rope - s.bought.rope, wall: sum.wall - s.bought.wall, level: sum.level - s.bought.level, oxy: sum.oxy - s.bought.oxy };
}
