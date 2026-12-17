// D 登山(作り直し)の作戦: 時刻・隊・編成・移動・体力と持久力(第1期 1c)。
// 探査・工作(1d)、キャンプ・荷揚げ・食料(1e)、天気・アタック・撤収(1f)はこの上に足す。
// 番号は docs/d-checklist.md。仮の値には「仮」と書く。
import { Rng } from '../rng';
import { type TLink, type TMountain, TERRAIN, linkId, linkM, linksAt, otherEnd, pointOf } from './map';
import { ITEM, ITEMS, type Goods, type Member, type Plan, type Stat, MEALS_PER_PACK, noGoods, startProblems } from './plan';

// ---------------- 時刻(S22・S23・S24・S26・S28) ----------------
/** 1刻み(分) */
export const TICK = 10;
/** 起床(S23。手本どおり) */
export const WAKE = 5 * 60;
/** 食事の始まり(S24。手本どおり 5:00〜6:00 と 18:00〜19:00) */
export const MEALS = [5 * 60, 18 * 60];
export const MEAL_MIN = 60;
/**
 * 引き上げの時刻(S25・S28)。プレイヤーは決めない隠れた値で、隊ごとに幅がある(ユーザーの記憶 2026-12-16・17。隊の能力で違うかは推測)。
 * この時刻を過ぎてから、目的地に着いた・作業を終えた・待機中に新しい作業を命じられたときに「撤退したい」と言う。
 * 過ぎても LATE_GRACE 分のあいだ移動・作業が終わらないときも言う。
 * 式は仮: 12:00 + 隊の持久の平均 × 2分(10分単位。12:00〜16:00)。昼過ぎに渋りだす・14時という声に合わせた
 */
export function retreatAt(s: RunState, t: Team): number {
  const avg = t.members.reduce((a, id) => a + member(s, id).stats.stamina, 0) / t.members.length;
  return Math.max(12 * 60, Math.min(16 * 60, 12 * 60 + Math.round((avg * 2) / 10) * 10));
}
/** 引き上げの時刻を過ぎてもまだ移動・作業中のとき、要望が来るまでの時間(分。手本の長さはわからない。仮) */
export const LATE_GRACE = 120;
/** 暗くなる時刻(S26。月ごとの値は仮。11月は日が短く、6月は長い) */
export const DARK: Record<number, number> = { 3: 1110, 4: 1140, 5: 1150, 6: 1170, 7: 1170, 8: 1140, 9: 1110, 10: 1080, 11: 1040, 12: 1040, 1: 1050 };
const MONTH_DAYS: Record<number, number> = { 1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 };

// ---------------- 速さ・体(仮の値) ----------------
export const RULES = {
  /**
   * 速度(画面に出す数。手本は空荷の標準的な隊で約3000、2000を切ると注意。単位と式はわからない。§3.12・§5 #35)
   * = scale ×(0.7 + 隊でいちばん低い登攀 ÷ 200)(仮)
   */
  speedScale: 3000,
  /** 画面の速度を、道の長さに沿った m/時 にする倍率(仮: 3000 → 1000m/時) */
  mPerHour: 1 / 3,
  /** これを切ると注意を出す(手本のチュートリアル「2000以下にならないように」) */
  speedWarn: 2000,
  /** 夜に強行するときの速さの倍率(S26。仮) */
  night: 0.5,
  /** この風速(m/s)以上で目に見えて遅くなる(S27。手本どおり)。倍率は仮 */
  windSlow: 25,
  windSlowRate: 0.5,
  /** この風速以上で体力(持久力)の減りが増える(S27。境目と増え方は仮) */
  windTire: 15,
  windTireRate: 1.5,
  /** 1人が運べる重さ(kg)= base + per × 運搬(仮。式はわからない) */
  capBase: 10,
  capPer: 0.4,
  /** 持久力の増減(1時間あたり。仮) */
  staminaWalk: -6,
  staminaRest: 8,
  staminaSleep: 12,
  /** 持久力が0のまま動くと体力が減る(1時間あたり。仮) */
  lifeExhausted: -3,
  /** 持久力が半分以上あれば体力が戻る(1時間あたり。仮) */
  lifeRest: 2,
};

/** リーダーが率いられる人数(S11。手本は統率で決まるが式はわからない。仮) */
export const leadCap = (lead: number): number => 2 + Math.floor(lead / 10);

