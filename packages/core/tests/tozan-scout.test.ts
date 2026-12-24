// D 登山(作り直し)第1期 1d: 探査・確定・工作。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, TERRAIN, linkId, linkM, linkTerrain, linksAt, roadsFrom, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  KIT_M,
  RULES,
  type Answer,
  type Ask,
  type RunState,
  type Team,
  WALL_NEED,
  answer,
  answersFor,
  confirmRoad,
  member,
  moveGoods,
  newTeam,
  orderScout,
  orderWork,
  runUntilStop,
  scoutChance,
  scoutable,
  startRun,
  summitConfirmed,
  team,
  teamAbility,
  tick,
  workLeft,
} from '../src/tozan/run';

const m = m0 as unknown as TMountain;

function setup(seed = 1): RunState {
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, seed);
  s.windDay = Array(60).fill(0); // 天気の影響を外す(S51 の天気は別に確かめる)
  s.weather = [];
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
/** 2人の隊。能力をそろえて結果を読みやすくする */
function pair(s: RunState, stats: Partial<Record<'scout' | 'climb' | 'wall' | 'lead' | 'carry', number>> = {}, n = 2): Team {
  const t1 = s.teams[0]!;
  const r = newTeam(s, t1.id, t1.members.slice(0, n));
  expect(r.ok).toBe(true);
  for (const id of r.team!.members) Object.assign(member(s, id).stats, { scout: 60, climb: 60, wall: 60, lead: 60, carry: 60, ...stats });
  return r.team!;
}
/** 朝は「始める」、暗くなったは夜も強行、撤退したいは強行。ほかは最初の返事 */
function reply(a: Ask): Answer {
  const want: Answer = a.kind === 'morning' ? 'go' : a.kind === 'dark' ? 'force' : 'push';
  return answersFor(a.kind, a).includes(want) ? want : answersFor(a.kind, a)[0]!;
}
/** 次の連絡が来るまで進める。朝の連絡は「始める」、撤退したい・暗くなったは強行で答える。返すのは探査・報告の連絡 */
function until(s: RunState, kinds: string[], max = 2000) {
  for (let i = 0; i < max; i++) {
    runUntilStop(s, 1);
    const a = s.asks[0];
    if (!a) continue;
    if (kinds.includes(a.kind)) return a;
    answer(s, 0, reply(a));
  }
  throw new Error('連絡が来ない');
}
/** 道が見つかるまで、同じ地点で探し直す */
function findRoad(s: RunState, t: Team) {
  for (let i = 0; i < 30; i++) {
    const a = until(s, ['scout']);
    if (a.road) return a;
    answer(s, 0, 'retry');
  }
  throw new Error('見つからない');
}

