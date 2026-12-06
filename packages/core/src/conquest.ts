/**
 * 国盗り兵站(試作)。戦は自動。プレイヤーは本城・砦・陣を選んで、運ぶ・築く・雇うなどを指図する。
 * 国は左(本城)から右(敵城)へ一列に並ぶ。軍勢は毎月となりの国を攻め、勝つと前線が右へ進む。
 * 勝つほど前線が遠くなり、補給が苦しくなる。運ぶ人足も往復の道中で食べる。
 * 敵は翌月に襲う道を先に知らせる(予告)。陣の米が1か月分に足りないと総崩れ(負け)。
 * 描画は知らない。同じシードなら同じ展開になる。
 */
import { Rng } from './rng';

export interface CqRules {
  /** 国の数(0 = 本城の国、cols-1 = 敵城の国) */
  cols: number;
  troops: number;
  /** 兵1人が1か月に食べる米 */
  troopEat: number;
  porters: number;
  /** 1回の運搬に使う人足と、運ぶ米 */
  batch: number;
  carry: number;
  /** 人足1人が1か月に食べる米 */
  porterEat: number;
  hireCost: number;
  maxPorters: number;
  /** 護衛に出せる本城の兵と、1回の護衛に要る兵 */
  garrison: number;
  escort: number;
  /** 砦・出城・支城: 築く(上げる)のに要る米・人足・月数と、蓄えられる量 */
  fortRice: [number, number, number];
  fortPorters: [number, number, number];
  fortMonths: [number, number, number];
  fortCap: [number, number, number];
  homeRice: number;
  frontRice: number;
  /** 秋(harvestMonth 月)の年貢: 本城の分 + 取った国1つごと */
  harvest: number;
  harvestPerProvince: number;
  harvestMonth: number;
  /** 陣で近くの村から集める米と、その負担(減点) */
  forage: number;
  forageBurden: number;
  /** 勝率: 基本 + 兵1人ごと。敵城では下がる */
  winBase: number;
  winPerTroop: number;
  castlePenalty: number;
  loseTroops: number;
  /** 襲撃: 予告の出る確率と、護衛なしで失う割合 */
  raidChance: number;
  raidLoss: number;
  startMonth: number;
  maxMonths: number;
}

export const CQ_RULES: CqRules = {
  cols: 9,
  troops: 300,
  troopEat: 0.1,
  porters: 100,
  batch: 20,
  carry: 60,
  porterEat: 0.25,
  hireCost: 40,
  maxPorters: 200,
  garrison: 60,
  escort: 30,
  fortRice: [40, 80, 160],
  fortPorters: [20, 30, 40],
  fortMonths: [1, 2, 2],
  fortCap: [120, 240, 480],
  homeRice: 800,
  frontRice: 60,
  harvest: 400,
  harvestPerProvince: 60,
  harvestMonth: 9,
  forage: 30,
  forageBurden: 30,
  winBase: 0.6,
  winPerTroop: 0,
  castlePenalty: 0.2,
  loseTroops: 20,
  raidChance: 0.4,
  raidLoss: 0.5,
  startMonth: 4,
  maxMonths: 30,
};

export const FORT_NAMES = ['砦', '出城', '支城'] as const;

export interface CqFort {
  /** 0=砦 1=出城 2=支城 */
  rank: number;
  stock: number;
  /** 築いている・上げている最中なら、できあがる月 */
  buildingUntil: number | null;
}

/** 拠点の呼び名: home=本城、front=陣、fort:列番号、prov:列番号(砦のない自分の国) */
export type CqRef = 'home' | 'front' | `fort:${number}` | `prov:${number}`;

export interface CqConvoy {
  from: CqRef;
  to: CqRef;
  /** 道の両端の列 */
  a: number;
  b: number;
  rice: number;
  arrive: number;
  escorted: boolean;
}

export interface CqRaid {
  a: number;
  b: number;
  month: number;
}

export type CqOutcome = 'playing' | 'won' | 'lost';

export interface CqState {
  rules: CqRules;
  seed: number;
  rng: Rng;
  /** 始めからの月(0 = 1年目の startMonth 月) */
  month: number;
  front: number;
  troops: number;
  porters: number;
  /** 出ている人足・兵(戻る月ごと) */
  busyPorters: { n: number; until: number }[];
  busySoldiers: { n: number; until: number }[];
  homeRice: number;
  frontRice: number;
  forts: Record<number, CqFort>;
  convoys: CqConvoy[];
  raid: CqRaid | null;
  burden: number;
  outcome: CqOutcome;
  /** 負けた理由 */
  reason: string;
  log: { month: number; text: string }[];
  /** 米の帳簿(合計が合うかの確かめ用) */
  ledger: { start: number; gained: number; eaten: number; lost: number; spent: number };
}

