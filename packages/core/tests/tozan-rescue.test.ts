// D 登山(作り直し)第2期 2d: 救助・捜索・重傷で隊を去る(死亡の置き換え)・病院・隊長交代。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, pointOf } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  RULES,
  type RunState,
  type Team,
  ailments,
  orderJoin,
  orderStop,
  answer,
  answersFor,
  cannotClimb,
  eff,
  isDown,
  member,
  newTeam,
  noStock,
  orderBC,
  orderMove,
  leftMembers,
  orderSearch,
  startRun,
  withdraw,
  teamAbility,
  teamMembers,
  tick,
} from '../src/tozan/run';
import { type WeatherKind } from '../src/tozan/weather';

const m = m0 as unknown as TMountain;
const KEEP = { ...RULES };
/** 雪崩の危ない地点(雪崩安全度 32・落石 85)・落石の危ない地点(落石 43・雪崩 82。テント2張まで)・好設営地点(どちらも 100) */
const AV = 'S2b.2';
const ROCK = 'JG1';
const GOOD = 'JS2';
/** 稜線のつながり(両端とも雪崩・落石の安全度 100): 滑落・迷走だけを見る */
const RIDGE = ['G3.1', 'JT'] as const;

function setup(seed = 1): RunState {
  Object.assign(RULES, KEEP);
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, seed);
  s.weather = [];
  s.windDay = [];
  for (const x of s.members) x.acc = 99999;
  RULES.illRate = 0;
  RULES.fbRate = 0;
  // 災害は項目ごとに入れる
  Object.assign(RULES, { avRate: 0, rockRate: 0, slipRate: 0, lostDark: 0, snowTent: 0, lostFind: 0 });
  answer(s, 0, 'go');
  s.known.push(...m.links.map(linkId));
  return s;
}
function crew(s: RunState, n = 3, dodge = 0): Team {
  const t1 = s.teams[0]!;
  const ids = t1.members.slice(0, n);
  for (const id of ids) Object.assign(member(s, id).stats, { lead: 60, carry: 80, climb: 60, dodge });
  return newTeam(s, t1.id, ids).team!;
}
/** 隊を稜線のつながりの途中に置き、歩かせる */
function onRidge(s: RunState, t: Team): void {
  t.at = RIDGE[0];
  t.on = { from: RIDGE[0], to: RIDGE[1], m: 1 };
  t.path = [RIDGE[1]];
  t.order = { kind: 'move', to: RIDGE[1], label: '移動' };
}
const camp = (s: RunState, p: string, n: number) => {
  s.camps.push(p);
  s.tents[p] = n;
  s.stock[p] = { ...noStock(), pack: 3 };
};
const texts = (s: RunState) => s.asks.map((a) => a.text ?? a.kind).join('/');
/** 連絡に先頭の返事で答えながら、条件まで進める */
function until(s: RunState, done: () => boolean, max = 3000): string[] {
  const seen: string[] = [];
  for (let i = 0; i < max && !done(); i++) {
    if (s.asks.length) {
      seen.push(s.asks[0]!.text ?? s.asks[0]!.kind);
      answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
    } else if (!tick(s)) break;
  }
  return seen;
}