// ---------------- 形 ----------------
export type Stock = Goods & { meal: number };
export const noStock = (): Stock => ({ ...noGoods(), meal: 0 });
export const STOCK_KEYS: (keyof Stock)[] = [...ITEMS, 'meal'];
export const stockKg = (s: Stock): number => ITEMS.reduce((a, k) => a + s[k] * ITEM[k].kg, 0) + s.meal * 1;

export interface RMember extends Member {
  /** 体力・持久力 0〜100(S12・S152) */
  life: number;
  stamina: number;
  team: string;
}
/** 命令(S19 のうち 1c で動くもの: 移動・帰還・BC帰還。停止は命令を消す) */
export type Order = { kind: 'move'; to: string; label: '移動' | '帰還' | 'BC帰還' };
export interface Team {
  id: string;
  n: number;
  leader: string;
  members: string[];
  /** 地点にいるときの地点。道の途中なら、直前にいた地点 */
  at: string;
  /** 道の途中: どの地点からどの地点へ、何 m 進んだか */
  on: { from: string; to: string; m: number } | null;
  /** これからたどる地点(次の地点から行き先まで) */
  path: string[];
  order: Order | null;
  /** 帰るキャンプ(S20) */
  home: string;
  /** 持っている物資(携帯食料を含む) */
  goods: Stock;
  /** 夜を強行中(S26)。朝まで */
  force: boolean;
  /** ビバーク中(S26)。朝まで */
  bivouac: boolean;
  /** 「撤退したい」に「強行してくれ」と答えた日(その日はもう聞かない。仮) */
  pushedDay: number;
  /** 移動・作業が長引いて「撤退したい」と言った日(その日は二度言わない) */
  overdueDay: number;
  /** 食事の残り時間(分) */
  eating: number;
}
export type AskKind = 'morning' | 'dusk' | 'late' | 'dark';
export interface Ask {
  kind: AskKind;
  team?: string;
  /** 'late': 待機中に命じられて保留になっている命令 */
  order?: Order;
}
export interface RunState {
  mountain: TMountain;
  seed: number;
  rngState: number;
  month: number;
  bc: string;
  /** 遠征の初日 0:00 からの分 */
  min: number;
  members: RMember[];
  teams: Team[];
  nextTeam: number;
  /** 分かっている(探査で見つけた)つながり */
  known: string[];
  /** 地点に置いてある物資 */
  stock: Record<string, Stock>;
  /** キャンプ(テントを張った地点)。BC は最初からキャンプ。テントの数は 1e で */
  camps: string[];
  /** 日ごとの風の基準(m/s。添字0=1日目)。天気(1f)で作る。1c では0 */
  windDay: number[];
  /** 返事を待っている連絡。あると時刻は止まる */
  asks: Ask[];
  log: { min: number; text: string }[];
}

export type R = { ok: true } | { ok: false; why: string };
const OK: R = { ok: true };
const NO = (why: string): R => ({ ok: false, why });

// ---------------- 便利 ----------------
export const day = (min: number): number => Math.floor(min / 1440) + 1;
export const tod = (min: number): number => min % 1440;
const hhmm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
/** 時計(S22・S211): 月-日 時:分 */
export function clock(s: RunState): string {
  let mo = s.month;
  let d = day(s.min);
  while (d > MONTH_DAYS[mo]!) {
    d -= MONTH_DAYS[mo]!;
    mo = (mo % 12) + 1;
  }
  return `${mo}月${d}日 ${hhmm(tod(s.min))}`;
}
export const isDark = (s: RunState): boolean => tod(s.min) >= (DARK[s.month] ?? 1110) || tod(s.min) < WAKE;
export const member = (s: RunState, id: string): RMember => s.members.find((m) => m.id === id)!;
export const team = (s: RunState, id: string): Team | undefined => s.teams.find((t) => t.id === id);
export const teamName = (t: Team): string => `${t.n}隊`;
export const teamMembers = (s: RunState, t: Team): RMember[] => t.members.map((id) => member(s, id));
const log = (s: RunState, text: string) => s.log.push({ min: s.min, text });

/** 風速(m/s)。その日の基準 × 地点の風の当たり方(S41・S48・S182)。式は仮 */
export function windAt(s: RunState, point: string): number {
  const base = s.windDay[day(s.min) - 1] ?? 0;
  return Math.round(base * (0.5 + pointOf(s.mountain, point).wind));
}

