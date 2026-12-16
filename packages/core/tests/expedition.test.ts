import { describe, expect, it } from 'vitest';
import { playX } from './bot/expedition-bot';
import {
  confirmEdge,
  createExpedition,
  edgeHours,
  finishX,
  newTeam,
  moveMember,
  setLeader,
  leadCap,
  orderMove,
  orderScout,
  answerDusk,
  budgetX,
  darkAt,
  edgeKitNeed,
  edgeRouteM,
  answerFood,
  orderCarry,
  teamSpeed,
  teamWall,
  answerScout,
  orderStrike,
  planCostX,
  orderWork,
  sponsorCutX,
  startExpedition,
  suggestBuyX,
  tickX,
  transfer,
  teamCap,
  xLedgerGap,
} from '../src/expedition';

const SEEDS = Array.from({ length: 20 }, (_, i) => i + 1);

describe('D 登山 v3a', () => {
  it('重いほど遅く、上限を超えると動けない', () => {
    const s = createExpedition(1);
    startExpedition(s, suggestBuyX(s));
    const t = s.teams[0]!;
    const e = s.mountain.edges[0]!;
    const light = edgeHours(s, t, e, 'BC');
    transfer(s, t.id, 'pack', 15);
    const heavy = edgeHours(s, t, e, 'BC');
    expect(heavy).toBeGreaterThan(light);
  });

  it('探査: 隊は始めた地点に残って1本ずつ報告。同じ地点で探し直せて、出し尽くすと見つからない', () => {
    const s = createExpedition(2);
    startExpedition(s, suggestBuyX(s));
    // 次の報告まで進める(夜は探査しない)
    const report = () => {
      for (let i = 0; i < 144 * 5 && !(s.scoutAsks ?? []).some((x) => x.team === 't1'); i++) tickX(s);
      return (s.scoutAsks ?? []).find((x) => x.team === 't1')!;
    };
    expect(orderScout(s, 't1', 'BC').ok).toBe(true);
    const found = new Set<string>();
    let r = report();
    for (let k = 0; k < 40 && found.size < 2; k++) {
      expect(s.teams[0]!.at).toBe('BC'); // 始めた地点に残る
      if (r.found) {
        expect(s.edges[r.found]!.know).toBe('scouted');
        found.add(r.found);
      }
      if (found.size < 2) {
        expect(answerScout(s, 't1', 'again').ok).toBe(true);
        r = report();
      }
    }
    // BC から出る道は2本(n1・東の氷河)。両方見つかったら、もう見つからない
    expect([...found].sort()).toEqual(['BC-e1', 'BC-n1']);
    expect(answerScout(s, 't1', 'again').ok).toBe(true);
    expect(report().found).toBeNull();
    // 東の氷河は行き止まり: 行って探査しても、先のルートは見つからない
    expect(orderScout(s, 't1', 'e1').ok).toBe(true);
    const r2 = report();
    expect(s.teams[0]!.at).toBe('e1');
    expect(r2.found).toBeNull();
    // 「前方の探査を続けよ」は見つけたルートがあるときだけ
    expect(answerScout(s, 't1', 'ahead').ok).toBe(false);
    expect(answerScout(s, 't1', 'home').ok).toBe(true);
  });

  it('工作は確定したルートだけ、道具を使う', () => {
    const s = createExpedition(3);
    startExpedition(s, suggestBuyX(s));
    expect(orderWork(s, 't1', 'n1').ok).toBe(false);
    s.edges['BC-n1']!.know = 'confirmed';
    expect(orderWork(s, 't1', 'n1').ok).toBe(false); // 道具なし
    transfer(s, 't1', 'rope', edgeKitNeed(s, s.mountain.edges[0]!));
    expect(orderWork(s, 't1', 'n1').ok).toBe(true);
    for (let i = 0; i < 144 * 4 && s.teams[0]!.order; i++) tickX(s);
    expect(s.edges['BC-n1']!.prog).toBe(1);
    expect(s.edges['BC-n1']!.kits).toBeGreaterThan(0);
  });

  it('BC にいない隊がいると撤収できない', () => {
    const s = createExpedition(4);
    startExpedition(s, suggestBuyX(s));
    newTeam(s, 't1', [s.members[7]!.id]);
    s.edges['BC-n1']!.know = 'scouted';
    while (s.min % 1440 !== 7 * 60) tickX(s);
    orderMove(s, 't2', 'n1');
    for (let i = 0; i < 20; i++) tickX(s);
    expect(finishX(s).ok).toBe(false);
  });

  it('ゴミはお金を取らず、来年の協賛金を減らす(頭打ちあり)', () => {
    const s = createExpedition(4);
    startExpedition(s, suggestBuyX(s));
    const money = s.money;
    s.nodes.n1!.stock.pack = 4; // 40kg を山に置いたことにする(帳簿は見ない)
    expect(finishX(s).ok).toBe(true);
    const r = s.result!;
    expect(s.money).toBe(money);
    expect(r.garbageKg).toBe(40);
    expect(r.sponsorCut).toBe(40 * s.rules.sponsorCutPerKg);
    expect(r.sponsorNext).toBe(s.rules.sponsor - r.sponsorCut);
    expect(sponsorCutX(s, 100000)).toBe(s.rules.sponsor);
    expect(sponsorCutX(s, 0)).toBe(0);
  });

  it('予算は 積立金 + 協賛金 − 登山料 − 渡航費。携帯食料は買えない', () => {
    const s = createExpedition(5);
    const b = budgetX(s);
    expect(b.total).toBe(8 * 100000 + s.rules.sponsor - s.rules.fee - 8 * 16000);
    expect(s.money).toBe(b.total);
    expect(startExpedition(s, { ...suggestBuyX(s), meal: 5 }).ok).toBe(false);
    expect(startExpedition(s, suggestBuyX(s)).ok).toBe(true);
    expect(s.money).toBe(b.total - planCostX(suggestBuyX(s)));
  });

  it('工作の道具は 50m ごとに1つ', () => {
    const s = createExpedition(5);
    for (const e of s.mountain.edges) expect(edgeKitNeed(s, e)).toBe(Math.max(1, Math.ceil(edgeRouteM(s, e) / 50)));
  });

  it('食事は5時と18時。キャンプで待機中はキャンプのパックを開けて食べ、外で腹が減ると「食料パックから食べてくれ」を待つ', () => {
    const s = createExpedition(6);
    startExpedition(s, suggestBuyX(s));
    newTeam(s, 't1', [s.members[4]!.id, s.members[5]!.id, s.members[6]!.id, s.members[7]!.id]);
    transfer(s, 't1', 'pack', 1);
    const packs = s.nodes.BC!.stock.pack;
    // 最初の食事の時刻: BC で待機中の2隊は、BC の食料パックを開けて食べる(隊の荷のパックは開けない)
    while (s.eaten === 0) tickX(s);
    expect([5 * 60, 18 * 60]).toContain(s.min % 1440);
    expect(s.eaten).toBe(8);
    expect(s.nodes.BC!.stock.pack).toBe(packs - 1);
    expect(s.nodes.BC!.stock.meal).toBe(2);
    expect(s.teams[0]!.load.pack).toBe(1);
    expect(xLedgerGap(s).food).toBe(0);
    // 外に出た隊(パックだけ持つ)は食事の時間に食べず、腹が減ると連絡してくる
    s.edges['BC-n1']!.know = 'scouted';
    while (s.min % 1440 !== 7 * 60) tickX(s);
    expect(orderMove(s, 't1', 'n1').ok).toBe(true);
    for (const id of s.teams[0]!.members) s.members.find((m) => m.id === id)!.full = 10;
    for (let i = 0; i < 6; i++) tickX(s); // 1時間ごとに確かめる
    expect(s.foodAsks).toContain('t1');
    expect(s.teams[0]!.pos).not.toBeNull(); // 道の途中
    expect(answerFood(s, 't1', true).ok).toBe(true);
    expect(s.teams[0]!.load.pack).toBe(0);
    expect(s.teams[0]!.load.meal).toBe(6);
    expect(s.teams[0]!.eating).toBeGreaterThan(0);
    expect(xLedgerGap(s).food).toBe(0);
  });

  it('テントは1張3人。BC のテントも撤去できる', () => {
    const s = createExpedition(7);
    startExpedition(s, suggestBuyX(s));
    expect(s.nodes.BC!.tents).toBe(Math.ceil(8 / 3));
    expect(orderStrike(s, 't1').ok).toBe(true);
    for (let i = 0; i < 6; i++) tickX(s);
    expect(s.nodes.BC!.tents).toBe(Math.ceil(8 / 3) - 1);
    expect(s.teams[0]!.load.tent).toBe(1);
    expect(xLedgerGap(s).tent).toBe(0);
  });

  it('16時に行動中の隊が引き上げたいと言う。強行は夜も進み、答えなければ暗くなってビバーク', () => {
    const mk = () => {
      const s = createExpedition(4);
      startExpedition(s, suggestBuyX(s));
      s.edges['BC-n1']!.know = 'scouted';
      while (s.min % 1440 !== 15 * 60 + 40) tickX(s);
      expect(orderMove(s, 't1', 'n1').ok).toBe(true);
      while (s.min % 1440 !== 16 * 60) tickX(s);
      expect(s.asks).toContain('t1');
      return s;
    };
    const a = mk();
    while (a.min % 1440 !== darkAt(a)) tickX(a);
    expect(a.teams[0]!.night).toBe('halt');
    const t0 = a.teams[0]!.pos!.t;
    while (a.min % 1440 !== 5 * 60) tickX(a);
    expect(a.teams[0]!.pos!.t).toBe(t0);

    const b = mk();
    expect(answerDusk(b, 't1', 'push').ok).toBe(true);
    while (b.min % 1440 !== darkAt(b) + 60) tickX(b);
    const u0 = b.teams[0]!.pos?.t ?? 1;
    for (let i = 0; i < 6; i++) tickX(b);
    const moved = b.teams[0]!.pos === null || b.teams[0]!.pos!.t > u0;
    expect(moved).toBe(true);

    const c = mk();
    expect(answerDusk(c, 't1', 'retreat').ok).toBe(true);
    expect(c.teams[0]!.order?.kind).toBe('move');
  });

  it('ボットが最後まで遊べて、帳簿がずれない', () => {
    const rows = [];
    for (const seed of SEEDS) {
      for (const bot of ['idle', 'careful'] as const) {
        const r = playX(seed, bot);
        expect(r.ledgerOk).toBe(true);
        rows.push({ seed, bot, ...r });
      }
    }
    const idle = rows.filter((r) => r.bot === 'idle');
    const careful = rows.filter((r) => r.bot === 'careful');
    expect(idle.every((r) => !r.summit)).toBe(true);
    const summits = careful.filter((r) => r.summit).length;
    console.log(`careful: 登頂 ${summits}/${careful.length}`, careful.map((r) => `${r.seed}:${r.summit ? '登' : '×'}${r.days}日 ゴミ${r.garbageKg} 去${r.gone}`).join(' '));
    // 手本の数値に合わせた段階1では、素朴なボットは頂上に届かない(2026-12-15。地図を作り直す段階2で見直す)。
    // ここでは「最後まで遊べて、撤収でき、帳簿が合う」ことだけを確かめ、登頂数は報告する
    expect(careful.filter((r) => r.garbageKg === 0).length).toBeGreaterThan(careful.length / 2);
  });

  it('編成: 統率の上限・同じ地点・止まっている隊だけ(2026-12-16 ユーザー確認)', () => {
    const s = createExpedition(3);
    startExpedition(s, suggestBuyX(s));
    const t1 = s.teams[0]!;
    // 最初は全員で1隊、リーダーは統率がいちばん高い人
    expect(t1.members.length).toBe(s.members.length);
    expect(Math.max(...s.members.map((m) => m.stats.lead))).toBe(s.members.find((m) => m.id === t1.leader)!.stats.lead);
    // 1人で新しい隊を作り、統率の上限まで移せる。上限を超えると移せない
    const ids = t1.members.filter((id) => id !== t1.leader);
    const r = newTeam(s, t1.id, [ids[0]!]);
    expect(r.ok).toBe(true);
    const t2 = r.team!;
    const cap = leadCap(s.members.find((m) => m.id === t2.leader)!);
    let moved = 1;
    for (const id of ids.slice(1)) {
      const ok = moveMember(s, id, t2.id).ok;
      if (moved < cap) {
        expect(ok).toBe(true);
        moved++;
      } else expect(ok).toBe(false);
    }
    expect(t2.members.length).toBeLessThanOrEqual(cap);
    // 統率の足りない人はリーダーにできない
    const weak = t2.members.find((id) => leadCap(s.members.find((m) => m.id === id)!) < t2.members.length);
    if (weak) expect(setLeader(s, t2.id, weak).ok).toBe(false);
    // 移動中の隊は編成できない
    const to = s.mountain.edges.find((e) => e.a === 'BC' || e.b === 'BC')!;
    orderMove(s, t2.id, to.a === 'BC' ? to.b : to.a);
    if (t2.order) expect(moveMember(s, t1.leader, t2.id).ok).toBe(false);
  });

  it('運搬: 積む地点で積んで行き先で止まる。荷は置かない。携帯食料は運べない(2026-12-16 ユーザー確認)', () => {
    const s = createExpedition(8);
    startExpedition(s, suggestBuyX(s));
    s.edges['BC-n1']!.know = 'scouted';
    s.nodes.n1!.seen = true;
    while (s.min % 1440 !== 7 * 60) tickX(s);
    expect(orderCarry(s, 't1', 'BC', 'n1', { meal: 1, tent: 1 }).ok).toBe(false);
    expect(orderCarry(s, 't1', 'BC', 'n1', { pack: 9999 }).ok).toBe(false);
    const packs = s.nodes.BC!.stock.pack;
    expect(orderCarry(s, 't1', 'BC', 'n1', { pack: 3, tent: 2 }).ok).toBe(true);
    for (let i = 0; i < 144 && s.teams[0]!.order; i++) tickX(s);
    const t = s.teams[0]!;
    expect(t.at).toBe('n1');
    expect(t.order).toBeNull();
    expect(t.load.pack).toBe(3);
    expect(t.load.tent).toBe(2);
    expect(s.nodes.BC!.stock.pack).toBe(packs - 3);
    expect(s.nodes.n1!.stock.pack).toBe(0); // 着いても置かない
    expect(xLedgerGap(s)).toEqual({ food: 0, tent: 0, rope: 0, wall: 0, level: 0, oxy: 0 });
  });

  it('隊の能力: 登壁はいちばん高い1人、速度は荷が重いほど下がる', () => {
    const s = createExpedition(9);
    startExpedition(s, suggestBuyX(s));
    const t = s.teams[0]!;
    expect(teamWall(s, t)).toBe(Math.max(...s.members.map((m) => m.stats.wall)));
    const v0 = teamSpeed(s, t);
    transfer(s, t.id, 'pack', 10);
    const v1 = teamSpeed(s, t);
    expect(v1).toBeLessThan(v0);
    expect(v1 / v0).toBeCloseTo(1 - (0.5 * 100) / teamCap(s, t), 2);
  });
});
