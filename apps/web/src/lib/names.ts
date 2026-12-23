import type { SheetCapsule } from "./capsules.js";

/** Separa el nombre del usuario dentro de la etiqueta, que es lo único que viaja con el secreto. */
const SEP = " · ";

/** Un « · » escrito a mano partiría la etiqueta por donde no es. */
export const withoutSeparator = (s: string): string => s.replace(/(^|\s)·(?=\s|$)/g, "$1-");

/** Lo que puede medir un correo. */
export const MAX_ACCOUNT = 254;

export const joinLabel = (name: string, account: string): string => (account ? name + SEP + account : name);

export function splitLabel(label: string): { name: string; account: string } {
  const at = label.lastIndexOf(SEP);
  return at > 0 ? { name: label.slice(0, at), account: label.slice(at + SEP.length) } : { name: label, account: "" };
}

export const MAX_TAG = 40;

/** Identificador apto para nombres de archivo en cualquier sistema: `Google de Casa` → `google-de-casa`. */
export function slug(s: string): string {
  const clean = s
    .normalize("NFKD")
    // Solo a las letras latinas: en otros alfabetos la marca puede cambiar la letra.
    .replace(/([a-z])[\u0300-\u036f]+/gi, "$1")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-");
  return [...clean].slice(0, MAX_TAG).join("").replace(/^-+|-+$/g, "");
}

/** De un correo basta lo de delante de la arroba para distinguir dos cuentas. */
export function tagFor(label: string): string {
  const { name, account } = splitLabel(label);
  return slug(joinLabel(name, account.replace(/^(.+?)@.*$/, "$1")));
}

const withTag = (stem: string, tag: string): string => (tag ? `${stem}-${tag}` : stem);

export const prefixOf = (c: SheetCapsule): string => `keyprism-${c.code}`;
export const stemOf = (c: SheetCapsule): string => withTag(prefixOf(c), c.tag);
/** Con un solo secreto, el nombre de la hoja lleva también su identificador. */
export const sheetStem = (sheetCode: string, caps: SheetCapsule[]): string =>
  withTag(`keyprism-hoja-${sheetCode}`, caps.length === 1 ? caps[0]!.tag : "");
