/**
 * ビルドしたゲームを Playwright で開き、各シナリオの場面を out/screenshots/ に保存する(CLAUDE.md §9-2)。
 * 使い方: npm run screenshots
 * 撮る場面: 1 軍議(開始時) / 2 出陣中 / 3 撤退直前(決戦直前) / 4 撤退中 / 5 結果。
 * 画面は PC・スマホ横向きで全場面、スマホ縦向きで 1・2・5 を撮る。
 * スマホは、ブラウザのタブ列と claude.ai などの枠で実際に使える高さが減る(横向きで約220px。2026-11-20 の実機の画像)ので、
 * 端末の画面全体ではなく、減った高さで撮る
 * 場面を進めるため、全隊を自動にし「帰路分を残す」を入れて動かす(シードは 1 に固定)
 * 撮った画像は Claude が Read で開き、表示崩れ・文字の切れ・はみ出し・線の重なり・真っ黒な画面がないかを確かめる
 */
import { spawn, execSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium, devices, type Page } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = root + 'out/screenshots/';
const PORT = 4179;
const BASE = `http://localhost:${PORT}/`;
/** D 登山の試作 */
const PORT_D = 4185;
const BASE_D = `http://localhost:${PORT_D}/`;

/** 作品ごとのシナリオのIDと、撤退が始まる日(games/作品/data/ の scenario-○○.json から集める) */
function scenarioIds(game: string): { id: string; goalDays: number }[] {
  const dir = `${root}games/${game}/data/`;
  return readdirSync(dir)
    .filter((f) => /^scenario-.*\.json$/.test(f))
    .sort()
    .map((f) => JSON.parse(readFileSync(dir + f, 'utf8')) as { id: string; goalDays: number });
}

const day = async (p: Page) => Number(((await p.textContent('#clock')) ?? '').match(/第\s*([\d.]+)\s*日/)?.[1] ?? 0);
const resultShown = (p: Page) => p.evaluate(() => !document.getElementById('result')!.hidden);
const running = async (p: Page) => ((await p.textContent('#btn-play')) ?? '').includes('止める');

/** 時を進め、until が真になったら止める。自動の一時停止がかかったら進め直す。結果が出たら終わる */
async function runUntil(p: Page, until: () => Promise<boolean>, timeoutMs = 120_000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await resultShown(p)) return;
    if (await until()) {
      if (await running(p)) await p.click('#btn-play');
      return;
    }
    // 遠征が終わった直後はボタンが押せなくなっている(結果の表示が次の確認で見つかる)
    if (!(await running(p)) && (await p.isEnabled('#btn-play'))) await p.click('#btn-play');
    await p.waitForTimeout(25);
  }
  throw new Error('時間内に場面に着かなかった');
}

async function shoot(p: Page, name: string, errors: string[]): Promise<void> {
  // ボタンを押したときにページがスクロールしていることがあるので、先頭(地図)に戻してから撮る
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.waitForTimeout(150);
  await p.screenshot({ path: `${outDir}${name}.png` });
  // 真っ黒・真っ白の画面に気づけるよう、地図のキャンバスに何か描かれているかを調べる
  const blank = await p.evaluate(() => {
    const el = document.getElementById('map');
    // D 登山 v3 の地図は SVG: 中に図形があれば描かれている
    if (el instanceof SVGElement) return el.childElementCount === 0;
    const c = el as HTMLCanvasElement;
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const first = [d[0], d[1], d[2]];
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i] !== first[0] || d[i + 1] !== first[1] || d[i + 2] !== first[2]) return false;
    return true;
  });
  if (blank) errors.push(`${name}: 地図が一色(何も描かれていない)`);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) errors.push(`${name}: 横にはみ出している`);
}

