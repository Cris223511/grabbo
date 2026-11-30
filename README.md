<p align="center">
  <img src="assets/logo/logo.png" alt="logo de Grabbo" width="120">
</p>

<h1 align="center">Grabbo</h1>

<p align="center">
  <b>Descarga videos y listas completas de YouTube en el formato y la calidad que elijas.</b> Pegas el enlace,
  ves las calidades que el video tiene de verdad y guardas el archivo, o toda la lista en un .zip.
  <i>Todo ocurre en la página: sin instalar nada, sin anuncios y sin planes de pago.</i>
</p>

<p align="center">
  <a href="README.md">Español</a> · <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/Cris223511/grabbo/actions/workflows/ci.yml"><img src="https://github.com/Cris223511/grabbo/actions/workflows/ci.yml/badge.svg" alt="estado de la integración continua"></a>
  <a href="https://github.com/Cris223511/grabbo/releases/latest"><img src="https://img.shields.io/github/v/release/Cris223511/grabbo?label=versi%C3%B3n&color=ce1c2e" alt="última versión"></a>
  <img src="https://img.shields.io/badge/React-18-ce1c2e" alt="react 18">
  <img src="https://img.shields.io/badge/TypeScript-5-ce1c2e" alt="typescript 5">
  <img src="https://img.shields.io/badge/Node.js-20+-ce1c2e" alt="node 20 o superior">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licencia-MIT-green" alt="licencia MIT"></a>
</p>

---

## Demo en vivo

