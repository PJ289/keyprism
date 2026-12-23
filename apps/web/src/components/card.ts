import { type SheetData, cardFooter } from "../lib/documents.js";
import { el } from "../lib/dom.js";
import { CARD } from "../lib/sheetText.js";
import { joinWords } from "../lib/words.js";
import { type SaveState, needsCombo } from "../state.js";

/** Tal como están en la lista, con sus tildes. */
export const listed = (words: string[]): string[] => joinWords(words).normalize("NFC").split(" ");

/** Las 12 palabras de la hoja hecha; null si todo viene de otras hojas y se abre con las suyas. */
export const cardWords = (g: SaveState): string[] | null => (g.combo && needsCombo(g) ? listed(g.combo) : null);

/** La tarjeta tal como sale en el PDF, a tamaño real. */
export function buildCard(words: string[], { code, date, caps }: SheetData, veil = false): HTMLElement {
  return el(
    "article",
    { class: "wcard" + (veil ? " veil" : "") },
    el(
      "div",
      { class: "wtop" },
      el("div", {}, el("b", {}, CARD.title), el("small", {}, `Hecha el ${date}`)),
      el("div", {}, el("small", {}, "Abre la hoja"), el("strong", {}, code))
    ),
    el("ol", { "aria-hidden": veil ? "true" : null }, words.map((w, i) => el("li", {}, el("i", {}, i + 1), el("span", {}, w)))),
    el("p", {}, cardFooter(caps)),
    el("p", { class: "wwarn" }, CARD.warn)
  );
}

export const cardPage = (words: string[], s: SheetData): HTMLElement =>
  el("section", { class: "cardpage" }, buildCard(words, s), el("p", {}, CARD.cut));
