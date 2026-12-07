// 界面层：字幕、标注、牌、读出、数据卡、落版。永远锐利，永不发光。
// 所有元素的状态都由外部每帧显式设置——没有 CSS 动画，画面只取决于时间。
import { STR } from './strings.ts';
import { FACTS, P90_AXIS, PAPER } from '../data/paper.ts';

const NS = 'http://www.w3.org/2000/svg';
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); e.className = cls; if (html) e.innerHTML = html; return e;
}
function s(tag: string, attrs: Record<string, string | number> = {}, text = ''): SVGElement {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (text) e.textContent = text;
  return e;
}
const show = (e: HTMLElement | SVGElement, a: number) => {
  e.style.opacity = a <= 0.003 ? '0' : a >= 0.997 ? '1' : a.toFixed(3);
  e.style.visibility = a <= 0.003 ? 'hidden' : 'visible';
};
const pos = (e: HTMLElement, x: number, y: number) => { e.style.left = x.toFixed(1) + 'px'; e.style.top = y.toFixed(1) + 'px'; };
const poly = (pts: Pt[]) => pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-12, -12], [12, 12]], 3: [[-14, -14], [0, 0], [14, 14]], 4: [[-12, -12], [12, -12], [-12, 12], [12, 12]],
};
const MAPDIR: Record<number, [number, number]> = { 4: [0, -1], 3: [-1, 0], 2: [1, 0], 1: [0, 1] };
const WHITE = '#E6EDF5', STEEL = '#8493A6', PANEL = '#0B1017';

export type Pt = [number, number];
export interface CardDraw { x: number; y: number; value: number; alpha: number; scale: number }
export type Lang = 'both' | 'zh' | 'en' | 'none';

export class UI {
  private scrim = h('div', 'scrim');
  private cap = h('div', 'cap', '<div class="zh"></div><div class="en" lang="en"></div>');
  private meta = h('div', 'meta', '<div class="zh"></div><div class="en" lang="en"></div>');
  private rate = h('div', 'rate');
  private scalebar = h('div', 'scalebar', `<span>${STR.scale}</span><i></i>`);
  private notes = {
    tissue: h('div', 'note', `<div class="zh">${STR.tissueZh}</div><div class="en" lang="en">${STR.tissueEn}</div><div class="zh sub">${STR.flashZh}</div><div class="en" lang="en">${STR.flashEn}</div>`),
    chip: h('div', 'note', `<div class="zh">${STR.chipZh}</div><div class="en" lang="en">${STR.chipEn}</div>`),
    site: h('div', 'note', `<div class="zh">${STR.siteZh}</div><div class="en" lang="en">${STR.siteEn}</div>`),
  };
  private countEl = h('div', 'count', `<div class="num">0</div><div class="zh">${STR.countZh}</div><div class="en" lang="en">${STR.countEn}</div>`);
  private zoneLabels = ['A', 'B', 'C'].map((t) => h('div', 'zonelabel', t));
  private readoutEl = h('div', 'readout', '<div class="num"></div><div class="zh"></div><div class="en" lang="en"></div>');
  private chapterEl = h('div', 'chapter', '<div class="ticks"><i></i><i></i><i></i></div><div class="zh"></div><div class="en" lang="en"></div>');
  private ov = s('svg', { class: 'ov', viewBox: '0 0 1920 1080' }) as SVGSVGElement;
  private zones: SVGElement[] = [];
  private sites: SVGElement[] = [];
  private stubs: SVGElement[] = [];
  private cards: { g: SVGElement; value: number }[] = [];
  private leaders: SVGElement[] = [];
  private bar = s('g');
  private barFill = s('rect', { fill: WHITE });
  private paper = h('div', 'paper');
  private end = h('div', 'end');
  private capKey = ''; private metaKey = '';
  /** 画面文字的语言。en / zh 是单语版：另一种文字整行不出现，留下的那一行升为主行（见 style.css 的 .lang-en / .lang-zh） */
  private lang: Lang;
  /** 写在同一行里的一对中英文：双语版并排，单语版只留一种 */
  private pick(zh: string, en: string, sep = '\u3000'): string {
    if (this.lang === 'en' && !en) throw new Error('no English text for: ' + zh);
    return this.lang === 'en' ? en : this.lang === 'zh' ? zh : zh + sep + en;
  }
  private get solo(): boolean { return this.lang === 'en' || this.lang === 'zh'; }
  private root!: HTMLElement;
  private all: Element[] = [];
  /** 撤掉这一层的全部元素（播放页切换语言时，换一个新的 UI 上来） */
  dispose(): void { for (const e of this.all) e.remove(); this.root.classList.remove('lang-en', 'lang-zh'); }

