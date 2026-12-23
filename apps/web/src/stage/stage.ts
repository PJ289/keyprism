import { $, sv } from "../lib/dom.js";
import { type Effects, createEffects } from "./fx.js";
import { COOL, type Delays, type Geometry, type LitState, type Point, type StageState, WARM } from "./geometry.js";

const host = $("#stage");
/** En la versión ligera no se crea nada de lo que se mueve. */
const fx: Effects | null = "lite" in document.documentElement.dataset ? null : createEffects();

type BeamNode = SVGSVGElement;
type LabelPair = [SVGTextElement, SVGTextElement];

interface Drawing {
  beams: [BeamNode, BeamNode];
  white: BeamNode;
  whiteGlow: SVGPathElement;
  whiteCore: SVGPathElement;
  whiteGhost: SVGPathElement;
  inner: SVGPathElement;
  edge: SVGGElement;
  gems: SVGGElement;
  sheetIn: SVGGElement;
  sheetBox: { x: number; y: number; s: number; sh: number; sy: number };
  sheetLabel: LabelPair;
  wordsLabel: LabelPair;
  srcLabel: LabelPair;
  geo: Geometry;
}

const EMPTY: StageState = { white: 0, sheet: 0, words: 0, gems: 0, dots: null, flow: "out", labels: {}, qr: null, busy: false };

let d: Drawing | null = null;
let state: StageState = EMPTY;
let W = 0;
let H = 0;
let lastQr: string | null = null;
/** Cuánto hay encendido de cada haz: al volver a dibujar se parte de aquí. */
const lengths = new WeakMap<BeamNode, number>();

const styled = <T extends SVGElement>(n: T, css: Partial<CSSStyleDeclaration>): T => {
  Object.assign(n.style, css);
  return n;
};
const text = (x: number, y: number, cls: string, anchor?: string): SVGTextElement =>
  sv("text", { x, y, class: cls, "text-anchor": anchor });

