import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { PLUGIN_VERSION } from '../lib/service.js'

const execFileAsync = promisify(execFile)
const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'cli.js')
const tempDirs = []

after(async () => {
  await Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true }).catch(() => {})))
})

async function makeEnv() {
  const root = await mkdtemp(join(tmpdir(), 'animechar-cli-'))
  tempDirs.push(root)
  const data = join(root, 'data.json')
  const config = join(root, 'config.json')
  return { root, data, config }
}

async function exec(args, { expectCode = 0 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, [CLI, ...args], {
      env: { ...process.env, DSH_ANIMECHAR_IMAGE_KEY: '' },
      encoding: 'utf8',
    })
    assert.equal(expectCode, 0, `预期命令失败但成功了：${args.join(' ')}\n${stdout}`)
    return { stdout, stderr, code: 0 }
  } catch (error) {
    if (expectCode === 0) {
      throw new Error(`命令失败：${args.join(' ')}\nexit=${error.code}\nstdout=${error.stdout}\nstderr=${error.stderr}`)
    }
    assert.equal(error.code, expectCode, `退出码不符：${args.join(' ')}\nstdout=${error.stdout}\nstderr=${error.stderr}`)
    return { stdout: error.stdout || '', stderr: error.stderr || '', code: error.code }
  }
}

async function gitExec(args, { cwd } = {}) {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        LC_ALL: 'C',
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.com',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.com',
      },
    })
    return { stdout }
  } catch (error) {
    throw new Error(`git ${args.join(' ')} 失败：${error.stderr || error.message}`)
  }
}

async function runJson(args, options) {
  const { stdout } = await exec([...args, '--json'], options)
  const parsed = JSON.parse(stdout.trim())
  return parsed
}

test('版本与帮助', async () => {
  const version = await exec(['--version'])
  assert.equal(version.stdout.trim(), `dsh-animechar ${PLUGIN_VERSION}`)
  const help = await exec(['--help'])
  assert.ok(help.stdout.includes('用法：dsh-animechar'))
  assert.ok(help.stdout.includes('prompt <角色ID>'))
  const empty = await exec([])
  assert.ok(empty.stdout.includes('用法：dsh-animechar'))
})

test('schema / presets 以 JSON 与纯文本输出', async () => {
  const { data, config } = await makeEnv()
  const schema = await runJson(['schema', '--data', data, '--config', config])
  assert.equal(schema.ok, true)
  assert.equal(schema.data.version, PLUGIN_VERSION)
  assert.equal(schema.data.fields.length, 26)
  assert.equal(schema.data.presets.length, 5)
  assert.ok(schema.data.fieldNotes.multi)

  const presets = await runJson(['presets', '--data', data, '--config', config])
  assert.equal(presets.data.length, 5)
  assert.ok(presets.data.some(preset => preset.id === 'cyberCatgirl'))

  const plain = await exec(['schema', '--data', data, '--config', config])
  assert.ok(plain.stdout.includes('字段说明（共 26 个字段）'))
  assert.ok(plain.stdout.includes('hairColor（发色，单选）'))
})

test('create / list / get / prompt / set / update 完整链路', async () => {
  const { data, config } = await makeEnv()
  const created = await runJson([
    'create', '--name', '雪乃', '--preset', 'genkiIdol',
    '--field', 'action=lookingBack', '--field', 'marks=catEars,tail',
    '--data', data, '--config', config,
  ])
  assert.equal(created.ok, true)
  const character = created.data
  assert.equal(character.name, '雪乃')
  assert.equal(character.fields.action, 'lookingBack')
  assert.deepEqual(character.fields.marks, ['catEars', 'tail'])
  assert.equal(character.fields.hairColor, 'pink')

  const list = await runJson(['list', '--data', data, '--config', config])
  assert.equal(list.data.length, 1)
  assert.equal(list.data[0].id, character.id)
  assert.equal(list.data[0].images, 0)

  const got = await runJson(['get', character.id, '--data', data, '--config', config])
  assert.equal(got.data.name, '雪乃')
  assert.ok(got.data.prompts.formats.sd.positive.includes('pink hair'))

  const promptAll = await runJson(['prompt', character.id, '--data', data, '--config', config])
  assert.equal(promptAll.data.format, undefined)
  assert.deepEqual(Object.keys(promptAll.data.formats).sort(), ['mj', 'nai', 'natural', 'sd'])
  assert.equal(promptAll.data.aspect, '3:4')

  const promptMj = await runJson(['prompt', character.id, '--format', 'mj', '--data', data, '--config', config])
  assert.equal(promptMj.data.format, 'mj')
  assert.ok(promptMj.data.positive.includes('--niji 6 --ar 3:4'))
  assert.equal(promptMj.data.params.width, 896)

  const promptPlain = await exec(['prompt', character.id, '--format', 'sd', '--data', data, '--config', config])
  assert.ok(promptPlain.stdout.includes('【SD 标签 · sd】'))
  assert.ok(promptPlain.stdout.includes('正向提示词：'))

  const updated = await runJson([
    'set', character.id, 'hairColor=blue', 'outfitStyle=hanfu', 'accessories=fan,lantern', 'name=雪乃二号',
    '--data', data, '--config', config,
  ])
  assert.equal(updated.data.name, '雪乃二号')
  assert.equal(updated.data.fields.hairColor, 'blue')
  assert.equal(updated.data.fields.outfitStyle, 'hanfu')
  assert.deepEqual(updated.data.fields.accessories, ['fan', 'lantern'])
  assert.equal(updated.data.prompts.formats.sd.positive.includes('blue hair'), true)

  const patched = await runJson([
    'update', character.id, '--fields', '{"action":"sitting","eyeColor":"gold"}', '--brief', '坐着的新设定',
    '--data', data, '--config', config,
  ])
  assert.equal(patched.data.fields.action, 'sitting')
  assert.equal(patched.data.fields.eyeColor, 'gold')
  assert.equal(patched.data.brief, '坐着的新设定')
  assert.equal(patched.data.fields.hairColor, 'blue')
})

