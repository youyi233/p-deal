window.__ModuleLoader__.load({
  id: 'dsh-animechar',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React
    const API = '/api/animechar'

    const ICONS = {
      plus: 'M12 5v14M5 12h14',
      trash: 'M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6',
      save: 'M5 4h11l4 4v12H5zM8 4v6h8V4M8 20v-6h8v6',
      refresh: 'M20 11a8 8 0 0 0-14.9-4M4 4v5h5M4 13a8 8 0 0 0 14.9 4M20 20v-5h-5',
      sparkles: 'M11 3l1.6 4.4L17 9l-4.4 1.6L11 15l-1.6-4.4L5 9l4.4-1.6zM18.5 14l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z',
      image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M9 9.5h.01',
      settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M7 14v6',
      copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
      download: 'M12 4v11M7.5 11.5 12 16l4.5-4.5M5 20h14',
      close: 'M6 6l12 12M18 6 6 18',
      search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4 4',
      alert: 'M12 4 2.6 20h18.8L12 4zM12 10v4M12 17.2v.2',
      check: 'm4 12 5 5L20 6',
      wand: 'M4 20 15 9M13 5l1 2.5L16.5 8 14 9 13 11.5 12 9 9.5 8 12 7zM19 13l.7 1.6 1.6.7-1.6.7L19 17.6l-.7-1.6-1.6-.7 1.6-.7z',
      brush: 'M14.5 4.5 19.5 9.5 9 20H4v-5zM12.5 6.5l5 5',
      film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4',
      menu: 'M4 7h16M4 12h16M4 17h16',
      user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0',
      cheat: 'M9 6 4 12l5 6M15 6l5 6-5 6',
      reset: 'M4 12a8 8 0 1 0 2.4-5.7M4 5v4h4',
      git: 'M6 3v12M18 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6M18 9a9 9 0 0 1-9 9',
    }

    function Icon({ name, size = 15 }) {
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.9,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': true,
      }, h('path', { d: ICONS[name] || ICONS.sparkles }))
    }

    function SidebarIcon({ size = 18 }) {
      return h('span', { className: 'ac-side-icon' },
        h('svg', {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.9,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': true,
        },
        h('path', { d: 'M17.5 3.8 20.2 6.5 9 17.7a4.2 4.2 0 0 1-2 .95l-3.3.65.65-3.3a4.2 4.2 0 0 1 .95-2z' }),
        h('path', { d: 'm15.4 5.9 2.7 2.7' }),
        h('path', { d: 'M6.5 5.2l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z' }),
        h('circle', { cx: 18.2, cy: 17.6, r: 0.9, fill: 'currentColor', stroke: 'none' })))
    }

    async function api(path, body, signal) {
      const method = body === undefined ? 'GET' : 'POST'
      const headers = { Accept: 'application/json' }
      if (method === 'POST') {
        headers['Content-Type'] = 'application/json'
        headers['X-AnimeChar-Action'] = '1'
      }
      const response = await fetch(API + path, {
        method,
        headers,
        body: method === 'POST' ? JSON.stringify(body) : undefined,
        signal,
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) {
        const base = data.error || '请求失败（' + response.status + '）'
        // 插件前端可能被页面热更新到新版而后端进程还是旧版，新增路由会 404，提示用户重启。
        const message = response.status === 404 ? base + '（若刚升级过插件，请完全退出并重新启动 DSH）' : base
        const error = new Error(message)
        error.code = data.code
        error.status = response.status
        throw error
      }
      return data
    }

    function cx(...names) {
      return names.filter(Boolean).join(' ')
    }

    function cloneJson(value) {
      return JSON.parse(JSON.stringify(value))
    }

    function draftKey(draft) {
      return JSON.stringify({ name: draft.name, brief: draft.brief, fields: draft.fields })
    }

    function defaultsFromSchema(schema) {
      const fields = {}
      for (const field of schema?.fields || []) {
        fields[field.key] = field.type === 'multi' ? [...(field.default || [])] : field.default
      }
      return fields
    }

    function shortTime(iso) {
      if (!iso) return ''
      const date = new Date(iso)
      if (Number.isNaN(date.getTime())) return ''
      const pad = value => String(value).padStart(2, '0')
      return pad(date.getMonth() + 1) + '/' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes())
    }

    function providerLabel(settings, id) {
      const found = (settings?.providers || []).find(item => item.id === id)
      return found ? found.label : (id || '')
    }

    function gitChipText(git, busy) {
      if (!git) return ''
      if (busy || git.syncing) return '同步中…'
      if (git.dirty) return git.lastSync?.lastOk === false ? '同步失败' : '待同步'
      if (git.lastSync?.lastOk === false) return '同步失败'
      if (git.lastSync?.lastSyncAt) return 'Git 已同步 ' + shortTime(git.lastSync.lastSyncAt)
      return 'Git 未同步'
    }

    function gitChipTitle(git) {
      if (!git) return ''
      const last = git.lastSync || {}
      const lines = ['Git 保存：' + (git.repoUrl || '未填写仓库地址')]
      lines.push('分支 ' + (git.branch || 'main') + ' · 本地目录 ' + (git.dir || ''))
      if (last.lastOk === false && last.lastError) lines.push('上次失败：' + last.lastError.message)
      else if (last.lastSyncAt) lines.push('上次同步：' + last.lastSyncAt + (last.commit ? ' · 提交 ' + last.commit : ''))
      lines.push('点击立即同步')
      return lines.join('\n')
    }

    function gitSummaryText(git) {
      if (!git) return ''
      const parts = ['本地目录：' + (git.dir || '')]
      if (git.syncing) parts.push('正在同步…')
      else if (git.dirty) parts.push('有改动等待同步')
      const last = git.lastSync || {}
      if (last.lastOk === false && last.lastError) parts.push('上次同步失败：' + last.lastError.message)
      else if (last.lastSyncAt) parts.push('上次同步：' + shortTime(last.lastSyncAt) + (last.commit ? '（' + last.commit + (last.pushed ? '，已推送' : '') + '）' : ''))
      return parts.join(' · ')
    }

    function imageSrc(render) {
      return API + '/image?path=' + encodeURIComponent(render.file)
    }

    async function copyText(text) {
      try {
        await navigator.clipboard.writeText(text)
        return true
      } catch {
        // 某些内嵌页面没有 clipboard 权限，退回临时 textarea
      }
      try {
        const holder = document.createElement('textarea')
        holder.value = text
        holder.style.position = 'fixed'
        holder.style.opacity = '0'
        document.body.appendChild(holder)
        holder.select()
        const ok = document.execCommand('copy')
        holder.remove()
        return ok
      } catch {
        return false
      }
    }

    function downloadText(fileName, text, mime = 'text/markdown;charset=utf-8') {
      const blob = new Blob([text], { type: mime })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = fileName
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1200)
    }

    function FieldControl({ field, value, onChange }) {
      const label = h('div', { className: 'ac-field-label' },
        h('span', null, field.label),
        field.hint ? h('span', { className: 'ac-field-hint', title: field.hint }, field.type === 'multi' ? '可多选' : '') : null)
      if (field.type === 'multi') {
        const selected = Array.isArray(value) ? value : []
        return h('div', { className: 'ac-field ac-field-wide' },
          label,
          h('div', { className: 'ac-chips' },
            (field.options || []).map(option => {
              const on = selected.includes(option.id)
              return h('button', {
                key: option.id,
                type: 'button',
                className: cx('ac-chip', on && 'on'),
                title: option.en,
                'aria-pressed': on,
                onClick: () => {
                  const next = on ? selected.filter(id => id !== option.id) : [...selected, option.id]
                  onChange(next)
                },
              }, option.zh)
            })),
          field.hint ? h('div', { className: 'ac-field-note' }, field.hint) : null)
      }
      if (field.type === 'text') {
        return h('div', { className: 'ac-field ac-field-wide' },
          label,
          h('textarea', {
            className: 'ac-textarea',
            rows: 2,
            maxLength: field.max || 600,
            value: typeof value === 'string' ? value : '',
            placeholder: field.hint || '',
            onChange: event => onChange(event.target.value),
          }))
      }
      return h('div', { className: 'ac-field' },
        label,
        h('select', {
          className: 'ac-select',
          value: value ?? field.default ?? '',
          title: field.hint || '',
          onChange: event => onChange(event.target.value),
        }, (field.options || []).map(option => h('option', {
          key: option.id,
          value: option.id,
          title: option.en,
        }, option.zh))))
    }

    function NewCharacterDialog({ schema, presets, onClose, onCreated, flash }) {
      const [presetId, setPresetId] = useState(presets[0]?.id || '')
      const [name, setName] = useState(presets[0]?.name || '')
      const [brief, setBrief] = useState(presets[0]?.brief || '')
      const [fields, setFields] = useState(() => {
        const preset = presets[0]
        return preset ? cloneJson(preset.fields) : defaultsFromSchema(schema)
      })
      const [idea, setIdea] = useState('')
      const [aiBusy, setAiBusy] = useState(false)
      const [creating, setCreating] = useState(false)
      const [error, setError] = useState('')
      const [aiNotes, setAiNotes] = useState('')
      const abortRef = useRef(null)
      const pendingRef = useRef(false)

      useEffect(() => () => {
        if (abortRef.current) abortRef.current.abort()
      }, [])

      function choosePreset(preset) {
        setPresetId(preset ? preset.id : '')
        setName(preset ? preset.name : '')
        setBrief(preset ? preset.brief : '')
        setFields(preset ? cloneJson(preset.fields) : defaultsFromSchema(schema))
        setAiNotes('')
        setError('')
      }

      async function runAi() {
        const text = idea.trim()
        if (!text) {
          setError('先用一句话描述你想要的角色，再让 AI 生成设定。')
          return
        }
        setAiBusy(true)
        setError('')
        const controller = new AbortController()
        abortRef.current = controller
        try {
          const result = await api('/ai/suggest', {
            idea: text,
            name,
            brief,
            fields,
          }, controller.signal)
          const suggestion = result.suggestion
          if (suggestion.name) setName(suggestion.name)
          if (suggestion.brief) setBrief(suggestion.brief)
          setFields(cloneJson(suggestion.fields))
          setAiNotes((suggestion.notes || 'AI 已补全设定') + (suggestion.ignored?.length ? `（忽略 ${suggestion.ignored.length} 个无效值）` : ''))
          flash('AI 设定已填入，可直接创建或继续修改')
        } catch (aiError) {
          if (aiError.name !== 'AbortError' && !controller.signal.aborted) {
            setError(aiError.message)
            flash(aiError.message, 'error')
          }
        } finally {
          setAiBusy(false)
          abortRef.current = null
        }
      }

      async function create() {
        if (pendingRef.current) return
        pendingRef.current = true
        setCreating(true)
        setError('')
        try {
          const result = await api('/character/create', {
            name: name.trim(),
            brief,
            presetId: presetId || undefined,
            fields,
          })
          onCreated(result.view, result.character)
        } catch (createError) {
          setError(createError.message)
          flash(createError.message, 'error')
        } finally {
          pendingRef.current = false
          setCreating(false)
        }
      }

      return h('div', { className: 'ac-overlay', onMouseDown: event => { if (event.target === event.currentTarget && !creating && !aiBusy) onClose() } },
        h('div', { className: 'ac-modal ac-modal-wide', role: 'dialog', 'aria-label': '新建角色' },
          h('div', { className: 'ac-modal-head' },
            h('h2', null, '新建二次元角色'),
            h('button', { type: 'button', className: 'ac-icon-btn', title: '关闭', onClick: onClose, disabled: creating }, h(Icon, { name: 'close' }))),
          h('div', { className: 'ac-modal-body' },
            error ? h('div', { className: 'ac-alert' }, h(Icon, { name: 'alert' }), h('span', null, error)) : null,
            h('div', { className: 'ac-section-title' }, '1. 选一个起点'),
            h('div', { className: 'ac-preset-grid' },
              presets.map(preset => h('button', {
                key: preset.id,
                type: 'button',
                className: cx('ac-preset', presetId === preset.id && 'on'),
                onClick: () => choosePreset(preset),
              },
              h('div', { className: 'ac-preset-name' }, preset.name),
              h('div', { className: 'ac-preset-tag' }, preset.tag),
              h('div', { className: 'ac-preset-brief' }, preset.brief))),
              h('button', {
                type: 'button',
                className: cx('ac-preset ac-preset-blank', presetId === '' && 'on'),
                onClick: () => choosePreset(null),
              },
              h('div', { className: 'ac-preset-name' }, '从空白开始'),
              h('div', { className: 'ac-preset-tag' }, '默认参数'),
              h('div', { className: 'ac-preset-brief' }, '使用默认外貌与场景，先创建再慢慢调。'))),
            h('div', { className: 'ac-section-title' }, '2. 让 AI 按一句描述补全（可选）'),
            h('div', { className: 'ac-ai-box' },
              h('textarea', {
                className: 'ac-textarea',
                rows: 2,
                maxLength: 2000,
                value: idea,
                placeholder: '例如：银发红瞳的猫耳少女，穿白蓝水手服，在天台夕阳下回头比耶，画风要赛璐璐动画',
                onChange: event => setIdea(event.target.value),
              }),
              h('div', { className: 'ac-ai-row' },
                h('span', { className: 'ac-ai-note' }, aiNotes || 'AI 会按字段选项补全全部参数，填入下面后可继续修改。'),
                aiBusy
                  ? h('button', { type: 'button', className: 'ac-btn', onClick: () => abortRef.current && abortRef.current.abort() }, '取消')
                  : null,
                h('button', {
                  type: 'button',
                  className: 'ac-btn',
                  disabled: aiBusy || creating || !idea.trim(),
                  onClick: runAi,
                }, h(Icon, { name: 'sparkles' }), aiBusy ? 'AI 生成中…' : 'AI 生成设定'))),
            h('div', { className: 'ac-section-title' }, '3. 确认名字与设定'),
            h('div', { className: 'ac-form-grid' },
              h('label', { className: 'ac-form-row' },
                h('span', null, '角色名'),
                h('input', {
                  className: 'ac-input',
                  value: name,
                  maxLength: 60,
                  placeholder: '未命名角色',
                  onChange: event => setName(event.target.value),
                })),
              h('label', { className: 'ac-form-row ac-form-wide' },
                h('span', null, '一句话设定'),
                h('textarea', {
                  className: 'ac-textarea',
                  rows: 2,
                  value: brief,
                  maxLength: 600,
                  placeholder: '这个角色是谁、在做什么',
                  onChange: event => setBrief(event.target.value),
                })))),
          h('div', { className: 'ac-modal-foot' },
            h('span', { className: 'ac-foot-note' }, '创建后可在右侧继续微调参数、预览提示词并生成图片'),
            h('button', { type: 'button', className: 'ac-btn', onClick: onClose, disabled: creating }, '取消'),
            h('button', { type: 'button', className: 'ac-btn ac-btn-primary', onClick: create, disabled: creating || aiBusy },
              h(Icon, { name: creating ? 'refresh' : 'plus' }), creating ? '创建中…' : '创建角色'))))
    }

    function SettingsDialog({ settings, git, onClose, onSaved, flash }) {
      const [provider, setProvider] = useState(settings.provider || 'placeholder')
      const [openai, setOpenai] = useState({
        baseUrl: settings.openai.baseUrl || '',
        model: settings.openai.model || '',
        timeoutMs: String(settings.openai.timeoutMs || 180000),
        apiKey: '',
      })
      const [sdwebui, setSdwebui] = useState({
        baseUrl: settings.sdwebui.baseUrl || '',
        steps: String(settings.sdwebui.steps ?? 28),
        cfgScale: String(settings.sdwebui.cfgScale ?? 7),
        sampler: settings.sdwebui.sampler || '',
        timeoutMs: String(settings.sdwebui.timeoutMs || 300000),
      })
      const gitSource = settings.git || {}
      const [gitForm, setGitForm] = useState({
        enabled: Boolean(gitSource.enabled),
        repoUrl: gitSource.repoUrl || '',
        branch: gitSource.branch || 'main',
        dir: gitSource.dir || '',
        autoPush: gitSource.autoPush !== false,
        idleSeconds: String(gitSource.idleSeconds ?? 120),
        authorName: gitSource.authorName || 'dsh-animechar',
        authorEmail: gitSource.authorEmail || 'dsh-animechar@users.noreply.local',
        token: '',
      })
      const [clearKey, setClearKey] = useState(false)
      const [clearGitToken, setClearGitToken] = useState(false)
      const [saving, setSaving] = useState(false)
      const [syncing, setSyncing] = useState(false)
      const [error, setError] = useState('')
      const pendingRef = useRef(false)
      const gitInfo = settings.git || {}

      function buildPatch() {
        return {
          provider,
          openai: {
            baseUrl: openai.baseUrl,
            model: openai.model,
            timeoutMs: Number(openai.timeoutMs),
            ...(openai.apiKey.trim() ? { apiKey: openai.apiKey.trim() } : {}),
          },
          sdwebui: {
            baseUrl: sdwebui.baseUrl,
            steps: Number(sdwebui.steps),
            cfgScale: Number(sdwebui.cfgScale),
            sampler: sdwebui.sampler,
            timeoutMs: Number(sdwebui.timeoutMs),
          },
          git: {
            enabled: gitForm.enabled,
            repoUrl: gitForm.repoUrl.trim(),
            branch: gitForm.branch.trim() || 'main',
            dir: gitForm.dir.trim(),
            autoPush: gitForm.autoPush,
            idleSeconds: Number(gitForm.idleSeconds),
            authorName: gitForm.authorName.trim() || 'dsh-animechar',
            authorEmail: gitForm.authorEmail.trim() || 'dsh-animechar@users.noreply.local',
            ...(gitForm.token.trim() ? { token: gitForm.token.trim() } : {}),
          },
          clearApiKey: clearKey,
          clearGitToken,
        }
      }

      async function save() {
        if (pendingRef.current) return
        pendingRef.current = true
        setSaving(true)
        setError('')
        try {
          const result = await api('/settings/save', buildPatch())
          setGitForm(current => ({ ...current, token: '' }))
          setClearGitToken(false)
          flash('设置已保存')
          onSaved(result.view)
        } catch (saveError) {
          setError(saveError.message)
          flash(saveError.message, 'error')
        } finally {
          pendingRef.current = false
          setSaving(false)
        }
      }

      async function saveAndSync() {
        if (pendingRef.current) return
        pendingRef.current = true
        setSaving(true)
        setSyncing(true)
        setError('')
        try {
          let saved
          try {
            saved = await api('/settings/save', buildPatch())
          } catch (saveError) {
            setError(saveError.message)
            flash(saveError.message, 'error')
            return
          }
          setGitForm(current => ({ ...current, token: '' }))
          setClearGitToken(false)
          onSaved(saved.view, { close: false })
          try {
            const result = await api('/git/sync', {})
            if (result.committed) {
              flash(result.pushed
                ? `已同步并推送：${result.commit}（${result.counts.files} 个文件）`
                : `已提交到本地仓库：${result.commit}（未推送）`)
            } else if (result.pushed) {
              flash('远端已是最新')
            } else {
              flash('没有需要同步的改动')
            }
            onSaved(result.view || saved.view)
          } catch (syncError) {
            setError(syncError.message)
            flash(syncError.message, 'error')
          }
        } finally {
          pendingRef.current = false
          setSaving(false)
          setSyncing(false)
        }
      }

      return h('div', { className: 'ac-overlay', onMouseDown: event => { if (event.target === event.currentTarget && !saving) onClose() } },
        h('div', { className: 'ac-modal', role: 'dialog', 'aria-label': '图像服务设置' },
          h('div', { className: 'ac-modal-head' },
            h('h2', null, '图像服务设置'),
            h('button', { type: 'button', className: 'ac-icon-btn', title: '关闭', onClick: onClose, disabled: saving }, h(Icon, { name: 'close' }))),
          h('div', { className: 'ac-modal-body' },
            error ? h('div', { className: 'ac-alert' }, h(Icon, { name: 'alert' }), h('span', null, error)) : null,
            h('div', { className: 'ac-section-title' }, '出图方式'),
            h('div', { className: 'ac-provider-list' },
              (settings.providers || []).map(item => h('button', {
                key: item.id,
                type: 'button',
                className: cx('ac-provider', provider === item.id && 'on'),
                onClick: () => setProvider(item.id),
              },
              h('div', { className: 'ac-provider-dot' }),
              h('div', null,
                h('div', { className: 'ac-provider-name' }, item.label),
                h('div', { className: 'ac-provider-hint' }, item.hint))))),
            h('div', { className: 'ac-section-title' }, 'Stable Diffusion WebUI / Forge'),
            h('div', { className: 'ac-form-grid' },
              h('label', { className: 'ac-form-row ac-form-wide' },
                h('span', null, '接口地址'),
                h('input', { className: 'ac-input', value: sdwebui.baseUrl, placeholder: 'http://127.0.0.1:7860', onChange: event => setSdwebui({ ...sdwebui, baseUrl: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '采样步数'),
                h('input', { className: 'ac-input', value: sdwebui.steps, inputMode: 'numeric', onChange: event => setSdwebui({ ...sdwebui, steps: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, 'CFG 强度'),
                h('input', { className: 'ac-input', value: sdwebui.cfgScale, inputMode: 'decimal', onChange: event => setSdwebui({ ...sdwebui, cfgScale: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '采样器'),
                h('input', { className: 'ac-input', value: sdwebui.sampler, placeholder: 'DPM++ 2M Karras', onChange: event => setSdwebui({ ...sdwebui, sampler: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '超时（毫秒）'),
                h('input', { className: 'ac-input', value: sdwebui.timeoutMs, inputMode: 'numeric', onChange: event => setSdwebui({ ...sdwebui, timeoutMs: event.target.value }) }))),
            h('div', { className: 'ac-form-note' }, '需要先在 WebUI / Forge 启动参数里加 --api。二次元模型推荐使用 sd 格式的标签提示词。'),
            h('div', { className: 'ac-section-title' }, 'OpenAI 兼容图像接口'),
            h('div', { className: 'ac-form-grid' },
              h('label', { className: 'ac-form-row ac-form-wide' },
                h('span', null, '接口地址（baseUrl）'),
                h('input', { className: 'ac-input', value: openai.baseUrl, placeholder: 'https://api.openai.com/v1', onChange: event => setOpenai({ ...openai, baseUrl: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '模型名'),
                h('input', { className: 'ac-input', value: openai.model, placeholder: 'gpt-image-1', onChange: event => setOpenai({ ...openai, model: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '超时（毫秒）'),
                h('input', { className: 'ac-input', value: openai.timeoutMs, inputMode: 'numeric', onChange: event => setOpenai({ ...openai, timeoutMs: event.target.value }) })),
              h('label', { className: 'ac-form-row ac-form-wide' },
                h('span', null, 'API Key'),
                h('input', {
                  className: 'ac-input',
                  type: 'password',
                  autoComplete: 'off',
                  value: openai.apiKey,
                  placeholder: settings.openai.apiKeyFromEnv
                    ? '当前由环境变量 DSH_ANIMECHAR_IMAGE_KEY 提供'
                    : (settings.openai.apiKeySet ? `已设置 ${settings.openai.apiKeyHint}，留空保持不变` : '未设置，填写后保存到本机配置'),
                  onChange: event => setOpenai({ ...openai, apiKey: event.target.value }),
                })),
              settings.openai.apiKeySet && !settings.openai.apiKeyFromEnv
                ? h('label', { className: 'ac-check-row' },
                  h('input', { type: 'checkbox', checked: clearKey, onChange: event => setClearKey(event.target.checked) }),
                  h('span', null, '清空已保存的 API Key'))
                : null),
            h('div', { className: 'ac-form-note' }, '密钥只保存在本机 ~/.dsh-animechar/config.json，接口只返回脱敏后的提示；也可以用环境变量 DSH_ANIMECHAR_IMAGE_KEY 提供，优先级更高。智谱 CogView 填 baseUrl https://open.bigmodel.cn/api/paas/v4、模型 cogview-3-flash（免费），尺寸会自动折算成 864×1152 等枚举值。'),
            h('div', { className: 'ac-section-title' }, 'Git 保存（p-deal 仓库）'),
            h('div', { className: 'ac-form-note' }, '启用后，角色 JSON 保存到 characters/、设定手稿保存到 prompts/、生成图片保存到 images/<角色名>-<角色ID>/，全部放在本地 p-deal 仓库目录。写入操作结束并静默超过设定秒数后自动提交，勾选自动推送时同时 push。'),
            h('div', { className: 'ac-form-grid' },
              h('label', { className: 'ac-check-row' },
                h('input', { type: 'checkbox', checked: gitForm.enabled, onChange: event => setGitForm({ ...gitForm, enabled: event.target.checked }) }),
                h('span', null, '启用 Git 保存与静默自动同步')),
              h('label', { className: 'ac-form-row ac-form-wide' },
                h('span', null, 'Git 仓库地址'),
                h('input', {
                  className: 'ac-input',
                  value: gitForm.repoUrl,
                  placeholder: 'https://github.com/youyi233/p-deal-data.git 或 git@github.com:you/p-deal-data.git',
                  onChange: event => setGitForm({ ...gitForm, repoUrl: event.target.value }),
                })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '分支'),
                h('input', { className: 'ac-input', value: gitForm.branch, placeholder: 'main', onChange: event => setGitForm({ ...gitForm, branch: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '静默等待（秒）'),
                h('input', { className: 'ac-input', value: gitForm.idleSeconds, inputMode: 'numeric', placeholder: '120', onChange: event => setGitForm({ ...gitForm, idleSeconds: event.target.value }) })),
              h('label', { className: 'ac-form-row ac-form-wide' },
                h('span', null, '本地目录（留空默认 ~/.dsh-animechar/p-deal）'),
                h('input', { className: 'ac-input', value: gitForm.dir, placeholder: '~/.dsh-animechar/p-deal', onChange: event => setGitForm({ ...gitForm, dir: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '提交作者名'),
                h('input', { className: 'ac-input', value: gitForm.authorName, placeholder: 'dsh-animechar', onChange: event => setGitForm({ ...gitForm, authorName: event.target.value }) })),
              h('label', { className: 'ac-form-row' },
                h('span', null, '提交作者邮箱'),
                h('input', { className: 'ac-input', value: gitForm.authorEmail, placeholder: 'dsh-animechar@users.noreply.local', onChange: event => setGitForm({ ...gitForm, authorEmail: event.target.value }) })),
              h('label', { className: 'ac-form-row ac-form-wide' },
                h('span', null, '访问令牌（可选）'),
                h('input', {
                  className: 'ac-input',
                  type: 'password',
                  autoComplete: 'off',
                  value: gitForm.token,
                  placeholder: gitInfo.tokenFromEnv
                    ? '当前由环境变量 DSH_ANIMECHAR_GIT_TOKEN 提供'
                    : (gitInfo.tokenSet ? `已设置 ${gitInfo.tokenHint}，留空保持不变` : '公开仓库或已配置 SSH / Git 凭据时可留空'),
                  onChange: event => setGitForm({ ...gitForm, token: event.target.value }),
                })),
              gitInfo.tokenSet && !gitInfo.tokenFromEnv
                ? h('label', { className: 'ac-check-row' },
                  h('input', { type: 'checkbox', checked: clearGitToken, onChange: event => setClearGitToken(event.target.checked) }),
                  h('span', null, '清空已保存的访问令牌'))
                : null,
              h('label', { className: 'ac-check-row' },
                h('input', { type: 'checkbox', checked: gitForm.autoPush, onChange: event => setGitForm({ ...gitForm, autoPush: event.target.checked }) }),
                h('span', null, '提交后自动推送到远端（取消勾选则只提交到本地仓库）'))),
            h('div', { className: 'ac-form-note' }, gitSummaryText(git) || '还没有同步过。')),
          h('div', { className: 'ac-modal-foot' },
            h('span', { className: 'ac-foot-note' }, '保存后立即生效，不需要重启 DSH'),
            h('button', { type: 'button', className: 'ac-btn', onClick: onClose, disabled: saving }, '取消'),
            h('button', {
              type: 'button',
              className: 'ac-btn',
              onClick: saveAndSync,
              disabled: saving,
              title: '保存设置并立即把角色、手稿、图片写入 p-deal 仓库，提交并推送',
            }, h(Icon, { name: syncing ? 'refresh' : 'git' }), syncing ? '同步中…' : '保存并立即同步'),
            h('button', { type: 'button', className: 'ac-btn ac-btn-primary', onClick: save, disabled: saving },
              h(Icon, { name: saving ? 'refresh' : 'save' }), saving ? '保存中…' : '保存设置'))))
    }

    function PreviewCard(props) {
      const { draftName, providerName, gallery, currentRender, armed, pending, onGenerate, onExport, onPick, onZoom, onDelete } = props
      return h('div', { className: 'ac-preview-card' },
        h('div', { className: 'ac-preview-stage' },
          currentRender
            ? h('img', { src: imageSrc(currentRender), alt: draftName || '角色预览', onClick: onZoom })
            : h('div', { className: 'ac-preview-empty' },
              h(Icon, { name: 'image', size: 34 }),
              h('b', null, '还没有生成图片'),
              h('span', null, '填好参数后点下面「生成图片」，当前出图方式：' + providerName)),
          currentRender
            ? h('button', {
              type: 'button',
              className: cx('ac-render-del', armed && 'armed'),
              title: '删除这张生成记录（再点一次确认）',
              disabled: Boolean(pending),
              onClick: onDelete,
            }, h(Icon, { name: 'trash', size: 14 }))
            : null,
          currentRender
            ? h('button', { type: 'button', className: 'ac-zoom', title: '放大查看', onClick: onZoom }, h(Icon, { name: 'search', size: 14 }))
            : null),
        currentRender
          ? h('div', { className: 'ac-preview-meta' },
            h('span', { className: 'ac-badge' }, currentRender.provider),
            currentRender.model ? h('span', { className: 'ac-badge' }, currentRender.model) : null,
            h('span', null, currentRender.width + '×' + currentRender.height),
            h('span', null, currentRender.format),
            h('span', null, shortTime(currentRender.createdAt)))
          : null,
        h('div', { className: 'ac-preview-actions' },
          h('button', {
            type: 'button',
            className: 'ac-btn ac-btn-primary ac-grow',
            disabled: Boolean(pending),
            onClick: onGenerate,
          }, h(Icon, { name: pending === 'render' ? 'refresh' : 'brush' }), pending === 'render' ? '生成中…' : '生成图片'),
          h('button', {
            type: 'button',
            className: 'ac-btn',
            disabled: Boolean(pending),
            title: '导出 Markdown 设定手稿（含四种提示词与参数）',
            onClick: onExport,
          }, h(Icon, { name: 'download' }), pending === 'export' ? '导出中…' : '导出手稿')),
        gallery.length > 1
          ? h('div', { className: 'ac-gallery' },
            gallery.map(render => h('button', {
              key: render.id,
              type: 'button',
              title: shortTime(render.createdAt) + ' · ' + render.provider,
              className: cx('ac-thumb-btn', currentRender && currentRender.id === render.id && 'on'),
              onClick: () => onPick(render.id),
            }, h('img', { src: imageSrc(render), alt: '', loading: 'lazy' }))))
          : null)
    }

    function PromptCard(props) {
      const { formats, format, onFormat, promptData, promptItem, promptBusy, onCopy } = props
      return h('div', { className: 'ac-prompt-card' },
        h('div', { className: 'ac-prompt-head' },
          h('b', null, '提示词'),
          promptBusy ? h('span', { className: 'ac-prompt-busy' }, '合成中…') : null,
          h('div', { className: 'ac-ftabs' },
            (formats || []).map(item => h('button', {
              key: item.id,
              type: 'button',
              title: item.hint,
              className: cx('ac-ftab', format === item.id && 'on'),
              onClick: () => onFormat(item.id),
            }, item.label)))),
        promptItem
          ? h('div', { className: 'ac-prompt-body' },
            h('div', { className: 'ac-prompt-block' },
              h('div', { className: 'ac-prompt-label' },
                h('span', null, '正向提示词'),
                h('button', {
                  type: 'button',
                  className: 'ac-copy-btn',
                  onClick: () => onCopy(promptItem.positive, '正向提示词'),
                }, h(Icon, { name: 'copy', size: 12 }), '复制')),
              h('pre', { className: 'ac-pre ac-pre-positive' }, promptItem.positive)),
            h('div', { className: 'ac-prompt-block' },
              h('div', { className: 'ac-prompt-label' },
                h('span', null, '负面提示词'),
                h('button', {
                  type: 'button',
                  className: 'ac-copy-btn',
                  onClick: () => onCopy(promptItem.negative || '', '负面提示词'),
                }, h(Icon, { name: 'copy', size: 12 }), '复制')),
              h('pre', { className: 'ac-pre ac-pre-negative' }, promptItem.negative || '（无）')),
            promptItem.params
              ? h('div', { className: 'ac-param-row' },
                Object.entries(promptItem.params).map(([key, value]) => h('span', { key, className: 'ac-pchip' },
                  key + ': ' + (typeof value === 'object' ? JSON.stringify(value) : String(value)))))
              : null,
            promptData.chips && promptData.chips.length
              ? h('div', { className: 'ac-chip-wrap' },
                promptData.chips.map((chip, index) => h('span', {
                  key: chip.field + '-' + index,
                  className: 'ac-tag',
                  title: chip.label + '：' + chip.en,
                }, chip.text)))
              : null,
            h('div', { className: 'ac-prompt-note' }, '复制正向 / 负面提示词交给任意图像 AI 即可出图；也可以直接点「生成图片」由插件调用已配置的图像服务。'))
          : h('div', { className: 'ac-prompt-empty' }, '选择角色后显示提示词'))
    }

    function Panel() {
      const [state, setState] = useState(null)
      const [error, setError] = useState('')
      const [pending, setPending] = useState('')
      const [selectedId, setSelectedId] = useState('')
      const [draft, setDraft] = useState(null)
      const [draftBase, setDraftBase] = useState('')
      const [livePrompts, setLivePrompts] = useState(null)
      const [promptBusy, setPromptBusy] = useState(false)
      const [group, setGroup] = useState('appearance')
      const [format, setFormat] = useState('sd')
      const [aiIdea, setAiIdea] = useState('')
      const [aiBusy, setAiBusy] = useState(false)
      const [previewId, setPreviewId] = useState('')
      const [toast, setToast] = useState(null)
      const [query, setQuery] = useState('')
      const [newOpen, setNewOpen] = useState(false)
      const [settingsOpen, setSettingsOpen] = useState(false)
      const [gitBusy, setGitBusy] = useState(false)
      const [lightbox, setLightbox] = useState(null)
      const [armed, setArmed] = useState('')
      const pendingRef = useRef('')
      const toastTimer = useRef(0)
      const armedTimer = useRef(0)
      const aiAbort = useRef(null)

      const flash = useCallback((text, tone = 'ok') => {
        setToast({ text, tone })
        window.clearTimeout(toastTimer.current)
        toastTimer.current = window.setTimeout(() => setToast(null), 3000)
      }, [])

      useEffect(() => () => {
        window.clearTimeout(toastTimer.current)
        window.clearTimeout(armedTimer.current)
        if (aiAbort.current) aiAbort.current.abort()
      }, [])

      const load = useCallback(async () => {
        try {
          const data = await api('/state')
          setState(data)
          setError('')
        } catch (loadError) {
          setError(loadError.message)
        }
      }, [])

      useEffect(() => {
        load()
        const onFocus = () => load()
        window.addEventListener('focus', onFocus)
        return () => window.removeEventListener('focus', onFocus)
      }, [load])

      const gitEnabled = Boolean(state?.git?.enabled)
      // 启用 Git 保存后每 6 秒刷新一次同步状态（静默同步发生在后台，界面不需要手动刷新）。
      useEffect(() => {
        if (!gitEnabled) return undefined
        const timer = window.setInterval(async () => {
          try {
            const status = await api('/git/status')
            setState(prev => (prev ? { ...prev, git: status } : prev))
          } catch {
            // 轮询失败忽略，下次再试
          }
        }, 6000)
        return () => window.clearInterval(timer)
      }, [gitEnabled])

      // 用户仍在操作（点击 / 键盘）时通知后端把闲置同步计时往后推。
      useEffect(() => {
        let last = 0
        const ping = () => {
          const now = Date.now()
          if (now - last < 12000) return
          last = now
          api('/git/activity', {}).catch(() => {})
        }
        window.addEventListener('pointerdown', ping, true)
        window.addEventListener('keydown', ping, true)
        return () => {
          window.removeEventListener('pointerdown', ping, true)
          window.removeEventListener('keydown', ping, true)
        }
      }, [])

      const pendingTaskCount = state?.queue?.pending?.length || 0
      // 有等待外部 AI 出图的任务时每 5 秒自动刷新一次视图，外部 AI 交图后面板自动出现新图。
      useEffect(() => {
        if (!pendingTaskCount) return undefined
        const timer = window.setInterval(() => { load() }, 5000)
        return () => window.clearInterval(timer)
      }, [pendingTaskCount, load])

      const characters = state?.characters || []
      const schema = state?.schema
      const pendingTasks = state?.queue?.pending || []
      const selected = characters.find(character => character.id === selectedId) || null
      const dirty = Boolean(draft && draftBase && draftKey(draft) !== draftBase)
      const fieldGroups = schema?.groups || []
      const activeGroups = fieldGroups.length ? fieldGroups : [{ id: group, label: group }]

      const groupFields = useMemo(() => {
        if (!schema) return []
        return schema.fields.filter(field => field.group === group)
      }, [schema, group])

      const promptData = livePrompts || selected?.prompts || null
      const promptItem = promptData?.formats?.[format] || null
      const gallery = selected?.gallery || []
      const currentRender = gallery.find(render => render.id === previewId) || gallery[0] || null

      function resetDraftFrom(character, view) {
        setAiIdea('')
        setArmed('')
        setError('')
        if (view) setState(view)
        if (!character) {
          setDraft(null)
          setDraftBase('')
          setSelectedId('')
          setLivePrompts(null)
          setPreviewId('')
          return
        }
        const next = {
          id: character.id,
          name: character.name,
          brief: character.brief || '',
          fields: cloneJson(character.fields),
        }
        setDraft(next)
        setDraftBase(draftKey(next))
        setSelectedId(character.id)
        setLivePrompts(character.prompts)
        setPreviewId('')
      }

      // 视图刷新后保持当前草稿；角色被外部删除或还没选角色时自动选第一个。
      useEffect(() => {
        if (!state) return
        if (draft && state.characters.some(character => character.id === draft.id)) return
        const first = state.characters[0]
        if (first) resetDraftFrom(first)
        else resetDraftFrom(null)
      }, [state])

      // 草稿参数变化 → 防抖请求服务端生成提示词预览，和保存后的提示词保持一致。
      useEffect(() => {
        if (!draft) return undefined
        if (!dirty) {
          const current = characters.find(character => character.id === draft.id)
          if (current) setLivePrompts(current.prompts)
          setPromptBusy(false)
          return undefined
        }
        setPromptBusy(true)
        let cancelled = false
        const timer = window.setTimeout(async () => {
          try {
            const result = await api('/prompt/preview', { name: draft.name, fields: draft.fields })
            if (!cancelled) setLivePrompts(result.prompts)
          } catch {
            // 预览失败保留上一次结果，不打断编辑
          } finally {
            if (!cancelled) setPromptBusy(false)
          }
        }, 220)
        return () => {
          cancelled = true
          window.clearTimeout(timer)
        }
      }, [draft, dirty, characters])

      const filtered = useMemo(() => {
        const text = query.trim().toLowerCase()
        if (!text) return characters
        return characters.filter(character => character.name.toLowerCase().includes(text)
          || (character.brief || '').toLowerCase().includes(text))
      }, [characters, query])

      function arm(key) {
        window.clearTimeout(armedTimer.current)
        if (armed === key) {
          setArmed('')
          return true
        }
        setArmed(key)
        armedTimer.current = window.setTimeout(() => setArmed(''), 4000)
        return false
      }

      function chooseCharacter(id) {
        if (id === selectedId) return
        if (dirty && !window.confirm('当前角色的修改还没保存，确定切换吗？')) return
        const character = state.characters.find(item => item.id === id)
        if (character) resetDraftFrom(character)
      }

      function patchField(key, value) {
        setDraft(current => (current ? { ...current, fields: { ...current.fields, [key]: value } } : current))
      }

      async function saveDraft() {
        const result = await api('/character/update', {
          id: draft.id,
          name: draft.name,
          brief: draft.brief,
          fields: draft.fields,
        })
        setState(result.view)
        setLivePrompts(result.character.prompts)
        const next = {
          id: result.character.id,
          name: result.character.name,
          brief: result.character.brief || '',
          fields: cloneJson(result.character.fields),
        }
        setDraft(next)
        setDraftBase(draftKey(next))
        return result.character
      }

      async function handleSave() {
        if (!draft || !dirty || pendingRef.current) return
        pendingRef.current = 'save'
        setPending('save')
        try {
          await saveDraft()
          setError('')
          flash('已保存')
        } catch (saveError) {
          setError(saveError.message)
          flash(saveError.message, 'error')
        } finally {
          pendingRef.current = ''
          setPending('')
        }
      }

      async function handleGenerate() {
        if (!draft || pendingRef.current) return
        pendingRef.current = 'render'
        setPending('render')
        try {
          // 生成前先把未保存的参数落盘，保证图片和提示词对应当前设定。
          if (dirty) await saveDraft()
          const result = await api('/render', { id: draft.id })
          if (result.pending) {
            resetDraftFrom(result.character, result.view)
            flash('已写入外部出图任务，等待外部 AI 交图（任务 ' + result.task.taskId + '）')
            return
          }
          resetDraftFrom(result.character, result.view)
          setPreviewId(result.render.id)
          flash('图片已生成：' + result.render.provider + (result.render.model ? ' · ' + result.render.model : ''))
        } catch (renderError) {
          setError(renderError.message)
          flash(renderError.message, 'error')
        } finally {
          pendingRef.current = ''
          setPending('')
        }
      }

      async function handleAi() {
        if (!draft || aiBusy) return
        const idea = aiIdea.trim() || draft.brief.trim()
        if (!idea) {
          flash('先写一句描述或修改要求，再让 AI 补全', 'warn')
          return
        }
        setAiBusy(true)
        setError('')
        const controller = new AbortController()
        aiAbort.current = controller
        try {
          const result = await api('/ai/suggest', {
            idea,
            name: draft.name,
            brief: draft.brief,
            fields: draft.fields,
          }, controller.signal)
          const suggestion = result.suggestion
          setDraft(current => (current ? {
            ...current,
            name: suggestion.name || current.name,
            brief: suggestion.brief || current.brief,
            fields: cloneJson(suggestion.fields),
          } : current))
          setAiIdea('')
          const ignored = suggestion.ignored && suggestion.ignored.length ? `，忽略 ${suggestion.ignored.length} 个无效值` : ''
          flash('AI 建议已应用到草稿' + ignored + '，记得保存')
        } catch (aiError) {
          if (aiError.name !== 'AbortError' && !controller.signal.aborted) {
            setError(aiError.message)
            flash(aiError.message, 'error')
          }
        } finally {
          setAiBusy(false)
          aiAbort.current = null
        }
      }

      async function handleDuplicate() {
        if (!selected || pendingRef.current) return
        pendingRef.current = 'duplicate'
        setPending('duplicate')
        try {
          const result = await api('/character/duplicate', { id: selected.id })
          resetDraftFrom(result.character, result.view)
          flash('已复制为新角色')
        } catch (actionError) {
          setError(actionError.message)
          flash(actionError.message, 'error')
        } finally {
          pendingRef.current = ''
          setPending('')
        }
      }

      async function handleDeleteCharacter() {
        if (!selected || pendingRef.current) return
        pendingRef.current = 'remove'
        setPending('remove')
        try {
          const result = await api('/character/remove', { id: selected.id })
          const first = result.view.characters[0] || null
          resetDraftFrom(first, result.view)
          flash('已删除角色')
        } catch (actionError) {
          setError(actionError.message)
          flash(actionError.message, 'error')
        } finally {
          pendingRef.current = ''
          setPending('')
        }
      }

      async function handleDeleteRender() {
        if (!selected || !currentRender || pendingRef.current) return
        const renderId = currentRender.id
        pendingRef.current = 'removeRender'
        setPending('removeRender')
        try {
          const result = await api('/render/remove', { id: selected.id, renderId })
          const refreshed = result.view.characters.find(character => character.id === selected.id) || null
          resetDraftFrom(refreshed, result.view)
          if (refreshed && refreshed.gallery.some(render => render.id === renderId)) setPreviewId(renderId)
          flash('已删除这张生成记录')
        } catch (actionError) {
          setError(actionError.message)
          flash(actionError.message, 'error')
        } finally {
          pendingRef.current = ''
          setPending('')
        }
      }

      async function handleExport() {
        if (!selected || pendingRef.current) return
        pendingRef.current = 'export'
        setPending('export')
        try {
          const result = await api('/export', { id: selected.id })
          downloadText(result.fileName, result.markdown)
          flash('已导出设定手稿：' + result.fileName)
        } catch (exportError) {
          setError(exportError.message)
          flash(exportError.message, 'error')
        } finally {
          pendingRef.current = ''
          setPending('')
        }
      }

      async function handleCopy(text, label) {
        const ok = await copyText(text)
        flash(ok ? label + '已复制' : '复制失败，请手动选择文本复制', ok ? 'ok' : 'warn')
      }

      async function handleGitSync() {
        if (gitBusy) return
        setGitBusy(true)
        try {
          const result = await api('/git/sync', {})
          if (result.view) setState(result.view)
          else await load()
          if (result.committed) {
            flash(result.pushed
              ? `已同步并推送：${result.commit}（${result.counts.files} 个文件）`
              : `已提交到本地仓库：${result.commit}（未推送）`)
          } else if (result.pushed) {
            flash('远端已是最新')
          } else {
            flash('没有需要同步的改动')
          }
          setError('')
        } catch (syncError) {
          setError(syncError.message)
          flash(syncError.message, 'error')
          await load()
        } finally {
          setGitBusy(false)
        }
      }

      function handleCreated(view, character) {
        setNewOpen(false)
        resetDraftFrom(character, view)
        flash('已创建角色「' + character.name + '」')
      }

      if (!state) {
        return h('div', { className: 'ac-root' },
          h('div', { className: 'ac-loading' },
            error
              ? h('div', { className: 'ac-alert' }, h(Icon, { name: 'alert' }), h('span', null, error))
              : '正在加载角色工坊…'))
      }

      const currentProvider = state.settings?.provider || 'placeholder'
      const providerName = providerLabel(state.settings, currentProvider)
      const git = state.git || null

      function buildHead() {
        return h('div', { className: 'ac-head' },
          h('div', { className: 'ac-head-main' },
            h('h1', null, '二次元角色工坊'),
            h('p', { className: 'ac-sub' }, '用参数捏出角色，实时组合准确提示词，再交给 AI 生成图片 · 数据保存在本机')),
          h('div', { className: 'ac-head-actions' },
            git && git.enabled
              ? h('button', {
                type: 'button',
                className: cx(
                  'ac-git-chip',
                  (gitBusy || git.syncing) && 'busy',
                  git.lastSync?.lastOk === false && 'bad',
                  git.dirty && git.lastSync?.lastOk !== false && 'dirty',
                ),
                title: gitChipTitle(git),
                disabled: Boolean(gitBusy || git.syncing),
                onClick: handleGitSync,
              }, h(Icon, { name: 'git', size: 14 }), h('span', null, gitChipText(git, gitBusy)),
              git.dirty ? h('span', { className: 'ac-git-dot' }) : null)
              : null,
            h('button', { type: 'button', className: 'ac-btn', onClick: () => load(), title: '重新读取角色数据（外部 CLI 修改后点这里）' },
              h(Icon, { name: 'refresh' }), '刷新'),
            h('button', { type: 'button', className: 'ac-btn', onClick: () => setSettingsOpen(true) },
              h(Icon, { name: 'settings' }), '图像设置')))
      }

      function buildSide() {
        return h('aside', { className: 'ac-side' },
          h('div', { className: 'ac-search' },
            h(Icon, { name: 'search', size: 14 }),
            h('input', {
              className: 'ac-search-input',
              value: query,
              placeholder: '搜索角色',
              onChange: event => setQuery(event.target.value),
            })),
          h('button', { type: 'button', className: 'ac-btn ac-btn-primary ac-new-btn', onClick: () => setNewOpen(true) },
            h(Icon, { name: 'plus' }), '新建角色'),
          filtered.length === 0
            ? h('div', { className: 'ac-side-empty' },
              h('div', null, characters.length === 0 ? '还没有角色' : '没有匹配的角色'),
              characters.length === 0
                ? h('div', { className: 'ac-side-empty-sub' }, '点上面「新建角色」，选个预设或让 AI 按一句话生成设定')
                : null)
            : h('div', { className: 'ac-list' },
              filtered.map(character => {
                const on = character.id === selectedId
                const latest = character.latestRender
                const waiting = pendingTasks.some(task => task.characterId === character.id)
                return h('button', {
                  key: character.id,
                  type: 'button',
                  className: cx('ac-card', on && 'on'),
                  onClick: () => chooseCharacter(character.id),
                },
                h('div', { className: 'ac-thumb' },
                  latest
                    ? h('img', { src: imageSrc(latest), alt: '', loading: 'lazy' })
                    : h(Icon, { name: 'user', size: 18 })),
                h('div', { className: 'ac-card-body' },
                  h('div', { className: 'ac-card-name' }, character.name),
                  h('div', { className: 'ac-card-brief' }, character.brief || '（未填写设定）'),
                  h('div', { className: 'ac-card-meta' },
                    h('span', null, character.gallery.length ? character.gallery.length + ' 张图' : '未生成'),
                    waiting ? h('span', { className: 'ac-wait' }, '等待外部出图') : null,
                    h('span', null, shortTime(character.updatedAt)))))
              })),
          h('div', { className: 'ac-side-foot' },
            h('span', null, 'CLI：node cli.js list --json · 工具：animechar')))
      }

      function buildEditorHead() {
        return h('div', { className: 'ac-editor-head' },
          h('div', { className: 'ac-title-row' },
            h('input', {
              className: 'ac-name-input',
              value: draft.name,
              maxLength: 60,
              placeholder: '角色名',
              onChange: event => setDraft({ ...draft, name: event.target.value }),
            }),
            dirty ? h('span', { className: 'ac-dirty' }, '未保存') : null,
            h('div', { className: 'ac-title-actions' },
              h('button', {
                type: 'button',
                className: 'ac-btn',
                disabled: Boolean(pending) || !dirty,
                onClick: handleSave,
              }, h(Icon, { name: pending === 'save' ? 'refresh' : 'save' }), pending === 'save' ? '保存中…' : '保存'),
              h('button', {
                type: 'button',
                className: 'ac-btn',
                disabled: Boolean(pending),
                title: '复制一份当前角色继续改',
                onClick: handleDuplicate,
              }, h(Icon, { name: 'copy' }), pending === 'duplicate' ? '复制中…' : '复制'),
              h('button', {
                type: 'button',
                className: cx('ac-btn', 'ac-btn-danger', armed === 'char' && 'armed'),
                disabled: Boolean(pending),
                onClick: async () => {
                  if (!arm('char')) return
                  await handleDeleteCharacter()
                },
              }, h(Icon, { name: 'trash' }), pending === 'remove' ? '删除中…' : (armed === 'char' ? '确认删除？' : '删除')))),
          h('textarea', {
            className: 'ac-brief-input',
            rows: 1,
            maxLength: 600,
            value: draft.brief,
            placeholder: '一句话设定（中文），AI 补全与手稿导出会用到',
            onChange: event => setDraft({ ...draft, brief: event.target.value }),
          }),
          h('div', { className: 'ac-ai-bar' },
            h('textarea', {
              className: 'ac-ai-input',
              rows: 1,
              maxLength: 2000,
              value: aiIdea,
              placeholder: '一句话让 AI 修改或补全，例如：服装换成国风汉服，加狐耳和折扇，动作改成回眸',
              onChange: event => setAiIdea(event.target.value),
            }),
            aiBusy
              ? h('button', { type: 'button', className: 'ac-btn', onClick: () => aiAbort.current && aiAbort.current.abort() }, '取消')
              : h('button', {
                type: 'button',
                className: 'ac-btn ac-btn-ai',
                disabled: !aiIdea.trim() && !draft.brief.trim(),
                onClick: handleAi,
              }, h(Icon, { name: 'sparkles' }), 'AI 补全设定')))
      }

      function buildParams() {
        const currentGroup = fieldGroups.find(item => item.id === group)
        return h('div', { className: 'ac-params' },
          h('div', { className: 'ac-gtabs', role: 'tablist' },
            activeGroups.map(item => h('button', {
              key: item.id,
              type: 'button',
              role: 'tab',
              'aria-selected': group === item.id,
              className: cx('ac-gtab', group === item.id && 'on'),
              onClick: () => setGroup(item.id),
            }, item.label))),
          currentGroup && currentGroup.hint ? h('div', { className: 'ac-group-hint' }, currentGroup.hint) : null,
          h('div', { className: 'ac-field-grid' },
            groupFields.map(field => h(FieldControl, {
              key: field.key,
              field,
              value: draft.fields[field.key],
              onChange: value => patchField(field.key, value),
            }))),
          h('div', { className: 'ac-params-foot' },
            h('span', null, '参数改动会实时合成提示词；保存后写入本机数据文件。')))
      }

      function buildEditor() {
        return h('div', { className: 'ac-editor' },
          buildEditorHead(),
          h('div', { className: 'ac-editor-body' },
            buildParams(),
            h('div', { className: 'ac-result' },
              h(PreviewCard, {
                draftName: draft.name,
                providerName,
                gallery,
                currentRender,
                armed: armed === 'render',
                pending,
                onGenerate: handleGenerate,
                onExport: handleExport,
                onPick: setPreviewId,
                onZoom: () => currentRender && setLightbox(currentRender),
                onDelete: async () => {
                  if (!arm('render')) return
                  await handleDeleteRender()
                },
              }),
              h(PromptCard, {
                formats: state.formats || [],
                format,
                onFormat: setFormat,
                promptData,
                promptItem,
                promptBusy,
                onCopy: handleCopy,
              }))))
      }

      const lightboxNode = lightbox
        ? h('div', { className: 'ac-overlay ac-lightbox', onClick: () => setLightbox(null) },
          h('div', { className: 'ac-lightbox-card', onClick: event => event.stopPropagation() },
            h('img', { src: imageSrc(lightbox), alt: (draft && draft.name) || '角色图片' }),
            h('div', { className: 'ac-lightbox-meta' },
              h('span', null, lightbox.provider + (lightbox.model ? ' · ' + lightbox.model : '')),
              h('span', null, lightbox.width + '×' + lightbox.height),
              h('span', null, shortTime(lightbox.createdAt)),
              h('button', { type: 'button', className: 'ac-btn ac-lightbox-close', onClick: () => setLightbox(null) }, '关闭'))))
        : null

      return h('div', { className: 'ac-root' },
        buildHead(),
        error
          ? h('div', { className: 'ac-banner' },
            h(Icon, { name: 'alert' }),
            h('span', null, error),
            h('button', { type: 'button', className: 'ac-icon-btn tiny', title: '关闭提示', onClick: () => setError('') }, h(Icon, { name: 'close', size: 13 })))
          : null,
        h('div', { className: 'ac-body' },
          buildSide(),
          h('section', { className: 'ac-main' },
            draft
              ? buildEditor()
              : h('div', { className: 'ac-empty-main' },
                h(Icon, { name: 'sparkles', size: 30 }),
                h('b', null, '还没有选中角色'),
                h('span', null, '点左侧「新建角色」开始；也可以用命令行 node cli.js create --preset genkiIdol 创建后在界面刷新')))),
        toast ? h('div', { className: 'ac-toast ' + toast.tone }, toast.text) : null,
        newOpen
          ? h(NewCharacterDialog, {
            schema,
            presets: state.presets || [],
            onClose: () => setNewOpen(false),
            onCreated: handleCreated,
            flash,
          })
          : null,
        settingsOpen
          ? h(SettingsDialog, {
            settings: state.settings,
            git: state.git,
            onClose: () => setSettingsOpen(false),
            onSaved: (view, options) => {
              setState(view)
              if (!options || options.close !== false) setSettingsOpen(false)
            },
            flash,
          })
          : null,
        lightboxNode)
    }

    const css = `
      .ac-root, .ac-root * { box-sizing: border-box; }
      .ac-root {
        --ac-ink: var(--dsw-alias-label-primary, #1f2329);
        --ac-faint: var(--dsw-alias-label-secondary, #646a73);
        --ac-surface: var(--dsw-alias-bg-base, #fff);
        --ac-raised: var(--dsw-alias-bg-layer-1, #fff);
        --ac-sunken: var(--dsw-alias-bg-layer-2, #f6f7f9);
        --ac-line: var(--dsw-alias-border-l1, rgba(31,35,41,.12));
        --ac-line-strong: var(--dsw-alias-border-l2, rgba(31,35,41,.22));
        --ac-accent: var(--dsw-alias-brand-primary, #7c3aed);
        --ac-accent-soft: color-mix(in srgb, var(--ac-accent) 11%, transparent);
        --ac-ok: var(--dsw-alias-state-success-primary, #15803d);
        --ac-warn: var(--dsw-alias-state-warn-primary, #b45309);
        --ac-danger: var(--dsw-alias-state-error-primary, #b91c1c);
        --ac-pink: var(--dsw-alias-state-brand-secondary, #db2777);
        position: relative;
        display: flex;
        flex-direction: column;
        height: 100%;
        min-height: 0;
        background: var(--ac-surface);
        color: var(--ac-ink);
        font-size: 13px;
        line-height: 1.5;
      }
      :where(.ac-root) button { font: inherit; color: inherit; }
      .ac-side-icon { display: inline-flex; align-items: center; justify-content: center; }
      .ac-loading { flex: 1; display: flex; align-items: center; justify-content: center; padding: 24px; color: var(--ac-faint); }

      .ac-head { display: flex; align-items: flex-start; gap: 16px; padding: 16px 22px 12px; }
      .ac-head-main { min-width: 0; }
      .ac-head h1 { margin: 0; font-size: 18px; font-weight: 650; letter-spacing: .2px; }
      .ac-sub { margin: 4px 0 0; color: var(--ac-faint); font-size: 12px; }
      .ac-head-actions { margin-left: auto; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
      .ac-git-chip { display: inline-flex; align-items: center; gap: 5px; height: 30px; padding: 0 9px; border: 1px solid var(--ac-line); border-radius: 8px; background: var(--ac-raised); color: var(--ac-faint); font-size: 11.5px; cursor: pointer; white-space: nowrap; }
      .ac-git-chip:hover:not(:disabled) { border-color: var(--ac-line-strong); color: var(--ac-ink); }
      .ac-git-chip:disabled { cursor: progress; opacity: .85; }
      .ac-git-chip.busy { color: var(--ac-accent); border-color: var(--ac-accent); }
      .ac-git-chip.dirty { color: var(--ac-warn); border-color: color-mix(in srgb, var(--ac-warn) 45%, transparent); }
      .ac-git-chip.bad { color: var(--ac-danger); border-color: color-mix(in srgb, var(--ac-danger) 45%, transparent); }
      .ac-git-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .85; }
      .ac-banner { display: flex; align-items: center; gap: 8px; margin: 0 18px 8px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--ac-danger) 35%, transparent); background: color-mix(in srgb, var(--ac-danger) 7%, transparent); color: var(--ac-danger); border-radius: 9px; font-size: 12px; }
      .ac-banner span { flex: 1; min-width: 0; word-break: break-word; }
      .ac-alert { display: flex; align-items: flex-start; gap: 7px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--ac-danger) 35%, transparent); background: color-mix(in srgb, var(--ac-danger) 7%, transparent); color: var(--ac-danger); border-radius: 9px; font-size: 12px; }
      .ac-alert svg { flex: 0 0 auto; margin-top: 2px; }
      .ac-alert span { word-break: break-word; }

      .ac-body { flex: 1; min-height: 0; display: grid; grid-template-columns: 256px minmax(0, 1fr); border-top: 1px solid var(--ac-line); overflow: hidden; }
      .ac-side { display: flex; flex-direction: column; gap: 9px; padding: 12px; min-height: 0; border-right: 1px solid var(--ac-line); background: color-mix(in srgb, var(--ac-sunken) 55%, var(--ac-surface)); }
      .ac-search { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 9px; border: 1px solid var(--ac-line); border-radius: 8px; background: var(--ac-raised); color: var(--ac-faint); }
      .ac-search:focus-within { border-color: var(--ac-accent); }
      .ac-search-input { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--ac-ink); font: inherit; font-size: 12px; }
      .ac-new-btn { width: 100%; justify-content: center; }
      .ac-list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 7px; padding-right: 2px; }
      .ac-card { display: flex; gap: 9px; align-items: center; text-align: left; padding: 8px; border: 1px solid var(--ac-line); border-radius: 10px; background: var(--ac-raised); cursor: pointer; transition: border-color .15s ease, background .15s ease; min-width: 0; }
      .ac-card:hover { border-color: var(--ac-line-strong); }
      .ac-card.on { border-color: var(--ac-accent); background: var(--ac-accent-soft); }
      .ac-thumb { width: 42px; height: 54px; flex: 0 0 auto; border-radius: 8px; overflow: hidden; background: linear-gradient(160deg, color-mix(in srgb, var(--ac-pink) 22%, var(--ac-sunken)), color-mix(in srgb, var(--ac-accent) 24%, var(--ac-sunken))); display: flex; align-items: center; justify-content: center; color: rgba(255,255,255,.9); }
      .ac-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .ac-card-body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
      .ac-card-name { font-weight: 600; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ac-card-brief { font-size: 11px; color: var(--ac-faint); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ac-card-meta { display: flex; gap: 8px; font-size: 10.5px; color: var(--ac-faint); }
      .ac-wait { color: var(--ac-accent); font-weight: 600; }
      .ac-side-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; text-align: center; color: var(--ac-faint); font-size: 12px; padding: 18px 8px; }
      .ac-side-empty-sub { font-size: 11px; line-height: 1.6; opacity: .85; }
      .ac-side-foot { font-size: 10.5px; color: var(--ac-faint); border-top: 1px dashed var(--ac-line); padding-top: 8px; line-height: 1.5; word-break: break-all; }

      .ac-main { min-width: 0; min-height: 0; display: flex; overflow: hidden; }
      .ac-editor { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden; }
      .ac-editor-head { display: flex; flex-direction: column; gap: 7px; padding: 11px 16px 10px; border-bottom: 1px solid var(--ac-line); }
      .ac-title-row { display: flex; align-items: center; gap: 8px; min-width: 0; }
      .ac-name-input { flex: 1; min-width: 0; font-size: 16px; font-weight: 650; color: var(--ac-ink); background: transparent; border: 1px solid transparent; border-radius: 8px; padding: 3px 7px; outline: none; }
      .ac-name-input:hover { border-color: var(--ac-line); }
      .ac-name-input:focus { border-color: var(--ac-accent); background: var(--ac-raised); }
      .ac-dirty { font-size: 11px; padding: 1px 7px; border-radius: 999px; color: var(--ac-warn); background: color-mix(in srgb, var(--ac-warn) 12%, transparent); border: 1px solid color-mix(in srgb, var(--ac-warn) 30%, transparent); white-space: nowrap; }
      .ac-title-actions { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; justify-content: flex-end; }
      .ac-brief-input, .ac-ai-input, .ac-textarea, .ac-input { font: inherit; font-size: 12px; color: var(--ac-ink); background: var(--ac-raised); border: 1px solid var(--ac-line); border-radius: 8px; padding: 6px 9px; outline: none; width: 100%; }
      .ac-brief-input { resize: vertical; min-height: 32px; }
      .ac-brief-input:focus, .ac-ai-input:focus, .ac-textarea:focus, .ac-input:focus { border-color: var(--ac-accent); }
      .ac-ai-bar { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 7px; align-items: stretch; }
      .ac-ai-input { resize: vertical; min-height: 34px; background: color-mix(in srgb, var(--ac-accent) 4%, var(--ac-raised)); }
      .ac-ai-row { display: flex; align-items: center; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
      .ac-ai-note { flex: 1; min-width: 140px; font-size: 11px; color: var(--ac-faint); }
      .ac-ai-box { display: flex; flex-direction: column; gap: 6px; }

      .ac-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 30px; padding: 0 11px; border: 1px solid var(--ac-line); border-radius: 8px; background: var(--ac-raised); color: var(--ac-ink); font-size: 12px; font-weight: 550; cursor: pointer; white-space: nowrap; transition: border-color .15s ease, background .15s ease; }
      .ac-btn:hover:not(:disabled) { border-color: var(--ac-line-strong); background: var(--ac-sunken); }
      .ac-btn:disabled { opacity: .5; cursor: not-allowed; }
      .ac-btn-primary { background: var(--ac-accent); border-color: var(--ac-accent); color: #fff; }
      .ac-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--ac-accent) 86%, #000); border-color: color-mix(in srgb, var(--ac-accent) 86%, #000); }
      .ac-btn-ai { border-color: color-mix(in srgb, var(--ac-accent) 40%, transparent); color: var(--ac-accent); background: var(--ac-accent-soft); }
      .ac-btn-ai:hover:not(:disabled) { background: color-mix(in srgb, var(--ac-accent) 18%, transparent); }
      .ac-btn-danger:hover:not(:disabled) { border-color: color-mix(in srgb, var(--ac-danger) 45%, transparent); color: var(--ac-danger); background: color-mix(in srgb, var(--ac-danger) 7%, transparent); }
      .ac-btn-danger.armed { background: var(--ac-danger); border-color: var(--ac-danger); color: #fff; }
      .ac-grow { flex: 1; }
      .ac-icon-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--ac-faint); cursor: pointer; }
      .ac-icon-btn:hover:not(:disabled) { background: var(--ac-sunken); color: var(--ac-ink); }
      .ac-icon-btn.tiny { width: 22px; height: 22px; }

      .ac-editor-body { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1fr) 372px; overflow: hidden; }
      .ac-params { min-width: 0; overflow-y: auto; padding: 10px 16px 24px; }
      .ac-gtabs { display: flex; gap: 2px; flex-wrap: wrap; border-bottom: 1px solid var(--ac-line); margin-bottom: 10px; }
      .ac-gtab { position: relative; border: 0; background: transparent; cursor: pointer; padding: 7px 11px 8px; font-size: 13px; font-weight: 550; color: var(--ac-faint); }
      .ac-gtab::after { content: ''; position: absolute; left: 9px; right: 9px; bottom: -1px; height: 2px; border-radius: 2px; background: transparent; }
      .ac-gtab.on { color: var(--ac-ink); }
      .ac-gtab.on::after { background: var(--ac-accent); }
      .ac-group-hint { font-size: 11.5px; color: var(--ac-faint); margin: 0 0 10px; }
      .ac-field-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(186px, 1fr)); gap: 10px 12px; }
      .ac-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
      .ac-field-wide { grid-column: 1 / -1; }
      .ac-field-label { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; font-size: 12px; font-weight: 550; color: var(--ac-faint); }
      .ac-field-hint { font-size: 10.5px; font-weight: 400; opacity: .8; }
      .ac-field-note { font-size: 10.5px; color: var(--ac-faint); opacity: .85; line-height: 1.45; }
      .ac-select { width: 100%; height: 32px; border: 1px solid var(--ac-line); border-radius: 8px; padding: 0 8px; background: var(--ac-raised); color: var(--ac-ink); font: inherit; font-size: 12px; outline: none; }
      .ac-select:focus { border-color: var(--ac-accent); }
      .ac-chips { display: flex; flex-wrap: wrap; gap: 5px; }
      .ac-chip { border: 1px solid var(--ac-line); background: var(--ac-sunken); color: var(--ac-faint); border-radius: 999px; padding: 3px 10px; font-size: 11.5px; cursor: pointer; line-height: 1.45; transition: border-color .12s ease, background .12s ease, color .12s ease; }
      .ac-chip:hover { border-color: var(--ac-line-strong); color: var(--ac-ink); }
      .ac-chip.on { border-color: var(--ac-accent); background: var(--ac-accent-soft); color: var(--ac-accent); font-weight: 600; }
      .ac-textarea { resize: vertical; }
      .ac-params-foot { margin-top: 14px; padding-top: 9px; border-top: 1px dashed var(--ac-line); font-size: 11px; color: var(--ac-faint); }

      .ac-result { min-width: 0; overflow-y: auto; padding: 10px 12px 24px; border-left: 1px solid var(--ac-line); display: flex; flex-direction: column; gap: 10px; background: color-mix(in srgb, var(--ac-sunken) 40%, var(--ac-surface)); }
      .ac-preview-card { border: 1px solid var(--ac-line); border-radius: 12px; overflow: hidden; background: var(--ac-raised); flex: 0 0 auto; }
      .ac-preview-stage { position: relative; height: 288px; background: linear-gradient(160deg, color-mix(in srgb, var(--ac-pink) 12%, var(--ac-sunken)), color-mix(in srgb, var(--ac-accent) 14%, var(--ac-sunken))); display: flex; align-items: center; justify-content: center; overflow: hidden; }
      .ac-preview-stage img { width: 100%; height: 100%; object-fit: contain; display: block; cursor: zoom-in; }
      .ac-preview-empty { display: flex; flex-direction: column; align-items: center; gap: 5px; text-align: center; padding: 16px; color: var(--ac-faint); font-size: 12px; }
      .ac-preview-empty b { font-size: 13px; color: var(--ac-ink); font-weight: 600; }
      .ac-preview-empty span { font-size: 11px; max-width: 250px; line-height: 1.55; }
      .ac-zoom, .ac-render-del { position: absolute; top: 7px; display: inline-flex; align-items: center; justify-content: center; width: 27px; height: 27px; border-radius: 7px; border: 1px solid rgba(255,255,255,.28); background: rgba(15,23,42,.46); color: #fff; cursor: pointer; backdrop-filter: blur(3px); }
      .ac-zoom { right: 7px; }
      .ac-render-del { left: 7px; }
      .ac-render-del:hover, .ac-render-del.armed { background: var(--ac-danger); border-color: var(--ac-danger); }
      .ac-preview-meta { display: flex; flex-wrap: wrap; gap: 5px 9px; align-items: center; padding: 7px 10px 0; font-size: 11px; color: var(--ac-faint); }
      .ac-badge { font-size: 10.5px; padding: 1px 6px; border-radius: 999px; background: var(--ac-accent-soft); color: var(--ac-accent); font-weight: 550; }
      .ac-preview-actions { display: flex; gap: 7px; padding: 8px 10px 10px; }
      .ac-gallery { display: flex; gap: 6px; padding: 0 10px 10px; overflow-x: auto; }
      .ac-thumb-btn { flex: 0 0 auto; width: 44px; height: 58px; padding: 0; border: 1px solid var(--ac-line); border-radius: 7px; overflow: hidden; background: var(--ac-sunken); cursor: pointer; }
      .ac-thumb-btn.on { border-color: var(--ac-accent); box-shadow: 0 0 0 1px var(--ac-accent); }
      .ac-thumb-btn img { width: 100%; height: 100%; object-fit: cover; display: block; }

      .ac-prompt-card { border: 1px solid var(--ac-line); border-radius: 12px; background: var(--ac-raised); padding: 10px 11px; display: flex; flex-direction: column; gap: 8px; flex: 0 0 auto; }
      .ac-prompt-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }
      .ac-prompt-head b { font-size: 13px; font-weight: 650; }
      .ac-prompt-busy { font-size: 10.5px; color: var(--ac-accent); }
      .ac-ftabs { margin-left: auto; display: flex; gap: 3px; flex-wrap: wrap; }
      .ac-ftab { border: 1px solid transparent; background: transparent; color: var(--ac-faint); border-radius: 6px; padding: 3px 7px; font-size: 11px; cursor: pointer; }
      .ac-ftab:hover { color: var(--ac-ink); background: var(--ac-sunken); }
      .ac-ftab.on { color: var(--ac-accent); background: var(--ac-accent-soft); border-color: color-mix(in srgb, var(--ac-accent) 30%, transparent); font-weight: 600; }
      .ac-prompt-body { display: flex; flex-direction: column; gap: 8px; }
      .ac-prompt-block { display: flex; flex-direction: column; gap: 4px; }
      .ac-prompt-label { display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: var(--ac-faint); font-weight: 550; }
      .ac-copy-btn { display: inline-flex; align-items: center; gap: 3px; border: 1px solid var(--ac-line); background: var(--ac-raised); color: var(--ac-faint); border-radius: 6px; padding: 1px 6px; font-size: 10.5px; cursor: pointer; }
      .ac-copy-btn:hover { color: var(--ac-accent); border-color: color-mix(in srgb, var(--ac-accent) 40%, transparent); }
      .ac-pre { margin: 0; padding: 7px 8px; background: var(--ac-sunken); border: 1px solid var(--ac-line); border-radius: 8px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; overflow-y: auto; user-select: text; color: var(--ac-ink); }
      .ac-pre-positive { max-height: 150px; }
      .ac-pre-negative { max-height: 84px; color: var(--ac-faint); }
      .ac-param-row { display: flex; flex-wrap: wrap; gap: 4px; }
      .ac-pchip { font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; padding: 2px 6px; border-radius: 6px; background: var(--ac-sunken); border: 1px solid var(--ac-line); color: var(--ac-faint); }
      .ac-chip-wrap { display: flex; flex-wrap: wrap; gap: 4px; max-height: 76px; overflow-y: auto; }
      .ac-tag { font-size: 10.5px; padding: 2px 7px; border-radius: 999px; background: color-mix(in srgb, var(--ac-pink) 9%, transparent); color: color-mix(in srgb, var(--ac-pink) 82%, var(--ac-ink)); border: 1px solid color-mix(in srgb, var(--ac-pink) 20%, transparent); }
      .ac-prompt-note { font-size: 10.5px; color: var(--ac-faint); line-height: 1.55; }
      .ac-prompt-empty { font-size: 12px; color: var(--ac-faint); padding: 6px 0; }

      .ac-empty-main { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; color: var(--ac-faint); font-size: 12px; padding: 24px; text-align: center; }
      .ac-empty-main b { font-size: 14px; color: var(--ac-ink); }

      .ac-overlay { position: fixed; inset: 0; z-index: 80; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(15,23,42,.46); }
      .ac-modal { width: min(660px, 96vw); max-height: 88vh; display: flex; flex-direction: column; overflow: hidden; background: var(--ac-surface); color: var(--ac-ink); border: 1px solid var(--ac-line); border-radius: 14px; box-shadow: 0 24px 64px rgba(0,0,0,.28); font-size: 13px; }
      .ac-modal-wide { width: min(780px, 96vw); }
      .ac-modal-head { display: flex; align-items: center; padding: 13px 16px; border-bottom: 1px solid var(--ac-line); }
      .ac-modal-head h2 { margin: 0; font-size: 15px; font-weight: 650; }
      .ac-modal-head .ac-icon-btn { margin-left: auto; }
      .ac-modal-body { flex: 1; overflow-y: auto; padding: 13px 16px; display: flex; flex-direction: column; gap: 10px; }
      .ac-modal-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; padding: 11px 16px; border-top: 1px solid var(--ac-line); flex-wrap: wrap; }
      .ac-foot-note { flex: 1; min-width: 150px; font-size: 11px; color: var(--ac-faint); }
      .ac-section-title { font-size: 12px; font-weight: 600; color: var(--ac-faint); margin-top: 2px; }

      .ac-preset-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
      .ac-preset { text-align: left; border: 1px solid var(--ac-line); border-radius: 10px; background: var(--ac-raised); padding: 9px 10px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .ac-preset:hover { border-color: var(--ac-line-strong); }
      .ac-preset.on { border-color: var(--ac-accent); background: var(--ac-accent-soft); box-shadow: 0 0 0 1px var(--ac-accent); }
      .ac-preset-name { font-weight: 600; font-size: 12.5px; }
      .ac-preset-tag { font-size: 10.5px; color: var(--ac-accent); font-weight: 550; }
      .ac-preset-brief { font-size: 11px; color: var(--ac-faint); line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .ac-preset-blank { border-style: dashed; }

      .ac-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px 10px; }
      .ac-form-row { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--ac-faint); font-weight: 550; min-width: 0; }
      .ac-form-wide { grid-column: 1 / -1; }
      .ac-form-note { font-size: 11px; color: var(--ac-faint); line-height: 1.55; }
      .ac-check-row { grid-column: 1 / -1; display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ac-faint); }
      .ac-provider-list { display: flex; flex-direction: column; gap: 6px; }
      .ac-provider { display: flex; align-items: flex-start; gap: 8px; text-align: left; padding: 8px 10px; border: 1px solid var(--ac-line); border-radius: 9px; background: var(--ac-raised); cursor: pointer; }
      .ac-provider:hover { border-color: var(--ac-line-strong); }
      .ac-provider.on { border-color: var(--ac-accent); background: var(--ac-accent-soft); }
      .ac-provider-dot { width: 13px; height: 13px; margin-top: 3px; flex: 0 0 auto; border-radius: 50%; border: 1.5px solid var(--ac-line-strong); background: transparent; }
      .ac-provider.on .ac-provider-dot { border-color: var(--ac-accent); background: var(--ac-accent); box-shadow: inset 0 0 0 2px var(--ac-surface); }
      .ac-provider-name { font-size: 12.5px; font-weight: 600; color: var(--ac-ink); }
      .ac-provider-hint { font-size: 11px; color: var(--ac-faint); line-height: 1.45; }

      .ac-lightbox { background: rgba(8,10,18,.8); }
      .ac-lightbox-card { max-width: min(92vw, 760px); max-height: 92vh; display: flex; flex-direction: column; gap: 8px; }
      .ac-lightbox-card img { max-width: 100%; max-height: 82vh; object-fit: contain; border-radius: 10px; background: #111; box-shadow: 0 20px 60px rgba(0,0,0,.5); }
      .ac-lightbox-meta { display: flex; align-items: center; gap: 10px; color: #e5e7eb; font-size: 12px; flex-wrap: wrap; }
      .ac-lightbox-close { margin-left: auto; }

      .ac-toast { position: fixed; left: 50%; bottom: 28px; transform: translateX(-50%); padding: 7px 14px; border-radius: 999px; font-size: 12px; background: var(--ac-ink, #1f2329); color: var(--ac-surface, #fff); box-shadow: 0 8px 24px rgba(0,0,0,.24); z-index: 90; max-width: 82vw; word-break: break-word; }
      .ac-toast.warn { background: var(--ac-warn, #b45309); color: #fff; }
      .ac-toast.error { background: var(--ac-danger, #b91c1c); color: #fff; }

      @media (max-width: 1180px) {
        .ac-editor-body { grid-template-columns: minmax(0, 1fr) 330px; }
      }
      @media (max-width: 980px) {
        .ac-body { grid-template-columns: 210px minmax(0, 1fr); }
        .ac-editor-body { grid-template-columns: minmax(0, 1fr); overflow-y: auto; }
        .ac-params { overflow: visible; }
        .ac-result { border-left: 0; border-top: 1px solid var(--ac-line); overflow: visible; }
        .ac-preview-stage { height: 250px; }
        .ac-editor { overflow: visible; }
        .ac-main { overflow-y: auto; }
      }
      @media (max-width: 720px) {
        .ac-head { padding: 12px 14px 10px; flex-wrap: wrap; }
        .ac-body { grid-template-columns: minmax(0, 1fr); }
        .ac-side { max-height: 190px; border-right: 0; border-bottom: 1px solid var(--ac-line); }
        .ac-editor-head { padding: 10px 12px; }
        .ac-params { padding: 10px 12px 16px; }
        .ac-result { padding: 10px 12px 20px; }
        .ac-ai-bar { grid-template-columns: minmax(0, 1fr); }
        .ac-form-grid { grid-template-columns: minmax(0, 1fr); }
        .ac-side-foot { display: none; }
      }
    `

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style')
        style.textContent = css
        document.head.appendChild(style)
        ctx.effect(() => () => style.remove())
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'animechar',
          order: 42,
          label: () => '角色工坊',
        }, props => h(SidebarIcon, props)))
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'animechar',
        }, () => h(Panel)))
      },
    }
  },
})
