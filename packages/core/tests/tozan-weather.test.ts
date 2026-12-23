// D 登山(作り直し)第1期 1f: 天気。番号は docs/d-checklist.md。
import { describe, expect, it } from 'vitest';
import m0 from '../../../games/d-tozan/data/mountain1.json';
import { type TMountain, linkId, shortest } from '../src/tozan/map';
import { MONTHS, MONTH_NOTE, autoBuy, chooseBC, chooseMonth, createPlan, joinAll } from '../src/tozan/plan';
import {
  DARK,
  OMEN_BARO,
  OMEN_HALO,
  RULES,
  type Answer,
  type Ask,
  type RunState,
  type Team,
  answer,
  answersFor,
  member,
  newTeam,
  orderMove,
  runUntilStop,
  scoutChance,
  speedNow,
  startRun,
  tempAt,
  tick,
  tod,
  weatherNow,
} from '../src/tozan/run';
import { MORNING_TEXT, SNOWY, WEATHER_KINDS, WEATHER_RULES, type Weather, type WeatherKind, makeWeather } from '../src/tozan/weather';

const m = m0 as unknown as TMountain;

function setup(month = 6, seed = 1): RunState {
  const p = createPlan(seed, m);
  chooseBC(p, 'BCS');
  chooseMonth(p, month);
  joinAll(p);
  autoBuy(p);
  return startRun(p, seed);
}
/** 天気を決める(1日目から順に) */
function setWeather(s: RunState, kinds: WeatherKind[], wind = 0, pressure: number[] = []) {
  s.weather = kinds.map((kind, i): Weather => ({ kind, wind, pressure: pressure[i] ?? 0.5, cloud: kind === '曇り' ? 1 : 0 }));
  s.windDay = s.weather.map((w) => w.wind);
  for (const x of s.members) x.acc = 99999; // 高度障害の影響を外す(tozan-altitude.test.ts で確かめる)
  RULES.illRate = 0; // 体調不良・凍傷の影響を外す(tozan-body.test.ts で確かめる)
  RULES.disasters = 0; // 災害を外す(tozan-disaster.test.ts で確かめる)
  RULES.events = 0; // イベント・雑談の無線を外す(tozan-event.test.ts で確かめる)
  RULES.arriveRadio = false;
  RULES.quietNotices = false;
  RULES.fbRate = 0;
}
function crew(s: RunState, n = 3): Team {
  const t1 = s.teams[0]!;
  const r = newTeam(s, t1.id, t1.members.slice(0, n));
  expect(r.ok).toBe(true);
  for (const id of r.team!.members) Object.assign(member(s, id).stats, { lead: 60, carry: 80, climb: 60, stamina: 60, wall: 40, scout: 60 });
  return r.team!;
}
const knowTo = (s: RunState, to: string) => s.known.push(...shortest(m, 'BCS', to)!.map(linkId));
function reply(a: Ask): Answer {
  const want: Answer = a.kind === 'morning' ? 'go' : a.kind === 'dark' ? 'force' : 'push';
  return answersFor(a.kind, a).includes(want) ? want : answersFor(a.kind, a)[0]!;
}

