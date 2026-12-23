import { WrongCombinationError, openCapsuleWithTypedCombination } from "@keyprism/core";
import { comboMsg, fillSlots, putMsg, slotGrid, wordsFileLink } from "../components/wordSlots.js";
import { sameBytes } from "../lib/capsules.js";
import { splitLabel } from "../lib/names.js";
import { PRIVATE_INPUT, el, icon, link, links, msg, paint, say, settled, sv } from "../lib/dom.js";
import { type SecretType, TYPES, asText, checkBitlocker, cleanSecret, guessType, sizeText, timeFor } from "../lib/secretTypes.js";
import { checkCombo, joinWords } from "../lib/words.js";
import { SCREENS, type View, go, refresh, resetOpen, stepper } from "../nav.js";
import { Stage } from "../stage/stage.js";
import { type OpenState, app, clearSecret, clearWords, freshOpen, needsCombo } from "../state.js";
import { openStage, readAgain } from "./read.js";

const isCheck = (o: OpenState): boolean => o.mode === "check";
const steps = (o: OpenState, n: number): HTMLElement => stepper(isCheck(o) ? "comprobar" : "abrir", n);

/* ---------- abrir 2: las palabras ---------- */

function wrongMsg(o: OpenState): HTMLElement {
  if (o.wrong === "other") return msg("bad", el("b", {}, "No se ha podido abrir. "), "Cierra otras aplicaciones y vuelve a intentarlo, o prueba en otro dispositivo.");
  if (o.usePhrase) return msg("bad", el("b", {}, "Esa frase no abre esta hoja. "), "Revisa las mayúsculas, las tildes, los espacios y los signos: tiene que ser idéntica.");
  return msg(
    "bad",
    el("b", {}, "Estas palabras no abren esta hoja. "),
    "Están bien escritas, pero pueden ser las de otra. Si tienes más de una tarjeta, prueba con las demás; si la hoja lleva un código arriba, la buena lo tiene apuntado."
  );
}

