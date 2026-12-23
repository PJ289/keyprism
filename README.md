# Keyprism

Cifra claves de recuperación (BitLocker, claves privadas Passbolt, códigos
de respaldo 2FA...) en una hoja imprimible, que se abre sin conexión con
**12 palabras** apuntadas en una tarjeta aparte. Con solo una de las dos
cosas no se lee nada. Todo el cálculo ocurre en el dispositivo: no hay
backend ni red en ningún punto del flujo.

En este documento, cada secreto cifrado es una **cápsula** y las 12 palabras
son la **combinación maestra**; la interfaz dice «la hoja» y «las 12
palabras».

## Por qué existe

Un cifrado real (Argon2id + XChaCha20-Poly1305) no se puede calcular a mano
con papel y lápiz de forma segura. "A mano" en este proyecto significa: sin
depender de un servidor, sin necesitar una app instalada de antemano, sin
conexión — pero el cálculo lo sigue haciendo código, ejecutado localmente.

## Modelo de amenaza

- **Protege contra**: alguien que encuentra/roba el papel impreso pero no
  conoce la combinación maestra (fuerza bruta offline encarecida por
  Argon2id); alguien que conoce o adivina la combinación pero no tiene el
  papel específico de una cápsula concreta (cada cápsula lleva su propia
  sal aleatoria — la combinación sola, sin el papel, no sirve para nada).
- **No protege contra**: malware/keylogger en el dispositivo en el momento
  de descifrar — es inherente a cualquier herramienta de descifrado local;
  usa un dispositivo limpio cuando puedas.
- **Fuera de alcance (v1)**: Shamir Secret Sharing (k-de-n papeles),
  rotación/re-cifrado masivo de la combinación maestra, cualquier
  sincronización o backup en la nube. El diseño es deliberadamente
  offline-first; estas son ideas evaluadas para una v2, no construidas.

## Arquitectura

```
packages/core/   TypeScript puro, sin DOM: formato de cápsula, wrapper
                 criptográfico (libsodium-wrappers-sumo), códecs
                 Base45/Base32, troceado multi-QR. Es el motor que
                 reutilizan tanto la PWA como el export standalone.
apps/web/        PWA (Vite, sin framework): guardar, abrir y comprobar una
                 hoja, Service Worker offline y el exportador a un único
                 .html autocontenido.
```

En `apps/web/src`, `screens/` tiene las pantallas, `stage/` el prisma y sus
animaciones, `state.ts` el estado y `nav.ts` el paso de una pantalla a otra.
El sistema visual está en [`DESIGN.md`](DESIGN.md).

### Versión animada y versión ligera

Cada build genera dos páginas con el mismo código: `index.html`, con el
prisma animado, y `ligera.html`, sin ninguna animación. La animada respeta
la preferencia de movimiento reducido del sistema y tiene un botón para
quitar las animaciones. Las hojas son iguales y se abren con cualquiera.

### Esquema criptográfico

- **AEAD**: XChaCha20-Poly1305 — nonce de 24 bytes, seguro con nonces
  aleatorios; una combinación incorrecta falla el tag de autenticación sin
  necesitar checksums adicionales.
- **KDF**: Argon2id vía `crypto_pwhash` — memory-hard, resistente a
  fuerza bruta con GPU/ASIC. Los parámetros de coste se guardan dentro de
  cada cápsula, así que subir el perfil por defecto en el futuro no rompe
  cápsulas ya emitidas.
- **Librería**: `libsodium-wrappers-sumo` (WASM, auditada). Se usa la
  variante *sumo* porque `crypto_pwhash` (Argon2id) no está incluido en el
  build mínimo de libsodium-wrappers.
- **Combinación maestra**: mnemonic BIP39 en español (12 palabras,
  128 bits). La interfaz solo crea hojas así, pero abre también las
  antiguas hechas con una frase propia, que `packages/core` completaba con
  palabras aleatorias hasta un suelo de ~80 bits de entropía estimada. La
  estimación de la frase propia es pesimista a
  propósito: cada palabra distinta cuenta como mucho 6 bits y las
  repetidas no suman, porque sin diccionario no se distingue una palabra
  corriente de una cadena aleatoria. En la práctica casi toda frase propia
  recibe relleno. Ambos modos generan un código corto de verificación
  (no es un control de seguridad, solo detecta erratas de transcripción
  antes de lanzar el KDF).
- **Combinación tecleada al descifrar**: si lo escrito es un mnemonic
  válido una vez corregidas mayúsculas, tildes (`abaco` → `ábaco`) y
  espacios, se prueba primero esa forma canónica; si falla, lo tecleado
  sin espacios en los extremos. Lo segundo cubre una frase propia con
  mayúsculas que por azar forme un mnemonic válido, y solo cuesta un
  Argon2id extra cuando la combinación es incorrecta.
