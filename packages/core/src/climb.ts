/**
 * 登山遠征(D 登山の試作 2版)。手本の仕組みの考え方(隊員の募集と選抜・山とルートの選択・偵察→工作→設営→荷上げ→登頂→撤収・
 * 能力の細かい隊員の育成・天候・残置物資の罰金)だけを借り、山・ルート・隊員の名前と画面は自作する(CLAUDE.md §7)。
 *
 * - 計画: 応募者から隊員を登録 → 山とルートを選ぶ → 連れて行く隊員を選ぶ → 食料と資材を買う
 * - 作戦: 1日ずつ進む。隊員ごとに指示を出しておくと、変えるまで毎日続ける
 * - 道は区間ごとに「未偵察 → 偵察済み → 工作済み」。区間の地形で、効く能力(登攀・登壁)と危険(突風・雪崩・滑落)が違う
 * - 状態: 体力(行動で減り、休むと戻る)・満腹(食べないと減る)・士気(飢えや仲間を失うと下がる)
 * - 無理な登頂・雪崩・滑落・凍傷では重傷で、シーズン終わりにBCへ戻れないと遭難で、隊を去る(人は死なない。引退)
 * - 使った能力が伸び、経験でLVが上がる。登録隊員は次の年へ持ち越す
 * 描画は知らない。同じシードなら同じ展開になる。
 */
import { Rng } from './rng';

export type Weather = 'sun' | 'cloud' | 'snow' | 'wind';
export const WEATHER_NAME: Record<Weather, string> = { sun: '晴', cloud: '曇', snow: '雪', wind: '強風' };

/** 物資: 食料・テント(設営)・登攀セット(雪原・稜線・雪溝・岩峰の工作)・登壁セット(壁の工作) */
export type Item = 'food' | 'tent' | 'rope' | 'wallkit';
export const ITEMS: Item[] = ['food', 'tent', 'rope', 'wallkit'];
export const ITEM_NAME: Record<Item, string> = { food: '食料', tent: 'テント', rope: '登攀セット', wallkit: '登壁セット' };
/** 単価(千円)と重さ(kg) */
export const ITEM_PRICE: Record<Item, number> = { food: 1, tent: 3, rope: 3, wallkit: 4 };
export const ITEM_WEIGHT: Record<Item, number> = { food: 3, tent: 3, rope: 6, wallkit: 8 };
export type Stock = Record<Item, number>;
const emptyStock = (): Stock => ({ food: 0, tent: 0, rope: 0, wallkit: 0 });
const stockSum = (x: Stock) => ITEMS.reduce((a, k) => a + x[k], 0);

export type SegKind = 'snow' | 'ridge' | 'wall' | 'couloir' | 'pinnacle' | 'summit';
/** 地形ごとの性質: 名前・効く能力・工作1日の資材・危険 */
export const SEG_INFO: Record<SegKind, { name: string; stat: 'climb' | 'wall'; kit: Item; gear: number; windy: boolean; avalanche: boolean; slip: boolean }> = {
  snow: { name: '雪原', stat: 'climb', kit: 'rope', gear: 1, windy: false, avalanche: false, slip: false },
  ridge: { name: '稜線', stat: 'climb', kit: 'rope', gear: 1, windy: true, avalanche: false, slip: false },
  wall: { name: '壁', stat: 'wall', kit: 'wallkit', gear: 1, windy: false, avalanche: false, slip: false },
  couloir: { name: '雪の溝', stat: 'climb', kit: 'rope', gear: 1, windy: false, avalanche: true, slip: false },
  pinnacle: { name: '岩峰', stat: 'climb', kit: 'rope', gear: 2, windy: true, avalanche: false, slip: true },
  summit: { name: '頂上へ', stat: 'climb', kit: 'rope', gear: 0, windy: true, avalanche: false, slip: false },
};

export interface ClimbRoute {
  name: string;
  /** 拠点: 0 = BC、1.. = キャンプ、最後 = 頂上 */
  nodes: { name: string; alt: number }[];
  /** segments[i] は nodes[i] → nodes[i+1]。length は工作の量(頂上へは 0) */
  segments: { kind: SegKind; length: number }[];
}

export interface ClimbMountain {
  id: string;
  name: string;
  alt: number;
  /** 作戦できる日数(登山許可の期間) */
  days: number;
  routes: ClimbRoute[];
}

