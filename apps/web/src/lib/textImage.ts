/**
 * Texto dibujado con las fuentes del sistema, para lo que las del PDF no tienen:
 * otros alfabetos y emojis. Las medidas de fuera van en puntos.
 */

/** Píxeles por punto: 288 ppp, que en papel no se distingue de la letra. */
const SCALE = 4;
const ASCENT = 1.1;
const HEIGHT = 1.45;
/** Borde que tiene que quedar en blanco. */
const EDGE = 2;
/** Gris más claro que puede tener la parte más oscura del dibujo. */
const FAINT = 130;

export interface TextImage {
  /** En píxeles, con un byte de gris por cada uno. */
  width: number;
  height: number;
  gray: Uint8Array;
  /** En puntos; `x` e `y` van de la esquina de abajo a la línea de base. */
  box: { x: number; y: number; width: number; height: number };
}

const context = (canvas: HTMLCanvasElement, bold: boolean, px: number): CanvasRenderingContext2D => {
  const c = canvas.getContext("2d", { willReadFrequently: true })!;
  c.font = `${bold ? "bold " : ""}${px}px Helvetica, Arial, sans-serif`;
  return c;
};

let ruler: HTMLCanvasElement | undefined;

/** Ancho por milésima del tamaño, como en las tablas de las fuentes; null sin navegador. */
export function imageWidth(s: string, bold: boolean): number | null {
  if (typeof document === "undefined") return null;
  return context((ruler ??= document.createElement("canvas")), bold, 1000).measureText(s).width;
}

/** null si no se puede dibujar o si el navegador no deja leer lo dibujado. */
export function textImage(s: string, bold: boolean, size: number, gray: number): TextImage | null {
  const wide = imageWidth(s, bold);
  if (wide === null) return null;
  const px = size * SCALE;
  const canvas = document.createElement("canvas");
  const width = (canvas.width = Math.ceil((wide * px) / 1000) + 2 * EDGE);
  const height = (canvas.height = Math.ceil(px * HEIGHT) + 2 * EDGE);
  const c = context(canvas, bold, px);
  c.fillStyle = "#fff";
  c.fillRect(0, 0, width, height);
  const ink = Math.round(gray * 255);
  c.fillStyle = `rgb(${ink},${ink},${ink})`;
  c.fillText(s, EDGE, EDGE + px * ASCENT);
  const { data } = c.getImageData(0, 0, width, height);
  const out = new Uint8Array(width * height);
  let darkest = 255;
  let clean = true;
  for (let i = 0; i < out.length; i++) {
    const v = Math.round(0.3 * data[i * 4]! + 0.59 * data[i * 4 + 1]! + 0.11 * data[i * 4 + 2]!);
    out[i] = v;
    darkest = Math.min(darkest, v);
    if (i < width && v < 200) clean = false;
  }
  // Los navegadores que protegen de la huella digital devuelven el lienzo en blanco o con ruido.
  if (darkest > 250 || !clean) return null;
  // Un emoji claro, como una nube, casi no se vería en el papel.
  if (darkest > FAINT) for (let i = 0; i < out.length; i++) out[i] = 255 - Math.round(((255 - out[i]!) * (255 - FAINT)) / (255 - darkest));
  return {
    width,
    height,
    gray: out,
    box: { x: -EDGE / SCALE, y: -(height - EDGE - px * ASCENT) / SCALE, width: width / SCALE, height: height / SCALE },
  };
}
