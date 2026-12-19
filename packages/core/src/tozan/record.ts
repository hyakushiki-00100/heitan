// D 登山(作り直し)第3期 3c: まとめ・表彰・評価・記録(S168・S169・S170・S240・S242・S243)。番号は docs/d-checklist.md。
// 手本で分かっているのは、まとめの項目(img116)、表彰の種類(img132〜136)、評価の8項目と15段階(ニコニコ大百科)、
// 記録の数(img138)と記録の種類(V2)まで。点の付け方・段階の境目・称号の名前と条件はすべて仮(自作)。
import { type TMountain, linkId, linkM, pointOf } from './map';
import { type Road, type RunState } from './run';

/** 作戦のまとめ(S240。手本 img116: BC・登攀高低差・ルート総距離・最高到達高度・登頂の成否・登頂隊員) */
export interface Summary {
  bcName: string;
  bcAlt: number;
  /** 登攀の高低差 = 最高到達 − BC の高さ(手本の例 7128−4318=2810) */
  climbM: number;
  /** 確定したルートの長さの合計(m)。同じつながりは1回だけ数える */
  routeM: number;
  highest: number;
  success: boolean;
  summiters: string[];
  members: string[];
}

/** 確定したルートの総距離(m)。開拓ルート距離(S168)にも使う */
export function confirmedM(m: TMountain, roads: Road[]): number {
  const byId = new Map(m.links.map((l) => [linkId(l), l]));
  const seen = new Set<string>();
  let sum = 0;
  for (const r of roads)
    if (r.confirmed)
      for (const id of r.links) {
        if (seen.has(id)) continue;
        seen.add(id);
        const l = byId.get(id);
        if (l) sum += linkM(m, l);
      }
  return Math.round(sum);
}

export function summaryOf(s: RunState): Summary {
  const bc = pointOf(s.mountain, s.bc);
  const ids = new Set(s.summits.flatMap((x) => x.members));
  // 登頂したなら頂上の高さ(隊員の high は歩いて更新されるが、念のため)
  const highest = Math.round(Math.max(bc.alt, ...s.members.map((m) => m.high), s.summits.length ? pointOf(s.mountain, s.mountain.summit).alt : 0));
  return {
    bcName: bc.name ?? s.bc,
    bcAlt: bc.alt,
    climbM: highest - bc.alt,
    routeM: confirmedM(s.mountain, s.roads),
    highest,
    success: s.summits.length > 0,
    summiters: s.members.filter((m) => ids.has(m.id)).map((m) => m.name),
    members: s.members.map((m) => m.name),
  };
}

/** 表彰(S242)。who が null なら隊への表彰 */
export interface Award {
  year: number;
  who: string | null;
  /** 隊員の id(隊への表彰は null) */
  id: string | null;
  name: string;
}

/**
 * その作戦の表彰(S242):
 * - 登頂した隊員に「(山)登頂」の記章(手本 img144 の山の記章)
 * - 酸素を一度も吸わずに登頂した隊員に「(山)無酸素登頂」(手本 img135)
 * - ゴミを全く残さずに登頂したら、隊に環境の表彰(手本 img132・img136)
 * 名前は自作。手本でほかにどんな賞があるか(img144「Great Wall」等の記章の条件)はわからない
 */
export function awardsOf(s: RunState, year: number): Award[] {
  if (!s.ended) return [];
  const ids = new Set(s.summits.flatMap((x) => x.members));
  const out: Award[] = [];
  for (const m of s.members) {
    if (!ids.has(m.id)) continue;
    out.push({ year, who: m.name, id: m.id, name: `${s.mountain.name} 登頂` });
    if (!m.oxyUsed) out.push({ year, who: m.name, id: m.id, name: `${s.mountain.name} 無酸素登頂` });
  }
  if (s.summits.length && s.ended.garbageKg === 0) out.push({ year, who: null, id: null, name: '山を汚さず登頂した隊への環境の表彰' });
  return out;
}

/** 新聞の切り抜き(S242「初登頂の新聞」・S170)。その山に隊として初めて登ったときに1枚(仮: 山ごと。ルートごとかはわからない) */
export interface Clip {
  year: number;
  month: number;
  text: string;
}

export function clipOf(s: RunState, year: number, firstTime: boolean): Clip | null {
  if (!firstTime || !s.summits.length) return null;
  const sm = summaryOf(s);
  return {
    year,
    month: s.month,
    text: `登山隊、${s.mountain.name}(${pointOf(s.mountain, s.mountain.summit).alt}m)に初登頂。${sm.bcName}から ${sm.routeM}m のルートを開き、${sm.summiters.join('・')}の${sm.summiters.length}人が頂上に立った`,
  };
}

/** 評価に使う1年分の数(campaign の YearRecord から渡す) */
export interface EvalYear {
  mountain: string;
  days: number;
  summits: number;
  participants: number;
  summitN: number;
  garbageKg: number;
  surplusKg: number;
  out: number;
  routeM: number;
}

