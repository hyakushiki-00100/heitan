import { describe, expect, it } from 'vitest';
import { TERRAIN } from '../../../packages/core/src/tozan/map';
import { ITEM, ITEMS, MEALS_PER_PACK, STATS, STAT_NAME, TENT_PEOPLE } from '../../../packages/core/src/tozan/plan';
import { KIT_M, RULES, ailments, leadCap } from '../../../packages/core/src/tozan/run';
import { TERMS, ailmentTerm, term } from '../src/v4/glossary';

const body = (t: string) => TERMS.find((x) => x.term === t)!.body;
describe('登山の用語集', () => {
  it('用語は重複せず、読み・説明・分類がある', () => {
    expect(new Set(TERMS.map((x) => x.term)).size).toBe(TERMS.length);
    for (const x of TERMS) {
      expect(x.reading.length, x.term).toBeGreaterThan(0);
      expect(x.body.length, x.term).toBeGreaterThan(5);
      expect(x.group.length, x.term).toBeGreaterThan(0);
      expect(['word', 'game']).toContain(x.kind);
    }
  });
  it('画面に出る地形・物資・能力・症状が全部載っている(載っていないと画面が例外で落ちる)', () => {
    for (const t of Object.keys(TERRAIN)) expect(() => term(t)).not.toThrow();
    for (const k of ITEMS) expect(() => term(k === 'level' ? '整地' : ITEM[k].name)).not.toThrow();
    for (const k of STATS) expect(() => term(k === 'stamina' ? '持久力' : STAT_NAME[k])).not.toThrow();
    const base = { out: false, faint: 1, life: 20, ams: 2, fbLv: 1, inj: 3, ill: true, stamina: 0, sleep: 0, full: 0 };
    const all = [base, { ...base, faint: 0, life: 5 }, { ...base, out: true }].flatMap((m) => ailments(m as unknown as Parameters<typeof ailments>[0]));
    expect(new Set(all.map((a) => a.name.split(/[ (]/)[0])).size).toBe(11);
    for (const a of all) expect(ailmentTerm(a.name)).toContain(`>${a.name}<`);
    expect(() => term('ない言葉')).toThrow();
  });
  it('説明に書いた数字が、本体の決まりと同じ', () => {
    expect(body('テント')).toContain(`${TENT_PEOPLE}人まで`);
    expect(body('登攀セット')).toContain(`${KIT_M}m`);
    expect(body('登壁セット')).toContain(`${KIT_M}m`);
    expect(body('食料パック')).toContain(`${MEALS_PER_PACK}食入り`);
    expect(body('食料パック')).toContain(`${ITEM.pack.kg}kg`);
    expect(body('酸素ボンベ')).toContain(`${RULES.oxyMin / 60}時間分`);
    expect(body('速度')).toContain(`${RULES.speedWarn}`);
    expect(body('探査')).toContain(`${RULES.scoutMin / 60}時間`);
    expect(leadCap(80)).toBe(8);
    expect(body('統率')).toContain('80なら8人');
  });
});
