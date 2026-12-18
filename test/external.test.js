import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import test, { after } from 'node:test'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { createAnimeCharService } from '../lib/service.js'

const execFileAsync = promisify(execFile)
const CLI = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'cli.js')
const tempDirs = []

after(async () => {
  await Promise.all(tempDirs.map(dir => rm(dir, { recursive: true, force: true }).catch(() => {})))
})

async function makeService({ autoSync = false, env = {} } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'animechar-external-'))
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

async function git(args, { cwd } = {}) {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_TERMINAL_PROMPT: '0',
      LC_ALL: 'C',
      LANG: 'C',
      GIT_AUTHOR_NAME: 'Test Human',
      GIT_AUTHOR_EMAIL: 'human@example.com',
      GIT_COMMITTER_NAME: 'Test Human',
      GIT_COMMITTER_EMAIL: 'human@example.com',
    },
  })
  return stdout
}

// 造一个只有 PNG 文件头的假 PNG：足够通过扩展名与尺寸识别（1024x1536）。
function fakePng(width = 1024, height = 1536) {
  const bytes = Buffer.alloc(33)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes, 0)
  bytes.writeUInt32BE(13, 8)
  bytes.write('IHDR', 12, 'ascii')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

async function runCli(args, { data, config } = {}) {
  const full = [...args, ...(data ? ['--data', data] : []), ...(config ? ['--config', config] : [])]
  const { stdout } = await execFileAsync(process.execPath, [CLI, ...full], {
    env: { ...process.env, DSH_ANIMECHAR_IMAGE_KEY: '' },
    encoding: 'utf8',
  })
  return JSON.parse(stdout.trim())
}

test('外部出图：provider=external 只写任务文件，不调用模型、不产生图片记录', async () => {
  const { service, root, options } = await makeService()
  const created = await service.createCharacter({ name: '星野澪', brief: '樱花树下的少女', presetId: 'genkiIdol' })
  const id = created.character.id
  const view0 = await service.view()
  assert.deepEqual(view0.queue.pending, [])
  assert.equal(view0.settings.provider, 'placeholder')
  assert.ok(service.describeSchema().providers.some(item => item.id === 'external'))

  const result = await service.renderCharacter({ id, provider: 'external', note: '交给外部 AI' })
  assert.equal(result.pending, true)
  assert.ok(result.task.taskId.startsWith('q'))
  assert.equal(result.task.characterId, id)
  assert.equal(result.task.characterName, '星野澪')
  assert.equal(result.task.format, 'natural')
  assert.ok(result.task.positive.length > 20)
  assert.equal(result.task.positive, result.task.formats.natural.positive)
  assert.ok(result.task.formats.sd.positive.includes('1girl'))
  assert.equal(result.task.size, '896x1152')
  assert.ok(result.task.formats.sd.positive.includes('masterpiece'))
  assert.ok(result.task.instructions.includes(`deliver ${result.task.taskId}`))

  const taskFile = join(options.dataPath, '..', 'queue', 'pending', `${result.task.taskId}.json`)
  const savedTask = JSON.parse(await readFile(taskFile, 'utf8'))
  assert.equal(savedTask.taskId, result.task.taskId)
  assert.equal(savedTask.positive, result.task.positive)

  const after = await service.getCharacter(id)
  assert.equal(after.gallery.length, 0)
  const view1 = await service.view()
  assert.equal(view1.queue.pending.length, 1)
  assert.equal(view1.queue.pending[0].taskId, result.task.taskId)
  assert.equal(view1.queue.pending[0].characterId, id)
  assert.equal(view1.queue.pending[0].positive, undefined, '视图里的待办只给摘要，不带完整提示词')

  const listed = await service.listTasks()
  assert.equal(listed.pending.length, 1)
  assert.equal(listed.pending[0].positive, result.task.positive)
  assert.equal(root, dirname(options.dataPath))
})

