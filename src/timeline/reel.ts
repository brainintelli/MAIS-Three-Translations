// 样片：从全片里截几段接起来（M1b 定妆样片用）。样片时刻 → 全片时刻，画面仍然只由时间决定。
import type { Film } from './types.ts';

export function createReel(film: Film, keys: string[][], withEnd: boolean): Film {
  const fps = film.fps;
  const shot = (k: string) => { const s = film.shots.find((x) => x.key === k); if (!s) throw new Error('no shot ' + k); return s; };
  // 每一段：[全片起点, 帧数]。起点对齐到全片的帧，样片里的每一帧都是全片里真有的那一帧
  const segs: { t0: number; n: number; at: number }[] = [];
  let at = 0;
  const add = (a: number, b: number) => {
    const t0 = Math.ceil(a * fps - 1e-6) / fps, n = Math.floor((b - t0) * fps + 1e-6);
    segs.push({ t0, n, at }); at += n;
  };
  keys.forEach((group, i) => add(i === 0 && group[0] === film.shots[0].key ? 0 : shot(group[0]).t0, shot(group[group.length - 1]).t1));
  if (withEnd) add(film.endCard, film.duration);
  const total = at;
  const map = (T: number): number => {
    // 帧号先归整：389.9999999 这样的浮点误差算第 390 帧，不落到上一段的末尾去
    const g = T * fps, r = Math.round(g), f = Math.min(total - 1e-6, Math.max(0, Math.abs(g - r) < 1e-6 ? r : g));
    let s = segs[0];
    for (const q of segs) if (f >= q.at) s = q;
    return s.t0 + (f - s.at) / fps;
  };
  const back = (t: number): number | null => {
    for (const s of segs) if (t >= s.t0 - 1e-9 && t < s.t0 + s.n / fps) return (s.at + Math.round((t - s.t0) * fps)) / fps;
    return null;
  };
  const pick = <X extends { t: number }>(xs: X[]) => xs.flatMap((x) => { const t = back(x.t); return t === null ? [] : [{ ...x, t }]; });
  return {
    fps, duration: total / fps, shots: film.shots, endCard: film.endCard,
    stills: pick(film.stills),
    // 抽查每一段的头一帧，加上落在样片里的原有抽查点
    marks: [...new Set([...segs.map((s) => s.at / fps), ...pick(film.marks.map((t) => ({ t }))).map((x) => x.t)])].sort((a, b) => a - b),
    world: (T, e) => film.world(map(T), e),
    draw: (T, e) => film.draw(map(T), e),
  };
}
