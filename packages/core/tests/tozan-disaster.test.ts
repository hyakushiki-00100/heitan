// D 登山(作り直し)第2期 2c: 災害(雪崩・落石・滑落・テント破損・強風)・負傷・迷走。番号は docs/d-checklist.md。
// 起きる見込みは仮なので、見込みを大きくして「起きたときに何が起きるか」と「何で起きやすさが変わるか」を確かめる
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, pointOf } from '../src/tozan/map';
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
  noStock,
  orderBC,
  orderMove,
  startRun,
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
const day = (k: WeatherKind) => ({ kind: k, wind: 0, pressure: 0, cloud: 0 });

describe('負傷(S142〜S146)', () => {
  it('S234・S10 中度の負傷者は運べる量が減り、重度の負傷者は運ばれる重さになる', () => {
    const s = setup();
    const t = crew(s, 3);
    const cap = teamAbility(s, t).cap;
    const load = teamAbility(s, t).load;
    member(s, t.members[0]!).inj = 2;
    expect(teamAbility(s, t).cap).toBeLessThan(cap);
    member(s, t.members[1]!).inj = 3;
    expect(teamAbility(s, t).load).toBe(load + RULES.carriedKg);
  });
  it('S143・S235 軽度: 能力は下がらず、上へも行ける。札は「負傷 軽度」', () => {
    const s = setup();
    const mb = s.members[0]!;
    const w = eff(mb, 'wall');
    mb.inj = 1;
    expect(eff(mb, 'wall')).toBe(w);
    expect(cannotClimb(mb)).toBe(false);
    expect(ailments(mb)).toContainEqual({ name: '負傷 軽度', lv: 1 });
  });
  it('S144・S10 中度: 能力が下がり、上へは動けない(下りる命令は受ける)', () => {
    const s = setup();
    const t = crew(s, 1);
    t.at = 'G2.1';
    const mb = member(s, t.members[0]!);
    const c = eff(mb, 'climb');
    mb.inj = 2;
    expect(eff(mb, 'climb')).toBe(Math.round(c * RULES.impaired));
    expect(orderMove(s, t.id, 'G2.3').ok).toBe(false);
    expect(orderBC(s, t.id).ok).toBe(true);
  });
  it('S145 重度: 意識がなく運ばれる。BC の外では体力が減っていく', () => {
    const s = setup();
    const t = crew(s, 2);
    t.at = 'JS1';
    const mb = member(s, t.members[0]!);
    mb.inj = 3;
    expect(isDown(mb)).toBe(true);
    expect(ailments(mb)).toContainEqual({ name: '負傷 重度', lv: 3 });
    const before = mb.life;
    for (let i = 0; i < 6; i++) tick(s);
    expect(mb.life).toBeLessThan(before);
  });
  it('S143 軽度は BC で休むと治る。中度は BC で休むと軽度に戻る', () => {
    const s = setup();
    const [a, b] = s.members;
    a!.inj = 1;
    b!.inj = 2;
    for (let i = 0; i < (RULES.injHealBC * 60) / 10 + 1; i++) {
      while (s.asks.length) answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
      tick(s);
    }
    expect(a!.inj).toBe(0);
    expect(b!.inj).toBe(2);
    for (let i = 0; i < ((RULES.injMidBC - RULES.injHealBC) * 60) / 10 + 1; i++) {
      while (s.asks.length) answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
      tick(s);
    }
    expect(b!.inj).toBe(1);
  });
});

