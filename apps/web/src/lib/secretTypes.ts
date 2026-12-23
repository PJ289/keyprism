export type SecretType = "bitlocker" | "2fa" | "wallet" | "password" | "file";

/** Un archivo elegido por el usuario: se guarda byte a byte, sea texto o no. */
export interface SecretFile {
  name: string;
  bytes: Uint8Array;
  text: boolean;
}

export interface Draft {
  type: SecretType;
  label: string;
  /** Usuario o cuenta: distingue dos secretos del mismo sitio. */
  account: string;
  secret: string;
  file: SecretFile | null;
}

export const freshDraft = (): Draft => ({ type: "bitlocker", label: "", account: "", secret: "", file: null });

/** Cabe una clave PGP RSA-4096 entera; con más, la hoja pasa de unas cuantas páginas. */
export const MAX_SECRET_BYTES = 12_288;

interface TypeInfo {
  name: string;
  short: string;
  icon: string;
  placeholder: string;
  labelPlaceholder: string;
  hint: string;
  help: [string, ...string[]];
  /** Tiene sentido preguntar de qué usuario es. */
  hasAccount: boolean;
  /** Qué hacer con el secreto una vez abierto. */
  advice: string;
}

export const TYPES: Record<SecretType, TypeInfo> = {
  bitlocker: {
    name: "Clave de BitLocker",
    short: "BitLocker",
    icon: "drive",
    placeholder: "135795-246301-357082-468072-579018-690811-013574-124685",
    labelPlaceholder: "Portátil del trabajo",
    hint: "8 grupos de 6 cifras. Se comprueba cada grupo mientras escribes.",
    help: [
      "Dónde está la clave",
      "En Windows: «Administrar BitLocker» y «Hacer copia de seguridad de la clave de recuperación». En cuentas Microsoft: account.microsoft.com/devices/recoverykey.",
      "Es un número largo de 48 cifras, en grupos de 6.",
    ],
    hasAccount: false,
    advice: "Escribe las cifras en la pantalla azul del ordenador bloqueado. Los guiones se ponen solos.",
  },
  "2fa": {
    name: "Códigos de respaldo (2FA)",
    short: "Códigos 2FA",
    icon: "2fa",
    placeholder: "4821 9037\n7719 2045\n3306 8812",
    labelPlaceholder: "Google de casa",
    hint: "Un código por línea, tal como te los dio el servicio.",
    help: [
      "Qué son",
      "Los códigos de un solo uso que te dan Google, GitHub o tu banco para entrar si pierdes el móvil.",
      "Pega solo los códigos sin usar.",
    ],
    hasAccount: true,
    advice: "Cada código sirve una sola vez. Tacha el que uses.",
  },
  wallet: {
    name: "Palabras de una cartera",
    short: "Cartera",
    icon: "wallet",
    placeholder: "palabra1 palabra2 palabra3 …",
    labelPlaceholder: "Cartera fría",
    hint: "Las palabras en orden, separadas por espacios.",
    help: [
      "Cuidado con dos listas parecidas",
      "Las palabras de tu cartera son el secreto que guardas aquí. Las 12 palabras de Keyprism, que verás en el paso siguiente, son otras: la llave de la hoja.",
    ],
    hasAccount: false,
    advice: "Introdúcelas en el orden numerado. No las escribas en una web ni se las leas a nadie.",
  },
  password: {
    name: "Contraseña",
    short: "Contraseña",
    icon: "pass",
    placeholder: "Tu contraseña",
    labelPlaceholder: "Gestor de contraseñas",
    hint: "Se guarda exactamente como la escribas, con sus mayúsculas y espacios.",
    help: [
      "Qué contraseña merece la pena",
      "La que abre las demás: el gestor de contraseñas, el correo principal o el disco del NAS.",
    ],
    hasAccount: true,
    advice: "Respeta mayúsculas y signos.",
  },
  file: {
    name: "Clave o archivo",
    short: "Archivo",
    icon: "key",
    placeholder: "Pega aquí la clave o elige un archivo",
    labelPlaceholder: "Clave SSH del NAS",
    hint: "Hasta 12 KB. Cuanto más largo, más códigos QR tendrá la hoja.",
    help: [
      "Archivos",
      "Sirve para claves privadas, semillas de recuperación o notas. Un archivo de 3 KB ocupa varios códigos QR y habrá que leerlos todos para abrirlo.",
    ],
    hasAccount: true,
    advice: "Cópialo y pégalo donde te lo pidan, o descárgalo como archivo.",
  },
};

const encoder = new TextEncoder();
export const byteLength = (s: string): number => encoder.encode(s).length;

export function sizeText(n: number): string {
  return n < 1024 ? `${n} bytes` : `${(n / 1024).toLocaleString("es-ES", { maximumFractionDigits: 1 })} KB`;
}

