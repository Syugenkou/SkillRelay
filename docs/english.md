# SkillRelay

[中文教程](walkthrough.md) · [Windows x64 download](https://github.com/Syugenkou/SkillRelay/releases/latest/download/SkillRelay-Windows-x64.zip) · [Source](https://github.com/Syugenkou/SkillRelay)

One copy of an image export skill saves the original. Another overwrites it. SkillRelay helps you find those differences, sync changes between tools, and test whether a shorter rule still protects the original.

## Start on Windows

For optional [Codex Cloud sync](cloud.md), review your skills first. Double-click **Cloud.cmd** with GitHub credentials already configured in Git and PowerShell 7.2+ installed. The relay stores portable Markdown as plaintext in a dedicated private GitHub repository. Attach it only to your own environment and configure the [startup skill](../runtime/relay/STARTUP.md). Windows syncs every ten minutes while signed in. Cloud tasks sync at startup and closeout under these instructions. A cloud learning candidate still needs independent local verification.

Extract the complete Windows x64 ZIP to a writable folder and double-click **Start.cmd**. The GitHub source archives omit the runtime. The installer creates `%USERPROFILE%\.skillrelay`, discovers common skill folders, and opens a local report. If it finds no skills, it opens a separate example library. The screenshots below are illustrations with fictional data. The current report uses Chinese labels.

The launcher attempts to schedule a local scan on Fridays at 14:00 while you are signed in. The scan compares English and Chinese passages on your computer. It reads skills without editing them or calling a cloud model. To refresh the report, run **Start.cmd** again.

## Sync skill files between tools

Local sync runs on demand between Codex and Antigravity. Back up both `~/.codex/skills` and `~/.gemini/config/skills` before you start. Review the files and remove sensitive information. Close any active editors. The command below writes **all eligible skill files** in both folders and an encrypted local snapshot. Additional sources remain read-only.

Run in PowerShell 7 after installation.

~~~powershell
& "$HOME/.skillrelay/local-sync.ps1"
Get-Content "$HOME/.skillrelay/conflicts.json"
~~~

![The export skill reaches version two in both folders](sync-en.jpg)

Edit the rule in one folder, then run the command again. The other copy receives the change. A file deleted in just one folder can reappear from the other copy.

![Two conflicting edits kept separately](conflict-en.jpg)

If both sides change the same file differently, SkillRelay keeps both copies in place. Inspect the paths in `conflicts.json`, reconcile the files, then rerun sync. Other files may already have updated. Reload your tools if needed.

For another computer, [encrypted sync through a separate private repository](../cloud/README.md) requires a separate setup. Keep the recovery key outside GitHub. Never upload your personal skills or keys to this public project.

## Test a shorter rule

Similarity is a lead. Look closely at words like “not” and “only.” Compare the same task without a skill, with the original, and with a shorter draft.

![The original is the only variant that keeps the source file](test-en.jpg)

In this example, all three outputs have a date. Only the original skill preserves the source image, so the edit stops.

The [weekly model review](integration.md) requires separate setup, authenticated clients and model access. It uses Codex and Antigravity with a final expert check. Reviews can use model credits. A missing review, a disagreement, or a regression blocks automatic editing. Approved cleanup is limited to consecutive identical plain paragraphs and redundant blank lines. Merging, splitting and archiving require a preview and confirmation.

## Credits and terms

Design references include ThreadKeeper, Hermes Agent and MCP-SKILL-RULES. See [NOTICE](../NOTICE.md) for their roles and third-party licenses. The original work is available for noncommercial use under the [SkillRelay Noncommercial License](../LICENSE). Commercial use requires prior written permission from the author.