test('外部出图交图：deliver 导入图片、写画廊记录、任务移到 done；异常输入有明确错误码', async () => {
  const { service, root, options } = await makeService()
  const created = await service.createCharacter({ name: '星野澪', presetId: 'genkiIdol' })
  const id = created.character.id
  const { task } = await service.renderCharacter({ id, provider: 'external', note: '樱花树下回眸' })
  const imagePath = join(root, 'star.png')
  const png = fakePng(1024, 1536)
  await writeFile(imagePath, png)

  const delivered = await service.deliverTask({ taskId: task.taskId, filePath: imagePath, model: 'workbuddy-imagegen' })
  assert.equal(delivered.taskId, task.taskId)
  assert.equal(delivered.render.provider, 'external')
  assert.equal(delivered.render.model, 'workbuddy-imagegen')
  assert.equal(delivered.render.ext, 'png')
  assert.equal(delivered.render.mime, 'image/png')
  assert.equal(delivered.render.width, 1024)
  assert.equal(delivered.render.height, 1536)
  assert.equal(delivered.render.format, task.format)
  assert.equal(delivered.render.prompt, task.positive)
  assert.equal(delivered.render.note, '樱花树下回眸')
  assert.equal(delivered.character.gallery.length, 1)
  const stored = resolve(options.dataPath, '..', delivered.render.file)
  assert.deepEqual(await readFile(stored), png)
  assert.ok(stored.startsWith(resolve(options.imagesDir) + '\\') || stored.startsWith(resolve(options.imagesDir) + '/'))

  // 任务从 pending 消失，转到 done
  const remaining = await service.listTasks()
  assert.equal(remaining.pending.length, 0)
  const doneFile = join(root, 'queue', 'done', `${task.taskId}.json`)
  const done = JSON.parse(await readFile(doneFile, 'utf8'))
  assert.equal(done.status, 'done')
  assert.equal(done.delivered.renderId, delivered.render.id)
  await assert.rejects(stat(join(root, 'queue', 'pending', `${task.taskId}.json`)))

  // 重复交付 / 不存在的任务
  await assert.rejects(
    service.deliverTask({ taskId: task.taskId, filePath: imagePath }),
    error => error.code === 'TASK_NOT_FOUND',
  )
  await assert.rejects(service.deliverTask({ taskId: '../bad', filePath: imagePath }), error => error.code === 'INVALID_TASK_ID')
  await assert.rejects(service.deliverTask({ taskId: task.taskId }), error => error.code === 'MISSING_IMAGE_PATH')

  // 文件校验
  const { task: task2 } = await service.renderCharacter({ id, provider: 'external' })
  await assert.rejects(
    service.deliverTask({ taskId: task2.taskId, filePath: join(root, 'missing.png') }),
    error => error.code === 'IMAGE_FILE_NOT_FOUND',
  )
  const txtPath = join(root, 'note.txt')
  await writeFile(txtPath, 'not an image')
  await assert.rejects(
    service.deliverTask({ taskId: task2.taskId, filePath: txtPath }),
    error => error.code === 'INVALID_IMAGE_FORMAT',
  )
  // 任务仍在，可取消
  const canceled = await service.cancelTask({ taskId: task2.taskId })
  assert.equal(canceled.canceled, task2.taskId)
  assert.equal((await service.listTasks()).pending.length, 0)
  await assert.rejects(service.cancelTask({ taskId: task2.taskId }), error => error.code === 'TASK_NOT_FOUND')
})

