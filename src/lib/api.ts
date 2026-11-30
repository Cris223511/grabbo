// conversación con el motor que corre en este equipo. cualquier fallo se convierte en un código
// que la interfaz sabe explicar, y "offline" significa que el motor no respondió.

import { ENGINE_URL } from '../config/site'
import type { ErrorCode, Health, JobRequest, JobStatus, PlaylistInfo, VideoInfo } from '../../shared/types'

export type FailCode = ErrorCode | 'offline'

export class ApiFailure extends Error {
  constructor(
    public code: FailCode,
    public detail = '',
  ) {
    super(code)
  }
}

export type InfoResult = { kind: 'video'; video: VideoInfo; listId: string | null } | { kind: 'playlist'; playlist: PlaylistInfo }

async function call<T>(path: string, init?: RequestInit & { timeout?: number }): Promise<T> {
  let res: Response
  try {
    res = await fetch(ENGINE_URL + path, {
      ...init,
      headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
      signal: AbortSignal.timeout(init?.timeout ?? 120_000),
    })
  } catch {
    throw new ApiFailure('offline')
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: ErrorCode; detail?: string }) | null
  if (!res.ok || !data) throw new ApiFailure(data?.error ?? 'unknown', data?.detail)
  return data
}

const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })

export const api = {
  health: () => call<Health>('/api/health', { timeout: 2500 }),
  info: (url: string) => call<InfoResult>('/api/info', post({ url })),
  createJob: (req: JobRequest) => call<JobStatus>('/api/jobs', post(req)),
  jobs: (ids: string[]) => call<{ jobs: JobStatus[] }>(`/api/jobs?ids=${ids.join(',')}`, { timeout: 8000 }),
  cancel: (id: string) => call<{ ok: true }>(`/api/jobs/${id}`, { method: 'DELETE', timeout: 8000 }).catch(() => undefined),
  fileUrl: (id: string) => `${ENGINE_URL}/api/jobs/${id}/file`,
  zipUrl: (ids: string[], name: string, numbered: boolean) =>
    `${ENGINE_URL}/api/zip?ids=${ids.join(',')}&name=${encodeURIComponent(name)}${numbered ? '&numbered=1' : ''}`,
}

/** el navegador guarda el archivo por su cuenta, sin que pase por la memoria de la página */
export function saveUrl(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.rel = 'noopener'
  a.download = ''
  document.body.appendChild(a)
  a.click()
  a.remove()
}