/** 山とルート(名前はすべて自作) */
export const MOUNTAINS: ClimbMountain[] = [
  {
    id: 'shirasagi',
    name: '白鷺岳',
    alt: 6900,
    days: 32,
    routes: [
      {
        name: '東尾根',
        nodes: [
          { name: 'BC', alt: 4600 },
          { name: 'C1', alt: 5400 },
          { name: 'C2', alt: 6200 },
          { name: '頂上', alt: 6900 },
        ],
        segments: [
          { kind: 'snow', length: 130 },
          { kind: 'ridge', length: 200 },
          { kind: 'summit', length: 0 },
        ],
      },
      {
        name: '南壁',
        nodes: [
          { name: 'BC', alt: 4800 },
          { name: 'C1', alt: 5600 },
          { name: 'C2', alt: 6300 },
          { name: '頂上', alt: 6900 },
        ],
        segments: [
          { kind: 'snow', length: 90 },
          { kind: 'wall', length: 230 },
          { kind: 'summit', length: 0 },
        ],
      },
      {
        name: '西の雪溝',
        nodes: [
          { name: 'BC', alt: 4500 },
          { name: 'C1', alt: 5300 },
          { name: 'C2', alt: 6100 },
          { name: '頂上', alt: 6900 },
        ],
        segments: [
          { kind: 'snow', length: 110 },
          { kind: 'couloir', length: 140 },
          { kind: 'summit', length: 0 },
        ],
      },
    ],
  },
  {
    id: 'toga',
    name: '凍牙峰',
    alt: 8100,
    days: 50,
    routes: [
      {
        name: '北東稜',
        nodes: [
          { name: 'BC', alt: 5200 },
          { name: 'C1', alt: 6000 },
          { name: 'C2', alt: 6800 },
          { name: 'C3', alt: 7500 },
          { name: '頂上', alt: 8100 },
        ],
        segments: [
          { kind: 'snow', length: 140 },
          { kind: 'wall', length: 270 },
          { kind: 'ridge', length: 220 },
          { kind: 'summit', length: 0 },
        ],
      },
      {
        name: '南西稜',
        nodes: [
          { name: 'BC', alt: 5000 },
          { name: 'C1', alt: 5900 },
          { name: 'C2', alt: 6700 },
          { name: 'C3', alt: 7500 },
          { name: '頂上', alt: 8100 },
        ],
        segments: [
          { kind: 'snow', length: 160 },
          { kind: 'pinnacle', length: 250 },
          { kind: 'ridge', length: 200 },
          { kind: 'summit', length: 0 },
        ],
      },
      {
        name: '中央の雪溝',
        nodes: [
          { name: 'BC', alt: 5300 },
          { name: 'C1', alt: 6100 },
          { name: 'C2', alt: 6900 },
          { name: 'C3', alt: 7600 },
          { name: '頂上', alt: 8100 },
        ],
        segments: [
          { kind: 'couloir', length: 160 },
          { kind: 'couloir', length: 200 },
          { kind: 'wall', length: 180 },
          { kind: 'summit', length: 0 },
        ],
      },
    ],
  },
];

/** ルートの特徴(短い札): 標高差・工作の総量・危険 */
export function routeTags(r: ClimbRoute): { rise: number; work: number; tags: string[] } {
  const rise = r.nodes[r.nodes.length - 1]!.alt - r.nodes[0]!.alt;
  const work = r.segments.reduce((a, s) => a + s.length, 0);
  const tags: string[] = [];
  for (const s of r.segments) {
    const i = SEG_INFO[s.kind];
    if (s.kind === 'wall' && !tags.includes('壁')) tags.push('壁');
    if (i.avalanche && !tags.includes('雪崩')) tags.push('雪崩');
    if (i.slip && !tags.includes('滑落')) tags.push('滑落');
    if (i.windy && s.kind !== 'summit' && !tags.includes('突風')) tags.push('突風');
  }
  return { rise, work, tags };
}

export interface ClimbRules {
  maxYears: number;
  /** 収入(千円): 協賛金と、登録隊員1人ごとの積立金。最初の年の手持ち */
  sponsor: number;
  dues: number;
  startMoney: number;
  /** 支出(千円): 渡航費用(連れて行く1人ごと)・登山料(山の高さ1000mごと)・送料(1kgごと) */
  travelPerMember: number;
  permitPer1000m: number;
  shipPerKg: number;
  maxParty: number;
  maxRoster: number;
  /** 設営に使うテント */
  tentsPerCamp: number;
  workFactor: Record<Weather, number>;
  finePerItem: number;
  scoreSummit: number;
  scorePerMember: number;
}

export const CLIMB_RULES: ClimbRules = {
  maxYears: 8,
  sponsor: 400,
  dues: 40,
  startMoney: 300,
  travelPerMember: 30,
  permitPer1000m: 8,
  shipPerKg: 0.1,
  maxParty: 8,
  maxRoster: 12,
  tentsPerCamp: 2,
  workFactor: { sun: 1, cloud: 0.8, snow: 0.4, wind: 0 },
  finePerItem: 2,
  scoreSummit: 100,
  scorePerMember: 10,
};

export type Order = 'rest' | 'scout' | 'work' | 'camp' | 'carry' | 'attack' | 'down';
export const ORDER_NAME: Record<Order, string> = {
  rest: '休む',
  scout: '偵察',
  work: '工作',
  camp: '設営',
  carry: '荷上げ',
  attack: '登頂',
  down: '下山',
};

