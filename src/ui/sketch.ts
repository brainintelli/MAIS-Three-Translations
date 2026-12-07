// 灰模绘图层：一张 2D 画布，每帧清空重画。只有线、框、点和字，不做质感。
// 坐标一律是 1920×1080 的参考像素。和别处一样，画面只取决于传进来的时间。
import type { Lang } from './ui.ts';

export const INK = { white: '#E6EDF5', gray: '#8493A6', dim: '#3A4654', line: '#232D3A', panel: '#0B1017', void: '#05070B', cyan: '#46D9FF', amber: '#FFB454' };
const SANS = "'Inter', 'Noto Sans SC', sans-serif", MONO = "'IBM Plex Mono', 'Inter', monospace";

export interface Style { stroke?: string; fill?: string; lw?: number; a?: number; dash?: number[]; r?: number }
export interface TextStyle { size?: number; weight?: 400 | 500; mono?: boolean; align?: CanvasTextAlign; fill?: string; a?: number; base?: CanvasTextBaseline }
export type Pt = [number, number];

export class Sketch {
  readonly canvas: HTMLCanvasElement;
  private c: CanvasRenderingContext2D;
  /** 整体透明度：镜头淡入淡出时乘到之后画的每一笔上 */
  ga = 1;
  /** 画面文字的语言。both / none：中英都画；en、zh：单语版，只画一种 */
  lang: Lang = 'both';
  /** 这一版是不是中英两种文字都上屏 */
  get dual(): boolean { return this.lang !== 'en' && this.lang !== 'zh'; }
  /** 一对 [中文, 英文] 里，单语版用的那一条（双语版返回中文） */
  one(pair: readonly string[]): string {
    if (this.lang !== 'en') return pair[0];
    if (!pair[1]) throw new Error('no English text for: ' + pair[0]);
    return pair[1];
  }
  /** 写在同一行里的一对：双语版中英并排，单语版只留一种 */
  join(pair: readonly string[], sep = '\u3000'): string { return this.dual ? pair[0] + sep + pair[1] : this.one(pair); }
  constructor(root: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 1920; this.canvas.height = 1080; this.canvas.className = 'sk';
    root.prepend(this.canvas);
    this.c = this.canvas.getContext('2d')!;
  }
  clear(): void { this.c.setTransform(1, 0, 0, 1, 0, 0); this.c.globalAlpha = 1; this.c.clearRect(0, 0, 1920, 1080); }
  hide(): void { this.canvas.style.visibility = 'hidden'; }
  show(): void { this.canvas.style.visibility = 'visible'; }

  /** 之后画的东西整体平移、缩放、旋转（弧度），到 pop() 为止。用来画成组的小图形（比如一张牌） */
  push(x: number, y: number, scale = 1, rot = 0): void { const c = this.c; c.save(); c.translate(x, y); if (rot) c.rotate(rot); if (scale !== 1) c.scale(scale, scale); }
  pop(): void { this.c.restore(); }

  private paint(s: Style): void {
    const c = this.c, a = Math.min(1, s.a ?? 1) * this.ga;
    if (a <= 0.003) return;
    c.globalAlpha = a;
    if (s.fill) { c.fillStyle = s.fill; c.fill(); }
    if (s.stroke) { c.strokeStyle = s.stroke; c.lineWidth = s.lw ?? 1.5; c.setLineDash(s.dash ?? []); c.stroke(); }
    c.globalAlpha = 1;
  }
  rect(x: number, y: number, w: number, h: number, s: Style): void {
    const c = this.c; c.beginPath();
    if (s.r) c.roundRect(x, y, w, h, s.r); else c.rect(x, y, w, h);
    this.paint(s);
  }
  line(x1: number, y1: number, x2: number, y2: number, s: Style): void { const c = this.c; c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); this.paint({ stroke: INK.white, ...s, fill: undefined }); }
  poly(pts: Pt[], s: Style, close = true): void {
    const c = this.c; c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
    if (close) c.closePath();
    this.paint(s);
  }
  circle(x: number, y: number, r: number, s: Style): void { const c = this.c; c.beginPath(); c.arc(x, y, Math.max(0, r), 0, Math.PI * 2); this.paint(s); }
  ellipse(x: number, y: number, rx: number, ry: number, s: Style): void { const c = this.c; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); this.paint(s); }
  /** 带箭头的线；prog 是画出的比例（0–1），用来做“画出来”的过程 */
  arrow(x1: number, y1: number, x2: number, y2: number, s: Style & { prog?: number; head?: number }): void {
    const p = Math.min(1, Math.max(0, s.prog ?? 1));
    if (p <= 0) return;
    const ex = x1 + (x2 - x1) * p, ey = y1 + (y2 - y1) * p;
    this.line(x1, y1, ex, ey, s);
    if (p < 0.98) return;
    const ang = Math.atan2(y2 - y1, x2 - x1), h = s.head ?? 12;
    this.poly([[ex, ey], [ex - h * Math.cos(ang - 0.42), ey - h * Math.sin(ang - 0.42)], [ex - h * Math.cos(ang + 0.42), ey - h * Math.sin(ang + 0.42)]], { fill: s.stroke ?? INK.white, a: s.a });
  }
  text(str: string, x: number, y: number, s: TextStyle = {}): void {
    const size = s.size ?? 22, a = Math.min(1, s.a ?? 1) * this.ga;
    if (size < 20) throw new Error('灰模里的字也不小于 20 px');
    if (a <= 0.003) return;
    const c = this.c;
    c.font = `${s.weight ?? 400} ${size}px ${s.mono ? MONO : SANS}`;
    c.textAlign = s.align ?? 'left'; c.textBaseline = s.base ?? 'alphabetic';
    c.fillStyle = s.fill ?? INK.white; c.globalAlpha = a;
    c.fillText(str, x, y);
    c.globalAlpha = 1;
  }
  /** 中英两行的标注：中文在上，英文在下略小。单语版只画一行，用上面那一行的字号 */
  label(pair: readonly string[], x: number, y: number, s: TextStyle = {}): void {
    const size = s.size ?? 24;
    if (!this.dual) { this.text(this.one(pair), x, y, { ...s, size, weight: 500 }); return; }
    this.text(pair[0], x, y, { ...s, size, weight: 500 });
    if (pair[1]) this.text(pair[1], x, y + Math.round(size * 0.82) + 8, { ...s, size: Math.max(20, Math.round(size * 0.82)), weight: 400, fill: s.fill ?? 'rgba(230,237,245,0.8)' });
  }
  /** 一段文字画出来有多宽（参考像素） */
  width(str: string, s: TextStyle = {}): number {
    this.c.font = `${s.weight ?? 400} ${s.size ?? 22}px ${s.mono ? MONO : SANS}`;
    return this.c.measureText(str).width;
  }
  /** 把另一张画布（预先画好的电极栅格）贴上来，可只贴上面一部分行 */
  image(img: CanvasImageSource, x: number, y: number, w: number, h: number, a: number, clipH = h): void {
    a = Math.min(1, a) * this.ga;
    if (a <= 0.003) return;
    const c = this.c; c.save(); c.beginPath(); c.rect(x, y, w, clipH); c.clip();
    c.globalAlpha = a; c.drawImage(img, x, y, w, h); c.restore(); c.globalAlpha = 1;
  }
}
