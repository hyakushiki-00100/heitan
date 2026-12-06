import { describe, expect, it } from 'vitest';
import {
  cqActions,
  cqAdvance,
  cqArmyEat,
  cqChain,
  cqDo,
  cqForecast,
  cqFreePorters,
  cqLedgerGap,
  cqResult,
  createConquest,
  type CqRef,
  type CqState,
} from '../src/conquest';
import { Rng } from '../src/rng';

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);

function play(seed: number, turn: (s: CqState) => void): CqState {
  const s = createConquest(seed);
  for (let g = 0; g < 100 && s.outcome === 'playing'; g++) {
    turn(s);
    expect(Math.abs(cqLedgerGap(s)), `seed ${seed} month ${s.month}`).toBeLessThan(1e-6);
    cqAdvance(s);
    expect(Math.abs(cqLedgerGap(s)), `seed ${seed} month ${s.month}`).toBeLessThan(1e-6);
  }
  return s;
}

/** 本城から陣へ、送れるだけ直送する */
function naive(s: CqState): void {
  for (let i = 0; i < 5; i++) if (!cqDo(s, 'home', 'send:front').ok) break;
}

/**
 * 考えるボット: 2国ごとに砦を築いて格上げし、先の拠点から順に、足りない所へ一つ手前の拠点から運ぶ。
 * 予告があれば護衛。陣が尽きそうなら村から集める。人足が足りなければ雇う
 */
function smart(s: CqState): void {
  for (let c = s.front - 2; c >= 1; c -= 2) if (!s.forts[c]) cqDo(s, `prov:${c}` as CqRef, `build:${c}`);
  for (const [c, f] of Object.entries(s.forts)) if (f.buildingUntil === null && f.rank < 2 && s.homeRice > 250) cqDo(s, `fort:${c}` as CqRef, `upgrade:${c}`);
  const chain = cqChain(s);
  const inbound = (ref: CqRef) => s.convoys.filter((c) => c.to === ref).reduce((a, c) => a + c.rice, 0);
  for (let i = chain.length - 2; i >= 0; i--) {
    const src = chain[i]!;
    const dst = chain[i + 1]!;
    const have = () => (dst.ref === 'front' ? s.frontRice : s.forts[dst.col]!.stock) + inbound(dst.ref);
    const target = dst.ref === 'front' ? cqArmyEat(s) * 5 : s.rules.fortCap[s.forts[dst.col]!.rank]! * 0.7;
    for (let k = 0; k < 4 && have() < target; k++) {
      const acts = cqActions(s, src.ref);
      const a = acts.find((x) => x.counter && x.id.endsWith(dst.ref) && !x.disabled) ?? acts.find((x) => x.id === `send:${dst.ref}` && !x.disabled);
      if (!a || !cqDo(s, src.ref, a.id).ok) break;
    }
  }
  if (cqForecast(s).next < cqArmyEat(s)) cqDo(s, 'front', 'forage');
  if (cqFreePorters(s) < 20 && s.homeRice > 200) cqDo(s, 'home', 'hire');
}

describe('国盗り兵站(試作)', () => {
  it('何もしなければ負ける', () => {
    for (const seed of SEEDS.slice(0, 10)) expect(play(seed, () => {}).outcome).toBe('lost');
  });
  it('でたらめに行動しても、例外・米の合計のずれがない', () => {
    for (const seed of SEEDS) {
      const rng = new Rng(seed * 13);
      play(seed, (s) => {
        const refs: CqRef[] = ['home', 'front', ...cqChain(s).map((x) => x.ref), ...Array.from({ length: s.front }, (_, i) => `prov:${i}` as CqRef)];
        for (let k = 0; k < 4; k++) {
          const ref = refs[rng.int(0, refs.length - 1)]!;
          const acts = cqActions(s, ref).filter((x) => !x.disabled);
          if (acts.length) cqDo(s, ref, acts[rng.int(0, acts.length - 1)]!.id);
        }
      });
    }
  });
  it('難しさの目安: 直送だけでは勝ちにくく、砦で中継すれば勝てる', () => {
    const nv = SEEDS.map((seed) => cqResult(play(seed, naive)));
    const sm = SEEDS.map((seed) => cqResult(play(seed, smart)));
    const win = (xs: { won: boolean }[]) => xs.filter((x) => x.won).length / xs.length;
    console.log('naive', win(nv), nv.map((x) => x.stars).join(''), ' smart', win(sm), sm.map((x) => x.stars).join(''), 'months', sm.map((x) => x.months).join(','));
    for (const [n, f] of [['naive', naive], ['smart', smart]] as const) {
      const reasons: Record<string, number> = {};
      for (const seed of SEEDS) {
        const st = play(seed, f);
        reasons[st.reason || st.outcome] = (reasons[st.reason || st.outcome] ?? 0) + 1;
      }
      console.log(n, JSON.stringify(reasons));
    }
    expect(win(sm)).toBeGreaterThan(win(nv));
    expect(win(sm)).toBeGreaterThanOrEqual(0.6);
    expect(win(nv)).toBeLessThanOrEqual(0.4);
  });
});
