import "./style.css";
import { ensureSodiumReady } from "@keyprism/core";
import { mountSheet } from "./components/sheet.js";
import { $, el, icon, msg, wide } from "./lib/dom.js";
import { isEmpty } from "./lib/secretTypes.js";
import { go, refresh, startHistory } from "./nav.js";
import "./screens/home.js";
import { hideSecret } from "./screens/open.js";
import "./screens/read.js";
import "./screens/save.js";
import { motionOn } from "./stage/fx.js";
import { Stage } from "./stage/stage.js";
import { app, clearWords, onlyHere, unsaved } from "./state.js";

const root = document.documentElement;

function remember(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Navegación privada o almacenamiento bloqueado: la elección dura lo que la visita.
  }
}

/* ---------- tema ---------- */

const themeBtn = $("#theme");

function showTheme(): void {
  const dark = root.dataset.theme !== "light";
  themeBtn.replaceChildren(icon(dark ? "sun" : "moon"));
  themeBtn.setAttribute("aria-label", dark ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
  $<HTMLMetaElement>("#themecolor").content = dark ? "#110d14" : "#f9f7fb";
}

themeBtn.addEventListener("click", () => {
  const flip = (): void => {
    root.dataset.theme = root.dataset.theme === "light" ? "dark" : "light";
    remember("keyprism-theme", root.dataset.theme);
    showTheme();
    Stage.rebuild();
  };
  const r = themeBtn.getBoundingClientRect();
  root.style.setProperty("--vx", r.x + r.width / 2 + "px");
  root.style.setProperty("--vy", r.y + r.height / 2 + "px");
  if (Stage.moving() && document.startViewTransition) document.startViewTransition(flip);
  else flip();
});
showTheme();

/* ---------- animaciones ---------- */

if (Stage.canMove) {
  const button = el("button", { type: "button", class: "hbtn", id: "motion", onclick: () => setMotion(!motionOn(), true) });
  themeBtn.before(button);

  function setMotion(on: boolean, chosen: boolean): void {
    root.dataset.motion = on ? "on" : "off";
    if (chosen) remember("keyprism-motion", root.dataset.motion);
    button.replaceChildren(icon(on ? "pause" : "play"));
    button.title = on ? "Quitar animaciones" : "Poner animaciones";
    button.setAttribute("aria-label", button.title);
    if (on && chosen) {
      // Volver a ponerlas no repite las entradas: taparían un momento el secreto abierto.
      for (const a of document.getAnimations()) {
        if (a instanceof CSSAnimation && a.effect?.getTiming().iterations !== Infinity) a.finish();
      }
    }
    Stage.rebuild();
    if (on && chosen) Stage.kick(-1.6);
  }
  setMotion(motionOn(), false);
  matchMedia("(prefers-reduced-motion:reduce)").addEventListener("change", (e) => {
    let chosen: string | null = null;
    try {
      chosen = localStorage.getItem("keyprism-motion");
    } catch {
      // Sin almacenamiento manda la preferencia del sistema.
    }
    if (!chosen) setMotion(!e.matches, false);
  });
}

/* ---------- ventana ---------- */

$("#home").addEventListener("click", () => go("inicio"));

let drawnWide = wide.matches;
wide.addEventListener("change", () => {
  // El papel es más estrecho que la pantalla: redibujar entonces cambiaría lo que se está imprimiendo.
  if (matchMedia("print").matches || drawnWide === wide.matches) return;
  drawnWide = wide.matches;
  if (ready && !app.save.encrypting) refresh();
});
document.addEventListener("visibilitychange", () => {
  document.body.classList.toggle("paused", document.hidden);
  document.body.classList.toggle("away", document.hidden);
});
addEventListener("beforeprint", mountSheet);
// Que ni el secreto ni las palabras sobrevivan en la caché de atrás y adelante del navegador.
addEventListener("pagehide", () => {
  const o = app.open;
  if (app.screen === "abrir-3" && o.secret) return hideSecret("user");
  if (!app.screen.startsWith("abrir")) return;
  const { kept } = o;
  clearWords(o);
  if (app.screen === "abrir-2") {
    o.attempt++;
    o.busy = false;
    o.wrong = "";
    refresh();
  } else if (kept && !o.cameraOn) refresh(); // decía que las palabras seguían puestas
});
addEventListener("beforeunload", (e) => {
  const g = app.save;
  const pending = g.items.length > 0 || !isEmpty(g.draft);
  if (onlyHere(g) || (pending && (!(g.checks.print || g.saved) || unsaved(g)))) e.preventDefault();
});

/* ---------- arranque ---------- */

let ready = false;

async function start(): Promise<void> {
  try {
    await ensureSodiumReady();
  } catch {
    $("#flow").replaceChildren(
      el("h1", {}, "Este navegador no puede abrir hojas"),
      msg("bad", "No se ha podido cargar el motor de cifrado. Actualiza el navegador o prueba en otro dispositivo. La hoja impresa sigue siendo válida.")
    );
    return;
  }
  ready = true;
  startHistory(() => {
    const done = app.save.editing != null ? "Guardar cambios" : "Añadir a la hoja";
    $("#secfb").append(msg("bad", `Este secreto está a medias. Pulsa «${done}» o «Cancelar» antes de seguir.`));
  });
}
void start();
