import { type Slot, comboMsg, fillSlots, putMsg, slotGrid, wordSlot, wordsCard, wordsFileLink } from "../components/wordSlots.js";
import { cardWords } from "../components/card.js";
import { cardFile, download } from "../lib/capsuleFiles.js";
import { mountSheet, printPaper, sheetPreview, unmountCard } from "../components/sheet.js";
import { type SheetCapsule, encryptSecret, packCapsule, sheetCodeOf } from "../lib/capsules.js";
import { $, PRIVATE_INPUT, breakable, el, icon, link, links, msg, paint, say, settled, sleep, wide } from "../lib/dom.js";
import { MAX_ACCOUNT, joinLabel, withoutSeparator } from "../lib/names.js";
import {
  MAX_SECRET_BYTES,
  type SecretType,
  TYPES,
  asText,
  byteLength,
  checkBitlocker,
  cleanSecret,
  freshDraft,
  isEmpty,
  secretBytes,
  sizeText,
  validate,
} from "../lib/secretTypes.js";
import { blankWords, goodDots, joinWords, newCombo, plain } from "../lib/words.js";
import { SCREENS, type View, go, refresh, stepper } from "../nav.js";
import type { StageState } from "../stage/geometry.js";
import { Stage } from "../stage/stage.js";
import { type EncryptStep, type Item, type NewItem, type SaveState, app, cardByFile, cardPending, dropSheet, dropWords, freshSave, itemLabel, needsCombo, onlyHere, secretsLabel, sheetData } from "../state.js";
import { startOpen } from "./home.js";
import { cardSection, cardWarning, filesSection } from "./saveFiles.js";

/** El haz blanco se ve a medias mientras no hay nada que guardar. */
const FAINT = 0.35;

const MAX_NAME = 60;
/** Lo que cabe del nombre y el usuario juntos dentro de la cápsula. */
const MAX_LABEL_BYTES = 255;

const extension = (name: string): string => /\.[A-Za-z0-9]{1,8}$/.exec(name)?.[0] ?? "";

/** Recorta por delante de la extensión: sin ella no se sabría con qué abrir el archivo recuperado. */
function shortName(name: string): string {
  const ext = extension(name);
  return name.length <= MAX_NAME ? name : name.slice(0, MAX_NAME - ext.length) + ext;
}

/** El haz se enciende al escribir; su rótulo no puede seguir diciendo que está vacío. */
const beamLabel = (n: number, empty: boolean): [string, string] =>
  n ? [secretsLabel(n), "dentro del haz"] : ["Tu secreto", empty ? "aún vacío" : "sin añadir"];

function saveStage(extra: Partial<StageState> = {}): Partial<StageState> {
  const g = app.save;
  const n = g.items.length;
  return {
    white: n || !isEmpty(g.draft) ? 1 : FAINT,
    gems: n,
    flow: "out",
    labels: {
      src: beamLabel(n, isEmpty(g.draft)),
      sheet: ["La hoja", "por hacer"],
      words: ["12 palabras", "por hacer"],
    },
    ...extra,
  };
}

const share = (dots: boolean[]): number => dots.filter(Boolean).length / dots.length;

/** Repite el paso 1 tras cambiar la lista, sin contarlo como una pantalla nueva. */
const again = (): void => go("guardar-1", { push: false });

/* ---------- paso 1: qué guardas ---------- */

SCREENS["guardar-1"] = () => {
  const g = app.save;
  if (!g.items.length) g.adding = true;
  return g.adding ? formView(g) : listView(g);
};

function undoMsg(g: SaveState): HTMLElement | null {
  const u = g.undo.at(-1);
  if (!u) return null;
  const restore = (): void => {
    g.items.splice(u.at, 0, u.gone);
    g.undo.pop();
    dropSheet(g);
    // Lo que ya se estuviera escribiendo no se pierde.
    if (g.adding) g.adding = !isEmpty(g.draft);
    again();
  };
  return el("div", { class: "msg" }, icon("trash"), el("div", {}, `Has quitado «${itemLabel(u.gone)}». `, link("Deshacer", restore)));
}

/** Lo que ha pasado al traer un secreto de otra hoja. Se enseña una sola vez. */
function noticeMsg(g: SaveState): HTMLElement | null {
  const text = g.notice;
  g.notice = "";
  return text ? msg("ok", text) : null;
}

const bringLink = (): HTMLElement => link("Traer un secreto de otra hoja", () => startOpen("import"));

