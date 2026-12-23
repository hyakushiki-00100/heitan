// D 登山(作り直し)第1期 1c: 時刻・隊・編成・移動・体力と持久力。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, linkM, pointOf, shortest } from '../src/tozan/map';
import { STATS, autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  DARK,
  LATE_GRACE,
  RULES,
  type RunState,
  answer,
  answersFor,
  canForm,
  clock,
  retreatAt,
  day,
  isDark,
  leadCap,
  member,
  moveGoods,
  moveMember,
  newTeam,
  orderBC,
  orderHome,
  orderMove,
  orderStop,
  runUntilStop,
  setHome,
  setLeader,
  speedNow,
  startRun,
  stockKg,
  team,
  teamAbility,
  tick,
  tod,
} from '../src/tozan/run';

const m = m0 as unknown as TMountain;

function setup(month = 6, seed = 1): RunState {
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, month);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, seed);
  // 天気の影響を外す(天気は tozan-weather.test.ts で確かめる)
  s.weather = [];
  for (const x of s.members) x.acc = 99999; // 高度障害の影響を外す(tozan-altitude.test.ts で確かめる)
  RULES.illRate = 0; // 体調不良・凍傷の影響を外す(tozan-body.test.ts で確かめる)
  RULES.disasters = 0; // 災害を外す(tozan-disaster.test.ts で確かめる)
  RULES.events = 0; // イベント・雑談の無線を外す(tozan-event.test.ts で確かめる)
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  RULES.fbRate = 0;
  s.windDay = [];
  return s;
}
/** 頂上の1つ手前の地点(頂上へはアタックでだけ入れる。S164) */
const belowSummit = () => {
  const p = shortest(m, 'BCS', 'SUM')!;
  const last = p.at(-1)!;
  return last.a === 'SUM' ? last.b : last.a;
};
/** 南稜の道を BC から to まで分かっていることにする(探査は 1d) */
function knowTo(s: RunState, to: string) {
  for (const l of shortest(m, 'BCS', to)!) s.known.push(linkId(l));
}
/** 朝の連絡に「始める」と答え、ほかの連絡は強行で答えながら進める */
function play(s: RunState, ticks: number, onAsk: (k: string) => 'retreat' | 'push' | 'bivouac' | 'force' = (k) => (k === 'dusk' || k === 'late' ? 'push' : 'bivouac')) {
  let left = ticks;
  while (left > 0) {
    left -= runUntilStop(s, left);
    while (s.asks.length) {
      const a = s.asks[0]!;
      const want = a.kind === 'morning' ? 'go' : onAsk(a.kind);
      // 腹が減った・報告など、ここで扱わない連絡は最初の返事で答える
      answer(s, 0, answersFor(a.kind, a).includes(want) ? want : answersFor(a.kind, a)[0]!);
    }
    if (left > 0 && !s.asks.length && !tick(s)) break;
    else left--;
  }
}
/** 運べる上限の近くまで食料パックを積む(遅くして、日中に着かないようにする) */
function heavy(s: RunState, id: string) {
  const t = team(s, id)!;
  expect(moveGoods(s, id, 'here', 'pack', Math.floor(teamAbility(s, t).cap / 10) - 1).ok).toBe(true);
}
/** 2人ずつの小さな隊を作って返す(統率の上限に引っかからないよう) */
function smallTeam(s: RunState, n = 2) {
  const t1 = s.teams[0]!;
  const ids = t1.members.slice(0, n);
  // 隊員を移し合っても上限に当たらないよう、統率を50(5人)以上にしておく
  for (const id of ids) member(s, id).stats.lead = Math.max(member(s, id).stats.lead, 50);
  const r = newTeam(s, t1.id, ids);
  expect(r.ok).toBe(true);
  return r.team!;
}

