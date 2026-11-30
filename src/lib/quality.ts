// cómo se nombra una calidad en pantalla: "1080p" con su etiqueta comercial, o los kbps de un audio.

import { codecName, formatBytes, resolutionTag } from './format'
import type { SelectOption } from '../components/Select'
import { isVideoFormat, type OutputFormat, type Quality } from '../../shared/types'

type T = (key: string, vars?: Record<string, string | number>) => string

export function qualityLabel(q: Quality, format: OutputFormat, t: T): string {
  if (isVideoFormat(format)) return `${q.value}p`
  return q.value === 0 ? t('quality.lossless') : t('quality.kbps', { value: q.value })
}

/** los datos secundarios: cuadros por segundo, códec y peso aproximado */
export function qualityDetail(q: Quality, format: OutputFormat, t: T, locale: string, withSize = true): string {
  const parts: (string | undefined | false)[] = isVideoFormat(format)
    ? [!!q.fps && q.fps > 30 && t('quality.fps', { value: q.fps }), codecName(q.codec), q.hdr && 'HDR']
    : [q.native && t('quality.original')]
  if (withSize && q.size) parts.push(formatBytes(q.size, locale))
  return parts.filter(Boolean).join(' · ')
}

export function qualityOption(q: Quality, format: OutputFormat, t: T, locale: string): SelectOption<number> {
  return {
    value: q.value,
    label: qualityLabel(q, format, t),
    tag: isVideoFormat(format) ? resolutionTag(q.value) : undefined,
    detail: qualityDetail(q, format, t, locale),
  }
}