export function createConquest(seed: number, rules: CqRules = CQ_RULES): CqState {
  const s: CqState = {
    rules,
    seed,
    rng: new Rng(seed),
    month: 0,
    front: 1,
    troops: rules.troops,
    porters: rules.porters,
    busyPorters: [],
    busySoldiers: [],
    homeRice: rules.homeRice,
    frontRice: rules.frontRice,
    forts: {},
    convoys: [],
    raid: null,
    burden: 0,
    outcome: 'playing',
    reason: '',
    log: [],
    ledger: { start: rules.homeRice + rules.frontRice, gained: 0, eaten: 0, lost: 0, spent: 0 },
  };
  announceRaid(s);
  return s;
}

const log = (s: CqState, text: string) => s.log.push({ month: s.month, text });

/** 暦(年・月・季節) */
export function cqCalendar(s: CqState): { year: number; month: number; season: string } {
  const m = s.rules.startMonth - 1 + s.month;
  const month = (m % 12) + 1;
  const season = month >= 3 && month <= 5 ? '春' : month >= 6 && month <= 8 ? '夏' : month >= 9 && month <= 11 ? '秋' : '冬';
  return { year: Math.floor(m / 12) + 1, month, season };
}

export const cqArmyEat = (s: CqState): number => s.troops * s.rules.troopEat;
export const cqFreePorters = (s: CqState): number => s.porters - s.busyPorters.reduce((a, b) => a + b.n, 0);
export const cqFreeSoldiers = (s: CqState): number => s.rules.garrison - s.busySoldiers.reduce((a, b) => a + b.n, 0);

/** 補給の列: 本城 → できあがった砦(列順) → 陣 */
export function cqChain(s: CqState): { ref: CqRef; col: number }[] {
  const forts = Object.entries(s.forts)
    .map(([c, f]) => ({ col: Number(c), f }))
    // 築いている最中の砦(はじめの普請)はまだ使えない。格上げの最中は使える
    .filter((x) => x.col > 0 && x.col < s.front && !(x.f.rank === 0 && x.f.buildingUntil !== null))
    .sort((a, b) => a.col - b.col)
    .map((x) => ({ ref: `fort:${x.col}` as CqRef, col: x.col }));
  return [{ ref: 'home', col: 0 }, ...forts, { ref: 'front', col: s.front }];
}

export function cqCol(s: CqState, ref: CqRef): number {
  if (ref === 'home') return 0;
  if (ref === 'front') return s.front;
  return Number(ref.split(':')[1]);
}

function stockOf(s: CqState, ref: CqRef): number {
  if (ref === 'home') return s.homeRice;
  if (ref === 'front') return s.frontRice;
  return s.forts[cqCol(s, ref)]?.stock ?? 0;
}

function addStock(s: CqState, ref: CqRef, v: number): number {
  if (ref === 'home') {
    s.homeRice += v;
    return v;
  }
  if (ref === 'front') {
    s.frontRice += v;
    return v;
  }
  const f = s.forts[cqCol(s, ref)];
  if (!f) return 0;
  const cap = s.rules.fortCap[f.rank]!;
  const put = Math.min(v, cap - f.stock);
  f.stock += put;
  return put;
}

/** 道の月数(1国ごとに1か月) */
export const cqTravel = (from: number, to: number): number => Math.max(1, Math.abs(to - from));

/** 軍が攻めるのに要る陣の米(食べたあとに何か月分残っていればよいか) */
export const CQ_ATTACK_MONTHS = 1;

/** 軍が前へ進むときに持っていける米(何か月分) */
export const CQ_ARMY_CARRY_MONTHS = 3;

/** 冬(12〜2月)は雪で攻めない */
export function cqWinter(s: CqState): boolean {
  const m = cqCalendar(s).month;
  return m === 12 || m <= 2;
}

/** 今月、軍が攻めるか。攻めないならそのわけ */
export function cqWillAttack(s: CqState): { ok: boolean; why?: string } {
  if (cqWinter(s)) return { ok: false, why: '冬は攻めない' };
  if (s.frontRice - cqArmyEat(s) < cqArmyEat(s) * CQ_ATTACK_MONTHS) return { ok: false, why: `陣の米が${CQ_ATTACK_MONTHS + 1}か月分ないと動けない` };
  return { ok: true };
}

