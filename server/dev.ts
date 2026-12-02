// servidor local para desarrollar: atiende las mismas rutas que en vercel son funciones
// y, si el proyecto ya está compilado, también sirve la página.

import { createReadStream } from 'node:fs'
import fs from 'node:fs/promises'
import http from 'node:http'
import path from 'node:path'
import { handleDownload, handleInfo } from './http.js'

const PORT = Number(process.env.GRABBO_PORT) || 8787
const DIST = path.join(process.cwd(), 'dist')

const MIME: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  json: 'application/json; charset=utf-8',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  ico: 'image/x-icon',
  woff2: 'font/woff2',
  txt: 'text/plain; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
}

http
  .createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://local').pathname)
    // en vercel /api/us/ corre en otra región, y en el equipo propio ambas rutas salen por la misma conexión
    if (pathname === '/api/info' || pathname === '/api/us/info') return handleInfo(req, res)
    if (pathname === '/api/download' || pathname === '/api/us/download') return handleDownload(req, res)

    // cualquier ruta que no sea un archivo cae en la página, que es una sola
    const wanted = path.join(DIST, path.normalize(pathname))
    const isFile = wanted.startsWith(DIST) && (await fs.stat(wanted).then((s) => s.isFile(), () => false))
    const file = isFile ? wanted : path.join(DIST, 'index.html')
    const ext = path.extname(file).slice(1)
    createReadStream(file)
      .on('error', () => {
        res.writeHead(404, { 'Content-Type': MIME.txt })
        res.end('falta compilar la página: npm run build')
      })
      .on('open', () => res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' }))
      .pipe(res)
  })
  .listen(PORT, '127.0.0.1', () => console.log(`  grabbo en http://localhost:${PORT}`))
