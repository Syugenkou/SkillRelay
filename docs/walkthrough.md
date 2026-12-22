# 从一条英文记录找回交付决定

在这个虚构项目中，40 张图里有两张待确认。图片文件已经共享，待确认的编号只写在昨天的对话中。下面可以在 Windows x64 上复现检索流程。配图为操作示意，各客户端实际界面不同。

![SkillRelay](cover.jpg)

## 1　试用内置样例

从 [Releases](https://github.com/Syugenkou/SkillRelay/releases/latest) 取 **SkillRelay-Windows-x64.zip**，完整解压，双击 **Start.cmd**。选择 **1 Demo**。无需接入聊天账号。先看默认问题的排序，再输入「写一份简报」，第一条应该变成英文新闻稿。数字是相似度，不代表正确率。

~~~text
恢复项目设置
  1    0.713    Restore the previous project settings.
  2    0.182    Write a newsletter.
~~~

这是安装包内置的两条固定笔记。下面的图片编号案例需要自己创建一条记录。

## 2　创建可查的记录

输入空行回到主菜单，选 **2 Install**，用[接入指南](integration.md)给目标助手注册 shared_memory。重启客户端。请在你愿意授权该助手读取的账户里操作，记忆服务可以索引该用户下受支持的对话。

在 Codex 的普通会话中发送以下虚构资料。确保它是一条用户消息并且客户端已保存会话。

> Hold images 07 and 12 until approved. Keep the original. Save a copy.

## 3　用另一种语言找回出处

在接入了记忆服务的 Antigravity 里输入下文。若使用的是其他兼容客户端，调用方式相同。

> 请用 memory_semantic 查询「哪两张图片还在等确认」，source 指定 codex。先列出候选的来源和时间，暂时不要打开原文。

![在另一端用中文回顾任务](01.jpg)

观察工具返回的 thread、index、source、time 和 score。结果里的 thread 指向会话，index 表示该会话内的消息位置。近期语义检索有范围限制。未找到时可用 memory_search 查 approved，按来源和时间缩小范围。

![定位两张仍需确认的图片](02.jpg)

> 请用 memory_context 打开对应候选，radius 设为 0。只告诉我编号和限制，列出来源。暂时不要操作文件。

![回看原文和限制](03.jpg)

核对原文。07、12 必须等确认。剩余 38 张是否可以交付，还需要核对项目的其他条件。检索结果本身不构成操作授权。

## 4　检查两边的技能

在 Start.cmd 里选 **3 Scan**，查看两端目录、版本、格式、失效引用和相似位置。试着检查「覆盖原图」和「不要覆盖原图」这类差异。相似度只用来帮助定位，否定词、数字与限制需要单独核实。技能为 0 时可先在测试账户准备一个简单的 SKILL.md。

- [本地同步与联合评估](integration.md)
- [如何确认和撤回学习候选](learning.md)
- [如何查看回归结果和恢复备份](maintenance.md)
- [如何迁移到自己的第二台电脑](../cloud/README.md)

## 如何退出

退出菜单用 0。已接入 MCP 或计划任务的用户应先按接入指南移除注册、停用任务。确认另存了需要保留的记录和恢复密钥，再自行处理用户目录下的 .skillrelay。移除程序不会自动撤回已经写入两个客户端技能目录的改动。
