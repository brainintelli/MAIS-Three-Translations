// 故事网页的播放控件：章节时间条、播放 / 暂停、语言切换。只在本机播放时出现，导出的画面里没有。
// 它是网页的外壳，不是片子的画面：片子画面里的一切仍然只由时间决定。
// 这里也不读时钟：“现在是第几秒”由 main.ts 每帧传进来（控件闲置几秒后淡出，靠的是这个数）。
import { STR } from './strings.ts';
import type { Lang } from './ui.ts';

/** 一章：t = 时间条上这一段的起点（镜头的起点）；seek = 跳到这一章时落在哪一秒（这一章第一条字幕完全显出的那一帧，由 animatic.ts 算；不落在黑场上，也不落在半透明的字幕上），不给就是 t */
export interface Chapter { t: number; title: readonly string[]; seek?: number }
export interface PlayerOpts {
  duration: number;
  /** 各章的起点（秒）和标题；空表 = 不分章，时间条只有一段 */
  chapters: Chapter[];
  lang: Lang;
  seek(t: number): void;
  toggle(): void;
  setLang(l: Lang): void;
  /** 开关声音；不给就没有这个按钮（样片没有配好的整条声轨） */
  setSound?(on: boolean): void;
}

const P = STR.player;
const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const ICON_PLAY = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor"/></svg>';
const HOLD = 2.6, FADE = 0.4; // 播放时，指针不动这么久以后控件淡出
/** 常驻暂停键：其余控件淡出时，播放 / 暂停键留这么亮（方案里写的“常驻暂停键”） */
const PLAY_FLOOR = 0.5;
/** 淡到这么暗以下，淡掉的控件不再接指针：点上去只让控件重新出现，不会误跳、误切 */
const IDLE = 0.05;

export class Player {
  private root = document.createElement('div');
  private corner = document.createElement('div');
  private playBtn = document.createElement('button');
  private time = document.createElement('div');
  private track = document.createElement('div');
  private chap = document.createElement('div');
  private langBtns: [Lang, HTMLButtonElement][] = [];
  private soundBtn = document.createElement('button'); private soundOn = false;
  private fills: HTMLElement[] = [];
  private segs: { t0: number; t1: number; seek: number; title: readonly string[] | null; el: HTMLElement }[] = [];
  private o: PlayerOpts;
  private lang: Lang;
  // 上一帧写进界面的值：没变就不碰 DOM
  private shown = { playing: null as boolean | null, sec: -1, cur: -1, chap: '', hover: -1, alpha: -1 };
  private poked = true; private over = false; private dragging = false; private lastActive = 0;
  /** 指针停在时间条上的哪一秒（不在时间条上 = null）：右端的章节位改说这一处 */
  private hoverT: number | null = null;
  /** 焦点是不是“不靠指针”来的：按 Tab 移过来、从网页外面按 Tab 进来、读屏软件或脚本移过来，都算；用指针点到的（手指点的也一样）不算。
   *  在焦点到达的那一刻定下（那一刻的 :focus-visible），之后按键不改它，只有焦点再移动、或者按下指针时才重新定。
   *  只有这样来的焦点才画焦点框、才接空格和 Enter。不在按键时再问 :focus-visible：Chrome 在指针点过按钮以后
   *  只要按了任何键，就给它补上 :focus-visible，空格就会被那个按钮拿走，不再是播放 / 暂停 */
  private kbd = false;
  /** 切走标签页、窗口再回来时，浏览器把焦点还给原来那个按钮，这时 Chrome 也给点过的按钮报 :focus-visible。
   *  away：窗口失焦以后网页里还没有按过键、按过指针；last：上一次拿到焦点的控件 */
  private away = false; private last: Element | null = null;
  private byKey(on: boolean): void { if (this.kbd !== on) { this.kbd = on; this.root.classList.toggle('kbd', on); } }
  /** 焦点在不靠指针移到的控件上：空格、Enter 归那个按钮（main.ts 的按键处理让开） */
  keyFocus(): boolean { const f = document.activeElement; return this.kbd && !!f && f !== this.root && this.root.contains(f); }
  /** 这一下按下时控件是淡掉的（.idle），并且没按在常驻的播放键上：随后来的 click 只让控件重新出现，不落到按钮上。
   *  触屏上要靠它：按下时按钮不接指针，按下落在外框上；可松手以后 Chrome 重新找 click 落在哪，那时控件已经回来了 */
  private wake = false;

