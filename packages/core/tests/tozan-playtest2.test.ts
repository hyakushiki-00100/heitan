// 2026-12-23 の試遊で決めたこと(docs/d-model-spec.md §5 #36〜#39)
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import m1 from '../../../games/d-tozan/data/mountain2.json';
import { type TMountain, linkId, linkM, linkTerrain, linksAt, otherEnd, pointOf, scoutWay } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import { RULES, WALL_NEED, answer, newTeam, orderBC, orderLevel, orderMove, orderScout, orderTent, startRun, teamAbility, tick, wallOnWay, weatherNow } from '../src/tozan/run';

const m = m0 as unknown as TMountain;

function setup(mt: TMountain = m, bc = 'BCS') {
  const p = createPlan(1, mt);
  chooseBC(p, bc);
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, 1);
  s.weather = [];
  s.windDay = [0, 0, 0];
  Object.assign(RULES, { disasters: 0, events: 0, illRate: 0, fbRate: 0, amsRate: 0, arriveRadio: true, quietNotices: true });
  for (const x of s.members) {
    x.acc = 99999;
    x.stats.lead = 90;
  }
  answer(s, 0, 'go');
  const t = s.teams[0]!;
  while (t.members.length > 4) newTeam(s, t.id, [t.members.find((id) => id !== t.leader)!]);
  return { s, t };
}

// 雪壁へ登るつながり(下の地点 → 雪壁の地点)
const wall = m.links.find((l) => [l.a, l.b].some((id) => pointOf(m, id).t === '雪壁'))!;
const high = pointOf(m, wall.a).alt > pointOf(m, wall.b).alt ? wall.a : wall.b;
const low = otherEnd(wall, high);

describe('壁の登壁の条件は登りだけ', () => {
  const go = (from: string, to: string, worked: boolean, snow: boolean) => {
    const { s, t } = setup();
    if (snow) s.weather = s.weather.concat(Array.from({ length: 3 }, () => ({ ...weatherNow(s), kind: '吹雪' as const })));
    for (const x of s.members) x.stats.wall = 1;
    s.known.push(linkId(wall));
    t.at = from;
    if (worked) s.worked[linkId(wall)] = linkM(m, wall);
    const warn = wallOnWay(s, t, to)?.at ?? null;
    expect(orderMove(s, t.id, to).ok).toBe(true);
    for (let i = 0; i < 12 && t.at !== to && !s.asks.length; i++) tick(s);
    return { stuck: s.asks.some((a) => a.text?.includes('進めません')), moved: t.at === to || t.on?.to === to, warn };
  };
  it('下りは、登壁が足りなくても、工作していなくても、吹雪でも通れる', () => {
    expect(WALL_NEED[linkTerrain(m, wall, low)]).toBeGreaterThan(0);
    for (const worked of [true, false]) for (const snow of [true, false]) expect(go(high, low, worked, snow)).toEqual({ stuck: false, moved: true, warn: null });
  });
  it('登りは、登壁が足りないと工作済みでも進めない', () => {
    for (const worked of [true, false]) expect(go(low, high, worked, false)).toEqual({ stuck: true, moved: false, warn: low });
  });
});