describe('天気の種類と月', () => {
  it('S100 天気は 快晴・晴・風・曇り・雪・大雪・吹雪 の7種。どの種類も出る', () => {
    expect(WEATHER_KINDS).toEqual(['快晴', '晴', '曇り', '風', '雪', '大雪', '吹雪']);
    const seen = new Set<WeatherKind>();
    for (const mo of MONTHS) for (let seed = 1; seed <= 20; seed++) for (const w of makeWeather(seed, mo, 60)) seen.add(w.kind);
    expect([...seen].sort()).toEqual([...WEATHER_KINDS].sort());
  });

  it('S107・S244 月ごとの傾向: 6月・10月は安定、7月(モンスーン)と1月(厳冬期)は荒れる。計画の画面に月の一言がある', () => {
    const bad = (mo: number) => {
      let n = 0;
      for (let seed = 1; seed <= 30; seed++) n += makeWeather(seed, mo, 60).filter((w) => SNOWY.includes(w.kind)).length;
      return n / (30 * 60);
    };
    expect(bad(6)).toBeLessThan(bad(7));
    expect(bad(10)).toBeLessThan(bad(1));
    expect(bad(6)).toBeLessThan(0.15);
    expect(bad(1)).toBeGreaterThan(0.3);
    for (const mo of MONTHS) expect(MONTH_NOTE[mo]!.length).toBeGreaterThan(0);
  });

  it('S108 月によって明るい時間が違う: 6月は日が長く、11月は短い', () => {
    expect(DARK[6]!).toBeGreaterThan(DARK[11]!);
  });

  it('S101・S102 快晴・晴は順調に動ける。曇りは雲の数 1〜3 で崩れ具合を見せる', () => {
    expect(WEATHER_RULES.快晴.speed).toBe(1);
    expect(WEATHER_RULES.晴.speed).toBe(1);
    for (let seed = 1; seed <= 10; seed++)
      for (const w of makeWeather(seed, 3, 60)) {
        if (w.kind === '曇り') expect([1, 2, 3]).toContain(w.cloud);
        else expect(w.cloud).toBe(0);
      }
  });

  it('S23 朝の報告は天気で文が変わる', () => {
    const s = setup();
    expect(s.asks[0]!.text).toBe(MORNING_TEXT[s.weather[0]!.kind]);
    setWeather(s, ['快晴', '吹雪']);
    answer(s, 0, 'go');
    while (!s.asks.some((a) => a.kind === 'morning')) {
      if (s.asks.length) answer(s, 0, reply(s.asks[0]!));
      else tick(s);
    }
    expect(s.asks.find((a) => a.kind === 'morning')!.text).toBe(MORNING_TEXT.吹雪);
  });

  it('S207 気温: 高いほど寒い。雪の日は寒い。6月の BC(4380m)で10℃前後', () => {
    const s = setup();
    setWeather(s, ['晴']);
    s.min = 12 * 60; // 昼(朝は冷える。2026-12-23 時間ごとの気温)
    expect(tempAt(s, 'BCS')).toBeGreaterThan(5);
    expect(tempAt(s, 'BCS')).toBeLessThan(15);
    expect(tempAt(s, 'SUM')).toBeLessThan(tempAt(s, 'BCS'));
    const fine = tempAt(s, 'BCS');
    setWeather(s, ['大雪']);
    expect(tempAt(s, 'BCS')).toBeLessThan(fine);
  });
});

