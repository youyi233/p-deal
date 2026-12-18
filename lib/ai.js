import { FIELDS, FIELD_MAP, applyFieldPatch, defaultFields, normalizeBrief, normalizeName } from './schema.js'
import { AnimeCharError, isPlainObject } from './util.js'

export const MAX_IDEA_TEXT = 2000

const SYSTEM_PROMPT = [
  '你是二次元角色设定师兼绘画提示词工程师。',
  '用户会用中文描述想要的角色或改动，你把它整理成结构化的角色参数，严格输出 JSON，不输出解释或 markdown。',
  '硬性要求：角色必须是健全、非性化、衣着完整的全年龄形象；不要输出暴露、性暗示或幼态性化的内容。',
  '所有选项字段只能从给定候选里选英文 id（如 silver、twintails、catEars），多选字段输出 id 数组。',
].join('\n')

export function buildSuggestPrompt({ idea, brief, current }) {
  const lines = []
  lines.push('请根据用户的描述补全/修改角色设定，输出下面结构的 JSON（不要 markdown 代码块、不要多余文字）：')
  lines.push('{"name":"角色名（不超过12个字）","brief":"一句话中文设定","fields":{"字段key":"选项id或id数组"},"notes":"一句话说明你的思路"}')
  lines.push('')
  lines.push('可选字段（字段 key（中文名）: 可选取值 id=中文含义）：')
  for (const field of FIELDS) {
    if (field.type === 'text') {
      lines.push(`- ${field.key}（${field.label}）：自由文本，最多 600 字`)
    } else if (field.type === 'multi') {
      lines.push(`- ${field.key}（${field.label}，数组）: ${field.options.map(option => `${option.id}=${option.zh}`).join('、')}`)
    } else {
      lines.push(`- ${field.key}（${field.label}）: ${field.options.map(option => `${option.id}=${option.zh}`).join('、')}`)
    }
  }
  lines.push('')
  lines.push('规则：')
  lines.push('- fields 里尽量给全所有字段，保证生成一个完整角色；用户明确要求修改的部分要体现在对应字段上。')
  lines.push('- 只使用上面出现过的选项 id，不要编造新 id；extra 和 negativeExtra 可以写英文提示词短语。')
  lines.push('- name 和 brief 用中文；如果用户没有要求改名，沿用当前角色名。')
  lines.push('')
  if (current?.name) {
    lines.push(`当前角色名：${current.name}`)
    if (current.brief) lines.push(`当前设定：${current.brief}`)
    lines.push(`当前参数 JSON：${JSON.stringify(current.fields)}`)
    lines.push('')
  }
  if (brief) {
    lines.push(`角色简介（中文，作为语境）：${brief}`)
    lines.push('')
  }
  lines.push('用户描述：')
  lines.push('"""')
  lines.push(idea)
  lines.push('"""')
  return lines.join('\n')
}

function stripCodeFence(raw) {
  const text = String(raw ?? '').trim()
  const fenced = /^```[a-zA-Z0-9_-]*\s*\n?([\s\S]*?)\n?```$/.exec(text)
  return fenced ? fenced[1].trim() : text
}

function tryParse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function extractJsonValue(raw) {
  const cleaned = stripCodeFence(raw)
  const direct = tryParse(cleaned)
  if (direct !== null) return direct
  const first = cleaned.indexOf('{')
  const last = cleaned.lastIndexOf('}')
  if (first >= 0 && last > first) {
    const sliced = tryParse(cleaned.slice(first, last + 1))
    if (sliced !== null) return sliced
  }
  return null
}

/**
 * 把 AI 返回的 JSON 校验后合并到当前字段：
 * - 只接受合法选项 id / 中文标签 / 英文片段（由 applyFieldPatch 宽松解析）；
 * - 无法识别的值记为 ignored，不会覆盖当前值。
 */
