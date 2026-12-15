/**
 * D 登山 v3a の自動プレイボット(画面なし)。
 * idle: 何もしない / careful: 南の雪稜を探査→確定→工作し、キャンプを2つ張り、荷を上げ、アタックして、回収・撤去して撤収する
 */
import {
  EDGE_KIT,
  X_ITEMS,
  answerDusk,
  orderOpen,
  edgeKitNeed,
  X_ITEM_KG,
  confirmEdge,
  createExpedition,
  edge,
  edgeBetween,
  finishX,
  newTeam,
  node,
  orderAttack,
  orderCollect,
  orderMove,
  orderPitch,
  orderScout,
  orderStrike,
  orderWork,
  setHome,
  startExpedition,
  suggestBuyX,
  teamCap,
  teamKg,
  tickX,
  transfer,
  xLedgerGap,
  type XItem,
  type XState,
  type XTeam,
} from '../../src/expedition';

export type XBot = 'idle' | 'careful';
const ROUTE = ['BC', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'S'];
const CAMPS = ['n3', 'n5'];

const idle = (t: XTeam) => t.at !== null && t.order === null && t.busy === 0 && !(t.eating ?? 0);
const free = (s: XState, t: XTeam) => teamCap(s, t) - teamKg(t);
function take(s: XState, t: XTeam, item: XItem, want: number): void {
  if (!t.at) return;
  const have = s.nodes[t.at]!.stock[item];
  const fit = Math.floor(free(s, t) / X_ITEM_KG[item]);
  const n = Math.min(have, want, fit);
  if (n > 0) transfer(s, t.id, item, n);
}
function dropAll(s: XState, t: XTeam, keep: Partial<Record<XItem, number>> = {}): void {
  for (const k of X_ITEMS) {
    const n = t.load[k] - (keep[k] ?? 0);
    if (n > 0) transfer(s, t.id, k, -n);
  }
}
/** 携帯食料を want 個持つ。足りなければ地点の携帯食料を取り、それも足りなければパックを開ける(開けたら true) */
function meals(s: XState, t: XTeam, want: number): boolean {
  if (!t.at || t.load.meal >= want) return false;
  take(s, t, 'meal', want - t.load.meal);
  if (t.load.meal >= want) return false;
  if (s.nodes[t.at]!.stock.pack > 0) return orderOpen(s, t.id, 'node').ok;
  if (t.load.pack > 0) return orderOpen(s, t.id, 'load').ok;
  return false;
}
const minHp = (s: XState, t: XTeam) => Math.min(...t.members.map((id) => s.members.find((m) => m.id === id)!.hp));

/** 最初の「工作が終わっていない道」の下の地点の番号(全部終わっていれば -1) */
function frontIndex(s: XState): number {
  for (let i = 0; i < ROUTE.length - 1; i++) {
    const es = s.edges[edgeBetween(s, ROUTE[i]!, ROUTE[i + 1]!)!.id]!;
    if (!(es.know === 'confirmed' && es.prog >= 1)) return i;
  }
  return -1;
}
/** 泊まれる地点(BC かテントのある所)で一番高い、front 以下の地点 */
function baseCamp(s: XState, upto: number): string {
  for (let i = Math.min(upto, ROUTE.length - 1); i >= 0; i--) {
    const n = ROUTE[i]!;
    if (n === 'BC' || s.nodes[n]!.tents > 0) return n;
  }
  return 'BC';
}
const late = (s: XState) => s.min % 1440 >= 14 * 60;
const rest = new Set<string>();
/** 疲れたら泊まれる所で休む。休んでいるあいだは true */
function tired(s: XState, t: XTeam, home: string): boolean {
  const hp = minHp(s, t);
  if (hp < 45) rest.add(t.id);
  if (hp > 80) rest.delete(t.id);
  if (!rest.has(t.id)) return false;
  const at = t.at!;
  const food = t.load.meal + t.load.pack + s.nodes[at]!.stock.meal + s.nodes[at]!.stock.pack;
  // 食べる物がない所では休めない → BC へ下りる
  if (at !== 'BC' && food === 0) orderMove(s, t.id, 'BC');
  else if (at !== 'BC' && s.nodes[at]!.tents === 0) orderMove(s, t.id, home);
  return true;
}

