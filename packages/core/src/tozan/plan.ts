// D 登山(作り直し)の計画: 山と BC・時期・隊員・予算(照らし合わせ表 P1〜P5・S1〜S8)。
// 番号は docs/d-checklist.md。仮の値には「仮」と書く。
import { Rng } from '../rng';
import { type TBC, type TMountain, pointOf, routeKits, routeM } from './map';

// ---------------- 物資(S1・S2) ----------------
/** 買える物資 6種(S1)。携帯食料はパックを開けてできるもので、買えない */
export type Item = 'pack' | 'oxy' | 'tent' | 'rope' | 'wall' | 'level';
export const ITEMS: Item[] = ['pack', 'oxy', 'tent', 'rope', 'wall', 'level'];
export const ITEM: Record<Item, { name: string; price: number; kg: number }> = {
  // 単価と重さは手本どおり(S2)
  pack: { name: '食料パック', price: 3000, kg: 10 },
  oxy: { name: '酸素ボンベ', price: 15000, kg: 8 },
  tent: { name: 'テント', price: 3000, kg: 3 },
  rope: { name: '登攀セット', price: 3000, kg: 6 },
  wall: { name: '登壁セット', price: 4000, kg: 8 },
  level: { name: '整地セット', price: 3000, kg: 5 },
};
export type Goods = Record<Item, number>;
export const noGoods = (): Goods => ({ pack: 0, oxy: 0, tent: 0, rope: 0, wall: 0, level: 0 });
/** 食料パック1つの食数(手本どおり。§3.8) */
export const MEALS_PER_PACK = 10;
/** 1日の食事の回数(手本どおり。§3.4) */
export const MEALS_PER_DAY = 2;
/** テント1張に泊まれる人数(手本どおり。§3.7) */
export const TENT_PEOPLE = 3;
export const goodsKg = (g: Goods): number => ITEMS.reduce((a, k) => a + g[k] * ITEM[k].kg, 0);
export const goodsYen = (g: Goods): number => ITEMS.reduce((a, k) => a + g[k] * ITEM[k].price, 0);

// ---------------- 隊員(S8・P4) ----------------
/** 能力 8つ(S8) */
export type Stat = 'life' | 'stamina' | 'carry' | 'scout' | 'climb' | 'wall' | 'dodge' | 'lead';
export const STATS: Stat[] = ['life', 'stamina', 'carry', 'scout', 'climb', 'wall', 'dodge', 'lead'];
export const STAT_NAME: Record<Stat, string> = {
  life: '体力',
  stamina: '持久',
  carry: '運搬',
  scout: '探査',
  climb: '登攀',
  wall: '登壁',
  dodge: '回避',
  lead: '統率',
};
export interface Member {
  id: string;
  name: string;
  stats: Record<Stat, number>;
  /** 高所の経験: これまでに行った最も高い標高(m)。S8「ほかに高所の経験」。中身の意味は仮 */
  highest: number;
  /** 高所経験値(pt。手本の成長の足跡に「高所経験値 3707→4149」。高い所にいた時間で溜まる。溜まり方は仮。第3期 3a) */
  exp: number;
  /** 年齢と、隊に入って何年目か(手本の個人画面「N年目・年齢」。第3期 3b。50歳前後で引退 S202) */
  age: number;
  years: number;
}

// ---------------- 成長とランク(第3期 3a。S13・S14・S241) ----------------
/** ランク(手本の画面に D・C・B・A・AA・S・SS・SSS が出ている。並びと決まり方はわからない。仮) */
export const RANKS = ['D', 'C', 'B', 'A', 'AA', 'S', 'SS', 'SSS'] as const;
export type Rank = (typeof RANKS)[number];
/** ランクの境目(8つの能力の平均 + 高所経験値 ÷ 200 で決める。仮) */
export const RANK_AT = [0, 35, 45, 55, 63, 71, 79, 87];
export function rankOf(m: Member): Rank {
  const score = STATS.reduce((a, k) => a + m.stats[k], 0) / STATS.length + m.exp / 200;
  let i = 0;
  while (i + 1 < RANKS.length && score >= RANK_AT[i + 1]!) i++;
  return RANKS[i]!;
}
/** 能力の上限(S13。手本どおり) */
export const STAT_MAX = 99;
/** 登録できる隊員の上限(P4。ユーザーの記憶「多分36」) */
export const ROSTER_MAX = 36;
/** 山に連れて行ける隊員の上限(P4。ユーザーの記憶「多分24」) */
export const PARTY_MAX = 24;
/** 最初の隊員の数(S202。動画の要約 G による。第3期で確かめる) */
export const FIRST_MEMBERS = 8;

// 名前は自作(手本の隊員名は使わない)
const NAMES = [
  '沢井', '森', '葛西', '早川', '三島', '吉岡', '南', '有村', '桐生', '野口', '菅原', '片桐',
  '大槻', '岩瀬', '小田切', '戸川', '仁科', '真壁', '久住', '国見', '白井', '柚木', '堀内', '高森',
  '水野', '笹本', '浅間', '千早', '日向', '加賀', '尾瀬', '黒部', '立花', '神原', '樫村', '室井',
];