/** 1回運んだときに着く米(人足は往復の分を食べる) */
export function cqDelivered(s: CqState, from: CqRef, to: CqRef): number {
  const t = cqTravel(cqCol(s, from), cqCol(s, to));
  return Math.max(0, s.rules.carry - s.rules.batch * s.rules.porterEat * t * 2);
}

const overlaps = (a1: number, b1: number, a2: number, b2: number) => Math.min(b1, b2) > Math.max(a1, a2);

export interface CqCost {
  rice?: number;
  porters?: number;
  soldiers?: number;
  months?: number;
}

export interface CqAction {
  id: string;
  label: string;
  /** 結果(短く) */
  effect: string;
  cost: CqCost;
  disabled: boolean;
  /** 押せないわけ(短く) */
  why?: string;
  /** 予告された襲撃への備えになる行動 */
  counter?: boolean;
}

/** その拠点でできる行動の一覧 */
export function cqActions(s: CqState, ref: CqRef): CqAction[] {
  if (s.outcome !== 'playing') return [];
  const R = s.rules;
  const out: CqAction[] = [];
  const chain = cqChain(s);
  const here = cqCol(s, ref);
  const freeP = cqFreePorters(s);
  const freeS = cqFreeSoldiers(s);
  const check = (a: Omit<CqAction, 'disabled' | 'why'>, extra?: string): CqAction => {
    const c = a.cost;
    let why = extra;
    if (!why && (c.rice ?? 0) > stockOf(s, ref === 'front' || ref.startsWith('prov') ? 'home' : ref)) why = '米が足りない';
    if (!why && (c.porters ?? 0) > freeP) why = '人足が足りない';
    if (!why && (c.soldiers ?? 0) > freeS) why = '兵が足りない';
    return { ...a, disabled: !!why, why };
  };
  // 運ぶ: 列で自分より先の拠点へ
  const inChain = chain.find((x) => x.ref === ref);
  if (inChain && ref !== 'front') {
    for (const dst of chain.filter((x) => x.col > here)) {
      const got = cqDelivered(s, ref, dst.ref);
      const t = cqTravel(here, dst.col);
      const name = dst.ref === 'front' ? '陣' : FORT_NAMES[s.forts[dst.col]!.rank];
      const unit = dst.ref === 'front' ? `陣 +${fmtMonths(got / cqArmyEat(s))}か月` : `${name} +${got}`;
      const raided = s.raid && overlaps(here, dst.col, s.raid.a, s.raid.b);
      const base = { cost: { rice: R.carry, porters: R.batch, months: t } };
      out.push(
        check(
          { id: `send:${dst.ref}`, label: `${name}へ運ぶ`, effect: raided ? `${unit}(襲われると半分)` : unit, ...base },
          got <= 0 ? '遠すぎて届かない' : undefined,
        ),
      );
      if (raided) {
        out.push(
          check(
            { id: `escort:${dst.ref}`, label: `護衛して${name}へ`, effect: unit, cost: { ...base.cost, soldiers: R.escort }, counter: true },
            got <= 0 ? '遠すぎて届かない' : undefined,
          ),
        );
      }
    }
  }
  if (ref === 'home') {
    out.push(
      check(
        { id: 'hire', label: '人足を雇う', effect: `人足 +${R.batch}`, cost: { rice: R.hireCost } },
        s.porters + R.batch > R.maxPorters ? 'これ以上雇えない' : undefined,
      ),
    );
  }
  if (ref.startsWith('fort:')) {
    const f = s.forts[here]!;
    if (f.buildingUntil !== null) out.push({ id: 'wait', label: '普請中', effect: `あと${f.buildingUntil - s.month}か月`, cost: {}, disabled: true });
    else if (f.rank < 2) {
      const r = f.rank + 1;
      out.push(
        check({
          id: `upgrade:${here}`,
          label: `${FORT_NAMES[r]}にする`,
          effect: `蓄え ${R.fortCap[r]}`,
          cost: { rice: R.fortRice[r], porters: R.fortPorters[r], months: R.fortMonths[r] },
        }),
      );
    }
  }
  if (ref.startsWith('prov:') && here > 0 && here < s.front && !s.forts[here]) {
    out.push(
      check({
        id: `build:${here}`,
        label: '砦を築く',
        effect: `蓄え ${R.fortCap[0]}`,
        cost: { rice: R.fortRice[0], porters: R.fortPorters[0], months: R.fortMonths[0] },
      }),
    );
  }
  if (ref === 'front') {
    out.push({ id: 'forage', label: '村から集める', effect: `陣 +${fmtMonths(R.forage / cqArmyEat(s))}か月・負担+${R.forageBurden}`, cost: {}, disabled: false });
  }
  return out;
}

const fmtMonths = (m: number) => (Math.round(m * 10) / 10).toString();

