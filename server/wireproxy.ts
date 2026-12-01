// obtención de wireproxy, el programa que levanta el túnel de warp. se descarga durante la compilación en
// vercel y viaja dentro de la función, porque bajarlo de github en cada arranque falla de vez en cuando.

import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'

// versión fija y con su huella publicada, para no ejecutar nada distinto de lo que se revisó
const URL_LINUX = 'https://github.com/whyvl/wireproxy/releases/download/v1.1.3/wireproxy_linux_amd64.tar.gz'
const SHA256 = 'e88c1d090740373fc606c1bafd81d9a5eadc642cce5667616e20e9d7a444f51c'

/** lugar donde la compilación deja el ejecutable. en vercel las funciones corren con el proyecto como carpeta actual */
export const VENDORED = path.join(process.cwd(), 'server', 'vendor', 'wireproxy')

/** el paquete trae un tar comprimido, y de ahí solo interesa el ejecutable */
export function extractFromTar(tar: Buffer, wanted: string): Buffer | null {
  let at = 0
  while (at + 512 <= tar.length) {
    const name = tar.toString('utf8', at, at + 100).replace(/\0.*$/s, '')
    if (!name) return null
    const size = parseInt(tar.toString('utf8', at + 124, at + 136).replace(/\0.*$/s, '').trim(), 8) || 0
    const start = at + 512
    if (path.posix.basename(name) === wanted) return tar.subarray(start, start + size)
    at = start + Math.ceil(size / 512) * 512
  }
  return null
}

/** baja el paquete, comprueba su huella y deja el ejecutable en el destino. github a veces corta, por eso insiste */
export async function downloadWireproxy(dest: string): Promise<void> {
  let lastError: unknown = null
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(URL_LINUX, { redirect: 'follow' })
      if (!res.ok) throw new Error(`github respondió ${res.status}`)
      const packed = Buffer.from(await res.arrayBuffer())
      if (crypto.createHash('sha256').update(packed).digest('hex') !== SHA256) throw new Error('la huella no coincide con la esperada')
      const binary = extractFromTar(gunzipSync(packed), 'wireproxy')
      if (!binary) throw new Error('el paquete no trae el ejecutable')
      await fs.mkdir(path.dirname(dest), { recursive: true })
      const partial = `${dest}.${process.pid}.parcial`
      await fs.writeFile(partial, binary, { mode: 0o755 })
      await fs.rename(partial, dest)
      return
    } catch (e) {
      lastError = e
      await new Promise((r) => setTimeout(r, attempt * 1500))
    }
  }
  throw new Error(`no se pudo obtener wireproxy: ${lastError instanceof Error ? lastError.message : lastError}`)
}
