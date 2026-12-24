// はじめての人向けの教え(docs/d-tutorial-draft.md 案A。2026-12-24 ユーザー決定)。
// 最初の遠征の中で、その場面になったら短い教えを1つずつ出す。操作は止めない・代わりにしない。文は data/tutorial.json。
import data from '../../data/tutorial.json';
import { linkId, pointOf } from '../../../../packages/core/src/tozan/map';
import { MEALS_PER_DAY, MEALS_PER_PACK } from '../../../../packages/core/src/tozan/plan';
import { type RunState, type Team, member, oxyBottles, stockKg, leadCap, summitConfirmed } from '../../../../packages/core/src/tozan/run';
import { loadJson, saveJson } from '../../../../packages/platform/src/storage';

export interface Tip {
  id: string;
  when: string;
  text: string;
}
export const TIPS: Tip[] = (data as { tips: Tip[] }).tips;
export const tipOf = (id: string): Tip | undefined => TIPS.find((x) => x.id === id && x.when === 'plan');
/** 人数から、1日の食数と食料パックの数を入れる */
export const fill = (t: Tip, n: number): Tip => {
  const meals = n * MEALS_PER_DAY;
  return { ...t, text: t.text.replace('{n}', `${n}`).replace('{meals}', `${meals}`).replace('{packs}', `${Math.round((meals / MEALS_PER_PACK) * 10) / 10}`) };
};
export const tipBox = (t: Tip): string =>
  `<div class="lesson" role="note"><p><b>教え</b> ${t.text}</p><div class="row"><button type="button" data-tip="ok">わかった</button><button type="button" class="quiet" data-tip="off">もう教えを出さない</button></div></div>`;

const loaded = (t: Team) => stockKg(t.goods) + oxyBottles(t) > 0;
const able = (s: RunState) => s.members.filter((x) => !x.out && !x.left);
/** 残りの食料(食数): BC・キャンプ・隊の手元の合計 */
const mealsLeft = (s: RunState) => [...Object.values(s.stock), ...s.teams.map((t) => t.goods)].reduce((a, g) => a + g.pack * MEALS_PER_PACK + g.meal, 0);
/** この日数分を切ったら「残り少ない」 */
const FOOD_DAYS = 6;
const over = (s: RunState) => s.teams.some((t) => t.members.length > leadCap(member(s, t.leader).stats.lead));
/** 見つけた道の上の、まだキャンプのないキャンプ適地があるか */
const siteFound = (s: RunState) =>
  s.mountain.links.filter((l) => s.known.includes(linkId(l))).some((l) => [l.a, l.b].some((id) => id !== s.bc && pointOf(s.mountain, id).good && !s.camps.includes(id)));

/** 教えを出す場面 */
export const DUE: Record<string, (s: RunState) => boolean> = {
  dusk: (s) => s.asks.some((a) => a.kind === 'dusk'),
  lost: (s) => s.teams.some((t) => t.lost),
  ams: (s) => able(s).some((x) => x.ams > 0),
  frost: (s) => able(s).some((x) => x.fbLv > 0),
  wind: (s) => s.asks.some((a) => a.kind === 'wind'),
  food: (s) => mealsLeft(s) < able(s).length * MEALS_PER_DAY * FOOD_DAYS,
  back: (s) => s.summits.length > 0 && s.teams.every((t) => t.at === s.bc && !t.on && !t.order),
  summit: (s) => s.summits.length > 0,
  attack: (s) => !s.summits.length && summitConfirmed(s),
  sleep: (s) => s.asks.some((a) => a.kind === 'morning') && s.teams.some((t) => t.at !== s.bc && !t.on && s.camps.includes(t.at)),
  camp: (s) => s.camps.length > 1,
  load: (s) => s.teams.some(loaded),
  site: (s) => s.camps.length === 1 && siteFound(s),
  road: (s) => s.roads.some((r) => !r.confirmed),
  scout: (s) => !s.roads.length && !over(s),
  split: over,
};
/** いま出す教え(まだ出していない、場面の合うもののうち、いちばん先のもの) */
export function nextTip(s: RunState, seen: string[]): Tip | null {
  const t = TIPS.find((x) => x.when !== 'plan' && !seen.includes(x.id) && DUE[x.id]!(s));
  if (!t) return null;
  const team = t.id === 'load' ? s.teams.find(loaded) : undefined;
  return fill(t, team ? team.members.length : s.members.length);
}

export interface Tutor {
  on: () => boolean;
  seen: () => string[];
  done: (id: string) => void;
  /** 出す・出さないを決める。出すにすると最初から出し直す */
  set: (on: boolean) => void;
}
interface Saved {
  on: boolean | null;
  seen: string[];
}
const KEY = 'd-tozan-tutorial';
const isSaved = (v: unknown): v is Saved => {
  const x = v as Saved | null;
  return !!x && typeof x === 'object' && (x.on === null || typeof x.on === 'boolean') && Array.isArray(x.seen) && x.seen.every((i) => typeof i === 'string');
};
/** byDefault: 本人が決めていないときに出すか(最初の遠征なら出す) */
export function makeTutor(byDefault: () => boolean): Tutor {
  let v: Saved = loadJson<Saved>(KEY, { on: null, seen: [] }, isSaved);
  const save = () => saveJson(KEY, v);
  return {
    on: () => v.on ?? byDefault(),
    seen: () => v.seen,
    done: (id) => {
      v = { ...v, seen: [...v.seen, id] };
      save();
    },
    set: (on) => {
      v = { on, seen: on ? [] : v.seen };
      save();
    },
  };
}
