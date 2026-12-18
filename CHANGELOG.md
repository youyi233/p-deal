# 变更记录

本文件记录每个版本做了什么。每个版本的详细说明在 `docs/releases/` 下。

## 1.1.2 — 2026-12-18

### 新增

- **OpenAI 兼容接口适配智谱 CogView / GLM-Image 尺寸。** 之前 `size` 固定折算成
  `1024x1536` / `1536x1024`，智谱图像接口只接受固定枚举（`1024x1024`、`864x1152`、`768x1344`、
  `1152x864`、`1344x768` 等），直接调用会报尺寸非法。现在按模型名自动映射：CogView 按画幅选
  上述枚举，GLM-Image 选 `1280x1280` / `1088x1472` / `1056x1568` / `960x1728` 及横版；其他模型
  映射保持不变。设置页与提供方说明补充了智谱 CogView 的填法（`https://open.bigmodel.cn/api/paas/v4`
  + `cogview-3-flash`，免费）。

### 说明

- `placeholder` 生成的是本地 SVG 角色设定卡（矢量扁平，不是 AI 插画）；需要真正的二次元插画请
  选择 `sdwebui` 或 `openai` 提供方并配置对应服务。README 已写明。

### 测试

- 新增「智谱 CogView / GLM-Image 尺寸映射到官方枚举」用例，全量 48 项通过。

## 1.1.1 — 2026-12-18

### 修复

- **本机 Git 地址重写（`url.<x>.insteadOf`）下不再每次同步都重新克隆仓库。** 之前比对
  `git remote get-url origin`（已重写后的地址，如 `ssh://git@ssh.github.com:443/...`）和配置里的原始
  `https://github.com/...` 地址，会误判「远端变了」而删掉本地 `p-deal` 目录重新克隆；现在先用
  `git ls-remote --get-url` 解析配置地址再比较，远端确实换了才重建。原来反复重建还会清掉用户在仓库
  目录里手工添加、尚未推送的文件。
- **`git.dir` 支持 `~`。** 手写 `~/.dsh-animechar/p-deal` 会展开到用户主目录（之前会被当成数据目录下
  名为 `~` 的相对路径）。
- **404 提示更明确。** 插件前端被页面热更新到新版而后端 DSH 进程未重启时，新增的 `/git/*` 路由会
  返回 404；现在错误信息会提示「若刚升级过插件，请完全退出并重新启动 DSH」。

### 测试

- 新增「全局 Git 地址重写（insteadOf）下不会每次同步都重新克隆仓库」用例（用临时 `GIT_CONFIG_GLOBAL`
  配置 `file://` 重写，检查二次同步后 `.git/keep-marker` 仍在、远端提交数正确），并在目录名用例里补充
  `resolveGitDir` 的 `~` 展开、默认目录与环境变量覆盖断言。总计 47 项全过。

## 1.1.0 — 2026-12-18

### 新增

- **Git 保存：角色 / 手稿 / 图片分类归档并自动提交推送。** 在设置页填写 Git 仓库地址并启用后，
  插件把本机数据整理成快照写入本地 `p-deal` 目录（默认 `<数据目录>/p-deal`，可改 `git.dir` 或用
  `DSH_ANIMECHAR_GIT_DIR`）：`characters/<角色名>-<角色ID>.json`、`prompts/<角色名>-<角色ID>.md`、
  `images/<角色名>-<角色ID>/<图片>`、`index.json`、`README.md`（自动生成的角色图鉴）、`.gitattributes`
  （`* -text` 保证图片跨平台字节一致）以及 `.animechar-manifest.json`（受管文件清单，只清理自己写过
  且已不需要的旧文件，不动用户手工添加的文件）。
- **静默 2 分钟自动同步。** 面板内维护正在执行的操作数，所有操作结束后且用户停止操作超过
  `git.idleSeconds`（默认 120 秒，1–3600 可调）自动同步；有改动才 `commit`，`git.autoPush`（默认开）
  时自动 `push`；失败指数退避重试（最长 10 分钟），`GIT_BUSY` 15 秒后重试。不等待时可在面板顶部
  Git 徽标点一下立即同步。
- **CLI 与 Agent 工具。** CLI 新增 `git [status]`、`git enable --repo <地址> [--branch --dir --idle
  --author-name --author-email --token --no-push]`、`git sync [--message]`、`git disable`，并可
  `config set git.*`；启用后写命令（create / update / set / render / remove 等）结束即同步一次并
  在 `--json` 顶层附带 `gitSync`，`--no-sync` 可跳过。Agent 工具新增 `git` / `gitSync` 动作，
  `saveSettings` 支持 `git.*` 与 `clearGitToken`。
- **路由与状态。** 新增 `GET /api/animechar/git/status`、`POST /api/animechar/git/sync`、
  `POST /api/animechar/git/activity`；每次同步结果（时间、提交号、是否推送、脱敏错误）写入
  `<数据目录>/git-state.json`，面板与 `git status` 共用。