  constructor(root: HTMLElement, lang: Lang = 'both') {
    this.lang = lang;
    if (this.solo) root.classList.add('lang-' + lang);
    this.root = root;
    this.all = [this.scrim, this.ov, this.chapterEl, this.readoutEl, this.cap, this.meta, this.rate, this.scalebar, ...Object.values(this.notes), this.countEl, ...this.zoneLabels, this.paper, this.end];
    root.append(...this.all);
    for (let i = 0; i < 12; i++) { const l = s('line', { stroke: STEEL, 'stroke-width': 1 }); this.stubs.push(l); this.ov.append(l); }
    for (let i = 0; i < 3; i++) { const p = s('polygon', { fill: 'none', stroke: WHITE, 'stroke-width': 1.75, 'stroke-linejoin': 'miter' }); this.zones.push(p); this.ov.append(p); }
    for (let i = 0; i < 12; i++) { const p = s('polygon', { fill: 'none', 'stroke-linejoin': 'miter' }); this.sites.push(p); this.ov.append(p); }
    for (let i = 0; i < 5; i++) { const l = s('line', { stroke: WHITE, 'stroke-opacity': 0.7, 'stroke-width': 1.25 }); this.leaders.push(l); this.ov.append(l); }
    // 计数柱：贴在读出区框的左下角，带刻度
    this.bar.append(s('rect', { x: -14, y: -180, width: 14, height: 180, fill: PANEL, 'fill-opacity': 0.6, stroke: WHITE, 'stroke-opacity': 0.55, 'stroke-width': 1.25 }), this.barFill);
    for (let k = 1; k < 4; k++) this.bar.append(s('line', { x1: -22, x2: -14, y1: -k * 45, y2: -k * 45, stroke: WHITE, 'stroke-opacity': 0.55, 'stroke-width': 1.25 }));
    this.ov.append(this.bar);
    for (let i = 0; i < 3; i++) { const g = s('g'); this.cards.push({ g, value: 0 }); this.ov.append(g); }
    this.buildPaper();
    this.buildEnd();
    this.reset();
  }

  /** 每帧开头调用：全部隐藏，随后由时间线点亮需要的 */
  reset(): void {
    for (const e of [this.scrim, this.chapterEl, this.readoutEl, this.cap, this.meta, this.rate, this.scalebar, ...Object.values(this.notes), this.countEl, this.paper, this.end, ...this.zoneLabels]) show(e, 0);
    for (const e of [...this.zones, ...this.sites, ...this.stubs, ...this.leaders, this.bar, ...this.cards.map((c) => c.g)]) show(e, 0);
  }

