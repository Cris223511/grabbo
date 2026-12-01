import { describe, expect, it } from 'vitest'
import { extractFromTar } from '../server/wireproxy'

// arma un tar mínimo con las entradas dadas, con la misma cabecera de 512 bytes que usa el formato real
function tar(entries: [string, string][]): Buffer {
  const parts: Buffer[] = []
  for (const [name, body] of entries) {
    const header = Buffer.alloc(512)
    header.write(name, 0, 'utf8')
    header.write(body.length.toString(8).padStart(11, '0') + '\0', 124, 'utf8')
    const data = Buffer.alloc(Math.ceil(body.length / 512) * 512)
    data.write(body, 0, 'utf8')
    parts.push(header, data)
  }
  parts.push(Buffer.alloc(1024))
  return Buffer.concat(parts)
}

describe('lectura del paquete de wireproxy', () => {
  it('encuentra el ejecutable aunque no sea la primera entrada', () => {
    const packed = tar([
      ['LICENSE', 'x'.repeat(700)],
      ['README.md', 'hola'],
      ['wireproxy', 'binario'],
    ])
    expect(extractFromTar(packed, 'wireproxy')?.toString()).toBe('binario')
  })

  it('reconoce el ejecutable dentro de una carpeta', () => {
    expect(extractFromTar(tar([['dist/wireproxy', 'abc']]), 'wireproxy')?.toString()).toBe('abc')
  })

  it('devuelve null si el paquete no lo trae', () => {
    expect(extractFromTar(tar([['otra-cosa', 'abc']]), 'wireproxy')).toBeNull()
  })
})
