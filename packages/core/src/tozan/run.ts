// D 登山(作り直し)の作戦: 時刻・隊・編成・移動・体力と持久力(第1期 1c)。
// 探査・工作(1d)、キャンプ・荷揚げ・食料(1e)、天気・アタック・撤収(1f)はこの上に足す。
// 番号は docs/d-checklist.md。仮の値には「仮」と書く。
import { Rng } from '../rng';
import { type TLink, type TMountain, type Terrain, TERRAIN, isStop, linkId, linkM, linkTerrain, linksAt, otherEnd, pointOf, roadsFrom, scoutWay } from './map';
import { MONTH_TEMP, MORNING_TEXT, SNOWY, WEATHER_RULES, type Weather, makeWeather } from './weather';
import { ITEM, ITEMS, type Goods, type Item, type Member, type Plan, type Rank, type Stat, MEALS_PER_PACK, STATS, STAT_MAX, TENT_PEOPLE, noGoods, rankOf, startProblems } from './plan';

// ---------------- 時刻(S22・S23・S24・S26・S28) ----------------
/** 1刻み(分) */
export const TICK = 10;
/** 起床(S23。手本どおり) */
export const WAKE = 5 * 60;
/** 食事の始まり(S24。手本どおり 5:00〜6:00 と 18:00〜19:00) */
export const MEALS = [5 * 60, 18 * 60];
export const MEAL_MIN = 60;
/**
 * 引き上げの時刻(S25・S28)。プレイヤーは決めない隠れた値で、隊ごとに幅がある(ユーザーの記憶 2026-12-16・17。隊の能力で違うかは推測)。
 * この時刻を過ぎてから、目的地に着いた・作業を終えた・待機中に新しい作業を命じられたときに「撤退したい」と言う。
 * 過ぎても LATE_GRACE 分のあいだ移動・作業が終わらないときも言う。
 * 式は仮: 12:00 + 隊の持久の平均 × 2分(10分単位。12:00〜16:00)。昼過ぎに渋りだす・14時という声に合わせた
 */
export function retreatAt(s: RunState, t: Team): number {
  const avg = t.members.reduce((a, id) => a + member(s, id).stats.stamina, 0) / t.members.length;
  return Math.max(12 * 60, Math.min(16 * 60, 12 * 60 + Math.round((avg * 2) / 10) * 10));
}
/** 引き上げの時刻を過ぎてもまだ移動・作業中のとき、要望が来るまでの時間(分。手本の長さはわからない。仮) */
export const LATE_GRACE = 120;
/** 暗くなる時刻(S26。月ごとの値は仮。11月は日が短く、6月は長い) */
export const DARK: Record<number, number> = { 3: 1110, 4: 1140, 5: 1150, 6: 1170, 7: 1170, 8: 1140, 9: 1110, 10: 1080, 11: 1040, 12: 1040, 1: 1050 };
const MONTH_DAYS: Record<number, number> = { 1: 31, 2: 28, 3: 31, 4: 30, 5: 31, 6: 30, 7: 31, 8: 31, 9: 30, 10: 31, 11: 30, 12: 31 };

// ---------------- 速さ・体(仮の値) ----------------
export const RULES = {
  /**
   * 速度(画面に出す数。手本は空荷の標準的な隊で約3000、2000を切ると注意。単位と式はわからない。§3.12・§5 #35)
   * = scale ×(0.7 + 隊でいちばん低い登攀 ÷ 200)(仮)
   */
  speedScale: 3000,
  /** 画面の速度を、道の長さに沿った m/時 にする倍率(仮: 3000 → 1000m/時) */
  mPerHour: 1 / 3,
  /** これを切ると注意を出す(手本のチュートリアル「2000以下にならないように」) */
  speedWarn: 2000,
  /** 夜に強行するときの速さの倍率(S26。仮) */
  night: 0.5,
  /** この風速(m/s)以上で目に見えて遅くなる(S27。手本どおり)。倍率は仮 */
  windSlow: 25,
  windSlowRate: 0.5,
  /** 安全を確保した隊は、風がこれより弱まると再開する(仮) */
  windResume: 22,
  /** 風の時間ごとの変わり方(手本は時間ごとに変わる。U 2026-12-23。幅と型は仮): 3時間おきの値を1 ± windSwing にして間をつなぐ */
  windSwing: 0.35,
  /** この風速以上で体力(持久力)の減りが増える(S27。境目と増え方は仮) */
  windTire: 15,
  windTireRate: 1.5,
  /** 1人が運べる重さ(kg)= base + per × 運搬(仮。式はわからない) */
  capBase: 10,
  capPer: 0.4,
  /** 持久力の増減(1時間あたり。仮) */
  staminaWalk: -6,
  staminaRest: 8,
  staminaSleep: 12,
  /** 持久力が0のまま動くと体力が減る(1時間あたり。仮) */
  lifeExhausted: -3,
  /** 持久力が半分以上あれば体力が戻る(1時間あたり。仮) */
  lifeRest: 2,
  /** 探査にかかる時間(分)。手本の動画で 60分(9:49→10:49)と 72分(9:19→10:31)。60 は仮(S215) */
  scoutMin: 60,
  /** 道が見つかる見込み = base + 隊員の探査の平均 ÷ 100(上限 max。仮。画面の「探査」は合計 S216) */
  scoutBase: 0.2,
  scoutMax: 0.9,
  /** 風が強い(windSlow 以上)ときの見つかりやすさの倍率(S51 天気が悪いと見つからない。仮) */
  scoutBadWeather: 0.5,
  /** 工作の速さ(m/時)= base + per × 能力(登攀セットは隊の登攀の平均、登壁セットは隊の登壁=いちばん高い1人。仮) */
  workBase: 100,
  workPer: 3,
  /** 工作の済んだ道は速く歩ける(済んだ割合 × この分だけ速い。仮) */
  workedBonus: 0.3,
  /** 壁を登る速さに登壁が効く: 地形の倍率 ×(base + 登壁 ÷ 100)(S39。仮) */
  wallSpeedBase: 0.5,
  // ---- 1e: キャンプ(S75〜S83。時間は仮) ----
  /** キャンプ設営にかかる時間(1張あたりの分。U 2026-12-23: 2時間。手本の読み取りは「半日ほど」) */
  campMin: 120,
  /** テント1張の撤去にかかる時間(分。仮) */
  tentMin: 30,
  /** テント1張の増設にかかる時間(分。U 2026-12-23: 設営と同じ) */
  tentAddMin: 120,
  /** 整地セット1個の整地にかかる時間(分。仮) */
  levelMin: 60,
  /** 整地セット1個で増えるテントの数の出方(この中から1つ。やってみないと分からない S82。仮) */
  levelGain: [0, 1, 1, 2],
  /** テントに入れずに眠ったとき(ビバーク)の持久力の戻り方の倍率(仮) */
  bivouacRest: 0.5,
  // ---- 1e: 食事・満腹度・士気(S85〜S95・S159。量は仮) ----
  /** 満腹度の上限(手本 0〜99) */
  fullMax: 99,
  /** 満腹度の減り(1時間)。休んでいるとき: 99→0 が4日と3時間(手本の検証) */
  fullRest: 1,
  /** 動いているとき(仮) */
  fullAct: 1.5,
  /** 1食で増える満腹度(仮) */
  fullMeal: 20,
  /** これを下回ると「腹が減った」(仮) */
  hungry: 15,
  /** これを下回ると体力が減る(手本「10台?」) */
  starve: 10,
  lifeStarve: -1,
  lifeEmpty: -3,
  /** 空腹のまま動かすと減る士気(1時間。仮) */
  moraleHungry: -4,
  /** 食べると戻る士気(1食。仮) */
  moraleMeal: 10,
  // ---- 2a: 高度順応・高度障害・睡眠・酸素(S110〜S113・S131〜S138・S231。量は仮) ----
  /** 眠っている間に1時間で上がる順応高度(m)。登った所までしか上がらない(仮) */
  accRate: 50,
  /** 順応高度より 1000m 高い所に1時間いると、高度障害が出る(1段階進む)見込み(仮) */
  amsRate: 0.12,
  /** 酸素を吸っている間の、高度障害の出方・進み方の倍率(S112「抑える。完全には止められない」。倍率は仮) */
  amsOxy: 0.3,
  /** 順応高度より低い所で休んでいると1段階治る時間(時間)。BC は早い(S126「BC で休養で完治」。仮) */
  amsHealBC: 8,
  amsHeal: 16,
  /** 中度の高度障害の隊員がいる隊の速さの倍率(S133「動きが鈍くなる」。仮) */
  amsSlow: 0.7,
  /** 意識のない隊員を運ぶ重さ(kg)と速さの倍率(S130・S134・S151「極端に落ちる」。重さは手本の遺体60kg を借りた。仮) */
  carriedKg: 60,
  /** 探査で見つかる横断の道の、下りの上限(m。U 2026-12-24「横断の道は見つかるように」。値は仮) */
  traverseDrop: 300,
  /** 倒れた・弱った隊員のせいで運搬の上限を超えた隊の速さの倍率(S151「速さが極端に落ちる」。値は仮) */
  carrySlow: 0.2,
  carriedSlow: 0.5,
  /** 睡眠 0〜99(手本の個人画面の「睡眠」)。起きていると1時間に減り、眠ると増える(仮) */
  sleepLoss: 3,
  sleepGain: 12,
  /** これを下回ると睡眠不足: 朝になっても昼まで眠ったまま動けない(S138。境目は仮) */
  sleepLow: 35,
  sleepUntil: 12 * 60,
  /** 酸素ボンベ1本で隊員1人が吸える時間(分。S112 手本どおり 12時間) */
  oxyMin: 720,
  // ---- 2b: 凍傷・体調不良・疲労・衰弱・気絶(S114・S127〜S130・S139・S150〜S154・S236。量は仮) ----
  /** 凍傷の蓄積(隠れた値。wiki「蓄積ダメージが一定の水準に達するたびに軽度→中度→重度」)。段階の境目 */
  fbLevels: [30, 60, 100],
  /** 外気にさらされているとき、寒さ(℃)が fbFrom を超えた分 × fbRate が1時間に溜まる */
  fbRate: 0.8,
  fbFrom: 5,
  /** テントの中は風がなく、さらに fbTent ℃ 暖かいとみなす(wiki「約6500mより高所ではテント待機中でも溜まる」) */
  fbTent: 6,
  /** ビバークはさらに溜まりやすい(wiki「7000mより高所のビバークはひと晩で重度も」) */
  fbBivouac: 1.5,
  /** 高度障害があると溜まりやすい(S127) */
  fbAms: 1.5,
  /** 夜と朝(10時まで)の冷え込み(℃。wiki「朝方は気温が低く進行が早い」)と、風1m/s あたりの冷え(℃) */
  coldNight: 6,
  coldWind: 0.3,
  /** 動いていない隊(風をよけている・迷走・ビバークなど)が受ける風の割合(U 2026-12-24。§5 #44) */
  stillWind: 0.5,
  /** テントで休んでいると1時間に減る蓄積(BC・ほか) */
  fbHealBC: 4,
  fbHeal: 2,
  /** 中度の凍傷(や負傷)で下がる能力の倍率(S129「登壁が下がる」) */
  impaired: 0.6,
  /** 体調不良になる見込み(1人1時間)。体力が半分を切ると illWeak 倍(S139) */
  illRate: 0.001,
  illWeak: 4,
  /** 体調不良が治るまでの休み(時間。BC・ほか) */
  illHealBC: 24,
  illHeal: 48,
  /** 体調不良の隊員がいる隊の速さの倍率(S139「かなり鈍く」) */
  illSlow: 0.5,
  /** 衰弱・昏睡の境目(体力。S154) */
  weak: 30,
  coma: 10,
  /** この高さより上では、休んでいても体力がわずかに減る(1時間。S152・wiki 衰弱) */
  highDrainAlt: 6000,
  highDrain: -0.3,
  /** 極度の睡眠不足(睡眠0)で気絶する時間(分。S150・S151「しばらくすると自然に治る」) */
  faintMin: 240,
  // ---- 2c: 災害・負傷・迷走(S10・S115〜S124・S142〜S149・S160・S190・S195・S212・S232。向きは手本どおり、量はすべて仮) ----
  /** 災害の起き方の全体の倍率(テストで 0 にして外す。遊びでは 1) */
  disasters: 1,
  // ---- 3d: イベント・雑談の無線(S158・S238。種類は手本どおり、起き方と効き目はすべて仮) ----
  /** イベントと雑談の起き方の全体の倍率(テストで 0 にして外す。遊びでは 1) */
  events: 1,
  /** 移動・運搬の到着を無線で知らせて止まるか(U 2026-12-22)。古いテストは切って、到着の無線は tozan-arrive.test.ts で確かめる */
  arriveRadio: true,
  /** 急ぎでない知らせ(BC に着いた・順応・回復・雑談・作業地点に着いた)は時計を止めない(U 2026-12-23。d-model-spec §5 #36) */
  quietNotices: true,
  /** 1日に1回(昼)、イベントが起きる見込み */
  eventRate: 0.2,
  /** 動いている隊が1時間に雑談の無線をよこす見込み(1隊1日1回まで) */
  chatRate: 0.05,
  /** 雪崩: 安全度0の地点に隊が1時間いると起きる見込み。(100−安全度)÷100 の2乗で効く(S44・S46) */
  avRate: 0.04,
  /** 隊のいないキャンプでも起きる(テントが壊れる。S118)。隊がいるときの何倍か */
  avIdle: 0.3,
  /** 同じ地点に隊が1つ増えるごとに増える割合(S121「危ない地点を複数の隊がうろうろ」) */
  avCrowd: 0.5,
  /** 7・8月(モンスーン)の倍率(A5「雪崩が多い」)と、昼すぎ(12〜18時)の倍率(S212 時間帯。向きも仮) */
  avMonsoon: 1.5,
  avAfternoon: 1.3,
  /** 雪崩をやり過ごす見込み = 隊の回避の平均 ÷ 100 × これ(S124・S149) */
  avDodge: 0.6,
  /** 雪崩に巻き込まれた隊が迷走する見込み(S120・S148) */
  avLost: 0.6,
  /** 落石: 安全度0の地点に1時間いると起きる見込み(S45)。当たった隊員が避ける見込み = 回避 ÷ 100 × rockDodge */
  rockRate: 0.03,
  rockDodge: 0.5,
  /** 滑落: 地形の倍率1の道を工作なしで1時間歩くと起きる見込み(S116)。風が slipWind を超えた 1m/s ごとに slipWindPer 増える(S103・S123) */
  slipRate: 0.015,
  slipWind: 10,
  slipWindPer: 0.2,
  /** 夜の滑落の倍率(S212 時間帯) */
  slipDark: 1.5,
  /** ザイルでつながった隊員が続けて落ちる見込み(S116)と、落ちた隊が迷走する見込み(S148) */
  slipChain: 0.5,
  slipLost: 0.5,
  /** 工作の済んだ道では、滑落・迷走の見込みと被害がこの割合まで減る(S116・S195。済んだ割合に比例) */
  workedSafe: 0.8,
  /** 夜に工作していない道を歩くと、1時間に迷走する見込み(S148)。天気の分は WEATHER_RULES の lost を足す */
  lostDark: 0.15,
  /** 迷走した隊が自力でルートに戻る見込み(1時間。S147「自力で戻ることもある」) */
  lostFind: 0.1,
  /** 雪の日に、雪崩安全度0のキャンプでテント1張が雪で潰れる見込み(1時間。S118 降雪) */
  snowTent: 0.02,
  /** 負傷が治るまで BC で休む時間(時間): 軽度→治る・中度→軽度(S143。中度の治り方はわからない) */
  injHealBC: 12,
  injMidBC: 48,
  /** 軽い負傷が BC 以外のキャンプ(テントの中)で自然に治る見込み(1時間。S143「中間キャンプで自然に治ることもある」) */
  injHealCamp: 0.02,
  /** 重い負傷(意識不明)の隊員の体力の減り(1時間。S145「何もしないと死亡」。BC では減らない。病院は 2d) */
  injDrain: -1,
  /** 若手だけの隊(登攀がみなこれ未満)は、強風の日に稜線を進めない(S123) */
  youngClimb: 40,
  // ---- 2d: 救助・捜索・重傷で隊を去る・隊長交代(S19・S26・S155〜S156・S161〜S163・S228・S233。量はすべて仮) ----
  /** 事故の被害の重さがこれ以上だと、その場で「重傷で隊を去る」(手本の即死の置き換え。S120・S122「新人は即死することがよくある」) */
  outInstant: 1.05,
  /** 捜索: 迷走した隊のいる地点に着いてから見つけるまでの時間(分) */
  searchMin: 60,
  // ---- 3a: 成長(S13・S14・S187・S241。量はすべて仮) ----
  /** 能力の伸び = 切り捨て(√練習量 × growRate)、1回の遠征で growMax まで(手本は1回で +2〜+9 程度) */
  growRate: 1,
  growMax: 9,
  /** 山で働いた隊員は、使わなかった能力もこれだけ伸びる(手本の「各能力 +2〜+9」。2026-12-24 ユーザー決定) */
  growBase: 2,
  /** アタックの練習量の倍率(S187「頂上近くからの連続アタックで育てる」) */
  attackPractice: 2,
  /** 高所経験値: 標高 expFrom m より上に1時間いると、(標高 − expFrom)÷ 1000 × expRate 溜まる */
  expFrom: 4000,
  expRate: 1,
};

/** 壁を進むのに要る隊の登壁(いちばん高い1人。S49)。足りないと「どうしても進めません」。境目は仮(氷雪壁は岩壁より登りやすい) */
export const WALL_NEED: Partial<Record<Terrain, number>> = { 岩壁: 45, スラブ: 50, 氷壁: 35, 雪壁: 35 };
/** 道具1セットで工作できる長さ(m。S72。手本どおり) */
export const KIT_M = 50;

/** リーダーが率いられる人数(S11・S214): 統率 ÷ 10 の切り捨て。手本の画面の5人(統率80→8人・56→5・58→5・92→9・47→4)で全部一致 */
export const leadCap = (lead: number): number => Math.floor(lead / 10);

// ---------------- 形 ----------------
export type Stock = Goods & { meal: number };
export const noStock = (): Stock => ({ ...noGoods(), meal: 0 });
export const STOCK_KEYS: (keyof Stock)[] = [...ITEMS, 'meal'];
export const stockKg = (s: Stock): number => ITEMS.reduce((a, k) => a + s[k] * ITEM[k].kg, 0) + s.meal * 1;

export interface RMember extends Member {
  /** 体力・持久力 0〜100(S12・S152) */
  life: number;
  stamina: number;
  /** 満腹度 0〜99(空腹。手本の値の幅) */
  full: number;
  /** 士気 0〜100(S159。仮) */
  morale: number;
  /** この食事でもう食べたか(食事のたびに付け直す) */
  ate?: boolean;
  team: string;
  /** 順応高度(m。S110・S131)。眠っている間に、登った高さ(high)まで少しずつ上がる */
  acc: number;
  /** この遠征で登ったいちばん高い所(m) */
  high: number;
  /** 高度障害 0=なし 1=軽度 2=中度 3=重度(S126・S132〜S134) */
  ams: number;
  /** 順応高度より低い所で休んだ時間(時間)。1段階治るまで数える */
  amsRest: number;
  /** 睡眠 0〜99(S138) */
  sleep: number;
  /** 順応が済んだと知らせたキャンプ(S110・S231) */
  accDone: string[];
  /** この遠征で酸素を吸ったか(S242 無酸素登頂の表彰。仮: 遠征のあいだに一度でも吸えば無酸素ではない) */
  oxyUsed: boolean;
  /** 凍傷の蓄積(隠れた値)と段階 0〜3(S114・S126〜S130) */
  fb: number;
  fbLv: number;
  /** 体調不良(S139)と、治るまでに休んだ時間 */
  ill: boolean;
  illRest: number;
  /** 気絶の残り(分。S150・S151) */
  faint: number;
  /** 負傷 0=なし 1=軽度 2=中度 3=重度(S142〜S146)と、BC で休んだ時間 */
  inj: number;
  injRest: number;
  /**
   * 重傷で隊を去る(手本の死亡の置き換え。S155・S163。2026-12-15 承認)。意識がなく運ばれる(60kg)。
   * BC に運ぶと麓の病院へ送られ、二度と参加できない(S156)
   */
  out: boolean;
  /** 遠征から外れた: 'out' 重傷で隊を去った/'hospital' 重い障害で麓の病院へ送られた(この遠征だけ。仮) */
  left?: 'out' | 'hospital';
  /** この遠征でやった仕事(能力ごとの練習量。時間で数える。撤収のあと能力の伸びになる。S13。第3期 3a) */
  work: Record<Stat, number>;
  /** 疲労・衰弱・昏睡を知らせたか(状態に入ったときに一度だけ) */
  told: { tired?: boolean; weak?: boolean; coma?: boolean };
}
/**
 * 命令(S19 のうち動くもの: 移動・帰還・BC帰還・探査・工作。停止は命令を消す)。
 * to は行き先(探査・工作は始める地点)。そこまで歩いてから、探査・工作を始める
 */
