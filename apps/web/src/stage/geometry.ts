export type Point = [number, number];

/** Medidas del dibujo, en píxeles del escenario. Los índices 0 y 1 son la hoja y la tarjeta. */
export interface Geometry {
  W: number;
  H: number;
  /** Centro y lado del prisma. */
  px: number;
  py: number;
  s: number;
  /** Punto por el que la luz blanca entra y punto por el que sale en colores. */
  E: Point;
  X: Point;
  y0: number;
  tx: [number, number];
  ny: [number, number];
  gap: number;
  oe: (i: number, j: number) => number;
  turn: (x: number, y: number) => void;
  tri: [Point, Point, Point];
  dots: SVGRectElement[];
}

export interface StageLabels {
  src?: [string, string];
  sheet?: [string, string];
  words?: [string, string];
}

export interface StageState {
  /** 0 a 1: luz blanca, haz de la hoja y haz de las palabras. */
  white: number;
  sheet: number;
  words: number;
  /** Puntos sobre la luz blanca: uno por secreto. */
  gems: number;
  /** Rayas encendidas de la tarjeta, una por palabra. */
  dots: boolean[] | null;
  /** «out»: el secreto se reparte. «in»: las dos partes se juntan. */
  flow: "in" | "out";
  labels: StageLabels;
  qr: string | null;
  busy: boolean;
}

export type LitState = StageState & { lit: boolean[] };
export interface Delays {
  beam: number;
  white: number;
  settle: number;
}

export const WARM = ["oklch(.68 .21 18)", "oklch(.74 .19 45)", "oklch(.81 .17 72)", "oklch(.88 .18 98)", "oklch(.83 .2 128)"] as const;
export const COOL = ["oklch(.8 .18 155)", "oklch(.79 .13 195)", "oklch(.72 .14 232)", "oklch(.66 .17 265)", "oklch(.62 .2 300)"] as const;
