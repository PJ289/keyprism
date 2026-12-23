import { $, el, wide } from "../lib/dom.js";
import type { SheetCapsule } from "../lib/capsules.js";
import { SHEET, howToRead } from "../lib/sheetText.js";
import { type SaveState, app, secretsLabel, sheetData } from "../state.js";
import { cardPage, cardWords } from "./card.js";

/** Líneas por bloque en los secretos largos: cada bloque cabe entero en una página. */
const BLOCK = 80;
/** Columnas de `.qrs` en style.css. */
const PER_ROW = 4;

function numbered(lines: string[], from = 0): HTMLElement {
  return el("ol", {}, lines.map((l, i) => el("li", {}, el("i", {}, from + i + 1), l)));
}

function qrBox(svg: string): HTMLElement {
  const box = el("div");
  box.innerHTML = svg;
  return box;
}

const origin = (c: SheetCapsule): HTMLElement | null =>
  c.imported ? el("p", { class: "sub" }, el("b", {}, SHEET.imported)) : null;

function single(c: SheetCapsule): HTMLElement {
  return el(
    "section",
    { class: "cap" },
    el("div", { class: "qr" }, qrBox(c.qr[0]!)),
    el(
      "div",
      {},
      el("h3", {}, c.label),
      origin(c),
      el("p", { class: "sub" }, howToRead(c)),
      numbered(c.lines)
    )
  );
}

/** Con varios QR el secreto ocupa todo el ancho y puede seguir en la página siguiente. */
function long(c: SheetCapsule): HTMLElement {
  const n = c.qr.length;
  const blocks: HTMLElement[] = [];
  for (let i = 0; i < c.lines.length; i += BLOCK) blocks.push(numbered(c.lines.slice(i, i + BLOCK), i));
  const figures = c.qr.map((s, i) => el("figure", {}, qrBox(s), el("figcaption", {}, `QR ${i + 1} de ${n}`)));
  const top = el(
    "div",
    { class: "top" },
    el("h3", {}, c.label),
    origin(c),
    el("p", { class: "sub" }, howToRead(c))
  );
  // El nombre va con su primera fila de QR: suelto al pie de una página no se sabe de quién es lo siguiente.
  return el(
    "section",
    { class: "cap long" },
    el("div", { class: "start" }, top, el("div", { class: "qrs" }, figures.slice(0, PER_ROW))),
    n > PER_ROW ? el("div", { class: "qrs" }, figures.slice(PER_ROW)) : null,
    blocks
  );
}

function buildSheet(g: SaveState, caps: SheetCapsule[]): HTMLElement {
  return el(
    "article",
    { class: "sheet" },
    el(
      "header",
      { class: "sh" },
      el("div", {}, el("h2", {}, SHEET.title), el("p", {}, SHEET.sub)),
      el("div", { class: "meta" }, el("div", {}, "Código de hoja ", el("b", {}, g.sheetCode)), el("div", {}, `Hecha el ${g.date} · ${secretsLabel(caps.length)}`))
    ),
    el(
      "div",
      { class: "finder" },
      el("div", {}, el("b", {}, SHEET.found.title), SHEET.found.text),
      el("div", {}, el("b", {}, SHEET.open.title), SHEET.open.text, el("div", { class: "where" }, SHEET.where, el("span")))
    ),
    caps.map((c) => (c.qr.length > 1 ? long(c) : single(c)))
  );
}

type Paper = "sheet" | "card";
let paper: Paper = "sheet";

/** Deja lista la copia que se imprime; sin hoja, se imprime un aviso en su lugar. */
export function mountSheet(): void {
  const g = app.save;
  const words = cardWords(g);
  const content = g.caps && (paper === "card" && words ? cardPage(words, sheetData(g, g.caps)) : buildSheet(g, g.caps));
  $("#print-root").replaceChildren(...(content ? [content] : []));
  document.body.classList.toggle("no-sheet", !g.caps);
}

/** La copia que se imprime vuelve a ser la hoja, y las 12 palabras no se quedan en la página. */
export function unmountCard(): void {
  paper = "sheet";
  mountSheet();
}

export function printPaper(what: Paper): void {
  paper = what;
  mountSheet();
  window.print();
}
// No vale `afterprint`: hay navegadores que lo lanzan con la vista previa abierta y
// vuelven a pedir el contenido. Tocar la página sí indica que el diálogo se cerró.
// Con el diálogo abierto tampoco llegan movimientos del ratón ni de la rueda, y en Android la página está oculta.
const backToSheet = (): void => void (paper = "sheet");
for (const e of ["pointerdown", "keydown", "pointermove", "wheel"]) addEventListener(e, backToSheet, { capture: true, passive: true });
document.addEventListener("visibilitychange", () => document.hidden || backToSheet());

/** Vista previa a escala; con más de una página se desplaza por dentro. */
export function sheetPreview(g: SaveState, caps: SheetCapsule[]): HTMLElement {
  const sheet = buildSheet(g, caps);
  const frame = el("div", { class: "preview" }, sheet);
  const wrap = el("div", { class: "preview-wrap", "aria-label": "Vista previa de la hoja A4", role: "img" }, frame);
  const fit = (): void => {
    const full = sheet.offsetWidth;
    if (!full) return;
    const page = (full * 297) / 210;
    const boxH = wide.matches ? wrap.clientHeight : page;
    const k = Math.min(wrap.clientWidth / full, boxH / page);
    const height = Math.max(sheet.offsetHeight, page) * k;
    const shown = Math.min(height, wide.matches ? boxH : page * k);
    frame.style.width = full * k + "px";
    frame.style.height = shown + "px";
    sheet.style.transform = `scale(${k})`;
    const scrolls = height > shown + 2;
    frame.style.overflowY = scrolls ? "auto" : "hidden";
    // Lo que se desplaza tiene que poder alcanzarse con el teclado.
    if (scrolls) frame.tabIndex = 0;
    else frame.removeAttribute("tabindex");
  };
  new ResizeObserver(fit).observe(wrap);
  void document.fonts.ready.then(fit);
  return wrap;
}
