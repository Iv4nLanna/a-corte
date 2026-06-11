export type Ease = (t: number) => number;

export const easeOutCubic: Ease = (t) => 1 - Math.pow(1 - t, 3);
export const easeInOutSine: Ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

interface Tween {
  obj: Record<string, number>;
  from: Record<string, number>;
  to: Record<string, number>;
  dur: number;
  t: number;
  ease: Ease;
  onDone?: () => void;
}

/** Minimal tween pool driven by the Pixi ticker. */
export class Tweens {
  private active: Tween[] = [];

  go(
    obj: object,
    to: Record<string, number>,
    dur: number,
    ease: Ease = easeOutCubic,
    onDone?: () => void,
  ) {
    const o = obj as Record<string, number>;
    const from: Record<string, number> = {};
    for (const k of Object.keys(to)) from[k] = o[k];
    this.active.push({ obj: o, from, to, dur, t: 0, ease, onDone });
  }

  update(dtMs: number) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const tw = this.active[i];
      tw.t += dtMs;
      const k = Math.min(1, tw.t / tw.dur);
      const e = tw.ease(k);
      for (const key of Object.keys(tw.to)) {
        tw.obj[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * e;
      }
      if (k >= 1) {
        this.active.splice(i, 1);
        tw.onDone?.();
      }
    }
  }
}
