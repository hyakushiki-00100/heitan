// D 登山(作り直し)第2期 2b: 凍傷・体調不良・疲労・衰弱・昏睡・気絶・空腹。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, pointOf, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  RULES,
  type RunState,
  type Team,
  ailments,
  answer,
  answersFor,
  cannotClimb,
  eff,
  isDown,
  member,
  newTeam,
  orderBC,
  orderMove,
  orderStop,
  speedNow,
  startRun,
  teamAbility,
  teamMembers,
  tick,
  tod,
  useOxygen,
} from '../src/tozan/run';

const m = m0 as unknown as TMountain;
const KEEP = { ...RULES };
/** BC から頂上までの地点(BC を含む) */
const up = (() => {
  const out = ['BCS'];
  for (const l of shortest(m, 'BCS', 'SUM')!) out.push(l.a === out.at(-1) ? l.b : l.a);
  return out;
})();
/** 7000m 前後の地点 */
const high = up.reduce((a, b) => (Math.abs(pointOf(m, b).alt - 7000) < Math.abs(pointOf(m, a).alt - 7000) ? b : a));

function setup(month = 6, seed = 1): RunState {
  Object.assign(RULES, KEEP);
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, month);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, seed);
  s.weather = [];
  s.windDay = [];
  for (const x of s.members) x.acc = 99999; // 高度障害の影響を外す
  RULES.illRate = 0; // 体調不良はその項目のテストでだけ入れる
  RULES.disasters = 0; // 災害は tozan-disaster.test.ts で確かめる
  RULES.events = 0; // イベント・雑談の無線を外す(tozan-event.test.ts で確かめる)
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  answer(s, 0, 'go');
  s.known.push(...shortest(m, 'BCS', 'SUM')!.map(linkId));
  return s;
}
function crew(s: RunState, n = 2): Team {
  const t1 = s.teams[0]!;
  const ids = t1.members.slice(0, n);
  for (const id of ids) Object.assign(member(s, id).stats, { lead: 60, carry: 80, climb: 80, stamina: 50, wall: 99 });
  return newTeam(s, t1.id, ids).team!;
}
/** 連絡には先頭の返事で答えながら、条件まで進める */
function until(s: RunState, done: () => boolean, max = 3000, seen: string[] = []): string[] {
  for (let i = 0; i < max && !done(); i++) {
    if (s.asks.length) {
      seen.push(s.asks[0]!.text ?? s.asks[0]!.kind);
      answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
    } else if (!tick(s)) break;
  }
  return seen;
}
const toTime = (s: RunState, hhmm: number) => until(s, () => tod(s.min) === hhmm);

