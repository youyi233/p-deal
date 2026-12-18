import { readFile } from 'node:fs/promises'
import { createAnimeCharService, PLUGIN_VERSION } from './lib/service.js'
import { PROMPT_FORMATS } from './lib/schema.js'
import { AnimeCharError } from './lib/util.js'

export const name = 'dsh-animechar'
// connection 是硬依赖（面板要靠它的 fetch 路由）；模型服务通过 ctx.get 懒读取，
// 这样没有模型服务时插件照常加载，只是 AI 补全给出明确错误。
export const inject = ['connection']

const API = '/api/animechar'
const MAX_BODY_BYTES = 1024 * 1024

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}

async function readJson(request) {
  const declared = Number(request.headers.get('content-length') || 0)
  if (declared > MAX_BODY_BYTES) {
    throw new AnimeCharError('请求内容过大。', 'BODY_TOO_LARGE', 413)
  }
  const text = await request.text()
  if (text.length > MAX_BODY_BYTES) {
    throw new AnimeCharError('请求内容过大。', 'BODY_TOO_LARGE', 413)
  }
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new AnimeCharError('请求内容不是有效的 JSON。', 'INVALID_JSON', 400)
  }
}

function failure(error) {
  const status = Number.isInteger(error?.status) ? error.status : 500
  return json({
    error: error?.message || '操作失败。',
    code: error?.code || 'INTERNAL_ERROR',
  }, status)
}

