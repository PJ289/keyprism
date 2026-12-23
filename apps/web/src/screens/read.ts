import { QrChunkCollector, QrChunkError, decodeCapsule } from "@keyprism/core";
import { codeEditor } from "../components/codeLines.js";
import { CameraScanner, prepareVideoElement } from "../lib/cameraScanner.js";
import { codeOf, sameBytes } from "../lib/capsules.js";
import { decodeAnyPayload } from "../lib/capsuleText.js";
import { $, PRIVATE_INPUT, el, icon, link, links, msg, paint, say, wide } from "../lib/dom.js";
import { decodeQrFromImageFile } from "../lib/scanQrFromImage.js";
import { isEmpty } from "../lib/secretTypes.js";
import { goodDots } from "../lib/words.js";
import { SCREENS, type View, go, refresh, resetOpen, stepper } from "../nav.js";
import type { StageState } from "../stage/geometry.js";
import { type OpenState, type ReadMethod, app, clearWords, dropSheet } from "../state.js";

const NOT_KEYPRISM = "Ese código no es de Keyprism. Busca los cuadrados de puntos que hay en la hoja, junto al nombre de cada secreto.";

/** Un archivo abierto desde el disco no puede pedir permiso de cámara, pero sí recibir una foto. */
const liveCamera = (): boolean => /^https?:$/.test(location.protocol) && isSecureContext && !!navigator.mediaDevices?.getUserMedia;

export function openStage(o: OpenState): Partial<StageState> {
  const read = !!o.capsule;
  if (o.mode === "import") {
    return {
      white: 0,
      sheet: 0,
      words: 0,
      flow: "in",
      labels: { src: ["Tu hoja nueva", "lo recibe cerrado"], sheet: ["La otra hoja", "sin leer"], words: ["12 palabras", "no hacen falta"] },
    };
  }
  const dots = goodDots(o.words);
  const n = dots.filter(Boolean).length;
  const phrase = o.usePhrase && !!o.phrase.trim();
  return {
    white: 0,
    sheet: read ? 1 : 0,
    words: o.usePhrase ? Number(phrase) : n / 12,
    dots: o.usePhrase ? dots.map(() => phrase) : dots,
    flow: "in",
    labels: {
      src: ["El secreto", "cerrado"],
      sheet: ["La hoja", read ? "leída" : "sin leer"],
      words: o.usePhrase ? ["Tu frase", phrase ? "escrita" : "falta"] : ["12 palabras", n ? `${n} de 12` : "faltan"],
    },
  };
}

/* ---------- lo leído ---------- */

const nameOf = (raw: Uint8Array): string => decodeCapsule(raw).label || "Sin nombre";

/** Añade a la hoja en curso un secreto de otra, tal como está. */
function bring(o: OpenState, raw: Uint8Array): boolean {
  const g = app.save;
  const label = nameOf(raw);
  const has = g.items.some((i) => i.kind === "imported" && sameBytes(i.raw, raw)) || g.caps?.some((c) => sameBytes(c.raw, raw));
  if (has) {
    o.collector = null;
    o.readError = `«${label}» ya está en tu hoja. Lee otro código.`;
    return false;
  }
  g.items.push({ kind: "imported", label, raw });
  g.undo = [];
  dropSheet(g);
  g.adding = !isEmpty(g.draft);
  g.notice = `«${label}» ya está en la hoja.${g.adding ? " Sigue con el que estabas escribiendo." : ""}`;
  go("guardar-1");
  say(g.notice);
  return true;
}

/** Devuelve false si no sirve; el motivo queda en `readError` y lo enseña quien llama. */
function accept(raw: Uint8Array): boolean {
  const o = app.open;
  if (o.mode === "import") return bring(o, raw);
  const label = nameOf(raw);
  void codeOf(raw).then((code) => {
    if (app.open !== o || app.screen !== "abrir-1") return;
    o.capsule = { raw, label, code };
    o.collector = null;
    o.readError = "";
    o.foreign = null;
    o.lines = [""];
    o.pasted = "";
    o.cameraOn = false;
    go("abrir-1", { push: false });
    say(`Hoja leída: ${label}. ${o.kept ? "Las palabras siguen puestas." : "Ahora necesitas las 12 palabras."}`);
  });
  return true;
}

