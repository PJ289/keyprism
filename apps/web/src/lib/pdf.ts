import { type TextImage, imageWidth, textImage } from "./textImage.js";

/**
 * Lo mínimo de PDF para sacar la hoja y la tarjeta sin librerías: texto con las
 * fuentes que trae cualquier lector, rayas y rectángulos, e imagen para los
 * nombres que esas fuentes no pueden escribir. Va sin comprimir, así
 * que `pdfStrings` puede volver a leer lo que se escribió aquí.
 */

/** Normal, negrita y de ancho fijo. */
export type Font = "r" | "b" | "m";

const FONTS: Record<Font, string> = { r: "Helvetica", b: "Helvetica-Bold", m: "Courier" };

/** Anchos por milésima, de 0x20 a 0xFF en WinAnsi. «556x3» son tres seguidos. */
const widths = (s: string): number[] =>
  s.split(" ").flatMap((t) => {
    const [w, n = "1"] = t.split("x");
    return Array<number>(Number(n)).fill(Number(w));
  });
const TAIL_R = "667x6 1000 722 667x4 278x4 722x2 778x5 584 778 722x4 667x2 611 556x6 889 500 556x4 278x4 556x7 584 611 556x4 500 556 500";
const TAIL_B = "722x6 1000 722 667x4 278x4 722x2 778x5 584 778 722x4 667x2 611 556x6 889 556x5 278x4 611x7 584 611x5 556 611 556";
const WIDTHS = {
  r: widths(
    "278x2 355 556x2 889 667 191 333x2 389 584 278 333 278x2 556x10 278x2 584x3 556 1015 667x2 722x2 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667x2 611 278x3 469 556 333 556x2 500 556x2 278 556x2 222x2 500 222 833 556x4 333 500 278 556 500 722 500x3 334 260 334 584 0 556 0 222 556 333 1000 556x2 333 1000 667 333 1000 0 611 0x2 222x2 333x2 350 556 1000 333 1000 500 333 944 0 500 667 278 333 556x4 260 556 333 737 370 556 584 333 737 333 400 584 333x3 556 537 278 333x2 365 556 834x3 611 " +
      TAIL_R
  ),
  b: widths(
    "278 333 474 556x2 889 722 238 333x2 389 584 278 333 278x2 556x10 333x2 584x3 611 975 722x4 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667x2 611 333 278 333 584 556 333 556 611 556 611 556 333 611x2 278x2 556 278 889 611x4 389 556 333 611 556 778 556x2 500 389 280 389 584 0 556 0 278 556 500 1000 556x2 333 1000 667 333 1000 0 611 0x2 278x2 500x2 350 556 1000 333 1000 556 333 944 0 500 667 278 333 556x4 280 556 333 737 370 556 584 333 737 333 400 584 333x3 611 556 278 333x2 365 556 834x3 611 " +
      TAIL_B
  ),
};

/** Lo que WinAnsi tiene entre 0x80 y 0x9F; el resto coincide con Unicode. */
const HIGH = "€\0‚ƒ„…†‡ˆ‰Š‹Œ\0Ž\0\0‘’“”•–—˜™š›œ\0žŸ";

function winByte(ch: string): number | null {
  const code = ch.codePointAt(0)!;
  if ((code >= 0x20 && code < 0x7f) || (code >= 0xa0 && code <= 0xff)) return code;
  const high = code > 0xff ? HIGH.indexOf(ch) : -1;
  return high >= 0 ? 0x80 + high : null;
}

/** Un carácter por byte. Lo que la fuente no tiene pierde su signo o, si ni así, sale como «?». */
function encode(s: string): string {
  let out = "";
  for (const ch of s.normalize("NFC")) {
    const b = winByte(ch) ?? winByte([...ch.normalize("NFKD")][0]!) ?? 0x3f;
    out += String.fromCharCode(b);
  }
  return out;
}

