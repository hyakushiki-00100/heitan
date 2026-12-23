// D 登山(作り直し)第3期 3b: 年をまたぐ(P9・S3・S6・S15・S183・S202)。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId } from '../src/tozan/map';
import { ROSTER_MAX, autoBuy, budget, chooseBC, chooseMonth, joinAll } from '../src/tozan/plan';
import { RULES, answer, startRun, withdraw } from '../src/tozan/run';
import { CAMPAIGN_RULES, closeYear, isCampaign, newCampaign, planOf, recruit, rename, sponsorNext } from '../src/tozan/campaign';

const m = m0 as unknown as TMountain;
const KEEP = { ...RULES };

/** 1年を進める: 計画 → 出発 → (fiddle で作戦中に手を入れる)→ 撤収 → 1年が経つ */
function year(c: ReturnType<typeof newCampaign>, fiddle?: (s: ReturnType<typeof startRun>) => void) {
  Object.assign(RULES, KEEP);
  RULES.disasters = 0;
  RULES.events = 0; // イベント・雑談の無線を外す(tozan-event.test.ts で確かめる)
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  const p = planOf(c, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, c.seed + c.year, c.knowledge[m.id]);
  answer(s, 0, 'go');
  fiddle?.(s);
  expect(withdraw(s).ok).toBe(true);
  const r = closeYear(c, p, s);
  if (!r.ok) throw new Error(r.why);
  return { p, s, r: r.record };
}

describe('1年が経つ(P9)', () => {
  it('撤収のあと、伸びた能力が名簿に残り、みな1つ年を取って何年目かが進む', () => {
    const c = newCampaign(1, m);
    const id = c.roster[0]!.id;
    const age = c.roster[0]!.age;
    const { s } = year(c, (s) => (s.members.find((x) => x.id === id)!.work.climb = 25));
    expect(c.year).toBe(2);
    const mb = c.roster.find((x) => x.id === id)!;
    expect(mb.stats.climb).toBe(s.before[id]!.stats.climb + 5);
    expect(mb.age).toBe(age + 1);
    expect(mb.years).toBe(1);
    expect(c.history).toHaveLength(1);
  });
  it('撤収していないと年は進まない', () => {
    const c = newCampaign(1, m);
    const p = planOf(c, m);
    chooseBC(p, 'BCS');
    chooseMonth(p, 6);
    joinAll(p);
    autoBuy(p);
    const s = startRun(p, 1);
    expect(closeYear(c, p, s).ok).toBe(false);
  });
});

describe('お金(S3・S6)', () => {
  it('S3 繰越し金は、出発のときに使わなかったお金', () => {
    const c = newCampaign(1, m);
    const { p } = year(c);
    expect(c.carry).toBe(budget(p).rest);
    const p2 = planOf(c, m);
    expect(p2.money.carry).toBe(c.carry);
  });
  it('S6・S167 山にゴミを残すと翌年の協賛金が減る。登頂した年は増える', () => {
    expect(sponsorNext(10, 0)).toBeLessThan(sponsorNext(0, 0));
    expect(sponsorNext(0, 1)).toBeGreaterThan(sponsorNext(0, 0));
    expect(sponsorNext(1e6, 1)).toBe(0);
    const c = newCampaign(1, m);
    year(c, (s) => {
      s.camps.push('JS2');
      s.tents.JS2 = 2;
    });
    expect(c.sponsor).toBe(sponsorNext(6, 0));
    expect(planOf(c, m).money.sponsor).toBe(c.sponsor);
  });
});

describe('隊員の出入り(S15・S156・S202)', () => {
  it('S156 重傷で隊を去った人は名簿から外れる。病院へ送られた人は残る', () => {
    const c = newCampaign(1, m);
    const [a, b] = c.roster;
    const { r } = year(c, (s) => {
      s.members.find((x) => x.id === a!.id)!.left = 'out';
      s.members.find((x) => x.id === b!.id)!.left = 'hospital';
    });
    expect(c.roster.some((x) => x.id === a!.id)).toBe(false);
    expect(c.roster.some((x) => x.id === b!.id)).toBe(true);
    expect(r.out).toEqual([a!.name]);
    expect(r.hospital).toEqual([b!.name]);
  });
  it('S202 引退の年齢に達すると引退する', () => {
    const c = newCampaign(1, m);
    c.roster[0]!.age = CAMPAIGN_RULES.retireAge - 1;
    const name = c.roster[0]!.name;
    const { r } = year(c);
    expect(r.retired).toEqual([name]);
    expect(c.roster.some((x) => x.name === name && x.age >= CAMPAIGN_RULES.retireAge)).toBe(false);
  });
  it('S15 新年度に応募者が来て、雇える(登録は上限まで)。名前を変えられる', () => {
    const c = newCampaign(1, m);
    year(c);
    expect(c.applicants.length).toBe(CAMPAIGN_RULES.applicants);
    const ap = c.applicants[0]!;
    const n = c.roster.length;
    expect(recruit(c, ap.id).ok).toBe(true);
    expect(c.roster).toHaveLength(n + 1);
    expect(c.applicants.some((x) => x.id === ap.id)).toBe(false);
    expect(new Set(c.roster.map((x) => x.id)).size).toBe(c.roster.length);
    expect(rename(c, ap.id, '新田').ok).toBe(true);
    expect(c.roster.find((x) => x.id === ap.id)!.name).toBe('新田');
    expect(rename(c, ap.id, '').ok).toBe(false);
    while (c.roster.length < ROSTER_MAX) c.roster.push({ ...c.roster[0]!, id: `x${c.roster.length}` });
    expect(recruit(c, c.applicants[0]!.id).ok).toBe(false);
  });
  it('雇った隊員は翌年の計画で山に連れて行ける', () => {
    const c = newCampaign(1, m);
    year(c);
    const ap = c.applicants[0]!;
    recruit(c, ap.id);
    const p = planOf(c, m);
    joinAll(p);
    expect(p.party).toContain(ap.id);
  });
});

describe('開拓の持ち越し(S183)', () => {
  it('見つけた道・確定した道は翌年に最初から分かっている。工作は持ち越さない(仮)', () => {
    const c = newCampaign(1, m);
    const L = linkId(m.links.find((l) => l.a === 'BCS' || l.b === 'BCS')!);
    year(c, (s) => {
      s.known.push(L);
      s.roads.push({ id: 'r1', from: 'BCS', to: 'S1.1', links: [L], confirmed: true });
      s.worked[L] = 50;
    });
    year(c, (s) => {
      expect(s.known).toContain(L);
      expect(s.roads[0]!.confirmed).toBe(true);
      expect(s.worked[L]).toBeUndefined();
    });
  });
});

describe('保存', () => {
  it('保存した形を確かめる。JSON を通しても読める。壊れた値は読まない', () => {
    const c = newCampaign(1, m);
    year(c);
    expect(isCampaign(JSON.parse(JSON.stringify(c)))).toBe(true);
    expect(isCampaign({ ...c, v: 2 })).toBe(false);
    expect(isCampaign({ ...c, roster: 'x' })).toBe(false);
    expect(isCampaign(null)).toBe(false);
  });
});
