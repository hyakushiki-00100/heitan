// D 登山(作り直し)第2期 2a: 高度順応・高度障害・睡眠・酸素。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, pointOf, shortest } from '../src/tozan/map';
import { ITEM, autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  RULES,
  type RunState,
  type Team,
  WAKE,
  answer,
  answersFor,
  isDown,
  member,
  newTeam,
  orderBC,
  orderDown,
  orderMove,
  oxyBottles,
  speedNow,
  startRun,
  stopOxygen,
  teamAbility,
  teamMembers,
  tick,
  tod,
  useOxygen,
} from '../src/tozan/run';

const m = m0 as unknown as TMountain;
const alt = (id: string) => pointOf(m, id).alt;
/** BC から頂上までの地点(BC を含む) */
const up = (() => {
  const out = ['BCS'];
  for (const l of shortest(m, 'BCS', 'SUM')!) out.push(l.a === out.at(-1) ? l.b : l.a);
  return out;
})();

function setup(seed = 1): RunState {
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, seed);
  s.weather = [];
  s.windDay = [];
  RULES.illRate = 0; // 体調不良・凍傷の影響を外す(tozan-body.test.ts で確かめる)
  RULES.disasters = 0; // 災害を外す(tozan-disaster.test.ts で確かめる)
  RULES.events = 0; // イベント・雑談の無線を外す(tozan-event.test.ts で確かめる)
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  RULES.fbRate = 0;
  answer(s, 0, 'go');
  s.known.push(...shortest(m, 'BCS', 'SUM')!.map(linkId));
  return s;
}
function crew(s: RunState, n = 2): Team {
  const t1 = s.teams[0]!;
  const ids = t1.members.slice(0, n);
  for (const id of ids) Object.assign(member(s, id).stats, { lead: 60, carry: 80, climb: 80, stamina: 80, wall: 99 });
  const r = newTeam(s, t1.id, ids);
  return r.team!;
}
/** 次の連絡か、n 刻みまで進める */
function step(s: RunState, n: number): number {
  let i = 0;
  while (i < n && !s.asks.length && tick(s)) i++;
  return i;
}
/** 連絡には ok/先頭で答えながら n 刻み進める */
function pass(s: RunState, n: number, ans: (k: string) => string | undefined = () => undefined) {
  for (let i = 0; i < n; ) {
    if (s.asks.length) {
      const a = s.asks[0]!;
      answer(s, 0, (ans(a.kind) ?? answersFor(a.kind, a)[0]!) as never);
    } else if (tick(s)) i++;
    else break;
  }
}
const toTime = (s: RunState, hhmm: number) => {
  while (tod(s.min) !== hhmm) {
    if (s.asks.length) answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
    else tick(s);
  }
};

describe('高度順応', () => {
  it('S110・S231 眠っている間に、登った高さまで順応が上がる。キャンプの高さに届くと隊員ごとに知らせてくる', () => {
    const s = setup();
    s.camps.push('JS1');
    s.tents.JS1 = 2;
    const mb = s.members[0]!;
    mb.high = alt('JS1');
    expect(mb.acc).toBe(alt('BCS'));
    toTime(s, 20 * 60); // 夜(BC で眠る)
    const seen: string[] = [];
    for (let i = 0; i < 80; i++) {
      if (s.asks.length) {
        seen.push(s.asks[0]!.text ?? '');
        answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
      } else tick(s);
    }
    expect(mb.acc).toBe(alt('JS1'));
    expect(seen.filter((x) => x.includes(`${mb.name}: 氷河の分岐の高さまで体が慣れた`))).toHaveLength(1);
  });

  it('S110 起きている間は上がらず、登った高さより上には上がらない', () => {
    const s = setup();
    const mb = s.members[0]!;
    mb.high = alt('BCS') + 100;
    toTime(s, 12 * 60);
    expect(mb.acc).toBe(alt('BCS'));
    toTime(s, 4 * 60);
    expect(mb.acc).toBe(alt('BCS') + 100);
  });

  it('S136 酸素を吸っている間は順応しない', () => {
    const s = setup();
    const t = s.teams[0]!;
    t.goods.oxy = 50;
    for (const x of s.members) x.high = alt('JS1');
    expect(useOxygen(s, t.id, 50).ok).toBe(true);
    toTime(s, 20 * 60);
    const before = s.members.map((x) => x.acc);
    step(s, 6);
    expect(s.members.map((x) => x.acc)).toEqual(before);
  });
});