describe('雪崩(S115・S120・S121・S124・S149)', () => {
  it('S120・S79・S84 キャンプで起きるとテントがすべて壊れ、中の物資も失い、ただの地点に戻る', () => {
    const s = setup();
    camp(s, AV, 2);
    const t = crew(s);
    t.home = AV;
    RULES.avRate = 1e6;
    tick(s);
    expect(s.tents[AV]).toBe(0);
    expect(s.stock[AV]).toBeUndefined();
    expect(s.camps).not.toContain(AV);
    expect(t.home).toBe(s.bc);
    expect(texts(s)).toMatch(/すべて、雪崩で壊れた/);
  });
  it('S120・S147 巻き込まれた隊(回避0)は負傷し、迷走すると一歩も動けない。無線は通じる', () => {
    const s = setup();
    const t = crew(s, 3, 0);
    t.at = AV;
    Object.assign(RULES, { avRate: 1e6, avLost: 1 });
    tick(s);
    RULES.avRate = 0;
    expect(texts(s)).toMatch(/雪崩に巻き込まれた/);
    expect(teamMembers(s, t).some((x) => x.inj > 0)).toBe(true);
    expect(t.lost).toBe(true);
    expect(orderMove(s, t.id, 'JS2').ok).toBe(false);
    while (s.asks.length) answer(s, 0, answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
    const at = t.at;
    for (let i = 0; i < 12; i++) tick(s);
    expect(t.at).toBe(at);
  });
  it('S149・S124 回避の平均が高い隊はやり過ごしやすい', () => {
    const count = (dodge: number) => {
      let hit = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const s = setup(seed);
        const t = crew(s, 3, dodge);
        t.at = AV;
        RULES.avRate = 1e6;
        tick(s);
        if (teamMembers(s, t).some((x) => x.inj > 0) || t.lost) hit++;
      }
      return hit;
    };
    expect(count(100)).toBeLessThan(count(0));
  });
  it('S121 危ない地点に隊が多いほど・回避の低い隊ほど起きやすい。好設営地点(S119)では起きない', () => {
    const rate = (teams: number, dodge: number, at = AV) => {
      let n = 0;
      for (let seed = 1; seed <= 80; seed++) {
        const s = setup(seed);
        for (let i = 0; i < teams; i++) crew(s, 2, dodge).at = at;
        RULES.avRate = 0.6;
        tick(s);
        if (s.asks.some((a) => /雪崩/.test(a.text ?? ''))) n++;
      }
      return n;
    };
    expect(rate(3, 50)).toBeGreaterThan(rate(1, 50));
    expect(rate(1, 0)).toBeGreaterThan(rate(1, 100));
    expect(rate(3, 0, GOOD)).toBe(0);
  });
});

describe('安全度と行動(S46)', () => {
  it('危ない地点に長くいるほど、雪崩に遭いやすい', () => {
    const hit = (ticks: number) => {
      let n = 0;
      for (let seed = 1; seed <= 60; seed++) {
        const s = setup(seed);
        crew(s, 2, 50).at = AV;
        RULES.avRate = 0.3;
        for (let i = 0; i < ticks && !s.asks.length; i++) tick(s);
        if (s.asks.some((a) => /雪崩/.test(a.text ?? ''))) n++;
      }
      return n;
    };
    expect(hit(12)).toBeGreaterThan(hit(1));
  });
});

describe('落石(S122)', () => {
  it('当たった隊員(回避0)は負傷する。迷走にはならない。キャンプのテントは1張だけ壊れる', () => {
    const s = setup();
    camp(s, ROCK, 2);
    const t = crew(s, 3, 0);
    t.at = ROCK;
    RULES.rockRate = 1e6;
    tick(s);
    expect(s.tents[ROCK]).toBe(1);
    expect(s.camps).toContain(ROCK);
    expect(teamMembers(s, t).filter((x) => x.inj > 0)).toHaveLength(1);
    expect(t.lost).toBe(false);
    expect(texts(s)).toMatch(/落石が.*を襲った/);
  });
  it('S117 好設営地点のキャンプはテントが壊れない', () => {
    const s = setup();
    camp(s, GOOD, 2);
    Object.assign(RULES, { avRate: 1e6, rockRate: 1e6, snowTent: 1e6 });
    s.weather = [day('大雪')];
    for (let i = 0; i < 6; i++) tick(s);
    expect(s.tents[GOOD]).toBe(2);
  });
});

