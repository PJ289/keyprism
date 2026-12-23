// Verifica que el Service Worker deja la app usable 100% offline tras la
// primera carga: navega online (para que se registre y precachee), espera
// a que el SW esté "activated", pasa el contexto a offline, recarga, y
// guarda y abre un secreto sin red, en la versión animada y en la ligera.
import { chromium } from "playwright";
import { abrirCon, anadir, boton, comprobar, leerFotos, leerPapel, palabrasNuevas } from "./pasos.mjs";
import { servirDist } from "./servidor.mjs";

const servidor = await servirDist();
const BASE_URL = servidor.url;
const SECRET = "secreto-offline-pwa";

const browser = await chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
page.on("pageerror", (err) => console.error("[pageerror]", err));

await page.goto(BASE_URL);
// Se espera dentro de `evaluate` porque `waitForFunction` no aguarda a los
// predicados async: la promesa ya le vale como «true» y no espera nada.
const lista = await page.evaluate(async () => {
  const limite = performance.now() + 15000;
  while (performance.now() < limite) {
    const pedidos = performance
      .getEntriesByType("resource")
      .map((e) => e.name)
      .filter((u) => u.startsWith(location.origin) && !/\/(registerSW|sw)\.js/.test(u));
    const guardados = await Promise.all(
      [location.origin + "/index.html", ...pedidos].map((u) => caches.match(u, { ignoreSearch: true }))
    );
    if (navigator.serviceWorker.controller?.state === "activated" && guardados.every(Boolean)) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
});
if (!lista) throw new Error("El Service Worker no ha llenado la caché en 15 s");
console.log("Service Worker activo y caché completa.");

// Nota de metodología: tanto `context.setOffline(true)` como
// `page.route().abort()` interceptan a nivel de Playwright/CDP ANTES de
// que la petición llegue al Service Worker, así que "matan" la navegación
// antes de que el SW tenga oportunidad de responder desde caché — no son
// representativos de un dispositivo realmente sin red. La prueba fiel es
// apagar el servidor real (de verdad, el proceso) y recargar contra ese
// mismo origen: si el SW sirve desde precache, la recarga funciona igual
// pese a que el servidor ya no existe.
await servidor.apagar();
const sigueVivo = await fetch(BASE_URL).then(() => true, () => false);
if (sigueVivo) throw new Error("El servidor sigue respondiendo: la prueba no sería sin conexión");

for (const pagina of ["", "ligera.html"]) {
  await page.goto(BASE_URL + pagina);
  await page.waitForSelector("h1");
  comprobar((await page.locator("html[data-lite]").count()) === (pagina ? 1 : 0), "cada dirección da su versión");
  comprobar(await page.evaluate(() => document.fonts.ready.then(() => document.fonts.check("16px Gabarito"))), "tipografías en caché");
  await boton(page, /^Guardar/).first().click();
  await anadir(page, { tipo: "password", secreto: SECRET, nombre: "Sin red" });
  await boton(page, "Continuar").click();
  const palabras = await palabrasNuevas(page);
  const [c] = await leerPapel(page);
  await page.click("#home");
  await boton(page, /^Abrir una hoja/).first().click();
  await leerFotos(page, c.fotos);
  await abrirCon(page, palabras);
  await page.locator("pre.raw", { hasText: SECRET }).waitFor();
  console.log(`✓ sin conexión: guardar y abrir en /${pagina}`);
}

await browser.close();
