import { SPANISH_WORDS, generateDicewareCombination, isValidDicewareCombination } from "@keyprism/core";

/** Sin tildes ni mayúsculas: así se compara lo que se teclea con la lista. */
export const plain = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const byPlain = new Map(SPANISH_WORDS.map((w) => [plain(w), w]));

export const blankWords = (): string[] => Array<string>(12).fill("");
export const isWord = (w: string): boolean => byPlain.has(plain(w));
export const goodDots = (ws: string[]): boolean[] => ws.map((w) => !!w && isWord(w));

export function suggest(prefix: string, n = 4): string[] {
  const p = plain(prefix);
  if (!p) return [];
  const out: string[] = [];
  for (const [bare, w] of byPlain) {
    if (bare.startsWith(p) && out.push(w) === n) break;
  }
  return out;
}

/** La palabra de la lista, con sus tildes, si lo escrito la identifica; si no, lo escrito. */
export function resolveWord(v: string): string {
  const exact = byPlain.get(plain(v));
  if (exact) return exact;
  const s = suggest(v, 2);
  return s.length === 1 ? s[0]! : v;
}

export const joinWords = (ws: string[]): string => ws.map((w) => byPlain.get(plain(w)) ?? w).join(" ");

/** Comprueba las 12 con la suma de control que llevan dentro, sin gastar el cifrado lento. */
export function checkCombo(ws: string[]): { unknown: number[]; ok: boolean } {
  const unknown = ws.map((w, i) => (isWord(w) ? -1 : i)).filter((i) => i >= 0);
  return { unknown, ok: ws.length === 12 && !unknown.length && isValidDicewareCombination(joinWords(ws).normalize("NFKD")) };
}

export const newCombo = async (): Promise<string[]> =>
  (await generateDicewareCombination()).combination.normalize("NFC").split(/\s+/);
