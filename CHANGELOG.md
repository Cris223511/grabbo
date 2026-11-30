# Historial de cambios

Este documento recoge los cambios importantes de Grabbo, de la versión más reciente a la más antigua. Cada versión publicada tiene además su entrada en las [releases del repositorio](https://github.com/Cris223511/grabbo/releases).

El formato sigue la convención de [Keep a Changelog](https://keepachangelog.com/es/) y el versionado es [semántico](https://semver.org/lang/es/). El primer número marca los cambios mayores, el segundo las funciones nuevas y el tercero las correcciones.

## 1.0.1 (2026-11-29)

- **Título de la portada.** Pasa a decir de entrada qué hace la página: «Descarga videos de YouTube gratis y hasta en 4K». En pantallas anchas ocupa dos líneas y en móvil se reparte en renglones parejos. El subtítulo deja de repetir la misma idea y explica cómo se usa.
- **Imagen para compartir y captura de inicio.** Se vuelven a generar con el título nuevo.

## 1.0.0 (2026-11-29)

Primera versión.

- **Descarga de videos de YouTube.** Se pega un enlace y se obtiene el archivo en MP4, MKV, WebM, MP3, M4A, WAV, FLAC u Opus. Sirven los enlaces del navegador, los de compartir, los de Shorts, los incrustados y varios enlaces a la vez.
- **Solo calidades reales.** Cada video muestra las resoluciones y los bitrates que de verdad ofrece para el formato elegido, con cuadros por segundo, códec y peso aproximado. Una calidad que el video no tiene no se puede elegir.
- **Sin recodificar.** La imagen y el sonido se unen en el contenedor pedido tal como los entrega YouTube. M4A y Opus conservan la pista de audio original.
- **Listas de reproducción.** Se listan todos los videos con miniatura y duración. Cada fila se marca, se quita o se ajusta por separado, y los videos privados o eliminados se omiten con aviso.
- **Calidad general y por video.** La calidad elegida para la lista se aplica a cada video si la tiene y, si no, baja a la más alta que tenga por debajo.
- **Guardado.** Un video suelto se guarda solo al terminar. Con varios se puede guardar todo en un .zip que respeta el orden de la lista, todos seguidos o uno por uno.
- **Motor local.** Las descargas las hace un programa que corre en el equipo de quien usa Grabbo, con yt-dlp y FFmpeg. Descarga yt-dlp la primera vez, lo actualiza una vez al día, solo escucha dentro del equipo y solo acepta pedidos de la página.
- **Avance en vivo.** Porcentaje, velocidad y tiempo restante por video y de la tanda completa, con cancelación.
- **Vista previa.** Ventana con la miniatura, el reproductor de YouTube y las calidades disponibles de cada video.
- **Sesión que se conserva.** La lista de trabajo, el formato elegido y los archivos ya listos siguen ahí al recargar la página.
- **Preferencias de cookies.** Un aviso inicial y una ventana de preferencias permiten activar o retirar por separado la memoria del formato elegido y el reproductor de YouTube.
- **Interfaz.** Español e inglés, tema claro y oscuro, y diseño adaptable a móvil.