- **Formato de cápsula**: versionado, con CRC16 de cola para detectar
  erratas de transcripción/escaneo antes de intentar descifrar. Ver
  cabecera de [`packages/core/src/capsule.ts`](packages/core/src/capsule.ts)
  para el layout binario exacto.

### Varios secretos en una misma hoja / importar cápsulas existentes

Una hoja admite varios secretos. Cada uno tiene su nombre, su QR (o varios,
si no cabe en uno), sus líneas de texto para teclearlo y su propia sal y
nonce, y todos se abren con las mismas 12 palabras. El límite es de 12 KB por
secreto: ocupa 24 QR y 1.237 líneas, y sale en unas 7 páginas.

«Traer un secreto de otra hoja» copia una cápsula ya hecha, leyendo su QR,
tecleándola o pegando su código. No pide palabras, porque el nombre va sin
cifrar (autenticado como AAD) y la cápsula se copia sin abrirla. Por eso
sigue abriéndose con las palabras de su hoja original, y el papel lo avisa.

Cada secreto puede llevar también un usuario o cuenta, para distinguir dos
del mismo sitio. Va dentro del nombre (`Google · ana@ejemplo.com`), así que
tampoco está cifrado y el formato de la cápsula no cambia.

### La tarjeta de las 12 palabras

Las 12 palabras no salen nunca en la hoja ni en los archivos que se guardan
con ella: quien encontrara una sola cosa podría abrirlo todo. Se apuntan a
mano o se piden en una tarjeta aparte de 85 × 55 mm, para imprimir o guardar
en PDF (`keyprism-tarjeta-<código de hoja>.pdf`). Las palabras se pueden copiar
del PDF.

El navegador no dice si una descarga o una impresión se han cancelado. Por
eso la casilla de la tarjeta se marca a mano y, mientras no se marque,
Keyprism pregunta antes de borrar las palabras, cambiarlas por otras o cerrar
la página, aunque ya se hayan tocado los secretos de la hoja.

La tarjeta lleva el código de la hoja que abre, el mismo que va impreso
arriba en la hoja, y los nombres de los secretos que quepan. No lleva ningún
código sacado de las palabras, porque serviría para descartar candidatas a
quien intentara adivinarlas.

Al abrir una hoja, las palabras se escriben, se pegan todas en la primera
casilla o se cargan de un archivo con «Cargar las palabras de un archivo»,
que admite ese PDF y archivos de texto. Un PDF con las 12 palabras las
contiene sin cifrar: si se queda en el mismo disco que los archivos de la
hoja, el cifrado no protege nada.

## Desarrollo

```bash
npm install          # instala todo el monorepo (workspaces npm)
npm test              # tests unitarios de packages/core y apps/web (vitest)
npm run dev:web        # servidor de desarrollo de la PWA
npm run build:web      # build de producción de la PWA (con Service Worker)
```

Build del export standalone (un único `.html` para el USB de emergencia):

```bash
npm run build:standalone
# genera index.html y ligera.html en apps/web/dist-standalone/
```

Regenéralo siempre antes de copiarlo al USB: `dist-standalone/` no está en
git y se queda con la versión de la última vez que se generó.

### Pruebas con navegador

Van aparte de `npm test` porque necesitan Chromium
(`npx playwright install chromium`) y, para la cámara, `ffmpeg`.

```bash
npm run test:web    # compila y pasa todas, en escritorio y a 375 px
```

En `apps/web/e2e/`:

- `flujo.mjs`: guardar, comprobar, abrir y traer secretos en las cuatro
  variantes (web y archivo, animada y ligera). Lee los QR tal como salen en
  la hoja y abre tres hojas hechas con la versión anterior
  (`hojas-antiguas.json`). Falla ante cualquier error de consola o petición
  a la red. `node e2e/flujo.mjs "importar"` pasa solo los casos con ese
  texto, `PANTALLA=375x740` cambia el tamaño y `CAPTURAS=<carpeta>` guarda
  una captura de cada fallo.
- `camara.mjs`: lectura en vivo con un vídeo que hace de cámara.
- `offline.mjs`: guarda y abre un secreto con el servidor apagado.

## Kit físico de emergencia (USB + papeles, sin PC)

El export standalone (`dist-standalone/index.html`, o `ligera.html` si el
móvil es lento) está pensado para
guardarse en un USB junto a la hoja impresa, y poder abrirse **sin
ordenador**, conectando el USB directamente a un móvil:

- **Android**: la mayoría soporta USB-OTG (USB-C directo en móviles
  modernos, o USB-A + adaptador OTG en más antiguos) — no es universal,
  valida con el dispositivo real. Si el móvil tiene ranura microSD, una
  copia ahí evita depender de OTG.
- **iPhone**: USB-C directo en iPhone 15+; modelos anteriores necesitan el
  adaptador Lightning-a-USB de Apple. Al abrir el `.html` desde Archivos,
  iOS suele usar Quick Look (WebView limitado) en vez de Safari a pantalla
  completa — funciona porque el archivo es 100% autocontenido, pero es el
  eslabón menos fiable de los cuatro sistemas y debe probarse en el
  iPhone real.