function itemRow(g: SaveState, it: Item, i: number): HTMLElement {
  const remove = (): void => {
    g.items.splice(i, 1);
    dropSheet(g);
    g.undo.push({ gone: it, at: i });
    if (!g.items.length) g.draft = freshDraft();
    again();
    say("Quitado " + itemLabel(it));
  };
  const trash = el("button", { type: "button", class: "iconbtn", "aria-label": "Quitar " + itemLabel(it), onclick: remove }, icon("trash"));
  if (it.kind === "imported") {
    return el(
      "li",
      { class: "item" },
      el("span", { class: "ico" }, icon("sheet")),
      el("div", {}, el("b", {}, it.label), el("small", {}, "De otra hoja"), el("small", {}, "Se abre con las palabras de su hoja original")),
      el("div", { class: "acts" }, trash)
    );
  }
  const v = validate(it);
  const edit = (): void => {
    g.editing = i;
    g.draft = { type: it.type, label: it.label, account: it.account, secret: it.secret, file: it.file };
    g.adding = true;
    g.undo = [];
    again();
  };
  return el(
    "li",
    { class: "item" },
    el("span", { class: "ico" }, icon(TYPES[it.type].icon)),
    el(
      "div",
      {},
      el("b", {}, it.label),
      it.account ? el("small", {}, breakable(it.account)) : null,
      el("small", {}, `${TYPES[it.type].short} · ${sizeText(secretBytes(it).length)}`),
      v.ok ? el("small", { class: v.warn ? "w" : "v" }, v.note) : null
    ),
    el("div", { class: "acts" }, el("button", { type: "button", class: "iconbtn", "aria-label": "Editar " + itemLabel(it), onclick: edit }, icon("edit")), trash)
  );
}

function listView(g: SaveState): View {
  const n = g.items.length;
  const brought = g.items.filter((i) => i.kind === "imported").length;
  const next = (): void => {
    g.undo = [];
    go(needsCombo(g) ? "guardar-2" : "guardar-4");
  };
  const addAnother = (): void => {
    g.adding = true;
    g.editing = null;
    g.undo = [];
    g.draft = freshDraft();
    again();
  };
  return {
    main: [
      stepper("guardar", 1),
      el("h1", {}, n === 1 ? "Un secreto en la hoja" : `${n} secretos en la hoja`),
      el(
        "p",
        { class: "lead" },
        !brought
          ? "Todos se abrirán con las mismas 12 palabras. Añade los que quieras o continúa."
          : brought === n
            ? "Se copian tal como estaban, sin volver a cifrarlos. Cada uno se abre con las palabras de su hoja original."
            : "Los nuevos se abrirán con las mismas 12 palabras. Los que has traído de otra hoja, con las suyas."
      ),
      noticeMsg(g),
      el("ul", { class: "items" }, g.items.map((it, i) => itemRow(g, it, i))),
      undoMsg(g),
      links(bringLink()),
    ],
    actions: [
      el("button", { type: "button", class: "btn primary", onclick: next }, needsCombo(g) ? "Continuar" : "Crear la hoja"),
      el("button", { type: "button", class: "btn ghost", onclick: addAnother }, "Añadir otro secreto"),
    ],
    aside: el(
      "section",
      { class: "panel" },
      el("h3", {}, "Lo que se imprime"),
      el("p", { class: "muted small" }, "El nombre de cada secreto se lee a simple vista en el papel. El contenido va cifrado: sin las 12 palabras es ilegible.")
    ),
    stage: saveStage(),
  };
}