/** 能力(数が大きいほど得意) */
export type StatKey = 'climb' | 'wall' | 'scout' | 'carry' | 'evade' | 'lead';
export const STAT_NAME: Record<StatKey, string> = { climb: '登攀', wall: '登壁', scout: '探査', carry: '運搬', evade: '回避', lead: '統率' };

export interface Member {
  id: string;
  name: string;
  age: number;
  lv: number;
  exp: number;
  /** 能力 */
  stats: Record<StatKey, number>;
  /** 体力の上限・持久(体力の減りにくさ) */
  maxHp: number;
  endurance: number;
  /** 記録 */
  record: { expeditions: number; summits: number; maxAlt: number };
  // ---- 以下はシーズンの中だけ ----
  hp: number;
  /** 満腹(0〜100)。食べないと減る */
  full: number;
  /** 士気(0〜100) */
  morale: number;
  at: number;
  acclim: number;
  order: Order;
  carryTo: number;
  load: Stock;
  /** 隊を去った(重傷・遭難)。理由 */
  gone: string | null;
  summited: boolean;
}

export type SegState = 'unknown' | 'scouted' | 'fixed';

export interface SeasonResult {
  summited: boolean;
  back: number;
  lost: { name: string; why: string }[];
  /** BCより上に残した物資の数 */
  left: number;
  fine: number;
  score: number;
}

export interface ClimbState {
  rules: ClimbRules;
  seed: number;
  year: number;
  rng: Rng;
  phase: 'plan' | 'climb' | 'over';
  /** 登録隊員(次の年へ持ち越す) */
  roster: Member[];
  /** 今年の応募者 */
  applicants: Member[];
  /** 今年の山・ルートと、連れて行く隊員(登録隊員のID) */
  mountain: ClimbMountain;
  route: ClimbRoute;
  party: string[];
  /** 出発の月(1〜12) */
  month: number;
  /** 手持ちの金(千円。使わなかった分は翌年へ繰り越す) */
  money: number;
  day: number;
  /** 今年連れて行った隊員(作戦中に操作する) */
  members: Member[];
  weather: Weather[];
  seg: { state: SegState; progress: number }[];
  stock: Stock[];
  camp: boolean[];
  summited: boolean;
  /** 山ごとの登頂(山ID → 初めて登頂した年) */
  firstSummits: Record<string, number>;
  hired: number;
  log: { day: number; text: string }[];
  result: SeasonResult | null;
  ledger: { bought: Stock; used: Stock };
}

const NAMES = ['松吉', '岩次', '辰三', '清六', '与平', '利助', '源太', '半蔵', '勘七', '徳蔵', '茂作', '亀吉', '留吉', '金次', '寅松', '久助', 'お菊', 'お鶴', 'お春', 'お蘭'];

/** 新しい隊員(LV1。能力・年齢はばらつく) */
function newMember(rng: Rng, i: number): Member {
  const st = () => rng.int(20, 55);
  return {
    id: `m${i}`,
    name: NAMES[i % NAMES.length]! + (i >= NAMES.length ? String(Math.floor(i / NAMES.length) + 1) : ''),
    age: rng.int(18, 42),
    lv: 1,
    exp: 0,
    stats: { climb: st(), wall: st(), scout: st(), carry: rng.int(5, 9), evade: st(), lead: st() },
    maxHp: rng.int(35, 70),
    endurance: rng.int(35, 70),
    record: { expeditions: 0, summits: 0, maxAlt: 0 },
    hp: 0,
    full: 100,
    morale: 80,
    at: 0,
    acclim: 0,
    order: 'rest',
    carryTo: 1,
    load: emptyStock(),
    gone: null,
    summited: false,
  };
}

function makeApplicants(s: ClimbState): void {
  s.applicants = Array.from({ length: 4 }, () => newMember(s.rng, s.hired++));
}

/** 遠征を始める(1年目)。登録隊員6人と応募者4人 */
export function createClimb(seed: number, rules: ClimbRules = CLIMB_RULES): ClimbState {
  const rng = new Rng(seed);
  const s: ClimbState = {
    rules,
    seed,
    year: 1,
    rng,
    phase: 'plan',
    roster: [],
    applicants: [],
    mountain: MOUNTAINS[0]!,
    route: MOUNTAINS[0]!.routes[0]!,
    party: [],
    month: 5,
    money: rules.startMoney,
    day: 0,
    members: [],
    weather: [],
    seg: [],
    stock: [],
    camp: [],
    summited: false,
    firstSummits: {},
    hired: 0,
    log: [],
    result: null,
    ledger: { bought: emptyStock(), used: emptyStock() },
  };
  for (let i = 0; i < 6; i++) s.roster.push(newMember(rng, s.hired++));
  makeApplicants(s);
  s.party = s.roster.slice(0, 4).map((m) => m.id);
  return s;
}

