// D 登山: 区間の定義から山の地図データ(JSON)を作る。
// 使い方: node scripts/d-build-mountain.mjs  → games/d-tozan/data/mountain1.json
// 地形は地点に付く(ユーザー確認 2026-12-16)。区間 = 分かれ道から次の分かれ道までの地点の並び。
// 区間の地点は、線(from → via… → 終点)の上に等間隔で置く。
import { writeFileSync } from 'node:fs';

/** 地点: [地形, 標高, 最初に張れるテント数, 追加の情報] */
const P = (t, alt, tent = 0, x = {}) => ({ t, alt, tent, ...x });

const mountain = {
  id: 'm1',
  name: '白鷺岳',
  // 地図の1辺(m)
  scale: 7000,
  summit: 'SUM',
  bcs: [
    {
      id: 'BCS',
      name: '南BC',
      xy: [0.47, 0.93],
      alt: 4380,
      advice: '氷河を詰めて南稜へ出るのが素直。東の氷河からも肩へ上がれる。南壁は短いが壁が続く',
      routes: [
        { color: 'red', name: '南稜', keys: ['BCS', 'JS1', 'JS2', 'JS3', 'JS4', 'JT', 'SUM'], diff: '最低', fall: 1, aval: 1, wind: 2, rock: 1, note: '長いが危ないところは少ない。氷河の上はスノーブリッジの近道があるが、崩れやすい' },
        { color: 'blue', name: '南東の氷河', keys: ['BCS', 'JS1', 'JE1', 'JE2', 'JS4', 'JT', 'SUM'], diff: '低', fall: 1, aval: 3, wind: 1, rock: 1, note: 'セラックの下は雪崩に注意。東の溝は行き止まり' },
        { color: 'green', name: '南壁', keys: ['BCS', 'JS1', 'JS2', 'JG1', 'JG2', 'JT', 'SUM'], diff: '中', fall: 3, aval: 2, wind: 1, rock: 4, note: '岩壁とスラブが続く。登壁の高い隊員が要る。落石が多い' },
      ],
    },
    {
      id: 'BCW',
      name: '西BC',
      xy: [0.07, 0.55],
      alt: 4560,
      advice: '西稜は風がまともに当たる。北西壁は壁ばかりで、熟練の隊向き',
      routes: [
        { color: 'red', name: '西稜', keys: ['BCW', 'JW1', 'JW2', 'JW3', 'JT', 'SUM'], diff: '中', fall: 3, aval: 1, wind: 5, rock: 2, note: 'ピナクルは崖伝いに巻ける。肩から南壁の上へ抜ける道がある' },
        { color: 'blue', name: '北西壁', keys: ['BCW', 'JW1', 'JN1', 'SUM'], diff: '高', fall: 4, aval: 3, wind: 3, rock: 4, note: '氷壁と岩壁が頂上まで続く。テントを張れる所がほとんどない' },
      ],
    },
  ],
  segs: [
    // ---- 南BC ----
    { id: 'S1', from: 'BCS', via: [[0.49, 0.87]], end: { id: 'JS1', name: '氷河の分岐', xy: [0.5, 0.8] },
      pts: [P('モレーン', 4450), P('氷河', 4530), P('氷河', 4620), P('氷河', 4700, 4, { good: true })] },
    { id: 'S2a', from: 'JS1', via: [[0.43, 0.77], [0.41, 0.71]], end: { id: 'JS2', name: '雪の台地', xy: [0.44, 0.66] },
      pts: [P('モレーン', 4780), P('モレーン', 4860), P('ガレ場', 4950), P('雪原', 5040), P('雪原', 5150, 4, { good: true })] },
    // 同じ2地点の間の別の道(短いが崩れやすい)
    { id: 'S2b', from: 'JS1', via: [[0.48, 0.72]], to: 'JS2', pts: [P('スノーブリッジ', 4880), P('セラック', 5010)] },
    { id: 'S3', from: 'JS2', via: [[0.46, 0.6]], end: { id: 'JS3', name: '南稜の取付', xy: [0.47, 0.54] },
      pts: [P('雪原', 5260), P('雪原', 5360), P('稜線', 5470), P('稜線', 5600)] },
    { id: 'S4', from: 'JS3', via: [[0.49, 0.47], [0.5, 0.42]], end: { id: 'JS4', name: '南の肩', xy: [0.52, 0.37] },
      pts: [P('稜線', 5720), P('稜線', 5850), P('ナイフリッジ', 5980), P('稜線', 6100), P('稜線', 6230), P('雪原', 6350, 3, { good: true })] },
    { id: 'S5', from: 'JS4', via: [[0.53, 0.32]], end: { id: 'JT', name: '頂上稜線', xy: [0.54, 0.27] },
      pts: [P('稜線', 6480), P('稜線', 6600), P('稜線', 6750)] },
    { id: 'S6', from: 'JT', via: [], end: { id: 'SUM', name: '頂上', xy: [0.55, 0.19] },
      pts: [P('稜線', 6870), P('稜線', 6980), P('ピーク', 7090)] },
    // 行き止まり(南稜の取付から西へ。ピナクルの先は崖)
    { id: 'DS', from: 'JS3', via: [[0.42, 0.51]], end: { id: 'DS1', name: '西の岩峰', xy: [0.38, 0.47] },
      pts: [P('ピナクル', 5690), P('ピナクル', 5770), P('ロック・クリフ', 5820)] },
    // 南東の氷河
    { id: 'B1', from: 'JS1', via: [[0.57, 0.77]], end: { id: 'JE1', name: '東の氷河', xy: [0.62, 0.71] },
      pts: [P('氷河', 4780), P('氷河', 4880), P('氷河', 5000, 3, { good: true })] },
    { id: 'B2', from: 'JE1', via: [[0.63, 0.65]], end: { id: 'JE2', name: '東の雪原', xy: [0.62, 0.57] },
      pts: [P('セラック', 5130), P('セラック', 5260), P('雪原', 5400), P('雪原', 5560, 3)] },
    { id: 'B3', from: 'JE2', via: [[0.6, 0.48], [0.56, 0.42]], to: 'JS4',
      pts: [P('雪原', 5720), P('雪壁', 5890), P('雪原', 6050), P('雪原', 6200)] },
    // 行き止まり(東の溝)
    { id: 'DE', from: 'JE1', via: [[0.7, 0.66]], end: { id: 'DE1', name: '東の溝', xy: [0.74, 0.6] },
      pts: [P('デブリ', 5120), P('デブリ', 5260), P('デブリ', 5380)] },
    // 南壁
    { id: 'G1', from: 'JS2', via: [[0.39, 0.62]], end: { id: 'JG1', name: '南壁の基部', xy: [0.35, 0.57] },
      pts: [P('ガレ場', 5270), P('ガレ場', 5420, 2)] },
    { id: 'G2', from: 'JG1', via: [[0.36, 0.48], [0.4, 0.4]], end: { id: 'JG2', name: '南壁の上', xy: [0.44, 0.33] },
      pts: [P('岩壁', 5620), P('岩壁', 5820), P('スラブ', 5990), P('氷壁', 6170), P('岩壁', 6350), P('ガレ場', 6520, 0, { lvl: 2 })] },
    { id: 'G3', from: 'JG2', via: [], to: 'JT', pts: [P('稜線', 6640)] },
    // ---- 西BC ----
    { id: 'W1', from: 'BCW', via: [[0.12, 0.53]], end: { id: 'JW1', name: '西の氷河', xy: [0.18, 0.47] },
      pts: [P('モレーン', 4680), P('氷河', 4760, 2), P('氷河', 4840), P('氷河', 4950, 4, { good: true })] },
    { id: 'W2', from: 'JW1', via: [[0.21, 0.41]], end: { id: 'JW2', name: '西稜の取付', xy: [0.25, 0.36] },
      pts: [P('ガレ場', 5080), P('ガレ場', 5200), P('雪原', 5350), P('稜線', 5500, 2)] },
    { id: 'W3a', from: 'JW2', via: [[0.29, 0.29]], end: { id: 'JW3', name: '西稜の肩', xy: [0.37, 0.26] },
      pts: [P('稜線', 5650), P('ナイフリッジ', 5790), P('ピナクル', 5940), P('稜線', 6100), P('雪原', 6290, 2)] },
    // 同じ2地点の間の別の道(ピナクルを崖伝いに巻く)
    { id: 'W3b', from: 'JW2', via: [[0.31, 0.36], [0.35, 0.31]], to: 'JW3', pts: [P('アイス・クリフ', 5760), P('アイス・クリフ', 5930), P('ロック・クリフ', 6120)] },
    { id: 'W4', from: 'JW3', via: [[0.46, 0.25]], to: 'JT', pts: [P('稜線', 6450), P('ナイフリッジ', 6600)] },
    // 片側だけの抜け道(西稜の肩から南壁の上へ。南壁の側からは見つからない)
    { id: 'X1', from: 'JW3', via: [[0.4, 0.31]], to: 'JG2', oneway: true, pts: [P('雪原', 6380), P('雪原', 6450)] },
    // 北西壁
    { id: 'N1', from: 'JW1', via: [[0.2, 0.36]], end: { id: 'JN1', name: '北西壁の基部', xy: [0.27, 0.2] },
      pts: [P('氷河', 5030), P('氷河', 5110), P('セラック', 5200), P('セラック', 5300), P('ガレ場', 5400, 2)] },
    { id: 'N2', from: 'JN1', via: [[0.36, 0.15]], end: { id: 'JN2', name: '北西壁の中段', xy: [0.4, 0.15] },
      pts: [P('氷壁', 5620), P('岩壁', 5830), P('雪壁', 6040, 0, { lvl: 1 }), P('スラブ', 6230)] },
    { id: 'N3', from: 'JN2', via: [[0.47, 0.15]], to: 'SUM',
      pts: [P('岩壁', 6400), P('氷壁', 6570), P('岩壁', 6730), P('アイス・クリフ', 6880), P('氷壁', 6990)] },
    // 隣の1地点だけの行き止まり(探査で1地点だけの道が見つかることがある。S33)
    { id: 'DN1', from: 'JN1', via: [], end: { id: 'DN1', name: '北西の氷瀑', xy: [0.25, 0.13] }, pts: [P('セラック', 5520)] },
    { id: 'DN2', from: 'JN2', via: [], end: { id: 'DN2', name: '北の岩塔', xy: [0.41, 0.09] }, pts: [P('ピナクル', 6300)] },
  ],
};