export function parseSuggestion(raw, current = {}) {
  const value = extractJsonValue(raw)
  if (!isPlainObject(value)) return null
  const baseFields = current.fields || defaultFields()
  const patch = {}
  const ignored = []
  if (isPlainObject(value.fields)) {
    for (const [key, input] of Object.entries(value.fields)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue
      const field = FIELD_MAP.get(key)
      if (!field) continue
      if (field.type === 'text') {
        if (typeof input === 'string') patch[key] = input
        continue
      }
      if (field.type === 'multi') {
        if (Array.isArray(input) || typeof input === 'string') patch[key] = input
        continue
      }
      // select：空字符串 / null 表示「不修改」，别把它当成恢复默认值
      if (typeof input === 'string' && input.trim()) patch[key] = input
    }
  }
  const { fields, ignored: bad } = applyFieldPatch(baseFields, patch, { lenient: true })
  ignored.push(...bad)
  const name = typeof value.name === 'string' && value.name.trim() ? normalizeName(value.name) : ''
  const brief = typeof value.brief === 'string' && value.brief.trim() ? normalizeBrief(value.brief) : ''
  const notes = typeof value.notes === 'string' ? value.notes.trim().slice(0, 400) : ''
  return {
    name,
    brief,
    fields,
    notes,
    ignored: [...new Set(ignored)],
  }
}

export async function suggestWithAi({ getLlm, getModel, idea, brief, current, signal }) {
  const input = typeof idea === 'string' ? idea.trim() : ''
  if (!input) {
    throw new AnimeCharError('先用一句话描述你想要的角色或改动，再让 AI 补全。', 'EMPTY_IDEA', 400)
  }
  if (input.length > MAX_IDEA_TEXT) {
    throw new AnimeCharError(`描述太长（${input.length} 字），请控制在 ${MAX_IDEA_TEXT} 字以内。`, 'IDEA_TOO_LONG', 413)
  }
  const llm = getLlm?.()
  if (!llm?.stream) {
    throw new AnimeCharError('当前 DSH 没有可用的模型服务，无法使用 AI 补全。', 'AI_UNAVAILABLE', 503)
  }
  const selection = getModel?.()
  if (!selection?.provider || !selection?.model) {
    throw new AnimeCharError('没有读取到当前选择的模型，请先在 DSH 中选择模型。', 'AI_NO_MODEL', 503)
  }

  let raw = ''
  let finish = null
  try {
    for await (const chunk of llm.stream({
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort ? { reasoningEffort: selection.reasoningEffort } : {}),
      system: SYSTEM_PROMPT,
      messages: [{ role: 'user', content: [{ type: 'text', text: buildSuggestPrompt({ idea: input, brief, current }) }] }],
      temperature: 0.4,
      maxTokens: 2_500,
      signal,
    })) {
      if (chunk?.type === 'text-delta') raw += chunk.text || ''
      if (chunk?.type === 'finish') finish = chunk.reason
    }
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new AnimeCharError(`AI 请求失败：${error?.message || '未知错误'}`, 'AI_REQUEST_FAILED', 502)
  }
  if (finish?.kind === 'error') {
    throw new AnimeCharError(
      `AI 请求失败：${finish.failure?.message || finish.failure?.code || '未知错误'}`,
      'AI_REQUEST_FAILED',
      502,
    )
  }
  if (finish?.kind === 'aborted') {
    throw new AnimeCharError('AI 补全已取消。', 'AI_ABORTED', 499)
  }
  if (!raw.trim()) {
    throw new AnimeCharError('AI 没有返回内容，请重试。', 'AI_EMPTY', 502)
  }
  const suggestion = parseSuggestion(raw, current)
  if (!suggestion) {
    throw new AnimeCharError('AI 返回的内容不是可解析的角色 JSON，请重试或把描述写得更具体。', 'AI_PARSE_FAILED', 502)
  }
  return { suggestion, provider: selection.provider, model: selection.model }
}
