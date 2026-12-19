// D 登山(作り直し)第3期 3b: 年をまたぐ(P9・S3・S6・S15・S183・S202)。番号は docs/d-checklist.md。
// 手本で分かっているのは「撤収のあと能力が伸び、1年が経つ。新年度に隊員を募集する」「繰越し金がある」「ゴミを残すと協賛金が得られなくなる」
// 「50歳前後で引退」「開いたルートの情報が翌年に残る」まで。式と数はすべて仮。
import { Rng } from '../rng';
import { type TMountain } from './map';
import { type Member, type Plan, MONEY, ROSTER_MAX, budget, createPlan, newMember } from './plan';
import { type Knowledge, type RunState } from './run';
import { type Award, type Clip, type EvalYear, type Evaluation, TITLES, awardsOf, clipOf, evaluate, summaryOf, titleOf } from './record';

/** 1年の記録(S243 の元になる) */
export interface YearRecord {
  year: number;
  month: number;
  /** 山(3c)。3b の保存には無いので upgradeCampaign で埋める */
  mountain: string;
  mountainName: string;
  bc: string;
  bcName: string;
  /** 参加した人数・登頂した人数(延べでなくその年の人数)・確定ルートの総距離・最高到達(3c。S168・S240) */
  participants: number;
  summitN: number;
  routeM: number;
  highest: number;
  days: number;
  summits: number;
  summiters: string[];
  garbageKg: number;
  surplusKg: number;
  /** 重傷で隊を去った・病院へ送られた・引退した隊員の名前 */
  out: string[];
  hospital: string[];
  retired: string[];
  /** その年の収入と支出(繰越し金・協賛金) */
  carry: number;
  sponsor: number;
}
export interface Campaign {
  v: 1;
  /** 何年目か(1から) */
  year: number;
  seed: number;
  roster: Member[];
  /** 次の年の協賛金と繰越し金(S3・S6) */
  sponsor: number;
  carry: number;
  /** 山ごとに分かっている道(S183) */
  knowledge: Record<string, Knowledge>;
  history: YearRecord[];
  /** 新年度の応募者(S15。年1回) */
  applicants: Member[];
  /** 次に付ける隊員の番号 */
  nextId: number;
  /** 表彰・新聞の切り抜き・隊長の称号の移り変わり(3c。S170・S242) */
  awards: Award[];
  clips: Clip[];
  titles: { year: number; name: string }[];
}

export const CAMPAIGN_RULES = {
  /** 引退する年齢(S202「50歳前後」。仮) */
  retireAge: 50,
  /** 協賛金の基本(1年目と同じ。仮) */
  sponsorBase: MONEY.sponsor,
  /** 山に残したゴミ 1kg ごとに減る協賛金(§2.4「ゴミは翌年の協賛金を減らす」。式はわからない §4 問い9。仮) */
  sponsorPerKg: 5000,
  /** 登頂した年の評判で増える協賛金(S6「隊の評判が上がると多くなる」。仮) */
  sponsorSummit: 100000,
  /** 毎年の応募者の数(手本の画面に「応募 23人」。仮) */
  applicants: 12,
};

export function newCampaign(seed: number, mountain: TMountain): Campaign {
  const p = createPlan(seed, mountain);
  return {
    v: 1,
    year: 1,
    seed,
    roster: p.roster,
    sponsor: MONEY.sponsor,
    carry: 0,
    knowledge: {},
    history: [],
    applicants: [],
    nextId: p.roster.length,
    awards: [],
    clips: [],
    // 隊の登録のときに最下位の称号(手本 img141〜143)
    titles: [{ year: 1, name: TITLES[0]!.name }],
  };
}

/** 3b の保存(表彰・称号なし)を読めるようにする */
export function upgradeCampaign(c: Campaign): Campaign {
  c.awards ??= [];
  c.clips ??= [];
  c.titles ??= [{ year: 1, name: TITLES[0]!.name }];
  for (const h of c.history) {
    h.mountain ??= '';
    h.mountainName ??= '';
    h.bcName ??= h.bc;
    h.participants ??= h.summiters.length;
    h.summitN ??= h.summiters.length;
    h.routeM ??= 0;
    h.highest ??= 0;
  }
  return c;
}