// ---- 地点ごとの安全度(隠した値。0〜100、100 なら起きない)と風の当たり方 ----
// 地形ごとの目安(仮。仕様書 §3.5.1 の文の傾向から)に、地点ごとのばらつきを足す(S43)。
// 好設営地点(good)は雪崩・落石とも 100(S119)。稜線は雪崩・落石が起きない(S68)
const SAFE = {
  雪原: [85, 95], 氷河: [80, 92], ガレ場: [90, 55], モレーン: [92, 65], 稜線: [100, 100], ナイフリッジ: [92, 92], ピナクル: [65, 40],
  岩壁: [70, 30], スラブ: [50, 40], 氷壁: [55, 60], 雪壁: [45, 75], アイス・クリフ: [60, 40], ロック・クリフ: [70, 35],
  セラック: [45, 80], デブリ: [25, 45], スノーブリッジ: [40, 90], ピーク: [100, 100],
};
// 風の当たり方 0〜1(稜線・ナイフリッジ・ピナクルは強い。西・北の側も強い。S41・S48)
const WINDY = { 稜線: 0.8, ナイフリッジ: 0.9, ピナクル: 0.85 };
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
function finish(p) {
  if (p.base) return { ...p, av: 100, rock: 100, wind: 0.2 };
  const [a0, r0] = SAFE[p.t] ?? (() => { throw new Error(`地形 ${p.t} の目安がない`); })();
  const j = (v) => (v >= 100 ? 100 : Math.max(0, Math.min(99, Math.round(v + (rnd() - 0.5) * 30))));
  const side = Math.max(0, (0.35 - p.x) / 0.35) * 0.3 + Math.max(0, (0.3 - p.y) / 0.3) * 0.3;
  const wind = Math.min(1, +((WINDY[p.t] ?? 0.3) + side).toFixed(2));
  return { ...p, av: p.good ? 100 : j(a0), rock: p.good ? 100 : j(r0), wind };
}

