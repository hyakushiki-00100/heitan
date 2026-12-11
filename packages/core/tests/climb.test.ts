import { describe, expect, it } from 'vitest';
import {
  ITEMS,
  advanceDay,
  attackChance,
  budget,
  chooseMonth,
  chooseRoute,
  climbLedgerGap,
  createClimb,
  lastNode,
  nextYear,
  planCost,
  recruit,
  seasonDays,
  setOrder,
  startSeason,
  suggestBuy,
  toggleParty,
  topCamp,
  type ClimbState,
  type Member,
  type Stock,
} from '../src/climb';
import { Rng } from '../src/rng';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const power = (m: Member) => m.lv * 10 + m.stats.climb + m.stats.wall + m.maxHp;

/** 計画: 応募者のうち一番強い人を登録し、強い順に連れて行き、自動設定の物資を予算に合わせて買う */
function plan(s: ClimbState, mountainId: string): Stock {
  const best = [...s.applicants].sort((a, b) => power(b) - power(a))[0];
  if (best && s.roster.length < s.rules.maxRoster) recruit(s, best.id);
  chooseRoute(s, mountainId, 0);
  chooseMonth(s, 5);
  for (const id of [...s.party]) toggleParty(s, id);
  for (const m of [...s.roster].sort((a, b) => power(b) - power(a)).slice(0, 6)) toggleParty(s, m.id);
  const buy = suggestBuy(s);
  while (planCost(s, buy).total > budget(s) && buy.food > 0) buy.food -= 10;
  return buy;
}

/** 作戦: 2人が偵察・工作、1人が設営と荷上げ、残りが荷上げ。疲れたら休み、晴れなら登頂、日が迫れば下山 */
function smartDay(s: ClimbState): void {
  const last = lastNode(s);
  const left = seasonDays(s) - s.day;
  const alive = s.members.filter((m) => !m.gone);
  const frontier = s.seg.findIndex((x) => x.state !== 'fixed');
  alive.forEach((m, i) => {
    if (left <= m.at + 2) return setOrder(s, m.id, 'down');
    if (m.hp < m.maxHp * 0.25) return setOrder(s, m.id, m.at === 0 ? 'rest' : 'down');
    if ((m.order === 'rest' || m.order === 'down') && m.hp < m.maxHp * 0.75) return;
    if (s.camp[last - 1] && s.seg[last - 1]!.state !== 'unknown' && !s.summited) {
      const good = s.weather[0] === 'sun' || s.weather[0] === 'cloud';
      if (m.at === last - 1 && good && attackChance(s, m) > 0.3) return setOrder(s, m.id, 'attack');
    }
    if (i < 2) {
      if (frontier >= 0 && s.seg[frontier]!.state === 'unknown') return setOrder(s, m.id, 'scout');
      if (frontier >= 0 && s.route.segments[frontier]!.kind !== 'summit') return setOrder(s, m.id, 'work');
      return setOrder(s, m.id, s.camp[last - 1] ? 'attack' : 'camp');
    }
    if (i === 2 && s.camp.some((c, k) => !c && k > 0 && k < last && s.seg[k - 1]!.state === 'fixed')) return setOrder(s, m.id, 'camp');
    const to = Math.max(1, topCamp(s));
    setOrder(s, m.id, 'carry', i % 2 === 0 ? to : Math.max(1, to - 1));
  });
}

function season(s: ClimbState, buy: Stock, day: (s: ClimbState) => void): void {
  const r = startSeason(s, buy);
  expect(r.ok, r.error).toBe(true);
  let g = 0;
  while (s.phase === 'climb' && g++ < 200) {
    day(s);
    advanceDay(s);
    const gap = climbLedgerGap(s);
    expect(ITEMS.reduce((a, k) => a + Math.abs(gap[k]), 0)).toBeLessThan(1e-9);
  }
  expect(s.phase).toBe('over');
}

describe('登山遠征(試作 2版)', () => {
  it('何もしなければ登頂しない。物資を全部BCに置いたままなら罰金なし', () => {
    const s = createClimb(1);
    season(s, plan(s, 'shirasagi'), () => {});
    expect(s.result!.summited).toBe(false);
    expect(s.result!.fine).toBe(0);
  });
  it('予算: 収入 = 手持ち + 協賛金 + 登録隊員の積立金。使わなかった分は翌年へ繰り越す', () => {
    const s = createClimb(1);
    const buy = plan(s, 'shirasagi');
    const b = budget(s);
    expect(b).toBe(s.rules.startMoney + s.rules.sponsor + s.roster.length * s.rules.dues);
    const cost = planCost(s, buy).total;
    startSeason(s, buy);
    expect(s.money).toBe(b - cost);
  });
  it('でたらめな指示でも、例外・物資の合計のずれがない', () => {
    const orders = ['rest', 'scout', 'work', 'camp', 'carry', 'attack', 'down'] as const;
    for (const seed of SEEDS) {
      const s = createClimb(seed);
      const rng = new Rng(seed * 3);
      season(s, plan(s, seed % 2 ? 'shirasagi' : 'toga'), (x) => {
        for (const m of x.members) if (rng.next() < 0.3) setOrder(x, m.id, orders[rng.int(0, orders.length - 1)]!, rng.int(1, 3));
      });
    }
  });
  it('難しさの目安: 1年目の登頂は少ない。育てると白鷺岳(低い山)に登れ、その後で凍牙峰(高い山)に挑める', () => {
    const first: number[] = [];
    const high: number[] = [];
    let y1 = 0;
    for (const seed of SEEDS) {
      const s = createClimb(seed);
      for (let y = 1; y <= s.rules.maxYears; y++) {
        if (y > 1) nextYear(s);
        const target = s.firstSummits.shirasagi === undefined ? 'shirasagi' : 'toga';
        season(s, plan(s, target), smartDay);
        if (y === 1 && s.result!.summited) y1++;
      }
      first.push(s.firstSummits.shirasagi ?? 0);
      high.push(s.firstSummits.toga ?? 0);
    }
    console.log('白鷺岳の初登頂の年:', first.join(','), '\n凍牙峰の初登頂の年:', high.join(','), ' 1年目に登頂:', y1);
    expect(y1 / SEEDS.length).toBeLessThanOrEqual(0.3);
    expect(first.filter((y) => y > 0).length / SEEDS.length).toBeGreaterThanOrEqual(0.7);
  });
});
