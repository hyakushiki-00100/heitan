// D 登山(作り直し)第1期 1e: キャンプ・整地・運搬・食事・満腹度・士気。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, pointOf, shortest } from '../src/tozan/map';
import { ITEM, MEALS_PER_PACK, TENT_PEOPLE, autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  type Answer,
  type Ask,
  MEALS,
  RULES,
  type RunState,
  type Team,
  WAKE,
  answer,
  answersFor,
  beds,
  cannotClose,
  levelMax,
  member,
  moveGoods,
  newTeam,
  orderCamp,
  orderCarry,
  orderLevel,
  orderMove,
  orderTent,
  runUntilStop,
  startRun,
  team,
  teamAbility,
  teamMembers,
  tentCap,
  tick,
  tod,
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
  s.weather = []; // 天気の影響を外す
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
function crew(s: RunState, n = 3, carry = 80): Team {
  const t1 = s.teams[0]!;
  const r = newTeam(s, t1.id, t1.members.slice(0, n));
  expect(r.ok).toBe(true);
  for (const id of r.team!.members) Object.assign(member(s, id).stats, { lead: 60, carry, climb: 60, stamina: 60 });
  return r.team!;
}
/** BC から to までの道を分かっていることにする */
function knowTo(s: RunState, to: string) {
  s.known.push(...shortest(m, 'BCS', to)!.map(linkId));
}
function reply(a: Ask): Answer {
  const want: Answer = a.kind === 'morning' ? 'go' : a.kind === 'dark' ? 'force' : 'push';
  return answersFor(a.kind, a).includes(want) ? want : answersFor(a.kind, a)[0]!;
}
/** t の命令が終わるまで進める。連絡には reply で答える。ほかに答え方を変えたい連絡は on で */
function finish(s: RunState, t: Team, on: (a: Ask) => Answer | null = () => null, max = 5000) {
  // 命令を出した時点で「今日はもう遅いので…」が来ていることがあるので、連絡を先に片付ける
  for (let i = 0; i < max; i++) {
    while (s.asks.length) answer(s, 0, on(s.asks[0]!) ?? reply(s.asks[0]!));
    if (!t.order) break;
    runUntilStop(s, 1);
  }
  expect(t.order).toBeNull();
}
function load(s: RunState, t: Team, item: keyof typeof ITEM | 'meal', n: number) {
  expect(moveGoods(s, t.id, 'here', item, n).ok).toBe(true);
}

describe('キャンプ', () => {
  it('S75 テント1張に3人。S77・S81 地点ごとに張れる数の上限がある。BC には最初から人数分のテントが張ってあり、買ったテントとは別', () => {
    const s = setup();
    expect(TENT_PEOPLE).toBe(3);
    expect(tentCap(s, 'JS1')).toBe(pointOf(m, 'JS1').tent);
    expect(s.tents.BCS).toBe(Math.ceil(s.members.length / 3));
    expect(beds(s, 'BCS')).toBeGreaterThanOrEqual(s.members.length);
    const p = createPlan(1, m);
    chooseBC(p, 'BCS');
    chooseMonth(p, 6);
    joinAll(p);
    autoBuy(p);
    expect(s.stock.BCS!.tent).toBe(p.buy.tent); // 買ったテントは物資として BC にある
    s.tents.JS1 = 2;
    expect(beds(s, 'JS1')).toBe(6);
  });

  it('S76・S80・S246 キャンプ設営: 張る数を決めてテントを持って行き、1張1時間で作る。工作していない地点にも作れる。張れる数の上限は最初から見え、超える数は命令の時に断る', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS1');
    expect(orderCamp(s, t.id, 'JS1').ok).toBe(false); // テントを持っていない
    const cap = tentCap(s, 'JS1');
    load(s, t, 'tent', cap + 2);
    expect(orderCamp(s, t.id, 'JS1', cap + 1).ok).toBe(false); // 上限を超える数は断る
    expect(orderCamp(s, t.id, 'JS1', cap).ok).toBe(true);
    let started = -1;
    let text = '';
    let arrived = '';
    let done: Ask | undefined;
    for (let i = 0; i < 3000 && !done; i++) {
      runUntilStop(s, 1);
      while (s.asks.length) {
        const a = s.asks[0]!;
        if (a.kind === 'report') arrived = a.text!;
        if (a.kind === 'campdone') {
          done = a;
          text = a.text!;
          break;
        }
        answer(s, 0, reply(a));
      }
      if (started < 0 && t.at === 'JS1' && !t.on) started = s.min;
    }
    // 着いたときに無線で知らせてくる(S220)
    expect(arrived).toMatch(/これから設営する/);
    expect(s.camps).toContain('JS1');
    expect(s.tents.JS1).toBe(cap);
    expect(t.goods.tent).toBe(2); // 張らなかった分は持ったまま
    expect(text).toMatch(/キャンプの設営を終えた/);
    expect(s.min - started).toBeGreaterThanOrEqual(RULES.campMin * cap - 10);
  });

  it('S80・S246 テントを張れない地点(設置0/最大0)には、命令の時に断る', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS1');
    load(s, t, 'tent', 1);
    expect(tentCap(s, 'S1.1')).toBe(0);
    const r = orderCamp(s, t.id, 'S1.1');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.why).toMatch(/テントを張れない/);
    expect(s.camps).not.toContain('S1.1');
  });

  it('S77・S83・S246 テント増設は上限まで(上限は最初から見える)。撤去すると隊が持つ。BC のテントも撤去できる', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS1');
    load(s, t, 'tent', 6);
    orderCamp(s, t.id, 'JS1', 1);
    finish(s, t);
    const cap = tentCap(s, 'JS1');
    // 1張張ってあるので、張れるのはあと cap - 1 張。超える数は命令の時に断る(S246)
    expect(orderTent(s, t.id, 'JS1', cap, true).ok).toBe(false);
    expect(orderTent(s, t.id, 'JS1', cap - 1, true).ok).toBe(true);
    finish(s, t);
    expect(s.tents.JS1).toBe(cap);
    expect(orderTent(s, t.id, 'JS1', 1, true).ok).toBe(false);
    expect(orderTent(s, t.id, 'JS1', cap, false).ok).toBe(true);
    finish(s, t);
    expect(s.tents.JS1).toBe(0);
    expect(t.goods.tent).toBe(6);
    // BC のテント
    const u = crew(s, 1);
    const bc = s.tents.BCS!;
    expect(orderTent(s, u.id, 'BCS', 1, false).ok).toBe(true);
    finish(s, u);
    expect(s.tents.BCS).toBe(bc - 1);
    expect(u.goods.tent).toBe(1);
    expect(s.camps).toContain('BCS');
  });

  it('S213 撤去は BC から遠いキャンプから順に。全部撤去するとただの地点に戻り、物資は置けない(U 2026-12-17)', () => {
    const s = setup();
    const t = crew(s);
    knowTo(s, 'JS2');
    for (const c of ['JS1', 'JS2']) {
      s.camps.push(c);
      s.tents[c] = 1;
    }
    // C2 が残っている間は C1 の最後のテントを撤去できない
    expect(orderTent(s, t.id, 'JS1', 1, false).ok).toBe(false);
    s.tents.JS1 = 2;
    expect(orderTent(s, t.id, 'JS1', 1, false).ok).toBe(true); // 1張減らすだけならできる(仮)
    finish(s, t);
    expect(s.tents.JS1).toBe(1);
    // 物資が置いてあると撤去できない(仮)
    s.stock.JS2 = { pack: 1, oxy: 0, tent: 0, rope: 0, wall: 0, level: 0, meal: 0 };
    expect(orderTent(s, t.id, 'JS2', 1, false).ok).toBe(false);
    s.stock.JS2.pack = 0;
    expect(orderTent(s, t.id, 'JS2', 1, false).ok).toBe(true);
    finish(s, t);
    expect(s.camps).not.toContain('JS2');
    expect(moveGoods(s, t.id, 'here', 'tent', -1).ok).toBe(false); // ただの地点には置けない
    // BC には遠い方からの決まりはない(キャンプが残っていても撤去・撤収できる。残したものはゴミ。U 2026-12-17)
    expect(cannotClose(s, 'BCS')).toBeNull();
    // C2 がなくなったので C1 を撤去できる
    expect(orderTent(s, t.id, 'JS1', 1, false).ok).toBe(true);
    finish(s, t);
    expect(s.camps).toEqual(['BCS']);
  });

  it('S78・S82 整地: 整地セットを何個使うか決める。増え方は運。上限で「これ以上の整地は不可能」と止まる。整地できない地点はやってみて分かる', () => {
    const s = setup();
    expect(levelMax(s, 'BCS')).toBe(0);
    expect(levelMax(s, 'S1.1')).toBe(0); // 最初の広さ0・整地の印なし
    const t = crew(s);
    knowTo(s, 'JS1');
    load(s, t, 'level', 2);
    expect(orderLevel(s, t.id, 'S1.1', 1).ok).toBe(true);
    let text = '';
    finish(s, t, (a) => {
      if (a.kind === 'report') text = a.text!;
      return null;
    });
    expect(text).toMatch(/整地できない/);
    expect(t.goods.level).toBe(2); // 使わない
    expect(orderLevel(s, t.id, 'S1.1', 1).ok).toBe(false);
    expect(orderLevel(s, t.id, 'JS1', 3).ok).toBe(false); // 持っている数より多い
    const before = tentCap(s, 'JS1');
    expect(orderLevel(s, t.id, 'JS1', 2).ok).toBe(true);
    finish(s, t);
    expect(t.goods.level).toBe(0);
    const gain = tentCap(s, 'JS1') - before;
    expect(gain).toBeGreaterThanOrEqual(0);
    expect(gain).toBeLessThanOrEqual(Math.min(levelMax(s, 'JS1'), 2 * Math.max(...RULES.levelGain)));
    // 上限まで整地すると止まって知らせる
    s.leveled.JS1 = levelMax(s, 'JS1') - 1;
    s.stock.JS1 = { ...(s.stock.JS1 ?? { pack: 0, oxy: 0, tent: 0, rope: 0, wall: 0, level: 0, meal: 0 }), level: 20 };
    load(s, t, 'level', 10);
    s.rngState = 7;
    orderLevel(s, t.id, 'JS1', 10);
    text = '';
    finish(s, t, (a) => {
      if (a.kind === 'report') text = a.text!;
      return null;
    });
    expect(s.leveled.JS1).toBe(levelMax(s, 'JS1'));
    expect(text).toMatch(/これ以上の整地は不可能/);
    expect(orderLevel(s, t.id, 'JS1', 1).ok).toBe(false);
  });

  it('S75 夜はテントに入れた隊だけよく眠れる(入れない隊はビバーク並み。仮)', () => {
    const run = (tents: number) => {
      const s = setup();
      const t = crew(s, 3);
      t.at = 'JS1';
      s.camps.push('JS1');
      s.tents.JS1 = tents;
      for (const mb of teamMembers(s, t)) mb.stamina = 10;
      s.min = Math.floor(s.min / 1440) * 1440 + 21 * 60;
      for (let i = 0; i < 6; i++) tick(s);
      return member(s, t.members[0]!).stamina;
    };
    expect(run(1)).toBeGreaterThan(run(0));
  });
});

