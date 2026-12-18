import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test, { after } from 'node:test'
import { promisify } from 'node:util'
import { characterFolderName, gitSlug, resolveGitDir } from '../lib/git.js'
import { createAnimeCharService } from '../lib/service.js'

const execFileAsync = promisify(execFile)
const tempDirs = []

function sleep(ms) {
  return new Promise(resolveSleep => setTimeout(resolveSleep, ms))
}

async function git(args, { cwd, env = {} } = {}) {
  try {
    return await execFileAsync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: '0',
        LC_ALL: 'C',
        LANG: 'C',
        // 只作用于测试自己调用的 git；插件进程里用的是用户/配置的提交身份。
        GIT_AUTHOR_NAME: 'Test Human',
        GIT_AUTHOR_EMAIL: 'human@example.com',
        GIT_COMMITTER_NAME: 'Test Human',
        GIT_COMMITTER_EMAIL: 'human@example.com',
        ...env,
      },
    })
  } catch (error) {
    throw new Error(`git ${args.join(' ')} 失败：${error.stderr || error.message}`)
  }
}

async function makeRemote(root) {
  const bare = join(root, 'remote.git')
  await git(['init', '--bare', bare])
  await git(['symbolic-ref', 'HEAD', 'refs/heads/main'], bare)
  return bare
}

async function countCommits(bare) {
  try {
    return Number((await git(['--git-dir', bare, 'rev-list', '--count', 'main'])).stdout.trim()) || 0
  } catch {
    return 0
  }
}

async function makeService({ autoSync = false, env = {} } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'animechar-git-'))
  tempDirs.push(root)
  const options = {
    dataPath: join(root, 'data.json'),
    configPath: join(root, 'config.json'),
    imagesDir: join(root, 'images'),
    env,
    autoSync,
  }
  return { service: createAnimeCharService({ options }), root, options }
}

after(async () => {
  await Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true }).catch(() => {})))
})

test('gitSlug 与角色目录名：中文保留、特殊字符折叠、空名兜底', () => {
  assert.equal(gitSlug('星野 元气/偶像'), '星野-元气-偶像')
  assert.equal(gitSlug('AI 雪乃!'), 'ai-雪乃')
  assert.equal(gitSlug('   '), 'character')
  assert.equal(gitSlug('✨✨'), 'character')
  assert.equal(characterFolderName({ id: 'cabc123', name: '雪乃 / 测试' }), '雪乃-测试-cabc123')
  assert.equal(characterFolderName({ id: 'c1', name: '   ' }), 'character-c1')
  // 本地目录：~ 展开到用户主目录，相对路径按数据目录解析，默认 <数据目录>/p-deal
  assert.equal(resolveGitDir({ dir: '~/my-repo' }, { dataRoot: '/tmp/data', env: {} }), resolve(homedir(), 'my-repo'))
  assert.equal(resolveGitDir({ dir: '' }, { dataRoot: '/tmp/data', env: {} }), resolve('/tmp/data', 'p-deal'))
  assert.equal(resolveGitDir({ dir: '' }, { dataRoot: '/tmp/data', env: { DSH_ANIMECHAR_GIT_DIR: '/tmp/override' } }), resolve('/tmp/override'))
})

