// 工作の残り(S72・S73 の画面の助け): 確定した道の工作の済んでいない長さと要るセットが、工作で減ること
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, linkM, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import { KIT_M, RULES, answer, answersFor, member, moveGoods, newTeam, orderWork, startRun, tick, workLeft } from '../src/tozan/run';

const m = m0 as unknown as TMountain;

describe('工作の残り', () => {
  it('確定した道だけを数え、工作で使ったセットだけ減る', () => {
    const p = createPlan(1, m);
    chooseBC(p, 'BCS');
    chooseMonth(p, 6);
    joinAll(p);
    autoBuy(p);
    const s = startRun(p, 1);
    s.weather = [];
    s.windDay = [];
    RULES.illRate = 0;
    RULES.disasters = 0;
    RULES.events = 0;
    RULES.arriveRadio = false;
    RULES.quietNotices = false;
    RULES.fbRate = 0;
    for (const x of s.members) x.acc = 99999;
    answer(s, 0, 'go');
    expect(workLeft(s)).toEqual({ rope: { m: 0, kits: 0 }, wall: { m: 0, kits: 0 } });
    const path = shortest(m, 'BCS', 'SUM')!;
    const links = path.map(linkId);
    s.known.push(...links);
    s.roads.push({ id: 'r0', from: 'BCS', to: 'SUM', links, confirmed: true });
    const before = workLeft(s);
    // 頂上に接する最後の区間は工作しない(頂上へはアタックでだけ入れる)
    const work = path.slice(0, -1);
    const total = work.reduce((a, l) => a + linkM(m, l), 0);
    const kits = work.reduce((a, l) => a + Math.ceil(linkM(m, l) / KIT_M), 0);
    expect(before.rope.m + before.wall.m).toBe(Math.round(total));
    expect(before.rope.kits + before.wall.kits).toBe(kits);
    // 10セット持たせて工作させる
    const t1 = s.teams[0]!;
    const t = newTeam(s, t1.id, t1.members.slice(0, 3)).team!;
    for (const id of t.members) member(s, id).stats.lead = 90;
    expect(moveGoods(s, t.id, 'here', 'rope', 10).ok).toBe(true);
    expect(orderWork(s, t.id, 'BCS').ok).toBe(true);
    for (let i = 0; i < 3000 && t.goods.rope > 0 && t.order; i++) {
      while (s.asks.length) answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0]!)[0]!);
      tick(s);
    }
    const after = workLeft(s);
    expect(t.goods.rope).toBe(0);
    expect(before.rope.kits - after.rope.kits).toBe(10);
    const worked = Object.values(s.worked).reduce((a, b) => a + b, 0);
    expect(worked).toBeGreaterThan(9 * KIT_M); // 1セット 50m(つながりの端数で少し減る)
    expect(worked).toBeLessThanOrEqual(10 * KIT_M);
    expect(Math.abs(before.rope.m - after.rope.m - worked)).toBeLessThanOrEqual(1);
  });
});
