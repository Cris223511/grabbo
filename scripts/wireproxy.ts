// paso previo a la compilación en vercel: deja wireproxy dentro del proyecto para que viaje con las funciones.
// si no se puede obtener, la compilación se detiene, porque sin túnel youtube rechazaría casi todas las consultas.

import { downloadWireproxy, VENDORED } from '../server/wireproxy.js'

await downloadWireproxy(VENDORED)
console.log(`wireproxy listo en ${VENDORED}`)
