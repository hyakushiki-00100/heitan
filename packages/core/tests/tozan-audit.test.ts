// D 登山(作り直し)第1期: 2026-12-17 の照合(docs/d-audit-2026-12-17.md)で直した所。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, linkM, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  RULES,
  type Answer,
  type Ask,
  type RunState,
  type Team,
  answer,
  answersFor,
  heading,
  member,
  moveGoods,
  newTeam,
  orderBC,
  orderCamp,
  orderCampMove,
  orderMove,
  orderScout,
  runUntilStop,
  setHome,
  startRun,
  team,
  tentCap,
  tick,
} from '../src/tozan/run';

const m = m0 as unknown as TMountain;

function setup(seed = 1): RunState {
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, seed);
  s.windDay = Array(60).fill(0);
  s.weather = []; // 天気の影響を外す(天気は tozan-weather.test.ts で確かめる)
  for (const x of s.members) x.acc = 99999; // 高度障害の影響を外す(tozan-altitude.test.ts で確かめる)
  RULES.illRate = 0; // 体調不良・凍傷の影響を外す(tozan-body.test.ts で確かめる)
  RULES.disasters = 0; // 災害を外す(tozan-disaster.test.ts で確かめる)
  RULES.events = 0; // イベント・雑談の無線を外す(tozan-event.test.ts で確かめる)
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  RULES.fbRate = 0;
  answer(s, 0, 'go');
  return s;
}
function crew(s: RunState, n = 3): Team {
  const t1 = s.teams[0]!;
  const r = newTeam(s, t1.id, t1.members.slice(0, n));
  expect(r.ok).toBe(true);
  for (const id of r.team!.members) Object.assign(member(s, id).stats, { lead: 60, carry: 80, climb: 60, stamina: 60, scout: 100 });
  return r.team!;
}
const knowTo = (s: RunState, to: string) => s.known.push(...shortest(m, 'BCS', to)!.map(linkId));
function reply(a: Ask): Answer {
  const want: Answer = a.kind === 'morning' ? 'go' : a.kind === 'dark' ? 'force' : 'push';
  return answersFor(a.kind, a).includes(want) ? want : answersFor(a.kind, a)[0]!;
}
/** kinds の連絡が来るまで進める(ほかは reply で答える) */
function until(s: RunState, kinds: string[], max = 3000): Ask {
  for (let i = 0; i < max; i++) {
    const a = s.asks.find((x) => kinds.includes(x.kind));
    if (a) return a;
    if (s.asks.length) answer(s, 0, reply(s.asks[0]!));
    else runUntilStop(s, 1);
  }
  throw new Error('連絡が来ない');
}
/** 命令が終わるまで進める */
function finish(s: RunState, t: Team, max = 5000) {
  for (let i = 0; i < max && (t.order || s.asks.length); i++) {
    if (s.asks.length) answer(s, 0, reply(s.asks[0]!));
    else runUntilStop(s, 1);
  }
}