// ---------------- 始める ----------------
/** 計画から作戦を始める。全員が1つの隊で BC にいる(S17。ユーザー確認)。物資は BC に置いてある */
export function startRun(plan: Plan, seed: number): RunState {
  const probs = startProblems(plan);
  if (probs.length) throw new Error(`出発できない: ${probs.join('・')}`);
  const bc = plan.bc!;
  const members: RMember[] = plan.roster
    .filter((m) => plan.party.includes(m.id))
    .map((m) => ({ ...m, stats: { ...m.stats }, life: 100, stamina: 100, team: 't1' }));
  const leader = members.reduce((a, b) => (b.stats.lead > a.stats.lead ? b : a)).id;
  const t: Team = {
    id: 't1',
    n: 1,
    leader,
    members: members.map((m) => m.id),
    at: bc,
    on: null,
    path: [],
    order: null,
    home: bc,
    goods: noStock(),
    force: false,
    bivouac: false,
    pushedDay: 0,
    overdueDay: 0,
    eating: 0,
  };
  const s: RunState = {
    mountain: plan.mountain,
    seed,
    rngState: new Rng(seed).state,
    month: plan.month!,
    bc,
    min: WAKE,
    members,
    teams: [t],
    nextTeam: 2,
    known: [],
    stock: { [bc]: { ...plan.buy, meal: 0 } },
    camps: [bc],
    windDay: [],
    asks: [{ kind: 'morning' }],
    log: [],
  };
  log(s, `${pointOf(s.mountain, bc).name ?? bc}に着いた。${members.length}人`);
  return s;
}

// ---------------- 隊の能力(S18) ----------------
/** 1人が運べる重さ(kg。仮) */
export const memberCap = (m: Member): number => RULES.capBase + m.stats.carry * RULES.capPer;
const minStat = (s: RunState, t: Team, k: Stat) => Math.min(...teamMembers(s, t).map((m) => m.stats[k]));
const avgStat = (s: RunState, t: Team, k: Stat) => Math.round(teamMembers(s, t).reduce((a, m) => a + m.stats[k], 0) / t.members.length);
export interface TeamAbility {
  /** 速度(画面の数。荷の重さを入れる前の基本。地形・夜・風は入れない) */
  speed: number;
  /** 速度(画面の数。荷の重さを入れたもの) */
  speedLoaded: number;
  /** 登壁: いちばん高い1人(S49) */
  wall: number;
  scout: number;
  dodge: number;
  /** 運搬(kg): 運べる重さの合計 */
  cap: number;
  /** 総荷重量(kg) */
  load: number;
  /** 率いられる人数 */
  leadCap: number;
}
export function teamAbility(s: RunState, t: Team): TeamAbility {
  const speed = Math.round(RULES.speedScale * (0.7 + minStat(s, t, 'climb') / 200));
  const cap = Math.round(teamMembers(s, t).reduce((a, m) => a + memberCap(m), 0));
  const load = stockKg(t.goods);
  // 速度 = 基本速度 ×(1 − 0.5 × 荷重 ÷ 運搬上限)。上限を超えると動けない(手本の画面で検算した式。§3.8)
  const speedLoaded = load > cap ? 0 : Math.round(speed * (1 - (0.5 * load) / cap));
  return {
    speed,
    speedLoaded,
    wall: Math.max(...teamMembers(s, t).map((m) => m.stats.wall)),
    scout: avgStat(s, t, 'scout'),
    dodge: avgStat(s, t, 'dodge'),
    cap,
    load,
    leadCap: leadCap(member(s, t.leader).stats.lead),
  };
}

// ---------------- 編成(S11・S16・S17) ----------------
/** 編成できる隊: 地点にいて、命令を実行していない(移動中・作業中は編成できない) */
export const canForm = (t: Team): boolean => !t.on && !t.order && !t.eating;

