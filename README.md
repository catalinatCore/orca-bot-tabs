# Bot Tabs (`catalinatCore.bot-tabs`)

A quiet, monochrome right-sidebar manager for [Orca](https://github.com/stablyai/orca) Bot tabs — designed for managing dozens of concurrent Bot chat tabs cleanly across local and paired remote Orca servers.

一个克制、极简黑白灰风格的 Orca 右侧栏 Bot Tab 管理器：自定义分组与图标配色、跨组拖拽排序、最近活跃筛选、内联消息预览与一键批复确认、支持本地与配对远端服务器。

## Features / 核心功能

- **Vertical Bot Tab List（竖排完整标题）**：完整展示每个 Bot 的活跃对话标题与精华摘要，支持跨全部 Bot 一屏总览与「舒适 / 紧凑」双密度切换。
- **Custom Groups + Icon & Soft Color（自定义分组 + 图标与柔和配色）**：支持新建、重命名、上下排序和删除自定义分组（删组后成员自动退回「默认」）；每个分组可自选 13 个线性 SVG 小图标和 7 种低饱和度标题色，Tab 列表本体保持纯净黑白灰。
- **Cross-Group Drag & Drop（组内与跨组拖拽）**：按住左侧 `⋮⋮` 拖动手柄即可组内排序或跨组拖入任意分组，顺序持久化保存。
- **Recent-Active Filter（最近活跃筛选）**：按最近活跃时间倒序，支持 `1 小时内` / `3 小时内` / `今天` 时间窗（正在运行或带活跃子 Worker 的 Tab 始终保留），快速筛出正在推进的会话。
- **Inline Preview, Confirm & Jump（内联预览、确认与跳转）**：
  - 点击 Tab 展开抽屉即可查看最新回复与 `Needs you` 决策卡，选好选项直接「确认并发送」（带乐观锁防重检查）；
  - 支持一键快捷回复（`orca agent send`）、本面板「标为已阅」，以及点 `↗` 聚焦原 Tab（`orca bot chats open --focus`）。
- **Paired Server Support（自动适配配对服务器）**：自动读取 `orca bot list` 返回的 `server.on`，跨机使用时自动透传 `--environment`。
- **Optional Snapshot Export（可选本地状态快照）**：默认将聚合状态原子写入 `~/.local/state/orca-bot-tabs/snapshot.json`，方便外部自动化读取（可在 Settings → Plugins 关闭）。

## Install / 安装

```bash
orca plugin install catalinatCore/orca-bot-tabs
```

首次安装会展示权限清单与审批指纹，按提示带 `--approve <fingerprint>` 再跑一次即可启用。后续升级：

```bash
orca plugin update catalinatcore.bot-tabs
```

## Development / 本地开发与验证

```bash
orca plugin validate . --json
orca plugin test . --json
node src/export-snapshot.ts          # 只读打印聚合快照
orca plugin dev load . --json        # 本地开发加载
```

## Permissions / 权限说明

- `execution: trusted-worker`：在独立 Node 进程中调用本机 `orca` CLI 读取 Bot/对话/事项状态并执行用户触发的跳转与回复。
- `storage:own`、`settings:own`、`agent:read`、`workspace:read`：保存分组排序与设置、监听 Agent 与工作区变化以防抖刷新。

## License

MIT