/**
 * 隊の評価(S168・S169)。手本の8項目を点にして合計し、15段階にする。点の付け方はすべて仮:
 * | 項目 | 点 |
 * | アワード | 表彰1つ 0.5点、25点まで(年を重ねて溜まる) |
 * | 開拓ルート距離 | 山ごとのいちばん長い確定ルートの合計 1km 2点、20点まで(いくつもの山を開くと満点) |
 * | 作戦成功率 | 登頂した年 ÷ 作戦の回数 × 20 |
 * | 作戦成功者割合 | 登頂した人の延べ数 ÷ 参加した人の延べ数 × 20 |
 * | 作戦所要日数 | 登頂した作戦の平均日数。10日以下で10点、1日長いごとに −1(0点まで) |
 * | 平均ゴミ量 | 1kg ごとに −0.5(−20点まで) |
 * | 平均余剰物資量 | 100kg ごとに −0.5(−10点まで。手本の良い作戦の例 1302kg で −6.5) |
 * | 累積犠牲者 | 重傷で隊を去った人 1人 −8(下限なし) |
 * 段階 = 1 + 切り捨て(合計 ÷ 6.5)、1〜15。作戦がまだないと 1。1年目に8人全員が登頂する申し分ない作戦で 10 前後(仮)。
 * 「登頂できない人が出る(成功者割合)・ゴミを残す(平均ゴミ量)・犠牲者が出る(累積)と下がり、以降は回復が難しい」(S169)は、
 * 平均と累積で数えることで出る
 */
export const EVAL_RULES = {
  awardPt: 0.5,
  awardMax: 25,
  routePtPerKm: 2,
  routeMax: 20,
  successPt: 20,
  ratioPt: 20,
  daysBest: 10,
  daysMax: 10,
  garbagePerKg: 0.5,
  garbageMin: -20,
  surplusPer100: 0.5,
  surplusMin: -10,
  outPt: 8,
  perGrade: 6.5,
  grades: 15,
};

export interface Evaluation {
  grade: number;
  total: number;
  items: { name: string; value: string; pt: number }[];
}

export function evaluate(years: EvalYear[], awards: number): Evaluation {
  const R = EVAL_RULES;
  const n = years.length;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  if (!n) return { grade: 1, total: 0, items: [] };
  const longest = new Map<string, number>();
  for (const y of years) longest.set(y.mountain, Math.max(longest.get(y.mountain) ?? 0, y.routeM));
  const routeKm = [...longest.values()].reduce((a, b) => a + b, 0) / 1000;
  const won = years.filter((y) => y.summits > 0);
  const part = years.reduce((a, y) => a + y.participants, 0);
  const sumN = years.reduce((a, y) => a + y.summitN, 0);
  const avgDays = won.length ? won.reduce((a, y) => a + y.days, 0) / won.length : null;
  const avgG = years.reduce((a, y) => a + y.garbageKg, 0) / n;
  const avgS = years.reduce((a, y) => a + y.surplusKg, 0) / n;
  const outs = years.reduce((a, y) => a + y.out, 0);
  const items = [
    { name: 'アワード', value: `${awards}`, pt: Math.min(R.awardMax, awards * R.awardPt) },
    { name: '開拓ルート距離', value: `${r1(routeKm)}km`, pt: Math.min(R.routeMax, routeKm * R.routePtPerKm) },
    { name: '作戦成功率', value: `${won.length}/${n}`, pt: (won.length / n) * R.successPt },
    { name: '作戦成功者割合', value: `${sumN}/${part}`, pt: part ? (sumN / part) * R.ratioPt : 0 },
    { name: '作戦所要日数', value: avgDays === null ? '—' : `${r1(avgDays)}日`, pt: avgDays === null ? 0 : Math.max(0, R.daysMax - Math.max(0, avgDays - R.daysBest)) },
    { name: '平均ゴミ量', value: `${r1(avgG)}kg`, pt: Math.max(R.garbageMin, -avgG * R.garbagePerKg) },
    { name: '平均余剰物資量', value: `${Math.round(avgS)}kg`, pt: Math.max(R.surplusMin, -(avgS / 100) * R.surplusPer100) },
    { name: '累積犠牲者', value: `${outs}人`, pt: -outs * R.outPt },
  ].map((x) => ({ ...x, pt: r1(x.pt) }));
  const total = r1(items.reduce((a, x) => a + x.pt, 0));
  const grade = Math.max(1, Math.min(R.grades, 1 + Math.floor(total / R.perGrade)));
  return { grade, total, items };
}

/** 隊長の称号(S242・S170)。最初は最下位、評価の段階が上がると上の称号(名前・境目は自作) */
export const TITLES: { at: number; name: string }[] = [
  { at: 1, name: '駆け出しの隊長' },
  { at: 4, name: '山を知る隊長' },
  { at: 7, name: '頼れる隊長' },
  { at: 10, name: '名の知れた隊長' },
  { at: 13, name: '高峰の隊長' },
];
export const titleOf = (grade: number): string => [...TITLES].reverse().find((t) => grade >= t.at)!.name;

/** 記録の数(S243。手本 img138: 作戦回数・登頂回数・失敗回数・登録隊員数・登頂隊員数・死亡隊員数 → 本作は隊を去った隊員数) */
export function counts(years: EvalYear[], registered: number): { label: string; n: number }[] {
  const won = years.filter((y) => y.summits > 0).length;
  return [
    { label: '作戦回数', n: years.length },
    { label: '登頂回数', n: won },
    { label: '失敗回数', n: years.length - won },
    { label: '登録隊員数', n: registered },
    { label: '登頂隊員数(延べ)', n: years.reduce((a, y) => a + y.summitN, 0) },
    { label: '隊を去った隊員数', n: years.reduce((a, y) => a + y.out, 0) },
  ];
}