describe('探査・知らせ・荷', () => {
  it('探査で BC へ下る道は出ない(氷河の分岐から何度も探しても)', () => {
    const { s, t } = setup();
    for (const x of s.members) x.stats.scout = 99;
    const fork = m.points.find((p) => p.name === '氷河の分岐')!.id;
    s.roads.push({ id: 'r1', from: 'BCS', to: fork, links: [], confirmed: true });
    for (let k = 0; k < 40; k++) {
      Object.assign(t, { at: fork, on: null, path: [], order: null });
      s.asks = [];
      s.min = 1440 + 8 * 60;
      orderScout(s, t.id, fork);
      for (let i = 0; i < 20 && t.order; i++) {
        tick(s);
        s.asks = [];
      }
    }
    const found = s.roads.slice(1);
    expect(found.length).toBeGreaterThan(0);
    for (const r of found) expect(pointOf(m, r.to).alt).toBeGreaterThan(pointOf(m, r.from).alt);
  });

  it('横断の道(まだ知らない地点へ少し下る)は見つかる。知っている地点へ戻る下り・大きな下り・BC への下りは見つからない', () => {
    const m2 = m1 as unknown as TMountain;
    const id = (n: string) => m2.points.find((p) => p.name === n)!.id;
    const way = (a: string, b: string, been: string[] = []) => scoutWay(m2, id(a), id(b), RULES.traverseDrop, new Set(been.map(id)));
    expect(way('東稜の取付', '雪壁の基部')).toBe(true); // 120m 下る
    expect(way('東稜の取付', '雪壁の基部', ['雪壁の基部'])).toBe(false);
    expect(way('東稜の取付', '氷河の台地')).toBe(false); // 520m 下る
    expect(way('雪原の入口', '南西BC')).toBe(false);
    // 遊びの中でも見つかる
    const { s, t } = setup(m2, 'BCN');
    for (const x of s.members) x.stats.scout = 99;
    const from = id('東稜の取付');
    s.roads.push({ id: 'r1', from: 'BCN', to: from, links: [], confirmed: true });
    for (let k = 0; k < 40; k++) {
      Object.assign(t, { at: from, on: null, path: [], order: null });
      s.asks = [];
      s.min = 1440 + 8 * 60;
      orderScout(s, t.id, from);
      for (let i = 0; i < 20 && t.order; i++) {
        tick(s);
        s.asks = [];
      }
    }
    expect(s.roads.slice(1).map((r) => r.to)).toContain(id('雪壁の基部'));
    expect(s.roads.slice(1).map((r) => r.to)).not.toContain(id('氷河の台地'));
  });

  it('道の途中で隊員が倒れて運搬の上限を超えても、とても遅いが BC へ帰れる', () => {
    const { s, t } = setup();
    const l = linksAt(m, 'BCS')[0]!;
    s.known.push(linkId(l));
    t.goods.pack = Math.floor(teamAbility(s, t).cap / 10);
    expect(orderMove(s, t.id, otherEnd(l, 'BCS'))).toEqual({ ok: true });
    tick(s);
    expect(t.on).not.toBeNull();
    const before = teamAbility(s, t).speedLoaded;
    s.members.find((x) => t.members.includes(x.id) && x.id !== t.leader)!.inj = 3;
    expect(teamAbility(s, t).load).toBeGreaterThan(teamAbility(s, t).cap);
    expect(teamAbility(s, t).speedLoaded).toBeGreaterThan(0);
    expect(teamAbility(s, t).speedLoaded).toBeLessThan(before);
    expect(orderBC(s, t.id)).toEqual({ ok: true });
    for (let i = 0; i < 100 && t.at !== 'BCS'; i++) {
      s.asks = [];
      tick(s);
    }
    expect(t.at).toBe('BCS');
    expect(t.on).toBeNull();
  });

  it('BC に帰り着いた知らせは時計を止めない', () => {
    const { s, t } = setup();
    const l = linksAt(m, 'BCS')[0]!;
    s.known.push(linkId(l));
    t.at = otherEnd(l, 'BCS');
    expect(orderMove(s, t.id, 'BCS').ok).toBe(true);
    for (let i = 0; i < 60 && t.order; i++) tick(s);
    expect(t.at).toBe('BCS');
    expect(s.asks).toHaveLength(0);
    expect(s.log.some((x) => x.note && x.text.includes('に着いた'))).toBe(true);
  });

  it('荷が運搬の上限を超えた隊は、動かずに知らせてくる', () => {
    const { s, t } = setup();
    const l = linksAt(m, 'BCS')[0]!;
    s.known.push(linkId(l));
    expect(orderMove(s, t.id, otherEnd(l, 'BCS'))).toEqual({ ok: true });
    t.goods.pack = 100; // 命令の後で重くなる(命令の時点の過積載は、命令で断る)
    tick(s);
    expect(t.order).toBeNull();
    expect(s.asks.some((a) => a.text?.includes('荷が重すぎて'))).toBe(true);
  });

  it('キャンプに置いてあるテント・整地セットで、増設・整地ができる。置いてある分から先に使う', () => {
    const { s, t } = setup();
    const at = m.points.find((p) => p.name === '雪の台地')!.id;
    s.camps.push(at);
    s.tents[at] = 1;
    s.stock[at] = { ...s.stock.BCS!, pack: 0, oxy: 0, tent: 1, rope: 0, wall: 0, level: 1, meal: 0 };
    t.at = at;
    const run = () => {
      for (let i = 0; i < 60 && t.order; i++) {
        s.asks = [];
        tick(s);
      }
      s.asks = [];
      Object.assign(t, { order: null, bivouac: false });
    };
    expect(orderTent(s, t.id, at, 2, true)).toEqual({ ok: false, why: 'テントが足りない(隊の荷 0・キャンプ 1)' });
    t.goods.tent = 1;
    expect(orderTent(s, t.id, at, 1, true)).toEqual({ ok: true });
    run();
    expect([s.tents[at], s.stock[at]!.tent, t.goods.tent]).toEqual([2, 0, 1]);
    expect(orderTent(s, t.id, at, 1, true)).toEqual({ ok: true });
    run();
    expect([s.tents[at], s.stock[at]!.tent, t.goods.tent]).toEqual([3, 0, 0]);
    expect(orderLevel(s, t.id, at, 1)).toEqual({ ok: true });
    run();
    expect([s.stock[at]!.level, t.goods.level]).toEqual([0, 0]);
  });
});

