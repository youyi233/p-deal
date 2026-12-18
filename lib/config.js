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
    id: 'sdwebui',
    label: 'Stable Diffusion WebUI / Forge',
    hint: '调用本机 /sdapi/v1/txt2img 接口，适合二次元 SD 模型，默认 http://127.0.0.1:7860',
  },
  {
    id: 'openai',
    label: 'OpenAI 兼容图像接口',
    hint: '调用 {baseUrl}/images/generations，支持 gpt-image / dall-e 及各类兼容代理',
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

export function normalizeConfig(input, base) {
  const source = { ...defaultConfig(), ...(isPlainObject(base) ? base : {}) }
  const raw = isPlainObject(input) ? input : {}
  const openaiRaw = isPlainObject(raw.openai) ? raw.openai : {}
  const sdRaw = isPlainObject(raw.sdwebui) ? raw.sdwebui : {}
  const openaiBase = { ...defaultConfig().openai, ...(isPlainObject(source.openai) ? source.openai : {}) }
  const sdBase = { ...defaultConfig().sdwebui, ...(isPlainObject(source.sdwebui) ? source.sdwebui : {}) }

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
  }
  return result
}

// 环境变量里的密钥优先级高于配置文件，方便在 CI 或临时环境里不落盘地使用。
export function withEnv(config, env = process.env) {
  const key = (env.DSH_ANIMECHAR_IMAGE_KEY || '').trim()
  if (!key) return config
  return { ...config, openai: { ...config.openai, apiKey: key } }
}

export function publicConfig(config, env = process.env) {
  const effective = withEnv(config, env)
  const key = effective.openai.apiKey || ''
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
  }
}

// 界面保存设置时：apiKey 留空 = 保持不变；clearApiKey: true = 清空。
export function mergeConfigPatch(current, patch) {
  const raw = isPlainObject(patch) ? patch : {}
  const next = {
    provider: raw.provider ?? current.provider,
    openai: { ...current.openai },
    sdwebui: { ...current.sdwebui },
  }
  if (isPlainObject(raw.openai)) {
    const { apiKey, ...rest } = raw.openai
    Object.assign(next.openai, rest)
    if (typeof apiKey === 'string' && apiKey.trim()) next.openai.apiKey = apiKey.trim()
  }
  if (raw.clearApiKey === true) next.openai.apiKey = ''
  if (isPlainObject(raw.sdwebui)) Object.assign(next.sdwebui, raw.sdwebui)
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
