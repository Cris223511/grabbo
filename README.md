<p align="center">
  <img src="assets/logo/logo.png" alt="logo de Grabbo" width="120">
</p>

<h1 align="center">Grabbo</h1>

<p align="center">
  <b>Descarga videos y listas completas de YouTube en el formato y la calidad que elijas.</b> Pegas el enlace,
  ves las calidades que el video tiene de verdad y guardas el archivo, o toda la lista en un .zip.
  <i>El trabajo lo hace un motor que corre en tu propio equipo: sin colas, sin anuncios y sin planes de pago.</i>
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

La página está publicada, pero necesita el motor encendido en tu equipo para descargar. Los pasos están en [Empezar](#empezar).

<p align="center">
  <img src="assets/screenshots/inicio.png" alt="pantalla de inicio de Grabbo" width="49%">
  <img src="assets/screenshots/lista.png" alt="lista de reproducción a medio descargar" width="49%">
</p>

## Cómo funciona

Grabbo tiene dos partes. La **página** es el panel de control: ahí pegas el enlace, eliges formato y calidad y sigues el avance. El **motor** es un programa pequeño que enciendes en tu computadora y que hace el trabajo real con [yt-dlp](https://github.com/yt-dlp/yt-dlp) y [FFmpeg](https://ffmpeg.org/): consulta a YouTube, descarga las pistas, las une y te entrega el archivo.

Está separado así por una razón práctica. YouTube bloquea las direcciones de los servidores compartidos y los servicios en la nube cortan cualquier tarea larga, y por eso las webs de descarga limitan la calidad o cobran por ella. Un motor en tu equipo usa tu conexión de casa, no tiene tope de tiempo ni de tamaño y no le cuesta nada a nadie.

## Empezar

Hace falta **Node.js 20** o superior y **FFmpeg**. En Windows se instalan los dos con una línea:

```
winget install OpenJS.NodeJS.LTS Gyan.FFmpeg
```

Después, se descarga el proyecto y se enciende el motor:

```
git clone https://github.com/Cris223511/grabbo.git
cd grabbo
npm install
npm start
```

`npm start` compila la página y enciende el motor. Con eso Grabbo queda disponible en **http://localhost:8787**. La primera vez el motor descarga yt-dlp por su cuenta, y después lo actualiza solo una vez al día.

Si la página está publicada en internet (por ejemplo en Vercel), basta con `npm run motor`: el sitio detecta el motor encendido en tu equipo y lo usa. La primera vez el navegador puede pedir permiso para que la página se conecte con programas locales.

## Características

- **Solo calidades reales.** Cada video muestra las resoluciones que de verdad ofrece, de 144p a 8K, con sus cuadros por segundo, su códec y su peso aproximado. No se puede elegir una calidad que el video no tiene.
- **Ocho formatos.** Video en MP4, MKV y WebM. Audio en MP3, M4A, WAV, FLAC y Opus.
- **Sin pérdida de calidad.** El video se une en el contenedor elegido sin volver a codificarse. M4A y Opus entregan la pista de audio original de YouTube tal como viene.
- **Listas de reproducción completas.** Se listan todos los videos con miniatura y duración, y cada fila se puede marcar, quitar o ajustar por separado. Los videos privados o eliminados se omiten y se avisa cuántos fueron.
- **Calidad general y por video.** Al elegir una calidad para toda la lista, cada video la usa si la tiene. Si no llega, usa la más alta que tenga por debajo. Además, cada fila tiene su propio selector.
- **Cualquier enlace.** El del navegador, el de compartir, los de Shorts, los de transmisiones ya terminadas, los incrustados y los de listas. También varios enlaces pegados de una vez.
- **Guardado flexible.** Un video se guarda solo al terminar. Con varios se puede guardar todo en un .zip que respeta el orden de la lista, todos seguidos o uno por uno.
- **Vista previa.** Cada video se abre en una ventana con su miniatura, el reproductor y la lista de calidades disponibles.
- **Avance en vivo.** Porcentaje, velocidad y tiempo restante por video y de la tanda completa, con cancelación en cualquier momento.
- **La lista no se pierde.** Al recargar la página sigue ahí, con los archivos que ya estaban listos.
- **Español e inglés,** con tema claro y oscuro.

<p align="center">
  <img src="assets/screenshots/calidades.png" alt="vista previa de un video con sus calidades disponibles" width="70%">
</p>

## Cómo se elige la calidad

YouTube no guarda un archivo por calidad. Guarda pistas de imagen y pistas de sonido por separado, en varios códecs, y solo a partir de ahí se arma el video. El motor lee esa lista y construye una escalera por cada formato de salida:

- En **MP4** manda la compatibilidad. Se usa H.264 con audio AAC mientras exista (hasta 1080p) y por encima AV1 o VP9, que es lo único que YouTube ofrece en 2K, 4K y 8K.
- En **MKV** manda la eficiencia. Se toma AV1 o VP9 con el mejor audio disponible.
- En **WebM** solo entran pistas VP9 o AV1 con audio Opus. Si el video no las tiene, el formato aparece como no disponible en lugar de prometer algo que habría que recodificar.

Entre varias pistas de la misma resolución se prefiere la versión sin HDR, que se ve bien en cualquier pantalla, y la de más cuadros por segundo. En videos doblados se conserva el idioma original.

## Seguridad y privacidad

> **Nada pasa por servidores ajenos.** La página habla únicamente con el motor de tu equipo, y el motor habla con YouTube. No hay cuentas, seguimiento ni analítica.

- El motor escucha solo en `127.0.0.1`, de modo que no es visible desde la red.
- Solo acepta pedidos de la propia página, de la versión local y del sitio publicado. Cualquier otra web recibe un rechazo.
- Comprueba a quién va dirigida cada petición, lo que corta los ataques que apuntan un dominio ajeno hacia tu equipo.
- Los enlaces se validan en la página y otra vez en el motor. Solo se aceptan identificadores de YouTube.
- Los archivos viven en una carpeta temporal, se borran a las dos horas y también al apagar el motor.
- El sitio publicado lleva cabeceras de seguridad y una política de contenido estricta.

## Configuración

Todo funciona sin configurar nada. Estas variables de entorno son opcionales:

| Variable | Para qué sirve |
| -------- | -------------- |
| `GRABBO_PORT` | Puerto del motor. Por defecto `8787`. |
| `GRABBO_ORIGINS` | Direcciones adicionales desde las que la página puede usar el motor, separadas por comas. Hace falta si publicas el sitio en un dominio propio. |
| `GRABBO_COOKIES_FROM_BROWSER` | Navegador del que tomar tu sesión de YouTube (`chrome`, `edge`, `firefox`). Sirve para videos con restricción de edad o cuando YouTube pide comprobar que no eres un robot. |
| `GRABBO_FFMPEG` | Carpeta donde está FFmpeg, si no está en el PATH. |

## Tecnologías

| Componente | Herramienta | Para qué se usa |
| ---------- | ----------- | --------------- |
| Interfaz | [React 18](https://react.dev/) y [TypeScript 5](https://www.typescriptlang.org/) | La página, con tipado estricto |
| Empaquetado | [Vite 5](https://vite.dev/) | Servidor de desarrollo y build de producción |
| Estilos | [Tailwind CSS](https://tailwindcss.com/) | El diseño y el tema claro u oscuro |
| Motor | [Node.js](https://nodejs.org/) | Servidor local, cola de descargas y avance |
| Descarga | [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Consultar a YouTube y bajar las pistas |
| Unión y conversión | [FFmpeg](https://ffmpeg.org/) | Unir imagen y sonido, y convertir el audio |
| Archivos zip | [archiver](https://github.com/archiverjs/node-archiver) | Empaquetar una lista entera sin cargarla en memoria |
| Despliegue | [Vercel](https://vercel.com/) | Solo la página, como sitio estático |

## Comandos

| Comando | Qué hace |
| ------- | -------- |
| `npm start` | Compila la página y enciende el motor en `http://localhost:8787`. |
| `npm run motor` | Enciende solo el motor. |
| `npm run dev` | Servidor de desarrollo de la página, con recarga en caliente. |
| `npm run build` | Comprueba los tipos y genera la versión de producción en `dist`. |
| `npm test` | Corre los tests automáticos. |

## Estructura

```
engine/   el motor: servidor local, consultas, escalera de calidades y cola de descargas
shared/   lo que comparten la página y el motor: lectura de enlaces y tipos de la api
src/      la página: componentes, estado, textos en español e inglés
tests/    pruebas de la lectura de enlaces y de la elección de calidades
```

## Uso responsable

Grabbo es una herramienta. Descarga solo contenido propio, de dominio público, con licencia libre o que tengas permiso para usar, y respeta los términos del servicio y los derechos de quien creó el video.

## Contribuir

Los reportes de errores y las ideas son bienvenidos en los [issues](https://github.com/Cris223511/grabbo/issues). Para aportar código, abre un *pull request*.

## Licencia

**MIT** © [Cris223511](https://github.com/Cris223511). Puedes usarlo, modificarlo y compartirlo con libertad. El texto completo está en el archivo [LICENSE](LICENSE).