function useStock(s: CqState, ref: CqRef, v: number): void {
  if (ref === 'home') s.homeRice -= v;
  else if (ref === 'front') s.frontRice -= v;
  else s.forts[cqCol(s, ref)]!.stock -= v;
}

/** 行動する */
export function cqDo(s: CqState, ref: CqRef, id: string): { ok: boolean; error?: string } {
  const a = cqActions(s, ref).find((x) => x.id === id);
  if (!a) return { ok: false, error: 'その行動はない' };
  if (a.disabled) return { ok: false, error: a.why ?? '今はできない' };
  const R = s.rules;
  const [kind, arg] = id.split(/:(.*)/) as [string, string | undefined];
  if (kind === 'send' || kind === 'escort') {
    const to = arg as CqRef;
    const t = cqTravel(cqCol(s, ref), cqCol(s, to));
    // 人足が往復で食べる分は、出発するときの米から出す(帳簿では「食べた」に入れる)
    const got = cqDelivered(s, ref, to);
    useStock(s, ref, R.carry);
    s.ledger.eaten += R.carry - got;
    s.busyPorters.push({ n: R.batch, until: s.month + t * 2 });
    if (kind === 'escort') s.busySoldiers.push({ n: R.escort, until: s.month + t * 2 });
    s.convoys.push({ from: ref, to, a: cqCol(s, ref), b: cqCol(s, to), rice: got, arrive: s.month + t, escorted: kind === 'escort' });
  } else if (kind === 'hire') {
    s.homeRice -= R.hireCost;
    s.ledger.spent += R.hireCost;
    s.porters += R.batch;
  } else if (kind === 'build' || kind === 'upgrade') {
    const col = Number(arg);
    const r = kind === 'build' ? 0 : s.forts[col]!.rank + 1;
    s.homeRice -= R.fortRice[r]!;
    s.ledger.spent += R.fortRice[r]!;
    s.busyPorters.push({ n: R.fortPorters[r]!, until: s.month + R.fortMonths[r]! });
    if (kind === 'build') s.forts[col] = { rank: 0, stock: 0, buildingUntil: s.month + R.fortMonths[0] };
    else {
      s.forts[col]!.rank = r;
      s.forts[col]!.buildingUntil = s.month + R.fortMonths[r]!;
    }
  } else if (kind === 'forage') {
    s.frontRice += R.forage;
    s.ledger.gained += R.forage;
    s.burden += R.forageBurden;
  }
  return { ok: true };
}

/** 攻めたときの勝率(敵城では下がる) */
export function cqWinChance(s: CqState): number {
  const R = s.rules;
  let p = R.winBase + s.troops * R.winPerTroop;
  if (s.front + 1 >= R.cols - 1) p -= R.castlePenalty;
  return Math.max(0.05, Math.min(0.9, p));
}

/** 何もしなければ来月の陣の米(着く荷・襲撃・食べる分を入れた見込み) */
export function cqForecast(s: CqState): { now: number; next: number; nowMonths: number; nextMonths: number } {
  const eat = cqArmyEat(s);
  let next = s.frontRice - eat;
  for (const c of s.convoys) {
    if (c.to !== 'front' || c.arrive !== s.month + 1) continue;
    const hit = s.raid && s.raid.month === s.month + 1 && !c.escorted && overlaps(c.a, c.b, s.raid.a, s.raid.b);
    next += hit ? c.rice * (1 - s.rules.raidLoss) : c.rice;
  }
  return { now: s.frontRice, next, nowMonths: s.frontRice / eat, nextMonths: Math.max(0, next) / eat };
}

function announceRaid(s: CqState): void {
  s.raid = null;
  const chain = cqChain(s);
  if (s.rng.next() >= s.rules.raidChance) return;
  const i = s.rng.int(0, chain.length - 2);
  s.raid = { a: chain[i]!.col, b: chain[i + 1]!.col, month: s.month + 1 };
}

