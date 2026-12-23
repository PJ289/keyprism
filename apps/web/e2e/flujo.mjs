// Guardar, imprimir y abrir de punta a punta, en las dos webs y en los dos
// archivos sueltos. `node e2e/flujo.mjs "web: importar"` lanza solo ese caso.
import { readFile } from "node:fs/promises";
import {
  BITLOCKER, abrirCon, anadir, antiguas, boton, comprobar, escribirPalabras, foto, hojaLista, lanzar, leerFotos, leerPapel, palabrasNuevas, titulo,
} from "./pasos.mjs";

const secreto = (h) => Buffer.from(h.secretBase64, "base64").toString();
const visible = (page, texto) => page.getByText(texto).first().waitFor();
const teclear = async (page) => {
  // Con cámara en vivo es un enlace; sin ella, el segundo botón.
  await boton(page, "Teclear el código").click();
  await titulo(page, "Teclea el código");
};

async function hojaNueva(page, secretos) {
  await boton(page, /^Guardar/).first().click();
  for (const [i, s] of secretos.entries()) {
    if (i) await boton(page, "Añadir otro secreto").click();
    await anadir(page, s);
  }
  await boton(page, "Continuar").click();
  return palabrasNuevas(page);
}

const TIPOS = { png: "image/png", txt: "text/plain", pdf: "application/pdf", html: "text/html", zip: "application/zip" };

/** Los archivos de un ZIP sin comprimir, por su nombre. */
function abrirZip(b) {
  const dentro = {};
  for (let i = 0; b.readUInt32LE(i) === 0x04034b50; ) {
    const [largo, nombre, extra] = [b.readUInt32LE(i + 18), b.readUInt16LE(i + 26), b.readUInt16LE(i + 28)];
    const datos = i + 30 + nombre + extra;
    dentro[b.subarray(i + 30, i + 30 + nombre).toString().split("/").pop()] = b.subarray(datos, datos + largo);
    i = datos + largo;
  }
  return dentro;
}

/** Pulsa un botón de guardar y devuelve los archivos que se descargan, listos para volver a elegirlos. */
async function descargar(page, nombre, cuantos) {
  const llegadas = [];
  const apuntar = (d) => llegadas.push(d);
  page.on("download", apuntar);
  // Los botones de cada secreto están en un desplegable.
  await page.locator("details.each:not([open]) summary").click({ timeout: 300 }).catch(() => {});
  await (typeof nombre === "string" ? boton(page, nombre) : nombre).click();
  for (let i = 0; i < 150 && llegadas.length < cuantos; i++) await page.waitForTimeout(100);
  page.off("download", apuntar);
  comprobar(llegadas.length === cuantos, `se descargan ${cuantos} archivos y han llegado ${llegadas.length}`);
  return Promise.all(
    llegadas.map(async (d) => {
      const name = d.suggestedFilename();
      return { name, mimeType: TIPOS[name.split(".").pop()], buffer: await readFile(await d.path()) };
    })
  );
}

const elegirTxt = async (page, archivo) => {
  await boton(page, "Pegar el código").click();
  await titulo(page, "Pega el código");
  await page.locator("#flow input[type=file]").setInputFiles(archivo);
};

