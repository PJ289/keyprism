import { describe, expect, it } from "vitest";
import {
  ENTROPY_FLOOR_BITS,
  SPANISH_WORDS,
  buildCustomCombination,
  combinationCandidates,
  estimateCustomPhraseEntropyBits,
  generateDicewareCombination,
  isValidDicewareCombination,
  verifyChecksumDisplay,
} from "../src/combo.js";

describe("combinación maestra — modo diceware", () => {
  it("genera 12 palabras válidas (mnemonic BIP39 en español, ~128 bits)", async () => {
    const combo = await generateDicewareCombination();
    expect(combo.combination.split(" ")).toHaveLength(12);
    expect(combo.estimatedBits).toBe(128);
    expect(isValidDicewareCombination(combo.combination)).toBe(true);
  });

  it("detecta una palabra cambiada como checksum inválido", async () => {
    const combo = await generateDicewareCombination();
    const words = combo.combination.split(" ");
    words[0] = words[0] === "abaco" ? "abdomen" : "abaco";
    expect(isValidDicewareCombination(words.join(" "))).toBe(false);
  });

  it("dos generaciones no producen la misma frase (fuente aleatoria real)", async () => {
    const a = await generateDicewareCombination();
    const b = await generateDicewareCombination();
    expect(a.combination).not.toBe(b.combination);
  });
});

describe("combinación maestra — modo custom con relleno", () => {
  it("no añade relleno si la frase ya supera el suelo de entropía", async () => {
    // 14 palabras distintas × 6 bits = 84 bits: hace falta una frase larga.
    const longPhrase =
      "zafiro tormenta quince bicicleta naranja volcán silencio dragón museo ventana lluvia marfil cometa trébol";
    const bits = estimateCustomPhraseEntropyBits(longPhrase);
    expect(bits).toBeGreaterThanOrEqual(ENTROPY_FLOOR_BITS);
    const combo = await buildCustomCombination(longPhrase);
    expect(combo.combination).toBe(longPhrase);
  });

  it.each([
    "aaaaaaaaaaaaaaaaaa",
    "Password1234567",
    "contraseña contraseña",
    "mi perro se llama toby",
    "Xk9#mQ2!vL7$wR4@zT8&pN1*sJ6%",
  ])("la frase %j no llega sola al suelo y recibe relleno", async (phrase) => {
    expect(estimateCustomPhraseEntropyBits(phrase)).toBeLessThan(ENTROPY_FLOOR_BITS);
    const combo = await buildCustomCombination(phrase);
    expect(combo.combination.startsWith(phrase)).toBe(true);
    expect(combo.combination.length).toBeGreaterThan(phrase.length);
    expect(combo.estimatedBits).toBeGreaterThanOrEqual(ENTROPY_FLOOR_BITS);
  });

  it("las palabras repetidas no suman entropía", () => {
    expect(estimateCustomPhraseEntropyBits("perro Perro perro")).toBe(
      estimateCustomPhraseEntropyBits("perro")
    );
  });

  it("añade palabras de relleno si la frase es débil, hasta cubrir el suelo", async () => {
    const weakPhrase = "hola";
    const combo = await buildCustomCombination(weakPhrase);
    expect(combo.combination.startsWith(weakPhrase)).toBe(true);
    expect(combo.combination.split(" ").length).toBeGreaterThan(1);
    expect(combo.estimatedBits).toBeGreaterThanOrEqual(ENTROPY_FLOOR_BITS);
  });

  it("el relleno es aleatorio entre llamadas", async () => {
    const a = await buildCustomCombination("hola");
    const b = await buildCustomCombination("hola");
    expect(a.combination).not.toBe(b.combination);
  });
});

describe("checksum de erratas (no es control de seguridad, solo UX)", () => {
  it("valida correctamente la propia combinación", async () => {
    const combo = await buildCustomCombination("mi frase personal de prueba");
    expect(
      await verifyChecksumDisplay(combo.combination, combo.checksumDisplay)
    ).toBe(true);
  });

  it("detecta una errata de un solo carácter", async () => {
    const combo = await buildCustomCombination("mi frase personal de prueba");
    const typo = combo.combination.slice(0, -1) + "X";
    expect(await verifyChecksumDisplay(typo, combo.checksumDisplay)).toBe(false);
  });
});

describe("combinationCandidates (lo tecleado al descifrar)", () => {
  it("recupera el mnemonic generado aunque se teclee con mayúsculas, sin tildes y con espacios de más", async () => {
    const { combination } = await generateDicewareCombination();
    const sloppy =
      "  " +
      combination
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .split(" ")
        .map((w, i) => (i === 0 ? w[0]!.toUpperCase() + w.slice(1) : w))
        .join("   ") +
      " ";
    const [first] = combinationCandidates(sloppy);
    expect(first!.normalize("NFC")).toBe(combination.normalize("NFC"));
  });

  it("un mnemonic bien tecleado da un único candidato", async () => {
    const { combination } = await generateDicewareCombination();
    expect(combinationCandidates(combination)).toHaveLength(1);
  });

  it("conserva lo tecleado (recortado) por si es una frase propia que parece un mnemonic", async () => {
    const { combination } = await generateDicewareCombination();
    const capitalized = combination
      .split(" ")
      .map((w) => w[0]!.toUpperCase() + w.slice(1))
      .join(" ");
    const candidates = combinationCandidates(` ${capitalized} `);
    expect(candidates).toHaveLength(2);
    expect(candidates[1]).toBe(capitalized);
  });

  it("una frase propia solo se recorta", () => {
    expect(combinationCandidates("  Mi Frase  propia ")).toEqual(["Mi Frase  propia"]);
  });
});

describe("SPANISH_WORDS", () => {
  it("son 2048, en NFC y distintas aunque se escriban sin tildes", () => {
    expect(SPANISH_WORDS).toHaveLength(2048);
    expect(SPANISH_WORDS.every((w) => w === w.normalize("NFC"))).toBe(true);
    const bare = SPANISH_WORDS.map((w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
    expect(new Set(bare).size).toBe(2048);
  });

  it("incluye todas las que salen en una combinación nueva", async () => {
    const { combination } = await generateDicewareCombination();
    for (const w of combination.normalize("NFC").split(" ")) expect(SPANISH_WORDS).toContain(w);
  });
});