function build(): void {
  W = host.clientWidth;
  H = host.clientHeight;
  if (!W || !H) return;
  host.textContent = "";
  host.classList.add("snap");
  const small = H < 230 || W < 600;
  host.classList.toggle("big", W > 560 && H > 330);

  const px = W * (small ? 0.39 : 0.41);
  const py = H * 0.5;
  const s = Math.min(H * (small ? 0.62 : 0.38), W * (small ? 0.33 : 0.27), 240);
  const top: Point = [px, py - s * 0.58];
  const bl: Point = [px - s * 0.5, py + s * 0.29];
  const br: Point = [px + s * 0.5, py + s * 0.29];
  const E: Point = [px - s * 0.29, py - s * 0.07];
  const X: Point = [px + s * 0.29, py - s * 0.07];
  const nx = small ? Math.min(W * 0.7, W - 116) : W * 0.78;
  const ny: [number, number] = [H * (small ? 0.26 : 0.23), H * (small ? 0.74 : 0.77)];
  const k = small ? Math.min(1.15, H / 170) : Math.min(1.5, Math.max(1, H / 400));
  const sw = 34 * k;
  const sh = 46 * k;
  const cw = 54 * k;
  const ch = 42 * k;
  const gap = s * 0.07;
  const tx: [number, number] = [nx - sw / 2 - 6, nx - cw / 2 - 6];
  const oe = (i: number, j: number): number => (j - 2) * s * 0.012 + (i ? s * 0.035 : -s * 0.035);

  const layer = (cls: string): SVGSVGElement => {
    const v = sv("svg", { class: cls, viewBox: `0 0 ${W} ${H}` });
    host.append(v);
    return v;
  };
  const base = layer("st-base");
  const defs = sv("defs");
  base.append(defs);
  const gradient = (id: string, x1: number, x2: number, stops: [number, string, number][]): void => {
    const g = sv("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1, x2, y1: 0, y2: 0 });
    for (const [offset, c, a] of stops) g.append(styled(sv("stop", { offset }), { stopColor: c, stopOpacity: String(a) }));
    defs.append(g);
  };
  gradient("g-white", 0, E[0], [[0, "var(--white-beam)", 0], [0.3, "var(--white-beam)", 0.85], [1, "var(--white-beam)", 1]]);
  gradient("g-halo", 0, E[0], [[0, "var(--beam-halo)", 0], [0.3, "var(--beam-halo)", 0.8], [1, "var(--beam-halo)", 1]]);
  defs.append(sv("filter", { id: "f-blur", x: "-20%", y: "-60%", width: "140%", height: "220%" }, sv("feGaussianBlur", { stdDeviation: small ? 5 : 11 })));

  // Haces de colores: el fantasma, siempre a la vista, y encima el encendido.
  const beams = ([WARM, COOL] as const).map((cols, i) => {
    const wedges = (): SVGPathElement[] =>
      cols.map((c, j) => {
        const o = (j - 2) * gap;
        const y = X[1] + oe(i, j);
        const yn = ny[i as 0 | 1];
        const xn = tx[i as 0 | 1];
        return styled(
          sv("path", {
            d: `M${X[0]} ${y - s * 0.008}L${xn} ${yn + o - gap * 0.3}L${xn} ${yn + o + gap * 0.3}L${X[0]} ${y + s * 0.008}Z`,
            class: "st-strand",
          }),
          { fill: c }
        );
      });
    base.append(sv("g", { opacity: 0.14 }, ...wedges()));
    const lit = layer("st-beam");
    lit.append(sv("g", { filter: "url(#f-blur)", opacity: 0.7 }, ...wedges()), sv("g", { opacity: 0.92 }, ...wedges()));
    return lit;
  }) as [BeamNode, BeamNode];

  const y0 = Math.min(H - 8, E[1] + H * 0.17);
  const whiteGhost = styled(
    sv("path", { d: `M0 ${y0}L${E[0]} ${E[1]}`, fill: "none", "stroke-width": 1.5, "stroke-dasharray": "3 7", class: "st-fade" }),
    { stroke: "var(--border-2)" }
  );
  base.append(whiteGhost);
  const white = layer("st-beam st-white");
  const whiteGlow = sv("path", { filter: "url(#f-blur)", fill: "url(#g-halo)", opacity: 0.55 });
  const whiteCore = styled(sv("path", { fill: "url(#g-white)", "stroke-width": 1 }), { stroke: "var(--beam-line)" });
  white.append(whiteGlow, whiteCore);

  const prism = layer("st-prism");
  gradient("g-glass", bl[0], br[0], [[0, "var(--prism-fill)", 0.2], [0.55, "var(--prism-fill)", 0.04], [1, "var(--prism-fill)", 0.14]]);
  const glass = styled(sv("path", { d: `M${top}L${br}L${bl}Z`, fill: "url(#g-glass)", "stroke-width": 1.6, "stroke-linejoin": "round" }), {
    stroke: "var(--prism-edge)",
  });
  const back = styled(sv("path", { fill: "none", "stroke-width": 1, opacity: 0.45 }), { stroke: "var(--prism-edge)" });
  // La arista de atrás da el volumen: si se desplaza, el prisma parece girar.
  const turn = (x: number, y: number): void => {
    const a = px + s * (0.1 + x * 0.13);
    const b = py + s * (0.13 + y * 0.05);
    back.setAttribute("d", `M${top}L${a} ${b}L${bl}M${a} ${b}L${br}`);
    prism.style.transform = x || y ? `perspective(${s * 5}px) rotateY(${x * 9}deg) rotateX(${-y * 5}deg)` : "";
  };
  prism.style.transformOrigin = `${px}px ${py}px`;
  turn(0, 0);
  const inner = styled(sv("path", { d: `M${E}L${X[0]} ${X[1] - s * 0.05}L${X[0]} ${X[1] + s * 0.05}Z`, class: "st-strand st-fade" }), {
    fill: "var(--white-beam)",
    stroke: "var(--beam-line)",
  });
  // Los colores asoman ya en el canto por el que salen.
  const edge = sv("g", { class: "st-fade" });
  const along = (f: number): Point => [top[0] + (br[0] - top[0]) * f, top[1] + (br[1] - top[1]) * f];
  [...WARM, ...COOL].forEach((c, j) =>
    edge.append(
      styled(sv("path", { d: `M${along(0.4 + j * 0.04)}L${along(0.4 + (j + 1) * 0.04)}`, "stroke-width": small ? 3 : 4.5, fill: "none" }), { stroke: c })
    )
  );
  prism.append(glass, back, inner, edge);

  // Hoja, tarjeta y rótulos.
  const nodes = layer("st-nodes");
  const gems = sv("g");
  nodes.append(gems);
  const label = (y: number): LabelPair => {
    const x = small ? nx + cw / 2 + 10 : nx;
    const anchor = small ? "start" : "middle";
    const p: LabelPair = [text(x, y, "st-label", anchor), text(x, y + (small ? 16 : 19), "st-sub", anchor)];
    nodes.append(...p);
    return p;
  };
  const box = (x: number, y: number, width: number, height: number, rx: number): SVGRectElement =>
    styled(sv("rect", { x, y, width, height, rx, "stroke-width": 1.4 }), { fill: "var(--s2)", stroke: "var(--border-2)" });
  const sx = nx - sw / 2;
  const sy = ny[0] - sh / 2;
  nodes.append(box(sx, sy, sw, sh, 7 * k));
  const sheetIn = sv("g", { class: "st-fade" });
  nodes.append(sheetIn);
  const sheetLabel = label(small ? ny[0] - 2 : ny[0] + sh / 2 + 22);
  const wx = nx - cw / 2;
  const wy = ny[1] - ch / 2;
  nodes.append(box(wx, wy, cw, ch, 8 * k));
  const dots = Array.from({ length: 12 }, (_, n) => {
    const dot = styled(
      sv("rect", {
        x: wx + cw * 0.11 + Math.floor(n / 4) * cw * 0.28,
        y: wy + ch * 0.13 + (n % 4) * ch * 0.2,
        width: cw * 0.22,
        height: ch * 0.11,
        rx: ch * 0.055,
        class: "st-fade st-dot",
      }),
      { fill: "var(--text)" }
    );
    nodes.append(dot);
    return dot;
  });
  const wordsLabel = label(small ? ny[1] - 2 : ny[1] + ch / 2 + 22);
  const srcLabel: LabelPair = [
    text(14, small ? 20 : Math.min(H - 36, y0 + 34), "st-label"),
    text(14, small ? 37 : Math.min(H - 16, y0 + 54), "st-sub"),
  ];
  nodes.append(...srcLabel);

  d = {
    beams, white, whiteGlow, whiteCore, whiteGhost, inner, edge, gems, sheetIn, sheetLabel, wordsLabel, srcLabel,
    sheetBox: { x: sx + sw * 0.16, y: sy + sh * 0.14, s: sw * 0.68, sh, sy },
    geo: { W, H, px, py, s, E, X, y0, tx, ny, gap, oe, turn, tri: [top, br, bl], dots },
  };
  lastQr = null;
  if (fx) {
    const f = fx.mount(d.geo);
    host.prepend(f.lamp);
    host.insertBefore(f.rays, prism);
    nodes.before(f.glint, f.core);
  }
  apply(null);
  // Fuerza el primer cálculo de estilos sin transición, antes de volver a permitirlas.
  for (const n of [...beams, white, inner]) void getComputedStyle(n).clipPath;
  host.classList.remove("snap");
}

/** Descubre un haz entre `a` y `b`. Apagado, queda recogido en el extremo del que volverá a salir. */
function beam(n: BeamNode, a: number, b: number, f: number, fromLeft: boolean, ms: number, delay: number): void {
  const cut = (v: number): string =>
    fromLeft
      ? `inset(-40px ${W - a - (b - a) * v}px -40px ${a}px)`
      : `inset(-40px ${W - b}px -40px ${b - (b - a) * v}px)`;
  if (!lengths.get(n) && f) {
    n.style.transition = "none";
    n.style.clipPath = cut(0);
    void getComputedStyle(n).clipPath;
  }
  n.style.transition = "";
  n.style.transitionDuration = ms + "ms";
  n.style.transitionDelay = delay + "ms";
  n.style.clipPath = cut(f);
  lengths.set(n, f);
}

const lit = (s: StageState): LitState => ({ ...s, lit: s.dots ?? Array<boolean>(12).fill(s.words >= 1) });

function apply(before: StageState | null): void {
  if (!d) return;
  const st = lit(state);
  const prev = before && lit(before);
  const { y0, E, X, s, tx } = d.geo;
  const out = st.flow === "out";
  // Cuando se encienden a la vez los dos lados, la luz cruza el prisma en orden.
  const crossing = !!prev && st.white >= 1 && !(prev.white >= 1) && st.sheet >= 1 && st.words >= 1;
  const at: Delays = {
    beam: crossing && out && !(prev.sheet >= 1 && prev.words >= 1) ? 430 : 0,
    white: crossing && !out ? 380 : 0,
    settle: 0,
  };
  at.settle = 600 + Math.max(at.beam, at.white);

  d.beams.forEach((b, i) => {
    const f = i ? st.words : st.sheet;
    const step = Math.abs((lengths.get(b) ?? 0) - f);
    beam(b, X[0] - 4, tx[i as 0 | 1] + 4, f, out, step < 0.5 ? 420 : 800, at.beam);
  });

  const w = Math.max(3, Math.min(s * 0.13, s * (0.035 + Math.min(st.gems, 6) * 0.015)));
  const shape = `M0 ${y0 - w}L${E[0]} ${E[1] - w * 0.3}L${E[0]} ${E[1] + w * 0.3}L0 ${y0 + w}Z`;
  d.whiteCore.setAttribute("d", shape);
  d.whiteGlow.setAttribute("d", shape);
  beam(d.white, 0, E[0] + 4, st.white ? 1 : 0, out, out ? 520 : 620, at.white);
  if (st.white) d.white.style.opacity = String(st.white);
  d.whiteGhost.style.opacity = st.white >= 1 ? "0" : "1";
  d.inner.style.opacity = st.white || st.busy ? ".75" : "0";
  d.edge.style.opacity = st.white || st.sheet >= 1 || st.words >= 1 ? ".95" : ".3";
  for (const n of [d.inner, d.edge]) n.style.transitionDelay = (at.beam || at.white) + "ms";

  const count = Math.min(st.gems, 8);
  while (d.gems.childNodes.length > count) d.gems.lastChild!.remove();
  for (let i = 0; i < count; i++) {
    const t = 0.2 + i * (0.62 / Math.max(5, count));
    const x = E[0] * t;
    const y = y0 + (E[1] - y0) * t;
    let c = d.gems.children[i];
    if (!c) {
      c = styled(sv("circle", { r: Math.max(3.5, s * 0.035), "stroke-width": 2 }), { fill: "var(--bg)", stroke: "var(--text)" });
      d.gems.append(c);
      if (prev) fx?.gem(c, x + 20, ((y - y0) * (x + 20)) / x);
    }
    c.setAttribute("cx", String(x));
    c.setAttribute("cy", String(y));
  }

  d.geo.dots.forEach((q, i) => (q.style.opacity = st.lit[i] ? ".95" : ".18"));

  if (lastQr !== st.qr || !d.sheetIn.firstChild) {
    const g = d.sheetBox;
    const bar = (y: number, width: number, height: number): SVGRectElement =>
      styled(sv("rect", { x: g.x, y, width, height, rx: 1 }), { fill: "var(--text-2)" });
    lastQr = st.qr;
    d.sheetIn.replaceChildren(
      ...(st.qr
        ? [
            sv("image", { x: g.x, y: g.y, width: g.s, height: g.s, href: "data:image/svg+xml," + encodeURIComponent(st.qr) }),
            ...[0, 1].map((i) => bar(g.y + g.s + g.sh * 0.09 + i * g.sh * 0.1, g.s * (i ? 0.6 : 1), g.sh * 0.045)),
          ]
        : [0, 1, 2, 3, 4].map((i) => bar(g.sy + g.sh * 0.2 + i * g.sh * 0.14, g.s * (i % 2 ? 0.7 : 1), g.sh * 0.05)))
    );
    if (st.qr && prev) fx?.print(d.sheetIn);
  }
  d.sheetIn.style.opacity = st.sheet ? "1" : ".3";

  const put = (pair: LabelPair, v?: [string, string]): void => pair.forEach((n, i) => (n.textContent = v?.[i] ?? ""));
  put(d.sheetLabel, st.labels.sheet);
  put(d.wordsLabel, st.labels.words);
  put(d.srcLabel, st.labels.src);
  fx?.react(prev, st, at);
}

const fits = (): boolean => !!d && host.clientWidth === W && host.clientHeight === H;
new ResizeObserver(() => {
  if (!fits()) build();
}).observe(host);

function move(next: StageState): void {
  // Se redibuja aún con el estado anterior: así el cambio se ve también al variar el tamaño.
  if (!fits()) build();
  const prev = state;
  state = next;
  apply(prev);
}

export const Stage = {
  set: (next: Partial<StageState>): void => move({ ...EMPTY, ...next }),
  patch: (next: Partial<StageState>): void => move({ ...state, ...next, labels: { ...state.labels, ...next.labels } }),
  send: (): void => fx?.send(),
  fail: (): void => {
    if (d) fx?.fail(d.beams[1]);
  },
  kick: (v: number): void => fx?.kick(v),
  rebuild(): void {
    W = 0;
    build();
  },
  /** Hay animaciones y están puestas. */
  moving: (): boolean => !!fx && document.documentElement.dataset.motion !== "off",
  /** Esta versión puede tenerlas. */
  canMove: !!fx,
};
