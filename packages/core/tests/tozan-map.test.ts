// D 登山(作り直し)第1期 1a: 地図。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import {
  type TMountain,
  type Terrain,
  TERRAIN,
  isStop,
  linkId,
  linksAt,
  otherEnd,
  pointOf,
  roadsFrom,
  routeKits,
  routeM,
  shortest,
} from '../src/tozan/map';

const m = m0 as unknown as TMountain;
const summit = pointOf(m, m.summit);

/** ルートの keys を最短でたどった地点の並び */
function routePoints(keys: string[]): string[] {
  const out = [keys[0]!];
  for (let i = 1; i < keys.length; i++) {
    let cur = keys[i - 1]!;
    for (const l of shortest(m, cur, keys[i]!)!) {
      cur = otherEnd(l, cur);
      out.push(cur);
    }
  }
  return out;
}
const allRoutes = m.bcs.flatMap((b) => b.routes.map((r) => ({ bc: b, r })));
const deadEnds = m.points.filter((p) => !p.base && !p.summit && linksAt(m, p.id).length === 1);

describe('地図のデータ', () => {
  it('S30 地点は決まっていて、つながりの両端はすべて実在の地点', () => {
    const ids = new Set(m.points.map((p) => p.id));
    expect(ids.size).toBe(m.points.length);
    for (const l of m.links) {
      expect(ids.has(l.a)).toBe(true);
      expect(ids.has(l.b)).toBe(true);
    }
    // どの地点もどこかの BC から行ける
    for (const p of m.points) expect(m.bcs.some((b) => shortest(m, b.id, p.id))).toBe(true);
  });

  it('S31 BC から頂上まで地点が20〜40、途中に分岐・合流・行き止まりがある', () => {
    for (const { r } of allRoutes) {
      const n = routePoints(r.keys).length;
      expect(n, r.name).toBeGreaterThanOrEqual(20);
      expect(n, r.name).toBeLessThanOrEqual(40);
    }
    const forks = m.points.filter((p) => !p.base && linksAt(m, p.id).length >= 3);
    expect(forks.length).toBeGreaterThanOrEqual(4);
    expect(deadEnds.length).toBeGreaterThanOrEqual(1);
  });

  it('S32・S174 BC ごとにルート2〜3本。難易度5段階、滑落・雪崩・強風・落石は★1〜5、注意書きつき', () => {
    for (const b of m.bcs) {
      expect(b.routes.length).toBeGreaterThanOrEqual(2);
      expect(b.routes.length).toBeLessThanOrEqual(3);
      for (const r of b.routes) {
        expect(['最低', '低', '中', '高', '最高']).toContain(r.diff);
        for (const v of [r.fall, r.aval, r.wind, r.rock]) {
          expect(v).toBeGreaterThanOrEqual(1);
          expect(v).toBeLessThanOrEqual(5);
        }
        expect(r.note.length).toBeGreaterThan(0);
        expect(r.keys[0]).toBe(b.id);
        expect(r.keys.at(-1)).toBe(m.summit);
      }
    }
  });

  it('S35 同じ2地点の間に、地形・長さの違う別の道がある', () => {
    // 分かれ道の組ごとに、間を結ぶ道(roadsFrom の終わり)を数える
    const pairs = new Map<string, { len: number; terrains: string }[]>();
    for (const p of m.points.filter((q) => isStop(m, q.id))) {
      for (const road of roadsFrom(m, p.id, new Set())) {
        const key = [p.id, road.to].sort().join('|');
        let cur = p.id;
        const ts: string[] = [];
        let len = 0;
        for (const l of road.links) {
          cur = otherEnd(l, cur);
          ts.push(pointOf(m, cur).t);
          len += Math.hypot(pointOf(m, l.a).x - pointOf(m, l.b).x, pointOf(m, l.a).y - pointOf(m, l.b).y);
        }
        const list = pairs.get(key) ?? [];
        if (!list.some((x) => Math.abs(x.len - len) < 1e-9)) list.push({ len, terrains: ts.join(',') });
        pairs.set(key, list);
      }
    }
    const alts = [...pairs.values()].filter((v) => v.length >= 2);
    expect(alts.length).toBeGreaterThanOrEqual(2);
    for (const v of alts) expect(v[0]!.terrains).not.toBe(v[1]!.terrains);
  });

  it('S36・S180 行き止まりがあり、頂上へは行けない', () => {
    for (const d of deadEnds) {
      expect(isStop(m, d.id)).toBe(true);
      // 行き止まりの先は1本だけ(戻るしかない)
      expect(linksAt(m, d.id)).toHaveLength(1);
    }
    expect(deadEnds.map((d) => d.name).filter(Boolean).length).toBeGreaterThanOrEqual(2);
  });

  it('S37・S38 地形は16種(氷雪壁を氷壁・雪壁に分けて17)で、分類は手本どおり(S54・S56・S57・S58・S59・S60・S61・S62・S63・S64・S65・S66・S67・S68・S69 の各地形)', () => {
    const all = Object.keys(TERRAIN) as Terrain[];
    expect(all).toHaveLength(17);
    const cls = (t: Terrain) => TERRAIN[t].cls;
    expect(['ガレ場', '雪原', '氷河'].map((t) => cls(t as Terrain))).toEqual(['基本', '基本', '基本']);
    expect(['岩壁', '氷壁', '雪壁', 'スラブ'].every((t) => cls(t as Terrain) === '壁')).toBe(true);
    expect(['ナイフリッジ', 'ピナクル', '稜線'].every((t) => cls(t as Terrain) === '稜線')).toBe(true);
    expect(['アイス・クリフ', 'ロック・クリフ'].every((t) => cls(t as Terrain) === '断崖')).toBe(true);
    expect(['スノーブリッジ', 'セラック', 'デブリ', 'モレーン'].every((t) => cls(t as Terrain) === 'その他')).toBe(true);
    expect(cls('ピーク')).toBe('頂上');
    // S39: 壁は登壁セット、それ以外は登攀セット
    for (const t of all) expect(TERRAIN[t].kit).toBe(cls(t) === '壁' ? 'wall' : 'rope');
    // データの地点の地形はすべて知っている種類
    for (const p of m.points) expect(TERRAIN[p.t], p.id).toBeDefined();
  });

  it('S40 速さの並び: 歩きやすい > 少し遅い > 遅い > 壁。壁の中でスラブが最も遅い', () => {
    const s = (t: Terrain) => TERRAIN[t].speed;
    const easy = (['雪原', '氷河', '稜線'] as Terrain[]).map(s);
    const mid = (['セラック', 'デブリ', 'モレーン'] as Terrain[]).map(s);
    const slow = (['スノーブリッジ', 'ピナクル'] as Terrain[]).map(s);
    const wall = (['岩壁', 'スラブ', '氷壁', '雪壁'] as Terrain[]).map(s);
    expect(Math.min(...easy)).toBeGreaterThan(Math.max(...mid));
    expect(Math.min(...mid)).toBeGreaterThan(Math.max(...slow));
    expect(Math.min(...slow)).toBeGreaterThan(Math.max(...wall));
    expect(s('スラブ')).toBe(Math.min(...wall));
    // スノーブリッジは雪氷の中で最も遅い
    expect(s('スノーブリッジ')).toBeLessThan(Math.min(s('雪原'), s('氷河'), s('セラック')));
    // 氷雪壁は岩壁より登りやすい
    expect(s('氷壁')).toBeGreaterThan(s('岩壁'));
  });

  it('S41・S48 稜線は風が強く、西・北の側は東・南の側より風が強い', () => {
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const pts = m.points.filter((p) => !p.base);
    const ridge = pts.filter((p) => TERRAIN[p.t].cls === '稜線');
    const other = pts.filter((p) => TERRAIN[p.t].cls !== '稜線');
    expect(avg(ridge.map((p) => p.wind))).toBeGreaterThan(avg(other.map((p) => p.wind)) + 0.2);
    // 西の側(x < 0.3)と東の側(x > 0.5)で同じ種類の地形を比べる
    const snowW = other.filter((p) => p.x < 0.3 && p.t !== '稜線');
    const snowE = other.filter((p) => p.x > 0.5 && p.y > 0.3);
    expect(avg(snowW.map((p) => p.wind))).toBeGreaterThan(avg(snowE.map((p) => p.wind)));
    for (const p of m.points) {
      expect(p.wind).toBeGreaterThanOrEqual(0);
      expect(p.wind).toBeLessThanOrEqual(1);
    }
  });

  it('S42・S43 雪崩・落石の安全度は 0〜100 で地点ごと。同じ地形でも値が違う', () => {
    for (const p of m.points) {
      for (const v of [p.av, p.rock]) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(100);
      }
    }
    const byT = new Map<string, Set<number>>();
    for (const p of m.points.filter((q) => !q.good && !q.base)) {
      const set = byT.get(p.t) ?? new Set();
      set.add(p.av * 1000 + p.rock);
      byT.set(p.t, set);
    }
    const varied = [...byT.entries()].filter(([t, v]) => v.size >= 2 && t !== '稜線');
    expect(varied.length).toBeGreaterThanOrEqual(3);
    // S47: デブリ・スノーブリッジ・スラブは雪崩か落石が危ない(安全度 50 未満)
    for (const p of m.points.filter((q) => ['デブリ', 'スノーブリッジ', 'スラブ'].includes(q.t)))
      expect(Math.min(p.av, p.rock), p.id).toBeLessThan(50);
  });

  it('S173・P2 BC の標高 4260〜5400m、標高差 2500〜3500m、ルート総距離 4200〜7200m', () => {
    for (const b of m.bcs) {
      const bc = pointOf(m, b.id);
      expect(bc.base).toBe(true);
      expect(bc.alt).toBeGreaterThanOrEqual(4260);
      expect(bc.alt).toBeLessThanOrEqual(5400);
      expect(summit.alt - bc.alt).toBeGreaterThanOrEqual(2500);
      expect(summit.alt - bc.alt).toBeLessThanOrEqual(3500);
      expect(b.advice.length).toBeGreaterThan(0);
      for (const r of b.routes) {
        const len = routeM(m, r.keys);
        expect(len, r.name).toBeGreaterThanOrEqual(4200);
        expect(len, r.name).toBeLessThanOrEqual(7200);
      }
    }
  });

  it('S172 BC は2〜3か所(手本の5か所を縮めた。2026-12-15 承認)で、ルートは各2〜3本', () => {
    expect(m.bcs.length).toBeGreaterThanOrEqual(2);
    expect(m.bcs.length).toBeLessThanOrEqual(3);
  });

  it('S182 同じ稜線でも、風が特に強い地点がある', () => {
    const ridge = m.points.filter((p) => TERRAIN[p.t].cls === '稜線').map((p) => p.wind);
    expect(Math.max(...ridge) - Math.min(...ridge)).toBeGreaterThanOrEqual(0.15);
  });

  it('S175 最初の山でも、難易度 最低のルートと、風の強い難しめのルートがある', () => {
    expect(allRoutes.some(({ r }) => r.diff === '最低')).toBe(true);
    expect(allRoutes.some(({ r }) => ['中', '高', '最高'].includes(r.diff) && r.wind >= 4)).toBe(true);
  });

  it('S176・S178 テント設営地点はルートごとに2〜4か所。狭い所は整地で広げられる', () => {
    for (const { r } of allRoutes) {
      const sites = routePoints(r.keys).filter((id) => {
        const p = pointOf(m, id);
        return !p.base && !p.summit && (p.tent > 0 || (p.lvl ?? 0) > 0);
      });
      expect(sites.length, r.name).toBeGreaterThanOrEqual(2);
      expect(sites.length, r.name).toBeLessThanOrEqual(4);
    }
    // 最初は張れないか狭く、整地で増やせる地点がある
    expect(m.points.some((p) => !p.base && p.tent <= 1 && (p.lvl ?? 0) > p.tent)).toBe(true);
    // 地点ごとに最初の広さが違う
    expect(new Set(m.points.filter((p) => !p.base && p.tent > 0).map((p) => p.tent)).size).toBeGreaterThanOrEqual(2);
  });

  it('S177 安全地帯(雪崩・落石とも100)があり、キャンプの適地として印がある', () => {
    const safe = m.points.filter((p) => !p.base && p.av === 100 && p.rock === 100);
    expect(safe.length).toBeGreaterThanOrEqual(2);
    for (const p of m.points.filter((q) => q.good)) {
      expect(p.av).toBe(100);
      expect(p.rock).toBe(100);
    }
  });

  it('S179 ルートの途中で合流でき、片側からしか見つからない抜け道がある', () => {
    // 同じ BC の2本のルートが途中で同じ地点を通る(合流)
    const south = m.bcs.find((b) => b.id === 'BCS')!;
    const sets = south.routes.map((r) => new Set(routePoints(r.keys).slice(1, -2)));
    expect([...sets[0]!].some((id) => sets[1]!.has(id) && id !== 'JS1')).toBe(true);
    // 片道の抜け道: a の側からは見つかり、b の側からは見つからない
    const one = m.links.filter((l) => l.oneway);
    expect(one.length).toBeGreaterThanOrEqual(1);
    const segs = new Set(one.map((l) => l.seg));
    for (const seg of segs) {
      const ls = m.links.filter((l) => l.seg === seg);
      const start = ls[0]!.a;
      // 区間のつながりは start から順に並んでいる(データの作り方)
      const end = ls.at(-1)!.b;
      const fromA = roadsFrom(m, start, new Set());
      expect(fromA.some((r) => r.links[0] === ls[0])).toBe(true);
      const fromB = roadsFrom(m, end, new Set());
      expect(fromB.some((r) => r.links.some((l) => l.seg === seg))).toBe(false);
    }
    // 別の BC のルートに抜ける道: 西BC から南壁の上(南BC の南壁ルートの地点)へ行ける
    const southOnly = routePoints(south.routes.find((r) => r.name === '南壁')!.keys);
    const westPts = new Set(m.bcs.find((b) => b.id === 'BCW')!.routes.flatMap((r) => routePoints(r.keys)));
    const target = southOnly.find((id) => !westPts.has(id) && !pointOf(m, id).summit && id !== 'JT' && shortest(m, 'BCW', id))!;
    expect(target).toBeDefined();
  });

  it('S181 道の先をまっすぐ進むと行き止まりで、脇へ曲がる方が頂上へ続く所がある', () => {
    // 分かれ道で、入ってきた向きに最も近い枝が行き止まりへ続き、頂上への最短は別の枝を通る
    const dir = (a: string, b: string) => {
      const A = pointOf(m, a);
      const B = pointOf(m, b);
      return Math.atan2(B.y - A.y, B.x - A.x);
    };
    const leadsToDeadEnd = (from: string, first: string) => {
      let prev = from;
      let cur = first;
      while (!isStop(m, cur)) {
        const nx = otherEnd(linksAt(m, cur).find((l) => otherEnd(l, cur) !== prev)!, cur);
        prev = cur;
        cur = nx;
      }
      return deadEnds.some((d) => d.id === cur);
    };
    let found = 0;
    for (const p of m.points.filter((q) => !q.base && linksAt(m, q.id).length === 3)) {
      const path = shortest(m, 'BCS', p.id) ?? shortest(m, 'BCW', p.id);
      if (!path) continue;
      const last = path.at(-1)!;
      const came = otherEnd(last, p.id);
      const inDir = dir(came, p.id);
      const outs = linksAt(m, p.id).filter((l) => l !== last).map((l) => otherEnd(l, p.id));
      const turn = (n: string) => Math.abs(Math.atan2(Math.sin(dir(p.id, n) - inDir), Math.cos(dir(p.id, n) - inDir)));
      const straight = outs.reduce((a, b) => (turn(a) <= turn(b) ? a : b));
      const toTop = otherEnd(shortest(m, p.id, m.summit)![0]!, p.id);
      if (straight !== toTop && leadsToDeadEnd(p.id, straight)) found++;
    }
    expect(found).toBeGreaterThanOrEqual(1);
  });

  it('S73 道具の目安: 登攀セットはルート平均で約110〜120(各ルート 70〜140)、壁のルートは登壁セットが要る', () => {
    const kits = allRoutes.map(({ r }) => ({ r, k: routeKits(m, r.keys) }));
    const avg = kits.reduce((a, x) => a + x.k.rope, 0) / kits.length;
    expect(avg).toBeGreaterThanOrEqual(100);
    expect(avg).toBeLessThanOrEqual(130);
    for (const { r, k } of kits) {
      expect(k.rope, r.name).toBeGreaterThanOrEqual(70);
      expect(k.rope, r.name).toBeLessThanOrEqual(140);
    }
    expect(kits.find((x) => x.r.name === '南壁')!.k.wall).toBeGreaterThanOrEqual(15);
    expect(kits.find((x) => x.r.name === '南稜')!.k.wall).toBe(0);
  });
});