describe('凍傷', () => {
  it('S114・S127・S236 7000m 付近の夜のビバークは、ひと晩で重度まで進むことがある(段階は1つずつ)', () => {
    const s = setup();
    const t = crew(s);
    t.at = high;
    toTime(s, 20 * 60);
    expect(teamMembers(s, t).every((x) => x.fbLv === 0)).toBe(true);
    const seen = until(s, () => tod(s.min) === 5 * 60);
    expect(teamMembers(s, t).some((x) => x.fbLv >= 2)).toBe(true);
    expect(seen.some((x) => /しもやけ/.test(x))).toBe(true);
  });

  it('S114 BC やテントの中(6500m より下)では溜まらない。同じ高さでもテントの中は外より遅い', () => {
    const s = setup();
    toTime(s, 4 * 60);
    expect(s.members.every((x) => x.fb === 0)).toBe(true);
    const a = setup();
    const ta = crew(a);
    ta.at = high;
    const b = setup();
    const tb = crew(b);
    tb.at = high;
    b.camps.push(high);
    b.tents[high] = 2;
    toTime(a, 23 * 60);
    toTime(b, 23 * 60);
    expect(member(b, tb.members[0]!).fb).toBeLessThan(member(a, ta.members[0]!).fb);
  });

  it('S236 テントの中では溜まっても段階は進まず、出発した直後に進む', () => {
    const s = setup();
    const t = crew(s);
    t.at = high;
    s.camps.push(high);
    s.tents[high] = 2;
    const mb = member(s, t.members[0]!);
    mb.fb = RULES.fbLevels[0]! + 5;
    tick(s);
    expect(mb.fbLv).toBe(0);
    expect(orderMove(s, t.id, up[up.indexOf(high) - 1]!).ok).toBe(true);
    until(s, () => mb.fbLv > 0, 3);
    expect(mb.fbLv).toBe(1);
  });

  it('S128 軽度: 能力は下がらず、続けるか中断かを選べる', () => {
    const s = setup();
    const mb = s.members[0]!;
    const before = eff(mb, 'wall');
    mb.fbLv = 1;
    expect(eff(mb, 'wall')).toBe(before);
    expect(answersFor('mild')).toEqual(['amsgo', 'amsrest']);
  });

  it('S129・S141 中度: 能力が下がる(登壁も)。上へは動けない', () => {
    const s = setup();
    const t = crew(s, 1);
    const mb = member(s, t.members[0]!);
    t.at = up[3]!;
    const wall = teamAbility(s, t).wall;
    mb.fbLv = 2;
    expect(teamAbility(s, t).wall).toBe(Math.round(wall * RULES.impaired));
    expect(cannotClimb(mb)).toBe(true);
    expect(orderMove(s, t.id, up[5]!).ok).toBe(false);
    expect(orderBC(s, t.id).ok).toBe(true);
  });

  it('S130 重度: 意識がなく、運ばれる', () => {
    const s = setup();
    const mb = s.members[0]!;
    mb.fbLv = 3;
    expect(isDown(mb)).toBe(true);
    expect(ailments(mb).map((x) => x.name)).toContain('凍傷 重度');
  });

  it('S112 酸素を吸っていると進みが遅い', () => {
    const a = setup();
    const ta = crew(a);
    ta.at = high;
    const b = setup();
    const tb = crew(b);
    tb.at = high;
    tb.goods.oxy = 10;
    useOxygen(b, tb.id, 10);
    toTime(a, 22 * 60);
    toTime(b, 22 * 60);
    expect(member(b, tb.members[0]!).fb).toBeLessThan(member(a, ta.members[0]!).fb);
  });

  it('S126 暖かいテントで休むと治り、BC は早い', () => {
    const s = setup();
    const mb = s.members[0]!;
    mb.fb = RULES.fbLevels[1]! + 1;
    mb.fbLv = 2;
    let hours = 0;
    until(s, () => {
      hours += 1 / 6;
      return mb.fbLv === 0;
    });
    expect(Math.round(hours)).toBeLessThanOrEqual(Math.ceil((RULES.fbLevels[1]! + 1) / RULES.fbHealBC) + 1);
  });

  it('S114 冬は夏より進みが速い', () => {
    const fbAt = (month: number) => {
      const s = setup(month);
      const t = crew(s);
      t.at = up[Math.floor(up.length / 2)]!;
      toTime(s, 22 * 60);
      return member(s, t.members[0]!).fb;
    };
    expect(fbAt(1)).toBeGreaterThan(fbAt(6));
  });
});

describe('体調不良', () => {
  it('S139 突然起きる(BC でも)。動いていれば止まって下ろし方を聞く。上へは行けず、かなり遅い', () => {
    const s = setup();
    const t = crew(s);
    expect(orderMove(s, t.id, up[3]!).ok).toBe(true);
    RULES.illRate = 1e6;
    tick(s);
    RULES.illRate = 0;
    const mb = member(s, t.members[0]!);
    expect(mb.ill).toBe(true);
    const a = s.asks.find((x) => x.kind === 'hurt' && x.member === mb.id)!;
    expect(a.text).toMatch(/体調を崩した/);
    expect(t.order).toBeNull();
    s.asks = [];
    expect(orderMove(s, t.id, up[4]!).ok).toBe(false);
    expect(orderBC(s, t.id).ok).toBe(true);
    for (const x of teamMembers(s, t)) x.ill = false;
    const v = speedNow(s, t);
    mb.ill = true;
    expect(speedNow(s, t)).toBeCloseTo(v * RULES.illSlow);
  });

  it('S139 体力が落ちていると起きやすい。休むと治る', () => {
    let weak = 0;
    let fit = 0;
    for (let seed = 1; seed <= 10; seed++) {
      for (const life of [30, 100]) {
        const s = setup(6, seed);
        RULES.illRate = 0.02;
        for (const x of s.members) x.life = life;
        for (let i = 0; i < 6 * 24; i++) {
          s.asks = [];
          tick(s);
          for (const x of s.members) x.life = life;
        }
        const n = s.members.filter((x) => x.ill || x.illRest > 0).length;
        if (life === 30) weak += n;
        else fit += n;
      }
    }
    expect(weak).toBeGreaterThan(fit);
    const s = setup();
    const mb = s.members[0]!;
    mb.ill = true;
    let hours = 0;
    until(s, () => {
      hours += 1 / 6;
      return !mb.ill;
    });
    expect(Math.round(hours)).toBe(RULES.illHealBC);
  });
});

