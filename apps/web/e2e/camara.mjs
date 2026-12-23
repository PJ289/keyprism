// Lectura con la cámara en vivo: Chromium recibe un vídeo con los QR de una
// hoja de cuatro códigos pasando uno tras otro. Necesita ffmpeg.
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { abrirCon, antiguas, boton, comprobar, lanzar, png, titulo } from "./pasos.mjs";

const dir = await mkdtemp(path.join(tmpdir(), "keyprism-camara-"));
const h = antiguas.larga;
for (const [i, q] of h.qr.entries()) await writeFile(path.join(dir, `${i}.png`), await png(q));
const video = path.join(dir, "hoja.y4m");
// Cada imagen es una entrada aparte: como secuencia, ffmpeg reinicia los
// filtros al cambiar de tamaño y se salta códigos.
execFileSync("ffmpeg", [
  "-v", "error",
  ...h.qr.flatMap((_, i) => ["-loop", "1", "-framerate", "10", "-t", "1", "-i", path.join(dir, `${i}.png`)]),
  // Se acerca y se aleja un poco, como una mano: a un tamaño fijo, que un QR
  // se lea o no depende de cómo caigan sus módulos en los píxeles.
  "-filter_complex",
  h.qr.map((_, i) => `[${i}]scale=w='410+40*sin(n/2)':h=-1:eval=frame,pad=640:480:(ow-iw)/2:(oh-ih)/2:white:eval=frame,setsar=1[v${i}]`).join(";") +
    ";" + h.qr.map((_, i) => `[v${i}]`).join("") + `concat=n=${h.qr.length},format=yuv420p`,
  video,
]);

const encendidas = (page) => page.evaluate(() => window.pistas.filter((t) => t.readyState === "live").length);
const vigilar = (page) =>
  page.evaluate(() => {
    window.pistas = [];
    const pedir = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      const s = await pedir(c);
      window.pistas.push(...s.getTracks());
      return s;
    };
  });
const empezar = async (page) => {
  await vigilar(page);
  await boton(page, /^Abrir una hoja/).first().click();
  await boton(page, "Leer con la cámara").click();
};

try {
  await lanzar(
    {
      "lee los cuatro QR seguidos": async (page) => {
        await empezar(page);
        await titulo(page, "Hoja leída");
        comprobar((await encendidas(page)) === 0, "la cámara se apaga al terminar");
        await abrirCon(page, h.combination.split(" "));
        await page.locator("pre.raw", { hasText: "linea 59" }).waitFor();
      },
      "parar conserva lo leído y apaga la cámara": async (page) => {
        await empezar(page);
        await page.getByText(/Leídos \d de 4/).waitFor();
        await boton(page, "Parar la cámara").click();
        await page.getByText(/Leídos \d de 4/).waitFor();
        comprobar((await encendidas(page)) === 0, "cámara apagada");
        await boton(page, "Seguir con la cámara").click();
        await titulo(page, "Hoja leída");
      },
      "salir mientras se pide permiso no la deja encendida": async (page) => {
        await page.evaluate(() => {
          const pedir = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
          navigator.mediaDevices.getUserMedia = async (c) => {
            await new Promise((r) => setTimeout(r, 600));
            return pedir(c);
          };
        });
        await empezar(page);
        await page.click("#home");
        await page.waitForTimeout(1500);
        comprobar((await page.evaluate(() => window.pistas.length)) === 1, "el permiso ha llegado tarde");
        comprobar((await encendidas(page)) === 0, "cámara apagada");
      },
      "permiso denegado": async (page) => {
        await page.evaluate(() => {
          navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError"));
        });
        await boton(page, /^Abrir una hoja/).first().click();
        await boton(page, "Leer con la cámara").click();
        await page.locator(".msg.bad").waitFor();
        await boton(page, "Leer con la cámara").waitFor();
      },
    },
    {
      variantes: ["web", "web ligera"],
      opciones: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${video}`] },
    }
  );
} finally {
  await rm(dir, { recursive: true });
}
