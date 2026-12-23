import { buildCard, cardWords, listed } from "../components/card.js";
import { printPaper } from "../components/sheet.js";
import { allFiles, cardFile, download, indexFile, qrFiles, sheetFile, textFile, zipFile } from "../lib/capsuleFiles.js";
import type { SheetCapsule } from "../lib/capsules.js";
import { $, PRIVATE_INPUT, breakable, el, icon, link, links, msg, say, sleep } from "../lib/dom.js";
import { indexRows, mergeIndex, readIndex } from "../lib/indexFile.js";
import { MAX_TAG, prefixOf, slug, splitLabel } from "../lib/names.js";
import { type SaveState, cardByFile, sheetData } from "../state.js";

/** Entre dos descargas seguidas: sin pausa, algún navegador se queda solo con la última. */
const DOWNLOAD_GAP_MS = 250;

async function downloadAll(files: File[]): Promise<void> {
  for (const [i, file] of files.entries()) {
    if (i) await sleep(DOWNLOAD_GAP_MS);
    download(file);
  }
}

const button = (text: string, onclick: (b: HTMLButtonElement) => void, label?: string): HTMLButtonElement => {
  const b = el("button", { type: "button", class: "btn", "aria-label": label, onclick: () => onclick(b) }, text);
  return b;
};

/** La tarjeta con las 12 palabras, en PDF o impresa. */
export function cardSection(g: SaveState, caps: SheetCapsule[], saveCard: () => void, printed: () => void, note: HTMLElement): HTMLElement[] {
  const words = cardWords(g)!;
  const holder = el("div", { class: "wcard-box" });
  let veil = true;
  const show = link("", () => {
    veil = !veil;
    draw();
  });
  const draw = (): void => {
    holder.replaceChildren(buildCard(words, sheetData(g, caps), veil));
    show.textContent = veil ? "Ver las palabras" : "Ocultar las palabras";
  };
  draw();
  const byFile = cardByFile(g);
  const print = (): void => {
    printPaper("card");
    note.textContent = byFile ? "Cuando tengas la tarjeta en la mano, marca su casilla arriba." : "Comprueba que ha salido bien antes de cerrar.";
    printed();
  };
  return [
    el("h2", {}, "Tu tarjeta"),
    el(
      "p",
      { class: "muted" },
      byFile ? "" : "Si la quieres también en PDF o impresa, aquí la tienes. ",
      `Mide como una tarjeta de visita, el texto se puede copiar y lleva el código ${g.sheetCode} para saber qué hoja abre. No la dejes junto a la hoja ni a sus archivos.`
    ),
    holder,
    el("div", { class: "pair" }, button("Guardar la tarjeta en PDF", saveCard), button("Imprimir la tarjeta", print)),
    note,
    links(show),
  ];
}

