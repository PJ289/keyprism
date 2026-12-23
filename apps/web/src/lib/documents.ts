import QRCode from "qrcode";
import type { SheetCapsule } from "./capsules.js";
import { Pdf, type PdfPage, clip, textWidth, wrap } from "./pdf.js";
import { CARD, SHEET, howToRead, listThatFits } from "./sheetText.js";

export interface SheetData {
  code: string;
  date: string;
  caps: SheetCapsule[];
}

const W = 210;
const H = 297;
const MARGIN = 12;
const INNER = W - 2 * MARGIN;
const BOTTOM = H - MARGIN - 8;
const PT = 25.4 / 72;
const ROW = 4.3;
const CODE_SIZE = 8;

function drawQr(p: PdfPage, x: number, y: number, side: number, text: string): void {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel: "M" }).modules;
  p.matrix(x, y, side, size, (r, c) => !!data[r * size + c]);
}

/** Escribe un párrafo y devuelve la altura siguiente. */
function paragraph(p: PdfPage, x: number, y: number, max: number, s: string, size: number, bold = false): number {
  const step = size * PT * 1.35;
  for (const line of wrap(s, bold ? "b" : "r", size, max)) {
    p.text(x, y + size * PT * 0.95, line, bold ? "b" : "r", size);
    y += step;
  }
  return y;
}

/** Líneas numeradas en columnas, de arriba abajo; `from` es el índice de la primera. */
function codeLines(p: PdfPage, x: number, y: number, width: number, columns: number, lines: string[], from = 0): number {
  const rows = Math.ceil(lines.length / columns);
  const step = width / columns;
  lines.forEach((l, i) => {
    const cx = x + Math.floor(i / rows) * step;
    const cy = y + (i % rows) * ROW + CODE_SIZE * PT;
    p.textRight(cx + 6.4, cy, String(from + i + 1), "r", 7, 0.35);
    p.text(cx + 8, cy, l, "m", CODE_SIZE);
  });
  return y + rows * ROW;
}

/** La hoja entera, con lo mismo que lleva la impresa. */
export function sheetPdf({ code, date, caps }: SheetData): Uint8Array<ArrayBuffer> {
  const pdf = new Pdf(`Hoja Keyprism ${code}`);
  let p = pdf.page(W, H);
  let y = MARGIN;
  const need = (h: number): void => {
    if (y + h <= BOTTOM) return;
    p = pdf.page(W, H);
    y = MARGIN;
  };

  p.text(MARGIN, y + 7, SHEET.title, "b", 22);
  p.text(MARGIN, y + 12.5, SHEET.sub, "r", 8.5);
  p.textRight(W - MARGIN, y + 7, `Código de hoja ${code}`, "b", 11);
  p.textRight(W - MARGIN, y + 12.5, `Hecha el ${date} · ${caps.length === 1 ? "1 secreto" : caps.length + " secretos"}`, "r", 9);
  y += 16;
  p.line(MARGIN, y, W - MARGIN, y, 0.55);
  y += 4;

  const half = (INNER - 6) / 2;
  const box = (x: number, t: { title: string; text: string }): number =>
    paragraph(p, x, paragraph(p, x, y, half, t.title, 11, true) + 0.6, half, t.text, 9);
  const right = MARGIN + half + 6;
  const a = box(MARGIN, SHEET.found);
  const b = box(right, SHEET.open) + 6;
  p.text(right, b, SHEET.where, "b", 9);
  p.line(right + textWidth(SHEET.where, "b", 9) + 2, b + 0.4, W - MARGIN, b + 0.4);
  y = Math.max(a, b) + 4;
  p.line(MARGIN, y, W - MARGIN, y);

  for (const c of caps) {
    if (c.payloads.length > 1) long(c);
    else single(c);
    y += 3.5;
    p.line(MARGIN, y, W - MARGIN, y, 0.2, 0.6);
  }

  function heading(c: SheetCapsule, x: number, top: number, max: number): number {
    let at = paragraph(p, x, top, max, c.label, 12.5, true) + 0.5;
    if (c.imported) at = paragraph(p, x, at, max, SHEET.imported, 8.5, true);
    return paragraph(p, x, at, max, howToRead(c), 8.5) + 1.5;
  }
  function headingHeight(c: SheetCapsule, max: number): number {
    const h = (s: string, size: number, bold = false): number => wrap(s, bold ? "b" : "r", size, max).length * size * PT * 1.35;
    return h(c.label, 12.5, true) + 0.5 + (c.imported ? h(SHEET.imported, 8.5, true) : 0) + h(howToRead(c), 8.5) + 1.5;
  }

  function single(c: SheetCapsule): void {
    const side = 41;
    const x = MARGIN + side + 5;
    const max = W - MARGIN - x;
    y += 3.5;
    need(Math.max(side, headingHeight(c, max) + Math.ceil(c.lines.length / 3) * ROW));
    drawQr(p, MARGIN, y, side, c.payloads[0]!);
    const end = codeLines(p, x, heading(c, x, y, max), max, 3, c.lines);
    y = Math.max(y + side, end);
  }

  function long(c: SheetCapsule): void {
    const n = c.payloads.length;
    const gap = 5;
    const side = (INNER - 3 * gap) / 4;
    const row = side + 6;
    y += 3.5;
    // El nombre va con su primera fila de QR: suelto al pie no se sabe de quién es lo siguiente.
    need(headingHeight(c, INNER) + row);
    y = heading(c, MARGIN, y, INNER);
    for (let i = 0; i < n; i += 4) {
      need(row);
      for (const [k, text] of c.payloads.slice(i, i + 4).entries()) {
        const x = MARGIN + k * (side + gap);
        drawQr(p, x, y, side, text);
        const caption = `QR ${i + k + 1} de ${n}`;
        p.text(x + (side - textWidth(caption, "r", 8.5)) / 2, y + side + 3, caption, "r", 8.5);
      }
      y += row;
    }
    const block = 80;
    for (let i = 0; i < c.lines.length; i += block) {
      const part = c.lines.slice(i, i + block);
      need(Math.ceil(part.length / 4) * ROW);
      y = codeLines(p, MARGIN, y, INNER, 4, part, i) + 2.5;
    }
  }

  const { all } = pdf;
  all.forEach((page, i) => page.textRight(W - MARGIN, H - MARGIN, `Código de hoja ${code} · página ${i + 1} de ${all.length}`, "r", 8, 0.35));
  return pdf.bytes();
}

