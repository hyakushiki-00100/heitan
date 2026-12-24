// D 登山(作り直し)の地図。照らし合わせ表 docs/d-checklist.md の番号をコメントに書く。
// 地形は地点に付く(ユーザー確認 2026-12-16)。1回の探査で見つかるのは「道」1本:
// 探査した地点から、次の分かれ道・行き止まり・BC・頂上までの地点の並び(1地点のことも、数地点のこともある)。

/** 地形 16種(S37)。氷雪壁は氷壁・雪壁の2種に分ける(S38)ので型は17。稜線(リッジ・スノーリッジ)は「稜線」1つで表す */
export type Terrain =
  | 'アイス・クリフ'
  | '岩壁'
  | 'ガレ場'
  | 'スノーブリッジ'
  | 'スラブ'
  | '雪原'
  | 'セラック'
  | 'デブリ'
  | 'ナイフリッジ'
  | 'ピーク'
  | 'ピナクル'
  | '氷河'
  | '氷壁'
  | '雪壁'
  | 'モレーン'
  | '稜線'
  | 'ロック・クリフ';

/** 地形の分類(S38) */
export type TerrainClass = '基本' | '壁' | '稜線' | '断崖' | 'その他' | '頂上';

export interface TerrainInfo {
  cls: TerrainClass;
  /** 工作していないときの歩く速さの倍率。並びは手本どおり(S40)、数値は仮 */
  speed: number;
  /** 工作に使う道具(S72): 壁は登壁セット、それ以外は登攀セット */
  kit: 'rope' | 'wall';
  /** 滑落の起きやすさ(S54〜S69 の説明の向きに合わせた仮の倍率。稜線・断崖・壁・スノーブリッジが高い) */
  slip: number;
}

export const TERRAIN: Record<Terrain, TerrainInfo> = {
  // 歩きやすい(S40): 雪原・氷河・稜線
  雪原: { cls: '基本', speed: 1, kit: 'rope', slip: 0.1 },
  氷河: { cls: '基本', speed: 1, kit: 'rope', slip: 0.3 },
  稜線: { cls: '稜線', speed: 1, kit: 'rope', slip: 1 },
  ナイフリッジ: { cls: '稜線', speed: 0.8, kit: 'rope', slip: 2 },
  ピーク: { cls: '頂上', speed: 1, kit: 'rope', slip: 0.5 },
  // 少し遅い: セラック・デブリ・モレーン
  セラック: { cls: 'その他', speed: 0.75, kit: 'rope', slip: 0.5 },
  デブリ: { cls: 'その他', speed: 0.75, kit: 'rope', slip: 0.3 },
  モレーン: { cls: 'その他', speed: 0.75, kit: 'rope', slip: 0.2 },
  // 遅い: スノーブリッジ(雪氷の中で最も遅い)・ピナクル(稜線よりかなり遅い)・ガレ場
  ガレ場: { cls: '基本', speed: 0.6, kit: 'rope', slip: 0.3 },
  スノーブリッジ: { cls: 'その他', speed: 0.5, kit: 'rope', slip: 1.5 },
  ピナクル: { cls: '稜線', speed: 0.5, kit: 'rope', slip: 1.5 },
  // 断崖(速さは資料にない。仮)
  'アイス・クリフ': { cls: '断崖', speed: 0.55, kit: 'rope', slip: 2 },
  'ロック・クリフ': { cls: '断崖', speed: 0.55, kit: 'rope', slip: 1.5 },
  // 極端に遅い: 岩壁・スラブ(壁の中で最も遅い)。氷雪壁は岩壁より登りやすいことがある
  氷壁: { cls: '壁', speed: 0.28, kit: 'wall', slip: 1.2 },
  雪壁: { cls: '壁', speed: 0.3, kit: 'wall', slip: 1.2 },
  岩壁: { cls: '壁', speed: 0.22, kit: 'wall', slip: 1.5 },
  スラブ: { cls: '壁', speed: 0.18, kit: 'wall', slip: 1.2 },
};

