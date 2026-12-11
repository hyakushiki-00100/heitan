import { describe, expect, it } from 'vitest';
import {
  advanceDay,
  attackChance,
  climbLedgerGap,
  createClimb,
  nextYear,
  setOrder,
  startSeason,
  topCamp,
  type ClimbState,
  type Member,
} from '../src/climb';
import { Rng } from '../src/rng';

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);

/** 考えるボット: 2人が偵察・工作、1人が設営と荷上げ、1人が荷上げ。疲れたら休ませ、晴れの予報で登頂、日が迫れば下山 */
function smartDay(s: ClimbState): void {
  const last = s.mountain.nodes.length - 1;
  const left = s.rules.seasonDays - s.day;
  const alive = s.members.filter((m) => !m.gone);
  const frontier = s.seg.findIndex((x) => x.state !== 'fixed');
  alive.forEach((m: Member, i) => {
    if (left <= m.at + 2) return setOrder(s, m.id, 'down');
    if (m.fatigue > 75) return setOrder(s, m.id, m.at === 0 ? 'rest' : 'down');
    if ((m.order === 'rest' || m.order === 'down') && m.fatigue > 25) return;
    // 登頂: C3 にいて、順応して、今日と明日が晴れか曇り
    if (s.camp[last - 1] && s.seg[last - 1]!.state !== 'unknown' && !s.summited) {
      const good = (w: string) => w === 'sun' || w === 'cloud';
      if (m.at === last - 1 && good(s.weather[0]!) && attackChance(s, m) > 0.3) return setOrder(s, m.id, 'attack');
    }
    if (i < 2) {
      if (frontier >= 0 && s.seg[frontier]!.state === 'unknown') return setOrder(s, m.id, 'scout');
      if (frontier >= 0 && s.mountain.segments[frontier]!.kind !== 'summit') return setOrder(s, m.id, 'work');
      return setOrder(s, m.id, s.camp[last - 1] ? 'attack' : 'camp');
    }
    if (i === 2 && s.camp.some((c, k) => !c && k > 0 && k < last && s.seg[k - 1]!.state === 'fixed')) return setOrder(s, m.id, 'camp');
    const to = Math.max(1, topCamp(s));
    setOrder(s, m.id, 'carry', i === 2 ? to : Math.max(1, to - 1));
  });
}

function season(s: ClimbState, food: number, gear: number, day: (s: ClimbState) => void): void {
  expect(startSeason(s, food, gear).ok).toBe(true);
  let g = 0;
  while (s.phase === 'climb' && g++ < 200) {
    day(s);
    advanceDay(s);
    const gap = climbLedgerGap(s);
    expect(Math.abs(gap.food) + Math.abs(gap.gear)).toBeLessThan(1e-9);
  }
  expect(s.phase).toBe('over');
}

describe('登山遠征(試作)', () => {
  it('何もしなければ登頂しない。物資を全部BCに置いたままなら罰金なし', () => {
    const s = createClimb(1);
    season(s, 100, 40, () => {});
    expect(s.result!.summited).toBe(false);
    expect(s.result!.fine).toBe(0);
  });
  it('でたらめな指示でも、例外・物資の合計のずれがない', () => {
    const orders = ['rest', 'scout', 'work', 'camp', 'carry', 'attack', 'down'] as const;
    for (const seed of SEEDS) {
      const s = createClimb(seed);
      const rng = new Rng(seed * 3);
      season(s, 150, 60, (x) => {
        for (const m of x.members) if (rng.next() < 0.3) setOrder(x, m.id, orders[rng.int(0, orders.length - 1)]!, rng.int(1, 3));
      });
    }
  });
  it('難しさの目安: 1年目の登頂は少なく、育った隊員で2年目以降に登れるようになる', () => {
    const firstYear: number[] = [];
    let y1 = 0;
    for (const seed of SEEDS) {
      const s = createClimb(seed);
      let won = 0;
      for (let y = 1; y <= s.rules.maxYears && !won; y++) {
        if (y > 1) nextYear(s);
        season(s, 210, 50, smartDay);
        if (s.result!.summited) won = y;
        if (y === 1 && s.result!.summited) y1++;
      }
      firstYear.push(won);
    }
    console.log('初登頂の年(0=5年で登れず):', firstYear.join(','), ' 1年目に登頂:', y1);
    expect(y1 / SEEDS.length).toBeLessThanOrEqual(0.2);
    expect(firstYear.filter((y) => y > 0).length / SEEDS.length).toBeGreaterThanOrEqual(0.6);
  });
});
