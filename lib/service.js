import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, extname, join, relative, resolve, sep } from 'node:path'
import { suggestWithAi } from './ai.js'
import {
  PROVIDERS,
  PROVIDER_IDS,
  createConfigStore,
  mergeConfigPatch,
  publicConfig,
  resolvePaths,
  withEnv,
} from './config.js'
import { IMAGE_EXTENSIONS, openAISizeFor, renderImageWithProvider } from './image.js'
import { createGitSync } from './git.js'
import { NEGATIVE_BASE, buildHandoffMarkdown, buildPrompts } from './prompt.js'
import {
  PRESET_MAP,
  PROMPT_FORMATS,
  applyFieldPatch,
  defaultFields,
  normalizeBrief,
  normalizeName,
  publicFieldSchema,
  publicPresets,
} from './schema.js'
import { createStore } from './store.js'
import { AnimeCharError, clip, isoNow, isPlainObject, newId } from './util.js'

export const PLUGIN_VERSION = '1.1.1'

const DEFAULT_FORMAT_BY_PROVIDER = { placeholder: 'sd', sdwebui: 'sd', openai: 'natural' }
const MAX_SEED = 2147483647
const MAX_IMAGE_BYTES = 30 * 1024 * 1024
const MAX_NOTE = 200

function timestampSlug(date = new Date()) {
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

function safeFileName(text) {
  const cleaned = String(text || '').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '')
  return clip(cleaned || 'character', 40)
}

function asSeed(value) {
  if (value == null || value === '') return undefined
  const number = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isInteger(number) || number < 0 || number > MAX_SEED) {
    throw new AnimeCharError(`seed 必须是 0 到 ${MAX_SEED} 之间的整数。`, 'INVALID_SEED')
  }
  return number
}

