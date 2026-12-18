#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { PROMPT_FORMATS } from './lib/schema.js'
import { createAnimeCharService, PLUGIN_VERSION } from './lib/service.js'
import { AnimeCharError, isPlainObject } from './lib/util.js'

const HELP = `dsh-animechar ${PLUGIN_VERSION} — 二次元角色工坊命令行（供外部 AI / 脚本操作）

用法：dsh-animechar <命令> [参数] [--json] [--data <数据文件>] [--config <配置文件>]

角色管理：
  schema                                     输出全部字段、可选值、预设与图像提供方（外部 AI 先读这个）
  presets                                    列出内置预设
  list                                       列出全部角色
  get <角色ID>                               查看角色（含四种格式的提示词）
  create [--name 名字] [--brief 设定] [--preset 预设ID] [--fields '<JSON>'] [--field key=value]...
                                             新建角色；--fields 与 --field 会合并到预设/默认字段上
  update <角色ID> [--name 名字] [--brief 设定] [--fields '<JSON>'] [--field key=value]...
                                             更新角色；只改传入的字段，多选字段用逗号分隔
  set <角色ID> key=value [key=value ...]     快捷修改：key 可以是字段 key、name 或 brief
  duplicate <角色ID>                         复制角色
  remove <角色ID>                            删除角色（连同它的生成图片）

提示词与出图：
  prompt <角色ID> [--format sd|nai|mj|natural|all]   输出提示词；默认 all（四种格式全给）
  render <角色ID> [--provider placeholder|sdwebui|openai] [--format sd|nai|mj|natural]
                  [--seed 整数] [--note 备注]         生成图片并记录到画廊
  renders <角色ID>                           列出生成记录
  export <角色ID> [--out 文件.md]            输出可交给外部 AI 的 Markdown 设定手稿

配置：
  config                                     查看当前图像服务配置（API Key 脱敏）
  config set provider placeholder|sdwebui|openai
  config set openai.baseUrl|openai.model|openai.apiKey|sdwebui.baseUrl|sdwebui.sampler <值>
  config set openai.timeoutMs|openai.clearApiKey|sdwebui.steps|sdwebui.cfgScale|sdwebui.timeoutMs <值>
  config set git.enabled|git.autoPush true|false  ·  git.repoUrl|git.branch|git.dir <值>
  config set git.idleSeconds|git.authorName|git.authorEmail|git.token <值>  ·  git.clearToken true

Git 保存（p-deal 仓库，角色 / 手稿 / 图片分类保存）：
  git [status]                               查看 Git 保存状态（仓库、分支、本地目录、上次同步）
  git enable --repo <Git地址> [--branch main] [--dir 本地目录] [--idle 120]
             [--author-name 名称] [--author-email 邮箱] [--token 令牌] [--no-push]
                                             启用 Git 保存并立即同步一次（提交并按需推送）
  git sync [--message 提交说明]               立即把数据分类写入本地 p-deal 仓库并提交推送
  git disable                                关闭 Git 保存（不再自动同步，数据仍在本机）

全局参数：
  --json            以 {"ok":true,"data":...} / {"ok":false,"error":{...}} 输出，便于程序解析
  --data <文件>     指定数据文件（默认 ~/.dsh-animechar/data.json，或环境变量 DSH_ANIMECHAR_DATA）
  --config <文件>   指定配置文件（默认 ~/.dsh-animechar/config.json，或环境变量 DSH_ANIMECHAR_CONFIG）
  --no-sync         本次写操作后不自动同步 Git（启用 Git 保存时，默认每个写命令都会同步一次）
  --help, help      显示本帮助
  --version         显示版本号

示例：
  dsh-animechar schema --json
  dsh-animechar create --name 雪乃 --preset genkiIdol --field action=lookingBack --field marks=catEars,tail --json
  dsh-animechar set <id> hairColor=blue outfitStyle=hanfu accessories=fan,lantern
  dsh-animechar prompt <id> --format sd --json
  dsh-animechar render <id> --provider placeholder --json
  dsh-animechar config set provider sdwebui
  dsh-animechar render <id> --seed 42 --json
  dsh-animechar git enable --repo https://github.com/youyi233/p-deal-data.git --idle 120 --json
  dsh-animechar git sync --message "更新角色设定" --json

数据与配置保存在本机 ~/.dsh-animechar/；图像密钥可用环境变量 DSH_ANIMECHAR_IMAGE_KEY 提供，
Git 访问令牌可用环境变量 DSH_ANIMECHAR_GIT_TOKEN 提供（都优先于配置文件）。
启用 Git 保存后，角色存到 <本地目录>/characters/、手稿存到 prompts/、图片存到 images/<角色名>-<角色ID>/，
写入命令结束时会自动提交推送；插件面板内则是在所有操作停手 2 分钟（可配置）后自动同步。
退出码：0 成功；1 参数/业务错误；2 未预期的内部错误。`