test('render / renders / export / duplicate / remove', async () => {
  const { data, config, root } = await makeEnv()
  const created = await runJson(['create', '--name', '小葵', '--preset', 'genkiIdol', '--data', data, '--config', config])
  const id = created.data.id
  const common = ['--data', data, '--config', config]

  const rendered = await runJson(['render', id, '--provider', 'placeholder', '--seed', '42', '--note', '第一张', ...common])
  assert.equal(rendered.ok, true)
  assert.equal(rendered.data.render.ext, 'svg')
  assert.equal(rendered.data.render.seed, 42)
  assert.equal(rendered.data.render.note, '第一张')
  assert.equal(rendered.data.render.filePath.startsWith(root), true)
  assert.ok((await stat(rendered.data.render.filePath)).size > 500)
  assert.equal(rendered.data.character.gallery.length, 1)

  const renders = await runJson(['renders', id, ...common])
  assert.equal(renders.data.length, 1)
  assert.equal(renders.data[0].id, rendered.data.render.id)

  const exportJson = await runJson(['export', id, ...common])
  assert.equal(exportJson.data.fileName, '小葵-设定手稿.md')
  assert.ok(exportJson.data.markdown.startsWith('# 角色设定手稿 · 小葵'))

  const outFile = join(root, 'out', '手稿.md')
  const written = await runJson(['export', id, '--out', outFile, ...common])
  assert.equal(written.data.writtenTo, resolve(outFile))
  assert.ok((await readFile(resolve(outFile), 'utf8')).includes('## 二、可直接使用的提示词'))

  const copied = await runJson(['duplicate', id, ...common])
  assert.equal(copied.data.name, '小葵 副本')
  assert.notEqual(copied.data.id, id)

  const removed = await runJson(['remove', copied.data.id, ...common])
  assert.equal(removed.data.removed, copied.data.id)
  const list = await runJson(['list', ...common])
  assert.equal(list.data.length, 1)
})

test('config 查看与设置（API Key 脱敏）', async () => {
  const { data, config } = await makeEnv()
  const common = ['--data', data, '--config', config]
  const initial = await runJson(['config', ...common])
  assert.equal(initial.data.provider, 'placeholder')
  assert.equal(initial.data.openai.apiKeySet, false)

  const saved = await runJson([
    'config', 'set', 'provider', 'openai', 'openai.apiKey', 'sk-cli-secret-8888', 'openai.model', 'gpt-image-1',
    'sdwebui.steps', '32', 'sdwebui.cfgScale', '6.5', ...common,
  ])
  assert.equal(saved.data.provider, 'openai')
  assert.equal(saved.data.openai.apiKeySet, true)
  assert.equal(saved.data.openai.apiKeyHint, '****8888')
  assert.equal(saved.data.openai.model, 'gpt-image-1')
  assert.equal(saved.data.sdwebui.steps, 32)
  assert.equal(saved.data.sdwebui.cfgScale, 6.5)
  assert.equal(JSON.stringify(saved).includes('sk-cli-secret-8888'), false)

  const cleared = await runJson(['config', 'set', 'openai.clearApiKey', 'true', ...common])
  assert.equal(cleared.data.openai.apiKeySet, false)

  const plain = await exec(['config', ...common])
  assert.ok(plain.stdout.includes('"provider": "openai"'))
})

