import { mountSheet } from "../components/sheet.js";
import { el, icon, link, links, say, wide } from "../lib/dom.js";
import { SCREENS, go, guard, resetOpen } from "../nav.js";
import type { StageState } from "../stage/geometry.js";
import { Stage } from "../stage/stage.js";
import { type OpenMode, app, freshSave, onlyHere, secretsLabel } from "../state.js";
import { cardWarning } from "./saveFiles.js";

export function startOpen(mode: OpenMode, fromSave = false): void {
  resetOpen(mode);
  app.open.fromSave = fromSave;
  go("abrir-1");
}

/** Interruptores de la portada: qué pasa si falta la hoja o faltan las palabras. */
const trial = { sheet: true, words: true, used: false };

function homeStage(): Partial<StageState> {
  const { sheet, words, used } = trial;
  return {
    white: sheet && words ? 1 : 0,
    sheet: sheet ? 1 : 0,
    words: words ? 1 : 0,
    flow: used ? "in" : "out",
    labels: {
      sheet: ["La hoja", sheet ? "el papel" : "falta"],
      words: ["12 palabras", words ? "la tarjeta" : "faltan"],
      src: ["Tu secreto", !used ? "se reparte" : sheet && words ? "se abre" : "cerrado"],
    },
  };
}

function trialText(): string {
  if (trial.sheet && trial.words) return "Con las dos cosas juntas, el secreto se abre.";
  if (trial.sheet) return "Solo con la hoja no se abre nada: quien la encuentre no puede leerla.";
  if (trial.words) return "Solo con las palabras no se abre nada: falta el papel.";
  return "Sin nada de las dos, no hay por dónde empezar.";
}

function trialPanel(): HTMLElement {
  const verdict = el("p", { class: "verdict muted", "aria-live": "polite" }, trialText());
  const toggle = (k: "sheet" | "words", text: string): HTMLElement =>
    el(
      "button",
      {
        type: "button",
        class: "sw",
        role: "switch",
        "aria-checked": String(trial[k]),
        onclick: (e) => {
          trial[k] = !trial[k];
          trial.used = true;
          e.currentTarget.setAttribute("aria-checked", String(trial[k]));
          verdict.textContent = trialText();
          Stage.patch(homeStage());
        },
      },
      el("i", { "aria-hidden": "true" }),
      text
    );
  return el(
    "section",
    { class: "try panel", "aria-label": "Prueba qué pasa si falta algo" },
    el("h3", {}, "Prueba a quitar una de las dos"),
    el("div", { class: "try-row" }, toggle("sheet", "La hoja"), toggle("words", "Las 12 palabras")),
    verdict
  );
}

SCREENS.inicio = () => {
  resetOpen("open");
  const g = app.save;
  const pending = g.items.length;
  const saveText = pending ? "Seguir con tu hoja" : "Guardar secretos";
  const startSave = (): void => go(pending ? guard(g.caps ? "guardar-4" : "guardar-1") : "guardar-1");
  const discard = (): void => {
    app.save = freshSave();
    mountSheet();
    go("inicio", { push: false });
    say("Borrado");
  };
  const warning = el("div");
  const askDiscard = (): void => {
    if (!onlyHere(g)) return discard();
    warning.replaceChildren(cardWarning(g, { held: "La tengo, borrar todo", anyway: "Borrar todo igualmente", leave: discard }));
    warning.scrollIntoView({ block: "center" });
  };
  const door = (cls: string, name: string, title: string, text: string, onclick: () => void): HTMLElement =>
    el("button", { type: "button", class: "door " + cls, onclick }, icon(name), el("b", {}, title), el("span", {}, text));

  return {
    main: [
      el("h1", { class: "home-h1" }, "Tu secreto, partido en dos."),
      el(
        "p",
        { class: "lead" },
        "Tus claves van cifradas en una hoja impresa. Las 12 palabras que las abren, en una tarjeta aparte. Con solo una de las dos no se lee nada."
      ),
      el(
        "div",
        { class: "doors" },
        door("primary", "open", "Abrir una hoja", "Tengo el papel y la tarjeta con las palabras.", () => startOpen("open")),
        door("", "sheet", saveText, pending ? `Tienes ${secretsLabel(pending)} sin cerrar.` : "Quiero preparar una hoja nueva.", startSave)
      ),
      el(
        "div",
        {},
        el(
          "p",
          { class: "status" },
          icon("offline"),
          wide.matches ? "¿Ya tienes una hoja impresa? Comprueba de vez en cuando que se abre." : "Funciona sin conexión · nada sale de este móvil"
        ),
        links(
          link("Comprobar una hoja", () => startOpen("check")),
          pending || onlyHere(g)
            ? link(pending ? `Borrar lo que estabas guardando (${secretsLabel(pending)})` : "Borrar las palabras de la hoja que hiciste", askDiscard)
            : null
        ),
        warning
      ),
    ],
    actions: [
      el("button", { type: "button", class: "btn primary", onclick: () => startOpen("open") }, icon("open"), "Abrir una hoja"),
      el("button", { type: "button", class: "btn", onclick: startSave }, icon("sheet"), saveText),
    ],
    aside: wide.matches ? trialPanel() : null,
    stage: homeStage(),
  };
};
