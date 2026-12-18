import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, stat, writeFile, mkdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test, { after } from 'node:test'
import { PLUGIN_VERSION, createAnimeCharService } from '../lib/service.js'
import { openAISizeFor } from '../lib/image.js'

const tempDirs = []

async function makeService({ ctx = null, env = {} } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'animechar-test-'))
  tempDirs.push(root)
  const options = {
    dataPath: join(root, 'data.json'),
    configPath: join(root, 'config.json'),
    imagesDir: join(root, 'images'),
    env,
  }
  return { service: createAnimeCharService({ ctx, options }), root, options }
}

after(async () => {
  await Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true }).catch(() => {})))
})

test('创建角色：支持预设、字段补丁与名称规整，拒绝未知预设与非法字段', async () => {
  const { service } = await makeService()
  const created = await service.createCharacter({
    name: '  雪乃  ',
    presetId: 'silverSwordsman',
    fields: { hairColor: 'pink', marks: '猫耳, 尾巴' },
  })
  assert.equal(created.character.name, '雪乃')
  assert.equal(created.character.fields.hairColor, 'pink')
  assert.deepEqual(created.character.fields.marks, ['catEars', 'tail'])
  assert.equal(created.character.fields.outfitStyle, 'fantasyArmor')
  assert.ok(created.character.brief.includes('女剑士'))
  assert.equal(created.view.characters.length, 1)
  assert.ok(created.character.prompts.formats.sd.positive.includes('pink hair'))

  await assert.rejects(service.createCharacter({ presetId: 'nope' }), error => error.code === 'UNKNOWN_PRESET')
  await assert.rejects(service.createCharacter({ fields: { hairColor: 'rainbowz' } }), error => error.code === 'INVALID_FIELD_VALUE')
  await assert.rejects(service.createCharacter({ fields: [] }), error => error.code === 'INVALID_INPUT')

  const blank = await service.createCharacter({})
  assert.equal(blank.character.name, '未命名角色')
  assert.match(blank.character.id, /^c[0-9a-f]{12}$/)
})

test('更新、复制、删除角色与持久化', async () => {
  const { service } = await makeService()
  const { character } = await service.createCharacter({ name: '小葵', presetId: 'genkiIdol' })

  const updated = await service.updateCharacter({
    id: character.id,
    name: '星野小葵',
    brief: '  元气偶像  ',
    fields: { action: 'dancing', palette: 'pastel' },
  })
  assert.equal(updated.character.name, '星野小葵')
  assert.equal(updated.character.brief, '元气偶像')
  assert.equal(updated.character.fields.action, 'dancing')
  assert.equal(updated.character.fields.hairColor, 'pink')

  await assert.rejects(service.updateCharacter({ id: 'c_missing', fields: {} }), error => error.code === 'CHARACTER_NOT_FOUND')
  await assert.rejects(service.updateCharacter({ fields: {} }), error => error.code === 'MISSING_ID')
  await assert.rejects(service.updateCharacter({ id: character.id, fields: { action: 'fly' } }), error => error.code === 'INVALID_FIELD_VALUE')

  const copied = await service.duplicateCharacter({ id: character.id })
  assert.notEqual(copied.character.id, character.id)
  assert.equal(copied.character.name, '星野小葵 副本')
  assert.deepEqual(copied.character.gallery, [])
  assert.equal(copied.character.fields.action, 'dancing')

  const removed = await service.removeCharacter({ id: copied.character.id })
  assert.equal(removed.removed, copied.character.id)
  assert.equal(removed.view.characters.length, 1)
  await assert.rejects(service.removeCharacter({ id: copied.character.id }), error => error.code === 'CHARACTER_NOT_FOUND')
})

test('数据文件落盘后，新服务实例能读回同样的内容', async () => {
  const { service, options } = await makeService()
  const { character } = await service.createCharacter({ name: '雪', presetId: 'hanfuFairy', fields: { action: 'floating' } })
  const again = createAnimeCharService({ options })
  const loaded = await again.getCharacter(character.id)
  assert.equal(loaded.name, '雪')
  assert.equal(loaded.fields.action, 'floating')
  assert.equal(loaded.fields.outfitStyle, 'hanfu')
})