export type Order =
  | { kind: 'move'; to: string; label: MoveLabel }
  | { kind: 'scout'; to: string; label: '探査'; left: number | null }
  | { kind: 'work'; to: string; label: '工作'; working: boolean }
  /** キャンプの命令(S19・S75〜S83)。行き先に着いてから left 分かけて行う。n はテント・整地セットの数 */
  | { kind: 'camp'; to: string; label: 'キャンプ設営'; n: number; left: number | null }
  | { kind: 'tent'; to: string; label: 'テント増設' | 'テント撤去'; n: number; left: number | null }
  | { kind: 'level'; to: string; label: '整地工作'; n: number; left: number | null }
  /** 運搬(S88): from で item を n 個積んで to へ。着いたら止まる。置く数は着いてから編成で */
  | { kind: 'carry'; to: string; label: '運搬'; from: string; dest: string; item: Item; n: number; loaded: boolean }
  /** アタック(S164・S227): 頂上へ。登頂したら自分で帰還先へ帰る */
  | { kind: 'attack'; to: string; label: 'アタック' }
  /** 合流(S228): 相手の隊のいる地点へ行き、会えば1つの隊になる(推測) */
  | { kind: 'join'; to: string; label: '合流'; target: string }
  /** 捜索(S19・S161・S228): 迷走した隊のいる地点へ行き、left 分かけて探す。見つけると相手はルートに戻る */
  | { kind: 'search'; to: string; label: '捜索'; target: string; left: number | null };
/** 帰る命令(引き上げの要望の対象にならない) */
export type MoveLabel = '移動' | '帰還' | 'BC帰還' | 'キャンプ移動';
const isReturn = (o: Order | null): boolean => !!o && (o.label === '帰還' || o.label === 'BC帰還');
/** 探査で見つけた道(S33・S50)。確定した道だけ工作でき、頂上まで確定するとアタックできる(S52) */
export interface Road {
  id: string;
  from: string;
  to: string;
  /** つながりの id(from から順に) */
  links: string[];
  confirmed: boolean;
}
export interface Team {
  id: string;
  n: number;
  leader: string;
  members: string[];
  /** 地点にいるときの地点。道の途中なら、直前にいた地点 */
  at: string;
  /** 道の途中: どの地点からどの地点へ、何 m 進んだか */
  on: { from: string; to: string; m: number } | null;
  /** これからたどる地点(次の地点から行き先まで) */
  path: string[];
  order: Order | null;
  /** 帰るキャンプ(S20) */
  home: string;
  /** 持っている物資(携帯食料を含む) */
  goods: Stock;
  /** 夜を強行中(S26)。朝まで */
  force: boolean;
  /** ビバーク中(S26)。朝まで */
  bivouac: boolean;
  /** 強風で安全を確保して中断中(命令は残る)。風が弱まると自分で再開する(U 2026-12-23) */
  shelter: boolean;
  /** 「撤退したい」に「強行してくれ」と答えた日(その日はもう聞かない。仮) */
  pushedDay: number;
  /** 移動・作業が長引いて「撤退したい」と言った日(その日は二度言わない) */
  overdueDay: number;
  /** 食事の残り時間(分) */
  eating: number;
  /** 強風で「行動が困難」と言った日(S109。その日は二度言わない) */
  windDay: number;
  /** 雑談の無線をよこした日(S238。1日1回まで) */
  chatDay: number;
  /** 「腹が減った」を最後に言った時刻(分) */
  hungryAt: number;
  /** 使用中の酸素(S113): 残りを「隊員1人が吸える分」で持つ。本数 = 切り上げ(残り ÷ 720) */
  oxyLeft: number;
  /** 最後に使い始めた本数(切れたとき「続けて使う」の本数) */
  oxyN: number;
  /** 睡眠不足で、この時刻(分)まで眠ったまま動けない(S138) */
  sleepUntil: number;
  /** 迷走(S147): ルートを見失って一歩も動けない。無線は通じる */
  lost: boolean;
}
export type AskKind = 'morning' | 'dusk' | 'late' | 'dark' | 'scout' | 'report' | 'hungry' | 'campdone' | 'omen' | 'wind' | 'ams' | 'hurt' | 'oxy' | 'mild' | 'event' | 'chat';
export interface Ask {
  kind: AskKind;
  team?: string;
  /** 'late': 待機中に命じられて保留になっている命令 */
  order?: Order;
  /** 'scout': 見つけた道の id(null は見つからなかった) */
  road?: string | null;
  /** 'scout'・'report': 無線の文 */
  text?: string;
  /** 'scout': 見つけた道が頂上に届いた(S222) */
  summit?: boolean;
  /** 'ams'・'hurt'・病院へ送った知らせ: 誰が */
  member?: string;
}
export interface RunState {
  mountain: TMountain;
  seed: number;
  rngState: number;
  month: number;
  bc: string;
  /** 遠征の初日 0:00 からの分 */
  min: number;
  members: RMember[];
  teams: Team[];
  nextTeam: number;
  /** 分かっている(探査で見つけた)つながり。歩ける */
  known: string[];
  /** 探査で見つけた道 */
  roads: Road[];
  /** 工作の済んだ長さ(つながりの id → m)と、使った道具の数 */
  worked: Record<string, number>;
  kitsUsed: Record<string, number>;
  /** 地点に置いてある物資 */
  stock: Record<string, Stock>;
  /** キャンプ(テントを張った地点)。BC は最初からキャンプ。テントの数は 1e で */
  camps: string[];
  /** 地点ごとの張ってあるテントの数(S77)。BC はいくらでも泊まれる */
  tents: Record<string, number>;
  /** 整地をやってみた地点(整地できるか・これ以上できるかが分かった所。S82)。張れるテントの数は最初から見える(S246) */
  levelKnown: string[];
  /** 整地で増えたテントの上限(S78・S82) */
  leveled: Record<string, number>;
  /** 日ごとの天気(S100。添字0=1日目)。ない日は快晴・無風として扱う */
  weather: Weather[];
  /** 日ごとの風の基準(m/s。添字0=1日目)。天気から作る(テストでは直接決める) */
  windDay: number[];
  /** 返事を待っている連絡。あると時刻は止まる */
  asks: Ask[];
  /** 作戦日誌(S239・P8・S170。日ごとの出来事) */
  journal: { day: number; text: string }[];
  /** 登頂(S227): どの隊が・いつ・誰が */
  summits: { team: string; min: number; members: string[] }[];
  /** BC に最初から張ってあったテントの数(余剰に数えない) */
  bcFree: number;
  /** 撤収して作戦を終えた(S165・S166・S229・P7) */
  ended: { min: number; garbageKg: number; garbage: string[]; surplusKg: number; growth: Growth[] } | null;
  /** 出発したときの能力と高所経験値(成長の足跡の「前」。S241) */
  before: Record<string, { stats: Record<Stat, number>; exp: number }>;
  /** note: 時計を止めずに流した知らせ(画面の端に出す) */
  log: { min: number; text: string; note?: boolean }[];
}

export type R = { ok: true } | { ok: false; why: string };
const OK: R = { ok: true };
const NO = (why: string): R => ({ ok: false, why });

// ---------------- 便利 ----------------
export const day = (min: number): number => Math.floor(min / 1440) + 1;
export const tod = (min: number): number => min % 1440;
const hhmm = (m: number) => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
/** 時計(S22・S211): 月-日 時:分 */
export function clock(s: RunState): string {
  let mo = s.month;
  let d = day(s.min);
  while (d > MONTH_DAYS[mo]!) {
    d -= MONTH_DAYS[mo]!;
    mo = (mo % 12) + 1;
  }
  return `${mo}月${d}日 ${hhmm(tod(s.min))}`;
}
export const isDark = (s: RunState): boolean => tod(s.min) >= (DARK[s.month] ?? 1110) || tod(s.min) < WAKE;
export const member = (s: RunState, id: string): RMember => s.members.find((m) => m.id === id)!;
export const team = (s: RunState, id: string): Team | undefined => s.teams.find((t) => t.id === id);
/** 隊の呼び名: 隊長の名前で「○○隊」(手本の画面「内野隊」。2026-12-22 ユーザー決定)。地図の旗は番号のまま */
export const teamName = (s: RunState, t: Team): string => `${member(s, t.leader).name}隊`;
export const teamMembers = (s: RunState, t: Team): RMember[] => t.members.map((id) => member(s, id));
const log = (s: RunState, text: string) => s.log.push({ min: s.min, text });
/** 作戦日誌に書く(S239) */
const diary = (s: RunState, text: string) => s.journal.push({ day: day(s.min), text });

const CALM: Weather = { kind: '快晴', wind: 0, pressure: 0.5, cloud: 0 };
/** 今日の天気(S100)。作っていない日は快晴・無風 */
export const weatherNow = (s: RunState): Weather => s.weather[day(s.min) - 1] ?? CALM;
/** 気温(℃。S207)。月の基準 − 1000m ごとに 6.5℃ + 天気。式は仮(手本の画面 6月 4318m で 11℃ に合わせた) */
export function tempAt(s: RunState, point: string): number {
  return Math.round(tempAtAlt(s, pointOf(s.mountain, point).alt));
}
const tempAtAlt = (s: RunState, alt: number): number => (MONTH_TEMP[s.month] ?? 0) - (6.5 * (alt - 4000)) / 1000 + WEATHER_RULES[weatherNow(s).kind].temp - coldAt(s.mountain, alt) - RULES.coldNight * nightness(s.min);
/** 雪の山の上の方の寒さ(S171「7000m 付近から寒く凍傷になりやすい」。式は仮) */
export const coldAt = (m: TMountain, alt: number): number => (m.cold && alt > m.cold.above ? m.cold.drop * Math.min(1, (alt - m.cold.above) / 500) : 0);
/** 天気が悪い(雪・大雪・吹雪)か */
export const snowy = (s: RunState): boolean => SNOWY.includes(weatherNow(s).kind);
/** 風速(m/s)。その日の基準 × 地点の風の当たり方(S41・S48・S182)。式は仮 */
export function windAt(s: RunState, point: string): number {
  const base = s.windDay[day(s.min) - 1] ?? 0;
  return Math.round(base * windHour(s.seed, s.min) * (0.5 + pointOf(s.mountain, point).wind));
}
/** その時刻の風の倍率。1時間ごとに変わる(乱数の状態は使わないので、ほかの結果は変わらない) */
function windHour(seed: number, min: number): number {
  const hour = Math.floor(min / 60);
  const knot = Math.floor(hour / 3);
  const at = (k: number) => new Rng(seed * 100003 + k * 7919 + 1).next() * 2 - 1;
  const f = (hour - knot * 3) / 3;
  return 1 + RULES.windSwing * (at(knot) * (1 - f) + at(knot + 1) * f);
}
/** 夜の冷え込みの割合(0=昼、1=夜)。5時から9時に向けて暖まり、15時から19時に向けて冷える(仮) */
function nightness(min: number): number {
  const h = Math.floor(tod(min) / 60);
  if (h >= 19 || h < 5) return 1;
  if (h < 9) return (9 - h) / 4;
  return h <= 15 ? 0 : (h - 15) / 4;
}

// ---------------- 始める ----------------
/** 計画から作戦を始める。全員が1つの隊で BC にいる(S17。ユーザー確認)。物資は BC に置いてある */
/** 前の年までに分かった道(S183・第3期 3b。開いたルートの情報が翌年に残る) */
export interface Knowledge {
  known: string[];
  roads: Road[];
}
export function startRun(plan: Plan, seed: number, carry?: Knowledge): RunState {
  const probs = startProblems(plan);
  if (probs.length) throw new Error(`出発できない: ${probs.join('・')}`);
  const bc = plan.bc!;
  const members: RMember[] = plan.roster
    .filter((m) => plan.party.includes(m.id))
    .map((m) => ({
      ...m,
      stats: { ...m.stats },
      life: 100,
      stamina: 100,
      full: RULES.fullMax,
      morale: 100,
      team: 't1',
      // 順応高度は BC の高さから始める(仮。手本の個人画面は遠征前に 0m と出るが、BC で全員が障害になるわけではない)
      acc: pointOf(plan.mountain, bc).alt,
      high: pointOf(plan.mountain, bc).alt,
      ams: 0,
      amsRest: 0,
      sleep: 99,
      accDone: [],
      oxyUsed: false,
      fb: 0,
      fbLv: 0,
      ill: false,
      illRest: 0,
      faint: 0,
      inj: 0,
      injRest: 0,
      out: false,
      work: { life: 0, stamina: 0, carry: 0, scout: 0, climb: 0, wall: 0, dodge: 0, lead: 0 },
      told: {},
    }));
  const leader = members.reduce((a, b) => (b.stats.lead > a.stats.lead ? b : a)).id;
  const t: Team = {
    id: 't1',
    n: 1,
    leader,
    members: members.map((m) => m.id),
    at: bc,
    on: null,
    path: [],
    order: null,
    home: bc,
    goods: noStock(),
    force: false,
    bivouac: false,
    shelter: false,
    pushedDay: 0,
    overdueDay: 0,
    eating: 0,
    windDay: 0,
    chatDay: 0,
    hungryAt: -Infinity,
    oxyLeft: 0,
    oxyN: 0,
    sleepUntil: 0,
    lost: false,
  };
  const s: RunState = {
    mountain: plan.mountain,
    seed,
    rngState: new Rng(seed).state,
    month: plan.month!,
    bc,
    min: WAKE,
    members,
    teams: [t],
    nextTeam: 2,
    known: [],
    roads: [],
    worked: {},
    kitsUsed: {},
    stock: { [bc]: { ...plan.buy, meal: 0 } },
    camps: [bc],
    // BC には最初から人数分のテントが張ってある。計画で買ったテントとは別(U 2026-12-17)
    tents: { [bc]: Math.ceil(members.length / TENT_PEOPLE) },
    levelKnown: [bc],
    leveled: {},
    weather: [],
    windDay: [],
    asks: [{ kind: 'morning' }],
    log: [],
    journal: [],
    summits: [],
    bcFree: Math.ceil(members.length / TENT_PEOPLE),
    ended: null,
    before: Object.fromEntries(members.map((m) => [m.id, { stats: { ...m.stats }, exp: m.exp }])),
  };
  // 前の年までに見つけた道・確定した道は、最初から分かっている(S183。工作は持ち越さない。仮)
  if (carry) {
    s.known = [...carry.known];
    s.roads = carry.roads.map((r) => ({ ...r, links: [...r.links] }));
  }
  // 天気(S100・S107。作り方は仮)。シーズンより長めに作っておく
  s.weather = makeWeather(seed, s.month, 150);
  s.windDay = s.weather.map((w) => w.wind);
  s.asks[0]!.text = MORNING_TEXT[s.weather[0]!.kind];
  log(s, `${pointOf(s.mountain, bc).name ?? bc}に着いた。${members.length}人`);
  diary(s, `BC設営(${pointOf(s.mountain, bc).alt}m) 登山開始`);
  return s;
}

// ---------------- 隊の能力(S18) ----------------
/** 1人が運べる重さ(kg。仮) */
export const memberCap = (m: Member): number => RULES.capBase + ('fbLv' in m ? eff(m as RMember, 'carry') : m.stats.carry) * RULES.capPer;
/** 意識がない(自分で動けず、運ばれる): 重度の高度障害・重度の凍傷・気絶・昏睡(S130・S134・S151・S154) */
export const isDown = (m: RMember): boolean => m.out || m.ams >= 3 || m.fbLv >= 3 || m.inj >= 3 || m.faint > 0 || m.life < RULES.coma;
/** 山側(上)へ動けない隊員(S133・S129・S139・S141) */
export const cannotClimb = (m: RMember): boolean => isDown(m) || m.ams >= 2 || m.fbLv >= 2 || m.inj >= 2 || m.ill;
/** 能力が下がっている(中度以上の凍傷・負傷。S129・S144・S10) */
const impairedNow = (m: RMember): boolean => m.fbLv >= 2 || m.inj >= 2;
/** 障害で下がったあとの能力(統率は下げない。仮) */
export const eff = (m: RMember, k: Stat): number => (k !== 'lead' && impairedNow(m) ? Math.round(m.stats[k] * RULES.impaired) : m.stats[k]);
/** 隊員の障害の一覧(S125。画面の札とテストに使う) */
export function ailments(m: RMember): { name: string; lv: number }[] {
  if (m.out) return [{ name: '重傷(隊を去る)', lv: 3 }];
  const out: { name: string; lv: number }[] = [];
  const LV = ['', '軽度', '中度', '重度'];
  if (m.faint > 0) out.push({ name: '気絶', lv: 3 });
  else if (m.life < RULES.coma) out.push({ name: '昏睡', lv: 3 });
  if (m.ams) out.push({ name: `高度障害 ${LV[m.ams]}`, lv: m.ams });
  if (m.fbLv) out.push({ name: `凍傷 ${LV[m.fbLv]}`, lv: m.fbLv });
  if (m.inj) out.push({ name: `負傷 ${LV[m.inj]}`, lv: m.inj });
  if (m.ill) out.push({ name: '体調不良', lv: 2 });
  if (m.life >= RULES.coma && m.life < RULES.weak) out.push({ name: '衰弱', lv: 2 });
  if (m.stamina <= 0) out.push({ name: '疲労', lv: 1 });
  if (m.sleep < RULES.sleepLow) out.push({ name: '睡眠不足', lv: 1 });
  if (m.full < RULES.hungry) out.push({ name: '空腹', lv: m.full < RULES.starve ? 2 : 1 });
  return out;
}
/** 使用中の酸素の本数 */
export const oxyBottles = (t: Team): number => Math.ceil(t.oxyLeft / RULES.oxyMin);
/** 隊のいる高さ(m)。道の途中は進んだ割合で両端の間 */
export function altOf(s: RunState, t: Team): number {
  if (!t.on) return pointOf(s.mountain, t.at).alt;
  const a = pointOf(s.mountain, t.on.from).alt;
  const b = pointOf(s.mountain, t.on.to).alt;
  const len = linkM(s.mountain, linkOf(s, t.on.from, t.on.to));
  return Math.round(a + ((b - a) * t.on.m) / len);
}
const minStat = (s: RunState, t: Team, k: Stat) => Math.min(...teamMembers(s, t).map((m) => eff(m, k)));
const avgStat = (s: RunState, t: Team, k: Stat) => Math.round(teamMembers(s, t).reduce((a, m) => a + eff(m, k), 0) / t.members.length);
export interface TeamAbility {
  /** 速度(画面の数。荷の重さを入れる前の基本。地形・夜・風は入れない) */
  speed: number;
  /** 速度(画面の数。荷の重さを入れたもの) */
  speedLoaded: number;
  /** 登壁: いちばん高い1人(S49) */
  wall: number;
  scout: number;
  dodge: number;
  /** 運搬(kg): 運べる重さの合計 */
  cap: number;
  /** 総荷重量(kg) */
  load: number;
  /** 率いられる人数 */
  leadCap: number;
}
export function teamAbility(s: RunState, t: Team): TeamAbility {
  const speed = Math.round(RULES.speedScale * (0.7 + minStat(s, t, 'climb') / 200));
  // 意識のない隊員は運べず、運ばれる重さになる(S130・S134。仮)
  const cap = Math.round(teamMembers(s, t).reduce((a, m) => a + (isDown(m) ? 0 : memberCap(m)), 0));
  const load = stockKg(t.goods) + oxyBottles(t) * ITEM.oxy.kg + teamMembers(s, t).filter(isDown).length * RULES.carriedKg;
  // 速度 = 基本速度 ×(1 − 0.5 × 荷重 ÷ 運搬上限)。上限を超えると動けない(手本の画面で検算した式。§3.8)
  // ただし、全員が元気なら運べた荷なら、倒れた・弱った隊員を運んでとても遅く動く(S151。止めると道の途中で永久に動けなくなる)
  // 倒れた隊員だけで上限を超えるときは、地点で止まって合流を待つ。道の途中は誰も合流できないので、次の地点までは動ける
  const fit = teamMembers(s, t).reduce((a, m) => a + RULES.capBase + m.stats.carry * RULES.capPer, 0);
  const goodsKg = stockKg(t.goods) + oxyBottles(t) * ITEM.oxy.kg;
  const speedLoaded = cap <= 0 ? 0 : load <= cap ? Math.round(speed * (1 - (0.5 * load) / cap)) : goodsKg <= Math.round(fit) && (load - goodsKg <= cap || t.on) ? Math.round(speed * RULES.carrySlow) : 0;
  return {
    speed,
    speedLoaded,
    wall: Math.max(...teamMembers(s, t).map((m) => eff(m, 'wall'))),
    // 画面の探査は隊員の合計(S216: 8人の隊で 605)
    scout: teamMembers(s, t).reduce((a, m) => a + eff(m, 'scout'), 0),
    dodge: avgStat(s, t, 'dodge'),
    cap,
    load,
    leadCap: leadCap(member(s, t.leader).stats.lead),
  };
}

