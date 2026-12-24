import { describe, expect, it } from 'vitest';
import { campPentagon, campShape, pentagon, shape } from '../src/v4/pentagon';

const ab = { speed: 3000, speedLoaded: 2000, wall: 50, scout: 300, dodge: 25, cap: 75, load: 0, leadCap: 5 };
describe('隊の能力の五角形', () => {
  it('速度・登壁・探査・回避・運搬の順に、決まった目盛りに対する割合になる。速度は荷を積んだときの速度', () => {
    expect(shape(ab)).toEqual([0.5, 0.5, 0.5, 0.25, 0.25]);
  });
  it('目盛りを超えたら外枠で止まり、動けない隊は速度が0', () => {
    expect(shape({ ...ab, speedLoaded: 0, scout: 605, cap: 397 })).toEqual([0, 0.5, 1, 0.25, 1]);
  });
  it('キャンプは テント・収容・雪崩・落石・食料 の順。食料の多い BC は外枠で止まる', () => {
    expect(campShape({ tents: 3, beds: 9, av: 83, rock: 100, meals: 150, kg: 84 })).toEqual([0.5, 0.5, 0.83, 1, 0.5]);
    expect(campShape({ tents: 9, beds: 27, av: 100, rock: 100, meals: 781, kg: 1329 })).toEqual([1, 1, 1, 1, 1]);
    expect(campPentagon({ tents: 3, beds: 9, av: 83, rock: 100, meals: 150, kg: 84 })).toContain('キャンプの能力の五角形: テント 50%');
  });
  it('頂点が5つあり、数でも読める', () => {
    const h = pentagon(ab);
    expect(h.match(/class="val" points="([^"]+)"/)![1]!.split(' ').length).toBe(5);
    expect(h).toContain('速度 50%、登壁 50%、探査 50%、回避 25%、運搬 25%');
  });
});