describe('運搬', () => {
  it('S88 どこから・どこへ・何をいくつ。積む地点で積み、行き先で止まって待つ(置くのは着いてから)', () => {
    const s = setup();
    const t = crew(s, 3, 100);
    knowTo(s, 'JS1');
    expect(orderCarry(s, t.id, 'BCS', 'JS1', 'pack', 3).ok).toBe(true);
    finish(s, t);
    expect(t.at).toBe('JS1');
    // キャンプでない地点には置けない
    expect(moveGoods(s, t.id, 'here', 'pack', -1).ok).toBe(false);
    s.camps.push('JS1');
    s.tents.JS1 = 1;
    expect(t.goods.pack).toBe(3);
    expect(s.stock.JS1?.pack ?? 0).toBe(0);
    // 置く数は編成で
    expect(moveGoods(s, t.id, 'here', 'pack', -2).ok).toBe(true);
    expect(s.stock.JS1!.pack).toBe(2);
  });

  it('S89 携帯食料は運搬では運べない(型で食料パックなどの物資だけ)。S97 荷が重いと遅い。S98 上限を超えると積めない', () => {
    const s = setup();
    const t = crew(s, 3, 20);
    knowTo(s, 'JS1');
    const ab0 = teamAbility(s, t);
    const room = Math.floor(ab0.cap / ITEM.pack.kg);
    // 携帯食料は運搬の品目にない(型でも弾く。画面などから来ても断る)
    expect(orderCarry(s, t.id, 'BCS', 'JS1', 'meal' as never, 1).ok).toBe(false);
    expect(orderCarry(s, t.id, 'BCS', 'JS1', 'pack', room + 5).ok).toBe(true);
    let text = '';
    for (let i = 0; i < 3 && !text; i++) {
      runUntilStop(s, 1);
      if (s.asks[0]?.kind === 'report') text = s.asks[0].text!;
    }
    expect(text).toMatch(/しか積めなかった/);
    expect(t.goods.pack).toBe(room);
    const ab = teamAbility(s, t);
    expect(ab.speedLoaded).toBeLessThan(ab0.speedLoaded);
    expect(ab.speedLoaded).toBeCloseTo(ab0.speed * (1 - (0.5 * ab.load) / ab.cap), -1);
  });
});