test('git enable / status / sync / disable 与写命令自动同步（本地裸仓库）', async () => {
  const { root, data, config } = await makeEnv()
  const bare = join(root, 'remote.git')
  await gitExec(['init', '--bare', bare])
  await gitExec(['symbolic-ref', 'HEAD', 'refs/heads/main'], { cwd: bare })
  const repoDir = join(root, 'p-deal')
  const common = ['--data', data, '--config', config]

  const before = await runJson(['git', 'status', ...common])
  assert.equal(before.data.enabled, false)
  const notEnabled = await runJson(['git', 'sync', ...common], { expectCode: 1 })
  assert.equal(notEnabled.ok, false)
  assert.equal(notEnabled.error.code, 'GIT_DISABLED')

  const enabled = await runJson(['git', 'enable', '--repo', bare, '--dir', repoDir, '--branch', 'main', ...common])
  assert.equal(enabled.data.settings.enabled, true)
  assert.equal(enabled.data.sync.ok, true)
  assert.equal(enabled.data.sync.committed, true)
  assert.equal(enabled.data.sync.pushed, true)
  assert.ok((await stat(join(repoDir, 'README.md'))).isFile())

  // 写命令自动同步：创建角色后远端多一条提交，JSON 输出里带 gitSync
  const created = await runJson(['create', '--name', '小葵', '--preset', 'genkiIdol', ...common])
  assert.equal(created.ok, true)
  assert.equal(created.gitSync.ok, true)
  assert.equal(created.gitSync.committed, true)
  assert.equal(created.gitSync.pushed, true)
  const treeAfterCreate = (await gitExec(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'])).stdout
  assert.ok(treeAfterCreate.includes(`characters/小葵-${created.data.id}.json`))
  assert.ok(treeAfterCreate.includes(`prompts/小葵-${created.data.id}.md`))

  // --no-sync 只写本地，不提交
  const countBefore = Number((await gitExec(['--git-dir', bare, 'rev-list', '--count', 'main'])).stdout.trim())
  const skipped = await runJson(['set', created.data.id, 'hairColor=blue', '--no-sync', ...common])
  assert.equal(skipped.gitSync, undefined)
  assert.equal(skipped.data.fields.hairColor, 'blue')
  const countAfterSkip = Number((await gitExec(['--git-dir', bare, 'rev-list', '--count', 'main'])).stdout.trim())
  assert.equal(countAfterSkip, countBefore)

  // 手动 git sync 使用自定提交说明，把跳过的改动补上
  const manual = await runJson(['git', 'sync', '--message', '手动同步', ...common])
  assert.equal(manual.data.ok, true)
  assert.equal(manual.data.committed, true)
  assert.equal(manual.data.message, '手动同步')
  const subject = (await gitExec(['--git-dir', bare, 'log', '-1', '--format=%s', 'main'])).stdout.trim()
  assert.equal(subject, '手动同步')
  const syncedJson = JSON.parse((await gitExec(['--git-dir', bare, 'show', `main:characters/小葵-${created.data.id}.json`])).stdout)
  assert.equal(syncedJson.fields.hairColor, 'blue')

  const status = await runJson(['git', 'status', ...common])
  assert.equal(status.data.dirty, false)
  assert.equal(status.data.lastSync.lastOk, true)
  const plainStatus = await exec(['git', 'status', ...common])
  assert.ok(plainStatus.stdout.includes('Git 保存：已启用'))
  const plainSync = await exec(['git', 'sync', ...common])
  assert.ok(plainSync.stdout.includes('没有需要同步的改动'))

  const rendered = await runJson(['render', created.data.id, '--provider', 'placeholder', ...common])
  assert.equal(rendered.gitSync.committed, true)
  const treeAfterRender = (await gitExec(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'])).stdout
  assert.ok(treeAfterRender.includes(`images/小葵-${created.data.id}/${rendered.data.render.fileName}`))

  const disabled = await runJson(['git', 'disable', ...common])
  assert.equal(disabled.data.settings.enabled, false)
  const afterDisable = await runJson(['duplicate', created.data.id, ...common])
  assert.equal(afterDisable.gitSync, undefined)
})

test('错误处理：JSON 模式返回 ok:false 与退出码 1，纯文本写到 stderr', async () => {
  const { data, config } = await makeEnv()
  const common = ['--data', data, '--config', config]

  const badField = await runJson(['create', '--name', '坏', '--field', 'hairColor=rainbowz', ...common], { expectCode: 1 })
  assert.equal(badField.ok, false)
  assert.equal(badField.error.code, 'INVALID_FIELD_VALUE')
  assert.match(badField.error.message, /发色/)

  const unknownCommand = await runJson(['frobnicate', ...common], { expectCode: 1 })
  assert.equal(unknownCommand.error.code, 'CLI_USAGE')

  const badJson = await runJson(['create', '--fields', '{not json}', ...common], { expectCode: 1 })
  assert.equal(badJson.error.code, 'CLI_USAGE')

  const missingId = await runJson(['get', 'c_missing', ...common], { expectCode: 1 })
  assert.equal(missingId.error.code, 'CHARACTER_NOT_FOUND')
  assert.equal(missingId.error.status, 404)

  const noId = await runJson(['get', ...common], { expectCode: 1 })
  assert.equal(noId.error.code, 'CLI_USAGE')

  const badFormat = await runJson(['create', '--name', 'x', ...common])
  assert.equal(badFormat.ok, true)
  const badPromptFormat = await runJson(['prompt', badFormat.data.id, '--format', 'nope', ...common], { expectCode: 1 })
  assert.equal(badPromptFormat.error.code, 'INVALID_FORMAT')

  const pairError = await runJson(['config', 'set', 'provider', ...common], { expectCode: 1 })
  assert.equal(pairError.error.code, 'CLI_USAGE')

  const plainError = await exec(['get', 'c_missing', ...common], { expectCode: 1 })
  assert.equal(plainError.stdout.trim(), '')
  assert.ok(plainError.stderr.includes('错误：找不到角色：c_missing'))
})