/** Código suelto (tecleado o el de un secreto que cabe en un QR), o null si no es de Keyprism. */
function decode(text: string): Uint8Array | null {
  try {
    const raw = decodeAnyPayload(text);
    decodeCapsule(raw);
    return raw;
  } catch {
    return null;
  }
}

/** Suma el contenido de un QR a lo ya leído. Devuelve true si con ese está completo. */
function ingest(o: OpenState, text: string): boolean {
  o.readError = "";
  o.foreign = null;
  o.repeated = false;
  const col = (o.collector ??= new QrChunkCollector());
  try {
    o.repeated = !col.add(text);
  } catch (e) {
    if (!(e instanceof QrChunkError)) throw e;
    if (/^KP1:/.test(text) || decode(text)) o.foreign = text;
    else o.readError = NOT_KEYPRISM;
    return false;
  }
  if (!col.isComplete()) return false;
  const several = col.totalExpected! > 1;
  o.collector = null;
  const raw = decode(col.assemble());
  if (raw) return accept(raw);
  o.readError = several
    ? "Los códigos leídos no encajan entre sí: hay alguno de otro secreto. Empieza de nuevo y lee solo los que van bajo un mismo nombre."
    : NOT_KEYPRISM;
  return false;
}

function progressText(o: OpenState): string {
  const col = o.collector;
  if (!col?.scannedCount) return "";
  return `Leídos ${col.scannedCount} de ${col.totalExpected} códigos. `;
}

function missingText(col: QrChunkCollector): string {
  const m = col.missingIndexes();
  if (m.length === 1) return `Falta el QR ${m[0]}.`;
  if (m.length > 8) return "Sigue con los que faltan, en cualquier orden.";
  return `Faltan los QR ${m.join(", ").replace(/, (\d+)$/, " y $1")}.`;
}

/** Avisos de la lectura; se cambian en su sitio, sin redibujar la cámara. */
function status(o: OpenState): Node[] {
  const col = o.collector?.scannedCount ? o.collector : null;
  const out: Node[] = [];
  if (o.busy) return [msg("", "Leyendo la foto…")];
  if (col) out.push(msg("ok", el("b", {}, progressText(o)), o.repeated ? "Ese ya lo tenías. " : "", missingText(col)));
  if (o.foreign) {
    const other = o.foreign;
    const restart = (): void => {
      o.collector = null;
      if (!ingest(o, other)) refresh();
    };
    out.push(msg("bad", "Ese QR es de otro secreto y no se ha sumado. ", link("Empezar de nuevo con él", restart)));
  }
  if (o.readError) out.push(msg("bad", o.readError));
  return out;
}

const spoken = (o: OpenState): string =>
  o.readError || (o.foreign ? "Ese código es de otro secreto" : progressText(o) + (o.collector ? missingText(o.collector) : ""));

async function readPhotos(files: File[]): Promise<void> {
  const o = app.open;
  // Leer una foto tarda: si entretanto se ha salido de la pantalla, el resultado se descarta.
  const left = (): boolean => app.open !== o || app.screen !== "abrir-1";
  o.cameraOn = false;
  o.busy = true;
  o.readError = "";
  refresh();
  say("Leyendo la foto");
  await paint();
  let failed = "";
  for (const f of files) {
    if (left()) break;
    let text: string;
    try {
      text = await decodeQrFromImageFile(f);
    } catch {
      failed = "En esa foto no se ve ningún código QR. Acércate hasta que el código llene media pantalla, con buena luz y sin sombras.";
      continue;
    }
    if (left()) break;
    o.busy = false;
    if (ingest(o, text)) return;
    o.busy = true;
    if (left()) break;
  }
  o.busy = false;
  if (left()) return;
  if (failed && !o.foreign) o.readError ||= failed;
  refresh();
  say(spoken(o));
  $("#actions input[type=file]")?.focus();
}

/* ---------- pantallas ---------- */

