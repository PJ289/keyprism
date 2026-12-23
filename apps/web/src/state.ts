import type { QrChunkCollector } from "@keyprism/core";
import type { SheetCapsule } from "./lib/capsules.js";
import type { SheetData } from "./lib/documents.js";
import { joinLabel } from "./lib/names.js";
import { type Draft, type SecretType, freshDraft, isEmpty } from "./lib/secretTypes.js";
import { blankWords, joinWords } from "./lib/words.js";

export interface NewItem extends Draft {
  kind: "new";
}
export interface ImportedItem {
  kind: "imported";
  label: string;
  raw: Uint8Array;
}
export type Item = NewItem | ImportedItem;

/** Cómo se llama en la hoja: el nombre y, si lo hay, el usuario. */
export const itemLabel = (it: Item): string => (it.kind === "new" ? joinLabel(it.label, it.account) : it.label);

export type EncryptStep = "run" | "done";

interface Checks {
  card: boolean;
  print: boolean;
  open: boolean;
  store: boolean;
}
const noChecks = (): Checks => ({ card: false, print: false, open: false, store: false });

export interface SaveState {
  items: Item[];
  /** Índice del secreto que se está corrigiendo. */
  editing: number | null;
  /** Se ve el formulario y no la lista. */
  adding: boolean;
  draft: Draft;
  /** Secretos quitados que aún se pueden recuperar; el último, al final. */
  undo: { gone: Item; at: number }[];
  /** Aviso que se enseña una vez al volver a la lista o al formulario. */
  notice: string;
  comboMode: "new" | "have";
  combo: string[] | null;
  typed: string[];
  quiz: { pos: number[]; ans: string[] } | null;
  /** La tarjeta se ha comprobado con las palabras actuales. */
  carded: boolean;
  /** Ha demostrado tener apuntadas las palabras actuales, aunque después pida también el PDF. */
  proved: boolean;
  /** La tarjeta la escribe el usuario o la hace Keyprism al terminar la hoja. */
  card: "hand" | "file";
  /** La tarjeta se ha descargado o mandado a imprimir. Las dos cosas se pueden cancelar sin que la página lo sepa. */
  cardOut: boolean;
  /** Ha dicho que tiene la tarjeta de estas palabras. Vale aunque después rehaga la hoja. */
  cardHeld: boolean;
  /** La última hoja hecha y las palabras que la abren. Puede estar ya impresa, aunque luego se cambie algo. */
  made: { words: string[]; sheet: SheetData } | null;
  veil: boolean;
  greet: boolean;
  caps: SheetCapsule[] | null;
  sheetCode: string;
  date: string;
  encrypting: boolean;
  progress: [number, EncryptStep] | null;
  onProgress: ((i: number, s: EncryptStep) => void) | null;
  checks: Checks;
  /** Los archivos de la hoja se han descargado: cerrar ya no la pierde. */
  saved: boolean;
}

export const freshSave = (): SaveState => ({
  items: [],
  editing: null,
  adding: true,
  draft: freshDraft(),
  undo: [],
  notice: "",
  comboMode: "new",
  combo: null,
  typed: blankWords(),
  quiz: null,
  carded: false,
  proved: false,
  card: "hand",
  cardOut: false,
  cardHeld: false,
  made: null,
  veil: false,
  greet: false,
  caps: null,
  sheetCode: "",
  date: "",
  encrypting: false,
  progress: null,
  onProgress: null,
  checks: noChecks(),
  saved: false,
});

export type OpenMode = "open" | "check" | "import";
export type ReadMethod = "camera" | "type" | "paste";

