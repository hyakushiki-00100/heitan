// D 登山: 区間の定義から山の地図データ(JSON)を作る。
// 使い方: node scripts/d-build-mountain.mjs  → games/d-tozan/data/mountain1.json・mountain2.json
// 山の段階(S171): 1番目は易しい山(約7100m)、2番目は雪の山(約7600m。7000m 付近から寒く凍傷になりやすい)。名前と形は自作
// 地形は地点に付く(ユーザー確認 2026-12-16)。区間 = 分かれ道から次の分かれ道までの地点の並び。
// 区間の地点は、線(from → via… → 終点)の上に等間隔で置く。
import { writeFileSync } from 'node:fs';

/** 地点: [地形, 標高, 最初に張れるテント数, 追加の情報] */
const P = (t, alt, tent = 0, x = {}) => ({ t, alt, tent, ...x });

const mountain1 = {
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

// ---- 2番目の山: 雪の山(S171。手本の2番目「雪の山で、7000m 付近から寒く凍傷になりやすい」。形・名前・数は自作) ----
const mountain2 = {
  id: 'm2',
  name: '凍雲岳',
  scale: 7500,
  summit: 'SUM',
  // 7000m より上は、高さの割に寒い(500m で cold.drop ℃まで下がる。仮)
  cold: { above: 7000, drop: 8 },
  bcs: [
    {
      id: 'BCN',
      name: '北東BC',
      xy: [0.8, 0.86],
      alt: 4720,
      advice: '東稜は長いが素直。雪壁は短いが雪崩が多い。上の台地は広く寒い',
      routes: [
        { color: 'red', name: '東稜', keys: ['BCN', 'K1', 'K2', 'K3', 'KT', 'SUM'], diff: '低', fall: 2, aval: 2, wind: 3, rock: 1, note: '長い稜線。7000m を超えると急に冷え込む。予備のテントと酸素を' },
        { color: 'blue', name: '北東の雪壁', keys: ['BCN', 'K1', 'Q1', 'Q2', 'KT', 'SUM'], diff: '中', fall: 2, aval: 4, wind: 2, rock: 1, note: '雪壁の下は雪崩の通り道。雪の降った翌日は近づかない' },
      ],
    },
    {
      id: 'BCV',
      name: '南西BC',
      xy: [0.1, 0.82],
      alt: 4930,
      advice: '広い雪原は迷いやすく、雪崩も多い。南西稜は岩と氷の壁が続く',
      routes: [
        { color: 'red', name: '南西の雪原', keys: ['BCV', 'P1', 'P2', 'P3', 'KT', 'SUM'], diff: '中', fall: 1, aval: 4, wind: 3, rock: 1, note: '雪原の真ん中はテントを張れるが雪崩が届く。肩の下に安全な台地がある' },
        { color: 'blue', name: '南西稜', keys: ['BCV', 'P1', 'R1', 'R2', 'SUM'], diff: '高', fall: 4, aval: 2, wind: 4, rock: 3, note: '岩稜と氷壁。登壁の高い隊員が要る。頂上直下は風が強い' },
      ],
    },
  ],
  segs: [
    // ---- 北東BC ----
    { id: 'E1', from: 'BCN', via: [[0.77, 0.8]], end: { id: 'K1', name: '氷河の台地', xy: [0.74, 0.74] },
      pts: [P('モレーン', 4800), P('氷河', 4890), P('氷河', 4980), P('氷河', 5080, 4, { good: true })] },
    { id: 'E2', from: 'K1', via: [[0.74, 0.66]], end: { id: 'K2', name: '東稜の取付', xy: [0.71, 0.58] },
      pts: [P('セラック', 5200), P('雪原', 5330), P('雪原', 5460), P('雪原', 5600, 3, { good: true })] },
    { id: 'E3', from: 'K2', via: [[0.69, 0.5], [0.66, 0.43]], end: { id: 'K3', name: '東の肩', xy: [0.62, 0.37] },
      pts: [P('稜線', 5750), P('稜線', 5900), P('ナイフリッジ', 6050), P('稜線', 6200), P('稜線', 6370), P('雪原', 6560, 2, { lvl: 2 })] },
    { id: 'E4', from: 'K3', via: [[0.58, 0.31]], end: { id: 'KT', name: '頂上台地', xy: [0.55, 0.26] },
      pts: [P('稜線', 6720), P('稜線', 6880), P('雪原', 7050), P('雪原', 7200, 3, { good: true })] },
    { id: 'E5', from: 'KT', via: [], end: { id: 'SUM', name: '頂上', xy: [0.52, 0.17] },
      pts: [P('雪原', 7330), P('稜線', 7470), P('ピーク', 7620)] },
    // 東稜の途中から北へ: 行き止まり(雪庇の先は崖)
    { id: 'DK', from: 'K2', via: [[0.79, 0.52]], end: { id: 'DK1', name: '北の雪庇', xy: [0.84, 0.47] },
      pts: [P('稜線', 5700), P('アイス・クリフ', 5820)] },
    // 北東の雪壁
    { id: 'Q1', from: 'K1', via: [[0.66, 0.72]], end: { id: 'Q1', name: '雪壁の基部', xy: [0.6, 0.64] },
      pts: [P('デブリ', 5200), P('雪原', 5350), P('雪原', 5480, 2)] },
    { id: 'Q2', from: 'Q1', via: [[0.58, 0.52]], end: { id: 'Q2', name: '雪壁の上', xy: [0.56, 0.42] },
      pts: [P('雪壁', 5650), P('雪壁', 5830), P('氷壁', 6000), P('雪壁', 6180), P('雪壁', 6380), P('雪原', 6600, 2)] },
    { id: 'Q3', from: 'Q2', via: [[0.55, 0.34]], to: 'KT', pts: [P('雪原', 6750), P('雪原', 6900), P('雪原', 7050)] },
    // 雪壁の基部から東稜の取付へ抜ける道(短いが崩れやすい)
    { id: 'QX', from: 'Q1', via: [[0.66, 0.6]], to: 'K2', pts: [P('スノーブリッジ', 5550)] },
    // ---- 南西BC ----
    { id: 'V1', from: 'BCV', via: [[0.16, 0.77]], end: { id: 'P1', name: '雪原の入口', xy: [0.22, 0.72] },
      pts: [P('モレーン', 5000), P('ガレ場', 5100), P('雪原', 5210, 4, { good: true })] },
    { id: 'V2', from: 'P1', via: [[0.29, 0.64], [0.34, 0.57]], end: { id: 'P2', name: '広い雪原', xy: [0.38, 0.5] },
      pts: [P('雪原', 5330), P('雪原', 5450), P('雪原', 5560), P('雪原', 5680), P('雪原', 5800, 4)] },
    { id: 'V3', from: 'P2', via: [[0.41, 0.42]], end: { id: 'P3', name: '南西の肩', xy: [0.45, 0.35] },
      pts: [P('雪壁', 5980), P('雪原', 6170), P('雪原', 6360), P('雪原', 6550, 3, { good: true })] },
    { id: 'V4', from: 'P3', via: [[0.5, 0.3]], to: 'KT', pts: [P('雪原', 6750), P('稜線', 6950), P('稜線', 7100)] },
    // 広い雪原の西の端: 行き止まり(クレバス帯)
    { id: 'DV', from: 'P2', via: [[0.3, 0.45]], end: { id: 'DV1', name: '西のクレバス帯', xy: [0.25, 0.42] },
      pts: [P('氷河', 5850), P('セラック', 5950)] },
    // 南西稜
    { id: 'R1', from: 'P1', via: [[0.2, 0.62]], end: { id: 'R1', name: '南西稜の岩場', xy: [0.22, 0.52] },
      pts: [P('ガレ場', 5350), P('ガレ場', 5480), P('岩壁', 5640), P('ガレ場', 5800, 2)] },
    { id: 'R2', from: 'R1', via: [[0.27, 0.4], [0.33, 0.3]], end: { id: 'R2', name: '岩の塔', xy: [0.38, 0.23] },
      pts: [P('ピナクル', 5950), P('岩壁', 6120), P('稜線', 6280), P('スラブ', 6450), P('ナイフリッジ', 6620), P('ガレ場', 6820, 0, { lvl: 2 })] },
    { id: 'R3', from: 'R2', via: [[0.45, 0.18]], to: 'SUM',
      pts: [P('氷壁', 6980), P('岩壁', 7130), P('氷壁', 7270), P('稜線', 7400), P('稜線', 7510)] },
    // 岩の塔から頂上台地へ抜ける片側だけの道(台地の側からは見つからない)
    { id: 'RX', from: 'R2', via: [[0.47, 0.24]], to: 'KT', oneway: true, pts: [P('雪原', 7020), P('雪原', 7120)] },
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
function build(mountain, file) {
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
const out = { id: mountain.id, name: mountain.name, scale: mountain.scale, summit: mountain.summit, ...(mountain.cold ? { cold: mountain.cold } : {}), bcs: mountain.bcs.map(({ xy, alt, ...b }) => b), points: Object.values(points).map(finish), links };
writeFileSync(file, JSON.stringify(out, null, 1) + '\n');
console.log(`${mountain.name}: 地点 ${out.points.length}・つながり ${links.length}`);
}
// 山を足すとき: 帰り道で壁を登らせない(d-model-spec §5 #41)。作ったあと npx vitest run tozan-mapwall で検査する
// 乱数は山ごとに決まった種から(1番目の山の値を変えないため)
seed = 7;
build(mountain1, 'games/d-tozan/data/mountain1.json');
seed = 11;
build(mountain2, 'games/d-tozan/data/mountain2.json');
