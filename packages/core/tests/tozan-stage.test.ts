// D 登山(作り直し)第3期 3d: 山の段階・イベント・雑談の無線(S158・S171・S238)。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import m1 from '../../../games/d-tozan/data/mountain2.json';
import { type TMountain, linkId, linksAt, otherEnd, pointOf, routeM, shortest } from '../src/tozan/map';
import { autoBuy, chooseBC, chooseMonth, joinAll } from '../src/tozan/plan';
import { RULES, type RunState, answer, answersFor, chat, coldAt, dayEvent, orderMove, startRun, tempAt, tick, withdraw } from '../src/tozan/run';
import { bcCounts, closeYear, newCampaign, openMountains, planOf } from '../src/tozan/campaign';

const easy = m0 as unknown as TMountain;
const snow = m1 as unknown as TMountain;
const KEEP = { ...RULES };

function setup(m: TMountain, bc: string, events = 0): RunState {
  Object.assign(RULES, KEEP);
  RULES.disasters = 0;
  RULES.illRate = 0;
  RULES.events = events;
  RULES.quietNotices = false;
  const c = newCampaign(3, m);
  const p = planOf(c, m);
  chooseBC(p, bc);
  chooseMonth(p, 6);
  joinAll(p);
  autoBuy(p);
  const s = startRun(p, 3);
  answer(s, 0, 'go');
  return s;
}
const routePts = (m: TMountain, keys: string[]) => {
  const out = [keys[0]!];
  for (let i = 1; i < keys.length; i++) {
    let cur = keys[i - 1]!;
    for (const l of shortest(m, cur, keys[i]!)!) {
      cur = otherEnd(l, cur);
      out.push(cur);
    }
  }
  return out;
};

describe('S171 山の段階', () => {
  it('2番目の山は1番目より高い雪の山(約7600m)で、7000m より上は高さの割に寒い', () => {
    const top = pointOf(snow, snow.summit).alt;
    expect(top).toBeGreaterThan(pointOf(easy, easy.summit).alt);
    expect(top).toBeGreaterThanOrEqual(7500);
    expect(top).toBeLessThanOrEqual(7700);
    expect(snow.cold).toBeDefined();
    expect(coldAt(snow, 6900)).toBe(0);
    expect(coldAt(snow, 7300)).toBeGreaterThan(0);
    expect(coldAt(easy, 7090)).toBe(0);
    const s = setup(snow, 'BCN');
    const hi = snow.points.find((p) => p.alt >= 7500)!;
    const lo = snow.points.find((p) => p.alt >= 6400 && p.alt <= 6600)!;
    // ふつうの下がり方(1000m ごとに 6.5℃)より冷える
    expect(tempAt(s, lo.id) - tempAt(s, hi.id)).toBeGreaterThan((6.5 * (hi.alt - lo.alt)) / 1000 + 3);
  });
  it('2番目の山の形は手本の数の範囲(BC 標高 4260〜5400m・標高差 2500〜3500m・ルート総距離 4200〜7200m・地点20〜40・ルート2〜3本・テント地点2〜4)', () => {
    const top = pointOf(snow, snow.summit).alt;
    expect(snow.bcs.length).toBeGreaterThanOrEqual(2);
    for (const b of snow.bcs) {
      const bc = pointOf(snow, b.id);
      expect(bc.alt).toBeGreaterThanOrEqual(4260);
      expect(bc.alt).toBeLessThanOrEqual(5400);
      expect(top - bc.alt).toBeGreaterThanOrEqual(2500);
      expect(top - bc.alt).toBeLessThanOrEqual(3500);
      expect(b.routes.length).toBeGreaterThanOrEqual(2);
      expect(b.routes.length).toBeLessThanOrEqual(3);
      for (const r of b.routes) {
        const len = routeM(snow, r.keys);
        expect(len, r.name).toBeGreaterThanOrEqual(4200);
        expect(len, r.name).toBeLessThanOrEqual(7200);
        const pts = routePts(snow, r.keys);
        expect(pts.length, r.name).toBeGreaterThanOrEqual(20);
        expect(pts.length, r.name).toBeLessThanOrEqual(40);
        const sites = pts.filter((id) => {
          const p = pointOf(snow, id);
          return !p.base && !p.summit && (p.tent > 0 || (p.lvl ?? 0) > 0);
        });
        expect(sites.length, r.name).toBeGreaterThanOrEqual(2);
        expect(sites.length, r.name).toBeLessThanOrEqual(4);
      }
    }
    expect(snow.points.some((p) => !p.base && !p.summit && linksAt(snow, p.id).length === 1)).toBe(true);
    expect(snow.links.some((l) => l.oneway)).toBe(true);
    // 易しい山より難しい: 易しい山には難易度 最低があり、雪の山には無い。雪崩の多いルートがある
    const diffs = snow.bcs.flatMap((b) => b.routes.map((r) => r.diff));
    expect(diffs).not.toContain('最低');
    expect(easy.bcs.flatMap((b) => b.routes.map((r) => r.diff))).toContain('最低');
    expect(Math.max(...snow.bcs.flatMap((b) => b.routes.map((r) => r.aval)))).toBeGreaterThanOrEqual(4);
  });
  it('2番目の山は、1番目の山に一度登頂すると選べる(仮)', () => {
    const c = newCampaign(1, easy);
    const order = [easy, snow];
    expect(openMountains(c, order)).toEqual([easy]);
    c.history.push({ ...fake(), mountain: easy.id, summits: 0 });
    expect(openMountains(c, order)).toEqual([easy]);
    c.history.push({ ...fake(), mountain: easy.id, summits: 1 });
    expect(openMountains(c, order)).toEqual([easy, snow]);
  });
  it('作戦アドバイスの「その BC での作戦回数・登頂回数」', () => {
    const c = newCampaign(1, easy);
    c.history.push({ ...fake(), mountain: easy.id, bc: 'BCS', summits: 1 }, { ...fake(), mountain: easy.id, bc: 'BCS', summits: 0 }, { ...fake(), mountain: easy.id, bc: 'BCW', summits: 1 });
    expect(bcCounts(c, easy.id, 'BCS')).toEqual({ ops: 2, summits: 1 });
    expect(bcCounts(c, snow.id, 'BCS')).toEqual({ ops: 0, summits: 0 });
  });
  it('2番目の山でも計画から作戦・撤収・1年が経つまで動く', () => {
    const c = newCampaign(2, snow);
    const p = planOf(c, snow);
    chooseBC(p, 'BCV');
    chooseMonth(p, 6);
    joinAll(p);
    autoBuy(p);
    Object.assign(RULES, KEEP);
    RULES.events = 0;
    RULES.arriveRadio = false;
    RULES.quietNotices = false;
    const s = startRun(p, 2, c.knowledge[snow.id]);
    answer(s, 0, 'go');
    expect(withdraw(s).ok).toBe(true);
    const r = closeYear(c, p, s);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.record.mountain).toBe(snow.id);
  });
});
function fake() {
  return { year: 1, month: 6, mountain: '', mountainName: '', bc: 'BCS', bcName: '', participants: 8, summitN: 0, routeM: 0, highest: 0, days: 10, summits: 0, summiters: [], garbageKg: 0, surplusKg: 0, out: [], hospital: [], retired: [], carry: 0, sponsor: 0 };
}

