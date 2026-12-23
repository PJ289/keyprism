import type { QrChunkCollector } from "@keyprism/core";
import type { SheetCapsule } from "./lib/capsules.js";
import { type Draft, type SecretType, freshDraft, isEmpty } from "./lib/secretTypes.js";
import { blankWords } from "./lib/words.js";

export interface NewItem extends Draft {
  kind: "new";
}
export interface ImportedItem {
  kind: "imported";
  label: string;
  raw: Uint8Array;
}
export type Item = NewItem | ImportedItem;

export type EncryptStep = "run" | "done";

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
  veil: boolean;
  greet: boolean;
  caps: SheetCapsule[] | null;
  sheetCode: string;
  date: string;
  encrypting: boolean;
  progress: [number, EncryptStep] | null;
  onProgress: ((i: number, s: EncryptStep) => void) | null;
  checks: { print: boolean; open: boolean; store: boolean };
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
  veil: false,
  greet: false,
  caps: null,
  sheetCode: "",
  date: "",
  encrypting: false,
  progress: null,
  onProgress: null,
  checks: { print: false, open: false, store: false },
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
  g.checks = { print: false, open: false, store: false };
}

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
    return d.secret !== it.secret || d.label !== it.label || d.type !== it.type || d.file !== it.file;
  }
  return !isEmpty(g.draft);
}

export const secretsLabel = (n: number): string => (n === 1 ? "1 secreto" : n + " secretos");