describe('テント破損: 降雪(S118)', () => {
  it('雪の日、雪崩安全度が 100 でないキャンプのテントが1張ずつ潰れる。強風では壊れない', () => {
    const s = setup();
    camp(s, ROCK, 2);
    RULES.snowTent = 1e6;
    s.weather = [day('風')];
    s.windDay = [40];
    tick(s);
    expect(s.tents[ROCK]).toBe(2);
    s.weather = [day('雪')];
    tick(s);
    expect(s.tents[ROCK]).toBe(1);
    expect(texts(s)).toMatch(/雪の重みで壊れた/);
  });
});

describe('滑落(S116・S195・S190)', () => {
  it('1人が落ちると、ザイルでつながった隊員も続けて落ちる。落ちた隊は迷走することがある', () => {
    const s = setup();
    const t = crew(s, 3, 0);
    onRidge(s, t);
    Object.assign(RULES, { slipRate: 1e6, slipChain: 1, slipLost: 1 });
    tick(s);
    expect(texts(s)).toMatch(/3人が滑落した/);
    expect(t.lost).toBe(true);
    expect(t.order).toBeNull();
  });
  it('S195・S212 工作の済んだ道では起きにくい。強風で起きやすい(S103・S123)', () => {
    const count = (worked: boolean, wind: number) => {
      let n = 0;
      for (let seed = 1; seed <= 80; seed++) {
        const s = setup(seed);
        const t = crew(s, 3, 50);
        onRidge(s, t);
        s.windDay = [wind];
        s.weather = [day('晴')];
        if (worked) s.worked[linkId(m.links.find((l) => [l.a, l.b].includes(RIDGE[0]) && [l.a, l.b].includes(RIDGE[1]))!)] = 9999;
        RULES.slipRate = 0.5;
        tick(s);
        if (s.asks.some((a) => /滑落/.test(a.text ?? ''))) n++;
      }
      return n;
    };
    expect(count(true, 0)).toBeLessThan(count(false, 0));
    expect(count(false, 30)).toBeGreaterThan(count(false, 0));
  });
  it('止まっている隊・地点にいる隊は滑落しない', () => {
    const s = setup();
    const t = crew(s);
    t.at = RIDGE[0];
    RULES.slipRate = 1e6;
    for (let i = 0; i < 6; i++) tick(s);
    expect(texts(s)).not.toMatch(/滑落/);
  });
});

describe('迷走(S147・S148)', () => {
  it('夜・悪天候に工作していない道を歩くと迷いやすい。工作した道では迷いにくい', () => {
    const count = (worked: boolean, kind: WeatherKind) => {
      let n = 0;
      for (let seed = 1; seed <= 80; seed++) {
        const s = setup(seed);
        const t = crew(s, 3, 50);
        onRidge(s, t);
        s.weather = [day(kind)];
        if (worked) s.worked[linkId(m.links.find((l) => [l.a, l.b].includes(RIDGE[0]) && [l.a, l.b].includes(RIDGE[1]))!)] = 9999;
        RULES.disasters = 3; // 吹雪の 0.5/時 を見やすくする
        tick(s);
        if (t.lost) n++;
      }
      return n;
    };
    expect(count(false, '吹雪')).toBeGreaterThan(count(false, '晴'));
    expect(count(true, '吹雪')).toBeLessThan(count(false, '吹雪'));
    expect(count(false, '快晴')).toBe(0);
  });
  it('自力でルートに戻ることがあり、戻ると知らせてきて、また命令を受ける', () => {
    const s = setup();
    const t = crew(s);
    t.at = 'JS1';
    t.lost = true;
    RULES.lostFind = 1e6;
    tick(s);
    expect(t.lost).toBe(false);
    expect(texts(s)).toMatch(/ルートに戻れた/);
    answer(s, 0, 'ok');
    expect(orderMove(s, t.id, 'JS2').ok).toBe(true);
  });
});

