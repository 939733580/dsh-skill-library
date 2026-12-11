# dsh-skill-library

**技能库管理台** for DeepSeek Harness — 把本地技能目录变成一个真正能用的管理工作台：分组、搜索、编辑、导入、回收站，并在输入框用 `@` 直接调用技能。

> 技能库管理台：分组搜索、编辑内容、开关调用权限、文件/ZIP/Git 导入、删除进回收站可恢复，输入框 @ 直接唤起技能。

![技能管理页面](assets/screenshot-1.png)

| 技能编辑页 | 输入框 `@` 技能 |
| --- | --- |
| ![技能编辑页](assets/screenshot-2.png) | ![输入框 @ 技能](assets/screenshot-3.png) |

## 能力

侧边栏「工作台」里的 **技能管理** 页面（`sidebar.panellist`，顺序 9；页面在 `main`），四个页签：

| 页签 | 作用 |
| --- | --- |
| **技能** | 左侧列表支持搜索 + 分组筛选；右侧是技能详情：开关「模型可调用 / 用户可调用」（改写 SKILL.md frontmatter）、选择分组、编辑标签、浏览并原地编辑技能里的任意文本文件（`SKILL.md`、引用文档、脚本）、改名、移入回收站。 |
| **导入** | 四种来源：散文件 / ZIP / Git 仓库（`owner/repo`、`https://…`、可带 `#ref`）/ 本机文件夹或单个 `.md` 文件。技能目录以 `SKILL.md` 为准；没有 `SKILL.md` 时，松散的 `.md` 文件会被当作独立技能导入（缺 frontmatter 的会自动补上 `name`/`description`）。按下「导入」前什么都不写：预览会逐个比对，标出 `new`、`identical`、`名字已存在` 以及变更/缺失文件；每个候选项可选 **跳过 / 覆盖 / 改名**（`name-2`、`name-3`…），落地到新文件夹时会同步改写 frontmatter 里的 `name`。 |
| **回收站** | 删除的技能停在这里，可恢复到原文件夹，或彻底清除。 |
| **设置** | 覆盖技能目录（留空 = `$DSH_HOME/skills`）、编辑分组列表、查看每个技能的调用次数与最近使用时间（来自 `skill` 工具的结果）。 |

## 在输入框里调用技能

插件注册了一个 `@` 来源（`inputTriggers.registerSource`，来源名 `skill`）。在输入框敲 `@`，菜单里会出现 **技能** 分组，列出所有 frontmatter 合法、且 `user-invocable` 不为 `false` 的技能；继续输入会按名称、描述、分组、标签过滤，名称前缀命中优先。选中后会在草稿里插入一条点名技能的指令（`使用技能 <name> ` / `Use skill <name> `），让智能体这一轮精确加载该技能，而不是从目录里猜。

该来源是可选的：运行时若没有 `inputTriggers`，注册会静默跳过，面板照常工作。

## 两个调用开关

`SKILL.md` frontmatter 的两个键决定技能被谁看见：

| 字段 | 默认 | 控制谁 |
| --- | --- | --- |
| `model-invocable` | `true` | **模型**：是否进入给模型看的技能目录，模型可据此自动调用 |
| `user-invocable` | `true` | **用户**：是否出现在面向人的调用入口（如 `/技能名`） |

都设为 `false` 时，技能只留给宿主内部可信代码通过 `ctx.skills.get()` 调用。面板里的两个开关就是改写这两个键，切换后立即生效。

## 行为说明

- **偏好只存一处。** 分组、标签、导入来源存在 `$DSH_HOME/storages/dsh-skill-library/state.json`，调用统计追加到同目录 `usage.jsonl`。除了你手动编辑的 SKILL.md，不往技能目录里写任何东西。
- **回收站而不是 `rm`。** 删除会把文件夹移到 `…/dsh-skill-library/trash/<id>/` 并记录一条状态；恢复时按删除时记录的名字移回。
- **统计是被动的。** 只监听 `tools/result` 里 `skill` 工具的结果，从不包装或替换 `skill` 工具，不改变智能体侧行为。
- **扫描告警不阻塞。** frontmatter 缺失或使用旧键的技能会带告警徽章出现在列表和告警条里，仍可打开并修正。
- **零运行时依赖。** ZIP / tar.gz 用 `node:zlib` 解析；Git 优先用本机 `git`，没有则退回 HTTP archive 接口。

## HTTP 路由

所有路由挂在前缀 `/dsh-skill-library` 下，由插件通过 `ctx.inject(['webServer','connection'])` 提供（并有 `connection.fetch` 兜底）。JSON 进、JSON 出；失败返回 `{ "ok": false, "error": { code, message } }`。

`GET /`（看板）、`GET /skill`、`POST /skill/write|/skill/create|/skill/rename|/skill/toggle|/skill/meta|/skill/trash`、`POST /import/preview|/import/commit`、`GET /trash`、`POST /trash/restore|/trash/purge`、`POST /categories/save`、`GET /settings`、`POST /settings/save`、`GET /usage`、`POST /usage/clear`。

## 安装

```bash
# 在 DSH profile 中安装（本地开发包或 npm 包）
plugin_manager install_bundle <本目录路径或包名>
```

安装后重启/刷新界面，侧边栏「工作台」下会出现 **技能管理**。

## 目录结构

```
index.js              plugin entry: state store, usage ledger, HTTP API
cordis.patch.yml      inserts the plugin into a profile
client.js             browser half (React page in the sidebar workbench + `@` skill source)
icon.svg              36×36 mark
locale/{zh,en}.json   plugin title & description
src/library.js        skill scanning, frontmatter, file I/O, trash
src/importers.js      upload / ZIP / tar.gz / git / folder readers, plan & run import
src/store.js          state.json store with atomic writes
src/ledger.js         usage.jsonl reader/writer
src/web-api.js        routes, validation, error mapping
test/smoke.mjs        drives the API against a throwaway $DSH_HOME
test/render-check.mjs renders every tab with a React stand-in (no browser)
test/zip-check.mjs    reads a real .zip and shows the grouped candidates
```

开发自检：`node test/smoke.mjs`、`node test/render-check.mjs`，失败即非零退出；测试目录不随包发布。

## License

MIT