// ---------------- 編成(S11・S16・S17) ----------------
/** 編成できる隊: 地点にいて、命令を実行していない(移動中・作業中は編成できない) */
/** 編成できるか: 止まっている隊だけ。食事中もできる(手本は食事の時間に組み替えられる。S96 の不具合はそのため。2026-12-22) */
export const canForm = (t: Team): boolean => !t.on && !t.order;

/** 隊員を抜き出して新しい隊を作る。リーダーは抜き出した中で統率がいちばん高い人 */
export function newTeam(s: RunState, from: string, ids: string[]): R & { team?: Team } {
  const src = team(s, from);
  if (!src || !canForm(src)) return NO('移動中・作業中の隊は編成できない');
  if (!ids.length || ids.some((id) => !src.members.includes(id))) return NO('隊員の指定が正しくない');
  if (ids.length >= src.members.length) return NO('全員を抜くと元の隊と同じになる');
  const leader = ids.reduce((a, b) => (member(s, b).stats.lead > member(s, a).stats.lead ? b : a));
  const cap = leadCap(member(s, leader).stats.lead);
  if (ids.length > cap) return NO(`統率が足りない(${member(s, leader).name}が率いられるのは${cap}人まで)`);
  const t: Team = { ...src, id: `t${s.nextTeam}`, n: s.nextTeam, leader, members: [...ids], goods: noStock(), path: [], order: null, pushedDay: 0, overdueDay: 0, eating: 0, shelter: false, windDay: 0, chatDay: 0, hungryAt: -Infinity, oxyLeft: 0, oxyN: 0 };
  s.nextTeam++;
  src.members = src.members.filter((id) => !ids.includes(id));
  if (!src.members.includes(src.leader)) src.leader = src.members.reduce((a, b) => (member(s, b).stats.lead > member(s, a).stats.lead ? b : a));
  for (const id of ids) member(s, id).team = t.id;
  s.teams.push(t);
  return { ok: true, team: t };
}

/** 隊員を、同じ地点で止まっている別の隊へ移す。移す先が統率の上限なら移せない。最後の1人なら元の隊はなくなり、荷は移す先へ */
export function moveMember(s: RunState, id: string, to: string): R {
  const m = member(s, id);
  const src = team(s, m.team);
  const dst = team(s, to);
  if (!src || !dst || src === dst) return NO('隊の指定が正しくない');
  if (!canForm(src) || !canForm(dst)) return NO('移動中・作業中の隊は編成できない');
  if (src.at !== dst.at) return NO('同じ地点にいる隊どうしだけ');
  const cap = leadCap(member(s, dst.leader).stats.lead);
  if (dst.members.length + 1 > cap) return NO(`${teamName(s, dst)}は統率の上限(${cap}人)に達している`);
  src.members = src.members.filter((x) => x !== id);
  dst.members.push(id);
  m.team = dst.id;
  if (!src.members.length) {
    for (const k of STOCK_KEYS) dst.goods[k] += src.goods[k];
    dst.oxyLeft += src.oxyLeft;
    s.teams = s.teams.filter((t) => t !== src);
  } else if (src.leader === id) {
    src.leader = src.members.reduce((a, b) => (member(s, b).stats.lead > member(s, a).stats.lead ? b : a));
  }
  return OK;
}

export function setLeader(s: RunState, teamId: string, id: string): R {
  const t = team(s, teamId);
  if (!t || !t.members.includes(id)) return NO('隊員の指定が正しくない');
  if (!canForm(t)) return NO('移動中・作業中の隊は編成できない');
  const cap = leadCap(member(s, id).stats.lead);
  if (cap < t.members.length) return NO(`${member(s, id).name}の統率では${cap}人までしか率いられない`);
  t.leader = id;
  return OK;
}

/** 物資を移す(S17): 地点 ↔ 隊、または同じ地点の隊どうし。from/to は隊の id か 'here'(その地点に置いてある物資) */
export function moveGoods(s: RunState, teamId: string, other: string, item: keyof Stock, n: number): R {
  const t = team(s, teamId);
  if (!t || !canForm(t)) return NO('移動中・作業中の隊は物資を移せない');
  if (!Number.isInteger(n) || n === 0) return NO('数は0でない整数');
  let src: Stock;
  let dst: Stock;
  if (other === 'here') {
    // 物資を置けるのはキャンプ(テントのある地点)と BC だけ(U 2026-12-17)
    if (n < 0 && !s.camps.includes(t.at)) return NO('物資を置けるのはキャンプだけ');
    const here = (s.stock[t.at] ??= noStock());
    // n > 0: 地点 → 隊(積む)、n < 0: 隊 → 地点(置く)
    [src, dst] = n > 0 ? [here, t.goods] : [t.goods, here];
  } else {
    const o = team(s, other);
    if (!o || o === t || !canForm(o) || o.at !== t.at) return NO('同じ地点で止まっている隊どうしだけ');
    [src, dst] = n > 0 ? [o.goods, t.goods] : [t.goods, o.goods];
  }
  const k = Math.abs(n);
  if (src[item] < k) return NO('数が足りない');
  src[item] -= k;
  dst[item] += k;
  return OK;
}

// ---------------- 命令(S19・S20・S21) ----------------
const knownSet = (s: RunState) => new Set(s.known);
/** 分かっているつながりだけで、from から to への最短の地点の並び(from は含まない) */
export function knownPath(s: RunState, from: string, to: string): string[] | null {
  if (from === to) return [];
  const known = knownSet(s);
  const dist: Record<string, number> = { [from]: 0 };
  const prev: Record<string, string> = {};
  const open = new Set([from]);
  while (open.size) {
    let cur = '';
    let best = Infinity;
    for (const id of open) if (dist[id]! < best) [cur, best] = [id, dist[id]!];
    open.delete(cur);
    if (cur === to) break;
    for (const l of linksAt(s.mountain, cur)) {
      if (!known.has(linkId(l))) continue;
      const nx = otherEnd(l, cur);
      const d = best + linkM(s.mountain, l);
      if (d < (dist[nx] ?? Infinity)) {
        dist[nx] = d;
        prev[nx] = cur;
        open.add(nx);
      }
    }
  }
  if (!(to in dist)) return null;
  const out: string[] = [];
  for (let c = to; c !== from; c = prev[c]!) out.unshift(c);
  return out;
}
const linkOf = (s: RunState, a: string, b: string): TLink => s.mountain.links.find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))!;

/** 行き先までの道を t.path に入れる。道の途中からでも近い方の端から行く。行き先にいれば path は空 */
function routeTo(s: RunState, t: Team, to: string): R {
  if (t.on) {
    const L = linkOf(s, t.on.from, t.on.to);
    const len = linkM(s.mountain, L);
    const viaTo = knownPath(s, t.on.to, to);
    const viaFrom = knownPath(s, t.on.from, to);
    const cost = (p: string[] | null, start: string, first: number) => {
      if (!p) return Infinity;
      let d = first;
      let cur = start;
      for (const nx of p) {
        d += linkM(s.mountain, linkOf(s, cur, nx));
        cur = nx;
      }
      return d;
    };
    const cTo = cost(viaTo, t.on.to, len - t.on.m);
    const cFrom = cost(viaFrom, t.on.from, t.on.m);
    if (cTo === Infinity && cFrom === Infinity) return NO('分かっている道では行けない');
    if (cFrom < cTo) {
      // 向きを変えて戻る
      t.on = { from: t.on.to, to: t.on.from, m: len - t.on.m };
      t.at = t.on.from;
      t.path = [t.on.to, ...viaFrom!];
    } else t.path = [t.on.to, ...viaTo!];
    return OK;
  }
  const p = knownPath(s, t.at, to);
  if (!p) return NO('分かっている道では行けない');
  t.path = p;
  return OK;
}

/** 命令を出す。引き上げの時刻を過ぎて待機中の隊に新しい作業を命じると「今日はもう遅いので…」(S25) */
function give(s: RunState, t: Team, o: Order): R {
  const ab = teamAbility(s, t);
  if (s.ended) return NO('作戦は終わっている');
  // 統率を超えた隊(合流・救助のあと。S247)は、帰る命令だけ受ける(緊急なので仕方ない。仮)
  if (t.members.length > ab.leadCap && !isReturn(o)) return NO(`人数が多すぎて率いられない(${t.members.length}/${ab.leadCap}人)。編成で隊を分ける`);
  // 頂上にはアタックでだけ入れる(S164・S206)
  if (o.to === s.mountain.summit && o.kind !== 'attack') return NO('頂上へはアタックでだけ行ける');
  if (ab.speedLoaded === 0 && ab.cap > 0) return NO(`荷が重すぎて動けない(${Math.round(ab.load)}/${ab.cap}kg)`);
  // 中度以上の障害の隊員がいると、山側(上)へは動けない(S133・S141。行き先が今より高い命令を断る)
  const weak = teamMembers(s, t).find(cannotClimb);
  if (weak && pointOf(s.mountain, o.to).alt > altOf(s, t)) return NO(`${weak.name}の具合が悪く、上へは行けない(BC帰還・停止・下のキャンプへ)`);
  if (teamMembers(s, t).every(isDown)) return NO('全員が意識を失っていて動けない');
  if (t.lost) return NO('ルートを見失っていて動けない(迷走)');
  const wasOn = !!t.on;
  const r = routeTo(s, t, o.to);
  if (!r.ok) return r;
  if (!isReturn(o) && !t.order && !wasOn && isLate(s, t)) {
    t.path = [];
    s.asks.push({ kind: 'late', team: t.id, order: o });
    log(s, `${teamName(s, t)}: 「今日はもう遅いので…」`);
    return OK;
  }
  start(s, t, o);
  return OK;
}
function start(s: RunState, t: Team, o: Order): void {
  t.order = o;
  t.shelter = false;
  t.bivouac = false;
  if (o.kind === 'attack') {
    // アタック開始の無線(S227。手本「ただいまから、アタックを開始します」。文は自作)
    diary(s, `${teamName(s, t)} アタック開始`);
    report(s, t, 'これからアタックを始める。必ず登頂してくる');
  }
  log(s, `${teamName(s, t)}: ${o.label}(${pointOf(s.mountain, o.to).name ?? `${pointOf(s.mountain, o.to).alt}m 地点`}${o.kind === 'move' ? 'へ' : o.kind === 'scout' || o.kind === 'work' ? 'から' : o.kind === 'carry' ? 'で積む' : 'で'})`);
}

/** 移動の命令(S19 移動・帰還・BC帰還・キャンプ移動) */
export function orderMove(s: RunState, teamId: string, to: string, label: MoveLabel = '移動'): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (label === 'キャンプ移動' && !s.camps.includes(to)) return NO('キャンプのある地点だけ');
  // BC帰還は帰還先も BC に変える(S217。手本の説明「隊の帰還先をBCに変更し、帰還するように命令します」)
  if (t.at === to && !t.on) {
    if (label !== 'BC帰還') return NO('もうそこにいる');
    t.home = s.bc;
    return OK;
  }
  const r = give(s, t, { kind: 'move', to, label });
  if (r.ok && label === 'BC帰還') t.home = s.bc;
  return r;
}
/** キャンプ移動(S217): キャンプのある地点へ移動する。帰還先は変えない(手本の説明「あるキャンプに移動するように、隊に命令します」) */
export const orderCampMove = (s: RunState, teamId: string, to: string): R => orderMove(s, teamId, to, 'キャンプ移動');

/** 探査を始められる地点: BC と、見つけた道の上の地点 */
export function scoutable(s: RunState, point: string): boolean {
  return point === s.bc || s.roads.some((r) => r.from === point || r.to === point);
}
/** 探査の命令(S33・S50): 始める地点を選ぶ → 隊がそこへ移動 → 探査 → 報告。報告のとき隊は始めた地点に残る */
export function orderScout(s: RunState, teamId: string, at: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!scoutable(s, at)) return NO('探査を始められるのは BC と、見つけた道の端(分かれ道・行き止まり)だけ');
  return give(s, t, { kind: 'scout', to: at, label: '探査', left: null });
}

/** 確定(S52): 見つけた道を、使うルートとして固める(隊は要らない。仮)。確定した道だけ工作できる */
export function confirmRoad(s: RunState, id: string): R {
  const r = s.roads.find((x) => x.id === id);
  if (!r) return NO('その道はない');
  if (r.confirmed) return NO('もう確定している');
  r.confirmed = true;
  log(s, `${pointOf(s.mountain, r.from).name ?? `${pointOf(s.mountain, r.from).alt}m`}〜${pointOf(s.mountain, r.to).name ?? `${pointOf(s.mountain, r.to).alt}m`} の道を確定`);
  return OK;
}
const confirmedLinks = (s: RunState): Set<string> => new Set(s.roads.filter((r) => r.confirmed).flatMap((r) => r.links));
/** 工作できるつながり: 確定した道のうち、頂上に接する区間を除いたもの。頂上へはアタックでだけ入れるので、工作は手前で止まる(S164・S206) */
const workLinks = (s: RunState): Set<string> => {
  const ok = confirmedLinks(s);
  for (const l of linksAt(s.mountain, s.mountain.summit)) ok.delete(linkId(l));
  return ok;
};
/**
 * 工作の残り(S72・S73 の画面の助け): 確定した道のうち工作の済んでいない長さと、要るセットの数を道具ごとに。
 * 地形は低い方の端から見る(工作は上へ進む)。セットは1つのつながりごとに 50m で切り上げ、使った分を引く(work と同じ数え方)
 */
export function workLeft(s: RunState): Record<'rope' | 'wall', { m: number; kits: number }> {
  const out = { rope: { m: 0, kits: 0 }, wall: { m: 0, kits: 0 } };
  for (const id of workLinks(s)) {
    const l = s.mountain.links.find((x) => linkId(x) === id);
    if (!l) continue;
    const len = linkM(s.mountain, l);
    const done = s.worked[id] ?? 0;
    if (done >= len - 1e-6) continue;
    const low = pointOf(s.mountain, l.a).alt <= pointOf(s.mountain, l.b).alt ? l.a : l.b;
    const k = TERRAIN[linkTerrain(s.mountain, l, low)].kit;
    out[k].m += len - done;
    out[k].kits += Math.max(0, Math.ceil(len / KIT_M) - (s.kitsUsed[id] ?? 0));
  }
  out.rope.m = Math.round(out.rope.m);
  out.wall.m = Math.round(out.wall.m);
  return out;
}

/** 頂上まで確定しているか(S52。アタックが選べる) */
export function summitConfirmed(s: RunState): boolean {
  const ok = confirmedLinks(s);
  const seen = new Set([s.bc]);
  const q = [s.bc];
  while (q.length) {
    const cur = q.pop()!;
    if (cur === s.mountain.summit) return true;
    for (const l of linksAt(s.mountain, cur)) {
      const nx = otherEnd(l, cur);
      if (ok.has(linkId(l)) && !seen.has(nx)) {
        seen.add(nx);
        q.push(nx);
      }
    }
  }
  return false;
}

/** 工作の命令(S71): 範囲ではなく始める地点を指定する。確定した道を、頂上の方へ工作していく */
export function orderWork(s: RunState, teamId: string, at: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!nextWork(s, at, null) && !pathToWork(s, at)) return NO('この地点から先に、工作の済んでいない確定した道がない');
  return give(s, t, { kind: 'work', to: at, label: '工作', working: false });
}
/**
 * 工作済みの区間の先にある、工作の残る地点までの道(2026-12-23 の不具合の直し)。
 * 工作の済んだ確定した道だけを、BC から遠ざかる向きにたどる。いちばん近い所を選ぶ(同じならより高い所)
 */
function pathToWork(s: RunState, at: string): string[] | null {
  const ok = workLinks(s);
  const links = (p: string) => linksAt(s.mountain, p).filter((l) => ok.has(linkId(l)));
  const done = (l: TLink) => (s.worked[linkId(l)] ?? 0) >= linkM(s.mountain, l) - 1e-6;
  // BC からの道のり(確定した道)
  const far: Record<string, number> = { [s.bc]: 0 };
  const open = [s.bc];
  while (open.length) {
    open.sort((a, b) => far[a]! - far[b]!);
    const cur = open.shift()!;
    for (const l of links(cur)) {
      const nx = otherEnd(l, cur);
      const d = far[cur]! + linkM(s.mountain, l);
      if (d < (far[nx] ?? Infinity)) {
        far[nx] = d;
        open.push(nx);
      }
    }
  }
  if (far[at] === undefined) return null;
  const ahead = (from: string, l: TLink) => (far[otherEnd(l, from)] ?? Infinity) > far[from]!;
  let front: { id: string; path: string[] }[] = [{ id: at, path: [] }];
  while (front.length) {
    const next: typeof front = [];
    for (const f of front)
      for (const l of links(f.id))
        if (done(l) && ahead(f.id, l)) {
          const nx = otherEnd(l, f.id);
          next.push({ id: nx, path: [...f.path, nx] });
        }
    const hit = next.filter((n) => links(n.id).some((l) => !done(l) && ahead(n.id, l)));
    if (hit.length) return hit.reduce((a, b) => (pointOf(s.mountain, b.id).alt > pointOf(s.mountain, a.id).alt ? b : a)).path;
    front = next;
  }
  return null;
}
/** 次に工作するつながり: 確定していて、工作が済んでいないもの。登る向き(先の地点が高い)を選ぶ(仮) */
function nextWork(s: RunState, at: string, came: string | null): TLink | null {
  const ok = workLinks(s);
  const cands = linksAt(s.mountain, at).filter((l) => ok.has(linkId(l)) && otherEnd(l, at) !== came && (s.worked[linkId(l)] ?? 0) < linkM(s.mountain, l) - 1e-6);
  if (!cands.length) return null;
  return cands.reduce((a, b) => (pointOf(s.mountain, otherEnd(b, at)).alt > pointOf(s.mountain, otherEnd(a, at)).alt ? b : a));
}
/** 引き上げの時刻を過ぎていて、その日まだ強行を頼まれていない(夜は暗くなったときの報告で扱う) */
const isLate = (s: RunState, t: Team): boolean => !isDark(s) && tod(s.min) >= retreatAt(s, t) && t.pushedDay !== day(s.min);
/** 移動・探査・作業が終わったとき(S25): 引き上げの時刻を過ぎていて、帰るキャンプでなければ「撤退したい」 */
function afterTask(s: RunState, t: Team, o: Order): void {
  if (!isReturn(o) && t.at !== t.home && isLate(s, t)) {
    s.asks.push({ kind: 'dusk', team: t.id });
    log(s, `${teamName(s, t)}: 「撤退したい」`);
  }
}
/** アタック(S164・S227): 頂上まで確定していればできる。どこから出すかの決まりはわからない(手本は最終キャンプから。仮: どこからでも) */
export function orderAttack(s: RunState, teamId: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!summitConfirmed(s)) return NO('頂上までのルートがまだ確定していない');
  return give(s, t, { kind: 'attack', to: s.mountain.summit, label: 'アタック' });
}
/** 合流(S228): 相手の隊のいる地点へ行く。移動中・作業中の隊も出せる */
export function orderJoin(s: RunState, teamId: string, targetId: string): R {
  const t = team(s, teamId);
  const u = team(s, targetId);
  if (!t || !u || t === u) return NO('隊の指定が正しくない');
  if (u.on) return NO('相手の隊は道の途中にいる(止まっている隊にだけ合流できる。仮)');
  if (t.at === u.at && !t.on) {
    t.order = { kind: 'join', to: u.at, label: '合流', target: u.id };
    joined(s, t, u.id);
    return OK;
  }
  return give(s, t, { kind: 'join', to: u.at, label: '合流', target: u.id });
}