/** 応募者を登録する */
export function recruit(s: ClimbState, id: string): { ok: boolean; error?: string } {
  if (s.phase !== 'plan') return { ok: false, error: '計画のときだけ' };
  if (s.roster.length >= s.rules.maxRoster) return { ok: false, error: `登録は${s.rules.maxRoster}人まで` };
  const i = s.applicants.findIndex((m) => m.id === id);
  if (i < 0) return { ok: false, error: 'その応募者はいない' };
  s.roster.push(s.applicants.splice(i, 1)[0]!);
  return { ok: true };
}

/** 登録を外す(隊を去る) */
export function dismiss(s: ClimbState, id: string): void {
  if (s.phase !== 'plan') return;
  s.roster = s.roster.filter((m) => m.id !== id);
  s.party = s.party.filter((x) => x !== id);
}

export function chooseRoute(s: ClimbState, mountainId: string, routeIndex: number): { ok: boolean; error?: string } {
  if (s.phase !== 'plan') return { ok: false, error: '計画のときだけ' };
  const m = MOUNTAINS.find((x) => x.id === mountainId);
  const r = m?.routes[routeIndex];
  if (!m || !r) return { ok: false, error: 'そのルートはない' };
  s.mountain = m;
  s.route = r;
  return { ok: true };
}

/** 連れて行く隊員を入れ替える */
export function toggleParty(s: ClimbState, id: string): { ok: boolean; error?: string } {
  if (s.phase !== 'plan') return { ok: false, error: '計画のときだけ' };
  if (s.party.includes(id)) {
    s.party = s.party.filter((x) => x !== id);
    return { ok: true };
  }
  if (!s.roster.some((m) => m.id === id)) return { ok: false, error: '登録されていない' };
  if (s.party.length >= s.rules.maxParty) return { ok: false, error: `連れて行けるのは${s.rules.maxParty}人まで` };
  s.party.push(id);
  return { ok: true };
}

/** 今年の予算(千円): 手持ち(繰越し) + 協賛金 + 登録隊員の積立金 */
export function budget(s: ClimbState): number {
  return s.money + s.rules.sponsor + s.roster.length * s.rules.dues;
}

/** 支出の内訳(千円) */
export function planCost(s: ClimbState, buy: Stock): { permit: number; travel: number; goods: number; ship: number; total: number; weight: number } {
  const permit = Math.round((s.mountain.alt / 1000) * s.rules.permitPer1000m);
  const travel = s.party.length * s.rules.travelPerMember;
  const goods = ITEMS.reduce((a, k) => a + buy[k] * ITEM_PRICE[k], 0);
  const weight = ITEMS.reduce((a, k) => a + buy[k] * ITEM_WEIGHT[k], 0);
  const ship = Math.round(weight * s.rules.shipPerKg);
  return { permit, travel, goods, ship, total: permit + travel + goods + ship, weight };
}

/** 自動設定: ルートと人数から、物資の数の目安を出す */
export function suggestBuy(s: ClimbState): Stock {
  const n = Math.max(1, s.party.length);
  const segs = s.route.segments;
  const len = (k: Item) => segs.filter((x) => SEG_INFO[x.kind].kit === k).reduce((a, x) => a + x.length * SEG_INFO[x.kind].gear, 0);
  const camps = s.route.nodes.length - 2;
  return {
    food: Math.round(n * s.mountain.days * 0.9),
    tent: camps * s.rules.tentsPerCamp + 1,
    rope: Math.ceil(len('rope') / 25) + 3,
    wallkit: len('wallkit') > 0 ? Math.ceil(len('wallkit') / 25) + 2 : 0,
  };
}

/** 月ごとの天気の出やすさ(晴・曇・雪 の境目。残りは強風)。春(5月)と秋(9・10月)が安定、夏は雪、冬は強風 */
const MONTH_WX: Record<number, [number, number, number]> = {
  1: [0.2, 0.35, 0.55],
  2: [0.22, 0.38, 0.58],
  3: [0.3, 0.5, 0.7],
  4: [0.35, 0.6, 0.8],
  5: [0.45, 0.7, 0.88],
  6: [0.35, 0.6, 0.88],
  7: [0.2, 0.45, 0.88],
  8: [0.2, 0.45, 0.88],
  9: [0.4, 0.65, 0.86],
  10: [0.45, 0.7, 0.85],
  11: [0.3, 0.55, 0.72],
  12: [0.2, 0.38, 0.58],
};
/** 月の天候の目安(短い言葉) */
export function monthNote(m: number): string {
  const [sun] = MONTH_WX[m]!;
  const wind = 1 - MONTH_WX[m]![2];
  if (sun >= 0.4) return '天候が安定';
  if (wind >= 0.35) return '強風が多い';
  if (m >= 6 && m <= 8) return '雪が多い';
  return 'やや荒れる';
}

