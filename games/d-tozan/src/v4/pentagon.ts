// 能力の五角形(手本の画面にある図。docs/d-audit-2026-12-17.md img030-031)。隊 = 速度・登壁・探査・回避・運搬、キャンプ = テント・収容・雪崩・落石・食料。
// 目盛りはどの隊・どのキャンプでも同じ。形をそのまま比べられる。
import type { TeamAbility, campStats } from '../../../../packages/core/src/tozan/run';

/** 外枠にあたる値。手本の目盛りは分からないので仮: 手本の8人の隊(速度3891・登壁99・探査605・回避65・運搬275kg)がほぼいっぱいになる大きさ */
export const FULL = { speed: 4000, wall: 100, scout: 600, dodge: 100, cap: 300 };
/** キャンプの外枠。仮: 手本の C1(テント3・収容9・296食)で、食料がほぼいっぱい、テントが半分になる大きさ。BC は外枠で止まる */
export const CAMP_FULL = { tents: 6, beds: 18, safe: 100, meals: 300 };
interface Axis<T> {
  name: string;
  of: (a: T) => number;
}
const TEAM: Axis<TeamAbility>[] = [
  { name: '速度', of: (a) => a.speedLoaded / FULL.speed },
  { name: '登壁', of: (a) => a.wall / FULL.wall },
  { name: '探査', of: (a) => a.scout / FULL.scout },
  { name: '回避', of: (a) => a.dodge / FULL.dodge },
  { name: '運搬', of: (a) => a.cap / FULL.cap },
];
type Camp = ReturnType<typeof campStats>;
const CAMP: Axis<Camp>[] = [
  { name: 'テント', of: (c) => c.tents / CAMP_FULL.tents },
  { name: '収容', of: (c) => c.beds / CAMP_FULL.beds },
  { name: '雪崩', of: (c) => c.av / CAMP_FULL.safe },
  { name: '落石', of: (c) => c.rock / CAMP_FULL.safe },
  { name: '食料', of: (c) => c.meals / CAMP_FULL.meals },
];
/** 5つの軸の長さ(0〜1)。外枠より大きい値は外枠で止める */
const lengths = <T>(axes: Axis<T>[], a: T): number[] => axes.map((x) => Math.min(1, Math.max(0, x.of(a))));
export const shape = (a: TeamAbility): number[] => lengths(TEAM, a);
export const campShape = (c: Camp): number[] => lengths(CAMP, c);

const R = 44;
/** 上から時計回りに i 番目の軸の、中心から r の点 */
const at = (i: number, r: number): [number, number] => {
  const th = ((i * 72 - 90) * Math.PI) / 180;
  return [Math.round(r * Math.cos(th) * 10) / 10, Math.round(r * Math.sin(th) * 10) / 10];
};
const poly = (rs: number[]) => rs.map((r, i) => at(i, r).join(',')).join(' ');

export const pentagon = (a: TeamAbility): string => draw('隊の能力', TEAM.map((x) => x.name), shape(a));
export const campPentagon = (c: Camp): string => draw('キャンプの能力', CAMP.map((x) => x.name), campShape(c));

function draw(title: string, names: string[], v: number[]): string {
  const label = names.map((name, i) => {
    const [px, py] = at(i, R + 5);
    return `<text x="${px}" y="${py + (i === 0 ? -1 : i === 2 || i === 3 ? 9 : 4)}" text-anchor="${i === 0 ? 'middle' : i < 3 ? 'start' : 'end'}">${name}</text>`;
  }).join('');
  return `<svg class="penta" viewBox="-74 -62 148 116" role="img" aria-label="${title}の五角形: ${names.map((name, i) => `${name} ${Math.round(v[i]! * 100)}%`).join('、')}">
    ${[1, 0.5].map((k) => `<polygon class="grid" points="${poly(names.map(() => R * k))}"/>`).join('')}
    ${names.map((_, i) => `<line class="grid" x1="0" y1="0" x2="${at(i, R)[0]}" y2="${at(i, R)[1]}"/>`).join('')}
    <polygon class="val" points="${poly(v.map((k) => R * k))}"/>${label}</svg>`;
}