/** 隊員を抜き出して新しい隊を作る。リーダーは抜き出した中で統率がいちばん高い人 */
export function newTeam(s: RunState, from: string, ids: string[]): R & { team?: Team } {
  const src = team(s, from);
  if (!src || !canForm(src)) return NO('移動中・作業中の隊は編成できない');
  if (!ids.length || ids.some((id) => !src.members.includes(id))) return NO('隊員の指定が正しくない');
  if (ids.length >= src.members.length) return NO('全員を抜くと元の隊と同じになる');
  const leader = ids.reduce((a, b) => (member(s, b).stats.lead > member(s, a).stats.lead ? b : a));
  const cap = leadCap(member(s, leader).stats.lead);
  if (ids.length > cap) return NO(`統率が足りない(${member(s, leader).name}が率いられるのは${cap}人まで)`);
  const t: Team = { ...src, id: `t${s.nextTeam}`, n: s.nextTeam, leader, members: [...ids], goods: noStock(), path: [], order: null, pushedDay: 0, overdueDay: 0, eating: 0 };
  s.nextTeam++;
  src.members = src.members.filter((id) => !ids.includes(id));
  if (!src.members.includes(src.leader)) src.leader = src.members.reduce((a, b) => (member(s, b).stats.lead > member(s, a).stats.lead ? b : a));
  for (const id of ids) member(s, id).team = t.id;
  s.teams.push(t);
  return { ok: true, team: t };
}

/** 隊員を、同じ地点で止まっている別の隊へ移す。移す先が統率の上限なら移せない。最後の1人なら元の隊はなくなり、荷は移す先へ */
export function moveMember(s: RunState, id: string, to: string): R {
  const m = member(s, id);
  const src = team(s, m.team);
  const dst = team(s, to);
  if (!src || !dst || src === dst) return NO('隊の指定が正しくない');
  if (!canForm(src) || !canForm(dst)) return NO('移動中・作業中の隊は編成できない');
  if (src.at !== dst.at) return NO('同じ地点にいる隊どうしだけ');
  const cap = leadCap(member(s, dst.leader).stats.lead);
  if (dst.members.length + 1 > cap) return NO(`${teamName(dst)}は統率の上限(${cap}人)に達している`);
  src.members = src.members.filter((x) => x !== id);
  dst.members.push(id);
  m.team = dst.id;
  if (!src.members.length) {
    for (const k of STOCK_KEYS) dst.goods[k] += src.goods[k];
    s.teams = s.teams.filter((t) => t !== src);
  } else if (src.leader === id) {
    src.leader = src.members.reduce((a, b) => (member(s, b).stats.lead > member(s, a).stats.lead ? b : a));
  }
  return OK;
}

export function setLeader(s: RunState, teamId: string, id: string): R {
  const t = team(s, teamId);
  if (!t || !t.members.includes(id)) return NO('隊員の指定が正しくない');
  if (!canForm(t)) return NO('移動中・作業中の隊は編成できない');
  const cap = leadCap(member(s, id).stats.lead);
  if (cap < t.members.length) return NO(`${member(s, id).name}の統率では${cap}人までしか率いられない`);
  t.leader = id;
  return OK;
}

/** 物資を移す(S17): 地点 ↔ 隊、または同じ地点の隊どうし。from/to は隊の id か 'here'(その地点に置いてある物資) */
export function moveGoods(s: RunState, teamId: string, other: string, item: keyof Stock, n: number): R {
  const t = team(s, teamId);
  if (!t || !canForm(t)) return NO('移動中・作業中の隊は物資を移せない');
  if (!Number.isInteger(n) || n === 0) return NO('数は0でない整数');
  let src: Stock;
  let dst: Stock;
  if (other === 'here') {
    const here = (s.stock[t.at] ??= noStock());
    // n > 0: 地点 → 隊(積む)、n < 0: 隊 → 地点(置く)
    [src, dst] = n > 0 ? [here, t.goods] : [t.goods, here];
  } else {
    const o = team(s, other);
    if (!o || o === t || !canForm(o) || o.at !== t.at) return NO('同じ地点で止まっている隊どうしだけ');
    [src, dst] = n > 0 ? [o.goods, t.goods] : [t.goods, o.goods];
  }
  const k = Math.abs(n);
  if (src[item] < k) return NO('数が足りない');
  src[item] -= k;
  dst[item] += k;
  return OK;
}

