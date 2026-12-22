# 可选的 GitHub 私库同步

默认在本机使用 SkillRelay 即可。要在另一台电脑上继续工作，可单独建立自己的数据仓库。**请勿把数据放到公开项目、它的 fork、源码目录或团队共享仓库。** 同步会读写两个客户端的技能目录，仅恢复自己信任的内容。

## 第一次备份

1. 准备 PowerShell 7.2+、Node.js 24 和带 Git Credential Manager 的 Git for Windows。用本人的 GitHub 账号登录 Git Credential Manager。凭据需能读取账号信息并读写选定私库的内容。
2. 在本人名下新建一个 **Private** 仓库。默认分支为 `main`，初始只添加 `README.md`，不选其他模板。保留私有可见性，不开启自动化或邀请协作者。
3. 检查个人技能目录中的文件和内容，移走令牌、客户资料、私密附件和不应跨设备使用的脚本。文件名过滤不能识别所有敏感信息。关闭正在编辑技能的工具。
4. 将本机 `$HOME/.skillrelay/recovery.key` 单独备份到密码管理器或加密离线介质。丢失密钥后仅靠 GitHub 账号无法解密。不要将它提交到任何仓库。
5. 把下面的 `OWNER/REPO` 换成实际的新私库名，使用 PowerShell 执行。

~~~powershell
& "$HOME/.skillrelay/cloud/sync.ps1" -Repository OWNER/REPO
~~~

看到 `SkillRelay sync verified` 后，检查私库的 `main` 里有 `skills.bin` 和原来的 README。之后按需运行下行命令即可，无需重新输入仓库名。默认只同步技能。

~~~powershell
& "$HOME/.skillrelay/cloud/sync.ps1"
~~~

## 第二台电脑

在全新安装后、开始学习或使用归档前进行恢复。先保留新旧两台机器的原始文件和各自的密钥。将原机密钥临时放到受保护的位置。下面示例中的路径需要替换。

~~~powershell
& "$HOME/.skillrelay/cloud/sync.ps1" -Repository OWNER/REPO -RecoveryKey "X:\backup\recovery.key"
node "$HOME/.skillrelay/vault.cjs" verify
~~~

验证通过后，第二台机器将使用原机密钥。同步会更新两端的技能文件，旧加密快照和被替换的本机密钥留在 `$HOME/.skillrelay/cloud-backups`。先核对实际技能，再重启客户端。已绑定的目录禁止直接切换仓库或导入另一套密钥。安装脚本、客户端登录凭据、评估记录与系统设置不会随技能迁移。

## 可选的对话归档

仅在确实需要、且有权备份完整历史时，在两台机器分别执行。该参数仅对本次生效。

~~~powershell
& "$HOME/.skillrelay/cloud/sync.ps1" -IncludeChats
~~~

会在本机加密个人对话、索引、支持的客户端数据库、可读的 AionUi 对话和笔记，并下载远端归档用于共享记忆检索。不会直接覆盖客户端原生聊天。归档可能含敏感原文，Git 历史保留旧版本，文件大小、提交时间和设备标记仍可见。初次试用建议跳过。同步使用 GitHub 的 Git 数据 API，量大可能触发限流。建议先检查仓库容量，按需执行。

## 冲突和验证

- 首次绑定或恢复时，同路径内容有差异就会中止预检。查看 `$HOME/.skillrelay/cloud-conflicts.json`，另行备份并比对不同版本，统一后再试。同步保留另一端仍存在的文件，不把单端删除传播到其他端。
- 已有本地改动时，网络失败可能留下已合并的本机文件。保留旧备份，重新运行同一条命令。脚本按远端当前提交创建子提交，禁止强制推送，只有回读远端版本成功后才更新云端基线。
- `cloud-backups` 含敏感材料，需与密钥同样保护，定期核对占用。所有操作为按需执行，脚本不会自动注册定时任务。
- 在源码目录运行 `pwsh -NoProfile -File ./cloud/test.ps1`，使用临时用户目录和模拟的 GitHub 响应检查私有可见性、重复运行、冲突、错误密钥、恢复和可选归档。测试不访问实际 GitHub，也不需要真实密钥。