- **并发与安全。** 同步通过 `<数据目录>/git.lock` 独占锁串行；克隆 / 改名前对齐远端分支
  （`fetch` + `checkout --force -B` / `reset --hard`），推送被拒时对齐后重试一次；访问令牌只通过临时
  HTTP 头传给 `git`（不落盘 URL、不进错误与接口输出，错误信息自动脱敏，界面只显示 `****` + 后 4 位），
  也支持环境变量 `DSH_ANIMECHAR_GIT_TOKEN`；仓库地址中的账号脱敏为 `***@`；拒绝把磁盘根目录、主目录、
  数据目录、其父目录及图片目录当成 Git 目录，目录非空且不是仓库时返回 `GIT_DIR_NOT_EMPTY` 不删除。
- **测试新增 7 项（总计 46 项全过）。** 新增 `test/git.test.js` 6 项与 `test/cli.test.js` 1 项，覆盖快照落盘 / 提交 / 推送、无改动不重复
  提交、远端他人提交对齐且保留非受管文件、改名清理、配置校验与令牌脱敏 / 清空 / 环境变量、不安全目录
  与非空目录拒绝、面板闲置自动同步与活动重置计时，以及 CLI `git enable/status/sync/disable` 与写命令
  自动同步（本地裸仓库，离线可跑）。

## 1.0.1 — 2026-12-18

### 文档

- **补齐安装与升级说明。** README 的安装章节改为和「代码提交」等插件一致的结构：新增安装流程
  示意图 `docs/images/install-flow.svg`（插件 → 添加插件 → GitHub 地址 → 启用 → 打开「角色工坊」），
  并分「DSH Desktop（Windows）」「DSH Web 命令行」「本地源码 / 离线包」三种方式逐步说明；
  补充安装后检查、升级（官方桌面版插件以 git 依赖冻结，改源码目录不生效，需卸载重装）、卸载
  （数据与配置在 `~/.dsh-animechar`，不会随卸载删除）、环境要求与插件清单。
- 测试改为引用 `PLUGIN_VERSION`，不再在测试里写死版本号。

## 1.0.0 — 2026-12-18

### 新增

- **初版上线：二次元角色工坊 `dsh-animechar`。** 侧边栏新增「角色工坊」面板，把「按参数设计角色
  → 合成准确提示词 → 交给 AI 生成图片」串成一条完整链路。
- **26 个角色参数分 4 组。** 外貌（性别气质、年龄感、身形、发型、发色、瞳色、眼型、肤色、特征配件）、
  服装（服装风格、配色、衣着单品、随身配饰 / 道具）、动作与镜头（动作、表情、视线、景别、机位）、
  画面（场景、光照、氛围、画风、画幅、精细度、补充提示词、额外负面词）。每个选项带中文名和英文
  提示词片段，也支持用中文标签、英文片段或选项 id 指定；内置 5 个预设（元气偶像、银霜女剑士、
  霓虹赛博猫娘、月下汉服仙子、见习魔女）。
- **四种提示词格式实时合成。** SD 标签（含负面词与 width / height / steps / cfgScale / sampler /
  clipSkip / seed 推荐参数）、NovelAI、Midjourney（`--niji 6 --ar X --stylize 250 --no ...`）、
  自然语言（OpenAI 图像模型，带 `Avoid:`）。编辑草稿时防抖预览，可一键复制，并显示中文 tag 芯片。
- **AI 补全设定。** 输入一句中文描述（≤2000 字），用当前 DSH 模型补全 / 修改整套角色参数；
  只接受合法选项 id、中文标签或英文片段，无法识别的值忽略并记录，不会覆盖当前值。创建弹窗与
  编辑页都可使用。
- **生成图片与画廊。** 三种图像提供方：`placeholder`（本地 SVG 角色设定卡，离线默认）、
  `sdwebui`（`/sdapi/v1/txt2img`）、`openai`（`/images/generations`，支持 b64_json 与图片 URL）。
  每个角色保留最近 60 张图，支持灯箱查看、单张删除（二次确认）、生成前自动保存脏草稿。
- **Markdown 设定手稿导出。** 参数表 + 四种格式提示词 + 推荐参数 + 交给 AI 执行的建议 + JSON 快照。
- **Agent 工具 `animechar`。** 支持 schema / state / get / create / update / remove / duplicate /
  prompt / render / removeRender / suggest / export / settings / saveSettings。
- **独立 CLI `dsh-animechar`。** schema、presets、list、get、create、update、set、duplicate、
  remove、prompt、render、renders、export、config / config set、help、version；`--json` 输出稳定的
  `{ok,data}` / `{ok,error}` 与退出码（0 成功、1 业务错误、2 内部错误），可通过 `--data`、`--config`
  指定数据与配置文件，方便外部 AI 与脚本操作。
- **本地存储与安全。** 数据存 `~/.dsh-animechar/`（可用环境变量覆盖），写入带进程内队列、跨进程
  lockfile 与原子 rename；写操作要求 `X-AnimeChar-Action: 1` 请求头；图片路由只允许 `images/` 目录内
  的白名单扩展名，SVG 响应带 CSP 与 nosniff；API Key 只返回脱敏提示（`****` + 后 4 位），支持用
  环境变量 `DSH_ANIMECHAR_IMAGE_KEY` 覆盖。
- **单元测试 39 项。** 覆盖字段校验、提示词合成与手稿、AI 解析与流式调用（mock）、服务层增删改查 /
  渲染 / 设置 / 图片路径安全、CLI 端到端。
