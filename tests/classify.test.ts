import { describe, expect, it } from 'vitest'
import { classify } from '../server/ytdlp'

// mensajes reales de yt-dlp, copiados tal como los devuelve, para que el código no dependa de cómo se escriban aquí
const error = (message: string) => `[debug] algo previo\nERROR: [youtube] A23C8t5y3-s: ${message}`

describe('clasificación de los errores de yt-dlp', () => {
  it('reconoce el bloqueo por país cuando lo decide quien subió el video', () => {
    expect(classify(error('The uploader has not made this video available in your country')).code).toBe('region')
  })

  it('reconoce el bloqueo por país en sus otras formas', () => {
    expect(classify(error('This video is not available in your country')).code).toBe('region')
    expect(classify(error('Who uploaded this video has blocked it in your country on copyright grounds')).code).toBe('region')
  })

  it('distingue el rechazo de youtube de un video que no existe', () => {
    expect(classify(error("Sign in to confirm you're not a bot. Use --cookies-from-browser")).code).toBe('bot')
    expect(classify(error('Video unavailable. This video has been removed by the uploader')).code).toBe('unavailable')
  })

  it('deja como desconocido lo que no sabe explicar', () => {
    expect(classify(error('algo que nunca pasó')).code).toBe('unknown')
  })
})