// 这些开关不带参数值，后面跟的命令名不能被它们吞掉。
const BOOLEAN_FLAGS = new Set(['json', 'help', 'h', 'version', 'V', 'clearApiKey', 'no-sync', 'no-push'])

function parseArgv(argv) {
  const flags = {}
  const positionals = []
  const setFlag = (key, value) => {
    if (key in flags) {
      flags[key] = Array.isArray(flags[key]) ? [...flags[key], value] : [flags[key], value]
    } else {
      flags[key] = value
    }
  }
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]
    if (token === '--') {
      positionals.push(...argv.slice(index + 1))
      break
    }
    if (token.startsWith('--')) {
      const eq = token.indexOf('=')
      if (eq > 2) {
        setFlag(token.slice(2, eq), token.slice(eq + 1))
        continue
      }
      const key = token.slice(2)
      if (BOOLEAN_FLAGS.has(key)) {
        setFlag(key, true)
        continue
      }
      const next = argv[index + 1]
      if (next !== undefined && !next.startsWith('--')) {
        setFlag(key, next)
        index += 1
      } else {
        setFlag(key, true)
      }
      continue
    }
    positionals.push(token)
  }
  return { flags, positionals }
}

function lastFlag(flags, key) {
  const value = flags[key]
  return Array.isArray(value) ? value[value.length - 1] : value
}

function allFlags(flags, key) {
  const value = flags[key]
  if (value === undefined) return []
  return Array.isArray(value) ? value : [value]
}

function parseJsonFlag(flags, key) {
  const value = lastFlag(flags, key)
  if (value === undefined) return undefined
  if (value === true) throw new AnimeCharError(`--${key} 需要一个 JSON 字符串参数。`, 'CLI_USAGE')
  try {
    return JSON.parse(String(value))
  } catch (error) {
    throw new AnimeCharError(`--${key} 不是有效的 JSON：${error.message}`, 'CLI_USAGE')
  }
}

function parseAssignments(pairs) {
  const result = { fields: {}, name: undefined, brief: undefined }
  for (const pair of pairs) {
    if (typeof pair !== 'string' || !pair.includes('=')) {
      throw new AnimeCharError(`无法解析参数：${String(pair)}，应为 key=value 形式。`, 'CLI_USAGE')
    }
    const eq = pair.indexOf('=')
    const key = pair.slice(0, eq).trim()
    const value = pair.slice(eq + 1)
    if (!key) throw new AnimeCharError(`无法解析参数：${pair}，key 不能为空。`, 'CLI_USAGE')
    if (key === 'name') result.name = value
    else if (key === 'brief') result.brief = value
    else result.fields[key] = value
  }
  return result
}

function mergeFieldInputs(flags, extraPairs = []) {
  const fields = {}
  const json = parseJsonFlag(flags, 'fields')
  if (json !== undefined) {
    if (!isPlainObject(json)) throw new AnimeCharError('--fields 必须是 JSON 对象，例如 \'{"hairColor":"blue"}\'。', 'CLI_USAGE')
    Object.assign(fields, json)
  }
  const parsed = parseAssignments([...allFlags(flags, 'field'), ...extraPairs])
  Object.assign(fields, parsed.fields)
  return { fields, name: parsed.name, brief: parsed.brief }
}

