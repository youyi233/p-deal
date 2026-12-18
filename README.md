# AnimeChar 角色工坊（dsh-animechar）

一个面向 DSH 的二次元角色设计插件：用**外貌 / 服装 / 动作与镜头 / 画面**四组参数拼出一个角色，
实时合成可直接交给图像模型的**准确提示词**（SD 标签、NovelAI、Midjourney、自然语言四种格式），
并可以调用已配置的图像服务把角色画出来；同时提供 **Agent 工具**和**独立 CLI**，方便 DSH 里的 AI
或外部 AI 直接读写角色、取提示词、出图。

## 功能一览

| 模块 | 能做什么 |
|:--|:--|
| 角色管理 | 新建 / 编辑 / 复制 / 删除角色，二次确认防误删；支持 5 个内置预设（元气偶像、银霜女剑士、霓虹赛博猫娘、月下汉服仙子、见习魔女） |
| 参数化设定 | 26 个字段分 4 组：外貌（性别气质、年龄感、身形、发型、发色、瞳色、眼型、肤色、特征配件）、服装（风格、配色、单品、配饰 / 道具）、动作与镜头（动作、表情、视线、景别、机位）、画面（场景、光照、氛围、画风、画幅、精细度、补充提示词、额外负面词） |
| 中文 + 英文标签 | 每个选项带中文名和英文提示词片段；也接受中文标签、英文片段或选项 id 来指定值 |
| 实时提示词 | 编辑草稿时防抖合成提示词，保存前就能看到效果；四种格式页签可切换、可一键复制正向 / 负面提示词 |
| 推荐参数 | SD 格式给出 width / height / steps / cfgScale / sampler / clipSkip / seed；Midjourney 给出 `--niji 6 --ar X --stylize 250 --no ...` |
| AI 补全设定 | 输入一句中文描述（如「蓝色短发猫耳少女，坐在窗边看书」），用当前 DSH 模型补全整套参数；创建弹窗和编辑页都能用 |
| 生成图片 | 四种提供方：`placeholder`（本地 SVG 角色设定卡，离线可用，默认）、`external`（外部 AI 出图任务队列，不调用任何模型）、`sdwebui`（Stable Diffusion WebUI / Forge）、`openai`（OpenAI 兼容 `/images/generations`） |
| 画廊 | 每个角色保留最近 60 张生成图，最新的排在前面；可点开大图、可删除单张；生成前自动保存脏草稿 |
| 设定手稿 | 一键导出 Markdown 手稿：参数表 + 四种格式提示词 + 推荐参数 + 交给 AI 执行的建议 + JSON 快照 |
| Git 保存 | 填一个 Git 仓库地址，把角色 JSON、Markdown 手稿、生成图片按类别写进本地 `p-deal` 仓库并提交推送；面板内所有操作停手 2 分钟（可配置）后自动同步 |
| Agent 工具 | 工具 `animechar` 支持 schema / state / get / create / update / remove / duplicate / prompt / render / removeRender / tasks / deliver / cancelTask / suggest / export / settings / saveSettings / git / gitSync |
| CLI | `dsh-animechar` 命令覆盖全部角色、提示词、出图、配置操作，`--json` 输出稳定的 `{ok,data}` / `{ok,error}` |
| 数据本机 | 角色存 `~/.dsh-animechar/data.json`，配置存 `config.json`，图片存 `images/<角色ID>/` |

## 安装与升级

![DSH 插件安装流程](docs/images/install-flow.svg)

*图：从左侧「插件」到启用「角色工坊」的安装流程。*

### 方式一：DSH Desktop（Windows）

1. 在 DSH 左侧栏打开 **插件**。
2. 点击 **添加插件**。
3. 在输入框填写：

   ```text
   github:youyi233/p-deal
   ```

4. 点击 **安装**。
5. 安装完成后点击 **启用**（或 **立即启用**）。
6. 点击左侧栏的 **角色工坊** 图标打开插件。

如果 GitHub 仓库是私有的，或当前网络无法访问 GitHub，请改用方式三的本地目录安装。

> **官方桌面版（DeepSeek 官网下载的 DSH）**：安装方式完全相同，配置根目录是 `~/.dsh`。
> 插件以 git 依赖的形式冻结在 `~/.dsh/profiles/<profile>/node_modules/dsh-animechar`，
> 所以**改源码目录不会生效**，升级要走下面的「升级」流程重新安装。