describe('高度障害', () => {
  /** 高い地点に置いた隊で、刻みを進めて高度障害が出た隊員の数 */
  function sickAt(seed: number, point: string, oxy: boolean, hours: number): number {
    const s = setup(seed);
    const t = s.teams[0]!;
    t.at = point;
    if (oxy) {
      t.goods.oxy = 99;
      useOxygen(s, t.id, 99);
    }
    toTime(s, 6 * 60);
    pass(s, hours * 6, (k) => (k === 'ams' ? 'amsgo' : k === 'hurt' ? 'stay' : undefined));
    return s.members.filter((x) => x.ams > 0).length;
  }

  it('S131・S132 順応高度より高い所にいると出る。高いほど出やすい。BC では出ない', () => {
    const top = up.at(-2)!;
    const mid = up[Math.floor(up.length / 2)]!;
    let hi = 0;
    let lo = 0;
    let bc = 0;
    for (let seed = 1; seed <= 6; seed++) {
      hi += sickAt(seed, top, false, 10);
      lo += sickAt(seed, mid, false, 10);
      bc += sickAt(seed, 'BCS', false, 10);
    }
    expect(bc).toBe(0);
    expect(hi).toBeGreaterThan(lo);
    expect(lo).toBeGreaterThan(0);
  });

  it('S112 酸素を吸っていると出にくい', () => {
    const top = up.at(-2)!;
    let off = 0;
    let on = 0;
    for (let seed = 1; seed <= 6; seed++) {
      off += sickAt(seed, top, false, 6);
      on += sickAt(seed, top, true, 6);
    }
    expect(on).toBeLessThan(off);
  });

  it('S132・S232 軽度: 3択(無理せず帰還/止まって休む/続ける)。行動は止まらない', () => {
    const s = setup();
    const t = crew(s);
    t.at = up[3]!;
    expect(orderMove(s, t.id, up[6]!).ok).toBe(true);
    const mb = member(s, t.members[0]!);
    mb.acc = 0;
    const keep = RULES.amsRate;
    RULES.amsRate = 1e6; // 次の刻みで確実にかかる
    tick(s);
    RULES.amsRate = keep;
    expect(mb.ams).toBe(1);
    const a = s.asks.find((x) => x.kind === 'ams' && x.member === mb.id)!;
    expect(a.text).toMatch(/軽い高度障害/);
    expect(answersFor('ams')).toEqual(['amshome', 'amsrest', 'amsgo']);
    expect(t.order).not.toBeNull();
    answer(s, s.asks.indexOf(a), 'amsrest');
    expect(t.order).toBeNull();
  });

  it('S133・S141・S144 中度: 命令が止まり、BC帰還/その場で停止/下のキャンプへ を聞く。上へは動けない。動きが鈍い', () => {
    const s = setup();
    const t = crew(s);
    t.at = up[4]!;
    s.camps.push(up[2]!);
    s.tents[up[2]!] = 1;
    const mb = member(s, t.members[0]!);
    mb.ams = 1;
    mb.acc = 0;
    expect(orderMove(s, t.id, up[2]!).ok).toBe(true);
    const fast = speedNow(s, t);
    const keep = RULES.amsRate;
    RULES.amsRate = 1e6; // 次の刻みで確実に進める
    tick(s);
    RULES.amsRate = keep;
    expect(mb.ams).toBe(2);
    const a = s.asks.find((x) => x.kind === 'hurt')!;
    expect(a.text).toMatch(/上へは登れない/);
    expect(answersFor('hurt')).toEqual(['tobc', 'stay', 'down']);
    expect(t.order).toBeNull();
    s.asks = [];
    expect(orderMove(s, t.id, up[6]!).ok).toBe(false);
    expect(orderDown(s, t.id).ok).toBe(true);
    expect(t.order?.to).toBe(up[2]);
    mb.ams = 0;
    const ok = speedNow(s, t);
    mb.ams = 2;
    expect(speedNow(s, t)).toBeCloseTo(ok * RULES.amsSlow);
    expect(fast).toBeGreaterThan(0);
  });

  it('S134・S130 重度: 意識を失い、運ばれる(運べる量が減り、重さが増え、遅い)。1人だと動けない', () => {
    const s = setup();
    const t = crew(s, 3);
    const mb = member(s, t.members[0]!);
    const before = teamAbility(s, t);
    mb.ams = 3;
    expect(isDown(mb)).toBe(true);
    const after = teamAbility(s, t);
    expect(after.cap).toBeLessThan(before.cap);
    expect(after.load).toBe(before.load + RULES.carriedKg);
    t.at = up[3]!;
    expect(orderBC(s, t.id).ok).toBe(true);
    t.order = null;
    t.path = [];
    for (const x of teamMembers(s, t)) x.ams = 3;
    t.order = null;
    expect(orderBC(s, t.id).ok).toBe(false);
  });

  it('S126・S131・S231 順応高度より低い所で休むと治り、BC は早い。治ると知らせてくる', () => {
    const s = setup();
    const t = s.teams[0]!;
    const mb = s.members[0]!;
    mb.ams = 2;
    const texts: string[] = [];
    let hours = 0;
    while (mb.ams > 0 && hours < 48) {
      if (s.asks.length) {
        texts.push(s.asks[0]!.text ?? '');
        answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
      } else {
        tick(s);
        hours += 1 / 6;
      }
    }
    texts.push(...s.asks.map((a) => a.text ?? ''));
    expect(Math.round(hours)).toBe(2 * RULES.amsHealBC);
    expect(texts.some((x) => /みな回復した/.test(x))).toBe(true);
    expect(t.at).toBe('BCS');
  });
});