// ---- 展開 ----
const points = {};
const links = [];
for (const b of mountain.bcs) points[b.id] = { id: b.id, name: b.name, t: 'モレーン', alt: b.alt, x: b.xy[0], y: b.xy[1], tent: 99, base: true };
const lerpLine = (line, f) => {
  // 線の長さに沿って f(0〜1)の位置
  const seg = [];
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    const d = Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    seg.push(d);
    total += d;
  }
  let r = f * total;
  for (let i = 0; i < seg.length; i++) {
    if (r <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? r / seg[i] : 0;
      return [line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k];
    }
    r -= seg[i];
  }
};
for (const sg of mountain.segs) {
  const from = points[sg.from];
  if (!from) throw new Error(`${sg.id}: from ${sg.from} がない`);
  const endXY = sg.end ? sg.end.xy : [points[sg.to].x, points[sg.to].y];
  const line = [[from.x, from.y], ...sg.via, endXY];
  const n = sg.pts.length + (sg.end ? 0 : 1); // to があれば、最後の1区間は既存の地点へ
  let prev = sg.from;
  sg.pts.forEach((p, i) => {
    const last = sg.end && i === sg.pts.length - 1;
    const id = last ? sg.end.id : `${sg.id}.${i + 1}`;
    const [x, y] = last ? endXY : lerpLine(line, (i + 1) / n);
    const { t, alt, tent, ...rest } = p;
    points[id] = { id, name: last ? sg.end.name : undefined, t, alt, x: +x.toFixed(4), y: +y.toFixed(4), tent, ...rest, ...(id === mountain.summit ? { summit: true } : {}) };
    links.push({ a: prev, b: id, seg: sg.id, ...(sg.oneway ? { oneway: true } : {}) });
    prev = id;
  });
  if (!sg.end) links.push({ a: prev, b: sg.to, seg: sg.id, ...(sg.oneway ? { oneway: true } : {}) });
}
const out = { id: mountain.id, name: mountain.name, scale: mountain.scale, summit: mountain.summit, bcs: mountain.bcs.map(({ xy, alt, ...b }) => b), points: Object.values(points).map(finish), links };
writeFileSync('games/d-tozan/data/mountain1.json', JSON.stringify(out, null, 1) + '\n');
console.log(`地点 ${out.points.length}・つながり ${links.length}`);