/** Clave de BitLocker: 8 grupos de 6 cifras, cada uno múltiplo de 11 y menor que 720.896. */
export function checkBitlocker(t: string): { groups: string[]; bad: number[]; ok: boolean } {
  const groups = t.replace(/[^0-9]/g, "").match(/.{1,6}/g) ?? [];
  const bad = groups
    .map((g, i) => (g.length === 6 && Number(g) % 11 === 0 && Number(g) / 11 < 65536 ? -1 : i))
    .filter((i) => i >= 0);
  return { groups, bad, ok: groups.length === 8 && !bad.length };
}

const WALLET_LENGTHS = [12, 15, 18, 21, 24];

export type Verdict = { ok: true; note: string; warn?: boolean } | { ok: false; msg: string };

export const isEmpty = (d: Draft): boolean => !d.file && !d.secret.trim();

export function validate(d: Draft): Verdict {
  if (isEmpty(d)) return { ok: false, msg: "" };
  const size = d.file ? d.file.bytes.length : byteLength(cleanSecret(d.type, d.secret));
  if (size > MAX_SECRET_BYTES) return { ok: false, msg: "Ocupa más de 12 KB y no cabe en una hoja manejable." };
  if (d.file) return { ok: true, note: `${d.file.name} · ${sizeText(size)}, se guarda tal cual` };
  const t = d.secret.trim();
  if (d.type === "bitlocker") {
    const r = checkBitlocker(t);
    if (r.ok) return { ok: true, note: "Los 8 grupos son correctos" };
    // Con las 48 cifras completas se admite el texto que las acompañe al copiarlas de Windows.
    if (/\p{L}/u.test(t) && r.groups.length < 8) {
      return { ok: false, msg: "Una clave de BitLocker solo lleva cifras. Si es otra cosa, cambia el tipo de secreto." };
    }
    if (r.bad.length) {
      return {
        ok: false,
        msg: `${r.bad.length > 1 ? "Revisa los grupos" : "Revisa el grupo"} ${r.bad.map((i) => i + 1).join(", ")}: no coincide con una clave de BitLocker. Compáralo con el original.`,
      };
    }
    return {
      ok: false,
      msg: r.groups.length < 8 ? `Faltan grupos: hay ${r.groups.length} de 8.` : `Sobran cifras: hay ${r.groups.length} grupos y deben ser 8.`,
    };
  }
  if (d.type === "wallet") {
    const n = t.split(/\s+/).length;
    const usual = WALLET_LENGTHS.includes(n);
    const count = n === 1 ? "1 palabra" : `${n} palabras`;
    return { ok: true, warn: !usual, note: usual ? count : `${count}: lo habitual son 12 o 24, revísalo` };
  }
  if (d.type === "2fa") {
    const n = t.split("\n").filter((x) => x.trim()).length;
    return { ok: true, note: n === 1 ? "1 código" : n + " códigos" };
  }
  const n = [...cleanSecret(d.type, d.secret)].length;
  return { ok: true, note: n === 1 ? "1 carácter" : `${n} caracteres` };
}

/** Lo que se cifra a partir de lo tecleado. En contraseñas los espacios cuentan. */
export function cleanSecret(type: SecretType, s: string): string {
  // Una clave PEM u OpenSSH sin el salto de línea final no se puede cargar.
  if (type === "file") return s;
  if (type === "bitlocker") return checkBitlocker(s).groups.join("-");
  // Un archivo de Windows que se guarda como otro tipo dejaría un retorno de carro que no se ve.
  const t = s.replace(/\r\n?/g, "\n");
  return type === "password" ? t.replace(/^\n+|\n+$/g, "") : t.trim();
}

export const secretBytes = (d: Draft): Uint8Array => d.file?.bytes ?? encoder.encode(cleanSecret(d.type, d.secret));

/** El texto si los bytes lo son de verdad (UTF-8 válido y sin caracteres de control). */
export function asText(bytes: Uint8Array): string | null {
  try {
    const t = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return /[\0-\x08\x0e-\x1f]/.test(t) ? null : t;
  } catch {
    return null;
  }
}

/** El tipo no viaja en la cápsula: al abrir se deduce del contenido. */
export function guessType(t: string | null): SecretType {
  if (t === null) return "file";
  if (/^[\d\s-]+$/.test(t) && checkBitlocker(t).ok) return "bitlocker";
  const lines = t.trim().split("\n");
  const words = t.trim().split(/\s+/);
  if (WALLET_LENGTHS.includes(words.length) && words.every((w) => /^\p{L}+$/u.test(w))) return "wallet";
  if (lines.length > 1 && lines.every((l) => /^[A-Za-z0-9]{4,}([ -][A-Za-z0-9]{3,})*$/.test(l.trim()))) return "2fa";
  if (lines.length === 1 && t.length <= 120) return "password";
  return "file";
}

/** Segundos que se ve el secreto: copiar 48 cifras o 24 palabras a mano lleva más. */
export const timeFor = (type: SecretType): number => (type === "bitlocker" || type === "wallet" ? 180 : 90);
