// D 登山(作り直し)第3期 3c: まとめ・表彰・評価・記録(S168・S169・S170・S240・S242・S243)。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, linkM, pointOf, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, joinAll } from '../src/tozan/plan';
import { RULES, type RunState, answer, startRun, tick, useOxygen, withdraw } from '../src/tozan/run';
import { closeYear, evaluationOf, newCampaign, planOf, upgradeCampaign } from '../src/tozan/campaign';
import { type EvalYear, EVAL_RULES, TITLES, awardsOf, clipOf, confirmedM, counts, evaluate, summaryOf, titleOf } from '../src/tozan/record';

const m = m0 as unknown as TMountain;
const KEEP = { ...RULES };

function run(c: ReturnType<typeof newCampaign>) {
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
  return { p, s };
}
/** BC から頂上までを確定した道にして、ids が登頂したことにする */
function summitBy(s: RunState, ids: string[]) {
  const path = shortest(m, 'BCS', m.summit)!;
  s.roads.push({ id: 'r-test', from: 'BCS', to: m.summit, links: path.map(linkId), confirmed: true });
  s.summits.push({ team: 't1', min: s.min, members: ids });
  for (const x of s.members) if (ids.includes(x.id)) x.high = pointOf(m, m.summit).alt;
}
function year(c: ReturnType<typeof newCampaign>, fiddle?: (s: RunState) => void) {
  const { p, s } = run(c);
  fiddle?.(s);
  expect(withdraw(s).ok).toBe(true);
  const r = closeYear(c, p, s);
  if (!r.ok) throw new Error(r.why);
  return s;
}
const ey = (o: Partial<EvalYear>): EvalYear => ({ mountain: 'm1', days: 12, summits: 1, participants: 8, summitN: 8, garbageKg: 0, surplusKg: 0, out: 0, routeM: 5000, ...o });

describe('S240 まとめ', () => {
  it('BC・登攀の高低差・ルートの総距離・最高到達高度・登頂の成否・登頂隊員と参加隊員', () => {
    const c = newCampaign(1, m);
    const { s } = run(c);
    const ids = s.members.slice(0, 3).map((x) => x.id);
    summitBy(s, ids);
    const sm = summaryOf(s);
    const path = shortest(m, 'BCS', m.summit)!;
    expect(sm.bcAlt).toBe(pointOf(m, 'BCS').alt);
    expect(sm.highest).toBe(pointOf(m, m.summit).alt);
    expect(sm.climbM).toBe(sm.highest - sm.bcAlt);
    expect(sm.routeM).toBe(Math.round(path.reduce((a, l) => a + linkM(m, l), 0)));
    expect(sm.success).toBe(true);
    expect(sm.summiters).toEqual(s.members.slice(0, 3).map((x) => x.name));
    expect(sm.members).toHaveLength(s.members.length);
  });
  it('同じつながりを通る確定ルートが2本あっても、総距離には1回だけ数える。確定していない道は数えない', () => {
    const path = shortest(m, 'BCS', m.summit)!;
    const links = path.map(linkId);
    const one = confirmedM(m, [{ id: 'a', from: 'BCS', to: m.summit, links, confirmed: true }]);
    expect(confirmedM(m, [{ id: 'a', from: 'BCS', to: m.summit, links, confirmed: true }, { id: 'b', from: 'BCS', to: m.summit, links: links.slice(0, 2), confirmed: true }])).toBe(one);
    expect(confirmedM(m, [{ id: 'a', from: 'BCS', to: m.summit, links, confirmed: false }])).toBe(0);
  });
});

describe('S242 表彰', () => {
  it('登頂した隊員に登頂の記章。酸素を吸わずに登った隊員には無酸素登頂も', () => {
    const c = newCampaign(1, m);
    const { s } = run(c);
    const [a, b] = s.members;
    summitBy(s, [a!.id, b!.id]);
    b!.oxyUsed = true;
    withdraw(s);
    const aw = awardsOf(s, 1);
    expect(aw.filter((x) => x.id === a!.id).map((x) => x.name)).toEqual([`${m.name} 登頂`, `${m.name} 無酸素登頂`]);
    expect(aw.filter((x) => x.id === b!.id).map((x) => x.name)).toEqual([`${m.name} 登頂`]);
  });
  it('酸素を吸うと、その隊員は無酸素ではなくなる', () => {
    const c = newCampaign(1, m);
    const { s } = run(c);
    const t = s.teams[0]!;
    t.goods.oxy = 20;
    expect(useOxygen(s, t.id, 20).ok).toBe(true);
    for (let i = 0; i < 3; i++) tick(s);
    expect(s.members.every((x) => x.oxyUsed)).toBe(true);
  });
  it('ゴミを全く残さずに登頂したら、隊に環境の表彰。ゴミを残すか登頂しないと無い', () => {
    const team = (s: RunState) => awardsOf(s, 1).filter((x) => x.who === null);
    const c = newCampaign(1, m);
    const a = run(c).s;
    summitBy(a, [a.members[0]!.id]);
    withdraw(a);
    expect(team(a)).toHaveLength(1);
    const b = run(c).s;
    summitBy(b, [b.members[0]!.id]);
    b.camps.push('JS2');
    b.tents.JS2 = 1;
    withdraw(b);
    expect(b.ended!.garbageKg).toBeGreaterThan(0);
    expect(team(b)).toHaveLength(0);
    const d = run(c).s;
    withdraw(d);
    expect(team(d)).toHaveLength(0);
  });
  it('初登頂の新聞はその山で最初に登った年だけ。表彰と新聞は記録に残る', () => {
    const c = newCampaign(1, m);
    year(c);
    expect(c.clips).toHaveLength(0);
    year(c, (s) => summitBy(s, [s.members[0]!.id]));
    expect(c.clips).toHaveLength(1);
    expect(c.clips[0]!.year).toBe(2);
    year(c, (s) => summitBy(s, [s.members[0]!.id]));
    expect(c.clips).toHaveLength(1);
    expect(c.awards.filter((x) => x.name === `${m.name} 登頂`)).toHaveLength(2);
    const { s } = run(c);
    summitBy(s, [s.members[0]!.id]);
    withdraw(s);
    expect(clipOf(s, c.year, false)).toBeNull();
  });
});

