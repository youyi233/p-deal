import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { applyFieldPatch, defaultFields, normalizeBrief, normalizeName } from './schema.js'
import { AnimeCharError, clip, isoNow, isPlainObject, newId } from './util.js'

const LOCK_STALE_MS = 15000
const LOCK_WAIT_MS = 4000
const LOCK_RETRY_MS = 40
const MAX_GALLERY = 60

export function emptyData() {
  return { version: 1, characters: [], updatedAt: '' }
}

function normalizeRender(raw) {
  if (!isPlainObject(raw)) return null
  const id = typeof raw.id === 'string' && raw.id ? raw.id : newId('r')
  const file = typeof raw.file === 'string' ? raw.file.trim() : ''
  if (!file) return null
  const width = Number.isFinite(Number(raw.width)) ? Math.round(Number(raw.width)) : 0
  const height = Number.isFinite(Number(raw.height)) ? Math.round(Number(raw.height)) : 0
  const seed = Number.isFinite(Number(raw.seed)) ? Math.round(Number(raw.seed)) : -1
  return {
    id,
    file: clip(file, 300),
    fileName: typeof raw.fileName === 'string' ? clip(raw.fileName, 200) : '',
    ext: typeof raw.ext === 'string' ? raw.ext : 'png',
    mime: typeof raw.mime === 'string' ? raw.mime : 'image/png',
    provider: typeof raw.provider === 'string' ? raw.provider : 'placeholder',
    model: typeof raw.model === 'string' ? clip(raw.model, 120) : '',
    format: typeof raw.format === 'string' ? raw.format : 'sd',
    prompt: typeof raw.prompt === 'string' ? clip(raw.prompt, 8000) : '',
    negative: typeof raw.negative === 'string' ? clip(raw.negative, 4000) : '',
    params: isPlainObject(raw.params) ? raw.params : {},
    width,
    height,
    seed,
    note: typeof raw.note === 'string' ? clip(raw.note, 200) : '',
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : isoNow(),
  }
}

function normalizeGallery(list) {
  if (!Array.isArray(list)) return []
  const result = []
  const seen = new Set()
  for (const item of list) {
    const render = normalizeRender(item)
    if (!render || seen.has(render.id)) continue
    seen.add(render.id)
    result.push(render)
    if (result.length >= MAX_GALLERY) break
  }
  return result
}

export function normalizeCharacter(raw) {
  if (!isPlainObject(raw)) return null
  const now = isoNow()
  const fields = applyFieldPatch(defaultFields(), isPlainObject(raw.fields) ? raw.fields : {}, { lenient: true }).fields
  const character = {
    id: typeof raw.id === 'string' && raw.id ? raw.id : newId('c'),
    name: normalizeName(raw.name),
    brief: normalizeBrief(raw.brief),
    fields,
    // 新生成放在最前面，界面默认展示 gallery[0]。
    gallery: normalizeGallery(raw.gallery),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
  }
  return character
}

export function normalizeData(raw) {
  const data = emptyData()
  if (!isPlainObject(raw)) return data
  data.updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : ''
  if (Array.isArray(raw.characters)) {
    const seen = new Set()
    for (const item of raw.characters) {
      const character = normalizeCharacter(item)
      if (!character || seen.has(character.id)) continue
      seen.add(character.id)
      data.characters.push(character)
    }
  }
  return data
}

async function sleep(ms) {
  await new Promise(resolve => setTimeout(resolve, ms))
}

// 插件进程与外部 CLI 可能同时写同一个 JSON：进程内用队列串行，跨进程用锁文件互斥。
async function acquireLock(lockPath) {
  const deadline = Date.now() + LOCK_WAIT_MS
  for (;;) {
    try {
      const handle = await open(lockPath, 'wx')
      await handle.writeFile(`${process.pid} ${Date.now()}\n`, 'utf8')
      await handle.close()
      return
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error
      try {
        const info = await stat(lockPath)
        if (Date.now() - info.mtimeMs > LOCK_STALE_MS) {
          await unlink(lockPath).catch(() => {})
          continue
        }
      } catch {
        continue
      }
      if (Date.now() >= deadline) {
        throw new AnimeCharError('角色数据正被另一个进程写入，请稍后重试。', 'DATA_BUSY', 503)
      }
      await sleep(LOCK_RETRY_MS)
    }
  }
}

export function createStore(options = {}) {
  const filePath = options.filePath
  if (!filePath) throw new AnimeCharError('缺少数据文件路径。', 'STORE_PATH_REQUIRED', 500)
  const lockPath = `${filePath}.lock`
  let queue = Promise.resolve()

  async function readUnlocked() {
    let text
    try {
      text = await readFile(filePath, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return emptyData()
      throw new AnimeCharError(`无法读取角色数据：${error.message}`, 'DATA_READ_FAILED', 500)
    }
    if (!text.trim()) return emptyData()
    let parsed
    try {
      parsed = JSON.parse(text)
    } catch (error) {
      throw new AnimeCharError(
        `角色数据文件不是有效的 JSON（${filePath}）：${error.message}。请先备份并修复该文件。`,
        'DATA_INVALID',
        500,
      )
    }
    return normalizeData(parsed)
  }

  async function writeUnlocked(data) {
    await mkdir(dirname(filePath), { recursive: true })
    const temp = `${filePath}.${process.pid}.${Date.now()}.tmp`
    await writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
    await rename(temp, filePath)
  }

  async function read() {
    // 等排在前面的写操作落盘，避免读到写了一半的旧文件。
    await queue.catch(() => {})
    return readUnlocked()
  }

  function update(mutator) {
    const task = queue.then(async () => {
      await mkdir(dirname(filePath), { recursive: true })
      await acquireLock(lockPath)
      try {
        const data = await readUnlocked()
        const draft = structuredClone(data)
        const result = await mutator(draft)
        draft.updatedAt = isoNow()
        await writeUnlocked(draft)
        return result
      } finally {
        await unlink(lockPath).catch(() => {})
      }
    })
    queue = task.then(() => undefined, () => undefined)
    return task
  }

  return { filePath, read, update }
}