export interface TPoint {
  id: string;
  name?: string;
  t: Terrain;
  alt: number;
  /** 俯瞰の地図の位置(0〜1) */
  x: number;
  y: number;
  /** 最初に張れるテントの数(S77・S81・S178) */
  tent: number;
  /** 整地で増やせるテントの数の上限(S78・S82。仮) */
  lvl?: number;
  /** 好設営地点(探査で「キャンプ設営にちょうどいい」と報告。S119) */
  good?: boolean;
  /** 雪崩・落石の安全度 0〜100(100 なら起きない。S42・S43)。地点の窓にゲージで出す(S207) */
  av: number;
  rock: number;
  /** 風の当たり方 0〜1(S41・S48・S182) */
  wind: number;
  base?: boolean;
  summit?: boolean;
}

export interface TLink {
  a: string;
  b: string;
  /** どの区間の定義から作ったか(データ作りの印。遊びには使わない) */
  seg: string;
  /** a の側からしか見つからない抜け道(S179) */
  oneway?: boolean;
}

export interface TRoute {
  color: string;
  name: string;
  /** ルートが通る主な地点(作戦アドバイスの線に使う) */
  keys: string[];
  /** 難易度(S174)と、滑落・雪崩・強風・落石の多さ ★1〜5 */
  diff: '最低' | '低' | '中' | '高' | '最高';
  fall: number;
  aval: number;
  wind: number;
  rock: number;
  note: string;
}

export interface TBC {
  id: string;
  name: string;
  advice: string;
  routes: TRoute[];
}

export interface TMountain {
  id: string;
  name: string;
  /** 地図の1辺(m) */
  scale: number;
  summit: string;
  /** 雪の山(S171): above(m)より上は高さの割に寒い。500m 上がるまでに drop ℃ 下がる(仮) */
  cold?: { above: number; drop: number };
  bcs: TBC[];
  points: TPoint[];
  links: TLink[];
}

export const pointOf = (m: TMountain, id: string): TPoint => {
  const p = m.points.find((q) => q.id === id);
  if (!p) throw new Error(`地点 ${id} がない`);
  return p;
};
export const linkId = (l: TLink): string => `${l.a}~${l.b}`;
export const otherEnd = (l: TLink, id: string): string => (l.a === id ? l.b : l.a);
export const linksAt = (m: TMountain, id: string): TLink[] => m.links.filter((l) => l.a === id || l.b === id);

/** 地図の上の水平距離(m) */
export function linkFlatM(m: TMountain, l: TLink): number {
  const A = pointOf(m, l.a);
  const B = pointOf(m, l.b);
  return Math.hypot(A.x - B.x, A.y - B.y) * m.scale;
}
/** 高さも含めた道の長さ(m)。工作の道具の数(1セット50m。S72)もこれで数える */
export function linkM(m: TMountain, l: TLink): number {
  return Math.hypot(linkFlatM(m, l), pointOf(m, l.b).alt - pointOf(m, l.a).alt);
}
/**
 * つながりの地形: 入っていく先の地点の地形で決める(地形は地点に付くため。どちらの端の地形を使うかは仮)。
 * 頂上へのつながりは、1つ手前の地点の地形を使う
 */
export function linkTerrain(m: TMountain, l: TLink, from: string): Terrain {
  const to = pointOf(m, otherEnd(l, from));
  return to.summit ? pointOf(m, from).t : to.t;
}

/** 分かれ道(道の切れ目)か: BC・頂上・行き止まり・3本以上の道が集まる地点 */
export function isStop(m: TMountain, id: string): boolean {
  const p = pointOf(m, id);
  return !!p.base || !!p.summit || linksAt(m, id).length !== 2;
}

