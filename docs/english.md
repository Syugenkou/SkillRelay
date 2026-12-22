# SkillRelay

[中文教程](walkthrough.md) · [Windows x64 download](https://github.com/Syugenkou/SkillRelay/releases/latest/download/SkillRelay-Windows-x64.zip) · [Source](https://github.com/Syugenkou/SkillRelay)

A daily sales report lists two sales of 120 and 80, followed by a subtotal of 200. Summing the entire column gives 400. We added a rule to the Codex copy of `table-check` to exclude subtotal rows. Here's how we checked that Antigravity received the same rule.

## Start on Windows

For optional [Codex Cloud sync](cloud.md), review your skills first. Double-click **Cloud.cmd** with GitHub credentials already configured in Git and PowerShell 7.2+ installed. The relay stores portable Markdown as plaintext in a dedicated private GitHub repository. Attach it only to your own environment and configure the [startup skill](../runtime/relay/STARTUP.md). Windows syncs every ten minutes while signed in. Cloud tasks sync at startup and closeout under these instructions. A cloud learning candidate still needs independent local verification.

Extract the complete Windows x64 ZIP to a writable folder and double-click **Start.cmd**. The GitHub source archives omit the runtime. The installer creates `%USERPROFILE%\.skillrelay`, discovers common skill folders, and opens a local report. If it finds no skills, it opens a separate example library. You can also [open the example library](#demo) without installing or syncing.

The launcher attempts to schedule a local scan on Fridays at 14:00 while you are signed in. The scan compares English and Chinese passages on your computer. It reads skills without editing them or calling a cloud model. To refresh the report, run **Start.cmd** again.

## Compare the two copies

These screenshots show the Windows 1.2.0 report in an isolated test profile. In **技能清单** (skill list), find your skill. Here **格式** (format) passed, but **双端** (both copies) says **待核对** (check needed). A copy may be missing or different. The browser report is read-only.

![Before sync, table-check passes the format check but the two copies need checking](01.jpg)

In PowerShell 7, replace `table-check` with your folder name. If both paths exist, compare the entry files.

~~~powershell
$name = 'table-check'
$a = "$HOME/.codex/skills/$name/SKILL.md"
$b = "$HOME/.gemini/config/skills/$name/SKILL.md"
Test-Path -LiteralPath $a, $b
~~~

~~~powershell
Compare-Object (Get-Content -LiteralPath $b) (Get-Content -LiteralPath $a)
~~~

With this argument order, `=>` marks lines unique to Codex and `<=` marks lines unique to Antigravity. Here only Codex had the new rule. If the entry files match, check the rest of the skill folder too.

## Sync skill files between tools

Local sync runs on demand between Codex and Antigravity. Back up both `~/.codex/skills` and `~/.gemini/config/skills` before you start. Review the files and remove sensitive information. Close any active editors. The command below writes **all eligible skill files** in both folders and an encrypted local snapshot. Additional sources remain read-only.

Run in PowerShell 7 after installation.

~~~powershell
& "$HOME/.skillrelay/local-sync.ps1"
~~~

Our run returned `{"skills":1,"files":1,"updated":1,"conflicts":0}`. Run `Get-Content -LiteralPath $b -Tail 1` in the same window to check the new last line in Antigravity. Double-click **Start.cmd** again to rescan. The **双端** column now reads **一致** (identical). Reload the skills in both clients and check that each gives a total of 200 and a difference of zero.

![After a fresh scan, the number of matching skills has increased from zero to one](02.jpg)

### Handle a conflict

Next, we added a grouping rule in Codex and a rounding rule in Antigravity. Sync reported `"conflicts":1` and stopped with `Check conflicts.json before continuing`. Run this separately to see the affected paths.

~~~powershell
Get-Content "$HOME/.skillrelay/conflicts.json"
~~~

SkillRelay kept both copies of `table-check/SKILL.md` in place. Save both originals outside the skill folders, merge the changes you want, and save the same file to both folders. Rerun sync and check that `conflicts.json` contains `[]`. Other files may already have updated. A file deleted in just one folder can reappear from the other copy.

For another computer, [encrypted sync through a separate private repository](../cloud/README.md) requires a separate setup. Keep the recovery key outside GitHub. Never upload your personal skills or keys to this public project.

<a id="demo"></a>

## Read the example report

Open PowerShell in the extracted ZIP folder. These commands create and open a temporary library of five fictional skills.

~~~powershell
$demo = .\runtime\node.exe launcher.cjs library | ConvertFrom-Json
Invoke-Item -LiteralPath $demo.path
~~~

![The example banner and the three scores for image-export in the actual local report](03.jpg)

The **教学演示** banner identifies the demo. The scores are preset examples. Read the `image-export` row from left to right. The original passed 3 of 3 checks, the run without the skill passed 1, and the shorter draft passed 2. **保留原文** means keep the original. The scores alone cannot tell you which check failed.

Scroll to **中英相似段落** (similar passages). The second match scores 0.897. Line 6 of `delivery-draft` says to overwrite the original image. Line 6 of `delivery-check` adds **不要** (“do not”). Use the line numbers to verify the wording before merging anything.

![The second match flags a difference in negation or numbers](04.jpg)

The [weekly model review](integration.md) requires separate setup, authenticated clients and model access. It uses Codex and Antigravity with a final expert check. Reviews can use model credits. A missing review, a disagreement, or a regression blocks automatic editing. Approved cleanup is limited to consecutive identical plain paragraphs and redundant blank lines. Merging, splitting and archiving require a preview and confirmation.

## Credits and terms

Design references include ThreadKeeper, Hermes Agent and MCP-SKILL-RULES. See [NOTICE](../NOTICE.md) for their roles and third-party licenses. The original work is available for noncommercial use under the [SkillRelay Noncommercial License](../LICENSE). Commercial use requires prior written permission from the author.
