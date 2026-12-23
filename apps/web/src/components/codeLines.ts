import { decodePrintPayload } from "@keyprism/core";
import { $, PRIVATE_INPUT, el, msg, settled } from "../lib/dom.js";

const LINE = 16;
/** Por debajo de esto no cabe ni el secreto más corto. */
const MIN_CHARS = 64;

const clean = (s: string): string => s.toUpperCase().replace(/O/g, "0").replace(/[IL]/g, "1").replace(/[\s\-–—.]/g, "");
const dash = (s: string): string => (s.match(/.{1,4}/g) ?? []).join("-");

function lineError(v: string, last: boolean): string {
  const strange = v.match(/[^0-9A-HJKMNP-TV-Z]/);
  if (strange) return `El carácter «${strange[0]}» no se usa en estos códigos. Míralo otra vez.`;
  const extra = v.length - LINE;
  if (extra > 0) return extra === 1 ? "Sobra 1 carácter." : `Sobran ${extra} caracteres.`;
  const missing = LINE - v.length;
  if (!last && missing > 0) return `A esta línea ${missing === 1 ? "le falta 1 carácter" : `le faltan ${missing} caracteres`}.`;
  return "";
}

/** Cuántos caracteres seguidos han entrado al pasar de `a` a `b`. */
function inserted(a: string, b: string): number {
  let start = 0;
  while (start < a.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  return b.length - start - end;
}

/** Lo que hay escrito en un código completo y sin errores, o null. */
function decode(text: string): Uint8Array | null {
  if (text.length < MIN_CHARS) return null; // la última línea puede tener cualquier largo
  try {
    return decodePrintPayload(dash(text));
  } catch {
    return null;
  }
}

/**
 * Editor de las líneas numeradas de la hoja. Escribe en `lines` y llama a
 * `onread` en cuanto lo tecleado cuadra; `onread` devuelve false si lo rechaza.
 */
export function codeEditor(lines: string[], onread: (raw: Uint8Array) => boolean) {
  const list = el("ol", { class: "lines" });
  const fb = el("div", { "aria-live": "polite" });
  const btn = el("button", { type: "button", class: "btn primary", onclick: () => check() }, "Leer el código");
  const inputs = (): HTMLInputElement[] => [...list.querySelectorAll("input")];
  const focusLine = (i: number): void => inputs()[i]?.focus();

  /** Marca las líneas con error y devuelve cuáles son; en la que se está escribiendo, solo lo que ya no tiene arreglo. */
  function mark(active: number): number[] {
    const lastFilled = lines.reduce((m, v, i) => (v ? i : m), 0);
    const wrong: number[] = [];
    [...list.children].forEach((li, i) => {
      const v = lines[i] ?? "";
      const error = v ? lineError(v, i >= lastFilled) : i < lastFilled ? "Esta línea está vacía." : "";
      const shown = i !== active || /no se usa|Sobra/.test(error) ? error : "";
      if (error) wrong.push(i);
      const inp = $<HTMLInputElement>("input", li);
      const count = $("output", li);
      inp.classList.toggle("bad", !!shown);
      inp.setAttribute("aria-invalid", String(!!shown));
      count.textContent = `${v.length}/${LINE}`;
      count.className = v.length === LINE && !error ? "full" : "";
      $(".err", li).textContent = shown;
    });
    btn.disabled = !lines.some(Boolean);
    return wrong;
  }

  function tryRead(): boolean {
    const raw = decode(lines.join(""));
    return !!raw && onread(raw);
  }

  function check(): void {
    const wrong = mark(-1);
    if (wrong.length) {
      const names = wrong.map((i) => i + 1);
      const which =
        names.length === 1
          ? `Falta corregir la línea ${names[0]}.`
          : names.length > 5
            ? `Hay ${names.length} líneas por corregir; la primera es la ${names[0]}.`
            : `Falta corregir las líneas ${names.slice(0, -1).join(", ")} y ${names.at(-1)}.`;
      focusLine(wrong[0]!);
      fb.replaceChildren(msg("bad", which));
      return;
    }
    if (tryRead()) return;
    fb.replaceChildren(
      msg(
        "bad",
        el("b", {}, "El código todavía no cuadra. "),
        "Comprueba que están todas las líneas y revisa las parejas que se confunden: 8 y B, 5 y S, 2 y Z."
      )
    );
    setTimeout(() => fb.scrollIntoView({ block: "nearest" }), 0);
  }

  function nextLine(i: number): void {
    if (i === list.children.length - 1) {
      lines.push("");
      list.append(row(i + 1));
    }
    focusLine(i + 1);
  }

  function row(i: number): HTMLElement {
    const inp = el("input", {
      class: "in",
      ...PRIVATE_INPUT,
      enterkeyhint: "next",
      "aria-label": `Línea ${i + 1}`,
      "aria-describedby": `linea-${i}-error`,
      value: dash(lines[i] ?? ""),
      placeholder: i ? "" : "XXXX-XXXX-XXXX-XXXX",
    });
    // El campo se come los saltos de línea, así que hay que mirarlos antes de que entren.
    let pasted = { text: "", rows: 0 };
    inp.addEventListener("paste", (e) => {
      const rows = (e.clipboardData?.getData("text") ?? "").split(/[\r\n]+/).map(clean).filter(Boolean);
      pasted = { text: rows.join(""), rows: rows.length };
    });
    inp.addEventListener("input", () => {
      const { text, rows } = pasted;
      pasted = { text: "", rows: 0 };
      const atEnd = inp.selectionStart === inp.value.length;
      const v = clean(inp.value);
      const before = lines[i] ?? "";
      // Una hoja entera sustituye a todo lo escrito, se pegue en la línea que se pegue.
      const sheet = v.length > LINE ? [text, v].find(decode) : undefined;
      const parts = (sheet ?? v).match(/.{1,16}/g) ?? [];
      const rest = parts.at(-1)?.length ?? 0;
      // Con algún error dentro no se reconoce, pero se sabe que acaba ahí por su última línea corta.
      const whole = !!sheet || (i === 0 && v.length >= MIN_CHARS && rest < LINE);
      // Un resto suelto no pisa una línea que ya tiene más, salvo al pegar una hoja entera.
      const tramples = rows < 2 && v.length < MIN_CHARS && (lines[i + parts.length - 1]?.length ?? 0) > rest;
      // Varias líneas pegadas de golpe. Unos pocos caracteres de más no pasan a la
      // siguiente: borrarían lo que ya tiene.
      if (sheet || (v.length > LINE && (rows > 1 || inserted(before, v) >= LINE) && !tramples)) {
        if (whole) lines.splice(0, lines.length, ...parts);
        else lines.splice(i, parts.length, ...parts);
        render();
        focusLine(whole ? lines.length - 1 : i + parts.length - 1);
      } else {
        lines[i] = v;
        if (atEnd) inp.value = dash(v);
        if (v.length === LINE && atEnd && before.length < LINE) nextLine(i);
      }
      fb.replaceChildren();
      mark(inputs().indexOf(document.activeElement as HTMLInputElement));
      tryRead();
    });
    inp.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (lines[i]?.length === LINE) nextLine(i);
        else check();
      } else if (e.key === "Backspace" && !inp.value && i > 0) {
        e.preventDefault();
        focusLine(i - 1);
      }
    });
    inp.addEventListener("blur", () => settled(() => mark(-1)));
    inp.addEventListener("focus", () => $("#shell").classList.add("typing"));
    return el("li", { class: "line" }, el("i", { "aria-hidden": "true" }, i + 1), inp, el("output", {}, `0/${LINE}`), el("span", { class: "err", id: `linea-${i}-error` }));
  }

  function render(): void {
    if (!lines.length) lines.push("");
    list.replaceChildren(...lines.map((_, i) => row(i)));
    mark(-1);
  }
  render();
  return { list, fb, btn };
}