export function chooseMonth(s: ClimbState, month: number): void {
  if (s.phase === 'plan' && month >= 1 && month <= 12) s.month = month;
}

/** 出発する(物資をBCに置き、作戦を始める) */
export function startSeason(s: ClimbState, buy: Stock): { ok: boolean; error?: string } {
  if (s.phase !== 'plan') return { ok: false, error: '計画のときだけ' };
  if (!s.party.length) return { ok: false, error: '隊員を選ぶ' };
  if (ITEMS.some((k) => buy[k] < 0)) return { ok: false, error: '数が不正' };
  const cost = planCost(s, buy);
  if (cost.total > budget(s)) return { ok: false, error: '予算が足りない' };
  s.money = budget(s) - cost.total;
  const r = s.route;
  s.members = s.roster.filter((m) => s.party.includes(m.id));
  for (const m of s.members) {
    Object.assign(m, { hp: m.maxHp, full: 100, morale: 80, at: 0, acclim: 0, order: 'rest', carryTo: 1, load: emptyStock(), gone: null, summited: false });
    m.record.expeditions++;
  }
  s.seg = r.segments.map(() => ({ state: 'unknown' as SegState, progress: 0 }));
  s.stock = r.nodes.map(() => emptyStock());
  s.camp = r.nodes.map((_, i) => i === 0);
  s.stock[0] = { ...buy };
  s.ledger = { bought: { ...buy }, used: emptyStock() };
  s.day = 0;
  s.summited = false;
  s.log = [];
  s.result = null;
  s.weather = Array.from({ length: 6 }, () => rollWeather(s));
  s.phase = 'climb';
  return { ok: true };
}

/** 次の年へ(去った隊員は登録から外れる。応募者が新しく来る) */
export function nextYear(s: ClimbState): void {
  s.year++;
  s.phase = 'plan';
  s.roster = s.roster.filter((m) => !m.gone);
  for (const m of s.roster) m.age++;
  s.party = s.party.filter((id) => s.roster.some((m) => m.id === id));
  s.members = [];
  s.result = null;
  s.log = [];
  makeApplicants(s);
}

function rollWeather(s: ClimbState): Weather {
  const r = s.rng.next();
  // 出発の月から何日たったかで、その時の月の天候になる
  const m = ((s.month - 1 + Math.floor((s.day + s.weather.length) / 30)) % 12) + 1;
  const [a, b, c] = MONTH_WX[m]!;
  if (r < a) return 'sun';
  if (r < b) return 'cloud';
  if (r < c) return 'snow';
  return 'wind';
}

export function setOrder(s: ClimbState, id: string, order: Order, carryTo?: number): void {
  const m = s.members.find((x) => x.id === id);
  if (!m || m.gone) return;
  m.order = order;
  if (carryTo !== undefined) m.carryTo = carryTo;
}

export const lastNode = (s: ClimbState): number => s.route.nodes.length - 1;
/** 今年の作戦の日数(山ごとの登山許可の期間) */
export const seasonDays = (s: ClimbState): number => s.mountain.days;

/** 一番上のキャンプ */
export function topCamp(s: ClimbState): number {
  let i = 0;
  for (let k = 0; k < s.camp.length; k++) if (s.camp[k]) i = k;
  return i;
}

const log = (s: ClimbState, text: string) => s.log.push({ day: s.day, text });

/** 体力を使う(持久が高いほど減りにくい) */
function spend(m: Member, v: number): void {
  m.hp = Math.max(0, m.hp - v * (1 - m.endurance / 250));
}

/** 経験を積む。使った能力がときどき伸びる */
function gainExp(s: ClimbState, m: Member, v: number, stat?: StatKey): void {
  m.exp += v;
  if (stat && s.rng.next() < 0.3) m.stats[stat] = Math.min(99, m.stats[stat] + 1);
  while (m.exp >= m.lv * 40) {
    m.exp -= m.lv * 40;
    m.lv++;
    m.maxHp = Math.min(99, m.maxHp + s.rng.int(2, 4));
    m.endurance = Math.min(99, m.endurance + s.rng.int(2, 4));
    for (const k of Object.keys(m.stats) as StatKey[]) if (k !== 'carry') m.stats[k] = Math.min(99, m.stats[k] + s.rng.int(0, 2));
    if (m.lv % 3 === 0) m.stats.carry++;
    log(s, `${m.name}がLV${m.lv}になった`);
  }
}

/** 事故の起きやすさ(回避が高いほど下がる) */
const evadeK = (m: Member) => 1 - m.stats.evade / 150;

function loseMember(s: ClimbState, m: Member, why: string): void {
  m.gone = why;
  log(s, `${m.name}が${why}、隊を去った`);
  for (const o of s.members) if (!o.gone) o.morale = Math.max(0, o.morale - 15);
}