// ---------------- 命令(S19・S20・S21) ----------------
const knownSet = (s: RunState) => new Set(s.known);
/** 分かっているつながりだけで、from から to への最短の地点の並び(from は含まない) */
export function knownPath(s: RunState, from: string, to: string): string[] | null {
  if (from === to) return [];
  const known = knownSet(s);
  const dist: Record<string, number> = { [from]: 0 };
  const prev: Record<string, string> = {};
  const open = new Set([from]);
  while (open.size) {
    let cur = '';
    let best = Infinity;
    for (const id of open) if (dist[id]! < best) [cur, best] = [id, dist[id]!];
    open.delete(cur);
    if (cur === to) break;
    for (const l of linksAt(s.mountain, cur)) {
      if (!known.has(linkId(l))) continue;
      const nx = otherEnd(l, cur);
      const d = best + linkM(s.mountain, l);
      if (d < (dist[nx] ?? Infinity)) {
        dist[nx] = d;
        prev[nx] = cur;
        open.add(nx);
      }
    }
  }
  if (!(to in dist)) return null;
  const out: string[] = [];
  for (let c = to; c !== from; c = prev[c]!) out.unshift(c);
  return out;
}
const linkOf = (s: RunState, a: string, b: string): TLink => s.mountain.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))!;

/** 移動の命令(S19 移動・帰還・BC帰還)。道の途中からでも、近い方の端から行く */
export function orderMove(s: RunState, teamId: string, to: string, label: Order['label'] = '移動'): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  const ab = teamAbility(s, t);
  if (t.members.length > ab.leadCap) return NO(`人数が多すぎて率いられない(${t.members.length}/${ab.leadCap}人)。編成で隊を分ける`);
  if (ab.load > ab.cap) return NO(`荷が重すぎて動けない(${Math.round(ab.load)}/${ab.cap}kg)`);
  if (t.on) {
    const L = linkOf(s, t.on.from, t.on.to);
    const len = linkM(s.mountain, L);
    const viaTo = knownPath(s, t.on.to, to);
    const viaFrom = knownPath(s, t.on.from, to);
    const cost = (p: string[] | null, start: string, first: number) => {
      if (!p) return Infinity;
      let d = first;
      let cur = start;
      for (const nx of p) {
        d += linkM(s.mountain, linkOf(s, cur, nx));
        cur = nx;
      }
      return d;
    };
    const cTo = cost(viaTo, t.on.to, len - t.on.m);
    const cFrom = cost(viaFrom, t.on.from, t.on.m);
    if (cTo === Infinity && cFrom === Infinity) return NO('分かっている道では行けない');
    if (cFrom < cTo) {
      // 向きを変えて戻る
      t.on = { from: t.on.to, to: t.on.from, m: len - t.on.m };
      t.path = [t.on.to, ...viaFrom!];
    } else {
      t.path = [t.on.to, ...viaTo!];
    }
  } else {
    if (t.at === to) return NO('もうそこにいる');
    const p = knownPath(s, t.at, to);
    if (!p) return NO('分かっている道では行けない');
    t.path = p;
  }
  // 引き上げの時刻を過ぎて、待機中の隊に新しく行かせる(帰る命令は別): 「今日はもう遅いので…」(S25・S28)
  if (label === '移動' && !t.order && !t.on && isLate(s, t)) {
    t.path = [];
    s.asks.push({ kind: 'late', team: t.id, order: { kind: 'move', to, label } });
    log(s, `${teamName(t)}: 「今日はもう遅いので…」`);
    return OK;
  }
  t.order = { kind: 'move', to, label };
  t.bivouac = false;
  log(s, `${teamName(t)}: ${label}(${pointOf(s.mountain, to).name ?? to}へ)`);
  return OK;
}
/** 引き上げの時刻を過ぎていて、その日まだ強行を頼まれていない(夜は暗くなったときの報告で扱う) */
const isLate = (s: RunState, t: Team): boolean => !isDark(s) && tod(s.min) >= retreatAt(s, t) && t.pushedDay !== day(s.min);
/** 保留していた移動を、強行で始める */
function applyMove(s: RunState, t: Team, to: string, label: Order['label']): void {
  const p = knownPath(s, t.at, to);
  if (!p) return void log(s, `${teamName(t)}: 行けない`);
  t.path = p;
  t.order = { kind: 'move', to, label };
  t.bivouac = false;
  log(s, `${teamName(t)}: ${label}(${pointOf(s.mountain, to).name ?? to}へ。強行)`);
}
/** 移動・作業が終わったとき(S25): 引き上げの時刻を過ぎていて、帰るキャンプでなければ「撤退したい」 */
function afterTask(s: RunState, t: Team, label: Order['label']): void {
  if (label === '移動' && t.at !== t.home && isLate(s, t)) {
    s.asks.push({ kind: 'dusk', team: t.id });
    log(s, `${teamName(t)}: 「撤退したい」`);
  }
}
/** 帰還: 帰るキャンプへ(S19・S20) */
export const orderHome = (s: RunState, teamId: string): R => orderMove(s, teamId, team(s, teamId)?.home ?? s.bc, '帰還');
/** BC帰還(S19) */
export const orderBC = (s: RunState, teamId: string): R => orderMove(s, teamId, s.bc, 'BC帰還');
/** 停止(S19): 命令をやめて、その場(道の途中ならそこ)で止まる */
export function orderStop(s: RunState, teamId: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  t.order = null;
  t.path = [];
  log(s, `${teamName(t)}: 停止`);
  return OK;
}
/** 帰還先変更(S19・S20): キャンプのある地点だけ */
export function setHome(s: RunState, teamId: string, point: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!s.camps.includes(point)) return NO('キャンプのある地点だけ');
  t.home = point;
  return OK;
}

