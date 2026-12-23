import { $, PRIVATE_INPUT, el, msg, say, sv, wide } from "../lib/dom.js";
import { findWords, wordsFromFile } from "../lib/findWords.js";
import { checkCombo, isWord, plain, resolveWord, suggest } from "../lib/words.js";

interface SlotOptions {
  label: string;
  /** Texto a la izquierda del hueco; por defecto, el número. */
  tag?: string;
  hidden?: boolean;
  /** Anuncia las palabras que no están en la lista; sobra donde la pantalla ya da el aviso. */
  aloud?: boolean;
  onchange: () => void;
  /** Se ha escrito el último hueco. El foco sigue en él: lo mueve quien sepa adónde. */
  onfull?: () => void;
}

export interface Slot extends HTMLDivElement {
  setWord(v: string): void;
  /** Marca lo escrito como erróneo hasta que cambie, aunque esté en la lista. */
  reject(): void;
}

const slotsOf = (inp: Element): Slot[] => [...inp.closest("[data-slots]")!.querySelectorAll<Slot>(".slot")];
const inputOf = (s: Slot): HTMLInputElement => $<HTMLInputElement>("input", s);

let ids = 0;

/** Hueco para la palabra `i` de `words`, con sugerencias de la lista. */
export function wordSlot(words: string[], i: number, { label, tag, hidden, aloud, onchange, onfull }: SlotOptions): Slot {
  const id = "palabra-" + ++ids;
  const inp = el("input", {
    id,
    class: "in",
    type: hidden ? "password" : "text",
    ...PRIVATE_INPUT,
    enterkeyhint: "next",
    value: words[i],
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": "false",
    "aria-controls": id + "-l",
    "aria-label": label,
  });
  const list = el("ul", { class: "sugg", id: id + "-l", role: "listbox", hidden: true });
  const box = el(
    "div",
    { class: "slot", "data-i": i },
    el("i", { "aria-hidden": "true" }, tag ?? i + 1),
    inp,
    sv("svg", { class: "i mark", "aria-hidden": "true" }, sv("use", { href: "#i-check" })),
    list
  ) as unknown as Slot;
  let opts: string[] = [];
  let sel = 0;
  let rejected = "";

  const close = (): void => {
    list.hidden = true;
    opts = [];
    inp.setAttribute("aria-expanded", "false");
    inp.removeAttribute("aria-activedescendant");
  };
  const mark = (leaving: boolean): void => {
    const v = words[i]!;
    const known = isWord(v);
    const refused = !!v && plain(v) === rejected;
    const ok = !!v && known && !refused;
    const bad = refused || (!!v && !known && leaving);
    box.classList.toggle("ok", ok);
    box.classList.toggle("bad", bad);
    if (bad) inp.setAttribute("aria-invalid", "true");
    else inp.removeAttribute("aria-invalid");
    if (aloud && v && !known && leaving) say(`La palabra ${i + 1} no está en la lista`);
  };
  const set = (v: string): void => {
    words[i] = v;
    inp.value = v;
    mark(false);
    onchange();
  };
  const next = (): void => {
    close();
    delete box.dataset.typing;
    const all = slotsOf(inp);
    const n = all[all.indexOf(box) + 1];
    if (n) inputOf(n).focus();
    else {
      mark(true);
      onfull?.();
    }
  };
  const select = (n: number): void => {
    sel = n;
    [...list.children].forEach((li, j) => li.setAttribute("aria-selected", String(j === sel)));
    inp.setAttribute("aria-activedescendant", `${id}-o${sel}`);
    const li = list.children[sel] as HTMLElement;
    list.scrollTop = li.offsetTop - (list.clientHeight - li.offsetHeight) / 2;
  };
  /** Abre la lista hacia el lado con más sitio entre la cabecera y la barra de abajo o el teclado. */
  const place = (): void => {
    const vv = visualViewport;
    const bar = $("#actions");
    const ceil = Math.max($("header").getBoundingClientRect().bottom, vv?.offsetTop ?? 0);
    const bottom = vv ? vv.offsetTop + vv.height : innerHeight;
    const floor = Math.min(bottom, bar.offsetHeight && !wide.matches ? bar.getBoundingClientRect().top : bottom);
    const r = box.getBoundingClientRect();
    const below = floor - r.bottom - 8;
    const above = r.top - ceil - 8;
    list.style.maxHeight = "";
    const up = list.offsetHeight > below && above > below;
    list.classList.toggle("up", up);
    list.style.maxHeight = Math.max(56, up ? above : below) + "px";
  };
  const show = (): void => {
    const v = words[i]!;
    opts = v && !hidden ? suggest(v) : [];
    if (opts.length === 1 && opts[0] === v) opts = [];
    if (!opts.length) return close();
    list.replaceChildren(
      ...opts.map((w, j) =>
        el(
          "li",
          {
            id: `${id}-o${j}`,
            role: "option",
            onclick: () => {
              set(w);
              next();
            },
          },
          w
        )
      )
    );
    list.hidden = false;
    inp.setAttribute("aria-expanded", "true");
    place();
    select(Math.max(0, opts.findIndex((w) => plain(w) === plain(v))));
  };

  /** Reparte por los huecos varias palabras pegadas de golpe. */
  const spread = (parts: string[]): void => {
    delete box.dataset.typing;
    const all = slotsOf(inp);
    const whole = parts.length === 12;
    const from = whole ? 0 : all.indexOf(box);
    // Con las 12, cada hueco coge la suya aunque solo se pidan tres.
    if (whole) all.forEach((s) => s.setWord(resolveWord(parts[Number(s.dataset.i)]!)));
    else parts.slice(0, all.length - from).forEach((p, k) => all[from + k]!.setWord(resolveWord(p)));
    close();
    const end = from + parts.length;
    const last = inputOf(all[Math.min(all.length, end) - 1]!);
    last.focus();
    if (end >= all.length) onfull?.();
  };

  // Tocar la lista, también para desplazarla, no quita el foco del hueco.
  list.addEventListener("mousedown", (e) => e.preventDefault());
  inp.addEventListener("paste", (e) => {
    const text = e.clipboardData?.getData("text") ?? "";
    // Un campo de una línea junta las palabras que vienen en líneas distintas, y
    // copiando la tarjeta entera llegan mezcladas con sus números y otros textos.
    const parts = findWords(text) ?? (/\n/.test(text.trim()) ? (text.match(/[\p{L}\p{M}]+/gu) ?? []) : []);
    if (parts.length < 2) return;
    e.preventDefault();
    spread(parts);
  });
  inp.addEventListener("input", () => {
    const raw = inp.value.toLowerCase();
    if (/[\s,;]/.test(raw)) {
      const parts = raw.split(/[^\p{L}\p{M}]+/u).filter(Boolean);
      if (parts.length > 1) return spread(parts);
      if (!parts.length) return set("");
      set(resolveWord(parts[0]!));
      return next();
    }
    words[i] = raw.trim();
    box.dataset.typing = "";
    mark(false);
    onchange();
    show();
  });
  inp.addEventListener("keydown", (e) => {
    if (opts.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      select((sel + (e.key === "ArrowDown" ? 1 : -1) + opts.length) % opts.length);
    } else if (e.key === "Escape") close();
    else if (e.key === "Enter") {
      e.preventDefault();
      if (opts.length) set(opts[sel]!);
      else if (words[i]) set(resolveWord(words[i]!));
      if (words[i]) next();
    }
  });
  inp.addEventListener("blur", () => {
    const v = words[i]!;
    const w = resolveWord(v);
    delete box.dataset.typing;
    if (w !== v) set(w);
    close();
    mark(true);
  });
  box.setWord = (v) => {
    set(v);
    mark(true);
  };
  box.reject = () => {
    rejected = plain(words[i]!);
    mark(false);
  };
  if (words[i]) mark(true);
  return box;
}

