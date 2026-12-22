# 把一条日报核对规则从 Codex 同步到 Antigravity

销售日报里有两笔明细，120 元和 80 元，下面还有一行小计 200 元。整列相加就成了 400 元。我们在 Codex 的 `table-check` 技能里补上了 **「先排除小计行，只对明细求和」** 这条规则。怎么确认 Antigravity 也拿到了它？

前两张图来自 Windows 版 SkillRelay 1.2.0 在隔离目录中生成的本机报告。**浏览器用来看结果，PowerShell 7 用来比较文件和执行同步。** 如果只想熟悉界面、没有装这两个客户端，或暂时不想改动个人技能，可以直接[打开内置示例库](#demo)。

## 1　打开本机报告，找到要核对的技能

1. 下载 [SkillRelay-Windows-x64.zip](https://github.com/Syugenkou/SkillRelay/releases/latest/download/SkillRelay-Windows-x64.zip) 并完整解压。GitHub 的 Source code 包缺少运行时。
2. 双击解压目录里的 **Start.cmd**。它会安装到 `%USERPROFILE%\.skillrelay`，扫描技能并尝试注册每周五 14:00 的本机扫描。扫描不会改写技能。
3. 浏览器打开「个人技能库」后，按 **Ctrl + F** 搜索自己的技能名。若顶部写着「教学演示」，说明这次打开的是临时示例库。已有技能却找不到时，先检查[技能来源](sources.md)。

![同步前的本机报告。技能总数为 1，双端一致为 0，table-check 的格式合格，双端待核对](01.jpg)

看 `table-check` 这一行。「格式」是「合格」，说明文件通过格式检查。「双端」是「待核对」，可能是另一端缺了文件，也可能是内容不同。先看差异，再决定要不要同步。

## 2　找出另一端缺了哪一句

这次两端此前已同步过，之后只改了 Codex 的 `SKILL.md`。在 **PowerShell 7** 里运行下列命令。把第一行换成自己的技能文件夹名。

~~~powershell
$name = 'table-check'
$a = "$HOME/.codex/skills/$name/SKILL.md"
$b = "$HOME/.gemini/config/skills/$name/SKILL.md"
Test-Path -LiteralPath $a, $b
~~~

两行都是 `True` 时，在同一窗口比较内容。有一行是 `False` 时，先确认路径和技能名。如果确实只有一端有文件，跳过比较，打开现有的那份检查内容。

~~~powershell
Compare-Object (Get-Content -LiteralPath $b) (Get-Content -LiteralPath $a)
~~~

本次只有一行差异。按上面的参数顺序，`=>` 表示只在 Codex 出现，`<=` 表示只在 Antigravity 出现。

~~~text
InputObject                  SideIndicator
-----------                  -------------
先排除小计行，只对明细求和。 =>
~~~

如果这里没有输出，报告仍显示「待核对」，继续比较技能目录里的参考资料和其他文件。上面的命令只按行比较入口文件，无法验证整个目录一致。

<a id="sync"></a>

## 3　运行本机同步，再检查另一端

> **这一步会写入两个目录中所有符合条件的文件。** 上一步的 `$name` 只限定比较范围。先备份 `~/.codex/skills` 和 `~/.gemini/config/skills`，检查敏感内容并关闭编辑器。单端删除的文件可能被恢复。其他来源保持只读。

在 PowerShell 7 中运行。第一次执行本机同步也用这条命令。

~~~powershell
& "$HOME/.skillrelay/local-sync.ps1"
~~~

本次输出如下。一个文件更新，冲突数为零。如果看到 `Check conflicts.json before continuing`，先去[处理冲突](#conflict)。

~~~json
{"skills":1,"files":1,"updated":1,"conflicts":0}
~~~

在刚才的窗口里读一下 Antigravity 的文件，确认那句话已经写进去。

~~~powershell
Get-Content -LiteralPath $b -Tail 1
~~~

本次读到了新增的那句「先排除小计行，只对明细求和」。再双击 **Start.cmd** 重新扫描，查看新报告。只刷新浏览器会重新显示上一次扫描的结果。

![同步后重新扫描，双端一致变成 1，table-check 的双端列变成蓝色的一致](02.jpg)

「一致」说明两端文件相同。要检查助手是否真的用了新规则，重新加载技能后，把同一道题交给两端。

> 用 table-check 核对这份日报。明细 A 为 120 元，明细 B 为 80 元，表尾小计 200 元。列出明细合计和它与小计的差额。

验收时看两个数，**明细合计 200 元，差额 0 元**。若仍算出 400 元，检查客户端加载的技能版本和实际执行步骤。

<a id="conflict"></a>

## 4　如果两端各改了一句，先保留两份

我们在 Codex 增加了「按门店分组」，又在 Antigravity 增加了「金额保留两位小数」。再次同步时，程序报告了一个冲突，保留了两端各自的文件。

~~~text
{"skills":1,"files":1,"updated":0,"conflicts":1}
Check conflicts.json before continuing
~~~

单独执行下一条命令，查看冲突文件。其他无冲突的文件可能已经更新。

~~~powershell
Get-Content "$HOME/.skillrelay/conflicts.json"
~~~

这次列出的是 `table-check/SKILL.md`。按第 2 步重新比较，可以看到两条不同的要求。

~~~text
InputObject        SideIndicator
-----------        -------------
按门店分组。       =>
金额保留两位小数。 <=
~~~

先把两份原件另存到技能目录外。在编辑器里合并需要的内容，本例两条都保留。把合并后的同一份文件保存到两端，重跑第 3 步，再读 `conflicts.json`。这次返回 `[]`，新报告显示「一致」。手动合并后 `updated` 可以是 0，因为文件已经相同。

<a id="demo"></a>

## 5　不用自己的技能，试读一份评估报告

在解压目录里打开 PowerShell，确认当前目录能看到 `launcher.cjs`。下面两行会在临时目录生成示例并打开报告，无需安装或同步个人技能。

~~~powershell
$demo = .\runtime\node.exe launcher.cjs library | ConvertFrom-Json
Invoke-Item -LiteralPath $demo.path
~~~

顶部有「教学演示」横幅。这里有 5 个虚构技能，和前面核对日报的测试目录相互独立。**三组成绩是预设的教学数据**，可以用来认识各列。

![内置示例库的教学演示横幅和技能清单，image-export 一行显示保留原文和 1 例有退步](03.jpg)

找到 `image-export` 一行，横向读「原版」「停用」「候选版」。原版通过 3 项，停用后通过 1 项，精简候选通过 2 项。候选比原版少通过一项，所以报告建议「保留原文」。仅凭这几个总分无法确定漏掉了哪条要求，需要查看逐项验收记录。

## 6　按行号核对两段看似重复的要求

向下滚动到「中英相似段落」。先看前两行右侧的提示，再回到对应的 `SKILL.md` 查原文。

![相似段落列表。第一组是同一技能第 10 和第 8 行，第二组提示否定或数字有差异](04.jpg)

在打开示例库的 PowerShell 窗口里运行下列命令，直接读取第二组的两处第 6 行。

~~~powershell
$folder = Split-Path (Split-Path $demo.path)
foreach ($skill in 'delivery-draft','delivery-check') {
    (Get-Content -LiteralPath "$folder/client-a/$skill/SKILL.md")[5]
}
~~~

~~~text
发布前覆盖原始图片，请逐项检查编号和数量。
发布前不要覆盖原始图片，请逐项检查编号和数量。
~~~

两句相似度达到 0.897，但「不要」改变了操作方向，不能合并。再看第一组，`image-export` 第 8、10 行的文字完全相同，可以交给维护流程复核。

## 继续使用

- [记录候选和确认写入](learning.md)使用单独的学习脚本。第一次验证只记录候选，另一次独立会话复验后才进入确认流程。
- [接入协作桥与周评估](integration.md)后再做真实的三组测试。需要精简或恢复时，按[维护与撤回](maintenance.md)核对备份和版本。
- 本机报告保存在 `%USERPROFILE%\.skillrelay\care\results\library.html`。换电脑时另看[私库迁移](../cloud/README.md)，请单独保管恢复密钥。
- 想试中文检索英文笔记，可在解压目录运行 `.\runtime\node.exe launcher.cjs demo 恢复项目设置`，再将查询换成「写一份简报」比较排序。真实历史检索需要先接入记忆服务，历史内容只供参考。
- 卸载前先停用已注册的计划任务、移除 MCP 条目，并另存需要保留的记录和密钥。移除程序不会自动恢复曾写入客户端的技能。