function formView(g: SaveState): View {
  const d = g.draft;
  const area = el("textarea", {
    id: "sec",
    class: "in",
    rows: 3,
    ...PRIVATE_INPUT,
    "aria-describedby": "sechint secnote secfb",
    oninput: () => {
      d.secret = area.value;
      d.file = null; // lo que se guarda ya no son los bytes del archivo
      update();
    },
  });
  area.value = d.secret;
  const name = el("input", {
    id: "nm",
    class: "in",
    maxlength: MAX_NAME,
    ...PRIVATE_INPUT,
    value: d.label,
    oninput: () => {
      d.label = name.value;
      nameHint();
    },
    "aria-describedby": "nmhint",
  });
  const account = el("input", { id: "acc", class: "in", maxlength: MAX_ACCOUNT, ...PRIVATE_INPUT, value: d.account, oninput: () => (d.account = account.value), "aria-describedby": "acchint" });
  const accountField = el(
    "div",
    { class: "field" },
    el("label", { for: "acc" }, "Usuario o cuenta (opcional)"),
    account,
    el("p", { id: "acchint", class: "muted small" }, "Para distinguir dos cuentas del mismo sitio. También se lee en la hoja.")
  );
  const nmhint = el("p", { id: "nmhint", class: "muted small" });
  function nameHint(): void {
    const ext = extension(d.file?.name ?? "");
    const lost = ext && !/^\.(txt|bin)$/i.test(ext) && d.label.trim() && !d.label.trim().toLowerCase().endsWith(ext.toLowerCase());
    nmhint.textContent =
      "Se imprime legible en la hoja: que te sirva sin contar demasiado." +
      (lost ? ` Sin «${ext}» al final, tendrás que ponérselo tú al archivo cuando lo recuperes.` : "");
  }
  const hint = el("p", { id: "sechint", class: "muted small" });
  /** Lo que cambia con cada tecla, fuera de la región viva: leído en voz alta no deja escribir. */
  const note = el("div", { id: "secnote" });
  const fb = el("div", { id: "secfb", "aria-live": "polite" });
  const picker = el("input", { type: "file", "aria-label": "Elegir un archivo", onchange: () => void pick() });
  const fileButton = el("label", { class: "btn ghost filebtn" }, icon("key"), "Elegir un archivo", picker);
  /** Ocupa el sitio del cuadro de texto cuando el archivo no se puede enseñar. */
  const binary = el("div", { class: "item", tabindex: "-1" });
  const label = el("label", { for: "sec" }, "El secreto");
  const add = el("button", { type: "button", class: "btn primary", onclick: commit }, g.editing != null ? "Guardar cambios" : "Añadir a la hoja");
  const help = el("section", { class: "panel" });

  async function pick(): Promise<void> {
    const f = picker.files?.[0];
    picker.value = ""; // para que elegir otra vez el mismo archivo también cuente
    if (!f) return;
    const refuse = (text: string): void => fb.replaceChildren(msg("bad", text));
    if (f.size > MAX_SECRET_BYTES) return refuse(`«${f.name}» ocupa ${sizeText(f.size)} y el máximo son 12 KB.`);
    if (!f.size) return refuse(`«${f.name}» está vacío.`);
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await f.arrayBuffer());
    } catch {
      return refuse(`No se ha podido leer «${f.name}». Cópialo a este dispositivo y vuelve a elegirlo.`);
    }
    const text = asText(bytes);
    d.file = { name: f.name, bytes, text: text !== null };
    d.secret = area.value = text ?? "";
    if (!d.label) d.label = name.value = shortName(f.name);
    showFile();
    update();
  }

  function showFile(): void {
    const f = d.file && !d.file.text ? d.file : null;
    area.hidden = !!f;
    label.hidden = !!f;
    binary.hidden = !f;
    if (!f) return;
    const drop = (): void => {
      d.file = null;
      showFile();
      update();
      area.focus();
    };
    binary.replaceChildren(
      el("span", { class: "ico" }, icon("key")),
      el("div", {}, el("b", {}, f.name), el("small", {}, sizeText(f.bytes.length))),
      el("div", { class: "acts" }, el("button", { type: "button", class: "iconbtn", "aria-label": "Quitar " + f.name, onclick: drop }, icon("trash")))
    );
  }

  function commit(): void {
    const v = validate(d);
    if (!v.ok) {
      fb.replaceChildren(msg("bad", v.msg || "Escribe o pega el secreto."));
      area.classList.add("bad");
      area.focus();
      return;
    }
    const it: NewItem = {
      kind: "new",
      type: d.type,
      label: withoutSeparator(d.label.trim()) || TYPES[d.type].short,
      account: TYPES[d.type].hasAccount ? withoutSeparator(d.account.trim()) : "",
      secret: d.file ? d.secret : cleanSecret(d.type, d.secret),
      file: d.file,
    };
    if (byteLength(itemLabel(it)) > MAX_LABEL_BYTES) {
      fb.replaceChildren(msg("bad", "El nombre y el usuario juntos son demasiado largos. Acorta uno de los dos."));
      name.focus();
      return;
    }
    const edited = g.editing != null;
    if (g.editing != null) g.items[g.editing] = it;
    else g.items.push(it);
    g.editing = null;
    g.adding = false;
    g.undo = [];
    g.draft = freshDraft();
    dropSheet(g);
    again();
    say(itemLabel(it) + (edited ? " corregido" : " añadido"));
  }

  function feedback(): { live: HTMLElement | null; quiet: HTMLElement | null } {
    const v = validate(d);
    const fine = v.ok ? el("p", { class: "small " + (v.warn ? "warned" : "fine") }, v.note) : null;
    if (d.type !== "bitlocker" || !d.secret.trim()) return { quiet: fine, live: !v.ok && v.msg ? msg("bad", v.msg) : null };
    const r = checkBitlocker(d.secret);
    const wrong = r.bad.filter((i) => r.groups[i]!.length === 6);
    const chips = Array.from({ length: 8 }, (_, i) => {
      const group = r.groups[i];
      const state = group?.length !== 6 ? "" : r.bad.includes(i) ? " bad" : " ok";
      return el("div", { class: "chip" + state }, group ?? i + 1);
    });
    return {
      quiet: el("div", { class: "chips", "aria-hidden": "true" }, chips),
      live: wrong.length
        ? msg("bad", `${wrong.length > 1 ? "Los grupos" : "El grupo"} ${wrong.map((i) => i + 1).join(", ")} no ${wrong.length > 1 ? "son correctos" : "es correcto"}. Compáralo con el original.`)
        : fine ?? (/\p{L}/u.test(d.secret) || r.groups.length > 8 ? msg("bad", v.ok ? "" : v.msg) : null),
    };
  }

  function update(): void {
    const empty = isEmpty(d);
    nameHint();
    area.classList.remove("bad");
    const { live, quiet } = feedback();
    note.replaceChildren(...(quiet ? [quiet] : []));
    putMsg(fb, live);
    add.disabled = empty;
    Stage.patch({ white: !empty || g.items.length ? 1 : FAINT, gems: g.items.length + (!empty && g.editing == null ? 1 : 0), labels: { src: beamLabel(g.items.length, empty) } });
  }

  function setType(): void {
    const T = TYPES[d.type];
    area.placeholder = T.placeholder;
    hint.textContent = T.hint;
    name.placeholder = T.labelPlaceholder;
    nameHint();
    fileButton.hidden = d.type !== "file";
    accountField.hidden = !T.hasAccount;
    help.replaceChildren(el("h3", {}, T.help[0]), ...T.help.slice(1).map((t) => el("p", { class: "muted small" }, t)));
  }

  const types = el(
    "fieldset",
    { class: "types" },
    el("legend", { class: "sr" }, "Tipo de secreto"),
    (Object.keys(TYPES) as SecretType[]).map((k) =>
      el(
        "label",
        {},
        el("input", {
          type: "radio",
          name: "type",
          value: k,
          checked: d.type === k,
          onchange: () => {
            d.type = k;
            if (k !== "file") d.file = null;
            setType();
            showFile();
            update();
          },
        }),
        icon(TYPES[k].icon),
        TYPES[k].name
      )
    )
  );
  setType();
  showFile();
  const cancel = (): void => {
    g.adding = false;
    g.editing = null;
    g.draft = freshDraft();
    again();
  };
  return {
    main: [
      stepper("guardar", 1),
      el("h1", {}, g.editing != null ? "Corrige el secreto" : g.items.length ? "¿Qué más guardas?" : "¿Qué vas a guardar?"),
      noticeMsg(g),
      g.items.length ? null : undoMsg(g),
      types,
      el("div", { class: "field" }, label, area, binary, note, fb, hint, fileButton),
      el(
        "div",
        { class: "field" },
        el("label", { for: "nm" }, "Ponle un nombre"),
        name,
        nmhint
      ),
      accountField,
      g.editing == null ? links(bringLink()) : null,
    ],
    actions: [add, g.items.length ? link("Cancelar", cancel) : null],
    aside: help,
    stage: saveStage(),
    after: update,
  };
}