// ---------------- 連絡への返事(S23・S25・S26) ----------------
export type Answer = 'go' | 'allwait' | 'retreat' | 'push' | 'bivouac' | 'force';
export const ANSWER_TEXT: Record<Answer, string> = {
  go: '今日の行動を始める',
  allwait: '全員待機',
  retreat: '了解、撤退してくれ',
  push: '申し訳ないが強行してくれ',
  bivouac: '了解、ビバークしてくれ',
  force: '夜も強行してくれ',
};
export const answersFor = (k: AskKind): Answer[] => (k === 'morning' ? ['go', 'allwait'] : k === 'dusk' || k === 'late' ? ['retreat', 'push'] : ['bivouac', 'force']);

export function answer(s: RunState, i: number, a: Answer): R {
  const ask = s.asks[i];
  if (!ask || !answersFor(ask.kind).includes(a)) return NO('その返事はできない');
  const t = ask.team ? team(s, ask.team) : undefined;
  if (ask.kind === 'morning' && a === 'allwait') {
    for (const x of s.teams) {
      x.order = null;
      x.path = [];
    }
    log(s, '全員待機');
  }
  if ((ask.kind === 'dusk' || ask.kind === 'late') && t) {
    if (a === 'retreat') {
      if (t.at !== t.home || t.on) {
        const r = orderHome(s, t.id);
        if (!r.ok) log(s, `${teamName(t)}: 撤退できない(${r.why})`);
      } else if (ask.kind === 'late') log(s, `${teamName(t)}: 今日はここで休む`);
    } else {
      t.pushedDay = day(s.min);
      if (ask.kind === 'late' && ask.order) applyMove(s, t, ask.order.to, ask.order.label);
    }
  }
  if (ask.kind === 'dark' && t) {
    if (a === 'force') {
      t.force = true;
      t.bivouac = false;
      log(s, `${teamName(t)}: 夜も強行`);
    } else t.bivouac = true;
  }
  s.asks.splice(i, 1);
  return OK;
}

// ---------------- 1刻み進める ----------------
const moving = (t: Team) => !!t.order && !t.eating && !t.bivouac;

/** 地形の速さ(いま歩いているつながりの、入っていく先の地点の地形。頂上へは手前の地形) */
function terrainRate(s: RunState, t: Team): number {
  const to = pointOf(s.mountain, t.on ? t.on.to : t.path[0]!);
  const from = pointOf(s.mountain, t.on ? t.on.from : t.at);
  return TERRAIN[to.summit ? from.t : to.t].speed;
}

/** いまの速さ(道の長さに沿った m/時): 荷の重さ・地形・夜・風を入れたもの */
export function speedNow(s: RunState, t: Team): number {
  if (!t.order || !(t.on || t.path.length)) return 0;
  let v = teamAbility(s, t).speedLoaded * RULES.mPerHour * terrainRate(s, t);
  if (isDark(s)) v *= RULES.night;
  if (windAt(s, t.at) >= RULES.windSlow) v *= RULES.windSlowRate;
  return v;
}

