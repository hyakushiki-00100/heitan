/**
 * D 登山(作り直し版)の自動プレイボット。画面なしで計画 → 作戦 → 撤収まで遊ぶ(CLAUDE.md §9)。
 * - careful(慎重): 天気の悪い日は動かず、体が慣れた高さまでしか登らず、道を工作し、夕方の「撤退したい」に従う
 * - reckless(無理をする): 工作せず、吹雪以外は動き、強行を選び、軽い障害では止まらない
 * 判断に使うのは、画面で分かること(今日の天気と風・分かっている道・隊員の状態・作戦アドバイスのルート)だけ。
 * 人の上手さの代わりではない。設定を変えた前後を比べる物差しとして使う
 */
import { type TMountain, isStop, otherEnd, pointOf, shortest } from '../../src/tozan/map';
import { ITEMS, type Item, MEALS_PER_PACK, type Plan, autoBuy, autoPacks, bcInfo, chooseBC, chooseMonth, createPlan, joinAll, noGoods, setBuy } from '../../src/tozan/plan';
import {
  type Answer,
  type Ask,
  type Knowledge,
  type RMember,
  type RunState,
  type Team,
  answer,
  cannotClimb,
  cannotClose,
  canForm,
  confirmRoad,
  day,
  isDark,
  isDown,
  knownPath,
  leadCap,
  member,
  moveGoods,
  newTeam,
  orderAttack,
  orderBC,
  orderCamp,
  orderHome,
  orderJoin,
  orderMove,
  orderScout,
  orderSearch,
  orderTent,
  orderWork,
  setHome,
  snowy,
  startRun,
  team,
  teamAbility,
  teamMembers,
  tentCap,
  tick,
  tod,
  weatherNow,
  windAt,
  withdraw,
} from '../../src/tozan/run';

export type Style = 'careful' | 'reckless';
export interface TozanCase {
  mountain: TMountain;
  bc: string;
  /** 作戦アドバイスのルートの番号 */
  route: number;
  month: number;
  style: Style;
  seed: number;
  /** 指定すると、この計画(年をまたぐ名簿など)で遊ぶ */
  plan?: Plan;
  /** 前の年までに分かった道 */
  known?: Knowledge;
}
export interface TozanRow {
  mountain: string;
  bc: string;
  route: string;
  month: number;
  style: Style;
  seed: number;
  summit: boolean;
  summitDay: number;
  days: number;
  highest: number;
  people: number;
  /** 重傷で隊を去った・病院へ送られた人数 */
  out: number;
  hospital: number;
  slips: number;
  avalanches: number;
  rocks: number;
  losts: number;
  /** 段階の最大(0〜3)と、中度以上になった人数 */
  frost2: number;
  ams2: number;
  /** 動けなくなって助けに行けなかった隊があった */
  stranded: boolean;
  /** 道の途中で、倒れた人が重くて元気な人も動けなくなった */
  heavy: boolean;
  garbageKg: number;
  surplusKg: number;
  /** 遠征の終わり方 */
  end: 'summit' | 'food' | 'people' | 'days' | 'stuck';
}

const LAST_DAY = 60;
const HARD_DAY = 90;
/** 慣れた高さより、これだけ高い所までは登る(m)。BC の 770m 上にある最初のキャンプ適地へ、すぐ行ける大きさ */
const BAD_ALT = 800;

/** アドバイスのルートを、分かれ道ごとの並びにする */
export function stopsOf(m: TMountain, keys: string[]): string[] {
  const out = [keys[0]!];
  for (let i = 0; i + 1 < keys.length; i++) {
    let cur = keys[i]!;
    for (const l of shortest(m, cur, keys[i + 1]!)!) {
      cur = otherEnd(l, cur);
      if (isStop(m, cur) || cur === keys[i + 1]) out.push(cur);
    }
  }
  return out.filter((id, i) => i === 0 || isStop(m, id));
}