const CARD_W = 85;
const CARD_H = 55;

/** Lo que abre la tarjeta: solo lo cifrado con estas palabras, no lo traído de otras hojas. */
const cardNames = (caps: SheetCapsule[]): string[] => caps.filter((c) => !c.imported).map((c) => (caps.length > 1 ? `${c.label} (${c.code})` : c.label));

const NAMES = { size: 6.5, width: CARD_W - 10 };

/** Los nombres de lo que abre, en dos líneas como mucho. */
export function cardFooter(caps: SheetCapsule[]): string {
  const names = cardNames(caps);
  const fits = (s: string): boolean => wrap(s, "r", NAMES.size, NAMES.width).length <= 2;
  const all = listThatFits(names, fits);
  if (all || !names.length) return all;
  // Ni el primero cabe entero. Según por dónde se parta, dos líneas dan para más o menos texto.
  const rest = names.length > 1 ? ` y ${names.length - 1} más` : "";
  let max = NAMES.width * 2;
  let text: string;
  do text = clip(names[0]!, "r", NAMES.size, max--) + rest;
  while (!fits(text) && max > 0);
  return text;
}

/** Tarjeta de visita con las 12 palabras. Las palabras van en su orden también al copiar el texto. */
export function cardPdf(words: string[], { code, date, caps }: SheetData): Uint8Array<ArrayBuffer> {
  const pdf = new Pdf(`Tarjeta Keyprism ${code}`);
  const p = pdf.page(CARD_W, CARD_H);
  const x = 5;
  const max = CARD_W - 2 * x;
  p.text(x, 8, CARD.title, "b", 8);
  p.text(x, 11.6, `Hecha el ${date}`, "r", 6, 0.3);
  p.textRight(CARD_W - x, 6.2, "Abre la hoja", "r", 6, 0.3);
  p.textRight(CARD_W - x, 11.6, code, "b", 14);
  p.line(x, 14, CARD_W - x, 14, 0.35);
  words.forEach((w, i) => {
    const cx = x + Math.floor(i / 4) * (max / 3);
    const cy = 20 + (i % 4) * 6;
    p.textRight(cx + 4, cy, String(i + 1), "r", 7, 0.35);
    p.text(cx + 5.5, cy, w, "b", 10.5);
  });
  p.line(x, 42, CARD_W - x, 42, 0.2, 0.6);
  wrap(cardFooter(caps), "r", NAMES.size, NAMES.width).forEach((l, i) => p.text(x, 45.4 + i * 2.8, l, "r", NAMES.size));
  p.text(x, 51.6, CARD.warn, "b", 6);
  return pdf.bytes();
}