/**
 * 撤収(S165・S166・S229・P7): 全隊が BC にいればできる。キャンプ・物資が山に残っていても撤収でき、残したものはゴミになる(U 2026-12-17)。
 * 工作物をどう片付けるかはわからない(仕様書 §4 問い23)。手本の画面で、工作したルートでもゴミ0kgの例があるので、工作物はゴミに数えない(仮)。
 * 余剰物資 = BC と隊の手元に残った物資(BC に最初から張ってあったテントは数えない)
 */
export function withdraw(s: RunState): R {
  if (s.ended) return NO('もう撤収した');
  if (s.asks.length) return NO('返事を待っている連絡がある');
  const away = s.teams.filter((t) => t.on || t.at !== s.bc || t.order);
  // 重傷で隊を去った人だけの隊は、山に残したまま撤収できる(手本は遺体を置いたまま撤収できる。S156。扱いは仮)
  const stay = away.filter((t) => teamMembers(s, t).every((m) => m.out));
  if (away.length > stay.length) return NO(`全隊が BC に戻っていない(${away.filter((t) => !stay.includes(t)).map((u) => teamName(s, u)).join('・')})`);
  for (const t of stay)
    for (const m of teamMembers(s, t)) {
      m.left = 'out';
      diary(s, `${m.name} 山に残したまま撤収`);
    }
  const garbage: string[] = [];
  let garbageKg = 0;
  for (const p of new Set([...s.camps, ...Object.keys(s.stock)])) {
    if (p === s.bc) continue;
    const tents = s.tents[p] ?? 0;
    const kg = tents * ITEM.tent.kg + (s.stock[p] ? stockKg(s.stock[p]!) : 0);
    if (kg > 0) {
      garbage.push(`${ptName(s, p)} ${kg}kg`);
      garbageKg += kg;
    }
  }
  const left = noStock();
  for (const k of STOCK_KEYS) left[k] = (s.stock[s.bc]?.[k] ?? 0) + s.teams.reduce((a, t) => a + t.goods[k], 0);
  const freeRemoved = Math.max(0, s.bcFree - (s.tents[s.bc] ?? 0));
  left.tent = Math.max(0, left.tent - freeRemoved);
  const surplusKg = stockKg(left);
  diary(s, 'BC撤去');
  diary(s, '作戦終了');
  const growth = grow(s);
  s.ended = { min: s.min, garbageKg, garbage, surplusKg, growth };
  log(s, `撤収した。ゴミ ${garbageKg}kg・余剰物資 ${surplusKg}kg`);
  return OK;
}

/** 帰還: 帰るキャンプへ(S19・S20) */
export const orderHome = (s: RunState, teamId: string): R => orderMove(s, teamId, team(s, teamId)?.home ?? s.bc, '帰還');
/** BC帰還(S19) */
export const orderBC = (s: RunState, teamId: string): R => orderMove(s, teamId, s.bc, 'BC帰還');

/** いちばん近い下のキャンプへ(S144 の3択の1つ。分かっている道でたどれる、今より低いキャンプのうち近いもの) */
export function orderDown(s: RunState, teamId: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  const here = altOf(s, t);
  const start = t.on ? t.on.from : t.at;
  let best: string | null = null;
  let bestM = Infinity;
  for (const c of s.camps) {
    if (pointOf(s.mountain, c).alt >= here) continue;
    const p = knownPath(s, start, c);
    if (!p) continue;
    let m = 0;
    let cur = start;
    for (const nx of p) {
      m += linkM(s.mountain, linkOf(s, cur, nx));
      cur = nx;
    }
    if (m < bestM) [best, bestM] = [c, m];
  }
  if (!best) return NO('下にキャンプがない');
  return orderMove(s, teamId, best, 'キャンプ移動');
}

/**
 * 酸素を使い始める(S112・S113): 隊が持つボンベのうち n 本を使用中にする。隊員全員が吸い、1本で1人12時間。
 * 手本では編成の画面で本数を決める(止まっている隊だけ)。切れたときの「続けて使う」は動いていても使える
 */
export function useOxygen(s: RunState, teamId: string, n: number, anytime = false): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!anytime && !canForm(t)) return NO('移動中・作業中の隊は酸素の本数を変えられない');
  if (!Number.isInteger(n) || n < 1) return NO('本数は1以上');
  if (t.goods.oxy < n) return NO(`酸素ボンベが足りない(${t.goods.oxy}本)`);
  t.goods.oxy -= n;
  t.oxyLeft += n * RULES.oxyMin;
  t.oxyN = n;
  log(s, `${teamName(s, t)}: 酸素を${n}本使い始めた`);
  return OK;
}
/** 使用中止(S113): 使用中のボンベを未使用に戻す。吸いかけの1本は使い切ったものとする(仮) */
export function stopOxygen(s: RunState, teamId: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!canForm(t)) return NO('移動中・作業中の隊は酸素の本数を変えられない');
  if (t.oxyLeft <= 0) return NO('酸素を使っていない');
  const back = Math.floor(t.oxyLeft / RULES.oxyMin);
  t.goods.oxy += back;
  t.oxyLeft = 0;
  log(s, `${teamName(s, t)}: 酸素の使用をやめた(${back}本を戻した)`);
  return OK;
}
/** 停止(S19): 命令をやめて、その場(道の途中ならそこ)で止まる */
export function orderStop(s: RunState, teamId: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  t.order = null;
  t.path = [];
  log(s, `${teamName(s, t)}: 停止`);
  return OK;
}
/** 帰還先変更(S19・S20): キャンプのある地点だけ */
export function setHome(s: RunState, teamId: string, point: string): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!s.camps.includes(point)) return NO('キャンプのある地点だけ');
  t.home = point;
  return OK;
}

// ---------------- キャンプ(S75〜S83) ----------------
/** 張れるテントの数の上限: 地点の最初の広さ + 整地で増えた分(S77・S81・S82) */
export const tentCap = (s: RunState, point: string): number => (point === s.bc ? Infinity : pointOf(s.mountain, point).tent + (s.leveled[point] ?? 0));
/** 整地で増やせる上限。地図に lvl がなければ、最初の広さと同じだけ(仮)。BC と、最初の広さ0で lvl のない地点は整地できない */
export function levelMax(s: RunState, point: string): number {
  const p = pointOf(s.mountain, point);
  if (point === s.bc) return 0;
  return p.lvl ?? p.tent;
}
/**
 * キャンプの窓の数(S230): テント・収容人数・雪崩と落石の安全度(手本は Lv)・食料(食数 = パック×10 + 携帯食料)・総荷重量。
 * 手本の「総合Lv」は式がわからないので出さない
 */
export function campStats(s: RunState, point: string): { tents: number; beds: number; av: number; rock: number; meals: number; kg: number } {
  const st = s.stock[point] ?? noStock();
  const p = pointOf(s.mountain, point);
  return { tents: s.tents[point] ?? 0, beds: beds(s, point), av: p.av, rock: p.rock, meals: st.pack * MEALS_PER_PACK + st.meal, kg: stockKg(st) };
}
/** 泊まれる人数(1張3人。S75)。BC はいくらでも */
export const beds = (s: RunState, point: string): number => (s.tents[point] ?? 0) * TENT_PEOPLE;
const ptName = (s: RunState, id: string) => pointOf(s.mountain, id).name ?? `${pointOf(s.mountain, id).alt}m 地点`;

/**
 * キャンプ設営(S76・S80): 張るテントの数を決めて持って行き、半日かけてキャンプを作る。工作していない地点にも作れる。
 * 張れる数は場所ごとに上限があり、地点の窓に最初から出ている(S246。U 2026-12-17 の訂正: やってみないと分からないのは整地で増える数だけ)
 */
export function orderCamp(s: RunState, teamId: string, at: string, n = 1): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!Number.isInteger(n) || n < 1) return NO('数は1以上');
  if (s.camps.includes(at)) return NO('もうキャンプがある(テント増設を使う)');
  // 張れるテントの数は地点の窓に最初から出ている(S246。手本「設置0/最大4」)
  if (tentCap(s, at) < 1) return NO('ここにはテントを張れない(設置0/最大0)');
  if (n > tentCap(s, at)) return NO(`ここに張れるのは最大 ${tentCap(s, at)} 張`);
  if (t.goods.tent < n) return NO('持っているテントが足りない');
  return give(s, t, { kind: 'camp', to: at, label: 'キャンプ設営', n, left: null });
}
/** テント増設・撤去(S19・S83)。n 張。BC のテントも撤去できる */
/** その地点の作業に使える数: 隊の荷 + そこのキャンプに置いてある分(U 2026-12-24。d-model-spec §5 #42) */
export const usable = (s: RunState, t: Team, at: string, item: 'tent' | 'level'): number => t.goods[item] + (s.camps.includes(at) ? (s.stock[at]?.[item] ?? 0) : 0);
/** 1つ使う。キャンプに置いてある分から先に使う */
function useOne(s: RunState, t: Team, at: string, item: 'tent' | 'level'): void {
  const here = s.camps.includes(at) ? s.stock[at] : undefined;
  if (here && here[item] > 0) here[item]--;
  else t.goods[item]--;
}
const lack = (s: RunState, t: Team, at: string, item: 'tent' | 'level', name: string): string => `${name}が足りない(隊の荷 ${t.goods[item]}・キャンプ ${usable(s, t, at, item) - t.goods[item]})`;
export function orderTent(s: RunState, teamId: string, at: string, n: number, add: boolean): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!Number.isInteger(n) || n < 1) return NO('数は1以上');
  if (add) {
    if (!s.camps.includes(at)) return NO('キャンプのある地点だけ(先にキャンプ設営)');
    if (usable(s, t, at, 'tent') < n) return NO(lack(s, t, at, 'tent', 'テント'));
    if ((s.tents[at] ?? 0) + n > tentCap(s, at)) return NO(`張れるのはあと ${Math.max(0, tentCap(s, at) - (s.tents[at] ?? 0))} 張(設置${s.tents[at] ?? 0}/最大${tentCap(s, at)}。整地で増やせることがある)`);
  } else {
    if ((s.tents[at] ?? 0) < n) return NO('張ってあるテントが足りない');
    if ((s.tents[at] ?? 0) === n) {
      const why = cannotClose(s, at);
      if (why) return NO(why);
    }
  }
  return give(s, t, { kind: 'tent', to: at, label: add ? 'テント増設' : 'テント撤去', n, left: null });
}
/** 整地工作(S78・S82): 整地セットを何個使うかを決める。何張増えるかはやってみないと分からない */
export function orderLevel(s: RunState, teamId: string, at: string, n: number): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!Number.isInteger(n) || n < 1) return NO('数は1以上');
  // 整地できるか・どこまでできるかは、やってみて分かる(隊員が知らせてくる)。一度分かった所は命令の時に断る
  if (s.levelKnown.includes(at) && (s.leveled[at] ?? 0) >= levelMax(s, at)) return NO(levelMax(s, at) > 0 ? 'これ以上の整地は不可能' : 'ここは整地できない');
  if (usable(s, t, at, 'level') < n) return NO(lack(s, t, at, 'level', '整地セット'));
  return give(s, t, { kind: 'level', to: at, label: '整地工作', n, left: null });
}
/** 運搬(S88・S89): どこから・どこへ・何をいくつ。携帯食料は運べない(食料パックだけ) */
export function orderCarry(s: RunState, teamId: string, from: string, to: string, item: Item, n: number): R {
  const t = team(s, teamId);
  if (!t) return NO('隊がない');
  if (!(item in ITEM)) return NO('携帯食料は運搬では運べない(食料パックだけ)');
  if (!Number.isInteger(n) || n < 1) return NO('数は1以上');
  if (from === to) return NO('積む地点と行き先が同じ');
  if ((s.stock[from]?.[item] ?? 0) < 1) return NO(`${ptName(s, from)}に${ITEM[item].name}がない`);
  if (!knownPath(s, from, to)) return NO('分かっている道では行けない');
  return give(s, t, { kind: 'carry', to: from, label: '運搬', from, dest: to, item, n, loaded: false });
}

/** キャンプの作業が終わった(left が 0 になった) */
function jobDone(s: RunState, t: Team): void {
  const o = t.order!;
  const at = t.at;
  if (o.kind === 'camp') {
    const n = Math.min(o.n, t.goods.tent, tentCap(s, at));
    if (n < 1 || s.camps.includes(at)) {
      t.order = null;
      report(s, t, s.camps.includes(at) ? 'もうキャンプがある' : levelMax(s, at) > 0 ? 'このままではテントを張れない。整地すれば張れそうだ' : 'ここにはテントを張れない');
      return;
    }
    t.goods.tent -= n;
    s.tents[at] = n;
    s.camps.push(at);
    s.stock[at] ??= noStock();
    log(s, `${teamName(s, t)}: ${ptName(s, at)}にキャンプを作った(テント${n}張)`);
    diary(s, `${ptName(s, at)}にキャンプ設営(${pointOf(s.mountain, at).alt}m)`);
    // 設営を終えたら、帰還先をここに変えるかを聞いてくる(S220。3択)
    t.order = null;
    s.asks.push({ kind: 'campdone', team: t.id, text: `キャンプの設営を終えた${n < o.n ? `(ここには ${n} 張しか張れなかった)` : ''}。帰還先をこのキャンプに変えて、ここに留まるか?` });
    return;
  } else if (o.kind === 'tent') {
    if (o.label === 'テント増設') {
      if (usable(s, t, at, 'tent') < 1 || (s.tents[at] ?? 0) >= tentCap(s, at)) return stopJob(s, t, (s.tents[at] ?? 0) >= tentCap(s, at) ? `これ以上テントを張る場所がない(${s.tents[at] ?? 0}張)` : 'テントを使い切った');
      useOne(s, t, at, 'tent');
      s.tents[at] = (s.tents[at] ?? 0) + 1;
    } else {
      if ((s.tents[at] ?? 0) < 1) return stopJob(s, t, '撤去するテントがない');
      if (s.tents[at] === 1) {
        const why = cannotClose(s, at);
        if (why) return stopJob(s, t, `最後のテントを撤去できない。${why}`);
      }
      s.tents[at]!--;
      t.goods.tent++;
      if (s.tents[at] === 0 && at !== s.bc) closeCamp(s, at);
    }
    o.n--;
    if (o.n > 0 && (o.label === 'テント増設' || (s.tents[at] ?? 0) > 0)) {
      o.left = o.label === 'テント増設' ? RULES.tentAddMin : RULES.tentMin;
      return;
    }
    log(s, `${teamName(s, t)}: ${o.label}を終えた(${ptName(s, at)} テント${s.tents[at] ?? 0}張)`);
  } else if (o.kind === 'level') {
    if (!s.levelKnown.includes(at)) s.levelKnown.push(at);
    if (levelMax(s, at) <= 0) return stopJob(s, t, 'ここは整地できない');
    const rng = new Rng(s.rngState);
    const g = RULES.levelGain[Math.floor(rng.next() * RULES.levelGain.length)]!;
    s.rngState = rng.state;
    useOne(s, t, at, 'level');
    const before = s.leveled[at] ?? 0;
    s.leveled[at] = Math.min(levelMax(s, at), before + g);
    o.n--;
    if (s.leveled[at]! >= levelMax(s, at)) return stopJob(s, t, `これ以上の整地は不可能(テントは ${tentCap(s, at)} 張まで)`);
    if (o.n > 0 && usable(s, t, at, 'level') > 0) {
      o.left = RULES.levelMin;
      return;
    }
    log(s, `${teamName(s, t)}: 整地工作を終えた(${ptName(s, at)} テントは ${tentCap(s, at)} 張まで)`);
  }
  t.order = null;
  afterTask(s, t, o);
}
function stopJob(s: RunState, t: Team, text: string): void {
  t.order = null;
  report(s, t, text);
}
function report(s: RunState, t: Team, text: string): void {
  s.asks.push({ kind: 'report', team: t.id, text });
  log(s, `${teamName(s, t)}: 「${text}」`);
}
/** 急ぎでない知らせ: 時計を止めずに流す */
function notice(s: RunState, t: Team, text: string): void {
  if (!RULES.quietNotices) return report(s, t, text);
  s.log.push({ min: s.min, text: `${teamName(s, t)}: 「${text}」`, note: true });
}
/**
 * 最後のテントを撤去してよいか(U 2026-12-17)。撤去は BC から遠いキャンプから順に: この先(BC から見てここを通った先)に
 * キャンプが残っていると撤去できない。BC にはこの決まりはない(U 2026-12-17: キャンプや工作物が残っていても、
 * 全隊が BC にいれば撤収できる。残したテント・物資・工作物は残置したゴミになる。撤収は 1f)。
 * テントのない地点には物資を置けないので、物資が置いてあると撤去できない(仮。先に運び出す)
 */
export function cannotClose(s: RunState, at: string): string | null {
  if (at === s.bc) return null;
  const beyond = s.camps.filter((c) => c !== at && c !== s.bc && (knownPath(s, s.bc, c) ?? []).includes(at));
  if (beyond.length) return `先に、この先のキャンプ(${beyond.map((c) => ptName(s, c)).join('・')})を撤去する(撤去は BC から遠い方から)`;
  const st = s.stock[at];
  if (st && STOCK_KEYS.some((k) => st[k] > 0)) return '物資が置いてある。テントのない地点には物資を置けないので、先に運び出す';
  return null;
}
/** テントを全部撤去したキャンプ: ただの地点に戻る(U 2026-12-17)。ここを帰還先にしていた隊は BC へ(仮) */
function closeCamp(s: RunState, at: string): void {
  s.camps = s.camps.filter((c) => c !== at);
  for (const u of s.teams) if (u.home === at) u.home = s.bc;
  log(s, `${ptName(s, at)}のキャンプがなくなった`);
  diary(s, `${ptName(s, at)}のキャンプ撤去`);
}
/** 運搬で積む地点に着いた: 積めるだけ積んで行き先へ。足りない・重すぎるときは積める分だけ積んで知らせる(推測) */
function load(s: RunState, t: Team, o: Extract<Order, { kind: 'carry' }>): void {
  const here = (s.stock[t.at] ??= noStock());
  const ab = teamAbility(s, t);
  const room = Math.floor((ab.cap - ab.load) / ITEM[o.item].kg);
  const n = Math.max(0, Math.min(o.n, here[o.item], room));
  here[o.item] -= n;
  t.goods[o.item] += n;
  o.loaded = true;
  if (n < o.n) report(s, t, n === 0 ? `${ITEM[o.item].name}を積めなかった` : `${ITEM[o.item].name}は ${n} 個しか積めなかった(${here[o.item] < 1 && n < o.n ? '足りない' : '重すぎる'})`);
  else log(s, `${teamName(s, t)}: ${ITEM[o.item].name}を ${n} 個積んだ`);
  if (n === 0) {
    t.order = null;
    return;
  }
  o.to = o.dest;
  const r = routeTo(s, t, o.dest);
  if (!r.ok) {
    t.order = null;
    report(s, t, `行き先へ行けない(${r.why})`);
  }
}

