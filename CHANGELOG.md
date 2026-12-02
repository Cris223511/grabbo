# Historial de cambios

Este documento recoge los cambios importantes de Grabbo, de la versión más reciente a la más antigua. Cada versión publicada tiene además su entrada en las [releases del repositorio](https://github.com/Cris223511/grabbo/releases).

El formato sigue la convención de [Keep a Changelog](https://keepachangelog.com/es/) y el versionado es [semántico](https://semver.org/lang/es/). El primer número marca los cambios mayores, el segundo las funciones nuevas y el tercero las correcciones.

## 2.3.0 (2026-12-01)

- **Mix de YouTube.** Un video que se abre desde un Mix ofrece traer el resto de esa lista. Como YouTube la sigue alargando sin fin, se toman los primeros 50 videos. Antes, de un Mix solo se tomaba el video.
- **Aviso de lista.** El aviso para traer la lista completa de un video no aparecía desde la versión 1.0.0, porque la página consultaba el video sin su lista. Ahora la lista se toma del enlace pegado y el aviso aparece.
- **Pegar no busca solo.** Pegar un enlace, con el teclado o con el botón del portapapeles, solo llena el campo. La búsqueda empieza con el botón Buscar o con Enter.

## 2.2.3 (2026-12-01)

- **Más reintentos en el servidor.** Además del rechazo de YouTube y de los cortes de red, se repiten con otra identidad de WARP los videos que llegan sin formatos y los errores que yt-dlp no sabe nombrar. YouTube a veces entrega a una sesión solo formatos cifrados, y con otra ip el mismo video sale bien.
- **Otra región ante cualquier fallo pasajero.** Si el servidor agota sus intentos, la página repite la consulta o la descarga en la otra región, que sale por otro país y con otras ip. Antes solo lo hacía con los bloqueos por país. Un video privado, eliminado o con restricción de edad no se repite, y tampoco una descarga cancelada o cortada por tiempo.
- **Pruebas.** Se agregan las de los reintentos del servidor y las del paso de una región a otra.

## 2.2.2 (2026-12-01)

- **Funciones en São Paulo.** Las funciones corrían en Washington, así que WARP salía por Estados Unidos y YouTube aplicaba los bloqueos de ese país. Ahora corren en São Paulo, más cerca de quienes usan la página en Latinoamérica.
- **Respaldo en Washington.** En `api/us/` hay una copia de las dos funciones que corre en Washington. Si YouTube bloquea un video en Brasil, la página repite la consulta y la descarga en esa copia.
- **Bloqueo por país reconocido.** El aviso «The uploader has not made this video available in your country» llegaba a la página como un error desconocido. Ahora se reconoce como bloqueo por país, y el mensaje aclara que se trata del país del servidor.

## 2.2.1 (2026-12-01)

- **Reintento con otra identidad.** YouTube rechaza de vez en cuando la IP de salida de una identidad de WARP, en torno a una consulta de cada cuarenta. Cuando ocurre, el servidor pide a Cloudflare una identidad nueva y repite la consulta o la descarga, hasta dos veces, sin que la página muestre el error.
- **Registro de los reintentos.** Cada cambio de túnel o de identidad queda anotado en el registro de la función, para saber cada cuánto ocurre.

## 2.2.0 (2026-12-01)

- **Sin cookies.** El servidor ya no depende de la sesión de una cuenta de Google. Las consultas y las descargas salen por WARP, la red gratuita de Cloudflare, que YouTube acepta. Las cookies de una cuenta nueva duraban menos de un día antes de que Google cerrara la sesión.
- **Túnel en cada función.** Cada instancia registra su propia identidad en WARP y abre el túnel con wireproxy. Antes de cada consulta se comprueba que el túnel lleve tráfico, y si no responde se abre otro con un punto de entrada distinto.
- **Descargas más rápidas.** Por el túnel los archivos llegan unas tres veces más rápido que con las cookies. Un video de 4 minutos en 1080p tarda unos 30 segundos.
- **wireproxy en la compilación.** El ejecutable se descarga en una versión fija, se comprueba su huella y viaja dentro de las funciones. Si no se puede obtener, la compilación se detiene.
- **Plan b.** Con `GRABBO_WARP=0` el túnel se apaga y el servidor vuelve a usar las cookies de `YT_COOKIES`, si existen.

## 2.1.3 (2026-11-30)

- **Título de la portada.** El brillo de la palabra «gratis» se repite cada 2,6 segundos, en lugar de cada 3,6.

## 2.1.2 (2026-11-29)

- **Título de la portada.** La palabra «gratis» salta una sola vez al cargar la página. El brillo que la recorre se sigue repitiendo.

## 2.1.1 (2026-11-29)

- **Título de la portada.** La palabra «gratis» muestra un brillo que la recorre de izquierda a derecha.
- **README.** Se reescribe en español y en inglés con una redacción más formal, y las características pasan al inicio del documento.
- **Capturas.** Se actualizan con el tirador para reordenar, la calidad inicial de 1080p y los textos vigentes.
- **Portada.** El tercer punto indica que no hay que instalar programas ni crear una cuenta.

## 2.1.0 (2026-11-29)

- **Orden de la lista.** Cada fila tiene un tirador para arrastrarla a otra posición, o moverla con las flechas arriba y abajo. El zip numera los archivos en ese orden.
- **1080p de entrada.** La calidad con la que se parte es 1080p en MP4, y no la máxima. Un video que no llega a 1080p usa la más alta que tenga. La máxima sigue a un clic.
- **Aviso de cookies.** Ocupa el mismo ancho que el contenido de la cabecera y del pie, y queda alineado con ellos.
- **Texto bajo el campo del enlace.** Deja de enumerar los tipos de enlace y cuenta algo que no se ve a simple vista: se pueden pegar varios a la vez.

## 2.0.0 (2026-11-29)

Grabbo deja de necesitar un programa en el equipo. Ahora se pega el enlace y se descarga, sin instalar nada.

- **Todo en la página.** Las descargas las hacen dos funciones de servidor publicadas junto al sitio. Desaparecen el motor local, su indicador en la cabecera, la ventana que explicaba cómo encenderlo y su sección.
- **Una sola respuesta por descarga.** El avance y el archivo llegan por el mismo canal, y la página los separa. Así funciona en un servidor que no guarda nada entre pedidos.
- **Archivos pesados sin pasar por el disco.** Cuando un video no cabe en el servidor, la imagen va directo de YouTube al navegador mientras se une con el sonido. Con eso se pueden bajar videos en 4K de varios cientos de megas.
- **Zip en el navegador.** La lista completa se empaqueta en la propia página, con los archivos numerados en el orden de la lista.
- **FFmpeg incluido.** Viene como dependencia del proyecto y ya no hay que instalarlo aparte.
- **Sesión.** Al recargar se conservan la lista y lo elegido en cada video. Los archivos ya descargados viven en la pestaña y hay que guardarlos antes de recargar.
- **Tipografía propia.** Los títulos pasan a Archivo, un poco ensanchada, y el texto a Onest. Con eso Grabbo deja de compartir letra con Squeezo.
- **Título de la portada.** Se ajusta a la letra nueva: dos líneas en pantallas anchas y renglones parejos en móvil, sin palabras sueltas.
- **Correcciones.** Elegir un formato desde su tarjeta ya no mueve la página hacia arriba.
- **Capturas del README e imagen para compartir.** Se vuelven a tomar con el aspecto actual.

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
