/**
 * 雪山の地図の下地(2026-12-23 ユーザーが見本の案B を選んだ)。
 * 山のデータには地点の高さと地形の種類しかないので、間の地形は距離で混ぜて作る(飾り。遊びの計算には使わない)。
 */
import { type TMountain } from '../../../../packages/core/src/tozan/map';

/** 下地が覆う範囲(山の座標 0〜1 の外側まで)。表示を寄せたり引いたりしても端が出ないようにする */
export const TERRAIN_FROM = -0.4;
export const TERRAIN_SPAN = 1.8;
const G = 300;
const LOW = [150, 170, 185];
const MID = [199, 217, 230];
const HIGH = [255, 255, 255];
const ICE = [173, 214, 236];
const ROCK = [150, 146, 148];
const ICE_TYPES = ['氷河', '氷壁', 'セラック', 'アイス・クリフ', 'スノーブリッジ'];
const ROCK_TYPES = ['岩壁', 'ガレ場', 'モレーン', 'ロック・クリフ', 'スラブ', 'ピナクル'];

const rnd = (i: number, j: number) => {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const s = (t: number) => t * t * (3 - 2 * t);
  const u = s(x - i);
  const v = s(y - j);
  const a = rnd(i, j);
  const b = rnd(i + 1, j);
  const c = rnd(i, j + 1);
  const d = rnd(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const cache = new Map<string, { url: string; lines: string }>();

/** 下地の画像(陰影)と等高線。山ごとに一度だけ作る。canvas が使えなければ null */
function terrain(m: TMountain): { url: string; lines: string } | null {
  const hit = cache.get(m.id);
  if (hit) return hit;
  const N = G + 1;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const top = m.points.reduce((a, b) => (b.alt > a.alt ? b : a));
  const low = Math.min(...m.points.map((p) => p.alt));
  const H = new Float32Array(N * N);
  const ice = new Float32Array(N * N);
  const rock = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = TERRAIN_FROM + (TERRAIN_SPAN * i) / G;
      const y = TERRAIN_FROM + (TERRAIN_SPAN * j) / G;
      let w = 0;
      let alt = 0;
      let wi = 0;
      let wr = 0;
      let near = Infinity;
      for (const p of m.points) {
        const d2 = (p.x - x) ** 2 + (p.y - y) ** 2;
        const k = 1 / (d2 + 0.0012) ** 2;
        w += k;
        alt += k * p.alt;
        if (ICE_TYPES.includes(p.t)) wi += k;
        else if (ROCK_TYPES.includes(p.t)) wr += k;
        near = Math.min(near, d2);
      }
      // 地点から離れた所は、頂上を中心にした大きな山の形に寄せる
      const base = low - 480 + 1500 * Math.max(0, 1 - Math.hypot(x - top.x, y - top.y) * 1.3);
      const bw = 2600;
      const n = j * N + i;
      H[n] = (alt + bw * base) / (w + bw) + (noise(x * 9, y * 9) - 0.5) * 320 + (noise(x * 23, y * 23) - 0.5) * 90;
      const close = Math.max(0, 1 - Math.sqrt(near) / 0.09);
      ice[n] = (wi / w) * close;
      rock[n] = (wr / w) * close * (0.5 + noise(x * 40, y * 40));
    }
  const img = ctx.createImageData(N, N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const n = j * N + i;
      const t = Math.min(1, Math.max(0, (H[n]! - (low - 180)) / (top.alt - low)));
      const [a, b, f] = t < 0.5 ? [LOW, MID, t * 2] : [MID, HIGH, (t - 0.5) * 2];
      const dx = H[n + (i < G ? 1 : 0)]! - H[n - (i > 0 ? 1 : 0)]!;
      const dy = H[n + (j < G ? N : 0)]! - H[n - (j > 0 ? N : 0)]!;
      const shade = Math.max(-1, Math.min(1, (dx + dy) / 220)) * 62;
      for (let q = 0; q < 3; q++) {
        let c = a[q]! + (b[q]! - a[q]!) * f!;
        c += (ICE[q]! - c) * Math.min(1, ice[n]!) * 0.9;
        c += (ROCK[q]! - c) * Math.min(1, rock[n]!) * 0.85;
        img.data[n * 4 + q] = c + shade;
      }
      img.data[n * 4 + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  const made = { url, lines: contours(H) };
  cache.set(m.id, made);
  return made;
}

/** 等高線(100m ごと。500m ごとは濃く)。拡大してもぎざぎざにならないように線で描く */
function contours(H: Float32Array): string {
  const N = G + 1;
  const at = (g: number) => (40 + (TERRAIN_FROM + (TERRAIN_SPAN * g) / G) * 920).toFixed(1);
  let thin = '';
  let bold = '';
  const top = H.reduce((a, b) => Math.max(a, b), 0);
  const low = H.reduce((a, b) => Math.min(a, b), top);
  for (let level = Math.ceil(low / 100) * 100; level <= top; level += 100) {
    let d = '';
    for (let j = 0; j < G; j++)
      for (let i = 0; i < G; i++) {
        const n = j * N + i;
        const v = [H[n]!, H[n + 1]!, H[n + N + 1]!, H[n + N]!];
        const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
        const cut: string[] = [];
        for (let e = 0; e < 4; e++) {
          const a = v[e]!;
          const b = v[(e + 1) % 4]!;
          if (a < level === b < level) continue;
          const t = (level - a) / (b - a);
          const p = c[e]!;
          const q = c[(e + 1) % 4]!;
          cut.push(`${at(p[0]! + (q[0]! - p[0]!) * t)} ${at(p[1]! + (q[1]! - p[1]!) * t)}`);
        }
        for (let k = 0; k + 1 < cut.length; k += 2) d += `M${cut[k]}L${cut[k + 1]}`;
      }
    if (level % 500 === 0) bold += d;
    else thin += d;
  }
  const path = (d: string, color: string, w: number) =>
    `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
  return path(thin, 'rgba(40,80,120,.26)', 0.8) + path(bold, 'rgba(30,70,110,.55)', 1.3);
}

/** SVG の下地(座標は 40 + x * 920 の地図に合わせる)。faint: 等高線の濃さ */
export function terrainImage(m: TMountain, faint = 1): string {
  const at = 40 + TERRAIN_FROM * 920;
  const size = TERRAIN_SPAN * 920;
  const t = terrain(m);
  return t ? `<image href="${t.url}" x="${at}" y="${at}" width="${size}" height="${size}" preserveAspectRatio="none"/><g opacity="${faint}">${t.lines}</g>` : '';
}