async function main(): Promise<void> {
  execSync('npx vite build games/b-kakuu', { cwd: root, stdio: 'ignore' });
  execSync('npx vite build games/d-tozan', { cwd: root, stdio: 'ignore' });
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  const server = spawn('npx', ['vite', 'preview', 'games/b-kakuu', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
  const serverD = spawn('npx', ['vite', 'preview', 'games/d-tozan', '--port', String(PORT_D), '--strictPort'], { cwd: root, stdio: 'ignore' });
  const errors: string[] = [];
  try {
    for (let i = 0; i < 50; i++) {
      try {
        await fetch(BASE);
        await fetch(BASE_D);
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    const browser = await chromium.launch();
    for (const { id, goalDays } of scenarioIds('b-kakuu')) {
      for (const [device, opts] of [
        ['pc', { viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 }],
        ['phone', { ...devices['iPhone 13 landscape'], viewport: { width: 750, height: 230 } }],
        ['portrait', { ...devices['iPhone 13'], viewport: { width: 390, height: 600 } }],
      ] as const) {
        const ctx = await browser.newContext(opts);
        const p = await ctx.newPage();
        p.on('pageerror', (e) => errors.push(`${id}/${device}: ${e.message}`));
        p.on('console', (m) => m.type() === 'error' && errors.push(`${id}/${device}: ${m.text()}`));
        p.on('dialog', (d) => {
          errors.push(`${id}/${device}: 予期しないダイアログ「${d.message()}」`);
          void d.dismiss();
        });
        await p.goto(`${BASE}classic.html?s=${id}&seed=1`);
        const name = (n: string) => `${id}-${n}-${device}`;
        // 練習の遠征は、始めに説明が出る
        if (await p.isVisible('#intro')) {
          await shoot(p, name('0-intro'), errors);
          await p.click('#btn-intro-start');
        }
        await shoot(p, name('1-plan'), errors);
        // 指図の札(いちばん使う画面): 1番の隊を選び、行き先に陣を選ぶ
        await p.click('[data-tab="convoys"]');
        await p.click('#convoys .convoy');
        await p.click('#order-body [data-dest="jin"]');
        await shoot(p, name('1b-order'), errors);
        // カードの無い練習では、この隊をそのまま出発させて進める
        if (await p.isVisible('[data-tab="cards"]')) await p.click('#btn-sheet-close');
        else await p.click('#btn-go');
        // カードの札があるシナリオでは、全隊を自動にして「帰路分を残す」で進める(無い練習はそのまま進める)
        if (await p.isVisible('[data-tab="cards"]')) {
          await p.click('[data-tab="cards"]');
          await p.click('#btn-all-auto');
          await p.click('[data-card="kiro"]');
          await p.click('#btn-sheet-close');
        }
        await p.click('#btn-speed');
        await p.click('#btn-speed');
        await runUntil(p, async () => (await day(p)) >= 3);
        await shoot(p, name('2-moving'), errors);
        if (device !== 'portrait') {
          await runUntil(p, async () => (await day(p)) >= goalDays - 0.5);
          await shoot(p, name('3-before-retreat'), errors);
          await runUntil(p, async () => (await day(p)) >= goalDays + 2);
          await shoot(p, name('4-retreat'), errors);
        }
        await runUntil(p, async () => false);
        await shoot(p, name('5-result'), errors);
        await ctx.close();
      }
    }
    // 国盗り兵站の試作(index.html): 始め → 本城を選ぶ → 何か月か進めた所 → 結果
    // 進め方: 毎月、本城と(あれば)陣の手前の砦から、陣へ・砦へ運べるだけ運び、月を進める
    for (const [device, opts] of [
      ['pc', { viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 }],
      ['phone', { ...devices['iPhone 13 landscape'], viewport: { width: 750, height: 230 } }],
      ['portrait', { ...devices['iPhone 13'], viewport: { width: 390, height: 600 } }],
    ] as const) {
      const ctx = await browser.newContext(opts);
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push(`cq/${device}: ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && errors.push(`cq/${device}: ${m.text()}`));
      await p.goto(`${BASE}?seed=3`);
      const name = (n: string) => `cq-${n}-${device}`;
      await shoot(p, name('1-start'), errors);
      const box = await p.locator('#map').boundingBox();
      const clickCol = async (frac: number) => {
        if (box) await p.mouse.click(box.x + box.width * frac, box.y + box.height / 2);
      };
      await clickCol(0.06);
      await shoot(p, name('2-home'), errors);
      for (let m = 0; m < 40 && !(await p.isVisible('#result:not([hidden])')); m++) {
        await clickCol(0.06);
        for (let i = 0; i < 6; i++) {
          const btn = await p.$('#panel .act:not([disabled])');
          if (!btn) break;
          await btn.click();
        }
        if (m === 2) await shoot(p, name('3-month2'), errors);
        await p.click('#btn-next');
      }
      if (!(await p.isVisible('#result:not([hidden])'))) errors.push(`cq/${device}: 結果まで進めなかった`);
      await shoot(p, name('4-result'), errors);
      await ctx.close();
    }
    // D 登山の試作(games/d-tozan): 計画 → 指示 → 20日後 → シーズンの終わり
    for (const [device, opts] of [
      ['pc', { viewport: { width: 1200, height: 900 }, deviceScaleFactor: 1 }],
      ['phone', { ...devices['iPhone 13 landscape'], viewport: { width: 750, height: 230 } }],
      ['portrait', { ...devices['iPhone 13'], viewport: { width: 390, height: 600 } }],
    ] as const) {
      const ctx = await browser.newContext(opts);
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push(`d/${device}: ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && errors.push(`d/${device}: ${m.text()}`));
      await p.goto(`${BASE_D}v2.html?seed=5`);
      const name = (n: string) => `d-${n}-${device}`;
      // 計画の4段階(募集・山・選抜・予算)を順に撮ってから出発
      for (const st of ['0', '1', '2', '3']) {
        await p.click(`[data-step="${st}"]`);
        await shoot(p, name(`1-plan${st}`), errors);
      }
      await p.click('#btn-start');
      const set = async (i: number, o: string) => {
        const bs = await p.locator(`[data-o="${o}"]`).all();
        if (bs[i]) await bs[i].click();
      };
      await set(0, 'scout');
      await set(1, 'work');
      await set(2, 'camp');
      await set(3, 'carry');
      await shoot(p, name('2-orders'), errors);
      for (let i = 0; i < 4; i++) await p.click('#btn-5');
      await shoot(p, name('3-mid'), errors);
      for (let i = 0; i < 40 && !(await p.isVisible('#sheet:not([hidden])')); i++) await p.click('#btn-5');
      if (!(await p.isVisible('#sheet:not([hidden])'))) errors.push(`d/${device}: シーズンの終わりまで進めなかった`);
      await shoot(p, name('4-end'), errors);
      await ctx.close();
    }
    // D 登山 v3a(games/d-tozan/index.html): 計画 → 隊を分けて探査 → 報告で止まる → 地点の詳しい欄 → 撤収 → 結果
    for (const [device, opts] of [
      ['pc', { viewport: { width: 1280, height: 860 }, deviceScaleFactor: 1 }],
      ['portrait', { ...devices['iPhone 13'], viewport: { width: 390, height: 800 } }],
    ] as const) {
      const ctx = await browser.newContext(opts);
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push(`d3/${device}: ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && errors.push(`d3/${device}: ${m.text()}`));
      await p.goto(`${BASE_D}?seed=7`);
      const name = (n: string) => `d3-${n}-${device}`;
      await shoot(p, name('1-plan'), errors);
      await p.click('#go');
      // 時間を流して、止まるまで待つ。夕方の問いかけには撤退、空腹には「食料パックから食べてくれ」と答える。探査の報告が来たら止まる
      const runUntilStop = async () => {
        await p.click('#btn-run');
        for (let i = 0; i < 120; i++) {
          await p.waitForTimeout(250);
          if (await p.isVisible('#sheet:not([hidden]) [data-dusk]')) await p.click('#sheet [data-dusk$=":retreat"]');
          if (await p.isVisible('#sheet:not([hidden]) [data-food$=":1"]:not([disabled])')) await p.click('#sheet [data-food$=":1"]');
          if (await p.isVisible('#sheet:not([hidden]) [data-scout]')) break;
          if (await p.isVisible('#sheet:not([hidden]) #dusk-later')) await p.click('#dusk-later');
          if (!(await p.textContent('#btn-run'))!.includes('止める')) break;
        }
      };
      // 編成: 1人を新しい隊へ移す(リーダーの統率で人数の上限が決まる)
      await p.click('button[data-fm][data-to=new]');
      await shoot(p, name('2-formation'), errors);
      await p.click('button[data-selt=t1]');
      await p.click('button[data-x=rope][data-d="5"]');
      // 探査: 始める地点(BC)を選ぶ → 探査 → 報告。ルートが見つかるまで「他のルート」で探し直す
      await p.click('button[data-o=scout]');
      await shoot(p, name('2-target'), errors);
      await p.click('circle.hit[data-n=BC]');
      await p.click('#sp16');
      let ahead = false;
      for (let k = 0; k < 8 && !ahead; k++) {
        await runUntilStop();
        if (!(await p.isVisible('#sheet:not([hidden]) [data-scout]'))) continue;
        await shoot(p, name(k === 0 ? '3-report' : '3-report-again'), errors);
        if (await p.isVisible('#sheet [data-scout="t1:ahead"]')) {
          await p.click('#sheet [data-scout="t1:ahead"]');
          ahead = true;
        } else await p.click('#sheet [data-scout="t1:again"]');
      }
      if (!ahead) errors.push(`d3/${device}: 探査でルートが見つからなかった`);
      if (await p.isVisible('#sheet:not([hidden]) #dusk-later')) await p.click('#dusk-later');
      // 見つけた先へ少し歩かせる(BC を離れる)
      await p.click('#btn-run');
      for (let i = 0; i < 40; i++) {
        await p.waitForTimeout(250);
        const side = await p.evaluate(() => document.querySelector('#side')?.textContent ?? '');
        if (side.includes('の途中')) break;
      }
      if ((await p.textContent('#btn-run'))!.includes('止める')) await p.click('#btn-run');
      if (await p.isVisible('#sheet:not([hidden]) #dusk-later')) await p.click('#dusk-later');
      await p.click('circle.hit[data-n=BC]');
      await shoot(p, name('4-node'), errors);
      // 全隊が BC にいないと撤収できない。まず断られるのを確かめ、1隊を BC へ戻してから撤収する
      await p.click('#btn-end');
      await shoot(p, name('5-end-refused'), errors);
      if (!(await p.isVisible('text=まだ撤収できない'))) errors.push(`d3/${device}: 外に隊がいるのに撤収を断らなかった`);
      await p.click('#no');
      await p.click('button[data-selt=t1]');
      await p.click('button[data-o=move]');
      await p.click('circle.hit[data-n=BC]');
      for (let k = 0; k < 8; k++) {
        const out = await p.evaluate(() => document.querySelector('#side')?.textContent ?? '');
        if (out.includes('ベースキャンプへ移動') || out.includes('の途中')) await runUntilStop();
        else break;
      }
      await p.click('#btn-end');
      await shoot(p, name('5-end-confirm'), errors);
      if (await p.isVisible('#sheet #yes')) await p.click('#yes');
      if (!(await p.isVisible('#sheet:not([hidden]) #again'))) errors.push(`d3/${device}: 結果が出なかった`);
      await shoot(p, name('6-result'), errors);
      await ctx.close();
    }
    await browser.close();
  } finally {
    server.kill();
    serverD.kill();
  }
  const files = readdirSync(outDir).sort();
  console.log(`out/screenshots/ に ${files.length} 枚:\n  ` + files.join('\n  '));
  if (errors.length) {
    console.error(`\n問題 ${errors.length} 件:\n  ` + errors.join('\n  '));
    process.exit(1);
  }
}

void main();