/** 先頭の隊: ルートを延ばす */
function lead(s: XState, t: XTeam, mem: { summitDone: boolean }): void {
  const at = t.at!;
  const fi = frontIndex(s);
  const home = baseCamp(s, fi < 0 ? ROUTE.length - 2 : fi);
  // 一番高いキャンプを帰還先にする(夕方に撤退すると、そこへ戻る)
  if (at === home) setHome(s, t.id);
  if (tired(s, t, home)) return;
  if (meals(s, t, t.members.length * 3)) return;
  if (fi < 0) {
    // ルートができた → 一番高いキャンプからアタック
    if (mem.summitDone) return;
    if (at !== home) {
      if (!late(s)) orderMove(s, t.id, home);
      return;
    }
    if (minHp(s, t) > 70 && s.min % 1440 < 8 * 60) {
      dropAll(s, t, { meal: t.members.length * 2 });
      orderAttack(s, t.id);
    }
    return;
  }
  const a = ROUTE[fi]!;
  const b = ROUTE[fi + 1]!;
  const e = edgeBetween(s, a, b)!;
  const es = s.edges[e.id]!;
  if (es.know === 'scouted') confirmEdge(s, e.id);
  if (late(s)) {
    if (at !== home && s.nodes[at]!.tents === 0 && at !== 'BC') orderMove(s, t.id, home);
    return;
  }
  if (es.know === 'unknown') {
    if (at === a) orderScout(s, t.id, b);
    else orderMove(s, t.id, a);
    return;
  }
  const kit = EDGE_KIT[e.kind];
  take(s, t, kit, edgeKitNeed(s, e) - s.edges[e.id]!.kits - t.load[kit]);
  if (t.load[kit] <= 0) {
    // 道具のある地点(front 以下)へ取りに行く
    const src = ROUTE.slice(0, fi + 1).reverse().find((n) => s.nodes[n]!.stock[kit] > 0);
    if (src && src !== at) orderMove(s, t.id, src);
    return;
  }
  if (at === a) orderWork(s, t.id, b);
  else orderMove(s, t.id, a);
}

/** 荷上げの隊: BC から、front 以下で一番高いキャンプ(予定地)へ運ぶ */
function carrier(s: XState, t: XTeam): void {
  const at = t.at!;
  const fi = frontIndex(s);
  const upto = fi < 0 ? ROUTE.length - 2 : fi;
  const reach = CAMPS.filter((c) => ROUTE.indexOf(c) <= upto);
  const target = reach.find((c) => s.nodes[c]!.tents < 2) ?? reach[reach.length - 1];
  if (tired(s, t, baseCamp(s, ROUTE.indexOf(at)))) return;
  if (!target) return;
  if (at === 'BC') {
    if (late(s)) return;
    dropAll(s, t);
    if (meals(s, t, t.members.length * 2)) return;
    take(s, t, 'tent', Math.max(0, 2 - s.nodes[target]!.tents));
    // 残りの道の工作に要る道具
    let rope = 0;
    let wall = 0;
    for (let i = Math.max(fi, 0); fi >= 0 && i < ROUTE.length - 1; i++) {
      const e = edgeBetween(s, ROUTE[i]!, ROUTE[i + 1]!)!;
      const need = Math.max(0, edgeKitNeed(s, e) - s.edges[e.id]!.kits);
      if (EDGE_KIT[e.kind] === 'rope') rope += need;
      else wall += need;
    }
    const above = (k: 'rope' | 'wall') => ROUTE.slice(1).reduce((x, n) => x + s.nodes[n]!.stock[k], 0) + s.teams.reduce((x, o) => x + (o === t ? 0 : o.load[k]), 0);
    take(s, t, 'wall', wall - above('wall'));
    take(s, t, 'rope', rope - above('rope'));
    const upFood = ROUTE.slice(1).reduce((x, n) => x + s.nodes[n]!.stock.pack * 10 + s.nodes[n]!.stock.meal, 0);
    if (upFood < 80) take(s, t, 'pack', 99);
    if (teamKg(t) > 0) orderMove(s, t.id, target);
    return;
  }
  if (at === target) {
    if (t.load.tent > 0 && s.nodes[at]!.tents < node(s, at).campMax) {
      orderPitch(s, t.id);
      return;
    }
    // 上のキャンプでは、置いたパックを開けておく(待機中の隊はキャンプの携帯食料を食べる)
    dropAll(s, t, { meal: t.members.length * 2 });
    if (s.nodes[at]!.stock.meal < 12 && s.nodes[at]!.stock.pack > 0) {
      orderOpen(s, t.id, 'node');
      return;
    }
    if (!late(s) || s.nodes[at]!.tents === 0) orderMove(s, t.id, 'BC');
    return;
  }
  orderMove(s, t.id, target);
}

