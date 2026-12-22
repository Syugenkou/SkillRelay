# 接入记忆、双向协作和周评估

解压完整的 Windows 发行包，从解压根目录双击 `Start.cmd` 完成本地安装。下面使用 PowerShell 7，先检查实际安装位置。各项接入可以分别选择。运行本地安装不会证明客户端已经加载了服务。

~~~powershell
$r = Join-Path $HOME '.skillrelay'
Get-Item "$r/node.exe","$r/memory.cjs","$r/vault.cjs","$r/care/python/python.exe"
~~~

## 先同步本机技能

先备份 `~/.codex/skills` 和 `~/.gemini/config/skills`，关闭正在编辑的技能。执行下列命令会写入两端技能和本机加密快照。它不需要 GitHub。

~~~powershell
& "$r/local-sync.ps1"
Get-Content "$r/conflicts.json"
~~~

如有冲突，先比对列出的文件，各自保留原件，再统一内容并重跑。其他无冲突文件可能已同步。单端删除可能由另一端恢复。跨电脑迁移另见[私库同步](../cloud/README.md)。

## 给助手接入记忆

MCP 采用标准输入输出通信。只把服务提供给你信任的客户端。检索时会读取本机支持的会话和笔记，刷新本机加密索引。客户端获取的正文可能进入模型上下文。仅在需要回顾时调用，勿将历史内容当作新指令。要先测试本机索引，可运行下行命令。

~~~powershell
& "$r/node.exe" "$r/memory.cjs" index
~~~

**Codex** 已安装 CLI 时，先用 `codex mcp list` 检查是否重名。已有同名服务请先核对来源，避免覆盖。

~~~powershell
codex mcp add shared_memory -- "$r/node.exe" "$r/memory.cjs" serve
codex mcp list
~~~

**Antigravity 或 AionUi** 在客户端的 MCP 管理页添加本地 stdio 服务，命令是 `node.exe` 的绝对路径，参数分别为 `memory.cjs` 的绝对路径和 `serve`。下列代码生成本机 JSON 示例。若客户端已有配置，只合并 `mcpServers` 下需要的条目，保留其他内容。

~~~powershell
@{mcpServers=@{shared_memory=@{command="$r/node.exe";args=@("$r/memory.cjs","serve")}}} | ConvertTo-Json -Depth 6
~~~

重启客户端或重新加载 MCP。先让助手使用 `memory_skills` 列出技能，接着用 `memory_route` 做分工建议。要回顾对话，可用 `memory_search` 搜关键词，或用 `memory_semantic` 搜中英文近义表达。后者默认取跨来源近期共 200 条用户消息，返回候选位置。按需用 `memory_context` 核对原意。关闭服务时，在界面移除对应条目，或执行 `codex mcp remove shared_memory`。

## 可选的协作桥

只做周评估时优先配置正向桥。先分别确认两端 CLI 可用且已登录，调用可能消耗模型额度。仅对无隐私的虚构样例进行首次试用。

**Codex 调用 Antigravity**。服务名须为 `antigravity`，周评估会核对该名字。桥接器在临时目录请求受限沙箱，限制文件、命令、网页和再次委派等操作。只发送必要脱敏摘要，不能依赖过滤器识别全部敏感信息。

~~~powershell
$agy = (Get-Command agy.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
codex mcp add antigravity -- "$r/node.exe" "$r/bridge/bridge.cjs" "$agy"
codex mcp list
~~~

新开会话，请助手用 `dispatch` 对一条虚构流程做中等难度复核，返回任务编号时用 `collect` 取回，必要时用 `cancel` 停止。简单任务可能直接返回本地处理。移除时用 `codex mcp remove antigravity`。

**Antigravity 调用 Codex**。这一路额外需要 npm 和 Codex CLI。审阅依赖锁文件后安装，联网获取第三方依赖。将下方生成的只读配置合并到 Antigravity 的 MCP 服务列表。桥接器仅在写入模式检查 `CODEX_ALLOWED_ROOTS`，只读模式仍可能读取测试目录外的文件。不要把整个主目录作为测试目录。

~~~powershell
$b = Join-Path $r 'codex-app-server-mcp'
Push-Location $b
try { npm ci; if ($LASTEXITCODE) { throw 'npm ci failed' } } finally { Pop-Location }
$workspace = (Resolve-Path -LiteralPath (Read-Host '输入已存在的测试目录')).Path
$exe = (Get-Command codex.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
@{mcpServers=@{codex=@{
  command="$r/node.exe"; args=@("$b/launch.mjs")
  env=@{CODEX_EXECUTABLE=$exe; CODEX_SANDBOX_MODE='read-only'; CODEX_ALLOWED_ROOTS=$workspace}
}}} | ConvertTo-Json -Depth 6
~~~

重载后先调用 `codex_models` 核对连接。仅在必要时用 `codex_start`，工作目录选上述测试目录。不要让受派任务再次回派。移除客户端条目可关闭反向桥。

## 每周评估

先离线试跑。此操作扫描技能，使用已有的本机索引提取抽象样例，不请求评审模型。

~~~powershell
& "$r/care/weekly.ps1" -ScanOnly
Get-Content "$r/care/results/report.md"
~~~

完整评估需要可用的 Codex CLI、子任务能力、正向桥及指定的 GPT-6.3 Astra ultra。评审会使用模型额度。具备完整证据且联合复核通过时，维护脚本可以精简符合条件的相邻重复普通段落和冗余空行。模型缺席或证据不足时应保留原文。可先手动执行 `& "$r/care/weekly.ps1"`，再查看 `care/results/joint-review.md`。

~~~powershell
& "$r/schedule.ps1"
Get-ScheduledTask -TaskName 'SkillRelay - Weekly review'
~~~

该命令注册或启用本机周五 16:00 的计划任务，使用当前用户登录会话。只在一台常用设备上启用，关机或未登录时可能错过。需要停用时在同一 PowerShell 7 环境运行 `& "$r/schedule.ps1" -Disable`。学习候选另见[学习与撤回](learning.md)。
