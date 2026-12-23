// 地図の決まり(U 2026-12-24。d-model-spec §5 #41): 帰り道(BC へ向かう道)で壁を登らせない。
// games/d-tozan/data/mountain*.json を全部調べるので、山を足したときも自動で検査される
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type TMountain, isStop, linkTerrain, linksAt, otherEnd, pointOf, roadsFrom, scoutWay, shortest } from '../src/tozan/map';
import { RULES, WALL_NEED } from '../src/tozan/run';

const dir = new URL('../../../games/d-tozan/data/', import.meta.url);
const files = readdirSync(dir).filter((f) => /^mountain.*\.json$/.test(f));

/** from → to が壁の登りか */
const climbsWall = (m: TMountain, from: string, to: string): boolean => {
  if (pointOf(m, to).alt < pointOf(m, from).alt) return false;
  const l = linksAt(m, from).find((x) => otherEnd(x, from) === to)!;
  return WALL_NEED[linkTerrain(m, l, from)] !== undefined;
};
const label = (m: TMountain, id: string) => `${pointOf(m, id).name ?? id}(${pointOf(m, id).alt}m)`;

/** 探査で見つかる道を引き返すときに、壁を登る所 */
function wallsGoingBack(m: TMountain): string[] {
  const bad: string[] = [];
  for (const p of m.points.filter((x) => isStop(m, x.id)))
    for (const r of roadsFrom(m, p.id, new Set())) {
      if (!scoutWay(m, p.id, r.to, RULES.traverseDrop, new Set())) continue;
      let cur = p.id;
      for (const l of r.links) {
        const next = otherEnd(l, cur);
        if (climbsWall(m, next, cur)) bad.push(`${label(m, next)}→${label(m, cur)}`);
        cur = next;
      }
    }
  return bad;
}
/** その BC から探査をくり返して見つけられるつながりだけの地図 */
function foundFrom(m: TMountain, bc: string): TMountain {
  const seen = new Set([bc]);
  const links = new Set<TMountain['links'][number]>();
  for (const cur of seen) // 足した地点も続けて調べる
    for (const r of roadsFrom(m, cur, new Set()))
      if (scoutWay(m, cur, r.to, RULES.traverseDrop, new Set())) {
        r.links.forEach((l) => links.add(l));
        seen.add(r.to);
      }
  return { ...m, links: m.links.filter((l) => links.has(l)) };
}
/** 見つけられるどの地点からでも、BC への最短の道で壁を登る所(「BC帰還」は最短の道を通る) */
function wallsToBC(m: TMountain): string[] {
  const bad: string[] = [];
  for (const bc of m.bcs) {
    const mine = foundFrom(m, bc.id);
    for (const p of new Set(mine.links.flatMap((l) => [l.a, l.b]))) {
      let cur = p;
      for (const l of shortest(mine, p, bc.id)!) {
        const next = otherEnd(l, cur);
        if (climbsWall(mine, cur, next)) bad.push(`${label(m, p)}から${bc.name}: ${label(m, cur)}→${label(m, next)}`);
        cur = next;
      }
    }
  }
  return bad;
}

describe('地図の決まり: 帰り道で壁を登らせない', () => {
  it('山のデータがある', () => expect(files.length).toBeGreaterThanOrEqual(2));
  for (const f of files) {
    const m = JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as TMountain;
    it(`${f}(${m.name}): 見つけた道を引き返すときに壁を登らない`, () => expect(wallsGoingBack(m)).toEqual([]));
    it(`${f}(${m.name}): 見つけたどの地点からも、BC帰還で壁を登らない`, () => expect(wallsToBC(m)).toEqual([]));
  }
  it('検査が効いている: 壁へ下りる横断の道を足すと見つかる', () => {
    const m = JSON.parse(readFileSync(new URL(files[0]!, dir), 'utf8')) as TMountain;
    const top = m.points.find((p) => p.name === '東の溝')!;
    // 東の溝(5380m)から 100m 下の行き止まりへ。引き返すときに登る地点(東の溝)を岩壁にする
    top.t = '岩壁';
    m.points.push({ ...top, id: 'ZZ', name: '谷底', alt: top.alt - 100, t: '雪原' });
    m.links.push({ ...m.links[0]!, a: top.id, b: 'ZZ' });
    expect(wallsGoingBack(m).length).toBeGreaterThan(0);
    expect(wallsToBC(m).length).toBeGreaterThan(0);
  });
});