test('外部出图任务随 Git 同步进 requests/pending，交图后从仓库清理', async () => {
  const { service, root } = await makeService()
  const bare = join(root, 'remote.git')
  await git(['init', '--bare', bare])
  await git(['symbolic-ref', 'HEAD', 'refs/heads/main'], { cwd: bare })
  const repoDir = join(root, 'p-deal')
  await service.saveSettings({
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
  const created = await service.createCharacter({ name: '星野澪', presetId: 'genkiIdol' })
  const id = created.character.id
  const { task } = await service.renderCharacter({ id, provider: 'external', note: '等外部 AI' })
  await service.syncGit({ message: '加一个外部出图任务' })

  const taskRepoPath = `requests/pending/${task.taskId}.json`
  const inRepo = JSON.parse(await readFile(join(repoDir, taskRepoPath), 'utf8'))
  assert.equal(inRepo.taskId, task.taskId)
  assert.equal(inRepo.positive, task.positive)
  const index = JSON.parse(await readFile(join(repoDir, 'index.json'), 'utf8'))
  assert.equal(index.pendingTasks.length, 1)
  assert.equal(index.pendingTasks[0].taskId, task.taskId)
  const readme = await readFile(join(repoDir, 'README.md'), 'utf8')
  assert.ok(readme.includes('requests/pending/'))
  const tree = await git(['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoDir })
  assert.ok(tree.includes(taskRepoPath))
  const remoteTree = await git(['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: bare })
  assert.ok(remoteTree.includes(taskRepoPath))

  // 交图后再同步：任务文件从仓库清理，requests 空目录被删掉
  const imagePath = join(root, 'done.png')
  await writeFile(imagePath, fakePng(1024, 1536))
  await service.deliverTask({ taskId: task.taskId, filePath: imagePath })
  await service.syncGit({ message: '外部 AI 交图' })
  await assert.rejects(stat(join(repoDir, taskRepoPath)))
  await assert.rejects(stat(join(repoDir, 'requests')))
  const index2 = JSON.parse(await readFile(join(repoDir, 'index.json'), 'utf8'))
  assert.equal(index2.pendingTasks.length, 0)
  assert.equal(index2.imageCount, 1)
  const tree2 = await git(['ls-tree', '-r', '--name-only', 'HEAD'], { cwd: repoDir })
  assert.ok(!tree2.includes(taskRepoPath))
  const commits = Number((await git(['--git-dir', bare, 'rev-list', '--count', 'main'])).trim())
  assert.equal(commits, 2)
})

test('CLI：render --provider external 写任务，tasks 查看，deliver 收图，cancel 取消', async () => {
  const root = await mkdtemp(join(tmpdir(), 'animechar-external-cli-'))
  tempDirs.push(root)
  const common = ['--data', join(root, 'data.json'), '--config', join(root, 'config.json')]
  const created = await runCli(['create', '--name', '星野澪', '--preset', 'genkiIdol', '--json', ...common])
  assert.equal(created.ok, true)
  const id = created.data.id

  const rendered = await runCli(['render', id, '--provider', 'external', '--note', '外部队列', '--json', ...common])
  assert.equal(rendered.ok, true)
  assert.equal(rendered.data.pending, true)
  const taskId = rendered.data.task.taskId
  assert.equal(rendered.data.taskFile, resolve(root, 'queue', 'pending', `${taskId}.json`))

  const tasks = await runCli(['tasks', '--json', ...common])
  assert.equal(tasks.data.pending.length, 1)
  assert.equal(tasks.data.pending[0].taskId, taskId)
  assert.ok(tasks.data.pending[0].positive.length > 20)

  const imagePath = join(root, 'from-ai.png')
  await writeFile(imagePath, fakePng(864, 1152))
  const delivered = await runCli(['deliver', taskId, imagePath, '--note', '完成', '--model', 'external-test', '--json', ...common])
  assert.equal(delivered.ok, true)
  assert.equal(delivered.data.taskId, taskId)
  assert.equal(delivered.data.render.provider, 'external')
  assert.equal(delivered.data.render.model, 'external-test')
  assert.equal(delivered.data.render.width, 864)
  assert.equal(delivered.data.render.height, 1152)
  assert.equal(delivered.data.character.gallery.length, 1)

  const tasks2 = await runCli(['tasks', '--json', ...common])
  assert.equal(tasks2.data.pending.length, 0)

  const { data: id2 } = await runCli(['create', '--name', '临时', '--json', ...common])
  const r2 = await runCli(['render', id2.id, '--provider', 'external', '--json', ...common])
  const canceled = await runCli(['cancel', r2.data.task.taskId, '--json', ...common])
  assert.equal(canceled.data.canceled, r2.data.task.taskId)
  const tasks3 = await runCli(['tasks', '--json', ...common])
  assert.equal(tasks3.data.pending.length, 0)
})