// ---------------- 連絡への返事(S23・S25・S26・S34) ----------------
export type Answer =
  | 'go'
  | 'allwait'
  | 'retreat'
  | 'push'
  | 'bivouac'
  | 'forcehome'
  | 'force'
  | 'ahead'
  | 'again'
  | 'retry'
  | 'other'
  | 'home'
  | 'stay'
  | 'ok'
  | 'eatpack'
  | 'endure'
  | 'newhome'
  | 'oldhome'
  | 'shelter'
  | 'amshome'
  | 'amsrest'
  | 'amsgo'
  | 'tobc'
  | 'down'
  | 'oxymore'
  | 'oxysave'
  | 'chatok';
export const ANSWER_TEXT: Record<Answer, string> = {
  go: '今日の行動を始める',
  allwait: '全員待機',
  retreat: '了解、撤退してくれ',
  push: '申し訳ないが強行してくれ',
  // 暗くなった(S26・S218。手本は3択: ビバーク/無理をしてでもキャンプへ帰る/強行。文は自作)
  bivouac: '了解、ビバークしてくれ',
  forcehome: '夜道でもキャンプまで帰ってくれ',
  force: '夜も強行してくれ',
  // 探査の返事(S34。手本の3つ)
  ahead: '引き続き前方の探査を続けよ',
  again: '他のバリエーションルートは検討できないか?',
  // 見つからなかったとき(S221。手本は3択: 帰還/別の地点を探査/もう一度。文は自作)
  retry: 'もう一度探してみてくれ',
  other: '別の地点を探査させる',
  home: '探査を終了し、キャンプに帰還せよ',
  // 頂上まで届いたとき(S222。手本は2択: 帰還/その場で待機)・設営を終えたとき(S220)
  stay: 'その場で待機してくれ',
  ok: '了解',
  // 食事の時刻に携帯食料が足りない(S91・S219)。「食料パックから食べてくれ」はユーザーの記憶。我慢の文は自作
  eatpack: '食料パックから食べてくれ',
  endure: 'パックは開けるな。我慢してくれ',
  // キャンプの設営を終えた(S220。手本は3択: ここを帰還先に/元のキャンプへ帰還/その場で待機。文は自作)
  newhome: 'このキャンプを新しい帰還先とせよ',
  oldhome: '元のキャンプに帰還してくれ',
  // 強風で行動が困難(S109・S226。手本は2択: その場で安全を確保/強行。文は自作。強行は「申し訳ないが強行してくれ」と同じ)
  shelter: '了解。その場で安全を確保してくれ',
  // 軽い高度障害(S132・S232。手本は3択: 無理せず帰還/待機して休む/無理しないで続ける。文は自作)
  amshome: '無理をせず帰還してくれ',
  amsrest: 'その場で止まって休んでくれ',
  amsgo: '様子を見ながら続けてくれ',
  // 中度・重度(S133・S134・S144。wiki の3択: BC帰還/その場で停止/最寄りの谷側キャンプへ。文は自作)
  tobc: 'BC まで下ろしてくれ',
  down: 'いちばん近い下のキャンプへ下りてくれ',
  // 酸素が切れた(S113。続けるか温存するか。文は自作)
  oxymore: '予備のボンベを続けて使ってくれ',
  oxysave: '残りは温存してくれ',
  // 雑談の無線(S238。文は自作)
  chatok: 'そうか。気をつけて進んでくれ',
};
export function answersFor(k: AskKind, a?: Ask): Answer[] {
  if (k === 'morning') return ['go', 'allwait'];
  if (k === 'dusk' || k === 'late') return ['retreat', 'push'];
  if (k === 'dark') return ['bivouac', 'forcehome', 'force'];
  if (k === 'scout') return a?.road === null ? ['home', 'other', 'retry'] : a?.summit ? ['home', 'stay'] : ['ahead', 'again', 'home'];
  if (k === 'hungry') return ['eatpack', 'endure'];
  if (k === 'campdone') return ['newhome', 'oldhome', 'stay'];
  if (k === 'wind') return ['shelter', 'push'];
  if (k === 'ams') return ['amshome', 'amsrest', 'amsgo'];
  // 軽い凍傷(S128。wiki「続行するか中断するかを選べる」)
  if (k === 'mild') return ['amsgo', 'amsrest'];
  if (k === 'hurt') return ['tobc', 'stay', 'down'];
  if (k === 'oxy') return ['oxymore', 'oxysave'];
  if (k === 'chat') return ['chatok'];
  return ['ok'];
}

export function answer(s: RunState, i: number, a: Answer): R {
  const ask = s.asks[i];
  if (!ask || !answersFor(ask.kind, ask).includes(a)) return NO('その返事はできない');
  const t = ask.team ? team(s, ask.team) : undefined;
  s.asks.splice(i, 1);
  if (ask.kind === 'morning' && a === 'allwait') {
    for (const x of s.teams) {
      x.order = null;
      x.path = [];
    }
    log(s, '全員待機');
  }
  if ((ask.kind === 'dusk' || ask.kind === 'late') && t) {
    if (a === 'retreat') {
      if (t.at !== t.home || t.on) {
        const r = orderHome(s, t.id);
        if (!r.ok) log(s, `${teamName(s, t)}: 撤退できない(${r.why})`);
      } else if (ask.kind === 'late') log(s, `${teamName(s, t)}: 今日はここで休む`);
    } else {
      t.pushedDay = day(s.min);
      if (ask.kind === 'late' && ask.order) {
        const r = routeTo(s, t, ask.order.to);
        if (r.ok) start(s, t, ask.order);
        else log(s, `${teamName(s, t)}: 行けない(${r.why})`);
      }
    }
  }
  if (ask.kind === 'dark' && t) {
    if (a === 'force' || a === 'forcehome') {
      t.force = true;
      t.bivouac = false;
      log(s, `${teamName(s, t)}: 夜も強行${a === 'forcehome' ? 'してキャンプへ帰る' : ''}`);
      if (a === 'forcehome' && (t.at !== t.home || t.on)) {
        const r = orderHome(s, t.id);
        if (!r.ok) log(s, `${teamName(s, t)}: 帰れない(${r.why})`);
      }
    } else t.bivouac = true;
  }
  if (ask.kind === 'wind' && t && a === 'shelter') {
    // 命令は残して中断する。風が弱まると再開する(U 2026-12-23: 手本では自分で再開していた)
    t.shelter = true;
    log(s, `${teamName(s, t)}: その場で安全を確保して待つ`);
  }
  if (ask.kind === 'mild' && t && a === 'amsrest') orderStop(s, t.id);
  if (ask.kind === 'ams' && t) {
    const r = a === 'amshome' ? (t.at !== t.home || t.on ? orderHome(s, t.id) : OK) : a === 'amsrest' ? orderStop(s, t.id) : OK;
    if (!r.ok) log(s, `${teamName(s, t)}: ${r.why}`);
  }
  if (ask.kind === 'hurt' && t) {
    const r = a === 'tobc' ? orderBC(s, t.id) : a === 'down' ? orderDown(s, t.id) : OK;
    if (!r.ok) log(s, `${teamName(s, t)}: ${r.why}`);
  }
  if (ask.kind === 'oxy' && t && a === 'oxymore') {
    const r = useOxygen(s, t.id, Math.max(1, Math.min(t.oxyN, t.goods.oxy)), true);
    if (!r.ok) log(s, `${teamName(s, t)}: ${r.why}`);
  }
  if (ask.kind === 'campdone' && t) {
    if (a === 'newhome') {
      if (s.camps.includes(t.at)) t.home = t.at;
      log(s, `${teamName(s, t)}: 帰還先を${ptName(s, t.at)}に変えた`);
    } else if (a === 'oldhome') {
      const r = orderHome(s, t.id);
      if (!r.ok) log(s, `${teamName(s, t)}: 帰還できない(${r.why})`);
    }
  }
  if (ask.kind === 'hungry' && t && a === 'eatpack') {
    // 止まってパックを開けて食べる。開けた残りは携帯食料として隊が持つ(推測)
    for (const m of teamMembers(s, t)) m.ate = false;
    const n = feedFromPacks(s, t, t.goods, t.goods);
    if (n) {
      t.eating = MEAL_MIN;
      log(s, `${teamName(s, t)}: 食料パックを開けて食べた(${n}人)`);
    }
  }
  if (ask.kind === 'scout' && t) {
    const road = s.roads.find((r) => r.id === ask.road);
    // 'other'(別の地点を探査)と 'stay' はその場で止まる。別の地点は画面で選ぶ
    const r =
      a === 'ahead' && road
        ? orderScout(s, t.id, road.to)
        : a === 'again' || a === 'retry'
          ? orderScout(s, t.id, t.at)
          : a === 'home' && t.at !== t.home
            ? orderHome(s, t.id)
            : OK;
    if (!r.ok) log(s, `${teamName(s, t)}: ${r.why}`);
  }
  return OK;
}

// ---------------- 1刻み進める ----------------
/** 睡眠不足で昼まで眠ったまま(S138)のあいだは動かない */
const moving = (t: Team, now = Infinity) => !!t.order && !t.eating && !t.bivouac && !t.shelter && !t.lost && !(now < t.sleepUntil);

/** 地形の速さ: いま歩いているつながりの地形(S40)。壁は登壁が効く(S39)。工作が済んでいれば速い(S55) */
function terrainRate(s: RunState, t: Team): number {
  const from = t.on ? t.on.from : t.at;
  const to = t.on ? t.on.to : t.path[0]!;
  const L = linkOf(s, from, to);
  const ter = linkTerrain(s.mountain, L, from);
  let v = TERRAIN[ter].speed;
  if (TERRAIN[ter].cls === '壁') v *= RULES.wallSpeedBase + teamAbility(s, t).wall / 100;
  v *= 1 + (RULES.workedBonus * (s.worked[linkId(L)] ?? 0)) / linkM(s.mountain, L);
  return v;
}

/**
 * 隊の行き先・命令・残りの距離(S224。手本の隊の窓「C1↙帰還 109m」「6520m↖探査 67m」)。
 * 歩いていないときは m が null(作業中・待機中)。up は行き先が今いる所より高いか
 */
export function heading(s: RunState, t: Team): { to: string; label: string; m: number | null; up: boolean } | null {
  const o = t.order;
  if (!o) return null;
  const to = o.kind === 'carry' && o.loaded ? o.dest : o.to;
  let m: number | null = null;
  if (t.on || t.path.length) {
    let cur = t.at;
    let left = 0;
    let i = 0;
    if (t.on) {
      left += linkM(s.mountain, linkOf(s, t.on.from, t.on.to)) - t.on.m;
      cur = t.on.to;
      i = t.path[0] === t.on.to ? 1 : 0;
    }
    for (; i < t.path.length; i++) {
      left += linkM(s.mountain, linkOf(s, cur, t.path[i]!));
      cur = t.path[i]!;
    }
    m = Math.round(left);
  }
  const here = t.on ? t.on.from : t.at;
  return { to, label: o.label, m, up: pointOf(s.mountain, to).alt >= pointOf(s.mountain, here).alt };
}

/** いまの速さ(道の長さに沿った m/時): 荷の重さ・地形・夜・風を入れたもの */
export function speedNow(s: RunState, t: Team): number {
  if (!t.order || !(t.on || t.path.length)) return 0;
  let v = teamAbility(s, t).speedLoaded * RULES.mPerHour * terrainRate(s, t);
  if (isDark(s)) v *= RULES.night;
  if (windAt(s, t.at) >= RULES.windSlow) v *= RULES.windSlowRate;
  // 雪の日は風がなくても遅い(S104〜S106。倍率は仮)
  v *= WEATHER_RULES[weatherNow(s).kind].speed;
  // 中度の高度障害の隊員がいると鈍い(S133)。意識のない隊員を運ぶと極端に遅い(S151。倍率は仮)
  const ms = teamMembers(s, t);
  if (ms.some((m) => m.ams === 2)) v *= RULES.amsSlow;
  if (ms.some((m) => m.ill && !isDown(m))) v *= RULES.illSlow;
  if (ms.some(isDown)) v *= ms.every(isDown) ? 0 : RULES.carriedSlow;
  return v;
}

/** from から to へ進むのに要る登壁(0 = 要らない)と地形。要るのは登りだけで、下りはいつでも通れる(U 2026-12-24。d-model-spec §5 #38) */
export function wallNeed(s: RunState, from: string, to: string): { need: number; ter: Terrain } {
  const ter = linkTerrain(s.mountain, linkOf(s, from, to), from);
  if (pointOf(s.mountain, to).alt < pointOf(s.mountain, from).alt) return { need: 0, ter };
  // 雪の日は、登壁の低い隊が壁で動けなくなる(S104・S105。境目の上がり方は仮)
  const base = WALL_NEED[ter];
  return { need: base === undefined ? 0 : base + WEATHER_RULES[weatherNow(s).kind].wallNeed, ter };
}
/** 隊が to へ帰る道に、いまの登壁では登れない壁があれば最初の1つ(無ければ null)。尾根を越えて帰るときだけ起きる */
export function wallOnWay(s: RunState, t: Team, to: string): { at: string; ter: Terrain; need: number } | null {
  const start = t.on ? t.on.to : t.at;
  let from = start;
  for (const next of knownPath(s, start, to) ?? []) {
    if (next === from) continue;
    const w = wallNeed(s, from, next);
    if (teamAbility(s, t).wall < w.need) return { at: from, ...w };
    from = next;
  }
  return null;
}
/** 壁を進めるか(S49)。足りなければ「どうしても進めません」と報告して止まる */
function wallOk(s: RunState, t: Team, from: string, to: string): boolean {
  const { need, ter } = wallNeed(s, from, to);
  if (teamAbility(s, t).wall >= need) return true;
  t.order = null;
  t.path = [];
  s.asks.push({ kind: 'report', team: t.id, text: `${ter}がどうしても進めません(登壁 ${teamAbility(s, t).wall})` });
  log(s, `${teamName(s, t)}: 「どうしても進めません」(${ter})`);
  return false;
}

/** 若手だけの隊は、強風の日に稜線を先へ(上へ)進めない(S123。境目は仮)。下りは通れる(遅く、滑落しやすいまま。§5 #43)。止まって知らせる */
function windOk(s: RunState, t: Team, from: string, to: string): boolean {
  if (pointOf(s.mountain, to).alt <= pointOf(s.mountain, from).alt) return true;
  const ter = linkTerrain(s.mountain, linkOf(s, from, to), from);
  if (TERRAIN[ter].cls !== '稜線' || windAt(s, from) < RULES.windSlow) return true;
  if (teamMembers(s, t).some((m) => eff(m, 'climb') >= RULES.youngClimb)) return true;
  t.order = null;
  t.path = [];
  report(s, t, `風が強すぎて(${windAt(s, from)}m/s)、この${ter}を進めない`);
  return false;
}

function walk(s: RunState, t: Team): void {
  // 残り時間で数える(つながりごとに地形の速さが違うため)
  let left = TICK;
  while (left > 0 && (t.on || t.path.length)) {
    if (!t.on) {
      if (teamAbility(s, t).speedLoaded === 0) {
        t.order = null;
        t.path = [];
        report(s, t, '荷が重すぎて動けない。荷を置くか、隊を組み替えてくれ');
        return;
      }
      if (!wallOk(s, t, t.at, t.path[0]!) || !windOk(s, t, t.at, t.path[0]!)) return;
      t.on = { from: t.at, to: t.path[0]!, m: 0 };
    }
    const v = speedNow(s, t);
    if (v <= 0) return;
    const len = linkM(s.mountain, linkOf(s, t.on.from, t.on.to));
    const need = ((len - t.on.m) / v) * 60;
    if (left < need) {
      t.on.m += (v * left) / 60;
      left = 0;
    } else {
      left -= need;
      t.at = t.on.to;
      t.on = null;
      t.path.shift();
      if (!t.path.length) arrive(s, t, true);
      if (!t.path.length) return;
    }
  }
}
/**
 * 行き先に着いた: 移動なら終わり。探査・工作はそこで始める。
 * 探査とキャンプ設営は、歩いて着いたときに無線で知らせてくる(S215・S220。手本「目的地に到着しました。これより探査を開始します」
 * 「キャンプ建設予定地に到着しました」。文は自作)。いる地点で始めるとき(もう一度の探査など)は知らせない(仮)
 */
function arrive(s: RunState, t: Team, walked = false): void {
  const o = t.order!;
  if (o.kind === 'move') {
    // 移動(帰還・BC帰還を含む)で着いたときも無線で知らせて止まる(U 2026-12-22: 手本は移動・運搬の到着でも無線が来て止まった。文は自作)
    const p = pointOf(s.mountain, t.at);
    const msg = p.name ? `${p.name}(${p.alt}m)に着いた` : `${p.alt}m 地点に着いた`;
    if (RULES.arriveRadio) (t.at === s.bc && !t.on ? notice : report)(s, t, `${msg}。指示を待つ`);
    else log(s, `${teamName(s, t)}: ${msg}`);
    t.order = null;
    afterTask(s, t, o);
  } else if (o.kind === 'scout') {
    o.left = RULES.scoutMin;
    if (walked) notice(s, t, '目的地に着いた。これから探査を始める');
  } else if (o.kind === 'work') o.working = true;
  else if (o.kind === 'attack') summit(s, t);
  else if (o.kind === 'join') joined(s, t, o.target);
  else if (o.kind === 'search') {
    o.left = RULES.searchMin;
    if (walked) notice(s, t, '捜索する地点に着いた。これから探す');
  }
  else if (o.kind === 'camp') {
    o.left = RULES.campMin * Math.max(1, Math.min(o.n, t.goods.tent, tentCap(s, t.at)));
    if (walked) notice(s, t, 'キャンプを作る地点に着いた。これから設営する');
  }
  else if (o.kind === 'tent') o.left = o.label === 'テント増設' ? RULES.tentAddMin : RULES.tentMin;
  else if (o.kind === 'level') o.left = RULES.levelMin;
  else if (o.kind === 'carry') {
    if (!o.loaded) load(s, t, o);
    else {
      // 行き先で止まって次の指示を待つ(S88)。置く数は編成で
      const msg = `運搬で${ptName(s, t.at)}に着いた(${ITEM[o.item].name} ${t.goods[o.item]}個)`;
      if (RULES.arriveRadio) report(s, t, `${msg}。置く数は編成で`);
      else log(s, `${teamName(s, t)}: ${msg}`);
      t.order = null;
      afterTask(s, t, o);
    }
  }
}

