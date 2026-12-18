import {
  ASPECT_SIZES,
  FIELDS,
  GROUPS,
  PROMPT_FORMATS,
  applyFieldPatch,
  defaultFields,
  describeFields,
  optionOf,
} from './schema.js'
import { AnimeCharError } from './util.js'

const QUALITY_PREFIX = {
  standard: ['best quality'],
  high: ['masterpiece', 'best quality', 'highly detailed'],
  ultra: ['masterpiece', 'best quality', 'absurdres', 'highly detailed', 'intricate details'],
}

export const NEGATIVE_BASE = [
  'lowres',
  'bad anatomy',
  'bad hands',
  'extra fingers',
  'missing fingers',
  'fused fingers',
  'extra limbs',
  'deformed',
  'blurry',
  'worst quality',
  'low quality',
  'jpeg artifacts',
  'watermark',
  'signature',
  'text',
  'username',
  'cropped',
  'nsfw',
]

const NEGATIVE_NAI = [
  'lowres',
  'bad anatomy',
  'bad hands',
  'text',
  'error',
  'missing fingers',
  'extra digit',
  'fewer digits',
  'cropped',
  'worst quality',
  'low quality',
  'jpeg artifacts',
  'signature',
  'watermark',
  'username',
  'blurry',
  'nsfw',
]

const NEGATIVE_NATURAL = [
  'lowres',
  'bad anatomy',
  'bad hands',
  'extra fingers',
  'deformed',
  'text',
  'watermark',
  'signature',
  'cropped',
  'nsfw',
]

const NEGATIVE_MJ = ['lowres', 'bad anatomy', 'bad hands', 'extra fingers', 'text', 'watermark', 'signature', 'nsfw']

const SUBJECT = {
  female: { youthful: 'a youthful girl', young: 'a young woman', mature: 'a mature woman' },
  male: { youthful: 'a youthful boy', young: 'a young man', mature: 'a mature man' },
  androgynous: {
    youthful: 'a youthful androgynous character',
    young: 'a young androgynous character',
    mature: 'a mature androgynous character',
  },
}

const TAG_ORDER = [
  'gender', 'age', 'build', 'hairStyle', 'hairColor', 'eyeColor', 'eyeShape', 'skin', 'marks',
  'outfitStyle', 'palette', 'pieces', 'accessories',
  'action', 'expression', 'gaze', 'framing', 'angle',
  'background', 'lighting', 'mood', 'artStyle',
]

export function splitExtra(text) {
  if (typeof text !== 'string') return []
  return text
    .split(/[,，、;；\n]+/)
    .map(part => part.trim())
    .filter(Boolean)
}

function safeFields(fields) {
  return applyFieldPatch(defaultFields(), fields, { lenient: true }).fields
}

function pushFragments(target, seen, phrase) {
  for (const raw of String(phrase || '').split(',')) {
    const tag = raw.trim()
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    target.push(tag)
  }
}

/**
 * 收集字段对应的英文标签片段（不含质量前缀与负面词），顺序固定：
 * 主体 → 外貌 → 服装 → 动作镜头 → 场景画风 → 自由补充。
 */
export function collectTags(fields) {
  const safe = safeFields(fields)
  const tags = []
  const seen = new Set()
  for (const key of TAG_ORDER) {
    const field = FIELDS.find(item => item.key === key)
    if (!field) continue
    if (field.type === 'multi') {
      for (const id of safe[key]) {
        const option = optionOf(key, id)
        if (option) pushFragments(tags, seen, option.en)
      }
    } else {
      const option = optionOf(key, safe[key])
      if (option) pushFragments(tags, seen, option.en)
    }
  }
  for (const extra of splitExtra(safe.extra)) pushFragments(tags, seen, extra)
  return tags
}

function extraNegatives(fields) {
  return splitExtra(safeFields(fields).negativeExtra)
}

function uniqueList(list) {
  const seen = new Set()
  const result = []
  for (const item of list) {
    const key = item.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(item)
  }
  return result
}

function subjectPhrase(fields) {
  const table = SUBJECT[fields.gender] || SUBJECT.female
  return table[fields.age] || table.young
}

function naturalSentence(fields, tags) {
  const body = tags.filter(tag => !['1girl', '1boy', '1other', 'solo', 'androgynous'].includes(tag.toLowerCase()))
  const safe = safeFields(fields)
  const parts = safe.quality === 'ultra' ? ['intricate details', ...body] : body
  const opening = `A high-detail anime illustration of ${subjectPhrase(fields)}`
  const detail = parts.length ? `, featuring ${parts.join(', ')}` : ''
  return `${opening}${detail}`
}