const GROUPS = [0, 4, 8];
const FOUR = [0, 1, 2, 3];

/** Los 12 huecos, en tres columnas de cuatro como en la tarjeta. */
export function slotGrid(words: string[], o: Omit<SlotOptions, "label">): HTMLElement {
  return el(
    "div",
    { class: "slots", "data-slots": true },
    GROUPS.map((a) => el("div", { class: "group" }, FOUR.map((k) => wordSlot(words, a + k, { ...o, label: `Palabra ${a + k + 1}` }))))
  );
}

/** Pone las 12 en sus huecos, como si se hubieran escrito. */
export function fillSlots(box: Element, words: string[]): void {
  for (const s of box.querySelectorAll<Slot>(".slot")) s.setWord(words[Number(s.dataset.i)]!);
}

/** Enlace para elegir la tarjeta guardada en PDF o una nota con las 12 palabras. */
export function wordsFileLink(onwords: (words: string[]) => void, onerror: (text: string) => void): HTMLElement {
  const pick = async (): Promise<void> => {
    const f = input.files?.[0];
    input.value = ""; // para que elegir otra vez el mismo archivo también cuente
    if (!f) return;
    const r = await wordsFromFile(f);
    if (!input.isConnected) return;
    if ("error" in r) return onerror(r.error);
    onwords(r.words);
    say("12 palabras cargadas");
  };
  const input = el("input", { type: "file", accept: ".pdf,.txt,application/pdf,text/plain", onchange: () => void pick() });
  return el("label", { class: "btn link filebtn" }, "Cargar las palabras de un archivo", input);
}

