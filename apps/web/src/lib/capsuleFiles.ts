import QRCode from "qrcode";
import type { SheetCapsule } from "./capsules.js";
import { type SheetData, cardPdf, sheetPdf } from "./documents.js";
import { type IndexRow, indexHtml, indexRows } from "./indexFile.js";
import { sheetStem, stemOf as stem } from "./names.js";
import { decodeQrFromImageFile } from "./scanQrFromImage.js";
import { zip } from "./zip.js";

/** Solo las líneas de código: con cualquier otro texto dentro, «Pegar el código» no lo reconoce. */
export const textFile = (c: SheetCapsule): File => new File([c.lines.join("\n") + "\n"], `${stem(c)}.txt`, { type: "text/plain" });

async function qrFile(text: string, name: string): Promise<File> {
  const canvas = document.createElement("canvas");
  await QRCode.toCanvas(canvas, text, { errorCorrectionLevel: "M", margin: 4, scale: 8 });
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
  // Los navegadores que protegen de la huella digital alteran lo que sale de un canvas:
  // se lee la imagen antes de darla por buena.
  if (!blob || (await decodeQrFromImageFile(blob)) !== text) throw new Error("El QR guardado no se lee");
  return new File([blob], name, { type: "image/png" });
}

export async function qrFiles(c: SheetCapsule): Promise<File[]> {
  const n = c.payloads.length;
  const pad = (i: number): string => String(i).padStart(String(n).length, "0");
  const files: File[] = [];
  for (const [i, text] of c.payloads.entries()) {
    files.push(await qrFile(text, n > 1 ? `${stem(c)}-qr-${pad(i + 1)}-de-${n}.png` : `${stem(c)}-qr.png`));
  }
  return files;
}

const PDF = { type: "application/pdf" };

export const sheetFile = (s: SheetData): File => new File([sheetPdf(s)], `${sheetStem(s.code, s.caps)}.pdf`, PDF);
export const cardFile = (words: string[], s: SheetData): File => new File([cardPdf(words, s)], `keyprism-tarjeta-${s.code}.pdf`, PDF);
export const indexFile = (rows: IndexRow[], name = "keyprism-indice.html"): File => new File([indexHtml(rows)], name, { type: "text/html" });

/** Todo lo que va cifrado, más el índice. La tarjeta no entra: quien tuviera las dos cosas lo abriría todo. */
export async function allFiles(s: SheetData): Promise<File[]> {
  const files = [sheetFile(s)];
  for (const c of s.caps) files.push(textFile(c), ...(await qrFiles(c)));
  return [...files, indexFile(indexRows(s.caps, s.code, s.date), `keyprism-indice-${s.code}.html`)];
}

export const zipFile = async (s: SheetData): Promise<File> => zip(await allFiles(s), `${sheetStem(s.code, s.caps)}.zip`);

export function download(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  // Si se libera enseguida, algunos navegadores cancelan la descarga.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
