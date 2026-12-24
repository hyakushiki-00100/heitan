// D 登山(作り直し)第1期 1b: 計画。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { Rng } from '../src/rng';
import type { TMountain } from '../src/tozan/map';
import {
  ITEM,
  ITEMS,
  MONTHS,
  MONTH_NOTE,
  PARTY_MAX,
  ROSTER_MAX,
  STATS,
  STAT_NAME,
  addMember,
  autoBuy,
  autoPacks,
  bcInfo,
  budget,
  chooseBC,
  chooseMonth,
  createPlan,
  expectedDays,
  joinAll,
  setBuy,
  setJoin,
  startProblems,
} from '../src/tozan/plan';

const m = m0 as unknown as TMountain;
const fresh = () => createPlan(1, m);

describe('計画', () => {
  it('S1・S2 物資は6種で、単価と重さは手本どおり', () => {
    expect(ITEMS.map((k) => ITEM[k].name)).toEqual(['食料パック', '酸素ボンベ', 'テント', '登攀セット', '登壁セット', '整地セット']);
    expect(ITEMS.map((k) => [ITEM[k].price, ITEM[k].kg])).toEqual([
      [3000, 10],
      [15000, 8],
      [3000, 3],
      [3000, 6],
      [4000, 8],
      [3000, 5],
    ]);
  });

  it('P2 BC を選ぶと、作戦アドバイス・予想の標高差・ルート総距離・ルートごとの道具が出る', () => {
    const p = fresh();
    expect(chooseBC(p, 'XX').ok).toBe(false);
    expect(chooseBC(p, 'BCS').ok).toBe(true);
    const i = bcInfo(m, 'BCS');
    expect(i.bc.advice.length).toBeGreaterThan(0);
    expect(i.heightDiff).toBe(7090 - 4380);
    expect(i.routes).toHaveLength(3);
    expect(i.routeM).toBe(Math.min(...i.routes.map((r) => r.m)));
    expect(i.routes.find((r) => r.name === '南壁')!.kits.wall).toBeGreaterThan(0);
    // BC ごとに数値が違う
    expect(bcInfo(m, 'BCW').heightDiff).not.toBe(i.heightDiff);
  });

  it('P3 時期は3月〜1月から選ぶ。2月は選べない。月ごとに傾向の説明がある', () => {
    const p = fresh();
    expect(MONTHS).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 1]);
    expect(chooseMonth(p, 2).ok).toBe(false);
    expect(chooseMonth(p, 1).ok).toBe(true);
    expect(p.month).toBe(1);
    for (const mo of MONTHS) expect(MONTH_NOTE[mo]!.length).toBeGreaterThan(0);
    expect(MONTH_NOTE[1]).toContain('いちばん難しい');
    expect(MONTH_NOTE[6]).toContain('いちばん登りやすい');
  });

  it('P4・S202 登録は36人まで、山に連れて行けるのは24人まで。全員参加ボタン', () => {
    const p = fresh();
    const rng = new Rng(9);
    while (p.roster.length < ROSTER_MAX) expect(addMember(p, rng).ok).toBe(true);
    expect(addMember(p, rng).ok).toBe(false);
    expect(new Set(p.roster.map((x) => x.id)).size).toBe(ROSTER_MAX);
    joinAll(p);
    expect(p.party).toHaveLength(PARTY_MAX);
    const out = p.roster.find((x) => !p.party.includes(x.id))!;
    expect(setJoin(p, out.id, true).ok).toBe(false);
    expect(setJoin(p, p.party[0]!, false).ok).toBe(true);
    expect(setJoin(p, out.id, true).ok).toBe(true);
    expect(p.party).toHaveLength(PARTY_MAX);
    expect(setJoin(p, 'nobody', true).ok).toBe(false);
  });

  it('S8 隊員は 体力・持久・運搬・探査・登攀・登壁・回避・統率 の8つの能力と、高所の経験を持つ', () => {
    const p = fresh();
    expect(STATS.map((s) => STAT_NAME[s])).toEqual(['体力', '持久', '運搬', '探査', '登攀', '登壁', '回避', '統率']);
    for (const mb of p.roster) {
      for (const s of STATS) {
        expect(mb.stats[s]).toBeGreaterThanOrEqual(1);
        expect(mb.stats[s]).toBeLessThanOrEqual(99);
      }
      expect(mb.highest).toBe(0);
    }
    // 能力にばらつきがある
    expect(new Set(p.roster.map((x) => x.stats.climb)).size).toBeGreaterThan(1);
    // 同じシードなら同じ隊員
    expect(createPlan(1, m).roster).toEqual(p.roster);
  });

  it('S3・S4・S5 収入は積立金(1人10万)・協賛金・繰越し金、支出は登山料・渡航費(1人1万6千)・物資。送料はない', () => {
    const p = fresh();
    joinAll(p);
    setBuy(p, 'pack', 10);
    const b = budget(p);
    const n = p.party.length;
    expect(b.fund).toBe(100000 * n);
    expect(b.travel).toBe(16000 * n);
    expect(b.goods).toBe(30000);
    expect(b.income).toBe(b.fund + b.sponsor + b.carry);
    expect(b.expense).toBe(b.fee + b.travel + b.goods);
    expect(b.rest).toBe(b.income - b.expense);
    expect(b.carry).toBe(0);
    expect(Object.keys(b)).not.toContain('ship');
  });

  it('S6 1年目の協賛金がある(額は仮)', () => {
    expect(budget(fresh()).sponsor).toBeGreaterThan(0);
  });

  it('P5 物資を買う。お金が足りない買い物は断る', () => {
    const p = fresh();
    joinAll(p);
    expect(setBuy(p, 'pack', -1).ok).toBe(false);
    expect(setBuy(p, 'pack', 1.5).ok).toBe(false);
    expect(setBuy(p, 'oxy', 1000).ok).toBe(false);
    expect(p.buy.oxy).toBe(0);
    expect(setBuy(p, 'oxy', 2).ok).toBe(true);
    // 減らすのはいつでもできる
    expect(setBuy(p, 'oxy', 0).ok).toBe(true);
  });

  it('S7・P5 食料の自動設定は 人数 × 日数 × 1日2食。予想作戦可能日数が出る', () => {
    expect(autoPacks(8, 40)).toBe(64);
    expect(autoPacks(7, 13)).toBe(Math.ceil((7 * 13 * 2) / 10));
    const p = fresh();
    expect(autoBuy(p).ok).toBe(false); // BC がまだ
    chooseBC(p, 'BCS');
    expect(autoBuy(p).ok).toBe(false); // 隊員がまだ
    joinAll(p);
    expect(autoBuy(p).ok).toBe(true);
    expect(budget(p).rest).toBeGreaterThanOrEqual(0);
    expect(p.buy.pack).toBe(autoPacks(p.party.length, 40));
    expect(expectedDays(p)).toBe(40);
    const kits = bcInfo(m, 'BCS').routes;
    expect(p.buy.rope).toBe(Math.max(...kits.map((r) => r.kits.rope)));
    // お金が足りないときは食料の日数を減らして合わせる
    p.money = { ...p.money, sponsor: 380000 };
    expect(autoBuy(p).ok).toBe(true);
    expect(budget(p).rest).toBeGreaterThanOrEqual(0);
    expect(expectedDays(p)).toBeLessThan(40);
    // 食料なしでも足りなければ断る
    p.money = { ...p.money, sponsor: 0 };
    expect(autoBuy(p).ok).toBe(false);
  });

  it('P5 出発には BC・時期・隊員・足りるお金が要る', () => {
    const p = fresh();
    expect(startProblems(p)).toHaveLength(3);
    chooseBC(p, 'BCW');
    chooseMonth(p, 5);
    joinAll(p);
    expect(startProblems(p)).toEqual([]);
  });
});
