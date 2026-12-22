# SkillRelay

**在 Antigravity 中查找 Codex 里做过的决定，也可以反过来。** Windows x64 · 本地中英检索 · MCP

同一个项目的文件可以共享，讨论过的限制却分散在各自的聊天记录里。假设设计师昨天在 Codex 里写过 “Hold images 07 and 12 until approved.” 今天在另一个助手里问「哪两张还不能发」，SkillRelay 可以帮助助手找到那段记录，再按位置核对原话。

[下载 Windows x64 离线包](https://github.com/Syugenkou/SkillRelay/releases/latest/download/SkillRelay-Windows-x64.zip)　·　[图文教程](https://github.com/Syugenkou/SkillRelay/blob/main/docs/walkthrough.md)　·　[接入助手](docs/integration.md)　·　[换机与恢复](cloud/README.md)

## 先试一下

1. 从 Releases 下载 `SkillRelay-Windows-x64.zip`，完整解压到普通用户可写的短路径。请使用包含运行时的发布包。GitHub 自动生成的 Source code 仅含源码。
2. 双击 **Start.cmd**，输入 **1**，按回车。示例查询「恢复项目设置」应将 “Restore the previous project settings.” 排在 “Write a newsletter.” 前面。再输入「写一份简报」观察排序变化。按回车返回。
3. 输入 **2** 安装到 `%USERPROFILE%\.skillrelay`。程序生成当前用户专属的密钥和设备标识。已有目录会保留。输入 **3** 扫描双端个人技能，报告用记事本打开。未安装任何技能时显示 0 项。
4. 要在真实对话里使用，按[接入指南](docs/integration.md)显式注册本机记忆服务。演示、安装、技能扫描均不会代你注册 MCP、启用定时任务或绑定云端。

## 检索的两步

| 工具 | 返回内容 |
| --- | --- |
| `memory_semantic` | 按来源均衡取近期最多 200 条消息，默认查用户消息。返回命中位置、来源、时间和相似度 |
| `memory_context` | 按上一步的 thread 和 index 取回原文和有限范围的相邻内容 |
| `memory_search` | 按关键词、时间和角色查找，可查更早的记录。会返回摘录 |
| `memory_skills` 和 `memory_route` | 查看个人技能和推荐分工，路由建议不会直接启动助手 |

向量推理在 CPU 上执行。短查询、否定词和数字可能造成误匹配。请核对来源并确认当前要求。检索服务不会替用户导出文件，也不会自动给每个新对话注入所有历史。

## 从对话到可维护的技能

- [技能学习](docs/learning.md)记录候选，在不同会话分别验证后再确认。内置重复检查和撤回入口。
- [维护与回归](docs/maintenance.md)比较同一任务在停用、原版和精简候选三种情况下的逐项表现。扫描只提供线索，联合评估另外启用。合并、拆分和归档要求预览、复核和明确确认。
- [双向协作与周评估](docs/integration.md)需自行安装、登录相应客户端并配置桥接器。客户端版本、模型和额度会影响可用性。指定专家不可用时保留原文。
- [私库备份](cloud/README.md)使用另建的个人私有仓库。普通备份只同步技能，备份对话需另外选择。恢复密钥另行保管。

## 数据范围

MCP 接入后，服务可在本机索引支持的 Codex、Antigravity 和 AionUi 对话及笔记。请仅向可信客户端开放。语义检索的定位和原文读取是两个工具调用，客户端可连续调用。查询结果可能进入客户端使用的云端模型。技能扫描会写入本机报告，历史回放只在已有索引上提取限定词表的抽象用例。报告、密钥、备份和个人技能都不应上传到本项目。

## 构建与测试

用 Python 3.11+ 运行 `python build.py`。构建器从官方源和模型仓库下载锁定文件并核对 SHA-256。输出在 dist 目录。Windows 下可用 `pwsh -File tests/smoke.ps1` 检验解压、虚构检索和隔离安装。桥接器测试使用 Node.js 24 执行 `node --test runtime/bridge/test.cjs`。可选同步模拟测试见 cloud/test.ps1。

这是独立项目，不附带任何客户端、订阅、个人技能或私人资料。依赖和上游说明见 [NOTICE](NOTICE.md)。