describe('事故の無線(S232・S160)', () => {
  it('中度以上の負傷: 命令をやめて待ち、下ろし方を3択で聞く(BC へ/その場/近い下のキャンプへ)', () => {
    // 被害が重くなるまで試す
    for (let seed = 1; seed < 40; seed++) {
      const x = setup(seed);
      const u = crew(x, 3, 0);
      onRidge(x, u);
      Object.assign(RULES, { slipRate: 1e6, slipChain: 1, slipLost: 0 });
      tick(x);
      if (teamMembers(x, u).some((y) => y.inj >= 2)) {
        expect(u.order).toBeNull();
        const a = x.asks.find((q) => q.kind === 'hurt')!;
        expect(a.text).toMatch(/指示があるまで待機/);
        expect(answersFor('hurt')).toEqual(['tobc', 'stay', 'down']);
        return;
      }
    }
    throw new Error('中度以上の負傷が起きなかった');
  });
  it('軽い負傷だけなら、命令は続けたまま、続けるか中断かを聞く', () => {
    for (let seed = 1; seed < 60; seed++) {
      const x = setup(seed);
      const u = crew(x, 1, 100);
      onRidge(x, u);
      Object.assign(RULES, { slipRate: 1e6, slipChain: 0, slipLost: 0 });
      tick(x);
      const ms = teamMembers(x, u);
      if (ms.every((y) => y.inj <= 1) && ms.some((y) => y.inj === 1)) {
        expect(u.order).not.toBeNull();
        expect(x.asks[0]!.kind).toBe('mild');
        return;
      }
    }
    throw new Error('軽い負傷だけの事故が起きなかった');
  });
  it('誰も傷を負わなければ「大事には至らなかった」と知らせ、そのまま続ける', () => {
    for (let seed = 1; seed < 60; seed++) {
      const x = setup(seed);
      const u = crew(x, 1, 100);
      onRidge(x, u);
      Object.assign(RULES, { slipRate: 1e6, slipChain: 0, slipLost: 0 });
      tick(x);
      if (teamMembers(x, u).every((y) => y.inj === 0)) {
        expect(texts(x)).toMatch(/大事には至らなかった/);
        expect(u.order).not.toBeNull();
        return;
      }
    }
    throw new Error('被害なしの事故が起きなかった');
  });
});

describe('強風(S123)', () => {
  it('若手だけの隊は、強風の日に稜線を進めない。登攀の高い隊員がいれば進める', () => {
    const s = setup();
    const t = crew(s, 2);
    for (const x of teamMembers(s, t)) x.stats.climb = 20;
    t.at = RIDGE[0];
    s.windDay = [40];
    s.weather = [day('風')];
    expect(orderMove(s, t.id, RIDGE[1]).ok).toBe(true);
    for (let i = 0; i < 3; i++) {
      while (s.asks.length) answer(s, 0, s.asks[0]!.kind === 'wind' ? 'push' : answersFor(s.asks[0]!.kind, s.asks[0])[0]!);
      tick(s);
    }
    expect(texts(s) + s.log.map((l) => l.text).join('/')).toMatch(/風が強すぎて/);
    expect(t.order).toBeNull();
    const s2 = setup();
    const t2 = crew(s2, 2);
    member(s2, t2.members[0]!).stats.climb = 20;
    t2.at = RIDGE[0];
    s2.windDay = [40];
    s2.weather = [day('風')];
    expect(orderMove(s2, t2.id, RIDGE[1]).ok).toBe(true);
    for (let i = 0; i < 3; i++) {
      while (s2.asks.length) answer(s2, 0, s2.asks[0]!.kind === 'wind' ? 'push' : answersFor(s2.asks[0]!.kind, s2.asks[0])[0]!);
      tick(s2);
    }
    expect(t2.on ?? t2.at).not.toBe(RIDGE[0]);
  });
  it('地点の確認: 使う地点の安全度が想定どおり', () => {
    expect(pointOf(m, AV).av).toBeLessThan(50);
    expect(pointOf(m, ROCK).rock).toBeLessThan(50);
    expect([pointOf(m, GOOD).av, pointOf(m, GOOD).rock]).toEqual([100, 100]);
    expect([pointOf(m, RIDGE[0]).av, pointOf(m, RIDGE[1]).rock]).toEqual([100, 100]);
  });
});