  caption(zh: string, en: string, a: number, lang: Lang = 'both', maxW = 1240): void {
    if (lang === 'none') return;
    const key = zh + '|' + en + '|' + lang;
    if (key !== this.capKey) {
      (this.cap.children[0] as HTMLElement).textContent = lang === 'en' ? '' : zh;
      (this.cap.children[1] as HTMLElement).textContent = lang === 'zh' ? '' : en;
      this.capKey = key;
    }
    this.cap.style.maxWidth = maxW + 'px';
    show(this.cap, a); show(this.scrim, a);
  }
  /** 模拟角标。background=true 时改用“背景放电为示意模拟”，用在论文数据卡出现的时候 */
  sim(a: number, background = false): void {
    const key = background ? 'bg' : 'all';
    if (key !== this.metaKey) {
      (this.meta.children[0] as HTMLElement).textContent = background ? STR.simBgZh : STR.simZh;
      (this.meta.children[1] as HTMLElement).textContent = background ? STR.simBgEn : STR.simEn;
      this.metaKey = key;
    }
    show(this.meta, a);
  }
  slow(text: string, a: number): void { this.rate.innerHTML = `${this.pick(STR.slow[0], STR.slow[1], ' ')}<b>${text}</b>`; show(this.rate, a); }
  scale(px: number, a: number): void { (this.scalebar.children[1] as HTMLElement).style.width = px.toFixed(2) + 'px'; this.scalebar.style.width = px.toFixed(2) + 'px'; show(this.scalebar, a); }
  /** 右上角的读出：一个大号等宽数字加中英两行说明 */
  readout(value: string, zh: string, en: string, a: number, backed = false): void {
    this.readoutEl.classList.toggle('backed', backed);
    (this.readoutEl.children[0] as HTMLElement).textContent = value;
    (this.readoutEl.children[1] as HTMLElement).textContent = zh;
    (this.readoutEl.children[2] as HTMLElement).textContent = en;
    show(this.readoutEl, a);
  }
  /** backed：压在亮的电极栅格上时垫一块深色底，小字才读得清 */
  note(which: 'tissue' | 'chip' | 'site', x: number, y: number, a: number, backed = false): void {
    this.notes[which].classList.toggle('backed', backed);
    pos(this.notes[which], x, y); show(this.notes[which], a);
  }
  /** 章节标记：i = 0–2 点亮一枚；i = 3 三枚同时点亮（全片收尾用） */
  chapter(i: number, a: number): void {
    const all = i >= STR.chapters.length;
    [...this.chapterEl.children[0].children].forEach((c, k) => c.classList.toggle('on', all || k === i));
    (this.chapterEl.children[1] as HTMLElement).textContent = all ? STR.chapterAll[0] : STR.chapters[i][0];
    (this.chapterEl.children[2] as HTMLElement).textContent = all ? STR.chapterAll[1] : STR.chapters[i][1];
    show(this.chapterEl, a);
  }
  zone(i: number, pts: Pt[], a: number): void {
    this.zones[i].setAttribute('points', poly(pts));
    show(this.zones[i], a);
    pos(this.zoneLabels[i], pts[0][0] + 2, pts[0][1] - 8);
    show(this.zoneLabels[i], a);
  }
  /** 刺激位：一个小方框，用一小段发丝线连到它的读出区；和牌面上的小地图是同一套图形 */
  site(i: number, pts: Pt[], stub: [Pt, Pt], a: number, active: boolean): void {
    const e = this.sites[i];
    e.setAttribute('points', poly(pts));
    e.setAttribute('stroke', active ? WHITE : STEEL); e.setAttribute('stroke-width', active ? '1.75' : '1.25');
    show(e, a * (active ? 1 : 0.8));
    const l = this.stubs[i];
    l.setAttribute('x1', stub[0][0].toFixed(1)); l.setAttribute('y1', stub[0][1].toFixed(1));
    l.setAttribute('x2', stub[1][0].toFixed(1)); l.setAttribute('y2', stub[1][1].toFixed(1));
    show(l, a * 0.8);
  }
  leader(i: number, x1: number, y1: number, x2: number, y2: number, prog: number, a: number): void {
    const l = this.leaders[i];
    l.setAttribute('x1', x1.toFixed(1)); l.setAttribute('y1', y1.toFixed(1));
    l.setAttribute('x2', (x1 + (x2 - x1) * prog).toFixed(1)); l.setAttribute('y2', (y1 + (y2 - y1) * prog).toFixed(1));
    show(l, a);
  }
  card(i: number, c: CardDraw): void {
    const cd = this.cards[i];
    if (cd.value !== c.value) {
      cd.value = c.value; cd.g.replaceChildren();
      // 5:7 的牌，四角圆、内框、对角的点数字
      cd.g.append(s('rect', { x: -50, y: -70, width: 100, height: 140, rx: 8, fill: PANEL, 'fill-opacity': 0.94, stroke: WHITE, 'stroke-width': 2 }));
      cd.g.append(s('rect', { x: -43, y: -63, width: 86, height: 126, rx: 4, fill: 'none', stroke: STEEL, 'stroke-opacity': 0.5, 'stroke-width': 1 }));
      cd.g.append(s('text', { x: -36, y: -36, class: 'idx', 'text-anchor': 'middle' }, String(c.value)));
      cd.g.append(s('text', { x: 36, y: 36, class: 'idx', 'text-anchor': 'middle', transform: 'rotate(180 36 36)' }, String(c.value)));
      for (const [px, py] of PIPS[c.value]) cd.g.append(s('circle', { cx: px, cy: py - 14, r: 6.5, fill: WHITE }));
      // 小地图：一个读出区连着四个刺激位，这张牌对应的那个涂实
      const my = 38;
      cd.g.append(s('rect', { x: -6, y: my - 6, width: 12, height: 12, fill: 'none', stroke: STEEL, 'stroke-width': 1.25 }));
      for (const v of [1, 2, 3, 4]) {
        const [dx, dy] = MAPDIR[v], on = v === c.value;
        cd.g.append(s('line', { x1: dx * 6, y1: my + dy * 6, x2: dx * 11, y2: my + dy * 11, stroke: STEEL, 'stroke-width': 1 }));
        cd.g.append(s('rect', { x: dx * 15 - 4, y: my + dy * 15 - 4, width: 8, height: 8, fill: on ? WHITE : 'none', stroke: on ? WHITE : STEEL, 'stroke-width': 1.25 }));
      }
    }
    cd.g.setAttribute('transform', `translate(${c.x.toFixed(1)},${c.y.toFixed(1)}) scale(${c.scale.toFixed(4)})`);
    show(cd.g, c.alpha);
  }
  /** 计数柱：(x, yBottom) 是读出区框的左下角。满格 = max，一次放电升一格。 */
  count(x: number, yBottom: number, value: number, max: number, a: number): void {
    this.bar.setAttribute('transform', `translate(${(x - 10).toFixed(1)},${yBottom.toFixed(1)})`);
    const fh = Math.round((Math.min(value, max) / max) * 180);
    this.barFill.setAttribute('x', '-14'); this.barFill.setAttribute('y', String(-fh)); this.barFill.setAttribute('width', '14'); this.barFill.setAttribute('height', String(fh));
    show(this.bar, a);
    (this.countEl.children[0] as HTMLElement).textContent = String(value);
    pos(this.countEl, x - 44, yBottom + 2);
    show(this.countEl, a);
  }
  paperCard(a: number): void { show(this.paper, a); }
  endCard(a: number): void { show(this.end, a); }