function installTools(ctx, service) {
  const output = {
    schema: { type: 'object', additionalProperties: true },
    render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
  }

  ctx.effect(() => ctx.tools.register({
    name: 'animechar',
    description: [
      '二次元角色工坊：按参数设计角色（外貌/服装/动作镜头/画面），生成可直接交给图像模型的准确提示词'
        + '（SD 标签、NovelAI、Midjourney、自然语言），并可调用已配置的图像服务生成图片。',
      '操作：schema 查看全部字段与可选值；state 列出角色；create/update/remove 管理角色；'
        + 'prompt 取提示词；render 生成图片（provider=external 时只写外部 AI 出图任务，不调用任何模型）；'
        + 'tasks 列出等待外部 AI 出图的任务；deliver 把外部 AI 出的图导入画廊；cancelTask 取消任务；'
        + 'suggest 用当前 DSH 模型把一句中文描述补全成角色参数；'
        + 'export 输出可交给外部 AI 的 Markdown 设定手稿；settings/saveSettings 读写图像服务与 Git 保存配置；'
        + 'git 查看 Git 保存状态；gitSync 立即把角色 / 手稿 / 图片分类写入本地 p-deal 仓库并提交推送。',
      '角色数据保存在本机 ~/.dsh-animechar/data.json。启用 Git 保存后，写入操作结束后静默 2 分钟'
        + '（可配置）会自动提交推送；Git 地址、分支、令牌在 settings.git 里配置。',
    ].join(' '),
    output,
    parameters: {
      type: 'object',
      required: ['action'],
      additionalProperties: false,
      properties: {
        action: {
          type: 'string',
          enum: [
            'schema', 'state', 'get', 'create', 'update', 'remove', 'duplicate',
            'prompt', 'render', 'removeRender', 'deliver', 'tasks', 'cancelTask',
            'suggest', 'export', 'settings', 'saveSettings', 'git', 'gitSync',
          ],
          description: '要执行的操作。',
        },
        id: { type: 'string', description: '角色 ID（get/update/remove/duplicate/prompt/render/removeRender/export 需要）。' },
        name: { type: 'string', description: '角色名（create/update）。' },
        brief: { type: 'string', description: '一句话中文设定（create/update/suggest）。' },
        fields: {
          type: 'object',
          additionalProperties: true,
          description: '角色参数字段补丁，键名与 schema 返回的 fields[].key 一致，值为选项 id（多选为 id 数组）或文本。'
            + 'update 时只改传入的字段；select 传空字符串恢复默认，multi 传 [] 清空。',
        },
        presetId: { type: 'string', description: 'create 时用作底稿的内置预设 ID，见 schema 返回的 presets。' },
        idea: { type: 'string', description: 'suggest 时的一句话中文描述 / 修改要求（最多 2000 字）。' },
        provider: {
          type: 'string',
          enum: ['placeholder', 'external', 'sdwebui', 'openai'],
          description: 'render 使用的图像提供方，省略时用当前配置；placeholder 为本地占位设定卡，external 只写任务文件等外部 AI 交图。',
        },
        format: {
          type: 'string',
          enum: PROMPT_FORMATS.map(item => item.id),
          description: 'render 使用的提示词格式，省略时按提供方选择（sdwebui→sd、openai→natural、placeholder→sd）。',
        },
        seed: { type: 'integer', minimum: 0, maximum: 2147483647, description: 'render 的可选随机种子。' },
        note: { type: 'string', description: 'render 记录的备注（最多 200 字）。' },
        renderId: { type: 'string', description: 'removeRender 要删除的生成记录 ID。' },
        taskId: { type: 'string', description: 'deliver / cancelTask 的外部出图任务 ID（从 tasks 或 render 返回值获取）。' },
        imagePath: { type: 'string', description: 'deliver 时外部 AI 生成好的图片文件路径（png / jpg / webp / gif / svg）。' },
        model: { type: 'string', description: 'deliver 时记录的外部图像模型名称（可选，默认 external-ai）。' },
        message: { type: 'string', description: 'gitSync 的提交说明（可选，最多 500 字）。' },
        settings: {
          type: 'object',
          additionalProperties: true,
          description: 'saveSettings 的配置补丁：{provider, openai:{baseUrl, model, apiKey?, timeoutMs}, sdwebui:{baseUrl, steps, cfgScale, sampler, timeoutMs}, git:{enabled, repoUrl, branch, dir, autoPush, idleSeconds, authorName, authorEmail, token?}, clearApiKey?, clearGitToken?}。'
            + 'apiKey / git.token 留空表示保持原值，clearApiKey / clearGitToken: true 表示清空。',
        },
      },
    },
    async execute(args = {}) {
      switch (args.action) {
        case 'schema':
          return service.describeSchema()
        case 'state':
          return service.view()
        case 'get':
          return service.getCharacter(args.id)
        case 'create':
          return summarize(await service.createCharacter({
            name: args.name,
            brief: args.brief,
            presetId: args.presetId,
            fields: args.fields,
          }))
        case 'update':
          return summarize(await service.updateCharacter({
            id: args.id,
            name: args.name,
            brief: args.brief,
            fields: args.fields,
          }))
        case 'remove':
          return summarize(await service.removeCharacter({ id: args.id }))
        case 'duplicate':
          return summarize(await service.duplicateCharacter({ id: args.id }))
        case 'prompt': {
          const character = await service.getCharacter(args.id)
          if (args.format) {
            if (!PROMPT_FORMATS.some(item => item.id === args.format)) {
              throw new AnimeCharError(`不支持的提示词格式：${args.format}`, 'INVALID_FORMAT')
            }
            return { id: character.id, name: character.name, format: args.format, prompt: character.prompts.formats[args.format] }
          }
          return { id: character.id, name: character.name, prompts: character.prompts }
        }
        case 'render': {
          const result = await service.renderCharacter({
            id: args.id,
            provider: args.provider,
            format: args.format,
            seed: args.seed,
            note: args.note,
          })
          if (result.pending) return { pending: true, task: result.task, character: result.character }
          return { render: result.render, character: result.character }
        }
        case 'removeRender':
          return summarize(await service.removeRender({ id: args.id, renderId: args.renderId }))
        case 'tasks':
          return service.listTasks()
        case 'deliver': {
          const result = await service.deliverTask({
            taskId: args.taskId,
            filePath: args.imagePath,
            note: args.note,
            model: args.model,
          })
          return { render: result.render, character: result.character, taskId: result.taskId }
        }
        case 'cancelTask':
          return summarize(await service.cancelTask({ taskId: args.taskId }))
        case 'suggest': {
          const result = await service.suggestFields({
            idea: args.idea,
            name: args.name,
            brief: args.brief,
            fields: args.fields,
          })
          return {
            suggestion: result.suggestion,
            preview: {
              chips: result.preview.chips,
              sd: result.preview.formats.sd,
            },
            provider: result.provider,
            model: result.model,
          }
        }
        case 'export':
          return service.exportHandoff({ id: args.id })
        case 'settings':
          return (await service.view()).settings
        case 'saveSettings':
          return summarize(await service.saveSettings(args.settings || {}))
        case 'git':
          return service.gitStatus()
        case 'gitSync': {
          const sync = await service.syncGit({ message: args.message, reason: 'tool' })
          return { ok: true, sync, git: await service.gitStatus() }
        }
        default:
          throw new AnimeCharError(`未知操作：${args.action}`, 'UNKNOWN_ACTION')
      }
    },
  }))
}

