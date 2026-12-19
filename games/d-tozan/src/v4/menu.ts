// 最初の画面の項目(P1)。手本と同じ4つ。登山隊の記録・隊員の編集は第3期 3c で入れた
export const TITLE_MENU: { label: string; go: 'bc' | 'record' | 'roster' | null; later: string }[] = [
  { label: '登山計画', go: 'bc', later: '' },
  { label: '登山隊の記録', go: 'record', later: '' },
  { label: '隊員の編集', go: 'roster', later: '' },
  { label: 'システム', go: null, later: 'のちに作る' },
];
