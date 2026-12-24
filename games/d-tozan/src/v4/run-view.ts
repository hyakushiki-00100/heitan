// D 登山(作り直し)の作戦の画面(第1期 1c〜1e): 時計・地図・隊の窓・編成・命令・無線の連絡・探査・確定・工作・地点の窓・
// キャンプ(設営・テント増設と撤去・整地)・運搬・満腹度と士気・天気(1f)・アタック・合流・撤収・結果(作戦日誌・ゴミ・余剰)。番号は docs/d-checklist.md。
import { type TMountain, isStop, linkId, linkM, linkTerrain, pointOf } from '../../../../packages/core/src/tozan/map';
import { ailmentTerm, reading, term } from './glossary';
import { campPentagon, pentagon } from './pentagon';
import { terrainImage } from './terrain';
import { type Tip, type Tutor, nextTip, tipBox } from './tutorial';
import { ITEM, ITEMS, type Item, RANKS, STATS, STAT_NAME } from '../../../../packages/core/src/tozan/plan';
import { summaryOf } from '../../../../packages/core/src/tozan/record';
import {
  ANSWER_TEXT,
  RULES,
  type Ask,
  type RunState,
  KIT_M,
  STOCK_KEYS,
  type Stock,
  type Team,
  answer,
  answersFor,
  canForm,
  clock,
  confirmRoad,
  orderCamp,
  orderCarry,
  orderLevel,
  orderTent,
  tentCap,
  orderScout,
  orderWork,
  roadText,
  scoutable,
  isDark,
  moveGoods,
  moveMember,
  newTeam,
  orderBC,
  orderCampMove,
  heading,
  orderHome,
  orderMove,
  orderStop,
  runUntilStop,
  setHome,
  setLeader,
  speedNow,
  team,
  teamAbility,
  teamMembers,
  teamName,
  windAt,
  campStats,
  day,
  member,
  orderAttack,
  orderJoin,
  orderSearch,
  leftMembers,
  summitConfirmed,
  tempAt,
  weatherNow,
  withdraw,
  isDown,
  ailments,
  eff,
  oxyBottles,
  stopOxygen,
  useOxygen,
  tod,
  workLeft,
  usable,
  wallNeed,
  wallOnWay,
} from '../../../../packages/core/src/tozan/run';

const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const STOCK_NAME = (k: keyof Stock) => (k === 'meal' ? '携帯食料' : ITEM[k].name);
/** 1刻み(10分)を進める間隔(ms) */
/**
 * 時間の進む速さ(仕様書 §5 #3。2026-12-22 承認の案。数値は仮): 10分進むまでの実時間(ミリ秒)。
 * 普通 = 1時間3秒。速い = 1時間0.9秒(前の速さ)。夜(18〜5時)は4倍速。ただし夜に動いている隊(強行など)がいる間は昼と同じ
 */
const STEP_MS = { normal: 500, fast: 150 } as const;
const NIGHT_X = 4;
/** 作業の報告ではない無線(返事のあと自動で再開する) */
const NOTICE = ['omen', 'event', 'chat'];
type Speed = keyof typeof STEP_MS;
function loadSpeed(): Speed {
  try {
    return localStorage.getItem('d-tozan-speed') === 'fast' ? 'fast' : 'normal';
  } catch {
    return 'normal';
  }
}
const PICK_HELP = {
  move: '地図で行き先を選んでください(分かっている道でつながった地点だけ)。',
  campmove: '地図で行き先のキャンプを選んでください(帰還先は変わりません)。',
  sethome: '地図で帰還先のキャンプを選んでください。',
  scout: '地図で探査を始める地点を選んでください(BC と、見つけた道の端)。隊はそこへ行ってから探査します。',
  work: '地図で工作を始める地点を選んでください。そこから確定した道を上へ工作します。',
  camp: '張るテントの数を決めて、地図でキャンプを作る地点を選んでください(1張につき2時間かかります)。張れる数は地点の窓の「設置/最大」で分かります。',
  tentAdd: '張るテントの数を決めて、地図でキャンプを選んでください(1張につき2時間)。キャンプに置いてあるテントから先に使い、足りない分は隊の荷から使います。',
  tentDel: '撤去するテントの数を決めて、地図でキャンプを選んでください。撤去したテントは隊が持ちます。',
  level: '使う整地セットの数を決めて、地図で地点を選んでください。何張増えるかはやってみないと分かりません。キャンプに置いてある分から先に使います。',
  carry: '運ぶ物と数を決めて、地図で積む地点を選んでください。',
  carry2: '地図で行き先を選んでください。着いたら止まって次の指示を待ちます(置く数は着いてから)。',
} as const;
type Pick = keyof typeof PICK_HELP;
type View = 'near' | 'all' | 'zoom';
const VIEWS: Record<View, string> = { near: 'いまの範囲', all: '山全体', zoom: '隊を拡大' };
const MENUS = { route: 'ルート', carry: '運搬', camp: 'キャンプ', move: '移動', special: '特殊' } as const;
type Menu = keyof typeof MENUS;
/** 命令の分類を開いたときに、説明を引ける用語 */
const MENU_TERMS: Record<Menu, string[]> = {
  route: ['探査', '確定', '工作'],
  carry: ['運搬', '総荷重量'],
  camp: ['帰還先', 'キャンプ設営', '整地'],
  move: ['帰還先', 'BC'],
  special: ['アタック', '合流', '捜索', '撤収'],
};
/** 数を決める命令 */
const NEEDS_COUNT: Pick[] = ['camp', 'tentAdd', 'tentDel', 'level', 'carry'];