SCREENS["abrir-2"] = () => {
  const o = app.open;
  const cap = o.capsule!;
  const name = isCheck(o) ? "Comprobar" : "Abrir";
  const btnText = el("span", {}, name);
  const btn = el("button", { type: "button", class: "btn primary", onclick: () => void attempt() }, icon("open"), btnText);
  const fb = el("div", { "aria-live": "polite" });
  const holder = el("div", {
    // El foco aún no ha llegado al hueco siguiente cuando salta `focusout`.
    onfocusout: () => setTimeout(() => settled(judge), 0),
  });

  const ready = (): boolean => !o.busy && (o.usePhrase ? !!o.phrase.trim() : o.words.every(Boolean) && checkCombo(o.words).ok);
  function judge(done = false): void {
    if (o.busy || o.wrong || o.usePhrase) return;
    putMsg(fb, comboMsg(o.words, holder, done));
  }
  function update(): void {
    o.wrong = "";
    o.kept = false; // cambiadas a mano, ya no son las del secreto anterior
    if (o.usePhrase) fb.replaceChildren();
    settled(judge);
    btn.disabled = !ready();
    const { words, dots, labels } = openStage(o);
    Stage.patch({ words, dots, labels });
  }

  async function attempt(): Promise<void> {
    if (!ready()) return;
    const id = ++o.attempt;
    const gone = (): boolean => app.open !== o || id !== o.attempt;
    o.busy = true;
    o.wrong = "";
    btn.disabled = true;
    btnText.textContent = "Abriendo…";
    fb.replaceChildren(msg("", `Juntando la hoja y ${o.usePhrase ? "la frase" : "las palabras"}. Tarda un momento.`));
    say("Abriendo");
    Stage.patch({ busy: true, labels: { src: ["El secreto", "abriendo"] } });
    await paint();
    if (gone()) return;
    try {
      const secret = await openCapsuleWithTypedCombination(cap.raw, o.usePhrase ? o.phrase : joinWords(o.words));
      if (gone()) return void secret.fill(0);
      o.busy = o.kept = false;
      if (isCheck(o)) {
        secret.fill(0);
        o.verified = true;
        clearWords(o);
        // Uno traído de otra hoja se abre con otras palabras: no dice nada de esta tarjeta.
        const same = app.save.caps?.find((c) => sameBytes(c.raw, cap.raw));
        if (same && (!same.imported || !needsCombo(app.save))) app.save.checks.open = true;
      } else {
        o.secret = secret;
        o.text = asText(secret);
        o.type = guessType(o.text);
        o.left = timeFor(o.type);
      }
      go("abrir-3");
      say(isCheck(o) ? "La hoja se abre bien" : "Secreto abierto");
    } catch (e) {
      if (gone()) return;
      o.busy = false;
      o.wrong = e instanceof WrongCombinationError ? "words" : "other";
      if (btn.isConnected) {
        btn.disabled = false;
        btnText.textContent = name;
        btn.focus();
        fb.replaceChildren(wrongMsg(o));
      } else {
        // Se ha redibujado al girar el móvil.
        refresh();
        document.querySelector<HTMLElement>("#actions .primary")?.focus();
        say(wrongMsg(o).textContent ?? "");
      }
      Stage.patch({ white: 0, busy: false, labels: { src: ["El secreto", "sigue cerrado"] } });
      Stage.fail();
    }
  }

  const drawField = (): void => {
    if (!o.usePhrase) {
      const onfull = (): void => {
        judge(true);
        if (ready()) btn.focus();
        else fb.scrollIntoView({ block: "nearest" });
      };
      holder.replaceChildren(slotGrid(o.words, { onchange: update, hidden: !o.showWords, onfull }));
      return;
    }
    const inp = el("input", {
      id: "phrase",
      class: "in",
      type: o.showWords ? "text" : "password",
      ...PRIVATE_INPUT,
      value: o.phrase,
      oninput: () => {
        o.phrase = inp.value;
        update();
      },
      onkeydown: (e) => {
        if (e.key === "Enter") void attempt();
      },
    });
    holder.replaceChildren(el("div", { class: "field" }, el("label", { for: "phrase" }, "Tu frase"), inp));
  };
  drawField();

  const what = o.usePhrase ? "frase" : "palabras";
  const showText = (): string => (o.showWords ? `Ocultar ${what}` : `Mostrar ${what}`);
  const show = link(showText(), () => {
    o.showWords = !o.showWords;
    drawField();
    show.textContent = showText();
  });
  const clear = (): void => {
    clearWords(o);
    drawField();
    update();
  };
  const load = wordsFileLink(
    (words) => {
      if (app.open !== o || o.busy || !holder.isConnected) return;
      fillSlots(holder, words);
      if (ready()) btn.focus();
    },
    (error) => fb.replaceChildren(msg("bad", error))
  );
  const swap = (): void => {
    clearWords(o);
    o.usePhrase = !o.usePhrase;
    o.wrong = "";
    go("abrir-2", { push: false });
  };

  const lapsed = o.lapsed;
  o.lapsed = false;
  const first = o.wrong
    ? wrongMsg(o)
    : lapsed
      ? msg("", `Han pasado 3 minutos y ${o.usePhrase ? "la frase se ha borrado. Escríbela" : "las 12 palabras se han borrado. Escríbelas"} otra vez.`)
      : o.usePhrase
        ? null
        : comboMsg(o.words);
  if (o.busy) {
    btnText.textContent = "Abriendo…";
    fb.append(msg("", "Juntando la hoja y las palabras. Tarda un momento."));
  } else if (first) fb.append(first);
  btn.disabled = !ready();

  return {
    main: [
      steps(o, 2),
      el("h1", {}, o.usePhrase ? "Ahora, tu frase" : "Ahora, las 12 palabras"),
      el(
        "p",
        { class: "lead" },
        o.usePhrase
          ? "La que elegiste al hacer la hoja, escrita exactamente igual."
          : "En el orden de la tarjeta. Bastan las primeras letras, sin tildes. Si la guardaste en PDF, cárgala."
      ),
      holder,
      fb,
      links(o.usePhrase ? null : load, show, link("Borrar todo", clear), link(o.usePhrase ? "Volver a las 12 palabras" : "Mi hoja usa una frase propia", swap)),
    ],
    actions: [btn],
    aside: el(
      "section",
      { class: "panel" },
      el("h3", {}, "Hoja leída"),
      el("p", {}, el("b", {}, cap.label)),
      el(
        "p",
        { class: "muted small" },
        o.usePhrase
          ? "Las hojas hechas con una versión anterior podían cerrarse con una frase en vez de 12 palabras."
          : "Cada palabra acertada alarga el segundo haz. Cuando llega al prisma, ya puedes abrir."
      )
    ),
    stage: openStage(o),
  };
};

