// 2026-12-22 遊んで見つかった所の直し: 隊の呼び名・食事中の編成・到着の無線・雑談の無線。番号は docs/log.md の「直す予定」
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, otherEnd, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  MEALS,
  RULES,
  type RunState,
  answer,
  canForm,
  chat,
  member,
  newTeam,
  orderCarry,
  orderMove,
  setLeader,
  startRun,
  teamName,
  tick,
} from '../src/tozan/run';

const m = m0 as unknown as TMountain;
const KEEP = { ...RULES };

function setup(): RunState {
  Object.assign(RULES, KEEP);
  RULES.disasters = 0;
  RULES.illRate = 0;
  RULES.events = 0;
  RULES.fbRate = 0;
  RULES.arriveRadio = true;
  RULES.quietNotices = false;
  const p = createPlan(1, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, 1);
  s.weather = [];
  s.windDay = [];
  for (const x of s.members) {
    x.acc = 99999;
    x.stats.lead = 90;
  }
  answer(s, 0, 'go');
  return s;
}
/** BC から1つ先の地点までの道を確定しておき、その地点を返す */
function nextPoint(s: RunState): string {
  const l = shortest(m, 'BCS', 'SUM')![0]!;
  s.known.push(linkId(l));
  s.roads.push({ id: 'r0', from: 'BCS', to: otherEnd(l, 'BCS'), links: [linkId(l)], confirmed: true });
  return otherEnd(l, 'BCS');
}
/** 連絡が来るか n 刻みたつまで進める */
function runTo(s: RunState, n = 500): void {
  for (let i = 0; i < n && !s.asks.length; i++) tick(s);
}

describe('直す予定1 隊の呼び名', () => {
  it('隊長の名前で「○○隊」と呼ぶ。隊長が変わると呼び名も変わる', () => {
    const s = setup();
    const t = s.teams[0]!;
    expect(teamName(s, t)).toBe(`${member(s, t.leader).name}隊`);
    const other = t.members.find((id) => id !== t.leader)!;
    expect(setLeader(s, t.id, other).ok).toBe(true);
    expect(teamName(s, t)).toBe(`${member(s, other).name}隊`);
  });
});

describe('直す予定4 食事中の編成', () => {
  it('食事のあとの1時間も、止まっている隊は編成できる(手本どおり)。食事は時刻にだけ起きるので二度は食べない', () => {
    const s = setup();
    const t = s.teams[0]!;
    for (let i = 0; i < 300 && !t.eating; i++) tick(s);
    expect(MEALS.some((x) => [x, x + 10].includes(s.min % 1440))).toBe(true);
    expect(t.eating).toBeGreaterThan(0);
    expect(canForm(t)).toBe(true);
    const r = newTeam(s, t.id, t.members.slice(0, 2));
    expect(r.ok).toBe(true);
    const fulls = r.team!.members.map((id) => member(s, id).full);
    for (let i = 0; i < 5; i++) tick(s);
    // 新しい隊の隊員は食べ直さない(満腹度は減るだけ)
    r.team!.members.forEach((id, i) => expect(member(s, id).full).toBeLessThanOrEqual(fulls[i]!));
  });
});

describe('直す予定5 到着の無線', () => {
  it('移動で行き先に着くと無線で知らせて止まる(U 2026-12-22)', () => {
    const s = setup();
    const to = nextPoint(s);
    const t = s.teams[0]!;
    expect(orderMove(s, t.id, to).ok).toBe(true);
    runTo(s);
    expect(t.at).toBe(to);
    expect(s.asks[0]?.kind).toBe('report');
    expect(s.asks[0]?.text).toMatch(/着いた。指示を待つ/);
  });
  it('運搬で行き先に着くと無線で知らせて止まる', () => {
    const s = setup();
    const to = nextPoint(s);
    const t = s.teams[0]!;
    // 運搬の行き先はキャンプでなくてもよい(置く数は着いてから編成で)
    expect(orderCarry(s, t.id, 'BCS', to, 'pack', 2).ok).toBe(true);
    runTo(s);
    expect(t.at).toBe(to);
    expect(s.asks[0]?.text).toMatch(/運搬で.*着いた/);
  });
  it('RULES.arriveRadio = false なら知らせない(古いテスト用)', () => {
    const s = setup();
    RULES.arriveRadio = false;
    RULES.quietNotices = false;
    const to = nextPoint(s);
    const t = s.teams[0]!;
    orderMove(s, t.id, to);
    runTo(s, 60);
    expect(t.at).toBe(to);
    expect(s.asks.length).toBe(0);
    Object.assign(RULES, KEEP);
  });
});

describe('直す予定6 雑談の無線', () => {
  function walking(): RunState {
    const s = setup();
    const to = nextPoint(s);
    orderMove(s, s.teams[0]!.id, to);
    tick(s);
    return s;
  }
  it('同じ隊の連絡の返事待ちがあるときは雑談をよこさない', () => {
    const s = walking();
    s.asks.push({ kind: 'report', team: s.teams[0]!.id, text: 'テスト' });
    expect(chat(s, true)).toBe(false);
  });
  it('具合の悪い隊員がいれば「皆、調子はいいようだ」は言わない', () => {
    for (let seed = 0; seed < 30; seed++) {
      const s = walking();
      s.rngState = seed * 7919 + 1;
      member(s, s.teams[0]!.members[0]!).ams = 1;
      expect(chat(s, true)).toBe(true);
      expect(s.asks.at(-1)!.text).not.toBe('皆、調子はいいようだ');
    }
  });
});
