export const REPO_URL = 'https://github.com/Cris223511/grabbo'

/** dirección pública del sitio */
export const SITE_URL = 'https://grabbo-gold.vercel.app'

/** dirección del motor en este equipo. si la página la sirve el propio motor, se le habla sin salir de ella */
export const ENGINE_PORT = 8787
export const ENGINE_URL =
  typeof location !== 'undefined' && location.port === String(ENGINE_PORT) && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
    ? ''
    : `http://127.0.0.1:${ENGINE_PORT}`
