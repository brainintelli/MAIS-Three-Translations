// 全片时间线里各处共用的类型。
import type { Layout } from '../sim/layout.ts';
import type { ActivitySource, GlowShape } from '../sim/source.ts';
import type { Sketch } from '../ui/sketch.ts';
import type { Lang, Pt, UI } from '../ui/ui.ts';
import type { CamState, ScanDraw, StimDraw } from '../world/world.ts';
import type { Shot } from './film-schedule.ts';

export interface FilmEnv {
  sk: Sketch; ui: UI; L: Layout; lang: Lang;
  src: Record<string, ActivitySource>; // 按场景名取放电记录
  raw: Record<string, { st: Float32Array; sn: Uint16Array }>; // 同一份记录的原始放电列表（时刻、神经元）
  zoneMask: Uint8Array[];
  /** 世界坐标 → 参考像素（按这一帧主画面的相机）。灰模镜头不用 */
  project: (x: number, y: number, z: number) => Pt;
}

/** 一层放电：从哪个场景、哪个时刻取，用什么余辉包络 */
/** pulseK：沿突起跑的脉冲也按 k 放轻。默认不放轻（镜 4、镜 8 的小窗等早先通过的画面就是这样画的）；只有结尾拉起时定格那一层化出去时用 */
export interface Layer { key: string; tau: number; rate: number; shape?: GlowShape; k?: number; pulses?: boolean; pulseK?: boolean }
/** 一次三维渲染。rect 是画在画面哪一块（参考像素，左上角起算）；不给就是整幅 */
/** silent：这一遍只给眼睛看，不出声（比如慢放小窗——同一件事的声音已经由主画面按原速给出） */
/** area：声音的大小按画面上这一块算。整幅渲染、但画的东西只占画面一块时给（比如镜 12 第一块芯片）；不给就按 rect（再不给就是整幅） */
export interface Pass { cam: CamState; layers: Layer[]; stims: StimDraw[]; stimHold: number; ringMax?: number; scan?: ScanDraw; rect?: [number, number, number, number]; area?: [number, number, number, number]; silent?: boolean }
/** 一帧的三维部分。gain 是整体亮度（数据卡出现时压暗）；fade 是镜头淡入淡出（淡到背景色） */
export interface WorldPlan { passes: Pass[]; gain: number; fade: number; bloom?: number; vignette?: number }

export interface Film {
  fps: number; duration: number; stills: { id: string; t: number }[]; marks: number[];
  shots: Shot[]; endCard: number;
  /** 全片结尾那段拉起从哪一秒开始（镜 13 结束的时刻）；没有这段（定妆样片、灰模）就不给。落版从 endCard 起 */
  outro?: number;
  /** 播放页时间条上的各章：起点（秒）和标题 [中文, 英文]。样片（reel）不分章 */
  chapters?: { t: number; title: readonly string[] }[];
  /** 这一帧要不要渲染三维世界；灰模镜头返回 null */
  world(T: number, e: FilmEnv): WorldPlan | null;
  draw(T: number, e: FilmEnv): void;
  /** 各镜自己列出的声音事件（见 SoundCue），合在一起 */
  sound?(e: FilmEnv): SoundCue[];
}

/** 画面的三维部分推不出来的声音（计算机的计数、电极的扫描、原速画面里“稳定亮着”的刺激位的每一个脉冲），由镜头自己列出来。
 *  t 是影片时刻；at 是芯片平面上的位置（声像按当时那一遍渲染的机位算：pass 是 WorldPlan.passes 里的第几遍，不给就是第 0 遍，即主画面），不给就在正中；
 *  tick = 计算机或电极的小点，blip = 芯片的一次刺激（dur 秒的平直短音）。音量要不要跟着镜头淡入淡出由总谱统一处理，这里给的是满音量 */
export interface SoundCue { t: number; kind: 'tick' | 'blip'; amp: number; f?: number; dur?: number; at?: [number, number]; pass?: number }

/** 做到成片质量的镜头：三维部分和界面部分分开给 */
export interface FinalShot {
  world(u: number, sh: Shot, T: number, e: FilmEnv, A: number): WorldPlan;
  ui(u: number, sh: Shot, T: number, e: FilmEnv, A: number): void;
  sound?(sh: Shot, e: FilmEnv): SoundCue[];
}
