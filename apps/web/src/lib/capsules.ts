import {
  DEFAULT_CHUNK_SIZE,
  appendCrc16,
  base32Encode,
  base45Encode,
  createCapsule,
  decodeCapsule,
  ensureSodiumReady,
  formatForPrint,
  splitIntoQrChunks,
} from "@keyprism/core";
import QRCode from "qrcode";
import { tagFor } from "./names.js";

/** Un secreto ya cifrado y listo para imprimir. */
export interface SheetCapsule {
  label: string;
  raw: Uint8Array;
  /** Lo que dice cada código QR. */
  payloads: string[];
  /** Un SVG por código QR. */
  qr: string[];
  /** Líneas de 16 caracteres para teclear a mano. */
  lines: string[];
  hash: Uint8Array;
  code: string;
  /** Viene de otra hoja: se abre con las palabras de aquella. */
  imported: boolean;
  /** Identificador que se añade al nombre de sus archivos; puede quedar vacío. */
  tag: string;
}

const hex = (b: Uint8Array): string =>
  [...b]
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();

const hashOf = async (raw: Uint8Array): Promise<Uint8Array> => (await ensureSodiumReady()).crypto_generichash(32, raw, null);

/** El código corto que va impreso junto a cada secreto. */
export const codeOf = async (raw: Uint8Array): Promise<string> => hex((await hashOf(raw)).slice(0, 3));

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

export async function packCapsule(raw: Uint8Array, imported: boolean): Promise<SheetCapsule> {
  const withCrc = appendCrc16(raw);
  const payload = base45Encode(withCrc);
  const chunks = payload.length > DEFAULT_CHUNK_SIZE ? splitIntoQrChunks(payload) : [payload];
  const qr = await Promise.all(chunks.map((c) => QRCode.toString(c, { type: "svg", errorCorrectionLevel: "M", margin: 1 })));
  const groups = formatForPrint(base32Encode(withCrc)).split("-");
  const lines: string[] = [];
  for (let i = 0; i < groups.length; i += 4) lines.push(groups.slice(i, i + 4).join("-"));
  const hash = await hashOf(raw);
  const { label } = decodeCapsule(raw);
  return { label, raw, payloads: chunks, qr, lines, hash, code: hex(hash.slice(0, 3)), imported, tag: tagFor(label) };
}

export async function encryptSecret(secret: Uint8Array, combination: string, label: string): Promise<SheetCapsule> {
  const c = await createCapsule({ secret, combination, label });
  return packCapsule(c.rawBytes, false);
}

/** Código de la hoja: depende de todo lo que lleva dentro, no del orden. */
export function sheetCodeOf(caps: SheetCapsule[]): string {
  const h = new Uint8Array(3);
  for (const c of caps) for (let i = 0; i < 3; i++) h[i]! ^= c.hash[i]!;
  return hex(h);
}