// 给 Agent 的返回只保留本次操作的结果，不把整张角色列表和全部提示词塞回上下文。
function summarize(result) {
  const out = { ok: true }
  if (result.character) out.character = result.character
  if (result.removed) out.removed = result.removed
  if (result.canceled) out.canceled = result.canceled
  if (result.settings) out.settings = result.settings
  return out
}

export function apply(ctx, config = {}) {
  const service = createAnimeCharService({ ctx, options: config })
  // 插件卸载 / DSH 退出时清掉闲置同步计时器。
  if (typeof ctx.effect === 'function') ctx.effect(() => () => service.dispose())

  function route(path, methods, handler) {
    ctx.effect(() => ctx.connection.fetch.register({
      path: API + path,
      methods: Array.isArray(methods) ? methods : [methods],
      requestBody: 'buffered',
      async fetch(request) {
        try {
          // 写操作必须带自定义请求头，避免跨站表单误触发；GET 只读。
          if (request.method !== 'GET' && request.headers.get('X-AnimeChar-Action') !== '1') {
            return json({ error: '无效的操作请求。', code: 'ACTION_HEADER_REQUIRED' }, 403)
          }
          return await handler(request)
        } catch (error) {
          if (error?.name === 'AbortError') {
            return json({ error: '操作已取消。', code: 'ABORTED' }, 499)
          }
          return failure(error)
        }
      },
    }))
  }

  route('/health', 'GET', async () => json({
    ok: true,
    plugin: name,
    version: PLUGIN_VERSION,
    dataPath: service.dataPath,
  }))

  route('/state', 'GET', async () => json(await service.view()))

  route('/schema', 'GET', async () => json(service.describeSchema()))

  route('/settings', 'GET', async () => json((await service.view()).settings))

  route('/settings/save', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.saveSettings(body))
  })

  route('/character/create', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.createCharacter(body))
  })

  route('/character/update', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.updateCharacter(body))
  })

  route('/character/remove', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.removeCharacter(body))
  })

  route('/character/duplicate', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.duplicateCharacter(body))
  })

  route('/render', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.renderCharacter(body, request.signal))
  })

  route('/render/remove', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.removeRender(body))
  })

  // 外部 AI 出图队列：查看待办任务、交图、取消任务。
  route('/tasks', 'GET', async () => json(await service.listTasks()))

  route('/tasks/deliver', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.deliverTask(body))
  })

  route('/tasks/cancel', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.cancelTask(body))
  })

  route('/ai/suggest', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.suggestFields(body, request.signal))
  })

  route('/export', 'POST', async request => {
    const body = await readJson(request)
    return json(await service.exportHandoff(body))
  })

  route('/prompt/preview', 'POST', async request => {
    const body = await readJson(request)
    return json(service.previewPrompts(body))
  })

  route('/git/status', 'GET', async () => json(await service.gitStatus()))

  route('/git/sync', 'POST', async request => {
    const body = await readJson(request)
    const sync = await service.syncGit({
      message: typeof body.message === 'string' ? body.message : undefined,
      reason: 'manual',
    })
    return json({ ...sync, view: await service.view() })
  })

  route('/git/activity', 'POST', async () => json(service.noteActivity()))

  route('/image', 'GET', async request => {
    const url = new URL(request.url)
    const resolved = await service.resolveImageFile(url.searchParams.get('path'))
    const buffer = await readFile(resolved.filePath)
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': resolved.mime,
        'Content-Length': String(buffer.length),
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        // SVG 占位图里只有图形和文字；禁止脚本，即使被单独打开也不会执行任何东西。
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      },
    })
  })

  if (typeof ctx.inject === 'function') {
    ctx.inject(['tools'], toolCtx => installTools(toolCtx, service))
  } else if (ctx.tools?.register) {
    installTools(ctx, service)
  }
}
