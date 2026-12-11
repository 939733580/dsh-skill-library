/**
 * dsh-skill-library — Skills panel (browser half).
 *
 * One page in the sidebar workbench (`sidebar.panellist` + `main`), plus an `@`
 * source in the composer menu so a skill can be picked without leaving the
 * conversation. Everything is read and written through the Host routes below
 * `/dsh-skill-library`, so the browser never touches the skills folder or the
 * state file. React is the only package required.
 *
 * The module id MUST equal the package name: the composed module graph indexes
 * bundle factories by that id and a mismatch leaves the row registered but
 * never activated.
 */
window.__ModuleLoader__.load({
  id: 'dsh-skill-library',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useMemo, useRef, useCallback } = React

    const BASE = '/dsh-skill-library'
    const ZH = typeof navigator !== 'undefined' && String(navigator.language || '').toLowerCase().startsWith('zh')

    const TEXT = {
      zh: {
        navTitle: '技能管理',
        title: '技能管理',
        subtitle: '管理本机技能库：分组、搜索、编辑内容、开关调用权限，并从文件、ZIP、Git 或目录导入；删除先进回收站，可恢复。',
        refresh: '刷新',
        refreshing: '刷新中…',
        loading: '加载中…',
        retry: '重试',
        retryHint: '无法读取技能数据。确认插件已启用后重试。',
        network: '网络请求失败',
        badResponse: '响应格式异常',
        tabSkills: '技能',
        tabImport: '导入',
        tabTrash: '回收站',
        tabSettings: '设置',
        search: '搜索技能…',
        allCategories: '全部分组',
        uncategorized: '未分组',
        newSkill: '新建技能',
        emptySkills: '技能目录里还没有技能。可从「导入」页加入，或先新建一个。',
        emptyFiltered: '没有匹配的技能。',
        selectHint: '从左侧选择一个技能查看详情。',
        selectHintSub: '可以编辑内容、开关调用权限、归入分组或移入回收站。',
        modelInvocable: '模型可调用',
        userInvocable: '用户可调用',
        on: '开',
        off: '关',
        calls: '调用',
        lastUsed: '最近使用',
        never: '从未',
        category: '分组',
        tags: '标签',
        tagsHint: '用逗号分隔',
        save: '保存',
        saving: '保存中…',
        saved: '已保存',
        rename: '重命名',
        moveToTrash: '移入回收站',
        confirmTrash: '确认移入回收站？',
        cancel: '取消',
        close: '关闭',
        confirm: '确认',
        files: '文件',
        content: '内容',
        dirty: '未保存',
        reload: '重新载入',
        createTitle: '新建技能',
        renameTitle: '重命名技能',
        name: '名称',
        nameHint: '仅字母、数字、点、下划线和短横线，不能以点开头',
        description: '描述',
        descriptionHint: '一句话说明这个技能做什么，会显示在技能目录里',
        create: '创建',
        newName: '新名称',
        importTitle: '导入技能',
        sourceFiles: '文件',
        sourceZip: 'ZIP',
        sourceGit: 'Git',
        sourcePath: '本机目录',
        pickFiles: '选择文件',
        pickZip: '选择 ZIP',
        picked: '已选择',
        clear: '清空',
        folderPath: '目录路径',
        folderHint: '服务器上包含技能的目录，例如 D:\\skills\\my-skill',
        gitUrl: 'Git 地址',
        gitHint: '支持 https://github.com/owner/repo 或 owner/repo，可用 #分支 结尾',
        preview: '预览',
        previewing: '解析中…',
        commitImport: '导入',
        importing: '导入中…',
        noCandidates: '没有找到技能目录（需要包含 SKILL.md）。',
        candidate: '技能',
        conflict: '冲突',
        resolution: '处理方式',
        resSkip: '跳过',
        resOverwrite: '覆盖',
        resRename: '重命名导入',
        conflictNone: '新技能',
        conflictExists: '同名已存在',
        conflictIdentical: '内容相同',
        importResult: '导入结果',
        importedN: '已导入',
        renamedN: '已改名',
        skippedN: '已跳过',
        trashTitle: '回收站',
        trashEmpty: '回收站是空的。',
        restore: '恢复',
        purge: '彻底删除',
        confirmPurge: '彻底删除后无法恢复，确认？',
        movedAt: '删除时间',
        settingsTitle: '设置',
        skillsDirLabel: '技能目录',
        skillsDirHint: '留空使用默认目录 $DSH_HOME/skills',
        saveSettings: '保存设置',
        resolvedPath: '当前生效目录',
        categoriesTitle: '分组管理',
        addCategory: '新增分组',
        categoryName: '分组名称',
        remove: '删除',
        noCategories: '还没有分组。',
        usageTitle: '使用统计',
        clearUsage: '清空统计',
        totalCalls: '总调用',
        noUsage: '还没有技能调用记录。',
        errorsTitle: '扫描告警',
        fileCount: '文件',
        size: '大小',
        openFile: '打开',
        mentionSection: '技能',
        mentionInsert: '使用技能 {name} ',
        mentionEmpty: '没有匹配的技能',
      },
      en: {
        navTitle: 'Skills',
        title: 'Skills',
        subtitle: 'Manage the local skill library: group, search, edit content, toggle invocation, and import from files, ZIP, Git or a folder. Deleting moves a skill to the trash first.',
        refresh: 'Refresh',
        refreshing: 'Refreshing…',
        loading: 'Loading…',
        retry: 'Retry',
        retryHint: 'Cannot read skills. Make sure the plugin is enabled and retry.',
        network: 'Network request failed',
        badResponse: 'Unexpected response',
        tabSkills: 'Skills',
        tabImport: 'Import',
        tabTrash: 'Trash',
        tabSettings: 'Settings',
        search: 'Search skills…',
        allCategories: 'All groups',
        uncategorized: 'Ungrouped',
        newSkill: 'New skill',
        emptySkills: 'No skills in the library yet. Import some, or create one.',
        emptyFiltered: 'No skills match the filter.',
        selectHint: 'Select a skill to see its details.',
        selectHintSub: 'Edit content, toggle invocation, group it, or move it to the trash.',
        modelInvocable: 'Model invocable',
        userInvocable: 'User invocable',
        on: 'On',
        off: 'Off',
        calls: 'calls',
        lastUsed: 'Last used',
        never: 'Never',
        category: 'Group',
        tags: 'Tags',
        tagsHint: 'Comma separated',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved',
        rename: 'Rename',
        moveToTrash: 'Move to trash',
        confirmTrash: 'Move this skill to the trash?',
        cancel: 'Cancel',
        close: 'Close',
        confirm: 'Confirm',
        files: 'Files',
        content: 'Content',
        dirty: 'Unsaved',
        reload: 'Reload',
        createTitle: 'New skill',
        renameTitle: 'Rename skill',
        name: 'Name',
        nameHint: 'Letters, digits, dot, underscore and dash only; cannot start with a dot',
        description: 'Description',
        descriptionHint: 'One line describing what the skill does; shown in the catalog',
        create: 'Create',
        newName: 'New name',
        importTitle: 'Import skills',
        sourceFiles: 'Files',
        sourceZip: 'ZIP',
        sourceGit: 'Git',
        sourcePath: 'Local folder',
        pickFiles: 'Choose files',
        pickZip: 'Choose ZIP',
        picked: 'Selected',
        clear: 'Clear',
        folderPath: 'Folder path',
        folderHint: 'A folder on the server that contains skills, e.g. D:\\skills\\my-skill',
        gitUrl: 'Git URL',
        gitHint: 'https://github.com/owner/repo or owner/repo, optional #ref',
        preview: 'Preview',
        previewing: 'Reading…',
        commitImport: 'Import',
        importing: 'Importing…',
        noCandidates: 'No skill folder found (a SKILL.md is required).',
        candidate: 'Skill',
        conflict: 'Conflict',
        resolution: 'Resolution',
        resSkip: 'Skip',
        resOverwrite: 'Overwrite',
        resRename: 'Import renamed',
        conflictNone: 'New',
        conflictExists: 'Name already exists',
        conflictIdentical: 'Identical',
        importResult: 'Import result',
        importedN: 'imported',
        renamedN: 'renamed',
        skippedN: 'skipped',
        trashTitle: 'Trash',
        trashEmpty: 'The trash is empty.',
        restore: 'Restore',
        purge: 'Delete forever',
        confirmPurge: 'Deleting is permanent. Continue?',
        movedAt: 'Deleted',
        settingsTitle: 'Settings',
        skillsDirLabel: 'Skills folder',
        skillsDirHint: 'Leave empty to use $DSH_HOME/skills',
        saveSettings: 'Save settings',
        resolvedPath: 'Effective folder',
        categoriesTitle: 'Groups',
        addCategory: 'Add group',
        categoryName: 'Group name',
        remove: 'Remove',
        noCategories: 'No groups yet.',
        usageTitle: 'Usage',
        clearUsage: 'Clear usage',
        totalCalls: 'total calls',
        noUsage: 'No skill invocations recorded yet.',
        errorsTitle: 'Scan warnings',
        fileCount: 'files',
        size: 'size',
        openFile: 'Open',
        mentionSection: 'Skills',
        mentionInsert: 'Use skill {name} ',
        mentionEmpty: 'No matching skill',
      },
    }

    const L = TEXT[ZH ? 'zh' : 'en']
    const t = (key) => (L[key] === undefined ? key : L[key])

    // ------------------------------------------------------------------ util

    async function request(path, options) {
      const method = (options && options.method) || 'GET'
      const init = {
        method,
        headers: { accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
      }
      if (method !== 'GET') {
        init.headers['content-type'] = 'application/json'
        init.body = JSON.stringify((options && options.body) || {})
      }
      let response
      try {
        response = await fetch(`${BASE}${path}`, init)
      } catch (cause) {
        throw new Error(`${t('network')}: ${cause && cause.message ? cause.message : cause}`)
      }
      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload || payload.ok !== true) {
        const error = payload && payload.error
        throw new Error((error && (error.message || error.code)) || `HTTP ${response.status}`)
      }
      return payload
    }

    function post(path, body) {
      return request(path, { method: 'POST', body })
    }

    function fmtBytes(value) {
      const size = Number(value) || 0
      if (size < 1024) return `${size} B`
      if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
      return `${(size / (1024 * 1024)).toFixed(1)} MB`
    }

    function fmtTime(value) {
      if (!value) return t('never')
      const date = new Date(value)
      if (Number.isNaN(date.getTime())) return String(value)
      const diff = Date.now() - date.getTime()
      if (diff < 60 * 1000) return ZH ? '刚刚' : 'just now'
      if (diff < 60 * 60 * 1000) return ZH ? `${Math.floor(diff / 60000)} 分钟前` : `${Math.floor(diff / 60000)}m ago`
      if (diff < 24 * 60 * 60 * 1000) return ZH ? `${Math.floor(diff / 3600000)} 小时前` : `${Math.floor(diff / 3600000)}h ago`
      if (diff < 30 * 24 * 60 * 60 * 1000) return ZH ? `${Math.floor(diff / 86400000)} 天前` : `${Math.floor(diff / 86400000)}d ago`
      return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    }

    function readAsBase64(file) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const text = String(reader.result || '')
          const comma = text.indexOf(',')
          resolve(comma >= 0 ? text.slice(comma + 1) : '')
        }
        reader.onerror = () => reject(reader.error || new Error('read failed'))
        reader.readAsDataURL(file)
      })
    }

    // ---------------------------------------------------------------- styles

    const S = {
      page: { display: 'flex', flexDirection: 'column', gap: '14px', padding: '4px 2px 24px' },
      head: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '16px' },
      title: { margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      subtitle: { margin: '4px 0 0', fontSize: '13px', color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.5, maxWidth: '760px' },
      tabs: { display: 'flex', gap: '4px' },
      tab: {
        appearance: 'none', border: 'none', background: 'transparent', color: 'var(--dsw-alias-label-secondary)',
        padding: '5px 12px', borderRadius: '7px', fontSize: '13px', lineHeight: 1.4, cursor: 'pointer', outline: 'none',
      },
      tabActive: { background: 'rgba(56, 122, 245, 0.14)', color: 'var(--dsw-alias-link)', fontWeight: 600 },
      error: {
        border: '1px solid var(--dsw-alias-state-error-primary)', background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-state-error-primary)', borderRadius: '8px', padding: '7px 10px',
        fontSize: '13px', lineHeight: 1.5, wordBreak: 'break-word',
      },
      notice: {
        border: '1px solid var(--dsw-alias-state-success-primary)', background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-state-success-primary)', borderRadius: '8px', padding: '7px 10px', fontSize: '13px',
      },
      warnBox: {
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-secondary)', borderRadius: '8px', padding: '7px 10px',
        fontSize: '12px', lineHeight: 1.6,
      },
      col: { display: 'flex', gap: '14px', alignItems: 'flex-start' },
      listPane: { flex: '0 0 46%', minWidth: 0, display: 'flex', flexDirection: 'column', gap: '8px' },
      detailPane: { flex: '1 1 auto', minWidth: 0, border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '10px', padding: '12px', background: 'var(--dsw-alias-bg-layer-1)', display: 'flex', flexDirection: 'column', gap: '10px' },
      toolbar: { display: 'flex', gap: '8px', alignItems: 'center' },
      input: {
        appearance: 'none', height: '30px', border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        borderRadius: '8px', padding: '0 10px', fontSize: '13px', minWidth: 0, flex: '1 1 auto', outline: 'none',
      },
      select: {
        appearance: 'none', height: '30px', border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        borderRadius: '8px', padding: '0 8px', fontSize: '13px', outline: 'none', flex: '0 0 auto',
      },
      textarea: {
        width: '100%', boxSizing: 'border-box', minHeight: '220px', resize: 'vertical',
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-1)',
        color: 'var(--dsw-alias-label-primary)', borderRadius: '8px', padding: '9px 10px',
        fontSize: '12px', lineHeight: 1.55, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', outline: 'none',
      },
      btn: {
        appearance: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        height: '32px', whiteSpace: 'nowrap', border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        borderRadius: '9px', padding: '0 12px', fontSize: '13px', cursor: 'pointer', flex: '0 0 auto', fontFamily: 'inherit',
      },
      btnSmall: {
        appearance: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        height: '26px', whiteSpace: 'nowrap', border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-label-primary)',
        borderRadius: '7px', padding: '0 9px', fontSize: '12px', cursor: 'pointer', flex: '0 0 auto',
      },
      btnPrimary: { borderColor: 'var(--dsw-alias-link)', color: 'var(--dsw-alias-link)' },
      btnDanger: { borderColor: 'var(--dsw-alias-state-error-primary)', color: 'var(--dsw-alias-state-error-primary)' },
      row: {
        display: 'flex', flexDirection: 'column', gap: '4px', textAlign: 'left', width: '100%',
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-1)',
        borderRadius: '9px', padding: '8px 10px', cursor: 'pointer', outline: 'none',
      },
      rowActive: { borderColor: 'var(--dsw-alias-link)', background: 'rgba(56, 122, 245, 0.08)' },
      rowTop: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 },
      rowName: { fontSize: '13px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
      rowDesc: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.45, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' },
      chipRow: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' },
      chip: {
        display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '1px 8px', borderRadius: '999px',
        border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)',
        fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'nowrap',
      },
      chipOk: { color: 'var(--dsw-alias-state-success-primary)', borderColor: 'var(--dsw-alias-state-success-primary)' },
      chipOff: { color: 'var(--dsw-alias-state-error-primary)', borderColor: 'var(--dsw-alias-state-error-primary)' },
      empty: { fontSize: '13px', color: 'var(--dsw-alias-label-secondary)', padding: '14px 4px', lineHeight: 1.6 },
      section: { display: 'flex', flexDirection: 'column', gap: '8px' },
      sectionTitle: { fontSize: '13px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      fieldLabel: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' },
      fieldHint: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)', opacity: 0.85, lineHeight: 1.5 },
      fileRow: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--dsw-alias-label-secondary)', padding: '2px 0', minWidth: 0 },
      filePath: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: '1 1 auto', color: 'var(--dsw-alias-label-primary)' },
      fileList: { maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: '8px', padding: '4px 8px' },
      overlay: {
        position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.42)', display: 'flex',
        alignItems: 'center', justifyContent: 'center', zIndex: 60,
      },
      dialog: {
        width: 'min(520px, calc(100vw - 48px))', background: 'var(--dsw-alias-bg-layer-1)',
        border: '1px solid var(--dsw-alias-border-l2)', borderRadius: '12px', padding: '16px',
        display: 'flex', flexDirection: 'column', gap: '10px', boxShadow: '0 18px 48px rgba(0, 0, 0, 0.3)',
      },
      dialogTitle: { fontSize: '14px', fontWeight: 600, color: 'var(--dsw-alias-label-primary)' },
      dialogActions: { display: 'flex', justifyContent: 'flex-end', gap: '8px' },
      table: { width: '100%', borderCollapse: 'collapse', fontSize: '12px' },
      th: { textAlign: 'left', padding: '6px 8px', color: 'var(--dsw-alias-label-secondary)', fontWeight: 500, borderBottom: '1px solid var(--dsw-alias-border-l1)' },
      td: { padding: '6px 8px', borderBottom: '1px solid var(--dsw-alias-border-l1)', color: 'var(--dsw-alias-label-primary)', verticalAlign: 'middle' },
    }

    // ------------------------------------------------------------ components

    /** Layout and skin for the workspace page. One stylesheet keeps the page
     *  responsive to window width instead of re-deriving inline styles per row. */
    const CSS = `
.sm-page{display:flex;flex-direction:column;gap:12px;padding:2px 2px 18px;height:100%;min-height:0;box-sizing:border-box}
.sm-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}
.sm-title{margin:0;font-size:16px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sm-sub{margin:4px 0 0;font-size:12.5px;color:var(--dsw-alias-label-secondary);line-height:1.6;max-width:760px}
.sm-tabs{display:inline-flex;gap:2px;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);align-self:flex-start}
.sm-tab{appearance:none;border:none;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 14px;border-radius:8px;font-size:13px;line-height:1.5;font-family:inherit;cursor:pointer;outline:none;white-space:nowrap;transition:background .15s,color .15s}
.sm-tab:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-2)}
.sm-tab.is-active{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-link);font-weight:600;box-shadow:inset 0 0 0 1px var(--dsw-alias-border-l1)}
.sm-body{flex:1 1 auto;min-height:0;display:flex;gap:14px;align-items:stretch}
.sm-list{flex:0 0 372px;min-width:0;display:flex;flex-direction:column;gap:8px;min-height:0}
.sm-toolbar{display:flex;gap:8px;align-items:center}
.sm-search{appearance:none;height:32px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:9px;padding:0 11px;font-size:13px;font-family:inherit;min-width:0;flex:1 1 auto;outline:none;transition:border-color .15s}
.sm-search::placeholder{color:var(--dsw-alias-label-secondary)}
.sm-search:focus{border-color:var(--dsw-alias-link)}
.sm-select{appearance:none;height:32px;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);border-radius:9px;padding:0 9px;font-size:12.5px;font-family:inherit;outline:none;flex:0 0 auto;max-width:132px}
.sm-scroll{flex:1 1 auto;min-height:0;max-height:calc(100vh - 250px);overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding:1px 4px 1px 1px;scrollbar-width:thin}
.sm-row{position:relative;display:flex;flex-direction:column;gap:6px;text-align:left;width:100%;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:11px;padding:10px 12px;cursor:pointer;outline:none;font-family:inherit;transition:border-color .15s,background .15s}
.sm-row:hover{border-color:var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2)}
.sm-row.is-active{border-color:var(--dsw-alias-link);background:var(--dsw-alias-bg-layer-2)}
.sm-row.is-active::before{content:'';position:absolute;left:-1px;top:12px;bottom:12px;width:2px;border-radius:2px;background:var(--dsw-alias-link)}
.sm-row-head{display:flex;align-items:center;gap:8px;min-width:0}
.sm-row-name{font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1 1 auto}
.sm-row-desc{font-size:12px;color:var(--dsw-alias-label-secondary);line-height:1.5;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.sm-row-meta{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.sm-meta{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}
.sm-dot{width:5px;height:5px;border-radius:50%;background:currentColor;flex:0 0 auto}
.sm-badge{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:999px;font-size:11px;line-height:16px;white-space:nowrap;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);background:var(--dsw-alias-bg-layer-2)}
.sm-badge.ok{color:var(--dsw-alias-state-success-primary)}
.sm-badge.off{color:var(--dsw-alias-state-error-primary)}
.sm-detail{flex:1 1 auto;min-width:0;min-height:0;max-height:calc(100vh - 200px);overflow-y:auto;border:1px solid var(--dsw-alias-border-l1);border-radius:14px;background:var(--dsw-alias-bg-layer-1);padding:16px;display:flex;flex-direction:column;gap:14px;scrollbar-width:thin}
.sm-empty{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;font-size:13px;color:var(--dsw-alias-label-secondary);line-height:1.6;padding:28px 16px}
.sm-empty-title{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.sm-card{border:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1);border-radius:12px;padding:14px;display:flex;flex-direction:column;gap:10px}
.sm-detail-head{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}
.sm-detail-name{font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary);word-break:break-all;line-height:1.35}
.sm-detail-path{font-size:11px;color:var(--dsw-alias-label-secondary);margin-top:3px;word-break:break-all;line-height:1.45}
@media (max-width:880px){
  .sm-body{flex-direction:column}
  .sm-list{flex:0 0 auto;max-height:44vh}
  .sm-detail{min-height:260px}
}
`

    function Btn({ children, onClick, disabled, kind, style, title }) {
      const composed = { ...S.btn }
      if (kind === 'primary') Object.assign(composed, S.btnPrimary)
      if (kind === 'danger') Object.assign(composed, S.btnDanger)
      if (disabled) Object.assign(composed, { opacity: 0.5, cursor: 'default' })
      return h('button', {
        type: 'button',
        title: title || undefined,
        disabled: !!disabled,
        onClick: disabled ? undefined : onClick,
        style: { ...composed, ...style },
      }, children)
    }

    function SmallBtn({ children, onClick, disabled, kind, title }) {
      const composed = { ...S.btnSmall }
      if (kind === 'primary') Object.assign(composed, S.btnPrimary)
      if (kind === 'danger') Object.assign(composed, S.btnDanger)
      if (disabled) Object.assign(composed, { opacity: 0.5, cursor: 'default' })
      return h('button', {
        type: 'button',
        title: title || undefined,
        disabled: !!disabled,
        onClick: disabled ? undefined : onClick,
        style: composed,
      }, children)
    }

    function Toggle({ checked, onChange, disabled, label }) {
      const track = {
        position: 'relative', width: '34px', height: '19px', borderRadius: '999px', flex: '0 0 auto',
        border: '1px solid var(--dsw-alias-border-l2)',
        background: checked ? 'var(--dsw-alias-link)' : 'var(--dsw-alias-bg-layer-2)',
        cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1, transition: 'background 120ms ease',
      }
      const knob = {
        position: 'absolute', top: '2px', left: checked ? '17px' : '2px', width: '13px', height: '13px',
        borderRadius: '999px', background: '#fff', transition: 'left 120ms ease',
      }
      return h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
        h('button', {
          type: 'button',
          role: 'switch',
          'aria-checked': checked ? 'true' : 'false',
          'aria-label': label,
          disabled: !!disabled,
          onClick: disabled ? undefined : () => onChange(!checked),
          style: { ...track, appearance: 'none', padding: 0 },
        }, h('span', { style: knob })),
        h('span', { style: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' } }, `${label}: ${checked ? t('on') : t('off')}`),
      )
    }

    function Dialog({ title, children, onClose }) {
      useEffect(() => {
        const onKey = (event) => {
          if (event.key === 'Escape') onClose()
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      return h('div', { style: S.overlay, onMouseDown: (event) => { if (event.target === event.currentTarget) onClose() } },
        h('div', { style: S.dialog, role: 'dialog', 'aria-modal': 'true' },
          h('div', { style: S.dialogTitle }, title),
          children,
        ),
      )
    }

    function Chip({ children, tone }) {
      const cls = tone === 'ok' ? 'sm-badge ok' : tone === 'off' ? 'sm-badge off' : 'sm-badge'
      return h('span', { className: cls }, children)
    }

    // ------------------------------------------------------------- skill row

    function SkillRow({ skill, active, onSelect }) {
      return h('button', {
        type: 'button',
        className: active ? 'sm-row is-active' : 'sm-row',
        onClick: onSelect,
      },
        h('div', { className: 'sm-row-head' },
          h('span', { className: 'sm-row-name', title: skill.name }, skill.name),
          skill.category ? h(Chip, null, categoryLabel(skill.category)) : null,
        ),
        skill.description ? h('div', { className: 'sm-row-desc' }, skill.description) : null,
        h('div', { className: 'sm-row-meta' },
          h('span', { className: 'sm-meta' },
            h('span', { className: 'sm-dot', style: { color: skill.modelInvocable ? 'var(--dsw-alias-state-success-primary)' : 'var(--dsw-alias-state-error-primary)' } }),
            `${t('modelInvocable')} ${skill.modelInvocable ? t('on') : t('off')}`,
          ),
          h('span', { className: 'sm-meta' }, `${skill.fileCount} ${t('fileCount')}`),
          h('span', { className: 'sm-meta' }, fmtBytes(skill.totalSize)),
          h('span', { className: 'sm-meta' }, `${t('calls')} ${skill.stats ? skill.stats.calls : 0}`),
        ),
      )
    }

    let boardRef = null
    function categoryLabel(id) {
      const categories = (boardRef && boardRef.categories) || []
      const found = categories.find((item) => item.id === id)
      return found ? found.name : id
    }

    // ---------------------------------------------------------- skill detail

    function SkillDetail({ skill, categories, onChanged, flash }) {
      const [path, setPath] = useState('SKILL.md')
      const [content, setContent] = useState('')
      const [original, setOriginal] = useState('')
      const [loadingFile, setLoadingFile] = useState(true)
      const [nonce, setNonce] = useState(0)
      const [saving, setSaving] = useState(false)
      const [error, setError] = useState('')
      const [category, setCategory] = useState(skill.category || '')
      const [tags, setTags] = useState((skill.tags || []).join(', '))
      const [metaBusy, setMetaBusy] = useState(false)
      const [confirming, setConfirming] = useState(false)
      const [renaming, setRenaming] = useState(false)
      const [newName, setNewName] = useState(skill.name)
      const mounted = useRef(true)

      useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
        }
      }, [])

      useEffect(() => {
        let alive = true
        setLoadingFile(true)
        setError('')
        request(`/skill?name=${encodeURIComponent(skill.name)}&path=${encodeURIComponent(path)}`)
          .then((payload) => {
            if (!alive) return
            setContent(payload.content)
            setOriginal(payload.content)
          })
          .catch((cause) => {
            if (alive) setError(cause.message)
          })
          .finally(() => {
            if (alive) setLoadingFile(false)
          })
        return () => {
          alive = false
        }
      }, [skill.name, path, nonce])

      const dirty = content !== original

      const save = async () => {
        setSaving(true)
        setError('')
        try {
          await post('/skill/write', { name: skill.name, path, content })
          setOriginal(content)
          flash(t('saved'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        } finally {
          if (mounted.current) setSaving(false)
        }
      }

      const toggle = async (patch) => {
        setError('')
        try {
          await post('/skill/toggle', { name: skill.name, ...patch })
          onChanged()
        } catch (cause) {
          setError(cause.message)
        }
      }

      const saveMeta = async () => {
        setMetaBusy(true)
        setError('')
        try {
          await post('/skill/meta', {
            name: skill.name,
            category: category || null,
            tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean),
          })
          flash(t('saved'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        } finally {
          if (mounted.current) setMetaBusy(false)
        }
      }

      const doRename = async () => {
        const value = newName.trim()
        if (value.length === 0 || value === skill.name) {
          setRenaming(false)
          return
        }
        setError('')
        try {
          await post('/skill/rename', { name: skill.name, newName: value })
          setRenaming(false)
          flash(t('saved'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        }
      }

      const doTrash = async () => {
        setError('')
        try {
          await post('/skill/trash', { name: skill.name })
          setConfirming(false)
          flash(t('saved'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        }
      }

      return h('div', { className: 'sm-detail' },
        h('div', { className: 'sm-detail-head' },
          h('div', { style: { minWidth: 0 } },
            h('div', { className: 'sm-detail-name' }, skill.name),
            h('div', { className: 'sm-detail-path' }, skill.path),
          ),
          h('div', { style: { display: 'flex', gap: '6px', flex: '0 0 auto' } },
            h(SmallBtn, { onClick: () => { setRenaming(true); setNewName(skill.name) } }, t('rename')),
            h(SmallBtn, { kind: 'danger', onClick: () => setConfirming(true) }, t('moveToTrash')),
          ),
        ),

        error ? h('div', { style: S.error }, error) : null,

        confirming
          ? h('div', { style: { ...S.warnBox, borderColor: 'var(--dsw-alias-state-error-primary)', color: 'var(--dsw-alias-state-error-primary)' } },
              h('div', { style: { marginBottom: '6px' } }, t('confirmTrash')),
              h('div', { style: { display: 'flex', gap: '8px' } },
                h(SmallBtn, { kind: 'danger', onClick: doTrash }, t('confirm')),
                h(SmallBtn, { onClick: () => setConfirming(false) }, t('cancel')),
              ))
          : null,

        renaming
          ? h('div', { style: S.warnBox },
              h('div', { style: { ...S.fieldLabel, marginBottom: '6px' } }, t('newName')),
              h('div', { style: { display: 'flex', gap: '8px' } },
                h('input', {
                  style: S.input,
                  value: newName,
                  onChange: (event) => setNewName(event.target.value),
                  onKeyDown: (event) => { if (event.key === 'Enter') doRename() },
                }),
                h(SmallBtn, { kind: 'primary', onClick: doRename }, t('confirm')),
                h(SmallBtn, { onClick: () => setRenaming(false) }, t('cancel')),
              ))
          : null,

        h('div', { style: { display: 'flex', gap: '18px', flexWrap: 'wrap' } },
          h(Toggle, { checked: skill.modelInvocable, label: t('modelInvocable'), onChange: (value) => toggle({ modelInvocable: value }) }),
          h(Toggle, { checked: skill.userInvocable, label: t('userInvocable'), onChange: (value) => toggle({ userInvocable: value }) }),
        ),

        h('div', { style: S.section },
          h('div', { style: S.fieldLabel }, t('category')),
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
            h('select', {
              style: { ...S.select, flex: '1 1 auto' },
              value: category,
              onChange: (event) => setCategory(event.target.value),
            },
              h('option', { value: '' }, t('uncategorized')),
              ...categories.map((item) => h('option', { key: item.id, value: item.id }, item.name)),
            ),
            h(SmallBtn, { kind: 'primary', onClick: saveMeta, disabled: metaBusy }, metaBusy ? t('saving') : t('save')),
          ),
        ),

        h('div', { style: S.section },
          h('div', { style: S.fieldLabel }, `${t('tags')} (${t('tagsHint')})`),
          h('input', {
            style: S.input,
            value: tags,
            placeholder: 'writing, review',
            onChange: (event) => setTags(event.target.value),
          }),
        ),

        h('div', { style: S.section },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
            h('div', { style: S.fieldLabel }, `${t('files')} (${skill.fileCount})`),
            dirty ? h(Chip, { tone: 'off' }, t('dirty')) : null,
          ),
          h('div', { style: S.fileList },
            ...(skill.files || []).map((file) =>
              h('div', { key: file.rel, style: S.fileRow },
                h('span', { style: S.filePath, title: file.rel }, file.rel),
                h('span', { style: { flex: '0 0 auto' } }, fmtBytes(file.size)),
                file.rel === path
                  ? null
                  : h(SmallBtn, { onClick: () => setPath(file.rel) }, t('openFile')),
              ),
            ),
          ),
          h('div', { style: S.fieldLabel }, `${t('content')} · ${path}`),
          h('textarea', {
            style: S.textarea,
            value: loadingFile ? '' : content,
            placeholder: loadingFile ? t('loading') : '',
            spellCheck: false,
            onChange: (event) => setContent(event.target.value),
          }),
          h('div', { style: { display: 'flex', gap: '8px' } },
            h(Btn, { kind: 'primary', onClick: save, disabled: saving || loadingFile || !dirty }, saving ? t('saving') : t('save')),
            h(Btn, { onClick: () => { setContent(original); setNonce(nonce + 1) }, disabled: !dirty && !loadingFile }, t('reload')),
          ),
        ),
      )
    }

    // ------------------------------------------------------------- import tab

    function ImportPanel({ onImported, flash }) {
      const [kind, setKind] = useState('files')
      const [files, setFiles] = useState([])
      const [folderPath, setFolderPath] = useState('')
      const [gitUrl, setGitUrl] = useState('')
      const [plan, setPlan] = useState(null)
      const [resolutions, setResolutions] = useState({})
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [result, setResult] = useState(null)
      const filesInput = useRef(null)
      const zipInput = useRef(null)

      const onPick = async (event) => {
        const list = Array.from(event.target.files || [])
        const out = []
        for (const file of list) {
          try {
            out.push({ path: file.webkitRelativePath || file.name, contentBase64: await readAsBase64(file), size: file.size })
          } catch {
            /* unreadable file: skip */
          }
        }
        setFiles(out)
        setPlan(null)
        setResult(null)
        setError('')
        // Auto-preview so the commit button lights up right after picking;
        // the explicit 预览 button stays for re-checking.
        if (out.length > 0) await doPreview(out)
      }

      const bodyOf = (fileList) => {
        if (kind === 'git') return { url: gitUrl.trim(), source: 'git', label: gitUrl.trim() }
        if (kind === 'path') return { path: folderPath.trim(), source: 'folder' }
        const list = fileList ?? files
        return {
          files: list.map((file) => ({ path: file.path, contentBase64: file.contentBase64 })),
          source: kind === 'zip' ? 'zip' : 'upload',
        }
      }

      const ready = kind === 'git' ? gitUrl.trim().length > 0
        : kind === 'path' ? folderPath.trim().length > 0
          : files.length > 0

      const doPreview = async (fileList) => {
        setBusy('preview')
        setError('')
        setResult(null)
        try {
          const payload = await post('/import/preview', bodyOf(fileList))
          setPlan(payload.candidates || [])
          const next = {}
          for (const item of payload.candidates || []) next[item.name] = 'skip'
          setResolutions(next)
        } catch (cause) {
          setError(cause.message)
          setPlan(null)
        } finally {
          setBusy('')
        }
      }

      const doCommit = async () => {
        setBusy('commit')
        setError('')
        try {
          const payload = await post('/import/commit', { ...bodyOf(), resolutions })
          setResult(payload)
          flash(`${t('importedN')} ${payload.imported.length}`)
          onImported()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const sources = [
        ['files', t('sourceFiles')],
        ['zip', t('sourceZip')],
        ['git', t('sourceGit')],
        ['path', t('sourcePath')],
      ]

      return h('div', { className: 'sm-card' },
        h('div', { style: S.tabs },
          ...sources.map(([key, label]) =>
            h('button', {
              key,
              type: 'button',
              style: kind === key ? { ...S.tab, ...S.tabActive } : S.tab,
              onClick: () => { setKind(key); setPlan(null); setResult(null); setError('') },
            }, label),
          ),
        ),

        error ? h('div', { style: S.error }, error) : null,

        kind === 'files' || kind === 'zip'
          ? h('div', { style: S.section },
              h('input', {
                ref: filesInput,
                type: 'file',
                multiple: true,
                style: { display: 'none' },
                onChange: onPick,
              }),
              kind === 'zip'
                ? h('input', {
                    ref: zipInput,
                    type: 'file',
                    accept: '.zip',
                    style: { display: 'none' },
                    onChange: onPick,
                  })
                : null,
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                h(Btn, { onClick: () => (kind === 'zip' ? zipInput.current : filesInput.current)?.click() }, kind === 'zip' ? t('pickZip') : t('pickFiles')),
                files.length > 0 ? h(Chip, null, `${t('picked')} ${files.length}`) : null,
                files.length > 0 ? h(Btn, { onClick: () => { setFiles([]); setPlan(null) } }, t('clear')) : null,
              ),
              h('div', { style: S.fieldHint }, kind === 'zip' ? '含 SKILL.md 或 .md 文件的压缩包' : 'SKILL.md、技能目录，或单个 .md 文件'),
            )
          : null,

        kind === 'git'
          ? h('div', { style: S.section },
              h('div', { style: S.fieldLabel }, t('gitUrl')),
              h('input', { style: S.input, value: gitUrl, placeholder: 'https://github.com/owner/repo', onChange: (event) => setGitUrl(event.target.value) }),
              h('div', { style: S.fieldHint }, t('gitHint')),
            )
          : null,

        kind === 'path'
          ? h('div', { style: S.section },
              h('div', { style: S.fieldLabel }, t('folderPath')),
              h('input', { style: S.input, value: folderPath, placeholder: 'D:\\skills\\my-skill', onChange: (event) => setFolderPath(event.target.value) }),
              h('div', { style: S.fieldHint }, t('folderHint')),
            )
          : null,

        h('div', { style: { display: 'flex', gap: '8px' } },
          h(Btn, { onClick: () => doPreview(), disabled: !ready || busy !== '' }, busy === 'preview' ? t('previewing') : t('preview')),
          h(Btn, { kind: 'primary', onClick: doCommit, disabled: plan === null || busy !== '' }, busy === 'commit' ? t('importing') : t('commitImport')),
        ),

        result
          ? h('div', { style: S.notice },
              `${t('importResult')}: ${t('importedN')} ${result.imported.length}, ${t('renamedN')} ${result.renamed.length}, ${t('skippedN')} ${result.skipped.length}`)
          : null,

        plan !== null
          ? plan.length === 0
            ? h('div', { style: S.empty }, t('noCandidates'))
            : h('table', { style: S.table },
                h('thead', null,
                  h('tr', null,
                    h('th', { style: S.th }, t('candidate')),
                    h('th', { style: S.th }, t('fileCount')),
                    h('th', { style: S.th }, t('conflict')),
                    h('th', { style: S.th }, t('resolution')),
                  ),
                ),
                h('tbody', null,
                  ...plan.map((item) =>
                    h('tr', { key: item.name },
                      h('td', { style: S.td },
                        h('div', { style: { fontWeight: 600 } }, item.name),
                        item.existingDescription ? h('div', { style: { fontSize: '11px', color: 'var(--dsw-alias-label-secondary)' } }, item.existingDescription) : null,
                      ),
                      h('td', { style: S.td }, `${item.fileCount} · ${fmtBytes(item.totalSize)}`),
                      h('td', { style: S.td },
                        item.conflict === 'none' ? h(Chip, { tone: 'ok' }, t('conflictNone'))
                          : item.conflict === 'identical' ? h(Chip, null, t('conflictIdentical'))
                            : h(Chip, { tone: 'off' }, t('conflictExists')),
                      ),
                      h('td', { style: S.td },
                        item.conflict === 'none'
                          ? h('span', { style: { color: 'var(--dsw-alias-label-secondary)' } }, '—')
                          : h('select', {
                              style: S.select,
                              value: resolutions[item.name] || 'skip',
                              onChange: (event) => setResolutions({ ...resolutions, [item.name]: event.target.value }),
                            },
                              h('option', { value: 'skip' }, t('resSkip')),
                              h('option', { value: 'overwrite' }, t('resOverwrite')),
                              h('option', { value: 'rename' }, t('resRename')),
                            ),
                      ),
                    ),
                  ),
                ),
              )
          : null,
      )
    }

    // -------------------------------------------------------------- trash tab

    function TrashPanel({ board, onChanged, flash }) {
      const entries = board.trash || []
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [confirming, setConfirming] = useState('')

      const restore = async (entry) => {
        setBusy(entry.id)
        setError('')
        try {
          await post('/trash/restore', { id: entry.id })
          flash(t('restore'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const purge = async (entry) => {
        setBusy(entry.id)
        setError('')
        try {
          await post('/trash/purge', { id: entry.id })
          setConfirming('')
          flash(t('purge'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      if (entries.length === 0) return h('div', { style: S.empty }, t('trashEmpty'))

      return h('div', { style: S.section },
        error ? h('div', { style: S.error }, error) : null,
        ...entries.map((entry) =>
          h('div', { key: entry.id, style: { ...S.row, cursor: 'default' } },
            h('div', { style: S.rowTop },
              h('span', { style: S.rowName }, entry.name || entry.dirName),
              h('span', { style: { flex: '1 1 auto' } }),
              confirming === entry.id
                ? h('div', { style: { display: 'flex', gap: '6px' } },
                    h(SmallBtn, { kind: 'danger', onClick: () => purge(entry), disabled: busy === entry.id }, t('confirm')),
                    h(SmallBtn, { onClick: () => setConfirming('') }, t('cancel')),
                  )
                : h('div', { style: { display: 'flex', gap: '6px' } },
                    h(SmallBtn, { onClick: () => restore(entry), disabled: busy === entry.id }, t('restore')),
                    h(SmallBtn, { kind: 'danger', onClick: () => setConfirming(entry.id) }, t('purge')),
                  ),
            ),
            h('div', { style: S.chipRow },
              h(Chip, null, `${t('movedAt')}: ${fmtTime(entry.movedAt)}`),
              entry.note ? h(Chip, null, entry.note) : null,
            ),
          ),
        ),
      )
    }

    // ----------------------------------------------------------- settings tab

    function SettingsPanel({ board, onChanged, flash }) {
      const [skillsDir, setSkillsDir] = useState((board.settings && board.settings.skillsDir) || '')
      const [cats, setCats] = useState(board.categories || [])
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')

      useEffect(() => {
        setCats(board.categories || [])
      }, [board.categories])

      const saveSettings = async () => {
        setBusy('settings')
        setError('')
        try {
          await post('/settings/save', { skillsDir })
          flash(t('saved'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const saveCats = async () => {
        setBusy('cats')
        setError('')
        try {
          await post('/categories/save', {
            categories: cats.map((item) => ({ id: item.id || undefined, name: item.name })).filter((item) => String(item.name || '').trim().length > 0),
          })
          flash(t('saved'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const clearUsage = async () => {
        setBusy('usage')
        setError('')
        try {
          await post('/usage/clear')
          flash(t('saved'))
          onChanged()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy('')
        }
      }

      const usage = Object.entries(board.perSkill || {})
        .map(([name, stats]) => ({ name, ...stats }))
        .sort((a, b) => (b.calls || 0) - (a.calls || 0))
        .slice(0, 10)
      const totalCalls = usage.reduce((sum, item) => sum + (item.calls || 0), 0)

      return h('div', { style: S.section },
        error ? h('div', { style: S.error }, error) : null,

        h('div', { style: S.sectionTitle }, t('settingsTitle')),
        h('div', { style: S.fieldLabel }, t('skillsDirLabel')),
        h('div', { style: { display: 'flex', gap: '8px' } },
          h('input', { style: S.input, value: skillsDir, placeholder: '$DSH_HOME/skills', onChange: (event) => setSkillsDir(event.target.value) }),
          h(Btn, { kind: 'primary', onClick: saveSettings, disabled: busy !== '' }, busy === 'settings' ? t('saving') : t('saveSettings')),
        ),
        h('div', { style: S.fieldHint }, t('skillsDirHint')),
        h('div', { style: S.fieldHint }, `${t('resolvedPath')}: ${board.skillsDir}`),

        h('div', { style: { ...S.section, marginTop: '10px' } },
          h('div', { style: S.sectionTitle }, t('categoriesTitle')),
          cats.length === 0 ? h('div', { style: S.fieldHint }, t('noCategories')) : null,
          ...cats.map((item, index) =>
            h('div', { key: item.id || `new-${index}`, style: { display: 'flex', gap: '8px', alignItems: 'center' } },
              h('input', {
                style: S.input,
                value: item.name,
                placeholder: t('categoryName'),
                onChange: (event) => {
                  const next = cats.slice()
                  next[index] = { ...item, name: event.target.value }
                  setCats(next)
                },
              }),
              h(SmallBtn, { kind: 'danger', onClick: () => setCats(cats.filter((_, i) => i !== index)) }, t('remove')),
            ),
          ),
          h('div', { style: { display: 'flex', gap: '8px' } },
            h(SmallBtn, { onClick: () => setCats([...cats, { id: '', name: '' }]) }, t('addCategory')),
            h(SmallBtn, { kind: 'primary', onClick: saveCats, disabled: busy !== '' }, busy === 'cats' ? t('saving') : t('save')),
          ),
        ),

        h('div', { style: { ...S.section, marginTop: '10px' } },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' } },
            h('div', { style: S.sectionTitle }, t('usageTitle')),
            h(SmallBtn, { onClick: clearUsage, disabled: busy !== '' }, t('clearUsage')),
          ),
          h('div', { style: S.fieldHint }, `${t('totalCalls')}: ${totalCalls}`),
          usage.length === 0
            ? h('div', { style: S.fieldHint }, t('noUsage'))
            : h('table', { style: S.table },
                h('thead', null,
                  h('tr', null,
                    h('th', { style: S.th }, t('name')),
                    h('th', { style: S.th }, t('calls')),
                    h('th', { style: S.th }, t('lastUsed')),
                  ),
                ),
                h('tbody', null,
                  ...usage.map((item) =>
                    h('tr', { key: item.name },
                      h('td', { style: S.td }, item.name),
                      h('td', { style: S.td }, String(item.calls || 0)),
                      h('td', { style: S.td }, fmtTime(item.lastUsed)),
                    ),
                  ),
                ),
              ),
        ),
      )
    }

    // ------------------------------------------------------------- create dialog

    function CreateDialog({ categories, onClose, onCreated }) {
      const [name, setName] = useState('')
      const [description, setDescription] = useState('')
      const [category, setCategory] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')

      const create = async () => {
        setBusy(true)
        setError('')
        try {
          await post('/skill/create', { name: name.trim(), description: description.trim(), category: category || undefined })
          onCreated()
        } catch (cause) {
          setError(cause.message)
        } finally {
          setBusy(false)
        }
      }

      return h(Dialog, { title: t('createTitle'), onClose },
        error ? h('div', { style: S.error }, error) : null,
        h('div', { style: S.fieldLabel }, t('name')),
        h('input', {
          style: S.input,
          value: name,
          autoFocus: true,
          onChange: (event) => setName(event.target.value),
          onKeyDown: (event) => { if (event.key === 'Enter' && name.trim().length > 0) create() },
        }),
        h('div', { style: S.fieldHint }, t('nameHint')),
        h('div', { style: S.fieldLabel }, t('description')),
        h('input', { style: S.input, value: description, onChange: (event) => setDescription(event.target.value) }),
        h('div', { style: S.fieldHint }, t('descriptionHint')),
        categories.length > 0
          ? h('div', null,
              h('div', { style: S.fieldLabel }, t('category')),
              h('select', { style: { ...S.select, width: '100%' }, value: category, onChange: (event) => setCategory(event.target.value) },
                h('option', { value: '' }, t('uncategorized')),
                ...categories.map((item) => h('option', { key: item.id, value: item.id }, item.name)),
              ))
          : null,
        h('div', { style: S.dialogActions },
          h(Btn, { onClick: onClose }, t('cancel')),
          h(Btn, { kind: 'primary', onClick: create, disabled: busy || name.trim().length === 0 }, busy ? t('saving') : t('create')),
        ),
      )
    }

    // ----------------------------------------------------------------- panel

    function Panel() {
      const [board, setBoard] = useState(null)
      const [loading, setLoading] = useState(true)
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const [tab, setTab] = useState('skills')
      const [selected, setSelected] = useState('')
      const [query, setQuery] = useState('')
      const [categoryFilter, setCategoryFilter] = useState('__all')
      const [creating, setCreating] = useState(false)
      const [refreshing, setRefreshing] = useState(false)
      const mounted = useRef(true)
      const noticeTimer = useRef(null)

      useEffect(() => {
        mounted.current = true
        return () => {
          mounted.current = false
          if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
        }
      }, [])

      const load = useCallback(async () => {
        setRefreshing(true)
        try {
          const payload = await request('')
          if (!mounted.current) return
          boardRef = payload
          setBoard(payload)
          setError('')
        } catch (cause) {
          if (mounted.current) setError(cause.message)
        } finally {
          if (mounted.current) {
            setLoading(false)
            setRefreshing(false)
          }
        }
      }, [])

      useEffect(() => {
        load()
      }, [load])

      const flash = useCallback((text) => {
        setNotice(text)
        if (noticeTimer.current) window.clearTimeout(noticeTimer.current)
        noticeTimer.current = window.setTimeout(() => {
          if (mounted.current) setNotice('')
        }, 4000)
      }, [])

      const skills = useMemo(() => {
        const list = (board && board.skills) || []
        const q = query.trim().toLowerCase()
        const filtered = list.filter((skill) => {
          if (categoryFilter === '__none' && skill.category) return false
          if (categoryFilter !== '__all' && categoryFilter !== '__none' && skill.category !== categoryFilter) return false
          return true
        })
        if (q.length === 0) return filtered
        // Relevance ranking: exact name > name prefix > name substring > other text.
        const scored = []
        for (const skill of filtered) {
          const name = String(skill.name || '').toLowerCase()
          const haystack = `${name} ${String(skill.description || '').toLowerCase()} ${((skill.tags || []).join(' ')).toLowerCase()}`
          if (!haystack.includes(q)) continue
          let rank = 3
          if (name === q) rank = 0
          else if (name.startsWith(q)) rank = 1
          else if (name.includes(q)) rank = 2
          scored.push({ skill, rank })
        }
        scored.sort((a, b) => a.rank - b.rank || String(a.skill.name || '').localeCompare(String(b.skill.name || '')))
        return scored.map(({ skill }) => skill)
      }, [board, query, categoryFilter])

      const selectedSkill = useMemo(() => {
        const list = (board && board.skills) || []
        return list.find((skill) => skill.name === selected) || null
      }, [board, selected])

      if (loading) return h('div', { className: 'sm-page' }, h('style', { key: 'sm-css' }, CSS), h('div', { className: 'sm-empty' }, h('div', { className: 'sm-empty-title' }, t('loading'))))
      if (!board) {
        return h('div', { className: 'sm-page' },
          h('style', { key: 'sm-css' }, CSS),
          h('div', { className: 'sm-empty' },
            h('div', { className: 'sm-empty-title' }, t('retryHint')),
            h('div', null, h(Btn, { onClick: load }, t('retry'))),
          ),
        )
      }

      const tabs = [
        ['skills', t('tabSkills')],
        ['import', t('tabImport')],
        ['trash', `${t('tabTrash')}${(board.trash || []).length > 0 ? ` (${board.trash.length})` : ''}`],
        ['settings', t('tabSettings')],
      ]

      return h('div', { className: 'sm-page' },
        h('style', { key: 'sm-css' }, CSS),
        h('div', { className: 'sm-head' },
          h('div', null,
            h('h2', { className: 'sm-title' }, t('title')),
            h('p', { className: 'sm-sub' }, t('subtitle')),
          ),
          h(Btn, { onClick: load, disabled: refreshing }, refreshing ? t('refreshing') : t('refresh')),
        ),

        h('div', { className: 'sm-tabs' },
          ...tabs.map(([key, label]) =>
            h('button', {
              key,
              type: 'button',
              className: tab === key ? 'sm-tab is-active' : 'sm-tab',
              onClick: () => setTab(key),
            }, label),
          ),
        ),

        error ? h('div', { style: S.error }, error) : null,
        notice ? h('div', { style: S.notice }, notice) : null,

        (board.errors || []).length > 0
          ? h('div', { style: S.warnBox },
              h('div', { style: { marginBottom: '4px' } }, t('errorsTitle')),
              ...board.errors.map((item, index) => h('div', { key: index }, `${item.name}: ${item.message}`)),
            )
          : null,

        tab === 'skills'
          ? h('div', { className: 'sm-body' },
              h('div', { className: 'sm-list' },
                h('div', { className: 'sm-toolbar' },
                  h('input', {
                    className: 'sm-search',
                    value: query,
                    placeholder: t('search'),
                    onChange: (event) => setQuery(event.target.value),
                  }),
                  h('select', {
                    className: 'sm-select',
                    value: categoryFilter,
                    onChange: (event) => setCategoryFilter(event.target.value),
                  },
                    h('option', { value: '__all' }, t('allCategories')),
                    h('option', { value: '__none' }, t('uncategorized')),
                    ...(board.categories || []).map((item) => h('option', { key: item.id, value: item.id }, item.name)),
                  ),
                  h(Btn, { onClick: () => setCreating(true) }, t('newSkill')),
                ),
                skills.length === 0
                  ? h('div', { className: 'sm-empty' },
                      h('div', { className: 'sm-empty-title' }, (board.skills || []).length === 0 ? t('emptySkills') : t('emptyFiltered')),
                    )
                  : h('div', { className: 'sm-scroll' },
                      ...skills.map((skill) =>
                        h(SkillRow, {
                          key: skill.name,
                          skill,
                          active: skill.name === selected,
                          onSelect: () => setSelected(skill.name),
                        }),
                      ),
                    ),
              ),
              selectedSkill
                ? h(SkillDetail, {
                    key: selectedSkill.name,
                    skill: selectedSkill,
                    categories: board.categories || [],
                    onChanged: load,
                    flash,
                  })
                : h('div', { className: 'sm-detail', style: { alignItems: 'center', justifyContent: 'center' } },
                    h('div', { className: 'sm-empty' },
                      h('div', { className: 'sm-empty-title' }, t('selectHint')),
                      h('div', null, t('selectHintSub')),
                    ),
                  ),
            )
          : null,

        tab === 'import' ? h(ImportPanel, { onImported: load, flash }) : null,
        tab === 'trash' ? h(TrashPanel, { board, onChanged: load, flash }) : null,
        tab === 'settings' ? h(SettingsPanel, { board, onChanged: load, flash }) : null,

        creating
          ? h(CreateDialog, {
              categories: board.categories || [],
              onClose: () => setCreating(false),
              onCreated: () => {
                setCreating(false)
                flash(t('saved'))
                load()
              },
            })
          : null,
      )
    }

    // ------------------------------------------------------------- workbench

    /** Sidebar glyph: a skill book with a spark on the cover. */
    function SkillsIcon({ size }) {
      const px = Number.isFinite(size) ? size : 20
      return h(
        'svg',
        {
          width: px,
          height: px,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H19a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 18.5Z' }),
        h('path', { d: 'M4 18.5A2.5 2.5 0 0 1 6.5 16H20' }),
        h('path', { d: 'm12 6.4.85 2.05L14.9 9.3l-2.05.85L12 12.2l-.85-2.05L9.1 9.3l2.05-.85Z' }),
      )
    }

    // ------------------------------------------------------------- @ skill

    /**
     * Rows for the composer's `@` menu. Cached briefly: the menu re-queries on
     * every keystroke and the skill list only changes when the page writes.
     */
    let mentionCache = { at: 0, rows: [] }

    async function mentionRows() {
      if (mentionCache.rows.length > 0 && Date.now() - mentionCache.at < 15000) return mentionCache.rows
      try {
        const board = await request('')
        const rows = (board.skills || [])
          .filter((skill) => skill && skill.userInvocable !== false && !skill.frontmatterIssue)
          .map((skill) => ({
            name: String(skill.name || ''),
            description: String(skill.description || skill.whenToUse || ''),
            category: String(skill.category || ''),
            tags: Array.isArray(skill.tags) ? skill.tags.map(String) : [],
          }))
          .filter((row) => row.name !== '')
        mentionCache = { at: Date.now(), rows }
        return rows
      } catch {
        // A stale list still beats an empty menu; the page reports the real error.
        return mentionCache.rows
      }
    }

    function clampText(value, limit) {
      const text = String(value || '').replace(/\s+/g, ' ').trim()
      return text.length > limit ? `${text.slice(0, limit - 1)}…` : text
    }

    function skillMentions(rows, query) {
      const needle = String(query || '').trim().toLowerCase()
      const matches = []
      const seen = new Set()
      for (const row of rows) {
        const name = String(row.name || '').toLowerCase()
        const haystack = [row.name, row.description, row.category, ...row.tags].join('\n').toLowerCase()
        // Tiered relevance: exact name > name prefix > name substring > any text.
        let rank
        if (needle === '') rank = 0
        else if (name === needle) rank = 0
        else if (name.startsWith(needle)) rank = 1
        else if (name.includes(needle)) rank = 2
        else if (haystack.includes(needle)) rank = 3
        else continue
        // Duplicate display names (double-imported skills) would show twice.
        const key = name || haystack.slice(0, 40)
        if (seen.has(key)) continue
        seen.add(key)
        matches.push({ row, rank })
      }
      matches.sort((a, b) => a.rank - b.rank || a.row.name.localeCompare(b.row.name))
      return matches.slice(0, 12).map(({ row }) => ({
        name: row.name,
        description: clampText(row.description, 70),
        section: t('mentionSection'),
        value: row.name,
      }))
    }

    function registerSkillMentions(ctx) {
      // The composer's trigger service may publish before or after this plugin, and it is
      // not part of the catalogued Client services. Poll for it instead of declaring a
      // dependency: an unresolved inject would leave this entry pending forever, which the
      // Client graph reports as a startup failure.
      let settled = false
      const note = (state) => {
        try {
          const host = globalThis
          if (!host.__dshSkillLibrary) host.__dshSkillLibrary = {}
          host.__dshSkillLibrary.mention = state
        } catch (error) {
          /* diagnostics are optional */
        }
      }
      note('waiting')
      const later = (fn, ms) => {
        const timer = typeof globalThis.setTimeout === 'function' ? globalThis.setTimeout : null
        if (timer) timer(fn, ms)
      }
      const register = () => {
        if (settled) return true
        let triggers = null
        try {
          triggers = ctx.get('inputTriggers')
        } catch (error) {
          note('get-failed: ' + String((error && error.message) || error))
          triggers = null
        }
        if (!triggers || typeof triggers.registerSource !== 'function') return false
        try {
          ctx.effect(
            () =>
              triggers.registerSource({
                trigger: '@',
                name: 'skill',
                showGroupTitle: true,
                async candidates(_session, options) {
                  const input = options || {}
                  if (input.signal && input.signal.aborted) return []
                  const rows = await mentionRows()
                  return skillMentions(rows, input.query)
                },
                onPick(event) {
                  const name = event && event.candidate && event.candidate.value
                  if (!name) return undefined
                  return { text: t('mentionInsert').replace('{name}', String(name)) }
                },
              }),
            'dsh-skill-library: @ skill source',
          )
        } catch (error) {
          // Never let an optional menu break the workspace page.
          note('register-failed: ' + String((error && error.message) || error))
          console.warn('[dsh-skill-library] @ skill source was not registered:', error)
        }
        settled = true
        note('registered:skill')
        return true
      }
      if (register()) return
      const delays = [150, 500, 1200, 2500, 5000, 9000]
      const tick = (index) => {
        if (register()) return
        if (index >= delays.length) {
          note('service-missing')
          console.warn('[dsh-skill-library] inputTriggers never appeared; the @ skill group stays off')
          return
        }
        later(() => tick(index + 1), delays[index])
      }
      later(() => tick(0), delays[0])
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: 'skill-library',
              order: 9,
              label: () => t('navTitle'),
            },
            (props) => h(SkillsIcon, { size: props && Number.isFinite(props.size) ? props.size : 20 }),
          ),
        )
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: 'skill-library' }, () => h(Panel)),
        )
        // The @ menu is optional: registering it must never cost us the page itself.
        try {
          registerSkillMentions(ctx)
        } catch (error) {
          console.warn('[dsh-skill-library] @ skill menu skipped:', error)
        }
      },
    }
  },
})