// salida a internet por warp, la red gratuita de cloudflare. youtube rechaza a las ip de los centros de datos
// como los de vercel, pero deja pasar las de warp, así que el servidor consulta y descarga a través de ese túnel
// y no necesita las cookies de ninguna cuenta. el túnel lo levanta wireproxy, que habla wireguard sin permisos
// especiales y ofrece un proxy socks local que yt-dlp sabe usar.

import { spawn, type ChildProcess } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { BIN_DIR, USE_WARP } from './config.js'
import { downloadWireproxy, VENDORED } from './wireproxy.js'

const WIREPROXY = path.join(BIN_DIR, 'wireproxy')
const CONF = path.join(BIN_DIR, 'warp.conf')

// puntos de entrada de warp. si el primero no responde desde la región de la función, se prueba el siguiente
const ENDPOINTS = ['162.159.192.1:2408', '162.159.192.5:2408', '162.159.195.1:2408', 'engage.cloudflareclient.com:2408', '162.159.192.1:500']

type Identity = { privateKey: string; peerKey: string; address: string }

let identity: Identity | null = null
let tunnel: { proc: ChildProcess; port: number } | null = null
let pending: Promise<void> | null = null
let installed: Promise<void> | null = null

const exists = (p: string) =>
  fs.access(p).then(
    () => true,
    () => false,
  )

/**
 * la carpeta de la función es de solo lectura y no conserva el permiso de ejecución, así que el ejecutable se
 * copia a la carpeta temporal. si la compilación no lo dejó, se intenta bajarlo en ese momento
 */
async function installWireproxy(): Promise<void> {
  if (await exists(WIREPROXY)) return
  if (await exists(VENDORED)) {
    await fs.mkdir(BIN_DIR, { recursive: true })
    await fs.copyFile(VENDORED, WIREPROXY)
    await fs.chmod(WIREPROXY, 0o755)
  } else await downloadWireproxy(WIREPROXY)
}

const toBase64 = (b64url: string) => Buffer.from(b64url, 'base64url').toString('base64')

/**
 * pide a cloudflare una identidad nueva, del mismo modo que lo hace su aplicación al instalarse. no lleva
 * datos de nadie: solo una clave pública generada aquí. cada instancia de la función usa la suya
 */
async function register(): Promise<Identity> {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('x25519')
  const res = await fetch('https://api.cloudflareclient.com/v0a1922/reg', {
    method: 'POST',
    headers: { 'User-Agent': 'okhttp/3.12.1', 'CF-Client-Version': 'a-6.3-1922', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      key: toBase64(publicKey.export({ format: 'jwk' }).x!),
      install_id: '',
      fcm_token: '',
      tos: new Date().toISOString(),
      model: 'PC',
      type: 'Android',
      locale: 'en_US',
    }),
  })
  if (!res.ok) throw new Error(`cloudflare no aceptó el registro (${res.status})`)
  const data = (await res.json()) as { config: { peers: { public_key: string }[]; interface: { addresses: { v4: string } } } }
  return {
    privateKey: toBase64(privateKey.export({ format: 'jwk' }).d!),
    peerKey: data.config.peers[0].public_key,
    address: data.config.interface.addresses.v4,
  }
}

/**
 * confirma que el túnel de verdad lleva tráfico pidiendo al proxy una conexión hasta 1.1.1.1. tener el puerto
 * abierto no alcanza, porque vercel congela la función entre pedidos y al despertar el túnel puede haber muerto
 */
function carries(port: number, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1')
    let greeted = false
    const finish = (ok: boolean) => {
      clearTimeout(timer)
      socket.destroy()
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), ms)
    socket.on('error', () => finish(false))
    socket.on('connect', () => socket.write(Buffer.from([5, 1, 0])))
    socket.on('data', (d: Buffer) => {
      if (greeted) return finish(d[1] === 0)
      greeted = true
      socket.write(Buffer.from([5, 1, 0, 1, 1, 1, 1, 1, 0, 80]))
    })
  })
}

function listening(port: number, ms: number): Promise<boolean> {
  const until = Date.now() + ms
  return new Promise((resolve) => {
    const attempt = () => {
      const socket = net.connect(port, '127.0.0.1')
      socket.on('connect', () => {
        socket.destroy()
        resolve(true)
      })
      socket.on('error', () => {
        socket.destroy()
        if (Date.now() > until) resolve(false)
        else setTimeout(attempt, 100)
      })
    }
    attempt()
  })
}

function close(): void {
  tunnel?.proc.kill('SIGKILL')
  tunnel = null
}

async function open(endpoint: string): Promise<boolean> {
  identity ??= await register()
  // cada túnel escucha en un puerto propio, así uno que tarda en morir no estorba al siguiente
  const port = 20000 + Math.floor(Math.random() * 40000)
  await fs.writeFile(
    CONF,
    [
      '[Interface]',
      `Address = ${identity.address}/32`,
      `PrivateKey = ${identity.privateKey}`,
      'DNS = 1.1.1.1',
      'MTU = 1280',
      '',
      '[Peer]',
      `PublicKey = ${identity.peerKey}`,
      'AllowedIPs = 0.0.0.0/0',
      `Endpoint = ${endpoint}`,
      '',
      '[Socks5]',
      `BindAddress = 127.0.0.1:${port}`,
      '',
    ].join('\n'),
  )
  const proc = spawn(WIREPROXY, ['-s', '-c', CONF], { stdio: 'ignore' })
  proc.on('error', () => undefined)
  tunnel = { proc, port }
  if ((await listening(port, 5000)) && (await carries(port, 4000))) return true
  close()
  return false
}

async function prepare(): Promise<void> {
  if (tunnel && (await carries(tunnel.port, 3000))) return
  close()
  await (installed ??= installWireproxy().catch((e) => {
    installed = null
    throw e
  }))
  for (const endpoint of ENDPOINTS) if (await open(endpoint)) return
  // si ningún punto de entrada responde, la identidad pudo quedar inválida y se pide otra para el próximo intento
  identity = null
  throw new Error('ningún punto de entrada de warp respondió')
}

/**
 * deja el túnel listo antes de cada llamada a youtube. si falla, el servidor sale directo, que es como
 * funcionaba antes, y el error de youtube que llegue se explica igual que siempre
 */
export async function ensureTunnel(): Promise<void> {
  if (!USE_WARP) return
  // los pedidos que llegan a la vez esperan la misma comprobación en lugar de abrir un túnel cada uno
  pending ??= prepare()
    .catch((e) => console.error('warp:', e instanceof Error ? e.message : e))
    .finally(() => {
      pending = null
    })
  await pending
}

/** argumentos para que yt-dlp salga por el túnel, o nada si no hay túnel abierto */
export function proxyArgs(): string[] {
  return tunnel ? ['--proxy', `socks5://127.0.0.1:${tunnel.port}`] : []
}

/** puerto del túnel abierto en este momento. sirve para saber, cuando algo falla, por cuál túnel salió */
export function tunnelPort(): number | null {
  return tunnel?.port ?? null
}

/**
 * descarta el túnel por el que salió un pedido que falló, para que el reintento abra otro. si ese túnel ya fue
 * reemplazado por otro pedido, no se toca el nuevo. con renew se pide además otra identidad a cloudflare, porque
 * youtube a veces rechaza la ip de salida de una identidad y la siguiente suele salir por otra
 */
export function dropTunnel(port: number | null, renew = false): void {
  if (port === null || tunnel?.port !== port) return
  close()
  if (renew) identity = null
}
