import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { AnimeCharError, clip, isPlainObject } from './util.js'

export const PROVIDERS = [
  {
    id: 'placeholder',
    label: '本地占位图',
    hint: '不联网，根据参数生成一张设定卡 SVG，用来跑通「角色 → 提示词 → 出图」流程',
  },
  {
    id: 'external',
    label: '外部 AI 出图（任务队列）',
    hint: '不调用任何模型：把提示词写成任务文件（requests/pending），由外部 AI 出图后用 cli deliver 交回',
  },
  {
    id: 'sdwebui',
    label: 'Stable Diffusion WebUI / Forge',
    hint: '调用本机 /sdapi/v1/txt2img 接口，适合二次元 SD 模型，默认 http://127.0.0.1:7860',
  },
  {
    id: 'openai',
    label: 'OpenAI 兼容图像接口',
    hint: '调用 {baseUrl}/images/generations，支持 gpt-image / dall-e 及各类兼容代理（如智谱 CogView：https://open.bigmodel.cn/api/paas/v4，模型 cogview-3-flash 免费）',
  },
]

export const PROVIDER_IDS = PROVIDERS.map(item => item.id)

export function resolvePaths(env = process.env) {
  const home = (env.DSH_ANIMECHAR_HOME || '').trim() || join(homedir(), '.dsh-animechar')
  const dataPath = (env.DSH_ANIMECHAR_DATA || '').trim() || join(home, 'data.json')
  const configPath = (env.DSH_ANIMECHAR_CONFIG || '').trim() || join(home, 'config.json')
  return { home, dataPath, configPath, imagesDir: join(dirname(dataPath), 'images') }
}

export function defaultConfig() {
  return {
    provider: 'placeholder',
    openai: {
      baseUrl: 'https://api.openai.com/v1',
      model: 'gpt-image-1',
      apiKey: '',
      timeoutMs: 180000,
    },
    sdwebui: {
      baseUrl: 'http://127.0.0.1:7860',
      steps: 28,
      cfgScale: 7,
      sampler: 'DPM++ 2M Karras',
      timeoutMs: 300000,
    },
    // Git 保存：把角色 / 手稿 / 图片分类写进本地 p-deal 仓库并提交推送。
    git: {
      enabled: false,
      repoUrl: '',
      branch: 'main',
      dir: '',
      autoPush: true,
      idleSeconds: 120,
      authorName: 'dsh-animechar',
      authorEmail: 'dsh-animechar@users.noreply.local',
      token: '',
    },
  }
}

function asUrl(value, fallback, label) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) return fallback
  let parsed
  try {
    parsed = new URL(text)
  } catch {
    throw new AnimeCharError(`${label}必须是合法地址，例如 http://127.0.0.1:7860 或 https://api.openai.com/v1。`, 'INVALID_CONFIG')
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AnimeCharError(`${label}只支持 http:// 或 https:// 地址。`, 'INVALID_CONFIG')
  }
  return text.replace(/\/+$/, '')
}

function asNumber(value, fallback, min, max, label) {
  if (value == null || value === '') return fallback
  const number = typeof value === 'number' ? value : Number(String(value).trim())
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new AnimeCharError(`${label}需要在 ${min} 到 ${max} 之间。`, 'INVALID_CONFIG')
  }
  return number
}

function asText(value, fallback, max, label) {
  if (value == null) return fallback
  if (typeof value !== 'string') throw new AnimeCharError(`${label}必须是文本。`, 'INVALID_CONFIG')
  return clip(value.trim(), max) || fallback
}

function asBool(value, fallback) {
  if (typeof value === 'boolean') return value
  if (typeof value === 'number') return value !== 0
  if (typeof value === 'string') {
    const text = value.trim().toLowerCase()
    if (['true', '1', 'yes', 'on'].includes(text)) return true
    if (['false', '0', 'no', 'off', ''].includes(text)) return false
  }
  return fallback
}

// 支持 https / ssh / git@host:path / file:// 与本地路径；github:owner/repo 会补成 https 地址。
function asRepoUrl(value, fallback) {
  let text = value == null ? '' : String(value).trim()
  if (!text) return fallback
  if (/^github:/i.test(text)) text = `https://github.com/${text.slice('github:'.length)}.git`
  text = clip(text, 500)
  if (/[\s\x00-\x1f]/.test(text) || text.startsWith('-')) {
    throw new AnimeCharError('Git 仓库地址格式不正确：不能包含空白、控制字符或以 - 开头。', 'INVALID_CONFIG')
  }
  const ok = /^(https?|ssh|git|file):\/\//i.test(text)
    || /^[A-Za-z0-9._-]+@[A-Za-z0-9.-]+:[^\s]+$/.test(text)
    || /^(\/|[A-Za-z]:[\\/]|\\\\)/.test(text)
  if (!ok) {
    throw new AnimeCharError(
      'Git 仓库地址格式不正确，例如 https://github.com/you/repo.git、git@github.com:you/repo.git 或本地仓库路径。',
      'INVALID_CONFIG',
    )
  }
  return text
}

