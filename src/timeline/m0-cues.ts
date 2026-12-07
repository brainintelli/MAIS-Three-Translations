// M0 片段里每条字幕的出入时刻（秒）。单独成文件，方便检查脚本读取。
// 停留时长按“完全显示”的时间算：出入时刻之差再减去淡入淡出。
export const CUE_FADE_IN = 0.45, CUE_FADE_OUT = 0.4;
export const CUES: { id: string; in: number; out: number }[] = [
  { id: 's01', in: 0.2, out: 6.1 },
  { id: 's05', in: 7.2, out: 14.05 },
  { id: 's10', in: 14.5, out: 26.05 },
];
