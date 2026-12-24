/**
 * D 登山(作り直し版)を、ボットで計画から撤収まで遊ばせて異常がないことを確かめる(CLAUDE.md §9)。
 * 難しさの測定は scripts/balance-tozan.ts(npm run balance:tozan)
 */
import { describe, expect, it } from 'vitest';
import m1 from '../../../../games/d-tozan/data/mountain1.json';
import m2 from '../../../../games/d-tozan/data/mountain2.json';
import type { TMountain } from '../../src/tozan/map';
import { playTozan } from './tozan-bot';

const SEEDS = [1, 2, 3, 4, 5];
describe('登山の自動プレイボット', () => {
  for (const m of [m1, m2] as unknown as TMountain[])
    for (const b of m.bcs)
      for (const [route, r] of b.routes.entries())
        it(`${m.name} ${r.name}: 例外・時計が止まる・物資や人数の合計のずれがない`, () => {
          const problems: string[] = [];
          for (const month of [6, 10, 1]) for (const style of ['careful', 'reckless'] as const) for (const seed of SEEDS) {
            const { row, failures } = playTozan({ mountain: m, bc: b.id, route, month, style, seed });
            for (const f of failures) problems.push(`${month}月 ${style} seed ${seed}: ${f}`);
            if (row.end === 'stuck') problems.push(`${month}月 ${style} seed ${seed}: ${row.days}日たっても終われない`);
          }
          expect(problems).toEqual([]);
        });
  it('全員が病院へ送られて隊が無くなっても、撤収して終われる', () => {
    const { row, failures } = playTozan({ mountain: m1 as unknown as TMountain, bc: 'BCS', route: 0, month: 7, style: 'careful', seed: 1 });
    expect(failures).toEqual([]);
    expect(row.end).not.toBe('stuck');
  });
  it('同じシードなら同じ結果になる', () => {
    const go = () => playTozan({ mountain: m1 as unknown as TMountain, bc: 'BCS', route: 0, month: 10, style: 'careful', seed: 3 }).row;
    expect(go()).toEqual(go());
  });
});
