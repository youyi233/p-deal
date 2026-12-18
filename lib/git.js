import { execFile } from 'node:child_process'
import { mkdir, open, readdir, readFile, rename, rm, rmdir, stat, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, parse as parsePath, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { buildHandoffMarkdown } from './prompt.js'
import { AnimeCharError, clip, isPlainObject, isoNow } from './util.js'

const execFileAsync = promisify(execFile)

export const GIT_DEFAULT_IDLE_SECONDS = 120
export const GIT_DEFAULT_DIR_NAME = 'p-deal'
export const GIT_MANIFEST_FILE = '.animechar-manifest.json'

const GIT_LOCK_STALE_MS = 5 * 60 * 1000
const GIT_LOCK_WAIT_MS = 10000
const GIT_LOCK_RETRY_MS = 150
const GIT_TIMEOUT_MS = 120000
const GIT_MAX_BUFFER = 8 * 1024 * 1024
const MAX_REPO_IMAGE_BYTES = 60 * 1024 * 1024

function sleep(ms) {
  return new Promise(resolveSleep => setTimeout(resolveSleep, ms))
}

// 用角色名生成跨平台安全的短目录名：保留中英文和数字，其余字符折成单个 '-'。
export function gitSlug(text, fallback = 'character') {
  const cleaned = String(text ?? '')
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  const short = Array.from(cleaned).slice(0, 24).join('').replace(/-+$/g, '')
  return short || fallback
}

// 角色在仓库里的目录名：<角色名 slug>-<角色ID>，ID 保证唯一且改名后不会互相覆盖。
export function characterFolderName(character) {
  const id = String(character?.id ?? '').replace(/[^A-Za-z0-9_-]/g, '') || 'character'
  return `${gitSlug(character?.name)}-${id}`
}

// 仓库本地目录：环境变量 DSH_ANIMECHAR_GIT_DIR > 配置 dir > <数据目录>/p-deal。
export function resolveGitDir(git, { dataRoot, env = process.env } = {}) {
  const override = String(env?.DSH_ANIMECHAR_GIT_DIR || '').trim()
  const raw = override || String(git?.dir || '').trim()
  if (raw) {
    // 支持手写 ~/xxx（不依赖 shell 展开）。
    if (raw === '~') return resolve(homedir())
    if (raw.startsWith('~/') || raw.startsWith('~\\')) return resolve(homedir(), raw.slice(2))
    return isAbsolute(raw) ? resolve(raw) : resolve(dataRoot, raw)
  }
  return join(resolve(dataRoot), GIT_DEFAULT_DIR_NAME)
}

// 展示和状态文件里把 URL 内嵌的账号密码脱敏。
export function maskRepoUrl(url) {
  return String(url || '').replace(/^([a-z][a-z0-9+.-]*:\/\/)([^/@\s]+)@/i, '$1***@')
}

// 本地目录会整目录克隆/重建，必须拒绝磁盘根、用户主目录、数据目录和图片目录。
function assertSafeGitDir(dir, { dataRoot, imagesDir }) {
  const target = resolve(dir)
  const root = parsePath(target).root
  const data = resolve(dataRoot)
  const images = imagesDir ? resolve(imagesDir) : ''
  const risky = !target
    || target === root
    || target === resolve(homedir())
    || data === target
    || data.startsWith(target + sep)
    || (images && (images === target || images.startsWith(target + sep)))
  if (risky) {
    throw new AnimeCharError(
      `Git 本地目录不安全（不能是磁盘根目录、用户主目录、数据目录或图片目录本身）：${target}`,
      'INVALID_CONFIG',
    )
  }
  return target
}

function mdCell(value) {
  return String(value ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim() || '—'
}

function shortStamp(iso) {
  return String(iso || '').slice(0, 19).replace('T', ' ') || '未记录'
}

function safeRepoImageName(render) {
  const raw = String(render?.fileName || basename(String(render?.file || '').replace(/\\/g, '/')) || '')
  const cleaned = raw
    .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '-')
    .replace(/^\.+/, '')
    .replace(/-+$/g, '')
  const clipped = clip(cleaned, 80)
  if (clipped) return clipped
  const id = String(render?.id || 'image').replace(/[^A-Za-z0-9_-]/g, '') || 'image'
  const ext = String(render?.ext || 'svg').replace(/[^A-Za-z0-9]/g, '') || 'svg'
  return `${id}.${ext}`
}

// 把相对路径限制在仓库目录内：拒绝绝对路径、盘符、.. 以及 .git 内部文件。
function safeRepoPath(repoDir, relPath) {
  const root = resolve(repoDir)
  const normalized = String(relPath || '').replace(/\\/g, '/')
  if (!normalized || normalized.startsWith('/') || /^[A-Za-z]:/.test(normalized)) return null
  const target = resolve(root, normalized)
  if (!target.startsWith(root + sep)) return null
  const rel = relative(root, target).replace(/\\/g, '/')
  if (!rel || rel === '.' || rel.split('/').includes('..') || rel === '.git' || rel.startsWith('.git/')) return null
  return { target, rel }
}

export function createGitSync({
  store,
  configStore,
  dataRoot,
  imagesDir,
  env = process.env,
  pluginVersion = '',
} = {}) {
  if (!store || !configStore) throw new AnimeCharError('Git 同步缺少数据或配置存储。', 'GIT_INIT_FAILED', 500)

  const dataRootAbs = resolve(dataRoot)
  const imagesRoot = resolve(imagesDir || join(dataRootAbs, 'images'))
  const statePath = join(dataRootAbs, 'git-state.json')
  const lockPath = join(dataRootAbs, 'git.lock')
  const pendingDir = join(dataRootAbs, 'queue', 'pending')
  const generator = pluginVersion ? `dsh-animechar ${pluginVersion}` : 'dsh-animechar'
  let stateCache = null

  async function readState() {
    if (stateCache) return stateCache
    try {
      const parsed = JSON.parse(await readFile(statePath, 'utf8'))
      stateCache = isPlainObject(parsed) ? parsed : null
    } catch {
      stateCache = null
    }
    return stateCache
  }

  async function writeState(state) {
    stateCache = state
    try {
      await mkdir(dataRootAbs, { recursive: true })
      const temp = `${statePath}.${process.pid}.${Date.now()}.tmp`
      await writeFile(temp, `${JSON.stringify(state, null, 2)}\n`, 'utf8')
      await rename(temp, statePath)
    } catch {
      // 状态文件只用于界面展示，写失败不影响同步结果本身。
    }
  }

  function resolveDir(gitRaw) {
    return resolveGitDir(gitRaw, { dataRoot: dataRootAbs, env })
  }

  async function loadGitConfig(provided) {
    const config = provided || (await configStore.read())
    const raw = isPlainObject(config?.git) ? config.git : {}
    const envToken = String(env?.DSH_ANIMECHAR_GIT_TOKEN || '').trim()
    const idle = Number(raw.idleSeconds)
    return {
      enabled: Boolean(raw.enabled),
      repoUrl: String(raw.repoUrl || '').trim(),
      branch: String(raw.branch || 'main').trim() || 'main',
      dir: resolveDir(raw),
      autoPush: raw.autoPush !== false,
      idleSeconds: Number.isFinite(idle) && idle > 0 ? idle : GIT_DEFAULT_IDLE_SECONDS,
      authorName: String(raw.authorName || '').trim() || 'dsh-animechar',
      authorEmail: String(raw.authorEmail || '').trim() || 'dsh-animechar@users.noreply.local',
      token: envToken || String(raw.token || '').trim(),
    }
  }

  function gitEnv() {
    return {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      GCM_INTERACTIVE: 'never',
      LC_ALL: 'C',
      LANG: 'C',
    }
  }

  function scrub(text, secrets) {
    let out = String(text ?? '')
    for (const secret of secrets) {
      if (!secret) continue
      out = out.split(secret).join('***')
    }
    return out
  }

  // allowFail 模式不抛错，由调用方决定错误码；只有找不到 git 时才直接抛。
  async function runGit(args, { cwd, secrets = [] } = {}) {
    try {
      const { stdout, stderr } = await execFileAsync('git', args, {
        cwd,
        env: gitEnv(),
        encoding: 'utf8',
        windowsHide: true,
        timeout: GIT_TIMEOUT_MS,
        maxBuffer: GIT_MAX_BUFFER,
      })
      return { ok: true, stdout: stdout || '', stderr: stderr || '', timedOut: false }
    } catch (error) {
      if (error?.code === 'ENOENT') {
        throw new AnimeCharError('找不到 git 命令：请安装 Git 并确保 git 已在 PATH 中。', 'GIT_NOT_FOUND', 500)
      }
      return {
        ok: false,
        stdout: scrub(error?.stdout || '', secrets),
        stderr: scrub(error?.stderr || error?.message || '', secrets),
        timedOut: Boolean(error?.killed),
      }
    }
  }

  function gitOrFail(result, action, code, status = 500) {
    if (result.ok) return result
    const detail = clip(String(result.stderr || result.stdout || '').replace(/\s+/g, ' ').trim(), 500)
    const hint = result.timedOut ? '（操作超时）' : ''
    throw new AnimeCharError(`${action}失败${hint}：${detail || '未知错误'}`, code, status)
  }

  // 给 https 地址加访问令牌：通过临时 HTTP 头传入，不落盘、不出现在 remote URL 里。
  function authArgs(g) {
    const secrets = g.token ? [g.token] : []
    if (!g.token || !/^https?:\/\//i.test(g.repoUrl)) return { args: [], secrets }
    try {
      const url = new URL(g.repoUrl)
      const basic = Buffer.from(`x-access-token:${g.token}`, 'utf8').toString('base64')
      secrets.push(basic)
      return {
        args: ['-c', `http.${url.protocol}//${url.host}/.extraheader=AUTHORIZATION: basic ${basic}`, '-c', 'credential.helper='],
        secrets,
      }
    } catch {
      return { args: [], secrets }
    }
  }

  async function exists(target) {
    try {
      await stat(target)
      return true
    } catch {
      return false
    }
  }

  async function acquireLock() {
    await mkdir(dataRootAbs, { recursive: true })
    const deadline = Date.now() + GIT_LOCK_WAIT_MS
    for (;;) {
      try {
        const handle = await open(lockPath, 'wx')
        await handle.writeFile(`${process.pid} ${Date.now()}\n`, 'utf8')
        await handle.close()
        return
      } catch (error) {
        if (error?.code !== 'EEXIST') throw error
        try {
          const info = await stat(lockPath)
          if (Date.now() - info.mtimeMs > GIT_LOCK_STALE_MS) {
            await unlink(lockPath).catch(() => {})
            continue
          }
        } catch {
          continue
        }
        if (Date.now() >= deadline) {
          throw new AnimeCharError('另一个 Git 同步正在进行中，请稍后再试。', 'GIT_BUSY', 409)
        }
        await sleep(GIT_LOCK_RETRY_MS)
      }
    }
  }

  async function cloneRepo(g, auth) {
    const dir = g.dir
    if (await exists(dir)) {
      const hasGit = await exists(join(dir, '.git'))
      const entries = (await readdir(dir).catch(() => [])).filter(name => name !== '.git')
      if (!hasGit && entries.length > 0) {
        throw new AnimeCharError(
          `Git 本地目录既不是 Git 仓库也不是空目录：${dir}。请换一个目录，或先清空它再同步。`,
          'GIT_DIR_NOT_EMPTY',
          400,
        )
      }
      await rm(dir, { recursive: true, force: true })
    }
    await mkdir(dirname(dir), { recursive: true })
    const res = await runGit([...auth.args, 'clone', '--', g.repoUrl, dir], { cwd: dirname(dir), secrets: auth.secrets })
    if (!res.ok) {
      await rm(dir, { recursive: true, force: true }).catch(() => {})
      gitOrFail(res, '克隆 Git 仓库', 'GIT_CLONE_FAILED', 502)
    }
  }

  async function ensureRepo(g) {
    const dir = assertSafeGitDir(g.dir, { dataRoot: dataRootAbs, imagesDir: imagesRoot })
    const auth = authArgs(g)
    if (!(await exists(join(dir, '.git')))) {
      await cloneRepo(g, auth)
    } else {
      const inside = await runGit(['rev-parse', '--is-inside-work-tree'], { cwd: dir })
      if (!inside.ok || inside.stdout.trim() !== 'true') {
        // 目录里的 .git 已损坏：数据都在 data.json 里，直接重新克隆最安全。
        await cloneRepo(g, auth)
      } else {
        const origin = await runGit(['remote', 'get-url', 'origin'], { cwd: dir })
        const currentUrl = origin.ok ? origin.stdout.trim() : ''
        // 本机可能配了 url.<ssh>.insteadOf 之类的地址重写，remote get-url 返回的是重写后的地址；
        // 用 ls-remote --get-url 解析配置里的地址再比较，避免每次同步都误判「远端变了」而重新克隆。
        const resolved = await runGit(['ls-remote', '--get-url', g.repoUrl], { cwd: dir })
        const expectedUrl = resolved.ok && resolved.stdout.trim() ? resolved.stdout.trim() : g.repoUrl
        const sameUrl = currentUrl === g.repoUrl
          || currentUrl === expectedUrl
          || (currentUrl && expectedUrl && !/^[a-z][a-z0-9+.-]*:\/\//i.test(currentUrl) && resolve(currentUrl) === resolve(expectedUrl))
        if (!currentUrl) {
          gitOrFail(await runGit(['remote', 'add', 'origin', g.repoUrl], { cwd: dir }), '设置 Git 远端地址', 'GIT_REMOTE_FAILED')
        } else if (!sameUrl) {
          // 远端地址变了：整体重建本地仓库，避免把旧仓库的提交推到新仓库。
          await cloneRepo(g, auth)
        }
      }
    }
    const head = await runGit(['rev-parse', '--verify', 'HEAD'], { cwd: dir })
    if (!head.ok) {
      // 空仓库（还没有任何提交）：把当前分支名对齐到配置的分支。
      gitOrFail(await runGit(['symbolic-ref', 'HEAD', `refs/heads/${g.branch}`], { cwd: dir }), '设置 Git 分支', 'GIT_BRANCH_FAILED')
    }
    return { dir }
  }

  // 拉取远端配置分支并把工作区强制对齐到远端最新提交；远端还没有该分支时返回 false。
  async function alignToRemote(g) {
    const auth = authArgs(g)
    const ref = `refs/remotes/origin/${g.branch}`
    const ls = await runGit([...auth.args, 'ls-remote', '--heads', 'origin', `refs/heads/${g.branch}`], { cwd: g.dir, secrets: auth.secrets })
    if (!ls.ok) gitOrFail(ls, '访问远端仓库（git ls-remote）', 'GIT_FETCH_FAILED', 502)
    if (!ls.stdout.trim()) return { remoteExists: false }
    const fetched = await runGit(
      [...auth.args, 'fetch', '--no-tags', '--prune', 'origin', `+refs/heads/${g.branch}:${ref}`],
      { cwd: g.dir, secrets: auth.secrets },
    )
    if (!fetched.ok) gitOrFail(fetched, '拉取远端仓库（git fetch）', 'GIT_FETCH_FAILED', 502)
    const checkout = await runGit(['checkout', '--force', '-B', g.branch, ref], { cwd: g.dir })
    if (!checkout.ok) {
      await runGit(['symbolic-ref', 'HEAD', `refs/heads/${g.branch}`], { cwd: g.dir })
      gitOrFail(await runGit(['reset', '--hard', ref], { cwd: g.dir }), '对齐远端分支（git reset）', 'GIT_RESET_FAILED')
    }
    return { remoteExists: true }
  }

  // 把角色数据整理成仓库内的分类文件：characters/ prompts/ images/ + README.md + index.json。
  async function buildSnapshotFiles({ data }) {
    const files = new Map()
    const characters = Array.isArray(data?.characters) ? data.characters : []
    const ordered = [...characters].sort((left, right) => (
      String(left.createdAt || '').localeCompare(String(right.createdAt || ''))
      || String(left.id).localeCompare(String(right.id))
    ))
    const indexCharacters = []
    const rows = []
    let imageTotal = 0

    for (const character of ordered) {
      const folder = characterFolderName(character)
      const characterPath = `characters/${folder}.json`
      const promptPath = `prompts/${folder}.md`
      const imagePaths = []
      const gallery = []

      for (const render of Array.isArray(character.gallery) ? character.gallery : []) {
        const relativeFile = String(render?.file || '').replace(/\\/g, '/')
        if (!relativeFile) continue
        const source = resolve(dataRootAbs, relativeFile)
        if (!source.startsWith(imagesRoot + sep)) continue
        let bytes
        try {
          const info = await stat(source)
          if (!info.isFile() || info.size > MAX_REPO_IMAGE_BYTES) continue
          bytes = await readFile(source)
        } catch {
          continue
        }
        const repoImagePath = `images/${folder}/${safeRepoImageName(render)}`
        files.set(repoImagePath, { data: bytes, sizeOnly: true })
        imagePaths.push(repoImagePath)
        gallery.push({ ...render, file: repoImagePath })
      }

      const characterJson = {
        $schema: 'dsh-animechar/character@1',
        id: character.id,
        name: character.name,
        brief: character.brief || '',
        fields: character.fields,
        gallery,
        createdAt: character.createdAt || '',
        updatedAt: character.updatedAt || '',
      }
      files.set(characterPath, { data: `${JSON.stringify(characterJson, null, 2)}\n` })
      files.set(promptPath, { data: buildHandoffMarkdown(character) })

      imageTotal += imagePaths.length
      indexCharacters.push({
        id: character.id,
        name: character.name,
        brief: character.brief || '',
        folder,
        images: imagePaths.length,
        createdAt: character.createdAt || '',
        updatedAt: character.updatedAt || '',
        files: { character: characterPath, prompts: promptPath, images: imagePaths },
      })
      rows.push(`| ${mdCell(character.name)} | \`${character.id}\` | ${mdCell(character.brief)} | ${imagePaths.length} | ${mdCell(shortStamp(character.updatedAt))} | [JSON](${characterPath}) · [手稿](${promptPath}) |`)
    }

    // 外部 AI 出图任务：待办任务写进仓库的 requests/pending/，外部 AI 从仓库也能看到；
    // 交图（cli deliver）后任务文件被删掉，下次同步会把它从仓库清理掉。
    const pendingTasks = []
    let pendingNames = []
    try {
      pendingNames = (await readdir(pendingDir)).filter(name => name.endsWith('.json')).sort()
    } catch {
      pendingNames = []
    }
    for (const name of pendingNames) {
      let raw
      try {
        raw = await readFile(join(pendingDir, name), 'utf8')
      } catch {
        continue
      }
      let parsed
      try {
        parsed = JSON.parse(raw)
      } catch {
        continue
      }
      const taskId = typeof parsed?.taskId === 'string' ? parsed.taskId : name.replace(/\.json$/, '')
      if (!/^[a-zA-Z0-9_-]{3,64}$/.test(taskId)) continue
      files.set(`requests/pending/${taskId}.json`, { data: raw.endsWith('\n') ? raw : `${raw}\n` })
      pendingTasks.push({
        taskId,
        characterId: parsed?.characterId || '',
        characterName: parsed?.characterName || '',
        createdAt: parsed?.createdAt || '',
      })
    }

    const index = {
      $schema: 'dsh-animechar/index@1',
      generator,
      dataUpdatedAt: data?.updatedAt || '',
      characterCount: indexCharacters.length,
      imageCount: imageTotal,
      characters: indexCharacters,
      pendingTasks,
    }
    files.set('index.json', { data: `${JSON.stringify(index, null, 2)}\n` })
    // 关闭换行符自动转换：保证 SVG / PNG 等文件在任何系统上检出后字节一致。
    files.set('.gitattributes', { data: '# 关闭换行符转换，保证图片与文本在不同系统上字节一致\n* -text\n' })

    const readme = [
      '# 二次元角色图鉴',
      '',
      '> 本目录由 DSH 插件「角色工坊」（dsh-animechar）自动生成并提交。',
      '> 插件只管理 `.animechar-manifest.json` 里列出的文件；手动添加的其他文件不会被删除，也不会被覆盖。',
      '',
      `- 角色数：${indexCharacters.length} · 图片数：${imageTotal}`,
      `- 数据更新时间：${data?.updatedAt || '未记录'}`,
      '',
      '## 文件分类',
      '',
      '| 目录 / 文件 | 内容 |',
      '|:--|:--|',
      '| `characters/` | 每个角色一个 JSON：名字、简介、26 项参数、生成记录 |',
      '| `prompts/` | 每个角色一份 Markdown 设定手稿：参数表、四种格式提示词、交给 AI 执行的建议 |',
      '| `images/` | 按 `<角色名>-<角色ID>/` 分目录保存生成图片 |',
      '| `requests/pending/` | 等待外部 AI 出图的提示词任务；外部 AI 出图后执行 `node cli.js deliver <任务ID> <图片路径>` 自动收图并清理任务 |',
      '| `index.json` | 机器可读索引：角色、文件与待出图任务的对应关系 |',
      '| `.gitattributes` | 关闭换行符转换，保证图片字节一致 |',
      '',
      '## 角色列表',
      '',
      '| 角色 | ID | 简介 | 图片 | 更新时间 | 文件 |',
      '|:--|:--|:--|--:|:--|:--|',
      rows.length ? rows.join('\n') : '| （还没有角色） |  |  |  |  |  |',
      '',
    ].join('\n')
    files.set('README.md', { data: readme })

    return {
      files,
      counts: {
        characters: indexCharacters.length,
        prompts: indexCharacters.length,
        images: imageTotal,
        files: files.size,
      },
    }
  }

  async function readManifest(repoDir) {
    try {
      const raw = await readFile(join(repoDir, GIT_MANIFEST_FILE), 'utf8')
      const parsed = JSON.parse(raw)
      const files = Array.isArray(parsed?.files) ? parsed.files.filter(item => typeof item === 'string') : []
      return { files, raw }
    } catch {
      return { files: [], raw: '' }
    }
  }

  async function pruneEmptyDirs(repoDir, startDir) {
    const root = resolve(repoDir)
    let current = resolve(startDir)
    while (current.startsWith(root + sep)) {
      try {
        const entries = await readdir(current)
        if (entries.length > 0) break
        await rmdir(current)
      } catch {
        break
      }
      current = dirname(current)
    }
  }

  async function writeSnapshot(repoDir, files) {
    const written = []
    for (const [relPath, entry] of files) {
      const located = safeRepoPath(repoDir, relPath)
      if (!located) continue
      const bytes = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data), 'utf8')
      let same = false
      try {
        const info = await stat(located.target)
        if (info.isFile() && info.size === bytes.length) {
          same = entry.sizeOnly ? true : (await readFile(located.target)).equals(bytes)
        }
      } catch {
        same = false
      }
      if (same) continue
      await mkdir(dirname(located.target), { recursive: true })
      await writeFile(located.target, bytes)
      written.push(relPath)
    }

    const removed = []
    const old = await readManifest(repoDir)
    for (const relPath of old.files) {
      if (files.has(relPath)) continue
      const located = safeRepoPath(repoDir, relPath)
      if (!located) continue
      try {
        await unlink(located.target)
        removed.push(relPath)
        await pruneEmptyDirs(repoDir, dirname(located.target))
      } catch {
        // 文件已经不在了
      }
    }

    const manifestText = `${JSON.stringify({
      version: 1,
      generator,
      files: [...files.keys()].sort(),
    }, null, 2)}\n`
    const manifestChanged = manifestText !== old.raw
    if (manifestChanged) await writeFile(join(repoDir, GIT_MANIFEST_FILE), manifestText, 'utf8')
    return { written, removed, manifestChanged, changed: written.length > 0 || removed.length > 0 || manifestChanged }
  }

  async function status() {
    const g = await loadGitConfig()
    const state = await readState()
    return {
      enabled: g.enabled,
      repoUrl: g.repoUrl,
      branch: g.branch,
      dir: g.dir,
      autoPush: g.autoPush,
      idleSeconds: g.idleSeconds,
      lastSync: state || null,
    }
  }

  async function sync(options = {}) {
    const opts = isPlainObject(options) ? options : {}
    const g = await loadGitConfig(opts.config)
    if (!g.enabled) {
      throw new AnimeCharError('还没有启用 Git 保存：请先在设置里填写 Git 仓库地址并勾选启用。', 'GIT_DISABLED', 400)
    }
    if (!g.repoUrl) throw new AnimeCharError('还没有填写 Git 仓库地址。', 'GIT_NOT_CONFIGURED', 400)
    const reason = typeof opts.reason === 'string' && opts.reason ? opts.reason : 'manual'

    await acquireLock()
    try {
      try {
        assertSafeGitDir(g.dir, { dataRoot: dataRootAbs, imagesDir: imagesRoot })
        await ensureRepo(g)
        await alignToRemote(g)
        const data = await store.read()
        const snapshot = await buildSnapshotFiles({ data })
        const counts = snapshot.counts
        const custom = typeof opts.message === 'string' ? clip(opts.message.trim(), 500) : ''
        const defaultMessage = `chore(animechar): 同步角色数据（${counts.characters} 个角色，${counts.images} 张图片）`
        const message = custom || defaultMessage

        let madeCommit = false
        let pushed = false
        let commit = null
        let lastWrite = null
        let lastPush = null

        for (let attempt = 1; attempt <= 2; attempt += 1) {
          madeCommit = false
          lastWrite = await writeSnapshot(g.dir, snapshot.files)
          gitOrFail(await runGit(['add', '-A'], { cwd: g.dir }), '暂存文件（git add）', 'GIT_ADD_FAILED')
          const porcelain = gitOrFail(await runGit(['status', '--porcelain'], { cwd: g.dir }), '检查工作区（git status）', 'GIT_STATUS_FAILED')
          if (porcelain.stdout.trim()) {
            gitOrFail(await runGit([
              '-c', 'commit.gpgsign=false',
              '-c', `user.name=${g.authorName}`,
              '-c', `user.email=${g.authorEmail}`,
              'commit', '-m', message,
            ], { cwd: g.dir, secrets: [g.authorName, g.authorEmail] }), '提交改动（git commit）', 'GIT_COMMIT_FAILED')
            madeCommit = true
          }
          const head = await runGit(['rev-parse', '--short', 'HEAD'], { cwd: g.dir })
          commit = head.ok ? head.stdout.trim() : null
          if (!g.autoPush) {
            pushed = false
            lastPush = null
            break
          }
          // 没有新提交、且远端分支已经包含本地 HEAD 时跳过 push（避免无意义的网络访问）。
          const ahead = await runGit(['rev-list', '--count', `refs/remotes/origin/${g.branch}..HEAD`], { cwd: g.dir })
          if (ahead.ok && ahead.stdout.trim() === '0') {
            pushed = false
            lastPush = null
            break
          }
          const auth = authArgs(g)
          const push = await runGit(
            [...auth.args, 'push', '-u', 'origin', `HEAD:refs/heads/${g.branch}`],
            { cwd: g.dir, secrets: auth.secrets },
          )
          if (push.ok) {
            pushed = true
            lastPush = null
            break
          }
          lastPush = push
          const combined = `${push.stderr}\n${push.stdout}`
          const rejected = /non-fast-forward|fetch first|rejected|failed to push|behind/i.test(combined)
          if (attempt === 1 && rejected) {
            // 远端在我们同步期间有新提交：重新对齐远端，再生成一次快照提交推送。
            await alignToRemote(g)
            continue
          }
          gitOrFail(push, '推送 Git 仓库（git push）', 'GIT_PUSH_FAILED', 502)
        }
        if (lastPush && !pushed) gitOrFail(lastPush, '推送 Git 仓库（git push）', 'GIT_PUSH_FAILED', 502)

        const result = {
          ok: true,
          reason,
          at: isoNow(),
          changed: madeCommit,
          committed: madeCommit,
          pushed,
          commit,
          message: madeCommit ? message : '',
          branch: g.branch,
          dir: g.dir,
          repoUrl: maskRepoUrl(g.repoUrl),
          counts,
          written: lastWrite ? lastWrite.written.length : 0,
          removed: lastWrite ? lastWrite.removed.length : 0,
        }
        await writeState({
          lastSyncAt: result.at,
          lastOk: true,
          lastError: null,
          lastFailedAt: '',
          reason,
          commit: result.commit,
          committed: result.committed,
          pushed: result.pushed,
          message: result.message,
          branch: result.branch,
          dir: result.dir,
          repoUrl: result.repoUrl,
          counts,
        })
        return result
      } catch (error) {
        const prev = (await readState()) || {}
        await writeState({
          ...prev,
          lastOk: false,
          lastError: { message: error?.message || '同步失败', code: error?.code || 'GIT_SYNC_FAILED' },
          lastFailedAt: isoNow(),
          reason,
        })
        throw error
      }
    } finally {
      await unlink(lockPath).catch(() => {})
    }
  }

  return { status, sync, readState, resolveDir }
}