describe('疲労・衰弱・昏睡', () => {
  it('S153 持久力が尽きると疲労。知らせてくる', () => {
    const s = setup();
    const t = crew(s);
    expect(orderMove(s, t.id, up[3]!).ok).toBe(true);
    const mb = member(s, t.members[0]!);
    mb.stamina = 0;
    tick(s);
    expect(s.asks.some((x) => /疲れ切っている/.test(x.text ?? ''))).toBe(true);
    expect(ailments(mb).map((x) => x.name)).toContain('疲労');
  });

  it('S154 体力が減ると衰弱、さらに減ると昏睡(意識がなく運ばれる)', () => {
    const s = setup();
    const t = crew(s);
    expect(orderMove(s, t.id, up[3]!).ok).toBe(true);
    const mb = member(s, t.members[0]!);
    mb.life = RULES.weak - 1;
    tick(s);
    expect(s.asks.some((x) => /衰弱/.test(x.text ?? ''))).toBe(true);
    s.asks = [];
    mb.life = RULES.coma - 1;
    mb.stamina = 0;
    tick(s);
    expect(isDown(mb)).toBe(true);
    expect(s.asks.some((x) => x.kind === 'hurt' && /昏睡/.test(x.text ?? ''))).toBe(true);
    expect(t.order).toBeNull();
  });

  it('S152 高いキャンプでは、休んでいても体力がわずかに減る', () => {
    const s = setup();
    const t = crew(s);
    t.at = high;
    s.camps.push(high);
    s.tents[high] = 2;
    const mb = member(s, t.members[0]!);
    mb.life = 80;
    toTime(s, 12 * 60);
    expect(mb.life).toBeLessThan(80);
    const lowLife = s.members.find((x) => !t.members.includes(x.id))!;
    lowLife.life = 80;
    toTime(s, 18 * 60);
    expect(lowLife.life).toBeGreaterThan(80);
  });
});

describe('気絶・空腹', () => {
  it('S150・S151 極度の睡眠不足で気を失い、しばらくすると気がつく。気絶中は運ばれる', () => {
    const s = setup();
    const t = crew(s);
    const mb = member(s, t.members[0]!);
    mb.sleep = 0;
    tick(s);
    expect(mb.faint).toBeGreaterThan(0);
    expect(isDown(mb)).toBe(true);
    expect(s.asks.some((x) => /気を失った/.test(x.text ?? ''))).toBe(true);
    s.asks = [];
    until(s, () => mb.faint === 0, 100);
    expect(isDown(mb)).toBe(false);
  });

  it('S151 全員が意識を失っていると食べない', () => {
    const s = setup();
    const t = crew(s, 2);
    t.goods.meal = 5;
    for (const x of teamMembers(s, t)) {
      x.faint = 9999;
      x.full = 50;
    }
    toTime(s, 18 * 60 + 10);
    expect(t.goods.meal).toBe(5);
  });

  it('S140 空腹は満腹度で表す(15未満で空腹、10未満で体力が減る)', () => {
    const s = setup();
    const mb = s.members[0]!;
    mb.full = 12;
    expect(ailments(mb)).toContainEqual({ name: '空腹', lv: 1 });
    mb.full = 5;
    expect(ailments(mb)).toContainEqual({ name: '空腹', lv: 2 });
    orderStop(s, s.teams[0]!.id);
  });
});