/** 撤収: 上から順に、道具を回収し、テントをたたみ、置いた物を持って下る */
function withdraw(s: XState, t: XTeam): void {
  const at = t.at!;
  const i = ROUTE.indexOf(at);
  if (at === 'BC') {
    dropAll(s, t);
    if (late(s)) return;
    // まだ山に物が残っていれば、残っている一番上の地点へ取りに行く(ほかの隊が向かっていない所)
    const left = (k: number) => {
      const n = ROUTE[k]!;
      const e = k > 0 ? edgeBetween(s, ROUTE[k - 1]!, n) : undefined;
      return s.nodes[n]!.tents > 0 || Object.values(s.nodes[n]!.stock).some((v) => v > 0) || (!!e && s.edges[e.id]!.kits > 0);
    };
    for (let k = ROUTE.length - 1; k > 0; k--) {
      if (!left(k)) continue;
      if (s.teams.some((o) => o !== t && o.order?.kind === 'move' && o.order.to === ROUTE[k])) continue;
      if (meals(s, t, t.members.length * 2)) return;
      orderMove(s, t.id, ROUTE[k]!);
      return;
    }
    return;
  }
  if (s.nodes[at]!.tents > 0 && free(s, t) >= X_ITEM_KG.tent) {
    orderStrike(s, t.id);
    return;
  }
  for (const k of ['tent', 'wall', 'rope', 'level', 'oxy', 'pack', 'meal'] as XItem[]) take(s, t, k, 99);
  const below = i > 0 ? ROUTE[i - 1]! : 'BC';
  const e = edgeBetween(s, at, below);
  if (e && s.edges[e.id]!.kits > 0 && free(s, t) >= X_ITEM_KG[EDGE_KIT[e.kind]]) orderCollect(s, t.id, below);
  else orderMove(s, t.id, i > 0 ? below : 'BC');
}

/** 負の数になった物資があれば、その場所を返す */
export function negatives(s: XState): string {
  const bad: string[] = [];
  for (const n of s.mountain.nodes) {
    const st = s.nodes[n.id]!;
    for (const [k, v] of Object.entries(st.stock)) if (v < 0) bad.push(`${n.id}.${k}=${v}`);
    if (st.tents < 0) bad.push(`${n.id}.tents=${st.tents}`);
  }
  for (const t of s.teams) for (const [k, v] of Object.entries(t.load)) if (v < 0) bad.push(`${t.id}.${k}=${v}`);
  for (const e of s.mountain.edges) if (s.edges[e.id]!.kits < 0) bad.push(`${e.id}.kits`);
  return bad.join(' ');
}

export interface XBotResult {
  summit: boolean;
  days: number;
  garbageKg: number;
  surplusKg: number;
  sponsorCut: number;
  gone: number;
  ledgerOk: boolean;
  ticks: number;
}