  constructor(stage: HTMLElement, o: PlayerOpts) {
    this.o = o; this.lang = o.lang;
    this.root.id = 'player';
    // —— 右上角：声音开关、语言 ——
    const corner = this.corner; corner.className = 'pl-corner';
    const langs = document.createElement('div'); langs.className = 'pl-lang'; langs.setAttribute('role', 'group'); langs.setAttribute('aria-label', P.langAria.join(' / '));
    const names: Record<string, string> = { zh: P.langNameZh.join(' / '), en: P.langNameEn, both: P.langNameBoth.join(' / ') };
    for (const l of ['zh', 'en', 'both'] as Lang[]) {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-label', names[l]);
      if (l === 'zh') { b.lang = 'zh-CN'; b.textContent = P.langZh; }
      if (l === 'en') { b.lang = 'en'; b.textContent = P.langEn; }
      b.addEventListener('click', () => o.setLang(l)); // 焦点留在按钮上（用键盘的人不丢位置）；焦点框只在焦点不是指针点来的时候画（见 kbd）
      this.langBtns.push([l, b]); langs.append(b);
    }
    // 声音：默认关，点一下打开
    if (o.setSound) {
      this.soundBtn.type = 'button'; this.soundBtn.className = 'pl-sound';
      this.soundBtn.addEventListener('click', () => { this.setSound(!this.soundOn); o.setSound!(this.soundOn); });
      corner.append(this.soundBtn);
    }
    corner.append(langs);
    // —— 底部：播放 / 暂停、时间、章节时间条、当前章节 ——
    const bar = document.createElement('div'); bar.className = 'pl-bar';
    this.playBtn.type = 'button'; this.playBtn.className = 'pl-play';
    this.playBtn.addEventListener('click', () => o.toggle());
    this.time.className = 'pl-time'; this.track.className = 'pl-track'; this.chap.className = 'pl-chap';
    const list: Chapter[] = o.chapters.length ? o.chapters : [{ t: 0, title: [] }];
    list.forEach((c, i) => {
      const t0 = i === 0 ? 0 : c.t, t1 = i + 1 < list.length ? list[i + 1].t : o.duration;
      const el = document.createElement('div'); el.className = 'pl-seg'; el.style.flex = `${(t1 - t0).toFixed(3)} 1 0`;
      const fill = document.createElement('i'); el.append(fill);
      this.fills.push(fill); this.segs.push({ t0, t1, seek: Math.min(t1, c.seek ?? t0), title: o.chapters.length ? c.title : null, el }); this.track.append(el);
    });
    bar.append(this.playBtn, this.time, this.track, this.chap);
    this.root.append(corner, bar);
    stage.append(this.root);

    // 时间条：按下就跳，按住可拖。位置按每一段在屏幕上的实际位置换算（段与段之间有缝）
    const at = (clientX: number): number => {
      for (const s of this.segs) { const r = s.el.getBoundingClientRect(); if (clientX <= r.right) return s.t0 + (s.t1 - s.t0) * Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width))); }
      return o.duration;
    };
    this.track.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      this.dragging = true; this.track.setPointerCapture(e.pointerId);
      // 按在某一章开头、它的第一条字幕还没完全显出的那一小段里（段首几个像素）：落到 seek，和按数字键跳章一样，不停在黑场或半透明的字幕上
      const t = at(e.clientX), s = this.segs[this.indexAt(t)];
      o.seek(t >= s.t0 && t < s.seek ? s.seek : t); e.preventDefault();
    });
    this.track.addEventListener('pointermove', (e) => { const t = at(e.clientX); if (this.dragging) o.seek(t); this.hoverT = t; });
    const release = (): void => { this.dragging = false; };
    this.track.addEventListener('pointerup', release); this.track.addEventListener('pointercancel', release);
    this.track.addEventListener('pointerleave', () => { this.hoverT = null; });
    // 点在控件上不算“点画面”（点画面是播放 / 暂停，main.ts 听的是画面上的 click）
    this.root.addEventListener('click', (e) => e.stopPropagation());
    // 控件淡掉时的第一下：只让控件重新出现。按下时记住淡没淡（在按钮之前先听到），随后的 click 在到达按钮之前挡下
    this.root.addEventListener('pointerdown', (e) => { this.wake = this.root.classList.contains('idle') && !this.playBtn.contains(e.target as Node); }, true);
    this.root.addEventListener('click', (e) => { if (this.wake) { this.wake = false; e.stopPropagation(); e.preventDefault(); } }, true);
    // 焦点来的那一刻定下它是不是键盘焦点（见 kbd）
    // 窗口回来时焦点还给同一个按钮：它原来怎么来的就还算怎么来的，不按那一刻的 :focus-visible 重定
    this.root.addEventListener('focusin', (e) => {
      const t = e.target as Element;
      if (!(this.away && t === this.last)) this.byKey(t.matches(':focus-visible'));
      this.away = false; this.last = t;
    });
    addEventListener('blur', (e) => { if (e.target === window) this.away = true; });
    for (const el of [corner, bar]) { el.addEventListener('pointerenter', () => { this.over = true; }); el.addEventListener('pointerleave', () => { this.over = false; }); }
    addEventListener('pointermove', () => { this.poked = true; });
    addEventListener('pointerdown', () => { this.poked = true; this.wake = false; this.away = false; this.byKey(false); }, true);
    addEventListener('keydown', () => { this.poked = true; this.wake = false; this.away = false; }, true);
    this.setLang(o.lang);
  }

  /** 按当前界面语言取一对文字：英文版只要英文，中文版只要中文，双语版两种并排 */
  private pick(p: readonly string[], sep = '　'): string { return this.lang === 'en' ? p[1] : this.lang === 'zh' ? p[0] : `${p[0]}${sep}${p[1]}`; }
  /** 章节位的内容：章号、章名；给了 t 就在后面加上这一处的时刻（指针停在时间条上时） */
  private chapHTML(i: number, t?: number): string {
    const title = this.segs[i].title;
    if (!title) return '';
    return `<b>${i + 1}</b>${this.pick(title)}${t === undefined ? '' : `<span>${clock(t)}</span>`}`;
  }
  private indexAt(t: number): number { let k = 0; this.segs.forEach((s, i) => { if (t >= s.t0) k = i; }); return k; }

  private labelSound(): void {
    this.soundBtn.textContent = this.pick(this.soundOn ? P.soundOn : P.soundOff);
    this.soundBtn.setAttribute('aria-label', this.pick(P.sound, ' / '));
    this.soundBtn.classList.toggle('on', this.soundOn); this.soundBtn.setAttribute('aria-pressed', String(this.soundOn));
  }
  /** 声音按钮的状态（声音没能放出来时，main.ts 用它把按钮改回“关”） */
  setSound(on: boolean): void { this.soundOn = on; this.labelSound(); }

  /** 换语言：按钮的选中状态、第三个语言按钮的字、章节名跟着变 */
  setLang(l: Lang): void {
    this.lang = l; this.labelSound();
    for (const [k, b] of this.langBtns) {
      b.classList.toggle('on', k === l); b.setAttribute('aria-pressed', String(k === l));
      if (k === 'both') b.textContent = l === 'en' ? P.langBoth[1] : P.langBoth[0];
    }
    // 章节位定宽：按这种语言下最长的“章号 + 章名 + 时刻”量好，指针停在时间条上时内容变长也不挤动时间条
    this.chap.style.width = '';
    let w = 0;
    this.segs.forEach((_, i) => { this.chap.innerHTML = this.chapHTML(i, 0); w = Math.max(w, this.chap.scrollWidth); });
    this.chap.style.width = Math.ceil(w) + 'px';
    this.shown.chap = ''; this.shown.playing = null;
  }

  /** 第几章从哪一秒放起（按数字键跳章用）：这一章第一条字幕完全显出的那一帧（和上一镜连着的章也一样） */
  chapterStart(i: number): number | null { return this.segs[i] && this.o.chapters.length ? this.segs[i].seek : null; }

  /** 每帧调用：T = 片子放到第几秒；now = 页面打开以来的秒数（main.ts 的时钟） */
  update(T: number, playing: boolean, now: number): void {
    const s = this.shown;
    if (s.playing !== playing) {
      s.playing = playing;
      this.playBtn.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
      this.playBtn.setAttribute('aria-label', this.pick(playing ? P.pause : P.play, ' / '));
    }
    const sec = Math.floor(T);
    if (s.sec !== sec) { s.sec = sec; this.time.textContent = `${clock(T)} / ${clock(this.o.duration)}`; }
    const cur = this.indexAt(T);
    this.segs.forEach((g, i) => { this.fills[i].style.width = (Math.min(1, Math.max(0, (T - g.t0) / (g.t1 - g.t0))) * 100).toFixed(2) + '%'; });
    if (s.cur !== cur) { s.cur = cur; this.segs.forEach((g, i) => g.el.classList.toggle('on', i === cur)); }
    // 右端的章节位：平时是正在放的这一章；指针停在时间条上时，改说指针下的那一章和那一秒
    const hi = this.hoverT === null ? -1 : this.indexAt(this.hoverT);
    const chap = hi < 0 ? this.chapHTML(cur) : this.chapHTML(hi, this.hoverT!);
    if (s.chap !== chap) { s.chap = chap; this.chap.innerHTML = chap; this.chap.classList.toggle('hover', hi >= 0); }
    if (s.hover !== hi) { s.hover = hi; this.segs.forEach((g, i) => g.el.classList.toggle('hover', i === hi)); }
    // 暂停时常驻；播放时指针不动几秒后淡出，一动就回来。键盘焦点停在控件里也算在用
    if (this.poked || this.over || this.dragging || this.keyFocus() || !playing) { this.lastActive = now; this.poked = false; }
    const a = Math.min(1, Math.max(0, (HOLD + FADE - (now - this.lastActive)) / FADE));
    if (a !== s.alpha && (Math.abs(a - s.alpha) > 0.004 || a === 0 || a === 1)) {
      s.alpha = a;
      for (const el of [this.corner, this.time, this.track, this.chap]) el.style.opacity = a.toFixed(3);
      this.playBtn.style.opacity = Math.max(a, PLAY_FLOOR).toFixed(3);
      this.root.classList.toggle('idle', a < IDLE);
    }
  }
}