describe('探査', () => {
  it('S50 探査を始める地点を選ぶ → 隊がそこへ移動 → 探査(時間がかかる)→ 報告。報告のとき隊は始めた地点に残る', () => {
    const s = setup();
    const t = pair(s);
    expect(scoutable(s, 'BCS')).toBe(true);
    expect(scoutable(s, 'JS1')).toBe(false); // まだ道を見つけていない地点からは始められない
    expect(orderScout(s, t.id, 'JS1').ok).toBe(false);
    const t0 = s.min;
    expect(orderScout(s, t.id, 'BCS').ok).toBe(true);
    const a = until(s, ['scout']);
    expect(s.min - t0).toBeGreaterThanOrEqual(RULES.scoutMin);
    expect(a.team).toBe(t.id);
    expect(team(s, t.id)!.at).toBe('BCS');
    expect(team(s, t.id)!.order).toBeNull();
  });

  it('S33 報告は1本の道(隣の1地点のことも、何地点かの道のこともある)。長さ・地形・行き着く先を言う。見つけた道は歩ける', () => {
    const s = setup();
    const t = pair(s, { scout: 100 });
    orderScout(s, t.id, 'BCS');
    const a = findRoad(s, t);
    const r = s.roads.find((x) => x.id === a.road)!;
    expect(r.from).toBe('BCS');
    expect(r.to).toBe('JS1');
    expect(r.links.length).toBe(shortest(m, 'BCS', 'JS1')!.length);
    expect(a.text).toMatch(/地点・約\d+m の道を見つけた/);
    expect(a.text).toMatch(/地形は/);
    expect(a.text).toMatch(/分かれ道/);
    expect(s.roads.filter((x) => !x.confirmed)).toHaveLength(1); // 複数の道が同時に見つかることはない
    for (const id of r.links) expect(s.known).toContain(id);
  });

  it('S34 返事は3つ。前方の探査=道の先の地点から、他のバリエーション=同じ地点で、帰還=帰るキャンプへ', () => {
    const s = setup();
    const t = pair(s, { scout: 100 });
    orderScout(s, t.id, 'BCS');
    const a = findRoad(s, t);
    expect(answersFor('scout', a)).toEqual(['ahead', 'again', 'home']);
    answer(s, 0, 'ahead');
    const o = team(s, t.id)!.order!;
    expect(o.kind).toBe('scout');
    expect(o.to).toBe('JS1');
    expect(team(s, t.id)!.path.at(-1)).toBe('JS1');
    // 見つからなかったときは3択: 帰還/別の地点を探査/もう一度(S221)
    expect(answersFor('scout', { kind: 'scout', team: t.id, road: null })).toEqual(['home', 'other', 'retry']);
  });

  it('S35 同じ地点で探し直すと、別の道が見つかる。分かれ道の道を出し尽くすと「もう見つからない」(S51)', () => {
    const s = setup();
    const t = pair(s, { scout: 100 });
    // BC から JS1 までは分かっていることにする
    orderScout(s, t.id, 'BCS');
    findRoad(s, t);
    answer(s, 0, 'ahead');
    const want = roadsFrom(m, 'JS1', new Set(s.known)).length;
    expect(want).toBeGreaterThanOrEqual(2);
    const found = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const a = until(s, ['scout']);
      if (a.road) found.add(s.roads.find((r) => r.id === a.road)!.links[0]!);
      else if (/もう新しい道は見つからない/.test(a.text!)) break;
      answer(s, 0, a.road ? 'again' : 'retry');
    }
    expect(found.size).toBe(want);
    expect(s.asks[0]!.text).toMatch(/もう新しい道は見つからない/);
    expect(team(s, t.id)!.at).toBe('JS1');
  });

  it('S51 見つからない: 探査の能力が低いほど、天気が悪いと、見つかりにくい', () => {
    const s = setup();
    const lo = pair(s, { scout: 10 });
    const hi = pair(s, { scout: 90 });
    expect(scoutChance(s, lo)).toBeLessThan(scoutChance(s, hi));
    const fine = scoutChance(s, hi);
    s.windDay = Array(60).fill(60);
    expect(scoutChance(s, hi)).toBeLessThan(fine);
    // 能力が低い隊は、何度か外す
    s.windDay = Array(60).fill(0);
    let miss = 0;
    orderScout(s, lo.id, 'BCS');
    for (let i = 0; i < 20; i++) {
      const a = until(s, ['scout']);
      if (a.road) break;
      miss++;
      answer(s, 0, 'retry');
    }
    expect(miss).toBeGreaterThan(0);
  });
});

describe('確定', () => {
  it('S52 見つけた道を確定する。頂上まで確定するとアタックが選べる(summitConfirmed)', () => {
    const s = setup();
    const t = pair(s, { scout: 100 });
    orderScout(s, t.id, 'BCS');
    const a = findRoad(s, t);
    expect(summitConfirmed(s)).toBe(false);
    expect(confirmRoad(s, a.road!).ok).toBe(true);
    expect(confirmRoad(s, a.road!).ok).toBe(false);
    expect(summitConfirmed(s)).toBe(false);
    // 南稜を頂上まで確定したことにする
    s.roads.push({ id: 'rx', from: 'JS1', to: 'SUM', links: shortest(m, 'JS1', 'SUM')!.map(linkId), confirmed: false });
    expect(summitConfirmed(s)).toBe(false);
    confirmRoad(s, 'rx');
    expect(summitConfirmed(s)).toBe(true);
  });
});