export function playX(seed: number, bot: XBot, trace = false): XBotResult {
  const s = createExpedition(seed);
  const buy = suggestBuyX(s);
  startExpedition(s, buy);
  let ledgerOk = true;
  let ticks = 0;
  const mem = { summitDone: false };
  if (bot === 'careful') {
    const ms = [...s.members].sort((a, b) => b.stats.climb + b.stats.wall - (a.stats.climb + a.stats.wall));
    newTeam(s, 't1', ms.slice(4).map((m) => m.id));
    const t1 = s.teams[0]!;
    take(s, t1, 'rope', 3);
  }
  let phase: 'up' | 'down' = 'up';
  while (s.phase === 'run' && ticks < 60 * 144) {
    tickX(s);
    ticks++;
    const g = xLedgerGap(s);
    if (Object.values(g).some((v) => v !== 0)) {
      if (ledgerOk && trace) console.log(`d${Math.floor(s.min / 1440) + 1}: 帳簿のずれ ${JSON.stringify(g)}`);
      ledgerOk = false;
    }
    const neg = negatives(s);
    if (neg) {
      if (ledgerOk && trace) console.log(`d${Math.floor(s.min / 1440) + 1} ${s.min % 1440}: 負の数 ${neg}`);
      ledgerOk = false;
    }
    if (bot === 'idle' || s.phase !== 'run') continue;
    // 夕方の「引き上げたい」: 工作・探査は撤退、移動・回収は強行
    for (const id of [...(s.asks ?? [])]) {
      const t = s.teams.find((x) => x.id === id)!;
      answerDusk(s, id, t.order?.kind === 'move' || t.order?.kind === 'collect' ? 'push' : 'retreat');
    }
    const hm = s.min % 1440;
    if (trace && hm === 17 * 60) {
      const es = ROUTE.slice(0, -1).map((n, k) => { const e = s.edges[edgeBetween(s, n, ROUTE[k + 1]!)!.id]!; return e.know.charAt(0) + Math.round(e.prog * 100); }).join(' ');
      const ts = s.teams.map((t) => `${t.id}@${t.at ?? t.pos?.edge + ':' + t.pos?.t.toFixed(2)} hp${Math.round(Math.min(...t.members.map((id) => s.members.find((m) => m.id === id)!.hp)))} kg${teamKg(t)}/${teamCap(s, t)} ${t.doing} L${JSON.stringify(t.load)}`).join(' | ');
      console.log(`d${Math.floor(s.min / 1440) + 1} ${s.weather[Math.floor(s.min / 1440)]} [${es}] tents ${CAMPS.map((c) => s.nodes[c]!.tents)} BC${JSON.stringify(s.nodes.BC!.stock)} :: ${ts}`);
    }
    if (hm < 6 * 60 || hm >= 16 * 60) continue;
    if (s.members.some((m) => m.summit)) mem.summitDone = true;
    const daysLeft = s.mountain.days - Math.floor(s.min / 1440);
    if (phase === 'up' && (mem.summitDone || daysLeft <= 9)) phase = 'down';
    for (const t of [...s.teams]) {
      // 道の途中で止まった隊(朝のビバーク明けなど)は、下の地点へ戻す
      if (t.pos && !t.order && !t.busy && !(t.eating ?? 0)) {
        orderMove(s, t.id, t.pos.from);
        continue;
      }
      if (!idle(t)) continue;
      // テントのある地点で待つ隊のために、携帯食料が少なければパックを開けておく
      if (t.at && (t.at === 'BC' || s.nodes[t.at]!.tents > 0) && s.nodes[t.at]!.stock.meal < s.members.length && s.nodes[t.at]!.stock.pack > 0) {
        orderOpen(s, t.id, 'node');
        continue;
      }
      // 自分の荷に携帯食料がなく、腹が減っていればパックを開ける
      if (t.load.meal < t.members.length && t.load.pack > 0 && t.members.some((id) => s.members.find((m) => m.id === id)!.full < 60)) {
        orderOpen(s, t.id, 'load');
        continue;
      }
      if (phase === 'down') withdraw(s, t);
      else if (t.id === 't1') lead(s, t, mem);
      else carrier(s, t);
    }
    if (phase === 'down' && s.teams.every((t) => t.at === 'BC' && idle(t))) {
      const left = ROUTE.some((n) => n !== 'BC' && (s.nodes[n]!.tents > 0 || Object.values(s.nodes[n]!.stock).some((v) => v > 0))) || s.mountain.edges.some((e) => s.edges[e.id]!.kits > 0);
      if (!left || daysLeft <= 1) finishX(s);
    }
  }
  if (s.phase === 'run') finishX(s, true);
  const r = s.result!;
  void edge;
  return { summit: r.summit, days: r.days, garbageKg: r.garbageKg, surplusKg: r.surplusKg, sponsorCut: r.sponsorCut, gone: r.gone.length, ledgerOk, ticks };
}