const evalYear = (h: YearRecord): EvalYear => ({
  mountain: h.mountain,
  days: h.days,
  summits: h.summits,
  participants: h.participants,
  summitN: h.summitN,
  garbageKg: h.garbageKg,
  surplusKg: h.surplusKg,
  out: h.out.length,
  routeM: h.routeM,
});
/** 隊の評価(S168) */
export const evaluationOf = (c: Campaign): Evaluation => evaluate(c.history.map(evalYear), c.awards.length);
export const yearsOf = (c: Campaign): EvalYear[] => c.history.map(evalYear);
/**
 * 登れる山(S171 山の段階)。並びの1番目はいつでも選べ、2番目からは、1つ前の山に一度登頂すると選べる。
 * 手本で山がどう増えていくか(最初から全部選べるのか、登頂で増えるのか)は**わからない**ので仮
 */
export function openMountains<M extends { id: string }>(c: Campaign, order: M[]): M[] {
  const out: M[] = [];
  for (const [i, m] of order.entries()) {
    if (i > 0 && firstSummit(c, order[i - 1]!.id)) break;
    out.push(m);
  }
  return out;
}

/** BC ごとの作戦の回数と登頂の回数(作戦アドバイスの「その BC での作戦回数/登頂回数」。手本 img145) */
export function bcCounts(c: Campaign, mountainId: string, bc: string): { ops: number; summits: number } {
  const hs = c.history.filter((h) => h.mountain === mountainId && h.bc === bc);
  return { ops: hs.length, summits: hs.filter((h) => h.summits > 0).length };
}

/** その山に隊として初めて登るか(新聞の切り抜き S242) */
export const firstSummit = (c: Campaign, mountainId: string): boolean => !c.history.some((h) => h.mountain === mountainId && h.summits > 0);

/** その年の計画を作る(隊員は名簿のまま。お金は協賛金と繰越し金を入れる) */
export function planOf(c: Campaign, mountain: TMountain): Plan {
  const p = createPlan(c.seed + c.year, mountain);
  p.roster = c.roster;
  p.money = { ...MONEY, sponsor: c.sponsor, carry: c.carry };
  return p;
}

/** 次の年の協賛金(仮): 基本 + 登頂した年は評判で増える − 山に残したゴミ 1kg ごとに減る。0 より下にはならない */
export function sponsorNext(garbageKg: number, summits: number): number {
  return Math.max(0, CAMPAIGN_RULES.sponsorBase + (summits > 0 ? CAMPAIGN_RULES.sponsorSummit : 0) - CAMPAIGN_RULES.sponsorPerKg * Math.ceil(garbageKg));
}

/**
 * 1年が経つ(P9)。撤収したあとに呼ぶ:
 * - 隊員の能力・高所経験値・最高到達点を作戦の結果で書き換える(伸びは 3a の撤収で入っている)
 * - 重傷で隊を去った人は名簿から外れる(二度と参加できない S156)。病院へ送られた人は残る(仮)
 * - みな1つ年を取り、何年目かが進む。引退の年齢に達した人は引退する(S202)
 * - 繰越し金 = 出発のときに使わなかったお金。協賛金は sponsorNext
 * - 見つけた道・確定した道は翌年に残る(S183)
 * - 新年度の応募者を作る(S15)
 */
