# Dayflow 架构与维护

Dayflow 是单机应用。浏览器负责交互，本机 Node.js 进程负责保存、备份和定时任务。服务只监听回环地址。多个标签页共用同一份 SQLite 数据，每个标签页独立管理未提交的编辑。

## 从一次便签编辑看数据流

1. 页面用 [useDraft](client/useDraft.js) 暂存输入。编辑未写入时，[useWorkspace](client/useWorkspace.js) 保留重试入口，切换页面后仍可继续处理。刷新或关闭会丢失未写入的内存内容。
2. [connection.mjs](client/connection.mjs) 发送保存请求。遇到传输错误，只自动重试带请求键的保存，且复用同一键。备份、恢复和退出等操作不自动重放。
3. [http.mjs](local/http.mjs) 校验请求来源、凭据、请求体大小和格式。[service.mjs](local/service.mjs) 在接收完请求后核对数据集、锁定状态并执行操作。恢复数据后重新建立访问保护。
4. [Store.commit](local/db.mjs) 在同一事务内处理请求去重、版本检查、通用记录、专用表、附件引用与变更日志。[projections.mjs](local/projections.mjs) 中的便签写入器保留旧版本。任一步失败都会回滚该批写入。
5. 保存响应和服务端事件共同推动标签页更新。[sync.mjs](client/sync.mjs) 决定使用增量、忽略过期响应或重新拉取完整状态。[records.mjs](client/records.mjs) 按模块和日期建立查询索引。首页、计划和复盘通过同一份记录联动。

## 三种同步标识

| 字段 | 作用 | 变化时的处理 |
| --- | --- | --- |
| epoch | 当前数据集 | 恢复、重置后，旧页面不能继续向新数据集提交旧记录 |
| policy | 访问策略版本 | 锁定、解锁或修改保护设置后更新，旧策略响应不能覆盖新状态 |
| seq | 数据集内的变更序号 | 连续且未锁定时可增量读取。超出服务端保留的增量窗口、策略变化或缺少基准时读取完整状态 |

单条记录还有自己的 `rev`，用于识别并发编辑。请求键用于识别重复请求。两者解决不同的问题。

## 修改功能时从哪里入手

| 需求 | 入口和约束 |
| --- | --- |
| 调整凌晨结算或重复规则 | [settlement.mjs](domain/settlement.mjs) 接收记录、时刻和 ID 生成函数，返回一批待写记录。日期、重复槽位和冲突计算与页面共用 [shared.mjs](shared.mjs)。规则层不依赖 React、SQLite 或进程定时器。 |
| 修改后台运行行为 | [background.mjs](local/background.mjs) 管理到期唤醒、检查点、自动备份与通知。[server.mjs](server.mjs) 负责端口、实例复用、启动与退出。恢复后要通过当前数据集访问存储。 |
| 增加记录类型 | 在 [db.mjs](local/db.mjs) 登记类型和校验规则。需要专用表时在 [projections.mjs](local/projections.mjs) 增加写入器，复用现有事务。涉及结构变化时先设计旧库升级与备份恢复测试。 |
| 增加编辑器能力 | 共享预览使用 [Markdown.jsx](client/Markdown.jsx)。体积大的组件在 [optional.jsx](client/editor/optional.jsx) 延迟导入，并保留可用的文本回退。避免从便签页面反向导入通用工具。 |
| 新增本机运行文件 | 在 [pack.mjs](pack.mjs) 的明确清单中加入服务端依赖。前端分包由 Vite 构建并随 dist/assets 一并交付。 |

## 验证

核心规则测试仅需要 Node.js，可直接运行 `node --test tests/architecture.test.mjs`。完整验收需要本机 Edge 和已安装的开发依赖。在项目根目录打开一个新的 PowerShell 会话，使用独立输出目录避免覆盖正式版文件。

```powershell
New-Item -ItemType Directory -Force -Path tmp | Out-Null
npm.cmd run build
npm.cmd test
$env:DAYFLOW_OUTPUT = 'tmp/architecture-zip'
node pack.mjs
node tests/packed.mjs
```

离线包测试会解压到独立中文路径，移除测试进程 PATH 中的全局 Node，验证重复启动、重启读取、代码高亮、公式和富文本，并检查是否存在外部浏览器请求。