function walk(s: RunState, t: Team): void {
  // 残り時間で数える(つながりごとに地形の速さが違うため)
  let left = TICK;
  while (left > 0 && (t.on || t.path.length)) {
    if (!t.on) t.on = { from: t.at, to: t.path[0]!, m: 0 };
    const v = speedNow(s, t);
    if (v <= 0) return;
    const len = linkM(s.mountain, linkOf(s, t.on.from, t.on.to));
    const need = ((len - t.on.m) / v) * 60;
    if (left < need) {
      t.on.m += (v * left) / 60;
      left = 0;
    } else {
      left -= need;
      t.at = t.on.to;
      t.on = null;
      t.path.shift();
      if (!t.path.length) {
        log(s, `${teamName(t)}: ${pointOf(s.mountain, t.at).name ?? '地点'}(${pointOf(s.mountain, t.at).alt}m)に着いた`);
        const label = t.order!.label;
        t.order = null;
        afterTask(s, t, label);
        return;
      }
    }
  }
}

/** 体力と持久力(S12・S152。量は仮) */
function body(s: RunState, t: Team, walked: boolean): void {
  const h = TICK / 60;
  const windy = windAt(s, t.at) >= RULES.windTire ? RULES.windTireRate : 1;
  const sleeping = !walked && isDark(s);
  for (const m of teamMembers(s, t)) {
    if (walked) {
      m.stamina += RULES.staminaWalk * windy * h;
      if (m.stamina <= 0) m.life += RULES.lifeExhausted * h;
    } else {
      m.stamina += (sleeping ? RULES.staminaSleep : RULES.staminaRest) * h;
      if (m.stamina >= 50) m.life += RULES.lifeRest * h;
    }
    m.stamina = Math.max(0, Math.min(100, m.stamina));
    m.life = Math.max(0, Math.min(100, m.life));
  }
}

/** 食事(S24): 携帯食料を持っていればその場で食べる。地点で止まっていれば置いてある携帯食料、なければパックを開けて食べる */
function meal(s: RunState, t: Team): void {
  const n = t.members.length;
  let ate = Math.min(n, t.goods.meal);
  t.goods.meal -= ate;
  if (ate < n && !t.on && !t.order) {
    const here = s.stock[t.at];
    if (here) {
      const m1 = Math.min(n - ate, here.meal);
      here.meal -= m1;
      ate += m1;
      while (ate < n && here.pack > 0) {
        here.pack--;
        here.meal += MEALS_PER_PACK;
        const m2 = Math.min(n - ate, here.meal);
        here.meal -= m2;
        ate += m2;
      }
    }
  }
  if (ate > 0) t.eating = MEAL_MIN;
}

/** 1刻み(10分)進める。返事待ちの連絡があれば進まない */
export function tick(s: RunState): boolean {
  if (s.asks.length) return false;
  s.min += TICK;
  const now = tod(s.min);
  const d = day(s.min);
  // 朝(S23)
  if (now === WAKE) {
    for (const t of s.teams) {
      t.force = false;
      t.bivouac = false;
    }
    s.asks.push({ kind: 'morning' });
    log(s, `${d}日目の朝`);
  }
  // 食事(S24)
  if (MEALS.includes(now)) for (const t of s.teams) meal(s, t);
  // 引き上げの時刻を過ぎても長引いている(S25・S28)
  for (const t of s.teams) {
    if (t.order && t.order.label === '移動' && t.overdueDay !== d && isLate(s, t) && now >= retreatAt(s, t) + LATE_GRACE) {
      t.overdueDay = d;
      s.asks.push({ kind: 'dusk', team: t.id });
      log(s, `${teamName(t)}: 「撤退したい」`);
    }
  }
  // 暗くなる(S26)
  if (now === (DARK[s.month] ?? 1110)) {
    for (const t of s.teams) {
      if (t.order && !t.force) {
        t.bivouac = true;
        s.asks.push({ kind: 'dark', team: t.id });
        log(s, `${teamName(t)}: 暗くなったのでビバークする`);
      }
    }
  }
  for (const t of s.teams) {
    const go = moving(t);
    if (go) walk(s, t);
    if (t.eating) t.eating = Math.max(0, t.eating - TICK);
    body(s, t, go);
  }
  return true;
}

/** 返事待ちになるか、n 刻み進むまで進める。進んだ刻みの数を返す */
export function runUntilStop(s: RunState, n: number): number {
  let i = 0;
  while (i < n && tick(s)) i++;
  return i;
}