### 方式二：DSH Web 命令行

```bash
dsh plugin --profile web add github:youyi233/p-deal
```

安装完成后重启 `dsh web`，在左侧栏打开 **角色工坊**。

### 方式三：本地源码安装

适合内网、私有仓库或修改过源码的场景：

- **本地目录**：**插件 → 添加插件**，选择 `D:\githubPro\p-deal`。
- **离线包**：先在本目录执行 `npm pack` 生成 `dsh-animechar-<版本>.tgz`，
  再在 **插件 → 添加插件** 里选择该文件。
- 安装后确认 **角色工坊** 已启用。

### 安装后检查

- 左侧栏出现 **角色工坊** 入口。
- 打开后能看到角色列表、右侧参数编辑区和预览卡片。
- 如果入口没有出现：确认插件已启用，再重启一次 DSH。
- 如果功能更新后界面仍是旧版：刷新页面；`index.js` / `lib/` 有改动时需完全退出并重启 DSH 进程。
- 想确认后端已加载，可访问插件的 `GET /api/animechar/health`，应返回 `{ok: true, plugin: "dsh-animechar", version, dataPath}`。

### 升级

1. 打开 **插件 → 已安装**。
2. 找到 **角色工坊**，先卸载旧版本。
3. 用同一个 GitHub 地址或新的本地目录 / `.tgz` 重新安装。
4. 启用后完全退出并重启 DSH（`index.js` / `lib/` 有更新时必须）。

升级不会删除角色数据和设置，它们仍保存在：

```text
~/.dsh-animechar/data.json
~/.dsh-animechar/config.json
~/.dsh-animechar/images/<角色ID>/
```

### 卸载

在 **插件 → 已安装** 中卸载 **角色工坊**。
如果还需要清理角色数据、设置和生成图片，手动删除 `~/.dsh-animechar` 目录。

### 环境要求

| 工具 | 用途 | 要求 |
|:--|:--|:--|
| DSH | 运行插件 | 版本满足插件 `engines.dsh`（当前 `^0.2.3-alpha.3 \|\| ^0.3.0-0`） |
| Node.js | 运行 CLI、开发测试 | `>= 22`；只在 DSH 面板里使用时不需要单独安装 |
| 图像服务（可选） | 生成真实插画 | 默认 `placeholder` 离线出 SVG 设定卡，无需任何服务；要出图再配置 SD WebUI（`http://127.0.0.1:7860`）或 OpenAI 兼容接口的 API Key |
| 网络（可选） | AI 补全与云端出图 | AI 补全用 DSH 当前模型；选择 `openai` 提供方时需要能访问对应的 `baseUrl` |
| Git（可选） | Git 保存自动提交推送 | 系统 PATH 中需要有 `git`；未启用 Git 保存时不需要 |

### 插件清单

- `package.json`：`dsh.manifestVersion: 1`，`dsh.bundle.patch` 指向 `cordis.patch.yml`
- `cordis.patch.yml`：插入插件 `dsh-animechar`
- `client.js`：向 `sidebar.panellist` 注册「角色工坊」入口，向 `main` 注册面板
- `index.js`：注册 `/api/animechar/*` 路由和 Agent 工具 `animechar`
- `cli.js`：命令行入口 `dsh-animechar`

安装后在左侧栏点「角色工坊」即可打开面板。

## 界面怎么用

1. **新建角色**：左侧点「新建角色」→ 选一个预设或空白 / 在上方输入一句话让 AI 生成设定 → 确认名字和简介 → 创建。
2. **调参数**：右侧按「外貌 / 服装 / 动作与镜头 / 画面」四个页签修改；每改一项，下方提示词卡实时更新。
3. **看提示词**：提示词卡切换 SD 标签 / NovelAI / Midjourney / 自然语言，点「复制」拿到正向或负面提示词，页面上还有中文 tag 芯片与推荐参数。
4. **生成图片**：点「生成图片」，使用当前配置的图像提供方；如果是 `placeholder`，会得到一张包含参数和名字的本地 SVG 设定卡。
5. **导出手稿**：点「导出手稿」得到 `<角色名>-设定手稿.md`，可以直接交给外部 AI 或存进项目文档。
6. **设置**：右上角设置里切换图像提供方，填写 SD WebUI 地址或 OpenAI 兼容接口的 baseUrl / model / API Key（界面只显示 `****` + 后 4 位）。
7. **Git 保存**：设置页底部勾选「启用 Git 保存」并填仓库地址，点「保存并立即同步」即可把全部角色、手稿、图片分类保存到本地 `p-deal` 仓库并推送；之后面板顶部会出现 Git 状态徽标，显示「Git 已同步」或「待同步」，点一下可手动立即同步。