test('placeholder 渲染：写出 SVG、记录画廊、可安全读取与删除', async () => {
  const { service, options } = await makeService()
  const { character } = await service.createCharacter({
    name: '星野 <b>元气</b>',
    presetId: 'genkiIdol',
    fields: { hairColor: 'blue', extra: 'sparkles & stars' },
  })
  const rendered = await service.renderCharacter({ id: character.id, seed: 42, note: '第一张' })
  assert.equal(rendered.render.ext, 'svg')
  assert.equal(rendered.render.mime, 'image/svg+xml')
  assert.equal(rendered.render.seed, 42)
  assert.equal(rendered.render.note, '第一张')
  assert.equal(rendered.render.width, 896)
  assert.equal(rendered.render.height, 1152)
  assert.ok(rendered.character.imageUrl.startsWith('/api/animechar/image?path='))
  assert.equal(rendered.character.latestRender.id, rendered.render.id)

  const located = await service.resolveImageFile(rendered.render.file)
  assert.equal(located.mime, 'image/svg+xml')
  assert.ok(located.size > 500)
  const svg = await readFile(located.filePath, 'utf8')
  assert.ok(svg.includes('星野 &lt;b&gt;元气&lt;/b&gt;'), '角色名需要 XML 转义')
  assert.ok(!/<script/i.test(svg))

  const second = await service.renderCharacter({ id: character.id })
  assert.equal(second.character.gallery.length, 2)
  assert.equal(second.character.gallery[0].id, second.render.id, '新图排在前面')

  const removed = await service.removeRender({ id: character.id, renderId: rendered.render.id })
  assert.equal(removed.removed, rendered.render.id)
  await assert.rejects(stat(located.filePath), { code: 'ENOENT' })
  await assert.rejects(service.removeRender({ id: character.id, renderId: 'g_none' }), error => error.code === 'RENDER_NOT_FOUND')

  await assert.rejects(service.renderCharacter({ id: character.id, seed: 'abc' }), error => error.code === 'INVALID_SEED')
  await assert.rejects(service.renderCharacter({ id: character.id, seed: -1 }), error => error.code === 'INVALID_SEED')
  await assert.rejects(service.renderCharacter({ id: character.id, provider: 'unknown' }), error => error.code === 'UNKNOWN_PROVIDER')
  await assert.rejects(service.renderCharacter({ id: character.id, format: 'nope' }), error => error.code === 'INVALID_FORMAT')
  await assert.rejects(service.renderCharacter({ id: 'c_missing' }), error => error.code === 'CHARACTER_NOT_FOUND')

  // 删除角色时图片目录一并清理
  const target = join(options.imagesDir, character.id)
  await assert.doesNotReject(stat(target))
  await service.removeCharacter({ id: character.id })
  await assert.rejects(stat(target), { code: 'ENOENT' })
})

