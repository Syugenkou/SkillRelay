# 把两次独立验证过的方法变成技能

学习脚本提供候选记录、确认和撤回入口。是否在任务结束时主动调用，取决于助手的工作规则和可用权限。下面给出手工操作流程。无需为了演示创建虚假请求或编造验收结果。

## 可选的学习技能

本地安装包含 `.skillrelay/learning/SKILL.md` 和操作指南。要让支持 SKILL.md 的客户端识别此方法，可把该文件和同目录 learning.md 复制到客户端的个人技能根目录下新建的 skillrelay-learning 文件夹。不要覆盖同名文件。检查内容后按客户端规则启用。脚本只使用已安装在本机的副本，不要把同步来的可执行脚本当成可信程序。

## 1. 先核对已有方法

在 PowerShell 7 中运行。首次同步会改动两端技能，先按[接入教程](integration.md)备份原件。

~~~powershell
$r = Join-Path $HOME '.skillrelay'
$learn = Join-Path $r 'learning/learn.ps1'
& "$r/local-sync.ps1"
& $learn status
~~~

仅保留已经实际验证、通用且低风险的方法。先搜索已有技能，跳过一次性任务、未解决问题、隐私资料、凭据、权限调整、外部操作及用户拒绝记录的内容。

## 2. 第一次验证只记录候选

下面以核对表格合计为例。请按真实任务替换内容。`source` 可选 `codex`、`antigravity` 或 `aionui`。`hint` 使用最近 12 小时内对应会话最后一条用户请求中的一小段非敏感文字，需唯一匹配。探测会刷新本地索引，不写入新技能。

~~~powershell
$first = @{
  topic='table-sum'; source='codex'; hint='请核对表格合计'
  target=$null; when='核对分组汇总表与明细总额时'
  steps=@('先隔离各组的小计行','仅对明细逐组求和','逐组比较计算值与表内小计')
  check='每组差值为零且总额一致'
  proof='comparison'; result='逐组重算结果与明细合计一致'
}
& $learn probe ($first | ConvertTo-Json -Compress)
~~~

确认探测结果为 `matched` 且真实验收通过，再执行下列命令。`topic` 用连字符连接英文小写词，最长 48 个字符。`target` 为空值时拟新增 `auto-table-sum`，若适合追加到已有技能，可指定符合要求的技能名。步骤填写 2 至 5 条。可用验收类型为 `test`、`comparison`、`reopen`、`user-confirmed`。

~~~powershell
& $learn record ($first | ConvertTo-Json -Compress)
& $learn show '{"topic":"table-sum"}'
~~~

看到 `pending` 只表示候选已记录。遇到 `semantic-overlap-review` 先核实已有方法，避免重复记录。出现 `no-unique-recent-request` 时核对来源、时间、会话和关键词，不要放宽隐私限制。

## 3. 第二次独立验证才确认

在另一个独立会话再次实际验证同一方法后，重新设置上面的 `$r` 和 `$learn`，再查看候选。第二次用户请求内容必须不同，时间也必须更晚。重新检查步骤和适用条件。如目标已改动或无法核实，停止确认。

~~~powershell
$item = (& $learn show '{"topic":"table-sum"}' | ConvertFrom-Json).items[0]
$item.plan
~~~

仅在核对通过后填写本次真实证据。示例中的来源、提示和结果都应与第二次任务一致。

~~~powershell
$second = @{
  topic='table-sum'; revision=$item.revision
  source='codex'; hint='帮我检查分组小计'
  proof='test'; result='用另一组明细重算后差值均为零'
}
& $learn confirm ($second | ConvertTo-Json -Compress)
~~~

只有返回 `active` 和 `changed: true` 才表示已写入 Codex 端。再执行 `& "$r/local-sync.ps1"`，检查 `conflicts.json` 和两端文件。必要时重启客户端。待确认候选、验收记录和撤回备份留在本机。

## 暂停、放弃与撤回

下列命令按需单独使用。暂停学习不等于停用周评估。撤回会核对后续编辑，发现手工改动时停止。新建技能撤回后会保留停用入口，避免另一端回流。

~~~powershell
& $learn pause
& $learn resume
# 仅放弃待确认候选
& $learn dismiss '{"topic":"table-sum"}'
# 仅撤回已生效的方法，成功后同步两端
& $learn undo '{"topic":"table-sum"}'
& "$r/local-sync.ps1"
~~~