/* ---------- abrir 3: el secreto ---------- */

const ADVICE: Record<SecretType, string> = {
  bitlocker: "Escribe las cifras en la pantalla azul del ordenador bloqueado. Los guiones se ponen solos.",
  "2fa": "Cada código sirve una sola vez. Tacha el que uses.",
  wallet: "Introdúcelas en el orden numerado. No las escribas en una web ni se las leas a nadie.",
  password: "Respeta mayúsculas y signos.",
  file: "Cópialo y pégalo donde te lo pidan.",
};

/** Con la palabra de la que se habla: las 12 palabras o la frase propia. */
const keyText = (o: OpenState): string => (o.usePhrase ? "la frase" : "las 12 palabras");

const numbered = (cls: string, items: string[]): HTMLElement =>
  el("ol", { class: cls }, items.map((t, i) => el("li", {}, el("i", { "aria-hidden": "true" }, i + 1), el("span", {}, t))));

function secretView(t: string, type: SecretType): HTMLElement {
  if (type === "bitlocker") return numbered("bl", checkBitlocker(t).groups);
  if (type === "2fa") return numbered("codes", t.trim().split("\n").map((l) => l.trim()));
  if (type === "wallet") return numbered("words", t.trim().split(/\s+/));
  return el("pre", { class: "raw", tabindex: "0" }, t);
}

export function hideSecret(why: "time" | "user"): void {
  const o = app.open;
  clearSecret(o);
  clearWords(o);
  o.expired = why;
  go("abrir-3", { push: false });
  say("Secreto oculto");
}

function finish(): void {
  const back = app.open.fromSave && app.save.caps;
  resetOpen("open");
  go(back ? "guardar-4" : "inicio");
}

/** Tiempo que se conservan las palabras sin usarlas al pasar de un secreto a otro. */
const KEEP_MS = 180_000;

function openAnother(old: OpenState): void {
  const o: OpenState = {
    ...freshOpen("open"),
    words: [...old.words],
    usePhrase: old.usePhrase,
    phrase: old.phrase,
    kept: true,
    fromSave: old.fromSave,
  };
  clearSecret(old);
  clearWords(old);
  app.open = o;
  const lapse = (): void => {
    if (app.open !== o || !o.kept) return; // ya se usaron o se cambiaron
    if (o.busy) return void setTimeout(lapse, 1000);
    clearWords(o);
    o.lapsed = true;
    if (!app.screen.startsWith("abrir")) return;
    if (!o.cameraOn) refresh(); // con la cámara en marcha se quedaría en negro un instante
    say(`Han pasado 3 minutos: ${keyText(o)} se ${o.usePhrase ? "ha" : "han"} borrado`);
  };
  setTimeout(lapse, KEEP_MS);
  go("abrir-1");
}