/* ---------- pasos 2 y 3: las palabras y la tarjeta ---------- */

async function newWords(g: SaveState): Promise<void> {
  const combo = await newCombo();
  if (g.comboMode !== "new") return; // entretanto ha dicho que ya tiene las suyas
  dropWords(g);
  g.combo = combo;
}

/** `words`: las 12 que se van a usar, ya completas. */
const staleMsg = (g: SaveState, words: string[] | null): HTMLElement | null =>
  g.made && words && joinWords(words) !== joinWords(g.made.words) ? msg("", "La hoja que hiciste antes no se abre con estas palabras. Si la imprimiste o la guardaste, tírala y usa la nueva.") : null;

const focusMode = (): void => $('.seg [aria-pressed="true"]')?.focus();

SCREENS["guardar-2"] = () => {
  const g = app.save;
  return g.comboMode === "new" ? newWordsView(g) : ownWordsView(g);
};

/** `ask` hace lo que se le pasa, o pregunta antes si se perderían las palabras de una hoja. */
function modePicker(g: SaveState, ask: (then: () => void) => void): HTMLElement {
  const pick = (mode: SaveState["comboMode"]): void => {
    if (g.comboMode !== mode) ask(() => change(mode));
  };
  const change = (mode: SaveState["comboMode"]): void => {
    g.comboMode = mode;
    dropWords(g);
    g.typed = blankWords();
    go("guardar-2", { push: false, focus: false });
    focusMode();
  };
  const option = (mode: SaveState["comboMode"], text: string): HTMLElement =>
    el("button", { type: "button", "aria-pressed": String(g.comboMode === mode), onclick: () => pick(mode) }, text);
  return el(
    "div",
    { class: "seg", role: "group", "aria-label": "¿Tienes ya tus palabras?" },
    option("new", "Es mi primera hoja"),
    option("have", "Ya tengo mis 12 palabras")
  );
}

const cardPanel = (title: string, text: string): HTMLElement =>
  el(
    "section",
    { class: "panel" },
    el("h3", {}, title),
    el("p", { class: "muted small" }, text),
    el("p", { class: "muted small" }, "No les hagas una foto ni las dejes en el móvil o en la nube. Si se pierden, nadie puede recuperarlas, tampoco Keyprism.")
  );