function help(o: OpenState): HTMLElement {
  if (o.mode === "import") {
    return el(
      "section",
      { class: "panel" },
      el("h3", {}, "Qué se copia"),
      el("p", { class: "muted small" }, "El secreto pasa a la hoja nueva tal como está, sin abrirlo. No hacen falta sus palabras."),
      el("p", { class: "muted small" }, "Para leerlo seguirán valiendo las 12 palabras de su hoja original, no las de la nueva.")
    );
  }
  return el(
    "section",
    { class: "panel" },
    el("h3", {}, "Qué vas a necesitar"),
    el("p", { class: "muted small" }, "La hoja impresa y la tarjeta con las 12 palabras numeradas. Se guardan separadas, así que quizá tengas que ir a por la tarjeta."),
    el("p", { class: "muted small" }, "Nada de lo que escribas se envía ni se guarda. Puedes apagar el wifi antes de empezar.")
  );
}

const steps = (o: OpenState): HTMLElement => stepper(o.mode === "import" ? "guardar" : o.mode === "check" ? "comprobar" : "abrir", 1);

/** Enlaces para cambiar de forma de leer y para volver. */
function ways(o: OpenState, ...methods: ReadMethod[]): HTMLElement {
  const names: Record<ReadMethod, string> = {
    camera: liveCamera() ? "Leer el QR con la cámara" : "Mejor hago una foto del QR",
    type: "Teclear el código",
    paste: "Pegar el código",
  };
  const change = (m: ReadMethod) => (): void => {
    o.method = m;
    o.readError = "";
    go("abrir-1", { push: false });
  };
  return links(
    o.method === "camera" && opensCamera() ? savedImageLink() : null,
    methods.map((m) => link(names[m], change(m))),
    o.mode === "import" && wide.matches ? link("Volver sin traer nada", () => go("guardar-1")) : null,
    o.fromSave && app.save.caps && wide.matches ? link("Volver a mi hoja", () => go("guardar-4")) : null
  );
}

function readView(o: OpenState): View {
  const c = o.capsule!;
  const another = (): void => {
    o.capsule = null;
    if (!o.kept) clearWords(o);
    go("abrir-1", { push: false });
  };
  return {
    main: [
      steps(o),
      el("h1", {}, "Hoja leída"),
      el(
        "div",
        { class: "panel got" },
        el("span", { class: "ico" }, icon("check")),
        el("div", {}, el("b", {}, c.label), el("span", { class: "muted small" }, `Código ${c.code}`))
      ),
      el(
        "p",
        { class: "lead" },
        !o.kept
          ? "Ahora necesitas las 12 palabras. Ten la tarjeta a mano."
          : o.usePhrase
            ? "Tu frase sigue puesta. Solo falta abrir."
            : "Las 12 palabras siguen puestas. Solo falta abrir."
      ),
      links(link("Leer otro código", another)),
    ],
    actions: [el("button", { type: "button", class: "btn primary", onclick: () => go("abrir-2") }, o.kept ? "Continuar" : "Escribir las 12 palabras")],
    aside: help(o),
    stage: openStage(o),
  };
}

function typeView(o: OpenState): View {
  const ed = codeEditor(o.lines, (raw) => {
    try {
      decodeCapsule(raw);
    } catch {
      return false;
    }
    if (!accept(raw)) {
      o.lines = [""];
      refresh();
      say(o.readError);
    }
    return true;
  });
  return {
    main: [
      steps(o),
      el("h1", {}, "Teclea el código"),
      el("p", { class: "lead" }, "Las líneas numeradas que hay junto al QR, de 16 caracteres. Los guiones se ponen solos."),
      o.readError ? msg("bad", o.readError) : null,
      ed.list,
      ed.fb,
      ways(o, "camera", "paste"),
    ],
    actions: [ed.btn],
    aside: help(o),
    stage: openStage(o),
  };
}

/**
 * Las líneas copiadas de la hoja en PDF traen su número delante y pueden salir
 * por columnas. Solo se quitan si están todos, del 1 al último: si falta alguno,
 * esas cifras podrían ser parte del código.
 */