**[grabbo-gold.vercel.app](https://grabbo-gold.vercel.app)**

<p align="center">
  <img src="assets/screenshots/inicio.png" alt="pantalla de inicio de Grabbo" width="49%">
  <img src="assets/screenshots/lista.png" alt="lista de reproducción a medio descargar" width="49%">
</p>

## Cómo funciona

Grabbo es una sola página con dos funciones de servidor detrás, publicadas en Vercel. La primera consulta a YouTube qué calidades tiene un video o qué videos tiene una lista. La segunda descarga: trae las pistas con [yt-dlp](https://github.com/yt-dlp/yt-dlp), las une o las convierte con [FFmpeg](https://ffmpeg.org/) y envía el archivo al navegador.

Las funciones de Vercel no guardan nada entre un pedido y el siguiente, así que cada descarga viaja en **una sola respuesta**. Primero llegan los avisos de avance y después, por el mismo canal, los bytes del archivo. La página los separa, muestra el progreso y junta el archivo para guardarlo.

Los archivos que caben en el disco de la función se arman completos antes de enviarse. Los más pesados siguen otro camino: el sonido se baja primero y la imagen pasa directo de YouTube a FFmpeg y de FFmpeg al navegador, sin tocar el disco. Así el tamaño deja de depender del servidor.

## Publicar tu propia copia

YouTube rechaza a los servidores en la nube salvo que el pedido lleve una sesión iniciada. Por eso el servidor necesita las cookies de una cuenta de Google. Conviene usar una cuenta secundaria, no la personal.

1. Haz un *fork* del repositorio e impórtalo en [Vercel](https://vercel.com/). No hay que cambiar ningún ajuste del proyecto.
2. En una ventana de incógnito, inicia sesión en YouTube con la cuenta secundaria, abre `https://www.youtube.com/robots.txt` y exporta las cookies en formato Netscape con una extensión como *Get cookies.txt LOCALLY*. Cierra la ventana sin cerrar la sesión.
3. Convierte el archivo a base64 y guárdalo en Vercel como variable de entorno `YT_COOKIES`, marcada como sensible:

   ```
   base64 -w0 cookies.txt
   ```

4. Vuelve a desplegar. El archivo de cookies no debe subirse nunca al repositorio.

Las cookies caducan cada cierto tiempo. Cuando YouTube empiece a rechazar las consultas, se repiten los pasos 2 a 4.

## Desarrollo local

Hace falta **Node.js 20** o superior. FFmpeg viene incluido como dependencia y yt-dlp se descarga solo la primera vez.

```
git clone https://github.com/Cris223511/grabbo.git
cd grabbo
npm install
npm run dev
```

`npm run dev` levanta la página con recarga en caliente y un servidor local que atiende las mismas rutas que en Vercel son funciones. Desde una conexión de casa YouTube no pide cookies, así que no hay nada más que configurar.

## Características

- **Solo calidades reales.** Cada video muestra las resoluciones que de verdad ofrece, de 144p a 4K y más, con sus cuadros por segundo, su códec y su peso aproximado. No se puede elegir una calidad que el video no tiene.
- **Ocho formatos.** Video en MP4, MKV y WebM. Audio en MP3, M4A, WAV, FLAC y Opus.
- **Sin pérdida de calidad.** El video se une en el contenedor elegido sin volver a codificarse. M4A y Opus entregan la pista de audio original de YouTube tal como viene.
- **Listas de reproducción completas.** Se listan todos los videos con miniatura y duración, y cada fila se puede marcar, quitar o ajustar por separado. Los videos privados o eliminados se omiten y se avisa cuántos fueron.
- **Calidad general y por video.** Al elegir una calidad para toda la lista, cada video la usa si la tiene. Si no llega, usa la más alta que tenga por debajo. Además, cada fila tiene su propio selector.
- **Orden a tu gusto.** Cada fila se arrastra a otra posición, o se mueve con las flechas, y el zip numera los archivos en ese orden.
- **Cualquier enlace.** El del navegador, el de compartir, los de Shorts, los de transmisiones ya terminadas, los incrustados y los de listas. También varios enlaces pegados de una vez.
- **Guardado flexible.** Un video se guarda solo al terminar. Con varios se puede guardar todo en un .zip que respeta el orden de la lista, todos seguidos o uno por uno.
- **Vista previa.** Cada video se abre en una ventana con su miniatura, el reproductor y la lista de calidades disponibles.
- **Avance en vivo.** Porcentaje, velocidad y tiempo restante por video y de la tanda completa, con cancelación en cualquier momento.
- **La lista no se pierde.** Al recargar la página sigue ahí con lo elegido en cada video. Los archivos ya descargados viven en la pestaña y hay que guardarlos antes de recargar.
- **Español e inglés,** con tema claro y oscuro.

<p align="center">
  <img src="assets/screenshots/calidades.png" alt="vista previa de un video con sus calidades disponibles" width="70%">
</p>

## Cómo se elige la calidad

YouTube no guarda un archivo por calidad. Guarda pistas de imagen y pistas de sonido por separado, en varios códecs, y solo a partir de ahí se arma el video. El servidor lee esa lista y construye una escalera por cada formato de salida:

- En **MP4** manda la compatibilidad. Se usa H.264 con audio AAC mientras exista (hasta 1080p) y por encima AV1 o VP9, que es lo único que YouTube ofrece en 2K, 4K y 8K.
- En **MKV** manda la eficiencia. Se toma AV1 o VP9 con el mejor audio disponible.
- En **WebM** solo entran pistas VP9 o AV1 con audio Opus. Si el video no las tiene, el formato aparece como no disponible en lugar de prometer algo que habría que recodificar.

Entre varias pistas de la misma resolución se prefiere la versión sin HDR, que se ve bien en cualquier pantalla, y la de más cuadros por segundo. En videos doblados se conserva el idioma original.

## Límites

Son los del plan gratuito de Vercel, y conviene conocerlos:

- **Cinco minutos por descarga.** La función se corta a los 300 segundos. En ese tiempo tiene que bajar el video de YouTube y terminar de enviártelo, así que con una conexión lenta un archivo muy pesado puede no llegar entero. La página lo avisa y sugiere una calidad menor.
- **Archivos muy pesados.** Los videos que no caben en el disco de la función se envían en MP4 fragmentado, que reproduce en cualquier navegador y reproductor actual. En MKV y WebM esos archivos salen sin índice de búsqueda, y algunos reproductores no muestran su duración.
- **WAV y FLAC de videos largos.** Convertir necesita el archivo completo en disco. Si no cabe, el formato no se ofrece para ese video.
- **Los archivos viven en la pestaña** hasta que los guardas. Una lista larga en alta calidad ocupa memoria y disco del navegador.

## Seguridad y privacidad

- No hay cuentas, seguimiento ni analítica. Los videos pasan por el servidor solo mientras dura la descarga y no se conservan.
- Las funciones solo atienden a su propia página. Un pedido que llega desde otro sitio se rechaza.
- Los enlaces se validan en la página y otra vez en el servidor. Solo se aceptan identificadores de YouTube.
- Las cookies de YouTube viven como variable sensible en Vercel y nunca llegan al navegador ni al repositorio.
- El sitio lleva cabeceras de seguridad y una política de contenido estricta.

## Configuración

| Variable | Para qué sirve |
| -------- | -------------- |
| `YT_COOKIES` | Cookies de una sesión de YouTube en formato Netscape, codificadas en base64. Imprescindible en Vercel y opcional en local. |
| `GRABBO_ORIGINS` | Direcciones adicionales desde las que se aceptan pedidos, separadas por comas. |
| `GRABBO_PORT` | Puerto del servidor local de desarrollo. Por defecto `8787`. |
| `GRABBO_FFMPEG` | Ruta de un FFmpeg propio, si no quieres usar el incluido. |

## Tecnologías

| Componente | Herramienta | Para qué se usa |
| ---------- | ----------- | --------------- |
| Interfaz | [React 18](https://react.dev/) y [TypeScript 5](https://www.typescriptlang.org/) | La página, con tipado estricto |
| Empaquetado | [Vite 5](https://vite.dev/) | Servidor de desarrollo y build de producción |
| Estilos | [Tailwind CSS](https://tailwindcss.com/) | El diseño y el tema claro u oscuro |
| Servidor | [Funciones de Vercel](https://vercel.com/docs/functions) sobre [Node.js](https://nodejs.org/) | Consultar y descargar, sin estado entre pedidos |
| Descarga | [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Consultar a YouTube y bajar las pistas |
| Unión y conversión | [FFmpeg](https://ffmpeg.org/), con [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) | Unir imagen y sonido, y convertir el audio |
| Archivos zip | [client-zip](https://github.com/Touffy/client-zip) | Empaquetar una lista entera en el navegador |
| Despliegue | [Vercel](https://vercel.com/) | La página y sus funciones |

## Comandos

| Comando | Qué hace |
| ------- | -------- |
| `npm run dev` | Página con recarga en caliente y servidor local, los dos a la vez. |
| `npm start` | Compila la página y la sirve junto al servidor local en `http://localhost:8787`. |
| `npm run build` | Comprueba los tipos y genera la versión de producción en `dist`. |
| `npm test` | Corre los tests automáticos. |

## Estructura

```
api/      las dos funciones de vercel, que solo apuntan a server/
server/   consultas, escalera de calidades, descarga y servidor local de desarrollo
shared/   lo que comparten la página y el servidor: lectura de enlaces y tipos de la api
src/      la página: componentes, estado, textos en español e inglés
tests/    pruebas de la lectura de enlaces y de la elección de calidades
```

## Uso responsable

Grabbo es una herramienta. Descarga solo contenido propio, de dominio público, con licencia libre o que tengas permiso para usar, y respeta los términos del servicio y los derechos de quien creó el video.

## Contribuir

Los reportes de errores y las ideas son bienvenidos en los [issues](https://github.com/Cris223511/grabbo/issues). Para aportar código, abre un *pull request*.

## Licencia

**MIT** © [Cris223511](https://github.com/Cris223511). Puedes usarlo, modificarlo y compartirlo con libertad. El texto completo está en el archivo [LICENSE](LICENSE).