export function closeYear(c: Campaign, plan: Plan, s: RunState): { ok: true; record: YearRecord } | { ok: false; why: string } {
  if (!s.ended) return { ok: false, why: 'まだ撤収していない' };
  const byId = new Map(s.members.map((m) => [m.id, m]));
  const out: string[] = [];
  const hospital: string[] = [];
  const retired: string[] = [];
  const keep: Member[] = [];
  for (const m of c.roster) {
    const r = byId.get(m.id);
    if (r) {
      if (r.left === 'out') {
        out.push(m.name);
        continue;
      }
      if (r.left === 'hospital') hospital.push(m.name);
      m.stats = { ...r.stats };
      m.exp = Math.round(r.exp);
      m.highest = Math.max(m.highest, Math.round(r.high));
    }
    m.age++;
    m.years++;
    if (m.age >= CAMPAIGN_RULES.retireAge) {
      retired.push(m.name);
      continue;
    }
    keep.push(m);
  }
  const sm = summaryOf(s);
  const record: YearRecord = {
    year: c.year,
    month: s.month,
    mountain: s.mountain.id,
    mountainName: s.mountain.name,
    bc: s.bc,
    bcName: sm.bcName,
    participants: s.members.length,
    summitN: sm.summiters.length,
    routeM: sm.routeM,
    highest: sm.highest,
    days: Math.floor(s.ended.min / 1440) + 1,
    summits: s.summits.length,
    summiters: [...new Set(s.summits.flatMap((x) => x.members))].map((id) => byId.get(id)!.name),
    garbageKg: s.ended.garbageKg,
    surplusKg: s.ended.surplusKg,
    out,
    hospital,
    retired,
    carry: plan.money.carry,
    sponsor: plan.money.sponsor,
  };
  // 表彰と新聞の切り抜きは、この年の記録を足す前に「初めてか」を見る(S242)
  const clip = clipOf(s, c.year, firstSummit(c, s.mountain.id));
  if (clip) c.clips.push(clip);
  c.awards.push(...awardsOf(s, c.year));
  c.history.push(record);
  // 称号は評価の段階で上がる(下がらない。仮)
  const title = titleOf(evaluationOf(c).grade);
  const rankNow = (n: string) => TITLES.findIndex((t) => t.name === n);
  if (rankNow(title) > rankNow(c.titles[c.titles.length - 1]!.name)) c.titles.push({ year: c.year, name: title });
  c.roster = keep;
  c.carry = Math.max(0, budget(plan).rest);
  c.sponsor = sponsorNext(s.ended.garbageKg, s.summits.length);
  c.knowledge[s.mountain.id] = { known: [...s.known], roads: s.roads.map((r) => ({ ...r, links: [...r.links] })) };
  c.year++;
  c.applicants = makeApplicants(c);
  return { ok: true, record };
}

/** 新年度の応募者(S15)。能力の幅は最初の隊員と同じ(仮) */
export function makeApplicants(c: Campaign): Member[] {
  const rng = new Rng(c.seed * 31 + c.year);
  const out: Member[] = [];
  for (let k = 0; k < CAMPAIGN_RULES.applicants; k++) out.push(newMember(rng, c.nextId + k));
  return out;
}

/** 応募者を雇う(S15)。登録は ROSTER_MAX 人まで */
export function recruit(c: Campaign, id: string): { ok: true } | { ok: false; why: string } {
  const m = c.applicants.find((x) => x.id === id);
  if (!m) return { ok: false, why: 'その応募者はいない' };
  if (c.roster.length >= ROSTER_MAX) return { ok: false, why: `登録できるのは ${ROSTER_MAX} 人まで` };
  c.applicants = c.applicants.filter((x) => x !== m);
  c.roster.push(m);
  c.nextId = Math.max(c.nextId, Number(m.id.slice(1)));
  return { ok: true };
}

/** 隊員の名前を変える(S15「名前を変えられる」) */
export function rename(c: Campaign, id: string, name: string): { ok: true } | { ok: false; why: string } {
  const n = name.trim();
  if (!n || n.length > 8) return { ok: false, why: '名前は1〜8文字' };
  const m = c.roster.find((x) => x.id === id) ?? c.applicants.find((x) => x.id === id);
  if (!m) return { ok: false, why: 'その隊員はいない' };
  m.name = n;
  return { ok: true };
}

/** 保存した値の形を確かめる(保存先は書き換えられるので中身を信用しない) */
export function isCampaign(v: unknown): v is Campaign {
  const c = v as Campaign;
  return (
    !!c &&
    c.v === 1 &&
    Number.isInteger(c.year) &&
    Array.isArray(c.roster) &&
    c.roster.length <= ROSTER_MAX &&
    c.roster.every((m) => typeof m?.id === 'string' && typeof m.name === 'string' && !!m.stats && Number.isFinite(m.age)) &&
    Array.isArray(c.history) &&
    Array.isArray(c.applicants) &&
    typeof c.knowledge === 'object' &&
    Number.isFinite(c.sponsor) &&
    Number.isFinite(c.carry)
  );
}

