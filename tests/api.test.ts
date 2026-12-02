import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from '../src/lib/api'
import { FRAME_EVENT } from '../shared/types'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

// una respuesta de descarga que solo trae un aviso, con el mismo encuadre que arma el servidor
function framed(event: unknown): Response {
  const body = new TextEncoder().encode(JSON.stringify(event))
  const frame = new Uint8Array(5 + body.length)
  frame[0] = FRAME_EVENT
  new DataView(frame.buffer).setUint32(1, body.length)
  frame.set(body, 5)
  return new Response(frame, { status: 200 })
}

const video = (id: string) => ({ kind: 'video', video: { id, title: 't' }, listId: null })
const blocked = () => json(502, { error: 'region', detail: 'The uploader has not made this video available in your country' })

afterEach(() => vi.unstubAllGlobals())

describe('respaldo en otra región cuando youtube bloquea el país', () => {
  it('repite la consulta en la otra región y sigue usándola para descargar ese video', async () => {
    const calls: string[] = []
    const replies = [blocked(), json(200, video('aaaaaaaaaaa')), framed({ type: 'error', error: 'limit' })]
    vi.stubGlobal('fetch', async (url: string) => (calls.push(url), replies.shift()!))

    const result = await api.info('https://www.youtube.com/watch?v=aaaaaaaaaaa')
    expect(result.kind).toBe('video')
    await expect(api.download({ videoId: 'aaaaaaaaaaa', format: 'mp4', pick: 'max' }, new AbortController().signal, () => {}, () => {})).rejects.toMatchObject({ code: 'limit' })

    expect(calls[0]).toMatch(/^\/api\/info\?/)
    expect(calls[1]).toMatch(/^\/api\/us\/info\?/)
    expect(calls[2]).toMatch(/^\/api\/us\/download\?v=aaaaaaaaaaa/)
  })

  it('pasa a la otra región si el bloqueo aparece recién al descargar', async () => {
    const calls: string[] = []
    const replies = [framed({ type: 'error', error: 'region' }), framed({ type: 'error', error: 'limit' })]
    vi.stubGlobal('fetch', async (url: string) => (calls.push(url), replies.shift()!))

    await expect(api.download({ videoId: 'bbbbbbbbbbb', format: 'mp3', pick: 'max' }, new AbortController().signal, () => {}, () => {})).rejects.toMatchObject({ code: 'limit' })
    expect(calls).toHaveLength(2)
    expect(calls[0]).toMatch(/^\/api\/download\?v=bbbbbbbbbbb/)
    expect(calls[1]).toMatch(/^\/api\/us\/download\?v=bbbbbbbbbbb/)
  })

  it('no repite nada cuando el error es de otro tipo', async () => {
    const calls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => (calls.push(url), json(502, { error: 'private' })))

    await expect(api.info('https://www.youtube.com/watch?v=ccccccccccc')).rejects.toMatchObject({ code: 'private' })
    expect(calls).toHaveLength(1)
  })

  it('explica el bloqueo si las dos regiones lo tienen', async () => {
    vi.stubGlobal('fetch', async () => blocked())
    await expect(api.info('https://www.youtube.com/watch?v=ddddddddddd')).rejects.toMatchObject({ code: 'region' })
  })
})