function buildDialogues(character) {
  const fields = safeFields(character?.fields)
  const tags = collectTags(fields)
  const aspect = fields.aspect
  const size = ASPECT_SIZES[aspect] || ASPECT_SIZES['3:4']
  const extraNeg = extraNegatives(fields)
  const qualityPrefix = QUALITY_PREFIX[fields.quality] || QUALITY_PREFIX.high

  // ── Stable Diffusion / SD WebUI ──
  const sd = {
    positive: [...qualityPrefix, ...tags].join(', '),
    negative: uniqueList([...NEGATIVE_BASE, ...extraNeg]).join(', '),
    params: {
      width: size.width,
      height: size.height,
      steps: 28,
      cfgScale: 7,
      sampler: 'DPM++ 2M Karras',
      clipSkip: 2,
      seed: -1,
    },
  }

  // ── NovelAI ──
  const naiPrefix = fields.quality === 'standard'
    ? ['best quality', 'very aesthetic', 'absurdres']
    : ['masterpiece', 'best quality', 'very aesthetic', 'absurdres', 'highly detailed']
  const nai = {
    positive: [...naiPrefix, ...tags].join(', '),
    negative: uniqueList([...NEGATIVE_NAI, ...extraNeg]).join(', '),
    params: {
      width: size.width,
      height: size.height,
      steps: 28,
      scale: 6,
      sampler: 'k_euler_ancestral',
      seed: -1,
      sm: false,
      sm_dyn: false,
    },
  }

  // ── Midjourney（动漫模型 niji） ──
  const mjNo = uniqueList([...NEGATIVE_MJ, ...extraNeg])
  const mj = {
    positive: `${naturalSentence(fields, tags)}. Clean composition, sharp focus, expressive eyes, dynamic framing, ${aspect} aspect ratio --niji 6 --ar ${aspect} --stylize 250 --no ${mjNo.join(', ')}`,
    negative: mjNo.join(', '),
    flags: { model: 'niji 6', aspect, stylize: 250 },
    params: {
      aspect,
      width: size.width,
      height: size.height,
      stylize: 250,
      seed: -1,
    },
  }

  // ── 自然语言（OpenAI 图像模型 / 通用） ──
  const avoid = uniqueList([...NEGATIVE_NATURAL, ...extraNeg])
  const natural = {
    positive: `${naturalSentence(fields, tags)}. Clean composition, sharp focus, expressive eyes, correct anatomy, ${aspect} aspect ratio. Avoid: ${avoid.join(', ')}.`,
    negative: avoid.join(', '),
    params: {
      aspect,
      width: size.width,
      height: size.height,
    },
  }

  return {
    aspect,
    width: size.width,
    height: size.height,
    sizeLabel: `${size.width}x${size.height}`,
    tags,
    negative: uniqueList([...NEGATIVE_BASE, ...extraNeg]),
    chips: describeFields(fields),
    formats: { sd, nai, mj, natural },
  }
}

export function buildPrompts(character) {
  return buildDialogues(character)
}

export function buildPrompt(character, format = 'sd') {
  if (!PROMPT_FORMATS.some(item => item.id === format)) {
    throw new AnimeCharError(
      `不支持的提示词格式：${format}。可选：${PROMPT_FORMATS.map(item => item.id).join('、')}`,
      'INVALID_FORMAT',
    )
  }
  return buildDialogues(character).formats[format]
}

const GROUP_TITLE = new Map(GROUPS.map(group => [group.id, group.label]))

export function buildHandoffMarkdown(character) {
  const prompts = buildDialogues(character)
  const fields = safeFields(character.fields)
  const lines = []
  lines.push(`# 角色设定手稿 · ${character.name}`)
  lines.push('')
  if (character.brief) lines.push(`> ${character.brief}`)
  lines.push('')
  lines.push(`- 角色 ID：\`${character.id}\``)
  lines.push(`- 更新时间：${character.updatedAt || '未记录'}`)
  lines.push(`- 推荐画幅：${prompts.aspect}（${prompts.sizeLabel}）`)
  lines.push('')
  lines.push('## 一、角色参数（中文）')
  lines.push('')
  lines.push('| 分组 | 参数 | 取值 | 英文提示词 |')
  lines.push('|:--|:--|:--|:--|')
  for (const chip of prompts.chips) {
    const group = GROUP_TITLE.get(chip.group) || chip.group
    const en = String(chip.en || '').replace(/\|/g, '\\|')
    const text = String(chip.text || '').replace(/\|/g, '\\|')
    lines.push(`| ${group} | ${chip.label} | ${text} | ${en} |`)
  }
  lines.push('')
  lines.push('## 二、可直接使用的提示词')
  lines.push('')
  for (const format of PROMPT_FORMATS) {
    const item = prompts.formats[format.id]
    lines.push(`### ${format.label}（${format.id}）`)
    lines.push('')
    lines.push('正向提示词：')
    lines.push('')
    lines.push('```text')
    lines.push(item.positive)
    lines.push('```')
    lines.push('')
    lines.push('负面提示词：')
    lines.push('')
    lines.push('```text')
    lines.push(item.negative || '(无)')
    lines.push('```')
    lines.push('')
    if (item.params) {
      lines.push(`推荐参数：\`${JSON.stringify(item.params)}\``)
      lines.push('')
    }
  }
  lines.push('## 三、交给 AI 执行的建议')
  lines.push('')
  lines.push('- 本地 Stable Diffusion WebUI / Forge：选择 `sd` 格式，参数里的 width / height / steps / cfgScale / sampler 可直接填入 txt2img 页面。')
  lines.push('- OpenAI 兼容图像模型：选择 `natural` 格式，把正向提示词整体发给 `/images/generations`。')
  lines.push('- Midjourney：选择 `mj` 格式，整行作为 prompt 发送，末尾已带 `--niji 6 --ar` 等参数。')
  lines.push('- 也可以用本插件 CLI 直接渲染：')
  lines.push('')
  lines.push('```bash')
  lines.push(`node cli.js render ${character.id} --json`)
  lines.push('```')
  lines.push('')
  lines.push('## 四、结构化快照（供外部程序读取）')
  lines.push('')
  lines.push('```json')
  lines.push(JSON.stringify({
    id: character.id,
    name: character.name,
    brief: character.brief,
    fields,
    prompts: {
      sd: prompts.formats.sd,
      nai: prompts.formats.nai,
      mj: prompts.formats.mj,
      natural: prompts.formats.natural,
    },
  }, null, 2))
  lines.push('```')
  lines.push('')
  return lines.join('\n')
}