## 提示词格式

| 格式 | 适用 | 特点 |
|:--|:--|:--|
| `sd` | Stable Diffusion / SD WebUI / Forge | 质量前缀 + 英文标签，自带负面词与完整参数 |
| `nai` | NovelAI | `very aesthetic` 等质量前缀与 NAI 负面词 |
| `mj` | Midjourney | 自然语言 + `--niji 6 --ar X --stylize 250 --no ...` |
| `natural` | OpenAI 图像模型 / GPT-Image 等 | 一段自然语言描述 + `Avoid: ...` |

画幅与推荐尺寸：`1:1` 1024×1024、`3:4` 896×1152（默认）、`2:3` 832×1216、`9:16` 864×1536、
`4:3` 1152×896、`16:9` 1536×864。OpenAI 兼容接口会把尺寸折算成模型支持的档位
（gpt-image 系列 1024×1024 / 1024×1536 / 1536×1024，dall-e 系列 1024×1024 / 1024×1792 / 1792×1024；
智谱 CogView 系列按画幅选 1024×1024 / 864×1152 / 768×1344 / 1152×864 / 1344×768，GLM-Image 选
1280×1280 / 1088×1472 / 1056×1568 / 960×1728 及其横版）。

## 图像提供方

| 提供方 | 说明 |
|:--|:--|
| `placeholder`（默认） | 本地生成 SVG 角色设定卡（矢量扁平卡片，**不是 AI 插画**），不联网、不需要任何 Key，只用来跑通全流程 |
| `external` | **外部 AI 出图队列**：不调用任何模型，只把提示词与参数写成任务文件；外部 AI 出图后用 `cli deliver` 交回，插件自动入画廊并同步 Git（见下节） |
| `sdwebui` | 调用 `POST {baseUrl}/sdapi/v1/txt2img`，默认 `http://127.0.0.1:7860`，二次元模型出图质量最好 |
| `openai` | 调用 `POST {baseUrl}/images/generations`，Bearer API Key，支持 `b64_json` 或返回图片 URL；可直接接 **智谱 CogView**（`baseUrl` 填 `https://open.bigmodel.cn/api/paas/v4`，模型 `cogview-3-flash` 免费）或 OpenAI `gpt-image-1` 及各类兼容代理 |

> 想得到真正的二次元插画（完整线稿与轮廓），选 `sdwebui`、`openai`（智谱免费）或 `external`（外部 AI 出图）；
> `placeholder` 只是在没有出图服务时展示参数用的离线设定卡。

API Key 可以写在配置里，也可以用环境变量 `DSH_ANIMECHAR_IMAGE_KEY` 提供（环境变量优先，不落盘）。

## 外部 AI 出图队列（零成本）

不花任何模型调用费用，让**外部 AI / 外部脚本**来出图：

1. **插件里选 `external`**（面板 设置 → 出图方式选「外部 AI 出图（任务队列）」，或 `config set provider external`）——
   不填 Key、不调用 DSH 模型。
2. **点「生成图片」**（或 `cli render <角色ID> --provider external`）：插件只写任务文件
   `<数据目录>/queue/pending/<任务ID>.json`（含 `positive` / `negative`、四种提示词格式、参数、尺寸），
   任务会随 Git 同步进仓库的 `requests/pending/<任务ID>.json`；面板卡片显示「等待外部出图」，并每 5 秒自动刷新。
3. **外部 AI 出图**：读 `cli tasks --json`（或直接读任务文件 / 仓库 `requests/pending/`），按 `positive` 用任意图像模型生成图片。
4. **交图**：`cli deliver <任务ID> <图片路径> [--note 备注] [--model 名称]` —— 插件把图片拷进 `images/<角色ID>/`、
   写画廊记录（`provider: external`，尺寸从图片文件头读取）、任务移到 `done/`，并按 Git 设置自动提交推送。
   面板有任务在等时会自动出现新图，无需手动刷新。