/** BC から to まで、見つけて確定したことにする */
function confirmTo(s: RunState, to: string) {
  const links = shortest(m, 'BCS', to)!.map(linkId);
  s.known.push(...links);
  s.roads.push({ id: `r${s.roads.length + 1}`, from: 'BCS', to, links, confirmed: true });
}
function carry(s: RunState, t: Team, item: 'rope' | 'wall', n: number) {
  expect(moveGoods(s, t.id, 'here', item, n).ok).toBe(true);
}

describe('工作', () => {
  it('S71 範囲ではなく始める地点を指定する。確定していない道は工作できない', () => {
    const s = setup();
    const t = pair(s);
    expect(orderWork(s, t.id, 'BCS').ok).toBe(false);
    confirmTo(s, 'JS1');
    expect(orderWork(s, t.id, 'BCS').ok).toBe(true);
    expect(team(s, t.id)!.order!.kind).toBe('work');
  });

  it('S72・S195 岩壁・氷雪壁・スラブは登壁セット、それ以外は登攀セット。1セットで50m', () => {
    for (const [k, v] of Object.entries(TERRAIN)) expect(v.kit).toBe(v.cls === '壁' ? 'wall' : 'rope');
    expect(KIT_M).toBe(50);
    const s = setup();
    const t = pair(s, { carry: 100 }, 4); // 登攀セット 6kg を 30 個持てるように
    confirmTo(s, 'JS1');
    const len = shortest(m, 'BCS', 'JS1')!.reduce((a, l) => a + linkM(m, l), 0);
    carry(s, t, 'rope', 30);
    expect(orderWork(s, t.id, 'BCS').ok).toBe(true);
    let text = '';
    let end = '';
    for (let i = 0; i < 4000 && (team(s, t.id)!.order || !text); i++) {
      runUntilStop(s, 1);
      while (s.asks.length) {
        if (s.asks[0]!.kind === 'report' && !text) {
          text = s.asks[0]!.text!;
          end = team(s, t.id)!.at;
        }
        answer(s, 0, reply(s.asks[0]!));
      }
    }
    const used = 30 - team(s, t.id)!.goods.rope;
    const need = shortest(m, 'BCS', 'JS1')!.reduce((a, l) => a + Math.ceil(linkM(m, l) / KIT_M), 0);
    expect(used).toBe(need);
    expect(used * KIT_M).toBeGreaterThanOrEqual(len);
    for (const l of shortest(m, 'BCS', 'JS1')!) expect(s.worked[linkId(l)]).toBeCloseTo(linkM(m, l));
    // 確定したルートの先端まで工作すると、知らせて自分で帰還する(S223)
    expect(end).toBe('JS1');
    expect(text).toMatch(/まだ確定していない。帰還する/);
    expect(team(s, t.id)!.at).toBe('BCS');
  });

  it('S164・S206 工作は頂上の手前で止まる(頂上へはアタックでだけ入れる)', () => {
    const s = setup();
    const t = pair(s, { carry: 100, climb: 95, wall: 95 }, 4);
    confirmTo(s, m.summit);
    // 頂上に接する区間のほかは工作済みにする
    const last = m.links.filter((l) => l.a === m.summit || l.b === m.summit).map(linkId);
    for (const l of m.links) if (!last.includes(linkId(l))) s.worked[linkId(l)] = linkM(m, l);
    expect(orderWork(s, t.id, 'JT').ok).toBe(false);
    expect(workLeft(s)).toEqual({ rope: { m: 0, kits: 0 }, wall: { m: 0, kits: 0 } });
    // 頂上直下の1つ前の区間を残すと、そこだけ工作して帰る
    const path = shortest(m, 'JT', m.summit)!;
    const prev = path[path.length - 2]!;
    delete s.worked[linkId(prev)];
    carry(s, t, 'rope', 20);
    expect(orderWork(s, t.id, 'JT').ok).toBe(true);
    const seen = new Set<string>();
    const texts: string[] = [];
    for (let i = 0; i < 4000 && team(s, t.id)?.order; i++) {
      while (s.asks.length) {
        texts.push(s.asks[0]!.text ?? '');
        answer(s, 0, reply(s.asks[0]!));
      }
      runUntilStop(s, 1);
      seen.add(team(s, t.id)!.at);
      if (texts.some((x) => /頂上の手前まで工作した/.test(x))) break;
    }
    expect(texts.join()).toMatch(/頂上の手前まで工作した。この先はアタックで登る/);
    expect(seen.has(m.summit)).toBe(false);
    for (const id of last) expect(s.worked[id] ?? 0).toBe(0);
  });

  it('S74 持っている道具を使い切ると止まって指示を待つ', () => {
    const s = setup();
    const t = pair(s);
    confirmTo(s, 'JS1');
    carry(s, t, 'rope', 2);
    orderWork(s, t.id, 'BCS');
    const a = until(s, ['report']);
    expect(a.text).toMatch(/登攀セットを使い切った/);
    expect(team(s, t.id)!.order).toBeNull();
    expect(team(s, t.id)!.goods.rope).toBe(0);
    // 1セットで50m。ただし短いつながりの余りは次のつながりに回らない(仮)
    const [l1, l2] = shortest(m, 'BCS', 'JS1')!;
    const k1 = Math.ceil(linkM(m, l1!) / KIT_M);
    const want = k1 >= 2 ? Math.min(linkM(m, l1!), 2 * KIT_M) : linkM(m, l1!) + Math.min(linkM(m, l2!), (2 - k1) * KIT_M);
    const done = Object.values(s.worked).reduce((x, y) => x + y, 0);
    expect(done).toBeCloseTo(want);
  });

  it('S55 工作の済んだ道は速く歩ける', () => {
    const s = setup();
    const t = pair(s);
    confirmTo(s, 'JS1');
    const first = shortest(m, 'BCS', 'JS1')![0]!;
    s.teams = s.teams.filter((x) => x.id === t.id || x.members.length);
    t.path = [first.b === 'BCS' ? first.a : first.b];
    t.order = { kind: 'move', to: t.path[0]!, label: '移動' };
    tick(s);
    const v0 = t.on!.m;
    t.on = null;
    t.at = 'BCS';
    s.worked[linkId(first)] = linkM(m, first);
    tick(s);
    expect(t.on!.m).toBeGreaterThan(v0);
  });
});

describe('壁', () => {
  it('S49・S184 隊の登壁はいちばん高い1人で決まる。足りないと「どうしても進めません」と止まる', () => {
    const s = setup();
    const t = pair(s, { wall: 10 });
    member(s, t.members[1]!).stats.wall = 80;
    expect(teamAbility(s, t).wall).toBe(80);
    member(s, t.members[1]!).stats.wall = 10;
    // 壁のあるつながりを探す
    const wl = m.links.find((l) => WALL_NEED[linkTerrain(m, l, l.a)] !== undefined)!;
    s.known.push(linkId(wl));
    t.at = wl.a;
    t.path = [wl.b];
    t.order = { kind: 'move', to: wl.b, label: '移動' };
    const a = until(s, ['report'], 5);
    expect(a.text).toMatch(/どうしても進めません/);
    expect(t.order).toBeNull();
    expect(linksAt(m, wl.a).length).toBeGreaterThan(0);
  });
});