describe('作戦の始まり', () => {
  it('S16・S17・P6 全員が1つの隊で BC から始まる。隊にはリーダーがいる。物資は BC に置いてある', () => {
    const s = setup();
    expect(s.teams).toHaveLength(1);
    const t = s.teams[0]!;
    expect(t.members).toHaveLength(8);
    expect(t.members).toContain(t.leader);
    expect(t.at).toBe('BCS');
    expect(s.stock.BCS!.pack).toBeGreaterThan(0);
    expect(stockKg(t.goods)).toBe(0);
  });

  it('S8 隊員は8つの能力を持ったまま山に入る。S12・S152 体力と持久力の2本のバーは満タンから', () => {
    const s = setup();
    for (const mb of s.members) {
      expect(STATS.every((k) => typeof mb.stats[k] === 'number')).toBe(true);
      expect(mb.life).toBe(100);
      expect(mb.stamina).toBe(100);
    }
  });

  it('S22・S23 時刻は 月日 時:分。5:00 起床で朝の連絡が来て、返事をするまで時刻は止まる', () => {
    const s = setup(6);
    expect(clock(s)).toBe('6月1日 5:00');
    expect(s.asks[0]!.kind).toBe('morning');
    expect(tick(s)).toBe(false);
    expect(answersFor('morning')).toEqual(['go', 'allwait']);
    answer(s, 0, 'go');
    expect(tick(s)).toBe(true);
    expect(clock(s)).toBe('6月1日 5:10');
    // 次の朝にまた来る。月末を越えると次の月
    s.min = 29 * 1440 + 23 * 60 + 50;
    tick(s);
    expect(clock(s)).toBe('7月1日 0:00');
    s.min = 30 * 1440 + 4 * 60 + 50;
    tick(s);
    expect(s.asks.some((a) => a.kind === 'morning')).toBe(true);
  });

  it('S23 全員待機: 朝の連絡で、すべての隊の命令を取り消す', () => {
    const s = setup();
    knowTo(s, 'JS1');
    const t = smallTeam(s);
    answer(s, 0, 'go');
    expect(orderMove(s, t.id, 'JS1').ok).toBe(true);
    s.min = 2 * 1440 + 4 * 60 + 50;
    tick(s);
    answer(s, s.asks.findIndex((a) => a.kind === 'morning'), 'allwait');
    expect(team(s, t.id)!.order).toBeNull();
  });
});

describe('編成', () => {
  it('S11・S214 統率の上限を超える隊は作れない。率いられる人数 = リーダーの統率 ÷ 10(切り捨て)', () => {
    // 手本の画面の5人で検算した値
    expect([80, 56, 58, 92, 47].map(leadCap)).toEqual([8, 5, 5, 9, 4]);
    const s = setup();
    const t1 = s.teams[0]!;
    // 統率を決めておく: 全員45(率いられるのは4人)、1人だけ65(6人)
    for (const id of t1.members) member(s, id).stats.lead = 45;
    const boss = t1.members[0]!;
    member(s, boss).stats.lead = 65;
    expect(leadCap(45)).toBe(4);
    expect(leadCap(65)).toBe(6);
    // 統率45の人だけで5人の隊は作れない。4人なら作れる
    const five = t1.members.slice(1, 6);
    expect(newTeam(s, t1.id, five).ok).toBe(false);
    const a = newTeam(s, t1.id, t1.members.slice(1, 5)).team!;
    expect(teamAbility(s, a).leadCap).toBe(4);
    // 上限(4人)に達した隊へは移せない
    expect(moveMember(s, t1.members.find((id) => id !== boss)!, a.id).ok).toBe(false);
    // 統率65の人をリーダーにした隊には6人まで入る
    const b = newTeam(s, t1.id, [boss]).team!;
    expect(team(s, b.id)!.leader).toBe(boss);
    for (const id of [...team(s, a.id)!.members]) moveMember(s, id, b.id);
    expect(team(s, b.id)!.members).toHaveLength(5);
    expect(moveMember(s, t1.members[0]!, b.id).ok).toBe(true);
    expect(team(s, b.id)!.members).toHaveLength(6);
    expect(moveMember(s, t1.members[0]!, b.id).ok).toBe(false);
    // 統率の足りない人はリーダーにできない
    expect(setLeader(s, b.id, team(s, b.id)!.members.find((id) => id !== boss)!).ok).toBe(false);
  });

  it('S11 人数が統率の上限を超えている最初の隊は、分けるまで動けない(仮)', () => {
    const s = setup();
    knowTo(s, 'JS1');
    const t1 = s.teams[0]!;
    const ab = teamAbility(s, t1);
    for (const id of t1.members) member(s, id).stats.lead = 30;
    expect(t1.members.length).toBeGreaterThan(teamAbility(s, t1).leadCap);
    expect(ab.leadCap).toBeGreaterThan(0);
    expect(orderMove(s, t1.id, 'JS1').ok).toBe(false);
  });

  it('S17 同じ地点で止まっている隊どうしだけ。移動中は編成できない。最後の1人を移すと隊はなくなり荷は移す先へ', () => {
    const s = setup();
    knowTo(s, 'JS1');
    answer(s, 0, 'go');
    const a = smallTeam(s);
    const b = smallTeam(s);
    expect(moveGoods(s, a.id, 'here', 'pack', 2).ok).toBe(true);
    expect(orderMove(s, a.id, 'JS1').ok).toBe(true);
    tick(s);
    expect(canForm(team(s, a.id)!)).toBe(false);
    expect(moveMember(s, team(s, a.id)!.members[0]!, b.id).ok).toBe(false);
    orderStop(s, a.id);
    // 道の途中で止まっても、地点が違えば編成できない
    expect(team(s, a.id)!.on).not.toBeNull();
    expect(moveMember(s, team(s, a.id)!.members[0]!, b.id).ok).toBe(false);
    orderBC(s, a.id);
    runUntilStop(s, 50);
    expect(team(s, a.id)!.at).toBe('BCS');
    const [x, y] = team(s, a.id)!.members;
    expect(moveMember(s, x!, b.id).ok).toBe(true);
    expect(moveMember(s, y!, b.id).ok).toBe(true);
    expect(team(s, a.id)).toBeUndefined();
    expect(team(s, b.id)!.goods.pack).toBe(2);
  });

  it('S17 物資を地点と隊、隊どうしで移す。足りない数は移せない', () => {
    const s = setup();
    const a = smallTeam(s);
    const b = smallTeam(s);
    const before = s.stock.BCS!.rope;
    expect(moveGoods(s, a.id, 'here', 'rope', 5).ok).toBe(true);
    expect(s.stock.BCS!.rope).toBe(before - 5);
    expect(moveGoods(s, a.id, b.id, 'rope', -3).ok).toBe(true);
    expect(team(s, b.id)!.goods.rope).toBe(3);
    expect(moveGoods(s, a.id, 'here', 'rope', -10).ok).toBe(false);
    expect(moveGoods(s, a.id, 'here', 'oxy', 1).ok).toBe(false);
  });
});

