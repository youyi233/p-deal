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
| 生成图片 | 三种提供方：`placeholder`（本地 SVG 角色设定卡，离线可用，默认）、`sdwebui`（Stable Diffusion WebUI / Forge）、`openai`（OpenAI 兼容 `/images/generations`） |
| 画廊 | 每个角色保留最近 60 张生成图，最新的排在前面；可点开大图、可删除单张；生成前自动保存脏草稿 |
| 设定手稿 | 一键导出 Markdown 手稿：参数表 + 四种格式提示词 + 推荐参数 + 交给 AI 执行的建议 + JSON 快照 |
| Agent 工具 | 工具 `animechar` 支持 schema / state / get / create / update / remove / duplicate / prompt / render / removeRender / suggest / export / settings / saveSettings |
| CLI | `dsh-animechar` 命令覆盖全部角色、提示词、出图、配置操作，`--json` 输出稳定的 `{ok,data}` / `{ok,error}` |
| 数据本机 | 角色存 `~/.dsh-animechar/data.json`，配置存 `config.json`，图片存 `images/<角色ID>/` |

## 安装到 DSH

把本目录作为本地插件安装（或从 GitHub `youyi233/p-deal` 安装）。插件清单：

- `package.json`：`dsh.manifestVersion: 1`，`cordis.patch.yml` 插入插件 `dsh-animechar`
- `client.js`：向 `sidebar.panellist` 注册「角色工坊」入口、向 `main` 注册面板
- `index.js`：注册 `/api/animechar/*` 路由和 Agent 工具 `animechar`

安装后在左侧栏点「角色工坊」即可打开面板。

## 界面怎么用

1. **新建角色**：左侧点「新建角色」→ 选一个预设或空白 / 在上方输入一句话让 AI 生成设定 → 确认名字和简介 → 创建。
2. **调参数**：右侧按「外貌 / 服装 / 动作与镜头 / 画面」四个页签修改；每改一项，下方提示词卡实时更新。
3. **看提示词**：提示词卡切换 SD 标签 / NovelAI / Midjourney / 自然语言，点「复制」拿到正向或负面提示词，页面上还有中文 tag 芯片与推荐参数。
4. **生成图片**：点「生成图片」，使用当前配置的图像提供方；如果是 `placeholder`，会得到一张包含参数和名字的本地 SVG 设定卡。
5. **导出手稿**：点「导出手稿」得到 `<角色名>-设定手稿.md`，可以直接交给外部 AI 或存进项目文档。
6. **设置**：右上角设置里切换图像提供方，填写 SD WebUI 地址或 OpenAI 兼容接口的 baseUrl / model / API Key（界面只显示 `****` + 后 4 位）。

## 提示词格式

| 格式 | 适用 | 特点 |
|:--|:--|:--|
| `sd` | Stable Diffusion / SD WebUI / Forge | 质量前缀 + 英文标签，自带负面词与完整参数 |
| `nai` | NovelAI | `very aesthetic` 等质量前缀与 NAI 负面词 |
| `mj` | Midjourney | 自然语言 + `--niji 6 --ar X --stylize 250 --no ...` |
| `natural` | OpenAI 图像模型 / GPT-Image 等 | 一段自然语言描述 + `Avoid: ...` |

画幅与推荐尺寸：`1:1` 1024×1024、`3:4` 896×1152（默认）、`2:3` 832×1216、`9:16` 864×1536、
`4:3` 1152×896、`16:9` 1536×864。OpenAI 兼容接口会把尺寸折算成模型支持的档位
（gpt-image 系列 1024×1024 / 1024×1536 / 1536×1024，dall-e 系列 1024×1024 / 1024×1792 / 1792×1024）。

## 图像提供方

| 提供方 | 说明 |
|:--|:--|
| `placeholder`（默认） | 本地生成 SVG 角色设定卡，不联网、不需要任何 Key，用来跑通全流程 |
| `sdwebui` | 调用 `POST {baseUrl}/sdapi/v1/txt2img`，默认 `http://127.0.0.1:7860` |
| `openai` | 调用 `POST {baseUrl}/images/generations`，Bearer API Key，支持 `b64_json` 或返回图片 URL |

API Key 可以写在配置里，也可以用环境变量 `DSH_ANIMECHAR_IMAGE_KEY` 提供（环境变量优先，不落盘）。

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
```

全局参数：`--json` 输出 `{"ok":true,"data":...}` 或 `{"ok":false,"error":{message,code,status}}`；
`--data <文件>`、`--config <文件>` 指定数据 / 配置文件（默认在 `~/.dsh-animechar/`）。
退出码：`0` 成功、`1` 参数或业务错误、`2` 未预期的内部错误。纯文本模式出错时写到 stderr。

常用错误码：`INVALID_FIELD_VALUE`、`UNKNOWN_FIELD`、`UNKNOWN_PRESET`、`INVALID_INPUT`、
`MISSING_ID`、`CHARACTER_NOT_FOUND`、`RENDER_NOT_FOUND`、`INVALID_FORMAT`、`INVALID_SEED`、
`UNKNOWN_PROVIDER`、`INVALID_CONFIG`、`IMAGE_KEY_MISSING`、`IMAGE_REQUEST_FAILED`、`CLI_USAGE`、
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
| `provider` / `format` / `seed` / `note` | render |
| `renderId` | removeRender |
| `settings` | saveSettings，如 `{provider, openai:{apiKey}, clearApiKey}` |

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
| `POST /api/animechar/ai/suggest` | 用当前 DSH 模型把一句话补全成角色参数 |
| `POST /api/animechar/prompt/preview` | 不落盘地合成提示词（编辑草稿实时预览用） |
| `POST /api/animechar/export` | 生成 Markdown 设定手稿 |
| `GET /api/animechar/image?path=...` | 读取生成图片；只允许 `images/` 目录内的白名单图片扩展名 |

## 数据与配置

- 数据目录默认 `~/.dsh-animechar/`，可用环境变量 `DSH_ANIMECHAR_HOME` 整体改路径，
  或用 `DSH_ANIMECHAR_DATA` / `DSH_ANIMECHAR_CONFIG` 单独指定文件。
- `data.json` 写入带进程内队列、跨进程 lockfile 和原子 rename，插件面板与 CLI 同时操作不会写坏文件。
- 角色字段会被严格校验，非法值直接报错并提示可选项；AI 输出和历史数据用宽松模式读取，
  无法识别的值忽略并记入 `ignored`，不会覆盖已有值。
- 图片路由校验解析后的路径必须以 `images/` 目录开头，且扩展名在白名单内；SVG 响应带
  `X-Content-Type-Options: nosniff` 和 `Content-Security-Policy: default-src 'none'`，不会执行脚本。
- 设置接口永远不返回明文 API Key，只返回 `apiKeySet / apiKeyHint / apiKeyFromEnv`。

## 开发与测试

```bash
npm test       # node --test，运行 test/ 下全部单元测试
npm run check  # node --check 三个入口文件 + npm test
```

测试覆盖：字段 schema 与补丁校验、提示词合成四种格式与手稿、AI 补全解析与流式调用（mock）、
服务层增删改查 / 渲染 / 导出手稿 / 设置脱敏 / 图片路径安全、CLI 端到端（spawn 子进程）。

## 版本与发布说明

- 变更记录见 [CHANGELOG.md](./CHANGELOG.md)
- 每个版本的详细说明见 `docs/releases/<版本号>.md`

## License

MIT