  private buildPaper(): void {
    // 两个并排的小图，各画一组成对的数值，共用纵轴刻度（毫秒）。身份靠文字标注，不靠颜色。
    const W = 720, top = 78, bot = 252, { lo, hi, ticks } = P90_AXIS, solo = this.solo, en = this.lang === 'en';
    const num = (k: string) => Number(FACTS[k].value); // 卡上的数只从出处表读，不在这里手写
    const y = (v: number) => bot - ((v - lo) / (hi - lo)) * (bot - top);
    const svgH = solo ? 292 : 318; // 单语版横轴下面只有一行字
    const svg = s('svg', { width: W, height: svgH, viewBox: `0 0 ${W} ${svgH}` });
    svg.append(s('text', { x: 44, y: top - 22, 'text-anchor': 'end', 'font-size': 20, class: 'soft' }, STR.ms));
    for (const v of ticks) svg.append(s('text', { x: 44, y: y(v) + 7, 'text-anchor': 'end', 'font-size': 20, class: 'mono soft' }, String(v)));
    const panel = (x0: number, zh: string, enT: string, a: number, b: number) => {
      const w = 290, cx = x0 + w / 2, xa = cx - 56, xb = cx + 56;
      for (const v of ticks) svg.append(s('line', { x1: x0, x2: x0 + w, y1: y(v), y2: y(v), stroke: '#222D3A', 'stroke-width': 1 }));
      if (solo) svg.append(s('text', { x: cx, y: 40, 'text-anchor': 'middle', 'font-size': en ? 22 : 24, 'font-weight': 500 }, en ? enT : zh));
      else {
        svg.append(s('text', { x: cx, y: 24, 'text-anchor': 'middle', 'font-size': 24, 'font-weight': 500 }, zh));
        svg.append(s('text', { x: cx, y: 50, 'text-anchor': 'middle', 'font-size': 20, class: 'soft', lang: 'en' }, enT));
      }
      svg.append(s('line', { x1: xa, y1: y(a), x2: xb, y2: y(b), stroke: WHITE, 'stroke-width': 2 }));
      for (const [x, v, anchor, dx] of [[xa, a, 'end', -14], [xb, b, 'start', 14]] as [number, number, string, number][]) {
        svg.append(s('circle', { cx: x, cy: y(v), r: 6, fill: WHITE, stroke: PANEL, 'stroke-width': 2 }));
        svg.append(s('text', { x: x + dx, y: y(v) + 8, 'text-anchor': anchor, 'font-size': 26, class: 'mono' }, v.toFixed(1)));
      }
      for (const [x, zhL, enL] of [[xa, STR.beforeZh, STR.beforeEn], [xb, STR.afterZh, STR.afterEn]] as [number, string, string][]) {
        svg.append(s('text', { x, y: bot + 32, 'text-anchor': 'middle', 'font-size': 20 }, en ? enL : zhL));
        if (!solo) svg.append(s('text', { x, y: bot + 58, 'text-anchor': 'middle', 'font-size': 20, class: 'soft', lang: 'en' }, enL));
      }
    };
    panel(72, STR.rewardZh, STR.rewardEn, num('p90RewardBefore'), num('p90RewardAfter'));
    panel(412, STR.punishZh, STR.punishEn, num('p90PunishBefore'), num('p90PunishAfter'));
    this.paper.append(
      h('div', 'tag', `<span>${this.pick(STR.paperTagZh, STR.paperTagEn)}</span><span>${PAPER.citation}</span>`),
      h('div', 't-zh', en ? STR.paperTitleEn : STR.paperTitleZh), ...(solo ? [] : [Object.assign(h('div', 't-en', STR.paperTitleEn), { lang: 'en' })]), svg as unknown as HTMLElement,
      h('div', 'src', solo
        ? `<b>${this.pick(STR.paperSrcZh, STR.paperSrcEn)}</b><br>${this.pick(STR.axisZh, STR.axisEn)}<br>${this.pick(STR.paperPreZh, STR.paperPreEn)}`
        : `<b>${STR.paperSrcZh}</b><br>${STR.paperSrcEn}<br>${STR.axisZh}　${STR.axisEn}<br>${STR.paperPreZh}　${STR.paperPreEn}`));
  }