function withoutNumbers(text: string): string {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  for (let i = 0; i < words.length; i += 2) lines[Number(words[i]) - 1] = words[i + 1] ?? "";
  const n = words.length / 2;
  const complete = n > 1 && lines.length === n && Array.from(lines).every(Boolean);
  return complete ? lines.join("\n") : text;
}

function pasteView(o: OpenState): View {
  const fb = el("div", { "aria-live": "polite" }, status(o));
  const area = el("textarea", {
    id: "code",
    class: "in mono",
    rows: 6,
    ...PRIVATE_INPUT,
    oninput: () => {
      o.pasted = area.value;
      read.disabled = !o.pasted.trim();
    },
  });
  area.value = o.pasted;
  const run = (): void => {
    const lines = o.pasted.split(/\r?\n/).map((l) => l.trimStart());
    const chunks = lines.filter((l) => l.startsWith("KP1:"));
    o.readError = "";
    if (!chunks.length) {
      const raw = decode(o.pasted) ?? decode(o.pasted.trim()) ?? decode(withoutNumbers(o.pasted));
      if (raw && accept(raw)) return;
      o.readError ||= "Ese texto no es un código completo de Keyprism. Copia todas las líneas de un solo secreto, desde la primera hasta la última.";
    } else {
      o.pasted = "";
      for (const c of chunks) {
        if (ingest(o, c)) return;
        if (app.screen !== "abrir-1" || app.open !== o) return;
        if (o.foreign || o.readError) break;
      }
    }
    refresh();
    say(spoken(o));
    $("#code")?.focus();
  };
  const read = el("button", { type: "button", class: "btn primary", disabled: !o.pasted.trim(), onclick: run }, "Leer el código");
  const picker = el("input", {
    type: "file",
    accept: ".txt,text/plain",
    onchange: () => {
      const f = picker.files?.[0];
      picker.value = "";
      if (!f) return;
      void f
        .slice(0, 200_000)
        .text()
        .then((t) => {
          if (!area.isConnected) return;
          o.pasted = area.value = t;
          run();
        })
        .catch(() => {
          o.readError = `No se ha podido leer «${f.name}».`;
          if (area.isConnected) refresh();
        });
    },
  });
  return {
    main: [
      steps(o),
      el("h1", {}, "Pega el código"),
      el("p", { class: "lead" }, "Si guardaste el código como texto, pégalo entero o elige el archivo."),
      el("div", { class: "field" }, el("label", { for: "code" }, "El código"), area, el("label", { class: "btn ghost filebtn" }, icon("key"), "Elegir un archivo .txt", picker)),
      fb,
      ways(o, "camera", "type"),
    ],
    actions: [read],
    aside: help(o),
    stage: openStage(o),
  };
}

/** Sin cámara en vivo, el botón principal abre la del móvil y no deja elegir una imagen que ya se tiene. */
const opensCamera = (): boolean => !liveCamera() && !wide.matches;

/**
 * Con `accept="image/*"` a secas, Chrome en Android enseña su selector de fotos, donde
 * no salen las de un USB. Con otro tipo en la lista ofrece también el gestor de archivos.
 */
const ANY_IMAGE = "image/*,application/octet-stream";

function photoInput(accept: string, capture = false): HTMLInputElement {
  const pick = el("input", {
    type: "file",
    accept,
    capture: capture ? "environment" : null,
    multiple: true,
    onchange: () => {
      const files = [...(pick.files ?? [])];
      if (files.length) void readPhotos(files);
    },
  });
  return pick;
}

const savedImageLink = (): HTMLElement => el("label", { class: "btn link filebtn" }, "Elegir imágenes guardadas", photoInput(ANY_IMAGE));

function photoButton(primary: boolean, next: boolean): HTMLElement {
  const camera = opensCamera();
  const text = !camera
    ? next ? "Elegir la foto del siguiente QR" : "Elegir una foto del QR"
    : next ? "Fotografiar el siguiente QR" : "Hacer foto del QR";
  return el("label", { class: `btn filebtn${primary ? " primary" : ""}` }, icon("cam"), text, photoInput(camera || liveCamera() ? "image/*" : ANY_IMAGE, camera));
}