/** 新しい隊員(最初は経験が浅い。能力の幅は仮) */
export function newMember(rng: Rng, i: number): Member {
  const r = () => rng.int(20, 60);
  return {
    id: `m${i + 1}`,
    name: NAMES[i % NAMES.length]!,
    stats: { life: r(), stamina: r(), carry: r(), scout: r(), climb: r(), wall: r(), dodge: r(), lead: r() },
    highest: 0,
    exp: 0,
    // 年齢は乱数を使わずに決める(既存の隊員の能力の出方を変えないため)。22〜37歳(仮)
    age: 22 + ((i * 7) % 16),
    years: 0,
  };
}

// ---------------- 時期(P3) ----------------
/** 選べる月(3月〜1月。P3) */
export const MONTHS = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1];
/** 月の傾向(手本の傾向を自作の文で。§3.9) */
export const MONTH_NOTE: Record<number, string> = {
  3: '天気は変わりやすい。標準的',
  4: '春。天気は安定に向かう',
  5: '暖かくなり、とても登りやすい',
  6: '天気が安定し、日が長い。いちばん登りやすい',
  7: 'モンスーン。悪天候が多く、雪崩も多い',
  8: 'モンスーンが続く。一年でいちばん暖かい',
  9: '暖かく安定していて、登りやすい',
  10: 'とても安定している。じっくり挑める',
  11: '安定しているが、日が短く動ける時間が短い',
  12: '本格的な冬。天気が厳しい',
  1: '厳冬期。いちばん難しい',
};

// ---------------- お金(S3・S4・S6) ----------------
export interface Money {
  /** 隊員積立金 1人あたり(S3。手本どおり) */
  fundPer: number;
  /** 渡航費用 1人あたり(S4。手本どおり) */
  travelPer: number;
  /** 登山料(山ごと。S4。額は仮) */
  fee: number;
  /** 協賛金(S6。1年目の額は仮) */
  sponsor: number;
  /** 繰越し金(S3。第3期で入れる。第1期は0) */
  carry: number;
}
export const MONEY: Money = { fundPer: 100000, travelPer: 16000, fee: 300000, sponsor: 500000, carry: 0 };

/** 自動設定で目安にする作戦の日数(仮。手本の見積もり方はわからない) */
export const AUTO_DAYS = 40;

// ---------------- 計画 ----------------
export interface Plan {
  mountain: TMountain;
  money: Money;
  /** 選んだ BC(P2) */
  bc: string | null;
  /** 選んだ月(P3) */
  month: number | null;
  /** 登録している隊員(P4。最大36) */
  roster: Member[];
  /** 山に連れて行く隊員の id(P4。最大24) */
  party: string[];
  /** 買う物資(P5) */
  buy: Goods;
}

export function createPlan(seed: number, mountain: TMountain, money: Money = MONEY): Plan {
  const rng = new Rng(seed);
  const roster = Array.from({ length: FIRST_MEMBERS }, (_, i) => newMember(rng, i));
  return { mountain, money, bc: null, month: null, roster, party: [], buy: noGoods() };
}

/** 計画の操作の結果。ok でなければ理由 */
export type R = { ok: true } | { ok: false; why: string };
const OK: R = { ok: true };
const NO = (why: string): R => ({ ok: false, why });

export function chooseBC(p: Plan, bc: string): R {
  if (!p.mountain.bcs.some((b) => b.id === bc)) return NO('その BC はない');
  p.bc = bc;
  return OK;
}
export function chooseMonth(p: Plan, month: number): R {
  if (!MONTHS.includes(month)) return NO('2月は登れない(3月〜1月から選ぶ)');
  p.month = month;
  return OK;
}

/** 隊員を山に連れて行く/外す(P4) */
export function setJoin(p: Plan, id: string, join: boolean): R {
  if (!p.roster.some((m) => m.id === id)) return NO('登録していない隊員');
  const has = p.party.includes(id);
  if (join && !has) {
    if (p.party.length >= PARTY_MAX) return NO(`山に連れて行けるのは ${PARTY_MAX} 人まで`);
    p.party.push(id);
  } else if (!join && has) {
    p.party = p.party.filter((x) => x !== id);
  }
  return OK;
}
/** 全員参加(P4)。上限を超える分は、登録の順で外れる */
export function joinAll(p: Plan): void {
  p.party = p.roster.slice(0, PARTY_MAX).map((m) => m.id);
}
/** 隊員を登録する(P4。第1期は募集がないので、テストと第3期のため) */
export function addMember(p: Plan, rng: Rng): R {
  if (p.roster.length >= ROSTER_MAX) return NO(`登録できるのは ${ROSTER_MAX} 人まで`);
  const used = new Set(p.roster.map((m) => m.id));
  let i = p.roster.length;
  while (used.has(`m${i + 1}`)) i++;
  p.roster.push(newMember(rng, i));
  return OK;
}