test('同步：角色 / 手稿 / 图片分类落盘、提交、推送，远端可克隆且重复同步无改动', async () => {
  const { service, root } = await makeService()
  const bare = await makeRemote(root)
  const repoDir = join(root, 'p-deal')
  const saved = await service.saveSettings({
    git: {
      enabled: true,
      repoUrl: bare,
      branch: 'main',
      dir: repoDir,
      autoPush: true,
      idleSeconds: 120,
      authorName: '角色作者',
      authorEmail: 'author@example.com',
    },
  })
  assert.equal(saved.settings.git.enabled, true)
  assert.equal(saved.settings.git.repoUrl, bare)

  const first = await service.createCharacter({ name: '星野 元气', brief: '元气偶像', presetId: 'genkiIdol' })
  await service.updateCharacter({ id: first.character.id, fields: { hairColor: 'blue' } })
  const second = await service.createCharacter({ name: '雪乃/测试', brief: '三无少女', presetId: 'silverSwordsman' })
  const r1 = await service.renderCharacter({ id: first.character.id, seed: 42, note: '第一张' })
  const r2 = await service.renderCharacter({ id: second.character.id })
  await service.removeRender({ id: second.character.id, renderId: r2.render.id })

  const before = await service.gitStatus()
  assert.equal(before.enabled, true)
  assert.equal(before.dirty, true)
  assert.equal(before.syncing, false)
  assert.equal(before.lastSync, null)
  assert.equal(before.dir, resolve(repoDir))

  const firstFolder = characterFolderName(first.character)
  const secondFolder = characterFolderName(second.character)

  const synced = await service.syncGit({ message: '首次同步：星野元气与雪乃' })
  assert.equal(synced.ok, true)
  assert.equal(synced.committed, true)
  assert.equal(synced.changed, true)
  assert.equal(synced.pushed, true)
  assert.equal(synced.branch, 'main')
  assert.equal(synced.dir, resolve(repoDir))
  assert.match(synced.commit, /^[0-9a-f]{7,}$/)
  assert.equal(synced.counts.characters, 2)
  assert.equal(synced.counts.images, 1)
  assert.equal(synced.counts.prompts, 2)
  assert.equal(synced.counts.files, 8)

  const after = await service.gitStatus()
  assert.equal(after.dirty, false)
  assert.equal(after.lastSync.lastOk, true)
  assert.equal(after.lastSync.commit, synced.commit)
  assert.equal(after.lastSync.pushed, true)

  // 本地仓库按分类保存
  const charJson = JSON.parse(await readFile(join(repoDir, 'characters', `${firstFolder}.json`), 'utf8'))
  assert.equal(charJson.name, '星野 元气')
  assert.equal(charJson.fields.hairColor, 'blue')
  assert.equal(charJson.gallery.length, 1)
  assert.equal(charJson.gallery[0].file, `images/${firstFolder}/${r1.render.fileName}`)
  assert.ok((await stat(join(repoDir, charJson.gallery[0].file))).size > 500)

  const promptMd = await readFile(join(repoDir, 'prompts', `${firstFolder}.md`), 'utf8')
  assert.ok(promptMd.startsWith('# 角色设定手稿 · 星野 元气'))
  assert.ok(promptMd.includes('blue hair'))

  const readme = await readFile(join(repoDir, 'README.md'), 'utf8')
  assert.ok(readme.includes('星野 元气'))
  assert.ok(readme.includes(`characters/${firstFolder}.json`))
  assert.ok(readme.includes('prompts/'))

  const indexJson = JSON.parse(await readFile(join(repoDir, 'index.json'), 'utf8'))
  assert.equal(indexJson.characterCount, 2)
  assert.equal(indexJson.imageCount, 1)
  assert.deepEqual(indexJson.characters.map(item => item.id).sort(), [first.character.id, second.character.id].sort())

  const manifest = JSON.parse(await readFile(join(repoDir, '.animechar-manifest.json'), 'utf8'))
  assert.ok(manifest.files.includes(`characters/${firstFolder}.json`))
  assert.ok(manifest.files.includes(`images/${firstFolder}/${r1.render.fileName}`))
  assert.ok(manifest.files.includes(`characters/${secondFolder}.json`))
  // 第二条角色生成后又删掉的那张图不应进入仓库
  assert.ok(!manifest.files.some(rel => rel.startsWith('images/') && rel.includes(secondFolder)))

  // 远端裸仓库已收到提交，克隆出来内容一致
  const log = await git(['--git-dir', bare, 'log', '-1', '--format=%s|%an|%ae', 'main'])
  assert.equal(log.stdout.trim(), '首次同步：星野元气与雪乃|角色作者|author@example.com')
  assert.equal(await countCommits(bare), 1)

  const cloned = join(root, 'verify-clone')
  await git(['clone', '--quiet', '--branch', 'main', bare, cloned])
  const clonedJson = JSON.parse(await readFile(join(cloned, 'characters', `${firstFolder}.json`), 'utf8'))
  assert.equal(clonedJson.fields.hairColor, 'blue')
  const clonedImage = await readFile(join(cloned, clonedJson.gallery[0].file))
  const sourceImage = await readFile(resolve(join(root, 'images'), first.character.id, r1.render.fileName))
  assert.deepEqual(clonedImage, sourceImage)

  // 没有改动时再次同步：不产生新提交
  const again = await service.syncGit({})
  assert.equal(again.ok, true)
  assert.equal(again.committed, false)
  assert.equal(again.changed, false)
  assert.equal(again.pushed, false)
  assert.equal(await countCommits(bare), 1)

  // 改名 + 改参数 + 删除角色：旧文件从仓库移除，新文件写入并提交
  const renamed = await service.updateCharacter({ id: first.character.id, name: '星野元气改', fields: { hairColor: 'green' } })
  const renamedFolder = characterFolderName(renamed.character)
  assert.notEqual(renamedFolder, firstFolder)
  await service.removeCharacter({ id: second.character.id })

  const changed = await service.syncGit({ message: '改名并删除雪乃' })
  assert.equal(changed.committed, true)
  assert.equal(changed.pushed, true)
  assert.equal(await countCommits(bare), 2)

  await assert.rejects(stat(join(repoDir, 'characters', `${firstFolder}.json`)), { code: 'ENOENT' })
  await assert.rejects(stat(join(repoDir, 'prompts', `${firstFolder}.md`)), { code: 'ENOENT' })
  await assert.rejects(stat(join(repoDir, 'characters', `${secondFolder}.json`)), { code: 'ENOENT' })
  await assert.rejects(stat(join(repoDir, 'images', secondFolder)), { code: 'ENOENT' })

  const renamedJson = JSON.parse(await readFile(join(repoDir, 'characters', `${renamedFolder}.json`), 'utf8'))
  assert.equal(renamedJson.name, '星野元气改')
  assert.equal(renamedJson.fields.hairColor, 'green')
  const tree = (await git(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'])).stdout
  assert.ok(tree.includes(`characters/${renamedFolder}.json`))
  assert.ok(!tree.includes(`${firstFolder}.json`))
  assert.ok(!tree.includes(secondFolder))
})

test('远端有人手工提交：同步前对齐远端，保留非受管文件再推送自己的快照', async () => {
  const { service, root } = await makeService()
  const bare = await makeRemote(root)
  const repoDir = join(root, 'p-deal')
  await service.saveSettings({ git: { enabled: true, repoUrl: bare, branch: 'main', dir: repoDir, autoPush: true } })
  const { character } = await service.createCharacter({ name: '小葵', presetId: 'genkiIdol' })
  const first = await service.syncGit({ message: '第一次' })
  assert.equal(first.pushed, true)
  assert.equal(await countCommits(bare), 1)

  // 另一个人克隆仓库，加入自己的文件并推送
  const human = join(root, 'human')
  await git(['clone', '--quiet', '--branch', 'main', bare, human])
  await mkdir(join(human, 'notes'), { recursive: true })
  await writeFile(join(human, 'notes', '人工笔记.md'), '# 人工笔记\n')
  await git(['-c', 'commit.gpgsign=false', 'add', '-A'], { cwd: human })
  await git(['-c', 'commit.gpgsign=false', 'commit', '-m', 'docs: 人工笔记'], { cwd: human })
  await git(['push', 'origin', 'main'], { cwd: human })
  assert.equal(await countCommits(bare), 2)

  // 本地改角色再同步：先对齐远端（拿到人工文件），再写快照并推送
  await service.updateCharacter({ id: character.id, fields: { hairColor: 'blue' } })
  const second = await service.syncGit({ message: '第二次' })
  assert.equal(second.ok, true)
  assert.equal(second.committed, true)
  assert.equal(second.pushed, true)
  assert.ok((await stat(join(repoDir, 'notes', '人工笔记.md'))).isFile())
  assert.equal(await countCommits(bare), 3)

  const subjects = (await git(['--git-dir', bare, 'log', '--format=%s', 'main'])).stdout.trim().split('\n')
  assert.deepEqual(subjects, ['第二次', 'docs: 人工笔记', '第一次'])
  const remoteJson = JSON.parse((await git(['--git-dir', bare, 'show', `main:characters/${characterFolderName(character)}.json`])).stdout)
  assert.equal(remoteJson.fields.hairColor, 'blue')
  const tree = (await git(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'])).stdout
  assert.ok(tree.includes('notes/人工笔记.md'))
})

test('Git 配置校验、令牌脱敏与清空', async () => {
  const { service } = await makeService()
  const initial = await service.gitStatus()
  assert.equal(initial.enabled, false)
  assert.equal(initial.repoUrl, '')
  assert.ok(initial.dir.endsWith('p-deal'))
  assert.equal(initial.dirty, false)
  await assert.rejects(service.syncGit({}), error => error.code === 'GIT_DISABLED')

  await assert.rejects(service.saveSettings({ git: { enabled: true, repoUrl: '' } }), error => error.code === 'INVALID_CONFIG')
  await assert.rejects(service.saveSettings({ git: { repoUrl: '不是地址' } }), error => error.code === 'INVALID_CONFIG')
  await assert.rejects(service.saveSettings({ git: { repoUrl: 'https://github.com/a/b.git', branch: '-bad' } }), error => error.code === 'INVALID_CONFIG')
  await assert.rejects(service.saveSettings({ git: { repoUrl: 'https://github.com/a/b.git', branch: 'a..b' } }), error => error.code === 'INVALID_CONFIG')
  await assert.rejects(service.saveSettings({ git: { repoUrl: 'https://github.com/a/b.git', idleSeconds: 0 } }), error => error.code === 'INVALID_CONFIG')
  await assert.rejects(service.saveSettings({ git: { repoUrl: 'https://github.com/a/b.git', authorEmail: 'not-an-email' } }), error => error.code === 'INVALID_CONFIG')

  const saved = await service.saveSettings({
    git: { enabled: true, repoUrl: 'github:youyi233/p-deal-data', token: 'ghp_secret_token_1234', idleSeconds: 90, autoPush: false },
  })
  assert.equal(saved.settings.git.repoUrl, 'https://github.com/youyi233/p-deal-data.git')
  assert.equal(saved.settings.git.tokenSet, true)
  assert.equal(saved.settings.git.tokenHint, '****1234')
  assert.equal(saved.settings.git.idleSeconds, 90)
  assert.equal(saved.settings.git.autoPush, false)
  assert.equal(JSON.stringify(saved.view).includes('ghp_secret_token_1234'), false)
  // 令牌确实写入本机配置文件，只是不出现在公开接口与视图里
  const raw = JSON.parse(await readFile(service.configPath, 'utf8'))
  assert.equal(raw.git.token, 'ghp_secret_token_1234')

  const kept = await service.saveSettings({ git: { idleSeconds: 60 } })
  assert.equal(kept.settings.git.tokenSet, true)
  const cleared = await service.saveSettings({ clearGitToken: true })
  assert.equal(cleared.settings.git.tokenSet, false)
  assert.equal(cleared.settings.git.tokenHint, '')

  const { service: envService } = await makeService({ env: { DSH_ANIMECHAR_GIT_TOKEN: 'env-git-token-9999' } })
  const viaEnv = await envService.saveSettings({ git: { repoUrl: 'https://github.com/a/b.git' } })
  assert.equal(viaEnv.settings.git.tokenSet, true)
  assert.equal(viaEnv.settings.git.tokenHint, '****9999')
  assert.equal(viaEnv.settings.git.tokenFromEnv, true)
  assert.equal(JSON.stringify(viaEnv.view).includes('env-git-token-9999'), false)
})

test('不安全的本地目录被拒绝，目录非空但不是仓库会给出明确错误', async () => {
  const { service, root } = await makeService()
  const bare = await makeRemote(root)
  await service.saveSettings({ git: { enabled: true, repoUrl: bare, dir: root } })
  await service.createCharacter({ name: '危险', presetId: 'genkiIdol' })
  await assert.rejects(service.syncGit({}), error => error.code === 'INVALID_CONFIG')
  const status = await service.gitStatus()
  assert.equal(status.lastSync.lastOk, false)
  assert.equal(status.lastSync.lastError.code, 'INVALID_CONFIG')
  assert.equal(status.dirty, true)

  const plainDir = join(root, '已有文件')
  await mkdir(plainDir, { recursive: true })
  await writeFile(join(plainDir, 'a.txt'), 'hi')
  await service.saveSettings({ git: { dir: plainDir } })
  await assert.rejects(service.syncGit({}), error => error.code === 'GIT_DIR_NOT_EMPTY')
  assert.equal((await readFile(join(plainDir, 'a.txt'), 'utf8')), 'hi')
})

test('全局 Git 地址重写（insteadOf）下不会每次同步都重新克隆仓库', async () => {
  const { service, root } = await makeService()
  const bare = await makeRemote(root)
  const repoDir = join(root, 'p-deal')
  const fakeUrl = 'https://git-rewrite.example/youyi233/data.git'
  const fileUrl = `file:///${resolve(bare).replace(/\\/g, '/')}`
  const globalConfig = join(root, 'gitconfig')
  await writeFile(globalConfig, `[url "${fileUrl}"]\n\tinsteadOf = ${fakeUrl}\n`)

  const previous = { global: process.env.GIT_CONFIG_GLOBAL, nosystem: process.env.GIT_CONFIG_NOSYSTEM }
  process.env.GIT_CONFIG_GLOBAL = globalConfig
  process.env.GIT_CONFIG_NOSYSTEM = '1'
  try {
    await service.saveSettings({ git: { enabled: true, repoUrl: fakeUrl, branch: 'main', dir: repoDir, autoPush: true } })
    const created = await service.createCharacter({ name: '小星', presetId: 'genkiIdol' })
    const first = await service.syncGit({ message: '首次' })
    assert.equal(first.pushed, true)

    // 克隆记录的是重写后的地址，而配置里是原始 https 地址；比对解析后的地址，不应误判为换了仓库。
    const marker = join(repoDir, '.git', 'keep-marker')
    await writeFile(marker, 'kept')
    await service.updateCharacter({ id: created.character.id, fields: { hairColor: 'blue' } })
    const second = await service.syncGit({ message: '第二次' })
    assert.equal(second.pushed, true)
    assert.equal(await readFile(marker, 'utf8'), 'kept', '本地仓库不应被重新克隆重建')
    assert.equal(await countCommits(bare), 2)
  } finally {
    if (previous.global === undefined) delete process.env.GIT_CONFIG_GLOBAL
    else process.env.GIT_CONFIG_GLOBAL = previous.global
    if (previous.nosystem === undefined) delete process.env.GIT_CONFIG_NOSYSTEM
    else process.env.GIT_CONFIG_NOSYSTEM = previous.nosystem
  }
})

test('闲置自动同步：写操作后静默 1 秒自动提交推送，期间操作会重置计时', async () => {
  const { service, root } = await makeService({ autoSync: true })
  const bare = await makeRemote(root)
  const repoDir = join(root, 'p-deal')
  try {
    await service.saveSettings({ git: { enabled: true, repoUrl: bare, dir: repoDir, idleSeconds: 1, autoPush: true } })
    await service.createCharacter({ name: '自动同步', presetId: 'genkiIdol' })
    assert.equal(await countCommits(bare), 0)

    // 持续有用户操作时不断重置计时，期间不应提前同步
    for (let index = 0; index < 6; index += 1) {
      await sleep(350)
      service.noteActivity()
      assert.equal(await countCommits(bare), 0, '用户仍在操作时不应提前同步')
    }

    // 停手后静默超过 1 秒：自动提交并推送
    const deadline = Date.now() + 15000
    let count = 0
    while (Date.now() < deadline) {
      count = await countCommits(bare)
      if (count > 0) break
      await sleep(150)
    }
    assert.ok(count >= 1, '静默超时后应自动提交并推送')

    // 推送落地和插件侧状态收尾之间有极短时间差，等 syncing 结束再断言
    let status = await service.gitStatus()
    const settleDeadline = Date.now() + 5000
    while ((status.syncing || status.dirty) && Date.now() < settleDeadline) {
      await sleep(120)
      status = await service.gitStatus()
    }
    assert.equal(status.syncing, false)
    assert.equal(status.dirty, false)
    assert.equal(status.lastSync.lastOk, true)
    assert.equal(status.lastSync.pushed, true)

    const tree = (await git(['--git-dir', bare, 'ls-tree', '-r', '--name-only', 'main'])).stdout
    assert.ok(tree.includes('README.md'))
    assert.ok(tree.includes('index.json'))
    assert.ok(tree.split('\n').some(rel => rel.startsWith('characters/自动同步-')))
  } finally {
    service.dispose()
  }
})