describe('睡眠', () => {
  it('S138 夜通し動くと睡眠不足になり、次の朝は昼まで眠ったまま動けない', () => {
    const s = setup();
    const t = crew(s);
    toTime(s, WAKE - 10);
    for (const x of teamMembers(s, t)) x.sleep = 20; // 夜通し動いたことにする
    expect(orderMove(s, t.id, up[2]!).ok).toBe(true);
    tick(s); // 5:00 朝
    expect(s.asks[0]!.kind).toBe('morning');
    answer(s, 0, 'go');
    expect(tod(t.sleepUntil)).toBe(12 * 60);
    const at = t.at;
    toTime(s, 11 * 60 + 50);
    expect(t.at).toBe(at);
    expect(t.on).toBeNull();
    toTime(s, 13 * 60);
    expect(t.on !== null || t.at !== at).toBe(true);
  });

  it('S138 起きていると減り、眠ると戻る。中度の高度障害があると眠れない', () => {
    const s = setup();
    const [a, b] = s.members;
    a!.sleep = 50;
    b!.sleep = 50;
    b!.ams = 2;
    b!.acc = 0; // 治らないようにする
    toTime(s, 21 * 60);
    toTime(s, 4 * 60);
    expect(a!.sleep).toBe(99);
    expect(b!.sleep).toBeLessThan(50);
  });
});

describe('酸素', () => {
  it('S112・S113 1本で1人12時間。6人の隊が3本使うと6時間で切れる。予備があれば続けるか聞く', () => {
    const s = setup();
    const t = crew(s, 6);
    t.goods.oxy = 4;
    expect(useOxygen(s, t.id, 3).ok).toBe(true);
    expect(oxyBottles(t)).toBe(3);
    expect(teamAbility(s, t).load).toBe(4 * ITEM.oxy.kg);
    expect(step(s, 100)).toBe(36);
    expect(s.asks[0]!.kind).toBe('oxy');
    expect(answersFor('oxy')).toEqual(['oxymore', 'oxysave']);
    answer(s, 0, 'oxymore');
    expect(oxyBottles(t)).toBe(1);
    expect(t.goods.oxy).toBe(0);
  });

  it('S113 使用中止で未使用に戻せる(吸いかけの1本は戻らない。仮)', () => {
    const s = setup();
    const t = crew(s, 2);
    t.goods.oxy = 3;
    expect(useOxygen(s, t.id, 3).ok).toBe(true);
    step(s, 6); // 2人で1時間
    expect(stopOxygen(s, t.id).ok).toBe(true);
    expect(t.goods.oxy).toBe(2);
    expect(t.oxyLeft).toBe(0);
  });
});
