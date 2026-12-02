import { describe, expect, it } from 'vitest'
import { isMix, parseYouTubeLink, playlistUrl, splitLinks } from '../shared/youtube'

const ID = '7wdjKi_ZDBg'
const video = (listId: string | null = null) => ({ kind: 'video', videoId: ID, listId })

describe('parseYouTubeLink', () => {
  it('entiende las formas habituales de enlazar un video', () => {
    const links = [
      `https://www.youtube.com/watch?v=${ID}`,
      `https://www.youtube.com/watch?v=${ID}&t=614s`,
      `https://youtu.be/${ID}?si=VlUxhRWfAlGXpeqK`,
      `https://m.youtube.com/watch?feature=share&v=${ID}`,
      `https://music.youtube.com/watch?v=${ID}`,
      `https://www.youtube.com/shorts/${ID}`,
      `https://www.youtube.com/live/${ID}?si=abc`,
      `https://www.youtube.com/embed/${ID}`,
      `https://www.youtube-nocookie.com/embed/${ID}`,
      `youtube.com/watch?v=${ID}`,
      `  youtu.be/${ID}  `,
      ID,
    ]
    for (const link of links) expect(parseYouTubeLink(link), link).toEqual(video())
  })

  it('reconoce una lista de reproducción', () => {
    expect(parseYouTubeLink('https://www.youtube.com/playlist?list=PL6B3937A5D230E335')).toEqual({ kind: 'playlist', listId: 'PL6B3937A5D230E335' })
  })

  it('un video dentro de una lista conserva la lista para poder ofrecerla', () => {
    expect(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=PL6B3937A5D230E335&index=3`)).toEqual(video('PL6B3937A5D230E335'))
  })

  it('un video dentro de un mix conserva el mix para poder ofrecerlo', () => {
    expect(parseYouTubeLink(`https://www.youtube.com/watch?v=Amnl-WuJPz4&list=RDBWu5qB8rhN8&index=1`)).toEqual({ kind: 'video', videoId: 'Amnl-WuJPz4', listId: 'RDBWu5qB8rhN8' })
    expect(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=RD${ID}&start_radio=1`)).toEqual(video(`RD${ID}`))
  })

  it('un mix pedido entero viaja con el video desde el que se abre', () => {
    expect(parseYouTubeLink(playlistUrl('RDBWu5qB8rhN8', 'Amnl-WuJPz4'))).toEqual({ kind: 'playlist', listId: 'RDBWu5qB8rhN8', seed: 'Amnl-WuJPz4' })
    // sin video, youtube lo arma con el que nombra la propia lista
    expect(parseYouTubeLink('https://www.youtube.com/playlist?list=RDBWu5qB8rhN8')).toEqual({ kind: 'playlist', listId: 'RDBWu5qB8rhN8', seed: 'BWu5qB8rhN8' })
    expect(isMix('RDBWu5qB8rhN8')).toBe(true)
    expect(isMix('PL6B3937A5D230E335')).toBe(false)
  })

  it('las listas que dependen de la cuenta de quien mira no cuentan como listas', () => {
    expect(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=RDMM${ID}`)).toEqual(video())
    expect(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=TLGG${ID}`)).toEqual(video())
    expect(parseYouTubeLink('https://www.youtube.com/playlist?list=WL')).toBeNull()
  })

  it('sigue los enlaces de reenvío hasta el video', () => {
    expect(parseYouTubeLink(`https://www.youtube.com/attribution_link?u=%2Fwatch%3Fv%3D${ID}%26feature%3Dshare`)).toEqual(video())
  })

  it('rechaza lo que no es de youtube o no señala nada descargable', () => {
    const bad = [
      '',
      'hola mundo',
      'https://vimeo.com/123456789',
      `https://youtube.com.evil.example/watch?v=${ID}`,
      `https://evil.example/?u=youtube.com/watch?v=${ID}`,
      'https://www.youtube.com/watch?v=corto',
      'https://www.youtube.com/@Blender',
      'https://www.youtube.com/',
      `javascript:alert('${ID}')`,
      `ftp://youtube.com/watch?v=${ID}`,
    ]
    for (const link of bad) expect(parseYouTubeLink(link), link).toBeNull()
  })
})

describe('splitLinks', () => {
  it('separa por líneas, espacios y comas', () => {
    expect(splitLinks(' a\nb  c,d;\n\n')).toEqual(['a', 'b', 'c', 'd'])
  })
})