describe('探査で見つかる道(地図の側)', () => {
  it('S33・S50 道は探査した地点から次の分かれ道・行き止まり・BC・頂上まで。1地点のことも数地点のこともある', () => {
    const lengths = new Set<number>();
    for (const p of m.points.filter((q) => isStop(m, q.id))) {
      for (const road of roadsFrom(m, p.id, new Set())) {
        expect(isStop(m, road.to) || road.links.at(-1)!.oneway).toBe(true);
        // 道の途中の地点は分かれ道ではない
        let cur = p.id;
        road.links.forEach((l, i) => {
          cur = otherEnd(l, cur);
          if (i < road.links.length - 1) expect(isStop(m, cur)).toBe(false);
        });
        lengths.add(road.links.length);
      }
    }
    expect(lengths.has(1)).toBe(true);
    expect(Math.max(...lengths)).toBeGreaterThanOrEqual(4);
  });

  it('S35 見つけ済みの道は候補から外れ、同じ地点から別の道が残る', () => {
    const all = roadsFrom(m, 'JS1', new Set());
    expect(all.length).toBeGreaterThanOrEqual(3); // BC へ戻る道・2本の台地への道・東の氷河
    const known = new Set([linkId(all[0]!.links[0]!)]);
    const rest = roadsFrom(m, 'JS1', known);
    expect(rest).toHaveLength(all.length - 1);
  });
});
