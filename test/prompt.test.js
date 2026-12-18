import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultFields } from '../lib/schema.js'
import {
  buildHandoffMarkdown,
  buildPrompt,
  buildPrompts,
  collectTags,
  splitExtra,
} from '../lib/prompt.js'

const sampleFields = {
  ...defaultFields(),
  hairColor: 'silver',
  hairStyle: 'twintails',
  marks: ['catEars', 'tail'],
  outfitStyle: 'idol',
  action: 'lookingBack',
  background: 'stage',
  lighting: 'studio',
  aspect: '16:9',
  quality: 'ultra',
  extra: 'sparkles, confetti',
  negativeExtra: 'extra arms, lowres',
}

test('splitExtra 支持中英文逗号、顿号、分号与换行', () => {
  assert.deepEqual(splitExtra(' a, b，c、d;e；f\ng '), ['a', 'b', 'c', 'd', 'e', 'f', 'g'])
  assert.deepEqual(splitExtra(''), [])
  assert.deepEqual(splitExtra(null), [])
})

test('collectTags 按固定顺序输出英文标签并去重', () => {
  const tags = collectTags(sampleFields)
  assert.ok(tags.includes('silver hair'))
  assert.ok(tags.includes('twintails'))
  assert.ok(tags.includes('cat ears'))
  assert.ok(tags.includes('looking back'))
  assert.ok(tags.indexOf('silver hair') < tags.indexOf('cat ears'))
  assert.ok(tags.indexOf('cat ears') < tags.indexOf('idol outfit'))
  assert.ok(tags.indexOf('idol outfit') < tags.indexOf('looking back'))
  assert.equal(new Set(tags.map(tag => tag.toLowerCase())).size, tags.length)
  assert.equal(tags[tags.length - 1], 'confetti')
})

test('非法字段值在合成提示词时被宽松忽略而不是抛错', () => {
  const prompts = buildPrompts({ name: 'x', fields: { ...defaultFields(), hairColor: 'rainbowz', unknown: 1 } })
  assert.ok(prompts.formats.sd.positive.length > 0)
  assert.ok(!prompts.formats.sd.positive.includes('rainbowz'))
})

test('四种格式都包含关键片段与画幅参数', () => {
  const prompts = buildPrompts({ name: '雪乃', fields: sampleFields })
  assert.equal(prompts.aspect, '16:9')
  assert.equal(prompts.width, 1536)
  assert.equal(prompts.height, 864)
  assert.equal(prompts.sizeLabel, '1536x864')

  const { sd, nai, mj, natural } = prompts.formats
  assert.match(sd.positive, /^masterpiece, best quality, absurdres/)
  assert.equal(sd.params.width, 1536)
  assert.ok(sd.positive.includes('silver hair'))
  assert.ok(sd.negative.includes('extra arms'))
  assert.equal(sd.negative.split('lowres').length - 1, 1, '负面词应去重')

  assert.match(nai.positive, /very aesthetic/)
  assert.equal(nai.params.scale, 6)

  assert.match(mj.positive, /--niji 6 --ar 16:9 --stylize 250 --no /)
  assert.equal(mj.flags.aspect, '16:9')
  assert.equal(mj.negative, mj.positive.split('--no ')[1])

  assert.match(natural.positive, /^A high-detail anime illustration of a young woman/)
  assert.ok(natural.positive.includes('Avoid: '))
  assert.ok(natural.positive.includes('16:9 aspect ratio'))
})

test('buildPrompt 校验格式并返回对应格式对象', () => {
  const sd = buildPrompt({ name: '雪乃', fields: sampleFields }, 'sd')
  assert.ok(sd.positive && sd.params)
  assert.throws(() => buildPrompt({ name: 'x', fields: defaultFields() }, 'nope'), error => error.code === 'INVALID_FORMAT')
})

test('不同画幅映射到推荐尺寸', () => {
  const square = buildPrompts({ name: 'x', fields: { ...defaultFields(), aspect: '1:1' } })
  assert.equal(square.width, 1024)
  assert.equal(square.height, 1024)
  const vertical = buildPrompts({ name: 'x', fields: defaultFields() })
  assert.equal(vertical.aspect, '3:4')
  assert.equal(vertical.sizeLabel, '896x1152')
})

test('角色手稿包含标题、参数表、四种格式与 JSON 快照', () => {
  const markdown = buildHandoffMarkdown({
    id: 'c_1',
    name: '雪乃',
    brief: '银发猫耳偶像',
    updatedAt: '2026-01-01T00:00:00.000Z',
    fields: sampleFields,
  })
  assert.match(markdown, /^# 角色设定手稿 · 雪乃/)
  assert.ok(markdown.includes('| 外貌 | 发色 | 银白 | silver hair |'))
  for (const heading of ['SD 标签（sd）', 'NovelAI（nai）', 'Midjourney（mj）', '自然语言（natural）']) {
    assert.ok(markdown.includes(heading), `缺少 ${heading}`)
  }
  assert.ok(markdown.includes('```json'))
  assert.ok(markdown.includes('"id": "c_1"'))
})