describe('S158 イベント', () => {
  it('手本の7種が起きる。無線で知らせ、返事は「了解」。作戦日誌にも残る', () => {
    for (const k of ['birthday', 'eclipse', 'comet'] as const) {
      const s = setup(easy, 'BCS');
      expect(dayEvent(s, k)).toBe(k);
      expect(s.asks.at(-1)!.kind).toBe('event');
      expect(answersFor('event')).toEqual(['ok']);
      expect(s.journal.length).toBeGreaterThan(0);
    }
  });
  it('誕生日・日食・彗星で士気が上がる。メールランナーと豪華な食事は BC にいる隊員だけ', () => {
    const s = setup(easy, 'BCS');
    for (const m of s.members) m.morale = 50;
    dayEvent(s, 'mail');
    expect(s.members.every((m) => m.morale === 60)).toBe(true);
    const packs = s.stock[s.bc]!.pack;
    for (const m of s.members) m.full = 10;
    dayEvent(s, 'feast');
    expect(s.stock[s.bc]!.pack).toBe(packs - 1);
    expect(s.members.every((m) => m.full === RULES.fullMax && m.morale === 75)).toBe(true);
    dayEvent(s, 'comet');
    expect(s.members.every((m) => m.morale === 80)).toBe(true);
  });
  it('豪華な食事は BC に食料パックが無いと起きない。残留物・化石は山の上にいる隊にだけ起きる', () => {
    const s = setup(easy, 'BCS');
    s.stock[s.bc]!.pack = 0;
    expect(dayEvent(s, 'feast')).toBeNull();
    expect(dayEvent(s, 'relic')).toBeNull();
    expect(dayEvent(s, 'fossil')).toBeNull();
    const t = s.teams[0]!;
    t.at = 'S1.1'; // モレーン
    expect(pointOf(easy, 'S1.1').t).toBe('モレーン');
    expect(dayEvent(s, 'fossil')).toBe('fossil');
    expect(s.asks.at(-1)!.team).toBe(t.id);
    expect(dayEvent(s, 'relic')).toBe('relic');
  });
  it('遊びでは昼に一定の見込みで起き、RULES.events = 0 で起きない', () => {
    const s = setup(easy, 'BCS', 1);
    RULES.eventRate = 1;
    expect(dayEvent(s)).not.toBeNull();
    RULES.events = 0;
    RULES.arriveRadio = false;
    RULES.quietNotices = false;
    expect(dayEvent(s)).toBeNull();
    Object.assign(RULES, KEEP);
  });
});

describe('S238 雑談の無線', () => {
  it('動いている隊が無線をよこし、返事をする(効き目は無い)。1隊1日1回まで', () => {
    const s = setup(easy, 'BCS');
    const t = s.teams[0]!;
    expect(chat(s, true)).toBe(false); // 動いていない隊はよこさない
    s.roads.push({ id: 'r0', from: 'BCS', to: 'JS1', links: shortest(easy, 'BCS', 'JS1')!.map(linkId), confirmed: true });
    s.known.push(...shortest(easy, 'BCS', 'JS1')!.map(linkId));
    for (const m of s.members) m.stats.lead = 90; // 8人を率いられるように
    expect(orderMove(s, t.id, 'JS1')).toEqual({ ok: true });
    for (let i = 0; i < 2; i++) tick(s);
    expect(chat(s, true)).toBe(true);
    const a = s.asks.at(-1)!;
    expect(a.kind).toBe('chat');
    expect(a.text!.length).toBeGreaterThan(0);
    expect(answersFor('chat')).toEqual(['chatok']);
    const morale = s.members.map((m) => m.morale);
    expect(answer(s, s.asks.length - 1, 'chatok').ok).toBe(true);
    expect(s.members.map((m) => m.morale)).toEqual(morale);
    expect(chat(s, true)).toBe(false);
  });
});
