// D 登山(作り直し)第1期 1f: アタック・合流・撤収・ゴミ・作戦日誌。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, pointOf, shortest } from '../src/tozan/map';
import { ITEM, autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  type Answer,
  type Ask,
  type RunState,
  type Team,
  answer,
  answersFor,
  campStats,
  day,
  member,
  moveGoods,
  newTeam,
  orderAttack,
  orderBC,
  orderJoin,
  orderMove,
  runUntilStop,
  startRun,
  stockKg,
  teamAbility,
  tick,
  withdraw,
  RULES,
} from '../src/tozan/run';

const m = m0 as unknown as TMountain;

function setup(seed = 1): RunState {
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, seed);
  s.weather = [];
  for (const x of s.members) x.acc = 99999; // 高度障害の影響を外す(tozan-altitude.test.ts で確かめる)
  RULES.illRate = 0; // 体調不良・凍傷の影響を外す(tozan-body.test.ts で確かめる)
  RULES.disasters = 0; // 災害を外す(tozan-disaster.test.ts で確かめる)
  RULES.events = 0; // イベント・雑談の無線を外す(tozan-event.test.ts で確かめる)
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  RULES.fbRate = 0;
  s.windDay = [];
  answer(s, 0, 'go');
  return s;
}
function crew(s: RunState, n = 2, lead = 60): Team {
  const t1 = s.teams[0]!;
  const r = newTeam(s, t1.id, t1.members.slice(0, n));
  expect(r.ok).toBe(true);
  for (const id of r.team!.members) Object.assign(member(s, id).stats, { lead, carry: 80, climb: 80, stamina: 80, wall: 99, scout: 60 });
  return r.team!;
}
/** BC から頂上までを確定しておく */
function routeToSummit(s: RunState) {
  const links = shortest(m, 'BCS', 'SUM')!.map(linkId);
  s.known.push(...links);
  s.roads.push({ id: 'r0', from: 'BCS', to: 'SUM', links, confirmed: true });
}
const below = () => {
  const p = shortest(m, 'BCS', 'SUM')!;
  const last = p.at(-1)!;
  return last.a === 'SUM' ? last.b : last.a;
};
function reply(a: Ask): Answer {
  const want: Answer = a.kind === 'morning' ? 'go' : a.kind === 'dark' ? 'force' : 'push';
  return answersFor(a.kind, a).includes(want) ? want : answersFor(a.kind, a)[0]!;
}
/** 条件を満たすまで進める(連絡には reply で答え、見た連絡を返す) */
function until(s: RunState, done: () => boolean, max = 5000): Ask[] {
  const seen: Ask[] = [];
  for (let i = 0; i < max && !done(); i++) {
    if (s.asks.length) {
      seen.push(s.asks[0]!);
      answer(s, 0, reply(s.asks[0]!));
    } else if (!tick(s)) break;
  }
  return seen;
}

describe('アタック', () => {
  it('S164・S206 頂上には、頂上まで確定してからアタックでだけ入れる', () => {
    const s = setup();
    const t = crew(s);
    s.known.push(...shortest(m, 'BCS', 'SUM')!.map(linkId));
    expect(orderAttack(s, t.id).ok).toBe(false); // 確定していない
    routeToSummit(s);
    expect(orderMove(s, t.id, 'SUM').ok).toBe(false); // 移動では入れない
    expect(orderAttack(s, t.id).ok).toBe(true);
  });

  it('S227 アタック: 開始の無線 → 登頂の無線(日時・標高)→ 自分で帰還先へ帰る。作戦日誌に残る', () => {
    const s = setup();
    routeToSummit(s);
    const t = crew(s);
    t.at = below();
    t.home = 'BCS';
    expect(orderAttack(s, t.id).ok).toBe(true);
    expect(s.asks[0]!.text).toMatch(/アタックを始める/);
    const seen = until(s, () => s.summits.length > 0);
    expect(s.summits).toHaveLength(1);
    expect(s.summits[0]!.members).toEqual(t.members);
    const a = s.asks.find((x) => /登頂した/.test(x.text ?? ''))!;
    expect(a.text).toMatch(new RegExp(`${pointOf(m, 'SUM').alt}m`));
    expect(seen.length).toBeGreaterThan(0);
    expect(t.order?.label).toBe('帰還');
    until(s, () => !t.order && !s.asks.length);
    expect(t.at).toBe('BCS');
    expect(s.journal.map((j) => j.text).join('/')).toMatch(/\S+隊 アタック開始/);
    expect(s.journal.some((j) => /アタック開始/.test(j.text))).toBe(true);
    expect(s.journal.some((j) => /登頂成功/.test(j.text))).toBe(true);
  });

  it('S227 同じ日に2隊が登頂できる', () => {
    const s = setup();
    routeToSummit(s);
    const a = crew(s);
    const b = crew(s);
    for (const t of [a, b]) t.at = below();
    expect(orderAttack(s, a.id).ok).toBe(true);
    expect(orderAttack(s, b.id).ok).toBe(true);
    until(s, () => s.summits.length >= 2);
    expect(s.summits).toHaveLength(2);
    expect(day(s.summits[0]!.min)).toBe(day(s.summits[1]!.min));
  });
});

