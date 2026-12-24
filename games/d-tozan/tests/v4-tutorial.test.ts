import { describe, expect, it } from 'vitest';
import m0 from '../data/mountain1.json';
import type { TMountain } from '../../../packages/core/src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../../../packages/core/src/tozan/plan';
import { RULES, newTeam, startRun } from '../../../packages/core/src/tozan/run';
import { DUE, TIPS, fill, nextTip, tipOf } from '../src/v4/tutorial';

const m = m0 as unknown as TMountain;
function start() {
  const p = createPlan(1, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  return startRun(p, 1);
}
describe('はじめての人向けの教え', () => {
  it('教えは20個で重複がなく、作戦の教えには全部、出す場面がある', () => {
    expect(TIPS.length).toBe(20);
    expect(new Set(TIPS.map((x) => x.id)).size).toBe(20);
    expect(TIPS.filter((x) => x.when !== 'plan').map((x) => x.id).sort()).toEqual(Object.keys(DUE).sort());
    for (const id of ['bc', 'month', 'party', 'budget']) expect(tipOf(id)).toBeDefined();
    expect(TIPS.find((x) => x.id === 'load')!.text).toContain(`${RULES.speedWarn}`);
  });
  it('人数から食べる量を計算する。{ } が残らない', () => {
    expect(fill(tipOf('budget')!, 8).text).toContain('8人は1日16食、食料パック約1.6個');
    for (const t of TIPS) expect(fill(t, 4).text).not.toMatch(/[{}]/);
  });
  it('最初は隊を分ける教え、分けたら探査の教え。出した教えは二度出ない', () => {
    const s = start();
    expect(nextTip(s, [])!.id).toBe('split');
    expect(nextTip(s, ['split'])).toBeNull();
    const t = s.teams[0]!;
    for (const x of s.members) x.stats.lead = 50;
    while (t.members.length > 4) {
      const u = s.teams[1];
      const id = t.members.find((i) => i !== t.leader)!;
      if (u) {
        t.members = t.members.filter((i) => i !== id);
        u.members.push(id);
      } else expect(newTeam(s, t.id, [id]).ok).toBe(true);
    }
    expect(nextTip(s, ['split'])!.id).toBe('scout');
    expect(nextTip(s, ['split', 'scout'])).toBeNull();
  });
  it('困ったときの教えは、進め方の教えより先に出る。荷の教えは、積んだ隊の人数で書く', () => {
    const s = start();
    s.teams[0]!.goods.pack = 2;
    expect(nextTip(s, ['split'])!.text).toContain('この隊(8人)は1日16食');
    s.members[0]!.ams = 1;
    expect(nextTip(s, [])!.id).toBe('ams');
    s.summits.push({ min: 0, members: [] } as never);
    expect(nextTip(s, ['ams'])!.id).toBe('back');
  });
});