await lanzar({
  "guardar tres secretos y abrirlos": async (page) => {
    const palabras = await hojaNueva(page, [
      { tipo: "bitlocker", secreto: BITLOCKER, nombre: "Portátil del trabajo" },
      { tipo: "password", secreto: "  Ñandú#42 espacio al final ", nombre: "Gestor de contraseñas" },
      { tipo: "2fa", secreto: "aaaa-1111\nbbbb-2222\ncccc-3333", nombre: "Códigos del correo" },
    ]);
    const papel = await leerPapel(page);
    comprobar(papel.length === 3, "tres secretos en el papel");
    const impreso = await page.locator("#print-root").textContent();
    comprobar(!palabras.every((p) => impreso.includes(p)), "las palabras no se imprimen");
    comprobar(!impreso.includes("135795") && !impreso.includes("Ñandú"), "los secretos no se imprimen");

    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, papel[0].fotos);
    await abrirCon(page, palabras);
    await page.locator(".bl li").nth(7).waitFor();
    comprobar((await page.locator(".bl li span").allTextContents()).join("-") === BITLOCKER, "la clave de BitLocker vuelve igual");
    await visible(page, "Se oculta en");

    await boton(page, "Abrir otro secreto de esta hoja").click();
    await leerFotos(page, papel[1].fotos);
    await titulo(page, "Hoja leída");
    await boton(page, "Continuar").click();
    await boton(page, "Abrir").click();
    await page.locator("pre.raw").waitFor();
    comprobar((await page.locator("pre.raw").textContent()).includes("Ñandú#42 espacio al final"), "la contraseña vuelve igual");

    await boton(page, "Ocultar ahora").click();
    await titulo(page, "Secreto oculto");
    await boton(page, "Volver a escribir las palabras").click();
    comprobar((await page.locator(".slot input").first().inputValue()) === "", "las palabras se han borrado");
  },

  "comprobar la hoja recién hecha": async (page) => {
    const palabras = await hojaNueva(page, [{ tipo: "password", secreto: "abc-123", nombre: "Wifi" }]);
    const [c] = await leerPapel(page);
    await boton(page, "Comprobar ahora").click();
    await leerFotos(page, c.fotos);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    await escribirPalabras(page, palabras);
    await boton(page, "Comprobar").click();
    await titulo(page, "La hoja se abre bien");
    comprobar(!(await page.locator("body").textContent()).includes("abc-123"), "no se enseña el contenido");
    await boton(page, "Volver a mi hoja").click();
    comprobar(await page.locator("#c-open").isChecked(), "queda marcada como comprobada");
  },

  "teclear una hoja antigua": async (page) => {
    const h = antiguas.palabras;
    await boton(page, /^Abrir una hoja/).first().click();
    await teclear(page);
    const lineas = h.print.replace(/[^0-9A-Z]/g, "").match(/.{1,16}/g);
    await page.locator(".lines input").first().pressSequentially(lineas[0].toLowerCase());
    comprobar((await page.locator(".lines input").first().inputValue()) === lineas[0].match(/.{4}/g).join("-"), "guiones y mayúsculas solos");
    await page.locator(".lines input").nth(1).fill(lineas.slice(1).join("\n"));
    await visible(page, h.label);
    await abrirCon(page, h.combination.split(" "));
    await page.locator("pre.raw", { hasText: secreto(h) }).waitFor();
  },

  "palabras de otra hoja": async (page) => {
    const h = antiguas.palabras;
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(h.qr[0])]);
    // «abaco» doce veces no pasa la suma de control; esta combinación sí es válida.
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    const otras = "ábaco ".repeat(11).trim().split(" ").concat("abierto");
    await escribirPalabras(page, otras);
    await boton(page, "Abrir").click();
    await visible(page, "Estas palabras no abren esta hoja");
    await escribirPalabras(page, h.combination.split(" "));
    await boton(page, "Abrir").click();
    await page.locator("pre.raw", { hasText: secreto(h) }).waitFor();
  },

  "frase propia de una versión anterior": async (page) => {
    const h = antiguas.frase;
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(h.qr[0])]);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    await boton(page, "Mi hoja usa una frase propia").click();
    await page.fill("#phrase", h.combination.toLowerCase());
    await boton(page, "Abrir").click();
    await visible(page, "Esa frase no abre esta hoja");
    await page.fill("#phrase", `  ${h.combination} `);
    await boton(page, "Abrir").click();
    await page.locator("pre.raw", { hasText: secreto(h) }).waitFor();
  },

  "guardar en archivos y volver a abrirlos": async (page, { variante, context }) => {
    if (variante.startsWith("archivo")) await context.setOffline(true);
    // Todos los valores de byte y 4 KB justos, para que un cambio en cualquiera se note.
    const grande = Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 73 + (i >> 8)) & 255));
    const corta = Buffer.from([0, 255, 13, 10, 32, 7]);
    const palabras = await hojaNueva(page, [
      { tipo: "file", archivo: { name: "a.bin", mimeType: "application/octet-stream", buffer: corta }, nombre: "Passbolt corta" },
      { tipo: "file", archivo: { name: "b.bin", mimeType: "application/octet-stream", buffer: grande }, nombre: "Passbolt larga" },
    ]);
    const papel = await leerPapel(page);
    comprobar(papel[0].svg.length === 1 && papel[1].svg.length > 4, "una de un QR y otra de varios");
    const casos = [];
    for (const [c, bytes] of [[papel[0], corta], [papel[1], grande]]) {
      const n = c.svg.length;
      const txt = await descargar(page, `Guardar .txt de ${c.nombre}`, 1);
      const imagenes = await descargar(page, `Guardar ${n > 1 ? n + " QR" : "QR"} de ${c.nombre}`, n);
      const texto = txt[0].buffer.toString();
      comprobar(texto === c.lineas.join("\n") + "\n", "el .txt lleva solo las líneas del papel");
      comprobar(!palabras.every((p) => texto.toLowerCase().includes(p)), "sin las 12 palabras");
      const nombres = [...txt, ...imagenes].map((f) => f.name);
      comprobar(nombres.every((x) => /^keyprism-[0-9A-F]{6}-passbolt-(corta|larga)(-qr(-\d+-de-\d+)?)?\.(txt|png)$/.test(x)), "el nombre no dice qué es: " + nombres);
      comprobar(new Set(nombres).size === n + 1, "ningún nombre se repite");
      casos.push([txt, bytes, true], [imagenes.reverse(), bytes, false]);
    }
    for (const [archivos, bytes, esTxt] of casos) {
      await page.click("#home");
      await boton(page, /^Abrir una hoja/).first().click();
      if (esTxt) await elegirTxt(page, archivos);
      else {
        // Con la cámara del móvil como botón principal, las imágenes ya guardadas van por su enlace.
        const guardadas = page.locator("#flow label", { hasText: "Elegir imágenes guardadas" }).locator("input");
        if (await guardadas.count()) await guardadas.setInputFiles(archivos);
        else await leerFotos(page, archivos);
      }
      await abrirCon(page, palabras);
      const [d] = await Promise.all([page.waitForEvent("download"), boton(page, "Guardar como archivo").click()]);
      comprobar(bytes.equals(await readFile(await d.path())), `${archivos[0].name} vuelve igual, byte a byte`);
    }
  },

  "tarjeta en PDF, de guardarla a volver a cargarla": async (page, { variante, context }) => {
    if (variante.startsWith("archivo")) await context.setOffline(true);
    await page.evaluate(() => (window.print = () => (window.impreso = document.querySelector("#print-root").innerHTML)));
    await boton(page, /^Guardar/).first().click();
    await anadir(page, { tipo: "password", secreto: "abc-123", nombre: "Google", usuario: "ana@ejemplo.com" });
    await visible(page, "ana@ejemplo.com");
    await boton(page, "Continuar").click();
    await titulo(page, "Tus 12 palabras");
    const palabras = await page.locator(".card li span").allTextContents();
    await boton(page, "Prefiero la tarjeta en PDF").click();
    await hojaLista(page);
    const cierre = () => page.evaluate(() => !dispatchEvent(new Event("beforeunload", { cancelable: true })));
    const [papel] = await leerPapel(page);
    comprobar(papel.nombre === "Google · ana@ejemplo.com", "la hoja lleva el usuario: " + papel.nombre);
    comprobar(!palabras.every((p) => papel.texto.includes(p)), "las palabras no salen en la hoja");

    // Sin haber sacado la tarjeta no se borra nada.
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await visible(page, "Aún no tienes la tarjeta");
    await page.locator("#c-print").check();
    comprobar(await cierre(), "cerrar la pestaña avisa mientras falta la tarjeta");
    await boton(page, "Imprimir la tarjeta").click();
    const impreso = await page.evaluate(() => window.impreso);
    comprobar(palabras.every((p) => impreso.includes(p)), "la tarjeta impresa lleva las 12 palabras");
    comprobar(!(await page.locator("#c-card").isChecked()), "imprimir puede cancelarse");
    await page.evaluate(() => dispatchEvent(new Event("afterprint")));
    await boton(page, "Imprimir la hoja").click();
    comprobar(await page.evaluate(() => window.impreso.includes("Hoja Keyprism") && !window.impreso.includes("wcard")), "después se vuelve a imprimir la hoja");

    const [pdf] = await descargar(page, boton(page.locator("#flow"), "Guardar la tarjeta en PDF"), 1);
    comprobar(/^keyprism-tarjeta-[0-9A-F]{6}\.pdf$/.test(pdf.name) && pdf.buffer.subarray(0, 5).toString() === "%PDF-", pdf.name);
    comprobar(!(await page.locator("#c-card").isChecked()), "la descarga puede cancelarse: no marca su casilla");
    comprobar(await cierre(), "sin confirmarla, cerrar sigue avisando");
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await visible(page, "¿Tienes ya la tarjeta?");
    await page.locator("#c-card").check();
    comprobar(!(await cierre()), "con la tarjeta y la hoja, cerrar no avisa");

    await page.click("#home");
    comprobar(!(await page.evaluate((p) => p.every((x) => document.querySelector("#print-root").textContent.includes(x)), palabras)), "las palabras no se quedan en lo que se imprime");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, papel.fotos);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    const cargar = page.locator("#flow label", { hasText: "Cargar las palabras de un archivo" }).locator("input");
    await cargar.setInputFiles({ name: "nada.txt", mimeType: "text/plain", buffer: Buffer.from("lista de la compra") });
    await page.locator("#flow .msg.bad").waitFor();
    await cargar.setInputFiles(pdf);
    await boton(page, "Abrir").click();
    await page.locator("pre.raw", { hasText: "abc-123" }).waitFor();
    await titulo(page, "Google · ana@ejemplo.com");
  },

  "la tarjeta pendiente no se pierde al volver atrás ni desde la portada": async (page) => {
    await boton(page, /^Guardar/).first().click();
    await anadir(page, { tipo: "password", secreto: "abc-123", nombre: "Google" });
    await boton(page, "Continuar").click();
    await titulo(page, "Tus 12 palabras");
    await page.locator(".card li").nth(11).waitFor();
    const palabras = await page.locator(".card li span").allTextContents();
    await boton(page, "Prefiero la tarjeta en PDF").click();
    await hojaLista(page);

    // Dice que las ha apuntado, pero se va sin demostrarlo.
    await page.goBack();
    await titulo(page, "Tus 12 palabras");
    await boton(page, "Ya las he apuntado").click();
    await titulo(page, "Comprueba tu tarjeta");
    await page.click("#home");
    comprobar(await page.evaluate(() => !dispatchEvent(new Event("beforeunload", { cancelable: true }))), "cerrar sigue avisando");
    await boton(page, /^Borrar lo que estabas guardando/).click();
    await visible(page, "Aún no tienes la tarjeta");
    await boton(page, /^Seguir con tu hoja/).first().click();
    await hojaLista(page);
    comprobar(!(await page.locator("#c-card").isChecked()), "la casilla de la tarjeta sigue ahí");
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await visible(page, "Aún no tienes la tarjeta");

    await descargar(page, boton(page.locator("#actions"), "Guardar la tarjeta en PDF"), 1);
    comprobar(await page.evaluate(() => document.activeElement.id === "c-card"), "el botón desaparece y el foco pasa a la casilla");
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await visible(page, "¿Tienes ya la tarjeta?");

    // Al demostrar que las tiene, ya no hace falta que la saque Keyprism. Entre medias está la portada.
    await page.goBack();
    await boton(page, /^Borrar lo que estabas guardando/).waitFor();
    await page.goBack();
    await titulo(page, "Comprueba tu tarjeta");
    for (const hueco of await page.locator(".ask .slot").all()) {
      await hueco.locator("input").fill(palabras[Number(await hueco.getAttribute("data-i"))]);
    }
    await boton(page, "Comprobar").click();
    await hojaLista(page);
    comprobar(!(await page.locator("#c-card").count()), "sin casilla de tarjeta");
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await boton(page, /^Guardar/).first().waitFor();
  },

  "pedir también el PDF no olvida que las palabras están apuntadas": async (page) => {
    await hojaNueva(page, [{ tipo: "password", secreto: "abc-123", nombre: "Google" }]);
    await page.goBack();
    await titulo(page, "Comprueba tu tarjeta");
    await page.goBack();
    await titulo(page, "Tus 12 palabras");
    await boton(page, "Prefiero la tarjeta en PDF").click();
    await hojaLista(page);
    await page.locator("#c-card").check();
    await page.locator("#c-card").uncheck();
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await boton(page, /^Guardar/).first().waitFor();
  },

  "tocar los secretos con la hoja hecha no deja perder las palabras": async (page) => {
    const avisaAlCerrar = () => page.evaluate(() => !dispatchEvent(new Event("beforeunload", { cancelable: true })));
    await boton(page, /^Guardar/).first().click();
    await anadir(page, { tipo: "password", secreto: "abc-123", nombre: "Google" });
    await boton(page, "Continuar").click();
    await boton(page, "Prefiero la tarjeta en PDF").click();
    await hojaLista(page);
    const codigo = await page.locator("#flow .lead b").textContent();
    await page.locator("#c-print").check();

    await page.goBack();
    await titulo(page, "Tus 12 palabras");
    await page.goBack();
    await boton(page, "Editar Google").click();
    await boton(page, "Guardar cambios").click();
    comprobar(await avisaAlCerrar(), "cerrar avisa tras editar");
    await page.click("#home");
    await boton(page, /^Borrar lo que estabas guardando/).click();
    await visible(page, "Aún no tienes la tarjeta");

    await boton(page, /^Seguir con tu hoja/).first().click();
    await boton(page, "Quitar Google").click();
    comprobar(await avisaAlCerrar(), "cerrar avisa sin ningún secreto");
    await page.click("#home");
    await boton(page, "Borrar las palabras de la hoja que hiciste").click();
    await visible(page, "Aún no tienes la tarjeta");

    // La tarjeta sale para la hoja que ya está hecha, aunque no quede nada en la lista.
    const [tarjeta] = await descargar(page, boton(page, "Guardarla en PDF"), 1);
    comprobar(tarjeta.name === `keyprism-tarjeta-${codigo}.pdf`, "es la de esa hoja: " + tarjeta.name);
    await visible(page, "¿Tienes ya la tarjeta?");
    comprobar(await page.evaluate(() => document.activeElement.textContent === "Guardarla otra vez en PDF"), "el foco sigue en el aviso");
    await boton(page, "La tengo, borrar todo").click();
    await boton(page, "Borrar las palabras de la hoja que hiciste").waitFor({ state: "detached" });
    comprobar(!(await avisaAlCerrar()), "ya no hay nada que perder");
  },

  "cambiar las palabras con la hoja hecha pregunta si la tarjeta está pendiente": async (page) => {
    await boton(page, /^Guardar/).first().click();
    await anadir(page, { tipo: "password", secreto: "abc-123", nombre: "Google" });
    await boton(page, "Continuar").click();
    await page.locator(".card li").nth(11).waitFor();
    const palabras = await page.locator(".card li span").allTextContents();
    const vistas = async () => (await page.locator(".card li span").allTextContents()).join(" ");
    await boton(page, "Prefiero la tarjeta en PDF").click();
    await hojaLista(page);

    // Marcar la casilla retira el aviso; desmarcarla lo deja como estaba.
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await visible(page, "Aún no tienes la tarjeta");
    await page.locator("#c-card").check();
    comprobar(!(await page.locator("#flow .msg.bad").count()), "el aviso se va al marcar la casilla");
    await page.locator("#c-card").uncheck();

    await page.goBack();
    await titulo(page, "Tus 12 palabras");
    await boton(page, "Cambiar por otras").click();
    await visible(page, "Aún no tienes la tarjeta");
    comprobar((await vistas()) === palabras.join(" "), "las palabras siguen ahí");
    await boton(page, "Ya tengo mis 12 palabras").click();
    await titulo(page, "Tus 12 palabras");
    await boton(page, "Cambiarlas igualmente").click();
    await titulo(page, "Escribe tus 12 palabras");

    const vieja = page.getByText("La hoja que hiciste antes no se abre con estas palabras");
    comprobar(!(await vieja.count()), "sin palabras no hay nada que advertir");
    await escribirPalabras(page, palabras);
    await visible(page, "Las 12 palabras cuadran");
    comprobar(!(await vieja.count()), "con las mismas palabras la hoja anterior vale");
    await escribirPalabras(page, antiguas.palabras.combination.split(" "));
    await vieja.waitFor();
    await boton(page, "Crear la hoja").click();
    await hojaLista(page);
    await boton(page, "Terminar y borrar de este dispositivo").click();
    await boton(page, /^Guardar/).first().waitFor();
  },

  "nombres largos, con punto medio y en otros alfabetos": async (page) => {
    const usuario = "nombre.muy.largo.de.una.persona.con.varios.apellidos@departamento.empresa.ejemplo.com";
    await hojaNueva(page, [
      { tipo: "password", secreto: "uno-111", nombre: "Banco · Ahorro", usuario },
      { tipo: "password", secreto: "dos-222", nombre: "Почта 🔑", usuario: "анна" },
    ]);
    const renglones = await page.evaluate(() => {
      const r = document.createRange();
      r.selectNodeContents(document.querySelector(".wcard p"));
      return new Set([...r.getClientRects()].map((c) => Math.round(c.top))).size;
    });
    comprobar(renglones === 2, "los nombres ocupan dos líneas en la tarjeta: " + renglones);
    const fila = page.locator(".files .item").first();
    comprobar((await fila.locator("b").textContent()) === "Banco - Ahorro", "el nombre no se parte: " + (await fila.locator("b").textContent()));
    comprobar((await fila.locator("small").first().textContent()) === usuario, "el usuario no se recorta: " + (await fila.locator("small").first().textContent()));

    // El botón se desactiva mientras prepara el ZIP; con teclado hay que seguir donde se estaba.
    const zip = boton(page, "Guardar todo en un ZIP");
    await zip.focus();
    const [z] = await descargar(page, zip, 1);
    comprobar(await zip.evaluate((b) => b === document.activeElement), "el foco vuelve al botón");
    const dentro = abrirZip(z.buffer);
    const nombres = Object.keys(dentro);
    comprobar(nombres.some((n) => n.endsWith("-почта-анна.txt")), "el identificador vale en cirílico: " + nombres);
    const hoja = dentro[nombres.find((n) => n.endsWith(".pdf"))].toString("latin1");
    comprobar(hoja.includes("/BM /Multiply"), "una línea dibujada no tapa la de encima");
    comprobar(/\/Subtype \/Image/.test(hoja) && !hoja.includes("(?"), "lo que la fuente no tiene va dibujado");
  },

  "guardar todo en un ZIP o suelto, con identificador e índice": async (page, { context }) => {
    const palabras = await hojaNueva(page, [
      { tipo: "password", secreto: "uno-111", nombre: "Google", usuario: "ana@ejemplo.com" },
      { tipo: "password", secreto: "dos-222", nombre: "Google", usuario: "<b>trabajo</b>@ejemplo.com" },
    ]);
    const codigos = (await page.locator(".files .item small", { hasText: /^Código/ }).allTextContents()).map((t) => t.slice(-6));
    await page.locator("details.each summary").click();
    const campo = page.locator(".tag input").first();
    comprobar((await campo.inputValue()) === "google-ana", "el identificador sale del nombre y el usuario: " + (await campo.inputValue()));
    await campo.fill("Google Personal / ñ");
    await campo.blur();
    const mio = await campo.inputValue();
    comprobar(/^google-personal-[a-zñ]$/.test(mio), "se queda en letras que valen para un archivo: " + mio);

    const [z] = await descargar(page, "Guardar todo en un ZIP", 1);
    const dentro = abrirZip(z.buffer);
    const sueltos = await descargar(page, "Guardar los archivos sueltos", Object.keys(dentro).length);
    comprobar(sueltos.every((f) => dentro[f.name]?.equals(f.buffer)), "sueltos y en ZIP son los mismos: " + Object.keys(dentro) + " / " + sueltos.map((f) => f.name));
    const nombres = Object.keys(dentro).sort();
    comprobar(nombres.length === 6 && dentro[`keyprism-${codigos[0]}-${mio}.txt`] && dentro[`keyprism-${codigos[0]}-${mio}-qr.png`], "nombres: " + nombres);
    const todo = Buffer.concat(Object.values(dentro)).toString("latin1") + Buffer.concat(Object.values(dentro)).toString();
    comprobar(!palabras.every((p) => todo.includes(p)) && !todo.includes("uno-111"), "ni las palabras ni el secreto van dentro");

    // El índice se lee como página, sin ejecutar lo que lleven los nombres, y se puede ampliar.
    const indice = nombres.find((x) => x.endsWith(".html"));
    const otra = await context.newPage();
    await otra.setContent(dentro[indice].toString());
    const texto = await otra.locator("body").innerText();
    comprobar(["ana@ejemplo.com", "<b>trabajo</b>@ejemplo.com", ...codigos].every((x) => texto.includes(x)), "el índice lleva nombre, usuario y código: " + texto);
    const viejo = dentro[indice].toString().replaceAll(codigos[0], "1234E5");
    const elegir = page.locator("label", { hasText: "Añadir a uno que ya tengo" }).locator("input");
    const [d] = await Promise.all([page.waitForEvent("download"), elegir.setInputFiles({ name: "viejo.html", mimeType: "text/html", buffer: Buffer.from(viejo) })]);
    await otra.setContent((await readFile(await d.path())).toString());
    comprobar((await otra.locator("tbody tr").count()) === 3, "el índice suma lo nuevo sin repetir lo que ya estaba");
    await elegir.setInputFiles({ name: "otra.html", mimeType: "text/html", buffer: Buffer.from("<p>hola</p>") });
    await visible(page, "no es un índice de Keyprism");
    await otra.close();

    // Del ZIP se vuelve a abrir, y también pegando las líneas numeradas del papel.
    const txt = dentro[`keyprism-${codigos[0]}-${mio}.txt`];
    const lineas = txt.toString().trim().split("\n").map((l, i) => `${i + 1} ${l}`);
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await boton(page, "Pegar el código").click();
    await page.fill("#code", [...lineas.filter((_, i) => i % 3 === 0), ...lineas.filter((_, i) => i % 3)].join("\n\n"));
    await boton(page, "Leer el código").click();
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    // Pegar la tarjeta entera en cualquier hueco la reparte.
    await page.locator("#flow .slot input").nth(4).evaluate((n, t) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text", t);
      n.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    }, palabras.map((p, i) => `${i + 1}. ${p}`).join("\n"));
    await boton(page, "Abrir").click();
    await page.locator("pre.raw", { hasText: "uno-111" }).waitFor();
  },

  "elegir una imagen guardada sin pasar por la cámara": async (page, { variante }) => {
    await boton(page, /^Abrir una hoja/).first().click();
    const campos = await page.locator("input[type=file]").evaluateAll((n) => n.map((i) => [i.getAttribute("capture"), i.accept]));
    comprobar(campos.some(([capture]) => capture === null), "hay un campo sin capture: " + JSON.stringify(campos));
    if (!variante.startsWith("archivo")) return;
    const estrecha = page.viewportSize().width < 960;
    comprobar(campos.some(([capture]) => capture === "environment") === estrecha, "la cámara directa solo en pantallas estrechas");
    // Con otro tipo además de imágenes, Android ofrece el gestor de archivos, donde sí sale el USB.
    comprobar(campos.some(([capture, accept]) => capture === null && /,(?!image)/.test(accept)), "se puede llegar a los archivos de un USB");
  },

  "dos secretos en un mismo .txt no se confunden": async (page) => {
    const [a, b] = [antiguas.palabras.print, antiguas.larga.print];
    await boton(page, /^Abrir una hoja/).first().click();
    await elegirTxt(page, { name: "dos.txt", mimeType: "text/plain", buffer: Buffer.from(`${a}\n\n${b}\n`) });
    await visible(page, "no es un código completo");
    await page.locator("#flow input[type=file]").setInputFiles({ name: "uno.txt", mimeType: "text/plain", buffer: Buffer.from(b.replace(/\n/g, "\r\n") + "\r\n") });
    await titulo(page, "Hoja leída");
    await visible(page, antiguas.larga.label);
  },

  "varios QR, uno repetido y uno ajeno": async (page) => {
    const h = antiguas.larga;
    comprobar(h.qr.length === 4, "la hoja de referencia tiene 4 QR");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(h.qr[2])]);
    await visible(page, "Leídos 1 de 4");
    await leerFotos(page, [await foto(h.qr[2])]);
    await visible(page, "Ese ya lo tenías");
    await leerFotos(page, [await foto(antiguas.palabras.qr[0])]);
    await visible(page, "Ese QR es de otro secreto");
    await visible(page, "Leídos 1 de 4");
    await leerFotos(page, await Promise.all([h.qr[0], h.qr[1]].map((q) => foto(q))));
    await visible(page, "Falta el QR 4");
    await leerFotos(page, [await foto(h.qr[3])]);
    await abrirCon(page, h.combination.split(" "));
    await page.locator("pre.raw", { hasText: "linea 59 de un secreto largo" }).waitFor();
  },

  "un QR que no es de Keyprism": async (page) => {
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto("https://example.com/menu")]);
    await visible(page, "no es de Keyprism");
  },

  "pegar el código": async (page) => {
    const h = antiguas.larga;
    await boton(page, /^Abrir una hoja/).first().click();
    await boton(page, "Pegar el código").click();
    await page.fill("#code", "hola");
    await boton(page, "Leer el código").click();
    await visible(page, "no es un código completo");
    await page.fill("#code", h.qr.join("\n"));
    await boton(page, "Leer el código").click();
    await titulo(page, "Hoja leída");
    await visible(page, h.label);
  },

  "importar de otra hoja": async (page) => {
    const h = antiguas.palabras;
    await boton(page, /^Guardar/).first().click();
    await page.locator('.types label:has([value="password"])').click();
    await page.fill("#sec", "a medio escribir");
    await boton(page, "Traer un secreto de otra hoja").click();
    await leerFotos(page, [await foto(h.qr[0])]);
    await titulo(page, "¿Qué más guardas?");
    comprobar((await page.inputValue("#sec")) === "a medio escribir", "el borrador sigue");
    await boton(page, "Traer un secreto de otra hoja").click();
    await leerFotos(page, [await foto(h.qr[0])]);
    await visible(page, "ya está en tu hoja");
    // En pantallas estrechas la salida es la flecha de la cabecera.
    await boton(page, /^(Volver sin traer nada|Atrás)$/).click();
    await page.fill("#nm", "Nuevo");
    await boton(page, "Añadir a la hoja").click();
    await titulo(page, "2 secretos en la hoja");
    await boton(page, "Continuar").click();
    const palabras = await palabrasNuevas(page);
    const papel = await leerPapel(page);
    const traido = papel.find((c) => c.nombre === h.label);
    comprobar(traido.texto.includes("se abre con las palabras de su hoja original"), "el papel avisa del origen");
    comprobar(traido.lineas.join("").replace(/-/g, "") === h.print.replace(/[^0-9A-Z]/g, ""), "se copia tal cual");
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, papel.find((c) => c.nombre === "Nuevo").fotos);
    await abrirCon(page, palabras);
    await page.locator("pre.raw", { hasText: "a medio escribir" }).waitFor();
  },

  "solo traídos, sin palabras nuevas": async (page) => {
    await boton(page, /^Guardar/).first().click();
    await boton(page, "Traer un secreto de otra hoja").click();
    await leerFotos(page, [await foto(antiguas.palabras.qr[0])]);
    await titulo(page, "Un secreto en la hoja");
    await boton(page, "Crear la hoja").click();
    await hojaLista(page);
  },

  "archivo binario de 3 KB": async (page) => {
    const buffer = Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 73 + (i >> 3)) & 255));
    const palabras = await hojaNueva(page, [{ tipo: "file", archivo: { name: "clave.kdbx", mimeType: "application/octet-stream", buffer } }]);
    const [c] = await leerPapel(page);
    comprobar(c.svg.length > 1, "ocupa varios QR");
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, c.fotos);
    await abrirCon(page, palabras);
    await visible(page, "no se puede enseñar como texto");
    const [descarga] = await Promise.all([page.waitForEvent("download"), boton(page, "Guardar como archivo").click()]);
    comprobar(descarga.suggestedFilename() === "clave.kdbx", "conserva el nombre: " + descarga.suggestedFilename());
    const trozos = [];
    for await (const t of await descarga.createReadStream()) trozos.push(t);
    comprobar(Buffer.concat(trozos).equals(buffer), "los bytes vuelven iguales");
  },

  "el secreto se oculta solo": async (page) => {
    const h = antiguas.palabras;
    await page.clock.install();
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(h.qr[0])]);
    await page.clock.runFor(1000);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    await page.clock.runFor(1000);
    await escribirPalabras(page, h.combination.split(" "));
    await page.clock.runFor(1000);
    await boton(page, "Abrir").click();
    for (let i = 0; i < 40 && !(await page.locator("pre.raw").count()); i++) await page.clock.runFor(200);
    await page.clock.runFor(80_000);
    comprobar(await page.locator("pre.raw").count(), "a los 80 s sigue visible");
    await page.clock.runFor(12_000);
    await titulo(page, "Secreto oculto");
    comprobar(!(await page.locator("body").textContent()).includes(secreto(h)), "no queda en la página");
  },

  "una clave pegada conserva el salto final": async (page) => {
    const clave = "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU\n-----END OPENSSH PRIVATE KEY-----\n";
    const palabras = await hojaNueva(page, [{ tipo: "file", secreto: clave, nombre: "id_ed25519" }]);
    const [c] = await leerPapel(page);
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, c.fotos);
    await abrirCon(page, palabras);
    await page.locator("pre.raw").waitFor();
    comprobar((await page.locator("pre.raw").textContent()) === clave, "vuelve con el salto de línea final");
  },

  "deshacer dos borrados": async (page) => {
    await boton(page, /^Guardar/).first().click();
    for (const [i, nombre] of ["Uno", "Dos", "Tres"].entries()) {
      if (i) await boton(page, "Añadir otro secreto").click();
      await anadir(page, { tipo: "password", secreto: "clave " + nombre, nombre });
    }
    await boton(page, "Quitar Uno").click();
    await boton(page, "Quitar Dos").click();
    await titulo(page, "Un secreto en la hoja");
    await boton(page, "Deshacer").click();
    await visible(page, "Has quitado «Uno»");
    await boton(page, "Deshacer").click();
    const nombres = await page.locator(".items b").allTextContents();
    comprobar(nombres.join() === "Uno,Dos,Tres", "vuelven los dos y en su orden: " + nombres);
    comprobar(!(await boton(page, "Deshacer").count()), "no queda nada que deshacer");
  },

  "las casillas no se marcan solas": async (page) => {
    const h = antiguas.palabras;
    await page.evaluate(() => (window.print = () => {}));
    await boton(page, /^Guardar/).first().click();
    await boton(page, "Traer un secreto de otra hoja").click();
    await leerFotos(page, [await foto(h.qr[0])]);
    await boton(page, "Añadir otro secreto").click();
    await anadir(page, { tipo: "password", secreto: "abc-123", nombre: "Wifi" });
    await boton(page, "Continuar").click();
    await palabrasNuevas(page);
    await boton(page, "Imprimir la hoja").click();
    comprobar(!(await page.locator("#c-print").isChecked()), "imprimir puede cancelarse");
    await boton(page, "Comprobar ahora").click();
    await leerFotos(page, [await foto(h.qr[0])]);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    await escribirPalabras(page, h.combination.split(" "));
    await boton(page, "Comprobar").click();
    await titulo(page, "La hoja se abre bien");
    await boton(page, "Volver a mi hoja").click();
    comprobar(!(await page.locator("#c-open").isChecked()), "el traído no prueba las palabras nuevas");
  },

  "se tapa y se borra al salir": async (page) => {
    const h = antiguas.palabras;
    const tapado = (s) => page.locator(s).evaluate((n) => getComputedStyle(n).filter);
    const alternar = (si) => page.evaluate((v) => document.body.classList.toggle("away", v), si);
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(h.qr[0])]);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    await escribirPalabras(page, h.combination.split(" "));
    await alternar(true);
    comprobar((await tapado(".slots")) === "blur(16px)", "palabras tapadas en segundo plano");
    await alternar(false);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
    const huecos = await page.locator(".slot input").evaluateAll((n) => n.map((i) => i.value).join(""));
    comprobar(huecos === "", "las palabras no sobreviven en la caché del navegador");
    await escribirPalabras(page, h.combination.split(" "));
    await boton(page, "Abrir").click();
    await page.locator("pre.raw").waitFor();
    await page.waitForTimeout(1400); // que acabe la entrada, que también usa filter
    await alternar(true);
    comprobar((await tapado(".secret")) === "blur(16px)", "secreto tapado en segundo plano");
  },

  "el foco no se pierde al fallar": async (page) => {
    const foco = () => page.evaluate(() => document.activeElement.closest(".slot")?.dataset.i ?? document.activeElement.tagName);
    await boton(page, /^Guardar/).first().click();
    await anadir(page, { tipo: "password", secreto: "abc-123", nombre: "Wifi" });
    await boton(page, "Continuar").click();
    await page.locator(".card li").nth(11).waitFor();
    const palabras = await page.locator(".card li span").allTextContents();
    await boton(page, "Ya las he apuntado").click();
    const pos = await page.locator(".ask .slot").evaluateAll((n) => n.map((s) => Number(s.dataset.i)));
    // La segunda, mal. Las otras dos, bien.
    for (const [k, p] of pos.entries()) {
      const mala = palabras[p] === "abeja" ? "zumo" : "abeja";
      await page.locator(".ask input").nth(k).pressSequentially(k === 1 ? mala : palabras[p]);
      await page.keyboard.press("Enter");
    }
    await visible(page, `La palabra ${pos[1] + 1} no coincide`);
    comprobar((await foco()) === String(pos[1]), "foco en la palabra que falla: " + (await foco()));
    comprobar(await page.locator(".ask .slot").nth(1).evaluate((n) => n.classList.contains("bad")), "marcada como errónea");

    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(antiguas.palabras.qr[0])]);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    await page.locator(".slot input").first().fill("ábaco ".repeat(12).trim());
    await visible(page, "Las 12 no cuadran entre sí");
    comprobar((await foco()) === "11", "foco en el último hueco: " + (await foco()));

    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await teclear(page);
    await page.locator(".lines input").first().fill("AAAA-BBBB-CCCC-DDDD\nAAAA-BBBB-CCCC-DDUD\nAAAA-BBBB-CCCC-DDDD");
    await boton(page, "Leer el código").click();
    await visible(page, "Falta corregir la línea 2.");
    const linea = await page.evaluate(() => [document.activeElement.ariaLabel, document.getElementById(document.activeElement.getAttribute("aria-describedby")).textContent]);
    comprobar(linea[0] === "Línea 2" && linea[1].includes("«U»"), "foco y motivo en la línea errónea: " + linea);
  },

  "teclear de más no estropea lo ya escrito": async (page) => {
    await boton(page, /^Abrir una hoja/).first().click();
    await teclear(page);
    const linea = (i) => page.locator(".lines input").nth(i);
    await linea(0).fill("AAAA-BBBB-CCCC-DDDD\nEEEE-FFFF-GGGG-HHHH\nJJJJ-KKKK-MMMM-NNNN");
    await linea(0).focus();
    await page.keyboard.press("End");
    await page.keyboard.type("7");
    comprobar((await linea(1).inputValue()) === "EEEE-FFFF-GGGG-HHHH", "la línea 2 sigue igual: " + (await linea(1).inputValue()));
    await visible(page, "Sobra 1 carácter.");
    await page.keyboard.press("Backspace");
    comprobar((await linea(0).inputValue()) === "AAAA-BBBB-CCCC-DDDD" && (await page.evaluate(() => document.activeElement.ariaLabel)) === "Línea 1", "al quitarlo se queda en su línea");
    await linea(1).fill("EEEE-FFFF-GGGG-HHHH-22");
    await visible(page, "Sobran 2 caracteres.");
    comprobar((await linea(2).inputValue()) === "JJJJ-KKKK-MMMM-NNNN", "la línea 3 sigue igual");
    await linea(1).fill("2222-2222-2222-2222\n3333-3333-3333-3333");
    comprobar((await linea(1).inputValue()).startsWith("2222") && (await linea(2).inputValue()).startsWith("3333"), "varias líneas pegadas sí se reparten");
    await linea(0).fill("ZBCDEFGHJKMNPQRSS");
    await visible(page, "Sobra 1 carácter.");
    comprobar((await linea(1).inputValue()) === "2222-2222-2222-2222", "pegar una línea con uno de más no pisa la siguiente");

    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(antiguas.palabras.qr[0])]);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    const hueco = (i) => page.locator(".slot input").nth(i);
    await hueco(0).focus();
    await page.keyboard.type("toci");
    await page.keyboard.press("Tab");
    comprobar((await hueco(0).inputValue()) === "tocino", "Tab completa la palabra: " + (await hueco(0).inputValue()));
    await hueco(0).fill("ábaco ".repeat(11) + "sol");
    await page.waitForTimeout(150);
    comprobar(await page.getByText("Las 12 no cuadran entre sí").isVisible(), "el aviso aguanta con una última palabra corta");
  },

  "la palabra que falla sigue marcada": async (page) => {
    await boton(page, /^Guardar/).first().click();
    await anadir(page, { tipo: "password", secreto: "clave", nombre: "Correo" });
    await boton(page, "Continuar").click();
    await titulo(page, "Tus 12 palabras");
    await page.locator(".card li").nth(11).waitFor();
    const palabras = await page.locator(".card li span").allTextContents();
    await boton(page, "Ya las he apuntado").click();
    const huecos = page.locator(".ask .slot");
    for (const h of await huecos.all()) await h.locator("input").fill(palabras[Number(await h.getAttribute("data-i"))]);
    await huecos.first().locator("input").fill("zorro");
    await boton(page, "Comprobar").click();
    await visible(page, "no coincide");
    await page.keyboard.press("Tab");
    comprobar(
      await huecos.first().evaluate((n) => n.classList.contains("bad") && !n.classList.contains("ok") && n.querySelector("input").getAttribute("aria-invalid") === "true"),
      "sigue en rojo al pasar de largo"
    );
    await huecos.first().locator("input").fill(palabras.join(" "));
    await hojaLista(page);
  },

  "el primer clic cuenta aunque salga un aviso": async (page) => {
    // Pulsación de una persona: el aviso no puede mover el botón antes de soltarlo.
    const pulsar = async (b) => {
      await page.waitForTimeout(600); // la entrada de la pantalla recorta los botones un instante
      await b.scrollIntoViewIfNeeded();
      const r = await b.boundingBox();
      await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
      await page.mouse.down();
      await page.waitForTimeout(120);
      await page.mouse.up();
    };
    await boton(page, /^Abrir una hoja/).first().click();
    await teclear(page);
    await page.locator(".lines input").first().fill("AAAA-BBBB-CCCC-DDDD\nEEEE-FFFF-GGGG-HHHH");
    await page.locator(".lines input").first().focus();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await pulsar(boton(page, "Leer el código"));
    await visible(page, "Falta corregir la línea 1.");
    await page.locator(".lines input").first().fill("AAAA-BBBB-CCCC-DDD");
    await page.locator(".lines input").first().focus();
    await pulsar(boton(page, /^Pegar el código/));
    await page.locator("h1", { hasText: "Pega el código" }).waitFor();

    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, [await foto(antiguas.palabras.qr[0])]);
    await titulo(page, "Hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    const hueco = page.locator(".slot input").first();
    await hueco.focus();
    await page.keyboard.type("xyzq");
    await pulsar(boton(page, "Borrar todo"));
    comprobar((await page.locator(".slot input").first().inputValue()) === "", "«Borrar todo» borra al primer clic");
    await page.locator(".slot input").first().focus();
    await page.keyboard.type("xyzq");
    await page.keyboard.press("Tab");
    await visible(page, "La palabra 1 no está en la lista.");
  },

  "pegar otra vez la hoja arregla lo tecleado": async (page) => {
    const hoja = antiguas.palabras.print.replace(/[^0-9A-Z]/g, "").match(/.{1,16}/g);
    const ultima = hoja.length - 1;
    const con = (n, texto) => hoja.map((l, i) => (i === n ? texto : l));
    const cambiada = (l) => l.slice(0, -1) + (l.endsWith("7") ? "8" : "7");
    const linea = (i) => page.locator(".lines input").nth(i);
    // Pegado de verdad: el campo quita los saltos y solo el portapapeles dice dónde estaban.
    const pegar = async (i, lineas) => {
      await linea(i).focus();
      await page.keyboard.press("ControlOrMeta+A");
      await page.evaluate((t) => {
        const datos = new DataTransfer();
        datos.setData("text/plain", t);
        document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: datos, bubbles: true }));
        document.execCommand("insertText", false, t.replace(/\n/g, ""));
      }, lineas.join("\n"));
    };
    const otraVez = async (primero, i, despues, que) => {
      await page.click("#home");
      await boton(page, /^Abrir una hoja/).first().click();
      await teclear(page);
      await pegar(0, primero);
      comprobar(await page.locator("h1", { hasText: "Teclea el código" }).isVisible(), que + ": el primer intento no se lee");
      await pegar(i, despues);
      await titulo(page, "Hoja leída");
    };
    const mala = con(ultima, cambiada(hoja[ultima]));
    await otraVez(mala, ultima - 1, hoja.slice(-2), "las dos últimas líneas");
    await otraVez([...hoja.slice(0, 5), hoja[4], ...hoja.slice(5)], 0, hoja, "la hoja sobre un intento más largo");
    await otraVez([...mala, ...hoja], 3, hoja, "la hoja en una línea del medio");
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await teclear(page);
    await pegar(0, [...hoja.slice(0, 5), hoja[4], ...hoja.slice(5)]);
    await pegar(0, mala);
    comprobar((await page.locator(".lines input").count()) === hoja.length, "no quedan líneas del intento anterior");
  },

  "un nombre de archivo largo conserva la extensión": async (page) => {
    const buffer = Buffer.from([0, 1, 2, 250, 251]);
    const palabras = await hojaNueva(page, [
      { tipo: "file", archivo: { name: "copia_de_seguridad_de_la_base_de_contrasenas_del_despacho_2026.kdbx", mimeType: "application/octet-stream", buffer } },
    ]);
    const [c] = await leerPapel(page);
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, c.fotos);
    await abrirCon(page, palabras);
    const [d] = await Promise.all([page.waitForEvent("download"), boton(page, "Guardar como archivo").click()]);
    comprobar(/^copia_de_seguridad.*\.kdbx$/.test(d.suggestedFilename()), "se descarga con su extensión: " + d.suggestedFilename());

    await page.reload();
    await boton(page, /^Guardar/).first().click();
    await page.locator('.types label:has([value="file"])').click();
    await page.locator("#flow input[type=file]").setInputFiles({ name: "llaves.kdbx", mimeType: "application/octet-stream", buffer });
    await page.waitForFunction(() => document.querySelector("#nm").value === "llaves.kdbx");
    await visible(page, "sin añadir");
    const aviso = page.locator("#nmhint", { hasText: "Sin «.kdbx» al final" });
    comprobar(!(await aviso.count()), "con la extensión puesta no avisa");
    await page.fill("#nm", "Llaves");
    await aviso.waitFor();
  },

  "un archivo corto se puede descargar": async (page) => {
    const bytes = Buffer.from("yAnz5TF+lXXJte14tji3zlMNq+hd2rYUIgJBgB3fBmk=\n");
    await boton(page, /^Guardar/).first().click();
    await anadir(page, { tipo: "file", archivo: { name: "clave.key", mimeType: "application/octet-stream", buffer: bytes }, nombre: "Clave" });
    await boton(page, "Continuar").click();
    const palabras = await palabrasNuevas(page);
    const [c] = await leerPapel(page);
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, c.fotos);
    await abrirCon(page, palabras);
    const [d] = await Promise.all([page.waitForEvent("download"), boton(page, "Guardar como archivo").click()]);
    comprobar(bytes.equals(await readFile(await d.path())), "el archivo vuelve igual, byte a byte");
  },

  "las palabras se leen enteras a cualquier tamaño": async (page) => {
    // Las más anchas de la lista: se ponen a mano porque las de verdad salen al azar.
    const ANCHAS = ["producto", "mensaje", "muestra", "máquina", "momento", "memoria", "moneda", "montaña", "sombra", "hombre", "camino", "emoción"];
    const nombre = "copia_de_seguridad_de_las_claves_privadas_del_servidor_2026.kdbx";
    const tamanos = async (donde, f) => {
      for (const w of [320, 375, 600, 960, 1080, 1366]) {
        await page.setViewportSize({ width: w, height: 800 });
        for (const z of [100, 125, 150, 200]) {
          await page.evaluate((z) => (document.documentElement.style.fontSize = z + "%"), z);
          await page.waitForTimeout(30);
          const malos = await page.evaluate(f);
          comprobar(!malos.length, `${donde} a ${w} px y ${z} %: ${malos.join(" | ")}`);
        }
      }
      await page.evaluate(() => (document.documentElement.style.fontSize = ""));
    };
    const nota = () => (document.documentElement.scrollWidth > innerWidth ? ["la página se desborda"] : []);
    const campos = () => [...document.querySelectorAll(".slot input")].filter((i) => i.scrollWidth > i.clientWidth + 1).map((i) => i.value);
    await boton(page, /^Guardar/).first().click();
    await page.locator('.types label:has([value="file"])').click();
    await page.locator("#flow input[type=file]").setInputFiles({ name: nombre, mimeType: "application/octet-stream", buffer: Buffer.from([0, 1, 2]) });
    await visible(page, nombre);
    await tamanos("formulario", nota);
    await page.fill("#nm", "Copia");
    await boton(page, "Añadir a la hoja").click();
    await page.locator(".item").first().waitFor();
    await tamanos("lista", nota);
    await boton(page, "Continuar").click();
    await page.locator(".card li").nth(11).waitFor();
    const buenas = await page.locator(".card li span").allTextContents();
    await page.evaluate((ws) => document.querySelectorAll(".card li span").forEach((s, i) => (s.textContent = ws[i])), ANCHAS);
    await tamanos("tarjeta", () =>
      [...document.querySelectorAll(".card li span")].filter((s) => s.getBoundingClientRect().right > s.closest(".block").getBoundingClientRect().right).map((s) => s.textContent)
    );
    comprobar(buenas.length === 12, "hay 12 palabras");
    await boton(page, "Ya las he apuntado").click();
    for (const h of await page.locator(".ask input").all()) await h.fill("producto");
    await tamanos("comprobar", campos);
    await page.goBack();
    await boton(page, "Ya tengo mis 12 palabras").click();
    await escribirPalabras(page, ANCHAS);
    await tamanos("escribir", campos);
  },

  "un archivo de Windows guardado como contraseña": async (page) => {
    await boton(page, /^Guardar/).first().click();
    await page.locator('.types label:has([value="file"])').click();
    await page.locator("#flow input[type=file]").setInputFiles({ name: "clave.txt", mimeType: "text/plain", buffer: Buffer.from("s3creta\r\n") });
    await page.locator('.types label:has([value="password"])').click();
    await page.fill("#nm", "Clave");
    await boton(page, "Añadir a la hoja").click();
    await visible(page, "7 bytes");
  },

  "nada se corta con la letra al doble": async (page, { variante }) => {
    const ancho = page.viewportSize().width;
    const palabras = await hojaNueva(page, [{ tipo: "bitlocker", secreto: BITLOCKER, nombre: "Portátil" }]);
    const [c] = await leerPapel(page);
    const medir = (donde) =>
      page.evaluate(() => {
        const malos = [...document.querySelectorAll("#flow :is(button,h1,p,li,label,input.in), #actions .btn, .steps span, header :is(button,.brand)")]
          .filter((e) => e.offsetParent && !e.closest(".sr,.preview") && getComputedStyle(e).display !== "inline")
          .filter((e) => e.scrollWidth > e.clientWidth + 2 || e.getBoundingClientRect().right > innerWidth + 1)
          .map((e) => (e.className || e.tagName) + ": " + (e.value || e.textContent).slice(0, 30));
        return document.documentElement.scrollWidth > innerWidth ? ["la página se desborda", ...malos] : malos;
      }).then((malos) => comprobar(!malos.length, `${donde} a ${page.viewportSize().width} px: ${malos.join(" | ")}`));
    await page.addStyleTag({ content: "html{font-size:200%}" });
    await medir("hoja lista");
    await page.click("#home");
    await medir("inicio");
    await boton(page, /^Abrir una hoja/).first().click();
    await medir("leer");
    await teclear(page);
    await page.locator(".lines input").first().fill("AAAA-BBBB-CCCC-DDDD\nAAAA-BBBB-CCCC-DDUD");
    await medir("teclear");
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, c.fotos);
    await titulo(page, "Hoja leída");
    await medir("hoja leída");
    await boton(page, "Escribir las 12 palabras").click();
    await medir("palabras");
    await escribirPalabras(page, palabras);
    await boton(page, "Abrir").click();
    await page.locator(".bl li").nth(7).waitFor();
    for (const w of new Set([ancho, 320, 375, 1000])) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.waitForTimeout(100);
      await medir("secreto");
    }
    await page.evaluate(() => document.querySelector("style:last-of-type").remove());
    await page.waitForTimeout(100);
    const dentro = await page.evaluate(() => {
      const main = document.querySelector("main").getBoundingClientRect().right;
      return [...document.querySelectorAll("#actions .btn")].every((b) => b.getBoundingClientRect().right <= main + 1);
    });
    comprobar(dentro, "a 1000 px los botones no salen de su columna");
    for (const w of [960, 1000, 1080, 1100]) {
      await page.setViewportSize({ width: w, height: 800 });
      await page.waitForTimeout(100);
      const filas = await page.evaluate(() => new Set([...document.querySelectorAll("#actions .btn")].map((b) => Math.round(b.getBoundingClientRect().top))).size);
      comprobar(filas === 1, `a ${w} px los tres botones van en una fila`);
    }
  },

  "BitLocker cabe en pantallas bajas": async (page) => {
    const palabras = await hojaNueva(page, [{ tipo: "bitlocker", secreto: BITLOCKER, nombre: "Portátil del trabajo de la oficina de la segunda planta A" }]);
    const [c] = await leerPapel(page);
    await page.click("#home");
    await boton(page, /^Abrir una hoja/).first().click();
    await leerFotos(page, c.fotos);
    await abrirCon(page, palabras);
    await page.locator(".bl li").nth(7).waitFor();
    for (const [width, height] of [[320, 568], [360, 560], [375, 667], [375, 740], [740, 375], [960, 600], [1280, 600], [1366, 650]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      const caben = await page.evaluate(() => {
        scrollTo(0, 0);
        const barra = document.querySelector("#actions").getBoundingClientRect().top;
        return [...document.querySelectorAll(".bl li")].filter((n) => n.getBoundingClientRect().bottom <= barra).length;
      });
      comprobar(caben === 8, `a ${width}×${height} se ven ${caben} de 8 grupos`);
    }
  },

  "tema y animaciones": async (page, { variante }) => {
    const raiz = page.locator("html");
    comprobar((await raiz.getAttribute("data-theme")) === "dark", "oscuro de serie");
    await page.click("#theme");
    await page.locator("html[data-theme=light]").waitFor();
    await page.reload();
    await page.waitForSelector("h1");
    comprobar((await raiz.getAttribute("data-theme")) === "light", "recuerda el tema");
    const ligera = variante.includes("ligera");
    comprobar((await page.locator("#motion").count()) === (ligera ? 0 : 1), "botón de animaciones solo en la animada");
    comprobar((await raiz.getAttribute("data-motion")) === (ligera ? "off" : "on"), "animaciones según la versión");
    if (!ligera) {
      await page.click("#motion");
      await page.reload();
      await page.waitForSelector("h1");
      comprobar((await raiz.getAttribute("data-motion")) === "off", "recuerda las animaciones");
    }
  },
});