describe('無線(照合で直した所)', () => {
  it('S215 探査の地点に歩いて着くと「これから探査を始める」と知らせてくる。探査は1時間ほど(手本 60〜72分)', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS1');
    s.roads.push({ id: 'r0', from: 'BCS', to: 'JS1', links: shortest(m, 'BCS', 'JS1')!.map(linkId), confirmed: false });
    expect(orderScout(s, t.id, 'JS1').ok).toBe(true);
    const a = until(s, ['report']);
    expect(a.text).toMatch(/これから探査を始める/);
    expect(t.at).toBe('JS1');
    const start = s.min;
    answer(s, s.asks.indexOf(a), 'ok');
    until(s, ['scout']);
    expect(RULES.scoutMin).toBe(60);
    expect(s.min - start).toBe(RULES.scoutMin);
  });

  it('S218 暗くなったときの返事は3つ: ビバーク/夜道でもキャンプまで帰る/夜も強行', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS4');
    expect(answersFor('dark')).toEqual(['bivouac', 'forcehome', 'force']);
    // 暗くなる少し前に、遠くへ出す
    s.min = Math.floor(s.min / 1440) * 1440 + 18 * 60 + 20;
    t.pushedDay = Math.floor(s.min / 1440) + 1;
    expect(orderMove(s, t.id, 'JS4').ok).toBe(true);
    const a = until(s, ['dark']);
    answer(s, s.asks.indexOf(a), 'forcehome');
    expect(t.force).toBe(true);
    expect(t.bivouac).toBe(false);
    expect(t.order?.label).toBe('帰還');
    finish(s, t);
    expect(t.at).toBe('BCS');
  });

  it('S220 キャンプを作る地点に着くと知らせ、設営を終えると3択: ここを帰還先に/元のキャンプへ帰還/その場で待機', () => {
    for (const [ans, at, home] of [
      ['newhome', 'JS1', 'JS1'],
      ['oldhome', 'BCS', 'BCS'],
      ['stay', 'JS1', 'BCS'],
    ] as const) {
      const s = setup();
      const t = crew(s);
      knowTo(s, 'JS1');
      expect(tentCap(s, 'JS1')).toBeGreaterThan(0);
      expect(moveGoods(s, t.id, 'here', 'tent', 1).ok).toBe(true);
      expect(orderCamp(s, t.id, 'JS1', 1).ok).toBe(true);
      expect(until(s, ['report']).text).toMatch(/これから設営する/);
      answer(s, 0, 'ok');
      const a = until(s, ['campdone']);
      expect(answersFor('campdone', a)).toEqual(['newhome', 'oldhome', 'stay']);
      expect(s.camps).toContain('JS1');
      answer(s, s.asks.indexOf(a), ans);
      finish(s, t);
      expect(t.at).toBe(at);
      expect(t.home).toBe(home);
    }
  });

  it('S221 探査で見つからないときの返事は3つ: 帰還/別の地点を探査(隊はその場で止まり、地点を選び直す)/もう一度', () => {
    const s = setup();
    const t = crew(s);
    expect(answersFor('scout', { kind: 'scout', team: t.id, road: null })).toEqual(['home', 'other', 'retry']);
    s.asks.push({ kind: 'scout', team: t.id, road: null, text: '道が見つからなかった' });
    answer(s, s.asks.length - 1, 'other');
    expect(t.order).toBeNull();
    s.asks.push({ kind: 'scout', team: t.id, road: null, text: '道が見つからなかった' });
    answer(s, s.asks.length - 1, 'retry');
    expect(t.order?.kind).toBe('scout');
    expect(t.order?.to).toBe(t.at);
  });

  it('S222 探査の道が頂上に届くと「あとはアタックするだけ」。返事は2つ: 帰還/その場で待機', () => {
    const s = setup();
    const t = crew(s);
    const near = shortest(m, 'BCS', 'SUM')!;
    // 頂上の1つ手前まで分かっていることにして、そこから探査する
    s.known.push(...near.slice(0, -1).map(linkId));
    const last = near.at(-1)!;
    const from = last.a === 'SUM' ? last.b : last.a;
    s.roads.push({ id: 'r0', from: 'BCS', to: from, links: near.slice(0, -1).map(linkId), confirmed: true });
    t.at = from;
    t.home = 'BCS';
    for (let i = 0; i < 20; i++) {
      expect(orderScout(s, t.id, from).ok).toBe(true);
      const a = until(s, ['scout']);
      const r = s.roads.find((x) => x.id === a.road);
      if (r?.to === 'SUM') {
        expect(a.summit).toBe(true);
        expect(a.text).toMatch(/あとはアタックするだけ/);
        expect(answersFor('scout', a)).toEqual(['home', 'stay']);
        answer(s, s.asks.indexOf(a), 'stay');
        expect(t.order).toBeNull();
        expect(t.at).toBe(from);
        return;
      }
      answer(s, s.asks.indexOf(a), 'stay');
    }
    throw new Error('頂上への道が見つからない');
  });
});

describe('移動の命令(照合で直した所)', () => {
  it('S217 BC帰還は帰還先も BC に変える。キャンプ移動はキャンプへ移動するだけで帰還先は変えない', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS2');
    s.camps.push('JS1');
    s.tents.JS1 = 1;
    expect(setHome(s, t.id, 'JS1').ok).toBe(true);
    expect(orderCampMove(s, t.id, 'JS2').ok).toBe(false); // キャンプのない地点
    expect(orderCampMove(s, t.id, 'JS1').ok).toBe(true);
    finish(s, t);
    expect(t.at).toBe('JS1');
    expect(t.home).toBe('JS1');
    expect(orderBC(s, t.id).ok).toBe(true);
    expect(t.home).toBe('BCS');
    finish(s, t);
    expect(t.at).toBe('BCS');
  });

  it('S224 隊の行き先・命令・残りの距離が分かる(手本「C1↙帰還 109m」)', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS2');
    expect(heading(s, t)).toBeNull();
    expect(orderMove(s, t.id, 'JS2').ok).toBe(true);
    const total = shortest(m, 'BCS', 'JS2')!.reduce((a, l) => a + linkM(m, l), 0);
    const h0 = heading(s, t)!;
    expect(h0.to).toBe('JS2');
    expect(h0.label).toBe('移動');
    expect(h0.up).toBe(true);
    expect(h0.m).toBe(Math.round(total));
    tick(s);
    const h1 = heading(s, t)!;
    expect(h1.m!).toBeLessThan(h0.m!);
    expect(h1.m!).toBeGreaterThan(0);
    expect(team(s, t.id)).toBe(t);
  });
});