describe('重傷で隊を去る(S155・S163 の置き換え)', () => {
  it('S155 ① 体力が尽きると重傷で隊を去る。意識がなく運ばれる(60kg)', () => {
    const s = setup();
    const t = crew(s, 2);
    t.at = 'JS1';
    const mb = member(s, t.members[1]!);
    const load = teamAbility(s, t).load;
    mb.life = 0.1;
    mb.full = 0;
    const seen = until(s, () => mb.out, 30);
    expect(mb.out).toBe(true);
    expect(isDown(mb)).toBe(true);
    expect(ailments(mb)).toEqual([{ name: '重傷(隊を去る)', lv: 3 }]);
    expect(seen.join('/') + texts(s)).toMatch(/重傷を負った。もう登山は続けられない/);
    expect(teamAbility(s, t).load).toBe(load + RULES.carriedKg);
  });
  it('S155 ②③ 重度の高度障害・凍傷・負傷は、BC の外に置いておくと体力が減り、やがて隊を去る', () => {
    for (const k of ['ams', 'fbLv', 'inj'] as const) {
      const s = setup();
      const t = crew(s, 2);
      t.at = 'JS1';
      const mb = member(s, t.members[1]!);
      mb[k] = 3;
      mb.life = 3;
      until(s, () => mb.out, 2000);
      expect(mb.out, k).toBe(true);
    }
  });
  it('S155 ④⑤ 雪崩・滑落の被害がとても重いと、その場で隊を去る(回避の低い隊員ほど起きやすい)', () => {
    const count = (dodge: number) => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const s = setup(seed);
        const t = crew(s, 3, dodge);
        t.at = AV;
        Object.assign(RULES, { avRate: 1e6, avDodge: 0 });
        tick(s);
        n += teamMembers(s, t).filter((x) => x.out).length;
      }
      return n;
    };
    const low = count(0);
    expect(low).toBeGreaterThan(0);
    expect(count(80)).toBeLessThan(low);
  });
  it('隊を去る人は食べず、体の値も動かない', () => {
    const s = setup();
    const t = crew(s, 2);
    const mb = member(s, t.members[1]!);
    mb.out = true;
    mb.full = 50;
    until(s, () => s.min % 1440 === 19 * 60);
    expect(mb.full).toBe(50);
  });
});

