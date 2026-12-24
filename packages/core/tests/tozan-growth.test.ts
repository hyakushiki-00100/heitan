// D 登山(作り直し)第3期 3a: 仕事で伸びる成長・高所経験値・ランク・成長の足跡。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, pointOf } from '../src/tozan/map';
import { RANKS, STATS, autoBuy, chooseBC, chooseMonth, createPlan, joinAll, rankOf } from '../src/tozan/plan';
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


describe('仕事の練習量(S13)', () => {
  it('歩くと持久・体力・登攀(壁なら登壁)が、荷を背負うと運搬が溜まる。隊長は統率が溜まる', () => {
    const s = setup();
    const t = crew(s, 2);
    t.goods.pack = 3;
    onRidge(s, t);
    tick(s);
    const [l, x] = [member(s, t.leader), member(s, t.members.find((id) => id !== t.leader)!)];
    expect(x.work.stamina).toBeGreaterThan(0);
    expect(x.work.life).toBeGreaterThan(0);
    expect(x.work.climb).toBeGreaterThan(0);
    expect(x.work.carry).toBeGreaterThan(0);
    expect(x.work.wall).toBe(0);
    expect(l.work.lead).toBeGreaterThan(0);
    expect(x.work.lead).toBe(0);
  });
  it('探査で探査が、工作(登攀セット)で登攀が、危ない地点にいると回避が溜まる', () => {
    const s = setup();
    const a = crew(s, 1);
    a.at = 'JS2';
    a.order = { kind: 'scout', to: 'JS2', label: '探査', left: 60 };
    const b = crew(s, 1);
    b.at = AV;
    tick(s);
    expect(member(s, a.members[0]!).work.scout).toBeGreaterThan(0);
    expect(member(s, b.members[0]!).work.dodge).toBeGreaterThan(0);
    expect(member(s, a.members[0]!).work.dodge).toBe(0);
  });
  it('S187 アタックは練習量が多い', () => {
    const go = (attack: boolean) => {
      const s = setup();
      const t = crew(s, 1);
      onRidge(s, t);
      if (attack) t.order = { kind: 'attack', to: RIDGE[1], label: 'アタック' };
      tick(s);
      return member(s, t.members[0]!).work.climb;
    };
    expect(go(true)).toBeCloseTo(go(false) * RULES.attackPractice);
  });
  it('止まっていると(危ない地点でなければ)練習量は溜まらない', () => {
    const s = setup();
    const t = crew(s, 2);
    t.at = 'JS2';
    for (let i = 0; i < 6; i++) tick(s);
    expect(teamMembers(s, t).every((x) => STATS.every((k) => x.work[k] === 0))).toBe(true);
  });
});

describe('高所経験値', () => {
  it('高い所にいるほど速く溜まる。BC(4380m)はわずか', () => {
    const s = setup();
    const a = crew(s, 1);
    a.at = 'JG2';
    const b = crew(s, 1);
    for (let i = 0; i < 6; i++) tick(s);
    expect(member(s, a.members[0]!).exp).toBeGreaterThan(member(s, b.members[0]!).exp * 3);
  });
});

describe('成長の足跡(S13・S14・S241)', () => {
  it('山で働いた隊員は、使わなかった能力も2伸びる。よく使った能力は9まで。何もしなかった隊員は伸びない', () => {
    const s = setup();
    const [a, b] = s.members;
    for (const x of s.members) for (const k of STATS) x.work[k] = 0;
    a!.work.scout = 25;
    a!.work.climb = 400;
    a!.work.carry = 1;
    expect(withdraw(s).ok).toBe(true);
    const up = (id: string) => {
      const g = s.ended!.growth.find((x) => x.id === id)!;
      return Object.fromEntries(STATS.map((k) => [k, g.after[k] - g.before[k]]));
    };
    expect(up(a!.id)).toEqual({ life: 2, stamina: 2, carry: 2, scout: 5, climb: 9, wall: 2, dodge: 2, lead: 2 });
    expect(Object.values(up(b!.id)).every((v) => v === 0)).toBe(true);
  });
  it('撤収すると、練習量に応じて能力が伸びる(1回で9まで、上限99)。前→後とランクが残る', () => {
    const s = setup();
    const [a, b, c] = s.members;
    a!.work.climb = 25;
    a!.work.scout = 4;
    a!.work.stamina = 10000;
    s.before[b!.id]!.stats.climb = 97;
    b!.work.climb = 100;
    const before = a!.stats.climb;
    expect(withdraw(s).ok).toBe(true);
    const g = s.ended!.growth;
    const ga = g.find((x) => x.id === a!.id)!;
    expect(ga.after.climb - ga.before.climb).toBe(5);
    expect(ga.after.scout - ga.before.scout).toBe(2);
    expect(ga.after.stamina - ga.before.stamina).toBe(RULES.growMax);
    expect(ga.before.climb).toBe(before);
    expect(g.find((x) => x.id === b!.id)!.after.climb).toBe(99);
    expect(g.find((x) => x.id === c!.id)!.after).toEqual(g.find((x) => x.id === c!.id)!.before);
    expect(RANKS).toContain(ga.rankAfter);
  });
  it('重傷で隊を去った人は伸びず、足跡にも載らない', () => {
    const s = setup();
    const t = crew(s, 1);
    const mb = member(s, t.members[0]!);
    mb.out = true;
    mb.work.climb = 100;
    t.at = 'JS2';
    expect(withdraw(s).ok).toBe(true);
    expect(s.ended!.growth.some((x) => x.id === mb.id)).toBe(false);
  });
  it('S14 ランクは D〜SSS。能力と高所経験値が高いほど上', () => {
    const s = setup();
    const mb = s.members[0]!;
    const low = { ...mb, stats: { ...mb.stats }, exp: 0 };
    for (const k of STATS) low.stats[k] = 20;
    const high = { ...low, stats: { ...low.stats }, exp: 4000 };
    for (const k of STATS) high.stats[k] = 90;
    expect(rankOf(low)).toBe('D');
    expect(rankOf(high)).toBe('SSS');
    expect(RANKS.indexOf(rankOf({ ...low, exp: 4000 }))).toBeGreaterThan(RANKS.indexOf(rankOf(low)));
  });
});
