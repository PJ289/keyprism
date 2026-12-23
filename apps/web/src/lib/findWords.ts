import { pdfStrings } from "./pdf.js";
import { SHEET } from "./sheetText.js";
import { checkCombo, isWord } from "./words.js";

const valid = (ws: (string | undefined)[]): ws is string[] => ws.length === 12 && ws.every(Boolean) && checkCombo(ws as string[]).ok;

const lettersOf = (text: string): string[] => (text.normalize("NFC").match(/\p{L}+/gu) ?? []).map((t) => t.toLowerCase());

/** El juego de palabras que cuadra, si no hay otro distinto que también lo haga. */
function onlyOne(groups: string[][]): string[] | null {
  const found = new Map(groups.filter(valid).map((ws) => [ws.join(" "), ws]));
  return found.size === 1 ? [...found.values()][0]! : null;
}

/**
 * Busca las 12 palabras en un texto que puede llevar más cosas: la tarjeta
 * copiada de un PDF, una nota, una lista numerada. Solo valen si cuadran entre
 * sí, y si salen dos juegos distintos no se elige ninguno.
 */
export function findWords(text: string): string[] | null {
  // En NFC, la tilde no queda suelta y las palabras no se parten por ella.
  const tokens = text.normalize("NFC").match(/\p{L}+|\d+/gu) ?? [];

  // Cada palabra detrás de su número, en cualquier orden: así sale al copiar la tarjeta por filas.
  const byNumber = new Map<number, Set<string>>();
  tokens.forEach((t, i) => {
    const n = Number(t);
    const w = tokens[i + 1];
    if (!/^\d{1,2}$/.test(t) || n < 1 || n > 12 || !w || !isWord(w)) return;
    byNumber.set(n, (byNumber.get(n) ?? new Set()).add(w.toLowerCase()));
  });
  const numbered = Array.from({ length: 12 }, (_, i) => byNumber.get(i + 1));
  if (numbered.every((s) => s?.size === 1)) {
    const ws = numbered.map((s) => [...s!][0]);
    if (valid(ws)) return ws;
  }

  // Una línea o un párrafo con doce palabras justas. Va antes que buscar seguidas: la suma de
  // control es de 4 bits, y con un título como «Tarjeta» delante cuadran también las 12 de al lado.
  for (const cut of [/\r\n?|\n/, /(?:\r\n?|\n)[^\S\r\n]*(?:\r\n?|\n)/]) {
    const exact = onlyOne(text.split(cut).map(lettersOf));
    if (exact) return exact;
  }

  // Doce palabras seguidas, con o sin números en medio.
  const letters = lettersOf(text);
  return onlyOne(letters.map((_, i) => letters.slice(i, i + 12)));
}

export type WordsResult = { words: string[] } | { error: string };

/** Una tarjeta ocupa unos pocos KB; esto deja margen para notas y PDF ajenos. */
const MAX_BYTES = 5_000_000;

export async function wordsFromFile(f: File): Promise<WordsResult> {
  if (f.size > MAX_BYTES) return { error: `«${f.name}» es demasiado grande para ser la tarjeta.` };
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await f.arrayBuffer());
  } catch {
    return { error: `No se ha podido leer «${f.name}». Cópialo a este dispositivo y vuelve a elegirlo.` };
  }
  const start = String.fromCharCode(...bytes.subarray(0, 1024));
  const isPdf = start.includes("%PDF-");
  const text = isPdf ? pdfStrings(bytes).join("\n") : decodeText(bytes);
  const words = findWords(text);
  if (words) return { words };
  if (isPdf && !text.trim()) {
    return { error: "Este PDF no lo ha guardado Keyprism y no se puede leer desde aquí. Ábrelo, copia las 12 palabras y pégalas en el primer hueco." };
  }
  if (text.includes(SHEET.title) || /^\s*(KP1:|([0-9A-Z]{4}-){3}[0-9A-Z]{4}\s)/.test(text)) {
    return { error: `«${f.name}» es la hoja, no la tarjeta. Elige el archivo que lleva las 12 palabras.` };
  }
  return { error: `En «${f.name}» no hay 12 palabras de Keyprism que cuadren entre sí. Si lleva más texto, deja solo las palabras.` };
}

/** El Bloc de notas de Windows también guarda en UTF-16 y en Windows-1252. */
function decodeText(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
