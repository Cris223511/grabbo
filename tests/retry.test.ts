import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import type * as Ytdlp from '../server/ytdlp'

// el túnel solo se enciende en vercel, así que se fuerza antes de cargar el módulo para probar los reintentos
let ytdlp: typeof Ytdlp

beforeAll(async () => {
  vi.stubEnv('GRABBO_WARP', '1')
  vi.resetModules()
  vi.spyOn(console, 'warn').mockImplementation(() => undefined)
  ytdlp = await import('../server/ytdlp')
})

afterAll(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const fail = (code: Ytdlp.ServerError['code']) => new ytdlp.ServerError(code)

describe('reintentos por otra salida de warp', () => {
  it('repite lo que puede ser pasajero', () => {
    for (const code of ['bot', 'network', 'noFormat', 'unknown'] as const) expect(ytdlp.retryThroughTunnel(fail(code), 30000, 1)).toBe(true)
  })

  it('repite aunque el túnel no haya llegado a abrirse', () => {
    expect(ytdlp.retryThroughTunnel(fail('bot'), null, 1)).toBe(true)
  })

  it('no repite lo que no cambia con otra ip', () => {
    for (const code of ['private', 'unavailable', 'age', 'members', 'live', 'region', 'ffmpeg', 'limit'] as const) expect(ytdlp.retryThroughTunnel(fail(code), 30000, 1)).toBe(false)
  })

  it('se detiene al agotar los intentos', () => {
    expect(ytdlp.retryThroughTunnel(fail('bot'), 30000, ytdlp.RETRIES)).toBe(true)
    expect(ytdlp.retryThroughTunnel(fail('bot'), 30000, ytdlp.RETRIES + 1)).toBe(false)
  })
})