function newWordsView(g: SaveState): View {
  const holder = el("div", {}, g.combo ? wordsCard(g.combo, g.veil) : el("p", { class: "muted" }, "Generando las palabras…"));
  const show = (): void => {
    if (g.combo) holder.replaceChildren(wordsCard(g.combo, g.veil));
    putMsg(stale, staleMsg(g, g.combo));
  };
  const stale = el("div", {}, staleMsg(g, g.combo));
  const warning = el("div");
  const ask = (then: () => void): void => {
    if (!onlyHere(g)) return then();
    warning.replaceChildren(cardWarning(g, { held: "La tengo, cambiar las palabras", anyway: "Cambiarlas igualmente", leave: then }));
    warning.scrollIntoView({ block: "center" });
  };
  if (!g.combo) {
    void newWords(g).then(() => {
      if (app.save !== g || app.screen !== "guardar-2" || !g.combo) return;
      const picking = !!document.activeElement?.closest(".seg");
      refresh();
      if (picking) focusMode();
    });
  }
  const veilText = (): string => (g.veil ? "Mostrar palabras" : "Ocultar palabras");
  const veil = link(veilText(), () => {
    g.veil = !g.veil;
    veil.textContent = veilText();
    show();
  });
  const change = (): void =>
    void newWords(g).then(() => {
      show();
      if (warning.contains(document.activeElement)) other.focus();
      warning.replaceChildren();
      say("Palabras nuevas");
    });
  const other = link("Cambiar por otras", () => ask(change));
  return {
    main: [
      stepper("guardar", 2),
      el("h1", {}, "Tus 12 palabras"),
      modePicker(g, ask),
      el("p", { class: "lead" }, "Apúntalas a mano, en orden, en una tarjeta que ", el("b", {}, "no guardarás con la hoja"), ". O deja que Keyprism te la haga."),
      stale,
      holder,
      links(veil, other),
      warning,
    ],
    actions: [
      el(
        "button",
        {
          type: "button",
          class: "btn primary",
          disabled: !g.combo,
          onclick: () => {
            g.card = "hand";
            g.quiz = null;
            go("guardar-3");
          },
        },
        "Ya las he apuntado"
      ),
      el(
        "button",
        {
          type: "button",
          class: "btn ghost",
          disabled: !g.combo,
          onclick: () => {
            g.card = "file";
            g.carded = false;
            go("guardar-4");
          },
        },
        "Prefiero la tarjeta en PDF"
      ),
    ],
    aside: cardPanel(
      "La tarjeta es la llave",
      "Guárdala en un sitio distinto de la hoja: otra casa, la cartera de alguien de confianza o una caja que solo abra la familia. A mano no queda copia en ningún aparato; en PDF la podrás imprimir y volver a cargar."
    ),
    stage: saveStage({
      words: 1,
      dots: Array<boolean>(12).fill(true),
      labels: { src: [secretsLabel(g.items.length), "dentro del haz"], sheet: ["La hoja", "por hacer"], words: ["12 palabras", "para apuntar"] },
    }),
  };
}

function ownWordsView(g: SaveState): View {
  const fb = el("div", { "aria-live": "polite" });
  const stale = el("div", { "aria-live": "polite" });
  const create = el(
    "button",
    {
      type: "button",
      class: "btn primary",
      onclick: () => {
        // Al volver atrás sin tocar nada, la hoja ya hecha sigue valiendo.
        if (!g.combo) dropSheet(g);
        g.combo = [...g.typed];
        go("guardar-4");
      },
    },
    "Crear la hoja"
  );
  const beam = (): Partial<StageState> => {
    const dots = goodDots(g.typed);
    return {
      words: share(dots),
      dots,
      labels: { src: [secretsLabel(g.items.length), "dentro del haz"], sheet: ["La hoja", "por hacer"], words: ["12 palabras", dots.filter(Boolean).length + " de 12"] },
    };
  };
  const judge = (done = false): void => {
    const m = comboMsg(g.typed, slots, done);
    const ok = !!m?.classList.contains("ok");
    settled(() => {
      putMsg(fb, m);
      putMsg(stale, staleMsg(g, ok ? g.typed : null));
    });
    create.disabled = !ok;
  };
  const slots = el(
    "div",
    // El foco aún no ha llegado al hueco siguiente cuando salta `focusout`.
    { onfocusout: () => setTimeout(judge, 0) },
    slotGrid(g.typed, {
      onchange: () => {
        if (g.combo && g.typed.join() !== g.combo.join()) {
          g.combo = null;
          dropSheet(g);
        }
        judge();
        Stage.patch(beam());
      },
      onfull: () => {
        judge(true);
        if (create.disabled) fb.scrollIntoView({ block: "nearest" });
        else create.focus();
      },
    })
  );
  judge();
  return {
    main: [
      stepper("guardar", 2),
      el("h1", {}, "Escribe tus 12 palabras"),
      modePicker(g, (then) => then()),
      el("p", { class: "lead" }, "Las de tu tarjeta. Con ellas se abrirá también esta hoja. Si la tienes en PDF, cárgala."),
      slots,
      fb,
      stale,
      links(
        wordsFileLink(
          (words) => {
            fillSlots(slots, words);
            if (!create.disabled) create.focus();
          },
          (error) => fb.replaceChildren(msg("bad", error))
        )
      ),
    ],
    actions: [create],
    aside: cardPanel("Una tarjeta para varias hojas", "Puedes reutilizar las mismas palabras en hojas nuevas. Así quien tenga la tarjeta abre todas."),
    stage: saveStage(beam()),
  };
}