describe('事故のあとの動き(2026-12-24 の試遊の記録から)', () => {
  const ridge = m.links.find((l) => linkTerrain(m, l, l.a) === '稜線' && pointOf(m, l.a).alt !== pointOf(m, l.b).alt)!;
  const top = pointOf(m, ridge.a).alt > pointOf(m, ridge.b).alt ? ridge.a : ridge.b;
  const foot = otherEnd(ridge, top);
  const go = (from: string, to: string) => {
    const { s, t } = setup();
    s.windDay = Array.from({ length: 150 }, () => 40);
    for (const x of s.members) x.stats.climb = 20;
    s.known.push(linkId(ridge));
    t.at = from;
    t.force = true;
    expect(orderMove(s, t.id, to).ok).toBe(true);
    let blocked = false;
    for (let i = 0; i < 20 && t.at !== to && !blocked; i++) {
      tick(s);
      blocked = s.asks.some((a) => a.text?.includes('風が強すぎて'));
      s.asks = [];
    }
    return { blocked, arrived: t.at === to };
  };
  it('若手だけの隊は、強風の稜線を登れないが、下りは通れる', () => {
    expect(go(foot, top)).toEqual({ blocked: true, arrived: false });
    expect(go(top, foot)).toEqual({ blocked: false, arrived: true });
  });
  it('迷走中の隊には、凍傷が進んでも、できない下ろし方を聞かない', () => {
    const { s, t } = setup();
    RULES.fbRate = 50;
    RULES.lostFind = 0;
    t.at = top;
    t.lost = true;
    s.month = 1;
    const kinds = new Set<string>();
    for (let i = 0; i < 30; i++) {
      s.asks = [];
      tick(s);
      for (const a of s.asks) if (a.team === t.id) kinds.add(a.kind);
    }
    expect(s.members.filter((x) => t.members.includes(x.id)).some((x) => x.fbLv >= 2)).toBe(true);
    expect(kinds.has('hurt') || kinds.has('mild')).toBe(false);
    RULES.fbRate = 0;
    RULES.lostFind = 0.1;
  });
  it('冬でも、BC のテントにいるだけなら凍傷にならない', () => {
    const { s } = setup();
    RULES.fbRate = 0.8;
    s.month = 1;
    for (let i = 0; i < 144 * 2; i++) {
      s.asks = [];
      tick(s);
    }
    RULES.fbRate = 0;
    expect(s.teams.every((t) => t.at === s.bc)).toBe(true);
    expect(s.members.every((x) => x.fb === 0 && x.fbLv === 0)).toBe(true);
  });
  it('動いていない隊の凍傷は、風を半分しか受けない分だけ遅く溜まる', () => {
    const gain = (still: number) => {
      const { s, t } = setup();
      const old = RULES.stillWind;
      Object.assign(RULES, { fbRate: 0.8, lostFind: 0, stillWind: still });
      s.windDay = Array.from({ length: 150 }, () => 30);
      s.month = 10;
      t.at = top;
      t.lost = true;
      for (let i = 0; i < 6; i++) tick(s);
      Object.assign(RULES, { fbRate: 0, lostFind: 0.1, stillWind: old });
      return s.members.find((x) => x.id === t.leader)!.fb;
    };
    expect(RULES.stillWind).toBe(0.5);
    expect(gain(0.5)).toBeGreaterThan(0);
    expect(gain(0.5)).toBeLessThan(gain(1));
  });
});
