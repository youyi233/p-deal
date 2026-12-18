# 变更记录

本文件记录每个版本做了什么。每个版本的详细说明在 `docs/releases/` 下。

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
