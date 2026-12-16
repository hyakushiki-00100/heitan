// 最初の画面の項目(P1)。手本と同じ4つ。第1期で使えるのは登山計画だけ
export const TITLE_MENU: { label: string; go: 'bc' | null; later: string }[] = [
  { label: '登山計画', go: 'bc', later: '' },
  { label: '登山隊の記録', go: null, later: '第3期で作る' },
  { label: '隊員の編集', go: null, later: '第3期で作る' },
  { label: 'システム', go: null, later: 'のちに作る' },
];