/** onNext: 結果の画面の「次の年へ」(第3期 3b。P9)。extra: 結果の画面に足す表彰など(3c。年をまたぐ記録を知っている側が作る) */
export function startOperation(s: RunState, app: HTMLElement, top: HTMLElement, onNext?: () => void, extra?: () => string, tutor?: Tutor): void {
  const m: TMountain = s.mountain;
  let sel: string = s.teams[0]!.id;
  let running = false;
  let timer = 0;
  let speed: Speed = loadSpeed();
  let autoResume = false;
  /** いま出している教え(最初の遠征だけ)。出ている間は時計を止める */
  let tip: Tip | null = null;
  /** 新しい教えを、描いた後に見える所へ出す */
  let showTip = false;
  const uiLog: { min: number; text: string }[] = [];
  let copied = '';
  let logShown = '';
  /** 地図の範囲: いまの範囲 / 山全体 / 選んでいる隊のまわりを拡大 */
  let view: View = 'near';
  /** 「隊を拡大」で、地図を動かしたときの中心(地図の座標)。null なら選んでいる隊を追う */
  let pan: [number, number] | null = null;
  /** 地図を動かしている間は描き直さない(つかんだ地図が消えないように) */
  let dragging = false;
  /** 動かした直後の「押した」は、地点を選んだことにしない */
  let dragged = false;
  /** 開いている命令の分類(手本の5分類: ルート・運搬・キャンプ・移動・特殊) */
  let menu: Menu | null = null;
  /** 描き直した後に見せる所 */
  let jump = '';
  /** 地図で行き先を選んでいる命令 */
  let picking: Pick | null = null;
  /** 編成の画面(S245): 隊員を移す画面と物資を移す画面を分ける(手本どおり) */
  let form: 'member' | 'goods' = 'member';
  /** 物資の移動で、品ごとに入れた数(描き直しても消えないよう覚える) */
  const gcount: Partial<Record<keyof Stock, number>> = {};
  /** 運搬で選んだ積む地点 */
  let carryFrom: string | null = null;
  /** テント・整地セット・運搬の数と、運搬する物 */
  let count = 1;
  let carryItem: Item = 'pack';
  /** 地点の窓に出す地点(S207) */
  let pt: string | null = null;
  let msg = '';
  /** 合流の相手を選んでいる(S228) */
  let joining = false;
  /** 捜索する迷走中の隊を選んでいる(S19・S228) */
  let searching = false;
  /** 撤収の確かめ(S165) */
  let confirmWithdraw = false;

  const pname = (id: string) => pointOf(m, id).name ?? `${pointOf(m, id).alt}m 地点`;
  const known = () => new Set(s.known);
  /** 地図に出す地点: BC と、分かっている道の両端 */
  const shownPoints = () => {
    const out = new Set([s.bc]);
    const k = known();
    for (const l of m.links) if (k.has(linkId(l))) out.add(l.a).add(l.b);
    for (const t of s.teams) out.add(t.at);
    return out;
  };

  function where(t: Team): string {
    if (!t.on) return pname(t.at);
    return `${pname(t.on.from)} → ${pname(t.on.to)} の途中`;
  }
  function doing(t: Team): string {
    // 迷走(S147): 無線は通じるが一歩も動けない
    if (t.lost) return 'ルートを見失って動けない(迷走)';
    if (s.min < t.sleepUntil) return `睡眠不足で${Math.floor((t.sleepUntil % 1440) / 60)}時まで眠っている`;
    if (t.eating) return '食事中';
    if (t.bivouac) return 'ビバーク';
    if (t.shelter) return '強風で安全を確保中(風が弱まれば再開)';
    const o = t.order;
    if (o?.kind === 'carry') return `運搬(${ITEM[o.item].name}${o.n}個 ${pname(o.from)}→${pname(o.dest)}・${o.loaded ? '運んでいる' : '積みに行く'})${t.force ? '・夜も強行' : ''}`;
    if (o) return `${o.label}(${pname(o.to)}${o.kind === 'move' ? 'へ' : 'で'})${o.kind !== 'move' && 'n' in o ? ` 残り${o.n}` : ''}${t.force ? '・夜も強行' : ''}`;
    return '待機';
  }
  /** 地図の札に出す、今の状態の短い言葉。向かっている間は「〜へ」、始めたら「〜中」 */
  function brief(t: Team): string {
    if (t.lost) return '迷走';
    if (s.min < t.sleepUntil) return '睡眠中';
    if (t.eating) return '食事中';
    if (t.bivouac) return 'ビバーク';
    if (t.shelter) return '強風待ち';
    const o = t.order;
    if (!o) return '待機';
    switch (o.kind) {
      case 'move':
        return o.label === '移動' || o.label === 'キャンプ移動' ? '移動中' : `${o.label}中`;
      case 'carry':
        return o.loaded ? '運搬中' : '積みに行く';
      case 'attack':
        return 'アタック中';
      case 'join':
        return '合流へ';
      case 'work':
        return o.working ? '工作中' : '工作へ';
      case 'scout':
        return o.left === null ? '探査へ' : '探査中';
      case 'search':
        return o.left === null ? '捜索へ' : '捜索中';
      default: {
        // キャンプ設営・テント増設・テント撤去・整地工作
        const what = { キャンプ設営: '設営', テント増設: '増設', テント撤去: '撤去', 整地工作: '整地' }[o.label as string] ?? o.label;
        return o.left === null ? `${what}へ` : `${what}中`;
      }
    }
  }
  /** 行き先・命令・残りの距離(S224。例「C1↙帰還 109m」) */
  function headText(t: Team): string {
    const h = heading(s, t);
    if (!h) return '';
    return `${pname(h.to)}${h.up ? '↖' : '↙'}${h.label} ${h.m === null ? `${h.label}中` : `${h.m}m`}`;
  }

  // ---------- 地図 ----------
  const xy = (id: string) => {
    const p = pointOf(m, id);
    return [40 + p.x * 920, 40 + p.y * 920] as const;
  };
  /** 隊の地図上の位置(道の途中なら進んだ分だけ) */
  function teamXY(t: Team): readonly [number, number] {
    const [x, y] = xy(t.on ? t.on.from : t.at);
    if (!t.on) return [x, y];
    const [x2, y2] = xy(t.on.to);
    const L = Math.hypot(pointOf(m, t.on.to).x - pointOf(m, t.on.from).x, pointOf(m, t.on.to).y - pointOf(m, t.on.from).y) * m.scale;
    const f = Math.min(1, t.on.m / Math.max(1, Math.hypot(L, pointOf(m, t.on.to).alt - pointOf(m, t.on.from).alt)));
    return [x + (x2 - x) * f, y + (y2 - y) * f];
  }

  /** 地図の表示範囲と、画面の 1px が地図の何単位か。いまの範囲は、分かっている道と隊が入るように寄せる */
  function frame(): { x: number; y: number; w: number; h: number; u: number } {
    const narrow = window.innerWidth <= 860;
    const room = Math.min(window.innerWidth, 1600) - 32;
    const W = narrow ? room : room - 394;
    // PC は、地図の下端が画面からはみ出さない高さまで
    const H = narrow ? W * 1.15 : Math.min(W * 0.78, Math.max(420, window.innerHeight - 110));
    let spots: (readonly [number, number])[];
    if (view === 'zoom') spots = [teamXY(team(s, sel) ?? s.teams[0]!)];
    else spots = (view === 'near' ? [...shownPoints()] : m.points.map((p) => p.id)).map(xy);
    const xs = spots.map((p) => p[0]);
    const ys = spots.map((p) => p[1]);
    const least = view === 'near' ? 220 : view === 'zoom' ? 150 : 1;
    const bw = Math.max(least, Math.max(...xs) - Math.min(...xs));
    const bh = Math.max(least, Math.max(...ys) - Math.min(...ys));
    // 左に地点の名、右に隊の札の余白を空ける
    const k = Math.min((W - (view === 'all' ? 60 : 190)) / bw, (H - (view === 'all' ? 40 : 100) - 44) / bh);
    let cx = (Math.max(...xs) + Math.min(...xs)) / 2;
    // 左上の切り替えボタンに地点が隠れないよう、上を 44px 空ける
    let cy = (Math.max(...ys) + Math.min(...ys)) / 2 - 22 / k;
    if (view === 'zoom' && pan) [cx, cy] = pan;
    return { x: cx - W / k / 2, y: cy - H / k / 2, w: W / k, h: H / k, u: 1 / k };
  }

  function mapSvg(): string {
    const P = xy;
    const f0 = frame();
    const u = f0.u;
    const k = known();
    const conf = new Set(s.roads.filter((r) => r.confirmed).flatMap((r) => r.links));
    const line = (a: readonly number[], b: readonly number[], color: string, w: number, more = '') =>
      `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${color}" stroke-width="${w * u}" stroke-linecap="round" ${more}/>`;
    let halo = '';
    let g = '';
    let done = '';
    // 見つけただけの道は点線、確定した道は実線、工作の済んだ所は青の太線(S33・S52・S71)
    for (const l of m.links) {
      const id = linkId(l);
      if (!k.has(id)) continue;
      const a = P(l.a);
      const b = P(l.b);
      const c = conf.has(id);
      halo += line(a, b, 'var(--halo)', c ? 7 : 4);
      g += line(a, b, c ? 'var(--ink)' : 'var(--sub)', c ? 3 : 2, c ? '' : `stroke-dasharray="${6 * u} ${6 * u}"`);
      const w = s.worked[id] ?? 0;
      if (w > 0) {
        const f = Math.min(1, w / linkM(m, l));
        // 工作は登る向きに進めるので、低い方の端から済んだ長さの割合だけ描く
        const fromB = pointOf(m, l.b).alt < pointOf(m, l.a).alt;
        const [from, to] = fromB ? [b, a] : [a, b];
        // 点の丸に隠れないよう、道を全部描いてから上に重ねる
        done += line(from, [from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f], 'var(--blue)', 6);
      }
    }
    // 引いた地図では、等高線を薄くし、道の途中の地点を小さくして、分かれ道・キャンプを目立たせる
    const wideView = u > 0.42;
    g = terrainImage(m, wideView ? 0.45 : 1) + halo + g + done;
    for (const id of shownPoints()) {
      const p = pointOf(m, id);
      const [x, y] = P(id);
      const camp = s.camps.includes(id);
      const ring = (r: number, color: string) => `<circle cx="${x}" cy="${y}" r="${r * u}" fill="none" stroke="${color}" stroke-width="${3 * u}"/>`;
      const mark = (picking === 'scout' && scoutable(s, id) ? ring(10, 'var(--green)') : '') + (id === pt ? ring(13, 'var(--red)') : '');
      const shape = camp
        ? `<path d="M ${x} ${y - 11 * u} L ${x + 10 * u} ${y + 7 * u} L ${x - 10 * u} ${y + 7 * u} Z" fill="${id === s.bc ? 'var(--ink)' : 'var(--red)'}" stroke="var(--halo)" stroke-width="${2 * u}"/>`
        : `<circle cx="${x}" cy="${y}" r="${(isStop(m, id) ? 5 : picking || id === pt ? 4 : wideView ? 2.4 : 3.4) * u}" fill="var(--halo)" stroke="var(--ink)" stroke-width="${(isStop(m, id) ? 2 : 1.5) * u}"/>`;
      g += `<g data-pt="${id}" style="cursor:pointer">${mark}${shape}<circle cx="${x}" cy="${y}" r="${13 * u}" fill="transparent"/>`;
      g += '</g>';
    }
    // 地名と隊の札は、地点・道・ほかの文字にいちばん重ならない場所に置く
    type Box = { x: number; y: number; w: number; h: number };
    const placed: Box[] = [];
    const dots = [...shownPoints()].map((id) => ({ p: P(id), r: (s.camps.includes(id) ? 11 : isStop(m, id) ? 7 : 4) * u }));
    // 道は 6px おきの点で調べる
    const trail: (readonly [number, number])[] = [];
    for (const l of m.links) {
      if (!k.has(linkId(l))) continue;
      const [a, b] = [P(l.a), P(l.b)];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (6 * u)));
      for (let i = 0; i <= n; i++) trail.push([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
    }
    const cost = (b: Box): number => {
      let c = 0;
      if (b.x < f0.x || b.x + b.w > f0.x + f0.w || b.y < f0.y || b.y + b.h > f0.y + f0.h) c += 60;
      // 左上の切り替えボタンの下も避ける
      if (b.x < f0.x + 370 * u && b.y < f0.y + 46 * u) c += 60;
      for (const { p, r } of dots) if (p[0] > b.x - r && p[0] < b.x + b.w + r && p[1] > b.y - r && p[1] < b.y + b.h + r) c += 40;
      for (const [x, y] of trail) if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) c += 3;
      for (const q of placed) if (b.x < q.x + q.w && q.x < b.x + b.w && b.y < q.y + q.h && q.y < b.y + b.h) c += 100;
      return c;
    };
    /** 候補は好ましい順。重なりが同じくらいなら前の候補 */
    const away = (b: Box, [x, y]: readonly [number, number]) => Math.hypot(Math.max(b.x - x, 0, x - b.x - b.w), Math.max(b.y - y, 0, y - b.y - b.h));
    /** own を渡すと、ほかの地点の方が近い場所(どの地点の名前か紛らわしい)を避ける */
    const mixed = (b: Box, own?: readonly [number, number]) => (own && dots.some(({ p }) => Math.hypot(p[0] - own[0], p[1] - own[1]) > u && away(b, p) < away(b, own)) ? 12 : 0);
    const best = (boxes: Box[], own?: readonly [number, number]): { b: Box; c: number } => boxes.map((b, i) => ({ b, c: cost(b) + mixed(b, own) + i * 0.8 })).reduce((a, b) => (b.c < a.c ? b : a));
    const textW = (t: string, big: number, small: number) => [...t].reduce((a, ch) => a + (ch.charCodeAt(0) < 256 ? small : big), 0) * u;
    let names = '';
    /** 地名を置く。must でない名前は、場所がなければ標高を省き、それでも重なるなら出さない(地点を押せば分かる) */
    const putName = (id: string, must: boolean): void => {
      const p = pointOf(m, id);
      const [x, y] = P(id);
      const h = 15 * u;
      const boxes = (alt: boolean) => {
        const w = textW(p.name ?? '', 12, 8) + (alt ? textW(` ${p.alt}m`, 11, 6.6) : 0) + 4 * u;
        return [12, 24].flatMap((far) =>
          [0, -12, 12, -22, 22].flatMap((dy) => [
            { x: x - far * u - w, y: y - h / 2 + dy * u, w, h },
            { x: x + far * u, y: y - h / 2 + dy * u, w, h },
          ]),
        );
      };
      let alt = true;
      let at = best(boxes(true), [x, y]);
      if (at.c >= 30 && p.name) {
        const short = best(boxes(false), [x, y]);
        if (short.c < at.c) [at, alt] = [short, false];
        if (at.c >= 30 && !must) return;
      }
      placed.push(at.b);
      const right = at.b.x > x;
      names += `<text data-pt="${id}" style="cursor:pointer" x="${right ? at.b.x : at.b.x + at.b.w}" y="${at.b.y + 12 * u}" text-anchor="${right ? 'start' : 'end'}">${esc(p.name ?? '')}${alt ? `<tspan class="alt"> ${p.alt}m</tspan>` : ''}</text>`;
    };
    // 大事な順に置く: キャンプ・隊のいる地点・押した地点・頂上 → 隊の札 → 分かれ道 → 道の途中の名前
    const named = [...shownPoints()].filter((id) => pointOf(m, id).name || s.camps.includes(id));
    const key = new Set([...s.camps, ...s.teams.map((t) => t.at), m.summit, ...(pt ? [pt] : [])]);
    for (const id of named) if (key.has(id)) putName(id, true);
    // 隊の札は引き出し線でつなぐ
    for (const t of s.teams) {
      const [x, y] = teamXY(t);
      // 札に今の状態を出す(d-model-spec §5 #36)
      const name = `${teamName(s, t)}・${brief(t)}`;
      const w = textW(name, 12, 9) + 16 * u;
      const h = 24 * u;
      const { b } = best(
        [28, 60, 96].flatMap((far) =>
          [-30, 8, -58, 36, -86, 64].flatMap((dy) => [
            { x: x + far * u, y: y + dy * u, w, h },
            { x: x - far * u - w, y: y + dy * u, w, h },
          ]),
        ),
      );
      placed.push(b);
      const [tx, ty] = [b.x, b.y];
      const side = tx > x ? 1 : -1;
      // 迷走中の隊は半透明で描く(S237)
      // 引き出し線と点は押せなくする(下の地点が押せるように)。地点を選んでいる間は札も押せなくする
      g += `<g data-tm="${t.id}" style="cursor:pointer"${picking ? ' pointer-events="none"' : ''}${t.lost ? ' opacity=".4"' : ''}>${line([x, y], [side > 0 ? tx : tx + w, ty + 12 * u], 'var(--ink)', 1.5, 'pointer-events="none"')}<circle cx="${x}" cy="${y}" r="${3.5 * u}" fill="var(--ink)" pointer-events="none"/><rect x="${tx}" y="${ty}" width="${w}" height="${24 * u}" rx="${4 * u}" fill="${t.id === sel ? 'var(--red)' : 'var(--ink)'}" stroke="var(--halo)" stroke-width="${2 * u}"/><text x="${tx + 8 * u}" y="${ty + 16.5 * u}" style="fill:#fff;stroke:none">${esc(name)}</text></g>`;
    }
    for (const id of named) if (!key.has(id) && isStop(m, id)) putName(id, false);
    for (const id of named) if (!key.has(id) && !isStop(m, id)) putName(id, false);
    g += names;
    return `<svg class="map topo${view === 'zoom' ? ' pan' : ''}" style="--u:${u};aspect-ratio:${f0.w}/${f0.h}" viewBox="${f0.x} ${f0.y} ${f0.w} ${f0.h}" role="img" aria-label="${esc(m.name)}の俯瞰図">${g}</svg>`;
  }

  /** 帰り道に、いまの隊では登れない壁があるときの注意(尾根を越えて帰るとき) */
  function wayBack(t: Team): string {
    const w = wallOnWay(s, t, t.home) ?? wallOnWay(s, t, s.bc);
    if (!w) return '';
    return `<p class="warn">帰り道に登る${w.ter}(${esc(pname(w.at))}の先)があり、いまの隊では登れません(登壁 ${teamAbility(s, t).wall}/必要 ${w.need})。登壁の高い隊員を合流させるか、「移動…」で別の道を選んでください。</p>`;
  }

  // ---------- 命令(手本の5分類。開いた分類の命令だけを出す) ----------
  function orderMenu(t: Team): string {
    const btn = (o: string, label: string, on = false, more = '') => `<button type="button" data-o="${o}" class="${on ? 'on' : ''}" ${more}>${label}</button>`;
    const pk = (o: Pick, label: string) => btn(o, label, picking === o);
    const items: Record<Menu, () => string[]> = {
      route: () => [pk('scout', '探査…'), pk('work', '工作…'), ...(s.roads.some((r) => !r.confirmed) ? [btn('roads', '確定…')] : [])],
      carry: () => [btn('carry', '運搬…', picking === 'carry' || picking === 'carry2'), btn('goods', '荷を積む・置く…', false, canForm(t) ? '' : 'disabled')],
      camp: () => [pk('sethome', '帰還先変更…'), pk('level', '整地工作…'), pk('camp', 'キャンプ設営…'), pk('tentAdd', 'テント増設…'), pk('tentDel', 'テント撤去…')],
      move: () => [btn('home', '帰還'), btn('bc', 'BC帰還'), pk('campmove', 'キャンプ移動…'), pk('move', '移動…'), btn('stop', '停止', false, t.order ? '' : 'disabled')],
      special: () => [
        ...(summitConfirmed(s) ? [btn('attack', 'アタック')] : []),
        ...(s.teams.length > 1 ? [btn('join', '合流…', joining)] : []),
        ...(s.teams.some((u) => u !== t && u.lost) ? [btn('search', '捜索…', searching)] : []),
        btn('withdraw', '撤収…', false, allHome() && !s.asks.length ? '' : 'disabled title="全隊が BC に戻ってから"'),
      ],
    };
    const cats = (Object.keys(MENUS) as Menu[]).map((k) => `<button type="button" data-menu="${k}" class="${menu === k ? 'on' : ''}">${MENUS[k]}</button>`).join('');
    return `<div class="orders cats">${cats}</div>${menu ? `<div class="orders sub">${items[menu]().join('')}</div><p class="k">用語: ${MENU_TERMS[menu].map((x) => term(x)).join(' ')}</p>` : ''}`;
  }
  // 重傷で隊を去った人だけの隊は、山に残したまま撤収できる(S156。扱いは仮)
  const allHome = () => s.teams.every((u) => (!u.on && u.at === s.bc && !u.order) || teamMembers(s, u).every((x) => x.out));

  // ---------- 隊の窓(S18・S208) ----------
  function teamBox(t: Team): string {
    const ab = teamAbility(s, t);
    const over = t.members.length > ab.leadCap;
    const bars = teamMembers(s, t)
      .map((mb) => {
        const star = mb.id === t.leader ? '★' : '';
        const others = s.teams.filter((u) => u !== t && u.at === t.at && !u.on && canForm(u) && canForm(t));
        const btn = canForm(t) && form === 'member'
          ? `${mb.id !== t.leader ? `<button type="button" class="small" data-lead="${mb.id}">リーダーに</button>` : ''}${t.members.length > 1 ? `<button type="button" class="small" data-split="${mb.id}">新しい隊へ</button>` : ''}${others.map((u) => `<button type="button" class="small" data-to="${u.id}" data-mb="${mb.id}">${teamName(s, u)}へ</button>`).join('')}`
          : '';
        return `<div class="mem"><b>${star}${esc(mb.name)}</b>
          <span class="bars"><span class="bar" title="体力 ${Math.round(mb.life)}"><i style="width:${mb.life}%" class="${mb.life < 30 ? 'low' : ''}"></i></span>
          <span class="bar st" title="持久力 ${Math.round(mb.stamina)}"><i style="width:${mb.stamina}%" class="${mb.stamina < 20 ? 'low' : ''}"></i></span></span>
          ${ailments(mb).length ? `<span class="ills">${isDown(mb) ? '<span class="ill ill3">意識なし</span>' : ''}${ailments(mb).map((x) => `<span class="ill ill${x.lv}">${ailmentTerm(x.name)}</span>`).join('')}</span>` : ''}
          <span class="k">${term('満腹度')} <b class="${mb.full < 15 ? 'warn' : ''}">${Math.round(mb.full)}</b> ${term('士気')} <b class="${mb.morale < 30 ? 'warn' : ''}">${Math.round(mb.morale)}</b> ${term('睡眠')} <b class="${mb.sleep < RULES.sleepLow ? 'warn' : ''}">${Math.round(mb.sleep)}</b> ${term('順応')} <b>${Math.round(mb.acc)}</b>m・${STATS.map((k) => (eff(mb, k) < mb.stats[k] ? `${STAT_NAME[k]}<b class="warn">${eff(mb, k)}</b>` : `${STAT_NAME[k]}${mb.stats[k]}`)).join(' ')}</span><span class="fb">${btn}</span></div>`;
      })
      .join('');
    const here = s.stock[t.at];
    const busy = !canForm(t);
    // 物資の移動(S17。手本の編成の画面で、積む数・置く数を入れる)。隊のいる地点の物資と隊の荷を並べる
    const editing = !busy && form === 'goods';
    const camp = s.camps.includes(t.at);
    const goodsRows = STOCK_KEYS.filter((k) => t.goods[k] || (!t.on && here?.[k]))
      .map((k) => {
        const n = gcount[k] ?? 1;
        // 数と「積む」「置く」は品の下の行に出す(狭い画面でも切れないように)
        const ctl = editing
          ? `<tr class="gctl"><td colspan="3"><input type="number" min="1" max="999" value="${n}" data-gc="${k}" inputmode="numeric" aria-label="${STOCK_NAME(k)}の数"><button type="button" class="small" data-g="${k}" data-n="1" ${here?.[k] ? '' : 'disabled'}>積む</button><button type="button" class="small" data-g="${k}" data-n="-1" ${t.goods[k] && camp ? '' : 'disabled'} title="${camp ? '' : '物資を置けるのはキャンプだけ'}">置く</button><button type="button" class="small quiet" data-g="${k}" data-n="1" data-all="1" ${here?.[k] ? '' : 'disabled'}>全部積む</button><button type="button" class="small quiet" data-g="${k}" data-n="-1" data-all="1" ${t.goods[k] && camp ? '' : 'disabled'}>全部置く</button></td></tr>`
          : '';
        // 登攀・登壁セットは1つで 50m 工作できる(S72)。隊の数で何 m 分かを添える
        const reach = (k === 'rope' || k === 'wall') && t.goods[k] ? `<br><span class="k">隊の荷で約${t.goods[k] * KIT_M}m 工作できる</span>` : '';
        return `<tr class="${editing ? 'gname' : ''}"><td>${k === 'level' ? term('整地', STOCK_NAME(k)) : term(STOCK_NAME(k))}<span class="k"> ${k === 'meal' ? 1 : ITEM[k].kg}kg</span>${reach}</td><td class="num">${t.goods[k]}</td><td class="num">${t.on ? '' : here?.[k] ?? 0}</td></tr>${ctl}`;
      })
      .join('');
    const goodsTable = goodsRows
      ? `<div class="scroll"><table class="goods"><tr><th>物資</th><th class="num">隊の荷</th><th class="num">${t.on ? '' : esc(pname(t.at))}</th></tr>${goodsRows}</table></div>`
      : '<p class="k">なし</p>';
    const goodsBox = `${oxyRow(t)}${editing ? `<p class="k">数を入れて「積む」「置く」。あと <b>${Math.max(0, Math.round(ab.cap - ab.load))}</b>kg 積める(運搬 ${ab.cap}kg)。${camp ? '' : '物資を置けるのはキャンプ(テントのある地点)と BC だけ。'}</p>${workLeftText()}` : ''}${goodsTable}`;
    return `<h2>${teamName(s, t)} <span class="k">${t.members.length}/${ab.leadCap}人</span></h2>
      ${heading(s, t) ? `<p class="head"><b>${esc(headText(t))}</b></p>` : ''}
      <p class="k">${esc(where(t))}(${pointOf(m, t.on ? t.on.from : t.at).alt}m)・${esc(doing(t))}・${term('帰還先')} ${esc(pname(t.home))}</p>
      <div class="abil">${pentagon(ab)}<dl class="ab">${[
        ['速度', `<span class="${ab.speedLoaded < RULES.speedWarn ? 'warn' : ''}">${ab.speedLoaded}</span>`],
        ['登壁', `${ab.wall}`],
        ['探査', `${ab.scout}`],
        ['回避', `${ab.dodge}`],
        ['運搬', `${ab.cap}kg`],
        ['総荷重量', `<span class="${ab.load > ab.cap ? 'warn' : ''}">${Math.round(ab.load)}kg</span>`],
      ]
        .map(([name, v]) => `<div><dt>${term(name!)}</dt><dd>${v}</dd></div>`)
        .join('')}</dl></div>
      ${t.order ? `<p class="k">いまの速さ ${Math.round(speedNow(s, t))}m/時</p>` : ''}
      ${ab.speedLoaded < RULES.speedWarn ? `<p class="warn">速度が${RULES.speedWarn}を切っています。荷を減らすと速くなります。</p>` : ''}
      ${over ? `<p class="warn">人数が統率の上限(${ab.leadCap}人)を超えています。帰還・BC帰還・停止だけできます。編成で隊を分けてください。</p>` : ''}
      ${wayBack(t)}
      <h3>命令</h3>
      ${orderMenu(t)}
      ${joining ? `<div class="pick"><p class="k">合流する相手の隊を選んでください。相手のいる地点へ行って1つの隊になります(道の途中の隊には合流できない)。</p><p>${s.teams
        .filter((u) => u !== t)
        .map((u) => `<button type="button" class="small" data-join="${u.id}" ${u.on ? 'disabled' : ''}>${teamName(s, u)}(${esc(where(u))})</button>`)
        .join('')}</p><button type="button" class="small quiet" data-o="cancel">やめる</button></div>` : ''}
      ${searching ? `<div class="pick"><p class="k">捜索する隊を選んでください。迷走している隊のいる地点へ行って探します。見つけると、その隊はルートに戻ります。</p><p>${s.teams
        .filter((u) => u !== t && u.lost)
        .map((u) => `<button type="button" class="small" data-search="${u.id}">${teamName(s, u)}(${esc(where(u))})</button>`)
        .join('')}</p><button type="button" class="small quiet" data-o="cancel">やめる</button></div>` : ''}
      ${picking ? pickBox() : ''}
      <h3>編成 ${busy ? '<span class="k">(移動中・作業中は編成できない)</span>' : ''}</h3>
      ${busy ? '' : `<div class="tabs"><button type="button" data-form="member" class="${form === 'member' ? 'on' : 'quiet'}">隊員の移動</button><button type="button" data-form="goods" class="${form === 'goods' ? 'on' : 'quiet'}">物資の移動(荷を積む・置く)</button></div>`}
      ${editing ? `<h3 id="goods">物資</h3>${goodsBox}<h3>隊員</h3>${bars}` : `<h3>隊員</h3>${bars}<h3 id="goods">物資</h3>${goodsBox}${busy ? '' : '<p class="k">積む・置くは、編成の「物資の移動」で。</p>'}`}`;
  }

  /** 酸素(S112・S113): 使用中の本数と、あと何時間吸えるか。本数は編成の画面(物資の移動)で変える */
  function oxyRow(t: Team): string {
    const n = oxyBottles(t);
    const hrs = t.oxyLeft / t.members.length / 60;
    const btn = canForm(t) && form === 'goods'
      ? `<button type="button" class="small" data-oxy="1" ${t.goods.oxy ? '' : 'disabled'}>1本使う</button><button type="button" class="small" data-oxy="0" ${n ? '' : 'disabled'}>使用中止</button>`
      : '';
    if (!n && !t.goods.oxy) return '';
    return `<p class="k">${term('酸素ボンベ', '酸素')} 使用中 <b>${n}</b>本${n ? `(あと約${hrs.toFixed(1)}時間)` : ''}・予備 ${t.goods.oxy}本 ${btn}</p>`;
  }

  /** 道の工作の進み具合(S71): 済んだ m / 全長 m */
  function workTag(links: string[]): string {
    let len = 0;
    let w = 0;
    for (const id of links) {
      const l = m.links.find((x) => linkId(x) === id);
      if (!l) continue;
      const L = linkM(m, l);
      len += L;
      w += Math.min(L, s.worked[id] ?? 0);
    }
    if (w <= 0) return ' <span class="k">工作 まだ</span>';
    return w >= len - 1 ? ' <span class="tag work">工作済み</span>' : ` <span class="tag work part">工作 ${Math.round(w)}/${Math.round(len)}m</span>`;
  }

  /** 工作の残り: 確定した道で工作の済んでいない長さと要るセット(1セット 50m。S72) */
  function workLeftText(): string {
    const w = workLeft(s);
    if (!w.rope.m && !w.wall.m) return '';
    const part = (name: string, x: { m: number; kits: number }) => (x.m ? `${name} ${x.kits}個(${x.m}m)` : '');
    return `<p class="k">確定した道の工作の残り: ${[part('登攀セット', w.rope), part('登壁セット', w.wall)].filter(Boolean).join('・')}。1セットで50m。</p>`;
  }

  /** 地図で地点を選んでいる間の説明と、数・運ぶ物の入力 */
  function pickBox(): string {
    const p = picking!;
    const item =
      p === 'carry'
        ? `<label>運ぶ物 <select data-item="1">${ITEMS.map((k) => `<option value="${k}" ${k === carryItem ? 'selected' : ''}>${ITEM[k].name}</option>`).join('')}</select></label> `
        : '';
    const num = NEEDS_COUNT.includes(p) ? `<label>数 <input type="number" min="1" max="99" value="${count}" data-count="1" inputmode="numeric"></label>` : '';
    const from = p === 'carry2' && carryFrom ? `<span class="k">積む地点: ${esc(pname(carryFrom))}・${ITEM[carryItem].name} ${count}個。</span>` : '';
    return `<div class="pick"><p class="k">${from}${PICK_HELP[p]}</p>${p === 'work' ? workLeftText() : ''}${item || num ? `<p>${item}${num}</p>` : ''}<button type="button" class="small quiet" data-o="cancel">やめる</button></div>`;
  }

  // ---------- 見つけた道と確定(S52) ----------
  function roadBox(): string {
    if (!s.roads.length) return '';
    const rows = s.roads
      .map(
        (r) => `<li class="${r.confirmed ? '' : 'k'}"><b>${esc(pname(r.from))} → ${esc(pname(r.to))}</b>
        ${r.confirmed ? `<span class="tag">確定</span>${workTag(r.links)}` : `<button type="button" class="small" data-cf="${r.id}">確定</button>`}<br><span class="k">${esc(roadText(s, r))}</span></li>`,
      )
      .join('');
    return `<h3 id="roads">見つけた道</h3><ul class="roads">${rows}</ul>`;
  }

  /** テントの数(S77・S246): 「設置 N/最大 M」。張れる上限は最初から見える(手本の地点の窓)。BC は張ってある数だけ */
  function tentText(id: string): string {
    const now = s.tents[id] ?? 0;
    const icons = '⛺'.repeat(Math.min(now, 6)) + (now > 6 ? `×${now}` : '');
    return id === s.bc ? `テント ${icons} ${now}張` : `テント ${icons} 設置${now}/最大${tentCap(s, id)}`;
  }

  // ---------- 地点の窓(S207・S42) ----------
  function pointBox(): string {
    if (!pt) return '';
    const p = pointOf(m, pt);
    const gauge = (name: string, v: number) =>
      `<span class="gauge" title="${name} ${v}%"><span class="k">${term('安全度', name)}</span><span class="bar safe"><i style="width:${v}%"></i></span><span class="num">${v}%</span></span>`;
    const ways = m.links
      .filter((l) => (l.a === pt || l.b === pt) && s.known.includes(linkId(l)))
      .map((l) => {
        const low = pointOf(m, l.a).alt < pointOf(m, l.b).alt ? l.a : l.b;
        const high = low === l.a ? l.b : l.a;
        // 壁は、上りに要る登壁を出す(下りは誰でも通れる)
        const up = wallNeed(s, low, high);
        return up.need ? `${term(up.ter)}(上りに登壁${up.need})` : term(linkTerrain(m, l, pt!));
      })
      .join('・');
    return `<div class="pt"><b>${esc(p.name ?? `${p.alt}m 地点`)}</b> <span class="k">${p.alt}m・${term(p.t)}${p.good ? `・${term('キャンプ適地')}` : ''}</span>
      <span class="k">風速 ${windAt(s, pt)}m/s 気温 ${tempAt(s, pt)}℃</span>
      <span class="k">${tentText(pt)}</span>
      ${s.camps.includes(pt) ? campLine(pt) : `${gauge('雪崩の安全度', p.av)}${gauge('落石の安全度', p.rock)}`}
      ${ways ? `<span class="k">分かっている道: ${ways}</span>` : ''}
      <button type="button" class="small quiet" data-ptclose="1">閉じる</button></div>`;
  }

  /** キャンプの窓(S230): テント・収容人数・雪崩と落石の安全度・食料(食数)・総荷重量と、五角形 */
  function campLine(id: string): string {
    const c = campStats(s, id);
    const rows: [string, string][] = [
      ['テント', `${c.tents}張`],
      ['収容', `${c.beds}人`],
      [term('安全度', '雪崩安全'), `${c.av}%`],
      [term('安全度', '落石安全'), `${c.rock}%`],
      ['食料', `${c.meals}食`],
      [term('総荷重量'), `${c.kg}kg`],
    ];
    return `<div class="abil">${campPentagon(c)}<dl class="ab">${rows.map(([name, v]) => `<div><dt>${name}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
  }

  /** 天気(S100・S102。天気図の中身は手本で分かっていないので、天気・雲・風・気圧の向きだけ出す。仮) */
  function weatherText(): string {
    const w = weatherNow(s);
    const prev = s.weather[day(s.min) - 2];
    const trend = !prev ? '' : w.pressure > prev.pressure + 0.05 ? '気圧↑' : w.pressure < prev.pressure - 0.05 ? '気圧↓' : '気圧→';
    const icon = { 快晴: '☀', 晴: '🌤', 曇り: '☁'.repeat(Math.max(1, w.cloud)), 風: '🌬', 雪: '🌨', 大雪: '❄❄', 吹雪: '🌨🌬' }[w.kind];
    return `${icon} ${w.kind} ${trend}`;
  }

  // ---------- 結果(S165〜S170・S239・P8) ----------
  /** 成長の足跡(S241): 隊員ごとに能力の前→後・高所経験値・ランク(上がると↑) */
  function growthTable(): string {
    const g = s.ended!.growth;
    if (!g.length) return '<p>なし</p>';
    const head = `<tr><th>隊員</th><th>ランク</th>${STATS.map((k) => `<th class="num">${STAT_NAME[k]}</th>`).join('')}<th class="num">高所経験</th></tr>`;
    const rows = g
      .map((x) => {
        const up = RANKS.indexOf(x.rankAfter) > RANKS.indexOf(x.rankBefore);
        const cell = (a: number, b: number) => `<td class="num">${b}${b > a ? `<small class="up">+${b - a}</small>` : ''}</td>`;
        return `<tr><td>${esc(member(s, x.id).name)}</td><td>${x.rankAfter}${up ? '<small class="up">↑</small>' : ''}</td>${STATS.map((k) => cell(x.before[k], x.after[k])).join('')}${cell(x.expBefore, x.expAfter)}</tr>`;
      })
      .join('');
    return `<div class="scroll"><table class="grow">${head}${rows}</table></div>`;
  }
  function resultView(): string {
    const e = s.ended!;
    const days = new Map<number, string[]>();
    for (const j of s.journal) days.set(j.day, [...(days.get(j.day) ?? []), j.text]);
    const journal = [...days].map(([d, xs]) => `<li><b>${d}日目</b> ${xs.map(esc).join('/')}</li>`).join('');
    const sums = s.summits.length
      ? s.summits.map((x) => `<li>${clockAt(x.min)} ${x.members.map((id) => esc(member(s, id).name)).join('・')}</li>`).join('')
      : '<li class="k">登頂できなかった</li>';
    const sm = summaryOf(s);
    // S240 まとめ(手本 img116・img121〜123 の項目)
    const summary = `<table class="sum">
      <tr><th>山</th><td>${esc(s.mountain.name)}(${pointOf(s.mountain, s.mountain.summit).alt}m)・${s.month}月</td></tr>
      <tr><th>期間</th><td>${day(e.min)}日</td></tr>
      <tr><th>BC</th><td>${esc(sm.bcName)}(${sm.bcAlt}m)</td></tr>
      <tr><th>登攀の高低差</th><td>${sm.climbM}m</td></tr>
      <tr><th>ルートの総距離</th><td>${sm.routeM}m</td></tr>
      <tr><th>最高到達高度</th><td>${sm.highest}m</td></tr>
      <tr><th>結果</th><td>${sm.success ? '<b>登頂成功</b>' : '<span class="warn">登頂できず</span>'}</td></tr>
      <tr><th>登頂隊員 ${sm.summiters.length}名</th><td>${sm.summiters.map(esc).join('・') || 'なし'}</td></tr>
      <tr><th>参加隊員 ${sm.members.length}名</th><td>${sm.members.map(esc).join('・')}</td></tr></table>`;
    return `<div class="result"><h2>作戦終了</h2>
      ${summary}
      <h3>登頂</h3><ul>${sums}</ul>
      <h3>成長の足跡</h3>${growthTable()}
      <h3>隊を離れた隊員</h3>${leftMembers(s).length ? `<ul>${leftMembers(s).map((x) => `<li>${esc(x.name)} ${x.left === 'out' ? '<span class="warn">重傷で隊を去った(二度と参加できない)</span>' : '重い障害で麓の病院へ'}</li>`).join('')}</ul>` : '<p>なし</p>'}
      <h3>山に残した${term('ゴミ')}</h3>${e.garbageKg ? `<p class="warn">${e.garbageKg}kg(${e.garbage.map(esc).join('・')})</p><p class="warn">ゴミを残したので、来年の協賛金が減ります。</p>` : '<p>0kg</p>'}
      <h3>${term('余剰物資')}</h3><p>${e.surplusKg}kg <span class="k">(BC と隊の手元に残った物資。評価に入る)</span></p>
      ${extra ? extra() : ''}
      <h3>作戦日誌</h3><ol class="journal">${journal}</ol>
      ${onNext ? '<div class="row"><button type="button" class="primary" data-next="1">次の年へ</button></div>' : ''}</div>`;
  }

  // ---------- 連絡(S23・S25・S26・S33・S34・S49・S74) ----------
  function askBox(a: Ask, i: number): string {
    const t = a.team ? team(s, a.team) : undefined;
    const text =
      a.kind === 'morning'
        ? `朝になりました。${a.text ?? ''}`
        : a.kind === 'dusk'
          ? `${t ? teamName(s, t) : ''}「撤退したい」`
          : a.kind === 'late'
            ? `${t ? teamName(s, t) : ''}「今日はもう遅いので…」`
            : a.kind === 'dark'
              ? `${t ? teamName(s, t) : ''}「暗くて、これ以上動くのは危ない。ここでビバークしようと思う」`
              : a.kind === 'omen' || (a.kind === 'event' && !t)
                ? `${a.text ?? ''}`
              : a.kind === 'hungry' || a.kind === 'campdone'
                ? `${t ? teamName(s, t) : ''}「${a.text ?? ''}」`
              : a.kind === 'scout'
                ? `${t ? teamName(s, t) : ''}(探査)「${a.text ?? ''}」${a.road ? ' ※確定は「見つけた道」から' : ''}`
                : `${t ? teamName(s, t) : ''}「${a.text ?? ''}」`;
    return `<div class="ask"><p><b>無線</b> ${esc(text)}</p><div class="row">${answersFor(a.kind, a)
      .map((x) => `<button type="button" data-ans="${i}" data-a="${x}">${ANSWER_TEXT[x]}</button>`)
      .join('')}</div></div>`;
  }

  /** 出す教えがあれば1つ選ぶ。動いていた時計は止め、読み終えたら(連絡が無ければ)自動で再開する */
  function pickTip(): void {
    if (tip || !tutor?.on() || s.ended || !s.teams.length) return;
    tip = nextTip(s, tutor.seen());
    showTip = !!tip;
    if (tip && running) {
      autoResume = true;
      stop();
    }
  }
  function render(): void {
    if (dragging) return;
    pickTip();
    if (s.ended) {
      top.innerHTML = `<span class="clock">${clock(s)}</span><span class="k">作戦終了</span> <button type="button" data-copylog="1" class="quiet">記録コピー</button><span class="k">${esc(copied)}</span>`;
      app.innerHTML = `${logShown ? `<textarea readonly rows="8" class="logdump">${esc(logShown)}</textarea>` : ''}${resultView()}`;
      return;
    }
    // 全員が病院へ送られて隊が1つも無い: 命令を出す隊の窓が無いので、撤収だけを出す
    if (!s.teams.length) {
      stop();
      top.innerHTML = `<span class="clock">${clock(s)}</span> <button type="button" data-copylog="1" class="quiet">記録コピー</button><span class="k">${esc(copied)}</span>`;
      app.innerHTML = `${logShown ? `<textarea readonly rows="8" class="logdump">${esc(logShown)}</textarea>` : ''}<div class="ask"><p><b>動ける隊員がいなくなりました</b> 全員が麓の病院へ送られました。作戦を終えます。山に残したテント・物資はゴミになり、来年の協賛金が減ります。</p><div class="row"><button type="button" data-wdok="1">撤収する</button></div></div><p class="msg warn" role="status">${esc(msg)}</p><ol class="log">${s.log.slice(-60).reverse().map((l) => `<li><time>${clockAt(l.min)}</time>${esc(l.text)}</li>`).join('')}</ol>`;
      return;
    }
    const t = team(s, sel) ?? s.teams[0]!;
    sel = t.id;
    top.innerHTML = `<span class="clock">${clock(s)}</span><span class="wx">${weatherText()}</span><span class="k">${isDark(s) ? '夜' : '昼'}・BC の風 ${windAt(s, s.bc)}m/s ${tempAt(s, s.bc)}℃</span>
      <button type="button" data-run="1" class="${running ? 'on' : ''}" ${s.asks.length || tip ? 'disabled' : ''}>${running ? '■ 止める' : '▶ 進める'}</button>
      <button type="button" data-speed="1" class="quiet" title="時間の進む速さ">${speed === 'fast' ? '速い' : '普通'}</button>
      <button type="button" data-copylog="1" class="quiet" title="記録をコピー(試遊の調べ用)">記録コピー</button><span class="k">${esc(copied)}</span>`;
    const tabs = s.teams.map((u) => `<button type="button" data-tm="${u.id}" class="${u.id === sel ? 'on' : 'quiet'}">${teamName(s, u)}</button>`).join('');
    const logs = s.log
      .slice(-60)
      .reverse()
      .map((l) => `<li><time>${clockAt(l.min)}</time>${esc(l.text)}</li>`)
      .join('');
    const wd = confirmWithdraw
      ? `<div class="ask"><p><b>撤収</b> BC を撤去して作戦を終えます。山に残したテント・物資はゴミになり、来年の協賛金が減ります。よいですか。</p><div class="row"><button type="button" data-wdok="1">撤収する</button><button type="button" class="quiet" data-wdno="1">やめる</button></div></div>`
      : '';
    // 無線は地図を隠さない場所に出す: PC は右の列の上、スマホは地図の上
    const wide = window.innerWidth > 860;
    const okOnly = s.asks.filter(isOkOnly).length;
    const lesson = tip ? tipBox(tip) : '';
    const radio = lesson + (s.asks.length
      ? `<div class="asks">${okOnly > 1 ? `<button type="button" class="okall" data-okall="1">知らせ${okOnly}件をまとめて了解</button>` : ''}${s.asks.map(askBox).join('')}</div>`
      : '');
    const views = (Object.keys(VIEWS) as View[]).map((v) => `<button type="button" data-view="${v}" class="${view === v ? 'on' : ''}">${VIEWS[v]}</button>`).join('');
    app.innerHTML = `${logShown ? `<textarea readonly rows="8" class="logdump">${esc(logShown)}</textarea>` : ''}${wd}${wide ? '' : radio}<div class="op"><div><div class="mapbox">${mapSvg()}<div class="mapctl">${views}${view === 'zoom' && pan ? '<button type="button" data-view="zoom">隊に戻る</button>' : ''}</div>${notes()}</div>
      <p class="legend k"><span class="lg dash"></span>見つけた道 <span class="lg conf"></span>${term('確定', '確定した道')} <span class="lg work"></span>${term('工作', '工作済み')} <span>▲ キャンプ</span></p><ol class="log">${logs}</ol></div>
      <div class="side">${wide ? radio : ''}<div class="tabs">${tabs}</div><p class="msg warn" role="status">${esc(msg)}</p>${pointBox()}${teamBox(t)}${roadBox()}</div></div>`;
    if (showTip) {
      showTip = false;
      const r = app.querySelector('.lesson')?.getBoundingClientRect();
      if (r && (r.top < 0 || r.bottom > window.innerHeight)) window.scrollBy(0, r.top - 12);
    }
  }
  /** 時計を止めずに流した知らせ: 地図の端に、2時間前までの新しい3件(d-model-spec §5 #36) */
  function notes(): string {
    const xs = s.log.filter((l) => l.note && s.min - l.min <= 120).slice(-3);
    return xs.length ? `<ul class="notes">${xs.map((l) => `<li><time>${clockAt(l.min)}</time> ${esc(l.text)}</li>`).join('')}</ul>` : '';
  }
  function clockAt(min: number): string {
    const keep = s.min;
    s.min = min;
    const c = clock(s);
    s.min = keep;
    return c.replace(/^\d+月/, '');
  }

  /** 遠征の記録(試遊の調べ用。手本には無い)を文にする */
  function logText(): string {
    const when = (min: number) => `${day(min)}日目 ${Math.floor(tod(min) / 60)}:${String(tod(min) % 60).padStart(2, '0')}`;
    const lines = [...s.log, ...uiLog].sort((a, b) => a.min - b.min).map((x) => `${when(x.min)} ${x.text}`);
    const teams = s.teams.map(
      (t) => `${teamName(s, t)} ${t.members.length}人 ${where(t)} ${doing(t)} 荷 ${STOCK_KEYS.filter((k) => t.goods[k]).map((k) => `${STOCK_NAME(k)}${t.goods[k]}`).join(' ') || 'なし'}`,
    );
    return [`${m.name} 遠征の記録(シード ${s.seed}・${s.month}月・${pname(s.bc)})`, '--- 記録 ---', ...lines, '--- いまの隊 ---', ...teams].join('\n');
  }
  async function copyLog(): Promise<void> {
    const text = logText();
    try {
      await navigator.clipboard.writeText(text);
      copied = `${text.split('\n').length}行をコピーした`;
      logShown = '';
    } catch {
      copied = 'コピーできないので、下の欄から選んでコピー';
      logShown = text;
    }
    render();
  }

  function stop(): void {
    running = false;
    clearTimeout(timer);
  }
  /** 次の10分までの待ち時間 */
  function delay(): number {
    const h = tod(s.min) / 60;
    const night = h >= 18 || h < 5;
    const active = s.teams.some((u) => u.order && !u.bivouac && !u.shelter && !u.lost);
    return STEP_MS[speed] / (night && !active ? NIGHT_X : 1);
  }
  function step(): void {
    if (reading()) {
      timer = window.setTimeout(step, 300);
      return;
    }
    const n = runUntilStop(s, 1);
    if (!n || s.asks.length) {
      // 作業の報告でない無線だけで止まったときは、返事のあと自動で再開する(U 2026-12-23)
      autoResume = s.asks.length > 0 && s.asks.every((a) => NOTICE.includes(a.kind));
      stop();
    }
    render();
    if (running) timer = window.setTimeout(step, delay());
  }

  const isOkOnly = (a: Ask) => answersFor(a.kind, a).join() === 'ok';
  function act(r: { ok: boolean; why?: string }): void {
    msg = r.ok ? '' : (r.why ?? '');
    if (!r.ok) uiLog.push({ min: s.min, text: `できなかった: ${msg}` });
  }
  /** 返事の後、知らせだけで止まっていた時計を動かす */
  function resume(): void {
    if (!autoResume || tip || s.asks.length || s.ended) return;
    autoResume = false;
    running = true;
    timer = window.setTimeout(step, delay());
  }
  /** 地図を押した場所にいちばん近い地点(24px 以内) */
  function nearestPoint(e: MouseEvent): string | null {
    const svg = (e.target as Element).closest<SVGSVGElement>('svg.map');
    const to = svg?.getScreenCTM();
    if (!svg || !to) return null;
    const at = new DOMPoint(e.clientX, e.clientY).matrixTransform(to.inverse());
    const u = Number(svg.style.getPropertyValue('--u'));
    let best: string | null = null;
    let dist = 24 * u;
    for (const id of shownPoints()) {
      const [x, y] = xy(id);
      const d = Math.hypot(at.x - x, at.y - y);
      if (d < dist) [best, dist] = [id, d];
    }
    return best;
  }

  // 「隊を拡大」の地図は、つかんで動かせる(U 2026-12-24)
  app.onpointerdown = (e) => {
    const svg = (e.target as Element).closest<SVGSVGElement>('svg.map.pan');
    if (!svg || !e.isPrimary || e.button !== 0) return;
    const box = svg.viewBox.baseVal;
    const [x0, y0, w, h] = [box.x, box.y, box.width, box.height];
    const u = w / svg.getBoundingClientRect().width;
    const inMap = (v: number) => Math.max(40, Math.min(960, v));
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      const [dx, dy] = [ev.clientX - e.clientX, ev.clientY - e.clientY];
      if (!dragging && Math.hypot(dx, dy) < 6) return;
      dragging = true;
      pan = [inMap(x0 + w / 2 - dx * u), inMap(y0 + h / 2 - dy * u)];
      svg.setAttribute('viewBox', `${pan[0] - w / 2} ${pan[1] - h / 2} ${w} ${h}`);
    };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      if (!dragging) return;
      dragging = false;
      dragged = true;
      // 指を離した直後に来る click を捨ててから描き直す
      window.setTimeout(() => {
        dragged = false;
        render();
      }, 0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  app.onclick = top.onclick = (e) => {
    if (dragged) return;
    let el = (e.target as Element).closest<HTMLElement | SVGElement>('[data-menu],[data-okall],[data-run],[data-speed],[data-copylog],[data-tm],[data-o],[data-pt],[data-ans],[data-lead],[data-split],[data-to],[data-g],[data-cf],[data-ptclose],[data-form],[data-join],[data-wdok],[data-wdno],[data-oxy],[data-search],[data-next],[data-view],[data-tip]');
    // 地図の上は、印が重なっていても、押した場所にいちばん近い地点を選ぶ(隊の札を押したときは隊)
    const near = el?.dataset.tm ? null : nearestPoint(e);
    if (near) el = app.querySelector<SVGElement>(`svg.map [data-pt="${near}"]`) ?? el;
    if (!el) return;
    const d = el.dataset;
    if (d.next && s.ended && onNext) {
      app.onclick = top.onclick = app.onpointerdown = null;
      onNext();
      return;
    }
    const t = team(s, sel)!;
    msg = '';
    copied = '';
    if (d.tip) {
      if (tip) tutor?.done(tip.id);
      if (d.tip === 'off') tutor?.set(false);
      tip = null;
      pickTip();
      resume();
    } else if (d.menu) {
      menu = menu === d.menu ? null : (d.menu as Menu);
      picking = null;
      joining = searching = false;
    } else if (d.okall) {
      for (let i = s.asks.length - 1; i >= 0; i--) if (isOkOnly(s.asks[i]!)) act(answer(s, i, 'ok'));
      uiLog.push({ min: s.min, text: '返事「まとめて了解」' });
      resume();
    } else if (d.o === 'withdraw') {
      stop();
      confirmWithdraw = true;
    } else if (d.o === 'roads') jump = 'roads';
    else if (d.o === 'goods') {
      form = 'goods';
      jump = 'goods';
    } else if (d.oxy !== undefined) act(d.oxy === '1' ? useOxygen(s, t.id, 1) : stopOxygen(s, t.id));
    else if (d.wdno) confirmWithdraw = false;
    else if (d.wdok) {
      confirmWithdraw = false;
      act(withdraw(s));
    } else if (d.search) {
      searching = false;
      act(orderSearch(s, t.id, d.search));
    } else if (d.join) {
      joining = false;
      act(orderJoin(s, t.id, d.join));
    } else if (d.speed) {
      speed = speed === 'fast' ? 'normal' : 'fast';
      try {
        localStorage.setItem('d-tozan-speed', speed);
      } catch {
        // 保存できなくても遊べる
      }
    } else if (d.view) {
      view = d.view as View;
      pan = null;
    }
    else if (d.copylog) void copyLog();
    else if (d.run) {
      autoResume = false;
      if (running) stop();
      else if (!s.asks.length && !tip) {
        running = true;
        timer = window.setTimeout(step, delay());
      }
    } else if (d.tm) {
      sel = d.tm;
      pan = null;
      picking = null;
      joining = false;
      searching = false;
    } else if (d.pt && picking) {
      const p = picking;
      picking = null;
      if (p === 'carry') {
        carryFrom = d.pt;
        picking = 'carry2';
      } else
        act(
          p === 'move'
            ? orderMove(s, t.id, d.pt)
            : p === 'campmove'
              ? orderCampMove(s, t.id, d.pt)
            : p === 'sethome'
              ? setHome(s, t.id, d.pt)
              : p === 'scout'
                ? orderScout(s, t.id, d.pt)
                : p === 'work'
                  ? orderWork(s, t.id, d.pt)
                  : p === 'camp'
                    ? orderCamp(s, t.id, d.pt, count)
                    : p === 'tentAdd' || p === 'tentDel'
                      ? orderTent(s, t.id, d.pt, count, p === 'tentAdd')
                      : p === 'level'
                        ? orderLevel(s, t.id, d.pt, count)
                        : orderCarry(s, t.id, carryFrom!, d.pt, carryItem, count),
        );
      // テントの命令が通らないときは、どの地点のことかを出して、その地点の窓を開く
      if (msg && (p === 'camp' || p === 'tentAdd' || p === 'tentDel' || p === 'level')) {
        msg = `${pname(d.pt)}: ${msg}`;
        pt = d.pt;
      }
    } else if (d.pt) pt = pt === d.pt ? null : d.pt;
    else if (d.ptclose) pt = null;
    else if (d.cf) act(confirmRoad(s, d.cf));
    else if (d.o) {
      const want = (d.o in PICK_HELP && d.o !== 'carry2' ? d.o : null) as Pick | null;
      if (want) picking = picking === want || (want === 'carry' && picking === 'carry2') ? null : want;
      if (want || d.o === 'cancel') joining = searching = false;
      // 数の初めの値: 持っている数(テント増設・整地)、張ってある数は地点ごとなので1、運搬は1
      if (picking === 'camp') count = Math.max(1, t.goods.tent);
      // 増設・整地は、いるキャンプに置いてある分も使える。増設は張れる残りまで
      else if (picking === 'tentAdd') count = Math.max(1, Math.min(usable(s, t, t.at, 'tent'), s.camps.includes(t.at) ? tentCap(s, t.at) - (s.tents[t.at] ?? 0) : Infinity));
      else if (picking === 'level') count = Math.max(1, usable(s, t, t.at, 'level'));
      else if (picking) count = 1;
      else if (d.o === 'cancel') picking = null;
      else if (d.o === 'join') {
        joining = !joining;
        searching = false;
      } else if (d.o === 'search') {
        searching = !searching;
        joining = false;
      }
      else if (d.o === 'attack') act(orderAttack(s, t.id));
      else if (d.o === 'home') act(orderHome(s, t.id));
      else if (d.o === 'bc') act(orderBC(s, t.id));
      else if (d.o === 'stop') act(orderStop(s, t.id));
    } else if (d.ans !== undefined && d.a) {
      const a = s.asks[Number(d.ans)];
      if (a) uiLog.push({ min: s.min, text: `返事「${ANSWER_TEXT[d.a as keyof typeof ANSWER_TEXT]}」` });
      act(answer(s, Number(d.ans), d.a as Parameters<typeof answer>[2]));
      // 「別の地点を探査させる」: その隊で、探査を始める地点を地図で選ぶ(S221)
      if (d.a === 'other' && a?.team) {
        sel = a.team;
        picking = 'scout';
      }
      resume();
    } else if (d.lead) {
      act(setLeader(s, t.id, d.lead));
      uiLog.push({ min: s.min, text: `編成: リーダーを${member(s, d.lead).name}に` });
    } else if (d.split) {
      const r = newTeam(s, t.id, [d.split]);
      act(r);
      if (r.ok) uiLog.push({ min: s.min, text: `編成: ${member(s, d.split).name}を新しい隊に` });
    } else if (d.to && d.mb) {
      act(moveMember(s, d.mb, d.to));
      uiLog.push({ min: s.min, text: `編成: ${member(s, d.mb).name}を${teamName(s, team(s, d.to)!)}へ` });
    }
    else if (d.form) form = d.form as typeof form;
    else if (d.g && d.n) {
      // 入れた数だけ動かす。持っている数・置いてある数より多ければ、あるだけ
      const k = d.g as keyof Stock;
      const sign = Number(d.n);
      const have = sign > 0 ? (s.stock[t.at]?.[k] ?? 0) : t.goods[k];
      // 「全部積む」は、運べる重さまで
      const ab = teamAbility(s, t);
      const fits = Math.floor(Math.max(0, ab.cap - ab.load) / (k === 'meal' ? 1 : ITEM[k].kg));
      const n = d.all ? (sign > 0 ? Math.min(have, fits) : have) : Math.min(have, Math.max(1, gcount[k] ?? 1));
      if (n < 1) {
        msg = 'これ以上は重くて積めない';
        render();
        return;
      }
      const r = moveGoods(s, t.id, 'here', k, sign * n);
      act(r);
      if (r.ok) uiLog.push({ min: s.min, text: `${teamName(s, t)}: ${STOCK_NAME(k)}を${n}個${sign > 0 ? '積んだ' : '置いた'}` });
    }
    render();
    if (jump) document.getElementById(jump)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    jump = '';
  };

  // 数と運ぶ物の入力(描き直すと消えないよう、値だけ覚える)
  app.onchange = app.oninput = (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement;
    if (el.dataset.count) count = Math.max(1, Math.floor(Number(el.value)) || 1);
    if (el.dataset.item) carryItem = el.value as Item;
    if (el.dataset.gc) gcount[el.dataset.gc as keyof Stock] = Math.max(1, Math.floor(Number(el.value)) || 1);
  };

  // 自動確認(スクリーンショットのスクリプト)から状態を見られるようにする
  (window as unknown as { __tozan?: { s: RunState; render: () => void } }).__tozan = { s, render };
  render();
}