function fmtParams(params) {
  if (!params) return ''
  return Object.entries(params).map(([key, value]) => `${key}=${typeof value === 'string' ? value : JSON.stringify(value)}`).join('  ')
}

function printCharacter(character) {
  const out = []
  out.push(`${character.name}  (${character.id})`)
  if (character.brief) out.push(`设定：${character.brief}`)
  const chips = character.prompts?.chips || []
  if (chips.length) out.push(`参数：${chips.map(chip => `${chip.label}:${chip.text}`).join(' | ')}`)
  out.push(`画幅：${character.prompts?.aspect}（${character.prompts?.sizeLabel}）  图片：${character.gallery?.length || 0} 张`)
  out.push(`更新：${character.updatedAt}`)
  return out.join('\n')
}

function printPrompt(character, format) {
  const prompts = character.prompts
  const formats = format && format !== 'all' ? [PROMPT_FORMATS.find(item => item.id === format)].filter(Boolean) : PROMPT_FORMATS
  if (!formats.length) {
    throw new AnimeCharError(`不支持的提示词格式：${format}。可选：sd、nai、mj、natural、all`, 'INVALID_FORMAT')
  }
  const blocks = []
  for (const item of formats) {
    const prompt = prompts.formats[item.id]
    const lines = [`【${item.label} · ${item.id}】`]
    lines.push('正向提示词：')
    lines.push(prompt.positive)
    lines.push('负面提示词：')
    lines.push(prompt.negative || '(无)')
    if (prompt.params) lines.push(`推荐参数：${fmtParams(prompt.params)}`)
    blocks.push(lines.join('\n'))
  }
  return blocks.join('\n\n')
}

function configPatchFromPairs(pairs) {
  if (pairs.length === 0) throw new AnimeCharError('config set 需要至少一个 key value 参数。', 'CLI_USAGE')
  if (pairs.length % 2 !== 0) throw new AnimeCharError('config set 的 key 和 value 必须成对出现。', 'CLI_USAGE')
  const patch = {}
  for (let index = 0; index < pairs.length; index += 2) {
    const key = String(pairs[index]).trim()
    const raw = String(pairs[index + 1])
    if (key === 'provider') patch.provider = raw
    else if (key === 'clearApiKey') patch.clearApiKey = raw !== 'false' && raw !== '0'
    else if (key === 'openai.clearApiKey') patch.clearApiKey = raw !== 'false' && raw !== '0'
    else if (key.startsWith('openai.')) {
      const sub = key.slice('openai.'.length)
      if (!['baseUrl', 'model', 'apiKey', 'timeoutMs'].includes(sub)) {
        throw new AnimeCharError(`未知配置项：${key}`, 'CLI_USAGE')
      }
      patch.openai = { ...(patch.openai || {}), [sub]: sub === 'timeoutMs' ? Number(raw) : raw }
    } else if (key.startsWith('sdwebui.')) {
      const sub = key.slice('sdwebui.'.length)
      if (!['baseUrl', 'steps', 'cfgScale', 'sampler', 'timeoutMs'].includes(sub)) {
        throw new AnimeCharError(`未知配置项：${key}`, 'CLI_USAGE')
      }
      patch.sdwebui = { ...(patch.sdwebui || {}), [sub]: ['steps', 'cfgScale', 'timeoutMs'].includes(sub) ? Number(raw) : raw }
    } else if (key.startsWith('git.')) {
      const sub = key.slice('git.'.length)
      const truthy = raw !== 'false' && raw !== '0'
      if (sub === 'enabled' || sub === 'autoPush') {
        patch.git = { ...(patch.git || {}), [sub]: truthy }
      } else if (sub === 'idleSeconds') {
        patch.git = { ...(patch.git || {}), idleSeconds: Number(raw) }
      } else if (['repoUrl', 'branch', 'dir', 'authorName', 'authorEmail', 'token'].includes(sub)) {
        patch.git = { ...(patch.git || {}), [sub]: raw }
      } else if (sub === 'clearToken' || sub === 'clearGitToken') {
        patch.clearGitToken = truthy
      } else {
        throw new AnimeCharError(`未知配置项：${key}`, 'CLI_USAGE')
      }
    } else if (key === 'clearGitToken') {
      patch.clearGitToken = raw !== 'false' && raw !== '0'
    } else {
      throw new AnimeCharError(`未知配置项：${key}`, 'CLI_USAGE')
    }
  }
  return patch
}