  private buildEnd(): void {
    const solo = this.solo, en = this.lang === 'en';
    const tn = (v: string) => `<span${/\d{4}/.test(v) ? ' class="tn"' : ''}>${v}</span>`;
    // 每行是 [中文名, 英文名, 内容, 内容的英文]；内容没有英文的那几行本来就不分语言
    const rows = STR.endRows.map(([zh, enK, v, v2]) => (solo
      ? `<tr><td class="k">${en ? enK : zh}</td><td class="v">${tn(en && v2 ? v2 : v)}</td></tr>`
      : `<tr><td class="k">${zh}<small lang="en">${enK}</small></td><td class="v">${tn(v)}${v2 ? `<small lang="en">${v2}</small>` : ''}</td></tr>`)).join('');
    const img = `<img src="./brand/logo-stacked-white.svg" alt="Brain Intelli">`;
    this.end.innerHTML = `
      <div class="title"><div class="zh">${STR.endTitleZh}</div><div class="en" lang="en">${STR.endTitleEn}</div><div class="sub">${this.pick(STR.chapterAll[0], STR.chapterAll[1])}</div></div>
      <table>${rows}</table>
      <div class="maker">${img}<div class="zh">${STR.endMadeZh}</div><div class="en" lang="en">${STR.endMadeEn}</div></div>`;
  }
}
