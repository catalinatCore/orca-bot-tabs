# Bot Tabs（`catcloud-bot-tabs`）

Orca 右侧栏插件：把每个 Bot 挤在顶部标签栏里的对话 Tab（`AI...` / `Na...`）竖排成一列完整标题，
可拖拽排序，带待拍板 / 未读 / 运行中 / 子 Worker / 失败角标；点开就地看最新回复、批复 `Needs you`
事项、快捷回复，一键跳转聚焦到对应 Tab。同一份聚合数据还会原子写成全局快照，供 Workflow 统筹。

自用、零外部依赖、无构建步骤（Orca 加载时转译 `.ts`）。

## 功能

- **Bot 切换条**：所有 Bot + 「全站待办」胶囊；红底数字 = 待拍板数，橙色数字 = 未读 Tab 数。
  首次默认选 `Bot CTO`，之后记住上次的选择。
- **工具栏**：搜索（标题 / 最新消息 / 事项标题与摘要实时过滤，同时搜最近历史对话）、
  `手动序` ↔ `待办优先` 排序切换、刷新按钮与上次更新时间、数据源出错时的 `⚠N`（悬停看详情）。
- **分区列表**：`置顶` → `活跃 Tab` → 可折叠 `自动化 / 已折叠` → 可展开 `最近历史对话`（最多 25 条）。
  - 活跃 Tab = Home ∪ 当前挂在 Tab 栏且 listed 的对话 ∪ 挂着 `needs_you` 的未关闭对话；
    子会话（`parentPaneKey` / `children`）与已关闭对话不显示。
  - 自动化 Tab（只看标题：含 `固定·勿关` 或匹配 `run <数字>`；不看事项的 `chat.kind`，因为 Orca 会把跑过自动化的普通项目 Tab 也标成 automation）默认收进折叠区；
    一旦出现待拍板或失败会自动浮到活跃区。每张卡片的 `▾ / ▴` 可手动折叠 / 移出折叠区，`☆` 置顶。
- **拖拽排序**：按住 `⋮⋮` 拖动，蓝色插入线指示位置，松手即按 Bot 持久化；仅同一分区内、`手动序` 模式下可拖。
  新出现的 Tab 追加在已排序 Tab 之后，列表不会乱跳。
- **内联抽屉**（点击卡片标题或第二行）：
  - 每条 `Needs you`：`#编号` + 标题、PR / Linear 链接、问题正文（简洁 Markdown）、决策选项（`推荐` 高亮）、
    选填补充说明，点 **确认发送** 才会发出（防手滑），发送后显示回执。
  - `Tab 最新回复`（超长默认折叠，可「展开全文」），折叠的 `最近输入 / 触发消息`。
  - 快捷回复：`收到` / `放行` / `先看细节` / `继续推进` 填入输入框，`⌘/Ctrl+Enter` 或「发送」发出；
    「跳转 Tab ↗」；未读时「标为已阅」。
- **状态栏**：`待拍板 N · 未读 M`（有待拍板红色、仅未读橙色），点击精确打开本插件面板（`orca plugin open <pluginKey> --panel tabs`，pluginKey 从 `orca plugin list` 匹配 `.catcloud-bot-tabs` 并缓存，找不到用 `local.catcloud-bot-tabs`）。
  因为有状态栏项，插件启用期间 worker 常驻轮询。

## 动作与安全边界

| 面板动作 | Worker 实际执行 |
| --- | --- |
| 跳转 `↗` | `orca bot chats open <chatId> --bot <bot> --focus --json`，并记录已阅 / 最近聚焦 |
| 快捷回复 | `orca agent send --id orca_session_id:<chatId> --text <text> --json`（清控制字符、非空校验、同一 Tab 防重入） |
| 确认发送（批复） | 先 `orca bot item show <n> --json` 乐观锁：仍是 `needs_you` 且 `question.eventId` 一致才发；同一 `(编号, eventId)` 只发一次 |
| 标为已阅 | 只记在本插件里；该 Tab 之后有更新的活动时间会重新亮起 |

所有 CLI 调用都用 `execFile`（不经 shell），最多 4 个并发、单次 20s 超时；任一数据源失败只记进 `errors`，其余照常展示。
面板渲染只用 `textContent`，外链只放行 `http(s)://` 并经 `orca.shell.openExternal` 打开。