function syncNote(sync) {
  if (!sync) return ''
  if (sync.ok === false) return `\nGit 同步失败：${sync.error?.message || '未知错误'}`
  if (sync.committed) return `\nGit：已同步${sync.pushed ? '并推送' : '到本地仓库'}，提交 ${sync.commit}`
  if (sync.pushed) return '\nGit：远端已是最新'
  return '\nGit：没有需要同步的改动'
}

// CLI 进程是一次性的：启用 Git 保存时，写命令结束后立即同步一次（--no-sync 可跳过）。
async function maybeAutoSync(service, flags) {
  const skip = flags['no-sync'] === true || flags['no-sync'] === 'true'
  if (skip) return null
  const status = await service.gitStatus()
  if (!status.enabled || !status.repoUrl) return null
  try {
    return await service.syncGit({ reason: 'cli' })
  } catch (error) {
    process.stderr.write(`Git 同步失败：${error?.message || '未知错误'}\n`)
    return { ok: false, error: { message: error?.message || '同步失败', code: error?.code || 'GIT_SYNC_FAILED' } }
  }
}

async function run(argv) {
  const { flags, positionals } = parseArgv(argv)
  const jsonMode = flags.json === true || flags.json === 'true'
  if (flags.version === true || flags.V === true) {
    return { plain: `dsh-animechar ${PLUGIN_VERSION}` }
  }
  if (flags.help === true || flags.h === true || positionals[0] === 'help' || positionals.length === 0) {
    return { plain: HELP }
  }
  const command = positionals[0]
  const args = positionals.slice(1)
  const service = createAnimeCharService({
    options: {
      dataPath: lastFlag(flags, 'data'),
      configPath: lastFlag(flags, 'config'),
      env: process.env,
      // CLI 是短命进程，不走插件里的闲置计时器，而是写命令结束时主动同步。
      autoSync: false,
    },
  })

  const needId = () => {
    if (!args[0]) throw new AnimeCharError(`${command} 需要提供角色 ID。可以先执行 list 查看。`, 'CLI_USAGE')
    return args[0]
  }

  switch (command) {
    case 'schema': {
      const schema = service.describeSchema()
      if (jsonMode) return { data: schema }
      const lines = [`dsh-animechar ${schema.version} 字段说明（共 ${schema.fields.length} 个字段）`, '']
      for (const group of schema.groups) {
        lines.push(`## ${group.label}（${group.id}）`)
        for (const field of schema.fields.filter(item => item.group === group.id)) {
          if (field.type === 'text') {
            lines.push(`  ${field.key}（${field.label}）: 文本，最多 ${field.max} 字`)
          } else {
            const kind = field.type === 'multi' ? '多选数组' : '单选'
            lines.push(`  ${field.key}（${field.label}，${kind}）: ${field.options.map(option => `${option.id}=${option.zh}`).join('、')}`)
          }
        }
        lines.push('')
      }
      lines.push(`预设：${schema.presets.map(preset => `${preset.id}（${preset.name}）`).join('、')}`)
      lines.push(`提示词格式：${schema.formats.map(item => `${item.id}（${item.label}）`).join('、')}`)
      lines.push(`图像提供方：${schema.providers.map(item => `${item.id}（${item.label}）`).join('、')}`)
      return { plain: lines.join('\n') }
    }
    case 'presets': {
      const presets = service.describeSchema().presets
      if (jsonMode) return { data: presets }
      return { plain: presets.map(preset => `${preset.id}\t${preset.name}\t${preset.tag}\n  ${preset.brief}`).join('\n') }
    }
    case 'list': {
      const data = await service.view()
      if (jsonMode) {
        return {
          data: data.characters.map(character => ({
            id: character.id,
            name: character.name,
            brief: character.brief,
            images: character.gallery.length,
            updatedAt: character.updatedAt,
          })),
        }
      }
      if (data.characters.length === 0) return { plain: '还没有角色。用 create 新建一个，例如：dsh-animechar create --name 雪乃 --preset genkiIdol' }
      return {
        plain: data.characters.map(character => `${character.id}  ${character.name}  [${character.gallery.length} 张图]  ${character.brief}`).join('\n'),
      }
    }
    case 'get': {
      const character = await service.getCharacter(needId())
      if (jsonMode) return { data: character }
      return { plain: printCharacter(character) }
    }
    case 'create': {
      const { fields, name, brief } = mergeFieldInputs(flags)
      const result = await service.createCharacter({
        name: typeof name === 'string' ? name : lastFlag(flags, 'name'),
        brief: typeof brief === 'string' ? brief : lastFlag(flags, 'brief'),
        presetId: lastFlag(flags, 'preset'),
        fields,
      })
      const sync = await maybeAutoSync(service, flags)
      if (jsonMode) return { data: result.character, gitSync: sync || undefined }
      return {
        plain: `已创建：${result.character.name}\nID：${result.character.id}\n\n提示词（sd）：\n${result.character.prompts.formats.sd.positive}${syncNote(sync)}`,
      }
    }
    case 'update':
    case 'set': {
      const id = needId()
      const pairs = args.slice(1)
      const { fields, name, brief } = command === 'set'
        ? parseAssignments(pairs)
        : mergeFieldInputs(flags)
      const result = await service.updateCharacter({
        id,
        name: name !== undefined ? name : lastFlag(flags, 'name'),
        brief: brief !== undefined ? brief : lastFlag(flags, 'brief'),
        fields: Object.keys(fields).length ? fields : undefined,
      })
      const sync = await maybeAutoSync(service, flags)
      if (jsonMode) return { data: result.character, gitSync: sync || undefined }
      return { plain: `已更新：${result.character.name}（${result.character.id}）${syncNote(sync)}` }
    }
    case 'duplicate': {
      const result = await service.duplicateCharacter({ id: needId() })
      const sync = await maybeAutoSync(service, flags)
      if (jsonMode) return { data: result.character, gitSync: sync || undefined }
      return { plain: `已复制为：${result.character.name}\nID：${result.character.id}${syncNote(sync)}` }
    }
    case 'remove': {
      const id = needId()
      const result = await service.removeCharacter({ id })
      const sync = await maybeAutoSync(service, flags)
      if (jsonMode) return { data: { removed: result.removed }, gitSync: sync || undefined }
      return { plain: `已删除角色：${id}${syncNote(sync)}` }
    }
    case 'prompt': {
      const character = await service.getCharacter(needId())
      const format = lastFlag(flags, 'format') || 'all'
      if (format !== 'all' && !PROMPT_FORMATS.some(item => item.id === format)) {
        throw new AnimeCharError(`不支持的提示词格式：${format}。可选：sd、nai、mj、natural、all`, 'INVALID_FORMAT')
      }
      if (jsonMode) {
        return {
          data: format === 'all'
            ? { id: character.id, name: character.name, aspect: character.prompts.aspect, formats: character.prompts.formats, chips: character.prompts.chips }
            : { id: character.id, name: character.name, format, ...character.prompts.formats[format] },
        }
      }
      return { plain: printPrompt(character, format) }
    }
    case 'render': {
      const id = needId()
      const result = await service.renderCharacter({
        id,
        provider: lastFlag(flags, 'provider'),
        format: lastFlag(flags, 'format'),
        seed: lastFlag(flags, 'seed'),
        note: typeof lastFlag(flags, 'note') === 'string' ? lastFlag(flags, 'note') : undefined,
      })
      const filePath = resolve(dirname(service.dataPath), result.render.file)
      const sync = await maybeAutoSync(service, flags)
      if (jsonMode) return { data: { render: { ...result.render, filePath }, character: result.character }, gitSync: sync || undefined }
      return {
        plain: [
          `已生成图片：${result.render.id}`,
          `提供方：${result.render.provider}${result.render.model ? `（${result.render.model}）` : ''}  格式：${result.render.format}  尺寸：${result.render.width}x${result.render.height}`,
          `文件：${filePath}`,
          `提示词：${result.render.prompt.slice(0, 300)}${result.render.prompt.length > 300 ? '…' : ''}${syncNote(sync)}`,
        ].join('\n'),
      }
    }
    case 'renders': {
      const character = await service.getCharacter(needId())
      const renders = character.gallery.map(render => ({ ...render, filePath: resolve(dirname(service.dataPath), render.file) }))
      if (jsonMode) return { data: renders }
      if (!renders.length) return { plain: '这个角色还没有生成过图片。' }
      return {
        plain: renders.map(render => `${render.id}  ${render.createdAt}  ${render.provider}/${render.model || '-'}  ${render.width}x${render.height}  ${render.filePath}`).join('\n'),
      }
    }
    case 'export': {
      const result = await service.exportHandoff({ id: needId() })
      const out = lastFlag(flags, 'out')
      if (typeof out === 'string' && out) {
        const target = resolve(out)
        await mkdir(dirname(target), { recursive: true })
        await writeFile(target, result.markdown, 'utf8')
        if (jsonMode) return { data: { ...result, writtenTo: target } }
        return { plain: `已导出：${target}` }
      }
      if (jsonMode) return { data: result }
      return { plain: result.markdown }
    }
    case 'git': {
      const sub = args[0] || 'status'
      if (sub === 'enable') {
        const repo = lastFlag(flags, 'repo')
        if (typeof repo !== 'string' || !repo.trim()) {
          throw new AnimeCharError('git enable 需要 --repo <Git 地址>，例如 --repo https://github.com/youyi233/p-deal-data.git', 'CLI_USAGE')
        }
        const branch = lastFlag(flags, 'branch')
        const dir = lastFlag(flags, 'dir')
        const idle = lastFlag(flags, 'idle')
        const authorName = lastFlag(flags, 'author-name')
        const authorEmail = lastFlag(flags, 'author-email')
        const token = lastFlag(flags, 'token')
        const gitPatch = {
          enabled: true,
          repoUrl: repo,
          autoPush: !(flags['no-push'] === true || flags['no-push'] === 'true'),
          ...(typeof branch === 'string' ? { branch } : {}),
          ...(typeof dir === 'string' ? { dir } : {}),
          ...(idle !== undefined && idle !== true ? { idleSeconds: Number(idle) } : {}),
          ...(typeof authorName === 'string' ? { authorName } : {}),
          ...(typeof authorEmail === 'string' ? { authorEmail } : {}),
          ...(typeof token === 'string' ? { token } : {}),
        }
        const saved = await service.saveSettings({ git: gitPatch })
        const sync = await maybeAutoSync(service, flags)
        const status = await service.gitStatus()
        if (jsonMode) return { data: { settings: saved.settings.git, sync, git: status } }
        return {
          plain: [
            `已启用 Git 保存：${status.repoUrl}`,
            `分支：${status.branch}  本地目录：${status.dir}  自动推送：${status.autoPush ? '是' : '否'}  静默等待：${status.idleSeconds} 秒${syncNote(sync)}`,
          ].join('\n'),
        }
      }
      if (sub === 'disable') {
        const saved = await service.saveSettings({ git: { enabled: false } })
        if (jsonMode) return { data: { settings: saved.settings.git, git: await service.gitStatus() } }
        return { plain: '已关闭 Git 保存（数据仍保留在本机，不再自动同步）。' }
      }
      if (sub === 'sync') {
        const message = lastFlag(flags, 'message')
        const result = await service.syncGit({
          message: typeof message === 'string' ? message : undefined,
          reason: 'cli',
        })
        if (jsonMode) return { data: result }
        if (result.committed) {
          return {
            plain: [
              `Git 同步完成：${result.dir}`,
              `提交：${result.commit}（${result.pushed ? `已推送到 ${result.branch}` : '只提交到本地，未推送'}）`,
              `文件：${result.counts.files} 个（角色 ${result.counts.characters}、手稿 ${result.counts.prompts}、图片 ${result.counts.images}）  本次写入 ${result.written}、删除 ${result.removed}`,
            ].join('\n'),
          }
        }
        return { plain: result.pushed ? `Git：没有新改动，本地提交已推送（${result.commit}）` : 'Git：没有需要同步的改动。' }
      }
      if (sub === 'status') {
        const status = await service.gitStatus()
        if (jsonMode) return { data: status }
        const last = status.lastSync
        const lines = [
          `Git 保存：${status.enabled ? '已启用' : '未启用'}`,
          `仓库：${status.repoUrl || '（未填写）'}`,
          `分支：${status.branch}  自动推送：${status.autoPush ? '是' : '否'}  静默等待：${status.idleSeconds} 秒`,
          `本地目录：${status.dir}`,
          `待同步：${status.dirty ? '是' : '否'}${status.syncing ? '（同步中）' : ''}`,
        ]
        if (last?.lastOk === false && last.lastError) lines.push(`上次同步失败：${last.lastError.message}`)
        else if (last?.lastSyncAt) lines.push(`上次同步：${last.lastSyncAt}${last.commit ? `（提交 ${last.commit}${last.pushed ? '，已推送' : ''}）` : ''}`)
        else lines.push('上次同步：还没有同步过')
        return { plain: lines.join('\n') }
      }
      throw new AnimeCharError(`未知的 git 子命令：${sub}。可用：status、sync、enable、disable`, 'CLI_USAGE')
    }
    case 'config': {
      if (args[0] === 'set') {
        const patch = configPatchFromPairs(args.slice(1))
        const result = await service.saveSettings(patch)
        if (jsonMode) return { data: result.settings }
        return { plain: `已保存配置。\n${JSON.stringify(result.settings, null, 2)}` }
      }
      const settings = (await service.view()).settings
      if (jsonMode) return { data: settings }
      return { plain: JSON.stringify(settings, null, 2) }
    }
    default:
      throw new AnimeCharError(`未知命令：${command}。执行 help 查看用法。`, 'CLI_USAGE')
  }
}

