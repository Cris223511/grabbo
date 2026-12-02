<p align="center">
  <img src="assets/logo/logo.png" alt="logo de Grabbo" width="120">
</p>

<h1 align="center">Grabbo</h1>

<p align="center">
  <b>Descarga videos y listas de reproducción de YouTube en el formato y la calidad que elijas.</b>
  Se pega el enlace, se elige entre las calidades que el video ofrece y se guarda el archivo.
  <i>Es gratuito, no requiere instalar ningún programa y no muestra anuncios.</i>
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
  <img src="assets/screenshots/lista.png" alt="lista de reproducción durante la descarga" width="49%">
</p>

## Características

- **Calidades reales.** Cada video muestra únicamente las resoluciones que ofrece, desde 144p hasta 4K o más, con sus cuadros por segundo, su códec y su peso aproximado.
- **Ocho formatos.** Video en MP4, MKV y WebM. Audio en MP3, M4A, WAV, FLAC y Opus.
- **Sin pérdida de calidad.** El video se une en el contenedor elegido sin volver a codificarse. M4A y Opus entregan la pista de audio original de YouTube.
- **Listas de reproducción.** Se muestran todos los videos con su miniatura y su duración. Cada fila se puede marcar, quitar o ajustar por separado. Los videos privados o eliminados se omiten y se indica cuántos fueron.
- **Calidad general y por video.** La calidad elegida para la lista se aplica a cada video que la tenga. Un video que no la alcanza usa la más alta que tenga por debajo. Además, cada fila tiene su propio selector.
- **Orden de la lista.** Las filas se arrastran a otra posición o se mueven con las flechas del teclado. El archivo .zip numera los videos en ese orden.
- **Enlaces admitidos.** Videos, Shorts, transmisiones ya terminadas, videos incrustados y listas. También se pueden pegar varios enlaces en una sola vez.
- **Mix de YouTube.** Un video que se abre desde un Mix ofrece traer el resto de esa lista. Como YouTube la sigue alargando sin fin, se toman los primeros 50 videos.
- **Guardado.** Un video individual se guarda automáticamente al terminar. Con varios videos se puede guardar todo en un .zip o cada archivo por separado.
- **Vista previa.** Cada video se abre en una ventana con su miniatura, el reproductor y las calidades disponibles.
- **Avance de la descarga.** Porcentaje, velocidad y tiempo restante de cada video y del conjunto. La descarga se puede cancelar en cualquier momento.
- **Lista persistente.** Al recargar la página se conservan los videos añadidos y la calidad elegida en cada uno. Los archivos ya descargados permanecen en la pestaña y deben guardarse antes de recargar.
- **Idioma y tema.** Español e inglés, con tema claro y oscuro.

<p align="center">
  <img src="assets/screenshots/calidades.png" alt="vista previa de un video con sus calidades disponibles" width="70%">
</p>

## Cómo funciona