/** 月を進める */
export function cqAdvance(s: CqState): void {
  if (s.outcome !== 'playing') return;
  const R = s.rules;
  s.month++;
  // 1. 襲撃: 道の上にいる護衛なしの荷が半分になる
  if (s.raid && s.raid.month === s.month) {
    let lost = 0;
    for (const c of s.convoys) {
      if (c.escorted || !overlaps(c.a, c.b, s.raid.a, s.raid.b)) continue;
      const l = Math.round(c.rice * R.raidLoss);
      c.rice -= l;
      lost += l;
    }
    s.ledger.lost += lost;
    log(s, lost > 0 ? `敵が道を襲い、米${lost}を失った` : '敵が道を襲ったが、荷はなかった');
  }
  // 2. 荷が着く
  for (const c of s.convoys.filter((x) => x.arrive <= s.month)) {
    const put = c.to === 'front' || s.forts[cqCol(s, c.to)] ? addStock(s, c.to, c.rice) : 0;
    if (put < c.rice) s.ledger.lost += c.rice - put;
  }
  s.convoys = s.convoys.filter((x) => x.arrive > s.month);
  // 3. 普請ができあがる・人足と兵が戻る
  for (const f of Object.values(s.forts)) if (f.buildingUntil !== null && f.buildingUntil <= s.month) f.buildingUntil = null;
  s.busyPorters = s.busyPorters.filter((x) => x.until > s.month);
  s.busySoldiers = s.busySoldiers.filter((x) => x.until > s.month);
  // 4. 兵が食べる。足りなければ総崩れ
  const eat = cqArmyEat(s);
  if (s.frontRice + 1e-9 < eat) {
    s.ledger.eaten += s.frontRice;
    s.frontRice = 0;
    s.outcome = 'lost';
    s.reason = '陣の兵糧が尽き、総崩れ';
    log(s, s.reason);
    return;
  }
  s.frontRice -= eat;
  s.ledger.eaten += eat;
  // 5. 戦(自動)。冬と、陣の米が足りないときは攻めない
  const p = cqWinChance(s);
  const target = s.front + 1;
  const go = cqWillAttack(s);
  if (!go.ok) {
    log(s, `軍は動かなかった(${go.why})`);
  } else if (s.rng.next() < p) {
    // 軍が持って進めるのは3か月分まで。残りは元の陣の跡に置く(砦がなければ砦として残る。蓄えを超えた分は失う)
    const carry = cqArmyEat(s) * CQ_ARMY_CARRY_MONTHS;
    const left = s.frontRice - carry;
    if (left > 1e-9) {
      s.frontRice = carry;
      const old = s.front;
      if (old > 0 && !s.forts[old]) s.forts[old] = { rank: 0, stock: 0, buildingUntil: null };
      const f = s.forts[old];
      const put = f ? Math.min(left, R.fortCap[f.rank]! - f.stock) : 0;
      if (f) f.stock += put;
      if (left - put > 1e-9) s.ledger.lost += left - put;
      log(s, `持ちきれない米${Math.round(left)}を陣の跡に置いた${left - put > 1e-9 ? `(${Math.round(left - put)}は置ききれず失った)` : ''}`);
    }
    s.front = target;
    if (target >= R.cols - 1) {
      s.outcome = 'won';
      log(s, '敵城が落ちた');
      return;
    }
    // 陣より後ろになった道を進む荷は、そのまま新しい陣へ向かう(届く量は変えない)
    log(s, '国を1つ取った');
  } else {
    s.troops = Math.max(0, s.troops - R.loseTroops);
    log(s, `攻めたが負けた(兵−${R.loseTroops})`);
    if (s.troops < 100) {
      s.outcome = 'lost';
      s.reason = '兵が減りすぎた';
      log(s, s.reason);
      return;
    }
  }
  // 6. 秋の年貢
  if (cqCalendar(s).month === R.harvestMonth) {
    const v = R.harvest + R.harvestPerProvince * s.front;
    s.homeRice += v;
    s.ledger.gained += v;
    log(s, `年貢 米${v}`);
  }
  if (s.month >= R.maxMonths) {
    s.outcome = 'lost';
    s.reason = '期限までに敵城を落とせなかった';
    log(s, s.reason);
    return;
  }
  // 7. 来月の襲撃の予告
  announceRaid(s);
}

export interface CqResult {
  won: boolean;
  months: number;
  burden: number;
  stars: number;
}

export function cqResult(s: CqState): CqResult {
  const won = s.outcome === 'won';
  // ★1: 勝つ ★2: 24か月以内 ★3: 20か月以内で、村の負担が60以下
  const stars = !won ? 0 : 1 + (s.month <= 24 ? 1 : 0) + (s.month <= 20 && s.burden <= 60 ? 1 : 0);
  return { won, months: s.month, burden: s.burden, stars };
}

/** 米の帳簿のずれ(本城+陣+砦+運搬中 = 最初+得た−食べた−失った−使った) */
export function cqLedgerGap(s: CqState): number {
  const held = s.homeRice + s.frontRice + Object.values(s.forts).reduce((a, f) => a + f.stock, 0) + s.convoys.reduce((a, c) => a + c.rice, 0);
  const L = s.ledger;
  return held - (L.start + L.gained - L.eaten - L.lost - L.spent);
}
