import { $, el, hush, icon, wide } from "./lib/dom.js";
import type { StageState } from "./stage/geometry.js";
import { Stage } from "./stage/stage.js";
import {
  type OpenMode,
  type ScreenName,
  app,
  clearSecret,
  clearWords,
  freshOpen,
  needsCombo,
  unsaved,
} from "./state.js";

type Part = Node | null | undefined | false;

export interface View {
  main: Part[];
  actions?: Part[];
  aside?: Part;
  stage: Partial<StageState>;
  /** Se llama con la pantalla ya puesta. */
  after?: () => void;
  /** Se llama antes de quitarla: apaga cámara, temporizadores y URL. */
  leave?: () => void;
}

export const SCREENS = {} as Record<ScreenName, () => View>;

const MODE_HASH: Record<OpenMode, string> = { open: "abrir-1", check: "comprobar", import: "traer" };
const HASH_MODE: Record<string, OpenMode> = { "abrir-1": "open", comprobar: "check", traer: "import" };
/** Direcciones de la versión anterior: puede haberlas guardadas en marcadores. */
const OLD_HASH: Record<string, ScreenName> = { crear: "guardar-1", descifrar: "abrir-1" };

/** Empieza a leer otra hoja, sin dejar en memoria nada de la anterior. */
export function resetOpen(mode: OpenMode): void {
  const old = app.open;
  old.attempt++;
  clearSecret(old);
  clearWords(old);
  app.open = freshOpen(mode);
}

/** Pantalla a la que se puede ir de verdad con lo que hay hecho. */
export function guard(name: ScreenName): ScreenName {
  const g = app.save;
  const o = app.open;
  if (/^guardar-[234]$/.test(name) && (!g.items.length || unsaved(g))) return "guardar-1";
  if (/^guardar-[23]$/.test(name) && !needsCombo(g)) return "guardar-1";
  if (name === "guardar-3" && !(g.combo && g.comboMode === "new")) return "guardar-2";
  if (name === "guardar-4" && needsCombo(g)) {
    if (!g.combo) return "guardar-2";
    if (g.comboMode === "new" && g.card === "hand" && !g.carded && !g.caps) return "guardar-3";
  }
  if (name === "abrir-2" && !o.capsule) return "abrir-1";
  if (name === "abrir-3" && !(o.secret || o.expired || o.verified)) return o.capsule ? "abrir-2" : "abrir-1";
  return name;
}

let leave: (() => void) | undefined;
let entering: ReturnType<typeof setTimeout> | undefined;

interface GoOptions {
  push?: boolean;
  focus?: boolean;
  animate?: boolean;
}

export function go(name: ScreenName, { push = true, focus = true, animate = true }: GoOptions = {}): void {
  const from = app.screen;
  // Mientras se cifra no se puede volver a cambiar las palabras ni los secretos:
  // la hoja saldría con unas palabras y la tarjeta con otras.
  if (app.save.encrypting && name.startsWith("guardar-")) {
    if (from === "guardar-4") {
      history.pushState({ kp: 1 }, "", "#guardar-4");
      return;
    }
    name = "guardar-4";
  }
  leave?.();
  leave = undefined;
  const o = app.open;
  if (name !== from) {
    // Salir mientras se abre anula ese intento.
    if (from === "abrir-2") {
      o.attempt++;
      o.busy = false;
      o.wrong = "";
    }
    if (from === "abrir-1") o.cameraOn = false;
    if (from === "abrir-3") {
      clearSecret(o);
      if (!o.kept) clearWords(o);
      o.expired = "";
      o.verified = false;
    }
    // Un aviso puede llevar una palabra mal escrita: no se queda en la página.
    hush();
  }
  app.screen = name;

  const shell = $("#shell");
  const had = shell.contains(document.activeElement);
  shell.dataset.screen = name;
  shell.classList.remove("typing", "enter");
  const view = SCREENS[name]();
  leave = view.leave;
  const fill = (id: string, parts: Part[]): void => $(id).replaceChildren(...parts.filter((p): p is Node => !!p));
  fill("#flow", view.main);
  fill("#actions", view.actions ?? []);
  fill("#aside", [view.aside]);
  Stage.set(view.stage);

  if (push) history.pushState({ kp: 1 }, "", "#" + (name === "abrir-1" ? MODE_HASH[app.open.mode] : name));
  if (animate) {
    void shell.offsetWidth; // reinicia la entrada si la anterior no había acabado
    shell.classList.add("enter");
    clearTimeout(entering);
    entering = setTimeout(() => shell.classList.remove("enter"), 800);
  }
  // También al cambiar de contenido sin cambiar de pantalla (añadir un secreto,
  // pasar de foto a teclear): si no, el título queda bajo la cabecera.
  if (push || focus || name !== from) window.scrollTo(0, 0);
  const h1 = document.querySelector<HTMLElement>("#flow h1");
  if (h1) {
    h1.tabIndex = -1;
    if (focus || had) h1.focus({ preventScroll: true });
  }
  view.after?.();
}