export function createAnimeCharService({ ctx = null, options = {} } = {}) {
  const env = options.env || process.env
  const paths = resolvePaths(env)
  const dataPath = options.dataPath || paths.dataPath
  const configPath = options.configPath || paths.configPath
  const dataRoot = dirname(dataPath)
  const imagesDir = options.imagesDir || join(dataRoot, 'images')
  const store = createStore({ filePath: dataPath })
  const configStore = createConfigStore({ filePath: configPath })
  const autoSyncEnabled = options.autoSync !== false
  const gitSync = createGitSync({ store, configStore, dataRoot, imagesDir, env, pluginVersion: PLUGIN_VERSION })

  // 闲置同步状态：inFlight 统计正在运行的写操作 / AI / 出图，
  // 全部结束后静默 idleSeconds 秒（默认 120 秒）才把数据提交推送到 Git 仓库。
  let inFlight = 0
  let mutatingInFlight = 0
  let idleTimer = null
  let scheduleSeq = 0
  let retryAttempt = 0
  let mutationSeq = 0
  let gitDirty = false
  let activeSync = null
  let disposed = false
  let lastMutationAt = ''

  function clearIdleTimer() {
    if (idleTimer) {
      clearTimeout(idleTimer)
      idleTimer = null
    }
  }

  function scheduleIdleSync(delayMs) {
    if (!autoSyncEnabled || disposed) return
    const seq = ++scheduleSeq
    clearIdleTimer()
    if (!gitDirty) return
    Promise.resolve(configStore.read()).then(config => {
      if (seq !== scheduleSeq || disposed || !gitDirty) return
      const git = config?.git || {}
      if (!git.enabled || !git.repoUrl) {
        gitDirty = false
        return
      }
      const base = Math.max(1000, Math.round(Number(git.idleSeconds || 120) * 1000))
      const gap = delayMs != null ? Math.max(1000, Math.round(delayMs)) : base
      clearIdleTimer()
      idleTimer = setTimeout(() => {
        idleTimer = null
        void runIdleSync()
      }, gap)
      if (typeof idleTimer.unref === 'function') idleTimer.unref()
    }).catch(() => {})
  }

  function beginOp(mutating = false) {
    inFlight += 1
    if (mutating) mutatingInFlight += 1
    scheduleSeq += 1
    clearIdleTimer()
  }

  function endOp(dirty = false, mutating = false) {
    inFlight = Math.max(0, inFlight - 1)
    if (mutating) mutatingInFlight = Math.max(0, mutatingInFlight - 1)
    if (dirty) {
      gitDirty = true
      mutationSeq += 1
      lastMutationAt = isoNow()
    }
    if (inFlight === 0) scheduleIdleSync()
  }

  async function runIdleSync() {
    if (disposed || !gitDirty) return
    if (inFlight > 0) {
      scheduleIdleSync()
      return
    }
    try {
      await syncGit({ reason: 'idle' })
      retryAttempt = 0
    } catch (error) {
      const code = error?.code || ''
      if (code === 'GIT_DISABLED' || code === 'GIT_NOT_CONFIGURED') return
      if (code === 'GIT_BUSY') {
        scheduleIdleSync(15000)
        return
      }
      // 失败保留待同步标记，按指数退避重试（最长 10 分钟）。
      retryAttempt = Math.min(retryAttempt + 1, 6)
      const config = await configStore.read().catch(() => null)
      const base = Math.max(1000, Math.round(Number(config?.git?.idleSeconds || 120) * 1000))
      scheduleIdleSync(Math.min(base * (2 ** retryAttempt), 10 * 60 * 1000))
    }
  }

  // 用户在界面上继续操作时调用：把待同步数据的闲置计时重新往后推。
  function noteActivity() {
    if (!gitDirty || disposed) return { ok: true }
    if (inFlight === 0) scheduleIdleSync()
    return { ok: true }
  }

  async function buildGitStatus(config) {
    const pub = publicConfig(config, env).git
    const state = await gitSync.readState()
    return {
      ...pub,
      dir: gitSync.resolveDir(config?.git),
      // 写操作进行中（例如刚保存完还在合成返回视图）也视为待同步，界面徽标才能立即变「待同步」。
      dirty: gitDirty || mutatingInFlight > 0,
      syncing: Boolean(activeSync),
      lastMutationAt,
      lastSync: state || null,
    }
  }

  async function gitStatus() {
    const config = await configStore.read()
    return buildGitStatus(config)
  }

  async function syncGit(input = {}) {
    const body = isPlainObject(input) ? input : {}
    if (activeSync) return activeSync
    beginOp()
    const startSeq = mutationSeq
    const run = gitSync.sync({
      message: typeof body.message === 'string' ? body.message : undefined,
      reason: typeof body.reason === 'string' && body.reason ? body.reason : 'manual',
    }).then(result => {
      // 同步期间没有新的写入才清除待同步标记。
      if (mutationSeq === startSeq) {
        gitDirty = false
        retryAttempt = 0
      }
      return result
    }, error => {
      if (!['GIT_DISABLED', 'GIT_NOT_CONFIGURED'].includes(error?.code)) gitDirty = true
      throw error
    })
    activeSync = run
    try {
      return await run
    } finally {
      activeSync = null
      endOp(false)
    }
  }

  function dispose() {
    disposed = true
    scheduleSeq += 1
    clearIdleTimer()
  }

  const getLlm = () => (typeof ctx?.get === 'function' ? ctx.get('llm') : ctx?.llm)
  const getModel = () => {
    const model = typeof ctx?.get === 'function' ? ctx.get('agentDefaultModel') : ctx?.agentDefaultModel
    return model?.currentSelection?.()
  }

  function imageUrlOf(render) {
    if (!render?.file) return ''
    return `/api/animechar/image?path=${encodeURIComponent(render.file)}`
  }

  function enrich(character) {
    const prompts = buildPrompts(character)
    return {
      ...character,
      prompts,
      latestRender: character.gallery[0] || null,
      imageUrl: imageUrlOf(character.gallery[0]),
    }
  }

  function findOrThrow(data, id) {
    const character = data.characters.find(item => item.id === id)
    if (!character) {
      throw new AnimeCharError(`找不到角色：${String(id || '（未提供 ID）')}`, 'CHARACTER_NOT_FOUND', 404)
    }
    return character
  }

  async function view() {
    const data = await store.read()
    const config = await configStore.read()
    const characters = [...data.characters]
      .sort((left, right) => String(right.createdAt).localeCompare(String(left.createdAt)))
      .map(enrich)
    return {
      version: PLUGIN_VERSION,
      dataPath,
      characters,
      schema: publicFieldSchema(),
      presets: publicPresets(),
      formats: PROMPT_FORMATS.map(item => ({ ...item })),
      settings: publicConfig(config, env),
      git: await buildGitStatus(config),
    }
  }

  async function getCharacter(id) {
    const data = await store.read()
    return enrich(findOrThrow(data, id))
  }

  async function createCharacterInner(input = {}) {
    const body = isPlainObject(input) ? input : {}
    const preset = body.presetId ? PRESET_MAP.get(body.presetId) : null
    if (body.presetId && !preset) {
      throw new AnimeCharError(`未知预设：${body.presetId}。可选：${[...PRESET_MAP.keys()].join('、')}`, 'UNKNOWN_PRESET')
    }
    if (body.fields != null && !isPlainObject(body.fields)) {
      throw new AnimeCharError('fields 必须是对象。', 'INVALID_INPUT')
    }
    const base = preset ? preset.fields : defaultFields()
    const { fields } = applyFieldPatch(base, body.fields || {}, { lenient: false })
    const now = isoNow()
    const character = {
      id: newId('c'),
      name: normalizeName(body.name, preset?.name || '未命名角色'),
      brief: normalizeBrief(body.brief != null ? body.brief : (preset?.brief || '')),
      fields,
      gallery: [],
      createdAt: now,
      updatedAt: now,
    }
    await store.update(data => {
      data.characters.unshift(character)
      return character.id
    })
    return { character: enrich(character), view: await view() }
  }

  async function updateCharacterInner(input = {}) {
    const body = isPlainObject(input) ? input : {}
    if (!body.id) throw new AnimeCharError('缺少角色 ID。', 'MISSING_ID')
    if (body.fields != null && !isPlainObject(body.fields)) {
      throw new AnimeCharError('fields 必须是对象。', 'INVALID_INPUT')
    }
    const updated = await store.update(data => {
      const character = findOrThrow(data, body.id)
      if (typeof body.name === 'string' && body.name.trim()) character.name = normalizeName(body.name, character.name)
      if (typeof body.brief === 'string') character.brief = normalizeBrief(body.brief)
      if (isPlainObject(body.fields)) {
        character.fields = applyFieldPatch(character.fields, body.fields, { lenient: false }).fields
      }
      character.updatedAt = isoNow()
      return structuredClone(character)
    })
    return { character: enrich(updated), view: await view() }
  }

  async function removeCharacterInner(input = {}) {
    const id = isPlainObject(input) ? input.id : input
    if (!id) throw new AnimeCharError('缺少角色 ID。', 'MISSING_ID')
    await store.update(data => {
      const index = data.characters.findIndex(item => item.id === id)
      if (index < 0) throw new AnimeCharError(`找不到角色：${id}`, 'CHARACTER_NOT_FOUND', 404)
      data.characters.splice(index, 1)
      return id
    })
    // 角色专属的图片目录跟着一起清理；只删 imagesDir/<id>，目录校验不过就跳过。
    const target = resolve(imagesDir, String(id))
    if (target.startsWith(resolve(imagesDir) + sep)) {
      await rm(target, { recursive: true, force: true }).catch(() => {})
    }
    return { removed: id, view: await view() }
  }

  async function duplicateCharacterInner(input = {}) {
    const body = isPlainObject(input) ? input : {}
    if (!body.id) throw new AnimeCharError('缺少角色 ID。', 'MISSING_ID')
    let created = null
    await store.update(data => {
      const source = findOrThrow(data, body.id)
      const now = isoNow()
      created = {
        ...structuredClone(source),
        id: newId('c'),
        name: normalizeName(`${source.name} 副本`),
        gallery: [],
        createdAt: now,
        updatedAt: now,
      }
      data.characters.unshift(created)
      return created.id
    })
    return { character: enrich(created), view: await view() }
  }

  async function renderCharacterInner(input = {}, signal) {
    const body = isPlainObject(input) ? input : {}
    if (!body.id) throw new AnimeCharError('缺少角色 ID。', 'MISSING_ID')
    const data = await store.read()
    const character = findOrThrow(data, body.id)
    const config = withEnv(await configStore.read(), env)
    const provider = body.provider || config.provider
    if (!PROVIDER_IDS.includes(provider)) {
      throw new AnimeCharError(
        `不支持的图像提供方：${provider}。可选：${PROVIDERS.map(item => item.id).join('、')}`,
        'UNKNOWN_PROVIDER',
      )
    }
    const format = body.format || DEFAULT_FORMAT_BY_PROVIDER[provider] || 'sd'
    const prompts = buildPrompts(character)
    const promptItem = prompts.formats[format]
    if (!promptItem) {
      throw new AnimeCharError(
        `不支持的提示词格式：${format}。可选：${PROMPT_FORMATS.map(item => item.id).join('、')}`,
        'INVALID_FORMAT',
      )
    }
    const seed = asSeed(body.seed)
    const note = typeof body.note === 'string' ? clip(body.note.trim(), MAX_NOTE) : ''

    const logicalWidth = prompts.width
    const logicalHeight = prompts.height
    const result = await renderImageWithProvider({
      provider,
      config,
      prompt: promptItem.positive,
      negative: promptItem.negative || '',
      width: logicalWidth,
      height: logicalHeight,
      seed,
      character,
      signal,
    })
    const bytes = result.bytes
    if (!bytes?.length) throw new AnimeCharError('图像提供方没有返回图片数据。', 'IMAGE_RESPONSE_INVALID', 502)
    if (bytes.length > MAX_IMAGE_BYTES) {
      throw new AnimeCharError('生成的图片超过 30MB，已拒绝保存。', 'IMAGE_TOO_LARGE', 413)
    }

    let recordWidth = logicalWidth
    let recordHeight = logicalHeight
    if (provider === 'openai') {
      const [w, h] = openAISizeFor(logicalWidth, logicalHeight, config.openai.model).split('x').map(Number)
      recordWidth = w || logicalWidth
      recordHeight = h || logicalHeight
    }

    const dir = join(imagesDir, character.id)
    await mkdir(dir, { recursive: true })
    const fileName = `${timestampSlug()}-${newId('r')}.${result.ext}`
    const absoluteFile = join(dir, fileName)
    await writeFile(absoluteFile, bytes)
    const storedFile = relative(dataRoot, absoluteFile).replace(/\\/g, '/')

    const record = {
      id: newId('g'),
      file: storedFile,
      fileName,
      ext: result.ext,
      mime: result.mime,
      provider,
      model: result.model || '',
      format,
      prompt: promptItem.positive,
      negative: promptItem.negative || '',
      params: promptItem.params || {},
      width: recordWidth,
      height: recordHeight,
      seed: seed ?? -1,
      note,
      createdAt: isoNow(),
    }

    const saved = await store.update(draft => {
      const target = findOrThrow(draft, body.id)
      target.gallery.unshift(record)
      if (target.gallery.length > 60) target.gallery.length = 60
      target.updatedAt = isoNow()
      return structuredClone(record)
    })
    const updated = await getCharacter(body.id)
    return { render: { ...saved, url: imageUrlOf(saved) }, character: updated, view: await view() }
  }

  async function removeRenderInner(input = {}) {
    const body = isPlainObject(input) ? input : {}
    if (!body.id || !body.renderId) throw new AnimeCharError('缺少角色 ID 或图片 ID。', 'MISSING_ID')
    let removedFile = ''
    await store.update(data => {
      const character = findOrThrow(data, body.id)
      const index = character.gallery.findIndex(item => item.id === body.renderId)
      if (index < 0) throw new AnimeCharError(`找不到生成记录：${body.renderId}`, 'RENDER_NOT_FOUND', 404)
      const [record] = character.gallery.splice(index, 1)
      removedFile = record.file
      character.updatedAt = isoNow()
      return record.id
    })
    if (removedFile) {
      const absolute = resolve(dataRoot, removedFile)
      if (absolute.startsWith(resolve(imagesDir) + sep)) {
        await rm(absolute, { force: true }).catch(() => {})
      }
    }
    return { removed: body.renderId, view: await view() }
  }

  async function saveSettingsInner(patch = {}) {
    const current = await configStore.read()
    const next = mergeConfigPatch(current, patch)
    await configStore.write(next)
    return { settings: publicConfig(next, env), view: await view() }
  }

  async function suggestFieldsInner(input = {}, signal) {
    const body = isPlainObject(input) ? input : {}
    let currentFields = defaultFields()
    if (isPlainObject(body.fields)) {
      currentFields = applyFieldPatch(defaultFields(), body.fields, { lenient: false }).fields
    }
    const current = {
      name: normalizeName(body.name, ''),
      brief: normalizeBrief(body.brief || ''),
      fields: currentFields,
    }
    const result = await suggestWithAi({
      getLlm,
      getModel,
      idea: body.idea,
      brief: current.brief,
      current,
      signal,
    })
    return { ...result, preview: buildPrompts({ fields: result.suggestion.fields }) }
  }

  async function exportHandoff(input = {}) {
    const id = isPlainObject(input) ? input.id : input
    const character = await getCharacter(id)
    return {
      id: character.id,
      fileName: `${safeFileName(character.name)}-设定手稿.md`,
      markdown: buildHandoffMarkdown(character),
    }
  }

  // 编辑草稿时实时预览提示词，不落盘；前端用防抖调用它。
  function previewPrompts(input = {}) {
    const body = isPlainObject(input) ? input : {}
    if (body.fields != null && !isPlainObject(body.fields)) {
      throw new AnimeCharError('fields 必须是对象。', 'INVALID_INPUT')
    }
    const { fields } = applyFieldPatch(defaultFields(), body.fields || {}, { lenient: false })
    return { prompts: buildPrompts({ name: normalizeName(body.name, ''), fields }) }
  }

  // 读取生成图片：只允许 dataRoot/images 下的图片文件，拒绝 ../ 越界。
  async function resolveImageFile(relativePath) {
    if (typeof relativePath !== 'string' || !relativePath.trim()) {
      throw new AnimeCharError('缺少图片路径。', 'MISSING_PATH', 400)
    }
    const normalized = relativePath.replace(/\\/g, '/')
    const root = resolve(imagesDir)
    const absolute = resolve(dataRoot, normalized)
    if (!absolute.startsWith(root + sep)) {
      throw new AnimeCharError('非法的图片路径。', 'INVALID_PATH', 400)
    }
    const ext = extname(absolute).slice(1).toLowerCase()
    if (!IMAGE_EXTENSIONS.has(ext)) {
      throw new AnimeCharError('不支持的图片格式。', 'INVALID_PATH', 400)
    }
    let info
    try {
      info = await stat(absolute)
    } catch {
      throw new AnimeCharError('图片不存在或已被清理。', 'IMAGE_NOT_FOUND', 404)
    }
    if (!info.isFile()) throw new AnimeCharError('图片不存在或已被清理。', 'IMAGE_NOT_FOUND', 404)
    const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : `image/${ext}`
    return { filePath: absolute, mime, size: info.size }
  }

  function describeSchema() {
    const schema = publicFieldSchema()
    return {
      version: PLUGIN_VERSION,
      name: 'dsh-animechar',
      description: '二次元角色工坊：按参数设计角色、组合中英文提示词、调用图像模型生成立绘。',
      formats: PROMPT_FORMATS.map(item => ({ ...item })),
      providers: PROVIDERS.map(item => ({ ...item })),
      negativeBase: [...NEGATIVE_BASE],
      ...schema,
      presets: publicPresets(),
      fieldNotes: {
        select: '从 options 里选一个 id；也接受中文标签或英文片段',
        multi: '从 options 里选 0 到多个 id 的数组；也接受逗号分隔的文本',
        text: '自由文本，逗号分隔的英文标签会直接拼进提示词',
      },
    }
  }

  // 对外写操作统一走这里：运行期间暂停闲置同步计时，成功后标记待同步并重新计时。
  async function createCharacter(input = {}) {
    beginOp(true)
    let changed = false
    try {
      const result = await createCharacterInner(input)
      changed = true
      return result
    } finally {
      endOp(changed, true)
    }
  }

  async function updateCharacter(input = {}) {
    beginOp(true)
    let changed = false
    try {
      const result = await updateCharacterInner(input)
      changed = true
      return result
    } finally {
      endOp(changed, true)
    }
  }

  async function removeCharacter(input = {}) {
    beginOp(true)
    let changed = false
    try {
      const result = await removeCharacterInner(input)
      changed = true
      return result
    } finally {
      endOp(changed, true)
    }
  }

  async function duplicateCharacter(input = {}) {
    beginOp(true)
    let changed = false
    try {
      const result = await duplicateCharacterInner(input)
      changed = true
      return result
    } finally {
      endOp(changed, true)
    }
  }

  async function renderCharacter(input = {}, signal) {
    beginOp(true)
    let changed = false
    try {
      const result = await renderCharacterInner(input, signal)
      changed = true
      return result
    } finally {
      endOp(changed, true)
    }
  }

  async function removeRender(input = {}) {
    beginOp(true)
    let changed = false
    try {
      const result = await removeRenderInner(input)
      changed = true
      return result
    } finally {
      endOp(changed, true)
    }
  }

  async function suggestFields(input = {}, signal) {
    beginOp()
    try {
      return await suggestFieldsInner(input, signal)
    } finally {
      endOp(false)
    }
  }

  async function saveSettings(patch = {}) {
    beginOp()
    let changed = false
    let result
    try {
      const before = await configStore.read()
      result = await saveSettingsInner(patch)
      const after = await configStore.read()
      // 只有 Git 配置本身变化才需要触发一次同步（例如刚启用或换了仓库 / 分支）。
      changed = JSON.stringify(before?.git ?? null) !== JSON.stringify(after?.git ?? null)
    } finally {
      endOp(changed)
    }
    // 返回视图需要反映新的待同步状态，所以等 endOp 记好标记后再重建。
    return changed ? { ...result, view: await view() } : result
  }

  return {
    dataPath,
    configPath,
    imagesDir,
    view,
    getCharacter,
    createCharacter,
    updateCharacter,
    removeCharacter,
    duplicateCharacter,
    renderCharacter,
    removeRender,
    saveSettings,
    suggestFields,
    exportHandoff,
    previewPrompts,
    resolveImageFile,
    describeSchema,
    gitStatus,
    syncGit,
    noteActivity,
    dispose,
  }
}