/** Se puede escribir tal cual, sin perder ningún signo. */
const inFont = (s: string): boolean => [...s.normalize("NFC")].every((ch) => winByte(ch) !== null);

function decode(raw: string): string {
  return [...raw]
    .map((c) => {
      const b = c.charCodeAt(0);
      return b >= 0x80 && b < 0xa0 ? HIGH[b - 0x80]! : c;
    })
    .join("");
}

const MM = 72 / 25.4;
const num = (n: number): string => String(Math.round(n * 1000) / 1000);

/** Ancho en milímetros de un texto a `size` puntos. */
export function textWidth(s: string, font: Font, size: number): number {
  const drawn = inFont(s) ? null : imageWidth(s, font === "b");
  if (drawn !== null) return (drawn * size) / 1000 / MM;
  const bytes = encode(s);
  let w = 0;
  for (let i = 0; i < bytes.length; i++) w += font === "m" ? 600 : (WIDTHS[font][bytes.charCodeAt(i) - 32] ?? 0);
  return (w * size) / 1000 / MM;
}

/** Recorta con puntos suspensivos lo que no cabe en `max` milímetros. */
export function clip(s: string, font: Font, size: number, max: number): string {
  if (textWidth(s, font, size) <= max) return s;
  const chars = [...s];
  while (chars.length && textWidth(chars.join("").trimEnd() + "…", font, size) > max) chars.pop();
  return chars.join("").trimEnd() + "…";
}

/** Parte en líneas de `max` milímetros; una palabra más larga que la línea se corta. */
export function wrap(s: string, font: Font, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const longer = line ? line + " " + word : word;
    if (textWidth(longer, font, size) <= max) {
      line = longer;
      continue;
    }
    if (line) lines.push(line);
    line = "";
    for (const ch of word) {
      if (line && textWidth(line + ch, font, size) > max) {
        lines.push(line);
        line = "";
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** Medidas en milímetros desde la esquina de arriba a la izquierda. */
export class PdfPage {
  private ops: string[] = [];
  readonly images: TextImage[] = [];

  constructor(
    readonly width: number,
    readonly height: number
  ) {}

  /** `y` es la línea de base; `gray` va de 0 (negro) a 1 (blanco). */
  text(x: number, y: number, s: string, font: Font, size: number, gray = 0): void {
    const image = inFont(s) ? null : textImage(s, font === "b", size, gray);
    if (image) {
      const { box } = image;
      this.images.push(image);
      // Con /ink el blanco de la imagen no tapa lo que cuelga de la línea de encima.
      this.ops.push(`q /ink gs ${num(box.width)} 0 0 ${num(box.height)} ${num(x * MM + box.x)} ${num((this.height - y) * MM + box.y)} cm /i${this.images.length} Do Q`);
      return;
    }
    const body = encode(s).replace(/[\\()]/g, "\\$&");
    this.ops.push(`BT /${font} ${num(size)} Tf ${num(gray)} g ${num(x * MM)} ${num((this.height - y) * MM)} Td (${body}) Tj ET`);
  }

  textRight(x: number, y: number, s: string, font: Font, size: number, gray = 0): void {
    this.text(x - textWidth(s, font, size), y, s, font, size, gray);
  }

  line(x1: number, y1: number, x2: number, y2: number, width = 0.2, gray = 0): void {
    const p = (x: number, y: number): string => `${num(x * MM)} ${num((this.height - y) * MM)}`;
    this.ops.push(`${num(gray)} G ${num(width * MM)} w ${p(x1, y1)} m ${p(x2, y2)} l S`);
  }

  box(x: number, y: number, w: number, h: number, width = 0.2, gray = 0): void {
    this.ops.push(`${num(gray)} G ${num(width * MM)} w ${this.rect(x, y, w, h)} S`);
  }

  private rect(x: number, y: number, w: number, h: number): string {
    return `${num(x * MM)} ${num((this.height - y - h) * MM)} ${num(w * MM)} ${num(h * MM)} re`;
  }

  /** Un QR de `side` mm con su margen dentro. Va en un solo trazado para que no se vean rendijas entre módulos. */
  matrix(x: number, y: number, side: number, size: number, dark: (row: number, col: number) => boolean, quiet = 1): void {
    const m = side / (size + 2 * quiet);
    const runs: string[] = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!dark(r, c)) continue;
        const from = c;
        while (c + 1 < size && dark(r, c + 1)) c++;
        runs.push(this.rect(x + (from + quiet) * m, y + (r + quiet) * m, (c - from + 1) * m, m));
      }
    }
    this.ops.push(`0 g ${runs.join("\n")} f`);
  }

  content(): string {
    return this.ops.join("\n");
  }
}