/** Vuelve a dibujar la pantalla actual sin contarlo como un paso. */
export const refresh = (): void => go(app.screen, { push: false, animate: false, focus: false });

function visit(hash: string): { to: ScreenName; asked: ScreenName } {
  const mode = HASH_MODE[hash];
  if (mode) {
    if (app.open.mode !== mode) resetOpen(mode);
    return { to: "abrir-1", asked: "abrir-1" };
  }
  if (hash.startsWith("abrir-") && app.open.mode === "import") resetOpen("open");
  const asked = (hash in SCREENS ? hash : "inicio") as ScreenName;
  return { to: guard(asked), asked };
}

/** `onBlocked`: se ha pulsado Adelante con un secreto a medio escribir. */
export function startHistory(onBlocked: () => void): void {
  const base = location.href.split("#")[0]!;
  const typed = (hash: string): ScreenName => OLD_HASH[hash] ?? "inicio";
  addEventListener("popstate", (e) => {
    const hash = location.hash.slice(1) || "inicio";
    if (!(e.state as { kp?: number } | null)?.kp) {
      // Escrito a mano en la barra: solo valen las direcciones antiguas.
      const to = typed(hash);
      if (to === "abrir-1") resetOpen("open");
      history.replaceState({ kp: 1 }, "", to === "inicio" ? base : "#" + to);
      go(to, { push: false });
      return;
    }
    const { to, asked } = visit(hash);
    go(to, { push: false });
    if (to !== asked && to === "guardar-1" && unsaved(app.save)) onBlocked();
  });
  const first = typed(location.hash.slice(1));
  history.replaceState({ kp: 1 }, "", base);
  go(first, { push: first !== "inicio", focus: false });
}

const STEPS = {
  guardar: ["Qué guardas", "12 palabras", "Tu tarjeta", "Tu hoja"],
  abrir: ["La hoja", "Las palabras", "Tu secreto"],
  comprobar: ["La hoja", "Las palabras", "Resultado"],
} as const;

export function stepper(kind: keyof typeof STEPS, n: number): HTMLElement {
  const g = app.save;
  const names: readonly string[] = STEPS[kind];
  const saving = kind === "guardar";
  const target = (i: number): ScreenName => `${saving ? "guardar" : "abrir"}-${i}` as ScreenName;
  const can = (i: number): boolean => {
    if (i >= n) return false;
    if (!saving) return n < 3 && i === 1;
    if (g.encrypting) return false;
    if (i > 1 && !needsCombo(g)) return false;
    return !(i === 3 && (g.comboMode === "have" || g.card === "file"));
  };
  if (!wide.matches) {
    let prev = n - 1;
    while (prev && !can(prev)) prev--;
    const back = (): void => {
      if (prev) go(target(prev));
      else if (saving && app.screen === "abrir-1") go("guardar-1"); // se estaba trayendo un secreto de otra hoja
      else go(!saving && app.open.fromSave && g.caps ? "guardar-4" : "inicio");
    };
    return el(
      "nav",
      { class: "mstep", "aria-label": "Pasos" },
      el("button", { type: "button", class: "iconbtn", "aria-label": "Atrás", disabled: saving && g.encrypting, onclick: back }, icon("chev")),
      el(
        "div",
        {},
        el("p", {}, `Paso ${n} de ${names.length} · `, el("b", {}, names[n - 1])),
        el("div", { class: "bar", "aria-hidden": "true" }, names.map((_, j) => el("i", { class: j < n ? "on" : null })))
      )
    );
  }
  return el(
    "nav",
    { "aria-label": "Pasos" },
    el(
      "ol",
      { class: "steps" },
      names.map((t, j) => {
        const i = j + 1;
        const done = i < n;
        return el(
          "li",
          {},
          el(
            "button",
            {
              type: "button",
              class: done ? "done" : "",
              "aria-current": i === n ? "step" : null,
              disabled: !can(i),
              "aria-label": `Paso ${i} de ${names.length}: ${t}${done ? ", hecho" : ""}`,
              onclick: () => go(target(i)),
            },
            el("span", {}, t)
          )
        );
      })
    )
  );
}