describe('食事', () => {
  /** 次の食事の時刻の直前まで進める */
  function toMeal(s: RunState) {
    while (!MEALS.includes(tod(s.min + 10))) {
      runUntilStop(s, 1);
      while (s.asks.length) answer(s, 0, reply(s.asks[0]!));
    }
  }

  it('S85・S95 食料パック1つは10食・10kg', () => {
    expect(MEALS_PER_PACK).toBe(10);
    expect(ITEM.pack.kg).toBe(10);
  });

  it('S90 携帯食料を1つでも持っている隊は、食事の時間にその場で食べ始める(止まる)。S92 持たない隊は食べずに動き続ける', () => {
    const s = setup();
    const a = crew(s, 2);
    const b = crew(s, 2);
    knowTo(s, 'JS2');
    s.stock.BCS!.meal = 5;
    load(s, a, 'meal', 2);
    toMeal(s);
    orderMove(s, a.id, 'JS2');
    orderMove(s, b.id, 'JS2');
    while (s.asks.length) answer(s, 0, reply(s.asks[0]!)); // 「今日はもう遅いので…」には強行
    for (const mb of [...teamMembers(s, a), ...teamMembers(s, b)]) mb.full = 50;
    tick(s);
    expect(a.eating).toBeGreaterThan(0);
    expect(a.goods.meal).toBe(0);
    expect(teamMembers(s, a).every((mb) => mb.full > 50)).toBe(true);
    expect(b.eating).toBe(0);
    const pos = b.on?.m ?? 0;
    const posA = a.on ? { ...a.on } : null;
    tick(s);
    expect(b.on?.m ?? 0).not.toBe(pos); // b は動いている
    expect(a.on?.m).toBe(posA?.m); // a は食事中で止まっている
  });

  it('S93・S91 キャンプで待機中の隊は、置いてある携帯食料を先に食べ、足りなければパックを開けて食べる(残りはそこに)', () => {
    const s = setup();
    const t = crew(s, 3);
    s.stock.BCS!.meal = 1;
    const packs = s.stock.BCS!.pack;
    toMeal(s);
    tick(s);
    expect(t.eating).toBeGreaterThan(0);
    // 3人 + 残りの隊(5人)= 8人分: 携帯食料1 + パック1つ(10食)で 11 → 残り3
    expect(s.stock.BCS!.pack).toBe(packs - 1);
    expect(s.stock.BCS!.meal).toBe(1 + MEALS_PER_PACK - 8);
  });

  it('S91・S219・S87 食事の時刻に携帯食料が足りず食料パックを持っていると「パックを開けてよいか」と聞いてくる。開ければ止まって食べ、残りは携帯食料として持つ。我慢させれば食べずに続ける', () => {
    const s = setup();
    const t = crew(s, 3, 100);
    knowTo(s, 'JS2');
    load(s, t, 'pack', 1);
    // 夕方の食事の少し前に出す(手本は 18:00 に聞いてくる)
    s.min = Math.floor(s.min / 1440) * 1440 + 17 * 60;
    t.pushedDay = Math.floor(s.min / 1440) + 1;
    orderMove(s, t.id, 'JS2');
    let ask: Ask | undefined;
    for (let i = 0; i < 200 && !ask; i++) {
      runUntilStop(s, 1);
      const a = s.asks[0];
      if (a?.kind === 'hungry') ask = a;
      else if (a) answer(s, 0, reply(a));
    }
    expect(MEALS).toContain(tod(s.min));
    expect(ask!.text).toMatch(/食料パックを開けてよいか/);
    expect(answersFor('hungry', ask)).toEqual(['eatpack', 'endure']);
    answer(s, s.asks.indexOf(ask!), 'eatpack');
    expect(t.goods.pack).toBe(0);
    expect(t.goods.meal).toBe(MEALS_PER_PACK - 3);
    expect(t.eating).toBeGreaterThan(0);
    expect(t.order).not.toBeNull(); // 食べ終われば続ける
  });

  it('S92 携帯食料もパックも持たない隊は、食事の時刻に聞いてこず、食べずに動き続ける', () => {
    const s = setup();
    const t = crew(s, 3, 100);
    knowTo(s, 'JS2');
    s.min = Math.floor(s.min / 1440) * 1440 + 17 * 60;
    t.pushedDay = Math.floor(s.min / 1440) + 1;
    orderMove(s, t.id, 'JS2');
    let saw = false;
    for (let i = 0; i < 12; i++) {
      runUntilStop(s, 1);
      while (s.asks.length) {
        if (s.asks[0]!.kind === 'hungry') saw = true;
        answer(s, 0, reply(s.asks[0]!));
      }
    }
    expect(saw).toBe(false);
    expect(t.eating).toBe(0);
  });

  it('満腹度: 0〜99。じっとしていると 99→0 が約4日と3時間。10を切ると体力が減る', () => {
    const s = setup();
    expect(RULES.fullMax).toBe(99);
    expect(RULES.fullMax / RULES.fullRest).toBeCloseTo(4 * 24 + 3, 0);
    const t = crew(s, 1);
    t.at = 'JS1'; // 食べ物のない所で待機
    const mb = member(s, t.members[0]!);
    mb.full = RULES.starve - 1;
    mb.life = 80;
    mb.stamina = 100;
    s.min = Math.floor(s.min / 1440) * 1440 + 9 * 60;
    for (let i = 0; i < 6; i++) tick(s);
    expect(mb.life).toBeLessThan(80);
  });
});

describe('士気', () => {
  it('S159 空腹のまま動かすとやる気が下がり、0 になると命令をやめて帰還先へ引き上げる(形は仮)', () => {
    const s = setup();
    const t = crew(s, 2);
    knowTo(s, 'JS4');
    orderMove(s, t.id, 'JS4');
    for (const mb of teamMembers(s, t)) {
      mb.full = 5;
      mb.morale = 5;
    }
    let text = '';
    for (let i = 0; i < 500 && !text; i++) {
      runUntilStop(s, 1);
      while (s.asks.length) {
        const a = s.asks[0]!;
        if (a.kind === 'report') text = a.text!;
        answer(s, 0, a.kind === 'hungry' ? 'endure' : reply(a));
      }
    }
    expect(text).toMatch(/もう動けない/);
    expect(t.order?.label).toBe('帰還');
    expect(teamMembers(s, t).some((mb) => mb.morale === 0)).toBe(true);
    // 食べると戻る
    expect(RULES.moraleMeal).toBeGreaterThan(0);
    expect(WAKE).toBe(300);
  });
});
