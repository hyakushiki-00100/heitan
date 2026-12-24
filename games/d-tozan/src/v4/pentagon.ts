// 隊の能力の五角形(手本の隊の窓にある図。速度・登壁・探査・回避・運搬。docs/d-audit-2026-12-17.md img030-031)。
// 目盛りはどの隊でも同じ。隊どうしの形をそのまま比べられる。
import type { TeamAbility } from '../../../../packages/core/src/tozan/run';

/** 外枠にあたる値。手本の目盛りは分からないので仮: 手本の8人の隊(速度3891・登壁99・探査605・回避65・運搬275kg)がほぼいっぱいになる大きさ */
export const FULL = { speed: 4000, wall: 100, scout: 600, dodge: 100, cap: 300 };
const AXES: { name: string; of: (a: TeamAbility) => number }[] = [
  { name: '速度', of: (a) => a.speedLoaded / FULL.speed },
  { name: '登壁', of: (a) => a.wall / FULL.wall },
  { name: '探査', of: (a) => a.scout / FULL.scout },
  { name: '回避', of: (a) => a.dodge / FULL.dodge },
  { name: '運搬', of: (a) => a.cap / FULL.cap },
];
/** 5つの軸の長さ(0〜1)。外枠より大きい値は外枠で止める */
export const shape = (a: TeamAbility): number[] => AXES.map((x) => Math.min(1, Math.max(0, x.of(a))));

const R = 44;
/** 上から時計回りに i 番目の軸の、中心から r の点 */
const at = (i: number, r: number): [number, number] => {
  const th = ((i * 72 - 90) * Math.PI) / 180;
  return [Math.round(r * Math.cos(th) * 10) / 10, Math.round(r * Math.sin(th) * 10) / 10];
};
const poly = (rs: number[]) => rs.map((r, i) => at(i, r).join(',')).join(' ');

export function pentagon(a: TeamAbility): string {
  const v = shape(a);
  const label = AXES.map((x, i) => {
    const [px, py] = at(i, R + 5);
    return `<text x="${px}" y="${py + (i === 0 ? -1 : i === 2 || i === 3 ? 9 : 4)}" text-anchor="${i === 0 ? 'middle' : i < 3 ? 'start' : 'end'}">${x.name}</text>`;
  }).join('');
  return `<svg class="penta" viewBox="-74 -62 148 116" role="img" aria-label="隊の能力の五角形: ${AXES.map((x, i) => `${x.name} ${Math.round(v[i]! * 100)}%`).join('、')}">
    ${[1, 0.5].map((k) => `<polygon class="grid" points="${poly(AXES.map(() => R * k))}"/>`).join('')}
    ${AXES.map((_, i) => `<line class="grid" x1="0" y1="0" x2="${at(i, R)[0]}" y2="${at(i, R)[1]}"/>`).join('')}
    <polygon class="val" points="${poly(v.map((k) => R * k))}"/>${label}</svg>`;
}
