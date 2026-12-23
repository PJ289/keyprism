import type { SheetCapsule } from "./capsules.js";

/** Los textos de la hoja, iguales al imprimirla y al guardarla en PDF. */
export const SHEET = {
  title: "Hoja Keyprism",
  sub: "No escribas aquí las 12 palabras. Guárdalas en otro sitio.",
  found: {
    title: "Si te has encontrado este papel",
    text: "Contiene claves cifradas de una persona. Por sí solo no permite abrir nada: faltan 12 palabras que no están aquí.",
  },
  open: {
    title: "Si tienes que abrirlo",
    text: "1. Busca la tarjeta con las 12 palabras. 2. Abre Keyprism en un móvil u ordenador (no necesita internet). 3. Pulsa «Abrir una hoja» y enséñale un QR a la cámara o hazle una foto.",
  },
  where: "Keyprism está en:",
  imported: "De otra hoja: se abre con las palabras de su hoja original.",
};

export function howToRead(c: SheetCapsule): string {
  const n = c.payloads.length;
  return n > 1
    ? `Código ${c.code} · ocupa ${n} QR y hay que leerlos todos, en cualquier orden. Si no se leen, teclea las ${c.lines.length} líneas de debajo.`
    : `Código ${c.code} · si el QR no se lee, teclea estas ${c.lines.length} líneas`;
}

export const CARD = {
  title: "Tus 12 palabras de Keyprism",
  warn: "No la guardes con la hoja: juntas lo abren todo.",
  cut: "Recorta por la línea. Mide 85 × 55 mm, como una tarjeta de visita.",
};

/** «A, B y 2 más», con los que quepan según `fits`. */
export function listThatFits(names: string[], fits: (s: string) => boolean): string {
  for (let n = names.length; n > 0; n--) {
    const shown = names.slice(0, n);
    const rest = names.length - n;
    const text = rest ? `${shown.join(", ")} y ${rest} más` : shown.join(", ").replace(/, ([^,]*)$/, " y $1");
    if (fits(text)) return text;
  }
  return "";
}