function verifiedView(o: OpenState): View {
  return {
    main: [
      steps(o, 3),
      sv(
        "svg",
        { class: "big-ok", viewBox: "0 0 96 96", "aria-hidden": "true" },
        sv("circle", { cx: 48, cy: 48, r: 44, pathLength: 100 }),
        sv("path", { d: "M29 50l13 13 26-28", pathLength: 100 })
      ),
      el("h1", {}, "La hoja se abre bien"),
      el(
        "p",
        { class: "lead" },
        `«${o.capsule!.label}» se ha abierto con ${o.usePhrase ? "tu frase" : "tus 12 palabras"}. El contenido no se ha mostrado y ${o.usePhrase ? "la frase ya se ha" : "las palabras ya se han"} borrado.`
      ),
      msg("", "Vuelve a guardar la hoja y la tarjeta en sitios distintos. Repite esta prueba una vez al año."),
    ],
    actions: [
      el("button", { type: "button", class: "btn primary", onclick: finish }, o.fromSave && app.save.caps ? "Volver a mi hoja" : "Terminar"),
      link("Comprobar otro código", () => readAgain(o)),
    ],
    stage: { white: 1, sheet: 1, words: 1, flow: "in", labels: { src: ["Se abre", "sin mostrar nada"], sheet: ["La hoja", "bien"], words: [o.usePhrase ? "Tu frase" : "12 palabras", "bien"] } },
  };
}

function hiddenView(o: OpenState): View {
  const also = `También se ${o.usePhrase ? "ha" : "han"} borrado ${keyText(o)}.`;
  return {
    main: [
      steps(o, 3),
      el("h1", {}, "Secreto oculto"),
      el("p", { class: "lead" }, `${o.expired === "time" ? "Se ha ocultado al acabar el tiempo." : "Lo has ocultado."} ${also}`),
      msg("", `Para verlo otra vez, escribe ${keyText(o)}. La hoja sigue leída.`),
    ],
    actions: [
      el("button", { type: "button", class: "btn primary", onclick: () => go("abrir-2") }, o.usePhrase ? "Volver a escribir la frase" : "Volver a escribir las palabras"),
      link("Terminar", finish),
    ],
    stage: { white: 0, sheet: 1, words: 0, flow: "in", labels: { src: ["El secreto", "cerrado"], sheet: ["La hoja", "leída"], words: [o.usePhrase ? "Tu frase" : "12 palabras", o.usePhrase ? "borrada" : "borradas"] } },
  };
}