function pickThree(): number[] {
  const pos = new Set<number>();
  while (pos.size < 3) pos.add(crypto.getRandomValues(new Uint32Array(1))[0]! % 12);
  return [...pos].sort((a, b) => a - b);
}

SCREENS["guardar-3"] = () => {
  const g = app.save;
  const combo = g.combo!;
  const q = (g.quiz ??= { pos: pickThree(), ans: blankWords() });
  const right = (i: number): boolean => plain(q.ans[i]!) === plain(combo[i]!);
  const filled = (): boolean => q.pos.every((i) => q.ans[i]);
  const fb = el("div", { "aria-live": "polite" });
  const stage = (): Partial<StageState> => {
    const dots = combo.map((_, i) => !q.pos.includes(i) || right(i));
    return saveStage({
      dots,
      words: share(dots),
      labels: {
        src: [secretsLabel(g.items.length), "dentro del haz"],
        sheet: ["La hoja", "por hacer"],
        words: ["12 palabras", q.pos.filter(right).length + " de 3 bien"],
      },
    });
  };
  const focusSlot = (i: number): void => $(`.slot[data-i="${i}"] input`, box).focus();
  const check = (): void => {
    const wrong = q.pos.filter((i) => !right(i));
    if (!wrong.length) {
      g.carded = g.proved = g.greet = true;
      go("guardar-4");
      return;
    }
    focusSlot(wrong[0]!);
    wrong.forEach((i) => $<Slot>(`.slot[data-i="${i}"]`, box).reject());
    const list = wrong.map((i) => i + 1).join(", ").replace(/, (\d+)$/, " y $1");
    fb.replaceChildren(
      msg(
        "bad",
        el("b", {}, wrong.length === 1 ? `La palabra ${list} no coincide. ` : `Las palabras ${list} no coinciden. `),
        "Míralo en tu tarjeta. Si lo apuntaste mal, vuelve a ver las palabras y corrígelo."
      )
    );
  };
  const box = el(
    "div",
    { class: "ask", "data-slots": true },
    q.pos.map((p) =>
      wordSlot(q.ans, p, {
        label: "Palabra número " + (p + 1),
        tag: "Palabra " + (p + 1),
        aloud: true,
        onchange: () => {
          fb.replaceChildren();
          done.disabled = !filled();
          Stage.patch(stage());
        },
        onfull: () => {
          const empty = q.pos.find((i) => !q.ans[i]);
          if (empty == null) check();
          else focusSlot(empty);
        },
      })
    )
  );
  const done = el("button", { type: "button", class: "btn primary", disabled: !filled(), onclick: check }, "Comprobar");
  const peek = el("div");
  const look = link(
    "Volver a ver las palabras",
    () => {
      const on = !peek.firstChild;
      peek.replaceChildren(...(on ? [wordsCard(combo, false)] : []));
      look.textContent = on ? "Ocultar las palabras" : "Volver a ver las palabras";
      look.setAttribute("aria-expanded", String(on));
    },
    { "aria-expanded": "false" }
  );
  return {
    main: [
      stepper("guardar", 3),
      el("h1", {}, "Comprueba tu tarjeta"),
      el("p", { class: "lead" }, "Mira la tarjeta y escribe estas tres palabras."),
      box,
      fb,
      peek,
      links(look),
    ],
    actions: [done],
    aside: el(
      "section",
      { class: "panel" },
      el("h3", {}, "¿Por qué ahora?"),
      el(
        "p",
        { class: "muted small" },
        "Un error al apuntar solo se descubre el día que hace falta abrir la hoja, cuando ya no tiene arreglo. Aquí se corrige en un minuto."
      )
    ),
    stage: stage(),
  };
};

/* ---------- paso 4: la hoja ---------- */

/** Con animaciones, lo mínimo que se ve cada secreto cruzando el prisma. */
const MIN_STEP_MS = 420;

