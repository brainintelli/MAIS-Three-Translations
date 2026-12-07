// 调色板（一色一义）。hex 为屏幕上想要的颜色；lin() 给出线性光下的值供着色器使用。
export const PALETTE = {
  void: '#05070B',
  panel: '#0B1017',
  hairline: '#1C2530',
  platinum: '#7E8794',
  amber: '#FFB454', // 组织自己的放电
  cyan: '#46D9FF', // 芯片写入的一切刺激
  white: '#E6EDF5', // 计算机与界面
  steel: '#8493A6',
  mint: '#5CE6A0', // 仅界面层“对”
  violet: '#A77BFF', // 仅界面层“错”
} as const;

const s2l = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
export function lin(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [s2l(((n >> 16) & 255) / 255), s2l(((n >> 8) & 255) / 255), s2l((n & 255) / 255)];
}