/** アドバイスのルートの地点を、BC から頂上まで全部並べる(分かれ道でない地点も) */
export function pathOf(m: TMountain, keys: string[]): string[] {
  const out = [keys[0]!];
  for (let i = 0; i + 1 < keys.length; i++) for (const l of shortest(m, keys[i]!, keys[i + 1]!)!) out.push(otherEnd(l, out[out.length - 1]!));
  return out;
}

export function playTozan(c: TozanCase): { row: TozanRow; failures: string[]; state: RunState } {
  const { mountain: m, style } = c;
  const careful = style === 'careful';
  const failures: string[] = [];
  const plan = c.plan ?? createPlan(c.seed, m);
  chooseBC(plan, c.bc);
  chooseMonth(plan, c.month);
  joinAll(plan);
  if (!autoBuy(plan).ok) {
    // 自動設定ではお金が足りない: 食料30日分 → テント → 残りのお金で道具、の順に買う
    plan.buy = noGoods();
    for (let d = 30; d > 0 && !setBuy(plan, 'pack', autoPacks(plan.party.length, d)).ok; d--);
    for (let n = 6; n > 0 && !setBuy(plan, 'tent', n).ok; n--);
    const want = bcInfo(m, c.bc).routes[c.route]!.kits;
    for (const k of ['wall', 'rope'] as const) for (let n = want[k]; n > 0 && !setBuy(plan, k, n).ok; n--);
  }
  const s = startRun(plan, c.seed, c.known);
  const route = m.bcs.find((b) => b.id === c.bc)!.routes[c.route]!;
  const stops = stopsOf(m, route.keys);
  const alt = (id: string) => pointOf(m, id).alt;
  const path = pathOf(m, route.keys);
  const pos = (id: string) => path.indexOf(id);
  // キャンプ: テントを2張以上張れるいちばん高い所と、そこから下へ 600m 以上離れた所(分かれ道でなくてもよい)
  const camps: string[] = [];
  for (const id of path.slice(1, -1).reverse()) if (pointOf(m, id).tent >= 2 && alt(id) - alt(s.bc) >= 600 && (!camps.length || alt(camps[0]!) - alt(id) >= 600)) camps.unshift(id);
  const top = camps[camps.length - 1] ?? s.bc;
  /** この高さまで体が慣れたら、頂上へ向かってよい */
  const ready = alt(m.summit) - 900;
  let quit: TozanRow['end'] | null = null;
  let stranded = false;
  let heavy = false;
  let doneDay = 0;
  const count = { 滑落: 0, 雪崩: 0, 落石: 0 };
  const worst = new Map<string, { fb: number; ams: number }>();
  let losts = 0;
  const wasLost = new Set<string>();

  const at = (id: string) => s.stock[id];
  const lvOf = (x: RMember) => Math.max(x.ams, x.fbLv, x.inj, x.ill ? 2 : 0);
  const accOf = (t: Team) => Math.min(...teamMembers(s, t).filter((x) => !isDown(x)).map((x) => x.acc), 9999);
  /** その地点まで、分かっている道で行けるか(近道・回り道のどちらでもよい) */
  const reach = (to: string) => knownPath(s, s.bc, to) !== null;
  /** 2つの分かれ道の間の道が見つかっているか */
  function segKnown(a: string, b: string): boolean {
    return s.roads.some((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a));
  }
  const front = () => {
    let i = 0;
    while (i + 1 < stops.length && segKnown(stops[i]!, stops[i + 1]!)) i++;
    return i;
  };
  const badDay = (t: Team, to: string): boolean => {
    const k = weatherNow(s).kind;
    if (!careful) return k === '吹雪' || k === '大雪';
    if (snowy(s)) return true;
    const p = knownPath(s, t.at, to) ?? [];
    return [t.at, ...p].some((id) => windAt(s, id) >= 20);
  };
  /** 荷を積む。無い分は積めるだけ */
  const take = (t: Team, item: Item | 'meal', n: number): void => {
    const have = Math.min(n, at(t.at)?.[item] ?? 0);
    if (have <= 0) return;
    const ab = teamAbility(s, t);
    const kg = item === 'meal' ? 1 : { pack: 10, oxy: 8, tent: 3, rope: 6, wall: 8, level: 5 }[item];
    const k = Math.min(have, Math.floor((ab.cap - ab.load) / kg));
    if (k > 0) moveGoods(s, t.id, 'here', item, k);
  };
  const dropAll = (t: Team): void => {
    if (!s.camps.includes(t.at)) return;
    for (const k of [...ITEMS, 'meal'] as const) if (t.goods[k] > 0) moveGoods(s, t.id, 'here', k, -t.goods[k]);
  };
  /** 夕方に帰る先: 行き先から見ていちばん近い、分かっているキャンプ */
  const homeFor = (t: Team, to: string): void => {
    const i = pos(to);
    const best = [...s.camps].filter((id) => pos(id) >= 0 && (i < 0 || pos(id) <= i)).sort((a, b) => alt(b) - alt(a))[0] ?? s.bc;
    setHome(s, t.id, best);
  };
  const tired = (t: Team) => teamMembers(s, t).some((x) => x.stamina < (careful ? 60 : 30) || x.sleep < 45 || x.life < (careful ? 60 : 30));
  const busyWith = (kind: string, me: Team) => s.teams.some((u) => u !== me && u.order?.kind === kind);

  /** 助けに行く。行けたら true */
  function rescue(t: Team): boolean {
    if (!teamMembers(s, t).every((x) => !cannotClimb(x))) return false;
    for (const u of s.teams) {
      if (u === t || teamMembers(s, u).every((x) => x.out)) continue;
      if (u.lost && !s.teams.some((x) => x !== t && x.order?.kind === 'search' && x.order.target === u.id)) {
        if (badDay(t, u.at)) return false;
        dropAll(t);
        take(t, 'pack', 1);
        homeFor(t, u.at);
        return orderSearch(s, t.id, u.id).ok;
      }
      const stuck = !u.lost && !u.order && u.at !== s.bc && teamMembers(s, u).every(isDown);
      if (stuck) {
        if (u.on) {
          stranded = true;
          continue;
        }
        if (badDay(t, u.at)) return false;
        dropAll(t);
        return orderJoin(s, t.id, u.id).ok;
      }
    }
    return false;
  }

  /** 片付け(慎重だけ): 遠いキャンプから、物資を下ろしてテントを撤去する。することがなければ false */
  function clean(t: Team): boolean {
    if (!careful || t.on || quit === 'people') return false;
    doneDay ||= day(s.min);
    if (day(s.min) > doneDay + 14) return false;
    const inCamp = s.camps.includes(t.at);
    const next = [...s.camps].filter((id) => id !== s.bc).sort((a, b) => pos(b) - pos(a))[0];
    if (!inCamp || !next) return false;
    if (t.at !== s.bc) {
      for (const k of [...ITEMS, 'meal'] as const) take(t, k, 99);
      const left = at(t.at)!;
      if ([...ITEMS, 'meal'].every((k) => left[k as Item] === 0) && cannotClose(s, t.at) === null && !s.teams.some((u) => u !== t && u.order?.kind === 'tent')) {
        if (isDark(s) || tod(s.min) > 12 * 60) return true;
        return orderTent(s, t.id, t.at, s.tents[t.at]!, false).ok;
      }
      return false;
    }
    dropAll(t);
    const busy = s.teams.some((u) => u !== t && u.order?.to === next);
    if (busy || isDark(s) || tod(s.min) > 9 * 60 || tired(t) || badDay(t, next) || alt(next) > accOf(t) + BAD_ALT) return s.camps.length > 1 && !busy;
    take(t, 'pack', 1);
    setHome(s, t.id, next);
    return orderMove(s, t.id, next, 'キャンプ移動').ok;
  }

  function decide(t: Team, idx: number): void {
    if (t.order || t.lost || s.min < t.sleepUntil) return;
    const ms = teamMembers(s, t);
    if (ms.every(isDown)) return;
    const inCamp = !t.on && s.camps.includes(t.at);
    // 率いられない人数になった隊を分ける
    const cap = leadCap(member(s, t.leader).stats.lead);
    if (ms.length > cap && t.at === s.bc && canForm(t)) {
      const ids = t.members.filter((id) => id !== t.leader).sort((a, b) => member(s, b).stats.lead - member(s, a).stats.lead);
      const n = Math.min(ms.length - cap, leadCap(member(s, ids[0]!).stats.lead));
      if (n > 0) newTeam(s, t.id, ids.slice(0, n));
      return;
    }
    const goBC = () => {
      if (t.at === s.bc && !t.on) return;
      if (inCamp && t.goods.pack + t.goods.meal === 0) take(t, 'pack', 1);
      if (orderBC(s, t.id).ok) return;
      // 倒れた人が重くて動けない: 運べる分だけ連れて、残りはその場に置いて下りる(あとで迎えに行く)
      const up = ms.filter((x) => !isDown(x));
      const downs = ms.filter(isDown);
      if (!canForm(t)) {
        heavy = true;
        return;
      }
      if (up.length && downs.length > 1) {
        const r = newTeam(s, t.id, [downs[downs.length - 1]!.id]);
        if (r.ok) return goBC();
      } else if (up.length && downs.length === 1 && newTeam(s, t.id, [downs[0]!.id]).ok) orderBC(s, t.id);
    };
    const sick = ms.some(cannotClimb) || (careful && ms.some((x) => lvOf(x) >= 1));
    if (isDark(s) && (inCamp || careful)) return;
    if (sick) return goBC();
    if (quit || s.summits.length) return clean(t) ? undefined : goBC();
    const now = tod(s.min);
    if (now >= (careful ? 9 : 13) * 60) {
      if (!inCamp && !(t.at !== t.home || t.on ? orderHome(s, t.id).ok : false)) goBC();
      return;
    }
    // 道の途中で止まった隊は、いったんキャンプへ
    if (t.on) {
      if (!orderHome(s, t.id).ok) goBC();
      return;
    }
    if (rescue(t)) return;
    if (inCamp && tired(t)) return;
    // 遠くのキャンプに食べ物がなければ下りる
    if (inCamp && t.at !== s.bc && (at(t.at)?.pack ?? 0) + (at(t.at)?.meal ?? 0) / MEALS_PER_PACK + t.goods.pack < 1) return goBC();

    const acc = accOf(t);
    const okAlt = (id: string) => !careful || alt(id) <= acc + BAD_ALT;
    const f = front();
    const go = (to: string, order: () => { ok: boolean }): boolean => {
      if (!okAlt(to) || badDay(t, to)) return false;
      if (t.goods.pack + t.goods.meal === 0) take(t, 'pack', 1);
      homeFor(t, to);
      return order().ok;
    };
    /** 要る物を BC で積む。BC にいなければ取りに戻る */
    const tasks: Record<string, () => boolean> = {
      attack: () => {
        if (f < stops.length - 1 || !s.camps.includes(top) || t.at !== top) return false;
        if (careful && (acc < ready || ms.some((x) => x.stamina < 80) || now > 7 * 60)) return false;
        if (badDay(t, m.summit)) return false;
        for (const r of s.roads) if (!r.confirmed && stops.includes(r.from) && stops.includes(r.to)) confirmRoad(s, r.id);
        dropAll(t);
        take(t, 'pack', 1);
        setHome(s, t.id, top);
        return orderAttack(s, t.id).ok;
      },
      scout: () => f < stops.length - 1 && !busyWith('scout', t) && go(stops[f]!, () => orderScout(s, t.id, stops[f]!)),
      camp: () => {
        const next = camps.find((id) => !s.camps.includes(id));
        if (!next || !reach(next) || busyWith('camp', t) || !okAlt(next) || badDay(t, next)) return false;
        if (t.goods.tent < 1) {
          if ((at(t.at)?.tent ?? 0) < 1) return t.at !== s.bc && inCamp ? orderBC(s, t.id).ok : false;
          dropAll(t);
          take(t, 'tent', Math.min(tentCap(s, next), 4));
          take(t, 'pack', 5);
        }
        return go(next, () => orderCamp(s, t.id, next, Math.min(t.goods.tent, tentCap(s, next), Math.ceil(ms.length / 3))));
      },
      // もう1隊も泊まれるように、余ったテントを足す
      tents: () => {
        const n = Math.min(2, (at(t.at)?.tent ?? 0) + t.goods.tent, tentCap(s, t.at) - (s.tents[t.at] ?? 0));
        return camps.includes(t.at) && inCamp && (s.tents[t.at] ?? 0) < 3 && n > 0 && orderTent(s, t.id, t.at, n, true).ok;
      },
      stock: () => {
        const need = camps.find((id) => s.camps.includes(id) && (at(id)?.pack ?? 0) < 5 && !s.teams.some((u) => u !== t && u.order?.to === id && u.goods.pack > 2));
        if (!need || !okAlt(need) || badDay(t, need)) return false;
        if (t.at !== s.bc) return orderBC(s, t.id).ok;
        dropAll(t);
        take(t, 'pack', 12);
        return t.goods.pack > 1 && go(need, () => orderMove(s, t.id, need, 'キャンプ移動'));
      },
      work: () => {
        if (!careful) return false;
        for (const r of s.roads) if (!r.confirmed && stops.includes(r.from) && stops.includes(r.to)) confirmRoad(s, r.id);
        // 下から順に、工作の残っている分かれ道の間を探す
        for (let i = 0; i < f; i++) {
          // 頂上へはアタックで入る。頂上直下の工作はしない
          if (stops[i + 1] === m.summit) break;
          const road = s.roads.find((r) => (r.from === stops[i] && r.to === stops[i + 1]) || (r.to === stops[i] && r.from === stops[i + 1]))!;
          const left = road.links.filter((id) => (s.kitsUsed[id] ?? 0) === 0);
          if (!left.length) continue;
          if (t.goods.rope + t.goods.wall < 2) {
            if (t.at !== s.bc) return orderBC(s, t.id).ok;
            if ((at(s.bc)?.rope ?? 0) < 2) return false;
            dropAll(t);
            take(t, 'pack', 1);
            const wall = ['岩壁', 'スラブ', '氷壁', '雪壁'].some((k) => road.links.some((id) => id.split('~').some((p) => pointOf(m, p).t === k)));
            if (wall) take(t, 'wall', 5);
            take(t, 'rope', 14);
          }
          return go(stops[i]!, () => orderWork(s, t.id, stops[i]!));
        }
        return false;
      },
      // 体を慣らす: 登ってよい高さでいちばん上のキャンプへ。そこにもういれば、少し上の分かっている地点まで登って戻る
      acc: () => {
        const c1 = [...camps].reverse().find((id) => s.camps.includes(id) && okAlt(id) && (at(id)?.pack ?? 0) >= 2);
        if (c1 && t.at !== c1 && alt(c1) > alt(t.at)) return go(c1, () => orderMove(s, t.id, c1, 'キャンプ移動'));
        // もう頂上へ向かえるほど慣れていれば、上り下りせず休んで好天を待つ
        if (acc >= ready && f === stops.length - 1) return false;
        const up = path.slice(0, pos(stops[f]!) + 1).reverse().find((id) => id !== m.summit && alt(id) > acc + 50 && alt(id) > alt(t.at) && okAlt(id) && reach(id));
        return !!up && go(up, () => orderMove(s, t.id, up));
      },
    };
    // キャンプに着いたら荷を下ろす(次の荷のために。工作・設営の道具は持ったまま)
    if (inCamp && t.at !== s.bc && t.goods.pack > 1) moveGoods(s, t.id, 'here', 'pack', -(t.goods.pack - 1));
    const list = !careful ? ['attack', 'tents', 'camp', 'scout', 'stock', 'acc'] : idx === 0 ? ['attack', 'tents', 'scout', 'camp', 'stock', 'acc', 'work'] : ['attack', 'tents', 'camp', 'stock', 'work', 'scout', 'acc'];
    for (const k of list) if (tasks[k]!()) return;
    if (!inCamp) orderHome(s, t.id);
  }

  function reply(a: Ask): { say: Answer; then?: () => void } {
    const t = a.team ? team(s, a.team) : undefined;
    const back = t && (() => void orderHome(s, t.id));
    switch (a.kind) {
      case 'morning':
        return { say: 'go' };
      // キャンプを作っている途中なら、そのまま続けてそこに泊まる
      case 'dusk':
        return { say: careful && !(t?.order && !t.on && (t.order.kind === 'camp' || t.order.kind === 'tent')) ? 'retreat' : 'push' };
      case 'late':
        return { say: careful ? 'retreat' : 'push' };
      case 'dark':
        return { say: careful ? 'bivouac' : 'force' };
      case 'hungry':
        return { say: 'eatpack' };
      case 'campdone':
        return { say: 'newhome' };
      case 'wind':
        return careful ? { say: 'push', then: back } : { say: 'push' };
      case 'ams':
        return { say: careful ? 'amshome' : 'amsgo' };
      case 'mild':
        return careful ? { say: 'amsgo', then: back } : { say: 'amsgo' };
      case 'hurt':
        return { say: 'tobc' };
      case 'oxy':
        return { say: 'oxysave' };
      case 'chat':
        return { say: 'chatok' };
      case 'scout': {
        const i = stops.indexOf(t!.at);
        const found = i >= 0 && i + 1 < stops.length && segKnown(stops[i]!, stops[i + 1]!);
        const late = tod(s.min) >= (careful ? 11 : 15) * 60;
        if (a.road === null) return { say: late || found ? 'home' : 'retry' };
        if (a.summit) return { say: 'home' };
        if (!found) return { say: late ? 'home' : 'again' };
        const next = stops[i + 1]!;
        const road = s.roads.find((r) => r.id === a.road)!;
        return { say: !late && road.to === next && (!careful || alt(next) <= accOf(t!) + BAD_ALT) ? 'ahead' : 'home' };
      }
      default:
        return { say: 'ok' };
    }
  }

  // ---- 決まりが守られているか ----
  const total = (k: Item) => Object.values(s.stock).reduce((a, x) => a + x[k], 0) + s.teams.reduce((a, t) => a + t.goods[k], 0) + (k === 'tent' ? Object.values(s.tents).reduce((a, n) => a + n, 0) : 0);
  let last = Object.fromEntries(ITEMS.map((k) => [k, total(k)])) as Record<Item, number>;
  const check = () => {
    for (const k of ITEMS) {
      const n = total(k);
      if (!Number.isFinite(n) || n > last[k]) failures.push(`${day(s.min)}日目: ${k} が増えた(${last[k]} → ${n})`);
      last[k] = n;
    }
    for (const st of [...Object.values(s.stock), ...s.teams.map((t) => t.goods)]) for (const [k, v] of Object.entries(st)) if (!(v >= 0)) failures.push(`${day(s.min)}日目: ${k} が ${v}`);
    for (const x of s.members) {
      if (s.ended) continue;
      const n = s.teams.filter((t) => t.members.includes(x.id)).length;
      if (n !== (x.left ? 0 : 1)) failures.push(`${day(s.min)}日目: ${x.name}が ${n} 個の隊にいる`);
      if (![x.life, x.stamina, x.full, x.morale, x.acc, x.fb].every(Number.isFinite)) failures.push(`${day(s.min)}日目: ${x.name}の値が数でない`);
    }
  };

  // 出発の編成: 4人ずつ(統率が足りなければ少なく)
  const settle = () => {
    while (s.asks.length) {
      const a = s.asks[0]!;
      const { say, then } = reply(a);
      const r = answer(s, 0, say);
      if (!r.ok) {
        failures.push(`返事できない: ${a.kind} に ${say}(${r.why})`);
        s.asks.shift();
      }
      then?.();
    }
  };
  settle();
  const first = s.teams[0]!;
  for (let guard = 0; guard < 10; guard++) {
    const size = Math.min(4, leadCap(member(s, first.leader).stats.lead));
    if (first.members.length <= size) break;
    const rest = first.members.filter((id) => id !== first.leader).sort((a, b) => member(s, b).stats.lead - member(s, a).stats.lead);
    const n = Math.min(4, leadCap(member(s, rest[0]!).stats.lead), first.members.length - 1);
    if (!newTeam(s, first.id, rest.slice(0, n)).ok) break;
  }

  let highest = alt(s.bc);
  let end: TozanRow['end'] = 'stuck';
  while (!s.ended) {
    settle();
    const d = day(s.min);
    const people = s.teams.flatMap((t) => teamMembers(s, t)).filter((x) => !x.out);
    if (!quit && !s.summits.length) {
      const bcPack = (at(s.bc)?.pack ?? 0) * MEALS_PER_PACK + (at(s.bc)?.meal ?? 0);
      const all = bcPack + camps.reduce((a, c1) => a + (at(c1)?.pack ?? 0) * MEALS_PER_PACK, 0);
      if (all < people.length * 2 * 4 || bcPack < people.length * 2) quit = 'food';
      if (people.length < 3) quit = 'people';
      else if (d >= LAST_DAY) quit = 'days';
    }
    s.teams.slice().forEach((t, i) => s.teams.includes(t) && decide(t, i));
    settle();
    const tidy = !careful || quit === 'people' || s.camps.length === 1 || (doneDay > 0 && d > doneDay + 14);
    if ((quit || s.summits.length) && (tidy || !people.some((x) => !x.out)) && s.teams.every((t) => (!t.on && t.at === s.bc && !t.order) || teamMembers(s, t).every((x) => x.out))) {
      const r = withdraw(s);
      if (!r.ok) failures.push(`撤収できない: ${r.why}`);
      else end = s.summits.length ? 'summit' : quit!;
      break;
    }
    if (d >= HARD_DAY) break;
    const before = s.min;
    if (!tick(s) || s.min <= before) {
      failures.push('時計が進まない');
      break;
    }
    for (const t of s.teams) {
      if (t.lost && !wasLost.has(t.id)) losts++;
      if (t.lost) wasLost.add(t.id);
      else wasLost.delete(t.id);
      highest = Math.max(highest, alt(t.at));
    }
    for (const x of s.members) {
      const w = worst.get(x.id) ?? { fb: 0, ams: 0 };
      worst.set(x.id, { fb: Math.max(w.fb, x.fbLv), ams: Math.max(w.ams, x.ams) });
    }
    if (tod(s.min) === 0) check();
  }
  check();
  // 同じ時刻に同じ災害が複数の隊に起きたら1回と数える
  const seen = new Set<string>();
  for (const l of s.log) for (const k of ['滑落', '雪崩', '落石'] as const) if (l.text.includes(`: ${k}(`) && !seen.has(k + l.min)) {
    seen.add(k + l.min);
    count[k]++;
  }
  const w = [...worst.values()];
  return {
    failures: [...new Set(failures)],
    state: s,
    row: {
      mountain: m.name,
      bc: pointOf(m, c.bc).name!,
      route: route.name,
      month: c.month,
      style,
      seed: c.seed,
      summit: s.summits.length > 0,
      summitDay: s.summits.length ? day(s.summits[0]!.min) : 0,
      days: day(s.min),
      highest,
      people: s.members.length,
      out: s.members.filter((x) => x.out).length,
      hospital: s.members.filter((x) => x.left === 'hospital').length,
      slips: count.滑落,
      avalanches: count.雪崩,
      rocks: count.落石,
      losts,
      frost2: w.filter((x) => x.fb >= 2).length,
      ams2: w.filter((x) => x.ams >= 2).length,
      stranded,
      heavy,
      garbageKg: s.ended?.garbageKg ?? -1,
      surplusKg: s.ended?.surplusKg ?? -1,
      end,
    },
  };
}
