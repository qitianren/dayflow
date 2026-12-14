# Dayflow

在 Windows 上本地运行的个人工作与生活管理应用。浏览器连接本机服务，SQLite 和附件保存在当前电脑。日常使用无需联网或登录。

九个页面涵盖首页总览、今日计划、便签、开发工作、健身计划、饮食计划、游戏娱乐、今日总结及数据与设置。详见[使用说明](使用说明.md)。

## 1.1.1 常用操作

- Alt + N 打开快速新增，输入计划后按 Enter 保存，Shift + Enter 编辑详情。
- Ctrl + K 搜索记录或页面，方向键选择，Enter 打开。
- 首页查看本周安排，点击任务行的播放按钮直接开始专注。
- 自动保存失败时，请保持标签页打开。恢复连接后点「重新保存」，也可先导出未保存内容。

## 架构与维护

[架构说明](ARCHITECTURE.md) 介绍浏览器与本机服务之间的数据流、事务边界、结算规则，以及新功能应该放在哪里。

## 从源码运行

已在 Windows x64、Node.js 24.16 和 Microsoft Edge 上验证。首次安装开发依赖需要访问 npm 仓库或使用本地缓存。在项目根目录打开 PowerShell。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd start
```

如果只想试用源码，可以在启动前为当前 PowerShell 会话设置独立的数据目录。

```powershell
$env:DAYFLOW_HOME = Join-Path $env:LOCALAPPDATA 'Dayflow-Dev'
```

## 测试与离线打包

先完成界面构建。自动测试在隔离目录中运行，浏览器测试需要本机安装 Edge。

```powershell
New-Item -ItemType Directory -Force -Path output,tmp | Out-Null
npm.cmd test
node pack.mjs
node tests/packed.mjs
```

生成的 Windows 离线包在 `output` 目录。全部解压后双击 `启动 Dayflow.cmd`。源码仓库不保存构建产物、依赖目录和 Node.js 可执行文件。

## 版本与个人数据

主分支为 `main`，首个版本标签为 `v1.0.0`。Git 仅管理程序版本。个人数据默认保存在 `%LOCALAPPDATA%\Dayflow`，请通过「数据与设置 → 备份与恢复」单独保存完整备份。请勿提交数据库、附件、导出记录、访问凭据或备份包。