describe('S168・S169 隊の評価', () => {
  it('作戦がまだないと1。うまくいった作戦を重ねると上がる。15まで', () => {
    expect(evaluate([], 0).grade).toBe(1);
    const good = evaluate([ey({})], 3);
    expect(good.grade).toBeGreaterThan(1);
    expect(evaluate(Array.from({ length: 10 }, () => ey({ routeM: 20000 })), 99).grade).toBe(EVAL_RULES.grades);
    expect(good.items.map((x) => x.name)).toEqual(['アワード', '開拓ルート距離', '作戦成功率', '作戦成功者割合', '作戦所要日数', '平均ゴミ量', '平均余剰物資量', '累積犠牲者']);
  });
  it('S169 登頂できない人が出る・ゴミを残す・犠牲者が出ると下がる', () => {
    const base = evaluate([ey({})], 2).total;
    expect(evaluate([ey({ summitN: 2 })], 2).total).toBeLessThan(base);
    expect(evaluate([ey({ garbageKg: 30 })], 2).total).toBeLessThan(base);
    expect(evaluate([ey({ out: 1 })], 2).total).toBeLessThan(base);
    expect(evaluate([ey({ surplusKg: 800 })], 2).total).toBeLessThan(base);
  });
  it('S169 犠牲者は累積なので、そのあと良い作戦を重ねても戻りにくい', () => {
    const clean = Array.from({ length: 4 }, () => ey({}));
    const once = [ey({ out: 2 }), ...clean.slice(1)];
    expect(evaluate(once, 4).total).toBe(evaluate(clean, 4).total - 2 * EVAL_RULES.outPt);
  });
  it('開拓ルート距離は山ごとにいちばん長い確定ルートで数える(同じ山を毎年登っても増えない)', () => {
    const one = evaluate([ey({ routeM: 3000 })], 0).items[1]!.pt;
    expect(evaluate([ey({ routeM: 3000 }), ey({ routeM: 3000 })], 0).items[1]!.pt).toBe(one);
    expect(evaluate([ey({ routeM: 3000 }), ey({ mountain: 'm2', routeM: 3000 })], 0).items[1]!.pt).toBeGreaterThan(one);
  });
});

describe('S170・S243 記録・称号', () => {
  it('作戦回数・登頂回数・失敗回数・登録隊員数・登頂隊員数(延べ)・隊を去った隊員数', () => {
    const ys = [ey({ summitN: 3 }), ey({ summits: 0, summitN: 0 }), ey({ summitN: 5, out: 1 })];
    expect(counts(ys, 20).map((x) => x.n)).toEqual([3, 2, 1, 20, 8, 1]);
  });
  it('称号は最初が最下位で、評価が上がると上がる(下がらない)', () => {
    const c = newCampaign(1, m);
    expect(c.titles).toEqual([{ year: 1, name: TITLES[0]!.name }]);
    expect(titleOf(1)).toBe(TITLES[0]!.name);
    expect(titleOf(15)).toBe(TITLES[TITLES.length - 1]!.name);
    for (let i = 0; i < 3; i++) year(c, (s) => summitBy(s, s.members.map((x) => x.id)));
    expect(evaluationOf(c).grade).toBeGreaterThanOrEqual(TITLES[1]!.at);
    expect(c.titles.length).toBeGreaterThan(1);
    const n = c.titles.length;
    year(c, (s) => {
      s.camps.push('JS2');
      s.tents.JS2 = 30;
    });
    expect(c.titles).toHaveLength(n);
  });
  it('3b の保存(表彰・称号なし)も読める', () => {
    const c = newCampaign(1, m);
    year(c);
    const old = JSON.parse(JSON.stringify(c));
    delete old.awards;
    delete old.clips;
    delete old.titles;
    for (const h of old.history) {
      delete h.mountain;
      delete h.participants;
      delete h.routeM;
    }
    const u = upgradeCampaign(old);
    expect(u.titles).toHaveLength(1);
    expect(Number.isFinite(evaluationOf(u).total)).toBe(true);
  });
});