/** 登頂(S227): 無線で知らせ、記録し、自分で帰還先へ帰る(手本「これより、キャンプに向かって出発します」) */
function summit(s: RunState, t: Team): void {
  const alt = pointOf(s.mountain, t.at).alt;
  s.summits.push({ team: t.id, min: s.min, members: [...t.members] });
  diary(s, `登頂成功 ${teamName(s, t)} ${hhmm(tod(s.min))}(${teamMembers(s, t).map((m) => m.name).join('・')})`);
  log(s, `${teamName(s, t)}: 登頂(${alt}m)`);
  t.order = null;
  report(s, t, `登頂した! ${clock(s)}・標高 ${alt}m。これからキャンプへ向かう`);
  const r = orderHome(s, t.id);
  if (!r.ok) log(s, `${teamName(s, t)}: 帰還できない(${r.why})`);
}
/**
 * 合流(S228・S247): 相手の隊が同じ地点に止まっていれば、1つの隊になる(相手の隊長が率いる)。統率を超えてもよい(緊急。推測)。
 * 手本の画面に「統率 8/5」の隊があることからの推測(確信度 中)
 */
function joined(s: RunState, t: Team, targetId: string): void {
  const u = team(s, targetId);
  t.order = null;
  if (!u || u.on || u.at !== t.at) {
    report(s, t, '合流する相手の隊が見当たらない');
    return;
  }
  for (const id of t.members) member(s, id).team = u.id;
  u.members.push(...t.members);
  for (const k of STOCK_KEYS) u.goods[k] += t.goods[k];
  u.oxyLeft += t.oxyLeft;
  s.teams = s.teams.filter((x) => x !== t);
  report(s, u, `予定どおり${teamName(s, t)}と会い、合流した(${u.members.length}人)`);
}

/** 1回の探査で道が見つかる見込み(S51: 探査の能力が低い・天気が悪いと見つかりにくい。式は仮) */
export function scoutChance(s: RunState, t: Team): number {
  let p = Math.min(RULES.scoutMax, RULES.scoutBase + avgStat(s, t, 'scout') / 100);
  if (windAt(s, t.at) >= RULES.windSlow || snowy(s)) p *= RULES.scoutBadWeather;
  return p;
}
/** 探査の結果と無線の文(S33・S51) */
function scoutDone(s: RunState, t: Team): void {
  // 報告そのものが作業の区切り。返事(前方・他のルート・帰還)で次が決まるので、ここでは「撤退したい」は出さない
  const known = new Set(s.known);
  // 探査で見つかるのは上へのルートと横断の道だけ(U 2026-12-23。d-model-spec §5 #39)
  const been = new Set([s.bc, ...s.mountain.links.filter((l) => known.has(linkId(l))).flatMap((l) => [l.a, l.b])]);
  const cands = roadsFrom(s.mountain, t.at, known).filter((r) => scoutWay(s.mountain, t.at, r.to, RULES.traverseDrop, been));
  const rng = new Rng(s.rngState);
  const p = scoutChance(s, t);
  const hit = rng.next() < p;
  const pick = cands.length ? cands[Math.floor(rng.next() * cands.length)]! : null;
  s.rngState = rng.state;
  t.order = null;
  if (!cands.length || !hit || !pick) {
    const text = !cands.length ? 'この地点からは、もう新しい道は見つからない' : '道が見つからなかった';
    s.asks.push({ kind: 'scout', team: t.id, road: null, text });
    log(s, `${teamName(s, t)}: 探査「${text}」`);
    return;
  }
  const road: Road = { id: `r${s.roads.length + 1}`, from: t.at, to: pick.to, links: pick.links.map(linkId), confirmed: false };
  s.roads.push(road);
  s.known.push(...road.links);
  const summit = road.to === s.mountain.summit;
  const text = roadText(s, road) + (summit ? '。頂上までの道を確保した。あとはアタックするだけだ' : '');
  s.asks.push({ kind: 'scout', team: t.id, road: road.id, text, ...(summit ? { summit: true } : {}) });
  log(s, `${teamName(s, t)}: 探査「${text}」`);
}
/** 見つけた道の説明(S33): 長さ・地形・行き着く先・危険な近道・キャンプ適地 */
export function roadText(s: RunState, r: Road): string {
  const m = s.mountain;
  const pts: string[] = [];
  let cur = r.from;
  let len = 0;
  for (const id of r.links) {
    const l = m.links.find((x) => linkId(x) === id)!;
    len += linkM(m, l);
    cur = otherEnd(l, cur);
    pts.push(cur);
  }
  const end = pointOf(m, r.to);
  const ts = [...new Set(pts.map((id) => pointOf(m, id).t))];
  const endText = end.summit ? '頂上に出る' : linksAt(m, r.to).length === 1 && !end.base ? '先は行き止まりのようだ' : isStop(m, r.to) ? '先は分かれ道' : '';
  const danger = ts.filter((x) => ['スノーブリッジ', 'デブリ', 'ピナクル', 'スラブ'].includes(x));
  const good = pts.some((id) => pointOf(m, id).good);
  return [
    `${end.alt}m まで ${pts.length}地点・約${Math.round(len)}m の道を見つけた`,
    `地形は ${ts.join('・')}`,
    endText,
    danger.length ? `${danger.join('・')}を通る危ない道だ` : '',
    good ? 'キャンプ設営にちょうどいい所がある' : '',
  ]
    .filter(Boolean)
    .join('。');
}

/** 工作(S71〜S74): 確定した道を登る向きに工作していく。道具を使い切ると止まって指示を待つ */
function work(s: RunState, t: Team): void {
  const o = t.order as Extract<Order, { kind: 'work' }>;
  let left = TICK;
  while (left > 0) {
    if (!t.on) {
      const l = nextWork(s, t.at, null);
      if (!l) {
        // 次の区間が工作済みで、その先に残りがある: 歩いて越える(着くと arrive で工作に戻る)
        const path = pathToWork(s, t.at);
        if (path) {
          t.path = path;
          o.working = false;
          return;
        }
        // 確定したルートの先端まで工作した: 知らせて、自分で帰還する(S223。手本「これ以上先の登攀ルートは未定です。帰還します」)
        log(s, `${teamName(s, t)}: 工作が終わった(${pointOf(s.mountain, t.at).alt}m)`);
        t.order = null;
        const ok = confirmedLinks(s);
        const under = linksAt(s.mountain, t.at).some((l) => otherEnd(l, t.at) === s.mountain.summit && ok.has(linkId(l)));
        report(s, t, under ? '頂上の手前まで工作した。この先はアタックで登る。帰還する' : 'この先のルートはまだ確定していない。帰還する');
        if (t.at !== t.home) {
          const r = orderHome(s, t.id);
          if (!r.ok) log(s, `${teamName(s, t)}: 帰還できない(${r.why})`);
        }
        return;
      }
      const to = otherEnd(l, t.at);
      if (!wallOk(s, t, t.at, to)) return;
      t.on = { from: t.at, to, m: 0 };
    }
    const L = linkOf(s, t.on.from, t.on.to);
    const id = linkId(L);
    const len = linkM(s.mountain, L);
    const kit = TERRAIN[linkTerrain(s.mountain, L, t.on.from)].kit;
    const ab = teamAbility(s, t);
    const skill = kit === 'wall' ? ab.wall : avgStat(s, t, 'climb');
    let v = (RULES.workBase + RULES.workPer * skill) * WEATHER_RULES[weatherNow(s).kind].speed;
    if (isDark(s)) v *= RULES.night;
    const done = s.worked[id] ?? 0;
    // 済んでいる所は歩いて進む
    if (t.on.m < done) t.on.m = Math.min(done, len);
    let target = Math.min(len, done + (v * left) / 60);
    const need = Math.min(Math.ceil(len / KIT_M), Math.ceil(target / KIT_M - 1e-9));
    const used = s.kitsUsed[id] ?? 0;
    const more = Math.min(need - used, t.goods[kit]);
    t.goods[kit] -= Math.max(0, more);
    s.kitsUsed[id] = used + Math.max(0, more);
    target = Math.min(target, s.kitsUsed[id]! * KIT_M);
    const spent = ((target - done) / v) * 60;
    s.worked[id] = target;
    t.on.m = target;
    left -= Math.max(spent, 0);
    if (target >= len - 1e-6) {
      s.worked[id] = len;
      t.at = t.on.to;
      t.on = null;
      continue;
    }
    if (s.kitsUsed[id]! * KIT_M <= target + 1e-6 && t.goods[kit] === 0) {
      // 道具切れ(S74)
      t.order = null;
      const name = kit === 'wall' ? '登壁セット' : '登攀セット';
      s.asks.push({ kind: 'report', team: t.id, text: `${name}を使い切った。指示を待つ` });
      log(s, `${teamName(s, t)}: ${name}を使い切った`);
      return;
    }
    if (spent <= 0) return;
  }
}

/** 夜にテントに入れるか(S75: 1張3人。同じ地点の隊で分け合う。BC はいくらでも) */
function sheltered(s: RunState, t: Team): boolean {
  if (t.on) return false;
  let room = beds(s, t.at);
  for (const u of s.teams) {
    if (u.on || u.at !== t.at) continue;
    if (u === t) return room >= t.members.length;
    room -= u.members.length;
  }
  return false;
}

/** 体力と持久力・満腹度・士気(S12・S152・S159。量は仮) */
function body(s: RunState, t: Team, walked: boolean): void {
  const h = TICK / 60;
  const windy = windAt(s, t.at) >= RULES.windTire ? RULES.windTireRate : 1;
  // 夜に止まっている隊と、睡眠不足で昼まで眠っている隊は眠る(S138)
  const sleeping = !walked && (isDark(s) || s.min < t.sleepUntil);
  const bed = sleeping && sheltered(s, t) ? 1 : RULES.bivouacRest;
  for (const m of teamMembers(s, t)) {
    if (m.out) continue;
    if (walked) {
      m.stamina += RULES.staminaWalk * windy * h;
      if (m.stamina <= 0) m.life += RULES.lifeExhausted * h;
    } else {
      m.stamina += (sleeping ? RULES.staminaSleep * bed : RULES.staminaRest) * h;
      // 高いキャンプでは、休んでいても体力がわずかに減る(S152・wiki 衰弱。境目と量は仮)
      if (altOf(s, t) > RULES.highDrainAlt) m.life += RULES.highDrain * h;
      else if (m.stamina >= 50 && m.full >= RULES.starve) m.life += RULES.lifeRest * h;
    }
    m.full = Math.max(0, m.full - (walked ? RULES.fullAct : RULES.fullRest) * h);
    if (m.full <= 0) m.life += RULES.lifeEmpty * h;
    else if (m.full < RULES.starve) m.life += RULES.lifeStarve * h;
    // 空腹のまま動かすと、やる気がなくなっていく(S159)
    if (walked && m.full < RULES.hungry) m.morale = Math.max(0, m.morale + RULES.moraleHungry * h);
    m.stamina = Math.max(0, Math.min(100, m.stamina));
    m.life = Math.max(0, Math.min(100, m.life));
  }
  health(s, t, walked, sleeping, bed);
  // 士気が尽きた隊員がいると、命令をやめて帰還先へ引き上げる(ユーザーの記憶「隊員が怒って撤退に追い込まれる」。形は仮)
  if (walked && t.order && !isReturn(t.order) && teamMembers(s, t).some((m) => m.morale <= 0)) {
    const who = teamMembers(s, t).find((m) => m.morale <= 0)!;
    t.order = null;
    t.path = [];
    report(s, t, `${who.name}「腹が減ってもう動けない。引き上げる」`);
    const r = orderHome(s, t.id);
    if (!r.ok) log(s, `${teamName(s, t)}: 引き上げられない(${r.why})`);
  }
}

const roll = (s: RunState): number => {
  const rng = new Rng(s.rngState);
  const r = rng.next();
  s.rngState = rng.state;
  return r;
};

/**
 * 高度順応・高度障害・睡眠・酸素(S110〜S113・S126・S131〜S138・S231。量は仮)。
 * - 眠っている間に、順応高度が登った高さまで少しずつ上がる。酸素を吸っている間は上がらない(S136)。上がって
 *   キャンプの高さに届くと、隊員ごとに無線で知らせてくる(手本は夜中に「C1までの高度順化が完了しました」)
 * - 順応高度より高い所にいると、高いほど高度障害が出やすく、続けると進む(S131・S132)。酸素で抑えられる(S112)
 * - 順応高度より低い所で休んでいると少しずつ治り、BC では早い(S126)。治ると知らせてくる(S231)
 * - 睡眠は起きていると減り、眠ると増える。高度障害があると眠れない(S138「高度障害に伴って起きる」)
 */
function health(s: RunState, t: Team, walked: boolean, sleeping: boolean, bed: number): void {
  const h = TICK / 60;
  const alt = altOf(s, t);
  const ms = teamMembers(s, t);
  const breathing = t.oxyLeft > 0;
  if (breathing) {
    for (const m of ms) m.oxyUsed = true;
    t.oxyLeft = Math.max(0, t.oxyLeft - ms.length * TICK);
    if (t.oxyLeft <= 0) {
      if (t.goods.oxy > 0) s.asks.push({ kind: 'oxy', team: t.id, text: `使用中の酸素がなくなった。予備のボンベが${t.goods.oxy}本ある` });
      else s.asks.push({ kind: 'report', team: t.id, text: '酸素がなくなった' });
      log(s, `${teamName(s, t)}: 酸素が切れた`);
    }
  }
  const sickLv = (m: RMember) => Math.max(m.ams, m.fbLv, m.inj, m.ill ? 2 : 0);
  const wasSick = ms.filter((m) => sickLv(m) > 0 && !m.out).length;
  const wasBad = ms.filter((m) => sickLv(m) >= 2 && !m.out).length;
  // 凍傷の寒さ(S114・S127・S236): 気温(高さ・月・天気)+夜と朝の冷え込み+風。テントの中は風がなく暖かい
  const inTent = !walked && sheltered(s, t);
  // 夜と朝の冷え込みは気温(tempAtAlt)に入っている
  const cold = -tempAtAlt(s, alt) + (inTent ? -RULES.fbTent : RULES.coldWind * (walked ? 1 : RULES.stillWind) * windAt(s, t.on ? t.on.from : t.at));
  const bivouac = !walked && !inTent && (t.bivouac || sleeping);
  const atBC = t.at === s.bc && !t.on;
  for (const m of ms) {
    if (m.out) continue;
    m.high = Math.max(m.high, alt);
    // 睡眠
    if (sleeping) m.sleep += RULES.sleepGain * bed * (m.ams >= 2 ? 0 : m.ams === 1 ? 0.5 : 1) * h;
    else m.sleep -= RULES.sleepLoss * h;
    m.sleep = Math.max(0, Math.min(99, m.sleep));
    // 順応
    if (sleeping && !breathing && m.acc < m.high) {
      const before = m.acc;
      m.acc = Math.min(m.high, m.acc + RULES.accRate * h);
      const done = s.camps
        .filter((c) => c !== s.bc && !m.accDone.includes(c))
        .filter((c) => pointOf(s.mountain, c).alt > before && pointOf(s.mountain, c).alt <= m.acc)
        .sort((a, b) => pointOf(s.mountain, b).alt - pointOf(s.mountain, a).alt);
      if (done.length) {
        m.accDone.push(...done);
        const text = `${m.name}: ${ptName(s, done[0]!)}までの順応が済んだ`;
        if (RULES.quietNotices) s.log.push({ min: s.min, text, note: true });
        else {
          s.asks.push({ kind: 'report', team: t.id, member: m.id, text: `${m.name}: ${ptName(s, done[0]!)}の高さまで体が慣れた` });
          log(s, text);
        }
      }
    }
    // 高度障害
    const over = alt - m.acc;
    if (over > 0) {
      m.amsRest = 0;
      if (m.ams < 3 && roll(s) < RULES.amsRate * (over / 1000) * (breathing ? RULES.amsOxy : 1) * h) amsWorse(s, t, m);
    } else if (m.ams > 0 && !walked) {
      m.amsRest += h;
      if (m.amsRest >= (t.at === s.bc && !t.on ? RULES.amsHealBC : RULES.amsHeal)) {
        m.ams--;
        m.amsRest = 0;
      }
    }
    // 凍傷(S114・S126〜S130・S236)。外気にさらされていると溜まり、境目を超えると1段階進む。
    // テントの中でも寒い所では溜まるが、段階は進まない(出発した直後に進む。wiki)。暖かいテントで休むと減って治る
    // BC のテントの中では溜まらない(冬に、出発した日に BC で全員が凍傷になっていた。d-model-spec §5 #45)
    const fbRate = inTent && atBC ? 0 : Math.max(0, cold - RULES.fbFrom) * RULES.fbRate * (bivouac ? RULES.fbBivouac : 1) * (m.ams ? RULES.fbAms : 1) * (breathing ? RULES.amsOxy : 1) * (1.25 - m.stats.stamina / 200);
    if (fbRate > 0) {
      m.fb += fbRate * h;
      const lv = RULES.fbLevels.filter((x) => m.fb >= x).length;
      if (!inTent && lv > m.fbLv) {
        worse(s, t, m, 'fb');
        // 一度に2段階は進まない(wiki「状態を跨ぐ悪化はしない」)
        if (m.fbLv < 3) m.fb = Math.min(m.fb, RULES.fbLevels[m.fbLv]! - 1);
      }
    } else if (inTent && m.fb > 0) {
      m.fb = Math.max(0, m.fb - (atBC ? RULES.fbHealBC : RULES.fbHeal) * h);
      m.fbLv = Math.min(m.fbLv, RULES.fbLevels.filter((x) => m.fb >= x).length);
    }
    // 体調不良(S139): 突然。体力が落ちていると起きやすい。BC でも起きる。休むと治る
    if (!m.ill && roll(s) < RULES.illRate * (m.life < 50 ? RULES.illWeak : 1) * h) worse(s, t, m, 'ill');
    else if (m.ill && !walked) {
      m.illRest += h;
      if (m.illRest >= (atBC ? RULES.illHealBC : RULES.illHeal)) {
        m.ill = false;
        m.illRest = 0;
      }
    }
    // 負傷(S143〜S145): BC で休むと治る(重度は 2d の病院)。軽度は途中のキャンプで自然に治ることもある。重度は放っておくと体力が減る
    if (m.inj > 0 && !walked) {
      if (atBC) {
        m.injRest += h;
        if (m.inj === 1 && m.injRest >= RULES.injHealBC) m.inj = 0;
        else if (m.inj === 2 && m.injRest >= RULES.injMidBC) {
          m.inj = 1;
          m.injRest = 0;
        }
      } else if (m.inj === 1 && inTent && roll(s) < RULES.injHealCamp * h) m.inj = 0;
    }
    // 重い障害(負傷・高度障害・凍傷の重度)は、BC に下ろして病院へ送らないと体力が減っていく(S134・S130・S145「何もしないと死亡」。2d)
    if ((m.inj >= 3 || m.ams >= 3 || m.fbLv >= 3) && !atBC) m.life = Math.max(0, m.life + RULES.injDrain * h);
    // 気絶(S150・S151): 極度の睡眠不足で気を失い、しばらくすると気がつく
    if (m.faint > 0) {
      m.faint = Math.max(0, m.faint - TICK);
      m.sleep = Math.min(99, m.sleep + RULES.sleepGain * h);
    } else if (m.sleep <= 0) {
      m.faint = RULES.faintMin;
      down(s, t, m, `${m.name}が眠気に耐えられず、気を失った`);
    }
    // 疲労・衰弱・昏睡(S152〜S154)を知らせる(状態に入ったときに一度)
    if (m.stamina <= 0 && !m.told.tired) {
      m.told.tired = true;
      report(s, t, `${m.name}が疲れ切っている(疲労)`);
    } else if (m.stamina > 30) m.told.tired = false;
    if (m.life < RULES.coma && !m.told.coma) {
      m.told.coma = true;
      down(s, t, m, `${m.name}が昏睡に陥った。運んで下ろさないといけない`);
    } else if (m.life < RULES.weak && !m.told.weak) {
      m.told.weak = true;
      report(s, t, `${m.name}がひどく弱っている(衰弱)。動かし続けると危ない`);
    } else if (m.life > RULES.weak + 10) m.told = { ...m.told, weak: false, coma: false };
  }
  // 体力が尽きた隊員は、重傷で隊を去る(S155 ①〜③・S163 の置き換え)
  for (const m of ms) if (!m.out && m.life <= 0) goOut(s, t, m, '体力が尽きて倒れ');
  leaderCheck(s, t);
  const nowSick = ms.filter((m) => sickLv(m) > 0 && !m.out).length;
  const nowBad = ms.filter((m) => sickLv(m) >= 2 && !m.out).length;
  if (wasSick && !nowSick) notice(s, t, '障害の出ていた者は、みな回復した');
  else if (nowBad < wasBad && nowSick === wasSick) notice(s, t, '障害のひどかった者が、だいぶよくなった');
}