function fileName(label: string, text: boolean): string {
  // Sin el usuario: detrás de él no se vería la extensión que lleva el nombre.
  const safe = splitLabel(label).name.replace(/[\\/:*?"<>|\p{Cc}]/gu, "_").replace(/^\.+/, "").trim() || "secreto";
  return /\.[A-Za-z0-9]{1,8}$/.test(safe) ? safe : safe + (text ? ".txt" : ".bin");
}

async function copyText(t: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(t);
    return true;
  } catch {
    // En `file://` y en navegadores antiguos no hay API de portapapeles.
    const area = el("textarea", { style: "position:fixed;opacity:0" });
    area.value = t;
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok;
  }
}

/** El tipo se deduce del texto, así que un archivo corto puede parecer una contraseña o unos códigos. */
const mayBeFile = (text: string, type: SecretType): boolean => (type !== "bitlocker" && type !== "wallet") || cleanSecret(type, text) !== text;

function secretScreen(o: OpenState, secret: Uint8Array): View {
  const { text, type } = o;
  let max = Math.max(timeFor(type), o.left);
  let timer: ReturnType<typeof setInterval> | undefined;
  let url = "";

  const count = el("b");
  const round = 2 * Math.PI * 22;
  const arc = sv("circle", { class: "p", cx: 26, cy: 26, r: 22, "stroke-dasharray": round });
  const ring = sv("svg", { class: "ring", viewBox: "0 0 52 52", "aria-hidden": "true" }, sv("circle", { class: "t", cx: 26, cy: 26, r: 22 }), arc);
  const tick = (): void => {
    count.textContent = `${Math.floor(o.left / 60)}:${String(o.left % 60).padStart(2, "0")}`;
    arc.style.strokeDashoffset = String(round * (1 - o.left / max));
  };
  const more = (): void => {
    o.left += 60;
    max = Math.max(max, o.left);
    tick();
    say("Un minuto más");
  };

  const note = el("p", { class: "muted small", "aria-live": "polite" });
  const save = (): void => {
    URL.revokeObjectURL(url);
    url = URL.createObjectURL(new Blob([secret.slice()], { type: "application/octet-stream" }));
    el("a", { href: url, download: fileName(o.capsule!.label, text !== null) }).click();
    note.textContent = "El archivo guardado ya no está cifrado. Bórralo cuando termines de usarlo.";
  };
  const copyLabel = el("span", {}, "Copiar");
  const copy = async (e: { currentTarget: HTMLElement }): Promise<void> => {
    const button = e.currentTarget;
    const ok = await copyText(text ?? "");
    button.focus({ preventScroll: true });
    copyLabel.textContent = ok ? "Copiado" : "No se pudo copiar";
    note.textContent = ok
      ? "Está en el portapapeles. Cuando lo pegues, copia cualquier otra cosa para borrarlo."
      : "Selecciónalo y cópialo a mano.";
    setTimeout(() => (copyLabel.textContent = "Copiar"), 2200);
  };
  const saveButton = (cls: string): HTMLElement => el("button", { type: "button", class: "btn " + cls, onclick: save }, icon("sheet"), "Guardar como archivo");

  return {
    main: [
      steps(o, 3),
      el("h1", {}, o.capsule!.label),
      el(
        "div",
        { class: "timer" },
        ring,
        el("p", {}, "Se oculta en ", count),
        el("button", { type: "button", class: "btn", onclick: more }, "Más tiempo")
      ),
      el(
        "div",
        { class: "secret" },
        text !== null
          ? secretView(text, type)
          : el("p", { class: "binary" }, icon("key"), el("span", {}, `Es un archivo de ${sizeText(secret.length)} que no se puede enseñar como texto.`))
      ),
      el("p", { class: "muted" }, text !== null ? ADVICE[type] : "Guárdalo en este dispositivo para usarlo."),
      note,
      el(
        "div",
        { class: "row" },
        el("button", { type: "button", class: "btn ghost", onclick: () => openAnother(o) }, icon("open"), "Abrir otro secreto de esta hoja"),
        text !== null && mayBeFile(text, type) ? saveButton("ghost") : null
      ),
    ],
    actions: [
      text !== null ? el("button", { type: "button", class: "btn primary", onclick: copy }, icon("copy"), copyLabel) : saveButton("primary"),
      el(
        "div",
        { class: "row" },
        el("button", { type: "button", class: "btn", onclick: () => hideSecret("user") }, "Ocultar ahora"),
        el("button", { type: "button", class: "btn ghost", onclick: finish }, "He terminado")
      ),
    ],
    aside: el(
      "section",
      { class: "panel" },
      el("h3", {}, "Antes de irte"),
      el("p", { class: "muted small" }, `Si hay alguien mirando o compartes pantalla, pulsa «Ocultar ahora». Al salir de aquí se borran el secreto y ${o.usePhrase ? "la frase" : "las palabras"}.`)
    ),
    stage: {
      white: 1,
      gems: 0,
      sheet: 1,
      words: 1,
      flow: "in",
      labels: { src: ["Abierto", TYPES[type].short], sheet: ["La hoja", "leída"], words: [o.usePhrase ? "Tu frase" : "12 palabras", o.usePhrase ? "encaja" : "encajan"] },
    },
    after: () => {
      tick();
      // Se descuenta por reloj: los temporizadores se frenan con la pestaña oculta.
      let last = Date.now();
      timer = setInterval(() => {
        const s = Math.floor((Date.now() - last) / 1000);
        if (s <= 0) return;
        const before = o.left;
        last += s * 1000;
        o.left = Math.max(0, o.left - s);
        tick();
        if (before > 15 && o.left <= 15 && o.left) say(`Quedan ${o.left} segundos`);
        if (!o.left) hideSecret("time");
      }, 250);
    },
    leave: () => {
      clearInterval(timer);
      if (url) URL.revokeObjectURL(url);
    },
  };
}

SCREENS["abrir-3"] = () => {
  const o = app.open;
  if (o.verified) return verifiedView(o);
  if (o.expired || !o.secret) return hiddenView(o);
  return secretScreen(o, o.secret);
};