describe('隊の能力と移動', () => {
  it('S18 隊の能力: 速度・登壁(いちばん高い1人)・探査・回避・運搬(kg)・総荷重量。重いほど遅い(速度 ×(1 − 0.5 × 荷重 ÷ 上限))', () => {
    const s = setup();
    const t = smallTeam(s);
    const ab = teamAbility(s, t);
    const ms = t.members.map((id) => member(s, id));
    expect(ab.wall).toBe(Math.max(...ms.map((x) => x.stats.wall)));
    // 探査は隊員の合計(S216。手本の8人の隊で 605)
    expect(ab.scout).toBe(ms.reduce((a, x) => a + x.stats.scout, 0));
    expect(ab.dodge).toBe(Math.round(ms.reduce((a, x) => a + x.stats.dodge, 0) / ms.length));
    expect(ab.load).toBe(0);
    expect(ab.speedLoaded).toBe(ab.speed);
    // 速度は手本の画面と同じ大きさ(空荷の標準的な隊で約3000。仮の式)
    const slow = Math.min(...ms.map((x) => x.stats.climb));
    expect(ab.speed).toBe(Math.round(RULES.speedScale * (0.7 + slow / 200)));
    expect(ab.speed).toBeGreaterThan(RULES.speedWarn);
    expect(ab.speed).toBeLessThan(4500);
    moveGoods(s, t.id, 'here', 'pack', 2);
    const ab2 = teamAbility(s, t);
    expect(ab2.load).toBe(20);
    expect(ab2.speedLoaded).toBe(Math.round(ab2.speed * (1 - (0.5 * 20) / ab2.cap)));
    // 上限まで積むと半分
    const full = Math.floor(ab2.cap / 10);
    moveGoods(s, t.id, 'here', 'pack', full - 2);
    expect(teamAbility(s, t).speedLoaded).toBeLessThan(ab2.speed * 0.55);
    moveGoods(s, t.id, 'here', 'pack', -(full - 2));
    // 上限を超えると動けない
    moveGoods(s, t.id, 'here', 'pack', 20);
    knowTo(s, 'JS1');
    expect(orderMove(s, t.id, 'JS1').ok).toBe(false);
  });

  it('S19・S21 移動の命令は分かっている道だけ。着いたら止まって次の指示を待つ(自動で次の行動はしない)', () => {
    const s = setup();
    answer(s, 0, 'go');
    const t = smallTeam(s);
    expect(orderMove(s, t.id, 'JS1').ok).toBe(false);
    knowTo(s, 'JS1');
    expect(orderMove(s, t.id, 'JS1').ok).toBe(true);
    runUntilStop(s, 60);
    const tt = team(s, t.id)!;
    expect(tt.at).toBe('JS1');
    expect(tt.order).toBeNull();
    const at = s.min;
    runUntilStop(s, 6);
    expect(team(s, t.id)!.at).toBe('JS1');
    expect(s.min).toBeGreaterThan(at);
  });

  it('S19・S20 帰還は帰るキャンプへ、BC帰還は BC へ。帰還先はキャンプのある地点だけ', () => {
    const s = setup();
    answer(s, 0, 'go');
    knowTo(s, 'JS2');
    const t = smallTeam(s);
    expect(setHome(s, t.id, 'JS1').ok).toBe(false);
    s.camps.push('JS1');
    expect(setHome(s, t.id, 'JS1').ok).toBe(true);
    orderMove(s, t.id, 'JS2');
    play(s, 300);
    expect(team(s, t.id)!.at).toBe('JS2');
    orderHome(s, t.id);
    play(s, 300);
    expect(team(s, t.id)!.at).toBe('JS1');
    orderBC(s, t.id);
    play(s, 300);
    expect(team(s, t.id)!.at).toBe('BCS');
  });

  it('S19 道の途中で止まった隊は、近い方の端から向きを変えて戻れる', () => {
    const s = setup();
    answer(s, 0, 'go');
    knowTo(s, 'JS1');
    const t = smallTeam(s);
    orderMove(s, t.id, 'JS1');
    tick(s);
    tick(s);
    orderStop(s, t.id);
    const on = team(s, t.id)!.on!;
    expect(on).not.toBeNull();
    expect(orderBC(s, t.id).ok).toBe(true);
    expect(team(s, t.id)!.on!.to).toBe(on.from);
    runUntilStop(s, 30);
    expect(team(s, t.id)!.at).toBe('BCS');
  });

  it('S40 地形で速さが変わる: 同じ隊でも速さは地点の地形で違う', () => {
    const s = setup();
    answer(s, 0, 'go');
    knowTo(s, 'JS2');
    const t = smallTeam(s);
    orderMove(s, t.id, 'JS2');
    const seen = new Set<number>();
    for (let i = 0; i < 120 && team(s, t.id)!.order; i++) {
      seen.add(Math.round(speedNow(s, team(s, t.id)!)));
      tick(s);
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('S27 25m/s 以上の風で目に見えて遅くなり、強い風で持久力の減りが増える', () => {
    const calm = setup();
    const windy = setup();
    const [tc, tw] = [calm, windy].map((s) => {
      answer(s, 0, 'go');
      knowTo(s, 'JS1');
      const t = smallTeam(s);
      orderMove(s, t.id, 'JS1');
      return t;
    }) as [ReturnType<typeof smallTeam>, ReturnType<typeof smallTeam>];
    windy.windDay = [60];
    expect(speedNow(windy, tw)).toBeLessThan(speedNow(calm, tc) * 0.75);
    tick(calm);
    tick(windy);
    const sc = member(calm, tc.members[0]!).stamina;
    const sw = member(windy, tw.members[0]!).stamina;
    expect(sw).toBeLessThan(sc);
  });
});

describe('1日の流れ', () => {
  it('S24 食事は 5:00 と 18:00。携帯食料を持っていればその場で食べ、1時間止まる。BC で待つ隊はパックを開けて食べる', () => {
    const s = setup();
    const t = smallTeam(s);
    expect(moveGoods(s, t.id, 'here', 'meal', 0).ok).toBe(false);
    s.stock.BCS!.meal = 0;
    const packs = s.stock.BCS!.pack;
    answer(s, 0, 'go');
    // 18:00 まで進める
    while (tod(s.min) !== 18 * 60) if (!runUntilStop(s, 1)) answer(s, 0, 'go');
    expect(s.stock.BCS!.pack).toBeLessThan(packs);
    expect(team(s, t.id)!.eating).toBeGreaterThan(0);
    // 携帯食料を持って歩いている隊は、その場で食べて止まる
    const s2 = setup();
    answer(s2, 0, 'go');
    knowTo(s2, 'JS4');
    const w = smallTeam(s2);
    s2.stock.BCS!.meal = 10;
    moveGoods(s2, w.id, 'here', 'meal', 4);
    orderMove(s2, w.id, 'JS4');
    while (tod(s2.min) !== 18 * 60) {
      if (!runUntilStop(s2, 1)) answer(s2, 0, answersFor(s2.asks[0]!.kind).includes('push') ? 'push' : 'go');
    }
    const ww = team(s2, w.id)!;
    expect(ww.goods.meal).toBe(2);
    const where = JSON.stringify([ww.at, ww.on]);
    tick(s2);
    expect(JSON.stringify([ww.at, ww.on])).toBe(where);
  });

  it('S25・S28 引き上げの時刻は隊ごとに違う(持久で決まる。仮)', () => {
    const s = setup();
    const a = smallTeam(s);
    const b = smallTeam(s);
    for (const id of a.members) member(s, id).stats.stamina = 20;
    for (const id of b.members) member(s, id).stats.stamina = 60;
    expect(retreatAt(s, a)).toBe(12 * 60 + 40);
    expect(retreatAt(s, b)).toBe(14 * 60);
    expect(retreatAt(s, a)).toBeLessThan(retreatAt(s, b));
  });

  /** 2人の隊を作り、引き上げの時刻を 13:00 にそろえる */
  function lateTeam(s: RunState) {
    const t = smallTeam(s);
    for (const id of t.members) member(s, id).stats.stamina = 30;
    expect(retreatAt(s, t)).toBe(13 * 60);
    return t;
  }

  it('S25 引き上げの時刻より前に目的地に着いたときは、何も言わない', () => {
    const s = setup();
    answer(s, 0, 'go');
    knowTo(s, 'JS1');
    const t = lateTeam(s);
    orderMove(s, t.id, 'JS1');
    while (team(s, t.id)!.order) expect(tick(s)).toBe(true);
    expect(team(s, t.id)!.at).toBe('JS1');
    expect(tod(s.min)).toBeLessThan(13 * 60);
    expect(s.asks).toEqual([]);
  });

  it('S25 引き上げの時刻を過ぎて目的地に着くと「撤退したい」。撤退なら帰るキャンプへ、強行ならそこで止まり、その日はもう言わない', () => {
    for (const a of ['retreat', 'push'] as const) {
      const s = setup();
      answer(s, 0, 'go');
      knowTo(s, 'JS2');
      const t = lateTeam(s);
      s.min = 12 * 60 + 50;
      orderMove(s, t.id, 'JS1');
      runUntilStop(s, 60);
      expect(team(s, t.id)!.at).toBe('JS1');
      expect(tod(s.min)).toBeGreaterThanOrEqual(13 * 60);
      expect(s.asks).toEqual([{ kind: 'dusk', team: t.id }]);
      expect(answersFor('dusk')).toEqual(['retreat', 'push']);
      answer(s, 0, a);
      const tt = team(s, t.id)!;
      if (a === 'retreat') expect(tt.order!.to).toBe('BCS');
      else {
        expect(tt.order).toBeNull();
        // 強行のあとは、新しい命令にも「遅いので…」と言わない
        expect(orderMove(s, t.id, 'JS2').ok).toBe(true);
        expect(tt.order!.to).toBe('JS2');
        expect(s.asks).toEqual([]);
      }
    }
  });

  it('S25 引き上げの時刻を過ぎて、待機中の隊に新しく行かせると「今日はもう遅いので…」。強行させれば行く', () => {
    for (const a of ['retreat', 'push'] as const) {
      const s = setup();
      answer(s, 0, 'go');
      knowTo(s, 'JS1');
      const t = lateTeam(s);
      s.min = 13 * 60 + 30;
      expect(orderMove(s, t.id, 'JS1').ok).toBe(true);
      const tt = team(s, t.id)!;
      expect(tt.order).toBeNull();
      expect(s.asks).toHaveLength(1);
      expect(s.asks[0]!.kind).toBe('late');
      expect(answersFor('late')).toEqual(['retreat', 'push']);
      answer(s, 0, a);
      if (a === 'push') expect(tt.order!.to).toBe('JS1');
      else expect(tt.order).toBeNull(); // BC(帰るキャンプ)にいるので、そのまま休む
      // 帰る命令は聞き返さない
      const u = lateTeam(s);
      u.at = 'JS1';
      expect(orderBC(s, u.id).ok).toBe(true);
      expect(u.order!.to).toBe('BCS');
      expect(s.asks).toEqual([]);
    }
  });

  it(`S25 引き上げの時刻を過ぎてもまだ移動中なら、しばらく(${LATE_GRACE}分。仮)して「撤退したい」。1日1回`, () => {
    const s = setup();
    answer(s, 0, 'go');
    knowTo(s, 'SUM');
    const t = lateTeam(s);
    heavy(s, t.id);
    orderMove(s, t.id, belowSummit());
    runUntilStop(s, 200);
    expect(tod(s.min)).toBe(13 * 60 + LATE_GRACE);
    expect(s.asks).toEqual([{ kind: 'dusk', team: t.id }]);
    answer(s, 0, 'push');
    runUntilStop(s, 20);
    expect(s.asks.filter((x) => x.kind === 'dusk')).toEqual([]);
  });

  it('S26 暗くなるとビバークを報告して止まる。強行すれば夜も動くが遅い', () => {
    for (const a of ['bivouac', 'force'] as const) {
      const s = setup(11);
      answer(s, 0, 'go');
      knowTo(s, 'SUM');
      const t = smallTeam(s);
      heavy(s, t.id);
      orderMove(s, t.id, belowSummit());
      runUntilStop(s, 200);
      answer(s, 0, 'push');
      runUntilStop(s, 200);
      expect(tod(s.min)).toBe(DARK[11]);
      expect(s.asks[0]).toEqual({ kind: 'dark', team: t.id });
      answer(s, 0, a);
      const tt = team(s, t.id)!;
      const pos = JSON.stringify([tt.at, tt.on?.m]);
      const v = speedNow(s, tt);
      runUntilStop(s, 3);
      expect(isDark(s)).toBe(true);
      if (a === 'bivouac') expect(JSON.stringify([tt.at, tt.on?.m])).toBe(pos);
      else {
        expect(JSON.stringify([tt.at, tt.on?.m])).not.toBe(pos);
        // 昼の速さの半分(仮)
        expect(v).toBeLessThan(teamAbility(s, tt).speedLoaded);
      }
    }
  });

  it('S12・S152 歩くと持久力が減り、休むと戻る。持久力が0のまま歩くと体力が減る(量は仮)', () => {
    const s = setup();
    answer(s, 0, 'go');
    knowTo(s, 'JT');
    const t = smallTeam(s);
    orderMove(s, t.id, 'JT');
    const id = t.members[0]!;
    runUntilStop(s, 6);
    expect(member(s, id).stamina).toBeCloseTo(100 + RULES.staminaWalk, 5);
    member(s, id).stamina = 0;
    // 持久力が尽きると「疲れ切っている(疲労)」と知らせてくる(S153)
    expect(runUntilStop(s, 6)).toBe(1);
    expect(s.asks[0]!.text).toMatch(/疲労/);
    answer(s, 0, 'ok');
    runUntilStop(s, 5);
    expect(member(s, id).life).toBeCloseTo(100 + RULES.lifeExhausted, 5);
    orderStop(s, t.id);
    runUntilStop(s, 6);
    expect(member(s, id).stamina).toBeGreaterThan(0);
  });

  it('S29 目安: 道が分かっていれば、BC から最初のキャンプ地あたり(約1km)へ1日で行ける', () => {
    const s = setup();
    answer(s, 0, 'go');
    knowTo(s, 'JS2');
    const t = smallTeam(s);
    orderMove(s, t.id, 'JS2');
    const startDay = day(s.min);
    play(s, 400);
    expect(team(s, t.id)!.at).toBe('JS2');
    const len = shortest(m, 'BCS', 'JS2')!.reduce((a, l) => a + linkM(m, l), 0);
    expect(len).toBeGreaterThan(800);
    expect(day(s.min) - startDay).toBeLessThanOrEqual(2);
    expect(pointOf(m, 'JS2').tent).toBeGreaterThan(0);
  });
});
