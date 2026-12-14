import { describe, expect, it } from 'vitest';
import { playX } from './bot/expedition-bot';
import {
  confirmEdge,
  createExpedition,
  edgeHours,
  finishX,
  newTeam,
  orderScout,
  answerDusk,
  orderWork,
  sponsorCutX,
  startExpedition,
  suggestBuyX,
  tickX,
  transfer,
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
    transfer(s, t.id, 'pack', 20);
    const heavy = edgeHours(s, t, e, 'BC');
    expect(heavy).toBeGreaterThan(light);
  });

  it('行き止まりは探査で分かり、確定できない', () => {
    const s = createExpedition(2);
    startExpedition(s, suggestBuyX(s));
    // 日が傾くと引き返すので、分かるまで毎朝出し直す
    const scoutUntil = (from: string, to: string, id: string) => {
      for (let i = 0; i < 144 * 6 && s.edges[id]!.know === 'unknown'; i++) {
        const t = s.teams[0]!;
        if (t.at === from && !t.order && s.min % 1440 >= 6 * 60 && s.min % 1440 < 9 * 60) orderScout(s, 't1', to);
        tickX(s);
      }
    };
    scoutUntil('BC', 'e1', 'BC-e1');
    expect(s.edges['BC-e1']!.know).toBe('scouted');
    for (let i = 0; i < 144 && s.teams[0]!.at !== 'e1'; i++) tickX(s);
    scoutUntil('e1', 'n4', 'e1-n4');
    expect(s.edges['e1-n4']!.dead).toBe(true);
    expect(confirmEdge(s, 'e1-n4').ok).toBe(false);
  });

  it('工作は確定したルートだけ、道具を使う', () => {
    const s = createExpedition(3);
    startExpedition(s, suggestBuyX(s));
    expect(orderWork(s, 't1', 'n1').ok).toBe(false);
    s.edges['BC-n1']!.know = 'confirmed';
    expect(orderWork(s, 't1', 'n1').ok).toBe(false); // 道具なし
    transfer(s, 't1', 'rope', 3);
    expect(orderWork(s, 't1', 'n1').ok).toBe(true);
    for (let i = 0; i < 144 * 4 && s.teams[0]!.order; i++) tickX(s);
    expect(s.edges['BC-n1']!.prog).toBe(1);
    expect(s.edges['BC-n1']!.kits).toBeGreaterThan(0);
  });

  it('BC にいない隊がいると撤収できない', () => {
    const s = createExpedition(4);
    startExpedition(s, suggestBuyX(s));
    newTeam(s, 't1', [s.members[7]!.id]);
    orderScout(s, 't2', 'n1');
    for (let i = 0; i < 20; i++) tickX(s);
    expect(finishX(s).ok).toBe(false);
  });

  it('ゴミはお金を取らず、来年の協賛金を減らす(頭打ちあり)', () => {
    const s = createExpedition(4);
    startExpedition(s, suggestBuyX(s));
    const money = s.money;
    s.nodes.n1!.stock.pack = 5; // 40kg を山に置いたことにする(帳簿は見ない)
    expect(finishX(s).ok).toBe(true);
    const r = s.result!;
    expect(s.money).toBe(money);
    expect(r.garbageKg).toBe(40);
    expect(r.sponsorCut).toBe(40 * s.rules.sponsorCutPerKg);
    expect(r.sponsorNext).toBe(s.rules.sponsorBase - r.sponsorCut);
    expect(sponsorCutX(s, 100000)).toBe(s.rules.sponsorBase);
    expect(sponsorCutX(s, 0)).toBe(0);
  });

  it('夕方に道の途中の隊へ問いかけ、ビバークは止まり、夜も進むは動き続ける', () => {
    const mk = () => {
      const s = createExpedition(4);
      startExpedition(s, suggestBuyX(s));
      while (s.min % 1440 !== 16 * 60 + 40) tickX(s);
      expect(orderScout(s, 't1', 'n1').ok).toBe(true);
      while (s.min % 1440 !== 17 * 60) tickX(s);
      expect(s.asks).toContain('t1');
      return s;
    };
    const a = mk();
    expect(answerDusk(a, 't1', 'halt').ok).toBe(true);
    const t0 = a.teams[0]!.pos!.t;
    while (a.min % 1440 !== 5 * 60) tickX(a);
    expect(a.teams[0]!.pos!.t).toBe(t0);
    while (a.min % 1440 !== 6 * 60) tickX(a); // 朝6時から続きを動く
    expect(a.teams[0]!.night).toBeUndefined();

    const b = mk();
    expect(answerDusk(b, 't1', 'push').ok).toBe(true);
    const u0 = b.teams[0]!.pos!.t;
    for (let i = 0; i < 6 * 4; i++) tickX(b); // 21:00 まで
    const moved = b.teams[0]!.pos === null || b.teams[0]!.pos!.t > u0 + 0.05;
    expect(moved).toBe(true);

    const c = mk();
    tickX(c); // 答えないと 17:10 に既定の扱い
    expect(c.asks).toEqual([]);
  });

  it('食料パックを開けている間でも命令は受けられる', () => {
    const s = createExpedition(4);
    startExpedition(s, suggestBuyX(s));
    const t = s.teams[0]!;
    t.busy = 3;
    expect(orderScout(s, 't1', 'n1').ok).toBe(true);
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
    expect(summits).toBeGreaterThan(0);
  });
});