/** Devuelve false si entretanto se ha borrado o empezado otra hoja. */
async function encryptAll(g: SaveState): Promise<boolean> {
  g.encrypting = true;
  g.undo = [];
  dropSheet(g);
  mountSheet();
  // La hoja entera sale de una copia: nada de lo que se toque ahora la deja a medias.
  const items = [...g.items];
  const combination = g.combo ? joinWords(g.combo) : "";
  const caps: SheetCapsule[] = [];
  const tell = (i: number, s: EncryptStep): void => {
    g.progress = [i, s];
    g.onProgress?.(i, s);
  };
  for (const [i, it] of items.entries()) {
    tell(i, "run");
    await paint();
    const t = performance.now();
    caps.push(it.kind === "imported" ? await packCapsule(it.raw, true) : await encryptSecret(secretBytes(it), combination, joinLabel(it.label, it.account)));
    if (Stage.moving()) await sleep(Math.max(0, MIN_STEP_MS - (performance.now() - t)));
    if (app.save !== g) return false;
    tell(i, "done");
  }
  g.onProgress = null;
  g.progress = null;
  g.caps = caps;
  g.sheetCode = sheetCodeOf(caps);
  g.date = new Date().toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
  g.encrypting = false;
  g.cardOut = false;
  if (needsCombo(g)) g.made = { words: [...g.combo!], sheet: sheetData(g, caps) };
  mountSheet();
  return true;
}

SCREENS["guardar-4"] = () => {
  const g = app.save;
  return g.caps ? sheetView(g, g.caps) : closingView(g);
};

function closingView(g: SaveState): View {
  const n = g.items.length;
  const bar = el("b");
  const progress = el(
    "div",
    { class: "progress", role: "progressbar", "aria-label": "Cifrando", "aria-valuemin": 0, "aria-valuemax": n, "aria-valuenow": 0 },
    bar
  );
  const states = g.items.map(() => el("span", {}, "En espera"));
  const rows = g.items.map((it, i) => el("li", {}, el("span", {}, itemLabel(it)), states[i]));
  const here = (): boolean => app.save === g && app.screen === "guardar-4";

  const show = (i: number, s: EncryptStep): void => {
    rows.forEach((li, j) => {
      const st = j < i || (j === i && s === "done") ? "done" : j === i ? "run" : "";
      li.className = st;
      const brought = g.items[j]?.kind === "imported";
      states[j]!.textContent = st === "done" ? (brought ? "Ya cifrado" : "Listo") : st ? (brought ? "Copiando…" : "Cifrando…") : "En espera";
    });
    const done = i + (s === "done" ? 1 : 0);
    bar.style.transform = `scaleX(${(done + (s === "run" ? 0.4 : 0)) / n})`;
    progress.setAttribute("aria-valuenow", String(done));
    Stage.patch({ sheet: done / n, gems: n - done });
  };

  const run = async (): Promise<void> => {
    g.onProgress = (i, s) => {
      if (!bar.isConnected) return;
      show(i, s);
      if (s !== "run") return;
      Stage.send();
      say(`${g.greet ? "Tarjeta correcta. " : ""}${g.items[i]!.kind === "imported" ? "Copiando" : "Cifrando"} ${itemLabel(g.items[i]!)}`);
      g.greet = false;
    };
    if (g.encrypting) {
      if (g.progress) show(...g.progress);
      return;
    }
    try {
      if (!(await encryptAll(g))) return;
    } catch (e) {
      g.encrypting = false;
      g.progress = null;
      if (!here()) return;
      const retry = el("button", { type: "button", class: "btn", onclick: () => go("guardar-4", { push: false }) }, "Reintentar");
      $("#flow").append(msg("bad", "No se ha podido cifrar: " + (e instanceof Error ? e.message : String(e))), retry);
      Stage.patch({ busy: false });
      say("No se ha podido cifrar");
      retry.focus();
      return;
    }
    if (Stage.moving() && here()) await sleep(650);
    if (!here()) return;
    go("guardar-4", { push: false });
    say("Tu hoja está lista");
  };

  return {
    main: [
      stepper("guardar", 4),
      el("h1", {}, "Cerrando tu hoja"),
      el("p", { class: "lead" }, "Se cifra cada secreto en este dispositivo. Tarda unos segundos."),
      progress,
      el("ul", { class: "enc" }, rows),
    ],
    stage: saveStage({
      words: 1,
      busy: true,
      labels: { src: [secretsLabel(n), "cruzando el prisma"], sheet: ["La hoja", "cifrando"], words: ["12 palabras", "la llave"] },
    }),
    after: () => void run(),
  };
}

