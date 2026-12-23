import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Plugin } from "vite";

/**
 * Escribe `ligera.html` junto a `index.html`: la misma app con `data-lite`,
 * que no crea los efectos del prisma ni enseña el botón de animaciones.
 * Va en `writeBundle` para que el HTML esté ya terminado y entre en la caché
 * del service worker, que se genera después.
 */
export function ligera(): Plugin {
  let dir = "";
  return {
    name: "keyprism-ligera",
    apply: "build",
    enforce: "post",
    configResolved(c) {
      dir = join(c.root, c.build.outDir);
    },
    async writeBundle() {
      const html = await readFile(join(dir, "index.html"), "utf8");
      const lite = html.replace("<html ", "<html data-lite ").replace("/manifest.webmanifest", "/ligera.webmanifest");
      if (lite === html) this.error("index.html no empieza como se esperaba: no se puede hacer la versión ligera");
      await writeFile(join(dir, "ligera.html"), lite);
      if (!html.includes("/manifest.webmanifest")) return;
      const manifest = JSON.parse(await readFile(join(dir, "manifest.webmanifest"), "utf8"));
      Object.assign(manifest, { id: "/ligera.html", start_url: "/ligera.html", name: "Keyprism ligera" });
      await writeFile(join(dir, "ligera.webmanifest"), JSON.stringify(manifest, null, 2));
    },
  };
}

/** En el archivo único no hay manifest ni iconos sueltos: el icono va dentro. */
export function iconoDentro(): Plugin {
  return {
    name: "keyprism-icono-dentro",
    apply: "build",
    transformIndexHtml: {
      order: "pre",
      async handler(html) {
        const svg = await readFile(join(import.meta.dirname, "../public/icons/icon.svg"), "utf8");
        const data = "data:image/svg+xml," + encodeURIComponent(svg.replace(/\s*\n\s*/g, ""));
        return html
          .replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, "")
          .replace(/\s*<link rel="icon" href="\/favicon\.ico"[^>]*>/, "")
          .replace("/icons/icon.svg", data);
      },
    },
  };
}