5. 不要的任务：`cli cancel <任务ID>`。

任务文件示例（`queue/pending/q1a2b3c4d5e6.json`）：

```json
{
  "$schema": "dsh-animechar/render-task@1",
  "taskId": "q1a2b3c4d5e6",
  "status": "pending",
  "characterId": "cbb11a8e2adb7",
  "characterName": "星野澪",
  "format": "natural",
  "positive": "…选中格式的正向提示词…",
  "negative": "…",
  "formats": { "sd": { "positive": "…", "negative": "…" }, "nai": { }, "mj": { }, "natural": { } },
  "size": "896x1152",
  "aspect": "3:4",
  "instructions": "用任意可用的图像模型按 positive 提示词出图…node cli.js deliver <taskId> <图片路径>"
}
```

- 不限定外部 AI 是谁：WorkBuddy、Claude Code、Codex CLI、自己的脚本都可以，只要能读文件、能出图、能跑 `cli deliver`。
- 图片支持 `png / jpg / jpeg / webp / gif / svg`，单张 ≤ 30MB；任务 ID 只接受字母数字 `_ -`，不合法直接 `INVALID_TASK_ID`。
- 错误码：`TASK_NOT_FOUND`（任务不存在 / 已交图 / 已取消）、`INVALID_TASK_ID`、`TASK_INVALID`、
  `MISSING_IMAGE_PATH`、`IMAGE_FILE_NOT_FOUND`、`INVALID_IMAGE_FORMAT`、`IMAGE_TOO_LARGE`。
- 队列目录：`<数据目录>/queue/pending/`（待办）与 `queue/done/`（已完成记录，含交付时间与渲染 ID）。

## Git 保存（角色 / 手稿 / 图片分类归档）

启用后，插件会把本机数据整理成一份适合版本管理的快照，写入本地 Git 仓库（默认在数据目录下的
`p-deal/`）并提交推送，方便备份、共享和让外部 AI 直接读文件。

### 怎么启用

- **面板**：右上角设置 → 拉到「Git 保存」区 → 勾选「启用 Git 保存」并填仓库地址 → 「保存并立即同步」。
- **CLI**：

  ```bash
  dsh-animechar git enable --repo https://github.com/youyi233/p-deal-data.git --idle 120 --json
  dsh-animechar git status
  dsh-animechar git sync --message "更新角色设定"
  dsh-animechar git disable
  ```

- **配置项**（`config set` 或 `settings.git`）：

| 配置 | 默认值 | 说明 |
|:--|:--|:--|
| `git.enabled` | `false` | 是否启用 Git 保存 |
| `git.repoUrl` | 空 | 远端仓库地址：`https://`、`ssh://`、`git@host:path`、`file://`、本地路径，或 `github:owner/repo`（自动补成 https） |
| `git.branch` | `main` | 同步分支；禁止 `..`、`//`、尾部 `/` 和 `.lock` |
| `git.dir` | `<数据目录>/p-deal` | 本地仓库目录；支持 `~/` 展开，相对路径按数据目录解析，环境变量 `DSH_ANIMECHAR_GIT_DIR` 优先 |
| `git.autoPush` | `true` | 提交后是否自动推送；`false` 时只做本地提交 |
| `git.idleSeconds` | `120` | 面板内静默多久后自动同步（1–3600 秒） |
| `git.authorName` / `git.authorEmail` | `dsh-animechar` / `dsh-animechar@users.noreply.local` | 提交作者 |
| `git.token` | 空 | HTTPS 访问令牌；也可用环境变量 `DSH_ANIMECHAR_GIT_TOKEN`（优先），界面只显示 `****` + 后 4 位 |

### 什么时候自动提交推送