/** 道 = 探査1回で見つかる地点の並び(S33・S35・S50) */
export interface TRoad {
  /** 道に含まれるつながり(from から順に) */
  links: TLink[];
  /** 道の終わりの地点 */
  to: string;
}

/**
 * from の地点から探して見つかりうる道の一覧(known に入っているつながりは見つけ済み)。
 * 片側だけの抜け道は、a の側からしか見つからない(S179)
 */
export function roadsFrom(m: TMountain, from: string, known: Set<string>): TRoad[] {
  const out: TRoad[] = [];
  for (const first of linksAt(m, from)) {
    if (known.has(linkId(first))) continue;
    if (first.oneway && first.a !== from) continue;
    const links = [first];
    let cur = otherEnd(first, from);
    let prev = first;
    while (!isStop(m, cur)) {
      const next = linksAt(m, cur).find((l) => l !== prev)!;
      if (next.oneway && next.a !== cur) break;
      links.push(next);
      prev = next;
      cur = otherEnd(next, cur);
    }
    out.push({ links, to: cur });
  }
  return out;
}

/**
 * 探査で見つかる向きの道か(d-model-spec §5 #39): 上りの道と、まだ知らない地点へ少し下る(maxDrop m まで)「横断の道」。
 * 知っている地点へ戻る下り(been)・大きく下る道・BC へ下りる道は見つからない
 */
export function scoutWay(m: TMountain, from: string, to: string, maxDrop: number, been: Set<string>): boolean {
  const drop = pointOf(m, from).alt - pointOf(m, to).alt;
  return drop < 0 || (drop <= maxDrop && !been.has(to) && !m.bcs.some((b) => b.id === to));
}

/** 地点の並び keys の間を、最短のつながりでたどった長さ(m)。作戦アドバイスの「予想のルート総距離」(P2・S173) */
export function routeM(m: TMountain, keys: string[]): number {
  let sum = 0;
  for (let i = 1; i < keys.length; i++) {
    const path = shortest(m, keys[i - 1]!, keys[i]!);
    if (!path) throw new Error(`${keys[i - 1]} から ${keys[i]} へ行けない`);
    sum += path.reduce((a, l) => a + linkM(m, l), 0);
  }
  return sum;
}

/** 道の長さで最短のつながりの並び(データの確かめ用) */
export function shortest(m: TMountain, from: string, to: string): TLink[] | null {
  const dist: Record<string, number> = { [from]: 0 };
  const prev: Record<string, TLink> = {};
  const open = new Set([from]);
  while (open.size) {
    let cur = '';
    let best = Infinity;
    for (const id of open) if (dist[id]! < best) [cur, best] = [id, dist[id]!];
    open.delete(cur);
    if (cur === to) break;
    for (const l of linksAt(m, cur)) {
      const nx = otherEnd(l, cur);
      const d = best + linkM(m, l);
      if (d < (dist[nx] ?? Infinity)) {
        dist[nx] = d;
        prev[nx] = l;
        open.add(nx);
      }
    }
  }
  if (!(to in dist)) return null;
  const path: TLink[] = [];
  for (let cur = to; cur !== from; ) {
    const l = prev[cur]!;
    path.unshift(l);
    cur = otherEnd(l, cur);
  }
  return path;
}

/** ルートの道具の目安(S73・S185): 登攀セット・登壁セットの数。頂上に接する区間は工作しないので数えない */
export function routeKits(m: TMountain, keys: string[]): { rope: number; wall: number } {
  const k = { rope: 0, wall: 0 };
  for (let i = 1; i < keys.length; i++) {
    let cur = keys[i - 1]!;
    for (const l of shortest(m, cur, keys[i]!)!) {
      if (l.a !== m.summit && l.b !== m.summit) k[TERRAIN[linkTerrain(m, l, cur)].kit] += Math.max(1, Math.ceil(linkM(m, l) / 50));
      cur = otherEnd(l, cur);
    }
  }
  return k;
}
