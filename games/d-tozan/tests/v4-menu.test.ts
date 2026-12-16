import { expect, it } from 'vitest';
import { TITLE_MENU } from '../src/v4/menu';

it('P1 最初の画面は 登山計画・登山隊の記録・隊員の編集・システム。第1期は登山計画だけ使える', () => {
  expect(TITLE_MENU.map((x) => x.label)).toEqual(['登山計画', '登山隊の記録', '隊員の編集', 'システム']);
  expect(TITLE_MENU.filter((x) => x.go).map((x) => x.label)).toEqual(['登山計画']);
  for (const x of TITLE_MENU.filter((y) => !y.go)) expect(x.later.length).toBeGreaterThan(0);
});
