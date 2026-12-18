import { randomUUID } from 'node:crypto'

export class AnimeCharError extends Error {
  constructor(message, code = 'ANIMECHAR_ERROR', status = 400) {
    super(message)
    this.name = 'AnimeCharError'
    this.code = code
    this.status = status
  }
}

export function newId(prefix = '') {
  return prefix + randomUUID().replace(/-/g, '').slice(0, 12)
}

export function isoNow() {
  return new Date().toISOString()
}

export function clip(value, max) {
  const text = String(value ?? '')
  return text.length > max ? text.slice(0, max) : text
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export function errorMessage(error) {
  if (error instanceof Error) return error.message
  return String(error ?? '未知错误')
}