function asBranch(value, fallback = 'main') {
  if (value == null || String(value).trim() === '') return fallback
  const text = String(value).trim()
  const ok = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$/.test(text)
    && !text.includes('..')
    && !text.includes('//')
    && !text.endsWith('/')
    && !text.endsWith('.lock')
    && !text.endsWith('.')
  if (!ok) {
    throw new AnimeCharError(`Git 分支名不合法：${clip(text, 60)}。例如 main 或 release/characters。`, 'INVALID_CONFIG')
  }
  return text
}

function asEmail(value, fallback) {
  const text = asText(value, fallback, 120, 'Git 提交作者邮箱')
  if (!/^[^\s@]+@[^\s@]+$/.test(text)) {
    throw new AnimeCharError('Git 提交作者邮箱格式不正确。', 'INVALID_CONFIG')
  }
  return text
}

function asDirText(value, fallback) {
  if (value == null) return fallback
  if (typeof value !== 'string') throw new AnimeCharError('Git 本地目录必须是文本。', 'INVALID_CONFIG')
  const text = clip(value.trim(), 500)
  if (/[\x00-\x1f]/.test(text)) throw new AnimeCharError('Git 本地目录不能包含控制字符。', 'INVALID_CONFIG')
  return text
}

export function normalizeConfig(input, base) {
  const source = { ...defaultConfig(), ...(isPlainObject(base) ? base : {}) }
  const raw = isPlainObject(input) ? input : {}
  const openaiRaw = isPlainObject(raw.openai) ? raw.openai : {}
  const sdRaw = isPlainObject(raw.sdwebui) ? raw.sdwebui : {}
  const openaiBase = { ...defaultConfig().openai, ...(isPlainObject(source.openai) ? source.openai : {}) }
  const sdBase = { ...defaultConfig().sdwebui, ...(isPlainObject(source.sdwebui) ? source.sdwebui : {}) }
  const gitRaw = isPlainObject(raw.git) ? raw.git : {}
  const gitBase = { ...defaultConfig().git, ...(isPlainObject(source.git) ? source.git : {}) }
  const gitEnabled = asBool(gitRaw.enabled ?? gitBase.enabled, false)
  const gitRepoUrl = asRepoUrl(gitRaw.repoUrl ?? gitBase.repoUrl, '')
  if (gitEnabled && !gitRepoUrl) {
    throw new AnimeCharError('启用 Git 保存前需要先填写 Git 仓库地址。', 'INVALID_CONFIG')
  }
  const gitAuthorName = asText(gitRaw.authorName ?? gitBase.authorName, defaultConfig().git.authorName, 80, 'Git 提交作者名')

  const provider = PROVIDER_IDS.includes(raw.provider) ? raw.provider : source.provider
  const result = {
    provider: PROVIDER_IDS.includes(provider) ? provider : 'placeholder',
    openai: {
      baseUrl: asUrl(openaiRaw.baseUrl ?? openaiBase.baseUrl, defaultConfig().openai.baseUrl, 'OpenAI 接口地址'),
      model: asText(openaiRaw.model ?? openaiBase.model, defaultConfig().openai.model, 120, 'OpenAI 模型名'),
      apiKey: typeof openaiRaw.apiKey === 'string' ? clip(openaiRaw.apiKey.trim(), 500) : clip(String(openaiBase.apiKey || ''), 500),
      timeoutMs: asNumber(openaiRaw.timeoutMs ?? openaiBase.timeoutMs, 180000, 5000, 900000, 'OpenAI 超时时间'),
    },
    sdwebui: {
      baseUrl: asUrl(sdRaw.baseUrl ?? sdBase.baseUrl, defaultConfig().sdwebui.baseUrl, 'SD WebUI 地址'),
      steps: Math.round(asNumber(sdRaw.steps ?? sdBase.steps, 28, 1, 150, '采样步数')),
      cfgScale: asNumber(sdRaw.cfgScale ?? sdBase.cfgScale, 7, 0, 30, 'CFG 强度'),
      sampler: asText(sdRaw.sampler ?? sdBase.sampler, defaultConfig().sdwebui.sampler, 80, '采样器'),
      timeoutMs: asNumber(sdRaw.timeoutMs ?? sdBase.timeoutMs, 300000, 5000, 1800000, 'SD WebUI 超时时间'),
    },
    git: {
      enabled: gitEnabled,
      repoUrl: gitRepoUrl,
      branch: asBranch(gitRaw.branch ?? gitBase.branch),
      dir: asDirText(gitRaw.dir ?? gitBase.dir, ''),
      autoPush: asBool(gitRaw.autoPush ?? gitBase.autoPush, true),
      idleSeconds: Math.round(asNumber(gitRaw.idleSeconds ?? gitBase.idleSeconds, 120, 1, 3600, '静默同步等待秒数')),
      authorName: gitAuthorName || defaultConfig().git.authorName,
      authorEmail: asEmail(gitRaw.authorEmail ?? gitBase.authorEmail, defaultConfig().git.authorEmail),
      token: typeof gitRaw.token === 'string' ? clip(gitRaw.token.trim(), 500) : clip(String(gitBase.token || ''), 500),
    },
  }
  return result
}