- **插件面板**：维护「正在执行的操作数」，每次读写角色、改设置、刷新状态都会重置计时；当**没有任何操作在运行**且**用户停止操作超过 `idleSeconds`（默认 120 秒）**后，自动执行同步（写快照 → 有改动才提交 → 自动推送）。期间用户一直点击或编辑会顺延，不会在操作中途同步；失败按指数退避重试（最长 10 分钟），`GIT_BUSY` 时 15 秒后重试。
- **CLI / Agent 写命令**：CLI 是一次性进程，不等待静默计时；`create / update / set / render / remove` 等写命令完成后立即同步一次，`--no-sync` 可跳过本次自动同步，`--no-push` 可在 `git enable` 时关闭自动推送。`--json` 模式下顶层会附带 `gitSync` 字段。
- **手动**：面板顶部 Git 徽标点一下、CLI `git sync`、`POST /api/animechar/git/sync`。
- **无改动不提交**：内容与上次一致时不会产生空提交；本地已含远端最新提交时也不会多余地 push。
- **并发与冲突**：同步用 `<数据目录>/git.lock` 独占锁串行（等待 10 秒仍忙返回 `GIT_BUSY`）；同步前先对齐远端分支（`fetch` + `checkout --force -B` / `reset --hard`），推送被拒时重新对齐并重试一次。
- **安全**：本地仓库目录会整目录克隆 / 重建，因此拒绝磁盘根目录、用户主目录、数据目录本身、其父目录及图片目录；目录非空且不是 Git 仓库时返回 `GIT_DIR_NOT_EMPTY` 而不是删除；令牌只通过临时 HTTP 头传给 `git`，不写进 remote URL、状态文件、错误信息或接口返回；仓库地址里的账号信息会脱敏为 `***@`。

### 仓库里保存成什么样

```text
p-deal/
├─ characters/
│  └─ <角色名>-<角色ID>.json    # 角色设定：名字、简介、26 项参数、生成记录（图片路径指向 images/）
├─ prompts/
│  └─ <角色名>-<角色ID>.md      # Markdown 设定手稿：参数表 + 四种格式提示词 + 交给 AI 的建议
├─ images/
│  └─ <角色名>-<角色ID>/        # 该角色的生成图片（来自 data.json 画廊，单张 ≤ 60MB）
├─ requests/
│  └─ pending/<任务ID>.json      # 等待外部 AI 出图的提示词任务（external 出图方式写入；deliver 后自动清理）
├─ index.json                    # 机器可读索引：角色、简介、文件路径、图片数量、pendingTasks
├─ README.md                     # 自动生成的角色图鉴（角色列表与文件链接）
├─ .gitattributes                # * -text，关闭换行符转换，保证图片跨平台字节一致
└─ .animechar-manifest.json      # 受管文件清单：只清理清单中已不存在的旧文件
```

- 角色改名后目录名随之变化，旧目录文件会被清理（角色 ID 不变，不会和别的角色冲突）。
- 插件只管理清单里的文件：**你手动往仓库里加的笔记、脚本等文件不会被覆盖或删除**。
- 每次同步的状态（时间、提交号、是否推送、错误）记录在 `<数据目录>/git-state.json`，界面和 `git status` 都读它。

### Git 错误码

`GIT_NOT_FOUND`（未安装 git）、`GIT_DISABLED`、`GIT_NOT_CONFIGURED`、`GIT_DIR_NOT_EMPTY`、
`GIT_BUSY`、`GIT_CLONE_FAILED`、`GIT_FETCH_FAILED`、`GIT_RESET_FAILED`、`GIT_REMOTE_FAILED`、
`GIT_BRANCH_FAILED`、`GIT_ADD_FAILED`、`GIT_STATUS_FAILED`、`GIT_COMMIT_FAILED`、`GIT_PUSH_FAILED`、`GIT_INIT_FAILED`。

## CLI（给外部 AI / 脚本用）

