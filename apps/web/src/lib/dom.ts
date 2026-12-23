type Child = Node | string | number | null | undefined | false | Child[];
type Handler = (e: any) => void;
type Attr = string | number | boolean | null | undefined | Handler;

export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document): T => r.querySelector(s) as T;

/** Por debajo de este ancho la app va en una columna, con el paso en una línea. */
export const wide = matchMedia("(min-width:960px)");

const put = (n: Element, kids: Child[]): void => {
  for (const c of kids.flat(9) as Child[]) {
    if (c == null || c === false || Array.isArray(c)) continue;
    n.append(c instanceof Node ? c : String(c));
  }
};

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, Attr> = {},
  ...kids: Child[]
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (typeof v === "function") n.addEventListener(k.slice(2), v);
    else if (k === "class") n.className = String(v);
    // `value` y `checked` van como propiedad: el atributo solo fija el valor inicial.
    else if (k === "value" || k === "checked") Object.assign(n, { [k]: v });
    else n.setAttribute(k, v === true ? "" : String(v));
  }
  put(n, kids);
  return n;
}

export function sv<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | null | undefined> = {},
  ...kids: (Node | string | null)[]
): SVGElementTagNameMap[K] {
  const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v));
  for (const c of kids) if (c != null) n.append(c);
  return n;
}

export const icon = (name: string): SVGSVGElement =>
  sv("svg", { class: "i", "aria-hidden": "true" }, sv("use", { href: "#i-" + name }));

export type MsgKind = "" | "ok" | "bad";
export const msg = (kind: MsgKind, ...kids: Child[]): HTMLElement =>
  el("div", { class: ("msg " + kind).trim() }, icon(kind === "ok" ? "check" : kind === "bad" ? "warn" : "lock"), el("div", {}, kids));

export const link = (text: string, onclick: Handler, attrs: Record<string, Attr> = {}): HTMLButtonElement =>
  el("button", { type: "button", class: "btn link", onclick, ...attrs }, text);

export const links = (...kids: Child[]): HTMLElement => el("div", { class: "links" }, kids);

/**
 * Lo que se teclea aquí es secreto: ni autocompletado, ni corrector (que
 * puede mandar el texto a un servidor), ni gestores de contraseñas.
 */
export const PRIVATE_INPUT = {
  autocomplete: "off",
  autocapitalize: "off",
  autocorrect: "off",
  spellcheck: "false",
  "data-1p-ignore": true,
  "data-lpignore": "true",
  "data-bwignore": "true",
} as const;

let pressed = false;
const waiting: (() => void)[] = [];
const press = (e: MouseEvent): void => void (pressed = e.button === 0);
// El `click` llega justo después de `mouseup`: se espera a que haya pasado.
const release = (): void =>
  void setTimeout(() => {
    pressed = false;
    waiting.splice(0).forEach((f) => f());
  }, 0);
addEventListener("mousedown", press, true);
for (const t of ["mouseup", "dragend", "contextmenu", "blur"]) addEventListener(t, release, t !== "blur");

/**
 * Para los avisos que salen al dejar un campo. Con el ratón pulsado esperan a
 * que se suelte: si no, empujan el botón que se está pulsando y el clic se pierde.
 */
export function settled(f: () => void): void {
  if (pressed) waiting.push(f);
  else f();
}

let sayTimer: ReturnType<typeof setTimeout> | undefined;
/** Aviso para lectores de pantalla. Se vacía antes para que se repita aunque el texto sea igual. */
export function say(text: string): void {
  const l = $("#live");
  clearTimeout(sayTimer);
  l.textContent = "";
  sayTimer = setTimeout(() => (l.textContent = text), 30);
}
export function hush(): void {
  clearTimeout(sayTimer);
  $("#live").textContent = "";
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Espera a que lo último que se ha cambiado esté pintado. En una pestaña
 * oculta no hay fotogramas, así que sigue adelante a los 120 ms. */
export const paint = (): Promise<void> =>
  new Promise((r) => {
    const t = setTimeout(r, 120);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        clearTimeout(t);
        r();
      })
    );
  });

/** Un correo que no cabe se parte por la arroba y no por cualquier letra. */
export const breakable = (text: string): (string | HTMLElement)[] => text.split(/(?=@)/).flatMap((t, i) => (i ? [el("wbr"), t] : [t]));