async function main() {
  const argv = process.argv.slice(2)
  const jsonMode = argv.some(token => token === '--json' || token.startsWith('--json='))
  try {
    const result = await run(argv)
    if (result.plain !== undefined) process.stdout.write(`${result.plain}\n`)
    else if (result.data !== undefined) {
      // --json 模式下统一包装成 {ok:true,data}，方便外部 AI 稳定解析；启用 Git 时附带本次同步结果。
      const payload = { ok: true, data: result.data }
      if (result.gitSync) payload.gitSync = result.gitSync
      process.stdout.write(`${JSON.stringify(payload)}\n`)
    }
    process.exitCode = 0
  } catch (error) {
    const isKnown = error instanceof AnimeCharError
    if (jsonMode) {
      process.stdout.write(`${JSON.stringify({
        ok: false,
        error: {
          message: error?.message || '操作失败',
          code: error?.code || (isKnown ? 'CLI_USAGE' : 'INTERNAL_ERROR'),
          status: Number.isInteger(error?.status) ? error.status : (isKnown ? 400 : 500),
        },
      })}\n`)
    } else {
      process.stderr.write(`错误：${error?.message || '操作失败'}\n`)
      if (!isKnown && error?.stack && process.env.DSH_ANIMECHAR_DEBUG) process.stderr.write(`${error.stack}\n`)
    }
    process.exitCode = isKnown ? 1 : 2
  }
}

// 直接执行脚本时启动；被测试 import 时只导出 run，避免副作用。
const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href
if (isDirectRun) main()

export { run }