test('图片路径校验：拒绝越界、非图片扩展名与不存在的文件', async () => {
  const { service, options } = await makeService()
  await assert.rejects(service.resolveImageFile(''), error => error.code === 'MISSING_PATH')
  await assert.rejects(service.resolveImageFile('../config.json'), error => error.code === 'INVALID_PATH')
  await assert.rejects(service.resolveImageFile('images/../../data.json'), error => error.code === 'INVALID_PATH')
  await assert.rejects(service.resolveImageFile('images/a/b/../../../x.png'), error => error.code === 'INVALID_PATH')

  await mkdir(join(options.imagesDir, 'c_x'), { recursive: true })
  await writeFile(join(options.imagesDir, 'c_x', 'note.txt'), 'secret')
  await writeFile(join(options.imagesDir, 'c_x', 'ok.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]))
  await assert.rejects(service.resolveImageFile('images/c_x/note.txt'), error => error.code === 'INVALID_PATH')
  await assert.rejects(service.resolveImageFile('images/c_x/missing.png'), error => error.code === 'IMAGE_NOT_FOUND')
  const ok = await service.resolveImageFile('images/c_x/ok.png')
  assert.equal(ok.mime, 'image/png')
  const okBackslash = await service.resolveImageFile('images\\c_x\\ok.png')
  assert.equal(okBackslash.mime, 'image/png')
})

test('设置：API Key 只返回脱敏提示，留空不覆盖，clearApiKey 才清空', async () => {
  const { service } = await makeService()
  const initial = await service.view()
  assert.equal(initial.settings.provider, 'placeholder')
  assert.equal(initial.settings.openai.apiKeySet, false)

  const saved = await service.saveSettings({
    provider: 'openai',
    openai: { apiKey: 'sk-test-abcd', model: 'gpt-image-1', baseUrl: 'https://example.com/v1/', timeoutMs: 60000 },
    sdwebui: { steps: 30, cfgScale: 7.5 },
  })
  assert.equal(saved.settings.provider, 'openai')
  assert.equal(saved.settings.openai.apiKeySet, true)
  assert.equal(saved.settings.openai.apiKeyHint, '****abcd')
  assert.equal(saved.settings.openai.baseUrl, 'https://example.com/v1')
  assert.equal(saved.settings.openai.timeoutMs, 60000)
  assert.equal(saved.settings.sdwebui.steps, 30)
  assert.equal(saved.settings.sdwebui.cfgScale, 7.5)
  assert.equal(JSON.stringify(saved.view.settings).includes('sk-test-abcd'), false)

  const kept = await service.saveSettings({ openai: { apiKey: '' } })
  assert.equal(kept.settings.openai.apiKeyHint, '****abcd')

  const cleared = await service.saveSettings({ clearApiKey: true })
  assert.equal(cleared.settings.openai.apiKeySet, false)
  assert.equal(cleared.settings.openai.apiKeyHint, '')

  await assert.rejects(service.saveSettings({ openai: { baseUrl: 'ftp://x' } }), error => error.code === 'INVALID_CONFIG')
  await assert.rejects(service.saveSettings({ sdwebui: { steps: 0 } }), error => error.code === 'INVALID_CONFIG')

  // 环境变量密钥优先且标记来源
  const { service: envService } = await makeService({ env: { DSH_ANIMECHAR_IMAGE_KEY: 'env-secret-9999' } })
  const envView = await envService.view()
  assert.equal(envView.settings.openai.apiKeySet, true)
  assert.equal(envView.settings.openai.apiKeyHint, '****9999')
  assert.equal(envView.settings.openai.apiKeyFromEnv, true)
  assert.equal(JSON.stringify(envView.settings).includes('env-secret-9999'), false)
})

test('OpenAI 兼容图像接口：缺 Key 报错；带 Key 时调用并保存返回的图片', async () => {
  const { service } = await makeService()
  const { character } = await service.createCharacter({ name: '雪乃', presetId: 'silverSwordsman' })
  await assert.rejects(service.renderCharacter({ id: character.id, provider: 'openai' }), error => error.code === 'IMAGE_KEY_MISSING')

  await service.saveSettings({ provider: 'openai', openai: { apiKey: 'sk-test-1234', model: 'gpt-image-1' } })
  const originalFetch = globalThis.fetch
  const calls = []
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake-png-body')])
  globalThis.fetch = async (url, init) => {
    calls.push({ url, init })
    return {
      ok: true,
      status: 200,
      json: async () => ({ data: [{ b64_json: png.toString('base64') }] }),
      text: async () => '',
    }
  }
  try {
    const rendered = await service.renderCharacter({ id: character.id, provider: 'openai' })
    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, 'https://api.openai.com/v1/images/generations')
    assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-test-1234')
    const sent = JSON.parse(calls[0].init.body)
    assert.equal(sent.model, 'gpt-image-1')
    assert.equal(sent.size, '1024x1536')
    assert.equal(sent.response_format, undefined)
    assert.ok(sent.prompt.includes('Avoid:'))
    assert.equal(rendered.render.ext, 'png')
    assert.equal(rendered.render.mime, 'image/png')
    assert.equal(rendered.render.format, 'natural')
    assert.equal(rendered.render.width, 1024)
    assert.equal(rendered.render.height, 1536)
    const located = await service.resolveImageFile(rendered.render.file)
    assert.deepEqual(await readFile(located.filePath), png)

    // 接口报错时透出错误信息
    globalThis.fetch = async () => ({ ok: false, status: 401, text: async () => '{"error":{"message":"invalid api key"}}' })
    await assert.rejects(
      service.renderCharacter({ id: character.id, provider: 'openai' }),
      error => error.code === 'IMAGE_REQUEST_FAILED' && error.message.includes('invalid api key'),
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('OpenAI 兼容接口：智谱 CogView / GLM-Image 尺寸映射到官方枚举', () => {
  assert.equal(openAISizeFor(896, 1152, 'cogview-3-flash'), '864x1152')
  assert.equal(openAISizeFor(864, 1536, 'cogview-3-flash'), '768x1344')
  assert.equal(openAISizeFor(832, 1216, 'cogview-3-flash'), '864x1152')
  assert.equal(openAISizeFor(1024, 1024, 'cogview-3-flash'), '1024x1024')
  assert.equal(openAISizeFor(1152, 896, 'cogview-3-flash'), '1152x864')
  assert.equal(openAISizeFor(1536, 864, 'cogview-3-flash'), '1344x768')
  assert.equal(openAISizeFor(896, 1152, 'glm-image'), '1088x1472')
  assert.equal(openAISizeFor(832, 1216, 'glm-image'), '1056x1568')
  assert.equal(openAISizeFor(864, 1536, 'glm-image'), '960x1728')
  assert.equal(openAISizeFor(1024, 1024, 'glm-image'), '1280x1280')
  assert.equal(openAISizeFor(1536, 864, 'glm-image'), '1728x960')
  // 其他模型保持原映射
  assert.equal(openAISizeFor(896, 1152, 'gpt-image-1'), '1024x1536')
  assert.equal(openAISizeFor(896, 1152, 'dall-e-3'), '1024x1792')
})

test('提示词预览、导出设定手稿与 schema 描述', async () => {  const { service } = await makeService()
  const preview = service.previewPrompts({ name: '草稿', fields: { hairColor: 'blue', action: 'sitting' } })
  assert.ok(preview.prompts.formats.sd.positive.includes('blue hair'))
  assert.equal(preview.prompts.formats.sd.params.width, 896)
  assert.throws(() => service.previewPrompts({ fields: { hairColor: 'rainbowz' } }), error => error.code === 'INVALID_FIELD_VALUE')
  assert.throws(() => service.previewPrompts({ fields: 'x' }), error => error.code === 'INVALID_INPUT')

  const { character } = await service.createCharacter({ name: 'AI 雪乃/测试', fields: { hairColor: 'blue' } })
  const exported = await service.exportHandoff({ id: character.id })
  assert.equal(exported.fileName, 'AI-雪乃-测试-设定手稿.md')
  assert.match(exported.markdown, /^# 角色设定手稿 · AI 雪乃\/测试/)
  assert.ok(exported.markdown.includes(character.id))
  await assert.rejects(service.exportHandoff({ id: 'c_missing' }), error => error.code === 'CHARACTER_NOT_FOUND')

  const schema = service.describeSchema()
  assert.equal(schema.version, PLUGIN_VERSION)
  assert.equal(schema.fields.length, 26)
  assert.equal(schema.groups.length, 4)
  assert.equal(schema.presets.length, 5)
  assert.ok(schema.formats.some(item => item.id === 'mj'))
  assert.ok(schema.providers.some(item => item.id === 'placeholder'))
  assert.ok(schema.negativeBase.includes('lowres'))
})

test('AI 补全设定：通过 ctx 读取 llm 与默认模型，返回建议与提示词预览', async () => {
  const llm = {
    stream(options) {
      const text = JSON.stringify({
        name: '蓝发猫娘',
        brief: '蓝色短发猫耳少女',
        fields: { hairColor: 'blue', marks: ['catEars', 'tail'], action: 'sitting' },
        notes: '按描述设定',
      })
      return (async function* () {
        yield { type: 'text-delta', text }
        yield { type: 'finish', reason: { kind: 'done' } }
      })()
    },
  }
  const ctx = {
    get(name) {
      if (name === 'llm') return llm
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'p', model: 'm' }) }
      return undefined
    },
  }
  const { service } = await makeService({ ctx })
  const result = await service.suggestFields({
    idea: '蓝色短发猫耳少女',
    name: '旧名字',
    fields: { hairStyle: 'bob' },
  })
  assert.equal(result.provider, 'p')
  assert.equal(result.model, 'm')
  assert.equal(result.suggestion.name, '蓝发猫娘')
  assert.equal(result.suggestion.fields.hairColor, 'blue')
  assert.equal(result.suggestion.fields.hairStyle, 'bob')
  assert.deepEqual(result.suggestion.fields.marks, ['catEars', 'tail'])
  assert.ok(result.preview.formats.sd.positive.includes('blue hair'))

  await assert.rejects(service.suggestFields({ idea: ' ' }), error => error.code === 'EMPTY_IDEA')
  await assert.rejects(service.suggestFields({ idea: '猫娘', fields: { hairColor: 'rainbowz' } }), error => error.code === 'INVALID_FIELD_VALUE')

  const { service: noCtx } = await makeService()
  await assert.rejects(noCtx.suggestFields({ idea: '猫娘' }), error => error.code === 'AI_UNAVAILABLE')
})
