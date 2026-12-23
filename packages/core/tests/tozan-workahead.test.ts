// 工作済みの区間の先まで歩いて工作する(2026-12-23 の不具合の直し。docs/log.md の直す予定9)
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, linkM, otherEnd, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import { RULES, type RunState, type Team, answer, answersFor, moveGoods, newTeam, orderWork, startRun, tick } from '../src/tozan/run';

const m = m0 as unknown as TMountain;

function setup() {
  const p = createPlan(1, m);
  chooseBC(p, 'BCW');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, 1);
  s.weather = [];
  s.windDay = [];
  RULES.illRate = 0;
  RULES.disasters = 0;
  RULES.events = 0;
  RULES.fbRate = 0;
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  for (const x of s.members) {
    x.acc = 99999;
    x.stats.lead = 90;
    x.stats.carry = 80;
  }
  answer(s, 0, 'go');
  const links = shortest(m, 'BCW', 'SUM')!.slice(0, 4);
  s.known.push(...links.map(linkId));
  s.roads.push({ id: 'r0', from: 'BCW', to: 'x', links: links.map(linkId), confirmed: true });
  const pts = ['BCW'];
  for (const l of links) pts.push(otherEnd(l, pts.at(-1)!));
  const t = newTeam(s, s.teams[0]!.id, s.teams[0]!.members.slice(0, 4)).team!;
  expect(moveGoods(s, t.id, 'here', 'rope', 12).ok).toBe(true);
  return { s, t, links, pts };
}
/** 工作の命令が終わるまで進め、出た無線の文を返す */
function run(s: RunState, t: Team): string[] {
  const texts: string[] = [];
  for (let i = 0; i < 3000 && t.order?.kind === 'work'; i++) {
    tick(s);
    while (s.asks.length) {
      const a = s.asks[0]!;
      texts.push(a.text ?? a.kind);
      answer(s, 0, answersFor(a.kind, a)[0]!);
    }
  }
  return texts;
}

describe('工作済みの区間の先', () => {
  it('途中の区間が工作済みなら、歩いて越えてその先を工作する', () => {
    const { s, t, links } = setup();
    s.worked[linkId(links[1]!)] = linkM(m, links[1]!);
    expect(orderWork(s, t.id, 'BCW').ok).toBe(true);
    run(s, t);
    expect(s.worked[linkId(links[2]!)] ?? 0).toBeGreaterThan(0);
  });
  it('1本目が済んでいても BC を開始地点にできる', () => {
    const { s, t, links } = setup();
    s.worked[linkId(links[0]!)] = linkM(m, links[0]!);
    expect(orderWork(s, t.id, 'BCW').ok).toBe(true);
    run(s, t);
    expect(s.worked[linkId(links[1]!)] ?? 0).toBeGreaterThan(0);
    expect(s.kitsUsed[linkId(links[0]!)] ?? 0).toBe(0); // 済んだ所は道具を使わない
  });
  it('確定した道を全部工作していれば命じられない', () => {
    const { s, t, links } = setup();
    for (const l of links) s.worked[linkId(l)] = linkM(m, l);
    expect(orderWork(s, t.id, 'BCW').ok).toBe(false);
  });
});