/** 1つ上へ(工作済みの区間を通り、上にキャンプがあるときだけ) */
function stepUp(s: ClimbState, m: Member): boolean {
  if (m.at < s.seg.length && s.seg[m.at]!.state === 'fixed' && s.camp[m.at + 1] && m.at + 1 < lastNode(s)) {
    m.at++;
    spend(m, 8);
    return true;
  }
  return false;
}
function stepDown(m: Member): boolean {
  if (m.at > 0) {
    m.at--;
    spend(m, 3);
    return true;
  }
  return false;
}

/** その日の働き(能力・天気・体力・士気) */
function power(s: ClimbState, m: Member, stat: StatKey, w: Weather): number {
  return m.stats[stat] * s.rules.workFactor[w] * (0.5 + m.hp / m.maxHp / 2) * (0.6 + m.morale / 250);
}

/** 隊員1人の1日。返り値はその日にしたこと(区間を使ったら、その区間の番号も返す) */
function actMember(s: ClimbState, m: Member, w: Weather): { did: string; seg?: number } {
  if (m.gone) return { did: '' };
  if (m.hp <= 0) {
    if (m.at > 0 && s.stock[m.at]!.food < 1 && m.load.food < 1) {
      stepDown(m);
      return { did: '体力が尽き、這って下りた', seg: m.at };
    }
    m.hp += m.maxHp * (m.at === 0 ? 0.4 : 0.15);
    return { did: '体力が尽きて動けない' };
  }
  const R = s.rules;
  const segs = s.route.segments;
  switch (m.order) {
    case 'rest':
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * (m.at === 0 ? 0.5 : 0.25));
      m.morale = Math.min(99, m.morale + (m.at === 0 ? 5 : 1));
      return { did: '休んだ' };
    case 'down':
      if (stepDown(m)) return { did: '下った', seg: m.at };
      m.hp = Math.min(m.maxHp, m.hp + m.maxHp * 0.5);
      return { did: 'BCで休んだ' };
    case 'scout': {
      const f = s.seg.findIndex((x) => x.state === 'unknown');
      if (f < 0) return { did: '偵察する所がない' };
      if (m.at < f) return stepUp(s, m) ? { did: '登った', seg: m.at - 1 } : { did: '先へ進めない' };
      spend(m, 10);
      if (w === 'wind' || w === 'snow') return { did: `${WEATHER_NAME[w]}で偵察できない` };
      // 探査が高いほど一日で偵察できる
      if (s.rng.next() < 0.4 + m.stats.scout / 100) {
        s.seg[f]!.state = 'scouted';
        gainExp(s, m, 12, 'scout');
        log(s, `${m.name}が${SEG_INFO[segs[f]!.kind].name}を偵察した`);
        return { did: '偵察した', seg: f };
      }
      gainExp(s, m, 5, 'scout');
      return { did: '偵察したが道が見つからない', seg: f };
    }
    case 'work': {
      const f = s.seg.findIndex((x) => x.state !== 'fixed');
      if (f < 0 || segs[f]!.kind === 'summit') return { did: '工作する所がない' };
      if (s.seg[f]!.state === 'unknown') return { did: 'まず偵察が要る' };
      if (m.at < f) return stepUp(s, m) ? { did: '登った', seg: m.at - 1 } : { did: '先へ進めない' };
      const info = SEG_INFO[segs[f]!.kind];
      if (s.stock[m.at]![info.kit] < info.gear) return { did: `${s.route.nodes[m.at]!.name}に${ITEM_NAME[info.kit]}がない` };
      if (info.windy && w === 'wind') {
        spend(m, 6);
        return { did: '強風で工作できない', seg: f };
      }
      const p = power(s, m, info.stat, w);
      if (p <= 0) {
        spend(m, 6);
        return { did: `${WEATHER_NAME[w]}で工作できない`, seg: f };
      }
      s.stock[m.at]![info.kit] -= info.gear;
      s.ledger.used[info.kit] += info.gear;
      s.seg[f]!.progress += p;
      spend(m, 15);
      gainExp(s, m, 12, info.stat);
      if (info.slip && s.rng.next() < 0.04 * evadeK(m)) {
        loseMember(s, m, '岩峰で滑落して重傷を負い');
        return { did: '滑落した', seg: f };
      }
      if (s.seg[f]!.progress >= segs[f]!.length) {
        s.seg[f]!.state = 'fixed';
        s.seg[f]!.progress = segs[f]!.length;
        log(s, `${info.name}の工作が終わった`);
        for (const o of s.members) if (!o.gone) o.morale = Math.min(99, o.morale + 5);
      }
      return { did: '工作した', seg: f };
    }
    case 'camp': {
      const target = s.camp.findIndex((c, i) => !c && i > 0 && i < lastNode(s) && s.seg[i - 1]!.state === 'fixed');
      if (target < 0) return { did: '設営できる所がない' };
      if (m.at < target - 1) return stepUp(s, m) ? { did: '登った', seg: m.at - 1 } : { did: '先へ進めない' };
      if (s.stock[m.at]!.tent < R.tentsPerCamp) return { did: `${s.route.nodes[m.at]!.name}にテントがない` };
      if (w === 'wind') return { did: '強風で設営できない' };
      s.stock[m.at]!.tent -= R.tentsPerCamp;
      s.ledger.used.tent += R.tentsPerCamp;
      s.camp[target] = true;
      m.at = target;
      spend(m, 15);
      gainExp(s, m, 15, 'lead');
      log(s, `${m.name}が${s.route.nodes[target]!.name}を設営した`);
      return { did: '設営した', seg: target - 1 };
    }
    case 'carry': {
      const to = Math.min(m.carryTo, topCamp(s));
      if (to < 1) return { did: '運ぶ先のキャンプがない' };
      if (stockSum(m.load) > 0) {
        if (m.at < to) return stepUp(s, m) ? { did: '荷を背負って登った', seg: m.at - 1 } : { did: '先へ進めない' };
        for (const k of ITEMS) s.stock[m.at]![k] += m.load[k];
        m.load = emptyStock();
        gainExp(s, m, 8, 'carry');
        return { did: '荷を下ろした' };
      }
      if (m.at > to - 1) return stepDown(m) ? { did: '荷を取りに下った', seg: m.at } : { did: '下れない' };
      if (m.at < to - 1) return stepUp(s, m) ? { did: '登った', seg: m.at - 1 } : { did: '先へ進めない' };
      const st = s.stock[m.at]!;
      if (stockSum(st) <= 0) return { did: `${s.route.nodes[m.at]!.name}に荷がない` };
      m.load = pickLoad(s, st, to, m.stats.carry);
      for (const k of ITEMS) st[k] -= m.load[k];
      spend(m, 5);
      return { did: `荷を背負った(${ITEMS.filter((k) => m.load[k] > 0).map((k) => `${ITEM_NAME[k]}${m.load[k]}`).join('・')})` };
    }
    case 'attack': {
      const last = lastNode(s);
      if (m.summited) return { did: '登頂ずみ' };
      if (m.at < last - 1) return stepUp(s, m) ? { did: '登った', seg: m.at - 1 } : { did: '先へ進めない' };
      if (s.seg[last - 1]!.state === 'unknown') return { did: 'まず頂上への道を偵察する' };
      const p = attackChance(s, m, w);
      const risk = attackRisk(s, m, w);
      spend(m, 50);
      if (s.rng.next() < risk) {
        loseMember(s, m, '登頂中の事故で重傷を負い');
        return { did: '重傷を負った', seg: last - 1 };
      }
      if (s.rng.next() < p) {
        m.summited = true;
        s.summited = true;
        m.record.summits++;
        gainExp(s, m, 40, 'climb');
        log(s, `${m.name}が頂上に立った!`);
        for (const o of s.members) if (!o.gone) o.morale = Math.min(99, o.morale + 15);
        return { did: '頂上に立った', seg: last - 1 };
      }
      gainExp(s, m, 15, 'climb');
      return { did: '引き返した', seg: last - 1 };
    }
  }
}

