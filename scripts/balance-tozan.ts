/**
 * D 登山の難しさをボットで測る。out/balance-tozan.csv に全部の結果を、画面に表を出す。
 * 使い方: npm run balance:tozan(シードは12個。増やすときは -- 24 のように書く。24個で約2分)
 * - base: 全ルート × 6月・10月・1月 × 2つの遊び方
 * - months: 南稜を慎重に、全部の月で(ゲームの説明「月の傾向」と合っているか)
 * - what: 仮の数字を1つずつ変えて、南稜の結果がどれだけ動くか
 * - years: 慎重な遊び方で、同じ隊を5年続けたとき
 * 異常(例外・時計が止まる・物資や人数の合計のずれ)があれば終了コード1で終わる
 */
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { closeYear, newCampaign, planOf, recruit } from '../packages/core/src/tozan/campaign';
import type { TMountain } from '../packages/core/src/tozan/map';
import { FIRST_MEMBERS, MONTHS, MONTH_NOTE } from '../packages/core/src/tozan/plan';
import { RULES } from '../packages/core/src/tozan/run';
import { type Style, type TozanRow, playTozan } from '../packages/core/tests/bot/tozan-bot';

const root = fileURLToPath(new URL('../', import.meta.url));
const m = JSON.parse(readFileSync(root + 'games/d-tozan/data/mountain1.json', 'utf8')) as TMountain;
type Out = TozanRow & { set: string; change: string; year: number; failures: string[] };
type Job = { set: string; change: string; rules: Partial<Record<keyof typeof RULES, number>>; bc: string; route: number; month: number; style: Style; seed: number; years: number };

const CHANGES: [string, Job['rules']][] = [
  ['今のまま', {}],
  ['凍傷の速さを半分', { fbRate: RULES.fbRate / 2 }],
  ['止まっている隊の風を元に戻す', { stillWind: 1 }],
  ['高度障害の見込みを半分', { amsRate: RULES.amsRate / 2 }],
  ['災害(雪崩・落石・滑落・迷走)を半分', { disasters: 0.5 }],
  ['滑落だけ半分', { slipRate: RULES.slipRate / 2 }],
  ['雪崩だけ半分', { avRate: RULES.avRate / 2 }],
  ['迷走から自力で戻る見込みを2倍', { lostFind: RULES.lostFind * 2 }],
  ['テントの中をさらに6℃暖かく', { fbTent: RULES.fbTent + 6 }],
  ['夜の冷え込みなし', { coldNight: 0 }],
  ['テント1張を1時間に', { campMin: 60, tentAddMin: 60 }],
];
function jobs(seeds: number): Job[] {
  const out: Job[] = [];
  const S = Array.from({ length: seeds }, (_, i) => i + 1);
  const styles: Style[] = ['careful', 'reckless'];
  for (const b of m.bcs) for (let route = 0; route < b.routes.length; route++) for (const month of [6, 10, 1]) for (const style of styles) for (const seed of S) out.push({ set: 'base', change: '', rules: {}, bc: b.id, route, month, style, seed, years: 1 });
  for (const month of MONTHS) for (const seed of S) out.push({ set: 'months', change: '', rules: {}, bc: 'BCS', route: 0, month, style: 'careful', seed, years: 1 });
  for (const [change, rules] of CHANGES) for (const month of [6, 10]) for (const style of styles) for (const seed of S) out.push({ set: 'what', change, rules, bc: 'BCS', route: 0, month, style, seed, years: 1 });
  for (const [bc, route] of [['BCS', 0], ['BCS', 2], ['BCW', 0]] as const) for (const seed of S) out.push({ set: 'years', change: '', rules: {}, bc, route, month: 6, style: 'careful', seed, years: 5 });
  return out;
}
function run(j: Job): Out[] {
  const keep = { ...RULES };
  Object.assign(RULES, j.rules);
  const tag = { set: j.set, change: j.change };
  try {
    if (j.years === 1) {
      const { row, failures } = playTozan({ mountain: m, bc: j.bc, route: j.route, month: j.month, style: j.style, seed: j.seed });
      return [{ ...row, ...tag, year: 1, failures }];
    }
    const out: Out[] = [];
    const c = newCampaign(j.seed, m);
    for (let y = 1; y <= j.years; y++) {
      // 減った分だけ、探査・統率・登攀の高い応募者から補う
      while (c.roster.length < FIRST_MEMBERS && c.applicants.length) recruit(c, c.applicants.reduce((a, b) => (b.stats.scout + b.stats.lead + b.stats.climb > a.stats.scout + a.stats.lead + a.stats.climb ? b : a)).id);
      const plan = planOf(c, m);
      const { row, failures, state } = playTozan({ mountain: m, bc: j.bc, route: j.route, month: j.month, style: j.style, seed: j.seed * 100 + y, plan, known: c.knowledge[m.id] });
      out.push({ ...row, ...tag, year: y, failures });
      if (!closeYear(c, plan, state).ok) break;
    }
    return out;
  } catch (e) {
    return [{ ...tag, year: 0, bc: j.bc, route: String(j.route), month: j.month, style: j.style, seed: j.seed, failures: [`例外: ${(e as Error).stack}`] } as Out];
  } finally {
    Object.assign(RULES, keep);
  }
}