const amsWorse = (s: RunState, t: Team, m: RMember) => worse(s, t, m, 'ams');
/**
 * 障害が1段階進む・かかる(S132〜S134・S128〜S130・S139・S232)。
 * 軽度は聞く(高度障害は3択、凍傷は続けるか中断か)。中度・重度・体調不良は命令をやめて、下ろし方を聞く(S144 の3択)
 */
function worse(s: RunState, t: Team, m: RMember, what: 'ams' | 'fb' | 'ill'): void {
  if (what === 'ill') {
    m.ill = true;
    m.illRest = 0;
    log(s, `${m.name}: 体調不良`);
    if (t.order) {
      stopForHurt(s, t, m, `${m.name}が体調を崩した。動きがかなり鈍い。連れて上へは行けない`);
    } else report(s, t, `${m.name}が体調を崩した`);
    return;
  }
  const lv = what === 'ams' ? ++m.ams : ++m.fbLv;
  const name = what === 'ams' ? '高度障害' : '凍傷';
  log(s, `${m.name}: ${name}(${['', '軽度', '中度', '重度'][lv]})`);
  if (lv === 1) {
    // 迷走中は続けるも中断するもないので、知らせるだけ
    if (t.lost) return notice(s, t, `${m.name}が軽い${name}になった`);
    if (what === 'ams') s.asks.push({ kind: 'ams', team: t.id, member: m.id, text: `${m.name}が軽い高度障害になった(頭が痛い)` });
    else s.asks.push({ kind: 'mild', team: t.id, member: m.id, text: `${m.name}の指先がしもやけになった(軽い凍傷)` });
    return;
  }
  const text =
    lv === 3
      ? `${m.name}が意識を失った(重い${name})。運んで下ろさないといけない`
      : what === 'ams'
        ? `${m.name}の高度障害が重くなった。吐き気がひどく、上へは登れない`
        : `${m.name}の凍傷が進んだ。指の感覚がなく、上へは登れない`;
  stopForHurt(s, t, m, text);
}
/** 命令をやめて、下ろし方(BC へ/その場で/近い下のキャンプへ)を聞く */
function stopForHurt(s: RunState, t: Team, m: RMember, text: string): void {
  t.order = null;
  t.path = [];
  // 迷走中は動けないので、下ろし方は聞かずに知らせるだけ
  if (t.lost) return report(s, t, text);
  s.asks.push({ kind: 'hurt', team: t.id, member: m.id, text });
}
/** 意識を失った(気絶・昏睡)。動いていれば止めて聞く */
function down(s: RunState, t: Team, m: RMember, text: string): void {
  log(s, text);
  if (t.order) stopForHurt(s, t, m, text);
  else report(s, t, text);
}

/** 隊員に1食ずつ食べさせる(足りなければ食べられる人だけ)。食べた人数を返す */
function feed(s: RunState, t: Team, from: Stock, max: number): number {
  // 意識のある隊員と一緒なら、意識のない隊員も食べられる。全員が意識なしなら食べない(S151)
  if (teamMembers(s, t).every(isDown)) return 0;
  const hungry = teamMembers(s, t).filter((m) => !m.ate && !m.out).sort((a, b) => a.full - b.full);
  let n = 0;
  for (const m of hungry.slice(0, max)) {
    if (from.meal < 1) break;
    from.meal--;
    m.full = Math.min(RULES.fullMax, m.full + RULES.fullMeal);
    m.morale = Math.min(100, m.morale + RULES.moraleMeal);
    m.ate = true;
    n++;
  }
  return n;
}
/** パックを開けて、足りない分を食べる。開けた残りは携帯食料として残る(S85・S95) */
function feedFromPacks(s: RunState, t: Team, from: Stock, rest: Stock): number {
  let n = 0;
  while (teamMembers(s, t).some((m) => !m.ate && !m.out) && from.pack > 0) {
    from.pack--;
    rest.meal += MEALS_PER_PACK;
    n += feed(s, t, rest, t.members.length);
  }
  return n;
}
/** 待機中にいる地点の物資から食べられるか(キャンプなどに食料が置いてある) */
const waitingAt = (s: RunState, t: Team): Stock | null => (!t.on && !t.order && s.stock[t.at] && (s.stock[t.at]!.meal > 0 || s.stock[t.at]!.pack > 0) ? s.stock[t.at]! : null);

/**
 * 食事(S24・S90〜S93)。食事の時間に:
 * - 置いてある食料のある地点で待機中の隊は、置いてある携帯食料を先に食べ、足りなければパックを開けて食べる(S91・S93。開けた残りはその地点に)
 * - それ以外は、携帯食料を1つでも持っていればその場で食べ始める(1時間止まる。S90)
 * - 携帯食料を持たない隊は、食べずに動き続ける(S92)
 */
function meal(s: RunState, t: Team): void {
  for (const m of teamMembers(s, t)) m.ate = false;
  let ate = 0;
  const here = waitingAt(s, t);
  if (here) {
    ate += feed(s, t, here, t.members.length);
    ate += feedFromPacks(s, t, here, here);
  }
  if (teamMembers(s, t).some((m) => !m.ate) && t.goods.meal > 0) ate += feed(s, t, t.goods, t.members.length);
  if (ate > 0) {
    t.eating = MEAL_MIN;
    log(s, `${teamName(s, t)}: 食事(${ate}人)`);
  }
  // 携帯食料が足りず、食料パックを持っている: パックを開けてよいか聞いてくる(S91・S219。手本は食事の時刻 18:00 に出ている)
  if (teamMembers(s, t).some((m) => !m.ate) && t.goods.pack > 0 && !s.asks.some((a) => a.team === t.id && a.kind === 'hungry')) {
    s.asks.push({ kind: 'hungry', team: t.id, text: '携帯食料が足りない。食料パックを開けてよいか' });
    log(s, `${teamName(s, t)}: 「食料パックを開けてよいか」`);
  }
}

/** 前触れの時刻(S225: 手本は 6:00 に気圧計、21:00 に月の暈) */
export const OMEN_BARO = 6 * 60;
export const OMEN_HALO = 21 * 60;
/** 前触れ(S99・S225)。明日が雪の日なら月の暈を高い割合で、気圧が大きく下がる向きなら気圧計を報告する。外れもある(割合は仮) */
function omen(s: RunState, now: number): void {
  const d = day(s.min);
  const today = s.weather[d - 1];
  const next = s.weather[d];
  if (!today || !next) return;
  const rng = new Rng(s.rngState);
  const r = rng.next();
  s.rngState = rng.state;
  if (now === OMEN_HALO) {
    const hit = SNOWY.includes(next.kind) ? r < 0.7 : r < 0.05;
    if (hit) {
      s.asks.push({ kind: 'omen', text: '月に暈がかかっている。明日は天気が崩れそうだ' });
      log(s, '「月に暈がかかっている」');
    }
  } else {
    const falling = next.pressure < today.pressure - 0.3;
    if (falling ? r < 0.8 : r < 0.03) {
      s.asks.push({ kind: 'omen', text: '気圧計の針がどんどん下がっている。低気圧が近づいているようだ' });
      log(s, '「気圧計の針が下がっている」');
    }
  }
}

// ---------------- イベント・雑談の無線(第3期 3d。S158・S238) ----------------
/** イベントを決める時刻(昼。仮) */
const EVENT_AT = 12 * 60;
const draw = (s: RunState): number => {
  const rng = new Rng(s.rngState);
  const r = rng.next();
  s.rngState = rng.state;
  return r;
};
const pick = <T>(s: RunState, xs: T[]): T => xs[Math.floor(draw(s) * xs.length)]!;
const cheer = (ms: RMember[], n: number) => {
  for (const m of ms) if (!m.out) m.morale = Math.min(100, m.morale + n);
};
/** イベントの種類(S158。手本の7種。起きる条件と効き目は手本の資料が無いので仮。文は自作) */
export type EventKind = 'birthday' | 'mail' | 'eclipse' | 'feast' | 'comet' | 'relic' | 'fossil';
/** 岩の多い地形(化石が見つかる所。仮) */
const ROCKY = ['ガレ場', 'モレーン', '岩壁', 'スラブ', 'ロック・クリフ'];
/**
 * その日のイベント(S158)。昼に eventRate の見込みで1つ起き、無線で知らせる(返事は「了解」だけ):
 * - 誕生日: 隊員の1人の誕生日を同じ隊で祝う(その隊の士気 +15)
 * - メールランナー: 麓から手紙が届く(BC にいる隊員の士気 +10)
 * - 日食・彗星: みなで空を見上げる(全員の士気 +5)
 * - 豪華な食事: BC で食料パックを1つ余分に使ってごちそう(BC にいる隊員の士気 +15・満腹)。BC にパックが無いと起きない
 * - 残留物の発見: 山の上の隊が昔の登山隊の残したものを見つける(知らせだけ)
 * - 化石の発見: 岩の多い地点の隊が化石を見つける(その隊の士気 +5)
 */
export function dayEvent(s: RunState, force?: EventKind): EventKind | null {
  if (!force && draw(s) >= RULES.eventRate * RULES.events) return null;
  const live = (t: Team) => teamMembers(s, t).filter((m) => !m.out);
  const atBC = s.teams.filter((t) => t.at === s.bc && !t.on && live(t).length);
  const up = s.teams.filter((t) => (t.at !== s.bc || t.on) && live(t).length);
  const rocky = up.filter((t) => !t.on && ROCKY.includes(pointOf(s.mountain, t.at).t));
  const food = (s.stock[s.bc]?.pack ?? 0) > 0;
  const can: Record<EventKind, boolean> = {
    birthday: s.teams.some((t) => live(t).length),
    mail: atBC.length > 0,
    eclipse: true,
    feast: atBC.length > 0 && food,
    comet: true,
    relic: up.length > 0,
    fossil: rocky.length > 0,
  };
  const kinds = (Object.keys(can) as EventKind[]).filter((k) => can[k]);
  const k = force ?? (kinds.length ? pick(s, kinds) : null);
  if (!k || !can[k]) return null;
  let text = '';
  let team: Team | undefined;
  if (k === 'birthday') {
    team = pick(s, s.teams.filter((t) => live(t).length));
    const who = pick(s, live(team));
    cheer(live(team), 15);
    text = `今日は${who.name}の誕生日だ。ささやかに祝った`;
  } else if (k === 'mail') {
    for (const t of atBC) cheer(live(t), 10);
    text = '麓からメールランナーが手紙を届けてくれた。BC の皆が喜んでいる';
  } else if (k === 'eclipse') {
    cheer(s.members, 5);
    text = '日食だ。昼なのに空が暗くなっていく。皆で見上げた';
  } else if (k === 'feast') {
    s.stock[s.bc]!.pack -= 1;
    for (const t of atBC)
      for (const m of live(t)) {
        m.full = RULES.fullMax;
        m.morale = Math.min(100, m.morale + 15);
      }
    text = 'BC でとっておきの食材を使って、豪華な食事にした(食料パックを1つ使った)';
  } else if (k === 'comet') {
    cheer(s.members, 5);
    text = 'ゆうべは、長い尾を引く彗星が見えたそうだ';
  } else if (k === 'relic') {
    team = pick(s, up);
    text = '昔の登山隊が残したロープと空き缶を見つけた。山にはこんな物が残るのだな';
  } else {
    team = pick(s, rocky);
    cheer(live(team), 5);
    text = `${pointOf(s.mountain, team.at).alt}m の岩の中に、貝の化石を見つけた。ここは昔、海の底だったのだ`;
  }
  s.asks.push({ kind: 'event', ...(team ? { team: team.id } : {}), text });
  log(s, `${team ? `${teamName(s, team)}: ` : ''}${text}`);
  diary(s, text.split('。')[0]!);
  return k;
}

/**
 * 雑談の無線(S238。手本「頂上がよく見える」などの無線 → 返事)。毎時ちょうどに、動いている隊が chatRate の見込みでよこす。
 * 1隊1日1回まで。文は自作で、天気・高さ・時刻で変える。返事に効き目は無い(仮)
 */
export function chat(s: RunState, force = false): boolean {
  const d = day(s.min);
  let said = false;
  for (const t of s.teams) {
    if (!t.order || isReturn(t.order) || !moving(t, s.min) || t.chatDay === d) continue;
    // ほかの連絡(体調不良など)の返事を待っている隊は雑談をよこさない(2026-12-22 ユーザー指摘: 食い違う)
    if (s.asks.some((a) => a.team === t.id)) continue;
    if (!force && draw(s) >= RULES.chatRate * RULES.events) continue;
    t.chatDay = d;
    const alt = altOf(s, t);
    const w = weatherNow(s).kind;
    const lines = [
      ...(w === '快晴' || w === '晴' ? ['頂上がよく見える。雲ひとつない', '遠くの山並みまで見渡せる'] : []),
      ...(SNOWY.includes(w) ? ['雪がやまない。足元に気をつけて進む'] : []),
      ...(alt >= 6500 ? ['空の色が濃くなってきた。息が苦しいが、もう少しだ'] : []),
      ...(tod(s.min) >= 16 * 60 ? ['日が傾いてきた。影が長い'] : []),
      // 「調子はいい」は、病気・けががなく、満腹度・士気・体力が低くないときだけ(基準は仮)
      ...(teamMembers(s, t).every((m) => !ailments(m).length && !isDown(m) && m.full >= 30 && m.morale >= 50 && m.life >= 50) ? ['皆、調子はいいようだ'] : []),
      '予定どおり進んでいる',
    ];
    const text = pick(s, lines);
    if (RULES.quietNotices) notice(s, t, text);
    else {
      s.asks.push({ kind: 'chat', team: t.id, text });
      log(s, `${teamName(s, t)}: 「${text}」`);
    }
    said = true;
  }
  return said;
}

// ---------------- 成長(第3期 3a。S13・S14・S187・S241。量はすべて仮) ----------------
/** 成長の足跡の1人分(S241。手本の画面: 能力8つの前→後・高所経験値・ランク) */
export interface Growth {
  id: string;
  before: Record<Stat, number>;
  after: Record<Stat, number>;
  expBefore: number;
  expAfter: number;
  rankBefore: Rank;
  rankAfter: Rank;
}
/**
 * 仕事の練習量を溜める(S13「やった仕事の能力が伸びる」。どの仕事がどの能力に効くかは手本の説明からの推測):
 * - 歩く: 持久・体力。荷を背負うほど運搬。壁は登壁、それ以外は登攀
 * - 工作: 登攀セットは登攀、登壁セットは登壁(2倍)
 * - 探査: 探査(2倍)。キャンプ設営・テント・整地: 体力・運搬
 * - 雪崩・落石の危ない地点にいる: 回避。隊長として隊を動かす: 統率
 * - アタックは練習量 2倍(S187)
 * 高所経験値は、高い所にいた時間で溜まる(高度順応の経験。§0.1)
 */
function practice(s: RunState, t: Team, go: boolean): void {
  const h = TICK / 60;
  const ms = teamMembers(s, t).filter((m) => !isDown(m));
  const alt = altOf(s, t);
  for (const m of teamMembers(s, t)) if (!m.out && alt > RULES.expFrom) m.exp += ((alt - RULES.expFrom) / 1000) * RULES.expRate * h;
  const P = spot(s, t);
  const pp = pointOf(s.mountain, P);
  const danger = 1 - Math.min(pp.av, pp.rock) / 100;
  for (const m of ms) if (danger > 0) m.work.dodge += 2 * danger * h;
  const o = t.order;
  if (!go || !o) return;
  const add = (k: Stat, v: number) => {
    for (const m of ms) m.work[k] += v * h * (o.kind === 'attack' ? RULES.attackPractice : 1);
  };
  if (t.members.length > 1 && !isDown(member(s, t.leader))) member(s, t.leader).work.lead += h;
  if (o.kind === 'work' && o.working) {
    const L = t.on ? linkOf(s, t.on.from, t.on.to) : null;
    const kit = L ? TERRAIN[linkTerrain(s.mountain, L, t.on!.from)].kit : 'rope';
    add(kit === 'wall' ? 'wall' : 'climb', 2);
    add('stamina', 1);
  } else if (o.kind === 'scout' && o.left !== null) add('scout', 2);
  else if ((o.kind === 'camp' || o.kind === 'tent' || o.kind === 'level') && o.left !== null) {
    add('life', 1);
    add('carry', 0.5);
  } else if (t.on) {
    const ab = teamAbility(s, t);
    const wall = TERRAIN[linkTerrain(s.mountain, linkOf(s, t.on.from, t.on.to), t.on.from)].cls === '壁';
    add('stamina', 1);
    add('life', 0.5);
    add('carry', 1.5 * Math.min(1, ab.load / Math.max(1, ab.cap)));
    add(wall ? 'wall' : 'climb', 1);
  }
}
/**
 * 撤収のあと、能力が伸びる(S13・S241・P9)。伸び = 切り捨て(√練習量)、1回で9まで、上限99。
 * 山で働いた隊員は、使わなかった能力も2伸びる(d-model-spec §5 #49)。BC にいただけで何もしなかった隊員は伸びない
 * 重傷で隊を去った人は伸びない(二度と参加できない)。病院へ送られた人は、それまでの分だけ伸びる(仮)
 */
function grow(s: RunState): Growth[] {
  const out: Growth[] = [];
  for (const m of s.members) {
    if (m.left === 'out' || m.out) continue;
    const b = s.before[m.id] ?? { stats: { ...m.stats }, exp: m.exp };
    const before = { ...b.stats };
    const rankBefore = rankOf({ ...m, stats: before, exp: b.exp });
    const base = STATS.some((k) => m.work[k] > 0) ? RULES.growBase : 0;
    for (const k of STATS) {
      const g = Math.min(RULES.growMax, Math.max(base, Math.floor(Math.sqrt(m.work[k]) * RULES.growRate)));
      m.stats[k] = Math.min(STAT_MAX, before[k] + g);
    }
    m.exp = Math.round(m.exp);
    out.push({ id: m.id, before, after: { ...m.stats }, expBefore: Math.round(b.exp), expAfter: m.exp, rankBefore, rankAfter: rankOf(m) });
  }
  return out;
}

// ---------------- 救助・病院・隊長交代(第2期 2d。S155〜S156・S161〜S163・S233。量は仮) ----------------
/** 重傷で隊を去る(死亡の置き換え。S155・S163)。意識がなく運ばれる。動いていれば止めて下ろし方を聞く */
function goOut(s: RunState, t: Team, m: RMember, cause: string): void {
  m.out = true;
  m.life = 0;
  diary(s, `${m.name} 重傷`);
  down(s, t, m, `${m.name}が${cause}、重傷を負った。もう登山は続けられない。BC まで運んで下ろさないといけない`);
}
/**
 * 隊長が倒れる・隊を離れると、意識のある隊員のうち統率のいちばん高い人が隊を引き継ぐ(S160・S233)。
 * 引き継いだ人の統率では率いきれない人数になることがある(その隊は帰る命令だけ受ける。S247)
 */