function cameraView(o: OpenState): View {
  const live = liveCamera();
  const fb = el("div", { class: "stack", "aria-live": "polite" }, status(o));
  const next = !!o.collector?.scannedCount;
  const title = o.mode === "check" ? "Comprueba tu hoja" : o.mode === "import" ? "Trae un secreto de otra hoja" : "Primero, la hoja";
  const lead = o.kept
    ? `Lee el código del siguiente secreto. Conservo ${o.usePhrase ? "la frase" : "las 12 palabras"} durante 3 minutos.`
    : o.mode === "check"
      ? "Haz como si fuera el día que la necesitas: lee el papel impreso."
      : o.mode === "import"
        ? "Lee el QR que hay junto a su nombre en la hoja donde está ahora."
        : "Pon el papel en una mesa con luz. Busca los cuadrados de puntos (códigos QR).";
  const base = { aside: help(o), stage: openStage(o) };

  if (!o.cameraOn) {
    const start = (): void => {
      o.cameraOn = true;
      o.readError = "";
      go("abrir-1", { push: false, animate: false });
    };
    return {
      ...base,
      main: [
        steps(o),
        el("h1", {}, title),
        el("p", { class: "lead" }, lead),
        el(
          "div",
          { class: "panel shot" },
          el("div", { class: "frame" }, icon("cam")),
          el("p", {}, live ? "Enfoca " : "Fotografía ", el("b", {}, "un solo código"), " cada vez, de frente y sin que se corte ningún borde.")
        ),
        fb,
        ways(o, ...(live ? (["type", "paste"] as const) : (["paste"] as const))),
      ],
      actions: live
        ? [
            el("button", { type: "button", class: "btn primary", onclick: start }, icon("cam"), next ? "Seguir con la cámara" : "Leer con la cámara"),
            photoButton(false, next),
          ]
        : [
            photoButton(true, next),
            el("button", { type: "button", class: "btn", onclick: () => ((o.method = "type"), (o.readError = ""), go("abrir-1", { push: false })) }, icon("type"), "Teclear el código"),
          ],
    };
  }

  const video = el("video", { "aria-label": "Lo que ve la cámara" });
  prepareVideoElement(video);
  const stop = (): void => {
    o.cameraOn = false;
    go("abrir-1", { push: false, animate: false });
  };
  const scanner = new CameraScanner(
    video,
    (text) => {
      if (ingest(o, text) || !video.isConnected) return;
      fb.replaceChildren(...status(o));
    },
    (err) => {
      if (!video.isConnected) return;
      o.readError = err.message;
      stop();
      say(err.message);
    }
  );
  // Con la app en segundo plano la cámara se apaga; lo ya leído se conserva.
  const onVisibility = (): void => {
    if (document.hidden) scanner.stop();
    else void scanner.start();
  };
  return {
    ...base,
    main: [
      steps(o),
      el("h1", {}, title),
      el("div", { class: "viewer" }, video, el("i", { "aria-hidden": "true" })),
      el("p", { class: "muted small" }, "Acerca un solo código hasta que llene el recuadro. Se lee solo."),
      fb,
      ways(o, "type", "paste"),
    ],
    actions: [el("button", { type: "button", class: "btn", onclick: stop }, "Parar la cámara"), photoButton(false, next)],
    after: () => {
      document.addEventListener("visibilitychange", onVisibility);
      if (!document.hidden) void scanner.start();
    },
    leave: () => {
      document.removeEventListener("visibilitychange", onVisibility);
      scanner.stop();
    },
  };
}

SCREENS["abrir-1"] = () => {
  const o = app.open;
  if (o.capsule) return readView(o);
  if (o.method === "type") return typeView(o);
  if (o.method === "paste") return pasteView(o);
  return cameraView(o);
};

/** Otra lectura con el mismo propósito, desde cero. */
export function readAgain(o: OpenState): void {
  const { mode, fromSave } = o;
  resetOpen(mode);
  app.open.fromSave = fromSave;
  go("abrir-1");
}
