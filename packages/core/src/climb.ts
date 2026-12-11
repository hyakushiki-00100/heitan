/**
 * 登山遠征(D 登山の試作)。参考作品の仕組みの考え方(計画→偵察→工作→設営→荷上げ→登頂→下山、
 * 隊員の育成、天候、残置物資の罰金)だけを借り、名前・画面は自作する(CLAUDE.md §7)。
 *
 * - 1日ずつ進む。隊員ごとに指示を出しておくと、指示が変わるまで毎日それを続ける
 * - 道は区間ごとに「未偵察 → 偵察済み → 工作済み」と進む。工作には資材を使う
 * - キャンプを設営すると、そこに物資を置け、泊まれる。泊まれるのはBCとキャンプだけ
 * - 高い所に泊まるほど体が慣れる(順応)。慣れていない高さに泊まると高度障害で疲れる
 * - 無理な登頂(悪天候・疲れ・順応不足)では重傷を負い、隊を去る(人は死なない。引退)
 * - シーズン終わりにBCへ戻っていない隊員は遭難扱いで隊を去り、BCより上の物資は罰金
 * - 隊員は経験で育ち、次の年へ持ち越す。1年目の登頂は難しい
 * 描画は知らない。同じシードなら同じ展開になる。
 */
import { Rng } from './rng';

export type Weather = 'sun' | 'cloud' | 'snow' | 'wind';
export const WEATHER_NAME: Record<Weather, string> = { sun: '晴', cloud: '曇', snow: '雪', wind: '強風' };

export interface ClimbSegment {
  /** 地形(工作の量と、風の受けやすさが違う) */
  kind: 'snow' | 'ice' | 'ridge' | 'summit';
  name: string;
  /** 工作の量 */
  length: number;
  /** 風で工作が止まり、凍傷の危険がある */
  windy: boolean;
}

export interface ClimbMountain {
  name: string;
  /** 0 = BC、最後 = 頂上 */
  nodes: { name: string; alt: number }[];
  /** segments[i] は nodes[i] → nodes[i+1] */
  segments: ClimbSegment[];
}

export const MOUNTAIN: ClimbMountain = {
  name: '凍牙峰',
  nodes: [
    { name: 'BC', alt: 5200 },
    { name: 'C1', alt: 6000 },
    { name: 'C2', alt: 6800 },
    { name: 'C3', alt: 7500 },
    { name: '頂上', alt: 8100 },
  ],
  segments: [
    { kind: 'snow', name: '雪原', length: 80, windy: false },
    { kind: 'ice', name: '氷壁', length: 150, windy: false },
    { kind: 'ridge', name: '稜線', length: 120, windy: true },
    { kind: 'summit', name: '頂上稜線', length: 0, windy: true },
  ],
};

export interface ClimbRules {
  seasonDays: number;
  maxYears: number;
  budget: number;
  foodPrice: number;
  gearPrice: number;
  /** 工作1日に使う資材、設営に使う資材 */
  gearPerWorkDay: number;
  gearPerCamp: number;
  /** 天候ごとの工作のはかどり */
  workFactor: Record<Weather, number>;
  /** 罰金: BCより上に残した物資1つあたり */
  finePerItem: number;
  /** 得点 */
  scoreSummit: number;
  scorePerMember: number;
}