// 环境变量里的密钥优先级高于配置文件，方便在 CI 或临时环境里不落盘地使用。
export function withEnv(config, env = process.env) {
  const key = (env.DSH_ANIMECHAR_IMAGE_KEY || '').trim()
  const gitToken = (env.DSH_ANIMECHAR_GIT_TOKEN || '').trim()
  if (!key && !gitToken) return config
  const next = { ...config }
  if (key) next.openai = { ...next.openai, apiKey: key }
  if (gitToken) next.git = { ...(next.git || defaultConfig().git), token: gitToken }
  return next
}

export function publicConfig(config, env = process.env) {
  const effective = withEnv(config, env)
  const key = effective.openai.apiKey || ''
  const git = effective.git || defaultConfig().git
  const gitToken = String(git.token || '')
  return {
    provider: effective.provider,
    providers: PROVIDERS.map(item => ({ ...item })),
    openai: {
      baseUrl: effective.openai.baseUrl,
      model: effective.openai.model,
      timeoutMs: effective.openai.timeoutMs,
      apiKeySet: Boolean(key),
      apiKeyHint: key ? `****${key.slice(-4)}` : '',
      apiKeyFromEnv: Boolean((env.DSH_ANIMECHAR_IMAGE_KEY || '').trim()),
    },
    sdwebui: { ...effective.sdwebui },
    git: {
      enabled: Boolean(git.enabled),
      repoUrl: git.repoUrl || '',
      branch: git.branch || 'main',
      dir: git.dir || '',
      autoPush: git.autoPush !== false,
      idleSeconds: git.idleSeconds ?? 120,
      authorName: git.authorName || 'dsh-animechar',
      authorEmail: git.authorEmail || 'dsh-animechar@users.noreply.local',
      tokenSet: Boolean(gitToken),
      tokenHint: gitToken ? `****${gitToken.slice(-4)}` : '',
      tokenFromEnv: Boolean((env.DSH_ANIMECHAR_GIT_TOKEN || '').trim()),
    },
  }
}

// 界面保存设置时：apiKey 留空 = 保持不变；clearApiKey: true = 清空；git.token 同理（clearGitToken / git.clearToken）。
export function mergeConfigPatch(current, patch) {
  const raw = isPlainObject(patch) ? patch : {}
  const next = {
    provider: raw.provider ?? current.provider,
    openai: { ...current.openai },
    sdwebui: { ...current.sdwebui },
    git: { ...(current.git || defaultConfig().git) },
  }
  if (isPlainObject(raw.openai)) {
    const { apiKey, ...rest } = raw.openai
    Object.assign(next.openai, rest)
    if (typeof apiKey === 'string' && apiKey.trim()) next.openai.apiKey = apiKey.trim()
  }
  if (raw.clearApiKey === true) next.openai.apiKey = ''
  if (isPlainObject(raw.sdwebui)) Object.assign(next.sdwebui, raw.sdwebui)
  if (isPlainObject(raw.git)) {
    const { token, clearToken, ...rest } = raw.git
    Object.assign(next.git, rest)
    if (typeof token === 'string' && token.trim()) next.git.token = token.trim()
    if (clearToken === true) next.git.token = ''
  }
  if (raw.clearGitToken === true) next.git.token = ''
  return normalizeConfig(next, current)
}

export function createConfigStore(options = {}) {
  const filePath = options.filePath || resolvePaths().configPath
  let cache = null

  async function readFromDisk() {
    let text
    try {
      text = await readFile(filePath, 'utf8')
    } catch (error) {
      if (error?.code === 'ENOENT') return defaultConfig()
      throw new AnimeCharError(`无法读取角色工坊配置：${error.message}`, 'CONFIG_READ_FAILED', 500)
    }
    if (!text.trim()) return defaultConfig()
    try {
      return normalizeConfig(JSON.parse(text))
    } catch {
      // 配置损坏就回到默认（本地占位图），角色数据不受影响。
      return defaultConfig()
    }
  }

  async function read() {
    if (!cache) cache = await readFromDisk()
    return cache
  }

  async function write(next) {
    const normalized = normalizeConfig(next)
    await mkdir(dirname(filePath), { recursive: true })
    const temp = `${filePath}.${process.pid}.tmp`
    await writeFile(temp, `${JSON.stringify(normalized, null, 2)}\n`, 'utf8')
    await rename(temp, filePath)
    cache = normalized
    return normalized
  }

  return {
    filePath,
    read,
    write,
    async reload() {
      cache = null
      return read()
    },
  }
}
