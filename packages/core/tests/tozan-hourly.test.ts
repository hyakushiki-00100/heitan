// 直す予定11: 風と気温は時間ごとに変わり、安全を確保した隊は風が弱まると自分で再開する(docs/log.md)
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import { RULES, answer, orderMove, startRun, tempAt, tick, windAt } from '../src/tozan/run';

const m = m0 as unknown as TMountain;

function setup() {
  const p = createPlan(1, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, 1);
  s.weather = [];
  RULES.illRate = 0;
  RULES.disasters = 0;
  RULES.events = 0;
  RULES.fbRate = 0;
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  for (const x of s.members) {
    x.acc = 99999;
    x.stats.lead = 90;
  }
  answer(s, 0, 'go');
  s.windDay = [30, 30, 30];
  return s;
}

describe('時間ごとの風と気温', () => {
  it('同じ日でも時間で風速が変わり、夜は昼より寒い', () => {
    const s = setup();
    const winds: number[] = [];
    const temps: number[] = [];
    for (let h = 0; h < 24; h++) {
      s.min = h * 60;
      winds.push(windAt(s, 'BCS'));
      temps.push(tempAt(s, 'BCS'));
    }
    expect(new Set(winds).size).toBeGreaterThan(3);
    expect(temps[12]!).toBeGreaterThan(temps[3]!);
  });

  it('安全を確保した隊は命令を残して止まり、風が弱まると自分で再開する', () => {
    const s = setup();
    const t = s.teams[0]!;
    const l = shortest(m, 'BCS', 'SUM')![0]!;
    s.known.push(linkId(l));
    s.roads.push({ id: 'r0', from: 'BCS', to: 'x', links: [linkId(l)], confirmed: true });
    expect(orderMove(s, t.id, l.a === 'BCS' ? l.b : l.a).ok).toBe(true);
    t.shelter = true;
    s.windDay = [40, 40, 40];
    for (let i = 0; i < 6; i++) tick(s);
    expect(t.shelter).toBe(true);
    expect(t.order).not.toBeNull();
    s.windDay = [2, 2, 2];
    tick(s);
    expect(t.shelter).toBe(false);
    expect(s.log.some((x) => x.text.includes('風が収まったので再開'))).toBe(true);
  });
});
