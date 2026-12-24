// D 登山(作り直し)第1期 1f: 天気(S99〜S109・S225・S226)。番号は docs/d-checklist.md。
// 手本で分かっているのは、天気の種類・効き方の向き・月ごとの傾向・前触れの出方まで。作り方の式と数はすべて仮。
import { Rng } from '../rng';

/** 天気の種類(S100。手本のゲーム内の説明どおり7種) */
export type WeatherKind = '快晴' | '晴' | '曇り' | '風' | '雪' | '大雪' | '吹雪';
export const WEATHER_KINDS: WeatherKind[] = ['快晴', '晴', '曇り', '風', '雪', '大雪', '吹雪'];
export const SNOWY: WeatherKind[] = ['雪', '大雪', '吹雪'];

export interface Weather {
  kind: WeatherKind;
  /** その日の風の基準(m/s)。地点の風の当たり方を掛けて使う(S41・S48) */
  wind: number;
  /** 気圧の具合 -1(低い)〜1(高い)。下がる向きのとき天気が崩れる(S102。仮) */
  pressure: number;
  /** 曇りの雲の数 1〜3(S102「アイコンの雲が1つから3つに増えたら要注意」)。曇り以外は0 */
  cloud: number;
}

/** 月ごとの崩れやすさ 0〜1(S107 の傾向に合わせた仮の値: 6月・10月がいちばん安定、1月がいちばん厳しい) */
export const MONTH_BAD: Record<number, number> = { 3: 0.4, 4: 0.3, 5: 0.2, 6: 0.12, 7: 0.6, 8: 0.55, 9: 0.2, 10: 0.12, 11: 0.25, 12: 0.6, 1: 0.7 };
/** 月ごとの風の強さの倍率(冬は風が強い。仮) */
export const MONTH_WIND: Record<number, number> = { 3: 1.1, 4: 1, 5: 0.9, 6: 0.8, 7: 0.9, 8: 0.9, 9: 0.9, 10: 1, 11: 1.2, 12: 1.4, 1: 1.5 };
/** 標高 4000m の気温(℃。手本の画面: 6月の 4318m で 11℃。ほかの月は仮) */
export const MONTH_TEMP: Record<number, number> = { 3: 0, 4: 4, 5: 13, 6: 13, 7: 13, 8: 14, 9: 13, 10: 10, 11: 0, 12: -6, 1: -10 };

/**
 * 天気ごとの効き方(S101〜S106。向きは手本どおり、数は仮)。
 * av: 雪崩の起きやすさの倍率。lost: 工作していない道を歩くとき、1時間に迷走する見込み(S104〜S106「迷走のリスク」。2c)
 */
export const WEATHER_RULES: Record<WeatherKind, { speed: number; wallNeed: number; temp: number; wind: [number, number]; av: number; lost: number }> = {
  快晴: { speed: 1, wallNeed: 0, temp: 2, wind: [0, 6], av: 1, lost: 0 },
  晴: { speed: 1, wallNeed: 0, temp: 0, wind: [2, 10], av: 1, lost: 0 },
  曇り: { speed: 1, wallNeed: 0, temp: -1, wind: [4, 12], av: 1, lost: 0.02 },
  風: { speed: 1, wallNeed: 0, temp: -3, wind: [20, 34], av: 1, lost: 0.02 },
  // 雪: 風がなくても少し遅い。登攀・登壁の低い隊員は一部の地形(壁)で動けなくなる
  雪: { speed: 0.85, wallNeed: 5, temp: -3, wind: [4, 14], av: 1.5, lost: 0.1 },
  // 大雪: さらに遅く、熟練した隊員でないと登るのがかなり難しい
  大雪: { speed: 0.6, wallNeed: 15, temp: -5, wind: [6, 16], av: 2.5, lost: 0.25 },
  // 吹雪: 雪と強風。この日の行動は避ける
  吹雪: { speed: 0.5, wallNeed: 20, temp: -8, wind: [26, 40], av: 2, lost: 0.5 },
};

/**
 * days 日分の天気を作る(仮)。気圧はゆっくり上下し(前の日を引きずる)、月が崩れやすいほど下がりやすい。
 * 気圧が低いと雪、とても低いと大雪、風も強ければ吹雪。気圧が高くても風の日がある
 */
export function makeWeather(seed: number, month: number, days: number): Weather[] {
  const rng = new Rng(seed * 7919 + month);
  const bad = MONTH_BAD[month] ?? 0.3;
  const windy = MONTH_WIND[month] ?? 1;
  const out: Weather[] = [];
  let p = 0.4;
  for (let d = 0; d < days; d++) {
    p = Math.max(-1, Math.min(1, 0.6 * p + (rng.next() - 0.5) * 1.1 + (0.25 - bad) * 0.6));
    const gust = rng.next() < 0.12 * windy;
    let kind: WeatherKind;
    if (p < -0.55) kind = gust || rng.next() < 0.25 * windy ? '吹雪' : '大雪';
    else if (p < -0.2) kind = '雪';
    else if (gust) kind = '風';
    else if (p < 0.15) kind = '曇り';
    else if (p < 0.5) kind = '晴';
    else kind = '快晴';
    const [lo, hi] = WEATHER_RULES[kind].wind;
    const wind = Math.round((lo + rng.next() * (hi - lo)) * (kind === '風' || kind === '吹雪' ? 1 : windy));
    const cloud = kind === '曇り' ? (p < -0.05 ? 3 : p < 0.05 ? 2 : 1) : 0;
    out.push({ kind, wind, pressure: Math.round(p * 100) / 100, cloud });
  }
  return out;
}

/** 朝の報告の文(S23・S89。天気で変わる。文は自作) */
export const MORNING_TEXT: Record<WeatherKind, string> = {
  快晴: 'よく晴れている。動くには申し分ない',
  晴: '天気はいい。問題なく動ける',
  曇り: '雲が多い。崩れるかもしれないので注意して動く',
  風: '今日は風がとても強い。作業には注意が要る',
  雪: '雪が降っている。視界が悪いので道を見失わないよう注意する',
  大雪: '大雪だ。今日は動かないほうがいい',
  吹雪: '吹雪だ。今日の行動は避けるべきだ',
};
