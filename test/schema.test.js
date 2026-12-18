import assert from 'node:assert/strict'
import test from 'node:test'
import {
  FIELDS,
  FIELD_KEYS,
  PRESETS,
  applyFieldPatch,
  defaultFields,
  describeFields,
  normalizeName,
  publicFieldSchema,
  publicPresets,
  resolveOption,
} from '../lib/schema.js'

const byKey = key => FIELDS.find(field => field.key === key)

test('字段表结构完整：key 唯一、分组合法、选项 id 唯一', () => {
  assert.equal(new Set(FIELD_KEYS).size, FIELD_KEYS.length)
  const groups = new Set(publicFieldSchema().groups.map(group => group.id))
  for (const field of FIELDS) {
    assert.ok(groups.has(field.group), `${field.key} 分组不存在`)
    assert.ok(field.label, `${field.key} 缺少中文名`)
    if (field.type === 'select' || field.type === 'multi') {
      const ids = field.options.map(option => option.id)
      assert.equal(new Set(ids).size, ids.length, `${field.key} 选项 id 重复`)
      for (const option of field.options) {
        assert.ok(option.zh && option.en, `${field.key}.${option.id} 缺少中文或英文`)
      }
    }
  }
})

test('默认字段包含全部字段且每次返回独立副本', () => {
  const a = defaultFields()
  const b = defaultFields()
  assert.deepEqual(Object.keys(a).sort(), [...FIELD_KEYS].sort())
  a.marks.push('catEars')
  assert.deepEqual(b.marks, [])
})

test('严格模式：非法选项、未知字段报错并带可选值提示', () => {
  assert.throws(() => applyFieldPatch(defaultFields(), { hairColor: 'rainbowz' }), error => {
    assert.equal(error.code, 'INVALID_FIELD_VALUE')
    assert.match(error.message, /发色/)
    assert.match(error.message, /silver/)
    return true
  })
  assert.throws(() => applyFieldPatch(defaultFields(), { notAField: 1 }), error => error.code === 'UNKNOWN_FIELD')
  assert.throws(() => applyFieldPatch(defaultFields(), { marks: ['catEars', 'dragonEars'] }), error => error.code === 'INVALID_FIELD_VALUE')
})

test('宽松模式：接受中文标签与英文片段，无法识别的值忽略并记录', () => {
  const result = applyFieldPatch(defaultFields(), {
    hairColor: '银白',
    action: 'looking back, over shoulder',
    marks: ['猫耳', 'unknownFeature', '尾巴'],
    extra: '  sparkles  ',
  }, { lenient: true })
  assert.equal(result.fields.hairColor, 'silver')
  assert.equal(result.fields.action, 'lookingBack')
  assert.deepEqual(result.fields.marks, ['catEars', 'tail'])
  assert.equal(result.fields.extra, 'sparkles')
  assert.ok(result.ignored.includes('特征配件'))
})

test('多选字段接受逗号分隔文本并去重；单选空字符串恢复默认', () => {
  const merged = applyFieldPatch({ ...defaultFields(), hairColor: 'blue', marks: ['catEars'] }, {
    marks: 'tail，猫耳, tail',
    hairColor: '',
  })
  assert.deepEqual(merged.fields.marks, ['tail', 'catEars'])
  assert.equal(merged.fields.hairColor, 'silver')
  assert.deepEqual(applyFieldPatch({ ...defaultFields(), marks: ['tail'] }, { marks: [] }).fields.marks, [])
})

test('resolveOption 支持 id / 中文 / 英文 / 大小写', () => {
  const field = byKey('hairColor')
  assert.equal(resolveOption(field, 'silver').id, 'silver')
  assert.equal(resolveOption(field, '银白').id, 'silver')
  assert.equal(resolveOption(field, 'SILVER HAIR').id, 'silver')
  assert.equal(resolveOption(field, 'nope'), null)
})

test('文本字段超长会被拒绝，非文本报错', () => {
  assert.throws(() => applyFieldPatch(defaultFields(), { extra: 'x'.repeat(601) }), error => error.code === 'INVALID_FIELD_VALUE')
  assert.throws(() => applyFieldPatch(defaultFields(), { extra: 123 }), error => error.code === 'INVALID_FIELD_VALUE')
})

test('全部内置预设都能通过严格校验', () => {
  assert.equal(PRESETS.length, 5)
  for (const preset of PRESETS) {
    const { fields } = applyFieldPatch(defaultFields(), preset.fields)
    assert.ok(preset.name && preset.brief && preset.tag)
    assert.equal(fields.gender, 'female')
    assert.ok(fields.outfitStyle)
  }
  assert.equal(publicPresets().length, 5)
})

test('中文摘要按字段顺序输出已选项', () => {
  const chips = describeFields({ ...defaultFields(), hairColor: 'blue', marks: ['catEars', 'tail'], extra: 'sparkles' })
  const texts = chips.map(chip => chip.text)
  assert.ok(texts.includes('蓝发'))
  assert.ok(texts.includes('猫耳'))
  assert.ok(texts.includes('尾巴'))
  assert.equal(chips[chips.length - 1].text, 'sparkles')
  assert.equal(texts.filter(text => text === '少女').length, 1)
})

test('角色名与简介长度限制', () => {
  assert.equal(normalizeName('   '), '未命名角色')
  assert.equal(normalizeName('  雪乃  '), '雪乃')
  assert.equal(normalizeName('a'.repeat(80)).length, 60)
  assert.equal(normalizeName('', '预设名'), '预设名')
})