function sheetView(g: SaveState, caps: SheetCapsule[]): View {
  const task = (k: keyof SaveState["checks"], title: string, text: string, extra?: HTMLElement): HTMLElement =>
    el(
      "li",
      {},
      el("input", { type: "checkbox", id: "c-" + k, checked: g.checks[k], onchange: (e) => mark(k, e.target.checked) }),
      el("div", {}, el("label", { for: "c-" + k }, title), el("small", {}, text), extra)
    );
  const mark = (k: keyof SaveState["checks"], on: boolean): void => {
    g.checks[k] = on;
    if (k === "card") g.cardHeld = on;
    if (!onlyHere(g)) warning.replaceChildren();
    lead();
  };
  const leave = (): void => {
    app.save = freshSave();
    mountSheet();
    go("inicio");
  };
  const warning = el("div");
  const finish = (): void => {
    if (!onlyHere(g)) return leave();
    warning.replaceChildren(cardWarning(g, { held: "La tengo, borrar todo", anyway: "Borrar todo igualmente", leave, onget: () => lead() }));
    warning.scrollIntoView({ block: "center" });
  };

  const words = cardWords(g);
  const byFile = !!words && cardByFile(g);
  const cardNote = el("div", { class: "muted small", "aria-live": "polite" });
  const printBtn = el("button", { type: "button", class: "btn", onclick: () => printPaper("sheet") }, icon("print"), "Imprimir la hoja");
  const cardBtn = el("button", { type: "button", class: "btn primary", onclick: () => saveCard(true) }, "Guardar la tarjeta en PDF");
  /** Mientras no se haya sacado la tarjeta, es lo primero que hay que hacer. */
  const lead = (drawn = true): void => {
    cardBtn.hidden = !cardPending(g) || g.cardOut;
    printBtn.classList.toggle("primary", cardBtn.hidden);
    if (byFile && drawn) Stage.patch({ labels: { words: ["12 palabras", cardPending(g) ? "por guardar" : "en tu tarjeta"] } });
  };
  function cardIsOut(): void {
    g.cardOut = true;
    warning.replaceChildren();
    lead();
  }
  /** `next`: el botón que se ha pulsado desaparece, y lo siguiente es marcar la casilla. */
  function saveCard(next = false): void {
    const file = cardFile(words!, sheetData(g, caps));
    download(file);
    cardNote.textContent = `Descargando ${file.name}. ` + (byFile ? "Ábrelo y, si está bien, marca su casilla arriba." : "Comprueba que lo tienes antes de cerrar.");
    cardIsOut();
    if (!next) return;
    const box = $<HTMLInputElement>("#c-card");
    box.focus({ preventScroll: true });
    box.scrollIntoView({ block: "center" });
  }
  const card = words ? cardSection(g, caps, () => saveCard(), cardIsOut, cardNote) : [];
  lead(false);
  const preview = sheetPreview(g, caps);
  const many = Math.max(...caps.map((c) => c.qr.length));
  return {
    main: [
      stepper("guardar", 4),
      el("h1", {}, "Tu hoja está lista"),
      el("p", { class: "lead" }, `${secretsLabel(caps.length)} dentro. Código de hoja `, el("b", {}, g.sheetCode), byFile ? ": ya va escrito en la tarjeta." : ": apúntalo en la tarjeta para saber a cuál pertenece."),
      many > 1 ? msg("", `Hay un secreto que ocupa ${many} QR: la hoja tiene varias páginas y hacen falta todas.`) : null,
      el("h2", {}, "Antes de cerrar"),
      el(
        "ul",
        { class: "todo" },
        byFile ? task("card", "Guarda o imprime la tarjeta", "Marca la casilla cuando la tengas. Aquí las 12 palabras se borran al cerrar.") : null,
        task("print", "Imprime la hoja", "Escribe a mano en ella dónde está Keyprism (un pendrive, una web)."),
        task(
          "open",
          "Comprueba que se abre",
          "Lee el papel impreso, no la pantalla, y escribe las palabras de la tarjeta.",
          link("Comprobar ahora", () => startOpen("check", true))
        ),
        task("store", "Guarda la hoja y la tarjeta separadas", "Si están juntas, quien encuentre una tiene las dos.")
      ),
      ...(byFile ? card : []),
      ...filesSection(g, caps),
      ...(byFile ? [] : card),
      wide.matches ? null : preview,
      links(link("Terminar y borrar de este dispositivo", finish)),
      warning,
      el(
        "details",
        {},
        el("summary", {}, icon("chev"), "Detalles técnicos"),
        el(
          "p",
          {},
          "Cada secreto va cifrado por separado con XChaCha20-Poly1305. La llave se deriva de las 12 palabras con Argon2id y una sal distinta para cada uno. El QR y las líneas contienen lo mismo."
        )
      ),
    ],
    actions: [cardBtn, printBtn],
    aside: wide.matches ? preview : null,
    stage: {
      sheet: 1,
      words: 1,
      flow: "out",
      qr: caps[0]!.qr[0]!,
      labels: { sheet: ["La hoja", g.sheetCode], words: ["12 palabras", cardPending(g) ? "por guardar" : "en tu tarjeta"], src: ["Cerrado", secretsLabel(caps.length)] },
    },
    leave: unmountCard,
  };
}
