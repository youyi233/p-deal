import assert from 'node:assert/strict'
import test from 'node:test'
import { defaultFields } from '../lib/schema.js'
import { buildSuggestPrompt, parseSuggestion, suggestWithAi } from '../lib/ai.js'

function fakeLlm(reply, { chunks, finish = { kind: 'done' } } = {}) {
  const calls = []
  return {
    calls,
    llm: {
      stream(options) {
        calls.push(options)
        const parts = chunks ?? [reply.slice(0, 5), reply.slice(5)]
        return (async function* () {
          for (const text of parts) yield { type: 'text-delta', text }
          yield { type: 'finish', reason: finish }
        })()
      },
    },
  }
}

test('buildSuggestPrompt 列出字段选项并带上当前角色', () => {
  const text = buildSuggestPrompt({
    idea: '给她换蓝色短发',
    brief: '猫耳偶像',
    current: { name: '雪乃', fields: { ...defaultFields(), hairColor: 'silver' } },
  })
  assert.ok(text.includes('hairColor（发色）'))
  assert.ok(text.includes('silver=银白'))
  assert.ok(text.includes('当前角色名：雪乃'))
  assert.ok(text.includes('角色简介（中文，作为语境）：猫耳偶像'))
  assert.ok(text.includes('"""\n给她换蓝色短发\n"""'))
})

test('parseSuggestion 解析裸 JSON 与代码块，并把合法字段合并到当前值', () => {
  const current = { name: '雪乃', fields: { ...defaultFields(), hairColor: 'silver' } }
  const raw = '```json\n{"name":"雪乃","brief":"蓝发猫耳少女","fields":{"hairColor":"蓝发","marks":["猫耳","尾巴"],"action":"sitting","extra":"sparkles"},"notes":"换了发色"}\n```'
  const result = parseSuggestion(raw, current)
  assert.equal(result.name, '雪乃')
  assert.equal(result.brief, '蓝发猫耳少女')
  assert.equal(result.notes, '换了发色')
  assert.equal(result.fields.hairColor, 'blue')
  assert.deepEqual(result.fields.marks, ['catEars', 'tail'])
  assert.equal(result.fields.action, 'sitting')
  assert.equal(result.fields.extra, 'sparkles')
  assert.equal(result.fields.hairStyle, 'long', '未给出的字段保持当前值')
  assert.deepEqual(result.ignored, [])
})

test('parseSuggestion 提取被解释文字包裹的 JSON，忽略未知字段与非法值', () => {
  const current = { name: '雪乃', fields: { ...defaultFields(), hairColor: 'silver' } }
  const raw = '好的，这是结果：{"name":"新名字","fields":{"hairColor":"不存在的颜色","unknownField":"x","__proto__":{"polluted":true},"action":""}} 希望有帮助'
  const result = parseSuggestion(raw, current)
  assert.equal(result.name, '新名字')
  assert.equal(result.fields.hairColor, 'silver', '非法值不应覆盖当前值')
  assert.equal(result.fields.action, 'standing')
  assert.equal({}.polluted, undefined)
  assert.ok(result.ignored.includes('发色'))
})

test('parseSuggestion 无法解析时返回 null，空字段不改动当前值', () => {
  assert.equal(parseSuggestion('not json at all', {}), null)
  const current = { name: '雪乃', fields: { ...defaultFields(), hairColor: 'blue' } }
  const result = parseSuggestion('{"fields":{}}', current)
  assert.equal(result.name, '')
  assert.equal(result.brief, '')
  assert.equal(result.fields.hairColor, 'blue')
  assert.deepEqual(result.fields, current.fields)
})

test('suggestWithAi 校验输入、模型服务与模型选择', async () => {
  const noIdea = await suggestWithAi({ getLlm: () => null, idea: '   ' }).catch(error => error)
  assert.equal(noIdea.code, 'EMPTY_IDEA')
  const tooLong = await suggestWithAi({ getLlm: () => null, idea: 'x'.repeat(2001) }).catch(error => error)
  assert.equal(tooLong.code, 'IDEA_TOO_LONG')
  const noLlm = await suggestWithAi({ getLlm: () => null, idea: '猫娘' }).catch(error => error)
  assert.equal(noLlm.code, 'AI_UNAVAILABLE')
  const noModel = await suggestWithAi({ getLlm: () => ({ stream() {} }), getModel: () => null, idea: '猫娘' }).catch(error => error)
  assert.equal(noModel.code, 'AI_NO_MODEL')
})

test('suggestWithAi 流式拼接文本并返回解析后的建议', async () => {
  const fake = fakeLlm('', {
    chunks: [
      '{"name":"雪乃","brief":"蓝发少女","fields":',
      '{"hairColor":"blue","marks":["catEars","tail"],"action":"sitting"}}',
    ],
  })
  const result = await suggestWithAi({
    getLlm: () => fake.llm,
    getModel: () => ({ provider: 'p', model: 'm', reasoningEffort: 'low' }),
    idea: '蓝色短发猫耳少女',
    current: { name: '雪乃', fields: defaultFields() },
  })
  assert.equal(fake.calls.length, 1)
  assert.equal(fake.calls[0].provider, 'p')
  assert.equal(fake.calls[0].model, 'm')
  assert.equal(fake.calls[0].reasoningEffort, 'low')
  assert.equal(fake.calls[0].messages[0].content[0].type, 'text')
  assert.equal(result.provider, 'p')
  assert.equal(result.model, 'm')
  assert.equal(result.suggestion.fields.hairColor, 'blue')
  assert.deepEqual(result.suggestion.fields.marks, ['catEars', 'tail'])
  assert.equal(result.suggestion.fields.action, 'sitting')
})

test('suggestWithAi 处理空响应、解析失败与模型报错', async () => {
  const base = { getModel: () => ({ provider: 'p', model: 'm' }), idea: '猫娘' }
  const empty = await suggestWithAi({ ...base, getLlm: () => fakeLlm('', { chunks: ['   '] }).llm }).catch(error => error)
  assert.equal(empty.code, 'AI_EMPTY')
  const unparsable = await suggestWithAi({ ...base, getLlm: () => fakeLlm('抱歉我不能').llm }).catch(error => error)
  assert.equal(unparsable.code, 'AI_PARSE_FAILED')
  const finishedError = await suggestWithAi({
    ...base,
    getLlm: () => fakeLlm('x', { finish: { kind: 'error', failure: { message: 'quota exceeded' } } }).llm,
  }).catch(error => error)
  assert.equal(finishedError.code, 'AI_REQUEST_FAILED')
  assert.match(finishedError.message, /quota exceeded/)
  const aborted = await suggestWithAi({
    ...base,
    getLlm: () => fakeLlm('x', { finish: { kind: 'aborted' } }).llm,
  }).catch(error => error)
  assert.equal(aborted.code, 'AI_ABORTED')
  const thrown = await suggestWithAi({
    ...base,
    getLlm: () => ({
      stream: async function* () {
        throw new Error('network down')
      },
    }),
  }).catch(error => error)
  assert.equal(thrown.code, 'AI_REQUEST_FAILED')
  assert.match(thrown.message, /network down/)
})
