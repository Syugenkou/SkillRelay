# SkillRelay

**个人 AI 技能库 · 双向同步 · 自动评估 · 中英语义查重 · 可撤回精简**

同一条技能在几个工具里各存一份。一个版本补上了“导出前保留原图”，另一个还在覆盖原件。SkillRelay 把分散的技能列在一起，支持双向同步，并用同一道任务检验精简后有没有丢掉重要的规则。

[English guide](docs/english.md)　·　[双向同步示例](docs/walkthrough.md#sync)

[Windows x64 离线包](https://github.com/Syugenkou/SkillRelay/releases/latest/download/SkillRelay-Windows-x64.zip)　·　[图文教程](https://github.com/Syugenkou/SkillRelay/blob/main/docs/walkthrough.md)　·　[添加更多来源](docs/sources.md)　·　[设计参考和依赖](NOTICE.md)　·　[商用授权](LICENSE)

![SkillRelay](docs/cover.jpg)

## 一次启动

下载 **SkillRelay-Windows-x64.zip**，完整解压到普通用户可写的短路径，双击 **Start.cmd**。GitHub 自动生成的 Source code 不含运行时。

程序自动安装到当前用户的 `%USERPROFILE%\.skillrelay`，检测常用技能目录，完成格式检查与本地语义查重，并打开个人技能库报告。未发现技能时，自动展示使用虚构数据的示例库。再次运行会刷新报告，不需要选择客户端或逐个添加目录。

默认尝试注册 **SkillRelay - Local scan**，每周五 14:00 以当前登录用户身份执行本机扫描。系统策略不允许时，仍可双击刷新。可在任务计划程序中禁用，重复启动不会重新开启被禁用的任务。扫描不修改技能，不上传内容，不消耗模型额度。

无需先配置 MCP。仅在需要调用外部模型、双向写入、跨设备备份或增加非标准目录时，按下方说明完成对应接入。周评估和本机扫描是两个独立任务。

## Codex 云端

从 Windows 发行包双击 **Cloud.cmd** 可启用个人技能库同步。首次需配置 GitHub 登录，并把专用私库接入个人云环境。通过筛选的 Markdown 明文存储在私库，支持普通文档的双向更新。云任务按启动技能提交脱敏经验，本机独立复验后才生效。[配置、范围与冲突处理](docs/cloud.md)

## 技能生命周期

- **候选** · [在两次独立会话验证后再确认写入](docs/learning.md)。先查已有技能，避免同一经验变成多条规则。
- **同步** · [运行本机双向同步](docs/integration.md#先同步本机技能)时，Codex 和 Antigravity 之间单侧更新会传到另一端。同一文件两端修改有冲突时保留两份，文件名写入 `conflicts.json`。其他来源只读。
- **评估** · [启用每周评估和协作桥](docs/integration.md)。比较停用、原版、精简候选的逐项表现，记录失效引用、语义重复和回归。语义接近只提供检查线索。
- **精简** · [查看复核、结构整理和撤回](docs/maintenance.md)。内置联审使用 Codex 与 Antigravity。指定专家缺席、意见不一致或验收退步时保留原文。通过后自动改动只限相邻原样重复普通段落和冗余空行。合并、拆分、归档先预览再确认。
- **迁移** · [可选私库加密同步](cloud/README.md)。另建个人数据私库，恢复密钥分开保存。原机的撤回备份不会随技能同步。

本地清单和查重支持多个来源。两个受管目录可经独立私库与 Codex 云任务交换可移植文档。支持 stdio MCP 的其他客户端可接入同一个检索服务。新客户端的会话格式、自动写回与评审能力需单独适配。

## 扩展能力 · 共享记忆与路由

| 工具 | 返回内容 |
| --- | --- |
| `memory_semantic` | 按来源均衡取近期最多 200 条消息，默认查用户消息。返回命中位置、来源、时间和相似度 |
| `memory_context` | 按上一步的 thread 和 index 取回原文和有限范围的相邻内容 |
| `memory_search` | 按关键词、时间和角色查找，可查更早的记录。会返回摘录 |
| `memory_skills` 和 `memory_route` | 查看个人技能和推荐分工，路由建议不会直接启动助手 |

向量推理在 CPU 上执行。短查询、否定词和数字可能造成误匹配。请核对来源并确认当前要求。检索服务不会替用户导出文件，也不会自动给每个新对话注入所有历史。

## 数据范围

MCP 接入后，服务可在本机索引支持的 Codex、Antigravity 和 AionUi 对话及笔记。请仅向可信客户端开放。语义检索的定位和原文读取是两个工具调用，客户端可连续调用。查询结果可能进入客户端使用的云端模型。技能扫描会写入本机报告，历史回放只在已有索引上提取限定词表的抽象用例。报告、密钥、备份和个人技能都不应上传到本项目。

## 构建与测试

用 Python 3.11+ 运行 `python build.py`。构建器从官方源和模型仓库下载锁定文件并核对 SHA-256。输出在 dist 目录。Windows 下可用 `pwsh -File tests/smoke.ps1` 检验解压、虚构检索和隔离安装。桥接器测试使用 Node.js 24 执行 `node --test runtime/bridge/test.cjs`。可选同步模拟测试见 cloud/test.ps1。

## 授权与参考

源码公开，原创部分供非商业使用。**商业使用须事先取得作者书面许可。** 请查阅 [LICENSE](LICENSE)。可在 [Issues](https://github.com/Syugenkou/SkillRelay/issues) 提交授权意向，请勿公开敏感资料。

设计参考 ThreadKeeper、Hermes Agent 和 MCP-SKILL-RULES。实际组件包括多语言 MiniLM、ONNX Runtime、Codex 技能校验器及 codex-app-server-mcp。具体用途与第三方许可见 [NOTICE](NOTICE.md)。