export class Pdf {
  private pages: PdfPage[] = [];

  constructor(private title: string) {}

  page(width: number, height: number): PdfPage {
    const p = new PdfPage(width, height);
    this.pages.push(p);
    return p;
  }

  get all(): readonly PdfPage[] {
    return this.pages;
  }

  bytes(): Uint8Array<ArrayBuffer> {
    const fonts = Object.keys(FONTS) as Font[];
    // 1 catálogo, 2 páginas, 3 datos, 4… fuentes, dos objetos por página y las imágenes.
    const firstFont = 4;
    const firstPage = firstFont + fonts.length;
    let nextImage = firstPage + this.pages.length * 2;
    const objects = [
      // Sin escalar: la tarjeta tiene que salir del tamaño de una tarjeta.
      "<< /Type /Catalog /Pages 2 0 R /Lang (es) /ViewerPreferences << /PrintScaling /None /DisplayDocTitle true >> >>",
      `<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, i) => `${firstPage + i * 2} 0 R`).join(" ")}] >>`,
      `<< /Title (${encode(this.title).replace(/[\\()]/g, "\\$&")}) /Producer (Keyprism) >>`,
      ...fonts.map((f) => `<< /Type /Font /Subtype /Type1 /BaseFont /${FONTS[f]} /Encoding /WinAnsiEncoding >>`),
      ...this.pages.flatMap((p, i) => {
        const body = p.content();
        const used = fonts.map((f, j) => `/${f} ${firstFont + j} 0 R`).join(" ");
        const images = p.images.map((_, j) => `/i${j + 1} ${nextImage++} 0 R`).join(" ");
        return [
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(p.width * MM)} ${num(p.height * MM)}] /Resources << /Font << ${used} >>${images && ` /XObject << ${images} >> /ExtGState << /ink << /BM /Multiply >> >>`} >> /Contents ${firstPage + i * 2 + 1} 0 R >>`,
          `<< /Length ${body.length} >>\nstream\n${body}\nendstream`,
        ];
      }),
      ...this.pages.flatMap((p) => p.images).map(
        (m) =>
          `<< /Type /XObject /Subtype /Image /Width ${m.width} /Height ${m.height} /ColorSpace /DeviceGray /BitsPerComponent 8 /Length ${m.gray.length} >>\nstream\n${latin1(m.gray)}\nendstream`
      ),
    ];
    let out = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
    const offsets = objects.map((o, i) => {
      const at = out.length;
      out += `${i + 1} 0 obj\n${o}\nendobj\n`;
      return at;
    });
    const xref = out.length;
    out +=
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
      offsets.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("") +
      `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i);
    return bytes;
  }
}

/** Un carácter por byte, por trozos: con todos de una vez se desborda la pila. */
function latin1(bytes: Uint8Array): string {
  let raw = "";
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return raw;
}

/** Los textos de un PDF hecho aquí, en su orden. Con otros PDF, que van comprimidos, no sale nada. */
export function pdfStrings(bytes: Uint8Array): string[] {
  return [...latin1(bytes).matchAll(/\(((?:[^\\()]|\\[\\()])*)\) Tj/g)].map((m) => decode(m[1]!.replace(/\\(.)/g, "$1")));
}