Grabbo es una página web con dos funciones de servidor publicadas en Vercel. La primera consulta a YouTube las calidades de un video o el contenido de una lista. La segunda obtiene las pistas con [yt-dlp](https://github.com/yt-dlp/yt-dlp), las une o las convierte con [FFmpeg](https://ffmpeg.org/) y envía el archivo al navegador.

Las funciones de Vercel no conservan datos entre una petición y la siguiente. Por ese motivo cada descarga se resuelve en una única respuesta, que contiene primero los avisos de avance y después los bytes del archivo. La página separa ambas partes, muestra el progreso y reúne el archivo para guardarlo.

Los archivos que caben en el disco de la función se generan completos antes de enviarse. Con los archivos de mayor tamaño se descarga primero el audio, y el video pasa de YouTube a FFmpeg y de FFmpeg al navegador sin almacenarse en el disco. De esta forma el tamaño del archivo no depende del espacio disponible en el servidor.

YouTube rechaza las consultas que llegan desde centros de datos como los de Vercel. Por eso las funciones salen a internet por [WARP](https://one.one.one.one/), la red gratuita de Cloudflare, a través de un túnel que levanta [wireproxy](https://github.com/whyvl/wireproxy). Cada instancia registra su propia identidad en WARP al arrancar y comprueba el túnel antes de cada consulta. Si el túnel no responde, se abre otro con un punto de entrada distinto. Así el servidor no necesita la sesión de ninguna cuenta de Google.

YouTube también decide qué videos se pueden ver según el país desde el que llega la consulta, y ese país es el de la región donde corre la función. Las funciones principales corren en São Paulo, y en `api/us/` hay una copia de ambas que corre en Washington. Cuando YouTube responde que un video no está disponible en Brasil, la página repite la consulta en la copia y descarga el video desde allí.

Cada región repite por su cuenta, con otra identidad de WARP, las consultas que fallan por algo que depende de la ip de salida, como un rechazo de YouTube, un corte de red o una sesión que solo recibe formatos cifrados. Si la región agota sus tres intentos, la página pasa a la otra. Los fallos propios del video, como un video privado o eliminado, se informan de inmediato.

## Cómo se elige la calidad

YouTube no almacena un archivo por cada calidad. Almacena pistas de imagen y pistas de sonido por separado, en varios códecs. El servidor lee esa lista y determina qué calidades existen para cada formato de salida.

- En **MP4** se prioriza la compatibilidad. Se usa H.264 con audio AAC hasta 1080p, y AV1 o VP9 en las resoluciones superiores, que son los únicos códecs que YouTube ofrece en 2K, 4K y 8K.
- En **MKV** se prioriza la eficiencia. Se usa AV1 o VP9 con la mejor pista de audio disponible.
- En **WebM** solo se aceptan pistas VP9 o AV1 con audio Opus. Si el video no las tiene, el formato se muestra como no disponible.

Cuando hay varias pistas de la misma resolución se prefiere la versión sin HDR y la de más cuadros por segundo. En los videos doblados se conserva el idioma original.

## Límites

Los límites de tiempo y de espacio corresponden al plan gratuito de Vercel.

- **Cinco minutos por descarga.** La función se interrumpe a los 300 segundos. En ese tiempo debe obtener el video de YouTube y terminar de enviarlo. Con una conexión lenta, un archivo muy pesado puede no completarse. En ese caso la página lo indica y sugiere elegir una calidad menor.
- **Archivos de gran tamaño.** Los videos que no caben en el disco de la función se entregan en MP4 fragmentado, que se reproduce en los navegadores y reproductores actuales. En MKV y WebM esos archivos no incluyen índice de búsqueda, y algunos reproductores no muestran su duración.
- **WAV y FLAC en videos largos.** La conversión necesita el archivo completo en disco. Si no cabe, el formato no se ofrece para ese video.
- **Memoria del navegador.** Los archivos descargados permanecen en la pestaña hasta que se guardan. Una lista larga en alta calidad ocupa memoria y disco del navegador.
- **Bloqueos por país.** Un video que quien lo subió bloqueó en Brasil y en Estados Unidos no se puede descargar, aunque esté disponible en el país de quien usa la página.

## Publicar una copia propia

Basta con crear un *fork* del repositorio e importarlo en [Vercel](https://vercel.com/). No es necesario cambiar ningún ajuste del proyecto ni crear variables de entorno. Durante la compilación se descarga wireproxy en una versión fija y se comprueba su huella, y el túnel hacia WARP se abre solo cuando la función recibe la primera consulta.

Si WARP dejara de estar disponible, el túnel se puede apagar con `GRABBO_WARP=0`. En ese caso el servidor sale directo y usa las cookies de una sesión de YouTube guardadas en `YT_COOKIES`. Esas cookies conviene exportarlas de una cuenta creada solo para este uso, porque Google suele cerrar la sesión al detectarla desde un servidor.

## Desarrollo local

Se requiere **Node.js 20** o superior. FFmpeg se instala como dependencia del proyecto y yt-dlp se descarga automáticamente en el primer uso.

```
git clone https://github.com/Cris223511/grabbo.git
cd grabbo
npm install
npm run dev
```

El comando `npm run dev` inicia la página con recarga automática y un servidor local que atiende las mismas rutas que en Vercel son funciones. Desde una conexión doméstica YouTube no rechaza las consultas, así que en local el túnel queda apagado y no hace falta ninguna configuración adicional.

| Comando | Qué hace |
| ------- | -------- |
| `npm run dev` | Inicia la página con recarga automática y el servidor local. |
| `npm start` | Compila la página y la sirve junto al servidor local en `http://localhost:8787`. |
| `npm run build` | Comprueba los tipos y genera la versión de producción en `dist`. |
| `npm run vendor` | Descarga wireproxy en `server/vendor`. Vercel lo ejecuta antes de compilar. |
| `npm test` | Ejecuta las pruebas automáticas. |

## Configuración

Ninguna variable es obligatoria.

| Variable | Para qué sirve |
| -------- | -------------- |
| `GRABBO_WARP` | Con `0` apaga el túnel de WARP y con `1` lo enciende fuera de Vercel. Por defecto solo se usa en Vercel. El túnel funciona únicamente en Linux de 64 bits. |
| `YT_COOKIES` | Cookies de una sesión de YouTube en formato Netscape, codificadas en base64. Solo se usan cuando el túnel está apagado. |
| `GRABBO_ORIGINS` | Direcciones adicionales desde las que se aceptan peticiones, separadas por comas. |
| `GRABBO_PORT` | Puerto del servidor local de desarrollo. El valor por defecto es `8787`. |
| `GRABBO_FFMPEG` | Ruta de un FFmpeg distinto del incluido. |

## Seguridad y privacidad

- No hay cuentas de usuario, seguimiento ni analítica.
- Los videos pasan por el servidor únicamente durante la descarga y no se almacenan.
- Las funciones solo atienden las peticiones de su propia página y rechazan las que provienen de otros sitios.
- Los enlaces se validan en la página y de nuevo en el servidor. Solo se aceptan identificadores de YouTube.
- El servidor no usa ninguna cuenta de Google. La identidad de WARP se genera en cada instancia y no contiene datos de nadie.
- wireproxy se descarga en una versión fija y se comprueba su huella antes de usarse.
- El sitio envía cabeceras de seguridad y aplica una política de contenido estricta.

## Tecnologías

| Componente | Herramienta | Uso |
| ---------- | ----------- | --- |
| Interfaz | [React 18](https://react.dev/) y [TypeScript 5](https://www.typescriptlang.org/) | La página, con tipado estricto |
| Empaquetado | [Vite 5](https://vite.dev/) | Servidor de desarrollo y compilación de producción |
| Estilos | [Tailwind CSS](https://tailwindcss.com/) | Diseño y temas claro y oscuro |
| Servidor | [Funciones de Vercel](https://vercel.com/docs/functions) sobre [Node.js](https://nodejs.org/) | Consulta y descarga, sin estado entre peticiones |
| Descarga | [yt-dlp](https://github.com/yt-dlp/yt-dlp) | Consulta a YouTube y obtención de las pistas |
| Salida a internet | [Cloudflare WARP](https://one.one.one.one/) mediante [wireproxy](https://github.com/whyvl/wireproxy) | Túnel que YouTube acepta desde los servidores de Vercel |
| Unión y conversión | [FFmpeg](https://ffmpeg.org/), mediante [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static) | Unión de imagen y sonido, y conversión de audio |
| Archivos zip | [client-zip](https://github.com/Touffy/client-zip) | Empaquetado de la lista en el navegador |
| Despliegue | [Vercel](https://vercel.com/) | La página y sus funciones |

## Estructura

| Carpeta | Contenido |
| ------- | --------- |
| `api/` | Las dos funciones de Vercel, que delegan en `server/`, y en `api/us/` su copia en Washington. |
| `server/` | Consultas, selección de calidades, descarga, túnel de WARP y servidor local de desarrollo. |
| `scripts/` | Arranque del entorno de desarrollo y descarga de wireproxy para la compilación. |
| `shared/` | Código común a la página y al servidor, con la lectura de enlaces y los tipos de la API. |
| `src/` | La página, con sus componentes, su estado y los textos en español e inglés. |
| `tests/` | Pruebas de la lectura de enlaces, de la selección de calidades, del paquete de wireproxy, de la clasificación de errores, de los reintentos y del paso de una región a otra. |

## Uso responsable

Grabbo debe usarse únicamente con contenido propio, de dominio público, con licencia libre o para el que se tenga permiso. Quien lo usa es responsable de respetar los términos del servicio de YouTube y los derechos de los autores.

## Contribuir

Los errores y las propuestas se reciben en los [issues](https://github.com/Cris223511/grabbo/issues). Para aportar código se puede abrir un *pull request*.

## Licencia

**MIT** © [Cris223511](https://github.com/Cris223511). El texto completo está en el archivo [LICENSE](LICENSE).