describe('天気の効き方', () => {
  it('S104・S105・S106 雪の日は風がなくても遅い。大雪・吹雪はさらに遅い', () => {
    const v: Record<string, number> = {};
    for (const k of ['晴', '雪', '大雪', '吹雪'] as WeatherKind[]) {
      const s = setup();
      answer(s, 0, 'go');
      setWeather(s, [k], 0);
      const t = crew(s);
      knowTo(s, 'JS2');
      expect(orderMove(s, t.id, 'JS2').ok).toBe(true);
      tick(s);
      v[k] = speedNow(s, t);
    }
    expect(v.雪!).toBeLessThan(v.晴!);
    expect(v.大雪!).toBeLessThan(v.雪!);
    expect(v.吹雪!).toBeLessThan(v.雪!);
  });

  it('S104・S105 雪の日は、登壁の低い隊が壁で動けなくなる', () => {
    expect(WEATHER_RULES.雪.wallNeed).toBeGreaterThan(0);
    expect(WEATHER_RULES.大雪.wallNeed).toBeGreaterThan(WEATHER_RULES.雪.wallNeed);
    expect(WEATHER_RULES.晴.wallNeed).toBe(0);
  });

  it('S51 雪の日は探査で道が見つかりにくい', () => {
    const s = setup();
    const t = crew(s);
    setWeather(s, ['晴']);
    const fine = scoutChance(s, t);
    setWeather(s, ['雪']);
    expect(scoutChance(s, t)).toBeLessThan(fine);
  });

  it('S103・S109・S226 強風(25m/s 以上)に当たった隊は「動くのが難しい」と言ってくる(1日1回)。返事は その場で安全を確保/強行', () => {
    for (const a of ['shelter', 'push'] as Answer[]) {
      const s = setup();
      answer(s, 0, 'go');
      setWeather(s, ['風', '風'], 60);
      const t = crew(s);
      knowTo(s, 'JS4');
      expect(orderMove(s, t.id, 'JS4').ok).toBe(true);
      runUntilStop(s, 50);
      const ask = s.asks[0]!;
      expect(ask.kind).toBe('wind');
      expect(answersFor('wind')).toEqual(['shelter', 'push']);
      answer(s, 0, a);
      if (a === 'shelter') expect(t.shelter).toBe(true);
      else {
        expect(t.order).not.toBeNull();
        // その日はもう言わない
        runUntilStop(s, 6);
        expect(s.asks.some((x) => x.kind === 'wind')).toBe(false);
      }
    }
    expect(RULES.windSlow).toBe(25);
  });

  it('S188 風待ち: 待機している隊は、キャンプに置いた食料を食べながら待てる', () => {
    const s = setup();
    answer(s, 0, 'go');
    setWeather(s, ['吹雪', '吹雪', '吹雪'], 60);
    const t = crew(s);
    t.at = 'JS1';
    t.home = 'JS1';
    s.camps.push('JS1');
    s.tents.JS1 = 1;
    s.stock.JS1 = { pack: 2, oxy: 0, tent: 0, rope: 0, wall: 0, level: 0, meal: 0 };
    for (let i = 0; i < 2 * 144; i++) {
      if (s.asks.length) answer(s, 0, s.asks[0]!.kind === 'morning' ? 'allwait' : reply(s.asks[0]!));
      else tick(s);
    }
    expect(t.at).toBe('JS1');
    expect(s.stock.JS1.pack).toBeLessThan(2);
  });
});

describe('天気の前触れ', () => {
  it(`S99・S225 明日が雪の日は、21:00 に月の暈を知らせることが多い。気圧が大きく下がる向きなら 6:00 に気圧計を知らせる`, () => {
    expect(OMEN_HALO).toBe(21 * 60);
    expect(OMEN_BARO).toBe(6 * 60);
    let halo = 0;
    let baro = 0;
    let wrong = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = setup(6, seed);
      answer(s, 0, 'go');
      // 1日目は晴(気圧 0.6)、2日目は雪(気圧 −0.4)
      setWeather(s, ['晴', '雪', '雪'], 0, [0.6, -0.4, -0.4]);
      for (let i = 0; i < 144 && s.min < 1440 + OMEN_BARO; i++) {
        while (s.asks.length) {
          const a = s.asks[0]!;
          if (a.kind === 'omen') {
            if (/月に暈/.test(a.text!)) {
              halo++;
              if (tod(s.min) !== OMEN_HALO) wrong++;
            }
            if (/気圧計/.test(a.text!)) {
              baro++;
              if (tod(s.min) !== OMEN_BARO) wrong++;
            }
          }
          answer(s, 0, reply(a));
        }
        tick(s);
      }
    }
    expect(wrong).toBe(0);
    expect(halo).toBeGreaterThan(8);
    expect(baro).toBeGreaterThan(8);
    expect(weatherNow(setup()).kind).toBeDefined();
  });
});

describe('風の日', () => {
  it('風の日の天気の風は強い(25m/s 前後より上が多い)', () => {
    const winds = makeWeather(3, 1, 150).filter((w) => w.kind === '風' || w.kind === '吹雪').map((w) => w.wind);
    expect(winds.length).toBeGreaterThan(0);
    expect(winds.filter((w) => w >= 25).length / winds.length).toBeGreaterThan(0.5);
  });
});
