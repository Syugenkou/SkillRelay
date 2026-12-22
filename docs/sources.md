# 自动发现本机技能

双击 `Start.cmd` 自动扫描，无需从菜单选择，也不必先创建配置。SkillRelay 会检查当前用户目录下的固定位置。没有安装的工具自动跳过。一个来源不可读时，其他可用来源仍然会列入清单。

Codex 和 Antigravity 的主技能目录可以参与本机双端同步。以下附加来源始终只读。它们仅参与本机清单、入口格式和语义检查，不执行技能脚本，不参与自动精简、归档或私库同步。默认也不通过 MCP 提供给助手。

| 来源别名 | 相对于用户主目录的位置 |
| --- | --- |
| `agents` | `.agents/skills` |
| `claude` | `.claude/skills` |
| `cursor` | `.cursor/skills` |
| `windsurf` | `.windsurf/skills` |
| `codeium-windsurf` | `.codeium/windsurf/skills` |
| `gemini` | `.gemini/skills` |
| `gemini-global` | `.gemini/antigravity/skills` |
| `opencode` | `.config/opencode/skills` |
| `config-agents` | `.config/agents/skills` |
| `copilot` | `.copilot/skills` |
| `github` | `.github/skills` |
| `cline` | `.cline/skills` |
| `roo` | `.roo/skills` |
| `trae` | `.trae/skills` |
| `kiro` | `.kiro/skills` |
| `continue` | `.continue/skills` |
| `qwen` | `.qwen/skills` |
| `goose` | `.config/goose/skills` |
| `amp` | `.config/amp/skills` |

每个来源仅读取直接子目录中的 `SKILL.md`。例如 `~/.claude/skills/image-export/SKILL.md` 在清单中显示为 `claude/image-export`。只检查约定位置，不遍历整块硬盘或查找项目。路径中的符号链接、目录联接、其他重解析点、硬链接入口和网络盘会被跳过。单个入口最多 200,000 字节。技能目录名应与元数据中的 `name` 一致，使用小写英文、数字和连字符。

## 可选的覆盖配置

如果需要额外的项目目录，或者想关闭某个来源，可在用户主目录的 `.skillrelay` 文件夹中创建 UTF-8 编码的 `sources.json`。一般使用无需这一步。

~~~json
[
  {"name":"project","path":"D:/Projects/Example/.agents/skills"},
  {"name":"cursor","path":"D:/Tools/Editor/skills"},
  {"name":"windsurf","enabled":false},
  {"name":"claude","shareWithMcp":true}
]
~~~

- `project` 增加项目技能，示例路径请换为实际存在的本地盘绝对路径。
- `cursor` 覆盖同名默认目录。`windsurf` 关闭该别名的检测，独立的 `codeium-windsurf` 若存在仍会检测。
- `claude` 沿用默认目录并允许 MCP 访问。只对信任的来源启用。开启后 `memory_skills` 可读取入口，`memory_route` 可用于推荐，部分正文可能进入客户端模型上下文。附加来源仍然只读。
- 自定义别名限小写英文开头、数字和连字符，最长 32 个字符。避免重名或重复路径。同名或同路径的显式配置优先于自动发现。缺失、格式不正确或不可用的配置不会开启额外 MCP 共享。

保存后再次双击 `Start.cmd` 自动扫描。移除自定义配置项后恢复默认发现规则。删除共享授权后如客户端仍缓存旧结果，请重新加载其 MCP 服务。

## 能力边界

技能发现和会话历史解析分开工作。注册 MCP 不会自动导入第三方客户端的历史会话。内置会话解析面向 Codex、Antigravity 和 AionUi。周评估的复核组合仍为 Codex 和 Antigravity，附加来源不会自动成为评审员。
