# Keyprism: sistema de diseño

**Dirección**: Prisma. Un secreto entra como un haz blanco en un prisma y sale partido en dos: la hoja impresa y las 12 palabras. El dibujo cuenta en cada paso qué hay y qué falta.
**Tipo**: herramienta de uso ocasional, a menudo con prisa y desde un móvil.
**Elegida** el 2026-12-22 frente a Caja fuerte y Papel de seguridad. Es el diseño de `apps/web`.

## Dos versiones

Salen de la misma fuente y hacen lo mismo:

- **Animada** (`prisma.html`): con el movimiento descrito abajo. Un botón de la cabecera lo quita y se recuerda. Si el sistema pide menos movimiento, arranca ya sin él.
- **Ligera** (`prisma-ligera.html`): sin código de animación ni transiciones. El dibujo cambia de estado de golpe. Ahorra trabajo al procesador, pero pesa casi lo mismo, porque el tamaño es del motor de cifrado y de las fuentes.

Nada puede depender de una animación para entenderse: cada estado del dibujo lleva su rótulo en texto y la ligera tiene que servir igual.

## Temas

Oscuro predeterminado y claro completo. Conmutador en la cabecera.

| Rol | Oscuro (OKLCH) | Claro (OKLCH) |
| --- | --- | --- |
| bg | .165 .02 300 | .98 .006 300 |
| surface-1 / 2 / 3 | .207 .024 300 / .252 .028 300 / .3 .032 300 | .998 .002 300 / .955 .01 300 / .93 .014 300 |
| border / border-2 (controles) | .34 .032 300 / .56 .035 300 | .88 .016 300 / .62 .03 300 |
| text / text-2 | .95 .01 300 / .77 .025 300 | .23 .032 300 / .45 .03 300 |
| accent / accent-h | .78 .15 352 / .83 .125 352 | .52 .19 355 / .47 .18 355 |
| on-accent | .18 .05 355 | .99 .004 350 |
| ok / bad | .82 .13 158 / .77 .15 45 | .46 .11 158 / .5 .16 40 |

Contraste mínimo medido en el texto: 7,67:1 en oscuro y 5,95:1 en claro.

Los haces usan los colores del espectro y solo aparecen en el prisma y el logotipo: de rojo a verde lima, la hoja; de verde a violeta, las palabras. No se usan para botones ni avisos. En oscuro se mezclan con `screen` y en claro con `multiply`, donde el haz blanco lleva además contorno para que se vea.

## Tipografía

Titulares en Gabarito, geométrica y con vértices que recuerdan al triángulo del prisma. Cuerpo en Instrument Sans. Claves, códigos y grupos de cifras en Martian Mono, para distinguir caracteres parecidos al copiar a mano. Las tres van incrustadas en el archivo. Los tamaños de texto van en rem para respetar la letra grande del navegador; los de la hoja impresa, en pt. Con la letra al 200 % nada se corta: las rejillas pierden columnas y los botones pasan a otra fila cuando no caben. El ancho mínimo de las columnas de palabras sale de medir las 2048 de la lista. La excepción es la línea de código que se teclea, que crece menos para que sus 16 caracteres se vean enteros.

## Forma y espacio

Radio de 24 px en superficies y 14 px en controles. Espaciado base de 4 px. En oscuro la elevación sale de la luminosidad y de un brillo en el borde superior; en claro, de una sombra teñida de ciruela.

En el móvil, la acción principal queda fija abajo y el dibujo baja a 84 px al escribir las palabras y al ver el secreto. Los 8 grupos de una clave de BitLocker tienen que caber sin desplazarse: por debajo de 820 px de alto el nombre se corta a dos líneas, por debajo de 720 cada número de grupo va al lado de sus cifras y las tres acciones comparten fila, y con 600 o menos se quita el dibujo. En escritorio con 760 px de alto o menos, el nombre baja a 1,75 rem y también se corta a dos líneas. Además, el dibujo de escritorio baja a 120 px cuando aparece la vista previa de la hoja.

La tarjeta de las 12 palabras mide 85 × 55 mm y se dibuja en blanco en los dos temas, como la hoja, porque enseña el papel. En pantalla sale velada hasta que se pide verla. Sus medidas dependen de `--u`, que en papel vale 1 mm.

Al terminar la hoja, el botón principal es siempre lo que falta: primero la tarjeta, si se eligió en PDF, y después imprimir la hoja. Descargar o mandar a imprimir la tarjeta no marca su casilla, porque las dos cosas se pueden cancelar: la marca quien la tiene. Mientras no la marque, borrar o cambiar las palabras saca siempre el mismo aviso (`cardWarning`), con la descarga dentro. Guardar en archivos queda en segundo plano y elegirlos de uno en uno, dentro de un desplegable.

## Movimiento

Curvas: `--ease-out` cubic-bezier(.16,1,.3,1) y `--ease-io` cubic-bezier(.65,0,.35,1).

- **Firma**: la luz cruza el prisma. Al guardar, sale hacia la hoja y las palabras; al abrir, entra desde ellas y aparece el haz blanco.
- **Ambiente**: destellos que recorren los haces encendidos y un brillo en el cristal. Se apagan a los 20 s sin tocar la página y vuelven al mover el cursor, tocar, teclear o cambiar de estado. También se paran con la pestaña oculta y con el dibujo fuera de pantalla.
- **Estados**: cada palabra válida enciende un punto, cada secreto cifrado cruza el prisma y el haz de las palabras parpadea si no abren la hoja.
- Lo continuo se anima en capas HTML con `transform` y `opacity`, porque el cifrado bloquea el hilo principal y un SVG con filtros se quedaría parado.
- La cuenta atrás del secreto avanza a saltos de un segundo, sin interpolar.
- Sin animaciones: ni desplazamientos, ni bucles, ni esperas añadidas.

## Efectos

Luz e inclinación del prisma que siguen al cursor, destellos en los haces y resplandor contenido detrás del cristal. Todos viven dentro del dibujo; el formulario y el secreto quedan quietos.

## Iconos y textos

Iconos SVG propios de trazo fino. Español de España, tuteo y frases cortas que nombran cosas que se pueden coger: «hoja», «tarjeta», «12 palabras». Nada de Argon2id, cápsula ni entropía en pantalla.

- Botón: «Abrir una hoja».
- Error: «Estas palabras no abren esta hoja. Están bien escritas, pero pueden ser las de otra hoja.»

Eslogan: «Tu secreto, partido en dos.»

## Prohibido en este proyecto

La lista de `diseno-ui` y, además: animar el texto del secreto de forma que tarde en poder leerse, usar los colores del espectro fuera del prisma, y cualquier efecto que copie el secreto o las palabras a otra capa.
