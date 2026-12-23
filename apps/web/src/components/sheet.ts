import { $, el, wide } from "../lib/dom.js";
import type { SheetCapsule } from "../lib/capsules.js";
import { type SaveState, app, secretsLabel } from "../state.js";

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
  c.imported ? el("p", { class: "sub" }, el("b", {}, "De otra hoja: se abre con las palabras de su hoja original.")) : null;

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
      el("p", { class: "sub" }, `Código ${c.code} · si el QR no se lee, teclea estas ${c.lines.length} líneas`),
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
    el("p", { class: "sub" }, `Código ${c.code} · ocupa ${n} QR y hay que leerlos todos, en cualquier orden. Si no se leen, teclea las ${c.lines.length} líneas de debajo.`)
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
      el("div", {}, el("h2", {}, "Hoja Keyprism"), el("p", {}, "No escribas aquí las 12 palabras. Guárdalas en otro sitio.")),
      el("div", { class: "meta" }, el("div", {}, "Código de hoja ", el("b", {}, g.sheetCode)), el("div", {}, `Hecha el ${g.date} · ${secretsLabel(caps.length)}`))
    ),
    el(
      "div",
      { class: "finder" },
      el(
        "div",
        {},
        el("b", {}, "Si te has encontrado este papel"),
        "Contiene claves cifradas de una persona. Por sí solo no permite abrir nada: faltan 12 palabras que no están aquí."
      ),
      el(
        "div",
        {},
        el("b", {}, "Si tienes que abrirlo"),
        "1. Busca la tarjeta con las 12 palabras. 2. Abre Keyprism en un móvil u ordenador (no necesita internet). 3. Pulsa «Abrir una hoja» y enséñale un QR a la cámara o hazle una foto.",
        el("div", { class: "where" }, "Keyprism está en:", el("span"))
      )
    ),
    caps.map((c) => (c.qr.length > 1 ? long(c) : single(c)))
  );
}

/** Deja lista la copia que se imprime; sin hoja, se imprime un aviso en su lugar. */
export function mountSheet(): void {
  const g = app.save;
  $("#print-root").replaceChildren(...(g.caps ? [buildSheet(g, g.caps)] : []));
  document.body.classList.toggle("no-sheet", !g.caps);
}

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
