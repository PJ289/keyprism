// Construye el bloque `.printable` con una o varias cápsulas en una
// cuadrícula — para ahorrar papel al crear/combinar varios secretos en la
// misma hoja. Deliberadamente NO incluye la combinación maestra: mezclarla
// con las cápsulas en el mismo papel rompería el modelo de dos factores
// (papel + combinación memorizada por separado).
import { DEFAULT_CHUNK_SIZE, splitIntoQrChunks } from "@keyprism/core";
import { el } from "../lib/dom.js";
import { renderQrToCanvas } from "../lib/qrRender.js";
import type { PrintableCapsule } from "../lib/printableCapsule.js";

/** Grupos de 4 caracteres por línea del respaldo transcribible. Con
 * `break-all` el navegador partía un grupo entre dos líneas («…-36» /
 * «D3-…»), justo lo que más confunde al copiar a mano; con líneas fijas
 * cada grupo queda entero. El decodificador ignora saltos de línea. */
const GROUPS_PER_LINE = 4;

export function formatPayloadLines(printPayload: string): string {
  const groups = printPayload.split("-");
  const lines: string[] = [];
  for (let i = 0; i < groups.length; i += GROUPS_PER_LINE) {
    lines.push(groups.slice(i, i + GROUPS_PER_LINE).join("-"));
  }
  return lines.join("\n");
}

function buildPrintItem(item: PrintableCapsule): HTMLElement {
  const qrHost = el("div", { class: "qr-grid" });
  const chunks =
    item.qrPayload.length > DEFAULT_CHUNK_SIZE
      ? splitIntoQrChunks(item.qrPayload)
      : [item.qrPayload];

  chunks.forEach((chunkText, i) => {
    const canvas = el("canvas", {});
    void renderQrToCanvas(canvas, chunkText);
    qrHost.append(
      el("figure", { class: "qr-item" }, [
        canvas,
        el("figcaption", {}, [
          chunks.length > 1 ? `QR ${i + 1} de ${chunks.length}` : "Keyprism",
        ]),
      ])
    );
  });

  // Una cápsula de varios QR (p. ej. una clave privada armored) en una
  // columna estrecha ocupaba 8 páginas con media hoja en blanco: ocupa
  // todo el ancho, con los QR en cuadrícula y el texto en columnas.
  const wide = chunks.length > 1;
  return el("article", { class: wide ? "print-item print-item--wide" : "print-item" }, [
    el("p", { class: "print-item-label" }, [item.label || "(sin etiqueta)"]),
    qrHost,
    el("pre", { class: "print-payload" }, [formatPayloadLines(item.printPayload)]),
  ]);
}

/** Devuelve el `.printable` completo, listo para insertar en el DOM. */
export function buildPrintSheet(items: PrintableCapsule[]): HTMLElement {
  const date = new Date().toLocaleDateString("es-ES", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const grid = el(
    "div",
    { class: "print-sheet-grid" },
    items.map(buildPrintItem)
  );
  // Quien encuentre el papel (otra persona, o tú dentro de años) tiene que
  // saber qué es y qué necesita. Decir que es Keyprism no debilita nada: la
  // seguridad depende de la combinación, que no está en el papel.
  return el("div", { class: "printable" }, [
    el("header", { class: "print-sheet-header" }, [
      el("strong", {}, ["Keyprism · secretos cifrados"]),
      el("span", {}, [`Impreso el ${date}`]),
    ]),
    grid,
    el("footer", { class: "print-sheet-footer" }, [
      "Para abrir cada cápsula: Keyprism (el archivo .html del USB de emergencia o la app) → «Descifrar» → escanear su QR o teclear su código, y la combinación maestra. La combinación no está en este papel ni debe guardarse junto a él. Si hay varios QR por cápsula, se escanean todos, en cualquier orden.",
    ]),
  ]);
}
