// Pasos comunes de las pruebas: rellenar, leer hojas y abrir secretos como
// lo haría una persona, sin tocar el estado interno de la app.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import QRCode from "qrcode";
import { servirDist } from "./servidor.mjs";

const AQUI = path.dirname(fileURLToPath(import.meta.url));

export const antiguas = Object.fromEntries(
  JSON.parse(await readFile(path.join(AQUI, "hojas-antiguas.json"), "utf8")).map((h) => [h.name, h])
);

/** Clave de BitLocker inventada: ocho grupos múltiplos de 11. */
export const BITLOCKER = "135795-246807-357819-468831-579843-690855-012342-123453";

export const png = (texto) => QRCode.toBuffer(texto, { type: "png", scale: 6, margin: 4, errorCorrectionLevel: "M" });
export const foto = async (texto, name = "foto.png") => ({ name, mimeType: "image/png", buffer: await png(texto) });

export function comprobar(ok, que) {
  if (!ok) throw new Error("No se cumple: " + que);
}

/** Lanza cada caso en un contexto limpio, varios a la vez, y sale con error si falla alguno. */
export async function lanzar(casos, { variantes, opciones = {}, aLaVez = 4 } = {}) {
  const servidor = await servirDist();
  const [ancho, alto] = (process.env.PANTALLA ?? "1280x900").split("x").map(Number);
  const archivo = (f) => pathToFileURL(path.join(AQUI, "..", "dist-standalone", f)).href;
  const urls = {
    web: servidor.url,
    "web ligera": servidor.url + "ligera.html",
    archivo: archivo("index.html"),
    "archivo ligera": archivo("ligera.html"),
  };
  const browser = await chromium.launch(opciones);
  const filtro = process.argv[2];
  const cola = (variantes ?? Object.keys(urls)).flatMap((v) => Object.entries(casos).map(([n, f]) => [v, n, f]));
  const pendientes = cola.filter(([v, n]) => !filtro || `${v}: ${n}`.includes(filtro));
  const total = pendientes.length;
  if (!total) throw new Error(`Ningún caso contiene «${filtro}»`);
  let mal = 0;
  const trabajar = async () => {
    for (let t; (t = pendientes.shift()); ) {
      const [variante, nombre, caso] = t;
      const context = await browser.newContext({ viewport: { width: ancho, height: alto }, locale: "es-ES", serviceWorkers: "block", acceptDownloads: true });
      const page = await context.newPage();
      page.setDefaultTimeout(15000);
      const errores = [];
      page.on("pageerror", (e) => errores.push(e.message));
      page.on("console", (m) => m.type() === "error" && errores.push(m.text()));
      page.on("request", (r) => {
        if (/^https?:/.test(r.url()) && !r.url().startsWith(servidor.url)) errores.push("petición fuera: " + r.url());
      });
      try {
        await page.goto(urls[variante]);
        await page.waitForSelector("h1");
        await caso(page, { variante, context });
        comprobar(!errores.length, "sin errores en consola: " + errores.join(" | "));
        console.log(`✓ ${variante}: ${nombre}`);
      } catch (e) {
        mal++;
        console.log(`✗ ${variante}: ${nombre}\n    ${e.message.split("\n").slice(0, 6).join("\n    ")}${errores.length ? "\n    consola: " + errores.join(" | ") : ""}`);
        if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${variante} ${nombre}.png`.replace(/[^\w./ -]/g, "_"), fullPage: true });
      }
      await context.close();
    }
  };
  await Promise.all(Array.from({ length: aLaVez }, trabajar));
  await browser.close();
  await servidor.apagar();
  console.log(mal ? `\n${mal} de ${total} fallan` : `\n${total} de ${total} en verde`);
  process.exitCode = mal ? 1 : 0;
}

export const boton = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
export const titulo = (page, texto) => page.locator("h1", { hasText: texto }).waitFor();

export async function escribirPalabras(page, palabras) {
  const huecos = page.locator("#flow .slot input");
  for (let i = 0; i < 12; i++) await huecos.nth(i).fill(palabras[i]);
  await huecos.nth(11).blur();
}

export async function anadir(page, { tipo, secreto, nombre, usuario, archivo }) {
  await page.locator(`.types label:has([value="${tipo}"])`).click();
  if (archivo) {
    await page.locator("#flow input[type=file]").setInputFiles(archivo);
    // Al leerlo rellena el nombre; escribirlo a la vez mezclaría los dos.
    await page.waitForFunction(() => document.querySelector("#nm").value);
  } else await page.fill("#sec", secreto);
  if (nombre) await page.fill("#nm", nombre);
  if (usuario) await page.fill("#acc", usuario);
  await boton(page, "Añadir a la hoja").click();
  await page.locator(".items .item, .item").first().waitFor();
}

/** Recorre guardar 2 y 3 con palabras nuevas y devuelve las palabras. */
export async function palabrasNuevas(page) {
  await titulo(page, "Tus 12 palabras");
  await page.locator(".card li").nth(11).waitFor();
  const palabras = await page.locator(".card li span").allTextContents();
  await boton(page, "Ya las he apuntado").click();
  await titulo(page, "Comprueba tu tarjeta");
  for (const hueco of await page.locator(".ask .slot").all()) {
    await hueco.locator("input").fill(palabras[Number(await hueco.getAttribute("data-i"))]);
  }
  await boton(page, "Comprobar").click();
  await hojaLista(page);
  return palabras;
}

export const hojaLista = (page) => page.locator("h1", { hasText: "Tu hoja está lista" }).waitFor({ timeout: 40000 });

/** Lo que lleva el papel: nombre, código, líneas y una foto de cada QR. */
export async function leerPapel(page) {
  const caps = await page.evaluate(() =>
    [...document.querySelectorAll("#print-root .cap")].map((c) => ({
      nombre: c.querySelector("h3").textContent,
      lineas: [...c.querySelectorAll("ol li")].map((li) => li.lastChild.textContent),
      svg: [...c.querySelectorAll("svg")].map((s) => s.outerHTML),
      texto: c.textContent,
    }))
  );
  const otra = await page.context().newPage();
  await otra.setViewportSize({ width: 700, height: 700 });
  for (const c of caps) {
    c.fotos = [];
    for (const [i, s] of c.svg.entries()) {
      await otra.setContent(`<style>body{margin:30px;background:#fff}svg{width:640px;height:640px}</style>${s}`);
      c.fotos.push({ name: `${i}.png`, mimeType: "image/png", buffer: await otra.screenshot() });
    }
  }
  await otra.close();
  return caps;
}

export async function leerFotos(page, fotos) {
  await page.locator("#actions input[type=file]").setInputFiles(fotos);
}

export async function abrirCon(page, palabras) {
  await titulo(page, "Hoja leída");
  await boton(page, "Escribir las 12 palabras").click();
  await titulo(page, "Ahora, las 12 palabras");
  await escribirPalabras(page, palabras);
  await boton(page, "Abrir").click();
}
