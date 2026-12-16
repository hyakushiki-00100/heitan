// 照らし合わせ表(docs/d-checklist.md)の番号が、テストのどこかに書かれているかを数える。
// 使い方: node scripts/checklist-coverage.mjs [期 1|2|3] [--strict]
//   扱いが「作る・仮・置換」で、指定した期を含む項目が対象。--strict なら、抜けが1つでもあれば終了コード 1
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const phase = process.argv.find((a) => /^[123]$/.test(a)) ?? '1';
const strict = process.argv.includes('--strict');
const rows = readFileSync('docs/d-checklist.md', 'utf8')
  .split('\n')
  .filter((l) => /^\| [PS]\d+ \|/.test(l))
  .map((l) => l.split('|').map((c) => c.trim()))
  .map((c) => ({ id: c[1], name: c[2], kind: c[4], phase: c[5] }));
const target = rows.filter((r) => ['作る', '仮', '置換'].includes(r.kind) && r.phase.split('/').includes(phase));

const files = [];
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|mjs|js)$/.test(f)) files.push(p);
  }
};
for (const d of ['packages/core/tests', 'games/d-tozan/tests']) {
  try {
    walk(d);
  } catch {
    // フォルダがなければ飛ばす
  }
}
const seen = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\b([PS]\d+)\b/g)) seen.add(m[1]);

const missing = target.filter((r) => !seen.has(r.id));
console.log(`第${phase}期の対象 ${target.length} 項目のうち、テストに番号がある ${target.length - missing.length}、ない ${missing.length}`);
for (const r of missing) console.log(`  ${r.id} ${r.name}(${r.kind})`);
if (strict && missing.length) process.exit(1);