describe('合流', () => {
  it('S228・S247 合流: 相手の隊のいる地点へ行き、会うと1つの隊になる。統率を超えてもよい(緊急)が、超えた隊は帰る命令しか受けない', () => {
    const s = setup();
    s.known.push(...shortest(m, 'BCS', 'JS2')!.map(linkId));
    const u = crew(s, 3, 40); // 統率40: 率いられるのは4人
    const t = crew(s, 3);
    u.at = 'JS2';
    u.home = 'BCS';
    const jr = orderJoin(s, t.id, u.id);
    expect(jr.ok ? '' : jr.why).toBe('');
    expect(jr.ok).toBe(true);
    const seen = until(s, () => !s.teams.includes(t));
    expect([...seen, ...s.asks].some((a) => /合流した/.test(a.text ?? ''))).toBe(true);
    expect(u.members).toHaveLength(6);
    expect(u.members.length).toBeGreaterThan(teamAbility(s, u).leadCap);
    expect(orderMove(s, u.id, 'JS1').ok).toBe(false);
    expect(orderBC(s, u.id).ok).toBe(true);
  });
});

describe('撤収・ゴミ・余剰', () => {
  it('S165・S166・P7 撤収は全隊が BC にいればできる。いない隊があるとできない。撤収すると時間は止まる', () => {
    const s = setup();
    const t = crew(s);
    s.known.push(...shortest(m, 'BCS', 'JS1')!.map(linkId));
    expect(orderMove(s, t.id, 'JS1').ok).toBe(true);
    expect(withdraw(s).ok).toBe(false);
    until(s, () => !t.order && !s.asks.length);
    expect(withdraw(s).ok).toBe(false); // JS1 にいる
    expect(orderBC(s, t.id).ok).toBe(true);
    until(s, () => !t.order && !s.asks.length);
    expect(withdraw(s).ok).toBe(true);
    expect(s.ended).not.toBeNull();
    expect(tick(s)).toBe(false);
    expect(orderMove(s, t.id, 'JS1').ok).toBe(false);
    expect(s.journal.slice(-2).map((j) => j.text)).toEqual(['BC撤去', '作戦終了']);
  });

  it('S167・S229 キャンプや物資を山に残しても撤収できる。残したテントと物資はゴミになる。何も残さなければゴミ0', () => {
    const s = setup();
    s.camps.push('JS1');
    s.tents.JS1 = 2;
    s.stock.JS1 = { pack: 3, oxy: 0, tent: 0, rope: 0, wall: 0, level: 0, meal: 4 };
    expect(withdraw(s).ok).toBe(true);
    expect(s.ended!.garbageKg).toBe(2 * ITEM.tent.kg + 3 * ITEM.pack.kg + 4);
    expect(s.ended!.garbage.join()).toMatch(/kg/);
    const s2 = setup();
    expect(withdraw(s2).ok).toBe(true);
    expect(s2.ended!.garbageKg).toBe(0);
  });

  it('S167 余剰物資 = BC と隊の手元に残った物資。BC に最初から張ってあったテントは数えない', () => {
    const s = setup();
    const t = s.teams[0]!;
    const bcKg = stockKg(s.stock.BCS!);
    expect(moveGoods(s, t.id, 'here', 'pack', 2).ok).toBe(true);
    expect(withdraw(s).ok).toBe(true);
    expect(s.ended!.surplusKg).toBe(bcKg);
  });

  it('S170・S239・P8 作戦日誌: 日ごとに BC設営・キャンプ設営(標高)・キャンプ撤去・BC撤去・作戦終了', () => {
    const s = setup();
    expect(s.journal[0]).toEqual({ day: 1, text: expect.stringMatching(/BC設営.*登山開始/) });
    expect(withdraw(s).ok).toBe(true);
    expect(s.journal.at(-1)!.text).toBe('作戦終了');
  });
});

describe('キャンプの窓', () => {
  it('S230 テント・収容人数・雪崩と落石の安全度・食料(食数)・総荷重量', () => {
    const s = setup();
    s.camps.push('JS1');
    s.tents.JS1 = 2;
    s.stock.JS1 = { pack: 3, oxy: 0, tent: 0, rope: 0, wall: 0, level: 0, meal: 4 };
    const c = campStats(s, 'JS1');
    expect(c).toEqual({ tents: 2, beds: 6, av: pointOf(m, 'JS1').av, rock: pointOf(m, 'JS1').rock, meals: 34, kg: 34 });
    expect(runUntilStop(s, 1)).toBe(1);
  });
});
