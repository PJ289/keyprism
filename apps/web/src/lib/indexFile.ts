import type { SheetCapsule } from "./capsules.js";
import { splitLabel, stemOf } from "./names.js";

/** Una fila del índice: qué hay detrás de cada código. */
export interface IndexRow {
  code: string;
  name: string;
  account: string;
  sheet: string;
  date: string;
  files: string;
}

export const indexRows = (caps: SheetCapsule[], sheet: string, date: string): IndexRow[] =>
  caps.map((c) => ({ code: c.code, ...splitLabel(c.label), sheet, date, files: stemOf(c) }));

const COLUMNS: [keyof IndexRow, string][] = [
  ["name", "Nombre"],
  ["account", "Usuario o cuenta"],
  ["code", "Código"],
  ["sheet", "Hoja"],
  ["date", "Hecha el"],
  ["files", "Sus archivos empiezan por"],
];

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** El índice es una página web suelta: se abre con dos clics y la tabla se puede copiar a una hoja de cálculo. */
export function indexHtml(rows: IndexRow[]): string {
  const cell = ([key]: [keyof IndexRow, string], r: IndexRow): string => `<td data-k="${key}">${esc(r[key])}</td>`;
  return `<!doctype html>
<html lang="es" data-keyprism="indice">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark light">
<title>Índice de Keyprism</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;margin:0 auto;max-width:70rem;padding:2rem 1rem}
h1{font-size:1.75rem;margin:0 0 .5rem}
.t{overflow-x:auto}
table{border-collapse:collapse;width:100%;margin-top:1.5rem}
th,td{text-align:left;padding:.6rem 1rem .6rem 0;border-bottom:1px solid #8886;vertical-align:top}
td:first-child{font-weight:600}
[data-k=code],[data-k=sheet],[data-k=files]{font-family:ui-monospace,monospace;white-space:nowrap}
</style>
<h1>Índice de Keyprism</h1>
<p>Qué hay detrás de cada código. Este archivo no va cifrado: lleva nombres y usuarios, pero ningún secreto ni las 12 palabras.</p>
<div class="t"><table>
<thead><tr>${COLUMNS.map(([, t]) => `<th>${t}</th>`).join("")}</tr></thead>
<tbody>
${rows.map((r) => `<tr>${COLUMNS.map((c) => cell(c, r)).join("")}</tr>`).join("\n")}
</tbody>
</table></div>
</html>
`;
}

/** Las filas de un índice guardado antes; null si el archivo es otra cosa. */
export function readIndex(html: string): IndexRow[] | null {
  // DOMParser no ejecuta nada de lo que traiga el archivo, y de él solo se coge texto.
  const doc = new DOMParser().parseFromString(html, "text/html");
  if (doc.documentElement.dataset.keyprism !== "indice") return null;
  return [...doc.querySelectorAll("tbody tr")]
    .map((tr) => {
      const get = (k: keyof IndexRow): string => tr.querySelector(`[data-k="${k}"]`)?.textContent?.trim() ?? "";
      return { code: get("code"), name: get("name"), account: get("account"), sheet: get("sheet"), date: get("date"), files: get("files") };
    })
    .filter((r) => r.code);
}

/** Las filas nuevas sustituyen a las que ya hubiera del mismo secreto en la misma hoja. */
export function mergeIndex(old: IndexRow[], fresh: IndexRow[]): IndexRow[] {
  const key = (r: IndexRow): string => r.code + "/" + r.sheet;
  const mine = new Set(fresh.map(key));
  return [...old.filter((r) => !mine.has(key(r))), ...fresh];
}