CLI 查找顺序：`$ORCA_CLI_COMMAND` → `/Applications/Orca.app/Contents/Resources/bin/orca` →
`process.resourcesPath/bin/orca` → `/opt/homebrew/bin/orca` → `/usr/local/bin/orca` → `~/.local/bin/orca` → `orca`。

## 设置（Settings → Plugins → Bot Tabs）

- `pollIntervalSeconds`（默认 15）：后台轮询间隔；`agent.status.changed` / `workspace.changed` 另有 500ms 防抖刷新。
- `collapseAutomations`（默认 开）：自动化 Tab 默认折叠。
- `writeGlobalSnapshot`（默认 开）：每次刷新后写全局快照。

命令面板：`Bot Tabs: 立即刷新`、`Bot Tabs: 打开面板`（即使右侧栏正显示别的面板，也只切到本面板，不会关掉右侧栏）。

## Workflow 全局快照

路径：`~/.local/state/orca-bot-tabs/snapshot.json`（先写同目录临时文件再 `rename`，不会读到半截）。

```jsonc
{
  "version": 1,
  "generatedAt": "2026-12-12T09:00:00.000Z",
  "summary": { "totalBots": 5, "totalNeedsYou": 2, "totalUnread": 11, "totalWorking": 1, "totalActiveWorkers": 1, "totalFailed": 1 },
  "bots": [
    {
      "id": "…", "name": "Bot CTO", "agent": "antigravity",
      "needsYouCount": 2, "unreadCount": 9, "workingCount": 0, "activeWorkers": 0, "failedCount": 0,
      "tabs": [{ "chatId": "…", "title": "Online", "home": false, "automation": true, "mounted": true, "state": "done",
                 "unread": true, "working": false, "failed": false, "openItemsCount": 4, "activeWorkers": 0,
                 "lastAsked": "…(≤280 字)", "lastSaid": "…(≤280 字)",
                 "needsYouItems": [{ "number": 496, "title": "…", "version": 11, "eventId": "e9557", "gist": "…", "decisions": [ … ], "links": ["https://…"] }] }],
      "recentHistory": [{ "chatId": "…", "title": "…", "lastActivityAt": 0, "lastSaid": "…(≤160 字)" }]
    }
  ],
  "errors": []
}
```

不依赖插件、直接用 Node（≥ 22.18，原生去类型）只读导出：

```sh
node src/export-snapshot.ts            # 打印快照 JSON
node src/export-snapshot.ts --write    # 同时写入 ~/.local/state/orca-bot-tabs/snapshot.json
node src/export-snapshot.ts --file /tmp/s.json
```

脚本里复用：`import { exportSnapshot } from './src/export-snapshot.ts'`，或 `collectBoard()`（`src/collector.ts`）
拿完整数据。导出只调用只读命令（`bot list` / `bot chats` / `bot item list` / `worktree ps` / `orchestration worker-list`）。

## 代码结构

- `src/cli.ts`：CLI 查找、`execFile` 并发与超时、`--json` 信封解析；测试用 `setOrcaRunner` 替换。
- `src/collector.ts`：`collectRaw()` 读取各数据源；`aggregate()` 纯函数做活跃 Tab 筛选、事项归属（关闭 / 非活跃对话的事项归到 Home）、子会话排除、Worker 计数。
- `src/snapshot.ts`：快照裁剪与原子写入；`src/export-snapshot.ts`：Node 只读导出入口。
- `src/model.ts`：面板与 worker 共用的偏好、排序、折叠、已阅、批复正文等纯函数。
- `src/worker.ts`：轮询 / 事件防抖刷新、状态栏、`orca.panels.handle` 各动作、`board.changed` 推送。
- `panel/index.ts`、`panel/style.ts`、`panel/markdown.ts`：HTML 面板（`--orca-*` 主题变量，280–420px 窄栏）。

## 本地加载与开发

```sh
orca plugin validate . --json        # 0 errors / 0 warnings
orca plugin test . --json            # src/*.test.ts（CLI 全部用 fake，不会发消息）
npx -p typescript@5 tsc -p .         # 可选：类型检查（先跑一次 orca plugin types .）
orca plugin dev watch .              # 载入 Orca（首次需在提示中批准权限），Ctrl-C 卸载
orca plugin open local.catcloud-bot-tabs --panel tabs
```

本地文件夹加载时插件 key 为 `local.catcloud-bot-tabs`。