/**
 * 荷上げで背負う荷: 運ぶ先より上で要る物を先に(テントは設営がまだなら・工作の道具はまだ工作の要る区間の分)、
 * 残りを食料で埋める。運ぶ先に十分あるものは積まない
 */
function pickLoad(s: ClimbState, st: Stock, to: number, cap: number): Stock {
  const load = emptyStock();
  let room = cap;
  const take = (k: Item, want: number) => {
    const v = Math.max(0, Math.min(st[k] - load[k], want, room));
    load[k] += v;
    room -= v;
  };
  const above = s.route.segments.map((x, i) => ({ x, i })).filter((o) => o.i >= to && s.seg[o.i]!.state !== 'fixed' && o.x.length > 0);
  const kitNeed = (k: Item) => above.filter((o) => SEG_INFO[o.x.kind].kit === k).reduce((a, o) => a + Math.ceil((o.x.length - s.seg[o.i]!.progress) / 25) * SEG_INFO[o.x.kind].gear, 0);
  const campsAbove = s.camp.filter((c, i) => !c && i > to && i < lastNode(s)).length;
  const there = s.stock[to]!;
  // 食料は半分まで先に確保
  take('food', Math.ceil(cap / 2));
  take('tent', Math.max(0, campsAbove * s.rules.tentsPerCamp - there.tent));
  take('wallkit', Math.max(0, kitNeed('wallkit') - there.wallkit));
  take('rope', Math.max(0, kitNeed('rope') - there.rope));
  take('food', room);
  return load;
}