export interface OpenState {
  mode: OpenMode;
  method: ReadMethod;
  /** Se ha llegado desde la hoja recién hecha. */
  fromSave: boolean;
  capsule: { raw: Uint8Array; label: string; code: string } | null;
  collector: QrChunkCollector | null;
  /** Último QR leído que no encaja con los que ya había. */
  foreign: string | null;
  repeated: boolean;
  cameraOn: boolean;
  readError: string;
  lines: string[];
  pasted: string;
  words: string[];
  /** Hojas de versiones anteriores, que se podían cerrar con una frase propia. */
  usePhrase: boolean;
  phrase: string;
  showWords: boolean;
  /** Las palabras se conservan de un secreto a otro de la misma hoja. */
  kept: boolean;
  lapsed: boolean;
  attempt: number;
  busy: boolean;
  /** Por qué no se ha abierto: las palabras no son o ha fallado otra cosa. */
  wrong: "" | "words" | "other";
  secret: Uint8Array | null;
  text: string | null;
  type: SecretType;
  left: number;
  expired: "" | "time" | "user";
  verified: boolean;
}

export const freshOpen = (mode: OpenMode = "open"): OpenState => ({
  mode,
  method: "camera",
  fromSave: false,
  capsule: null,
  collector: null,
  foreign: null,
  repeated: false,
  cameraOn: false,
  readError: "",
  lines: [""],
  pasted: "",
  words: blankWords(),
  usePhrase: false,
  phrase: "",
  showWords: true,
  kept: false,
  lapsed: false,
  attempt: 0,
  busy: false,
  wrong: "",
  secret: null,
  text: null,
  type: "file",
  left: 0,
  expired: "",
  verified: false,
});

export type ScreenName =
  | "inicio"
  | "guardar-1"
  | "guardar-2"
  | "guardar-3"
  | "guardar-4"
  | "abrir-1"
  | "abrir-2"
  | "abrir-3";

export const app = {
  save: freshSave(),
  open: freshOpen(),
  screen: "inicio" as ScreenName,
};

/** Si todo viene de otras hojas no hay nada que cifrar, y no hacen falta palabras. */
export const needsCombo = (g: SaveState): boolean => g.items.some((i) => i.kind === "new");

/** Al cambiar secretos o palabras, la hoja anterior y sus casillas dejan de valer. */
export function dropSheet(g: SaveState): void {
  g.caps = null;
  g.checks = noChecks();
  g.saved = false;
}

/** Quita las palabras, y con ellas la hoja que se hubiera hecho. */
export function dropWords(g: SaveState): void {
  g.combo = null;
  g.quiz = null;
  g.carded = false;
  g.proved = false;
  g.cardOut = false;
  g.cardHeld = false;
  g.card = "hand";
  dropSheet(g);
}

export const sheetData = (g: SaveState, caps: SheetCapsule[]): SheetData => ({ code: g.sheetCode, date: g.date, caps });

/** La tarjeta la tiene que sacar Keyprism: son palabras nuevas y nadie ha demostrado tenerlas apuntadas. */
export const cardByFile = (g: SaveState): boolean => g.comboMode === "new" && needsCombo(g) && !g.carded;

/** Falta sacar la tarjeta de la hoja que está en pantalla. */
export const cardPending = (g: SaveState): boolean => cardByFile(g) && !!g.caps && !g.checks.card;

/**
 * Hay una hoja hecha y sus 12 palabras, que se sepa, solo están en este dispositivo.
 * No depende de los secretos que haya ahora: la hoja puede estar impresa aunque se hayan tocado.
 */
export const onlyHere = (g: SaveState): boolean =>
  g.comboMode === "new" && !!g.combo && !!g.made && joinWords(g.combo) === joinWords(g.made.words) && !g.proved && !g.cardHeld;

export function clearWords(o: OpenState): void {
  o.words = blankWords();
  o.phrase = "";
  o.kept = false;
}

export function clearSecret(o: OpenState): void {
  o.secret?.fill(0);
  o.secret = null;
  o.text = null;
}

/** Hay un secreto a medio escribir que se perdería al seguir. */
export function unsaved(g: SaveState): boolean {
  if (!g.adding || !g.items.length) return false;
  const it = g.editing != null ? g.items[g.editing] : undefined;
  if (it?.kind === "new") {
    const d = g.draft;
    return d.secret !== it.secret || d.label !== it.label || d.account !== it.account || d.type !== it.type || d.file !== it.file;
  }
  return !isEmpty(g.draft);
}

export const secretsLabel = (n: number): string => (n === 1 ? "1 secreto" : n + " secretos");