```bash
# 在插件目录里运行；npm link 或安装后可直接用 dsh-animechar
node cli.js help
node cli.js schema --json
node cli.js presets --json

node cli.js create --name 雪乃 --preset genkiIdol \
  --field action=lookingBack --field marks=catEars,tail --json
node cli.js set <角色ID> hairColor=blue outfitStyle=hanfu accessories=fan,lantern
node cli.js update <角色ID> --fields '{"action":"sitting"}' --brief '坐着的新设定'
node cli.js list --json
node cli.js get <角色ID> --json
node cli.js prompt <角色ID> --format mj --json
node cli.js render <角色ID> --provider placeholder --seed 42 --json
node cli.js renders <角色ID> --json
node cli.js export <角色ID> --out ./手稿.md --json
node cli.js duplicate <角色ID> --json
node cli.js remove <角色ID> --json

node cli.js config --json
node cli.js config set provider openai openai.apiKey sk-xxx openai.model gpt-image-1
node cli.js config set openai.clearApiKey true

# 外部 AI 出图队列（不调用任何模型）
node cli.js render <角色ID> --provider external --note "樱花树下回眸" --json   # 写任务，返回 taskId
node cli.js tasks --json                                   # 列出待办任务（含完整提示词与尺寸）
node cli.js deliver <任务ID> ./星野澪.png --note "完成" --model "workbuddy-imagegen" --json
node cli.js cancel <任务ID> --json

# Git 保存
node cli.js git enable --repo https://github.com/youyi233/p-deal-data.git --branch main --idle 120 --json
node cli.js git status --json
node cli.js git sync --message "更新角色设定" --json
node cli.js update <角色ID> --fields '{"hairColor":"blue"}' --no-sync --json
node cli.js git disable --json
node cli.js config set git.repoUrl https://github.com/youyi233/p-deal-data.git git.branch main git.idleSeconds 120
node cli.js config set git.token ghp_xxx    # 或环境变量 DSH_ANIMECHAR_GIT_TOKEN；git.clearToken true 清空
```

全局参数：`--json` 输出 `{"ok":true,"data":...}` 或 `{"ok":false,"error":{message,code,status}}`；
`--data <文件>`、`--config <文件>` 指定数据 / 配置文件（默认在 `~/.dsh-animechar/`）；
`--no-sync` 让本次写命令跳过 Git 自动同步，`--no-push` 让 `git enable` 不自动推送。
退出码：`0` 成功、`1` 参数或业务错误、`2` 未预期的内部错误。纯文本模式出错时写到 stderr。

常用错误码：`INVALID_FIELD_VALUE`、`UNKNOWN_FIELD`、`UNKNOWN_PRESET`、`INVALID_INPUT`、
`MISSING_ID`、`CHARACTER_NOT_FOUND`、`RENDER_NOT_FOUND`、`INVALID_FORMAT`、`INVALID_SEED`、
`UNKNOWN_PROVIDER`、`INVALID_CONFIG`、`IMAGE_KEY_MISSING`、`IMAGE_REQUEST_FAILED`、`CLI_USAGE`、
`TASK_NOT_FOUND`、`INVALID_TASK_ID`、`TASK_INVALID`、`MISSING_IMAGE_PATH`、`IMAGE_FILE_NOT_FOUND`、
`INVALID_IMAGE_FORMAT`、`IMAGE_TOO_LARGE`、
`EMPTY_IDEA`、`AI_UNAVAILABLE`、`AI_NO_MODEL`、`AI_REQUEST_FAILED`、`AI_EMPTY`、`AI_PARSE_FAILED`。

## Agent 工具

工具名 `animechar`，必填 `action`，其余参数按需：

| 参数 | 用于 |
|:--|:--|
| `id` | get / update / remove / duplicate / prompt / render / removeRender / export |
| `name` / `brief` | create / update / suggest |
| `fields` | create / update 的字段补丁（只改传入的键） |
| `presetId` | create 的底稿预设 |
| `idea` | suggest 的一句话中文描述或修改要求（≤2000 字） |
| `provider` / `format` / `seed` / `note` | render（`provider` 可用 `external` 只写任务） |
| `renderId` | removeRender |
| `taskId` / `imagePath` / `model` | tasks / deliver / cancelTask（`deliver` 把外部 AI 出的图导入画廊） |
| `settings` | saveSettings，如 `{provider, openai:{apiKey}, git:{enabled, repoUrl, token}, clearApiKey, clearGitToken}` |
| `message` | gitSync 的提交说明（可选，≤500 字） |

动作里新增 `tasks`（列出等待外部 AI 出图的任务）、`deliver`（把外部 AI 出的图导入画廊）、`cancelTask`（取消任务），以及 `git`（查看 Git 保存状态）与 `gitSync`（立即把角色 / 手稿 / 图片写入本地 `p-deal` 仓库并提交推送）。
写操作类（create / update / remove 等）的返回值只保留 `{ok, character|removed|settings}`，
避免把整张角色列表和全部提示词塞回上下文。

## HTTP 接口（插件内部使用）

所有写操作必须是 `POST` 且带请求头 `X-AnimeChar-Action: 1`，否则返回 403 `ACTION_HEADER_REQUIRED`；
请求体上限 1MB。错误统一返回 `{error, code}` 加对应 HTTP 状态码。