/** Las 12 palabras para copiarlas a la tarjeta. */
export function wordsCard(ws: string[], veil: boolean): HTMLElement {
  return el(
    "div",
    { class: "card" + (veil ? " veil" : ""), "aria-hidden": veil ? "true" : null },
    GROUPS.map((a) =>
      el("ol", { class: "block", start: a + 1 }, FOUR.map((k) => el("li", {}, el("i", { "aria-hidden": "true" }, a + k + 1), el("span", {}, ws[a + k]))))
    )
  );
}

/** Mientras se teclea una palabra que aún puede completarse no se da por mala. */
function halfTyped(box: Element, ws: string[]): boolean {
  const s = document.activeElement?.closest<HTMLElement>(".slot");
  if (!s || !box.contains(s) || s.dataset.typing == null) return false;
  const v = ws[Number(s.dataset.i)];
  return !!v && !(ws.every(Boolean) && checkCombo(ws).ok) && suggest(v, 2).some((w) => w !== v);
}

/** Qué decir de las 12 palabras; null si faltan o se está escribiendo una. `done`: la última ya está escrita. */
export function comboMsg(ws: string[], box?: Element, done = false): HTMLElement | null {
  if (box && !done && halfTyped(box, ws)) return null;
  if (ws.some((w) => !w)) {
    const bad = box ? [...box.querySelectorAll<HTMLElement>(".slot.bad")].map((s) => Number(s.dataset.i) + 1) : [];
    if (!bad.length) return null;
    return msg(
      "bad",
      bad.length > 1
        ? `Las palabras ${bad.join(", ")} no están en la lista.`
        : `La palabra ${bad[0]} no está en la lista. Mira la tarjeta y elige una de las que aparecen al escribir.`
    );
  }
  const r = checkCombo(ws);
  const n = r.unknown.length;
  if (n) {
    return msg(
      "bad",
      n > 1
        ? `Las palabras ${r.unknown.map((i) => i + 1).join(", ")} no están en la lista. Corrígelas antes de seguir.`
        : `La palabra ${r.unknown[0]! + 1} no está en la lista. Corrígela antes de seguir.`
    );
  }
  if (!r.ok) {
    return msg("bad", el("b", {}, "Las 12 no cuadran entre sí. "), "Alguna está cambiada o fuera de sitio. Compáralas una a una con la tarjeta.");
  }
  return msg("ok", "Las 12 palabras cuadran.");
}

/** Cambia el aviso solo si dice otra cosa, para que no se lea dos veces. */
export function putMsg(fb: Element, m: Element | null): void {
  if ((m?.textContent ?? "") !== fb.textContent) fb.replaceChildren(...(m ? [m] : []));
}
