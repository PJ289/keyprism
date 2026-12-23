import { $, el } from "../lib/dom.js";
import { COOL, type Delays, type Geometry, type LitState, type Point, WARM } from "./geometry.js";

// Todo lo que se mueve va en capas HTML propias, con `transform` y `opacity`:
// así no se repintan los desenfoques del SVG y sigue moviéndose mientras el
// cifrado ocupa el hilo principal.

const IN_OUT = "cubic-bezier(.65,0,.35,1)";
const OUT = "cubic-bezier(.16,1,.3,1)";
/** Con más pulsos a la vez no se distinguen y la gráfica lo nota. */
const MAX_PULSES = 24;

type Beam = "white" | 0 | 1;
interface Segment {
  a: Point;
  len: number;
  rot: number;
}
interface PulseOptions {
  j?: number;
  delay?: number;
  dur?: number;
  big?: boolean;
}

export type Effects = ReturnType<typeof createEffects>;

export const motionOn = (): boolean => document.documentElement.dataset.motion !== "off";

export function createEffects() {
  const host = $("#stage");
  const hover = matchMedia("(hover:hover) and (pointer:fine)");
  let g: Geometry | null = null;
  let layer: HTMLElement;
  let lamp: HTMLElement;
  let core: HTMLElement;
  let groups: HTMLElement[] = [];
  let live = 0;
  let first = true;
  const cur = { x: 0, y: 0, l: 0 };
  const to = { x: 0, y: 0, l: 0 };
  let raf = 0;
  let last = 0;

  const run = (n: Element, frames: Keyframe[], o: KeyframeAnimationOptions): Animation =>
    n.animate(frames, { fill: "backwards", easing: OUT, ...o });

  const line = (a: Point, b: Point): Segment => ({
    a,
    len: Math.hypot(b[0] - a[0], b[1] - a[1]),
    rot: Math.atan2(b[1] - a[1], b[0] - a[0]),
  });
  const segment = (g: Geometry, k: Beam, j: number): Segment =>
    k === "white" ? line([0, g.y0], g.E) : line([g.X[0], g.X[1] + g.oe(k, j)], [g.tx[k], g.ny[k] + (j - 2) * g.gap]);
  const color = (k: Beam, j: number): string =>
    k === "white" ? "var(--ph-white)" : `color-mix(in oklab,${(k ? COOL : WARM)[j]} 60%,var(--ph-to))`;

  function ray(s: Segment, c: string): HTMLElement {
    const n = el("i", { class: "fx-ray" });
    n.style.color = c;
    n.style.transform = `translate(${s.a[0]}px,${s.a[1]}px) rotate(${s.rot}rad)`;
    return n;
  }

  /** Destellos que recorren un haz mientras está encendido. */
  function stream(g: Geometry, k: Beam): HTMLElement {
    const box = el("div", { class: "fx-g" });
    (k === "white" ? [2, 2, 2] : [0, 2, 4]).forEach((j, i) => {
      const s = segment(g, k, j);
      const w = ray(s, color(k, j));
      const b = el("b");
      const t = Math.max(3.2, s.len / 75);
      b.style.setProperty("--len", s.len - 30 + "px");
      b.style.animationDuration = t + "s";
      b.style.animationDelay = -(i / 3 + (k === 1 ? 0.17 : 0)) * t + "s";
      w.append(b);
      box.append(w);
    });
    return box;
  }

  /** Un pulso suelto. `dir` 1 se aleja del origen del haz y -1 vuelve a él. */
  function pulse(k: Beam, dir: 1 | -1, { j = 2, delay = 0, dur = 480, big = false }: PulseOptions = {}): void {
    if (!g || !motionOn() || live > MAX_PULSES) return;
    const s = segment(g, k, j);
    const w = ray(s, color(k, j));
    const b = el("b", { class: big ? "orb big" : "orb" });
    w.append(b);
    layer.append(w);
    live++;
    const near = "translateX(0px) scale(.6)";
    const far = `translateX(${s.len}px) scale(1)`;
    const end = (): void => {
      if (!w.isConnected) return;
      w.remove();
      live--;
    };
    run(
      b,
      [
        { transform: dir > 0 ? near : far, opacity: 0 },
        { opacity: 1, offset: 0.18 },
        { opacity: 1, offset: 0.8 },
        { transform: dir > 0 ? far : near, opacity: 0 },
      ],
      { duration: dur, delay, easing: IN_OUT }
    ).finished.then(end, end);
  }

  function flash(delay = 0, power = 1): void {
    if (!g || !motionOn()) return;
    const n = el("i", { class: "fx-burst" });
    n.style.transform = `translate(${g.px}px,${g.py}px)`;
    const b = el("b");
    b.style.width = b.style.height = g.s * 1.7 + "px";
    b.style.margin = -g.s * 0.85 + "px";
    n.append(b);
    layer.append(n);
    const end = (): void => n.remove();
    run(b, [{ transform: "scale(.45)", opacity: 0 }, { opacity: 0.62 * power, offset: 0.25 }, { transform: "scale(1.15)", opacity: 0 }], {
      duration: 820,
      delay,
    }).finished.then(end, end);
    setTimeout(() => kick(0.7 * power), delay);
  }

  /** El prisma gira un poco y vuelve a su sitio. */
  function kick(v: number): void {
    if (!g || !motionOn()) return;
    cur.x += v;
    loop();
  }

  function frame(t: number): void {
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    raf = 0;
    if (!g) return;
    const k = 1 - Math.exp(-dt * 5.5);
    let moving = false;
    for (const a of ["x", "y", "l"] as const) {
      cur[a] += (to[a] - cur[a]) * k;
      if (Math.abs(to[a] - cur[a]) > 0.002) moving = true;
      else cur[a] = to[a];
    }
    g.turn(cur.x, cur.y);
    lamp.style.opacity = String(cur.l);
    lamp.style.transform = `translate(${((cur.x + 1) * g.W) / 2}px,${((cur.y + 1) * g.H) / 2}px)`;
    if (moving && motionOn()) loop();
  }
  function loop(): void {
    if (raf) return;
    raf = requestAnimationFrame((t) => {
      if (!last || t - last > 200) last = t - 16;
      frame(t);
    });
  }

  // Pasado un rato sin tocar nada el ambiente se apaga: en marcha ocupa la gráfica.
  let dim: ReturnType<typeof setTimeout> | undefined;
  let stop: ReturnType<typeof setTimeout> | undefined;
  const wake = (): void => {
    host.classList.remove("idle", "rest");
    clearTimeout(dim);
    clearTimeout(stop);
    dim = setTimeout(() => host.classList.add("idle"), 20_000);
    stop = setTimeout(() => host.classList.add("rest"), 20_600);
  };
  for (const e of ["pointerdown", "pointermove", "keydown"]) document.addEventListener(e, wake, { passive: true });

  host.addEventListener("pointermove", (e) => {
    if (!motionOn() || !hover.matches) return;
    const r = host.getBoundingClientRect();
    to.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    to.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    to.l = 1;
    loop();
  });
  host.addEventListener("pointerleave", () => {
    to.x = to.y = to.l = 0;
    loop();
  });
  new IntersectionObserver((es) => host.classList.toggle("still", !es[es.length - 1]!.isIntersecting)).observe(host);

  return {
    kick,

    mount(geo: Geometry): { lamp: HTMLElement; rays: HTMLElement; glint: HTMLElement; core: HTMLElement } {
      g = geo;
      live = 0;
      layer = el("div", { class: "fx" });
      lamp = el("i", { class: "fx-lamp" });
      groups = [stream(geo, 0), stream(geo, 1), stream(geo, "white")];
      layer.append(...groups);
      const shine = el("b");
      shine.style.cssText = `left:${geo.px - geo.s * 0.9}px;top:${geo.py - geo.s * 0.7}px;width:${geo.s * 0.34}px;height:${geo.s * 1.2}px;--go:${geo.s * 1.5}px`;
      const glint = el("i", { class: "fx-glint" }, shine);
      glint.style.clipPath = `polygon(${geo.tri.map((p) => p[0] + "px " + p[1] + "px").join(",")})`;
      core = el("i", { class: "fx-core" });
      core.style.cssText = `left:${geo.px - geo.s * 0.3}px;top:${geo.py - geo.s * 0.36}px;width:${geo.s * 0.6}px;height:${geo.s * 0.6}px`;
      // Sin animaciones no hay quien lo enderece: se dibuja ya recto.
      if (!motionOn()) cur.x = cur.y = cur.l = to.x = to.y = to.l = 0;
      else if (first) cur.x = -2.2;
      first = false;
      loop();
      return { lamp, rays: layer, glint, core };
    },

    /** Mira qué ha cambiado y lanza lo que toca, con los mismos retardos que los haces. */
    react(prev: LitState | null, next: LitState, at: Delays): void {
      wake();
      groups.forEach((n, i) => {
        const lit = i < 2 ? (i ? next.words : next.sheet) >= 1 : next.white >= 0.99;
        n.classList.toggle("back", next.flow === "in");
        n.style.transitionDelay = lit ? at.settle + "ms" : "0ms";
        n.style.opacity = lit ? "1" : "0";
      });
      core.classList.toggle("on", next.busy);
      if (!g || !prev || !motionOn()) return;
      const rose = (k: "white" | "sheet" | "words"): boolean => next[k] >= 1 && !(prev[k] >= 1);
      const out = next.flow === "out";
      if (at.white || at.beam) {
        if (out) pulse("white", 1, { big: true, dur: 520 });
        for (const i of [0, 1] as const) {
          for (let j = 0; j < 5; j++) pulse(i, out ? 1 : -1, { j, delay: (out ? at.beam : 0) + j * 22, dur: out ? 620 : 440 });
        }
        flash(out ? at.beam - 90 : at.white - 90);
        if (!out) pulse("white", -1, { big: true, delay: at.white, dur: 560 });
      } else if (!out) {
        if (rose("sheet")) pulse(0, -1, { big: true, dur: 620 });
        if (rose("words")) pulse(1, -1, { big: true, dur: 620 });
      }
      const fresh = next.lit.flatMap((v, i) => (v && !prev.lit[i] ? [i] : []));
      fresh.forEach((i, n) =>
        run(g!.dots[i]!, [{ transform: "none", opacity: 0.18 }, { transform: "scale(1.35)", opacity: 1, offset: 0.25 }, { transform: "none", opacity: 0.95 }], {
          duration: 420,
          delay: fresh.length > 3 ? at.beam + n * 32 : 0,
        })
      );
      if (fresh.length && fresh.length < 3 && !rose("words")) pulse(1, out ? 1 : -1, { j: fresh[0]! % 5, dur: 460 });
    },

    gem(c: Element, dx: number, dy: number): void {
      if (motionOn()) run(c, [{ transform: `translate(${-dx}px,${-dy}px)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 560 });
    },

    /** El QR se dibuja en la hoja de arriba abajo, como al imprimirlo. */
    print(n: Element): void {
      if (motionOn()) run(n, [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0% 0)" }], { duration: 900, easing: IN_OUT });
    },

    /** Un secreto cruza el prisma camino de la hoja. */
    send(): void {
      pulse("white", 1, { big: true, dur: 460 });
      pulse(0, 1, { big: true, delay: 420, dur: 460 });
      flash(330, 0.6);
    },

    /** Las palabras no abren: el haz parpadea y el prisma rebota. */
    fail(beam: Element): void {
      if (!motionOn()) return;
      pulse(0, -1, { big: true, dur: 380 });
      pulse(1, -1, { big: true, dur: 380 });
      run(beam, [1, 0.12, 0.85, 0.1, 0.5, 0.12, 1].map((opacity) => ({ opacity })), { duration: 760, delay: 330, easing: "linear", fill: "none" });
      setTimeout(() => kick(-0.5), 380);
    },
  };
}