| 方法与路径 | 说明 |
|:--|:--|
| `GET /api/animechar/health` | 版本、数据文件路径 |
| `GET /api/animechar/state` | 全部角色（含提示词、图片地址）、schema、预设、格式、脱敏设置 |
| `GET /api/animechar/schema` | 字段、选项、预设、提供方、负面词基底 |
| `GET /api/animechar/settings` | 当前设置（API Key 脱敏） |
| `POST /api/animechar/settings/save` | 保存设置（apiKey 留空保持不变，clearApiKey 清空） |
| `POST /api/animechar/character/create\|update\|remove\|duplicate` | 角色增删改与复制 |
| `POST /api/animechar/render` | 生成图片并记录到画廊 |
| `POST /api/animechar/render/remove` | 删除一张生成记录及其文件 |
| `GET /api/animechar/tasks` | 查看待办的外部 AI 出图任务（含完整提示词） |
| `POST /api/animechar/tasks/deliver` | 交图：`{taskId, filePath, note?, model?}`，导入画廊并移走任务 |
| `POST /api/animechar/tasks/cancel` | 取消待办任务：`{taskId}` |
| `POST /api/animechar/ai/suggest` | 用当前 DSH 模型把一句话补全成角色参数 |
| `POST /api/animechar/prompt/preview` | 不落盘地合成提示词（编辑草稿实时预览用） |
| `POST /api/animechar/export` | 生成 Markdown 设定手稿 |
| `GET /api/animechar/git/status` | Git 保存状态：配置脱敏信息、本地目录、是否有待同步改动、是否同步中、上次同步结果 |
| `POST /api/animechar/git/sync` | 立即同步（可选 body `{message}`），返回同步结果并附带最新 `view` |
| `POST /api/animechar/git/activity` | 面板上报用户活动，重置静默计时 |
| `GET /api/animechar/image?path=...` | 读取生成图片；只允许 `images/` 目录内的白名单图片扩展名 |

## 数据与配置

- 数据目录默认 `~/.dsh-animechar/`，可用环境变量 `DSH_ANIMECHAR_HOME` 整体改路径，
  或用 `DSH_ANIMECHAR_DATA` / `DSH_ANIMECHAR_CONFIG` 单独指定文件。
- `data.json` 写入带进程内队列、跨进程 lockfile 和原子 rename，插件面板与 CLI 同时操作不会写坏文件。
- 角色字段会被严格校验，非法值直接报错并提示可选项；AI 输出和历史数据用宽松模式读取，
  无法识别的值忽略并记入 `ignored`，不会覆盖已有值。
- 图片路由校验解析后的路径必须以 `images/` 目录开头，且扩展名在白名单内；SVG 响应带
  `X-Content-Type-Options: nosniff` 和 `Content-Security-Policy: default-src 'none'`，不会执行脚本。
- 设置接口永远不返回明文 API Key，只返回 `apiKeySet / apiKeyHint / apiKeyFromEnv`；Git 令牌同理只返回 `tokenSet / tokenHint`。
- Git 同步使用 `<数据目录>/git.lock` 跨进程独占锁，结果写入 `<数据目录>/git-state.json`；插件停用时清理静默计时器。
- Git 本地目录默认 `<数据目录>/p-deal`，相对 `git.dir` 按数据目录解析，可用 `DSH_ANIMECHAR_GIT_DIR` 覆盖；系统需要 `git` 命令（未安装时报 `GIT_NOT_FOUND`）。

## 开发与测试

```bash
npm test       # node --test，运行 test/ 下全部单元测试
npm run check  # node --check 三个入口文件 + npm test
```

测试覆盖：字段 schema 与补丁校验、提示词合成四种格式与手稿、AI 补全解析与流式调用（mock）、
服务层增删改查 / 渲染 / 导出手稿 / 设置脱敏 / 图片路径安全、Git 快照落盘 / 提交 / 推送 / 远端对齐 /
改名清理 / 令牌脱敏 / 不安全目录拒绝 / 静默自动同步（本地裸仓库，无网络依赖）、CLI 端到端（spawn 子进程）。

## 版本与发布说明

- 变更记录见 [CHANGELOG.md](./CHANGELOG.md)
- 每个版本的详细说明见 `docs/releases/<版本号>.md`

## License

MIT
