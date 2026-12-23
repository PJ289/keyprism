import { describe, expect, it } from "vitest";
import type { SheetCapsule } from "../src/lib/capsules.js";
import { cardFooter } from "../src/lib/documents.js";
import { findWords, wordsFromFile } from "../src/lib/findWords.js";
import { joinLabel, slug, splitLabel, tagFor, withoutSeparator } from "../src/lib/names.js";
import { Pdf, pdfStrings, wrap } from "../src/lib/pdf.js";
import { newCombo } from "../src/lib/words.js";

describe("nombres", () => {
  it("un « · » escrito a mano no se confunde con el que separa el usuario", () => {
    const label = joinLabel(withoutSeparator("Banco · Ahorro"), withoutSeparator("ana · casa"));
    expect(splitLabel(label)).toEqual({ name: "Banco - Ahorro", account: "ana - casa" });
    expect(splitLabel(withoutSeparator("Banco · Ahorro"))).toEqual({ name: "Banco - Ahorro", account: "" });
    expect(withoutSeparator("a · · b ·")).toBe("a - - b -");
    expect(withoutSeparator("Col·legi")).toBe("Col·legi");
  });

  it("el identificador conserva el usuario que empieza por arroba", () => {
    expect(tagFor("Instagram · @ana_personal")).toBe("instagram-ana-personal");
    expect(tagFor("Google · ana@ejemplo.com")).toBe("google-ana");
  });

  it("el identificador vale para otros alfabetos y no lleva signos de ruta", () => {
    expect(slug("Почта й")).toBe("почта-й");
    expect(slug("銀行 / 口座")).toBe("銀行-口座");
    expect(slug("Peña: ../Ñu\\?*")).toBe("pena-nu");
    expect([...slug("я".repeat(80))]).toHaveLength(40);
  });
});

describe("pie de la tarjeta", () => {
  const caps = (...labels: string[]): SheetCapsule[] => labels.map((label, i) => ({ label, code: "A1B2C" + i, imported: false }) as SheetCapsule);
  const lines = (s: string): number => wrap(s, "r", 6.5, 75).length;

  it("cabe en dos líneas aunque el usuario sea muy largo", () => {
    for (const n of [40, 60, 80, 120, 200, 240]) {
      const text = cardFooter(caps(`Banco de la familia · ${"a".repeat(n)}@x.es`));
      expect(lines(text)).toBeLessThanOrEqual(2);
      expect(text).toMatch(/^Banco de la familia · a{20}/);
    }
  });

  it("dice cuántos más hay cuando el primero no cabe entero", () => {
    const text = cardFooter(caps("Correo del trabajo · nombre.apellido.segundo@departamento.organizacion.example.es", "Router", "NAS"));
    expect(text).toMatch(/ y 2 más$/);
    expect(lines(text)).toBeLessThanOrEqual(2);
    expect(cardFooter(caps("Router", "NAS"))).toBe("Router (A1B2C0) y NAS (A1B2C1)");
  });
});

describe("las 12 palabras dentro de un texto", () => {
  const card = "aldea don imitar derecho queja regir himno zafiro retorno vinagre llover receta";

  it("una palabra de la lista en el título no lo impide", () => {
    expect(findWords("Tarjeta\n" + card)?.join(" ")).toBe(card);
    expect(findWords("Mi casa banco\r\n\r\n" + card.replace("queja ", "queja\r\n") + "\r\n\r\nmesa")?.join(" ")).toBe(card);
  });

  it("siempre las encuentra en su línea, lleven lo que lleven alrededor", async () => {
    for (let i = 0; i < 300; i++) {
      const ws = await newCombo();
      expect(findWords(`Mi casa banco\n${ws.join(" ")}\nmesa`)).toEqual(ws);
    }
  });

  it("con dos juegos distintos no elige ninguno", async () => {
    expect(findWords((await newCombo()).join(" ") + "\n" + (await newCombo()).join(" "))).toBeNull();
  });

  it("se leen del PDF de la tarjeta", async () => {
    const ws = await newCombo();
    const pdf = new Pdf("Tarjeta");
    const p = pdf.page(85, 55);
    ws.forEach((w, i) => {
      p.text(5, 5 + i, String(i + 1), "r", 7);
      p.text(10, 5 + i, w, "b", 10);
    });
    expect(pdfStrings(pdf.bytes())).toHaveLength(24);
    expect(await wordsFromFile(new File([pdf.bytes()], "t.pdf"))).toEqual({ words: ws });
  });
});