/** 登頂の成功率(登攀・体力・順応・天気) */
export function attackChance(s: ClimbState, m: Member, w: Weather = s.weather[0]!): number {
  const last = lastNode(s);
  const hard = (s.route.nodes[last]!.alt - 6000) / 4000;
  // 登攀の能力が育つほど成功しやすい(LV1の平均では、晴れでも半分を切る)
  let p = -0.05 + m.stats.climb / 120 + (m.hp / m.maxHp) * 0.25 - hard * 0.4;
  if (m.acclim < last - 1) p -= 0.25;
  p *= w === 'sun' ? 1 : w === 'cloud' ? 0.8 : w === 'snow' ? 0.4 : 0.1;
  return Math.max(0, Math.min(0.9, p));
}
/** 登頂で重傷を負う危険(回避で下がる) */
export function attackRisk(s: ClimbState, m: Member, w: Weather = s.weather[0]!): number {
  const last = lastNode(s);
  let r = 0.03 + (1 - m.hp / m.maxHp) * 0.2;
  if (m.acclim < last - 1) r += 0.15;
  r += w === 'wind' ? 0.35 : w === 'snow' ? 0.12 : 0;
  return Math.min(0.9, r * evadeK(m) * 1.3);
}

/** 1日進める */
export function advanceDay(s: ClimbState): void {
  if (s.phase !== 'climb') return;
  const w = s.weather.shift()!;
  s.weather.push(rollWeather(s));
  s.day++;
  for (const m of s.members) {
    const { did, seg } = actMember(s, m, w);
    if (m.gone) continue;
    // 雪崩: 雪の溝で動いた隊員は、雪の日ほど巻き込まれやすい。回避で避ける
    if (seg !== undefined && SEG_INFO[s.route.segments[seg]!.kind].avalanche && s.rng.next() < (w === 'snow' ? 0.12 : 0.03)) {
      if (s.rng.next() < 0.5 * evadeK(m)) loseMember(s, m, '雪崩に巻き込まれて重傷を負い');
      else {
        spend(m, 25);
        log(s, `${m.name}が雪崩をかわした`);
      }
      if (s.seg[seg]!.state !== 'fixed') s.seg[seg]!.progress *= 0.7;
      if (m.gone) continue;
    }
    // 強風の高所で動くと凍傷の危険(回避で下がる)
    if (w === 'wind' && m.at >= 2 && /工作|登|偵察|設営/.test(did) && s.rng.next() < 0.08 * evadeK(m)) {
      loseMember(s, m, '凍傷を負い');
      continue;
    }
    // 夜: 食べる
    const st = s.stock[m.at]!;
    if (st.food >= 1) {
      st.food--;
      s.ledger.used.food++;
      m.full = 100;
    } else if (m.load.food >= 1) {
      m.load.food--;
      s.ledger.used.food++;
      m.full = 100;
    } else {
      m.full = Math.max(0, m.full - 40);
      m.morale = Math.max(0, m.morale - 10);
      if (m.full <= 0) spend(m, 15);
      log(s, `${m.name}は食べる物がない`);
    }
    // 高さに慣れる・高度障害
    m.record.maxAlt = Math.max(m.record.maxAlt, s.route.nodes[m.at]!.alt);
    if (m.at > m.acclim) {
      if (m.at === m.acclim + 1 && m.hp > m.maxHp * 0.3) {
        m.acclim = m.at;
        gainExp(s, m, 8);
      } else {
        spend(m, 20);
        log(s, `${m.name}が高度障害(${s.route.nodes[m.at]!.name})`);
      }
    }
  }
  if (s.day >= seasonDays(s)) endSeason(s);
}

/** シーズンを終える(BCにいない隊員は遭難扱いで去る。BCより上の物資は罰金) */
export function endSeason(s: ClimbState): void {
  const lost: { name: string; why: string }[] = [];
  for (const m of s.members) {
    if (!m.gone && m.at > 0) loseMember(s, m, '下山できず遭難し');
    if (m.gone) lost.push({ name: m.name, why: m.gone });
  }
  let left = 0;
  for (let i = 1; i < s.stock.length; i++) left += stockSum(s.stock[i]!);
  for (const m of s.members) if (m.at > 0) left += stockSum(m.load);
  const fine = left * s.rules.finePerItem;
  s.money -= fine;
  const back = s.members.filter((m) => !m.gone).length;
  if (s.summited && s.firstSummits[s.mountain.id] === undefined) s.firstSummits[s.mountain.id] = s.year;
  const score = (s.summited ? s.rules.scoreSummit : 0) + back * s.rules.scorePerMember - fine;
  s.result = { summited: s.summited, back, lost, left, fine, score };
  s.phase = 'over';
}

/** 物資の帳簿のずれ(種類ごと。持っている+背負っている = 買った−使った) */
export function climbLedgerGap(s: ClimbState): Stock {
  const gap = emptyStock();
  for (const k of ITEMS) {
    const held = s.stock.reduce((a, x) => a + x[k], 0) + s.members.reduce((a, m) => a + m.load[k], 0);
    gap[k] = held - (s.ledger.bought[k] - s.ledger.used[k]);
  }
  return gap;
}