export const CLIMB_RULES: ClimbRules = {
  seasonDays: 55,
  maxYears: 5,
  budget: 700,
  foodPrice: 2,
  gearPrice: 5,
  gearPerWorkDay: 1,
  gearPerCamp: 3,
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

export interface Member {
  id: string;
  name: string;
  lv: number;
  exp: number;
  /** 体力(疲れにくさ)・技術(工作のはかどり)・運搬(一度に運べる数) */
  stamina: number;
  skill: number;
  carry: number;
  /** 以下はシーズンごとに戻る */
  at: number;
  fatigue: number;
  /** 慣れた高さ(泊まったことのある一番高い拠点の番号) */
  acclim: number;
  order: Order;
  /** 荷上げの行き先 */
  carryTo: number;
  /** 荷上げの途中で荷を持っているか */
  load: { food: number; gear: number };
  /** 隊を去った(重傷・遭難)。理由 */
  gone: string | null;
  summited: boolean;
}

export interface Stock {
  food: number;
  gear: number;
}

export type SegState = 'unknown' | 'scouted' | 'fixed';

export interface ClimbState {
  rules: ClimbRules;
  mountain: ClimbMountain;
  seed: number;
  year: number;
  rng: Rng;
  phase: 'plan' | 'climb' | 'over';
  day: number;
  members: Member[];
  /** 今日と、この先の天気(予報。先ほど外れやすい) */
  weather: Weather[];
  seg: { state: SegState; progress: number }[];
  /** 拠点ごとの物資。camp[i] = キャンプがあるか(BC は常に true) */
  stock: Stock[];
  camp: boolean[];
  summited: boolean;
  /** これまでに入れた隊員の数(新人の名前と番号に使う) */
  hired: number;
  log: { day: number; text: string }[];
  /** シーズンの結果(終わったとき) */
  result: SeasonResult | null;
  /** 帳簿(物資の合計の確かめ用) */
  ledger: { food: { bought: number; eaten: number }; gear: { bought: number; used: number } };
}

export interface SeasonResult {
  summited: boolean;
  back: number;
  lost: { name: string; why: string }[];
  leftFood: number;
  leftGear: number;
  fine: number;
  score: number;
}

const NAMES = ['松吉', '岩次', '辰三', '清六', '与平', '利助', '源太', '半蔵', '勘七', '徳蔵', '茂作', '亀吉', '留吉', '金次', '寅松', '久助'];

/** 新しい隊員(LV1。能力はばらつく) */
function newMember(rng: Rng, i: number): Member {
  return {
    id: `m${i}`,
    name: NAMES[i % NAMES.length]! + (i >= NAMES.length ? String(Math.floor(i / NAMES.length) + 1) : ''),
    lv: 1,
    exp: 0,
    stamina: rng.int(20, 45),
    skill: rng.int(15, 35),
    carry: rng.int(6, 9),
    at: 0,
    fatigue: 0,
    acclim: 0,
    order: 'rest',
    carryTo: 1,
    load: { food: 0, gear: 0 },
    gone: null,
    summited: false,
  };
}

/** 遠征を始める(1年目)。隊員4人 */
export function createClimb(seed: number, rules: ClimbRules = CLIMB_RULES, mountain: ClimbMountain = MOUNTAIN): ClimbState {
  const rng = new Rng(seed);
  const s: ClimbState = {
    rules,
    mountain,
    seed,
    year: 1,
    rng,
    phase: 'plan',
    day: 0,
    members: [0, 1, 2, 3].map((i) => newMember(rng, i)),
    weather: [],
    seg: mountain.segments.map(() => ({ state: 'unknown' as SegState, progress: 0 })),
    stock: mountain.nodes.map(() => ({ food: 0, gear: 0 })),
    camp: mountain.nodes.map((_, i) => i === 0),
    summited: false,
    hired: 4,
    log: [],
    result: null,
    ledger: { food: { bought: 0, eaten: 0 }, gear: { bought: 0, used: 0 } },
  };
  return s;
}

/** 次の年へ(隊員の能力・LVは持ち越す。道・キャンプ・物資は戻る。去った隊員の代わりに新人を入れる) */
export function nextYear(s: ClimbState): void {
  s.year++;
  s.phase = 'plan';
  s.day = 0;
  s.seg = s.mountain.segments.map(() => ({ state: 'unknown' as SegState, progress: 0 }));
  s.stock = s.mountain.nodes.map(() => ({ food: 0, gear: 0 }));
  s.camp = s.mountain.nodes.map((_, i) => i === 0);
  s.result = null;
  s.log = [];
  s.ledger = { food: { bought: 0, eaten: 0 }, gear: { bought: 0, used: 0 } };
  s.members = s.members.filter((m) => !m.gone);
  while (s.members.length < 4) s.members.push(newMember(s.rng, s.hired++));
  for (const m of s.members) Object.assign(m, { at: 0, fatigue: 0, acclim: 0, order: 'rest', carryTo: 1, load: { food: 0, gear: 0 }, summited: false });
}

function rollWeather(s: ClimbState): Weather {
  const r = s.rng.next();
  // 季節の後半ほど荒れやすい
  const late = s.day / s.rules.seasonDays;
  if (r < 0.4 - late * 0.15) return 'sun';
  if (r < 0.65 - late * 0.15) return 'cloud';
  if (r < 0.85 - late * 0.05) return 'snow';
  return 'wind';
}

/** 計画: 食料と資材を買ってBCに置き、出発する */
export function planCost(s: ClimbState, food: number, gear: number): number {
  return food * s.rules.foodPrice + gear * s.rules.gearPrice;
}

export function startSeason(s: ClimbState, food: number, gear: number): { ok: boolean; error?: string } {
  if (s.phase !== 'plan') return { ok: false, error: '計画のときだけ' };
  if (food < 0 || gear < 0 || planCost(s, food, gear) > s.rules.budget) return { ok: false, error: '資金が足りない' };
  s.stock[0] = { food, gear };
  s.ledger.food.bought = food;
  s.ledger.gear.bought = gear;
  s.weather = Array.from({ length: 6 }, () => rollWeather(s));
  s.phase = 'climb';
  return { ok: true };
}

export function setOrder(s: ClimbState, id: string, order: Order, carryTo?: number): void {
  const m = s.members.find((x) => x.id === id);
  if (!m || m.gone) return;
  m.order = order;
  if (carryTo !== undefined) m.carryTo = carryTo;
}

/** 道がつながっている一番上の拠点(BCから工作済みの区間でたどれる所) */
export function reachTop(s: ClimbState): number {
  let i = 0;
  while (i < s.seg.length && s.seg[i]!.state === 'fixed') i++;
  return i;
}

/** 一番上のキャンプ */
export function topCamp(s: ClimbState): number {
  let i = 0;
  for (let k = 0; k < s.camp.length; k++) if (s.camp[k]) i = k;
  return i;
}

/** 偵察・工作が要る一番下の区間 */
function frontierSeg(s: ClimbState): number {
  return s.seg.findIndex((x) => x.state !== 'fixed');
}

const log = (s: ClimbState, text: string) => s.log.push({ day: s.day, text });

function tire(m: Member, v: number): void {
  // 体力が高いほど疲れにくい
  m.fatigue = Math.min(100, m.fatigue + v * (1 - m.stamina / 200));
}

function gainExp(s: ClimbState, m: Member, v: number): void {
  m.exp += v;
  while (m.exp >= m.lv * 30) {
    m.exp -= m.lv * 30;
    m.lv++;
    m.stamina += s.rng.int(3, 7);
    m.skill += s.rng.int(3, 7);
    if (m.lv % 2 === 0) m.carry++;
    log(s, `${m.name}がLV${m.lv}になった`);
  }
}

/** 1つ上へ(工作済みの区間を通り、上にキャンプがあるときだけ) */
function stepUp(s: ClimbState, m: Member): boolean {
  if (m.at < s.seg.length && s.seg[m.at]!.state === 'fixed' && s.camp[m.at + 1] && m.at + 1 < s.mountain.nodes.length - 1) {
    m.at++;
    tire(m, 8);
    return true;
  }
  return false;
}
function stepDown(m: Member): boolean {
  if (m.at > 0) {
    m.at--;
    m.fatigue = Math.min(100, m.fatigue + 5);
    return true;
  }
  return false;
}

/** 隊員1人の1日。返り値はその日にしたこと */
function actMember(s: ClimbState, m: Member, w: Weather): string {
  if (m.gone) return '';
  if (m.fatigue >= 100) {
    // 疲れきると働けない。食べ物のない所にいれば、這ってでも下りる
    if (m.at > 0 && s.stock[m.at]!.food < 1 && m.load.food < 1) {
      stepDown(m);
      return '疲れきって下りた';
    }
    m.fatigue -= m.at === 0 ? 50 : 20;
    return '疲れきって動けない';
  }
  const R = s.rules;
  switch (m.order) {
    case 'rest':
      m.fatigue = Math.max(0, m.fatigue - (m.at === 0 ? 50 : 25));
      return '休んだ';
    case 'down':
      return stepDown(m) ? '下った' : (m.fatigue = Math.max(0, m.fatigue - 50), 'BCで休んだ');
    case 'scout': {
      const f = s.seg.findIndex((x) => x.state === 'unknown');
      if (f < 0) return '偵察する所がない';
      if (m.at < f) return stepUp(s, m) ? '登った' : '先へ進めない';
      if (w === 'wind' || w === 'snow') {
        tire(m, 8);
        return `${WEATHER_NAME[w]}で偵察できない`;
      }
      s.seg[f]!.state = 'scouted';
      tire(m, 12);
      gainExp(s, m, 10);
      log(s, `${m.name}が${s.mountain.segments[f]!.name}を偵察した`);
      return '偵察した';
    }
    case 'work': {
      const f = frontierSeg(s);
      if (f < 0 || s.mountain.segments[f]!.kind === 'summit') return '工作する所がない';
      if (s.seg[f]!.state === 'unknown') return 'まず偵察が要る';
      if (m.at < f) return stepUp(s, m) ? '登った' : '先へ進めない';
      const seg = s.mountain.segments[f]!;
      const k = R.workFactor[w] * (seg.windy && w === 'wind' ? 0 : 1);
      if (s.stock[m.at]!.gear < R.gearPerWorkDay) return `${s.mountain.nodes[m.at]!.name}に資材がない`;
      if (k <= 0) {
        tire(m, 8);
        return `${WEATHER_NAME[w]}で工作できない`;
      }
      s.stock[m.at]!.gear -= R.gearPerWorkDay;
      s.ledger.gear.used += R.gearPerWorkDay;
      s.seg[f]!.progress += m.skill * k * (1 - m.fatigue / 200);
      tire(m, 15);
      gainExp(s, m, 12);
      if (s.seg[f]!.progress >= seg.length) {
        s.seg[f]!.state = 'fixed';
        s.seg[f]!.progress = seg.length;
        log(s, `${seg.name}の工作が終わった`);
      }
      return '工作した';
    }
    case 'camp': {
      // 道がつながった次の拠点に、まだキャンプがなければ設営する(下の拠点の資材を使う)
      const target = s.camp.findIndex((c, i) => !c && i > 0 && i < s.mountain.nodes.length - 1 && s.seg[i - 1]!.state === 'fixed');
      if (target < 0) return '設営できる所がない';
      if (m.at < target - 1) return stepUp(s, m) ? '登った' : '先へ進めない';
      if (s.stock[m.at]!.gear < R.gearPerCamp) return `${s.mountain.nodes[m.at]!.name}に資材がない`;
      if (w === 'wind') return '強風で設営できない';
      s.stock[m.at]!.gear -= R.gearPerCamp;
      s.ledger.gear.used += R.gearPerCamp;
      s.camp[target] = true;
      m.at = target;
      tire(m, 15);
      gainExp(s, m, 15);
      log(s, `${m.name}が${s.mountain.nodes[target]!.name}を設営した`);
      return '設営した';
    }
    case 'carry': {
      const to = Math.min(m.carryTo, topCamp(s));
      if (to < 1) return '運ぶ先のキャンプがない';
      const holding = m.load.food + m.load.gear > 0;
      if (holding) {
        if (m.at < to) return stepUp(s, m) ? '荷を背負って登った' : '先へ進めない';
        s.stock[m.at]!.food += m.load.food;
        s.stock[m.at]!.gear += m.load.gear;
        m.load = { food: 0, gear: 0 };
        gainExp(s, m, 8);
        return '荷を下ろした';
      }
      // 荷を取りに、運ぶ先のひとつ下まで下りる
      if (m.at > to - 1) return stepDown(m) ? '荷を取りに下った' : '下れない';
      if (m.at < to - 1) return stepUp(s, m) ? '登った' : '先へ進めない';
      const st = s.stock[m.at]!;
      if (st.food + st.gear <= 0) return `${s.mountain.nodes[m.at]!.name}に荷がない`;
      // 資材と食料を半分ずつ(足りない方は多い方で埋める)
      const g = Math.min(st.gear, Math.max(Math.ceil(m.carry / 2), m.carry - st.food));
      const f = Math.min(st.food, m.carry - g);
      st.gear -= g;
      st.food -= f;
      m.load = { food: f, gear: g };
      tire(m, 5);
      return `荷を背負った(食${f}・材${g})`;
    }
    case 'attack': {
      const last = s.mountain.nodes.length - 1;
      if (s.summited && m.summited) return '登頂ずみ';
      if (m.at < last - 1) return stepUp(s, m) ? '登った' : '先へ進めない';
      if (s.seg[last - 1]!.state === 'unknown') return 'まず頂上への道を偵察する';
      const p = attackChance(s, m, w);
      const risk = attackRisk(s, m, w);
      tire(m, 50);
      if (s.rng.next() < risk) {
        m.gone = '登頂中の事故で重傷';
        log(s, `${m.name}が登頂中に重傷を負い、隊を去った`);
        return '重傷を負った';
      }
      if (s.rng.next() < p) {
        m.summited = true;
        s.summited = true;
        gainExp(s, m, 40);
        log(s, `${m.name}が頂上に立った!`);
        return '頂上に立った';
      }
      gainExp(s, m, 15);
      return '引き返した';
    }
  }
}

/** 登頂の成功率(体力・疲れ・順応・天気) */
export function attackChance(s: ClimbState, m: Member, w: Weather = s.weather[0]!): number {
  const last = s.mountain.nodes.length - 1;
  let p = 0.25 + m.stamina / 200 - m.fatigue / 250;
  if (m.acclim < last - 1) p -= 0.25;
  p *= w === 'sun' ? 1 : w === 'cloud' ? 0.8 : w === 'snow' ? 0.4 : 0.1;
  return Math.max(0, Math.min(0.9, p));
}
/** 登頂で重傷を負う危険 */
export function attackRisk(s: ClimbState, m: Member, w: Weather = s.weather[0]!): number {
  const last = s.mountain.nodes.length - 1;
  let r = 0.02 + m.fatigue / 400;
  if (m.acclim < last - 1) r += 0.15;
  r += w === 'wind' ? 0.35 : w === 'snow' ? 0.12 : 0;
  return Math.min(0.9, r);
}

/** 1日進める */
export function advanceDay(s: ClimbState): void {
  if (s.phase !== 'climb') return;
  const w = s.weather.shift()!;
  s.weather.push(rollWeather(s));
  s.day++;
  for (const m of s.members) {
    const did = actMember(s, m, w);
    if (m.gone) continue;
    // 夜: 食べる(いる拠点の食料。荷上げ中の荷の食料も食べる)
    const st = s.stock[m.at]!;
    if (st.food >= 1) {
      st.food--;
      s.ledger.food.eaten++;
    } else if (m.load.food >= 1) {
      m.load.food--;
      s.ledger.food.eaten++;
    } else {
      tire(m, 15);
      log(s, `${m.name}は食べる物がない`);
    }
    // 高さに慣れる・高度障害
    if (m.at > m.acclim) {
      if (m.at === m.acclim + 1 && m.fatigue < 70) {
        m.acclim = m.at;
        gainExp(s, m, 8);
      } else {
        tire(m, 20);
        log(s, `${m.name}が高度障害(${s.mountain.nodes[m.at]!.name})`);
      }
    }
    // 風の強い高所で働くと、凍傷の危険
    if (w === 'wind' && m.at >= 2 && /工作|登|偵察|設営/.test(did) && s.rng.next() < 0.08) {
      m.gone = '凍傷';
      log(s, `${m.name}が凍傷を負い、隊を去った`);
    }
    void did;
  }
  if (s.day >= s.rules.seasonDays) endSeason(s);
}

/** シーズンを終える(BCにいない隊員は遭難扱いで去る。BCより上の物資は罰金) */
export function endSeason(s: ClimbState): void {
  const lost: { name: string; why: string }[] = [];
  for (const m of s.members) {
    if (!m.gone && m.at > 0) {
      m.gone = '下山できず遭難';
      log(s, `${m.name}が下山できず、隊を去った`);
    }
    if (m.gone) lost.push({ name: m.name, why: m.gone });
  }
  let leftFood = 0;
  let leftGear = 0;
  for (let i = 1; i < s.stock.length; i++) {
    leftFood += s.stock[i]!.food;
    leftGear += s.stock[i]!.gear;
  }
  for (const m of s.members) {
    leftFood += m.at > 0 ? m.load.food : 0;
    leftGear += m.at > 0 ? m.load.gear : 0;
  }
  const fine = (leftFood + leftGear) * s.rules.finePerItem;
  const back = s.members.filter((m) => !m.gone).length;
  const score = (s.summited ? s.rules.scoreSummit : 0) + back * s.rules.scorePerMember - fine;
  s.result = { summited: s.summited, back, lost, leftFood, leftGear, fine, score };
  s.phase = 'over';
}

/** 物資の帳簿のずれ(食料・資材それぞれ) */
export function climbLedgerGap(s: ClimbState): { food: number; gear: number } {
  const held = (k: 'food' | 'gear') => s.stock.reduce((a, x) => a + x[k], 0) + s.members.reduce((a, m) => a + m.load[k], 0);
  return {
    food: held('food') - (s.ledger.food.bought - s.ledger.food.eaten),
    gear: held('gear') - (s.ledger.gear.bought - s.ledger.gear.used),
  };
}