describe('病院(S156・S162)', () => {
  it('BC に下ろすと麓の病院へ送られて隊を離れる。隊を去った人と重い障害の人', () => {
    const s = setup();
    const t = crew(s, 5);
    t.at = 'JS1';
    const [a, b] = [member(s, t.members[1]!), member(s, t.members[2]!)];
    a.out = true;
    b.ams = 3;
    b.acc = 4000;
    const r = orderBC(s, t.id);
    expect(r).toEqual({ ok: true });
    const seen = until(s, () => !t.members.includes(a.id) && !t.members.includes(b.id), 300);
    expect([...seen, ...s.asks.map((x) => x.text ?? '')].filter((x) => /麓の病院へ送られた/.test(x))).toHaveLength(2);
    expect(a.left).toBe('out');
    expect(b.left).toBe('hospital');
    expect(leftMembers(s).map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
    expect(t.members).toHaveLength(3);
  });
  it('運ぶ人が足りないと、重い隊員を連れては動けない(1人で60kgを2人は運べない)', () => {
    const s = setup();
    const t = crew(s, 3);
    t.at = 'JS1';
    member(s, t.members[1]!).out = true;
    member(s, t.members[2]!).inj = 3;
    expect(orderBC(s, t.id).ok).toBe(false);
  });
  it('全員が送られた隊はなくなり、持っていた物資は BC に置かれる', () => {
    const s = setup();
    const t = crew(s, 1);
    t.goods.pack = 2;
    const before = s.stock[s.bc]!.pack;
    member(s, t.members[0]!).inj = 3;
    tick(s);
    expect(s.teams).not.toContain(t);
    expect(s.stock[s.bc]!.pack).toBe(before + 2);
  });
});

describe('隊長が倒れる(S233・S160)', () => {
  it('隊長が意識を失うと、意識のある隊員のうち統率のいちばん高い人が引き継ぐ', () => {
    const s = setup();
    const t = crew(s, 3);
    const [l, x, y] = t.members.map((id) => member(s, id));
    t.leader = l!.id;
    x!.stats.lead = 70;
    y!.stats.lead = 40;
    l!.faint = 100;
    tick(s);
    expect(t.leader).toBe(x!.id);
    expect(texts(s)).toMatch(new RegExp(`隊長の${l!.name}が倒れた。${x!.name}が隊を引き継ぐ`));
  });
  it('隊長が病院へ送られても引き継ぐ', () => {
    const s = setup();
    const t = crew(s, 2);
    const l = member(s, t.leader);
    l.inj = 3;
    tick(s);
    expect(t.members).not.toContain(l.id);
    expect(t.leader).toBe(t.members[0]);
  });
});

describe('捜索(S19・S161・S228)', () => {
  it('迷走した隊のいる地点へ行き、探して見つけると、相手はルートに戻る', () => {
    const s = setup();
    const lostT = crew(s, 2);
    lostT.at = 'JS2';
    lostT.lost = true;
    const t = crew(s, 2);
    expect(orderSearch(s, t.id, lostT.id).ok).toBe(true);
    const seen = until(s, () => !lostT.lost, 600);
    expect(lostT.lost).toBe(false);
    expect(t.at).toBe('JS2');
    expect(seen.join('/') + texts(s)).toMatch(/見つけた。ルートに連れ戻した/);
    expect(s.min).toBeGreaterThan(0);
  });
  it('着いてから見つけるまで時間がかかる', () => {
    const s = setup();
    const lostT = crew(s, 2);
    lostT.lost = true;
    const t = crew(s, 2);
    expect(orderSearch(s, t.id, lostT.id).ok).toBe(true);
    const start = s.min;
    until(s, () => !lostT.lost, 100);
    expect(s.min - start).toBeGreaterThanOrEqual(RULES.searchMin);
  });
  it('迷走していない隊は捜索できない。迷走中の隊は捜索に出られない', () => {
    const s = setup();
    const a = crew(s, 2);
    const b = crew(s, 2);
    expect(orderSearch(s, a.id, b.id).ok).toBe(false);
    b.lost = true;
    a.lost = true;
    expect(orderSearch(s, a.id, b.id).ok).toBe(false);
  });
  it('相手が先に自力で戻っていたら「見当たらない」と知らせる', () => {
    const s = setup();
    const lostT = crew(s, 2);
    lostT.at = 'JS2';
    lostT.lost = true;
    const t = crew(s, 2);
    expect(orderSearch(s, t.id, lostT.id).ok).toBe(true);
    lostT.lost = false;
    const seen = until(s, () => !t.order, 600);
    expect(seen.join('/') + texts(s)).toMatch(/見当たらない/);
  });
  it('S120・S26 二重遭難: 捜索隊も同じ地点で雪崩に遭う', () => {
    const s = setup();
    const lostT = crew(s, 2, 0);
    lostT.at = AV;
    lostT.lost = true;
    const t = crew(s, 2, 0);
    t.at = AV;
    Object.assign(RULES, { avRate: 1e6, avDodge: 0, avLost: 1 });
    tick(s);
    expect(t.lost).toBe(true);
  });
});

describe('救助のあと(S161)', () => {
  it('見つけた隊と合流して、元気な人と負傷者を組み替えて下ろせる', () => {
    const s = setup();
    const a = crew(s, 2);
    const b = crew(s, 2);
    a.at = b.at = 'JS2';
    member(s, b.members[0]!).inj = 3;
    expect(orderJoin(s, a.id, b.id).ok).toBe(true);
    expect(b.members).toHaveLength(4);
    expect(orderStop(s, b.id).ok).toBe(true);
  });
});

describe('撤収と重傷者(S156)', () => {
  it('重傷で隊を去った人だけの隊は山に残したまま撤収でき、隊を去った人に数える', () => {
    const s = setup();
    const t = crew(s, 1);
    t.at = 'JS2';
    const mb = member(s, t.members[0]!);
    mb.out = true;
    expect(withdraw(s).ok).toBe(true);
    expect(mb.left).toBe('out');
  });
  it('意識のある人がいる隊が BC の外にいると撤収できない', () => {
    const s = setup();
    const t = crew(s, 2);
    t.at = 'JS2';
    member(s, t.members[0]!).out = true;
    expect(withdraw(s).ok).toBe(false);
  });
});