const part = process.env.TOZAN_PART;
const seeds = Number(process.env.TOZAN_SEEDS ?? process.argv[2] ?? 12) || 12;
if (part) {
  const [k, n] = part.split('/').map(Number) as [number, number];
  writeFileSync(`${root}out/.tozan-${k}.json`, JSON.stringify(jobs(seeds).filter((_, i) => i % n === k).flatMap(run)));
} else {
  mkdirSync(root + 'out', { recursive: true });
  const n = Math.max(1, Math.min(8, cpus().length));
  await Promise.all(
    Array.from({ length: n }, (_, k) => new Promise<void>((ok, ng) => execFile('npx', ['vite-node', 'scripts/balance-tozan.ts'], { cwd: root, env: { ...process.env, TOZAN_PART: `${k}/${n}`, TOZAN_SEEDS: String(seeds) }, maxBuffer: 1e8 }, (e, _o, err) => (e ? ng(new Error(err || e.message)) : ok())))),
  );
  const rows = Array.from({ length: n }, (_, k) => JSON.parse(readFileSync(`${root}out/.tozan-${k}.json`, 'utf8')) as Out[]).flat();
  const cols = ['set', 'change', 'year', 'bc', 'route', 'month', 'style', 'seed', 'summit', 'summitDay', 'days', 'highest', 'people', 'out', 'hospital', 'slips', 'avalanches', 'rocks', 'losts', 'frost2', 'ams2', 'stranded', 'heavy', 'garbageKg', 'surplusKg', 'end'] as const;
  writeFileSync(root + 'out/balance-tozan.csv', [cols.join(','), ...rows.map((r) => cols.map((c) => String(r[c])).join(','))].join('\n') + '\n');
  console.log(`out/balance-tozan.csv に ${rows.length} 遠征を書いた(シード ${seeds} 個)`);
  const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
  const pct = (a: boolean[]) => `${Math.round(mean(a.map(Number)) * 100)}%`;
  const accident = (r: Out) => r.slips + r.avalanches + r.rocks + r.losts > 0;
  const HEAD = '登頂 | 登頂日(中央) | 全員無事で終了 | 失った人(平均) | 病院(平均) | 事故のあった遠征 | うち全員無事 | 中度以上の凍傷(人) | 中度以上の高度障害(人) | 詰み';
  const line = (rs: Out[]) => {
    const sd = rs.filter((r) => r.summit).map((r) => r.summitDay).sort((a, b) => a - b);
    const acc = rs.filter(accident);
    const safe = (r: Out) => r.out === 0;
    return [pct(rs.map((r) => r.summit)), sd.length ? `${sd[Math.floor(sd.length / 2)]}日` : '—', pct(rs.map(safe)), mean(rs.map((r) => r.out)).toFixed(1), mean(rs.map((r) => r.hospital)).toFixed(1), pct(rs.map(accident)), acc.length ? pct(acc.map(safe)) : '—', mean(rs.map((r) => r.frost2)).toFixed(1), mean(rs.map((r) => r.ams2)).toFixed(1), pct(rs.map((r) => r.stranded || r.heavy))].join(' | ');
  };
  const table = (title: string, rs: Out[], key: (r: Out) => string) => {
    console.log(`\n## ${title}\n| | ${HEAD} |\n|${'---|'.repeat(11)}`);
    for (const k of new Set(rs.map(key))) console.log(`| ${k} | ${line(rs.filter((r) => key(r) === k))} |`);
  };
  const ja = (x: Style) => (x === 'careful' ? '慎重' : '無理');
  const of = (set: string) => rows.filter((r) => r.set === set && r.year > 0);
  const cmp = (k: (r: Out) => string, rs: Out[]) => rs.sort((a, b) => (k(a) < k(b) ? -1 : k(a) > k(b) ? 1 : 0));
  const kb = (r: Out) => `${r.route}・${r.month}月・${ja(r.style)}`;
  table('ルートと月(1年目)', cmp(kb, of('base')), kb);
  table('月ごと(南稜・慎重)', of('months').sort((a, b) => MONTHS.indexOf(a.month) - MONTHS.indexOf(b.month)), (r) => `${r.month}月: ${MONTH_NOTE[r.month]}`);
  for (const month of [6, 10]) for (const st of ['careful', 'reckless'] as const) {
    const rs = of('what').filter((r) => r.month === month && r.style === st);
    const order = CHANGES.map(([c]) => c);
    table(`仮の数字を変えると(南稜・${month}月・${ja(st)})`, rs.sort((a, b) => order.indexOf(a.change) - order.indexOf(b.change)), (r) => r.change);
  }
  const ky = (r: Out) => `${r.route}・${r.year}年目`;
  table('年をまたぐと(慎重・6月)', cmp(ky, of('years')), ky);
  const bad = rows.flatMap((r) => r.failures.map((f) => `${r.set} ${r.change} ${r.route} ${r.month}月 ${r.style} seed ${r.seed} ${r.year}年目: ${f}`));
  for (const r of rows) if (r.end === 'stuck') bad.push(`${r.set} ${r.change} ${r.route} ${r.month}月 ${r.style} seed ${r.seed} ${r.year}年目: 終われない`);
  const ends = rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.end]: (a[r.end] ?? 0) + 1 }), {});
  console.log('\n終わり方:', JSON.stringify(ends));
  if (bad.length) {
    console.error(`\n異常 ${bad.length} 件:\n  ${bad.slice(0, 30).join('\n  ')}`);
    process.exit(1);
  }
  console.log('異常: なし');
}