/** Copias en archivo de la hoja y de cada secreto, cifradas igual que en el papel. */
export function filesSection(g: SaveState, caps: SheetCapsule[]): HTMLElement[] {
  const note = el("div", { class: "muted small", "aria-live": "polite" });
  const data = sheetData(g, caps);
  const images = caps.reduce((n, c) => n + c.payloads.length, 0);
  const rows = (): ReturnType<typeof indexRows> => indexRows(caps, g.sheetCode, g.date);

  const work = async (b: HTMLButtonElement, text: string, job: () => Promise<string>): Promise<void> => {
    const had = document.activeElement === b;
    b.disabled = true;
    note.textContent = text;
    try {
      note.textContent = await job();
    } catch {
      note.replaceChildren(msg("bad", "Este navegador no ha podido crear una imagen QR que se lea bien. Guarda el PDF y los .txt, que llevan lo mismo."));
    }
    b.disabled = false;
    // Al desactivarlo ha perdido el foco, y con teclado habría que volver a recorrer la página.
    if (had && document.activeElement === document.body) b.focus({ preventScroll: true });
  };
  const several = "Si el navegador pide permiso para varias descargas, acéptalo y comprueba que están todas.";

  const saveZip = (b: HTMLButtonElement): Promise<void> =>
    work(b, "Preparando el ZIP…", async () => {
      const file = await zipFile(data);
      download(file);
      g.saved = true;
      return `Descargando ${file.name}. Para abrir un secreto, descomprímelo antes.`;
    });
  const saveLoose = (b: HTMLButtonElement): Promise<void> =>
    work(b, "Preparando los archivos…", async () => {
      const files = await allFiles(data);
      await downloadAll(files);
      g.saved = true;
      return `Descargando ${files.length} archivos. ${several}`;
    });
  const saveOne = (file: File): void => {
    download(file);
    note.textContent = `Descargando ${file.name}.`;
  };
  const savePdf = (): void => {
    saveOne(sheetFile(data));
    g.saved = true;
  };
  const saveQr = (b: HTMLButtonElement, c: SheetCapsule): Promise<void> => {
    const n = c.payloads.length;
    return work(b, n > 1 ? `Preparando ${n} imágenes…` : "Preparando la imagen…", async () => {
      const files = await qrFiles(c);
      await downloadAll(files);
      return n > 1 ? `Descargando ${n} imágenes, de ${files[0]!.name} a ${files.at(-1)!.name}. ${several}` : `Descargando ${files[0]!.name}.`;
    });
  };

  const row = (c: SheetCapsule, i: number): HTMLElement => {
    const n = c.payloads.length;
    const { name, account } = splitLabel(c.label);
    const id = "tag-" + i;
    const tag: HTMLInputElement = el("input", {
      id,
      class: "in",
      maxlength: MAX_TAG,
      ...PRIVATE_INPUT,
      value: c.tag,
      placeholder: "sin nombre",
      oninput: () => (c.tag = slug(tag.value)),
      // Lo que se ve al salir del campo es lo que llevará el archivo.
      onblur: () => (tag.value = c.tag),
    });
    return el(
      "li",
      { class: "item" },
      el("div", {}, el("b", {}, name), account ? el("small", {}, breakable(account)) : null, el("small", {}, `Código ${c.code}`)),
      el(
        "div",
        { class: "acts" },
        button("Guardar .txt", () => saveOne(textFile(c)), `Guardar .txt de ${c.label}`),
        button(n > 1 ? `Guardar ${n} QR` : "Guardar QR", (b) => void saveQr(b, c), `Guardar ${n > 1 ? n + " QR" : "QR"} de ${c.label}`)
      ),
      el("div", { class: "tag" }, el("label", { for: id }, el("span", { class: "sr" }, `Nombre de los archivos de ${c.label}: `), prefixOf(c) + "-"), tag)
    );
  };

  const addTo = async (): Promise<void> => {
    const f = picker.files?.[0];
    picker.value = ""; // para que elegir otra vez el mismo archivo también cuente
    if (!f) return;
    const old = readIndex(await f.text().catch(() => ""));
    if (!old) {
      note.replaceChildren(msg("bad", `«${f.name}» no es un índice de Keyprism.`));
      return;
    }
    const all = mergeIndex(old, rows());
    const file = indexFile(all);
    download(file);
    note.textContent = `Descargando ${file.name}, con ${all.length} secretos. Sustituye con él al anterior.`;
  };
  const picker = el("input", { type: "file", accept: ".html,text/html", onchange: () => void addTo() });

  return [
    el("h2", {}, "Guárdala también en archivos"),
    el(
      "p",
      { class: "muted" },
      `Para un pendrive o un disco: el PDF de la hoja, ${caps.length > 1 ? "el .txt y los QR de cada secreto" : images > 1 ? "el .txt y los QR" : "el .txt y el QR"}, y un índice con nombres y usuarios. Los secretos van cifrados; los nombres, no. La tarjeta no se incluye, porque quien tuviera las dos cosas lo abriría todo.`
    ),
    el("div", { class: "pair" }, button("Guardar todo en un ZIP", (b) => void saveZip(b)), button("Guardar los archivos sueltos", (b) => void saveLoose(b))),
    note,
    el(
      "details",
      { class: "each" },
      el("summary", {}, icon("chev"), "Elegir archivos y cambiarles el nombre"),
      el(
        "div",
        {},
        el("p", { class: "muted small" }, "Lo que escribas detrás del código te servirá para reconocer el archivo. Puedes dejarlo vacío."),
        el(
          "ul",
          { class: "items files" },
          caps.map(row),
          el(
            "li",
            { class: "item" },
            el("div", {}, el("b", {}, "La hoja entera"), el("small", {}, `Código ${g.sheetCode}`)),
            el("div", { class: "acts" }, button("Guardar PDF", savePdf, "Guardar la hoja en PDF"))
          ),
          el(
            "li",
            { class: "item" },
            el("div", {}, el("b", {}, "El índice"), el("small", {}, "Qué nombre y usuario hay detrás de cada código")),
            el(
              "div",
              { class: "acts" },
              button("Guardar índice", () => saveOne(indexFile(rows()))),
              el("label", { class: "btn filebtn" }, "Añadir a uno que ya tengo", picker)
            )
          )
        )
      )
    ),
  ];
}

interface WarningOptions {
  /** Qué se hace al seguir: con la tarjeta ya sacada y sin ella. */
  held: string;
  anyway: string;
  leave: () => void;
  /** Se ha descargado la tarjeta desde el aviso. */
  onget?: () => void;
}

/** No deja perder sin más las 12 palabras cuando puede que solo estén en este dispositivo. */
export function cardWarning(g: SaveState, o: WarningOptions): HTMLElement {
  const { words, sheet } = g.made!;
  const title = g.cardOut ? "¿Tienes ya la tarjeta?" : "Aún no tienes la tarjeta.";
  const get = link(g.cardOut ? "Guardarla otra vez en PDF" : "Guardarla en PDF", () => {
    download(cardFile(listed(words), sheet));
    g.cardOut = true;
    const next = cardWarning(g, o);
    box.replaceWith(next);
    $(".link", next).focus({ preventScroll: true });
    o.onget?.();
  });
  const lost = `sin las 12 palabras nadie podrá abrir la hoja ${sheet.code}, tampoco tú.`;
  say(title);
  const box = msg(
    "bad",
    el("b", {}, title + " "),
    g.cardOut ? `La has descargado o mandado a imprimir, pero no has dicho que la tengas. Compruébalo antes de seguir: ${lost}` : "S" + lost.slice(1),
    links(get, link(g.cardOut ? o.held : o.anyway, o.leave))
  );
  return box;
}