/** 予算の内訳(S3・S4)。送料はない(S5。ユーザー決定) */
export interface Budget {
  fund: number;
  sponsor: number;
  carry: number;
  income: number;
  fee: number;
  travel: number;
  goods: number;
  expense: number;
  /** 残り(マイナスなら出発できない) */
  rest: number;
}
export function budget(p: Plan): Budget {
  const n = p.party.length;
  const fund = p.money.fundPer * n;
  const travel = p.money.travelPer * n;
  const goods = goodsYen(p.buy);
  const income = fund + p.money.sponsor + p.money.carry;
  const expense = p.money.fee + travel + goods;
  return { fund, sponsor: p.money.sponsor, carry: p.money.carry, income, fee: p.money.fee, travel, goods, expense, rest: income - expense };
}

/** 物資の数を決める(P5)。お金が足りなければ断る */
export function setBuy(p: Plan, item: Item, n: number): R {
  if (!Number.isInteger(n) || n < 0) return NO('数は0以上の整数');
  const before = p.buy[item];
  p.buy[item] = n;
  if (n > before && budget(p).rest < 0) {
    p.buy[item] = before;
    return NO('お金が足りない');
  }
  return OK;
}

/**
 * 予想作戦可能日数(P5): 買った食料で、連れて行く全員が1日2食食べて何日もつか。
 * 手本でこの数がどう決まるかはわからない(「人数 × 日数 × 2食」と食料が一致した例がある。S7)。
 * 食料から逆に数える読み方は仮(ユーザーも不明。2026-12-16。d-model-spec §4 問い17)
 */
export function expectedDays(p: Plan): number {
  const n = p.party.length;
  if (!n) return 0;
  return Math.floor((p.buy.pack * MEALS_PER_PACK) / (n * MEALS_PER_DAY));
}

/** 食料の自動設定(S7): 人数 × 日数 × 1日2食 の食数をパックで */
export function autoPacks(people: number, days: number): number {
  return Math.ceil((people * days * MEALS_PER_DAY) / MEALS_PER_PACK);
}

/**
 * 自動設定(P5)。食料は S7 の式。ほかの物資の決め方は手本でわからないので仮:
 * テント = 全員が泊まれる数 × 3か所(BC と キャンプ2つ)、登攀・登壁セット = その BC のルートで最も多く要る数、整地セット 2、酸素 0。
 * お金が足りなければ、食料以外を減らさず、食料の日数を減らして合わせる
 */
export function autoBuy(p: Plan): R {
  if (!p.bc) return NO('先に BC を選ぶ');
  const n = p.party.length;
  if (!n) return NO('先に隊員を選ぶ');
  const info = bcInfo(p.mountain, p.bc);
  const g = noGoods();
  g.tent = Math.ceil(n / TENT_PEOPLE) * 3;
  g.rope = Math.max(...info.routes.map((r) => r.kits.rope));
  g.wall = Math.max(...info.routes.map((r) => r.kits.wall));
  g.level = 2;
  let days = AUTO_DAYS;
  g.pack = autoPacks(n, days);
  p.buy = g;
  while (budget(p).rest < 0 && days > 0) {
    days--;
    g.pack = autoPacks(n, days);
  }
  if (budget(p).rest < 0) return NO('食料なしでもお金が足りない');
  return OK;
}

/** BC の見積もり(P2): 予想の標高差・ルートごとの総距離と道具。作戦回数・登頂回数は第3期(記録) */
export interface BCInfo {
  bc: TBC;
  alt: number;
  heightDiff: number;
  /** 予想のルート総距離: いちばん短いルート(m)。手本が BC ごとに1つの数を出す決め方はわからないので仮 */
  routeM: number;
  routes: { name: string; m: number; kits: { rope: number; wall: number } }[];
}
export function bcInfo(m: TMountain, id: string): BCInfo {
  const bc = m.bcs.find((b) => b.id === id);
  if (!bc) throw new Error(`BC ${id} がない`);
  const alt = pointOf(m, id).alt;
  const routes = bc.routes.map((r) => ({ name: r.name, m: Math.round(routeM(m, r.keys)), kits: routeKits(m, r.keys) }));
  return { bc, alt, heightDiff: pointOf(m, m.summit).alt - alt, routeM: Math.min(...routes.map((r) => r.m)), routes };
}

/** 出発できるか(できない理由の一覧) */
export function startProblems(p: Plan): string[] {
  const out: string[] = [];
  if (!p.bc) out.push('BC を選んでいない');
  if (p.month === null) out.push('時期を選んでいない');
  if (!p.party.length) out.push('山に行く隊員がいない');
  if (budget(p).rest < 0) out.push('お金が足りない');
  return out;
}