function leaderCheck(s: RunState, t: Team): void {
  if (!t.members.length) return;
  const gone = !t.members.includes(t.leader);
  if (!gone && !isDown(member(s, t.leader))) return;
  const up = teamMembers(s, t).filter((m) => !isDown(m));
  if (!up.length) {
    if (gone) t.leader = t.members[0]!;
    return;
  }
  const next = up.reduce((a, b) => (b.stats.lead > a.stats.lead ? b : a));
  const old = member(s, t.leader).name;
  t.leader = next.id;
  report(s, t, `隊長の${old}が${gone ? '隊を離れた' : '倒れた'}。${next.name}が隊を引き継ぐ`);
}
/** 遠征から外れた隊員(重傷で隊を去った・病院へ送られた) */
export const leftMembers = (s: RunState): RMember[] => s.members.filter((m) => m.left);
/**
 * BC に下ろした重い隊員は、麓の病院へ送られて隊を離れる(S156・S162・img137「○○隊員は、麓の病院へ送られました」)。
 * 重傷で隊を去った人は二度と参加できない。重い障害(負傷・高度障害・凍傷の重度)の人はこの遠征だけ(仮)
 */
function hospital(s: RunState): void {
  for (const t of [...s.teams]) {
    if (t.on || t.at !== s.bc) continue;
    const send = teamMembers(s, t).filter((m) => m.out || m.inj >= 3 || m.ams >= 3 || m.fbLv >= 3);
    for (const m of send) {
      m.left = m.out ? 'out' : 'hospital';
      t.members = t.members.filter((id) => id !== m.id);
      s.asks.push({ kind: 'report', member: m.id, text: `${m.name}は、麓の病院へ送られた${m.out ? '(重傷で隊を去る)' : ''}` });
      log(s, `${m.name}: 麓の病院へ送られた`);
      diary(s, `${m.name} 麓の病院へ`);
    }
    if (!send.length) continue;
    if (!t.members.length) {
      // 隊がいなくなった: 持っていた物資は BC に置く
      const bc = (s.stock[s.bc] ??= noStock());
      for (const k of STOCK_KEYS) bc[k] += t.goods[k];
      bc.oxy += Math.floor(t.oxyLeft / RULES.oxyMin);
      s.teams = s.teams.filter((x) => x !== t);
    } else leaderCheck(s, t);
  }
}

/**
 * 捜索(S19・S161・S228): 迷走した隊のいる地点へ行き、着いてから searchMin 分探す。見つけると相手の隊はルートに戻る。
 * 捜索隊も同じ地点で災害に遭う(二重遭難。S120・S26 夜の救助は二次災害の危険。災害の判定は 2c のまま)
 */
export function orderSearch(s: RunState, teamId: string, targetId: string): R {
  const t = team(s, teamId);
  const u = team(s, targetId);
  if (!t || !u || t === u) return NO('隊の指定が正しくない');
  if (!u.lost) return NO('その隊は迷走していない');
  return give(s, t, { kind: 'search', to: spot(s, u), label: '捜索', target: u.id, left: null });
}
function searchDone(s: RunState, t: Team, targetId: string): void {
  const u = team(s, targetId);
  t.order = null;
  if (u && u.lost && spot(s, u) === t.at) {
    u.lost = false;
    log(s, `${teamName(s, t)}: ${teamName(s, u)}を見つけた`);
    diary(s, `${teamName(s, t)} ${teamName(s, u)}を発見`);
    report(s, t, `${teamName(s, u)}を見つけた。ルートに連れ戻した`);
  } else report(s, t, `${u ? teamName(s, u) : '捜している隊'}が見当たらない。もうルートに戻ったようだ`);
}

// ---------------- 災害・負傷・迷走(第2期 2c。S115〜S124・S142〜S149・S160・S212。式と量はすべて仮) ----------------
/** 隊が災害に遭う地点: 地点にいればそこ、道の途中なら近い方の端 */
function spot(s: RunState, t: Team): string {
  if (!t.on) return t.at;
  return t.on.m > linkM(s.mountain, linkOf(s, t.on.from, t.on.to)) / 2 ? t.on.to : t.on.from;
}
/** いま歩いている(工作している)道の、工作の済んだ割合 0〜1 */
function workedFrac(s: RunState, t: Team): number {
  if (!t.on) return 0;
  const L = linkOf(s, t.on.from, t.on.to);
  return Math.min(1, (s.worked[linkId(L)] ?? 0) / linkM(s.mountain, L));
}
/**
 * 1人の被害の重さ 0〜3(S120・S122「重傷になりやすく、回避の低い新人は即死しやすい」)。
 * 重さ = 乱数 × power + (1 − 回避 ÷ 100)× 0.3。0.85 以上で重度、0.6 以上で中度、0.3 以上で軽度(仮)
 */
function injury(s: RunState, m: RMember, power: number): number {
  const x = roll(s) * power + (1 - eff(m, 'dodge') / 100) * 0.3;
  // outInstant 以上は「重傷で隊を去る」(4 で返す。2d)
  return x >= RULES.outInstant ? 4 : x >= 0.85 ? 3 : x >= 0.6 ? 2 : x >= 0.3 ? 1 : 0;
}
const LVN = ['', '軽度', '中度', '重度'];
/**
 * 事故(S160・S232): 被害を負わせ、無線で知らせる(手本「落石が隊員を襲いました!」「隊員が滑落しました!」。文は自作)。
 * - 誰も傷を負わなければ「大事には至らなかった」と知らせて、そのまま続ける(img056)
 * - 軽い負傷だけなら、続けるか中断するかを聞く(S143)
 * - 中度以上なら命令をやめて待ち、下ろし方を聞く(S144・img052「指示があるまで待機します」・img053 の3択)
 * - 迷走したら命令をやめて動けない(S147)。下ろし方は聞かない(動けないため)
 */
function accident(s: RunState, t: Team, kind: '雪崩' | '落石' | '滑落', victims: RMember[], power: number, lostChance: number): void {
  const hurt: { m: RMember; lv: number }[] = [];
  for (const m of victims) {
    if (m.out) continue;
    const raw = injury(s, m, power);
    if (raw === 4) {
      m.inj = 3;
      m.out = true;
      log(s, `${m.name}: 重傷で隊を去る(${kind})`);
      diary(s, `${m.name} 重傷(${kind})`);
    }
    const lv = Math.min(3, raw);
    if (lv > m.inj) {
      m.inj = lv;
      m.injRest = 0;
    }
    // 中度の打撲で気を失うこともある(S150 気絶の原因 ①〜③。見込みは仮)
    if (lv === 2 && roll(s) < 0.3) m.faint = Math.max(m.faint, RULES.faintMin);
    if (lv) hurt.push({ m, lv });
  }
  const lost = lostChance > 0 && roll(s) < lostChance;
  const head = kind === '雪崩' ? '雪崩に巻き込まれた!' : kind === '落石' ? `落石が${victims[0]!.name}を襲った!` : `${victims[0]!.name}${victims.length > 1 ? `たち${victims.length}人` : ''}が滑落した!`;
  const body = hurt.length ? hurt.map(({ m, lv }) => `${m.name}が${m.out ? 'ひどい重傷を負い、もう登山は続けられない' : lv === 3 ? '意識不明の重傷' : lv === 2 ? '打撲(中度の負傷)' : '擦り傷(軽い負傷)'}`).join('、') : '大事には至らなかった';
  log(s, `${teamName(s, t)}: ${kind}(${hurt.map(({ m, lv }) => `${m.name} 負傷${LVN[lv]}`).join('・') || '被害なし'}${lost ? '・迷走' : ''})`);
  diary(s, `${teamName(s, t)} ${kind}${hurt.length ? `(負傷 ${hurt.length}人)` : ''}${lost ? ' 迷走' : ''}`);
  const worst = hurt.reduce((a, b) => (b.lv > a.lv ? b : a), { m: victims[0]!, lv: 0 });
  if (lost) {
    t.lost = true;
    t.order = null;
    t.path = [];
    report(s, t, `${head} ${body}。ルートを見失って動けない(迷走)`);
  } else if (worst.lv >= 2) stopForHurt(s, t, worst.m, `${head} ${body}。指示があるまで待機する`);
  else if (worst.lv === 1 && t.order) s.asks.push({ kind: 'mild', team: t.id, member: worst.m.id, text: `${head} ${body}` });
  else report(s, t, `${head} ${body}`);
  leaderCheck(s, t);
}
/** 夜・悪天候で道に迷う(S148)。命令をやめて動けなくなる */
function lose(s: RunState, t: Team, why: string): void {
  t.lost = true;
  t.order = null;
  t.path = [];
  log(s, `${teamName(s, t)}: 迷走(${why})`);
  diary(s, `${teamName(s, t)} 迷走`);
  report(s, t, `${why}、ルートを見失った。動けない(迷走)`);
}
/** テントが壊れる(S79・S117・S118)。すべて壊れると中の物資もすべて失い、ただの地点に戻る */
function breakTents(s: RunState, p: string, n: number, cause: string): void {
  const had = s.tents[p] ?? 0;
  if (!had) return;
  const lostN = Math.min(had, n);
  s.tents[p] = had - lostN;
  const all = s.tents[p] === 0;
  const text = `${ptName(s, p)}のテントが${all && lostN > 1 ? 'すべて' : `${lostN}張`}、${cause}壊れた${all ? '。中の物資もすべて失った' : ''}`;
  s.asks.push({ kind: 'report', text });
  log(s, text);
  diary(s, `${ptName(s, p)} テント破損(${lostN}張)`);
  if (all) {
    delete s.stock[p];
    closeCamp(s, p);
  }
}
/** 雪崩(S120・S121・S149): その地点のキャンプのテントはすべて壊れ、いる隊は回避の平均でやり過ごせなければ巻き込まれる */
function avalanche(s: RunState, p: string, ts: Team[]): void {
  if (p !== s.bc && s.camps.includes(p)) breakTents(s, p, Infinity, '雪崩で');
  for (const t of ts) {
    if (roll(s) < (teamAbility(s, t).dodge / 100) * RULES.avDodge) {
      log(s, `${teamName(s, t)}: 雪崩をやり過ごした`);
      report(s, t, '雪崩が来たが、うまくやり過ごした。大事には至らなかった');
    } else accident(s, t, '雪崩', teamMembers(s, t), 1, RULES.avLost);
  }
}
/** 落石(S122): キャンプならテント1張が壊れ、いる隊の誰か1人に当たる(避けられることもある)。迷走にはならない */
function rockfall(s: RunState, p: string, ts: Team[]): void {
  if (p !== s.bc && s.camps.includes(p)) breakTents(s, p, 1, '落石で');
  if (!ts.length) return;
  const t = ts[Math.floor(roll(s) * ts.length)]!;
  const ms = teamMembers(s, t);
  const m = ms[Math.floor(roll(s) * ms.length)]!;
  if (roll(s) < (eff(m, 'dodge') / 100) * RULES.rockDodge) report(s, t, `落石があったが、${m.name}がうまく避けた。大事には至らなかった`);
  else accident(s, t, '落石', [m], 0.9, 0);
}
/** 滑落(S116): 1人が落ちると、ザイルでつながった隊員も続けて落ちる。工作の済んだ道ほど起きにくく、被害も小さい */
function slip(s: RunState, t: Team, wf: number): void {
  const safe = 1 - RULES.workedSafe * wf;
  const ms = teamMembers(s, t).filter((m) => !isDown(m));
  if (!ms.length) return;
  const first = ms[Math.floor(roll(s) * ms.length)]!;
  const victims = [first, ...ms.filter((m) => m !== first && roll(s) < RULES.slipChain * safe)];
  accident(s, t, '滑落', victims, 0.8 * safe, RULES.slipLost * safe);
}
/**
 * 災害の判定(1刻みごと。S212「地形ごとの起きやすさ+運+隊員の能力・疲れ・天気・時間帯」)。
 * - 雪崩・落石: 隊のいる地点とキャンプごと。安全度が低いほど・長くいるほど(1刻みずつ判定するので長くいるほど)起きる(S46)
 * - 滑落・迷走: 道を歩いている(工作している)隊ごと
 * - 降雪のテント破損: 雪の日のキャンプごと
 * - 迷走した隊は、ときどき自力でルートに戻る(S147)
 */
function hazards(s: RunState): void {
  const h = (TICK / 60) * RULES.disasters;
  if (h <= 0) return;
  const w = WEATHER_RULES[weatherNow(s).kind];
  const dark = isDark(s);
  const here = new Map<string, Team[]>();
  for (const t of s.teams) {
    // 全員が重傷で隊を去った隊には、もう災害を起こさない(知らせるたびに時計が止まるだけなので)
    if (teamMembers(s, t).every((m) => m.out)) continue;
    const p = spot(s, t);
    here.set(p, [...(here.get(p) ?? []), t]);
  }
  for (const c of s.camps) if (c !== s.bc && !here.has(c)) here.set(c, []);
  for (const [p, ts] of here) {
    const P = pointOf(s.mountain, p);
    if (P.av < 100) {
      const crowd = ts.length ? (1 + RULES.avCrowd * (ts.length - 1)) * (ts.reduce((a, t) => a + (1.5 - teamAbility(s, t).dodge / 100), 0) / ts.length) : RULES.avIdle;
      const rate = RULES.avRate * ((100 - P.av) / 100) ** 2 * w.av * (s.month === 7 || s.month === 8 ? RULES.avMonsoon : 1) * (tod(s.min) >= 720 && tod(s.min) < 1080 ? RULES.avAfternoon : 1) * crowd;
      if (roll(s) < rate * h) avalanche(s, p, ts);
    }
    if (P.rock < 100) {
      const rate = RULES.rockRate * ((100 - P.rock) / 100) ** 2 * (ts.length ? 1 : RULES.avIdle);
      if (roll(s) < rate * h) rockfall(s, p, ts);
    }
    if (snowy(s) && p !== s.bc && P.av < 100 && (s.tents[p] ?? 0) > 0 && roll(s) < RULES.snowTent * ((100 - P.av) / 100) * w.av * h) breakTents(s, p, 1, '降り積もった雪の重みで');
  }
  for (const t of s.teams) {
    if (teamMembers(s, t).every((m) => m.out)) continue;
    if (t.lost) {
      if (roll(s) < RULES.lostFind * (dark ? 0.3 : 1) * (snowy(s) ? 0.5 : 1) * h) {
        t.lost = false;
        log(s, `${teamName(s, t)}: ルートに戻った`);
        report(s, t, 'なんとかルートに戻れた。指示を待つ');
      }
      continue;
    }
    if (!t.on || !moving(t, s.min)) continue;
    const L = linkOf(s, t.on.from, t.on.to);
    const ter = linkTerrain(s.mountain, L, t.on.from);
    const wf = workedFrac(s, t);
    const ms = teamMembers(s, t);
    const climb = ms.reduce((a, m) => a + eff(m, 'climb'), 0) / ms.length;
    // 人数が多い隊ほど安全(S190)。高度障害(中度)・疲労で落ちやすい(S133・S212)
    const slipP =
      RULES.slipRate *
      TERRAIN[ter].slip *
      (1 + Math.max(0, windAt(s, spot(s, t)) - RULES.slipWind) * RULES.slipWindPer) *
      (1 - RULES.workedSafe * wf) *
      (dark ? RULES.slipDark : 1) *
      (ms.some((m) => m.ams >= 2) ? 1.5 : 1) *
      (ms.some((m) => m.stamina <= 0) ? 1.5 : 1) *
      Math.max(0.3, 1.3 - climb / 100) *
      Math.max(0.6, 1.2 - 0.05 * ms.length);
    if (roll(s) < slipP * h) {
      slip(s, t, wf);
      continue;
    }
    const lostP = ((dark ? RULES.lostDark : 0) + w.lost) * (1 - 0.9 * wf);
    if (lostP > 0 && roll(s) < lostP * h) lose(s, t, dark ? '暗くて' : `${weatherNow(s).kind}で視界が悪く`);
  }
}

/** 1刻み(10分)進める。返事待ちの連絡があれば進まない */
export function tick(s: RunState): boolean {
  if (s.asks.length || s.ended) return false;
  s.min += TICK;
  const now = tod(s.min);
  const d = day(s.min);
  // 朝(S23)
  if (now === WAKE) {
    for (const t of s.teams) {
      t.force = false;
      t.bivouac = false;
      // よく眠れなかった隊は、昼まで眠ったまま動けない(S138)
      const tired = teamMembers(s, t).find((m) => m.sleep < RULES.sleepLow);
      if (tired) {
        t.sleepUntil = s.min - WAKE + RULES.sleepUntil;
        log(s, `${teamName(s, t)}: ${tired.name}たちがよく眠れず、昼まで起きられない`);
      }
    }
    s.asks.push({ kind: 'morning', text: MORNING_TEXT[weatherNow(s).kind] });
    log(s, `${d}日目の朝`);
  }
  // 天気の前触れ(S99・S225): 6:00 に気圧計、21:00 に月の暈。当たる割合は仮
  if (now === OMEN_BARO || now === OMEN_HALO) omen(s, now);
  // イベント(S158)と雑談の無線(S238)
  if (now === EVENT_AT) dayEvent(s);
  if (now % 60 === 0) chat(s);
  // 食事(S24)
  if (MEALS.includes(now)) for (const t of s.teams) meal(s, t);
  // 引き上げの時刻を過ぎても長引いている(S25・S28)
  for (const t of s.teams) {
    if (t.order && !isReturn(t.order) && t.overdueDay !== d && isLate(s, t) && now >= retreatAt(s, t) + LATE_GRACE) {
      t.overdueDay = d;
      s.asks.push({ kind: 'dusk', team: t.id });
      log(s, `${teamName(s, t)}: 「撤退したい」`);
    }
  }
  // 安全を確保した隊は、風が弱まると自分で再開する(U 2026-12-23)
  for (const t of s.teams) {
    if (!t.shelter) continue;
    if (!t.order) t.shelter = false;
    else if (windAt(s, t.on ? t.on.from : t.at) < RULES.windResume) {
      t.shelter = false;
      t.windDay = 0;
      log(s, `${teamName(s, t)}: 風が収まったので再開する`);
    }
  }
  // 強風で行動が困難(S109・S226): 動いている隊が windSlow 以上の風に当たると、その日に一度だけ言ってくる
  for (const t of s.teams) {
    if (t.order && !isReturn(t.order) && moving(t, s.min) && t.windDay !== d && windAt(s, t.at) >= RULES.windSlow) {
      t.windDay = d;
      s.asks.push({ kind: 'wind', team: t.id, text: `風が強くて(${windAt(s, t.at)}m/s)、これ以上動くのは難しい` });
      log(s, `${teamName(s, t)}: 「風が強くて動くのが難しい」`);
    }
  }
  // 暗くなる(S26)
  if (now === (DARK[s.month] ?? 1110)) {
    for (const t of s.teams) {
      if (t.order && !t.force) {
        t.bivouac = true;
        s.asks.push({ kind: 'dark', team: t.id });
        log(s, `${teamName(s, t)}: 暗くなったのでビバークする`);
      }
    }
  }
  for (const t of s.teams) {
    const go = moving(t, s.min);
    if (go) {
      const o = t.order!;
      // 工作中は道の途中(t.on)にいても歩きではなく工作で進む
      if (o.kind === 'work' && o.working) work(s, t);
      else if (t.on || t.path.length) walk(s, t);
      else if (o.kind === 'scout' && o.left !== null) {
        o.left -= TICK;
        if (o.left <= 0) scoutDone(s, t);
      } else if (o.kind === 'search' && o.left !== null) {
        o.left -= TICK;
        if (o.left <= 0) searchDone(s, t, o.target);
      } else if ((o.kind === 'camp' || o.kind === 'tent' || o.kind === 'level') && o.left !== null) {
        o.left -= TICK;
        if (o.left <= 0) jobDone(s, t);
      } else if (o.kind !== 'move') arrive(s, t);
    }
    if (t.eating) t.eating = Math.max(0, t.eating - TICK);
    body(s, t, go);
    practice(s, t, go);
  }
  hospital(s);
  hazards(s);
  return true;
}

/** 返事待ちになるか、n 刻み進むまで進める。進んだ刻みの数を返す */
export function runUntilStop(s: RunState, n: number): number {
  let i = 0;
  while (i < n && tick(s)) i++;
  return i;
}