- **Cámara en el HTML del USB**: un archivo abierto por `file://` no es
  un contexto seguro — el navegador **no puede** pedir ni otorgar permiso
  de cámara en vivo (`getUserMedia`). En ese modo Keyprism usa «Hacer foto
  del QR»: abre la cámara nativa del sistema y lee el código de la imagen,
  sin permiso a la página. La cámara en vivo solo existe si la PWA se sirve
  por HTTPS (o localhost).
- **Copia en archivos**: la pantalla de la hoja recién hecha guarda, en un
  ZIP o sueltos, el PDF de la hoja, un `.txt` y un PNG por QR de cada
  secreto y un índice. La tarjeta no se incluye nunca. Los nombres llevan el
  código impreso y un identificador que se puede cambiar o dejar vacío:

  ```
  keyprism-hoja-4F21B0.pdf
  keyprism-8772D0-google-ana.txt
  keyprism-8772D0-google-ana-qr.png
  keyprism-indice-4F21B0.html
  ```

  El `.txt` se abre en «Pegar el código» > «Elegir un archivo .txt», y tiene
  que llevar un solo secreto. Los PNG se eligen con «Elegir imágenes
  guardadas», todos los de un secreto a la vez. El PDF de la hoja no se
  puede cargar en Keyprism, pero sus líneas sí se pueden copiar y pegar.
  Los nombres en otros alfabetos o con emojis van en el PDF como imagen, así
  que se ven pero no se copian.
- **Índice**: una página HTML con el nombre, el usuario, el código, la hoja y
  la fecha de cada secreto. «Añadir a uno que ya tengo» lee un índice
  anterior y descarga otro con los secretos de las dos hojas. No contiene
  secretos ni palabras, pero dice qué cuentas hay guardadas.
- **Recomendación de kit**: pincho USB dual USB-C + USB-A como pieza
  principal, más adaptador OTG y/o Lightning guardados en el mismo sobre
  que las papeletas impresas; copia adicional en microSD si aplica;
  formatear en exFAT (compatibilidad universal).
- **Validación obligatoria**: prueba una vez la apertura real del `.html`
  en el móvil de repuesto concreto antes de dar el kit de emergencia por
  completo — es el punto de fallo más silencioso si no se comprueba de
  antemano.
- **Por qué funciona sin red**: el binario WASM de libsodium va embebido
  directamente en el JavaScript del build (no se hace ningún `fetch` de un
  `.wasm` aparte), así que abrir el archivo vía `file://` — con o sin
  conexión — funciona igual que servido por HTTP. Esto está verificado
  automáticamente en `e2e/flujo.mjs`, que falla si la página pide algo
  fuera de sí misma.
- Descartado para v1 (evaluado, no construido): imprimir la app entera
  como secuencia de QR para no depender de ningún USB — el archivo actual
  (~1 MB) exigiría demasiados QR para ser práctico. Revisable en v2 si
  interesa un fallback 100% papel sin USB.

## Revisión de seguridad

Se realizó una revisión de seguridad de `packages/core` y `apps/web`
centrada en el uso de primitivas criptográficas, generación de
aleatoriedad y manejo de secretos en la UI. Conclusión: **diseño
criptográfico correcto** (Argon2id/XChaCha20-Poly1305, nonces/sales
aleatorios, sin XSS por inyección de HTML). Encontró 2 hallazgos medios de
denegación de servicio local al procesar QRs/cápsulas no confiables
(número de trozos y parámetros Argon2id sin techo) — **ya corregidos**, con
tests de regresión en `packages/core/test/`.

## Limitaciones conocidas / trabajo futuro

- El JavaScript de la PWA (~800 KB, ~290 KB gzip) es grande porque
  `libsodium-wrappers-sumo` incluye toda la superficie de libsodium, no
  solo Argon2id + XChaCha20-Poly1305. Se podría reducir con un build WASM
  a medida, pero no es prioritario para un uso puntual (crear/descifrar
  unas pocas cápsulas), no una app de uso continuo.
- El KDF (Argon2id) corre en el hilo principal: la interfaz se queda quieta
  mientras cifra o abre, unos cientos de milisegundos por secreto en un
  ordenador y más en un móvil de gama baja. Pendiente: moverlo a un Web
  Worker.
- Sin probar en iPhone ni Android reales, en Safari, en Firefox ni sobre
  papel impreso; las pruebas usan Chromium.
- Ideas evaluadas y explícitamente diferidas: Shamir Secret Sharing
  (k-de-n papeles), modos de combinación maestra alternativos
  (frase-plantilla tipo historia, secuencia de emojis), rotación de la
  combinación maestra.

## Licencia

[MIT](LICENSE)
